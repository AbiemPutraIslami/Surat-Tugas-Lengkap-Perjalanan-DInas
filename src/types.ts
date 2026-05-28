export interface Employee {
  id: string;
  nama: string;
  nip: string;
  pangkat: string;
  golongan?: string;
  jabatan: string;
  bidang?: string;
}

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
  pejabatPenandatangan: {
    nama: string;
    nip: string;
    jabatan: string;
  };
  bendahara: {
    nama: string;
    nip: string;
  };
}

export interface BiayaItem {
  id: string;
  keterangan: string;
  detail?: string;
  jumlah: number;
  dailyRate?: number;
}

export interface HistoryItem {
  id: string;
  createdAt: string;
  title: string;
  suratData: SuratData;
  selectedEmployees: Employee[];
  biayaMap: BiayaPegawaiMap;
}

export interface BiayaPegawaiMap {
  [employeeId: string]: BiayaItem[];
}
