import { Employee } from "@/types";
import { calculateDuration } from "./utils";

// Standar Biaya Masukan (SBM) Uang Harian Perjalanan Dinas
export const STANDARD_RATE_JAWA_BARAT = 430000; // Rp 430.000 / hari
export const STANDARD_RATE_JAWA_TENGAH = 370000; // Rp 370.000 / hari
export const STANDARD_RATE_YOGYAKARTA = 420000; // Rp 420.000 / hari
export const STANDARD_RATE_JAWA_TIMUR = 410000; // Rp 410.000 / hari (Luar Daerah Jawa Timur)
export const STANDARD_RATE_JEMBER = 160000; // Rp 160.000 / hari (Khusus Perjalanan Dalam Daerah Jember)
export const STANDARD_RATE_BALI = 480000; // Rp 480.000 / hari
export const STANDARD_RATE_BANTEN = 370000; // Rp 370.000 / hari

// Uang Representatif Khusus Kepala Dinas (Akhmad Helmi Luqman, S.Sos., M.M) di luar Jember
export const STANDARD_RATE_REPRESENTATIF = 150000; // Rp 150.000 / hari

export type SbmRegionId =
  | "jember"
  | "yogyakarta"
  | "bali"
  | "banten"
  | "jawa_tengah"
  | "jawa_barat"
  | "jawa_timur";

export interface SbmRegionInfo {
  id: SbmRegionId;
  label: string;
  shortLabel: string;
  defaultCityLabel: string;
  rate: number;
  isJember: boolean;
  isJatim: boolean;
}

// Daftar 38 Kabupaten & Kota di Provinsi Jawa Timur (untuk dropdown/autocomplete jika dibutuhkan)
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
  "Ponorogo",
] as const;

const JEMBER_KEYWORDS = [
  "jember",
  "dalam daerah",
  "kabupaten jember",
  "kab jember",
  "pemkab jember",
] as const;

const YOGYAKARTA_KEYWORDS = [
  "yogyakarta",
  "di yogyakarta",
  "d i yogyakarta",
  "daerah istimewa yogyakarta",
  "diy",
  "d i y",
  "jogja",
  "jogjakarta",
  "sleman",
  "bantul",
  "kulon progo",
  "kulonprogo",
  "gunungkidul",
  "gunung kidul",
] as const;

const BALI_KEYWORDS = [
  "bali",
  "denpasar",
  "badung",
  "kuta",
  "nusa dua",
  "nusadua",
  "seminyak",
  "ubud",
  "gianyar",
  "tabanan",
  "buleleng",
  "singaraja",
  "karangasem",
  "klungkung",
  "bangli",
  "jembrana",
  "sanur",
  "jimbaran",
  "canggu",
  "legian",
] as const;

const BANTEN_KEYWORDS = [
  "banten",
  "serang",
  "cilegon",
  "tangerang selatan",
  "tangerang",
  "tangsel",
  "serpong",
  "bsd",
  "pamulang",
  "ciputat",
  "bintaro",
  "pandeglang",
  "lebak",
  "rangkasbitung",
  "anyer",
  "merak",
  "karawaci",
  "alam sutera",
] as const;

const JAWA_TENGAH_KEYWORDS = [
  "jawa tengah",
  "jateng",
  "central java",
  "semarang",
  "surakarta",
  "solo",
  "magelang",
  "pekalongan",
  "salatiga",
  "tegal",
  "banyumas",
  "purwokerto",
  "cilacap",
  "brebes",
  "kudus",
  "jepara",
  "pati",
  "demak",
  "kendal",
  "klaten",
  "boyolali",
  "sragen",
  "karanganyar",
  "wonogiri",
  "kebumen",
  "purworejo",
  "wonosobo",
  "temanggung",
  "banjarnegara",
  "purbalingga",
  "pemalang",
  "batang",
  "blora",
  "rembang",
  "grobogan",
  "purwodadi",
  "sukoharjo",
  "ungaran",
  "slawi",
  "kajen",
] as const;

const JAWA_BARAT_KEYWORDS = [
  "jawa barat",
  "jabar",
  "west java",
  "bandung",
  "bekasi",
  "bogor",
  "depok",
  "cimahi",
  "tasikmalaya",
  "tasik",
  "cirebon",
  "sukabumi",
  "banjar",
  "kota banjar",
  "karawang",
  "purwakarta",
  "subang",
  "garut",
  "ciamis",
  "kuningan",
  "majalengka",
  "sumedang",
  "indramayu",
  "cianjur",
  "pangandaran",
  "cikarang",
  "cibinong",
  "soreang",
  "lembang",
  "sentul",
] as const;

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
  "bondowoso",
  "situbondo",
  "banyuwangi",
  "pacitan",
  "ponorogo",
  "kepanjen",
  "caruban",
  "kraksaan",
  "kanigoro",
  "jawa timur",
  "jatim",
  "east java",
] as const;

export const SBM_REGIONS: Record<SbmRegionId, SbmRegionInfo> = {
  jember: {
    id: "jember",
    label: "Dalam Daerah (Jember)",
    shortLabel: "Jember",
    defaultCityLabel: "Jember (Dalam Daerah)",
    rate: STANDARD_RATE_JEMBER,
    isJember: true,
    isJatim: false,
  },
  jawa_barat: {
    id: "jawa_barat",
    label: "Jawa Barat",
    shortLabel: "Jabar",
    defaultCityLabel: "Jawa Barat",
    rate: STANDARD_RATE_JAWA_BARAT,
    isJember: false,
    isJatim: false,
  },
  jawa_tengah: {
    id: "jawa_tengah",
    label: "Jawa Tengah",
    shortLabel: "Jateng",
    defaultCityLabel: "Jawa Tengah",
    rate: STANDARD_RATE_JAWA_TENGAH,
    isJember: false,
    isJatim: false,
  },
  yogyakarta: {
    id: "yogyakarta",
    label: "DI Yogyakarta",
    shortLabel: "DIY",
    defaultCityLabel: "Yogyakarta",
    rate: STANDARD_RATE_YOGYAKARTA,
    isJember: false,
    isJatim: false,
  },
  jawa_timur: {
    id: "jawa_timur",
    label: "Jawa Timur",
    shortLabel: "Jatim",
    defaultCityLabel: "Surabaya / Jawa Timur",
    rate: STANDARD_RATE_JAWA_TIMUR,
    isJember: false,
    isJatim: true,
  },
  bali: {
    id: "bali",
    label: "Bali",
    shortLabel: "Bali",
    defaultCityLabel: "Bali",
    rate: STANDARD_RATE_BALI,
    isJember: false,
    isJatim: false,
  },
  banten: {
    id: "banten",
    label: "Banten",
    shortLabel: "Banten",
    defaultCityLabel: "Banten",
    rate: STANDARD_RATE_BANTEN,
    isJember: false,
    isJatim: false,
  },
};

function normalizeDestinationText(destination?: string, fallbackPlace?: string): string {
  const primary = (destination || "").trim();
  const raw = (primary || (fallbackPlace || "").trim()).toLowerCase();
  if (!raw) return "";
  return raw.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function matchesWholeKeyword(normalized: string, keywords: readonly string[]): boolean {
  if (!normalized) return false;
  const padded = ` ${normalized} `;
  return keywords.some((kw) => padded.includes(` ${kw} `));
}

/**
 * Memeriksa apakah pegawai adalah Kepala Dinas (Akhmad Helmi Luqman, S.Sos., M.M)
 */
export function isRepresentatifEligibleEmployee(emp: Pick<Employee, "nama" | "nip">): boolean {
  const nipDigits = (emp.nip || "").replace(/\D/g, "");
  if (nipDigits === "197605071996021004") return true;
  const normName = (emp.nama || "").toLowerCase().replace(/[^a-z]/g, "");
  return normName.includes("akhmadhelmiluqman");
}

/**
 * Memeriksa apakah lokasi atau kota tujuan adalah dalam daerah Kabupaten Jember
 */
export function isJemberDestination(destination?: string, fallbackPlace?: string): boolean {
  const normalized = normalizeDestinationText(destination, fallbackPlace);
  return matchesWholeKeyword(normalized, JEMBER_KEYWORDS);
}

/**
 * Memeriksa apakah lokasi atau kota tujuan berada di wilayah Jawa Timur (Luar Daerah Jember)
 */
export function isJawaTimurDestination(destination?: string, fallbackPlace?: string): boolean {
  const normalized = normalizeDestinationText(destination, fallbackPlace);
  if (!normalized || matchesWholeKeyword(normalized, JEMBER_KEYWORDS)) {
    return false;
  }
  return matchesWholeKeyword(normalized, JATIM_KEYWORDS);
}

/**
 * Mendeteksi wilayah SBM Uang Harian dari lokasi tujuan atau tempat kegiatan
 */
export function getSbmRegion(destination?: string, fallbackPlace?: string): SbmRegionInfo | null {
  const normalized = normalizeDestinationText(destination, fallbackPlace);
  if (!normalized) return null;

  if (matchesWholeKeyword(normalized, JEMBER_KEYWORDS)) {
    return SBM_REGIONS.jember;
  }
  if (matchesWholeKeyword(normalized, YOGYAKARTA_KEYWORDS)) {
    return SBM_REGIONS.yogyakarta;
  }
  if (matchesWholeKeyword(normalized, BALI_KEYWORDS)) {
    return SBM_REGIONS.bali;
  }
  if (matchesWholeKeyword(normalized, BANTEN_KEYWORDS)) {
    return SBM_REGIONS.banten;
  }
  if (matchesWholeKeyword(normalized, JAWA_TENGAH_KEYWORDS)) {
    return SBM_REGIONS.jawa_tengah;
  }
  if (matchesWholeKeyword(normalized, JAWA_BARAT_KEYWORDS)) {
    return SBM_REGIONS.jawa_barat;
  }
  if (matchesWholeKeyword(normalized, JATIM_KEYWORDS)) {
    return SBM_REGIONS.jawa_timur;
  }

  return null;
}

/**
 * Mendapatkan tarif uang harian standar berdasarkan kota/provinsi tujuan SBM:
 * - Jember (Dalam Daerah): Rp 160.000 / hari
 * - Jawa Tengah & Banten: Rp 370.000 / hari
 * - Jawa Timur (luar Jember): Rp 410.000 / hari
 * - Yogyakarta: Rp 420.000 / hari
 * - Jawa Barat: Rp 430.000 / hari
 * - Bali: Rp 480.000 / hari
 */
export function getStandardDailyRate(destination?: string, fallbackPlace?: string): number {
  return getSbmRegion(destination, fallbackPlace)?.rate ?? 0;
}

export interface StandardUangHarianResult {
  regionId: SbmRegionId | null;
  regionLabel: string;
  hasStandardRate: boolean;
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
 * Menghitung rincian dan total Uang Harian resmi berdasarkan tanggal dan tujuan SBM.
 */
export function calculateStandardUangHarian(
  destination: string = "",
  tglBerangkat: string = "",
  tglKembali: string = "",
  fallbackPlace: string = ""
): StandardUangHarianResult {
  const region = getSbmRegion(destination, fallbackPlace);
  const isJember = region?.isJember ?? false;
  const isJatim = region?.isJatim ?? false;
  const dailyRate = region?.rate ?? 0;

  const durasi = calculateDuration(tglBerangkat, tglKembali);
  const effectiveDays = durasi > 0 ? durasi : 1;
  const totalJumlah = dailyRate > 0 ? dailyRate * effectiveDays : 0;

  const kotaLabel = destination.trim() || region?.defaultCityLabel || "Kota Tujuan";
  const detailText = `${kotaLabel} ${effectiveDays} hari`;

  return {
    regionId: region?.id ?? null,
    regionLabel: region?.label ?? "",
    hasStandardRate: dailyRate > 0,
    isJatim,
    isJember,
    dailyRate,
    durasi,
    effectiveDays,
    totalJumlah,
    detailText,
    kotaLabel,
  };
}

export interface StandardRepresentatifResult {
  eligible: boolean;
  isJember: boolean;
  hasDestination: boolean;
  dailyRate: number;
  durasi: number;
  effectiveDays: number;
  totalJumlah: number;
  detailText: string;
  kotaLabel: string;
}

/**
 * Menghitung Uang Representatif khusus Akhmad Helmi Luqman, S.Sos., M.M:
 * - Rp 150.000 / hari untuk seluruh perjalanan dinas KECUALI dalam daerah Jember
 */
export function calculateStandardRepresentatif(
  emp: Pick<Employee, "nama" | "nip">,
  destination: string = "",
  tglBerangkat: string = "",
  tglKembali: string = "",
  fallbackPlace: string = ""
): StandardRepresentatifResult {
  const isKadis = isRepresentatifEligibleEmployee(emp);
  const hasDestination = Boolean((destination || fallbackPlace || "").trim());
  const isJember = isJemberDestination(destination, fallbackPlace);
  const eligible = isKadis && hasDestination && !isJember;

  const durasi = calculateDuration(tglBerangkat, tglKembali);
  const effectiveDays = durasi > 0 ? durasi : 1;
  const dailyRate = eligible ? STANDARD_RATE_REPRESENTATIF : 0;
  const totalJumlah = eligible ? dailyRate * effectiveDays : 0;

  const region = getSbmRegion(destination, fallbackPlace);
  const kotaLabel = destination.trim() || region?.defaultCityLabel || "Luar Daerah";
  const detailText = `${kotaLabel} ${effectiveDays} hari`;

  return {
    eligible,
    isJember,
    hasDestination,
    dailyRate,
    durasi,
    effectiveDays,
    totalJumlah,
    detailText,
    kotaLabel,
  };
}

