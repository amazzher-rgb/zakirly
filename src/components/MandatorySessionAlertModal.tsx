import React, { useState, useEffect } from 'react';
import {
  BellRing,
  CheckCircle2,
  XCircle,
  CalendarClock,
  Clock,
  Globe,
  User,
  GraduationCap,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatTime12H,
  convertEgyptTimeToCountry,
  getEgyptDateString,
  normalizeTo24H,
} from '../utils/timeUtils';

const WEEK_DAYS_AR = [
  { id: 'saturday', ar: 'السبت', dayNum: 6 },
  { id: 'sunday', ar: 'الأحد', dayNum: 0 },
  { id: 'monday', ar: 'الإثنين', dayNum: 1 },
  { id: 'tuesday', ar: 'الثلاثاء', dayNum: 2 },
  { id: 'wednesday', ar: 'الأربعاء', dayNum: 3 },
  { id: 'thursday', ar: 'الخميس', dayNum: 4 },
  { id: 'friday', ar: 'الجمعة', dayNum: 5 },
];

export const MandatorySessionAlertModal: React.FC = () => {
  const {
    activeAlertSession,
    pendingAlertCount,
    resolveSessionAlert,
    role,
    currentUser,
    db,
  } = useApp();

  const [mode, setMode] = useState<'choice' | 'completed' | 'not_completed' | 'reschedule'>('choice');
  const [completedStatus, setCompletedStatus] = useState<'present' | 'late'>('present');
  const [notCompletedReason, setNotCompletedReason] = useState<'absent_excused' | 'absent_unexcused' | 'cancelled'>('absent_excused');
  const [rescheduleDate, setRescheduleDate] = useState(getEgyptDateString());
  const [rescheduleDayAr, setRescheduleDayAr] = useState('السبت');
  const [rescheduleEgyptTime, setRescheduleEgyptTime] = useState('17:00');
  const [rescheduleStudentTime, setRescheduleStudentTime] = useState('17:00');
  const [studentTimeManual, setStudentTimeManual] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const studentObj = activeAlertSession
    ? (db.students || []).find(
        (s) => s.id === activeAlertSession.studentId || s.nameAr === activeAlertSession.studentNameAr
      )
    : undefined;

  const studentCountry = activeAlertSession?.studentCountry || studentObj?.country || 'EG';

  useEffect(() => {
    if (!activeAlertSession) return;
    setMode('choice');
    setCompletedStatus('present');
    setNotCompletedReason('absent_excused');
    setRescheduleDate(getEgyptDateString());
    setRescheduleDayAr(activeAlertSession.dayNameAr || 'السبت');
    const baseEgypt = normalizeTo24H(activeAlertSession.egyptTime || activeAlertSession.startTime || '17:00');
    setRescheduleEgyptTime(baseEgypt);
    const conv = convertEgyptTimeToCountry(baseEgypt, studentCountry);
    const savedTimeStr =
      typeof activeAlertSession.studentTime === 'string'
        ? activeAlertSession.studentTime
        : (activeAlertSession.studentTime as any)?.time24;
    setRescheduleStudentTime(savedTimeStr || conv.time24);
    setStudentTimeManual(false);
    setNotes('');
  }, [activeAlertSession?.id, studentCountry]);

  useEffect(() => {
    if (!studentTimeManual && rescheduleEgyptTime) {
      const conv = convertEgyptTimeToCountry(rescheduleEgyptTime, studentCountry);
      setRescheduleStudentTime(conv.time24);
    }
  }, [rescheduleEgyptTime, studentCountry, studentTimeManual]);

  if (!activeAlertSession || role === 'super_admin' || currentUser?.role === 'super_admin') return null;

  const egyptTime24 = normalizeTo24H(activeAlertSession.egyptTime || activeAlertSession.startTime || '17:00');
  const converted = convertEgyptTimeToCountry(egyptTime24, studentCountry);
  const savedStudentTimeStr =
    typeof activeAlertSession.studentTime === 'string'
      ? activeAlertSession.studentTime
      : (activeAlertSession.studentTime as any)?.time24;
  const displayStudentTime = savedStudentTimeStr || converted.time24;

  const handleConfirmCompleted = async () => {
    setSubmitting(true);
    try {
      await resolveSessionAlert({
        sessionId: activeAlertSession.id,
        outcome: 'completed',
        attendanceStatus: completedStatus,
        notes,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmNotCompleted = async () => {
    setSubmitting(true);
    try {
      await resolveSessionAlert({
        sessionId: activeAlertSession.id,
        outcome: 'not_completed',
        attendanceStatus: notCompletedReason === 'cancelled' ? undefined : notCompletedReason,
        notes,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleDate || !rescheduleEgyptTime) return;
    setSubmitting(true);
    try {
      const matchedDay = WEEK_DAYS_AR.find((d) => d.ar === rescheduleDayAr) || WEEK_DAYS_AR[0];
      await resolveSessionAlert({
        sessionId: activeAlertSession.id,
        outcome: 'rescheduled',
        rescheduleDate,
        rescheduleDayOfWeek: matchedDay.id,
        rescheduleDayNameAr: matchedDay.ar,
        rescheduleDayNum: matchedDay.dayNum,
        rescheduleEgyptTime,
        rescheduleStudentTime,
        studentTimeManual,
        notes,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      dir="rtl"
    >
      <div className="bg-white rounded-3xl shadow-2xl border-2 border-indigo-200 w-full max-w-lg overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Header — Non-dismissible */}
        <div className="bg-gradient-to-l from-indigo-700 via-blue-700 to-sky-600 p-4 sm:p-5 text-white">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 animate-pulse">
                <BellRing className="w-6 h-6 text-white" />
              </div>
              <div>
                <h2 className="text-base font-black">تأكيد إلزامي لحالة الحصة</h2>
                <p className="text-[11px] text-blue-100 font-semibold mt-0.5">
                  يجب تسجيل حالة الحصة قبل الانتقال إلى أي صفحة أخرى
                </p>
              </div>
            </div>
            {pendingAlertCount > 1 && (
              <span className="px-2.5 py-1 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-black shrink-0">
                متبقي {pendingAlertCount} حصص
              </span>
            )}
          </div>
        </div>

        {/* Session Info Card */}
        <div className="p-4 sm:p-5 space-y-4">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-100">
                {activeAlertSession.subjectNameAr || 'حصة دراسية'}
              </span>
              <span className="text-[11px] font-mono font-bold text-slate-500">
                {activeAlertSession.dayNameAr || activeAlertSession.date}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-2 bg-white p-2 rounded-xl border border-slate-100">
                <User className="w-4 h-4 text-blue-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-400 font-bold">الطالب</div>
                  <div className="font-black text-slate-800 truncate">{activeAlertSession.studentNameAr}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 bg-white p-2 rounded-xl border border-slate-100">
                <GraduationCap className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-400 font-bold">المعلم</div>
                  <div className="font-black text-slate-800 truncate">{activeAlertSession.teacherNameAr}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-1.5 bg-blue-50/70 text-blue-900 px-2.5 py-1.5 rounded-xl border border-blue-100">
                <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="font-bold">مصر: {formatTime12H(egyptTime24)}</span>
              </div>
              <div className="flex items-center gap-1.5 bg-emerald-50/70 text-emerald-900 px-2.5 py-1.5 rounded-xl border border-emerald-100">
                <Globe className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="font-bold truncate">
                  {converted.countryNameAr}: {formatTime12H(displayStudentTime)}
                </span>
              </div>
            </div>
          </div>

          {/* Step 1: Primary 3-Way Choice */}
          {mode === 'choice' && (
            <div className="space-y-2.5">
              <p className="text-xs font-black text-slate-700 text-center">
                هل تمت هذه الحصة في موعدها أم لم تتم أم تم تأجيلها؟
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode('completed')}
                  className="p-3.5 rounded-2xl bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 border-2 border-emerald-200 hover:border-emerald-600 flex flex-col items-center gap-1.5 transition-all cursor-pointer group"
                >
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 group-hover:text-white" />
                  <span className="text-xs font-black">تمت الحصة</span>
                  <span className="text-[10px] opacity-80">حاضر / متأخر</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('not_completed')}
                  className="p-3.5 rounded-2xl bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-800 border-2 border-rose-200 hover:border-rose-600 flex flex-col items-center gap-1.5 transition-all cursor-pointer group"
                >
                  <XCircle className="w-6 h-6 text-rose-600 group-hover:text-white" />
                  <span className="text-xs font-black">لم تتم الحصة</span>
                  <span className="text-[10px] opacity-80">غياب بعذر / بدون عذر</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('reschedule')}
                  className="p-3.5 rounded-2xl bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-800 border-2 border-amber-200 hover:border-amber-500 flex flex-col items-center gap-1.5 transition-all cursor-pointer group"
                >
                  <CalendarClock className="w-6 h-6 text-amber-600 group-hover:text-white" />
                  <span className="text-xs font-black">مؤجلة لموعد جديد</span>
                  <span className="text-[10px] opacity-80">تسجيل الموعد الجديد</span>
                </button>
              </div>
            </div>
          )}

          {/* Step 2A: Completed Details */}
          {mode === 'completed' && (
            <div className="space-y-3 bg-emerald-50/50 p-3.5 rounded-2xl border border-emerald-200">
              <div className="text-xs font-black text-emerald-900">تأكيد إكمال الحصة وتسميعها في سجل الحضور:</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCompletedStatus('present')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-black border-2 transition-all cursor-pointer ${
                    completedStatus === 'present'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  حاضر (خصم حصة + أجر كامل)
                </button>
                <button
                  type="button"
                  onClick={() => setCompletedStatus('late')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-black border-2 transition-all cursor-pointer ${
                    completedStatus === 'late'
                      ? 'bg-amber-500 text-white border-amber-500 shadow'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  متأخر (خصم حصة + أجر كامل)
                </button>
              </div>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات اختيارية حول الحصة..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('choice')}
                  className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  رجوع
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmCompleted}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow cursor-pointer"
                >
                  {submitting ? 'جاري الحفظ...' : 'تأكيد وتسجيل تمت الحصة'}
                </button>
              </div>
            </div>
          )}

          {/* Step 2B: Not Completed Details */}
          {mode === 'not_completed' && (
            <div className="space-y-3 bg-rose-50/50 p-3.5 rounded-2xl border border-rose-200">
              <div className="text-xs font-black text-rose-900">اختر سبب عدم إتمام الحصة (يسمع آلياً في الحضور والرواتب):</div>
              <div className="space-y-2">
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-blue-400">
                  <input
                    type="radio"
                    name="notCompReason"
                    checked={notCompletedReason === 'absent_excused'}
                    onChange={() => setNotCompletedReason('absent_excused')}
                    className="mt-0.5 accent-blue-600"
                  />
                  <div>
                    <div className="text-xs font-black text-slate-800">غائب بعذر</div>
                    <div className="text-[11px] text-slate-500">لا تُخصم من رصيد الطالب ولا تُحسب للمعلم (0 / 0)</div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-rose-400">
                  <input
                    type="radio"
                    name="notCompReason"
                    checked={notCompletedReason === 'absent_unexcused'}
                    onChange={() => setNotCompletedReason('absent_unexcused')}
                    className="mt-0.5 accent-rose-600"
                  />
                  <div>
                    <div className="text-xs font-black text-rose-700">غائب بدون عذر</div>
                    <div className="text-[11px] text-slate-500">تُخصم حصة كاملة من الطالب ويُحسب نصف أجر الحصة للمعلم (0.5)</div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer hover:border-slate-400">
                  <input
                    type="radio"
                    name="notCompReason"
                    checked={notCompletedReason === 'cancelled'}
                    onChange={() => setNotCompletedReason('cancelled')}
                    className="mt-0.5 accent-slate-600"
                  />
                  <div>
                    <div className="text-xs font-black text-slate-700">لم تتم / ملغاة لظرف فني</div>
                    <div className="text-[11px] text-slate-500">تسجيل عدم الإتمام بدون خصم وبدون احتساب أجر</div>
                  </div>
                </label>
              </div>

              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="سبب الغياب أو ملاحظات..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('choice')}
                  className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  رجوع
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmNotCompleted}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow cursor-pointer"
                >
                  {submitting ? 'جاري التسجيل...' : 'تأكيد تسجيل لم تتم'}
                </button>
              </div>
            </div>
          )}

          {/* Step 2C: Reschedule to New Date & Time */}
          {mode === 'reschedule' && (
            <form onSubmit={handleConfirmReschedule} className="space-y-3 bg-amber-50/60 p-3.5 rounded-2xl border border-amber-200">
              <div className="text-xs font-black text-amber-900">تسجيل الموعد الجديد للحصة المؤجلة:</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">اليوم الجديد</label>
                  <select
                    value={rescheduleDayAr}
                    onChange={(e) => setRescheduleDayAr(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"
                  >
                    {WEEK_DAYS_AR.map((d) => (
                      <option key={d.id} value={d.ar}>{d.ar}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">تاريخ الموعد الجديد</label>
                  <input
                    type="date"
                    required
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-blue-800 mb-1">توقيت مصر الجديد</label>
                  <input
                    type="time"
                    required
                    value={rescheduleEgyptTime}
                    onChange={(e) => setRescheduleEgyptTime(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-blue-200 rounded-xl text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-emerald-800 mb-1">
                    توقيت الطالب ({converted.countryNameAr})
                  </label>
                  <input
                    type="time"
                    required
                    value={rescheduleStudentTime}
                    onChange={(e) => {
                      setStudentTimeManual(true);
                      setRescheduleStudentTime(e.target.value);
                    }}
                    className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-bold"
                  />
                </div>
              </div>

              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="سبب التأجيل..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('choice')}
                  className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  رجوع
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black shadow cursor-pointer"
                >
                  {submitting ? 'جاري حفظ التأجيل...' : 'حفظ الموعد المؤجل الجديد'}
                </button>
              </div>
            </form>
          )}

          <div className="flex items-center gap-2 text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>لا يمكن إغلاق هذا التنبيه أو الانتقال لقائمة أخرى قبل اختيار وتأكيد حالة الحصة.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
