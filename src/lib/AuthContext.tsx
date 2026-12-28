import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { User, onAuthStateChanged } from "firebase/auth";
import { auth, loginWithEmail, loginWithGoogle, logout, registerWithEmail } from "./firebase";
import {
  Loader2,
  Eye,
  EyeOff,
  ShieldCheck,
  Lock,
  Clock,
  RefreshCw,
  LogOut,
  AlertCircle,
  KeyRound,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui";
import { Toaster, toast } from "sonner";
import {
  RoleDB,
  clearAllLocalSessionCaches,
  isBootstrappedAdminEmail,
} from "./database";
import {
  ApiHttpError,
  DbStatusInfo,
  ServerAPI,
  setServerToken,
  setServerSessionActive,
  clearServerToken,
  hasServerToken,
  setServerUser,
  ServerUserInfo,
} from "./server-api";
import { ensureGISLoaded } from "./google-drive";
import { KOMINFO_LOGO_BASE64 } from "./logo-kominfo";
import { RealtimeSync } from "./realtime-sync";

function toFirebaseLoginEmail(rawIdentifier: string): string {
  const clean = rawIdentifier.trim().toLowerCase();
  if (clean === "admin" || clean === "admin@sppd.local") return "admin@sppd.local";
  if (clean === "superadmin" || clean === "superadmin@sppd.local") return "superadmin@sppd.local";
  if (clean.includes("@")) return clean;
  return `${clean}@sppd.local`;
}

export type AuthStatus = "loading" | "unauthenticated" | "pending" | "authorized";

export interface AppUser {
  uid: string;
  email: string | null;
  displayName?: string | null;
  username?: string;
  role?: "admin" | "user" | "viewer";
}

interface AuthContextType {
  user: AppUser | null;
  role: "admin" | "user";
  authStatus: AuthStatus;
  authMode: "server" | "firebase" | null;
  dbInfo: DbStatusInfo | null;
  loading: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: "user",
  authStatus: "loading",
  authMode: null,
  dbInfo: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [role, setRole] = useState<"admin" | "user">("user");
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");
  const [authMode, setAuthMode] = useState<"server" | "firebase" | null>(null);

  const [dbInfo, setDbInfo] = useState<DbStatusInfo | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [serverApiAvailable, setServerApiAvailable] = useState(true);
  const [serverGoogleClientId, setServerGoogleClientId] = useState<string>("");
  const [statusChecked, setStatusChecked] = useState(false);

  // Login / Register state
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [setupUsername, setSetupUsername] = useState("admin");
  const [isRegistering, setIsRegistering] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showFallbackLoginOnSetup, setShowFallbackLoginOnSetup] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showGoogleConfigHelp, setShowGoogleConfigHelp] = useState(false);

  const refreshServerAuthStatus = useCallback(async () => {
    try {
      const statusRes = await ServerAPI.getAuthStatus();
      setServerApiAvailable(true);
      setNeedsAdminSetup(Boolean(statusRes.needsAdminSetup));
      if (statusRes.dbInfo) {
        setDbInfo(statusRes.dbInfo);
      }
      if (statusRes.googleClientId) {
        setServerGoogleClientId(statusRes.googleClientId);
      }
      return true;
    } catch (err: any) {
      if (err instanceof ApiHttpError && (err.status === 404 || err.status === 405)) {
        setServerApiAvailable(false);
      } else {
        setServerApiAvailable(false);
      }
      setNeedsAdminSetup(false);
      return false;
    }
  }, []);

  const verifyFirebaseUserAccess = useCallback(async (usr: User) => {
    try {
      const access = await RoleDB.resolveUserAccess(
        usr.uid,
        usr.email || "",
        usr.emailVerified
      );
      if (access.status === "authorized") {
        setRole(access.role === "admin" ? "admin" : "user");
        setAuthStatus("authorized");
      } else {
        setRole("user");
        setAuthStatus("pending");
      }
      return access;
    } catch (err: any) {
      console.error("[Auth] Failed to resolve Firebase user access:", err);
      if (isBootstrappedAdminEmail(usr.email, usr.emailVerified)) {
        setRole("admin");
        setAuthStatus("authorized");
        return { status: "authorized" as const, role: "admin" as const };
      }
      setRole("user");
      setAuthStatus("pending");
      return { status: "pending" as const, role: "viewer" as const };
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    try {
      localStorage.removeItem("sppd_local_auth_user");
    } catch {}

    const bootstrapSession = async () => {
      const apiReachable = await refreshServerAuthStatus();
      if (apiReachable) {
        try {
          const meRes = await ServerAPI.getMe();
          if (isMounted && meRes?.user) {
            if (meRes.dbInfo) {
              setDbInfo(meRes.dbInfo);
            }
            setServerUser(meRes.user);
            setServerSessionActive(true);
            setUser({
              uid: meRes.user.uid,
              email: meRes.user.email,
              displayName: meRes.user.displayName || meRes.user.username,
              username: meRes.user.username,
              role: meRes.user.role,
            });
            setAuthMode("server");
            setRole(meRes.user.role === "admin" ? "admin" : "user");
            setAuthStatus(meRes.status === "authorized" ? "authorized" : "pending");
          }
        } catch {
          // No active HttpOnly cookie session — proceed cleanly to Firebase/unauthenticated state
        }
      }
      if (isMounted) {
        setStatusChecked(true);
      }
    };

    bootstrapSession();

    const unsubscribe = onAuthStateChanged(
      auth,
      async (usr) => {
        if (!isMounted) return;
        // If user is authenticated via server auth token/cookie, do not overwrite session with Firebase null event
        if (hasServerToken()) {
          return;
        }
        if (!usr) {
          setUser(null);
          setRole("user");
          setAuthMode(null);
          setAuthStatus("unauthenticated");
          return;
        }

        setUser({
          uid: usr.uid,
          email: usr.email,
          displayName: usr.displayName,
        });
        setAuthMode("firebase");
        setAuthStatus("loading");
        await verifyFirebaseUserAccess(usr);
      },
      (error) => {
        console.error("[Auth] Listener error:", error);
        if (!isMounted || hasServerToken()) return;
        setUser(null);
        setRole("user");
        setAuthMode(null);
        setAuthStatus("unauthenticated");
      }
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [refreshServerAuthStatus, verifyFirebaseUserAccess]);

  // Keep dbInfo synchronized whenever RealtimeSync receives live server metadata
  useEffect(() => {
    const unsubRealtime = RealtimeSync.subscribeStatus((rt) => {
      if (rt.dbInfo) {
        setDbInfo(rt.dbInfo);
      } else if ((rt.state === "live" || rt.state === "polling") && !dbInfo) {
        refreshServerAuthStatus().catch(() => {});
      }
    });
    return () => {
      unsubRealtime();
    };
  }, [dbInfo, refreshServerAuthStatus]);

  const applyServerAuthSuccess = (res: {
    token: string;
    status: "authorized" | "pending";
    user: ServerUserInfo;
  }) => {
    setServerUser(res.user);
    setServerToken(res.token);
    setUser({
      uid: res.user.uid,
      email: res.user.email,
      displayName: res.user.displayName || res.user.username,
      username: res.user.username,
      role: res.user.role,
    });
    setAuthMode("server");
    setRole(res.user.role === "admin" ? "admin" : "user");
    setAuthStatus(res.status === "authorized" ? "authorized" : "pending");
    setNeedsAdminSetup(false);
    setPassword("");
    setConfirmPassword("");
    setAuthError(null);
    if (!dbInfo) {
      refreshServerAuthStatus().catch(() => {});
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanUser = setupUsername.trim();
    if (cleanUser.length < 3) {
      const msg = "Username admin minimal 3 karakter.";
      setAuthError(msg);
      toast.error(msg);
      return;
    }
    if (password.length < 6) {
      const msg = "Password admin minimal 6 karakter.";
      setAuthError(msg);
      toast.error(msg);
      return;
    }
    if (password !== confirmPassword) {
      const msg = "Konfirmasi password tidak cocok.";
      setAuthError(msg);
      toast.error(msg);
      return;
    }

    setAuthLoading(true);
    try {
      const res = await ServerAPI.setupAdmin(cleanUser, password);
      applyServerAuthSuccess(res);
      toast.success("Akun Administrator berhasil diaktifkan!", {
        description: `Selamat datang, ${res.user.username}. Template & data pegawai kini tersinkron otomatis.`,
      });
    } catch (err: any) {
      if (err instanceof ApiHttpError && (err.status === 404 || err.status === 405)) {
        setServerApiAvailable(false);
        setNeedsAdminSetup(false);
        try {
          await registerWithEmail(toFirebaseLoginEmail(cleanUser), password);
          toast.success("Akun Administrator berhasil diaktifkan!");
          return;
        } catch (fbErr: any) {
          const msg = mapFirebaseAuthError(fbErr);
          setAuthError(msg);
          toast.error(msg);
          return;
        }
      }
      const msg = err?.message || "Gagal membuat akun Admin pertama.";
      setAuthError(msg);
      toast.error(msg);
      refreshServerAuthStatus();
    } finally {
      setAuthLoading(false);
    }
  };

  const mapFirebaseAuthError = (err: any): string => {
    const code = err?.code || "";
    switch (code) {
      case "auth/permission-denied-on-the-service":
      case "auth/operation-not-allowed":
        return "Layanan Login Google pada proyek Firebase ini diblokir / belum diaktifkan (permission-denied-on-the-service).";
      case "auth/unauthorized-domain":
        return `Domain "${typeof window !== "undefined" ? window.location.hostname : ""}" belum ditambahkan ke Authorized Domains di Firebase Console.`;
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Username / email atau password tidak sesuai.";
      case "auth/email-already-in-use":
        return "Akun sudah terdaftar. Silakan masuk melalui tab Masuk.";
      case "auth/weak-password":
        return "Password minimal 6 karakter.";
      case "auth/too-many-requests":
        return "Terlalu banyak percobaan login. Silakan tunggu beberapa saat.";
      case "auth/popup-closed-by-user":
      case "auth/cancelled-popup-request":
        return "Jendela login Google ditutup sebelum selesai.";
      case "auth/popup-blocked":
        return "Popup login diblokir oleh browser. Izinkan popup lalu coba lagi.";
      case "auth/network-request-failed":
        return "Koneksi internet bermasalah. Periksa jaringan Anda.";
      default:
        return err?.message || "Terjadi kesalahan saat proses autentikasi.";
    }
  };

  const handleServerPasswordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      const msg = "Username / email dan password wajib diisi.";
      setAuthError(msg);
      toast.error(msg);
      return;
    }

    if (password.length < 6) {
      const msg = "Password minimal 6 karakter.";
      setAuthError(msg);
      toast.error(msg);
      return;
    }

    if (
      isRegistering &&
      ["admin", "superadmin", "admin@sppd.local", "superadmin@sppd.local"].includes(
        cleanUser.toLowerCase()
      )
    ) {
      const msg =
        "Username 'admin' / 'superadmin' dicadangkan sistem. Gunakan username pribadi Anda.";
      setAuthError(msg);
      toast.error(msg);
      return;
    }

    setAuthLoading(true);
    try {
      const fbEmail = toFirebaseLoginEmail(cleanUser);

      if (isRegistering) {
        if (serverApiAvailable) {
          try {
            const res = await ServerAPI.register(cleanUser, password);
            applyServerAuthSuccess(res);
            toast.success("Akun berhasil didaftarkan! Menunggu persetujuan Admin.");
            return;
          } catch (srvErr: any) {
            const isMissingApi =
              srvErr instanceof ApiHttpError &&
              (srvErr.status === 404 || srvErr.status === 405);
            if (!isMissingApi) {
              throw srvErr;
            }
            setServerApiAvailable(false);
          }
        }

        // Fallback registration via Firebase Email/Password when /api/* is unavailable
        await registerWithEmail(fbEmail, password);
        toast.success("Akun berhasil didaftarkan! Menunggu persetujuan Admin.");
        return;
      }

      // Login flow: try Server Auth first when API is reachable
      let serverLoginError: any = null;
      if (serverApiAvailable) {
        try {
          const res = await ServerAPI.login(cleanUser, password);
          applyServerAuthSuccess(res);
          if (res.status === "authorized") {
            toast.success("Berhasil masuk ke SPPD Kominfo!");
          } else {
            toast.info("Akun Anda menunggu persetujuan Admin.");
          }
          return;
        } catch (srvErr: any) {
          serverLoginError = srvErr;
          if (srvErr instanceof ApiHttpError && (srvErr.status === 404 || srvErr.status === 405)) {
            setServerApiAvailable(false);
          } else if (srvErr instanceof ApiHttpError && srvErr.status === 429) {
            throw srvErr;
          }
        }
      }

      // Fallback login via Firebase Email/Password (covers Vercel static/cold deployments or existing Firebase users)
      try {
        await loginWithEmail(fbEmail, password);
        setPassword("");
        setConfirmPassword("");
        setAuthError(null);
        toast.success("Berhasil masuk ke SPPD Kominfo!");
        return;
      } catch (fbErr: any) {
        const isMissingServerApi =
          !serverApiAvailable ||
          (serverLoginError instanceof ApiHttpError &&
            (serverLoginError.status === 404 || serverLoginError.status === 405));

        if (
          isMissingServerApi &&
          (fbErr?.code === "auth/permission-denied-on-the-service" ||
            fbErr?.code === "auth/operation-not-allowed")
        ) {
          throw new Error(
            "Server API login (/api/auth/login) tidak ditemukan di hosting ini dan Email/Password Firebase belum aktif. Silakan deploy ulang Vercel terbaru atau aktifkan Login Google/Email di Firebase Console."
          );
        }

        if (
          serverLoginError &&
          !(
            serverLoginError instanceof ApiHttpError &&
            (serverLoginError.status === 404 || serverLoginError.status === 405)
          ) &&
          (fbErr?.code === "auth/permission-denied-on-the-service" ||
            fbErr?.code === "auth/operation-not-allowed")
        ) {
          throw serverLoginError;
        }

        throw new Error(mapFirebaseAuthError(fbErr));
      }
    } catch (err: any) {
      const msg = err?.message || "Username atau password tidak sesuai.";
      setAuthError(msg);
      toast.error(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setAuthError(null);
    setShowGoogleConfigHelp(false);
    setAuthLoading(true);

    const configuredGoogleClientId = (
      ((import.meta as any).env?.VITE_GOOGLE_CLIENT_ID as string) ||
      serverGoogleClientId ||
      ""
    ).trim();

    try {
      // 1. Direct Google OAuth via Google Identity Services + Backend /api/auth/google
      if (configuredGoogleClientId && serverApiAvailable) {
        const loaded = await ensureGISLoaded();
        if (!loaded || !window.google?.accounts?.oauth2) {
          throw new Error("Skrip Google Sign-In belum termuat. Periksa koneksi internet lalu muat ulang halaman.");
        }

        const accessToken = await new Promise<string>((resolve, reject) => {
          const client = window.google!.accounts.oauth2.initTokenClient({
            client_id: configuredGoogleClientId,
            scope: "openid email profile",
            callback: (response) => {
              if (response.error || !response.access_token) {
                reject(new Error(response.error || "Login Google dibatalkan."));
                return;
              }
              resolve(response.access_token);
            },
            error_callback: (err: any) => {
              reject(new Error(err?.message || err?.type || "Popup login Google diblokir atau ditutup."));
            },
          });
          client.requestAccessToken({ prompt: "select_account" });
        });

        const res = await ServerAPI.loginWithGoogleToken({ accessToken });
        applyServerAuthSuccess(res);
        if (res.status === "authorized") {
          toast.success("Berhasil masuk dengan Google!");
        } else {
          toast.info("Akun Google terdaftar dan menunggu persetujuan Admin.");
        }
        return;
      }

      // 2. Firebase Google Sign-In
      await loginWithGoogle();
      toast.success("Autentikasi Google berhasil!");
    } catch (err: any) {
      const code = err?.code || "";
      const rawMsg = String(err?.message || "");
      if (
        code === "auth/permission-denied-on-the-service" ||
        code === "auth/operation-not-allowed" ||
        code === "auth/unauthorized-domain" ||
        /origin_mismatch|redirect_uri_mismatch|invalid_client|Client ID|idpiframe/i.test(rawMsg)
      ) {
        setShowGoogleConfigHelp(true);
      }
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      toast.error(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCheckApproval = async () => {
    setCheckingAccess(true);
    try {
      if (hasServerToken()) {
        const res = await ServerAPI.getMe();
        setServerUser(res.user);
        setUser({
          uid: res.user.uid,
          email: res.user.email,
          displayName: res.user.displayName || res.user.username,
          username: res.user.username,
          role: res.user.role,
        });
        if (res.status === "authorized") {
          setRole(res.user.role === "admin" ? "admin" : "user");
          setAuthStatus("authorized");
          toast.success("Akses disetujui! Selamat datang di SPPD Kominfo.");
        } else {
          toast.info("Akun Anda masih menunggu persetujuan Admin.");
        }
      } else if (auth.currentUser) {
        const res = await verifyFirebaseUserAccess(auth.currentUser);
        if (res.status === "authorized") {
          toast.success("Akses disetujui! Selamat datang di SPPD Kominfo.");
        } else {
          toast.info("Akun Anda masih menunggu persetujuan Admin.");
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Gagal memeriksa status akun.");
    } finally {
      setCheckingAccess(false);
    }
  };

  const handleLogout = async () => {
    try {
      await ServerAPI.logout();
    } catch {}
    clearServerToken();
    try {
      await logout();
    } catch {}
    await clearAllLocalSessionCaches();
    setUser(null);
    setRole("user");
    setAuthMode(null);
    setAuthStatus("unauthenticated");
    setAuthError(null);
    setPassword("");
    setConfirmPassword("");
    await refreshServerAuthStatus();
    toast.info("Anda telah keluar dan cache sesi perangkat telah dibersihkan.");
  };

  const loading = authStatus === "loading" || !statusChecked;

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        authStatus,
        authMode,
        dbInfo,
        loading,
        login: handleGoogleAuth,
        logout: handleLogout,
      }}
    >
      <Toaster position="top-right" richColors closeButton />

      {loading && (
        <div className="min-h-screen civic-portal-bg flex flex-col items-center justify-center gap-3 p-4">
          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200/90 shadow-sm flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          </div>
          <p className="text-xs font-semibold text-slate-600">
            Memverifikasi sesi keamanan &amp; akses akun...
          </p>
        </div>
      )}

      {!loading && authStatus === "unauthenticated" && (
        <div className="min-h-screen civic-portal-bg flex flex-col items-center justify-center overflow-y-auto py-8 px-4">
          <div className="my-auto max-w-md w-full bg-white rounded-2xl shadow-xl shadow-slate-900/[0.06] border border-slate-200/90 overflow-hidden text-center relative z-10">
            <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-blue-500 to-emerald-500" />
            <div className="p-6 sm:p-8">
              <div className="w-16 h-16 rounded-2xl bg-white shadow-xs border border-slate-200 p-2 flex items-center justify-center mx-auto mb-4 ring-4 ring-blue-50/90">
                <img
                  src={KOMINFO_LOGO_BASE64}
                  alt="Logo Kominfo"
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 rounded-full">
                  <Lock className="w-3 h-3" />
                  <span>Akses Terbatas &amp; Privat</span>
                </div>
                {dbInfo?.persistent && (
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>
                      {dbInfo.engine === "turso"
                        ? "Turso Cloud Siap"
                        : dbInfo.engine === "upstash"
                        ? "Cloud Sync Siap"
                        : dbInfo.engine === "firestore-admin"
                        ? "Firestore Siap"
                        : dbInfo.engine === "json"
                        ? "File Server Siap"
                        : "SQLite Server Siap"}
                    </span>
                  </div>
                )}
              </div>

              <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-slate-900 mb-1">SPPD Kominfo</h1>
              <p className="text-xs text-slate-500 mb-6">
                Sistem Informasi SPPD &amp; Surat Tugas Diskominfo Kab. Jember
              </p>

              {authError && (
                <div role="alert" className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-left space-y-2 text-xs text-red-700 leading-relaxed">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                  {showGoogleConfigHelp && (
                    <div className="pt-2 border-t border-red-200/80 text-[11px] text-red-800 space-y-1">
                      <div className="font-semibold">Cara mengaktifkan Login Google:</div>
                      <p>
                        1. Buat OAuth Client ID Web (Google Cloud Console) atau proyek Firebase Anda sendiri dengan provider <strong>Google</strong> aktif dan tambahkan domain{" "}
                        <code className="bg-red-100 px-1 rounded">
                          {typeof window !== "undefined" ? window.location.origin : ""}
                        </code>{" "}
                        ke Authorized Origins / Domains.
                      </p>
                      <p>
                        2. Tambahkan Environment Variable{" "}
                        <code className="bg-red-100 px-1 rounded">VITE_GOOGLE_CLIENT_ID</code> &amp;{" "}
                        <code className="bg-red-100 px-1 rounded">GOOGLE_CLIENT_ID</code> (atau{" "}
                        <code className="bg-red-100 px-1 rounded">VITE_FIREBASE_*</code>) di pengaturan secrets lalu muat ulang.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {needsAdminSetup && !showFallbackLoginOnSetup ? (
                <div className="text-left space-y-4">
                  <div className="p-3.5 rounded-xl bg-blue-50/80 border border-blue-200 text-xs text-slate-700 leading-relaxed flex items-start gap-2.5">
                    <KeyRound className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-blue-900 mb-0.5">
                        Aktivasi Akun Admin Pertama
                      </div>
                      Buat username dan password Administrator utama untuk mengunci aplikasi ini dan mengaktifkan sinkronisasi template lintas PC.
                    </div>
                  </div>

                  <form onSubmit={handleSetupAdmin} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label htmlFor="setup-admin-username" className="text-xs font-semibold text-slate-700">
                        Username Admin
                      </label>
                      <input
                        id="setup-admin-username"
                        type="text"
                        autoComplete="username"
                        value={setupUsername}
                        onChange={(e) => setSetupUsername(e.target.value)}
                        placeholder="admin"
                        className="w-full h-10 px-3 bg-white border border-slate-300/90 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 text-sm text-slate-900 transition-colors"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="setup-admin-password" className="text-xs font-semibold text-slate-700">
                        Password Baru
                      </label>
                      <div className="relative">
                        <input
                          id="setup-admin-password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full h-10 px-3 bg-white border border-slate-300/90 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 pr-10 text-sm text-slate-900 transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                          className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 focus:outline-none cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="setup-admin-confirm" className="text-xs font-semibold text-slate-700">
                        Ulangi Password
                      </label>
                      <input
                        id="setup-admin-confirm"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ketik ulang password"
                        className="w-full h-10 px-3 bg-white border border-slate-300/90 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 text-sm text-slate-900 transition-colors"
                      />
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      disabled={authLoading}
                      className="w-full h-10 text-sm font-semibold gap-2"
                    >
                      {authLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <UserCheck className="w-4 h-4" />
                      )}
                      <span>Buat Akun Admin &amp; Masuk</span>
                    </Button>
                  </form>

                  <div className="relative my-3">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-slate-200" />
                    </div>
                    <div className="relative flex justify-center text-[10px] font-bold uppercase tracking-wider">
                      <span className="bg-white px-2.5 text-slate-400">
                        Atau Masuk Dengan Google
                      </span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGoogleAuth}
                    disabled={authLoading}
                    className="w-full h-10 text-xs font-semibold gap-2"
                  >
                    <span className="w-4 h-4 rounded-full bg-white flex items-center justify-center shrink-0">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    </span>
                    <span>Masuk dengan Google</span>
                  </Button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowFallbackLoginOnSetup(true);
                      setAuthError(null);
                    }}
                    className="w-full text-center text-xs text-slate-500 hover:text-slate-800 pt-1 cursor-pointer"
                  >
                    Sudah ada akun? Masuk dengan Username / Password
                  </button>
                </div>
              ) : (
                <div>
                  <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl mb-5 border border-slate-200/70">
                    <button
                      type="button"
                      className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                        !isRegistering
                          ? "bg-white text-blue-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                      onClick={() => {
                        setIsRegistering(false);
                        setAuthError(null);
                      }}
                    >
                      Masuk
                    </button>
                    <button
                      type="button"
                      className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                        isRegistering
                          ? "bg-white text-blue-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                      onClick={() => {
                        setIsRegistering(true);
                        setAuthError(null);
                      }}
                    >
                      Daftar Akun Baru
                    </button>
                  </div>

                  <form onSubmit={handleServerPasswordAuth} className="space-y-3.5 text-left">
                    <div className="space-y-1.5">
                      <label htmlFor="auth-username" className="text-xs font-semibold text-slate-700">
                        Username / Email
                      </label>
                      <input
                        id="auth-username"
                        type="text"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={isRegistering ? "nama_pegawai" : "admin atau username Anda"}
                        className="w-full h-10 px-3 bg-white border border-slate-300/90 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 text-sm text-slate-900 transition-colors"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="auth-password" className="text-xs font-semibold text-slate-700">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          id="auth-password"
                          type={showPassword ? "text" : "password"}
                          autoComplete={isRegistering ? "new-password" : "current-password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full h-10 px-3 bg-white border border-slate-300/90 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 pr-10 text-sm text-slate-900 transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                          className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 focus:outline-none cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isRegistering && (
                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 leading-relaxed">
                        Akun baru memerlukan persetujuan Administrator di menu Manajemen Pengguna sebelum dapat mengakses data pegawai &amp; dokumen SPPD.
                      </p>
                    )}

                    <Button
                      type="submit"
                      variant="primary"
                      disabled={authLoading}
                      className="w-full h-10 text-sm font-semibold"
                    >
                      {authLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                      ) : isRegistering ? (
                        "Daftar Akun"
                      ) : (
                        "Masuk"
                      )}
                    </Button>
                  </form>

                  {needsAdminSetup && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowFallbackLoginOnSetup(false);
                        setAuthError(null);
                      }}
                      className="mt-3 w-full text-center text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      Kembali ke Aktivasi Admin Pertama
                    </button>
                  )}

                  <div className="relative my-5">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-slate-200" />
                    </div>
                    <div className="relative flex justify-center text-[10px] font-bold uppercase tracking-wider">
                      <span className="bg-white px-2.5 text-slate-400">
                        Atau Masuk Dengan Google
                      </span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGoogleAuth}
                    disabled={authLoading}
                    className="w-full h-10 text-xs font-semibold gap-2"
                  >
                    <span className="w-4 h-4 rounded-full bg-white flex items-center justify-center shrink-0">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                    </span>
                    <span>Masuk dengan Google</span>
                  </Button>
                </div>
              )}

              <p className="mt-6 text-[11px] text-slate-400 leading-relaxed">
                Template dokumen Word, riwayat surat, dan database pegawai tersinkron aman melalui akun yang telah diotorisasi di semua laptop/PC.
              </p>
            </div>
          </div>
        </div>
      )}

      {!loading && authStatus === "pending" && user && (
        <div className="min-h-screen civic-portal-bg flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-xl shadow-slate-900/[0.06] border border-slate-200/90 overflow-hidden text-center">
            <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 to-orange-500" />
            <div className="p-7 sm:p-8 space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
                <Clock className="w-7 h-7 text-amber-600" />
              </div>

              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Verifikasi Privasi Data</span>
                </div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  Menunggu Persetujuan Admin
                </h1>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Akun Anda sudah terdaftar, namun belum mendapatkan izin untuk mengakses database pegawai dan dokumen SPPD Diskominfo.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-left space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Akun Login Saat Ini
                </div>
                <div className="text-sm font-semibold text-slate-800 break-all">
                  {user.username || user.email || user.uid}
                </div>
                <div className="text-[11px] text-slate-500 pt-1">
                  Hubungi Administrator untuk menyetujui akun Anda melalui menu{" "}
                  <span className="font-semibold text-slate-700">Manajemen Pengguna</span>.
                </div>
              </div>

              <div className="space-y-2.5">
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleCheckApproval}
                  disabled={checkingAccess}
                  className="w-full h-10 text-sm font-semibold gap-2"
                >
                  {checkingAccess ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>Periksa Status Persetujuan</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleLogout}
                  className="w-full h-10 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-sm font-medium gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Keluar / Ganti Akun</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {!loading && authStatus === "authorized" && children}
    </AuthContext.Provider>
  );
}
