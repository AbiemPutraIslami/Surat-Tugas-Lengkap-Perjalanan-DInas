import React, { useState, useEffect, useRef } from "react";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { EmployeeDB, TemplateDB, TemplateItem, ConfigDB, SuratConfigItem } from "@/lib/database";
import { generateWord } from "@/lib/doc-generator";
import { generateSuratTugasPDF } from "@/lib/pdf-generator";
import { syncToGoogleDrive, isAutoSyncEnabled, getSavedAccessToken } from "@/lib/google-drive";
import { getPenggunaAnggaran } from "@/lib/utils";
import { isJawaTimurDestination } from "@/lib/rate-standards";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button, Tooltip } from "./ui";
import { TemplateGeneratorCard } from "./TemplateGeneratorCard";
import { PrintCustomizationModal } from "./PrintCustomizationModal";
import { 
  FileText, Download, CheckCircle, Upload, Trash2, Database, Loader2, Edit2, 
  Zap, Save, BookOpen, ArrowRight, CloudUpload, Sparkles, 
  MapPin, Calendar, Users, CheckCircle2, FolderSync, ChevronRight, Check,
  AlertCircle, Printer, Sliders
} from "lucide-react";
import { toast } from "sonner";

interface Props {
  suratData: SuratData;
  setSuratData: (d: SuratData) => void;
  selectedEmployees: Employee[];
  setSelectedEmployees: (e: Employee[]) => void;
  biayaMap?: BiayaPegawaiMap;
  logoUrl?: string;
  role?: string;
  email?: string;
  onNavigateToBiaya?: () => void;
  onOpenCloudSync?: () => void;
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
  onNavigateToBiaya,
  onOpenCloudSync
}: Props) {
  const [dbEmployees, setDbEmployees] = useState<Employee[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<TemplateItem[]>([]);
  const [configs, setConfigs] = useState<SuratConfigItem[]>([]);
  const [configLoadOpen, setConfigLoadOpen] = useState(false);
  const [newConfigName, setNewConfigName] = useState("");
  const [templateFile, setTemplateFile] = useState<{name: string, content: string | ArrayBuffer, id?: string} | null>(null);
  const [searchPegawai, setSearchPegawai] = useState("");
  const [isGeneratingWord, setIsGeneratingWord] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isGeneratingDeskripsi, setIsGeneratingDeskripsi] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateName, setEditingTemplateName] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const isBootstrappedAdmin = email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local';
  const isAdmin = role === 'admin' || isBootstrappedAdmin;
  const isViewer = false;

  // Real-time date range validation (tglKembali must be >= tglBerangkat)
  const isDateRangeInvalid = Boolean(
    suratData.tglBerangkat &&
    suratData.tglKembali &&
    new Date(suratData.tglKembali) < new Date(suratData.tglBerangkat)
  );

  const handleGenerateDeskripsi = async () => {
    if (!suratData.maksudPerjalanan) {
      toast.error("Data Kurang", { description: "Isi terlebih dahulu judul singkat perjalanan dinas untuk dikembangkan." });
      return;
    }

    setIsGeneratingDeskripsi(true);
    const toastId = toast.loading("Mengembangkan deskripsi dengan AI...");
    try {
      const response = await fetch("/api/generate-description", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: suratData.maksudPerjalanan }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Gagal menghubungi server untuk AI");
      }

      const data = await response.json();
      if (data.result) {
        setSuratData({ ...suratData, maksudPerjalanan: data.result });
        toast.success("Deskripsi berhasil dikembangkan.", { id: toastId });
      } else {
        throw new Error("Respon kosong dari server");
      }
    } catch (err: any) {
      console.error(err);
      toast.error("Gagal Mengembangkan Deskripsi", { id: toastId, description: err.message });
    } finally {
      setIsGeneratingDeskripsi(false);
    }
  };


  useEffect(() => {
    const unsubEmp = EmployeeDB.subscribe((data) => {
      setDbEmployees(data);
    });
    const unsubTpl = TemplateDB.subscribe((templates) => {
      setSavedTemplates(templates);
      if (templates.length > 0 && !templateFile) {
        setTemplateFile({ 
          id: templates[0].id, 
          name: templates[0].name, 
          content: templates[0].content 
        });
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

  // Pintasan Keyboard Ctrl+P / Cmd+P
  useEffect(() => {
    const handlePrintEvent = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.activeTab === "surat") {
        if (selectedEmployees.length === 0) {
          toast.error("Pilih Pegawai Terlebih Dahulu", {
            description: "Tandai minimal 1 pegawai di daftar penugasan sebelum mencetak Surat Tugas."
          });
          return;
        }
        setIsPrintModalOpen(true);
        toast.info("Pintasan Ctrl+P", {
          description: "Membuka dialog Tata Letak & Cetak A4 Surat Tugas.",
          duration: 2500
        });
      }
    };

    window.addEventListener("sppd-trigger-print", handlePrintEvent);
    return () => window.removeEventListener("sppd-trigger-print", handlePrintEvent);
  }, [selectedEmployees.length]);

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
    setSuratData(config.suratData as SuratData);
    setConfigLoadOpen(false);
    toast.success(`Konfigurasi "${config.name}" dimuat`);
  };

  const handleDeleteConfig = async (id: string, name: string) => {
    await ConfigDB.delete(id);
    toast.success(`Konfigurasi "${name}" dihapus`);
  };

  const filteredDbEmployees = dbEmployees.filter(emp =>
    emp.nama.toLowerCase().includes(searchPegawai.toLowerCase()) ||
    (emp.jabatan && emp.jabatan.toLowerCase().includes(searchPegawai.toLowerCase())) ||
    (emp.bidang && emp.bidang.toLowerCase().includes(searchPegawai.toLowerCase()))
  );

  const handleCheckboxChange = (emp: Employee, checked: boolean) => {
    if (checked) {
      setSelectedEmployees([...selectedEmployees, emp]);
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
      const buffer = await file.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      
      try {
        const newId = crypto.randomUUID?.() || Date.now().toString();
        const newTemplate = { id: newId, name: file.name, content: base64 };
        await TemplateDB.add(newTemplate);
        
        setTemplateFile(newTemplate);
        
        toast.success("Template berhasil disimpan!");
      } catch (err) {
        toast.error("Gagal menyimpan template.", { description: "Penyimpanan browser penuh atau file terlalu besar. Template tetap dapat digunakan pada sesi ini, namun akan hilang saat dimuat ulang." });
        setTemplateFile({ name: file.name, content: buffer });
      }
    }
  };

  const handleDeleteTemplate = async (id: string, name: string) => {
    await TemplateDB.delete(id);
    if (templateFile?.id === id) {
      setTemplateFile(null); // will be auto updated by subscribe if there's >1
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success(`Template ${name} dihapus.`);
  };

  const selectTemplate = (template: TemplateItem) => {
    setTemplateFile(template);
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

    if (suratData.tglSurat && suratData.tglBerangkat && new Date(suratData.tglSurat) > new Date(suratData.tglBerangkat)) {
      toast.error("Tanggal Tidak Valid", {
        description: "Tanggal Surat tidak boleh lebih dari Tanggal Berangkat."
      });
      return;
    }

    if (suratData.tglBerangkat && suratData.tglKembali && new Date(suratData.tglBerangkat) > new Date(suratData.tglKembali)) {
      toast.error("Tanggal Tidak Valid", {
        description: "Tanggal Berangkat tidak boleh lebih dari Tanggal Kembali."
      });
      return;
    }

    const toastId = toast.loading("Sedang memproses dokumen...");
    setIsGeneratingWord(true);

    try {
      let buffer: ArrayBuffer;
      if (typeof templateFile.content === 'string') {
        buffer = base64ToArrayBuffer(templateFile.content);
      } else {
        buffer = templateFile.content;
      }
      await generateWord(buffer, suratData, selectedEmployees);
      toast.success("Dokumen Berhasil Dibuat", {
        id: toastId,
        description: "Surat tugas telah diproses dan diunduh secara otomatis."
      });

      // Background auto-sync to Google Drive if active
      if (isAutoSyncEnabled() && getSavedAccessToken()) {
        syncToGoogleDrive({
          suratData,
          selectedEmployees,
          biayaMap: biayaMap || {},
          title: `Surat Tugas: ${suratData.maksudPerjalanan || "Dinas"} (${selectedEmployees[0]?.nama || "Pegawai"})`
        }).catch((e) => console.warn("Background auto-sync error:", e));
      }
    } catch (err: any) {
      toast.error("Generasi Dokumen Gagal", {
        id: toastId,
        description: err.message || "Terdapat kesalahan saat memproses data ke dalam template. Pastikan tag template Anda valid."
      });
    } finally {
      setIsGeneratingWord(false);
    }
  };

  const handleGeneratePdf = async () => {
    if (selectedEmployees.length === 0) {
      toast.error("Daftar Penugasan Kosong", {
        description: "Minimal 1 pegawai harus dipilih dari daftar pegawai sebelum mencetak PDF."
      });
      return;
    }

    if (suratData.tglSurat && suratData.tglBerangkat && new Date(suratData.tglSurat) > new Date(suratData.tglBerangkat)) {
      toast.error("Tanggal Tidak Valid", {
        description: "Tanggal Surat tidak boleh lebih dari Tanggal Berangkat."
      });
      return;
    }

    if (suratData.tglBerangkat && suratData.tglKembali && new Date(suratData.tglBerangkat) > new Date(suratData.tglKembali)) {
      toast.error("Tanggal Tidak Valid", {
        description: "Tanggal Berangkat tidak boleh lebih dari Tanggal Kembali."
      });
      return;
    }

    const toastId = toast.loading("Sedang menyusun dokumen resmi PDF...");
    setIsGeneratingPdf(true);

    try {
      const { blob, filename } = generateSuratTugasPDF(suratData, selectedEmployees, logoUrl, { save: true });
      
      toast.success("Dokumen PDF Berhasil Dibuat", {
        id: toastId,
        description: `${filename} berhasil diunduh tanpa memerlukan Microsoft Word.`
      });

      // Background auto-sync to Google Drive (including generated PDF blob)
      if (isAutoSyncEnabled() && getSavedAccessToken()) {
        syncToGoogleDrive({
          suratData,
          selectedEmployees,
          biayaMap: biayaMap || {},
          title: `Surat Tugas: ${suratData.maksudPerjalanan || "Dinas"} (${selectedEmployees[0]?.nama || "Pegawai"})`,
          pdfBlob: blob,
          pdfFileName: filename
        }).then(() => {
          toast.info("Tersinkronisasi ke Google Drive", {
            description: "Data dan salinan PDF tersimpan aman di Google Drive Anda."
          });
        }).catch((e) => console.warn("Drive auto-sync PDF error:", e));
      }
    } catch (err: any) {
      toast.error("Gagal Membuat PDF", {
        id: toastId,
        description: err.message || "Terjadi kesalahan saat menyusun dokumen PDF Surat Tugas."
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const travelDurationDays = suratData.tglBerangkat && suratData.tglKembali 
    ? Math.max(1, Math.ceil((new Date(suratData.tglKembali).getTime() - new Date(suratData.tglBerangkat).getTime()) / (1000 * 3600 * 24)) + 1)
    : 0;

  const isReadyToExport = Boolean(
    suratData.noSurat &&
    suratData.maksudPerjalanan &&
    suratData.tempatTujuan &&
    suratData.tglBerangkat &&
    suratData.tglKembali &&
    selectedEmployees.length > 0
  );

  return (
    <div className="space-y-4 pb-6">
      {/* QUICK STATUS & ACTION DASHBOARD HEADER */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/70 backdrop-blur-md p-3.5 sm:p-4 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/50">
                <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span>SPPD Dashboard</span>
              </span>
              {isReadyToExport ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  <span>Siap Dicetak</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50">
                  <span>Isi Kelengkapan Surat</span>
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Penyusunan Surat Tugas & Perjalanan Dinas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Lengkapi rincian surat tugas, tentukan jadwal, dan pilih personel pelaksana dinas.
            </p>
          </div>

          {/* Quick Metrics Group */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs">
              <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <div className="text-left">
                <div className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Tujuan</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 max-w-[120px] truncate">
                  {suratData.tempatTujuan || "Belum diisi"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs">
              <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <div className="text-left">
                <div className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Durasi</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  {travelDurationDays > 0 ? `${travelDurationDays} Hari` : "-"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs">
              <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="text-left">
                <div className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Personel</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  {selectedEmployees.length} Orang
                </div>
              </div>
            </div>

            {onOpenCloudSync && (
              <Tooltip content="Kelola pencadangan dan sinkronisasi berkas Google Drive">
                <Button
                  onClick={onOpenCloudSync}
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-xs gap-1.5 border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FolderSync className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span className="font-medium">Cloud Drive</span>
                </Button>
              </Tooltip>
            )}
          </div>
        </div>
      </div>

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
                  <Input className="h-8 text-[13px]" readOnly={isViewer} type="date" value={suratData.tglSurat} onChange={(e) => setSuratData({...suratData, tglSurat: e.target.value})} />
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
                  <div className="flex gap-2">
                    <Tooltip content="Tujuan rinci dari perjalanan dinas" className="w-full">
                      <Input className="h-8 text-[13px] flex-1" readOnly={isViewer} value={suratData.maksudPerjalanan} onChange={(e) => setSuratData({...suratData, maksudPerjalanan: e.target.value})} placeholder="Rapat Koordinasi Nasional..." />
                    </Tooltip>
                    {!isViewer && (
                      <Tooltip content="Kembangkan dengan AI (Gemini)">
                        <Button 
                          type="button" 
                          variant="outline" 
                          onClick={handleGenerateDeskripsi} 
                          disabled={isGeneratingDeskripsi || !suratData.maksudPerjalanan}
                          className="h-8 w-8 p-0 border-purple-200 text-purple-600 hover:bg-purple-50 hover:text-purple-700 dark:border-purple-800 dark:text-purple-400 dark:hover:bg-purple-900/30 shrink-0"
                        >
                          {isGeneratingDeskripsi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                        </Button>
                      </Tooltip>
                    )}
                  </div>
                </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs" requiredIndicator>Tempat / Instansi Tujuan</Label>
                  <Input className="h-8 text-[13px]" readOnly={isViewer} value={suratData.tempat || ""} onChange={(e) => setSuratData({...suratData, tempat: e.target.value})} placeholder="Hotel Aston" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs" requiredIndicator>Kota Tujuan</Label>
                    {isJawaTimurDestination(suratData.tempatTujuan, suratData.tempat) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/60 animate-in fade-in">
                        <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        Jatim • SBM Rp 410.000/hari
                      </span>
                    )}
                  </div>
                  <Tooltip content="Nama kota tempat instansi/hotel berada (Otomatis merekam SBM Rp 410.000 untuk Surabaya & Jawa Timur)" className="w-full">
                    <Input className="h-8 text-[13px]" readOnly={isViewer} value={suratData.tempatTujuan} onChange={(e) => setSuratData({...suratData, tempatTujuan: e.target.value})} placeholder="Surabaya / Jakarta" />
                  </Tooltip>
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[10px] text-slate-400 dark:text-slate-400 font-medium mr-0.5">Pilihan Jatim:</span>
                    {["Surabaya", "Sidoarjo", "Malang", "Banyuwangi", "Jember", "Gresik"].map((city) => (
                      <button
                        key={city}
                        type="button"
                        onClick={() => setSuratData({ ...suratData, tempatTujuan: city })}
                        className={`text-[10px] px-1.5 py-0.5 rounded transition-all border ${
                          suratData.tempatTujuan?.toLowerCase() === city.toLowerCase()
                            ? "bg-blue-600 text-white border-blue-600 font-semibold shadow-2xs"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border-slate-200/80 dark:border-slate-700"
                        }`}
                      >
                        {city}
                      </button>
                    ))}
                  </div>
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

                        if (isStandardPA && val) {
                          const defaultPA = getPenggunaAnggaran(val);
                          setSuratData({
                            ...suratData,
                            tglBerangkat: val,
                            pejabatPenandatangan: {
                              nama: defaultPA.nama,
                              nip: defaultPA.nip,
                              jabatan: suratData.pejabatPenandatangan?.jabatan || "Pengguna Anggaran"
                            }
                          });
                        } else {
                          setSuratData({...suratData, tglBerangkat: val});
                        }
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
                      onChange={(e) => setSuratData({...suratData, tglKembali: e.target.value})} 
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
              </div>
          </CardContent>
        </Card>

        <TemplateGeneratorCard
          templateFile={templateFile}
          savedTemplates={savedTemplates}
          editingTemplateId={editingTemplateId}
          editingTemplateName={editingTemplateName}
          isGeneratingWord={isGeneratingWord}
          isGeneratingPdf={isGeneratingPdf}
          isAdmin={isAdmin}
          fileInputRef={fileInputRef}
          selectTemplate={selectTemplate}
          handleRenameTemplate={handleRenameTemplate}
          handleDeleteTemplate={handleDeleteTemplate}
          handleFileChange={handleFileChange}
          setEditingTemplateId={setEditingTemplateId}
          setEditingTemplateName={setEditingTemplateName}
          handleGenerate={handleGenerate}
          handleGeneratePdf={handleGeneratePdf}
          onOpenPrintModal={() => setIsPrintModalOpen(true)}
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
              <div className="relative w-full sm:w-56">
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
          </CardHeader>
          <CardContent className="p-4 space-y-3">
            <div className="max-h-64 overflow-y-auto border rounded-md p-2 space-y-1 bg-white dark:bg-slate-900">
              {filteredDbEmployees.length === 0 ? (
                <div className="text-sm p-4 text-center text-slate-500 dark:text-slate-400">
                  {searchPegawai ? "Tidak ada pegawai yang sesuai dengan pencarian." : "Belum ada data pegawai. Tambahkan di tab Data Pegawai."}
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
      </div>
    </div>

    <PrintCustomizationModal
      isOpen={isPrintModalOpen}
      onClose={() => setIsPrintModalOpen(false)}
      documentType="surat_tugas"
      suratData={suratData}
      selectedEmployees={selectedEmployees}
      logoUrl={logoUrl || ""}
      onSuccess={(blob, filename) => {
        if (isAutoSyncEnabled() && getSavedAccessToken()) {
          syncToGoogleDrive({
            suratData,
            selectedEmployees,
            biayaMap: biayaMap || {},
            title: `Surat Tugas: ${suratData.maksudPerjalanan || "Dinas"} (${selectedEmployees[0]?.nama || "Pegawai"})`,
            pdfBlob: blob,
            pdfFileName: filename
          }).catch((e) => console.warn("Drive auto-sync PDF error:", e));
        }
      }}
    />
  </div>
);
}
