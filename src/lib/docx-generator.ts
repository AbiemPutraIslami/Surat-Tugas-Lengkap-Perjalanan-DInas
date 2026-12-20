import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  PageBreak,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  VerticalMergeType,
  WidthType,
} from "docx";
import { saveAs } from "file-saver";
import {
  KOP_VARIANTS,
  KopConfig,
  SuratTugasPacketBundle,
  SuratTugasStructure,
} from "./surat-tugas-structure";

const FONT_FAMILY = "Arial";

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: "FFFFFF",
};

const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
};

const TABLE_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4, // 0.5pt
  color: "787878",
};

const CELL_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4, // 0.5pt
  color: "969696",
};

/**
 * Mengonversi data URI base64 (PNG/JPEG) menjadi Uint8Array + tipe gambar yang diterima library docx.
 */
function parseDataUrlToImageBytes(
  dataUrl: string
): { bytes: Uint8Array; type: "png" | "jpg" } | null {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) return null;
  const match = dataUrl.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
  if (!match) return null;

  const mimeSubtype = match[1].toLowerCase();
  const type: "png" | "jpg" = mimeSubtype === "png" ? "png" : "jpg";
  const base64 = match[2];

  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, type };
}

/**
 * Mengukur proporsi asli logo agar tidak terdistorsi di dalam dokumen Word.
 * Rasio default mengikuti logo Kabupaten Jember (500x623).
 */
function measureLogoSize(
  dataUrl: string,
  maxWidthPx: number,
  maxHeightPx: number
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const fallbackRatio = 400 / 480;
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || 500;
      const natH = img.naturalHeight || 623;
      const scale = Math.min(maxWidthPx / natW, maxHeightPx / natH);
      resolve({
        width: Math.max(1, Math.round(natW * scale)),
        height: Math.max(1, Math.round(natH * scale)),
      });
    };
    img.onerror = () => {
      const width = Math.round(Math.min(maxWidthPx, maxHeightPx * fallbackRatio));
      const height = Math.round(width / fallbackRatio);
      resolve({ width, height });
    };
    img.src = dataUrl;
  });
}

/**
 * Membangun file Word (.docx) Surat Tugas langsung dari struktur data kode
 * tanpa membutuhkan upload template .docx dari pengguna.
 */
interface DocxSectionSpec {
  properties: Record<string, unknown>;
  children: Array<Paragraph | Table>;
}

/**
 * Membangun sections Word (.docx) untuk satu SuratTugasStructure (staff / standar).
 */
async function buildSuratTugasDocxSections(
  structure: SuratTugasStructure
): Promise<{ sections: DocxSectionSpec[]; filenameBase: string }> {
  const {
    kop,
    logoSrc,
    judul,
    noSuratFormatted,
    memerintahkan,
    isSinglePegawai,
    isLampiranMode,
    pegawai,
    singleFormat,
    sppd,
    sppdList,
    laporan,
    tandaTangan,
    filenameBase,
  } = structure;

  // Ukuran A4: 210 x 297 mm -> 11906 x 16838 twips.
  // Margin kiri/kanan 640 twips (~11.3mm) agar Kop Arial 20pt Bold muat 1 baris rapi.
  const PAGE_MARGIN_X = 640;
  const CONTENT_WIDTH = 11906 - PAGE_MARGIN_X * 2; // 10626 twips

  const children: Array<Paragraph | Table> = [];
  const lampiranChildren: Array<Paragraph | Table> = [];

  // --- 1. KOP SURAT RESMI (ARIAL 14pt / 20pt BOLD / 12pt / 12pt) ---
  const parsedLogo = parseDataUrlToImageBytes(logoSrc);
  const logoDims = parsedLogo ? await measureLogoSize(logoSrc, 72, 86) : null;

  const LOGO_COL_WIDTH = 1220;
  const KOP_TEXT_WIDTH = CONTENT_WIDTH - LOGO_COL_WIDTH;

  const buildKopTable = () => {
    const logoCellChildren: Paragraph[] =
      parsedLogo && logoDims
        ? [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 0 },
              children: [
                new ImageRun({
                  data: parsedLogo.bytes,
                  type: parsedLogo.type,
                  transformation: {
                    width: logoDims.width,
                    height: logoDims.height,
                  },
                }),
              ],
            }),
          ]
        : [new Paragraph({ children: [] })];

    const kopTextParagraphs: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: [
          new TextRun({
            text: kop.line1,
            font: FONT_FAMILY,
            size: 28, // Arial 14pt
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: [
          new TextRun({
            text: kop.line2,
            font: FONT_FAMILY,
            size: 40, // Arial 20pt Bold
            bold: true,
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 15 },
        children: [
          new TextRun({
            text: kop.line3,
            font: FONT_FAMILY,
            size: 24, // Arial 12pt
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: kop.line5 ? 15 : 0 },
        children: [
          new TextRun({
            text: kop.line4,
            font: FONT_FAMILY,
            size: 24, // Arial 12pt
          }),
          ...(kop.line4Email
            ? [
                new TextRun({
                  text: kop.line4Email,
                  font: FONT_FAMILY,
                  size: 24, // Arial 12pt
                  color: "0563C1",
                  underline: { type: UnderlineType.SINGLE },
                }),
              ]
            : []),
        ],
      }),
    ];

    if (kop.line5) {
      kopTextParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [
            new TextRun({
              text: kop.line5,
              font: FONT_FAMILY,
              size: 24, // Arial 12pt
              color: "0563C1",
              underline: { type: UnderlineType.SINGLE },
            }),
          ],
        })
      );
    }

    const kopBottomBorder = {
      style: BorderStyle.SINGLE,
      size: 24, // 3pt tebal sesuai PDF & preview
      color: "000000",
    };

    const kopCellBorders = {
      top: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      bottom: kopBottomBorder,
    };

    return new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: {
        top: NO_BORDER,
        left: NO_BORDER,
        right: NO_BORDER,
        insideHorizontal: NO_BORDER,
        insideVertical: NO_BORDER,
        bottom: kopBottomBorder,
      },
      columnWidths: [LOGO_COL_WIDTH, KOP_TEXT_WIDTH],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: LOGO_COL_WIDTH, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              borders: kopCellBorders,
              margins: { top: 0, bottom: 90, left: 0, right: 60 },
              children: logoCellChildren,
            }),
            new TableCell({
              width: { size: KOP_TEXT_WIDTH, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              borders: kopCellBorders,
              margins: { top: 0, bottom: 90, left: 20, right: 0 },
              children: kopTextParagraphs,
            }),
          ],
        }),
      ],
    });
  };

  children.push(buildKopTable());

  // Helper membuat sel teks tanpa border
  const bodyCell = (
    width: number,
    text: string,
    opts?: { bold?: boolean; size?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; top?: number; bottom?: number; left?: number; right?: number }
  ) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: NO_BORDERS,
      margins: {
        top: opts?.top ?? 15,
        bottom: opts?.bottom ?? 15,
        left: opts?.left ?? 0,
        right: opts?.right ?? 0,
      },
      children: [
        new Paragraph({
          alignment: opts?.align ?? AlignmentType.LEFT,
          spacing: { before: 0, after: 0, line: 276 },
          children: [
            new TextRun({
              text,
              font: FONT_FAMILY,
              size: opts?.size ?? 24, // 12pt default
              bold: opts?.bold ?? false,
            }),
          ],
        }),
      ],
    });

  // Helper membuat paragraf tanda tangan dengan dukungan prefix "an." rata kiri-gantung
  const buildSignatoryJabatanParagraphs = (fontSize: number, topSpacerAfter: number) => {
    const hasPrefix = Boolean(tandaTangan.prefix);
    return tandaTangan.jabatanLines.map(
      (line, idx) =>
        new Paragraph({
          indent: hasPrefix ? { left: 460, hanging: idx === 0 ? 460 : 0 } : undefined,
          spacing: {
            before: 0,
            after: idx === tandaTangan.jabatanLines.length - 1 ? topSpacerAfter : 20,
          },
          children: [
            new TextRun({
              text: hasPrefix && idx === 0 ? `${tandaTangan.prefix}\t${line}` : line,
              font: FONT_FAMILY,
              size: fontSize,
            }),
          ],
          tabStops: hasPrefix && idx === 0 ? [{ type: "left", position: 460 }] : undefined,
        })
    );
  };

  // Helper tanda tangan kanan bawah (format PDF referensi) + Paraf Koordinasi & Tembusan khusus Kop Sekda
  const buildSignatureTable = (fontSize: number, topSpacerAfter: number) => {
    const SIG_LEFT_SPACER = Math.round(CONTENT_WIDTH * 0.46);
    const SIG_COL_W = CONTENT_WIDTH - SIG_LEFT_SPACER;
    const indentLeft = tandaTangan.prefix ? 460 : 0;

    const parafBorder = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
    const parafCellBorders = {
      top: parafBorder,
      bottom: parafBorder,
      left: parafBorder,
      right: parafBorder,
    };

    const leftChildren: Array<Paragraph | Table> = tandaTangan.showParafKoordinasi
      ? [
          new Paragraph({ spacing: { before: 320, after: 0 }, children: [] }),
          new Table({
            width: { size: 3300, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            columnWidths: [2450, 850],
            rows: [
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    columnSpan: 2,
                    width: { size: 3300, type: WidthType.DXA },
                    borders: parafCellBorders,
                    margins: { top: 60, bottom: 60, left: 90, right: 90 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: "Paraf Koordinasi",
                            font: FONT_FAMILY,
                            size: fontSize,
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    width: { size: 2450, type: WidthType.DXA },
                    borders: parafCellBorders,
                    margins: { top: 80, bottom: 80, left: 90, right: 90 },
                    children: [
                      new Paragraph({
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: tandaTangan.parafLabel,
                            font: FONT_FAMILY,
                            size: fontSize,
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 850, type: WidthType.DXA },
                    borders: parafCellBorders,
                    margins: { top: 80, bottom: 80, left: 90, right: 90 },
                    children: [new Paragraph({ children: [] })],
                  }),
                ],
              }),
            ],
          }),
          ...(tandaTangan.tembusan.length > 0
            ? [
                new Paragraph({
                  spacing: { before: 180, after: 10 },
                  children: [
                    new TextRun({
                      text: "Tembusan :",
                      font: FONT_FAMILY,
                      size: fontSize,
                    }),
                  ],
                }),
                ...tandaTangan.tembusan.map(
                  (t) =>
                    new Paragraph({
                      spacing: { before: 0, after: 10 },
                      children: [
                        new TextRun({
                          text: t,
                          font: FONT_FAMILY,
                          size: fontSize,
                        }),
                      ],
                    })
                ),
              ]
            : []),
        ]
      : [new Paragraph({ children: [] })];

    return new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: {
        ...NO_BORDERS,
        insideHorizontal: NO_BORDER,
        insideVertical: NO_BORDER,
      },
      columnWidths: [SIG_LEFT_SPACER, SIG_COL_W],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: SIG_LEFT_SPACER, type: WidthType.DXA },
              borders: NO_BORDERS,
              verticalAlign: VerticalAlign.BOTTOM,
              children: leftChildren,
            }),
            new TableCell({
              width: { size: SIG_COL_W, type: WidthType.DXA },
              borders: NO_BORDERS,
              margins: { top: 0, bottom: 0, left: 0, right: 0 },
              children: [
                new Paragraph({
                  indent: indentLeft ? { left: indentLeft } : undefined,
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({
                      text: `${tandaTangan.tempat}, ${tandaTangan.tanggal}`,
                      font: FONT_FAMILY,
                      size: fontSize,
                    }),
                  ],
                }),
                ...buildSignatoryJabatanParagraphs(fontSize, topSpacerAfter),
                new Paragraph({
                  indent: indentLeft ? { left: indentLeft } : undefined,
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({
                      text: tandaTangan.nama,
                      font: FONT_FAMILY,
                      size: fontSize,
                    }),
                  ],
                }),
                ...(tandaTangan.pangkatGol
                  ? [
                      new Paragraph({
                        indent: indentLeft ? { left: indentLeft } : undefined,
                        spacing: { before: 0, after: 20 },
                        children: [
                          new TextRun({
                            text: tandaTangan.pangkatGol,
                            font: FONT_FAMILY,
                            size: fontSize,
                          }),
                        ],
                      }),
                    ]
                  : []),
                ...(tandaTangan.nipText
                  ? [
                      new Paragraph({
                        indent: indentLeft ? { left: indentLeft } : undefined,
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: tandaTangan.nipText,
                            font: FONT_FAMILY,
                            size: fontSize,
                          }),
                        ],
                      }),
                    ]
                  : []),
              ],
            }),
          ],
        }),
      ],
    });
  };

  if ((isSinglePegawai && pegawai.length === 1) || isLampiranMode) {
    // --- STRUKTUR 1 PEGAWAI / MODE TERLAMPIR (>=3 PEGAWAI) SESUAI PDF REFERENSI ---
    const emp = pegawai[0];
    const BODY_INDENT = 240;
    const BODY_W = CONTENT_WIDTH - BODY_INDENT * 2;
    const LABEL_W = 1020;
    const COLON_W = 260;
    const REST_W = BODY_W - LABEL_W - COLON_W;
    const SUB_LABEL_W = 1650;
    const SUB_COLON_W = 220;
    const SUB_VAL_W = REST_W - SUB_LABEL_W - SUB_COLON_W;

    // 2. Judul & Nomor
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 280, after: 30 },
        children: [
          new TextRun({
            text: judul,
            font: FONT_FAMILY,
            size: 24, // 12pt bold, tanpa garis bawah
            bold: true,
          }),
        ],
      })
    );
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 260 },
        children: [
          new TextRun({
            text: `NOMOR : ${noSuratFormatted}`,
            font: FONT_FAMILY,
            size: 24, // 12pt
          }),
        ],
      })
    );

    // 3. Dasar (dihilangkan jika Asal Surat & Nomor Surat Asal kosong)
    if (singleFormat.dasarText) {
      children.push(
        new Table({
          width: { size: BODY_W, type: WidthType.DXA },
          indent: { size: BODY_INDENT, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
          columnWidths: [LABEL_W, COLON_W, REST_W],
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                bodyCell(LABEL_W, "Dasar", { top: 0, bottom: 180 }),
                bodyCell(COLON_W, ":", { align: AlignmentType.CENTER, top: 0, bottom: 180 }),
                bodyCell(REST_W, singleFormat.dasarText, { top: 0, bottom: 180 }),
              ],
            }),
          ],
        })
      );
    }

    // 4. MEMERINTAHKAN :
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 200 },
        children: [
          new TextRun({
            text: memerintahkan,
            font: FONT_FAMILY,
            size: 24, // 12pt bold
            bold: true,
          }),
        ],
      })
    );

    // 5. Kepada : + 4 baris identitas (tanpa nomor urut 1.)
    children.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [LABEL_W, COLON_W, SUB_LABEL_W, SUB_COLON_W, SUB_VAL_W],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              bodyCell(LABEL_W, "Kepada", { top: 0, bottom: 10 }),
              bodyCell(COLON_W, ":", { align: AlignmentType.CENTER, top: 0, bottom: 10 }),
              bodyCell(SUB_LABEL_W, "", { top: 0, bottom: 10 }),
              bodyCell(SUB_COLON_W, "", { top: 0, bottom: 10 }),
              bodyCell(SUB_VAL_W, "", { top: 0, bottom: 10 }),
            ],
          }),
          ...(
            [
              ["Nama", isLampiranMode ? "Terlampir" : emp?.nama || "........"],
              ["Pangkat/gol", isLampiranMode ? "Terlampir" : emp?.pangkatGol || "........"],
              ["NIP", isLampiranMode ? "Terlampir" : emp?.nipFormatted || "........"],
              ["Jabatan", isLampiranMode ? "Terlampir" : emp?.jabatan || "........"],
            ] as Array<[string, string]>
          ).map(
            ([lbl, val]) =>
              new TableRow({
                cantSplit: true,
                children: [
                  bodyCell(LABEL_W, ""),
                  bodyCell(COLON_W, ""),
                  bodyCell(SUB_LABEL_W, lbl),
                  bodyCell(SUB_COLON_W, ":", { align: AlignmentType.CENTER }),
                  bodyCell(SUB_VAL_W, val, { bold: isLampiranMode }),
                ],
              })
          ),
        ],
      })
    );

    children.push(new Paragraph({ spacing: { before: 160, after: 0 }, children: [] }));

    // 6. Untuk : + kalimat pengantar + Hari/Tanggal, Pukul, Tempat
    children.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [LABEL_W, COLON_W, REST_W],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              bodyCell(LABEL_W, "Untuk", { top: 0, bottom: 140 }),
              bodyCell(COLON_W, ":", { align: AlignmentType.CENTER, top: 0, bottom: 140 }),
              bodyCell(REST_W, singleFormat.untukLeadText, { top: 0, bottom: 140 }),
            ],
          }),
        ],
      })
    );

    children.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [LABEL_W, COLON_W, SUB_LABEL_W, SUB_COLON_W, SUB_VAL_W],
        rows: (
          [
            ["Hari/Tanggal", singleFormat.hariTanggalGabungan],
            ["Pukul", singleFormat.pukulText],
            ["Tempat", singleFormat.tempatText],
          ] as Array<[string, string]>
        ).map(
          ([lbl, val]) =>
            new TableRow({
              cantSplit: true,
              children: [
                bodyCell(LABEL_W, ""),
                bodyCell(COLON_W, ""),
                bodyCell(SUB_LABEL_W, lbl),
                bodyCell(SUB_COLON_W, ":", { align: AlignmentType.CENTER }),
                bodyCell(SUB_VAL_W, val),
              ],
            })
        ),
      })
    );

    // 7. Kalimat Penutup
    children.push(
      new Paragraph({
        indent: { left: BODY_INDENT, right: BODY_INDENT },
        spacing: { before: 240, after: 360, line: 276 },
        children: [
          new TextRun({
            text: singleFormat.penutupText,
            font: FONT_FAMILY,
            size: 24, // 12pt
          }),
        ],
      })
    );

    // 8. Tanda Tangan
    children.push(buildSignatureTable(24, 1020));

    // --- HALAMAN LAMPIRAN LANDSCAPE (>=3 PEGAWAI, SESUAI PAGE 2 PDF REFERENSI) ---
    if (isLampiranMode) {
      const LANDSCAPE_W = 16838 - PAGE_MARGIN_X * 2; // 15558 twips (A4 landscape 297mm)
      const LAMP_META_SPACER = Math.round(LANDSCAPE_W * 0.62);
      const LAMP_META_LABEL = 1160;
      const LAMP_META_COLON = 200;
      const LAMP_META_VAL = LANDSCAPE_W - LAMP_META_SPACER - LAMP_META_LABEL - LAMP_META_COLON;

      lampiranChildren.push(
        new Table({
          width: { size: LANDSCAPE_W, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
          columnWidths: [LAMP_META_SPACER, LAMP_META_LABEL, LAMP_META_COLON, LAMP_META_VAL],
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                bodyCell(LAMP_META_SPACER, "", { size: 24, top: 0, bottom: 10 }),
                new TableCell({
                  width: { size: LAMP_META_LABEL + LAMP_META_COLON + LAMP_META_VAL, type: WidthType.DXA },
                  columnSpan: 3,
                  borders: NO_BORDERS,
                  margins: { top: 0, bottom: 10, left: 0, right: 0 },
                  children: [
                    new Paragraph({
                      spacing: { before: 0, after: 0, line: 260 },
                      children: [new TextRun({ text: "Terlampir", font: FONT_FAMILY, size: 24 })],
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                bodyCell(LAMP_META_SPACER, "", { size: 24, top: 0, bottom: 10 }),
                bodyCell(LAMP_META_LABEL, "Nomor", { size: 24, top: 0, bottom: 10 }),
                bodyCell(LAMP_META_COLON, ":", { size: 24, align: AlignmentType.CENTER, top: 0, bottom: 10 }),
                bodyCell(LAMP_META_VAL, noSuratFormatted, { size: 24, top: 0, bottom: 10 }),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                bodyCell(LAMP_META_SPACER, "", { size: 24, top: 0, bottom: 100 }),
                bodyCell(LAMP_META_LABEL, "Tanggal", { size: 24, top: 0, bottom: 100 }),
                bodyCell(LAMP_META_COLON, ":", { size: 24, align: AlignmentType.CENTER, top: 0, bottom: 100 }),
                bodyCell(LAMP_META_VAL, tandaTangan.tanggal, { size: 24, top: 0, bottom: 100 }),
              ],
            }),
          ],
        })
      );

      const LAMP_BORDER = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
      const LAMP_BORDERS = {
        top: LAMP_BORDER,
        bottom: LAMP_BORDER,
        left: LAMP_BORDER,
        right: LAMP_BORDER,
      };
      const LAMP_COLS = [630, 4885, 2855, 2825, 4363]; // sum = 15558 twips

      const lampCell = (
        width: number,
        text: string,
        opts?: { bold?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; vCenter?: boolean }
      ) =>
        new TableCell({
          width: { size: width, type: WidthType.DXA },
          borders: LAMP_BORDERS,
          verticalAlign: opts?.vCenter ? VerticalAlign.CENTER : VerticalAlign.TOP,
          margins: { top: 32, bottom: 32, left: 75, right: 75 },
          children: [
            new Paragraph({
              alignment: opts?.align ?? AlignmentType.LEFT,
              spacing: { before: 0, after: 0, line: 240 },
              children: [
                new TextRun({
                  text,
                  font: FONT_FAMILY,
                  size: 24, // Arial 12pt
                  bold: opts?.bold ?? false,
                }),
              ],
            }),
          ],
        });

      const lampRows: TableRow[] = [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            lampCell(LAMP_COLS[0], "NO", { bold: true, align: AlignmentType.CENTER, vCenter: true }),
            lampCell(LAMP_COLS[1], "NAMA", { bold: true, align: AlignmentType.CENTER, vCenter: true }),
            lampCell(LAMP_COLS[2], "NIP", { bold: true, align: AlignmentType.CENTER, vCenter: true }),
            lampCell(LAMP_COLS[3], "PANGKAT / GOL", { bold: true, align: AlignmentType.CENTER, vCenter: true }),
            lampCell(LAMP_COLS[4], "JABATAN", { bold: true, align: AlignmentType.CENTER, vCenter: true }),
          ],
        }),
        ...pegawai.map(
          (p) =>
            new TableRow({
              cantSplit: true,
              children: [
                lampCell(LAMP_COLS[0], String(p.no), { align: AlignmentType.CENTER, vCenter: true }),
                lampCell(LAMP_COLS[1], p.nama, { vCenter: true }),
                lampCell(LAMP_COLS[2], p.nipFormatted, { vCenter: true }),
                lampCell(LAMP_COLS[3], p.pangkatGol, { vCenter: true }),
                lampCell(LAMP_COLS[4], p.jabatan, { vCenter: true }),
              ],
            })
        ),
      ];

      lampiranChildren.push(
        new Table({
          width: { size: LANDSCAPE_W, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          columnWidths: LAMP_COLS,
          rows: lampRows,
        })
      );

      lampiranChildren.push(
        new Paragraph({
          spacing: { before: 0, after: 0, line: 140 },
          children: [new TextRun({ text: "", size: 12 })],
        })
      );
      const LAND_SIG_SPACER = Math.round(LANDSCAPE_W * 0.62);
      const LAND_SIG_W = LANDSCAPE_W - LAND_SIG_SPACER;
      lampiranChildren.push(
        new Table({
          width: { size: LANDSCAPE_W, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
          columnWidths: [LAND_SIG_SPACER, LAND_SIG_W],
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({ width: { size: LAND_SIG_SPACER, type: WidthType.DXA }, borders: NO_BORDERS, children: [new Paragraph({ children: [] })] }),
                new TableCell({
                  width: { size: LAND_SIG_W, type: WidthType.DXA },
                  borders: NO_BORDERS,
                  children: [
                    new Paragraph({
                      indent: tandaTangan.prefix ? { left: 460 } : undefined,
                      spacing: { before: 0, after: 15 },
                      children: [new TextRun({ text: `${tandaTangan.tempat}, ${tandaTangan.tanggal}`, font: FONT_FAMILY, size: 24 })],
                    }),
                    ...buildSignatoryJabatanParagraphs(24, 680),
                    new Paragraph({
                      indent: tandaTangan.prefix ? { left: 460 } : undefined,
                      spacing: { before: 0, after: 15 },
                      children: [new TextRun({ text: tandaTangan.nama, font: FONT_FAMILY, size: 24 })],
                    }),
                    ...(tandaTangan.pangkatGol
                      ? [
                          new Paragraph({
                            indent: tandaTangan.prefix ? { left: 460 } : undefined,
                            spacing: { before: 0, after: 15 },
                            children: [new TextRun({ text: tandaTangan.pangkatGol, font: FONT_FAMILY, size: 24 })],
                          }),
                        ]
                      : []),
                    ...(tandaTangan.nipText
                      ? [
                          new Paragraph({
                            indent: tandaTangan.prefix ? { left: 460 } : undefined,
                            spacing: { before: 0, after: 0 },
                            children: [new TextRun({ text: tandaTangan.nipText, font: FONT_FAMILY, size: 24 })],
                          }),
                        ]
                      : []),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    }
  } else {
    // --- STRUKTUR >1 PEGAWAI (TABEL + FORMAT PDF REFERENSI) ---
    const BODY_INDENT = 240;
    const BODY_W = CONTENT_WIDTH - BODY_INDENT * 2;
    const LABEL_W = 1020;
    const COLON_W = 260;
    const REST_W = BODY_W - LABEL_W - COLON_W;
    const SUB_LABEL_W = 1650;
    const SUB_COLON_W = 220;
    const SUB_VAL_W = REST_W - SUB_LABEL_W - SUB_COLON_W;

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 280, after: 30 },
        children: [
          new TextRun({
            text: judul,
            font: FONT_FAMILY,
            size: 24, // 12pt bold
            bold: true,
          }),
        ],
      })
    );
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 240 },
        children: [
          new TextRun({
            text: `NOMOR : ${noSuratFormatted}`,
            font: FONT_FAMILY,
            size: 24, // 12pt
          }),
        ],
      })
    );

    if (singleFormat.dasarText) {
      children.push(
        new Table({
          width: { size: BODY_W, type: WidthType.DXA },
          indent: { size: BODY_INDENT, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
          columnWidths: [LABEL_W, COLON_W, REST_W],
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                bodyCell(LABEL_W, "Dasar", { top: 0, bottom: 180 }),
                bodyCell(COLON_W, ":", { align: AlignmentType.CENTER, top: 0, bottom: 180 }),
                bodyCell(REST_W, singleFormat.dasarText, { top: 0, bottom: 180 }),
              ],
            }),
          ],
        })
      );
    }

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 200 },
        children: [
          new TextRun({
            text: memerintahkan,
            font: FONT_FAMILY,
            size: 24, // 12pt bold
            bold: true,
          }),
        ],
      })
    );

    const NUM_COL_W = 360;
    const MULTI_LABEL_W = 1550;
    const MULTI_COLON_W = 220;
    const MULTI_VAL_W = REST_W - NUM_COL_W - MULTI_LABEL_W - MULTI_COLON_W;

    const kepadaRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        children: [
          bodyCell(LABEL_W, "Kepada", { top: 0, bottom: 10 }),
          bodyCell(COLON_W, ":", { align: AlignmentType.CENTER, top: 0, bottom: 10 }),
          bodyCell(NUM_COL_W, "", { top: 0, bottom: 10 }),
          bodyCell(MULTI_LABEL_W, "", { top: 0, bottom: 10 }),
          bodyCell(MULTI_COLON_W, "", { top: 0, bottom: 10 }),
          bodyCell(MULTI_VAL_W, "", { top: 0, bottom: 10 }),
        ],
      }),
    ];

    pegawai.forEach((emp, empIdx) => {
      const fields: Array<[string, string]> = [
        ["Nama", emp.nama],
        ["Pangkat/gol", emp.pangkatGol],
        ["NIP", emp.nipFormatted],
        ["Jabatan", emp.jabatan],
      ];

      fields.forEach(([lbl, val], rowIdx) => {
        const isLastField = rowIdx === fields.length - 1;
        const bottomPad = isLastField && empIdx < pegawai.length - 1 ? 140 : 15;
        kepadaRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              bodyCell(LABEL_W, "", { bottom: bottomPad }),
              bodyCell(COLON_W, "", { bottom: bottomPad }),
              bodyCell(NUM_COL_W, rowIdx === 0 ? `${emp.no}.` : "", { bottom: bottomPad }),
              bodyCell(MULTI_LABEL_W, lbl, { bottom: bottomPad }),
              bodyCell(MULTI_COLON_W, ":", { align: AlignmentType.CENTER, bottom: bottomPad }),
              bodyCell(MULTI_VAL_W, val, { bottom: bottomPad }),
            ],
          })
        );
      });
    });

    children.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [LABEL_W, COLON_W, NUM_COL_W, MULTI_LABEL_W, MULTI_COLON_W, MULTI_VAL_W],
        rows: kepadaRows,
      })
    );

    children.push(new Paragraph({ spacing: { before: 200, after: 0 }, children: [] }));

    // Blok Untuk sesuai PDF referensi
    children.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [LABEL_W, COLON_W, REST_W],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              bodyCell(LABEL_W, "Untuk", { top: 0, bottom: 140 }),
              bodyCell(COLON_W, ":", { align: AlignmentType.CENTER, top: 0, bottom: 140 }),
              bodyCell(REST_W, singleFormat.untukLeadText, { top: 0, bottom: 140 }),
            ],
          }),
        ],
      })
    );

    children.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [LABEL_W, COLON_W, SUB_LABEL_W, SUB_COLON_W, SUB_VAL_W],
        rows: (
          [
            ["Hari/Tanggal", singleFormat.hariTanggalGabungan],
            ["Pukul", singleFormat.pukulText],
            ["Tempat", singleFormat.tempatText],
          ] as Array<[string, string]>
        ).map(
          ([lbl, val]) =>
            new TableRow({
              cantSplit: true,
              children: [
                bodyCell(LABEL_W, ""),
                bodyCell(COLON_W, ""),
                bodyCell(SUB_LABEL_W, lbl),
                bodyCell(SUB_COLON_W, ":", { align: AlignmentType.CENTER }),
                bodyCell(SUB_VAL_W, val),
              ],
            })
        ),
      })
    );

    // Kalimat Penutup sesuai PDF referensi
    children.push(
      new Paragraph({
        indent: { left: BODY_INDENT, right: BODY_INDENT },
        spacing: { before: 240, after: 360, line: 276 },
        children: [
          new TextRun({
            text: singleFormat.penutupText,
            font: FONT_FAMILY,
            size: 24, // 12pt
          }),
        ],
      })
    );

    children.push(buildSignatureTable(24, 1020));
  }

  // =========================================================================
  // LEMBAR 2..N: SPPD DICOPY SEBANYAK PEGAWAI YANG BERANGKAT
  // =========================================================================
  const postLampiranSplitIndex = children.length;
  const sppdItems = sppdList && sppdList.length > 0 ? sppdList : [sppd];

  const SPD_BODY_INDENT = 0;
  const SPD_BODY_W = CONTENT_WIDTH;
  const SPD_BORDER = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
  const SPD_CELL_BORDERS = {
    top: SPD_BORDER,
    bottom: SPD_BORDER,
    left: SPD_BORDER,
    right: SPD_BORDER,
  };

  const spdCell = (
    width: number,
    lines: string[],
    opts?: {
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      boldFirst?: boolean;
      columnSpan?: number;
      vCenter?: boolean;
      verticalMerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType];
      noTopBorder?: boolean;
      noBottomBorder?: boolean;
      marginTop?: number;
      marginBottom?: number;
      hanging?: boolean;
    }
  ) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      columnSpan: opts?.columnSpan,
      verticalMerge: opts?.verticalMerge,
      borders: {
        top: opts?.noTopBorder ? NO_BORDER : SPD_BORDER,
        bottom: opts?.noBottomBorder ? NO_BORDER : SPD_BORDER,
        left: SPD_BORDER,
        right: SPD_BORDER,
      },
      verticalAlign: opts?.vCenter ? VerticalAlign.CENTER : VerticalAlign.TOP,
      margins: {
        top: opts?.marginTop ?? 35,
        bottom: opts?.marginBottom ?? 35,
        left: 70,
        right: 70,
      },
      children: lines.map(
        (txt, idx) =>
          new Paragraph({
            alignment: opts?.align ?? AlignmentType.LEFT,
            indent: opts?.hanging ? { left: 260, hanging: 260 } : undefined,
            spacing: { before: idx > 0 ? 15 : 0, after: 0, line: 240 },
            children: [
              new TextRun({
                text: txt,
                font: FONT_FAMILY,
                size: 24, // Arial 12pt
                bold: Boolean(opts?.boldFirst && idx === 0),
              }),
            ],
          })
      ),
    });

  /** Membentuk sub-baris a/b/c agar selalu sejajar lurus kiri-kanan meski teks panjang membungkus. */
  const buildSpdSubRows = (
    num: string,
    items: Array<{ left: string; right: string; hanging?: boolean }>
  ): TableRow[] =>
    items.map((item, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === items.length - 1;
      const useHanging = item.hanging !== false;
      return new TableRow({
        cantSplit: true,
        children: [
          spdCell(SPD_COL_NO, isFirst ? [num] : [""], {
            align: AlignmentType.CENTER,
            vCenter: true,
            verticalMerge: isFirst ? VerticalMergeType.RESTART : VerticalMergeType.CONTINUE,
          }),
          spdCell(SPD_COL_LABEL, [item.left], {
            noTopBorder: !isFirst,
            noBottomBorder: !isLast,
            marginTop: isFirst ? 35 : 10,
            marginBottom: isLast ? 35 : 10,
            hanging: useHanging,
          }),
          spdCell(SPD_COL_VAL, [item.right], {
            columnSpan: 2,
            noTopBorder: !isFirst,
            noBottomBorder: !isLast,
            marginTop: isFirst ? 35 : 10,
            marginBottom: isLast ? 35 : 10,
            hanging: useHanging,
          }),
        ],
      });
    });

  const SPD_COL_NO = 480;
  const SPD_COL_LABEL = Math.round((SPD_BODY_W - SPD_COL_NO) * 0.44);
  const SPD_COL_VAL = SPD_BODY_W - SPD_COL_NO - SPD_COL_LABEL;
  const SPD_COL_TGL_LAHIR = Math.round(SPD_COL_VAL * 0.48);
  const SPD_COL_KET = SPD_COL_VAL - SPD_COL_TGL_LAHIR;

  // Header metadata kanan atas SPD
  const META_LEFT_SPACER = Math.round(SPD_BODY_W * 0.48);
  const META_LABEL_W = 1480;
  const META_COLON_W = 220;
  const META_VAL_W = SPD_BODY_W - META_LEFT_SPACER - META_LABEL_W - META_COLON_W;
  const SPD_SIG_SPACER = Math.round(CONTENT_WIDTH * 0.48);
  const SPD_SIG_W = CONTENT_WIDTH - SPD_SIG_SPACER;

  sppdItems.forEach((sppdItem, sppdIdx) => {
    if (sppdIdx > 0 || !isLampiranMode) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    children.push(buildKopTable());

    children.push(new Paragraph({ spacing: { before: 70, after: 0 }, children: [] }));
    children.push(
      new Table({
        width: { size: SPD_BODY_W, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [META_LEFT_SPACER, META_LABEL_W, META_COLON_W, META_VAL_W],
        rows: (
          [
            ["Lembar ke", sppdItem.lembarKe],
            ["Kode No", sppdItem.kodeNo || ""],
            ["Nomor", sppdItem.nomor],
          ] as Array<[string, string]>
        ).map(
          ([lbl, val]) =>
            new TableRow({
              cantSplit: true,
              children: [
                bodyCell(META_LEFT_SPACER, "", { size: 24, top: 5, bottom: 5 }),
                bodyCell(META_LABEL_W, lbl, { size: 24, top: 5, bottom: 5 }),
                bodyCell(META_COLON_W, ":", { size: 24, align: AlignmentType.CENTER, top: 5, bottom: 5 }),
                bodyCell(META_VAL_W, val, { size: 24, top: 5, bottom: 5 }),
              ],
            })
        ),
      })
    );

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 90, after: 90 },
        children: [
          new TextRun({
            text: "SURAT PERINTAH PERJALANAN DINAS",
            font: FONT_FAMILY,
            size: 24, // Arial 12pt bold
            bold: true,
            underline: { type: UnderlineType.SINGLE },
          }),
        ],
      })
    );

    const pengikutParagraphs: Paragraph[] =
      sppdItem.pengikut.length === 0
        ? [
            new Paragraph({
              spacing: { before: 0, after: 0, line: 240 },
              children: [new TextRun({ text: "1. -", font: FONT_FAMILY, size: 24 })],
            }),
          ]
        : sppdItem.pengikut.map((p, i) => {
            const runs: TextRun[] = [
              new TextRun({ text: `${i + 1}. ${p.nama}`, font: FONT_FAMILY, size: 24 }),
            ];
            if (p.hasValidNip) {
              runs.push(
                new TextRun({
                  text: `NIP. ${p.nipFormatted}`,
                  font: FONT_FAMILY,
                  size: 24,
                  break: 1,
                })
              );
            }
            return new Paragraph({
              indent: { left: 280, hanging: 280 },
              spacing: { before: i > 0 ? 20 : 0, after: 0, line: 240 },
              children: runs,
            });
          });

    const spdRows: TableRow[] = [
      new TableRow({
        cantSplit: true,
        children: [
          spdCell(SPD_COL_NO, ["1"], { align: AlignmentType.CENTER, vCenter: true }),
          spdCell(SPD_COL_LABEL, ["Pejabat berwenang yang memberi perintah"]),
          spdCell(SPD_COL_VAL, [sppdItem.pejabatPerintah], { columnSpan: 2 }),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          spdCell(SPD_COL_NO, ["2"], { align: AlignmentType.CENTER, vCenter: true }),
          spdCell(SPD_COL_LABEL, ["Nama/NIP pegawai yang melaksanakan perjalanan dinas"]),
          spdCell(
            SPD_COL_VAL,
            sppdItem.pelaksana.hasValidNip
              ? [sppdItem.pelaksana.nama, `NIP. ${sppdItem.pelaksana.nipFormatted}`]
              : [sppdItem.pelaksana.nama],
            { columnSpan: 2 }
          ),
        ],
      }),
      ...buildSpdSubRows("3", [
        { left: "a. Pangkat dan Golongan", right: `a. ${sppdItem.pelaksana.pangkatGol}` },
        { left: "b. Jabatan", right: `b. ${sppdItem.pelaksana.jabatan}` },
        { left: "c. Tingkat biaya perjalanan dinas", right: `c. ${sppdItem.tingkatBiaya}` },
      ]),
      new TableRow({
        cantSplit: true,
        children: [
          spdCell(SPD_COL_NO, ["4"], { align: AlignmentType.CENTER, vCenter: true }),
          spdCell(SPD_COL_LABEL, ["Maksud perjalanan dinas"]),
          spdCell(SPD_COL_VAL, [sppdItem.maksud], { columnSpan: 2 }),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          spdCell(SPD_COL_NO, ["5"], { align: AlignmentType.CENTER, vCenter: true }),
          spdCell(SPD_COL_LABEL, ["Alat angkut yang dipergunakan"]),
          spdCell(SPD_COL_VAL, [sppdItem.alatAngkut], { columnSpan: 2 }),
        ],
      }),
      ...buildSpdSubRows("6", [
        { left: "a. Tempat berangkat", right: `a. ${sppdItem.tempatBerangkat}` },
        { left: "b. Tempat tujuan", right: `b. ${sppdItem.tempatTujuan}` },
      ]),
      ...buildSpdSubRows("7", [
        { left: "a. Lamanya perjalanan dinas", right: `a. ${sppdItem.lamanya}` },
        { left: "b. Tanggal berangkat", right: `b. ${sppdItem.tglBerangkat}` },
        { left: "c. Tanggal harus kembali", right: `c. ${sppdItem.tglKembali}` },
      ]),
      new TableRow({
        cantSplit: true,
        children: [
          spdCell(SPD_COL_NO, ["8"], { align: AlignmentType.CENTER, vCenter: true }),
          spdCell(SPD_COL_LABEL, ["Pengikut: Nama"]),
          spdCell(SPD_COL_TGL_LAHIR, ["Tanggal Lahir"]),
          spdCell(SPD_COL_KET, ["Keterangan"]),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          spdCell(SPD_COL_NO, [""]),
          new TableCell({
            width: { size: SPD_COL_LABEL, type: WidthType.DXA },
            borders: SPD_CELL_BORDERS,
            verticalAlign: VerticalAlign.TOP,
            margins: { top: 35, bottom: 35, left: 70, right: 70 },
            children: pengikutParagraphs,
          }),
          spdCell(SPD_COL_TGL_LAHIR, ["-"]),
          spdCell(SPD_COL_KET, ["-"]),
        ],
      }),
      ...buildSpdSubRows("9", [
        { left: "Pembebanan anggaran", right: "", hanging: false },
        { left: "a. Instansi", right: `a. ${sppdItem.instansiAnggaran}` },
        { left: "b. Akun", right: `b. ${sppdItem.kodeRekening}` },
      ]),
      new TableRow({
        cantSplit: true,
        children: [
          spdCell(SPD_COL_NO, ["10"], { align: AlignmentType.CENTER, vCenter: true }),
          spdCell(SPD_COL_LABEL, ["Keterangan Lain-lain"]),
          spdCell(SPD_COL_VAL, [sppdItem.keteranganLain], { columnSpan: 2 }),
        ],
      }),
    ];

    children.push(
      new Table({
        width: { size: SPD_BODY_W, type: WidthType.DXA },
        indent: { size: SPD_BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: [SPD_COL_NO, SPD_COL_LABEL, SPD_COL_TGL_LAHIR, SPD_COL_KET],
        rows: spdRows,
      })
    );

    children.push(new Paragraph({ spacing: { before: 120, after: 0 }, children: [] }));

    // Tanda tangan SPPD
  children.push(
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      columnWidths: [SPD_SIG_SPACER, SPD_SIG_W],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({ width: { size: SPD_SIG_SPACER, type: WidthType.DXA }, borders: NO_BORDERS, children: [new Paragraph({ children: [] })] }),
            new TableCell({
              width: { size: SPD_SIG_W, type: WidthType.DXA },
              borders: NO_BORDERS,
              children: [
                new Table({
                  width: { size: SPD_SIG_W - (tandaTangan.prefix ? 460 : 0), type: WidthType.DXA },
                  indent: tandaTangan.prefix ? { size: 460, type: WidthType.DXA } : undefined,
                  layout: TableLayoutType.FIXED,
                  borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
                  columnWidths: [1680, 220, SPD_SIG_W - (tandaTangan.prefix ? 460 : 0) - 1900],
                  rows: [
                    new TableRow({
                      cantSplit: true,
                      children: [
                        bodyCell(1680, "Dikeluarkan di", { size: 24, top: 0, bottom: 5 }),
                        bodyCell(220, ":", { size: 24, align: AlignmentType.CENTER, top: 0, bottom: 5 }),
                        bodyCell(SPD_SIG_W - (tandaTangan.prefix ? 460 : 0) - 1900, tandaTangan.tempat, { size: 24, top: 0, bottom: 5 }),
                      ],
                    }),
                    new TableRow({
                      cantSplit: true,
                      children: [
                        bodyCell(1680, "Tanggal", { size: 24, top: 0, bottom: 25 }),
                        bodyCell(220, ":", { size: 24, align: AlignmentType.CENTER, top: 0, bottom: 25 }),
                        bodyCell(SPD_SIG_W - (tandaTangan.prefix ? 460 : 0) - 1900, tandaTangan.tanggal, { size: 24, top: 0, bottom: 25 }),
                      ],
                    }),
                  ],
                }),
                ...buildSignatoryJabatanParagraphs(24, 560),
                new Paragraph({
                  indent: tandaTangan.prefix ? { left: 460 } : undefined,
                  spacing: { before: 0, after: 10 },
                  children: [new TextRun({ text: tandaTangan.nama, font: FONT_FAMILY, size: 24 })],
                }),
                ...(tandaTangan.pangkatGol
                  ? [
                      new Paragraph({
                        indent: tandaTangan.prefix ? { left: 460 } : undefined,
                        spacing: { before: 0, after: 10 },
                        children: [new TextRun({ text: tandaTangan.pangkatGol, font: FONT_FAMILY, size: 24 })],
                      }),
                    ]
                  : []),
                ...(tandaTangan.nipText
                  ? [
                      new Paragraph({
                        indent: tandaTangan.prefix ? { left: 460 } : undefined,
                        spacing: { before: 0, after: 0 },
                        children: [new TextRun({ text: tandaTangan.nipText, font: FONT_FAMILY, size: 24 })],
                      }),
                    ]
                  : []),
              ],
            }),
          ],
        }),
      ],
    })
  );
  });

  // =========================================================================
  // LEMBAR 3: LAPORAN HASIL KUNJUNGAN KERJA / PERJALANAN DINAS (1 STAFF)
  // =========================================================================
  children.push(new Paragraph({ children: [new PageBreak()] }));
  children.push(buildKopTable());

  const LAP_INDENT = 240;
  const LAP_W = CONTENT_WIDTH - LAP_INDENT * 2;
  const LAP_LABEL_W = 2900;
  const LAP_COLON_W = 260;
  const LAP_VAL_W = LAP_W - LAP_LABEL_W - LAP_COLON_W;
  const pelapor = sppd.pelaksana;

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 280 },
      children: [
        new TextRun({
          text: "LAPORAN HASIL KUNJUNGAN KERJA / PERJALANAN DINAS",
          font: FONT_FAMILY,
          size: 24, // 12pt bold
          bold: true,
        }),
      ],
    })
  );

  const saranText = laporan.saran
    ? laporan.catatanTambahan
      ? `${laporan.saran}\n${laporan.catatanTambahan}`
      : laporan.saran
    : laporan.catatanTambahan || "-";

  const lapMultiLineCell = (width: number, lines: string[], align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: NO_BORDERS,
      verticalAlign: VerticalAlign.TOP,
      margins: { top: 20, bottom: 20, left: 0, right: 0 },
      children: lines.map(
        (txt, idx) =>
          new Paragraph({
            alignment: align,
            spacing: { before: 0, after: idx < lines.length - 1 ? 10 : 0, line: 270 },
            children: [
              new TextRun({
                text: txt,
                font: FONT_FAMILY,
                size: 24,
              }),
            ],
          })
      ),
    });

  const lapRows: Array<{ label: string; lines: string[]; justify?: boolean }> = [
    {
      label: "Nama",
      lines: pelapor.hasValidNip ? [pelapor.nama, `NIP. ${pelapor.nipFormatted}`] : [pelapor.nama],
    },
    { label: "Pangkat /Golongan", lines: [pelapor.pangkatGol || "-"] },
    { label: "Jabatan", lines: [pelapor.jabatan || "-"] },
    { label: "Kantor/Satuan kerja", lines: ["Dinas Komunikasi dan Informatika Kabupaten Jember"] },
    { label: "Tempat tujuan", lines: [laporan.tempat || "-"] },
    { label: "Maksud perjalanan", lines: [singleFormat.untukLeadText], justify: true },
    { label: "Lama perjalanan dinas", lines: [sppd.lamanya || "-"] },
    { label: "Hasil kunjungan", lines: (laporan.hasilKunjungan || "-").split(/\r?\n/), justify: true },
    { label: "Permasalahan", lines: (laporan.permasalahan || "-").split(/\r?\n/), justify: true },
    { label: "Penyelesaian", lines: (laporan.penyelesaian || "-").split(/\r?\n/), justify: true },
    { label: "Saran-Saran", lines: saranText.split(/\r?\n/), justify: true },
  ];

  children.push(
    new Table({
      width: { size: LAP_W, type: WidthType.DXA },
      indent: { size: LAP_INDENT, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      columnWidths: [LAP_LABEL_W, LAP_COLON_W, LAP_VAL_W],
      rows: lapRows.map(
        (row) =>
          new TableRow({
            cantSplit: true,
            children: [
              lapMultiLineCell(LAP_LABEL_W, [row.label]),
              lapMultiLineCell(LAP_COLON_W, [":"], AlignmentType.CENTER),
              lapMultiLineCell(
                LAP_VAL_W,
                row.lines,
                row.justify ? AlignmentType.BOTH : AlignmentType.LEFT
              ),
            ],
          })
      ),
    })
  );

  // Tanda tangan Pelapor (1 Staff)
  children.push(new Paragraph({ spacing: { before: 320, after: 0 }, children: [] }));
  children.push(
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      columnWidths: [SPD_SIG_SPACER, SPD_SIG_W],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({ width: { size: SPD_SIG_SPACER, type: WidthType.DXA }, borders: NO_BORDERS, children: [new Paragraph({ children: [] })] }),
            new TableCell({
              width: { size: SPD_SIG_W, type: WidthType.DXA },
              borders: NO_BORDERS,
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 10 },
                  children: [new TextRun({ text: `${tandaTangan.tempat}, ${laporan.tanggal}`, font: FONT_FAMILY, size: 24 })],
                }),
                new Paragraph({
                  spacing: { before: 0, after: 960 },
                  children: [new TextRun({ text: "Yang Melaporkan,", font: FONT_FAMILY, size: 24 })],
                }),
                new Paragraph({
                  spacing: { before: 0, after: 10 },
                  children: [new TextRun({ text: pelapor.nama, font: FONT_FAMILY, size: 24 })],
                }),
                ...(pelapor.hasValidNip
                  ? [
                      new Paragraph({
                        spacing: { before: 0, after: 0 },
                        children: [new TextRun({ text: `NIP. ${pelapor.nipFormatted}`, font: FONT_FAMILY, size: 24 })],
                      }),
                    ]
                  : []),
              ],
            }),
          ],
        }),
      ],
    })
  );

  const portraitPageProps = {
    page: {
      size: {
        width: 11906, // A4 width (210mm)
        height: 16838, // A4 height (297mm)
      },
      margin: {
        top: 420,
        bottom: 420,
        left: PAGE_MARGIN_X,
        right: PAGE_MARGIN_X,
      },
    },
  };

  const suratTugasOnlyChildren = children.slice(0, postLampiranSplitIndex);
  const postLampiranChildren = children.slice(postLampiranSplitIndex);

  const sections: DocxSectionSpec[] =
    isLampiranMode && lampiranChildren.length > 0
      ? [
          {
            properties: portraitPageProps,
            children: suratTugasOnlyChildren,
          },
          {
            properties: {
              page: {
                size: {
                  // library docx otomatis menukar width/height saat orientation LANDSCAPE
                  width: 11906,
                  height: 16838,
                  orientation: PageOrientation.LANDSCAPE,
                },
                margin: {
                  top: 480,
                  bottom: 480,
                  left: PAGE_MARGIN_X,
                  right: PAGE_MARGIN_X,
                },
              },
            },
            children: lampiranChildren,
          },
          {
            properties: portraitPageProps,
            children: postLampiranChildren,
          },
        ]
      : [
          {
            properties: portraitPageProps,
            children,
          },
        ];

  return { sections, filenameBase };
}

/**
 * Membangun file Word (.docx) Surat Tugas langsung dari struktur data kode
 * tanpa membutuhkan upload template .docx dari pengguna.
 */
export async function generateSuratTugasDocx(
  structure: SuratTugasStructure,
  options?: { save?: boolean }
): Promise<{ blob: Blob; filename: string }> {
  const { sections, filenameBase } = await buildSuratTugasDocxSections(structure);
  const doc = new Document({
    sections: sections as Array<{ properties: any; children: Array<Paragraph | Table> }>,
  });

  const blob = await Packer.toBlob(doc);
  const filename = `${filenameBase}.docx`;

  if (options?.save !== false) {
    saveAs(blob, filename);
  }

  return { blob, filename };
}

/**
 * Membangun 4 halaman Portrait Word (.docx) untuk perjalanan dinas Kepala Dinas:
 * 1) Nota Dinas (Kop Diskominfo, TTD Kadis, Paraf Hierarki)
 * 2) Surat Tugas Biasa (Kop Setda, 1 orang Kadis, Tembusan Pj. Sekda)
 * 3) Surat Tugas Paraf Koordinasi (Kop Setda, 1 orang Kadis, Paraf Koordinasi + Tembusan)
 * 4) SPD Kadis Lembar Depan (Kop Setda, Asisten Administrasi Umum)
 */
async function buildKadisPacketDocxChildren(
  bundle: SuratTugasPacketBundle
): Promise<Array<Paragraph | Table>> {
  const ks = bundle.kadisStructure!;
  const nd = bundle.notaDinas!;
  const sppd = ks.sppd;
  const kadisRow = ks.pegawai[0];

  const PAGE_MARGIN_X = 640;
  const CONTENT_WIDTH = 11906 - PAGE_MARGIN_X * 2; // 10626 twips
  const BODY_INDENT = 240;
  const BODY_W = CONTENT_WIDTH - BODY_INDENT * 2; // 10146 twips
  const LOGO_COL_WIDTH = 1220;
  const KOP_TEXT_WIDTH = CONTENT_WIDTH - LOGO_COL_WIDTH;

  const parsedLogo = parseDataUrlToImageBytes(ks.logoSrc);
  const logoDims = parsedLogo ? await measureLogoSize(ks.logoSrc, 72, 86) : null;

  const kopBottomBorder = { style: BorderStyle.SINGLE, size: 24, color: "000000" };
  const kopCellBorders = { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: kopBottomBorder };

  const buildKop = (kopCfg: KopConfig) => {
    const logoChildren: Paragraph[] =
      parsedLogo && logoDims
        ? [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 0 },
              children: [
                new ImageRun({
                  data: parsedLogo.bytes,
                  type: parsedLogo.type,
                  transformation: { width: logoDims.width, height: logoDims.height },
                }),
              ],
            }),
          ]
        : [new Paragraph({ children: [] })];

    const textParas: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: [new TextRun({ text: kopCfg.line1, font: FONT_FAMILY, size: 28 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: [new TextRun({ text: kopCfg.line2, font: FONT_FAMILY, size: 40, bold: true })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 15 },
        children: [new TextRun({ text: kopCfg.line3, font: FONT_FAMILY, size: 24 })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: kopCfg.line5 ? 15 : 0 },
        children: [
          new TextRun({ text: kopCfg.line4, font: FONT_FAMILY, size: 24 }),
          ...(kopCfg.line4Email
            ? [
                new TextRun({
                  text: kopCfg.line4Email,
                  font: FONT_FAMILY,
                  size: 24,
                  color: "0563C1",
                  underline: { type: UnderlineType.SINGLE },
                }),
              ]
            : []),
        ],
      }),
    ];

    if (kopCfg.line5) {
      textParas.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [
            new TextRun({
              text: kopCfg.line5,
              font: FONT_FAMILY,
              size: 24,
              color: "0563C1",
              underline: { type: UnderlineType.SINGLE },
            }),
          ],
        })
      );
    }

    return new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: {
        top: NO_BORDER,
        left: NO_BORDER,
        right: NO_BORDER,
        insideHorizontal: NO_BORDER,
        insideVertical: NO_BORDER,
        bottom: kopBottomBorder,
      },
      columnWidths: [LOGO_COL_WIDTH, KOP_TEXT_WIDTH],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: LOGO_COL_WIDTH, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              borders: kopCellBorders,
              margins: { top: 0, bottom: 90, left: 0, right: 60 },
              children: logoChildren,
            }),
            new TableCell({
              width: { size: KOP_TEXT_WIDTH, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              borders: kopCellBorders,
              margins: { top: 0, bottom: 90, left: 20, right: 0 },
              children: textParas,
            }),
          ],
        }),
      ],
    });
  };

  const bCell = (
    width: number,
    text: string,
    opts?: {
      bold?: boolean;
      underline?: boolean;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      top?: number;
      bottom?: number;
      left?: number;
      right?: number;
      borders?: Record<string, any>;
    }
  ) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: opts?.borders ?? NO_BORDERS,
      margins: {
        top: opts?.top ?? 15,
        bottom: opts?.bottom ?? 15,
        left: opts?.left ?? 0,
        right: opts?.right ?? 0,
      },
      children: [
        new Paragraph({
          alignment: opts?.align ?? AlignmentType.LEFT,
          spacing: { before: 0, after: 0, line: 276 },
          children: [
            new TextRun({
              text,
              font: FONT_FAMILY,
              size: 24,
              bold: opts?.bold ?? false,
              underline: opts?.underline ? { type: UnderlineType.SINGLE } : undefined,
            }),
          ],
        }),
      ],
    });

  const SOLID_BORDER = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
  const SOLID_BORDERS = { top: SOLID_BORDER, bottom: SOLID_BORDER, left: SOLID_BORDER, right: SOLID_BORDER };
  const ND_BOTTOM_BORDER = { style: BorderStyle.SINGLE, size: 12, color: "000000" };

  const out: Array<Paragraph | Table> = [];

  // ============ PAGE 1: NOTA DINAS (Kop Diskominfo) ============
  out.push(buildKop(KOP_VARIANTS.diskominfo));
  out.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 220 },
      children: [new TextRun({ text: "NOTA DINAS", font: FONT_FAMILY, size: 24, bold: true })],
    })
  );

  const ND_L = 1480;
  const ND_C = 260;
  const ND_V = BODY_W - ND_L - ND_C;
  const ndMetaRows: Array<[string, string]> = [
    ["Yth", nd.yth],
    ["Dari", nd.dari],
    ["Tembusan", nd.tembusan],
    ["Tanggal", nd.tanggal],
    ["Nomor", nd.nomor],
    ["Sifat", nd.sifat],
    ["Lampiran", nd.lampiran],
    ["Hal", nd.hal],
  ];
  out.push(
    new Table({
      width: { size: BODY_W, type: WidthType.DXA },
      indent: { size: BODY_INDENT, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      columnWidths: [ND_L, ND_C, ND_V],
      rows: ndMetaRows.map(([lbl, val], idx) => {
        const isLast = idx === ndMetaRows.length - 1;
        const bdr = isLast ? { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: ND_BOTTOM_BORDER } : NO_BORDERS;
        const bPad = isLast ? 100 : 12;
        return new TableRow({
          cantSplit: true,
          children: [
            bCell(ND_L, lbl, { borders: bdr, top: 12, bottom: bPad }),
            bCell(ND_C, ":", { align: AlignmentType.CENTER, borders: bdr, top: 12, bottom: bPad }),
            bCell(ND_V, val, { borders: bdr, top: 12, bottom: bPad }),
          ],
        });
      }),
    })
  );

  out.push(
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      indent: { left: BODY_INDENT, right: BODY_INDENT, firstLine: 720 },
      spacing: { before: 320, after: 180, line: 320 },
      children: [new TextRun({ text: nd.paragraf1, font: FONT_FAMILY, size: 24 })],
    }),
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      indent: { left: BODY_INDENT, right: BODY_INDENT, firstLine: 720 },
      spacing: { before: 0, after: 200, line: 320 },
      children: [new TextRun({ text: nd.paragraf2, font: FONT_FAMILY, size: 24 })],
    }),
    new Paragraph({
      indent: { left: BODY_INDENT, right: BODY_INDENT, firstLine: 720 },
      spacing: { before: 0, after: 520, line: 320 },
      children: [new TextRun({ text: nd.paragraf3, font: FONT_FAMILY, size: 24 })],
    })
  );

  const ND_SIG_SPACER = Math.round(BODY_W * 0.56);
  const ND_SIG_W = BODY_W - ND_SIG_SPACER;
  out.push(
    new Table({
      width: { size: BODY_W, type: WidthType.DXA },
      indent: { size: BODY_INDENT, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      columnWidths: [ND_SIG_SPACER, ND_SIG_W],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({ width: { size: ND_SIG_SPACER, type: WidthType.DXA }, borders: NO_BORDERS, children: [new Paragraph({ children: [] })] }),
            new TableCell({
              width: { size: ND_SIG_W, type: WidthType.DXA },
              borders: NO_BORDERS,
              children: [
                new Paragraph({ spacing: { before: 0, after: 980 }, children: [new TextRun({ text: nd.penandatanganJabatan, font: FONT_FAMILY, size: 24 })] }),
                new Paragraph({ spacing: { before: 0, after: 15 }, children: [new TextRun({ text: nd.penandatanganNama, font: FONT_FAMILY, size: 24 })] }),
                new Paragraph({ spacing: { before: 0, after: 15 }, children: [new TextRun({ text: nd.penandatanganPangkatGol, font: FONT_FAMILY, size: 24 })] }),
                new Paragraph({ spacing: { before: 0, after: 0 }, children: [new TextRun({ text: nd.penandatanganNip, font: FONT_FAMILY, size: 24 })] }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  out.push(new Paragraph({ spacing: { before: 340, after: 0 }, children: [] }));
  out.push(
    new Table({
      width: { size: 4200, type: WidthType.DXA },
      indent: { size: BODY_INDENT, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [2940, 1260],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              columnSpan: 2,
              width: { size: 4200, type: WidthType.DXA },
              borders: SOLID_BORDERS,
              margins: { top: 110, bottom: 110, left: 100, right: 100 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 0 },
                  children: [new TextRun({ text: "PARAF HIERARKI", font: FONT_FAMILY, size: 22 })],
                }),
              ],
            }),
          ],
        }),
        ...nd.parafHierarki.map(
          (lbl) =>
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: 2940, type: WidthType.DXA },
                  borders: SOLID_BORDERS,
                  verticalAlign: VerticalAlign.CENTER,
                  margins: { top: 110, bottom: 110, left: 100, right: 100 },
                  children: [
                    new Paragraph({
                      spacing: { before: 0, after: 0 },
                      children: [new TextRun({ text: lbl, font: FONT_FAMILY, size: 22 })],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 1260, type: WidthType.DXA },
                  borders: SOLID_BORDERS,
                  margins: { top: 110, bottom: 110, left: 100, right: 100 },
                  children: [new Paragraph({ children: [] })],
                }),
              ],
            })
        ),
      ],
    })
  );

  // ============ HELPER SURAT TUGAS KADIS (PAGE 2 & PAGE 3) ============
  const pushKadisSuratTugas = (includeParafKoordinasi: boolean) => {
    out.push(new Paragraph({ children: [new PageBreak()] }));
    out.push(buildKop(KOP_VARIANTS.sekda));
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 220, after: 40 },
        children: [new TextRun({ text: "SURAT TUGAS", font: FONT_FAMILY, size: 24, bold: true })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 220 },
        children: [new TextRun({ text: `Nomor : ${ks.noSuratFormatted}`, font: FONT_FAMILY, size: 24 })],
      })
    );

    const ST_L = 1120;
    const ST_C = 280;
    const ST_SUB_L = 1800;
    const ST_SUB_C = 240;
    const ST_REST = BODY_W - ST_L - ST_C;
    const ST_SUB_V = ST_REST - ST_SUB_L - ST_SUB_C;

    if (ks.singleFormat.dasarText) {
      out.push(
        new Table({
          width: { size: BODY_W, type: WidthType.DXA },
          indent: { size: BODY_INDENT, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
          columnWidths: [ST_L, ST_C, ST_REST],
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                bCell(ST_L, "Dasar", { bottom: 180 }),
                bCell(ST_C, ":", { align: AlignmentType.CENTER, bottom: 180 }),
                bCell(ST_REST, ks.singleFormat.dasarText, { bottom: 180 }),
              ],
            }),
          ],
        })
      );
    }

    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 80, after: 200 },
        children: [new TextRun({ text: "MEMERINTAHKAN :", font: FONT_FAMILY, size: 24, bold: true })],
      })
    );

    out.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [ST_L, ST_C, ST_SUB_L, ST_SUB_C, ST_SUB_V],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              bCell(ST_L, "Kepada"),
              bCell(ST_C, ":", { align: AlignmentType.CENTER }),
              bCell(ST_SUB_L, ""),
              bCell(ST_SUB_C, ""),
              bCell(ST_SUB_V, ""),
            ],
          }),
          ...(
            [
              ["Nama", kadisRow.nama],
              ["Pangkat/Gol", kadisRow.pangkatGol],
              ["NIP", kadisRow.nipFormatted],
              ["Jabatan", kadisRow.jabatan],
            ] as Array<[string, string]>
          ).map(
            ([lbl, val]) =>
              new TableRow({
                cantSplit: true,
                children: [
                  bCell(ST_L, ""),
                  bCell(ST_C, ""),
                  bCell(ST_SUB_L, lbl),
                  bCell(ST_SUB_C, ":", { align: AlignmentType.CENTER }),
                  bCell(ST_SUB_V, val),
                ],
              })
          ),
        ],
      })
    );

    out.push(new Paragraph({ spacing: { before: 160, after: 0 }, children: [] }));

    out.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [ST_L, ST_C, ST_REST],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              bCell(ST_L, "Untuk", { bottom: 140 }),
              bCell(ST_C, ":", { align: AlignmentType.CENTER, bottom: 140 }),
              bCell(ST_REST, ks.singleFormat.untukLeadText, { bottom: 140 }),
            ],
          }),
        ],
      }),
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [ST_L, ST_C, ST_SUB_L, ST_SUB_C, ST_SUB_V],
        rows: (
          [
            ["Hari / Tanggal", ks.singleFormat.hariTanggalGabungan],
            ["Pukul", ks.singleFormat.pukulText],
            ["Tempat", ks.singleFormat.tempatText],
          ] as Array<[string, string]>
        ).map(
          ([lbl, val]) =>
            new TableRow({
              cantSplit: true,
              children: [
                bCell(ST_L, ""),
                bCell(ST_C, ""),
                bCell(ST_SUB_L, lbl),
                bCell(ST_SUB_C, ":", { align: AlignmentType.CENTER }),
                bCell(ST_SUB_V, val),
              ],
            })
        ),
      })
    );

    out.push(
      new Paragraph({
        indent: { left: BODY_INDENT, right: BODY_INDENT },
        spacing: { before: 260, after: 400 },
        children: [new TextRun({ text: ks.singleFormat.penutupText, font: FONT_FAMILY, size: 24 })],
      })
    );

    const LEFT_COL_W = Math.round(BODY_W * 0.52);
    const RIGHT_COL_W = BODY_W - LEFT_COL_W;
    const leftChildren: Array<Paragraph | Table> = [];
    if (includeParafKoordinasi) {
      leftChildren.push(
        new Table({
          width: { size: 3300, type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          columnWidths: [2440, 860],
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  columnSpan: 2,
                  width: { size: 3300, type: WidthType.DXA },
                  borders: SOLID_BORDERS,
                  margins: { top: 70, bottom: 70, left: 90, right: 90 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 0 },
                      children: [new TextRun({ text: "Paraf Koordinasi", font: FONT_FAMILY, size: 24 })],
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: 2440, type: WidthType.DXA },
                  borders: SOLID_BORDERS,
                  margins: { top: 90, bottom: 90, left: 90, right: 90 },
                  children: [
                    new Paragraph({
                      spacing: { before: 0, after: 0 },
                      children: [new TextRun({ text: "Kadis Kominfo", font: FONT_FAMILY, size: 24 })],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 860, type: WidthType.DXA },
                  borders: SOLID_BORDERS,
                  margins: { top: 90, bottom: 90, left: 90, right: 90 },
                  children: [new Paragraph({ children: [] })],
                }),
              ],
            }),
          ],
        })
      );
      leftChildren.push(new Paragraph({ spacing: { before: 160, after: 0 }, children: [] }));
    }
    leftChildren.push(
      new Paragraph({ spacing: { before: 0, after: 15 }, children: [new TextRun({ text: "Tembusan :", font: FONT_FAMILY, size: 24 })] }),
      new Paragraph({ spacing: { before: 0, after: 0 }, children: [new TextRun({ text: "Pj. Sekretaris Daerah", font: FONT_FAMILY, size: 24 })] })
    );

    const tt = ks.tandaTangan;
    out.push(
      new Table({
        width: { size: BODY_W, type: WidthType.DXA },
        indent: { size: BODY_INDENT, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
        columnWidths: [LEFT_COL_W, RIGHT_COL_W],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: LEFT_COL_W, type: WidthType.DXA },
                verticalAlign: VerticalAlign.BOTTOM,
                borders: NO_BORDERS,
                children: leftChildren,
              }),
              new TableCell({
                width: { size: RIGHT_COL_W, type: WidthType.DXA },
                borders: NO_BORDERS,
                children: [
                  new Paragraph({
                    indent: { left: 460 },
                    spacing: { before: 0, after: 15 },
                    children: [new TextRun({ text: `${tt.tempat}, ${tt.tanggal}`, font: FONT_FAMILY, size: 24 })],
                  }),
                  new Paragraph({
                    indent: { left: 460, hanging: 460 },
                    spacing: { before: 0, after: 15 },
                    children: [new TextRun({ text: "an.\tSekretaris Daerah", font: FONT_FAMILY, size: 24 })],
                  }),
                  new Paragraph({
                    indent: { left: 460 },
                    spacing: { before: 0, after: 940 },
                    children: [new TextRun({ text: "Asisten Administrasi Umum", font: FONT_FAMILY, size: 24 })],
                  }),
                  new Paragraph({
                    indent: { left: 460 },
                    spacing: { before: 0, after: 15 },
                    children: [new TextRun({ text: tt.nama, font: FONT_FAMILY, size: 24 })],
                  }),
                  new Paragraph({
                    indent: { left: 460 },
                    spacing: { before: 0, after: 15 },
                    children: [new TextRun({ text: tt.pangkatGol, font: FONT_FAMILY, size: 24 })],
                  }),
                  new Paragraph({
                    indent: { left: 460 },
                    spacing: { before: 0, after: 0 },
                    children: [new TextRun({ text: tt.nipText, font: FONT_FAMILY, size: 24 })],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  };

  // Page 2: ST Biasa (tanpa Paraf Koordinasi)
  pushKadisSuratTugas(false);
  // Page 3: ST dengan Paraf Koordinasi
  pushKadisSuratTugas(true);

  // ============ PAGE 4: SPD KADIS (Kop Setda) ============
  out.push(new Paragraph({ children: [new PageBreak()] }));
  out.push(buildKop(KOP_VARIANTS.sekda));

  const META_SPACER = Math.round(CONTENT_WIDTH * 0.45);
  const META_LBL = 1520;
  const META_COL = 240;
  const META_VAL = CONTENT_WIDTH - META_SPACER - META_LBL - META_COL;
  out.push(
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      columnWidths: [META_SPACER, META_LBL, META_COL, META_VAL],
      rows: [
        ["Lembar ke", sppd.lembarKe],
        ["Kode No", sppd.kodeNo || ""],
        ["Nomor", sppd.nomor],
      ].map(
        ([lbl, val]) =>
          new TableRow({
            cantSplit: true,
            children: [
              bCell(META_SPACER, "", { top: 8, bottom: 8 }),
              bCell(META_LBL, lbl, { top: 8, bottom: 8 }),
              bCell(META_COL, ":", { align: AlignmentType.CENTER, top: 8, bottom: 8 }),
              bCell(META_VAL, val, { top: 8, bottom: 8 }),
            ],
          })
      ),
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 120 },
      children: [
        new TextRun({
          text: sppd.spdTitle || "SURAT PERINTAH PERJALANAN DINAS (SPD)",
          font: FONT_FAMILY,
          size: 24,
          bold: true,
          underline: { type: UnderlineType.SINGLE },
        }),
      ],
    })
  );

  const C_NO = 520;
  const C_LABEL = 4360;
  const C_MID = 2820;
  const C_RIGHT = CONTENT_WIDTH - C_NO - C_LABEL - C_MID;
  const C_VAL = C_MID + C_RIGHT;
  const SPD_NO_TOP = { top: NO_BORDER, bottom: SOLID_BORDER, left: SOLID_BORDER, right: SOLID_BORDER };
  const SPD_NO_BOT = { top: SOLID_BORDER, bottom: NO_BORDER, left: SOLID_BORDER, right: SOLID_BORDER };
  const SPD_MID_Y = { top: NO_BORDER, bottom: NO_BORDER, left: SOLID_BORDER, right: SOLID_BORDER };

  const spdCell = (
    width: number,
    lines: string[],
    opts?: {
      colSpan?: number;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      vCenter?: boolean;
      verticalMerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType];
      borders?: Record<string, any>;
      hanging?: boolean;
      top?: number;
      bottom?: number;
    }
  ) =>
    new TableCell({
      columnSpan: opts?.colSpan,
      verticalMerge: opts?.verticalMerge,
      width: { size: width, type: WidthType.DXA },
      borders: opts?.borders ?? SOLID_BORDERS,
      verticalAlign: opts?.vCenter ? VerticalAlign.CENTER : VerticalAlign.TOP,
      margins: { top: opts?.top ?? 40, bottom: opts?.bottom ?? 40, left: 85, right: 85 },
      children: lines.map(
        (txt, i) =>
          new Paragraph({
            alignment: opts?.align ?? AlignmentType.LEFT,
            indent: opts?.hanging ? { left: 280, hanging: 280 } : undefined,
            spacing: { before: 0, after: i < lines.length - 1 ? 15 : 0, line: 248 },
            children: [new TextRun({ text: txt, font: FONT_FAMILY, size: 24 })],
          })
      ),
    });

  const makeSubRows = (noStr: string, items: Array<[string, string]>) =>
    items.map(([l, r], idx) => {
      const isFirst = idx === 0;
      const isLast = idx === items.length - 1;
      const bdr = isFirst && isLast ? SOLID_BORDERS : isFirst ? SPD_NO_BOT : isLast ? SPD_NO_TOP : SPD_MID_Y;
      return new TableRow({
        cantSplit: true,
        children: [
          spdCell(C_NO, isFirst ? [noStr] : [""], {
            align: AlignmentType.CENTER,
            vCenter: true,
            verticalMerge: isFirst ? VerticalMergeType.RESTART : VerticalMergeType.CONTINUE,
            borders: bdr,
          }),
          spdCell(C_LABEL, [l], { borders: bdr, hanging: /^[a-c]\./.test(l), top: isFirst ? 40 : 12, bottom: isLast ? 40 : 12 }),
          spdCell(C_VAL, [r], { colSpan: 2, borders: bdr, hanging: /^[a-c]\./.test(r), top: isFirst ? 40 : 12, bottom: isLast ? 40 : 12 }),
        ],
      });
    });

  out.push(
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [C_NO, C_LABEL, C_MID, C_RIGHT],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            spdCell(C_NO, ["1"], { align: AlignmentType.CENTER, vCenter: true }),
            spdCell(C_LABEL, [sppd.row1Label || "Asisten Administrasi Umum"]),
            spdCell(C_VAL, [sppd.pejabatPerintah], { colSpan: 2 }),
          ],
        }),
        new TableRow({
          cantSplit: true,
          children: [
            spdCell(C_NO, ["2"], { align: AlignmentType.CENTER, vCenter: true }),
            spdCell(C_LABEL, ["Nama/NIP Pegawai yang melaksanakan perjalanan dinas"]),
            spdCell(C_VAL, [sppd.pelaksana.nama, `NIP. ${sppd.pelaksana.nipFormatted}`], { colSpan: 2 }),
          ],
        }),
        ...makeSubRows("3", [
          ["a. Pangkat dan Golongan", `a. ${sppd.pelaksana.pangkatGol}`],
          [sppd.labelJabatan || "b. Jabatan/Instansi", `b. ${sppd.pelaksana.jabatan}`],
          ["c. Tingkat Biaya Perjalanan Dinas", `c. ${sppd.tingkatBiaya}`],
        ]),
        new TableRow({
          cantSplit: true,
          children: [
            spdCell(C_NO, ["4"], { align: AlignmentType.CENTER, vCenter: true }),
            spdCell(C_LABEL, ["Maksud Perjalanan Dinas"]),
            spdCell(C_VAL, [sppd.maksud], { colSpan: 2 }),
          ],
        }),
        new TableRow({
          cantSplit: true,
          children: [
            spdCell(C_NO, ["5"], { align: AlignmentType.CENTER, vCenter: true }),
            spdCell(C_LABEL, ["Alat angkut yang dipergunakan"]),
            spdCell(C_VAL, [sppd.alatAngkut], { colSpan: 2 }),
          ],
        }),
        ...makeSubRows("6", [
          ["a. Tempat berangkat", `a. ${sppd.tempatBerangkat}`],
          ["b. Tempat tujuan", `b. ${sppd.tempatTujuan}`],
        ]),
        ...makeSubRows("7", [
          ["a. Lamanya Perjalanan Dinas", `a. ${sppd.lamanya}`],
          ["b. Tanggal Berangkat", `b. ${sppd.tglBerangkat}`],
          [sppd.labelTglKembali || "c. Tanggal harus kembali/tiba di tempat baru", `c. ${sppd.tglKembali}`],
        ]),
        new TableRow({
          cantSplit: true,
          children: [
            spdCell(C_NO, ["8"], { align: AlignmentType.CENTER, vCenter: true }),
            spdCell(C_LABEL, ["Pengikut : Nama"]),
            spdCell(C_MID, ["Tanggal Lahir"]),
            spdCell(C_RIGHT, ["Keterangan"]),
          ],
        }),
        new TableRow({
          cantSplit: true,
          children: [
            spdCell(C_NO, [""]),
            spdCell(C_LABEL, ["1. -"]),
            spdCell(C_MID, [""]),
            spdCell(C_RIGHT, [""]),
          ],
        }),
        ...makeSubRows("9", [
          ["Pembebanan Anggaran", ""],
          ["a. Instansi", `a. ${sppd.instansiAnggaran}`],
          ["b. Akun", `b. ${sppd.kodeRekening}`],
        ]),
        new TableRow({
          cantSplit: true,
          children: [
            spdCell(C_NO, ["10"], { align: AlignmentType.CENTER, vCenter: true }),
            spdCell(C_LABEL, ["Keterangan Lain-lain"]),
            spdCell(C_VAL, [sppd.keteranganLain || ""], { colSpan: 2 }),
          ],
        }),
      ],
    })
  );

  out.push(new Paragraph({ spacing: { before: 180, after: 0 }, children: [] }));
  const SPD_SIG_SP = Math.round(CONTENT_WIDTH * 0.56);
  const SPD_SIG_W = CONTENT_WIDTH - SPD_SIG_SP;
  out.push(
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      borders: { ...NO_BORDERS, insideHorizontal: NO_BORDER, insideVertical: NO_BORDER },
      columnWidths: [SPD_SIG_SP, SPD_SIG_W],
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({ width: { size: SPD_SIG_SP, type: WidthType.DXA }, borders: NO_BORDERS, children: [new Paragraph({ children: [] })] }),
            new TableCell({
              width: { size: SPD_SIG_W, type: WidthType.DXA },
              borders: NO_BORDERS,
              children: [
                new Paragraph({ spacing: { before: 0, after: 15 }, children: [new TextRun({ text: `Dikeluarkan di ${ks.tandaTangan.tempat}`, font: FONT_FAMILY, size: 24 })] }),
                new Paragraph({ spacing: { before: 0, after: 15 }, children: [new TextRun({ text: `Tanggal ${ks.tandaTangan.tanggal}`, font: FONT_FAMILY, size: 24 })] }),
                new Paragraph({ spacing: { before: 0, after: 880 }, children: [new TextRun({ text: "Asisten Administrasi Umum", font: FONT_FAMILY, size: 24 })] }),
                new Paragraph({ spacing: { before: 0, after: 15 }, children: [new TextRun({ text: ks.tandaTangan.nama, font: FONT_FAMILY, size: 24 })] }),
                new Paragraph({ spacing: { before: 0, after: 15 }, children: [new TextRun({ text: ks.tandaTangan.pangkatGol, font: FONT_FAMILY, size: 24 })] }),
                new Paragraph({ spacing: { before: 0, after: 0 }, children: [new TextRun({ text: ks.tandaTangan.nipText, font: FONT_FAMILY, size: 24 })] }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  return out;
}

/**
 * Ekspor Word (.docx) berdasarkan paket lengkap (otomatis mendukung:
 * staff saja, Kadis saja 4 hal. Setda, atau Kadis + Staff terpisah dalam 1 file).
 */
export async function generateSuratTugasDocxBundle(
  bundle: SuratTugasPacketBundle,
  options?: { save?: boolean }
): Promise<{ blob: Blob; filename: string }> {
  if (!bundle.hasKadis && bundle.staffStructure) {
    return generateSuratTugasDocx(bundle.staffStructure, options);
  }

  const kadisChildren = await buildKadisPacketDocxChildren(bundle);
  const portraitPageProps = {
    page: {
      size: { width: 11906, height: 16838 },
      margin: { top: 420, bottom: 420, left: 640, right: 640 },
    },
  };

  let sections: DocxSectionSpec[] = [];
  if (!bundle.staffStructure) {
    sections = [{ properties: portraitPageProps, children: kadisChildren }];
  } else {
    const staffBuilt = await buildSuratTugasDocxSections(bundle.staffStructure);
    const mergedFirstChildren: Array<Paragraph | Table> = [
      ...kadisChildren,
      new Paragraph({ children: [new PageBreak()] }),
      ...staffBuilt.sections[0].children,
    ];
    sections = [
      { properties: portraitPageProps, children: mergedFirstChildren },
      ...staffBuilt.sections.slice(1),
    ];
  }

  const doc = new Document({
    sections: sections as Array<{ properties: any; children: Array<Paragraph | Table> }>,
  });

  const blob = await Packer.toBlob(doc);
  const filename = `${bundle.filenameBase}.docx`;

  if (options?.save !== false) {
    saveAs(blob, filename);
  }

  return { blob, filename };
}

