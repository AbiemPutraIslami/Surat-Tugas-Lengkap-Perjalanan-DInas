import { Employee, KopVariant, SuratData } from "@/types";
import {
  calculateDuration,
  formatNIP,
  formatPangkatGol,
  formatTanggal,
  getHari,
  getPenggunaAnggaran,
  isValidNip,
  parseLocalDate,
} from "./utils";
import { terbilang } from "./terbilang";
import { JEMBER_LOGO_BASE64 } from "./logo-jember";
import { DEFAULT_EMPLOYEES } from "./initial-employees";
import { isJemberDestination } from "./rate-standards";

export interface KopConfig {
  id: KopVariant;
  label: string;
  line1: string; // Arial 14pt regular
  line2: string; // Arial 20pt bold
  line3: string; // Arial 12pt regular
  line4: string; // Arial 12pt regular (or prefix before line4Email)
  line4Email?: string; // Optional underlined email shown after line4
  line5?: string; // Optional website line (Arial 12pt underlined)
}

/**
 * Konfigurasi dua varian kop surat resmi Pemerintah Kabupaten Jember.
 * Ukuran font resmi:
 * - Baris 1: Arial 14pt
 * - Baris 2: Arial 20pt Bold
 * - Baris 3-5: Arial 12pt
 */
export const KOP_VARIANTS: Record<KopVariant, KopConfig> = {
  diskominfo: {
    id: "diskominfo",
    label: "Kop Diskominfo",
    line1: "PEMERINTAH KABUPATEN JEMBER",
    line2: "DINAS KOMUNIKASI DAN INFORMATIKA",
    line3: "Jalan Nusantara Nomor 2, Kaliwates, Jember, Jawa Timur 68133",
    line4: "Telepon (0331) 5102507, Email: ",
    line4Email: "diskominfo@jemberkab.go.id",
    line5: "www.diskominfo.jemberkab.go.id",
  },
  sekda: {
    id: "sekda",
    label: "Kop Sekretaris Daerah",
    line1: "PEMERINTAH KABUPATEN JEMBER",
    line2: "SEKRETARIAT DAERAH",
    line3: "Jl. Sudarman Nomor 1 Jemberlor, Patrang, Jember, Jawa Timur 68118",
    line4: "Telepon (0331) 428824, Laman jemberkab.go.id",
  },
};

export interface SuratTugasPegawaiRow {
  no: number;
  id: string;
  nama: string;
  nipRaw: string;
  nipFormatted: string;
  hasValidNip: boolean;
  pangkatGol: string;
  jabatan: string;
  kedudukan: "Ketua Tim" | "Anggota";
}

export interface SuratTugasUntukItem {
  label: string;
  text: string;
}

export interface SuratTugasSingleFormat {
  dasarText: string | null;
  untukLeadText: string;
  hariTanggalGabungan: string;
  pukulText: string;
  tempatText: string;
  penutupText: string;
}

export interface SuratTugasSPPDData {
  lembarKe: string;
  kodeNo: string;
  nomor: string;
  row1Label?: string;
  spdTitle?: string;
  labelJabatan?: string;
  labelTglKembali?: string;
  asistenOnlySignature?: boolean;
  pejabatPerintah: string;
  pelaksana: SuratTugasPegawaiRow;
  tingkatBiaya: string;
  maksud: string;
  alatAngkut: string;
  tempatBerangkat: string;
  tempatTujuan: string;
  lamanya: string;
  tglBerangkat: string;
  tglKembali: string;
  pengikut: SuratTugasPegawaiRow[];
  instansiAnggaran: string;
  kodeRekening: string;
  keteranganLain: string;
}

export interface NotaDinasData {
  yth: string;
  dari: string;
  tembusan: string;
  tanggal: string;
  nomor: string;
  sifat: string;
  lampiran: string;
  hal: string;
  paragraf1: string;
  paragraf2: string;
  paragraf3: string;
  penandatanganJabatan: string;
  penandatanganNama: string;
  penandatanganPangkatGol: string;
  penandatanganNip: string;
  parafHierarki: string[];
}

export interface VisumSPDData {
  berangkatDari: string;
  tujuan: string;
  pejabatJabatan: string;
  pejabatNama: string;
  pejabatPangkatGol: string;
  pejabatNip: string;
  catatanPemeriksaan: string;
}

export interface SuratTugasPacketBundle {
  mode: "staff-only" | "kadis-only" | "kadis-and-staff";
  hasKadis: boolean;
  hasStaff: boolean;
  kadisStructure: SuratTugasStructure | null;
  staffStructure: SuratTugasStructure | null;
  notaDinas: NotaDinasData | null;
  visum: VisumSPDData | null;
  filenameBase: string;
}

export const KADIS_NIP_DIGITS = "197605071996021004";
export const KADIS_NAMA = "Akhmad Helmi Luqman, S.Sos., M.M.";
export const KADIS_PANGKAT_GOL = "Pembina Utama Muda / IV.c";
export const KADIS_NIP_FORMATTED = "19760507 199602 1 004";
export const KADIS_JABATAN = "Kepala Dinas Komunikasi dan Informatika";

export const SEKDA_ASISTEN_NAMA = "Ir. Imam Sudarmaji, M.Si";
export const SEKDA_ASISTEN_PANGKAT_GOL = "Pembina Utama Muda / IV.c";
export const SEKDA_ASISTEN_NIP_FORMATTED = "19690913 199501 1 002";

export function isKepalaDinasEmployee(emp: Pick<Employee, "nama" | "nip">): boolean {
  const nipDigits = (emp.nip || "").replace(/\D/g, "");
  if (nipDigits === KADIS_NIP_DIGITS) return true;
  const normName = (emp.nama || "").toLowerCase().replace(/[^a-z]/g, "");
  return normName.includes("akhmadhelmiluqman");
}

function ensureTahunSuffix(text: string, tahun: number): string {
  const trimmed = (text || "").trim().replace(/\.+$/, "");
  if (!trimmed) return `Tahun ${tahun}`;
  if (/tahun\s+\d{4}/i.test(trimmed)) return trimmed;
  return `${trimmed} Tahun ${tahun}`;
}

export interface SuratTugasLaporanData {
  kepada: string;
  dari: string;
  tanggal: string;
  perihal: string;
  dasarSuratTugas: string;
  dasarUndangan: string | null;
  hariTanggal: string;
  pukul: string;
  tempat: string;
  pelaksanaList: SuratTugasPegawaiRow[];
  hasilKunjungan: string;
  permasalahan: string;
  penyelesaian: string;
  saran: string;
  catatanTambahan: string;
}

export interface SuratTugasStructure {
  kop: KopConfig;
  logoSrc: string;
  judul: string;
  tahun: number;
  noSuratFormatted: string;
  dasarText: string | null;
  memerintahkan: string;
  isSinglePegawai: boolean;
  isLampiranMode: boolean; // >=3 pegawai: Halaman 1 "Terlampir", Halaman 2+ tabel daftar pegawai
  pegawai: SuratTugasPegawaiRow[];
  untukList: SuratTugasUntukItem[];
  singleFormat: SuratTugasSingleFormat;
  sppd: SuratTugasSPPDData;
  sppdList: SuratTugasSPPDData[];
  laporan: SuratTugasLaporanData;
  tandaTangan: {
    tempat: string;
    tanggal: string;
    prefix?: string;
    jabatan: string;
    jabatanLines: string[];
    nama: string;
    pangkatGol: string;
    nipText: string;
    showParafKoordinasi: boolean;
    parafLabel: string;
    tembusan: string[];
  };
  filenameBase: string;
}

/**
 * Validasi logo base64 agar tidak menggunakan string placeholder rusak.
 * Jika logoUrl kosong/tidak valid, otomatis jatuh kembali ke logo Kab. Jember bawaan.
 */
export function resolveSuratTugasLogo(logoUrl?: string): string {
  if (
    logoUrl &&
    typeof logoUrl === "string" &&
    logoUrl.startsWith("data:image/") &&
    !logoUrl.includes("UGxlYXNlIHNldCBhIHVzZXItYWdlbnQ") &&
    logoUrl.length >= 500
  ) {
    return logoUrl;
  }
  return JEMBER_LOGO_BASE64;
}

/**
 * Format hari/tanggal pelaksanaan mengikuti logika doc-generator.ts
 * Contoh 1 hari: "Senin / 19 Desember 2026"
 * Contoh >1 hari: "Senin - Rabu / 19 - 21 Desember 2026"
 */
function buildHariTanggalGabungan(tglBerangkat?: string, tglKembali?: string): string {
  if (!tglBerangkat) return "........";
  const end = tglKembali || tglBerangkat;

  if (tglBerangkat === end) {
    return `${getHari(tglBerangkat)} / ${formatTanggal(tglBerangkat)}`;
  }

  const hariGabungan = `${getHari(tglBerangkat)} - ${getHari(end)}`;
  if (tglBerangkat.slice(0, 7) === end.slice(0, 7)) {
    return `${hariGabungan} / ${parseLocalDate(tglBerangkat).getDate()} - ${formatTanggal(end)}`;
  }
  return `${hariGabungan} / ${formatTanggal(tglBerangkat)} - ${formatTanggal(end)}`;
}

/**
 * Mencari pangkat/golongan pejabat penandatangan dari master pegawai atau data PA.
 */
function resolveSignatoryPangkatGol(
  nipPejabat: string,
  namaPejabat: string,
  refDate?: string
): string {
  const nipDigits = nipPejabat.replace(/\D/g, "");
  const normNama = namaPejabat.toLowerCase().replace(/[^a-z]/g, "");

  const matched = DEFAULT_EMPLOYEES.find((emp) => {
    const empNip = (emp.nip || "").replace(/\D/g, "");
    if (nipDigits.length >= 8 && empNip === nipDigits) return true;
    const empNama = (emp.nama || "").toLowerCase().replace(/[^a-z]/g, "");
    return normNama.length > 6 && (empNama === normNama || normNama.startsWith(empNama));
  });

  if (matched) {
    const formatted = formatPangkatGol(matched.pangkat, matched.golongan);
    if (formatted !== "-") return formatted;
  }

  const pa = getPenggunaAnggaran(refDate);
  const paNipDigits = (pa.nip || "").replace(/\D/g, "");
  if (nipDigits && paNipDigits && nipDigits === paNipDigits) {
    // Normalisasi "Pembina Utama Muda IV.c" -> "Pembina Utama Muda / IV.c"
    const matchGol = pa.pangkat.match(/^(.*?)\s+((?:IV|III|II|I)\.[a-e])$/i);
    if (matchGol) {
      return `${matchGol[1].trim()} / ${matchGol[2]}`;
    }
    return pa.pangkat;
  }

  return "";
}

/**
 * Memecah jabatan penandatangan agar rapi 2 baris seperti PDF referensi:
 * "Kepala Dinas Komunikasi dan Informatika" / "Kabupaten Jember"
 */
function resolveJabatanLines(rawJabatan: string, kopVariant: KopVariant): string[] {
  const trimmed = rawJabatan.trim();
  const isGenericPA = !trimmed || /^pengguna\s+anggaran$/i.test(trimmed);

  if (isGenericPA) {
    return kopVariant === "sekda"
      ? ["Sekretaris Daerah", "Kabupaten Jember"]
      : ["Kepala Dinas Komunikasi dan Informatika", "Kabupaten Jember"];
  }

  const jemberMatch = trimmed.match(/^(.*?)\s+(Kabupaten\s+Jember)$/i);
  if (jemberMatch && jemberMatch[1].trim()) {
    return [jemberMatch[1].trim(), jemberMatch[2].trim()];
  }

  return [trimmed, "Kabupaten Jember"];
}

/**
 * Satu sumber kebenaran struktur Surat Tugas untuk Preview A4 (HTML),
 * Unduh PDF (html2canvas + jsPDF), dan Unduh Word (.docx via library docx).
 * Struktur 1 pegawai mengikuti persis PDF referensi pengguna.
 */
export function buildSuratTugasStructure(
  surat: SuratData,
  pegawaiArr: Employee[],
  kopVariant: KopVariant = "diskominfo",
  logoUrl?: string
): SuratTugasStructure {
  const safeKopVariant: KopVariant = kopVariant === "sekda" ? "sekda" : "diskominfo";
  const kop = KOP_VARIANTS[safeKopVariant];
  const logoSrc = resolveSuratTugasLogo(logoUrl);

  const suratYear = surat.tglBerangkat
    ? parseLocalDate(surat.tglBerangkat).getFullYear()
    : surat.tglSurat
    ? parseLocalDate(surat.tglSurat).getFullYear()
    : 2026;

  const trimmedNoSurat = (surat.noSurat || "").trim();
  const noSuratFormatted = trimmedNoSurat
    ? trimmedNoSurat.includes("/")
      ? trimmedNoSurat
      : `800.1.11.1/${trimmedNoSurat}/35.09.323/${suratYear}`
    : `800.1.11.1/......../35.09.323/${suratYear}`;

  const asalSurat = (surat.asalSurat || "").trim();
  const noSuratAsal = (surat.noSuratAsal || "").trim();
  const maksud = (surat.maksudPerjalanan || "").trim();

  let dasarText: string | null = null;
  if (asalSurat && noSuratAsal) {
    dasarText = `Surat dari ${asalSurat} Nomor: ${noSuratAsal}`;
  } else if (asalSurat) {
    dasarText = `Surat dari ${asalSurat}`;
  } else if (noSuratAsal) {
    dasarText = `Surat Nomor: ${noSuratAsal}`;
  }

  // Format Dasar sesuai PDF referensi — dihilangkan jika Asal Surat & Nomor Surat Asal kosong
  let dasarSingleText: string | null = null;
  if (asalSurat && noSuratAsal) {
    dasarSingleText = `Surat dari ${asalSurat} Nomor: ${noSuratAsal} tentang ${maksud || "........"} Tahun ${suratYear}`;
  } else if (asalSurat) {
    dasarSingleText = `Surat dari ${asalSurat} tentang ${maksud || "........"} Tahun ${suratYear}`;
  } else if (noSuratAsal) {
    dasarSingleText = `Surat Nomor: ${noSuratAsal} tentang ${maksud || "........"} Tahun ${suratYear}`;
  }

  const normalizeEmployeeName = (raw: string): string => {
    const trimmed = (raw || "").trim();
    if (/^Akhmad Helmi Luqman,\s*S\.Sos\.?$/i.test(trimmed)) {
      return "Akhmad Helmi Luqman, S.Sos., M.M";
    }
    return trimmed;
  };

  const pegawai: SuratTugasPegawaiRow[] = pegawaiArr.map((emp, idx) => {
    const validNip = isValidNip(emp.nip);
    return {
      no: idx + 1,
      id: emp.id || `emp-${idx}`,
      nama: normalizeEmployeeName(emp.nama) || "........",
      nipRaw: (emp.nip || "").trim(),
      nipFormatted: validNip ? formatNIP(emp.nip) : (emp.nip || "").trim() || "-",
      hasValidNip: validNip,
      pangkatGol: formatPangkatGol(emp.pangkat, emp.golongan),
      jabatan: (emp.jabatan || "").trim() || "-",
      kedudukan: idx === 0 ? "Ketua Tim" : "Anggota",
    };
  });

  const durasiHari = calculateDuration(surat.tglBerangkat, surat.tglKembali);
  const durasiText =
    durasiHari > 0
      ? `${durasiHari} (${terbilang(durasiHari).toLowerCase()}) hari`
      : "........";

  const tempatGabungan = [surat.tempat, surat.tempatTujuan]
    .map((v) => (v || "").trim())
    .filter(Boolean)
    .join(", ");

  const tglBerangkatText = surat.tglBerangkat ? formatTanggal(surat.tglBerangkat) : "........";
  const tglKembaliText = surat.tglKembali ? formatTanggal(surat.tglKembali) : "........";

  const untukList: SuratTugasUntukItem[] = [
    {
      label: "1.",
      text: `Melaksanakan perjalanan dinas dalam rangka : ${maksud || "........"}`,
    },
    {
      label: "2.",
      text: `Tempat Pelaksanaan : ${tempatGabungan || "........"}`,
    },
    {
      label: "3.",
      text: `Waktu Pelaksanaan : Selama ${durasiText}, terhitung mulai tanggal ${tglBerangkatText} s/d ${tglKembaliText}.`,
    },
    {
      label: "4.",
      text: `Biaya yang timbul sebagai akibat diterbitkannya Surat Tugas ini dibebankan pada Dokumen Pelaksanaan Anggaran (DPA) Dinas Komunikasi dan Informatika Kabupaten Jember Tahun Anggaran ${suratYear}.`,
    },
    {
      label: "5.",
      text: "Setelah melaksanakan tugas, segera melaporkan hasil pelaksanaan kegiatan kepada pejabat pemberi tugas.",
    },
  ];

  const untukLeadText = asalSurat
    ? `Menghadiri ${maksud || "........"} yang diselenggarakan oleh ${asalSurat}.`
    : `Menghadiri ${maksud || "........"}.`;

  const singleFormat: SuratTugasSingleFormat = {
    dasarText: dasarSingleText,
    untukLeadText,
    hariTanggalGabungan: buildHariTanggalGabungan(surat.tglBerangkat, surat.tglKembali),
    pukulText: "08.00 s.d Selesai",
    tempatText: tempatGabungan || "........",
    penutupText: "Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.",
  };

  const nipPejabat = (surat.pejabatPenandatangan?.nip || "").trim();
  const namaPejabat = normalizeEmployeeName(surat.pejabatPenandatangan?.nama || "");
  const nipText = isValidNip(nipPejabat)
    ? `NIP. ${formatNIP(nipPejabat)}`
    : nipPejabat
    ? `NIP. ${nipPejabat}`
    : "";

  const isSekda = safeKopVariant === "sekda";
  const jabatanRaw = (surat.pejabatPenandatangan?.jabatan || "").trim();

  // Penandatangan mengikuti pilihan Kop Surat:
  // - Kop Dinas Komunikasi dan Informatika -> Akhmad Helmi Luqman, S.Sos., M.M
  // - Kop Sekretariat Daerah -> an. Sekretaris Daerah / Asisten Administrasi Umum, Ir. Imam Sudarmaji, M.Si
  const tandaTanganPrefix = isSekda ? "an." : undefined;
  const jabatanLines = isSekda
    ? ["Sekretaris Daerah", "Asisten Administrasi Umum"]
    : ["Kepala Dinas Komunikasi dan Informatika", "Kabupaten Jember"];
  const namaPejabatFinal = isSekda
    ? "Ir. Imam Sudarmaji, M.Si"
    : "Akhmad Helmi Luqman, S.Sos., M.M";
  const pangkatGolPejabat = "Pembina Utama Muda / IV.c";
  const nipTextFinal = isSekda
    ? "NIP. 19690913 199501 1 002"
    : "NIP. 19760507 199602 1 004";
  const jabatanFinal = isSekda
    ? "an. Sekretaris Daerah Asisten Administrasi Umum"
    : "Kepala Dinas Komunikasi dan Informatika Kabupaten Jember";

  // Keep references to legacy helper vars so unused warnings are avoided
  void nipPejabat;
  void namaPejabat;
  void nipText;
  void jabatanRaw;
  void resolveJabatanLines;
  void resolveSignatoryPangkatGol;

  const ketuaNama = pegawaiArr[0]?.nama || "Pegawai";
  const cleanKetuaName = ketuaNama.replace(/[^a-zA-Z0-9]/g, "_");
  const ketuaRow: SuratTugasPegawaiRow = pegawai[0] || {
    no: 1,
    id: "ketua-empty",
    nama: "........",
    nipRaw: "",
    nipFormatted: "........",
    hasValidNip: false,
    pangkatGol: "........",
    jabatan: "........",
    kedudukan: "Ketua Tim",
  };

  // Pembebanan anggaran instansi selalu Dinas Komunikasi dan Informatika Kabupaten Jember
  const instansiAnggaran = "Dinas Komunikasi dan Informatika Kabupaten Jember";
  const isJember = isJemberDestination(surat.tempatTujuan, surat.tempat);
  const kodeRekening = isJember ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";
  const tglSuratFormatted = formatTanggal(surat.tglSurat) || formatTanggal(new Date().toISOString());
  const tglLaporanFormatted = surat.tglKembali ? formatTanggal(surat.tglKembali) : tglSuratFormatted;

  const sppdMaksudText = maksud
    ? `${/^menghadiri\b/i.test(maksud) ? maksud : `Menghadiri ${maksud}`}${maksud.endsWith(".") ? "" : "."}`
    : "........";

  const sppdBase = {
    lembarKe: "1",
    kodeNo: "",
    nomor: noSuratFormatted,
    pejabatPerintah: isSekda ? namaPejabatFinal : jabatanLines[0] || jabatanLines.join(" "),
    tingkatBiaya: "-",
    maksud: sppdMaksudText,
    alatAngkut: "Kendaraan Darat",
    tempatBerangkat: "Diskominfo Jember",
    tempatTujuan: tempatGabungan || "........",
    lamanya: durasiText,
    tglBerangkat: tglBerangkatText,
    tglKembali: tglKembaliText,
    instansiAnggaran,
    kodeRekening,
    keteranganLain: "-",
  };

  // Sesuai PDF template: SPD dicopy sebanyak pegawai yang berangkat.
  // Lembar SPD #1 (ketua tim) mencantumkan pegawai lain sebagai pengikut;
  // lembar SPD #2..N mencantumkan pengikut kosong ("1. -").
  const sppdList: SuratTugasSPPDData[] =
    pegawai.length === 0
      ? [{ ...sppdBase, pelaksana: ketuaRow, pengikut: [] }]
      : pegawai.map((emp, idx) => ({
          ...sppdBase,
          pelaksana: emp,
          pengikut: idx === 0 ? pegawai.slice(1) : [],
        }));

  const sppd: SuratTugasSPPDData = sppdList[0];

  const laporan: SuratTugasLaporanData = {
    kepada: jabatanLines.join(" "),
    dari: ketuaRow.nama,
    tanggal: tglLaporanFormatted,
    perihal: `Laporan Hasil ${maksud || "Perjalanan Dinas"}`,
    dasarSuratTugas: `Surat Tugas Nomor: ${noSuratFormatted}`,
    dasarUndangan: singleFormat.dasarText,
    hariTanggal: singleFormat.hariTanggalGabungan,
    pukul: singleFormat.pukulText,
    tempat: singleFormat.tempatText,
    pelaksanaList: pegawai,
    hasilKunjungan: (surat.laporan?.hasilKunjungan || "").trim(),
    permasalahan: (surat.laporan?.permasalahan || "").trim(),
    penyelesaian: (surat.laporan?.penyelesaian || "").trim(),
    saran: (surat.laporan?.saran || "").trim(),
    catatanTambahan: (surat.laporan?.catatanTambahan || "").trim(),
  };

  return {
    kop,
    logoSrc,
    judul: "SURAT TUGAS",
    tahun: suratYear,
    noSuratFormatted,
    dasarText,
    memerintahkan: "MEMERINTAHKAN :",
    isSinglePegawai: pegawaiArr.length === 1,
    isLampiranMode: pegawaiArr.length >= 3,
    pegawai,
    untukList,
    singleFormat,
    sppd,
    sppdList,
    laporan,
    tandaTangan: {
      tempat: "Jember",
      tanggal: tglSuratFormatted,
      prefix: tandaTanganPrefix,
      jabatan: jabatanFinal,
      jabatanLines,
      nama: namaPejabatFinal,
      pangkatGol: pangkatGolPejabat,
      nipText: nipTextFinal,
      showParafKoordinasi: isSekda,
      parafLabel: isSekda ? "Kadis Kominfo" : "",
      tembusan: isSekda ? ["Pj. Sekretaris Daerah"] : [],
    },
    filenameBase: `Surat_Tugas_${cleanKetuaName}`,
  };
}

export interface SuratTugasPageSlice {
  pageIndex: number;
  isFirstPage: boolean;
  isLastPage: boolean;
  pegawaiRows: SuratTugasPegawaiRow[];
  includeUntuk: boolean;
  includeTandaTangan: boolean;
}

/**
 * Memecah konten Surat Tugas ke beberapa halaman A4 (794x1123px) secara konservatif
 * agar tabel pegawai panjang berpindah rapi ke halaman berikutnya dan blok tanda tangan
 * tidak pernah terpotong di tengah batas halaman.
 */
export function paginateSuratTugas(structure: SuratTugasStructure): SuratTugasPageSlice[] {
  const { pegawai, isSinglePegawai, isLampiranMode, singleFormat } = structure;

  // 1-2 pegawai: tampil langsung di halaman 1.
  // >=3 pegawai: halaman 1 menampilkan "Terlampir", daftar lengkap pindah ke halaman Lampiran.
  if (isSinglePegawai || isLampiranMode || pegawai.length <= 2) {
    return [
      {
        pageIndex: 0,
        isFirstPage: true,
        isLastPage: true,
        pegawaiRows: pegawai,
        includeUntuk: true,
        includeTandaTangan: true,
      },
    ];
  }

  // Estimasi konservatif kapasitas blok pegawai bertumpuk (tanpa tabel kotak)
  // pada halaman A4 portrait (794x1123px):
  // - Usable height: ~1041px (padding atas 38px + bawah 44px)
  // - Header hal. 1 (kop + judul + dasar + MEMERINTAHKAN + Kepada): ~315px
  // - Tail (Untuk + penutup + tanda tangan): ~348px
  // - Tinggi 1 blok pegawai (4 baris Arial 12pt + jeda): ~106px
  const dasarExtraLines = singleFormat.dasarText
    ? Math.max(0, Math.ceil(singleFormat.dasarText.length / 66) - 2)
    : 0;
  const untukExtraLines = Math.max(0, Math.ceil(singleFormat.untukLeadText.length / 64) - 2);

  const firstPageFullCapacity = Math.max(4, 6 - dasarExtraLines);
  const nextPageFullCapacity = 9;
  const firstPageWithTailCapacity = Math.max(2, 3 - Math.floor((dasarExtraLines + untukExtraLines) / 2));

  if (pegawai.length <= firstPageWithTailCapacity) {
    return [
      {
        pageIndex: 0,
        isFirstPage: true,
        isLastPage: true,
        pegawaiRows: pegawai,
        includeUntuk: true,
        includeTandaTangan: true,
      },
    ];
  }

  const pages: SuratTugasPageSlice[] = [];
  let cursor = 0;

  while (cursor < pegawai.length) {
    const isFirst = pages.length === 0;
    const capacity = isFirst ? firstPageFullCapacity : nextPageFullCapacity;
    const slice = pegawai.slice(cursor, cursor + capacity);
    cursor += slice.length;
    pages.push({
      pageIndex: pages.length,
      isFirstPage: isFirst,
      isLastPage: false,
      pegawaiRows: slice,
      includeUntuk: false,
      includeTandaTangan: false,
    });
  }

  const lastPage = pages[pages.length - 1];
  const lastPageMaxWithTail = lastPage.isFirstPage
    ? firstPageWithTailCapacity
    : Math.max(3, 6 - untukExtraLines);

  if (lastPage.pegawaiRows.length <= lastPageMaxWithTail) {
    lastPage.includeUntuk = true;
    lastPage.includeTandaTangan = true;
    lastPage.isLastPage = true;
  } else {
    // Pindahkan blok Untuk + penutup + tanda tangan bersama-sama agar tidak ada halaman tanda tangan sendirian
    pages.push({
      pageIndex: pages.length,
      isFirstPage: false,
      isLastPage: true,
      pegawaiRows: [],
      includeUntuk: true,
      includeTandaTangan: true,
    });
  }

  return pages;
}

export interface LampiranPageSlice {
  pageIndex: number;
  isFirstPage: boolean;
  isLastPage: boolean;
  pegawaiRows: SuratTugasPegawaiRow[];
  includeTandaTangan: boolean;
}

/**
 * Memecah daftar pegawai Lampiran Surat Tugas (>=3 orang) per halaman A4 portrait
 * agar tabel rapi dan blok tanda tangan tidak terpotong di batas halaman.
 */
export function paginateLampiranPegawai(pegawai: SuratTugasPegawaiRow[]): LampiranPageSlice[] {
  if (pegawai.length === 0) return [];

  // Kapasitas baris tabel Arial 12pt pada A4 LANDSCAPE (1123x794px):
  // - 3 s/d 12 pegawai cukup 1 lembar penuh bersama tanda tangan (sesuai contoh pengguna)
  // - Jika >12 pegawai, halaman atas dipenuhi dulu lalu sisanya turun ke halaman berikutnya
  const FIRST_MAX_WITH_SIG = 12;
  const FIRST_FULL = 16;
  const NEXT_MAX_WITH_SIG = 14;
  const NEXT_FULL = 18;

  if (pegawai.length <= FIRST_MAX_WITH_SIG) {
    return [
      {
        pageIndex: 0,
        isFirstPage: true,
        isLastPage: true,
        pegawaiRows: pegawai,
        includeTandaTangan: true,
      },
    ];
  }

  const slices: LampiranPageSlice[] = [];
  let cursor = 0;

  while (cursor < pegawai.length) {
    const isFirst = slices.length === 0;
    const capacity = isFirst ? FIRST_FULL : NEXT_FULL;
    const chunk = pegawai.slice(cursor, cursor + capacity);
    cursor += chunk.length;
    slices.push({
      pageIndex: slices.length,
      isFirstPage: isFirst,
      isLastPage: false,
      pegawaiRows: chunk,
      includeTandaTangan: false,
    });
  }

  const last = slices[slices.length - 1];
  const maxWithSig = last.isFirstPage ? FIRST_MAX_WITH_SIG : NEXT_MAX_WITH_SIG;
  if (last.pegawaiRows.length <= maxWithSig) {
    last.isLastPage = true;
    last.includeTandaTangan = true;
  } else {
    // Penuhi halaman atas hingga maxWithSig, pindahkan sisanya ke halaman berikutnya bersama tanda tangan
    const overflow = Math.max(1, last.pegawaiRows.length - maxWithSig);
    const carriedRows = last.pegawaiRows.splice(last.pegawaiRows.length - overflow, overflow);
    slices.push({
      pageIndex: slices.length,
      isFirstPage: false,
      isLastPage: true,
      pegawaiRows: carriedRows,
      includeTandaTangan: true,
    });
  }

  return slices;
}

/**
 * Membangun paket dokumen lengkap sesuai aturan resmi Diskominfo Kabupaten Jember:
 * 1) Kepala Dinas saja -> Nota Dinas (Kop Diskominfo + Paraf Hierarki) + ST Biasa (Kop Setda, 1 orang)
 *    + ST Paraf Koordinasi (Kop Setda, 1 orang) + SPD (Kop Setda, 1 orang) + Visum Belakang (I-VI).
 * 2) Staff saja -> ST (Kop Diskominfo; "Terlampir" jika >=3 staff) + Lampiran Landscape (>=3) + SPD per staff + Laporan.
 * 3) Kepala Dinas + Staff -> Paket Kadis terpisah (Kop Setda, hanya 1 orang Kadis) + Paket Staff (Kop Diskominfo, hanya staff) + Laporan.
 */
export function buildSuratTugasPacketBundle(
  surat: SuratData,
  pegawaiArr: Employee[],
  kopVariant: KopVariant = "diskominfo",
  logoUrl?: string
): SuratTugasPacketBundle {
  const kadisEmployees = pegawaiArr.filter((emp) => isKepalaDinasEmployee(emp));
  const staffEmployees = pegawaiArr.filter((emp) => !isKepalaDinasEmployee(emp));

  const hasKadis = kadisEmployees.length > 0;
  const hasStaff = staffEmployees.length > 0;

  // Kasus tanpa Kadis: tetap mendukung pilihan manual dropdown kop (diskominfo / sekda)
  if (!hasKadis) {
    const staffStructure = buildSuratTugasStructure(surat, pegawaiArr, kopVariant, logoUrl);
    return {
      mode: "staff-only",
      hasKadis: false,
      hasStaff: true,
      kadisStructure: null,
      staffStructure,
      notaDinas: null,
      visum: null,
      filenameBase: staffStructure.filenameBase,
    };
  }

  // Pastikan data Kadis selalu hanya 1 orang dan menggunakan format resmi
  const rawKadis = kadisEmployees[0];
  const singleKadisEmp: Employee = {
    ...rawKadis,
    nama: KADIS_NAMA,
    nip: KADIS_NIP_FORMATTED,
    pangkat: "Pembina Utama Muda",
    golongan: "IV.c",
    jabatan: KADIS_JABATAN,
  };

  const baseKadisStructure = buildSuratTugasStructure(surat, [singleKadisEmp], "sekda", logoUrl);
  const tahun = baseKadisStructure.tahun;
  const asalSurat = (surat.asalSurat || "").trim();
  const noSuratAsal = (surat.noSuratAsal || "").trim();
  const maksudRaw = (surat.maksudPerjalanan || "").trim();
  const maksudDenganTahun = maksudRaw
    ? ensureTahunSuffix(maksudRaw, tahun)
    : `........ Tahun ${tahun}`;
  const tujuanUtama = (surat.tempatTujuan || "").trim() || (surat.tempat || "").trim() || "........";
  const tempatGabungan = baseKadisStructure.singleFormat.tempatText;

  // Format Surat Tugas Kadis sesuai halaman 2 & 3 PDF referensi
  let kadisDasarText: string | null = null;
  if (asalSurat && noSuratAsal) {
    kadisDasarText = `Berdasarkan Surat dari ${asalSurat} Nomor: ${noSuratAsal} tentang ${maksudDenganTahun}.`;
  } else if (asalSurat) {
    kadisDasarText = `Berdasarkan Surat dari ${asalSurat} tentang ${maksudDenganTahun}.`;
  } else if (noSuratAsal) {
    kadisDasarText = `Berdasarkan Surat Nomor: ${noSuratAsal} tentang ${maksudDenganTahun}.`;
  }

  const kadisUntukLead = /^menghadiri\b/i.test(maksudDenganTahun)
    ? `${maksudDenganTahun}.`
    : `Menghadiri ${maksudDenganTahun}.`;

  const kadisSingleFormat: SuratTugasSingleFormat = {
    ...baseKadisStructure.singleFormat,
    dasarText: kadisDasarText,
    untukLeadText: kadisUntukLead,
    pukulText: "07.30 s.d Selesai",
  };

  // Format SPD Kadis sesuai halaman 4 PDF referensi
  const kadisSppd: SuratTugasSPPDData = {
    ...baseKadisStructure.sppd,
    row1Label: "Asisten Administrasi Umum",
    spdTitle: "SURAT PERINTAH PERJALANAN DINAS (SPD)",
    labelJabatan: "b. Jabatan/Instansi",
    labelTglKembali: "c. Tanggal harus kembali/tiba di tempat baru",
    asistenOnlySignature: true,
    pejabatPerintah: SEKDA_ASISTEN_NAMA,
    maksud: kadisUntukLead,
    tempatBerangkat: "Diskominfo Jember",
    tempatTujuan: tempatGabungan.endsWith(".") ? tempatGabungan : `${tempatGabungan}.`,
    pengikut: [],
    keteranganLain: "",
  };

  const kadisStructure: SuratTugasStructure = {
    ...baseKadisStructure,
    isSinglePegawai: true,
    isLampiranMode: false,
    singleFormat: kadisSingleFormat,
    sppd: kadisSppd,
    sppdList: [kadisSppd],
  };

  // Nota Dinas (Halaman 1 PDF referensi — selalu Kop Diskominfo, TTD Kadis, Paraf Hierarki)
  let ndParagraf1 = `Surat dari ${asalSurat || "........"} Nomor: ${noSuratAsal || "........"} tentang ${maksudDenganTahun} yang dilaksanakan pada ${baseKadisStructure.singleFormat.hariTanggalGabungan} di ${tempatGabungan}.`;
  if (!asalSurat && !noSuratAsal) {
    ndParagraf1 = `Sehubungan dengan kegiatan ${maksudDenganTahun} yang dilaksanakan pada ${baseKadisStructure.singleFormat.hariTanggalGabungan} di ${tempatGabungan}.`;
  } else if (!asalSurat) {
    ndParagraf1 = `Surat Nomor: ${noSuratAsal} tentang ${maksudDenganTahun} yang dilaksanakan pada ${baseKadisStructure.singleFormat.hariTanggalGabungan} di ${tempatGabungan}.`;
  } else if (!noSuratAsal) {
    ndParagraf1 = `Surat dari ${asalSurat} tentang ${maksudDenganTahun} yang dilaksanakan pada ${baseKadisStructure.singleFormat.hariTanggalGabungan} di ${tempatGabungan}.`;
  }

  const notaDinas: NotaDinasData = {
    yth: "Asisten Administrasi Umum",
    dari: KADIS_JABATAN,
    tembusan: "-",
    tanggal: baseKadisStructure.tandaTangan.tanggal,
    nomor: baseKadisStructure.noSuratFormatted,
    sifat: "Penting",
    lampiran: "1 (satu) berkas",
    hal: "Permohonan Tanda Tangan Surat Tugas dan SPPD",
    paragraf1: ndParagraf1,
    paragraf2: "Sehubungan dengan hal tersebut, bersama ini terlampir disiapkan nota konsep Surat Tugas dan SPPD.",
    paragraf3: "Demikian disampaikan untuk mohon perkenan tanda tangan.",
    penandatanganJabatan: `${KADIS_JABATAN},`,
    penandatanganNama: KADIS_NAMA,
    penandatanganPangkatGol: KADIS_PANGKAT_GOL,
    penandatanganNip: `NIP. ${KADIS_NIP_FORMATTED}`,
    parafHierarki: ["Sekretaris Dinas", "Kepala Sub Bagian Umum dan Kepegawaian"],
  };

  // Lembar Visum / Belakang SPD (Halaman 5 PDF referensi)
  const visum: VisumSPDData = {
    berangkatDari: "Jember",
    tujuan: tujuanUtama,
    pejabatJabatan: "Asisten Administrasi Umum",
    pejabatNama: SEKDA_ASISTEN_NAMA,
    pejabatPangkatGol: "Pembina Utama Muda / IV c",
    pejabatNip: `NIP. ${SEKDA_ASISTEN_NIP_FORMATTED}`,
    catatanPemeriksaan:
      "Telah diperiksa dengan keterangan bahwa perjalanan tersebut diatas benar dilakukan atas perintahnya dan semata-mata untuk kepentingan jabatan dalam waktu yang sesingkat-singkatnya",
  };

  // Jika ada staff yang ikut, buatkan Surat Tugas + SPD terpisah dengan Kop Diskominfo
  const staffStructure = hasStaff
    ? buildSuratTugasStructure(surat, staffEmployees, "diskominfo", logoUrl)
    : null;

  return {
    mode: hasStaff ? "kadis-and-staff" : "kadis-only",
    hasKadis: true,
    hasStaff,
    kadisStructure,
    staffStructure,
    notaDinas,
    visum,
    filenameBase: hasStaff
      ? "Surat_Tugas_Kadis_dan_Staff"
      : "Surat_Tugas_Kepala_Dinas",
  };
}

