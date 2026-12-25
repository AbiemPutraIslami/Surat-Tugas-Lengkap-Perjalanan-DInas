import React, { useEffect } from "react";
import { HistoryItem, ActivityLog } from "@/types";
import { formatTanggal } from "@/lib/utils";
import { Clock, User, Calendar, FileText, CheckCircle2, Edit3, PlusCircle, Trash2, X, Shield, ArrowRight } from "lucide-react";
import { Button } from "./ui";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  item: HistoryItem | null;
}

export function HistoryLogModal({ isOpen, onClose, item }: Props) {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen || !item) return null;

  const logs: ActivityLog[] = item.activityLogs && item.activityLogs.length > 0
    ? item.activityLogs
    : [
        {
          id: "initial-log",
          timestamp: item.createdAt,
          action: "create",
          userEmail: item.createdBy?.email || "Pengguna Sistem",
          userName: item.createdBy?.name,
          title: item.title,
          description: `Surat dibuat dan dicatat ke riwayat`
        }
      ];

  const selectedEmps = item.selectedEmployees || [];
  const totalBiaya = selectedEmps.length > 0
    ? selectedEmps.reduce((sum: number, emp) => sum + ((item.biayaMap?.[emp.id] || []).reduce((s: number, cur: any) => s + (cur?.jumlah || 0), 0)), 0)
    : Object.values(item.biayaMap || {}).flat().reduce((s: number, cur: any) => s + (cur.jumlah || 0), 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px] animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Log Riwayat &amp; Perubahan Surat</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Catatan audit pembuatan dan pembaruan oleh pengguna</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" aria-label="Tutup log riwayat" onClick={onClose} className="h-8 w-8 p-0 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Info Card */}
        <div className="p-6 pb-2">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">Maksud Perjalanan</span>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{item.title}</h4>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 block">Total Anggaran</span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Rp {totalBiaya.toLocaleString("id-ID")}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/40 text-xs">
              <div>
                <span className="text-slate-400 dark:text-slate-500">No. Surat:</span>{" "}
                <span className="font-medium text-slate-700 dark:text-slate-300">{item.suratData.noSurat || "-"}</span>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500">Tujuan:</span>{" "}
                <span className="font-medium text-slate-700 dark:text-slate-300">{item.suratData.tempatTujuan || "-"}</span>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500">Pegawai:</span>{" "}
                <span className="font-medium text-slate-700 dark:text-slate-300">{item.selectedEmployees.length} Orang</span>
              </div>
            </div>
          </div>
        </div>

        {/* Timeline Log List */}
        <div className="p-6 pt-2 overflow-y-auto flex-1 space-y-4">
          <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-blue-500" />
            Kronologi Perubahan ({logs.length} Aktivitas)
          </div>

          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
            {logs.map((log, index) => {
              const isCreate = log.action === "create";
              const isUpdate = log.action === "update";
              const isDelete = log.action === "delete";
              
              return (
                <div key={log.id || index} className="relative group">
                  {/* Dot */}
                  <div className={`absolute -left-6 top-1 w-5 h-5 rounded-full border-2 flex items-center justify-center bg-white dark:bg-slate-900 ${
                    isCreate ? "border-emerald-500 text-emerald-500" :
                    isUpdate ? "border-blue-500 text-blue-500" :
                    isDelete ? "border-red-500 text-red-500" : "border-slate-400 text-slate-400"
                  }`}>
                    {isCreate && <PlusCircle className="w-2.5 h-2.5 fill-current" />}
                    {isUpdate && <Edit3 className="w-2.5 h-2.5" />}
                    {isDelete && <Trash2 className="w-2.5 h-2.5" />}
                    {!isCreate && !isUpdate && !isDelete && <Clock className="w-2.5 h-2.5" />}
                  </div>

                  {/* Card Content */}
                  <div className="bg-white dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/60 shadow-xs hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          isCreate ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" :
                          isUpdate ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800" :
                          isDelete ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-800" :
                          "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}>
                          {isCreate ? "Surat Dibuat" : isUpdate ? "Surat Diubah" : isDelete ? "Surat Dihapus" : "Aktivitas"}
                        </span>
                        
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                          <User className="w-3 h-3 text-slate-400" />
                          {log.userEmail}
                        </span>
                      </div>

                      <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                        {new Date(log.timestamp).toLocaleString("id-ID", {
                          dateStyle: "medium",
                          timeStyle: "short"
                        })}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {log.description || (isCreate ? "Surat pertama kali disimpan ke riwayat" : "Surat dan rincian biaya diperbarui")}
                    </p>

                    {log.details && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-700/50 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {log.details.totalBiaya !== undefined && (
                          <span>Nilai: <strong className="text-slate-700 dark:text-slate-300 font-semibold">Rp {log.details.totalBiaya.toLocaleString("id-ID")}</strong></span>
                        )}
                        {log.details.employeeCount !== undefined && (
                          <span>Pegawai: <strong className="text-slate-700 dark:text-slate-300 font-semibold">{log.details.employeeCount} Orang</strong></span>
                        )}
                        {log.details.tujuan && (
                          <span>Tujuan: <strong className="text-slate-700 dark:text-slate-300 font-semibold">{log.details.tujuan}</strong></span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 flex justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </div>
  );
}
