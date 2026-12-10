import crypto from "crypto";
import fs from "fs";
import express, { Request, Response, NextFunction } from "express";
import path from "path";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  SessionPayload,
  UserRole,
  getConfigsStore,
  getEmployeesStore,
  getEnvAdminPasscode,
  getHistoryStore,
  getTemplatesStore,
  getUsers,
  hasClaimedAdmin,
  hashPassword,
  isEphemeralStorage,
  isValidUsernameOrEmail,
  normalizeLoginIdentifier,
  sanitizeId,
  saveConfigsStore,
  saveEmployeesStore,
  saveHistoryStore,
  saveTemplatesStore,
  saveUsers,
  signSessionToken,
  timingSafeEqualString,
  toPublicUser,
  verifyPasswordHash,
  verifySessionToken,
} from "./server-store.js";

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

async function resolveLiveSession(req: Request): Promise<SessionPayload | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const decoded = verifySessionToken(token);
  if (decoded) {
    // Env admin passcode session
    if (decoded.uid === "admin-env") {
      if (!getEnvAdminPasscode()) return null;
      return { ...decoded, role: "admin" };
    }

    // Verify live user record & role in server store (prevents stale privileges after revocation/deletion)
    const users = getUsers();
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

  // --- AUTHENTICATION ROUTES ---

  app.get("/api/auth/status", (_req, res) => {
    const hasEnvAdmin = Boolean(getEnvAdminPasscode());
    const claimed = hasClaimedAdmin();
    res.json({
      needsAdminSetup: !hasEnvAdmin && !claimed,
      hasEnvAdmin,
      ephemeralStorage: isEphemeralStorage(),
      googleClientId: getConfiguredGoogleClientId() || undefined,
    });
  });

  // First-run one-time admin claim route (locked once claimed or ADMIN_PASSCODE is configured)
  app.post("/api/auth/setup-admin", (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;

    if (getEnvAdminPasscode() || hasClaimedAdmin()) {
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

    const users = getUsers();
    users.push(adminRecord);
    saveUsers(users);

    const token = signSessionToken({
      uid,
      username,
      email,
      role: "admin",
    });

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

  app.post("/api/auth/login", (req, res) => {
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

    const users = getUsers();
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

  app.post("/api/auth/register", (req, res) => {
    if (!checkAuthRateLimit(req, res)) return;

    if (!getEnvAdminPasscode() && !hasClaimedAdmin()) {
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

    const users = getUsers();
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

    users.push(newRecord);
    saveUsers(users);

    const token = signSessionToken({
      uid,
      username,
      email,
      role: "viewer",
    });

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

      const isBootstrappedAdmin = email === "abiemputra1@gmail.com";
      const users = getUsers();
      const idx = users.findIndex((u) => u.email.toLowerCase() === email);
      const now = new Date().toISOString();

      let userRecord = idx >= 0 ? users[idx] : null;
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
        users.push(userRecord);
        saveUsers(users);
      } else if (isBootstrappedAdmin && userRecord.role !== "admin") {
        userRecord = {
          ...userRecord,
          role: "admin",
          updatedAt: now,
        };
        users[idx] = userRecord;
        saveUsers(users);
      }

      const token = signSessionToken({
        uid: userRecord.id,
        username: userRecord.username,
        email: userRecord.email,
        role: userRecord.role,
      });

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

  app.get("/api/auth/me", requireAuth, (req: AuthenticatedRequest, res) => {
    const s = req.authSession!;
    const status = s.role === "admin" || s.role === "user" ? "authorized" : "pending";
    return res.json({
      status,
      user: {
        uid: s.uid,
        username: s.username,
        email: s.email,
        displayName: s.username,
        role: s.role,
      },
    });
  });

  // --- ADMIN USER MANAGEMENT ROUTES ---

  app.get("/api/auth/users", requireAdmin, (_req, res) => {
    const users = getUsers().map(toPublicUser);
    res.json({ users });
  });

  app.post("/api/auth/users", requireAdmin, (req, res) => {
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
    const users = getUsers();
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
    users.push(record);
    saveUsers(users);
    return res.status(201).json({ user: toPublicUser(record) });
  });

  app.patch("/api/auth/users/:id", requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID pengguna tidak valid." });

    const users = getUsers();
    const idx = users.findIndex((u) => u.id === id);
    if (idx === -1) return res.status(404).json({ error: "Pengguna tidak ditemukan." });

    const target = users[idx];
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
    users[idx] = target;
    saveUsers(users);
    return res.json({ user: toPublicUser(target) });
  });

  app.delete("/api/auth/users/:id", requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID pengguna tidak valid." });
    if (id === req.authSession?.uid) {
      return res.status(400).json({ error: "Tidak dapat menghapus akun yang sedang login." });
    }

    const users = getUsers();
    const filtered = users.filter((u) => u.id !== id);
    saveUsers(filtered);
    return res.json({ deleted: true });
  });

  // --- PROTECTED TEMPLATE SYNC ROUTES ---

  app.get("/api/templates", requireAuthorized, (_req, res) => {
    const templates = getTemplatesStore();
    res.json({ templates, ephemeral: isEphemeralStorage() });
  });

  app.post("/api/templates", requireAdmin, (req, res) => {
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

    const list = getTemplatesStore();
    const entry = { id, name, content, createdAt, sizeBytes };
    const idx = list.findIndex((t) => t.id === id);
    if (idx >= 0) {
      list[idx] = entry;
    } else {
      list.unshift(entry);
    }
    saveTemplatesStore(list);
    res.status(201).json({ template: entry });
  });

  app.patch("/api/templates/:id", requireAdmin, (req, res) => {
    const id = sanitizeId(req.params.id);
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 200) : "";
    if (!id || !name) {
      return res.status(400).json({ error: "ID atau nama template tidak valid." });
    }

    const list = getTemplatesStore();
    const idx = list.findIndex((t) => t.id === id);
    if (idx === -1) return res.status(404).json({ error: "Template tidak ditemukan." });
    list[idx] = { ...list[idx], name };
    saveTemplatesStore(list);
    res.json({ template: list[idx] });
  });

  app.delete("/api/templates/:id", requireAdmin, (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID template tidak valid." });
    const list = getTemplatesStore().filter((t) => t.id !== id);
    saveTemplatesStore(list);
    res.json({ deleted: true });
  });

  // --- PROTECTED EMPLOYEES ROUTES ---

  app.get("/api/employees", requireAuthorized, (_req, res) => {
    res.json({ employees: getEmployeesStore(), ephemeral: isEphemeralStorage() });
  });

  app.post("/api/employees", requireAdmin, (req, res) => {
    const clean = sanitizeEmployeePayload(req.body);
    if (!clean) return res.status(400).json({ error: "Data pegawai tidak valid." });
    const list = getEmployeesStore();
    const idx = list.findIndex((e) => e.id === clean.id);
    if (idx >= 0) {
      list[idx] = clean;
    } else {
      list.unshift(clean);
    }
    saveEmployeesStore(list);
    res.json({ employee: clean });
  });

  app.post("/api/employees/bulk", requireAdmin, (req, res) => {
    const rawList = Array.isArray(req.body?.employees) ? req.body.employees : [];
    const current = getEmployeesStore();
    const map = new Map<string, any>();
    for (const emp of current) {
      if (emp?.id) map.set(emp.id, emp);
    }
    for (const raw of rawList) {
      const clean = sanitizeEmployeePayload(raw);
      if (clean) map.set(clean.id, clean);
    }
    const merged = Array.from(map.values());
    saveEmployeesStore(merged);
    res.json({ count: merged.length });
  });

  app.delete("/api/employees/:id", requireAdmin, (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID pegawai tidak valid." });
    const filtered = getEmployeesStore().filter((e) => e.id !== id);
    saveEmployeesStore(filtered);
    res.json({ deleted: true });
  });

  // --- PROTECTED HISTORY ROUTES ---

  app.get("/api/history", requireAuthorized, (_req, res) => {
    res.json({ history: getHistoryStore(), ephemeral: isEphemeralStorage() });
  });

  app.post("/api/history", requireAuthorized, (req, res) => {
    const item = req.body;
    const id = sanitizeId(item?.id);
    if (!id || !item || typeof item !== "object") {
      return res.status(400).json({ error: "Data riwayat tidak valid." });
    }
    const list = getHistoryStore();
    const idx = list.findIndex((h) => h.id === id);
    const savedItem = { ...item, id };
    if (idx >= 0) {
      list[idx] = savedItem;
    } else {
      list.unshift(savedItem);
    }
    saveHistoryStore(list);
    res.json({ item: savedItem });
  });

  app.delete("/api/history/:id", requireAdmin, (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID riwayat tidak valid." });
    const filtered = getHistoryStore().filter((h) => h.id !== id);
    saveHistoryStore(filtered);
    res.json({ deleted: true });
  });

  // --- PROTECTED CONFIGS ROUTES ---

  app.get("/api/configs", requireAuthorized, (_req, res) => {
    res.json({ configs: getConfigsStore(), ephemeral: isEphemeralStorage() });
  });

  app.post("/api/configs", requireAuthorized, (req, res) => {
    const id = sanitizeId(req.body?.id);
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 200) : "";
    const suratData = req.body?.suratData;
    if (!id || !name || !suratData || typeof suratData !== "object") {
      return res.status(400).json({ error: "Data konfigurasi tidak valid." });
    }
    const list = getConfigsStore();
    const entry = { id, name, suratData };
    const idx = list.findIndex((c) => c.id === id);
    if (idx >= 0) {
      list[idx] = entry;
    } else {
      list.unshift(entry);
    }
    saveConfigsStore(list);
    res.json({ config: entry });
  });

  app.delete("/api/configs/:id", requireAuthorized, (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID konfigurasi tidak valid." });
    const filtered = getConfigsStore().filter((c) => c.id !== id);
    saveConfigsStore(filtered);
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
