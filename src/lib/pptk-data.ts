export interface PPTKOption {
  nama: string;
  nip: string;
  pangkat: string;
  golongan?: string;
  jabatan: string;
  bidang?: string;
  keterangan?: string;
}

/**
 * 6 Pejabat PPTK Utama Dinas Komunikasi dan Informatika Kabupaten Jember
 */
export const DAFTAR_PPTK_UTAMA: PPTKOption[] = [
  {
    nama: "Dwi Sunu Arinugroho, S.Sos",
    nip: "19700103 199602 1 001",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Pejabat Pelaksana Teknis Kegiatan",
    bidang: "Sekretariat",
    keterangan: "PPTK Sekretariat"
  },
  {
    nama: "Nurul Aini Dwi Kusuma Wati, S.E., M.M.",
    nip: "19780518 200212 2 004",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Sekretaris",
    bidang: "Sekretariat",
    keterangan: "Sekretaris Dinas"
  },
  {
    nama: "Agustin Eka Wahyuni, S.STP., M.Si.",
    nip: "19840830 200212 2 002",
    pangkat: "Penata Tk. I",
    golongan: "IV.a",
    jabatan: "Kepala Sub Bagian Umum dan Kepegawaian",
    bidang: "Sekretariat",
    keterangan: "Kasubag Umum & Kepegawaian"
  },
  {
    nama: "Kristanto Adi Wibowo, S.E.",
    nip: "19690602 199302 1 002",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "Kepala Bidang Pengembangan Smart City dan Statistik",
    bidang: "Pengembangan Smart City dan Statistik",
    keterangan: "Kabid Smart City & Statistik"
  },
  {
    nama: "Rachmat Agung Purnama, S.Kom., M.Eng.",
    nip: "19820207 200604 1 008",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Kepala Bidang Aspirasi dan Layanan Informasi Publik",
    bidang: "Aspirasi dan Layanan Informasi Publik",
    keterangan: "Kabid Aspirasi & LIP"
  },
  {
    nama: "Abdul Ghofur, S.STP., M.Si.",
    nip: "19800522 200003 1 003",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Kepala Bidang Infrastruktur Teknologi Informasi Komunikasi",
    bidang: "Infrastruktur Teknologi Informasi Komunikasi",
    keterangan: "Kabid ITIK"
  }
];

export function isKnownPPTK(nama?: string): boolean {
  if (!nama) return false;
  const clean = nama.toLowerCase().trim();
  return DAFTAR_PPTK_UTAMA.some(p => p.nama.toLowerCase().trim() === clean);
}
