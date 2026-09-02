/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState, useEffect } from "react";
import { Users, FileText, Banknote, Navigation, History, RefreshCw, AlertTriangle, ShieldCheck } from "lucide-react";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { TabPegawai } from "./components/TabPegawai";
import { TabSuratTugas } from "./components/TabSuratTugas";
import { TabRincianBiaya } from "./components/TabRincianBiaya";
import { TabRiwayat } from "./components/TabRiwayat";
import { TabManajemenUser } from "./components/TabManajemenUser";
import { cn, getPenggunaAnggaran } from "./lib/utils";
import { JEMBER_LOGO_BASE64 } from "./lib/logo-jember";
import { Toaster, toast } from "sonner";
import { Button, ConfirmDialog, Tooltip } from "./components/ui";
import { EmployeeDB, HistoryDB } from "@/lib/database";
import { LogOut, Building2, Bell, Search, Sun, Moon, Calculator } from "lucide-react";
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

  const [activeTab, setActiveTab] = useState<"pegawai" | "surat" | "biaya" | "riwayat" | "users">(() => {
    return (localStorage.getItem("sppd_activeTab") as any) || "surat";
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [globalCalcOpen, setGlobalCalcOpen] = useState(false);

  const isBootstrappedAdmin = user?.email === 'abiemputra1@gmail.com' || user?.email === 'admin@sppd.local' || user?.email === 'superadmin@sppd.local';
  const isAdminUI = role === "admin" || isBootstrappedAdmin;
  
  // Ensure unauthorized users cannot stay on access restricted tabs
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

  // Auto-Save feature to HistoryDB
  const handleManualSave = async () => {
    if (selectedEmployees.length === 0 && !suratData.maksudPerjalanan) {
      toast.error("Tidak ada data untuk disimpan");
      return;
    }
    
    const hasInvalidBiaya = Object.values(biayaMap).some((items: any) => items.some((item: any) => item.jumlah <= 0));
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
      if (activeHistoryId && activeHistoryId !== "auto-save-draft") {
        await HistoryDB.update(activeHistoryId, historyItem, user?.email || undefined);
      } else {
        await HistoryDB.add(historyItem, user?.email || undefined);
        setActiveHistoryId(historyItem.id);
      }
      toast.success("Draf berhasil disimpan", {
        description: title
      });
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
          case 'k':
            e.preventDefault();
            setGlobalCalcOpen(prev => !prev);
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
      if (selectedEmployees.length === 0 && !suratData.maksudPerjalanan) return;
      
      const hasInvalidBiaya = Object.values(biayaMap).some((items: any) => items.some((item: any) => item.jumlah <= 0));
      if (hasInvalidBiaya) return;

      const title = `${suratData.maksudPerjalanan || "Draf Baru"} - ${suratData.tempatTujuan || "Tanpa Tujuan"}`;
      const historyItem = {
        id: "auto-save-draft",
        createdAt: new Date().toISOString(),
        title: title + " (Auto-Save)",
        suratData,
        selectedEmployees,
        biayaMap
      };

      HistoryDB.add(historyItem).catch(console.error);
    };

    // Auto-save every 30 seconds
    const intervalId = setInterval(performAutoSave, 30000);

    // Auto-save after 3 seconds of inactivity (significant interaction)
    const timeoutId = setTimeout(performAutoSave, 3000);

    return () => {
      clearInterval(intervalId);
      clearTimeout(timeoutId);
    };
  }, [suratData, selectedEmployees, biayaMap]);

  const confirmReset = () => {
    setSuratData({ ...emptySuratData });
    setSelectedEmployees([]);
    setBiayaMap({});
    setActiveHistoryId(null);
    setActiveTab("surat");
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

  return (
    <div className="fixed inset-0 flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 overflow-hidden">
      <Toaster position="top-right" richColors closeButton />
      
      {/* MOBILE HEADER */}
      <header className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0 z-40 p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-blue-600 text-white p-2 rounded-xl shadow-sm">
            <Navigation className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-800 dark:text-white leading-tight">SPPD Satria</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Tooltip content="Kalkulator Cepat (Alt+C)">
            <Button onClick={() => setGlobalCalcOpen(true)} variant="outline" size="sm" className="w-8 h-8 p-0 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800">
              <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </Button>
          </Tooltip>
          <Tooltip content="Bersihkan Form">
            <Button onClick={() => setResetConfirmOpen(true)} variant="outline" size="sm" className="w-8 h-8 p-0 text-slate-500 border-dashed border-slate-300 dark:border-slate-700">
              <RefreshCw className="w-4 h-4"/>
            </Button>
          </Tooltip>
          <Button onClick={toggleTheme} variant="ghost" size="sm" className="w-8 h-8 p-0 text-slate-500">
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>
          <Button onClick={logout} variant="outline" size="sm" className="w-8 h-8 p-0 text-slate-500 border-slate-200 dark:border-slate-800">
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </header>

      {/* DESKTOP SIDEBAR */}
      {isSidebarOpen ? (
        <aside className="hidden md:flex flex-col w-[260px] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 z-40 shadow-[4px_0_24px_-12px_rgba(0,0,0,0.1)] dark:shadow-none transition-all duration-300">
          <div className="p-5 border-b border-slate-100 dark:border-slate-800 relative">
            <div className="flex items-center gap-3 mb-6">
              <div className="bg-blue-600 text-white p-2.5 rounded-xl shadow-sm ring-4 ring-blue-50 dark:ring-blue-900/20">
                <Navigation className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-800 dark:text-white leading-tight">SPPD Satria</h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium tracking-wide uppercase mt-0.5">Sistem Dinas</p>
              </div>
            </div>

            <Button onClick={() => setIsSidebarOpen(false)} variant="ghost" size="sm" className="absolute top-4 right-4 w-8 h-8 p-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><path d="M9 3v18"/><path d="m14 9-3 3 3 3"/></svg>
            </Button>

            <Button onClick={() => setResetConfirmOpen(true)} variant="outline" className="w-full justify-start gap-2 h-10 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
              <RefreshCw className="w-4 h-4 text-slate-500" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Buat Surat Baru</span>
            </Button>
          </div>

          {/* nav content... */}
          <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-1">
          <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3 px-3">Menu Utama</div>
          <button
            onClick={() => setActiveTab("surat")}
            className={cn(
              "w-full px-3 py-2.5 text-sm font-semibold flex items-center gap-3 rounded-lg transition-all duration-200 text-left",
              activeTab === "surat"
                ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200"
            )}
          >
            <FileText className={cn("w-4 h-4", activeTab === "surat" && "fill-blue-100 dark:fill-blue-900/50")} /> Surat Tugas
          </button>
          <button
            onClick={() => setActiveTab("biaya")}
            className={cn(
              "w-full px-3 py-2.5 text-sm font-semibold flex items-center gap-3 rounded-lg transition-all duration-200 text-left",
              activeTab === "biaya"
                ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200"
            )}
          >
            <Banknote className={cn("w-4 h-4", activeTab === "biaya" && "fill-blue-100 dark:fill-blue-900/50")} /> Rincian Biaya
          </button>
          
          <div className="pt-2">
            <button
              onClick={() => setGlobalCalcOpen(true)}
              className="w-full px-3 py-2 text-xs font-medium flex items-center justify-between rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <Calculator className="w-4 h-4 text-blue-500" />
                <span>Kalkulator Cepat</span>
              </div>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-slate-500">Alt+C</span>
            </button>
          </div>
          
          <div className="pt-4 pb-2">
            <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3 px-3">Data Pokok</div>
          </div>
          
          {isAdminUI && (
            <button
              onClick={() => setActiveTab("pegawai")}
              className={cn(
                "w-full px-3 py-2.5 text-sm font-semibold flex items-center gap-3 rounded-lg transition-all duration-200 text-left",
                activeTab === "pegawai"
                  ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200"
              )}
            >
              <Users className={cn("w-4 h-4", activeTab === "pegawai" && "fill-blue-100 dark:fill-blue-900/50")} /> Pegawai DB
            </button>
          )}
          <button
            onClick={() => setActiveTab("riwayat")}
            className={cn(
               "w-full px-3 py-2.5 text-sm font-semibold flex items-center gap-3 rounded-lg transition-all duration-200 text-left",
              activeTab === "riwayat"
                ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200"
            )}
          >
            <History className={cn("w-4 h-4", activeTab === "riwayat" && "fill-blue-100 dark:fill-blue-900/50")} /> Riwayat
          </button>
          
          {isAdminUI && (
             <div className="pt-4 pb-2">
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3 px-3">Sistem</div>
                <button
                  onClick={() => setActiveTab("users")}
                  className={cn(
                     "w-full px-3 py-2.5 text-sm font-semibold flex items-center gap-3 rounded-lg transition-all duration-200 text-left",
                    activeTab === "users"
                      ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-200"
                  )}
                >
                  <ShieldCheck className={cn("w-4 h-4", activeTab === "users" && "fill-blue-100 dark:fill-blue-900/50")} /> Manajemen User
                </button>
             </div>
          )}
        </nav>
        
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm mb-3">
                <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 font-bold overflow-hidden bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-inner">
                   {user?.email?.[0].toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                   <div className="text-[13px] font-bold text-slate-800 dark:text-slate-200 truncate">{user?.email}</div>
                   <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 capitalize">{role || 'User'}</div>
                </div>
            </div>
            <div className="flex items-center gap-2">
                <Button onClick={toggleTheme} variant="outline" size="sm" className="flex-1 justify-center h-9 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                  {theme === 'dark' ? <Sun className="w-4 h-4 mr-2 text-slate-500" /> : <Moon className="w-4 h-4 mr-2 text-slate-500" />}
                  <span className="text-xs text-slate-600 dark:text-slate-300">{theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
                </Button>
                <Button onClick={logout} variant="outline" size="sm" className="w-9 h-9 p-0 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 dark:hover:text-red-400 dark:hover:border-red-900/50 transition-colors">
                  <LogOut className="w-4 h-4" />
                </Button>
            </div>
        </div>
      </aside>
      ) : null}

      {/* MOBILE BOTTOM NAVIGATION */}
      <div className="md:hidden flex overflow-x-auto hide-scrollbar border-t border-slate-200 dark:border-slate-800 py-3 px-4 gap-2 bg-white dark:bg-slate-900 shrink-0 z-40 order-last">
        <button onClick={() => setActiveTab("surat")} className={cn("px-4 py-2 text-xs font-semibold flex items-center gap-2 rounded-full shrink-0 transition-colors", activeTab === "surat" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
          <FileText className="w-4 h-4" /> Surat
        </button>
        <button onClick={() => setActiveTab("biaya")} className={cn("px-4 py-2 text-xs font-semibold flex items-center gap-2 rounded-full shrink-0 transition-colors", activeTab === "biaya" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
          <Banknote className="w-4 h-4" /> Biaya
        </button>
        {isAdminUI && (
          <button onClick={() => setActiveTab("pegawai")} className={cn("px-4 py-2 text-xs font-semibold flex items-center gap-2 rounded-full shrink-0 transition-colors", activeTab === "pegawai" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
            <Users className="w-4 h-4" /> Pegawai
          </button>
        )}
        <button onClick={() => setActiveTab("riwayat")} className={cn("px-4 py-2 text-xs font-semibold flex items-center gap-2 rounded-full shrink-0 transition-colors", activeTab === "riwayat" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
          <History className="w-4 h-4" /> Riwayat
        </button>
        {isAdminUI && (
          <button onClick={() => setActiveTab("users")} className={cn("px-4 py-2 text-xs font-semibold flex items-center gap-2 rounded-full shrink-0 transition-colors", activeTab === "users" ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
            <ShieldCheck className="w-4 h-4" /> Users
          </button>
        )}
      </div>

      {/* MAIN CONTENT AREA */}
      <main className="w-full flex-1 relative min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950 px-4 sm:px-6 lg:px-8 py-6 pb-20 md:pb-6 overflow-y-auto overflow-x-hidden p-0 m-0">
        
        {/* DESKTOP SIDEBAR TOGGLE (When collapsed) */}
        {!isSidebarOpen && (
          <div className="hidden md:block absolute top-6 left-6 z-50">
            <Button onClick={() => setIsSidebarOpen(true)} variant="outline" size="sm" className="h-10 px-3 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-2">
              <Navigation className="w-4 h-4 text-blue-600" />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Buka Menu</span>
            </Button>
          </div>
        )}

        <div className="w-full h-full max-w-7xl mx-auto flex flex-col min-h-0 relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 15, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -15, filter: 'blur(8px)' }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
              className={`flex-1 min-h-0 flex flex-col w-full h-full ${activeTab === "pegawai" || activeTab === "riwayat" ? "overflow-hidden" : "overflow-y-auto"}`}
            >
              {activeTab === "pegawai" && isAdminUI && <TabPegawai role={role} email={user?.email || ""} />}
              
              {activeTab === "surat" && (
                <TabSuratTugas 
                  suratData={suratData} 
                  setSuratData={setSuratData} 
                  selectedEmployees={selectedEmployees} 
                  setSelectedEmployees={setSelectedEmployees} 
                  role={role}
                  email={user?.email || ""}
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
                />
              )}

              {activeTab === "riwayat" && (
                <TabRiwayat 
                  onLoadHistory={(surat, emps, biaya, id) => {
                    setSuratData(surat);
                    setSelectedEmployees(emps);
                    setBiayaMap(biaya);
                    setActiveHistoryId(id || null);
                    setActiveTab("biaya");
                  }} 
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
    </div>
  );
}
