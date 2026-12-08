import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { Employee } from "@/types";
import { formatNIP, generateId, isValidNip } from "./utils";
import { cleanBaseName, cleanNipDigits, isASN18DigitNip } from "./employee-sync";

export type ImportFileFormat = "xlsx" | "csv" | "json";
export type DuplicateStrategy = "skip" | "update" | "add_new";

export interface ParsedEmployeeRow {
  rowIndex: number;
  employee: Employee;
  status: "new" | "duplicate" | "invalid";
  matchedExisting?: Employee;
  matchReason?: "id" | "nip" | "nama";
  errorMessage?: string;
  warnings: string[];
}

export interface ParseImportResult {
  format: ImportFileFormat;
  fileName: string;
  rows: ParsedEmployeeRow[];
  detectedColumns: string[];
  totalRawRows: number;
}

type CanonicalField = "id" | "nama" | "nip" | "pangkat" | "golongan" | "jabatan" | "bidang";

const HEADER_ALIASES: Record<CanonicalField, string[]> = {
  id: ["id", "idpegawai", "kode", "kodepegawai", "empid"],
  nama: [
    "nama",
    "namalengkap",
    "namapegawai",
    "namalengkapgelar",
    "namagelar",
    "pegawai",
    "name",
    "fullname",
    "employeename",
  ],
  nip: [
    "nip",
    "nipnik",
    "nik",
    "nomorindukpegawai",
    "noinduk",
    "nipasn",
    "nomornip",
  ],
  pangkat: [
    "pangkat",
    "pangkatgol",
    "pangkatgolongan",
    "pangkatdangolongan",
    "pangkatdan",
    "rank",
  ],
  golongan: [
    "golongan",
    "gol",
    "golruang",
    "golonganruang",
    "grade",
  ],
  jabatan: [
    "jabatan",
    "jabatanstruktural",
    "jabatanfungsional",
    "jabatanstrukturalfungsional",
    "posisi",
    "position",
    "role",
    "title",
  ],
  bidang: [
    "bidang",
    "unitkerja",
    "bidangunitkerja",
    "divisi",
    "subbagian",
    "subbag",
    "bagian",
    "department",
    "unit",
    "seksi",
  ],
};

function normalizeHeaderKey(raw: string): string {
  return (raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function matchHeaderField(headerText: string): CanonicalField | null {
  const norm = normalizeHeaderKey(headerText);
  if (!norm) return null;

  // Exact alias match first
  for (const field of Object.keys(HEADER_ALIASES) as CanonicalField[]) {
    if (HEADER_ALIASES[field].includes(norm)) {
      return field;
    }
  }

  // Partial fallback (careful not to confuse 'no' with 'nama' or 'nip')
  if (norm === "no" || norm === "nomor" || norm === "no.") return null;
  if (norm.includes("namalengkap") || norm.includes("namapegawai")) return "nama";
  if (norm.includes("nip")) return "nip";
  if (norm.includes("pangkat") && norm.includes("gol")) return "pangkat";
  if (norm.includes("pangkat")) return "pangkat";
  if (norm.includes("golongan") || norm === "gol") return "golongan";
  if (norm.includes("jabatan")) return "jabatan";
  if (norm.includes("bidang") || norm.includes("unitkerja")) return "bidang";

  return null;
}

function extractExcelCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    if (Math.abs(value) >= 1e10) {
      return value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 });
    }
    return String(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof Date) {
    return value.toISOString().split("T")[0];
  }
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || "").join("").trim();
    }
    if ("result" in value) {
      return extractExcelCellText(value.result as ExcelJS.CellValue);
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
    if ("error" in value) {
      return "";
    }
  }
  return String(value).trim();
}

function parseCombinedPangkatGol(
  rawPangkat: string,
  rawGolongan: string
): { pangkat: string; golongan: string } {
  let p = (rawPangkat || "").trim();
  let g = (rawGolongan || "").trim();

  // If golongan is missing and pangkat has "/" or "(...)", e.g. "Pembina / IV.a" or "Pembina (IV/a)"
  if ((!g || g === "-") && p) {
    if (p.includes("/")) {
      const parts = p.split("/").map((s) => s.trim()).filter(Boolean);
      if (parts.length === 2) {
        if (parts[0].toLowerCase() === parts[1].toLowerCase()) {
          p = parts[0];
          g = parts[0];
        } else if (/^(i|ii|iii|iv|v)[\.\s\/]*[a-e]?$/i.test(parts[1]) || parts[1].length <= 6) {
          p = parts[0];
          g = parts[1];
        }
      }
    } else {
      const parenMatch = p.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (parenMatch) {
        p = parenMatch[1].trim();
        g = parenMatch[2].trim();
      }
    }
  }

  // Avoid duplicate representation for PPPKPW if only pangkat was set
  if (!p) p = "-";
  if (!g) {
    g = p.toUpperCase() === "PPPKPW" ? "PPPKPW" : "-";
  }

  return { pangkat: p, golongan: g };
}

function normalizeNipValue(rawNip: string): { nip: string; warnings: string[] } {
  const warnings: string[] = [];
  const trimmed = (rawNip || "").trim();
  if (!trimmed || trimmed === "-" || trimmed === "--" || /^non[-\s]?(pns|asn)$/i.test(trimmed)) {
    return { nip: "-", warnings };
  }

  // Detect scientific notation exported by Excel e.g. "1.98E+17" or "1,98001E+17"
  if (/^\d+([.,]\d+)?e[+-]?\d+$/i.test(trimmed)) {
    const normalizedNum = Number(trimmed.replace(",", "."));
    warnings.push("Format NIP terdeteksi sebagai angka eksponensial (E+). Periksa kembali ketepatan digit NIP.");
    if (Number.isFinite(normalizedNum)) {
      const fullStr = normalizedNum.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 });
      const formatted = formatNIP(fullStr);
      return { nip: formatted || fullStr, warnings };
    }
  }

  const digits = cleanNipDigits(trimmed);
  if (digits.length === 18) {
    if (/^0+$/.test(digits)) {
      return { nip: "-", warnings };
    }
    return { nip: formatNIP(digits) || trimmed, warnings };
  }

  if (digits.length > 0 && digits.length !== 18 && isValidNip(trimmed)) {
    warnings.push(`Panjang NIP (${digits.length} digit) bukan standar 18 digit ASN.`);
  }

  return { nip: trimmed, warnings };
}

function buildNormalizedEmployee(
  rawFields: Partial<Record<CanonicalField, string>>,
  warnings: string[]
): { employee: Employee; errorMessage?: string } {
  const nama = (rawFields.nama || "").trim();
  const rawId = (rawFields.id || "").trim();
  const nipResult = normalizeNipValue(rawFields.nip || "");
  warnings.push(...nipResult.warnings);

  const { pangkat, golongan } = parseCombinedPangkatGol(
    rawFields.pangkat || "",
    rawFields.golongan || ""
  );
  const jabatan = (rawFields.jabatan || "").trim() || "Staff";
  const bidang = (rawFields.bidang || "").trim() || "Sekretariat";

  let errorMessage: string | undefined;
  if (!nama) {
    errorMessage = "Nama pegawai kosong / tidak ditemukan.";
  } else if (nama.length < 2) {
    errorMessage = "Nama pegawai terlalu pendek (minimal 2 karakter).";
  }

  const safeId =
    rawId && /^[a-zA-Z0-9_\-]+$/.test(rawId) && rawId.length <= 128
      ? rawId
      : `emp-${generateId()}`;

  return {
    employee: {
      id: safeId,
      nama: nama.slice(0, 200),
      nip: nipResult.nip.slice(0, 100),
      pangkat: pangkat.slice(0, 100),
      golongan: golongan.slice(0, 100),
      jabatan: jabatan.slice(0, 100),
      bidang: bidang.slice(0, 100),
    },
    errorMessage,
  };
}

function classifyParsedRows(
  rawEntries: Array<{
    rowIndex: number;
    fields: Partial<Record<CanonicalField, string>>;
    warnings?: string[];
  }>,
  existingEmployees: Employee[]
): ParsedEmployeeRow[] {
  const byId = new Map<string, Employee>();
  const byNip = new Map<string, Employee>();
  const byName = new Map<string, Employee>();

  for (const emp of existingEmployees) {
    if (emp.id) byId.set(emp.id, emp);
    if (isASN18DigitNip(emp.nip)) {
      byNip.set(cleanNipDigits(emp.nip), emp);
    }
    const base = cleanBaseName(emp.nama);
    if (base) byName.set(base, emp);
  }

  const seenInFileNip = new Set<string>();
  const seenInFileName = new Set<string>();

  return rawEntries.map((entry) => {
    const warnings = [...(entry.warnings || [])];
    const { employee, errorMessage } = buildNormalizedEmployee(entry.fields, warnings);

    if (errorMessage) {
      return {
        rowIndex: entry.rowIndex,
        employee,
        status: "invalid",
        errorMessage,
        warnings,
      };
    }

    const cleanNip = cleanNipDigits(employee.nip);
    const hasAsnNip = isASN18DigitNip(employee.nip);
    const baseName = cleanBaseName(employee.nama);

    if (hasAsnNip) {
      if (seenInFileNip.has(cleanNip)) {
        warnings.push("Duplikat NIP di dalam file import ini.");
      }
      seenInFileNip.add(cleanNip);
    } else if (baseName) {
      if (seenInFileName.has(baseName)) {
        warnings.push("Duplikat nama di dalam file import ini.");
      }
      seenInFileName.add(baseName);
    }

    let matchedExisting: Employee | undefined;
    let matchReason: "id" | "nip" | "nama" | undefined;

    if (entry.fields.id && byId.has(employee.id)) {
      matchedExisting = byId.get(employee.id);
      matchReason = "id";
    } else if (hasAsnNip && byNip.has(cleanNip)) {
      matchedExisting = byNip.get(cleanNip);
      matchReason = "nip";
    } else if (baseName && byName.has(baseName)) {
      matchedExisting = byName.get(baseName);
      matchReason = "nama";
    }

    if (matchedExisting) {
      return {
        rowIndex: entry.rowIndex,
        employee: {
          ...employee,
          id: matchedExisting.id,
        },
        status: "duplicate",
        matchedExisting,
        matchReason,
        warnings,
      };
    }

    return {
      rowIndex: entry.rowIndex,
      employee,
      status: "new",
      warnings,
    };
  });
}

// Smart RFC-4180 CSV Parser supporting comma, semicolon, and tab delimiters + UTF-8 BOM
function detectCsvDelimiter(text: string): string {
  const sampleLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 5);
  const sample = sampleLines.join("\n");
  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < sample.length; i++) {
      const ch = sample[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes && ch === delim) {
        count++;
      }
    }
    if (count > bestScore) {
      bestScore = count;
      best = delim;
    }
  }
  return best;
}

function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const delimiter = detectCsvDelimiter(text);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentField.trim());
        currentField = "";
      } else if (ch === "\r" && next === "\n") {
        currentRow.push(currentField.trim());
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        currentRow.push(currentField.trim());
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim() !== ""));
}

function parseTabularMatrix(
  matrix: string[][],
  existingEmployees: Employee[]
): {
  rows: ParsedEmployeeRow[];
  detectedColumns: string[];
  totalRawRows: number;
} {
  if (matrix.length === 0) {
    throw new Error("File tidak memiliki baris data yang dapat dibaca.");
  }

  // Locate header row within top 15 rows
  let headerRowIdx = -1;
  let columnMapping = new Map<number, CanonicalField>();

  const scanLimit = Math.min(matrix.length, 15);
  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r];
    const candidateMap = new Map<number, CanonicalField>();
    row.forEach((cell, cIdx) => {
      const matched = matchHeaderField(cell);
      if (matched && !Array.from(candidateMap.values()).includes(matched)) {
        candidateMap.set(cIdx, matched);
      } else if (matched) {
        // Keep first occurrence of duplicate header name unless needed
      }
    });

    const hasNama = Array.from(candidateMap.values()).includes("nama");
    if (hasNama && candidateMap.size >= 2) {
      headerRowIdx = r;
      columnMapping = candidateMap;
      break;
    }
    if (candidateMap.size >= 3 && headerRowIdx === -1) {
      headerRowIdx = r;
      columnMapping = candidateMap;
    }
  }

  if (headerRowIdx === -1) {
    // Fallback to row 0 positional order: [No?, Nama, NIP, Pangkat, Golongan, Jabatan, Bidang]
    const firstRow = matrix[0];
    const looksLikeNoFirst =
      firstRow.length >= 3 &&
      (/^\d+$/.test(firstRow[0]) || normalizeHeaderKey(firstRow[0]) === "no");

    const startOffset = looksLikeNoFirst ? 1 : 0;
    const positionalOrder: CanonicalField[] = ["nama", "nip", "pangkat", "golongan", "jabatan", "bidang"];
    columnMapping = new Map<number, CanonicalField>();
    positionalOrder.forEach((field, idx) => {
      if (startOffset + idx < firstRow.length) {
        columnMapping.set(startOffset + idx, field);
      }
    });

    // If first row actually looks like header text (contains "nama"), skip it
    const row0HasHeaderWords = firstRow.some((c) => matchHeaderField(c) !== null);
    headerRowIdx = row0HasHeaderWords ? 0 : -1;
  }

  const headerRow = headerRowIdx >= 0 ? matrix[headerRowIdx] : [];
  const detectedColumns = Array.from(columnMapping.entries()).map(([colIdx, field]) => {
    const rawHeader = headerRow[colIdx] || `Kolom ${colIdx + 1}`;
    return `${rawHeader} → ${field}`;
  });

  const dataRows = matrix.slice(headerRowIdx + 1);
  const rawEntries: Array<{
    rowIndex: number;
    fields: Partial<Record<CanonicalField, string>>;
    warnings?: string[];
  }> = [];

  dataRows.forEach((row, idx) => {
    const nonEmptyCells = row.filter((c) => c.trim() !== "");
    if (nonEmptyCells.length === 0) return;

    const fields: Partial<Record<CanonicalField, string>> = {};
    columnMapping.forEach((field, colIdx) => {
      const val = (row[colIdx] || "").trim();
      if (val) {
        fields[field] = val;
      }
    });

    // Skip rows that only contain row number without any actual identity columns
    if (!fields.nama && !fields.nip && !fields.jabatan) return;

    rawEntries.push({
      rowIndex: headerRowIdx + 2 + idx,
      fields,
    });
  });

  if (rawEntries.length === 0) {
    throw new Error("Tidak ada baris data pegawai yang valid setelah baris judul/header.");
  }

  return {
    rows: classifyParsedRows(rawEntries, existingEmployees),
    detectedColumns,
    totalRawRows: rawEntries.length,
  };
}

function mapObjectKeysToFields(obj: Record<string, any>): Partial<Record<CanonicalField, string>> {
  const fields: Partial<Record<CanonicalField, string>> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === null || val === undefined) continue;
    const matched = matchHeaderField(key);
    if (matched) {
      fields[matched] = typeof val === "string" ? val.trim() : String(val).trim();
    }
  }
  return fields;
}

export async function parseEmployeeImportFile(
  file: File,
  existingEmployees: Employee[]
): Promise<ParseImportResult> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";

  if (ext === "xls") {
    throw new Error(
      "Format Excel lama (.xls) belum didukung langsung. Silakan simpan ulang file di Excel sebagai .xlsx, .csv, atau .json terlebih dahulu."
    );
  }

  if (ext === "json") {
    const text = await file.text();
    let parsedJson: any;
    try {
      parsedJson = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
      throw new Error("File JSON tidak valid atau format sintaksnya rusak.");
    }

    let items: any[] = [];
    if (Array.isArray(parsedJson)) {
      items = parsedJson;
    } else if (parsedJson && typeof parsedJson === "object") {
      if (Array.isArray(parsedJson.employees)) items = parsedJson.employees;
      else if (Array.isArray(parsedJson.pegawai)) items = parsedJson.pegawai;
      else if (Array.isArray(parsedJson.data)) items = parsedJson.data;
      else if (Array.isArray(parsedJson.items)) items = parsedJson.items;
    }

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("File JSON tidak berisi array data pegawai (mis. [] atau { employees: [...] }).");
    }

    const detectedKeySet = new Set<string>();
    const rawEntries = items
      .filter((item) => item && typeof item === "object")
      .map((item, idx) => {
        Object.keys(item).forEach((k) => {
          const matched = matchHeaderField(k);
          if (matched) detectedKeySet.add(`${k} → ${matched}`);
        });
        return {
          rowIndex: idx + 1,
          fields: mapObjectKeysToFields(item),
        };
      });

    if (rawEntries.length === 0) {
      throw new Error("Tidak ada objek data pegawai yang dapat dibaca dari file JSON.");
    }

    return {
      format: "json",
      fileName: file.name,
      rows: classifyParsedRows(rawEntries, existingEmployees),
      detectedColumns: Array.from(detectedKeySet),
      totalRawRows: rawEntries.length,
    };
  }

  if (ext === "csv" || ext === "txt") {
    const text = await file.text();
    const matrix = parseCsvMatrix(text);
    const result = parseTabularMatrix(matrix, existingEmployees);
    return {
      format: "csv",
      fileName: file.name,
      ...result,
    };
  }

  if (ext === "xlsx") {
    const buffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer);
    } catch {
      throw new Error("File Excel (.xlsx) gagal dibaca. Pastikan file tidak terenkripsi password atau rusak.");
    }

    const worksheet = workbook.worksheets.find((ws) => ws.rowCount > 0) || workbook.worksheets[0];
    if (!worksheet) {
      throw new Error("Workbook Excel tidak memiliki worksheet.");
    }

    const matrix: string[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      const rowValues: string[] = [];
      const colCount = Math.max(row.cellCount, row.actualCellCount, 7);
      for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        rowValues.push(extractExcelCellText(cell.value));
      }
      if (rowValues.some((v) => v !== "")) {
        matrix.push(rowValues);
      }
    });

    const result = parseTabularMatrix(matrix, existingEmployees);
    return {
      format: "xlsx",
      fileName: file.name,
      ...result,
    };
  }

  throw new Error("Format file tidak didukung. Gunakan file Excel (.xlsx), CSV (.csv), atau JSON (.json).");
}

const SAMPLE_TEMPLATE_EMPLOYEES: Employee[] = [
  {
    id: "contoh-1",
    nama: "Budi Santoso, S.Kom., M.M.",
    nip: "19850412 201001 1 012",
    pangkat: "Penata Tk. I",
    golongan: "III/d",
    jabatan: "Pranata Komputer Ahli Muda",
    bidang: "Infrastruktur Teknologi Informasi Komunikasi",
  },
  {
    id: "contoh-2",
    nama: "Siti Rahmawati, S.Sos.",
    nip: "19940821 202521 2 009",
    pangkat: "PPPKPW",
    golongan: "PPPKPW",
    jabatan: "Penata Layanan Operasional",
    bidang: "Sekretariat",
  },
  {
    id: "contoh-3",
    nama: "Andi Wijaya, A.Md.",
    nip: "-",
    pangkat: "-",
    golongan: "-",
    jabatan: "Tenaga Teknis Non-ASN",
    bidang: "Layanan Media Komunikasi Publik",
  },
];

export async function exportEmployeesToExcel(
  employees: Employee[],
  options?: { isTemplate?: boolean; filename?: string }
) {
  const isTemplate = Boolean(options?.isTemplate);
  const rows = isTemplate ? SAMPLE_TEMPLATE_EMPLOYEES : employees;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SPPD Diskominfo Kabupaten Jember";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(isTemplate ? "Template Import Pegawai" : "Data Pegawai", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "No", key: "no", width: 6 },
    { header: "Nama Lengkap & Gelar", key: "nama", width: 38 },
    { header: "NIP", key: "nip", width: 26 },
    { header: "Pangkat", key: "pangkat", width: 22 },
    { header: "Golongan", key: "golongan", width: 14 },
    { header: "Jabatan", key: "jabatan", width: 34 },
    { header: "Bidang / Unit Kerja", key: "bidang", width: 40 },
  ];

  // Style header row
  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1E3A8A" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
  });

  // Format NIP column explicitly as text so Excel never converts 18-digit NIPs into scientific notation
  sheet.getColumn("nip").numFmt = "@";

  rows.forEach((emp, idx) => {
    const row = sheet.addRow({
      no: idx + 1,
      nama: emp.nama || "",
      nip: emp.nip || "-",
      pangkat: emp.pangkat || "-",
      golongan: emp.golongan || "-",
      jabatan: emp.jabatan || "-",
      bidang: emp.bidang || "Sekretariat",
    });

    row.height = 20;
    row.eachCell((cell, colNumber) => {
      cell.font = { size: 10, color: { argb: "FF0F172A" } };
      cell.alignment = {
        vertical: "middle",
        horizontal: colNumber === 1 || colNumber === 5 ? "center" : "left",
      };
      if (colNumber === 3) {
        cell.numFmt = "@";
      }
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
      if (idx % 2 === 1) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        };
      }
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const dateTag = new Date().toISOString().split("T")[0];
  const fileName =
    options?.filename ||
    (isTemplate ? "template_import_pegawai.xlsx" : `data_pegawai_kominfo_${dateTag}.xlsx`);
  saveAs(blob, fileName);
}

function escapeCsvField(value: string): string {
  const raw = value ?? "";
  const trimmed = raw.trim();
  const s =
    trimmed && trimmed !== "-" && /^[=+\-@\t\r]/.test(trimmed)
      ? `'${raw}`
      : raw;
  if (/[",\r\n;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportEmployeesToCSV(
  employees: Employee[],
  options?: { isTemplate?: boolean; filename?: string }
) {
  const isTemplate = Boolean(options?.isTemplate);
  const rows = isTemplate ? SAMPLE_TEMPLATE_EMPLOYEES : employees;

  const header = ["Nama Lengkap & Gelar", "NIP", "Pangkat", "Golongan", "Jabatan", "Bidang / Unit Kerja"];
  const lines = [
    header.map(escapeCsvField).join(","),
    ...rows.map((emp) =>
      [
        emp.nama || "",
        emp.nip || "-",
        emp.pangkat || "-",
        emp.golongan || "-",
        emp.jabatan || "-",
        emp.bidang || "Sekretariat",
      ]
        .map(escapeCsvField)
        .join(",")
    ),
  ];

  // UTF-8 BOM ensures Excel opens Indonesian characters cleanly
  const csvContent = "\uFEFF" + lines.join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const dateTag = new Date().toISOString().split("T")[0];
  const fileName =
    options?.filename ||
    (isTemplate ? "template_import_pegawai.csv" : `data_pegawai_kominfo_${dateTag}.csv`);
  saveAs(blob, fileName);
}

export function exportEmployeesToJSON(
  employees: Employee[],
  options?: { isTemplate?: boolean; filename?: string }
) {
  const isTemplate = Boolean(options?.isTemplate);
  const rows = isTemplate ? SAMPLE_TEMPLATE_EMPLOYEES : employees;

  const payload = rows.map((emp) => ({
    ...(isTemplate ? {} : { id: emp.id }),
    nama: emp.nama || "",
    nip: emp.nip || "-",
    pangkat: emp.pangkat || "-",
    golongan: emp.golongan || "-",
    jabatan: emp.jabatan || "-",
    bidang: emp.bidang || "Sekretariat",
  }));

  const jsonContent = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonContent], { type: "application/json;charset=utf-8;" });
  const dateTag = new Date().toISOString().split("T")[0];
  const fileName =
    options?.filename ||
    (isTemplate ? "template_import_pegawai.json" : `data_pegawai_kominfo_${dateTag}.json`);
  saveAs(blob, fileName);
}
