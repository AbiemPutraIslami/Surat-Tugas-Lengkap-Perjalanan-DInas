import "dotenv/config";
import crypto from "crypto";
import fs from "fs";
import express, { Request, Response, NextFunction } from "express";
import path from "path";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  SessionPayload,
  UserRole,
  getEnvAdminPasscode,
  hashPassword,
  isValidUsernameOrEmail,
  normalizeLoginIdentifier,
  sanitizeId,
  signSessionToken,
  timingSafeEqualString,
  toPublicUser,
  verifyPasswordHash,
  verifySessionToken,
} from "./server-store.js";
import {
  getDatabase,
  getTursoDiagnostics,
  normalizeAccountKey,
  resetDatabaseConnection,
} from "./server-db.js";

interface AuthenticatedRequest extends Request {
  authSession?: SessionPayload;
}

interface FirebasePublicConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
  oAuthClientId?: string;
}

function getConfiguredGoogleClientId(): string {
  return (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || "").trim();
}

let cachedFirebaseConfig: FirebasePublicConfig | null | undefined;
function getFirebasePublicConfig(): FirebasePublicConfig | null {
  if (cachedFirebaseConfig !== undefined) return cachedFirebaseConfig;
  let base: FirebasePublicConfig = {};
  try {
    const cfgPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      base = JSON.parse(fs.readFileSync(cfgPath, "utf8")) as FirebasePublicConfig;
    }
  } catch {
    base = {};
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || base.projectId || "").trim();
  const apiKey = (process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || base.apiKey || "").trim();
  const firestoreDatabaseId = (
    process.env.FIREBASE_DATABASE_ID ||
    process.env.VITE_FIREBASE_DATABASE_ID ||
    base.firestoreDatabaseId ||
    ""
  ).trim();
  const oAuthClientId = (getConfiguredGoogleClientId() || base.oAuthClientId || "").trim();

  if (!projectId && !apiKey && !oAuthClientId) {
    cachedFirebaseConfig = null;
    return null;
  }

  cachedFirebaseConfig = {
    ...(projectId ? { projectId } : {}),
    ...(apiKey ? { apiKey } : {}),
    ...(firestoreDatabaseId ? { firestoreDatabaseId } : {}),
    ...(oAuthClientId ? { oAuthClientId } : {}),
  };
  return cachedFirebaseConfig;
}

const verifiedFirebaseCache = new Map<string, { session: SessionPayload; expiresAt: number }>();

async function verifyFirebaseBearerToken(idToken: string): Promise<SessionPayload | null> {
  // Firebase ID tokens are standard 3-segment JWTs
  if (idToken.split(".").length !== 3) return null;

  const cached = verifiedFirebaseCache.get(idToken);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.session;
  }

  const fbCfg = getFirebasePublicConfig();
  if (!fbCfg?.apiKey || !fbCfg?.projectId) return null;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbCfg.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) return null;
    const lookupJson = (await lookupRes.json()) as any;
    const fbUser = Array.isArray(lookupJson?.users) ? lookupJson.users[0] : null;
    if (!fbUser?.localId) return null;

    const uid = String(fbUser.localId);
    const email = typeof fbUser.email === "string" ? fbUser.email.trim() : "";
    const lowerEmail = email.toLowerCase();
    const emailVerified = Boolean(fbUser.emailVerified);

    let role: UserRole = "viewer";
    if (
      lowerEmail === "admin@sppd.local" ||
      lowerEmail === "superadmin@sppd.local" ||
      (lowerEmail === "abiemputra1@gmail.com" && emailVerified)
    ) {
      role = "admin";
    } else {
      const dbId = fbCfg.firestoreDatabaseId || "(default)";
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        fbCfg.projectId
      )}/databases/${encodeURIComponent(dbId)}/documents`;

      const fetchRoleDoc = async (docPath: string): Promise<UserRole | null> => {
        try {
          const r = await fetch(`${baseUrl}/${docPath}`, {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          if (!r.ok) return null;
          const docJson = (await r.json()) as any;
          const rawRole = docJson?.fields?.role?.stringValue;
          if (rawRole === "admin" || rawRole === "user") return rawRole;
          return null;
        } catch {
          return null;
        }
      };

      const roleFromUid = await fetchRoleDoc(`userRoles/${encodeURIComponent(uid)}`);
      if (roleFromUid) {
        role = roleFromUid;
      } else if (emailVerified && lowerEmail) {
        const allowRole = await fetchRoleDoc(`allowedEmails/${encodeURIComponent(lowerEmail)}`);
        if (allowRole) role = allowRole;
      }
    }

    const session: SessionPayload = {
      uid,
      username: email ? email.split("@")[0] : uid,
      email,
      role,
      exp: Date.now() + 5 * 60 * 1000,
    };
    if (verifiedFirebaseCache.size > 500) {
      verifiedFirebaseCache.clear();
    }
    verifiedFirebaseCache.set(idToken, { session, expiresAt: Date.now() + 3 * 60 * 1000 });
    return session;
  } catch {
    return null;
  }
}

// Simple in-memory rate limiter for auth endpoints
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function getClientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  try {
    return req.socket?.remoteAddress || req.ip || "unknown";
  } catch {
    return "unknown";
  }
}

function checkAuthRateLimit(req: Request, res: Response): boolean {
  const key = getClientIp(req);
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    authAttempts.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  entry.count += 1;
  if (entry.count > 40) {
    res.status(429).json({ error: "Terlalu banyak percobaan login. Silakan tunggu beberapa menit." });
    return false;
  }
  return true;
}

const SESSION_COOKIE_NAME = "sppd_session";

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  const proto = req.headers["x-forwarded-proto"];
  if (typeof proto === "string" && proto.split(",")[0].trim() === "https") return true;
  return Boolean(req.secure);
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = isSecureRequest(req);
  const cookieFlags = isHttps ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax";
  const maxAge = 7 * 24 * 60 * 60;
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; ${cookieFlags}; Max-Age=${maxAge}`
  );
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isSecureRequest(req);
  const cookieFlags = isHttps ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax";
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; ${cookieFlags}; Max-Age=0`
  );
}

async function resolveLiveSession(req: Request): Promise<SessionPayload | null> {
  let token = "";
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
    }
  }
  if (!token) return null;

  const decoded = verifySessionToken(token);
  if (decoded) {
    // Env admin passcode session
    if (decoded.uid === "admin-env") {
      if (!getEnvAdminPasscode()) return null;
      return { ...decoded, role: "admin" };
    }

    // Verify live user record & role in database (prevents stale privileges after revocation/deletion)
    const db = await getDatabase();
    const users = await db.listUsers();
    const liveUser = users.find((u) => u.id === decoded.uid);
    if (!liveUser) return null;

    return {
      ...decoded,
      role: liveUser.role,
      username: liveUser.username,
      email: liveUser.email,
    };
  }

  // Fallback: verify Firebase ID token if authenticated via Firebase Auth
  return await verifyFirebaseBearerToken(token);
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const session = await resolveLiveSession(req);
    if (!session) {
      return res.status(401).json({ error: "Sesi tidak valid atau telah berakhir. Silakan masuk kembali." });
    }
    req.authSession = session;
    next();
  } catch (err) {
    next(err);
  }
}

async function requireAuthorized(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const session = await resolveLiveSession(req);
    if (!session) {
      return res.status(401).json({ error: "Autentikasi diperlukan." });
    }
    if (session.role !== "admin" && session.role !== "user") {
      return res.status(403).json({ error: "Akun Anda masih menunggu persetujuan Administrator." });
    }
    req.authSession = session;
    next();
  } catch (err) {
    next(err);
  }
}

async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const session = await resolveLiveSession(req);
    if (!session) {
      return res.status(401).json({ error: "Autentikasi diperlukan." });
    }
    if (session.role !== "admin") {
      return res.status(403).json({ error: "Akses khusus Administrator." });
    }
    req.authSession = session;
    next();
  } catch (err) {
    next(err);
  }
}

function sanitizeEmployeePayload(raw: any): Record<string, string> | null {
  if (!raw || typeof raw !== "object") return null;
  const id = sanitizeId(raw.id);
  const nama = typeof raw.nama === "string" ? raw.nama.trim().slice(0, 200) : "";
  if (!id || !nama) return null;

  return {
    id,
    nama,
    nip: (typeof raw.nip === "string" ? raw.nip.trim() : "-").slice(0, 100) || "-",
    pangkat: (typeof raw.pangkat === "string" ? raw.pangkat.trim() : "-").slice(0, 100) || "-",
    golongan: (typeof raw.golongan === "string" ? raw.golongan.trim() : "-").slice(0, 100) || "-",
    jabatan: (typeof raw.jabatan === "string" ? raw.jabatan.trim() : "Staff").slice(0, 100) || "Staff",
    bidang: (typeof raw.bidang === "string" ? raw.bidang.trim() : "Sekretariat").slice(0, 100) || "Sekretariat",
  };
}

export async function createServerApp(options?: { enableFrontend?: boolean }) {
  const app = express();
  const enableFrontend =
    options?.enableFrontend ?? (!process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME);

  app.set("trust proxy", true);
  app.use((req: any, _res, next) => {
    if (req.body !== undefined && req._body === undefined) {
      req._body = true;
    }
    next();
  });
  app.use(express.json({ limit: "35mb" }));

  // Health check route
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // --- REAL-TIME SYNC HUB (SSE + Version Polling Fallback) ---
  type SyncChannel = "history" | "employees" | "configs" | "templates" | "draft" | "users" | "activity_logs";
  interface RealtimeClient {
    id: string;
    uid: string;
    emailKey: string;
    role: UserRole;
    res: Response;
  }

  const realtimeClients = new Set<RealtimeClient>();
  let globalSyncVersion = Date.now();
  const channelVersions: Record<SyncChannel, number> = {
    history: globalSyncVersion,
    employees: globalSyncVersion,
    configs: globalSyncVersion,
    templates: globalSyncVersion,
    draft: globalSyncVersion,
    users: globalSyncVersion,
    activity_logs: globalSyncVersion,
  };
  const draftVersionsByAccount = new Map<string, number>();

  function writeSseEvent(res: Response, eventName: string, data: Record<string, unknown>) {
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Connection closed; cleanup handled in close/error handlers
    }
  }

  function broadcastSync(
    channel: SyncChannel,
    options?: {
      action?: string;
      id?: string;
      actorUid?: string;
      actorEmail?: string;
      targetEmailKey?: string;
      adminOnly?: boolean;
      clientOriginId?: string;
    }
  ) {
    const version = Date.now();
    globalSyncVersion = version <= globalSyncVersion ? globalSyncVersion + 1 : version;

    if (channel === "draft" && options?.targetEmailKey) {
      draftVersionsByAccount.set(options.targetEmailKey, globalSyncVersion);
    } else {
      channelVersions[channel] = globalSyncVersion;
    }

    const payload = {
      channel,
      version: globalSyncVersion,
      action: options?.action || "update",
      id: options?.id || null,
      actorEmail: options?.actorEmail || null,
      clientOriginId: options?.clientOriginId || null,
      timestamp: new Date().toISOString(),
    };

    for (const client of realtimeClients) {
      if (options?.adminOnly && client.role !== "admin") continue;
      if (channel === "draft" && options?.targetEmailKey && client.emailKey !== options.targetEmailKey) {
        continue;
      }
      writeSseEvent(client.res, "sync", payload);
    }
  }

  async function safeGetDbInfo() {
    try {
      const db = await getDatabase();
      return await db.getInfo();
    } catch {
      return undefined;
    }
  }

  app.get("/api/sync/version", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const emailKey = normalizeAccountKey(session.email || session.username, session.uid);
    const channels: Record<string, number> = {
      history: channelVersions.history,
      employees: channelVersions.employees,
      configs: channelVersions.configs,
      templates: channelVersions.templates,
      activity_logs: channelVersions.activity_logs,
      draft: draftVersionsByAccount.get(emailKey) || 0,
    };
    if (session.role === "admin") {
      channels.users = channelVersions.users;
    }
    const dbInfo = await safeGetDbInfo();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      version: globalSyncVersion,
      channels,
      connectedClients: realtimeClients.size,
      serverTime: new Date().toISOString(),
      ...(dbInfo ? { dbInfo } : {}),
    });
  });

  app.get("/api/events", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const emailKey = normalizeAccountKey(session.email || session.username, session.uid);

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const client: RealtimeClient = {
      id: crypto.randomUUID(),
      uid: session.uid,
      emailKey,
      role: session.role,
      res,
    };
    realtimeClients.add(client);

    const heartbeat = setInterval(() => {
      try {
        res.write(`: ping ${Date.now()}\n\n`);
      } catch {
        clearInterval(heartbeat);
        realtimeClients.delete(client);
      }
    }, 20000);

    const cleanup = () => {
      clearInterval(heartbeat);
      realtimeClients.delete(client);
    };

    req.on("close", cleanup);
    res.on("close", cleanup);
    res.on("error", cleanup);

    const dbInfo = await safeGetDbInfo();
    if (res.writableEnded || res.destroyed) {
      cleanup();
      return;
    }

    writeSseEvent(res, "connected", {
      version: globalSyncVersion,
      clientId: client.id,
      user: session.email || session.username,
      channels: {
        history: channelVersions.history,
        employees: channelVersions.employees,
        configs: channelVersions.configs,
        templates: channelVersions.templates,
        activity_logs: channelVersions.activity_logs,
        draft: draftVersionsByAccount.get(emailKey) || 0,
        ...(session.role === "admin" ? { users: channelVersions.users } : {}),
      },
      connectedClients: realtimeClients.size,
      serverTime: new Date().toISOString(),
      ...(dbInfo ? { dbInfo } : {}),
    });
  });

  // --- AUTHENTICATION ROUTES ---

  app.get("/api/auth/status", async (_req, res) => {
    const db = await getDatabase();
    const hasEnvAdmin = Boolean(getEnvAdminPasscode());
    const claimed = await db.hasClaimedAdmin();
    const dbInfo = await db.getInfo();
    res.json({
      needsAdminSetup: !hasEnvAdmin && !claimed,
      hasEnvAdmin,
      ephemeralStorage: dbInfo.ephemeral,
      dbInfo,
      googleClientId: getConfiguredGoogleClientId() || undefined,
    });
  });

  app.get("/api/db/diagnostics", requireAdmin, async (_req, res) => {
    const db = await getDatabase();
    const dbInfo = await db.getInfo();
    const turso = getTursoDiagnostics();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      dbInfo,
      turso,
    });
  });

  app.post("/api/db/retry-turso", requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      resetDatabaseConnection();
      const db = await getDatabase();
      const dbInfo = await db.getInfo();
      const actor = req.authSession;
      const clientOriginId =
        typeof req.headers["x-client-id"] === "string" ? req.headers["x-client-id"] : undefined;

      if (dbInfo.engine === "turso") {
        broadcastSync("history", {
          action: "reconnect-sync",
          actorUid: actor?.uid,
          actorEmail: actor?.email,
          clientOriginId,
        });
        broadcastSync("employees", {
          action: "reconnect-sync",
          actorUid: actor?.uid,
          actorEmail: actor?.email,
          clientOriginId,
        });
        broadcastSync("configs", {
          action: "reconnect-sync",
          actorUid: actor?.uid,
          actorEmail: actor?.email,
          clientOriginId,
        });
        broadcastSync("templates", {
          action: "reconnect-sync",
          actorUid: actor?.uid,
          actorEmail: actor?.email,
          clientOriginId,
        });
      }

      return res.json({
        ok: dbInfo.engine === "turso",
        dbInfo,
        turso: getTursoDiagnostics(),
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        error: err?.message || "Gagal menyambungkan ulang ke Turso.",
        turso: getTursoDiagnostics(),
      });
    }
  });

  // First-run one-time admin claim route (locked once claimed or ADMIN_PASSCODE is configured)
  app.post("/api/auth/setup-admin", async (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;

    const db = await getDatabase();
    if (getEnvAdminPasscode() || (await db.hasClaimedAdmin())) {
      return res.status(409).json({
        error: "Akun Administrator sudah terdaftar. Silakan masuk melalui tab Masuk.",
      });
    }

    const rawUsername = typeof req.body?.username === "string" ? req.body.username : "admin";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!isValidUsernameOrEmail(rawUsername)) {
      return res.status(400).json({ error: "Format username tidak valid (minimal 3 karakter huruf/angka)." });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: "Password minimal 6 karakter dan maksimal 128 karakter." });
    }

    const { username, email } = normalizeLoginIdentifier(rawUsername);
    const now = new Date().toISOString();
    const uid = `srv-admin-${crypto.randomUUID()}`;

    const adminRecord = {
      id: uid,
      username,
      email,
      role: "admin" as UserRole,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };

    await db.upsertUser(adminRecord);

    const token = signSessionToken({
      uid,
      username,
      email,
      role: "admin",
    });
    setSessionCookie(req, res, token);

    return res.status(201).json({
      token,
      status: "authorized",
      user: {
        uid,
        username,
        email,
        displayName: username,
        role: "admin",
      },
    });
  });

  app.post("/api/auth/login", async (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;

    const rawIdentifier = typeof req.body?.username === "string" ? req.body.username : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!rawIdentifier.trim() || !password) {
      return res.status(400).json({ error: "Username / email dan password wajib diisi." });
    }

    const { username, email } = normalizeLoginIdentifier(rawIdentifier);
    const envPasscode = getEnvAdminPasscode();

    // Configured process.env.ADMIN_PASSCODE always overrides claimed fallback hash for 'admin'
    if (envPasscode && (username === "admin" || email === "admin@sppd.local")) {
      if (!timingSafeEqualString(password, envPasscode)) {
        return res.status(401).json({ error: "Username atau password salah." });
      }
      const token = signSessionToken({
        uid: "admin-env",
        username: "admin",
        email: "admin@sppd.local",
        role: "admin",
      });
      setSessionCookie(req, res, token);
      return res.json({
        token,
        status: "authorized",
        user: {
          uid: "admin-env",
          username: "admin",
          email: "admin@sppd.local",
          displayName: "Administrator",
          role: "admin",
        },
      });
    }

    const db = await getDatabase();
    const users = await db.listUsers();
    const matched = users.find(
      (u) =>
        u.username.toLowerCase() === username.toLowerCase() ||
        u.email.toLowerCase() === email.toLowerCase()
    );

    if (!matched || !verifyPasswordHash(password, matched.passwordHash)) {
      return res.status(401).json({ error: "Username / email atau password salah." });
    }

    const token = signSessionToken({
      uid: matched.id,
      username: matched.username,
      email: matched.email,
      role: matched.role,
    });
    setSessionCookie(req, res, token);

    const status = matched.role === "admin" || matched.role === "user" ? "authorized" : "pending";

    return res.json({
      token,
      status,
      user: {
        uid: matched.id,
        username: matched.username,
        email: matched.email,
        displayName: matched.username,
        role: matched.role,
      },
    });
  });

  app.post("/api/auth/register", async (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;

    const db = await getDatabase();
    if (!getEnvAdminPasscode() && !(await db.hasClaimedAdmin())) {
      return res.status(400).json({
        error: "Akun Admin pertama belum dibuat. Silakan selesaikan aktivasi Admin terlebih dahulu.",
      });
    }

    const rawIdentifier = typeof req.body?.username === "string" ? req.body.username : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!isValidUsernameOrEmail(rawIdentifier)) {
      return res.status(400).json({ error: "Format username / email tidak valid (minimal 3 karakter)." });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: "Password minimal 6 karakter dan maksimal 128 karakter." });
    }

    const { username, email } = normalizeLoginIdentifier(rawIdentifier);
    if (
      username === "admin" ||
      username === "superadmin" ||
      email === "admin@sppd.local" ||
      email === "superadmin@sppd.local"
    ) {
      return res.status(403).json({
        error: "Username 'admin' / 'superadmin' dicadangkan sistem. Gunakan username atau email pribadi Anda.",
      });
    }

    const users = await db.listUsers();
    if (
      users.some(
        (u) =>
          u.username.toLowerCase() === username.toLowerCase() ||
          u.email.toLowerCase() === email.toLowerCase()
      )
    ) {
      return res.status(409).json({ error: "Username atau email sudah terdaftar. Silakan masuk." });
    }

    const now = new Date().toISOString();
    const uid = `srv-usr-${crypto.randomUUID()}`;
    const newRecord = {
      id: uid,
      username,
      email,
      role: "viewer" as UserRole,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };

    await db.upsertUser(newRecord);
    broadcastSync("users", { action: "register", id: uid, adminOnly: true });

    const token = signSessionToken({
      uid,
      username,
      email,
      role: "viewer",
    });
    setSessionCookie(req, res, token);

    return res.status(201).json({
      token,
      status: "pending",
      user: {
        uid,
        username,
        email,
        displayName: username,
        role: "viewer",
      },
    });
  });

  app.post("/api/auth/google", async (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;

    const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
    const accessToken = typeof req.body?.accessToken === "string" ? req.body.accessToken.trim() : "";
    if (!idToken && !accessToken) {
      return res.status(400).json({ error: "Token autentikasi Google diperlukan." });
    }

    const fbCfg = getFirebasePublicConfig();
    const allowedAudiences = Array.from(
      new Set([getConfiguredGoogleClientId(), fbCfg?.oAuthClientId || ""].filter(Boolean))
    );
    if (allowedAudiences.length === 0) {
      return res.status(503).json({
        error: "Google OAuth Client ID belum dikonfigurasi pada server.",
      });
    }

    try {
      let email = "";
      let emailVerified = false;
      let displayName = "";

      if (idToken) {
        const infoRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
        );
        if (!infoRes.ok) {
          return res.status(401).json({ error: "Token ID Google tidak valid atau kedaluwarsa." });
        }
        const info = (await infoRes.json()) as any;
        const aud = typeof info.aud === "string" ? info.aud : "";
        if (!allowedAudiences.includes(aud)) {
          return res.status(401).json({
            error: "Token Google tidak sesuai dengan Client ID aplikasi ini.",
          });
        }
        email = typeof info.email === "string" ? info.email.trim().toLowerCase() : "";
        emailVerified = info.email_verified === true || info.email_verified === "true";
        displayName = typeof info.name === "string" ? info.name.trim() : "";
      } else {
        const tokenInfoRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
        );
        if (!tokenInfoRes.ok) {
          return res.status(401).json({ error: "Token akses Google tidak valid atau kedaluwarsa." });
        }
        const tokenInfo = (await tokenInfoRes.json()) as any;
        const aud = typeof tokenInfo.aud === "string" ? tokenInfo.aud : "";
        if (!allowedAudiences.includes(aud)) {
          return res.status(401).json({
            error: "Token akses Google tidak sesuai dengan Client ID aplikasi ini.",
          });
        }

        const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!userInfoRes.ok) {
          return res.status(401).json({ error: "Gagal memverifikasi profil akun Google." });
        }
        const userInfo = (await userInfoRes.json()) as any;
        email = typeof userInfo.email === "string" ? userInfo.email.trim().toLowerCase() : "";
        emailVerified = userInfo.email_verified === true;
        displayName = typeof userInfo.name === "string" ? userInfo.name.trim() : "";
      }

      if (!email || !emailVerified) {
        return res.status(403).json({
          error: "Akun Google harus memiliki email yang terverifikasi.",
        });
      }

      const db = await getDatabase();
      const isBootstrappedAdmin = email === "abiemputra1@gmail.com";
      const users = await db.listUsers();
      const existingUser = users.find((u) => u.email.toLowerCase() === email);
      const now = new Date().toISOString();

      let userRecord = existingUser || null;
      if (!userRecord) {
        userRecord = {
          id: `srv-google-${crypto.randomUUID()}`,
          username: email.split("@")[0] || "pengguna",
          email,
          role: isBootstrappedAdmin ? "admin" : "viewer",
          passwordHash: `oauth:google:${crypto.randomUUID()}`,
          createdAt: now,
          updatedAt: now,
        };
        await db.upsertUser(userRecord);
      } else if (isBootstrappedAdmin && userRecord.role !== "admin") {
        userRecord = {
          ...userRecord,
          role: "admin",
          updatedAt: now,
        };
        await db.upsertUser(userRecord);
      }

      const token = signSessionToken({
        uid: userRecord.id,
        username: userRecord.username,
        email: userRecord.email,
        role: userRecord.role,
      });
      setSessionCookie(req, res, token);

      const status =
        userRecord.role === "admin" || userRecord.role === "user" ? "authorized" : "pending";

      return res.json({
        token,
        status,
        user: {
          uid: userRecord.id,
          username: userRecord.username,
          email: userRecord.email,
          displayName: displayName || userRecord.username,
          role: userRecord.role,
        },
      });
    } catch (err) {
      console.error("[Auth Google] Verification error:", err);
      return res.status(502).json({
        error: "Gagal terhubung ke layanan verifikasi Google.",
      });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  app.get("/api/auth/me", requireAuth, async (req: AuthenticatedRequest, res) => {
    const s = req.authSession!;
    const status = s.role === "admin" || s.role === "user" ? "authorized" : "pending";
    const dbInfo = await safeGetDbInfo();
    return res.json({
      status,
      user: {
        uid: s.uid,
        username: s.username,
        email: s.email,
        displayName: s.uid === "admin-env" ? "Administrator" : s.username,
        role: s.role,
      },
      ...(dbInfo ? { dbInfo } : {}),
    });
  });

  // --- ADMIN USER MANAGEMENT ROUTES ---

  app.get("/api/auth/users", requireAdmin, async (_req, res) => {
    const db = await getDatabase();
    const users = (await db.listUsers()).map(toPublicUser);
    res.json({ users });
  });

  app.post("/api/auth/users", requireAdmin, async (req, res) => {
    const rawIdentifier = typeof req.body?.username === "string" ? req.body.username : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const roleRaw = req.body?.role === "admin" ? "admin" : "user";

    if (!isValidUsernameOrEmail(rawIdentifier)) {
      return res.status(400).json({ error: "Format username / email tidak valid (min 3 karakter)." });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: "Password minimal 6 karakter." });
    }

    const { username, email } = normalizeLoginIdentifier(rawIdentifier);
    const db = await getDatabase();
    const users = await db.listUsers();
    if (
      users.some(
        (u) =>
          u.username.toLowerCase() === username.toLowerCase() ||
          u.email.toLowerCase() === email.toLowerCase()
      )
    ) {
      return res.status(409).json({ error: "Username atau email sudah ada di daftar pengguna." });
    }

    const now = new Date().toISOString();
    const record = {
      id: `srv-usr-${crypto.randomUUID()}`,
      username,
      email,
      role: roleRaw as UserRole,
      passwordHash: hashPassword(password),
      createdAt: now,
      updatedAt: now,
    };
    await db.upsertUser(record);
    broadcastSync("users", { action: "create", id: record.id, adminOnly: true });
    return res.status(201).json({ user: toPublicUser(record) });
  });

  app.patch("/api/auth/users/:id", requireAdmin, async (req: AuthenticatedRequest, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID pengguna tidak valid." });

    const db = await getDatabase();
    const users = await db.listUsers();
    const target = users.find((u) => u.id === id);
    if (!target) return res.status(404).json({ error: "Pengguna tidak ditemukan." });

    const nextRole = req.body?.role;
    if (nextRole !== undefined) {
      if (nextRole !== "admin" && nextRole !== "user" && nextRole !== "viewer") {
        return res.status(400).json({ error: "Role tidak valid." });
      }
      if (target.id === req.authSession?.uid && nextRole !== "admin") {
        return res.status(400).json({ error: "Anda tidak dapat menurunkan role Admin milik Anda sendiri." });
      }
      target.role = nextRole;
    }

    if (typeof req.body?.password === "string" && req.body.password.length > 0) {
      if (req.body.password.length < 6 || req.body.password.length > 128) {
        return res.status(400).json({ error: "Password baru minimal 6 karakter." });
      }
      target.passwordHash = hashPassword(req.body.password);
    }

    target.updatedAt = new Date().toISOString();
    await db.upsertUser(target);
    broadcastSync("users", { action: "update", id: target.id, adminOnly: true });
    return res.json({ user: toPublicUser(target) });
  });

  app.delete("/api/auth/users/:id", requireAdmin, async (req: AuthenticatedRequest, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID pengguna tidak valid." });
    if (id === req.authSession?.uid) {
      return res.status(400).json({ error: "Tidak dapat menghapus akun yang sedang login." });
    }

    const db = await getDatabase();
    await db.deleteUser(id);
    broadcastSync("users", { action: "delete", id, adminOnly: true });
    return res.json({ deleted: true });
  });

  // --- PROTECTED TEMPLATE SYNC ROUTES ---

  app.get("/api/templates", requireAuthorized, async (_req, res) => {
    const db = await getDatabase();
    const templates = await db.listTemplates();
    const dbInfo = await db.getInfo();
    res.json({ templates, ephemeral: dbInfo.ephemeral, dbInfo });
  });

  app.post("/api/templates", requireAdmin, async (req, res) => {
    const id = sanitizeId(req.body?.id);
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 200) : "";
    const content = typeof req.body?.content === "string" ? req.body.content : "";
    const createdAt =
      typeof req.body?.createdAt === "string"
        ? req.body.createdAt.slice(0, 50)
        : new Date().toISOString();
    const sizeBytes =
      typeof req.body?.sizeBytes === "number" && req.body.sizeBytes >= 0
        ? req.body.sizeBytes
        : Math.round((content.length * 3) / 4);

    if (!id || !name || !content) {
      return res.status(400).json({ error: "Data template tidak lengkap." });
    }
    if (content.length > 34 * 1024 * 1024) {
      return res.status(413).json({ error: "Ukuran template melebihi batas 24 MB." });
    }

    const db = await getDatabase();
    const entry = { id, name, content, createdAt, sizeBytes };
    await db.upsertTemplate(entry);
    broadcastSync("templates", { action: "upsert", id, clientOriginId: String(req.headers["x-client-id"] || "") });
    res.status(201).json({ template: entry });
  });

  app.patch("/api/templates/:id", requireAdmin, async (req, res) => {
    const id = sanitizeId(req.params.id);
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 200) : "";
    if (!id || !name) {
      return res.status(400).json({ error: "ID atau nama template tidak valid." });
    }

    const db = await getDatabase();
    const updated = await db.renameTemplate(id, name);
    if (!updated) return res.status(404).json({ error: "Template tidak ditemukan." });
    broadcastSync("templates", { action: "rename", id, clientOriginId: String(req.headers["x-client-id"] || "") });
    res.json({ template: updated });
  });

  app.delete("/api/templates/:id", requireAdmin, async (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID template tidak valid." });
    const db = await getDatabase();
    await db.deleteTemplate(id);
    broadcastSync("templates", { action: "delete", id, clientOriginId: String(req.headers["x-client-id"] || "") });
    res.json({ deleted: true });
  });

  // --- PROTECTED EMPLOYEES ROUTES ---

  app.get("/api/employees", requireAuthorized, async (_req, res) => {
    const db = await getDatabase();
    const employees = await db.listEmployees();
    const dbInfo = await db.getInfo();
    res.json({ employees, ephemeral: dbInfo.ephemeral, dbInfo });
  });

  app.post("/api/employees", requireAdmin, async (req, res) => {
    const clean = sanitizeEmployeePayload(req.body);
    if (!clean) return res.status(400).json({ error: "Data pegawai tidak valid." });
    const db = await getDatabase();
    await db.upsertEmployee(clean);
    broadcastSync("employees", { action: "upsert", id: clean.id, clientOriginId: String(req.headers["x-client-id"] || "") });
    res.json({ employee: clean });
  });

  app.post("/api/employees/bulk", requireAdmin, async (req, res) => {
    const rawList = Array.isArray(req.body?.employees) ? req.body.employees : [];
    const cleaned = rawList
      .map(sanitizeEmployeePayload)
      .filter((x: Record<string, string> | null): x is Record<string, string> => Boolean(x));
    const db = await getDatabase();
    const count = await db.bulkUpsertEmployees(cleaned);
    broadcastSync("employees", { action: "bulk", clientOriginId: String(req.headers["x-client-id"] || "") });
    res.json({ count });
  });

  app.delete("/api/employees/:id", requireAdmin, async (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID pegawai tidak valid." });
    const db = await getDatabase();
    await db.deleteEmployee(id);
    broadcastSync("employees", { action: "delete", id, clientOriginId: String(req.headers["x-client-id"] || "") });
    res.json({ deleted: true });
  });

  // --- PROTECTED HISTORY & ARCHIVE DATABASE ROUTES ---

  app.get("/api/history", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const db = await getDatabase();
    const { items, deletedIds } = await db.listHistory();
    const dbInfo = await db.getInfo();
    const scope = typeof req.query.scope === "string" ? req.query.scope : "all";
    const sessionEmail = normalizeAccountKey(req.authSession?.email);
    const filtered =
      scope === "mine"
        ? items.filter(
            (h) =>
              normalizeAccountKey(h.ownerEmail || h.createdBy?.email) === sessionEmail ||
              normalizeAccountKey(h.updatedBy?.email) === sessionEmail
          )
        : items;
    res.json({
      history: filtered,
      deletedIds,
      ephemeral: dbInfo.ephemeral,
      dbInfo,
    });
  });

  app.post("/api/history", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const item = req.body;
    const id = sanitizeId(item?.id);
    if (!id || !item || typeof item !== "object") {
      return res.status(400).json({ error: "Data riwayat tidak valid." });
    }
    const db = await getDatabase();
    const session = req.authSession!;
    const savedItem = await db.upsertHistoryItem(
      { ...item, id },
      { uid: session.uid, email: session.email || session.username }
    );
    const dbInfo = await db.getInfo();
    const clientOriginId = String(req.headers["x-client-id"] || "");
    broadcastSync("history", {
      action: "upsert",
      id,
      actorUid: session.uid,
      actorEmail: session.email || session.username,
      clientOriginId,
    });
    broadcastSync("activity_logs", { action: "update", id, clientOriginId });
    res.json({ item: savedItem, dbInfo });
  });

  app.post("/api/history/sync", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const db = await getDatabase();
    const session = req.authSession!;
    const actor = { uid: session.uid, email: session.email || session.username };

    const { deletedIds } = await db.listHistory();
    const deletedSet = new Set(deletedIds);

    let syncedCount = 0;
    for (const raw of rawItems.slice(0, 200)) {
      const id = sanitizeId(raw?.id);
      if (!id || deletedSet.has(id)) continue;
      await db.upsertHistoryItem({ ...raw, id }, actor);
      syncedCount++;
    }

    if (syncedCount > 0) {
      const clientOriginId = String(req.headers["x-client-id"] || "");
      broadcastSync("history", {
        action: "sync",
        actorUid: session.uid,
        actorEmail: session.email || session.username,
        clientOriginId,
      });
      broadcastSync("activity_logs", { action: "update", clientOriginId });
    }

    const latest = await db.listHistory();
    const dbInfo = await db.getInfo();
    res.json({
      syncedCount,
      history: latest.items,
      deletedIds: latest.deletedIds,
      ephemeral: dbInfo.ephemeral,
      dbInfo,
    });
  });

  app.delete("/api/history/:id", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID riwayat tidak valid." });
    const db = await getDatabase();
    const session = req.authSession!;

    // Admins can delete any item; regular users can delete items they own/created
    if (session.role !== "admin") {
      const { items } = await db.listHistory();
      const target = items.find((h) => h.id === id);
      if (target) {
        const ownerEmail = normalizeAccountKey(target.ownerEmail || target.createdBy?.email);
        const actorEmail = normalizeAccountKey(session.email || session.username);
        if (ownerEmail && ownerEmail !== "anon" && ownerEmail !== actorEmail) {
          return res.status(403).json({
            error: "Anda hanya dapat menghapus riwayat yang dibuat oleh akun Anda sendiri.",
          });
        }
      }
    }

    await db.softDeleteHistoryItem(id, {
      uid: session.uid,
      email: session.email || session.username,
      name: session.username,
    });
    const clientOriginId = String(req.headers["x-client-id"] || "");
    broadcastSync("history", {
      action: "delete",
      id,
      actorUid: session.uid,
      actorEmail: session.email || session.username,
      clientOriginId,
    });
    broadcastSync("activity_logs", { action: "delete", id, clientOriginId });
    res.json({ deleted: true });
  });

  // --- PROTECTED ACTIVITY LOGS ROUTES ---

  app.get("/api/activity-logs", requireAuthorized, async (_req, res) => {
    const db = await getDatabase();
    const logs = await db.listActivityLogs(200);
    res.json({ logs });
  });

  // --- PROTECTED USER DRAFT ROUTES ---

  app.get("/api/draft", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const db = await getDatabase();
    const session = req.authSession!;
    const userKey = normalizeAccountKey(session.email || session.username, session.uid);
    const draft = await db.getUserDraft(userKey);
    res.json({ draft: draft?.payload || null, updatedAt: draft?.updatedAt || null });
  });

  app.put("/api/draft", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const db = await getDatabase();
    const session = req.authSession!;
    const userKey = normalizeAccountKey(session.email || session.username, session.uid);
    const payload = req.body?.draft;
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ error: "Data draf tidak valid." });
    }
    const now = new Date().toISOString();
    await db.saveUserDraft({
      userKey,
      ownerUid: session.uid,
      ownerEmail: normalizeAccountKey(session.email || session.username),
      updatedAt: now,
      payload,
    });
    broadcastSync("draft", {
      action: "update",
      targetEmailKey: userKey,
      actorUid: session.uid,
      actorEmail: session.email || session.username,
      clientOriginId: String(req.headers["x-client-id"] || ""),
    });
    res.json({ ok: true, updatedAt: now });
  });

  app.delete("/api/draft", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const db = await getDatabase();
    const session = req.authSession!;
    const userKey = normalizeAccountKey(session.email || session.username, session.uid);
    await db.deleteUserDraft(userKey);
    broadcastSync("draft", {
      action: "delete",
      targetEmailKey: userKey,
      actorUid: session.uid,
      actorEmail: session.email || session.username,
      clientOriginId: String(req.headers["x-client-id"] || ""),
    });
    res.json({ deleted: true });
  });

  // --- PROTECTED CONFIGS ROUTES ---

  app.get("/api/configs", requireAuthorized, async (_req, res) => {
    const db = await getDatabase();
    const configs = await db.listConfigs();
    const dbInfo = await db.getInfo();
    res.json({ configs, ephemeral: dbInfo.ephemeral, dbInfo });
  });

  app.post("/api/configs", requireAuthorized, async (req: AuthenticatedRequest, res) => {
    const id = sanitizeId(req.body?.id);
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 200) : "";
    const suratData = req.body?.suratData;
    if (!id || !name || !suratData || typeof suratData !== "object") {
      return res.status(400).json({ error: "Data konfigurasi tidak valid." });
    }
    const db = await getDatabase();
    const entry = {
      id,
      name,
      ownerEmail: normalizeAccountKey(req.authSession?.email || req.authSession?.username),
      suratData,
      updatedAt: new Date().toISOString(),
    };
    await db.upsertConfig(entry);
    broadcastSync("configs", {
      action: "upsert",
      id,
      actorEmail: req.authSession?.email || req.authSession?.username,
      clientOriginId: String(req.headers["x-client-id"] || ""),
    });
    res.json({ config: entry });
  });

  app.delete("/api/configs/:id", requireAuthorized, async (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID konfigurasi tidak valid." });
    const db = await getDatabase();
    await db.deleteConfig(id);
    broadcastSync("configs", {
      action: "delete",
      id,
      clientOriginId: String(req.headers["x-client-id"] || ""),
    });
    res.json({ deleted: true });
  });

  function createGeminiClient(): GoogleGenAI | null {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }

  function cleanLaporanParagraph(raw: unknown): string {
    if (typeof raw !== "string") return "";
    return raw
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/__(.*?)__/g, "$1")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^\s*[-*•]\s+/gm, "")
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function parseLaporanResponse(rawText: string): {
    hasilKunjungan: string;
    permasalahan: string;
    penyelesaian: string;
    saran: string;
  } | null {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      return null;
    }
    try {
      const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      const hasilKunjungan = cleanLaporanParagraph(parsed?.hasilKunjungan);
      const permasalahan = cleanLaporanParagraph(parsed?.permasalahan);
      const penyelesaian = cleanLaporanParagraph(parsed?.penyelesaian);
      const saran = cleanLaporanParagraph(parsed?.saran);
      if (!hasilKunjungan && !permasalahan && !penyelesaian && !saran) {
        return null;
      }
      return {
        hasilKunjungan,
        permasalahan,
        penyelesaian,
        saran,
      };
    } catch {
      return null;
    }
  }

  function formatGeminiApiError(err: any, fallbackMessage: string): { status: number; message: string } {
    const rawMsg = String(err?.message || "").trim();
    let parsedErr: any = null;
    try {
      const jsonStart = rawMsg.indexOf("{");
      if (jsonStart !== -1) {
        const obj = JSON.parse(rawMsg.slice(jsonStart));
        parsedErr = obj?.error || obj;
      }
    } catch {
      parsedErr = null;
    }

    const numericStatus =
      typeof err?.status === "number"
        ? err.status
        : typeof parsedErr?.code === "number"
        ? parsedErr.code
        : 500;
    const apiStatus = String(parsedErr?.status || "").toUpperCase();
    const apiMessage = String(parsedErr?.message || rawMsg || "").trim();
    const details = Array.isArray(parsedErr?.details) ? parsedErr.details : [];
    const reason = String(details.find((d: any) => d?.reason)?.reason || "").toUpperCase();

    if (
      reason === "CONSUMER_SUSPENDED" ||
      rawMsg.includes("CONSUMER_SUSPENDED") ||
      apiMessage.toLowerCase().includes("has been suspended")
    ) {
      return {
        status: 403,
        message:
          "Kunci Gemini API (GEMINI_API_KEY) bermasalah: project Google Cloud terkait sedang ditangguhkan (CONSUMER_SUSPENDED). Perbarui GEMINI_API_KEY dengan kunci API aktif di Settings > Secrets (atau Environment Variables di Vercel).",
      };
    }

    if (
      reason === "API_KEY_INVALID" ||
      rawMsg.includes("API_KEY_INVALID") ||
      apiMessage.toLowerCase().includes("api key not valid")
    ) {
      return {
        status: 400,
        message:
          "Kunci Gemini API (GEMINI_API_KEY) tidak valid. Periksa atau pilih kunci API yang benar di panel Settings > Secrets (atau Environment Variables di Vercel).",
      };
    }

    if (numericStatus === 403 || apiStatus === "PERMISSION_DENIED") {
      return {
        status: 403,
        message:
          "Akses Gemini API ditolak (403 PERMISSION_DENIED). Periksa kembali GEMINI_API_KEY di panel Settings > Secrets (atau Environment Variables di Vercel).",
      };
    }

    if (numericStatus === 429 || apiStatus === "RESOURCE_EXHAUSTED" || rawMsg.includes("429")) {
      return {
        status: 429,
        message:
          "Kuota Gemini API sedang terlampaui (429 RESOURCE_EXHAUSTED). Silakan coba sesaat lagi atau gunakan kunci API dengan kuota aktif di Settings > Secrets.",
      };
    }

    if (numericStatus === 404 || apiStatus === "NOT_FOUND") {
      return {
        status: 404,
        message: "Model AI tidak ditemukan atau belum didukung (404 NOT_FOUND).",
      };
    }

    const safeStatus = numericStatus >= 400 && numericStatus < 600 ? numericStatus : 500;
    const cleanText = parsedErr?.message ? String(parsedErr.message) : rawMsg;
    return {
      status: safeStatus,
      message: cleanText && !cleanText.startsWith("{") ? cleanText : fallbackMessage,
    };
  }

  async function generateContentWithRetry(
    ai: GoogleGenAI,
    params: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
    maxAttempts: number = 2
  ) {
    let lastError: any;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await ai.models.generateContent(params);
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || "");
        const status = err?.status || err?.code;
        const isTransient =
          status === 429 ||
          status === 500 ||
          status === 503 ||
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("UNAVAILABLE");
        if (!isTransient || attempt === maxAttempts) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
    throw lastError;
  }

  // AI Description Generation API Route (Server-side Gemini)
  app.post("/api/generate-description", requireAuthorized, async (req, res) => {
    try {
      const { text } = req.body;
      if (!text || typeof text !== "string") {
        return res.status(400).json({ error: "Parameter 'text' wajib diisi." });
      }

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(500).json({
          error: "GEMINI_API_KEY belum dikonfigurasi pada server.",
        });
      }

      const prompt = `Saya sedang membuat Surat Tugas perjalanan dinas. Judul singkat perjalanan dinas ini adalah: "${text.slice(0, 500)}". Tolong kembangkan judul singkat ini menjadi deskripsi "Maksud Perjalanan Dinas" yang lebih resmi, formal, dan pantas untuk dokumen pemerintahan/perusahaan. Kembalikan HANYA teks hasilnya tanpa tanda kutip, maksimal 1 kalimat panjang atau 2 kalimat singkat.`;

      const response = await generateContentWithRetry(ai, {
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const generatedText = response.text ? response.text.trim() : "";
      if (!generatedText) {
        return res.status(502).json({ error: "Model AI tidak mengembalikan teks deskripsi." });
      }
      return res.json({ result: generatedText });
    } catch (err: any) {
      console.error("Gemini Description API Error:", err);
      const formatted = formatGeminiApiError(err, "Gagal mengembangkan deskripsi perjalanan dinas.");
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Travel Visit Report Generation API Route (Server-side Gemini + Google Search Grounding)
  app.post("/api/generate-laporan", requireAuthorized, async (req, res) => {
    try {
      const body = req.body || {};
      const maksudPerjalanan =
        typeof body.maksudPerjalanan === "string" ? body.maksudPerjalanan.trim().slice(0, 1000) : "";
      const asalSurat =
        typeof body.asalSurat === "string" ? body.asalSurat.trim().slice(0, 300) : "";
      const tempat =
        typeof body.tempat === "string" ? body.tempat.trim().slice(0, 300) : "";
      const tempatTujuan =
        typeof body.tempatTujuan === "string" ? body.tempatTujuan.trim().slice(0, 200) : "";
      const tglBerangkat =
        typeof body.tglBerangkat === "string" ? body.tglBerangkat.trim().slice(0, 50) : "";
      const tglKembali =
        typeof body.tglKembali === "string" ? body.tglKembali.trim().slice(0, 50) : "";
      const durasi =
        typeof body.durasi === "number" && Number.isFinite(body.durasi) ? body.durasi : 1;
      const catatanTambahan =
        typeof body.catatanTambahan === "string" ? body.catatanTambahan.trim().slice(0, 800) : "";
      const pegawaiList = Array.isArray(body.pegawai)
        ? body.pegawai
            .slice(0, 20)
            .map((p: any) => ({
              nama: typeof p?.nama === "string" ? p.nama.trim().slice(0, 150) : "",
              jabatan: typeof p?.jabatan === "string" ? p.jabatan.trim().slice(0, 150) : "",
              bidang: typeof p?.bidang === "string" ? p.bidang.trim().slice(0, 150) : "",
            }))
            .filter((p: any) => p.nama)
        : [];

      if (!maksudPerjalanan && !tempat && !tempatTujuan) {
        return res.status(400).json({
          error: "Isi minimal Maksud Perjalanan Dinas atau Tempat Tujuan sebelum menyusun laporan otomatis.",
        });
      }

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(500).json({
          error: "GEMINI_API_KEY belum dikonfigurasi pada server. Silakan periksa pengaturan Secrets.",
        });
      }

      const pelaksanaRingkas =
        pegawaiList.length > 0
          ? pegawaiList
              .map((p: any, i: number) => `${i + 1}. ${p.nama} (${p.jabatan || "Staf"}${p.bidang ? `, ${p.bidang}` : ""})`)
              .join("; ")
          : "Tim Dinas Komunikasi dan Informatika Kabupaten Jember";

      const systemInstruction = `Anda adalah ASN/Analis Kebijakan Ahli di Dinas Komunikasi dan Informatika (Diskominfo) Kabupaten Jember yang menyusun "LAPORAN HASIL KUNJUNGAN KERJA / PERJALANAN DINAS" resmi.

ATURAN PENULISAN KETAT:
1. Gunakan Pencarian Google (googleSearch) untuk mencari acuan faktual mengenai kegiatan, instansi penyelenggara, kota tujuan, serta regulasi/kebijakan/program pemerintah terkait (seperti SPBE, Satu Data Indonesia, CSIRT/Keamanan Informasi, infrastruktur TIK, PPID, KIM, transformasi digital daerah, dsb.) agar isi laporan substantif, akurat, dan relevan dengan konteks pemerintahan Indonesia.
2. Seluruh isi keempat bagian HARUS ditulis dalam bentuk PARAGRAF NARATIF DESKRIPTIF BAHASA INDONESIA BAKU (tata naskah dinas pemerintahan).
3. DILARANG KERAS menggunakan daftar poin (bullet '-', '*', '•'), penomoran daftar ('1.', '2.'), atau sintaks Markdown ('**', '__', '#', backtick). Tulis murni sebagai paragraf kalimat utuh yang mengalir rapi. Pisahkan antar paragraf dengan baris kosong (\\n\\n) bila lebih dari 1 paragraf.
4. Jangan menuliskan kata "Hasil kunjungan:", "Permasalahan:", "Penyelesaian:", atau "Saran-saran:" di dalam nilai teks karena label tersebut sudah tercetak di template dokumen.
5. Kembalikan HANYA 1 objek JSON valid tanpa teks pengantar dan tanpa blok markdown, dengan tepat 4 properti string berikut:
{
  "hasilKunjungan": "...",
  "permasalahan": "...",
  "penyelesaian": "...",
  "saran": "..."
}
6. Panduan panjang & substansi tiap properti:
   - hasilKunjungan: 2 paragraf padat (total ~90-150 kata) menjelaskan pelaksanaan kegiatan di lokasi tujuan bersama penyelenggara, substansi materi/kebijakan/koordinasi utama yang dibahas sesuai acuan kegiatan tersebut, serta manfaat/keluaran bagi Diskominfo Kab. Jember.
   - permasalahan: 1 sampai 2 paragraf (~50-95 kata) menjelaskan kendala teknis, administratif, regulasi, SDM, atau sinkronisasi antarperangkat daerah yang teridentifikasi secara objektif dalam topik tersebut.
   - penyelesaian: 1 sampai 2 paragraf (~50-95 kata) menjelaskan langkah penyelesaian, mekanisme koordinasi, penyesuaian standar teknis/SOP, atau tindak lanjut konkret yang dirumuskan bersama.
   - saran: 1 sampai 2 paragraf (~50-95 kata) berisi rekomendasi strategis dan operasional yang konstruktif bagi pimpinan dan unit kerja terkait di Diskominfo Kabupaten Jember.`;

      const prompt = `Susun laporan perjalanan dinas resmi berdasarkan data berikut:
- Instansi Pengirim: Dinas Komunikasi dan Informatika Kabupaten Jember
- Maksud Perjalanan: ${maksudPerjalanan || "-"}
- Penyelenggara / Asal Surat: ${asalSurat || "-"}
- Tempat / Lokasi Kegiatan: ${tempat || "-"}
- Kota / Kabupaten Tujuan: ${tempatTujuan || "-"}
- Tanggal Pelaksanaan: ${tglBerangkat || "-"} s/d ${tglKembali || "-"} (${durasi} hari)
- Pelaksana Tugas: ${pelaksanaRingkas}
${catatanTambahan ? `- Catatan / Fokus Tambahan dari Pelaksana: ${catatanTambahan}` : ""}

Lakukan pencarian informasi acuan terkini terkait topik dan penyelenggara tersebut bila diperlukan, lalu kembalikan HANYA objek JSON dengan kunci "hasilKunjungan", "permasalahan", "penyelesaian", dan "saran".`;

      const response = await generateContentWithRetry(ai, {
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction,
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text || "").trim();
      const parsed = parseLaporanResponse(rawText);
      if (!parsed) {
        return res.status(502).json({
          error: "Respons AI belum sesuai format laporan terstruktur. Silakan klik Buat Otomatis kembali.",
        });
      }

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      const sourceMap = new Map<string, { title: string; uri: string }>();
      if (Array.isArray(chunks)) {
        for (const ch of chunks) {
          const uri = ch?.web?.uri;
          const title = ch?.web?.title;
          if (typeof uri === "string" && uri.startsWith("http") && !sourceMap.has(uri)) {
            sourceMap.set(uri, {
              uri,
              title: typeof title === "string" && title.trim() ? title.trim() : uri,
            });
          }
          if (sourceMap.size >= 6) break;
        }
      }

      return res.json({
        laporan: parsed,
        sources: Array.from(sourceMap.values()),
      });
    } catch (err: any) {
      console.error("Gemini Laporan API Error:", err);
      const formatted = formatGeminiApiError(err, "Gagal menyusun laporan perjalanan dinas otomatis.");
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Vite middleware for development vs Static files for standalone production (skipped on Vercel)
  if (enableFrontend) {
    if (process.env.NODE_ENV !== "production") {
      const vitePkg = "vite";
      const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), "dist");
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  return app;
}

async function startServer() {
  const app = await createServerApp({ enableFrontend: true });
  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME && process.env.DISABLE_SERVER_LISTEN !== "true") {
  startServer();
}
