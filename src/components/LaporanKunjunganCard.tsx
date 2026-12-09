import React from "react";
import { LaporanKunjungan, SuratData } from "@/types";
import { Label, Input, Button, Tooltip } from "./ui";
import {
  Sparkles,
  Loader2,
  Copy,
  Eraser,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";

interface LaporanKunjunganCardProps {
  suratData: SuratData;
  setSuratData: React.Dispatch<React.SetStateAction<SuratData>>;
  isGeneratingLaporan: boolean;
  autoGenerateOnDownload: boolean;
  setAutoGenerateOnDownload: (val: boolean) => void;
  onGenerateLaporan: () => void;
  readOnly?: boolean;
}

const EMPTY_LAPORAN: LaporanKunjungan = {
  hasilKunjungan: "",
  permasalahan: "",
  penyelesaian: "",
  saran: "",
  catatanTambahan: "",
};

export function LaporanKunjunganCard({
  suratData,
  setSuratData,
  isGeneratingLaporan,
  autoGenerateOnDownload,
  setAutoGenerateOnDownload,
  onGenerateLaporan,
  readOnly = false,
}: LaporanKunjunganCardProps) {
  const laporan = suratData.laporan || EMPTY_LAPORAN;

  const updateField = (field: keyof LaporanKunjungan, value: string) => {
    setSuratData((prev) => ({
      ...prev,
      laporan: {
        ...(prev.laporan || EMPTY_LAPORAN),
        [field]: value,
      },
    }));
  };

  const handleCopyTag = async (tag: string) => {
    try {
      await navigator.clipboard.writeText(tag);
      toast.success(`Tag ${tag} disalin`, {
        description: "Tempel langsung di template Word (.docx) Anda.",
      });
    } catch {
      toast.info(`Gunakan tag: ${tag}`);
    }
  };

  const handleCopyAllTags = async () => {
    const snippet = [
      "Hasil kunjungan\t: {hasil_kunjungan}",
      "Permasalahan\t: {permasalahan}",
      "Penyelesaian\t: {penyelesaian}",
      "Saran-Saran\t: {saran}",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(snippet);
      toast.success("Semua tag laporan disalin");
    } catch {
      toast.info("Gunakan tag {hasil_kunjungan}, {permasalahan}, {penyelesaian}, {saran}");
    }
  };

  const handleClearLaporan = () => {
    setSuratData((prev) => ({
      ...prev,
      laporan: { ...EMPTY_LAPORAN },
    }));
    toast.info("Isi laporan kunjungan dibersihkan.");
  };

  const hasAnyContent = Boolean(
    laporan.hasilKunjungan?.trim() ||
      laporan.permasalahan?.trim() ||
      laporan.penyelesaian?.trim() ||
      laporan.saran?.trim()
  );

  const fields: Array<{
    key: "hasilKunjungan" | "permasalahan" | "penyelesaian" | "saran";
    label: string;
    tag: string;
    placeholder: string;
  }> = [
    {
      key: "hasilKunjungan",
      label: "Hasil Kunjungan",
      tag: "{hasil_kunjungan}",
      placeholder: "Ringkasan pelaksanaan kegiatan & substansi hasil...",
    },
    {
      key: "permasalahan",
      label: "Permasalahan",
      tag: "{permasalahan}",
      placeholder: "Kendala teknis, regulasi, atau koordinasi...",
    },
    {
      key: "penyelesaian",
      label: "Penyelesaian",
      tag: "{penyelesaian}",
      placeholder: "Langkah penyelesaian & tindak lanjut...",
    },
    {
      key: "saran",
      label: "Saran-Saran",
      tag: "{saran}",
      placeholder: "Rekomendasi strategis bagi pimpinan/unit kerja...",
    },
  ];

  return (
    <div className="space-y-3">
      {/* Top Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={autoGenerateOnDownload}
            onChange={(e) => setAutoGenerateOnDownload(e.target.checked)}
            className="w-3.5 h-3.5 accent-indigo-600 rounded border-slate-300"
          />
          <span>Otomatis lengkapi saat Unduh Word jika kosong</span>
        </label>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCopyAllTags}
            className="h-7 px-2 text-xs text-indigo-700 hover:bg-indigo-50 gap-1 whitespace-nowrap"
          >
            <Copy className="w-3 h-3" />
            <span>Salin Tag</span>
          </Button>
          {!readOnly && hasAnyContent && (
            <Tooltip content="Kosongkan isi laporan">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleClearLaporan}
                disabled={isGeneratingLaporan}
                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
              >
                <Eraser className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
          )}
          {!readOnly && (
            <Button
              type="button"
              size="sm"
              onClick={onGenerateLaporan}
              disabled={isGeneratingLaporan}
              className="h-7 px-2.5 text-xs gap-1 bg-indigo-600 hover:bg-indigo-700 text-white whitespace-nowrap"
            >
              {isGeneratingLaporan ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              <span>{isGeneratingLaporan ? "Menyusun..." : "Buat Otomatis"}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Optional Context Input */}
      <div className="space-y-1">
        <Input
          readOnly={readOnly}
          value={laporan.catatanTambahan || ""}
          onChange={(e) => updateField("catatanTambahan", e.target.value)}
          placeholder="Pokok bahasan / catatan tambahan (opsional, misal: integrasi SPBE, bimtek...)"
          className="h-8 text-xs"
        />
      </div>

      {/* 2x2 Compact Paragraph Grid - Fits on 1 Screen without Vertical Scroll */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {fields.map((f) => (
          <div key={f.key} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{f.label}</Label>
              <button
                type="button"
                onClick={() => handleCopyTag(f.tag)}
                className="text-[10px] font-mono text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                title={`Klik untuk menyalin tag ${f.tag}`}
              >
                {f.tag}
              </button>
            </div>
            <textarea
              readOnly={readOnly}
              rows={3}
              value={laporan[f.key] || ""}
              onChange={(e) => updateField(f.key, e.target.value)}
              placeholder={f.placeholder}
              className="w-full rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30 focus-visible:border-indigo-500 resize-y"
            />
          </div>
        ))}
      </div>

      {/* Google Search Grounding Sources */}
      {Array.isArray(laporan.sources) && laporan.sources.length > 0 && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-semibold text-slate-500 mr-1">Acuan:</span>
          {laporan.sources.map((src, idx) => (
            <a
              key={`${src.uri}-${idx}`}
              href={src.uri}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 transition-colors"
              title={src.title}
            >
              <ExternalLink className="w-3 h-3 text-indigo-500 shrink-0" />
              <span className="truncate max-w-[180px]">{src.title}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
