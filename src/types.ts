export interface Employee {
  id: string;
  nama: string;
  nip: string;
  pangkat: string;
  golongan?: string;
  jabatan: string;
  bidang?: string;
}

export interface LaporanKunjunganSource {
  title: string;
  uri: string;
}

export interface LaporanKunjungan {
  hasilKunjungan: string;
  permasalahan: string;
  penyelesaian: string;
  saran: string;
  catatanTambahan?: string;
  generatedAt?: string;
  sources?: LaporanKunjunganSource[];
}

export type KopVariant = "diskominfo" | "sekda";

export interface SuratData {
  noSurat: string;
  tglSurat: string; // YYYY-MM-DD
  asalSurat?: string;
  noSuratAsal?: string;
  maksudPerjalanan: string;
  tempat?: string;
  tempatTujuan: string;
  tglBerangkat: string; // YYYY-MM-DD
  tglKembali: string; // YYYY-MM-DD
  kopVariant?: KopVariant;
  pejabatPenandatangan: {
    nama: string;
    nip: string;
    jabatan: string;
  };
  bendahara: {
    nama: string;
    nip: string;
    pangkat?: string;
    jabatan?: string;
  };
  pptk?: {
    nama: string;
    nip: string;
    pangkat?: string;
    jabatan?: string;
  };
  laporan?: LaporanKunjungan;
}

export interface BiayaItem {
  id: string;
  keterangan: string;
  detail?: string;
  jumlah: number;
  dailyRate?: number;
}

export interface UserStamp {
  email: string;
  name?: string;
  timestamp: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  action: "create" | "update" | "delete" | "load";
  userEmail: string;
  userName?: string;
  suratId?: string;
  noSurat?: string;
  title: string;
  description?: string;
  details?: {
    totalBiaya?: number;
    employeeCount?: number;
    tujuan?: string;
    tglBerangkat?: string;
  };
}

export interface HistoryItem {
  id: string;
  createdAt: string;
  title: string;
  suratData: SuratData;
  selectedEmployees: Employee[];
  biayaMap: BiayaPegawaiMap;
  ownerUid?: string;
  ownerEmail?: string;
  syncStatus?: "synced" | "pending" | "error";
  createdBy?: UserStamp;
  updatedBy?: UserStamp;
  activityLogs?: ActivityLog[];
}

export interface BiayaPegawaiMap {
  [employeeId: string]: BiayaItem[];
}

export interface GoogleDriveFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  webContentLink?: string;
  createdTime?: string;
  modifiedTime?: string;
  size?: string;
}

export interface GoogleDriveSyncState {
  isConnected: boolean;
  userEmail?: string;
  lastSyncTime?: string;
  autoSync: boolean;
  isSyncing: boolean;
  syncedFiles: GoogleDriveFile[];
}
