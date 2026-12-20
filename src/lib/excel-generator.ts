import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { formatTanggal, isValidNip, formatNIP, getPenggunaAnggaran, getPPTK, formatRincianBiayaItem, formatGunaMembayar, getBulanString, formatDateRange, parseLocalDate } from "./utils";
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

      // Columns Configuration - Lebarkan border dan kolom agar leluasa
      wsKwitansi.columns = [
        { key: "a", width: 2 },   // margin
        { key: "b", width: 4 },   // inner left spacer
        { key: "c", width: 36 },  // Sign 1 (Pengguna Anggaran)
        { key: "d", width: 34 },  // Sign 2 (PPTK)
        { key: "e", width: 34 },  // Sign 3 (Bendahara)
        { key: "f", width: Math.max(38, emp.nama ? Math.floor(emp.nama.length * 1.25) : 38) },  // Sign 4 (Penerima)
        { key: "g", width: 4 },   // inner right spacer
      ];

      wsKwitansi.columns.forEach(col => {
        if (col) col.font = { name: 'Arial', size: 10 };
      });

      const setKVal = (cellAddress: string, val: any) => { wsKwitansi.getCell(cellAddress).value = val; };
      const setKAlign = (cellAddress: string, h: any, v?: any) => { wsKwitansi.getCell(cellAddress).alignment = { horizontal: h, vertical: v || 'middle', wrapText: true }; };

      const isJember = isJemberDestination(surat.tempatTujuan, surat.tempat);
      const kodeRekening = isJember ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";

      setKVal('E2', "No. Rekening"); setKVal('F2', `: ${kodeRekening}`);
      setKVal('E3', "Tahun Anggaran"); setKVal('F3', `: ${suratYear}`);
      setKVal('E4', "Nomor Bukti"); setKVal('F4', ":");

      wsKwitansi.mergeCells("C6:F6");
      setKVal('C6', "KWITANSI / BUKTI PEMBAYARAN");
      wsKwitansi.getCell('C6').font = { name: 'Arial', size: 11, bold: true };
      setKAlign('C6', 'center');

      setKVal('C8', "Telah terima dari");
      wsKwitansi.mergeCells("D8:F8");
      setKVal('D8', ": Pengguna Anggaran Dinas Kominfo");

      setKVal('C10', "Uang sebanyak.");
      wsKwitansi.mergeCells("D10:F11");
      setKVal('D10', `${terbilang(grandTotal)} Rupiah`);
      wsKwitansi.getCell('D10').font = { name: 'Arial', size: 11, bold: true, italic: true };
      setKAlign('D10', 'center');
      
      // Draw thick border around Uang Sebanyak box
      ['D10','E10','F10','D11','E11','F11'].forEach(c => {
        wsKwitansi.getCell(c).border = { top: {style:'medium'}, bottom:{style:'medium'}, left:{style:'medium'}, right:{style:'medium'} };
      }); 

      // Terbilang box (Gray background)
      setKVal('C13', "Terbilang :");
      wsKwitansi.mergeCells("D13:F13");
      setKVal('D13', grandTotal);
      wsKwitansi.getCell('D13').numFmt = '"Rp. " #,##0';
      
      ['C13', 'D13', 'E13', 'F13'].forEach(c => {
        const cell = wsKwitansi.getCell(c);
        cell.font = { name: 'Arial', size: 11, bold: true };
        if (c === 'C13') cell.font.italic = true;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
        cell.border = { top: {style:'thin'}, bottom: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'} };
      });
      setKAlign('C13', 'center');
      setKAlign('D13', 'left');

      // Maksud Perjalanan
      setKVal('C15', "Guna membayar");
      wsKwitansi.mergeCells("D15:F16");
      setKVal('D15', `: ${formatGunaMembayar(surat.maksudPerjalanan)}`);
      setKAlign('D15', 'left', 'top');

      // Signatures Header
      const tglKwitansiExcel = surat.tglKembali ? formatTanggal(surat.tglKembali) : "................";
      setKVal('C19', "Mengetahui / Menyetujui :"); setKVal('C20', "Pengguna Anggaran");
      setKVal('D19', "Setuju dibayar,"); setKVal('D20', "Pejabat Pelaksana"); setKVal('D21', "Teknis Kegiatan");
      setKVal('E19', "Lunas dibayar"); setKVal('E20', `Tanggal : ${tglKwitansiExcel}`); setKVal('E21', "Bendahara Pengeluaran");
      setKVal('F19', `Jember, ${tglKwitansiExcel}`); setKVal('F21', "Yang Menerima");

      for(let r=19; r<=21; r++) {
        ['C','D','E','F'].forEach(c => setKAlign(`${c}${r}`, 'center'));
      }

      // Identitas
      const defaultPPTK = getPPTK(surat.tglKembali || surat.tglBerangkat || surat.tglSurat);
      const pptkName = surat.pptk?.nama || defaultPPTK.nama;
      const pptkNip = surat.pptk?.nip ? formatNIP(surat.pptk.nip) : formatNIP(defaultPPTK.nip);
      const pptkPangkat = surat.pptk?.pangkat || defaultPPTK.pangkat;


      const rSigX = 27;
      setKVal(`C${rSigX}`, paName);
      setKVal(`D${rSigX}`, pptkName);
      setKVal(`E${rSigX}`, bendaharaName);
      setKVal(`F${rSigX}`, emp.nama);
      
      ['C','D','E','F'].forEach(c => {
        wsKwitansi.getCell(`${c}${rSigX}`).font = { name: 'Arial', size: 9, bold: true, underline: true };
        wsKwitansi.getCell(`${c}${rSigX}`).alignment = { horizontal: 'center', vertical: 'middle', wrapText: false };
      });

      setKVal(`C${rSigX+1}`, paPangkat);
      setKVal(`D${rSigX+1}`, pptkPangkat);
      setKVal(`E${rSigX+1}`, bendaharaPangkat);
      setKVal(`F${rSigX+1}`, (emp.pangkat && emp.pangkat.trim() !== "-") ? emp.pangkat : "");

      setKVal(`C${rSigX+2}`, `NIP. ${paNip}`);
      setKVal(`D${rSigX+2}`, `NIP. ${pptkNip}`);
      setKVal(`E${rSigX+2}`, `NIP. ${bendaharaNip}`);
      setKVal(`F${rSigX+2}`, isValidNip(emp.nip) ? `NIP. ${formatNIP(emp.nip)}` : "");

      for(let r=rSigX+1; r<=rSigX+2; r++) {
        ['C','D','E','F'].forEach(c => {
            wsKwitansi.getCell(`${c}${r}`).font = { name: 'Arial', size: 9 };
            setKAlign(`${c}${r}`, 'center');
        });
      }

      // Draw Outer Thick Border
      const sc='B', ec='G', sr=1, er=32; 
      for(let r=sr; r<=er; r++) {
        for(let charCode=sc.charCodeAt(0); charCode<=ec.charCodeAt(0); charCode++) {
            const c = String.fromCharCode(charCode);
            const cell = wsKwitansi.getCell(`${c}${r}`);
            let b: any = {};
            if (r === sr) b.top = {style: 'medium'};
            if (r === er) b.bottom = {style: 'medium'};
            if (c === sc) b.left = {style: 'medium'};
            if (c === ec) b.right = {style: 'medium'};
            
            if(Object.keys(b).length > 0) {
              cell.border = { ...cell.border, ...b };
            }
        }
      }

      // --- SETUP PRINT AREA KWITANSI ---
      wsKwitansi.pageSetup = {
        paperSize: 9, // A4
        orientation: 'portrait',
        printArea: `B1:G32`,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.5, right: 0.5, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
        horizontalCentered: true,
        verticalCentered: false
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