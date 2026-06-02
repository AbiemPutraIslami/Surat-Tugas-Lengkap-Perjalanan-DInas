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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 pb-20">
      <Toaster position="top-right" richColors closeButton />
      {/* HEADER */}
      <header className="bg-slate-900 text-white shadow-lg shadow-slate-900/10">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex h-[72px] items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="bg-blue-600/20 p-2.5 rounded-xl border border-blue-500/30 text-blue-400">
                <Navigation className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-white leading-tight">Sistem Administrasi Perjalanan Dinas</h1>
                <p className="text-[13px] text-slate-400 dark:text-slate-400 font-medium">Otomasi Surat Tugas & Laporan Biaya • V1.0</p>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
               <span className="text-sm text-slate-300 hidden md:inline-block">
                 {user?.email} 
                 {role === 'admin' && <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-900/50 text-blue-200 border border-blue-800">Admin</span>}
                 {role === 'user' && <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">User</span>}
               </span>
               <Button onClick={toggleTheme} variant="outline" size="sm" className="bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white h-9 w-9 p-0 rounded-full flex items-center justify-center">
                 {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-blue-200" />}
               </Button>
               <Button onClick={logout} variant="outline" size="sm" className="bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white h-9 px-3">
                 <LogOut className="w-4 h-4 mr-2" />
                 Keluar
               </Button>
            </div>
          </div>
        </div>
      </header>

      {/* TABS NAVIGATION */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-40 shadow-sm">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="-mb-px flex justify-between items-center overflow-x-auto hide-scrollbar" aria-label="Tabs">
            <div className="flex space-x-4 sm:space-x-6 min-w-max px-1">
              <button
                onClick={() => setActiveTab("surat")}
                className={cn(
                  "py-4 px-2 text-sm font-semibold flex items-center gap-2.5 border-b-2 transition-all duration-200",
                  activeTab === "surat"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:border-slate-700 hover:text-slate-800 dark:text-slate-200"
                )}
              >
                <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "surat" ? "bg-blue-100 dark:bg-blue-900/50" : "bg-slate-100 dark:bg-slate-800")}>
                  <FileText className="w-4 h-4" />
                </div>
                1. Generator Surat (Word)
              </button>
              <button
                onClick={() => setActiveTab("biaya")}
                className={cn(
                  "py-4 px-2 text-sm font-semibold flex items-center gap-2.5 border-b-2 transition-all duration-200",
                  activeTab === "biaya"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:border-slate-700 hover:text-slate-800 dark:text-slate-200"
                )}
              >
                <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "biaya" ? "bg-blue-100 dark:bg-blue-900/50" : "bg-slate-100 dark:bg-slate-800")}>
                  <Banknote className="w-4 h-4" />
                </div>
                2. Generator Biaya (Excel)
              </button>
              {isAdminUI && (
                <button
                  onClick={() => setActiveTab("pegawai")}
                  className={cn(
                    "py-4 px-2 text-sm font-semibold flex items-center gap-2.5 border-b-2 transition-all duration-200",
                    activeTab === "pegawai"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:border-slate-700 hover:text-slate-800 dark:text-slate-200"
                  )}
                >
                  <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "pegawai" ? "bg-blue-100 dark:bg-blue-900/50" : "bg-slate-100 dark:bg-slate-800")}>
                    <Users className="w-4 h-4" />
                  </div>
                  3. Database Pegawai
                </button>
              )}
              <button
                onClick={() => setActiveTab("riwayat")}
                className={cn(
                  "py-4 px-2 text-sm font-semibold flex items-center gap-2.5 border-b-2 transition-all duration-200",
                  activeTab === "riwayat"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:border-slate-700 hover:text-slate-800 dark:text-slate-200"
                )}
              >
                <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "riwayat" ? "bg-blue-100 dark:bg-blue-900/50" : "bg-slate-100 dark:bg-slate-800")}>
                  <History className="w-4 h-4" />
                </div>
                Riwayat
              </button>
              {isAdminUI && (
                <button
                  onClick={() => setActiveTab("users")}
                  className={cn(
                    "py-4 px-2 text-sm font-semibold flex items-center gap-2.5 border-b-2 transition-all duration-200",
                    activeTab === "users"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:border-slate-700 hover:text-slate-800 dark:text-slate-200"
                  )}
                >
                  <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "users" ? "bg-blue-100 dark:bg-blue-900/50" : "bg-slate-100 dark:bg-slate-800")}>
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  Manajemen User
                </button>
              )}
            </div>
            
            <div className="flex items-center pl-4 shrink-0 sticky right-0 bg-white dark:bg-slate-900 shadow-[-8px_0_10px_rgba(255,255,255,1)] dark:shadow-[-8px_0_10px_rgba(15,23,42,1)] py-2 z-10 hidden sm:flex">
              <Tooltip content="Bersihkan semua form dan mulai membuat surat baru dari awal">
                <Button onClick={() => setResetConfirmOpen(true)} variant="outline" size="sm" className="gap-2 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:text-slate-100 border-dashed">
                  <RefreshCw className="w-4 h-4"/>
                  <span className="hidden md:inline">Clear & Buat Baru</span>
                </Button>
              </Tooltip>
            </div>
            
            {/* Mobile Reset Button */}
            <div className="flex items-center pl-2 shrink-0 sm:hidden">
              <Button onClick={() => setResetConfirmOpen(true)} variant="outline" size="sm" className="w-9 h-9 p-0 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:text-slate-100 border-dashed flex-shrink-0">
                <RefreshCw className="w-4 h-4"/>
              </Button>
            </div>
          </nav>
        </div>
      </div>

      {/* MAIN CONTENT AREA */}
      <main className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 relative">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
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
