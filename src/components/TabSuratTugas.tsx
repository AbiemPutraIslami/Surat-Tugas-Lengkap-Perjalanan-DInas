import React, { useState, useEffect, useRef } from "react";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { EmployeeDB, TemplateDB, TemplateItem, ConfigDB, SuratConfigItem, HistoryDB } from "@/lib/database";
import { generateWord } from "@/lib/doc-generator";
import { getPenggunaAnggaran, getPPTK, parseLocalDate, calculateDuration } from "@/lib/utils";
import { isJawaTimurDestination, isJemberDestination } from "@/lib/rate-standards";
import { ServerAPI } from "@/lib/server-api";
import { PPTKSelector } from "./PPTKSelector";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button, Tooltip, Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "./ui";
import { TemplateGeneratorCard } from "./TemplateGeneratorCard";
import { LaporanKunjunganCard } from "./LaporanKunjunganCard";
import { 
  FileText, Download, CheckCircle, Upload, Trash2, Database, Loader2, Edit2, 
  Save, BookOpen, ArrowRight, Sparkles, 
  MapPin, Calendar, Users, CheckCircle2, ChevronRight, Check,
  AlertCircle, Printer, Sliders, UserPlus, X
} from "lucide-react";
import { toast } from "sonner";

interface Props {
  suratData: SuratData;
  setSuratData: React.Dispatch<React.SetStateAction<SuratData>>;
  selectedEmployees: Employee[];
  setSelectedEmployees: (e: Employee[]) => void;
  biayaMap?: BiayaPegawaiMap;
  logoUrl?: string;
  role?: string;
  email?: string;
  activeHistoryId?: string | null;
  setActiveHistoryId?: (id: string | null) => void;
  onNavigateToBiaya?: () => void;
}

export function TabSuratTugas({ 
  suratData, 
  setSuratData, 
  selectedEmployees, 
  setSelectedEmployees, 
  biayaMap,
  logoUrl,
  role, 
  email,
  activeHistoryId,
  setActiveHistoryId,
  onNavigateToBiaya
}: Props) {
  const [dbEmployees, setDbEmployees] = useState<Employee[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<TemplateItem[]>([]);
  const [configs, setConfigs] = useState<SuratConfigItem[]>([]);
  const [configLoadOpen, setConfigLoadOpen] = useState(false);
  const [newConfigName, setNewConfigName] = useState("");
  const [templateFile, setTemplateFile] = useState<{name: string, content: string | ArrayBuffer, id?: string} | null>(null);
  const [searchPegawai, setSearchPegawai] = useState("");
  const [isGeneratingWord, setIsGeneratingWord] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [quickAddForm, setQuickAddForm] = useState({
    nama: "",
    nip: "",
    pangkat: "",
    golongan: "",
    jabatan: "",
    bidang: "Sekretariat"
  });
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateName, setEditingTemplateName] = useState("");
  const [isSyncingTemplates, setIsSyncingTemplates] = useState(false);
  const [isGeneratingLaporan, setIsGeneratingLaporan] = useState(false);
  const [autoGenerateLaporanOnDownload, setAutoGenerateLaporanOnDownload] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const isBootstrappedAdmin = email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local';
  const isAdmin = role === 'admin' || isBootstrappedAdmin;
  const isViewer = false;

  // Real-time date range validation (tglKembali must be >= tglBerangkat, tglSurat <= tglBerangkat)
  const isDateRangeInvalid = Boolean(
    suratData.tglBerangkat &&
    suratData.tglKembali &&
    parseLocalDate(suratData.tglKembali).getTime() < parseLocalDate(suratData.tglBerangkat).getTime()
  );
  const isSuratDateInvalid = Boolean(
    suratData.tglSurat &&
    suratData.tglBerangkat &&
    parseLocalDate(suratData.tglSurat).getTime() > parseLocalDate(suratData.tglBerangkat).getTime()
  );

  const handleQuickAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAddForm.nama.trim()) {
      toast.error("Nama Pegawai Wajib Diisi");
      return;
    }

    const newEmp: Employee = {
      id: `emp-${Date.now()}`,
      nama: quickAddForm.nama.trim(),
      nip: quickAddForm.nip.trim() || "-",
      pangkat: quickAddForm.pangkat.trim() || "-",
      golongan: quickAddForm.golongan.trim() || "-",
      jabatan: quickAddForm.jabatan.trim() || "Staff",
      bidang: quickAddForm.bidang || "Sekretariat"
    };

    try {
      await EmployeeDB.add(newEmp);
      setSelectedEmployees([...selectedEmployees, newEmp]);
      setIsQuickAddOpen(false);
      setQuickAddForm({ nama: "", nip: "", pangkat: "", golongan: "", jabatan: "", bidang: "Sekretariat" });
      toast.success("Pegawai Berhasil Ditambahkan", {
        description: `${newEmp.nama} langsung dipilih untuk surat tugas ini.`
      });
    } catch (err: any) {
      toast.error("Gagal Menambahkan Pegawai", {
        description: err?.message || "Hanya Administrator yang dapat menambah pegawai baru ke master database."
      });
    }
  };


  useEffect(() => {
    const unsubEmp = EmployeeDB.subscribe((data) => {
      setDbEmployees(data);
    });
    const unsubTpl = TemplateDB.subscribe((templates) => {
      setSavedTemplates(templates);
      if (templates.length > 0) {
        const activeId = localStorage.getItem("sppd_active_template_id");
        const found = activeId ? templates.find(t => t.id === activeId) : null;
        const toSelect = found || templates[0];
        setTemplateFile(prev => {
          if (!prev) return toSelect;
          const stillExists = templates.find(t => t.id === prev.id);
          return stillExists || toSelect;
        });
      } else {
        setTemplateFile(null);
      }
    });
    const unsubConfig = ConfigDB.subscribe((data) => {
      setConfigs(data);
    });

    return () => {
      unsubEmp();
      unsubTpl();
      unsubConfig();
    };
  }, []);

  const handleSaveConfig = async () => {
    if (!newConfigName.trim()) {
      toast.error("Nama template konfigurasi tidak boleh kosong");
      return;
    }
    const newId = crypto.randomUUID?.() || Date.now().toString();
    await ConfigDB.add({
      id: newId,
      name: newConfigName,
      suratData: suratData
    });
    setNewConfigName("");
    toast.success("Konfigurasi berhasil disimpan");
  };

  const handleLoadConfig = (config: SuratConfigItem) => {
    const loaded = config.suratData as Partial<SuratData>;
    const refDate = loaded.tglKembali || loaded.tglBerangkat || loaded.tglSurat || suratData.tglSurat;
    const defaultPPTK = getPPTK(refDate);
    setSuratData(prev => ({
      ...prev,
      ...loaded,
      pejabatPenandatangan: loaded.pejabatPenandatangan?.nama ? loaded.pejabatPenandatangan : prev.pejabatPenandatangan,
      bendahara: loaded.bendahara?.nama ? loaded.bendahara : prev.bendahara,
      pptk: loaded.pptk?.nama ? loaded.pptk : (prev.pptk?.nama ? prev.pptk : {
        nama: defaultPPTK.nama,
        nip: defaultPPTK.nip,
        pangkat: defaultPPTK.pangkat,
        jabatan: defaultPPTK.jabatan
      })
    }));
    setConfigLoadOpen(false);
    toast.success(`Konfigurasi "${config.name}" dimuat`);
  };

  const handleDeleteConfig = async (id: string, name: string) => {
    await ConfigDB.delete(id);
    toast.success(`Konfigurasi "${name}" dihapus`);
  };

  const filteredDbEmployees = dbEmployees.filter(emp => {
    const q = searchPegawai.toLowerCase();
    return (
      emp.nama.toLowerCase().includes(q) ||
      (emp.nip && emp.nip.toLowerCase().includes(q)) ||
      (emp.pangkat && emp.pangkat.toLowerCase().includes(q)) ||
      (emp.jabatan && emp.jabatan.toLowerCase().includes(q)) ||
      (emp.bidang && emp.bidang.toLowerCase().includes(q))
    );
  });

  const handleCheckboxChange = (emp: Employee, checked: boolean) => {
    if (checked) {
      if (!selectedEmployees.some((e) => e.id === emp.id || e.nama === emp.nama)) {
        setSelectedEmployees([...selectedEmployees, emp]);
      }
    } else {
      setSelectedEmployees(selectedEmployees.filter((e) => e.id !== emp.id && e.nama !== emp.nama));
    }
  };

  const arrayBufferToBase64 = (buffer: ArrayBuffer) => {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  };

  const base64ToArrayBuffer = (base64: string) => {
    const binary_string = window.atob(base64);
    const len = binary_string.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary_string.charCodeAt(i);
    }
    return bytes.buffer;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      if (!file.name.toLowerCase().endsWith(".docx")) {
        toast.error("Format Berkas Tidak Sesuai", {
          description: "Harap unggah berkas template Word dengan ekstensi .docx"
        });
        return;
      }

      const toastId = toast.loading(`Menyimpan & menyinkronkan "${file.name}" ke Cloud...`);

      try {
        const buffer = await file.arrayBuffer();
        const base64 = arrayBufferToBase64(buffer);

        // Auto-disambiguate name if identical name already exists in catalog
        let templateName = file.name;
        const baseName = file.name.replace(/\.docx$/i, "");
        const existingSameName = savedTemplates.some(t => t.name.toLowerCase() === file.name.toLowerCase());
        if (existingSameName) {
          let count = 2;
          while (savedTemplates.some(t => t.name.toLowerCase() === `${baseName} (${count}).docx`.toLowerCase())) {
            count++;
          }
          templateName = `${baseName} (${count}).docx`;
        }

        // Generate guaranteed unique key for storage isolation
        const newId = `tpl_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        const newTemplate: TemplateItem = {
          id: newId,
          name: templateName,
          content: base64,
          createdAt: new Date().toISOString(),
          sizeBytes: buffer.byteLength
        };
        
        const syncRes = await TemplateDB.saveWithStatus(newTemplate);
        setTemplateFile({ ...newTemplate, cloudSynced: syncRes.cloudSynced });
        localStorage.setItem("sppd_active_template_id", newId);
        
        toast.dismiss(toastId);
        if (syncRes.cloudSynced) {
          toast.success("Template Tersimpan & Tersinkron Cloud!", {
            description: `Template "${templateName}" kini tersedia otomatis di semua laptop/PC Anda.`
          });
        } else {
          toast.warning("Template Tersimpan di Perangkat Ini (Lokal)", {
            description: syncRes.cloudError || "Gagal sinkron ke Cloud. Klik 'Sinkron Cloud' saat koneksi/izin Admin siap."
          });
        }
      } catch (err: any) {
        toast.dismiss(toastId);
        toast.error("Gagal menyimpan template.", {
          description: err?.message || "Terjadi kesalahan saat menyimpan template."
        });
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    }
  };

  const handleSyncTemplates = async () => {
    setIsSyncingTemplates(true);
    try {
      const res = await TemplateDB.syncWithCloud();
      toast.success("Sinkronisasi Template Cloud Selesai", {
        description: `${res.total} template siap digunakan${res.uploaded > 0 ? ` (${res.uploaded} diunggah ke Cloud)` : ""}.`
      });
    } catch (err: any) {
      toast.error("Gagal menyinkronkan template dengan Cloud", {
        description: err?.message || "Periksa koneksi internet Anda."
      });
    } finally {
      setIsSyncingTemplates(false);
    }
  };

  const handleDeleteTemplate = async (id: string, name: string) => {
    await TemplateDB.delete(id);
    const activeId = localStorage.getItem("sppd_active_template_id");
    if (activeId === id) {
      localStorage.removeItem("sppd_active_template_id");
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success(`Template "${name}" dihapus.`);
  };

  const selectTemplate = (template: TemplateItem) => {
    setTemplateFile(template);
    localStorage.setItem("sppd_active_template_id", template.id);
    toast.success(`Template aktif: ${template.name}`);
  };

  const handleRenameTemplate = async (id: string, originalName: string) => {
    const newName = editingTemplateName.trim();
    if (!newName || newName === originalName) {
      setEditingTemplateId(null);
      return;
    }
    
    await TemplateDB.update(id, newName);
    
    if (templateFile?.id === id) {
      setTemplateFile(prev => prev ? { ...prev, name: newName } : null);
    }
    
    toast.success("Template berhasil diubah nama.");
    setEditingTemplateId(null);
  };

  const buildGeneratedLaporanSurat = async (sourceSurat: SuratData): Promise<SuratData> => {
    const durasi = calculateDuration(sourceSurat.tglBerangkat, sourceSurat.tglKembali);
    const res = await ServerAPI.generateLaporan({
      maksudPerjalanan: sourceSurat.maksudPerjalanan || "",
      asalSurat: sourceSurat.asalSurat || "",
      tempat: sourceSurat.tempat || "",
      tempatTujuan: sourceSurat.tempatTujuan || "",
      tglBerangkat: sourceSurat.tglBerangkat || "",
      tglKembali: sourceSurat.tglKembali || "",
      durasi,
      catatanTambahan: sourceSurat.laporan?.catatanTambahan || "",
      pegawai: selectedEmployees.map((emp) => ({
        nama: emp.nama,
        jabatan: emp.jabatan,
        bidang: emp.bidang,
      })),
    });

    return {
      ...sourceSurat,
      laporan: {
        hasilKunjungan: res.laporan.hasilKunjungan,
        permasalahan: res.laporan.permasalahan,
        penyelesaian: res.laporan.penyelesaian,
        saran: res.laporan.saran,
        catatanTambahan: sourceSurat.laporan?.catatanTambahan || "",
        generatedAt: new Date().toISOString(),
        sources: res.sources || [],
      },
    };
  };

  const handleGenerateLaporan = async () => {
    if (!suratData.maksudPerjalanan?.trim() && !suratData.tempat?.trim() && !suratData.tempatTujuan?.trim()) {
      toast.warning("Data Perjalanan Belum Lengkap", {
        description: "Isi minimal Maksud Perjalanan Dinas atau Tempat Tujuan terlebih dahulu.",
      });
      return;
    }

    setIsGeneratingLaporan(true);
    const toastId = toast.loading("Mencari acuan Google & menyusun Laporan Kunjungan...");
    try {
      const updatedSurat = await buildGeneratedLaporanSurat(suratData);
      setSuratData(updatedSurat);
      toast.success("Laporan Kunjungan Berhasil Disusun", {
        id: toastId,
        description: "Paragraf Hasil Kunjungan, Permasalahan, Penyelesaian, dan Saran siap digunakan.",
      });
    } catch (err: any) {
      toast.error("Gagal Menyusun Laporan Otomatis", {
        id: toastId,
        description: err?.message || "Terjadi kendala saat menghubungi layanan AI.",
      });
    } finally {
      setIsGeneratingLaporan(false);
    }
  };

  const handleGenerate = async () => {
    if (!templateFile) {
      toast.error("Template Word Belum Diunggah", {
        description: "Silakan unggah dokumen template Surat Tugas (.docx) terlebih dahulu sebelum membuat dokumen."
      });
      return;
    }
    if (selectedEmployees.length === 0) {
      toast.error("Daftar Penugasan Kosong", {
        description: "Minimal 1 pegawai harus dipilih dari daftar pegawai di sebelah kiri."
      });
      return;
    }

    if (suratData.tglSurat && suratData.tglBerangkat && parseLocalDate(suratData.tglSurat).getTime() > parseLocalDate(suratData.tglBerangkat).getTime()) {
      toast.error("Tanggal Tidak Valid", {
        description: "Tanggal Surat tidak boleh lebih dari Tanggal Berangkat."
      });
      return;
    }

    if (suratData.tglBerangkat && suratData.tglKembali && parseLocalDate(suratData.tglBerangkat).getTime() > parseLocalDate(suratData.tglKembali).getTime()) {
      toast.error("Tanggal Tidak Valid", {
        description: "Tanggal Berangkat tidak boleh lebih dari Tanggal Kembali."
      });
      return;
    }

    const toastId = toast.loading("Sedang memproses dokumen...");
    setIsGeneratingWord(true);

    try {
      let suratToRender: SuratData = suratData;
      const lap = suratData.laporan;
      const isLaporanIncomplete =
        !lap?.hasilKunjungan?.trim() ||
        !lap?.permasalahan?.trim() ||
        !lap?.penyelesaian?.trim() ||
        !lap?.saran?.trim();
      const hasTopicContext = Boolean(
        suratData.maksudPerjalanan?.trim() || suratData.tempat?.trim() || suratData.tempatTujuan?.trim()
      );

      if (autoGenerateLaporanOnDownload && isLaporanIncomplete && hasTopicContext) {
        toast.loading("Mencari acuan & melengkapi Laporan Kunjungan otomatis...", { id: toastId });
        setIsGeneratingLaporan(true);
        try {
          const generatedSurat = await buildGeneratedLaporanSurat(suratData);
          suratToRender = {
            ...generatedSurat,
            laporan: {
              ...generatedSurat.laporan!,
              hasilKunjungan: lap?.hasilKunjungan?.trim() || generatedSurat.laporan!.hasilKunjungan,
              permasalahan: lap?.permasalahan?.trim() || generatedSurat.laporan!.permasalahan,
              penyelesaian: lap?.penyelesaian?.trim() || generatedSurat.laporan!.penyelesaian,
              saran: lap?.saran?.trim() || generatedSurat.laporan!.saran,
            },
          };
          setSuratData(suratToRender);
        } finally {
          setIsGeneratingLaporan(false);
        }
      }

      toast.loading("Menyusun file Word (.docx)...", { id: toastId });
      let buffer: ArrayBuffer;
      if (typeof templateFile.content === 'string') {
        buffer = base64ToArrayBuffer(templateFile.content);
      } else {
        buffer = templateFile.content;
      }
      await generateWord(buffer, suratToRender, selectedEmployees);

      // Auto-save generated document into HistoryDB (update existing if already active to avoid duplicates)
      try {
        const title = `${suratToRender.maksudPerjalanan || "Surat Tugas"} - ${suratToRender.tempatTujuan || "Dinas"}`;
        const isExistingHistory = Boolean(
          activeHistoryId && !activeHistoryId.startsWith("auto-save-draft") && !activeHistoryId.startsWith("draft_")
        );
        if (isExistingHistory && activeHistoryId) {
          let existingMeta: any = null;
          try {
            const rawItem = localStorage.getItem(`sppd_hist_item_${activeHistoryId}`);
            if (rawItem) existingMeta = JSON.parse(rawItem);
          } catch (e) {}
          await HistoryDB.update(activeHistoryId, {
            id: activeHistoryId,
            createdAt: existingMeta?.createdAt || new Date().toISOString(),
            title,
            suratData: { ...suratToRender },
            selectedEmployees: [...selectedEmployees],
            biayaMap: biayaMap || {},
            createdBy: existingMeta?.createdBy,
            activityLogs: existingMeta?.activityLogs
          }, email, undefined, `Dokumen Surat Tugas (.docx) digenerate ulang oleh ${email || "pengguna"}`);
        } else {
          const historyId = `sppd-${Date.now()}`;
          await HistoryDB.add({
            id: historyId,
            createdAt: new Date().toISOString(),
            title: title,
            suratData: { ...suratToRender },
            selectedEmployees: [...selectedEmployees],
            biayaMap: biayaMap || {}
          }, email);
          setActiveHistoryId?.(historyId);
        }
      } catch (saveErr) {
        console.warn("Auto-save to history on generate:", saveErr);
      }

      toast.success("Dokumen Berhasil Dibuat", {
        id: toastId,
        description: "Surat tugas & laporan kunjungan telah diproses, diunduh, dan dicatat di Riwayat."
      });
    } catch (err: any) {
      toast.error("Generasi Dokumen Gagal", {
        id: toastId,
        description: err.message || "Terdapat kesalahan saat memproses data ke dalam template. Pastikan tag template Anda valid."
      });
    } finally {
      setIsGeneratingWord(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800 mb-4 flex flex-row items-center justify-between">
            <CardTitle>Data Surat Tugas</CardTitle>
            {!isViewer && (
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setConfigLoadOpen(!configLoadOpen)}>
                    <BookOpen className="w-3.5 h-3.5 mr-1" /> Template Config
                  </Button>
                  {configLoadOpen && (
                    <div className="absolute right-0 top-full mt-1 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg rounded-xl z-50 p-2">
                      <div className="mb-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Simpan Config Saat Ini</div>
                        <div className="flex gap-2">
                          <Input 
                            className="h-7 text-xs flex-1" 
                            placeholder="Nama template baru..." 
                            value={newConfigName} 
                            onChange={(e) => setNewConfigName(e.target.value)} 
                          />
                          <Button size="sm" className="h-7 px-2 text-xs bg-blue-600 hover:bg-blue-700 text-white" onClick={handleSaveConfig}>
                            Simpan
                          </Button>
                        </div>
                      </div>
                      <div className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Load Preset Config</div>
                      <div className="max-h-48 overflow-y-auto space-y-1">
                        {configs.length === 0 ? (
                          <div className="text-xs text-slate-500 text-center py-2">Belum ada template konfigurasi</div>
                        ) : (
                          configs.map(c => (
                            <div key={c.id} className="flex items-center justify-between group p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-md transition-colors">
                              <button 
                                className="text-xs text-left font-medium text-slate-700 dark:text-slate-300 flex-1 px-1 overflow-hidden text-ellipsis whitespace-nowrap" 
                                onClick={() => handleLoadConfig(c)}
                              >
                                {c.name}
                              </button>
                              <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-red-500 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => handleDeleteConfig(c.id, c.name)}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1 md:col-span-2">
                  <Label className="text-xs" requiredIndicator>Nomor Surat</Label>
                  <Tooltip content="Masukkan nomor urut surat, contoh: 090/123/2026" className="w-full">
                    <Input className="h-8 text-[13px]" readOnly={isViewer} value={suratData.noSurat} onChange={(e) => setSuratData({...suratData, noSurat: e.target.value})} placeholder="090/..../2026" />
                  </Tooltip>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs" requiredIndicator>Tanggal</Label>
                  <Input 
                    className="h-8 text-[13px]" 
                    readOnly={isViewer} 
                    type="date" 
                    value={suratData.tglSurat} 
                    onChange={(e) => {
                      const val = e.target.value;
                      const updated: SuratData = {
                        ...suratData,
                        tglSurat: val,
                      };

                      if (!suratData.pptk?.nama && !suratData.tglKembali && !suratData.tglBerangkat) {
                        const defaultPPTK = getPPTK(val);
                        updated.pptk = {
                          nama: defaultPPTK.nama,
                          nip: defaultPPTK.nip,
                          pangkat: defaultPPTK.pangkat,
                          jabatan: defaultPPTK.jabatan
                        };
                      }

                      setSuratData(updated);
                    }} 
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Asal Surat</Label>
                  <Input className="h-8 text-[13px]" readOnly={isViewer} value={suratData.asalSurat || ""} onChange={(e) => setSuratData({...suratData, asalSurat: e.target.value})} placeholder="Dinas Komunikasi..." />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Nomor Surat Asal</Label>
                  <Input className="h-8 text-[13px]" readOnly={isViewer} value={suratData.noSuratAsal || ""} onChange={(e) => setSuratData({...suratData, noSuratAsal: e.target.value})} placeholder="100/..." />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs" requiredIndicator>Maksud Perjalanan Dinas / Tentang</Label>
                <Tooltip content="Tujuan rinci dari perjalanan dinas" className="w-full">
                  <Input className="h-8 text-[13px] w-full" readOnly={isViewer} value={suratData.maksudPerjalanan} onChange={(e) => setSuratData({...suratData, maksudPerjalanan: e.target.value})} placeholder="Rapat Koordinasi Nasional..." />
                </Tooltip>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs" requiredIndicator>Tempat / Instansi Tujuan</Label>
                  <Input className="h-8 text-[13px]" readOnly={isViewer} value={suratData.tempat || ""} onChange={(e) => setSuratData({...suratData, tempat: e.target.value})} placeholder="Hotel Aston" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs" requiredIndicator>Kota Tujuan</Label>
                    {(isJawaTimurDestination(suratData.tempatTujuan, suratData.tempat) || isJemberDestination(suratData.tempatTujuan, suratData.tempat)) && (() => {
                      const isJember = isJemberDestination(suratData.tempatTujuan, suratData.tempat);
                      return (
                        <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border animate-in fade-in ${
                          isJember 
                            ? "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/60"
                            : "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/60"
                        }`}>
                          <Sparkles className={`w-3 h-3 ${isJember ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`} />
                          {isJember ? "Jember • SBM Rp 160.000/hari" : "Jatim • SBM Rp 410.000/hari"}
                        </span>
                      );
                    })()}
                  </div>
                  <Tooltip content="Nama kota tempat instansi/hotel berada (Otomatis merekam SBM Rp 160.000 untuk Jember & Rp 410.000 untuk Jawa Timur)" className="w-full">
                    <Input className="h-8 text-[13px]" readOnly={isViewer} value={suratData.tempatTujuan} onChange={(e) => setSuratData({...suratData, tempatTujuan: e.target.value})} placeholder="Surabaya / Jakarta" />
                  </Tooltip>
                </div>
              </div>

              <div className="space-y-1">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs" requiredIndicator>Berangkat</Label>
                    </div>
                    <Input 
                      className={`h-8 text-[13px] ${isDateRangeInvalid ? "border-amber-500/80 focus-visible:ring-amber-500" : ""}`} 
                      readOnly={isViewer} 
                      type="date" 
                      value={suratData.tglBerangkat} 
                      onChange={(e) => {
                        const val = e.target.value;
                        const currentNama = suratData.pejabatPenandatangan?.nama;
                        const isStandardPA = !currentNama || 
                          currentNama === "Regar Jeane Dealen Nangka, S.STP., M.Si." ||
                          currentNama === "Gatot Triyono, A.Md.LLAJ., S.T., M.Si" ||
                          currentNama === "Akhmad Helmi Luqman, S.Sos";

                        const updated: SuratData = {
                          ...suratData,
                          tglBerangkat: val,
                        };

                        if (isStandardPA && val) {
                          const defaultPA = getPenggunaAnggaran(val);
                          updated.pejabatPenandatangan = {
                            nama: defaultPA.nama,
                            nip: defaultPA.nip,
                            jabatan: suratData.pejabatPenandatangan?.jabatan || "Pengguna Anggaran"
                          };
                        }

                        if (!suratData.pptk?.nama) {
                          const refDate = suratData.tglKembali || val || suratData.tglSurat;
                          const defaultPPTK = getPPTK(refDate);
                          updated.pptk = {
                            nama: defaultPPTK.nama,
                            nip: defaultPPTK.nip,
                            pangkat: defaultPPTK.pangkat,
                            jabatan: defaultPPTK.jabatan
                          };
                        }

                        setSuratData(updated);
                      }} 
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs" requiredIndicator>Kembali</Label>
                      {isDateRangeInvalid && (
                        <span className="text-[10px] text-red-600 dark:text-red-400 font-semibold flex items-center gap-0.5">
                          <AlertCircle className="w-3 h-3 text-red-500" />
                          Tidak valid
                        </span>
                      )}
                    </div>
                    <Input 
                      className={`h-8 text-[13px] ${isDateRangeInvalid ? "border-red-500 focus-visible:ring-red-500 bg-red-50/40 dark:bg-red-950/20 text-red-900 dark:text-red-200" : ""}`} 
                      readOnly={isViewer} 
                      type="date" 
                      min={suratData.tglBerangkat || undefined}
                      value={suratData.tglKembali} 
                      onChange={(e) => {
                        const val = e.target.value;
                        const updated: SuratData = {
                          ...suratData,
                          tglKembali: val,
                        };

                        if (!suratData.pptk?.nama) {
                          const refDate = val || suratData.tglBerangkat || suratData.tglSurat;
                          const defaultPPTK = getPPTK(refDate);
                          updated.pptk = {
                            nama: defaultPPTK.nama,
                            nip: defaultPPTK.nip,
                            pangkat: defaultPPTK.pangkat,
                            jabatan: defaultPPTK.jabatan
                          };
                        }

                        setSuratData(updated);
                      }} 
                    />
                  </div>
                </div>
                {isDateRangeInvalid && (
                  <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-2 text-red-700 dark:text-red-300 text-xs mt-1">
                    <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      <span className="font-semibold">Kesalahan Rentang Tanggal:</span> Tanggal Kembali (
                      {suratData.tglKembali}) harus sama dengan atau sesudah Tanggal Berangkat (
                      {suratData.tglBerangkat}).
                    </div>
                  </div>
                )}
                {isSuratDateInvalid && (
                  <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 flex items-start gap-2 text-amber-800 dark:text-amber-300 text-xs mt-1">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      <span className="font-semibold">Periksa Tanggal Surat:</span> Tanggal Surat ({suratData.tglSurat}) melebihi Tanggal Berangkat ({suratData.tglBerangkat}).
                    </div>
                  </div>
                )}
              </div>

              {/* MENU PEMILIHAN PPTK */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <PPTKSelector suratData={suratData} setSuratData={setSuratData} />
              </div>
          </CardContent>
        </Card>

        <TemplateGeneratorCard
          templateFile={templateFile}
          savedTemplates={savedTemplates}
          editingTemplateId={editingTemplateId}
          editingTemplateName={editingTemplateName}
          isGeneratingWord={isGeneratingWord}
          isSyncingTemplates={isSyncingTemplates}
          isAdmin={isAdmin}
          fileInputRef={fileInputRef}
          selectTemplate={selectTemplate}
          handleRenameTemplate={handleRenameTemplate}
          handleDeleteTemplate={handleDeleteTemplate}
          handleFileChange={handleFileChange}
          onSyncTemplates={handleSyncTemplates}
          setEditingTemplateId={setEditingTemplateId}
          setEditingTemplateName={setEditingTemplateName}
          handleGenerate={handleGenerate}
          onNavigateToBiaya={onNavigateToBiaya}
        />
      </div>

      <div className="space-y-4">
        <Card className="shadow-2xs border-slate-200/80 dark:border-slate-800">
          <CardHeader className="py-2.5 px-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                  <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Pegawai Ditugaskan</span>
                </CardTitle>
                {selectedEmployees.length > 0 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/60">
                    {selectedEmployees.length} Terpilih
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                {isAdmin && (
                  <Button 
                    type="button"
                    variant="outline" 
                    size="sm" 
                    className="h-8 text-xs gap-1.5 border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 dark:border-blue-800 dark:text-blue-300 dark:bg-blue-950/40 shrink-0"
                    onClick={() => setIsQuickAddOpen(true)}
                  >
                    <UserPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Tambah Pegawai</span>
                  </Button>
                )}
                <div className="relative w-full sm:w-48">
                  <Input 
                    placeholder="Cari pegawai..." 
                    className="pl-7 h-8 text-xs" 
                    value={searchPegawai} 
                    onChange={e => setSearchPegawai(e.target.value)} 
                  />
                  <svg className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-3">
            <div className="max-h-64 overflow-y-auto border rounded-md p-2 space-y-1 bg-white dark:bg-slate-900">
              {filteredDbEmployees.length === 0 ? (
                <div className="text-sm p-6 text-center text-slate-500 dark:text-slate-400 space-y-2">
                  <p>{searchPegawai ? "Tidak ada pegawai yang sesuai dengan pencarian." : "Belum ada data pegawai yang terdaftar."}</p>
                  {isAdmin && (
                    <Button 
                      type="button" 
                      variant="outline" 
                      size="sm" 
                      className="h-8 text-xs gap-1.5 border-blue-200 text-blue-600 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400"
                      onClick={() => setIsQuickAddOpen(true)}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      + Tambah Pegawai Baru Sekarang
                    </Button>
                  )}
                </div>
              ) : filteredDbEmployees.map(emp => {
                const isSelected = selectedEmployees.some(e => e.id === emp.id || e.nama === emp.nama);
                // The first selected is "Ketua"
                const isKetua = selectedEmployees.length > 0 && (selectedEmployees[0].id === emp.id || selectedEmployees[0].nama === emp.nama);
                
                return (
                  <label key={emp.id} className={`flex items-center space-x-3 p-3 rounded-md cursor-pointer border transition-colors ${isSelected ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-200 dark:border-blue-800/60' : 'hover:bg-slate-50 dark:hover:bg-slate-800 border-transparent border-b-slate-100 last:border-b-transparent'}`}>
                    <input type="checkbox" checked={isSelected} onChange={(e) => handleCheckboxChange(emp, e.target.checked)} className="w-4 h-4 accent-blue-600 border-slate-300 dark:border-slate-700 rounded" />
                    <div className="flex-1">
                      <div className="font-medium text-sm text-slate-800 dark:text-slate-200 flex items-center gap-2">
                        {emp.nama}
                        {isKetua && <span className="bg-blue-600 shadow-sm text-white text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wide font-semibold">Ketua Tim</span>}
                      </div>
                      <div className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {emp.jabatan || "-"} {emp.bidang ? `• ${emp.bidang}` : ""}
                      </div>
                    </div>
                  </label>
                )
              })}
            </div>
            
            {selectedEmployees.length > 0 && (
              <div className="mt-4 p-4 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 text-sm rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="font-semibold mb-3 flex items-center gap-2 text-slate-900 dark:text-slate-100">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  Struktur Tim Pilihan ({selectedEmployees.length} Orang)
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-auto">Tarik & lepas untuk ubah urutan</span>
                </div>
                <div className="space-y-2">
                  {selectedEmployees.map((emp, index) => (
                    <div 
                      key={`selected-${emp.id}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", index.toString());
                        e.currentTarget.classList.add("opacity-50");
                      }}
                      onDragEnd={(e) => {
                        e.currentTarget.classList.remove("opacity-50");
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const draggedIdx = parseInt(e.dataTransfer.getData("text/plain"));
                        if (isNaN(draggedIdx) || draggedIdx === index) return;
                        
                        const newSelected = [...selectedEmployees];
                        const temp = newSelected[draggedIdx];
                        newSelected.splice(draggedIdx, 1);
                        newSelected.splice(index, 0, temp);
                        setSelectedEmployees(newSelected);
                      }}
                      className="flex items-center gap-3 bg-white dark:bg-slate-900 p-2 rounded border border-slate-200 dark:border-slate-800 hover:border-blue-300 hover:shadow-sm cursor-grab active:cursor-grabbing transition-all"
                    >
                      <div className="w-5 text-center font-medium text-slate-400 dark:text-slate-400 select-none">
                        {index + 1}.
                      </div>
                      <div className="flex-1 font-medium text-slate-900 dark:text-slate-100">
                        {emp.nama}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-16">
                          {index === 0 ? (
                            <span className="bg-blue-600 shadow-sm text-white text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wide font-semibold">Ketua</span>
                          ) : (
                            <span className="text-xs text-slate-500 dark:text-slate-400">Anggota</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const newSelected = [...selectedEmployees];
                            newSelected.splice(index, 1);
                            setSelectedEmployees(newSelected);
                          }}
                          className="p-1 hover:bg-red-50 dark:hover:bg-red-900/30 text-slate-400 dark:text-slate-400 hover:text-red-500 rounded transition-colors"
                          title="Hapus dari tim"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <LaporanKunjunganCard
          suratData={suratData}
          setSuratData={setSuratData}
          isGeneratingLaporan={isGeneratingLaporan}
          autoGenerateOnDownload={autoGenerateLaporanOnDownload}
          setAutoGenerateOnDownload={setAutoGenerateLaporanOnDownload}
          onGenerateLaporan={handleGenerateLaporan}
          readOnly={isViewer}
        />
      </div>
    </div>

    {/* Quick Add Employee Modal */}
    <Dialog open={isQuickAddOpen} onOpenChange={setIsQuickAddOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserPlus className="w-5 h-5 text-blue-600" />
            Tambah Pegawai Baru Langsung
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleQuickAddEmployee} className="space-y-3 py-2">
          <div className="space-y-1">
            <Label className="text-xs" requiredIndicator>Nama Lengkap & Gelar</Label>
            <Input 
              required
              placeholder="Contoh: Budi Santoso, S.Kom" 
              className="h-9 text-sm"
              value={quickAddForm.nama}
              onChange={e => setQuickAddForm({...quickAddForm, nama: e.target.value})}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">NIP / NIK</Label>
              <Input 
                placeholder="Contoh: 19850101... atau -" 
                className="h-9 text-sm"
                value={quickAddForm.nip}
                onChange={e => setQuickAddForm({...quickAddForm, nip: e.target.value})}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Golongan / Ruang</Label>
              <Input 
                placeholder="Contoh: III/a atau -" 
                className="h-9 text-sm"
                value={quickAddForm.golongan}
                onChange={e => setQuickAddForm({...quickAddForm, golongan: e.target.value})}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Pangkat</Label>
              <Input 
                placeholder="Contoh: Penata Muda" 
                className="h-9 text-sm"
                value={quickAddForm.pangkat}
                onChange={e => setQuickAddForm({...quickAddForm, pangkat: e.target.value})}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Jabatan</Label>
              <Input 
                placeholder="Contoh: Staf Teknis" 
                className="h-9 text-sm"
                value={quickAddForm.jabatan}
                onChange={e => setQuickAddForm({...quickAddForm, jabatan: e.target.value})}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Bidang / Unit Kerja</Label>
            <Input 
              placeholder="Contoh: Sekretariat / Bidang Informatika" 
              className="h-9 text-sm"
              value={quickAddForm.bidang}
              onChange={e => setQuickAddForm({...quickAddForm, bidang: e.target.value})}
            />
          </div>
          <DialogFooter className="pt-2 gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsQuickAddOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
              <UserPlus className="w-3.5 h-3.5" />
              Simpan & Pilih Pegawai
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>
);
}
