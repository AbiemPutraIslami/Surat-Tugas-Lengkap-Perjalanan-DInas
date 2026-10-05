import React, { useState, useEffect } from "react";
import { Employee, SuratData } from "@/types";
import { DAFTAR_PPTK_UTAMA, PPTKOption } from "@/lib/pptk-data";
import { EmployeeDB } from "@/lib/database";
import { formatNIP } from "@/lib/utils";
import { UserCheck, ChevronDown, Check, Sparkles, Building2, User } from "lucide-react";
import { Label, Input } from "./ui";

interface PPTKSelectorProps {
  suratData: SuratData;
  setSuratData: (updater: SuratData | ((prev: SuratData) => SuratData)) => void;
  compact?: boolean;
  className?: string;
}

export function PPTKSelector({ suratData, setSuratData, compact = false, className = "" }: PPTKSelectorProps) {
  const [dbEmployees, setDbEmployees] = useState<Employee[]>([]);
  const [isCustomMode, setIsCustomMode] = useState(false);

  useEffect(() => {
    const unsub = EmployeeDB.subscribe((employees) => {
      setDbEmployees(employees);
    });
    return () => unsub();
  }, []);

  const currentPPTKNama = suratData.pptk?.nama || "";
  const currentPPTKNip = suratData.pptk?.nip || "";
  const currentPPTKPangkat = suratData.pptk?.pangkat || "";

  const handleSelectPPTK = (pptk: { nama: string; nip: string; pangkat?: string; jabatan?: string }) => {
    setSuratData((prev) => ({
      ...prev,
      pptk: {
        nama: pptk.nama,
        nip: pptk.nip,
        pangkat: pptk.pangkat || "Pembina",
        jabatan: "Pejabat Pelaksana Teknis Kegiatan",
      },
    }));
    setIsCustomMode(false);
  };

  // Find if currently selected matches one of the 6 main PPTKs
  const activeMainPPTK = DAFTAR_PPTK_UTAMA.find(
    (p) => p.nama.toLowerCase().trim() === currentPPTKNama.toLowerCase().trim()
  );

  // Other employees from database (excluding the 6 main PPTKs to avoid duplicates)
  const otherEmployees = dbEmployees.filter(
    (emp) => !DAFTAR_PPTK_UTAMA.some((p) => p.nama.toLowerCase().trim() === emp.nama.toLowerCase().trim())
  );

  if (compact) {
    return (
      <div className={`flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-2xs ${className}`}>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
            <UserCheck className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
              <span>Pejabat PPTK:</span>
              <span className="font-bold text-blue-700 dark:text-blue-300 truncate max-w-[200px]">
                {currentPPTKNama || "Belum dipilih"}
              </span>
            </div>
            {currentPPTKNip && (
              <div className="text-[10px] text-slate-500 font-mono">
                NIP. {formatNIP(currentPPTKNip)}
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 flex items-center gap-1.5 min-w-[220px]">
          <select
            value={currentPPTKNama}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "__custom__") {
                setIsCustomMode(true);
                return;
              }
              const mainMatch = DAFTAR_PPTK_UTAMA.find((p) => p.nama === val);
              if (mainMatch) {
                handleSelectPPTK(mainMatch);
                return;
              }
              const dbMatch = dbEmployees.find((p) => p.nama === val);
              if (dbMatch) {
                handleSelectPPTK(dbMatch);
              }
            }}
            className="w-full text-xs h-7.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <optgroup label="⭐ 6 Pejabat PPTK Utama">
              {DAFTAR_PPTK_UTAMA.map((pptk) => (
                <option key={pptk.nama} value={pptk.nama}>
                  {pptk.nama} ({pptk.keterangan || "PPTK"})
                </option>
              ))}
            </optgroup>
            {otherEmployees.length > 0 && (
              <optgroup label="📋 Pegawai Lainnya dari Database">
                {otherEmployees.map((emp) => (
                  <option key={emp.id} value={emp.nama}>
                    {emp.nama} - {emp.jabatan}
                  </option>
                ))}
              </optgroup>
            )}
            <option value="__custom__">✏️ Input Manual Lainnya...</option>
          </select>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-3 p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-2 border-b border-slate-200/70 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
            <UserCheck className="w-3.5 h-3.5" />
          </div>
          <div>
            <Label className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Pejabat Pelaksana Teknis Kegiatan (PPTK)
            </Label>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Pilih pejabat PPTK penandatangan Kwitansi & Rekapitulasi biaya dinas
            </p>
          </div>
        </div>
        <div className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100/80 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 self-start sm:self-auto border border-blue-200 dark:border-blue-900">
          6 Opsi PPTK Resmi
        </div>
      </div>

      {/* Quick Select Buttons for the 6 Designated PPTKs */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-amber-500" />
          Pilihan Cepat PPTK Utama:
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {DAFTAR_PPTK_UTAMA.map((pptk) => {
            const isSelected = currentPPTKNama.toLowerCase().trim() === pptk.nama.toLowerCase().trim();
            return (
              <button
                key={pptk.nama}
                type="button"
                onClick={() => handleSelectPPTK(pptk)}
                className={`text-left p-2.5 rounded-xl border transition-all relative flex flex-col justify-between ${
                  isSelected
                    ? "bg-blue-50/90 dark:bg-blue-950/60 border-blue-500 dark:border-blue-500 ring-2 ring-blue-500/20 shadow-xs"
                    : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span className={`text-xs font-bold leading-tight ${isSelected ? "text-blue-900 dark:text-blue-100" : "text-slate-800 dark:text-slate-200"}`}>
                    {pptk.nama}
                  </span>
                  {isSelected && (
                    <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>
                <div className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5">
                  <div className="font-mono">{formatNIP(pptk.nip)}</div>
                  <div className="truncate font-medium text-slate-600 dark:text-slate-300">
                    {pptk.keterangan || pptk.jabatan}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dropdown for All Employees or Manual Input */}
      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="text-[11px] text-slate-500 shrink-0 font-medium">
          Atau pilih pegawai lain:
        </div>
        <div className="flex-1">
          <select
            value={currentPPTKNama}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "__custom__") {
                setIsCustomMode(true);
                return;
              }
              const mainMatch = DAFTAR_PPTK_UTAMA.find((p) => p.nama === val);
              if (mainMatch) {
                handleSelectPPTK(mainMatch);
                return;
              }
              const dbMatch = dbEmployees.find((p) => p.nama === val);
              if (dbMatch) {
                handleSelectPPTK(dbMatch);
              }
            }}
            className="w-full text-xs h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
          >
            <option value="">-- Pilih PPTK dari Daftar Pegawai --</option>
            <optgroup label="⭐ 6 Pejabat PPTK Utama">
              {DAFTAR_PPTK_UTAMA.map((pptk) => (
                <option key={`opt-${pptk.nama}`} value={pptk.nama}>
                  {pptk.nama} ({pptk.keterangan || "PPTK"})
                </option>
              ))}
            </optgroup>
            {otherEmployees.length > 0 && (
              <optgroup label="📋 Pegawai Lainnya dari Database">
                {otherEmployees.map((emp) => (
                  <option key={`opt-emp-${emp.id}`} value={emp.nama}>
                    {emp.nama} - {emp.jabatan}
                  </option>
                ))}
              </optgroup>
            )}
            <option value="__custom__">✏️ Input Manual Nama & NIP Lainnya...</option>
          </select>
        </div>
      </div>

      {/* Manual Input Form if selected */}
      {isCustomMode && (
        <div className="p-3 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl space-y-2.5 mt-2 animate-in fade-in">
          <div className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center justify-between">
            <span>Input Data PPTK Kustom</span>
            <button
              type="button"
              onClick={() => setIsCustomMode(false)}
              className="text-[10px] text-amber-700 dark:text-amber-400 hover:underline"
            >
              Tutup Form Manual
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <Label className="text-[10px]">Nama Lengkap PPTK</Label>
              <Input
                className="h-7 text-xs bg-white dark:bg-slate-800"
                value={currentPPTKNama}
                onChange={(e) =>
                  setSuratData((prev) => ({
                    ...prev,
                    pptk: {
                      ...(prev.pptk || { nip: "", pangkat: "Pembina", jabatan: "Pejabat Pelaksana Teknis Kegiatan" }),
                      nama: e.target.value,
                    },
                  }))
                }
                placeholder="Nama PPTK..."
              />
            </div>
            <div>
              <Label className="text-[10px]">NIP PPTK</Label>
              <Input
                className="h-7 text-xs bg-white dark:bg-slate-800 font-mono"
                value={currentPPTKNip}
                onChange={(e) =>
                  setSuratData((prev) => ({
                    ...prev,
                    pptk: {
                      ...(prev.pptk || { nama: "", pangkat: "Pembina", jabatan: "Pejabat Pelaksana Teknis Kegiatan" }),
                      nip: e.target.value,
                    },
                  }))
                }
                placeholder="19800101..."
              />
            </div>
            <div>
              <Label className="text-[10px]">Pangkat PPTK</Label>
              <Input
                className="h-7 text-xs bg-white dark:bg-slate-800"
                value={currentPPTKPangkat}
                onChange={(e) =>
                  setSuratData((prev) => ({
                    ...prev,
                    pptk: {
                      ...(prev.pptk || { nama: "", nip: "", jabatan: "Pejabat Pelaksana Teknis Kegiatan" }),
                      pangkat: e.target.value,
                    },
                  }))
                }
                placeholder="Pembina / Penata Tk. I"
              />
            </div>
          </div>
        </div>
      )}

      {/* Active Selection Summary Card */}
      {currentPPTKNama && (
        <div className="p-2.5 rounded-lg bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/40 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-slate-600 dark:text-slate-300">PPTK Aktif untuk Dokumen:</span>
            <span className="font-bold text-slate-800 dark:text-slate-100">{currentPPTKNama}</span>
          </div>
          {currentPPTKNip && (
            <span className="font-mono text-slate-500 text-[11px] hidden sm:inline">
              NIP. {formatNIP(currentPPTKNip)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
