import React, { useState, useEffect, useRef } from "react";
import { Employee, SuratData, HistoryItem } from "@/types";
import { EmployeeDB, TemplateDB, TemplateItem, HistoryDB, ConfigDB, SuratConfigItem } from "@/lib/database";
import { generateWord } from "@/lib/doc-generator";
import { getPenggunaAnggaran } from "@/lib/utils";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button, Tooltip } from "./ui";
import { FileText, Download, CheckCircle, Upload, Trash2, Database, Loader2, Edit2, Zap, Activity, Clock, Save, BookOpen, RotateCcw } from "lucide-react";
import { toast } from "sonner";

interface Props {
  suratData: SuratData;
  setSuratData: (d: SuratData) => void;
  selectedEmployees: Employee[];
  setSelectedEmployees: (e: Employee[]) => void;
  role?: string;
  email?: string;
}

export function TabSuratTugas({ suratData, setSuratData, selectedEmployees, setSelectedEmployees, role, email }: Props) {
  const [dbEmployees, setDbEmployees] = useState<Employee[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<TemplateItem[]>([]);
  const [configs, setConfigs] = useState<SuratConfigItem[]>([]);
  const [configLoadOpen, setConfigLoadOpen] = useState(false);
  const [newConfigName, setNewConfigName] = useState("");
  const [templateFile, setTemplateFile] = useState<{name: string, content: string | ArrayBuffer, id?: string} | null>(null);
  const [searchPegawai, setSearchPegawai] = useState("");
  const [isGeneratingWord, setIsGeneratingWord] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isGeneratingDeskripsi, setIsGeneratingDeskripsi] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateName, setEditingTemplateName] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const isBootstrappedAdmin = email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local';
  const isAdmin = role === 'admin' || isBootstrappedAdmin;
  const isViewer = false;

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
    const unsubHistory = HistoryDB.subscribe((data) => {
      setHistory(data.slice(0, 5));
    });
    const unsubConfig = ConfigDB.subscribe((data) => {
      setConfigs(data);
    });

    return () => {
      unsubEmp();
      unsubTpl();
      unsubHistory();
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
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-6">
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
                  <Label className="text-xs" requiredIndicator>Kota Tujuan</Label>
                  <Tooltip content="Nama kota tempat instansi/hotel berada" className="w-full">
                    <Input className="h-8 text-[13px]" readOnly={isViewer} value={suratData.tempatTujuan} onChange={(e) => setSuratData({...suratData, tempatTujuan: e.target.value})} placeholder="Jakarta" />
                  </Tooltip>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs" requiredIndicator>Berangkat</Label>
                  <Input 
                    className="h-8 text-[13px]" 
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
                  <Label className="text-xs" requiredIndicator>Kembali</Label>
                  <Input className="h-8 text-[13px]" readOnly={isViewer} type="date" value={suratData.tglKembali} onChange={(e) => setSuratData({...suratData, tglKembali: e.target.value})} />
                </div>
              </div>
            
            <div className="border-t pt-3 space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200">Pejabat Penandatangan & Bendahara</Label>
                {!isViewer && (
                  <button
                    type="button"
                    onClick={() => {
                      const tgl = suratData.tglBerangkat || suratData.tglSurat || new Date().toISOString().split("T")[0];
                      const defaultPA = getPenggunaAnggaran(tgl);
                      setSuratData({
                        ...suratData,
                        pejabatPenandatangan: {
                          nama: defaultPA.nama,
                          nip: defaultPA.nip,
                          jabatan: "Pengguna Anggaran"
                        }
                      });
                      toast.success("Pejabat Penandatangan disesuaikan", {
                        description: `Default sesuai tanggal tugas (${defaultPA.nama})`
                      });
                    }}
                    className="inline-flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    title="Sesuaikan otomatis nama & NIP Pengguna Anggaran berdasarkan tanggal tugas"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Default PA
                  </button>
                )}
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between font-semibold text-slate-700 dark:text-slate-300">
                    <span>Pejabat Penandatangan</span>
                  </div>
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-slate-500">Nama Lengkap & Gelar</Label>
                      <Input className="h-7 text-xs" readOnly={isViewer} value={suratData.pejabatPenandatangan?.nama || ""} onChange={(e) => setSuratData({...suratData, pejabatPenandatangan: {...suratData.pejabatPenandatangan, nama: e.target.value}})} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-slate-500">NIP</Label>
                      <Input className="h-7 text-xs font-mono" readOnly={isViewer} value={suratData.pejabatPenandatangan?.nip || ""} onChange={(e) => setSuratData({...suratData, pejabatPenandatangan: {...suratData.pejabatPenandatangan, nip: e.target.value}})} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-slate-500">Jabatan (Surat)</Label>
                      <Input className="h-7 text-xs" readOnly={isViewer} value={suratData.pejabatPenandatangan?.jabatan || ""} onChange={(e) => setSuratData({...suratData, pejabatPenandatangan: {...suratData.pejabatPenandatangan, jabatan: e.target.value}})} placeholder="Cth: Pengguna Anggaran" />
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">Bendahara Pengeluaran</div>
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-slate-500">Nama Lengkap & Gelar</Label>
                      <Input className="h-7 text-xs" readOnly={isViewer} value={suratData.bendahara?.nama || ""} onChange={(e) => setSuratData({...suratData, bendahara: {...suratData.bendahara, nama: e.target.value}})} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-slate-500">NIP</Label>
                      <Input className="h-7 text-xs font-mono" readOnly={isViewer} value={suratData.bendahara?.nip || ""} onChange={(e) => setSuratData({...suratData, bendahara: {...suratData.bendahara, nip: e.target.value}})} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle>Pegawai Ditugaskan</CardTitle>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Pilih 1 sebagai Ketua, dan sisanya otomatis menjadi Pengikut.</p>
              </div>
              <div className="relative w-full md:w-64">
                <Input 
                  placeholder="Cari pegawai..." 
                  className="pl-8 h-9 text-sm" 
                  value={searchPegawai} 
                  onChange={e => setSearchPegawai(e.target.value)} 
                />
                <svg className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            </div>
          </CardHeader>
          <CardContent>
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

        <Card>
          <CardHeader>
            <CardTitle>Generator Surat (.docx)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-4">
              {savedTemplates.length > 0 && (
                <div className="space-y-2">
                  <Label>Pilih Template Tersimpan</Label>
                  <div className="grid gap-2">
                    {savedTemplates.map((tpl) => (
                      <div key={tpl.id} className={`flex items-center justify-between p-3 border rounded-md cursor-pointer transition-colors ${templateFile?.id === tpl.id ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-200 dark:border-blue-800/60' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`} onClick={() => selectTemplate(tpl)}>
                        <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
                          <Database className="w-4 h-4 text-slate-400 dark:text-slate-400 flex-shrink-0" />
                          {editingTemplateId === tpl.id ? (
                            <Input
                              autoFocus
                              value={editingTemplateName}
                              onChange={(e) => setEditingTemplateName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && editingTemplateName.trim() !== tpl.name && editingTemplateName.trim() !== "") handleRenameTemplate(tpl.id, tpl.name);
                                if (e.key === 'Escape') setEditingTemplateId(null);
                              }}
                              className="h-8 text-sm"
                              onClick={(e) => e.stopPropagation()}
                            />
                          ) : (
                            <span className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate" title={tpl.name}>{tpl.name}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          {templateFile?.id === tpl.id && (
                            <CheckCircle className="w-4 h-4 text-blue-600 flex-shrink-0 mr-1" />
                          )}
                          {isAdmin && (
                            <>
                              {editingTemplateId === tpl.id ? (
                                <>
                                  {editingTemplateName.trim() !== tpl.name && editingTemplateName.trim() !== "" && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={(e) => { e.stopPropagation(); handleRenameTemplate(tpl.id, tpl.name); }}
                                      className="h-8 px-2.5 text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-900/30 text-xs font-semibold transition-colors"
                                    >
                                      Simpan
                                    </Button>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={(e) => { e.stopPropagation(); setEditingTemplateId(null); }}
                                    className="h-8 px-2.5 text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs transition-colors"
                                  >
                                    Cancel
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Button 
                                    variant="ghost" 
                                    size="sm" 
                                    onClick={(e) => { 
                                      e.stopPropagation(); 
                                      setEditingTemplateId(tpl.id);
                                      setEditingTemplateName(tpl.name);
                                    }} 
                                    className="h-7 px-2 text-slate-400 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/40 transition-colors"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button 
                                    variant="ghost" 
                                    size="sm" 
                                    onClick={(e) => { e.stopPropagation(); handleDeleteTemplate(tpl.id, tpl.name); }} 
                                    className="h-7 px-2 text-slate-400 dark:text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {isAdmin && (
                <div className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center transition-colors hover:border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                  <Upload className="w-6 h-6 text-slate-400 dark:text-slate-400 mx-auto mb-3" />
                  <div className="text-sm font-medium text-slate-700 dark:text-slate-300">Unggah Template Word {savedTemplates.length > 0 ? 'Baru' : 'Instance Anda'}</div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">Gunakan format .docx. Berikan tag contoh {'{nosurat}'}, {'{namaketua}'}, dll.</p>
                  <div className="flex justify-center mb-4">
                    <input type="file" ref={fileInputRef} accept=".docx" onChange={handleFileChange} id="file-upload" className="hidden" />
                    <label htmlFor="file-upload" className="cursor-pointer bg-white dark:bg-slate-900 border shadow-sm px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 focus-within:ring-2">
                      Pilih File .docx
                    </label>
                  </div>
                  <details className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-lg p-0 text-sm w-full overflow-hidden">
                    <summary className="font-medium cursor-pointer text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 p-4 focus:outline-none border-b border-transparent open:border-slate-100 dark:border-slate-800 transition-colors">
                      Panduan & Daftar Variabel Template (Klik untuk membuka)
                    </summary>
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/50 space-y-4 h-[400px] overflow-y-auto">

                    
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                      <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                        Data Umum Surat
                      </div>
                      <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex gap-2"><code>{'{nosurat}'}</code><span>: Nomor Surat</span></div>
                        <div className="flex gap-2"><code>{'{asalsurat}'}</code><span>: Asal Surat</span></div>
                        <div className="flex gap-2"><code>{'{nosuratasal}'}</code><span>: Nomor Surat Asal</span></div>
                        <div className="flex gap-2"><code>{'{maksud}'}</code><span>: Maksud Perjalanan</span></div>
                        <div className="flex gap-2"><code>{'{tempat}'}</code><span>: Tempat / Instansi</span></div>
                        <div className="flex gap-2"><code>{'{tujuan}'}</code><span>: Kota Tujuan</span></div>
                        <div className="flex gap-2 md:col-span-2"><code>{'{kode_rekening}'}</code><span>: Kode Rekening (Otomatis berdasar kota tujuan)</span></div>
                        <div className="flex gap-2"><code>{'{tgl_surat}'}</code><span>: Tanggal Surat</span></div>
                        <div className="flex gap-2"><code>{'{pejabat_nama}'}</code><span>: Pejabat Penandatangan</span></div>
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                      <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                        Waktu & Durasi Perjalanan
                      </div>
                      <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex gap-2"><code>{'{tgl_berangkat}'}</code><span>: Tgl Berangkat (Lengkap)</span></div>
                        <div className="flex gap-2"><code>{'{tgl_kembali}'}</code><span>: Tgl Kembali (Lengkap)</span></div>
                        <div className="flex gap-2"><code>{'{tgl_berangkat_angka}'}</code><span>: Tgl Berangkat (Angka)</span></div>
                        <div className="flex gap-2"><code>{'{tgl_kembali_angka}'}</code><span>: Tgl Kembali (Angka)</span></div>
                        <div className="flex gap-2"><code>{'{hari_berangkat}'}</code><span>: Hari Berangkat (Teks)</span></div>
                        <div className="flex gap-2"><code>{'{hari_kembali}'}</code><span>: Hari Kembali (Teks)</span></div>
                        <div className="flex gap-2 md:col-span-2"><code>{'{hari_gabungan}'}</code><span className="text-slate-500 dark:text-slate-400">Cth: Senin Atau Senin - Selasa</span></div>
                        <div className="flex gap-2 md:col-span-2"><code>{'{tanggal_gabungan}'}</code><span className="text-slate-500 dark:text-slate-400">Cth: 20 April Atau 20 - 21 April</span></div>
                        <div className="flex gap-2 md:col-span-2"><code>{'{hari_tanggal_gabungan}'}</code><span className="text-slate-500 dark:text-slate-400">Cth: Senin / 20 April Atau Senin - Selasa / 20 - 21 April</span></div>
                        <div className="flex gap-2"><code>{'{durasi_angka}'}</code><span>: Lama Hari (Angka)</span></div>
                        <div className="flex gap-2"><code>{'{durasi_terbilang}'}</code><span>: Lama Hari (Teks)</span></div>
                      </div>
                    </div>
                    
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                      <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                        Variabel Terbilang (Teks)
                      </div>
                      <div className="p-3 grid grid-cols-1 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex gap-2"><code>{'{tgl_berangkat_terbilang}'}</code><span>: Tgl Berangkat (Cth: Dua Puluh Satu)</span></div>
                        <div className="flex gap-2"><code>{'{tgl_kembali_terbilang}'}</code><span>: Tgl Kembali</span></div>
                        <div className="flex gap-2"><code>{'{tahun_berangkat_terbilang}'}</code><span>: Tahun Berangkat</span></div>
                        <div className="flex gap-2"><code>{'{tahun_kembali_terbilang}'}</code><span>: Tahun Kembali</span></div>
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                      <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                        Data Pegawai (Ketua / Pertama)
                      </div>
                      <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex gap-2"><code>{'{namaketua}'}</code><span>: Nama Ketua</span></div>
                        <div className="flex gap-2"><code>{'{nipketua}'}</code><span>: NIP Ketua</span></div>
                        <div className="flex gap-2"><code>{'{pangkatketua}'}</code><span>: Pangkat Ketua</span></div>
                        <div className="flex gap-2"><code>{'{golonganketua}'}</code><span>: Golongan Ketua</span></div>
                        <div className="flex gap-2 md:col-span-2"><code>{'{jabatanketua}'}</code><span>: Jabatan Ketua</span></div>
                      </div>
                    </div>

                    <div className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden text-xs">
                      <div className="bg-slate-200 px-3 py-2 font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                        Panduan Looping & Logika Kondisi
                      </div>
                      <div className="p-3 space-y-3">
                        <div>
                          <strong className="block text-slate-700 dark:text-slate-300 mb-1">Mencetak Daftar Pengikut (Tidak Termasuk Ketua):</strong>
                          <pre className="font-mono text-[11px] text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 p-2 rounded border border-slate-200 dark:border-slate-800 whitespace-pre-wrap">{'`{#pengikut}\n{no}. {nama} ({nip})\n{/pengikut}`'}</pre>
                        </div>
                        <div>
                          <strong className="block text-slate-700 dark:text-slate-300 mb-1">Mencetak Semua Pegawai Secara Berurutan (Termasuk Ketua):</strong>
                          <pre className="font-mono text-[11px] text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 p-2 rounded border border-slate-200 dark:border-slate-800 whitespace-pre-wrap">{'`{#semua_pegawai}\n{no}. {nama} - {pangkat_gol} - {jabatan}\n{/semua_pegawai}`'}</pre>
                        </div>
                        <div>
                          <strong className="block text-slate-700 dark:text-slate-300 mb-1">Logika Menampilkan Teks Jika Pegawai Lebih Dari 1:</strong>
                          <pre className="font-mono text-[11px] text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 p-2 rounded border border-slate-200 dark:border-slate-800 whitespace-pre-wrap">{'`Kepada:\n{#is_satu_pegawai}{namaketua}{/is_satu_pegawai}\n{#is_banyak_pegawai}Terlampir{/is_banyak_pegawai}`'}</pre>
                        </div>
                        <div>
                          <strong className="block text-slate-700 dark:text-slate-300 mb-1">Memanggil Individu Spesifik:</strong>
                          <pre className="font-mono text-[11px] text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 p-2 rounded border border-slate-200 dark:border-slate-800 whitespace-pre-wrap">Individu 1 (Ketua): {'{pegawai1}'}, {'{nip1}'}, {'{jabatan1}'}, {'{pangkat1}'}, {'{golongan1}'}</pre>
                          <pre className="font-mono text-[11px] text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 p-2 rounded border border-slate-200 dark:border-slate-800 mt-1 whitespace-pre-wrap">Individu 2: {'{pegawai2}'}, {'{nip2}'}, {'{jabatan2}'}, {'{pangkat2}'}, {'{golongan2}'} ...dst.</pre>
                            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                              <strong className="block text-slate-700 dark:text-slate-300 mb-2">Trik MS Word (Tabel & Lebar Kolom):</strong>
                              <ul className="text-[11px] text-slate-500 dark:text-slate-400 space-y-2 list-decimal pl-4">
                                <li>
                                  <strong>Fixed Column Width (Agar ukuran tabel tidak berubah):</strong> Blok kolom tabel di MS Word (misal kolom "NO") &gt; pergi ke menu <strong>Layout</strong> (Table Tools) &gt; isikan angka lebarnya pada <strong>Width</strong> (contoh: <code>1 cm</code>) &gt; klik <strong>AutoFit</strong> &gt; pilih <strong>Fixed Column Width</strong>.
                                </li>
                                <li>
                                  <strong>Mencegah AutoFit:</strong> Klik kanan pada tabel MS Word &gt; <strong>Table Properties</strong> &gt; klik tab <strong>Table</strong> &gt; klik tombol <strong>Options...</strong> &gt; hilangkan centang pada opsi <strong>Automatically resize to fit contents</strong>.
                                </li>
                                <li>
                                  <strong>Paksa 1 Baris (No Wrap text):</strong> Tambahkan akhiran <code>_nowrap</code> pada variabel agar kata-kata tidak turun ke baris baru. Cth: <code>{'{nama_nowrap}'}</code>, <code>{'{pangkat_gol_nowrap}'}</code>.
                                </li>
                              </ul>
                            </div>
                        </div>
                      </div>
                    </div>
                    
                  </div>
                </details>
              </div>
              )}
            </div>

            <div className="flex flex-col gap-3 mt-8">
              <Tooltip content="Buat dokumen Microsoft Word berdasarkan template di atas" className="w-full">
                <Button onClick={handleGenerate} className="w-full h-12 text-sm sm:text-base bg-blue-600 hover:bg-blue-700 text-white" disabled={isGeneratingWord}>
                  {isGeneratingWord ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <FileText className="w-5 h-5 mr-2" />}
                  {isGeneratingWord ? "Memproses..." : "Generate Surat (.docx)"}
                </Button>
              </Tooltip>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="py-4">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-slate-800 dark:text-slate-200">
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Aktivitas Dokumen Terakhir
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4">
            {history.length === 0 ? (
              <div className="text-xs text-center py-4 text-slate-500 dark:text-slate-400">
                Belum ada dokumen yang dihasilkan.
              </div>
            ) : (
              <div className="space-y-3">
                {history.map((item) => (
                  <div key={item.id} className="flex items-start gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0">
                    <div className="bg-blue-50 dark:bg-blue-900/30 p-1.5 rounded-full mt-0.5 border border-blue-100 dark:border-blue-800/50">
                      <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300 truncate">
                        {item.title || "Surat Tugas"}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.suratData.tempatTujuan || "Tanpa Tujuan"} • {new Date(item.createdAt).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
