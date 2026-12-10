import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { AttendanceRecord, AttendanceStatus } from '../types';
import { AccountingCycleSelectorBar } from '../components/AccountingCycleSelectorBar';
import { ExcelImportModal } from '../components/ExcelImportModal';
import { exportToExcel } from '../utils/excelExporter';
import { getEgyptDateString } from '../utils/timeUtils';
import {
  CheckCircle2,
  Plus,
  Trash2,
  X,
  UserCheck,
  ChevronDown,
  ChevronUp,
  Calendar,
  Layers,
  Sparkles,
  Search,
  Filter,
  Lock,
  Download,
  Upload,
  Check,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import {
  groupAttendanceByDaysInCycle,
  getAccountingCycleForDate,
  parseLocalDate,
  isArabicNameMatch,
  getAttendanceImpact,
  formatArabicAccountingDate,
} from '../utils/accountingUtils';

const STATUS_META: Record<AttendanceStatus, { labelAr: string; shortAr: string; badgeClass: string; ruleHint: string }> = {
  present: {
    labelAr: 'حاضر ومكتمل',
    shortAr: 'حاضر',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    ruleHint: 'خصم حصة من الطالب + أجر كامل للمعلم (1.0)',
  },
  late: {
    labelAr: 'متأخر',
    shortAr: 'متأخر',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    ruleHint: 'خصم حصة من الطالب + أجر كامل للمعلم (1.0)',
  },
  absent_excused: {
    labelAr: 'غائب بعذر',
    shortAr: 'غائب بعذر (0/0)',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    ruleHint: 'لا تُخصم من الطالب ولا تُحسب للمعلم (0)',
  },
  absent_unexcused: {
    labelAr: 'غائب بدون عذر',
    shortAr: 'بدون عذر (نصف أجر)',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    ruleHint: 'خصم حصة من الطالب + نصف أجر للمعلم (0.5)',
  },
};

export const AttendanceModule: React.FC = () => {
  const { db, lang, activeCycle, activeTenantId, currentUser, role, canPermanentlyDelete, updateDatabaseState, reloadData, isSyncing } = useApp();

  const [showOnlyWithSessions, setShowOnlyWithSessions] = useState(true);
  const [scopeMode, setScopeMode] = useState<'cycle' | 'all'>('cycle');
  const [statusFilter, setStatusFilter] = useState<'all' | AttendanceStatus>('all');
  const [isImportOpen, setIsImportOpen] = useState(false);

  const [openDates, setOpenDates] = useState<Record<string, boolean>>(() => {
    const today = getEgyptDateString();
    try {
      const saved = sessionStorage.getItem('attendance_open_dates');
      const parsed = saved ? JSON.parse(saved) : {};
      return { ...parsed, [today]: true };
    } catch {
      return { [today]: true };
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [editingNotesMap, setEditingNotesMap] = useState<Record<string, string>>({});
  const [savedFlashId, setSavedFlashId] = useState<string | null>(null);

  // Form modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [studentId, setStudentId] = useState(db.students[0]?.id || '');
  const [teacherId, setTeacherId] = useState(db.teachers[0]?.id || '');
  const [status, setStatus] = useState<AttendanceStatus>('present');
  const [notes, setNotes] = useState('تم الحضور بانتظام والالتزام بالواجب');
  const [customDate, setCustomDate] = useState(getEgyptDateString());

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem('attendance_open_dates', JSON.stringify(openDates));
    } catch {}
  }, [openDates]);

  const toggleDate = (dateStr: string) => {
    setOpenDates((prev) => ({
      ...prev,
      [dateStr]: !prev[dateStr],
    }));
  };

  // Build day groups either for active cycle or ALL dates in db.attendance so no record ever feels "missing"
  const dayGroups = useMemo(() => {
    if (scopeMode === 'cycle') {
      return groupAttendanceByDaysInCycle(db.attendance || [], activeCycle);
    }

    const byDate = new Map<string, AttendanceRecord[]>();
    (db.attendance || []).forEach((rec) => {
      const d = (rec.date || getEgyptDateString()).split('T')[0];
      if (!byDate.has(d)) byDate.set(d, []);
      byDate.get(d)!.push(rec);
    });

    return Array.from(byDate.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dateStr, records], idx) => ({
        dayNumber: idx + 1,
        dateStr,
        displayDateAr: formatArabicAccountingDate(dateStr),
        records,
        sessionCount: records.length,
        presentCount: records.filter((r) => r.status === 'present').length,
        absentCount: records.filter((r) => r.status === 'absent_excused' || r.status === 'absent_unexcused').length,
        lateCount: records.filter((r) => r.status === 'late').length,
      }));
  }, [db.attendance, activeCycle, scopeMode]);

  // Apply search & status filters cleanly to each day's records
  const displayedGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dayGroups
      .map((group) => {
        const filteredRecords = group.records.filter((r) => {
          if (statusFilter !== 'all' && r.status !== statusFilter) return false;
          if (!q) return true;
          return (
            (group.displayDateAr || '').toLowerCase().includes(q) ||
            (group.dateStr || '').includes(q) ||
            (r.studentNameAr || '').toLowerCase().includes(q) ||
            (r.teacherNameAr || '').toLowerCase().includes(q) ||
            (r.notes || '').toLowerCase().includes(q)
          );
        });
        return {
          ...group,
          records: filteredRecords,
          sessionCount: filteredRecords.length,
          presentCount: filteredRecords.filter((r) => r.status === 'present').length,
          absentCount: filteredRecords.filter((r) => r.status === 'absent_excused' || r.status === 'absent_unexcused').length,
          lateCount: filteredRecords.filter((r) => r.status === 'late').length,
        };
      })
      .filter((group) => {
        if (showOnlyWithSessions && group.records.length === 0) return false;
        if ((q || statusFilter !== 'all') && group.records.length === 0) return false;
        return true;
      });
  }, [dayGroups, searchQuery, statusFilter, showOnlyWithSessions]);

  const flatDisplayedRecords = useMemo(
    () => displayedGroups.flatMap((g) => g.records),
    [displayedGroups]
  );

  // Detect records belonging to other dates outside activeCycle so they never appear "missing"
  const { cycleRecordCount, outsideCycleCount } = useMemo(() => {
    const allRecs = db.attendance || [];
    let inCycle = 0;
    allRecs.forEach((rec) => {
      const d = (rec.date || '').split('T')[0];
      if (d >= activeCycle.startDate && d <= activeCycle.endDate) {
        inCycle++;
      }
    });
    return {
      cycleRecordCount: inCycle,
      outsideCycleCount: Math.max(0, allRecs.length - inCycle),
    };
  }, [db.attendance, activeCycle]);

  const showAllDatesExpanded = () => {
    setScopeMode('all');
    const nextOpen: Record<string, boolean> = {};
    (db.attendance || []).forEach((rec) => {
      const d = (rec.date || getEgyptDateString()).split('T')[0];
      if (d) nextOpen[d] = true;
    });
    setOpenDates((prev) => ({ ...prev, ...nextOpen }));
  };

  const exportAttendanceRows = (records: AttendanceRecord[], fileLabel: string) => {
    const rows = records.map((att, idx) => {
      const impact = getAttendanceImpact(att.status);
      return {
        '#': idx + 1,
        'التاريخ': (att.date || '').split('T')[0],
        'اسم الطالب': att.studentNameAr,
        'المعلم المحاضر': att.teacherNameAr || 'المعلم',
        'حالة الحضور': STATUS_META[att.status]?.labelAr || att.status,
        'خصم من الطالب': impact.studentDelta < 0 ? 'نعم (-1 حصة)' : 'لا (0)',
        'احتساب للمعلم': impact.teacherSessionWeight === 1 ? 'حصة كاملة (1.0)' : impact.teacherSessionWeight === 0.5 ? 'نصف حصة (0.5)' : 'لا يُحسب (0)',
        'المسجل بواسطة': att.loggedBy || '',
        'ملاحظات': att.notes || '',
      };
    });
    if (rows.length === 0) {
      setFeedbackMsg('لا توجد سجلات مطابقة للفلتر الحالي للتصدير.');
      setTimeout(() => setFeedbackMsg(null), 3500);
      return;
    }
    exportToExcel(rows, fileLabel, 'سجل_الحضور_والغياب');
  };

  const expandAll = () => {
    const nextState: Record<string, boolean> = {};
    displayedGroups.forEach((g) => {
      if (g.records.length > 0) nextState[g.dateStr] = true;
    });
    setOpenDates(nextState);
  };

  const collapseAll = () => setOpenDates({});

  // Fast inline status update with automatic student/teacher billing delta recalculation!
  const handleQuickStatusChange = (record: AttendanceRecord, newStatus: AttendanceStatus) => {
    if (record.status === newStatus) return;
    const oldImpact = getAttendanceImpact(record.status);
    const newImpact = getAttendanceImpact(newStatus);
    const netStudentDelta = newImpact.studentDelta - oldImpact.studentDelta;
    const netStudentCompleted = newImpact.studentCompletedDelta - oldImpact.studentCompletedDelta;
    const netTeacherWeight = Math.round((newImpact.teacherSessionWeight - oldImpact.teacherSessionWeight) * 100) / 100;

    updateDatabaseState(
      (draft) => {
        const rec = draft.attendance.find((a) => a.id === record.id);
        if (!rec) return;
        rec.status = newStatus;
        rec.teacherSessionWeight = newImpact.teacherSessionWeight;
        rec.studentDeducted = newImpact.studentDelta < 0;
        rec.timestamp = new Date().toISOString();

        if (netStudentDelta !== 0) {
          const st = draft.students.find(
            (s) => s.id === rec.studentId || (rec.studentNameAr && isArabicNameMatch(s.nameAr, rec.studentNameAr))
          );
          if (st) {
            st.remainingSessions = (st.remainingSessions ?? 0) + netStudentDelta;
            st.totalSessionsCompleted = Math.max(0, (st.totalSessionsCompleted || 0) + netStudentCompleted);
            if (st.remainingSessions <= 0) st.status = 'pending_renewal';
            else if (st.status === 'pending_renewal') st.status = 'active';
          }
          const sub = draft.subscriptions.find((sb) => sb.studentId === rec.studentId);
          if (sub) {
            sub.remainingSessions = (sub.remainingSessions ?? 0) + netStudentDelta;
            if (sub.remainingSessions <= 0) sub.status = 'pending_renewal';
            else if (sub.status === 'pending_renewal') sub.status = 'active';
          }
        }

        if (netTeacherWeight !== 0) {
          const tch = draft.teachers.find(
            (t) => t.id === rec.teacherId || (rec.teacherNameAr && isArabicNameMatch(t.nameAr, rec.teacherNameAr))
          );
          if (tch) {
            tch.completedSessionsCount =
              Math.round(Math.max(0, (tch.completedSessionsCount || 0) + netTeacherWeight) * 100) / 100;
            const rate = Number(tch.perSessionRate || tch.hourlyRate || 250);
            tch.totalEarned = Math.round(Math.max(0, (tch.totalEarned || 0) + rate * netTeacherWeight) * 100) / 100;
          }
        }
      },
      { module: 'attendance', actionType: 'update', actionAr: `تعديل حالة حضور (${STATUS_META[newStatus].labelAr})` }
    );

    setSavedFlashId(record.id);
    setFeedbackMsg(
      `تم الحفظ الفوري لحالة (${record.studentNameAr}) إلى "${STATUS_META[newStatus].labelAr}" — ${STATUS_META[newStatus].ruleHint}`
    );
    setTimeout(() => setSavedFlashId(null), 1800);
    setTimeout(() => setFeedbackMsg(null), 4500);
  };

  const handleQuickNotesSave = (record: AttendanceRecord, newNotes: string) => {
    if ((record.notes || '') === newNotes) return;
    updateDatabaseState(
      (draft) => {
        const rec = draft.attendance.find((a) => a.id === record.id);
        if (rec) {
          rec.notes = newNotes;
          rec.timestamp = new Date().toISOString();
        }
      },
      { module: 'attendance', actionType: 'update', actionAr: 'تحديث ملاحظات الحضور' }
    );
    setSavedFlashId(record.id);
    setTimeout(() => setSavedFlashId(null), 1500);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const targetStudentId = studentId || db.students[0]?.id;
    const st = db.students.find((s) => s.id === targetStudentId) || db.students[0];
    if (!st) {
      setModalError('لا يوجد طلاب مسجلون بالنظام لتسجيل الحضور.');
      return;
    }

    const tch =
      db.teachers.find((t) => t.id === teacherId) ||
      db.teachers.find((t) => t.id === st.assignedTeacherId) ||
      db.teachers[0];
    const targetDate = customDate || getEgyptDateString();
    const impact = getAttendanceImpact(status);

    const newAtt: AttendanceRecord = {
      id: `att-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: activeTenantId,
      sessionId: `sess-man-${Date.now()}`,
      studentId: st.id,
      studentNameAr: st.nameAr,
      teacherId: tch?.id || '',
      teacherNameAr: tch?.nameAr || 'المعلم المحاضر',
      date: targetDate,
      status,
      teacherSessionWeight: impact.teacherSessionWeight,
      studentDeducted: impact.studentDelta < 0,
      notes,
      loggedBy: currentUser?.nameAr || currentUser?.name || 'المشرف الأكاديمي',
      timestamp: new Date().toISOString(),
    };

    updateDatabaseState(
      (draft) => {
        draft.attendance.unshift(newAtt);

        const draftSt = draft.students.find((s) => s.id === st.id);
        const draftTch = draft.teachers.find((t) => t.id === (tch?.id || st.assignedTeacherId));

        if (impact.studentDelta !== 0) {
          if (draftSt) {
            draftSt.remainingSessions = (draftSt.remainingSessions ?? 0) + impact.studentDelta;
            draftSt.totalSessionsCompleted = (draftSt.totalSessionsCompleted || 0) + impact.studentCompletedDelta;
            if (draftSt.remainingSessions <= 0) {
              draftSt.status = 'pending_renewal';
            }
          }

          const sub = draft.subscriptions?.find((sb) => sb.studentId === st.id || sb.id === st.packageId);
          if (sub) {
            sub.remainingSessions = (sub.remainingSessions ?? 0) + impact.studentDelta;
            if (sub.remainingSessions <= 0) {
              sub.status = 'pending_renewal';
            }
          }
        }

        if (draftTch && impact.teacherSessionWeight > 0) {
          draftTch.completedSessionsCount =
            Math.round(((draftTch.completedSessionsCount || 0) + impact.teacherSessionWeight) * 100) / 100;
          const rate = Number(draftTch.perSessionRate || draftTch.hourlyRate || 250);
          draftTch.totalEarned = Math.round(((draftTch.totalEarned || 0) + rate * impact.teacherSessionWeight) * 100) / 100;
        }
      },
      { module: 'attendance', actionType: 'create', actionAr: `تسجيل حضور (${STATUS_META[status].labelAr})` }
    );

    setFeedbackMsg(
      `تم تسجيل "${STATUS_META[status].labelAr}" للطالب (${st.nameAr}) بتاريخ ${targetDate} — ${STATUS_META[status].ruleHint}`
    );

    setOpenDates((prev) => ({ ...prev, [targetDate]: true }));
    setTimeout(() => setFeedbackMsg(null), 6000);
    setIsAddOpen(false);
  };

  const handleDelete = (id: string) => {
    if (!canPermanentlyDelete) {
      setFeedbackMsg('الحذف النهائي لسجلات الحضور متاح فقط لمدير النظام الأقصى (Super Admin).');
      setDeletingId(null);
      return;
    }

    updateDatabaseState(
      (draft) => {
        const idx = draft.attendance.findIndex((a) => a.id === id);
        if (idx !== -1) {
          const removed = draft.attendance[idx];
          const impact = getAttendanceImpact(removed.status);

          if (impact.studentDelta !== 0) {
            const st = draft.students.find(
              (s) => s.id === removed.studentId || (removed.studentNameAr && isArabicNameMatch(s.nameAr, removed.studentNameAr))
            );
            if (st) {
              st.remainingSessions = (st.remainingSessions ?? 0) - impact.studentDelta;
              st.totalSessionsCompleted = Math.max(0, (st.totalSessionsCompleted || 0) - impact.studentCompletedDelta);
              if (st.remainingSessions > 0 && st.status === 'pending_renewal') st.status = 'active';
            }
            const sub = draft.subscriptions.find((sb) => sb.studentId === removed.studentId);
            if (sub) {
              sub.remainingSessions = (sub.remainingSessions ?? 0) - impact.studentDelta;
              if (sub.remainingSessions > 0 && sub.status === 'pending_renewal') sub.status = 'active';
            }
          }

          if (impact.teacherSessionWeight > 0) {
            const tch = draft.teachers.find(
              (t) => t.id === removed.teacherId || (removed.teacherNameAr && isArabicNameMatch(t.nameAr, removed.teacherNameAr))
            );
            if (tch) {
              tch.completedSessionsCount =
                Math.round(Math.max(0, (tch.completedSessionsCount || 0) - impact.teacherSessionWeight) * 100) / 100;
              const rate = Number(tch.perSessionRate || tch.hourlyRate || 250);
              tch.totalEarned =
                Math.round(Math.max(0, (tch.totalEarned || 0) - rate * impact.teacherSessionWeight) * 100) / 100;
            }
          }

          draft.attendance.splice(idx, 1);
        }
      },
      { module: 'attendance', actionType: 'delete', actionAr: 'حذف سجل حضور من الشيت' }
    );
    setDeletingId(null);
  };

  const totalSessionsInView = flatDisplayedRecords.length;
  const totalPresentInView = flatDisplayedRecords.filter((r) => r.status === 'present' || r.status === 'late').length;
  const totalUnexcusedInView = flatDisplayedRecords.filter((r) => r.status === 'absent_unexcused').length;
  const totalExcusedInView = flatDisplayedRecords.filter((r) => r.status === 'absent_excused').length;

  return (
    <div className="space-y-5">
      {/* Feedback Banner */}
      {feedbackMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-900 p-4 rounded-2xl flex items-center justify-between text-xs font-bold shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
          <button onClick={() => setFeedbackMsg(null)} className="text-emerald-700 hover:text-emerald-950 font-black cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-6 h-6 text-emerald-600" />
            <h2 className="text-xl font-extrabold text-slate-900 font-serif">
              {lang === 'ar' ? 'شيت الغياب والحضور المحاسبي' : 'Accounting Attendance Sheet'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            تعديل وحفظ لحظي مباشر • غائب بعذر (لا يُخصم / 0 للمعلم) • غائب بدون عذر (خصم حصة / نصف أجر للمعلم).
          </p>
        </div>

        {/* Actions: Upload + Download + Add */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => setIsImportOpen(true)}
            className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>رفع شيت Excel</span>
          </button>

          <button
            type="button"
            onClick={() =>
              exportAttendanceRows(
                flatDisplayedRecords,
                `سجل_الحضور_${scopeMode === 'cycle' ? activeCycle.shortLabelAr : 'الكل'}_${getEgyptDateString()}`
              )
            }
            className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>تحميل Excel ({flatDisplayedRecords.length})</span>
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={async () => {
              await reloadData();
              setFeedbackMsg('تم تحديث ومزامنة شيت الحضور واسترداد أي سجلات محفوظة بنجاح.');
              setTimeout(() => setFeedbackMsg(null), 4000);
            }}
            className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            title="تحديث الشيت ومزامنة السحابة واسترداد السجلات المحفوظة"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'جاري التحديث...' : 'تحديث واسترداد'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setModalError(null);
              if (db.students.length > 0) setStudentId(db.students[0].id);
              if (db.teachers.length > 0) setTeacherId(db.teachers[0].id);
              setCustomDate(getEgyptDateString());
              setIsAddOpen(true);
            }}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>تسجيل حضور جديد</span>
          </button>
        </div>
      </div>

      {/* Global Accounting Cycle Selector Bar */}
      <AccountingCycleSelectorBar />

      {/* Outside-Cycle Visibility Banner so older/newer records never seem disappeared */}
      {scopeMode === 'cycle' && outsideCycleCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-950 p-3.5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs shadow-xs">
          <div className="font-bold">
            يوجد <strong className="text-amber-900 font-black">{outsideCycleCount} سجل حضور</strong> مسجل بتواريخ أخرى خارج نطاق ({activeCycle.shortLabelAr}) — بينما المعروض في الدورة الحالية ({cycleRecordCount} سجل).
          </div>
          <button
            type="button"
            onClick={showAllDatesExpanded}
            className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer"
          >
            عرض جميع التواريخ ({(db.attendance || []).length} سجل)
          </button>
        </div>
      )}

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-slate-500 text-[11px] font-extrabold">إجمالي السجلات المعروضة</div>
          <div className="text-xl font-black text-slate-900">{totalSessionsInView} سجل</div>
          <div className="text-[10px] text-slate-400">
            {scopeMode === 'cycle' ? activeCycle.shortLabelAr : 'جميع التواريخ المسجلة'}
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-emerald-200 shadow-sm space-y-1">
          <div className="text-emerald-700 text-[11px] font-extrabold">حاضر / متأخر (أجر كامل)</div>
          <div className="text-xl font-black text-emerald-700">{totalPresentInView} حصة</div>
          <div className="text-[10px] text-slate-400">خصم حصة + أجر كامل للمعلم</div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-rose-200 shadow-sm space-y-1">
          <div className="text-rose-700 text-[11px] font-extrabold">غائب بدون عذر (نصف أجر)</div>
          <div className="text-xl font-black text-rose-700">{totalUnexcusedInView} حصة</div>
          <div className="text-[10px] text-slate-400">خصم حصة + 50% للمعلم</div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-sky-200 shadow-sm space-y-1">
          <div className="text-sky-700 text-[11px] font-extrabold">غائب بعذر (0 / 0)</div>
          <div className="text-xl font-black text-sky-700">{totalExcusedInView} حصة</div>
          <div className="text-[10px] text-slate-400">لا يُخصم ولا يُحسب للمعلم</div>
        </div>
      </div>

      {/* Filters, Search & Sub-list Export Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث سريع باسم الطالب، المعلم، التاريخ، أو الملاحظات..."
              className="w-full bg-slate-50 border border-slate-200 ps-9 pe-3 py-2 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setScopeMode(scopeMode === 'cycle' ? 'all' : 'cycle')}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                scopeMode === 'all'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {scopeMode === 'all' ? 'عرض كل التواريخ ✓' : 'عرض الدورة فقط'}
            </button>

            <button
              type="button"
              onClick={() => setShowOnlyWithSessions(!showOnlyWithSessions)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer ${
                showOnlyWithSessions
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{showOnlyWithSessions ? 'أيام الحصص فقط' : 'كافة الأيام'}</span>
            </button>

            <button
              type="button"
              onClick={expandAll}
              className="px-2.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5 text-emerald-600" />
              <span>توسيع</span>
            </button>

            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
              <span>طوي</span>
            </button>
          </div>
        </div>

        {/* Status Filter Tabs + Filtered Export/Import */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'present', label: 'حاضر' },
                { id: 'late', label: 'متأخر' },
                { id: 'absent_excused', label: 'غائب بعذر (0/0)' },
                { id: 'absent_unexcused', label: 'غائب بدون عذر (نصف أجر)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => exportAttendanceRows(flatDisplayedRecords, `تصفية_الحضور_${statusFilter}_${getEgyptDateString()}`)}
            className="px-2.5 py-1.5 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تحميل الفلتر الحالي</span>
          </button>
        </div>
      </div>

      {/* ACCORDION DAYS LIST */}
      <div className="space-y-3">
        {displayedGroups.length === 0 ? (
          <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 text-slate-500 space-y-2">
            <Layers className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="font-extrabold text-sm text-slate-800">لا توجد سجلات حضور مطابقة في العرض الحالي</p>
            <p className="text-xs text-slate-400">
              يمكنك الضغط على "عرض كل التواريخ" أو اختيار دورة محاسبية أخرى أو تسجيل حضور جديد.
            </p>
          </div>
        ) : (
          displayedGroups.map((group) => {
            const isOpen = !!openDates[group.dateStr];

            return (
              <div
                key={group.dateStr}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden transition-all duration-200"
              >
                {/* Accordion Header with per-day Download & Upload */}
                <div
                  className={`w-full p-3.5 sm:p-4 flex items-center justify-between gap-2 transition-colors ${
                    isOpen ? 'bg-emerald-50/60 border-b border-emerald-100' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleDate(group.dateStr)}
                    className="flex-1 flex items-center gap-3 text-start cursor-pointer min-w-0"
                  >
                    <div
                      className={`p-2 rounded-xl shrink-0 transition-all ${
                        isOpen ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Calendar className="w-4 h-4" />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-slate-900 text-sm">
                          يوم {group.dayNumber} - {group.displayDateAr}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">({group.dateStr})</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {group.records.length > 0 ? `${group.records.length} سجل حضور مسجل` : 'لا توجد سجلات'}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-900 border border-emerald-200">
                      {group.records.length} حصة
                    </span>

                    {group.records.length > 0 && (
                      <button
                        type="button"
                        onClick={() => exportAttendanceRows(group.records, `حضور_يوم_${group.dateStr}`)}
                        className="p-1.5 rounded-lg bg-white hover:bg-emerald-100 text-emerald-700 border border-slate-200 cursor-pointer"
                        title="تحميل شيت هذا اليوم Excel"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setIsImportOpen(true)}
                      className="p-1.5 rounded-lg bg-white hover:bg-blue-100 text-blue-700 border border-slate-200 cursor-pointer"
                      title="رفع شيت Excel"
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleDate(group.dateStr)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-800 cursor-pointer"
                    >
                      {isOpen ? <ChevronUp className="w-5 h-5 text-emerald-700" /> : <ChevronDown className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {/* Accordion Body */}
                {isOpen && (
                  <div className="p-2.5 sm:p-4 bg-slate-50/50">
                    {group.records.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400 font-bold">
                        لم يتم تسجيل حصص أو حضور في هذا اليوم بعد.
                      </div>
                    ) : (
                      <>
                        {/* Mobile Cards with Fast Inline Status Edit */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 md:hidden">
                          {group.records.map((att) => (
                            <div
                              key={att.id}
                              className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs space-y-2 text-start"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h4 className="font-black text-slate-900 text-xs truncate">{att.studentNameAr}</h4>
                                  <div className="text-[11px] text-emerald-800 font-bold truncate">
                                    {att.teacherNameAr || 'المعلم'}
                                  </div>
                                </div>
                                {canPermanentlyDelete && (
                                  <button
                                    onClick={() => setDeletingId(att.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                                    title="حذف نهائي (مدير النظام الأقصى)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              <select
                                value={att.status}
                                onChange={(e) => handleQuickStatusChange(att, e.target.value as AttendanceStatus)}
                                className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${STATUS_META[att.status]?.badgeClass || 'bg-slate-100'}`}
                              >
                                <option value="present">حاضر (خصم + أجر كامل)</option>
                                <option value="late">متأخر (خصم + أجر كامل)</option>
                                <option value="absent_excused">غائب بعذر (لا يُخصم / 0 للمعلم)</option>
                                <option value="absent_unexcused">غائب بدون عذر (خصم + نصف أجر)</option>
                              </select>

                              <input
                                type="text"
                                value={editingNotesMap[att.id] ?? (att.notes || '')}
                                onChange={(e) =>
                                  setEditingNotesMap((prev) => ({ ...prev, [att.id]: e.target.value }))
                                }
                                onBlur={(e) => handleQuickNotesSave(att, e.target.value)}
                                placeholder="ملاحظات سريعة (حفظ تلقائي)..."
                                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700"
                              />
                            </div>
                          ))}
                        </div>

                        {/* Desktop & Tablet Table with Fast Inline Editing */}
                        <div className="hidden md:block overflow-x-auto bg-white rounded-xl border border-slate-200 shadow-sm">
                          <table className="w-full text-start text-xs">
                            <thead className="bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200 text-[11px]">
                              <tr>
                                <th className="p-3 text-start">الطالب والرصيد</th>
                                <th className="p-3 text-start">المعلم المحاضر</th>
                                <th className="p-3 text-start">تعديل الحالة السريع (حفظ فوري)</th>
                                <th className="p-3 text-start">الأثر المحاسبي</th>
                                <th className="p-3 text-start">ملاحظات (تعديل مباشر)</th>
                                <th className="p-3 text-center">إجراءات</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-slate-800 font-medium">
                              {group.records.map((att) => {
                                const st = db.students.find(
                                  (s) => s.id === att.studentId || (att.studentNameAr && isArabicNameMatch(s.nameAr, att.studentNameAr))
                                );
                                const isNeg = st && typeof st.remainingSessions === 'number' && st.remainingSessions < 0;
                                const meta = STATUS_META[att.status] || STATUS_META.present;

                                return (
                                  <tr key={att.id} className="hover:bg-slate-50 transition-colors">
                                    <td className="p-3">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-extrabold text-slate-900">{att.studentNameAr}</span>
                                        {st && (
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                                              isNeg
                                                ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                                : st.remainingSessions <= 2
                                                ? 'bg-amber-100 text-amber-800'
                                                : 'bg-blue-50 text-blue-700'
                                            }`}
                                          >
                                            {isNeg ? `بالسالب (${st.remainingSessions})` : `متبقي ${st.remainingSessions}`}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="p-3 font-bold text-emerald-800">
                                      <div className="flex items-center gap-1.5">
                                        <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                        <span>{att.teacherNameAr || 'معلم المادة'}</span>
                                      </div>
                                    </td>
                                    <td className="p-3">
                                      <div className="flex items-center gap-1.5">
                                        <select
                                          value={att.status}
                                          onChange={(e) => handleQuickStatusChange(att, e.target.value as AttendanceStatus)}
                                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-400 ${meta.badgeClass}`}
                                        >
                                          <option value="present">حاضر ومكتمل</option>
                                          <option value="late">متأخر</option>
                                          <option value="absent_excused">غائب بعذر</option>
                                          <option value="absent_unexcused">غائب بدون عذر</option>
                                        </select>
                                        {savedFlashId === att.id && (
                                          <span className="text-emerald-600 flex items-center gap-0.5 text-[10px] font-black">
                                            <Check className="w-3.5 h-3.5" /> حفظ
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="p-3 text-[11px] font-bold text-slate-600">
                                      {meta.ruleHint}
                                    </td>
                                    <td className="p-3">
                                      <input
                                        type="text"
                                        value={editingNotesMap[att.id] ?? (att.notes || '')}
                                        onChange={(e) =>
                                          setEditingNotesMap((prev) => ({ ...prev, [att.id]: e.target.value }))
                                        }
                                        onBlur={(e) => handleQuickNotesSave(att, e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            (e.target as HTMLInputElement).blur();
                                          }
                                        }}
                                        placeholder="أضف ملاحظة واضغط Enter للحفظ..."
                                        className="w-full min-w-[180px] px-2.5 py-1.5 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                                      />
                                    </td>
                                    <td className="p-3 text-center">
                                      {canPermanentlyDelete ? (
                                        <button
                                          onClick={() => setDeletingId(att.id)}
                                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                                          title="حذف نهائي (مدير النظام الأقصى)"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      ) : (
                                        <span
                                          className="inline-flex items-center gap-1 text-[10px] text-slate-400"
                                          title="الحذف النهائي متاح لمدير النظام الأقصى فقط"
                                        >
                                          <ShieldAlert className="w-3.5 h-3.5" />
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Add Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-extrabold text-slate-900 text-base">تسجيل سجل حضور جديد</h3>
              <button type="button" onClick={() => setIsAddOpen(false)} className="text-slate-400 hover:text-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">تاريخ الحصة*</label>
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900"
                />
                <p className="text-[11px] text-blue-700 bg-blue-50 p-2 rounded-lg mt-1 font-bold border border-blue-100">
                  ينتمي إلى <strong>{getAccountingCycleForDate(customDate).shortLabelAr}</strong> ({getAccountingCycleForDate(customDate).startDate} إلى {getAccountingCycleForDate(customDate).endDate}).
                  {parseLocalDate(customDate).getDate() >= 26 && ' [حصص من يوم 26 تُرحل للشهر الجديد]'}
                </p>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">اختر الطالب*</label>
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900"
                >
                  {db.students.length === 0 ? (
                    <option value="">لا يوجد طلاب مسجلون</option>
                  ) : (
                    db.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nameAr} ({s.grade || 'غير محدد'} - متبقي {s.remainingSessions ?? 0} حصة)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">المعلم المحاضر للحصة*</label>
                <select
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-bold text-emerald-900 bg-emerald-50/50"
                >
                  {db.teachers.length === 0 ? (
                    <option value="">لا يوجد معلمون مسجلون</option>
                  ) : (
                    db.teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nameAr} ({Array.isArray(t.subjects) ? t.subjects.join('، ') : t.subjects || 'عام'})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">حالة الحضور*</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-bold"
                >
                  <option value="present">حاضر — خصم حصة من الطالب + أجر كامل للمعلم</option>
                  <option value="late">متأخر — خصم حصة من الطالب + أجر كامل للمعلم</option>
                  <option value="absent_excused">غائب بعذر — لا يُخصم من الطالب ولا يُحسب للمعلم</option>
                  <option value="absent_unexcused">غائب بدون عذر — خصم حصة من الطالب + نصف أجر للمعلم</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">ملاحظات المعلم / المشرف</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full border border-slate-200 p-2.5 rounded-xl font-medium"
                />
              </div>
            </div>

            {modalError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl font-bold text-xs">
                {modalError}
              </div>
            )}

            <div className="pt-3 border-t flex justify-end gap-2 text-xs font-bold">
              <button type="button" onClick={() => setIsAddOpen(false)} className="px-4 py-2 border rounded-xl cursor-pointer">
                إلغاء
              </button>
              <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl shadow-md cursor-pointer">
                حفظ وتسجيل السجل
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Modal (Super Admin Only) */}
      {deletingId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-black text-slate-900 mb-2 font-serif">تأكيد الحذف النهائي</h3>
            <p className="text-xs text-slate-600 mb-6">
              هل أنت متأكد من حذف سجل الحضور هذا؟ سيتم عكس أثره المحاسبي على الطالب والمعلم ويمكن استرجاعه لاحقاً من سجل العمليات.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button onClick={() => setDeletingId(null)} className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer">
                إلغاء
              </button>
              <button onClick={() => handleDelete(deletingId)} className="px-4 py-2 text-xs font-black bg-rose-600 text-white rounded-xl cursor-pointer">
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel Import Modal */}
      <ExcelImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} type="attendance" />
    </div>
  );
};
