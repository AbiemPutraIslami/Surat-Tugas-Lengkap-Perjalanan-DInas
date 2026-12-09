import React, { useState, useEffect, useMemo, useRef } from "react";
import { HistoryItem, SuratData, Employee, BiayaPegawaiMap } from "@/types";
import { BackupDB, ConfigDB, EmployeeDB, HistoryDB } from "@/lib/database";
import { Card, CardHeader, CardTitle, CardContent, Button, Input, Tooltip } from "./ui";
import { Search, Clock, Trash2, ArrowRightCircle, BarChart3, FileText, Activity, User, History, MapPin, Calendar, Filter, RotateCcw, X, FileSpreadsheet, Download, Loader2, Upload, ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { formatTanggal, parseLocalDate, cn } from "@/lib/utils";
import {
  exportHistoryToCSV,
  exportHistoryToExcel,
  formatMonthKeyLabel,
  getHistoryItemDateKey,
  getHistoryItemMonthKey,
  getHistoryItemTotalBiaya,
  normalizeDateKey,
} from "@/lib/history-export";
import { BarChart, Bar, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";
import { HistoryLogModal } from "./HistoryLogModal";
import { ActivityLogTable } from "./ActivityLogTable";

interface Props {
  onLoadHistory: (
    suratData: SuratData,
    selectedEmployees: Employee[],
    biayaMap: BiayaPegawaiMap,
    id?: string
  ) => void;
  role?: string;
  email?: string;
}

export function TabRiwayat({ onLoadHistory, role, email }: Props) {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<"surat" | "logs">("surat");
  const [search, setSearch] = useState("");
  const [selectedEmployeeName, setSelectedEmployeeName] = useState("");
  const [selectedDestination, setSelectedDestination] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sortOrder, setSortOrder] = useState<"waktu_desc" | "waktu_asc" | "tujuan_asc" | "tujuan_desc">("waktu_desc");
  const [selectedItemForLog, setSelectedItemForLog] = useState<HistoryItem | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const isBootstrappedAdmin = email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local';
  const isAdmin = role === "admin" || isBootstrappedAdmin;
  const isViewer = !isAdmin;

  useEffect(() => {
    const unsub = HistoryDB.subscribe((data) => {
      setHistory(data);
    });
    return () => unsub();
  }, []);

  const uniqueEmployees = useMemo(() => {
    return Array.from(
      new Set(
        history.flatMap((item) => (item.selectedEmployees || []).map((emp) => emp.nama))
      )
    ).sort();
  }, [history]);

  const uniqueDestinations = useMemo(() => {
    return Array.from(
      new Set(
        history
          .map((item) => (item.suratData?.tempatTujuan || "").trim())
          .filter(Boolean)
      )
    ).sort();
  }, [history]);

  const uniqueMonths = useMemo(() => {
    return Array.from(
      new Set<string>(
        history
          .map((item) => getHistoryItemMonthKey(item))
          .filter((m): m is string => Boolean(m))
      )
    ).sort((a, b) => b.localeCompare(a));
  }, [history]);

  const hasActiveFilters = Boolean(
    search || selectedEmployeeName || selectedDestination || selectedMonth || startDate || endDate
  );

  const handleResetFilters = () => {
    setSearch("");
    setSelectedEmployeeName("");
    setSelectedDestination("");
    setSelectedMonth("");
    setStartDate("");
    setEndDate("");
  };

  const safeTimestamp = (raw?: string): number => {
    if (!raw) return 0;
    const ms = new Date(raw).getTime();
    return Number.isFinite(ms) ? ms : 0;
  };

  const filteredHistory = history.filter((item) => {
    const searchLower = search.toLowerCase();
    const surat = item.suratData || ({} as SuratData);
    const employees = item.selectedEmployees || [];
    const searchMatches =
      !search ||
      (item.title || "").toLowerCase().includes(searchLower) ||
      (surat.noSurat || "").toLowerCase().includes(searchLower) ||
      (surat.asalSurat || "").toLowerCase().includes(searchLower) ||
      (surat.maksudPerjalanan || "").toLowerCase().includes(searchLower) ||
      (surat.tempat || "").toLowerCase().includes(searchLower) ||
      (surat.tempatTujuan || "").toLowerCase().includes(searchLower) ||
      (item.createdBy?.email || "").toLowerCase().includes(searchLower) ||
      (item.updatedBy?.email || "").toLowerCase().includes(searchLower) ||
      employees.some((emp) => 
        (emp.nama || "").toLowerCase().includes(searchLower) ||
        (emp.nip || "").toLowerCase().includes(searchLower)
      );

    const employeeMatches = selectedEmployeeName === "" ||
      employees.some((emp) => emp.nama === selectedEmployeeName);

    const destinationMatches = selectedDestination === "" ||
      (surat.tempatTujuan || "").trim().toLowerCase() === selectedDestination.toLowerCase();

    const itemMonth = getHistoryItemMonthKey(item);
    const monthMatches = selectedMonth === "" || itemMonth === selectedMonth;

    // Date range filter: checks overlap with normalized departure/letter/created date
    let dateMatches = true;
    const itemStart = getHistoryItemDateKey(item);
    const itemEnd = normalizeDateKey(surat.tglKembali) || itemStart;

    if (startDate) {
      if (!itemEnd || itemEnd < startDate) {
        dateMatches = false;
      }
    }
    if (endDate) {
      if (!itemStart || itemStart > endDate) {
        dateMatches = false;
      }
    }

    return searchMatches && employeeMatches && destinationMatches && monthMatches && dateMatches;
  }).sort((a, b) => {
    switch (sortOrder) {
      case "waktu_asc":
        return safeTimestamp(a.createdAt) - safeTimestamp(b.createdAt);
      case "tujuan_asc":
        return (a.suratData?.tempatTujuan || "").localeCompare(b.suratData?.tempatTujuan || "");
      case "tujuan_desc":
        return (b.suratData?.tempatTujuan || "").localeCompare(a.suratData?.tempatTujuan || "");
      case "waktu_desc":
      default:
        return safeTimestamp(b.createdAt) - safeTimestamp(a.createdAt);
    }
  });

  const filteredTotalBiaya = useMemo(() => {
    return filteredHistory.reduce((sum, item) => sum + getHistoryItemTotalBiaya(item), 0);
  }, [filteredHistory]);

  const buildExportMeta = () => {
    const activeParts: string[] = [];
    if (selectedDestination) activeParts.push(`Tujuan: ${selectedDestination}`);
    if (selectedEmployeeName) activeParts.push(`Pegawai: ${selectedEmployeeName}`);
    if (startDate || endDate) activeParts.push(`Tanggal: ${startDate || "..."} s/d ${endDate || "..."}`);
    if (search) activeParts.push(`Cari: "${search}"`);

    return {
      monthKey: selectedMonth || undefined,
      monthLabel: selectedMonth ? formatMonthKeyLabel(selectedMonth) : "Semua Bulan",
      filterSummary: activeParts.length > 0 ? activeParts.join(" | ") : "Semua Data",
      exportedBy: email,
    };
  };

  const handleExportCSV = () => {
    if (filteredHistory.length === 0) {
      toast.warning("Tidak ada data untuk diekspor", {
        description: "Sesuaikan filter atau simpan data perjalanan terlebih dahulu.",
      });
      return;
    }
    try {
      exportHistoryToCSV(filteredHistory, buildExportMeta());
      toast.success("Ekspor CSV Berhasil", {
        description: `${filteredHistory.length} data perjalanan berhasil diekspor ke CSV.`,
      });
    } catch (err) {
      console.error(err);
      toast.error("Gagal mengekspor CSV");
    }
  };

  const handleExportExcel = async () => {
    if (filteredHistory.length === 0) {
      toast.warning("Tidak ada data untuk diekspor", {
        description: "Sesuaikan filter atau simpan data perjalanan terlebih dahulu.",
      });
      return;
    }
    setIsExportingExcel(true);
    try {
      await exportHistoryToExcel(filteredHistory, buildExportMeta());
      toast.success("Ekspor Excel (.xlsx) Berhasil", {
        description: `Rekapitulasi ${filteredHistory.length} perjalanan & rincian per pegawai siap dibuka.`,
      });
    } catch (err) {
      console.error(err);
      toast.error("Gagal membuat file Excel");
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleBackupJSON = async () => {
    try {
      const payload = await BackupDB.exportAllData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sppd-backup-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Cadangan JSON Berhasil Diunduh", {
        description: `${payload.history?.length || 0} riwayat surat & ${payload.employees?.length || 0} pegawai tersimpan aman.`,
      });
    } catch (err) {
      console.error(err);
      toast.error("Gagal mengunduh cadangan JSON");
    }
  };

  const handleRestoreJSONFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      toast.error("Ukuran file cadangan melebihi batas 20 MB.");
      return;
    }

    setIsRestoringBackup(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawHistory = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.history)
        ? parsed.history
        : [];
      const rawEmployees = Array.isArray(parsed?.employees) ? parsed.employees : [];
      const rawConfigs = Array.isArray(parsed?.configs) ? parsed.configs : [];

      const histRes = await HistoryDB.importItems(rawHistory, email);
      let restoredEmps = 0;
      if (isAdmin && rawEmployees.length > 0) {
        const empRes = await EmployeeDB.bulkUpsert(rawEmployees);
        restoredEmps = empRes.added + empRes.updated;
      }
      for (const cfg of rawConfigs) {
        if (cfg?.id && cfg?.name && cfg?.suratData) {
          await ConfigDB.add(cfg);
        }
      }

      if (histRes.imported === 0 && restoredEmps === 0 && rawConfigs.length === 0) {
        toast.warning("Tidak ada data riwayat valid yang ditemukan di file tersebut.");
      } else {
        toast.success("Data Riwayat & Arsip Dipulihkan!", {
          description: `${histRes.imported} riwayat perjalanan berhasil dipulihkan${
            restoredEmps > 0 ? ` bersama ${restoredEmps} data pegawai` : ""
          }.`,
        });
      }
    } catch (err: any) {
      console.error(err);
      toast.error("File cadangan JSON tidak valid atau rusak.", {
        description: err?.message,
      });
    } finally {
      setIsRestoringBackup(false);
    }
  };

  const handleDelete = (id: string, title: string) => {
    toast.warning(`Hapus riwayat "${title}"?`, {
      description: "Tindakan ini tidak dapat dibatalkan dan akan dicatat di log.",
      action: {
        label: "Hapus",
        onClick: async () => {
          await HistoryDB.delete(id, email, title);
          toast.success("Riwayat berhasil dihapus");
        }
      }
    });
  };

  const handleLoad = (item: HistoryItem) => {
    onLoadHistory(item.suratData, item.selectedEmployees, item.biayaMap, item.id);
    toast.success("Data berhasil dimuat", {
      description: `Anda dapat melanjutkan pengeditan "${item.title}".`
    });
  };

  const monthlyStats = React.useMemo(() => {
    const rawStats: Record<string, { count: number, label: string }> = {};
    history.forEach(item => {
      const dateKey = getHistoryItemDateKey(item);
      if (!dateKey) return;
      const date = parseLocalDate(dateKey);
      if (!isNaN(date.getTime())) {
        const month = (date.getMonth() + 1).toString().padStart(2, '0');
        const year = date.getFullYear();
        const key = `${year}-${month}`;
        
        if (!rawStats[key]) {
          rawStats[key] = {
            count: 0,
            label: date.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
          };
        }
        rawStats[key].count += 1;
      }
    });

    return Object.keys(rawStats).sort().slice(-6).map(key => ({
      name: rawStats[key].label,
      total: rawStats[key].count
    }));
  }, [history]);

  return (
    <div className="space-y-3 flex-1 flex flex-col min-h-0 pb-2">
      {/* Compact Top Summary & 6-Month Chart */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 shrink-0">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-4 py-3 rounded-xl md:col-span-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Arsip Surat Tugas</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{history.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Riwayat & rekap biaya</div>
          </div>
          <div className="h-10 w-10 bg-blue-50 dark:bg-blue-900/30 rounded-lg flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-4 py-2.5 rounded-xl md:col-span-8 flex flex-col justify-center">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-blue-500" />
              Statistik 6 Bulan Terakhir
            </span>
          </div>
          <div className="h-[74px] w-full">
            {monthlyStats.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyStats} margin={{ top: 4, right: 8, left: -28, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#64748b' }} allowDecimals={false} />
                  <RechartsTooltip 
                    cursor={{fill: 'var(--color-slate-100, #f1f5f9)'}}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  />
                  <Bar dataKey="total" radius={[3, 3, 0, 0]} maxBarSize={32} name="Jumlah Perjalanan">
                    {monthlyStats.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={index === monthlyStats.length - 1 ? "#3b82f6" : "#cbd5e1"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full flex items-center justify-center text-xs text-slate-400">
                Belum ada data statistik bulanan
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-tab Navigation & Backup Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setActiveSubTab("surat")}
            className={cn(
              "flex items-center gap-1.5 px-1 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer",
              activeSubTab === "surat"
                ? "border-blue-600 text-blue-600 dark:text-blue-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400"
            )}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Daftar Surat Disimpan ({history.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab("logs")}
            className={cn(
              "flex items-center gap-1.5 px-1 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer",
              activeSubTab === "logs"
                ? "border-blue-600 text-blue-600 dark:text-blue-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400"
            )}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Log Aktivitas Audit</span>
          </button>
        </div>

        {activeSubTab === "surat" && isAdmin && (
          <div className="flex flex-wrap items-center gap-1.5 pb-1.5">
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreJSONFile}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBackupJSON}
              className="h-7 px-2.5 text-xs gap-1 border-slate-200 dark:border-slate-700 whitespace-nowrap"
              title="Unduh file cadangan lengkap (JSON)"
            >
              <ArchiveRestore className="w-3.5 h-3.5 text-blue-600" />
              <span>Cadangkan JSON</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRestoringBackup}
              onClick={() => restoreInputRef.current?.click()}
              className="h-7 px-2.5 text-xs gap-1 border-slate-200 dark:border-slate-700 whitespace-nowrap"
              title="Pulihkan riwayat & arsip dari file cadangan JSON"
            >
              {isRestoringBackup ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-blue-600" />
              )}
              <span>Pulihkan JSON</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              disabled={filteredHistory.length === 0}
              className="h-7 px-2.5 text-xs gap-1 border-slate-200 dark:border-slate-700 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>CSV</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleExportExcel}
              disabled={filteredHistory.length === 0 || isExportingExcel}
              className="h-7 px-2.5 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
            >
              {isExportingExcel ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>{isExportingExcel ? "Menyiapkan..." : "Rekap Excel"}</span>
            </Button>
          </div>
        )}
      </div>

      {/* View 1: Log Aktivitas Audit */}
      {activeSubTab === "logs" ? (
        <ActivityLogTable
          history={history}
          onLoadHistory={handleLoad}
          currentUserEmail={email}
        />
      ) : (
        /* View 2: Daftar Surat Disimpan */
        <>
          {/* Compact Filter & Search Bar */}
          <div className="bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 p-3 rounded-xl border shrink-0 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
              <div className="relative sm:col-span-2 lg:col-span-4">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Cari judul, no. surat, pembuat, maksud..."
                  className="pl-8 pr-7 h-8 text-xs bg-white dark:bg-slate-900 rounded-lg"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="relative sm:col-span-1 lg:col-span-3">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  className="flex h-8 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-7 pr-6 text-xs cursor-pointer"
                  value={selectedDestination}
                  onChange={(e) => setSelectedDestination(e.target.value)}
                >
                  <option value="">Semua Tujuan</option>
                  {uniqueDestinations.map((dest) => (
                    <option key={dest} value={dest}>{dest}</option>
                  ))}
                </select>
              </div>

              <div className="relative sm:col-span-1 lg:col-span-3">
                <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  className="flex h-8 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-7 pr-6 text-xs cursor-pointer"
                  value={selectedEmployeeName}
                  onChange={(e) => setSelectedEmployeeName(e.target.value)}
                >
                  <option value="">Semua Pegawai</option>
                  {uniqueEmployees.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-2">
                <select
                  className="flex h-8 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs cursor-pointer"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as any)}
                >
                  <option value="waktu_desc">Terbaru</option>
                  <option value="waktu_asc">Terlama</option>
                  <option value="tujuan_asc">Tujuan (A-Z)</option>
                  <option value="tujuan_desc">Tujuan (Z-A)</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  className="h-7 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 text-xs cursor-pointer"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                >
                  <option value="">Semua Bulan</option>
                  {uniqueMonths.map((monthKey) => (
                    <option key={monthKey} value={monthKey}>
                      {formatMonthKeyLabel(monthKey)}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <Input
                    type="date"
                    className="h-7 text-xs px-2 py-0 bg-white dark:bg-slate-900 w-32 rounded-md"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                  <span className="text-slate-400 text-[11px]">s/d</span>
                  <Input
                    type="date"
                    className="h-7 text-xs px-2 py-0 bg-white dark:bg-slate-900 w-32 rounded-md"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  <strong className="text-slate-800 dark:text-slate-200">{filteredHistory.length}</strong> surat
                  {filteredHistory.length > 0 && (
                    <>
                      {" · Total "}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        Rp {filteredTotalBiaya.toLocaleString("id-ID")}
                      </strong>
                    </>
                  )}
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center bg-white/50 border-slate-200/60 dark:bg-slate-900/50 dark:border-slate-800/60 backdrop-blur-sm border border-dashed rounded-2xl shrink-0">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-4">
                <Filter className="w-8 h-8 text-slate-400 dark:text-slate-400" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {hasActiveFilters ? "Tidak ada surat yang sesuai dengan filter" : "Belum ada riwayat data terdeteksi"}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md">
                {hasActiveFilters ? (
                  <>
                    Coba sesuaikan kata kunci pencarian, filter tujuan, atau rentang tanggal perjalanan Anda.
                  </>
                ) : (
                  "Data riwayat akan muncul di sini setelah Anda menyimpan draf surat pada saat menyusun Rincian Biaya. Jika Anda memiliki file cadangan (.json), Anda dapat memulihkannya di sini."
                )}
              </p>
              {hasActiveFilters ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="mt-4 text-xs h-8"
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                  Reset Semua Filter
                </Button>
              ) : (
                isAdmin && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isRestoringBackup}
                    onClick={() => restoreInputRef.current?.click()}
                    className="mt-4 text-xs h-8 gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                    <span>Pulihkan dari Cadangan JSON</span>
                  </Button>
                )
              )}
            </div>
          ) : (
            <div className="bg-white/50 border-slate-200/60 dark:bg-slate-900/50 dark:border-slate-800/60 backdrop-blur-sm border rounded-2xl shadow-sm overflow-hidden flex flex-col flex-1 min-h-0">
              <div className="overflow-auto flex-1 relative w-full h-full">
                 <table className="w-full text-sm text-left">
                   <thead className="text-xs text-slate-500 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                     <tr>
                       <th className="px-5 py-4 font-semibold w-1/4">Judul & Pembuat</th>
                       <th className="px-5 py-4 font-semibold w-1/4">Maksud Perjalanan</th>
                       <th className="px-5 py-4 font-semibold w-1/6">Tujuan & Durasi</th>
                       <th className="px-5 py-4 font-semibold text-center">Pegawai</th>
                       <th className="px-5 py-4 font-semibold text-right">Total Biaya</th>
                       <th className="px-5 py-4 font-semibold text-center w-36">Aksi</th>
                     </tr>
                   </thead>
                   <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                      {filteredHistory.map((item) => {
                        const selectedEmps = item.selectedEmployees || [];
                        const surat = item.suratData || ({} as SuratData);
                        const totalBiaya = getHistoryItemTotalBiaya(item);
                        const creatorEmail = item.createdBy?.email || "user@sppd.local";
                        const updaterEmail = item.updatedBy?.email;
                        const isModified = updaterEmail && item.updatedBy?.timestamp && item.updatedBy.timestamp !== item.createdAt;
                        const createdDateObj = item.createdAt ? new Date(item.createdAt) : null;
                        const createdText =
                          createdDateObj && !isNaN(createdDateObj.getTime())
                            ? createdDateObj.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })
                            : "-";

                        return (
                       <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                         <td className="px-5 py-3 align-top">
                           <div className="font-semibold text-slate-900 dark:text-slate-100 line-clamp-2" title={item.title}>{item.title || "Tanpa Judul"}</div>
                           
                           {/* User info stamps */}
                           <div className="mt-1.5 space-y-1 text-[11px]">
                             <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5" title={`Dibuat oleh ${creatorEmail}`}>
                               <User className="w-3 h-3 text-slate-400 shrink-0" />
                               <span className="truncate max-w-[170px] font-medium text-slate-700 dark:text-slate-300">{creatorEmail}</span>
                             </div>
                             
                             <div className="text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                               <Clock className="w-3 h-3 shrink-0" />
                               <span>{createdText}</span>
                             </div>

                             {isModified && (
                               <div className="text-[10px] text-blue-600 dark:text-blue-400 flex items-center gap-1">
                                 <span className="font-semibold">Revisi:</span>
                                 <span className="truncate max-w-[150px]">{updaterEmail}</span>
                               </div>
                             )}
                           </div>
                         </td>
                         <td className="px-5 py-3 align-top">
                           <div className="text-slate-700 dark:text-slate-300 line-clamp-3">{surat.maksudPerjalanan || "-"}</div>
                           {surat.noSurat && (
                             <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 font-mono">
                               No: {surat.noSurat}
                             </div>
                           )}
                         </td>
                         <td className="px-5 py-3 align-top">
                           <div className="font-medium text-slate-800 dark:text-slate-200">{surat.tempatTujuan || "Belum ditentukan"}</div>
                           <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                             {formatTanggal(surat.tglBerangkat)}<br/>
                             s/d {formatTanggal(surat.tglKembali)}
                           </div>
                         </td>
                         <td className="px-5 py-3 align-top text-center">
                           <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold border border-blue-100 dark:border-blue-800">
                             {selectedEmps.length} Orang
                           </span>
                         </td>
                         <td className="px-5 py-3 align-top text-right">
                           <span className="inline-flex items-center gap-1 px-2.5 py-1 justify-end text-green-700 dark:text-green-400 text-xs font-semibold min-w-max">
                             Rp {totalBiaya.toLocaleString("id-ID")}
                           </span>
                         </td>
                         <td className="px-5 py-3 align-top text-center">
                           <div className="flex items-center justify-center gap-1.5">
                             <Tooltip content="Lihat Log Perubahan">
                               <Button
                                 variant="outline"
                                 size="sm"
                                 className="h-8 w-8 p-0 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                 onClick={() => setSelectedItemForLog(item)}
                               >
                                 <History className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                               </Button>
                             </Tooltip>

                             <Tooltip content="Muat & Lanjutkan">
                               <Button
                                 variant="outline"
                                 size="sm"
                                 className="h-8 border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/40 px-2.5"
                                 onClick={() => handleLoad(item)}
                               >
                                 <ArrowRightCircle className="w-4 h-4" />
                               </Button>
                             </Tooltip>

                             {!isViewer && (
                               <Tooltip content="Hapus Riwayat">
                                 <Button
                                   variant="ghost"
                                   size="sm"
                                   className="h-8 w-8 p-0 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                                   onClick={() => handleDelete(item.id, item.title)}
                                 >
                                   <Trash2 className="w-4 h-4" />
                                 </Button>
                               </Tooltip>
                             )}
                           </div>
                         </td>
                       </tr>
                     )})}
                   </tbody>
                 </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Log Modal for Specific Letter */}
      <HistoryLogModal
        isOpen={!!selectedItemForLog}
        onClose={() => setSelectedItemForLog(null)}
        item={selectedItemForLog}
      />
    </div>
  );
}

