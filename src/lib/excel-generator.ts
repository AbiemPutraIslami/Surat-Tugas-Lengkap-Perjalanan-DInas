import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { formatTanggal, isValidNip, formatNIP, getPenggunaAnggaran, getPPTK, formatRincianBiayaItem, formatBulanTahunKwitansi, formatPangkatTanpaGolongan, formatUntukPembayaranKwitansi, getBulanString, formatDateRange, parseLocalDate } from "./utils";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { terbilang } from "./terbilang";
import { isJemberDestination } from "./rate-standards";

// Read image file as base64 for embedding in ExcelJS
export const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = error => reject(error);
    reader.readAsDataURL(file);
  });
};

export const generateExcel = async (
  surat: SuratData,
  pegawaiArr: Employee[],
  biayaMap: BiayaPegawaiMap,
  logoUrlData?: string // base64 string
) => {
  if (!pegawaiArr || pegawaiArr.length === 0) {
    throw new Error("Daftar pegawai kosong. Silakan pilih minimal satu pegawai di Tab Surat Tugas.");
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "SPPD Automator";
  wb.created = new Date();

  // --- SET KURUN WAKTU PENGGUNA ANGGARAN ---
  const defaultPA = getPenggunaAnggaran(surat.tglBerangkat || surat.tglSurat);
  const paName = defaultPA.nama;
  const paNip = defaultPA.nip;
  const paPangkat = defaultPA.pangkat;
  const suratYear = surat.tglBerangkat ? parseLocalDate(surat.tglBerangkat).getFullYear() : (surat.tglSurat ? parseLocalDate(surat.tglSurat).getFullYear() : 2026);
  const bendaharaName = surat.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom.";
  const bendaharaNip = surat.bendahara?.nip ? formatNIP(surat.bendahara.nip) : "19840421 201903 1 005";
  const bendaharaPangkat = surat.bendahara?.pangkat || "Penata Muda Tk. I";

  const usedSheetNames = new Set<string>(["Rekapitulasi"]);
  const getUniqueSheetName = (desired: string): string => {
    const sanitized = desired.replace(/[\[\]\*\\\/\?:]/g, "").replace(/^'+|'+$/g, "").trim() || "Sheet";
    let candidate = sanitized.substring(0, 31).replace(/^'+|'+$/g, "").trim() || "Sheet";
    if (!usedSheetNames.has(candidate.toLowerCase())) {
      usedSheetNames.add(candidate.toLowerCase());
      return candidate;
    }
    let counter = 2;
    while (true) {
      const suffix = ` (${counter})`;
      const baseMax = 31 - suffix.length;
      const attempt = `${sanitized.substring(0, baseMax).trim()}${suffix}`;
      if (!usedSheetNames.has(attempt.toLowerCase())) {
        usedSheetNames.add(attempt.toLowerCase());
        return attempt;
      }
      counter++;
    }
  };

  try {
    for (let i = 0; i < pegawaiArr.length; i++) {
      const emp = pegawaiArr[i];
      const biaya = biayaMap[emp.id] || [];
      
      // Tab name max 31 chars (guaranteed unique)
      const rawName = emp.nama ? emp.nama.replace(/[\[\]\*\\\/\?:]/g, "").trim() : "";
      const sheetName = getUniqueSheetName(rawName || `Pegawai_${i + 1}`);
      const ws = wb.addWorksheet(sheetName);

      // Exact Columns Width Matching The PDF
      ws.columns = [
        { key: "a", width: 6 },
        { key: "b", width: 45 },
        { key: "c", width: 22 },
        { key: "d", width: 25 },
      ];

      // Set default font for all columns to Arial 12
      ws.columns.forEach(col => {
        if (col) col.font = { name: 'Arial', size: 12 };
      });

      // Add Logo
      if (logoUrlData && !logoUrlData.includes("UGxlYXNlIHNldCBhIHVzZXItYWdlbnQ") && logoUrlData.length > 500) {
        try {
          // exceljs expects raw base64 without data URL prefix (e.g., "data:image/png;base64,")
          const base64Clean = logoUrlData.includes(",") ? logoUrlData.split(",")[1] : logoUrlData;
          const ext = logoUrlData.startsWith("data:image/jpeg") || logoUrlData.startsWith("data:image/jpg") ? "jpeg" : "png";
          const logoId = wb.addImage({
            base64: base64Clean,
            extension: ext,
          });
          // Place logo spanning over rows 1 to 4 preserving 400x480 (5:6) aspect ratio
          ws.addImage(logoId, {
            tl: { col: 0.1, row: 0.1 },
            ext: { width: 63, height: 75 }
          });
        } catch (e) {
          console.warn("Gagal menambahkan logo ke Excel:", e);
        }
      }

      // --- KOP SURAT ---
      ws.mergeCells("B1:D1");
      ws.getCell("B1").value = "PEMERINTAH KABUPATEN JEMBER";
      ws.getCell("B1").font = { name: 'Arial', size: 12 };
      
      ws.mergeCells("B2:D2");
      ws.getCell("B2").value = "DINAS KOMUNIKASI DAN INFORMATIKA";
      ws.getCell("B2").font = { name: 'Arial', bold: true, size: 14 };
      
      ws.mergeCells("B3:D3");
      ws.getCell("B3").value = "Jalan Nusantara Nomor 2, Kaliwates, Jember, Jawa Timur";
      ws.getCell("B3").font = { name: 'Arial', size: 12 };
      
      ws.mergeCells("B4:D4");
      ws.getCell("B4").value = "Telepon (0331) 5102507, Laman diskominfo.jemberkab.go.id";
      ws.getCell("B4").font = { name: 'Arial', size: 12 };

      for(let r=1; r<=4; r++) {
        ws.getCell(`B${r}`).alignment = { horizontal: "center" };
      }

      // Double bottom border
      ['A5', 'B5', 'C5', 'D5'].forEach(col => {
        ws.getCell(col).border = { top: { style: 'medium' } }; // using medium to simulate thicker/double border
      });

      ws.addRow([]); // Row 6 empty space

      // --- TITLE ---
      ws.mergeCells("A7:D7");
      ws.getCell("A7").value = "RINCIAN BIAYA PERJALANAN DINAS";
      ws.getCell("A7").font = { name: 'Arial', bold: true, underline: true, size: 14 };
      ws.getCell("A7").alignment = { horizontal: "center" };

      ws.addRow([]); // Row 8 empty

      // --- METADATA ---
      ws.getCell("B9").value = "Lampiran SPPD Nomor";
      ws.mergeCells("C9:D9"); 
      const noSuratCore = (surat.noSurat || "").includes("/") 
        ? (surat.noSurat.split("/")[1] || surat.noSurat)
        : (surat.noSurat || "......");
      ws.getCell("C9").value = `: 000.1.2.3/${noSuratCore}/35.09.323/${suratYear}`;

      ws.getCell("B10").value = "Lembar Ke";
      ws.mergeCells("C10:D10"); 
      ws.getCell("C10").value = `: ---`;

      ws.addRow([]); // Row 11

      // --- TABLE HEADERS ---
      ws.mergeCells("A12:A13"); ws.getCell("A12").value = "NO";
      ws.mergeCells("B12:B13"); ws.getCell("B12").value = "PERINCIAN BIAYA";
      ws.getCell("C12").value = "JUMLAH";
      ws.getCell("C13").value = "(Rp)";
      ws.mergeCells("D12:D13"); ws.getCell("D12").value = "KETERANGAN";

      ['A12', 'B12', 'C12', 'C13', 'D12'].forEach(c => {
        ws.getCell(c).font = { name: 'Arial', size: 12, bold: true };
        ws.getCell(c).alignment = { horizontal: "center", vertical: "middle" };
      });

      for(let r=12; r<=13; r++) {
        ['A', 'B', 'C', 'D'].forEach(c => {
          ws.getCell(`${c}${r}`).border = { top: {style:'thin'}, bottom: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'} };
        });
      }

      // --- TABLE DATA ---
      let grandTotal = 0;
      let rowIdx = 14;
      biaya.forEach((item, idx) => {
        const total = item.jumlah || 0;
        grandTotal += total;
        
        ws.getCell(`A${rowIdx}`).value = idx + 1;
        const { perincian, keterangan } = formatRincianBiayaItem(item);
        ws.getCell(`B${rowIdx}`).value = perincian;
        ws.getCell(`C${rowIdx}`).value = total;
        ws.getCell(`C${rowIdx}`).numFmt = '#,##0';
        ws.getCell(`D${rowIdx}`).value = "";
        
        ['A', 'B', 'C', 'D'].forEach(col => {
          ws.getCell(`${col}${rowIdx}`).border = { top: {style:'thin'}, bottom: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'} };
          ws.getCell(`${col}${rowIdx}`).alignment = { vertical: 'middle' };
        });
        
        ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'center' };
        
        rowIdx++;
      });

      // --- JUMLAH ---
      ws.mergeCells(`A${rowIdx}:B${rowIdx}`);
      ws.getCell(`A${rowIdx}`).value = "Jumlah";
      ws.getCell(`A${rowIdx}`).font = { name: 'Arial', size: 12, bold: true };
      ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'center' };
      ws.getCell(`A${rowIdx}`).border = { top: {style:'thin'}, bottom: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'} };
      ws.getCell(`B${rowIdx}`).border = { top: {style:'thin'}, bottom: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'} };

      ws.getCell(`C${rowIdx}`).value = grandTotal;
      ws.getCell(`C${rowIdx}`).numFmt = '#,##0';
      ws.getCell(`C${rowIdx}`).font = { name: 'Arial', size: 12, bold: true };
      ws.getCell(`C${rowIdx}`).border = { top: {style:'thin'}, bottom: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'} };

      ws.getCell(`D${rowIdx}`).border = { top: {style:'thin'}, bottom: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'} };

      rowIdx += 2;

      // --- TERBILANG ---
      ws.mergeCells(`A${rowIdx}:D${rowIdx}`);
      ws.getCell(`A${rowIdx}`).value = `Terbilang : ${terbilang(grandTotal)} Rupiah`;
      ws.getCell(`A${rowIdx}`).font = { name: 'Arial', size: 12, italic: true };
      ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'left' };

      rowIdx += 2;

      // --- SIGNATURES ---
      ws.mergeCells(`A${rowIdx}:B${rowIdx}`);
      ws.getCell(`A${rowIdx}`).value = "Telah dibayar sejumlah";
      ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'center' };

      ws.mergeCells(`C${rowIdx}:D${rowIdx}`);
      ws.getCell(`C${rowIdx}`).value = `Jember, ${surat.tglKembali ? formatTanggal(surat.tglKembali) : "........................"}`;
      ws.getCell(`C${rowIdx}`).alignment = { horizontal: 'center' };
      rowIdx++;

      ws.mergeCells(`A${rowIdx}:B${rowIdx}`);
      ws.getCell(`A${rowIdx}`).value = `Rp${grandTotal.toLocaleString("id-ID")}`;
      ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'center' };

      ws.mergeCells(`C${rowIdx}:D${rowIdx}`);
      ws.getCell(`C${rowIdx}`).value = "Telah menerima jumlah uang sebesar";
      ws.getCell(`C${rowIdx}`).alignment = { horizontal: 'center' };
      rowIdx++;

      ws.mergeCells(`A${rowIdx}:B${rowIdx}`);
      ws.getCell(`A${rowIdx}`).value = "Bendahara Pengeluaran";
      ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'center' };

      ws.mergeCells(`C${rowIdx}:D${rowIdx}`);
      ws.getCell(`C${rowIdx}`).value = `Rp${grandTotal.toLocaleString("id-ID")}`;
      ws.getCell(`C${rowIdx}`).alignment = { horizontal: 'center' };
      rowIdx++;

      ws.mergeCells(`C${rowIdx}:D${rowIdx}`);
      ws.getCell(`C${rowIdx}`).value = "Yang menerima,";
      ws.getCell(`C${rowIdx}`).alignment = { horizontal: 'center' };
      rowIdx += 4; // gap for signature dots


      ws.mergeCells(`A${rowIdx}:B${rowIdx}`);
      ws.getCell(`A${rowIdx}`).value = bendaharaName;
      ws.getCell(`A${rowIdx}`).font = { name: 'Arial', size: 12, underline: true };
      ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'center' };

      ws.mergeCells(`C${rowIdx}:D${rowIdx}`);
      ws.getCell(`C${rowIdx}`).value = emp.nama;
      ws.getCell(`C${rowIdx}`).font = { name: 'Arial', size: 12, underline: true };
      ws.getCell(`C${rowIdx}`).alignment = { horizontal: 'center' };
      rowIdx++;

      ws.mergeCells(`A${rowIdx}:B${rowIdx}`);
      ws.getCell(`A${rowIdx}`).value = `NIP. ${bendaharaNip}`;
      ws.getCell(`A${rowIdx}`).alignment = { horizontal: 'center' };

      ws.mergeCells(`C${rowIdx}:D${rowIdx}`);
      ws.getCell(`C${rowIdx}`).value = isValidNip(emp.nip) ? `NIP. ${formatNIP(emp.nip)}` : "";
      ws.getCell(`C${rowIdx}`).alignment = { horizontal: 'center' };

      // --- SETUP PRINT AREA RINCIAN BIAYA ---
      ws.pageSetup = {
        paperSize: 9, // A4
        orientation: 'portrait',
        printArea: `A1:D${rowIdx}`,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.5, right: 0.5, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
        horizontalCentered: true
      };

      // ============================================
      // GENERATE KWITANSI SHEET FOR THIS EMPLOYEE
      // ============================================
      const sheetNameKwitansi = getUniqueSheetName(rawName ? `Kwitansi_${rawName}` : `Kwitansi_${i + 1}`);
      const wsKwitansi = wb.addWorksheet(sheetNameKwitansi);

      wsKwitansi.columns = [
        { key: "a", width: 2 },   // outer margin
        { key: "b", width: 3 },   // inner left spacer
        { key: "c", width: 28 },  // Col 1: labels / Bendahara
        { key: "d", width: 4 },   // Colon
        { key: "e", width: 28 },  // Col 2: PPTK
        { key: "f", width: Math.max(30, emp.nama ? Math.floor(emp.nama.length * 1.15) : 30) },  // Col 3: Penerima
        { key: "g", width: 3 },   // inner right spacer
      ];

      wsKwitansi.columns.forEach(col => {
        if (col) col.font = { name: "Arial", size: 10 };
      });

      const setKVal = (cellAddress: string, val: any) => { wsKwitansi.getCell(cellAddress).value = val; };
      const setKAlign = (cellAddress: string, h: any, v?: any) => {
        wsKwitansi.getCell(cellAddress).alignment = { horizontal: h, vertical: v || "middle", wrapText: true };
      };

      // Title
      wsKwitansi.mergeCells("C3:F3");
      setKVal("C3", "KWITANSI");
      wsKwitansi.getCell("C3").font = { name: "Arial", size: 14, bold: true };
      setKAlign("C3", "center");
      wsKwitansi.getRow(3).height = 24;

      // Row 1: Sudah Terima Dari
      setKVal("C5", "Sudah Terima Dari");
      setKVal("D5", ":");
      setKAlign("D5", "center");
      wsKwitansi.mergeCells("E5:F5");
      setKVal("E5", "Pengguna Anggaran Dinas Komunikasi dan Informatika");
      wsKwitansi.getRow(5).height = 20;

      // Row 2: Jumlah Uang
      setKVal("C7", "Jumlah Uang");
      setKVal("D7", ":");
      setKAlign("D7", "center");
      wsKwitansi.mergeCells("E7:F7");
      setKVal("E7", grandTotal);
      wsKwitansi.getCell("E7").numFmt = '"Rp. "#,##0';
      wsKwitansi.getRow(7).height = 26;
      ["E7", "F7"].forEach(c => {
        const cell = wsKwitansi.getCell(c);
        cell.font = { name: "Arial", size: 12, bold: true };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEBF3E8" } };
        cell.border = {
          top: { style: "thin", color: { argb: "FF5B6570" } },
          bottom: { style: "thin", color: { argb: "FF5B6570" } },
          left: c === "E7" ? { style: "thin", color: { argb: "FF5B6570" } } : undefined,
          right: c === "F7" ? { style: "thin", color: { argb: "FF5B6570" } } : undefined,
        };
      });
      setKAlign("E7", "left", "middle");

      // Row 3: Untuk Pembayaran
      const { mainLine, subLine } = formatUntukPembayaranKwitansi(surat, biaya);
      setKVal("C9", "Untuk Pembayaran");
      setKVal("D9", ":");
      setKAlign("D9", "center", "top");
      setKAlign("C9", "left", "top");
      wsKwitansi.mergeCells("E9:F11");
      setKVal("E9", `${mainLine}\n${subLine}`);
      setKAlign("E9", "left", "top");
      wsKwitansi.getRow(9).height = 24;
      wsKwitansi.getRow(10).height = 24;
      wsKwitansi.getRow(11).height = 20;

      // Row 4: Terbilang
      setKVal("C13", "Terbilang");
      setKVal("D13", ":");
      setKAlign("D13", "center", "middle");
      wsKwitansi.mergeCells("E13:F14");
      setKVal("E13", `${terbilang(grandTotal)} Rupiah,-`);
      wsKwitansi.getRow(13).height = 20;
      wsKwitansi.getRow(14).height = 20;
      ["E13", "F13", "E14", "F14"].forEach(c => {
        const cell = wsKwitansi.getCell(c);
        cell.font = { name: "Arial", size: 10, bold: true, italic: true };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEBF3E8" } };
        cell.border = {
          top: c.endsWith("13") ? { style: "thin", color: { argb: "FF5B6570" } } : undefined,
          bottom: c.endsWith("14") ? { style: "thin", color: { argb: "FF5B6570" } } : undefined,
          left: c.startsWith("E") ? { style: "thin", color: { argb: "FF5B6570" } } : undefined,
          right: c.startsWith("F") ? { style: "thin", color: { argb: "FF5B6570" } } : undefined,
        };
      });
      setKAlign("E13", "left", "middle");

      // Date line aligned over Penerima column
      const tglPembayaranRef = surat.tglKembali || surat.tglBerangkat || surat.tglSurat;
      const bulanTahunKw = formatBulanTahunKwitansi(tglPembayaranRef);
      setKVal("F17", `Jember,    ${bulanTahunKw}`);
      setKAlign("F17", "center");

      // 3-Column Signatures Header
      setKVal("C18", "Bendahara Pengeluaran");
      setKVal("E18", "Pejabat Pelaksana Teknis Kegiatan");
      setKVal("F18", "Penerima");
      ["C18", "E18", "F18"].forEach(c => setKAlign(c, "center"));

      const defaultPPTK = getPPTK(tglPembayaranRef);
      const pptkName = (surat.pptk?.nama || defaultPPTK.nama).toUpperCase();
      const pptkNip = surat.pptk?.nip ? formatNIP(surat.pptk.nip) : formatNIP(defaultPPTK.nip);
      const empNipFormatted = isValidNip(emp.nip) ? formatNIP(emp.nip) : "";

      const rSig3 = 23;
      setKVal(`C${rSig3}`, bendaharaName.toUpperCase());
      setKVal(`E${rSig3}`, pptkName);
      setKVal(`F${rSig3}`, (emp.nama || "").toUpperCase());
      ["C", "E", "F"].forEach(c => {
        wsKwitansi.getCell(`${c}${rSig3}`).font = { name: "Arial", size: 9, bold: true, underline: true };
        setKAlign(`${c}${rSig3}`, "center");
      });

      setKVal(`C${rSig3 + 1}`, `NIP. ${bendaharaNip}`);
      setKVal(`E${rSig3 + 1}`, `NIP. ${pptkNip}`);
      setKVal(`F${rSig3 + 1}`, empNipFormatted ? `NIP. ${empNipFormatted}` : "NIP.");
      ["C", "E", "F"].forEach(c => {
        wsKwitansi.getCell(`${c}${rSig3 + 1}`).font = { name: "Arial", size: 9 };
        setKAlign(`${c}${rSig3 + 1}`, "center");
      });

      // Bottom Centered Pengguna Anggaran Signature
      const paStart = 26;
      wsKwitansi.mergeCells(`C${paStart}:F${paStart}`);
      setKVal(`C${paStart}`, "Mengetahui dan menyetujui");
      wsKwitansi.getCell(`C${paStart}`).font = { name: "Arial", size: 9.5, bold: true };
      setKAlign(`C${paStart}`, "center");

      wsKwitansi.mergeCells(`C${paStart + 1}:F${paStart + 1}`);
      setKVal(`C${paStart + 1}`, "PENGGUNA ANGGARAN");
      wsKwitansi.getCell(`C${paStart + 1}`).font = { name: "Arial", size: 9.5, bold: true };
      setKAlign(`C${paStart + 1}`, "center");

      wsKwitansi.mergeCells(`C${paStart + 2}:F${paStart + 2}`);
      setKVal(`C${paStart + 2}`, "Dinas Komunikasi dan Informatika");
      wsKwitansi.getCell(`C${paStart + 2}`).font = { name: "Arial", size: 9.5 };
      setKAlign(`C${paStart + 2}`, "center");

      wsKwitansi.mergeCells(`C${paStart + 3}:F${paStart + 3}`);
      setKVal(`C${paStart + 3}`, "Kabupaten Jember");
      wsKwitansi.getCell(`C${paStart + 3}`).font = { name: "Arial", size: 9.5 };
      setKAlign(`C${paStart + 3}`, "center");

      const paNameRow = 34;
      wsKwitansi.mergeCells(`C${paNameRow}:F${paNameRow}`);
      setKVal(`C${paNameRow}`, paName.toUpperCase());
      wsKwitansi.getCell(`C${paNameRow}`).font = { name: "Arial", size: 9.5, bold: true, underline: true };
      setKAlign(`C${paNameRow}`, "center");

      wsKwitansi.mergeCells(`C${paNameRow + 1}:F${paNameRow + 1}`);
      setKVal(`C${paNameRow + 1}`, formatPangkatTanpaGolongan(paPangkat) || "Pembina Utama Muda");
      wsKwitansi.getCell(`C${paNameRow + 1}`).font = { name: "Arial", size: 9 };
      setKAlign(`C${paNameRow + 1}`, "center");

      wsKwitansi.mergeCells(`C${paNameRow + 2}:F${paNameRow + 2}`);
      setKVal(`C${paNameRow + 2}`, `NIP. ${paNip}`);
      wsKwitansi.getCell(`C${paNameRow + 2}`).font = { name: "Arial", size: 9 };
      setKAlign(`C${paNameRow + 2}`, "center");

      // Draw Outer Double-like Thick Border
      const sc = "B", ec = "G", sr = 1, er = 37;
      for (let r = sr; r <= er; r++) {
        for (let charCode = sc.charCodeAt(0); charCode <= ec.charCodeAt(0); charCode++) {
          const c = String.fromCharCode(charCode);
          const cell = wsKwitansi.getCell(`${c}${r}`);
          const b: any = {};
          if (r === sr) b.top = { style: "thick" };
          if (r === er) b.bottom = { style: "thick" };
          if (c === sc) b.left = { style: "thick" };
          if (c === ec) b.right = { style: "thick" };
          if (Object.keys(b).length > 0) {
            cell.border = { ...cell.border, ...b };
          }
        }
      }

      wsKwitansi.pageSetup = {
        paperSize: 9, // A4
        orientation: "portrait",
        printArea: `B1:G37`,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
        horizontalCentered: true,
        verticalCentered: false,
      };
    }
  } catch (error: any) {
    console.error("GENERATE EXCEL INTERNAL ERROR:", error);
    throw new Error(`Kesalahan teknis saat menyusun file Excel: ${error.message}`);
  }

  // ============================================
  // GENERATE REKAPITULASI SHEET (3RD OUTPUT)
  // ============================================
  const wsRekap = wb.addWorksheet("Rekapitulasi");

  wsRekap.columns = [
    { key: "a", width: 5 },   // NO
    { key: "b", width: 35 },  // NAMA PENERIMA
    { key: "c", width: 8 },   // GOL
    { key: "d", width: 15 },  // TUJUAN
    { key: "e", width: 22 },  // TANGGAL PELAKSANAAN
    { key: "f", width: 35 },  // NO ST/SPPD
    { key: "g", width: 35 },  // KEPERLUAN
    { key: "h", width: 18 },  // BIAYA (Rp.)
    { key: "i", width: 25 },  // ALAT ANGKUTAN
  ];

  wsRekap.columns.forEach(col => {
    if (col) col.font = { name: 'Arial', size: 10 };
  });

  // Titles
  wsRekap.mergeCells("A1:I1");
  wsRekap.getCell("A1").value = "Rekapitulasi Pembayaran Penggantian Biaya Perjalanan Dinas";
  wsRekap.getCell("A1").font = { name: 'Arial', size: 11, bold: true };
  wsRekap.getCell("A1").alignment = { horizontal: 'center' };

  wsRekap.mergeCells("A2:I2");
  wsRekap.getCell("A2").value = "Anggaran Satuan Kerja Dinas Komunikasi dan Informatika";
  wsRekap.getCell("A2").font = { name: 'Arial', size: 11, bold: true };
  wsRekap.getCell("A2").alignment = { horizontal: 'center' };

  wsRekap.mergeCells("A3:I3");
  wsRekap.getCell("A3").value = `Kabupaten Jember Tahun ${suratYear}`;
  wsRekap.getCell("A3").font = { name: 'Arial', size: 11, bold: true };
  wsRekap.getCell("A3").alignment = { horizontal: 'center' };
  
  // Underline whole row 3
  ['A3','B3','C3','D3','E3','F3','G3','H3','I3'].forEach(c => {
    wsRekap.getCell(c).border = { bottom: { style: 'thin' } };
  });

  // Setup properties
  wsRekap.getCell("A5").value = "DPA/DPPA NO/ TANGGAL";
  wsRekap.getCell("D5").value = `: DPA/A.1/2.16.2.20.2.21.01.0000/001/${suratYear}`;
  
  wsRekap.getCell("A6").value = "PROGRAM";
  wsRekap.getCell("D6").value = ": Penunjang Urusan Pemerintah Daerah Kabupaten/ Kota";

  wsRekap.getCell("A7").value = "KEGIATAN";
  wsRekap.getCell("D7").value = ": Penyediaan Jasa Penunjang Urusan Pemerintah Daerah";

  wsRekap.getCell("A8").value = "SUB KEGIATAN";
  wsRekap.getCell("D8").value = ": Penyediaan Jasa Pelayanan Umum Kantor";

  const isJemberRekap = isJemberDestination(surat.tempatTujuan, surat.tempat);
  const kodeRekeningRekap = isJemberRekap ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";

  wsRekap.getCell("A9").value = "KODE REKENING";
  wsRekap.getCell("D9").value = `: ${kodeRekeningRekap}`;

  wsRekap.getCell("A10").value = "BAGIAN BULAN";
  wsRekap.getCell("D10").value = `: ${getBulanString(surat.tglKembali || surat.tglBerangkat)}`;

  // Table Headers
  const rh = 12; // Row Header
  wsRekap.getCell(`A${rh}`).value = "NO";
  wsRekap.getCell(`B${rh}`).value = "NAMA PENERIMA";
  wsRekap.getCell(`C${rh}`).value = "GOL";
  wsRekap.getCell(`D${rh}`).value = "TUJUAN";
  wsRekap.getCell(`E${rh}`).value = "TANGGAL\nPELAKSANAAN";
  wsRekap.getCell(`F${rh}`).value = "NO ST/SPPD";
  wsRekap.getCell(`G${rh}`).value = "KEPERLUAN";
  wsRekap.getCell(`H${rh}`).value = "BIAYA (Rp.)";
  wsRekap.getCell(`I${rh}`).value = "ALAT ANGKUTAN YANG\nDIGUNAKAN";

  ['A','B','C','D','E','F','G','H','I'].forEach(col => {
    const c = wsRekap.getCell(`${col}${rh}`);
    c.font = { name: 'Arial', size: 10, bold: true };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = { top:{style:'thin'}, bottom:{style:'thin'}, left:{style:'thin'}, right:{style:'thin'} };
  });

  let currentRRow = 13;
  let rekapGrandTotal = 0;

  pegawaiArr.forEach((emp, index) => {
    const empBiaya = biayaMap[emp.id] || [];
    const sumBiaya = empBiaya.reduce((acc, curr) => acc + (curr.jumlah || 0), 0);
    rekapGrandTotal += sumBiaya;

    wsRekap.getCell(`A${currentRRow}`).value = index + 1;
    wsRekap.getCell(`B${currentRRow}`).value = emp.nama;
    const golDisplay = (emp.golongan && emp.golongan.trim() !== "-")
      ? emp.golongan.trim()
      : (emp.pangkat && emp.pangkat.trim() !== "-" ? emp.pangkat.split('/')[0].trim() : "-");
    wsRekap.getCell(`C${currentRRow}`).value = golDisplay;
    wsRekap.getCell(`D${currentRRow}`).value = surat.tempatTujuan || "Jember";
    wsRekap.getCell(`E${currentRRow}`).value = formatDateRange(surat.tglBerangkat, surat.tglKembali);
    const noSuratFormatted = surat.noSurat
      ? (surat.noSurat.includes("/") ? surat.noSurat : `800.1.11.1/${surat.noSurat}/35.09.323/${suratYear}`)
      : `800.1.11.1/100.14/35.09.323/${suratYear}`;
    wsRekap.getCell(`F${currentRRow}`).value = noSuratFormatted;
    wsRekap.getCell(`G${currentRRow}`).value = surat.maksudPerjalanan || "";
    
    // Value for Biaya
    wsRekap.getCell(`H${currentRRow}`).value = sumBiaya;
    wsRekap.getCell(`H${currentRRow}`).numFmt = '"Rp " #,##0.00';
    
    const hasTiketPesawat = empBiaya.some(item => `${item.keterangan || ""} ${item.detail || ""}`.toLowerCase().includes("pesawat"));
    wsRekap.getCell(`I${currentRRow}`).value = hasTiketPesawat ? "Kendaraan Darat dan Udara" : "Kendaraan Darat";

    ['A','B','C','D','E','F','G','H','I'].forEach(col => {
       const cell = wsRekap.getCell(`${col}${currentRRow}`);
       cell.border = { top:{style:'thin'}, bottom:{style:'thin'}, left:{style:'thin'}, right:{style:'thin'} };
       cell.alignment = { vertical: 'middle', wrapText: true };
    });
    wsRekap.getCell(`A${currentRRow}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    wsRekap.getCell(`C${currentRRow}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: false };
    wsRekap.getCell(`D${currentRRow}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    wsRekap.getCell(`E${currentRRow}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

    currentRRow++;
  });

  // Footer / Total
  wsRekap.mergeCells(`A${currentRRow}:G${currentRRow}`);
  wsRekap.getCell(`H${currentRRow}`).value = rekapGrandTotal;
  wsRekap.getCell(`H${currentRRow}`).numFmt = '"Rp " #,##0.00';
  wsRekap.getCell(`H${currentRRow}`).font = { bold: true, name: 'Calibri', size: 12 };

  ['A','H','I'].forEach(col => { 
     // A represents merged A-G, so we apply border to A, H, I.
     // For excel JS it's better to loop the individual cells to apply bottom border properly
  });
  
  for(let charCode='A'.charCodeAt(0); charCode<='I'.charCodeAt(0); charCode++) {
     const c = String.fromCharCode(charCode);
     wsRekap.getCell(`${c}${currentRRow}`).border = { top:{style:'thin'}, bottom:{style:'thin'}, left:{style:'thin'}, right:{style:'thin'} };
  }

  currentRRow += 1;
  
  wsRekap.mergeCells(`A${currentRRow}:I${currentRRow}`);
  wsRekap.getCell(`A${currentRRow}`).value = `Terbilang : ${terbilang(rekapGrandTotal)} Rupiah`;
  wsRekap.getCell(`A${currentRRow}`).font = { name: 'Arial', size: 10, italic: true, bold: true };
  
  currentRRow += 2;

  // Signatures
  wsRekap.mergeCells(`A${currentRRow}:C${currentRRow}`);
  wsRekap.getCell(`A${currentRRow}`).value = "Menyetujui,";

  wsRekap.mergeCells(`A${currentRRow+1}:C${currentRRow+1}`);
  wsRekap.getCell(`A${currentRRow+1}`).value = "Pengguna Anggaran";

  wsRekap.mergeCells(`D${currentRRow+1}:F${currentRRow+1}`);
  wsRekap.getCell(`D${currentRRow+1}`).value = "Pejabat Pelaksana Teknis Kegiatan,";

  wsRekap.mergeCells(`G${currentRRow+1}:I${currentRRow+1}`);
  wsRekap.getCell(`G${currentRRow+1}`).value = "Bendahara Pengeluaran,";
  
  ['A','D','G'].forEach(c => wsRekap.getCell(`${c}${currentRRow}`).alignment = { horizontal: 'center' });
  ['A','D','G'].forEach(c => wsRekap.getCell(`${c}${currentRRow+1}`).alignment = { horizontal: 'center' });

  currentRRow += 5; // gap for signature dots

  const defaultPPTKRekap = getPPTK(surat.tglKembali || surat.tglBerangkat || surat.tglSurat);
  const pptkRekapName = surat.pptk?.nama || defaultPPTKRekap.nama;
  const pptkRekapNip = surat.pptk?.nip ? formatNIP(surat.pptk.nip) : formatNIP(defaultPPTKRekap.nip);
  const bendaharaRekapName = surat.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom.";
  const bendaharaRekapNip = surat.bendahara?.nip ? formatNIP(surat.bendahara.nip) : "19840421 201903 1 005";

  wsRekap.mergeCells(`A${currentRRow}:C${currentRRow}`);
  wsRekap.getCell(`A${currentRRow}`).value = paName;
  wsRekap.getCell(`A${currentRRow}`).font = { name:'Arial', size:10, bold:true, underline:true };
  
  wsRekap.mergeCells(`D${currentRRow}:F${currentRRow}`);
  wsRekap.getCell(`D${currentRRow}`).value = pptkRekapName;
  wsRekap.getCell(`D${currentRRow}`).font = { name:'Arial', size:10, bold:true, underline:true };

  wsRekap.mergeCells(`G${currentRRow}:I${currentRRow}`);
  wsRekap.getCell(`G${currentRRow}`).value = bendaharaRekapName;
  wsRekap.getCell(`G${currentRRow}`).font = { name:'Arial', size:10, bold:true, underline:true };

  ['A','D','G'].forEach(c => wsRekap.getCell(`${c}${currentRRow}`).alignment = { horizontal: 'center' });

  currentRRow++;

  wsRekap.mergeCells(`A${currentRRow}:C${currentRRow}`);
  wsRekap.getCell(`A${currentRRow}`).value = `NIP. ${paNip}`;

  wsRekap.mergeCells(`D${currentRRow}:F${currentRRow}`);
  wsRekap.getCell(`D${currentRRow}`).value = `NIP. ${pptkRekapNip}`;

  wsRekap.mergeCells(`G${currentRRow}:I${currentRRow}`);
  wsRekap.getCell(`G${currentRRow}`).value = `NIP. ${bendaharaRekapNip}`;

  ['A','D','G'].forEach(c => wsRekap.getCell(`${c}${currentRRow}`).alignment = { horizontal: 'center' });


  // --- SETUP PRINT AREA REKAPITULASI ---
  wsRekap.pageSetup = {
    paperSize: 9, // A4
    orientation: 'landscape',
    printArea: `A1:I${currentRRow}`,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.5, right: 0.5, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    horizontalCentered: true
  };

  // Save File
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  saveAs(blob, `Rincian_Kwitansi_dan_Rekap_SPPD.xlsx`);
};