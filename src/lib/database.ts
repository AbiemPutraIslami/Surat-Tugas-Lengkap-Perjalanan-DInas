import { collection, doc, setDoc, deleteDoc, getDocs, onSnapshot, query, getDoc, limit, getDocFromServer } from 'firebase/firestore';
import { db, auth } from './firebase';
import { Employee, HistoryItem, ActivityLog, UserStamp } from '@/types';
import { DEFAULT_EMPLOYEES } from './initial-employees';
import { consolidateAllEmployees, markEmployeeAsDeleted, clearDeletedEmployeeKeys, unmarkEmployeeAsDeleted } from './employee-sync';
import { validateEmployeeDatabaseIntegrity, verifyAndLogEmployeeDatabaseIntegrity } from './employee-integrity';

export { DEFAULT_EMPLOYEES, validateEmployeeDatabaseIntegrity, verifyAndLogEmployeeDatabaseIntegrity };

// Non-blocking resilient connection check
export async function testFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error: any) {
    console.warn("Firestore status: Operating in resilient local-first dual storage mode.", error?.message || "");
  }
}
testFirestoreConnection().catch(() => {});

function getUserId(): string {
  const user = auth.currentUser;
  if (user?.uid) return user.uid;
  try {
    const local = localStorage.getItem("sppd_local_auth_user");
    if (local) {
      const parsed = JSON.parse(local);
      if (parsed?.uid) return parsed.uid;
    }
  } catch (e) {}
  return "local-admin-abiem";
}

function getCurrentUserStamp(): UserStamp {
  const user = auth.currentUser;
  let email = user?.email;
  let name = user?.displayName;
  if (!email) {
    try {
      const local = localStorage.getItem("sppd_local_auth_user");
      if (local) {
        const parsed = JSON.parse(local);
        email = parsed?.email;
        name = parsed?.displayName;
      }
    } catch (e) {}
  }
  email = email || "abiemputra1@gmail.com";
  name = name || email.split("@")[0];
  return {
    email,
    name,
    timestamp: new Date().toISOString()
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const msg = error instanceof Error ? error.message : String(error);
  // Log notice instead of breaking the app
  console.warn(`[Storage Fallback] ${operationType} on ${path || 'document'}: ${msg}`);
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const result: Record<string, any> = {};
    Object.entries(value as Record<string, any>).forEach(([k, v]) => {
      if (v !== undefined) {
        result[k] = stripUndefined(v);
      }
    });
    return result as T;
  }
  return value;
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
  return Object.values(biayaMap).flat().reduce((s: number, i: any) => s + (i?.jumlah || 0), 0);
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
    // Consolidate with history, drafts, legacy defaults, and official 90 roster without dropping any custom additions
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
  } catch (e) {
    // Graceful fallback
  }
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

  // 1. Read primary sppd_history
  try {
    const saved = localStorage.getItem("sppd_history");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        parsed.forEach((it) => {
          if (it && it.id) itemMap.set(it.id, it);
        });
      }
    }
  } catch (e) {}

  // 2. Read mirror backup sppd_history_backup
  try {
    const backup = localStorage.getItem("sppd_history_backup");
    if (backup) {
      const parsed = JSON.parse(backup);
      if (Array.isArray(parsed)) {
        parsed.forEach((it) => {
          if (it && it.id && !itemMap.has(it.id)) {
            itemMap.set(it.id, it);
          }
        });
      }
    }
  } catch (e) {}

  // 3. Read isolated item-level keys (sppd_hist_item_*)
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

function saveLocalHistory(data: HistoryItem[]) {
  // 1. Primary list
  try {
    localStorage.setItem("sppd_history", JSON.stringify(data));
  } catch (e) {
    console.warn("Storage quota limit reached on sppd_history, relying on backup and IDB");
  }

  // 2. Mirror backup
  try {
    localStorage.setItem("sppd_history_backup", JSON.stringify(data));
  } catch (e) {}

  // 3. Isolated keys per item (quota-resistant item isolation)
  data.forEach((item) => {
    if (item && item.id) {
      try {
        localStorage.setItem(`sppd_hist_item_${item.id}`, JSON.stringify(item));
      } catch (e) {}
    }
  });

  // 4. Save to IndexedDB asynchronously
  saveHistoryToIndexedDB(data).catch(() => {});

  // 5. Dispatch update notification
  window.dispatchEvent(new CustomEvent("sppd_history_updated", { detail: data }));
}

function getLocalRoles(): any[] {
  try {
    const saved = localStorage.getItem("sppd_user_roles");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {}
  const defaults = [
    { id: "local-admin-abiem", email: "abiemputra1@gmail.com", role: "admin" },
    { id: "local-admin-sppd", email: "admin@sppd.local", role: "admin" },
    { id: "local-superadmin", email: "superadmin@sppd.local", role: "admin" }
  ];
  try {
    localStorage.setItem("sppd_user_roles", JSON.stringify(defaults));
  } catch (e) {}
  return defaults;
}

function saveLocalRoles(roles: any[]) {
  try {
    localStorage.setItem("sppd_user_roles", JSON.stringify(roles));
    window.dispatchEvent(new CustomEvent("sppd_roles_updated", { detail: roles }));
  } catch (e) {}
}

export const RoleDB = {
  getRole: async (): Promise<"admin" | "user"> => {
    const userId = getUserId();
    const stamp = getCurrentUserStamp();
    if (stamp.email === 'abiemputra1@gmail.com' || stamp.email === 'admin@sppd.local' || stamp.email === 'superadmin@sppd.local') {
      return "admin";
    }
    
    // Check local roles
    const localRoles = getLocalRoles();
    const foundLocal = localRoles.find(r => r.id === userId || r.email === stamp.email);
    if (foundLocal?.role) return foundLocal.role as "admin" | "user";

    try {
      const docRef = doc(db, `userRoles/${userId}`);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return docSnap.data().role as "admin" | "user";
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.GET, `userRoles/${userId}`);
    }
    return "user";
  },

  ensureRoleExists: async (email: string) => {
    const userId = getUserId();
    const initialRole = (email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local') ? 'admin' : 'user';
    
    // Ensure in local roles
    const current = getLocalRoles();
    if (!current.some(r => r.id === userId || r.email === email)) {
      const updated = [...current, { id: userId, email, role: initialRole }];
      saveLocalRoles(updated);
    }

    try {
      const docRef = doc(db, `userRoles/${userId}`);
      const docSnap = await getDoc(docRef);
      if (!docSnap.exists()) {
        await setDoc(docRef, { id: userId, email, role: initialRole });
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `userRoles/${userId}`);
    }
  },

  subscribeAll: (callback: (data: any[]) => void) => {
    callback(getLocalRoles());

    const onUpdate = (e: any) => {
      if (e.detail) callback(e.detail);
    };
    window.addEventListener("sppd_roles_updated", onUpdate);

    let unsub = () => {};
    try {
      const q = query(collection(db, `userRoles`));
      unsub = onSnapshot(q, (snapshot) => {
        const roles: any[] = [];
        snapshot.forEach(doc => {
          roles.push({ ...doc.data() });
        });
        if (roles.length > 0) {
          saveLocalRoles(roles);
          callback(roles);
        }
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, `userRoles`);
        callback(getLocalRoles());
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `userRoles`);
    }

    return () => {
      window.removeEventListener("sppd_roles_updated", onUpdate);
      unsub();
    };
  },

  updateRole: async (userId: string, email: string, role: string) => {
    const current = getLocalRoles();
    const existingIdx = current.findIndex(r => r.id === userId || r.email === email);
    let updated: any[];
    if (existingIdx >= 0) {
      updated = [...current];
      updated[existingIdx] = { ...updated[existingIdx], role };
    } else {
      updated = [...current, { id: userId, email, role }];
    }
    saveLocalRoles(updated);

    try {
      await setDoc(doc(db, `userRoles/${userId}`), { id: userId, email, role }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `userRoles/${userId}`);
    }
  },

  deleteRole: async (userId: string) => {
    const current = getLocalRoles();
    const updated = current.filter(r => r.id !== userId);
    saveLocalRoles(updated);

    try {
      await deleteDoc(doc(db, `userRoles/${userId}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `userRoles/${userId}`);
    }
  }
};

// Employees DB with Dual-Store Resiliency
export const EmployeeDB = {
  subscribe: (callback: (data: Employee[]) => void) => {
    callback(getLocalEmployees());

    const onUpdate = (e: any) => {
      if (e.detail) callback(e.detail);
    };
    window.addEventListener("sppd_employees_updated", onUpdate);

    let unsub = () => {};
    try {
      const q = query(collection(db, `employees`));
      unsub = onSnapshot(q, (snapshot) => {
        const firestoreEmployees: Employee[] = [];
        snapshot.forEach(doc => firestoreEmployees.push({ ...doc.data() } as Employee));
        // Smart merge so cloud documents and local additions/edits complement each other
        const consolidated = consolidateAllEmployees(getLocalEmployees(), firestoreEmployees);
        callback(consolidated);
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, `employees`);
        callback(getLocalEmployees());
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `employees`);
    }

    return () => {
      window.removeEventListener("sppd_employees_updated", onUpdate);
      unsub();
    };
  },

  add: async (emp: Employee) => {
    unmarkEmployeeAsDeleted(emp);
    const current = getLocalEmployees();
    const existingIdx = current.findIndex(e => e.id === emp.id);
    let updated: Employee[];
    if (existingIdx >= 0) {
      updated = [...current];
      updated[existingIdx] = emp;
    } else {
      updated = [emp, ...current];
    }
    saveLocalEmployees(updated);

    try {
      await setDoc(doc(db, `employees/${emp.id}`), stripUndefined({ ...emp }));
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `employees/${emp.id}`);
    }
  },

  update: async (id: string, newEmpData: Partial<Employee>) => {
    unmarkEmployeeAsDeleted({ id, ...newEmpData });
    const current = getLocalEmployees();
    const updated = current.map(e => e.id === id ? { ...e, ...newEmpData } : e);
    saveLocalEmployees(updated);

    try {
      await setDoc(doc(db, `employees/${id}`), stripUndefined(newEmpData), { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `employees/${id}`);
    }
  },

  delete: async (id: string) => {
    const current = getLocalEmployees();
    const empToDelete = current.find(e => e.id === id);
    markEmployeeAsDeleted(id, empToDelete);
    const updated = current.filter(e => e.id !== id);
    saveLocalEmployees(updated);

    try {
      await deleteDoc(doc(db, `employees/${id}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `employees/${id}`);
    }
  },

  syncAndRestoreAllEmployees: async () => {
    clearDeletedEmployeeKeys();
    const cloudEmployees: Employee[] = [];
    try {
      const snap = await getDocs(collection(db, "employees"));
      snap.forEach(d => cloudEmployees.push({ ...d.data() } as Employee));
    } catch (e) {}

    const consolidated = consolidateAllEmployees(getLocalEmployees(), cloudEmployees, true);
    saveLocalEmployees(consolidated);

    // Background push missing entries to Firestore
    try {
      for (const emp of consolidated) {
        setDoc(doc(db, `employees/${emp.id}`), {
          id: emp.id,
          nama: emp.nama,
          nip: emp.nip,
          pangkat: emp.pangkat,
          golongan: emp.golongan || "-",
          jabatan: emp.jabatan,
          bidang: emp.bidang || "Sekretariat"
        }, { merge: true }).catch(() => {});
      }
    } catch (e) {}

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
  }
};

// History DB with Dual-Store Resiliency
export const HistoryDB = {
  subscribe: (callback: (data: HistoryItem[]) => void) => {
    // 1. Immediate retrieval from multi-source local storage
    const initial = getLocalHistory();
    callback(initial);

    // 2. Hydrate from IndexedDB in case browser localStorage was ever cleared
    loadHistoryFromIndexedDB().then((idbItems) => {
      if (idbItems && idbItems.length > 0) {
        const currentLocal = getLocalHistory();
        const mergedMap = new Map<string, HistoryItem>();
        currentLocal.forEach(it => { if (it?.id) mergedMap.set(it.id, it); });
        let hasNewFromIDB = false;
        idbItems.forEach(it => {
          if (it?.id && !mergedMap.has(it.id)) {
            mergedMap.set(it.id, it);
            hasNewFromIDB = true;
          }
        });
        if (hasNewFromIDB) {
          const merged = Array.from(mergedMap.values());
          merged.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
          saveLocalHistory(merged);
          callback(merged);
        }
      }
    }).catch(() => {});

    const onUpdate = (e: any) => {
      if (e.detail) callback(e.detail);
    };
    window.addEventListener("sppd_history_updated", onUpdate);

    let unsub = () => {};
    try {
      const q = query(collection(db, `history`));
      unsub = onSnapshot(q, (snapshot) => {
        const remoteHistory: HistoryItem[] = [];
        snapshot.forEach(doc => {
          if (doc.id.startsWith("draft_") || doc.id.startsWith("auto-save-draft")) {
            return;
          }
          const docData = doc.data();
          remoteHistory.push({
            id: docData.id || doc.id,
            createdAt: docData.date || new Date().toISOString(),
            title: docData.data?.title || "Draf Tanpa Judul",
            suratData: docData.data?.suratData || {},
            selectedEmployees: Array.isArray(docData.data?.selectedEmployees) ? docData.data.selectedEmployees : [],
            biayaMap: docData.data?.biayaMap && typeof docData.data.biayaMap === "object" ? docData.data.biayaMap : {},
            createdBy: docData.data?.createdBy || null,
            updatedBy: docData.data?.updatedBy || null,
            activityLogs: Array.isArray(docData.data?.activityLogs) ? docData.data.activityLogs : []
          } as HistoryItem);
        });

        // CRITICAL FIX: Merge remote and local! Never wipe local items!
        const localNow = getLocalHistory();
        const mergedMap = new Map<string, HistoryItem>();

        // 1. Retain all local items
        localNow.forEach(item => {
          if (item && item.id) mergedMap.set(item.id, item);
        });

        // 2. Merge with remote items
        remoteHistory.forEach(item => {
          if (item && item.id) {
            const existing = mergedMap.get(item.id);
            if (!existing || new Date(item.createdAt || 0).getTime() >= new Date(existing.createdAt || 0).getTime()) {
              mergedMap.set(item.id, item);
            }
          }
        });

        const finalMerged = Array.from(mergedMap.values());
        finalMerged.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        // Save resiliently across all storage tiers
        saveLocalHistory(finalMerged);
        callback(finalMerged);

        // Background push any local items missing from Firestore so they are safely backed up in the cloud as well
        localNow.forEach(localItem => {
          if (localItem && localItem.id && !remoteHistory.some(r => r.id === localItem.id)) {
            setDoc(doc(db, `history/${localItem.id}`), stripUndefined({
              id: localItem.id,
              date: localItem.createdAt || new Date().toISOString(),
              data: {
                title: localItem.title,
                suratData: localItem.suratData,
                selectedEmployees: localItem.selectedEmployees,
                biayaMap: localItem.biayaMap,
                createdBy: localItem.createdBy,
                updatedBy: localItem.updatedBy,
                activityLogs: localItem.activityLogs
              },
              type: "history"
            })).catch(() => {});
          }
        });
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, `history`);
        callback(getLocalHistory());
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `history`);
    }

    return () => {
      window.removeEventListener("sppd_history_updated", onUpdate);
      unsub();
    };
  },

  add: async (item: HistoryItem, userEmail?: string, userName?: string) => {
    const stamp = getCurrentUserStamp();
    const authorEmail = userEmail || stamp.email;
    const authorName = userName || stamp.name || authorEmail.split("@")[0];
    const now = new Date().toISOString();

    const initialLog: ActivityLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: now,
      action: "create",
      userEmail: authorEmail,
      userName: authorName,
      suratId: item.id,
      noSurat: item.suratData?.noSurat || "",
      title: item.title || "Draf Surat",
      description: `Surat dibuat oleh ${authorEmail}`,
      details: {
        totalBiaya: computeHistoryTotalBiaya(item),
        employeeCount: item.selectedEmployees?.length || 0,
        tujuan: item.suratData?.tempatTujuan || "",
        tglBerangkat: item.suratData?.tglBerangkat || ""
      }
    };

    const existingLogs = item.activityLogs || [];
    const updatedLogs = [initialLog, ...existingLogs];

    const createdBy: UserStamp = item.createdBy || {
      email: authorEmail,
      name: authorName,
      timestamp: now
    };
    const updatedBy: UserStamp = {
      email: authorEmail,
      name: authorName,
      timestamp: now
    };

    const preparedItem: HistoryItem = {
      ...item,
      createdBy,
      updatedBy,
      activityLogs: updatedLogs
    };

    // Save to local storage immediately
    const current = getLocalHistory();
    const existingIdx = current.findIndex(h => h.id === item.id);
    let updatedHistory: HistoryItem[];
    if (existingIdx >= 0) {
      updatedHistory = [...current];
      updatedHistory[existingIdx] = preparedItem;
    } else {
      updatedHistory = [preparedItem, ...current];
    }
    saveLocalHistory(updatedHistory);

    try {
      await setDoc(doc(db, `history/${item.id}`), stripUndefined({
        id: item.id,
        date: item.createdAt || now,
        data: {
          title: item.title,
          suratData: item.suratData,
          selectedEmployees: item.selectedEmployees,
          biayaMap: item.biayaMap,
          createdBy,
          updatedBy,
          activityLogs: updatedLogs
        },
        type: "history"
      }));

      await setDoc(doc(db, `activity_logs/${initialLog.id}`), stripUndefined(initialLog)).catch(() => {});
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `history/${item.id}`);
    }
  },

  update: async (id: string, updatedItem: HistoryItem, userEmail?: string, userName?: string, changeDescription?: string) => {
    const stamp = getCurrentUserStamp();
    const authorEmail = userEmail || stamp.email;
    const authorName = userName || stamp.name || authorEmail.split("@")[0];
    const now = new Date().toISOString();

    const updateLog: ActivityLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: now,
      action: "update",
      userEmail: authorEmail,
      userName: authorName,
      suratId: id,
      noSurat: updatedItem.suratData?.noSurat || "",
      title: updatedItem.title || "Draf Surat",
      description: changeDescription || `Surat diubah dan diperbarui oleh ${authorEmail}`,
      details: {
        totalBiaya: computeHistoryTotalBiaya(updatedItem),
        employeeCount: updatedItem.selectedEmployees?.length || 0,
        tujuan: updatedItem.suratData?.tempatTujuan || "",
        tglBerangkat: updatedItem.suratData?.tglBerangkat || ""
      }
    };

    const existingLogs = updatedItem.activityLogs || [];
    const updatedLogs = [updateLog, ...existingLogs.slice(0, 49)];

    const updatedBy: UserStamp = {
      email: authorEmail,
      name: authorName,
      timestamp: now
    };

    const finalItem: HistoryItem = {
      ...updatedItem,
      updatedBy,
      activityLogs: updatedLogs
    };

    // Save to local storage immediately (upsert so missing IDs are never silently dropped)
    const current = getLocalHistory();
    const foundIndex = current.findIndex(h => h.id === id);
    const updated = foundIndex >= 0
      ? current.map(h => h.id === id ? finalItem : h)
      : [finalItem, ...current];
    saveLocalHistory(updated);

    try {
      await setDoc(doc(db, `history/${id}`), stripUndefined({
        id: updatedItem.id,
        date: updatedItem.createdAt || now,
        data: {
          title: updatedItem.title,
          suratData: updatedItem.suratData,
          selectedEmployees: updatedItem.selectedEmployees,
          biayaMap: updatedItem.biayaMap,
          createdBy: updatedItem.createdBy || { email: authorEmail, name: authorName, timestamp: updatedItem.createdAt || now },
          updatedBy,
          activityLogs: updatedLogs
        },
        type: "history"
      }), { merge: true });

      await setDoc(doc(db, `activity_logs/${updateLog.id}`), stripUndefined(updateLog)).catch(() => {});
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `history/${id}`);
    }
  },

  delete: async (id: string, userEmail?: string, title?: string) => {
    const current = getLocalHistory();
    const updated = current.filter(h => h.id !== id);

    // Remove from isolated per-item key
    try {
      localStorage.removeItem(`sppd_hist_item_${id}`);
    } catch (e) {}

    // Remove from IndexedDB
    deleteHistoryFromIndexedDB(id).catch(() => {});

    saveLocalHistory(updated);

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
        title: title || "Surat Dihapus",
        description: `Riwayat surat "${title || id}" dihapus oleh ${authorEmail}`
      };

      await setDoc(doc(db, `activity_logs/${deleteLog.id}`), stripUndefined(deleteLog)).catch(() => {});
      await deleteDoc(doc(db, `history/${id}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `history/${id}`);
    }
  }
};

export const ActivityLogDB = {
  subscribe: (callback: (logs: ActivityLog[]) => void) => {
    // Read from recent history logs
    const history = getLocalHistory();
    const logs: ActivityLog[] = history.flatMap(h => h.activityLogs || []);
    logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    callback(logs);

    let unsub = () => {};
    try {
      const q = query(collection(db, `activity_logs`), limit(100));
      unsub = onSnapshot(q, (snapshot) => {
        const remoteLogs: ActivityLog[] = [];
        snapshot.forEach(doc => {
          remoteLogs.push(doc.data() as ActivityLog);
        });
        remoteLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        if (remoteLogs.length > 0) {
          callback(remoteLogs);
        }
      }, () => {});
    } catch (e) {}

    return () => unsub();
  },
  add: async (log: ActivityLog) => {
    try {
      await setDoc(doc(db, `activity_logs/${log.id}`), stripUndefined(log));
    } catch (e) {}
  }
};

/**
 * Isolated user auto-save scratchpad manager.
 */
export const DraftDB = {
  saveUserDraft: async (userId: string, draft: {
    suratData: any;
    selectedEmployees: Employee[];
    biayaMap: Record<string, any>;
  }) => {
    if (!userId) return;
    const docId = `draft_${userId}`;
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
      lastModifiedBy: auth.currentUser?.email || "Pengguna"
    };

    try {
      localStorage.setItem(`sppd_draft_${userId}`, JSON.stringify(draftPayload));
    } catch (e) {}

    try {
      await setDoc(doc(db, `history/${docId}`), stripUndefined({
        id: docId,
        date: now,
        data: draftPayload,
        type: "history"
      }));
    } catch (e) {}
  },

  getUserDraft: async (userId: string) => {
    if (!userId) return null;
    try {
      const local = localStorage.getItem(`sppd_draft_${userId}`);
      if (local) return JSON.parse(local);
    } catch (e) {}

    try {
      const docId = `draft_${userId}`;
      const snap = await getDoc(doc(db, `history/${docId}`));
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
    try {
      const docId = `draft_${userId}`;
      await deleteDoc(doc(db, `history/${docId}`));
    } catch (e) {}
  }
};

export const BackupDB = {
  exportAllData: async () => {
    try {
      const [empSnap, histSnap, confSnap] = await Promise.all([
        getDocs(collection(db, 'employees')).catch(() => null),
        getDocs(collection(db, 'history')).catch(() => null),
        getDocs(collection(db, 'configs')).catch(() => null)
      ]);

      const employees = empSnap ? empSnap.docs.map(d => d.data()) : getLocalEmployees();
      const history = histSnap ? histSnap.docs.map(d => d.data()).filter(d => !d.id?.startsWith("draft_") && !d.id?.startsWith("auto-save-draft")) : getLocalHistory();
      const configs = confSnap ? confSnap.docs.map(d => d.data()) : [];

      return {
        exportedAt: new Date().toISOString(),
        version: "1.0",
        employees: employees.length > 0 ? employees : getLocalEmployees(),
        history: history.length > 0 ? history : getLocalHistory(),
        configs
      };
    } catch (e) {
      return {
        exportedAt: new Date().toISOString(),
        version: "1.0",
        employees: getLocalEmployees(),
        history: getLocalHistory(),
        configs: []
      };
    }
  }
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

    let unsub = () => {};
    try {
      const q = query(collection(db, `configs`));
      unsub = onSnapshot(q, (snapshot) => {
        const remoteConfigs: SuratConfigItem[] = [];
        snapshot.forEach(doc => remoteConfigs.push({ ...doc.data() } as SuratConfigItem));
        if (remoteConfigs.length > 0) {
          const localNow = getLocalConfigs();
          const mergedMap = new Map<string, SuratConfigItem>();
          localNow.forEach(c => { if (c?.id) mergedMap.set(c.id, c); });
          remoteConfigs.forEach(c => { if (c?.id) mergedMap.set(c.id, c); });
          const merged = Array.from(mergedMap.values());
          saveLocalConfigs(merged);
          callback(merged);
        }
      }, () => {});
    } catch (e) {}

    return () => {
      window.removeEventListener("sppd_configs_updated", onUpdate);
      unsub();
    };
  },
  add: async (config: SuratConfigItem) => {
    const current = getLocalConfigs();
    const existingIdx = current.findIndex(c => c.id === config.id);
    const updated = existingIdx >= 0
      ? current.map(c => c.id === config.id ? config : c)
      : [config, ...current];
    saveLocalConfigs(updated);

    try {
      await setDoc(doc(db, `configs/${config.id}`), stripUndefined({ ...config }));
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `configs/${config.id}`);
    }
  },
  delete: async (id: string) => {
    const current = getLocalConfigs();
    const updated = current.filter(c => c.id !== id);
    saveLocalConfigs(updated);

    try {
      await deleteDoc(doc(db, `configs/${id}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `configs/${id}`);
    }
  }
};

import { TemplateStorage, TemplateItem } from './template-storage';

export type { TemplateItem };

export const TemplateDB = {
  subscribe: (callback: (data: TemplateItem[]) => void) => {
    return TemplateStorage.subscribe(callback);
  },
  add: async (template: TemplateItem) => {
    await TemplateStorage.save(template);
  },
  update: async (id: string, name: string) => {
    await TemplateStorage.updateName(id, name);
  },
  delete: async (id: string) => {
    await TemplateStorage.delete(id);
  }
};
