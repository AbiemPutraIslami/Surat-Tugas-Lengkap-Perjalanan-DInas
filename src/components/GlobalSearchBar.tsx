import React, { useState, useEffect, useRef, useMemo } from "react";
import { Employee, HistoryItem, SuratData, BiayaPegawaiMap, BiayaItem } from "@/types";
import { HistoryDB } from "@/lib/database";
import { formatTanggal, cn } from "@/lib/utils";
import { 
  Search, 
  Users, 
  User, 
  History, 
  FileText, 
  MapPin, 
  Calendar, 
  Banknote, 
  ArrowRight, 
  X, 
  CornerDownLeft, 
  Sparkles,
  ExternalLink,
  ChevronRight,
  Clock,
  ShieldAlert
} from "lucide-react";
import { toast } from "sonner";

interface GlobalSearchBarProps {
  selectedEmployees: Employee[];
  biayaMap: BiayaPegawaiMap;
  onNavigateToTab: (tab: "surat" | "biaya" | "riwayat" | "pegawai" | "users") => void;
  onLoadHistory: (
    suratData: SuratData,
    selectedEmployees: Employee[],
    biayaMap: BiayaPegawaiMap,
    id?: string
  ) => void;
  className?: string;
  isMobileModalOpen?: boolean;
  onCloseMobileModal?: () => void;
}

export function GlobalSearchBar({
  selectedEmployees,
  biayaMap,
  onNavigateToTab,
  onLoadHistory,
  className,
  isMobileModalOpen = false,
  onCloseMobileModal,
}: GlobalSearchBarProps) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [historyList, setHistoryList] = useState<HistoryItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  // Subscribe to history database for real-time history records
  useEffect(() => {
    const unsub = HistoryDB.subscribe((data) => {
      setHistoryList(data);
    });
    return () => unsub();
  }, []);

  // Global shortcut: Ctrl+K / Cmd+K or "/" to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isInputActive = ["INPUT", "TEXTAREA", "SELECT"].includes(
        (document.activeElement?.tagName || "").toUpperCase()
      );

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen(true);
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 50);
      } else if (e.key === "/" && !isInputActive) {
        e.preventDefault();
        setIsOpen(true);
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 50);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Click outside listener to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Focus mobile input when mobile modal opens
  useEffect(() => {
    if (isMobileModalOpen) {
      setTimeout(() => {
        mobileInputRef.current?.focus();
      }, 100);
    }
  }, [isMobileModalOpen]);

  // Filter selected employees based on query
  const matchedSelectedEmployees = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // If query is empty, show all currently selected employees (up to 8)
      return selectedEmployees.slice(0, 8).map((emp, index) => ({
        ...emp,
        roleInTrip: index === 0 ? "Ketua Tim" : "Pengikut",
        totalBiaya: (biayaMap[emp.id] || []).reduce((acc, curr) => acc + (curr.jumlah || 0), 0)
      }));
    }

    return selectedEmployees
      .map((emp, index) => ({
        ...emp,
        roleInTrip: index === 0 ? "Ketua Tim" : "Pengikut",
        totalBiaya: (biayaMap[emp.id] || []).reduce((acc, curr) => acc + (curr.jumlah || 0), 0)
      }))
      .filter((emp) => {
        return (
          emp.nama.toLowerCase().includes(q) ||
          emp.nip.toLowerCase().includes(q) ||
          emp.jabatan.toLowerCase().includes(q) ||
          (emp.pangkat || "").toLowerCase().includes(q) ||
          (emp.golongan || "").toLowerCase().includes(q) ||
          (emp.bidang || "").toLowerCase().includes(q) ||
          emp.roleInTrip.toLowerCase().includes(q)
        );
      });
  }, [query, selectedEmployees, biayaMap]);

  // Filter historical records based on query
  const matchedHistoryRecords = useMemo(() => {
    const calcItemTotal = (item: HistoryItem) => {
      const selected = item.selectedEmployees || [];
      if (selected.length > 0) {
        return selected.reduce((sum, emp) => {
          const items = item.biayaMap?.[emp.id] || [];
          return sum + items.reduce((s, b) => s + (b?.jumlah || 0), 0);
        }, 0);
      }
      const biayaArrays = item.biayaMap ? (Object.values(item.biayaMap) as BiayaItem[][]) : [];
      const allBiaya: BiayaItem[] = biayaArrays.flat();
      return allBiaya.reduce((sum, b) => sum + (b?.jumlah || 0), 0);
    };

    const q = query.trim().toLowerCase();
    if (!q) {
      // If query is empty, show top 5 most recent records
      return historyList.slice(0, 5).map((item) => ({
        ...item,
        totalBiaya: calcItemTotal(item)
      }));
    }

    return historyList
      .map((item) => ({
        ...item,
        totalBiaya: calcItemTotal(item)
      }))
      .filter((item) => {
        const surat = item.suratData || {};
        const emps = item.selectedEmployees || [];
        return (
          (item.title || "").toLowerCase().includes(q) ||
          (surat.noSurat || "").toLowerCase().includes(q) ||
          (surat.maksudPerjalanan || "").toLowerCase().includes(q) ||
          (surat.tempatTujuan || "").toLowerCase().includes(q) ||
          (surat.tempat || "").toLowerCase().includes(q) ||
          (surat.asalSurat || "").toLowerCase().includes(q) ||
          (item.createdBy?.email || "").toLowerCase().includes(q) ||
          emps.some(
            (e) =>
              e.nama.toLowerCase().includes(q) ||
              e.nip.toLowerCase().includes(q) ||
              e.jabatan.toLowerCase().includes(q)
          )
        );
      })
      .slice(0, 8); // Limit to top 8 matching history items
  }, [query, historyList]);

  // Combined searchable items list for keyboard navigation (up/down/enter)
  const combinedItems = useMemo(() => {
    const items: Array<
      | { type: "employee"; data: typeof matchedSelectedEmployees[0] }
      | { type: "history"; data: typeof matchedHistoryRecords[0] }
    > = [];

    matchedSelectedEmployees.forEach((emp) => {
      items.push({ type: "employee", data: emp });
    });

    matchedHistoryRecords.forEach((item) => {
      items.push({ type: "history", data: item });
    });

    return items;
  }, [matchedSelectedEmployees, matchedHistoryRecords]);

  // Handle keyboard events inside search input
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setIsOpen(false);
      onCloseMobileModal?.();
      inputRef.current?.blur();
      mobileInputRef.current?.blur();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        prev < combinedItems.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        prev > 0 ? prev - 1 : combinedItems.length - 1
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selectedIndex >= 0 && selectedIndex < combinedItems.length) {
        const item = combinedItems[selectedIndex];
        if (item.type === "employee") {
          handleEmployeeClick(item.data, "surat");
        } else {
          handleHistoryClick(item.data);
        }
      } else if (combinedItems.length > 0) {
        // Default to first result if Enter pressed without arrow selection
        const first = combinedItems[0];
        if (first.type === "employee") {
          handleEmployeeClick(first.data, "surat");
        } else {
          handleHistoryClick(first.data);
        }
      }
    }
  };

  const handleEmployeeClick = (emp: Employee, targetTab: "surat" | "biaya") => {
    onNavigateToTab(targetTab);
    setIsOpen(false);
    onCloseMobileModal?.();
    toast.info(`Navigasi ke Pegawai: ${emp.nama}`, {
      description: `Membuka tab ${targetTab === "surat" ? "Surat Tugas" : "Rincian Biaya"}.`
    });
  };

  const handleHistoryClick = (item: HistoryItem) => {
    onLoadHistory(
      item.suratData,
      item.selectedEmployees,
      item.biayaMap,
      item.id
    );
    setIsOpen(false);
    onCloseMobileModal?.();
    toast.success(`Memuat Arsip SPPD`, {
      description: `${item.suratData?.noSurat || item.title || "Dokumen Riwayat"} berhasil dimuat.`
    });
  };

  const renderSearchResults = () => {
    const isSearching = query.trim().length > 0;
    const hasEmployees = matchedSelectedEmployees.length > 0;
    const hasHistory = matchedHistoryRecords.length > 0;
    const totalResults = matchedSelectedEmployees.length + matchedHistoryRecords.length;

    if (isSearching && totalResults === 0) {
      return (
        <div className="p-6 text-center text-slate-500 dark:text-slate-400">
          <ShieldAlert className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Tidak ada hasil untuk "{query}"
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 max-w-xs mx-auto">
            Tidak ditemukan pegawai terpilih maupun arsip riwayat yang cocok. Coba kata kunci lain atau periksa tab Riwayat.
          </p>
        </div>
      );
    }

    return (
      <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[440px] overflow-y-auto">
        {/* SECTION 1: PEGAWAI TERPILIH */}
        <div>
          <div className="px-3.5 py-2 bg-slate-50/80 dark:bg-slate-800/60 flex items-center justify-between sticky top-0 z-10 backdrop-blur-xs">
            <span className="text-[10px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Pegawai Terpilih ({matchedSelectedEmployees.length})</span>
            </span>
            {selectedEmployees.length > 0 && (
              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                Total {selectedEmployees.length} bertugas
              </span>
            )}
          </div>

          {matchedSelectedEmployees.length === 0 ? (
            <div className="px-4 py-3 text-center text-xs text-slate-400 dark:text-slate-500">
              {isSearching 
                ? "Tidak ada pegawai terpilih yang cocok" 
                : "Belum ada pegawai yang dipilih untuk surat tugas ini"}
            </div>
          ) : (
            <div className="p-1 space-y-0.5">
              {matchedSelectedEmployees.map((emp, idx) => {
                const isSelected = selectedIndex === idx;
                return (
                  <div
                    key={`emp-${emp.id}`}
                    onClick={() => handleEmployeeClick(emp, "surat")}
                    className={cn(
                      "group p-2 rounded-lg cursor-pointer transition-all flex items-center justify-between gap-3 text-left",
                      isSelected
                        ? "bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100 ring-1 ring-blue-400/40"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className={cn(
                        "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0",
                        emp.roleInTrip === "Ketua Tim"
                          ? "bg-blue-600 text-white shadow-2xs"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      )}>
                        {emp.roleInTrip === "Ketua Tim" ? "1" : (idx + 1)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold truncate text-slate-900 dark:text-white">
                            {emp.nama}
                          </span>
                          <span className={cn(
                            "text-[10px] px-1.5 py-0.2 rounded-full font-medium shrink-0",
                            emp.roleInTrip === "Ketua Tim"
                              ? "bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                          )}>
                            {emp.roleInTrip}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
                          <span>NIP. {emp.nip}</span>
                          <span>•</span>
                          <span className="truncate">{emp.jabatan}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {emp.totalBiaya > 0 ? (
                        <div className="text-right hidden sm:block">
                          <span className="text-[10px] text-slate-400 block leading-none">Biaya:</span>
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Rp {emp.totalBiaya.toLocaleString("id-ID")}
                          </span>
                        </div>
                      ) : null}

                      <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEmployeeClick(emp, "surat");
                          }}
                          className="px-2 py-1 text-[10px] font-semibold rounded bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 hover:text-blue-700 dark:hover:bg-blue-900/40 text-slate-600 dark:text-slate-300 transition-colors"
                          title="Buka di tab Surat Tugas"
                        >
                          Surat
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEmployeeClick(emp, "biaya");
                          }}
                          className="px-2 py-1 text-[10px] font-semibold rounded bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60 transition-colors"
                          title="Buka rincian biaya pegawai ini"
                        >
                          Biaya
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* SECTION 2: RIWAYAT & ARSIP SPPD */}
        <div>
          <div className="px-3.5 py-2 bg-slate-50/80 dark:bg-slate-800/60 flex items-center justify-between sticky top-0 z-10 backdrop-blur-xs">
            <span className="text-[10px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Riwayat & Arsip SPPD ({matchedHistoryRecords.length})</span>
            </span>
            <button
              onClick={() => {
                onNavigateToTab("riwayat");
                setIsOpen(false);
                onCloseMobileModal?.();
              }}
              className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
            >
              <span>Semua Riwayat</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {matchedHistoryRecords.length === 0 ? (
            <div className="px-4 py-3 text-center text-xs text-slate-400 dark:text-slate-500">
              {isSearching ? "Tidak ada arsip SPPD yang cocok" : "Belum ada data arsip tersimpan"}
            </div>
          ) : (
            <div className="p-1 space-y-0.5">
              {matchedHistoryRecords.map((item, idx) => {
                const realIndex = matchedSelectedEmployees.length + idx;
                const isSelected = selectedIndex === realIndex;
                const destination = item.suratData?.tempatTujuan || item.suratData?.tempat || "Kota Tujuan";
                const noSurat = item.suratData?.noSurat || "No. Belum Diatur";
                const empsCount = item.selectedEmployees?.length || 0;

                return (
                  <div
                    key={`hist-${item.id}`}
                    onClick={() => handleHistoryClick(item)}
                    className={cn(
                      "group p-2 rounded-lg cursor-pointer transition-all flex items-center justify-between gap-3 text-left",
                      isSelected
                        ? "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-100 ring-1 ring-indigo-400/40"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/60 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                        <FileText className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {noSurat}
                          </span>
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                            • {item.suratData?.maksudPerjalanan || item.title || "Perjalanan Dinas"}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-2 mt-0.5">
                          <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
                            <MapPin className="w-3 h-3 text-blue-500" />
                            <span className="truncate">{destination}</span>
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            <span>{item.suratData?.tglBerangkat ? formatTanggal(item.suratData.tglBerangkat) : formatTanggal(item.createdAt)}</span>
                          </span>
                          <span>•</span>
                          <span>{empsCount} pegawai</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.totalBiaya > 0 ? (
                        <div className="text-right hidden sm:block">
                          <span className="text-[10px] text-slate-400 block leading-none">Total:</span>
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Rp {item.totalBiaya.toLocaleString("id-ID")}
                          </span>
                        </div>
                      ) : null}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleHistoryClick(item);
                        }}
                        className="px-2.5 py-1 text-[10px] font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-colors flex items-center gap-1"
                        title="Muat data surat tugas dan rincian biaya ini ke form aktif"
                      >
                        <span>Muat</span>
                        <CornerDownLeft className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* FOOTER SHORTCUT HINT */}
        <div className="p-2.5 bg-slate-50 dark:bg-slate-900 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[9px] shadow-2xs">↑↓</kbd>
              <span>Navigasi</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[9px] shadow-2xs">Enter</kbd>
              <span>Pilih</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[9px] shadow-2xs">Esc</kbd>
              <span>Tutup</span>
            </span>
          </div>
          <span className="text-slate-400 hidden sm:inline">Pencarian simultan pegawai & arsip</span>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* DESKTOP SEARCH BAR IN HEADER */}
      <div ref={containerRef} className={cn("relative hidden md:block w-48 lg:w-72 xl:w-80", className)}>
        <div
          className={cn(
            "relative flex items-center w-full h-8 rounded-lg border transition-all duration-150 shadow-2xs",
            isOpen
              ? "border-blue-500 ring-2 ring-blue-500/20 bg-white dark:bg-slate-900"
              : "border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
          )}
        >
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 shrink-0 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(-1);
              if (!isOpen) setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            onKeyDown={handleKeyDown}
            placeholder="Cari pegawai terpilih / arsip..."
            className="w-full h-full pl-8 pr-16 bg-transparent text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
          />

          <div className="absolute right-2 flex items-center gap-1">
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="w-4 h-4 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-3 h-3" />
              </button>
            ) : null}
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono font-medium text-slate-400 dark:text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded shadow-2xs">
              Ctrl K
            </kbd>
          </div>
        </div>

        {/* DESKTOP FLOATING DROPDOWN RESULTS */}
        {isOpen && (
          <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden z-50 animate-in fade-in-0 zoom-in-95 duration-100 min-w-[340px] sm:min-w-[420px] -left-8 sm:left-0">
            {renderSearchResults()}
          </div>
        )}
      </div>

      {/* MOBILE SEARCH MODAL DIALOG */}
      {isMobileModalOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/60 backdrop-blur-xs animate-in fade-in-0 p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh] w-full max-w-lg mx-auto my-auto">
            {/* Header */}
            <div className="p-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <div className="relative flex-1 flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3" />
                <input
                  ref={mobileInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSelectedIndex(-1);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Cari pegawai terpilih atau riwayat..."
                  className="w-full h-10 pl-9 pr-8 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-900 dark:text-white"
                />
                {query && (
                  <button
                    onClick={() => setQuery("")}
                    className="absolute right-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                onClick={onCloseMobileModal}
                className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                Batal
              </button>
            </div>

            {/* Results */}
            <div className="flex-1 overflow-y-auto">
              {renderSearchResults()}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
