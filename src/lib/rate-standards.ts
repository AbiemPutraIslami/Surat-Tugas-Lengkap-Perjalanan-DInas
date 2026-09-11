import { calculateDuration } from "./utils";

// Standar Biaya Masukan (SBM) Uang Harian Perjalanan Dinas
export const STANDARD_RATE_JAWA_TIMUR = 410000; // Rp 410.000 / hari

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
 * Memeriksa apakah lokasi atau kota tujuan berada di wilayah Jawa Timur / Surabaya
 */
export function isJawaTimurDestination(destination?: string, fallbackPlace?: string): boolean {
  const textToTest = `${destination || ""} ${fallbackPlace || ""}`.toLowerCase().trim();
  if (!textToTest) return false;

  // Bersihkan karakter non-alfanumerik untuk pencocokan aman
  const normalized = textToTest.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ");
  const words = normalized.split(/\s+/).filter(Boolean);

  return JATIM_KEYWORDS.some((kw) => {
    // Jika kata kunci berupa frasa atau terdapat dalam teks yang dinormalisasi
    if (normalized.includes(kw)) {
      return true;
    }
    // Jika kata tunggal, cocokkan dengan kata atau substring relevan
    return words.some((word) => word === kw || word.startsWith(kw) || word.endsWith(kw));
  });
}

/**
 * Mendapatkan tarif uang harian standar berdasarkan kota tujuan
 * Untuk Surabaya dan seluruh Jawa Timur mengembalikan 410.000
 */
export function getStandardDailyRate(destination?: string, fallbackPlace?: string): number {
  if (isJawaTimurDestination(destination, fallbackPlace)) {
    return STANDARD_RATE_JAWA_TIMUR;
  }
  return 0;
}

export interface StandardUangHarianResult {
  isJatim: boolean;
  dailyRate: number;
  durasi: number;
  effectiveDays: number;
  totalJumlah: number;
  detailText: string;
  kotaLabel: string;
}

/**
 * Menghitung rincian dan total Uang Harian resmi berdasarkan tanggal dan tujuan
 */
export function calculateStandardUangHarian(
  destination: string = "",
  tglBerangkat: string = "",
  tglKembali: string = "",
  fallbackPlace: string = ""
): StandardUangHarianResult {
  const isJatim = isJawaTimurDestination(destination, fallbackPlace);
  const dailyRate = isJatim ? STANDARD_RATE_JAWA_TIMUR : 0;
  const durasi = calculateDuration(tglBerangkat, tglKembali);
  const effectiveDays = durasi > 0 ? durasi : 1;
  const totalJumlah = dailyRate > 0 ? dailyRate * effectiveDays : 0;

  const kotaLabel = destination.trim() || (isJatim ? "Surabaya / Jawa Timur" : "Kota Tujuan");
  const detailText = isJatim
    ? `${kotaLabel} ${effectiveDays} hari (@Rp ${dailyRate.toLocaleString("id-ID")})`
    : `${kotaLabel} ${effectiveDays} hari`;

  return {
    isJatim,
    dailyRate,
    durasi,
    effectiveDays,
    totalJumlah,
    detailText,
    kotaLabel
  };
}
