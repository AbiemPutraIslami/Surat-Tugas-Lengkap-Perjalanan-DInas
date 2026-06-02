import React, { useState, useEffect } from "react";
import { Employee, SuratData, BiayaPegawaiMap, BiayaItem, HistoryItem } from "@/types";
import { generateExcel } from "@/lib/excel-generator";
import { generateBiayaPDF } from "@/lib/pdf-generator";
import { generateId, calculateDuration } from "@/lib/utils";
import { terbilang } from "@/lib/terbilang";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button, Tooltip, ConfirmDialog } from "./ui";
import { Download, Plus, Trash2, Calculator, FileText, Save, Loader2, CheckCircle2, AlertCircle, Eye, X } from "lucide-react";
import { toast } from "sonner";
import { LogoUpload } from "./LogoUpload";
import { HistoryDB } from "@/lib/database";
import { BarChart, Bar, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, Cell } from "recharts";

interface Props {
  suratData: SuratData;
  selectedEmployees: Employee[];
  biayaMap: BiayaPegawaiMap;
  setBiayaMap: (b: BiayaPegawaiMap) => void;
  logoUrl: string;
  setLogoUrl: (l: string) => void;
  role?: string;
  email?: string;
  activeHistoryId: string | null;
  setActiveHistoryId: (id: string | null) => void;
}

const KATEGORI_OPTIONS = [
  { value: "Uang Harian", label: "Uang Harian" },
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

export function TabRincianBiaya({ suratData, selectedEmployees, biayaMap, setBiayaMap, logoUrl, setLogoUrl, role, email, activeHistoryId, setActiveHistoryId }: Props) {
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
  
  // Custom smart calculator state tied to a row
  const [activeCalc, setActiveCalc] = useState<{empId: string, itemId: string} | null>(null);
  const [calcInput, setCalcInput] = useState("");
  const hasInvalidBiaya = Object.values(biayaMap).some(items => items.some(item => typeof item.jumlah === 'number' && (item.jumlah < 0 || isNaN(item.jumlah))));

  const getUangHarianDetail = () => {
    const kota = suratData.tempatTujuan || "Kota Tujuan";
    const durasi = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);
    const hari = durasi > 0 ? durasi : "...";
    return `${kota} ${hari} hari`;
  };

  const addBiaya = (empId: string) => {
    const map = { ...biayaMap };
    if (!map[empId]) map[empId] = [];
    
    const usedKategori = map[empId].map(b => b.keterangan);
    const available = KATEGORI_OPTIONS.find(opt => opt.value === 'Lainnya' || !usedKategori.includes(opt.value));
    const newVal = available ? available.value : 'Lainnya';

    let detail = "";
    let jumlah = 0;
    let dailyRate: number | undefined = undefined;

    if (newVal === "Uang Harian") {
      const isKetua = selectedEmployees.length > 0 && empId === selectedEmployees[0].id;
      if (!isKetua && selectedEmployees.length > 0) {
        const ketuaId = selectedEmployees[0].id;
        const ketuaUh = (map[ketuaId] || []).find(b => b.keterangan === 'Uang Harian');
        if (ketuaUh) {
          detail = ketuaUh.detail || "";
          jumlah = ketuaUh.jumlah || 0;
          dailyRate = ketuaUh.dailyRate;
        } else {
          detail = getUangHarianDetail();
        }
      } else {
        detail = getUangHarianDetail();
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

      let newDetail = item.detail;
      let newJumlah = item.jumlah;
      let newDailyRate = item.dailyRate;

      if (field === 'keterangan' && value === 'Uang Harian') {
        if (!isKetua && selectedEmployees.length > 0) {
           const ketuaUh = (map[selectedEmployees[0].id] || []).find(b => b.keterangan === 'Uang Harian');
           if (ketuaUh) {
               newDetail = ketuaUh.detail;
               newJumlah = ketuaUh.jumlah;
               newDailyRate = ketuaUh.dailyRate;
           } else {
               newDetail = newDetail || getUangHarianDetail();
           }
        } else {
           if (!newDetail) newDetail = getUangHarianDetail();
        }
        map[empId][idx] = { ...item, [field]: value, detail: newDetail, jumlah: newJumlah, dailyRate: newDailyRate };
      } else {
        map[empId][idx] = { ...item, [field]: value };
      }

      // Sync Uang Harian to all other employees if the changed item is from Ketua, and is Uang Harian
      const updatedItem = map[empId][idx];
      if (isKetua && updatedItem.keterangan === 'Uang Harian' && (field === 'jumlah' || field === 'detail' || field === 'keterangan')) {
         selectedEmployees.slice(1).forEach(emp => {
            if (map[emp.id]) {
                const uhIdx = map[emp.id].findIndex(i => i.keterangan === 'Uang Harian');
                if (uhIdx > -1) {
                    map[emp.id][uhIdx] = { ...map[emp.id][uhIdx], detail: updatedItem.detail, jumlah: updatedItem.jumlah };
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

    const hasInvalidBiaya = Object.values(biayaMap).some(items => items.some(item => item.jumlah <= 0));
    if (hasInvalidBiaya) {
      toast.error("Tidak Dapat Diunduh", {
        description: "Terdapat rincian biaya dengan jumlah bernilai 0 atau negatif. Silakan periksa kembali."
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

    const hasInvalidBiaya = Object.values(biayaMap).some(items => items.some(item => item.jumlah <= 0));
    if (hasInvalidBiaya) {
      toast.error("Tidak Dapat Diunduh", {
        description: "Terdapat rincian biaya dengan jumlah bernilai 0 atau negatif. Silakan periksa kembali."
      });
      return;
    }

    const toastId = toast.loading("Mempersiapkan file PDF...");
    setIsGeneratingPDF(true);

    try {
      generateBiayaPDF(suratData, selectedEmployees, biayaMap, logoUrl);
      toast.success("PDF Berhasil Diunduh", {
        id: toastId,
        description: "File rincian, kwitansi, dan rekap sudah siap."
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

  const handleSaveToHistory = (isAutoSave: boolean = false) => {
    if (selectedEmployees.length === 0) {
      if (!isAutoSave) {
        toast.warning("Daftar Pegawai Kosong", {
          description: "Silakan pilih setidaknya satu pegawai di tab Surat Tugas sebelum menyimpan draf."
        });
      }
      return;
    }
    
    const hasInvalidBiaya = Object.values(biayaMap).some(items => items.some(item => item.jumlah <= 0));
    if (hasInvalidBiaya) {
      if (!isAutoSave) {
        toast.error("Tidak Dapat Disimpan", {
          description: "Terdapat rincian biaya dengan jumlah bernilai 0 atau negatif. Silakan periksa kembali."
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
    const existingIndex = allHistory.findIndex(h => h.suratData.noSurat && h.suratData.tglSurat && h.suratData.noSurat === suratData.noSurat && h.suratData.tglSurat === suratData.tglSurat);
    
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

  const executeSaveHistory = (overwriteId: string | null, isAutoSave: boolean, title?: string) => {
    if (isViewer) return;

    const defaultTitle = `${suratData.maksudPerjalanan || "Tanpa Judul"} - ${suratData.tempatTujuan || "Tanpa Tujuan"}`;
    const historyItem: HistoryItem = {
      id: overwriteId || generateId(),
      createdAt: new Date().toISOString(),
      title: title || defaultTitle,
      suratData,
      selectedEmployees,
      biayaMap,
    };
    
    try {
      if (overwriteId) {
        HistoryDB.update(overwriteId, historyItem);
      } else {
        HistoryDB.add(historyItem);
        // After successfully saving as a new draft, set it as the active item
        setActiveHistoryId(historyItem.id);
      }

      if (!isAutoSave) {
        toast.success(overwriteId ? "Draf Berhasil Diperbarui" : "Draf Berhasil Disimpan", {
          description: "Anda dapat memuat kembali draf ini kapan saja melalui tab Riwayat."
        });
      } else {
        toast.success("Riwayat Tersimpan Otomatis", {
          description: "Data rincian biaya juga telah disimpan secara otomatis ke Riwayat."
        });
      }
    } catch (err: any) {
      toast.error("Gagal Menyimpan Riwayat", {
        description: err.message || "Terjadi kendala memori pada peramban. Tidak dapat menyimpan draf."
      });
    }
  };

  if (selectedEmployees.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <Calculator className="w-12 h-12 text-slate-300 mb-4" />
        <h3 className="text-lg font-medium text-slate-900 dark:text-slate-100">Belum ada pegawai</h3>
        <p className="text-slate-500 dark:text-slate-400 mt-2">Silakan pilih pegawai yang ditugaskan di tab "Surat Tugas" terlebih dahulu.</p>
      </div>
    );
  }

  // Ensure active emp id exists in selected
  const activeEmp = selectedEmployees.find(e => e.id === activeEmpId) || selectedEmployees[0];
  const currentBiaya = biayaMap[activeEmp.id] || [];
  const totalBiaya = currentBiaya.reduce((acc, crr) => acc + (crr.jumlah || 0), 0);
  const usedKategoriSet = new Set(currentBiaya.map(b => b.keterangan));

  const grandTotalSemuaPegawai = selectedEmployees.reduce((sum, emp) => {
    const arr = biayaMap[emp.id] || [];
    return sum + arr.reduce((acc, curr) => acc + (curr.jumlah || 0), 0);
  }, 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 relative">
      <div className="lg:col-span-1 space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Pegawai Tersinkron</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {selectedEmployees.map((emp, i) => {
              const hasData = (biayaMap[emp.id] || []).length > 0 && (biayaMap[emp.id] || []).some(b => b.jumlah > 0);
              return (
                <button
                  key={emp.id}
                  onClick={() => setActiveEmpId(emp.id)}
                  className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors border group ${
                    activeEmpId === emp.id || (activeEmpId===null && i===0) 
                    ? "bg-slate-900 border-slate-900 text-white" 
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{emp.nama}</div>
                      <div className={activeEmpId === emp.id ? "text-slate-300 text-xs mt-0.5" : "text-slate-500 dark:text-slate-400 text-xs mt-0.5"}>
                        Tab {i + 1}
                      </div>
                    </div>
                    <Tooltip content={hasData ? "Rincian Terisi" : "Rincian Kosong"}>
                      <span className={`shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-full mt-0.5 transition-colors ${
                        activeEmpId === emp.id 
                          ? (hasData ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300')
                          : (hasData ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400' : 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400')
                      }`}>
                        {hasData ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                      </span>
                    </Tooltip>
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        <LogoUpload logoUrl={logoUrl} setLogoUrl={setLogoUrl} />

        <div className="space-y-3 mt-4">
          <Button onClick={() => setShowPreviewModal(true)} variant="outline" className={`w-full text-sm h-12 shadow-sm transition-colors border-slate-300 dark:border-slate-700`}>
            <Eye className="w-4 h-4 mr-2" />
            Lihat Ringkasan Biaya
          </Button>
          <Tooltip content="Mulai Proses Unduh File PDF" className="w-full">
            <Button onClick={handleDownloadPDF} className={`w-full text-sm h-12 text-white shadow-sm transition-colors ${hasInvalidBiaya ? 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed' : 'bg-red-600 hover:bg-red-700'}`} disabled={isGeneratingPDF || hasInvalidBiaya}>
              {isGeneratingPDF ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileText className="w-4 h-4 mr-2" />}
              {isGeneratingPDF ? "Mempersiapkan File..." : "Unduh PDF (Rincian, Kwitansi & Rekap)"}
            </Button>
          </Tooltip>
          <Tooltip content="Mulai Proses Unduh File Microsoft Excel (.xlsx)" className="w-full">
            <Button onClick={handleDownloadExcel} className={`w-full text-sm h-12 text-white shadow-sm transition-colors ${hasInvalidBiaya ? 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700'}`} disabled={isGeneratingExcel || hasInvalidBiaya}>
              {isGeneratingExcel ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
              {isGeneratingExcel ? "Mempersiapkan File..." : "Unduh Excel (Rincian, Kwitansi & Rekap)"}
            </Button>
          </Tooltip>
          {!isViewer && (
          <div className="flex gap-3">
            <Tooltip content="Simpan Data Rincian Sebagai Draft Di Riwayat" className="w-full flex-1">
              <Button onClick={() => handleSaveToHistory(false)} variant="outline" className={`w-full flex-1 text-sm h-11 transition-colors ${hasInvalidBiaya ? 'border-slate-200 text-slate-400 dark:border-slate-800 cursor-not-allowed' : 'border-blue-200 dark:border-blue-800/60 text-blue-700 hover:bg-blue-50 dark:bg-blue-900/40'}`} disabled={hasInvalidBiaya}>
                <Save className="w-4 h-4 mr-2" />
                Simpan Riwayat
              </Button>
            </Tooltip>
          </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-3">
        <Card className="min-h-[500px]">
          <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
            <div>
              <CardTitle>Rincian Biaya: {activeEmp.nama}</CardTitle>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{activeEmp.jabatan}{activeEmp.bidang ? ` (${activeEmp.bidang})` : ""} | Lampiran: {suratData.noSurat || "-"}</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => addBiaya(activeEmp.id)}>
                <Plus className="w-4 h-4 mr-2" />
                Tambah Biaya Baru
              </Button>
            </div>
          </CardHeader>

          {/* Calculator Floating Widget */}
          {activeCalc && (
             <div className="bg-[#202020] fixed sm:absolute sm:top-1/4 sm:right-8 top-1/4 left-1/2 -translate-x-1/2 sm:translate-x-0 sm:left-auto rounded-xl shadow-2xl border border-[#333] z-50 w-[90vw] sm:w-[320px] max-w-[320px] overflow-hidden flex flex-col select-none font-sans">
               <div className="flex justify-between items-center p-3 text-xs font-medium text-slate-300 bg-[#202020]">
                 <div className="flex items-center gap-2 text-blue-400">
                   <Calculator className="w-4 h-4" />
                   Alat Hitung
                 </div>
                 <button onClick={() => setActiveCalc(null)} className="text-slate-400 dark:text-slate-400 hover:text-white hover:bg-red-50 dark:hover:bg-red-900/300 rounded px-2 py-1 transition-colors">✕ Tutup</button>
               </div>
               
               <div className="px-1 pb-1 pt-2">
                 <input
                   autoFocus
                   type="text"
                   className="w-full bg-transparent text-right text-4xl text-white font-semibold mb-2 mt-2 px-3 min-h-[50px] outline-none tracking-wide placeholder-slate-500 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                   placeholder="0"
                   value={calcInput.replace(/\*/g, '×').replace(/\//g, '÷')}
                   onChange={(e) => {
                     let val = e.target.value.replace(/×/g, '*').replace(/÷/g, '/');
                     val = val.replace(/[^0-9+\-*/.,()]/g, '');
                     setCalcInput(val);
                   }}
                   onKeyDown={(e) => {
                     if (e.key === 'Enter' || e.key === '=') {
                       e.preventDefault();
                       try {
                         const evalStr = calcInput.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.');
                         const result = new Function('return ' + (evalStr || '0'))();
                         if (!isFinite(result)) setCalcInput("Error");
                         else {
                           setCalcInput(result.toString());
                           updateBiaya(activeCalc.empId, activeCalc.itemId, 'jumlah', result);
                         }
                       } catch (err) {
                         setCalcInput("Error");
                       }
                     } else if (e.key === 'Escape') {
                       setActiveCalc(null);
                     }
                   }}
                 />
                 
                 <div className="grid grid-cols-4 gap-[2px] bg-black/50 p-1">
                    {[
                      { l: 'CE', a: 'CE' }, { l: 'C', a: 'C' }, { l: '⌫', a: 'BACK' }, { l: '÷', a: '/' },
                      { l: '7', a: '7' }, { l: '8', a: '8' }, { l: '9', a: '9' }, { l: '×', a: '*' },
                      { l: '4', a: '4' }, { l: '5', a: '5' }, { l: '6', a: '6' }, { l: '−', a: '-' },
                      { l: '1', a: '1' }, { l: '2', a: '2' }, { l: '3', a: '3' }, { l: '+', a: '+' },
                      { l: '000', a: '000' }, { l: '0', a: '0' }, { l: ',', a: '.' }, { l: '=', a: '=' }
                    ].map((btn, i) => (
                      <button 
                        key={i}
                        onClick={() => {
                          if (btn.a === 'C' || btn.a === 'CE') setCalcInput("");
                          else if (btn.a === 'BACK') setCalcInput(prev => prev.slice(0, -1));
                          else if (btn.a === '=') {
                            try {
                              const evalStr = calcInput.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.');
                              const result = new Function('return ' + (evalStr || '0'))();
                              if (!isFinite(result)) setCalcInput("Error");
                              else {
                                setCalcInput(result.toString());
                                updateBiaya(activeCalc.empId, activeCalc.itemId, 'jumlah', result);
                              }
                            } catch (e) {
                              setCalcInput("Error");
                            }
                          }
                          else if (btn.a) {
                            if (calcInput === "Error") setCalcInput(btn.a);
                            else setCalcInput(prev => prev + btn.a);
                          }
                        }}
                        className={`h-14 font-medium text-lg transition-colors flex items-center justify-center ${
                          btn.a === '=' ? "bg-blue-500 text-white hover:bg-blue-400" :
                          ['/','*','-','+','C','CE','BACK'].includes(btn.a) ? "bg-[#333333] text-white hover:bg-[#3b3b3b]" :
                          "bg-[#2a2a2a] text-white hover:bg-[#323232]"
                        }`}
                      >
                        {btn.l}
                      </button>
                    ))}
                 </div>
                 <div className="p-2 text-center text-[11px] text-slate-400 dark:text-slate-400 mt-1">
                   Tekan <strong className="text-blue-400">(=)</strong> untuk menyimpan hasil hitungan ke kolom biaya.
                 </div>
               </div>
             </div>
          )}

          <CardContent className="pt-6">
            {currentBiaya.length === 0 ? (
              <div className="text-center py-10 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg border-dashed">
                Belum ada rincian biaya. Klik <strong>"Tambah Biaya Baru"</strong> untuk mulai.
              </div>
            ) : (
              <div className="overflow-x-auto space-y-4">
                <table className="w-full text-sm min-w-[600px]">
                  <thead className="text-slate-500 dark:text-slate-400 font-medium border-b border-t uppercase text-[11px] tracking-wider bg-slate-50 dark:bg-slate-800/50">
                    <tr>
                      <th className="py-3 px-3 text-left w-1/4">Kategori Biaya</th>
                      <th className="py-3 px-2 text-left">Detail Perjalanan / Keterangan Tambahan</th>
                      <th className="py-3 px-2 text-right w-[200px]">Jumlah Biaya (Rp)</th>
                      <th className="py-3 px-2 text-center w-12">Hapus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {currentBiaya.map((item) => (
                      <tr key={item.id} className="group hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-2 px-1">
                          <select 
                            className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent cursor-pointer shadow-sm"
                            value={item.keterangan || "Lainnya"} 
                            onChange={e => updateBiaya(activeEmp.id, item.id, 'keterangan', e.target.value)}
                          >
                            {KATEGORI_OPTIONS.map(opt => {
                              const isUsed = usedKategoriSet.has(opt.value);
                              const isCurrent = item.keterangan === opt.value;
                              if (!isCurrent && isUsed && opt.value !== "Lainnya") {
                                return null;
                              }
                              return <option key={opt.value} value={opt.value}>{opt.label}</option>;
                            })}
                          </select>
                        </td>
                        <td className="py-2 px-1">
                          {item.keterangan === 'Uang Harian' ? (
                            <div className="flex items-center gap-2">
                              <Input 
                                className="h-10 text-[13px] bg-white dark:bg-slate-900 flex-1 min-w-[120px]"
                                placeholder='Opsional (Contoh: "Jakarta 2 hari")' 
                                value={item.detail || ""} 
                                onChange={e => updateBiaya(activeEmp.id, item.id, 'detail', e.target.value)} 
                              />
                              <div className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-900/50 px-2 h-10 w-[160px] shrink-0">
                                <Label className="text-[10px] text-slate-500 font-medium whitespace-nowrap">Rate/Hari:</Label>
                                <Input
                                  type="text"
                                  inputMode="numeric"
                                  className="h-7 text-[12px] bg-white dark:bg-slate-800 text-right font-mono font-medium px-2 border-slate-300 dark:border-slate-600 w-full"
                                  placeholder="0"
                                  value={item.dailyRate ? item.dailyRate.toLocaleString("id-ID") : ""}
                                  onChange={e => {
                                    const val = e.target.value.replace(/\D/g, "");
                                    const numVal = val ? Number(val) : 0;
                                    const map = { ...biayaMap };
                                    const idx = map[activeEmp.id].findIndex(i => i.id === item.id);
                                    if (idx > -1) {
                                      const durasi = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);
                                      const jumlah = numVal * (durasi > 0 ? durasi : 0);
                                      map[activeEmp.id][idx] = { ...item, dailyRate: numVal, jumlah };
                                      setBiayaMap(map);
                                    }
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <Input 
                              className="h-10 text-[13px] bg-white dark:bg-slate-900"
                              placeholder='Opsional (Contoh: "Jakarta 2 hari")' 
                              value={item.detail || ""} 
                              onChange={e => updateBiaya(activeEmp.id, item.id, 'detail', e.target.value)} 
                            />
                          )}
                        </td>
                        <td className="py-2 px-1">
                          <div className="flex items-center gap-1.5 justify-end">
                            <Input 
                              type="text" 
                              inputMode="numeric"
                              className={`text-right font-mono font-bold text-[15px] h-10 w-full ${item.jumlah < 0 ? 'bg-red-50 dark:bg-red-900/20 border-red-500 text-red-600 focus:ring-red-500' : 'bg-white dark:bg-slate-900'}`} 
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
                            <Tooltip content="Buka Kalkulator">
                              <Button 
                                variant="outline" 
                                className={`p-0 h-10 w-11 flex-shrink-0 border-slate-300 dark:border-slate-700 transition-colors ${activeCalc?.itemId === item.id ? "bg-blue-50 dark:bg-blue-900/40 border-blue-300 text-blue-600" : "bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-slate-50 dark:hover:bg-slate-800"}`} 
                                onClick={() => {
                                  setActiveCalc({ empId: activeEmp.id, itemId: item.id });
                                  setCalcInput(item.jumlah ? item.jumlah.toString() : "");
                                }}
                              >
                                <Calculator className="w-[18px] h-[18px]" />
                              </Button>
                            </Tooltip>
                          </div>
                        </td>
                        <td className="py-2 px-1 text-center align-middle">
                          <Tooltip content="Hapus baris biaya ini" className="inline-flex">
                            <Button variant="ghost" className="h-9 w-9 p-0 text-slate-300 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => removeBiaya(activeEmp.id, item.id)}>
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </Tooltip>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4} className="py-2 px-1">
                        <Button 
                          variant="ghost" 
                          className="w-full h-10 border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                          onClick={() => addBiaya(activeEmp.id)}
                        >
                          <Plus className="w-4 h-4 mr-2" />
                          Tambah Baris Biaya
                        </Button>
                      </td>
                    </tr>
                    <tr className="border-t-2 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                      <td colSpan={2} className="py-4 text-right font-bold text-slate-700 dark:text-slate-300 pr-5 uppercase text-xs tracking-wider">Total Biaya (Pegawai Ini):</td>
                      <td className="py-4 px-2 text-right font-bold font-mono text-[18px] text-blue-700 dark:text-blue-400 pr-14">
                        Rp {totalBiaya.toLocaleString("id-ID")}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            
            {/* Show Grand Total & Terbilang */}
            {grandTotalSemuaPegawai > 0 && (
              <div className="mt-6 space-y-3">
                {/* Grand Total All */}
                <div className="p-4 bg-green-50 dark:bg-emerald-950/30 justify-between items-center flex border border-green-200 dark:border-emerald-800/50 rounded-lg shadow-sm">
                  <div>
                    <div className="text-[12px] uppercase text-green-700 dark:text-emerald-400 font-bold tracking-wider">
                      💵 Total Dana Keseluruhan (Semua Pegawai)
                    </div>
                    <div className="text-xs text-green-600 dark:text-emerald-500 mt-0.5 font-medium">Akumulasi total rincian biaya dari seluruh pegawai</div>
                  </div>
                  <div className="text-2xl font-bold font-mono text-green-700 dark:text-emerald-400">
                    Rp {grandTotalSemuaPegawai.toLocaleString("id-ID")}
                  </div>
                </div>

                {/* Terbilang Individual */}
                {totalBiaya > 0 && (
                  <div className="p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-800/50 rounded-lg">
                    <div className="text-[11px] uppercase text-blue-600 dark:text-blue-400 font-bold mb-1 tracking-wider flex items-center gap-1.5">
                      ✨ Terbilang Otomatis (Pegawai Ini)
                    </div>
                    <div className="font-medium text-slate-800 dark:text-slate-200 italic text-[15px] leading-relaxed">
                      "{terbilang(totalBiaya)} Rupiah"
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {showPreviewModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" onClick={() => setShowPreviewModal(false)}>
          <div 
            className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-2xl w-full p-6 text-left animate-in zoom-in-95 duration-200 border border-slate-100 dark:border-slate-800 relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button 
              onClick={() => setShowPreviewModal(false)}
              className="absolute top-4 right-4 p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors"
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
                        {biayaItems.map((item, i) => (
                          <div key={item.id || i} className="flex justify-between items-center text-sm">
                            <span className="text-slate-600 dark:text-slate-400">{item.kategori} {item.keterangan ? `(${item.keterangan})` : ''}</span>
                            <span className="text-slate-800 dark:text-slate-300 font-medium whitespace-nowrap ml-4">
                              Rp{(item.jumlah || 0).toLocaleString('id-ID')}
                            </span>
                          </div>
                        ))}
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
            
            <div className="mt-8 flex justify-end">
              <Button onClick={() => setShowPreviewModal(false)} className="w-full sm:w-auto px-8">
                Tutup Pratinjau
              </Button>
            </div>
          </div>
        </div>
      )}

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
    </div>
  );
}
