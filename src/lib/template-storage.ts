// Template Storage System with Unique-Key architecture for localStorage and Database
import { db } from "./firebase";
import { collection, doc, setDoc, deleteDoc, onSnapshot, query } from "firebase/firestore";

export interface TemplateItem {
  id: string;
  name: string;
  content: string; // base64 string
  createdAt?: string;
  sizeBytes?: number;
}

export interface TemplateRegistryEntry {
  id: string;
  name: string;
  storageKey: string;
  createdAt: string;
  sizeBytes?: number;
}

// Storage Constants
const DB_NAME = "sppd_templates_db";
const DB_VERSION = 1;
const STORE_NAME = "templates";
const LOCAL_STORAGE_PREFIX = "sppd_tpl_doc_";
const LOCAL_STORAGE_REGISTRY = "sppd_tpl_registry";

// Open Native IndexedDB with timeout protection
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
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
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

// Memory cache of templates
let cachedTemplates: TemplateItem[] = [];
const subscribers = new Set<(templates: TemplateItem[]) => void>();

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

// Helper: Save individual template under its dedicated unique key in localStorage
function saveToUniqueLocalStorageKey(item: TemplateItem) {
  if (typeof window === "undefined" || !window.localStorage) return;
  const uniqueKey = `${LOCAL_STORAGE_PREFIX}${item.id}`;
  try {
    // Save template under its isolated unique key
    localStorage.setItem(uniqueKey, JSON.stringify(item));

    // Update the central registry index of unique keys
    updateLocalStorageRegistry();
  } catch (err) {
    console.warn(`[TemplateStorage] localStorage quota reached for key ${uniqueKey}. IndexedDB will serve as primary persistence.`, err);
    // Still update registry so metadata exists
    updateLocalStorageRegistry();
  }
}

// Helper: Update registry index in localStorage
function updateLocalStorageRegistry() {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const registry: TemplateRegistryEntry[] = cachedTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      storageKey: `${LOCAL_STORAGE_PREFIX}${t.id}`,
      createdAt: t.createdAt || new Date().toISOString(),
      sizeBytes: t.sizeBytes || (t.content ? Math.round((t.content.length * 3) / 4) : 0)
    }));
    localStorage.setItem(LOCAL_STORAGE_REGISTRY, JSON.stringify(registry));
  } catch (e) {
    console.warn("[TemplateStorage] Failed to update localStorage registry:", e);
  }
}

// Helper: Delete from unique key in localStorage
function deleteFromUniqueLocalStorageKey(id: string) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const uniqueKey = `${LOCAL_STORAGE_PREFIX}${id}`;
    localStorage.removeItem(uniqueKey);
    // Also cleanup any legacy variant key
    localStorage.removeItem(`sppd_tpl_${id}`);
    updateLocalStorageRegistry();
  } catch (e) {}
}

// Helper: Load all templates from unique keys in localStorage
function loadAllFromUniqueLocalStorageKeys(): TemplateItem[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  const results: TemplateItem[] = [];
  const seenIds = new Set<string>();

  // 1. Try reading registry first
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
              if (parsed && parsed.id && parsed.content) {
                results.push(parsed);
                seenIds.add(parsed.id);
              }
            } catch (e) {}
          }
        }
      }
    }
  } catch (e) {}

  // 2. Scan localStorage for any unindexed unique template keys (e.g. sppd_tpl_doc_* or sppd_tpl_*)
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
              if (parsed && parsed.id && parsed.content) {
                results.push(parsed);
                seenIds.add(parsed.id);
              }
            } catch (e) {}
          }
        }
      }
    }
  } catch (e) {}

  // 3. Migrate legacy monolithic array if exists
  try {
    const legacyRaw = localStorage.getItem("sppd_templates");
    if (legacyRaw) {
      const parsedLegacy = JSON.parse(legacyRaw);
      if (Array.isArray(parsedLegacy) && parsedLegacy.length > 0) {
        for (const legacyItem of parsedLegacy) {
          if (legacyItem && legacyItem.id && !seenIds.has(legacyItem.id)) {
            // Save into its own unique key
            const uniqueKey = `${LOCAL_STORAGE_PREFIX}${legacyItem.id}`;
            localStorage.setItem(uniqueKey, JSON.stringify(legacyItem));
            results.push(legacyItem);
            seenIds.add(legacyItem.id);
          }
        }
      }
    }
  } catch (e) {}

  return results;
}

// Load all templates from IndexedDB (with fallback to unique-key localStorage)
async function loadAllFromIndexedDB(): Promise<TemplateItem[]> {
  try {
    const idb = await openIndexedDB();
    const tx = idb.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();

    return new Promise((resolve) => {
      request.onsuccess = async () => {
        let items = (request.result as TemplateItem[]) || [];

        // If IndexedDB is empty, check unique keys in localStorage
        if (items.length === 0) {
          const localItems = loadAllFromUniqueLocalStorageKeys();
          if (localItems.length > 0) {
            for (const tpl of localItems) {
              await putToIndexedDB(tpl);
            }
            items = localItems;
          }
        } else {
          // Sync any missing items from unique keys in localStorage
          const localItems = loadAllFromUniqueLocalStorageKeys();
          for (const loc of localItems) {
            if (!items.some((it) => it.id === loc.id)) {
              await putToIndexedDB(loc);
              items.push(loc);
            }
          }
        }

        // Sort by createdAt desc
        items.sort((a, b) => {
          const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return timeB - timeA;
        });

        resolve(items);
      };
      request.onerror = () => {
        resolve(loadAllFromUniqueLocalStorageKeys());
      };
    });
  } catch (err) {
    console.warn("IndexedDB load failed, using unique-key localStorage:", err);
    return loadAllFromUniqueLocalStorageKeys();
  }
}

function putToIndexedDB(item: TemplateItem): Promise<void> {
  return new Promise(async (resolve) => {
    const timer = setTimeout(() => {
      resolve(); // Do not block if IndexedDB hangs
    }, 2000);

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
        resolve(); // Continue even on error
      };
    } catch (e) {
      clearTimeout(timer);
      resolve();
    }
  });
}

function deleteFromIndexedDB(id: string): Promise<void> {
  return new Promise(async (resolve) => {
    const timer = setTimeout(() => {
      resolve();
    }, 2000);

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
    } catch (e) {
      clearTimeout(timer);
      resolve();
    }
  });
}

// Primary Template Storage Engine
export const TemplateStorage = {
  // Initialize and get initial list
  init: async (): Promise<TemplateItem[]> => {
    const items = await loadAllFromIndexedDB();
    cachedTemplates = items;
    updateLocalStorageRegistry();
    return items;
  },

  getAll: (): TemplateItem[] => {
    return [...cachedTemplates];
  },

  getById: (id: string): TemplateItem | undefined => {
    return cachedTemplates.find((t) => t.id === id);
  },

  // Save new template or update existing with guaranteed unique key isolation
  save: async (template: TemplateItem): Promise<string> => {
    // Generate guaranteed unique key if not set
    const uniqueId = template.id || `tpl_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const item: TemplateItem = {
      ...template,
      id: uniqueId,
      createdAt: template.createdAt || new Date().toISOString(),
      sizeBytes: template.sizeBytes || (template.content ? Math.round((template.content.length * 3) / 4) : 0)
    };

    // 1. Save to native IndexedDB under its unique key `id`
    try {
      await putToIndexedDB(item);
    } catch (e) {
      console.warn("IndexedDB put failed, continuing to localStorage:", e);
    }

    // 2. Update memory cache: append or update by unique ID
    const existingIndex = cachedTemplates.findIndex((t) => t.id === item.id);
    if (existingIndex >= 0) {
      cachedTemplates[existingIndex] = item;
    } else {
      // Prepend to top
      cachedTemplates.unshift(item);
    }

    // 3. Save to localStorage under its own dedicated unique key: sppd_tpl_doc_${id}
    saveToUniqueLocalStorageKey(item);

    // 4. Notify all UI subscribers immediately (UI updates in real-time)
    notifySubscribers();

    // 5. Background sync to Firestore (NON-BLOCKING: must never delay or hang local save)
    if (item.content && item.content.length < 850000) {
      try {
        setDoc(doc(db, `templates/${item.id}`), {
          id: item.id,
          name: item.name,
          content: item.content
        }, { merge: true }).catch((e) => {
          console.warn("Firestore background template sync skipped:", e);
        });
      } catch (e) {
        console.warn("Firestore sync init skipped:", e);
      }
    }

    return uniqueId;
  },

  // Update name of an existing template
  updateName: async (id: string, newName: string): Promise<void> => {
    const existing = cachedTemplates.find((t) => t.id === id);
    if (!existing) return;

    const updated = { ...existing, name: newName };
    try {
      await putToIndexedDB(updated);
    } catch (e) {}

    const index = cachedTemplates.findIndex((t) => t.id === id);
    if (index >= 0) {
      cachedTemplates[index] = updated;
    }

    saveToUniqueLocalStorageKey(updated);
    notifySubscribers();

    try {
      setDoc(doc(db, `templates/${id}`), { name: newName }, { merge: true }).catch(() => {});
    } catch (e) {}
  },

  // Delete template by unique key
  delete: async (id: string): Promise<void> => {
    // 1. Remove from IndexedDB
    try {
      await deleteFromIndexedDB(id);
    } catch (e) {}

    // 2. Remove from unique localStorage key
    deleteFromUniqueLocalStorageKey(id);

    // 3. Remove from memory cache
    cachedTemplates = cachedTemplates.filter((t) => t.id !== id);
    updateLocalStorageRegistry();
    notifySubscribers();

    // 4. Remove from Firestore in background (non-blocking)
    try {
      deleteDoc(doc(db, `templates/${id}`)).catch(() => {});
    } catch (e) {}
  },

  // Subscribe to changes
  subscribe: (callback: (templates: TemplateItem[]) => void) => {
    subscribers.add(callback);

    // Trigger immediately with current memory cache or initial IndexedDB read
    if (cachedTemplates.length > 0) {
      callback([...cachedTemplates]);
    } else {
      loadAllFromIndexedDB().then((items) => {
        cachedTemplates = items;
        updateLocalStorageRegistry();
        callback([...cachedTemplates]);
      });
    }

    // Background Firestore listener to pick up templates uploaded from other sessions
    let unsubFirestore = () => {};
    try {
      const q = query(collection(db, "templates"));
      unsubFirestore = onSnapshot(q, async (snapshot) => {
        if (!snapshot.empty) {
          let hasNew = false;
          for (const docChange of snapshot.docs) {
            const raw = docChange.data() as TemplateItem;
            if (raw.id && raw.name && raw.content) {
              const data: TemplateItem = {
                ...raw,
                createdAt: raw.createdAt || new Date().toISOString(),
                sizeBytes: raw.sizeBytes || Math.round((raw.content.length * 3) / 4)
              };
              const exists = cachedTemplates.some((t) => t.id === data.id);
              if (!exists) {
                await putToIndexedDB(data);
                saveToUniqueLocalStorageKey(data);
                cachedTemplates.unshift(data);
                hasNew = true;
              }
            }
          }
          if (hasNew) {
            updateLocalStorageRegistry();
            notifySubscribers();
          }
        }
      }, (err) => {
        // Silent catch for firestore offline/rules
      });
    } catch (e) {}

    return () => {
      subscribers.delete(callback);
      try {
        unsubFirestore();
      } catch (e) {}
    };
  }
};

