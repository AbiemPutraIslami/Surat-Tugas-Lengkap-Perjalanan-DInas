import React, { useState, useEffect, useMemo } from "react";
import { Employee } from "@/types";
import { EmployeeDB } from "@/lib/database";
import { Card, CardHeader, CardTitle, CardContent, Input, Label, Button, ConfirmDialog, Tooltip } from "./ui";
import { generateId } from "@/lib/utils";
import { Trash2, UserPlus, Users2, Search, Filter, Pencil, X, ArrowUp, ArrowDown, Building2, BarChart3, RefreshCw, ShieldCheck, CheckCircle2, AlertTriangle, Upload, Download } from "lucide-react";
import { verifyAndLogEmployeeDatabaseIntegrity, EmployeeIntegrityReport } from "@/lib/employee-integrity";
import { EmployeeImportExportModal } from "./EmployeeImportExportModal";
import { toast } from "sonner";

export function TabPegawai({ role, email }: { role?: string, email?: string }) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [form, setForm] = useState({ nama: "", nip: "", pangkat: "", golongan: "", jabatan: "", bidang: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isReloading, setIsReloading] = useState(false);
  
  // Dialog State
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [employeeToDelete, setEmployeeToDelete] = useState<{id: string, nama: string} | null>(null);

  // Filtering & Sorting State
  const [searchName, setSearchName] = useState("");
  const [filterBidang, setFilterBidang] = useState("");
  const [sortField, setSortField] = useState<'nama' | 'nip' | 'jabatan'>('nama');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Database Integrity Audit State
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditReport, setAuditReport] = useState<EmployeeIntegrityReport | null>(null);
  const [isFixingAudit, setIsFixingAudit] = useState(false);

  // Import / Export Modal State
  const [importExportModalOpen, setImportExportModalOpen] = useState(false);
  const [importExportMode, setImportExportMode] = useState<"import" | "export">("import");

  const handleRunIntegrityAudit = () => {
    const rep = verifyAndLogEmployeeDatabaseIntegrity({ autoHealIfInconsistent: false });
    setAuditReport(rep);
    setAuditModalOpen(true);
    toast.info("Pemeriksaan Integritas Berjalan", {
      description: `Status: ${rep.status.toUpperCase()}. Rincian diagnostik lengkap telah dicetak di console browser.`,
      duration: 3500
    });
  };

  const handleAutoFixFromAudit = async () => {
    setIsFixingAudit(true);
    try {
      if ((EmployeeDB as any).syncAndRestoreAllEmployees) {
        await (EmployeeDB as any).syncAndRestoreAllEmployees();
      }
      const freshRep = verifyAndLogEmployeeDatabaseIntegrity({ autoHealIfInconsistent: true });
      setAuditReport(freshRep);
      toast.success("Database Pegawai Berhasil Dipulihkan & Disinkronkan", {
        description: `Total ${freshRep.totalEmployees} pegawai terverifikasi lengkap.`
      });
    } catch (e) {
      toast.error("Gagal menjalankan pemulihan database.");
    } finally {
      setIsFixingAudit(false);
    }
  };

  const handleReload90Employees = async () => {
    setIsReloading(true);
    try {
      if ((EmployeeDB as any).resetToVercelDatabase) {
        const res = await (EmployeeDB as any).resetToVercelDatabase();
        toast.success("Data Pegawai Berhasil Diambil dari Database Vercel", {
          description: `Total ${res.length} pegawai resmi Diskominfo Kabupaten Jember telah disinkronkan ke database.`
        });
      } else if ((EmployeeDB as any).resetToDefaultEmployees) {
        const res = await (EmployeeDB as any).resetToDefaultEmployees();
        toast.success("Data Pegawai Berhasil Disinkronkan", {
          description: `Total ${res.length} pegawai terdaftar lengkap.`
        });
      }
    } catch (e) {
      toast.error("Gagal menyinkronkan data pegawai dari Vercel");
    } finally {
      setIsReloading(false);
    }
  };

  const isBootstrappedAdmin = email === 'abiemputra1@gmail.com' || email === 'admin@sppd.local' || email === 'superadmin@sppd.local';
  const isAdmin = role === 'admin' || isBootstrappedAdmin;

  const uniqueBidang = Array.from(new Set(employees.map(e => e.bidang).filter(Boolean))) as string[];

  const bidangDistribution = useMemo(() => {
    const dist = employees.reduce((acc, emp) => {
      const b = emp.bidang || "Tanpa Bidang";
      acc[b] = (acc[b] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    return (Object.entries(dist) as [string, number][]).sort((a, b) => b[1] - a[1]);
  }, [employees]);

  const filteredEmployees = employees
    .filter(emp => {
      const searchLower = searchName.toLowerCase();
      const matchSearch = emp.nama.toLowerCase().includes(searchLower) ||
                          emp.nip.toLowerCase().includes(searchLower) ||
                          (emp.jabatan || "").toLowerCase().includes(searchLower) ||
                          (emp.pangkat || "").toLowerCase().includes(searchLower) ||
                          (emp.bidang || "").toLowerCase().includes(searchLower);
      const matchBidang = filterBidang ? emp.bidang === filterBidang : true;
      return matchSearch && matchBidang;
    })
    .sort((a, b) => {
      let valA = (a[sortField] || "").toLowerCase();
      let valB = (b[sortField] || "").toLowerCase();
      if (sortField === 'nip') {
        valA = valA.replace(/\s/g, '');
        valB = valB.replace(/\s/g, '');
      }
      const comparison = valA.localeCompare(valB);
      return sortOrder === 'asc' ? comparison : -comparison;
    });

  useEffect(() => {
    const unsub = EmployeeDB.subscribe((data) => {
      setEmployees(data);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!auditModalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAuditModalOpen(false);
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [auditModalOpen]);

  const handleNipChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === "-" || val.toLowerCase() === "non-pns" || val.toLowerCase() === "non pns") {
      setForm({ ...form, nip: val });
      return;
    }

    let digitStr = val.replace(/\D/g, "");
    if (digitStr.length > 18) {
      digitStr = digitStr.slice(0, 18);
    }
    
    let formatted = "";
    if (digitStr.length > 0) formatted += digitStr.slice(0, 8);
    if (digitStr.length > 8) formatted += " " + digitStr.slice(8, 14);
    if (digitStr.length > 14) formatted += " " + digitStr.slice(14, 15);
    if (digitStr.length > 15) formatted += " " + digitStr.slice(15, 18);

    setForm({...form, nip: formatted || val});
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nama || !form.nama.trim()) {
      toast.error(editingId ? "Gagal memperbarui pegawai" : "Gagal menambah pegawai", {
        description: "Nama pegawai wajib diisi."
      });
      return;
    }

    const nipClean = form.nip.trim();
    const finalNip = nipClean || "-";
    
    if (editingId) {
      await EmployeeDB.update(editingId, {
        nama: form.nama.trim(),
        nip: finalNip,
        pangkat: form.pangkat.trim() || "-",
        golongan: form.golongan.trim() || "-",
        jabatan: form.jabatan.trim() || "Staff",
        bidang: form.bidang || "Sekretariat"
      });
      toast.success("Pegawai berhasil diperbarui", {
        description: `Profil ${form.nama.trim()} telah diubah.`
      });
      setEditingId(null);
    } else {
      const newEmp: Employee = {
        id: generateId(),
        nama: form.nama.trim(),
        nip: finalNip,
        pangkat: form.pangkat.trim() || "-",
        golongan: form.golongan.trim() || "-",
        jabatan: form.jabatan.trim() || "Staff",
        bidang: form.bidang || "Sekretariat"
      };
      await EmployeeDB.add(newEmp);
      setSearchName(""); // Reset search so newly added employee is visible
      toast.success("Pegawai berhasil ditambahkan", {
        description: `${newEmp.nama} telah tersimpan di database.`
      });
    }
    
    setForm({ nama: "", nip: "", pangkat: "", golongan: "", jabatan: "", bidang: "" });
  };

  const handleEditClick = (emp: Employee) => {
    setEditingId(emp.id);
    setForm({
      nama: emp.nama,
      nip: emp.nip,
      pangkat: emp.pangkat,
      golongan: emp.golongan || "",
      jabatan: emp.jabatan,
      bidang: emp.bidang || "",
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm({ nama: "", nip: "", pangkat: "", golongan: "", jabatan: "", bidang: "" });
  };

  const handleDelete = (id: string, nama: string) => {
    setEmployeeToDelete({ id, nama });
    setDeleteConfirmOpen(true);
  };

  const confirmDelete = async () => {
    if (employeeToDelete) {
      await EmployeeDB.delete(employeeToDelete.id);
      toast.success("Pegawai berhasil dihapus");
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-6 pb-2 relative">
      <Card className="shadow-sm overflow-hidden border-t-4 border-t-blue-500 shrink-0">
        <CardContent className="p-0">
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
            
            {/* Total Pegawai */}
            <div className="p-5 sm:p-6 flex flex-col justify-center">
              <div className="flex items-center gap-3 mb-2">
                <div className="bg-blue-50 dark:bg-blue-900/40 p-2.5 rounded-xl border border-blue-200/80 dark:border-blue-800/50">
                  <Users2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Pegawai</h4>
                  <div className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">{employees.length}</div>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 ml-[52px]">Jumlah keseluruhan pegawai terdaftar</p>
            </div>

            {/* Total Bidang */}
            <div className="p-5 sm:p-6 flex flex-col justify-center">
              <div className="flex items-center gap-3 mb-2">
                <div className="bg-indigo-50 dark:bg-indigo-900/40 p-2.5 rounded-xl border border-indigo-200/80 dark:border-indigo-800/50">
                  <Building2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Bidang Aktif</h4>
                  <div className="text-3xl font-extrabold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">{uniqueBidang.length}</div>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 ml-[52px]">Divisi / bidang dengan anggota</p>
            </div>

            {/* Distribusi */}
            <div className="p-5 sm:p-6">
              <div className="flex items-center gap-2 mb-4">
                <BarChart3 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-300">Distribusi Terbesar</h4>
              </div>
              <div className="space-y-3">
                {bidangDistribution.slice(0, 3).map(([namaBidang, count]) => (
                  <div key={namaBidang} className="flex items-center gap-3">
                    <div className="bg-slate-100 dark:bg-slate-800 flex-1 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-blue-600 dark:bg-blue-400 rounded-full" 
                        style={{ width: `${Math.max((count / employees.length) * 100, 5)}%` }}
                      />
                    </div>
                    <div className="flex justify-between w-[200px] text-xs">
                      <span className="text-slate-600 dark:text-slate-400 truncate pr-2" title={namaBidang}>{namaBidang}</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">{count} Org</span>
                    </div>
                  </div>
                ))}
                {bidangDistribution.length === 0 && (
                  <div className="text-xs text-slate-500">Belum ada data distribusi bidang.</div>
                )}
              </div>
            </div>

          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 min-h-0">
        <div className="lg:col-span-4 flex flex-col min-h-0">
          <Card className="shadow-sm flex flex-col min-h-0 overflow-y-auto hide-scrollbar">
            <CardHeader className="bg-slate-50/50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 pb-4 flex flex-row items-center justify-between shrink-0">
              <CardTitle className="text-lg flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-blue-600" />
                {editingId ? "Edit Profil Pegawai" : "Pendaftaran Pegawai"}
              </CardTitle>
              {editingId && (
                <Button type="button" variant="ghost" size="sm" onClick={cancelEdit} className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300 h-8 px-2 -mr-2">
                  <X className="w-4 h-4 mr-1" /> Batal
                </Button>
              )}
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleAdd} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-slate-600 dark:text-slate-400 text-xs" requiredIndicator>Nama Lengkap & Gelar</Label>
                  <Tooltip content="Masukkan nama lengkap beserta gelar" className="w-full">
                    <Input className="h-9 text-sm border-slate-300 dark:border-slate-700" value={form.nama} onChange={(e) => setForm({...form, nama: e.target.value})} placeholder="Cth: Budi Santoso, S.Kom" required />
                  </Tooltip>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-slate-600 dark:text-slate-400 text-xs">NIP / NIK (Opsional)</Label>
                  <Tooltip content="Masukkan 18 digit NIP pegawai, atau '-' untuk non-PNS/honorer" className="w-full">
                    <Input className="h-9 border-slate-300 dark:border-slate-700 font-mono text-sm" value={form.nip} onChange={handleNipChange} placeholder="19800101 200501 1 001 atau '-'" />
                  </Tooltip>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-slate-600 dark:text-slate-400 text-xs">Pangkat</Label>
                    <Input className="h-9 text-sm border-slate-300 dark:border-slate-700" value={form.pangkat} onChange={(e) => setForm({...form, pangkat: e.target.value})} placeholder="Cth: Penata Tk. I" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-600 dark:text-slate-400 text-xs">Golongan</Label>
                    <Input className="h-9 text-sm border-slate-300 dark:border-slate-700" value={form.golongan} onChange={(e) => setForm({...form, golongan: e.target.value})} placeholder="Cth: III/d" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-slate-600 dark:text-slate-400 text-xs">Jabatan Struktural / Fungsional</Label>
                  <Input className="h-9 text-sm border-slate-300 dark:border-slate-700" value={form.jabatan} onChange={(e) => setForm({...form, jabatan: e.target.value})} placeholder="Cth: Pranata Komputer Ahli Muda" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-slate-600 dark:text-slate-400 text-xs">Bidang / Unit Kerja</Label>
                  <select
                    className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-950"
                    value={form.bidang}
                    onChange={(e) => setForm({...form, bidang: e.target.value})}
                  >
                    <option value="">Sekretariat (Default)</option>
                    <option value="Sekretariat">Sekretariat</option>
                    <option value="Aspirasi dan Layanan Informasi Publik">Aspirasi dan Layanan Informasi Publik</option>
                    <option value="Infrastruktur Teknologi Informasi Komunikasi">Infrastruktur Teknologi Informasi Komunikasi</option>
                    <option value="Layanan Media Komunikasi Publik">Layanan Media Komunikasi Publik</option>
                    <option value="Pengembangan Smart City dan Statistik">Pengembangan Smart City dan Statistik</option>
                    <option value="Eksternal Kominfo">Eksternal Kominfo</option>
                  </select>
                </div>
                <div className="pt-2">
                  <Button type="submit" className="w-full h-11 bg-blue-600 hover:bg-blue-700 text-white shadow-sm font-medium">
                    {editingId ? "Simpan Perubahan Pegawai" : "Simpan Pegawai Baru"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
        
        <div className="lg:col-span-8 flex flex-col min-h-0">
        <Card className="shadow-sm flex flex-col flex-1 min-h-0">
          <CardHeader className="bg-slate-50/50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 pb-4 shrink-0">
            <div className="flex flex-col md:flex-row md:items-start lg:items-center justify-between gap-4">
              <CardTitle className="text-lg flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <Users2 className="w-5 h-5 text-slate-600 dark:text-slate-400 shrink-0" />
                <span className="whitespace-nowrap">Direktori Pegawai</span>
                <div className="text-xs font-semibold px-2.5 py-1 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-full ml-0 sm:ml-2 leading-none whitespace-nowrap">
                  {filteredEmployees.length} dari {employees.length}
                </div>
              </CardTitle>
              <div className="flex flex-col sm:flex-row flex-wrap sm:items-center gap-3 w-full md:w-auto mt-1 md:mt-0 justify-start md:justify-end">
                <div className="relative w-full sm:w-40 lg:w-48 shrink-0">
                  <Search className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input 
                    placeholder="Cari..." 
                    className="pl-9 h-9 text-sm" 
                    value={searchName} 
                    onChange={e => setSearchName(e.target.value)} 
                  />
                </div>
                {uniqueBidang.length > 0 && (
                  <div className="relative w-full sm:w-44 lg:w-48 shrink-0">
                    <Filter className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 p-0.5" />
                    <select 
                      className="w-full h-9 pl-9 pr-6 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:border-transparent appearance-none bg-no-repeat bg-[url('data:image/svg+xml;utf8,<svg xmlns=\"http://www.w3.org/2000/svg\" fill=\"none\" viewBox=\"0 0 24 24\" stroke=\"%2394a3b8\"><path stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"2\" d=\"M19 9l-7 7-7-7\"/></svg>')] bg-[position:right_0.5rem_center] bg-[size:16px_16px] overflow-hidden text-ellipsis whitespace-nowrap"
                      value={filterBidang}
                      onChange={e => setFilterBidang(e.target.value)}
                      title={filterBidang || "Semua Bidang"}
                    >
                      <option value="">Semua Bidang</option>
                      {uniqueBidang.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                )}
                <div className="flex items-center justify-between sm:justify-start gap-1.5 border border-slate-300 dark:border-slate-700 p-1 rounded-md bg-white dark:bg-slate-900 w-full sm:w-auto">
                  <select 
                    className="h-7 pl-2 pr-6 text-sm bg-transparent outline-none appearance-none font-medium text-slate-700 dark:text-slate-300"
                    value={sortField}
                    onChange={e => setSortField(e.target.value as 'nama' | 'nip' | 'jabatan')}
                    style={{ backgroundImage: `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="%2394a3b8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>')`, backgroundPosition: 'right 0.25rem center', backgroundRepeat: 'no-repeat', paddingRight: '1.25rem' }}
                  >
                    <option value="nama">Urut: Nama</option>
                    <option value="nip">Urut: NIP</option>
                    <option value="jabatan">Urut: Jabatan</option>
                  </select>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className="h-7 w-7 px-0 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:text-slate-200"
                    onClick={() => setSortOrder(order => order === 'asc' ? 'desc' : 'asc')}
                    title={`Urutan ${sortOrder === 'asc' ? 'Menaik' : 'Menurun'}`}
                  >
                    {sortOrder === 'asc' ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />}
                  </Button>
                </div>
                {isAdmin && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 px-3 gap-1.5 text-xs font-medium border-indigo-300 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/60 dark:hover:bg-indigo-900/40 shrink-0 shadow-xs"
                    onClick={() => {
                      setImportExportMode("import");
                      setImportExportModalOpen(true);
                    }}
                    title="Import data pegawai dari file Excel (.xlsx), CSV, atau JSON"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Import</span>
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 gap-1.5 text-xs font-medium border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 shadow-xs"
                  onClick={() => {
                    setImportExportMode("export");
                    setImportExportModalOpen(true);
                  }}
                  title="Export data pegawai ke file Excel (.xlsx), CSV, atau JSON"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                  <span>Export</span>
                </Button>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="h-9 px-3 gap-1.5 text-xs font-medium border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40 shrink-0 shadow-xs"
                  onClick={handleRunIntegrityAudit}
                  title="Periksa & verifikasi integritas database pegawai terhadap localStorage"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">Audit Integritas</span>
                  <span className="sm:hidden">Audit</span>
                </Button>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="h-9 px-3 gap-1.5 text-xs font-medium border-blue-300 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 hover:bg-blue-100/60 dark:hover:bg-blue-900/40 shrink-0 shadow-xs"
                  onClick={handleReload90Employees}
                  disabled={isReloading}
                  title="Ambil dan sinkronkan seluruh 90 data pegawai langsung dari database Vercel Diskominfo"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-blue-600 dark:text-blue-400 ${isReloading ? "animate-spin" : ""}`} />
                  <span className="hidden sm:inline">Ambil DB Vercel (90 Pegawai)</span>
                  <span className="sm:hidden">DB Vercel</span>
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0 flex-1 overflow-hidden flex flex-col">
            {filteredEmployees.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-center px-4">
                <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-4">
                  <Search className="w-8 h-8 text-slate-400 dark:text-slate-400" />
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Belum ada data</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-sm">Mulai tambahkan profil pegawai di panel sebelah kiri atau sesuaikan filter untuk menggunakan sistem ini.</p>
              </div>
            ) : (
              <div className="overflow-auto flex-1 w-full relative min-h-0">
                <table className="w-full text-sm text-left min-w-[700px]">
                  <thead className="text-xs text-slate-500 dark:text-slate-400 sticky top-0 uppercase bg-slate-50 dark:bg-slate-900/90 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 shadow-sm z-20">
                    <tr>
                      <th className="px-6 py-4 font-semibold">Identitas Pegawai</th>
                      <th className="px-6 py-4 font-semibold">Pangkat & Gol.</th>
                      <th className="px-6 py-4 font-semibold">Jabatan & Bidang</th>
                      {isAdmin && <th className="px-6 py-4 font-semibold text-right">Tindakan</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {filteredEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors group">
                      <td className="px-6 py-4 align-top">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 text-[15px]">{emp.nama}</div>
                        <div className="text-slate-500 dark:text-slate-400 font-mono text-xs mt-1 bg-slate-100 dark:bg-slate-800 inline-block px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800">
                          {emp.nip}
                        </div>
                      </td>
                      <td className="px-6 py-4 align-top">
                        <div className="text-slate-900 dark:text-slate-100 font-medium">{emp.pangkat || "-"}</div>
                        {emp.golongan &&
                          emp.golongan.trim() !== "-" &&
                          emp.golongan.trim().toLowerCase().replace(/\s+/g, "") !== (emp.pangkat || "").trim().toLowerCase().replace(/\s+/g, "") && (
                          <div className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">{emp.golongan}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 align-top">
                        <div className="text-slate-900 dark:text-slate-100 font-medium">{emp.jabatan || "-"}</div>
                        <div className="inline-block mt-1 px-2 py-0.5 border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-900/40 text-blue-700 text-[11px] rounded-md font-medium">
                          {emp.bidang || "Belum ada bidang"}
                        </div>
                      </td>
                      {isAdmin && (
                      <td className="px-6 py-4 text-right align-top whitespace-nowrap">
                        <Tooltip content="Edit Pegawai" className="inline-flex mr-1">
                          <Button
                            variant="ghost" 
                            aria-label={`Edit data ${emp.nama}`}
                            className="text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:bg-blue-900/40 h-8 w-8 p-0 opacity-80 md:opacity-0 md:group-hover:opacity-100 group-focus-within:opacity-100 transition-all focus:opacity-100" 
                            onClick={() => handleEditClick(emp)}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Hapus Pegawai" className="inline-flex">
                          <Button 
                            variant="ghost" 
                            aria-label={`Hapus data ${emp.nama}`}
                            className="text-slate-500 dark:text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 h-8 w-8 p-0 opacity-80 md:opacity-0 md:group-hover:opacity-100 group-focus-within:opacity-100 transition-all focus:opacity-100" 
                            onClick={() => handleDelete(emp.id, emp.nama)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </Tooltip>
                      </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog 
        isOpen={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={confirmDelete}
        title={`Hapus Pegawai?`}
        description={`Apakah Anda yakin ingin menghapus "${employeeToDelete?.nama}" secara permanen dari database? Tindakan ini tidak dapat dibatalkan.`}
        confirmText="Hapus Pegawai"
      />

      {/* Modal Dialog Audit Integritas Database Pegawai */}
      {auditModalOpen && auditReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px] animate-in fade-in duration-150"
          onClick={() => setAuditModalOpen(false)}
        >
          <div 
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">Audit Integritas Database Pegawai</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Verifikasi konsistensi EmployeeDB terhadap fisik localStorage</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Tutup dialog audit integritas"
                className="h-8 w-8 p-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-full"
                onClick={() => setAuditModalOpen(false)}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Content */}
            <div className="p-6 overflow-y-auto space-y-5">
              {/* Status Banner */}
              <div className={`p-4 rounded-xl border flex items-start gap-3 ${
                auditReport.status === "healthy"
                  ? "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200"
                  : auditReport.status === "warning"
                  ? "bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200"
                  : "bg-red-50/80 dark:bg-red-950/30 border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200"
              }`}>
                {auditReport.status === "healthy" ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${
                    auditReport.status === "warning" ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400"
                  }`} />
                )}
                <div>
                  <h4 className="font-semibold text-sm">
                    {auditReport.status === "healthy"
                      ? "Database Pegawai Konsisten & Sehat"
                      : auditReport.status === "warning"
                      ? "Ditemukan Beberapa Catatan Non-Kritis"
                      : "Ditemukan Ketidakkonsistenan Data Pegawai"}
                  </h4>
                  <p className="text-xs mt-1 opacity-90">
                    {auditReport.status === "healthy"
                      ? `Seluruh ${auditReport.totalEmployees} data pegawai valid, tidak terdapat tabrakan ID/NIP, dan sinkron dengan localStorage.`
                      : `Sistem menemukan ${auditReport.totalIssues} catatan verifikasi. Anda dapat menggunakan pemulihan otomatis untuk menormalkan data.`}
                  </p>
                </div>
              </div>

              {/* Grid Metrik */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Pegawai</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {auditReport.totalEmployees} <span className="text-xs font-normal text-slate-500">orang</span>
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
                    {auditReport.totalValid} valid
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Roster Resmi Diskominfo</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {auditReport.metrics.officialRosterCoverage.foundInDatabase} / {auditReport.metrics.officialRosterCoverage.totalOfficial}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {auditReport.metrics.officialRosterCoverage.missingCount === 0 ? "100% lengkap" : `${auditReport.metrics.officialRosterCoverage.missingCount} belum ada`}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Ukuran LocalStorage</div>
                  <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {(auditReport.metrics.storageByteSize / 1024).toFixed(1)} <span className="text-xs font-normal text-slate-500">KB</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {auditReport.metrics.inSyncWithBackup ? "Cadangan sinkron" : "Cadangan beda"}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Tabrakan ID Unik</div>
                  <div className={`text-xl font-bold mt-0.5 ${
                    auditReport.metrics.duplicates.duplicateIds.length === 0 ? "text-slate-900 dark:text-slate-100" : "text-red-600"
                  }`}>
                    {auditReport.metrics.duplicates.duplicateIds.length === 0 ? "0 Konflik" : `${auditReport.metrics.duplicates.duplicateIds.length} Duplikat`}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">Identitas kunci primer</div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Tabrakan NIP 18 Digit</div>
                  <div className={`text-xl font-bold mt-0.5 ${
                    auditReport.metrics.duplicates.duplicateNips.length === 0 ? "text-slate-900 dark:text-slate-100" : "text-amber-600"
                  }`}>
                    {auditReport.metrics.duplicates.duplicateNips.length === 0 ? "0 Tabrakan" : `${auditReport.metrics.duplicates.duplicateNips.length} NIP`}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">Validitas identitas ASN</div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Status Pemulihan</div>
                  <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    Aktif
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">Dapat pulih instan</div>
                </div>
              </div>

              {/* Rincian Temuan / Isu */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Rincian Temuan Pemeriksaan ({auditReport.issues.length})
                </div>

                {auditReport.issues.length === 0 ? (
                  <div className="text-xs p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-800/40 text-emerald-700 dark:text-emerald-300">
                    Tidak ditemukan isu format, tabrakan data, atau anomali pada database pegawai.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 text-xs">
                    {auditReport.issues.map((issue, idx) => (
                      <div 
                        key={idx} 
                        className={`p-2.5 rounded-lg border flex items-start justify-between gap-2 ${
                          issue.level === "error"
                            ? "bg-red-50/60 dark:bg-red-950/20 border-red-200/60 dark:border-red-900/40 text-red-800 dark:text-red-300"
                            : issue.level === "warning"
                            ? "bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/60 dark:border-amber-900/40 text-amber-800 dark:text-amber-300"
                            : "bg-slate-50 dark:bg-slate-800/50 border-slate-200/60 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="font-semibold flex items-center gap-1.5">
                            <span className={`inline-block w-1.5 h-1.5 rounded-full ${
                              issue.level === "error" ? "bg-red-500" : issue.level === "warning" ? "bg-amber-500" : "bg-blue-500"
                            }`} />
                            {issue.code}
                          </div>
                          <div className="text-[11px] opacity-90">{issue.message}</div>
                        </div>
                        {issue.employeeName && (
                          <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/70 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700">
                            {issue.employeeName}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Developer Console Hint */}
              <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg border border-slate-200/60 dark:border-slate-800 flex items-center justify-between">
                <span>Rincian tabular lengkap telah dicetak pada Developer Console (Tekan F12).</span>
                <span className="font-mono text-[10px] text-slate-400">console.table()</span>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
              <Button
                variant="outline"
                size="sm"
                onClick={handleRunIntegrityAudit}
                className="text-xs h-9"
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
                Audit Ulang
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAuditModalOpen(false)}
                  className="text-xs h-9"
                >
                  Tutup
                </Button>
                <Button
                  size="sm"
                  onClick={handleAutoFixFromAudit}
                  disabled={isFixingAudit}
                  className="text-xs h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                >
                  <ShieldCheck className={`w-3.5 h-3.5 mr-1.5 ${isFixingAudit ? "animate-spin" : ""}`} />
                  {isFixingAudit ? "Memulihkan..." : "Pulihkan & Sinkronkan Sekarang"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <EmployeeImportExportModal
        open={importExportModalOpen}
        onOpenChange={setImportExportModalOpen}
        initialMode={importExportMode}
        employees={employees}
        filteredEmployees={filteredEmployees}
        hasActiveFilter={Boolean(searchName.trim() || filterBidang)}
        isAdmin={isAdmin}
      />
    </div>
  </div>
  );
}
