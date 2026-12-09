import React, { useState, useEffect } from "react";
import { Employee, SuratData } from "@/types";
import { DAFTAR_PPTK_UTAMA } from "@/lib/pptk-data";
import { EmployeeDB } from "@/lib/database";
import { formatNIP } from "@/lib/utils";
import { UserCheck, Pencil, X } from "lucide-react";
import { Label, Input, Tooltip } from "./ui";

interface PPTKSelectorProps {
  suratData: SuratData;
  setSuratData: (updater: SuratData | ((prev: SuratData) => SuratData)) => void;
  compact?: boolean;
  className?: string;
}

function getShortName(fullName: string): string {
  const clean = fullName.replace(/,.*$/, "").trim();
  const parts = clean.split(/\s+/);
  if (parts.length <= 2) return parts.join(" ");
  return `${parts[0]} ${parts[1][0]}.`;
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

  const otherEmployees = dbEmployees.filter(
    (emp) => !DAFTAR_PPTK_UTAMA.some((p) => p.nama.toLowerCase().trim() === emp.nama.toLowerCase().trim())
  );

  const handleSelectChange = (val: string) => {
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
  };

  if (compact) {
    return (
      <div className={`flex items-center gap-2 min-w-0 ${className}`}>
        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 shrink-0">
          <UserCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span className="font-semibold whitespace-nowrap">PPTK:</span>
        </div>
        <select
          value={isCustomMode ? "__custom__" : currentPPTKNama}
          onChange={(e) => handleSelectChange(e.target.value)}
          title={currentPPTKNip ? `${currentPPTKNama} · NIP. ${formatNIP(currentPPTKNip)}` : currentPPTKNama}
          className="text-xs h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:ring-1 focus:ring-blue-500 max-w-[240px] truncate cursor-pointer"
        >
          <optgroup label="6 Pejabat PPTK Utama">
            {DAFTAR_PPTK_UTAMA.map((pptk) => (
              <option key={pptk.nama} value={pptk.nama}>
                {pptk.nama} ({pptk.keterangan || "PPTK"})
              </option>
            ))}
          </optgroup>
          {otherEmployees.length > 0 && (
            <optgroup label="Pegawai Lainnya">
              {otherEmployees.map((emp) => (
                <option key={emp.id} value={emp.nama}>
                  {emp.nama} - {emp.jabatan}
                </option>
              ))}
            </optgroup>
          )}
          <option value="__custom__">Input Manual Lainnya...</option>
        </select>
        {isCustomMode && (
          <Input
            className="h-8 text-xs w-40 bg-white dark:bg-slate-800"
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
        )}
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
            Pejabat PPTK
          </Label>
          {currentPPTKNip && (
            <span className="text-[11px] font-mono tabular-nums text-slate-400 truncate hidden sm:inline">
              · NIP. {formatNIP(currentPPTKNip)}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setIsCustomMode((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isCustomMode ? (
            <>
              <X className="w-3 h-3" />
              <span>Tutup Manual</span>
            </>
          ) : (
            <>
              <Pencil className="w-3 h-3" />
              <span>Input Manual</span>
            </>
          )}
        </button>
      </div>

      {/* 1-Click Quick-Select Chips for 6 Main PPTKs */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {DAFTAR_PPTK_UTAMA.map((pptk) => {
          const isSelected = currentPPTKNama.toLowerCase().trim() === pptk.nama.toLowerCase().trim();
          return (
            <div key={pptk.nama} className="min-w-0">
              <Tooltip content={`${pptk.nama} (${pptk.keterangan || "PPTK"}) · NIP. ${formatNIP(pptk.nip)}`} className="w-full">
                <button
                  type="button"
                  onClick={() => handleSelectPPTK(pptk)}
                  className={`w-full px-2 py-1.5 rounded-md border text-[11px] font-semibold truncate transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-blue-600 border-blue-600 text-white"
                      : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-300 hover:text-blue-700"
                  }`}
                >
                  {getShortName(pptk.nama)}
                </button>
              </Tooltip>
            </div>
          );
        })}
      </div>

      {/* Full Dropdown Selector */}
      <select
        value={isCustomMode ? "__custom__" : currentPPTKNama}
        onChange={(e) => handleSelectChange(e.target.value)}
        className="w-full text-xs h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 cursor-pointer"
      >
        <option value="">-- Pilih PPTK --</option>
        <optgroup label="6 Pejabat PPTK Utama">
          {DAFTAR_PPTK_UTAMA.map((pptk) => (
            <option key={`opt-${pptk.nama}`} value={pptk.nama}>
              {pptk.nama} ({pptk.keterangan || "PPTK"})
            </option>
          ))}
        </optgroup>
        {otherEmployees.length > 0 && (
          <optgroup label="Pegawai Lainnya dari Database">
            {otherEmployees.map((emp) => (
              <option key={`opt-emp-${emp.id}`} value={emp.nama}>
                {emp.nama} - {emp.jabatan}
              </option>
            ))}
          </optgroup>
        )}
        <option value="__custom__">Input Manual Nama & NIP Lainnya...</option>
      </select>

      {/* Manual Input Inline Strip */}
      {isCustomMode && (
        <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <Label className="text-[10px] text-slate-600">Nama PPTK</Label>
            <Input
              className="h-7 text-xs bg-white dark:bg-slate-800 mt-0.5"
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
            <Label className="text-[10px] text-slate-600">NIP PPTK</Label>
            <Input
              className="h-7 text-xs bg-white dark:bg-slate-800 font-mono mt-0.5"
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
            <Label className="text-[10px] text-slate-600">Pangkat</Label>
            <Input
              className="h-7 text-xs bg-white dark:bg-slate-800 mt-0.5"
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
              placeholder="Pembina"
            />
          </div>
        </div>
      )}
    </div>
  );
}
