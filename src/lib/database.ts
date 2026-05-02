import { collection, doc, setDoc, deleteDoc, getDocs, onSnapshot, query } from 'firebase/firestore';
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

// Helpers
export const EmployeeDB = {
  subscribe: (callback: (data: Employee[]) => void) => {
    const userId = getUserId();
    const q = query(collection(db, `users/${userId}/employees`));
    return onSnapshot(q, (snapshot) => {
      const employees: Employee[] = [];
      snapshot.forEach(doc => employees.push({ ...doc.data() } as Employee));
      callback(employees);
    }, (error) => {
        handleFirestoreError(error, OperationType.GET, `users/${userId}/employees`);
    });
  },
  add: async (emp: Employee) => {
    const userId = getUserId();
    try {
      await setDoc(doc(db, `users/${userId}/employees/${emp.id}`), { ...emp, userId });
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `users/${userId}/employees/${emp.id}`);
    }
  },
  update: async (id: string, newEmpData: Partial<Employee>) => {
    const userId = getUserId();
    try {
      await setDoc(doc(db, `users/${userId}/employees/${id}`), newEmpData, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `users/${userId}/employees/${id}`);
    }
  },
  delete: async (id: string) => {
    const userId = getUserId();
    try {
      await deleteDoc(doc(db, `users/${userId}/employees/${id}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `users/${userId}/employees/${id}`);
    }
  }
};

export const HistoryDB = {
  subscribe: (callback: (data: HistoryItem[]) => void) => {
    const userId = getUserId();
    const q = query(collection(db, `users/${userId}/history`));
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
      handleFirestoreError(error, OperationType.GET, `users/${userId}/history`);
    });
  },
  add: async (item: HistoryItem) => {
    const userId = getUserId();
    try {
      await setDoc(doc(db, `users/${userId}/history/${item.id}`), {
        id: item.id,
        date: item.createdAt,
        data: {
          title: item.title,
          suratData: item.suratData,
          selectedEmployees: item.selectedEmployees,
          biayaMap: item.biayaMap
        },
        type: "history",
        userId
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `users/${userId}/history/${item.id}`);
    }
  },
  update: async (id: string, updatedItem: HistoryItem) => {
    const userId = getUserId();
    try {
      await setDoc(doc(db, `users/${userId}/history/${id}`), {
        id: updatedItem.id,
        date: updatedItem.createdAt,
        data: {
          title: updatedItem.title,
          suratData: updatedItem.suratData,
          selectedEmployees: updatedItem.selectedEmployees,
          biayaMap: updatedItem.biayaMap
        },
        type: "history",
        userId
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `users/${userId}/history/${id}`);
    }
  },
  delete: async (id: string) => {
    const userId = getUserId();
    try {
      await deleteDoc(doc(db, `users/${userId}/history/${id}`));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `users/${userId}/history/${id}`);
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
    const userId = getUserId();
    const q = query(collection(db, `users/${userId}/templates`));
    return onSnapshot(q, (snapshot) => {
      const templates: TemplateItem[] = [];
      snapshot.forEach(doc => templates.push({ ...doc.data() } as TemplateItem));
      callback(templates);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `users/${userId}/templates`);
    });
  },
  add: async (template: TemplateItem) => {
    const userId = getUserId();
    try {
      await setDoc(doc(db, `users/${userId}/templates/${template.id}`), { ...template, userId });
    } catch(e) {
      handleFirestoreError(e, OperationType.CREATE, `users/${userId}/templates/${template.id}`);
    }
  },
  update: async (id: string, name: string) => {
    const userId = getUserId();
    try {
      await setDoc(doc(db, `users/${userId}/templates/${id}`), { name }, { merge: true });
    } catch(e) {
      handleFirestoreError(e, OperationType.UPDATE, `users/${userId}/templates/${id}`);
    }
  },
  delete: async (id: string) => {
    const userId = getUserId();
    try {
      await deleteDoc(doc(db, `users/${userId}/templates/${id}`));
    } catch(e) {
      handleFirestoreError(e, OperationType.DELETE, `users/${userId}/templates/${id}`);
    }
  }
};
