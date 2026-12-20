import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { Employee, KopVariant, SuratData } from "@/types";
import {
  KOP_VARIANTS,
  KopConfig,
  LampiranPageSlice,
  NotaDinasData,
  SuratTugasPageSlice,
  SuratTugasSPPDData,
  SuratTugasStructure,
  buildSuratTugasPacketBundle,
  paginateLampiranPegawai,
  paginateSuratTugas,
} from "@/lib/surat-tugas-structure";
import { generateSuratTugasDocxBundle } from "@/lib/docx-generator";
import { Button } from "./ui";
import { Download, FileText, Loader2, Printer, X, Building2 } from "lucide-react";
import { toast } from "sonner";

// Dimensi A4 portrait & landscape pada 96dpi
const A4_WIDTH_PX = 794; // 210mm
const A4_HEIGHT_PX = 1123; // 297mm
const A4_LANDSCAPE_WIDTH_PX = 1123; // 297mm
const A4_LANDSCAPE_HEIGHT_PX = 794; // 210mm
const PAGE_MARGIN_X_PX = 42; // Kop melebar rapi agar Arial 20pt muat 1 baris
const BODY_PADDING_X_PX = 16; // Tambahan inset isi surat agar proporsional seperti PDF referensi
const PAGE_PADDING_TOP_PX = 38;
const PAGE_PADDING_BOTTOM_PX = 44;

interface SuratTugasPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  suratData: SuratData;
  selectedEmployees: Employee[];
  logoUrl?: string;
  kopVariant: KopVariant;
  onKopVariantChange: (variant: KopVariant) => void;
}

/**
 * Mengganti fungsi warna CSS modern Tailwind v4 (oklch, oklab, color-mix, lab, lch)
 * di dokumen kloning html2canvas agar html2canvas v1.4.1 tidak gagal parsing.
 * Seluruh elemen di dalam .pdf-page memakai warna hex eksplisit sehingga tampilan tetap identik.
 */
function sanitizeClonedStylesForHtml2Canvas(clonedDoc: Document) {
  const modernColorRegex =
    /(?:oklch|oklab|lch|lab)\([^)]*\)|color-mix\([^()]*(?:\([^()]*\)[^()]*)*\)/gi;

  const styleNodes = clonedDoc.querySelectorAll("style");
  styleNodes.forEach((styleEl) => {
    const css = styleEl.textContent || "";
    if (modernColorRegex.test(css)) {
      modernColorRegex.lastIndex = 0;
      styleEl.textContent = css.replace(modernColorRegex, "#000000");
    }
  });

  // Pastikan root & body di kloning berwarna hex aman
  clonedDoc.documentElement.style.backgroundColor = "#ffffff";
  clonedDoc.documentElement.style.color = "#000000";
  clonedDoc.body.style.backgroundColor = "#ffffff";
  clonedDoc.body.style.backgroundImage = "none";
  clonedDoc.body.style.color = "#000000";

  // Hindari bug Tailwind v4 (img { display: block }) pada kalkulasi baseline html2canvas
  const fixStyle = clonedDoc.createElement("style");
  fixStyle.textContent = "img { display: inline-block !important; }";
  clonedDoc.head.appendChild(fixStyle);
}

interface PageRendererProps {
  structure: SuratTugasStructure;
  slice: SuratTugasPageSlice;
  totalPages: number;
  forCapture?: boolean;
  showShadow?: boolean;
}

/**
 * Header Kop Surat resmi yang dipakai seragam di seluruh 3 lembar:
 * Lembar 1 (Surat Tugas), Lembar 2 (SPPD Lembar 1), dan Lembar 3 (Laporan Perjalanan Dinas).
 */
function KopSuratBlock({
  structure,
  compact = false,
  kopOverride,
}: {
  structure: SuratTugasStructure;
  compact?: boolean;
  kopOverride?: KopConfig;
}) {
  const { logoSrc } = structure;
  const kop = kopOverride ?? structure.kop;
  return (
    <div style={{ marginBottom: compact ? "10px" : "18px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          paddingBottom: compact ? "5px" : "8px",
        }}
      >
        <div
          style={{
            width: "76px",
            height: "91px",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <img
            src={logoSrc}
            alt="Logo Pemkab Jember"
            style={{
              maxWidth: "76px",
              maxHeight: "91px",
              width: "auto",
              height: "auto",
              objectFit: "contain",
              display: "block",
            }}
          />
        </div>

        <div
          style={{
            flex: 1,
            minWidth: 0,
            textAlign: "center",
            color: "#000000",
            fontFamily: "Arial, Helvetica, sans-serif",
          }}
        >
          <div
            style={{
              fontSize: "18.67px", // Arial 14pt
              fontWeight: 400,
              lineHeight: 1.2,
            }}
          >
            {kop.line1}
          </div>
          <div
            style={{
              fontSize: "26.67px", // Arial 20pt Bold
              fontWeight: 700,
              lineHeight: 1.18,
              whiteSpace: "nowrap",
              marginTop: "1px",
            }}
          >
            {kop.line2}
          </div>
          <div
            style={{
              fontSize: "16px", // Arial 12pt
              fontWeight: 400,
              lineHeight: 1.28,
              marginTop: "2px",
            }}
          >
            {kop.line3}
          </div>
          <div
            style={{
              fontSize: "16px", // Arial 12pt
              fontWeight: 400,
              lineHeight: 1.28,
            }}
          >
            {kop.line4}
            {kop.line4Email && (
              <span style={{ color: "#0563C1", textDecoration: "underline" }}>
                {kop.line4Email}
              </span>
            )}
          </div>
          {kop.line5 && (
            <div
              style={{
                fontSize: "16px", // Arial 12pt
                fontWeight: 400,
                lineHeight: 1.28,
                color: "#0563C1",
                textDecoration: "underline",
              }}
            >
              {kop.line5}
            </div>
          )}
        </div>
      </div>

      {/* Garis Tebal Kop Resmi sesuai PDF referensi */}
      <div style={{ borderTop: "3px solid #000000", width: "100%" }} />
    </div>
  );
}

/**
 * Merender satu lembar halaman A4 Surat Tugas menggunakan warna hex eksplisit.
 */
function SuratTugasA4Page({
  structure,
  slice,
  totalPages,
  pageNumber,
  forCapture = false,
  showShadow = false,
  overrideShowParafKoordinasi,
  overrideShowTembusan,
}: PageRendererProps & {
  pageNumber: number;
  overrideShowParafKoordinasi?: boolean;
  overrideShowTembusan?: boolean;
}) {
  const {
    judul,
    noSuratFormatted,
    memerintahkan,
    isSinglePegawai,
    isLampiranMode,
    singleFormat,
    tandaTangan,
  } = structure;
  const showParafBox =
    overrideShowParafKoordinasi !== undefined
      ? overrideShowParafKoordinasi
      : tandaTangan.showParafKoordinasi;
  const showTembusanBlock =
    overrideShowTembusan !== undefined
      ? overrideShowTembusan && tandaTangan.tembusan.length > 0
      : tandaTangan.tembusan.length > 0;

  return (
    <div
      className={forCapture ? "pdf-page" : "surat-tugas-print-page"}
      style={{
        width: `${A4_WIDTH_PX}px`,
        minHeight: `${A4_HEIGHT_PX}px`,
        height: totalPages > 1 ? `${A4_HEIGHT_PX}px` : "auto",
        backgroundColor: "#ffffff",
        color: "#000000",
        padding: `${PAGE_PADDING_TOP_PX}px ${PAGE_MARGIN_X_PX}px ${PAGE_PADDING_BOTTOM_PX}px ${PAGE_MARGIN_X_PX}px`,
        boxSizing: "border-box",
        fontFamily: "Arial, Helvetica, sans-serif",
        lineHeight: 1.35,
        position: "relative",
        display: "flex",
        flexDirection: "column",
        boxShadow: showShadow
          ? "0 16px 40px rgba(15, 23, 42, 0.28), 0 4px 10px rgba(15, 23, 42, 0.12)"
          : "none",
      }}
    >
      {/* --- KOP SURAT (Halaman Pertama) --- */}
      {slice.isFirstPage && <KopSuratBlock structure={structure} />}

      {/* --- ISI SURAT (sedikit inset agar proporsional seperti PDF referensi) --- */}
      <div style={{ paddingLeft: `${BODY_PADDING_X_PX}px`, paddingRight: `${BODY_PADDING_X_PX}px`, flex: 1, display: "flex", flexDirection: "column" }}>
        {isSinglePegawai || isLampiranMode ? (
          <>
            {/* --- JUDUL & NOMOR (1 PEGAWAI / MODE TERLAMPIR >=3 PEGAWAI) --- */}
            <div style={{ textAlign: "center", marginBottom: "20px" }}>
              <div
                style={{
                  fontSize: "16px", // Arial 12pt Bold
                  fontWeight: 700,
                  letterSpacing: "0.3px",
                  lineHeight: 1.25,
                }}
              >
                {judul}
              </div>
              <div
                style={{
                  fontSize: "16px", // Arial 12pt
                  fontWeight: 400,
                  marginTop: "2px",
                }}
              >
                NOMOR : {noSuratFormatted}
              </div>
            </div>

            {/* --- DASAR --- */}
            {singleFormat.dasarText && (
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "16px", // Arial 12pt
                  lineHeight: 1.35,
                  marginBottom: "16px",
                  color: "#000000",
                }}
              >
                <tbody>
                  <tr>
                    <td style={{ width: "74px", verticalAlign: "top", padding: 0 }}>Dasar</td>
                    <td style={{ width: "18px", verticalAlign: "top", padding: 0, textAlign: "center" }}>:</td>
                    <td style={{ verticalAlign: "top", padding: 0 }}>{singleFormat.dasarText}</td>
                  </tr>
                </tbody>
              </table>
            )}

            {/* --- MEMERINTAHKAN --- */}
            <div
              style={{
                textAlign: "center",
                fontSize: "16px", // Arial 12pt Bold
                fontWeight: 700,
                marginBottom: "16px",
              }}
            >
              {memerintahkan}
            </div>

            {/* --- KEPADA (1 PEGAWAI TANPA NOMOR) --- */}
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "16px", // Arial 12pt
                lineHeight: 1.38,
                marginBottom: "18px",
                color: "#000000",
              }}
            >
              <tbody>
                <tr>
                  <td style={{ width: "74px", verticalAlign: "top", padding: 0 }}>Kepada</td>
                  <td style={{ width: "18px", verticalAlign: "top", padding: 0, textAlign: "center" }}>:</td>
                  <td style={{ padding: 0 }} />
                </tr>
                {[
                  ["Nama", isLampiranMode ? "Terlampir" : slice.pegawaiRows[0]?.nama || "........"],
                  ["Pangkat/gol", isLampiranMode ? "Terlampir" : slice.pegawaiRows[0]?.pangkatGol || "........"],
                  ["NIP", isLampiranMode ? "Terlampir" : slice.pegawaiRows[0]?.nipFormatted || "........"],
                  ["Jabatan", isLampiranMode ? "Terlampir" : slice.pegawaiRows[0]?.jabatan || "........"],
                ].map(([label, val]) => (
                  <tr key={label}>
                    <td style={{ padding: 0 }} />
                    <td style={{ padding: 0 }} />
                    <td style={{ padding: 0 }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "16px", lineHeight: 1.38 }}>
                        <tbody>
                          <tr>
                            <td style={{ width: "118px", verticalAlign: "top", padding: "1px 0" }}>{label}</td>
                            <td style={{ width: "14px", verticalAlign: "top", padding: "1px 2px", textAlign: "center" }}>:</td>
                            <td style={{ verticalAlign: "top", padding: "1px 0", fontWeight: isLampiranMode ? 700 : 400 }}>{val}</td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* --- UNTUK (1 PEGAWAI SESUAI PDF REFERENSI) --- */}
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "16px", // Arial 12pt
                lineHeight: 1.36,
                marginBottom: "18px",
                color: "#000000",
              }}
            >
              <tbody>
                <tr>
                  <td style={{ width: "74px", verticalAlign: "top", padding: 0 }}>Untuk</td>
                  <td style={{ width: "18px", verticalAlign: "top", padding: 0, textAlign: "center" }}>:</td>
                  <td style={{ verticalAlign: "top", padding: 0 }}>
                    <div style={{ marginBottom: "12px" }}>{singleFormat.untukLeadText}</div>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "16px", lineHeight: 1.38 }}>
                      <tbody>
                        {[
                          ["Hari/Tanggal", singleFormat.hariTanggalGabungan],
                          ["Pukul", singleFormat.pukulText],
                          ["Tempat", singleFormat.tempatText],
                        ].map(([label, val]) => (
                          <tr key={label}>
                            <td style={{ width: "118px", verticalAlign: "top", padding: "1px 0" }}>{label}</td>
                            <td style={{ width: "14px", verticalAlign: "top", padding: "1px 2px", textAlign: "center" }}>:</td>
                            <td style={{ verticalAlign: "top", padding: "1px 0" }}>{val}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* --- PENUTUP --- */}
            <div
              style={{
                fontSize: "16px", // Arial 12pt
                lineHeight: 1.36,
                marginBottom: "24px",
                color: "#000000",
              }}
            >
              {singleFormat.penutupText}
            </div>

            {/* --- TANDA TANGAN KANAN (FORMAT PDF REFERENSI) --- */}
            <div
              style={{
                display: "flex",
                justifyContent: showParafBox || showTembusanBlock ? "space-between" : "flex-end",
                alignItems: "flex-end",
                gap: "16px",
                pageBreakInside: "avoid",
                breakInside: "avoid",
              }}
            >
              {(showParafBox || showTembusanBlock) && (
                <div style={{ fontSize: "16px", lineHeight: 1.25, color: "#000000" }}>
                  {showParafBox && (
                    <table
                      style={{
                        borderCollapse: "collapse",
                        width: "220px",
                        fontSize: "16px",
                        marginBottom: showTembusanBlock ? "14px" : 0,
                      }}
                    >
                      <tbody>
                        <tr>
                          <td
                            colSpan={2}
                            style={{
                              border: "1px solid #000000",
                              padding: "5px 8px",
                              textAlign: "center",
                            }}
                          >
                            Paraf Koordinasi
                          </td>
                        </tr>
                        <tr>
                          <td
                            style={{
                              border: "1px solid #000000",
                              padding: "7px 8px",
                              width: "74%",
                            }}
                          >
                            {tandaTangan.parafLabel}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000000",
                              padding: "7px 8px",
                              width: "26%",
                            }}
                          >
                            &nbsp;
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                  {showTembusanBlock && (
                    <div>
                      <div>Tembusan :</div>
                      {tandaTangan.tembusan.map((t, idx) => (
                        <div key={`temb-single-${idx}`}>{t}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div
                style={{
                  width: tandaTangan.prefix ? "355px" : "330px",
                  fontSize: "16px", // Arial 12pt
                  lineHeight: 1.34,
                  color: "#000000",
                }}
              >
                <div style={{ paddingLeft: tandaTangan.prefix ? "30px" : 0 }}>
                  {tandaTangan.tempat}, {tandaTangan.tanggal}
                </div>
                {tandaTangan.jabatanLines.map((line, idx) => (
                  <div
                    key={`jab-${idx}`}
                    style={{
                      display: tandaTangan.prefix ? "flex" : "block",
                      alignItems: "flex-start",
                    }}
                  >
                    {tandaTangan.prefix && (
                      <span style={{ width: "30px", flexShrink: 0 }}>
                        {idx === 0 ? tandaTangan.prefix : ""}
                      </span>
                    )}
                    <span>{line}</span>
                  </div>
                ))}

                <div style={{ height: "68px" }} />

                <div style={{ paddingLeft: tandaTangan.prefix ? "30px" : 0 }}>
                  <div>{tandaTangan.nama}</div>
                  {tandaTangan.pangkatGol && <div>{tandaTangan.pangkatGol}</div>}
                  {tandaTangan.nipText && <div>{tandaTangan.nipText}</div>}
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* --- JUDUL & NOMOR SURAT (>1 PEGAWAI) --- */}
            {slice.isFirstPage && (
              <div style={{ textAlign: "center", marginBottom: "18px" }}>
                <div
                  style={{
                    fontSize: "16px", // Arial 12pt Bold
                    fontWeight: 700,
                    letterSpacing: "0.3px",
                    lineHeight: 1.25,
                  }}
                >
                  {judul}
                </div>
                <div
                  style={{
                    fontSize: "16px", // Arial 12pt
                    fontWeight: 400,
                    marginTop: "2px",
                  }}
                >
                  NOMOR : {noSuratFormatted}
                </div>
              </div>
            )}

            {/* --- DASAR (>1 PEGAWAI, SESUAI PDF REFERENSI) --- */}
            {slice.isFirstPage && singleFormat.dasarText && (
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "16px", // Arial 12pt
                  lineHeight: 1.35,
                  marginBottom: "16px",
                  color: "#000000",
                }}
              >
                <tbody>
                  <tr>
                    <td style={{ width: "74px", verticalAlign: "top", padding: 0 }}>Dasar</td>
                    <td style={{ width: "18px", verticalAlign: "top", padding: 0, textAlign: "center" }}>:</td>
                    <td style={{ verticalAlign: "top", padding: 0 }}>{singleFormat.dasarText}</td>
                  </tr>
                </tbody>
              </table>
            )}

            {/* --- MEMERINTAHKAN (>1 PEGAWAI, BOLD) --- */}
            {slice.isFirstPage && (
              <div
                style={{
                  textAlign: "center",
                  fontSize: "16px", // Arial 12pt Bold
                  fontWeight: 700,
                  marginBottom: "16px",
                }}
              >
                {memerintahkan}
              </div>
            )}

            {/* --- KEPADA (>1 PEGAWAI, TANPA KOLOM / TABEL) --- */}
            {slice.pegawaiRows.length > 0 && (
              <div style={{ marginBottom: "16px" }}>
                {!slice.isFirstPage && (
                  <div
                    style={{
                      fontSize: "16px", // Arial 12pt Bold
                      fontWeight: 700,
                      marginBottom: "8px",
                      color: "#333333",
                    }}
                  >
                    Lanjutan Daftar Pegawai — Surat Tugas Nomor: {noSuratFormatted}
                  </div>
                )}

                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "16px", // Arial 12pt
                    lineHeight: 1.36,
                    color: "#000000",
                  }}
                >
                  <tbody>
                    {slice.isFirstPage && (
                      <tr>
                        <td style={{ width: "74px", verticalAlign: "top", padding: 0 }}>Kepada</td>
                        <td style={{ width: "18px", verticalAlign: "top", padding: 0, textAlign: "center" }}>:</td>
                        <td style={{ padding: 0 }} />
                      </tr>
                    )}
                    <tr>
                      <td style={{ width: "74px", padding: 0 }} />
                      <td style={{ width: "18px", padding: 0 }} />
                      <td style={{ padding: 0 }}>
                        {slice.pegawaiRows.map((emp, empIdx) => (
                          <div
                            key={emp.id}
                            style={{
                              marginBottom: empIdx < slice.pegawaiRows.length - 1 ? "10px" : "0px",
                              breakInside: "avoid",
                              pageBreakInside: "avoid",
                            }}
                          >
                            <table
                              style={{
                                width: "100%",
                                borderCollapse: "collapse",
                                fontSize: "16px", // Arial 12pt
                                lineHeight: 1.34,
                              }}
                            >
                              <tbody>
                                {[
                                  ["Nama", emp.nama],
                                  ["Pangkat/gol", emp.pangkatGol],
                                  ["NIP", emp.nipFormatted],
                                  ["Jabatan", emp.jabatan],
                                ].map(([label, val], rowIdx) => (
                                  <tr key={`${emp.id}-${label}`}>
                                    <td
                                      style={{
                                        width: "26px",
                                        verticalAlign: "top",
                                        padding: "0.5px 0",
                                        paddingRight: "2px",
                                      }}
                                    >
                                      {rowIdx === 0 ? `${emp.no}.` : ""}
                                    </td>
                                    <td style={{ width: "110px", verticalAlign: "top", padding: "0.5px 0" }}>
                                      {label}
                                    </td>
                                    <td
                                      style={{
                                        width: "14px",
                                        verticalAlign: "top",
                                        padding: "0.5px 2px",
                                        textAlign: "center",
                                      }}
                                    >
                                      :
                                    </td>
                                    <td style={{ verticalAlign: "top", padding: "0.5px 0" }}>{val}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* --- BLOK UNTUK (>1 PEGAWAI, SESUAI PDF REFERENSI) --- */}
            {slice.includeUntuk && (
              <>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "16px", // Arial 12pt
                    lineHeight: 1.35,
                    marginBottom: "16px",
                    color: "#000000",
                  }}
                >
                  <tbody>
                    <tr>
                      <td style={{ width: "74px", verticalAlign: "top", padding: 0 }}>Untuk</td>
                      <td style={{ width: "18px", verticalAlign: "top", padding: 0, textAlign: "center" }}>:</td>
                      <td style={{ verticalAlign: "top", padding: 0 }}>
                        <div style={{ marginBottom: "10px" }}>{singleFormat.untukLeadText}</div>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "16px", lineHeight: 1.35 }}>
                          <tbody>
                            {[
                              ["Hari/Tanggal", singleFormat.hariTanggalGabungan],
                              ["Pukul", singleFormat.pukulText],
                              ["Tempat", singleFormat.tempatText],
                            ].map(([label, val]) => (
                              <tr key={label}>
                                <td style={{ width: "118px", verticalAlign: "top", padding: "0.5px 0" }}>{label}</td>
                                <td style={{ width: "14px", verticalAlign: "top", padding: "0.5px 2px", textAlign: "center" }}>:</td>
                                <td style={{ verticalAlign: "top", padding: "0.5px 0" }}>{val}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* --- PENUTUP --- */}
                <div
                  style={{
                    fontSize: "16px", // Arial 12pt
                    lineHeight: 1.35,
                    marginBottom: "22px",
                    color: "#000000",
                  }}
                >
                  {singleFormat.penutupText}
                </div>
              </>
            )}

            {/* --- BLOK TANDA TANGAN KANAN-BAWAH (>1 PEGAWAI, SESUAI PDF REFERENSI) --- */}
            {slice.includeTandaTangan && (
              <div
                style={{
                  display: "flex",
                  justifyContent: tandaTangan.showParafKoordinasi ? "space-between" : "flex-end",
                  alignItems: "flex-end",
                  gap: "16px",
                  marginTop: slice.includeUntuk ? "0px" : "24px",
                  pageBreakInside: "avoid",
                  breakInside: "avoid",
                }}
              >
                {tandaTangan.showParafKoordinasi && (
                  <div style={{ fontSize: "16px", lineHeight: 1.25, color: "#000000" }}>
                    <table
                      style={{
                        borderCollapse: "collapse",
                        width: "220px",
                        fontSize: "16px",
                        marginBottom: "14px",
                      }}
                    >
                      <tbody>
                        <tr>
                          <td
                            colSpan={2}
                            style={{
                              border: "1px solid #000000",
                              padding: "5px 8px",
                              textAlign: "center",
                            }}
                          >
                            Paraf Koordinasi
                          </td>
                        </tr>
                        <tr>
                          <td
                            style={{
                              border: "1px solid #000000",
                              padding: "7px 8px",
                              width: "74%",
                            }}
                          >
                            {tandaTangan.parafLabel}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000000",
                              padding: "7px 8px",
                              width: "26%",
                            }}
                          >
                            &nbsp;
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    {tandaTangan.tembusan.length > 0 && (
                      <div>
                        <div>Tembusan :</div>
                        {tandaTangan.tembusan.map((t, idx) => (
                          <div key={`temb-multi-${idx}`}>{t}</div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div
                  style={{
                    width: tandaTangan.prefix ? "355px" : "330px",
                    fontSize: "16px", // Arial 12pt
                    lineHeight: 1.34,
                    color: "#000000",
                  }}
                >
                  <div style={{ paddingLeft: tandaTangan.prefix ? "30px" : 0 }}>
                    {tandaTangan.tempat}, {tandaTangan.tanggal}
                  </div>
                  {tandaTangan.jabatanLines.map((line, idx) => (
                    <div
                      key={`jab-multi-${idx}`}
                      style={{
                        display: tandaTangan.prefix ? "flex" : "block",
                        alignItems: "flex-start",
                      }}
                    >
                      {tandaTangan.prefix && (
                        <span style={{ width: "30px", flexShrink: 0 }}>
                          {idx === 0 ? tandaTangan.prefix : ""}
                        </span>
                      )}
                      <span>{line}</span>
                    </div>
                  ))}

                  <div style={{ height: "62px" }} />

                  <div style={{ paddingLeft: tandaTangan.prefix ? "30px" : 0 }}>
                    <div>{tandaTangan.nama}</div>
                    {tandaTangan.pangkatGol && <div>{tandaTangan.pangkatGol}</div>}
                    {tandaTangan.nipText && <div>{tandaTangan.nipText}</div>}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Penanda nomor halaman halus */}
      {totalPages > 1 && (
        <div
          style={{
            marginTop: "auto",
            paddingTop: "10px",
            textAlign: "right",
            fontSize: "10px",
            color: "#666666",
          }}
        >
          Halaman {pageNumber} dari {totalPages}
        </div>
      )}
    </div>
  );
}

/**
 * LAMPIRAN SURAT TUGAS (>=3 pegawai) — sesuai Page 2 PDF Template_Surat_Tugas_Staff_Banyak.
 * Tanpa Kop Surat: header kanan atas (Terlampir / Nomor / Tanggal), tabel 5 kolom
 * (NO | NAMA | NIP | PANGKAT / GOL | JABATAN), dan tanda tangan kanan bawah.
 */
function LampiranSuratTugasPage({
  structure,
  slice,
  totalPages,
  pageNumber,
  forCapture = false,
  showShadow = false,
}: {
  structure: SuratTugasStructure;
  slice: LampiranPageSlice;
  totalPages: number;
  pageNumber: number;
  forCapture?: boolean;
  showShadow?: boolean;
}) {
  const { noSuratFormatted, tandaTangan } = structure;
  const headerCellStyle = {
    border: "1px solid #000000",
    padding: "4px 5px",
    fontSize: "16px", // Arial 12pt
    fontWeight: 700,
    textAlign: "center" as const,
    verticalAlign: "middle" as const,
    lineHeight: 1.18,
  };
  const bodyCellStyle = {
    border: "1px solid #000000",
    padding: "3px 6px",
    fontSize: "16px", // Arial 12pt
    verticalAlign: "middle" as const,
    lineHeight: 1.18,
  };

  return (
    <div
      data-orientation="landscape"
      className={
        forCapture
          ? "pdf-page pdf-page-landscape"
          : "surat-tugas-print-page surat-tugas-print-landscape"
      }
      style={{
        width: `${A4_LANDSCAPE_WIDTH_PX}px`,
        minHeight: `${A4_LANDSCAPE_HEIGHT_PX}px`,
        height: "auto",
        backgroundColor: "#ffffff",
        color: "#000000",
        padding: "28px 44px 20px 44px",
        boxSizing: "border-box",
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "16px", // Arial 12pt
        lineHeight: 1.18,
        position: "relative",
        display: "flex",
        flexDirection: "column",
        boxShadow: showShadow
          ? "0 16px 40px rgba(15, 23, 42, 0.28), 0 4px 10px rgba(15, 23, 42, 0.12)"
          : "none",
      }}
    >
      {/* Header Kanan Atas: Terlampir / Nomor / Tanggal */}
      {slice.isFirstPage ? (
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
          <table style={{ borderCollapse: "collapse", fontSize: "16px", lineHeight: 1.24 }}>
            <tbody>
              <tr>
                <td colSpan={3} style={{ padding: "0.5px 0" }}>
                  Terlampir
                </td>
              </tr>
              <tr>
                <td style={{ padding: "0.5px 6px 0.5px 0", width: "74px" }}>Nomor</td>
                <td style={{ padding: "0.5px 4px", width: "10px" }}>:</td>
                <td style={{ padding: "0.5px 0" }}>{noSuratFormatted}</td>
              </tr>
              <tr>
                <td style={{ padding: "0.5px 6px 0.5px 0" }}>Tanggal</td>
                <td style={{ padding: "0.5px 4px" }}>:</td>
                <td style={{ padding: "0.5px 0" }}>{tandaTangan.tanggal}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ fontSize: "16px", fontWeight: 700, marginBottom: "10px", color: "#333333" }}>
          Lanjutan Lampiran — Surat Tugas Nomor: {noSuratFormatted}
        </div>
      )}

      {/* Tabel Daftar Pegawai Landscape (NO | NAMA | NIP | PANGKAT / GOL | JABATAN) */}
      {slice.pegawaiRows.length > 0 && (
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            tableLayout: "fixed",
            color: "#000000",
            fontSize: "16px",
          }}
        >
          <thead>
            <tr>
              <th style={{ ...headerCellStyle, width: "42px" }}>NO</th>
              <th style={{ ...headerCellStyle, width: "325px" }}>NAMA</th>
              <th style={{ ...headerCellStyle, width: "190px" }}>NIP</th>
              <th style={{ ...headerCellStyle, width: "188px" }}>PANGKAT / GOL</th>
              <th style={{ ...headerCellStyle, width: "290px" }}>JABATAN</th>
            </tr>
          </thead>
          <tbody>
            {slice.pegawaiRows.map((emp) => (
              <tr key={emp.id} style={{ breakInside: "avoid", pageBreakInside: "avoid" }}>
                <td style={{ ...bodyCellStyle, textAlign: "center" }}>{emp.no}</td>
                <td style={bodyCellStyle}>{emp.nama}</td>
                <td style={{ ...bodyCellStyle, whiteSpace: "nowrap" }}>
                  {emp.nipFormatted}
                </td>
                <td style={bodyCellStyle}>{emp.pangkatGol}</td>
                <td style={bodyCellStyle}>{emp.jabatan}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Tanda Tangan Kanan Bawah pada halaman lampiran terakhir */}
      {slice.includeTandaTangan && (
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            marginTop: "10px",
            breakInside: "avoid",
            pageBreakInside: "avoid",
          }}
        >
          <div style={{ width: tandaTangan.prefix ? "365px" : "340px", fontSize: "16px", lineHeight: 1.24 }}>
            <div style={{ paddingLeft: tandaTangan.prefix ? "30px" : 0 }}>
              {tandaTangan.tempat}, {tandaTangan.tanggal}
            </div>
            {tandaTangan.jabatanLines.map((line, idx) => (
              <div
                key={`lamp-jab-${idx}`}
                style={{
                  display: tandaTangan.prefix ? "flex" : "block",
                  alignItems: "flex-start",
                }}
              >
                {tandaTangan.prefix && (
                  <span style={{ width: "30px", flexShrink: 0 }}>
                    {idx === 0 ? tandaTangan.prefix : ""}
                  </span>
                )}
                <span>{line}</span>
              </div>
            ))}
            <div style={{ height: "52px" }} />
            <div style={{ paddingLeft: tandaTangan.prefix ? "30px" : 0 }}>
              <div>{tandaTangan.nama}</div>
              {tandaTangan.pangkatGol && <div>{tandaTangan.pangkatGol}</div>}
              {tandaTangan.nipText && <div>{tandaTangan.nipText}</div>}
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          marginTop: "auto",
          paddingTop: "8px",
          textAlign: "right",
          fontSize: "10px",
          color: "#666666",
        }}
      >
        Halaman {pageNumber} dari {totalPages}
      </div>
    </div>
  );
}

/**
 * LEMBAR 2: SPPD Lembar ke-1 (Surat Perjalanan Dinas) — format 10 poin resmi.
 */
function SPPDLembar1Page({
  structure,
  sppdData,
  totalPages,
  pageNumber,
  forCapture = false,
  showShadow = false,
}: {
  structure: SuratTugasStructure;
  sppdData?: SuratTugasSPPDData;
  totalPages: number;
  pageNumber: number;
  forCapture?: boolean;
  showShadow?: boolean;
}) {
  const sppd = sppdData ?? structure.sppd;
  const { tandaTangan } = structure;
  const cellStyle = {
    border: "1px solid #000000",
    padding: "3px 6px",
    fontSize: "16px", // Arial 12pt
    lineHeight: 1.2,
    verticalAlign: "top" as const,
  };

  return (
    <div
      className={forCapture ? "pdf-page" : "surat-tugas-print-page"}
      style={{
        width: `${A4_WIDTH_PX}px`,
        minHeight: `${A4_HEIGHT_PX}px`,
        height: "auto",
        backgroundColor: "#ffffff",
        color: "#000000",
        padding: `26px ${PAGE_MARGIN_X_PX}px 22px ${PAGE_MARGIN_X_PX}px`,
        boxSizing: "border-box",
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "16px", // Arial 12pt
        lineHeight: 1.2,
        position: "relative",
        display: "flex",
        flexDirection: "column",
        boxShadow: showShadow
          ? "0 16px 40px rgba(15, 23, 42, 0.28), 0 4px 10px rgba(15, 23, 42, 0.12)"
          : "none",
      }}
    >
      <KopSuratBlock structure={structure} compact={true} />

      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {/* Blok Kanan Atas: Lembar ke / Kode No / Nomor */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "6px" }}>
          <table style={{ borderCollapse: "collapse", fontSize: "16px", lineHeight: 1.22 }}>
            <tbody>
              <tr>
                <td style={{ padding: "0.5px 6px 0.5px 0", width: "92px" }}>Lembar ke</td>
                <td style={{ padding: "0.5px 4px", width: "10px" }}>:</td>
                <td style={{ padding: "0.5px 0", minWidth: "210px" }}>{sppd.lembarKe}</td>
              </tr>
              <tr>
                <td style={{ padding: "0.5px 6px 0.5px 0" }}>Kode No</td>
                <td style={{ padding: "0.5px 4px" }}>:</td>
                <td style={{ padding: "0.5px 0" }}>{sppd.kodeNo || ""}</td>
              </tr>
              <tr>
                <td style={{ padding: "0.5px 6px 0.5px 0" }}>Nomor</td>
                <td style={{ padding: "0.5px 4px" }}>:</td>
                <td style={{ padding: "0.5px 0" }}>{sppd.nomor}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Judul SPPD */}
        <div style={{ textAlign: "center", marginBottom: "8px" }}>
          <span
            style={{
              fontSize: "16px", // Arial 12pt Bold
              fontWeight: 700,
              letterSpacing: "0.2px",
              textDecoration: "underline",
              textUnderlineOffset: "3px",
              textDecorationThickness: "1.3px",
            }}
            >
              {sppd.spdTitle || "SURAT PERINTAH PERJALANAN DINAS"}
            </span>
        </div>

        {/* Tabel 10 Poin Resmi SPD (4 kolom sejajar: No | Label/Pengikut | Tanggal Lahir | Keterangan) */}
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", color: "#000000", fontSize: "16px" }}>
          <colgroup>
            <col style={{ width: "32px" }} />
            <col style={{ width: "43%" }} />
            <col style={{ width: "26%" }} />
            <col />
          </colgroup>
          <tbody>
            <tr>
              <td style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>1</td>
              <td style={cellStyle}>{sppd.row1Label || "Pejabat berwenang yang memberi perintah"}</td>
              <td colSpan={2} style={cellStyle}>{sppd.pejabatPerintah}</td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>2</td>
              <td style={cellStyle}>Nama/NIP pegawai yang melaksanakan perjalanan dinas</td>
              <td colSpan={2} style={cellStyle}>
                <div>{sppd.pelaksana.nama}</div>
                {sppd.pelaksana.hasValidNip && <div>NIP. {sppd.pelaksana.nipFormatted}</div>}
              </td>
            </tr>
            {/* Row 3: a / b / c sejajar horizontal */}
            <tr>
              <td rowSpan={3} style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>3</td>
              <td style={{ ...cellStyle, borderBottom: "none", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>a. Pangkat dan Golongan</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderBottom: "none", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>a. {sppd.pelaksana.pangkatGol}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, borderTop: "none", borderBottom: "none", paddingTop: "1px", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>{sppd.labelJabatan || "b. Jabatan"}</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderTop: "none", borderBottom: "none", paddingTop: "1px", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>b. {sppd.pelaksana.jabatan}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, borderTop: "none", paddingTop: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>c. Tingkat biaya perjalanan dinas</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderTop: "none", paddingTop: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>c. {sppd.tingkatBiaya}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>4</td>
              <td style={cellStyle}>Maksud perjalanan dinas</td>
              <td colSpan={2} style={cellStyle}>{sppd.maksud}</td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>5</td>
              <td style={cellStyle}>Alat angkut yang dipergunakan</td>
              <td colSpan={2} style={cellStyle}>{sppd.alatAngkut}</td>
            </tr>
            {/* Row 6: a / b sejajar horizontal */}
            <tr>
              <td rowSpan={2} style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>6</td>
              <td style={{ ...cellStyle, borderBottom: "none", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>a. Tempat berangkat</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderBottom: "none", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>a. {sppd.tempatBerangkat}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, borderTop: "none", paddingTop: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>b. Tempat tujuan</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderTop: "none", paddingTop: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>b. {sppd.tempatTujuan}</div>
              </td>
            </tr>
            {/* Row 7: a / b / c sejajar horizontal */}
            <tr>
              <td rowSpan={3} style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>7</td>
              <td style={{ ...cellStyle, borderBottom: "none", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>a. Lamanya perjalanan dinas</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderBottom: "none", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>a. {sppd.lamanya}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, borderTop: "none", borderBottom: "none", paddingTop: "1px", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>b. Tanggal berangkat</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderTop: "none", borderBottom: "none", paddingTop: "1px", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>b. {sppd.tglBerangkat}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, borderTop: "none", paddingTop: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>{sppd.labelTglKembali || "c. Tanggal harus kembali"}</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderTop: "none", paddingTop: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>c. {sppd.tglKembali}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>8</td>
              <td style={cellStyle}>Pengikut: Nama</td>
              <td style={cellStyle}>Tanggal Lahir</td>
              <td style={cellStyle}>Keterangan</td>
            </tr>
            <tr>
              <td style={cellStyle}>&nbsp;</td>
              <td style={cellStyle}>
                {sppd.pengikut.length === 0 ? (
                  <div>1. -</div>
                ) : (
                  sppd.pengikut.map((p, idx) => (
                    <div
                      key={p.id}
                      style={{
                        paddingLeft: "20px",
                        textIndent: "-20px",
                        marginTop: idx > 0 ? "2px" : 0,
                      }}
                    >
                      <div>{idx + 1}. {p.nama}</div>
                      {p.hasValidNip && (
                        <div style={{ textIndent: 0 }}>NIP. {p.nipFormatted}</div>
                      )}
                    </div>
                  ))
                )}
              </td>
              <td style={cellStyle}>{sppd.asistenOnlySignature ? "" : "-"}</td>
              <td style={cellStyle}>{sppd.asistenOnlySignature ? "" : "-"}</td>
            </tr>
            {/* Row 9: Pembebanan anggaran + a / b sejajar horizontal */}
            <tr>
              <td rowSpan={3} style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>9</td>
              <td style={{ ...cellStyle, borderBottom: "none", paddingBottom: "1px" }}>Pembebanan anggaran</td>
              <td colSpan={2} style={{ ...cellStyle, borderBottom: "none", paddingBottom: "1px" }}>&nbsp;</td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, borderTop: "none", borderBottom: "none", paddingTop: "1px", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>a. Instansi</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderTop: "none", borderBottom: "none", paddingTop: "1px", paddingBottom: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>a. {sppd.instansiAnggaran}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, borderTop: "none", paddingTop: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>b. Akun</div>
              </td>
              <td colSpan={2} style={{ ...cellStyle, borderTop: "none", paddingTop: "1px" }}>
                <div style={{ paddingLeft: "20px", textIndent: "-20px" }}>b. {sppd.kodeRekening}</div>
              </td>
            </tr>
            <tr>
              <td style={{ ...cellStyle, textAlign: "center", verticalAlign: "middle" }}>10</td>
              <td style={cellStyle}>Keterangan Lain-lain</td>
              <td colSpan={2} style={cellStyle}>{sppd.keteranganLain}</td>
            </tr>
          </tbody>
        </table>

        {/* Tanda Tangan SPPD Kanan Bawah */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "14px", breakInside: "avoid", pageBreakInside: "avoid" }}>
          <div style={{ width: tandaTangan.prefix && !sppd.asistenOnlySignature ? "355px" : "330px", fontSize: "16px", lineHeight: 1.24 }}>
            {sppd.asistenOnlySignature ? (
              <>
                <div>Dikeluarkan di {tandaTangan.tempat}</div>
                <div>Tanggal {tandaTangan.tanggal}</div>
                <div>Asisten Administrasi Umum</div>
                <div style={{ height: "64px" }} />
                <div>
                  <div>{tandaTangan.nama}</div>
                  {tandaTangan.pangkatGol && <div>{tandaTangan.pangkatGol}</div>}
                  {tandaTangan.nipText && <div>{tandaTangan.nipText}</div>}
                </div>
              </>
            ) : (
              <>
                <div style={{ paddingLeft: tandaTangan.prefix ? "30px" : 0 }}>
                  <table style={{ borderCollapse: "collapse", marginBottom: "2px", fontSize: "16px", lineHeight: 1.22 }}>
                    <tbody>
                      <tr>
                        <td style={{ padding: "0.5px 4px 0.5px 0", width: "112px" }}>Dikeluarkan di</td>
                        <td style={{ padding: "0.5px 4px" }}>:</td>
                        <td style={{ padding: "0.5px 0" }}>{tandaTangan.tempat}</td>
                      </tr>
                      <tr>
                        <td style={{ padding: "0.5px 4px 0.5px 0" }}>Tanggal</td>
                        <td style={{ padding: "0.5px 4px" }}>:</td>
                        <td style={{ padding: "0.5px 0" }}>{tandaTangan.tanggal}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {tandaTangan.jabatanLines.map((line, idx) => (
                  <div
                    key={`sppd-jab-${idx}`}
                    style={{
                      display: tandaTangan.prefix ? "flex" : "block",
                      alignItems: "flex-start",
                    }}
                  >
                    {tandaTangan.prefix && (
                      <span style={{ width: "30px", flexShrink: 0 }}>
                        {idx === 0 ? tandaTangan.prefix : ""}
                      </span>
                    )}
                    <span>{line}</span>
                  </div>
                ))}
                <div style={{ height: "44px" }} />
                <div style={{ paddingLeft: tandaTangan.prefix ? "30px" : 0 }}>
                  <div>{tandaTangan.nama}</div>
                  {tandaTangan.pangkatGol && <div>{tandaTangan.pangkatGol}</div>}
                  {tandaTangan.nipText && <div>{tandaTangan.nipText}</div>}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div
        style={{
          marginTop: "auto",
          paddingTop: "6px",
          textAlign: "right",
          fontSize: "10px",
          color: "#666666",
        }}
      >
        Halaman {pageNumber} dari {totalPages}
      </div>
    </div>
  );
}

/**
 * LEMBAR 3: Laporan Perjalanan Dinas (Laporan Hasil Perjalanan Dinas).
 */
function LaporanPerjalananPage({
  structure,
  totalPages,
  pageNumber,
  forCapture = false,
  showShadow = false,
}: {
  structure: SuratTugasStructure;
  totalPages: number;
  pageNumber: number;
  forCapture?: boolean;
  showShadow?: boolean;
}) {
  const { laporan, sppd, singleFormat, tandaTangan } = structure;
  const pelapor = sppd.pelaksana;
  const saranCombined = laporan.saran
    ? laporan.catatanTambahan
      ? `${laporan.saran}\n${laporan.catatanTambahan}`
      : laporan.saran
    : laporan.catatanTambahan || "-";

  const rows: Array<{ label: string; value: React.ReactNode }> = [
    {
      label: "Nama",
      value: (
        <>
          <div>{pelapor.nama}</div>
          {pelapor.hasValidNip && <div>NIP. {pelapor.nipFormatted}</div>}
        </>
      ),
    },
    { label: "Pangkat /Golongan", value: pelapor.pangkatGol || "-" },
    { label: "Jabatan", value: pelapor.jabatan || "-" },
    { label: "Kantor/Satuan kerja", value: "Dinas Komunikasi dan Informatika Kabupaten Jember" },
    { label: "Tempat tujuan", value: laporan.tempat || "-" },
    { label: "Maksud perjalanan", value: singleFormat.untukLeadText },
    { label: "Lama perjalanan dinas", value: sppd.lamanya || "-" },
    {
      label: "Hasil kunjungan",
      value: <span style={{ whiteSpace: "pre-wrap" }}>{laporan.hasilKunjungan || "-"}</span>,
    },
    {
      label: "Permasalahan",
      value: <span style={{ whiteSpace: "pre-wrap" }}>{laporan.permasalahan || "-"}</span>,
    },
    {
      label: "Penyelesaian",
      value: <span style={{ whiteSpace: "pre-wrap" }}>{laporan.penyelesaian || "-"}</span>,
    },
    {
      label: "Saran-Saran",
      value: <span style={{ whiteSpace: "pre-wrap" }}>{saranCombined}</span>,
    },
  ];

  return (
    <div
      className={forCapture ? "pdf-page" : "surat-tugas-print-page"}
      style={{
        width: `${A4_WIDTH_PX}px`,
        minHeight: `${A4_HEIGHT_PX}px`,
        height: "auto",
        backgroundColor: "#ffffff",
        color: "#000000",
        padding: `${PAGE_PADDING_TOP_PX}px ${PAGE_MARGIN_X_PX}px ${PAGE_PADDING_BOTTOM_PX}px ${PAGE_MARGIN_X_PX}px`,
        boxSizing: "border-box",
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "16px", // Arial 12pt
        lineHeight: 1.32,
        position: "relative",
        display: "flex",
        flexDirection: "column",
        boxShadow: showShadow
          ? "0 16px 40px rgba(15, 23, 42, 0.28), 0 4px 10px rgba(15, 23, 42, 0.12)"
          : "none",
      }}
    >
      <KopSuratBlock structure={structure} />

      <div
        style={{
          paddingLeft: `${BODY_PADDING_X_PX}px`,
          paddingRight: `${BODY_PADDING_X_PX}px`,
          flex: 1,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Judul */}
        <div
          style={{
            textAlign: "center",
            fontSize: "16px",
            fontWeight: 700,
            letterSpacing: "0.2px",
            marginBottom: "22px",
          }}
        >
          LAPORAN HASIL KUNJUNGAN KERJA / PERJALANAN DINAS
        </div>

        {/* Tabel 11 Baris (1 Pelapor) */}
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "16px",
            lineHeight: 1.32,
            color: "#000000",
            marginBottom: "28px",
          }}
        >
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td style={{ width: "205px", verticalAlign: "top", padding: "2px 0" }}>
                  {row.label}
                </td>
                <td
                  style={{
                    width: "18px",
                    verticalAlign: "top",
                    textAlign: "center",
                    padding: "2px 4px",
                  }}
                >
                  :
                </td>
                <td style={{ verticalAlign: "top", padding: "2px 0", textAlign: "justify" }}>
                  {row.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Tanda Tangan Pelapor (1 Staff) */}
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            marginTop: "6px",
            breakInside: "avoid",
            pageBreakInside: "avoid",
          }}
        >
          <div style={{ width: "330px", fontSize: "16px", lineHeight: 1.3 }}>
            <div>
              {tandaTangan.tempat}, {laporan.tanggal}
            </div>
            <div>Yang Melaporkan,</div>
            <div style={{ height: "78px" }} />
            <div>{pelapor.nama}</div>
            {pelapor.hasValidNip && <div>NIP. {pelapor.nipFormatted}</div>}
          </div>
        </div>
      </div>

      <div
        style={{
          marginTop: "auto",
          paddingTop: "6px",
          textAlign: "right",
          fontSize: "10px",
          color: "#666666",
        }}
      >
        Halaman {pageNumber} dari {totalPages}
      </div>
    </div>
  );
}

/**
 * HALAMAN 1 PAKET KADIS: NOTA DINAS (Kop Diskominfo, TTD Kepala Dinas, Paraf Hierarki).
 */
function NotaDinasA4Page({
  structure,
  notaDinas,
  totalPages,
  pageNumber,
  forCapture = false,
  showShadow = false,
}: {
  structure: SuratTugasStructure;
  notaDinas: NotaDinasData;
  totalPages: number;
  pageNumber: number;
  forCapture?: boolean;
  showShadow?: boolean;
}) {
  const metaRows: Array<[string, string]> = [
    ["Yth", notaDinas.yth],
    ["Dari", notaDinas.dari],
    ["Tembusan", notaDinas.tembusan],
    ["Tanggal", notaDinas.tanggal],
    ["Nomor", notaDinas.nomor],
    ["Sifat", notaDinas.sifat],
    ["Lampiran", notaDinas.lampiran],
    ["Hal", notaDinas.hal],
  ];

  return (
    <div
      className={forCapture ? "pdf-page" : "surat-tugas-print-page"}
      style={{
        width: `${A4_WIDTH_PX}px`,
        minHeight: `${A4_HEIGHT_PX}px`,
        height: `${A4_HEIGHT_PX}px`,
        backgroundColor: "#ffffff",
        color: "#000000",
        padding: `${PAGE_PADDING_TOP_PX}px ${PAGE_MARGIN_X_PX}px ${PAGE_PADDING_BOTTOM_PX}px ${PAGE_MARGIN_X_PX}px`,
        boxSizing: "border-box",
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "16px",
        lineHeight: 1.38,
        position: "relative",
        display: "flex",
        flexDirection: "column",
        boxShadow: showShadow
          ? "0 16px 40px rgba(15, 23, 42, 0.28), 0 4px 10px rgba(15, 23, 42, 0.12)"
          : "none",
      }}
    >
      <KopSuratBlock structure={structure} kopOverride={KOP_VARIANTS.diskominfo} />

      <div
        style={{
          paddingLeft: `${BODY_PADDING_X_PX}px`,
          paddingRight: `${BODY_PADDING_X_PX}px`,
          flex: 1,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            textAlign: "center",
            fontSize: "16px",
            fontWeight: 700,
            marginBottom: "18px",
            letterSpacing: "0.3px",
          }}
        >
          NOTA DINAS
        </div>

        {/* Metadata Nota Dinas */}
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "16px",
            lineHeight: 1.32,
            borderBottom: "1.5px solid #000000",
            marginBottom: "28px",
          }}
        >
          <tbody>
            {metaRows.map(([label, val], idx) => (
              <tr key={label}>
                <td
                  style={{
                    width: "96px",
                    verticalAlign: "top",
                    padding: idx === metaRows.length - 1 ? "1px 0 8px 0" : "1px 0",
                  }}
                >
                  {label}
                </td>
                <td
                  style={{
                    width: "16px",
                    verticalAlign: "top",
                    textAlign: "center",
                    padding: idx === metaRows.length - 1 ? "1px 0 8px 0" : "1px 0",
                  }}
                >
                  :
                </td>
                <td
                  style={{
                    verticalAlign: "top",
                    padding: idx === metaRows.length - 1 ? "1px 0 8px 0" : "1px 0",
                  }}
                >
                  {val}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Isi Nota Dinas */}
        <div style={{ fontSize: "16px", lineHeight: 1.48, textAlign: "justify", marginBottom: "14px", textIndent: "48px" }}>
          {notaDinas.paragraf1}
        </div>
        <div style={{ fontSize: "16px", lineHeight: 1.48, textAlign: "justify", marginBottom: "18px", textIndent: "48px" }}>
          {notaDinas.paragraf2}
        </div>
        <div style={{ fontSize: "16px", lineHeight: 1.48, marginBottom: "38px", textIndent: "48px" }}>
          {notaDinas.paragraf3}
        </div>

        {/* Tanda Tangan Kepala Dinas */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "36px" }}>
          <div style={{ width: "330px", fontSize: "16px", lineHeight: 1.32 }}>
            <div>{notaDinas.penandatanganJabatan}</div>
            <div style={{ height: "78px" }} />
            <div>{notaDinas.penandatanganNama}</div>
            <div>{notaDinas.penandatanganPangkatGol}</div>
            <div>{notaDinas.penandatanganNip}</div>
          </div>
        </div>

        {/* Tabel PARAF HIERARKI */}
        <div>
          <table
            style={{
              width: "285px",
              borderCollapse: "collapse",
              fontSize: "15px",
              lineHeight: 1.24,
              color: "#000000",
            }}
          >
            <tbody>
              <tr>
                <td
                  colSpan={2}
                  style={{
                    border: "1px solid #000000",
                    padding: "10px 8px",
                    textAlign: "center",
                    fontWeight: 400,
                  }}
                >
                  PARAF HIERARKI
                </td>
              </tr>
              {notaDinas.parafHierarki.map((label) => (
                <tr key={label}>
                  <td
                    style={{
                      border: "1px solid #000000",
                      padding: "10px 8px",
                      width: "70%",
                      verticalAlign: "middle",
                    }}
                  >
                    {label}
                  </td>
                  <td
                    style={{
                      border: "1px solid #000000",
                      padding: "10px 8px",
                      width: "30%",
                    }}
                  >
                    &nbsp;
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div
        style={{
          marginTop: "auto",
          paddingTop: "6px",
          textAlign: "right",
          fontSize: "10px",
          color: "#666666",
        }}
      >
        Halaman {pageNumber} dari {totalPages}
      </div>
    </div>
  );
}

type OrderedPreviewPage =
  | { kind: "nota-dinas"; key: string; isLandscape: false; structure: SuratTugasStructure; notaDinas: NotaDinasData }
  | {
      kind: "st";
      key: string;
      isLandscape: false;
      structure: SuratTugasStructure;
      slice: SuratTugasPageSlice;
      overrideShowParafKoordinasi?: boolean;
      overrideShowTembusan?: boolean;
    }
  | { kind: "lampiran"; key: string; isLandscape: true; structure: SuratTugasStructure; slice: LampiranPageSlice }
  | { kind: "sppd"; key: string; isLandscape: false; structure: SuratTugasStructure; sppdData: SuratTugasSPPDData }
  | { kind: "laporan"; key: string; isLandscape: false; structure: SuratTugasStructure };

export function SuratTugasPreviewModal({
  isOpen,
  onClose,
  suratData,
  selectedEmployees,
  logoUrl,
  kopVariant,
  onKopVariantChange,
}: SuratTugasPreviewModalProps) {
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);
  const viewportRef = useRef<HTMLDivElement>(null);
  const captureContainerRef = useRef<HTMLDivElement>(null);

  const bundle = useMemo(
    () => buildSuratTugasPacketBundle(suratData, selectedEmployees, kopVariant, logoUrl),
    [suratData, selectedEmployees, kopVariant, logoUrl]
  );

  const orderedPages = useMemo<OrderedPreviewPage[]>(() => {
    const pages: OrderedPreviewPage[] = [];

    if (bundle.hasKadis && bundle.kadisStructure && bundle.notaDinas) {
      const ks = bundle.kadisStructure;
      const singleSlice: SuratTugasPageSlice = {
        pageIndex: 0,
        isFirstPage: true,
        isLastPage: true,
        pegawaiRows: ks.pegawai,
        includeUntuk: true,
        includeTandaTangan: true,
      };
      pages.push({
        kind: "nota-dinas",
        key: "kadis-nota-dinas",
        isLandscape: false,
        structure: ks,
        notaDinas: bundle.notaDinas,
      });
      pages.push({
        kind: "st",
        key: "kadis-st-biasa",
        isLandscape: false,
        structure: ks,
        slice: singleSlice,
        overrideShowParafKoordinasi: false,
        overrideShowTembusan: true,
      });
      pages.push({
        kind: "st",
        key: "kadis-st-paraf",
        isLandscape: false,
        structure: ks,
        slice: singleSlice,
        overrideShowParafKoordinasi: true,
        overrideShowTembusan: true,
      });
      pages.push({
        kind: "sppd",
        key: "kadis-sppd",
        isLandscape: false,
        structure: ks,
        sppdData: ks.sppd,
      });
    }

    if (bundle.staffStructure) {
      const ss = bundle.staffStructure;
      const stSlices = paginateSuratTugas(ss);
      const lampSlices = ss.isLampiranMode ? paginateLampiranPegawai(ss.pegawai) : [];
      const sppdItems = ss.sppdList && ss.sppdList.length > 0 ? ss.sppdList : [ss.sppd];

      stSlices.forEach((slice) => {
        pages.push({
          kind: "st",
          key: `staff-st-${slice.pageIndex}`,
          isLandscape: false,
          structure: ss,
          slice,
        });
      });
      lampSlices.forEach((slice) => {
        pages.push({
          kind: "lampiran",
          key: `staff-lampiran-${slice.pageIndex}`,
          isLandscape: true,
          structure: ss,
          slice,
        });
      });
      sppdItems.forEach((sppdItem, idx) => {
        pages.push({
          kind: "sppd",
          key: `staff-sppd-${idx}-${sppdItem.pelaksana.id}`,
          isLandscape: false,
          structure: ss,
          sppdData: sppdItem,
        });
      });
      pages.push({
        kind: "laporan",
        key: "staff-laporan",
        isLandscape: false,
        structure: ss,
      });
    }

    return pages;
  }, [bundle]);

  const totalPages = orderedPages.length;
  const hasLandscapePage = orderedPages.some((p) => p.isLandscape);

  const summaryLabel = useMemo(() => {
    if (bundle.mode === "kadis-only") {
      return "Nota Dinas, ST, ST Paraf, SPD";
    }
    if (bundle.mode === "kadis-and-staff") {
      return bundle.staffStructure?.isLampiranMode
        ? "Paket Kadis + ST Staff, Lampiran, SPPD, Laporan"
        : "Paket Kadis + ST Staff, SPPD, Laporan";
    }
    return bundle.staffStructure?.isLampiranMode
      ? "ST, Lampiran, SPPD, Laporan"
      : "ST, SPPD, Laporan";
  }, [bundle]);

  // Kunci scroll latar belakang & tutup modal dengan tombol Escape
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Sesuaikan skala halaman A4 agar muat proporsional di desktop maupun mobile
  useEffect(() => {
    if (!isOpen) return;

    const maxPageWidth = hasLandscapePage ? A4_LANDSCAPE_WIDTH_PX : A4_WIDTH_PX;
    const recalcScale = () => {
      const container = viewportRef.current;
      if (!container) return;
      const availableWidth = container.clientWidth - 28;
      if (availableWidth <= 0) return;
      const nextScale = Math.min(1, availableWidth / maxPageWidth);
      setPreviewScale(Math.max(0.28, nextScale));
    };

    recalcScale();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(recalcScale) : null;
    if (ro && viewportRef.current) {
      ro.observe(viewportRef.current);
    }
    window.addEventListener("resize", recalcScale);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", recalcScale);
    };
  }, [isOpen, hasLandscapePage]);

  // Bersihkan class cetak bila dialog ditutup saat print dialog selesai
  useEffect(() => {
    if (!isOpen) return;
    const handleAfterPrint = () => {
      document.body.classList.remove("printing-surat-tugas");
    };
    window.addEventListener("afterprint", handleAfterPrint);
    return () => {
      window.removeEventListener("afterprint", handleAfterPrint);
      document.body.classList.remove("printing-surat-tugas");
    };
  }, [isOpen]);

  const handleDownloadPdf = async () => {
    const container = captureContainerRef.current;
    if (!container) return;

    const pageNodes = Array.from(container.querySelectorAll(".pdf-page")) as HTMLElement[];
    if (pageNodes.length === 0) {
      toast.error("Halaman dokumen tidak ditemukan untuk diekspor.");
      return;
    }

    setIsExportingPdf(true);
    const toastId = toast.loading("Menyusun file PDF A4...");

    // html2canvas v1.4.1 mengukur font baseline di document.body memakai <div><span>Hidden Text</span><img/></div>.
    // Preflight Tailwind v4 menetapkan img { display: block }, sehingga <img> turun ke baris bawah dan
    // menggeser seluruh teks PDF ke bawah menabrak garis tabel.
    const fontMetricFixStyle = document.createElement("style");
    fontMetricFixStyle.setAttribute("data-html2canvas-fix", "true");
    fontMetricFixStyle.textContent =
      'body > div[style*="visibility: hidden"] img { display: inline-block !important; }';
    document.head.appendChild(fontMetricFixStyle);

    try {
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      for (let i = 0; i < pageNodes.length; i++) {
        const node = pageNodes[i];
        const isLandscape = node.dataset.orientation === "landscape";
        const pageW = isLandscape ? A4_LANDSCAPE_WIDTH_PX : A4_WIDTH_PX;
        const targetWidthMm = isLandscape ? 297 : 210;
        const targetHeightMm = isLandscape ? 210 : 297;

        const canvas = await html2canvas(node, {
          scale: 2,
          backgroundColor: "#ffffff",
          useCORS: true,
          logging: false,
          width: pageW,
          windowWidth: pageW,
          scrollX: 0,
          scrollY: 0,
          onclone: sanitizeClonedStylesForHtml2Canvas,
        });

        const imgData = canvas.toDataURL("image/png");
        const renderedHeightMm = (canvas.height * targetWidthMm) / canvas.width;

        if (i > 0) {
          pdf.addPage("a4", isLandscape ? "landscape" : "portrait");
        }

        if (renderedHeightMm > targetHeightMm) {
          const fitRatio = targetHeightMm / renderedHeightMm;
          const fitWidth = targetWidthMm * fitRatio;
          const offsetX = (targetWidthMm - fitWidth) / 2;
          pdf.addImage(imgData, "PNG", offsetX, 0, fitWidth, targetHeightMm);
        } else {
          pdf.addImage(imgData, "PNG", 0, 0, targetWidthMm, renderedHeightMm);
        }
      }

      const filename = `${bundle.filenameBase}.pdf`;
      pdf.save(filename);

      toast.success("PDF Berhasil Diunduh", {
        id: toastId,
        description: `${filename} (${pageNodes.length} halaman A4) siap digunakan.`,
      });
    } catch (err: any) {
      console.error("Gagal export PDF Surat Tugas:", err);
      toast.error("Gagal Menyusun PDF", {
        id: toastId,
        description: err?.message || "Terjadi kesalahan saat mengonversi dokumen ke PDF.",
      });
    } finally {
      fontMetricFixStyle.remove();
      setIsExportingPdf(false);
    }
  };

  const handleDownloadWord = async () => {
    setIsExportingWord(true);
    const toastId = toast.loading("Menyusun file Word (.docx)...");
    try {
      const { filename } = await generateSuratTugasDocxBundle(bundle, { save: true });
      toast.success("Word Berhasil Diunduh", {
        id: toastId,
        description: `${filename} siap dibuka di Microsoft Word atau LibreOffice.`,
      });
    } catch (err: any) {
      console.error("Gagal export Word Surat Tugas:", err);
      toast.error("Gagal Menyusun Word", {
        id: toastId,
        description: err?.message || "Terjadi kesalahan saat membuat dokumen Word.",
      });
    } finally {
      setIsExportingWord(false);
    }
  };

  const handlePrint = () => {
    document.body.classList.add("printing-surat-tugas");
    requestAnimationFrame(() => {
      window.print();
    });
  };

  const renderPageNode = (
    page: OrderedPreviewPage,
    idx: number,
    forCapture: boolean,
    showShadow: boolean
  ) => {
    const pageNumber = idx + 1;
    switch (page.kind) {
      case "nota-dinas":
        return (
          <NotaDinasA4Page
            structure={page.structure}
            notaDinas={page.notaDinas}
            totalPages={totalPages}
            pageNumber={pageNumber}
            forCapture={forCapture}
            showShadow={showShadow}
          />
        );
      case "st":
        return (
          <SuratTugasA4Page
            structure={page.structure}
            slice={page.slice}
            totalPages={totalPages}
            pageNumber={pageNumber}
            forCapture={forCapture}
            showShadow={showShadow}
            overrideShowParafKoordinasi={page.overrideShowParafKoordinasi}
            overrideShowTembusan={page.overrideShowTembusan}
          />
        );
      case "lampiran":
        return (
          <LampiranSuratTugasPage
            structure={page.structure}
            slice={page.slice}
            totalPages={totalPages}
            pageNumber={pageNumber}
            forCapture={forCapture}
            showShadow={showShadow}
          />
        );
      case "sppd":
        return (
          <SPPDLembar1Page
            structure={page.structure}
            sppdData={page.sppdData}
            totalPages={totalPages}
            pageNumber={pageNumber}
            forCapture={forCapture}
            showShadow={showShadow}
          />
        );
      case "laporan":
        return (
          <LaporanPerjalananPage
            structure={page.structure}
            totalPages={totalPages}
            pageNumber={pageNumber}
            forCapture={forCapture}
            showShadow={showShadow}
          />
        );
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <>
      {/* Modal Interaktif Preview A4 (disembunyikan saat cetak) */}
      <div
        className="no-print fixed inset-0 z-[100] flex flex-col bg-slate-900/70 backdrop-blur-[2px]"
        onClick={onClose}
      >
        {/* Toolbar Atas */}
        <div
          className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 shadow-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-sm whitespace-nowrap">
              <FileText className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Preview Dokumen</span>
              <span className="text-xs font-medium text-slate-400 tabular-nums">
                ({totalPages} hal. A4: {summaryLabel})
              </span>
            </div>

            <span className="text-slate-300 hidden sm:inline">|</span>

            {bundle.hasKadis ? (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 h-8 rounded-lg whitespace-nowrap">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {bundle.hasStaff
                    ? "Otomatis: Kadis (Setda) + Staff (Diskominfo)"
                    : "Otomatis: Paket Kadis (Setda)"}
                </span>
              </div>
            ) : (
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 shrink-0">
                <Building2 className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={kopVariant}
                  onChange={(e) => onKopVariantChange(e.target.value as KopVariant)}
                  aria-label="Pilih Varian Kop Surat"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
                >
                  <option value="diskominfo">{KOP_VARIANTS.diskominfo.label}</option>
                  <option value="sekda">{KOP_VARIANTS.sekda.label}</option>
                </select>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrint}
              disabled={isExportingPdf || isExportingWord}
              className="h-8 px-3 text-xs gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf || isExportingWord}
              className="h-8 px-3 text-xs gap-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold whitespace-nowrap"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{isExportingPdf ? "Memproses..." : "Unduh PDF"}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleDownloadWord}
              disabled={isExportingPdf || isExportingWord}
              className="h-8 px-3 text-xs gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold whitespace-nowrap"
            >
              {isExportingWord ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>{isExportingWord ? "Memproses..." : "Unduh Word"}</span>
            </Button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Preview"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Area Scroll Preview Halaman A4 */}
        <div
          ref={viewportRef}
          className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-5 sm:py-7"
          onClick={onClose}
        >
          <div
            className="mx-auto flex flex-col items-center gap-5"
            style={{
              width: `${Math.round(
                (hasLandscapePage ? A4_LANDSCAPE_WIDTH_PX : A4_WIDTH_PX) * previewScale
              )}px`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {orderedPages.map((page, idx) => {
              const pW = page.isLandscape ? A4_LANDSCAPE_WIDTH_PX : A4_WIDTH_PX;
              const pH = page.isLandscape ? A4_LANDSCAPE_HEIGHT_PX : A4_HEIGHT_PX;
              return (
                <div
                  key={`preview-${page.key}`}
                  style={{
                    width: `${Math.round(pW * previewScale)}px`,
                    minHeight: previewScale < 1 ? `${Math.round(pH * previewScale)}px` : undefined,
                    height: !page.isLandscape && previewScale < 1 ? `${Math.round(pH * previewScale)}px` : undefined,
                    position: "relative",
                    overflow: previewScale < 1 ? "visible" : undefined,
                  }}
                >
                  <div
                    style={{
                      transform: previewScale < 1 ? `scale(${previewScale})` : undefined,
                      transformOrigin: "top left",
                      width: `${pW}px`,
                    }}
                  >
                    {renderPageNode(page, idx, false, true)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Container khusus capture html2canvas di luar transform scale agar hasil PDF tajam 1:1 */}
      <div
        ref={captureContainerRef}
        aria-hidden="true"
        className="no-print"
        style={{
          position: "fixed",
          left: "-10000px",
          top: "0px",
          width: `${hasLandscapePage ? A4_LANDSCAPE_WIDTH_PX : A4_WIDTH_PX}px`,
          zIndex: -1,
          pointerEvents: "none",
          backgroundColor: "#ffffff",
        }}
      >
        {orderedPages.map((page, idx) => (
          <div key={`capture-${page.key}`}>
            {renderPageNode(page, idx, true, false)}
          </div>
        ))}
      </div>

      {/* Portal khusus window.print() (hanya aktif saat tombol Cetak ditekan dari modal ini) */}
      <div className="surat-tugas-print-portal hidden print-only">
        {orderedPages.map((page, idx) => (
          <div key={`print-${page.key}`} className={idx > 0 ? "page-break-before" : ""}>
            {renderPageNode(page, idx, false, false)}
          </div>
        ))}
      </div>
    </>,
    document.body
  );
}
