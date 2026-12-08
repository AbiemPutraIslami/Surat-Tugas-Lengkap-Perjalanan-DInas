import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatTanggal, calculateDuration, isValidNip, formatNIP, getPenggunaAnggaran, getPPTK, formatRincianBiayaItem, formatGunaMembayar, getBulanString, formatDateRange, parseLocalDate, formatPangkatGol } from "./utils";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { terbilang } from "./terbilang";
import { isJemberDestination } from "./rate-standards";

const formatRp = (num: number) => {
  return typeof num === "number" ? num.toLocaleString("id-ID") : "0";
};

const safeAddLogo = (
  doc: jsPDF,
  imgData: string | undefined,
  x: number,
  y: number,
  maxWidth: number,
  maxHeight: number
) => {
  if (!imgData || typeof imgData !== "string") return;
  if (imgData.includes("UGxlYXNlIHNldCBhIHVzZXItYWdlbnQ") || imgData.length < 500) return;

  try {
    const isJpeg = imgData.startsWith("data:image/jpeg") || imgData.startsWith("data:image/jpg");
    const format = isJpeg ? "JPEG" : "PNG";

    const imgProps = doc.getImageProperties(imgData);
    if (!imgProps || !imgProps.width || !imgProps.height || imgProps.fileType === "UNKNOWN") {
      return;
    }

    const ratio = Math.min(maxWidth / imgProps.width, maxHeight / imgProps.height);
    const w = imgProps.width * ratio;
    const h = imgProps.height * ratio;
    const xOffset = x + (maxWidth - w) / 2;
    const yOffset = y + (maxHeight - h) / 2;

    doc.addImage(imgData, format, xOffset, yOffset, w, h);
  } catch (err) {
    console.warn("Logo tidak dapat disematkan ke PDF:", err);
  }
};

export interface PDFPrintOptions {
  orientation?: "portrait" | "landscape" | "auto";
  scale?: "compact" | "normal" | "spacious";
  margin?: number; // in pt
  fitToSinglePage?: boolean;
  includeKop?: boolean;
  includeDasar?: boolean;
  includeTtd?: boolean;
  includeRincian?: boolean;
  includeKwitansi?: boolean;
  includeRekap?: boolean;
  save?: boolean;
}

export const generateSuratTugasPDF = (
  surat: SuratData,
  pegawaiArr: Employee[],
  logoUrl?: string,
  options?: PDFPrintOptions
): { doc: jsPDF; blob: Blob; filename: string } => {
  if (!pegawaiArr || pegawaiArr.length === 0) {
    throw new Error("Daftar pegawai kosong. Silakan pilih minimal satu pegawai (Ketua).");
  }

  const orientation = options?.orientation === "landscape" ? "l" : "p";
  const doc = new jsPDF(orientation, "pt", "a4");
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const isLandscape = orientation === "l";

  // Scale multipliers
  const scale = options?.scale === "compact" || (options?.fitToSinglePage && pegawaiArr.length > 3)
    ? 0.9
    : options?.scale === "spacious"
      ? 1.05
      : 1.0;

  const marginX = typeof options?.margin === "number" ? options.margin : (isLandscape ? 40 : 45);
  const includeKop = options?.includeKop !== false;
  const includeDasar = options?.includeDasar !== false;

  const ketua = pegawaiArr[0];
  const pengikut = pegawaiArr.slice(1);

  // --- KOP SURAT RESMI PEMERINTAH KABUPATEN JEMBER ---
  let currentY = 32;

  if (includeKop) {
    if (logoUrl) {
      safeAddLogo(doc, logoUrl, marginX, currentY, 42 * scale, 52 * scale);
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(11 * scale);
    doc.text("PEMERINTAH KABUPATEN JEMBER", pageWidth / 2 + 10, currentY + 10, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13 * scale);
    doc.text("DINAS KOMUNIKASI DAN INFORMATIKA", pageWidth / 2 + 10, currentY + 22, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9 * scale);
    doc.text("Jalan Nusantara Nomor 2, Kaliwates, Jember, Jawa Timur 68131", pageWidth / 2 + 10, currentY + 34, { align: "center" });
    doc.text("Telepon (0331) 5102507, Pos-el: diskominfo@jemberkab.go.id, Laman: diskominfo.jemberkab.go.id", pageWidth / 2 + 10, currentY + 44, { align: "center" });
    
    // Garis Kop Ganda
    currentY += 54;
    doc.setLineWidth(1.5);
    doc.line(marginX, currentY, pageWidth - marginX, currentY);
    doc.setLineWidth(0.5);
    doc.line(marginX, currentY + 3, pageWidth - marginX, currentY + 3);
    currentY += 18;
  } else {
    currentY = 40;
  }

  // --- JUDUL DOKUMEN ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5 * scale);
  doc.text("SURAT TUGAS", pageWidth / 2, currentY, { align: "center" });
  const titleW = doc.getTextWidth("SURAT TUGAS");
  doc.setLineWidth(1);
  doc.line(pageWidth / 2 - titleW / 2, currentY + 2, pageWidth / 2 + titleW / 2, currentY + 2);

  currentY += 14 * scale;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10 * scale);
  const suratYear = surat.tglBerangkat ? parseLocalDate(surat.tglBerangkat).getFullYear() : (surat.tglSurat ? parseLocalDate(surat.tglSurat).getFullYear() : 2026);
  const noSuratFormatted = surat.noSurat 
    ? (surat.noSurat.includes("/") ? surat.noSurat : `800.1.11.1/${surat.noSurat}/35.09.323/${suratYear}`)
    : `800.1.11.1/......../35.09.323/${suratYear}`;
  doc.text(`Nomor: ${noSuratFormatted}`, pageWidth / 2, currentY, { align: "center" });

  currentY += 18 * scale;

  // --- DASAR HUKUM / SURAT RUJUKAN (JIKA ADA) ---
  if (includeDasar && (surat.asalSurat || surat.noSuratAsal)) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5 * scale);
    doc.text("Dasar :", marginX, currentY);
    doc.setFont("helvetica", "normal");
    
    let dasarText = "";
    if (surat.asalSurat && surat.noSuratAsal) {
      dasarText = `Surat dari ${surat.asalSurat} Nomor: ${surat.noSuratAsal}`;
    } else if (surat.asalSurat) {
      dasarText = `Surat dari ${surat.asalSurat}`;
    } else {
      dasarText = `Surat Nomor: ${surat.noSuratAsal}`;
    }

    const dasarLines = doc.splitTextToSize(dasarText, pageWidth - marginX - 110);
    doc.text(dasarLines, marginX + 50, currentY);
    currentY += Math.max(14 * scale, dasarLines.length * 11 * scale + 4);
  }

  // --- PERINTAH / MEMBERI TUGAS ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10 * scale);
  doc.text("MEMERINTAHKAN :", pageWidth / 2, currentY, { align: "center" });
  currentY += 15 * scale;

  // --- KEPADA ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5 * scale);
  doc.text("Kepada :", marginX, currentY);

  if (pegawaiArr.length === 1) {
    currentY += 13 * scale;
    const itemX = marginX + 20;
    const valX = marginX + 130;
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5 * scale);
    doc.text("1. Nama", itemX, currentY);
    doc.text(`:  ${ketua.nama}`, valX, currentY);
    
    currentY += 13 * scale;
    doc.text("   Pangkat / Golongan", itemX, currentY);
    const pangkatGol = formatPangkatGol(ketua.pangkat, ketua.golongan);
    doc.text(`:  ${pangkatGol}`, valX, currentY);

    currentY += 13 * scale;
    doc.text("   NIP", itemX, currentY);
    doc.text(`:  ${isValidNip(ketua.nip) ? formatNIP(ketua.nip) : (ketua.nip || "-")}`, valX, currentY);

    currentY += 13 * scale;
    doc.text("   Jabatan", itemX, currentY);
    doc.text(`:  ${ketua.jabatan || "-"}`, valX, currentY);

    currentY += 16 * scale;
  } else {
    currentY += 5 * scale;
    const tableBody = pegawaiArr.map((emp, idx) => [
      idx + 1,
      `${emp.nama}\n${isValidNip(emp.nip) ? `NIP. ${formatNIP(emp.nip)}` : ""}`,
      formatPangkatGol(emp.pangkat, emp.golongan),
      emp.jabatan || "-",
      idx === 0 ? "Ketua Tim" : "Anggota"
    ]);

    const usableWidth = pageWidth - (marginX * 2);
    const col0 = 24;
    const col4 = isLandscape ? 85 : 70;
    const col2 = isLandscape ? 120 : 95;
    const col3 = isLandscape ? 160 : 120;
    const col1 = usableWidth - col0 - col4 - col2 - col3;

    autoTable(doc, {
      startY: currentY,
      head: [["NO", "NAMA / NIP", "PANGKAT / GOL", "JABATAN", "KEDUDUKAN"]],
      body: tableBody,
      theme: "plain",
      headStyles: { 
        fillColor: [245, 245, 245], 
        textColor: 0, 
        halign: "center", 
        fontStyle: "bold", 
        lineWidth: 0.5, 
        lineColor: [120, 120, 120],
        fontSize: 8 * scale
      },
      bodyStyles: { 
        textColor: 0, 
        lineWidth: 0.5, 
        lineColor: [150, 150, 150], 
        fontSize: (pegawaiArr.length > 5 ? 7.5 : 8) * scale,
        cellPadding: (pegawaiArr.length > 5 ? 2 : 3) * scale
      },
      columnStyles: {
        0: { halign: "center", cellWidth: col0 },
        1: { cellWidth: col1 },
        2: { cellWidth: col2 },
        3: { cellWidth: col3 },
        4: { halign: "center", cellWidth: col4 }
      },
      margin: { left: marginX, right: marginX }
    });

    currentY = (doc as any).lastAutoTable.finalY + (12 * scale);
  }

  // --- UNTUK ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5 * scale);
  doc.text("Untuk :", marginX, currentY);
  currentY += 12 * scale;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9 * scale);

  const durasiHari = calculateDuration(surat.tglBerangkat, surat.tglKembali);
  const durasiText = durasiHari > 0 ? `${durasiHari} (${terbilang(durasiHari).toLowerCase()}) hari` : "-";

  const untukList = [
    {
      label: "1.",
      text: `Melaksanakan perjalanan dinas dalam rangka : ${surat.maksudPerjalanan || "-"}`
    },
    {
      label: "2.",
      text: `Tempat Pelaksanaan : ${[surat.tempat, surat.tempatTujuan].filter(Boolean).join(", ") || "-"}`
    },
    {
      label: "3.",
      text: `Waktu Pelaksanaan : Selama ${durasiText}, terhitung mulai tanggal ${formatTanggal(surat.tglBerangkat) || "..."} s/d ${formatTanggal(surat.tglKembali) || "..."}.`
    },
    {
      label: "4.",
      text: `Biaya yang timbul sebagai akibat diterbitkannya Surat Tugas ini dibebankan pada Dokumen Pelaksanaan Anggaran (DPA) Dinas Komunikasi dan Informatika Kabupaten Jember Tahun Anggaran ${suratYear}.`
    },
    {
      label: "5.",
      text: "Setelah melaksanakan tugas, segera melaporkan hasil pelaksanaan kegiatan kepada pejabat pemberi tugas."
    }
  ];

  const untukContentWidth = pageWidth - marginX - 45;
  untukList.forEach(item => {
    doc.text(item.label, marginX + 15, currentY);
    const lines = doc.splitTextToSize(item.text, untukContentWidth);
    doc.text(lines, marginX + 28, currentY);
    currentY += lines.length * (10.5 * scale) + (3 * scale);
  });

  // --- TANDA TANGAN PEJABAT ---
  const signatureSpace = 110 * scale;
  let sigY = currentY + (20 * scale);
  if (sigY + signatureSpace > pageHeight - (25 * scale)) {
    doc.addPage("a4", isLandscape ? "l" : "p");
    sigY = 50 * scale;
  }
  const sigX = isLandscape ? pageWidth - 260 : pageWidth - 210;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9 * scale);
  doc.text("Ditetapkan di : Jember", sigX, sigY);
  sigY += 12 * scale;
  doc.text(`Pada tanggal  : ${formatTanggal(surat.tglSurat) || formatTanggal(new Date().toISOString())}`, sigX, sigY);
  sigY += 14 * scale;
  doc.text(`${surat.pejabatPenandatangan?.jabatan || "Kepala Dinas Komunikasi dan Informatika"},`, sigX, sigY);

  sigY += 44 * scale;
  doc.setFont("helvetica", "bold");
  const namaPejabat = surat.pejabatPenandatangan?.nama || "........................";
  doc.text(namaPejabat, sigX, sigY);
  const nameWidth = doc.getTextWidth(namaPejabat);
  doc.setLineWidth(0.8);
  doc.line(sigX, sigY + 2, sigX + nameWidth, sigY + 2);

  sigY += 12 * scale;
  doc.setFont("helvetica", "normal");
  const nipPejabat = surat.pejabatPenandatangan?.nip || "";
  doc.text(isValidNip(nipPejabat) ? `NIP. ${formatNIP(nipPejabat)}` : (nipPejabat ? `NIP. ${nipPejabat}` : ""), sigX, sigY);

  const cleanKetuaName = (ketua.nama || "Pegawai").replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `Surat_Tugas_${cleanKetuaName}.pdf`;

  if (options?.save !== false) {
    doc.save(filename);
  }

  const blob = doc.output("blob");
  return { doc, blob, filename };
};

export const generateBiayaPDF = (
  surat: SuratData, 
  pegawaiArr: Employee[], 
  biayaMap: BiayaPegawaiMap, 
  logoUrl: string,
  options?: PDFPrintOptions
): { doc: jsPDF; blob: Blob; filename: string } => {
  if (!pegawaiArr || pegawaiArr.length === 0) {
    throw new Error("Daftar pegawai kosong.");
  }

  const includeRincian = options?.includeRincian !== false;
  const includeKwitansi = options?.includeKwitansi !== false;
  const includeRekap = options?.includeRekap !== false;
  const preferredOrientation = options?.orientation || "auto";

  // Base doc orientation for page 1
  const firstPageOrientation = preferredOrientation === "landscape" 
    ? "l" 
    : preferredOrientation === "portrait" 
      ? "p" 
      : (!includeRincian && !includeKwitansi && includeRekap ? "l" : "p");

  const doc = new jsPDF(firstPageOrientation, "pt", "a4");

  let rekapGrandTotal = 0;
  let pageCount = 0;

  const isJember = isJemberDestination(surat.tempatTujuan, surat.tempat);
  const kodeRekening = isJember ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";
  const suratYear = surat.tglBerangkat ? parseLocalDate(surat.tglBerangkat).getFullYear() : (surat.tglSurat ? parseLocalDate(surat.tglSurat).getFullYear() : 2026);

  // --- SET KURUN WAKTU PENGGUNA ANGGARAN ---
  const defaultPA = getPenggunaAnggaran(surat.tglBerangkat || surat.tglSurat);
  const paName = defaultPA.nama;
  const paNip = defaultPA.nip;
  const paPangkat = defaultPA.pangkat;

  const scale = options?.scale === "compact" || options?.fitToSinglePage ? 0.92 : options?.scale === "spacious" ? 1.05 : 1.0;
  const marginX = typeof options?.margin === "number" ? options.margin : 45;

  for (let i = 0; i < pegawaiArr.length; i++) {
    const emp = pegawaiArr[i];
    const biayaList = biayaMap[emp.id] || [];
    let empTotal = 0;

    // --- PAGE: RINCIAN BIAYA ---
    if (includeRincian) {
      const rincianOrient = preferredOrientation === "landscape" ? "l" : "p";
      if (pageCount > 0) {
        doc.addPage("a4", rincianOrient);
      }
      pageCount++;

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      if (options?.includeKop !== false && logoUrl) {
        safeAddLogo(doc, logoUrl, marginX, 30, 42 * scale, 52 * scale);
      }

      if (options?.includeKop !== false) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(11 * scale);
        doc.text("PEMERINTAH KABUPATEN JEMBER", pageWidth / 2 + 10, 40, { align: "center" });
        doc.setFont("helvetica", "bold");
        doc.setFontSize(13 * scale);
        doc.text("DINAS KOMUNIKASI DAN INFORMATIKA", pageWidth / 2 + 10, 52, { align: "center" });
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9.5 * scale);
        doc.text("Jalan Nusantara Nomor 2, Kaliwates, Jember, Jawa Timur", pageWidth / 2 + 10, 64, { align: "center" });
        doc.text("Telepon (0331) 5102507, Laman diskominfo.jemberkab.go.id", pageWidth / 2 + 10, 74, { align: "center" });
        
        doc.setLineWidth(1.5);
        doc.line(marginX, 85, pageWidth - marginX, 85);
        doc.setLineWidth(0.5);
        doc.line(marginX, 88, pageWidth - marginX, 88);
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11 * scale);
      doc.text("RINCIAN BIAYA PERJALANAN DINAS", pageWidth / 2, 112 * scale, { align: "center" });
      const textWidth = doc.getTextWidth("RINCIAN BIAYA PERJALANAN DINAS");
      doc.setLineWidth(1);
      doc.line(pageWidth / 2 - textWidth / 2, 114 * scale, pageWidth / 2 + textWidth / 2, 114 * scale);

      doc.setFontSize(9.5 * scale);
      doc.setFont("helvetica", "normal");
      const noSuratCore = (surat.noSurat || "").includes("/") 
        ? (surat.noSurat.split("/")[1] || surat.noSurat)
        : (surat.noSurat || "......");
      doc.text("Lampiran SPPD Nomor", marginX + 20, 134 * scale);
      doc.text(`: 000.1.2.3/${noSuratCore}/35.09.323/${suratYear}`, marginX + 200, 134 * scale);
      doc.text("Tanggal", marginX + 20, 147 * scale);
      doc.text(`: ${formatTanggal(surat.tglSurat || "") || "-"}`, marginX + 200, 147 * scale);

      const rincianBody = biayaList.map((item, idx) => {
        empTotal += item.jumlah;
        const { perincian } = formatRincianBiayaItem(item);
        return [
          idx + 1,
          perincian,
          formatRp(item.jumlah),
          ""
        ];
      });

      rekapGrandTotal += empTotal;

      const usableWidth = pageWidth - (marginX * 2);
      autoTable(doc, {
        startY: 160 * scale,
        head: [[
          { content: "NO", styles: { halign: "center", valign: "middle" } }, 
          { content: "PERINCIAN BIAYA", styles: { halign: "center", valign: "middle" } }, 
          { content: "JUMLAH (Rp)", styles: { halign: "center", valign: "middle" } }, 
          { content: "KETERANGAN", styles: { halign: "center", valign: "middle" } }
        ]],
        body: [
          ...rincianBody,
          [{ content: "Jumlah Total", colSpan: 2, styles: { halign: "right", fontStyle: "bold" } }, { content: formatRp(empTotal), styles: { fontStyle: "bold", halign: "right" } }, ""]
        ],
        theme: "plain",
        headStyles: { fillColor: [245, 245, 245], textColor: 0, halign: "center", fontStyle: "bold", lineWidth: 0.8, lineColor: [0, 0, 0], fontSize: 8.5 * scale },
        bodyStyles: { textColor: 0, lineWidth: 0.8, lineColor: [0, 0, 0], fontSize: 8.5 * scale, cellPadding: 3 * scale },
        columnStyles: {
          0: { halign: "center", cellWidth: 28 },
          1: { cellWidth: usableWidth * 0.46 },
          2: { halign: "right", cellWidth: usableWidth * 0.24 },
          3: { cellWidth: usableWidth * 0.24 }
        },
        margin: { left: marginX, right: marginX }
      });

      let currentY = (doc as any).lastAutoTable.finalY + (14 * scale);
      
      doc.setFont("helvetica", "italic");
      doc.setFontSize(9 * scale);
      const rincianTerbilangLines = doc.splitTextToSize(`Terbilang : ${terbilang(empTotal)} Rupiah`, pageWidth - (marginX * 2));
      doc.text(rincianTerbilangLines, marginX, currentY);
      
      currentY += 12 * scale + (rincianTerbilangLines.length * 11 * scale);

      const neededRincianSignHeight = 90 * scale;
      if (currentY + neededRincianSignHeight > pageHeight - (25 * scale)) {
        doc.addPage("a4", preferredOrientation === "landscape" ? "l" : "p");
        currentY = 45 * scale;
      }

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5 * scale);
      doc.text("Telah dibayar sejumlah", 170, currentY, { align: "center" });
      const tglRincian = surat.tglKembali ? formatTanggal(surat.tglKembali) : "........................";
      doc.text(`Jember, ${tglRincian}`, pageWidth - 160, currentY, { align: "center" });
      
      currentY += 11 * scale;
      doc.text(`Rp ${formatRp(empTotal)}`, 170, currentY, { align: "center" });
      doc.text("Telah menerima jumlah uang sebesar", pageWidth - 160, currentY, { align: "center" });

      currentY += 11 * scale;
      doc.text("Bendahara Pengeluaran,", 170, currentY, { align: "center" });
      doc.text(`Rp ${formatRp(empTotal)}`, pageWidth - 160, currentY, { align: "center" });

      currentY += 11 * scale;
      doc.text("Yang Menerima,", pageWidth - 160, currentY, { align: "center" });

      currentY += 45 * scale;
      
      // Names underlined
      const bendaharaName = surat.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom.";
      const bendaharaNip = surat.bendahara?.nip ? formatNIP(surat.bendahara.nip) : "19840421 201903 1 005";
      doc.setFont("helvetica", "bold");
      doc.text(bendaharaName, 170, currentY, { align: "center" });
      const bNameW = doc.getTextWidth(bendaharaName);
      doc.line(170 - bNameW / 2, currentY + 2, 170 + bNameW / 2, currentY + 2);
      
      const empName = emp.nama;
      doc.text(empName, pageWidth - 160, currentY, { align: "center" });
      const eNameW = doc.getTextWidth(empName);
      doc.line(pageWidth - 160 - eNameW / 2, currentY + 2, pageWidth - 160 + eNameW / 2, currentY + 2);

      currentY += 11 * scale;
      doc.setFont("helvetica", "normal");
      doc.text(`NIP. ${bendaharaNip}`, 170, currentY, { align: "center" });
      if (isValidNip(emp.nip)) {
        doc.text(`NIP. ${formatNIP(emp.nip)}`, pageWidth - 160, currentY, { align: "center" });
      }
    }

    // --- PAGE: KWITANSI ---
    if (includeKwitansi) {
      const kwitansiOrient = preferredOrientation === "landscape" ? "l" : "p";
      if (pageCount > 0) {
        doc.addPage("a4", kwitansiOrient);
      }
      pageCount++;

      const kwitansiPageWidth = doc.internal.pageSize.getWidth();
      // Lebarkan border kuitansi agar leluasa, mepet ke tepi kertas kanan-kiri sesuai instruksi
      const marginKwitansi = 8 * scale;
      const frameX = marginKwitansi;
      const frameW = kwitansiPageWidth - (marginKwitansi * 2);
      const frameY = 22 * scale;

      const rightBlockX = frameX + frameW - (155 * scale);
      const rightBlockColon = frameX + frameW - (80 * scale);
      doc.setFontSize(8.5 * scale);
      doc.setFont("helvetica", "normal");
      doc.text("No. Rekening", rightBlockX, frameY + 16 * scale);
      doc.text(`: ${kodeRekening}`, rightBlockColon, frameY + 16 * scale);
      doc.text("Tahun Anggaran", rightBlockX, frameY + 28 * scale);
      doc.text(`: ${suratYear}`, rightBlockColon, frameY + 28 * scale);
      doc.text("Nomor Bukti", rightBlockX, frameY + 40 * scale);
      doc.text(": ", rightBlockColon, frameY + 40 * scale);

      const kwTitleY = frameY + 66 * scale;
      doc.setFontSize(12 * scale);
      doc.setFont("helvetica", "bold");
      doc.text("KWITANSI / BUKTI PEMBAYARAN", kwitansiPageWidth / 2, kwTitleY, { align: "center" });
      const kwTitleW = doc.getTextWidth("KWITANSI / BUKTI PEMBAYARAN");
      doc.setLineWidth(1);
      doc.line(kwitansiPageWidth / 2 - kwTitleW / 2, kwTitleY + 2.5 * scale, kwitansiPageWidth / 2 + kwTitleW / 2, kwTitleY + 2.5 * scale);

      const labelX = frameX + 18 * scale;
      const colonX = frameX + 112 * scale;
      const valueX = frameX + 122 * scale;
      const valBoxW = frameX + frameW - valueX - (18 * scale);
      let curY = kwTitleY + 28 * scale;

      // Row 1: Telah terima dari
      doc.setFontSize(9 * scale);
      doc.setFont("helvetica", "normal");
      doc.text("Telah terima dari", labelX, curY);
      doc.text(":", colonX, curY);
      doc.text("Pengguna Anggaran Dinas Komunikasi dan Informatika", valueX, curY);

      // Row 2: Uang sebanyak.
      curY += 24 * scale;
      const terbilangText = `${terbilang(empTotal)} Rupiah`;
      doc.setFont("helvetica", "bolditalic");
      const terbilangLines = doc.splitTextToSize(terbilangText, valBoxW - 20);
      const boxHeight = Math.max(30 * scale, 14 * scale + (terbilangLines.length * 13 * scale));

      doc.setFont("helvetica", "normal");
      doc.text("Uang sebanyak.", labelX, curY + (boxHeight / 2) + 3 * scale);
      doc.text(":", colonX, curY + (boxHeight / 2) + 3 * scale);

      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(1.1);
      doc.rect(valueX, curY, valBoxW, boxHeight);
      doc.setFont("helvetica", "bolditalic");
      const textBaseY = curY + (boxHeight / 2) - ((terbilangLines.length - 1) * 6.5 * scale);
      for (let t = 0; t < terbilangLines.length; t++) {
        doc.text(terbilangLines[t], valueX + valBoxW / 2, textBaseY + 3.5 * scale + (t * 13 * scale), { align: "center" });
      }

      curY += boxHeight + 14 * scale;

      // Row 3: Terbilang (Nominal Rp)
      doc.setFont("helvetica", "italic");
      doc.setFontSize(9 * scale);
      doc.text("Terbilang", labelX, curY + 13 * scale);
      doc.text(":", colonX, curY + 13 * scale);

      const rpBoxWidth = Math.min(240 * scale, valBoxW);
      doc.setFillColor(225, 225, 225);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.8);
      doc.rect(valueX, curY, rpBoxWidth, 22 * scale, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5 * scale);
      doc.text(`Rp. ${formatRp(empTotal)},-`, valueX + 10 * scale, curY + 14.5 * scale);

      curY += 22 * scale + 18 * scale;

      // Row 4: Guna membayar
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9 * scale);
      doc.text("Guna membayar", labelX, curY);
      doc.text(":", colonX, curY);

      const gunaMembayarContent = formatGunaMembayar(surat.maksudPerjalanan);
      const maksudLines = doc.splitTextToSize(gunaMembayarContent, valBoxW);
      doc.text(maksudLines, valueX, curY);

      curY += Math.max(maksudLines.length * 14 * scale, 18 * scale) + 42 * scale;

      // Signatures - 4 Penandatangan: PA, PPTK, Bendahara, Penerima
      const sigY = curY;
      
      // Distribusikan 4 kolom penandatangan secara proporsional.
      // Berikan ruang ekstra untuk Kolom 2 (PPTK) dan Kolom 4 (Penerima)
      // agar nama panjang memiliki ruang leluasa di samping dan tidak pernah menabrak border.
      const x1 = frameX + (frameW * 0.138);
      const x2 = frameX + (frameW * 0.380);
      const x3 = frameX + (frameW * 0.622);
      const x4 = frameX + (frameW * 0.854);

      const defaultPPTK = getPPTK(surat.tglKembali || surat.tglBerangkat || surat.tglSurat);
      const pptkName = surat.pptk?.nama || defaultPPTK.nama;
      const pptkNip = surat.pptk?.nip ? formatNIP(surat.pptk.nip) : formatNIP(defaultPPTK.nip);
      const pptkPangkat = surat.pptk?.pangkat || defaultPPTK.pangkat || "Pembina";
      const bendaharaName = surat.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom.";
      const bendaharaNip = surat.bendahara?.nip ? formatNIP(surat.bendahara.nip) : "19840421 201903 1 005";

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2 * scale);

      // Kolom 1: Pengguna Anggaran
      doc.text("Mengetahui / Menyetujui :", x1, sigY, { align: "center" });
      doc.text("Pengguna Anggaran,", x1, sigY + 10 * scale, { align: "center" });

      // Kolom 2: PPTK
      doc.text("Setuju dibayar,", x2, sigY, { align: "center" });
      doc.text("Pejabat Pelaksana Teknis Kegiatan,", x2, sigY + 10 * scale, { align: "center" });

      // Kolom 3: Bendahara Pengeluaran
      const tglKwitansi = surat.tglKembali ? formatTanggal(surat.tglKembali) : "........................";
      doc.text("Lunas dibayar,", x3, sigY - 1 * scale, { align: "center" });
      doc.text(`Tanggal : ${tglKwitansi}`, x3, sigY + 6 * scale, { align: "center" });
      doc.text("Bendahara Pengeluaran,", x3, sigY + 14 * scale, { align: "center" });

      // Kolom 4: Yang Menerima
      doc.text(`Jember, ${tglKwitansi}`, x4, sigY, { align: "center" });
      doc.text("Yang Menerima,", x4, sigY + 10 * scale, { align: "center" });

      const nameY = sigY + (54 * scale);

      // Helper untuk menggambar nama dalam 1 baris tanpa wrap text dan berjarak aman dari border
      const drawSingleLineName = (name: string, centerX: number, y: number, maxHalfW: number) => {
        let fSize = 7.2 * scale;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(fSize);
        let w = doc.getTextWidth(name);

        // Jika nama panjang, perkecil font secara bertahap agar tetap 1 baris tanpa wrap & tidak nabrak border
        while (w / 2 > maxHalfW && fSize > 5.2 * scale) {
          fSize -= 0.15;
          doc.setFontSize(fSize);
          w = doc.getTextWidth(name);
        }

        doc.text(name, centerX, y, { align: "center" });
        doc.line(centerX - w / 2, y + 2, centerX + w / 2, y + 2);
      };

      const maxHalfW1 = x1 - (frameX + 8 * scale);
      const maxHalfW2 = ((x3 - x1) / 2) - 6 * scale;
      const maxHalfW3 = ((x4 - x2) / 2) - 6 * scale;
      const maxHalfW4 = (frameX + frameW - 8 * scale) - x4;

      drawSingleLineName(paName, x1, nameY, maxHalfW1);
      drawSingleLineName(pptkName, x2, nameY, maxHalfW2);
      drawSingleLineName(bendaharaName, x3, nameY, maxHalfW3);
      drawSingleLineName(emp.nama, x4, nameY, maxHalfW4);

      // Pangkat
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7 * scale);
      const bendaharaPangkat = surat.bendahara?.pangkat || "Penata Muda Tk. I";
      doc.text(paPangkat, x1, nameY + 10 * scale, { align: "center" });
      doc.text(pptkPangkat, x2, nameY + 10 * scale, { align: "center" });
      doc.text(bendaharaPangkat, x3, nameY + 10 * scale, { align: "center" });
      const empPangkatClean = (emp.pangkat || "").trim();
      if (empPangkatClean && empPangkatClean !== "-") {
        doc.text(empPangkatClean, x4, nameY + 10 * scale, { align: "center" });
      }

      // NIP
      doc.text(`NIP. ${paNip}`, x1, nameY + 20 * scale, { align: "center" });
      doc.text(`NIP. ${pptkNip}`, x2, nameY + 20 * scale, { align: "center" });
      doc.text(`NIP. ${bendaharaNip}`, x3, nameY + 20 * scale, { align: "center" });
      if (isValidNip(emp.nip)) {
        doc.text(`NIP. ${formatNIP(emp.nip)}`, x4, nameY + 20 * scale, { align: "center" });
      }

      // BINGKAI LUAR KWITANSI SESUAI CONTOH RESMI (Dilebarkan & Nyaman)
      const frameBottom = nameY + 34 * scale;
      const frameH = frameBottom - frameY;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(1.4);
      doc.rect(frameX, frameY, frameW, frameH);
      doc.setLineWidth(0.5);
      doc.rect(frameX + 2.5, frameY + 2.5, frameW - 5, frameH - 5);
    }
  }

  // --- PAGE: REKAPITULASI BIAYA SPPD (FORMAT PERSIS EXCEL) ---
  if (includeRekap && pegawaiArr.length > 0) {
    if (pageCount > 0) {
      doc.addPage("a4", "l");
    }
    pageCount++;

    const pageWidthL = doc.internal.pageSize.getWidth();
    const pageHeightL = doc.internal.pageSize.getHeight();

    // 1. Title Block (Persis Excel A1:A3)
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5 * scale);
    doc.text("Rekapitulasi Pembayaran Penggantian Biaya Perjalanan Dinas", pageWidthL / 2, 26 * scale, { align: "center" });
    doc.text("Anggaran Satuan Kerja Dinas Komunikasi dan Informatika", pageWidthL / 2, 38 * scale, { align: "center" });
    doc.text(`Kabupaten Jember Tahun ${suratYear}`, pageWidthL / 2, 50 * scale, { align: "center" });

    // Underline sepanjang tabel (Row 3 underline)
    doc.setLineWidth(0.6);
    doc.line(36, 56 * scale, pageWidthL - 36, 56 * scale);

    // 2. Metadata Block (Persis Excel A5:D10)
    doc.setFontSize(8 * scale);
    doc.setFont("helvetica", "normal");
    const metaXLabel = 36;
    const metaXColon = 175;
    let metaY = 68 * scale;
    const lineSpacing = 11 * scale;

    doc.text("DPA/DPPA NO/ TANGGAL", metaXLabel, metaY);
    doc.text(`: DPA/A.1/2.16.2.20.2.21.01.0000/001/${suratYear}`, metaXColon, metaY);

    metaY += lineSpacing;
    doc.text("PROGRAM", metaXLabel, metaY);
    doc.text(": Penunjang Urusan Pemerintah Daerah Kabupaten/ Kota", metaXColon, metaY);

    metaY += lineSpacing;
    doc.text("KEGIATAN", metaXLabel, metaY);
    doc.text(": Penyediaan Jasa Penunjang Urusan Pemerintah Daerah", metaXColon, metaY);

    metaY += lineSpacing;
    doc.text("SUB KEGIATAN", metaXLabel, metaY);
    doc.text(": Penyediaan Jasa Pelayanan Umum Kantor", metaXColon, metaY);

    const isJemberRekap = isJemberDestination(surat.tempatTujuan, surat.tempat);
    const kodeRekeningRekap = isJemberRekap ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";

    metaY += lineSpacing;
    doc.text("KODE REKENING", metaXLabel, metaY);
    doc.text(`: ${kodeRekeningRekap}`, metaXColon, metaY);

    metaY += lineSpacing;
    doc.text("BAGIAN BULAN", metaXLabel, metaY);
    doc.text(`: ${getBulanString(surat.tglKembali || surat.tglBerangkat)}`, metaXColon, metaY);

    // 3. Table Data (Persis Kolom & Format Excel)
    let rekapGrandTotal = 0;
    const rekapBodyData = pegawaiArr.map((emp, index) => {
      const empBiaya = biayaMap[emp.id] || [];
      const sumBiaya = empBiaya.reduce((acc, curr) => acc + (curr.jumlah || 0), 0);
      rekapGrandTotal += sumBiaya;

      const hasTiketPesawat = empBiaya.some(item => `${item.keterangan || ""} ${item.detail || ""}`.toLowerCase().includes("pesawat"));
      const transportText = hasTiketPesawat ? "Kendaraan Darat dan Udara" : "Kendaraan Darat";

      const noSuratFormatted = surat.noSurat
        ? (surat.noSurat.includes("/") ? surat.noSurat : `800.1.11.1/${surat.noSurat}/35.09.323/${suratYear}`)
        : `800.1.11.1/100.14/35.09.323/${suratYear}`;

      const golDisplay = (emp.golongan && emp.golongan.trim() !== "-")
        ? emp.golongan.trim()
        : (emp.pangkat && emp.pangkat.trim() !== "-" ? emp.pangkat.split('/')[0].trim() : "-");

      return [
        index + 1,
        emp.nama,
        golDisplay,
        surat.tempatTujuan || "Jember",
        formatDateRange(surat.tglBerangkat, surat.tglKembali),
        noSuratFormatted,
        surat.maksudPerjalanan || "",
        `Rp ${sumBiaya.toLocaleString("id-ID")},00`,
        transportText
      ];
    });

    const totalAll = rekapGrandTotal;

    const tableStartY = metaY + (13 * scale);

    autoTable(doc, {
      startY: tableStartY,
      head: [["NO", "NAMA PENERIMA", "GOL", "TUJUAN", "TANGGAL\nPELAKSANAAN", "NO ST/SPPD", "KEPERLUAN", "BIAYA (Rp.)", "ALAT ANGKUTAN YANG\nDIGUNAKAN"]],
      body: [
        ...rekapBodyData,
        [
          { content: "", colSpan: 7, styles: { halign: "center" } },
          { content: `Rp ${totalAll.toLocaleString("id-ID")},00`, styles: { fontStyle: "bold", halign: "right" } },
          { content: "", styles: { halign: "center" } }
        ]
      ],
      theme: "grid",
      headStyles: { 
        fillColor: [255, 255, 255], 
        textColor: [0, 0, 0], 
        lineColor: [0, 0, 0], 
        lineWidth: 0.5, 
        halign: "center", 
        valign: "middle", 
        fontStyle: "bold", 
        fontSize: 7.5 * scale 
      },
      columnStyles: {
        0: { halign: "center", cellWidth: 24, valign: "middle" },
        1: { cellWidth: 126, valign: "middle" },
        2: { halign: "center", cellWidth: 35, valign: "middle" },
        3: { halign: "center", cellWidth: 60, valign: "middle" },
        4: { halign: "center", cellWidth: 90, valign: "middle" },
        5: { halign: "center", cellWidth: 130, valign: "middle" },
        6: { cellWidth: 130, valign: "middle" },
        7: { halign: "right", cellWidth: 85, valign: "middle" },
        8: { halign: "center", cellWidth: 89, valign: "middle" }
      },
      styles: { 
        fontSize: 7.2 * scale, 
        valign: "middle", 
        cellPadding: 3 * scale, 
        lineColor: [0, 0, 0], 
        lineWidth: 0.5,
        textColor: [0, 0, 0]
      },
      margin: { left: 36, right: 36 }
    });

    let rekapFinalY = (doc as any).lastAutoTable.finalY + (12 * scale);

    // 4. Terbilang (Persis Excel: Italic Bold)
    doc.setFontSize(8.5 * scale);
    doc.setFont("helvetica", "bolditalic");
    const rekapTerbilangLines = doc.splitTextToSize(`Terbilang : ${terbilang(totalAll)} Rupiah`, pageWidthL - 72);
    doc.text(rekapTerbilangLines, 36, rekapFinalY);

    rekapFinalY += (rekapTerbilangLines.length * 9 * scale) + (16 * scale);

    // 5. Signatures (Persis 3 Kolom Excel: Pengguna Anggaran, PPTK, Bendahara Pengeluaran)
    const neededSignHeight = 70 * scale;
    if (rekapFinalY + neededSignHeight > pageHeightL - (25 * scale)) {
      doc.addPage("a4", "l");
      rekapFinalY = 45 * scale;
    }

    const signY = rekapFinalY;
    const x1 = 150;
    const x2 = pageWidthL / 2;
    const x3 = pageWidthL - 150;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2 * scale);

    // Row 1 & 2 Headers
    doc.text("Menyetujui,", x1, signY, { align: "center" });
    doc.text("Pengguna Anggaran", x1, signY + 10 * scale, { align: "center" });

    doc.text("Pejabat Pelaksana Teknis Kegiatan,", x2, signY + 10 * scale, { align: "center" });

    doc.text("Bendahara Pengeluaran,", x3, signY + 10 * scale, { align: "center" });

    const signNameY = signY + (46 * scale);
    doc.setFont("helvetica", "bold");
    
    // PA
    doc.text(paName, x1, signNameY, { align: "center" });
    const paLineW = Math.min(doc.getTextWidth(paName) / 2 + 5, 80);
    doc.setLineWidth(0.8);
    doc.line(x1 - paLineW, signNameY + 2, x1 + paLineW, signNameY + 2);

    // PPTK
    const defaultPPTK = getPPTK(surat.tglKembali || surat.tglBerangkat || surat.tglSurat);
    const pptkName = surat.pptk?.nama || defaultPPTK.nama;
    const pptkNip = surat.pptk?.nip ? formatNIP(surat.pptk.nip) : formatNIP(defaultPPTK.nip);

    doc.text(pptkName, x2, signNameY, { align: "center" });
    const pptkLineWidth = Math.min(doc.getTextWidth(pptkName) / 2 + 5, 85);
    doc.line(x2 - pptkLineWidth, signNameY + 2, x2 + pptkLineWidth, signNameY + 2);

    // Bendahara
    const bendaharaRekapName = surat.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom.";
    const bendaharaRekapNip = surat.bendahara?.nip ? formatNIP(surat.bendahara.nip) : "19840421 201903 1 005";

    doc.text(bendaharaRekapName, x3, signNameY, { align: "center" });
    const benLineWidth = Math.min(doc.getTextWidth(bendaharaRekapName) / 2 + 5, 85);
    doc.line(x3 - benLineWidth, signNameY + 2, x3 + benLineWidth, signNameY + 2);

    // NIP baris bawah
    doc.setFont("helvetica", "normal");
    doc.text(`NIP. ${paNip}`, x1, signNameY + 10 * scale, { align: "center" });
    doc.text(`NIP. ${pptkNip}`, x2, signNameY + 10 * scale, { align: "center" });
    doc.text(`NIP. ${bendaharaRekapNip}`, x3, signNameY + 10 * scale, { align: "center" });
  }

  const cleanKetuaName = (pegawaiArr[0]?.nama || "Pegawai").replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `Rincian_Kwitansi_dan_Rekap_SPPD_${cleanKetuaName}.pdf`;

  if (options?.save !== false) {
    doc.save(filename);
  }

  const blob = doc.output("blob");
  return { doc, blob, filename };
};
