import React from "react";
import { TemplateItem } from "@/lib/database";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button, Tooltip } from "./ui";
import { 
  FileText, Download, CheckCircle, Upload, Trash2, Database, Loader2, Edit2, 
  ArrowRight, ChevronRight, Sliders, Printer
} from "lucide-react";

interface TemplateGeneratorCardProps {
  templateFile: { name: string; content: string | ArrayBuffer; id?: string } | null;
  savedTemplates: TemplateItem[];
  editingTemplateId: string | null;
  editingTemplateName: string;
  isGeneratingWord: boolean;
  isGeneratingPdf: boolean;
  isAdmin: boolean;
  fileInputRef: React.RefObject<HTMLInputElement>;
  selectTemplate: (tpl: TemplateItem) => void;
  handleRenameTemplate: (id: string, oldName: string) => void;
  handleDeleteTemplate: (id: string, name: string) => void;
  handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  setEditingTemplateId: (id: string | null) => void;
  setEditingTemplateName: (name: string) => void;
  handleGenerate: () => void;
  handleGeneratePdf: () => void;
  onOpenPrintModal?: () => void;
  onNavigateToBiaya?: () => void;
}

export function TemplateGeneratorCard({
  templateFile,
  savedTemplates,
  editingTemplateId,
  editingTemplateName,
  isGeneratingWord,
  isGeneratingPdf,
  isAdmin,
  fileInputRef,
  selectTemplate,
  handleRenameTemplate,
  handleDeleteTemplate,
  handleFileChange,
  setEditingTemplateId,
  setEditingTemplateName,
  handleGenerate,
  handleGeneratePdf,
  onOpenPrintModal,
  onNavigateToBiaya
}: TemplateGeneratorCardProps) {
  return (
    <Card className="shadow-2xs border-slate-200/80 dark:border-slate-800">
      <CardHeader className="py-2.5 px-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Format Template & Cetak Dokumen</span>
          </CardTitle>
          {templateFile && (
            <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 truncate max-w-[160px] bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded border border-blue-200/60 dark:border-blue-800/60">
              {templateFile.name}
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-3.5 space-y-3">
        {savedTemplates.length > 0 && (
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Pilih Template Tersimpan (.docx)</Label>
            <div className="grid gap-1.5 max-h-36 overflow-y-auto pr-1">
              {savedTemplates.map((tpl) => (
                <div 
                  key={tpl.id} 
                  className={`flex items-center justify-between p-2 border rounded-lg cursor-pointer transition-colors text-xs ${templateFile?.id === tpl.id ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-200 dark:border-blue-800/60' : 'hover:bg-slate-50 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-800'}`} 
                  onClick={() => selectTemplate(tpl)}
                >
                  <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
                    <Database className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 flex-shrink-0" />
                    {editingTemplateId === tpl.id ? (
                      <Input
                        autoFocus
                        value={editingTemplateName}
                        onChange={(e) => setEditingTemplateName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editingTemplateName.trim() !== tpl.name && editingTemplateName.trim() !== "") handleRenameTemplate(tpl.id, tpl.name);
                          if (e.key === 'Escape') setEditingTemplateId(null);
                        }}
                        className="h-7 text-xs"
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <span className="font-medium text-slate-700 dark:text-slate-300 truncate" title={tpl.name}>{tpl.name}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {templateFile?.id === tpl.id && (
                      <CheckCircle className="w-3.5 h-3.5 text-blue-600 flex-shrink-0 mr-1" />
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
                                className="h-7 px-2 text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-900/30 text-xs font-semibold"
                              >
                                Simpan
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => { e.stopPropagation(); setEditingTemplateId(null); }}
                              className="h-7 px-2 text-slate-500 hover:text-slate-700 text-xs"
                            >
                              Batal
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
                              className="h-6 w-6 p-0 text-slate-400 hover:text-blue-600"
                            >
                              <Edit2 className="w-3 h-3" />
                            </Button>
                            <Button 
                              variant="ghost" 
                              size="sm" 
                              onClick={(e) => { e.stopPropagation(); handleDeleteTemplate(tpl.id, tpl.name); }} 
                              className="h-6 w-6 p-0 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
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

        {/* ACTION BUTTONS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
          <Tooltip content="Buat dan unduh dokumen Microsoft Word (.docx)" className="w-full">
            <Button 
              onClick={handleGenerate} 
              variant="outline"
              className="w-full h-9 text-xs border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 font-semibold shadow-2xs transition-all flex items-center justify-center gap-1.5" 
              disabled={isGeneratingWord}
            >
              {isGeneratingWord ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
              <span>{isGeneratingWord ? "Memproses..." : "Unduh Word"}</span>
            </Button>
          </Tooltip>

          <Tooltip content="Cetak langsung sebagai dokumen resmi PDF" className="w-full">
            <Button 
              onClick={handleGeneratePdf} 
              className="w-full h-9 text-xs bg-red-600 hover:bg-red-700 text-white font-semibold shadow-2xs transition-all flex items-center justify-center gap-1.5" 
              disabled={isGeneratingPdf}
            >
              {isGeneratingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>{isGeneratingPdf ? "Menyusun..." : "Simpan PDF"}</span>
            </Button>
          </Tooltip>

          {onOpenPrintModal && (
            <Tooltip content="Atur orientasi, batas margin, dan skala agar dokumen pas 1 halaman A4 (Pintasan: Ctrl+P)" className="w-full">
              <Button 
                type="button"
                onClick={onOpenPrintModal} 
                variant="outline"
                className="w-full h-9 text-xs border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 font-semibold shadow-2xs transition-all flex items-center justify-center gap-1.5" 
              >
                <Sliders className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Tata Letak A4</span>
                <span className="hidden xl:inline-block text-[10px] px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-500 font-mono">Ctrl+P</span>
              </Button>
            </Tooltip>
          )}

          {onNavigateToBiaya && (
            <Tooltip content="Lanjut ke langkah berikutnya untuk mengisi rincian biaya & kuitansi SPPD" className="w-full">
              <Button 
                type="button" 
                onClick={onNavigateToBiaya} 
                className="w-full h-9 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-2xs transition-all flex items-center justify-center gap-1.5"
              >
                <span>Rincian Biaya</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
          )}
        </div>

        {/* COLLAPSIBLE TEMPLATE UPLOAD & VARIABLES GUIDE */}
        <details className="group border border-slate-200/80 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50/60 dark:bg-slate-800/40 text-xs">
          <summary className="p-2.5 font-medium cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-300 hover:bg-slate-100/60 dark:hover:bg-slate-800 select-none">
            <span className="flex items-center gap-1.5 font-medium">
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Unggah Template Word & Panduan Tag Variabel</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 group-open:rotate-90 transition-transform text-slate-400" />
          </summary>
          <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            {isAdmin && (
              <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-3 text-center bg-slate-50/50 dark:bg-slate-800/50">
                <p className="text-xs text-slate-600 dark:text-slate-400 mb-2">Unggah file template Word (.docx) dengan tag format</p>
                <input type="file" ref={fileInputRef} accept=".docx" onChange={handleFileChange} id="file-upload" className="hidden" />
                <label htmlFor="file-upload" className="cursor-pointer inline-flex items-center gap-1.5 bg-white dark:bg-slate-800 border shadow-2xs px-3 py-1.5 rounded-md text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-700">
                  <Upload className="w-3.5 h-3.5 text-blue-600" />
                  <span>Pilih File .docx</span>
                </label>
              </div>
            )}

            <div className="max-h-56 overflow-y-auto space-y-2.5 pr-1 text-[11px]">
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 rounded-md p-2.5">
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Tag Data Umum Surat</div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600 dark:text-slate-400 font-mono">
                  <div>{'{nosurat}'} : No Surat</div>
                  <div>{'{asalsurat}'} : Asal Surat</div>
                  <div>{'{nosuratasal}'} : No Surat Asal</div>
                  <div>{'{maksud}'} : Maksud Perjalanan</div>
                  <div>{'{tempat}'} : Tempat / Instansi</div>
                  <div>{'{tujuan}'} : Kota Tujuan</div>
                  <div>{'{tgl_surat}'} : Tgl Surat</div>
                  <div>{'{pejabat_nama}'} : Nama Pejabat</div>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 rounded-md p-2.5">
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Tag Waktu & Durasi</div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600 dark:text-slate-400 font-mono">
                  <div>{'{tgl_berangkat}'} : Tgl Berangkat</div>
                  <div>{'{tgl_kembali}'} : Tgl Kembali</div>
                  <div>{'{hari_berangkat}'} : Hari Berangkat</div>
                  <div>{'{hari_kembali}'} : Hari Kembali</div>
                  <div>{'{durasi_angka}'} : Lama Hari (Angka)</div>
                  <div>{'{durasi_terbilang}'} : Lama Hari (Teks)</div>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 rounded-md p-2.5">
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Tag Ketua & Perulangan Anggota</div>
                <div className="space-y-1 font-mono text-slate-600 dark:text-slate-400">
                  <div>{'{namaketua}'}, {'{nipketua}'}, {'{pangkatketua}'}, {'{jabatanketua}'}</div>
                  <div className="pt-1 text-[10px] font-sans text-slate-500">
                    Loop Pengikut: <code>{'{#pengikut}{no}. {nama} ({nip}){/pengikut}'}</code>
                  </div>
                  <div className="text-[10px] font-sans text-slate-500">
                    Semua Pegawai: <code>{'{#semua_pegawai}{no}. {nama} - {jabatan}{/semua_pegawai}'}</code>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
