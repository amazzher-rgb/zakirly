import React, { useState, useMemo } from 'react';
import { useApp, ROLE_DEFINITIONS } from '../context/AppContext';
import { exportToExcel } from '../utils/excelExporter';
import { getEgyptDateString } from '../utils/timeUtils';
import {
  History,
  RotateCcw,
  Search,
  Download,
  ShieldCheck,
  CheckCircle2,
  User,
  Clock,
  Filter,
  Trash2,
} from 'lucide-react';

const MODULE_LABELS: Record<string, string> = {
  all: 'كل القوائم',
  students: 'الطلاب',
  teachers: 'المعلمين',
  parents: 'أولياء الأمور',
  courses: 'المناهج والدورات',
  subscriptions: 'الاشتراكات',
  scheduling: 'جدول الحصص',
  sessions: 'الحصص',
  attendance: 'الحضور والغياب',
  finance: 'المالية والفواتير',
  payroll: 'مسير الرواتب',
  trial_lessons: 'الحصص التجريبية',
  user_management: 'المستخدمين',
  users: 'المستخدمين',
};

const ACTION_BADGES: Record<string, { label: string; cls: string }> = {
  create: { label: 'إضافة', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  update: { label: 'تعديل', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  delete: { label: 'حذف', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  restore: { label: 'استرجاع', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  import: { label: 'استيراد Excel', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  workflow: { label: 'عملية نظام', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
};

export const AuditLogModule: React.FC = () => {
  const { db, lang, canPermanentlyDelete, restoreAuditLogEntry, updateDatabaseState } = useApp();

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (db.auditLogs || []).filter((log) => {
      if (moduleFilter !== 'all' && log.module !== moduleFilter) return false;
      if (actionFilter !== 'all' && (log.actionType || 'workflow') !== actionFilter) return false;
      if (!q) return true;
      return (
        (log.userName || '').toLowerCase().includes(q) ||
        (log.userEmail || '').toLowerCase().includes(q) ||
        (log.actionAr || '').toLowerCase().includes(q) ||
        (log.details || '').toLowerCase().includes(q) ||
        (MODULE_LABELS[log.module] || log.module || '').toLowerCase().includes(q)
      );
    });
  }, [db.auditLogs, search, moduleFilter, actionFilter]);

  const handleRestore = (logId: string) => {
    const res = restoreAuditLogEntry(logId);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
    setTimeout(() => setFeedback(null), 5000);
  };

  const handleExportLogs = () => {
    if (filteredLogs.length === 0) return;
    const rows = filteredLogs.map((log, i) => ({
      '#': i + 1,
      'التاريخ والوقت': new Date(log.timestamp).toLocaleString('ar-EG'),
      'المستخدم': log.userName,
      'البريد الإلكتروني': log.userEmail || '—',
      'الدور الوظيفي': ROLE_DEFINITIONS[log.userRole]?.titleAr || log.userRole,
      'القائمة': MODULE_LABELS[log.module] || log.module,
      'نوع العملية': ACTION_BADGES[log.actionType || 'workflow']?.label || 'عملية',
      'الإجراء': log.actionAr,
      'التفاصيل': log.details,
      'حالة الاسترجاع': log.restored ? `تم الاسترجاع بواسطة ${log.restoredBy || ''}` : 'نشط',
    }));
    exportToExcel(rows, `سجل_العمليات_${getEgyptDateString()}`, 'سجل_العمليات');
  };

  const handleDeleteLog = (logId: string) => {
    if (!canPermanentlyDelete) return;
    updateDatabaseState(
      (draft) => {
        draft.auditLogs = (draft.auditLogs || []).filter((l) => l.id !== logId);
      },
      { skipAutoAudit: true, allowSystemDeletion: true }
    );
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs font-bold flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="font-black cursor-pointer">✕</button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <History className="w-6 h-6 text-indigo-700" />
            <h2 className="text-xl font-extrabold text-slate-900 font-serif">
              {lang === 'ar' ? 'سجل الأمان والعمليات اللحظي (Audit Trail)' : 'Real-Time Audit Trail'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            يسجل تلقائياً لحظة بلحظة كل إضافة وتعديل وحذف على جميع القوائم مع حساب المنفّذ والتوقيت الدقيق وإمكانية الاسترجاع الفوري.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-purple-50 text-purple-800 border border-purple-200 text-[11px] font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-purple-600" />
            <span>الحذف النهائي حصري لمدير النظام الأقصى</span>
          </span>
          <button
            type="button"
            onClick={handleExportLogs}
            className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>تحميل Excel ({filteredLogs.length})</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم المستخدم، البريد، العملية، أو تفاصيل العنصر..."
            className="w-full ps-9 pe-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-bold">
            <Filter className="w-3.5 h-3.5" />
          </div>
          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
          >
            {Object.entries(MODULE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
          >
            <option value="all">كل أنواع العمليات</option>
            <option value="create">إضافة</option>
            <option value="update">تعديل</option>
            <option value="delete">حذف</option>
            <option value="restore">استرجاع</option>
            <option value="import">استيراد Excel</option>
            <option value="workflow">عمليات النظام</option>
          </select>
        </div>
      </div>

      {/* Audit Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <History className="w-10 h-10 mx-auto text-slate-300" />
            <p className="text-sm font-bold text-slate-700">لا توجد عمليات مسجلة مطابقة للفلتر الحالي</p>
            <p className="text-xs">أي تغيير تجريه الآن في أي قائمة سيظهر هنا فوراً بالتوقيت واسم الحساب.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 text-slate-600 font-extrabold border-b border-slate-200 text-[11px]">
                <tr>
                  <th className="p-3.5 text-start">التوقيت الدقيق</th>
                  <th className="p-3.5 text-start">القائم بالتغيير</th>
                  <th className="p-3.5 text-start">القائمة والنوع</th>
                  <th className="p-3.5 text-start">الإجراء والتفاصيل</th>
                  <th className="p-3.5 text-center">الاسترجاع / الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800 font-medium">
                {filteredLogs.map((log) => {
                  const badge = ACTION_BADGES[log.actionType || 'workflow'] || ACTION_BADGES.workflow;
                  const canRestore =
                    !log.restored &&
                    Boolean(log.entityCollection) &&
                    (Boolean(log.beforeSnapshot) || (log.actionType === 'create' && canPermanentlyDelete));

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-slate-700">
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{new Date(log.timestamp).toLocaleString('ar-EG')}</span>
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                            <User className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <div className="font-black text-slate-900">{log.userName}</div>
                            <div className="text-[10px] text-slate-500">
                              {ROLE_DEFINITIONS[log.userRole]?.titleAr || log.userRole}
                              {log.userEmail ? ` • ${log.userEmail}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                            {MODULE_LABELS[log.module] || log.module}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                      </td>
                      <td className="p-3.5 max-w-md">
                        <div className="font-extrabold text-slate-900">{log.actionAr}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{log.details}</div>
                      </td>
                      <td className="p-3.5 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {log.restored ? (
                            <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-black">
                              تم الاسترجاع ✓
                            </span>
                          ) : canRestore ? (
                            <button
                              type="button"
                              onClick={() => handleRestore(log.id)}
                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 shadow-xs transition-all cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>استرجاع</span>
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-400 font-semibold">—</span>
                          )}

                          {canPermanentlyDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteLog(log.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                              title="حذف السجل (مدير النظام الأقصى فقط)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
