import { Employee, HistoryItem } from "@/types";

const DB_KEY = "sppd_employees";
const HISTORY_KEY = "sppd_history";

export const EmployeeDB = {
  get: (): Employee[] => {
    const data = localStorage.getItem(DB_KEY);
    return data ? JSON.parse(data) : [];
  },
  save: (employees: Employee[]) => {
    localStorage.setItem(DB_KEY, JSON.stringify(employees));
  },
  add: (emp: Employee) => {
    const all = EmployeeDB.get();
    all.push(emp);
    EmployeeDB.save(all);
  },
  update: (id: string, newEmpData: Partial<Employee>) => {
    const all = EmployeeDB.get();
    const idx = all.findIndex((e) => e.id === id);
    if (idx > -1) {
      all[idx] = { ...all[idx], ...newEmpData };
      EmployeeDB.save(all);
    }
  },
  delete: (id: string) => {
    const all = EmployeeDB.get();
    const filtered = all.filter((e) => e.id !== id);
    EmployeeDB.save(filtered);
  }
};

export const HistoryDB = {
  get: (): HistoryItem[] => {
    const data = localStorage.getItem(HISTORY_KEY);
    return data ? JSON.parse(data) : [];
  },
  save: (history: HistoryItem[]) => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  },
  add: (item: HistoryItem) => {
    const all = HistoryDB.get();
    all.unshift(item);
    HistoryDB.save(all);
  },
  delete: (id: string) => {
    const all = HistoryDB.get();
    const filtered = all.filter((e) => e.id !== id);
    HistoryDB.save(filtered);
  }
};

const TEMPLATE_KEY = "sppd_word_template";

export const TemplateDB = {
  get: (): { name: string; content: string } | null => {
    const data = localStorage.getItem(TEMPLATE_KEY);
    return data ? JSON.parse(data) : null;
  },
  save: (name: string, content: string) => {
    localStorage.setItem(TEMPLATE_KEY, JSON.stringify({ name, content }));
  },
  clear: () => {
    localStorage.removeItem(TEMPLATE_KEY);
  }
};
