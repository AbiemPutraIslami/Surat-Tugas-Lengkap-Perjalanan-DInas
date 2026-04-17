/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState } from "react";
import { Users, FileText, Banknote, Navigation } from "lucide-react";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { TabPegawai } from "./components/TabPegawai";
import { TabSuratTugas } from "./components/TabSuratTugas";
import { TabRincianBiaya } from "./components/TabRincianBiaya";
import { cn } from "./lib/utils";
import { JEMBER_LOGO_BASE64 } from "./lib/logo-jember";

export default function App() {
  const [activeTab, setActiveTab] = useState<"pegawai" | "surat" | "biaya">("pegawai");

  // Shared State
  const [suratData, setSuratData] = useState<SuratData>({
    noSurat: "",
    tglSurat: new Date().toISOString().split("T")[0],
    maksudPerjalanan: "",
    tempatTujuan: "",
    tglBerangkat: "",
    tglKembali: "",
    pejabatPenandatangan: { nama: "", nip: "", jabatan: "" },
    bendahara: { nama: "", nip: "" }
  });
  
  const [selectedEmployees, setSelectedEmployees] = useState<Employee[]>([]);
  const [biayaMap, setBiayaMap] = useState<BiayaPegawaiMap>({});
  const [logoUrl, setLogoUrl] = useState<string>(JEMBER_LOGO_BASE64);

  return (
    <div className="min-h-screen bg-[#f5f7f9] font-sans text-slate-900 pb-20">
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
          </div>
        </div>
      </header>

      {/* TABS NAVIGATION */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav className="-mb-px flex space-x-6" aria-label="Tabs">
            <button
              onClick={() => setActiveTab("pegawai")}
              className={cn(
                "py-4 px-2 text-sm font-semibold flex items-center gap-2.5 border-b-2 transition-all duration-200",
                activeTab === "pegawai"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
              )}
            >
              <div className={cn("p-1.5 rounded-md transition-colors", activeTab === "pegawai" ? "bg-blue-100/50" : "bg-slate-100")}>
                <Users className="w-4 h-4" />
              </div>
              1. Database Pegawai
            </button>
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
              2. Generator Surat (Word)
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
              3. Generator Biaya (Excel)
            </button>
          </nav>
        </div>
      </div>

      {/* MAIN CONTENT AREA */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-in fade-in duration-500 slide-in-from-bottom-2">
        {activeTab === "pegawai" && <TabPegawai />}
        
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
      </main>
    </div>
  );
}
