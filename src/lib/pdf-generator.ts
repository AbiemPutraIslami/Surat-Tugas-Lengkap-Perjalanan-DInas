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

  const doc = new jsPDF("l", "pt", "a4");
  
  // Title
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("REKAPITULASI BIAYA PERJALANAN DINAS", doc.internal.pageSize.getWidth() / 2, 40, { align: "center" });

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  
  let rekapGrandTotal = 0;
  
  const bodyData = pegawaiArr.map((emp, index) => {
    let empTotal = 0;
    const rincianList = biayaMap[emp.id] || [];
    rincianList.forEach(item => {
      empTotal += item.jumlah;
    });
    rekapGrandTotal += empTotal;
    
    return [
      index + 1,
      emp.nama,
      empTotal > 0 ? formatRp(empTotal) : "0",
      "", // Sign space
    ];
  });

  autoTable(doc, {
    startY: 70,
    head: [["No", "Nama Pegawai", "Jumlah Biaya (Rp)", "Tanda Tangan"]],
    body: bodyData,
    foot: [["", "GRAND TOTAL", formatRp(rekapGrandTotal), ""]],
    theme: "grid",
    headStyles: { fillColor: [41, 128, 185], textColor: 255, halign: "center" },
    footStyles: { fillColor: [240, 240, 240], textColor: 0, fontStyle: "bold" },
    columnStyles: {
      0: { halign: "center", cellWidth: 30 },
      2: { halign: "right", cellWidth: 150 },
      3: { cellWidth: 150 }
    },
    didDrawPage: (data) => {
      // Add footer
    }
  });

  doc.save(`Rekap_Biaya_Dinas.pdf`);
};
