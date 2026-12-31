import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Generate random ID
export function generateId() {
  return Math.random().toString(36).substring(2, 9);
}

export function formatCurrency(amount: number): string {
  return `Rp ${(Number.isFinite(amount) ? Math.round(amount) : 0).toLocaleString("id-ID")}`;
}

// Robust local date parsing to prevent UTC timezone day-shifting on YYYY-MM-DD strings
export function parseLocalDate(dateString: string): Date {
  if (!dateString) return new Date();
  if (dateString.includes("T")) {
    return new Date(dateString);
  }
  const parts = dateString.split("-");
  if (parts.length === 3) {
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    if (!isNaN(year) && !isNaN(month) && !isNaN(day)) {
      return new Date(year, month, day, 12, 0, 0); // Noon local time avoids DST/timezone shifts
    }
  }
  return new Date(dateString);
}

// Calculate duration in days
export function calculateDuration(start: string, end: string): number {
  if (!start || !end) return 0;
  const startDate = parseLocalDate(start);
  const endDate = parseLocalDate(end);
  const diffTime = endDate.getTime() - startDate.getTime();
  if (diffTime < 0) return 0;
  return Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
}

// Format date to Indonesian locale (e.g. 15 Agustus 2026)
export function formatTanggal(dateString: string): string {
  if (!dateString) return "";
  const date = parseLocalDate(dateString);
  const months = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

// Format bulan huruf kapital dan tahun, misal: "OKTOBER 2026"
export function getBulanString(dateStr?: string): string {
  if (!dateStr) return "";
  const date = parseLocalDate(dateStr);
  const months = ["JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI", "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"];
  return `${months[date.getMonth()]} ${date.getFullYear()}`;
}

// Format rentang tanggal pelaksanaan resmi, misal: "1 - 3 Oktober 2026"
export function formatDateRange(start?: string, end?: string): string {
  if (!start) return "";
  const dStart = parseLocalDate(start);
  const dEnd = end ? parseLocalDate(end) : dStart;
  const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  
  if (dStart.getDate() === dEnd.getDate() && dStart.getMonth() === dEnd.getMonth() && dStart.getFullYear() === dEnd.getFullYear()) {
    return `${dStart.getDate()} ${months[dStart.getMonth()]} ${dStart.getFullYear()}`;
  }
  
  if (dStart.getMonth() === dEnd.getMonth() && dStart.getFullYear() === dEnd.getFullYear()) {
    return `${dStart.getDate()} - ${dEnd.getDate()} ${months[dStart.getMonth()]} ${dStart.getFullYear()}`;
  } 

  if (dStart.getFullYear() !== dEnd.getFullYear()) {
    return `${dStart.getDate()} ${months[dStart.getMonth()]} ${dStart.getFullYear()} - ${dEnd.getDate()} ${months[dEnd.getMonth()]} ${dEnd.getFullYear()}`;
  }

  return `${dStart.getDate()} ${months[dStart.getMonth()]} - ${dEnd.getDate()} ${months[dEnd.getMonth()]} ${dStart.getFullYear()}`;
}

export interface PejabatPA {
  nama: string;
  nip: string;
  pangkat: string;
  jabatan: string;
}

export interface PejabatPPTK {
  nama: string;
  nip: string;
  pangkat: string;
  jabatan: string;
}

// Helper untuk mendapatkan tanggal pembayaran/kwitansi (prioritas: tglKembali -> tglBerangkat -> tglSurat)
export function getTanggalPembayaran(surat?: { tglKembali?: string; tglSurat?: string; tglBerangkat?: string } | null): string {
  if (!surat) return "";
  return surat.tglKembali || surat.tglBerangkat || surat.tglSurat || "";
}

// Menentukan Pejabat Pelaksana Teknis Kegiatan (PPTK) berdasarkan tanggal pembayaran (tglKembali / tglBerangkat / tglSurat)
// Sejak 16 September 2026: Dwi Sunu Arinugroho, S.Sos (NIP: 19700103 199602 1 001)
// Sebelum 16 September 2026: Nurul Aini Dwi Kusuma Wati, S.E., M.M. (NIP: 19780518 200212 2 004)
export function getPPTK(dateInput?: string | { tglKembali?: string; tglSurat?: string; tglBerangkat?: string } | null): PejabatPPTK {
  let dateString = "";
  if (typeof dateInput === "object" && dateInput !== null) {
    dateString = dateInput.tglKembali || dateInput.tglBerangkat || dateInput.tglSurat || "";
  } else if (typeof dateInput === "string") {
    dateString = dateInput;
  }

  const tglPembayaran = dateString ? parseLocalDate(dateString) : new Date();

  // Sejak 16 September 2026: Dwi Sunu Arinugroho, S.Sos
  const sept16_2026 = new Date(2026, 8, 16, 0, 0, 0); // 16 September 2026
  if (tglPembayaran >= sept16_2026) {
    return {
      nama: "Dwi Sunu Arinugroho, S.Sos",
      nip: "19700103 199602 1 001",
      pangkat: "Pembina",
      jabatan: "Pejabat Pelaksana Teknis Kegiatan"
    };
  }

  // Sebelum 16 September 2026: Nurul Aini Dwi Kusuma Wati, S.E., M.M.
  return {
    nama: "Nurul Aini Dwi Kusuma Wati, S.E., M.M.",
    nip: "19780518 200212 2 004",
    pangkat: "Pembina",
    jabatan: "Pejabat Pelaksana Teknis Kegiatan"
  };
}

// Menentukan Pengguna Anggaran berdasarkan kurun waktu tanggal tugas / surat
export function getPenggunaAnggaran(dateString?: string): PejabatPA {
  const tglTugas = dateString ? parseLocalDate(dateString) : new Date();

  // Mulai 1 September 2026: Akhmad Helmi Luqman, S.Sos., M.M
  const sept2026 = new Date(2026, 8, 1, 0, 0, 0); // Bulan September (index 8)
  if (tglTugas >= sept2026) {
    return {
      nama: "Akhmad Helmi Luqman, S.Sos., M.M",
      nip: "19760507 199602 1 004",
      pangkat: "Pembina Utama Muda IV.c",
      jabatan: "Pengguna Anggaran"
    };
  }

  // Periode 20 Mei 2026 s/d 30 Juni 2026: Gatot Triyono, A.Md.LLAJ., S.T., M.Si
  const gatotStart = new Date(2026, 4, 20, 0, 0, 0); // 20 Mei 2026
  const gatotEnd = new Date(2026, 5, 30, 23, 59, 59); // 30 Juni 2026
  if (tglTugas >= gatotStart && tglTugas <= gatotEnd) {
    return {
      nama: "Gatot Triyono, A.Md.LLAJ., S.T., M.Si",
      nip: "19790306 200112 1 002",
      pangkat: "Pembina Utama Muda",
      jabatan: "Pengguna Anggaran"
    };
  }

  // Sebelum 1 September 2026 (kecuali periode Gatot Triyono): Regar Jeane Dealen Nangka, S.STP., M.Si.
  return {
    nama: "Regar Jeane Dealen Nangka, S.STP., M.Si.",
    nip: "19830111 200112 1 002",
    pangkat: "Pembina Tk. I",
    jabatan: "Pengguna Anggaran"
  };
}

export function getHari(dateString: string): string {
  if (!dateString) return "";
  const date = parseLocalDate(dateString);
  const hari = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  return hari[date.getDay()];
}

export function formatNIP(nip?: string | null): string {
  if (!isValidNip(nip)) return "";
  const digitsOnly = (nip || "").replace(/\D/g, "");
  if (digitsOnly.length === 18) {
    return digitsOnly.replace(/(\d{8})(\d{6})(\d{1})(\d{3})/, "$1 $2 $3 $4");
  }
  return (nip || "").trim();
}

export function isValidNip(nip?: string | null): boolean {
  if (!nip) return false;
  const cleanStr = nip.trim();
  if (!cleanStr || cleanStr === "-" || cleanStr === "NIP. -" || cleanStr === "- -") {
    return false;
  }
  const digitsOnly = cleanStr.replace(/\D/g, "");
  if (!digitsOnly || /^0+$/.test(digitsOnly)) {
    return false;
  }
  return digitsOnly.length >= 8;
}

/**
 * Format gabungan Pangkat dan Golongan tanpa duplikasi.
 * Jika pangkat dan golongan sama (mis. "PPPKPW" dan "PPPKPW"), hanya ditampilkan satu kali ("PPPKPW").
 * Jika salah satu kosong atau "-", tidak ditampilkan garis miring ganda.
 */
export function formatPangkatGol(pangkat?: string | null, golongan?: string | null): string {
  const p = (pangkat || "").trim();
  const g = (golongan || "").trim();

  const pEmpty = !p || p === "-" || p === "--";
  const gEmpty = !g || g === "-" || g === "--";

  if (pEmpty && gEmpty) return "-";
  if (pEmpty) return g;
  if (gEmpty) return p;

  const pNorm = p.toLowerCase().replace(/\s+/g, "");
  const gNorm = g.toLowerCase().replace(/\s+/g, "");

  if (pNorm === gNorm) {
    return p;
  }

  return `${p} / ${g}`;
}

/**
 * Format teks perincian biaya dan keterangan untuk nota / rincian biaya / kwitansi:
 * 1. Menghilangkan imbuhan (@Rp ...) pada uang harian / detail
 * 2. Jika kategori adalah "Lainnya", jangan cantumkan kata "Lainnya" jika ada detail (misal: "Representatif" langsung dicetak "Representatif")
 */
export function formatRincianBiayaItem(item: { keterangan?: string; detail?: string }): { perincian: string; keterangan: string } {
  const cleanDetail = (item.detail || "").replace(/\s*\(@\s*Rp[^\)]*\)/gi, "").trim();
  const rawKet = (item.keterangan || "").trim();

  // Jika kategori Lainnya / Lain-lain
  if (/^lainnya$/i.test(rawKet) || /^lain-lain$/i.test(rawKet)) {
    if (cleanDetail) {
      return {
        perincian: cleanDetail,
        keterangan: ""
      };
    }
    return {
      perincian: "Biaya Lainnya",
      keterangan: ""
    };
  }

  // Jika kategori diawali "Lainnya:" atau "Lainnya "
  if (/^lainnya[:\s]+/i.test(rawKet)) {
    const stripped = rawKet.replace(/^lainnya[:\s]+/i, "").trim();
    const perincian = [stripped, cleanDetail].filter(Boolean).join(" ") || "Biaya Lainnya";
    return {
      perincian,
      keterangan: ""
    };
  }

  // Kategori Uang Harian
  if (/^uang harian$/i.test(rawKet)) {
    return {
      perincian: [rawKet, cleanDetail].filter(Boolean).join(" "),
      keterangan: ""
    };
  }

  // Kategori umum lainnya
  return {
    perincian: [rawKet, cleanDetail].filter(Boolean).join(" ") || "Biaya",
    keterangan: ""
  };
}

/**
 * Format teks untuk isian 'Guna membayar' pada kwitansi.
 * Mengambil data maksud perjalanan dinas / tentang dari tab surat tugas
 * dan menambahkan awalan 'Menghadiri'.
 */
export function formatGunaMembayar(maksud?: string): string {
  const clean = (maksud || "").trim();
  if (!clean) return "Menghadiri -";
  const lower = clean.toLowerCase();
  if (
    lower.startsWith("menghadiri") || 
    lower.startsWith("dalam rangka") || 
    lower.startsWith("untuk") ||
    lower.startsWith("kegiatan") ||
    lower.startsWith("mengikuti") ||
    lower.startsWith("melaksanakan") ||
    lower.startsWith("koordinasi") ||
    lower.startsWith("audiensi") ||
    lower.startsWith("pembayaran") ||
    lower.startsWith("biaya")
  ) {
    return clean;
  }
  return `Menghadiri ${clean}`;
}

/**
 * Format bulan & tahun Title Case untuk tanggal Kwitansi, misal: "Desember 2026".
 */
export function formatBulanTahunKwitansi(dateStr?: string): string {
  if (!dateStr) return "................";
  const date = parseLocalDate(dateStr);
  const months = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];
  if (isNaN(date.getTime())) return "................";
  return `${months[date.getMonth()]} ${date.getFullYear()}`;
}

/**
 * Format rentang tanggal untuk kalimat 'Untuk Pembayaran' pada Kwitansi:
 * - 1 hari: "29 Desember 2026"
 * - Bulan & tahun sama: "29 s.d. 30 Desember 2026"
 * - Beda bulan/tahun: "29 Desember 2026 s.d. 2 Januari 2027"
 */
export function formatKwitansiDateRange(start?: string, end?: string): string {
  if (!start && !end) return "";
  const dStart = parseLocalDate(start || end || "");
  const dEnd = end ? parseLocalDate(end) : dStart;
  if (isNaN(dStart.getTime())) return "";
  const months = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];

  const sameDay =
    dStart.getDate() === dEnd.getDate() &&
    dStart.getMonth() === dEnd.getMonth() &&
    dStart.getFullYear() === dEnd.getFullYear();
  if (sameDay) {
    return `${dStart.getDate()} ${months[dStart.getMonth()]} ${dStart.getFullYear()}`;
  }

  if (dStart.getMonth() === dEnd.getMonth() && dStart.getFullYear() === dEnd.getFullYear()) {
    return `${dStart.getDate()} s.d. ${dEnd.getDate()} ${months[dStart.getMonth()]} ${dStart.getFullYear()}`;
  }

  if (dStart.getFullYear() !== dEnd.getFullYear()) {
    return `${dStart.getDate()} ${months[dStart.getMonth()]} ${dStart.getFullYear()} s.d. ${dEnd.getDate()} ${months[dEnd.getMonth()]} ${dEnd.getFullYear()}`;
  }

  return `${dStart.getDate()} ${months[dStart.getMonth()]} s.d. ${dEnd.getDate()} ${months[dEnd.getMonth()]} ${dStart.getFullYear()}`;
}

/**
 * Hilangkan imbuhan golongan Romawi di akhir pangkat (mis. "Pembina Utama Muda IV.c" -> "Pembina Utama Muda").
 */
export function formatPangkatTanpaGolongan(pangkat?: string | null): string {
  const clean = (pangkat || "").trim();
  if (!clean) return "";
  return clean.replace(/\s+(?:IV|I{1,3}|V)\.?[a-e]$/i, "").replace(/\s*\/\s*(?:IV|I{1,3}|V)\.?[a-e]$/i, "").trim();
}

/**
 * Susun teks dinamis untuk baris 'Untuk Pembayaran' pada Kwitansi sesuai format resmi:
 * Line 1: Pembayaran Biaya Perjalanan Dinas (<komponen>) dalam rangka mengikuti kegiatan <maksud>, pada tanggal <tgl> di <tujuan>
 * Line 2: (Sub Kegiatan Penyediaan Jasa Pelayanan Umum Kantor)
 */
export function formatUntukPembayaranKwitansi(
  surat: {
    maksudPerjalanan?: string;
    tglBerangkat?: string;
    tglKembali?: string;
    tempatTujuan?: string;
    tempat?: string;
  },
  biayaItems: Array<{ keterangan?: string; detail?: string; jumlah?: number }> = []
): { mainLine: string; subLine: string } {
  const komponenSet: string[] = [];
  const addKomponen = (label: string) => {
    if (!komponenSet.some((k) => k.toLowerCase() === label.toLowerCase())) {
      komponenSet.push(label);
    }
  };

  for (const item of biayaItems) {
    if ((Number(item?.jumlah) || 0) <= 0) continue;
    const raw = `${item.keterangan || ""} ${item.detail || ""}`.toLowerCase();
    if (raw.includes("uang harian") || raw.includes("harian")) {
      addKomponen("Uang harian");
    } else if (raw.includes("hotel") || raw.includes("penginapan") || raw.includes("inap")) {
      addKomponen("Hotel");
    } else if (raw.includes("representatif") || raw.includes("representasi")) {
      addKomponen("Uang Representatif");
    } else if (
      raw.includes("transport") ||
      raw.includes("tiket") ||
      raw.includes("pesawat") ||
      raw.includes("kereta") ||
      raw.includes("travel") ||
      raw.includes("bbm") ||
      raw.includes("tol") ||
      raw.includes("taksi")
    ) {
      addKomponen("Transportasi");
    } else {
      const { perincian } = formatRincianBiayaItem(item);
      if (perincian) addKomponen(perincian);
    }
  }

  let komponenText = "";
  if (komponenSet.length === 1) {
    komponenText = ` (${komponenSet[0]})`;
  } else if (komponenSet.length === 2) {
    komponenText = ` (${komponenSet[0]} dan ${komponenSet[1]})`;
  } else if (komponenSet.length > 2) {
    komponenText = ` (${komponenSet.slice(0, -1).join(", ")}, dan ${komponenSet[komponenSet.length - 1]})`;
  }

  let maksudClean = (surat.maksudPerjalanan || "").trim().replace(/\s+/g, " ");
  maksudClean = maksudClean
    .replace(/^pembayaran biaya perjalanan dinas\s*/i, "")
    .replace(/^dalam rangka\s+/i, "")
    .replace(/^mengikuti kegiatan\s+/i, "")
    .replace(/^mengikuti\s+/i, "")
    .replace(/^untuk\s+/i, "")
    .trim();

  const dateRange = formatKwitansiDateRange(surat.tglBerangkat, surat.tglKembali);
  const destination = (surat.tempatTujuan || surat.tempat || "").trim();

  let mainLine = `Pembayaran Biaya Perjalanan Dinas${komponenText}`;
  if (maksudClean) {
    mainLine += ` dalam rangka mengikuti kegiatan ${maksudClean}`;
  }
  if (dateRange) {
    mainLine += `, pada tanggal ${dateRange}`;
  }
  if (destination) {
    mainLine += ` di ${destination}`;
  }

  return {
    mainLine,
    subLine: "(Sub Kegiatan Penyediaan Jasa Pelayanan Umum Kantor)",
  };
}
