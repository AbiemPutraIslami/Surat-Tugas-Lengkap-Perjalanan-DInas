import React, { useState, useEffect, useMemo, useRef } from "react";
import { HistoryItem, SuratData, Employee, BiayaPegawaiMap } from "@/types";
import { BackupDB, ConfigDB, EmployeeDB, HistoryDB, HistorySyncStatus } from "@/lib/database";
import { RealtimeSync, RealtimeStatus } from "@/lib/realtime-sync";
import { ServerAPI } from "@/lib/server-api";
import { useAuth } from "@/lib/AuthContext";
import { Card, CardHeader, CardTitle, CardContent, Button, Input, Tooltip } from "./ui";
import { Search, Clock, Trash2, ArrowRightCircle, BarChart3, FileText, Activity, User, History, MapPin, Calendar, Filter, RotateCcw, X, FileSpreadsheet, Download, Loader2, Upload, ArchiveRestore, Database, RefreshCw, CheckCircle2, AlertTriangle, CloudOff } from "lucide-react";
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
  const { user, dbInfo } = useAuth();
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [syncStatus, setSyncStatus] = useState<HistorySyncStatus>(() => HistoryDB.getSyncStatus());
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(() => RealtimeSync.getStatus());
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [isRetryingTurso, setIsRetryingTurso] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<"surat" | "logs">("surat");
  const [ownerScope, setOwnerScope] = useState<"all" | "mine">("all");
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

  const currentAccountEmail = (user?.email || user?.username || email || "").trim().toLowerCase();
  const isBootstrappedAdmin =
    currentAccountEmail === "abiemputra1@gmail.com" ||
    currentAccountEmail === "admin@sppd.local" ||
    currentAccountEmail === "superadmin@sppd.local";
  const isAdmin = role === "admin" || isBootstrappedAdmin;

  const canDeleteItem = (item: HistoryItem): boolean => {
    if (isAdmin) return true;
    if (!currentAccountEmail && !user?.uid) return false;
    const itemOwnerEmail = (item.ownerEmail || item.createdBy?.email || "").trim().toLowerCase();
    const itemOwnerUid = (item.ownerUid || "").trim();
    return (
      (Boolean(currentAccountEmail) && itemOwnerEmail === currentAccountEmail) ||
      (Boolean(user?.uid) && Boolean(itemOwnerUid) && itemOwnerUid === user?.uid)
    );
  };

  useEffect(() => {
    const unsub = HistoryDB.subscribe((data) => {
      setHistory(data);
    });
    const unsubSync = HistoryDB.subscribeSyncStatus((status) => {
      setSyncStatus(status);
    });
    const unsubRealtime = RealtimeSync.subscribeStatus((rt) => {
      setRealtimeStatus(rt);
    });
    HistoryDB.syncNow().catch(() => {});
    return () => {
      unsub();
      unsubSync();
      unsubRealtime();
    };
  }, []);

  const handleManualSync = async () => {
    setIsManualSyncing(true);
    try {
      const nextStatus = await HistoryDB.syncNow();
      if (nextStatus.status === "error") {
        toast.error("Sinkronisasi Database Gagal", {
          description: nextStatus.errorMessage || "Periksa koneksi jaringan Anda.",
        });
      } else {
        toast.success("Riwayat Tersinkron dengan Database", {
          description: `${nextStatus.backendLabel} (${nextStatus.totalRemote} arsip tersimpan).`,
        });
      }
    } finally {
      setIsManualSyncing(false);
    }
  };

  const handleRetryTurso = async () => {
    setIsRetryingTurso(true);
    try {
      const res = await ServerAPI.retryTurso();
      if (res.ok && res.dbInfo?.engine === "turso") {
        toast.success("Terhubung ke Turso Cloud SQLite!", {
          description: res.dbInfo.label,
        });
        RealtimeSync.reconnectNow();
        await HistoryDB.syncNow();
      } else {
        toast.error("Koneksi Turso Belum Berhasil", {
          description:
            res.turso?.error ||
            "Pastikan TURSO_DATABASE_URL dan TURSO_AUTH_TOKEN sudah benar di Secrets.",
        });
      }
    } catch (err: any) {
      toast.error("Gagal Menguji Koneksi Turso", {
        description: err?.message || "Periksa koneksi jaringan atau konfigurasi server.",
      });
    } finally {
      setIsRetryingTurso(false);
    }
  };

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
    ownerScope !== "all" || search || selectedEmployeeName || selectedDestination || selectedMonth || startDate || endDate
  );

  const handleResetFilters = () => {
    setOwnerScope("all");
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

    const itemOwnerEmail = (
      item.ownerEmail ||
      item.createdBy?.email ||
      item.updatedBy?.email ||
      ""
    )
      .trim()
      .toLowerCase();
    const scopeMatches =
      ownerScope === "all" ||
      (!currentAccountEmail && !user?.uid) ||
      (Boolean(currentAccountEmail) && itemOwnerEmail === currentAccountEmail) ||
      (Boolean(user?.uid) && item.ownerUid === user?.uid);

    return scopeMatches && searchMatches && employeeMatches && destinationMatches && monthMatches && dateMatches;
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
          try {
            await HistoryDB.delete(id, email || currentAccountEmail, title);
            toast.success("Riwayat berhasil dihapus dari database");
          } catch (err: any) {
            toast.error("Gagal menghapus riwayat", {
              description: err?.message || "Anda tidak memiliki izin atau koneksi database bermasalah.",
            });
          }
        },
      },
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
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 shrink-0">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 px-4 py-3.5 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] md:col-span-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Arsip Surat Tugas</div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5 tracking-tight">{history.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Riwayat &amp; rekap biaya</div>
          </div>
          <div className="h-11 w-11 bg-blue-50 dark:bg-blue-900/30 border border-blue-100 rounded-xl flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 px-4 py-3 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] md:col-span-8 flex flex-col justify-center">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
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
                    contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '12px', boxShadow: '0 4px 12px rgba(15,23,42,0.08)' }}
                  />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={32} name="Jumlah Perjalanan">
                    {monthlyStats.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={index === monthlyStats.length - 1 ? "#2563eb" : "#cbd5e1"} />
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

      {/* Database & Cross-Device Account Sync Bar */}
      {(() => {
        const effectiveDbInfo = realtimeStatus.dbInfo || dbInfo;
        const effectiveEphemeral = effectiveDbInfo?.ephemeral ?? syncStatus.ephemeral;
        const isPlaceholderLabel =
          syncStatus.backend === "local" ||
          syncStatus.backendLabel === "Memeriksa koneksi database...";
        const displayBackendLabel = !isPlaceholderLabel
          ? syncStatus.backendLabel
          : effectiveDbInfo?.label ||
            (realtimeStatus.state === "live" || realtimeStatus.state === "polling"
              ? "SQLite Database Server"
              : "Menghubungkan database...");

        return (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 px-4 py-2.5 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] shrink-0 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <div
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border",
                  syncStatus.status === "error" || realtimeStatus.state === "offline"
                    ? "bg-red-50 border-red-200 text-red-700"
                    : effectiveEphemeral
                    ? "bg-amber-50 border-amber-200 text-amber-800"
                    : realtimeStatus.state === "polling"
                    ? "bg-blue-50 border-blue-200 text-blue-700"
                    : "bg-emerald-50 border-emerald-200 text-emerald-700"
                )}
              >
                {syncStatus.status === "syncing" || isManualSyncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                ) : syncStatus.status === "error" || realtimeStatus.state === "offline" ? (
                  <CloudOff className="w-3.5 h-3.5 text-red-600" />
                ) : effectiveEphemeral ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                ) : (
                  <span
                    className={cn(
                      "w-2 h-2 rounded-full shrink-0",
                      realtimeStatus.state === "live"
                        ? "bg-emerald-500 animate-pulse"
                        : realtimeStatus.state === "polling"
                        ? "bg-blue-500"
                        : "bg-emerald-500"
                    )}
                  />
                )}
                <span>
                  {realtimeStatus.state === "live"
                    ? "Real-Time Live"
                    : realtimeStatus.state === "polling"
                    ? "Auto-Sync Aktif"
                    : realtimeStatus.state === "offline"
                    ? "Offline"
                    : "Menyambungkan..."}{" "}
                  · {displayBackendLabel}
                </span>
              </div>

              <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 hidden lg:inline">
                  Perubahan tersimpan &amp; tersinkron otomatis lintas perangkat tanpa backup JSON
                </span>
                <span className="text-slate-300 hidden lg:inline">·</span>
                <span className="text-slate-400">Akun:</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
                  {user?.username || user?.email || email || "-"}
                </span>
                {syncStatus.lastSyncedAt && (
                  <span className="text-slate-400 hidden sm:inline">
                    ·{" "}
                    {new Date(syncStatus.lastSyncedAt).toLocaleTimeString("id-ID", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
                {syncStatus.pendingCount > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                    {syncStatus.pendingCount} antre kirim otomatis
                  </span>
                )}
                {effectiveEphemeral && (
                  <span className="text-[10px] text-amber-700">
                    (Penyimpanan sementara — aktifkan Turso/Upstash untuk sinkron permanen lintas hosting)
                  </span>
                )}
                {effectiveDbInfo?.tursoConfigured &&
                  effectiveDbInfo.engine !== "turso" &&
                  effectiveDbInfo.tursoError && (
                    <span className="inline-flex items-center gap-1.5 text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">
                      <span>Turso gagal: {effectiveDbInfo.tursoError}</span>
                    </span>
                  )}
                {syncStatus.status === "error" && syncStatus.errorMessage && (
                  <span className="text-[10px] text-red-600">{syncStatus.errorMessage}</span>
                )}
              </div>
            </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
            <button
              type="button"
              onClick={() => setOwnerScope("all")}
              className={cn(
                "px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer",
                ownerScope === "all"
                  ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              Semua Arsip
            </button>
            <button
              type="button"
              onClick={() => setOwnerScope("mine")}
              className={cn(
                "px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer",
                ownerScope === "mine"
                  ? "bg-white dark:bg-slate-900 text-blue-600 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              Akun Saya
            </button>
          </div>

          {isAdmin && effectiveDbInfo?.tursoConfigured && effectiveDbInfo.engine !== "turso" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRetryTurso}
              disabled={isRetryingTurso}
              className="h-7 px-2.5 text-xs gap-1.5 border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 whitespace-nowrap"
              title="Uji ulang koneksi ke Turso Cloud SQLite"
            >
              <Database className={cn("w-3.5 h-3.5", isRetryingTurso && "animate-pulse")} />
              <span>{isRetryingTurso ? "Menghubungkan..." : "Sambung Turso"}</span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleManualSync}
            disabled={isManualSyncing || syncStatus.status === "syncing"}
            className="h-7 px-2.5 text-xs gap-1.5 border-slate-200 dark:border-slate-700 whitespace-nowrap"
            title="Tarik & kirim perubahan terbaru dengan database server"
          >
            <RefreshCw
              className={cn(
                "w-3.5 h-3.5 text-blue-600",
                (isManualSyncing || syncStatus.status === "syncing") && "animate-spin"
              )}
            />
            <span>Sinkronkan</span>
          </Button>
        </div>
      </div>
        );
      })()}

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
              className="h-7 px-2.5 text-xs gap-1 border-slate-200 text-slate-600 dark:border-slate-700 whitespace-nowrap"
              title="Opsional: Unduh salinan arsip offline dalam format JSON"
            >
              <ArchiveRestore className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden sm:inline">Arsip JSON</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRestoringBackup}
              onClick={() => restoreInputRef.current?.click()}
              className="h-7 px-2.5 text-xs gap-1 border-slate-200 text-slate-600 dark:border-slate-700 whitespace-nowrap"
              title="Opsional: Impor file arsip JSON lama ke database real-time"
            >
              {isRestoringBackup ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span className="hidden sm:inline">Impor JSON</span>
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
          <div className="bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 p-3.5 rounded-2xl border shadow-[0_1px_3px_rgba(15,23,42,0.04)] shrink-0 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="relative sm:col-span-2 lg:col-span-4">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  aria-label="Cari riwayat surat"
                  placeholder="Cari judul, no. surat, pembuat, maksud..."
                  className="pl-8 pr-8 h-9 text-xs rounded-lg"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Hapus kata kunci pencarian"
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer rounded"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="relative sm:col-span-1 lg:col-span-3">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label="Filter berdasarkan tujuan"
                  className="flex h-9 w-full rounded-lg border border-slate-300/90 dark:border-slate-800 bg-white dark:bg-slate-900 pl-8 pr-6 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/25 focus-visible:border-blue-600"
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
                  aria-label="Filter berdasarkan pegawai"
                  className="flex h-9 w-full rounded-lg border border-slate-300/90 dark:border-slate-800 bg-white dark:bg-slate-900 pl-8 pr-6 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/25 focus-visible:border-blue-600"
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
                  aria-label="Urutkan riwayat"
                  className="flex h-9 w-full rounded-lg border border-slate-300/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/25 focus-visible:border-blue-600"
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

            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filter berdasarkan bulan"
                  className="h-8 rounded-lg border border-slate-300/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/25 focus-visible:border-blue-600"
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
                    aria-label="Tanggal mulai"
                    className="h-8 text-xs px-2 py-0 w-32 rounded-lg"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                  <span className="text-slate-400 text-[11px]">s/d</span>
                  <Input
                    type="date"
                    aria-label="Tanggal akhir"
                    className="h-8 text-xs px-2 py-0 w-32 rounded-lg"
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
            <div className="flex flex-col items-center justify-center p-12 text-center bg-white border-slate-200/90 dark:bg-slate-900 dark:border-slate-800 border border-dashed rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] shrink-0">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl flex items-center justify-center mb-4 border border-slate-200/70">
                <Filter className="w-8 h-8 text-slate-400 dark:text-slate-400" />
              </div>
              <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {hasActiveFilters ? "Tidak ada surat yang sesuai dengan filter" : "Belum ada riwayat data terdeteksi"}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md">
                {hasActiveFilters ? (
                  <>
                    Coba sesuaikan kata kunci pencarian, filter tujuan, atau rentang tanggal perjalanan Anda.
                  </>
                ) : (
                  "Semua surat yang Anda simpan akan langsung tersinkronisasi secara real-time ke database server dan otomatis muncul di semua komputer saat masuk dengan akun yang sama."
                )}
              </p>
              {hasActiveFilters && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="mt-4 text-xs h-9"
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                  Reset Semua Filter
                </Button>
              )}
            </div>
          ) : (
            <div className="bg-white border-slate-200/90 dark:bg-slate-900 dark:border-slate-800 border rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col flex-1 min-h-0">
              <div className="overflow-auto flex-1 relative w-full h-full">
                 <table className="w-full text-sm text-left">
                   <thead className="text-[11px] font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase bg-slate-50/95 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                     <tr>
                       <th className="px-5 py-3.5 font-bold w-1/4">Judul &amp; Pembuat</th>
                       <th className="px-5 py-3.5 font-bold w-1/4">Maksud Perjalanan</th>
                       <th className="px-5 py-3.5 font-bold w-1/6">Tujuan &amp; Durasi</th>
                       <th className="px-5 py-3.5 font-bold text-center">Pegawai</th>
                       <th className="px-5 py-3.5 font-bold text-right">Total Biaya</th>
                       <th className="px-5 py-3.5 font-bold text-center w-36">Aksi</th>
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
                           <div className="flex items-start justify-between gap-2">
                             <div className="font-semibold text-slate-900 dark:text-slate-100 line-clamp-2" title={item.title}>{item.title || "Tanpa Judul"}</div>
                             {item.syncStatus === "pending" && (
                               <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200" title="Menunggu sinkronisasi ke database">
                                 Antrean
                               </span>
                             )}
                             {item.syncStatus === "error" && (
                               <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200" title="Gagal sinkron ke database server">
                                 Lokal
                               </span>
                             )}
                           </div>
                           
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
                         <td className="px-5 py-3.5 align-top text-center">
                           <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold tabular-nums border border-blue-200/70 dark:border-blue-800">
                             {selectedEmps.length} Orang
                           </span>
                         </td>
                         <td className="px-5 py-3.5 align-top text-right">
                           <span className="inline-flex items-center gap-1 px-2 py-1 justify-end text-emerald-700 dark:text-emerald-400 text-xs font-mono font-bold tabular-nums min-w-max">
                             Rp {totalBiaya.toLocaleString("id-ID")}
                           </span>
                         </td>
                         <td className="px-5 py-3.5 align-top text-center">
                           <div className="flex items-center justify-center gap-1.5">
                             <Tooltip content="Lihat Log Perubahan">
                               <Button
                                 variant="outline"
                                 size="sm"
                                 aria-label={`Lihat log perubahan ${item.title || "surat"}`}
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
                                 aria-label={`Muat dan lanjutkan ${item.title || "surat"}`}
                                 className="h-8 border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/40 px-2.5"
                                 onClick={() => handleLoad(item)}
                               >
                                 <ArrowRightCircle className="w-4 h-4" />
                               </Button>
                             </Tooltip>

                             {canDeleteItem(item) && (
                               <Tooltip content="Hapus Riwayat">
                                 <Button
                                   variant="ghost"
                                   size="sm"
                                   aria-label={`Hapus riwayat ${item.title || "surat"}`}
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

