import { collection, doc, setDoc, deleteDoc, getDocs, onSnapshot, query, getDoc } from 'firebase/firestore';
import { db, auth } from './firebase';
import { Employee, HistoryItem } from '@/types';

function getUserId() {
  const user = auth.currentUser;
  if (!user) throw new Error("User not authenticated");
  return user.uid;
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
          biayaMap: docData.data?.biayaMap || {}
        } as HistoryItem);
      });
      // Sort by date DESC
      history.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      callback(history);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `history`);
    });
  },
  add: async (item: HistoryItem) => {
    try {
      await setDoc(doc(db, `history/${item.id}`), {
        id: item.id,
        date: item.createdAt,
        data: {
          title: item.title,
          suratData: item.suratData,
          selectedEmployees: item.selectedEmployees,
          biayaMap: item.biayaMap
        },
        type: "history"
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `history/${item.id}`);
    }
  },
  update: async (id: string, updatedItem: HistoryItem) => {
    try {
      await setDoc(doc(db, `history/${id}`), {
        id: updatedItem.id,
        date: updatedItem.createdAt,
        data: {
          title: updatedItem.title,
          suratData: updatedItem.suratData,
          selectedEmployees: updatedItem.selectedEmployees,
          biayaMap: updatedItem.biayaMap
        },
        type: "history"
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `history/${id}`);
    }
  },
  delete: async (id: string) => {
    try {
      await deleteDoc(doc(db, `history/${id}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `history/${id}`);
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
