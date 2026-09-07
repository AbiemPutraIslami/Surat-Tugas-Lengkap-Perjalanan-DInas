/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState, useEffect } from "react";
import { 
  Users, FileText, Banknote, Navigation, History, RefreshCw, AlertTriangle, 
  ShieldCheck, LogOut, Sun, Moon, Calculator, ChevronRight, ArrowRight, 
  PanelLeftClose, PanelLeftOpen, MapPin, Sparkles, FolderOpen, FolderSync, Cloud, Loader2,
  Lock, Unlock, Eye, EyeOff, Search
} from "lucide-react";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { TabPegawai } from "./components/TabPegawai";
import { TabSuratTugas } from "./components/TabSuratTugas";
import { TabRincianBiaya } from "./components/TabRincianBiaya";
import { TabRiwayat } from "./components/TabRiwayat";
import { TabManajemenUser } from "./components/TabManajemenUser";
import { GoogleDriveSyncModal } from "./components/GoogleDriveSyncModal";
import { GlobalSearchBar } from "./components/GlobalSearchBar";
import { getCurrentSyncState, subscribeGoogleDriveState, syncToGoogleDrive } from "./lib/google-drive";
import { cn, getPenggunaAnggaran, calculateDuration } from "./lib/utils";
import { JEMBER_LOGO_BASE64 } from "./lib/logo-jember";
import { Toaster, toast } from "sonner";
import { Button, ConfirmDialog, Tooltip } from "./components/ui";
import { EmployeeDB, HistoryDB, DraftDB } from "@/lib/database";
import { verifyAndLogEmployeeDatabaseIntegrity } from "./lib/employee-integrity";
import { useAuth } from "./lib/AuthContext";
import { motion, AnimatePresence } from "motion/react";
import { CalculatorModal } from "./components/CalculatorModal";

const emptySuratData: SuratData = {
  noSurat: "",
  tglSurat: new Date().toISOString().split("T")[0],
  asalSurat: "",
  noSuratAsal: "",
  maksudPerjalanan: "",
  tempat: "",
  tempatTujuan: "",
  tglBerangkat: "",
  tglKembali: "",
  pejabatPenandatangan: { 
    nama: "Akhmad Helmi Luqman, S.Sos", 
    nip: "19760507 199602 1 004", 
    jabatan: "Pengguna Anggaran" 
  },
  bendahara: { 
    nama: "Prasetyo Aji Siswoyo, S.Kom.", 
    nip: "19840421 201903 1 005" 
  }
};

  export default function App() {
  const { user, role, logout } = useAuth();

  // Theme state
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("sppd_theme");
    return (saved as "light" | "dark") || "light";
  });

  useEffect(() => {
    localStorage.setItem("sppd_theme", theme);
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => prev === "light" ? "dark" : "light");
  };

  // Validasi & verifikasi integritas database pegawai terhadap localStorage saat aplikasi dimuat/reload
  useEffect(() => {
    // Pastikan data 90 pegawai dari Vercel otomatis disinkronkan jika belum pernah dimigrasikan
    const vercelMigrated = localStorage.getItem("sppd_employees_vercel_synced_v1");
    if (!vercelMigrated) {
      if ((EmployeeDB as any).resetToVercelDatabase) {
        (EmployeeDB as any).resetToVercelDatabase();
        localStorage.setItem("sppd_employees_vercel_synced_v1", "true");
      }
    }

    const report = verifyAndLogEmployeeDatabaseIntegrity({
      autoHealIfInconsistent: true,
      quietIfHealthy: false
    });
    if (report.autoHealed) {
      toast.info("Database Pegawai Diverifikasi", {
        description: `Integritas database pegawai disinkronkan (${report.totalEmployees} pegawai lengkap dari Database Vercel).`,
        duration: 4000
      });
    }
  }, []);

  const [activeTab, setActiveTab] = useState<"pegawai" | "surat" | "biaya" | "riwayat" | "users">(() => {
    return (localStorage.getItem("sppd_activeTab") as any) || "surat";
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [globalCalcOpen, setGlobalCalcOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);

  const isBootstrappedAdmin = user?.email === 'abiemputra1@gmail.com' || user?.email === 'admin@sppd.local' || user?.email === 'superadmin@sppd.local';
  const isAdminUI = role === "admin" || isBootstrappedAdmin;
  
  // Safe Mode: Hide master data edit menu by default to prevent accidental data modifications
  const [showMasterDataMenu, setShowMasterDataMenu] = useState<boolean>(() => {
    return localStorage.getItem("sppd_show_master_menu") === "true";
  });

  const toggleMasterDataMenu = () => {
    setShowMasterDataMenu(prev => {
      const next = !prev;
      localStorage.setItem("sppd_show_master_menu", String(next));
      if (!next && (activeTab === "pegawai" || activeTab === "users")) {
        setActiveTab("surat");
      }
      return next;
    });
  };

  // Ensure unauthorized or hidden menu users cannot stay on access restricted tabs
  useEffect(() => {
    if (!isAdminUI && (activeTab === "users" || activeTab === "pegawai")) {
      setActiveTab("surat");
    }
  }, [isAdminUI, activeTab]);

  // Shared State with localStorage Persistence
  const [suratData, setSuratData] = useState<SuratData>(() => {
    const saved = localStorage.getItem("sppd_suratData");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed?.pejabatPenandatangan?.nama === "Regar Jeane Dealen Nangka, S.STP., M.Si.") {
          const tgl = parsed.tglBerangkat || parsed.tglSurat || new Date().toISOString().split("T")[0];
          const defaultPA = getPenggunaAnggaran(tgl);
          parsed.pejabatPenandatangan = {
            nama: defaultPA.nama,
            nip: defaultPA.nip,
            jabatan: "Pengguna Anggaran"
          };
        }
        return parsed;
      } catch (e) {}
    }
    return { ...emptySuratData };
  });
  
  const [selectedEmployees, setSelectedEmployees] = useState<Employee[]>(() => {
    const saved = localStorage.getItem("sppd_selectedEmployees");
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return [];
  });

  const [biayaMap, setBiayaMap] = useState<BiayaPegawaiMap>(() => {
    const saved = localStorage.getItem("sppd_biayaMap");
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return {};
  });

  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(() => {
    return localStorage.getItem("sppd_activeHistoryId") || null;
  });

  const [logoUrl, setLogoUrl] = useState<string>(() => {
    const saved = localStorage.getItem("sppd_logoUrl");
    return saved || JEMBER_LOGO_BASE64;
  });

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [driveSyncOpen, setDriveSyncOpen] = useState(false);
  const [driveSyncState, setDriveSyncState] = useState(getCurrentSyncState());

  useEffect(() => {
    const unsub = subscribeGoogleDriveState((state) => {
      setDriveSyncState(state);
    });
    return unsub;
  }, []);

  // Auto-Save feature to HistoryDB
  const handleLoadHistory = (surat: SuratData, emps: Employee[], biaya: BiayaPegawaiMap, id?: string) => {
    setSuratData(surat);
    setSelectedEmployees(emps);
    setBiayaMap(biaya);
    setActiveHistoryId(id || null);
    setActiveTab("biaya");
  };

  const handleManualSave = async () => {
    if (selectedEmployees.length === 0 && !suratData.maksudPerjalanan) {
      toast.error("Tidak ada data untuk disimpan");
      return;
    }
    
    const hasInvalidBiaya = selectedEmployees.some((emp) => {
      const items = biayaMap[emp.id] || [];
      return items.some((item: any) => item.jumlah <= 0);
    });
    if (hasInvalidBiaya) {
      toast.error("Terdapat biaya tidak valid (<= 0)");
      return;
    }

    const title = `${suratData.maksudPerjalanan || "Draf Baru"} - ${suratData.tempatTujuan || "Tanpa Tujuan"}`;
    const historyItem = {
      id: activeHistoryId || `manual-save-${Date.now()}`,
      createdAt: new Date().toISOString(),
      title: title,
      suratData,
      selectedEmployees,
      biayaMap
    };

    try {
      if (activeHistoryId && !activeHistoryId.startsWith("auto-save-draft") && !activeHistoryId.startsWith("draft_")) {
        await HistoryDB.update(activeHistoryId, historyItem, user?.email || undefined);
      } else {
        await HistoryDB.add(historyItem, user?.email || undefined);
        setActiveHistoryId(historyItem.id);
      }
      toast.success("Draf berhasil disimpan", {
        description: title
      });

      // Background auto-sync to Google Drive if active
      if (driveSyncState.isConnected && driveSyncState.autoSync) {
        syncToGoogleDrive({
          suratData,
          selectedEmployees,
          biayaMap,
          title
        }).catch(console.warn);
      }
    } catch (e) {
      console.error(e);
      toast.error("Gagal menyimpan draf");
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl/Cmd shortcuts
      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case '1':
            e.preventDefault();
            setActiveTab("surat");
            break;
          case '2':
            e.preventDefault();
            setActiveTab("biaya");
            break;
          case '3':
            if (isAdminUI) {
              e.preventDefault();
              setActiveTab("pegawai");
            }
            break;
          case '4':
            e.preventDefault();
            setActiveTab("riwayat");
            break;
          case '5':
            if (isAdminUI) {
              e.preventDefault();
              setActiveTab("users");
            }
            break;
          case 's':
            e.preventDefault();
            handleManualSave();
            break;
          case 'p':
            e.preventDefault();
            if (activeTab === "surat" || activeTab === "biaya") {
              window.dispatchEvent(new CustomEvent("sppd-trigger-print", {
                detail: { activeTab }
              }));
            } else {
              // Jika pengguna berada di tab lain, alihkan ke Surat Tugas atau Rincian Biaya lalu cetak
              if (selectedEmployees.length > 0) {
                setActiveTab("surat");
                setTimeout(() => {
                  window.dispatchEvent(new CustomEvent("sppd-trigger-print", {
                    detail: { activeTab: "surat" }
                  }));
                }, 100);
              } else {
                toast.info("Pintasan Ctrl+P Siap", {
                  description: "Buka tab Surat Tugas atau Rincian Biaya untuk mencetak dokumen A4 resmi."
                });
              }
            }
            break;
          case 'k':
            // Ctrl+K is used for Global Search; calculator uses Alt+C
            break;
        }
      } else if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setGlobalCalcOpen(prev => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, isAdminUI, suratData, selectedEmployees, biayaMap, activeHistoryId]);

  useEffect(() => {
    const performAutoSave = () => {
      // Must have some meaningful form input
      if (selectedEmployees.length === 0 && !suratData.maksudPerjalanan) return;
      
      // Validate cost items for currently selected employees only
      const hasInvalidBiaya = selectedEmployees.some((emp) => {
        const items = biayaMap[emp.id] || [];
        return items.some((item: any) => item.jumlah <= 0);
      });
      if (hasInvalidBiaya) return;

      // Save user-isolated cloud draft if authenticated without triggering activity log noise
      if (user?.uid) {
        DraftDB.saveUserDraft(user.uid, {
          suratData,
          selectedEmployees,
          biayaMap
        });
      }
    };

    // Auto-save debounced after 3 seconds of typing/state changes
    const timeoutId = setTimeout(performAutoSave, 3000);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [suratData, selectedEmployees, biayaMap, user?.uid]);

  const confirmReset = () => {
    setSuratData({ ...emptySuratData });
    setSelectedEmployees([]);
    setBiayaMap({});
    setActiveHistoryId(null);
    setActiveTab("surat");
    if (user?.uid) {
      DraftDB.clearUserDraft(user.uid).catch(console.error);
    }
    toast.success("Form berhasil dibersihkan", {
      description: "Silakan buat data Surat Tugas baru."
    });
  };

  // Save to persistence
  useEffect(() => {
    localStorage.setItem("sppd_activeTab", activeTab);
  }, [activeTab]);

  useEffect(() => {
    localStorage.setItem("sppd_suratData", JSON.stringify(suratData));
  }, [suratData]);

  useEffect(() => {
    localStorage.setItem("sppd_selectedEmployees", JSON.stringify(selectedEmployees));
  }, [selectedEmployees]);

  useEffect(() => {
    localStorage.setItem("sppd_biayaMap", JSON.stringify(biayaMap));
  }, [biayaMap]);

  useEffect(() => {
    if (activeHistoryId) {
      localStorage.setItem("sppd_activeHistoryId", activeHistoryId);
    } else {
      localStorage.removeItem("sppd_activeHistoryId");
    }
  }, [activeHistoryId]);

  useEffect(() => {
    localStorage.setItem("sppd_logoUrl", logoUrl);
  }, [logoUrl]);

  // Real-time calculation of draft metrics for header and sidebar widgets
  const grandTotalBiaya = selectedEmployees.reduce((sum, emp) => {
    const arr = biayaMap[emp.id] || [];
    return sum + arr.reduce((acc: number, curr: any) => acc + (curr.jumlah || 0), 0);
  }, 0);

  const travelDays = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);

  return (
    <div className="fixed inset-0 flex flex-col md:flex-row bg-slate-100/70 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 overflow-hidden">
      <Toaster position="top-right" richColors closeButton />
      
      {/* MOBILE TOP HEADER */}
      <header className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0 z-40 px-3.5 py-2.5 flex items-center justify-between shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white p-2 rounded-xl shadow-xs shrink-0">
            <Navigation className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">SPPD Satria</h1>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Pemerintah Kab. Jember</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Tooltip content="Pencarian Cepat Pegawai & Riwayat (Ctrl+K)">
            <Button 
              onClick={() => setIsMobileSearchOpen(true)} 
              variant="outline" 
              size="sm" 
              className="w-8 h-8 p-0 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:text-blue-600 hover:border-blue-300"
            >
              <Search className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            </Button>
          </Tooltip>
          <Tooltip content="Sinkronisasi Cloud Google Drive">
            <Button 
              onClick={() => setDriveSyncOpen(true)} 
              variant="outline" 
              size="sm" 
              className={cn(
                "w-8 h-8 p-0 border relative",
                driveSyncState.isConnected 
                  ? "border-blue-300 dark:border-blue-800 text-blue-600 bg-blue-50/60 dark:bg-blue-950/30" 
                  : "border-slate-200 dark:border-slate-800 text-slate-500"
              )}
            >
              {driveSyncState.isSyncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              ) : (
                <FolderSync className="w-3.5 h-3.5" />
              )}
              {driveSyncState.isConnected && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-500 ring-1 ring-white dark:ring-slate-900" />
              )}
            </Button>
          </Tooltip>
          <Tooltip content="Kalkulator Cepat SPPD (Alt+C)">
            <Button onClick={() => setGlobalCalcOpen(true)} variant="outline" size="sm" className="w-8 h-8 p-0 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800">
              <Calculator className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            </Button>
          </Tooltip>
          <Tooltip content="Mulai Surat Baru (Bersihkan Form)">
            <Button onClick={() => setResetConfirmOpen(true)} variant="outline" size="sm" className="w-8 h-8 p-0 text-slate-500 border-dashed border-slate-300 dark:border-slate-700">
              <RefreshCw className="w-3.5 h-3.5"/>
            </Button>
          </Tooltip>
          <Button onClick={toggleTheme} variant="ghost" size="sm" className="w-8 h-8 p-0 text-slate-500">
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </Button>
          <Button onClick={logout} variant="outline" size="sm" className="w-8 h-8 p-0 text-slate-500 border-slate-200 dark:border-slate-800 hover:text-red-600">
            <LogOut className="w-3.5 h-3.5" />
          </Button>
        </div>
      </header>

      {/* DESKTOP SIDEBAR */}
      {isSidebarOpen ? (
        <aside className="hidden md:flex flex-col w-[270px] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 z-40 shadow-[4px_0_24px_-12px_rgba(0,0,0,0.06)] dark:shadow-none transition-all duration-300">
          {/* Header Brand */}
          <div className="p-4 border-b border-slate-100 dark:border-slate-800/80 relative">
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white p-2.5 rounded-xl shadow-xs ring-4 ring-blue-50 dark:ring-blue-900/20">
                  <Navigation className="w-4 h-4" />
                </div>
                <div>
                  <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white leading-tight">SPPD Satria</h1>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Kabupaten Jember</p>
                </div>
              </div>
              <Button onClick={() => setIsSidebarOpen(false)} variant="ghost" size="sm" className="w-7 h-7 p-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300">
                <PanelLeftClose className="w-4 h-4" />
              </Button>
            </div>

            <Button 
              onClick={() => setResetConfirmOpen(true)} 
              variant="outline" 
              className="w-full justify-start gap-2 h-9 text-xs border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 hover:bg-blue-50/50 hover:text-blue-600 hover:border-blue-300 dark:hover:bg-slate-800 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
              <span className="font-semibold text-slate-700 dark:text-slate-300">Buat Surat Baru</span>
            </Button>
          </div>

          {/* Nav items */}
          <nav className="flex-1 overflow-y-auto p-3 space-y-4">
            {/* Group 1: Alur Kerja Utama */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider px-2.5 mb-1.5">
                Alur Kerja Dinas
              </div>
              
              <button
                onClick={() => setActiveTab("surat")}
                className={cn(
                  "w-full px-2.5 py-2 text-xs font-semibold flex items-center justify-between rounded-lg transition-all duration-150 text-left",
                  activeTab === "surat"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="truncate">1. Surat Tugas</span>
                </div>
                {selectedEmployees.length > 0 && (
                  <span className={cn(
                    "text-[10px] px-1.5 py-0.2 rounded font-semibold shrink-0",
                    activeTab === "surat" ? "bg-blue-500 text-white" : "bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                  )}>
                    {selectedEmployees.length} Pegawai
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab("biaya")}
                className={cn(
                  "w-full px-2.5 py-2 text-xs font-semibold flex items-center justify-between rounded-lg transition-all duration-150 text-left",
                  activeTab === "biaya"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Banknote className="w-4 h-4 shrink-0" />
                  <span className="truncate">2. Rincian Biaya</span>
                </div>
                {grandTotalBiaya > 0 && (
                  <span className={cn(
                    "text-[10px] px-1.5 py-0.2 rounded font-semibold shrink-0",
                    activeTab === "biaya" ? "bg-blue-500 text-white" : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                  )}>
                    {grandTotalBiaya >= 1000000 ? `${(grandTotalBiaya / 1000000).toFixed(1)}jt` : `${(grandTotalBiaya / 1000).toFixed(0)}rb`}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab("riwayat")}
                className={cn(
                  "w-full px-2.5 py-2 text-xs font-semibold flex items-center gap-2.5 rounded-lg transition-all duration-150 text-left",
                  activeTab === "riwayat"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                )}
              >
                <History className="w-4 h-4 shrink-0" />
                <span className="truncate">3. Riwayat & Arsip</span>
              </button>
            </div>

            {/* Group 2: Master Data & Admin (Dapat disembunyikan agar data tidak teredit secara tidak sengaja) */}
            {isAdminUI && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between px-2.5 mb-1.5">
                  <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    Master Data & Akun
                  </div>
                  <Tooltip content={showMasterDataMenu ? "Sembunyikan menu ini agar tidak terjadi pengeditan data" : "Tampilkan menu master data"}>
                    <button
                      onClick={toggleMasterDataMenu}
                      className="text-[10px] text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1 transition-colors px-1 py-0.5 rounded cursor-pointer"
                    >
                      {showMasterDataMenu ? (
                        <>
                          <EyeOff className="w-3 h-3 text-slate-400" />
                          <span>Sembunyikan</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3 text-blue-500" />
                          <span className="text-blue-600 dark:text-blue-400 font-medium">Buka Menu</span>
                        </>
                      )}
                    </button>
                  </Tooltip>
                </div>

                {showMasterDataMenu ? (
                  <div className="space-y-1">
                    <button
                      onClick={() => setActiveTab("pegawai")}
                      className={cn(
                        "w-full px-2.5 py-2 text-xs font-semibold flex items-center gap-2.5 rounded-lg transition-all duration-150 text-left",
                        activeTab === "pegawai"
                          ? "bg-blue-600 text-white shadow-xs"
                          : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                      )}
                    >
                      <Users className="w-4 h-4 shrink-0" />
                      <span className="truncate">Database Pegawai</span>
                    </button>
                    <button
                      onClick={() => setActiveTab("users")}
                      className={cn(
                        "w-full px-2.5 py-2 text-xs font-semibold flex items-center gap-2.5 rounded-lg transition-all duration-150 text-left",
                        activeTab === "users"
                          ? "bg-blue-600 text-white shadow-xs"
                          : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                      )}
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span className="truncate">Manajemen Pengguna</span>
                    </button>
                  </div>
                ) : (
                  <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1.5 truncate">
                      <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">Menu diedit disembunyikan</span>
                    </span>
                    <button
                      onClick={toggleMasterDataMenu}
                      className="text-blue-600 dark:text-blue-400 font-semibold hover:underline text-[10px] shrink-0 ml-1"
                    >
                      Buka
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Group 3: Alat Bantu */}
            <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider px-2.5 mb-1.5">
                Alat Cepat
              </div>
              <button
                onClick={() => setGlobalCalcOpen(true)}
                className="w-full px-2.5 py-2 text-xs font-medium flex items-center justify-between rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Kalkulator SPPD</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-slate-500">Alt+C</span>
              </button>

              <button
                onClick={() => setDriveSyncOpen(true)}
                className="w-full px-2.5 py-2 text-xs font-medium flex items-center justify-between rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <FolderSync className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Cloud Sync (Drive)</span>
                </div>
                {driveSyncState.isConnected ? (
                  <span className="w-2 h-2 rounded-full bg-emerald-500" title="Terhubung" />
                ) : (
                  <span className="text-[10px] text-slate-400">Offline</span>
                )}
              </button>
            </div>

            {/* Live Draft Summary Widget in Sidebar */}
            {(suratData.maksudPerjalanan || suratData.tempatTujuan || selectedEmployees.length > 0) && (
              <div className="pt-2">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 text-xs space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Draf Berjalan</span>
                    </span>
                    {activeHistoryId ? (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">Tersimpan</span>
                    ) : (
                      <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">Baru</span>
                    )}
                  </div>
                  <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate" title={suratData.maksudPerjalanan || "Surat Baru"}>
                    {suratData.maksudPerjalanan || "Draf Surat Tugas"}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 text-[10px]">
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 block">Tujuan:</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300 truncate block">
                        {suratData.tempatTujuan || "-"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 block">Pegawai:</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300 block">
                        {selectedEmployees.length} orang
                      </span>
                    </div>
                  </div>
                  {grandTotalBiaya > 0 && (
                    <div className="pt-1 flex items-center justify-between text-[11px] font-semibold border-t border-slate-200/40 dark:border-slate-700/40">
                      <span className="text-slate-500">Estimasi Biaya:</span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Rp {grandTotalBiaya.toLocaleString("id-ID")}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </nav>
          
          {/* User Footer Card */}
          <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-2">
            <div className="flex items-center gap-2.5 p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-2xs">
              <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 font-bold overflow-hidden bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-xs shadow-inner">
                {user?.email?.[0].toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{user?.email}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 capitalize">{role || 'User'}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={toggleTheme} variant="outline" size="sm" className="flex-1 justify-center h-8 text-xs border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5 mr-1.5 text-slate-500" /> : <Moon className="w-3.5 h-3.5 mr-1.5 text-slate-500" />}
                <span>{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
              </Button>
              <Tooltip content="Keluar Akun">
                <Button onClick={logout} variant="outline" size="sm" className="w-8 h-8 p-0 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
                  <LogOut className="w-3.5 h-3.5" />
                </Button>
              </Tooltip>
            </div>
          </div>
        </aside>
      ) : null}

      {/* MOBILE BOTTOM NAVIGATION */}
      <div className="md:hidden flex items-center justify-around border-t border-slate-200 dark:border-slate-800 py-2 px-2 bg-white dark:bg-slate-900 shrink-0 z-40 order-last shadow-lg">
        <button 
          onClick={() => setActiveTab("surat")} 
          className={cn("flex flex-col items-center gap-1 py-1 px-3 rounded-lg text-[11px] font-semibold transition-colors", 
            activeTab === "surat" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
        >
          <FileText className="w-4 h-4" />
          <span>Surat</span>
        </button>
        <button 
          onClick={() => setActiveTab("biaya")} 
          className={cn("flex flex-col items-center gap-1 py-1 px-3 rounded-lg text-[11px] font-semibold transition-colors", 
            activeTab === "biaya" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
        >
          <Banknote className="w-4 h-4" />
          <span>Biaya</span>
        </button>
        <button 
          onClick={() => setActiveTab("riwayat")} 
          className={cn("flex flex-col items-center gap-1 py-1 px-3 rounded-lg text-[11px] font-semibold transition-colors", 
            activeTab === "riwayat" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
        >
          <History className="w-4 h-4" />
          <span>Riwayat</span>
        </button>
        {isAdminUI && (
          <button 
            onClick={() => setActiveTab("pegawai")} 
            className={cn("flex flex-col items-center gap-1 py-1 px-3 rounded-lg text-[11px] font-semibold transition-colors", 
              activeTab === "pegawai" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
          >
            <Users className="w-4 h-4" />
            <span>Pegawai</span>
          </button>
        )}
        {isAdminUI && (
          <button 
            onClick={() => setActiveTab("users")} 
            className={cn("flex flex-col items-center gap-1 py-1 px-3 rounded-lg text-[11px] font-semibold transition-colors", 
              activeTab === "users" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Users</span>
          </button>
        )}
      </div>

      {/* MAIN CONTENT AREA */}
      <main className="w-full flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden">
        {/* DESKTOP TOP BAR WITH WORKFLOW STEPPER */}
        <header className="hidden md:flex h-14 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 items-center justify-between shrink-0 z-30 shadow-2xs">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={isSidebarOpen ? "Sembunyikan Menu Sidebar" : "Buka Menu Sidebar"}
            >
              {isSidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>

            {/* Interactive 3-Step Workflow Stepper */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setActiveTab("surat")}
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  activeTab === "surat"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80"
                )}
              >
                <span className={cn(
                  "w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold",
                  activeTab === "surat" ? "bg-white text-blue-600" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                )}>1</span>
                <span>Surat Tugas</span>
                {selectedEmployees.length > 0 && (
                  <span className={cn(
                    "text-[10px] px-1.5 py-0.2 rounded-full font-semibold",
                    activeTab === "surat" ? "bg-blue-500 text-white" : "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300"
                  )}>
                    {selectedEmployees.length} Pegawai
                  </span>
                )}
              </button>

              <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700" />

              <button
                onClick={() => setActiveTab("biaya")}
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  activeTab === "biaya"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80"
                )}
              >
                <span className={cn(
                  "w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold",
                  activeTab === "biaya" ? "bg-white text-blue-600" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                )}>2</span>
                <span>Rincian Biaya</span>
                {grandTotalBiaya > 0 && (
                  <span className={cn(
                    "text-[10px] px-1.5 py-0.2 rounded-full font-semibold",
                    activeTab === "biaya" ? "bg-blue-500 text-white" : "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300"
                  )}>
                    {grandTotalBiaya >= 1000000 ? `Rp ${(grandTotalBiaya / 1000000).toFixed(1)}jt` : `Rp ${(grandTotalBiaya / 1000).toFixed(0)}rb`}
                  </span>
                )}
              </button>

              <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700" />

              <button
                onClick={() => setActiveTab("riwayat")}
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  activeTab === "riwayat"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80"
                )}
              >
                <span className={cn(
                  "w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold",
                  activeTab === "riwayat" ? "bg-white text-blue-600" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                )}>3</span>
                <span>Riwayat & Arsip</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search Bar (Simultaneous Selected Employees & History Search) */}
            <GlobalSearchBar
              selectedEmployees={selectedEmployees}
              biayaMap={biayaMap}
              onNavigateToTab={(tab) => setActiveTab(tab)}
              onLoadHistory={handleLoadHistory}
              isMobileModalOpen={isMobileSearchOpen}
              onCloseMobileModal={() => setIsMobileSearchOpen(false)}
            />

            {/* Destination & Duration Quick Tag */}
            {suratData.tempatTujuan && (
              <div className="hidden 2xl:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/60">
                <MapPin className="w-3 h-3 text-blue-500 shrink-0" />
                <span className="max-w-[130px] truncate">{suratData.tempatTujuan}</span>
                {travelDays > 0 && <span className="text-slate-400">• {travelDays} Hari</span>}
              </div>
            )}

            <Tooltip content="Pencarian Cepat Pegawai & Riwayat (Ctrl+K)">
              <Button 
                onClick={() => setIsMobileSearchOpen(true)} 
                variant="outline" 
                size="sm" 
                className="md:hidden h-8 w-8 p-0 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800"
              >
                <Search className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              </Button>
            </Tooltip>

            <Tooltip content="Kalkulator Cepat SPPD (Alt+C)">
              <Button onClick={() => setGlobalCalcOpen(true)} variant="outline" size="sm" className="h-8 px-2.5 gap-1.5 text-xs text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800">
                <Calculator className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span className="hidden xl:inline font-medium">Kalkulator</span>
              </Button>
            </Tooltip>

            <Tooltip content="Sinkronisasi Cloud Google Drive (Multi-Device)">
              <Button 
                onClick={() => setDriveSyncOpen(true)} 
                variant="outline" 
                size="sm" 
                className={cn(
                  "h-8 px-2.5 gap-1.5 text-xs font-medium transition-colors border",
                  driveSyncState.isConnected 
                    ? "bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900/60 hover:bg-blue-100" 
                    : "text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-blue-300"
                )}
              >
                {driveSyncState.isSyncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                ) : (
                  <FolderSync className={cn("w-3.5 h-3.5", driveSyncState.isConnected ? "text-blue-600 dark:text-blue-400" : "text-slate-500")} />
                )}
                <span className="hidden xl:inline font-medium">Google Drive</span>
                {driveSyncState.isConnected && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 ring-2 ring-emerald-200 dark:ring-emerald-950" />
                )}
              </Button>
            </Tooltip>

            <Tooltip content="Mulai Surat Baru (Bersihkan Form)">
              <Button onClick={() => setResetConfirmOpen(true)} variant="outline" size="sm" className="h-8 px-2.5 gap-1.5 text-xs text-slate-700 dark:text-slate-300 border-dashed border-slate-300 dark:border-slate-700">
                <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden xl:inline font-medium">Surat Baru</span>
              </Button>
            </Tooltip>

            <Button onClick={toggleTheme} variant="ghost" size="sm" className="w-8 h-8 p-0 text-slate-500">
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
          </div>
        </header>

        {/* VIEW CONTAINER */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 pb-20 md:pb-6">
          <div className="w-full h-full max-w-7xl mx-auto flex flex-col min-h-0 relative">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className={`flex-1 min-h-0 flex flex-col w-full h-full ${activeTab === "pegawai" || activeTab === "riwayat" ? "overflow-hidden" : "overflow-y-auto"}`}
              >
                {activeTab === "pegawai" && isAdminUI && <TabPegawai role={role} email={user?.email || ""} />}
                
                {activeTab === "surat" && (
                  <TabSuratTugas 
                    suratData={suratData} 
                    setSuratData={setSuratData} 
                    selectedEmployees={selectedEmployees} 
                    setSelectedEmployees={setSelectedEmployees} 
                    biayaMap={biayaMap}
                    logoUrl={logoUrl}
                    role={role}
                    email={user?.email || ""}
                    onNavigateToBiaya={() => setActiveTab("biaya")}
                    onOpenCloudSync={() => setDriveSyncOpen(true)}
                  />
                )}
                
                {activeTab === "biaya" && (
                  <TabRincianBiaya 
                    suratData={suratData} 
                    selectedEmployees={selectedEmployees} 
                    biayaMap={biayaMap} 
                    setBiayaMap={setBiayaMap}
                    logoUrl={logoUrl}
                    setLogoUrl={setLogoUrl}
                    role={role}
                    email={user?.email || ""}
                    activeHistoryId={activeHistoryId}
                    setActiveHistoryId={setActiveHistoryId}
                    onNavigateToSurat={() => setActiveTab("surat")}
                  />
                )}

                {activeTab === "riwayat" && (
                  <TabRiwayat 
                    onLoadHistory={handleLoadHistory} 
                    role={role}
                    email={user?.email || ""}
                  />
                )}

                {activeTab === "users" && isAdminUI && (
                  <TabManajemenUser currentUserEmail={user?.email || ""} />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </main>

      <ConfirmDialog 
        isOpen={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={confirmReset}
        title="Buat Surat Baru?"
        description="Apakah Anda yakin ingin menghapus form data surat ini? Semua inputan pada form surat akan dibersihkan, tetapi pegawai di database Anda akan tetap aman."
        confirmText="Ya, Bersihkan"
        icon={<AlertTriangle className="w-10 h-10 text-orange-500 mb-4 mx-auto" />}
      />

      <CalculatorModal
        isOpen={globalCalcOpen}
        onClose={() => setGlobalCalcOpen(false)}
        onApply={(amount) => {
          if (navigator.clipboard) {
            navigator.clipboard.writeText(amount.toString());
          }
          toast.success("Hasil Perhitungan Disalin", {
            description: `Rp ${amount.toLocaleString("id-ID")} disalin ke clipboard.`
          });
        }}
        title="Kalkulator Cepat SPPD"
        subtitle="Alat bantu hitung biaya riil, uang harian, dan tiket dinas"
        travelDuration={0}
      />

      <GoogleDriveSyncModal
        open={driveSyncOpen}
        onOpenChange={setDriveSyncOpen}
        suratData={suratData}
        selectedEmployees={selectedEmployees}
        biayaMap={biayaMap}
        logoUrl={logoUrl}
        onLoadFromDrive={(data) => {
          setSuratData(data.suratData);
          setSelectedEmployees(data.selectedEmployees);
          setBiayaMap(data.biayaMap);
          setActiveHistoryId(null);
          setActiveTab("surat");
        }}
      />
    </div>
  );
}
