import { useEffect, useState } from "react";
import { RoleDB } from "@/lib/database";
import { Card, CardHeader, CardTitle, CardContent, Button } from "@/components/ui";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";

export function TabManajemenUser({ currentUserEmail }: { currentUserEmail?: string }) {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = RoleDB.subscribeAll((data) => {
      setUsers(data);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const handleRoleChange = async (userId: string, email: string, newRole: string) => {
    try {
      await RoleDB.updateRole(userId, email, newRole);
      toast.success("Role berhasil diperbarui!");
    } catch (e) {
      // error handled by database.ts
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!confirm("Apakah Anda yakin ingin menghapus role pengguna ini? (Akun auth mereka akan tetap ada, namun role akan dihapus dan direset ke viewer)")) return;
    try {
      await RoleDB.deleteRole(userId);
      toast.success("Pengguna berhasil dihapus!");
    } catch (e) {
      // error handled by database.ts
    }
  };

  const isSuperadmin = currentUserEmail === 'abiemputra1@gmail.com';

  if (loading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 pb-4">
        <CardTitle className="text-xl font-bold text-slate-800 dark:text-slate-200">Manajemen Pengguna</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-slate-500 dark:text-slate-400">
            <thead className="text-xs text-slate-700 dark:text-slate-300 uppercase bg-slate-50 dark:bg-slate-800/50">
              <tr>
                <th className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">Email</th>
                <th className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 w-48">Role Askes</th>
                {isSuperadmin && <th className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 w-24 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <td className="px-6 py-4 font-medium text-slate-900 dark:text-slate-100">{u.email}</td>
                  <td className="px-6 py-4">
                    <select
                      className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full p-2.5"
                      value={u.role || "viewer"}
                      onChange={(e) => handleRoleChange(u.id, u.email, e.target.value)}
                    >
                      <option value="viewer">Viewer</option>
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  {isSuperadmin && (
                    <td className="px-6 py-4 text-right">
                      {u.email !== currentUserEmail && (
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/30 p-2 h-auto"
                          onClick={() => handleDeleteUser(u.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={isSuperadmin ? 3 : 2} className="px-6 py-8 text-center text-slate-500 dark:text-slate-400">
                    Tidak ada pengguna terdaftar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
