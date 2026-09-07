import React, { useState, useEffect } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogFooter, 
  Button, 
  Label 
} from "./ui";
import { 
  FileSpreadsheet, 
  ExternalLink, 
  CheckCircle2, 
  Loader2, 
  CloudCheck, 
  Cloud, 
  Layers, 
  FolderSync, 
  Copy, 
  Check, 
  Sparkles,
  ArrowRight,
  ShieldCheck
} from "lucide-react";
import { SuratData, Employee, BiayaPegawaiMap } from "@/types";
import { 
  exportRincianBiayaToGoogleSheets, 
  GoogleSheetsExportResult 
} from "@/lib/google-sheets";
import { 
  getSavedAccessToken, 
  getSavedUserEmail, 
  connectGoogleDrive, 
  getCurrentSyncState,
  subscribeGoogleDriveState
} from "@/lib/google-drive";
import { toast } from "sonner";

interface GoogleSheetsExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  suratData: SuratData;
  selectedEmployees: Employee[];
  biayaMap: BiayaPegawaiMap;
  onExportSuccess?: (result: GoogleSheetsExportResult) => void;
}

export function GoogleSheetsExportModal({
  isOpen,
  onClose,
  suratData,
  selectedEmployees,
  biayaMap,
  onExportSuccess
}: GoogleSheetsExportModalProps) {
  const [includeRekap, setIncludeRekap] = useState(true);
  const [includeIndividualRincian, setIncludeIndividualRincian] = useState(true);
  const [includeKwitansi, setIncludeKwitansi] = useState(true);
  const [saveToFolder, setSaveToFolder] = useState(true);
  
  const [isExporting, setIsExporting] = useState(false);
  const [exportResult, setExportResult] = useState<GoogleSheetsExportResult | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  const [isConnected, setIsConnected] = useState(!!getSavedAccessToken());
  const [userEmail, setUserEmail] = useState<string | null>(getSavedUserEmail());

  useEffect(() => {
    const unsub = subscribeGoogleDriveState((state) => {
      setIsConnected(state.isConnected);
      setUserEmail(state.userEmail || null);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (isOpen) {
      setIsConnected(!!getSavedAccessToken());
      setUserEmail(getSavedUserEmail());
      setExportResult(null);
      setIsCopied(false);
    }
  }, [isOpen]);

  const handleExport = async () => {
    if (selectedEmployees.length === 0) {
      toast.error("Daftar Pegawai Kosong", {
        description: "Pilih minimal 1 pegawai sebelum mengekspor."
      });
      return;
    }

    setIsExporting(true);
    const toastId = toast.loading("Menghubungkan ke Google Sheets API & menyusun tabel...");

    try {
      const result = await exportRincianBiayaToGoogleSheets(
        suratData,
        selectedEmployees,
        biayaMap,
        {
          includeRekap,
          includeIndividualRincian,
          includeKwitansi,
          targetFolder: saveToFolder
        }
      );

      setExportResult(result);
      toast.success("Berhasil Mengekspor ke Google Sheets!", {
        id: toastId,
        description: `Spreadsheet "${result.title}" siap digunakan untuk laporan dinas.`
      });

      if (onExportSuccess) {
        onExportSuccess(result);
      }
    } catch (err: any) {
      console.error("Google Sheets export error:", err);
      toast.error("Gagal Ekspor ke Google Sheets", {
        id: toastId,
        description: err.message || "Pastikan izin akun Google telah disetujui."
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyLink = () => {
    if (!exportResult?.spreadsheetUrl) return;
    navigator.clipboard.writeText(exportResult.spreadsheetUrl);
    setIsCopied(true);
    toast.success("Tautan Disalin ke Clipboard");
    setTimeout(() => setIsCopied(false), 2500);
  };

  const handleOpenSpreadsheet = () => {
    if (exportResult?.spreadsheetUrl) {
      window.open(exportResult.spreadsheetUrl, "_blank");
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-xl p-0 overflow-hidden border-slate-200 dark:border-slate-800 shadow-2xl bg-white dark:bg-slate-900">
        <DialogHeader className="px-6 pt-5 pb-4 bg-emerald-50/70 dark:bg-emerald-950/40 border-b border-emerald-100 dark:border-emerald-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                Ekspor Rincian Biaya ke Google Sheets
              </DialogTitle>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sinkronkan pembukuan & laporan SPPD secara langsung ke spreadsheet cloud dinas
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="p-6 space-y-5 max-h-[72vh] overflow-y-auto">
          {/* Account status badge */}
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
            <div className="flex items-center gap-2.5">
              <div className={`p-1.5 rounded-lg ${isConnected ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-400' : 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-400'}`}>
                {isConnected ? <CloudCheck className="w-4 h-4" /> : <Cloud className="w-4 h-4" />}
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {isConnected ? "Akun Google Terhubung" : "Belum Terhubung ke Google"}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isConnected ? (userEmail || "Otentikasi OAuth Aktif") : "Perlu otorisasi saat ekspor pertama kali"}
                </div>
              </div>
            </div>

            {!isConnected && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    await connectGoogleDrive();
                    toast.success("Akun Google Berhasil Terhubung!");
                  } catch (e: any) {
                    toast.error(e.message || "Gagal otorisasi Google");
                  }
                }}
                className="text-xs h-8 bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50"
              >
                Hubungkan
              </Button>
            )}
          </div>

          {exportResult ? (
            /* Success View */
            <div className="space-y-4 pt-1">
              <div className="p-4 bg-emerald-50/90 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl space-y-3">
                <div className="flex items-start gap-3">
                  <div className="p-1.5 rounded-full bg-emerald-600 text-white mt-0.5">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
                      Spreadsheet Berhasil Dibuat
                    </h4>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 font-medium truncate mt-0.5">
                      {exportResult.title}
                    </p>
                    <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-1">
                      Berisi {exportResult.sheetCount} lembar kerja (Tab Rekapitulasi, Rincian Pegawai, & Lembar Kwitansi) lengkap dengan rumus kalkulasi otomatis.
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-2">
                  <Button
                    type="button"
                    onClick={handleOpenSpreadsheet}
                    className="flex-1 text-xs h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5 shadow-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka di Google Sheets</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCopyLink}
                    className="text-xs h-9 gap-1.5 bg-white dark:bg-slate-800 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{isCopied ? "Tersalin" : "Salin Tautan"}</span>
                  </Button>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 px-1">
                <FolderSync className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Dokumen otomatis tersimpan dalam folder <strong>"SPPD Satria - Dokumen Perjalanan Dinas"</strong> di Google Drive Anda.</span>
              </div>
            </div>
          ) : (
            /* Configure View */
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Lembar Kerja (Sheet Tabs) yang Dibuat</span>
                </Label>

                <div className="space-y-2 text-xs">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50/80 dark:hover:bg-slate-800/60 cursor-pointer transition-colors">
                    <input 
                      type="checkbox" 
                      checked={includeRekap} 
                      onChange={(e) => setIncludeRekap(e.target.checked)} 
                      className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        Tab 1: Rekapitulasi Kolektif SPPD
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Tabel ringkasan seluruh personil: Uang Harian, Tiket/Transport, Hotel, Representasi, rumus penjumlahan otomatis (<code className="text-emerald-600 dark:text-emerald-400">=SUM</code>), dan kolom tanda tangan PA / Bendahara.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50/80 dark:hover:bg-slate-800/60 cursor-pointer transition-colors">
                    <input 
                      type="checkbox" 
                      checked={includeIndividualRincian} 
                      onChange={(e) => setIncludeIndividualRincian(e.target.checked)} 
                      className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        Tab 2..{selectedEmployees.length + 1}: Rincian Riil per Pegawai ({selectedEmployees.length} Lembar)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Rincian terpisah untuk setiap pelaksana tugas dengan daftar rincian item, volume/hari, tarif satuan, format Rupiah (<code className="text-emerald-600 dark:text-emerald-400">Rp #,##0</code>), serta kolom tanda tangan penerima uang.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50/80 dark:hover:bg-slate-800/60 cursor-pointer transition-colors">
                    <input 
                      type="checkbox" 
                      checked={includeKwitansi} 
                      onChange={(e) => setIncludeKwitansi(e.target.checked)} 
                      className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        Tab Terakhir: Kwitansi Pembayaran Resmi
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Lembar kuitansi penerimaan dana resmi dinas lengkap dengan kalimat terbilang dan pengesahan PPK/Bendahara.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FolderSync className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Simpan langsung ke Folder "SPPD Satria"
                  </span>
                </div>
                <input 
                  type="checkbox" 
                  checked={saveToFolder} 
                  onChange={(e) => setSaveToFolder(e.target.checked)} 
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="px-6 py-3.5 bg-slate-50/80 dark:bg-slate-800/60 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between sm:justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="text-xs h-9 text-slate-700 dark:text-slate-300"
          >
            {exportResult ? "Tutup" : "Batal"}
          </Button>

          {!exportResult && (
            <Button
              type="button"
              onClick={handleExport}
              disabled={isExporting || selectedEmployees.length === 0}
              className="text-xs h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5 shadow-xs"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memproses ke Sheets...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Ekspor ke Google Sheets</span>
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
