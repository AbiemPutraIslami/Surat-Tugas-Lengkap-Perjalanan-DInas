/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState, useEffect } from "react";
import { 
  Users, FileText, Banknote, History, RefreshCw, AlertTriangle, 
  ShieldCheck, LogOut, Calculator, 
  PanelLeftClose, PanelLeftOpen, Save
} from "lucide-react";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { TabPegawai } from "./components/TabPegawai";
import { TabSuratTugas } from "./components/TabSuratTugas";
import { TabRincianBiaya } from "./components/TabRincianBiaya";
import { TabRiwayat } from "./components/TabRiwayat";
import { TabManajemenUser } from "./components/TabManajemenUser";
import { cn, getPenggunaAnggaran, getPPTK, calculateDuration } from "./lib/utils";
import { KOMINFO_LOGO_BASE64 } from "./lib/logo-kominfo";
import { JEMBER_LOGO_BASE64 } from "./lib/logo-jember";
import { toast } from "sonner";
import { Button, ConfirmDialog, Tooltip } from "./components/ui";
import { EmployeeDB, HistoryDB, DraftDB } from "@/lib/database";
import { verifyAndLogEmployeeDatabaseIntegrity } from "./lib/employee-integrity";
import { useAuth } from "./lib/AuthContext";
import { CalculatorModal } from "./components/CalculatorModal";

function createEmptySuratData(): SuratData {
  const today = new Date().toISOString().split("T")[0];
  const defaultPPTK = getPPTK(today);
  return {
    noSurat: "",
    tglSurat: today,
    asalSurat: "",
    noSuratAsal: "",
    maksudPerjalanan: "",
    tempat: "",
    tempatTujuan: "",
    tglBerangkat: "",
    tglKembali: "",
    pejabatPenandatangan: { 
      nama: "Akhmad Helmi Luqman, S.Sos., M.M", 
      nip: "19760507 199602 1 004", 
      jabatan: "Pengguna Anggaran" 
    },
    bendahara: { 
      nama: "Prasetyo Aji Siswoyo, S.Kom.", 
      nip: "19840421 201903 1 005" 
    },
    pptk: {
      nama: defaultPPTK.nama,
      nip: defaultPPTK.nip,
      pangkat: defaultPPTK.pangkat,
      jabatan: defaultPPTK.jabatan
    }
  };
}

  export default function App() {
  const { user, role, logout } = useAuth();

  // Enforce clean light mode
  useEffect(() => {
    try {
      localStorage.removeItem("sppd_theme");
      document.documentElement.classList.remove("dark");
    } catch (e) {}
  }, []);

  // Validasi & verifikasi integritas database pegawai terhadap localStorage saat aplikasi dimuat/reload
  useEffect(() => {
    // Pastikan data 90 pegawai otomatis disinkronkan jika belum pernah dimigrasikan dan localStorage masih kosong
    const vercelMigrated = localStorage.getItem("sppd_employees_vercel_synced_v1");
    if (!vercelMigrated) {
      let hasExistingEmployees = false;
      try {
        const raw = localStorage.getItem("sppd_employees");
        if (raw) {
          const parsed = JSON.parse(raw);
          hasExistingEmployees = Array.isArray(parsed) && parsed.length > 0;
        }
      } catch (e) {}

      if (!hasExistingEmployees && (EmployeeDB as any).resetToVercelDatabase) {
        (EmployeeDB as any).resetToVercelDatabase();
      }
      localStorage.setItem("sppd_employees_vercel_synced_v1", "true");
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

    // Migrasi nama pejabat Akhmad Helmi Luqman, S.Sos -> S.Sos., M.M pada cache localStorage
    try {
      const rawEmps = localStorage.getItem("sppd_employees");
      if (rawEmps && rawEmps.includes("Akhmad Helmi Luqman, S.Sos\"")) {
        const parsedEmps = JSON.parse(rawEmps);
        if (Array.isArray(parsedEmps)) {
          const updatedEmps = parsedEmps.map((emp: Employee) =>
            emp.nama === "Akhmad Helmi Luqman, S.Sos"
              ? { ...emp, nama: "Akhmad Helmi Luqman, S.Sos., M.M" }
              : emp
          );
          localStorage.setItem("sppd_employees", JSON.stringify(updatedEmps));
        }
      }
    } catch (e) {}
  }, []);

  const [activeTab, setActiveTab] = useState<"pegawai" | "surat" | "biaya" | "riwayat" | "users">(() => {
    return (localStorage.getItem("sppd_activeTab") as any) || "surat";
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [globalCalcOpen, setGlobalCalcOpen] = useState(false);

  const isBootstrappedAdmin = user?.email === 'abiemputra1@gmail.com' || user?.email === 'admin@sppd.local' || user?.email === 'superadmin@sppd.local';
  const isAdminUI = role === "admin" || isBootstrappedAdmin;

  // Ensure unauthorized users cannot stay on restricted tabs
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
        const tglPA = parsed.tglBerangkat || parsed.tglSurat || new Date().toISOString().split("T")[0];
        if (parsed?.pejabatPenandatangan?.nama === "Regar Jeane Dealen Nangka, S.STP., M.Si.") {
          const defaultPA = getPenggunaAnggaran(tglPA);
          parsed.pejabatPenandatangan = {
            nama: defaultPA.nama,
            nip: defaultPA.nip,
            jabatan: "Pengguna Anggaran"
          };
        } else if (parsed?.pejabatPenandatangan?.nama === "Akhmad Helmi Luqman, S.Sos") {
          parsed.pejabatPenandatangan.nama = "Akhmad Helmi Luqman, S.Sos., M.M";
        }
        const tglPPTK = parsed.tglKembali || parsed.tglBerangkat || parsed.tglSurat || new Date().toISOString().split("T")[0];
        if (!parsed.pptk || !parsed.pptk.nama) {
          const currentPPTK = getPPTK(tglPPTK);
          parsed.pptk = {
            nama: currentPPTK.nama,
            nip: currentPPTK.nip,
            pangkat: currentPPTK.pangkat,
            jabatan: currentPPTK.jabatan
          };
        }
        return parsed;
      } catch (e) {}
    }
    return createEmptySuratData();
  });
  
  const [selectedEmployees, setSelectedEmployees] = useState<Employee[]>(() => {
    const saved = localStorage.getItem("sppd_selectedEmployees");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((emp: Employee) =>
            emp.nama === "Akhmad Helmi Luqman, S.Sos"
              ? { ...emp, nama: "Akhmad Helmi Luqman, S.Sos., M.M" }
              : emp
          );
        }
      } catch (e) {}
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
    const LOGO_VERSION = "pemkab_e72b759c";
    const saved = localStorage.getItem("sppd_logoUrl");
    const savedVersion = localStorage.getItem("sppd_logoVersion");
    if (
      !saved ||
      saved.includes("UGxlYXNlIHNldCBhIHVzZXItYWdlbnQ") ||
      saved.length < 500 ||
      saved === KOMINFO_LOGO_BASE64 ||
      savedVersion !== LOGO_VERSION
    ) {
      localStorage.setItem("sppd_logoUrl", JEMBER_LOGO_BASE64);
      localStorage.setItem("sppd_logoVersion", LOGO_VERSION);
      return JEMBER_LOGO_BASE64;
    }
    return saved;
  });

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Auto-Save feature to HistoryDB
  const handleLoadHistory = (surat: SuratData, emps: Employee[], biaya: BiayaPegawaiMap, id?: string) => {
    const updatedSurat = { ...surat };
    const tglPA = updatedSurat.tglBerangkat || updatedSurat.tglSurat || new Date().toISOString().split("T")[0];
    if (updatedSurat.pejabatPenandatangan?.nama === "Regar Jeane Dealen Nangka, S.STP., M.Si.") {
      const defaultPA = getPenggunaAnggaran(tglPA);
      updatedSurat.pejabatPenandatangan = {
        nama: defaultPA.nama,
        nip: defaultPA.nip,
        jabatan: "Pengguna Anggaran"
      };
    } else if (updatedSurat.pejabatPenandatangan?.nama === "Akhmad Helmi Luqman, S.Sos") {
      updatedSurat.pejabatPenandatangan = {
        ...updatedSurat.pejabatPenandatangan,
        nama: "Akhmad Helmi Luqman, S.Sos., M.M",
      };
    }
    const tglPPTK = updatedSurat.tglKembali || updatedSurat.tglBerangkat || updatedSurat.tglSurat || new Date().toISOString().split("T")[0];
    if (!updatedSurat.pptk || !updatedSurat.pptk.nama) {
      const currentPPTK = getPPTK(tglPPTK);
      updatedSurat.pptk = {
        nama: currentPPTK.nama,
        nip: currentPPTK.nip,
        pangkat: currentPPTK.pangkat,
        jabatan: currentPPTK.jabatan
      };
    }
    const normalizedEmps = emps.map((emp) =>
      emp.nama === "Akhmad Helmi Luqman, S.Sos"
        ? { ...emp, nama: "Akhmad Helmi Luqman, S.Sos., M.M" }
        : emp
    );
    setSuratData(updatedSurat);
    setSelectedEmployees(normalizedEmps);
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
      return items.some((item: any) => typeof item.jumlah === "number" && (item.jumlah < 0 || isNaN(item.jumlah)));
    });
    if (hasInvalidBiaya) {
      toast.error("Terdapat rincian biaya bernilai negatif atau tidak valid");
      return;
    }

    const title = `${suratData.maksudPerjalanan || "Draf Baru"} - ${suratData.tempatTujuan || "Tanpa Tujuan"}`;
    const isExistingHistory = Boolean(
      activeHistoryId && !activeHistoryId.startsWith("auto-save-draft") && !activeHistoryId.startsWith("draft_")
    );

    let existingMeta: any = null;
    if (isExistingHistory && activeHistoryId) {
      try {
        const itemRaw = localStorage.getItem(`sppd_hist_item_${activeHistoryId}`);
        if (itemRaw) {
          existingMeta = JSON.parse(itemRaw);
        } else {
          const histRaw = localStorage.getItem("sppd_history");
          if (histRaw) {
            const parsed = JSON.parse(histRaw);
            if (Array.isArray(parsed)) {
              existingMeta = parsed.find((h: any) => h.id === activeHistoryId) || null;
            }
          }
        }
      } catch (e) {}
    }

    const historyItem = {
      id: isExistingHistory && activeHistoryId ? activeHistoryId : `manual-save-${Date.now()}`,
      createdAt: existingMeta?.createdAt || new Date().toISOString(),
      title: title,
      suratData,
      selectedEmployees,
      biayaMap,
      createdBy: existingMeta?.createdBy,
      activityLogs: existingMeta?.activityLogs
    };

    try {
      const saveRes =
        isExistingHistory && activeHistoryId
          ? await HistoryDB.update(activeHistoryId, historyItem, user?.email || undefined)
          : await HistoryDB.add(historyItem, user?.email || undefined);

      if (!isExistingHistory || !activeHistoryId) {
        setActiveHistoryId(historyItem.id);
      }

      if (saveRes && saveRes.synced === false && saveRes.error) {
        toast.warning("Draf tersimpan lokal (menunggu sinkronisasi server)", {
          description: saveRes.error,
        });
      } else {
        toast.success("Draf berhasil disimpan ke database", {
          description: title,
        });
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
        return items.some((item: any) => typeof item.jumlah === "number" && (item.jumlah < 0 || isNaN(item.jumlah)));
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

  // Restore user's cloud draft when logging in on a fresh computer/browser
  const draftHydratedForRef = React.useRef<string | null>(null);
  useEffect(() => {
    const accountKey = (user?.uid || user?.email || "").trim();
    if (!accountKey || draftHydratedForRef.current === accountKey) return;
    draftHydratedForRef.current = accountKey;

    const isLocalWorkspaceEmpty =
      selectedEmployees.length === 0 &&
      !suratData.maksudPerjalanan?.trim() &&
      !suratData.noSurat?.trim() &&
      !suratData.tempatTujuan?.trim();

    if (!isLocalWorkspaceEmpty) return;

    DraftDB.getUserDraft(user?.uid || accountKey)
      .then((draft) => {
        if (!draft) return;
        const hasDraftContent =
          (Array.isArray(draft.selectedEmployees) && draft.selectedEmployees.length > 0) ||
          Boolean(draft.suratData?.maksudPerjalanan?.trim()) ||
          Boolean(draft.suratData?.noSurat?.trim());
        if (!hasDraftContent) return;

        if (draft.suratData && typeof draft.suratData === "object") {
          setSuratData((prev) => ({ ...prev, ...draft.suratData }));
        }
        if (Array.isArray(draft.selectedEmployees)) {
          setSelectedEmployees(draft.selectedEmployees);
        }
        if (draft.biayaMap && typeof draft.biayaMap === "object") {
          setBiayaMap(draft.biayaMap);
        }
        toast.info("Draf terakhir dari akun Anda dipulihkan", {
          description: draft.title || "Melanjutkan pekerjaan terakhir Anda.",
        });
      })
      .catch(() => {});
  }, [user?.uid, user?.email]);

  const confirmReset = () => {
    setSuratData(createEmptySuratData());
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
      
      {/* MOBILE TOP HEADER */}
      <header className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0 z-40 px-3 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg overflow-hidden bg-white shrink-0 flex items-center justify-center p-0.5 border border-slate-200">
            <img src={KOMINFO_LOGO_BASE64} alt="Logo Kominfo" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate whitespace-nowrap">SPPD Kominfo</h1>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button onClick={() => setGlobalCalcOpen(true)} variant="outline" size="sm" className="w-8 h-8 p-0 text-slate-600 border-slate-200" title="Kalkulator">
            <Calculator className="w-3.5 h-3.5" />
          </Button>
          <Button onClick={handleManualSave} variant="outline" size="sm" className="h-8 px-2.5 text-xs text-slate-700 border-slate-200 whitespace-nowrap" title="Simpan Draf">
            <Save className="w-3.5 h-3.5 mr-1" />
            Simpan
          </Button>
          <Button onClick={logout} variant="outline" size="sm" className="w-8 h-8 p-0 text-slate-500 border-slate-200 hover:text-red-600" title="Keluar Akun">
            <LogOut className="w-3.5 h-3.5" />
          </Button>
        </div>
      </header>

      {/* DESKTOP SIDEBAR */}
      {isSidebarOpen ? (
        <aside className="hidden md:flex flex-col w-[240px] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 z-40">
          {/* Header Brand */}
          <div className="px-3.5 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg overflow-hidden bg-white shrink-0 flex items-center justify-center p-0.5 border border-slate-200">
                <img src={KOMINFO_LOGO_BASE64} alt="Logo Kominfo" className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">SPPD Kominfo</h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Diskominfo Kab. Jember</p>
              </div>
            </div>
            <Button onClick={() => setIsSidebarOpen(false)} variant="ghost" size="sm" className="w-7 h-7 p-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 shrink-0" title="Tutup Sidebar">
              <PanelLeftClose className="w-4 h-4" />
            </Button>
          </div>

          {/* Nav items */}
          <nav className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {/* Group 1: Alur Kerja Utama */}
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 px-2.5 mb-1">
                Alur Kerja Dinas
              </div>
              
              <button
                onClick={() => setActiveTab("surat")}
                className={cn(
                  "w-full px-2.5 py-2 text-xs font-semibold flex items-center justify-between rounded-lg transition-colors text-left cursor-pointer",
                  activeTab === "surat"
                    ? "bg-blue-600 text-white"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">1. Surat Tugas</span>
                </div>
                {selectedEmployees.length > 0 && (
                  <span className={cn(
                    "text-[11px] font-mono tabular-nums shrink-0",
                    activeTab === "surat" ? "text-blue-100" : "text-slate-500 dark:text-slate-400"
                  )}>
                    {selectedEmployees.length} org
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab("biaya")}
                className={cn(
                  "w-full px-2.5 py-2 text-xs font-semibold flex items-center justify-between rounded-lg transition-colors text-left cursor-pointer",
                  activeTab === "biaya"
                    ? "bg-blue-600 text-white"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Banknote className="w-4 h-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">2. Rincian Biaya</span>
                </div>
                {grandTotalBiaya > 0 && (
                  <span className={cn(
                    "text-[11px] font-mono tabular-nums shrink-0",
                    activeTab === "biaya" ? "text-blue-100" : "text-emerald-700 dark:text-emerald-400"
                  )}>
                    {grandTotalBiaya >= 1000000 ? `${(grandTotalBiaya / 1000000).toFixed(1)}jt` : `${(grandTotalBiaya / 1000).toFixed(0)}rb`}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab("riwayat")}
                className={cn(
                  "w-full px-2.5 py-2 text-xs font-semibold flex items-center gap-2 rounded-lg transition-colors text-left cursor-pointer",
                  activeTab === "riwayat"
                    ? "bg-blue-600 text-white"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                )}
              >
                <History className="w-4 h-4 shrink-0" />
                <span className="truncate whitespace-nowrap">3. Riwayat & Arsip</span>
              </button>
            </div>

            {/* Group 2: Master Data & Admin (Direct 1-Click Access) */}
            {isAdminUI && (
              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 space-y-1">
                <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 px-2.5 mb-1">
                  Master & Pengaturan
                </div>
                <button
                  onClick={() => setActiveTab("pegawai")}
                  className={cn(
                    "w-full px-2.5 py-2 text-xs font-semibold flex items-center gap-2 rounded-lg transition-colors text-left cursor-pointer",
                    activeTab === "pegawai"
                      ? "bg-blue-600 text-white"
                      : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                  )}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">Database Pegawai</span>
                </button>
                <button
                  onClick={() => setActiveTab("users")}
                  className={cn(
                    "w-full px-2.5 py-2 text-xs font-semibold flex items-center gap-2 rounded-lg transition-colors text-left cursor-pointer",
                    activeTab === "users"
                      ? "bg-blue-600 text-white"
                      : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                  )}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">Manajemen Pengguna</span>
                </button>
              </div>
            )}

            {/* Group 3: Alat Bantu */}
            <div className="space-y-1 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
              <button
                onClick={() => setGlobalCalcOpen(true)}
                className="w-full px-2.5 py-2 text-xs font-medium flex items-center justify-between rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate whitespace-nowrap">Kalkulator SPPD</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">Alt+C</span>
              </button>
              <button
                onClick={() => setResetConfirmOpen(true)}
                className="w-full px-2.5 py-2 text-xs font-medium flex items-center gap-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate whitespace-nowrap">Buat Surat Baru</span>
              </button>
            </div>
          </nav>
          
          {/* User Footer Card */}
          <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center gap-2">
            <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 font-bold bg-blue-600 text-white text-xs">
              {(user?.username || user?.email || "U")[0].toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{user?.username || user?.email}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 capitalize truncate">{role || 'User'}</div>
            </div>
            <Tooltip content="Keluar Akun">
              <Button onClick={logout} variant="ghost" size="sm" className="w-7 h-7 p-0 text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0">
                <LogOut className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
          </div>
        </aside>
      ) : null}

      {/* MOBILE BOTTOM NAVIGATION */}
      <div className="md:hidden flex items-center justify-around border-t border-slate-200 dark:border-slate-800 py-1.5 px-1 bg-white dark:bg-slate-900 shrink-0 z-40 order-last">
        <button 
          onClick={() => setActiveTab("surat")} 
          className={cn("flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap", 
            activeTab === "surat" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
        >
          <FileText className="w-4 h-4" />
          <span>Surat</span>
        </button>
        <button 
          onClick={() => setActiveTab("biaya")} 
          className={cn("flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap", 
            activeTab === "biaya" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
        >
          <Banknote className="w-4 h-4" />
          <span>Biaya</span>
        </button>
        <button 
          onClick={() => setActiveTab("riwayat")} 
          className={cn("flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap", 
            activeTab === "riwayat" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
        >
          <History className="w-4 h-4" />
          <span>Riwayat</span>
        </button>
        {isAdminUI && (
          <button 
            onClick={() => setActiveTab("pegawai")} 
            className={cn("flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap", 
              activeTab === "pegawai" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
          >
            <Users className="w-4 h-4" />
            <span>Pegawai</span>
          </button>
        )}
        {isAdminUI && (
          <button 
            onClick={() => setActiveTab("users")} 
            className={cn("flex flex-col items-center gap-0.5 py-1 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap", 
              activeTab === "users" ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400")}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Users</span>
          </button>
        )}
      </div>

      {/* MAIN CONTENT AREA */}
      <main className="w-full flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden">
        {/* DESKTOP TOP BAR */}
        <header className="hidden md:flex h-12 px-5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 items-center justify-between gap-6 shrink-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="flex items-center justify-center w-7 h-7 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              title={isSidebarOpen ? "Sembunyikan Sidebar" : "Tampilkan Sidebar"}
            >
              {isSidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>

            <div className="flex items-center gap-2 min-w-0 text-sm">
              <h2 className="font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0">
                {activeTab === "surat" && "Surat Perintah Tugas"}
                {activeTab === "biaya" && "Rincian Biaya & Kuitansi SPPD"}
                {activeTab === "riwayat" && "Riwayat & Arsip Dokumen"}
                {activeTab === "pegawai" && "Database Pegawai"}
                {activeTab === "users" && "Manajemen Pengguna"}
              </h2>
              {(activeTab === "surat" || activeTab === "biaya") && (
                <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {suratData.tempatTujuan && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[180px]">{suratData.tempatTujuan}</span>
                    </>
                  )}
                  {travelDays > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums whitespace-nowrap">{travelDays} hari</span>
                    </>
                  )}
                  {selectedEmployees.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums whitespace-nowrap">{selectedEmployees.length} pegawai</span>
                    </>
                  )}
                  {activeHistoryId && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">Tersimpan</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setGlobalCalcOpen(true)}
              className="h-8 px-2.5 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <Calculator className="w-3.5 h-3.5 mr-1.5" />
              Kalkulator
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleManualSave}
              className="h-8 px-3 text-xs border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              title="Simpan Draf (Ctrl+S)"
            >
              <Save className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
              Simpan Draf
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setResetConfirmOpen(true)}
              className="h-8 px-3 text-xs border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Surat Baru
            </Button>
          </div>
        </header>

        {/* VIEW CONTAINER */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-5 py-3.5 pb-16 md:pb-4">
          <div className="w-full h-full max-w-[1380px] mx-auto flex flex-col min-h-0 relative">
            <div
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
                  activeHistoryId={activeHistoryId}
                  setActiveHistoryId={setActiveHistoryId}
                  onNavigateToBiaya={() => setActiveTab("biaya")}
                />
              )}
              
              {activeTab === "biaya" && (
                <TabRincianBiaya 
                  suratData={suratData} 
                  setSuratData={setSuratData}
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
            </div>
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
        travelDuration={travelDays}
      />
    </div>
  );
}
