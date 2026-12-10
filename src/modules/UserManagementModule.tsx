import React, { useState, useMemo } from 'react';
import { useApp, ROLE_DEFINITIONS } from '../context/AppContext';
import { ShieldCheck, Check, X, Plus, Edit2, Trash2, Key, Eye, EyeOff, Download, Upload, Search, RotateCcw } from 'lucide-react';
import { UserRole } from '../types';
import { exportToExcel } from '../utils/excelExporter';
import { ExcelImportModal } from '../components/ExcelImportModal';

export const UserManagementModule: React.FC = () => {
  const {
    lang,
    db,
    currentUser,
    canPermanentlyDelete,
    updateDatabaseState,
    softDeletedMembers,
    softDeleteMember,
    restoreSoftDeletedMember,
    permanentlyDeleteMember,
  } = useApp();

  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [changePasswordUserId, setChangePasswordUserId] = useState<string | null>(null);

  // Filter State
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  // Form State
  const [nameAr, setNameAr] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('123456');
  const [role, setRole] = useState<UserRole>('director_courses');
  const [showPassword, setShowPassword] = useState(false);
  const [newDirectPassword, setNewDirectPassword] = useState('');

  const [msg, setMsg] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (db.users || []).filter((u) => {
      const matchSearch =
        !q ||
        (u.nameAr || u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q);
      const matchRole = roleFilter === 'all' || u.role === roleFilter;
      return matchSearch && matchRole;
    });
  }, [db.users, search, roleFilter]);

  const handleExportUsers = (list: typeof db.users, suffix: string = 'الكل') => {
    const data = list.map((u) => ({
      'الاسم': u.nameAr || u.name,
      'البريد الإلكتروني': u.email,
      'الدور والصلاحية': ROLE_DEFINITIONS[u.role]?.titleAr || u.role,
      'الحالة': u.status === 'active' ? 'نشط' : 'موقوف',
      'كلمة المرور': canPermanentlyDelete ? (u.password || '******') : '******',
    }));
    exportToExcel(data, `قائمة_المستخدمين_والصلاحيات_${suffix}`, 'المستخدمين');
  };

  const handleExportMatrix = () => {
    const data = permissionsMatrix.map((row) => {
      const obj: Record<string, string> = { 'الوحدة والوظيفة': row.module };
      roles.forEach((r) => {
        obj[ROLE_DEFINITIONS[r].titleAr.split('(')[0]] = (row as any)[r] ? 'مسموح' : 'غير مسموح';
      });
      return obj;
    });
    exportToExcel(data, 'مصفوفة_صلاحيات_النظام', 'الصلاحيات');
  };

  const permissionsMatrix = [
    {
      module: 'لوحة التحكم والتحليلات',
      super_admin: true,
      director_courses: true,
      director_curriculum: true,
      supervisor: true,
      supervisor_courses: true,
      supervisor_curriculum: true,
      teacher: true,
      parent: true,
      student: true,
      accountant: true,
    },
    {
      module: 'إدارة الطلاب وسجل الحصص',
      super_admin: true,
      director_courses: true,
      director_curriculum: true,
      supervisor: true,
      supervisor_courses: true,
      supervisor_curriculum: true,
      teacher: false,
      parent: true,
      student: false,
      accountant: true,
    },
    {
      module: 'إدارة المعلمين وهيئة التدريس',
      super_admin: true,
      director_courses: true,
      director_curriculum: true,
      supervisor: true,
      supervisor_courses: true,
      supervisor_curriculum: true,
      teacher: false,
      parent: false,
      student: false,
      accountant: true,
    },
    {
      module: 'المناهج والكورسات التدريبية',
      super_admin: true,
      director_courses: true,
      director_curriculum: true,
      supervisor: true,
      supervisor_courses: true,
      supervisor_curriculum: true,
      teacher: true,
      parent: false,
      student: false,
      accountant: false,
    },
    {
      module: 'الحصص التجريبية والإشراف',
      super_admin: true,
      director_courses: true,
      director_curriculum: true,
      supervisor: true,
      supervisor_courses: true,
      supervisor_curriculum: true,
      teacher: false,
      parent: false,
      student: false,
      accountant: false,
    },
    {
      module: 'المالية والفواتير والتحصيل',
      super_admin: true,
      director_courses: true,
      director_curriculum: true,
      supervisor: false,
      supervisor_courses: false,
      supervisor_curriculum: false,
      teacher: false,
      parent: true,
      student: false,
      accountant: true,
    },
    {
      module: 'مسير رواتب المعلمين',
      super_admin: true,
      director_courses: true,
      director_curriculum: true,
      supervisor: false,
      supervisor_courses: false,
      supervisor_curriculum: false,
      teacher: true,
      parent: false,
      student: false,
      accountant: true,
    },
    {
      module: 'إدارة الصلاحيات والمستخدمين',
      super_admin: true,
      director_courses: false,
      director_curriculum: false,
      supervisor: false,
      supervisor_courses: false,
      supervisor_curriculum: false,
      teacher: false,
      parent: false,
      student: false,
      accountant: false,
    },
  ];

  const roles: UserRole[] = [
    'super_admin',
    'director_courses',
    'director_curriculum',
    'supervisor',
    'supervisor_courses',
    'supervisor_curriculum',
    'teacher',
    'parent',
    'student',
    'accountant',
  ];

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr || !email) return;

    const assignedTenantId =
      role === 'director_courses' || role === 'supervisor_courses'
        ? 'tenant-zakirly-courses'
        : 'tenant-zakirly-curriculum';

    if (editingUserId) {
      updateDatabaseState((draft) => {
        const u = draft.users.find((user) => user.id === editingUserId);
        if (u) {
          u.name = nameAr;
          u.nameAr = nameAr;
          u.email = email;
          u.role = role;
          u.tenantId = assignedTenantId;
          if (password) {
            u.password = password;
          }
        }
      });
      setMsg(`تم تحديث بيانات الحساب وكلمة المرور للموظف ${nameAr} بنجاح.`);
    } else {
      const newUser = {
        id: `usr-${Date.now()}`,
        tenantId: assignedTenantId,
        name: nameAr,
        nameAr,
        email,
        password: password || '123456',
        role,
        status: 'active' as const,
        createdAt: new Date().toISOString().split('T')[0],
      };
      updateDatabaseState((draft) => {
        draft.users.unshift(newUser);
      });
      setMsg(`تم إيقاد وتفعيل حساب الموظف ${nameAr} بكلمة المرور: (${newUser.password}).`);
    }

    setTimeout(() => setMsg(null), 5000);
    setIsAddUserOpen(false);
    setEditingUserId(null);
  };

  const handleAdminResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!changePasswordUserId || !newDirectPassword) return;

    const trimmedNewPass = newDirectPassword.trim();
    const targetUser = db.users.find((user) => user.id === changePasswordUserId);

    updateDatabaseState((draft) => {
      const u = draft.users.find((user) => user.id === changePasswordUserId);
      if (u) {
        u.password = trimmedNewPass;
        // If super admin, sync all admin aliases
        if (u.role === 'super_admin' || u.email === 'admin@zakirly.edu' || u.email === 'superadmin@zakirly.academy') {
          draft.users.forEach((other) => {
            if (other.role === 'super_admin' || other.email === 'admin@zakirly.edu' || other.email === 'superadmin@zakirly.academy') {
              other.password = trimmedNewPass;
            }
          });
        }
      }
    });

    try {
      localStorage.removeItem('zakirly_remembered_credentials');
    } catch {}

    setMsg(`تم تغيير كلمة المرور للمستخدم (${targetUser?.nameAr || targetUser?.name || ''}) إلى: (${trimmedNewPass}) بنجاح.`);
    setTimeout(() => setMsg(null), 5000);

    setChangePasswordUserId(null);
    setNewDirectPassword('');
  };

  const handleSoftDeleteUser = (id: string) => {
    const res = softDeleteMember('users', id);
    setMsg(res.message);
    setTimeout(() => setMsg(null), 5000);
    setDeletingUserId(null);
  };

  const handlePermanentDeleteUser = (id: string) => {
    const res = permanentlyDeleteMember('users', id);
    setMsg(res.message);
    setTimeout(() => setMsg(null), 5000);
    setDeletingUserId(null);
  };

  const deletingUserObj = deletingUserId
    ? (db.users || []).find((u) => u.id === deletingUserId) ||
      softDeletedMembers.users.find((u) => u.id === deletingUserId) ||
      null
    : null;

  return (
    <div className="space-y-6">
      {msg && (
        <div className="bg-purple-500/10 border border-purple-500/30 text-purple-900 p-4 rounded-2xl flex items-center justify-between text-xs font-bold animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2">
            <Check className="w-5 h-5 text-purple-600 flex-shrink-0" />
            <span>{msg}</span>
          </div>
          <button onClick={() => setMsg(null)} className="text-purple-700 font-black">✕</button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-purple-600" />
            <h2 className="text-xl font-extrabold text-slate-900 font-serif">
              {lang === 'ar' ? 'إدارة الموظفين والكلمات المرور والصلاحيات' : 'Roles & Users Management'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            إضافة الموظفين وتحديد كلمات المرور الابتدائية، إمكانية تعديل وتعيين كلمة المرور لأي حساب، ومصفوفة التحكم في الوصول.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setEditingUserId(null);
              setNameAr('');
              setEmail('');
              setPassword('123456');
              setRole('director_courses');
              setIsAddUserOpen(true);
            }}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة موظف / حساب جديد</span>
          </button>
          <button
            onClick={() => setIsImportOpen(true)}
            className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4" />
            <span>رفع Excel</span>
          </button>
          <button
            onClick={() => handleExportUsers(db.users, 'الكل')}
            className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>تحميل Excel</span>
          </button>
          {canPermanentlyDelete && softDeletedMembers.users.length > 0 && (
            <button
              onClick={() => setShowTrash(!showTrash)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border ${
                showTrash
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
              }`}
              title="عرض الحسابات المحذوفة مؤقتاً لاسترجاعها أو حذفها نهائياً"
            >
              <Trash2 className="w-4 h-4" />
              <span>سلة المحذوفات ({softDeletedMembers.users.length})</span>
            </button>
          )}
        </div>
      </div>

      {canPermanentlyDelete && showTrash && softDeletedMembers.users.length > 0 && (
        <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-900 font-black text-xs">
              <Trash2 className="w-4 h-4 text-rose-600" />
              <span>سلة المحذوفات المؤقتة لحسابات المستخدمين ({softDeletedMembers.users.length}) — تحكم الأدمن</span>
            </div>
            <button
              onClick={() => setShowTrash(false)}
              className="text-xs font-bold text-rose-700 hover:text-rose-900"
            >
              إغلاق
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {softDeletedMembers.users.map((usr) => (
              <div key={usr.id} className="bg-white border border-rose-200 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-xs text-slate-900 truncate">{usr.nameAr || usr.name}</div>
                  <div className="text-[10px] text-slate-500 font-mono truncate">{usr.email}</div>
                  <div className="text-[10px] text-rose-600 font-bold mt-0.5 truncate">
                    حُذف بواسطة: {usr.deletedBy || 'مستخدم'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => {
                      const res = restoreSoftDeletedMember('users', usr.id);
                      setMsg(res.message);
                      setTimeout(() => setMsg(null), 5000);
                    }}
                    className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-black flex items-center gap-1"
                    title="استرجاع الحساب وإعادة تفعيله"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>استرجاع</span>
                  </button>
                  <button
                    onClick={() => handlePermanentDeleteUser(usr.id)}
                    className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10px] font-black"
                    title="حذف نهائي لا يمكن التراجع عنه"
                  >
                    حذف نهائي
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Staff Users List with Filter Bar & Upload/Download */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <h3 className="font-extrabold text-slate-900 text-sm">
            قائمة حسابات الموظفين والمستخدمين ({filteredUsers.length} / {db.users.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالاسم أو البريد..."
                className="w-full ps-8 pe-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700"
            >
              <option value="all">كل الصلاحيات</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_DEFINITIONS[r].titleAr}
                </option>
              ))}
            </select>

            <button
              onClick={() => setIsImportOpen(true)}
              className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold flex items-center gap-1"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>رفع للفلتر</span>
            </button>
            <button
              onClick={() => handleExportUsers(filteredUsers, roleFilter)}
              className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل الفلتر ({filteredUsers.length})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredUsers.map((u) => (
            <div key={u.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between hover:bg-white transition-all shadow-xs">
              <div>
                <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <span>{u.nameAr || u.name}</span>
                </div>
                <div className="text-[10px] text-slate-500 font-mono">{u.email}</div>
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 font-bold text-[10px]">
                    {ROLE_DEFINITIONS[u.role]?.titleAr || u.role}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono bg-slate-200/70 px-1.5 py-0.5 rounded">
                    🔑 {canPermanentlyDelete ? (u.password || '******') : '••••••'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {(canPermanentlyDelete || u.role !== 'super_admin') && (
                  <button
                    onClick={() => {
                      setChangePasswordUserId(u.id);
                      setNewDirectPassword(u.password || '123456');
                    }}
                    className="p-1.5 text-slate-500 hover:text-purple-700 hover:bg-purple-100 rounded-lg"
                    title="تغيير كلمة المرور لهذا الحساب"
                  >
                    <Key className="w-3.5 h-3.5" />
                  </button>
                )}

                {(canPermanentlyDelete || u.role !== 'super_admin') && (
                  <button
                    onClick={() => {
                      setEditingUserId(u.id);
                      setNameAr(u.nameAr || u.name);
                      setEmail(u.email);
                      setPassword(u.password || '123456');
                      setRole(u.role);
                      setIsAddUserOpen(true);
                    }}
                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                    title="تعديل البيانات"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                )}

                {u.id !== currentUser?.id &&
                  u.email?.toLowerCase() !== 'admin@zakirly.edu' &&
                  (canPermanentlyDelete || u.role !== 'super_admin') && (
                    <button
                      onClick={() => setDeletingUserId(u.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                      title={canPermanentlyDelete ? 'حذف المستخدم (مؤقت أو نهائي)' : 'حذف مؤقت (نقل إلى سلة المحذوفات)'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Permissions Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <span className="font-extrabold text-slate-900 text-sm">مصفوفة صلاحيات النظام الرسمية</span>
          <button
            onClick={handleExportMatrix}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[11px] font-bold flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>تحميل المصفوفة Excel</span>
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-900 text-white font-bold border-b border-slate-800 text-[11px]">
              <tr>
                <th className="p-3.5 text-start">الوحدة والوظيفية</th>
                {roles.map((r) => (
                  <th key={r} className="p-3.5 text-center whitespace-nowrap">
                    {ROLE_DEFINITIONS[r].titleAr.split('(')[0]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800 font-medium">
              {permissionsMatrix.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50 transition-colors">
                  <td className="p-3.5 font-extrabold text-slate-900">{row.module}</td>
                  {roles.map((r) => {
                    const allowed = (row as any)[r];
                    return (
                      <td key={r} className="p-3.5 text-center">
                        {allowed ? (
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-black">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-400">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit User Modal with Initial Password */}
      {isAddUserOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveUser} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-extrabold text-slate-900 text-base">
                {editingUserId ? 'تعديل بيانات الحساب' : 'إضافة حساب موظف جديد'}
              </h3>
              <button type="button" onClick={() => setIsAddUserOpen(false)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">اسم الموظف الكامل*</label>
                <input
                  type="text"
                  required
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  placeholder="مثال: د. إبراهيم الفقي"
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-medium"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">البريد الإلكتروني للذكيرلي*</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@zakirly.academy"
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">كلمة المرور الحساب*</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="كلمة المرور"
                    className="w-full border border-slate-200 p-2.5 pe-10 rounded-xl font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">الدور والصلاحية (Role)*</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-bold text-purple-900"
                >
                  {roles
                    .filter((r) => canPermanentlyDelete || r !== 'super_admin')
                    .map((r) => (
                      <option key={r} value={r}>
                        {ROLE_DEFINITIONS[r].titleAr}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="pt-3 border-t flex justify-end gap-2 text-xs font-bold">
              <button type="button" onClick={() => setIsAddUserOpen(false)} className="px-4 py-2 border rounded-xl">إلغاء</button>
              <button type="submit" className="px-5 py-2 bg-purple-600 text-white rounded-xl shadow-md">حفظ والحساب</button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Quick Change Password Modal */}
      {changePasswordUserId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleAdminResetPassword} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-purple-600" />
                <h3 className="font-extrabold text-slate-900 text-base">تغيير كلمة المرور بواسطة المدير</h3>
              </div>
              <button type="button" onClick={() => setChangePasswordUserId(null)} className="text-slate-400 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-slate-600">
                الحساب المستهدف:{' '}
                <strong className="text-slate-900 font-bold">
                  {db.users.find((u) => u.id === changePasswordUserId)?.nameAr || db.users.find((u) => u.id === changePasswordUserId)?.name}
                </strong>
              </p>

              <div>
                <label className="block text-slate-700 font-bold mb-1">كلمة المرور الجديدة*</label>
                <input
                  type="text"
                  required
                  value={newDirectPassword}
                  onChange={(e) => setNewDirectPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور الجديدة"
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-mono text-slate-900 font-bold"
                />
              </div>
            </div>

            <div className="pt-3 border-t flex justify-end gap-2 text-xs font-bold">
              <button type="button" onClick={() => setChangePasswordUserId(null)} className="px-4 py-2 border rounded-xl">إلغاء</button>
              <button type="submit" className="px-5 py-2 bg-purple-600 text-white rounded-xl shadow-md">حفظ كلمة المرور الجديدة</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete User Modal */}
      {deletingUserId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="w-11 h-11 bg-rose-100 text-rose-600 rounded-xl flex items-center justify-center">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 mb-1.5 font-serif">
                {canPermanentlyDelete ? 'خيارات حذف الحساب' : 'تأكيد الحذف المؤقت للحساب'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {canPermanentlyDelete ? (
                  <>
                    اختر طريقة حذف حساب <strong className="text-slate-900">{deletingUserObj?.nameAr || deletingUserObj?.name || ''}</strong>: حذف مؤقت (إيقاف ونقل إلى سلة المحذوفات) أو حذف نهائي من النظام.
                  </>
                ) : (
                  <>
                    سيتم حذف حساب <strong className="text-slate-900">{deletingUserObj?.nameAr || deletingUserObj?.name || ''}</strong> حذفاً مؤقتاً وإخفاؤه من القائمة ومنع دخوله مؤقتاً، بينما يظل الاسترجاع أو الحذف النهائي متاحاً للأدمن فقط.
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button onClick={() => setDeletingUserId(null)} className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl">
                إلغاء
              </button>
              <button
                onClick={() => handleSoftDeleteUser(deletingUserId)}
                className="px-4 py-2 text-xs font-black bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-sm"
              >
                {canPermanentlyDelete ? 'حذف مؤقت (سلة المحذوفات)' : 'تأكيد الحذف المؤقت'}
              </button>
              {canPermanentlyDelete && (
                <button
                  onClick={() => handlePermanentDeleteUser(deletingUserId)}
                  className="px-4 py-2 text-xs font-black bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-md"
                >
                  حذف نهائي
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Excel Import Modal */}
      <ExcelImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        type="users"
        titleAr="استيراد حسابات الموظفين والمستخدمين من Excel"
      />

    </div>
  );
};
