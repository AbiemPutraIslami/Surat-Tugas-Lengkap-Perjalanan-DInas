import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, Button, Label } from "./ui";
import { 
  Printer, 
  FileText, 
  Maximize2, 
  Sliders, 
  Check, 
  Download, 
  ExternalLink,
  Layers,
  Sparkles,
  FileCheck,
  Minimize
} from "lucide-react";
import { SuratData, Employee, BiayaPegawaiMap } from "@/types";
import { PDFPrintOptions, generateSuratTugasPDF, generateBiayaPDF } from "@/lib/pdf-generator";
import { toast } from "sonner";

interface PrintCustomizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentType: "surat_tugas" | "rincian_biaya";
  suratData: SuratData;
  selectedEmployees: Employee[];
  biayaMap?: BiayaPegawaiMap;
  logoUrl: string;
  onSuccess?: (blob: Blob, filename: string) => void;
}

export function PrintCustomizationModal({
  isOpen,
  onClose,
  documentType,
  suratData,
  selectedEmployees,
  biayaMap,
  logoUrl,
  onSuccess
}: PrintCustomizationModalProps) {
  // State for layout customization options
  const [orientation, setOrientation] = useState<"portrait" | "landscape" | "auto">(
    documentType === "surat_tugas" ? "portrait" : "auto"
  );
  const [scale, setScale] = useState<"compact" | "normal" | "spacious">("compact");
  const [fitToSinglePage, setFitToSinglePage] = useState<boolean>(true);
  const [margin, setMargin] = useState<number>(38); // default slim margin ~1.3cm to guarantee 1 page fit
  const [includeKop, setIncludeKop] = useState<boolean>(true);
  const [includeTtd, setIncludeTtd] = useState<boolean>(true);
  
  // Rincian Biaya components
  const [includeRincian, setIncludeRincian] = useState<boolean>(true);
  const [includeKwitansi, setIncludeKwitansi] = useState<boolean>(true);
  const [includeRekap, setIncludeRekap] = useState<boolean>(true);

  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  const isSuratTugas = documentType === "surat_tugas";

  const getOptions = (): PDFPrintOptions => ({
    orientation,
    scale,
    fitToSinglePage,
    margin,
    includeKop,
    includeTtd,
    includeRincian,
    includeKwitansi,
    includeRekap
  });

  const handleDownload = () => {
    if (selectedEmployees.length === 0) {
      toast.error("Daftar Pegawai Kosong", {
        description: "Pilih minimal 1 pegawai sebelum mencetak dokumen."
      });
      return;
    }

    setIsProcessing(true);
    const toastId = toast.loading("Menyusun PDF sesuai tata letak yang dipilih...");

    try {
      const options = { ...getOptions(), save: true };
      let result;

      if (isSuratTugas) {
        result = generateSuratTugasPDF(suratData, selectedEmployees, logoUrl, options);
      } else {
        result = generateBiayaPDF(suratData, selectedEmployees, biayaMap || {}, logoUrl, options);
      }

      toast.success("Dokumen PDF Berhasil Dibuat", {
        id: toastId,
        description: `${result.filename} berhasil diunduh dan dipastikan pas dalam 1 halaman A4.`
      });

      if (onSuccess) {
        onSuccess(result.blob, result.filename);
      }

      onClose();
    } catch (err: any) {
      console.error("PDF generation error:", err);
      toast.error("Gagal Menyusun PDF", {
        id: toastId,
        description: err.message || "Terjadi kesalahan saat membuat dokumen PDF."
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePreviewInNewTab = () => {
    if (selectedEmployees.length === 0) {
      toast.error("Daftar Pegawai Kosong", {
        description: "Pilih minimal 1 pegawai sebelum melihat pratinjau."
      });
      return;
    }

    try {
      const options = { ...getOptions(), save: false };
      let result;

      if (isSuratTugas) {
        result = generateSuratTugasPDF(suratData, selectedEmployees, logoUrl, options);
      } else {
        result = generateBiayaPDF(suratData, selectedEmployees, biayaMap || {}, logoUrl, options);
      }

      const fileURL = URL.createObjectURL(result.blob);
      window.open(fileURL, "_blank");
      toast.info("Pratinjau PDF Dibuka", {
        description: "Dokumen dibuka di tab baru untuk pemeriksaan tata letak."
      });
    } catch (err: any) {
      toast.error("Gagal Membuka Pratinjau", {
        description: err.message || "Terjadi kesalahan saat memproses pratinjau PDF."
      });
    }
  };

  const handleDirectBrowserPrint = () => {
    onClose();
    setTimeout(() => {
      window.print();
    }, 200);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-xl p-0 overflow-hidden border-slate-200 dark:border-slate-800 shadow-xl bg-white dark:bg-slate-900">
        <DialogHeader className="px-6 pt-5 pb-4 bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Pengaturan Cetak & Tata Letak A4
              </DialogTitle>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sesuaikan orientasi, perataan margin, dan skala agar dokumen pas dalam 1 halaman A4
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="p-6 space-y-5 max-h-[72vh] overflow-y-auto">
          {/* Fit to single page highlight */}
          <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl flex items-start gap-3">
            <div className="p-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-400 mt-0.5">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                  Mode Otomatis Pas 1 Halaman A4
                </span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={fitToSinglePage} 
                    onChange={(e) => {
                      setFitToSinglePage(e.target.checked);
                      if (e.target.checked) {
                        setScale("compact");
                        setMargin(38);
                      }
                    }}
                    className="sr-only peer" 
                  />
                  <div className="w-9 h-5 bg-slate-200 peer-focus:outline-hidden rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-600"></div>
                </label>
              </div>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400/90 mt-1 leading-relaxed">
                Mengoptimalkan ukuran font, padding tabel, dan jarak tanda tangan agar dokumen tidak terpotong atau berpindah ke lembar kedua.
              </p>
            </div>
          </div>

          {/* Section 1: Orientasi Kertas */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Maximize2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Orientasi Kertas (A4)</span>
            </Label>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setOrientation("portrait")}
                className={`flex flex-col items-center justify-center p-3 rounded-lg border text-xs font-medium transition-all ${
                  orientation === "portrait"
                    ? "bg-blue-50/80 dark:bg-blue-950/60 border-blue-500 text-blue-700 dark:text-blue-300 shadow-2xs"
                    : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <div className="w-6 h-8 border-2 border-current rounded-xs mb-1.5 flex items-center justify-center">
                  <div className="w-3 h-0.5 bg-current rounded-full" />
                </div>
                <span>Potret (Tegak)</span>
                <span className="text-[10px] text-slate-400 mt-0.5">Standar Surat</span>
              </button>

              <button
                type="button"
                onClick={() => setOrientation("landscape")}
                className={`flex flex-col items-center justify-center p-3 rounded-lg border text-xs font-medium transition-all ${
                  orientation === "landscape"
                    ? "bg-blue-50/80 dark:bg-blue-950/60 border-blue-500 text-blue-700 dark:text-blue-300 shadow-2xs"
                    : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <div className="w-8 h-6 border-2 border-current rounded-xs mb-1.5 flex items-center justify-center">
                  <div className="w-4 h-0.5 bg-current rounded-full" />
                </div>
                <span>Lanskap (Mendatar)</span>
                <span className="text-[10px] text-slate-400 mt-0.5">Format Lebar</span>
              </button>

              <button
                type="button"
                onClick={() => setOrientation("auto")}
                className={`flex flex-col items-center justify-center p-3 rounded-lg border text-xs font-medium transition-all ${
                  orientation === "auto"
                    ? "bg-blue-50/80 dark:bg-blue-950/60 border-blue-500 text-blue-700 dark:text-blue-300 shadow-2xs"
                    : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <div className="w-7 h-7 border-2 border-dashed border-current rounded-xs mb-1.5 flex items-center justify-center">
                  <span className="text-[9px] font-bold">AUTO</span>
                </div>
                <span>Otomatis</span>
                <span className="text-[10px] text-slate-400 mt-0.5">Sesuai Format</span>
              </button>
            </div>
          </div>

          {/* Section 2: Skala & Margin */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Skala & Kepadatan</span>
              </Label>
              <select
                value={scale}
                onChange={(e) => setScale(e.target.value as any)}
                className="w-full text-xs h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              >
                <option value="compact">Ringkas / Pas 1 Halaman (0.92x)</option>
                <option value="normal">Standar Normal (1.0x)</option>
                <option value="spacious">Renggang / Longgar (1.05x)</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Minimize className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Batas Tepi (Margin)</span>
              </Label>
              <select
                value={margin}
                onChange={(e) => setMargin(Number(e.target.value))}
                className="w-full text-xs h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              >
                <option value={32}>Sempit / Ramping (~1.1 cm)</option>
                <option value={38}>Ideal Pas Halaman (~1.3 cm)</option>
                <option value={50}>Standar (~1.75 cm)</option>
                <option value={60}>Lebar (~2.1 cm)</option>
              </select>
            </div>
          </div>

          {/* Section 3: Komponen Dokumen yang Dicetak */}
          <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Elemen yang Dicantumkan</span>
            </Label>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center gap-2 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={includeKop} 
                  onChange={(e) => setIncludeKop(e.target.checked)} 
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <span className="text-slate-700 dark:text-slate-300">Kop Surat & Logo Resmi</span>
              </label>

              <label className="flex items-center gap-2 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={includeTtd} 
                  onChange={(e) => setIncludeTtd(e.target.checked)} 
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <span className="text-slate-700 dark:text-slate-300">Kolom Tanda Tangan & NIP</span>
              </label>

              {!isSuratTugas && (
                <>
                  <label className="flex items-center gap-2 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={includeRincian} 
                      onChange={(e) => setIncludeRincian(e.target.checked)} 
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700 dark:text-slate-300">Lembar Rincian Biaya</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={includeKwitansi} 
                      onChange={(e) => setIncludeKwitansi(e.target.checked)} 
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700 dark:text-slate-300">Lembar Kwitansi Pembayaran</span>
                  </label>

                  <label className="col-span-2 flex items-center gap-2 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={includeRekap} 
                      onChange={(e) => setIncludeRekap(e.target.checked)} 
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700 dark:text-slate-300">Lembar Rekapitulasi SPPD Semua Pegawai</span>
                  </label>
                </>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="px-6 py-3.5 bg-slate-50/80 dark:bg-slate-800/60 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between sm:justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handlePreviewInNewTab}
            className="text-xs h-9 gap-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
            <span>Pratinjau PDF</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleDirectBrowserPrint}
              className="text-xs h-9 gap-1.5 text-slate-700 dark:text-slate-300"
              title="Cetak melalui dialog printer browser bawaan"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span>Cetak Browser</span>
            </Button>

            <Button
              type="button"
              onClick={handleDownload}
              disabled={isProcessing}
              className="text-xs h-9 bg-blue-600 hover:bg-blue-700 text-white font-semibold gap-1.5 shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isProcessing ? "Menyusun..." : "Unduh PDF A4"}</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
