import React, { useState, useEffect } from "react";
import { Employee, SuratData } from "@/types";
import { EmployeeDB } from "@/lib/database";
import { generateWord } from "@/lib/doc-generator";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button } from "./ui";
import { FileText, Download, CheckCircle, Upload } from "lucide-react";
import { toast } from "sonner";

interface Props {
  suratData: SuratData;
  setSuratData: (d: SuratData) => void;
  selectedEmployees: Employee[];
  setSelectedEmployees: (e: Employee[]) => void;
}

export function TabSuratTugas({ suratData, setSuratData, selectedEmployees, setSelectedEmployees }: Props) {
  const [dbEmployees, setDbEmployees] = useState<Employee[]>([]);
  const [templateFile, setTemplateFile] = useState<File | null>(null);

  useEffect(() => {
    setDbEmployees(EmployeeDB.get());
  }, []);

  const handleCheckboxChange = (emp: Employee, checked: boolean) => {
    if (checked) {
      setSelectedEmployees([...selectedEmployees, emp]);
    } else {
      setSelectedEmployees(selectedEmployees.filter((e) => e.id !== emp.id));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setTemplateFile(e.target.files[0]);
    }
  };

  const handleGenerate = async () => {
    if (!templateFile) {
      toast.error("Template Word belum diunggah", {
        description: "Silakan unggah template Word (.docx) terlebih dahulu."
      });
      return;
    }
    if (selectedEmployees.length === 0) {
      toast.error("Pegawai belum dipilih", {
        description: "Pilih minimal 1 pegawai yang ditugaskan di daftar pegawai."
      });
      return;
    }

    const toastId = toast.loading("Sedang memproses dokumen...");

    try {
      const buffer = await templateFile.arrayBuffer();
      await generateWord(buffer, suratData, selectedEmployees);
      toast.success("Dokumen berhasil dibuat", {
        id: toastId,
        description: "Surat tugas telah diunduh otomatis."
      });
    } catch (err: any) {
      toast.error("Gagal membuat dokumen", {
        id: toastId,
        description: err.message
      });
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
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Nomor Surat</Label>
                <Input value={suratData.noSurat} onChange={(e) => setSuratData({...suratData, noSurat: e.target.value})} placeholder="090/..../2026" />
              </div>
              <div className="space-y-1">
                <Label>Tanggal Surat</Label>
                <Input type="date" value={suratData.tglSurat} onChange={(e) => setSuratData({...suratData, tglSurat: e.target.value})} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Maksud Perjalanan Dinas</Label>
              <Input value={suratData.maksudPerjalanan} onChange={(e) => setSuratData({...suratData, maksudPerjalanan: e.target.value})} placeholder="Rapat Koordinasi Nasional..." />
            </div>

            <div className="space-y-1">
              <Label>Tempat Tujuan</Label>
              <Input value={suratData.tempatTujuan} onChange={(e) => setSuratData({...suratData, tempatTujuan: e.target.value})} placeholder="Jakarta" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Tanggal Berangkat</Label>
                <Input type="date" value={suratData.tglBerangkat} onChange={(e) => setSuratData({...suratData, tglBerangkat: e.target.value})} />
              </div>
              <div className="space-y-1">
                <Label>Tanggal Kembali</Label>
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
            <CardTitle>Pegawai Ditugaskan</CardTitle>
            <p className="text-sm text-slate-500">Pilih 1 sebagai Ketua, dan sisanya otomatis menjadi Pengikut.</p>
          </CardHeader>
          <CardContent>
            <div className="max-h-60 overflow-y-auto border rounded-md p-2 space-y-1">
              {dbEmployees.length === 0 ? (
                <div className="text-sm p-2 text-slate-500">Belum ada data pegawai. Tambahkan di tab Data Pegawai.</div>
              ) : dbEmployees.map(emp => {
                const isSelected = selectedEmployees.some(e => e.id === emp.id);
                // The first selected is "Ketua"
                const isKetua = selectedEmployees.length > 0 && selectedEmployees[0].id === emp.id;
                
                return (
                  <label key={emp.id} className="flex items-center space-x-3 p-2 hover:bg-slate-50 rounded cursor-pointer border-b last:border-0">
                    <input type="checkbox" checked={isSelected} onChange={(e) => handleCheckboxChange(emp, e.target.checked)} className="w-4 h-4 accent-slate-900 border-slate-300 rounded" />
                    <div className="flex-1">
                      <div className="font-medium text-sm flex items-center gap-2">
                        {emp.nama}
                        {isKetua && <span className="bg-slate-900 text-white text-[10px] px-1.5 py-0.5 rounded uppercase tracking-wide">Ketua</span>}
                      </div>
                      <div className="text-xs text-slate-500">{emp.jabatan}</div>
                    </div>
                  </label>
                )
              })}
            </div>
            
            {selectedEmployees.length > 0 && (
              <div className="mt-4 p-3 bg-blue-50 text-blue-800 text-sm rounded-md border border-blue-100">
                <strong>{selectedEmployees.length} Pegawai terpilih.</strong> Pegawai pertama ({selectedEmployees[0].nama}) otomatis ditetapkan sebagai ketua pelaksana.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Generator Surat (.docx)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center transition-colors hover:border-slate-300 bg-slate-50">
              <Upload className="w-8 h-8 text-slate-400 mx-auto mb-4" />
              <div className="text-sm font-medium text-slate-700">Unggah Template Word Instance Anda</div>
              <p className="text-xs text-slate-500 mt-1 mb-4">Gunakan format .docx. Berikan tag contoh {'{nosurat}'}, {'{namaketua}'}, dll.</p>
              <div className="flex justify-center">
                <input type="file" accept=".docx" onChange={handleFileChange} id="file-upload" className="opacity-0 w-0 h-0 absolute" />
                <label htmlFor="file-upload" className="cursor-pointer bg-white border shadow-sm px-4 py-2 rounded-md text-sm font-medium hover:bg-slate-50 focus-within:ring-2">
                  Pilih File .docx
                </label>
              </div>
              {templateFile && (
                <div className="mt-4 flex items-center justify-center text-sm text-green-700 bg-green-50 py-2 rounded-md border border-green-100">
                  <CheckCircle className="w-4 h-4 mr-2" />
                  {templateFile.name} siap digunakan!
                </div>
              )}
            </div>

            <Button onClick={handleGenerate} className="w-full h-12 text-base">
              <FileText className="w-5 h-5 mr-2" />
              Generate & Unduh Surat
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
