import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { saveAs } from "file-saver";
import { formatTanggal, calculateDuration, getHari, formatNIP, getPPTK, parseLocalDate, formatPangkatGol } from "./utils";
import { Employee, SuratData } from "@/types";
import { terbilang } from "./terbilang";
import { isJemberDestination } from "./rate-standards";

function escapeRegexForXml(str: string): string {
  return str
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "[\\s\\u00A0]+");
}

function deduplicatePangkatGolInXml(xml: string, pegawaiArr: Employee[]): string {
  if (!xml.includes("/")) return xml;

  const rules: Array<{ regex: RegExp; replaceFn: (...args: any[]) => string }> = [
    {
      regex: /(PPPK[\s\u00A0]*PW)[\s\u00A0]*\/[\s\u00A0]*(?:PPPK[\s\u00A0]*PW|-)(?![A-Za-z0-9])/gi,
      replaceFn: (_m, g1) => g1,
    },
    {
      regex: /(?<![A-Za-z0-9])-[\s\u00A0]*\/[\s\u00A0]*(PPPK[\s\u00A0]*PW)/gi,
      replaceFn: (_m, g1) => g1,
    },
    {
      regex: /^([\s\u00A0]*)-[\s\u00A0]*\/[\s\u00A0]*-([\s\u00A0]*)$/g,
      replaceFn: (_m, g1, g2) => `${g1}-${g2}`,
    },
  ];

  const seenRules = new Set<string>();
  for (const emp of pegawaiArr) {
    const p = (emp.pangkat || "").trim();
    const g = (emp.golongan || "").trim();
    const pEmpty = !p || p === "-" || p === "--";
    const gEmpty = !g || g === "-" || g === "--";

    if (!pEmpty && !gEmpty) {
      const pNorm = p.toLowerCase().replace(/\s+/g, "");
      const gNorm = g.toLowerCase().replace(/\s+/g, "");
      if (pNorm === gNorm) {
        const key = `eq:${pNorm}`;
        if (!seenRules.has(key)) {
          seenRules.add(key);
          const pPat = escapeRegexForXml(p);
          const gPat = escapeRegexForXml(g);
          rules.push({
            regex: new RegExp(`(${pPat})[\\s\\u00A0]*\\/[\\s\\u00A0]*${gPat}(?![A-Za-z0-9])`, "gi"),
            replaceFn: (_m, g1) => g1,
          });
        }
      }
    } else if (!pEmpty && gEmpty) {
      const key = `pOnly:${p.toLowerCase()}`;
      if (!seenRules.has(key)) {
        seenRules.add(key);
        const pPat = escapeRegexForXml(p);
        rules.push({
          regex: new RegExp(`(${pPat})[\\s\\u00A0]*\\/[\\s\\u00A0]*-(?![A-Za-z0-9])`, "gi"),
          replaceFn: (_m, g1) => g1,
        });
      }
    } else if (pEmpty && !gEmpty) {
      const key = `gOnly:${g.toLowerCase()}`;
      if (!seenRules.has(key)) {
        seenRules.add(key);
        const gPat = escapeRegexForXml(g);
        rules.push({
          regex: new RegExp(`(?<![A-Za-z0-9])-[\\s\\u00A0]*\\/[\\s\\u00A0]*(${gPat})`, "gi"),
          replaceFn: (_m, g1) => g1,
        });
      }
    }
  }

  const parts = xml.split(/(<w:p\b[^>]*>|<\/w:p>)/);
  let changedXml = false;

  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (!seg || seg.startsWith("<w:p") || seg === "</w:p>") continue;
    if (!seg.includes("/") || !seg.includes("<w:t")) continue;

    const wtRegex = /<w:t([^>]*)>([\s\S]*?)<\/w:t>/g;
    const runs: Array<{
      xmlStart: number;
      xmlEnd: number;
      attrs: string;
      text: string;
      tStart: number;
      tEnd: number;
    }> = [];

    let match: RegExpExecArray | null;
    let cursor = 0;
    while ((match = wtRegex.exec(seg)) !== null) {
      const text = match[2];
      runs.push({
        xmlStart: match.index,
        xmlEnd: match.index + match[0].length,
        attrs: match[1],
        text,
        tStart: cursor,
        tEnd: cursor + text.length,
      });
      cursor += text.length;
    }

    if (runs.length === 0) continue;

    let fullText = runs.map((r) => r.text).join("");
    if (!fullText.includes("/")) continue;

    let segModified = false;

    for (const rule of rules) {
      const ruleMatches: Array<{ start: number; end: number; repl: string }> = [];
      rule.regex.lastIndex = 0;
      let rm: RegExpExecArray | null;
      while ((rm = rule.regex.exec(fullText)) !== null) {
        if (rm[0].length === 0) {
          rule.regex.lastIndex++;
          continue;
        }
        const repl = rule.replaceFn(...rm);
        if (repl !== rm[0]) {
          ruleMatches.push({
            start: rm.index,
            end: rm.index + rm[0].length,
            repl,
          });
        }
      }

      if (ruleMatches.length === 0) continue;

      segModified = true;
      for (let mIdx = ruleMatches.length - 1; mIdx >= 0; mIdx--) {
        const { start: mStart, end: mEnd, repl } = ruleMatches[mIdx];
        let inserted = false;
        for (const run of runs) {
          if (run.tEnd <= mStart || run.tStart >= mEnd) continue;
          const prefix = mStart > run.tStart ? run.text.slice(0, mStart - run.tStart) : "";
          const suffix = mEnd < run.tEnd ? run.text.slice(mEnd - run.tStart) : "";
          if (!inserted) {
            run.text = prefix + repl + suffix;
            inserted = true;
          } else {
            run.text = prefix + suffix;
          }
        }
        // Recompute offsets for next rule
        let off = 0;
        for (const run of runs) {
          run.tStart = off;
          run.tEnd = off + run.text.length;
          off = run.tEnd;
        }
        fullText = runs.map((r) => r.text).join("");
      }
    }

    if (segModified) {
      changedXml = true;
      let rebuilt = "";
      let lastPos = 0;
      for (const run of runs) {
        rebuilt += seg.slice(lastPos, run.xmlStart);
        let attrs = run.attrs;
        if ((/^\s|\s$/.test(run.text)) && !/xml:space\s*=/.test(attrs)) {
          attrs = `${attrs} xml:space="preserve"`;
        }
        rebuilt += `<w:t${attrs}>${run.text}</w:t>`;
        lastPos = run.xmlEnd;
      }
      rebuilt += seg.slice(lastPos);
      parts[i] = rebuilt;
    }
  }

  return changedXml ? parts.join("") : xml;
}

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
    const pengikut = pengikutRaw.map((p, idx) => {
      const pangkatGol = formatPangkatGol(p.pangkat, p.golongan);
      return {
        no: idx + 1,
        nama: p.nama,
        nama_nowrap: p.nama.replace(/ /g, '\u00A0'),
        nip: formatNIP(p.nip),
        pangkat: p.pangkat,
        golongan: p.golongan || "",
        pangkat_gol: pangkatGol,
        pangkat_gol_nowrap: pangkatGol.replace(/ /g, '\u00A0'),
        jabatan: p.jabatan,
        bidang: p.bidang || "",
      };
    });

    const semua_pegawai = pegawaiArr.map((p, idx) => {
      const pangkatGol = formatPangkatGol(p.pangkat, p.golongan);
      return {
        no: idx + 1,
        nama: p.nama,
        nama_nowrap: p.nama.replace(/ /g, '\u00A0'),
        nip: formatNIP(p.nip),
        pangkat: p.pangkat,
        golongan: p.golongan || "",
        pangkat_gol: pangkatGol,
        pangkat_gol_nowrap: pangkatGol.replace(/ /g, '\u00A0'),
        jabatan: p.jabatan,
        bidang: p.bidang || "",
      };
    });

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

    const ketuaPangkatGol = formatPangkatGol(ketua.pangkat, ketua.golongan);
    const laporan = surat.laporan;
    const hasilKunjungan = (laporan?.hasilKunjungan || "").trim();
    const permasalahan = (laporan?.permasalahan || "").trim();
    const penyelesaian = (laporan?.penyelesaian || "").trim();
    const saran = (laporan?.saran || "").trim();

    const data: Record<string, any> = {
      nosurat: surat.noSurat || "........",
      asalsurat: surat.asalSurat || "........",
      nosuratasal: surat.noSuratAsal || "........",
      maksud: surat.maksudPerjalanan || "........",
      tempat: surat.tempat || "........",
      tujuan: surat.tempatTujuan || "........",
      kode_rekening: kodeRekening,
      hasil_kunjungan: hasilKunjungan,
      hasilkunjungan: hasilKunjungan,
      hasil: hasilKunjungan,
      permasalahan: permasalahan,
      masalah: permasalahan,
      penyelesaian: penyelesaian,
      solusi: penyelesaian,
      saran: saran,
      saran_saran: saran,
      saransaran: saran,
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
      pangkat_gol_ketua: ketuaPangkatGol,
      pangkatgolketua: ketuaPangkatGol,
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
      const pangkatGol = formatPangkatGol(p.pangkat, p.golongan);
      data[`pegawai${idx}`] = p.nama;
      data[`nip${idx}`] = formatNIP(p.nip);
      data[`pangkat${idx}`] = p.pangkat;
      data[`golongan${idx}`] = p.golongan || "";
      data[`pangkat_gol${idx}`] = pangkatGol;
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

    // Bersihkan duplikasi Pangkat / Golongan seperti "PPPKPW / PPPKPW" -> "PPPKPW" pada hasil XML Word
    const renderedZip = doc.getZip();
    renderedZip.file(/^word\/(document|header\d*|footer\d*)\.xml$/).forEach((zipObj) => {
      const content = zipObj.asText();
      const cleaned = deduplicatePangkatGolInXml(content, pegawaiArr);
      if (cleaned !== content) {
        renderedZip.file(zipObj.name, cleaned);
      }
    });

    const out = renderedZip.generate({
      type: "blob",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    
    saveAs(out, `Surat_Tugas_${ketua.nama.replace(/\s+/g, '_')}.docx`);
  } catch (error: any) {
    console.error("GENERATE WORD INTERNAL ERROR:", error);
    throw new Error(`Gagal memproses template Word: ${error.message}. Pastikan file template tidak korup.`);
  }
};
