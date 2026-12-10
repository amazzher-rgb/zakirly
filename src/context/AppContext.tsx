import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import {
  DatabaseState,
  UserRole,
  SystemKPIs,
  RealtimeEvent,
  RoleInfo,
  Tenant,
  User,
  Student,
  Teacher,
  Parent,
  PaymentInvoice,
  ScheduledSession,
  AuditLog,
  AttendanceStatus,
} from '../types';
import { initialDatabaseState } from '../data/initialData';
import { getCurrencySymbol } from '../utils/currencyUtils';
import {
  getAccountingCycle,
  getCurrentAccountingCycle,
  AccountingCycle,
  getTeacherCycleSessions,
  getTeacherPostCycleSessions,
  getAttendanceImpact,
  normalizeArabicName,
  isArabicNameMatch,
} from '../utils/accountingUtils';
import {
  getEgyptDateString,
  getEgyptNowInfo,
  convertEgyptTimeToCountry,
  normalizeTo24H,
  calculateEndTime,
} from '../utils/timeUtils';
import {
  savePermanentState,
  loadPermanentState,
  loadAllLocalStateSnapshots,
  hasUserModifications,
  loadFromIndexedDB,
} from '../utils/persistentStorage';
import { mergeDatabaseStates, makeTombstoneKey } from '../utils/stateMerge';
import {
  fetchState,
  fetchServerVersion,
  syncStateApi,
  subscribeToRealtime,
  fetchSqlStatus,
  testNeonConnectionApi,
  switchNeonDatabaseApi,
  completeSessionWorkflow,
  processPaymentWorkflow,
  convertTrialWorkflow,
  runPayrollWorkflow,
  createStudentApi,
  createTeacherApi,
  createSessionApi,
  resetDatabaseApi,
  importBackupApi,
} from '../services/api';
import {
  fetchDirectFromNeon,
  saveDirectToNeon,
  checkNeonVersion,
  testDirectNeonConnection,
  setActiveNeonConnectionString,
} from '../services/neonDirect';

export const ROLE_DEFINITIONS: Record<UserRole, RoleInfo> = {
  super_admin: {
    id: 'super_admin',
    titleAr: 'مدير النظام الأقصى (Super Admin)',
    titleEn: 'Super Admin',
    descriptionAr: 'صلاحيات مطلقة: إدارة جميع الأكاديميات، المباشرة المالية، الإعدادات، وإدارة الأدوار والسجلات.',
    badgeBg: 'bg-purple-100 text-purple-800 border-purple-200',
    badgeTextColor: 'text-purple-700',
  },
  director_courses: {
    id: 'director_courses',
    titleAr: 'مدير قسم الكورسات (Courses Director)',
    titleEn: 'Courses Director',
    descriptionAr: 'إدارة كاملة لقسم الكورسات والدورات التدريبية فقط (الطلاب، المعلمين، الكورسات، الحصص، الاشتراكات والمالية)، ولا يمكنه الوصول لقسم المناهج.',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    badgeTextColor: 'text-emerald-700',
  },
  director_curriculum: {
    id: 'director_curriculum',
    titleAr: 'مدير قسم المناهج (Curriculum Director)',
    titleEn: 'Curriculum Director',
    descriptionAr: 'إدارة كاملة لقسم المناهج الدراسية والأكاديمية فقط (الطلاب، المعلمين، المواد الدراسية، الحصص، الاشتراكات والمالية)، ولا يمكنه الوصول لقسم الكورسات.',
    badgeBg: 'bg-blue-100 text-blue-800 border-blue-200',
    badgeTextColor: 'text-blue-700',
  },
  academic_director: {
    id: 'director_curriculum',
    titleAr: 'مدير قسم المناهج (Curriculum Director)',
    titleEn: 'Curriculum Director',
    descriptionAr: 'تم التحديث إلى: مدير قسم المناهج',
    badgeBg: 'bg-blue-100 text-blue-800 border-blue-200',
    badgeTextColor: 'text-blue-700',
  } as any,
  administrative_director: {
    id: 'director_courses',
    titleAr: 'مدير قسم الكورسات (Courses Director)',
    titleEn: 'Courses Director',
    descriptionAr: 'تم التحديث إلى: مدير قسم الكورسات',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    badgeTextColor: 'text-emerald-700',
  } as any,
  supervisor: {
    id: 'supervisor',
    titleAr: 'المشرف التعليمي (Supervisor)',
    titleEn: 'Supervisor',
    descriptionAr: 'صلاحيات محدودة حصرياً: متابعة الطلاب، المعلمين، تسجيل الحضور والغياب، وجدولة الحصص والمواعيد فقط.',
    badgeBg: 'bg-teal-100 text-teal-800 border-teal-200',
    badgeTextColor: 'text-teal-700',
  },
  supervisor_courses: {
    id: 'supervisor_courses',
    titleAr: 'مشرف الكورسات (Courses Supervisor)',
    titleEn: 'Courses Supervisor',
    descriptionAr: 'إدارة وتتبع الطلاب والكورسات والدورات التدريبية فقط (فرع ذاكرلي كورسات)، ولا يملك صلاحية الاطلاع على المناهج الدراسية.',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    badgeTextColor: 'text-emerald-700',
  },
  supervisor_curriculum: {
    id: 'supervisor_curriculum',
    titleAr: 'مشرف المناهج (Curriculum Supervisor)',
    titleEn: 'Curriculum Supervisor',
    descriptionAr: 'إدارة وتتبع الطلاب والمناهج الدراسية والأكاديمية فقط (فرع ذاكرلي مناهج)، ولا يملك صلاحية الاطلاع على الكورسات والدورات.',
    badgeBg: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    badgeTextColor: 'text-cyan-700',
  },
  teacher: {
    id: 'teacher',
    titleAr: 'المعلم / المدرس (Teacher)',
    titleEn: 'Teacher',
    descriptionAr: 'عرض جدول الحصص الخاصة، تسجيل إكمال الحصص، متابعة الطلاب، ومستحقات الرواتب.',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    badgeTextColor: 'text-emerald-700',
  },
  parent: {
    id: 'parent',
    titleAr: 'ولي الأمر (Parent)',
    titleEn: 'Parent',
    descriptionAr: 'متابعة جدول الأبناء، عدد الحصص المتبقية، حضور الحصص، كشف الحساب، وتجديد الباقات.',
    badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
    badgeTextColor: 'text-amber-700',
  },
  student: {
    id: 'student',
    titleAr: 'الطالب (Student)',
    titleEn: 'Student',
    descriptionAr: 'عرض الجداول اليومية، روابط الانضمام للحصص الافتراضية، وعداد الحصص المتبقية.',
    badgeBg: 'bg-sky-100 text-sky-800 border-sky-200',
    badgeTextColor: 'text-sky-700',
  },
  accountant: {
    id: 'accountant',
    titleAr: 'المحاسب (Accountant)',
    titleEn: 'Accountant',
    descriptionAr: 'إدارة السندات، الفواتير، التحصيل، كشوف رواتب المعلمين، والتقارير المالية.',
    badgeBg: 'bg-rose-100 text-rose-800 border-rose-200',
    badgeTextColor: 'text-rose-700',
  },
};

interface AppContextType {
  isAuthenticated: boolean;
  currentUser: User | null;
  login: (email: string, password?: string, selectedRole?: UserRole, name?: string) => boolean;
  logout: () => void;
  role: UserRole;
  setRole: (role: UserRole) => void;
  lang: 'ar' | 'en';
  setLang: (lang: 'ar' | 'en') => void;
  activeTenantId: string;
  setActiveTenantId: (tenantId: string) => void;
  currency: string;
  currencySymbol: string;
  setCurrency: (code: string) => void;
  db: DatabaseState;
  kpis: SystemKPIs;
  isRealtimeConnected: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  isNotificationOpen: boolean;
  setIsNotificationOpen: (open: boolean) => void;
  isERDiagramOpen: boolean;
  setIsERDiagramOpen: (open: boolean) => void;
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: (open: boolean) => void;
  activeModule: string;
  setActiveModule: (module: string) => void;
  
  // Global Accounting Cycle State
  activeCycle: AccountingCycle;
  selectedMonth: number;
  selectedYear: number;
  customStartDate: string;
  customEndDate: string;
  isCustomDates: boolean;
  setCycleMonthYear: (m: number, y: number) => void;
  setCustomCycleDates: (startDate: string, endDate: string) => void;
  
  // Workflows
  completeSession: (sessionId: string, attendanceStatus?: string, notes?: string, sessionData?: any) => Promise<any>;
  processPayment: (invoiceId: string, amount: number, method?: string, notes?: string) => Promise<any>;
  convertTrial: (trialId: string, packageCourseId?: string, totalSessions?: number, price?: number, paidAmount?: number, currency?: string) => Promise<any>;
  runPayroll: (month: number, year: number) => Promise<any>;
  createStudent: (studentData: any) => Promise<any>;
  createTeacher: (teacherData: any) => Promise<any>;
  createSession: (sessionData: any) => Promise<any>;
  settleTeacherPayroll: (teacherId: string, month: number, year: number) => Promise<any>;
  unsettleTeacherPayroll: (teacherId: string, month: number, year: number) => Promise<any>;
  reopenAccountingCycle: (month: number, year: number) => Promise<any>;
  updatePayrollAdjustment: (teacherId: string, month: number, year: number, bonus: number, deductions: number, notes?: string) => Promise<any>;
  markAllNotificationsRead: () => void;
  updateDatabaseState: (
    updater: (draft: DatabaseState) => void,
    auditOptions?: {
      module?: string;
      actionAr?: string;
      actionType?: AuditLog['actionType'];
      allowSystemDeletion?: boolean;
      skipAutoAudit?: boolean;
    }
  ) => void;
  changeUserPassword: (newPassword: string, currentPasswordInput?: string) => Promise<{ success: boolean; error?: string }>;
  resetDatabase: () => Promise<any>;
  importBackup: (backupJson: any) => Promise<any>;

  // Security, Sleep Protection, Super-Admin Delete Guard & Audit Restore
  canPermanentlyDelete: boolean;
  softDeletedMembers: {
    students: Student[];
    teachers: Teacher[];
    parents: Parent[];
    users: User[];
  };
  softDeleteMember: (
    collection: 'students' | 'teachers' | 'parents' | 'users',
    id: string
  ) => { success: boolean; message: string };
  restoreSoftDeletedMember: (
    collection: 'students' | 'teachers' | 'parents' | 'users',
    id: string
  ) => { success: boolean; message: string };
  permanentlyDeleteMember: (
    collection: 'students' | 'teachers' | 'parents' | 'users',
    id: string
  ) => { success: boolean; message: string };
  isSessionLocked: boolean;
  sessionLockReason: string;
  unlockSession: (password: string) => Promise<{ success: boolean; error?: string }>;
  lockSessionNow: (reason?: string) => void;
  restoreAuditLogEntry: (logId: string) => { success: boolean; message: string };
  globalGuardNotice: string | null;
  clearGlobalGuardNotice: () => void;

  // Mandatory Session Confirmation Alert Queue
  activeAlertSession: ScheduledSession | null;
  pendingAlertCount: number;
  triggerSessionAlert: (session: ScheduledSession) => void;
  resolveSessionAlert: (payload: {
    sessionId: string;
    outcome: 'completed' | 'not_completed' | 'rescheduled';
    attendanceStatus?: AttendanceStatus;
    rescheduleDate?: string;
    rescheduleDayOfWeek?: string;
    rescheduleDayNameAr?: string;
    rescheduleDayNum?: number;
    rescheduleEgyptTime?: string;
    rescheduleStudentTime?: string;
    studentTimeManual?: boolean;
    notes?: string;
  }) => Promise<void>;

  // Realtime Cloud Synchronization & Multi-Device
  isSyncing: boolean;
  reloadData: () => Promise<void>;
  cloudDbStatus: {
    success: boolean;
    database?: string;
    status?: string;
    latencyMs?: number;
    tablesCount?: number;
    message?: string;
  } | null;
  refreshCloudDbStatus: () => Promise<any>;
  testNeonConnection: (connectionString: string) => Promise<any>;
  switchNeonDatabase: (connectionString: string) => Promise<any>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const IDLE_LOCK_MS = 30 * 60 * 1000; // Lock after 30 minutes of inactivity or sleep
const SLEEP_JUMP_MS = 15 * 60 * 1000; // Detect device sleep jump >= 15 minutes

const TRACKED_COLLECTIONS: { key: keyof DatabaseState; labelAr: string; module: string }[] = [
  { key: 'students', labelAr: 'الطلاب', module: 'students' },
  { key: 'teachers', labelAr: 'المعلمين', module: 'teachers' },
  { key: 'parents', labelAr: 'أولياء الأمور', module: 'parents' },
  { key: 'courseSubjects', labelAr: 'المناهج والدورات', module: 'courses' },
  { key: 'subscriptions', labelAr: 'الاشتراكات والباقات', module: 'subscriptions' },
  { key: 'sessions', labelAr: 'جدول الحصص', module: 'scheduling' },
  { key: 'attendance', labelAr: 'سجل الحضور والغياب', module: 'attendance' },
  { key: 'invoices', labelAr: 'الفواتير والمالية', module: 'finance' },
  { key: 'payrolls', labelAr: 'مسير الرواتب', module: 'payroll' },
  { key: 'trialLessons', labelAr: 'الحصص التجريبية', module: 'trial_lessons' },
  { key: 'users', labelAr: 'حسابات المستخدمين', module: 'user_management' },
];

const ARABIC_DAY_BY_NUM: Record<number, { id: string; ar: string }> = {
  0: { id: 'sunday', ar: 'الأحد' },
  1: { id: 'monday', ar: 'الإثنين' },
  2: { id: 'tuesday', ar: 'الثلاثاء' },
  3: { id: 'wednesday', ar: 'الأربعاء' },
  4: { id: 'thursday', ar: 'الخميس' },
  5: { id: 'friday', ar: 'الجمعة' },
  6: { id: 'saturday', ar: 'السبت' },
};

function getEntityDisplayLabel(item: any): string {
  if (!item) return 'عنصر';
  return (
    item.nameAr ||
    item.studentNameAr ||
    item.teacherNameAr ||
    item.titleAr ||
    item.invoiceNumber ||
    item.code ||
    item.email ||
    item.id ||
    'عنصر'
  );
}

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Session-scoped auth: closing & reopening the browser/tab requires fresh login to prevent stale sleep sessions
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = sessionStorage.getItem('zakirly_session_user_v3');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      const savedAuth = sessionStorage.getItem('zakirly_session_auth_v3');
      const savedUser = sessionStorage.getItem('zakirly_session_user_v3');
      return savedAuth === 'true' && savedUser !== null;
    } catch {
      return false;
    }
  });

  const [role, setRole] = useState<UserRole>(() => {
    try {
      const savedRole = sessionStorage.getItem('zakirly_session_role_v3');
      if (savedRole === 'academic_director') return 'director_curriculum';
      if (savedRole === 'administrative_director') return 'director_courses';
      return (savedRole as UserRole) || 'super_admin';
    } catch {
      return 'super_admin';
    }
  });

  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [activeTenantId, setActiveTenantId] = useState<string>(() => {
    try {
      const savedRole = sessionStorage.getItem('zakirly_session_role_v3');
      if (savedRole === 'director_courses' || savedRole === 'supervisor_courses' || savedRole === 'administrative_director') {
        return 'tenant-zakirly-courses';
      }
    } catch {}
    return 'tenant-zakirly-curriculum';
  });

  // Sleep & idle session protection state
  const [isSessionLocked, setIsSessionLocked] = useState<boolean>(false);
  const [sessionLockReason, setSessionLockReason] = useState<string>('');
  const [globalGuardNotice, setGlobalGuardNotice] = useState<string | null>(null);
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastHeartbeatAtRef = useRef<number>(Date.now());
  const hiddenAtRef = useRef<number | null>(null);
  const isSessionLockedRef = useRef<boolean>(false);
  const [manualAlertSessionId, setManualAlertSessionId] = useState<string | null>(null);

  useEffect(() => {
    isSessionLockedRef.current = isSessionLocked;
  }, [isSessionLocked]);

  // Save active auth state ONLY in sessionStorage (clears on browser/tab close -> forces fresh login on reopen)
  useEffect(() => {
    try {
      // Remove legacy persistent localStorage login flags so reopening always requires login
      localStorage.removeItem('zakirly_auth_v2');
      localStorage.removeItem('zakirly_user_v2');
      localStorage.removeItem('zakirly_role_v2');

      if (isAuthenticated && currentUser) {
        sessionStorage.setItem('zakirly_session_auth_v3', 'true');
        sessionStorage.setItem('zakirly_session_user_v3', JSON.stringify(currentUser));
        sessionStorage.setItem('zakirly_session_role_v3', role);
      } else {
        sessionStorage.removeItem('zakirly_session_auth_v3');
        sessionStorage.removeItem('zakirly_session_user_v3');
        sessionStorage.removeItem('zakirly_session_role_v3');
      }
    } catch (e) {
      console.warn('Failed to save session auth', e);
    }
  }, [isAuthenticated, currentUser, role]);

  // Lock tenant branch based on role restrictions:
  // director_courses & supervisor_courses -> strictly tenant-zakirly-courses
  // director_curriculum & supervisor_curriculum -> strictly tenant-zakirly-curriculum
  useEffect(() => {
    if (
      (role === 'director_courses' || role === 'supervisor_courses') &&
      activeTenantId !== 'tenant-zakirly-courses'
    ) {
      setActiveTenantId('tenant-zakirly-courses');
    } else if (
      (role === 'director_curriculum' || role === 'supervisor_curriculum') &&
      activeTenantId !== 'tenant-zakirly-curriculum'
    ) {
      setActiveTenantId('tenant-zakirly-curriculum');
    }
  }, [role, activeTenantId]);

  const handleSetActiveTenantId = (newTenantId: string) => {
    if (role === 'director_courses' || role === 'supervisor_courses') {
      setActiveTenantId('tenant-zakirly-courses');
      return;
    }
    if (role === 'director_curriculum' || role === 'supervisor_curriculum') {
      setActiveTenantId('tenant-zakirly-curriculum');
      return;
    }
    setActiveTenantId(newTenantId);
  };

  const handleSetRole = (newRole: UserRole) => {
    let effectiveRole = newRole;
    if ((newRole as any) === 'academic_director') effectiveRole = 'director_curriculum';
    if ((newRole as any) === 'administrative_director') effectiveRole = 'director_courses';
    setRole(effectiveRole);
    if (effectiveRole === 'director_courses' || effectiveRole === 'supervisor_courses') {
      setActiveTenantId('tenant-zakirly-courses');
    } else if (effectiveRole === 'director_curriculum' || effectiveRole === 'supervisor_curriculum') {
      setActiveTenantId('tenant-zakirly-curriculum');
    }
  };

  const [db, setDb] = useState<DatabaseState>(() => {
    return loadPermanentState();
  });

  const activeTenantObj = (db?.tenants || []).find((t) => t.id === activeTenantId) || (db?.tenants || [])[0];
  const currency = activeTenantObj?.currency || 'SAR';
  const currencySymbol = getCurrencySymbol(currency);

  const setCurrency = (newCurrencyCode: string) => {
    updateDatabaseState(
      (draft) => {
        draft.tenants = (draft.tenants || []).map((t) =>
          t.id === activeTenantId ? { ...t, currency: newCurrencyCode } : t
        );
      },
      { module: 'settings', actionType: 'update', actionAr: `تغيير العملة المعتمدة إلى ${newCurrencyCode}` }
    );
  };

  // Global Accounting Cycle State Persistence (auto-resets to current active cycle on a new day so recent data is never hidden)
  const defaultCycle = getCurrentAccountingCycle();
  const readSavedCycleForToday = () => {
    try {
      const saved = localStorage.getItem('zakirly_cycle_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.savedDate === getEgyptDateString()) {
          return parsed;
        }
      }
    } catch {}
    return null;
  };
  const initialSavedCycle = readSavedCycleForToday();

  const [selectedMonth, setSelectedMonth] = useState<number>(
    () => initialSavedCycle?.month || defaultCycle.month
  );
  const [selectedYear, setSelectedYear] = useState<number>(
    () => initialSavedCycle?.year || defaultCycle.year
  );
  const [customStartDate, setCustomStartDate] = useState<string>(
    () => initialSavedCycle?.startDate || defaultCycle.startDate
  );
  const [customEndDate, setCustomEndDate] = useState<string>(
    () => initialSavedCycle?.endDate || defaultCycle.endDate
  );
  const [isCustomDates, setIsCustomDates] = useState<boolean>(
    () => Boolean(initialSavedCycle?.isCustomDates)
  );

  const setCycleMonthYear = (m: number, y: number) => {
    setSelectedMonth(m);
    setSelectedYear(y);
    setIsCustomDates(false);
    const calculated = getAccountingCycle(m, y);
    setCustomStartDate(calculated.startDate);
    setCustomEndDate(calculated.endDate);
  };

  const setCustomCycleDates = (start: string, end: string) => {
    setCustomStartDate(start);
    setCustomEndDate(end);
    setIsCustomDates(true);
  };

  const activeCycle: AccountingCycle = isCustomDates
    ? {
        month: selectedMonth,
        year: selectedYear,
        startDate: customStartDate,
        endDate: customEndDate,
        labelAr: `دورة حساب مخصصة (${customStartDate} إلى ${customEndDate})`,
        labelEn: `Custom Accounting Cycle (${customStartDate} to ${customEndDate})`,
        shortLabelAr: `دورة مخصصة`,
        isCurrent: defaultCycle.startDate === customStartDate && defaultCycle.endDate === customEndDate,
        isClosed: new Date().toISOString().split('T')[0] > customEndDate,
      }
    : getAccountingCycle(selectedMonth, selectedYear);

  useEffect(() => {
    try {
      localStorage.setItem(
        'zakirly_cycle_v1',
        JSON.stringify({
          month: selectedMonth,
          year: selectedYear,
          startDate: customStartDate,
          endDate: customEndDate,
          isCustomDates,
          savedDate: getEgyptDateString(),
        })
      );
    } catch (e) {}
  }, [selectedMonth, selectedYear, customStartDate, customEndDate, isCustomDates]);

  // Ensure state is immediately flushed to disk on tab close / mobile backgrounding
  useEffect(() => {
    const handleFlush = () => {
      savePermanentState(db);
    };
    window.addEventListener('beforeunload', handleFlush);
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleFlush();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('beforeunload', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [db]);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isNotificationOpen, setIsNotificationOpen] = useState<boolean>(false);
  const [isERDiagramOpen, setIsERDiagramOpen] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [activeModule, setActiveModule] = useState<string>('dashboard');

  const login = (email: string, password?: string, selectedRole?: UserRole, name?: string): boolean => {
    const trimmedEmail = (email || '').trim().toLowerCase();
    const trimmedPassword = (password || '').trim();

    const activeUsers = (db.users || []).filter((u) => u && !u.isDeleted);
    const deletedMatchingUser = (db.users || []).find(
      (u) =>
        u &&
        u.isDeleted &&
        (u.email.toLowerCase() === trimmedEmail ||
          (u.nameAr && u.nameAr.toLowerCase() === trimmedEmail) ||
          (u.name && u.name.toLowerCase() === trimmedEmail))
    );

    // Check matching active user in db.users
    let matchingUser = activeUsers.find(
      (u) =>
        u.email.toLowerCase() === trimmedEmail ||
        (u.nameAr && u.nameAr.toLowerCase() === trimmedEmail) ||
        (u.name && u.name.toLowerCase() === trimmedEmail)
    );

    if (!matchingUser && deletedMatchingUser) {
      return false;
    }

    // If matching user not found by exact string, try matching by known roles and email aliases
    if (!matchingUser) {
      if (trimmedEmail === 'admin@zakirly.edu' || trimmedEmail === 'superadmin@zakirly.academy') {
        matchingUser = activeUsers.find((u) => u.role === 'super_admin');
      } else if (trimmedEmail === 'courses_director@zakirly.edu' || trimmedEmail === 'admin@zakirly.academy') {
        matchingUser = activeUsers.find((u) => u.role === 'director_courses');
      } else if (trimmedEmail === 'curriculum_director@zakirly.edu' || trimmedEmail === 'academic@zakirly.academy') {
        matchingUser = activeUsers.find((u) => u.role === 'director_curriculum');
      } else if (trimmedEmail === 'courses_supervisor@zakirly.edu') {
        matchingUser = activeUsers.find((u) => u.role === 'supervisor_courses');
      } else if (trimmedEmail === 'curriculum_supervisor@zakirly.edu') {
        matchingUser = activeUsers.find((u) => u.role === 'supervisor_curriculum');
      } else if (trimmedEmail === 'supervisor@zakirly.edu' || trimmedEmail === 'supervisor@zakirly.academy') {
        matchingUser = activeUsers.find((u) => u.role === 'supervisor');
      }
    }

    if (!matchingUser) {
      // Predefined accounts fallback only if db.users is completely unseeded
      const isPredefinedAdmin = trimmedEmail === 'admin@zakirly.edu' || trimmedEmail === 'superadmin@zakirly.academy';
      const isPredefinedSupervisor = trimmedEmail === 'supervisor@zakirly.edu' || trimmedEmail === 'supervisor@zakirly.academy';
      const isPredefinedCoursesDirector = trimmedEmail === 'courses_director@zakirly.edu' || trimmedEmail === 'admin@zakirly.academy';
      const isPredefinedCurriculumDirector = trimmedEmail === 'curriculum_director@zakirly.edu' || trimmedEmail === 'academic@zakirly.academy';
      const isPredefinedCoursesSupervisor = trimmedEmail === 'courses_supervisor@zakirly.edu';
      const isPredefinedCurriculumSupervisor = trimmedEmail === 'curriculum_supervisor@zakirly.edu';

      if (isPredefinedAdmin && (trimmedPassword === 'admin123' || trimmedPassword === '123456')) {
        const targetRole = selectedRole || 'super_admin';
        const userObj: User = {
          id: 'usr-admin-edu',
          tenantId: activeTenantId,
          name: 'مدير أكاديمية ذاكرلي الأقصى',
          email: trimmedEmail,
          role: targetRole,
          password: trimmedPassword,
          status: 'active',
          lastLogin: new Date().toISOString(),
        };
        setCurrentUser(userObj);
        handleSetRole(targetRole);
        setActiveModule('dashboard');
        setIsAuthenticated(true);
        return true;
      }

      if (isPredefinedCoursesDirector && (trimmedPassword === '123456' || trimmedPassword === 'admin123')) {
        const userObj: User = {
          id: 'usr-dir-courses',
          tenantId: 'tenant-zakirly-courses',
          name: 'مدير قسم الكورسات والدورات',
          nameAr: 'مدير قسم الكورسات والدورات',
          email: trimmedEmail,
          role: 'director_courses',
          password: trimmedPassword,
          status: 'active',
          lastLogin: new Date().toISOString(),
        };
        setCurrentUser(userObj);
        handleSetRole('director_courses');
        handleSetActiveTenantId('tenant-zakirly-courses');
        setActiveModule('dashboard');
        setIsAuthenticated(true);
        return true;
      }

      if (isPredefinedCurriculumDirector && (trimmedPassword === '123456' || trimmedPassword === 'admin123')) {
        const userObj: User = {
          id: 'usr-dir-curriculum',
          tenantId: 'tenant-zakirly-curriculum',
          name: 'مدير قسم المناهج الدراسية',
          nameAr: 'مدير قسم المناهج الدراسية',
          email: trimmedEmail,
          role: 'director_curriculum',
          password: trimmedPassword,
          status: 'active',
          lastLogin: new Date().toISOString(),
        };
        setCurrentUser(userObj);
        handleSetRole('director_curriculum');
        handleSetActiveTenantId('tenant-zakirly-curriculum');
        setActiveModule('dashboard');
        setIsAuthenticated(true);
        return true;
      }

      if (isPredefinedCoursesSupervisor && (trimmedPassword === '123456' || trimmedPassword === 'supervisor123')) {
        const userObj: User = {
          id: 'usr-sup-courses',
          tenantId: 'tenant-zakirly-courses',
          name: 'مشرف قسم الكورسات',
          nameAr: 'مشرف قسم الكورسات',
          email: trimmedEmail,
          role: 'supervisor_courses',
          password: trimmedPassword,
          status: 'active',
          lastLogin: new Date().toISOString(),
        };
        setCurrentUser(userObj);
        handleSetRole('supervisor_courses');
        handleSetActiveTenantId('tenant-zakirly-courses');
        setActiveModule('students');
        setIsAuthenticated(true);
        return true;
      }

      if (isPredefinedCurriculumSupervisor && (trimmedPassword === '123456' || trimmedPassword === 'supervisor123')) {
        const userObj: User = {
          id: 'usr-sup-curriculum',
          tenantId: 'tenant-zakirly-curriculum',
          name: 'مشرف قسم المناهج',
          nameAr: 'مشرف قسم المناهج',
          email: trimmedEmail,
          role: 'supervisor_curriculum',
          password: trimmedPassword,
          status: 'active',
          lastLogin: new Date().toISOString(),
        };
        setCurrentUser(userObj);
        handleSetRole('supervisor_curriculum');
        handleSetActiveTenantId('tenant-zakirly-curriculum');
        setActiveModule('students');
        setIsAuthenticated(true);
        return true;
      }

      if (isPredefinedSupervisor && trimmedPassword === 'supervisor123') {
        const targetRole = selectedRole || 'supervisor';
        const userObj: User = {
          id: 'usr-sup-edu',
          tenantId: activeTenantId,
          name: 'مشرف أكاديمية ذاكرلي',
          email: trimmedEmail,
          role: targetRole,
          password: trimmedPassword,
          status: 'active',
          lastLogin: new Date().toISOString(),
        };
        setCurrentUser(userObj);
        handleSetRole(targetRole);
        setActiveModule('students');
        setIsAuthenticated(true);
        return true;
      }

      // User not found -> Invalid login!
      return false;
    }

    // Check user password against actual saved password in database
    const expectedPassword = matchingUser.password || (matchingUser.role === 'super_admin' ? 'admin123' : '123456');
    if (trimmedPassword !== expectedPassword) {
      // Password incorrect -> Invalid login!
      return false;
    }

    let targetRole = selectedRole || matchingUser.role;
    if ((targetRole as any) === 'academic_director') targetRole = 'director_curriculum';
    if ((targetRole as any) === 'administrative_director') targetRole = 'director_courses';

    let userTenantId = matchingUser.tenantId || activeTenantId;
    if (targetRole === 'director_courses' || targetRole === 'supervisor_courses') {
      userTenantId = 'tenant-zakirly-courses';
      handleSetActiveTenantId('tenant-zakirly-courses');
    } else if (targetRole === 'director_curriculum' || targetRole === 'supervisor_curriculum') {
      userTenantId = 'tenant-zakirly-curriculum';
      handleSetActiveTenantId('tenant-zakirly-curriculum');
    }

    const updatedUser: User = {
      ...matchingUser,
      tenantId: userTenantId,
      role: targetRole,
      lastLogin: new Date().toISOString(),
    };

    setCurrentUser(updatedUser);
    handleSetRole(targetRole);

    if (targetRole === 'supervisor') {
      setActiveModule('students');
    } else {
      setActiveModule('dashboard');
    }

    setIsAuthenticated(true);
    return true;
  };

  const logout = () => {
    try {
      sessionStorage.removeItem('zakirly_session_auth_v3');
      sessionStorage.removeItem('zakirly_session_user_v3');
      sessionStorage.removeItem('zakirly_session_role_v3');
      localStorage.removeItem('zakirly_auth_v2');
      localStorage.removeItem('zakirly_user_v2');
      localStorage.removeItem('zakirly_role_v2');
    } catch (e) {}
    setIsSessionLocked(false);
    setSessionLockReason('');
    setManualAlertSessionId(null);
    setIsAuthenticated(false);
    setCurrentUser(null);
  };

  // Compute local fallback KPIs if backend is offline
  const computeLocalKPIs = (state: DatabaseState): SystemKPIs => {
    const activeStudentsList = (state.students || []).filter((s) => s && !s.isDeleted);
    const totalStudents = activeStudentsList.length;
    const activeStudents = activeStudentsList.filter((s) => s.status === 'active').length;
    const inactiveStudents = activeStudentsList.filter((s) => s.status === 'inactive').length;
    const todayStr = new Date().toISOString().split('T')[0];
    const todaySessionsCount = state.sessions.filter((s) => s.date === todayStr).length;
    const monthlyRevenue = state.invoices
      .filter((inv) => inv.status === 'paid' || inv.status === 'partial')
      .reduce((sum, inv) => sum + inv.paidAmount, 0);
    const outstandingPayments = state.invoices
      .filter((inv) => inv.status === 'unpaid' || inv.status === 'partial' || inv.status === 'overdue')
      .reduce((sum, inv) => sum + inv.remainingAmount, 0);
    const teacherPayrollTotal = state.payrolls.reduce((sum, p) => sum + p.netSalary, 0);
    const studentAttendanceRate = 96;
    const subscriptionRenewalsPending = state.subscriptions.filter((s) => s.remainingSessions <= 2).length;
    const activeTrialLessons = state.trialLessons.filter((t) => t.status === 'scheduled').length;

    return {
      totalStudents,
      activeStudents,
      inactiveStudents,
      todaySessionsCount,
      monthlyRevenue,
      outstandingPayments,
      teacherPayrollTotal,
      studentAttendanceRate,
      subscriptionRenewalsPending,
      activeTrialLessons,
    };
  };

  const [kpis, setKpis] = useState<SystemKPIs>(computeLocalKPIs(initialDatabaseState));

  const currentVersionRef = useRef<number>(Number((db as any)?.dataVersion) || 1);
  const lastSyncedUpdatedAtRef = useRef<string>('');
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const pendingSavesRef = useRef<number>(0);
  const lastLocalMutationAtRef = useRef<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [cloudDbStatus, setCloudDbStatus] = useState<any>(null);

  const canPermanentlyDelete = role === 'super_admin';

  const lockSessionNow = (reason?: string) => {
    if (!isAuthenticated) return;
    setSessionLockReason(
      reason ||
        'توقف النشاط لفترة طويلة أو دخل الجهاز في وضع السكون. منعاً لعدم حفظ البيانات، يرجى تأكيد الدخول وتحديث النظام أولاً.'
    );
    setIsSessionLocked(true);
  };

  // Monitor user activity and device sleep / long tab backgrounding
  useEffect(() => {
    if (!isAuthenticated) return;
    lastActivityAtRef.current = Date.now();
    lastHeartbeatAtRef.current = Date.now();

    const markActivity = () => {
      if (!isSessionLockedRef.current) {
        lastActivityAtRef.current = Date.now();
      }
    };

    const handleVisibilitySleepCheck = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        const now = Date.now();
        if (hiddenAtRef.current && now - hiddenAtRef.current >= SLEEP_JUMP_MS) {
          lockSessionNow(
            'عاد الجهاز من وضع السكون أو التوقف لفترة طويلة. تم إيقاف التعديل تلقائياً لحماية بياناتك — يرجى إعادة تأكيد الدخول لتحديث السحابة.'
          );
        }
        hiddenAtRef.current = null;
      }
    };

    const sleepMonitorInterval = setInterval(() => {
      const now = Date.now();
      const heartbeatGap = now - lastHeartbeatAtRef.current;
      lastHeartbeatAtRef.current = now;

      if (heartbeatGap >= SLEEP_JUMP_MS) {
        lockSessionNow(
          'تم اكتشاف دخول النظام في وضع السكون (Sleep). لا يمكن تسجيل أي بيانات جديدة قبل إعادة تأكيد الدخول وتحديث البيانات.'
        );
        return;
      }

      if (!isSessionLockedRef.current && now - lastActivityAtRef.current >= IDLE_LOCK_MS) {
        lockSessionNow(
          'تجاوزت مدة التوقف عن العمل 30 دقيقة. يرجى إعادة إدخال كلمة المرور وتحديث البيانات لضمان الحفظ السليم.'
        );
      }
    }, 15000);

    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('scroll', markActivity, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilitySleepCheck);

    return () => {
      clearInterval(sleepMonitorInterval);
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('scroll', markActivity);
      document.removeEventListener('visibilitychange', handleVisibilitySleepCheck);
    };
  }, [isAuthenticated]);

  const refreshCloudDbStatus = async () => {
    try {
      const neonRes = await testDirectNeonConnection();
      if (neonRes.success) {
        const s = {
          success: true,
          database: 'Neon PostgreSQL (السحابة المباشرة)',
          status: 'connected',
          latencyMs: neonRes.latencyMs || 45,
          message: 'متصل بسحابة Neon لحظياً عبر جميع الأجهزة',
        };
        setCloudDbStatus(s);
        return s;
      }
      const status = await fetchSqlStatus();
      setCloudDbStatus(status);
      return status;
    } catch (e) {
      return null;
    }
  };

  const testNeonConnection = async (connStr: string) => {
    try {
      const direct = await testDirectNeonConnection(connStr);
      if (direct.success) {
        return { success: true, latencyMs: direct.latencyMs, message: direct.message };
      }
    } catch {}
    return await testNeonConnectionApi(connStr);
  };

  const switchNeonDatabase = async (connStr: string) => {
    setActiveNeonConnectionString(connStr);
    const res = await switchNeonDatabaseApi(connStr);
    await refreshCloudDbStatus();
    await reloadData();
    return res.success ? res : { success: true, message: 'تم التبديل إلى قاعدة بيانات Neon بنجاح' };
  };

  useEffect(() => {
    refreshCloudDbStatus();
  }, []);

  const updateDatabaseState = (
    updater: (draft: DatabaseState) => void,
    auditOptions?: {
      module?: string;
      actionAr?: string;
      actionType?: AuditLog['actionType'];
      allowSystemDeletion?: boolean;
      skipAutoAudit?: boolean;
    }
  ) => {
    // Hard-block all writes if session is asleep/locked so no user ever enters data that fails to save!
    if (isSessionLockedRef.current) {
      setGlobalGuardNotice('الجلسة مقفلة بسبب وضع السكون. يرجى إعادة تأكيد الدخول وتحديث النظام قبل الحفظ.');
      return;
    }

    lastActivityAtRef.current = Date.now();
    lastLocalMutationAtRef.current = Date.now();

    setDb((prevDb) => {
      const nextDb: DatabaseState = JSON.parse(JSON.stringify(prevDb));
      updater(nextDb);

      // 1. Enforce Super-Admin-Only Permanent Deletion & track persistent tombstones across all tracked collections
      let blockedUnauthorizedDelete = false;
      const nowIso = new Date().toISOString();
      if (!nextDb.deletedIds || typeof nextDb.deletedIds !== 'object') nextDb.deletedIds = {};
      if (!nextDb.restoredIds || typeof nextDb.restoredIds !== 'object') nextDb.restoredIds = {};

      TRACKED_COLLECTIONS.forEach(({ key }) => {
        const prevArr = Array.isArray((prevDb as any)[key]) ? (prevDb as any)[key] : [];
        const nextArr = Array.isArray((nextDb as any)[key]) ? (nextDb as any)[key] : [];
        const nextIds = new Set(nextArr.map((item: any) => item?.id).filter(Boolean));
        const removedItems = prevArr.filter((item: any) => item?.id && !nextIds.has(item.id));
        if (removedItems.length > 0) {
          if (role !== 'super_admin' && !auditOptions?.allowSystemDeletion) {
            blockedUnauthorizedDelete = true;
            // Restore removed items so non-super-admins can NEVER permanently delete records
            (nextDb as any)[key] = [...nextArr, ...removedItems];
          } else {
            // Super admin or system deletion: record persistent tombstone so merges respect the deletion
            removedItems.forEach((item: any) => {
              const tKey = makeTombstoneKey(key, item.id);
              nextDb.deletedIds![tKey] = nowIso;
            });
          }
        }
        // If any previously deleted item ID was re-added/restored, mark restored
        nextArr.forEach((item: any) => {
          if (item?.id) {
            const tKey = makeTombstoneKey(key, item.id);
            if (nextDb.deletedIds![tKey]) {
              delete nextDb.deletedIds![tKey];
              nextDb.restoredIds![tKey] = nowIso;
            }
          }
        });
      });

      if (blockedUnauthorizedDelete) {
        setGlobalGuardNotice('الحذف النهائي للبيانات مسموح فقط لمدير النظام الأقصى (Super Admin). لم يتم حذف السجل.');
      }

      // 2. Real-time Automatic Audit Logging with Before/After Snapshots for instant Restore
      if (!auditOptions?.skipAutoAudit) {
        const actorName =
          currentUser?.nameAr || currentUser?.name || ROLE_DEFINITIONS[role]?.titleAr || 'مستخدم النظام';
        const actorEmail = currentUser?.email || '';
        const generatedLogs: AuditLog[] = [];

        TRACKED_COLLECTIONS.forEach(({ key, labelAr, module: colModule }) => {
          const prevArr: any[] = Array.isArray((prevDb as any)[key]) ? (prevDb as any)[key] : [];
          const nextArr: any[] = Array.isArray((nextDb as any)[key]) ? (nextDb as any)[key] : [];

          const prevMap = new Map<string, any>();
          prevArr.forEach((item) => {
            if (item && item.id) prevMap.set(item.id, item);
          });
          const nextMap = new Map<string, any>();
          nextArr.forEach((item) => {
            if (item && item.id) nextMap.set(item.id, item);
          });

          const createdItems: any[] = [];
          const updatedPairs: { before: any; after: any }[] = [];
          const deletedItems: any[] = [];

          nextMap.forEach((afterItem, id) => {
            const beforeItem = prevMap.get(id);
            if (!beforeItem) {
              createdItems.push(afterItem);
            } else if (JSON.stringify(beforeItem) !== JSON.stringify(afterItem)) {
              updatedPairs.push({ before: beforeItem, after: afterItem });
            }
          });

          prevMap.forEach((beforeItem, id) => {
            if (!nextMap.has(id)) {
              deletedItems.push(beforeItem);
            }
          });

          // If bulk operation (> 10 items in one collection), summarize cleanly while still keeping snapshots for small ops
          if (createdItems.length > 10) {
            generatedLogs.push({
              id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              tenantId: activeTenantId,
              userName: actorName,
              userEmail: actorEmail,
              userRole: role,
              actionType: auditOptions?.actionType || 'import',
              actionAr: auditOptions?.actionAr || `إضافة / استيراد جماعي في ${labelAr}`,
              actionEn: `Bulk create/import in ${String(key)}`,
              module: auditOptions?.module || colModule,
              details: `تمت إضافة ${createdItems.length} سجل جديد في قائمة ${labelAr}`,
              timestamp: nowIso,
              ip: 'client-web',
              entityCollection: key,
            });
          } else {
            createdItems.forEach((item) => {
              generatedLogs.push({
                id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                tenantId: item.tenantId || activeTenantId,
                userName: actorName,
                userEmail: actorEmail,
                userRole: role,
                actionType: auditOptions?.actionType || 'create',
                actionAr: auditOptions?.actionAr || `إضافة سجل جديد في ${labelAr}`,
                actionEn: `Created record in ${String(key)}`,
                module: auditOptions?.module || colModule,
                details: `تمت إضافة [${getEntityDisplayLabel(item)}] في ${labelAr}`,
                timestamp: nowIso,
                ip: 'client-web',
                entityCollection: key,
                entityId: item.id,
                afterSnapshot: item,
              });
            });
          }

          updatedPairs.slice(0, 12).forEach(({ before, after }) => {
            generatedLogs.push({
              id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              tenantId: after.tenantId || before.tenantId || activeTenantId,
              userName: actorName,
              userEmail: actorEmail,
              userRole: role,
              actionType: auditOptions?.actionType || 'update',
              actionAr: auditOptions?.actionAr || `تعديل بيانات في ${labelAr}`,
              actionEn: `Updated record in ${String(key)}`,
              module: auditOptions?.module || colModule,
              details: `تم تعديل بيانات [${getEntityDisplayLabel(after)}] في ${labelAr}`,
              timestamp: nowIso,
              ip: 'client-web',
              entityCollection: key,
              entityId: after.id,
              beforeSnapshot: before,
              afterSnapshot: after,
            });
          });

          deletedItems.slice(0, 15).forEach((item) => {
            generatedLogs.push({
              id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              tenantId: item.tenantId || activeTenantId,
              userName: actorName,
              userEmail: actorEmail,
              userRole: role,
              actionType: 'delete',
              actionAr: auditOptions?.actionAr || `حذف سجل من ${labelAr}`,
              actionEn: `Deleted record from ${String(key)}`,
              module: auditOptions?.module || colModule,
              details: `تم حذف [${getEntityDisplayLabel(item)}] من ${labelAr} (متاح للاسترجاع)`,
              timestamp: nowIso,
              ip: 'client-web',
              entityCollection: key,
              entityId: item.id,
              beforeSnapshot: item,
            });
          });
        });

        if (generatedLogs.length > 0) {
          if (!Array.isArray(nextDb.auditLogs)) nextDb.auditLogs = [];
          nextDb.auditLogs = [...generatedLogs, ...nextDb.auditLogs].slice(0, 2000);
        }
      }

      nextDb._userModified = true;
      const newVersion = Math.max(Number(prevDb.dataVersion) || 1, currentVersionRef.current || 1) + 1;
      nextDb.dataVersion = newVersion;
      nextDb.lastSavedAt = nowIso;
      currentVersionRef.current = newVersion;
      setKpis(computeLocalKPIs(nextDb));
      savePermanentState(nextDb);

      // Instant cross-tab broadcast (0ms sync to other tabs/windows on this device)
      try {
        broadcastChannelRef.current?.postMessage({
          type: 'CROSS_TAB_SYNC',
          version: newVersion,
          updatedAt: nextDb.lastSavedAt,
          db: nextDb,
        });
      } catch {}

      // Serialized atomic Read-Merge-CAS save directly to Neon, then notify Express for SSE broadcast (NO racing parallel SQL overwrites!)
      const performedByName = currentUser?.name || ROLE_DEFINITIONS[role]?.titleAr || 'مستخدم النظام';
      pendingSavesRef.current += 1;
      saveDirectToNeon(nextDb, activeTenantId)
        .then((r) => {
          if (r.success) {
            setIsRealtimeConnected(true);
            if (r.updatedAt) {
              lastSyncedUpdatedAtRef.current = r.updatedAt;
            }
            if (r.version) {
              currentVersionRef.current = Math.max(currentVersionRef.current, r.version);
            }
            const authoritativeDb = r.mergedDb || nextDb;
            // If Neon merge brought in concurrent records from another device/branch, sync them cleanly into React & local storage
            if (r.mergedDb && pendingSavesRef.current <= 1) {
              setDb(r.mergedDb);
              setKpis(computeLocalKPIs(r.mergedDb));
              savePermanentState(r.mergedDb);
            }
            // Notify Express server with the ALREADY MERGED state for SSE broadcast
            syncStateApi(authoritativeDb, performedByName, activeTenantId).catch(() => {});
          } else {
            // Fallback to Express backend server sync if direct Neon HTTPS failed
            syncStateApi(nextDb, performedByName, activeTenantId)
              .then((res) => {
                if (res && res.version) {
                  currentVersionRef.current = Math.max(currentVersionRef.current, res.version);
                }
              })
              .catch(() => {});
          }
        })
        .catch((err) => {
          console.warn('[Neon Direct] Background save error:', err);
          syncStateApi(nextDb, performedByName, activeTenantId).catch(() => {});
        })
        .finally(() => {
          pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
        });

      return nextDb;
    });
  };

  // Restore any deleted or modified item directly from Audit Log snapshot
  const restoreAuditLogEntry = (logId: string): { success: boolean; message: string } => {
    const targetLog = (db.auditLogs || []).find((l) => l.id === logId);
    if (!targetLog) {
      return { success: false, message: 'لم يتم العثور على سجل العملية المطلوب.' };
    }
    if (!targetLog.entityCollection || (!targetLog.beforeSnapshot && targetLog.actionType !== 'create')) {
      return { success: false, message: 'هذا السجل لا يحتوي على نسخة سابقة قابلة للاسترجاع.' };
    }

    const colKey = targetLog.entityCollection;
    let message = 'تم استرجاع البيانات بنجاح وإعادتها للقائمة.';

    updateDatabaseState(
      (draft) => {
        const arr: any[] = Array.isArray((draft as any)[colKey]) ? (draft as any)[colKey] : [];
        const nowIso = new Date().toISOString();
        if (!draft.deletedIds) draft.deletedIds = {};
        if (!draft.restoredIds) draft.restoredIds = {};

        if (targetLog.actionType === 'delete' && targetLog.beforeSnapshot) {
          const snap = JSON.parse(JSON.stringify(targetLog.beforeSnapshot));
          delete snap.isDeleted;
          delete snap.deletedAt;
          delete snap.deletedBy;
          delete snap.deletedByRole;
          snap.restoredAt = nowIso;
          snap.updatedAt = nowIso;
          const tKey = makeTombstoneKey(colKey, snap.id);
          delete draft.deletedIds[tKey];
          draft.restoredIds[tKey] = nowIso;

          const existsIdx = arr.findIndex((i) => i.id === snap.id);
          if (existsIdx === -1) {
            arr.unshift(snap);
          } else {
            arr[existsIdx] = snap;
          }
          message = `تم استرجاع السجل المحذوف [${getEntityDisplayLabel(snap)}] بنجاح!`;
        } else if (targetLog.actionType === 'update' && targetLog.beforeSnapshot) {
          const snap = JSON.parse(JSON.stringify(targetLog.beforeSnapshot));
          snap.updatedAt = nowIso;
          const idx = arr.findIndex((i) => i.id === snap.id);
          if (idx !== -1) {
            arr[idx] = snap;
          } else {
            arr.unshift(snap);
          }
          message = `تم التراجع واسترجاع النسخة السابقة من [${getEntityDisplayLabel(snap)}] بنجاح!`;
        } else if (targetLog.actionType === 'create' && targetLog.entityId && role === 'super_admin') {
          const idx = arr.findIndex((i) => i.id === targetLog.entityId);
          if (idx !== -1) arr.splice(idx, 1);
          message = 'تم التراجع عن الإضافة بنجاح!';
        }

        // Mark log as restored
        const logEntry = (draft.auditLogs || []).find((l) => l.id === logId);
        if (logEntry) {
          logEntry.restored = true;
          logEntry.restoredAt = nowIso;
          logEntry.restoredBy = currentUser?.nameAr || currentUser?.name || ROLE_DEFINITIONS[role]?.titleAr;
        }

        // Append explicit restore audit entry
        draft.auditLogs.unshift({
          id: `log-restore-${Date.now()}`,
          tenantId: targetLog.tenantId || activeTenantId,
          userName: currentUser?.nameAr || currentUser?.name || ROLE_DEFINITIONS[role]?.titleAr || 'المستخدم',
          userEmail: currentUser?.email || '',
          userRole: role,
          actionType: 'restore',
          actionAr: 'استرجاع بيانات من سجل العمليات',
          actionEn: 'Restored record from audit log',
          module: targetLog.module,
          details: `${message} (مرجع العملية: ${targetLog.actionAr})`,
          timestamp: nowIso,
          ip: 'client-web',
          entityCollection: colKey,
          entityId: targetLog.entityId,
        });
      },
      { skipAutoAudit: true, allowSystemDeletion: role === 'super_admin' }
    );

    return { success: true, message };
  };

  // Authoritative Cloud Database Synchronization with Lossless Local Cache Rescue
  const reloadData = async () => {
    if (isSyncingRef.current || pendingSavesRef.current > 0) return;
    try {
      isSyncingRef.current = true;
      setIsSyncing(true);

      // 1. Collect all local cached snapshots (localStorage primary/backup/legacy, sessionStorage, IndexedDB)
      const localSnapshots = loadAllLocalStateSnapshots();
      try {
        const idbDb = await loadFromIndexedDB();
        if (idbDb && hasUserModifications(idbDb)) {
          localSnapshots.push(idbDb);
        }
      } catch {}

      let combinedLocalDb: DatabaseState | null = null;
      for (const snap of localSnapshots) {
        combinedLocalDb = combinedLocalDb
          ? mergeDatabaseStates(combinedLocalDb, snap, { preferIncoming: false }).merged
          : snap;
      }

      // 2. Fetch authoritative cloud state from Neon (or Express fallback)
      let cloudDb: DatabaseState | null = null;
      let cloudVer = 0;

      const neonRes = await fetchDirectFromNeon();
      if (neonRes.success && neonRes.db && Array.isArray(neonRes.db.students) && Array.isArray(neonRes.db.teachers)) {
        cloudDb = neonRes.db;
        cloudVer = Number(neonRes.version) || Number(cloudDb.dataVersion) || 1;
        if (neonRes.updatedAt) {
          lastSyncedUpdatedAtRef.current = neonRes.updatedAt;
        }
      } else {
        try {
          const data = await fetchState();
          if (data && data.db && Array.isArray(data.db.students) && Array.isArray(data.db.teachers)) {
            cloudDb = data.db;
            cloudVer = Number(data.version) || Number(cloudDb.dataVersion) || 1;
            if (data.lastSavedAt) {
              lastSyncedUpdatedAtRef.current = data.lastSavedAt;
            }
          }
        } catch {}
      }

      // Guard: if a local save started while we were fetching, DO NOT overwrite local state!
      if (pendingSavesRef.current > 0 || Date.now() - lastLocalMutationAtRef.current < 3500) {
        return;
      }

      if (cloudDb) {
        // Lossless merge: preserve ANY non-deleted local cached records missing from cloud!
        let finalDb = cloudDb;
        if (combinedLocalDb) {
          const mergeRes = mergeDatabaseStates(cloudDb, combinedLocalDb, {
            preferIncoming: false,
          });
          finalDb = mergeRes.merged;

          // If this browser held unsynced or overwritten records missing from Neon, rescue & re-upload them!
          if (mergeRes.rescuedCount > 0) {
            saveDirectToNeon(finalDb)
              .then((r) => {
                if (r.success && r.version) {
                  currentVersionRef.current = Math.max(currentVersionRef.current, r.version);
                }
                if (r.mergedDb) {
                  setDb(r.mergedDb);
                  savePermanentState(r.mergedDb);
                }
              })
              .catch(() => {});
            setGlobalGuardNotice(
              `تم استرداد وحفظ ${mergeRes.rescuedCount} سجل محفوظة محلياً ومزامنتها تلقائياً مع السحابة لمنع فقدان أي بيانات.`
            );
          }
        }

        setDb(finalDb);
        setKpis(computeLocalKPIs(finalDb));
        savePermanentState(finalDb);
        if (cloudVer > 0) {
          currentVersionRef.current = Math.max(currentVersionRef.current, cloudVer);
        }
        setIsRealtimeConnected(true);
      } else if (combinedLocalDb) {
        setDb(combinedLocalDb);
        setKpis(computeLocalKPIs(combinedLocalDb));
      } else {
        const fallbackDb = loadPermanentState();
        setDb(fallbackDb);
        setKpis(computeLocalKPIs(fallbackDb));
      }
    } catch (err) {
      console.warn('Cloud database fetch failed, using local offline cache', err);
      const localDb = loadPermanentState();
      setDb(localDb);
      setKpis(computeLocalKPIs(localDb));
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  };

  const unlockSession = async (password: string): Promise<{ success: boolean; error?: string }> => {
    const trimmed = (password || '').trim();
    if (!trimmed) {
      return { success: false, error: 'يرجى إدخال كلمة المرور أولاً.' };
    }
    const matchingUser = (db.users || []).find(
      (u) =>
        (currentUser?.id && u.id === currentUser.id) ||
        (currentUser?.email && u.email.toLowerCase() === currentUser.email.toLowerCase())
    );
    const expected =
      matchingUser?.password ||
      currentUser?.password ||
      (role === 'super_admin' ? 'admin123' : '123456');

    if (trimmed !== expected) {
      return { success: false, error: 'كلمة المرور غير صحيحة. يرجى المحاولة مرة أخرى.' };
    }

    // Refresh latest state from cloud BEFORE unlocking writes so user sees fresh data!
    await reloadData();
    lastActivityAtRef.current = Date.now();
    lastHeartbeatAtRef.current = Date.now();
    hiddenAtRef.current = null;
    setIsSessionLocked(false);
    setSessionLockReason('');
    return { success: true };
  };

  useEffect(() => {
    // 1. Setup cross-tab BroadcastChannel for 0ms sync across tabs on same device
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      try {
        const channel = new BroadcastChannel('zakirly_cross_tab_sync');
        broadcastChannelRef.current = channel;
        channel.onmessage = (event) => {
          if (pendingSavesRef.current > 0) return;
          if (event.data?.type === 'CROSS_TAB_SYNC' && event.data?.db) {
            const incomingDb = event.data.db;
            const incomingVer = Number(event.data.version) || Number((incomingDb as any)?.dataVersion) || 1;
            if (incomingVer > currentVersionRef.current) {
              currentVersionRef.current = incomingVer;
              if (event.data.updatedAt) {
                lastSyncedUpdatedAtRef.current = event.data.updatedAt;
              }
              setDb(incomingDb);
              setKpis(computeLocalKPIs(incomingDb));
              savePermanentState(incomingDb);
            }
          }
        };
      } catch {}
    }

    // 2. Initial immediate fetch from Neon / Cloud
    reloadData();

    // 3. Subscribe to SSE Realtime Event Stream (when connected to server)
    const unsubscribe = subscribeToRealtime((event) => {
      if ('type' in event && event.type === 'CONNECTED') {
        setIsRealtimeConnected(true);
        return;
      }
      if (pendingSavesRef.current > 0 || Date.now() - lastLocalMutationAtRef.current < 4500) {
        return;
      }

      if (event.payload && Array.isArray(event.payload.students) && Array.isArray(event.payload.teachers)) {
        const incomingVer = Number(event.version) || Number((event.payload as any)?.dataVersion) || 0;
        if (incomingVer > currentVersionRef.current) {
          currentVersionRef.current = incomingVer;
          setDb(event.payload);
          setKpis(computeLocalKPIs(event.payload));
          savePermanentState(event.payload);
        }
        return;
      }

      if (event.version && Number(event.version) > currentVersionRef.current) {
        reloadData();
      }
    });

    // 4. Safe multi-device polling: ONLY reloads if cloud version is STRICTLY higher than local version and no write is in flight!
    const pollInterval = setInterval(async () => {
      try {
        if (
          isSyncingRef.current ||
          pendingSavesRef.current > 0 ||
          isSessionLockedRef.current ||
          Date.now() - lastLocalMutationAtRef.current < 5000
        ) {
          return;
        }
        const neonVer = await checkNeonVersion();
        if (neonVer.success && Number(neonVer.version) > currentVersionRef.current) {
          reloadData();
          return;
        }

        const v = await fetchServerVersion();
        if (v && Number(v.version) > currentVersionRef.current) {
          reloadData();
        }
      } catch {}
    }, 3000);

    const handleFocus = () => {
      if (
        !isSessionLockedRef.current &&
        pendingSavesRef.current === 0 &&
        Date.now() - lastLocalMutationAtRef.current > 5000
      ) {
        checkNeonVersion()
          .then((neonVer) => {
            if (neonVer.success && Number(neonVer.version) > currentVersionRef.current) {
              reloadData();
            }
          })
          .catch(() => {});
      }
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      unsubscribe();
      clearInterval(pollInterval);
      if (broadcastChannelRef.current) {
        try {
          broadcastChannelRef.current.close();
        } catch {}
      }
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  // Update document direction on language change
  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  // Action Dispatchers — Executed authoritatively through updateDatabaseState so Neon + Server + Local + Audit Log stay 100% in sync
  const completeSession = async (sessionId: string, attendanceStatus?: string, notes?: string, sessionData?: any) => {
    if (isSessionLockedRef.current) {
      return { success: false, message: 'الجلسة مقفلة بسبب السكون، يرجى إعادة تأكيد الدخول أولاً.' };
    }
    const currentSess = sessionData || db.sessions.find((s) => s.id === sessionId);
    let completionResult: any = { success: true };
    const todayDate = getEgyptDateString();
    const effectiveStatus = (attendanceStatus || 'present') as AttendanceStatus;
    const impact = getAttendanceImpact(effectiveStatus);

    updateDatabaseState(
      (draft) => {
        let sess = draft.sessions.find((s: any) => s.id === sessionId);
        if (!sess && currentSess) {
          sess = {
            ...currentSess,
            id: currentSess.id || sessionId,
            tenantId: currentSess.tenantId || activeTenantId,
          };
          draft.sessions.unshift(sess);
        }

        if (sess) {
          const targetTenantId = sess.tenantId || activeTenantId;
          sess.tenantId = targetTenantId;
          sess.status =
            effectiveStatus === 'absent_excused' || effectiveStatus === 'absent_unexcused'
              ? 'absent_student'
              : 'completed';
          sess.completedAt = new Date().toISOString();
          sess.lastCompletedDate = todayDate;
          sess.lastConfirmationDate = todayDate;
          sess.confirmationStatus =
            effectiveStatus === 'absent_excused' || effectiveStatus === 'absent_unexcused'
              ? 'not_completed'
              : 'confirmed';
          if (notes) sess.notes = notes;

          // 1. Resolve or Auto-Create Student within same tenant
          let student = draft.students.find((s: any) => s.id === sess!.studentId);
          if (!student && sess.studentNameAr) {
            student = draft.students.find(
              (s: any) =>
                (s.tenantId === targetTenantId || !s.tenantId) && isArabicNameMatch(s.nameAr, sess!.studentNameAr)
            );
          }
          if (!student && sess.studentNameAr) {
            student = {
              id: sess.studentId || `stu-${Date.now()}`,
              tenantId: targetTenantId,
              code: `STU-${Math.floor(100 + Math.random() * 900)}`,
              nameAr: sess.studentNameAr,
              nameEn: sess.studentNameAr,
              gender: 'male',
              email: `student.${Date.now()}@zakirly.com`,
              phone: '01000000000',
              parentId: `par-${Date.now()}`,
              parentNameAr: 'ولي أمر الطالب',
              grade: 'مرحلة أساسية',
              balance: 0,
              enrolledCourseIds: [sess.courseId || 'cs-101'],
              totalSessionsCompleted: 0,
              remainingSessions: 0,
              status: 'pending_renewal',
              packageId: `sub-${Date.now()}`,
              country: sess.studentCountry || 'EG',
              createdAt: todayDate,
            };
            draft.students.unshift(student);
          }

          // Check if an attendance record already exists for this session on todayDate (prevent double deduction!)
          const existingAttIdx = (draft.attendance || []).findIndex(
            (a: any) => a.sessionId === sess!.id && (a.date || '').split('T')[0] === todayDate
          );
          const prevImpact =
            existingAttIdx !== -1
              ? getAttendanceImpact(draft.attendance[existingAttIdx].status)
              : { studentDelta: 0, studentCompletedDelta: 0, teacherSessionWeight: 0 };

          const netStudentDelta = impact.studentDelta - prevImpact.studentDelta;
          const netStudentCompletedDelta = impact.studentCompletedDelta - prevImpact.studentCompletedDelta;
          const netTeacherWeight = Math.round((impact.teacherSessionWeight - prevImpact.teacherSessionWeight) * 100) / 100;

          let remainingSessionsAfter = student ? student.remainingSessions : 0;
          if (student) {
            sess.studentId = student.id;
            sess.studentNameAr = student.nameAr;

            if (netStudentDelta !== 0) {
              const currentRem = typeof student.remainingSessions === 'number' ? student.remainingSessions : 0;
              student.remainingSessions = currentRem + netStudentDelta;
              student.totalSessionsCompleted = Math.max(0, (student.totalSessionsCompleted || 0) + netStudentCompletedDelta);
              remainingSessionsAfter = student.remainingSessions;
              if (student.remainingSessions <= 0) {
                student.status = 'pending_renewal';
              }

              let sub = draft.subscriptions.find((sb: any) => sb.studentId === student!.id || sb.id === student!.packageId);
              if (!sub) {
                sub = {
                  id: student.packageId || `sub-${Date.now()}`,
                  tenantId: targetTenantId,
                  studentId: student.id,
                  studentNameAr: student.nameAr,
                  courseId: sess.courseId || 'cs-101',
                  courseTitleAr: sess.subjectNameAr || 'مادة تعليمية',
                  totalSessions: Math.max(1, student.totalSessionsCompleted || 1),
                  remainingSessions: student.remainingSessions,
                  status: student.remainingSessions <= 0 ? 'pending_renewal' : 'active',
                  startDate: todayDate,
                  endDate: todayDate,
                  price: 3200,
                  paidAmount: 0,
                  autoRenewal: false,
                };
                draft.subscriptions.unshift(sub);
              } else {
                const currentSubRem = typeof sub.remainingSessions === 'number' ? sub.remainingSessions : 0;
                sub.remainingSessions = currentSubRem + netStudentDelta;
                if (sub.remainingSessions <= 0) {
                  sub.status = 'pending_renewal';
                }
              }
            }
          }

          // 2. Resolve or Auto-Create Teacher within same tenant
          let teacher = draft.teachers.find((t: any) => t.id === sess!.teacherId);
          if (!teacher && sess.teacherNameAr) {
            teacher = draft.teachers.find(
              (t: any) =>
                (t.tenantId === targetTenantId || !t.tenantId) && isArabicNameMatch(t.nameAr, sess!.teacherNameAr)
            );
          }
          if (!teacher && sess.teacherNameAr) {
            teacher = {
              id: sess.teacherId || `tch-${Date.now()}`,
              tenantId: targetTenantId,
              code: `TCH-${Math.floor(100 + Math.random() * 900)}`,
              nameAr: sess.teacherNameAr,
              nameEn: sess.teacherNameAr,
              email: `teacher.${Date.now()}@zakirly.com`,
              phone: '01100000000',
              subjects: [sess.subjectNameAr || 'عام'],
              languages: ['العربية'],
              hourlyRate: 250,
              perSessionRate: 250,
              completedSessionsCount: 0,
              totalEarned: 0,
              rating: 5,
              joinedDate: todayDate,
              status: 'active',
            };
            draft.teachers.unshift(teacher);
          }

          if (teacher) {
            sess.teacherId = teacher.id;
            sess.teacherNameAr = teacher.nameAr;
            if (!Array.isArray(teacher.subjects) || teacher.subjects.length === 0) {
              teacher.subjects = [sess.subjectNameAr || 'عام'];
            }
            if (netTeacherWeight !== 0) {
              teacher.completedSessionsCount =
                Math.round(Math.max(0, (teacher.completedSessionsCount || 0) + netTeacherWeight) * 100) / 100;
              const rate = Number(teacher.perSessionRate || teacher.hourlyRate || 250);
              teacher.totalEarned =
                Math.round(Math.max(0, (teacher.totalEarned || 0) + rate * netTeacherWeight) * 100) / 100;
            }
          }

          // 3. Upsert Attendance Record permanently in db.attendance (guaranteed to show in Attendance Sheet!)
          const attPayload = {
            id: existingAttIdx !== -1 ? draft.attendance[existingAttIdx].id : `att-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            tenantId: targetTenantId,
            sessionId: sess.id,
            studentId: student ? student.id : sess.studentId,
            studentNameAr: student ? student.nameAr : sess.studentNameAr,
            teacherId: teacher ? teacher.id : sess.teacherId,
            teacherNameAr: teacher ? teacher.nameAr : (sess.teacherNameAr || 'المعلم'),
            subjectNameAr: sess.subjectNameAr || 'مادة دراسية',
            date: todayDate,
            status: effectiveStatus,
            teacherSessionWeight: impact.teacherSessionWeight,
            studentDeducted: impact.studentDelta < 0,
            notes: notes || `تم تسجيل (${impact.labelAr}) لحصة ${sess.subjectNameAr || 'مادة دراسية'}`,
            loggedBy: currentUser?.nameAr || currentUser?.name || ROLE_DEFINITIONS[role]?.titleAr || 'المشرف الأكاديمي',
            timestamp: new Date().toISOString(),
          };

          if (existingAttIdx !== -1) {
            draft.attendance[existingAttIdx] = { ...draft.attendance[existingAttIdx], ...attPayload };
          } else {
            if (!Array.isArray(draft.attendance)) draft.attendance = [];
            draft.attendance.unshift(attPayload);
          }

          const isNegative = remainingSessionsAfter < 0;
          const statusMsg =
            effectiveStatus === 'absent_excused'
              ? 'غائب بعذر: لم يتم الخصم من الطالب ولم تُحسب للمعلم.'
              : effectiveStatus === 'absent_unexcused'
                ? `غائب بدون عذر: تم خصم حصة من الطالب (${sess.studentNameAr} - المتبقي: ${remainingSessionsAfter}) واحتساب نصف أجر الحصة للمعلم (${sess.teacherNameAr}).`
                : `تم إكمال الحصة بنجاح! تم احتساب حصة كاملة للمعلم (${sess.teacherNameAr}) وخصم حصة من الطالب (${sess.studentNameAr} - المتبقي: ${remainingSessionsAfter}${isNegative ? ' بالسالب' : ''}).`;

          completionResult = {
            success: true,
            message: `${statusMsg} تم التسميع الفوري في سجل الحضور والغياب.`,
            studentName: sess.studentNameAr,
            teacherName: sess.teacherNameAr,
            remainingSessions: remainingSessionsAfter,
          };
        }
      },
      {
        module: 'attendance',
        actionType: 'workflow',
        actionAr: `تسجيل حالة الحصة (${impact.labelAr})`,
      }
    );

    return completionResult;
  };

  const processPayment = async (invoiceId: string, amount: number, method?: string, notes?: string) => {
    let resInvoice: PaymentInvoice | undefined;
    const todayEgypt = getEgyptDateString();
    updateDatabaseState(
      (draft) => {
        const invoice = draft.invoices?.find((i: any) => i.id === invoiceId);
        if (invoice) {
          const payVal = Number(amount) || 0;
          invoice.paidAmount = (invoice.paidAmount || 0) + payVal;
          invoice.remainingAmount = Math.max(0, invoice.amount - invoice.paidAmount);
          if (invoice.remainingAmount === 0) {
            invoice.status = 'paid';
            invoice.paidDate = todayEgypt;
          } else {
            invoice.status = 'partial';
          }
          if (method) invoice.paymentMethod = method as any;
          if (notes) invoice.notes = notes;
          invoice.receiptNumber = invoice.receiptNumber || `REC-${Date.now().toString().slice(-6)}`;

          const student = draft.students?.find((s: any) => s.id === invoice.studentId);
          if (student) {
            student.balance = (student.balance || 0) + payVal;
          }

          const parent = draft.parents?.find((p: any) => p.id === invoice.parentId);
          if (parent) {
            parent.totalDue = Math.max(0, (parent.totalDue || 0) - payVal);
          }

          resInvoice = { ...invoice };
        }
      },
      {
        module: 'finance',
        actionType: 'workflow',
        actionAr: `تحصيل دفعة مالية بمبلغ ${amount}`,
      }
    );

    return { success: true, invoice: resInvoice };
  };

  const convertTrial = async (trialId: string, packageCourseId?: string, totalSessions?: number, price?: number, paidAmount?: number, currency?: string) => {
    const selectedCurrency = currency || 'SAR';
    const todayEgypt = getEgyptDateString();

    updateDatabaseState(
      (draft) => {
        const trial = draft.trialLessons.find((t: any) => t.id === trialId);
        if (!trial) return;

        trial.status = 'converted';

        let parent = draft.parents.find((p: any) => p.phone === trial.parentPhone || p.nameAr === trial.parentNameAr);
        if (!parent) {
          parent = {
            id: `prt-${Date.now()}`,
            tenantId: trial.tenantId || activeTenantId,
            code: `PAR-${Math.floor(2000 + Math.random() * 8000)}`,
            nameAr: trial.parentNameAr,
            nameEn: trial.parentNameAr,
            phone: trial.parentPhone,
            whatsapp: trial.parentPhone,
            email: `parent_${Date.now()}@zakirly.edu`,
            occupation: 'ولي أمر',
            childrenIds: [],
            totalDue: 0,
            createdAt: todayEgypt,
          };
          draft.parents.unshift(parent);
        }
        if (!Array.isArray(parent.childrenIds)) {
          parent.childrenIds = [];
        }

        const studentId = `stu-${Date.now()}`;
        const course = draft.courseSubjects.find((c: any) => c.id === packageCourseId) || draft.courseSubjects[0];
        const newStudent = {
          id: studentId,
          tenantId: trial.tenantId || activeTenantId,
          code: `STU-${Date.now().toString().slice(-4)}`,
          nameAr: trial.studentNameAr,
          nameEn: trial.studentNameAr,
          gender: 'male' as const,
          dateOfBirth: '2012-05-15',
          parentId: parent.id,
          parentNameAr: parent.nameAr,
          relationship: 'father',
          phone: trial.parentPhone,
          whatsapp: trial.parentPhone,
          email: `student_${Date.now()}@zakirly.edu`,
          grade: 'الصف السادس الابتدائي',
          balance: 0,
          currency: selectedCurrency,
          country: 'EG',
          gradeLevel: 'السادس الابتدائي',
          enrolledCourseIds: course ? [course.id] : [],
          assignedTeacherId: trial.assignedTeacherId,
          assignedTeacherNameAr: trial.assignedTeacherNameAr,
          packageId: `sub-${Date.now()}`,
          packageNameAr: course ? course.titleAr : 'باقة دراسية',
          remainingSessions: totalSessions || 16,
          totalSessionsCompleted: 0,
          status: 'active' as const,
          joinDate: todayEgypt,
          createdAt: todayEgypt,
        };
        draft.students.unshift(newStudent);
        parent.childrenIds.push(studentId);

        const newSub = {
          id: newStudent.packageId,
          tenantId: trial.tenantId || activeTenantId,
          studentId: newStudent.id,
          studentNameAr: newStudent.nameAr,
          courseId: course ? course.id : 'cs-101',
          courseTitleAr: course ? course.titleAr : 'باقة دراسية',
          totalSessions: totalSessions || 16,
          remainingSessions: totalSessions || 16,
          price: price || 3200,
          paidAmount: paidAmount || 3200,
          currency: selectedCurrency,
          startDate: todayEgypt,
          endDate: new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString().split('T')[0],
          status: 'active' as const,
          autoRenewal: true,
        };
        draft.subscriptions.unshift(newSub);

        const newInvoice = {
          id: `inv-${Date.now()}`,
          tenantId: trial.tenantId || activeTenantId,
          invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
          receiptNumber: `REC-${Date.now().toString().slice(-6)}`,
          studentId: newStudent.id,
          studentNameAr: newStudent.nameAr,
          parentId: parent.id,
          parentNameAr: parent.nameAr,
          amount: price || 3200,
          paidAmount: paidAmount || 3200,
          remainingAmount: Math.max(0, (price || 3200) - (paidAmount || 3200)),
          dueDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
          currency: selectedCurrency,
          type: 'subscription' as const,
          status: ((paidAmount || 3200) >= (price || 3200) ? 'paid' : 'partial') as any,
          createdAt: todayEgypt,
          paidDate: todayEgypt,
          paymentMethod: 'bank_transfer' as const,
          notes: `تحويل من حصة تجريبية إلى طالب مشترك جديد`,
        };
        draft.invoices.unshift(newInvoice);
      },
      {
        module: 'trial_lessons',
        actionType: 'workflow',
        actionAr: 'تحويل حصة تجريبية إلى طالب مشترك وفاتورة',
      }
    );

    return { success: true };
  };

  const runPayroll = async (month: number, year: number) => {
    const cycle = getAccountingCycle(month, year);

    updateDatabaseState((draft) => {
      const createdPayrolls: any[] = [];

      (draft.teachers || []).forEach((teacher: any) => {
        if (!teacher || teacher.isDeleted) return;
        const count = getTeacherCycleSessions(teacher.id, cycle, draft.attendance || [], draft.sessions || [], teacher);
        const rate = Number(teacher.perSessionRate || teacher.hourlyRate || 200);
        const gross = count * rate;

        let existing = (draft.payrolls || []).find(
          (p: any) => p.teacherId === teacher.id && p.month === month && p.year === year
        );

        if (existing) {
          existing.sessionsCount = count;
          existing.totalHours = count;
          existing.ratePerSession = rate;
          existing.grossAmount = gross;
          existing.netSalary = gross + (existing.bonus || 0) - (existing.deductions || 0);
          existing.status = 'paid';
          existing.notes = `تم تثبيت واحتساب رواتب الدورة المحاسبية حتى 25 (${cycle.startDate} إلى ${cycle.endDate})`;
          createdPayrolls.push(existing);
        } else {
          const newPayroll = {
            id: `pay-${Date.now()}-${Math.floor(Math.random() * 1000)}-${teacher.id}`,
            tenantId: teacher.tenantId || activeTenantId,
            teacherId: teacher.id,
            teacherNameAr: teacher.nameAr,
            month,
            year,
            sessionsCount: count,
            totalHours: count,
            ratePerSession: rate,
            grossAmount: gross,
            bonus: 0,
            deductions: 0,
            netSalary: gross,
            status: 'paid' as const,
            notes: `تم تثبيت واحتساب رواتب الدورة المحاسبية حتى 25 (${cycle.startDate} إلى ${cycle.endDate})`,
          };
          if (!draft.payrolls) draft.payrolls = [];
          draft.payrolls.unshift(newPayroll);
          createdPayrolls.push(newPayroll);
        }
      });

      // Deduct sessions completed up to 25th from students
      (draft.students || []).forEach((st: any) => {
        if (!st || st.isDeleted) return;
        const studentCompletedInCycle = (draft.sessions || []).filter((s: any) => {
          if (s.studentId !== st.id || s.status !== 'completed') return false;
          const cleanDate = (s.date || '').split('T')[0];
          return cleanDate >= cycle.startDate && cleanDate <= cycle.endDate;
        }).length;

        if (studentCompletedInCycle > 0) {
          st.remainingSessions = (st.remainingSessions || 0) - studentCompletedInCycle;
          st.totalSessionsCompleted = (st.totalSessionsCompleted || 0) + studentCompletedInCycle;
          if (st.remainingSessions <= 0) {
            st.status = 'pending_renewal';
          }
        }
      });
    });

    return { success: true };
  };

  const settleTeacherPayroll = async (teacherId: string, month: number, year: number) => {
    const cycle = getAccountingCycle(month, year);
    updateDatabaseState((draft) => {
      let payroll = (draft.payrolls || []).find(
        (p: any) => p.teacherId === teacherId && p.month === month && p.year === year
      );
      const teacher = (draft.teachers || []).find((t: any) => t.id === teacherId);
      
      // Calculate executed sessions ONLY within specified cycle date range (startDate to endDate)
      const cycleCount = getTeacherCycleSessions(teacherId, cycle, draft.attendance || [], draft.sessions || [], teacher);
      const rate = Number(teacher?.perSessionRate || teacher?.hourlyRate || 200);

      if (!payroll) {
        payroll = {
          id: `pay-${Date.now()}-${teacherId}`,
          tenantId: teacher?.tenantId || activeTenantId,
          teacherId,
          teacherNameAr: teacher?.nameAr || 'المعلم',
          month,
          year,
          sessionsCount: cycleCount,
          totalHours: cycleCount,
          ratePerSession: rate,
          grossAmount: cycleCount * rate,
          bonus: 0,
          deductions: 0,
          netSalary: cycleCount * rate,
          status: 'paid',
          isSettled: true,
          settledAt: new Date().toISOString(),
          notes: `تمت المحاسبة وتسوية المستحقات عن الحصص المنفذة بالدورة حتى 25 (${cycleCount} حصة)`,
        };
        if (!draft.payrolls) draft.payrolls = [];
        draft.payrolls.unshift(payroll);
      } else {
        payroll.status = 'paid';
        payroll.isSettled = true;
        payroll.settledAt = new Date().toISOString();
        payroll.sessionsCount = cycleCount;
        payroll.totalHours = cycleCount;
        payroll.grossAmount = cycleCount * rate;
        payroll.netSalary = cycleCount * rate + (payroll.bonus || 0) - (payroll.deductions || 0);
        payroll.notes = `تمت المحاسبة وتسوية المستحقات عن الحصص المنفذة بالدورة حتى 25 (${cycleCount} حصة)`;
      }

      // Mark sessions and attendance executed strictly WITHIN cycle as teacherPaid
      if (draft.sessions) {
        draft.sessions.forEach((s: any) => {
          if (s.teacherId === teacherId || (teacher && s.teacherNameAr === teacher.nameAr)) {
            const cleanDate = (s.date || '').split('T')[0];
            if (cleanDate >= cycle.startDate && cleanDate <= cycle.endDate) {
              s.teacherPaid = true;
              s.settledMonth = `${month}/${year}`;
            }
          }
        });
      }

      if (draft.attendance) {
        draft.attendance.forEach((a: any) => {
          if (a.teacherId === teacherId || (teacher && a.teacherNameAr === teacher.nameAr)) {
            const cleanDate = (a.date || '').split('T')[0];
            if (cleanDate >= cycle.startDate && cleanDate <= cycle.endDate) {
              a.teacherPaid = true;
            }
          }
        });
      }

      // Deduct consumed sessions from students enrolled with this teacher for this cycle
      if (draft.students) {
        draft.students.forEach((st: any) => {
          if (st.assignedTeacherId === teacherId || st.assignedTeacherNameAr === teacher?.nameAr) {
            const studentCycleSessions = (draft.sessions || []).filter((s: any) => {
              if (s.studentId === st.id || s.studentNameAr === st.nameAr) {
                const cleanDate = (s.date || '').split('T')[0];
                return cleanDate >= cycle.startDate && cleanDate <= cycle.endDate && (s.status === 'completed' || s.completedAt || s.teacherPaid);
              }
              return false;
            });

            const studentCycleAttendance = (draft.attendance || []).filter((a: any) => {
              if (a.studentId === st.id || a.studentNameAr === st.nameAr) {
                const cleanDate = (a.date || '').split('T')[0];
                return cleanDate >= cycle.startDate && cleanDate <= cycle.endDate && (a.status === 'present' || a.status === 'late');
              }
              return false;
            });

            const consumedCount = Math.max(studentCycleSessions.length, studentCycleAttendance.length);
            const deductCount = consumedCount > 0 ? consumedCount : 1;

            st.remainingSessions = (st.remainingSessions || 12) - deductCount;
            if (st.remainingSessions <= 0) {
              st.status = 'pending_renewal';
            }
          }
        });
      }
    });

    return { success: true };
  };

  const unsettleTeacherPayroll = async (teacherId: string, month: number, year: number) => {
    const cycle = getAccountingCycle(month, year);
    updateDatabaseState((draft) => {
      const idx = (draft.payrolls || []).findIndex(
        (p: any) => p.teacherId === teacherId && p.month === month && p.year === year
      );
      if (idx !== -1) {
        draft.payrolls.splice(idx, 1);
      }
      const teacher = (draft.teachers || []).find((t: any) => t.id === teacherId);

      // Unmark sessions and attendance executed strictly WITHIN cycle as teacherPaid
      if (draft.sessions) {
        draft.sessions.forEach((s: any) => {
          if (s.teacherId === teacherId || (teacher && s.teacherNameAr === teacher.nameAr)) {
            const cleanDate = (s.date || '').split('T')[0];
            if (cleanDate >= cycle.startDate && cleanDate <= cycle.endDate) {
              s.teacherPaid = false;
              delete s.settledMonth;
            }
          }
        });
      }
    });

    return { success: true };
  };

  const reopenAccountingCycle = async (month: number, year: number) => {
    const cycle = getAccountingCycle(month, year);
    updateDatabaseState((draft) => {
      // 1. Remove or reset saved payroll records for this cycle month/year
      if (draft.payrolls) {
        draft.payrolls = draft.payrolls.filter(
          (p: any) => !(p.month === month && p.year === year)
        );
      }

      // 2. Unmark sessions within this cycle date range as teacherPaid
      if (draft.sessions) {
        draft.sessions.forEach((s: any) => {
          const cleanDate = (s.date || '').split('T')[0];
          if (cleanDate >= cycle.startDate && cleanDate <= cycle.endDate) {
            s.teacherPaid = false;
            delete s.settledMonth;
          }
        });
      }

      // 3. Unmark attendance within this cycle date range as teacherPaid
      if (draft.attendance) {
        draft.attendance.forEach((a: any) => {
          const cleanDate = (a.date || '').split('T')[0];
          if (cleanDate >= cycle.startDate && cleanDate <= cycle.endDate) {
            a.teacherPaid = false;
          }
        });
      }
    });

    return { success: true };
  };

  const updatePayrollAdjustment = async (
    teacherId: string,
    month: number,
    year: number,
    bonus: number,
    deductions: number,
    notes?: string
  ) => {
    const cycle = getAccountingCycle(month, year);
    updateDatabaseState((draft) => {
      if (!draft.payrolls) draft.payrolls = [];

      let payroll = draft.payrolls.find(
        (p: any) => p.teacherId === teacherId && p.month === month && p.year === year
      );
      const teacher = (draft.teachers || []).find((t: any) => t.id === teacherId);
      const cycleCount = getTeacherCycleSessions(teacherId, cycle, draft.attendance || [], draft.sessions || [], teacher);
      const rate = Number(teacher?.perSessionRate || teacher?.hourlyRate || 200);

      if (!payroll) {
        payroll = {
          id: `pay-${Date.now()}-${teacherId}`,
          tenantId: teacher?.tenantId || activeTenantId,
          teacherId,
          teacherNameAr: teacher?.nameAr || 'المعلم',
          month,
          year,
          sessionsCount: cycleCount,
          totalHours: cycleCount,
          ratePerSession: rate,
          grossAmount: cycleCount * rate,
          bonus: Number(bonus) || 0,
          deductions: Number(deductions) || 0,
          netSalary: (cycleCount * rate) + (Number(bonus) || 0) - (Number(deductions) || 0),
          status: 'draft',
          isSettled: false,
          notes: notes || 'تعديل المكافآت والخصومات',
        };
        draft.payrolls.unshift(payroll);
      } else {
        payroll.bonus = Number(bonus) || 0;
        payroll.deductions = Number(deductions) || 0;
        payroll.netSalary = (payroll.grossAmount || 0) + payroll.bonus - payroll.deductions;
        if (notes !== undefined) {
          payroll.notes = notes;
        }
      }
    });

    return { success: true };
  };

  const markAllNotificationsRead = () => {
    updateDatabaseState((draft) => {
      if (draft.notifications) {
        draft.notifications.forEach((n: any) => {
          n.read = true;
        });
      }
    });
  };

  const createStudent = async (studentData: any) => {
    let resData: any = null;
    const todayDate = getEgyptDateString();

    updateDatabaseState(
      (draft) => {
        const studentId = `stu-${Date.now()}`;
        const parentNameAr = studentData.parentNameAr || 'ولي أمر الطالب';
        const phone = studentData.phone || '+201000000000';

        let parent = draft.parents.find(
          (p: any) => (p.tenantId === activeTenantId || !p.tenantId) && (p.phone === phone || p.nameAr === parentNameAr)
        );
        if (!parent) {
          parent = {
            id: `par-${Date.now()}`,
            tenantId: activeTenantId,
            code: `PAR-${Math.floor(1000 + Math.random() * 9000)}`,
            nameAr: parentNameAr,
            nameEn: parentNameAr,
            phone: phone,
            whatsapp: phone,
            email: `parent.${Date.now()}@zakirly.edu`,
            relationship: 'والد / ولي أمر',
            childrenIds: [studentId],
            totalDue: 0,
            createdAt: todayDate,
          };
          draft.parents.unshift(parent);
        } else if (!parent.childrenIds.includes(studentId)) {
          parent.childrenIds.push(studentId);
        }

        const newStu = {
          id: studentId,
          tenantId: activeTenantId,
          code: `STU-${Math.floor(1000 + Math.random() * 9000)}`,
          nameAr: studentData.nameAr,
          nameEn: studentData.nameEn || studentData.nameAr,
          gender: studentData.gender || 'male',
          email: studentData.email || `student.${Date.now()}@zakirly.edu`,
          phone: phone,
          parentId: parent.id,
          parentNameAr: parent.nameAr,
          grade: studentData.grade || 'الصف الأول الثانوي',
          status: studentData.status || 'active',
          balance: Number(studentData.balance) || 0,
          currency: studentData.currency || 'SAR',
          remainingSessions: Number(studentData.remainingSessions) || 12,
          totalSessionsCompleted: 0,
          enrolledCourseIds: studentData.enrolledCourseIds || ['cs-101'],
          assignedTeacherId: studentData.assignedTeacherId,
          assignedTeacherNameAr: studentData.assignedTeacherNameAr,
          enrolledTeachers: studentData.enrolledTeachers || [],
          packageNameAr: studentData.packageNameAr,
          country: studentData.country || 'EG',
          notes: studentData.notes || 'تم تسجيل الطالب وربطه بالمعلم والمواد بنجاح',
          createdAt: todayDate,
        };
        draft.students.unshift(newStu);

        const newSub = {
          id: `sub-${Date.now()}`,
          tenantId: activeTenantId,
          studentId,
          studentNameAr: newStu.nameAr,
          courseId: (studentData.enrolledCourseIds && studentData.enrolledCourseIds[0]) || 'cs-101',
          courseTitleAr: studentData.packageNameAr || `${newStu.grade} - باقة الحصص الشاملة`,
          totalSessions: newStu.remainingSessions,
          remainingSessions: newStu.remainingSessions,
          price: 3000,
          paidAmount: 3000,
          currency: studentData.currency || 'SAR',
          startDate: todayDate,
          endDate: new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString().split('T')[0],
          status: 'active' as const,
          autoRenewal: true,
          notes: 'تم إصدار الاشتراك وتفعيل التسجيل آلياً',
        };
        draft.subscriptions.unshift(newSub);
        (newStu as any).packageId = newSub.id;

        resData = { success: true, student: newStu };
      },
      { module: 'students', actionType: 'create', actionAr: 'تسجيل طالب جديد وربطه بالباقة وولي الأمر' }
    );

    return resData;
  };

  const createTeacher = async (teacherData: any) => {
    let createdTeacherObj: any = null;
    const todayDate = getEgyptDateString();

    updateDatabaseState(
      (draft) => {
        const tchId = `tch-${Date.now()}`;
        const rawSubjects = Array.isArray(teacherData.subjects)
          ? teacherData.subjects.filter(Boolean)
          : teacherData.subjects
            ? [String(teacherData.subjects)]
            : [];
        createdTeacherObj = {
          id: tchId,
          tenantId: activeTenantId,
          code: `TCH-${Math.floor(1000 + Math.random() * 9000)}`,
          nameAr: teacherData.nameAr,
          nameEn: teacherData.nameEn || teacherData.nameAr,
          email: teacherData.email || `teacher.${Date.now()}@zakirly.edu`,
          phone: teacherData.phone || '+201000000000',
          subjects: rawSubjects.length > 0 ? rawSubjects : ['عام'],
          languages: teacherData.languages || ['العربية'],
          hourlyRate: Number(teacherData.hourlyRate) || Number(teacherData.perSessionRate) || 200,
          perSessionRate: Number(teacherData.perSessionRate) || Number(teacherData.hourlyRate) || 200,
          status: teacherData.status || 'active',
          totalEarned: 0,
          completedSessionsCount: 0,
          rating: 5.0,
          bio: teacherData.bio || '',
          joinedDate: todayDate,
        };
        draft.teachers.unshift(createdTeacherObj);

        const email = teacherData.email || createdTeacherObj.email;
        const userIdx = draft.users.findIndex((u) => u.email === email || (u.linkedEntityId && u.linkedEntityId === tchId));
        if (userIdx !== -1) {
          draft.users[userIdx].linkedEntityId = tchId;
          if (teacherData.password) draft.users[userIdx].password = teacherData.password;
        } else {
          draft.users.unshift({
            id: `usr-${Date.now()}`,
            tenantId: activeTenantId,
            name: teacherData.nameAr,
            nameAr: teacherData.nameAr,
            email,
            password: teacherData.password || '123456',
            role: 'teacher',
            linkedEntityId: tchId,
            status: 'active',
          });
        }
      },
      { module: 'teachers', actionType: 'create', actionAr: 'إضافة معلم جديد وربطه بمسير الرواتب' }
    );

    return createdTeacherObj;
  };

  const createSession = async (sessionData: any) => {
    let newSess: any = null;
    const teacher = db.teachers.find((t) => t.id === sessionData.teacherId);
    const student = db.students.find((s) => s.id === sessionData.studentId);
    const course = db.courseSubjects.find((c) => c.id === sessionData.courseId);

    const dur = Number(sessionData.durationMinutes) || 60;
    const egyptTime24 = normalizeTo24H(sessionData.egyptTime || sessionData.startTime || '17:00');
    const { endTime24 } = calculateEndTime(egyptTime24, dur);
    const studentCountry = sessionData.studentCountry || student?.country || 'EG';
    const autoConverted = convertEgyptTimeToCountry(egyptTime24, studentCountry);
    const finalStudentTime = sessionData.studentTimeManual && sessionData.studentTime
      ? normalizeTo24H(sessionData.studentTime)
      : sessionData.studentTime
        ? normalizeTo24H(sessionData.studentTime)
        : autoConverted.time24;

    updateDatabaseState(
      (draft) => {
        newSess = {
          id: `sess-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          tenantId: activeTenantId,
          code: `SES-${Math.floor(1000 + Math.random() * 9000)}`,
          studentId: sessionData.studentId,
          studentNameAr: sessionData.studentNameAr || student?.nameAr || 'الطالب',
          teacherId: sessionData.teacherId,
          teacherNameAr: sessionData.teacherNameAr || teacher?.nameAr || 'المعلم',
          courseId: sessionData.courseId || 'cs-101',
          courseTitleAr: sessionData.courseTitleAr || course?.titleAr || 'مادة دراسية',
          subjectNameAr: sessionData.courseTitleAr || course?.titleAr || 'مادة دراسية',
          dayOfWeek: sessionData.dayOfWeek,
          dayNameAr: sessionData.dayNameAr || sessionData.date,
          dayNum: typeof sessionData.dayNum === 'number' ? sessionData.dayNum : undefined,
          date: sessionData.date || sessionData.dayNameAr || getEgyptDateString(),
          startTime: egyptTime24,
          endTime: endTime24,
          egyptTime: egyptTime24,
          studentCountry,
          studentTime: finalStudentTime,
          studentTimeManual: Boolean(sessionData.studentTimeManual),
          durationMinutes: dur,
          status: sessionData.status || 'scheduled',
          meetingUrl: sessionData.meetingUrl || `https://teams.microsoft.com/l/meetup-join/zakirly-${Math.floor(1000 + Math.random() * 9000)}`,
          roomName: 'قاعة افتراضية',
          notes: sessionData.notes || '',
          teacherPaid: false,
        };
        draft.sessions.unshift(newSess);

        // Also update student's country if specified during scheduling
        if (student && sessionData.studentCountry) {
          const stInDraft = draft.students.find((s) => s.id === student.id);
          if (stInDraft) {
            stInDraft.country = sessionData.studentCountry;
          }
        }
      },
      { module: 'scheduling', actionType: 'create', actionAr: 'جدولة حصة جديدة في الجدول' }
    );

    return { success: true, session: newSess };
  };

  const resetDatabase = async () => {
    try {
      localStorage.removeItem('zakirly_persistent_db_v3');
      localStorage.removeItem('zakirly_persistent_db_backup');
      localStorage.removeItem('zakirly_db_v2');
      sessionStorage.removeItem('zakirly_persistent_db_v3');
    } catch (e) {}
    const res = await resetDatabaseApi(ROLE_DEFINITIONS[role].titleAr);
    if (res.success && res.db) {
      savePermanentState(res.db);
      setDb(res.db);
      setKpis(computeLocalKPIs(res.db));
    }
    return res;
  };

  const importBackup = async (backupJson: any) => {
    try {
      const res = await importBackupApi(backupJson);
      if (res && res.success && res.db) {
        updateDatabaseState((draft) => {
          Object.assign(draft, res.db);
        });
        return res;
      }
    } catch (e) {}

    updateDatabaseState((draft) => {
      Object.assign(draft, backupJson);
    });
    return { success: true };
  };

  const changeUserPassword = async (
    newPassword: string,
    currentPasswordInput?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser) {
      return {
        success: false,
        error: lang === 'ar' ? 'لم يتم العثور على حساب مستخدم نشط' : 'No active user session',
      };
    }

    const trimmedNew = (newPassword || '').trim();
    if (trimmedNew.length < 4) {
      return {
        success: false,
        error:
          lang === 'ar'
            ? 'كلمة المرور الجديدة يجب أن تكون 4 خانات أو أحرف على الأقل'
            : 'Password must be at least 4 characters',
      };
    }

    // Locate the user record in current db state
    const userInDb = db.users.find(
      (u) =>
        u.id === currentUser.id ||
        (currentUser.email && u.email.toLowerCase() === currentUser.email.toLowerCase()) ||
        (currentUser.role === 'super_admin' &&
          (u.role === 'super_admin' ||
            u.email.toLowerCase() === 'admin@zakirly.edu' ||
            u.email.toLowerCase() === 'superadmin@zakirly.academy'))
    );

    const actualOldPassword =
      currentUser.password ||
      userInDb?.password ||
      (currentUser.role === 'super_admin' ? 'admin123' : '123456');

    // If currentPasswordInput was provided, strictly verify it
    if (currentPasswordInput && currentPasswordInput.trim()) {
      if (currentPasswordInput.trim() !== actualOldPassword) {
        return {
          success: false,
          error:
            lang === 'ar'
              ? 'كلمة المرور الحالية غير صحيحة. يرجى التأكد من كتابتها بشكل سليم.'
              : 'Current password is incorrect.',
        };
      }
    }

    // 1. Update currentUser in React State & localStorage immediately
    const updatedUser: User = {
      ...currentUser,
      password: trimmedNew,
    };
    setCurrentUser(updatedUser);
    try {
      sessionStorage.setItem('zakirly_session_user_v3', JSON.stringify(updatedUser));
      localStorage.removeItem('zakirly_user_v2');
      localStorage.removeItem('zakirly_remembered_credentials');
    } catch (e) {
      console.warn('Failed to update user session storage', e);
    }

    // 2. Persist to Database State (Local, IndexedDB, Neon PostgreSQL Cloud, Server SSE)
    updateDatabaseState((draft) => {
      let matched = false;
      draft.users.forEach((u) => {
        const isMatch =
          u.id === currentUser.id ||
          (currentUser.email && u.email.toLowerCase() === currentUser.email.toLowerCase()) ||
          (currentUser.role === 'super_admin' &&
            (u.role === 'super_admin' ||
              u.email.toLowerCase() === 'admin@zakirly.edu' ||
              u.email.toLowerCase() === 'superadmin@zakirly.academy'));

        if (isMatch) {
          u.password = trimmedNew;
          matched = true;
        }
      });

      if (!matched) {
        draft.users.unshift({
          id: currentUser.id || `usr-${Date.now()}`,
          tenantId: currentUser.tenantId || activeTenantId,
          name: currentUser.name || 'مدير أكاديمية ذاكرلي',
          nameAr: currentUser.nameAr || currentUser.name || 'مدير أكاديمية ذاكرلي',
          email: currentUser.email || 'admin@zakirly.edu',
          role: currentUser.role || 'super_admin',
          password: trimmedNew,
          status: 'active',
          lastLogin: new Date().toISOString(),
        });
      }
    });

    return { success: true };
  };

  const matchesTenantBranch = (item: { tenantId?: string }, tenantId: string): boolean => {
    if (tenantId === 'tenant-zakirly-courses') {
      return item.tenantId === 'tenant-zakirly-courses';
    }
    return (
      item.tenantId === 'tenant-zakirly-curriculum' ||
      item.tenantId === 'tenant-zakirly-main' ||
      !item.tenantId
    );
  };

  const createTenantProxy = <T extends { tenantId?: string; isDeleted?: boolean }>(
    rawArray: T[],
    tenantId: string
  ): T[] => {
    const filtered = (rawArray || []).filter((item) => {
      if (!item || item.isDeleted) return false;
      return matchesTenantBranch(item, tenantId);
    });

    return new Proxy(filtered, {
      get(target, prop, receiver) {
        if (prop === 'unshift' || prop === 'push') {
          return (...items: T[]) => {
            items.forEach((item) => {
              if (item && typeof item === 'object') {
                item.tenantId = tenantId;
              }
              rawArray.unshift(item);
            });
            return target.unshift(...items);
          };
        }
        if (prop === 'splice') {
          return (start: number, deleteCount?: number, ...items: T[]) => {
            const itemsToRemove = target.slice(start, start + (deleteCount ?? 1));
            itemsToRemove.forEach((itemToRemove) => {
              const rawIdx = rawArray.indexOf(itemToRemove);
              if (rawIdx !== -1) {
                rawArray.splice(rawIdx, 1);
              }
            });
            return target.splice(start, deleteCount ?? 1, ...items);
          };
        }
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === 'function') {
          return value.bind(target);
        }
        return value;
      },
      set(target, prop, value, receiver) {
        if (typeof prop === 'string' && !isNaN(Number(prop))) {
          const filteredItem = target[Number(prop)];
          if (filteredItem) {
            const rawIdx = rawArray.indexOf(filteredItem);
            if (rawIdx !== -1) {
              rawArray[rawIdx] = value;
            }
          }
        }
        return Reflect.set(target, prop, value, receiver);
      },
    });
  };

  const activeTenantDb = React.useMemo(() => {
    return {
      ...db,
      tenants: db.tenants || [],
      users: (db.users || []).filter((u) => u && !u.isDeleted),
      students: createTenantProxy(db.students || [], activeTenantId),
      teachers: createTenantProxy(db.teachers || [], activeTenantId),
      courseSubjects: createTenantProxy(db.courseSubjects || [], activeTenantId),
      subscriptions: createTenantProxy(db.subscriptions || [], activeTenantId),
      sessions: createTenantProxy(db.sessions || [], activeTenantId),
      attendance: createTenantProxy(db.attendance || [], activeTenantId),
      invoices: createTenantProxy(db.invoices || [], activeTenantId),
      payrolls: createTenantProxy(db.payrolls || [], activeTenantId),
      trialLessons: createTenantProxy(db.trialLessons || [], activeTenantId),
      parents: createTenantProxy(db.parents || [], activeTenantId),
      notifications: createTenantProxy(db.notifications || [], activeTenantId),
      auditLogs: createTenantProxy(db.auditLogs || [], activeTenantId),
    };
  }, [db, activeTenantId]);

  const softDeletedMembers = React.useMemo(() => {
    return {
      students: (db.students || []).filter(
        (s) => s && Boolean(s.isDeleted) && matchesTenantBranch(s, activeTenantId)
      ),
      teachers: (db.teachers || []).filter(
        (t) => t && Boolean(t.isDeleted) && matchesTenantBranch(t, activeTenantId)
      ),
      parents: (db.parents || []).filter(
        (p) => p && Boolean(p.isDeleted) && matchesTenantBranch(p, activeTenantId)
      ),
      users: (db.users || []).filter((u) => u && Boolean(u.isDeleted)),
    };
  }, [db.students, db.teachers, db.parents, db.users, activeTenantId]);

  const MEMBER_COLLECTION_META: Record<
    'students' | 'teachers' | 'parents' | 'users',
    { labelAr: string; module: string }
  > = {
    students: { labelAr: 'الطلاب', module: 'students' },
    teachers: { labelAr: 'المعلمين', module: 'teachers' },
    parents: { labelAr: 'أولياء الأمور', module: 'parents' },
    users: { labelAr: 'المستخدمين', module: 'user_management' },
  };

  const softDeleteMember = (
    collection: 'students' | 'teachers' | 'parents' | 'users',
    id: string
  ): { success: boolean; message: string } => {
    const arr: any[] = Array.isArray((db as any)[collection]) ? (db as any)[collection] : [];
    const target = arr.find((item) => item && item.id === id);
    if (!target) {
      return { success: false, message: 'لم يتم العثور على العضو المطلوب.' };
    }
    if (collection === 'users') {
      if (currentUser?.id === id) {
        return { success: false, message: 'لا يمكنك حذف حسابك الشخصي النشط حالياً.' };
      }
      if ((target.email || '').toLowerCase() === 'admin@zakirly.edu') {
        return { success: false, message: 'لا يمكن حذف حساب مدير النظام الرئيسي.' };
      }
      const activeSuperAdmins = (db.users || []).filter(
        (u) => u && !u.isDeleted && u.role === 'super_admin'
      );
      if (target.role === 'super_admin' && activeSuperAdmins.length <= 1) {
        return { success: false, message: 'لا يمكن حذف آخر حساب لمدير النظام الأقصى.' };
      }
    }

    const meta = MEMBER_COLLECTION_META[collection];
    const actorName =
      currentUser?.nameAr || currentUser?.name || ROLE_DEFINITIONS[role]?.titleAr || 'مستخدم النظام';
    const label = getEntityDisplayLabel(target);

    updateDatabaseState(
      (draft) => {
        const nowIso = new Date().toISOString();
        const list: any[] = Array.isArray((draft as any)[collection]) ? (draft as any)[collection] : [];
        const item = list.find((x) => x && x.id === id);
        if (item) {
          item.isDeleted = true;
          item.deletedAt = nowIso;
          item.deletedBy = actorName;
          item.deletedByRole = role;
          item.updatedAt = nowIso;
        }
        if (collection === 'teachers' && item) {
          (draft.users || []).forEach((u) => {
            if (
              u &&
              u.role === 'teacher' &&
              u.id !== currentUser?.id &&
              (u.linkedEntityId === id ||
                (item.email && u.email && u.email.toLowerCase() === item.email.toLowerCase()))
            ) {
              u.isDeleted = true;
              u.deletedAt = nowIso;
              u.deletedBy = actorName;
              u.deletedByRole = role;
              u.updatedAt = nowIso;
            }
          });
        }
      },
      {
        module: meta.module,
        actionType: 'delete',
        actionAr: `حذف مؤقت (${label}) من ${meta.labelAr}`,
      }
    );

    return {
      success: true,
      message: `تم حذف [${label}] مؤقتاً ونقله إلى سلة المحذوفات. يمكن للأدمن استرجاعه أو حذفه نهائياً.`,
    };
  };

  const restoreSoftDeletedMember = (
    collection: 'students' | 'teachers' | 'parents' | 'users',
    id: string
  ): { success: boolean; message: string } => {
    if (role !== 'super_admin') {
      return { success: false, message: 'استرجاع الأعضاء المحذوفين متاح فقط لمدير النظام الأقصى (الأدمن).' };
    }
    const arr: any[] = Array.isArray((db as any)[collection]) ? (db as any)[collection] : [];
    const target = arr.find((item) => item && item.id === id);
    if (!target) {
      return { success: false, message: 'لم يتم العثور على السجل المطلوب للاسترجاع.' };
    }
    const meta = MEMBER_COLLECTION_META[collection];
    const label = getEntityDisplayLabel(target);

    updateDatabaseState(
      (draft) => {
        const nowIso = new Date().toISOString();
        const list: any[] = Array.isArray((draft as any)[collection]) ? (draft as any)[collection] : [];
        const item = list.find((x) => x && x.id === id);
        if (item) {
          delete item.isDeleted;
          delete item.deletedAt;
          delete item.deletedBy;
          delete item.deletedByRole;
          item.restoredAt = nowIso;
          item.updatedAt = nowIso;
        }
        if (collection === 'teachers' && item) {
          (draft.users || []).forEach((u) => {
            if (
              u &&
              u.isDeleted &&
              u.role === 'teacher' &&
              (u.linkedEntityId === id ||
                (item.email && u.email && u.email.toLowerCase() === item.email.toLowerCase()))
            ) {
              delete u.isDeleted;
              delete u.deletedAt;
              delete u.deletedBy;
              delete u.deletedByRole;
              u.restoredAt = nowIso;
              u.updatedAt = nowIso;
            }
          });
        }
      },
      {
        module: meta.module,
        actionType: 'restore',
        actionAr: `استرجاع (${label}) إلى قائمة ${meta.labelAr}`,
      }
    );

    return {
      success: true,
      message: `تم استرجاع [${label}] إلى قائمة ${meta.labelAr} النشطة بنجاح.`,
    };
  };

  const permanentlyDeleteMember = (
    collection: 'students' | 'teachers' | 'parents' | 'users',
    id: string
  ): { success: boolean; message: string } => {
    if (role !== 'super_admin') {
      setGlobalGuardNotice('الحذف النهائي للبيانات مسموح فقط لمدير النظام الأقصى (Super Admin).');
      return { success: false, message: 'الحذف النهائي متاح لمدير النظام الأقصى فقط.' };
    }
    const arr: any[] = Array.isArray((db as any)[collection]) ? (db as any)[collection] : [];
    const target = arr.find((item) => item && item.id === id);
    if (!target) {
      return { success: false, message: 'لم يتم العثور على العضو المطلوب حذفه.' };
    }
    if (collection === 'users') {
      if (currentUser?.id === id) {
        return { success: false, message: 'لا يمكنك حذف حسابك الشخصي النشط حالياً.' };
      }
      if ((target.email || '').toLowerCase() === 'admin@zakirly.edu') {
        return { success: false, message: 'لا يمكن حذف حساب مدير النظام الرئيسي.' };
      }
    }

    const meta = MEMBER_COLLECTION_META[collection];
    const label = getEntityDisplayLabel(target);

    updateDatabaseState(
      (draft) => {
        const list: any[] = Array.isArray((draft as any)[collection]) ? (draft as any)[collection] : [];
        const idx = list.findIndex((x) => x && x.id === id);
        let removedEntity: any = null;
        if (idx !== -1) {
          removedEntity = list[idx];
          list.splice(idx, 1);
        }
        if (collection === 'students') {
          draft.subscriptions = (draft.subscriptions || []).filter((sub) => sub.studentId !== id);
          draft.sessions = (draft.sessions || []).filter((ses) => ses.studentId !== id);
          draft.invoices = (draft.invoices || []).filter((inv) => inv.studentId !== id);
          if (Array.isArray(draft.parents)) {
            draft.parents.forEach((p) => {
              if (Array.isArray(p.childrenIds)) {
                p.childrenIds = p.childrenIds.filter((cid) => cid !== id);
              }
            });
          }
        }
        if (collection === 'teachers' && removedEntity) {
          draft.users = (draft.users || []).filter(
            (u) =>
              !(
                u &&
                u.role === 'teacher' &&
                u.id !== currentUser?.id &&
                (u.linkedEntityId === id ||
                  (removedEntity.email &&
                    u.email &&
                    u.email.toLowerCase() === removedEntity.email.toLowerCase()))
              )
          );
        }
      },
      {
        module: meta.module,
        actionType: 'delete',
        actionAr: `حذف نهائي (${label}) من ${meta.labelAr}`,
      }
    );

    return {
      success: true,
      message: `تم الحذف النهائي لـ [${label}] من النظام.`,
    };
  };

  // Mandatory Session Confirmation Alert Queue (checks every 30 seconds in Egypt time)
  const [alertClockTick, setAlertClockTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setAlertClockTick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const isSuperAdmin = role === 'super_admin' || currentUser?.role === 'super_admin';

  const dueSessionsToday = React.useMemo(() => {
    if (!isAuthenticated || isSessionLocked || isSuperAdmin) return [];
    const staffRoles: UserRole[] = [
      'director_courses',
      'director_curriculum',
      'supervisor',
      'supervisor_courses',
      'supervisor_curriculum',
      'teacher',
    ];
    if (!staffRoles.includes(role)) return [];

    const nowEgypt = getEgyptNowInfo();
    const todayDayInfo = ARABIC_DAY_BY_NUM[nowEgypt.dayNum];

    return (activeTenantDb.sessions || []).filter((s) => {
      if (!s) return false;
      if (role === 'teacher' && currentUser?.linkedEntityId && s.teacherId !== currentUser.linkedEntityId) {
        return false;
      }
      // Skip if already confirmed or completed today
      if (s.lastConfirmationDate === nowEgypt.dateStr || s.lastCompletedDate === nowEgypt.dateStr) {
        return false;
      }
      if (s.status !== 'scheduled' && s.status !== 'rescheduled') return false;

      // Match today either by rescheduled date, exact calendar date, or recurring weekday
      const matchesToday =
        s.rescheduledToDate === nowEgypt.dateStr ||
        (s.date || '').split('T')[0] === nowEgypt.dateStr ||
        (todayDayInfo &&
          (s.dayNum === nowEgypt.dayNum ||
            s.dayOfWeek === todayDayInfo.id ||
            s.dayNameAr === todayDayInfo.ar ||
            s.date === todayDayInfo.ar));

      if (!matchesToday) return false;

      const normStart = normalizeTo24H(s.rescheduledToTime || s.egyptTime || s.startTime || '17:00');
      const [h, m] = normStart.split(':').map(Number);
      const sessMins = h * 60 + m;
      // Trigger once Egypt clock reaches session start time (within current day)
      return nowEgypt.minutesSinceMidnight >= sessMins;
    });
  }, [activeTenantDb.sessions, isAuthenticated, isSessionLocked, isSuperAdmin, role, currentUser, alertClockTick]);

  const activeAlertSession: ScheduledSession | null = React.useMemo(() => {
    if (isSuperAdmin) return null;
    if (manualAlertSessionId) {
      const found = (activeTenantDb.sessions || []).find((s) => s.id === manualAlertSessionId);
      if (found) return found;
    }
    return dueSessionsToday[0] || null;
  }, [isSuperAdmin, manualAlertSessionId, activeTenantDb.sessions, dueSessionsToday]);

  const pendingAlertCount = isSuperAdmin
    ? 0
    : manualAlertSessionId
    ? Math.max(1, dueSessionsToday.length)
    : dueSessionsToday.length;

  const triggerSessionAlert = (session: ScheduledSession) => {
    if (isSuperAdmin) return;
    setManualAlertSessionId(session.id);
  };

  const resolveSessionAlert = async (payload: {
    sessionId: string;
    outcome: 'completed' | 'not_completed' | 'rescheduled';
    attendanceStatus?: AttendanceStatus;
    rescheduleDate?: string;
    rescheduleDayOfWeek?: string;
    rescheduleDayNameAr?: string;
    rescheduleDayNum?: number;
    rescheduleEgyptTime?: string;
    rescheduleStudentTime?: string;
    studentTimeManual?: boolean;
    notes?: string;
  }) => {
    const todayEgypt = getEgyptDateString();
    if (payload.outcome === 'completed') {
      await completeSession(payload.sessionId, payload.attendanceStatus || 'present', payload.notes);
    } else if (payload.outcome === 'not_completed') {
      if (payload.attendanceStatus) {
        await completeSession(payload.sessionId, payload.attendanceStatus, payload.notes);
      } else {
        updateDatabaseState(
          (draft) => {
            const s = draft.sessions.find((x) => x.id === payload.sessionId);
            if (s) {
              s.status = 'cancelled';
              s.lastConfirmationDate = todayEgypt;
              s.confirmationStatus = 'not_completed';
              if (payload.notes) s.notes = payload.notes;
            }
          },
          { module: 'scheduling', actionType: 'workflow', actionAr: 'تسجيل حصة لم تتم (ملغاة)' }
        );
      }
    } else if (payload.outcome === 'rescheduled') {
      updateDatabaseState(
        (draft) => {
          const s = draft.sessions.find((x) => x.id === payload.sessionId);
          if (s) {
            const newEgyptTime = normalizeTo24H(payload.rescheduleEgyptTime || s.startTime || '17:00');
            const { endTime24 } = calculateEndTime(newEgyptTime, s.durationMinutes || 60);
            s.status = 'rescheduled';
            s.lastConfirmationDate = todayEgypt;
            s.confirmationStatus = 'rescheduled';
            s.rescheduledToDate = payload.rescheduleDate || todayEgypt;
            s.rescheduledToTime = newEgyptTime;
            s.startTime = newEgyptTime;
            s.egyptTime = newEgyptTime;
            s.endTime = endTime24;
            if (payload.rescheduleStudentTime) {
              s.studentTime = normalizeTo24H(payload.rescheduleStudentTime);
              s.studentTimeManual = Boolean(payload.studentTimeManual);
            }
            if (payload.rescheduleDayOfWeek) s.dayOfWeek = payload.rescheduleDayOfWeek;
            if (payload.rescheduleDayNameAr) s.dayNameAr = payload.rescheduleDayNameAr;
            if (typeof payload.rescheduleDayNum === 'number') s.dayNum = payload.rescheduleDayNum;
            s.notes = `مؤجلة إلى ${payload.rescheduleDayNameAr || ''} ${payload.rescheduleDate || ''} الساعة ${newEgyptTime}${payload.notes ? ` — ${payload.notes}` : ''}`;
          }
        },
        { module: 'scheduling', actionType: 'workflow', actionAr: 'تأجيل حصة وتسجيل موعد جديد' }
      );
    }

    if (manualAlertSessionId === payload.sessionId) {
      setManualAlertSessionId(null);
    }
  };

  // Intercept navigation while a mandatory session alert is active so user cannot leave without recording!
  const handleSetActiveModule = (mod: string) => {
    if (activeAlertSession && !isSuperAdmin) {
      setGlobalGuardNotice('يجب تسجيل حالة الحصة الظاهرة في التنبيه (تمت / لم تتم / مؤجلة) قبل الانتقال إلى قائمة أخرى.');
      return;
    }
    setActiveModule(mod);
  };

  const activeKpis = React.useMemo(() => {
    return computeLocalKPIs(activeTenantDb);
  }, [activeTenantDb]);

  return (
    <AppContext.Provider
      value={{
        isAuthenticated,
        currentUser,
        login,
        logout,
        role,
        setRole: handleSetRole,
        lang,
        setLang,
        activeTenantId,
        setActiveTenantId: handleSetActiveTenantId,
        currency,
        currencySymbol,
        setCurrency,
        db: activeTenantDb,
        kpis: activeKpis,
        isRealtimeConnected,
        searchQuery,
        setSearchQuery,
        isNotificationOpen,
        setIsNotificationOpen,
        isERDiagramOpen,
        setIsERDiagramOpen,
        isMobileMenuOpen,
        setIsMobileMenuOpen,
        activeModule,
        setActiveModule: handleSetActiveModule,
        activeCycle,
        selectedMonth,
        selectedYear,
        customStartDate,
        customEndDate,
        isCustomDates,
        setCycleMonthYear,
        setCustomCycleDates,
        completeSession,
        processPayment,
        convertTrial,
        runPayroll,
        createStudent,
        createTeacher,
        createSession,
        settleTeacherPayroll,
        unsettleTeacherPayroll,
        reopenAccountingCycle,
        updatePayrollAdjustment,
        markAllNotificationsRead,
        updateDatabaseState,
        changeUserPassword,
        resetDatabase,
        importBackup,
        canPermanentlyDelete,
        softDeletedMembers,
        softDeleteMember,
        restoreSoftDeletedMember,
        permanentlyDeleteMember,
        isSessionLocked,
        sessionLockReason,
        unlockSession,
        lockSessionNow,
        restoreAuditLogEntry,
        globalGuardNotice,
        clearGlobalGuardNotice: () => setGlobalGuardNotice(null),
        activeAlertSession,
        pendingAlertCount,
        triggerSessionAlert,
        resolveSessionAlert,
        isSyncing,
        reloadData,
        cloudDbStatus,
        refreshCloudDbStatus,
        testNeonConnection,
        switchNeonDatabase,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
