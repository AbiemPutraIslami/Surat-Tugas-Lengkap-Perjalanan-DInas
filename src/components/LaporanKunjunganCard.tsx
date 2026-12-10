import React from "react";
import { LaporanKunjungan, SuratData } from "@/types";
import { Label, Button, Tooltip } from "./ui";
import { Copy, Eraser } from "lucide-react";
import { toast } from "sonner";

interface LaporanKunjunganCardProps {
  suratData: SuratData;
  setSuratData: React.Dispatch<React.SetStateAction<SuratData>>;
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
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Isi manual paragraf laporan kunjungan (opsional untuk template Word).
        </span>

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
                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
              >
                <Eraser className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
          )}
        </div>
      </div>

      {/* 2x2 Compact Paragraph Grid - Pure Manual Input */}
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
              rows={4}
              value={laporan[f.key] || ""}
              onChange={(e) => updateField(f.key, e.target.value)}
              placeholder={f.placeholder}
              className="w-full rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30 focus-visible:border-indigo-500 resize-y"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
