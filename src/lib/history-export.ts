import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { BiayaItem, HistoryItem } from "@/types";
import { calculateDuration, formatTanggal, parseLocalDate } from "./utils";
import { terbilang } from "./terbilang";

export interface HistoryExportMeta {
  monthKey?: string;
  monthLabel: string;
  filterSummary?: string;
  exportedBy?: string;
}

/**
 * Normalizes a date string to YYYY-MM-DD when possible.
 */
export function normalizeDateKey(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return "";
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns the primary YYYY-MM-DD date key for a HistoryItem
 * (departure date -> letter date -> created date).
 */
export function getHistoryItemDateKey(item: HistoryItem): string {
  const surat = item.suratData;
  return (
    normalizeDateKey(surat?.tglBerangkat) ||
    normalizeDateKey(surat?.tglSurat) ||
    normalizeDateKey(item.createdAt)
  );
}

/**
 * Returns YYYY-MM month key for a HistoryItem.
 */
export function getHistoryItemMonthKey(item: HistoryItem): string {
  const dateKey = getHistoryItemDateKey(item);
  return dateKey ? dateKey.slice(0, 7) : "";
}

/**
 * Formats a YYYY-MM month key into Indonesian month & year label (e.g. "Desember 2026").
 */
export function formatMonthKeyLabel(monthKey: string): string {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return "Semua Bulan";
  const [yearStr, monthStr] = monthKey.split("-");
  const date = new Date(Number(yearStr), Number(monthStr) - 1, 1);
  if (isNaN(date.getTime())) return monthKey;
  return date.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
}

/**
 * Safely computes total cost for a single employee inside a history item.
 */
export function getEmployeeBiayaTotal(item: HistoryItem, employeeId: string): number {
  const items = item.biayaMap?.[employeeId] || [];
  return items.reduce((sum, curr) => {
    const val = Number(curr?.jumlah);
    return sum + (Number.isFinite(val) ? val : 0);
  }, 0);
}

/**
 * Safely computes total cost across all assigned employees in a HistoryItem.
 */
export function getHistoryItemTotalBiaya(item: HistoryItem): number {
  const selectedEmps = item.selectedEmployees || [];
  if (selectedEmps.length > 0) {
    return selectedEmps.reduce((sum, emp) => sum + getEmployeeBiayaTotal(item, emp.id), 0);
  }
  return Object.values(item.biayaMap || {})
    .flat()
    .reduce((sum, curr: any) => {
      const val = Number(curr?.jumlah);
      return sum + (Number.isFinite(val) ? val : 0);
    }, 0);
}

function classifyBiayaBreakdown(items: BiayaItem[]): {
  uangHarian: number;
  transport: number;
  penginapan: number;
  lainnya: number;
  total: number;
} {
  let uangHarian = 0;
  let transport = 0;
  let penginapan = 0;
  let lainnya = 0;

  for (const item of items) {
    const amount = Number(item?.jumlah);
    if (!Number.isFinite(amount)) continue;
    const label = `${item?.keterangan || ""} ${item?.detail || ""}`.toLowerCase();

    if (label.includes("uang harian") || label.includes("harian") || label.includes("saku")) {
      uangHarian += amount;
    } else if (
      label.includes("transport") ||
      label.includes("tiket") ||
      label.includes("pesawat") ||
      label.includes("kereta") ||
      label.includes("bbm") ||
      label.includes("tol") ||
      label.includes("perjalanan")
    ) {
      transport += amount;
    } else if (
      label.includes("hotel") ||
      label.includes("penginapan") ||
      label.includes("akomodasi") ||
      label.includes("inap")
    ) {
      penginapan += amount;
    } else {
      lainnya += amount;
    }
  }

  return {
    uangHarian,
    transport,
    penginapan,
    lainnya,
    total: uangHarian + transport + penginapan + lainnya,
  };
}

function sanitizeSpreadsheetText(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  const trimmed = s.trim();
  if (!trimmed || trimmed === "-") return trimmed;
  // Prevent CSV/Excel formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${s}`;
  }
  return s;
}

function escapeCsvField(value: unknown, isNumeric: boolean = false): string {
  if (isNumeric) {
    const num = Number(value);
    return Number.isFinite(num) ? String(num) : "0";
  }
  const safe = sanitizeSpreadsheetText(value);
  if (/[",\r\n;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatCreatedAtSafe(raw?: string): string {
  if (!raw) return "-";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  return d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function formatDurationDays(tglBerangkat?: string, tglKembali?: string): number {
  if (!tglBerangkat && !tglKembali) return 0;
  const start = tglBerangkat || tglKembali || "";
  const end = tglKembali || tglBerangkat || "";
  const startD = parseLocalDate(start);
  const endD = parseLocalDate(end);
  if (isNaN(startD.getTime()) || isNaN(endD.getTime())) return 0;
  return calculateDuration(start, end);
}

function buildExportFileSlug(meta: HistoryExportMeta): string {
  if (meta.monthKey && /^\d{4}-\d{2}$/.test(meta.monthKey)) {
    return meta.monthKey;
  }
  return `semua_${new Date().toISOString().slice(0, 10)}`;
}

/**
 * Exports filtered travel history to CSV with UTF-8 BOM and formula-injection neutralization.
 */
export function exportHistoryToCSV(items: HistoryItem[], meta: HistoryExportMeta): void {
  const header = [
    "No",
    "No. Surat Tugas",
    "Tanggal Surat",
    "Judul Dokumen",
    "Maksud Perjalanan",
    "Tempat Berangkat / Asal",
    "Kota / Tempat Tujuan",
    "Tanggal Berangkat",
    "Tanggal Kembali",
    "Durasi (Hari)",
    "Jumlah Pegawai",
    "Daftar Pegawai Ditugaskan",
    "Total Biaya (Rp)",
    "Dibuat Oleh",
    "Terakhir Diubah Oleh",
    "Waktu Simpan",
  ];

  let grandTotalBiaya = 0;
  let totalPegawaiCount = 0;

  const dataRows = items.map((item, idx) => {
    const surat = item.suratData || ({} as HistoryItem["suratData"]);
    const employees = item.selectedEmployees || [];
    const totalBiaya = getHistoryItemTotalBiaya(item);
    const durasi = formatDurationDays(surat.tglBerangkat, surat.tglKembali);

    grandTotalBiaya += totalBiaya;
    totalPegawaiCount += employees.length;

    const employeeNames =
      employees.length > 0
        ? employees.map((e, i) => `${i + 1}. ${e.nama}${e.nip && e.nip !== "-" ? ` (${e.nip})` : ""}`).join(" | ")
        : "-";

    return [
      escapeCsvField(idx + 1, true),
      escapeCsvField(surat.noSurat || "-"),
      escapeCsvField(surat.tglSurat ? formatTanggal(surat.tglSurat) : "-"),
      escapeCsvField(item.title || "Tanpa Judul"),
      escapeCsvField(surat.maksudPerjalanan || "-"),
      escapeCsvField(surat.tempat || "Jember"),
      escapeCsvField(surat.tempatTujuan || "-"),
      escapeCsvField(surat.tglBerangkat ? formatTanggal(surat.tglBerangkat) : "-"),
      escapeCsvField(surat.tglKembali ? formatTanggal(surat.tglKembali) : "-"),
      escapeCsvField(durasi, true),
      escapeCsvField(employees.length, true),
      escapeCsvField(employeeNames),
      escapeCsvField(totalBiaya, true),
      escapeCsvField(item.createdBy?.email || "-"),
      escapeCsvField(item.updatedBy?.email || item.createdBy?.email || "-"),
      escapeCsvField(formatCreatedAtSafe(item.createdAt)),
    ].join(",");
  });

  const summaryRow = [
    escapeCsvField(""),
    escapeCsvField("JUMLAH TOTAL"),
    escapeCsvField(`Periode: ${meta.monthLabel}`),
    escapeCsvField(`${items.length} Perjalanan`),
    escapeCsvField(meta.filterSummary || "Semua Filter"),
    escapeCsvField(""),
    escapeCsvField(""),
    escapeCsvField(""),
    escapeCsvField(""),
    escapeCsvField(""),
    escapeCsvField(totalPegawaiCount, true),
    escapeCsvField(""),
    escapeCsvField(grandTotalBiaya, true),
    escapeCsvField(meta.exportedBy || "-"),
    escapeCsvField(""),
    escapeCsvField(new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })),
  ].join(",");

  const csvContent = "\uFEFF" + [header.map((h) => escapeCsvField(h)).join(","), ...dataRows, summaryRow].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  saveAs(blob, `rekap_riwayat_sppd_${buildExportFileSlug(meta)}.csv`);
}

/**
 * Exports filtered travel history to an official multi-sheet Excel (.xlsx) monthly recapitulation workbook.
 */
export async function exportHistoryToExcel(items: HistoryItem[], meta: HistoryExportMeta): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sistem Informasi SPPD Diskominfo Kab. Jember";
  wb.created = new Date();

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "FFCBD5E1" } },
    bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "thin", color: { argb: "FFCBD5E1" } },
  };

  // =========================================================================
  // SHEET 1: REKAPITULASI PERJALANAN DINAS (PER SURAT TUGAS)
  // =========================================================================
  const ws = wb.addWorksheet("Rekap Perjalanan Dinas", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
    views: [{ state: "frozen", ySplit: 7 }],
  });

  ws.columns = [
    { key: "no", width: 6 },
    { key: "noSurat", width: 22 },
    { key: "tglSurat", width: 16 },
    { key: "maksud", width: 38 },
    { key: "tujuan", width: 20 },
    { key: "tglBerangkat", width: 16 },
    { key: "tglKembali", width: 16 },
    { key: "durasi", width: 12 },
    { key: "jmlPegawai", width: 12 },
    { key: "pegawai", width: 36 },
    { key: "totalBiaya", width: 20 },
    { key: "pembuat", width: 24 },
  ];

  // Title Header
  ws.mergeCells("A1:L1");
  ws.getCell("A1").value = "PEMERINTAH KABUPATEN JEMBER";
  ws.getCell("A1").font = { name: "Calibri", size: 12, bold: true };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells("A2:L2");
  ws.getCell("A2").value = "DINAS KOMUNIKASI DAN INFORMATIKA";
  ws.getCell("A2").font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF1E3A8A" } };
  ws.getCell("A2").alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells("A3:L3");
  ws.getCell("A3").value = "REKAPITULASI BULANAN RIWAYAT PERJALANAN DINAS (SPPD)";
  ws.getCell("A3").font = { name: "Calibri", size: 12, bold: true };
  ws.getCell("A3").alignment = { horizontal: "center", vertical: "middle" };

  // Metadata bar
  ws.mergeCells("A4:F4");
  ws.getCell("A4").value = `Periode Bulan : ${meta.monthLabel}`;
  ws.getCell("A4").font = { name: "Calibri", size: 10, bold: true };

  ws.mergeCells("G4:L4");
  ws.getCell("G4").value = `Filter Aktif : ${meta.filterSummary || "Semua Data"}`;
  ws.getCell("G4").font = { name: "Calibri", size: 10 };
  ws.getCell("G4").alignment = { horizontal: "right" };

  ws.mergeCells("A5:F5");
  ws.getCell("A5").value = `Jumlah Surat Tugas : ${items.length} Dokumen`;
  ws.getCell("A5").font = { name: "Calibri", size: 10 };

  ws.mergeCells("G5:L5");
  ws.getCell("G5").value = `Diekspor : ${new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}${meta.exportedBy ? ` oleh ${meta.exportedBy}` : ""}`;
  ws.getCell("G5").font = { name: "Calibri", size: 10 };
  ws.getCell("G5").alignment = { horizontal: "right" };

  // Table Headers (Row 7)
  const headersSheet1 = [
    "No",
    "No. Surat Tugas",
    "Tgl. Surat",
    "Maksud Perjalanan / Judul",
    "Kota Tujuan",
    "Tgl. Berangkat",
    "Tgl. Kembali",
    "Durasi (Hari)",
    "Jml. Pegawai",
    "Pegawai Ditugaskan",
    "Total Biaya (Rp)",
    "Dibuat / Diubah Oleh",
  ];
  const headerRow = ws.getRow(7);
  headerRow.height = 28;
  headersSheet1.forEach((title, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = title;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF1E3A8A" } },
      bottom: { style: "thin", color: { argb: "FF1E3A8A" } },
      left: { style: "thin", color: { argb: "FF1E3A8A" } },
      right: { style: "thin", color: { argb: "FF1E3A8A" } },
    };
  });

  let grandTotalBiaya = 0;
  let totalAssignedEmployees = 0;
  let totalDurationDays = 0;
  let rowCursor = 8;

  items.forEach((item, index) => {
    const surat = item.suratData || ({} as HistoryItem["suratData"]);
    const employees = item.selectedEmployees || [];
    const totalBiaya = getHistoryItemTotalBiaya(item);
    const durasi = formatDurationDays(surat.tglBerangkat, surat.tglKembali);

    grandTotalBiaya += totalBiaya;
    totalAssignedEmployees += employees.length;
    totalDurationDays += durasi;

    const employeeListText =
      employees.length > 0
        ? employees.map((e, i) => `${i + 1}. ${e.nama}`).join("\n")
        : "-";

    const row = ws.getRow(rowCursor);
    const creator = item.createdBy?.email || "-";
    const updater = item.updatedBy?.email;
    const userInfo = updater && updater !== creator ? `${creator}\n(Revisi: ${updater})` : creator;

    const values: (string | number)[] = [
      index + 1,
      sanitizeSpreadsheetText(surat.noSurat || "-"),
      surat.tglSurat ? formatTanggal(surat.tglSurat) : "-",
      sanitizeSpreadsheetText(surat.maksudPerjalanan || item.title || "-"),
      sanitizeSpreadsheetText(surat.tempatTujuan || "-"),
      surat.tglBerangkat ? formatTanggal(surat.tglBerangkat) : "-",
      surat.tglKembali ? formatTanggal(surat.tglKembali) : "-",
      durasi,
      employees.length,
      sanitizeSpreadsheetText(employeeListText),
      totalBiaya,
      sanitizeSpreadsheetText(userInfo),
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.font = { name: "Calibri", size: 10 };
      cell.border = thinBorder;

      if (index % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }

      if (colIdx === 0 || colIdx === 2 || colIdx === 5 || colIdx === 6 || colIdx === 7 || colIdx === 8) {
        cell.alignment = { horizontal: "center", vertical: "top", wrapText: true };
      } else if (colIdx === 10) {
        cell.alignment = { horizontal: "right", vertical: "top" };
        cell.numFmt = '"Rp "#,##0';
      } else {
        cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
      }
    });

    const lineCount = Math.max(1, employees.length, Math.ceil((surat.maksudPerjalanan || "").length / 36));
    row.height = Math.min(120, Math.max(22, lineCount * 15 + 6));
    rowCursor++;
  });

  // Grand Total Row
  const totalRow = ws.getRow(rowCursor);
  totalRow.height = 24;
  ws.mergeCells(`A${rowCursor}:G${rowCursor}`);
  totalRow.getCell(1).value = `JUMLAH TOTAL (${items.length} PERJALANAN)`;
  totalRow.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  totalRow.getCell(8).value = totalDurationDays;
  totalRow.getCell(8).alignment = { horizontal: "center", vertical: "middle" };
  totalRow.getCell(9).value = totalAssignedEmployees;
  totalRow.getCell(9).alignment = { horizontal: "center", vertical: "middle" };
  totalRow.getCell(10).value = `${totalAssignedEmployees} Penugasan Pegawai`;
  totalRow.getCell(10).alignment = { horizontal: "left", vertical: "middle" };
  totalRow.getCell(11).value = grandTotalBiaya;
  totalRow.getCell(11).numFmt = '"Rp "#,##0';
  totalRow.getCell(11).alignment = { horizontal: "right", vertical: "middle" };
  totalRow.getCell(12).value = "";

  for (let c = 1; c <= 12; c++) {
    const cell = totalRow.getCell(c);
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F172A" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
    cell.border = {
      top: { style: "medium", color: { argb: "FF1E40AF" } },
      bottom: { style: "medium", color: { argb: "FF1E40AF" } },
      left: { style: "thin", color: { argb: "FF94A3B8" } },
      right: { style: "thin", color: { argb: "FF94A3B8" } },
    };
  }

  rowCursor++;
  ws.mergeCells(`A${rowCursor}:L${rowCursor}`);
  const terbilangCell = ws.getCell(`A${rowCursor}`);
  terbilangCell.value = `Terbilang: ${terbilang(grandTotalBiaya)} Rupiah`;
  terbilangCell.font = { name: "Calibri", size: 10, italic: true, bold: true, color: { argb: "FF334155" } };
  terbilangCell.alignment = { horizontal: "right", vertical: "middle" };
  ws.getRow(rowCursor).height = 22;

  // =========================================================================
  // SHEET 2: RINCIAN PER PEGAWAI (UNTUK REKAP AKUNTANSI BULANAN)
  // =========================================================================
  const wsEmp = wb.addWorksheet("Rincian Per Pegawai", {
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
    views: [{ state: "frozen", ySplit: 5 }],
  });

  wsEmp.columns = [
    { key: "no", width: 6 },
    { key: "noSurat", width: 22 },
    { key: "tglPelaksanaan", width: 24 },
    { key: "tujuan", width: 18 },
    { key: "nama", width: 30 },
    { key: "nip", width: 22 },
    { key: "pangkat", width: 22 },
    { key: "jabatan", width: 26 },
    { key: "uangHarian", width: 17 },
    { key: "transport", width: 17 },
    { key: "penginapan", width: 17 },
    { key: "lainnya", width: 16 },
    { key: "total", width: 19 },
  ];

  wsEmp.mergeCells("A1:M1");
  wsEmp.getCell("A1").value = "RINCIAN BIAYA PERJALANAN DINAS PER PEGAWAI — DISKOMINFO KAB. JEMBER";
  wsEmp.getCell("A1").font = { name: "Calibri", size: 13, bold: true, color: { argb: "FF1E3A8A" } };
  wsEmp.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };

  wsEmp.mergeCells("A2:M2");
  wsEmp.getCell("A2").value = `Periode: ${meta.monthLabel} | Filter: ${meta.filterSummary || "Semua Data"}`;
  wsEmp.getCell("A2").font = { name: "Calibri", size: 10, italic: true };
  wsEmp.getCell("A2").alignment = { horizontal: "center", vertical: "middle" };

  const headersSheet2 = [
    "No",
    "No. Surat Tugas",
    "Tanggal Pelaksanaan",
    "Tujuan",
    "Nama Pegawai",
    "NIP",
    "Pangkat / Gol",
    "Jabatan",
    "Uang Harian (Rp)",
    "Transport / Tiket (Rp)",
    "Penginapan (Rp)",
    "Lainnya (Rp)",
    "Total Pegawai (Rp)",
  ];
  const empHeaderRow = wsEmp.getRow(5);
  empHeaderRow.height = 28;
  headersSheet2.forEach((title, idx) => {
    const cell = empHeaderRow.getCell(idx + 1);
    cell.value = title;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = thinBorder;
  });

  let empRowIdx = 6;
  let empNo = 1;
  let sumUangHarian = 0;
  let sumTransport = 0;
  let sumPenginapan = 0;
  let sumLainnya = 0;
  let sumGrandPegawai = 0;

  items.forEach((item) => {
    const surat = item.suratData || ({} as HistoryItem["suratData"]);
    const employees = item.selectedEmployees || [];
    const tglPelaksanaan =
      surat.tglBerangkat && surat.tglKembali && surat.tglBerangkat !== surat.tglKembali
        ? `${formatTanggal(surat.tglBerangkat)} s/d ${formatTanggal(surat.tglKembali)}`
        : surat.tglBerangkat
        ? formatTanggal(surat.tglBerangkat)
        : "-";

    employees.forEach((emp) => {
      const breakdown = classifyBiayaBreakdown(item.biayaMap?.[emp.id] || []);
      sumUangHarian += breakdown.uangHarian;
      sumTransport += breakdown.transport;
      sumPenginapan += breakdown.penginapan;
      sumLainnya += breakdown.lainnya;
      sumGrandPegawai += breakdown.total;

      const pangkatGol =
        emp.pangkat && emp.pangkat !== "-"
          ? emp.golongan && emp.golongan !== "-" && !emp.pangkat.includes(emp.golongan)
            ? `${emp.pangkat} (${emp.golongan})`
            : emp.pangkat
          : emp.golongan || "-";

      const row = wsEmp.getRow(empRowIdx);
      const rowValues: (string | number)[] = [
        empNo,
        sanitizeSpreadsheetText(surat.noSurat || "-"),
        tglPelaksanaan,
        sanitizeSpreadsheetText(surat.tempatTujuan || "-"),
        sanitizeSpreadsheetText(emp.nama || "-"),
        sanitizeSpreadsheetText(emp.nip || "-"),
        sanitizeSpreadsheetText(pangkatGol),
        sanitizeSpreadsheetText(emp.jabatan || "-"),
        breakdown.uangHarian,
        breakdown.transport,
        breakdown.penginapan,
        breakdown.lainnya,
        breakdown.total,
      ];

      rowValues.forEach((val, colIdx) => {
        const cell = row.getCell(colIdx + 1);
        cell.value = val;
        cell.font = { name: "Calibri", size: 10 };
        cell.border = thinBorder;

        if (empNo % 2 === 0) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }

        if (colIdx === 0 || colIdx === 2 || colIdx === 3) {
          cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        } else if (colIdx === 5) {
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.numFmt = "@";
        } else if (colIdx >= 8) {
          cell.alignment = { horizontal: "right", vertical: "middle" };
          cell.numFmt = '"Rp "#,##0';
        } else {
          cell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
        }
      });

      row.height = 22;
      empRowIdx++;
      empNo++;
    });
  });

  const empTotalRow = wsEmp.getRow(empRowIdx);
  empTotalRow.height = 24;
  wsEmp.mergeCells(`A${empRowIdx}:H${empRowIdx}`);
  empTotalRow.getCell(1).value = `JUMLAH TOTAL (${empNo - 1} PENUGASAN PEGAWAI)`;
  empTotalRow.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  empTotalRow.getCell(9).value = sumUangHarian;
  empTotalRow.getCell(10).value = sumTransport;
  empTotalRow.getCell(11).value = sumPenginapan;
  empTotalRow.getCell(12).value = sumLainnya;
  empTotalRow.getCell(13).value = sumGrandPegawai;

  for (let c = 1; c <= 13; c++) {
    const cell = empTotalRow.getCell(c);
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F172A" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFCCFBF1" } };
    cell.border = {
      top: { style: "medium", color: { argb: "FF0F766E" } },
      bottom: { style: "medium", color: { argb: "FF0F766E" } },
      left: { style: "thin", color: { argb: "FF94A3B8" } },
      right: { style: "thin", color: { argb: "FF94A3B8" } },
    };
    if (c >= 9) {
      cell.alignment = { horizontal: "right", vertical: "middle" };
      cell.numFmt = '"Rp "#,##0';
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, `rekap_riwayat_sppd_${buildExportFileSlug(meta)}.xlsx`);
}
