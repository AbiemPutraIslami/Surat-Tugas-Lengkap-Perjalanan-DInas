import React, { useState, useEffect, useRef } from "react";
import { Employee, SuratData } from "@/types";
import { EmployeeDB, TemplateDB, TemplateItem } from "@/lib/database";
import { generateWord } from "@/lib/doc-generator";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button, Tooltip } from "./ui";
import { FileText, Download, CheckCircle, Upload, Trash2, Database, Loader2, Edit2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  suratData: SuratData;
  setSuratData: (d: SuratData) => void;
  selectedEmployees: Employee[];
  setSelectedEmployees: (e: Employee[]) => void;
}

export function TabSuratTugas({ suratData, setSuratData, selectedEmployees, setSelectedEmployees }: Props) {
  const [dbEmployees, setDbEmployees] = useState<Employee[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<TemplateItem[]>([]);
  const [templateFile, setTemplateFile] = useState<{name: string, content: string | ArrayBuffer, id?: string} | null>(null);
  const [searchPegawai, setSearchPegawai] = useState("");
  const [isGeneratingWord, setIsGeneratingWord] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateName, setEditingTemplateName] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDbEmployees(EmployeeDB.get());
    const templates = TemplateDB.get();
    setSavedTemplates(templates);
    if (templates.length > 0) {
      setTemplateFile({ 
        id: templates[0].id, 
        name: templates[0].name, 
        content: templates[0].content 
      });
    }
  }, []);

  const filteredDbEmployees = dbEmployees.filter(emp =>
    emp.nama.toLowerCase().includes(searchPegawai.toLowerCase()) ||
    (emp.jabatan && emp.jabatan.toLowerCase().includes(searchPegawai.toLowerCase())) ||
    (emp.bidang && emp.bidang.toLowerCase().includes(searchPegawai.toLowerCase()))
  );

  const handleCheckboxChange = (emp: Employee, checked: boolean) => {
    if (checked) {
      setSelectedEmployees([...selectedEmployees, emp]);
    } else {
      setSelectedEmployees(selectedEmployees.filter((e) => e.id !== emp.id));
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
        TemplateDB.add(newTemplate);
        
        const templates = TemplateDB.get();
        setSavedTemplates(templates);
        setTemplateFile(newTemplate);
        
        toast.success("Template berhasil disimpan!");
      } catch (err) {
        toast.error("Gagal menyimpan template.", { description: "Penyimpanan browser penuh atau file terlalu besar. Template tetap dapat digunakan pada sesi ini, namun akan hilang saat dimuat ulang." });
        setTemplateFile({ name: file.name, content: buffer });
      }
    }
  };

  const handleDeleteTemplate = (id: string, name: string) => {
    TemplateDB.delete(id);
    const updated = TemplateDB.get();
    setSavedTemplates(updated);
    if (templateFile?.id === id) {
      if (updated.length > 0) {
        setTemplateFile(updated[0]);
      } else {
        setTemplateFile(null);
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
    toast.success(`Template ${name} dihapus.`);
  };

  const selectTemplate = (template: TemplateItem) => {
    setTemplateFile(template);
  };

  const handleRenameTemplate = (id: string) => {
    if (!editingTemplateName.trim()) {
      setEditingTemplateId(null);
      return;
    }
    
    const all = TemplateDB.get();
    const idx = all.findIndex((t: TemplateItem) => t.id === id);
    if (idx > -1) {
      all[idx].name = editingTemplateName;
      TemplateDB.save(all);
      
      const updated = TemplateDB.get();
      setSavedTemplates(updated);
      
      if (templateFile?.id === id) {
        setTemplateFile(prev => prev ? { ...prev, name: editingTemplateName } : null);
      }
      
      toast.success("Template berhasil diubah nama.");
    }
    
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
          <CardHeader>
            <CardTitle>Data Surat Tugas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label requiredIndicator>Nomor Surat</Label>
                <Tooltip content="Masukkan nomor urut surat, contoh: 090/123/2026" className="w-full">
                  <Input value={suratData.noSurat} onChange={(e) => setSuratData({...suratData, noSurat: e.target.value})} placeholder="090/..../2026" />
                </Tooltip>
              </div>
              <div className="space-y-1">
                <Label requiredIndicator>Tanggal Surat</Label>
                <Input type="date" value={suratData.tglSurat} onChange={(e) => setSuratData({...suratData, tglSurat: e.target.value})} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Asal Surat</Label>
                <Input value={suratData.asalSurat || ""} onChange={(e) => setSuratData({...suratData, asalSurat: e.target.value})} placeholder="Dinas Komunikasi..." />
              </div>
              <div className="space-y-1">
                <Label>Nomor Surat Asal</Label>
                <Input value={suratData.noSuratAsal || ""} onChange={(e) => setSuratData({...suratData, noSuratAsal: e.target.value})} placeholder="100/..." />
              </div>
            </div>

              <div className="space-y-1">
                <Label requiredIndicator>Maksud Perjalanan Dinas / Tentang</Label>
                <Tooltip content="Tujuan rinci dari perjalanan dinas" className="w-full">
                  <Input value={suratData.maksudPerjalanan} onChange={(e) => setSuratData({...suratData, maksudPerjalanan: e.target.value})} placeholder="Rapat Koordinasi Nasional..." />
                </Tooltip>
              </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label requiredIndicator>Tempat / Instansi Tujuan</Label>
                <Input value={suratData.tempat || ""} onChange={(e) => setSuratData({...suratData, tempat: e.target.value})} placeholder="Hotel Aston" />
              </div>
              <div className="space-y-1">
                <Label requiredIndicator>Kota Tujuan</Label>
                <Tooltip content="Nama kota tempat instansi/hotel berada" className="w-full">
                  <Input value={suratData.tempatTujuan} onChange={(e) => setSuratData({...suratData, tempatTujuan: e.target.value})} placeholder="Jakarta" />
                </Tooltip>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label requiredIndicator>Tanggal Berangkat</Label>
                <Input type="date" value={suratData.tglBerangkat} onChange={(e) => setSuratData({...suratData, tglBerangkat: e.target.value})} />
              </div>
              <div className="space-y-1">
                <Label requiredIndicator>Tanggal Kembali</Label>
                <Input type="date" value={suratData.tglKembali} onChange={(e) => setSuratData({...suratData, tglKembali: e.target.value})} />
              </div>
            </div>
            
            <div className="border-t pt-4 space-y-4">
              <Label className="text-base text-slate-800">Pejabat & Bendahara (Tetap)</Label>
              <div className="bg-slate-50 p-4 rounded-md border border-slate-200 text-sm space-y-3">
                <div>
                  <div className="font-semibold text-slate-700">Pengguna Anggaran / Pejabat Penandatangan</div>
                  <div className="text-slate-600">Regar Jeane Dealen Nangka, S.STP., M.Si.</div>
                  <div className="text-slate-500 text-xs">NIP. 19830111 200112 1 002</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-700">Pejabat Pelaksana Teknis Kegiatan</div>
                  <div className="text-slate-600">Nurul Aini Dwi Kusuma Wati, S.E., M.M.</div>
                  <div className="text-slate-500 text-xs">NIP. 19780518 200212 2 004</div>
                </div>
                <div>
                  <div className="font-semibold text-slate-700">Bendahara Pengeluaran</div>
                  <div className="text-slate-600">Prasetyo Aji Siswoyo, S.Kom.</div>
                  <div className="text-slate-500 text-xs">NIP. 19840421 201903 1 005</div>
                </div>
                <div className="text-xs text-blue-600 mt-2 italic">* Data ini sudah di-lock agar tidak perlu diisi berulang kali.</div>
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
                <p className="text-sm text-slate-500 mt-1">Pilih 1 sebagai Ketua, dan sisanya otomatis menjadi Pengikut.</p>
              </div>
              <div className="relative w-full md:w-64">
                <Input 
                  placeholder="Cari pegawai..." 
                  className="pl-8 h-9 text-sm" 
                  value={searchPegawai} 
                  onChange={e => setSearchPegawai(e.target.value)} 
                />
                <svg className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="max-h-64 overflow-y-auto border rounded-md p-2 space-y-1 bg-white">
              {filteredDbEmployees.length === 0 ? (
                <div className="text-sm p-4 text-center text-slate-500">
                  {searchPegawai ? "Tidak ada pegawai yang sesuai dengan pencarian." : "Belum ada data pegawai. Tambahkan di tab Data Pegawai."}
                </div>
              ) : filteredDbEmployees.map(emp => {
                const isSelected = selectedEmployees.some(e => e.id === emp.id);
                // The first selected is "Ketua"
                const isKetua = selectedEmployees.length > 0 && selectedEmployees[0].id === emp.id;
                
                return (
                  <label key={emp.id} className={`flex items-center space-x-3 p-3 rounded-md cursor-pointer border transition-colors ${isSelected ? 'bg-blue-50/50 border-blue-200' : 'hover:bg-slate-50 border-transparent border-b-slate-100 last:border-b-transparent'}`}>
                    <input type="checkbox" checked={isSelected} onChange={(e) => handleCheckboxChange(emp, e.target.checked)} className="w-4 h-4 accent-blue-600 border-slate-300 rounded" />
                    <div className="flex-1">
                      <div className="font-medium text-sm text-slate-800 flex items-center gap-2">
                        {emp.nama}
                        {isKetua && <span className="bg-blue-600 shadow-sm text-white text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wide font-semibold">Ketua Tim</span>}
                      </div>
                      <div className="text-[13px] text-slate-500 mt-0.5">
                        {emp.jabatan || "-"} {emp.bidang ? `• ${emp.bidang}` : ""}
                      </div>
                    </div>
                  </label>
                )
              })}
            </div>
            
            {selectedEmployees.length > 0 && (
              <div className="mt-4 p-4 bg-slate-50 text-slate-700 text-sm rounded-lg border border-slate-200">
                <div className="font-semibold mb-3 flex items-center gap-2 text-slate-900">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  Struktur Tim Pilihan ({selectedEmployees.length} Orang)
                  <span className="text-xs font-normal text-slate-500 ml-auto">Tarik & lepas untuk ubah urutan</span>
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
                      className="flex items-center gap-3 bg-white p-2 rounded border border-slate-200 hover:border-blue-300 hover:shadow-sm cursor-grab active:cursor-grabbing transition-all"
                    >
                      <div className="w-5 text-center font-medium text-slate-400 select-none">
                        {index + 1}.
                      </div>
                      <div className="flex-1 font-medium text-slate-900">
                        {emp.nama}
                      </div>
                      <div className="w-16">
                        {index === 0 ? (
                          <span className="bg-blue-600 shadow-sm text-white text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wide font-semibold">Ketua</span>
                        ) : (
                          <span className="text-xs text-slate-500">Anggota</span>
                        )}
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
                      <div key={tpl.id} className={`flex items-center justify-between p-3 border rounded-md cursor-pointer transition-colors ${templateFile?.id === tpl.id ? 'bg-blue-50 border-blue-200' : 'hover:bg-slate-50'}`} onClick={() => selectTemplate(tpl)}>
                        <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
                          <Database className="w-4 h-4 text-slate-400 flex-shrink-0" />
                          {editingTemplateId === tpl.id ? (
                            <Input
                              autoFocus
                              value={editingTemplateName}
                              onChange={(e) => setEditingTemplateName(e.target.value)}
                              onBlur={() => handleRenameTemplate(tpl.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleRenameTemplate(tpl.id);
                                if (e.key === 'Escape') setEditingTemplateId(null);
                              }}
                              className="h-7 text-sm"
                              onClick={(e) => e.stopPropagation()}
                            />
                          ) : (
                            <span className="text-sm font-medium text-slate-700 truncate" title={tpl.name}>{tpl.name}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          {templateFile?.id === tpl.id && (
                            <CheckCircle className="w-4 h-4 text-blue-600 flex-shrink-0 mr-1" />
                          )}
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={(e) => { 
                              e.stopPropagation(); 
                              setEditingTemplateId(tpl.id);
                              setEditingTemplateName(tpl.name);
                            }} 
                            className="h-7 px-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                            disabled={editingTemplateId === tpl.id}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={(e) => { e.stopPropagation(); handleDeleteTemplate(tpl.id, tpl.name); }} 
                            className="h-7 px-2 text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center transition-colors hover:border-slate-300 bg-slate-50">
                <Upload className="w-6 h-6 text-slate-400 mx-auto mb-3" />
                <div className="text-sm font-medium text-slate-700">Unggah Template Word {savedTemplates.length > 0 ? 'Baru' : 'Instance Anda'}</div>
                <p className="text-xs text-slate-500 mt-1 mb-4">Gunakan format .docx. Berikan tag contoh {'{nosurat}'}, {'{namaketua}'}, dll.</p>
                <div className="flex justify-center mb-4">
                  <input type="file" ref={fileInputRef} accept=".docx" onChange={handleFileChange} id="file-upload" className="hidden" />
                  <label htmlFor="file-upload" className="cursor-pointer bg-white border shadow-sm px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-50 focus-within:ring-2">
                    Pilih File .docx
                  </label>
                </div>
                <details className="text-left bg-white border rounded-md p-3 text-xs w-full">
                  <summary className="font-medium cursor-pointer text-slate-700 hover:text-blue-600 focus:outline-none">
                    Daftar Lengkap Variabel Template (Klik untuk membuka)
                  </summary>
                  <div className="mt-3 text-slate-600 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <ul className="list-disc pl-4 space-y-1">
                      <li><code>{'{nosurat}'}</code> : Nomor Surat</li>
                      <li><code>{'{asalsurat}'}</code> : Asal Surat</li>
                      <li><code>{'{nosuratasal}'}</code> : Nomor Surat Asal</li>
                      <li><code>{'{maksud}'}</code> : Maksud Perjalanan Dinas</li>
                      <li><code>{'{tempat}'}</code> : Tempat / Instansi Tujuan</li>
                      <li><code>{'{tujuan}'}</code> : Kota Tujuan</li>
                      <li><code>{'{kode_rekening}'}</code> : Kode Rekening (Otomatis berdasarkan kota tujuan)</li>
                      <li><code>{'{tgl_berangkat}'}</code> : Tanggal Berangkat (Lengkap)</li>
                      <li><code>{'{tgl_berangkat_angka}'}</code> : Tanggal Berangkat Saja (Angka, cth: 15)</li>
                      <li><code>{'{tgl_kembali}'}</code> : Tanggal Kembali (Lengkap)</li>
                      <li><code>{'{tgl_kembali_angka}'}</code> : Tanggal Kembali Saja (Angka, cth: 20)</li>
                      <li><code>{'{hari_berangkat}'}</code> : Nama Hari Berangkat (cth: Senin)</li>
                      <li><code>{'{hari_kembali}'}</code> : Nama Hari Kembali (cth: Rabu)</li>
                      <li><code>{'{hari_gabungan}'}</code> : Hari Jika Sama (Senin), Beda (Senin - Selasa)</li>
                      <li><code>{'{tanggal_gabungan}'}</code> : Tgl Jika Sama (20 April), Beda (20 - 21 April)</li>
                      <li><code>{'{hari_tanggal_gabungan}'}</code> : Cerdas format (Senin / 20 April Atau Senin - Selasa / 20 - 21 April)</li>
                      <li><code>{'{tgl_berangkat_terbilang}'}</code> : Tgl Berangkat Dlm Teks (cth: Dua Puluh Satu)</li>
                      <li><code>{'{tgl_kembali_terbilang}'}</code> : Tgl Kembali Dlm Teks</li>
                      <li><code>{'{tgl_surat}'}</code> : Tanggal Surat</li>
                    </ul>
                    <ul className="list-disc pl-4 space-y-1">
                      <li><code>{'{tahun_berangkat_terbilang}'}</code> : Tahun Berangkat Dlm Teks</li>
                      <li><code>{'{tahun_kembali_terbilang}'}</code> : Tahun Kembali Dlm Teks</li>
                      <li><code>{'{durasi_angka}'}</code> : Durasi Angka (Lama Hari)</li>
                      <li><code>{'{durasi_terbilang}'}</code> : Durasi Terbilang (Lama Hari)</li>
                      <li><code>{'{namaketua}'}</code> : Nama Ketua</li>
                      <li><code>{'{nipketua}'}</code> : NIP Ketua</li>
                      <li><code>{'{pangkatketua}'}</code> : Pangkat Ketua</li>
                      <li><code>{'{golonganketua}'}</code> : Golongan Ketua</li>
                      <li><code>{'{jabatanketua}'}</code> : Jabatan Ketua</li>
                      <li><code>{'{pejabat_nama}'}</code> : Pejabat Penandatangan</li>
                    </ul>
                    <div className="col-span-1 sm:col-span-2 mt-2 pt-2 border-t text-[11px] bg-slate-50 p-2 rounded">
                      <strong className="block text-slate-700 mb-1">Mencetak Daftar Pengikut (Gunakan Loop):</strong>
                      <pre className="font-mono text-slate-800 bg-slate-200/50 p-2 rounded whitespace-pre-wrap">{'`{#pengikut}\n{no}. {nama} ({nip})\n{/pengikut}`'}</pre>
                    </div>
                    <div className="col-span-1 sm:col-span-2 text-[11px] bg-slate-50 p-2 rounded">
                      <strong className="block text-slate-700 mb-1">Panggil Individu Pilihan:</strong>
                      <pre className="font-mono text-slate-800 bg-slate-200/50 p-2 rounded whitespace-pre-wrap">Individu 1 (Ketua): {'{pegawai1}'}, {'{nip1}'}, {'{jabatan1}'}, {'{pangkat1}'}, {'{golongan1}'}</pre>
                      <pre className="font-mono text-slate-800 bg-slate-200/50 p-2 rounded mt-1 whitespace-pre-wrap">Individu 2: {'{pegawai2}'}, {'{nip2}'}, {'{jabatan2}'}, {'{pangkat2}'}, {'{golongan2}'} ... dan seterusnya.</pre>
                    </div>
                  </div>
                </details>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <Tooltip content="Buat dokumen Microsoft Word berdasarkan template di atas" className="flex-1 w-full">
                <Button onClick={handleGenerate} className="w-full h-12 text-sm sm:text-base" disabled={isGeneratingWord}>
                  {isGeneratingWord ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <FileText className="w-5 h-5 mr-2" />}
                  {isGeneratingWord ? "Memproses..." : "Generate Surat (.docx)"}
                </Button>
              </Tooltip>
              <Tooltip content="Buat langsung dokumen PDF dengan format standar" className="flex-1 w-full">
                <Button onClick={async () => {
                if (selectedEmployees.length === 0) {
                  toast.error("Daftar Penugasan Kosong", {
                    description: "Minimal 1 pegawai harus dipilih sebelum membuat PDF."
                  });
                  return;
                }
                setIsGeneratingPdf(true);
                try {
                  const { generateSuratTugasPDF } = await import("@/lib/pdf-generator");
                  generateSuratTugasPDF(suratData, selectedEmployees);
                  toast.success("PDF Surat Tugas berhasil diunduh.");
                } catch (e: any) {
                  toast.error("Gagal Menghasilkan PDF", { description: e.message || "Silakan cek kembali kelengkapan field surat tugas sebelum membuat PDF." });
                } finally {
                  setIsGeneratingPdf(false);
                }
              }} variant="outline" className="flex-1 h-12 text-sm sm:text-base text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 w-full" disabled={isGeneratingPdf}>
                {isGeneratingPdf ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <Download className="w-5 h-5 mr-2" />}
                {isGeneratingPdf ? "Memproses..." : "Unduh PDF"}
                </Button>
              </Tooltip>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
