import React, { useState } from "react";
import { TemplateItem } from "@/lib/database";
import {
  Input,
  Button,
  Tooltip,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  ConfirmDialog,
} from "./ui";
import {
  FileText,
  Upload,
  Trash2,
  Loader2,
  Edit2,
  ArrowRight,
  RefreshCw,
  Settings2,
  Copy,
  CheckCircle2,
  Eye,
} from "lucide-react";
import { toast } from "sonner";

interface TemplateGeneratorCardProps {
  templateFile: { name: string; content: string | ArrayBuffer; id?: string; cloudSynced?: boolean } | null;
  savedTemplates: TemplateItem[];
  editingTemplateId: string | null;
  editingTemplateName: string;
  isGeneratingWord: boolean;
  isSyncingTemplates?: boolean;
  isAdmin: boolean;
  fileInputRef: React.RefObject<HTMLInputElement>;
  selectTemplate: (tpl: TemplateItem) => void;
  handleRenameTemplate: (id: string, oldName: string) => void;
  handleDeleteTemplate: (id: string, name: string) => Promise<void> | void;
  handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSyncTemplates?: () => void;
  setEditingTemplateId: (id: string | null) => void;
  setEditingTemplateName: (name: string) => void;
  handleGenerate: () => void;
  onOpenPreview?: () => void;
  onNavigateToBiaya?: () => void;
}

export function TemplateGeneratorCard({
  templateFile,
  savedTemplates,
  editingTemplateId,
  editingTemplateName,
  isGeneratingWord,
  isSyncingTemplates = false,
  isAdmin,
  fileInputRef,
  selectTemplate,
  handleRenameTemplate,
  handleDeleteTemplate,
  handleFileChange,
  onSyncTemplates,
  setEditingTemplateId,
  setEditingTemplateName,
  handleGenerate,
  onOpenPreview,
  onNavigateToBiaya,
}: TemplateGeneratorCardProps) {
  const [isManageOpen, setIsManageOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const activeTemplate =
    savedTemplates.find((t) => t.id === templateFile?.id) ||
    savedTemplates.find((t) => t.name === templateFile?.name) ||
    null;

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await handleDeleteTemplate(deleteTarget.id, deleteTarget.name);
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleCopyTag = async (tag: string) => {
    try {
      await navigator.clipboard.writeText(tag);
      toast.success(`Tag ${tag} disalin`);
    } catch {
      toast.info(`Gunakan tag ${tag}`);
    }
  };

  return (
    <>
      {/* Hidden file input always available for 1-click upload */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".docx"
        onChange={handleFileChange}
        id="file-upload"
        className="hidden"
      />

      {/* Docked 1-Row Action & Template Command Bar (Zero Scroll Required) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
            <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span className="whitespace-nowrap">Template (Opsional):</span>
          </div>

          {savedTemplates.length > 0 ? (
            <select
              value={templateFile?.id || ""}
              onChange={(e) => {
                const found = savedTemplates.find((t) => t.id === e.target.value);
                if (found) selectTemplate(found);
              }}
              className="h-8 text-xs font-medium px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 min-w-[180px] max-w-[280px] truncate cursor-pointer"
            >
              {savedTemplates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} {tpl.cloudSynced ? "(Cloud)" : "(Lokal)"}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-slate-500 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200 whitespace-nowrap">
              Mode bawaan aktif
            </span>
          )}

          {isAdmin && (
            <Tooltip content="Unggah template Surat Tugas (.docx) baru">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-2.5 text-xs gap-1.5 border-slate-200 text-slate-700 hover:text-blue-600 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600" />
                <span>Unggah .docx</span>
              </Button>
            </Tooltip>
          )}

          {isAdmin && activeTemplate && (
            <Tooltip content={`Hapus template "${activeTemplate.name}"`}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeleteTarget({ id: activeTemplate.id, name: activeTemplate.name })}
                disabled={isDeleting}
                className="h-8 px-2.5 text-xs gap-1.5 border-red-200/90 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 hover:border-red-300 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </Button>
            </Tooltip>
          )}

          {onSyncTemplates && (
            <Tooltip content="Sinkronkan template dengan Cloud">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onSyncTemplates}
                disabled={isSyncingTemplates}
                className="h-8 px-2 text-xs gap-1 text-slate-600 hover:text-blue-600 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingTemplates ? "animate-spin text-blue-600" : ""}`} />
                <span className="hidden sm:inline">{isSyncingTemplates ? "Sinkron..." : "Sinkron"}</span>
              </Button>
            </Tooltip>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setIsManageOpen(true)}
            className="h-8 px-2.5 text-xs gap-1 text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Kelola & Tag</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenPreview && (
            <Button
              type="button"
              onClick={onOpenPreview}
              size="sm"
              className="h-9 px-4 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Dokumen</span>
            </Button>
          )}

          <Tooltip content="Unduh menggunakan file template .docx cadangan">
            <Button
              type="button"
              onClick={handleGenerate}
              variant={onOpenPreview ? "outline" : "default"}
              size="sm"
              className={
                onOpenPreview
                  ? "h-9 px-3 text-xs border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
                  : "h-9 px-4 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
              }
              disabled={isGeneratingWord}
            >
              {isGeneratingWord ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>
                {isGeneratingWord
                  ? "Menyusun..."
                  : onOpenPreview
                  ? "Template .docx"
                  : "Unduh Word (.docx)"}
              </span>
            </Button>
          </Tooltip>

          {onNavigateToBiaya && (
            <Button
              type="button"
              onClick={onNavigateToBiaya}
              variant="outline"
              size="sm"
              className="h-9 px-3.5 text-xs border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100 font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
            >
              <span>Rincian Biaya</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Modal: Kelola Template & Panduan Tag Variabel */}
      <Dialog open={isManageOpen} onOpenChange={setIsManageOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader className="py-4">
            <DialogTitle className="flex items-center gap-2 text-base">
              <FileText className="w-4 h-4 text-blue-600" />
              Kelola Template Word & Panduan Tag Variabel
            </DialogTitle>
            <DialogDescription>
              Pilih, ubah nama, atau hapus template .docx, serta salin tag variabel untuk template surat Anda.
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 overflow-y-auto space-y-5 max-h-[70vh]">
            {/* Daftar Template */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Daftar Template ({savedTemplates.length})
                </span>
                {isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-7 text-xs gap-1.5"
                  >
                    <Upload className="w-3 h-3 text-blue-600" />
                    Unggah File .docx
                  </Button>
                )}
              </div>

              {savedTemplates.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-slate-200 text-xs text-slate-500 text-center">
                  Belum ada template Word tersimpan.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {savedTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      onClick={() => selectTemplate(tpl)}
                      className={`flex items-center justify-between p-2.5 border rounded-lg cursor-pointer text-xs ${
                        templateFile?.id === tpl.id
                          ? "bg-blue-50 border-blue-300 dark:bg-blue-950/40 dark:border-blue-700"
                          : "hover:bg-slate-50 border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1 mr-2">
                        {templateFile?.id === tpl.id && (
                          <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                        )}
                        {editingTemplateId === tpl.id ? (
                          <Input
                            autoFocus
                            value={editingTemplateName}
                            onChange={(e) => setEditingTemplateName(e.target.value)}
                            onKeyDown={(e) => {
                              if (
                                e.key === "Enter" &&
                                editingTemplateName.trim() !== tpl.name &&
                                editingTemplateName.trim() !== ""
                              ) {
                                handleRenameTemplate(tpl.id, tpl.name);
                              }
                              if (e.key === "Escape") setEditingTemplateId(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="h-7 text-xs"
                          />
                        ) : (
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {tpl.name}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                              <span>{tpl.cloudSynced ? "Tersinkron Cloud" : "Tersimpan Lokal"}</span>
                              {tpl.sizeBytes && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">{Math.max(1, Math.round(tpl.sizeBytes / 1024))} KB</span>
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-1 shrink-0">
                          {editingTemplateId === tpl.id ? (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRenameTemplate(tpl.id, tpl.name);
                                }}
                                className="h-7 px-2 text-xs text-emerald-600"
                              >
                                Simpan
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingTemplateId(null);
                                }}
                                className="h-7 px-2 text-xs text-slate-500"
                              >
                                Batal
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingTemplateId(tpl.id);
                                  setEditingTemplateName(tpl.name);
                                }}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-blue-600"
                                title="Ubah Nama"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isDeleting}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteTarget({ id: tpl.id, name: tpl.name });
                                }}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600 hover:bg-red-50"
                                title="Hapus Template"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Panduan Tag Variabel */}
            <div className="space-y-2.5 text-xs">
              <div className="font-bold text-slate-700 dark:text-slate-200">
                Panduan Tag Variabel Template (Klik untuk salin)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">Data Umum & Waktu</div>
                  <div className="grid grid-cols-1 gap-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {[
                      ["{nosurat}", "No Surat"],
                      ["{asalsurat}", "Asal Surat"],
                      ["{nosuratasal}", "No Surat Asal"],
                      ["{maksud}", "Maksud Perjalanan"],
                      ["{tempat}", "Tempat / Instansi"],
                      ["{tujuan}", "Kota Tujuan"],
                      ["{tgl_surat}", "Tgl Surat"],
                      ["{tgl_berangkat}", "Tgl Berangkat"],
                      ["{tgl_kembali}", "Tgl Kembali"],
                      ["{durasi_angka}", "Lama Hari"],
                      ["{pejabat_nama}", "Nama Pejabat"],
                    ].map(([tag, desc]) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleCopyTag(tag)}
                        className="flex items-center justify-between text-left hover:text-blue-600 cursor-pointer"
                      >
                        <span>{tag}</span>
                        <span className="font-sans text-slate-400">{desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-1.5">
                    <div className="font-semibold text-slate-700 dark:text-slate-200">Ketua & Pengikut</div>
                    <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                      <div>{"{namaketua}"}, {"{nipketua}"}</div>
                      <div>{"{pangkatketua}"}, {"{jabatanketua}"}</div>
                      <div className="pt-1 font-sans text-[11px] text-slate-500">
                        Pengikut: <code>{"{#pengikut}{no}. {nama} ({nip}){/pengikut}"}</code>
                      </div>
                      <div className="font-sans text-[11px] text-slate-500">
                        Semua: <code>{"{#semua_pegawai}{no}. {nama}{/semua_pegawai}"}</code>
                      </div>
                    </div>
                  </div>

                  <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 rounded-lg p-3 space-y-1.5">
                    <div className="font-semibold text-indigo-900 dark:text-indigo-200 flex items-center justify-between">
                      <span>Tag Laporan Kunjungan</span>
                      <Copy className="w-3.5 h-3.5 text-indigo-500" />
                    </div>
                    <div className="grid grid-cols-1 gap-1 font-mono text-[11px] text-indigo-800 dark:text-indigo-300">
                      {["{hasil_kunjungan}", "{permasalahan}", "{penyelesaian}", "{saran}"].map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleCopyTag(tag)}
                          className="text-left hover:underline cursor-pointer"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="py-3">
            <Button type="button" size="sm" onClick={() => setIsManageOpen(false)}>
              Selesai
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Hapus Template Word?"
        description={`Template "${deleteTarget?.name || ""}" akan dihapus dari daftar template dan penyimpanan Cloud.`}
        confirmText="Ya, Hapus Template"
        confirmButtonClass="bg-red-600 hover:bg-red-700 text-white"
        cancelText="Batal"
        icon={<Trash2 className="w-10 h-10 text-red-500 mb-4 mx-auto" />}
      />
    </>
  );
}
