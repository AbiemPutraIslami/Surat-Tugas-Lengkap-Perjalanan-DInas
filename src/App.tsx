/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState, useEffect } from "react";
import { Users, FileText, Banknote, Navigation, History, RefreshCw, PlusCircle, AlertTriangle } from "lucide-react";
import { SuratData, BiayaPegawaiMap, Employee } from "@/types";
import { TabSuratTugas } from "./components/TabSuratTugas";
import { TabRincianBiaya } from "./components/TabRincianBiaya";
import { TabRiwayat } from "./components/TabRiwayat";
import { cn } from "./lib/utils";
import { JEMBER_LOGO_BASE64 } from "./lib/logo-jember";
import { Toaster, toast } from "sonner";
import { Button, ConfirmDialog } from "./components/ui";
import { useAuth } from "./components/AuthProvider";
import { User, LogOut } from "lucide-react";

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
  const { user, login, logout, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<"surat" | "biaya" | "riwayat">(() => {
    let saved = localStorage.getItem("sppd_activeTab") as any;
    if (saved === "pegawai") saved = "surat";
    return saved || "surat";
  });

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

  const [logoUrl, setLogoUrl] = useState<string>(() => {
    const saved = localStorage.getItem("sppd_logoUrl");
    return saved || JEMBER_LOGO_BASE64;
  });

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Auto-Save feature to HistoryDB
  useEffect(() => {
    const performAutoSave = () => {
      if (selectedEmployees.length === 0 && !suratData.maksudPerjalanan) return;
      
      const title = `${suratData.maksudPerjalanan || "Draf Baru"} - ${suratData.tempatTujuan || "Tanpa Tujuan"}`;
      const historyItem = {
        id: "auto-save-draft",
        createdAt: new Date().toISOString(),
        title: title + " (Auto-Save)",
        suratData,
        selectedEmployees,
        biayaMap
      };

      const all = localStorage.getItem("sppd_history") 
        ? JSON.parse(localStorage.getItem("sppd_history")!) 
        : [];
      
      const existingIdx = all.findIndex((h: any) => h.id === "auto-save-draft");
      if (existingIdx > -1) {
        all[existingIdx] = historyItem;
      } else {
        all.unshift(historyItem);
      }
      localStorage.setItem("sppd_history", JSON.stringify(all));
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
    localStorage.setItem("sppd_logoUrl", logoUrl);
  }, [logoUrl]);

  return (
    <div className="min-h-screen bg-[#f5f7f9] font-sans text-slate-900 pb-20">
      <Toaster position="top-right" richColors closeButton />
      {/* HEADER */}
      <header className="bg-slate-900 text-white shadow-lg shadow-slate-900/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex h-[72px] items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="bg-blue-600/20 p-2.5 rounded-xl border border-blue-500/30 text-blue-400">
                <Navigation className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-white leading-tight">Sistem Administrasi Perjalanan Dinas</h1>
                <p className="text-[13px] text-slate-400 font-medium">Otomasi Surat Tugas & Laporan Biaya • V1.0</p>
              </div>
            </div>
            {!loading && (
              <div className="flex items-center gap-4">
                {user ? (
                  <div className="flex items-center gap-4">
                    <div className="flex flex-col text-right">
                      <span className="text-sm font-medium leading-none">{user.displayName}</span>
                      <span className="text-xs text-slate-400 mt-1">{user.email}</span>
                    </div>
                    {user.photoURL ? (
                      <img src={user.photoURL} alt="Avatar" className="w-9 h-9 rounded-full border border-slate-700" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center">
                        <User className="w-4 h-4 text-slate-400" />
                      </div>
                    )}
                    <button onClick={logout} className="ml-2 flex items-center justify-center w-9 h-9 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white transition-colors" title="Log out">
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <Button onClick={login} variant="outline" className="border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800">
                    Otorisasi Google
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* TABS NAVIGATION */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="-mb-px flex justify-between items-center" aria-label="Tabs">
            <div className="flex space-x-6">
              <button
                onClick={() => setActiveTab("surat")}
                className={cn(
                  "py-4 px-2 text-sm font-semibold flex items-center gap-2.5 border-b-2 transition-all duration-200",
                  activeTab === "surat"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
                )}
              >
                <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "surat" ? "bg-blue-100/50" : "bg-slate-100")}>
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
                    : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
                )}
              >
                <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "biaya" ? "bg-blue-100/50" : "bg-slate-100")}>
                  <Banknote className="w-4 h-4" />
                </div>
                2. Generator Biaya (Excel)
              </button>
              <button
                onClick={() => setActiveTab("riwayat")}
                className={cn(
                  "py-4 px-2 text-sm font-semibold flex items-center gap-2.5 border-b-2 transition-all duration-200",
                  activeTab === "riwayat"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
                )}
              >
                <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "riwayat" ? "bg-blue-100/50" : "bg-slate-100")}>
                  <History className="w-4 h-4" />
                </div>
                Riwayat
              </button>
            </div>
            
            <div className="flex items-center">
              <Button onClick={() => setResetConfirmOpen(true)} variant="outline" size="sm" className="gap-2 text-slate-600 border-slate-300 hover:bg-slate-50 hover:text-slate-900 border-dashed">
                <RefreshCw className="w-4 h-4"/>
                Clear & Buat Baru
              </Button>
            </div>
          </nav>
        </div>
      </div>

      {/* MAIN CONTENT AREA */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-in fade-in duration-500 slide-in-from-bottom-2">
        {activeTab === "surat" && (
          <TabSuratTugas 
            suratData={suratData} 
            setSuratData={setSuratData} 
            selectedEmployees={selectedEmployees} 
            setSelectedEmployees={setSelectedEmployees} 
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
          />
        )}

        {activeTab === "riwayat" && (
          <TabRiwayat 
            onLoadHistory={(surat, emps, biaya) => {
              setSuratData(surat);
              setSelectedEmployees(emps);
              setBiayaMap(biaya);
              setActiveTab("biaya");
            }} 
          />
        )}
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
