import React, { useState, useEffect, useRef } from "react";
import { Employee, SuratData, BiayaPegawaiMap, BiayaItem, HistoryItem } from "@/types";
import { generateExcel } from "@/lib/excel-generator";
import { generateBiayaPDF } from "@/lib/pdf-generator";
import { generateId, calculateDuration, formatTanggal, formatNIP, isValidNip, getPenggunaAnggaran, getPPTK, formatRincianBiayaItem, formatBulanTahunKwitansi, formatPangkatTanpaGolongan, formatUntukPembayaranKwitansi, getBulanString, formatDateRange, parseLocalDate } from "@/lib/utils";
import { terbilang } from "@/lib/terbilang";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button, Tooltip, ConfirmDialog } from "./ui";
import { Download, Plus, Trash2, Calculator, FileText, Save, Loader2, CheckCircle2, AlertCircle, Eye, X, ArrowLeft, Printer } from "lucide-react";
import { toast } from "sonner";
import { LogoUpload } from "./LogoUpload";
import { HistoryDB } from "@/lib/database";
import { BarChart, Bar, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, Cell } from "recharts";
import { CalculatorModal } from "./CalculatorModal";
import {
  isJemberDestination,
  isRepresentatifEligibleEmployee,
  getSbmRegion,
  calculateStandardUangHarian,
  calculateStandardRepresentatif,
  STANDARD_RATE_REPRESENTATIF,
} from "@/lib/rate-standards";
import { PPTKSelector } from "./PPTKSelector";

interface Props {
  suratData: SuratData;
  setSuratData?: (updater: SuratData | ((prev: SuratData) => SuratData)) => void;
  selectedEmployees: Employee[];
  biayaMap: BiayaPegawaiMap;
  setBiayaMap: (b: BiayaPegawaiMap) => void;
  logoUrl: string;
  setLogoUrl: (l: string) => void;
  role?: string;
  email?: string;
  activeHistoryId: string | null;
  setActiveHistoryId: (id: string | null) => void;
  onNavigateToSurat?: () => void;
}

const KATEGORI_OPTIONS = [
  { value: "Uang Harian", label: "Uang Harian" },
  { value: "Representatif", label: "Representatif" },
  { value: "Transportasi", label: "Transportasi" },
  { value: "Akomodasi", label: "Akomodasi" },
  { value: "Tiket Kereta", label: "Tiket Kereta (KAI)" },
  { value: "Tiket Pesawat", label: "Tiket Pesawat" },
  { value: "Penginapan", label: "Penginapan" },
  { value: "Gojek", label: "Gojek" },
  { value: "Grab", label: "Grab" },
  { value: "BBM", label: "BBM" },
  { value: "E-Toll", label: "E-Toll" },
  { value: "Lainnya", label: "Lainnya..." },
];

export function TabRincianBiaya({ suratData, setSuratData, selectedEmployees, biayaMap, setBiayaMap, logoUrl, setLogoUrl, role, email, activeHistoryId, setActiveHistoryId, onNavigateToSurat }: Props) {
  const [activeEmpId, setActiveEmpId] = useState<string | null>(selectedEmployees.length > 0 ? selectedEmployees[0].id : null);
  const [isGeneratingExcel, setIsGeneratingExcel] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [showOverwriteDialog, setShowOverwriteDialog] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [pendingSaveContext, setPendingSaveContext] = useState<{ id: string | null, isAutoSave: boolean }>({ id: null, isAutoSave: false });
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);

  useEffect(() => {
    const unsub = HistoryDB.subscribe(setHistoryItems);
    return () => unsub();
  }, []);

  const isBootstrappedAdmin = email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local';
  const isViewer = false;
  const hasInvalidBiaya = selectedEmployees.some(emp => (biayaMap[emp.id] || []).some(item => typeof item.jumlah === 'number' && (item.jumlah < 0 || isNaN(item.jumlah))));

  // Pintasan Keyboard Ctrl+P / Cmd+P
  useEffect(() => {
    const handlePrintEvent = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.activeTab === "biaya") {
        if (selectedEmployees.length === 0) {
          toast.error("Pilih Pegawai Terlebih Dahulu", {
            description: "Pilih minimal 1 pegawai sebelum mencetak Rincian Biaya."
          });
          return;
        }
        if (hasInvalidBiaya) {
          toast.error("Biaya Belum Valid", {
            description: "Terdapat nilai biaya yang kurang dari 0 atau kosong. Mohon periksa kembali."
          });
          return;
        }
        handleDownloadPDF();
      }
    };

    window.addEventListener("sppd-trigger-print", handlePrintEvent);
    return () => window.removeEventListener("sppd-trigger-print", handlePrintEvent);
  }, [selectedEmployees.length, hasInvalidBiaya, suratData, biayaMap, logoUrl]);
  
  // Custom smart calculator state tied to a row or quick calculation
  const [calcTarget, setCalcTarget] = useState<{
    empId: string;
    itemId: string;
    itemKeterangan: string;
    itemDetail?: string;
    empNama: string;
    initialValue: number;
  } | null>(null);

  // Ref untuk melacak destinasi/tanggal yang terakhir diproses otomatis
  const lastAutoAppliedSbmRef = useRef<string>("");

  // Otomatis mengisi Uang Harian sesuai SBM (Jabar/Jateng/DIY/Jatim/Jember/Bali/Banten)
  // serta Uang Representatif Rp 150.000/hari khusus Akhmad Helmi Luqman di luar Jember
  useEffect(() => {
    if (selectedEmployees.length === 0) return;

    const currentDestinationKey = `${(suratData.tempatTujuan || "").trim().toLowerCase()}_${(suratData.tempat || "").trim().toLowerCase()}_${suratData.tglBerangkat}_${suratData.tglKembali}`;
    const isNewDestination =
      lastAutoAppliedSbmRef.current !== "" &&
      lastAutoAppliedSbmRef.current !== currentDestinationKey;

    const std = calculateStandardUangHarian(
      suratData.tempatTujuan,
      suratData.tglBerangkat,
      suratData.tglKembali,
      suratData.tempat
    );

    let hasChanges = false;
    const map = { ...biayaMap };

    selectedEmployees.forEach((emp) => {
      const list = map[emp.id] ? [...map[emp.id]] : [];
      let empChanged = false;

      // 1. Uang Harian SBM (untuk 7 wilayah terdaftar)
      if (std.hasStandardRate) {
        const uhIndex = list.findIndex((item) => item.keterangan === "Uang Harian");
        if (uhIndex === -1) {
          list.unshift({
            id: generateId(),
            keterangan: "Uang Harian",
            detail: std.detailText,
            jumlah: std.totalJumlah,
            dailyRate: std.dailyRate,
          });
          empChanged = true;
        } else {
          const item = list[uhIndex];
          const detailChanged = (item.detail || "").trim() !== std.detailText;
          if (isNewDestination || item.dailyRate === undefined || item.jumlah === 0 || detailChanged) {
            list[uhIndex] = {
              ...item,
              detail: isNewDestination || detailChanged || !item.detail ? std.detailText : item.detail,
              jumlah: std.totalJumlah > 0 ? std.totalJumlah : std.dailyRate,
              dailyRate: std.dailyRate,
            };
            empChanged = true;
          }
        }
      }

      // 2. Biaya Representatif Khusus Kepala Dinas (Akhmad Helmi Luqman, S.Sos., M.M)
      // Dapat Rp 150.000/hari untuk semua perjalanan dinas KECUALI dalam daerah Jember
      if (isRepresentatifEligibleEmployee(emp)) {
        const repStd = calculateStandardRepresentatif(
          emp,
          suratData.tempatTujuan,
          suratData.tglBerangkat,
          suratData.tglKembali,
          suratData.tempat
        );
        const repIndex = list.findIndex((item) => item.keterangan === "Representatif");

        if (repStd.isJember) {
          if (repIndex > -1) {
            list.splice(repIndex, 1);
            empChanged = true;
          }
        } else if (repStd.eligible) {
          if (repIndex === -1) {
            const uhIdxNow = list.findIndex((item) => item.keterangan === "Uang Harian");
            const repEntry: BiayaItem = {
              id: generateId(),
              keterangan: "Representatif",
              detail: repStd.detailText,
              jumlah: repStd.totalJumlah,
              dailyRate: repStd.dailyRate,
            };
            if (uhIdxNow > -1) {
              list.splice(uhIdxNow + 1, 0, repEntry);
            } else {
              list.unshift(repEntry);
            }
            empChanged = true;
          } else {
            const repItem = list[repIndex];
            const repDetailChanged = (repItem.detail || "").trim() !== repStd.detailText;
            if (isNewDestination || repItem.dailyRate === undefined || repItem.jumlah === 0 || repDetailChanged) {
              list[repIndex] = {
                ...repItem,
                detail: isNewDestination || repDetailChanged || !repItem.detail ? repStd.detailText : repItem.detail,
                jumlah: repStd.totalJumlah,
                dailyRate: repStd.dailyRate,
              };
              empChanged = true;
            }
          }
        }
      }

      if (empChanged) {
        map[emp.id] = list;
        hasChanges = true;
      }
    });

    lastAutoAppliedSbmRef.current = currentDestinationKey;

    if (hasChanges) {
      setBiayaMap(map);
    }
  }, [
    selectedEmployees,
    suratData.tempatTujuan,
    suratData.tglBerangkat,
    suratData.tglKembali,
    suratData.tempat,
  ]);

  const handleApplyStandardSbmToAll = () => {
    const std = calculateStandardUangHarian(
      suratData.tempatTujuan,
      suratData.tglBerangkat,
      suratData.tglKembali,
      suratData.tempat
    );
    const map = { ...biayaMap };
    let appliedKadisRep = false;
    let removedKadisRepJember = false;

    selectedEmployees.forEach((emp) => {
      const list = map[emp.id] ? [...map[emp.id]] : [];

      if (std.hasStandardRate) {
        const idx = list.findIndex((b) => b.keterangan === "Uang Harian");
        if (idx > -1) {
          list[idx] = {
            ...list[idx],
            detail: std.detailText,
            dailyRate: std.dailyRate,
            jumlah: std.totalJumlah,
          };
        } else {
          list.unshift({
            id: generateId(),
            keterangan: "Uang Harian",
            detail: std.detailText,
            dailyRate: std.dailyRate,
            jumlah: std.totalJumlah,
          });
        }
      }

      if (isRepresentatifEligibleEmployee(emp)) {
        const repStd = calculateStandardRepresentatif(
          emp,
          suratData.tempatTujuan,
          suratData.tglBerangkat,
          suratData.tglKembali,
          suratData.tempat
        );
        const repIdx = list.findIndex((b) => b.keterangan === "Representatif");
        if (repStd.isJember) {
          if (repIdx > -1) {
            list.splice(repIdx, 1);
            removedKadisRepJember = true;
          }
        } else if (repStd.eligible) {
          const repEntry: BiayaItem = {
            id: repIdx > -1 ? list[repIdx].id : generateId(),
            keterangan: "Representatif",
            detail: repStd.detailText,
            dailyRate: repStd.dailyRate,
            jumlah: repStd.totalJumlah,
          };
          if (repIdx > -1) {
            list[repIdx] = repEntry;
          } else {
            const uhIdxNow = list.findIndex((b) => b.keterangan === "Uang Harian");
            if (uhIdxNow > -1) {
              list.splice(uhIdxNow + 1, 0, repEntry);
            } else {
              list.unshift(repEntry);
            }
          }
          appliedKadisRep = true;
        }
      }

      map[emp.id] = list;
    });

    setBiayaMap(map);

    if (std.hasStandardRate) {
      const repNote = appliedKadisRep
        ? " + Representatif Kadis Rp 150.000/hari."
        : removedKadisRepJember
        ? " (Representatif Kadis dikecualikan untuk Jember)."
        : ".";
      toast.success(`Standar SBM ${std.regionLabel} Diterapkan`, {
        description: `Uang Harian Rp ${std.dailyRate.toLocaleString("id-ID")}/hari (${std.effectiveDays} hari = Rp ${std.totalJumlah.toLocaleString("id-ID")}) untuk ${selectedEmployees.length} pegawai${repNote}`,
      });
    } else if (appliedKadisRep) {
      toast.success("Representatif Kadis Diterapkan", {
        description: `Uang Representatif Rp ${STANDARD_RATE_REPRESENTATIF.toLocaleString("id-ID")}/hari (${std.effectiveDays} hari = Rp ${(STANDARD_RATE_REPRESENTATIF * std.effectiveDays).toLocaleString("id-ID")}) terekam untuk Kepala Dinas.`,
      });
    }
  };

  const getUangHarianDetail = () => {
    const std = calculateStandardUangHarian(
      suratData.tempatTujuan,
      suratData.tglBerangkat,
      suratData.tglKembali,
      suratData.tempat
    );
    if (std.hasStandardRate) {
      return std.detailText;
    }
    const kota = suratData.tempatTujuan || "Kota Tujuan";
    const durasi = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);
    const hari = durasi > 0 ? durasi : "...";
    return `${kota} ${hari} hari`;
  };

  const addBiaya = (empId: string, forcedCategory?: string) => {
    const map = { ...biayaMap };
    if (!map[empId]) map[empId] = [];

    const empObj = selectedEmployees.find((e) => e.id === empId);
    const isKadisEmp = empObj ? isRepresentatifEligibleEmployee(empObj) : false;
    const isJember = isJemberDestination(suratData.tempatTujuan, suratData.tempat);

    const usedKategori = map[empId].map(b => b.keterangan);
    const available = KATEGORI_OPTIONS.find(opt => {
      if (opt.value === 'Representatif' && (!isKadisEmp || isJember)) return false;
      return opt.value === 'Lainnya' || !usedKategori.includes(opt.value);
    });
    const newVal = forcedCategory || (available ? available.value : 'Lainnya');

    let detail = "";
    let jumlah = 0;
    let dailyRate: number | undefined = undefined;

    if (newVal === "Uang Harian") {
      const isKetua = selectedEmployees.length > 0 && empId === selectedEmployees[0].id;
      const std = calculateStandardUangHarian(
        suratData.tempatTujuan,
        suratData.tglBerangkat,
        suratData.tglKembali,
        suratData.tempat
      );

      if (!isKetua && selectedEmployees.length > 0) {
        const ketuaId = selectedEmployees[0].id;
        const ketuaUh = (map[ketuaId] || []).find(b => b.keterangan === 'Uang Harian');
        if (ketuaUh && ketuaUh.jumlah > 0) {
          detail = ketuaUh.detail || "";
          jumlah = ketuaUh.jumlah || 0;
          dailyRate = ketuaUh.dailyRate;
        } else if (std.hasStandardRate) {
          detail = std.detailText;
          jumlah = std.totalJumlah;
          dailyRate = std.dailyRate;
        } else {
          detail = getUangHarianDetail();
        }
      } else if (std.hasStandardRate) {
        detail = std.detailText;
        jumlah = std.totalJumlah;
        dailyRate = std.dailyRate;
      } else {
        detail = getUangHarianDetail();
      }
    } else if (newVal === "Representatif") {
      const targetEmp = empObj || { nama: "", nip: "" };
      const repStd = calculateStandardRepresentatif(
        targetEmp,
        suratData.tempatTujuan,
        suratData.tglBerangkat,
        suratData.tglKembali,
        suratData.tempat
      );
      if (repStd.eligible) {
        detail = repStd.detailText;
        jumlah = repStd.totalJumlah;
        dailyRate = repStd.dailyRate;
      } else if (!isJember) {
        const durasi = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);
        const days = durasi > 0 ? durasi : 1;
        detail = getUangHarianDetail();
        dailyRate = STANDARD_RATE_REPRESENTATIF;
        jumlah = STANDARD_RATE_REPRESENTATIF * days;
      } else {
        detail = getUangHarianDetail();
        dailyRate = 0;
        jumlah = 0;
      }
    }

    map[empId].push({
      id: generateId(),
      keterangan: newVal,
      detail: detail,
      jumlah: jumlah,
      ...(dailyRate !== undefined && { dailyRate })
    });
    setBiayaMap(map);
  };

  const updateBiaya = (empId: string, itemId: string, field: keyof BiayaItem, value: any) => {
    const map = { ...biayaMap };
    const idx = map[empId].findIndex(i => i.id === itemId);
    if (idx > -1) {
      const item = map[empId][idx];
      const isKetua = selectedEmployees.length > 0 && empId === selectedEmployees[0].id;
      const empObj = selectedEmployees.find((e) => e.id === empId);

      let newDetail = item.detail;
      let newJumlah = item.jumlah;
      let newDailyRate = item.dailyRate;

      if (field === 'keterangan' && value === 'Uang Harian') {
        const std = calculateStandardUangHarian(
          suratData.tempatTujuan,
          suratData.tglBerangkat,
          suratData.tglKembali,
          suratData.tempat
        );

        if (!isKetua && selectedEmployees.length > 0) {
           const ketuaUh = (map[selectedEmployees[0].id] || []).find(b => b.keterangan === 'Uang Harian');
           if (ketuaUh && ketuaUh.jumlah > 0) {
               newDetail = ketuaUh.detail;
               newJumlah = ketuaUh.jumlah;
               newDailyRate = ketuaUh.dailyRate;
           } else if (std.hasStandardRate) {
               newDetail = std.detailText;
               newJumlah = std.totalJumlah;
               newDailyRate = std.dailyRate;
           } else {
               newDetail = newDetail || getUangHarianDetail();
           }
        } else if (std.hasStandardRate) {
           newDetail = std.detailText;
           newJumlah = std.totalJumlah;
           newDailyRate = std.dailyRate;
        } else {
           if (!newDetail) newDetail = getUangHarianDetail();
        }
        map[empId][idx] = { ...item, [field]: value, detail: newDetail, jumlah: newJumlah, dailyRate: newDailyRate };
      } else if (field === 'keterangan' && value === 'Representatif') {
        const repStd = calculateStandardRepresentatif(
          empObj || { nama: "", nip: "" },
          suratData.tempatTujuan,
          suratData.tglBerangkat,
          suratData.tglKembali,
          suratData.tempat
        );
        if (repStd.eligible) {
          newDetail = repStd.detailText;
          newJumlah = repStd.totalJumlah;
          newDailyRate = repStd.dailyRate;
        } else if (!isJemberDestination(suratData.tempatTujuan, suratData.tempat)) {
          const durasi = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);
          const days = durasi > 0 ? durasi : 1;
          newDetail = newDetail || getUangHarianDetail();
          newDailyRate = STANDARD_RATE_REPRESENTATIF;
          newJumlah = STANDARD_RATE_REPRESENTATIF * days;
        }
        map[empId][idx] = { ...item, [field]: value, detail: newDetail, jumlah: newJumlah, dailyRate: newDailyRate };
      } else {
        map[empId][idx] = { ...item, [field]: value };
      }

      // Sync Uang Harian to all other employees if the changed item is from Ketua, and is Uang Harian
      const updatedItem = map[empId][idx];
      if (isKetua && updatedItem.keterangan === 'Uang Harian' && (field === 'jumlah' || field === 'detail' || field === 'keterangan' || field === 'dailyRate')) {
         selectedEmployees.slice(1).forEach(emp => {
            if (map[emp.id]) {
                const uhIdx = map[emp.id].findIndex(i => i.keterangan === 'Uang Harian');
                if (uhIdx > -1) {
                    map[emp.id][uhIdx] = { 
                      ...map[emp.id][uhIdx], 
                      detail: updatedItem.detail, 
                      jumlah: updatedItem.jumlah,
                      dailyRate: updatedItem.dailyRate
                    };
                }
            }
         });
      }

      setBiayaMap(map);
    }
  };

  const removeBiaya = (empId: string, itemId: string) => {
    const map = { ...biayaMap };
    map[empId] = map[empId].filter(i => i.id !== itemId);
    setBiayaMap(map);
  };

  const handleDownloadExcel = async () => {
    if (selectedEmployees.length === 0) {
      toast.error("Daftar Penugasan Kosong", {
        description: "Tampaknya belum ada pegawai yang dipilih. Silakan kembali ke tab Surat Tugas dan pilih pegawai yang akan ditugaskan."
      });
      return;
    }

    const hasInvalidBiaya = selectedEmployees.some(emp => (biayaMap[emp.id] || []).some(item => typeof item.jumlah === 'number' && (item.jumlah < 0 || isNaN(item.jumlah))));
    if (hasInvalidBiaya) {
      toast.error("Tidak Dapat Diunduh", {
        description: "Terdapat rincian biaya dengan jumlah bernilai negatif atau tidak valid. Silakan periksa kembali."
      });
      return;
    }

    const toastId = toast.loading("Mempersiapkan file Excel...");
    setIsGeneratingExcel(true);

    try {
      await generateExcel(suratData, selectedEmployees, biayaMap, logoUrl);
      toast.success("Excel Berhasil Diunduh", {
        id: toastId,
        description: "File rincian, kwitansi, dan rekap sudah siap."
      });
      handleSaveToHistory(true);
    } catch(err: any) {
      console.error("EXCEL GENERATION ERROR:", err);
      toast.error("Gagal Menyusun Excel", {
        id: toastId,
        description: err.message || "Terjadi kesalahan saat membuat file excel. Harap periksa kembali isian kelengkapan data."
      });
    } finally {
      setIsGeneratingExcel(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (selectedEmployees.length === 0) {
      toast.error("Daftar Penugasan Kosong", {
        description: "Tampaknya belum ada pegawai yang dipilih. Silakan kembali ke tab Surat Tugas dan pilih pegawai yang akan ditugaskan."
      });
      return;
    }

    const hasInvalidBiaya = selectedEmployees.some(emp => (biayaMap[emp.id] || []).some(item => typeof item.jumlah === 'number' && (item.jumlah < 0 || isNaN(item.jumlah))));
    if (hasInvalidBiaya) {
      toast.error("Tidak Dapat Diunduh", {
        description: "Terdapat rincian biaya dengan jumlah bernilai negatif atau tidak valid. Silakan periksa kembali."
      });
      return;
    }

    const toastId = toast.loading("Mempersiapkan file PDF...");
    setIsGeneratingPDF(true);

    try {
      const { blob, filename } = generateBiayaPDF(suratData, selectedEmployees, biayaMap, logoUrl, { save: true });
      toast.success("PDF Berhasil Diunduh", {
        id: toastId,
        description: `${filename} (Rincian Biaya, Kuitansi, dan Rekap SPPD) siap digunakan.`
      });
      handleSaveToHistory(true);
    } catch(err: any) {
      console.error("PDF GENERATION ERROR:", err);
      toast.error("Gagal Menyusun PDF", {
        id: toastId,
        description: err.message || "Terjadi kesalahan saat membuat file pdf. Harap periksa kembali isian kelengkapan data."
      });
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const handlePrintLaporanBiaya = () => {
    if (selectedEmployees.length === 0) {
      toast.error("Daftar Penugasan Kosong", {
        description: "Tampaknya belum ada pegawai yang dipilih. Silakan kembali ke tab Surat Tugas dan pilih pegawai yang akan ditugaskan."
      });
      return;
    }

    const hasInvalidBiaya = selectedEmployees.some(emp => (biayaMap[emp.id] || []).some(item => typeof item.jumlah === 'number' && (item.jumlah < 0 || isNaN(item.jumlah))));
    if (hasInvalidBiaya) {
      toast.error("Tidak Dapat Dicetak", {
        description: "Terdapat rincian biaya dengan jumlah bernilai negatif atau tidak valid. Silakan periksa kembali."
      });
      return;
    }

    window.print();
  };

  const handleSaveToHistory = (isAutoSave: boolean = false) => {
    if (selectedEmployees.length === 0) {
      if (!isAutoSave) {
        toast.warning("Daftar Pegawai Kosong", {
          description: "Silakan pilih setidaknya satu pegawai di tab Surat Tugas sebelum menyimpan draf."
        });
      }
      return;
    }
    
    const hasInvalidBiaya = selectedEmployees.some(emp => (biayaMap[emp.id] || []).some(item => typeof item.jumlah === 'number' && (item.jumlah < 0 || isNaN(item.jumlah))));
    if (hasInvalidBiaya) {
      if (!isAutoSave) {
        toast.error("Tidak Dapat Disimpan", {
          description: "Terdapat rincian biaya dengan jumlah bernilai negatif atau tidak valid. Silakan periksa kembali."
        });
      }
      return;
    }

    if (!suratData.maksudPerjalanan && !suratData.tempatTujuan) {
      if (!isAutoSave) {
        toast.warning("Data Surat Belum Lengkap", {
          description: "Maksud perjalanan atau tempat tujuan sebaiknya diisi sebagai referensi riwayat."
        });
      }
    }
    
    const title = `${suratData.maksudPerjalanan || "Tanpa Judul"} - ${suratData.tempatTujuan || "Tanpa Tujuan"}`;
    
    // Check if duplicate history item
    const allHistory = historyItems;
    const cleanNoSurat = (suratData.noSurat || "").trim();
    const existingIndex = cleanNoSurat
      ? allHistory.findIndex(h => (h.suratData.noSurat || "").trim() === cleanNoSurat && h.suratData.tglSurat === suratData.tglSurat)
      : -1;
    
    // Determine existing ID taking into account both activeHistoryId and duplicate checker
    const detectedExistingId = activeHistoryId || (existingIndex !== -1 ? allHistory[existingIndex].id : null);
    
    if (detectedExistingId) {
      if (isAutoSave) {
        executeSaveHistory(detectedExistingId, isAutoSave, title);
        return;
      }
      setPendingSaveContext({ id: detectedExistingId, isAutoSave });
      setShowOverwriteDialog(true);
      return;
    }

    executeSaveHistory(null, isAutoSave, title);
  };

  const executeSaveHistory = async (overwriteId: string | null, isAutoSave: boolean, title?: string) => {
    if (isViewer) return;

    const defaultTitle = `${suratData.maksudPerjalanan || "Tanpa Judul"} - ${suratData.tempatTujuan || "Tanpa Tujuan"}`;
    const existing = overwriteId ? historyItems.find(h => h.id === overwriteId) : null;
    
    const historyItem: HistoryItem = {
      id: overwriteId || generateId(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      title: title || defaultTitle,
      suratData,
      selectedEmployees,
      biayaMap,
      createdBy: existing?.createdBy,
      activityLogs: existing?.activityLogs
    };
    
    try {
      const saveRes = overwriteId
        ? await HistoryDB.update(overwriteId, historyItem, email)
        : await HistoryDB.add(historyItem, email);

      if (!overwriteId) {
        // After successfully saving as a new draft, set it as the active item
        setActiveHistoryId(historyItem.id);
      }

      if (saveRes && saveRes.synced === false && saveRes.error) {
        toast.warning("Tersimpan Lokal (Menunggu Sinkron Database)", {
          description: `${saveRes.error}. Data aman di perangkat dan akan otomatis disinkronkan.`,
        });
      } else if (!isAutoSave) {
        toast.success(overwriteId ? "Draf Berhasil Diperbarui" : "Draf Berhasil Disimpan", {
          description: "Tersimpan ke database akun Anda dan dapat dibuka dari komputer mana saja.",
        });
      } else {
        toast.success("Riwayat Tersimpan Otomatis", {
          description: "Data rincian biaya telah disimpan ke database akun Anda.",
        });
      }
    } catch (err: any) {
      toast.error("Gagal Menyimpan Riwayat", {
        description: err.message || "Terjadi kendala saat menyimpan draf ke database."
      });
    }
  };

  if (selectedEmployees.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs max-w-xl mx-auto my-8">
        <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4 ring-8 ring-blue-50/50 dark:ring-blue-900/10">
          <Calculator className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Belum Ada Pegawai Dipilih</h3>
        <p className="text-slate-500 dark:text-slate-400 mt-2 text-sm leading-relaxed max-w-md">
          Untuk mengisi rincian biaya riil, uang harian, dan mencetak kuitansi SPPD, silakan pilih pegawai pada form Surat Tugas terlebih dahulu.
        </p>
        {onNavigateToSurat && (
          <Button onClick={onNavigateToSurat} className="mt-6 bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-2 h-11 px-6 font-semibold shadow-sm">
            <ArrowLeft className="w-4 h-4" />
            <span>Buka Form Surat Tugas & Pilih Pegawai</span>
          </Button>
        )}
      </div>
    );
  }

  // Ensure active emp id exists in selected
  const activeEmp = selectedEmployees.find(e => e.id === activeEmpId) || selectedEmployees[0];
  const currentBiaya = biayaMap[activeEmp.id] || [];
  const totalBiaya = currentBiaya.reduce((acc, crr) => acc + (crr.jumlah || 0), 0);
  const usedKategoriSet = new Set(currentBiaya.map(b => b.keterangan));
  const isActiveEmpKadis = isRepresentatifEligibleEmployee(activeEmp);
  const currentIsJember = isJemberDestination(suratData.tempatTujuan, suratData.tempat);
  const currentSbmRegion = getSbmRegion(suratData.tempatTujuan, suratData.tempat);
  const kadisEmployeeInList = selectedEmployees.find((emp) => isRepresentatifEligibleEmployee(emp));
  const hasAnyDestination = Boolean((suratData.tempatTujuan || suratData.tempat || "").trim());

  const grandTotalSemuaPegawai = selectedEmployees.reduce((sum, emp) => {
    const arr = biayaMap[emp.id] || [];
    return sum + arr.reduce((acc, curr) => acc + (curr.jumlah || 0), 0);
  }, 0);

  const quickAddCategories = KATEGORI_OPTIONS.filter((opt) => {
    if (opt.value === "Representatif" && (!isActiveEmpKadis || currentIsJember)) {
      return false;
    }
    return opt.value === "Lainnya" || !usedKategoriSet.has(opt.value);
  }).slice(0, 7);

  return (
    <div className="space-y-3.5 pb-4">
      {/* Top Unified Command & Action Bar (Zero Scroll Required) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl px-4 py-2.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {onNavigateToSurat && (
            <button
              type="button"
              onClick={onNavigateToSurat}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Surat Tugas</span>
            </button>
          )}
          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">|</span>
          {setSuratData && (
            <PPTKSelector suratData={suratData} setSuratData={setSuratData} compact />
          )}
          <LogoUpload logoUrl={logoUrl} setLogoUrl={setLogoUrl} compact />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            variant="outline"
            size="sm"
            className="h-8 px-3 text-xs border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5 mr-1.5" />
            Ringkasan
          </Button>
          {!isViewer && (
            <Button
              type="button"
              onClick={() => handleSaveToHistory(false)}
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 whitespace-nowrap shrink-0"
              disabled={hasInvalidBiaya}
            >
              <Save className="w-3.5 h-3.5 mr-1.5" />
              Simpan
            </Button>
          )}
          <Button
            type="button"
            onClick={handleDownloadExcel}
            size="sm"
            className={`h-8 px-3 text-xs text-white whitespace-nowrap shrink-0 ${
              hasInvalidBiaya ? "bg-slate-300 cursor-not-allowed" : "bg-emerald-600 hover:bg-emerald-700"
            }`}
            disabled={isGeneratingExcel || hasInvalidBiaya}
          >
            {isGeneratingExcel ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
            {isGeneratingExcel ? "Memproses..." : "Excel (.xlsx)"}
          </Button>
          <Button
            type="button"
            onClick={handleDownloadPDF}
            size="sm"
            className={`h-8 px-3.5 text-xs text-white whitespace-nowrap shrink-0 ${
              hasInvalidBiaya ? "bg-slate-300 cursor-not-allowed" : "bg-red-600 hover:bg-red-700"
            }`}
            disabled={isGeneratingPDF || hasInvalidBiaya}
          >
            {isGeneratingPDF ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <FileText className="w-3.5 h-3.5 mr-1.5" />}
            {isGeneratingPDF ? "Memproses..." : "Unduh PDF (A4)"}
          </Button>
        </div>
      </div>

      {/* Compact 1-Line SBM & Representatif Kadis Strip */}
      {(currentSbmRegion !== null || (kadisEmployeeInList && hasAnyDestination)) && (() => {
        const durasi = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);
        const days = durasi > 0 ? durasi : 1;
        const ratePerHari = currentSbmRegion?.rate ?? 0;
        const totalPerPerson = ratePerHari * days;
        const isJember = currentSbmRegion?.isJember ?? currentIsJember;
        const repTotalKadis = STANDARD_RATE_REPRESENTATIF * days;

        return (
          <div className={`px-3.5 py-2 border rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs ${
            isJember 
              ? "bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-100" 
              : "bg-blue-50/80 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/60 text-blue-900 dark:text-blue-100"
          }`}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              {currentSbmRegion ? (
                <>
                  <span className="font-semibold">
                    {isJember
                      ? "SBM Dalam Daerah (Jember)"
                      : `SBM ${currentSbmRegion.label}${suratData.tempatTujuan ? ` (${suratData.tempatTujuan})` : ""}`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-semibold">
                    Rp {ratePerHari.toLocaleString("id-ID")}/hari × {days} hr = Rp {totalPerPerson.toLocaleString("id-ID")}
                  </span>
                </>
              ) : (
                <span className="font-semibold">
                  Tujuan: {suratData.tempatTujuan || suratData.tempat}
                </span>
              )}

              {kadisEmployeeInList && !isJember && hasAnyDestination && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-violet-100 dark:bg-violet-900/50 text-violet-800 dark:text-violet-200 border border-violet-200 dark:border-violet-700/60">
                    + Representatif Kadis Rp {STANDARD_RATE_REPRESENTATIF.toLocaleString("id-ID")}/hr = Rp {repTotalKadis.toLocaleString("id-ID")}
                  </span>
                </>
              )}

              {kadisEmployeeInList && isJember && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
                    Kadis di Jember: tanpa Representatif
                  </span>
                </>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs bg-white dark:bg-slate-900 font-semibold whitespace-nowrap shrink-0"
              onClick={handleApplyStandardSbmToAll}
            >
              Terapkan ke Semua ({selectedEmployees.length})
            </Button>
          </div>
        );
      })()}

      {/* 1-Click Horizontal Employee Switcher Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 hide-scrollbar">
        {selectedEmployees.map((emp, i) => {
          const empItems = biayaMap[emp.id] || [];
          const empTotal = empItems.reduce((sum, b) => sum + (b.jumlah || 0), 0);
          const hasData = empItems.length > 0 && empTotal > 0;
          const isSelected = activeEmpId === emp.id || (activeEmpId === null && i === 0);
          return (
            <button
              key={emp.id}
              type="button"
              onClick={() => setActiveEmpId(emp.id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all border cursor-pointer ${
                isSelected
                  ? "bg-blue-600 border-blue-600 text-white shadow-xs"
                  : "bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 hover:border-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <span className={`font-mono text-[11px] tabular-nums ${isSelected ? "text-blue-100" : "text-slate-400"}`}>#{i + 1}</span>
              <span>{emp.nama.split(',')[0]}</span>
              <span className={`font-mono text-[11px] tabular-nums ${isSelected ? "text-blue-100" : hasData ? "text-emerald-700 dark:text-emerald-400" : "text-slate-400"}`}>
                {hasData ? `· Rp ${empTotal.toLocaleString("id-ID")}` : "· Kosong"}
              </span>
              {hasData ? (
                <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${isSelected ? "text-emerald-200" : "text-emerald-600"}`} />
              ) : (
                <AlertCircle className={`w-3.5 h-3.5 shrink-0 ${isSelected ? "text-amber-200" : "text-amber-500"}`} />
              )}
            </button>
          );
        })}
      </div>

      {/* Full-Width Cost Detail Card */}
      <Card className="overflow-hidden">
        <CardHeader className="py-2.5 px-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 space-y-0">
          <div className="min-w-0 flex-1">
            <CardTitle className="text-sm font-bold truncate">
              {activeEmp.nama}
              <span className="font-normal text-xs text-slate-500 ml-2">
                {activeEmp.jabatan}{activeEmp.bidang ? ` · ${activeEmp.bidang}` : ""} · No. {suratData.noSurat || "-"}
              </span>
            </CardTitle>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button 
              type="button"
              size="sm" 
              variant="outline" 
              className="border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 text-xs h-7.5 px-2.5 whitespace-nowrap"
              onClick={() => {
                const firstItem = currentBiaya[0];
                setCalcTarget({
                  empId: activeEmp.id,
                  itemId: firstItem ? firstItem.id : '',
                  itemKeterangan: firstItem ? (firstItem.keterangan || 'Biaya') : 'Kalkulator Cepat Biaya',
                  itemDetail: firstItem ? firstItem.detail : activeEmp.nama,
                  empNama: activeEmp.nama,
                  initialValue: firstItem ? (firstItem.jumlah || 0) : 0
                });
              }}
            >
              <Calculator className="w-3.5 h-3.5 mr-1" />
              Kalkulator
            </Button>
            <Button type="button" size="sm" className="text-xs h-7.5 px-3 bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap" onClick={() => addBiaya(activeEmp.id)}>
              <Plus className="w-3.5 h-3.5 mr-1" />
              Tambah Baris
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-3.5 space-y-3">
          {/* 1-Click Quick-Add Category Chips */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-medium text-slate-500 mr-1">Tambah Cepat:</span>
            {quickAddCategories.map((cat) => (
              <button
                key={cat.value}
                type="button"
                onClick={() => addBiaya(activeEmp.id, cat.value)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                <span>{cat.value}</span>
              </button>
            ))}
          </div>

          {currentBiaya.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg border-dashed">
              Belum ada rincian biaya. Klik salah satu tombol <strong>Tambah Cepat</strong> di atas atau <strong>Tambah Baris</strong>.
            </div>
          ) : (
            <div className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="overflow-x-auto w-full">
                <table className="w-full text-sm min-w-[640px]">
                  <thead className="text-slate-500 dark:text-slate-400 font-semibold border-b text-[11px] bg-slate-50 dark:bg-slate-800/50">
                    <tr>
                      <th className="py-2 px-3 text-left w-[170px]">Kategori Biaya</th>
                      <th className="py-2 px-3 text-left min-w-[220px]">Detail Perjalanan / Keterangan</th>
                      <th className="py-2 px-3 text-right w-[200px]">Jumlah (Rp)</th>
                      <th className="py-2 px-2 text-center w-11">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {currentBiaya.map((item) => (
                      <tr key={item.id} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-2 px-3">
                          <select 
                            aria-label={`Kategori biaya untuk ${activeEmp.nama}`}
                            className="flex h-8 w-full rounded-lg border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 cursor-pointer"
                            value={item.keterangan || "Lainnya"} 
                            onChange={e => updateBiaya(activeEmp.id, item.id, 'keterangan', e.target.value)}
                          >
                            {KATEGORI_OPTIONS.map(opt => {
                              const isUsed = usedKategoriSet.has(opt.value);
                              const isCurrent = item.keterangan === opt.value;
                              if (opt.value === "Representatif" && !isCurrent && (!isActiveEmpKadis || currentIsJember)) {
                                return null;
                              }
                              if (!isCurrent && isUsed && opt.value !== "Lainnya") {
                                return null;
                              }
                              return <option key={opt.value} value={opt.value}>{opt.label}</option>;
                            })}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          {(item.keterangan === 'Uang Harian' || item.keterangan === 'Representatif') ? (
                            <div className="flex items-center gap-2">
                              <Input 
                                className="h-8 text-xs bg-white dark:bg-slate-900 flex-1 min-w-[120px]"
                                placeholder='Cth: Surabaya 2 hari' 
                                value={item.detail || ""} 
                                onChange={e => updateBiaya(activeEmp.id, item.id, 'detail', e.target.value)} 
                              />
                              <div 
                                className={`flex items-center gap-1.5 border rounded-md px-2 h-8 w-[155px] shrink-0 ${
                                  item.keterangan === 'Representatif'
                                    ? "border-violet-300 dark:border-violet-700 bg-violet-50/70 dark:bg-violet-950/30 text-violet-900 dark:text-violet-100"
                                    : currentIsJember
                                    ? "border-amber-300 dark:border-amber-700 bg-amber-50/70 text-amber-900"
                                    : currentSbmRegion
                                    ? "border-blue-300 dark:border-blue-700 bg-blue-50/70 text-blue-900"
                                    : "border-slate-200 dark:border-slate-700 bg-slate-50"
                                }`}
                              >
                                <Label className="text-[10px] font-semibold whitespace-nowrap opacity-85">Harian:</Label>
                                <Input
                                  type="text"
                                  inputMode="numeric"
                                  className="h-6 text-[11px] bg-white dark:bg-slate-800 text-right font-mono tabular-nums font-bold px-1.5 border border-slate-200 w-full"
                                  placeholder={
                                    item.keterangan === 'Representatif'
                                      ? "150.000"
                                      : currentSbmRegion
                                      ? currentSbmRegion.rate.toLocaleString("id-ID")
                                      : "0"
                                  }
                                  value={item.dailyRate ? item.dailyRate.toLocaleString("id-ID") : ""}
                                  onChange={e => {
                                    const val = e.target.value.replace(/\D/g, "");
                                    const numVal = val ? Number(val) : 0;
                                    const map = { ...biayaMap };
                                    const idx = map[activeEmp.id].findIndex(i => i.id === item.id);
                                    if (idx > -1) {
                                      const durasi = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);
                                      const effectiveDays = durasi > 0 ? durasi : 1;
                                      const jumlah = numVal * effectiveDays;
                                      const isKetua = selectedEmployees.length > 0 && activeEmp.id === selectedEmployees[0].id;
                                      const updatedDetail = (item.detail || "").replace(/\s*\(@\s*Rp[^\)]*\)/gi, "").trim();

                                      map[activeEmp.id][idx] = { ...item, dailyRate: numVal, jumlah, detail: updatedDetail };

                                      if (isKetua && item.keterangan === 'Uang Harian') {
                                        selectedEmployees.slice(1).forEach(emp => {
                                          if (map[emp.id]) {
                                            const uhIdx = map[emp.id].findIndex(i => i.keterangan === 'Uang Harian');
                                            if (uhIdx > -1) {
                                              map[emp.id][uhIdx] = {
                                                ...map[emp.id][uhIdx],
                                                dailyRate: numVal,
                                                jumlah,
                                                detail: updatedDetail
                                              };
                                            }
                                          }
                                        });
                                      }

                                      setBiayaMap(map);
                                    }
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <Input 
                              className="h-8 text-xs bg-white dark:bg-slate-900"
                              placeholder='Opsional (Cth: KAI Eksekutif PP)' 
                              value={item.detail || ""} 
                              onChange={e => updateBiaya(activeEmp.id, item.id, 'detail', e.target.value)} 
                            />
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1.5 justify-end">
                            <Input 
                              type="text"
                              inputMode="numeric"
                              className={`text-right font-mono tabular-nums font-bold text-xs h-8 w-full ${item.jumlah < 0 ? 'bg-red-50 dark:bg-red-900/20 border-red-500 text-red-600 focus:ring-red-500' : 'bg-white dark:bg-slate-900'}`} 
                              value={item.jumlah === 0 ? "" : (item.jumlah < 0 ? `-Rp ${Math.abs(item.jumlah).toLocaleString("id-ID")}` : `Rp ${item.jumlah.toLocaleString("id-ID")}`)} 
                              onChange={e => {
                                let val = e.target.value.replace(/[^\d-]/g, "");
                                const isNegative = val.startsWith('-');
                                val = val.replace(/-/g, '');
                                if (isNegative) val = '-' + val;
                                const numVal = (val === '-' || val === '') ? 0 : Number(val);
                                if (isNegative) {
                                  toast.error("Validasi Error", { description: "Jumlah biaya seharusnya tidak negatif.", id: 'negative-input' });
                                }
                                updateBiaya(activeEmp.id, item.id, 'jumlah', numVal);
                              }} 
                              onKeyPress={(e) => {
                                if (!/[0-9\-]/.test(e.key)) {
                                  e.preventDefault();
                                }
                              }}
                            />
                            <Tooltip content="Hitung dengan Kalkulator">
                              <Button 
                                type="button"
                                variant="outline" 
                                aria-label={`Hitung biaya ${item.keterangan || "item"} dengan kalkulator`}
                                className={`p-0 h-8 w-8 shrink-0 border-slate-200 dark:border-slate-700 ${calcTarget?.itemId === item.id ? "bg-blue-100 border-blue-400 text-blue-700" : "bg-white text-slate-500 hover:text-blue-600"}`} 
                                onClick={() => {
                                  setCalcTarget({
                                    empId: activeEmp.id,
                                    itemId: item.id,
                                    itemKeterangan: item.keterangan || "Biaya",
                                    itemDetail: item.detail,
                                    empNama: activeEmp.nama,
                                    initialValue: item.jumlah || 0
                                  });
                                }}
                              >
                                <Calculator className="w-3.5 h-3.5" />
                              </Button>
                            </Tooltip>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center align-middle">
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label={`Hapus baris ${item.keterangan || "biaya"}`}
                            className="h-8 w-8 p-0 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30"
                            onClick={() => removeBiaya(activeEmp.id, item.id)}
                            title="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          
          {/* Compact Side-by-Side Total & Terbilang Footer */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-500">
                  Total {activeEmp.nama.split(',')[0]}
                </div>
                {totalBiaya > 0 && (
                  <div className="text-xs text-slate-700 dark:text-slate-300 italic truncate mt-0.5" title={`${terbilang(totalBiaya)} Rupiah`}>
                    "{terbilang(totalBiaya)} Rupiah"
                  </div>
                )}
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
                Rp {totalBiaya.toLocaleString("id-ID")}
              </div>
            </div>

            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  Total Dana Keseluruhan ({selectedEmployees.length} Pegawai)
                </div>
                <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400">
                  Akumulasi seluruh personil
                </div>
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                Rp {grandTotalSemuaPegawai.toLocaleString("id-ID")}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {showPreviewModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4 animate-in fade-in-0 duration-150"
          onClick={() => setShowPreviewModal(false)}
        >
          <div 
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-2xl w-full p-6 text-left animate-in zoom-in-95 duration-150 border border-slate-200/90 dark:border-slate-800 relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button 
              type="button"
              aria-label="Tutup ringkasan biaya"
              onClick={() => setShowPreviewModal(false)}
              className="absolute top-4 right-4 p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-200">Ringkasan Biaya</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Pratinjau total biaya perjalanan dinas untuk semua pegawai.</p>
            </div>
            
            {(() => {
              const mapData: Record<string, number> = {};
              selectedEmployees.forEach(emp => {
                const items = biayaMap[emp.id] || [];
                items.forEach(item => {
                  const cat = item.keterangan || "Lainnya";
                  mapData[cat] = (mapData[cat] || 0) + (item.jumlah || 0);
                });
              });
              
              const chartData = Object.keys(mapData)
                .map(key => ({ name: key, total: mapData[key] }))
                .filter(item => item.total > 0)
                .sort((a, b) => b.total - a.total);
                
              const colors = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];
                
              return (
                <div className="mb-8 pt-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-4 border-b border-slate-100 dark:border-slate-800/60 pb-2">Distribusi Anggaran</h3>
                  <div className="h-[200px] w-full">
                    {chartData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} layout="vertical" margin={{ top: 0, right: 30, left: 10, bottom: 0 }}>
                          <XAxis type="number" tickFormatter={(value) => `Rp${(value/1000).toLocaleString('id-ID')}k`} fontSize={11} tick={{ fill: '#64748b' }} axisLine={false} tickLine={false} />
                          <YAxis type="category" dataKey="name" fontSize={11} tick={{ fill: '#475569', fontWeight: 500 }} axisLine={false} tickLine={false} width={110} />
                          <RechartsTooltip 
                            formatter={(value: number) => [`Rp${value.toLocaleString('id-ID')}`, 'Total Biaya']}
                            cursor={{fill: 'var(--color-slate-100, #f1f5f9)'}}
                            contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)' }}
                          />
                          <Bar dataKey="total" radius={[0, 4, 4, 0]} barSize={24}>
                             {chartData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />
                             ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-sm text-slate-500 italic bg-slate-50 dark:bg-slate-800/30 rounded border border-dashed border-slate-200 dark:border-slate-700">
                        Belum ada distribusi biaya
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
            
            <div className="space-y-4">
              {selectedEmployees.map((emp, index) => {
                const biayaItems = biayaMap[emp.id] || [];
                const empTotal = biayaItems.reduce((acc, curr) => acc + (curr.jumlah || 0), 0);
                
                return (
                  <div key={emp.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                    <div className="flex justify-between items-center mb-3">
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{index + 1}. {emp.nama}</div>
                        <div className="text-xs text-slate-500">{emp.jabatan}</div>
                      </div>
                      <div className="font-bold text-lg text-emerald-600 dark:text-emerald-400">
                        Rp{empTotal.toLocaleString('id-ID')}
                      </div>
                    </div>
                    
                    {biayaItems.length > 0 ? (
                      <div className="space-y-2 mt-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                        {biayaItems.map((item, i) => {
                          const { perincian } = formatRincianBiayaItem(item);
                          return (
                            <div key={item.id || i} className="flex justify-between items-center text-sm">
                              <span className="text-slate-600 dark:text-slate-400">{perincian}</span>
                              <span className="text-slate-800 dark:text-slate-300 font-medium whitespace-nowrap ml-4">
                                Rp{(item.jumlah || 0).toLocaleString('id-ID')}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-sm text-slate-500 dark:text-slate-400 mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 italic">
                        Belum ada rincian biaya.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            
            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center bg-slate-100 dark:bg-slate-800 p-4 rounded-xl">
              <span className="font-bold text-slate-700 dark:text-slate-300 text-lg">Total Keseluruhan</span>
              <span className="text-2xl font-bold tracking-tight text-blue-600 dark:text-blue-400">
                Rp{selectedEmployees.reduce((acc, emp) => acc + (biayaMap[emp.id] || []).reduce((sum, item) => sum + (item.jumlah || 0), 0), 0).toLocaleString('id-ID')}
              </span>
            </div>
            
            <div className="mt-8 flex flex-col sm:flex-row justify-end items-center gap-3">
              <Button 
                onClick={handlePrintLaporanBiaya} 
                className="w-full sm:w-auto px-6 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Cetak / Simpan PDF
              </Button>
              <Button onClick={() => setShowPreviewModal(false)} variant="outline" className="w-full sm:w-auto px-6">
                Tutup Pratinjau
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          PRINT-ONLY OFFICIAL DINAS DOCUMENT FORMAT (@media print)
          Memanfaatkan CSS print-only untuk menghasilkan dokumen PDF
          Rincian Biaya, Kuitansi, dan Rekap SPPD yang rapi & presisi.
          ========================================================= */}
      <div className="hidden print-only text-black bg-white">
        {selectedEmployees.map((emp, empIdx) => {
          const items = biayaMap[emp.id] || [];
          const totalEmpBiaya = items.reduce((sum, item) => sum + (item.jumlah || 0), 0);
          const defaultPA = getPenggunaAnggaran(suratData.tglBerangkat || suratData.tglSurat);
          const defaultPPTK = getPPTK(suratData.tglKembali || suratData.tglBerangkat || suratData.tglSurat);
          const currentPPTK = suratData.pptk || defaultPPTK;

          return (
            <React.Fragment key={`print-page-${emp.id}`}>
              {/* PAGE 1: RINCIAN BIAYA PERJALANAN DINAS */}
              <div className={`p-4 ${empIdx > 0 ? "page-break-before" : ""}`}>
                {/* KOP SURAT */}
                <div className="flex items-center gap-4 border-b-2 border-black pb-3 mb-4">
                  {logoUrl && (
                    <img src={logoUrl} alt="Logo Dinas" className="w-14 h-16 object-contain" />
                  )}
                  <div className="text-center flex-1">
                    <div className="text-sm font-semibold tracking-wide">PEMERINTAH KABUPATEN JEMBER</div>
                    <div className="text-base font-bold tracking-tight">DINAS KOMUNIKASI DAN INFORMATIKA</div>
                    <div className="text-[10px] leading-tight mt-0.5">Jalan Nusantara Nomor 2, Kaliwates, Jember, Jawa Timur 68131</div>
                    <div className="text-[10px] leading-tight">Telepon (0331) 5102507, Pos-el: diskominfo@jemberkab.go.id</div>
                  </div>
                </div>

                <div className="text-center mb-4">
                  <div className="text-sm font-bold underline uppercase tracking-wider">RINCIAN BIAYA PERJALANAN DINAS</div>
                  <div className="text-xs mt-1">Lampiran SPD Nomor : {suratData.noSurat || "......................................................."}</div>
                  <div className="text-xs">Tanggal : {formatTanggal(suratData.tglSurat || "") || "........................"}</div>
                </div>

                {/* TABEL RINCIAN BIAYA */}
                <table className="w-full border-collapse border border-black text-xs mb-4">
                  <thead>
                    <tr className="bg-slate-100 font-bold text-center">
                      <th className="border border-black p-1.5 w-10">NO</th>
                      <th className="border border-black p-1.5 text-left">PERINCIAN BIAYA</th>
                      <th className="border border-black p-1.5 w-32 text-right">JUMLAH (RP)</th>
                      <th className="border border-black p-1.5 text-left w-48">KETERANGAN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item, idx) => {
                      const { perincian } = formatRincianBiayaItem(item);
                      return (
                        <tr key={`print-item-${item.id || idx}`}>
                          <td className="border border-black p-1.5 text-center align-top">{idx + 1}.</td>
                          <td className="border border-black p-1.5 align-top">
                            <div className="font-semibold">{perincian}</div>
                          </td>
                          <td className="border border-black p-1.5 text-right font-mono align-top">
                            Rp {(item.jumlah || 0).toLocaleString("id-ID")}
                          </td>
                          <td className="border border-black p-1.5 align-top text-[11px]"></td>
                        </tr>
                      );
                    })}
                    {items.length === 0 && (
                      <tr>
                        <td colSpan={4} className="border border-black p-3 text-center italic text-slate-500">
                          Tidak ada rincian biaya.
                        </td>
                      </tr>
                    )}
                    <tr className="font-bold bg-slate-50">
                      <td colSpan={2} className="border border-black p-2 text-right">JUMLAH TOTAL</td>
                      <td className="border border-black p-2 text-right font-mono">
                        Rp {totalEmpBiaya.toLocaleString("id-ID")}
                      </td>
                      <td className="border border-black p-2"></td>
                    </tr>
                  </tbody>
                </table>

                {/* TERBILANG */}
                <div className="text-xs italic font-semibold mb-6">
                  Terbilang : {terbilang(totalEmpBiaya)} Rupiah
                </div>

                {/* TANDA TANGAN */}
                <div className="grid grid-cols-2 gap-8 text-xs avoid-page-break">
                  <div className="text-center">
                    <div>Telah dibayar sejumlah</div>
                    <div className="font-semibold font-mono">Rp {totalEmpBiaya.toLocaleString("id-ID")}</div>
                    <div className="mt-2">Bendahara Pengeluaran,</div>
                    <div className="h-16"></div>
                    <div className="font-bold underline">{suratData.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom."}</div>
                    <div>NIP. {suratData.bendahara?.nip ? formatNIP(suratData.bendahara.nip) : "19840421 201903 1 005"}</div>
                  </div>

                  <div className="text-center">
                    <div>Jember, {suratData.tglKembali ? formatTanggal(suratData.tglKembali) : "........................"}</div>
                    <div>Telah menerima jumlah uang sebesar</div>
                    <div className="font-semibold font-mono">Rp {totalEmpBiaya.toLocaleString("id-ID")}</div>
                    <div className="mt-2">Yang Menerima,</div>
                    <div className="h-16"></div>
                    <div className="font-bold underline">{emp.nama}</div>
                    {isValidNip(emp.nip) && <div>NIP. {formatNIP(emp.nip)}</div>}
                  </div>
                </div>

                {/* MENGETAHUI / MENYETUJUI */}
                <div className="mt-6 pt-4 border-t border-dashed border-black text-center text-xs avoid-page-break">
                  <div className="font-semibold">PERHITUNGAN SPPD RAMPUNG</div>
                  <div className="mt-2 grid grid-cols-2 gap-4 max-w-lg mx-auto text-left">
                    <div>Ditetapkan sejumlah</div>
                    <div className="font-mono">: Rp {totalEmpBiaya.toLocaleString("id-ID")}</div>
                    <div>Yang telah dibayar semula</div>
                    <div className="font-mono">: Rp 0</div>
                    <div>Sisa kurang / lebih</div>
                    <div className="font-mono font-bold">: Rp {totalEmpBiaya.toLocaleString("id-ID")}</div>
                  </div>

                  <div className="mt-6 text-center">
                    <div>Mengetahui / Menyetujui,</div>
                    <div className="font-semibold">{defaultPA.jabatan}</div>
                    <div className="h-16"></div>
                    <div className="font-bold underline">{defaultPA.nama}</div>
                    <div>{defaultPA.pangkat}</div>
                    <div>NIP. {defaultPA.nip}</div>
                  </div>
                </div>
              </div>

              {/* PAGE 2: KUITANSI TANDA PEMBAYARAN */}
              {(() => {
                const { mainLine, subLine } = formatUntukPembayaranKwitansi(suratData, items);
                const tglPembayaranRef = suratData.tglKembali || suratData.tglBerangkat || suratData.tglSurat;
                const bulanTahunKwitansi = formatBulanTahunKwitansi(tglPembayaranRef);
                const bendaharaNamaKw = suratData.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom.";
                const bendaharaNipKw = suratData.bendahara?.nip ? formatNIP(suratData.bendahara.nip) : "19840421 201903 1 005";
                const paPangkatClean = formatPangkatTanpaGolongan(defaultPA.pangkat) || "Pembina Utama Muda";
                const empNipFormatted = isValidNip(emp.nip) ? formatNIP(emp.nip) : "";

                return (
                  <div className="p-1 sm:p-3 page-break-before">
                    <div className="border-[3.5px] border-black p-[2px] bg-white shadow-xs">
                      <div className="border border-black px-5 sm:px-7 py-6 sm:py-7 text-black font-sans">
                        {/* Title */}
                        <div className="text-center mb-6">
                          <div className="text-lg sm:text-xl font-extrabold uppercase tracking-wide">KWITANSI</div>
                        </div>

                        {/* Form Details */}
                        <div className="space-y-4 text-xs sm:text-[13px] mb-10">
                          {/* Row 1: Sudah Terima Dari */}
                          <div className="flex items-start">
                            <div className="w-40 sm:w-48 shrink-0 font-normal">Sudah Terima Dari</div>
                            <div className="w-5 text-center shrink-0">:</div>
                            <div className="flex-1 font-normal">Pengguna Anggaran Dinas Komunikasi dan Informatika</div>
                          </div>

                          {/* Row 2: Jumlah Uang */}
                          <div className="flex items-center">
                            <div className="w-40 sm:w-48 shrink-0 font-normal">Jumlah Uang</div>
                            <div className="w-5 text-center shrink-0">:</div>
                            <div
                              className="flex-1 border border-[#5b6570] rounded-lg px-4 py-2.5 font-extrabold text-sm sm:text-base tracking-tight"
                              style={{ backgroundColor: "#ebf3e8" }}
                            >
                              Rp. {totalEmpBiaya.toLocaleString("id-ID")}
                            </div>
                          </div>

                          {/* Row 3: Untuk Pembayaran */}
                          <div className="flex items-start pt-1">
                            <div className="w-40 sm:w-48 shrink-0 font-normal">Untuk Pembayaran</div>
                            <div className="w-5 text-center shrink-0">:</div>
                            <div className="flex-1 leading-relaxed text-justify sm:text-left">
                              <div>{mainLine}</div>
                              <div className="mt-0.5">{subLine}</div>
                            </div>
                          </div>

                          {/* Row 4: Terbilang */}
                          <div className="flex items-start pt-1">
                            <div className="w-40 sm:w-48 shrink-0 font-normal pt-2.5">Terbilang</div>
                            <div className="w-5 text-center shrink-0 pt-2.5">:</div>
                            <div
                              className="flex-1 border border-[#5b6570] rounded-lg px-4 py-3 min-h-[54px] font-bold italic text-xs sm:text-[13px] flex items-center"
                              style={{ backgroundColor: "#ebf3e8" }}
                            >
                              {terbilang(totalEmpBiaya)} Rupiah,-
                            </div>
                          </div>
                        </div>

                        {/* Date Line aligned over Penerima column */}
                        <div className="grid grid-cols-3 gap-3 text-xs text-center mb-1.5 mt-8">
                          <div />
                          <div />
                          <div className="whitespace-nowrap">
                            Jember,&nbsp;&nbsp;&nbsp;&nbsp;{bulanTahunKwitansi}
                          </div>
                        </div>

                        {/* 3-Column Signature Row */}
                        <div className="grid grid-cols-3 gap-2 sm:gap-4 text-xs text-center avoid-page-break">
                          <div className="flex flex-col items-center">
                            <div className="font-normal">Bendahara Pengeluaran</div>
                            <div className="h-24" />
                            <div className="font-bold underline uppercase text-[10.5px] sm:text-[11px] leading-tight">
                              {bendaharaNamaKw}
                            </div>
                            <div className="text-[10.5px] sm:text-[11px] mt-0.5">NIP. {bendaharaNipKw}</div>
                          </div>

                          <div className="flex flex-col items-center">
                            <div className="font-normal">Pejabat Pelaksana Teknis Kegiatan</div>
                            <div className="h-24" />
                            <div className="font-bold underline uppercase text-[10.5px] sm:text-[11px] leading-tight">
                              {currentPPTK.nama}
                            </div>
                            <div className="text-[10.5px] sm:text-[11px] mt-0.5">NIP. {formatNIP(currentPPTK.nip)}</div>
                          </div>

                          <div className="flex flex-col items-center">
                            <div className="font-normal">Penerima</div>
                            <div className="h-24" />
                            <div className="font-bold underline uppercase text-[10.5px] sm:text-[11px] leading-tight">
                              {emp.nama}
                            </div>
                            <div className="text-[10.5px] sm:text-[11px] mt-0.5">
                              {empNipFormatted ? `NIP. ${empNipFormatted}` : "NIP."}
                            </div>
                          </div>
                        </div>

                        {/* Bottom Centered Pengguna Anggaran Signature */}
                        <div className="mt-10 text-xs text-center avoid-page-break flex flex-col items-center">
                          <div className="font-bold leading-snug">Mengetahui dan menyetujui</div>
                          <div className="font-bold uppercase leading-snug">PENGGUNA ANGGARAN</div>
                          <div className="font-normal leading-snug">Dinas Komunikasi dan Informatika</div>
                          <div className="font-normal leading-snug">Kabupaten Jember</div>
                          <div className="h-20" />
                          <div className="font-bold underline uppercase text-[11px] sm:text-xs leading-tight">
                            {defaultPA.nama}
                          </div>
                          <div className="text-[11px] leading-snug mt-0.5">{paPangkatClean}</div>
                          <div className="text-[11px] leading-snug">NIP. {defaultPA.nip}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </React.Fragment>
          );
        })}

        {/* PAGE 3: REKAPITULASI BIAYA SPPD SELURUH PEGAWAI (PERSIS FORMAT EXCEL) */}
        {selectedEmployees.length > 0 && (() => {
          const suratYear = suratData.tglBerangkat ? parseLocalDate(suratData.tglBerangkat).getFullYear() : (suratData.tglSurat ? parseLocalDate(suratData.tglSurat).getFullYear() : 2026);
          const isJember = isJemberDestination(suratData.tempatTujuan, suratData.tempat);
          const kodeRekening = isJember ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";
          const paPejabat = getPenggunaAnggaran(suratData.tglBerangkat || suratData.tglSurat);
          const defaultPPTK = getPPTK(suratData.tglKembali || suratData.tglBerangkat || suratData.tglSurat);
          const pptkPejabat = suratData.pptk?.nama ? suratData.pptk : defaultPPTK;
          const bendaharaNama = suratData.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom.";
          const bendaharaNip = suratData.bendahara?.nip ? formatNIP(suratData.bendahara.nip) : "19840421 201903 1 005";

          return (
            <div className="p-4 page-break-before">
              {/* Header Title (Persis Excel A1:A3) */}
              <div className="text-center mb-2 pb-1 border-b-2 border-black">
                <div className="text-sm font-bold uppercase tracking-wide">Rekapitulasi Pembayaran Penggantian Biaya Perjalanan Dinas</div>
                <div className="text-sm font-bold uppercase tracking-wide">Anggaran Satuan Kerja Dinas Komunikasi dan Informatika</div>
                <div className="text-sm font-bold uppercase tracking-wide">Kabupaten Jember Tahun {suratYear}</div>
              </div>

              {/* Metadata DPA dll (Persis Excel A5:D10) */}
              <div className="text-[11px] space-y-1 mb-4">
                <div className="flex">
                  <div className="w-52 font-semibold">DPA/DPPA NO/ TANGGAL</div>
                  <div>: DPA/A.1/2.16.2.20.2.21.01.0000/001/{suratYear}</div>
                </div>
                <div className="flex">
                  <div className="w-52 font-semibold">PROGRAM</div>
                  <div>: Penunjang Urusan Pemerintah Daerah Kabupaten/ Kota</div>
                </div>
                <div className="flex">
                  <div className="w-52 font-semibold">KEGIATAN</div>
                  <div>: Penyediaan Jasa Penunjang Urusan Pemerintah Daerah</div>
                </div>
                <div className="flex">
                  <div className="w-52 font-semibold">SUB KEGIATAN</div>
                  <div>: Penyediaan Jasa Pelayanan Umum Kantor</div>
                </div>
                <div className="flex">
                  <div className="w-52 font-semibold">KODE REKENING</div>
                  <div>: {kodeRekening}</div>
                </div>
                <div className="flex">
                  <div className="w-52 font-semibold">BAGIAN BULAN</div>
                  <div>: {getBulanString(suratData.tglKembali || suratData.tglBerangkat)}</div>
                </div>
              </div>

              {/* Tabel Data 9 Kolom Persis Excel */}
              <table className="w-full border-collapse border border-black text-[10px] mb-3">
                <thead>
                  <tr className="bg-white font-bold text-center">
                    <th className="border border-black p-1.5 w-7">NO</th>
                    <th className="border border-black p-1.5 text-left">NAMA PENERIMA</th>
                    <th className="border border-black p-1.5 w-12">GOL</th>
                    <th className="border border-black p-1.5 w-16">TUJUAN</th>
                    <th className="border border-black p-1.5 w-24">TANGGAL PELAKSANAAN</th>
                    <th className="border border-black p-1.5 w-32">NO ST/SPPD</th>
                    <th className="border border-black p-1.5 text-left">KEPERLUAN</th>
                    <th className="border border-black p-1.5 text-right w-24">BIAYA (Rp.)</th>
                    <th className="border border-black p-1.5 w-24">ALAT ANGKUTAN YANG DIGUNAKAN</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedEmployees.map((emp, idx) => {
                    const items = biayaMap[emp.id] || [];
                    const empTotal = items.reduce((sum, item) => sum + (item.jumlah || 0), 0);
                    const hasTiketPesawat = items.some(item => `${item.keterangan || ""} ${item.detail || ""}`.toLowerCase().includes("pesawat"));
                    const transportText = hasTiketPesawat ? "Kendaraan Darat dan Udara" : "Kendaraan Darat";

                    const noSuratFormatted = suratData.noSurat
                      ? (suratData.noSurat.includes("/") ? suratData.noSurat : `800.1.11.1/${suratData.noSurat}/35.09.323/${suratYear}`)
                      : `800.1.11.1/100.14/35.09.323/${suratYear}`;

                    return (
                      <tr key={`rekap-print-${emp.id}`}>
                        <td className="border border-black p-1 text-center align-middle">{idx + 1}</td>
                        <td className="border border-black p-1 font-semibold align-middle">{emp.nama}</td>
                        <td className="border border-black p-1 text-center align-middle">
                          {(emp.golongan && emp.golongan.trim() !== "-")
                            ? emp.golongan.trim()
                            : (emp.pangkat && emp.pangkat.trim() !== "-" ? emp.pangkat.split('/')[0].trim() : "-")}
                        </td>
                        <td className="border border-black p-1 text-center align-middle">{suratData.tempatTujuan || "Jember"}</td>
                        <td className="border border-black p-1 text-center align-middle">{formatDateRange(suratData.tglBerangkat, suratData.tglKembali)}</td>
                        <td className="border border-black p-1 text-center align-middle">{noSuratFormatted}</td>
                        <td className="border border-black p-1 align-middle">{suratData.maksudPerjalanan || ""}</td>
                        <td className="border border-black p-1 text-right font-mono align-middle">
                          Rp {empTotal.toLocaleString("id-ID")},00
                        </td>
                        <td className="border border-black p-1 text-center align-middle">{transportText}</td>
                      </tr>
                    );
                  })}
                  <tr className="font-bold bg-white text-[11px]">
                    <td colSpan={7} className="border border-black p-1"></td>
                    <td className="border border-black p-1 text-right font-mono font-bold">
                      Rp {grandTotalSemuaPegawai.toLocaleString("id-ID")},00
                    </td>
                    <td className="border border-black p-1"></td>
                  </tr>
                </tbody>
              </table>

              {/* Terbilang */}
              <div className="text-xs italic font-bold mb-6">
                Terbilang : {terbilang(grandTotalSemuaPegawai)} Rupiah
              </div>

              {/* Tanda Tangan 3 Kolom Persis Excel */}
              <div className="grid grid-cols-3 gap-6 text-xs text-center avoid-page-break pt-2">
                <div>
                  <div>Menyetujui,</div>
                  <div>Pengguna Anggaran</div>
                  <div className="h-16"></div>
                  <div className="font-bold underline">{paPejabat.nama}</div>
                  <div>NIP. {paPejabat.nip}</div>
                </div>

                <div>
                  <div className="invisible">Space</div>
                  <div>Pejabat Pelaksana Teknis Kegiatan,</div>
                  <div className="h-16"></div>
                  <div className="font-bold underline">{pptkPejabat.nama}</div>
                  <div>NIP. {formatNIP(pptkPejabat.nip)}</div>
                </div>

                <div>
                  <div className="invisible">Space</div>
                  <div>Bendahara Pengeluaran,</div>
                  <div className="h-16"></div>
                  <div className="font-bold underline">{bendaharaNama}</div>
                  <div>NIP. {bendaharaNip}</div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      <ConfirmDialog
        isOpen={showOverwriteDialog}
        onClose={() => setShowOverwriteDialog(false)}
        onConfirm={() => {
          executeSaveHistory(pendingSaveContext.id, pendingSaveContext.isAutoSave);
          setShowOverwriteDialog(false);
        }}
        title="Simpan Perubahan Riwayat?"
        description="Apakah Anda ingin memperbarui/menimpa data riwayat sebelumnya dengan perubahan saat ini, atau menyimpannya sebagai riwayat (draf) baru?"
        confirmText="Ya, Timpa Data Lama"
        confirmButtonClass="bg-orange-600 hover:bg-orange-700 text-white"
        cancelText="Simpan Sebagai Data Baru"
        onCancel={() => {
          executeSaveHistory(null, pendingSaveContext.isAutoSave);
          setShowOverwriteDialog(false);
        }}
        icon={<Save className="w-10 h-10 text-orange-500 mb-4 mx-auto" />}
      />

      <CalculatorModal
        isOpen={calcTarget !== null}
        onClose={() => setCalcTarget(null)}
        onApply={(newAmount) => {
          if (calcTarget) {
            if (calcTarget.itemId) {
              updateBiaya(calcTarget.empId, calcTarget.itemId, 'jumlah', newAmount);
              toast.success("Biaya Berhasil Dihitung", {
                description: `${calcTarget.itemKeterangan}: Rp ${newAmount.toLocaleString("id-ID")}`
              });
            } else {
              // Add new row with computed amount
              const map = { ...biayaMap };
              if (!map[calcTarget.empId]) map[calcTarget.empId] = [];
              map[calcTarget.empId].push({
                id: generateId(),
                keterangan: "Lainnya",
                detail: "Hasil Perhitungan",
                jumlah: newAmount
              });
              setBiayaMap(map);
              toast.success("Baris Biaya Ditambahkan", {
                description: `Rp ${newAmount.toLocaleString("id-ID")}`
              });
            }
          }
        }}
        initialValue={calcTarget?.initialValue || 0}
        title={calcTarget?.itemId ? `Kalkulator: ${calcTarget.itemKeterangan}` : "Kalkulator Biaya Perjalanan"}
        subtitle={`${calcTarget?.empNama || activeEmp.nama}${calcTarget?.itemDetail ? ` • ${calcTarget.itemDetail}` : ''}`}
        travelDuration={calculateDuration(suratData.tglBerangkat, suratData.tglKembali)}
      />
    </div>
  );
}
