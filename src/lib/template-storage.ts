// Template Storage System with Cross-Device Firestore Sync (including chunked large .docx) + Local IndexedDB/localStorage cache
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  Unsubscribe,
} from "firebase/firestore";
import { ServerAPI, hasServerToken } from "./server-api";
import { RealtimeSync } from "./realtime-sync";

export interface TemplateItem {
  id: string;
  name: string;
  content: string; // base64 string
  createdAt?: string;
  sizeBytes?: number;
  cloudSynced?: boolean;
}

export interface TemplateRegistryEntry {
  id: string;
  name: string;
  storageKey: string;
  createdAt: string;
  sizeBytes?: number;
}

export interface SaveTemplateResult {
  id: string;
  cloudSynced: boolean;
  cloudError?: string;
}

const DB_NAME = "sppd_templates_db";
const DB_VERSION = 1;
const STORE_NAME = "templates";
const LOCAL_STORAGE_PREFIX = "sppd_tpl_doc_";
const LOCAL_STORAGE_REGISTRY = "sppd_tpl_registry";
const DELETED_TPL_IDS_KEY = "sppd_deleted_template_ids";
const DIRECT_DOC_CHAR_LIMIT = 700000;
const CHUNK_CHAR_SIZE = 650000;
const CHUNKED_SENTINEL = "__CHUNKED__";

function sanitizeTemplateId(rawId?: string): string {
  const cleaned = (rawId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 120);
  if (cleaned && /^[a-zA-Z0-9_\-]+$/.test(cleaned)) {
    return cleaned;
  }
  return `tpl_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

function getDeletedTemplateIds(): Set<string> {
  if (typeof window === "undefined" || !window.localStorage) return new Set();
  try {
    const raw = localStorage.getItem(DELETED_TPL_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch {}
  return new Set();
}

function markTemplateDeleted(id: string) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const set = getDeletedTemplateIds();
    set.add(id);
    localStorage.setItem(DELETED_TPL_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

function unmarkTemplateDeleted(id: string) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const set = getDeletedTemplateIds();
    if (set.delete(id)) {
      localStorage.setItem(DELETED_TPL_IDS_KEY, JSON.stringify(Array.from(set)));
    }
  } catch {}
}

function openIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB not supported in this environment"));
    }
    const timer = setTimeout(() => {
      reject(new Error("IndexedDB open timeout"));
    }, 2000);

    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const idb = request.result;
        if (!idb.objectStoreNames.contains(STORE_NAME)) {
          idb.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        clearTimeout(timer);
        resolve(request.result);
      };
      request.onerror = () => {
        clearTimeout(timer);
        reject(request.error);
      };
      request.onblocked = () => {
        clearTimeout(timer);
        reject(new Error("IndexedDB blocked"));
      };
    } catch (err) {
      clearTimeout(timer);
      reject(err);
    }
  });
}

let cachedTemplates: TemplateItem[] = [];
const subscribers = new Set<(templates: TemplateItem[]) => void>();

function sortTemplatesDesc(list: TemplateItem[]): TemplateItem[] {
  return [...list].sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return timeB - timeA;
  });
}

function notifySubscribers() {
  const current = [...cachedTemplates];
  subscribers.forEach((cb) => {
    try {
      cb(current);
    } catch (e) {
      console.error("Error notifying template subscriber:", e);
    }
  });
}

function saveToUniqueLocalStorageKey(item: TemplateItem) {
  if (typeof window === "undefined" || !window.localStorage) return;
  const uniqueKey = `${LOCAL_STORAGE_PREFIX}${item.id}`;
  try {
    localStorage.setItem(uniqueKey, JSON.stringify(item));
    updateLocalStorageRegistry();
  } catch (err) {
    console.warn(`[TemplateStorage] localStorage quota reached for ${uniqueKey}. IndexedDB remains active.`, err);
    updateLocalStorageRegistry();
  }
}

function updateLocalStorageRegistry() {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const registry: TemplateRegistryEntry[] = cachedTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      storageKey: `${LOCAL_STORAGE_PREFIX}${t.id}`,
      createdAt: t.createdAt || new Date().toISOString(),
      sizeBytes: t.sizeBytes || (t.content ? Math.round((t.content.length * 3) / 4) : 0),
    }));
    localStorage.setItem(LOCAL_STORAGE_REGISTRY, JSON.stringify(registry));
  } catch {}
}

function deleteFromUniqueLocalStorageKey(id: string) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${id}`);
    localStorage.removeItem(`sppd_tpl_${id}`);
    updateLocalStorageRegistry();
  } catch {}
}

function loadAllFromUniqueLocalStorageKeys(): TemplateItem[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  const results: TemplateItem[] = [];
  const seenIds = new Set<string>();

  try {
    const regRaw = localStorage.getItem(LOCAL_STORAGE_REGISTRY);
    if (regRaw) {
      const reg: TemplateRegistryEntry[] = JSON.parse(regRaw);
      if (Array.isArray(reg)) {
        for (const entry of reg) {
          if (!entry.id || seenIds.has(entry.id)) continue;
          const key = entry.storageKey || `${LOCAL_STORAGE_PREFIX}${entry.id}`;
          const itemRaw = localStorage.getItem(key) || localStorage.getItem(`sppd_tpl_${entry.id}`);
          if (itemRaw) {
            try {
              const parsed: TemplateItem = JSON.parse(itemRaw);
              if (parsed && parsed.id && parsed.content && parsed.content !== CHUNKED_SENTINEL) {
                results.push(parsed);
                seenIds.add(parsed.id);
              }
            } catch {}
          }
        }
      }
    }
  } catch {}

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith(LOCAL_STORAGE_PREFIX) || key.startsWith("sppd_tpl_tpl_"))) {
        const id = key.replace(LOCAL_STORAGE_PREFIX, "").replace("sppd_tpl_", "");
        if (!seenIds.has(id)) {
          const raw = localStorage.getItem(key);
          if (raw) {
            try {
              const parsed: TemplateItem = JSON.parse(raw);
              if (parsed && parsed.id && parsed.content && parsed.content !== CHUNKED_SENTINEL) {
                results.push(parsed);
                seenIds.add(parsed.id);
              }
            } catch {}
          }
        }
      }
    }
  } catch {}

  try {
    const legacyRaw = localStorage.getItem("sppd_templates");
    if (legacyRaw) {
      const parsedLegacy = JSON.parse(legacyRaw);
      if (Array.isArray(parsedLegacy) && parsedLegacy.length > 0) {
        for (const legacyItem of parsedLegacy) {
          if (legacyItem && legacyItem.id && legacyItem.content && !seenIds.has(legacyItem.id)) {
            const uniqueKey = `${LOCAL_STORAGE_PREFIX}${legacyItem.id}`;
            localStorage.setItem(uniqueKey, JSON.stringify(legacyItem));
            results.push(legacyItem);
            seenIds.add(legacyItem.id);
          }
        }
      }
    }
  } catch {}

  return results;
}

async function loadAllFromIndexedDB(): Promise<TemplateItem[]> {
  try {
    const idb = await openIndexedDB();
    const tx = idb.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();

    return new Promise((resolve) => {
      request.onsuccess = async () => {
        let items = ((request.result as TemplateItem[]) || []).filter(
          (it) => it && it.id && it.content && it.content !== CHUNKED_SENTINEL
        );

        const localItems = loadAllFromUniqueLocalStorageKeys();
        if (items.length === 0 && localItems.length > 0) {
          for (const tpl of localItems) {
            await putToIndexedDB(tpl);
          }
          items = localItems;
        } else {
          for (const loc of localItems) {
            if (!items.some((it) => it.id === loc.id)) {
              await putToIndexedDB(loc);
              items.push(loc);
            }
          }
        }

        resolve(sortTemplatesDesc(items));
      };
      request.onerror = () => {
        resolve(sortTemplatesDesc(loadAllFromUniqueLocalStorageKeys()));
      };
    });
  } catch {
    return sortTemplatesDesc(loadAllFromUniqueLocalStorageKeys());
  }
}

function putToIndexedDB(item: TemplateItem): Promise<void> {
  return new Promise(async (resolve) => {
    const timer = setTimeout(() => resolve(), 2000);
    try {
      const idb = await openIndexedDB();
      const tx = idb.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(item);
      req.onsuccess = () => {
        clearTimeout(timer);
        resolve();
      };
      req.onerror = () => {
        clearTimeout(timer);
        resolve();
      };
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

function deleteFromIndexedDB(id: string): Promise<void> {
  return new Promise(async (resolve) => {
    const timer = setTimeout(() => resolve(), 2000);
    try {
      const idb = await openIndexedDB();
      const tx = idb.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => {
        clearTimeout(timer);
        resolve();
      };
      req.onerror = () => {
        clearTimeout(timer);
        resolve();
      };
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

async function clearIndexedDB(): Promise<void> {
  try {
    const idb = await openIndexedDB();
    await new Promise<void>((resolve) => {
      const tx = idb.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {}
}

async function uploadTemplateToFirestore(item: TemplateItem): Promise<void> {
  if (!auth.currentUser) {
    throw new Error("Pengguna belum login ke Firebase.");
  }

  const safeId = sanitizeTemplateId(item.id);
  const safeName = (item.name || "Template.docx").slice(0, 200);
  const createdAt = (item.createdAt || new Date().toISOString()).slice(0, 50);
  const sizeBytes =
    typeof item.sizeBytes === "number" && item.sizeBytes >= 0
      ? item.sizeBytes
      : Math.round((item.content.length * 3) / 4);

  if (item.content.length < DIRECT_DOC_CHAR_LIMIT) {
    await setDoc(
      doc(db, `templates/${safeId}`),
      {
        id: safeId,
        name: safeName,
        content: item.content,
        createdAt,
        sizeBytes,
        chunkCount: 0,
      },
      { merge: true }
    );
    return;
  }

  // Split large .docx templates into ordered chunks in subcollection
  const chunks: string[] = [];
  for (let offset = 0; offset < item.content.length; offset += CHUNK_CHAR_SIZE) {
    chunks.push(item.content.slice(offset, offset + CHUNK_CHAR_SIZE));
  }

  if (chunks.length >= 50) {
    throw new Error("Ukuran file template melebihi batas maksimal (~24 MB).");
  }

  await Promise.all(
    chunks.map((chunkData, idx) =>
      setDoc(doc(db, `templates/${safeId}/chunks/chunk_${idx}`), {
        index: idx,
        data: chunkData,
      })
    )
  );

  await setDoc(
    doc(db, `templates/${safeId}`),
    {
      id: safeId,
      name: safeName,
      content: CHUNKED_SENTINEL,
      createdAt,
      sizeBytes,
      chunkCount: chunks.length,
    },
    { merge: true }
  );
}

async function deleteTemplateFromFirestore(id: string): Promise<void> {
  if (!auth.currentUser) return;
  const safeId = sanitizeTemplateId(id);
  try {
    const chunkSnap = await getDocs(collection(db, `templates/${safeId}/chunks`));
    if (!chunkSnap.empty) {
      await Promise.all(chunkSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
    }
  } catch {}
  await deleteDoc(doc(db, `templates/${safeId}`));
}

async function resolveRemoteTemplate(raw: any): Promise<TemplateItem | null> {
  if (!raw || !raw.id || !raw.name || typeof raw.content !== "string") return null;

  let fullContent = raw.content;
  if (raw.content === CHUNKED_SENTINEL) {
    // Reuse local cached copy if already cached for this ID & chunkCount hasn't changed
    const localExisting = cachedTemplates.find((t) => t.id === raw.id);
    if (
      localExisting &&
      localExisting.content &&
      localExisting.content !== CHUNKED_SENTINEL &&
      (!raw.sizeBytes || localExisting.sizeBytes === raw.sizeBytes)
    ) {
      fullContent = localExisting.content;
    } else {
      try {
        const chunkSnap = await getDocs(collection(db, `templates/${raw.id}/chunks`));
        if (chunkSnap.empty) return null;
        const sortedChunks = chunkSnap.docs
          .map((d) => d.data() as { index: number; data: string })
          .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
        fullContent = sortedChunks.map((c) => c.data || "").join("");
      } catch (e) {
        console.warn(`[TemplateStorage] Gagal memuat potongan template ${raw.id}:`, e);
        return null;
      }
    }
  }

  if (!fullContent || fullContent === CHUNKED_SENTINEL) return null;

  return {
    id: raw.id,
    name: raw.name,
    content: fullContent,
    createdAt: raw.createdAt || new Date().toISOString(),
    sizeBytes:
      typeof raw.sizeBytes === "number"
        ? raw.sizeBytes
        : Math.round((fullContent.length * 3) / 4),
    cloudSynced: true,
  };
}

// Singleton shared Firestore listener bound to auth state
let activeFirestoreUnsub: Unsubscribe | null = null;
let authListenerInitialized = false;
let lastBoundUid: string | null = null;
let isSyncingToCloud = false;

async function applyRemoteSnapshot(snapshotDocs: any[], fromServer: boolean) {
  const deletedIds = getDeletedTemplateIds();
  const remoteMap = new Map<string, any>();

  for (const d of snapshotDocs) {
    const raw = d.data();
    if (raw?.id && raw?.name && raw?.content) {
      if (!deletedIds.has(raw.id)) {
        remoteMap.set(raw.id, raw);
      }
    }
  }

  let changed = false;

  // 1. Add or update templates present in Firestore
  for (const [id, raw] of remoteMap.entries()) {
    const existing = cachedTemplates.find((t) => t.id === id);
    if (!existing) {
      const resolved = await resolveRemoteTemplate(raw);
      if (resolved) {
        await putToIndexedDB(resolved);
        saveToUniqueLocalStorageKey(resolved);
        cachedTemplates.unshift(resolved);
        changed = true;
      }
    } else {
      const nameChanged = existing.name !== raw.name;
      const markedCloud = existing.cloudSynced !== true;
      if (nameChanged || markedCloud) {
        const updated: TemplateItem = {
          ...existing,
          name: raw.name,
          cloudSynced: true,
        };
        await putToIndexedDB(updated);
        saveToUniqueLocalStorageKey(updated);
        cachedTemplates = cachedTemplates.map((t) => (t.id === id ? updated : t));
        changed = true;
      }
    }
  }

  // 2. If confirmed from server, handle templates only in local cache:
  //    - Push unsynced local-only templates up to cloud (for migration from older local-only sessions)
  //    - Remove templates that were previously cloud-synced but deleted on another PC
  if (fromServer) {
    const localOnlyUnsynced = cachedTemplates.filter(
      (t) => !remoteMap.has(t.id) && t.cloudSynced !== true && !deletedIds.has(t.id)
    );
    const remotelyDeleted = cachedTemplates.filter(
      (t) => !remoteMap.has(t.id) && t.cloudSynced === true
    );

    if (remotelyDeleted.length > 0) {
      for (const delItem of remotelyDeleted) {
        await deleteFromIndexedDB(delItem.id);
        deleteFromUniqueLocalStorageKey(delItem.id);
      }
      const delSet = new Set(remotelyDeleted.map((d) => d.id));
      cachedTemplates = cachedTemplates.filter((t) => !delSet.has(t.id));
      changed = true;
    }

    if (localOnlyUnsynced.length > 0 && !isSyncingToCloud && auth.currentUser) {
      isSyncingToCloud = true;
      try {
        for (const localTpl of localOnlyUnsynced) {
          try {
            await uploadTemplateToFirestore(localTpl);
            const syncedTpl: TemplateItem = { ...localTpl, cloudSynced: true };
            await putToIndexedDB(syncedTpl);
            saveToUniqueLocalStorageKey(syncedTpl);
            cachedTemplates = cachedTemplates.map((t) =>
              t.id === syncedTpl.id ? syncedTpl : t
            );
            changed = true;
          } catch {
            // Non-admin user cannot upload; leave local cache intact
          }
        }
      } finally {
        isSyncingToCloud = false;
      }
    }
  }

  if (changed) {
    cachedTemplates = sortTemplatesDesc(cachedTemplates);
    updateLocalStorageRegistry();
    notifySubscribers();
  }
}

async function applyServerTemplates(
  remoteTemplates: any[],
  pushLocalUnsynced: boolean = true,
  isEphemeral: boolean = false
): Promise<number> {
  const deletedIds = getDeletedTemplateIds();
  const remoteMap = new Map<string, any>();

  for (const raw of remoteTemplates) {
    if (raw?.id && raw?.name && raw?.content && !deletedIds.has(raw.id)) {
      remoteMap.set(raw.id, raw);
    }
  }

  let changed = false;
  let uploadedCount = 0;

  for (const [id, raw] of remoteMap.entries()) {
    const existing = cachedTemplates.find((t) => t.id === id);
    const normalized: TemplateItem = {
      id: raw.id,
      name: raw.name,
      content: raw.content,
      createdAt: raw.createdAt || new Date().toISOString(),
      sizeBytes:
        typeof raw.sizeBytes === "number"
          ? raw.sizeBytes
          : Math.round((raw.content.length * 3) / 4),
      cloudSynced: true,
    };

    if (!existing) {
      await putToIndexedDB(normalized);
      saveToUniqueLocalStorageKey(normalized);
      cachedTemplates.unshift(normalized);
      changed = true;
    } else if (
      existing.name !== normalized.name ||
      existing.content !== normalized.content ||
      existing.cloudSynced !== true
    ) {
      await putToIndexedDB(normalized);
      saveToUniqueLocalStorageKey(normalized);
      cachedTemplates = cachedTemplates.map((t) => (t.id === id ? normalized : t));
      changed = true;
    }
  }

  // Only prune locally cached templates when backed by persistent storage with authoritative non-empty data
  if (!isEphemeral && remoteMap.size > 0) {
    const remotelyDeleted = cachedTemplates.filter(
      (t) => !remoteMap.has(t.id) && t.cloudSynced === true
    );
    if (remotelyDeleted.length > 0) {
      for (const delItem of remotelyDeleted) {
        await deleteFromIndexedDB(delItem.id);
        deleteFromUniqueLocalStorageKey(delItem.id);
      }
      const delSet = new Set(remotelyDeleted.map((d) => d.id));
      cachedTemplates = cachedTemplates.filter((t) => !delSet.has(t.id));
      changed = true;
    }
  }

  if (pushLocalUnsynced && hasServerToken() && !isSyncingToCloud) {
    const localToUpload = cachedTemplates.filter(
      (t) =>
        !remoteMap.has(t.id) &&
        !deletedIds.has(t.id) &&
        (isEphemeral || remoteMap.size === 0 || t.cloudSynced !== true)
    );
    if (localToUpload.length > 0) {
      isSyncingToCloud = true;
      try {
        for (const localTpl of localToUpload) {
          try {
            await ServerAPI.saveTemplate({
              id: localTpl.id,
              name: localTpl.name,
              content: localTpl.content,
              createdAt: localTpl.createdAt,
              sizeBytes: localTpl.sizeBytes,
            });
            const syncedTpl: TemplateItem = { ...localTpl, cloudSynced: true };
            await putToIndexedDB(syncedTpl);
            saveToUniqueLocalStorageKey(syncedTpl);
            cachedTemplates = cachedTemplates.map((t) =>
              t.id === syncedTpl.id ? syncedTpl : t
            );
            changed = true;
            uploadedCount++;
          } catch {
            // Non-admin user cannot upload; leave local cache intact
          }
        }
      } finally {
        isSyncingToCloud = false;
      }
    }
  }

  if (changed) {
    cachedTemplates = sortTemplatesDesc(cachedTemplates);
    updateLocalStorageRegistry();
    notifySubscribers();
  }

  return uploadedCount;
}

async function syncFromServerTemplates(): Promise<{ total: number; uploaded: number }> {
  if (!hasServerToken()) {
    return { total: cachedTemplates.length, uploaded: 0 };
  }
  const items = await loadAllFromIndexedDB();
  if (cachedTemplates.length === 0 && items.length > 0) {
    cachedTemplates = items;
  }
  const res = await ServerAPI.listTemplates();
  const uploaded = await applyServerTemplates(
    res.templates || [],
    true,
    Boolean(res.ephemeral)
  );
  return { total: cachedTemplates.length, uploaded };
}

function attachFirestoreTemplateListener() {
  if (activeFirestoreUnsub) {
    try {
      activeFirestoreUnsub();
    } catch {}
    activeFirestoreUnsub = null;
  }

  if (!auth.currentUser) return;

  try {
    const q = query(collection(db, "templates"));
    activeFirestoreUnsub = onSnapshot(
      q,
      (snapshot) => {
        applyRemoteSnapshot(snapshot.docs, !snapshot.metadata.fromCache).catch((err) => {
          console.warn("[TemplateStorage] Sync snapshot error:", err);
        });
      },
      (err) => {
        console.warn("[TemplateStorage] Firestore listener warning:", err?.message || err);
      }
    );
  } catch (e) {
    console.warn("[TemplateStorage] Failed to attach Firestore listener:", e);
  }
}

function ensureAuthBoundListener() {
  if (authListenerInitialized) return;
  authListenerInitialized = true;

  onAuthStateChanged(auth, (usr) => {
    const nextUid = usr?.uid || null;
    if (nextUid !== lastBoundUid) {
      lastBoundUid = nextUid;
      if (nextUid) {
        attachFirestoreTemplateListener();
      } else if (activeFirestoreUnsub) {
        try {
          activeFirestoreUnsub();
        } catch {}
        activeFirestoreUnsub = null;
      }
    }
  });

  if (typeof window !== "undefined") {
    window.addEventListener("sppd_server_auth_changed", (e: any) => {
      if (e?.detail?.active && hasServerToken()) {
        syncFromServerTemplates().catch((err) => {
          console.warn("[TemplateStorage] Server sync warning:", err?.message || err);
        });
      }
    });
  }

  RealtimeSync.subscribe("templates", () => {
    if (hasServerToken()) {
      syncFromServerTemplates().catch((err) => {
        console.warn("[TemplateStorage] Realtime sync warning:", err?.message || err);
      });
    }
  });

  RealtimeSync.onReconnect(() => {
    if (hasServerToken()) {
      syncFromServerTemplates().catch(() => {});
    }
  });

  if (auth.currentUser) {
    lastBoundUid = auth.currentUser.uid;
    attachFirestoreTemplateListener();
  }

  if (hasServerToken()) {
    syncFromServerTemplates().catch((err) => {
      console.warn("[TemplateStorage] Initial server sync warning:", err?.message || err);
    });
  }
}

export const TemplateStorage = {
  init: async (): Promise<TemplateItem[]> => {
    const items = await loadAllFromIndexedDB();
    cachedTemplates = items;
    updateLocalStorageRegistry();
    ensureAuthBoundListener();
    return items;
  },

  getAll: (): TemplateItem[] => {
    return [...cachedTemplates];
  },

  getById: (id: string): TemplateItem | undefined => {
    return cachedTemplates.find((t) => t.id === id);
  },

  saveWithStatus: async (template: TemplateItem): Promise<SaveTemplateResult> => {
    const uniqueId = sanitizeTemplateId(template.id);
    unmarkTemplateDeleted(uniqueId);

    const item: TemplateItem = {
      ...template,
      id: uniqueId,
      createdAt: template.createdAt || new Date().toISOString(),
      sizeBytes:
        template.sizeBytes ||
        (template.content ? Math.round((template.content.length * 3) / 4) : 0),
      cloudSynced: false,
    };

    try {
      await putToIndexedDB(item);
    } catch (e) {
      console.warn("IndexedDB put failed, continuing to localStorage:", e);
    }

    const existingIndex = cachedTemplates.findIndex((t) => t.id === item.id);
    if (existingIndex >= 0) {
      cachedTemplates[existingIndex] = item;
    } else {
      cachedTemplates.unshift(item);
    }
    cachedTemplates = sortTemplatesDesc(cachedTemplates);

    saveToUniqueLocalStorageKey(item);
    notifySubscribers();

    let cloudSynced = false;
    let cloudError: string | undefined;

    if (hasServerToken()) {
      try {
        await ServerAPI.saveTemplate({
          id: item.id,
          name: item.name,
          content: item.content,
          createdAt: item.createdAt,
          sizeBytes: item.sizeBytes,
        });
        cloudSynced = true;
        const syncedItem: TemplateItem = { ...item, cloudSynced: true };
        await putToIndexedDB(syncedItem);
        saveToUniqueLocalStorageKey(syncedItem);
        cachedTemplates = cachedTemplates.map((t) => (t.id === uniqueId ? syncedItem : t));
        notifySubscribers();
        RealtimeSync.emitLocal("templates", "upsert", uniqueId);
      } catch (e: any) {
        cloudError = e?.message || "Gagal sinkron template ke Server";
        console.warn("[TemplateStorage] Server upload failed:", cloudError);
      }
    } else if (auth.currentUser) {
      try {
        await Promise.race([
          uploadTemplateToFirestore(item),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Waktu sinkronisasi cloud habis (timeout).")), 15000)
          ),
        ]);
        cloudSynced = true;
        const syncedItem: TemplateItem = { ...item, cloudSynced: true };
        await putToIndexedDB(syncedItem);
        saveToUniqueLocalStorageKey(syncedItem);
        cachedTemplates = cachedTemplates.map((t) => (t.id === uniqueId ? syncedItem : t));
        notifySubscribers();
      } catch (e: any) {
        cloudError = e?.message || "Gagal sinkron ke Cloud Firestore";
        console.warn("[TemplateStorage] Cloud upload failed:", cloudError);
      }
    } else {
      cloudError = "Sesi login server belum aktif.";
    }

    return { id: uniqueId, cloudSynced, cloudError };
  },

  save: async (template: TemplateItem): Promise<string> => {
    const res = await TemplateStorage.saveWithStatus(template);
    return res.id;
  },

  updateName: async (id: string, newName: string): Promise<void> => {
    const existing = cachedTemplates.find((t) => t.id === id);
    if (!existing) return;

    const updated: TemplateItem = { ...existing, name: newName.trim().slice(0, 200) };
    try {
      await putToIndexedDB(updated);
    } catch {}

    cachedTemplates = cachedTemplates.map((t) => (t.id === id ? updated : t));
    saveToUniqueLocalStorageKey(updated);
    notifySubscribers();

    if (hasServerToken()) {
      try {
        await ServerAPI.renameTemplate(sanitizeTemplateId(id), updated.name);
        RealtimeSync.emitLocal("templates", "rename", id);
      } catch (e) {
        console.warn("[TemplateStorage] Failed to rename template on server:", e);
      }
    } else if (auth.currentUser) {
      try {
        await setDoc(
          doc(db, `templates/${sanitizeTemplateId(id)}`),
          { name: updated.name },
          { merge: true }
        );
      } catch (e) {
        console.warn("[TemplateStorage] Failed to rename template in Firestore:", e);
      }
    }
  },

  delete: async (id: string): Promise<void> => {
    markTemplateDeleted(id);
    try {
      await deleteFromIndexedDB(id);
    } catch {}

    deleteFromUniqueLocalStorageKey(id);
    cachedTemplates = cachedTemplates.filter((t) => t.id !== id);
    updateLocalStorageRegistry();
    notifySubscribers();

    if (hasServerToken()) {
      try {
        await ServerAPI.deleteTemplate(sanitizeTemplateId(id));
        RealtimeSync.emitLocal("templates", "delete", id);
      } catch (e) {
        console.warn("[TemplateStorage] Failed to delete template on server:", e);
      }
    } else if (auth.currentUser) {
      try {
        await deleteTemplateFromFirestore(id);
      } catch (e) {
        console.warn("[TemplateStorage] Failed to delete template in Firestore:", e);
      }
    }
  },

  syncWithCloud: async (): Promise<{ total: number; uploaded: number }> => {
    if (hasServerToken()) {
      return syncFromServerTemplates();
    }

    if (!auth.currentUser) {
      throw new Error("Silakan login terlebih dahulu untuk menyinkronkan template dengan Server / Cloud.");
    }

    const items = await loadAllFromIndexedDB();
    if (cachedTemplates.length === 0 && items.length > 0) {
      cachedTemplates = items;
    }

    const snap = await getDocs(collection(db, "templates"));
    const beforeRemoteIds = new Set(snap.docs.map((d) => d.id));
    await applyRemoteSnapshot(snap.docs, true);

    // Count newly uploaded local templates
    let uploaded = 0;
    for (const tpl of cachedTemplates) {
      if (!beforeRemoteIds.has(tpl.id) && tpl.cloudSynced) {
        uploaded++;
      }
    }

    return { total: cachedTemplates.length, uploaded };
  },

  clearLocalCache: async (): Promise<void> => {
    cachedTemplates = [];
    await clearIndexedDB();
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (
            k &&
            (k.startsWith(LOCAL_STORAGE_PREFIX) ||
              k.startsWith("sppd_tpl_") ||
              k === LOCAL_STORAGE_REGISTRY ||
              k === DELETED_TPL_IDS_KEY ||
              k === "sppd_templates" ||
              k === "sppd_active_template_id")
          ) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      } catch {}
    }
    notifySubscribers();
  },

  subscribe: (callback: (templates: TemplateItem[]) => void) => {
    subscribers.add(callback);
    ensureAuthBoundListener();

    if (cachedTemplates.length > 0) {
      callback([...cachedTemplates]);
    } else {
      loadAllFromIndexedDB().then((items) => {
        if (cachedTemplates.length === 0) {
          cachedTemplates = items;
          updateLocalStorageRegistry();
        }
        callback([...cachedTemplates]);
      });
    }

    return () => {
      subscribers.delete(callback);
    };
  },
};
