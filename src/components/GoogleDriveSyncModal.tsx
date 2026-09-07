import React, { useState, useEffect } from "react";
import {
  Cloud,
  CloudCheck,
  CloudDownload,
  CloudUpload,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  FileText,
  FileJson,
  FileSpreadsheet,
  Trash2,
  Loader2,
  HardDrive,
  FolderSync,
  Laptop,
  Smartphone,
  Check,
  X,
  Settings,
  ShieldAlert,
  KeyRound,
  RotateCcw,
  Activity
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, Button, Tooltip, Input } from "./ui";
import { toast } from "sonner";
import {
  getCurrentSyncState,
  getSavedAccessToken,
  subscribeGoogleDriveState,
  connectGoogleDrive,
  disconnectGoogleDrive,
  syncToGoogleDrive,
  refreshDriveFilesList,
  downloadDriveFileContent,
  setAutoSyncEnabled,
  getCustomGoogleClientId,
  setCustomGoogleClientId,
  getActiveGoogleClientId,
  testDriveConnection,
  DEFAULT_GOOGLE_CLIENT_ID,
  DRIVE_FOLDER_NAME
} from "@/lib/google-drive";
import { generateSuratTugasPDF } from "@/lib/pdf-generator";
import { SuratData, Employee, BiayaPegawaiMap, GoogleDriveFile, GoogleDriveSyncState } from "@/types";

interface GoogleDriveSyncModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  suratData: SuratData;
  selectedEmployees: Employee[];
  biayaMap: BiayaPegawaiMap;
  logoUrl?: string;
  onLoadFromDrive?: (data: {
    suratData: SuratData;
    selectedEmployees: Employee[];
    biayaMap: BiayaPegawaiMap;
  }) => void;
}

export function GoogleDriveSyncModal({
  open,
  onOpenChange,
  suratData,
  selectedEmployees,
  biayaMap,
  logoUrl,
  onLoadFromDrive
}: GoogleDriveSyncModalProps) {
  const [syncState, setSyncState] = useState<GoogleDriveSyncState>(getCurrentSyncState());
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [importingFileId, setImportingFileId] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [customClientIdInput, setCustomClientIdInput] = useState(getCustomGoogleClientId() || "");
  const [authErrorAlert, setAuthErrorAlert] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeGoogleDriveState((state) => {
      setSyncState(state);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (open) {
      setSyncState(getCurrentSyncState());
      setCustomClientIdInput(getCustomGoogleClientId() || "");
      const currentToken = getSavedAccessToken();
      if (currentToken) {
        refreshDriveFilesList().catch((err: any) => {
          if (err?.message?.includes("suspended") || err?.message?.includes("Permission denied")) {
            setAuthErrorAlert(err.message);
          }
        });
      }
    }
  }, [open]);

  const handleConnect = async () => {
    setIsConnecting(true);
    setAuthErrorAlert(null);
    try {
      await connectGoogleDrive();
      toast.success("Berhasil terhubung ke Google Drive", {
        description: "Folder 'SPPD Satria - Dokumen Perjalanan Dinas' siap digunakan."
      });
      await refreshDriveFilesList();
    } catch (err: any) {
      const errMsg = err?.message || "";
      if (errMsg.includes("suspended") || errMsg.includes("403") || errMsg.includes("Permission denied")) {
        setAuthErrorAlert(
          "Proyek Google Cloud OAuth default ditangguhkan oleh Google (" +
          errMsg +
          "). Anda dapat memasukkan OAuth Client ID milik Anda sendiri di menu Konfigurasi di bawah ini."
        );
      }
      toast.error("Gagal menghubungkan Google Drive", {
        description: errMsg || "Pastikan pop-up browser tidak diblokir."
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSaveCustomClientId = () => {
    const trimmed = customClientIdInput.trim();
    setCustomGoogleClientId(trimmed ? trimmed : null);
    setShowConfig(false);
    setAuthErrorAlert(null);
    toast.success(
      trimmed
        ? "OAuth Client ID khusus berhasil disimpan. Silakan klik 'Hubungkan Drive'."
        : "Menggunakan OAuth Client ID default."
    );
  };

  const handleDisconnect = () => {
    disconnectGoogleDrive();
    toast.info("Koneksi Google Drive diputuskan.");
  };

  const handleToggleAutoSync = () => {
    const nextVal = !syncState.autoSync;
    setAutoSyncEnabled(nextVal);
    toast.success(
      nextVal
        ? "Sinkronisasi otomatis diaktifkan"
        : "Sinkronisasi otomatis dinonaktifkan"
    );
  };

  const handleManualSyncCurrent = async () => {
    if (selectedEmployees.length === 0 && !suratData.maksudPerjalanan) {
      toast.error("Tidak ada data untuk disinkronkan", {
        description: "Silakan isi maksud perjalanan atau pilih pegawai terlebih dahulu."
      });
      return;
    }

    setIsSyncing(true);
    try {
      // 1. Generate PDF Blob to also upload
      let pdfBlob: Blob | undefined;
      let pdfFileName: string | undefined;

      if (selectedEmployees.length > 0) {
        try {
          const res = generateSuratTugasPDF(suratData, selectedEmployees, logoUrl, { save: false });
          pdfBlob = res.blob;
          pdfFileName = res.filename;
        } catch (e) {
          console.warn("Gagal membuat blob PDF untuk sync:", e);
        }
      }

      // 2. Sync to Drive
      const ketuaName = selectedEmployees[0]?.nama || "Pegawai";
      const res = await syncToGoogleDrive({
        suratData,
        selectedEmployees,
        biayaMap,
        title: `Surat Tugas: ${suratData.maksudPerjalanan || "Dinas"} (${ketuaName})`,
        pdfBlob,
        pdfFileName
      });

      toast.success("Berhasil disinkronkan ke Google Drive!", {
        description: `Data Surat Tugas dan ${pdfBlob ? "dokumen PDF " : ""}tersimpan di folder '${DRIVE_FOLDER_NAME}'.`,
        action: res.jsonFile.webViewLink
          ? {
              label: "Buka di Drive",
              onClick: () => window.open(res.jsonFile.webViewLink, "_blank")
            }
          : undefined
      });
    } catch (err: any) {
      toast.error("Gagal menyinkronkan ke Google Drive", {
        description: err.message || "Periksa kembali izin akses dan koneksi internet Anda."
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshDriveFilesList();
      toast.success("Daftar berkas Google Drive diperbarui");
    } catch (err: any) {
      toast.error("Gagal menyegarkan berkas", { description: err.message });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTestingConnection(true);
    try {
      const result = await testDriveConnection();
      toast.success("Uji Koneksi Google Drive Berhasil!", {
        description: `${result.message} (Email: ${result.userEmail || "Terautentikasi"})`
      });
    } catch (err: any) {
      toast.error("Uji Koneksi Google Drive Gagal", {
        description: err.message || "Izin akses Google Drive belum lengkap atau sesi kedaluwarsa."
      });
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleImportFile = async (file: GoogleDriveFile) => {
    if (!onLoadFromDrive) return;
    setImportingFileId(file.id);

    try {
      const token = localStorage.getItem("gdrive_oauth_token");
      if (!token) throw new Error("Token autentikasi tidak ditemukan. Silakan hubungkan kembali.");

      const rawData = await downloadDriveFileContent(token, file.id);

      if (!rawData || !rawData.suratData) {
        throw new Error("Format berkas tidak valid atau bukan berkas data SPPD Satria.");
      }

      onLoadFromDrive({
        suratData: rawData.suratData,
        selectedEmployees: Array.isArray(rawData.selectedEmployees) ? rawData.selectedEmployees : [],
        biayaMap: rawData.biayaMap || {}
      });

      toast.success(`Data Surat Tugas berhasil dimuat!`, {
        description: `Dokumen '${file.name}' kini aktif di form kerja Anda.`
      });
      onOpenChange(false);
    } catch (err: any) {
      toast.error("Gagal memuat data dari Google Drive", {
        description: err.message || "Pastikan berkas masih tersedia di Google Drive Anda."
      });
    } finally {
      setImportingFileId(null);
    }
  };

  const formatFileSize = (bytes?: string) => {
    if (!bytes) return "";
    const b = parseInt(bytes, 10);
    if (isNaN(b)) return "";
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <DialogHeader className="p-5 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 border border-blue-100 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <FolderSync className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <span>Sinkronisasi Google Drive</span>
                  {syncState.isConnected && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/80">
                      <Check className="w-3 h-3" /> Terhubung
                    </span>
                  )}
                </DialogTitle>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Akses data surat tugas secara real-time dari komputer kantor, laptop, atau smartphone Anda.
                </p>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* OAUTH SUSPENDED / PERMISSION ALERT */}
          {authErrorAlert && (
            <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs space-y-2">
              <div className="flex items-start gap-2.5 font-semibold">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>Kendala Akses Google OAuth Cloud</span>
              </div>
              <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
                {authErrorAlert}
              </p>
              <div className="pt-1 flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowConfig(true)}
                  className="h-7 text-xs border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 hover:bg-amber-100"
                >
                  <KeyRound className="w-3 h-3 mr-1 text-amber-600" />
                  Buka Pengaturan Client ID
                </Button>
              </div>
            </div>
          )}

          {/* AKUN & KONEKSI CARD */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-2xs">
                  {/* Google Drive Multi-color Icon */}
                  <svg className="w-5 h-5" viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
                    <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
                    <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44c-.8 1.4-1.2 2.95-1.2 4.5h27.5z" fill="#00ac47"/>
                    <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/>
                    <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/>
                    <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/>
                    <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
                  </svg>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {syncState.isConnected ? "Akun Google Terotorisasi" : "Hubungkan Google Drive Anda"}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-xs">
                    {syncState.isConnected
                      ? syncState.userEmail || "Tersambung ke Google Workspace"
                      : "Sinkronisasi dokumen dan kuitansi secara otomatis ke cloud"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowConfig(!showConfig)}
                  className="h-8 px-2 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  title="Konfigurasi OAuth Client ID"
                >
                  <Settings className="w-3.5 h-3.5" />
                </Button>

                {syncState.isConnected ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleDisconnect}
                    className="h-8 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 border-slate-200 dark:border-slate-700"
                  >
                    Putuskan
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={handleConnect}
                    disabled={isConnecting}
                    className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white font-medium shadow-xs"
                  >
                    {isConnecting ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    {isConnecting ? "Menghubungkan..." : "Hubungkan Drive"}
                  </Button>
                )}
              </div>
            </div>

            {/* CUSTOM CLIENT ID CONFIG PANEL */}
            {showConfig && (
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2.5 bg-white/70 dark:bg-slate-900/50 p-3 rounded-lg">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-blue-500" />
                    Custom Google OAuth 2.0 Client ID (Opsional)
                  </label>
                  {getCustomGoogleClientId() && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCustomGoogleClientId(null);
                        setCustomClientIdInput("");
                        toast.info("Mengembalikan ke Client ID default.");
                      }}
                      className="h-6 px-1.5 text-[10px] text-slate-500 hover:text-red-600 gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset Default
                    </Button>
                  )}
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Jika proyek Google Cloud default ditangguhkan, Anda dapat membuat OAuth Client ID baru di Google Cloud Console dan menempelkannya di sini.
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    type="text"
                    value={customClientIdInput}
                    onChange={(e) => setCustomClientIdInput(e.target.value)}
                    placeholder="Contoh: 123456789-abc.apps.googleusercontent.com"
                    className="h-8 text-xs font-mono"
                  />
                  <Button
                    size="sm"
                    onClick={handleSaveCustomClientId}
                    className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white shrink-0"
                  >
                    Simpan
                  </Button>
                </div>
                <div className="text-[10px] text-slate-400 font-mono truncate">
                  Aktif saat ini: {getActiveGoogleClientId()}
                </div>
              </div>
            )}

            {/* SYNC SETTINGS */}
            {syncState.isConnected && (
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div
                    onClick={handleToggleAutoSync}
                    className={`mt-0.5 w-8 h-4.5 rounded-full transition-colors cursor-pointer relative ${
                      syncState.autoSync ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
                    }`}
                  >
                    <div
                      className={`w-3.5 h-3.5 rounded-full bg-white transition-transform absolute top-0.5 ${
                        syncState.autoSync ? "left-4" : "left-0.5"
                      }`}
                    />
                  </div>
                  <div>
                    <label
                      onClick={handleToggleAutoSync}
                      className="text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer select-none"
                    >
                      Sinkronisasi Otomatis (Auto-Sync)
                    </label>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Otomatis upload data saat simpan draf, unduh Word, atau simpan PDF.
                    </p>
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleManualSyncCurrent}
                  disabled={isSyncing}
                  className="h-8 text-xs bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-300 hover:border-blue-400 shrink-0"
                >
                  {isSyncing ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin text-blue-600" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                  )}
                  {isSyncing ? "Menyinkronkan..." : "Sinkronkan Draf Ini"}
                </Button>
              </div>
            )}
          </div>

          {/* PERANGKAT LAIN / MULTI-DEVICE GUIDE */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start gap-2.5">
              <div className="p-2 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 shrink-0">
                <Laptop className="w-4 h-4" />
              </div>
              <div className="text-[11px] min-w-0">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Akses Lintas Komputer</div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  Buka SPPD Satria di komputer lain & login akun Google yang sama untuk melanjutkan draf kerja Anda.
                </div>
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start gap-2.5">
              <div className="p-2 rounded-md bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 shrink-0">
                <Smartphone className="w-4 h-4" />
              </div>
              <div className="text-[11px] min-w-0">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Arsip PDF di Ponsel</div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  File PDF Surat Tugas langsung tersedia di aplikasi Google Drive ponsel untuk dicetak atau diperiksa sewaktu-waktu.
                </div>
              </div>
            </div>
          </div>

          {/* DAFTAR FILE DI GOOGLE DRIVE */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  Berkas di Folder &quot;{DRIVE_FOLDER_NAME}&quot;
                </h4>
              </div>
              {syncState.isConnected && (
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleTestConnection}
                    disabled={isTestingConnection}
                    className="h-7 px-2.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 hover:text-emerald-800"
                    title="Uji akses koneksi dan daftar berkas Google Drive"
                  >
                    {isTestingConnection ? (
                      <Loader2 className="w-3 h-3 mr-1 animate-spin text-emerald-600" />
                    ) : (
                      <Activity className="w-3 h-3 mr-1 text-emerald-600 dark:text-emerald-400" />
                    )}
                    {isTestingConnection ? "Menguji..." : "Test Connection"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                    className="h-7 px-2 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <RefreshCw className={`w-3 h-3 mr-1 ${isRefreshing ? "animate-spin" : ""}`} />
                    Segarkan
                  </Button>
                </div>
              )}
            </div>

            {!syncState.isConnected ? (
              <div className="border border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center bg-slate-50/50 dark:bg-slate-900/50">
                <Cloud className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Google Drive belum terhubung
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 mb-3 max-w-sm mx-auto">
                  Hubungkan akun Google Anda untuk melihat daftar berkas surat tugas yang tersinkronisasi di cloud.
                </p>
                <Button size="sm" onClick={handleConnect} disabled={isConnecting} className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white">
                  Hubungkan Sekarang
                </Button>
              </div>
            ) : syncState.syncedFiles.length === 0 ? (
              <div className="border border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center bg-slate-50/50 dark:bg-slate-900/50">
                <FolderSync className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Folder Google Drive masih kosong
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
                  Klik tombol &quot;Sinkronkan Draf Ini&quot; untuk mencadangkan data pertama Anda ke cloud.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden bg-white dark:bg-slate-900 shadow-2xs max-h-60 overflow-y-auto">
                {syncState.syncedFiles.map((file) => {
                  const isPdf = file.mimeType === "application/pdf" || file.name.endsWith(".pdf");
                  const isJson = file.mimeType === "application/json" || file.name.endsWith(".json");
                  const isSpreadsheet = file.mimeType === "application/vnd.google-apps.spreadsheet" || file.name.includes("Laporan Biaya SPPD") || file.name.endsWith(".xlsx");

                  return (
                    <div
                      key={file.id}
                      className="p-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isSpreadsheet
                              ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400"
                              : isPdf
                              ? "bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400"
                              : isJson
                              ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {isSpreadsheet ? (
                            <FileSpreadsheet className="w-4 h-4" />
                          ) : isPdf ? (
                            <FileText className="w-4 h-4" />
                          ) : isJson ? (
                            <FileJson className="w-4 h-4" />
                          ) : (
                            <FileText className="w-4 h-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate" title={file.name}>
                            {file.name}
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-2 mt-0.5">
                            <span>
                              {file.modifiedTime
                                ? new Date(file.modifiedTime).toLocaleDateString("id-ID", {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit"
                                  })
                                : "-"}
                            </span>
                            {file.size && <span>• {formatFileSize(file.size)}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isJson && onLoadFromDrive && (
                          <Tooltip content="Muat data surat tugas ini ke form aplikasi aktif Anda">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleImportFile(file)}
                              disabled={importingFileId === file.id}
                              className="h-7 px-2 text-xs text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-900/60 hover:bg-blue-50 dark:hover:bg-blue-900/30 font-medium"
                            >
                              {importingFileId === file.id ? (
                                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                              ) : (
                                <CloudDownload className="w-3 h-3 mr-1" />
                              )}
                              Buka di Form
                            </Button>
                          </Tooltip>
                        )}

                        {file.webViewLink && (
                          <Tooltip content="Buka berkas langsung di Google Drive">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => window.open(file.webViewLink, "_blank")}
                              className="h-7 px-2 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-600"
                            >
                              <ExternalLink className="w-3.5 h-3.5 mr-1" />
                              Lihat
                            </Button>
                          </Tooltip>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 shrink-0 flex items-center justify-between">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {syncState.lastSyncTime && (
              <span>
                Terakhir disinkronkan:{" "}
                {new Date(syncState.lastSyncTime).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="h-8 px-4 text-xs">
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
