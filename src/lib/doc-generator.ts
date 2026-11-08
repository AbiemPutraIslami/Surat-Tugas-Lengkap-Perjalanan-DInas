import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { saveAs } from "file-saver";
import { formatTanggal, calculateDuration, getHari, formatNIP, getPPTK, parseLocalDate } from "./utils";
import { Employee, SuratData } from "@/types";
import { terbilang } from "./terbilang";
import { isJemberDestination } from "./rate-standards";

interface DocxPayload {
  nosurat: string;
  asalsurat: string;
  nosuratasal: string;
  maksud: string;
  tempat: string;
  tujuan: string;
  tgl_berangkat: string;
  tgl_kembali: string;
  tgl_surat: string;
  durasi_angka: string;
  durasi_terbilang: string;
  namaketua: string;
  nipketua: string;
  pangkatketua: string;
  golonganketua: string;
  jabatanketua: string;
  bidangketua: string;
  pejabat_nama: string;
  pejabat_nip: string;
  pejabat_jabatan: string;
  pengikut: Array<{
    no: number;
    nama: string;
    nip: string;
    pangkat: string;
    golongan: string;
    jabatan: string;
    bidang: string;
  }>;
}

export const generateWord = async (
  templateBuffer: ArrayBuffer,
  surat: SuratData,
  pegawaiArr: Employee[]
) => {
  if (!templateBuffer || templateBuffer.byteLength === 0) {
    throw new Error("File template Word tidak valid atau kosong.");
  }

  if (!pegawaiArr || pegawaiArr.length === 0) {
    throw new Error("Daftar pegawai kosong. Silakan pilih minimal satu pegawai (Ketua) di Tab Surat Tugas.");
  }

  try {
    const ketua = pegawaiArr[0];
    const pengikutRaw = pegawaiArr.slice(1);
    const pengikut = pengikutRaw.map((p, idx) => ({
      no: idx + 1,
      nama: p.nama,
      nama_nowrap: p.nama.replace(/ /g, '\u00A0'),
      nip: formatNIP(p.nip),
      pangkat: p.pangkat,
      golongan: p.golongan || "",
      jabatan: p.jabatan,
      bidang: p.bidang || "",
    }));

    const semua_pegawai = pegawaiArr.map((p, idx) => ({
      no: idx + 1,
      nama: p.nama,
      nama_nowrap: p.nama.replace(/ /g, '\u00A0'),
      nip: formatNIP(p.nip),
      pangkat: p.pangkat,
      golongan: p.golongan || "",
      pangkat_gol: p.pangkat + (p.golongan ? ` / ${p.golongan}` : ""),
      pangkat_gol_nowrap: (p.pangkat + (p.golongan ? ` / ${p.golongan}` : "")).replace(/ /g, '\u00A0'),
      jabatan: p.jabatan,
      bidang: p.bidang || "",
    }));

    const durasiAngka = calculateDuration(surat.tglBerangkat, surat.tglKembali);
    const durasiTerbilangStr = terbilang(durasiAngka).toLowerCase();

    const isJember = isJemberDestination(surat.tempatTujuan, surat.tempat);
    const kodeRekening = isJember ? "5.1.02.04.01.0003" : "5.1.02.04.01.0001";

    let hari_gabungan = "........";
    let tanggal_gabungan = "........";
    let hari_tanggal_gabungan = "........";

    if (surat.tglBerangkat && surat.tglKembali) {
        if (surat.tglBerangkat === surat.tglKembali) {
            hari_gabungan = getHari(surat.tglBerangkat);
            tanggal_gabungan = formatTanggal(surat.tglBerangkat);
            hari_tanggal_gabungan = `${hari_gabungan} / ${tanggal_gabungan}`;
        } else {
            hari_gabungan = `${getHari(surat.tglBerangkat)} - ${getHari(surat.tglKembali)}`;
            if (surat.tglBerangkat.slice(0, 7) === surat.tglKembali.slice(0, 7)) {
                tanggal_gabungan = `${parseLocalDate(surat.tglBerangkat).getDate()} - ${formatTanggal(surat.tglKembali)}`;
            } else {
                tanggal_gabungan = `${formatTanggal(surat.tglBerangkat)} - ${formatTanggal(surat.tglKembali)}`;
            }
            hari_tanggal_gabungan = `${hari_gabungan} / ${tanggal_gabungan}`;
        }
    }

    const data: Record<string, any> = {
      nosurat: surat.noSurat || "........",
      asalsurat: surat.asalSurat || "........",
      nosuratasal: surat.noSuratAsal || "........",
      maksud: surat.maksudPerjalanan || "........",
      tempat: surat.tempat || "........",
      tujuan: surat.tempatTujuan || "........",
      kode_rekening: kodeRekening,
      tgl_berangkat: formatTanggal(surat.tglBerangkat) || "........",
      tgl_kembali: formatTanggal(surat.tglKembali) || "........",
      tgl_kwitansi: formatTanggal(surat.tglKembali) || "........",
      tgl_ttd_kwitansi: formatTanggal(surat.tglKembali) || "........",
      tgl_kepulangan: formatTanggal(surat.tglKembali) || "........",
      tgl_berangkat_angka: surat.tglBerangkat ? parseLocalDate(surat.tglBerangkat).getDate().toString() : "........",
      tgl_kembali_angka: surat.tglKembali ? parseLocalDate(surat.tglKembali).getDate().toString() : "........",
      hari_berangkat: getHari(surat.tglBerangkat),
      hari_kembali: getHari(surat.tglKembali),
      hari_gabungan,
      tanggal_gabungan,
      hari_tanggal_gabungan,
      tgl_berangkat_terbilang: surat.tglBerangkat ? terbilang(parseLocalDate(surat.tglBerangkat).getDate()) : "........",
      tgl_kembali_terbilang: surat.tglKembali ? terbilang(parseLocalDate(surat.tglKembali).getDate()) : "........",
      tahun_berangkat_terbilang: surat.tglBerangkat ? terbilang(parseLocalDate(surat.tglBerangkat).getFullYear()) : "........",
      tahun_kembali_terbilang: surat.tglKembali ? terbilang(parseLocalDate(surat.tglKembali).getFullYear()) : "........",
      tgl_surat: formatTanggal(surat.tglSurat) || "........",
      durasi_angka: durasiAngka.toString(),
      durasi_terbilang: durasiTerbilangStr,
      namaketua: ketua.nama,
      nipketua: formatNIP(ketua.nip),
      pangkatketua: ketua.pangkat,
      golonganketua: ketua.golongan || "",
      jabatanketua: ketua.jabatan,
      bidangketua: ketua.bidang || "",
      pejabat_nama: surat.pejabatPenandatangan?.nama || "........",
      pejabat_nip: formatNIP(surat.pejabatPenandatangan?.nip || "........"),
      pejabat_jabatan: surat.pejabatPenandatangan?.jabatan || "Pengguna Anggaran",
      pa_nama: surat.pejabatPenandatangan?.nama || "........",
      pa_nip: formatNIP(surat.pejabatPenandatangan?.nip || "........"),
      pa_jabatan: surat.pejabatPenandatangan?.jabatan || "Pengguna Anggaran",
      pptk_nama: (surat.pptk?.nama || getPPTK(surat.tglKembali || surat.tglBerangkat || surat.tglSurat).nama),
      pptk_nip: formatNIP(surat.pptk?.nip || getPPTK(surat.tglKembali || surat.tglBerangkat || surat.tglSurat).nip),
      pptk_pangkat: (surat.pptk?.pangkat || getPPTK(surat.tglKembali || surat.tglBerangkat || surat.tglSurat).pangkat),
      pptk_jabatan: (surat.pptk?.jabatan || getPPTK(surat.tglKembali || surat.tglBerangkat || surat.tglSurat).jabatan),
      bendahara_nama: (surat.bendahara?.nama || "Prasetyo Aji Siswoyo, S.Kom."),
      bendahara_nip: formatNIP(surat.bendahara?.nip || "19840421 201903 1 005"),
      bendahara_pangkat: (surat.bendahara?.pangkat || "Penata Muda Tk. I"),
      bendahara_jabatan: (surat.bendahara?.jabatan || "Bendahara Pengeluaran"),
      tahun_anggaran: surat.tglBerangkat ? parseLocalDate(surat.tglBerangkat).getFullYear().toString() : (surat.tglSurat ? parseLocalDate(surat.tglSurat).getFullYear().toString() : "2026"),
      pengikut: pengikut,
      semua_pegawai: semua_pegawai,
      is_satu_pegawai: pegawaiArr.length === 1,
      is_banyak_pegawai: pegawaiArr.length > 1,
    };

    // Tambahkan variabel individual (pegawai1, nip1, pegawai2, nip2, dsb)
    pegawaiArr.forEach((p, index) => {
      const idx = index + 1;
      data[`pegawai${idx}`] = p.nama;
      data[`nip${idx}`] = formatNIP(p.nip);
      data[`pangkat${idx}`] = p.pangkat;
      data[`golongan${idx}`] = p.golongan || "";
      data[`jabatan${idx}`] = p.jabatan;
      data[`bidang${idx}`] = p.bidang || "";
    });

    const zip = new PizZip(templateBuffer);
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      delimiters: { start: "{", end: "}" },
      nullGetter() {
        return ""; // Supaya tag yg tidak ada / kosong tidak jadi error atau memunculkan kalimat `undefined`
      }
    });

    doc.render(data);

    const out = doc.getZip().generate({
      type: "blob",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    
    saveAs(out, `Surat_Tugas_${ketua.nama.replace(/\s+/g, '_')}.docx`);
  } catch (error: any) {
    console.error("GENERATE WORD INTERNAL ERROR:", error);
    throw new Error(`Gagal memproses template Word: ${error.message}. Pastikan file template tidak korup.`);
  }
};
