import { SuratData, Employee, BiayaPegawaiMap, BiayaItem } from "@/types";
import { 
  getSavedAccessToken, 
  connectGoogleDrive, 
  getOrCreateAppFolder,
  DRIVE_FOLDER_NAME
} from "./google-drive";
import { formatTanggal, formatNIP, getPenggunaAnggaran, calculateDuration, formatRincianBiayaItem } from "./utils";
import { terbilang } from "./terbilang";

export interface GoogleSheetsExportResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetCount: number;
}

export interface GoogleSheetsExportOptions {
  includeRekap?: boolean;
  includeIndividualRincian?: boolean;
  includeKwitansi?: boolean;
  targetFolder?: boolean;
}

// Categorize expense items for clean reporting
function categorizeBiaya(items: BiayaItem[]) {
  let uangHarian = 0;
  let transport = 0;
  let penginapan = 0;
  let representasi = 0;
  let sewaKendaraan = 0;
  let lainLain = 0;

  for (const item of items) {
    const ket = (item.keterangan || "").toLowerCase();
    const det = (item.detail || "").toLowerCase();
    const combined = `${ket} ${det}`;

    if (combined.includes("harian") || combined.includes("uang saku")) {
      uangHarian += item.jumlah || 0;
    } else if (combined.includes("transport") || combined.includes("tiket") || combined.includes("bbm") || combined.includes("tol") || combined.includes("pesawat") || combined.includes("kereta")) {
      transport += item.jumlah || 0;
    } else if (combined.includes("hotel") || combined.includes("penginapan") || combined.includes("losmen")) {
      penginapan += item.jumlah || 0;
    } else if (combined.includes("representasi")) {
      representasi += item.jumlah || 0;
    } else if (combined.includes("sewa")) {
      sewaKendaraan += item.jumlah || 0;
    } else {
      lainLain += item.jumlah || 0;
    }
  }

  const total = items.reduce((acc, curr) => acc + (curr.jumlah || 0), 0);

  return {
    uangHarian,
    transport,
    penginapan,
    representasi,
    sewaKendaraan,
    lainLain,
    total
  };
}

/**
 * Exports complete SPPD financial details to a formatted Google Sheets spreadsheet.
 */
export async function exportRincianBiayaToGoogleSheets(
  suratData: SuratData,
  selectedEmployees: Employee[],
  biayaMap: BiayaPegawaiMap,
  options: GoogleSheetsExportOptions = {
    includeRekap: true,
    includeIndividualRincian: true,
    includeKwitansi: true,
    targetFolder: true
  }
): Promise<GoogleSheetsExportResult> {
  let token = getSavedAccessToken();
  if (!token) {
    token = await connectGoogleDrive();
  }

  if (selectedEmployees.length === 0) {
    throw new Error("Pilih minimal 1 pegawai sebelum mengekspor ke Google Sheets.");
  }

  const sanitizedMaksud = (suratData.maksudPerjalanan || "Dinas")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 45);
  const spreadsheetTitle = `Laporan Biaya SPPD - ${sanitizedMaksud} (${formatTanggal(suratData.tglBerangkat) || "2026"})`;

  // Build sheet descriptors
  const sheetDescriptors: Array<{ title: string; gridProperties?: { rowCount: number; columnCount: number } }> = [];

  if (options.includeRekap) {
    sheetDescriptors.push({
      title: "Rekapitulasi SPPD",
      gridProperties: { rowCount: 60, columnCount: 12 }
    });
  }

  if (options.includeIndividualRincian) {
    selectedEmployees.forEach((emp, idx) => {
      // Sheet title max length 100 chars, no invalid chars like [ ] * ? : / \
      const cleanName = emp.nama.replace(/[\[\]*?:/\\]/g, "").slice(0, 25);
      sheetDescriptors.push({
        title: `Rincian - ${cleanName || `Pegawai ${idx + 1}`}`,
        gridProperties: { rowCount: 50, columnCount: 8 }
      });
    });
  }

  if (options.includeKwitansi) {
    sheetDescriptors.push({
      title: "Kwitansi Pembayaran",
      gridProperties: { rowCount: Math.max(40, selectedEmployees.length * 15), columnCount: 10 }
    });
  }

  if (sheetDescriptors.length === 0) {
    sheetDescriptors.push({
      title: "Rekapitulasi SPPD",
      gridProperties: { rowCount: 60, columnCount: 12 }
    });
  }

  // 1. Create Spreadsheet
  const createRes = await fetch("https://sheets.googleapis.com/v4/spreadsheets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      properties: {
        title: spreadsheetTitle,
        locale: "id_ID",
        timeZone: "Asia/Jakarta"
      },
      sheets: sheetDescriptors.map((s, index) => ({
        properties: {
          sheetId: index + 1,
          title: s.title,
          gridProperties: s.gridProperties
        }
      }))
    })
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => "");
    throw new Error(`Gagal membuat Google Sheets (${createRes.status}): ${errText}`);
  }

  const createdData = await createRes.json();
  const spreadsheetId = createdData.spreadsheetId;
  const spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;

  // 2. Populate Values across sheets
  const valueData: Array<{ range: string; values: any[][] }> = [];
  const duration = calculateDuration(suratData.tglBerangkat, suratData.tglKembali);
  const durasiStr = duration > 0 ? `${duration} hari` : "-";
  const pa = getPenggunaAnggaran(suratData.tglSurat || suratData.tglBerangkat);

  // A. Build Rekap Sheet
  if (options.includeRekap) {
    const rekapRows: any[][] = [];
    rekapRows.push(["PEMERINTAH KABUPATEN BANYUMAS"]);
    rekapRows.push(["DAFTAR REKAPITULASI BIAYA PERJALANAN DINAS"]);
    rekapRows.push([`Maksud Tugas: ${suratData.maksudPerjalanan || "-"}`]);
    rekapRows.push([`Tujuan: ${suratData.tempatTujuan || "-"} | Waktu: ${formatTanggal(suratData.tglBerangkat)} s.d. ${formatTanggal(suratData.tglKembali)} (${durasiStr})`]);
    rekapRows.push([]); // blank

    // Table header
    rekapRows.push([
      "No",
      "Nama Pegawai / Pelaksana",
      "NIP",
      "Pangkat / Golongan",
      "Jabatan",
      "Uang Harian",
      "Biaya Transport",
      "Penginapan",
      "Representasi",
      "Lain-Lain",
      "Total Biaya",
      "Keterangan / TTD"
    ]);

    let grandTotal = 0;

    selectedEmployees.forEach((emp, i) => {
      const items = biayaMap[emp.id] || [];
      const cat = categorizeBiaya(items);
      grandTotal += cat.total;

      rekapRows.push([
        i + 1,
        emp.nama,
        emp.nip ? `'${formatNIP(emp.nip)}` : "-",
        emp.pangkat || emp.golongan || "-",
        emp.jabatan || "-",
        cat.uangHarian,
        cat.transport,
        cat.penginapan,
        cat.representasi + cat.sewaKendaraan,
        cat.lainLain,
        cat.total,
        ""
      ]);
    });

    // Grand total row
    rekapRows.push([
      "",
      "TOTAL KESELURUHAN",
      "",
      "",
      "",
      `=SUM(F7:F${6 + selectedEmployees.length})`,
      `=SUM(G7:G${6 + selectedEmployees.length})`,
      `=SUM(H7:H${6 + selectedEmployees.length})`,
      `=SUM(I7:I${6 + selectedEmployees.length})`,
      `=SUM(J7:J${6 + selectedEmployees.length})`,
      `=SUM(K7:K${6 + selectedEmployees.length})`,
      ""
    ]);

    // Terbilang
    rekapRows.push([]);
    rekapRows.push(["Terbilang:", `${terbilang(grandTotal)} Rupiah`]);
    rekapRows.push([]);

    // Signatures
    const tglCetak = suratData.tglSurat ? formatTanggal(suratData.tglSurat) : formatTanggal(new Date().toISOString().split("T")[0]);
    rekapRows.push(["", "", "", "", "", "", "Purwokerto, " + tglCetak]);
    rekapRows.push([
      "",
      "Mengetahui / Menyetujui,",
      "",
      "",
      "",
      "",
      "Bendahara Pengeluaran"
    ]);
    rekapRows.push([
      "",
      pa.jabatan || suratData.pejabatPenandatangan?.jabatan || "Pengguna Anggaran",
      "",
      "",
      "",
      "",
      ""
    ]);
    rekapRows.push([]);
    rekapRows.push([]);
    rekapRows.push([]);
    rekapRows.push([
      "",
      pa.nama || suratData.pejabatPenandatangan?.nama || "-",
      "",
      "",
      "",
      "",
      suratData.bendahara?.nama || "-"
    ]);
    rekapRows.push([
      "",
      pa.nip ? `NIP. ${formatNIP(pa.nip)}` : "-",
      "",
      "",
      "",
      "",
      suratData.bendahara?.nip ? `NIP. ${formatNIP(suratData.bendahara.nip)}` : "-"
    ]);

    valueData.push({
      range: "'Rekapitulasi SPPD'!A1",
      values: rekapRows
    });
  }

  // B. Build Individual Rincian Sheets
  if (options.includeIndividualRincian) {
    selectedEmployees.forEach((emp) => {
      const cleanName = emp.nama.replace(/[\[\]*?:/\\]/g, "").slice(0, 25);
      const sheetName = `Rincian - ${cleanName || "Pegawai"}`;
      const items = biayaMap[emp.id] || [];
      const totalEmp = items.reduce((acc, curr) => acc + (curr.jumlah || 0), 0);

      const rows: any[][] = [];
      rows.push(["RINCIAN BIAYA PERJALANAN DINAS"]);
      rows.push([`Lampiran Surat Tugas No: ${suratData.noSurat || "-"}`]);
      rows.push([]);

      rows.push(["Nama Pelaksana", `: ${emp.nama}`]);
      rows.push(["NIP", `: ${emp.nip ? formatNIP(emp.nip) : "-"}`]);
      rows.push(["Pangkat / Golongan", `: ${emp.pangkat || "-"}`]);
      rows.push(["Jabatan / Instansi", `: ${emp.jabatan || "-"}`]);
      rows.push(["Maksud Perjalanan", `: ${suratData.maksudPerjalanan || "-"}`]);
      rows.push(["Tujuan", `: ${suratData.tempatTujuan || "-"}`]);
      rows.push(["Waktu Pelaksanaan", `: ${formatTanggal(suratData.tglBerangkat)} s.d. ${formatTanggal(suratData.tglKembali)} (${durasiStr})`]);
      rows.push([]);

      // Table Header
      rows.push(["No", "Perincian Biaya", "Volume / Hari", "Satuan / Tarif", "Jumlah (Rp)", "Keterangan"]);

      if (items.length === 0) {
        rows.push([1, "Uang Harian", durasiStr, 0, 0, "-"]);
      } else {
        items.forEach((item, idx) => {
          const { perincian, keterangan } = formatRincianBiayaItem(item);
          rows.push([
            idx + 1,
            perincian,
            item.detail || "-",
            item.dailyRate || item.jumlah,
            item.jumlah,
            keterangan
          ]);
        });
      }

      const tableStartRow = 13;
      const tableEndRow = tableStartRow + Math.max(items.length, 1) - 1;

      // Total Row
      rows.push(["", "JUMLAH TOTAL", "", "", `=SUM(E${tableStartRow}:E${tableEndRow})`, ""]);
      rows.push([]);
      rows.push(["Terbilang:", `${terbilang(totalEmp)} Rupiah`]);
      rows.push([]);

      // Signatures
      const tglCetak = suratData.tglSurat ? formatTanggal(suratData.tglSurat) : formatTanggal(new Date().toISOString().split("T")[0]);
      rows.push(["", "", "", "", "Purwokerto, " + tglCetak]);
      rows.push(["Telah dibayar sejumlah", "", "", "Telah menerima jumlah uang sebesar"]);
      rows.push([`Rp ${totalEmp.toLocaleString("id-ID")}`, "", "", `Rp ${totalEmp.toLocaleString("id-ID")}`]);
      rows.push(["Bendahara Pengeluaran,", "", "", "Yang Menerima,"]);
      rows.push([]);
      rows.push([]);
      rows.push([]);
      rows.push([suratData.bendahara?.nama || "-", "", "", emp.nama]);
      rows.push([
        suratData.bendahara?.nip ? `NIP. ${formatNIP(suratData.bendahara.nip)}` : "-",
        "",
        "",
        emp.nip ? `NIP. ${formatNIP(emp.nip)}` : "-"
      ]);

      valueData.push({
        range: `'${sheetName}'!A1`,
        values: rows
      });
    });
  }

  // C. Build Kwitansi Sheet
  if (options.includeKwitansi) {
    const kRows: any[][] = [];
    kRows.push(["PEMERINTAH KABUPATEN BANYUMAS"]);
    kRows.push(["KWITANSI / BUKTI PEMBAYARAN PERJALANAN DINAS"]);
    kRows.push([]);

    selectedEmployees.forEach((emp, i) => {
      const items = biayaMap[emp.id] || [];
      const totalEmp = items.reduce((acc, curr) => acc + (curr.jumlah || 0), 0);
      const startK = kRows.length + 1;

      kRows.push([`=== KWITANSI #${i + 1} (${emp.nama}) ===`]);
      kRows.push(["Sudah Terima Dari", ": Kuasa Pengguna Anggaran / Bendahara Pengeluaran"]);
      kRows.push(["Jumlah Uang", `: Rp ${totalEmp.toLocaleString("id-ID")}`]);
      kRows.push(["Terbilang", `: == ${terbilang(totalEmp)} Rupiah ==`]);
      kRows.push(["Untuk Pembayaran", `: Biaya Perjalanan Dinas dalam rangka ${suratData.maksudPerjalanan || "-"} ke ${suratData.tempatTujuan || "-"} sesuai Surat Tugas No. ${suratData.noSurat || "-"}`]);
      kRows.push(["Tanggal Perjalanan", `: ${formatTanggal(suratData.tglBerangkat)} s.d. ${formatTanggal(suratData.tglKembali)}`]);
      kRows.push([]);
      kRows.push(["", "Mengetahui / Menyetujui :", "Setuju Dibayar,", "Lunas Dibayar,", "Jember, " + formatTanggal(suratData.tglSurat || new Date().toISOString().split("T")[0])]);
      kRows.push(["", "Pengguna Anggaran", "Pejabat Pelaksana Teknis Kegiatan", "Bendahara Pengeluaran", "Penerima Uang"]);
      kRows.push([]);
      kRows.push([]);
      kRows.push([
        "",
        pa.nama || suratData.pejabatPenandatangan?.nama || "-",
        "Nurul Aini Dwi Kusuma Wati, S.E., M.M.",
        suratData.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom.",
        emp.nama
      ]);
      kRows.push([
        "",
        pa.nip ? `NIP. ${formatNIP(pa.nip)}` : "-",
        "NIP. 19780518 200212 2 004",
        suratData.bendahara?.nip ? `NIP. ${formatNIP(suratData.bendahara.nip)}` : "NIP. 19840421 201903 1 005",
        emp.nip ? `NIP. ${formatNIP(emp.nip)}` : "-"
      ]);
      kRows.push([]);
      kRows.push([]);
    });

    valueData.push({
      range: "'Kwitansi Pembayaran'!A1",
      values: kRows
    });
  }

  // 3. Update spreadsheet values in batch
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        valueInputOption: "USER_ENTERED",
        data: valueData
      })
    }
  );

  if (!updateRes.ok) {
    const updateErr = await updateRes.text().catch(() => "");
    console.warn("Gagal mengisi data cell Google Sheets:", updateErr);
  }

  // 4. Polish format (styling, column widths, currency formats) via batchUpdate
  try {
    const formattingRequests: any[] = [];

    // Format Sheet 1 (Rekap)
    if (options.includeRekap) {
      formattingRequests.push(
        // Set column widths for Rekap (Sheet ID = 1)
        {
          updateDimensionProperties: {
            range: { sheetId: 1, dimension: "COLUMNS", startIndex: 0, endIndex: 1 },
            properties: { pixelSize: 45 },
            fields: "pixelSize"
          }
        },
        {
          updateDimensionProperties: {
            range: { sheetId: 1, dimension: "COLUMNS", startIndex: 1, endIndex: 2 },
            properties: { pixelSize: 220 },
            fields: "pixelSize"
          }
        },
        {
          updateDimensionProperties: {
            range: { sheetId: 1, dimension: "COLUMNS", startIndex: 2, endIndex: 3 },
            properties: { pixelSize: 170 },
            fields: "pixelSize"
          }
        },
        {
          updateDimensionProperties: {
            range: { sheetId: 1, dimension: "COLUMNS", startIndex: 3, endIndex: 5 },
            properties: { pixelSize: 180 },
            fields: "pixelSize"
          }
        },
        {
          updateDimensionProperties: {
            range: { sheetId: 1, dimension: "COLUMNS", startIndex: 5, endIndex: 11 },
            properties: { pixelSize: 130 },
            fields: "pixelSize"
          }
        },
        // Table Header Styling (Row 6 = index 5)
        {
          repeatCell: {
            range: {
              sheetId: 1,
              startRowIndex: 5,
              endRowIndex: 6,
              startColumnIndex: 0,
              endColumnIndex: 12
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.08, green: 0.38, blue: 0.28 }, // Dark emerald
                textFormat: {
                  foregroundColor: { red: 1, green: 1, blue: 1 },
                  bold: true,
                  fontSize: 10
                },
                horizontalAlignment: "CENTER",
                verticalAlignment: "MIDDLE",
                wrapStrategy: "WRAP"
              }
            },
            fields: "userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)"
          }
        },
        // Currency formatting for amounts (columns F to K, rows 7 onwards)
        {
          repeatCell: {
            range: {
              sheetId: 1,
              startRowIndex: 6,
              endRowIndex: 7 + selectedEmployees.length,
              startColumnIndex: 5,
              endColumnIndex: 11
            },
            cell: {
              userEnteredFormat: {
                numberFormat: {
                  type: "CURRENCY",
                  pattern: "\"Rp \"#,##0"
                },
                horizontalAlignment: "RIGHT"
              }
            },
            fields: "userEnteredFormat(numberFormat,horizontalAlignment)"
          }
        },
        // Total row bold styling
        {
          repeatCell: {
            range: {
              sheetId: 1,
              startRowIndex: 6 + selectedEmployees.length,
              endRowIndex: 7 + selectedEmployees.length,
              startColumnIndex: 0,
              endColumnIndex: 12
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.93, green: 0.96, blue: 0.94 },
                textFormat: { bold: true, fontSize: 10 }
              }
            },
            fields: "userEnteredFormat(backgroundColor,textFormat)"
          }
        }
      );
    }

    if (formattingRequests.length > 0) {
      await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ requests: formattingRequests })
      });
    }
  } catch (formatErr) {
    console.warn("Formatting batchUpdate non-blocking error:", formatErr);
  }

  // 5. Organize into Google Drive Folder if option selected
  if (options.targetFolder) {
    try {
      const folderId = await getOrCreateAppFolder(token);
      if (folderId) {
        await fetch(`https://www.googleapis.com/drive/v3/files/${spreadsheetId}?addParents=${folderId}&enforceSingleParent=true`, {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`
          }
        });
      }
    } catch (folderErr) {
      console.warn("Gagal memindahkan file Spreadsheet ke folder SPPD Satria:", folderErr);
    }
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    title: spreadsheetTitle,
    sheetCount: sheetDescriptors.length
  };
}
