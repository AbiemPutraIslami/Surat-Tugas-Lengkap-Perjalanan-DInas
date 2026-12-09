import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  getDoc,
  limit,
  getDocFromServer,
  Unsubscribe,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "./firebase";
import { Employee, HistoryItem, ActivityLog, UserStamp } from "@/types";
import { DEFAULT_EMPLOYEES } from "./initial-employees";
import {
  consolidateAllEmployees,
  markEmployeeAsDeleted,
  clearDeletedEmployeeKeys,
  unmarkEmployeeAsDeleted,
} from "./employee-sync";
import {
  validateEmployeeDatabaseIntegrity,
  verifyAndLogEmployeeDatabaseIntegrity,
} from "./employee-integrity";
import { TemplateStorage, TemplateItem, SaveTemplateResult } from "./template-storage";
import { ServerAPI, hasServerToken, getServerUser } from "./server-api";

export { DEFAULT_EMPLOYEES, validateEmployeeDatabaseIntegrity, verifyAndLogEmployeeDatabaseIntegrity };
export type { TemplateItem, SaveTemplateResult };

export interface AllowedEmailEntry {
  email: string;
  role: "admin" | "user";
  addedBy?: string;
  createdAt?: string;
}

export interface ResolvedAccessResult {
  status: "authorized" | "pending";
  role: "admin" | "user" | "viewer";
}

export function isBootstrappedAdminEmail(email?: string | null, emailVerified?: boolean): boolean {
  const clean = (email || "").trim().toLowerCase();
  if (!clean) return false;
  if (clean === "admin@sppd.local" || clean === "superadmin@sppd.local") return true;
  if (clean === "abiemputra1@gmail.com") {
    return emailVerified !== false;
  }
  return false;
}

// Non-blocking resilient connection check
export async function testFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error: any) {
    console.warn("Firestore status: Standby / authenticated access.", error?.message || "");
  }
}

function getCurrentUserStamp(): UserStamp {
  const srvUser = getServerUser();
  if (srvUser) {
    return {
      email: srvUser.email || srvUser.username || "pengguna@sppd.local",
      name: srvUser.displayName || srvUser.username || "Pengguna",
      timestamp: new Date().toISOString(),
    };
  }
  const user = auth.currentUser;
  const email = user?.email || "pengguna@sppd.local";
  const name = user?.displayName || email.split("@")[0] || "Pengguna";
  return {
    email,
    name,
    timestamp: new Date().toISOString(),
  };
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const msg = error instanceof Error ? error.message : String(error);
  console.warn(`[Storage Notice] ${operationType} on ${path || "document"}: ${msg}`);
}

/**
 * Helper to bind a Firestore listener strictly to Firebase Auth state,
 * preventing unauthenticated permission-denied errors and cleanly detaching on logout.
 */
function bindAuthFirestoreListener(attachFn: () => Unsubscribe): Unsubscribe {
  let firestoreUnsub: Unsubscribe | null = null;
  let lastUid: string | null = null;

  const detach = () => {
    if (firestoreUnsub) {
      try {
        firestoreUnsub();
      } catch {}
      firestoreUnsub = null;
    }
  };

  const authUnsub = onAuthStateChanged(auth, (usr) => {
    const nextUid = usr?.uid || null;
    if (nextUid !== lastUid) {
      lastUid = nextUid;
      detach();
      if (nextUid) {
        try {
          firestoreUnsub = attachFn();
        } catch (err) {
          console.warn("[Firestore Listener] Failed to attach:", err);
        }
      }
    }
  });

  if (auth.currentUser) {
    lastUid = auth.currentUser.uid;
    try {
      firestoreUnsub = attachFn();
    } catch (err) {
      console.warn("[Firestore Listener] Failed initial attach:", err);
    }
  }

  return () => {
    authUnsub();
    detach();
  };
}

function bindDualListener(
  firestoreAttachFn: () => Unsubscribe,
  serverPullFn: () => Promise<void> | void
): Unsubscribe {
  const unsubFirestore = bindAuthFirestoreListener(firestoreAttachFn);

  const onServerAuth = (e: any) => {
    if (e?.detail?.active && hasServerToken()) {
      Promise.resolve(serverPullFn()).catch(() => {});
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("sppd_server_auth_changed", onServerAuth);
  }

  if (hasServerToken()) {
    Promise.resolve(serverPullFn()).catch(() => {});
  }

  return () => {
    unsubFirestore();
    if (typeof window !== "undefined") {
      window.removeEventListener("sppd_server_auth_changed", onServerAuth);
    }
  };
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const result: Record<string, any> = {};
    Object.entries(value as Record<string, any>).forEach(([k, v]) => {
      if (k === "__proto__" || k === "constructor" || k === "prototype") return;
      if (v !== undefined) {
        result[k] = stripUndefined(v);
      }
    });
    return result as T;
  }
  return value;
}

function sanitizeDocId(rawId?: string, prefix: string = "doc"): string {
  const cleaned = (rawId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "-")
    .slice(0, 128);
  if (cleaned && /^[a-zA-Z0-9_\-]+$/.test(cleaned)) return cleaned;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 7)}`;
}

function sanitizeEmployeeForFirestore(emp: Partial<Employee> & { id?: string }): Employee {
  return {
    id: sanitizeDocId(emp.id, "emp"),
    nama: (emp.nama || "Tanpa Nama").trim().slice(0, 200) || "Tanpa Nama",
    nip: (emp.nip || "-").trim().slice(0, 100) || "-",
    pangkat: (emp.pangkat || "-").trim().slice(0, 100) || "-",
    golongan: (emp.golongan || "-").trim().slice(0, 100) || "-",
    jabatan: (emp.jabatan || "Staff").trim().slice(0, 100) || "Staff",
    bidang: (emp.bidang || "Sekretariat").trim().slice(0, 100) || "Sekretariat",
  };
}

function computeHistoryTotalBiaya(item: HistoryItem): number {
  const biayaMap = item.biayaMap || {};
  const selected = item.selectedEmployees || [];
  if (selected.length > 0) {
    return selected.reduce((sum, emp) => {
      const items = biayaMap[emp.id] || [];
      return sum + items.reduce((s: number, i: any) => s + (i?.jumlah || 0), 0);
    }, 0);
  }
  return Object.values(biayaMap)
    .flat()
    .reduce((s: number, i: any) => s + (i?.jumlah || 0), 0);
}

// Local Storage Helper Functions
function getLocalEmployees(): Employee[] {
  try {
    const saved = localStorage.getItem("sppd_employees");
    let parsed: Employee[] = [];
    if (saved) {
      const p = JSON.parse(saved);
      if (Array.isArray(p)) parsed = p;
    }
    return consolidateAllEmployees(parsed);
  } catch (e) {
    return consolidateAllEmployees([]);
  }
}

function saveLocalEmployees(data: Employee[]) {
  try {
    localStorage.setItem("sppd_employees", JSON.stringify(data));
    localStorage.setItem("sppd_employees_backup", JSON.stringify(data));
    window.dispatchEvent(new CustomEvent("sppd_employees_updated", { detail: data }));
  } catch (e) {}
}

// IndexedDB durable storage for History
const HIST_DB_NAME = "sppd_history_db";
const HIST_DB_VERSION = 1;
const HIST_STORE_NAME = "history_records";

function openHistoryIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB not supported"));
    }
    const req = indexedDB.open(HIST_DB_NAME, HIST_DB_VERSION);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(HIST_STORE_NAME)) {
        idb.createObjectStore(HIST_STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveHistoryToIndexedDB(items: HistoryItem[]) {
  try {
    const idb = await openHistoryIndexedDB();
    const tx = idb.transaction(HIST_STORE_NAME, "readwrite");
    const store = tx.objectStore(HIST_STORE_NAME);
    for (const item of items) {
      if (item && item.id) {
        store.put(item);
      }
    }
  } catch (e) {}
}

async function deleteHistoryFromIndexedDB(id: string) {
  try {
    const idb = await openHistoryIndexedDB();
    const tx = idb.transaction(HIST_STORE_NAME, "readwrite");
    const store = tx.objectStore(HIST_STORE_NAME);
    store.delete(id);
  } catch (e) {}
}

async function loadHistoryFromIndexedDB(): Promise<HistoryItem[]> {
  try {
    const idb = await openHistoryIndexedDB();
    return new Promise((resolve) => {
      const tx = idb.transaction(HIST_STORE_NAME, "readonly");
      const store = tx.objectStore(HIST_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? req.result : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch (e) {
    return [];
  }
}

function getLocalHistory(): HistoryItem[] {
  const itemMap = new Map<string, HistoryItem>();

  const ingestList = (storageKey: string) => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          parsed.forEach((it) => {
            if (it && it.id && !itemMap.has(it.id)) itemMap.set(it.id, it);
          });
        }
      }
    } catch (e) {}
  };

  ingestList("sppd_history");
  ingestList("sppd_history_backup");
  ingestList("sppd_history_archive_v1");

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("sppd_hist_item_")) {
        const raw = localStorage.getItem(key);
        if (raw) {
          try {
            const it = JSON.parse(raw);
            if (it && it.id && !itemMap.has(it.id)) {
              itemMap.set(it.id, it);
            }
          } catch (e) {}
        }
      }
    }
  } catch (e) {}

  const list = Array.from(itemMap.values());
  list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return list;
}

let lastSavedHistoryFingerprint = "";

function saveLocalHistory(data: HistoryItem[], dispatchIfSame = false) {
  const fingerprint = JSON.stringify(
    data.map((d) => `${d.id}:${d.updatedBy?.timestamp || d.createdAt}:${d.title}:${d.selectedEmployees?.length || 0}`)
  );
  const changed = fingerprint !== lastSavedHistoryFingerprint;
  lastSavedHistoryFingerprint = fingerprint;

  try {
    localStorage.setItem("sppd_history", JSON.stringify(data));
  } catch (e) {
    console.warn("Storage quota limit reached on sppd_history, relying on backup and IDB");
  }

  try {
    localStorage.setItem("sppd_history_backup", JSON.stringify(data));
  } catch (e) {}

  try {
    if (data.length > 0) {
      localStorage.setItem("sppd_history_archive_v1", JSON.stringify(data));
    }
  } catch (e) {}

  data.forEach((item) => {
    if (item && item.id) {
      try {
        localStorage.setItem(`sppd_hist_item_${item.id}`, JSON.stringify(item));
      } catch (e) {}
    }
  });

  saveHistoryToIndexedDB(data).catch(() => {});

  if (changed || dispatchIfSame) {
    window.dispatchEvent(new CustomEvent("sppd_history_updated", { detail: data }));
  }
}

function getIdSetFromStorage(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((v): v is string => typeof v === "string" && v.length > 0));
      }
    }
  } catch (e) {}
  return new Set();
}

function saveIdSetToStorage(storageKey: string, ids: Set<string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(ids).slice(-1000)));
  } catch (e) {}
}

function addIdToStorageSet(storageKey: string, id: string): void {
  if (!id) return;
  const set = getIdSetFromStorage(storageKey);
  set.add(id);
  saveIdSetToStorage(storageKey, set);
}

function removeIdFromStorageSet(storageKey: string, id: string): void {
  if (!id) return;
  const set = getIdSetFromStorage(storageKey);
  if (set.delete(id)) {
    saveIdSetToStorage(storageKey, set);
  }
}

function pruneStaleLocalHistoryItems(validIds: Set<string>): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("sppd_hist_item_")) {
        const itemId = key.slice("sppd_hist_item_".length);
        if (!validIds.has(itemId)) {
          keysToRemove.push(key);
        }
      }
    }
    keysToRemove.forEach((k) => {
      const itemId = k.slice("sppd_hist_item_".length);
      localStorage.removeItem(k);
      deleteHistoryFromIndexedDB(itemId).catch(() => {});
    });
  } catch (e) {}
}

export const RoleDB = {
  /**
   * Resolves authentic access level against Firebase Firestore (never trusts localStorage).
   * Bootstrapped admins, approved userRoles ('admin'/'user'), or verified pre-approved emails
   * in allowedEmails get 'authorized'. New/unapproved users are recorded as 'viewer' and gated.
   */
  resolveUserAccess: async (
    uid: string,
    email: string,
    emailVerified: boolean
  ): Promise<ResolvedAccessResult> => {
    const rawEmail = (email || "").trim();
    const cleanEmail = rawEmail.toLowerCase();

    const checkAllowedEmail = async (): Promise<"admin" | "user" | null> => {
      if (!emailVerified || !rawEmail) return null;
      const candidates = Array.from(new Set([rawEmail, cleanEmail].filter(Boolean)));
      for (const candidate of candidates) {
        try {
          const allowRef = doc(db, "allowedEmails", candidate);
          let allowSnap;
          try {
            allowSnap = await getDocFromServer(allowRef);
          } catch {
            allowSnap = await getDoc(allowRef);
          }
          if (allowSnap.exists()) {
            const r = allowSnap.data()?.role;
            if (r === "admin" || r === "user") return r;
          }
        } catch {
          // Ignore missing / permission errors
        }
      }
      return null;
    };

    // 1. Bootstrapped admin check
    if (isBootstrappedAdminEmail(cleanEmail, emailVerified)) {
      try {
        const roleRef = doc(db, "userRoles", uid);
        const snap = await getDoc(roleRef);
        if (!snap.exists() || snap.data()?.role !== "admin") {
          await setDoc(roleRef, { id: uid, email: rawEmail || cleanEmail, role: "admin" });
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `userRoles/${uid}`);
      }
      return { status: "authorized", role: "admin" };
    }

    // 2. Check existing userRoles/{uid} document from server
    const roleRef = doc(db, "userRoles", uid);
    let existingRole: string | null = null;
    let roleDocExists = false;

    try {
      let snap;
      try {
        snap = await getDocFromServer(roleRef);
      } catch {
        snap = await getDoc(roleRef);
      }
      if (snap.exists()) {
        roleDocExists = true;
        existingRole = snap.data()?.role || "viewer";
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.GET, `userRoles/${uid}`);
      throw e;
    }

    if (roleDocExists) {
      if (existingRole === "admin" || existingRole === "user") {
        return { status: "authorized", role: existingRole };
      }
      // Check if user is in allowedEmails (instant pre-approval for Google Sign-In)
      const preApproved = await checkAllowedEmail();
      if (preApproved) {
        return { status: "authorized", role: preApproved };
      }
      return { status: "pending", role: "viewer" };
    }

    // 3. First-time user: check pre-approved allowlist, otherwise create as 'viewer' (pending)
    const preApproved = await checkAllowedEmail();
    const initialRole: "admin" | "user" | "viewer" = preApproved || "viewer";

    await setDoc(roleRef, {
      id: uid,
      email: rawEmail || cleanEmail,
      role: initialRole,
    });

    if (initialRole === "admin" || initialRole === "user") {
      return { status: "authorized", role: initialRole };
    }
    return { status: "pending", role: "viewer" };
  },

  subscribeAll: (callback: (data: any[]) => void) => {
    const onUpdate = (e: any) => {
      if (e.detail) callback(e.detail);
    };
    window.addEventListener("sppd_roles_updated", onUpdate);

    const unsubAuth = bindAuthFirestoreListener(() => {
      const q = query(collection(db, "userRoles"));
      return onSnapshot(
        q,
        (snapshot) => {
          const roles: any[] = [];
          snapshot.forEach((d) => {
            roles.push({ ...d.data() });
          });
          callback(roles);
          window.dispatchEvent(new CustomEvent("sppd_roles_updated", { detail: roles }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, "userRoles");
        }
      );
    });

    return () => {
      window.removeEventListener("sppd_roles_updated", onUpdate);
      unsubAuth();
    };
  },

  updateRole: async (userId: string, email: string, role: string) => {
    try {
      const ref = doc(db, "userRoles", userId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, { role });
      } else {
        await setDoc(ref, { id: userId, email, role });
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `userRoles/${userId}`);
      throw e;
    }
  },

  deleteRole: async (userId: string) => {
    try {
      await deleteDoc(doc(db, "userRoles", userId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `userRoles/${userId}`);
      throw e;
    }
  },

  subscribeAllowedEmails: (callback: (data: AllowedEmailEntry[]) => void) => {
    return bindAuthFirestoreListener(() => {
      const q = query(collection(db, "allowedEmails"));
      return onSnapshot(
        q,
        (snapshot) => {
          const list: AllowedEmailEntry[] = [];
          snapshot.forEach((d) => {
            list.push({ ...(d.data() as AllowedEmailEntry) });
          });
          list.sort((a, b) => (a.email || "").localeCompare(b.email || ""));
          callback(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, "allowedEmails");
        }
      );
    });
  },

  addAllowedEmail: async (email: string, role: "admin" | "user") => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || cleanEmail.length < 4 || cleanEmail.length > 200 || !cleanEmail.includes("@")) {
      throw new Error("Format email tidak valid.");
    }
    const payload: AllowedEmailEntry = {
      email: cleanEmail,
      role,
      addedBy: auth.currentUser?.email || "admin",
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, "allowedEmails", cleanEmail), payload);
  },

  deleteAllowedEmail: async (emailId: string) => {
    await deleteDoc(doc(db, "allowedEmails", emailId));
  },
};

// Employees DB with Dual-Store Resiliency
export const EmployeeDB = {
  subscribe: (callback: (data: Employee[]) => void) => {
    callback(getLocalEmployees());

    const onUpdate = (e: any) => {
      if (e.detail) callback(e.detail);
    };
    window.addEventListener("sppd_employees_updated", onUpdate);

    const unsubDual = bindDualListener(
      () => {
        const q = query(collection(db, "employees"));
        return onSnapshot(
          q,
          (snapshot) => {
            const firestoreEmployees: Employee[] = [];
            snapshot.forEach((d) => firestoreEmployees.push({ ...d.data() } as Employee));
            const consolidated = consolidateAllEmployees(getLocalEmployees(), firestoreEmployees);
            callback(consolidated);
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, "employees");
            callback(getLocalEmployees());
          }
        );
      },
      async () => {
        try {
          const res = await ServerAPI.listEmployees();
          const serverEmployees: Employee[] = Array.isArray(res.employees) ? res.employees : [];
          const consolidated = consolidateAllEmployees(getLocalEmployees(), serverEmployees);
          saveLocalEmployees(consolidated);
          callback(consolidated);
          if (serverEmployees.length === 0 && consolidated.length > 0 && getServerUser()?.role === "admin") {
            ServerAPI.bulkSaveEmployees(consolidated).catch(() => {});
          }
        } catch (err) {
          console.warn("[EmployeeDB] Server sync notice:", err);
        }
      }
    );

    return () => {
      window.removeEventListener("sppd_employees_updated", onUpdate);
      unsubDual();
    };
  },

  add: async (emp: Employee) => {
    const cleanEmp = sanitizeEmployeeForFirestore(emp);
    unmarkEmployeeAsDeleted(cleanEmp);
    const current = getLocalEmployees();
    const existingIdx = current.findIndex((e) => e.id === cleanEmp.id);
    let updated: Employee[];
    if (existingIdx >= 0) {
      updated = [...current];
      updated[existingIdx] = cleanEmp;
    } else {
      updated = [cleanEmp, ...current];
    }
    saveLocalEmployees(updated);

    if (hasServerToken()) {
      try {
        await ServerAPI.saveEmployee(cleanEmp);
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, `api/employees/${cleanEmp.id}`);
      }
      return;
    }

    if (auth.currentUser) {
      try {
        await setDoc(doc(db, "employees", cleanEmp.id), stripUndefined(cleanEmp));
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, `employees/${cleanEmp.id}`);
      }
    }
  },

  update: async (id: string, newEmpData: Partial<Employee>) => {
    const current = getLocalEmployees();
    const existing = current.find((e) => e.id === id) || { id };
    const mergedClean = sanitizeEmployeeForFirestore({ ...existing, ...newEmpData, id });

    unmarkEmployeeAsDeleted(mergedClean);
    const updated = current.some((e) => e.id === id)
      ? current.map((e) => (e.id === id ? mergedClean : e))
      : [mergedClean, ...current];
    saveLocalEmployees(updated);

    if (hasServerToken()) {
      try {
        await ServerAPI.saveEmployee(mergedClean);
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `api/employees/${mergedClean.id}`);
      }
      return;
    }

    if (auth.currentUser) {
      try {
        await setDoc(doc(db, "employees", mergedClean.id), stripUndefined(mergedClean), { merge: true });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `employees/${mergedClean.id}`);
      }
    }
  },

  delete: async (id: string) => {
    const current = getLocalEmployees();
    const empToDelete = current.find((e) => e.id === id);
    markEmployeeAsDeleted(id, empToDelete);
    const updated = current.filter((e) => e.id !== id);
    saveLocalEmployees(updated);

    if (hasServerToken()) {
      try {
        await ServerAPI.deleteEmployee(id);
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `api/employees/${id}`);
      }
      return;
    }

    if (auth.currentUser) {
      try {
        await deleteDoc(doc(db, "employees", id));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `employees/${id}`);
      }
    }
  },

  bulkUpsert: async (employeesToUpsert: Employee[]): Promise<{ added: number; updated: number; total: number }> => {
    if (!Array.isArray(employeesToUpsert) || employeesToUpsert.length === 0) {
      return { added: 0, updated: 0, total: getLocalEmployees().length };
    }

    const current = getLocalEmployees();
    const finalMap = new Map<string, Employee>();
    for (const emp of current) {
      if (emp?.id) finalMap.set(emp.id, emp);
    }

    const sanitizedToSync: Employee[] = [];
    const newlyAdded: Employee[] = [];
    const seenNewIds = new Set<string>();
    let added = 0;
    let updated = 0;

    for (const raw of employeesToUpsert) {
      if (!raw || !raw.nama || !raw.nama.trim()) continue;

      const cleanEmp = sanitizeEmployeeForFirestore(raw);
      unmarkEmployeeAsDeleted(cleanEmp);
      sanitizedToSync.push(cleanEmp);

      if (finalMap.has(cleanEmp.id)) {
        finalMap.set(cleanEmp.id, cleanEmp);
        if (!seenNewIds.has(cleanEmp.id)) {
          updated++;
        }
      } else {
        finalMap.set(cleanEmp.id, cleanEmp);
        newlyAdded.push(cleanEmp);
        seenNewIds.add(cleanEmp.id);
        added++;
      }
    }

    const updatedExisting = current.map((emp) =>
      emp?.id && finalMap.has(emp.id) ? finalMap.get(emp.id)! : emp
    );
    const finalList = [...newlyAdded, ...updatedExisting];

    saveLocalEmployees(finalList);

    if (hasServerToken()) {
      ServerAPI.bulkSaveEmployees(sanitizedToSync).catch(() => {});
    } else if (auth.currentUser) {
      Promise.allSettled(
        sanitizedToSync.map((emp) =>
          setDoc(doc(db, "employees", emp.id), stripUndefined(emp), { merge: true }).catch((err) => {
            handleFirestoreError(err, OperationType.WRITE, `employees/${emp.id}`);
          })
        )
      ).catch(() => {});
    }

    return {
      added,
      updated,
      total: finalList.length,
    };
  },

  syncAndRestoreAllEmployees: async () => {
    clearDeletedEmployeeKeys();
    let cloudEmployees: Employee[] = [];
    if (hasServerToken()) {
      try {
        const res = await ServerAPI.listEmployees();
        cloudEmployees = Array.isArray(res.employees) ? res.employees : [];
      } catch (e) {}
    } else if (auth.currentUser) {
      try {
        const snap = await getDocs(collection(db, "employees"));
        snap.forEach((d) => cloudEmployees.push({ ...d.data() } as Employee));
      } catch (e) {}
    }

    const consolidated = consolidateAllEmployees(getLocalEmployees(), cloudEmployees, true);
    saveLocalEmployees(consolidated);

    if (hasServerToken()) {
      ServerAPI.bulkSaveEmployees(consolidated.map((emp) => sanitizeEmployeeForFirestore(emp))).catch(() => {});
    } else if (auth.currentUser) {
      Promise.allSettled(
        consolidated.map((emp) => {
          const clean = sanitizeEmployeeForFirestore(emp);
          return setDoc(doc(db, "employees", clean.id), clean, { merge: true }).catch(() => {});
        })
      ).catch(() => {});
    }

    return consolidated;
  },

  resetToVercelDatabase: async (): Promise<Employee[]> => {
    clearDeletedEmployeeKeys();
    saveLocalEmployees(DEFAULT_EMPLOYEES);
    try {
      localStorage.setItem("sppd_employees_backup", JSON.stringify(DEFAULT_EMPLOYEES));
      localStorage.setItem("sppd_employees_vercel_synced", "true");
      localStorage.setItem("sppd_employees_vercel_synced_v1", "true");
    } catch (e) {}

    if (hasServerToken()) {
      if (getServerUser()?.role === "admin") {
        ServerAPI.bulkSaveEmployees(DEFAULT_EMPLOYEES.map((emp) => sanitizeEmployeeForFirestore(emp))).catch(() => {});
      }
    } else if (auth.currentUser) {
      Promise.allSettled(
        DEFAULT_EMPLOYEES.map((emp) => {
          const clean = sanitizeEmployeeForFirestore(emp);
          return setDoc(doc(db, "employees", clean.id), clean, { merge: true }).catch(() => {});
        })
      ).catch(() => {});
    }

    return DEFAULT_EMPLOYEES;
  },

  resetToDefaultEmployees: async () => {
    return EmployeeDB.resetToVercelDatabase();
  },

  getAll: (): Employee[] => {
    return getLocalEmployees();
  },

  verifyIntegrity: (autoHeal: boolean = false) => {
    return verifyAndLogEmployeeDatabaseIntegrity({ autoHealIfInconsistent: autoHeal });
  },
};

// History DB with Dual-Store Resiliency
export const HistoryDB = {
  subscribe: (callback: (data: HistoryItem[]) => void) => {
    const initial = getLocalHistory();
    callback(initial);

    loadHistoryFromIndexedDB()
      .then((idbItems) => {
        if (idbItems && idbItems.length > 0) {
          const currentLocal = getLocalHistory();
          const mergedMap = new Map<string, HistoryItem>();
          currentLocal.forEach((it) => {
            if (it?.id) mergedMap.set(it.id, it);
          });
          let hasNewFromIDB = false;
          idbItems.forEach((it) => {
            if (it?.id && !mergedMap.has(it.id)) {
              mergedMap.set(it.id, it);
              hasNewFromIDB = true;
            }
          });
          if (hasNewFromIDB) {
            const merged = Array.from(mergedMap.values());
            merged.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
            saveLocalHistory(merged, true);
            callback(merged);
          }
        }
      })
      .catch(() => {});

    const onUpdate = (e: any) => {
      if (e.detail) callback(e.detail);
    };
    window.addEventListener("sppd_history_updated", onUpdate);

    const unsubDual = bindDualListener(
      () => {
        const q = query(collection(db, "history"));
        return onSnapshot(
          q,
          (snapshot) => {
            const remoteHistory: HistoryItem[] = [];
            snapshot.forEach((d) => {
              if (d.id.startsWith("draft_") || d.id.startsWith("auto-save-draft")) {
                return;
              }
              const docData = d.data();
              remoteHistory.push({
                id: docData.id || d.id,
                createdAt: docData.date || new Date().toISOString(),
                title: docData.data?.title || "Draf Tanpa Judul",
                suratData: docData.data?.suratData || {},
                selectedEmployees: Array.isArray(docData.data?.selectedEmployees)
                  ? docData.data.selectedEmployees
                  : [],
                biayaMap:
                  docData.data?.biayaMap && typeof docData.data.biayaMap === "object"
                    ? docData.data.biayaMap
                    : {},
                createdBy: docData.data?.createdBy || null,
                updatedBy: docData.data?.updatedBy || null,
                activityLogs: Array.isArray(docData.data?.activityLogs) ? docData.data.activityLogs : [],
              } as HistoryItem);
            });

            const deletedIds = getIdSetFromStorage("sppd_deleted_history_ids");
            const prevSyncedIds = getIdSetFromStorage("sppd_synced_history_ids");
            const remoteIds = new Set(remoteHistory.map((r) => r.id).filter(Boolean));
            const isAuthoritativeSnapshot = !snapshot.metadata.fromCache;

            const localNow = getLocalHistory();
            const mergedMap = new Map<string, HistoryItem>();

            localNow.forEach((item) => {
              if (!item || !item.id) return;
              if (deletedIds.has(item.id)) return;
              if (isAuthoritativeSnapshot && prevSyncedIds.has(item.id) && !remoteIds.has(item.id)) {
                return;
              }
              mergedMap.set(item.id, item);
            });

            remoteHistory.forEach((item) => {
              if (!item || !item.id) return;
              if (deletedIds.has(item.id)) return;
              const existing = mergedMap.get(item.id);
              if (
                !existing ||
                new Date(item.updatedBy?.timestamp || item.createdAt || 0).getTime() >=
                  new Date(existing.updatedBy?.timestamp || existing.createdAt || 0).getTime()
              ) {
                mergedMap.set(item.id, item);
              }
            });

            const finalMerged = Array.from(mergedMap.values());
            finalMerged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

            if (isAuthoritativeSnapshot) {
              const validIds = new Set(finalMerged.map((f) => f.id));
              pruneStaleLocalHistoryItems(validIds);
              saveIdSetToStorage("sppd_synced_history_ids", remoteIds);
            }

            saveLocalHistory(finalMerged, false);
            callback(finalMerged);

            if (isAuthoritativeSnapshot && auth.currentUser) {
              finalMerged.forEach((localItem) => {
                if (localItem && localItem.id && !remoteIds.has(localItem.id) && !prevSyncedIds.has(localItem.id)) {
                  const safeId = sanitizeDocId(localItem.id, "sppd");
                  setDoc(
                    doc(db, "history", safeId),
                    stripUndefined({
                      id: safeId,
                      date: (localItem.createdAt || new Date().toISOString()).slice(0, 50),
                      data: {
                        title: localItem.title,
                        suratData: localItem.suratData,
                        selectedEmployees: localItem.selectedEmployees,
                        biayaMap: localItem.biayaMap,
                        createdBy: localItem.createdBy,
                        updatedBy: localItem.updatedBy,
                        activityLogs: localItem.activityLogs,
                      },
                      type: "history",
                    })
                  )
                    .then(() => addIdToStorageSet("sppd_synced_history_ids", safeId))
                    .catch(() => {});
                }
              });
            }
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, "history");
            callback(getLocalHistory());
          }
        );
      },
      async () => {
        try {
          const res = await ServerAPI.listHistory();
          const remoteHistory: HistoryItem[] = Array.isArray(res.history) ? res.history : [];
          const isEphemeralServer = Boolean(res.ephemeral);
          const deletedIds = getIdSetFromStorage("sppd_deleted_history_ids");
          const prevSyncedIds = getIdSetFromStorage("sppd_synced_history_ids");
          const remoteIds = new Set(remoteHistory.map((r) => r.id).filter(Boolean));

          const localNow = getLocalHistory();
          const mergedMap = new Map<string, HistoryItem>();

          localNow.forEach((item) => {
            if (!item || !item.id) return;
            if (deletedIds.has(item.id)) return;
            // Never wipe local items if server is running on ephemeral storage (e.g. Vercel /tmp) or returned empty
            if (!isEphemeralServer && remoteHistory.length > 0 && prevSyncedIds.has(item.id) && !remoteIds.has(item.id)) {
              return;
            }
            mergedMap.set(item.id, item);
          });

          remoteHistory.forEach((item) => {
            if (!item || !item.id) return;
            if (deletedIds.has(item.id)) return;
            const existing = mergedMap.get(item.id);
            if (
              !existing ||
              new Date(item.updatedBy?.timestamp || item.createdAt || 0).getTime() >=
                new Date(existing.updatedBy?.timestamp || existing.createdAt || 0).getTime()
            ) {
              mergedMap.set(item.id, item);
            }
          });

          const finalMerged = Array.from(mergedMap.values());
          finalMerged.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

          if (!isEphemeralServer && remoteHistory.length > 0) {
            const validIds = new Set(finalMerged.map((f) => f.id));
            pruneStaleLocalHistoryItems(validIds);
            saveIdSetToStorage("sppd_synced_history_ids", remoteIds);
          } else if (remoteIds.size > 0) {
            const combined = new Set([...prevSyncedIds, ...remoteIds]);
            saveIdSetToStorage("sppd_synced_history_ids", combined);
          }

          saveLocalHistory(finalMerged, false);
          callback(finalMerged);

          for (const localItem of finalMerged) {
            if (
              localItem &&
              localItem.id &&
              !remoteIds.has(localItem.id) &&
              !deletedIds.has(localItem.id) &&
              (isEphemeralServer || remoteHistory.length === 0 || !prevSyncedIds.has(localItem.id))
            ) {
              ServerAPI.saveHistory(stripUndefined(localItem))
                .then(() => addIdToStorageSet("sppd_synced_history_ids", localItem.id))
                .catch(() => {});
            }
          }
        } catch (err) {
          console.warn("[HistoryDB] Server sync notice:", err);
        }
      }
    );

    return () => {
      window.removeEventListener("sppd_history_updated", onUpdate);
      unsubDual();
    };
  },

  add: async (item: HistoryItem, userEmail?: string, userName?: string) => {
    const stamp = getCurrentUserStamp();
    const authorEmail = userEmail || stamp.email;
    const authorName = userName || stamp.name || authorEmail.split("@")[0];
    const now = new Date().toISOString();
    const safeId = sanitizeDocId(item.id, "sppd");

    const initialLog: ActivityLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: now,
      action: "create",
      userEmail: authorEmail,
      userName: authorName,
      suratId: safeId,
      noSurat: item.suratData?.noSurat || "",
      title: (item.title || "Draf Surat").slice(0, 300),
      description: `Surat dibuat oleh ${authorEmail}`,
      details: {
        totalBiaya: computeHistoryTotalBiaya(item),
        employeeCount: item.selectedEmployees?.length || 0,
        tujuan: item.suratData?.tempatTujuan || "",
        tglBerangkat: item.suratData?.tglBerangkat || "",
      },
    };

    const existingLogs = item.activityLogs || [];
    const updatedLogs = [initialLog, ...existingLogs];

    const createdBy: UserStamp = item.createdBy || {
      email: authorEmail,
      name: authorName,
      timestamp: now,
    };
    const updatedBy: UserStamp = {
      email: authorEmail,
      name: authorName,
      timestamp: now,
    };

    const preparedItem: HistoryItem = {
      ...item,
      id: safeId,
      createdBy,
      updatedBy,
      activityLogs: updatedLogs,
    };

    const current = getLocalHistory();
    const existingIdx = current.findIndex((h) => h.id === safeId);
    let updatedHistory: HistoryItem[];
    if (existingIdx >= 0) {
      updatedHistory = [...current];
      updatedHistory[existingIdx] = preparedItem;
    } else {
      updatedHistory = [preparedItem, ...current];
    }
    removeIdFromStorageSet("sppd_deleted_history_ids", safeId);
    saveLocalHistory(updatedHistory, true);

    if (hasServerToken()) {
      try {
        await ServerAPI.saveHistory(stripUndefined(preparedItem));
        addIdToStorageSet("sppd_synced_history_ids", safeId);
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, `api/history/${safeId}`);
      }
      return;
    }

    if (auth.currentUser) {
      try {
        await setDoc(
          doc(db, "history", safeId),
          stripUndefined({
            id: safeId,
            date: (item.createdAt || now).slice(0, 50),
            data: {
              title: item.title,
              suratData: item.suratData,
              selectedEmployees: item.selectedEmployees,
              biayaMap: item.biayaMap,
              createdBy,
              updatedBy,
              activityLogs: updatedLogs,
            },
            type: "history",
          })
        );

        await setDoc(doc(db, "activity_logs", initialLog.id), stripUndefined(initialLog)).catch(() => {});
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, `history/${safeId}`);
      }
    }
  },

  update: async (
    id: string,
    updatedItem: HistoryItem,
    userEmail?: string,
    userName?: string,
    changeDescription?: string
  ) => {
    const stamp = getCurrentUserStamp();
    const authorEmail = userEmail || stamp.email;
    const authorName = userName || stamp.name || authorEmail.split("@")[0];
    const now = new Date().toISOString();
    const safeId = sanitizeDocId(id, "sppd");

    const updateLog: ActivityLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: now,
      action: "update",
      userEmail: authorEmail,
      userName: authorName,
      suratId: safeId,
      noSurat: updatedItem.suratData?.noSurat || "",
      title: (updatedItem.title || "Draf Surat").slice(0, 300),
      description: changeDescription || `Surat diubah dan diperbarui oleh ${authorEmail}`,
      details: {
        totalBiaya: computeHistoryTotalBiaya(updatedItem),
        employeeCount: updatedItem.selectedEmployees?.length || 0,
        tujuan: updatedItem.suratData?.tempatTujuan || "",
        tglBerangkat: updatedItem.suratData?.tglBerangkat || "",
      },
    };

    const existingLogs = updatedItem.activityLogs || [];
    const updatedLogs = [updateLog, ...existingLogs.slice(0, 49)];

    const updatedBy: UserStamp = {
      email: authorEmail,
      name: authorName,
      timestamp: now,
    };

    const finalItem: HistoryItem = {
      ...updatedItem,
      id: safeId,
      updatedBy,
      activityLogs: updatedLogs,
    };

    const current = getLocalHistory();
    const foundIndex = current.findIndex((h) => h.id === safeId);
    const updated =
      foundIndex >= 0
        ? current.map((h) => (h.id === safeId ? finalItem : h))
        : [finalItem, ...current];
    removeIdFromStorageSet("sppd_deleted_history_ids", safeId);
    saveLocalHistory(updated, true);

    if (hasServerToken()) {
      try {
        await ServerAPI.saveHistory(stripUndefined(finalItem));
        addIdToStorageSet("sppd_synced_history_ids", safeId);
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `api/history/${safeId}`);
      }
      return;
    }

    if (auth.currentUser) {
      try {
        await setDoc(
          doc(db, "history", safeId),
          stripUndefined({
            id: safeId,
            date: (updatedItem.createdAt || now).slice(0, 50),
            data: {
              title: updatedItem.title,
              suratData: updatedItem.suratData,
              selectedEmployees: updatedItem.selectedEmployees,
              biayaMap: updatedItem.biayaMap,
              createdBy: updatedItem.createdBy || {
                email: authorEmail,
                name: authorName,
                timestamp: updatedItem.createdAt || now,
              },
              updatedBy,
              activityLogs: updatedLogs,
            },
            type: "history",
          }),
          { merge: true }
        );

        await setDoc(doc(db, "activity_logs", updateLog.id), stripUndefined(updateLog)).catch(() => {});
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `history/${safeId}`);
      }
    }
  },

  delete: async (id: string, userEmail?: string, title?: string) => {
    const current = getLocalHistory();
    const updated = current.filter((h) => h.id !== id);

    try {
      localStorage.removeItem(`sppd_hist_item_${id}`);
    } catch (e) {}

    deleteHistoryFromIndexedDB(id).catch(() => {});
    addIdToStorageSet("sppd_deleted_history_ids", id);
    removeIdFromStorageSet("sppd_synced_history_ids", id);

    saveLocalHistory(updated, true);

    if (hasServerToken()) {
      try {
        await ServerAPI.deleteHistory(id);
        removeIdFromStorageSet("sppd_deleted_history_ids", id);
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `api/history/${id}`);
      }
      return;
    }

    if (auth.currentUser) {
      try {
        const stamp = getCurrentUserStamp();
        const authorEmail = userEmail || stamp.email;
        const authorName = stamp.name || authorEmail.split("@")[0];
        const now = new Date().toISOString();

        const deleteLog: ActivityLog = {
          id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          timestamp: now,
          action: "delete",
          userEmail: authorEmail,
          userName: authorName,
          suratId: id,
          title: (title || "Surat Dihapus").slice(0, 300),
          description: `Riwayat surat "${title || id}" dihapus oleh ${authorEmail}`,
        };

        await setDoc(doc(db, "activity_logs", deleteLog.id), stripUndefined(deleteLog)).catch(() => {});
        await deleteDoc(doc(db, "history", id));
        removeIdFromStorageSet("sppd_deleted_history_ids", id);
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `history/${id}`);
      }
    }
  },

  importItems: async (rawItems: any[], userEmail?: string): Promise<{ imported: number; skipped: number }> => {
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return { imported: 0, skipped: 0 };
    }

    const stamp = getCurrentUserStamp();
    const authorEmail = userEmail || stamp.email;
    const current = getLocalHistory();
    const mergedMap = new Map<string, HistoryItem>();
    current.forEach((h) => {
      if (h?.id) mergedMap.set(h.id, h);
    });

    let imported = 0;
    let skipped = 0;
    const itemsToSync: HistoryItem[] = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== "object") {
        skipped++;
        continue;
      }

      // Support both flat HistoryItem shape and Firestore-exported { id, date, data: { ... } } shape
      const sourceData = raw.data && typeof raw.data === "object" && !raw.suratData ? raw.data : raw;
      const suratData = sourceData?.suratData && typeof sourceData.suratData === "object" ? sourceData.suratData : null;
      if (!suratData) {
        skipped++;
        continue;
      }

      const safeId = sanitizeDocId(raw.id || sourceData.id, "restored");
      const createdAt =
        typeof raw.createdAt === "string"
          ? raw.createdAt
          : typeof raw.date === "string"
          ? raw.date
          : new Date().toISOString();

      const prepared: HistoryItem = stripUndefined({
        id: safeId,
        createdAt,
        title:
          typeof sourceData.title === "string" && sourceData.title.trim()
            ? sourceData.title.trim().slice(0, 300)
            : `${suratData.maksudPerjalanan || "Riwayat Dipulihkan"} - ${suratData.tempatTujuan || "Tanpa Tujuan"}`.slice(0, 300),
        suratData,
        selectedEmployees: Array.isArray(sourceData.selectedEmployees) ? sourceData.selectedEmployees : [],
        biayaMap: sourceData.biayaMap && typeof sourceData.biayaMap === "object" ? sourceData.biayaMap : {},
        createdBy: sourceData.createdBy || { email: authorEmail, name: authorEmail.split("@")[0], timestamp: createdAt },
        updatedBy: sourceData.updatedBy || { email: authorEmail, name: authorEmail.split("@")[0], timestamp: new Date().toISOString() },
        activityLogs: Array.isArray(sourceData.activityLogs) ? sourceData.activityLogs : [],
      });

      removeIdFromStorageSet("sppd_deleted_history_ids", safeId);
      mergedMap.set(safeId, prepared);
      itemsToSync.push(prepared);
      imported++;
    }

    if (imported > 0) {
      const nextList = Array.from(mergedMap.values());
      nextList.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      saveLocalHistory(nextList, true);

      if (hasServerToken()) {
        Promise.allSettled(
          itemsToSync.map((it) =>
            ServerAPI.saveHistory(stripUndefined(it))
              .then(() => addIdToStorageSet("sppd_synced_history_ids", it.id))
              .catch(() => {})
          )
        ).catch(() => {});
      } else if (auth.currentUser) {
        Promise.allSettled(
          itemsToSync.map((it) =>
            setDoc(
              doc(db, "history", it.id),
              stripUndefined({
                id: it.id,
                date: (it.createdAt || new Date().toISOString()).slice(0, 50),
                data: {
                  title: it.title,
                  suratData: it.suratData,
                  selectedEmployees: it.selectedEmployees,
                  biayaMap: it.biayaMap,
                  createdBy: it.createdBy,
                  updatedBy: it.updatedBy,
                  activityLogs: it.activityLogs,
                },
                type: "history",
              }),
              { merge: true }
            ).catch(() => {})
          )
        ).catch(() => {});
      }
    }

    return { imported, skipped };
  },
};

export const ActivityLogDB = {
  subscribe: (callback: (logs: ActivityLog[]) => void) => {
    const history = getLocalHistory();
    const logs: ActivityLog[] = history.flatMap((h) => h.activityLogs || []);
    logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    callback(logs);

    return bindAuthFirestoreListener(() => {
      const q = query(collection(db, "activity_logs"), limit(100));
      return onSnapshot(
        q,
        (snapshot) => {
          const remoteLogs: ActivityLog[] = [];
          snapshot.forEach((d) => {
            remoteLogs.push(d.data() as ActivityLog);
          });
          remoteLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
          if (remoteLogs.length > 0) {
            callback(remoteLogs);
          }
        },
        () => {}
      );
    });
  },
  add: async (log: ActivityLog) => {
    try {
      await setDoc(doc(db, "activity_logs", sanitizeDocId(log.id, "log")), stripUndefined(log));
    } catch (e) {}
  },
};

/**
 * Isolated user auto-save scratchpad manager.
 */
export const DraftDB = {
  saveUserDraft: async (
    userId: string,
    draft: {
      suratData: any;
      selectedEmployees: Employee[];
      biayaMap: Record<string, any>;
    }
  ) => {
    if (!userId) return;
    const docId = sanitizeDocId(`draft_${userId}`, "draft");
    const now = new Date().toISOString();
    const draftPayload = {
      id: docId,
      title: `Draf Pribadi (${draft.suratData?.maksudPerjalanan || "Tanpa Judul"})`,
      date: now.split("T")[0],
      suratData: draft.suratData || {},
      selectedEmployees: draft.selectedEmployees || [],
      biayaMap: draft.biayaMap || {},
      activeTemplateId: "default",
      createdAt: now,
      lastModifiedBy: auth.currentUser?.email || "Pengguna",
    };

    try {
      localStorage.setItem(`sppd_draft_${userId}`, JSON.stringify(draftPayload));
    } catch (e) {}

    if (!auth.currentUser) return;

    try {
      await setDoc(
        doc(db, "history", docId),
        stripUndefined({
          id: docId,
          date: now.slice(0, 50),
          data: draftPayload,
          type: "history",
        })
      );
    } catch (e) {}
  },

  getUserDraft: async (userId: string) => {
    if (!userId) return null;
    try {
      const local = localStorage.getItem(`sppd_draft_${userId}`);
      if (local) return JSON.parse(local);
    } catch (e) {}

    if (!auth.currentUser) return null;

    try {
      const docId = sanitizeDocId(`draft_${userId}`, "draft");
      const snap = await getDoc(doc(db, "history", docId));
      if (snap.exists()) {
        const d = snap.data();
        return d.data || null;
      }
    } catch (e) {}
    return null;
  },

  clearUserDraft: async (userId: string) => {
    if (!userId) return;
    try {
      localStorage.removeItem(`sppd_draft_${userId}`);
    } catch (e) {}
    if (!auth.currentUser) return;
    try {
      const docId = sanitizeDocId(`draft_${userId}`, "draft");
      await deleteDoc(doc(db, "history", docId));
    } catch (e) {}
  },
};

export const BackupDB = {
  exportAllData: async () => {
    try {
      if (hasServerToken()) {
        const [empRes, histRes, confRes] = await Promise.all([
          ServerAPI.listEmployees().catch(() => null),
          ServerAPI.listHistory().catch(() => null),
          ServerAPI.listConfigs().catch(() => null),
        ]);
        const employees = empRes?.employees?.length ? empRes.employees : getLocalEmployees();
        const history = histRes?.history?.length ? histRes.history : getLocalHistory();
        const configs = confRes?.configs || getLocalConfigs();
        return {
          exportedAt: new Date().toISOString(),
          version: "1.0",
          employees,
          history,
          configs,
        };
      }

      const [empSnap, histSnap, confSnap] = await Promise.all([
        getDocs(collection(db, "employees")).catch(() => null),
        getDocs(collection(db, "history")).catch(() => null),
        getDocs(collection(db, "configs")).catch(() => null),
      ]);

      const employees = empSnap ? empSnap.docs.map((d) => d.data()) : getLocalEmployees();
      const history = histSnap
        ? histSnap.docs
            .map((d) => d.data())
            .filter((d) => !d.id?.startsWith("draft_") && !d.id?.startsWith("auto-save-draft"))
        : getLocalHistory();
      const configs = confSnap ? confSnap.docs.map((d) => d.data()) : [];

      return {
        exportedAt: new Date().toISOString(),
        version: "1.0",
        employees: employees.length > 0 ? employees : getLocalEmployees(),
        history: history.length > 0 ? history : getLocalHistory(),
        configs,
      };
    } catch (e) {
      return {
        exportedAt: new Date().toISOString(),
        version: "1.0",
        employees: getLocalEmployees(),
        history: getLocalHistory(),
        configs: [],
      };
    }
  },
};

export interface SuratConfigItem {
  id: string;
  name: string;
  suratData: Record<string, any>;
}

function getLocalConfigs(): SuratConfigItem[] {
  try {
    const saved = localStorage.getItem("sppd_configs");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

function saveLocalConfigs(configs: SuratConfigItem[]) {
  try {
    localStorage.setItem("sppd_configs", JSON.stringify(configs));
    window.dispatchEvent(new CustomEvent("sppd_configs_updated", { detail: configs }));
  } catch (e) {}
}

export const ConfigDB = {
  subscribe: (callback: (data: SuratConfigItem[]) => void) => {
    callback(getLocalConfigs());

    const onUpdate = (e: any) => {
      if (e.detail) callback(e.detail);
    };
    window.addEventListener("sppd_configs_updated", onUpdate);

    const unsubDual = bindDualListener(
      () => {
        const q = query(collection(db, "configs"));
        return onSnapshot(
          q,
          (snapshot) => {
            const remoteConfigs: SuratConfigItem[] = [];
            snapshot.forEach((d) => remoteConfigs.push({ ...d.data() } as SuratConfigItem));
            const isAuthoritative = !snapshot.metadata.fromCache;
            if (isAuthoritative || remoteConfigs.length > 0) {
              const deletedIds = getIdSetFromStorage("sppd_deleted_config_ids");
              const prevSyncedIds = getIdSetFromStorage("sppd_synced_config_ids");
              const remoteIds = new Set(remoteConfigs.map((r) => r.id).filter(Boolean));

              const localNow = getLocalConfigs();
              const mergedMap = new Map<string, SuratConfigItem>();
              localNow.forEach((c) => {
                if (!c?.id) return;
                if (deletedIds.has(c.id)) return;
                if (isAuthoritative && prevSyncedIds.has(c.id) && !remoteIds.has(c.id)) return;
                mergedMap.set(c.id, c);
              });
              remoteConfigs.forEach((c) => {
                if (c?.id && !deletedIds.has(c.id)) mergedMap.set(c.id, c);
              });
              const merged = Array.from(mergedMap.values());
              if (isAuthoritative) {
                saveIdSetToStorage("sppd_synced_config_ids", remoteIds);
              }
              saveLocalConfigs(merged);
              callback(merged);
            }
          },
          () => {}
        );
      },
      async () => {
        try {
          const res = await ServerAPI.listConfigs();
          const remoteConfigs: SuratConfigItem[] = Array.isArray(res.configs) ? res.configs : [];
          const isEphemeralServer = Boolean(res.ephemeral);
          const deletedIds = getIdSetFromStorage("sppd_deleted_config_ids");
          const prevSyncedIds = getIdSetFromStorage("sppd_synced_config_ids");
          const remoteIds = new Set(remoteConfigs.map((r) => r.id).filter(Boolean));

          const localNow = getLocalConfigs();
          const mergedMap = new Map<string, SuratConfigItem>();
          localNow.forEach((c) => {
            if (!c?.id) return;
            if (deletedIds.has(c.id)) return;
            if (!isEphemeralServer && remoteConfigs.length > 0 && prevSyncedIds.has(c.id) && !remoteIds.has(c.id)) return;
            mergedMap.set(c.id, c);
          });
          remoteConfigs.forEach((c) => {
            if (c?.id && !deletedIds.has(c.id)) mergedMap.set(c.id, c);
          });
          const merged = Array.from(mergedMap.values());
          if (!isEphemeralServer && remoteConfigs.length > 0) {
            saveIdSetToStorage("sppd_synced_config_ids", remoteIds);
          }
          saveLocalConfigs(merged);
          callback(merged);

          for (const loc of merged) {
            if (
              loc?.id &&
              !remoteIds.has(loc.id) &&
              !deletedIds.has(loc.id) &&
              (isEphemeralServer || remoteConfigs.length === 0 || !prevSyncedIds.has(loc.id))
            ) {
              ServerAPI.saveConfig(stripUndefined(loc))
                .then(() => addIdToStorageSet("sppd_synced_config_ids", loc.id))
                .catch(() => {});
            }
          }
        } catch {}
      }
    );

    return () => {
      window.removeEventListener("sppd_configs_updated", onUpdate);
      unsubDual();
    };
  },
  add: async (config: SuratConfigItem) => {
    const safeConfig: SuratConfigItem = {
      id: sanitizeDocId(config.id, "cfg"),
      name: (config.name || "Konfigurasi").trim().slice(0, 200),
      suratData: config.suratData || {},
    };
    const current = getLocalConfigs();
    const existingIdx = current.findIndex((c) => c.id === safeConfig.id);
    const updated =
      existingIdx >= 0
        ? current.map((c) => (c.id === safeConfig.id ? safeConfig : c))
        : [safeConfig, ...current];
    removeIdFromStorageSet("sppd_deleted_config_ids", safeConfig.id);
    saveLocalConfigs(updated);

    if (hasServerToken()) {
      try {
        await ServerAPI.saveConfig(stripUndefined(safeConfig));
        addIdToStorageSet("sppd_synced_config_ids", safeConfig.id);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `api/configs/${safeConfig.id}`);
      }
      return;
    }

    if (auth.currentUser) {
      try {
        await setDoc(doc(db, "configs", safeConfig.id), stripUndefined({ ...safeConfig }));
        addIdToStorageSet("sppd_synced_config_ids", safeConfig.id);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `configs/${safeConfig.id}`);
      }
    }
  },
  delete: async (id: string) => {
    const current = getLocalConfigs();
    const updated = current.filter((c) => c.id !== id);
    addIdToStorageSet("sppd_deleted_config_ids", id);
    removeIdFromStorageSet("sppd_synced_config_ids", id);
    saveLocalConfigs(updated);

    if (hasServerToken()) {
      try {
        await ServerAPI.deleteConfig(id);
        removeIdFromStorageSet("sppd_deleted_config_ids", id);
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `api/configs/${id}`);
      }
      return;
    }

    if (auth.currentUser) {
      try {
        await deleteDoc(doc(db, "configs", id));
        removeIdFromStorageSet("sppd_deleted_config_ids", id);
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `configs/${id}`);
      }
    }
  },
};

export const TemplateDB = {
  subscribe: (callback: (data: TemplateItem[]) => void) => {
    return TemplateStorage.subscribe(callback);
  },
  add: async (template: TemplateItem) => {
    await TemplateStorage.save(template);
  },
  saveWithStatus: async (template: TemplateItem): Promise<SaveTemplateResult> => {
    return TemplateStorage.saveWithStatus(template);
  },
  update: async (id: string, name: string) => {
    await TemplateStorage.updateName(id, name);
  },
  delete: async (id: string) => {
    await TemplateStorage.delete(id);
  },
  syncWithCloud: async () => {
    return TemplateStorage.syncWithCloud();
  },
  clearLocalCache: async () => {
    return TemplateStorage.clearLocalCache();
  },
};

/**
 * Clears volatile auth/draft session keys on logout while preserving saved local
 * travel history, employee database, configs, and Word templates so ephemeral hosts
 * (like Vercel serverless) or offline browsers never lose user archives.
 */
export async function clearAllLocalSessionCaches(): Promise<void> {
  lastSavedHistoryFingerprint = "";
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const volatileSessionKeys = [
        "sppd_local_auth_user",
        "sppd_user_roles",
        "sppd_activeHistoryId",
      ];
      volatileSessionKeys.forEach((k) => localStorage.removeItem(k));

      const draftKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith("sppd_draft_")) {
          draftKeys.push(key);
        }
      }
      draftKeys.forEach((k) => localStorage.removeItem(k));
    } catch (e) {}
  }
}
