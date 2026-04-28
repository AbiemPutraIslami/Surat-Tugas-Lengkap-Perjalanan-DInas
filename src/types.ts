export interface Employee {
  id: string;
  nama: string;
  nip: string;
  pangkat: string;
  golongan?: string;
  jabatan: string;
  bidang?: string;
}

export interface HRDEmployee {
  id?: string;
  nik: string;
  nama: string;
  nip: string;
  jk: 'L' | 'P';
  tempatLahir: string;
  tanggalLahir: string;
  jalanDusun: string;
  rt: string;
  rw: string;
  desaKelurahan: string;
  kecamatan: string;
  kabupaten: string;
  kelasJabatan: string;
  bebanKerja: string;
  tmtKerja: string;
  masaKerja: string;
  pensiun: string;
  tmtGolonganRuang: string;
  pangkat: string;
  gol: string;
  pangkatGolongan: string;
  tanggalBerkalaTerakhir: string;
  gajiPokok: string;
  besaranGajiKotor: string;
  jabatan: string;
  bidang: string;
  status: 'PNS' | 'CPNS' | 'PPPK' | 'PPPKPW' | 'Lainnya';
  nomorKarpeg: string;
  pendidikan: string;
  jurusan: string;
  diklatJenjang: string;
  tahunDiklat: string;
  statusKawin: string;
  agama: string;
  nomorHp: string;
  sisaCutiN: string;
  sisaCutiN1: string;
  sisaCutiN2: string;
  skTerakhir: string;
  jumlahTertanggung: number;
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
