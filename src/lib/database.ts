import { Employee } from "@/types";

const DB_KEY = "sppd_employees";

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
