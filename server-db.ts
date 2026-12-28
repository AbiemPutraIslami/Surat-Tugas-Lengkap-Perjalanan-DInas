import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import type { ServerUserRecord, StoredTemplate } from "./server-store.js";

export type DatabaseEngine = "turso" | "upstash" | "firestore-admin" | "sqlite" | "json";

export interface DatabaseStatusInfo {
  engine: DatabaseEngine;
  label: string;
  persistent: boolean;
  ephemeral: boolean;
  totalHistory?: number;
  tursoConfigured?: boolean;
  tursoHost?: string;
  tursoError?: string;
}

export interface StoredHistoryRecord {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  title: string;
  noSurat: string;
  tempatTujuan: string;
  tglBerangkat: string;
  tglKembali: string;
  totalBiaya: number;
  employeeCount: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  payload: any;
}

export interface StoredActivityLog {
  id: string;
  historyId: string;
  action: "create" | "update" | "delete" | "load";
  userUid: string;
  userEmail: string;
  userName: string;
  title: string;
  noSurat: string;
  description: string;
  timestamp: string;
  details: Record<string, any>;
}

export interface StoredUserDraft {
  userKey: string;
  ownerUid: string;
  ownerEmail: string;
  updatedAt: string;
  payload: any;
}

export interface StoredConfigRecord {
  id: string;
  name: string;
  ownerEmail?: string;
  suratData: Record<string, any>;
  updatedAt?: string;
}

// ---------- Path & Helper Utilities ----------

const LOCAL_DATA_DIR = path.resolve(process.cwd(), ".data");
const TMP_DATA_DIR = path.resolve(os.tmpdir(), "sppd-kominfo-data");

let cachedDataDir: string | null = null;
let cachedDirEphemeral = false;

export function resolveDbDataDir(): { dir: string; ephemeral: boolean } {
  if (cachedDataDir) return { dir: cachedDataDir, ephemeral: cachedDirEphemeral };

  if (!process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
    try {
      if (!fs.existsSync(LOCAL_DATA_DIR)) {
        fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true, mode: 0o700 });
      }
      fs.accessSync(LOCAL_DATA_DIR, fs.constants.W_OK);
      cachedDataDir = LOCAL_DATA_DIR;
      cachedDirEphemeral = false;
      return { dir: cachedDataDir, ephemeral: false };
    } catch {
      // Fall through to tmpdir
    }
  }

  if (!fs.existsSync(TMP_DATA_DIR)) {
    fs.mkdirSync(TMP_DATA_DIR, { recursive: true, mode: 0o700 });
  }
  cachedDataDir = TMP_DATA_DIR;
  cachedDirEphemeral = true;
  return { dir: cachedDataDir, ephemeral: true };
}

export function normalizeAccountKey(emailOrUsername?: string | null, uid?: string | null): string {
  const raw = (emailOrUsername || "").trim().toLowerCase();
  if (raw) return raw;
  return (uid || "anon").trim().toLowerCase() || "anon";
}

function computeHistoryMetrics(item: any): {
  title: string;
  noSurat: string;
  tempatTujuan: string;
  tglBerangkat: string;
  tglKembali: string;
  totalBiaya: number;
  employeeCount: number;
  createdAt: string;
  updatedAt: string;
} {
  const surat = item?.suratData && typeof item.suratData === "object" ? item.suratData : {};
  const emps = Array.isArray(item?.selectedEmployees) ? item.selectedEmployees : [];
  const biayaMap = item?.biayaMap && typeof item.biayaMap === "object" ? item.biayaMap : {};

  let totalBiaya = 0;
  if (emps.length > 0) {
    for (const emp of emps) {
      const list = Array.isArray(biayaMap[emp?.id]) ? biayaMap[emp.id] : [];
      for (const b of list) {
        totalBiaya += Number(b?.jumlah) || 0;
      }
    }
  } else {
    for (const list of Object.values(biayaMap)) {
      if (Array.isArray(list)) {
        for (const b of list) {
          totalBiaya += Number((b as any)?.jumlah) || 0;
        }
      }
    }
  }

  const now = new Date().toISOString();
  const createdAt = typeof item?.createdAt === "string" && item.createdAt ? item.createdAt : now;
  const updatedAt =
    typeof item?.updatedBy?.timestamp === "string" && item.updatedBy.timestamp
      ? item.updatedBy.timestamp
      : typeof item?.updatedAt === "string" && item.updatedAt
      ? item.updatedAt
      : createdAt;

  return {
    title:
      typeof item?.title === "string" && item.title.trim()
        ? item.title.trim().slice(0, 300)
        : `${surat.maksudPerjalanan || "Draf Surat"} - ${surat.tempatTujuan || "Dinas"}`.slice(0, 300),
    noSurat: typeof surat.noSurat === "string" ? surat.noSurat.slice(0, 120) : "",
    tempatTujuan: typeof surat.tempatTujuan === "string" ? surat.tempatTujuan.slice(0, 200) : "",
    tglBerangkat: typeof surat.tglBerangkat === "string" ? surat.tglBerangkat.slice(0, 40) : "",
    tglKembali: typeof surat.tglKembali === "string" ? surat.tglKembali.slice(0, 40) : "",
    totalBiaya,
    employeeCount: emps.length,
    createdAt,
    updatedAt,
  };
}

function readLegacyJson<T>(dir: string, filename: string, fallback: T): T {
  try {
    const filePath = path.resolve(dir, filename);
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ---------- SQLite / Turso Shared Schema ----------

const SQL_INIT_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
  `CREATE TABLE IF NOT EXISTS history_documents (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL DEFAULT '',
    owner_email TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    no_surat TEXT NOT NULL DEFAULT '',
    tempat_tujuan TEXT NOT NULL DEFAULT '',
    tgl_berangkat TEXT NOT NULL DEFAULT '',
    tgl_kembali TEXT NOT NULL DEFAULT '',
    total_biaya REAL NOT NULL DEFAULT 0,
    employee_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT DEFAULT NULL,
    payload_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_history_owner_email ON history_documents(owner_email)`,
  `CREATE INDEX IF NOT EXISTS idx_history_created_at ON history_documents(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_history_deleted_at ON history_documents(deleted_at)`,
  `CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    history_id TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    user_uid TEXT NOT NULL DEFAULT '',
    user_email TEXT NOT NULL,
    user_name TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    no_surat TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    timestamp TEXT NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}'
  )`,
  `CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON activity_logs(timestamp DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_logs_history_id ON activity_logs(history_id)`,
  `CREATE TABLE IF NOT EXISTS user_drafts (
    user_key TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL DEFAULT '',
    owner_email TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    nip TEXT NOT NULL,
    pangkat TEXT NOT NULL,
    golongan TEXT NOT NULL,
    jabatan TEXT NOT NULL,
    bidang TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS configs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_email TEXT NOT NULL DEFAULT '',
    surat_data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0
  )`,
];

// ---------- Database Adapter Interface ----------

interface DbAdapter {
  getInfo(): Promise<DatabaseStatusInfo>;

  // Users
  listUsers(): Promise<ServerUserRecord[]>;
  upsertUser(user: ServerUserRecord): Promise<void>;
  deleteUser(id: string): Promise<void>;
  hasClaimedAdmin(): Promise<boolean>;

  // History
  listHistory(): Promise<{ items: any[]; deletedIds: string[] }>;
  upsertHistoryItem(item: any, actor: { uid: string; email: string }): Promise<any>;
  softDeleteHistoryItem(id: string, actor: { uid: string; email: string; name?: string }): Promise<boolean>;

  // Activity Logs
  listActivityLogs(limitCount?: number): Promise<StoredActivityLog[]>;
  addActivityLog(log: StoredActivityLog): Promise<void>;

  // User Drafts
  getUserDraft(userKey: string): Promise<StoredUserDraft | null>;
  saveUserDraft(draft: StoredUserDraft): Promise<void>;
  deleteUserDraft(userKey: string): Promise<void>;

  // Employees
  listEmployees(): Promise<any[]>;
  upsertEmployee(emp: any): Promise<void>;
  bulkUpsertEmployees(emps: any[]): Promise<number>;
  deleteEmployee(id: string): Promise<void>;

  // Configs
  listConfigs(): Promise<StoredConfigRecord[]>;
  upsertConfig(cfg: StoredConfigRecord): Promise<void>;
  deleteConfig(id: string): Promise<void>;

  // Templates
  listTemplates(): Promise<StoredTemplate[]>;
  upsertTemplate(tpl: StoredTemplate): Promise<void>;
  renameTemplate(id: string, name: string): Promise<StoredTemplate | null>;
  deleteTemplate(id: string): Promise<void>;
}

// ---------- SQL Query Runner Abstraction (for local node:sqlite AND cloud Turso) ----------

interface SqlRow {
  [key: string]: string | number | null;
}

interface SqlDriver {
  engine: "sqlite" | "turso";
  label: string;
  persistent: boolean;
  execBatch(statements: string[]): Promise<void>;
  runBatch?(queries: Array<{ sql: string; params?: Array<string | number | null> }>): Promise<void>;
  all(sql: string, params?: Array<string | number | null>): Promise<SqlRow[]>;
  get(sql: string, params?: Array<string | number | null>): Promise<SqlRow | null>;
  run(sql: string, params?: Array<string | number | null>): Promise<void>;
}

function createSqlBackedAdapter(driver: SqlDriver): DbAdapter {
  function rowToHistoryItem(row: SqlRow): any | null {
    try {
      const payload = JSON.parse(String(row.payload_json || "{}"));
      return {
        ...payload,
        id: String(row.id),
        ownerUid: row.owner_uid ? String(row.owner_uid) : payload.ownerUid,
        ownerEmail: row.owner_email ? String(row.owner_email) : payload.ownerEmail,
        createdAt: String(row.created_at || payload.createdAt || new Date().toISOString()),
        syncStatus: "synced",
      };
    } catch {
      return null;
    }
  }

  return {
    async getInfo(): Promise<DatabaseStatusInfo> {
      const countRow = await driver.get(
        "SELECT COUNT(*) AS cnt FROM history_documents WHERE deleted_at IS NULL"
      );
      return {
        engine: driver.engine,
        label: driver.label,
        persistent: driver.persistent,
        ephemeral: !driver.persistent,
        totalHistory: Number(countRow?.cnt || 0),
      };
    },

    async listUsers(): Promise<ServerUserRecord[]> {
      const rows = await driver.all(
        "SELECT id, username, email, role, password_hash, created_at, updated_at FROM users ORDER BY created_at ASC"
      );
      return rows.map((r) => ({
        id: String(r.id),
        username: String(r.username),
        email: String(r.email),
        role: (r.role === "admin" || r.role === "user" ? r.role : "viewer") as ServerUserRecord["role"],
        passwordHash: String(r.password_hash),
        createdAt: String(r.created_at),
        ...(r.updated_at ? { updatedAt: String(r.updated_at) } : {}),
      }));
    },

    async upsertUser(user: ServerUserRecord): Promise<void> {
      await driver.run(
        `INSERT INTO users (id, username, email, role, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           username = excluded.username,
           email = excluded.email,
           role = excluded.role,
           password_hash = excluded.password_hash,
           updated_at = excluded.updated_at`,
        [
          user.id,
          user.username,
          user.email,
          user.role,
          user.passwordHash,
          user.createdAt,
          user.updatedAt || new Date().toISOString(),
        ]
      );
    },

    async deleteUser(id: string): Promise<void> {
      await driver.run("DELETE FROM users WHERE id = ?", [id]);
    },

    async hasClaimedAdmin(): Promise<boolean> {
      const row = await driver.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
      return Boolean(row);
    },

    async listHistory(): Promise<{ items: any[]; deletedIds: string[] }> {
      const rows = await driver.all(
        "SELECT id, owner_uid, owner_email, created_at, updated_at, deleted_at, payload_json FROM history_documents ORDER BY created_at DESC"
      );
      const items: any[] = [];
      const deletedIds: string[] = [];
      for (const r of rows) {
        if (r.deleted_at) {
          deletedIds.push(String(r.id));
        } else {
          const parsed = rowToHistoryItem(r);
          if (parsed) items.push(parsed);
        }
      }
      return { items, deletedIds };
    },

    async upsertHistoryItem(item: any, actor: { uid: string; email: string }): Promise<any> {
      const existingRow = await driver.get(
        "SELECT owner_uid, owner_email, created_at, payload_json FROM history_documents WHERE id = ?",
        [item.id]
      );
      let existingPayload: any = null;
      if (existingRow?.payload_json) {
        try {
          existingPayload = JSON.parse(String(existingRow.payload_json));
        } catch {
          existingPayload = null;
        }
      }

      const actorEmail = normalizeAccountKey(actor.email);
      const ownerEmail =
        (typeof item.ownerEmail === "string" && item.ownerEmail.trim()
          ? item.ownerEmail.trim().toLowerCase()
          : "") ||
        (existingRow?.owner_email ? String(existingRow.owner_email).toLowerCase() : "") ||
        (typeof item.createdBy?.email === "string" && item.createdBy.email.trim()
          ? item.createdBy.email.trim().toLowerCase()
          : "") ||
        actorEmail;
      const ownerUid =
        (typeof item.ownerUid === "string" && item.ownerUid.trim() ? item.ownerUid.trim() : "") ||
        (existingRow?.owner_uid ? String(existingRow.owner_uid) : "") ||
        actor.uid;

      const mergedCreatedBy = item.createdBy || existingPayload?.createdBy || {
        email: ownerEmail,
        name: ownerEmail.split("@")[0],
        timestamp: item.createdAt || new Date().toISOString(),
      };

      const prepared = {
        ...item,
        ownerUid,
        ownerEmail,
        createdBy: mergedCreatedBy,
        syncStatus: "synced",
      };

      const metrics = computeHistoryMetrics(prepared);
      prepared.createdAt = existingRow?.created_at
        ? String(existingRow.created_at)
        : metrics.createdAt;
      prepared.title = metrics.title;

      await driver.run(
        `INSERT INTO history_documents (
          id, owner_uid, owner_email, title, no_surat, tempat_tujuan,
          tgl_berangkat, tgl_kembali, total_biaya, employee_count,
          created_at, updated_at, deleted_at, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
        ON CONFLICT(id) DO UPDATE SET
          owner_uid = excluded.owner_uid,
          owner_email = excluded.owner_email,
          title = excluded.title,
          no_surat = excluded.no_surat,
          tempat_tujuan = excluded.tempat_tujuan,
          tgl_berangkat = excluded.tgl_berangkat,
          tgl_kembali = excluded.tgl_kembali,
          total_biaya = excluded.total_biaya,
          employee_count = excluded.employee_count,
          updated_at = excluded.updated_at,
          deleted_at = NULL,
          payload_json = excluded.payload_json`,
        [
          prepared.id,
          ownerUid,
          ownerEmail,
          metrics.title,
          metrics.noSurat,
          metrics.tempatTujuan,
          metrics.tglBerangkat,
          metrics.tglKembali,
          metrics.totalBiaya,
          metrics.employeeCount,
          prepared.createdAt,
          metrics.updatedAt,
          JSON.stringify(prepared),
        ]
      );

      // Persist latest activity log if present on the item
      if (Array.isArray(prepared.activityLogs) && prepared.activityLogs.length > 0) {
        const latestLog = prepared.activityLogs[0];
        if (latestLog?.id && latestLog?.timestamp) {
          await driver.run(
            `INSERT OR IGNORE INTO activity_logs (
              id, history_id, action, user_uid, user_email, user_name,
              title, no_surat, description, timestamp, details_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              String(latestLog.id).slice(0, 128),
              prepared.id,
              String(latestLog.action || "update"),
              actor.uid,
              String(latestLog.userEmail || actor.email),
              String(latestLog.userName || ""),
              String(latestLog.title || metrics.title).slice(0, 300),
              String(latestLog.noSurat || metrics.noSurat).slice(0, 120),
              String(latestLog.description || ""),
              String(latestLog.timestamp),
              JSON.stringify(latestLog.details || {}),
            ]
          );
        }
      }

      return prepared;
    },

    async softDeleteHistoryItem(
      id: string,
      actor: { uid: string; email: string; name?: string }
    ): Promise<boolean> {
      const existing = await driver.get(
        "SELECT id, title, no_surat, deleted_at FROM history_documents WHERE id = ?",
        [id]
      );
      if (!existing) return false;
      const now = new Date().toISOString();
      await driver.run(
        "UPDATE history_documents SET deleted_at = ?, updated_at = ? WHERE id = ?",
        [now, now, id]
      );

      const logId = `log-del-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      await driver.run(
        `INSERT OR IGNORE INTO activity_logs (
          id, history_id, action, user_uid, user_email, user_name,
          title, no_surat, description, timestamp, details_json
        ) VALUES (?, ?, 'delete', ?, ?, ?, ?, ?, ?, ?, '{}')`,
        [
          logId,
          id,
          actor.uid,
          actor.email,
          actor.name || actor.email.split("@")[0],
          String(existing.title || "Surat Dihapus").slice(0, 300),
          String(existing.no_surat || ""),
          `Riwayat surat "${existing.title || id}" dihapus oleh ${actor.email}`,
          now,
        ]
      );
      return true;
    },

    async listActivityLogs(limitCount = 200): Promise<StoredActivityLog[]> {
      const rows = await driver.all(
        "SELECT id, history_id, action, user_uid, user_email, user_name, title, no_surat, description, timestamp, details_json FROM activity_logs ORDER BY timestamp DESC LIMIT ?",
        [limitCount]
      );
      return rows.map((r) => {
        let details = {};
        try {
          details = JSON.parse(String(r.details_json || "{}"));
        } catch {}
        return {
          id: String(r.id),
          historyId: String(r.history_id || ""),
          action: (r.action as StoredActivityLog["action"]) || "update",
          userUid: String(r.user_uid || ""),
          userEmail: String(r.user_email || ""),
          userName: String(r.user_name || ""),
          title: String(r.title || ""),
          noSurat: String(r.no_surat || ""),
          description: String(r.description || ""),
          timestamp: String(r.timestamp),
          details,
        };
      });
    },

    async addActivityLog(log: StoredActivityLog): Promise<void> {
      await driver.run(
        `INSERT OR IGNORE INTO activity_logs (
          id, history_id, action, user_uid, user_email, user_name,
          title, no_surat, description, timestamp, details_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          log.id,
          log.historyId || "",
          log.action,
          log.userUid || "",
          log.userEmail,
          log.userName || "",
          log.title.slice(0, 300),
          log.noSurat || "",
          log.description || "",
          log.timestamp,
          JSON.stringify(log.details || {}),
        ]
      );
    },

    async getUserDraft(userKey: string): Promise<StoredUserDraft | null> {
      const row = await driver.get(
        "SELECT user_key, owner_uid, owner_email, updated_at, payload_json FROM user_drafts WHERE user_key = ?",
        [userKey]
      );
      if (!row) return null;
      try {
        return {
          userKey: String(row.user_key),
          ownerUid: String(row.owner_uid || ""),
          ownerEmail: String(row.owner_email || ""),
          updatedAt: String(row.updated_at),
          payload: JSON.parse(String(row.payload_json || "{}")),
        };
      } catch {
        return null;
      }
    },

    async saveUserDraft(draft: StoredUserDraft): Promise<void> {
      await driver.run(
        `INSERT INTO user_drafts (user_key, owner_uid, owner_email, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_key) DO UPDATE SET
           owner_uid = excluded.owner_uid,
           owner_email = excluded.owner_email,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`,
        [
          draft.userKey,
          draft.ownerUid,
          draft.ownerEmail,
          draft.updatedAt,
          JSON.stringify(draft.payload),
        ]
      );
    },

    async deleteUserDraft(userKey: string): Promise<void> {
      await driver.run("DELETE FROM user_drafts WHERE user_key = ?", [userKey]);
    },

    async listEmployees(): Promise<any[]> {
      const rows = await driver.all(
        "SELECT id, nama, nip, pangkat, golongan, jabatan, bidang FROM employees ORDER BY rowid ASC"
      );
      return rows.map((r) => ({
        id: String(r.id),
        nama: String(r.nama),
        nip: String(r.nip),
        pangkat: String(r.pangkat),
        golongan: String(r.golongan),
        jabatan: String(r.jabatan),
        bidang: String(r.bidang),
      }));
    },

    async upsertEmployee(emp: any): Promise<void> {
      const now = new Date().toISOString();
      await driver.run(
        `INSERT INTO employees (id, nama, nip, pangkat, golongan, jabatan, bidang, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           nama = excluded.nama,
           nip = excluded.nip,
           pangkat = excluded.pangkat,
           golongan = excluded.golongan,
           jabatan = excluded.jabatan,
           bidang = excluded.bidang,
           updated_at = excluded.updated_at`,
        [
          emp.id,
          emp.nama,
          emp.nip || "-",
          emp.pangkat || "-",
          emp.golongan || "-",
          emp.jabatan || "Staff",
          emp.bidang || "Sekretariat",
          now,
        ]
      );
    },

    async bulkUpsertEmployees(emps: any[]): Promise<number> {
      const now = new Date().toISOString();
      const upsertSql = `INSERT INTO employees (id, nama, nip, pangkat, golongan, jabatan, bidang, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             nama = excluded.nama,
             nip = excluded.nip,
             pangkat = excluded.pangkat,
             golongan = excluded.golongan,
             jabatan = excluded.jabatan,
             bidang = excluded.bidang,
             updated_at = excluded.updated_at`;
      const queries = emps
        .filter((emp) => emp?.id && emp?.nama)
        .map((emp) => ({
          sql: upsertSql,
          params: [
            emp.id,
            emp.nama,
            emp.nip || "-",
            emp.pangkat || "-",
            emp.golongan || "-",
            emp.jabatan || "Staff",
            emp.bidang || "Sekretariat",
            now,
          ],
        }));

      if (queries.length > 0) {
        if (driver.runBatch) {
          await driver.runBatch(queries);
        } else {
          for (const q of queries) {
            await driver.run(q.sql, q.params);
          }
        }
      }
      const row = await driver.get("SELECT COUNT(*) AS cnt FROM employees");
      return Number(row?.cnt || 0);
    },

    async deleteEmployee(id: string): Promise<void> {
      await driver.run("DELETE FROM employees WHERE id = ?", [id]);
    },

    async listConfigs(): Promise<StoredConfigRecord[]> {
      const rows = await driver.all(
        "SELECT id, name, owner_email, surat_data_json, updated_at FROM configs ORDER BY updated_at DESC"
      );
      return rows.map((r) => {
        let suratData = {};
        try {
          suratData = JSON.parse(String(r.surat_data_json || "{}"));
        } catch {}
        return {
          id: String(r.id),
          name: String(r.name),
          ownerEmail: String(r.owner_email || ""),
          suratData,
          updatedAt: String(r.updated_at || ""),
        };
      });
    },

    async upsertConfig(cfg: StoredConfigRecord): Promise<void> {
      await driver.run(
        `INSERT INTO configs (id, name, owner_email, surat_data_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           owner_email = excluded.owner_email,
           surat_data_json = excluded.surat_data_json,
           updated_at = excluded.updated_at`,
        [
          cfg.id,
          cfg.name,
          cfg.ownerEmail || "",
          JSON.stringify(cfg.suratData || {}),
          cfg.updatedAt || new Date().toISOString(),
        ]
      );
    },

    async deleteConfig(id: string): Promise<void> {
      await driver.run("DELETE FROM configs WHERE id = ?", [id]);
    },

    async listTemplates(): Promise<StoredTemplate[]> {
      const rows = await driver.all(
        "SELECT id, name, content, created_at, size_bytes FROM templates ORDER BY created_at DESC"
      );
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        content: String(r.content),
        createdAt: String(r.created_at),
        sizeBytes: Number(r.size_bytes || 0),
      }));
    },

    async upsertTemplate(tpl: StoredTemplate): Promise<void> {
      await driver.run(
        `INSERT INTO templates (id, name, content, created_at, size_bytes)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           content = excluded.content,
           size_bytes = excluded.size_bytes`,
        [
          tpl.id,
          tpl.name,
          tpl.content,
          tpl.createdAt || new Date().toISOString(),
          tpl.sizeBytes || 0,
        ]
      );
    },

    async renameTemplate(id: string, name: string): Promise<StoredTemplate | null> {
      await driver.run("UPDATE templates SET name = ? WHERE id = ?", [name, id]);
      const row = await driver.get(
        "SELECT id, name, content, created_at, size_bytes FROM templates WHERE id = ?",
        [id]
      );
      if (!row) return null;
      return {
        id: String(row.id),
        name: String(row.name),
        content: String(row.content),
        createdAt: String(row.created_at),
        sizeBytes: Number(row.size_bytes || 0),
      };
    },

    async deleteTemplate(id: string): Promise<void> {
      await driver.run("DELETE FROM templates WHERE id = ?", [id]);
    },
  };
}

// ---------- 1. Local Node 22 SQLite Driver ----------

async function createLocalSqliteAdapter(): Promise<DbAdapter | null> {
  try {
    const sqliteMod: any = await import("node:sqlite");
    const DatabaseSync = sqliteMod.DatabaseSync;
    if (!DatabaseSync) return null;

    const { dir, ephemeral } = resolveDbDataDir();
    const dbPath = path.resolve(dir, "sppd.db");
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = NORMAL;");

    const driver: SqlDriver = {
      engine: "sqlite",
      label: ephemeral ? "SQLite Sementara (/tmp)" : "SQLite Database Server (.data/sppd.db)",
      persistent: !ephemeral,
      async execBatch(stmts) {
        for (const s of stmts) db.exec(s);
      },
      async runBatch(queries) {
        db.exec("BEGIN IMMEDIATE;");
        try {
          for (const q of queries) {
            const stmt = db.prepare(q.sql);
            stmt.run(...(q.params || []));
          }
          db.exec("COMMIT;");
        } catch (err) {
          try {
            db.exec("ROLLBACK;");
          } catch {}
          throw err;
        }
      },
      async all(sql, params = []) {
        const stmt = db.prepare(sql);
        return (stmt.all(...params) as SqlRow[]) || [];
      },
      async get(sql, params = []) {
        const stmt = db.prepare(sql);
        return (stmt.get(...params) as SqlRow | undefined) || null;
      },
      async run(sql, params = []) {
        const stmt = db.prepare(sql);
        stmt.run(...params);
      },
    };

    await driver.execBatch(SQL_INIT_STATEMENTS);
    const adapter = createSqlBackedAdapter(driver);

    // One-time seamless migration of legacy .data/*.json files into SQLite
    await migrateLegacyJsonToAdapter(dir, adapter);
    return adapter;
  } catch (err) {
    console.warn("[DB] node:sqlite unavailable, falling back:", err);
    return null;
  }
}

async function migrateLegacyJsonToAdapter(dir: string, adapter: DbAdapter) {
  try {
    const existingUsers = await adapter.listUsers();
    if (existingUsers.length === 0) {
      const legacyUsers = readLegacyJson<ServerUserRecord[]>(dir, "auth-users.json", []);
      for (const u of legacyUsers) {
        if (u?.id && u?.email && u?.passwordHash) {
          await adapter.upsertUser(u);
        }
      }
    }

    const existingEmps = await adapter.listEmployees();
    if (existingEmps.length === 0) {
      const legacyEmps = readLegacyJson<any[]>(dir, "employees.json", []);
      if (legacyEmps.length > 0) {
        await adapter.bulkUpsertEmployees(legacyEmps);
      }
    }

    const existingHist = await adapter.listHistory();
    if (existingHist.items.length === 0) {
      const legacyHist = readLegacyJson<any[]>(dir, "history.json", []);
      for (const h of legacyHist) {
        if (h?.id) {
          await adapter.upsertHistoryItem(h, {
            uid: h.ownerUid || "legacy",
            email: h.createdBy?.email || h.ownerEmail || "admin@sppd.local",
          });
        }
      }
    }

    const existingConfigs = await adapter.listConfigs();
    if (existingConfigs.length === 0) {
      const legacyConfigs = readLegacyJson<StoredConfigRecord[]>(dir, "configs.json", []);
      for (const c of legacyConfigs) {
        if (c?.id && c?.name && c?.suratData) {
          await adapter.upsertConfig(c);
        }
      }
    }

    const existingTemplates = await adapter.listTemplates();
    if (existingTemplates.length === 0) {
      const legacyTpls = readLegacyJson<StoredTemplate[]>(dir, "templates.json", []);
      for (const t of legacyTpls) {
        if (t?.id && t?.name && t?.content) {
          await adapter.upsertTemplate(t);
        }
      }
    }
  } catch (err) {
    console.warn("[DB Migration] Notice:", err);
  }
}

// ---------- 2. Turso / LibSQL Cloud HTTP Driver ----------

interface TursoMetaState {
  configured: boolean;
  host?: string;
  error?: string;
}

let lastTursoMeta: TursoMetaState = { configured: false };

function cleanEnvValue(v?: string): string {
  return (v || "").trim().replace(/^["']|["']$/g, "").trim();
}

export function normalizeTursoHttpBase(rawUrl: string): { httpBase: string; host: string } | null {
  let cleaned = cleanEnvValue(rawUrl);
  if (!cleaned) return null;

  // Reject dashboard links like https://app.turso.tech/... since they are not libSQL endpoints
  if (/^https?:\/\/app\.turso\.tech(\/|$)/i.test(cleaned)) {
    return null;
  }

  if (/^libsql:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^libsql:\/\//i, "https://");
  } else if (/^turso:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^turso:\/\//i, "https://");
  } else if (/^wss:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^wss:\/\//i, "https://");
  } else if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }

  cleaned = cleaned.replace(/\/v2\/pipeline\/?$/i, "").replace(/\/+$/, "");

  try {
    const parsed = new URL(cleaned);
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    const base = `${parsed.protocol}//${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "")}`;
    return { httpBase: base, host: parsed.host };
  } catch {
    return null;
  }
}

async function migrateLocalSqliteToTurso(tursoAdapter: DbAdapter): Promise<void> {
  try {
    const localSqlitePath = path.resolve(LOCAL_DATA_DIR, "sppd.db");
    if (!fs.existsSync(localSqlitePath)) return;

    const sqliteMod: any = await import("node:sqlite");
    const DatabaseSync = sqliteMod.DatabaseSync;
    if (!DatabaseSync) return;

    const localDb = new DatabaseSync(localSqlitePath, { readOnly: true });
    try {
      const readRows = (sql: string): SqlRow[] => {
        try {
          return (localDb.prepare(sql).all() as SqlRow[]) || [];
        } catch {
          return [];
        }
      };

      const remoteUsers = await tursoAdapter.listUsers();
      if (remoteUsers.length === 0) {
        const localUsers = readRows(
          "SELECT id, username, email, role, password_hash, created_at, updated_at FROM users"
        );
        for (const r of localUsers) {
          if (r.id && r.email && r.password_hash) {
            await tursoAdapter.upsertUser({
              id: String(r.id),
              username: String(r.username || r.email),
              email: String(r.email),
              role: (r.role === "admin" || r.role === "user" ? r.role : "viewer") as ServerUserRecord["role"],
              passwordHash: String(r.password_hash),
              createdAt: String(r.created_at || new Date().toISOString()),
              ...(r.updated_at ? { updatedAt: String(r.updated_at) } : {}),
            });
          }
        }
      }

      const remoteEmps = await tursoAdapter.listEmployees();
      if (remoteEmps.length === 0) {
        const localEmps = readRows(
          "SELECT id, nama, nip, pangkat, golongan, jabatan, bidang FROM employees"
        );
        if (localEmps.length > 0) {
          await tursoAdapter.bulkUpsertEmployees(localEmps);
        }
      }

      const remoteHist = await tursoAdapter.listHistory();
      if (remoteHist.items.length === 0 && remoteHist.deletedIds.length === 0) {
        const localHist = readRows(
          "SELECT id, owner_uid, owner_email, created_at, deleted_at, payload_json FROM history_documents WHERE deleted_at IS NULL"
        );
        for (const r of localHist) {
          if (!r.id || !r.payload_json) continue;
          try {
            const payload = JSON.parse(String(r.payload_json));
            await tursoAdapter.upsertHistoryItem(
              {
                ...payload,
                id: String(r.id),
                ownerUid: r.owner_uid ? String(r.owner_uid) : payload.ownerUid,
                ownerEmail: r.owner_email ? String(r.owner_email) : payload.ownerEmail,
                createdAt: String(r.created_at || payload.createdAt || new Date().toISOString()),
              },
              {
                uid: String(r.owner_uid || "migrated"),
                email: String(r.owner_email || payload.createdBy?.email || "admin@sppd.local"),
              }
            );
          } catch {}
        }
      }

      const remoteConfigs = await tursoAdapter.listConfigs();
      if (remoteConfigs.length === 0) {
        const localConfigs = readRows(
          "SELECT id, name, owner_email, surat_data_json, updated_at FROM configs"
        );
        for (const r of localConfigs) {
          if (!r.id || !r.name || !r.surat_data_json) continue;
          try {
            await tursoAdapter.upsertConfig({
              id: String(r.id),
              name: String(r.name),
              ownerEmail: String(r.owner_email || ""),
              suratData: JSON.parse(String(r.surat_data_json)),
              updatedAt: String(r.updated_at || new Date().toISOString()),
            });
          } catch {}
        }
      }

      const remoteTpls = await tursoAdapter.listTemplates();
      if (remoteTpls.length === 0) {
        const localTpls = readRows(
          "SELECT id, name, content, created_at, size_bytes FROM templates"
        );
        for (const r of localTpls) {
          if (!r.id || !r.name || !r.content) continue;
          await tursoAdapter.upsertTemplate({
            id: String(r.id),
            name: String(r.name),
            content: String(r.content),
            createdAt: String(r.created_at || new Date().toISOString()),
            sizeBytes: Number(r.size_bytes || 0),
          });
        }
      }
    } finally {
      try {
        localDb.close?.();
      } catch {}
    }
  } catch (err) {
    console.warn("[DB] Local SQLite -> Turso migration notice:", err);
  }
}

async function createTursoAdapter(): Promise<DbAdapter | null> {
  const rawDbUrlFallback = cleanEnvValue(process.env.DATABASE_URL);
  const looksLikeTursoFallback =
    rawDbUrlFallback &&
    (/^(libsql|turso):\/\//i.test(rawDbUrlFallback) || /turso\.io/i.test(rawDbUrlFallback));

  const rawUrl = cleanEnvValue(
    process.env.TURSO_DATABASE_URL ||
      process.env.TURSO_URL ||
      process.env.TURSO_DB_URL ||
      process.env.LIBSQL_URL ||
      process.env.LIBSQL_DATABASE_URL ||
      (looksLikeTursoFallback ? rawDbUrlFallback : "")
  );
  const authToken = cleanEnvValue(
    process.env.TURSO_AUTH_TOKEN ||
      process.env.TURSO_TOKEN ||
      process.env.LIBSQL_AUTH_TOKEN
  );

  if (!rawUrl && !authToken) {
    lastTursoMeta = { configured: false };
    return null;
  }

  if (!rawUrl || !authToken) {
    lastTursoMeta = {
      configured: true,
      error: !rawUrl
        ? "TURSO_DATABASE_URL belum diisi di Secrets (contoh: libsql://nama-db-org.region.turso.io)."
        : "TURSO_AUTH_TOKEN belum diisi di Secrets.",
    };
    console.info("[DB] Turso pending configuration:", lastTursoMeta.error);
    return null;
  }

  if (
    /^eyJ[a-zA-Z0-9_-]+\./.test(rawUrl) &&
    (/^(libsql|turso|wss?|https?):\/\//i.test(authToken) || /turso\.io/i.test(authToken))
  ) {
    lastTursoMeta = {
      configured: true,
      error: "Nilai TURSO_DATABASE_URL dan TURSO_AUTH_TOKEN tampak tertukar. Tukar kembali di panel Secrets.",
    };
    console.info("[DB] Turso config notice:", lastTursoMeta.error);
    return null;
  }

  const normalized = normalizeTursoHttpBase(rawUrl);
  if (!normalized) {
    const isDashboardUrl = /^https?:\/\/app\.turso\.tech/i.test(rawUrl);
    lastTursoMeta = {
      configured: true,
      error: isDashboardUrl
        ? "URL yang diisi adalah link dashboard app.turso.tech. Gunakan Database URL berawalan libsql:// dari database Turso Anda."
        : "Format TURSO_DATABASE_URL tidak valid (contoh: libsql://nama-db-kamaaru.aws-ap-southeast-1.turso.io).",
    };
    throw new Error(lastTursoMeta.error);
  }

  const { httpBase, host } = normalized;
  lastTursoMeta = { configured: true, host };
  const pipelineUrl = `${httpBase}/v2/pipeline`;

  function toHranaArg(v: string | number | null) {
    if (v === null || v === undefined) return { type: "null" };
    if (typeof v === "number") {
      if (!Number.isFinite(v)) return { type: "null" };
      return Number.isInteger(v) ? { type: "integer", value: String(v) } : { type: "float", value: v };
    }
    return { type: "text", value: String(v) };
  }

  async function executePipeline(
    queries: Array<{ sql: string; params?: Array<string | number | null> }>
  ): Promise<SqlRow[][]> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    let res: Response;
    try {
      res = await fetch(pipelineUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requests: [
            ...queries.map((q) => ({
              type: "execute",
              stmt: { sql: q.sql, args: (q.params || []).map(toHranaArg) },
            })),
            { type: "close" },
          ],
        }),
        signal: controller.signal,
      });
    } catch (fetchErr: any) {
      if (fetchErr?.name === "AbortError") {
        throw new Error(`Koneksi ke Turso (${host}) timeout setelah 12 detik.`);
      }
      throw new Error(`Gagal menghubungi Turso (${host}): ${fetchErr?.message || "Kesalahan jaringan"}`);
    } finally {
      clearTimeout(timeoutId);
    }

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error("TURSO_AUTH_TOKEN tidak valid atau kedaluwarsa (HTTP " + res.status + ").");
      }
      if (res.status === 404) {
        throw new Error(`Database Turso (${host}) tidak ditemukan — periksa TURSO_DATABASE_URL (HTTP 404).`);
      }
      const errText = await res.text().catch(() => "");
      throw new Error(`Turso HTTP error ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`);
    }
    const json = (await res.json()) as any;
    const results = Array.isArray(json?.results) ? json.results : [];
    const output: SqlRow[][] = [];
    for (let idx = 0; idx < queries.length; idx++) {
      const entry = results[idx];
      if (entry?.type === "error") {
        throw new Error(entry?.error?.message || "Turso query error");
      }
      const result = entry?.response?.result;
      const cols: string[] = Array.isArray(result?.cols) ? result.cols.map((c: any) => String(c.name)) : [];
      const rows: any[][] = Array.isArray(result?.rows) ? result.rows : [];
      output.push(
        rows.map((rowArr) => {
          const obj: SqlRow = {};
          cols.forEach((col, i) => {
            const cell = rowArr[i];
            if (!cell || cell.type === "null") obj[col] = null;
            else if (cell.type === "integer" || cell.type === "float") obj[col] = Number(cell.value);
            else obj[col] = String(cell.value ?? "");
          });
          return obj;
        })
      );
    }
    return output;
  }

  async function executeSql(sql: string, params: Array<string | number | null> = []): Promise<SqlRow[]> {
    const [rows] = await executePipeline([{ sql, params }]);
    return rows || [];
  }

  const driver: SqlDriver = {
    engine: "turso",
    label: `Turso Cloud SQLite (${host})`,
    persistent: true,
    async execBatch(stmts) {
      if (stmts.length === 0) return;
      await executePipeline(stmts.map((sql) => ({ sql })));
    },
    async runBatch(queries) {
      const chunkSize = 50;
      for (let i = 0; i < queries.length; i += chunkSize) {
        await executePipeline(queries.slice(i, i + chunkSize));
      }
    },
    async all(sql, params = []) {
      return executeSql(sql, params);
    },
    async get(sql, params = []) {
      const rows = await executeSql(sql, params);
      return rows[0] || null;
    },
    async run(sql, params = []) {
      await executeSql(sql, params);
    },
  };

  await driver.execBatch(SQL_INIT_STATEMENTS);
  const adapter = createSqlBackedAdapter(driver);
  await migrateLocalSqliteToTurso(adapter);
  lastTursoMeta = { configured: true, host, error: undefined };
  return adapter;
}

// ---------- 3. Upstash Redis / Vercel KV REST Adapter ----------

async function createUpstashAdapter(): Promise<DbAdapter | null> {
  const cleanEnv = (v?: string) => (v || "").trim().replace(/^["']|["']$/g, "").trim();
  const restUrl = cleanEnv(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL).replace(
    /\/+$/,
    ""
  );
  const restToken = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN);

  if (!restUrl || !restToken) return null;

  async function cmd(args: string[]): Promise<any> {
    const res = await fetch(restUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`Upstash REST error ${res.status}`);
    const data = (await res.json()) as any;
    if (data?.error) throw new Error(data.error);
    return data?.result;
  }

  async function hgetAllMap<T>(key: string): Promise<Map<string, T>> {
    const raw = await cmd(["HGETALL", key]);
    const map = new Map<string, T>();
    if (Array.isArray(raw)) {
      for (let i = 0; i < raw.length; i += 2) {
        try {
          map.set(String(raw[i]), JSON.parse(String(raw[i + 1])));
        } catch {}
      }
    } else if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw)) {
        try {
          map.set(k, typeof v === "string" ? JSON.parse(v) : (v as T));
        } catch {}
      }
    }
    return map;
  }

  async function hgetJson<T>(key: string, field: string): Promise<T | null> {
    const raw = await cmd(["HGET", key, field]);
    if (!raw) return null;
    try {
      return typeof raw === "string" ? (JSON.parse(raw) as T) : (raw as T);
    } catch {
      return null;
    }
  }

  async function hsetJson(key: string, field: string, value: any): Promise<void> {
    await cmd(["HSET", key, field, JSON.stringify(value)]);
  }

  async function hdelField(key: string, field: string): Promise<void> {
    await cmd(["HDEL", key, field]);
  }

  const KEYS = {
    users: "sppd:users",
    history: "sppd:history",
    logs: "sppd:logs",
    drafts: "sppd:drafts",
    employees: "sppd:employees",
    configs: "sppd:configs",
    templates: "sppd:templates",
  };

  return {
    async getInfo(): Promise<DatabaseStatusInfo> {
      const map = await hgetAllMap<StoredHistoryRecord>(KEYS.history);
      let active = 0;
      map.forEach((v) => {
        if (!v.deletedAt) active++;
      });
      return {
        engine: "upstash",
        label: "Cloud Database (Upstash Redis / Vercel KV)",
        persistent: true,
        ephemeral: false,
        totalHistory: active,
      };
    },
    async listUsers() {
      return Array.from((await hgetAllMap<ServerUserRecord>(KEYS.users)).values());
    },
    async upsertUser(user) {
      await hsetJson(KEYS.users, user.id, user);
    },
    async deleteUser(id) {
      await hdelField(KEYS.users, id);
    },
    async hasClaimedAdmin() {
      const users = Array.from((await hgetAllMap<ServerUserRecord>(KEYS.users)).values());
      return users.some((u) => u.role === "admin");
    },
    async listHistory() {
      const map = await hgetAllMap<StoredHistoryRecord>(KEYS.history);
      const items: any[] = [];
      const deletedIds: string[] = [];
      for (const rec of map.values()) {
        if (rec.deletedAt) deletedIds.push(rec.id);
        else items.push({ ...rec.payload, id: rec.id, ownerUid: rec.ownerUid, ownerEmail: rec.ownerEmail, syncStatus: "synced" });
      }
      items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      return { items, deletedIds };
    },
    async upsertHistoryItem(item, actor) {
      const existing = await hgetJson<StoredHistoryRecord>(KEYS.history, item.id);
      const ownerEmail =
        (typeof item.ownerEmail === "string" && item.ownerEmail.trim().toLowerCase()) ||
        existing?.ownerEmail ||
        (typeof item.createdBy?.email === "string" && item.createdBy.email.trim().toLowerCase()) ||
        normalizeAccountKey(actor.email);
      const ownerUid = item.ownerUid || existing?.ownerUid || actor.uid;
      const metrics = computeHistoryMetrics(item);
      const prepared = {
        ...item,
        ownerUid,
        ownerEmail,
        createdAt: existing?.createdAt || metrics.createdAt,
        title: metrics.title,
        syncStatus: "synced",
      };
      const record: StoredHistoryRecord = {
        id: prepared.id,
        ownerUid,
        ownerEmail,
        ...metrics,
        createdAt: prepared.createdAt,
        deletedAt: null,
        payload: prepared,
      };
      await hsetJson(KEYS.history, prepared.id, record);
      if (Array.isArray(prepared.activityLogs) && prepared.activityLogs[0]?.id) {
        const l = prepared.activityLogs[0];
        await hsetJson(KEYS.logs, l.id, {
          id: l.id,
          historyId: prepared.id,
          action: l.action || "update",
          userUid: actor.uid,
          userEmail: l.userEmail || actor.email,
          userName: l.userName || "",
          title: l.title || metrics.title,
          noSurat: l.noSurat || metrics.noSurat,
          description: l.description || "",
          timestamp: l.timestamp || new Date().toISOString(),
          details: l.details || {},
        });
      }
      return prepared;
    },
    async softDeleteHistoryItem(id, actor) {
      const existing = await hgetJson<StoredHistoryRecord>(KEYS.history, id);
      if (!existing) return false;
      const now = new Date().toISOString();
      await hsetJson(KEYS.history, id, { ...existing, deletedAt: now, updatedAt: now });
      const logId = `log-del-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      await hsetJson(KEYS.logs, logId, {
        id: logId,
        historyId: id,
        action: "delete",
        userUid: actor.uid,
        userEmail: actor.email,
        userName: actor.name || actor.email.split("@")[0],
        title: existing.title || "Surat Dihapus",
        noSurat: existing.noSurat || "",
        description: `Riwayat surat "${existing.title || id}" dihapus oleh ${actor.email}`,
        timestamp: now,
        details: {},
      });
      return true;
    },
    async listActivityLogs(limitCount = 200) {
      const logs = Array.from((await hgetAllMap<StoredActivityLog>(KEYS.logs)).values());
      logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      return logs.slice(0, limitCount);
    },
    async addActivityLog(log) {
      await hsetJson(KEYS.logs, log.id, log);
    },
    async getUserDraft(userKey) {
      return hgetJson<StoredUserDraft>(KEYS.drafts, userKey);
    },
    async saveUserDraft(draft) {
      await hsetJson(KEYS.drafts, draft.userKey, draft);
    },
    async deleteUserDraft(userKey) {
      await hdelField(KEYS.drafts, userKey);
    },
    async listEmployees() {
      return Array.from((await hgetAllMap<any>(KEYS.employees)).values());
    },
    async upsertEmployee(emp) {
      await hsetJson(KEYS.employees, emp.id, emp);
    },
    async bulkUpsertEmployees(emps) {
      for (const emp of emps) {
        if (emp?.id && emp?.nama) await hsetJson(KEYS.employees, emp.id, emp);
      }
      return (await hgetAllMap(KEYS.employees)).size;
    },
    async deleteEmployee(id) {
      await hdelField(KEYS.employees, id);
    },
    async listConfigs() {
      return Array.from((await hgetAllMap<StoredConfigRecord>(KEYS.configs)).values());
    },
    async upsertConfig(cfg) {
      await hsetJson(KEYS.configs, cfg.id, cfg);
    },
    async deleteConfig(id) {
      await hdelField(KEYS.configs, id);
    },
    async listTemplates() {
      return Array.from((await hgetAllMap<StoredTemplate>(KEYS.templates)).values());
    },
    async upsertTemplate(tpl) {
      await hsetJson(KEYS.templates, tpl.id, tpl);
    },
    async renameTemplate(id, name) {
      const existing = await hgetJson<StoredTemplate>(KEYS.templates, id);
      if (!existing) return null;
      const updated = { ...existing, name };
      await hsetJson(KEYS.templates, id, updated);
      return updated;
    },
    async deleteTemplate(id) {
      await hdelField(KEYS.templates, id);
    },
  };
}

// ---------- 4. JSON File Fallback Adapter ----------

function createJsonFallbackAdapter(): DbAdapter {
  const { dir, ephemeral } = resolveDbDataDir();
  const resolveFile = (name: string) => path.resolve(dir, name);
  const readJson = <T>(name: string, fb: T): T => readLegacyJson<T>(dir, name, fb);
  const writeJson = <T>(name: string, data: T) => {
    const filePath = resolveFile(name);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
  };

  return {
    async getInfo(): Promise<DatabaseStatusInfo> {
      const hist = readJson<any[]>("history.json", []).filter((h) => !h?.deletedAt);
      return {
        engine: "json",
        label: ephemeral ? "Penyimpanan Sementara (/tmp)" : "File Store Lokal (.data/)",
        persistent: !ephemeral,
        ephemeral,
        totalHistory: hist.length,
      };
    },
    async listUsers() {
      return readJson<ServerUserRecord[]>("auth-users.json", []);
    },
    async upsertUser(user) {
      const list = readJson<ServerUserRecord[]>("auth-users.json", []);
      const idx = list.findIndex((u) => u.id === user.id);
      if (idx >= 0) list[idx] = user;
      else list.push(user);
      writeJson("auth-users.json", list);
    },
    async deleteUser(id) {
      writeJson(
        "auth-users.json",
        readJson<ServerUserRecord[]>("auth-users.json", []).filter((u) => u.id !== id)
      );
    },
    async hasClaimedAdmin() {
      return readJson<ServerUserRecord[]>("auth-users.json", []).some((u) => u.role === "admin");
    },
    async listHistory() {
      const all = readJson<any[]>("history.json", []);
      const items = all
        .filter((h) => h && !h.deletedAt)
        .map((h) => ({ ...h, syncStatus: "synced" }));
      const deletedIds = all.filter((h) => h?.deletedAt).map((h) => String(h.id));
      return { items, deletedIds };
    },
    async upsertHistoryItem(item, actor) {
      const list = readJson<any[]>("history.json", []);
      const idx = list.findIndex((h) => h.id === item.id);
      const existing = idx >= 0 ? list[idx] : null;
      const ownerEmail =
        item.ownerEmail ||
        existing?.ownerEmail ||
        item.createdBy?.email ||
        normalizeAccountKey(actor.email);
      const ownerUid = item.ownerUid || existing?.ownerUid || actor.uid;
      const saved = { ...item, ownerEmail, ownerUid, deletedAt: null, syncStatus: "synced" };
      if (idx >= 0) list[idx] = saved;
      else list.unshift(saved);
      writeJson("history.json", list);
      return saved;
    },
    async softDeleteHistoryItem(id, actor) {
      const list = readJson<any[]>("history.json", []);
      const idx = list.findIndex((h) => h.id === id);
      if (idx === -1) return false;
      const now = new Date().toISOString();
      list[idx] = { ...list[idx], deletedAt: now };
      writeJson("history.json", list);
      const logs = readJson<StoredActivityLog[]>("activity-logs.json", []);
      logs.unshift({
        id: `log-del-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
        historyId: id,
        action: "delete",
        userUid: actor.uid,
        userEmail: actor.email,
        userName: actor.name || actor.email.split("@")[0],
        title: list[idx].title || "Surat Dihapus",
        noSurat: list[idx].suratData?.noSurat || "",
        description: `Riwayat surat "${list[idx].title || id}" dihapus oleh ${actor.email}`,
        timestamp: now,
        details: {},
      });
      writeJson("activity-logs.json", logs.slice(0, 500));
      return true;
    },
    async listActivityLogs(limitCount = 200) {
      const logs = readJson<StoredActivityLog[]>("activity-logs.json", []);
      return logs.slice(0, limitCount);
    },
    async addActivityLog(log) {
      const logs = readJson<StoredActivityLog[]>("activity-logs.json", []);
      logs.unshift(log);
      writeJson("activity-logs.json", logs.slice(0, 500));
    },
    async getUserDraft(userKey) {
      const map = readJson<Record<string, StoredUserDraft>>("drafts.json", {});
      return map[userKey] || null;
    },
    async saveUserDraft(draft) {
      const map = readJson<Record<string, StoredUserDraft>>("drafts.json", {});
      map[draft.userKey] = draft;
      writeJson("drafts.json", map);
    },
    async deleteUserDraft(userKey) {
      const map = readJson<Record<string, StoredUserDraft>>("drafts.json", {});
      delete map[userKey];
      writeJson("drafts.json", map);
    },
    async listEmployees() {
      return readJson<any[]>("employees.json", []);
    },
    async upsertEmployee(emp) {
      const list = readJson<any[]>("employees.json", []);
      const idx = list.findIndex((e) => e.id === emp.id);
      if (idx >= 0) list[idx] = emp;
      else list.unshift(emp);
      writeJson("employees.json", list);
    },
    async bulkUpsertEmployees(emps) {
      const list = readJson<any[]>("employees.json", []);
      const map = new Map<string, any>(list.map((e) => [e.id, e]));
      for (const e of emps) {
        if (e?.id && e?.nama) map.set(e.id, e);
      }
      const next = Array.from(map.values());
      writeJson("employees.json", next);
      return next.length;
    },
    async deleteEmployee(id) {
      writeJson(
        "employees.json",
        readJson<any[]>("employees.json", []).filter((e) => e.id !== id)
      );
    },
    async listConfigs() {
      return readJson<StoredConfigRecord[]>("configs.json", []);
    },
    async upsertConfig(cfg) {
      const list = readJson<StoredConfigRecord[]>("configs.json", []);
      const idx = list.findIndex((c) => c.id === cfg.id);
      if (idx >= 0) list[idx] = cfg;
      else list.unshift(cfg);
      writeJson("configs.json", list);
    },
    async deleteConfig(id) {
      writeJson(
        "configs.json",
        readJson<StoredConfigRecord[]>("configs.json", []).filter((c) => c.id !== id)
      );
    },
    async listTemplates() {
      return readJson<StoredTemplate[]>("templates.json", []);
    },
    async upsertTemplate(tpl) {
      const list = readJson<StoredTemplate[]>("templates.json", []);
      const idx = list.findIndex((t) => t.id === tpl.id);
      if (idx >= 0) list[idx] = tpl;
      else list.unshift(tpl);
      writeJson("templates.json", list);
    },
    async renameTemplate(id, name) {
      const list = readJson<StoredTemplate[]>("templates.json", []);
      const idx = list.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      list[idx] = { ...list[idx], name };
      writeJson("templates.json", list);
      return list[idx];
    },
    async deleteTemplate(id) {
      writeJson(
        "templates.json",
        readJson<StoredTemplate[]>("templates.json", []).filter((t) => t.id !== id)
      );
    },
  };
}

function wrapAdapterWithTursoMeta(adapter: DbAdapter): DbAdapter {
  const originalGetInfo = adapter.getInfo.bind(adapter);
  return {
    ...adapter,
    async getInfo(): Promise<DatabaseStatusInfo> {
      const info = await originalGetInfo();
      return {
        ...info,
        tursoConfigured: lastTursoMeta.configured,
        ...(lastTursoMeta.host ? { tursoHost: lastTursoMeta.host } : {}),
        ...(lastTursoMeta.error && info.engine !== "turso" ? { tursoError: lastTursoMeta.error } : {}),
      };
    },
  };
}

let dbPromise: Promise<DbAdapter> | null = null;

export function resetDatabaseConnection(): void {
  dbPromise = null;
}

export function getTursoDiagnostics(): TursoMetaState {
  return { ...lastTursoMeta };
}

export function getDatabase(): Promise<DbAdapter> {
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        const turso = await createTursoAdapter();
        if (turso) {
          console.log("[DB] Active backend: Turso Cloud SQLite");
          return wrapAdapterWithTursoMeta(turso);
        }
      } catch (err: any) {
        const message = err?.message || "Gagal terhubung ke Turso Cloud SQLite.";
        lastTursoMeta = {
          ...lastTursoMeta,
          configured: true,
          error: message,
        };
        console.warn("[DB] Turso init failed:", message);
      }

      try {
        const upstash = await createUpstashAdapter();
        if (upstash) {
          console.log("[DB] Active backend: Upstash Redis / Vercel KV");
          return wrapAdapterWithTursoMeta(upstash);
        }
      } catch (err) {
        console.warn("[DB] Upstash init failed:", err);
      }

      const sqlite = await createLocalSqliteAdapter();
      if (sqlite) {
        console.log("[DB] Active backend: Local SQLite (node:sqlite)");
        return wrapAdapterWithTursoMeta(sqlite);
      }

      console.log("[DB] Active backend: JSON Store Fallback");
      return wrapAdapterWithTursoMeta(createJsonFallbackAdapter());
    })();
  }
  return dbPromise;
}
