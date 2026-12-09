import React from "react";
import { LaporanKunjungan, SuratData } from "@/types";
import { Card, CardHeader, CardTitle, CardContent, Label, Input, Button, Tooltip } from "./ui";
import {
  FileCheck2,
  Sparkles,
  Loader2,
  Copy,
  Eraser,
  ExternalLink,
  Info,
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
      toast.success("Semua tag laporan disalin", {
        description: "Tempel ke template Word pada bagian Hasil Kunjungan s/d Saran-Saran.",
      });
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
    rows: number;
  }> = [
    {
      key: "hasilKunjungan",
      label: "Hasil Kunjungan",
      tag: "{hasil_kunjungan}",
      placeholder:
        "Paragraf ringkasan pelaksanaan kegiatan, substansi pembahasan/kebijakan yang diperoleh, dan manfaatnya bagi Diskominfo Kab. Jember...",
      rows: 4,
    },
    {
      key: "permasalahan",
      label: "Permasalahan",
      tag: "{permasalahan}",
      placeholder:
        "Paragraf uraian kendala teknis, administratif, regulasi, atau koordinasi yang ditemukan...",
      rows: 3,
    },
    {
      key: "penyelesaian",
      label: "Penyelesaian",
      tag: "{penyelesaian}",
      placeholder:
        "Paragraf langkah penyelesaian, penyesuaian teknis, dan tindak lanjut koordinasi yang ditempuh...",
      rows: 3,
    },
    {
      key: "saran",
      label: "Saran-Saran",
      tag: "{saran}",
      placeholder:
        "Paragraf rekomendasi strategis dan operasional bagi pimpinan maupun unit kerja terkait...",
      rows: 3,
    },
  ];

  return (
    <Card className="shadow-2xs border-slate-200/80 dark:border-slate-800">
      <CardHeader className="py-3 px-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
              <FileCheck2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Laporan Hasil Kunjungan Kerja</span>
            </CardTitle>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Otomatis susun paragraf resmi berbasis pencarian acuan untuk isi dokumen Word.
            </p>
          </div>

          {!readOnly && (
            <div className="flex items-center gap-1.5 shrink-0">
              {hasAnyContent && (
                <Tooltip content="Kosongkan isi laporan kunjungan">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClearLaporan}
                    disabled={isGeneratingLaporan}
                    className="h-8 px-2 text-xs text-slate-500 hover:text-red-600"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                  </Button>
                </Tooltip>
              )}
              <Button
                type="button"
                size="sm"
                onClick={onGenerateLaporan}
                disabled={isGeneratingLaporan}
                className="h-8 text-xs gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white dark:bg-indigo-600 dark:hover:bg-indigo-700"
              >
                {isGeneratingLaporan ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isGeneratingLaporan ? "Mencari & Menyusun..." : "Buat Otomatis (AI + Google)"}</span>
              </Button>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-4 space-y-3.5">
        {/* Template tag banner & auto-fill toggle */}
        <div className="rounded-lg border border-indigo-200/70 bg-indigo-50/50 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-900">
              <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>Kode Tag Template Word:</span>
            </div>
            <button
              type="button"
              onClick={handleCopyAllTags}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 bg-white border border-indigo-200 rounded px-2 py-0.5 transition-colors cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Salin Semua Kode</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
            {["{hasil_kunjungan}", "{permasalahan}", "{penyelesaian}", "{saran}"].map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => handleCopyTag(tag)}
                title={`Klik untuk menyalin ${tag}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-indigo-200/80 text-indigo-800 hover:bg-indigo-100/70 transition-colors cursor-pointer"
              >
                <span>{tag}</span>
              </button>
            ))}
          </div>
          {!readOnly && (
            <label className="flex items-center gap-2 pt-1 border-t border-indigo-200/60 text-[11px] text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoGenerateOnDownload}
                onChange={(e) => setAutoGenerateOnDownload(e.target.checked)}
                className="w-3.5 h-3.5 accent-indigo-600 rounded border-slate-300"
              />
              <span>Otomatis lengkapi laporan kunjungan dengan AI saat Unduh Word jika masih kosong</span>
            </label>
          )}
        </div>

        {/* Optional context note */}
        <div className="space-y-1">
          <Label className="text-xs text-slate-600">
            Pokok Bahasan / Catatan Tambahan (Opsional)
          </Label>
          <Input
            readOnly={readOnly}
            value={laporan.catatanTambahan || ""}
            onChange={(e) => updateField("catatanTambahan", e.target.value)}
            placeholder="Contoh: Fokus integrasi SPBE, kendala sinkronisasi API, rencana bimtek bulan depan..."
            className="h-8 text-xs"
          />
        </div>

        {/* 4 Editable Report Paragraphs */}
        <div className="space-y-3">
          {fields.map((f) => (
            <div key={f.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-slate-700">{f.label}</Label>
                <button
                  type="button"
                  onClick={() => handleCopyTag(f.tag)}
                  className="text-[10px] font-mono text-indigo-600 hover:text-indigo-800 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200/70 cursor-pointer"
                  title={`Klik untuk menyalin tag ${f.tag}`}
                >
                  {f.tag}
                </button>
              </div>
              <textarea
                readOnly={readOnly}
                rows={f.rows}
                value={laporan[f.key] || ""}
                onChange={(e) => updateField(f.key, e.target.value)}
                placeholder={f.placeholder}
                className="w-full rounded-lg border border-slate-200/90 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 shadow-[0_1px_2px_rgba(0,0,0,0.02)] placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30 focus-visible:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 resize-y"
              />
            </div>
          ))}
        </div>

        {/* Google Search Grounding Sources */}
        {Array.isArray(laporan.sources) && laporan.sources.length > 0 && (
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-600">
              Sumber Acuan Pencarian:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {laporan.sources.map((src, idx) => (
                <a
                  key={`${src.uri}-${idx}`}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 max-w-full px-2 py-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] text-slate-700 transition-colors"
                  title={src.title}
                >
                  <ExternalLink className="w-3 h-3 text-indigo-500 shrink-0" />
                  <span className="truncate max-w-[240px]">{src.title}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
