import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { BarChart3, Download, Upload, Calendar, CheckCircle2, Users, Banknote, Receipt } from 'lucide-react';
import { exportToExcel } from '../utils/excelExporter';
import { ExcelImportModal } from '../components/ExcelImportModal';
import {
  getRecentAccountingCycles,
  getCurrentAccountingCycle,
  AccountingCycle,
  isDateInAccountingCycle,
  getAttendanceImpact,
  getTeacherCycleSessions,
} from '../utils/accountingUtils';

type ReportTab = 'attendance' | 'payrolls' | 'invoices';

export const ReportsModule: React.FC = () => {
  const { kpis, db, lang, currencySymbol } = useApp();

  const cycles = getRecentAccountingCycles(12, 6);
  const currentCycle = getCurrentAccountingCycle();
  const [selectedCycle, setSelectedCycle] = useState<AccountingCycle>(currentCycle);
  const [activeTab, setActiveTab] = useState<ReportTab>('attendance');
  const [importModalType, setImportModalType] = useState<'attendance' | 'payrolls' | 'invoices' | null>(null);

  const cycleAttendance = useMemo(
    () => (db.attendance || []).filter((a) => isDateInAccountingCycle(a.date, selectedCycle)),
    [db.attendance, selectedCycle]
  );

  const cycleSessions = useMemo(
    () => (db.sessions || []).filter((s) => isDateInAccountingCycle(s.date, selectedCycle)),
    [db.sessions, selectedCycle]
  );

  const cycleInvoices = useMemo(
    () => (db.invoices || []).filter((inv) => isDateInAccountingCycle(inv.createdAt || inv.dueDate, selectedCycle)),
    [db.invoices, selectedCycle]
  );

  const teacherReportRows = useMemo(() => {
    return (db.teachers || []).map((teacher) => {
      const savedPayroll = (db.payrolls || []).find(
        (p) => p.teacherId === teacher.id && p.month === selectedCycle.month && p.year === selectedCycle.year
      );
      const count = getTeacherCycleSessions(
        teacher.id,
        selectedCycle,
        db.attendance || [],
        db.sessions || [],
        teacher,
        db.payrolls || []
      );
      const rate = Number(savedPayroll?.ratePerSession || teacher.perSessionRate || teacher.hourlyRate || 200);
      const gross = Math.round(count * rate);
      const bonus = Number(savedPayroll?.bonus || 0);
      const deductions = Number(savedPayroll?.deductions || 0);
      const net = gross + bonus - deductions;
      return {
        teacherId: teacher.id,
        teacherNameAr: teacher.nameAr,
        sessionsCount: count,
        rate,
        gross,
        bonus,
        deductions,
        net,
        status: savedPayroll?.status === 'paid' || savedPayroll?.isSettled ? 'تم الصرف' : 'قيد الحساب',
      };
    });
  }, [db.teachers, db.payrolls, db.attendance, db.sessions, selectedCycle]);

  const presentCount = cycleAttendance.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attendanceRate = cycleAttendance.length > 0 ? Math.round((presentCount / cycleAttendance.length) * 100) : 100;
  const cyclePayrollTotal = teacherReportRows.reduce((sum, r) => sum + r.net, 0);

  const handleExportFullReport = () => {
    const data = [
      { 'المؤشر الأكاديمي': 'الدورة المحاسبية', 'القيمة الرقمية': selectedCycle.labelAr },
      { 'المؤشر الأكاديمي': 'تاريخ البداية (من يوم 26)', 'القيمة الرقمية': selectedCycle.startDate },
      { 'المؤشر الأكاديمي': 'تاريخ النهاية (إلى يوم 25)', 'القيمة الرقمية': selectedCycle.endDate },
      { 'المؤشر الأكاديمي': 'إجمالي حصص الدورة', 'القيمة الرقمية': cycleAttendance.length || cycleSessions.length },
      { 'المؤشر الأكاديمي': 'نسبة انضباط الحضور', 'القيمة الرقمية': `${attendanceRate}%` },
      { 'المؤشر الأكاديمي': 'إجمالي رواتب المعلمين للدورة', 'القيمة الرقمية': `${cyclePayrollTotal} ${currencySymbol}` },
      { 'المؤشر الأكاديمي': 'إجمالي الطلاب المسجلين', 'القيمة الرقمية': kpis.totalStudents },
      { 'المؤشر الأكاديمي': 'الطلاب النشطين', 'القيمة الرقمية': kpis.activeStudents },
    ];
    exportToExcel(data, `تقرير_الدورة_المحاسبية_${selectedCycle.shortLabelAr}`, 'تقرير الدورة');
  };

  const handleExportActiveSubList = () => {
    if (activeTab === 'attendance') {
      const data = cycleAttendance.map((a) => {
        const impact = getAttendanceImpact(a.status);
        return {
          'التاريخ': a.date,
          'الطالب': a.studentNameAr,
          'المعلم': a.teacherNameAr,
          'الحالة': impact.labelAr,
          'خصم الطالب': Math.abs(impact.studentDelta),
          'احتساب المعلم': impact.teacherSessionWeight,
          'الملاحظات': a.notes || '',
        };
      });
      exportToExcel(data, `تقرير_الحضور_${selectedCycle.shortLabelAr}`, 'الحضور');
    } else if (activeTab === 'payrolls') {
      const data = teacherReportRows.map((r) => ({
        'المعلم': r.teacherNameAr,
        'الحصص المحتسبة': r.sessionsCount,
        'سعر الحصة': r.rate,
        'الإجمالي': r.gross,
        'المكافآت': r.bonus,
        'الخصومات': r.deductions,
        'الصافي': r.net,
        'الحالة': r.status,
      }));
      exportToExcel(data, `تقرير_الرواتب_${selectedCycle.shortLabelAr}`, 'الرواتب');
    } else {
      const data = cycleInvoices.map((inv) => ({
        'رقم الفاتورة': inv.invoiceNumber,
        'الطالب': inv.studentNameAr,
        'ولي الأمر': inv.parentNameAr,
        'المبلغ': inv.amount,
        'المسدد': inv.paidAmount,
        'المتبقي': inv.remainingAmount,
        'العملة': inv.currency || 'EGP',
        'الحالة': inv.status,
      }));
      exportToExcel(data, `تقرير_الفواتير_${selectedCycle.shortLabelAr}`, 'الفواتير');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-purple-600" />
            <h2 className="text-xl font-extrabold text-slate-900 font-serif">
              {lang === 'ar' ? 'مركز التحليلات والتقارير المحاسبية' : 'Executive Accounting Reports Center'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            تقارير شاملة مبنية على الدورة المحاسبية (من يوم 26 إلى يوم 25 من الشهر التالي) مع تصدير واستيراد مباشر.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-slate-100 p-2 rounded-2xl border border-slate-200 text-xs font-bold">
            <Calendar className="w-4 h-4 text-purple-700 me-1" />
            <select
              value={`${selectedCycle.month}-${selectedCycle.year}`}
              onChange={(e) => {
                const [m, y] = e.target.value.split('-').map(Number);
                const found = cycles.find((c) => c.month === m && c.year === y);
                if (found) setSelectedCycle(found);
              }}
              className="bg-transparent border-none text-xs font-extrabold text-slate-900 focus:outline-none cursor-pointer"
            >
              {cycles.map((c) => (
                <option key={`${c.month}-${c.year}`} value={`${c.month}-${c.year}`}>
                  {c.labelAr}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => setImportModalType(activeTab)}
            className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4" />
            <span>رفع Excel</span>
          </button>

          <button
            onClick={handleExportFullReport}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>تصدير ملخص الدورة Excel</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="text-slate-500 text-xs font-bold">إجمالي حصص الدورة المحاسبية</div>
          <div className="text-2xl font-black text-purple-700">{cycleAttendance.length || cycleSessions.length} حصة</div>
          <p className="text-slate-400 text-[11px]">من {selectedCycle.startDate} إلى {selectedCycle.endDate}</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="text-slate-500 text-xs font-bold">نسبة انضباط حضور الحصص</div>
          <div className="text-2xl font-black text-emerald-700">{attendanceRate}%</div>
          <p className="text-slate-400 text-[11px]">مؤشر التزام الطلاب في الدورة</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="text-slate-500 text-xs font-bold">إجمالي مستحقات المعلمين للـ25 يوماً</div>
          <div className="text-2xl font-black text-blue-700">{cyclePayrollTotal.toLocaleString()} {currencySymbol}</div>
          <p className="text-slate-400 text-[11px]">شاملة قواعد الغياب بدون عذر (50%)</p>
        </div>

        <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="text-slate-500 text-xs font-bold">حالة الدورة المحاسبية</div>
          <div className="text-sm font-black text-slate-800">
            {selectedCycle.isCurrent ? 'جارية ومباشرة' : selectedCycle.isClosed ? 'مغلقة ومؤرشفة' : 'قادمة'}
          </div>
          <p className="text-slate-400 text-[11px]">تغلق تلقائياً في نهاية يوم 25</p>
        </div>
      </div>

      {/* Detailed Sub-Reports with Internal Filter Tabs + Upload/Download */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setActiveTab('attendance')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeTab === 'attendance' ? 'bg-purple-600 text-white shadow-sm' : 'bg-white text-slate-700 border border-slate-200'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>سجل حضور الدورة ({cycleAttendance.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('payrolls')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeTab === 'payrolls' ? 'bg-purple-600 text-white shadow-sm' : 'bg-white text-slate-700 border border-slate-200'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>مستحقات المعلمين ({teacherReportRows.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('invoices')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeTab === 'invoices' ? 'bg-purple-600 text-white shadow-sm' : 'bg-white text-slate-700 border border-slate-200'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>فواتير الدورة ({cycleInvoices.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setImportModalType(activeTab)}
              className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-[11px] font-bold flex items-center gap-1"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>رفع للقائمة</span>
            </button>
            <button
              onClick={handleExportActiveSubList}
              className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-[11px] font-bold flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل القائمة Excel</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'attendance' && (
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3 text-start">التاريخ</th>
                  <th className="p-3 text-start">الطالب</th>
                  <th className="p-3 text-start">المعلم</th>
                  <th className="p-3 text-center">الحالة</th>
                  <th className="p-3 text-center">خصم الطالب</th>
                  <th className="p-3 text-center">احتساب المعلم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cycleAttendance.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      لا توجد سجلات حضور مسجلة في هذه الدورة المحاسبية.
                    </td>
                  </tr>
                ) : (
                  cycleAttendance.map((a) => {
                    const impact = getAttendanceImpact(a.status);
                    return (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-bold text-slate-600">{a.date}</td>
                        <td className="p-3 font-bold text-slate-900">{a.studentNameAr}</td>
                        <td className="p-3 text-slate-700">{a.teacherNameAr}</td>
                        <td className="p-3 text-center font-bold">{impact.labelAr}</td>
                        <td className="p-3 text-center font-mono font-bold text-rose-700">
                          {impact.studentDelta !== 0 ? impact.studentDelta : '0'}
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-emerald-700">
                          {impact.teacherSessionWeight}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'payrolls' && (
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3 text-start">المعلم</th>
                  <th className="p-3 text-center">الحصص المحتسبة</th>
                  <th className="p-3 text-center">سعر الحصة</th>
                  <th className="p-3 text-center">المكافآت / الخصومات</th>
                  <th className="p-3 text-center">صافي المستحق</th>
                  <th className="p-3 text-center">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teacherReportRows.map((row) => (
                  <tr key={row.teacherId} className="hover:bg-slate-50">
                    <td className="p-3 font-bold text-slate-900 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-purple-600" />
                      <span>{row.teacherNameAr}</span>
                    </td>
                    <td className="p-3 text-center font-mono font-bold">{row.sessionsCount}</td>
                    <td className="p-3 text-center font-mono">{row.rate} {currencySymbol}</td>
                    <td className="p-3 text-center font-mono text-[11px]">
                      +{row.bonus} / -{row.deductions}
                    </td>
                    <td className="p-3 text-center font-mono font-black text-blue-700">
                      {row.net.toLocaleString()} {currencySymbol}
                    </td>
                    <td className="p-3 text-center font-bold">{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'invoices' && (
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-3 text-start">رقم الفاتورة</th>
                  <th className="p-3 text-start">الطالب</th>
                  <th className="p-3 text-center">المبلغ</th>
                  <th className="p-3 text-center">المسدد</th>
                  <th className="p-3 text-center">المتبقي</th>
                  <th className="p-3 text-center">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cycleInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      لا توجد فواتير مسجلة خلال هذه الدورة المحاسبية.
                    </td>
                  </tr>
                ) : (
                  cycleInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold">{inv.invoiceNumber}</td>
                      <td className="p-3 font-bold text-slate-900">{inv.studentNameAr}</td>
                      <td className="p-3 text-center font-mono">{inv.amount} {inv.currency || 'EGP'}</td>
                      <td className="p-3 text-center font-mono text-emerald-700">{inv.paidAmount}</td>
                      <td className="p-3 text-center font-mono text-rose-700">{inv.remainingAmount}</td>
                      <td className="p-3 text-center font-bold">{inv.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {importModalType && (
        <ExcelImportModal
          isOpen={true}
          onClose={() => setImportModalType(null)}
          type={importModalType}
          titleAr={
            importModalType === 'attendance'
              ? 'استيراد سجل الحضور والغياب من Excel'
              : importModalType === 'payrolls'
              ? 'استيراد مسير الرواتب من Excel'
              : 'استيراد الفواتير من Excel'
          }
        />
      )}
    </div>
  );
};
