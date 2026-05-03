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

  const isBootstrappedAdmin = email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local';
  const isViewer = role === 'viewer' && !isBootstrappedAdmin;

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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredHistory.map((item) => (
            <div key={item.id}>
              <Card className="border-slate-200 dark:border-slate-800 shadow-sm flex flex-col hover:shadow-md transition-shadow h-full">
                <CardHeader className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <CardTitle className="text-base line-clamp-1 truncate">
                    <span title={item.title}>{item.title || "Tanpa Judul"}</span>
                  </CardTitle>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(item.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                  </div>
                </CardHeader>
                <CardContent className="pt-4 flex-1 flex flex-col">
                  <div className="text-sm space-y-2 mb-4 flex-1">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 text-xs block mb-0.5">Maksud Perjalanan:</span>
                      <span className="text-slate-900 dark:text-slate-100 font-medium line-clamp-2">{item.suratData.maksudPerjalanan || "-"}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 text-xs block mb-0.5">Tujuan & Waktu:</span>
                      <span className="text-slate-900 dark:text-slate-100 font-medium">
                        {item.suratData.tempatTujuan || "Belum ditentukan"} <br/>
                        <span className="text-xs text-slate-600 dark:text-slate-400 font-normal">({formatTanggal(item.suratData.tglBerangkat)} - {formatTanggal(item.suratData.tglKembali)})</span>
                      </span>
                    </div>
                    <div className="pt-2 flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-50 dark:bg-blue-900/40 text-blue-700 text-xs font-semibold">
                        {item.selectedEmployees.length} Pegawai Terlibat
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-green-50 text-green-700 text-xs font-semibold">
                        Rp {(Object.values(item.biayaMap || {}).flat().reduce((sum: number, current: any) => sum + ((current as any).jumlah || 0), 0) as number).toLocaleString("id-ID")}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-auto border-t border-slate-100 dark:border-slate-800 pt-4">
                    <Tooltip content="Lanjutkan mengedit atau melihat data draf ini" className="flex-1">
                      <Button
                        variant="outline"
                        className="w-full border-blue-200 dark:border-blue-800/60 text-blue-700 hover:bg-blue-50 dark:bg-blue-900/40"
                        onClick={() => handleLoad(item)}
                      >
                        <ArrowRightCircle className="w-4 h-4 mr-2" /> Muat Data
                      </Button>
                    </Tooltip>
                    {!isViewer && (
                    <Tooltip content="Hapus riwayat permanen">
                      <Button
                        variant="ghost"
                        className="text-slate-400 dark:text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 px-3"
                        onClick={() => handleDelete(item.id, item.title)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </Tooltip>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
