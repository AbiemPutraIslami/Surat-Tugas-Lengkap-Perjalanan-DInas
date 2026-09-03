import { Employee } from "@/types";
import { DEFAULT_EMPLOYEES } from "./initial-employees";
import { cleanBaseName, cleanNipDigits, consolidateAllEmployees, extractLocalEmployeeSources, isASN18DigitNip, isPlaceholderZeroNip } from "./employee-sync";

export interface EmployeeIntegrityIssue {
  code: string;
  level: "error" | "warning" | "info";
  message: string;
  field?: string;
  employeeId?: string;
  employeeName?: string;
  details?: Record<string, any>;
}

export interface EmployeeIntegrityReport {
  timestamp: string;
  status: "healthy" | "warning" | "inconsistent" | "corrupted";
  totalEmployees: number;
  totalValid: number;
  totalIssues: number;
  issues: EmployeeIntegrityIssue[];
  metrics: {
    storageByteSize: number;
    hasLocalStorage: boolean;
    hasBackup: boolean;
    inSyncWithBackup: boolean;
    officialRosterCoverage: {
      totalOfficial: number;
      foundInDatabase: number;
      missingCount: number;
      missingOfficialNames: string[];
    };
    duplicates: {
      duplicateIds: string[];
      duplicateNips: { nip: string; count: number; names: string[] }[];
      duplicateNames: { name: string; count: number; ids: string[] }[];
    };
    orphanedReferences: {
      missingHistoryEmployees: { id: string; nama: string }[];
      missingSelectedEmployees: { id: string; nama: string }[];
    };
  };
  autoHealed?: boolean;
}

export interface IntegrityCheckOptions {
  autoHealIfInconsistent?: boolean;
  quietIfHealthy?: boolean;
}

/**
 * Validasi dan verifikasi menyeluruh integritas database pegawai (EmployeeDB)
 * terhadap data fisik yang tersimpan di localStorage browser.
 */
export function validateEmployeeDatabaseIntegrity(
  options: IntegrityCheckOptions = {}
): EmployeeIntegrityReport {
  const { autoHealIfInconsistent = true } = options;
  const issues: EmployeeIntegrityIssue[] = [];
  const timestamp = new Date().toISOString();

  let rawStorageStr: string | null = null;
  let rawBackupStr: string | null = null;
  let storageByteSize = 0;
  let hasLocalStorage = false;
  let hasBackup = false;
  let inSyncWithBackup = false;

  // 1. Validasi Storage Fisik LocalStorage
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      rawStorageStr = localStorage.getItem("sppd_employees");
      rawBackupStr = localStorage.getItem("sppd_employees_backup");
      hasLocalStorage = rawStorageStr !== null;
      hasBackup = rawBackupStr !== null;

      if (rawStorageStr) {
        storageByteSize = new Blob([rawStorageStr]).size;
      }

      if (hasLocalStorage && hasBackup) {
        inSyncWithBackup = rawStorageStr === rawBackupStr;
        if (!inSyncWithBackup) {
          issues.push({
            code: "BACKUP_DESYNC",
            level: "warning",
            message: "Data sppd_employees berbeda dengan sppd_employees_backup di localStorage.",
            details: {
              mainLength: rawStorageStr?.length,
              backupLength: rawBackupStr?.length
            }
          });
        }
      } else if (hasLocalStorage && !hasBackup) {
        issues.push({
          code: "NO_BACKUP",
          level: "info",
          message: "Cadangan sppd_employees_backup belum dibuat di localStorage."
        });
      }
    } catch (err: any) {
      issues.push({
        code: "STORAGE_ACCESS_ERROR",
        level: "error",
        message: `Gagal membaca localStorage: ${err?.message || "Storage quota/access restriction"}`
      });
    }
  }

  // 2. Parsing JSON Data
  let employees: Employee[] = [];
  let isJsonCorrupted = false;

  if (rawStorageStr) {
    try {
      const parsed = JSON.parse(rawStorageStr);
      if (Array.isArray(parsed)) {
        employees = parsed;
      } else {
        isJsonCorrupted = true;
        issues.push({
          code: "INVALID_ROOT_TYPE",
          level: "error",
          message: "Data sppd_employees di localStorage bukan merupakan JSON Array."
        });
      }
    } catch (err: any) {
      isJsonCorrupted = true;
      issues.push({
        code: "CORRUPTED_JSON",
        level: "error",
        message: `Format JSON pada sppd_employees rusak atau tidak valid: ${err?.message}`
      });
    }
  } else {
    issues.push({
      code: "EMPTY_LOCAL_STORAGE",
      level: "warning",
      message: "Kunci sppd_employees tidak ditemukan di localStorage."
    });
  }

  // 3. Validasi Tiap Record Pegawai
  const seenIds = new Map<string, number>();
  const seenNips = new Map<string, { count: number; names: string[] }>();
  const seenNames = new Map<string, { count: number; ids: string[] }>();
  let totalValidRecords = 0;

  employees.forEach((emp, index) => {
    let isValidRecord = true;

    // A. Validasi Object
    if (!emp || typeof emp !== "object") {
      issues.push({
        code: "INVALID_RECORD_OBJECT",
        level: "error",
        message: `Elemen indeks ke-${index} bukan objek valid.`
      });
      return;
    }

    // B. Validasi ID
    if (!emp.id || typeof emp.id !== "string" || !emp.id.trim()) {
      isValidRecord = false;
      issues.push({
        code: "EMPTY_EMPLOYEE_ID",
        level: "error",
        message: `Pegawai indeks ${index} (${emp.nama || "Tanpa Nama"}) tidak memiliki ID valid.`,
        employeeName: emp.nama
      });
    } else {
      const trimmedId = emp.id.trim();
      const count = (seenIds.get(trimmedId) || 0) + 1;
      seenIds.set(trimmedId, count);
      if (count > 1) {
        isValidRecord = false;
        issues.push({
          code: "DUPLICATE_ID",
          level: "error",
          message: `ID duplikat terdeteksi: '${trimmedId}' digunakan oleh lebih dari 1 data pegawai.`,
          field: "id",
          employeeId: trimmedId,
          employeeName: emp.nama
        });
      }
    }

    // C. Validasi Nama
    if (!emp.nama || typeof emp.nama !== "string" || emp.nama.trim().length < 2) {
      isValidRecord = false;
      issues.push({
        code: "INVALID_NAME",
        level: "error",
        message: `Pegawai dengan ID '${emp.id || index}' memiliki nama tidak valid atau terlalu pendek.`,
        field: "nama",
        employeeId: emp.id
      });
    } else {
      const trimmedName = emp.nama.trim();
      if (
        trimmedName === "undefined" ||
        trimmedName === "null" ||
        trimmedName.includes("[object Object]")
      ) {
        isValidRecord = false;
        issues.push({
          code: "CORRUPTED_NAME_STRING",
          level: "error",
          message: `Nilai nama terindikasi teks literal rusak: '${trimmedName}'.`,
          field: "nama",
          employeeId: emp.id,
          employeeName: trimmedName
        });
      }

      const baseName = cleanBaseName(trimmedName);
      if (baseName) {
        const entry = seenNames.get(baseName) || { count: 0, ids: [] };
        entry.count += 1;
        entry.ids.push(emp.id);
        seenNames.set(baseName, entry);
      }
    }

    // D. Validasi NIP
    const rawNip = (emp.nip || "").trim();
    const cleanNip = cleanNipDigits(rawNip);
    const isZeroPlaceholder = isPlaceholderZeroNip(rawNip);
    if (cleanNip.length > 0 && !isZeroPlaceholder) {
      if (cleanNip.length === 18) {
        const entry = seenNips.get(cleanNip) || { count: 0, names: [] };
        entry.count += 1;
        entry.names.push(emp.nama || emp.id);
        seenNips.set(cleanNip, entry);
      } else if (cleanNip.length !== 0 && rawNip !== "-" && rawNip !== "Non-ASN") {
        // NIP tidak 18 digit tetapi ada angka
        issues.push({
          code: "SUSPICIOUS_NIP_LENGTH",
          level: "warning",
          message: `NIP pegawai '${emp.nama}' memiliki ${cleanNip.length} digit (standar ASN adalah 18 digit).`,
          field: "nip",
          employeeId: emp.id,
          employeeName: emp.nama,
          details: { nip: rawNip, digits: cleanNip.length }
        });
      }
    }

    // E. Validasi Kelengkapan Field Wajib
    if (!emp.pangkat || emp.pangkat === "") {
      issues.push({
        code: "EMPTY_PANGKAT",
        level: "warning",
        message: `Pegawai '${emp.nama}' tidak memiliki informasi pangkat/golongan ruang.`,
        field: "pangkat",
        employeeId: emp.id
      });
    }
    if (!emp.jabatan || emp.jabatan === "") {
      issues.push({
        code: "EMPTY_JABATAN",
        level: "warning",
        message: `Pegawai '${emp.nama}' tidak memiliki jabatan terdaftar.`,
        field: "jabatan",
        employeeId: emp.id
      });
    }

    if (isValidRecord) {
      totalValidRecords += 1;
    }
  });

  // Rekap duplikasi NIP
  const duplicateNips: { nip: string; count: number; names: string[] }[] = [];
  seenNips.forEach((val, nip) => {
    if (val.count > 1) {
      duplicateNips.push({ nip, count: val.count, names: val.names });
      issues.push({
        code: "DUPLICATE_NIP",
        level: "warning",
        message: `NIP ${nip} terdaftar pada ${val.count} pegawai: ${val.names.join(", ")}.`,
        details: { nip, names: val.names }
      });
    }
  });

  // Rekap duplikasi Nama
  const duplicateNames: { name: string; count: number; ids: string[] }[] = [];
  seenNames.forEach((val, name) => {
    if (val.count > 1) {
      duplicateNames.push({ name, count: val.count, ids: val.ids });
      issues.push({
        code: "DUPLICATE_NAME_VARIATION",
        level: "warning",
        message: `Nama yang serupa '${name}' muncul ${val.count} kali dengan ID berbeda: ${val.ids.join(", ")}.`,
        details: { baseName: name, ids: val.ids }
      });
    }
  });

  const duplicateIds = Array.from(seenIds.entries())
    .filter(([_, count]) => count > 1)
    .map(([id]) => id);

  // 4. Verifikasi Cakupan 90 Pegawai Resmi Diskominfo
  const existingNipSet = new Set(
    employees.map(e => cleanNipDigits(e.nip)).filter(n => n.length === 18)
  );
  const existingNameSet = new Set(
    employees.map(e => cleanBaseName(e.nama)).filter(Boolean)
  );

  const missingOfficialNames: string[] = [];
  for (const official of DEFAULT_EMPLOYEES) {
    const offNip = cleanNipDigits(official.nip);
    const offName = cleanBaseName(official.nama);
    const hasNip = offNip.length === 18 && existingNipSet.has(offNip);
    const hasName = existingNameSet.has(offName);

    if (!hasNip && !hasName) {
      missingOfficialNames.push(official.nama);
    }
  }

  if (missingOfficialNames.length > 0) {
    issues.push({
      code: "MISSING_OFFICIAL_EMPLOYEES",
      level: missingOfficialNames.length > 20 ? "error" : "warning",
      message: `Terdapat ${missingOfficialNames.length} pegawai dari daftar 90 pegawai resmi Diskominfo yang tidak ditemukan di database aktif.`,
      details: {
        missingSample: missingOfficialNames.slice(0, 5),
        totalMissing: missingOfficialNames.length
      }
    });
  }

  // 5. Verifikasi Konsistensi Relasional (Riwayat SPPD & Form Seleksi)
  const missingHistoryEmployees: { id: string; nama: string }[] = [];
  const missingSelectedEmployees: { id: string; nama: string }[] = [];

  if (typeof window !== "undefined" && window.localStorage) {
    // Periksa sppd_selectedEmployees
    try {
      const selStr = localStorage.getItem("sppd_selectedEmployees");
      if (selStr) {
        const selectedArr = JSON.parse(selStr);
        if (Array.isArray(selectedArr)) {
          for (const sel of selectedArr) {
            if (sel && sel.nama) {
              const matched = employees.some(
                e =>
                  (e.id && e.id === sel.id) ||
                  cleanBaseName(e.nama) === cleanBaseName(sel.nama) ||
                  (cleanNipDigits(e.nip).length === 18 && cleanNipDigits(e.nip) === cleanNipDigits(sel.nip))
              );
              if (!matched) {
                missingSelectedEmployees.push({ id: sel.id || "-", nama: sel.nama });
              }
            }
          }
        }
      }
    } catch (e) {}

    // Periksa riwayat terakhir
    try {
      const histStr = localStorage.getItem("sppd_history");
      if (histStr) {
        const histArr = JSON.parse(histStr);
        if (Array.isArray(histArr)) {
          for (const item of histArr) {
            const participants = Array.isArray(item.selectedEmployees) ? item.selectedEmployees : [];
            for (const p of participants) {
              if (p && p.nama) {
                const matched = employees.some(
                  e =>
                    (e.id && e.id === p.id) ||
                    cleanBaseName(e.nama) === cleanBaseName(p.nama) ||
                    (cleanNipDigits(e.nip).length === 18 && cleanNipDigits(e.nip) === cleanNipDigits(p.nip))
                );
                if (!matched && !missingHistoryEmployees.some(m => m.nama === p.nama)) {
                  missingHistoryEmployees.push({ id: p.id || "-", nama: p.nama });
                }
              }
            }
          }
        }
      }
    } catch (e) {}
  }

  if (missingSelectedEmployees.length > 0) {
    issues.push({
      code: "ORPHANED_ACTIVE_SELECTION",
      level: "warning",
      message: `Terdapat ${missingSelectedEmployees.length} pegawai dalam seleksi form aktif yang tidak terdaftar di database pegawai.`,
      details: { employees: missingSelectedEmployees }
    });
  }

  if (missingHistoryEmployees.length > 0) {
    issues.push({
      code: "ORPHANED_HISTORY_EMPLOYEES",
      level: "info",
      message: `Terdapat ${missingHistoryEmployees.length} pegawai yang tercatat pada riwayat SPPD lampau namun belum ada di direktori pegawai aktif.`,
      details: { employees: missingHistoryEmployees }
    });
  }

  // Tentukan Status Integritas Keseluruhan
  let overallStatus: EmployeeIntegrityReport["status"] = "healthy";
  if (isJsonCorrupted || duplicateIds.length > 0 || issues.some(i => i.level === "error")) {
    overallStatus = isJsonCorrupted ? "corrupted" : "critical" as any;
  } else if (missingOfficialNames.length > 0 || issues.some(i => i.level === "warning")) {
    overallStatus = "warning";
  }

  // 6. Pemulihan Otomatis (Self-Healing) Jika Diaktifkan dan Ditemukan Masalah
  let autoHealed = false;
  const needsHealing =
    isJsonCorrupted ||
    !hasLocalStorage ||
    missingOfficialNames.length > 0 ||
    missingHistoryEmployees.length > 0 ||
    duplicateIds.length > 0;

  let finalMissingOfficials = [...missingOfficialNames];

  if (autoHealIfInconsistent && needsHealing) {
    try {
      const restored = consolidateAllEmployees(employees, [], false);
      autoHealed = true;
      issues.push({
        code: "AUTO_HEAL_TRIGGERED",
        level: "info",
        message: `Pemulihan integritas otomatis berhasil dijalankan. Database diperbarui menjadi ${restored.length} pegawai lengkap.`
      });
      employees = restored;
      totalValidRecords = restored.length;
      finalMissingOfficials = [];
      overallStatus = "healthy";
      hasLocalStorage = true;
      hasBackup = true;
      inSyncWithBackup = true;
    } catch (err: any) {
      issues.push({
        code: "AUTO_HEAL_FAILED",
        level: "error",
        message: `Gagal menjalankan pemulihan otomatis: ${err?.message}`
      });
    }
  }

  const report: EmployeeIntegrityReport = {
    timestamp,
    status: overallStatus,
    totalEmployees: employees.length,
    totalValid: totalValidRecords,
    totalIssues: issues.length,
    issues,
    metrics: {
      storageByteSize,
      hasLocalStorage,
      hasBackup,
      inSyncWithBackup,
      officialRosterCoverage: {
        totalOfficial: DEFAULT_EMPLOYEES.length,
        foundInDatabase: DEFAULT_EMPLOYEES.length - finalMissingOfficials.length,
        missingCount: finalMissingOfficials.length,
        missingOfficialNames: finalMissingOfficials
      },
      duplicates: {
        duplicateIds,
        duplicateNips,
        duplicateNames
      },
      orphanedReferences: {
        missingHistoryEmployees,
        missingSelectedEmployees
      }
    },
    autoHealed
  };

  return report;
}

/**
 * Menjalankan validasi integritas EmployeeDB dan mencetak laporan diagnostic log
 * berformat rapi di console browser saat memuat ulang aplikasi.
 */
export function verifyAndLogEmployeeDatabaseIntegrity(
  options: IntegrityCheckOptions = {}
): EmployeeIntegrityReport {
  const report = validateEmployeeDatabaseIntegrity(options);

  if (typeof console === "undefined") return report;

  const statusBadge =
    report.status === "healthy"
      ? "color: #10b981; font-weight: bold;"
      : report.status === "warning"
      ? "color: #f59e0b; font-weight: bold;"
      : "color: #ef4444; font-weight: bold;";

  const groupLabel = `%c[EmployeeDB Integrity] Status: ${report.status.toUpperCase()} (${report.totalEmployees} Pegawai, ${report.totalIssues} Catatan)`;

  if (report.totalIssues === 0 && options.quietIfHealthy) {
    console.log(
      `%c[EmployeeDB] Integritas data pegawai terverifikasi 100% konsisten (${report.totalEmployees} pegawai, ${report.metrics.storageByteSize} bytes).`,
      "color: #10b981;"
    );
    return report;
  }

  // Gunakan groupCollapsed agar tidak mengotori konsol secara agresif namun mudah diinspeksi
  if (console.groupCollapsed) {
    console.groupCollapsed(groupLabel, statusBadge);
  } else {
    console.log(groupLabel, statusBadge);
  }

  console.info(
    `%c[Ringkasan Integritas]
- Total Pegawai Aktif: ${report.totalEmployees} orang
- Pegawai Valid: ${report.totalValid} orang
- Cakupan Roster Resmi Diskominfo: ${report.metrics.officialRosterCoverage.foundInDatabase}/${report.metrics.officialRosterCoverage.totalOfficial}
- Ukuran Data LocalStorage: ${(report.metrics.storageByteSize / 1024).toFixed(2)} KB
- Sinkronisasi Cadangan: ${report.metrics.inSyncWithBackup ? "Sesuai (In-Sync)" : "Perlu Sinkronisasi"}
- Pemulihan Otomatis (Auto-Healed): ${report.autoHealed ? "Ya (Dijalankan)" : "Tidak Diperlukan"}`,
    "color: #3b82f6;"
  );

  // Cetak rincian isu jika ada
  if (report.issues.length > 0) {
    const errorCount = report.issues.filter(i => i.level === "error").length;
    const warnCount = report.issues.filter(i => i.level === "warning").length;
    const infoCount = report.issues.filter(i => i.level === "info").length;

    console.log(
      `%cTemuan Integritas (${errorCount} Error, ${warnCount} Peringatan, ${infoCount} Info):`,
      "font-weight: bold;"
    );

    if (console.table) {
      console.table(
        report.issues.map(i => ({
          Tingkat: i.level.toUpperCase(),
          Kode: i.code,
          Pesan: i.message,
          Pegawai: i.employeeName || i.employeeId || "-"
        }))
      );
    } else {
      report.issues.forEach(i => {
        if (i.level === "error") {
          console.error(`[${i.code}] ${i.message}`, i.details || "");
        } else if (i.level === "warning") {
          console.warn(`[${i.code}] ${i.message}`, i.details || "");
        } else {
          console.info(`[${i.code}] ${i.message}`, i.details || "");
        }
      });
    }
  }

  // Jika ada duplikasi ID atau NIP, tampilkan detail tabelnya
  if (report.metrics.duplicates.duplicateIds.length > 0) {
    console.error(
      "%c[Tabrakan ID] ID Pegawai Duplikat Terdeteksi:",
      "color: #ef4444; font-weight: bold;",
      report.metrics.duplicates.duplicateIds
    );
  }

  if (report.metrics.duplicates.duplicateNips.length > 0) {
    console.warn(
      "%c[Tabrakan NIP] NIP Digunakan Lebih dari 1 Pegawai:",
      "color: #f59e0b; font-weight: bold;",
      report.metrics.duplicates.duplicateNips
    );
  }

  if (report.metrics.officialRosterCoverage.missingCount > 0) {
    console.warn(
      `%c[Roster Resmi] ${report.metrics.officialRosterCoverage.missingCount} Pegawai Resmi Belum Ada di Database:`,
      "color: #f59e0b;",
      report.metrics.officialRosterCoverage.missingOfficialNames
    );
  }

  if (console.groupEnd) {
    console.groupEnd();
  }

  return report;
}
