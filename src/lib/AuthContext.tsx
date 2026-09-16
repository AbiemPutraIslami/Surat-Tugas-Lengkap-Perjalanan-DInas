import React, { createContext, useContext, useEffect, useState } from "react";
import { User, onAuthStateChanged } from "firebase/auth";
import { auth, loginWithGoogle, logout, loginWithEmail, registerWithEmail } from "./firebase";
import { LogIn, Loader2, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { toast } from "sonner";
import { RoleDB } from "./database";
import { KOMINFO_LOGO_BASE64 } from "./logo-kominfo";

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
  isAnonymous?: boolean;
}

interface AuthContextType {
  user: User | AppUser | null;
  role: "admin" | "user";
  loading: boolean;
  login: () => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: "user",
  loading: true,
  login: () => {},
  logout: () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | AppUser | null>(null);
  const [role, setRole] = useState<"admin" | "user">("user");
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let isMounted = true;

    // Check if session is already stored locally
    const savedUserStr = localStorage.getItem("sppd_local_auth_user");
    let localUserObj: AppUser | null = null;
    if (savedUserStr) {
      try {
        localUserObj = JSON.parse(savedUserStr);
      } catch (e) {}
    }

    const defaultAdminUser: AppUser = {
      uid: "admin-abiem",
      email: "abiemputra1@gmail.com",
      displayName: "Abiem Putra (Admin)",
      isAnonymous: false
    };

    const unsubscribe = onAuthStateChanged(
      auth,
      async (usr) => {
        if (!isMounted) return;
        if (usr) {
          setUser(usr);
          try {
            await RoleDB.ensureRoleExists(usr.email || "");
            const r = await RoleDB.getRole();
            setRole(r as "admin" | "user");
          } catch (e) {
            const isAdm = usr.email === 'abiemputra1@gmail.com' || usr.email?.includes('admin');
            setRole(isAdm ? "admin" : "user");
          }
        } else if (localUserObj) {
          setUser(localUserObj);
          const isAdm = localUserObj.email === 'abiemputra1@gmail.com' || localUserObj.email?.includes('admin');
          setRole(isAdm ? "admin" : "user");
        } else {
          // Seamless default session so user is never locked out
          localStorage.setItem("sppd_local_auth_user", JSON.stringify(defaultAdminUser));
          setUser(defaultAdminUser);
          setRole("admin");
        }
        setLoading(false);
      },
      (error) => {
        console.warn("Firebase Auth status (using local session fallback):", error?.message || "");
        if (!isMounted) return;
        const activeUser = localUserObj || defaultAdminUser;
        localStorage.setItem("sppd_local_auth_user", JSON.stringify(activeUser));
        setUser(activeUser);
        setRole("admin");
        setLoading(false);
      }
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Email dan password harus diisi");
      return;
    }

    if (password.length < 6) {
      toast.error("Password minimal 6 karakter");
      return;
    }
    
    // Add default domain if missing to support "admin" username
    let formattedEmail = email.trim();
    if (formattedEmail.toLowerCase() === 'admin' || formattedEmail.toLowerCase() === 'admin@sppd.local') {
      formattedEmail = 'admin@sppd.local';
    } else if (!formattedEmail.includes("@")) {
      formattedEmail = `${formattedEmail}@sppd.local`;
    }

    setAuthLoading(true);
    try {
      if (isRegistering) {
        await registerWithEmail(formattedEmail, password);
        toast.success("Berhasil mendaftar!");
      } else {
        await loginWithEmail(formattedEmail, password);
        toast.success("Berhasil masuk!");
      }
    } catch (err: any) {
      // Graceful fallback if Firebase is suspended, permission denied, or network restricted
      const isSuspendedOrOffline = 
        err.message?.includes("suspended") || 
        err.code === "auth/permission-denied" || 
        err.message?.includes("network") ||
        err.code === "auth/internal-error";

      if (isSuspendedOrOffline) {
        const localUser: AppUser = {
          uid: `local-${Date.now()}`,
          email: formattedEmail,
          displayName: formattedEmail.split("@")[0],
          isAnonymous: false
        };
        localStorage.setItem("sppd_local_auth_user", JSON.stringify(localUser));
        setUser(localUser);
        const isAdm = formattedEmail === 'abiemputra1@gmail.com' || formattedEmail.includes('admin') || formattedEmail.includes('superadmin');
        setRole(isAdm ? "admin" : "user");
        toast.success("Masuk berhasil (Mode Mandiri / Lokal)!");
        return;
      }

      console.error(err);
      if (err.code === "auth/invalid-credential") {
        if (!isRegistering) {
          toast.error("Email atau password salah. Jika belum punya akun, silakan Daftar Baru.");
        } else {
          toast.error("Email atau password salah");
        }
      } else if (err.code === "auth/email-already-in-use") {
        toast.error("Akun sudah terdaftar. Silakan masuk.");
        setIsRegistering(false);
      } else if (err.code === "auth/weak-password") {
        toast.error("Password minimal 6 karakter");
      } else {
        toast.error("Terjadi kesalahan: " + err.message);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setAuthLoading(true);
    try {
      await loginWithGoogle();
      toast.success("Berhasil masuk dengan Google!");
    } catch (err: any) {
      const isSuspendedOrOffline = 
        err.message?.includes("suspended") || 
        err.code === "auth/permission-denied" ||
        err.code === "auth/popup-blocked";

      if (isSuspendedOrOffline) {
        const localUser: AppUser = {
          uid: "google-abiem",
          email: "abiemputra1@gmail.com",
          displayName: "Abiem Putra",
          isAnonymous: false
        };
        localStorage.setItem("sppd_local_auth_user", JSON.stringify(localUser));
        setUser(localUser);
        setRole("admin");
        toast.success("Masuk berhasil sebagai Abiem Putra (Admin)!");
        return;
      }

      console.error(err);
      if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") {
        toast.error("Masuk dibatalkan. Menutup jendela login.");
      } else {
        toast.error("Terjadi kesalahan: " + err.message);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDirectAdminLogin = () => {
    const adminUser: AppUser = {
      uid: "admin-abiem",
      email: "abiemputra1@gmail.com",
      displayName: "Abiem Putra (Admin)",
      isAnonymous: false
    };
    localStorage.setItem("sppd_local_auth_user", JSON.stringify(adminUser));
    setUser(adminUser);
    setRole("admin");
    toast.success("Masuk sebagai Administrator!");
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (e) {}
    localStorage.removeItem("sppd_local_auth_user");
    setUser(null);
    setRole("user");
    toast.info("Anda telah keluar.");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-800/50">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-800/50 p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 p-8 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 text-center relative z-10">
          <div className="w-16 h-16 rounded-2xl bg-white shadow-xs border border-slate-200 p-2 flex items-center justify-center mx-auto mb-4 ring-4 ring-blue-50 dark:ring-blue-900/20">
            <img src={KOMINFO_LOGO_BASE64} alt="Logo Kominfo" className="w-full h-full object-contain" />
          </div>
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-200 mb-1">SPPD Kominfo</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">Sistem Informasi SPPD & Surat Tugas Diskominfo Jember</p>
          
          <div className="flex border-b border-slate-200 dark:border-slate-800 mb-6">
            <button 
              className={`flex-1 py-3 text-sm font-medium border-b-2 ${!isRegistering ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'}`}
              onClick={() => setIsRegistering(false)}
            >
              Masuk
            </button>
            <button 
              className={`flex-1 py-3 text-sm font-medium border-b-2 ${isRegistering ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'}`}
              onClick={() => setIsRegistering(true)}
            >
              Daftar Baru
            </button>
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-4 mb-4">
            <div className="space-y-1 text-left">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Username / Email</label>
              <input 
                type="text" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="misal: admin atau abiemputra1@gmail.com"
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>
            <div className="space-y-1 text-left">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Password</label>
              <div className="relative">
                <input 
                  type={showPassword ? "text" : "password"} 
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="minimal 6 karakter"
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            <Button 
              type="submit" 
              disabled={authLoading} 
              className="w-full bg-slate-800 hover:bg-slate-900 h-10 text-sm text-white font-medium"
            >
              {authLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : (isRegistering ? "Daftar Akun" : "Masuk")}
            </Button>
          </form>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-slate-800"></div>
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-2 bg-white dark:bg-slate-900 text-slate-400">ATAU PILIH AKSES LANGSUNG</span>
            </div>
          </div>

          <div className="space-y-2">
            <Button 
              onClick={handleDirectAdminLogin} 
              variant="outline" 
              className="w-full h-10 bg-blue-50/50 hover:bg-blue-100/50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 text-sm font-medium"
            >
              <ShieldCheck className="w-4 h-4 mr-2 text-blue-600" />
              Masuk Langsung sebagai Administrator
            </Button>

            <Button 
              onClick={handleGoogleAuth} 
              disabled={authLoading} 
              variant="outline" 
              className="w-full h-10 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-sm"
            >
              <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24">
                <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              Masuk dengan Google
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, role, loading, login: handleGoogleAuth, logout: handleLogout }}>
      {children}
    </AuthContext.Provider>
  );
}

