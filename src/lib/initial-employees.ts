import { Employee } from "@/types";

/**
 * Master Database Pegawai Resmi (90 Pegawai)
 * Diambil langsung dari Database Resmi SPPD Diskominfo Kabupaten Jember
 * Sumber: https://surat-tugas-lengkap-perjalanan-d-in.vercel.app/
 */
export const DEFAULT_EMPLOYEES: Employee[] = [
  // ==========================================
  // 1. SEKRETARIAT (17 Orang)
  // ==========================================
  {
    id: "x0s8tlx",
    nama: "Agus Setiya Budi",
    nip: "19790808 200901 1 006",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "Pengadministrasi Perkantoran",
    bidang: "Sekretariat"
  },
  {
    id: "l6eu0sl",
    nama: "Agustin Eka Wahyuni, S.STP., M.Si.",
    nip: "19840830 200212 2 002",
    pangkat: "Penata Tk. I",
    golongan: "IV.a",
    jabatan: "Kepala Sub Bagian Umum dan Kepegawaian",
    bidang: "Sekretariat"
  },
  {
    id: "e3i9ln1",
    nama: "Akhmad Helmi Luqman, S.Sos., M.M",
    nip: "19760507 199602 1 004",
    pangkat: "Pembina Utama Muda",
    golongan: "IV.c",
    jabatan: "Kepala Dinas Komunikasi dan Informatika",
    bidang: "Sekretariat"
  },
  {
    id: "bo1o312",
    nama: "Ari Purnomo Aji",
    nip: "19940609 202521 1 025",
    pangkat: "PPPK",
    golongan: "V",
    jabatan: "Pengadministrasi Perkantoran",
    bidang: "Sekretariat"
  },
  {
    id: "yupqtue",
    nama: "Dias Novsa Pradana, S.Kom.",
    nip: "19941106 202521 1 007",
    pangkat: "PPPK",
    golongan: "IX",
    jabatan: "Pranata Komputer Ahli Pertama",
    bidang: "Sekretariat"
  },
  {
    id: "dflsor5",
    nama: "Edi Iswanto, S.E., Ak., M.Ak.",
    nip: "19720511 200212 1 005",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "JF Perencana Ahli Muda",
    bidang: "Sekretariat"
  },
  {
    id: "2iv6lh5",
    nama: "Gatot Triyono, A.Md.LLAJ., S.T., M.Si",
    nip: "19790306 200112 1 002",
    pangkat: "Pembina Utama Muda",
    golongan: "IV.c",
    jabatan: "Plh. Kepala Dinas Komunikasi dan Informatika Kabupaten Jember",
    bidang: "Sekretariat"
  },
  {
    id: "7egmm3y",
    nama: "Gilang Raka Widyantama",
    nip: "19970206 202521 1 022",
    pangkat: "PPPK",
    golongan: "V",
    jabatan: "Operator Layanan Operasional",
    bidang: "Sekretariat"
  },
  {
    id: "0k56raw",
    nama: "Hery Apriliyanto, S.T.",
    nip: "19820411 201001 1 005",
    pangkat: "Penata",
    golongan: "III.c",
    jabatan: "Kepala UPTD Perlindungan Perempuan dan anak Dinas Sosial PPPA",
    bidang: "Sekretariat"
  },
  {
    id: "0x8s3ri",
    nama: "Moch. Sugeng, S.Sos.",
    nip: "19770610 200901 1 009",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "Pengadministrasi Perkantoran",
    bidang: "Sekretariat"
  },
  {
    id: "t2hqzm3",
    nama: "Mohammad Abiem Putra Islami, S.Ak.",
    nip: "20001007 202505 1 002",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "JF Perencana Ahli Pertama",
    bidang: "Sekretariat"
  },
  {
    id: "lk3en3b",
    nama: "Nurul Aini Dwi Kusuma Wati, S.E., M.M.",
    nip: "19780518 200212 2 004",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Sekretaris",
    bidang: "Sekretariat"
  },
  {
    id: "dwisunu01",
    nama: "Dwi Sunu Arinugroho, S.Sos",
    nip: "19700103 199602 1 001",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Pejabat Pelaksana Teknis Kegiatan",
    bidang: "Sekretariat"
  },
  {
    id: "k8qr4wm",
    nama: "Regar Jeane Dealen Nangka, S.STP., M.Si.",
    nip: "19830111 200112 1 002",
    pangkat: "Pembina Tk. I",
    golongan: "IV.b",
    jabatan: "Mantan Kepala Dinas",
    bidang: "Sekretariat"
  },
  {
    id: "o8aucjw",
    nama: "Riko Febrianto",
    nip: "20000211 202521 1 025",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Operator Layanan Operasional",
    bidang: "Sekretariat"
  },
  {
    id: "2l23qhi",
    nama: "Rudi Salam",
    nip: "19790701 202521 1 081",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Operator Layanan Operasional",
    bidang: "Sekretariat"
  },
  {
    id: "n28vnmj",
    nama: "Sri Mulyanti, S.T., M.T.",
    nip: "19800207 200501 2 011",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "Kepala Sub Bagian Perencanaan dan Pelaporan",
    bidang: "Sekretariat"
  },
  {
    id: "32uocf0",
    nama: "Teguh Wahyudi",
    nip: "19840401 202521 1 032",
    pangkat: "PPPK",
    golongan: "V",
    jabatan: "Operator Layanan Operasional",
    bidang: "Sekretariat"
  },
  // ==========================================
  // 2. ASPIRASI DAN LAYANAN INFORMASI PUBLIK (7 Orang)
  // ==========================================
  {
    id: "g1cuh6g",
    nama: "Faris Muhammad, A.Md.Kom.",
    nip: "19980331 202521 1 054",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Pengelola Layanan Operasional",
    bidang: "Aspirasi dan Layanan Informasi Publik"
  },
  {
    id: "hx17xae",
    nama: "Ilham Juniedi Hajir, S.Kom., M.M.",
    nip: "19820613 201101 1 007",
    pangkat: "Penata Muda Tk. I",
    golongan: "III.b",
    jabatan: "Penelaah Teknis Kebijakan",
    bidang: "Aspirasi dan Layanan Informasi Publik"
  },
  {
    id: "ltrjwld",
    nama: "Nasyihen Ainun Najjimmi, S.Kom.",
    nip: "19980908 202505 1 002",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "JF Pranata Hubungan Masyarakat Ahli Pertama",
    bidang: "Aspirasi dan Layanan Informasi Publik"
  },
  {
    id: "1msmt3p",
    nama: "Rachmat Agung Purnama, S.Kom., M.Eng.",
    nip: "19820207 200604 1 008",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Kepala Bidang Aspirasi dan Layanan Informasi Publik",
    bidang: "Aspirasi dan Layanan Informasi Publik"
  },
  {
    id: "wnfsa7g",
    nama: "Raditya Wisnu Wardana, S.Sn.",
    nip: "19960418 202521 1 040",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Aspirasi dan Layanan Informasi Publik"
  },
  {
    id: "48ya1o2",
    nama: "Seviana As Sya'adah, S.I.Kom.",
    nip: "20020624 202505 2 001",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "JF Pranata Hubungan Masyarakat Ahli Pertama",
    bidang: "Aspirasi dan Layanan Informasi Publik"
  },
  {
    id: "z2jqsvv",
    nama: "Siti Alfiyah, S.Sn.",
    nip: "19950129 202521 2 047",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Aspirasi dan Layanan Informasi Publik"
  },
  // ==========================================
  // 3. INFRASTRUKTUR TEKNOLOGI INFORMASI KOMUNIKASI (6 Orang)
  // ==========================================
  {
    id: "nc8a9ed",
    nama: "Abdul Ghofur, S.STP., M.Si.",
    nip: "19800522 200003 1 003",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Kepala Bidang Infrastruktur Teknologi Informasi Komunikasi",
    bidang: "Infrastruktur Teknologi Informasi Komunikasi"
  },
  {
    id: "ahm6pb8",
    nama: "Atiiqah Nabilah Imtiyaz, S.Kom.",
    nip: "20010112 202505 2 003",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "JF Sandiman Ahli Pertama",
    bidang: "Infrastruktur Teknologi Informasi Komunikasi"
  },
  {
    id: "cgdaldu",
    nama: "Ferdian Aji Prasetya, A.Md.",
    nip: "19921003 201903 1 014",
    pangkat: "Pengatur Tk. I",
    golongan: "II.d",
    jabatan: "Pengolah Data dan Informasi",
    bidang: "Infrastruktur Teknologi Informasi Komunikasi"
  },
  {
    id: "07c4r9a",
    nama: "Ridha Marista, S.Kom.",
    nip: "19870710 202521 2 012",
    pangkat: "PPPK",
    golongan: "IX",
    jabatan: "Pranata Komputer Ahli Pertama",
    bidang: "Infrastruktur Teknologi Informasi Komunikasi"
  },
  {
    id: "g0utojz",
    nama: "Trio Fandi, S.Kom.",
    nip: "19871202 201903 1 007",
    pangkat: "Penata Muda Tk. I",
    golongan: "III.b",
    jabatan: "JF Pranata Komputer Ahli Pertama",
    bidang: "Infrastruktur Teknologi Informasi Komunikasi"
  },
  {
    id: "5fuv968",
    nama: "Virgiawan Indrianto, S.Kom.",
    nip: "20000924 202505 1 002",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "JF Pranata Komputer Ahli Pertama",
    bidang: "Infrastruktur Teknologi Informasi Komunikasi"
  },
  // ==========================================
  // 4. LAYANAN MEDIA KOMUNIKASI PUBLIK (14 Orang)
  // ==========================================
  {
    id: "it9cqhs",
    nama: "Ani Fadhilah Adha, A.Md",
    nip: "19801019 200501 2 010",
    pangkat: "Penata",
    golongan: "III.c",
    jabatan: "Pengolah Data dan Informasi",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "c1zbprg",
    nama: "Anita Eka Prasetiyowati, S.T.",
    nip: "19840126 200901 2 002",
    pangkat: "Penata Muda Tk. I",
    golongan: "III.b",
    jabatan: "Penelaah Teknis Kebijakan",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "rmqbtob",
    nama: "Dayu Ajeng Wulansari, S.Psi.",
    nip: "19840304 201001 2 017",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "JF Pranata Hubungan Masyarakat Ahli Muda",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "9khif0k",
    nama: "Eko Radies Sofyan Hadi Tanoyo, S.I.Kom.",
    nip: "19870710 202521 1 026",
    pangkat: "PPPK",
    golongan: "IX",
    jabatan: "Pranata Hubungan Masyarakat Ahli Pertama",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "n4qp9xr",
    nama: "Fauril Rizayaldi, S.Pd.",
    nip: "19951126 202521 1 009",
    pangkat: "PPPK",
    golongan: "IX",
    jabatan: "Penata Layanan Operasional",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "kncxgf1",
    nama: "Galuh Utami",
    nip: "19820908 201001 2 006",
    pangkat: "Pengatur Tk. I",
    golongan: "II.d",
    jabatan: "Pengadministrasi Perkantoran",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "0lu7lc8",
    nama: "Inayatul Ainiyah, S.Sos",
    nip: "19790112 200212 2 006",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "JF Pranata Hubungan Masyarakat Ahli Muda",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "hrw9bik",
    nama: "Ira Porbonovitaning Ayu, S.Sos., M.M.",
    nip: "19861126 201101 2 014",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "JF Pranata Hubungan Masyarakat Ahli Muda",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "lj2e2bm",
    nama: "Mochamad Isnein Purnomo, S.Pd.",
    nip: "19940919 202521 1 078",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "5yqecvo",
    nama: "Muhammad Hefsi Abdullah Jakfar, S.Sos.",
    nip: "19961124 202521 1 035",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "nvgnffi",
    nama: "Naomi Amelia Pradipta Yudah, S.I.Kom.",
    nip: "19940119 202521 2 021",
    pangkat: "PPPK",
    golongan: "IX",
    jabatan: "Pranata Hubungan Masyarakat Ahli Pertama",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "b7nj6tt",
    nama: "Sandy Cahyono, S.P., M.T.",
    nip: "19780514 200604 1 023",
    pangkat: "Pembina",
    golongan: "IV.a",
    jabatan: "Kepala Bidang Layanan Media Komunikasi Publik",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "yvr4u40",
    nama: "Syaif Ribbi Ramzain",
    nip: "20000105 202521 1 030",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Layanan Media Komunikasi Publik"
  },
  {
    id: "hkrxpp2",
    nama: "Titik Rustiani, S.Sos.",
    nip: "19700109 199503 2 002",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "Pengolah Data dan Informasi",
    bidang: "Layanan Media Komunikasi Publik"
  },
  // ==========================================
  // 5. PENGEMBANGAN SMART CITY DAN STATISTIK (15 Orang)
  // ==========================================
  {
    id: "uomz6o7",
    nama: "Aliyatus Syamilah, S.Ag., M.M.",
    nip: "19790510 201001 2 004",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "Kepala Seksi Statistik",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "kjt1fes",
    nama: "Ari Kurnia Wijanarko, A.Md.",
    nip: "19990209 202521 1 037",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Pengelola Layanan Operasional",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "kdbbcs5",
    nama: "Arief Wicaksono, A.Md.Kom.",
    nip: "19901029 202521 1 049",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Pengelola Layanan Operasional",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "aj37wcm",
    nama: "Biyonda Kurniawan, S.Kom.",
    nip: "19950426 202421 1 009",
    pangkat: "PPPK",
    golongan: "IX",
    jabatan: "JF Pranata Komputer Ahli Pertama",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "5qn7r9n",
    nama: "Della Reza Febrina, S.Si.",
    nip: "19960206 202505 2 001",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "JF Statistisi Ahli Pertama",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "2wwzxg9",
    nama: "Dimas Yudha Pratama, S.Tr.Kom.",
    nip: "19990810 202505 1 002",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "JF Pranata Komputer Ahli Pertama",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "3f34xsn",
    nama: "Gagas Adi Rismawan, S.Tr.Kom.",
    nip: "19980926 202521 1 022",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "dkq8228",
    nama: "Johan Prasetyo Hendriyanto, S.Kom.",
    nip: "19811210 200903 1 008",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "JF Pranata Komputer Ahli Muda",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "txxnxwf",
    nama: "Kristanto Adi Wibowo, S.E.",
    nip: "19690602 199302 1 002",
    pangkat: "Penata Tk. I",
    golongan: "III.d",
    jabatan: "Kepala Bidang Pengembangan Smart City dan Statistik",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "4pyd36t",
    nama: "Mochammad Maulana, S.Kom.",
    nip: "20000814 202505 1 001",
    pangkat: "Penata Muda",
    golongan: "III.a",
    jabatan: "JF Pranata Komputer Ahli Pertama",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "cruv7o1",
    nama: "Nurhadiansyah",
    nip: "19810605 201001 1 030",
    pangkat: "Pengatur Tk. I",
    golongan: "II.d",
    jabatan: "Pengadministrasi Perkantoran",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "72ywn29",
    nama: "Nuril Amrullah, S.Kom.",
    nip: "19950717 201903 1 010",
    pangkat: "Penata Muda Tk. I",
    golongan: "III.b",
    jabatan: "JF Pranata Komputer Ahli Pertama",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "q2alzob",
    nama: "Prasetyo Aji Siswoyo, S.Kom.",
    nip: "19840421 201903 1 005",
    pangkat: "Penata Muda Tk. I",
    golongan: "III.b",
    jabatan: "JF Pranata Komputer Ahli Pertama",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "4y33odk",
    nama: "Rommy Erzal Ardiansyah, S.E.",
    nip: "19950103 202521 1 063",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  {
    id: "0ueprip",
    nama: "Yudhistira Andi Meviandri, S.Sn.",
    nip: "19960526 202521 1 064",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Pengembangan Smart City dan Statistik"
  },
  // ==========================================
  // 6. EKSTERNAL KOMINFO (31 Orang)
  // ==========================================
  {
    id: "rbxj5qj",
    nama: "Achmad Ki Sabdo Waliulloh",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Tim Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "5p3mika",
    nama: "Aditya Chandra Gunawan",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Mediagram Jember",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "ojg8tzo",
    nama: "Andre Permana Firmansyah",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "pth3jid",
    nama: "Arbiv Rafa Karismanda Fauzan",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "3gfiwcx",
    nama: "Aulia Giovanis Kadarsan",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Tim Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "q1pdlvi",
    nama: "Bella Sabrilla Amelia",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Influencer Jember",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "muihgdn",
    nama: "Dhevin Rezainal Farhan",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Tim Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "dxztshf",
    nama: "Dindino Zhaikul Fadib",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Tim Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "1hhr85x",
    nama: "Dwi Indah Yanti",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Influencer Regional Prov. Jawa Timur",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "u5od812",
    nama: "Dwi Indah Yanti",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "ye66uir",
    nama: "Dwi Wijayanto",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Tim Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "l6nlu0b",
    nama: "Eni Rahmawati",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "56c059w",
    nama: "Fahmi Ilham Pahwana",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "q746628",
    nama: "Fathurrohman",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "n6qkb3v",
    nama: "Imron Fahan",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Tim Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "sywjvs8",
    nama: "Kurnia Ari",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "14rh6d1",
    nama: "Laila Zahrina",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Influencer Regional Prov. Jawa Timur",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "mm4lykv",
    nama: "Laila Zahrina",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "j3oplkq",
    nama: "Lana Rumanta",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Wartawan",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "1bswzcc",
    nama: "Milatari Sabrina",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "w9cnnni",
    nama: "Mohamad Ilham",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Pelaksana",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "jcroel3",
    nama: "Muhammad Rizki S",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Tim Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "vhvgrcu",
    nama: "Nanda Hera Safika",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Influencer Jember",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "858yscw",
    nama: "Nihayatus Saadah",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Reporter Wadul Gus’e",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "echa1gz",
    nama: "Rica Agatha",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Influencer Jember",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "th2ed62",
    nama: "Rizka Qurnia Sari Dewi, S.Sos",
    nip: "19870727 202521 2 219",
    pangkat: "PPPK PW",
    golongan: "-",
    jabatan: "Penata Layanan Operasional",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "khfeami",
    nama: "Rizki Ramadhan",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "0nkt5p4",
    nama: "Septiyono Eko Pralismana",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Mediagram Jember",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "tf9xtw4",
    nama: "Vera Karina",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "b37r36d",
    nama: "Victor Wahanggara",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Pelaksana",
    bidang: "Eksternal Kominfo"
  },
  {
    id: "zwcxsr4",
    nama: "Yosi Nurul Fitri",
    nip: "00000000 000000 0 000",
    pangkat: "-",
    golongan: "-",
    jabatan: "Media",
    bidang: "Eksternal Kominfo"
  }
];
