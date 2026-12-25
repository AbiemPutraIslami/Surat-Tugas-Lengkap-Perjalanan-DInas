import React, { useState, useEffect, useMemo } from "react";
import { ActivityLog, HistoryItem } from "@/types";
import { ActivityLogDB } from "@/lib/database";
import { Search, User, Clock, ArrowRightCircle, PlusCircle, Edit3, Trash2, Shield, Calendar, Filter, FileText, CheckCircle2 } from "lucide-react";
import { Input, Button, Tooltip } from "./ui";

interface Props {
  history: HistoryItem[];
  onLoadHistory: (item: HistoryItem) => void;
  currentUserEmail?: string;
}

export function ActivityLogTable({ history, onLoadHistory, currentUserEmail }: Props) {
  const [dbLogs, setDbLogs] = useState<ActivityLog[]>([]);
  const [selectedUser, setSelectedUser] = useState<string>("all");
  const [selectedAction, setSelectedAction] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  useEffect(() => {
    const unsub = ActivityLogDB.subscribe((logs) => {
      setDbLogs(logs);
    });
    return () => unsub();
  }, []);

  // Merge standalone dbLogs with logs embedded in history items to prevent missing logs
  const allLogs: ActivityLog[] = useMemo(() => {
    const logMap = new Map<string, ActivityLog>();

    // 1. Add embedded logs from history items
    history.forEach(item => {
      if (item.activityLogs && item.activityLogs.length > 0) {
        item.activityLogs.forEach(l => {
          logMap.set(l.id, l);
        });
      } else {
        const selectedEmps = item.selectedEmployees || [];
        const totalBiaya = selectedEmps.length > 0
          ? selectedEmps.reduce((sum, emp) => sum + ((item.biayaMap?.[emp.id] || []).reduce((s, i) => s + (i.jumlah || 0), 0)), 0)
          : Object.values(item.biayaMap || {}).flat().reduce((s, i) => s + (i.jumlah || 0), 0);

        // Synthesize create log if no explicit activityLogs
        const createId = `synth-create-${item.id}`;
        logMap.set(createId, {
          id: createId,
          timestamp: item.createdBy?.timestamp || item.createdAt,
          action: "create",
          userEmail: item.createdBy?.email || "user@sppd.local",
          userName: item.createdBy?.name,
          suratId: item.id,
          noSurat: item.suratData.noSurat || "",
          title: item.title,
          description: `Surat dibuat dan dicatat ke riwayat`,
          details: {
            totalBiaya,
            employeeCount: item.selectedEmployees?.length || 0,
            tujuan: item.suratData.tempatTujuan || "",
            tglBerangkat: item.suratData.tglBerangkat || ""
          }
        });

        if (item.updatedBy && item.updatedBy.timestamp !== item.createdAt) {
          const updateId = `synth-update-${item.id}`;
          logMap.set(updateId, {
            id: updateId,
            timestamp: item.updatedBy.timestamp,
            action: "update",
            userEmail: item.updatedBy.email,
            userName: item.updatedBy.name,
            suratId: item.id,
            noSurat: item.suratData.noSurat || "",
            title: item.title,
            description: `Surat diubah dan diperbarui oleh ${item.updatedBy.email}`,
            details: {
              totalBiaya,
              employeeCount: item.selectedEmployees?.length || 0,
              tujuan: item.suratData.tempatTujuan || "",
              tglBerangkat: item.suratData.tglBerangkat || ""
            }
          });
        }
      }
    });

    // 2. Add dbLogs
    dbLogs.forEach(l => {
      logMap.set(l.id, l);
    });

    return Array.from(logMap.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [dbLogs, history]);

  // Unique list of users for dropdown filter
  const uniqueUsers = useMemo(() => {
    const users = new Set<string>();
    allLogs.forEach(l => {
      if (l.userEmail) users.add(l.userEmail);
    });
    return Array.from(users).sort();
  }, [allLogs]);

  // Filtered log list
  const filteredLogs = useMemo(() => {
    return allLogs.filter(log => {
      const matchUser = selectedUser === "all" || log.userEmail === selectedUser;
      const matchAction = selectedAction === "all" || log.action === selectedAction;
      
      const query = searchQuery.toLowerCase().trim();
      const matchQuery = !query || 
        log.title.toLowerCase().includes(query) ||
        (log.userEmail || "").toLowerCase().includes(query) ||
        (log.noSurat || "").toLowerCase().includes(query) ||
        (log.description || "").toLowerCase().includes(query) ||
        (log.details?.tujuan || "").toLowerCase().includes(query);

      return matchUser && matchAction && matchQuery;
    });
  }, [allLogs, selectedUser, selectedAction, searchQuery]);

  // Metric stats
  const stats = useMemo(() => {
    let creates = 0;
    let updates = 0;
    let deletes = 0;
    allLogs.forEach(l => {
      if (l.action === "create") creates++;
      else if (l.action === "update") updates++;
      else if (l.action === "delete") deletes++;
    });
    return {
      total: allLogs.length,
      creates,
      updates,
      deletes,
      userCount: uniqueUsers.length
    };
  }, [allLogs, uniqueUsers]);

  return (
    <div className="space-y-4 flex-1 flex flex-col min-h-0">
      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Aktivitas</p>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">{stats.total}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-emerald-50/70 dark:bg-emerald-950/20 p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/40 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Surat Dibuat</p>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-800 dark:text-emerald-300 mt-0.5">{stats.creates}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <PlusCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-blue-50/70 dark:bg-blue-950/20 p-4 rounded-2xl border border-blue-200/80 dark:border-blue-900/40 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">Perubahan / Revisi</p>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-blue-800 dark:text-blue-300 mt-0.5">{stats.updates}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-400 flex items-center justify-center">
            <Edit3 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-purple-50/70 dark:bg-purple-950/20 p-4 rounded-2xl border border-purple-200/80 dark:border-purple-900/40 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider">Pengguna Aktif</p>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-purple-800 dark:text-purple-300 mt-0.5">{stats.userCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-400 flex items-center justify-center">
            <User className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.04)] shrink-0">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          {/* Action Filter */}
          <select
            aria-label="Filter berdasarkan jenis aksi"
            className="h-9 px-3 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300/90 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 cursor-pointer"
            value={selectedAction}
            onChange={(e) => setSelectedAction(e.target.value)}
          >
            <option value="all">Semua Jenis Aksi</option>
            <option value="create">Dibuat Baru (Create)</option>
            <option value="update">Diubah / Diedit (Update)</option>
            <option value="delete">Dihapus (Delete)</option>
          </select>

          {/* User Filter */}
          <select
            aria-label="Filter berdasarkan pengguna"
            className="h-9 px-3 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300/90 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 max-w-[200px] cursor-pointer"
            value={selectedUser}
            onChange={(e) => setSelectedUser(e.target.value)}
          >
            <option value="all">Semua Pengguna</option>
            {uniqueUsers.map(user => (
              <option key={user} value={user}>
                {user} {currentUserEmail === user ? "(Anda)" : ""}
              </option>
            ))}
          </select>

          {/* Search input */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              aria-label="Cari catatan aktivitas"
              placeholder="Cari kata kunci, email, no. surat..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>
        </div>

        {(selectedUser !== "all" || selectedAction !== "all" || searchQuery) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-9 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            onClick={() => {
              setSelectedUser("all");
              setSelectedAction("all");
              setSearchQuery("");
            }}
          >
            Reset Filter
          </Button>
        )}
      </div>

      {/* Logs Table / List */}
      {filteredLogs.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-center bg-white dark:bg-slate-900 border border-dashed border-slate-200/90 dark:border-slate-800 rounded-2xl flex-1">
          <div className="w-12 h-12 bg-slate-100 dark:bg-slate-800 rounded-2xl flex items-center justify-center mb-3">
            <Clock className="w-6 h-6 text-slate-400" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">Tidak ada catatan aktivitas yang cocok</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
            Setiap kali surat dibuat, diubah, atau disimpan, aktivitas akan otomatis tercatat di sini.
          </p>
        </div>
      ) : (
        <div className="bg-white/60 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden flex flex-col flex-1 min-h-0">
          <div className="overflow-auto flex-1 relative w-full">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] text-slate-500 dark:text-slate-400 uppercase bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                <tr>
                  <th className="px-4 py-3 font-bold w-48">Waktu & Tanggal</th>
                  <th className="px-4 py-3 font-bold w-36">Aksi</th>
                  <th className="px-4 py-3 font-bold w-52">Pengguna (User)</th>
                  <th className="px-4 py-3 font-bold">Surat & Keterangan</th>
                  <th className="px-4 py-3 font-bold text-center w-28">Aksi Cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {filteredLogs.map((log) => {
                  const isCreate = log.action === "create";
                  const isUpdate = log.action === "update";
                  const isDelete = log.action === "delete";
                  const matchingHistory = history.find(h => h.id === log.suratId);

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                      {/* Timestamp */}
                      <td className="px-4 py-3 align-middle font-mono text-slate-600 dark:text-slate-300">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {new Date(log.timestamp).toLocaleDateString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric"
                          })}
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          {new Date(log.timestamp).toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit"
                          })}
                        </div>
                      </td>

                      {/* Action Badge */}
                      <td className="px-4 py-3 align-middle">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                          isCreate ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" :
                          isUpdate ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800" :
                          isDelete ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-800" :
                          "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                        }`}>
                          {isCreate && <PlusCircle className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                          {isUpdate && <Edit3 className="w-3 h-3 text-blue-600 dark:text-blue-400" />}
                          {isDelete && <Trash2 className="w-3 h-3 text-red-600 dark:text-red-400" />}
                          {isCreate ? "Dibuat" : isUpdate ? "Diubah" : isDelete ? "Dihapus" : "Aktivitas"}
                        </span>
                      </td>

                      {/* User */}
                      <td className="px-4 py-3 align-middle">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center font-bold text-[10px] shrink-0">
                            {(log.userEmail || "U")[0].toUpperCase()}
                          </div>
                          <div className="truncate">
                            <span className="font-semibold text-slate-800 dark:text-slate-200 block truncate" title={log.userEmail}>
                              {log.userEmail}
                            </span>
                            {currentUserEmail === log.userEmail && (
                              <span className="text-[9px] text-blue-600 dark:text-blue-400 font-medium">(Akun Anda)</span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Details */}
                      <td className="px-4 py-3 align-middle">
                        <div className="font-medium text-slate-800 dark:text-slate-200 line-clamp-1" title={log.title}>
                          {log.title || "Surat Perjalanan Dinas"}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                          {log.description}
                        </div>
                        {log.details && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                            {log.details.totalBiaya !== undefined && (
                              <span>Anggaran: <strong className="text-emerald-600 dark:text-emerald-400">Rp {log.details.totalBiaya.toLocaleString("id-ID")}</strong></span>
                            )}
                            {log.details.tujuan && (
                              <span>Tujuan: <strong className="text-slate-600 dark:text-slate-300">{log.details.tujuan}</strong></span>
                            )}
                            {log.details.employeeCount !== undefined && (
                              <span>Pegawai: <strong className="text-slate-600 dark:text-slate-300">{log.details.employeeCount} org</strong></span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Action */}
                      <td className="px-4 py-3 align-middle text-center">
                        {matchingHistory ? (
                          <Tooltip content="Muat & Edit Surat Ini">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-[11px] border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                              onClick={() => onLoadHistory(matchingHistory)}
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5 mr-1" />
                              Buka
                            </Button>
                          </Tooltip>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">
                            {isDelete ? "Telah Dihapus" : "-"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
