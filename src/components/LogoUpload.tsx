import React from "react";
import { ImageIcon } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent, Tooltip } from "./ui";
import { fileToBase64 } from "@/lib/excel-generator";

interface LogoUploadProps {
  logoUrl: string;
  setLogoUrl: (url: string) => void;
}

export function LogoUpload({ logoUrl, setLogoUrl }: LogoUploadProps) {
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
              <span className="text-xs font-bold text-center">✅ Logo Kominfo Tertanam</span>
              <span className="text-[10px] text-center mt-1 text-green-600 font-medium">
                Otomatis dilampirkan pada Excel. Klik untuk ganti (opsional).
              </span>
            </label>
          </div>
        </Tooltip>
      </CardContent>
    </Card>
  );
}
