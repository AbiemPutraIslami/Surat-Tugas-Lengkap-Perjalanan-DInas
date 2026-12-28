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
import { RealtimeSync } from "./realtime-sync";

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
    return consolidateAllEmployees(parsed, [], false, { persist: false, dispatchEvent: false });
  } catch (e) {
    return consolidateAllEmployees([], [], false, { persist: false, dispatchEvent: false });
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

    const pullEmployeesFromServer = async (preferServerAuthoritative = false) => {
      try {
        const res = await ServerAPI.listEmployees();
        const serverEmployees: Employee[] = Array.isArray(res.employees) ? res.employees : [];
        if (preferServerAuthoritative && serverEmployees.length > 0) {
          saveLocalEmployees(serverEmployees);
          callback(serverEmployees);
          return;
        }
        const consolidated = consolidateAllEmployees(getLocalEmployees(), serverEmployees, false, {
          persist: false,
          dispatchEvent: false,
        });
        saveLocalEmployees(consolidated);
        callback(consolidated);
        if (serverEmployees.length === 0 && consolidated.length > 0 && getServerUser()?.role === "admin") {
          ServerAPI.bulkSaveEmployees(consolidated).catch(() => {});
        }
      } catch (err) {
        console.warn("[EmployeeDB] Server sync notice:", err);
      }
    };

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
      () => pullEmployeesFromServer(false)
    );

    const unsubRealtime = RealtimeSync.subscribe("employees", (event) => {
      if (hasServerToken()) {
        pullEmployeesFromServer(event.action === "delete" || event.action === "upsert" || event.action === "bulk").catch(() => {});
      }
    });

    const unsubReconnect = RealtimeSync.onReconnect(() => {
      if (hasServerToken()) {
        pullEmployeesFromServer(true).catch(() => {});
      }
    });

    return () => {
      window.removeEventListener("sppd_employees_updated", onUpdate);
      unsubRealtime();
      unsubReconnect();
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
        RealtimeSync.emitLocal("employees", "upsert", cleanEmp.id);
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
        RealtimeSync.emitLocal("employees", "upsert", mergedClean.id);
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
        RealtimeSync.emitLocal("employees", "delete", id);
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
      ServerAPI.bulkSaveEmployees(sanitizedToSync)
        .then(() => RealtimeSync.emitLocal("employees", "bulk", null))
        .catch(() => {});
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

    const consolidated = consolidateAllEmployees(getLocalEmployees(), cloudEmployees, true, {
      persist: false,
      dispatchEvent: false,
    });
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

export interface HistorySyncStatus {
  status: "idle" | "syncing" | "synced" | "error";
  backend: "sqlite" | "turso" | "upstash" | "firestore-admin" | "firestore" | "json" | "local";
  backendLabel: string;
  persistent: boolean;
  ephemeral: boolean;
  lastSyncedAt: string | null;
  pendingCount: number;
  totalRemote: number;
  errorMessage?: string | null;
}

const PENDING_HISTORY_IDS_KEY = "sppd_pending_history_ids";

let currentHistorySyncStatus: HistorySyncStatus = {
  status: "idle",
  backend: "local",
  backendLabel: "Memeriksa koneksi database...",
  persistent: false,
  ephemeral: false,
  lastSyncedAt: null,
  pendingCount: typeof window !== "undefined" ? getIdSetFromStorage(PENDING_HISTORY_IDS_KEY).size : 0,
  totalRemote: 0,
  errorMessage: null,
};

const historySyncStatusListeners = new Set<(status: HistorySyncStatus) => void>();

function updateHistorySyncStatus(patch: Partial<HistorySyncStatus>) {
  const pendingCount =
    patch.pendingCount !== undefined
      ? patch.pendingCount
      : typeof window !== "undefined"
      ? getIdSetFromStorage(PENDING_HISTORY_IDS_KEY).size
      : currentHistorySyncStatus.pendingCount;

  currentHistorySyncStatus = {
    ...currentHistorySyncStatus,
    ...patch,
    pendingCount,
  };

  historySyncStatusListeners.forEach((listener) => {
    try {
      listener(currentHistorySyncStatus);
    } catch {}
  });
}

function getCurrentOwnerIdentity(): { ownerUid: string; ownerEmail: string } {
  const srvUser = getServerUser();
  if (srvUser) {
    const ownerEmail = (srvUser.email || srvUser.username || "").trim().toLowerCase();
    return {
      ownerUid: (srvUser.uid || ownerEmail || "server-user").trim(),
      ownerEmail,
    };
  }
  const fbUser = auth.currentUser;
  if (fbUser) {
    const ownerEmail = (fbUser.email || "").trim().toLowerCase();
    return {
      ownerUid: fbUser.uid,
      ownerEmail,
    };
  }
  return { ownerUid: "", ownerEmail: "" };
}

function getItemTimestampMs(item?: Partial<HistoryItem> | null): number {
  if (!item) return 0;
  const raw = item.updatedBy?.timestamp || item.createdAt || "";
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

let inFlightHistorySync: Promise<HistoryItem[] | null> | null = null;
let lastHistorySyncStartedAt = 0;

async function syncServerHistoryImpl(
  onMerged?: (items: HistoryItem[]) => void
): Promise<HistoryItem[] | null> {
  if (!hasServerToken()) return null;

  if (inFlightHistorySync) {
    const res = await inFlightHistorySync;
    if (res && onMerged) onMerged(res);
    return res;
  }

  lastHistorySyncStartedAt = Date.now();
  updateHistorySyncStatus({ status: "syncing", errorMessage: null });

  inFlightHistorySync = (async () => {
    try {
      const initialRes = await ServerAPI.listHistory();
      let remoteHistory: HistoryItem[] = Array.isArray(initialRes.history) ? initialRes.history : [];
      let remoteDeletedIds = new Set<string>(
        Array.isArray(initialRes.deletedIds) ? initialRes.deletedIds : []
      );
      let isEphemeralServer = Boolean(initialRes.ephemeral);
      let dbInfo = initialRes.dbInfo;

      const localDeletedIds = getIdSetFromStorage("sppd_deleted_history_ids");
      const pendingIds = getIdSetFromStorage(PENDING_HISTORY_IDS_KEY);
      const prevSyncedIds = getIdSetFromStorage("sppd_synced_history_ids");

      // Respect remote deletion tombstones unless item is locally queued for pending edit/creation
      remoteDeletedIds.forEach((delId) => {
        if (!pendingIds.has(delId)) {
          localDeletedIds.add(delId);
        }
      });
      saveIdSetToStorage("sppd_deleted_history_ids", localDeletedIds);

      const remoteMap = new Map<string, HistoryItem>();
      remoteHistory.forEach((it) => {
        if (it?.id) remoteMap.set(it.id, it);
      });

      const localNow = getLocalHistory();
      const itemsToPush: HistoryItem[] = [];
      const ownerIdentity = getCurrentOwnerIdentity();

      for (const localItem of localNow) {
        if (!localItem || !localItem.id) continue;
        if (localDeletedIds.has(localItem.id) && !pendingIds.has(localItem.id)) continue;

        const remoteMatch = remoteMap.get(localItem.id);
        const isLocallyNewOrModified =
          pendingIds.has(localItem.id) ||
          (!remoteMatch &&
            !remoteDeletedIds.has(localItem.id) &&
            (isEphemeralServer || remoteHistory.length === 0 || !prevSyncedIds.has(localItem.id)));

        const localIsNewerPending =
          Boolean(remoteMatch) &&
          pendingIds.has(localItem.id) &&
          getItemTimestampMs(localItem) >= getItemTimestampMs(remoteMatch);

        if (isLocallyNewOrModified || localIsNewerPending) {
          itemsToPush.push(
            stripUndefined({
              ...localItem,
              ownerUid: localItem.ownerUid || ownerIdentity.ownerUid || undefined,
              ownerEmail:
                (localItem.ownerEmail || localItem.createdBy?.email || ownerIdentity.ownerEmail || "")
                  .trim()
                  .toLowerCase() || undefined,
            })
          );
        }
      }

      if (itemsToPush.length > 0) {
        const batchRes = await ServerAPI.syncHistoryBatch(itemsToPush);
        remoteHistory = Array.isArray(batchRes.history) ? batchRes.history : remoteHistory;
        remoteDeletedIds = new Set<string>(
          Array.isArray(batchRes.deletedIds) ? batchRes.deletedIds : Array.from(remoteDeletedIds)
        );
        isEphemeralServer = Boolean(batchRes.ephemeral ?? isEphemeralServer);
        dbInfo = batchRes.dbInfo || dbInfo;

        const nextPending = getIdSetFromStorage(PENDING_HISTORY_IDS_KEY);
        const nextSynced = getIdSetFromStorage("sppd_synced_history_ids");
        itemsToPush.forEach((pushed) => {
          nextPending.delete(pushed.id);
          nextSynced.add(pushed.id);
        });
        saveIdSetToStorage(PENDING_HISTORY_IDS_KEY, nextPending);
        saveIdSetToStorage("sppd_synced_history_ids", nextSynced);
      }

      const finalPendingIds = getIdSetFromStorage(PENDING_HISTORY_IDS_KEY);
      const remoteIds = new Set(remoteHistory.map((r) => r.id).filter(Boolean));
      const mergedMap = new Map<string, HistoryItem>();

      localNow.forEach((item) => {
        if (!item || !item.id) return;
        if (localDeletedIds.has(item.id) && !finalPendingIds.has(item.id)) return;
        if (
          !isEphemeralServer &&
          !finalPendingIds.has(item.id) &&
          prevSyncedIds.has(item.id) &&
          !remoteIds.has(item.id)
        ) {
          return;
        }
        mergedMap.set(item.id, {
          ...item,
          syncStatus: finalPendingIds.has(item.id) ? "pending" : item.syncStatus || "synced",
        });
      });

      remoteHistory.forEach((item) => {
        if (!item || !item.id) return;
        if (localDeletedIds.has(item.id) && !finalPendingIds.has(item.id)) return;
        const existing = mergedMap.get(item.id);
        if (!existing || getItemTimestampMs(item) >= getItemTimestampMs(existing)) {
          mergedMap.set(item.id, {
            ...item,
            syncStatus: finalPendingIds.has(item.id) ? "pending" : "synced",
          });
        }
      });

      const finalMerged = Array.from(mergedMap.values());
      finalMerged.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

      if (!isEphemeralServer) {
        const validIds = new Set(finalMerged.map((f) => f.id));
        pruneStaleLocalHistoryItems(validIds);
        saveIdSetToStorage("sppd_synced_history_ids", remoteIds);
      } else if (remoteIds.size > 0) {
        const combined = new Set([...prevSyncedIds, ...remoteIds]);
        saveIdSetToStorage("sppd_synced_history_ids", combined);
      }

      saveLocalHistory(finalMerged, false);
      if (onMerged) onMerged(finalMerged);

      updateHistorySyncStatus({
        status: "synced",
        backend: dbInfo?.engine || (isEphemeralServer ? "json" : "sqlite"),
        backendLabel:
          dbInfo?.label || (isEphemeralServer ? "Penyimpanan Sementara Server" : "Database SQLite Server"),
        persistent: dbInfo?.persistent ?? !isEphemeralServer,
        ephemeral: Boolean(dbInfo?.ephemeral ?? isEphemeralServer),
        lastSyncedAt: new Date().toISOString(),
        pendingCount: finalPendingIds.size,
        totalRemote: remoteHistory.length,
        errorMessage: null,
      });

      return finalMerged;
    } catch (err: any) {
      console.warn("[HistoryDB] Server sync notice:", err);
      updateHistorySyncStatus({
        status: "error",
        errorMessage: err?.message || "Gagal menyinkronkan riwayat ke server.",
      });
      return null;
    } finally {
      inFlightHistorySync = null;
    }
  })();

  return inFlightHistorySync;
}

// History DB with Dual-Store Resiliency & Account-Aware Database Sync
export const HistoryDB = {
  getSyncStatus: (): HistorySyncStatus => currentHistorySyncStatus,

  subscribeSyncStatus: (callback: (status: HistorySyncStatus) => void): (() => void) => {
    callback(currentHistorySyncStatus);
    historySyncStatusListeners.add(callback);
    return () => {
      historySyncStatusListeners.delete(callback);
    };
  },

  syncNow: async (): Promise<HistorySyncStatus> => {
    if (hasServerToken()) {
      await syncServerHistoryImpl();
      return currentHistorySyncStatus;
    }

    if (auth.currentUser) {
      updateHistorySyncStatus({ status: "syncing", errorMessage: null });
      try {
        const pendingIds = getIdSetFromStorage(PENDING_HISTORY_IDS_KEY);
        const localItems = getLocalHistory();
        const owner = getCurrentOwnerIdentity();
        for (const item of localItems) {
          if (item?.id && (pendingIds.has(item.id) || !getIdSetFromStorage("sppd_synced_history_ids").has(item.id))) {
            const safeId = sanitizeDocId(item.id, "sppd");
            await setDoc(
              doc(db, "history", safeId),
              stripUndefined({
                id: safeId,
                date: (item.createdAt || new Date().toISOString()).slice(0, 50),
                data: {
                  title: item.title,
                  suratData: item.suratData,
                  selectedEmployees: item.selectedEmployees,
                  biayaMap: item.biayaMap,
                  ownerUid: item.ownerUid || owner.ownerUid,
                  ownerEmail: item.ownerEmail || owner.ownerEmail,
                  createdBy: item.createdBy,
                  updatedBy: item.updatedBy,
                  activityLogs: item.activityLogs,
                },
                type: "history",
              }),
              { merge: true }
            );
            removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
            addIdToStorageSet("sppd_synced_history_ids", safeId);
          }
        }
        updateHistorySyncStatus({
          status: "synced",
          backend: "firestore",
          backendLabel: "Cloud Firestore",
          persistent: true,
          ephemeral: false,
          lastSyncedAt: new Date().toISOString(),
          totalRemote: localItems.length,
          errorMessage: null,
        });
      } catch (err: any) {
        updateHistorySyncStatus({
          status: "error",
          errorMessage: err?.message || "Gagal menyinkronkan ke Cloud Firestore.",
        });
      }
      return currentHistorySyncStatus;
    }

    updateHistorySyncStatus({
      status: "idle",
      backend: "local",
      backendLabel: "Penyimpanan Lokal Browser",
      persistent: false,
      ephemeral: true,
    });
    return currentHistorySyncStatus;
  },

  subscribe: (callback: (data: HistoryItem[]) => void) => {
    const initial = getLocalHistory();
    callback(initial);

    loadHistoryFromIndexedDB()
      .then((idbItems) => {
        if (idbItems && idbItems.length > 0) {
          const currentLocal = getLocalHistory();
          const deletedIds = getIdSetFromStorage("sppd_deleted_history_ids");
          const mergedMap = new Map<string, HistoryItem>();
          currentLocal.forEach((it) => {
            if (it?.id && !deletedIds.has(it.id)) mergedMap.set(it.id, it);
          });
          let hasNewFromIDB = false;
          idbItems.forEach((it) => {
            if (it?.id && !deletedIds.has(it.id) && !mergedMap.has(it.id)) {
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

    const onWindowFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (!hasServerToken()) return;
      if (Date.now() - lastHistorySyncStartedAt < 15_000) return;
      syncServerHistoryImpl(callback).catch(() => {});
    };

    if (typeof window !== "undefined") {
      window.addEventListener("focus", onWindowFocusOrVisible);
      document.addEventListener("visibilitychange", onWindowFocusOrVisible);
    }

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
                ownerUid: docData.data?.ownerUid || undefined,
                ownerEmail: docData.data?.ownerEmail || docData.data?.createdBy?.email?.toLowerCase() || undefined,
                createdBy: docData.data?.createdBy || null,
                updatedBy: docData.data?.updatedBy || null,
                activityLogs: Array.isArray(docData.data?.activityLogs) ? docData.data.activityLogs : [],
                syncStatus: "synced",
              } as HistoryItem);
            });

            const deletedIds = getIdSetFromStorage("sppd_deleted_history_ids");
            const prevSyncedIds = getIdSetFromStorage("sppd_synced_history_ids");
            const pendingIds = getIdSetFromStorage(PENDING_HISTORY_IDS_KEY);
            const remoteIds = new Set(remoteHistory.map((r) => r.id).filter(Boolean));
            const isAuthoritativeSnapshot = !snapshot.metadata.fromCache;

            const localNow = getLocalHistory();
            const mergedMap = new Map<string, HistoryItem>();

            localNow.forEach((item) => {
              if (!item || !item.id) return;
              if (deletedIds.has(item.id) && !pendingIds.has(item.id)) return;
              if (isAuthoritativeSnapshot && prevSyncedIds.has(item.id) && !remoteIds.has(item.id) && !pendingIds.has(item.id)) {
                return;
              }
              mergedMap.set(item.id, item);
            });

            remoteHistory.forEach((item) => {
              if (!item || !item.id) return;
              if (deletedIds.has(item.id) && !pendingIds.has(item.id)) return;
              const existing = mergedMap.get(item.id);
              if (!existing || getItemTimestampMs(item) >= getItemTimestampMs(existing)) {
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

            if (!hasServerToken()) {
              updateHistorySyncStatus({
                status: isAuthoritativeSnapshot ? "synced" : "syncing",
                backend: "firestore",
                backendLabel: "Cloud Firestore",
                persistent: true,
                ephemeral: false,
                lastSyncedAt: isAuthoritativeSnapshot ? new Date().toISOString() : currentHistorySyncStatus.lastSyncedAt,
                totalRemote: remoteHistory.length,
                errorMessage: null,
              });
            }

            if (isAuthoritativeSnapshot && auth.currentUser) {
              finalMerged.forEach((localItem) => {
                if (
                  localItem &&
                  localItem.id &&
                  (!remoteIds.has(localItem.id) || pendingIds.has(localItem.id)) &&
                  (!prevSyncedIds.has(localItem.id) || pendingIds.has(localItem.id))
                ) {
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
                        ownerUid: localItem.ownerUid,
                        ownerEmail: localItem.ownerEmail,
                        createdBy: localItem.createdBy,
                        updatedBy: localItem.updatedBy,
                        activityLogs: localItem.activityLogs,
                      },
                      type: "history",
                    }),
                    { merge: true }
                  )
                    .then(() => {
                      addIdToStorageSet("sppd_synced_history_ids", safeId);
                      removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
                      updateHistorySyncStatus({});
                    })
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
        await syncServerHistoryImpl(callback);
      }
    );

    const unsubRealtimeHistory = RealtimeSync.subscribe("history", () => {
      if (hasServerToken()) {
        syncServerHistoryImpl(callback).catch(() => {});
      }
    });

    const unsubReconnectHistory = RealtimeSync.onReconnect(() => {
      if (hasServerToken()) {
        syncServerHistoryImpl(callback).catch(() => {});
      }
    });

    return () => {
      window.removeEventListener("sppd_history_updated", onUpdate);
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", onWindowFocusOrVisible);
        document.removeEventListener("visibilitychange", onWindowFocusOrVisible);
      }
      unsubRealtimeHistory();
      unsubReconnectHistory();
      unsubDual();
    };
  },

  add: async (
    item: HistoryItem,
    userEmail?: string,
    userName?: string
  ): Promise<{ synced: boolean; error?: string }> => {
    const stamp = getCurrentUserStamp();
    const ownerIdentity = getCurrentOwnerIdentity();
    const authorEmail = userEmail || stamp.email;
    const normalizedOwnerEmail = (ownerIdentity.ownerEmail || authorEmail || "").trim().toLowerCase();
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
      ownerUid: item.ownerUid || ownerIdentity.ownerUid || undefined,
      ownerEmail: item.ownerEmail || normalizedOwnerEmail || undefined,
      syncStatus: "pending",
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
    addIdToStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
    saveLocalHistory(updatedHistory, true);
    updateHistorySyncStatus({ status: "syncing" });

    if (hasServerToken()) {
      try {
        const savedRes = await ServerAPI.saveHistory(stripUndefined(preparedItem));
        removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
        addIdToStorageSet("sppd_synced_history_ids", safeId);
        const syncedList = getLocalHistory().map((h) =>
          h.id === safeId ? { ...h, ...(savedRes?.item || {}), syncStatus: "synced" as const } : h
        );
        saveLocalHistory(syncedList, true);
        updateHistorySyncStatus({
          status: "synced",
          backend: savedRes?.dbInfo?.engine || currentHistorySyncStatus.backend,
          backendLabel: savedRes?.dbInfo?.label || currentHistorySyncStatus.backendLabel,
          persistent: savedRes?.dbInfo?.persistent ?? currentHistorySyncStatus.persistent,
          ephemeral: savedRes?.dbInfo?.ephemeral ?? currentHistorySyncStatus.ephemeral,
          totalRemote: savedRes?.dbInfo?.totalHistory ?? syncedList.length,
          lastSyncedAt: new Date().toISOString(),
          errorMessage: null,
        });
        RealtimeSync.emitLocal("history", "upsert", safeId);
        return { synced: true };
      } catch (e: any) {
        handleFirestoreError(e, OperationType.CREATE, `api/history/${safeId}`);
        const errList = getLocalHistory().map((h) =>
          h.id === safeId ? { ...h, syncStatus: "error" as const } : h
        );
        saveLocalHistory(errList, true);
        updateHistorySyncStatus({
          status: "error",
          errorMessage: e?.message || "Gagal menyimpan riwayat ke database server.",
        });
        return { synced: false, error: e?.message || "Gagal sinkron ke server" };
      }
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
              ownerUid: preparedItem.ownerUid,
              ownerEmail: preparedItem.ownerEmail,
              createdBy,
              updatedBy,
              activityLogs: updatedLogs,
            },
            type: "history",
          })
        );

        await setDoc(doc(db, "activity_logs", initialLog.id), stripUndefined(initialLog)).catch(() => {});
        removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
        addIdToStorageSet("sppd_synced_history_ids", safeId);
        const syncedList = getLocalHistory().map((h) =>
          h.id === safeId ? { ...h, syncStatus: "synced" as const } : h
        );
        saveLocalHistory(syncedList, true);
        updateHistorySyncStatus({
          status: "synced",
          backend: "firestore",
          backendLabel: "Cloud Firestore",
          persistent: true,
          ephemeral: false,
          lastSyncedAt: new Date().toISOString(),
          errorMessage: null,
        });
        return { synced: true };
      } catch (e: any) {
        handleFirestoreError(e, OperationType.CREATE, `history/${safeId}`);
        updateHistorySyncStatus({
          status: "error",
          errorMessage: e?.message || "Gagal menyimpan ke Cloud Firestore.",
        });
        return { synced: false, error: e?.message || "Gagal sinkron ke Cloud Firestore" };
      }
    }

    return { synced: false };
  },

  update: async (
    id: string,
    updatedItem: HistoryItem,
    userEmail?: string,
    userName?: string,
    changeDescription?: string
  ): Promise<{ synced: boolean; error?: string }> => {
    const stamp = getCurrentUserStamp();
    const ownerIdentity = getCurrentOwnerIdentity();
    const authorEmail = userEmail || stamp.email;
    const normalizedOwnerEmail = (ownerIdentity.ownerEmail || authorEmail || "").trim().toLowerCase();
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
      ownerUid: updatedItem.ownerUid || ownerIdentity.ownerUid || undefined,
      ownerEmail:
        updatedItem.ownerEmail ||
        updatedItem.createdBy?.email?.trim().toLowerCase() ||
        normalizedOwnerEmail ||
        undefined,
      syncStatus: "pending",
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
    addIdToStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
    saveLocalHistory(updated, true);
    updateHistorySyncStatus({ status: "syncing" });

    if (hasServerToken()) {
      try {
        const savedRes = await ServerAPI.saveHistory(stripUndefined(finalItem));
        removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
        addIdToStorageSet("sppd_synced_history_ids", safeId);
        const syncedList = getLocalHistory().map((h) =>
          h.id === safeId ? { ...h, ...(savedRes?.item || {}), syncStatus: "synced" as const } : h
        );
        saveLocalHistory(syncedList, true);
        updateHistorySyncStatus({
          status: "synced",
          backend: savedRes?.dbInfo?.engine || currentHistorySyncStatus.backend,
          backendLabel: savedRes?.dbInfo?.label || currentHistorySyncStatus.backendLabel,
          persistent: savedRes?.dbInfo?.persistent ?? currentHistorySyncStatus.persistent,
          ephemeral: savedRes?.dbInfo?.ephemeral ?? currentHistorySyncStatus.ephemeral,
          totalRemote: savedRes?.dbInfo?.totalHistory ?? syncedList.length,
          lastSyncedAt: new Date().toISOString(),
          errorMessage: null,
        });
        RealtimeSync.emitLocal("history", "upsert", safeId);
        return { synced: true };
      } catch (e: any) {
        handleFirestoreError(e, OperationType.UPDATE, `api/history/${safeId}`);
        const errList = getLocalHistory().map((h) =>
          h.id === safeId ? { ...h, syncStatus: "error" as const } : h
        );
        saveLocalHistory(errList, true);
        updateHistorySyncStatus({
          status: "error",
          errorMessage: e?.message || "Gagal memperbarui riwayat di database server.",
        });
        return { synced: false, error: e?.message || "Gagal sinkron ke server" };
      }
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
              ownerUid: finalItem.ownerUid,
              ownerEmail: finalItem.ownerEmail,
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
        removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
        addIdToStorageSet("sppd_synced_history_ids", safeId);
        const syncedList = getLocalHistory().map((h) =>
          h.id === safeId ? { ...h, syncStatus: "synced" as const } : h
        );
        saveLocalHistory(syncedList, true);
        updateHistorySyncStatus({
          status: "synced",
          backend: "firestore",
          backendLabel: "Cloud Firestore",
          persistent: true,
          ephemeral: false,
          lastSyncedAt: new Date().toISOString(),
          errorMessage: null,
        });
        return { synced: true };
      } catch (e: any) {
        handleFirestoreError(e, OperationType.UPDATE, `history/${safeId}`);
        updateHistorySyncStatus({
          status: "error",
          errorMessage: e?.message || "Gagal memperbarui ke Cloud Firestore.",
        });
        return { synced: false, error: e?.message || "Gagal sinkron ke Cloud Firestore" };
      }
    }

    return { synced: false };
  },

  delete: async (id: string, userEmail?: string, title?: string) => {
    const previousList = getLocalHistory();
    const targetItem = previousList.find((h) => h.id === id);

    if (hasServerToken()) {
      await ServerAPI.deleteHistory(id);
      const updated = previousList.filter((h) => h.id !== id);
      try {
        localStorage.removeItem(`sppd_hist_item_${id}`);
      } catch {}
      deleteHistoryFromIndexedDB(id).catch(() => {});
      removeIdFromStorageSet("sppd_deleted_history_ids", id);
      removeIdFromStorageSet("sppd_synced_history_ids", id);
      removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, id);
      saveLocalHistory(updated, true);
      updateHistorySyncStatus({
        totalRemote: updated.length,
        lastSyncedAt: new Date().toISOString(),
      });
      RealtimeSync.emitLocal("history", "delete", id);
      return;
    }

    const updated = previousList.filter((h) => h.id !== id);
    try {
      localStorage.removeItem(`sppd_hist_item_${id}`);
    } catch {}
    deleteHistoryFromIndexedDB(id).catch(() => {});
    addIdToStorageSet("sppd_deleted_history_ids", id);
    removeIdFromStorageSet("sppd_synced_history_ids", id);
    removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, id);
    saveLocalHistory(updated, true);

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
          title: (title || targetItem?.title || "Surat Dihapus").slice(0, 300),
          description: `Riwayat surat "${title || targetItem?.title || id}" dihapus oleh ${authorEmail}`,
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
    const ownerIdentity = getCurrentOwnerIdentity();
    const authorEmail = userEmail || stamp.email;
    const normalizedOwner = (ownerIdentity.ownerEmail || authorEmail || "").trim().toLowerCase();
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
        ownerUid: sourceData.ownerUid || ownerIdentity.ownerUid || undefined,
        ownerEmail:
          (sourceData.ownerEmail || sourceData.createdBy?.email || normalizedOwner || "").trim().toLowerCase() ||
          undefined,
        syncStatus: "pending",
        createdBy: sourceData.createdBy || { email: authorEmail, name: authorEmail.split("@")[0], timestamp: createdAt },
        updatedBy: sourceData.updatedBy || { email: authorEmail, name: authorEmail.split("@")[0], timestamp: new Date().toISOString() },
        activityLogs: Array.isArray(sourceData.activityLogs) ? sourceData.activityLogs : [],
      });

      removeIdFromStorageSet("sppd_deleted_history_ids", safeId);
      addIdToStorageSet(PENDING_HISTORY_IDS_KEY, safeId);
      mergedMap.set(safeId, prepared);
      itemsToSync.push(prepared);
      imported++;
    }

    if (imported > 0) {
      const nextList = Array.from(mergedMap.values());
      nextList.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      saveLocalHistory(nextList, true);
      updateHistorySyncStatus({ status: "syncing" });

      if (hasServerToken()) {
        try {
          const batchRes = await ServerAPI.syncHistoryBatch(itemsToSync.map(stripUndefined));
          const syncedIds = getIdSetFromStorage("sppd_synced_history_ids");
          const pendingIds = getIdSetFromStorage(PENDING_HISTORY_IDS_KEY);
          itemsToSync.forEach((it) => {
            syncedIds.add(it.id);
            pendingIds.delete(it.id);
          });
          saveIdSetToStorage("sppd_synced_history_ids", syncedIds);
          saveIdSetToStorage(PENDING_HISTORY_IDS_KEY, pendingIds);

          const syncedMap = new Map<string, HistoryItem>();
          (Array.isArray(batchRes.history) ? batchRes.history : nextList).forEach((it: HistoryItem) => {
            if (it?.id) syncedMap.set(it.id, { ...it, syncStatus: "synced" });
          });
          const refreshed = nextList.map((it) => syncedMap.get(it.id) || { ...it, syncStatus: "synced" as const });
          saveLocalHistory(refreshed, true);
          updateHistorySyncStatus({
            status: "synced",
            backend: batchRes.dbInfo?.engine || currentHistorySyncStatus.backend,
            backendLabel: batchRes.dbInfo?.label || currentHistorySyncStatus.backendLabel,
            persistent: batchRes.dbInfo?.persistent ?? currentHistorySyncStatus.persistent,
            ephemeral: batchRes.dbInfo?.ephemeral ?? currentHistorySyncStatus.ephemeral,
            totalRemote: batchRes.history?.length ?? refreshed.length,
            lastSyncedAt: new Date().toISOString(),
            errorMessage: null,
          });
        } catch (err: any) {
          updateHistorySyncStatus({
            status: "error",
            errorMessage: err?.message || "Gagal sinkronisasi batch pemulihan JSON.",
          });
        }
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
                  ownerUid: it.ownerUid,
                  ownerEmail: it.ownerEmail,
                  createdBy: it.createdBy,
                  updatedBy: it.updatedBy,
                  activityLogs: it.activityLogs,
                },
                type: "history",
              }),
              { merge: true }
            )
              .then(() => {
                removeIdFromStorageSet(PENDING_HISTORY_IDS_KEY, it.id);
                addIdToStorageSet("sppd_synced_history_ids", it.id);
              })
              .catch(() => {})
          )
        ).catch(() => {});
      }
    }

    return { imported, skipped };
  },
};

export const ActivityLogDB = {
  subscribe: (callback: (logs: ActivityLog[]) => void) => {
    const buildLocalLogs = () => {
      const history = getLocalHistory();
      const map = new Map<string, ActivityLog>();
      history.forEach((h) => {
        (h.activityLogs || []).forEach((log) => {
          if (log?.id && !map.has(log.id)) map.set(log.id, log);
        });
      });
      const list = Array.from(map.values());
      list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      return list;
    };

    callback(buildLocalLogs());

    const onHistoryUpdate = () => {
      if (!hasServerToken()) {
        callback(buildLocalLogs());
      } else {
        ServerAPI.listActivityLogs()
          .then((res) => {
            const remoteLogs: ActivityLog[] = (Array.isArray(res.logs) ? res.logs : []).map((l: any) => ({
              id: l.id,
              timestamp: l.timestamp,
              action: l.action,
              userEmail: l.userEmail,
              userName: l.userName,
              suratId: l.suratId || l.historyId,
              noSurat: l.noSurat || "",
              title: l.title || "",
              description: l.description || "",
              details: l.details || {},
            }));
            const map = new Map<string, ActivityLog>();
            remoteLogs.forEach((l) => map.set(l.id, l));
            buildLocalLogs().forEach((l) => {
              if (!map.has(l.id)) map.set(l.id, l);
            });
            const merged = Array.from(map.values());
            merged.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
            callback(merged);
          })
          .catch(() => callback(buildLocalLogs()));
      }
    };

    window.addEventListener("sppd_history_updated", onHistoryUpdate);

    const unsubDual = bindDualListener(
      () => {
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
      },
      async () => {
        try {
          const res = await ServerAPI.listActivityLogs();
          const remoteLogs: ActivityLog[] = (Array.isArray(res.logs) ? res.logs : []).map((l: any) => ({
            id: l.id,
            timestamp: l.timestamp,
            action: l.action,
            userEmail: l.userEmail,
            userName: l.userName,
            suratId: l.suratId || l.historyId,
            noSurat: l.noSurat || "",
            title: l.title || "",
            description: l.description || "",
            details: l.details || {},
          }));
          const map = new Map<string, ActivityLog>();
          remoteLogs.forEach((l) => map.set(l.id, l));
          buildLocalLogs().forEach((l) => {
            if (!map.has(l.id)) map.set(l.id, l);
          });
          const merged = Array.from(map.values());
          merged.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
          callback(merged);
        } catch {}
      }
    );

    const unsubRealtimeLogs = RealtimeSync.subscribe("activity_logs", () => {
      if (hasServerToken()) {
        onHistoryUpdate();
      }
    });

    return () => {
      window.removeEventListener("sppd_history_updated", onHistoryUpdate);
      unsubRealtimeLogs();
      unsubDual();
    };
  },
  add: async (log: ActivityLog) => {
    if (!auth.currentUser) return;
    try {
      await setDoc(doc(db, "activity_logs", sanitizeDocId(log.id, "log")), stripUndefined(log));
    } catch {}
  },
};

/**
 * Isolated user auto-save scratchpad manager (synced per account across browsers/PCs).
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
    const owner = getCurrentOwnerIdentity();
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
      updatedAt: now,
      lastModifiedBy: owner.ownerEmail || auth.currentUser?.email || "Pengguna",
    };

    try {
      localStorage.setItem(`sppd_draft_${userId}`, JSON.stringify(draftPayload));
    } catch {}

    if (hasServerToken()) {
      try {
        await ServerAPI.saveDraft(stripUndefined(draftPayload));
        RealtimeSync.emitLocal("draft", "update", userId);
      } catch {}
      return;
    }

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
    } catch {}
  },

  getUserDraft: async (userId: string) => {
    if (!userId) return null;
    let localDraft: any = null;
    try {
      const local = localStorage.getItem(`sppd_draft_${userId}`);
      if (local) localDraft = JSON.parse(local);
    } catch {}

    if (hasServerToken()) {
      try {
        const res = await ServerAPI.getDraft();
        const remoteDraft = res?.draft;
        if (remoteDraft) {
          const remoteTs = new Date(remoteDraft.updatedAt || remoteDraft.createdAt || res.updatedAt || 0).getTime();
          const localTs = new Date(localDraft?.updatedAt || localDraft?.createdAt || 0).getTime();
          if (!localDraft || remoteTs >= localTs) {
            try {
              localStorage.setItem(`sppd_draft_${userId}`, JSON.stringify(remoteDraft));
            } catch {}
            return remoteDraft;
          }
        }
      } catch {}
      return localDraft;
    }

    if (!auth.currentUser) return localDraft;

    try {
      const docId = sanitizeDocId(`draft_${userId}`, "draft");
      const snap = await getDoc(doc(db, "history", docId));
      if (snap.exists()) {
        const d = snap.data();
        const remoteDraft = d.data || null;
        if (remoteDraft) {
          const remoteTs = new Date(remoteDraft.updatedAt || remoteDraft.createdAt || 0).getTime();
          const localTs = new Date(localDraft?.updatedAt || localDraft?.createdAt || 0).getTime();
          if (!localDraft || remoteTs >= localTs) {
            return remoteDraft;
          }
        }
      }
    } catch {}
    return localDraft;
  },

  clearUserDraft: async (userId: string) => {
    if (!userId) return;
    try {
      localStorage.removeItem(`sppd_draft_${userId}`);
    } catch {}

    if (hasServerToken()) {
      try {
        await ServerAPI.clearDraft();
        RealtimeSync.emitLocal("draft", "delete", userId);
      } catch {}
      return;
    }

    if (!auth.currentUser) return;
    try {
      const docId = sanitizeDocId(`draft_${userId}`, "draft");
      await deleteDoc(doc(db, "history", docId));
    } catch {}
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

    const pullConfigsFromServer = async (authoritativeDelete = false) => {
      try {
        const res = await ServerAPI.listConfigs();
        const remoteConfigs: SuratConfigItem[] = Array.isArray(res.configs) ? res.configs : [];
        const isEphemeralServer = Boolean(res.ephemeral);
        const deletedIds = getIdSetFromStorage("sppd_deleted_config_ids");
        const prevSyncedIds = getIdSetFromStorage("sppd_synced_config_ids");
        const remoteIds = new Set(remoteConfigs.map((r) => r.id).filter(Boolean));

        if (authoritativeDelete && !isEphemeralServer) {
          const cleanRemote = remoteConfigs.filter((c) => c?.id && !deletedIds.has(c.id));
          saveIdSetToStorage("sppd_synced_config_ids", new Set(cleanRemote.map((c) => c.id)));
          saveLocalConfigs(cleanRemote);
          callback(cleanRemote);
          return;
        }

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
    };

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
      () => pullConfigsFromServer(false)
    );

    const unsubRealtimeConfigs = RealtimeSync.subscribe("configs", (event) => {
      if (hasServerToken()) {
        pullConfigsFromServer(event.action === "delete").catch(() => {});
      }
    });

    const unsubReconnectConfigs = RealtimeSync.onReconnect(() => {
      if (hasServerToken()) {
        pullConfigsFromServer(false).catch(() => {});
      }
    });

    return () => {
      window.removeEventListener("sppd_configs_updated", onUpdate);
      unsubRealtimeConfigs();
      unsubReconnectConfigs();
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
        RealtimeSync.emitLocal("configs", "upsert", safeConfig.id);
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
        RealtimeSync.emitLocal("configs", "delete", id);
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
