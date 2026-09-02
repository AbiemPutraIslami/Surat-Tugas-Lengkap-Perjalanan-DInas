import React, { useState, useEffect } from "react";
import { HistoryItem, SuratData, Employee, BiayaPegawaiMap } from "@/types";
import { HistoryDB } from "@/lib/database";
import { Card, CardHeader, CardTitle, CardContent, Button, Input, Tooltip } from "./ui";
import { Search, Clock, Trash2, ArrowRightCircle, BarChart3, FileText, Activity, User, History, Shield, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { formatTanggal, cn } from "@/lib/utils";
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
  const [sortOrder, setSortOrder] = useState<"waktu_desc" | "waktu_asc" | "tujuan_asc" | "tujuan_desc">("waktu_desc");
  const [selectedItemForLog, setSelectedItemForLog] = useState<HistoryItem | null>(null);

  const isBootstrappedAdmin = email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local';
  const isAdmin = role === "admin" || isBootstrappedAdmin;
  const isViewer = !isAdmin;

  useEffect(() => {
    const unsub = HistoryDB.subscribe((data) => {
      setHistory(data);
    });
    return () => unsub();
  }, []);

  const uniqueEmployees = Array.from(
    new Set(
      history.flatMap((item) => item.selectedEmployees.map((emp) => emp.nama))
    )
  ).sort();

  const filteredHistory = history.filter((item) => {
    const searchLower = search.toLowerCase();
    const searchMatches =
      item.title.toLowerCase().includes(searchLower) ||
      (item.suratData.noSurat || "").toLowerCase().includes(searchLower) ||
      (item.suratData.asalSurat || "").toLowerCase().includes(searchLower) ||
      (item.suratData.maksudPerjalanan || "").toLowerCase().includes(searchLower) ||
      (item.suratData.tempat || "").toLowerCase().includes(searchLower) ||
      (item.suratData.tempatTujuan || "").toLowerCase().includes(searchLower) ||
      (item.createdBy?.email || "").toLowerCase().includes(searchLower) ||
      (item.updatedBy?.email || "").toLowerCase().includes(searchLower) ||
      item.selectedEmployees.some((emp) => 
        emp.nama.toLowerCase().includes(searchLower) ||
        emp.nip.toLowerCase().includes(searchLower)
      );

    const employeeMatches = selectedEmployeeName === "" ||
      item.selectedEmployees.some((emp) => emp.nama === selectedEmployeeName);

    return searchMatches && employeeMatches;
  }).sort((a, b) => {
    switch (sortOrder) {
      case "waktu_asc":
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      case "tujuan_asc":
        return (a.suratData.tempatTujuan || "").localeCompare(b.suratData.tempatTujuan || "");
      case "tujuan_desc":
        return (b.suratData.tempatTujuan || "").localeCompare(a.suratData.tempatTujuan || "");
      case "waktu_desc":
      default:
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
  });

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
      const tglBerangkat = item.suratData.tglBerangkat || new Date(item.createdAt).toISOString();
      const date = new Date(tglBerangkat);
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
    <div className="space-y-6 flex-1 flex flex-col min-h-0 pb-2">
      {/* Top Banner & Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6 shrink-0">
        <div className="flex flex-col justify-between gap-4 bg-white/50 border-slate-200/60 dark:bg-slate-900/50 dark:border-slate-800/60 backdrop-blur-sm p-5 lg:p-6 rounded-2xl border shadow-sm md:col-span-1">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Riwayat & Log Aktivitas</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Audit pembuatan, revisi surat, dan data perjalanan dinas.</p>
          </div>
          <div className="p-4 bg-blue-50/80 dark:bg-blue-900/20 rounded-xl border border-blue-100/50 dark:border-blue-800/50 flex items-center justify-between">
             <div>
               <div className="text-sm text-blue-600 dark:text-blue-400 font-bold tracking-wide">Total Perjalanan</div>
               <div className="text-3xl font-black text-blue-700 dark:text-blue-300 mt-1">{history.length}</div>
             </div>
             <div className="h-12 w-12 bg-blue-100 dark:bg-blue-800/50 rounded-full flex items-center justify-center text-blue-600 dark:text-blue-300 shrink-0">
               <Clock className="w-6 h-6" />
             </div>
          </div>
        </div>
        <div className="bg-white/50 border-slate-200/60 dark:bg-slate-900/50 dark:border-slate-800/60 backdrop-blur-sm p-5 rounded-2xl border shadow-sm md:col-span-2 flex flex-col justify-center min-h-[160px]">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-500" />
            Statistik 6 Bulan Terakhir
          </h3>
          <div className="h-[120px] w-full mt-2">
            {monthlyStats.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyStats} margin={{ top: 0, right: 10, left: -25, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                  <RechartsTooltip 
                    cursor={{fill: 'var(--color-slate-100, #f1f5f9)'}}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)' }}
                  />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={40} name="Jumlah Perjalanan">
                    {monthlyStats.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={index === monthlyStats.length - 1 ? "#3b82f6" : "#cbd5e1"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                Belum ada data cukup untuk menampilkan statistik
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-tab Navigation (Daftar Riwayat vs Log Aktivitas) */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0 pb-0">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveSubTab("surat")}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-all",
              activeSubTab === "surat"
                ? "border-blue-600 text-blue-600 dark:text-blue-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            )}
          >
            <FileText className="w-4 h-4" />
            <span>Daftar Surat Disimpan</span>
            <span className="ml-1.5 px-2 py-0.5 rounded-full text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold">
              {history.length}
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab("logs")}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-all",
              activeSubTab === "logs"
                ? "border-blue-600 text-blue-600 dark:text-blue-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            )}
          >
            <Activity className="w-4 h-4" />
            <span>Log Aktivitas Pengguna</span>
            <span className="ml-1.5 px-2 py-0.5 rounded-full text-[11px] bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 font-bold">
              Audit
            </span>
          </button>
        </div>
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
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/50 border-slate-200/60 dark:bg-slate-900/50 dark:border-slate-800/60 backdrop-blur-sm p-4 rounded-2xl border shadow-sm shrink-0">
            <div className="flex flex-col md:flex-row gap-3 w-full">
              <select
                className="flex h-10 w-full md:w-48 rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 px-3 py-1 pr-8 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 bg-no-repeat bg-[url('data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\" fill=\"none\" viewBox=\"0 0 24 24\" stroke=\"currentColor\"><path stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"2\" d=\"M19 9l-7 7-7-7\"/></svg>')] bg-[position:right_0.5rem_center] bg-[size:16px_16px] appearance-none"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as any)}
              >
                <option value="waktu_desc">Waktu (Terbaru)</option>
                <option value="waktu_asc">Waktu (Terlama)</option>
                <option value="tujuan_asc">Tujuan (A-Z)</option>
                <option value="tujuan_desc">Tujuan (Z-A)</option>
              </select>
              <select
                className="flex h-10 w-full md:w-48 rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 px-3 py-1 pr-8 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 bg-no-repeat bg-[url('data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\" fill=\"none\" viewBox=\"0 0 24 24\" stroke=\"currentColor\"><path stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"2\" d=\"M19 9l-7 7-7-7\"/></svg>')] bg-[position:right_0.5rem_center] bg-[size:16px_16px] appearance-none"
                value={selectedEmployeeName}
                onChange={(e) => setSelectedEmployeeName(e.target.value)}
              >
                <option value="">Semua Pegawai</option>
                {uniqueEmployees.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <div className="relative w-full md:w-80">
                <Search className="w-5 h-5 text-slate-400 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Cari judul, user, no. surat, tujuan..."
                  className="pl-10 h-10 bg-white dark:bg-slate-900"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center bg-white/50 border-slate-200/60 dark:bg-slate-900/50 dark:border-slate-800/60 backdrop-blur-sm border border-dashed rounded-2xl shrink-0">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-4">
                <Clock className="w-8 h-8 text-slate-400 dark:text-slate-400" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Belum ada riwayat data terdeteksi</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md">Data riwayat akan muncul di sini setelah Anda menyimpan draf surat pada saat menyusun Rincian Biaya.</p>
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
                        const totalBiaya = Object.values(item.biayaMap || {}).flat().reduce((sum: number, current: any) => sum + ((current as any).jumlah || 0), 0) as number;
                        const creatorEmail = item.createdBy?.email || "user@sppd.local";
                        const updaterEmail = item.updatedBy?.email;
                        const isModified = updaterEmail && item.updatedBy?.timestamp && item.updatedBy.timestamp !== item.createdAt;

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
                               <span>{new Date(item.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</span>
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
                           <div className="text-slate-700 dark:text-slate-300 line-clamp-3">{item.suratData.maksudPerjalanan || "-"}</div>
                           {item.suratData.noSurat && (
                             <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 font-mono">
                               No: {item.suratData.noSurat}
                             </div>
                           )}
                         </td>
                         <td className="px-5 py-3 align-top">
                           <div className="font-medium text-slate-800 dark:text-slate-200">{item.suratData.tempatTujuan || "Belum ditentukan"}</div>
                           <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                             {formatTanggal(item.suratData.tglBerangkat)}<br/>
                             s/d {formatTanggal(item.suratData.tglKembali)}
                           </div>
                         </td>
                         <td className="px-5 py-3 align-top text-center">
                           <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold border border-blue-100 dark:border-blue-800">
                             {item.selectedEmployees.length} Orang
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
