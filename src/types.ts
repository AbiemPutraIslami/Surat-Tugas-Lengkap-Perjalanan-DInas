export interface Employee {
  id: string;
  nama: string;
  nip: string;
  pangkat: string;
  jabatan: string;
}

export interface SuratData {
  noSurat: string;
  tglSurat: string; // YYYY-MM-DD
  maksudPerjalanan: string;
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
}

export interface BiayaPegawaiMap {
  [employeeId: string]: BiayaItem[];
}
