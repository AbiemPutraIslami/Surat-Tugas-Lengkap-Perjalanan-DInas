import crypto from "crypto";
import express, { Request, Response, NextFunction } from "express";
import path from "path";
import { GoogleGenAI } from "@google/genai";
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
} from "./server-store";

interface AuthenticatedRequest extends Request {
  authSession?: SessionPayload;
}

// Simple in-memory rate limiter for auth endpoints
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function checkAuthRateLimit(req: Request, res: Response): boolean {
  const key = req.ip || "unknown";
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

function resolveLiveSession(req: Request): SessionPayload | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const decoded = verifySessionToken(token);
  if (!decoded) return null;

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

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = resolveLiveSession(req);
  if (!session) {
    return res.status(401).json({ error: "Sesi tidak valid atau telah berakhir. Silakan masuk kembali." });
  }
  req.authSession = session;
  next();
}

function requireAuthorized(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = resolveLiveSession(req);
  if (!session) {
    return res.status(401).json({ error: "Autentikasi diperlukan." });
  }
  if (session.role !== "admin" && session.role !== "user") {
    return res.status(403).json({ error: "Akun Anda masih menunggu persetujuan Administrator." });
  }
  req.authSession = session;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = resolveLiveSession(req);
  if (!session) {
    return res.status(401).json({ error: "Autentikasi diperlukan." });
  }
  if (session.role !== "admin") {
    return res.status(403).json({ error: "Akses khusus Administrator." });
  }
  req.authSession = session;
  next();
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

async function startServer() {
  const app = express();
  const PORT = 3000;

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
    res.json({ templates });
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
    res.json({ employees: getEmployeesStore() });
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
    res.json({ history: getHistoryStore() });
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
    res.json({ configs: getConfigsStore() });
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

  // AI Description Generation API Route (Server-side Gemini)
  app.post("/api/generate-description", requireAuthorized, async (req, res) => {
    try {
      const { text } = req.body;
      if (!text || typeof text !== "string") {
        return res.status(400).json({ error: "Parameter 'text' wajib diisi." });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "GEMINI_API_KEY belum dikonfigurasi pada server.",
          fallback: text,
        });
      }

      const ai = new GoogleGenAI({ apiKey });
      const prompt = `Saya sedang membuat Surat Tugas perjalanan dinas. Judul singkat perjalanan dinas ini adalah: "${text}". Tolong kembangkan judul singkat ini menjadi deskripsi "Maksud Perjalanan Dinas" yang lebih resmi, formal, dan pantas untuk dokumen pemerintahan/perusahaan. Kembalikan HANYA teks hasilnya tanpa tanda kutip, maksimal 1 kalimat panjang atau 2 kalimat singkat.`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });

      const generatedText = response.text ? response.text.trim() : text;
      return res.json({ result: generatedText });
    } catch (err: any) {
      console.error("Gemini API Error:", err);
      return res.status(500).json({
        error: err.message || "Gagal mengembangkan deskripsi perjalanan dinas.",
      });
    }
  });

  // Vite middleware for development vs Static files for production
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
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

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
