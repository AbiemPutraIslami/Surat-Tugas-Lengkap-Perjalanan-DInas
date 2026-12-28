import { auth } from "./firebase";

// Client API helper for Server Auth & Cross-Device Persistence.
// Session Bearer token is held strictly in JS memory (never localStorage or sessionStorage).

export type ServerUserRole = "admin" | "user" | "viewer";

export interface ServerUserInfo {
  uid: string;
  username: string;
  email: string;
  displayName: string;
  role: ServerUserRole;
}

export interface DbStatusInfo {
  engine: "turso" | "upstash" | "firestore-admin" | "sqlite" | "json";
  label: string;
  persistent: boolean;
  ephemeral: boolean;
  totalHistory?: number;
  tursoConfigured?: boolean;
  tursoHost?: string;
  tursoError?: string;
}

export interface ServerAuthStatusResponse {
  needsAdminSetup: boolean;
  hasEnvAdmin: boolean;
  ephemeralStorage?: boolean;
  dbInfo?: DbStatusInfo;
  googleClientId?: string;
}

export interface ServerAuthResponse {
  token: string;
  status: "authorized" | "pending";
  user: ServerUserInfo;
}

export interface ManagedServerUser {
  id: string;
  username: string;
  email: string;
  role: ServerUserRole;
  createdAt: string;
  updatedAt?: string;
}

export class ApiHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
  }
}

let memoryBearerToken: string | null = null;
let memoryServerUser: ServerUserInfo | null = null;
let memoryServerSessionActive = false;

export const CLIENT_ORIGIN_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

export function setServerUser(user: ServerUserInfo | null) {
  memoryServerUser = user;
}

export function getServerUser(): ServerUserInfo | null {
  return memoryServerUser;
}

export function setServerSessionActive(active: boolean) {
  memoryServerSessionActive = active;
  if (!active) {
    memoryServerUser = null;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("sppd_server_auth_changed", { detail: { active: hasServerToken() } })
    );
  }
}

export function setServerToken(token: string | null) {
  memoryBearerToken = token;
  memoryServerSessionActive = Boolean(token);
  if (!token) {
    memoryServerUser = null;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("sppd_server_auth_changed", { detail: { active: Boolean(token) } })
    );
  }
}

export function getServerToken(): string | null {
  return memoryBearerToken;
}

export function hasServerToken(): boolean {
  return Boolean(memoryBearerToken || memoryServerSessionActive);
}

export function clearServerToken() {
  memoryBearerToken = null;
  memoryServerSessionActive = false;
  memoryServerUser = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("sppd_server_auth_changed", { detail: { active: false } })
    );
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  withAuth: boolean = true
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Client-Id": CLIENT_ORIGIN_ID,
    ...(options.headers as Record<string, string> | undefined),
  };

  if (withAuth) {
    if (memoryBearerToken) {
      headers["Authorization"] = `Bearer ${memoryBearerToken}`;
    } else if (!memoryServerSessionActive && auth.currentUser) {
      try {
        const fbToken = await auth.currentUser.getIdToken();
        if (fbToken) {
          headers["Authorization"] = `Bearer ${fbToken}`;
        }
      } catch {
        // Ignore if Firebase ID token retrieval fails
      }
    }
  }

  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiHttpError(data?.error || `Permintaan gagal (${res.status})`, res.status);
  }
  return data as T;
}

export const ServerAPI = {
  getAuthStatus: () =>
    apiRequest<ServerAuthStatusResponse>("/api/auth/status", { method: "GET" }, false),

  setupAdmin: (username: string, password: string) =>
    apiRequest<ServerAuthResponse>(
      "/api/auth/setup-admin",
      {
        method: "POST",
        body: JSON.stringify({ username, password }),
      },
      false
    ),

  login: (username: string, password: string) =>
    apiRequest<ServerAuthResponse>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ username, password }),
      },
      false
    ),

  register: (username: string, password: string) =>
    apiRequest<ServerAuthResponse>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify({ username, password }),
      },
      false
    ),

  loginWithGoogleToken: (payload: { idToken?: string; accessToken?: string }) =>
    apiRequest<ServerAuthResponse>(
      "/api/auth/google",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      false
    ),

  logout: () =>
    apiRequest<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  getMe: () =>
    apiRequest<{ status: "authorized" | "pending"; user: ServerUserInfo; dbInfo?: DbStatusInfo }>(
      "/api/auth/me",
      { method: "GET" }
    ),

  // Admin user management
  listUsers: () =>
    apiRequest<{ users: ManagedServerUser[] }>("/api/auth/users", { method: "GET" }),

  createUser: (username: string, password: string, role: "user" | "admin") =>
    apiRequest<{ user: ManagedServerUser }>("/api/auth/users", {
      method: "POST",
      body: JSON.stringify({ username, password, role }),
    }),

  updateUser: (id: string, payload: { role?: ServerUserRole; password?: string }) =>
    apiRequest<{ user: ManagedServerUser }>(`/api/auth/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteUser: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/auth/users/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Templates
  listTemplates: () =>
    apiRequest<{ templates: any[]; ephemeral?: boolean }>("/api/templates", { method: "GET" }),

  saveTemplate: (tpl: {
    id: string;
    name: string;
    content: string;
    createdAt?: string;
    sizeBytes?: number;
  }) =>
    apiRequest<{ template: any }>("/api/templates", {
      method: "POST",
      body: JSON.stringify(tpl),
    }),

  renameTemplate: (id: string, name: string) =>
    apiRequest<{ template: any }>(`/api/templates/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),

  deleteTemplate: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/templates/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Employees
  listEmployees: () =>
    apiRequest<{ employees: any[]; ephemeral?: boolean }>("/api/employees", { method: "GET" }),

  saveEmployee: (emp: any) =>
    apiRequest<{ employee: any }>("/api/employees", {
      method: "POST",
      body: JSON.stringify(emp),
    }),

  bulkSaveEmployees: (employees: any[]) =>
    apiRequest<{ count: number }>("/api/employees/bulk", {
      method: "POST",
      body: JSON.stringify({ employees }),
    }),

  deleteEmployee: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/employees/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // History & Archive Database
  listHistory: (scope?: "all" | "mine") =>
    apiRequest<{ history: any[]; deletedIds?: string[]; ephemeral?: boolean; dbInfo?: DbStatusInfo }>(
      scope ? `/api/history?scope=${encodeURIComponent(scope)}` : "/api/history",
      { method: "GET" }
    ),

  saveHistory: (item: any) =>
    apiRequest<{ item: any; dbInfo?: DbStatusInfo }>("/api/history", {
      method: "POST",
      body: JSON.stringify(item),
    }),

  syncHistoryBatch: (items: any[]) =>
    apiRequest<{
      syncedCount: number;
      history: any[];
      deletedIds?: string[];
      ephemeral?: boolean;
      dbInfo?: DbStatusInfo;
    }>("/api/history/sync", {
      method: "POST",
      body: JSON.stringify({ items }),
    }),

  deleteHistory: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/history/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Activity Logs
  listActivityLogs: () =>
    apiRequest<{ logs: any[] }>("/api/activity-logs", { method: "GET" }),

  // User Drafts
  getDraft: () =>
    apiRequest<{ draft: any | null; updatedAt: string | null }>("/api/draft", { method: "GET" }),

  saveDraft: (draft: any) =>
    apiRequest<{ ok: boolean; updatedAt: string }>("/api/draft", {
      method: "PUT",
      body: JSON.stringify({ draft }),
    }),

  clearDraft: () =>
    apiRequest<{ deleted: boolean }>("/api/draft", { method: "DELETE" }),

  // Configs
  listConfigs: () =>
    apiRequest<{ configs: any[]; ephemeral?: boolean }>("/api/configs", { method: "GET" }),

  saveConfig: (config: any) =>
    apiRequest<{ config: any }>("/api/configs", {
      method: "POST",
      body: JSON.stringify(config),
    }),

  deleteConfig: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/configs/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  getSyncVersion: () =>
    apiRequest<{
      version: number;
      channels: Record<string, number>;
      connectedClients?: number;
      serverTime?: string;
      dbInfo?: DbStatusInfo;
    }>("/api/sync/version", { method: "GET" }),

  getDbDiagnostics: () =>
    apiRequest<{
      dbInfo: DbStatusInfo;
      turso: { configured: boolean; host?: string; error?: string };
    }>("/api/db/diagnostics", { method: "GET" }),

  retryTurso: () =>
    apiRequest<{
      ok: boolean;
      dbInfo: DbStatusInfo;
      turso: { configured: boolean; host?: string; error?: string };
    }>("/api/db/retry-turso", { method: "POST" }),

  // AI Laporan Kunjungan Kerja
  generateLaporan: (payload: {
    maksudPerjalanan: string;
    asalSurat?: string;
    tempat?: string;
    tempatTujuan?: string;
    tglBerangkat?: string;
    tglKembali?: string;
    durasi?: number;
    catatanTambahan?: string;
    pegawai?: Array<{ nama: string; jabatan?: string; bidang?: string }>;
  }) =>
    apiRequest<{
      laporan: {
        hasilKunjungan: string;
        permasalahan: string;
        penyelesaian: string;
        saran: string;
      };
      sources?: Array<{ title: string; uri: string }>;
    }>("/api/generate-laporan", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
