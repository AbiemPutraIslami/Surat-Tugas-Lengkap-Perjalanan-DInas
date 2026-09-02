import { collection, doc, setDoc, deleteDoc, getDocs, onSnapshot, query, getDoc } from 'firebase/firestore';
import { db, auth } from './firebase';
import { Employee, HistoryItem, ActivityLog, UserStamp } from '@/types';

function getUserId() {
  const user = auth.currentUser;
  if (!user) throw new Error("User not authenticated");
  return user.uid;
}

function getCurrentUserStamp(): UserStamp {
  const user = auth.currentUser;
  const email = user?.email || (user?.isAnonymous ? "Tamu (Anonim)" : "user@sppd.local");
  const name = user?.displayName || email.split("@")[0];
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

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider: any) => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const RoleDB = {
  getRole: async () => {
    const userId = getUserId();
    
    try {
      const docRef = doc(db, `userRoles/${userId}`);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return docSnap.data().role as "admin" | "user";
      }
      return "user";
    } catch (e) {
      handleFirestoreError(e, OperationType.GET, `userRoles/${userId}`);
      return "user"; // Fallback
    }
  },
  ensureRoleExists: async (email: string) => {
    const userId = getUserId();
    try {
      const docRef = doc(db, `userRoles/${userId}`);
      const docSnap = await getDoc(docRef);
      if (!docSnap.exists()) {
        const initialRole = (email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local') ? 'admin' : 'user';
        await setDoc(docRef, { id: userId, email, role: initialRole });
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `userRoles/${userId}`);
    }
  },
  subscribeAll: (callback: (data: any[]) => void) => {
    const q = query(collection(db, `userRoles`));
    return onSnapshot(q, (snapshot) => {
      const roles: any[] = [];
      snapshot.forEach(doc => {
        roles.push({ ...doc.data() });
      });
      callback(roles);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `userRoles`);
    });
  },
  updateRole: async (userId: string, email: string, role: string) => {
    try {
      await setDoc(doc(db, `userRoles/${userId}`), { id: userId, email, role }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `userRoles/${userId}`);
    }
  },
  deleteRole: async (userId: string) => {
    try {
      await deleteDoc(doc(db, `userRoles/${userId}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `userRoles/${userId}`);
    }
  }
};

// Helpers
export const EmployeeDB = {
  subscribe: (callback: (data: Employee[]) => void) => {
    const q = query(collection(db, `employees`));
    return onSnapshot(q, (snapshot) => {
      const employees: Employee[] = [];
      snapshot.forEach(doc => employees.push({ ...doc.data() } as Employee));
      callback(employees);
    }, (error) => {
        handleFirestoreError(error, OperationType.LIST, `employees`);
    });
  },
  add: async (emp: Employee) => {
    try {
      await setDoc(doc(db, `employees/${emp.id}`), { ...emp });
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `employees/${emp.id}`);
    }
  },
  update: async (id: string, newEmpData: Partial<Employee>) => {
    try {
      await setDoc(doc(db, `employees/${id}`), newEmpData, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `employees/${id}`);
    }
  },
  delete: async (id: string) => {
    try {
      await deleteDoc(doc(db, `employees/${id}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `employees/${id}`);
    }
  }
};

export const HistoryDB = {
  subscribe: (callback: (data: HistoryItem[]) => void) => {
    const q = query(collection(db, `history`));
    return onSnapshot(q, (snapshot) => {
      const history: HistoryItem[] = [];
      snapshot.forEach(doc => {
        const docData = doc.data();
        history.push({
          id: docData.id,
          createdAt: docData.date,
          title: docData.data?.title || "Draf Tanpa Judul",
          suratData: docData.data?.suratData || {},
          selectedEmployees: docData.data?.selectedEmployees || [],
          biayaMap: docData.data?.biayaMap || {},
          createdBy: docData.data?.createdBy || null,
          updatedBy: docData.data?.updatedBy || null,
          activityLogs: docData.data?.activityLogs || []
        } as HistoryItem);
      });
      // Sort by date DESC
      history.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(history);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `history`);
    });
  },
  add: async (item: HistoryItem, userEmail?: string, userName?: string) => {
    try {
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
          totalBiaya: Object.values(item.biayaMap || {}).flat().reduce((s, i) => s + (i.jumlah || 0), 0),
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

      await setDoc(doc(db, `history/${item.id}`), {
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
      });

      // Also persist to global activity_logs collection for fast audit queries
      try {
        await setDoc(doc(db, `activity_logs/${initialLog.id}`), initialLog);
      } catch (err) {
        console.warn("Global activity log doc sync:", err);
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `history/${item.id}`);
    }
  },
  update: async (id: string, updatedItem: HistoryItem, userEmail?: string, userName?: string, changeDescription?: string) => {
    try {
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
          totalBiaya: Object.values(updatedItem.biayaMap || {}).flat().reduce((s, i) => s + (i.jumlah || 0), 0),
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

      await setDoc(doc(db, `history/${id}`), {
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
      }, { merge: true });

      try {
        await setDoc(doc(db, `activity_logs/${updateLog.id}`), updateLog);
      } catch (err) {
        console.warn("Global activity log doc sync:", err);
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `history/${id}`);
    }
  },
  delete: async (id: string, userEmail?: string, title?: string) => {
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

      try {
        await setDoc(doc(db, `activity_logs/${deleteLog.id}`), deleteLog);
      } catch (err) {
        console.warn("Global activity log delete sync:", err);
      }

      await deleteDoc(doc(db, `history/${id}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `history/${id}`);
    }
  }
};

export const ActivityLogDB = {
  subscribe: (callback: (logs: ActivityLog[]) => void) => {
    const q = query(collection(db, `activity_logs`));
    return onSnapshot(q, (snapshot) => {
      const logs: ActivityLog[] = [];
      snapshot.forEach(doc => {
        logs.push(doc.data() as ActivityLog);
      });
      logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      callback(logs);
    }, (error) => {
      console.warn("ActivityLogDB subscription warning:", error);
    });
  },
  add: async (log: ActivityLog) => {
    try {
      await setDoc(doc(db, `activity_logs/${log.id}`), log);
    } catch (e) {
      console.warn("ActivityLogDB add error:", e);
    }
  }
};

export interface SuratConfigItem {
  id: string;
  name: string;
  suratData: Record<string, any>;
}

export const ConfigDB = {
  subscribe: (callback: (data: SuratConfigItem[]) => void) => {
    const q = query(collection(db, `configs`));
    return onSnapshot(q, (snapshot) => {
      const configs: SuratConfigItem[] = [];
      snapshot.forEach(doc => configs.push({ ...doc.data() } as SuratConfigItem));
      callback(configs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `configs`);
    });
  },
  add: async (config: SuratConfigItem) => {
    try {
      await setDoc(doc(db, `configs/${config.id}`), { ...config });
    } catch(e) {
      handleFirestoreError(e, OperationType.CREATE, `configs/${config.id}`);
    }
  },
  delete: async (id: string) => {
    try {
      await deleteDoc(doc(db, `configs/${id}`));
    } catch(e) {
      handleFirestoreError(e, OperationType.DELETE, `configs/${id}`);
    }
  }
};

export interface TemplateItem {

  id: string;
  name: string;
  content: string;
}

export const TemplateDB = {
  subscribe: (callback: (data: TemplateItem[]) => void) => {
    const q = query(collection(db, `templates`));
    return onSnapshot(q, (snapshot) => {
      const templates: TemplateItem[] = [];
      snapshot.forEach(doc => templates.push({ ...doc.data() } as TemplateItem));
      callback(templates);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `templates`);
    });
  },
  add: async (template: TemplateItem) => {
    try {
      await setDoc(doc(db, `templates/${template.id}`), { ...template });
    } catch(e) {
      handleFirestoreError(e, OperationType.CREATE, `templates/${template.id}`);
    }
  },
  update: async (id: string, name: string) => {
    try {
      await setDoc(doc(db, `templates/${id}`), { name }, { merge: true });
    } catch(e) {
      handleFirestoreError(e, OperationType.UPDATE, `templates/${id}`);
    }
  },
  delete: async (id: string) => {
    try {
      await deleteDoc(doc(db, `templates/${id}`));
    } catch(e) {
      handleFirestoreError(e, OperationType.DELETE, `templates/${id}`);
    }
  }
};
