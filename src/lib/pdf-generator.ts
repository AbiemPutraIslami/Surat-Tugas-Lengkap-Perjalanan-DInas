import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatTanggal, calculateDuration, isValidNip, formatNIP, getPenggunaAnggaran } from "./utils";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { terbilang } from "./terbilang";

const formatRp = (num: number) => {
  return typeof num === "number" ? num.toLocaleString("id-ID") : "0";
};

export const generateSuratTugasPDF = (
  surat: SuratData,
  pegawaiArr: Employee[],
  logoUrl?: string,
  options?: { save?: boolean }
): { doc: jsPDF; blob: Blob; filename: string } => {
  if (!pegawaiArr || pegawaiArr.length === 0) {
    throw new Error("Daftar pegawai kosong. Silakan pilih minimal satu pegawai (Ketua).");
  }

  const doc = new jsPDF("p", "pt", "a4");
  const pageWidth = doc.internal.pageSize.getWidth();
  const ketua = pegawaiArr[0];
  const pengikut = pegawaiArr.slice(1);

  // --- KOP SURAT RESMI PEMERINTAH KABUPATEN JEMBER ---
  if (logoUrl) {
    try {
      const imgProps = doc.getImageProperties(logoUrl);
      const maxWidth = 45;
      const maxHeight = 55;
      const ratio = Math.min(maxWidth / imgProps.width, maxHeight / imgProps.height);
      const w = imgProps.width * ratio;
      const h = imgProps.height * ratio;
      const xOffset = 50 + (maxWidth - w) / 2;
      const yOffset = 30 + (maxHeight - h) / 2;
      doc.addImage(logoUrl, "PNG", xOffset, yOffset, w, h);
    } catch (e) {
      console.error("Gagal memuat logo Jember:", e);
    }
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text("PEMERINTAH KABUPATEN JEMBER", pageWidth / 2 + 10, 40, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("DINAS KOMUNIKASI DAN INFORMATIKA", pageWidth / 2 + 10, 52, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text("Jalan Nusantara Nomor 2, Kaliwates, Jember, Jawa Timur 68131", pageWidth / 2 + 10, 64, { align: "center" });
  doc.text("Telepon (0331) 5102507, Pos-el: diskominfo@jemberkab.go.id, Laman: diskominfo.jemberkab.go.id", pageWidth / 2 + 10, 74, { align: "center" });
  
  // Garis Kop Ganda
  doc.setLineWidth(1.5);
  doc.line(50, 85, pageWidth - 50, 85);
  doc.setLineWidth(0.5);
  doc.line(50, 88, pageWidth - 50, 88);

  // --- JUDUL DOKUMEN ---
  let currentY = 112;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("SURAT TUGAS", pageWidth / 2, currentY, { align: "center" });
  const titleW = doc.getTextWidth("SURAT TUGAS");
  doc.setLineWidth(1);
  doc.line(pageWidth / 2 - titleW / 2, currentY + 2, pageWidth / 2 + titleW / 2, currentY + 2);

  currentY += 15;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  const noSuratFormatted = surat.noSurat 
    ? (surat.noSurat.includes("/") ? surat.noSurat : `800.1.11.1/${surat.noSurat}/35.09.323/2026`)
    : "800.1.11.1/......../35.09.323/2026";
  doc.text(`Nomor: ${noSuratFormatted}`, pageWidth / 2, currentY, { align: "center" });

  currentY += 22;

  // --- DASAR HUKUM / SURAT RUJUKAN (JIKA ADA) ---
  if (surat.asalSurat || surat.noSuratAsal) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("Dasar :", 50, currentY);
    doc.setFont("helvetica", "normal");
    
    let dasarText = "";
    if (surat.asalSurat && surat.noSuratAsal) {
      dasarText = `Surat dari ${surat.asalSurat} Nomor: ${surat.noSuratAsal}`;
    } else if (surat.asalSurat) {
      dasarText = `Surat dari ${surat.asalSurat}`;
    } else {
      dasarText = `Surat Nomor: ${surat.noSuratAsal}`;
    }

    const dasarLines = doc.splitTextToSize(dasarText, pageWidth - 160);
    doc.text(dasarLines, 105, currentY);
    currentY += Math.max(16, dasarLines.length * 13 + 6);
  }

  // --- PERINTAH / MEMBERI TUGAS ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text("MEMERINTAHKAN :", pageWidth / 2, currentY, { align: "center" });
  currentY += 18;

  // --- KEPADA ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Kepada :", 50, currentY);

  if (pegawaiArr.length === 1) {
    currentY += 15;
    const itemX = 70;
    const valX = 175;
    
    doc.setFont("helvetica", "normal");
    doc.text("1. Nama", itemX, currentY);
    doc.text(`:  ${ketua.nama}`, valX, currentY);
    
    currentY += 14;
    doc.text("   Pangkat / Golongan", itemX, currentY);
    const pangkatGol = [ketua.pangkat, ketua.golongan].filter(Boolean).join(" / ") || "-";
    doc.text(`:  ${pangkatGol}`, valX, currentY);

    currentY += 14;
    doc.text("   NIP", itemX, currentY);
    doc.text(`:  ${isValidNip(ketua.nip) ? formatNIP(ketua.nip) : (ketua.nip || "-")}`, valX, currentY);

    currentY += 14;
    doc.text("   Jabatan", itemX, currentY);
    doc.text(`:  ${ketua.jabatan || "-"}`, valX, currentY);

    currentY += 20;
  } else {
    currentY += 6;
    const tableBody = pegawaiArr.map((emp, idx) => [
      idx + 1,
      `${emp.nama}\n${isValidNip(emp.nip) ? `NIP. ${formatNIP(emp.nip)}` : ""}`,
      [emp.pangkat, emp.golongan].filter(Boolean).join(" / ") || "-",
      emp.jabatan || "-",
      idx === 0 ? "Ketua Tim" : "Anggota"
    ]);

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
        fontSize: 8.5
      },
      bodyStyles: { 
        textColor: 0, 
        lineWidth: 0.5, 
        lineColor: [150, 150, 150], 
        fontSize: 8.5 
      },
      columnStyles: {
        0: { halign: "center", cellWidth: 25 },
        1: { cellWidth: 155 },
        2: { cellWidth: 100 },
        3: { cellWidth: 130 },
        4: { halign: "center", cellWidth: 75 }
      },
      margin: { left: 50, right: 50 }
    });

    currentY = (doc as any).lastAutoTable.finalY + 16;
  }

  // --- UNTUK ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Untuk :", 50, currentY);
  currentY += 14;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);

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
      text: "Biaya yang timbul sebagai akibat diterbitkannya Surat Tugas ini dibebankan pada Dokumen Pelaksanaan Anggaran (DPA) Dinas Komunikasi dan Informatika Kabupaten Jember Tahun Anggaran 2026."
    },
    {
      label: "5.",
      text: "Setelah melaksanakan tugas, segera melaporkan hasil pelaksanaan kegiatan kepada pejabat pemberi tugas."
    }
  ];

  untukList.forEach(item => {
    doc.text(item.label, 65, currentY);
    const lines = doc.splitTextToSize(item.text, pageWidth - 140);
    doc.text(lines, 80, currentY);
    currentY += lines.length * 12 + 4;
  });

  // --- TANDA TANGAN PEJABAT ---
  currentY = Math.max(currentY + 15, doc.internal.pageSize.getHeight() - 175);
  const sigX = pageWidth - 220;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text("Ditetapkan di : Jember", sigX, currentY);
  currentY += 13;
  doc.text(`Pada tanggal  : ${formatTanggal(surat.tglSurat) || formatTanggal(new Date().toISOString())}`, sigX, currentY);
  currentY += 16;
  doc.text(`${surat.pejabatPenandatangan?.jabatan || "Kepala Dinas Komunikasi dan Informatika"},`, sigX, currentY);

  currentY += 52;
  doc.setFont("helvetica", "bold");
  const namaPejabat = surat.pejabatPenandatangan?.nama || "........................";
  doc.text(namaPejabat, sigX, currentY);
  const nameWidth = doc.getTextWidth(namaPejabat);
  doc.setLineWidth(0.8);
  doc.line(sigX, currentY + 2, sigX + nameWidth, currentY + 2);

  currentY += 14;
  doc.setFont("helvetica", "normal");
  const nipPejabat = surat.pejabatPenandatangan?.nip || "";
  doc.text(isValidNip(nipPejabat) ? `NIP. ${formatNIP(nipPejabat)}` : (nipPejabat ? `NIP. ${nipPejabat}` : ""), sigX, currentY);

  const cleanKetuaName = (ketua.nama || "Pegawai").replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `Surat_Tugas_${cleanKetuaName}.pdf`;

  if (options?.save !== false) {
    doc.save(filename);
  }

  const blob = doc.output("blob");
  return { doc, blob, filename };
};

export const generateBiayaPDF = (surat: SuratData, pegawaiArr: Employee[], biayaMap: BiayaPegawaiMap, logoUrl: string) => {
  if (!pegawaiArr || pegawaiArr.length === 0) {
    throw new Error("Daftar pegawai kosong.");
  }

  const doc = new jsPDF("p", "pt", "a4");

  let rekapGrandTotal = 0;

  const tujuanLower = (surat.tempatTujuan || "").toLowerCase();
  const isJember = tujuanLower.includes("jember");
  const kodeRekening = isJember ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";

  // --- SET KURUN WAKTU PENGGUNA ANGGARAN ---
  const defaultPA = getPenggunaAnggaran(surat.tglBerangkat || surat.tglSurat);
  const paName = defaultPA.nama;
  const paNip = defaultPA.nip;
  const paPangkat = defaultPA.pangkat;

  for (let i = 0; i < pegawaiArr.length; i++) {
    const emp = pegawaiArr[i];
    const biayaList = biayaMap[emp.id] || [];
    let empTotal = 0;

    // --- PAGE: RINCIAN BIAYA ---
    if (i > 0) doc.addPage("a4", "p");

    if (logoUrl) {
      try {
        const imgProps = doc.getImageProperties(logoUrl);
        const maxWidth = 45;
        const maxHeight = 55;
        const ratio = Math.min(maxWidth / imgProps.width, maxHeight / imgProps.height);
        const w = imgProps.width * ratio;
        const h = imgProps.height * ratio;
        const xOffset = 50 + (maxWidth - w) / 2;
        const yOffset = 30 + (maxHeight - h) / 2;
        doc.addImage(logoUrl, "PNG", xOffset, yOffset, w, h);
      } catch (e) {
        console.error(e);
      }
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.text("PEMERINTAH KABUPATEN JEMBER", doc.internal.pageSize.getWidth() / 2 + 10, 40, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("DINAS KOMUNIKASI DAN INFORMATIKA", doc.internal.pageSize.getWidth() / 2 + 10, 52, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Jalan Nusantara Nomor 2, Kaliwates, Jember, Jawa Timur", doc.internal.pageSize.getWidth() / 2 + 10, 64, { align: "center" });
    doc.text("Telepon (0331) 5102507, Laman diskominfo.jemberkab.go.id", doc.internal.pageSize.getWidth() / 2 + 10, 74, { align: "center" });
    
    doc.setLineWidth(1.5);
    doc.line(50, 85, doc.internal.pageSize.getWidth() - 50, 85);
    doc.setLineWidth(0.5);
    doc.line(50, 88, doc.internal.pageSize.getWidth() - 50, 88);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("RINCIAN BIAYA PERJALANAN DINAS", doc.internal.pageSize.getWidth() / 2, 115, { align: "center" });
    const textWidth = doc.getTextWidth("RINCIAN BIAYA PERJALANAN DINAS");
    doc.setLineWidth(1);
    doc.line(doc.internal.pageSize.getWidth() / 2 - textWidth / 2, 117, doc.internal.pageSize.getWidth() / 2 + textWidth / 2, 117);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Lampiran SPPD Nomor`, 70, 140);
    doc.text(`: 000.1.2.3/${surat.noSurat || "......"}/35.09.323/2026`, 280, 140);
    doc.text("Lembar Ke", 70, 153);
    doc.text(`: ---`, 280, 153);

    const rincianBody = biayaList.map((item, idx) => {
      empTotal += item.jumlah;
      return [
        idx + 1,
        [item.keterangan, item.detail].filter(Boolean).join(" "),
        formatRp(item.jumlah),
        "" // Keterangan
      ];
    });

    rekapGrandTotal += empTotal;

    autoTable(doc, {
      startY: 170,
      head: [[
        { content: "NO", styles: { halign: "center", valign: "middle" } }, 
        { content: "PERINCIAN BIAYA", styles: { halign: "center", valign: "middle" } }, 
        { content: "JUMLAH\n(Rp)", styles: { halign: "center", valign: "middle" } }, 
        { content: "KETERANGAN", styles: { halign: "center", valign: "middle" } }
      ]],
      body: [
        ...rincianBody,
        [{ content: "Jumlah", colSpan: 2, styles: { halign: "center", fontStyle: "bold" } }, { content: formatRp(empTotal), styles: { fontStyle: "bold", halign: "right" } }, ""]
      ],
      theme: "plain",
      headStyles: { fillColor: [255, 255, 255], textColor: 0, halign: "center", fontStyle: "bold", lineWidth: 1, lineColor: [0, 0, 0] },
      bodyStyles: { textColor: 0, lineWidth: 1, lineColor: [0, 0, 0] },
      columnStyles: {
        0: { halign: "center", cellWidth: 30 },
        1: { cellWidth: 230 },
        2: { halign: "right", cellWidth: 110 },
        3: { cellWidth: 120 }
      },
      margin: { left: 50, right: 50 }
    });

    let currentY = (doc as any).lastAutoTable.finalY + 20;
    const pageWidth = doc.internal.pageSize.getWidth();
    
    doc.setFont("helvetica", "italic");
    const rincianTerbilangLines = doc.splitTextToSize(`Terbilang : ${terbilang(empTotal)} Rupiah`, pageWidth - 100);
    doc.text(rincianTerbilangLines, 50, currentY);
    
    currentY += 15 + (rincianTerbilangLines.length * 15);
    doc.setFont("helvetica", "normal");
    doc.text("Telah dibayar sejumlah", 190, currentY, { align: "center" });
    doc.text(`Jember, ${formatTanggal(surat.tglKembali)}`, pageWidth - 160, currentY, { align: "center" });
    
    currentY += 12;
    doc.text(`Rp${formatRp(empTotal)}`, 190, currentY, { align: "center" });
    doc.text("Telah menerima jumlah uang sebesar", pageWidth - 160, currentY, { align: "center" });

    currentY += 12;
    doc.text("Bendahara Pengeluaran", 190, currentY, { align: "center" });
    doc.text(`Rp${formatRp(empTotal)}`, pageWidth - 160, currentY, { align: "center" });

    currentY += 12;
    doc.text("Yang menerima,", pageWidth - 160, currentY, { align: "center" });

    currentY += 60;
    
    // Names underlined
    const bendaharaName = "Prasetyo Aji Siswoyo, S.Kom";
    doc.text(bendaharaName, 190, currentY, { align: "center" });
    const bNameW = doc.getTextWidth(bendaharaName);
    doc.line(190 - bNameW / 2, currentY + 2, 190 + bNameW / 2, currentY + 2);
    
    const empName = emp.nama;
    doc.text(empName, pageWidth - 160, currentY, { align: "center" });
    const eNameW = doc.getTextWidth(empName);
    doc.line(pageWidth - 160 - eNameW / 2, currentY + 2, pageWidth - 160 + eNameW / 2, currentY + 2);

    currentY += 12;
    doc.text("NIP. 19840421 201903 1 005", 190, currentY, { align: "center" });
    doc.text(isValidNip(emp.nip) ? `NIP. ${formatNIP(emp.nip)}` : "", pageWidth - 160, currentY, { align: "center" });


    // --- PAGE: KWITANSI ---
    doc.addPage("a4", "p");
    const kwitansiPageWidth = doc.internal.pageSize.getWidth();

    doc.setFontSize(9);
    doc.text("No. Rekening", kwitansiPageWidth - 180, 40);
    doc.text(`: ${kodeRekening}`, kwitansiPageWidth - 110, 40);
    doc.text("Tahun Anggaran", kwitansiPageWidth - 180, 50);
    doc.text(": 2026", kwitansiPageWidth - 110, 50);
    doc.text("Nomor Bukti", kwitansiPageWidth - 180, 60);
    doc.text(":", kwitansiPageWidth - 110, 60);

    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text("KWITANSI / BUKTI PEMBAYARAN", kwitansiPageWidth / 2, 100, { align: "center" });

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text("Telah terima dari", 40, 140);
    doc.text(": Pengguna Anggaran Dinas Kominfo", 130, 140);

    doc.text("Uang sebanyak.", 40, 170);
    
    // Draw box for Terbilang
    doc.setLineWidth(1);
    const boxWidth = kwitansiPageWidth - 170;
    const terbilangText = `${terbilang(empTotal)} Rupiah`;
    doc.setFont("helvetica", "bolditalic");
    const terbilangLines = doc.splitTextToSize(terbilangText, boxWidth - 10);
    const boxHeight = Math.max(25, 10 + 12 * terbilangLines.length);
    
    doc.rect(130, 155, boxWidth, boxHeight);
    
    const textBaseY = 155 + (boxHeight / 2) - ((terbilangLines.length - 1) * 6);
    for (let i = 0; i < terbilangLines.length; i++) {
        doc.text(terbilangLines[i], 130 + boxWidth / 2, textBaseY + 4 + (i * 12), { align: "center" });
    }

    const rpRectY = 155 + boxHeight + 5;

    doc.setFont("helvetica", "italic");
    doc.text("Terbilang :", 40, rpRectY + 15);
    
    doc.setFillColor(217, 217, 217);
    doc.rect(130, rpRectY, boxWidth, 20, "F");
    doc.rect(130, rpRectY, boxWidth, 20, "S");
    doc.setFont("helvetica", "bold");
    doc.text(`Rp. ${formatRp(empTotal)}`, 140, rpRectY + 14);

    const bayarY = rpRectY + 45;

    doc.setFont("helvetica", "normal");
    doc.text("Guna membayar", 40, bayarY);
    
    const maksudLines = doc.splitTextToSize(`: ${surat.maksudPerjalanan || "-"}`, boxWidth);
    doc.text(maksudLines, 130, bayarY);

    // Signatures Header
    const sigY = Math.max(300, bayarY + 20 + maksudLines.length * 12);
    const x1 = 92;
    const x2 = 229;
    const x3 = 366;
    const x4 = 503;

    doc.setFontSize(8);
    doc.text("Mengetahui / Menyetujui :", x1, sigY, { align: "center" });
    doc.text("Pengguna Anggaran", x1, sigY + 12, { align: "center" });

    doc.text("Setuju dibayar,", x2, sigY, { align: "center" });
    doc.text("Pejabat Pelaksana", x2, sigY + 12, { align: "center" });
    doc.text("Teknis Kegiatan", x2, sigY + 24, { align: "center" });

    doc.text("Lunas dibayar", x3, sigY, { align: "center" });
    doc.text("Tanggal :", x3, sigY + 12, { align: "center" });
    doc.text("Bendahara Pengeluaran", x3, sigY + 24, { align: "center" });

    doc.text(`Jember, ${formatTanggal(surat.tglKembali) || "................"}`, x4, sigY, { align: "center" });
    doc.text("Yang Menerima", x4, sigY + 24, { align: "center" });

    // Signatures
    const sigNameY = sigY + 70;
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold");
    
    // Helper to draw centered text with dynamic underline
    const drawCenteredName = (name: string, xPos: number) => {
      const maxWidth = 125; // Maximum width for the name
      let fontSize = 7.5;
      doc.setFontSize(fontSize);
      let w = doc.getTextWidth(name);
      
      // Scale down font size if name is too wide
      if (w > maxWidth) {
        fontSize = (maxWidth / w) * fontSize;
        doc.setFontSize(fontSize);
        w = doc.getTextWidth(name);
      }

      doc.text(name, xPos, sigNameY, { align: "center" });
      const lineYOffset = sigNameY + 2;
      doc.line(xPos - w/2, lineYOffset, xPos + w/2, lineYOffset);
      
      // Restore default font size
      doc.setFontSize(7.5);
      return 1;
    };

    const lines1 = drawCenteredName(paName, x1);
    const lines2 = drawCenteredName("Nurul Aini Dwi Kusuma Wati, S.E., M.M.", x2);
    const lines3 = drawCenteredName("Prasetyo Aji Siswoyo, S.Kom.", x3);
    const lines4 = drawCenteredName(emp.nama, x4);

    const maxLines = Math.max(lines1, lines2, lines3, lines4);

    doc.setFont("helvetica", "normal");
    const sigTitlesY = sigNameY + maxLines * 10;
    
    const maxTXY = sigTitlesY + 12;
    
    doc.text(paPangkat, x1, sigTitlesY, { align: "center" });
    doc.text(`NIP. ${paNip}`, x1, maxTXY, { align: "center" });

    doc.text("Pembina", x2, sigTitlesY, { align: "center" });
    doc.text("NIP. 19780518 200212 2 004", x2, maxTXY, { align: "center" });

    doc.text("Penata Muda Tk. I", x3, sigTitlesY, { align: "center" });
    doc.text("NIP. 19840421 201903 1 005", x3, maxTXY, { align: "center" });

    doc.text(emp.pangkat || "-", x4, sigTitlesY, { align: "center" });
    doc.text(isValidNip(emp.nip) ? `NIP. ${formatNIP(emp.nip)}` : "", x4, maxTXY, { align: "center" });

    // Draw Outer Box for Kwitansi
    doc.setLineWidth(1);
    doc.rect(20, 20, kwitansiPageWidth - 40, maxTXY + 15);
  }

  // --- PAGE: REKAPITULASI ---
  doc.addPage("a4", "l"); // Landscape for Rekapitulasi

  const pageWidthL = doc.internal.pageSize.getWidth();

  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text("Rekapitulasi Pembayaran Penggantian Biaya Perjalanan Dinas", pageWidthL / 2, 40, { align: "center" });
  doc.text("Anggaran Satuan Kerja Dinas Komunikasi dan Informatika", pageWidthL / 2, 55, { align: "center" });
  doc.text("Kabupaten Jember Tahun 2026", pageWidthL / 2, 70, { align: "center" });
  doc.setLineWidth(1);
  doc.line(40, 75, pageWidthL - 40, 75);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  const rekapStartY = 90;
  doc.text("DPA/DPPA NO/ TANGGAL", 40, rekapStartY);
  doc.text(": DPA/A.1/2.16.2.20.2.21.01.0000/001/2026", 200, rekapStartY);
  
  doc.text("PROGRAM", 40, rekapStartY + 15);
  doc.text(": Penunjang Urusan Pemerintah Daerah Kabupaten/ Kota", 200, rekapStartY + 15);

  doc.text("KEGIATAN", 40, rekapStartY + 30);
  doc.text(": Penyediaan Jasa Penunjang Urusan Pemerintah Daerah", 200, rekapStartY + 30);

  doc.text("SUB KEGIATAN", 40, rekapStartY + 45);
  doc.text(": Penyediaan Jasa Pelayanan Umum Kantor", 200, rekapStartY + 45);

  doc.text("KODE REKENING", 40, rekapStartY + 60);
  doc.text(`: ${kodeRekening}`, 200, rekapStartY + 60);

  const getBulanString = (dateStr: string) => {
    if(!dateStr) return "";
    const date = new Date(dateStr);
    const months = ["JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI", "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"];
    return `${months[date.getMonth()]} ${date.getFullYear()}`;
  }

  const formatDateRange = (start: string, end: string) => {
    if (!start) return "-";
    const dStart = new Date(start);
    const dEnd = end ? new Date(end) : dStart;
    const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];
    
    if (dStart.getDate() === dEnd.getDate() && dStart.getMonth() === dEnd.getMonth() && dStart.getFullYear() === dEnd.getFullYear()) {
      return `${dStart.getDate()} ${months[dStart.getMonth()]} ${dStart.getFullYear()}`;
    }
    
    if (dStart.getMonth() === dEnd.getMonth() && dStart.getFullYear() === dEnd.getFullYear()) {
       return `${dStart.getDate()} - ${dEnd.getDate()} ${months[dStart.getMonth()]} ${dStart.getFullYear()}`;
    } 
    return `${dStart.getDate()} ${months[dStart.getMonth()]} - ${dEnd.getDate()} ${months[dEnd.getMonth()]} ${dStart.getFullYear()}`;
  }

  doc.text("BAGIAN BULAN", 40, rekapStartY + 75);
  doc.text(`: ${getBulanString(surat.tglKembali)}`, 200, rekapStartY + 75);


  const rekapBodyData = pegawaiArr.map((emp, index) => {
    const sumBiaya = (biayaMap[emp.id] || []).reduce((acc, curr) => acc + (curr.jumlah || 0), 0);
    return [
      index + 1,
      emp.nama,
      emp.golongan || (emp.pangkat ? emp.pangkat.split('/')[0].trim() : ""),
      surat.tempatTujuan || "Jakarta",
      formatDateRange(surat.tglBerangkat, surat.tglKembali),
      `800.1.11.1/${surat.noSurat || "100.14"}/35.09.323/2026`,
      surat.maksudPerjalanan || "",
      formatRp(sumBiaya),
      "Kendaraan Darat" // Default Alat Angkutan
    ];
  });

  autoTable(doc, {
    startY: rekapStartY + 100,
    head: [["NO", "NAMA PENERIMA", "GOL", "TUJUAN", "TANGGAL PELAKSANAAN", "NO ST/SPPD", "KEPERLUAN", "BIAYA (Rp.)", "ALAT ANGKUTAN YANG DIGUNAKAN"]],
    body: [
      ...rekapBodyData,
      [{ content: "TOTAL", colSpan: 7, styles: { halign: "right", fontStyle: "bold" } }, { content: formatRp(rekapGrandTotal), styles: { fontStyle: "bold", halign: "right" } }, ""]
    ],
    theme: "grid",
    headStyles: { fillColor: [240, 240, 240], textColor: 0, halign: "center", fontStyle: "bold" },
    columnStyles: {
      0: { halign: "center", cellWidth: 25, valign: "middle" },
      1: { cellWidth: 155, valign: "middle" },
      2: { halign: "center", cellWidth: 35, valign: "middle" },
      3: { halign: "center", cellWidth: 60, valign: "middle" },
      4: { halign: "center", cellWidth: 70, valign: "middle" },
      5: { halign: "center", cellWidth: 145, valign: "middle" },
      6: { cellWidth: 110, valign: "middle" },
      7: { halign: "right", cellWidth: 80, valign: "middle" },
      8: { halign: "center", cellWidth: 80, valign: "middle" }
    },
    styles: { fontSize: 8, valign: "middle" }
  });

  let rekapFinalY = (doc as any).lastAutoTable.finalY + 20;

  doc.setFontSize(10);
  doc.setFont("helvetica", "bolditalic");
  const rekapTerbilangLines = doc.splitTextToSize(`Terbilang : ${terbilang(rekapGrandTotal)} Rupiah`, pageWidthL - 80);
  doc.text(rekapTerbilangLines, 40, rekapFinalY);

  rekapFinalY += 20 + (rekapTerbilangLines.length * 15);

  doc.setFont("helvetica", "normal");
  doc.text("Menyetujui,", 150, rekapFinalY, { align: "center" });
  doc.text("Pengguna Anggaran", 150, rekapFinalY + 15, { align: "center" });

  doc.text("Pejabat Pelaksana Teknis Kegiatan,", pageWidthL / 2, rekapFinalY + 15, { align: "center" });

  doc.text("Bendahara Pengeluaran,", pageWidthL - 150, rekapFinalY + 15, { align: "center" });

  rekapFinalY += 80;
  doc.setFont("helvetica", "bold");
  
  doc.text(paName, 150, rekapFinalY, { align: "center" });
  doc.line(60, rekapFinalY + 2, 240, rekapFinalY + 2);

  doc.text("Nurul Aini Dwi Kusuma Wati, S.E., M.M.", pageWidthL / 2, rekapFinalY, { align: "center" });
  doc.line((pageWidthL / 2) - 100, rekapFinalY + 2, (pageWidthL / 2) + 100, rekapFinalY + 2);

  doc.text("Prasetyo Aji Siswoyo, S.Kom.", pageWidthL - 150, rekapFinalY, { align: "center" });
  doc.line(pageWidthL - 240, rekapFinalY + 2, pageWidthL - 60, rekapFinalY + 2);

  rekapFinalY += 15;
  doc.setFont("helvetica", "normal");
  doc.text(`NIP. ${paNip}`, 150, rekapFinalY, { align: "center" });
  doc.text("NIP. 19780518 200212 2 004", pageWidthL / 2, rekapFinalY, { align: "center" });
  doc.text("NIP. 19840421 201903 1 005", pageWidthL - 150, rekapFinalY, { align: "center" });

  doc.save("Rincian_Kwitansi_dan_Rekap_SPPD.pdf");
};
