import React, { useEffect, useState, useCallback } from "react";
import { RoleDB, AllowedEmailEntry } from "@/lib/database";
import { ServerAPI, hasServerToken } from "@/lib/server-api";
import { RealtimeSync } from "@/lib/realtime-sync";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Input,
  Label,
} from "@/components/ui";
import { toast } from "sonner";
import {
  Loader2,
  Trash2,
  UserPlus,
  ShieldCheck,
  Clock,
  CheckCircle2,
  MailCheck,
  KeyRound,
  Eye,
  EyeOff,
} from "lucide-react";

export function TabManajemenUser({ currentUserEmail }: { currentUserEmail?: string }) {
  const isServerAuth = hasServerToken();

  const [users, setUsers] = useState<any[]>([]);
  const [allowedEmails, setAllowedEmails] = useState<AllowedEmailEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);

  // Server auth user creation form
  const [newUsername, setNewUsername] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [newUserRole, setNewUserRole] = useState<"user" | "admin">("user");
  const [creatingUser, setCreatingUser] = useState(false);

  // Server auth reset password dialog
  const [resetTarget, setResetTarget] = useState<{ id: string; label: string } | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  // Firebase mode email allowlist form
  const [newAllowedEmail, setNewAllowedEmail] = useState("");
  const [newAllowedRole, setNewAllowedRole] = useState<"user" | "admin">("user");
  const [addingEmail, setAddingEmail] = useState(false);

  const loadServerUsers = useCallback(async () => {
    try {
      const res = await ServerAPI.listUsers();
      setUsers(Array.isArray(res.users) ? res.users : []);
    } catch (e: any) {
      toast.error("Gagal memuat daftar pengguna", {
        description: e?.message,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isServerAuth) {
      loadServerUsers();
      const unsubRealtime = RealtimeSync.subscribe("users", () => {
        loadServerUsers();
      });
      return () => {
        unsubRealtime();
      };
    }

    const unsubRoles = RoleDB.subscribeAll((data) => {
      setUsers(data);
      setLoading(false);
    });
    const unsubAllowed = RoleDB.subscribeAllowedEmails((data) => {
      setAllowedEmails(data);
    });
    return () => {
      unsubRoles();
      unsubAllowed();
    };
  }, [isServerAuth, loadServerUsers]);

  const handleCreateServerUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = newUsername.trim();
    if (cleanUser.length < 3) {
      toast.error("Username minimal 3 karakter.");
      return;
    }
    if (newUserPassword.length < 6) {
      toast.error("Password minimal 6 karakter.");
      return;
    }

    setCreatingUser(true);
    try {
      const res = await ServerAPI.createUser(cleanUser, newUserPassword, newUserRole);
      setNewUsername("");
      setNewUserPassword("");
      setNewUserRole("user");
      await loadServerUsers();
      toast.success("Akun pegawai berhasil dibuat!", {
        description: `Username "${res.user.username}" (${res.user.role === "admin" ? "Admin" : "User"}) siap digunakan untuk login.`,
      });
    } catch (err: any) {
      toast.error("Gagal membuat akun pegawai", {
        description: err?.message,
      });
    } finally {
      setCreatingUser(false);
    }
  };

  const handleRoleChange = async (userId: string, label: string, newRole: string) => {
    try {
      if (isServerAuth) {
        await ServerAPI.updateUser(userId, { role: newRole as any });
        await loadServerUsers();
      } else {
        await RoleDB.updateRole(userId, label, newRole);
      }
      toast.success(
        newRole === "viewer"
          ? `Akses ${label} dikembalikan ke status menunggu.`
          : `Role ${label} diperbarui menjadi ${newRole === "admin" ? "Admin" : "User"}!`
      );
    } catch (e: any) {
      toast.error("Gagal memperbarui role pengguna", {
        description: e?.message || "Periksa koneksi atau hak akses Admin Anda.",
      });
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPasswordValue.length < 6) {
      toast.error("Password baru minimal 6 karakter.");
      return;
    }
    setResettingPassword(true);
    try {
      await ServerAPI.updateUser(resetTarget.id, { password: resetPasswordValue });
      toast.success(`Password untuk ${resetTarget.label} berhasil diperbarui!`);
      setResetTarget(null);
      setResetPasswordValue("");
      setShowResetPassword(false);
    } catch (err: any) {
      toast.error("Gagal mereset password", {
        description: err?.message,
      });
    } finally {
      setResettingPassword(false);
    }
  };

  const confirmDeleteUser = async () => {
    if (!deleteTarget) return;
    try {
      if (isServerAuth) {
        await ServerAPI.deleteUser(deleteTarget.id);
        await loadServerUsers();
      } else {
        await RoleDB.deleteRole(deleteTarget.id);
      }
      toast.success("Pengguna berhasil dihapus!");
    } catch (e: any) {
      toast.error("Gagal menghapus pengguna", {
        description: e?.message,
      });
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleAddAllowedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newAllowedEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes("@")) {
      toast.error("Masukkan alamat email Google yang valid.");
      return;
    }

    setAddingEmail(true);
    try {
      await RoleDB.addAllowedEmail(cleaned, newAllowedRole);
      setNewAllowedEmail("");
      toast.success("Email berhasil ditambahkan ke daftar izin!", {
        description: `${cleaned} (${newAllowedRole === "admin" ? "Admin" : "User"}) dapat langsung masuk dengan Google.`,
      });
    } catch (err: any) {
      toast.error("Gagal menambahkan email izin", {
        description: err?.message || "Pastikan Anda masuk sebagai Administrator.",
      });
    } finally {
      setAddingEmail(false);
    }
  };

  const handleDeleteAllowedEmail = async (emailId: string) => {
    try {
      await RoleDB.deleteAllowedEmail(emailId);
      toast.success(`Email ${emailId} dihapus dari daftar izin.`);
    } catch (err: any) {
      toast.error("Gagal menghapus email izin", {
        description: err?.message,
      });
    }
  };

  const sortedUsers = [...users].sort((a, b) => {
    const score = (r: string) => (r === "viewer" ? 0 : r === "admin" ? 1 : 2);
    const diff = score(a.role || "viewer") - score(b.role || "viewer");
    if (diff !== 0) return diff;
    return (a.username || a.email || "").localeCompare(b.username || b.email || "");
  });

  const pendingCount = users.filter((u) => (u.role || "viewer") === "viewer").length;

  if (loading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-4">
      {isServerAuth ? (
        <Card className="shadow-sm border-slate-200/80">
          <CardHeader className="bg-slate-50/70 border-b border-slate-100 pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-blue-600" />
                  <span>Buat Akun Pegawai (Username &amp; Password)</span>
                </CardTitle>
                <p className="text-xs text-slate-500 mt-1">
                  Buat akun untuk rekan kerja agar dapat masuk dari laptop/PC mana saja dan mengakses template serta data SPPD yang sama.
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full self-start">
                {users.length} Akun Terdaftar
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            <form onSubmit={handleCreateServerUser} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-xs">Username / Email</Label>
                <Input
                  type="text"
                  placeholder="misal: budi_kominfo"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-xs">Password Awal</Label>
                <div className="relative">
                  <Input
                    type={showNewUserPassword ? "text" : "password"}
                    placeholder="Minimal 6 karakter"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="h-9 text-sm pr-9"
                  />
                  <button
                    type="button"
                    aria-label={showNewUserPassword ? "Sembunyikan password" : "Tampilkan password"}
                    onClick={() => setShowNewUserPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showNewUserPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Hak Akses</Label>
                <select
                  aria-label="Hak akses akun baru"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as "user" | "admin")}
                  className="h-9 w-full bg-white border border-slate-300/90 text-slate-900 text-sm rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 cursor-pointer"
                >
                  <option value="user">User (Staf SPPD)</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={creatingUser}
                  className="w-full h-9 text-xs font-semibold gap-1.5"
                >
                  {creatingUser ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" />
                  )}
                  <span>Buat Akun</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Card className="shadow-sm border-slate-200/80">
          <CardHeader className="bg-slate-50/70 border-b border-slate-100 pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
                  <MailCheck className="w-5 h-5 text-blue-600" />
                  <span>Izinkan Akun Baru (Pre-Approve Email)</span>
                </CardTitle>
                <p className="text-xs text-slate-500 mt-1">
                  Daftarkan email Google rekan kerja agar dapat langsung masuk di laptop/PC mana pun tanpa menunggu persetujuan manual.
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full self-start">
                {allowedEmails.length} Email Diizinkan
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5 space-y-4">
            <form onSubmit={handleAddAllowedEmail} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-6 space-y-1">
                <Label className="text-xs">Alamat Email Google</Label>
                <Input
                  type="email"
                  placeholder="misal: staf.kominfo@gmail.com"
                  value={newAllowedEmail}
                  onChange={(e) => setNewAllowedEmail(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <Label className="text-xs">Hak Akses</Label>
                <select
                  value={newAllowedRole}
                  onChange={(e) => setNewAllowedRole(e.target.value as "user" | "admin")}
                  className="h-9 w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-md px-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="user">User (Staf SPPD)</option>
                  <option value="admin">Admin (Penuh)</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <Button
                  type="submit"
                  disabled={addingEmail}
                  className="w-full h-9 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold gap-1.5"
                >
                  {addingEmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" />
                  )}
                  <span>Tambahkan Izin</span>
                </Button>
              </div>
            </form>

            {allowedEmails.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left text-slate-600">
                  <thead className="bg-slate-50 text-slate-700 uppercase text-[11px] border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">Email Diizinkan</th>
                      <th className="px-4 py-2.5 w-36">Role</th>
                      <th className="px-4 py-2.5 w-20 text-right">Hapus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {allowedEmails.map((entry) => (
                      <tr key={entry.email} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-medium text-slate-800">{entry.email}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              entry.role === "admin"
                                ? "bg-blue-50 text-blue-700 border border-blue-200"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            }`}
                          >
                            {entry.role === "admin" ? "Admin" : "User"}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => handleDeleteAllowedEmail(entry.email)}
                            className="h-7 w-7 p-0 text-slate-400 hover:text-red-600 hover:bg-red-50"
                            title="Hapus dari daftar izin"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Registered Users & Pending Approvals Card */}
      <Card className="shadow-sm border-slate-200/80">
        <CardHeader className="bg-slate-50/70 border-b border-slate-100 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-blue-600" />
                <span>Daftar Pengguna &amp; Persetujuan Akses</span>
              </CardTitle>
              <p className="text-xs text-slate-500 mt-1">
                Akun yang mendaftar mandiri otomatis berstatus Menunggu Persetujuan hingga disetujui Admin menjadi User atau Admin.
              </p>
            </div>
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full self-start">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                {pendingCount} Menunggu Persetujuan
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left text-slate-600">
              <thead className="text-[11px] font-bold tracking-wider text-slate-500 uppercase bg-slate-50/95 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5">Username / Email</th>
                  <th className="px-6 py-3.5 w-48">Status</th>
                  <th className="px-6 py-3.5 w-52">Role Akses</th>
                  <th className="px-6 py-3.5 w-52 text-right">Aksi Cepat</th>
                </tr>
              </thead>
              <tbody>
                {sortedUsers.map((u) => {
                  const isPending = (u.role || "viewer") === "viewer";
                  const displayLabel = u.username && u.email && !u.email.endsWith("@sppd.local")
                    ? `${u.username} (${u.email})`
                    : u.username || u.email;
                  const isSelf =
                    u.email === currentUserEmail ||
                    u.username === currentUserEmail ||
                    (currentUserEmail === "admin@sppd.local" && u.username === "admin");

                  return (
                    <tr
                      key={u.id}
                      className={`border-b border-slate-100 transition-colors ${
                        isPending ? "bg-amber-50/40 hover:bg-amber-50/70" : "bg-white hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-6 py-3.5 font-medium text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{displayLabel}</span>
                          {isSelf && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                              Anda
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3.5">
                        {isPending ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-100/80 border border-amber-200 px-2.5 py-0.5 rounded-full">
                            <Clock className="w-3 h-3" />
                            Menunggu Persetujuan
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            Aktif ({u.role === "admin" ? "Admin" : "User"})
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3.5">
                        <select
                          disabled={isSelf}
                          className="bg-white border border-slate-300 text-slate-900 text-xs rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full p-2 disabled:opacity-60"
                          value={u.role || "viewer"}
                          onChange={(e) => handleRoleChange(u.id, displayLabel, e.target.value)}
                        >
                          <option value="viewer">Menunggu Persetujuan</option>
                          <option value="user">User (Staf SPPD)</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isPending && (
                            <Button
                              type="button"
                              onClick={() => handleRoleChange(u.id, displayLabel, "user")}
                              className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              Setujui
                            </Button>
                          )}
                          {isServerAuth && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setResetTarget({ id: u.id, label: displayLabel });
                                setResetPasswordValue("");
                                setShowResetPassword(false);
                              }}
                              className="h-7 px-2.5 text-xs border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-200 gap-1"
                              title="Ubah Password"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Password</span>
                            </Button>
                          )}
                          {!isSelf && (
                            <Button
                              type="button"
                              variant="ghost"
                              aria-label={`Hapus pengguna ${displayLabel}`}
                              className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1.5 h-8 w-8"
                              onClick={() => setDeleteTarget({ id: u.id, label: displayLabel })}
                              title="Hapus Pengguna"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {sortedUsers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-slate-500">
                      Belum ada pengguna terdaftar di sistem.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Reset Password Dialog (Server Auth) */}
      <Dialog
        open={resetTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setResetTarget(null);
            setResetPasswordValue("");
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Ubah Password Akun</DialogTitle>
            <DialogDescription>
              Tetapkan password baru untuk akun <span className="font-semibold text-slate-700">{resetTarget?.label}</span>.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetPasswordSubmit}>
            <div className="p-6 space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Password Baru</Label>
                <div className="relative">
                  <Input
                    type={showResetPassword ? "text" : "password"}
                    value={resetPasswordValue}
                    onChange={(e) => setResetPasswordValue(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="pr-9"
                    autoFocus
                  />
                  <button
                    type="button"
                    aria-label={showResetPassword ? "Sembunyikan password baru" : "Tampilkan password baru"}
                    onClick={() => setShowResetPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setResetTarget(null);
                  setResetPasswordValue("");
                }}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={resettingPassword}
              >
                {resettingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : "Simpan Password"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteUser}
        title="Hapus Akses Pengguna?"
        description={`Apakah Anda yakin ingin menghapus data akses untuk ${deleteTarget?.label || "pengguna ini"}?`}
        confirmText="Ya, Hapus Akses"
      />
    </div>
  );
}
