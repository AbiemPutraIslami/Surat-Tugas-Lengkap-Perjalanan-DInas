import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

export type UserRole = "admin" | "user" | "viewer";

export interface ServerUserRecord {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicServerUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  createdAt: string;
  updatedAt?: string;
}

export interface SessionPayload {
  uid: string;
  username: string;
  email: string;
  role: UserRole;
  exp: number;
}

// Strict path confinement: fixed filenames inside resolved DATA_DIR only.
// Automatically falls back to os.tmpdir() when running on read-only serverless hosts (e.g. Vercel).
const LOCAL_DATA_DIR = path.resolve(process.cwd(), ".data");
const TMP_DATA_DIR = path.resolve(os.tmpdir(), "sppd-kominfo-data");

let resolvedDataDir: string | null = null;
let usingEphemeralStorage = false;

function getActiveDataDir(): string {
  if (resolvedDataDir) return resolvedDataDir;

  if (!process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
    try {
      if (!fs.existsSync(LOCAL_DATA_DIR)) {
        fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true, mode: 0o700 });
      }
      fs.accessSync(LOCAL_DATA_DIR, fs.constants.W_OK);
      resolvedDataDir = LOCAL_DATA_DIR;
      usingEphemeralStorage = false;
      return resolvedDataDir;
    } catch {
      // Read-only filesystem: fall through to TMP_DATA_DIR
    }
  }

  if (!fs.existsSync(TMP_DATA_DIR)) {
    fs.mkdirSync(TMP_DATA_DIR, { recursive: true, mode: 0o700 });
  }
  resolvedDataDir = TMP_DATA_DIR;
  usingEphemeralStorage = true;
  return resolvedDataDir;
}

export function isEphemeralStorage(): boolean {
  getActiveDataDir();
  return usingEphemeralStorage;
}

type StoreFilename =
  | "auth-users.json"
  | "templates.json"
  | "employees.json"
  | "history.json"
  | "configs.json";

function resolveStoreFile(filename: StoreFilename): string {
  const activeDir = getActiveDataDir();
  const resolved = path.resolve(activeDir, filename);
  if (!resolved.startsWith(activeDir + path.sep)) {
    throw new Error("Invalid storage path");
  }
  return resolved;
}

function readJsonStore<T>(filename: StoreFilename, fallback: T): T {
  try {
    const filePath = resolveStoreFile(filename);
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStore<T>(filename: StoreFilename, data: T): void {
  const filePath = resolveStoreFile(filename);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

// Persistent signing key: reads process.env.SESSION_SECRET, or persists a stable 32-byte key in .data/.session-secret
function loadOrCreateSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || "").trim();
  if (fromEnv) return fromEnv;
  try {
    const dir = getActiveDataDir();
    const secretFile = path.resolve(dir, ".session-secret");
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, "utf8").trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, generated, { encoding: "utf8", mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString("hex");
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    // Still run dummy comparison to avoid trivial length short-circuit leakage
    crypto.timingSafeEqual(bufA, Buffer.alloc(bufA.length));
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signSessionToken(payload: Omit<SessionPayload, "exp">): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  if (!timingSafeEqualString(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!decoded || !decoded.uid || typeof decoded.exp !== "number" || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || "").trim();
}

export function getUsers(): ServerUserRecord[] {
  const list = readJsonStore<ServerUserRecord[]>("auth-users.json", []);
  return Array.isArray(list) ? list : [];
}

export function saveUsers(users: ServerUserRecord[]): void {
  writeJsonStore("auth-users.json", users);
}

export function toPublicUser(u: ServerUserRecord): PublicServerUser {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt,
    ...(u.updatedAt ? { updatedAt: u.updatedAt } : {}),
  };
}

export function hasClaimedAdmin(): boolean {
  return getUsers().some((u) => u.role === "admin");
}

export function normalizeLoginIdentifier(raw: string): { username: string; email: string } {
  const clean = raw.trim().toLowerCase();
  if (clean === "admin" || clean === "admin@sppd.local") {
    return { username: "admin", email: "admin@sppd.local" };
  }
  if (clean === "superadmin" || clean === "superadmin@sppd.local") {
    return { username: "superadmin", email: "superadmin@sppd.local" };
  }
  if (clean.includes("@")) {
    return { username: clean.split("@")[0], email: clean };
  }
  return { username: clean, email: `${clean}@sppd.local` };
}

export function isValidUsernameOrEmail(raw: string): boolean {
  const clean = raw.trim();
  return clean.length >= 3 && clean.length <= 100 && /^[a-zA-Z0-9_.\-@]+$/.test(clean);
}

export function sanitizeId(rawId: string): string | null {
  if (typeof rawId !== "string") return null;
  const trimmed = rawId.trim();
  if (!trimmed || trimmed.length > 128 || !/^[a-zA-Z0-9_\-]+$/.test(trimmed)) return null;
  return trimmed;
}

// Persistent JSON collections for cross-PC sync
export interface StoredTemplate {
  id: string;
  name: string;
  content: string;
  createdAt: string;
  sizeBytes?: number;
}

export function getTemplatesStore(): StoredTemplate[] {
  const list = readJsonStore<StoredTemplate[]>("templates.json", []);
  return Array.isArray(list) ? list : [];
}

export function saveTemplatesStore(items: StoredTemplate[]): void {
  writeJsonStore("templates.json", items);
}

export function getEmployeesStore(): any[] {
  const list = readJsonStore<any[]>("employees.json", []);
  return Array.isArray(list) ? list : [];
}

export function saveEmployeesStore(items: any[]): void {
  writeJsonStore("employees.json", items);
}

export function getHistoryStore(): any[] {
  const list = readJsonStore<any[]>("history.json", []);
  return Array.isArray(list) ? list : [];
}

export function saveHistoryStore(items: any[]): void {
  writeJsonStore("history.json", items);
}

export function getConfigsStore(): any[] {
  const list = readJsonStore<any[]>("configs.json", []);
  return Array.isArray(list) ? list : [];
}

export function saveConfigsStore(items: any[]): void {
  writeJsonStore("configs.json", items);
}
