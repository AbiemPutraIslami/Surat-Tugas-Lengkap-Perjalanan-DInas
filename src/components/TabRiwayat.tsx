import React, { useState, useEffect } from "react";
import { HistoryItem, SuratData, Employee, BiayaPegawaiMap } from "@/types";
import { HistoryDB } from "@/lib/database";
import { Card, CardHeader, CardTitle, CardContent, Button, Input, Tooltip } from "./ui";
import { Search, Clock, Trash2, ArrowRightCircle } from "lucide-react";
import { toast } from "sonner";
import { formatTanggal } from "@/lib/utils";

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
  const [search, setSearch] = useState("");
  const [selectedEmployeeName, setSelectedEmployeeName] = useState("");
  const [sortOrder, setSortOrder] = useState<"waktu_desc" | "waktu_asc" | "tujuan_asc" | "tujuan_desc">("waktu_desc");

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
      item.suratData.maksudPerjalanan.toLowerCase().includes(searchLower) ||
      item.suratData.tempatTujuan.toLowerCase().includes(searchLower) ||
      item.selectedEmployees.some((emp) => emp.nama.toLowerCase().includes(searchLower));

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
      description: "Tindakan ini tidak dapat dibatalkan.",
      action: {
        label: "Hapus",
        onClick: async () => {
          await HistoryDB.delete(id);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Riwayat Perjalanan Dinas</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Akses kembali data yang pernah Anda simpan sebelumnya.</p>
        </div>
        <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto mt-4 md:mt-0">
          <select
            className="flex h-10 w-full md:w-48 rounded-md border border-slate-200 dark:border-slate-800 bg-transparent px-3 py-1 pr-8 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-950 bg-no-repeat bg-[url('data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\" fill=\"none\" viewBox=\"0 0 24 24\" stroke=\"currentColor\"><path stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"2\" d=\"M19 9l-7 7-7-7\"/></svg>')] bg-[position:right_0.5rem_center] bg-[size:16px_16px] appearance-none"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as any)}
          >
            <option value="waktu_desc">Waktu (Terbaru)</option>
            <option value="waktu_asc">Waktu (Terlama)</option>
            <option value="tujuan_asc">Tujuan (A-Z)</option>
            <option value="tujuan_desc">Tujuan (Z-A)</option>
          </select>
          <select
            className="flex h-10 w-full md:w-48 rounded-md border border-slate-200 dark:border-slate-800 bg-transparent px-3 py-1 pr-8 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-950 bg-no-repeat bg-[url('data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\" fill=\"none\" viewBox=\"0 0 24 24\" stroke=\"currentColor\"><path stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"2\" d=\"M19 9l-7 7-7-7\"/></svg>')] bg-[position:right_0.5rem_center] bg-[size:16px_16px] appearance-none"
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
              placeholder="Cari berdasarkan judul, nama pegawai, tujuan..."
              className="pl-10 h-10"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {filteredHistory.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-dashed rounded-xl">
          <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-4">
            <Clock className="w-8 h-8 text-slate-400 dark:text-slate-400" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Belum ada riwayat data terdeteksi</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md">Data riwayat akan muncul di sini setelah Anda menyimpan draf surat pada saat menyusun Rincian Biaya.</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto min-h-[400px]">
             <table className="w-full text-sm text-left">
               <thead className="text-xs text-slate-500 dark:text-slate-400 uppercase bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                 <tr>
                   <th className="px-5 py-4 font-semibold w-1/5">Judul & Waktu</th>
                   <th className="px-5 py-4 font-semibold w-1/4">Maksud Perjalanan</th>
                   <th className="px-5 py-4 font-semibold w-1/6">Tujuan & Durasi</th>
                   <th className="px-5 py-4 font-semibold text-center">Pegawai</th>
                   <th className="px-5 py-4 font-semibold text-right">Total Biaya</th>
                   <th className="px-5 py-4 font-semibold text-center w-32">Aksi</th>
                 </tr>
               </thead>
               <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                 {filteredHistory.map((item) => {
                    const totalBiaya = Object.values(item.biayaMap || {}).flat().reduce((sum: number, current: any) => sum + ((current as any).jumlah || 0), 0) as number;
                    return (
                   <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                     <td className="px-5 py-3 align-top">
                       <div className="font-semibold text-slate-900 dark:text-slate-100 line-clamp-2" title={item.title}>{item.title || "Tanpa Judul"}</div>
                       <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                         <Clock className="w-3.5 h-3.5" />
                         {new Date(item.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                       </div>
                     </td>
                     <td className="px-5 py-3 align-top">
                       <div className="text-slate-700 dark:text-slate-300 line-clamp-3">{item.suratData.maksudPerjalanan || "-"}</div>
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
                       <div className="flex items-center justify-center gap-2">
                         <Tooltip content="Muat & Lanjutkan" className="flex-1">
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
    </div>
  );
}
