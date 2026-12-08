import { calculateDuration } from "./utils";

// Standar Biaya Masukan (SBM) Uang Harian Perjalanan Dinas
export const STANDARD_RATE_JAWA_TIMUR = 410000; // Rp 410.000 / hari (Luar Daerah Jawa Timur)
export const STANDARD_RATE_JEMBER = 160000; // Rp 160.000 / hari (Khusus Perjalanan Dalam Daerah Jember)

// Daftar 38 Kabupaten & Kota di Provinsi Jawa Timur
export const DAFTAR_KOTA_JAWA_TIMUR = [
  "Surabaya",
  "Sidoarjo",
  "Gresik",
  "Malang",
  "Batu",
  "Pasuruan",
  "Probolinggo",
  "Mojokerto",
  "Jombang",
  "Kediri",
  "Blitar",
  "Tulungagung",
  "Trenggalek",
  "Nganjuk",
  "Madiun",
  "Magetan",
  "Ngawi",
  "Bojonegoro",
  "Tuban",
  "Lamongan",
  "Bangkalan",
  "Sampang",
  "Pamekasan",
  "Sumenep",
  "Lumajang",
  "Jember",
  "Bondowoso",
  "Situbondo",
  "Banyuwangi",
  "Pacitan",
  "Ponorogo"
] as const;

// Kata kunci wilayah Jawa Timur untuk pencocokan cerdas
const JATIM_KEYWORDS = [
  "surabaya",
  "sby",
  "sidoarjo",
  "gresik",
  "malang",
  "batu",
  "pasuruan",
  "probolinggo",
  "mojokerto",
  "jombang",
  "kediri",
  "blitar",
  "tulungagung",
  "trenggalek",
  "nganjuk",
  "madiun",
  "magetan",
  "ngawi",
  "bojonegoro",
  "tuban",
  "lamongan",
  "bangkalan",
  "sampang",
  "pamekasan",
  "sumenep",
  "madura",
  "lumajang",
  "jember",
  "bondowoso",
  "situbondo",
  "banyuwangi",
  "pacitan",
  "ponorogo",
  "jawa timur",
  "jatim",
  "east java"
];

/**
 * Memeriksa apakah lokasi atau kota tujuan adalah dalam daerah Kabupaten Jember
 */
export function isJemberDestination(destination?: string, fallbackPlace?: string): boolean {
  const primary = (destination || "").trim();
  const textToTest = (primary || (fallbackPlace || "").trim()).toLowerCase();
  if (!textToTest) return false;

  const normalized = textToTest.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ");
  const words = normalized.split(/\s+/).filter(Boolean);

  if (normalized.includes("jember") || normalized.includes("dalam daerah") || normalized.includes("kabupaten jember")) {
    return true;
  }

  return words.some((word) => word === "jember");
}

/**
 * Memeriksa apakah lokasi atau kota tujuan berada di wilayah Jawa Timur (Luar Daerah Jember)
 */
export function isJawaTimurDestination(destination?: string, fallbackPlace?: string): boolean {
  if (isJemberDestination(destination, fallbackPlace)) {
    return false; // Jember memiliki perlakuan tarif khusus dalam daerah (Rp 160.000)
  }

  const primary = (destination || "").trim();
  const textToTest = (primary || (fallbackPlace || "").trim()).toLowerCase();
  if (!textToTest) return false;

  // Bersihkan karakter non-alfanumerik untuk pencocokan aman
  const normalized = textToTest.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ");
  const words = normalized.split(/\s+/).filter(Boolean);

  return JATIM_KEYWORDS.some((kw) => {
    if (kw === "jember") return false;
    // Jika kata kunci berupa frasa atau terdapat dalam teks yang dinormalisasi
    if (normalized.includes(kw)) {
      return true;
    }
    // Jika kata tunggal, cocokkan dengan kata atau substring relevan
    return words.some((word) => word === kw || word.startsWith(kw) || word.endsWith(kw));
  });
}

/**
 * Mendapatkan tarif uang harian standar berdasarkan kota tujuan:
 * - Khusus dalam daerah (Jember): Rp 160.000 / hari
 * - Wilayah Jawa Timur lainnya (Surabaya, Malang, dll.): Rp 410.000 / hari
 */
export function getStandardDailyRate(destination?: string, fallbackPlace?: string): number {
  if (isJemberDestination(destination, fallbackPlace)) {
    return STANDARD_RATE_JEMBER;
  }
  if (isJawaTimurDestination(destination, fallbackPlace)) {
    return STANDARD_RATE_JAWA_TIMUR;
  }
  return 0;
}

export interface StandardUangHarianResult {
  isJatim: boolean;
  isJember: boolean;
  dailyRate: number;
  durasi: number;
  effectiveDays: number;
  totalJumlah: number;
  detailText: string;
  kotaLabel: string;
}

/**
 * Menghitung rincian dan total Uang Harian resmi berdasarkan tanggal dan tujuan:
 * - Jember (dalam daerah): Rp 160.000 / hari
 * - Jawa Timur lainnya: Rp 410.000 / hari
 */
export function calculateStandardUangHarian(
  destination: string = "",
  tglBerangkat: string = "",
  tglKembali: string = "",
  fallbackPlace: string = ""
): StandardUangHarianResult {
  const isJember = isJemberDestination(destination, fallbackPlace);
  const isJatim = isJawaTimurDestination(destination, fallbackPlace);

  let dailyRate = 0;
  if (isJember) {
    dailyRate = STANDARD_RATE_JEMBER;
  } else if (isJatim) {
    dailyRate = STANDARD_RATE_JAWA_TIMUR;
  }

  const durasi = calculateDuration(tglBerangkat, tglKembali);
  const effectiveDays = durasi > 0 ? durasi : 1;
  const totalJumlah = dailyRate > 0 ? dailyRate * effectiveDays : 0;

  const defaultLabel = isJember
    ? "Jember (Dalam Daerah)"
    : isJatim
    ? "Surabaya / Jawa Timur"
    : "Kota Tujuan";

  const kotaLabel = destination.trim() || defaultLabel;
  const detailText = `${kotaLabel} ${effectiveDays} hari`;

  return {
    isJatim,
    isJember,
    dailyRate,
    durasi,
    effectiveDays,
    totalJumlah,
    detailText,
    kotaLabel
  };
}
