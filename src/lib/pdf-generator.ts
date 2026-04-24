import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatTanggal, calculateDuration } from "./utils";
import { Employee, SuratData, BiayaPegawaiMap } from "@/types";
import { terbilang } from "./terbilang";

const formatRp = (num: number) => {
  return typeof num === "number" ? num.toLocaleString("id-ID") : "0";
};

export const generateSuratTugasPDF = (surat: SuratData, pegawaiArr: Employee[]) => {
  if (!pegawaiArr || pegawaiArr.length === 0) {
    throw new Error("Daftar pegawai kosong. Silakan pilih minimal satu pegawai (Ketua).");
  }

  const doc = new jsPDF("p", "pt", "a4");
  const ketua = pegawaiArr[0];
  const pengikut = pegawaiArr.slice(1);

  // Simple Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("SURAT TUGAS", doc.internal.pageSize.getWidth() / 2, 60, { align: "center" });
  
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`Nomor: ${surat.noSurat || "........"}`, doc.internal.pageSize.getWidth() / 2, 75, { align: "center" });

  doc.text("MEMBERI TUGAS:", 50, 110);
  
  doc.text("Kepada:", 50, 130);
  doc.text(`Nama: ${ketua.nama}`, 100, 130);
  doc.text(`NIP: ${ketua.nip}`, 100, 145);
  doc.text(`Pangkat/Gol: ${ketua.pangkat}${ketua.golongan ? ` (${ketua.golongan})` : ""}`, 100, 160);
  doc.text(`Jabatan: ${ketua.jabatan}`, 100, 175);

  let startY = 200;
  if (pengikut.length > 0) {
    doc.text("Pengikut:", 50, startY);
    pengikut.forEach((p, index) => {
      startY += 15;
      doc.text(`${index + 1}. ${p.nama}`, 100, startY);
    });
    startY += 20;
  }

  doc.text("Untuk:", 50, startY);
  doc.text(`Maksud: ${surat.maksudPerjalanan}`, 100, startY, { maxWidth: doc.internal.pageSize.getWidth() - 150 });
  
  // Calculate height needed for maksud
  const maksudLines = doc.splitTextToSize(`Maksud: ${surat.maksudPerjalanan}`, doc.internal.pageSize.getWidth() - 150);
  startY += (maksudLines.length * 15);

  if (surat.asalSurat) {
    doc.text(`Asal Surat: ${surat.asalSurat}`, 100, startY);
    startY += 15;
  }
  if (surat.noSuratAsal) {
    doc.text(`Nomor Surat Asal: ${surat.noSuratAsal}`, 100, startY);
    startY += 15;
  }
  if (surat.tempat) {
    doc.text(`Tempat: ${surat.tempat}`, 100, startY);
    startY += 15;
  }

  doc.text(`Tujuan: ${surat.tempatTujuan}`, 100, startY);
  startY += 15;
  doc.text(`Waktu: ${formatTanggal(surat.tglBerangkat)} s/d ${formatTanggal(surat.tglKembali)}`, 100, startY);

  startY += 50;
  doc.text(`Ditetapkan di: Jember`, doc.internal.pageSize.getWidth() - 200, startY);
  doc.text(`Pada tanggal: ${formatTanggal(surat.tglSurat)}`, doc.internal.pageSize.getWidth() - 200, startY + 15);
  doc.text(`${surat.pejabatPenandatangan?.jabatan || "Pejabat"},`, doc.internal.pageSize.getWidth() - 200, startY + 30);
  
  doc.setFont("helvetica", "bold");
  doc.text(`${surat.pejabatPenandatangan?.nama || "........"}`, doc.internal.pageSize.getWidth() - 200, startY + 80);
  doc.setFont("helvetica", "normal");
  doc.text(`NIP. ${surat.pejabatPenandatangan?.nip || "........"}`, doc.internal.pageSize.getWidth() - 200, startY + 95);

  doc.save(`Surat_Tugas_${ketua.nama.replace(/\s+/g, '_')}.pdf`);
};

export const generateBiayaPDF = (surat: SuratData, pegawaiArr: Employee[], biayaMap: BiayaPegawaiMap) => {
  if (!pegawaiArr || pegawaiArr.length === 0) {
    throw new Error("Daftar pegawai kosong.");
  }

  const doc = new jsPDF("p", "pt", "a4");

  let rekapGrandTotal = 0;

  const tujuanLower = (surat.tempatTujuan || "").toLowerCase();
  const isJember = tujuanLower.includes("jember");
  const kodeRekening = isJember ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";

  for (let i = 0; i < pegawaiArr.length; i++) {
    const emp = pegawaiArr[i];
    const biayaList = biayaMap[emp.id] || [];
    let empTotal = 0;

    // --- PAGE: RINCIAN BIAYA ---
    if (i > 0) doc.addPage("a4", "p");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("RINCIAN BIAYA PERJALANAN DINAS", doc.internal.pageSize.getWidth() / 2, 40, { align: "center" });

    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text(`Lampiran SPPD Nomor : 000.1.2.3/${surat.noSurat || "......"}/35.09.323/2026`, 40, 70);
    doc.text("Lembar Ke                  : ---", 40, 85);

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
      startY: 100,
      head: [["NO", "PERINCIAN BIAYA", "JUMLAH (Rp)", "KETERANGAN"]],
      body: [
        ...rincianBody,
        [{ content: "Jumlah", colSpan: 2, styles: { halign: "center", fontStyle: "bold" } }, { content: formatRp(empTotal), styles: { fontStyle: "bold", halign: "right" } }, ""]
      ],
      theme: "grid",
      headStyles: { fillColor: [240, 240, 240], textColor: 0, halign: "center", fontStyle: "bold" },
      columnStyles: {
        0: { halign: "center", cellWidth: 40 },
        1: { cellWidth: 200 },
        2: { halign: "right", cellWidth: 100 },
        3: { cellWidth: 100 }
      }
    });

    let currentY = (doc as any).lastAutoTable.finalY + 30;
    
    doc.setFont("helvetica", "italic");
    doc.text(`Terbilang : ${terbilang(empTotal)} Rupiah`, 40, currentY);
    
    currentY += 40;
    doc.setFont("helvetica", "normal");
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.text("Telah dibayar sejumlah", 150, currentY, { align: "center" });
    doc.text(`Jember, ${formatTanggal(surat.tglSurat)}`, pageWidth - 150, currentY, { align: "center" });
    
    currentY += 15;
    doc.text(`Rp${formatRp(empTotal)}`, 150, currentY, { align: "center" });
    doc.text("Telah menerima jumlah uang sebesar", pageWidth - 150, currentY, { align: "center" });

    currentY += 15;
    doc.text("Bendahara Pengeluaran", 150, currentY, { align: "center" });
    doc.text(`Rp${formatRp(empTotal)}`, pageWidth - 150, currentY, { align: "center" });

    currentY += 15;
    doc.text("Yang menerima,", pageWidth - 150, currentY, { align: "center" });

    currentY += 70;
    // Handle specific underline spacing issues with jsPDF
    doc.setFont("helvetica", "bold");
    doc.text("Prasetyo Aji Siswoyo, S.Kom", 150, currentY, { align: "center" });
    doc.line(70, currentY + 2, 230, currentY + 2); // Manual underline
    doc.text(emp.nama, pageWidth - 150, currentY, { align: "center" });
    doc.line(pageWidth - 230, currentY + 2, pageWidth - 70, currentY + 2);

    currentY += 15;
    doc.setFont("helvetica", "normal");
    doc.text("NIP. 19840421 201903 1 005", 150, currentY, { align: "center" });
    doc.text(`NIP. ${emp.nip}`, pageWidth - 150, currentY, { align: "center" });


    // --- PAGE: KWITANSI ---
    doc.addPage("a4", "p");

    doc.setFontSize(10);
    doc.text("No. Rekening", 400, 40);
    doc.text(`: ${kodeRekening}`, 480, 40);
    doc.text("Tahun Anggaran", 400, 55);
    doc.text(": 2026", 480, 55);
    doc.text("Nomor Bukti", 400, 70);
    doc.text(":", 480, 70);

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("KWITANSI / BUKTI PEMBAYARAN", pageWidth / 2, 110, { align: "center" });

    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.text("Telah terima dari", 70, 150);
    doc.text(": Pengguna Anggaran Dinas Kominfo", 180, 150);

    doc.text("Uang sebanyak.", 70, 180);
    
    // Draw box for Terbilang
    doc.setLineWidth(1);
    doc.rect(180, 165, 340, 30);
    doc.setFont("helvetica", "bolditalic");
    doc.text(`${terbilang(empTotal)} Rupiah`, 350, 185, { align: "center" });

    doc.setFont("helvetica", "italic");
    doc.text("Terbilang :", 70, 215);
    
    doc.setFillColor(217, 217, 217);
    doc.rect(180, 200, 340, 25, "F");
    doc.rect(180, 200, 340, 25, "S");
    doc.setFont("helvetica", "bold");
    doc.text(`Rp. ${formatRp(empTotal)}`, 190, 217);

    doc.setFont("helvetica", "normal");
    doc.text("Guna membayar", 70, 245);
    
    const maksudLines = doc.splitTextToSize(`: ${surat.maksudPerjalanan || "-"}`, 340);
    doc.text(maksudLines, 180, 245);

    // Signatures Header
    const sigY = 320;
    doc.text("Mengetahui / Menyetujui :", 120, sigY, { align: "center" });
    doc.text("Pengguna Anggaran", 120, sigY + 15, { align: "center" });

    doc.text("Setuju dibayar,", 250, sigY, { align: "center" });
    doc.text("Pejabat Pelaksana", 250, sigY + 15, { align: "center" });
    doc.text("Teknis Kegiatan", 250, sigY + 30, { align: "center" });

    doc.text("Lunas dibayar", 380, sigY, { align: "center" });
    doc.text("Tanggal :", 380, sigY + 15, { align: "center" });
    doc.text("Bendahara Pengeluaran", 380, sigY + 30, { align: "center" });

    doc.text(`Jember, ${formatTanggal(surat.tglSurat) || "................"}`, 480, sigY, { align: "center" });
    doc.text("Yang Menerima", 480, sigY + 30, { align: "center" });

    // Signatures
    const sigNameY = sigY + 100;
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("Regar Jeane Dealen Nangka, S.STP., M.Si.", 120, sigNameY, { align: "center" });
    doc.line(30, sigNameY + 2, 210, sigNameY + 2);
    
    doc.text("Nurul Aini Dwi Kusuma Wati, S.E., M.M.", 250, sigNameY, { align: "center" });
    doc.line(160, sigNameY + 2, 340, sigNameY + 2);
    
    doc.text("Prasetyo Aji Siswoyo, S.Kom.", 380, sigNameY, { align: "center" });
    doc.line(300, sigNameY + 2, 460, sigNameY + 2);
    
    // For emp name, make it smaller if it's too long or split it
    const empNameLines = doc.splitTextToSize(emp.nama, 100);
    doc.text(empNameLines, 480, sigNameY, { align: "center" });
    doc.line(430, sigNameY + (empNameLines.length * 10) - 8, 530, sigNameY + (empNameLines.length * 10) - 8);

    doc.setFont("helvetica", "normal");
    const sigTitlesY = sigNameY + (empNameLines.length > 1 ? empNameLines.length * 10 : 10);
    doc.text("Pembina Tk. I", 120, sigTitlesY, { align: "center" });
    doc.text("Pembina", 250, sigTitlesY, { align: "center" });
    doc.text("Penata Muda Tk. I", 380, sigTitlesY, { align: "center" });
    doc.text(emp.pangkat || "-", 480, sigTitlesY, { align: "center" });

    doc.text("NIP. 19830111 200112 1 002", 120, sigTitlesY + 15, { align: "center" });
    doc.text("NIP. 19780518 200212 2 004", 250, sigTitlesY + 15, { align: "center" });
    doc.text("NIP. 19840421 201903 1 005", 380, sigTitlesY + 15, { align: "center" });
    doc.text(emp.nip ? `NIP. ${emp.nip}` : "-", 480, sigTitlesY + 15, { align: "center" });

    // Draw Outer Box for Kwitansi
    doc.setLineWidth(1);
    doc.rect(20, 20, pageWidth - 40, sigTitlesY + 30);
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
  doc.text(`: ${getBulanString(surat.tglSurat)}`, 200, rekapStartY + 75);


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
      0: { halign: "center", cellWidth: 25 },
      1: { cellWidth: 100 },
      2: { halign: "center", cellWidth: 35 },
      3: { halign: "center", cellWidth: 60 },
      4: { halign: "center", cellWidth: 70 },
      5: { halign: "center", cellWidth: 100 },
      6: { cellWidth: 150 },
      7: { halign: "right", cellWidth: 80 },
      8: { cellWidth: 80 }
    },
    styles: { fontSize: 8 }
  });

  let rekapFinalY = (doc as any).lastAutoTable.finalY + 20;

  doc.setFontSize(10);
  doc.setFont("helvetica", "bolditalic");
  doc.text(`Terbilang : ${terbilang(rekapGrandTotal)} Rupiah`, 40, rekapFinalY);

  rekapFinalY += 40;

  doc.setFont("helvetica", "normal");
  doc.text("Menyetujui,", 150, rekapFinalY, { align: "center" });
  doc.text("Pengguna Anggaran", 150, rekapFinalY + 15, { align: "center" });

  doc.text("Pejabat Pelaksana Teknis Kegiatan,", pageWidthL / 2, rekapFinalY + 15, { align: "center" });

  doc.text("Bendahara Pengeluaran,", pageWidthL - 150, rekapFinalY + 15, { align: "center" });

  rekapFinalY += 80;
  doc.setFont("helvetica", "bold");
  
  doc.text("Regar Jeane Dealen Nangka, S.STP., M.Si.", 150, rekapFinalY, { align: "center" });
  doc.line(60, rekapFinalY + 2, 240, rekapFinalY + 2);

  doc.text("Nurul Aini Dwi Kusuma Wati, S.E., M.M.", pageWidthL / 2, rekapFinalY, { align: "center" });
  doc.line((pageWidthL / 2) - 100, rekapFinalY + 2, (pageWidthL / 2) + 100, rekapFinalY + 2);

  doc.text("Prasetyo Aji Siswoyo, S.Kom.", pageWidthL - 150, rekapFinalY, { align: "center" });
  doc.line(pageWidthL - 240, rekapFinalY + 2, pageWidthL - 60, rekapFinalY + 2);

  rekapFinalY += 15;
  doc.setFont("helvetica", "normal");
  doc.text("NIP. 19830111 200112 1 002", 150, rekapFinalY, { align: "center" });
  doc.text("NIP. 19780518 200212 2 004", pageWidthL / 2, rekapFinalY, { align: "center" });
  doc.text("NIP. 19840421 201903 1 005", pageWidthL - 150, rekapFinalY, { align: "center" });

  doc.save("Rincian_Kwitansi_dan_Rekap_SPPD.pdf");
};
