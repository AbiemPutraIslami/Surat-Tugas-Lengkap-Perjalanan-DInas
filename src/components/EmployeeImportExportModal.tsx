import React, { useState, useEffect, useMemo, useRef } from "react";
import { Employee } from "@/types";
import { EmployeeDB } from "@/lib/database";
import { formatPangkatGol, generateId } from "@/lib/utils";
import {
  DuplicateStrategy,
  ParseImportResult,
  ParsedEmployeeRow,
  exportEmployeesToCSV,
  exportEmployeesToExcel,
  exportEmployeesToJSON,
  parseEmployeeImportFile,
} from "@/lib/employee-import-export";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
} from "./ui";
import {
  Upload,
  Download,
  FileSpreadsheet,
  FileText,
  FileJson,
  X,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  RefreshCw,
  Check,
  Users,
} from "lucide-react";
import { toast } from "sonner";

interface EmployeeImportExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode: "import" | "export";
  employees: Employee[];
  filteredEmployees: Employee[];
  hasActiveFilter: boolean;
  isAdmin: boolean;
}

export function EmployeeImportExportModal({
  open,
  onOpenChange,
  initialMode,
  employees,
  filteredEmployees,
  hasActiveFilter,
  isAdmin,
}: EmployeeImportExportModalProps) {
  const [mode, setMode] = useState<"import" | "export">(
    isAdmin ? initialMode : "export"
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParseImportResult | null>(null);
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [duplicateStrategy, setDuplicateStrategy] =
    useState<DuplicateStrategy>("skip");
  const [exportScope, setExportScope] = useState<"all" | "filtered">("all");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setMode(isAdmin ? initialMode : "export");
      setExportScope(hasActiveFilter ? "filtered" : "all");
    }
  }, [open, initialMode, isAdmin, hasActiveFilter]);

  const resetImportState = () => {
    setParseResult(null);
    setParseError(null);
    setSelectedRows(new Set());
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleFileProcess = async (file: File) => {
    setIsParsing(true);
    setParseError(null);
    try {
      const result = await parseEmployeeImportFile(file, employees);
      setParseResult(result);

      const defaultSelected = new Set<number>();
      result.rows.forEach((row) => {
        if (row.status === "new" || row.status === "duplicate") {
          defaultSelected.add(row.rowIndex);
        }
      });
      setSelectedRows(defaultSelected);
    } catch (err: any) {
      setParseResult(null);
      setParseError(err?.message || "Gagal membaca file import.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileProcess(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileProcess(file);
    }
  };

  const summary = useMemo(() => {
    if (!parseResult) {
      return { newCount: 0, duplicateCount: 0, invalidCount: 0 };
    }
    let newCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;
    for (const r of parseResult.rows) {
      if (r.status === "new") newCount++;
      else if (r.status === "duplicate") duplicateCount++;
      else invalidCount++;
    }
    return { newCount, duplicateCount, invalidCount };
  }, [parseResult]);

  const actionableEmployees = useMemo(() => {
    if (!parseResult) return [] as Employee[];
    const list: Employee[] = [];
    for (const row of parseResult.rows) {
      if (row.status === "invalid") continue;
      if (!selectedRows.has(row.rowIndex)) continue;

      if (row.status === "new") {
        list.push(row.employee);
      } else if (row.status === "duplicate") {
        if (duplicateStrategy === "skip") continue;
        if (duplicateStrategy === "update" && row.matchedExisting) {
          list.push({
            ...row.employee,
            id: row.matchedExisting.id,
          });
        } else if (duplicateStrategy === "add_new") {
          list.push({
            ...row.employee,
            id: `emp-${generateId()}`,
          });
        }
      }
    }
    return list;
  }, [parseResult, selectedRows, duplicateStrategy]);

  const selectableRowIndices = useMemo(() => {
    if (!parseResult) return [] as number[];
    return parseResult.rows
      .filter((r) => r.status !== "invalid")
      .map((r) => r.rowIndex);
  }, [parseResult]);

  const allSelectableChecked =
    selectableRowIndices.length > 0 &&
    selectableRowIndices.every((idx) => selectedRows.has(idx));

  const toggleAllSelectable = () => {
    if (allSelectableChecked) {
      setSelectedRows(new Set());
    } else {
      setSelectedRows(new Set(selectableRowIndices));
    }
  };

  const toggleRow = (rowIndex: number) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) next.delete(rowIndex);
      else next.add(rowIndex);
      return next;
    });
  };

  const handleConfirmImport = async () => {
    if (actionableEmployees.length === 0) {
      toast.warning("Tidak ada baris pegawai yang siap diimport.");
      return;
    }

    setIsImporting(true);
    try {
      const res = await EmployeeDB.bulkUpsert(actionableEmployees);
      toast.success("Import Data Pegawai Berhasil", {
        description: `${res.added} pegawai baru ditambahkan, ${res.updated} pegawai diperbarui. Total database: ${res.total} pegawai.`,
      });
      resetImportState();
      onOpenChange(false);
    } catch (err: any) {
      toast.error("Gagal mengimport data pegawai", {
        description: err?.message || "Terjadi kesalahan saat menyimpan data.",
      });
    } finally {
      setIsImporting(false);
    }
  };

  const exportTargetList =
    exportScope === "filtered" && hasActiveFilter
      ? filteredEmployees
      : employees;

  const handleExport = async (format: "xlsx" | "csv" | "json") => {
    if (exportTargetList.length === 0) {
      toast.warning("Tidak ada data pegawai untuk diexport.");
      return;
    }
    try {
      if (format === "xlsx") {
        setIsExportingExcel(true);
        await exportEmployeesToExcel(exportTargetList);
      } else if (format === "csv") {
        exportEmployeesToCSV(exportTargetList);
      } else {
        exportEmployeesToJSON(exportTargetList);
      }
      toast.success(`Data Pegawai Diexport (${format.toUpperCase()})`, {
        description: `${exportTargetList.length} data pegawai berhasil diunduh.`,
      });
    } catch (err: any) {
      toast.error("Gagal mengexport data pegawai", {
        description: err?.message || "Terjadi kesalahan saat membuat file.",
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleDownloadTemplate = async (format: "xlsx" | "csv" | "json") => {
    try {
      if (format === "xlsx") {
        await exportEmployeesToExcel([], { isTemplate: true });
      } else if (format === "csv") {
        exportEmployeesToCSV([], { isTemplate: true });
      } else {
        exportEmployeesToJSON([], { isTemplate: true });
      }
      toast.success(`Template ${format.toUpperCase()} Diunduh`, {
        description: "Gunakan template ini sebagai acuan format kolom import pegawai.",
      });
    } catch {
      toast.error("Gagal mengunduh template.");
    }
  };

  const getRowStatusBadge = (row: ParsedEmployeeRow) => {
    if (row.status === "invalid") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
          <AlertCircle className="w-3 h-3" />
          Tidak Valid
        </span>
      );
    }
    if (row.status === "duplicate") {
      const actionLabel =
        duplicateStrategy === "skip"
          ? "Dilewati"
          : duplicateStrategy === "update"
          ? "Update"
          : "Tambah Baru";
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
          <AlertTriangle className="w-3 h-3" />
          Cocok ({row.matchReason?.toUpperCase()}) • {actionLabel}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
        <CheckCircle2 className="w-3 h-3" />
        Baru
      </span>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl w-full">
        <DialogHeader className="bg-slate-50/70 dark:bg-slate-900/70">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle>Import & Export Data Pegawai</DialogTitle>
                <DialogDescription>
                  Kelola transfer data pegawai secara massal menggunakan file Excel (.xlsx), CSV (.csv), atau JSON (.json).
                </DialogDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              className="h-8 w-8 p-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-full"
              onClick={() => onOpenChange(false)}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          {/* Mode Tabs */}
          <div className="flex items-center gap-2 pt-4">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setMode("import")}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all border ${
                  mode === "import"
                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                    : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                Import dari File (Excel / CSV / JSON)
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode("export")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all border ${
                mode === "export"
                  ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              Export ke File (Excel / CSV / JSON)
            </button>
          </div>
        </DialogHeader>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 min-h-0">
          {mode === "import" && isAdmin ? (
            <>
              {!parseResult ? (
                <div className="space-y-4">
                  {/* Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                    }}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`cursor-pointer border-2 border-dashed rounded-xl p-8 text-center transition-all ${
                      isDragging
                        ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30"
                        : "border-slate-300 dark:border-slate-700 hover:border-blue-400 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.csv,.json"
                      onChange={handleFileInputChange}
                      className="hidden"
                    />
                    <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-3">
                      {isParsing ? (
                        <RefreshCw className="w-6 h-6 animate-spin" />
                      ) : (
                        <Upload className="w-6 h-6" />
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                      {isParsing
                        ? "Membaca & memvalidasi file..."
                        : "Pilih atau seret file data pegawai ke sini"}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                      Mendukung format <span className="font-semibold text-slate-700 dark:text-slate-200">Excel (.xlsx)</span>,{" "}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">CSV (.csv)</span> (pemisah koma / titik koma), dan{" "}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">JSON (.json)</span>. Kolom dideteksi otomatis.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-4 h-9 text-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                    >
                      Pilih File dari Komputer
                    </Button>
                  </div>

                  {parseError && (
                    <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300 text-xs flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                      <div>
                        <div className="font-semibold">File gagal diproses</div>
                        <div className="mt-0.5">{parseError}</div>
                      </div>
                    </div>
                  )}

                  {/* Template Download Bar */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Belum punya format file? Unduh template contoh:
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Kolom utama: Nama, NIP, Pangkat, Golongan, Jabatan, Bidang.
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 px-3 text-xs gap-1.5 border-emerald-300 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                        onClick={() => handleDownloadTemplate("xlsx")}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Template Excel
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 px-3 text-xs gap-1.5 border-blue-300 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                        onClick={() => handleDownloadTemplate("csv")}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Template CSV
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 px-3 text-xs gap-1.5 border-amber-300 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                        onClick={() => handleDownloadTemplate("json")}
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        Template JSON
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* File Info & Summary Cards */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 shrink-0 uppercase text-[11px] font-bold">
                        {parseResult.format}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {parseResult.fileName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {parseResult.totalRawRows} baris terbaca • Kolom terdeteksi:{" "}
                          {parseResult.detectedColumns.length > 0
                            ? parseResult.detectedColumns.join(", ")
                            : "Urutan standar"}
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-8 px-3 text-xs shrink-0"
                      onClick={resetImportState}
                    >
                      Ganti File
                    </Button>
                  </div>

                  {/* Counters */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20">
                      <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        Pegawai Baru
                      </div>
                      <div className="text-xl font-bold text-emerald-800 dark:text-emerald-200">
                        {summary.newCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20">
                      <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        Sudah Terdaftar / Duplikat
                      </div>
                      <div className="text-xl font-bold text-amber-800 dark:text-amber-200">
                        {summary.duplicateCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-red-200/80 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/20">
                      <div className="text-[11px] font-medium text-red-700 dark:text-red-300">
                        Baris Tidak Valid
                      </div>
                      <div className="text-xl font-bold text-red-800 dark:text-red-200">
                        {summary.invalidCount}
                      </div>
                    </div>
                  </div>

                  {/* Duplicate Handling Strategy */}
                  {summary.duplicateCount > 0 && (
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-2">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Penanganan Data yang Sudah Ada ({summary.duplicateCount} baris cocok berdasarkan NIP/Nama/ID):
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[
                          {
                            id: "skip" as DuplicateStrategy,
                            title: "Lewati Duplikat",
                            desc: "Hanya import pegawai baru",
                          },
                          {
                            id: "update" as DuplicateStrategy,
                            title: "Perbarui Data Lama",
                            desc: "Timpa profil yang cocok",
                          },
                          {
                            id: "add_new" as DuplicateStrategy,
                            title: "Tambah sebagai Baru",
                            desc: "Buat entri terpisah baru",
                          },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDuplicateStrategy(opt.id)}
                            className={`text-left p-2.5 rounded-lg border transition-all ${
                              duplicateStrategy === opt.id
                                ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-blue-500/40"
                                : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                {opt.title}
                              </span>
                              {duplicateStrategy === opt.id && (
                                <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {opt.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Preview Table */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="max-h-72 overflow-auto">
                      <table className="w-full text-xs text-left min-w-[680px]">
                        <thead className="bg-slate-50 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
                          <tr>
                            <th className="px-3 py-2.5 w-10 text-center">
                              <input
                                type="checkbox"
                                checked={allSelectableChecked}
                                onChange={toggleAllSelectable}
                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                title="Pilih / Batal pilih semua baris valid"
                              />
                            </th>
                            <th className="px-3 py-2.5 font-semibold w-14">Baris</th>
                            <th className="px-3 py-2.5 font-semibold">Status</th>
                            <th className="px-3 py-2.5 font-semibold">Nama & NIP</th>
                            <th className="px-3 py-2.5 font-semibold">Pangkat / Gol</th>
                            <th className="px-3 py-2.5 font-semibold">Jabatan & Bidang</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                          {parseResult.rows.map((row) => {
                            const isInvalid = row.status === "invalid";
                            const isChecked =
                              !isInvalid && selectedRows.has(row.rowIndex);
                            return (
                              <tr
                                key={`${row.rowIndex}-${row.employee.id}`}
                                className={
                                  isInvalid
                                    ? "bg-red-50/40 dark:bg-red-950/10 text-slate-400"
                                    : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                                }
                              >
                                <td className="px-3 py-2.5 text-center align-top">
                                  <input
                                    type="checkbox"
                                    disabled={isInvalid}
                                    checked={isChecked}
                                    onChange={() => toggleRow(row.rowIndex)}
                                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                                  />
                                </td>
                                <td className="px-3 py-2.5 align-top font-mono text-slate-500">
                                  #{row.rowIndex}
                                </td>
                                <td className="px-3 py-2.5 align-top whitespace-nowrap">
                                  {getRowStatusBadge(row)}
                                  {row.errorMessage && (
                                    <div className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                                      {row.errorMessage}
                                    </div>
                                  )}
                                  {row.warnings.map((w, i) => (
                                    <div
                                      key={i}
                                      className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 max-w-[200px] whitespace-normal"
                                    >
                                      {w}
                                    </div>
                                  ))}
                                </td>
                                <td className="px-3 py-2.5 align-top">
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    {row.employee.nama || "-"}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {row.employee.nip}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 align-top text-slate-700 dark:text-slate-300">
                                  {formatPangkatGol(
                                    row.employee.pangkat,
                                    row.employee.golongan
                                  )}
                                </td>
                                <td className="px-3 py-2.5 align-top">
                                  <div className="text-slate-800 dark:text-slate-200">
                                    {row.employee.jabatan}
                                  </div>
                                  <div className="text-[11px] text-blue-600 dark:text-blue-400 mt-0.5">
                                    {row.employee.bidang}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Export Mode */
            <div className="space-y-5">
              {/* Scope selector */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Cakupan Data Export
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Akan mengexport{" "}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {exportTargetList.length} pegawai
                      </span>{" "}
                      ke file pilihan Anda.
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExportScope("all")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      exportScope === "all"
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    Semua ({employees.length})
                  </button>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={() => setExportScope("filtered")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                        exportScope === "filtered"
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      Hasil Filter ({filteredEmployees.length})
                    </button>
                  )}
                </div>
              </div>

              {/* Format Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4 hover:border-emerald-400 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mb-3">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Microsoft Excel (.xlsx)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Tabel rapi dengan format teks NIP aman (tidak berubah jadi angka E+), siap diedit dan diimport ulang.
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={isExportingExcel || exportTargetList.length === 0}
                    onClick={() => handleExport("xlsx")}
                    className="w-full h-9 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    {isExportingExcel ? "Menyiapkan..." : "Unduh Excel (.xlsx)"}
                  </Button>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4 hover:border-blue-400 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 flex items-center justify-center mb-3">
                      <FileText className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      CSV (.csv)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Format teks terpisah koma standar UTF-8 BOM, ringan dan kompatibel dengan Excel maupun Google Sheets.
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={exportTargetList.length === 0}
                    onClick={() => handleExport("csv")}
                    className="w-full h-9 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    Unduh CSV (.csv)
                  </Button>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-4 hover:border-amber-400 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center mb-3">
                      <FileJson className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      JSON (.json)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Format terstruktur lengkap beserta ID pegawai, ideal untuk backup atau migrasi antar sistem.
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={exportTargetList.length === 0}
                    onClick={() => handleExport("json")}
                    className="w-full h-9 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    Unduh JSON (.json)
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="text-xs h-9"
          >
            Tutup
          </Button>
          {mode === "import" && isAdmin && parseResult && (
            <Button
              type="button"
              disabled={isImporting || actionableEmployees.length === 0}
              onClick={handleConfirmImport}
              className="text-xs h-9 bg-blue-600 hover:bg-blue-700 text-white"
            >
              {isImporting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Mengimport...
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5 mr-1.5" />
                  Import {actionableEmployees.length} Data Pegawai
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
