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
import { cn } from "./lib/utils";
import { JEMBER_LOGO_BASE64 } from "./lib/logo-jember";
import { Toaster, toast } from "sonner";
import { Button, ConfirmDialog, Tooltip } from "./components/ui";
import { EmployeeDB, HistoryDB } from "@/lib/database";
import { LogOut, Building2, Bell, Search, Sun, Moon } from "lucide-react";
import { useAuth } from "./lib/AuthContext";
import { motion, AnimatePresence } from "motion/react";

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
    nama: "Regar Jeane Dealen Nangka, S.STP., M.Si.", 
    nip: "19830111 200112 1 002", 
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
      try { return JSON.parse(saved); } catch (e) {}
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
        await HistoryDB.update(activeHistoryId, historyItem);
      } else {
        await HistoryDB.add(historyItem);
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
        }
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
    <div className="fixed inset-0 flex flex-col bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 overflow-hidden">
      <Toaster position="top-right" richColors closeButton />
      {/* UNIFIED HEADER & TABS */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40 shadow-sm shrink-0">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:h-[72px] items-center justify-between gap-4 md:gap-0 pt-4 md:pt-0">
            {/* Logo/Brand */}
            <div className="flex items-center justify-between w-full md:w-auto shrink-0">
              <div className="flex items-center gap-3">
                <div className="bg-blue-600 text-white p-2.5 rounded-xl shadow-sm">
                  <Navigation className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-[15px] font-bold tracking-tight text-slate-800 dark:text-white leading-tight">SPPD Satria</h1>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Sistem Perjalanan Dinas</p>
                </div>
              </div>
              {/* Mobile Actions Right */}
              <div className="flex items-center gap-2 md:hidden">
                <Button onClick={toggleTheme} variant="ghost" size="sm" className="w-8 h-8 p-0 text-slate-500">
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </Button>
                <Button onClick={logout} variant="outline" size="sm" className="h-8 px-2">
                  <LogOut className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Desktop Tabs */}
            <nav className="hidden md:flex items-center gap-1.5 px-2">
              <button
                onClick={() => setActiveTab("surat")}
                className={cn(
                  "px-3 py-2 text-[13px] font-semibold flex items-center gap-2 rounded-lg transition-colors duration-200",
                  activeTab === "surat"
                    ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                    : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <FileText className="w-4 h-4" /> Surat Tugas
              </button>
              <button
                onClick={() => setActiveTab("biaya")}
                className={cn(
                  "px-3 py-2 text-[13px] font-semibold flex items-center gap-2 rounded-lg transition-colors duration-200",
                  activeTab === "biaya"
                    ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                    : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <Banknote className="w-4 h-4" /> Rincian Biaya
              </button>
              {isAdminUI && (
                <button
                  onClick={() => setActiveTab("pegawai")}
                  className={cn(
                    "px-3 py-2 text-[13px] font-semibold flex items-center gap-2 rounded-lg transition-colors duration-200",
                    activeTab === "pegawai"
                      ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                      : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-800 dark:hover:text-slate-200"
                  )}
                >
                  <Users className="w-4 h-4" /> Database Pegawai
                </button>
              )}
              <button
                onClick={() => setActiveTab("riwayat")}
                className={cn(
                  "px-3 py-2 text-[13px] font-semibold flex items-center gap-2 rounded-lg transition-colors duration-200",
                  activeTab === "riwayat"
                    ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                    : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <History className="w-4 h-4" /> Riwayat
              </button>
              {isAdminUI && (
                <button
                  onClick={() => setActiveTab("users")}
                  className={cn(
                    "px-3 py-2 text-[13px] font-semibold flex items-center gap-2 rounded-lg transition-colors duration-200",
                    activeTab === "users"
                      ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                      : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-800 dark:hover:text-slate-200"
                  )}
                >
                  <ShieldCheck className="w-4 h-4" /> Manajemen User
                </button>
              )}
            </nav>

            {/* Desktop Actions */}
            <div className="hidden md:flex items-center gap-2 shrink-0">
               <Tooltip content="Bersihkan semua form dan mulai membuat surat baru">
                <Button onClick={() => setResetConfirmOpen(true)} variant="outline" size="sm" className="w-9 h-9 p-0 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300 border-dashed border-slate-300 dark:border-slate-700">
                  <RefreshCw className="w-4 h-4"/>
                </Button>
               </Tooltip>
               <span className="text-[12px] text-slate-500 dark:text-slate-400 font-medium px-2 max-w-[140px] truncate hidden lg:inline-block">
                 {user?.email}
               </span>
               <div className="w-px h-5 bg-slate-200 dark:bg-slate-800 mx-1"></div>
               <Button onClick={toggleTheme} variant="ghost" size="sm" className="w-9 h-9 p-0 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300">
                 {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
               </Button>
               <Button onClick={logout} variant="outline" size="sm" className="h-9 px-3 gap-2 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
                 <LogOut className="w-4 h-4" /> 
                 <span className="text-[13px]">Keluar</span>
               </Button>
            </div>
          </div>
          
          {/* Mobile Tabs Container */}
          <div className="md:hidden flex overflow-x-auto hide-scrollbar border-t border-slate-100 dark:border-slate-800 py-2 mt-3 -mx-4 px-4 gap-2">
            <button
               onClick={() => setResetConfirmOpen(true)}
               className="p-2 shrink-0 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 mr-1"
            >
              <RefreshCw className="w-4 h-4"/>
            </button>
            <button onClick={() => setActiveTab("surat")} className={cn("px-3 py-2 text-xs font-semibold flex items-center gap-1.5 rounded-lg shrink-0", activeTab === "surat" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
              <FileText className="w-3.5 h-3.5" /> Surat Tugas
            </button>
            <button onClick={() => setActiveTab("biaya")} className={cn("px-3 py-2 text-xs font-semibold flex items-center gap-1.5 rounded-lg shrink-0", activeTab === "biaya" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
              <Banknote className="w-3.5 h-3.5" /> Biaya
            </button>
            {isAdminUI && (
              <button onClick={() => setActiveTab("pegawai")} className={cn("px-3 py-2 text-xs font-semibold flex items-center gap-1.5 rounded-lg shrink-0", activeTab === "pegawai" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
                <Users className="w-3.5 h-3.5" /> Pegawai
              </button>
            )}
            <button onClick={() => setActiveTab("riwayat")} className={cn("px-3 py-2 text-xs font-semibold flex items-center gap-1.5 rounded-lg shrink-0", activeTab === "riwayat" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
              <History className="w-3.5 h-3.5" /> Riwayat
            </button>
            {isAdminUI && (
              <button onClick={() => setActiveTab("users")} className={cn("px-3 py-2 text-xs font-semibold flex items-center gap-1.5 rounded-lg shrink-0", activeTab === "users" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400")}>
                <ShieldCheck className="w-3.5 h-3.5" /> Users
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <main className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 relative flex-1 min-h-0 flex flex-col">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 15, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -15, filter: 'blur(4px)' }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className={`flex-1 min-h-0 flex flex-col ${activeTab === "pegawai" || activeTab === "riwayat" ? "overflow-hidden" : "overflow-y-auto"}`}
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
    </div>
  );
}
