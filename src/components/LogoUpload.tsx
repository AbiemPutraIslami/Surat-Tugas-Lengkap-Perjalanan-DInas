import React from "react";
import { ImageIcon, Upload } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent, Tooltip } from "./ui";
import { fileToBase64 } from "@/lib/excel-generator";

interface LogoUploadProps {
  logoUrl: string;
  setLogoUrl: (url: string) => void;
  compact?: boolean;
}

export function LogoUpload({ logoUrl, setLogoUrl, compact = false }: LogoUploadProps) {
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      try {
        const base64 = await fileToBase64(e.target.files[0]);
        setLogoUrl(base64);
      } catch (error) {
        console.error("Gagal mengunggah logo:", error);
      }
    }
  };

  if (compact) {
    return (
      <Tooltip content="Ganti logo / kop pada Excel & PDF (opsional)">
        <div className="inline-flex">
          <input
            type="file"
            accept="image/png, image/jpeg"
            onChange={handleLogoUpload}
            id="logo-upload-compact"
            className="hidden"
          />
          <label
            htmlFor="logo-upload-compact"
            className="cursor-pointer inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="Logo"
                className="w-4 h-4 object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>Logo Kop</span>
            <Upload className="w-3 h-3 text-slate-400 shrink-0" />
          </label>
        </div>
      </Tooltip>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Kop / Logo Bukti</CardTitle>
      </CardHeader>
      <CardContent>
        <Tooltip content="Unggah gambar logo untuk ditampilkan di kwitansi Excel">
          <div className="relative group">
            <input
              type="file"
              accept="image/png, image/jpeg"
              onChange={handleLogoUpload}
              id="logo-upload"
              className="hidden"
            />
            <label
              htmlFor="logo-upload"
              className="cursor-pointer border-2 border-dashed border-green-200 bg-green-50 rounded-md p-4 flex flex-col items-center justify-center text-green-700 hover:bg-green-100 transition-all duration-200 group-hover:border-green-300"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Logo"
                  className="h-16 object-contain mb-2 drop-shadow-sm transition-transform group-hover:scale-105"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <ImageIcon className="w-8 h-8 mb-2 text-slate-300" />
              )}
              <span className="text-xs font-bold text-center">Logo Pemkab Jember Tertanam</span>
              <span className="text-[10px] text-center mt-1 text-green-600 font-medium">
                Otomatis dilampirkan pada semua dokumen. Klik untuk ganti (opsional).
              </span>
            </label>
          </div>
        </Tooltip>
      </CardContent>
    </Card>
  );
}
