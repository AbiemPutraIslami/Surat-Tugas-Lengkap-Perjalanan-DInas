import { Employee } from "@/types";
import { DEFAULT_EMPLOYEES } from "./initial-employees";
import { generateId } from "./utils";

// The legacy starter list is now replaced by the authentic 90 employees from the Vercel production DB
export const LEGACY_DEFAULT_EMPLOYEES: Employee[] = [];

// Clean NIP digits
export function cleanNipDigits(nip?: string): string {
  return (nip || "").replace(/\D/g, "");
}

// Check if NIP is all zeros (common non-ASN placeholder like 00000000 000000 0 000)
export function isPlaceholderZeroNip(nip?: string): boolean {
  const digits = cleanNipDigits(nip);
  return digits.length > 0 && /^0+$/.test(digits);
}

// Clean Indonesian base name (strips title degrees after comma and honorific prefixes)
export function cleanBaseName(name?: string): string {
  if (!name) return "";
  // Take part before comma (where academic titles usually reside)
  let s = name.split(",")[0] || "";
  // Remove common Indonesian honorific prefixes
  s = s.replace(/\b(dr|ir|drs|dra|prof|h|hj)\b\.?\s*/gi, "");
  // Keep only alphanumeric characters
  return s.toLowerCase().replace(/[^a-z0-9]/g, "").trim();
}

// Check if NIP is a valid ASN 18-digit NIP
export function isASN18DigitNip(nip?: string): boolean {
  const digits = cleanNipDigits(nip);
  return digits.length === 18 && !/^0+$/.test(digits);
}

// Manage explicitly deleted employee keys so regular merges don't accidentally revive deleted entries
const DELETED_KEYS_STORAGE = "sppd_deleted_employee_keys";

export function getDeletedEmployeeKeys(): Set<string> {
  if (typeof window === "undefined" || !window.localStorage) return new Set();
  try {
    const raw = localStorage.getItem(DELETED_KEYS_STORAGE);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch (e) {}
  return new Set();
}

export function markEmployeeAsDeleted(id: string, emp?: Employee) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const set = getDeletedEmployeeKeys();
    if (id) set.add(id);
    if (emp) {
      const nipDigits = cleanNipDigits(emp.nip);
      if (nipDigits.length === 18 && !isPlaceholderZeroNip(emp.nip)) {
        set.add(`nip:${nipDigits}`);
      }
    }
    localStorage.setItem(DELETED_KEYS_STORAGE, JSON.stringify(Array.from(set)));
  } catch (e) {}
}

export function unmarkEmployeeAsDeleted(emp: Partial<Employee> | string) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const set = getDeletedEmployeeKeys();
    if (typeof emp === "string") {
      set.delete(emp);
    } else {
      if (emp.id) set.delete(emp.id);
      const nipDigits = cleanNipDigits(emp.nip);
      if (nipDigits) set.delete(`nip:${nipDigits}`);
      const baseName = cleanBaseName(emp.nama);
      if (baseName) set.delete(`name:${baseName}`);
    }
    localStorage.setItem(DELETED_KEYS_STORAGE, JSON.stringify(Array.from(set)));
  } catch (e) {}
}

export function clearDeletedEmployeeKeys() {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    localStorage.removeItem(DELETED_KEYS_STORAGE);
  } catch (e) {}
}

// Extract employees from all possible local browser stores
export function extractLocalEmployeeSources(): Employee[] {
  const extracted: Employee[] = [];
  if (typeof window === "undefined" || !window.localStorage) return extracted;

  // 1. Current or previous sppd_employees_backup
  try {
    const backup = localStorage.getItem("sppd_employees_backup");
    if (backup) {
      const parsed = JSON.parse(backup);
      if (Array.isArray(parsed)) {
        for (const e of parsed) {
          if (e && e.nama) extracted.push(e);
        }
      }
    }
  } catch (e) {}

  // 2. sppd_selectedEmployees (active form selection)
  try {
    const sel = localStorage.getItem("sppd_selectedEmployees");
    if (sel) {
      const parsed = JSON.parse(sel);
      if (Array.isArray(parsed)) {
        for (const e of parsed) {
          if (e && e.nama) extracted.push(e);
        }
      }
    }
  } catch (e) {}

  // 3. sppd_history (every past SPPD trip stores the exact employees involved)
  try {
    const hist = localStorage.getItem("sppd_history");
    if (hist) {
      const parsed = JSON.parse(hist);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (Array.isArray(item.selectedEmployees)) {
            for (const e of item.selectedEmployees) {
              if (e && e.nama) extracted.push(e);
            }
          }
          if (Array.isArray(item.employees)) {
            for (const e of item.employees) {
              if (e && e.nama) extracted.push(e);
            }
          }
          // Also inspect officials embedded in the letter
          if (item.suratData?.pejabatPenandatangan?.nama) {
            extracted.push({
              id: `emp-pa-${generateId()}`,
              nama: item.suratData.pejabatPenandatangan.nama,
              nip: item.suratData.pejabatPenandatangan.nip || "-",
              pangkat: "Pembina",
              jabatan: item.suratData.pejabatPenandatangan.jabatan || "Pengguna Anggaran",
              bidang: "Sekretariat"
            });
          }
          if (item.suratData?.bendahara?.nama) {
            extracted.push({
              id: `emp-bnd-${generateId()}`,
              nama: item.suratData.bendahara.nama,
              nip: item.suratData.bendahara.nip || "-",
              pangkat: "Penata",
              jabatan: "Bendahara Pengeluaran",
              bidang: "Sekretariat"
            });
          }
        }
      }
    }
  } catch (e) {}

  // 4. Drafts saved in localStorage (sppd_draft_*)
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("sppd_draft_")) {
        const itemStr = localStorage.getItem(key);
        if (itemStr) {
          const draft = JSON.parse(itemStr);
          if (Array.isArray(draft.selectedEmployees)) {
            for (const e of draft.selectedEmployees) {
              if (e && e.nama) extracted.push(e);
            }
          }
        }
      }
    }
  } catch (e) {}

  return extracted;
}

// Unified multi-source smart merger that NEVER drops employees
export function smartMergeEmployees(
  sources: Employee[][],
  ignoreDeleted: boolean = false
): Employee[] {
  const merged: Employee[] = [];
  const idMap = new Map<string, number>(); // document ID -> index in merged
  const nipMap = new Map<string, number>(); // 18-digit ASN NIP -> index in merged
  const nameMap = new Map<string, number>(); // cleanBaseName -> index in merged
  const usedIds = new Set<string>();

  const deletedKeys = ignoreDeleted ? new Set<string>() : getDeletedEmployeeKeys();

  const registerEmployee = (e: Employee, isCurrentActive: boolean = false) => {
    if (!e || !e.nama || typeof e.nama !== "string" || !e.nama.trim()) return;

    const rawNip = (e.nip || "").trim();
    const cleanNip = cleanNipDigits(rawNip);
    const hasValidNip = cleanNip.length === 18 && !isPlaceholderZeroNip(rawNip);
    const baseName = cleanBaseName(e.nama);

    // If ignoreDeleted is false and NOT part of the currently active database list,
    // check if user explicitly deleted this employee
    if (!ignoreDeleted && !isCurrentActive) {
      if (e.id && deletedKeys.has(e.id)) return;
      if (hasValidNip && deletedKeys.has(`nip:${cleanNip}`)) return;
    }

    // Match priority:
    // 1. Exact document ID
    // 2. Authentic 18-digit ASN NIP
    // 3. Exact base name (only for unkeyed / draft / legacy records without permanent database IDs)
    let matchIndex = -1;
    if (e.id && idMap.has(e.id)) {
      matchIndex = idMap.get(e.id)!;
    } else if (hasValidNip && nipMap.has(cleanNip)) {
      matchIndex = nipMap.get(cleanNip)!;
    } else if (baseName && nameMap.has(baseName) && (!e.id || e.id.startsWith("emp-") || e.id.startsWith("legacy-"))) {
      matchIndex = nameMap.get(baseName)!;
    }

    if (matchIndex >= 0) {
      // Existing employee found: enrich missing or weaker fields
      const existing = merged[matchIndex];
      const updated: Employee = {
        ...existing,
        // If existing had placeholder NIP but incoming has valid 18-digit NIP, use the valid one
        nip: (!isASN18DigitNip(existing.nip) && hasValidNip) ? rawNip : (existing.nip || rawNip),
        // If incoming has longer formal name with degree (e.g. includes comma), prefer it
        nama: (e.nama.length > existing.nama.length && e.nama.includes(",")) ? e.nama : existing.nama,
        // Enrich empty/dash fields
        pangkat: (existing.pangkat && existing.pangkat !== "-" ? existing.pangkat : e.pangkat) || existing.pangkat || "-",
        golongan: (existing.golongan && existing.golongan !== "-" ? existing.golongan : e.golongan) || existing.golongan || "-",
        jabatan: (existing.jabatan && existing.jabatan !== "-" ? existing.jabatan : e.jabatan) || existing.jabatan || "-",
        bidang: (existing.bidang && existing.bidang !== "-" ? existing.bidang : e.bidang) || existing.bidang || "Sekretariat"
      };
      merged[matchIndex] = updated;

      if (hasValidNip && !nipMap.has(cleanNip)) {
        nipMap.set(cleanNip, matchIndex);
      }
    } else {
      // New distinct employee: ensure ID is unique and non-colliding
      let finalId = e.id || `emp-${generateId()}`;
      if (usedIds.has(finalId)) {
        finalId = `${finalId}-${generateId()}`;
      }
      usedIds.add(finalId);

      const newEmp: Employee = {
        id: finalId,
        nama: e.nama.trim(),
        nip: rawNip || "-",
        pangkat: e.pangkat || "-",
        golongan: e.golongan || "-",
        jabatan: e.jabatan || "-",
        bidang: e.bidang || "Sekretariat"
      };

      const newIdx = merged.length;
      merged.push(newEmp);

      idMap.set(finalId, newIdx);
      if (hasValidNip) {
        nipMap.set(cleanNip, newIdx);
      }
      if (baseName) {
        nameMap.set(baseName, newIdx);
      }
    }
  };

  // Process all provided sources in order (source 0 is current active local database)
  for (let sIdx = 0; sIdx < sources.length; sIdx++) {
    const list = sources[sIdx];
    const isCurrentActive = sIdx === 0;
    if (Array.isArray(list)) {
      for (const emp of list) {
        registerEmployee(emp, isCurrentActive);
      }
    }
  }

  return merged;
}

// Master consolidator: merges active local employees, historical data, drafts, Firestore (if provided), and official defaults
export function consolidateAllEmployees(
  currentLocalEmployees: Employee[] = [],
  firestoreEmployees: Employee[] = [],
  forceResetDeleted: boolean = false,
  options: { persist?: boolean; dispatchEvent?: boolean } = {}
): Employee[] {
  const shouldPersist = options.persist ?? true;
  const shouldDispatch = options.dispatchEvent ?? shouldPersist;

  if (forceResetDeleted) {
    clearDeletedEmployeeKeys();
  }

  const localSources = extractLocalEmployeeSources();

  // Combine:
  // 1. Current local employees (highest priority for user edits)
  // 2. Firestore employees (from cloud)
  // 3. Historical sources from past SPPD trips and drafts
  // 4. The 90 official DEFAULT_EMPLOYEES (guarantees complete Diskominfo roster)
  // 5. The original legacy defaults (guarantees old starter data is recognized)
  const merged = smartMergeEmployees(
    [
      currentLocalEmployees,
      firestoreEmployees,
      localSources,
      DEFAULT_EMPLOYEES,
      LEGACY_DEFAULT_EMPLOYEES
    ],
    forceResetDeleted
  );

  // Save to localStorage and backup only when requested and data actually changed
  if (shouldPersist && typeof window !== "undefined" && window.localStorage) {
    try {
      const nextSerialized = JSON.stringify(merged);
      const prevSerialized = localStorage.getItem("sppd_employees");
      if (forceResetDeleted || prevSerialized !== nextSerialized) {
        localStorage.setItem("sppd_employees", nextSerialized);
        localStorage.setItem("sppd_employees_backup", nextSerialized);
        if (shouldDispatch) {
          window.dispatchEvent(new CustomEvent("sppd_employees_updated", { detail: merged }));
        }
      }
    } catch (e) {}
  }

  return merged;
}
