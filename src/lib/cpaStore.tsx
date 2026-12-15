import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AnnouncementItem,
  AttendanceStatus,
  AuditLog,
  Category,
  Certificate,
  Course,
  CourseModalityCode,
  CourseModalityConfig,
  CourseModule,
  CourseSession,
  CourseStatus,
  CpaDatabaseState,
  DiscountCode,
  Enrollment,
  Exam,
  FaqItem,
  InstallmentRecord,
  Instructor,
  LegacyLocalSummary,
  Lesson,
  MediaAsset,
  MutationResult,
  NewsItem,
  NotificationTemplate,
  Payment,
  PaymentMethodCode,
  PaymentMethodConfig,
  PendingOfflineAction,
  RoleConfig,
  Scholarship,
  SiteSettings,
  Student,
  StudentStatus,
  SupabaseDiagnosticReport,
  SyncHealthStatus,
  TableDiagnosticResult,
  Testimonial,
  UserAccount,
  UserRole,
} from '../types/cpa';
import {
  canEnrollInCourse,
  checkCertificateEligibility,
  computeCourseProgress,
  computeFinancialSummary,
  createEnrollmentPriceSnapshot,
  evaluateVideoWatchProgress,
  generateNextStudentCode,
  gradeExamSubmission,
  isActionAllowedOffline,
  isModalitySelectableForCourse,
  resolveSyncConflict,
  roleHasPermission,
  validateCourseForPublishing,
  validateCourseWorkflowTransition,
} from './domainRules';
import { sanitizeRichHtml } from './htmlSanitizer';
import {
  inferAssetTypeFromFile,
  removeAssetFromBucket,
  uploadAssetToBucket,
  type StorageBucketName,
} from './storageService';
import { ALL_PERMISSIONS, createInitialCpaState } from './seedData';
import {
  getSupabaseClient,
  hashPasswordSecure,
  isSupabaseConfigured,
  parseSupabaseError,
  supabaseProjectRef,
  supabaseUrlHost,
} from './supabaseClient';
import {
  createEmptyCpaState,
  DEFAULT_ROLES_CONFIG,
  mapAnnouncementRow,
  mapAuditLogRow,
  mapCategoryRow,
  mapCertificateRow,
  mapCourseModalityRow,
  mapCourseRow,
  mapCourseSessionRow,
  mapCourseToRow,
  mapDiscountRow,
  mapEnrollmentRow,
  mapExamAttemptRow,
  mapExamRow,
  mapFaqRow,
  mapInstallmentRow,
  mapInstructorAssignmentLogRow,
  mapInstructorRow,
  mapInstructorSessionRow,
  mapLearningEntitlementRow,
  mapLessonProgressRow,
  mapLessonRow,
  mapMediaAssetRow,
  mapModuleRow,
  mapNewsletterRow,
  mapNewsRow,
  mapNotificationRow,
  mapNotificationTemplateRow,
  mapPartnerRow,
  mapPaymentMethodRow,
  mapPaymentRow,
  mapPriceHistoryRow,
  mapProfileRowToUser,
  mapScholarshipRow,
  mapSecurityEventRow,
  mapSiteSettingsRow,
  mapStudentAttendanceRow,
  mapStudentRow,
  mapSupportMessageRow,
  mapTestimonialRow,
  normalizeSiteSettings,
} from './supabaseMappers';

const LEGACY_LOCAL_STORAGE_KEY = 'cpa_platform_8_db_v1';
const LEGACY_SESSION_KEY = 'cpa_platform_8_session_v1';
const OFFLINE_QUEUE_KEY = 'cpa_offline_queue_v1';

const LEGACY_DEMO_EMAILS = new Set([
  'etudiant.demo@cpa-aliane.edu',
  'formateur.demo@cpa-aliane.edu',
]);

const SEED_COURSE_IDS = new Set([
  'course-web',
  'course-solaire',
  'course-auto',
  'course-gestion',
  'course-bureautique',
  'course-anglais',
]);

interface SessionState {
  userId: string | null;
  mfaVerified: boolean;
}

interface CpaContextValue {
  db: CpaDatabaseState;
  currentUser: UserAccount | null;
  currentStudent: Student | null;
  currentInstructor: Instructor | null;
  sessionMfaVerified: boolean;
  hasSuperAdminAccount: boolean;
  supabaseConnected: boolean;
  supabaseProjectRef: string;
  isInitialLoading: boolean;
  syncStatus: SyncHealthStatus;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  realtimeConnected: boolean;
  pendingOfflineCount: number;
  legacyLocalSummary: LegacyLocalSummary | null;
  isPasswordRecoveryMode: boolean;
  hasPerm: (permissionCode: string) => boolean;
  refreshAllData: (reason?: string) => Promise<void>;
  runSupabaseDiagnostics: () => Promise<SupabaseDiagnosticReport>;
  migrateLegacyLocalDataToSupabase: () => Promise<MutationResult<{ migratedCount: number }>>;
  dismissLegacyLocalData: () => void;
  // Auth
  loginPublic: (email: string, password: string) => Promise<{ ok: boolean; error?: string; role?: UserRole }>;
  loginSuperAdmin: (
    email: string,
    password: string,
    mfaCode?: string
  ) => Promise<{ ok: boolean; error?: string; requiresMfaSetup?: boolean }>;
  bootstrapSuperAdmin: (input: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    mfaPin: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  completePasswordRecovery: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  logUnauthorizedAccess: (route: string) => void;
  // Public & Student
  registerStudentAndEnroll: (input: {
    firstName: string;
    lastName: string;
    birthDate: string;
    gender?: 'F' | 'M' | 'Autre';
    phone: string;
    email: string;
    password: string;
    address: string;
    city: string;
    country: string;
    educationLevel: string;
    courseId: string;
    paymentPlan: 'full' | 'installments';
    discountCode?: string;
    paymentMethodCode?: PaymentMethodCode;
    paymentAmount?: number;
    transactionRef?: string;
    supportingDocName?: string;
    chosenModality?: CourseModalityCode;
    sessionId?: string;
  }) => Promise<{ ok: boolean; error?: string; studentCode?: string }>;
  enrollExistingStudent: (input: {
    courseId: string;
    paymentPlan: 'full' | 'installments';
    discountCode?: string;
    chosenModality?: CourseModalityCode;
    sessionId?: string;
  }) => Promise<{ ok: boolean; error?: string; enrollmentId?: string }>;
  submitPayment: (input: {
    studentId: string;
    courseId: string;
    enrollmentId: string;
    amount: number;
    paymentMethodCode: PaymentMethodCode;
    transactionRef: string;
    paymentKind: 'registration' | 'tuition' | 'installment' | 'deposit';
    proofName?: string;
  }) => Promise<{ ok: boolean; error?: string; payment?: Payment }>;
  toggleFavoriteCourse: (courseId: string) => Promise<MutationResult>;
  toggleWishlistCourse: (courseId: string) => Promise<MutationResult>;
  updateStudentProfile: (
    updates: Partial<Pick<Student, 'firstName' | 'lastName' | 'phone' | 'address' | 'city' | 'country'>> & {
      newPassword?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  markNotificationRead: (notifId: string) => Promise<MutationResult>;
  // LMS & Exams
  markLessonComplete: (courseId: string, lessonId: string, completed: boolean) => Promise<MutationResult>;
  updateVideoProgress: (
    courseId: string,
    lessonId: string,
    watchedSeconds: number,
    durationSeconds: number
  ) => Promise<MutationResult>;
  saveLessonNotes: (courseId: string, lessonId: string, notes: string) => Promise<MutationResult>;
  submitExamAttempt: (
    examId: string,
    courseId: string,
    responses: Record<string, string[]>
  ) => Promise<{ ok: boolean; error?: string }>;
  gradeExamAttemptManual: (
    attemptId: string,
    questionPoints: Record<string, number>,
    questionComments: Record<string, string>,
    feedback: string
  ) => Promise<MutationResult>;
  // Content & Contact
  submitContactMessage: (input: {
    senderName: string;
    senderEmail: string;
    subject: string;
    message: string;
  }) => Promise<MutationResult>;
  subscribeNewsletter: (email: string) => Promise<{ ok: boolean; message: string }>;
  // Super Admin & Instructor CRUD
  saveCourse: (course: Partial<Course> & { id?: string }) => Promise<MutationResult<Course>>;
  updateCourseStatus: (courseId: string, status: CourseStatus) => Promise<MutationResult>;
  submitCourseForReview: (courseId: string, notes?: string) => Promise<MutationResult>;
  reviewCourseSubmission: (
    courseId: string,
    decision: CourseStatus,
    feedback?: string
  ) => Promise<MutationResult>;
  saveCourseModalities: (
    courseId: string,
    items: Array<Omit<CourseModalityConfig, 'id' | 'courseId'>>
  ) => Promise<MutationResult>;
  saveCourseSession: (
    session: Partial<CourseSession> & { courseId: string }
  ) => Promise<MutationResult<CourseSession>>;
  deleteCourseSession: (sessionId: string) => Promise<MutationResult>;
  assignInstructorToSession: (
    instructorId: string,
    sessionId: string,
    roleLabel?: string
  ) => Promise<MutationResult>;
  unassignInstructorFromSession: (instructorId: string, sessionId: string) => Promise<MutationResult>;
  archiveCourse: (courseId: string) => Promise<MutationResult>;
  saveModule: (mod: Partial<CourseModule> & { courseId: string }) => Promise<MutationResult<CourseModule>>;
  reorderModules: (courseId: string, orderedModuleIds: string[]) => Promise<MutationResult>;
  deleteModule: (moduleId: string) => Promise<MutationResult>;
  saveLesson: (les: Partial<Lesson> & { moduleId: string; courseId: string }) => Promise<MutationResult<Lesson>>;
  reorderLessons: (moduleId: string, orderedLessonIds: string[]) => Promise<MutationResult>;
  deleteLesson: (lessonId: string) => Promise<MutationResult>;
  uploadMediaAsset: (input: {
    file: File;
    bucket: StorageBucketName;
    courseId?: string;
    title?: string;
  }) => Promise<MutationResult<MediaAsset>>;
  deleteMediaAsset: (assetId: string) => Promise<MutationResult>;
  recordSessionAttendance: (
    sessionId: string,
    attendanceDate: string,
    records: Array<{ studentId: string; status: AttendanceStatus; notes?: string }>
  ) => Promise<MutationResult>;
  saveExam: (exam: Exam) => Promise<MutationResult<Exam>>;
  deleteExam: (examId: string) => Promise<MutationResult>;
  saveCategory: (cat: Partial<Category> & { name: string }) => Promise<MutationResult<Category>>;
  deleteCategory: (categoryId: string) => Promise<MutationResult>;
  addStudentManual: (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    city: string;
    educationLevel: string;
    courseId?: string;
  }) => Promise<{ ok: boolean; student?: Student; error?: string }>;
  updateStudentStatus: (studentId: string, status: StudentStatus) => Promise<MutationResult>;
  assignCourseToStudent: (
    studentId: string,
    courseId: string,
    grantAccessImmediately: boolean
  ) => Promise<MutationResult>;
  validateEnrollment: (enrollmentId: string, grantAccess: boolean) => Promise<MutationResult>;
  createInstructorAccount: (input: {
    fullName: string;
    email: string;
    phone: string;
    title: string;
    specialties: string[];
    bio: string;
    yearsExperience: number;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  assignInstructorToCourse: (courseId: string, instructorId: string) => Promise<MutationResult>;
  setPaymentUnderReview: (paymentId: string) => Promise<MutationResult>;
  validatePayment: (paymentId: string) => Promise<MutationResult>;
  refusePayment: (paymentId: string, reason: string) => Promise<MutationResult>;
  refundPayment: (paymentId: string) => Promise<MutationResult>;
  saveInstallmentsForEnrollment: (
    enrollmentId: string,
    items: Array<{ installmentNumber: number; amountDue: number; dueDate: string; status?: InstallmentRecord['status'] }>
  ) => Promise<MutationResult>;
  savePaymentMethod: (method: PaymentMethodConfig) => Promise<MutationResult>;
  saveDiscountCode: (
    discount: Omit<DiscountCode, 'id' | 'usesCount'> & { id?: string }
  ) => Promise<MutationResult>;
  grantScholarship: (input: {
    studentId: string;
    courseId?: string;
    title: string;
    coverageType: Scholarship['coverageType'];
    coverageValue: number;
    notes?: string;
  }) => Promise<MutationResult>;
  issueCertificate: (
    studentId: string,
    courseId: string,
    manualOverride: boolean
  ) => Promise<{ ok: boolean; error?: string; certificate?: Certificate }>;
  revokeCertificate: (certificateId: string) => Promise<MutationResult>;
  saveTestimonial: (
    t: Omit<Testimonial, 'id' | 'createdAt'> & { id?: string }
  ) => Promise<MutationResult>;
  setTestimonialStatus: (id: string, status: Testimonial['status']) => Promise<MutationResult>;
  saveNews: (n: Omit<NewsItem, 'id'> & { id?: string }) => Promise<MutationResult>;
  saveFaq: (f: Omit<FaqItem, 'id'> & { id?: string }) => Promise<MutationResult>;
  sendAnnouncement: (input: {
    title: string;
    body: string;
    targetRole: UserRole | 'all';
  }) => Promise<MutationResult>;
  publishTargetedAnnouncement: (input: {
    title: string;
    content: string;
    targetAudience: AnnouncementItem['targetAudience'];
    courseId?: string;
    sessionId?: string;
    expiresAt?: string;
  }) => Promise<MutationResult>;
  saveNotificationTemplate: (tpl: NotificationTemplate) => Promise<MutationResult>;
  replySupportMessage: (msgId: string, replyText: string) => Promise<MutationResult>;
  createAdminUser: (input: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role: 'admin' | 'super_admin';
  }) => Promise<{ ok: boolean; error?: string }>;
  updateUserRoleAndStatus: (
    userId: string,
    role: UserRole,
    isActive: boolean
  ) => Promise<MutationResult>;
  toggleRolePermission: (roleSlug: UserRole, permissionCode: string) => Promise<MutationResult>;
  saveSiteSettings: (settings: SiteSettings) => Promise<MutationResult>;
  purgeDemoData: () => Promise<MutationResult>;
}

const CpaContext = createContext<CpaContextValue | null>(null);

function isUuid(val?: string | null): boolean {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
}

function makeId(prefix = 'id'): string {
  if (isSupabaseConfigured) {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function slugify(input: string, fallback = 'element'): string {
  const s = (input || fallback)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return s || `${fallback}-${Date.now().toString(36)}`;
}

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function getRecoveryRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  const rawBase = import.meta.env.BASE_URL || '/';
  const basePrefix = rawBase === '/' ? '' : rawBase.replace(/\/+$/, '');
  return `${window.location.origin}${basePrefix}/connexion`;
}

function createEphemeralAuthClient(): SupabaseClient | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

function loadOfflineQueue(): PendingOfflineAction[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingOfflineAction[];
    return Array.isArray(parsed) ? parsed.filter((item) => isActionAllowedOffline(item.actionType)) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(queue: PendingOfflineAction[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (queue.length === 0) {
      localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    }
  } catch {
    // quota guard
  }
}

function detectLegacyLocalSummary(): LegacyLocalSummary | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CpaDatabaseState>;
    const customCourses = (parsed.courses ?? []).filter((c) => !c.isDemo && !SEED_COURSE_IDS.has(c.id));
    const customStudents = (parsed.students ?? []).filter(
      (s) => !s.isDemo && !LEGACY_DEMO_EMAILS.has(s.email?.toLowerCase?.() ?? '') && s.id !== 'stu-demo-1'
    );
    const customEnrollments = (parsed.enrollments ?? []).filter(
      (e) => e.id !== 'enr-demo-1' && e.studentId !== 'stu-demo-1'
    );
    const customPayments = (parsed.payments ?? []).filter(
      (p) => !p.isDemo && p.id !== 'pay-demo-1' && p.studentId !== 'stu-demo-1'
    );
    const customCategories = (parsed.categories ?? []).filter((c) => !c.id.startsWith('cat-'));

    const totalRecords =
      customCourses.length +
      customStudents.length +
      customEnrollments.length +
      customPayments.length +
      customCategories.length;

    if (totalRecords === 0) return null;
    return {
      coursesCount: customCourses.length,
      studentsCount: customStudents.length,
      enrollmentsCount: customEnrollments.length,
      paymentsCount: customPayments.length,
      categoriesCount: customCategories.length,
      totalRecords,
    };
  } catch {
    return null;
  }
}

function loadLegacyLocalDb(): CpaDatabaseState {
  try {
    const raw = localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CpaDatabaseState;
      if (parsed && parsed.version === 8 && Array.isArray(parsed.courses)) {
        const defaults = createInitialCpaState();
        return {
          ...defaults,
          ...parsed,
          priceHistory: parsed.priceHistory ?? [],
          users: (parsed.users ?? []).filter((u) => !LEGACY_DEMO_EMAILS.has(u.email.toLowerCase()) && !u.isDemo),
          students: (parsed.students ?? []).filter((s) => !LEGACY_DEMO_EMAILS.has(s.email.toLowerCase()) && s.id !== 'stu-demo-1'),
          siteSettings: normalizeSiteSettings(parsed.siteSettings, defaults.siteSettings),
        };
      }
    }
  } catch {
    // ignore
  }
  return { ...createInitialCpaState(), priceHistory: [] };
}

function loadLocalSession(): SessionState {
  if (typeof localStorage === 'undefined') return { userId: null, mfaVerified: false };
  try {
    const raw = localStorage.getItem(LEGACY_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SessionState;
      if (parsed.userId === 'user-stu-1' || parsed.userId === 'user-inst-1') {
        return { userId: null, mfaVerified: false };
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  return { userId: null, mfaVerified: false };
}

export const CpaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<CpaDatabaseState>(() =>
    isSupabaseConfigured ? createEmptyCpaState() : loadLegacyLocalDb()
  );
  const [session, setSession] = useState<SessionState>(() =>
    isSupabaseConfigured ? { userId: null, mfaVerified: false } : loadLocalSession()
  );
  const [supabaseUser, setSupabaseUser] = useState<UserAccount | null>(null);
  const [supabaseStudent, setSupabaseStudent] = useState<Student | null>(null);
  const [supabaseInstructor, setSupabaseInstructor] = useState<Instructor | null>(null);
  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState(false);

  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(isSupabaseConfigured);
  const [syncStatus, setSyncStatus] = useState<SyncHealthStatus>(
    isSupabaseConfigured ? (isBrowserOnline() ? 'syncing' : 'offline') : 'idle'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [offlineQueue, setOfflineQueue] = useState<PendingOfflineAction[]>(() => loadOfflineQueue());
  const [legacyLocalSummary, setLegacyLocalSummary] = useState<LegacyLocalSummary | null>(() =>
    isSupabaseConfigured ? detectLegacyLocalSummary() : null
  );

  const activeUserRef = useRef<UserAccount | null>(null);
  const refreshTimerRef = useRef<number | null>(null);
  const isFlushingQueueRef = useRef(false);

  // Mode local (uniquement quand Supabase n'est PAS configuré)
  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(LEGACY_LOCAL_STORAGE_KEY, JSON.stringify(db));
    } catch {
      // storage quota guard
    }
  }, [db]);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(LEGACY_SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }, [session]);

  useEffect(() => {
    saveOfflineQueue(offlineQueue);
  }, [offlineQueue]);

  const currentUser = useMemo(() => {
    if (isSupabaseConfigured) {
      return supabaseUser && supabaseUser.isActive ? supabaseUser : null;
    }
    return db.users.find((u) => u.id === session.userId && u.isActive) ?? null;
  }, [supabaseUser, db.users, session.userId]);

  useEffect(() => {
    activeUserRef.current = currentUser;
  }, [currentUser]);

  const currentStudent = useMemo(() => {
    if (!currentUser || currentUser.role !== 'student') return null;
    if (isSupabaseConfigured && supabaseStudent) return supabaseStudent;
    return db.students.find((s) => s.userId === currentUser.id || s.email === currentUser.email) ?? null;
  }, [currentUser, supabaseStudent, db.students]);

  const currentInstructor = useMemo(() => {
    if (!currentUser || currentUser.role !== 'instructor') return null;
    if (isSupabaseConfigured && supabaseInstructor) return supabaseInstructor;
    return db.instructors.find((i) => i.userId === currentUser.id || i.email === currentUser.email) ?? null;
  }, [currentUser, supabaseInstructor, db.instructors]);

  const hasSuperAdminAccount = useMemo(() => {
    if (isSupabaseConfigured) return true;
    return db.users.some((u) => u.role === 'super_admin' && u.isActive);
  }, [db.users]);

  const hasPerm = useCallback(
    (permissionCode: string) => {
      if (!currentUser) return false;
      return roleHasPermission(currentUser.role, permissionCode, db.roles);
    },
    [currentUser, db.roles]
  );

  const makeAudit = useCallback(
    (
      action: string,
      entityType: string,
      entityId?: string,
      details: Record<string, unknown> = {},
      actorOverride?: { email: string; role: string; id?: string }
    ): AuditLog => ({
      id: makeId('aud'),
      actorUserId: actorOverride?.id ?? currentUser?.id,
      actorEmail: actorOverride?.email ?? currentUser?.email ?? 'visiteur@cpa-aliane.edu',
      actorRole: actorOverride?.role ?? currentUser?.role ?? 'anonymous',
      action,
      entityType,
      entityId,
      details,
      createdAt: new Date().toISOString(),
    }),
    [currentUser]
  );

  const recordAuditRemote = useCallback(
    async (
      client: SupabaseClient,
      action: string,
      entityType: string,
      entityId?: string,
      details: Record<string, unknown> = {}
    ) => {
      const actor = activeUserRef.current;
      if (!actor) return;
      await client.from('audit_logs').insert({
        actor_profile_id: isUuid(actor.id) ? actor.id : null,
        actor_email: actor.email,
        actor_role: actor.role,
        action,
        entity_type: entityType,
        entity_id: entityId ?? null,
        details,
      });
    },
    []
  );

  const recordSecurityRemote = useCallback(
    async (
      client: SupabaseClient,
      userEmail: string,
      eventType:
        | 'login_success'
        | 'login_failed'
        | 'logout'
        | 'account_created'
        | 'role_changed'
        | 'unauthorized_access_attempt'
        | 'mfa_verified'
        | 'account_suspended',
      targetRoute: string,
      details?: string,
      profileId?: string
    ) => {
      await client.from('auth_security_events').insert({
        user_email: userEmail,
        profile_id: isUuid(profileId) ? profileId : null,
        event_type: eventType,
        target_route: targetRoute,
        metadata: details ? { details } : {},
      });
    },
    []
  );

  const fetchVerifiedSupabaseProfile = useCallback(async (userId: string): Promise<UserAccount | null> => {
    const client = getSupabaseClient();
    if (!client) return null;

    const { data: profile, error } = await client
      .from('profiles')
      .select('id, email, first_name, last_name, phone, address, city, country, avatar_url, role_slug, is_active, mfa_enabled, created_at')
      .eq('id', userId)
      .single();

    if (error || !profile || !profile.is_active) {
      return null;
    }

    const mappedUser = mapProfileRowToUser(profile as Record<string, unknown>);
    mappedUser.lastLoginAt = new Date().toISOString();

    if (mappedUser.role === 'student') {
      const { data: st } = await client
        .from('students')
        .select('*')
        .eq('profile_id', userId)
        .maybeSingle();
      setSupabaseStudent(st ? mapStudentRow(st as Record<string, unknown>) : null);
      setSupabaseInstructor(null);
    } else if (mappedUser.role === 'instructor') {
      const { data: inst } = await client
        .from('instructors')
        .select('*')
        .eq('profile_id', userId)
        .maybeSingle();
      setSupabaseInstructor(inst ? mapInstructorRow(inst as Record<string, unknown>) : null);
      setSupabaseStudent(null);
    } else {
      setSupabaseStudent(null);
      setSupabaseInstructor(null);
    }

    return mappedUser;
  }, []);

  const refreshAllData = useCallback(async (_reason = 'manual') => {
    const client = getSupabaseClient();
    if (!client) return;

    if (!isBrowserOnline()) {
      setSyncStatus('offline');
      setIsInitialLoading(false);
      return;
    }

    setSyncStatus('syncing');
    const actor = activeUserRef.current;
    const isAdminOrSuper = actor?.role === 'super_admin' || actor?.role === 'admin';
    const isAuthenticated = Boolean(actor);

    try {
      const [
        siteSettingsRes,
        categoriesRes,
        instructorsRes,
        coursesRes,
        courseModalitiesRes,
        courseSessionsRes,
        modulesRes,
        lessonsRes,
        lessonResourcesRes,
        paymentMethodsRes,
        discountsRes,
        testimonialsRes,
        newsRes,
        faqsRes,
        partnersRes,
        examsRes,
        questionsRes,
        certificatesRes,
        announcementsRes,
      ] = await Promise.all([
        client.from('site_settings').select('*').eq('id', 1).maybeSingle(),
        client.from('categories').select('*').order('display_order', { ascending: true }),
        client.from('instructors').select('*').order('full_name', { ascending: true }),
        client.from('courses').select('*').order('created_at', { ascending: false }),
        client.from('course_modalities').select('*'),
        client.from('course_sessions').select('*').order('start_date', { ascending: true }),
        client.from('course_modules').select('*').order('sort_order', { ascending: true }),
        client.from('lessons').select('*').order('sort_order', { ascending: true }),
        client.from('lesson_resources').select('*'),
        client.from('payment_methods').select('*').order('code', { ascending: true }),
        client.from('discounts').select('*').order('created_at', { ascending: false }),
        client.from('testimonials').select('*').order('created_at', { ascending: false }),
        client.from('news').select('*').order('published_at', { ascending: false }),
        client.from('faqs').select('*').order('display_order', { ascending: true }),
        client.from('partners').select('*').order('name', { ascending: true }),
        client.from('exams').select('*').order('created_at', { ascending: false }),
        client.from('questions').select('*').order('sort_order', { ascending: true }),
        client.from('certificates').select('*').order('issued_at', { ascending: false }),
        client.from('announcements').select('*').order('created_at', { ascending: false }),
      ]);

      const coreResults = [
        { name: 'courses', res: coursesRes },
        { name: 'categories', res: categoriesRes },
        { name: 'site_settings', res: siteSettingsRes },
        { name: 'instructors', res: instructorsRes },
        { name: 'faqs', res: faqsRes },
      ];
      const firstCoreError = coreResults.find((item) => item.res.error);

      const scopedResults = isAuthenticated
        ? await Promise.all([
            client.from('students').select('*').order('created_at', { ascending: false }),
            client.from('enrollments').select('*').order('enrolled_at', { ascending: false }),
            client.from('payments').select('*').order('paid_at', { ascending: false }),
            client.from('scholarships').select('*').order('created_at', { ascending: false }),
            client.from('lesson_progress').select('*').order('updated_at', { ascending: false }),
            client.from('exam_attempts').select('*').order('started_at', { ascending: false }),
            client.from('answers').select('*'),
            client.from('exam_results').select('*'),
            client.from('notifications').select('*').order('created_at', { ascending: false }),
            client.from('support_messages').select('*').order('created_at', { ascending: false }),
            client.from('instructor_sessions').select('*'),
            client.from('learning_entitlements').select('*'),
            client.from('student_attendance').select('*').order('attendance_date', { ascending: false }),
            client.from('media_assets').select('*').order('created_at', { ascending: false }),
            client.from('installments').select('*').order('installment_number', { ascending: true }),
          ])
        : null;

      const adminResults = isAdminOrSuper
        ? await Promise.all([
            client.from('profiles').select('*').order('created_at', { ascending: false }),
            client.from('roles').select('*'),
            client.from('permissions').select('*'),
            client.from('role_permissions').select('*'),
            client.from('course_price_history').select('*').order('changed_at', { ascending: false }),
            client.from('notification_templates').select('*').order('code', { ascending: true }),
            client.from('newsletter_subscribers').select('*').order('subscribed_at', { ascending: false }),
            client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
            client.from('auth_security_events').select('*').order('created_at', { ascending: false }).limit(200),
            client.from('instructor_assignment_logs').select('*').order('created_at', { ascending: false }).limit(200),
          ])
        : null;

      const ignoreAdditiveMissing = (err: { code?: string } | null | undefined) =>
        err && err.code === 'PGRST205' ? null : err;
      const scopedError = scopedResults
        ?.slice(0, 10)
        .map((r) => r.error)
        .find(Boolean);
      const adminError = adminResults
        ?.slice(0, 9)
        .map((r) => r.error)
        .find(Boolean);
      const detectedError = firstCoreError?.res.error || scopedError || adminError || ignoreAdditiveMissing(courseModalitiesRes.error);

      const resourcesByLesson = new Map<string, Lesson['resources']>();
      for (const row of lessonResourcesRes.data ?? []) {
        const r = row as Record<string, unknown>;
        const lid = String(r.lesson_id);
        const list = resourcesByLesson.get(lid) ?? [];
        list.push({
          id: String(r.id),
          title: String(r.title ?? ''),
          fileType: String(r.file_type ?? 'link') as Lesson['resources'][number]['fileType'],
          fileUrl: String(r.file_url ?? ''),
          storagePath: typeof r.storage_path === 'string' ? r.storage_path : undefined,
          mimeType: typeof r.mime_type === 'string' ? r.mime_type : undefined,
          fileSizeKb: typeof r.file_size_kb === 'number' ? r.file_size_kb : undefined,
          isDownloadable: Boolean(r.is_downloadable ?? true),
        });
        resourcesByLesson.set(lid, list);
      }

      const questionsByExam = new Map<string, Exam['questions']>();
      for (const row of questionsRes.data ?? []) {
        const r = row as Record<string, unknown>;
        const eid = String(r.exam_id);
        const list = questionsByExam.get(eid) ?? [];
        list.push({
          id: String(r.id),
          examId: eid,
          questionType: String(r.question_type ?? 'single_choice') as Exam['questions'][number]['questionType'],
          prompt: String(r.prompt ?? ''),
          options: Array.isArray(r.options) ? r.options.map(String) : [],
          correctAnswers: Array.isArray(r.correct_answers) ? r.correct_answers.map(String) : [],
          explanation: typeof r.explanation === 'string' ? r.explanation : undefined,
          points: Number(r.points ?? 1),
          sortOrder: Number(r.sort_order ?? 1),
        });
        questionsByExam.set(eid, list);
      }

      const [
        studentsRes,
        enrollmentsRes,
        paymentsRes,
        scholarshipsRes,
        progressRes,
        attemptsRes,
        answersRes,
        examResultsRes,
        notificationsRes,
        supportRes,
        instructorSessionsRes,
        entitlementsRes,
        attendanceRes,
        mediaAssetsRes,
        installmentsRes,
      ] = scopedResults ?? [];

      const [
        profilesRes,
        rolesRes,
        permsRes,
        rolePermsRes,
        priceHistoryRes,
        notifTemplatesRes,
        newsletterRes,
        auditLogsRes,
        securityEventsRes,
        assignmentLogsRes,
      ] = adminResults ?? [];

      let mappedRoles: RoleConfig[] | undefined;
      if (rolesRes?.data && permsRes?.data && rolePermsRes?.data) {
        const permCodeById = new Map<string, string>();
        for (const p of permsRes.data as Record<string, unknown>[]) {
          permCodeById.set(String(p.id), String(p.code));
        }
        mappedRoles = (rolesRes.data as Record<string, unknown>[]).map((r) => {
          const roleId = String(r.id);
          const slug = String(r.slug) as UserRole;
          const codes = (rolePermsRes.data as Record<string, unknown>[])
            .filter((rp) => String(rp.role_id) === roleId)
            .map((rp) => permCodeById.get(String(rp.permission_id)))
            .filter((c): c is string => Boolean(c));
          return {
            slug,
            name: String(r.name),
            description: String(r.description ?? ''),
            permissions: slug === 'super_admin' ? ALL_PERMISSIONS.map((p) => p.code) : codes,
          };
        });
      }

      const answersByAttempt = new Map<string, Record<string, unknown>[]>();
      for (const a of (answersRes?.data ?? []) as Record<string, unknown>[]) {
        const aid = String(a.attempt_id);
        const list = answersByAttempt.get(aid) ?? [];
        list.push(a);
        answersByAttempt.set(aid, list);
      }
      const resultByAttempt = new Map<string, Record<string, unknown>>();
      for (const res of (examResultsRes?.data ?? []) as Record<string, unknown>[]) {
        resultByAttempt.set(String(res.attempt_id), res);
      }

      setDb((prev) => ({
        ...prev,
        version: 9,
        users: profilesRes?.data
          ? (profilesRes.data as Record<string, unknown>[]).map(mapProfileRowToUser)
          : isAuthenticated
            ? prev.users
            : [],
        roles: mappedRoles && mappedRoles.length > 0 ? mappedRoles : DEFAULT_ROLES_CONFIG,
        categories: !categoriesRes.error && categoriesRes.data
          ? (categoriesRes.data as Record<string, unknown>[]).map(mapCategoryRow)
          : prev.categories,
        instructors: !instructorsRes.error && instructorsRes.data
          ? (instructorsRes.data as Record<string, unknown>[]).map(mapInstructorRow)
          : prev.instructors,
        courses: !coursesRes.error && coursesRes.data
          ? (coursesRes.data as Record<string, unknown>[]).map(mapCourseRow)
          : prev.courses,
        courseModalities: !courseModalitiesRes.error && courseModalitiesRes.data
          ? (courseModalitiesRes.data as Record<string, unknown>[]).map(mapCourseModalityRow)
          : prev.courseModalities,
        courseSessions: !courseSessionsRes.error && courseSessionsRes.data
          ? (courseSessionsRes.data as Record<string, unknown>[]).map(mapCourseSessionRow)
          : prev.courseSessions,
        instructorSessions: isAuthenticated && !instructorSessionsRes?.error && instructorSessionsRes?.data
          ? (instructorSessionsRes.data as Record<string, unknown>[]).map(mapInstructorSessionRow)
          : isAuthenticated
            ? prev.instructorSessions
            : [],
        instructorAssignmentLogs: isAdminOrSuper && !assignmentLogsRes?.error && assignmentLogsRes?.data
          ? (assignmentLogsRes.data as Record<string, unknown>[]).map(mapInstructorAssignmentLogRow)
          : isAdminOrSuper
            ? prev.instructorAssignmentLogs
            : [],
        priceHistory: priceHistoryRes?.data
          ? (priceHistoryRes.data as Record<string, unknown>[]).map(mapPriceHistoryRow)
          : isAdminOrSuper
            ? prev.priceHistory
            : [],
        modules: !modulesRes.error && modulesRes.data
          ? (modulesRes.data as Record<string, unknown>[]).map(mapModuleRow)
          : prev.modules,
        lessons: !lessonsRes.error && lessonsRes.data
          ? (lessonsRes.data as Record<string, unknown>[]).map((row) =>
              mapLessonRow(row as Record<string, unknown>, resourcesByLesson.get(String((row as Record<string, unknown>).id)) ?? [])
            )
          : prev.lessons,
        paymentMethods:
          !paymentMethodsRes.error && paymentMethodsRes.data && paymentMethodsRes.data.length > 0
            ? (paymentMethodsRes.data as Record<string, unknown>[]).map(mapPaymentMethodRow)
            : prev.paymentMethods,
        discounts: !discountsRes.error && discountsRes.data
          ? (discountsRes.data as Record<string, unknown>[]).map(mapDiscountRow)
          : prev.discounts,
        testimonials: !testimonialsRes.error && testimonialsRes.data
          ? (testimonialsRes.data as Record<string, unknown>[]).map(mapTestimonialRow)
          : prev.testimonials,
        news: !newsRes.error && newsRes.data
          ? (newsRes.data as Record<string, unknown>[]).map(mapNewsRow)
          : prev.news,
        faqs: !faqsRes.error && faqsRes.data
          ? (faqsRes.data as Record<string, unknown>[]).map(mapFaqRow)
          : prev.faqs,
        partners: !partnersRes.error && partnersRes.data
          ? (partnersRes.data as Record<string, unknown>[]).map(mapPartnerRow)
          : prev.partners,
        exams: !examsRes.error && examsRes.data
          ? (examsRes.data as Record<string, unknown>[]).map((row) =>
              mapExamRow(row as Record<string, unknown>, questionsByExam.get(String((row as Record<string, unknown>).id)) ?? [])
            )
          : prev.exams,
        certificates: !certificatesRes.error && certificatesRes.data
          ? (certificatesRes.data as Record<string, unknown>[]).map(mapCertificateRow)
          : prev.certificates,
        announcements: !announcementsRes.error && announcementsRes.data
          ? (announcementsRes.data as Record<string, unknown>[]).map(mapAnnouncementRow)
          : prev.announcements,
        students: isAuthenticated
          ? studentsRes?.data
            ? (studentsRes.data as Record<string, unknown>[]).map(mapStudentRow)
            : prev.students
          : [],
        enrollments: isAuthenticated
          ? enrollmentsRes?.data
            ? (enrollmentsRes.data as Record<string, unknown>[]).map(mapEnrollmentRow)
            : prev.enrollments
          : [],
        installments: isAuthenticated && !installmentsRes?.error && installmentsRes?.data
          ? (installmentsRes.data as Record<string, unknown>[]).map(mapInstallmentRow)
          : isAuthenticated
            ? prev.installments
            : [],
        learningEntitlements: isAuthenticated && !entitlementsRes?.error && entitlementsRes?.data
          ? (entitlementsRes.data as Record<string, unknown>[]).map(mapLearningEntitlementRow)
          : isAuthenticated
            ? prev.learningEntitlements
            : [],
        studentAttendance: isAuthenticated && !attendanceRes?.error && attendanceRes?.data
          ? (attendanceRes.data as Record<string, unknown>[]).map(mapStudentAttendanceRow)
          : isAuthenticated
            ? prev.studentAttendance
            : [],
        mediaAssets: isAuthenticated && !mediaAssetsRes?.error && mediaAssetsRes?.data
          ? (mediaAssetsRes.data as Record<string, unknown>[]).map(mapMediaAssetRow)
          : isAuthenticated
            ? prev.mediaAssets
            : [],
        payments: isAuthenticated
          ? paymentsRes?.data
            ? (paymentsRes.data as Record<string, unknown>[]).map(mapPaymentRow)
            : prev.payments
          : [],
        scholarships: isAuthenticated
          ? scholarshipsRes?.data
            ? (scholarshipsRes.data as Record<string, unknown>[]).map(mapScholarshipRow)
            : prev.scholarships
          : [],
        lessonProgress: isAuthenticated
          ? progressRes?.data
            ? (progressRes.data as Record<string, unknown>[]).map(mapLessonProgressRow)
            : prev.lessonProgress
          : [],
        examAttempts: isAuthenticated
          ? attemptsRes?.data
            ? (attemptsRes.data as Record<string, unknown>[]).map((att) =>
                mapExamAttemptRow(
                  att,
                  answersByAttempt.get(String(att.id)) ?? [],
                  resultByAttempt.get(String(att.id))
                )
              )
            : prev.examAttempts
          : [],
        notifications: isAuthenticated
          ? notificationsRes?.data
            ? (notificationsRes.data as Record<string, unknown>[]).map(mapNotificationRow)
            : prev.notifications
          : [],
        supportMessages: isAuthenticated
          ? supportRes?.data
            ? (supportRes.data as Record<string, unknown>[]).map(mapSupportMessageRow)
            : prev.supportMessages
          : [],
        notificationTemplates: isAdminOrSuper
          ? notifTemplatesRes?.data
            ? (notifTemplatesRes.data as Record<string, unknown>[]).map(mapNotificationTemplateRow)
            : prev.notificationTemplates
          : [],
        newsletterSubscribers: isAdminOrSuper
          ? newsletterRes?.data
            ? (newsletterRes.data as Record<string, unknown>[]).map(mapNewsletterRow)
            : prev.newsletterSubscribers
          : [],
        auditLogs: isAdminOrSuper
          ? auditLogsRes?.data
            ? (auditLogsRes.data as Record<string, unknown>[]).map(mapAuditLogRow)
            : prev.auditLogs
          : [],
        securityEvents: isAdminOrSuper
          ? securityEventsRes?.data
            ? (securityEventsRes.data as Record<string, unknown>[]).map(mapSecurityEventRow)
            : prev.securityEvents
          : [],
        siteSettings:
          !siteSettingsRes.error && siteSettingsRes.data
            ? mapSiteSettingsRow(siteSettingsRes.data as Record<string, unknown>, prev.siteSettings)
            : prev.siteSettings,
      }));

      if (detectedError) {
        const parsedErr = parseSupabaseError(detectedError);
        setLastSyncError(parsedErr.userMessage);
        setSyncStatus('error');
      } else {
        setLastSyncError(null);
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
      }
    } catch (err) {
      const parsedErr = parseSupabaseError(err);
      setLastSyncError(parsedErr.userMessage);
      setSyncStatus(isBrowserOnline() ? 'error' : 'offline');
    } finally {
      setIsInitialLoading(false);
    }
  }, []);

  const scheduleDebouncedRefresh = useCallback(
    (reason: string) => {
      if (typeof window === 'undefined') return;
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        void refreshAllData(reason);
      }, 250);
    },
    [refreshAllData]
  );

  // Vide la file d'attente hors ligne (uniquement actions pédagogiques autorisées) avec résolution par horodatage
  const flushOfflineQueue = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !isBrowserOnline() || isFlushingQueueRef.current || offlineQueue.length === 0) {
      return;
    }
    const actor = activeUserRef.current;
    if (!actor) return;

    isFlushingQueueRef.current = true;
    const remaining: PendingOfflineAction[] = [];

    try {
      for (const item of offlineQueue) {
        if (!isActionAllowedOffline(item.actionType)) {
          continue;
        }
        const { data: remoteRow, error: fetchErr } = await client
          .from('lesson_progress')
          .select('id, updated_at, is_completed, personal_notes')
          .eq('student_id', item.studentId)
          .eq('lesson_id', item.lessonId)
          .maybeSingle();

        if (fetchErr) {
          remaining.push(item);
          continue;
        }

        const conflictDecision = resolveSyncConflict({
          localUpdatedAt: item.clientUpdatedAt,
          remoteUpdatedAt: (remoteRow as { updated_at?: string } | null)?.updated_at,
        });

        if (conflictDecision === 'keep_remote') {
          continue;
        }

        const payload: Record<string, unknown> = {
          student_id: item.studentId,
          lesson_id: item.lessonId,
          course_id: item.courseId,
          updated_at: item.clientUpdatedAt,
        };
        if (item.actionType === 'lesson_progress_toggle') {
          payload.is_completed = Boolean(item.completed);
          payload.completed_at = item.completed ? item.clientUpdatedAt : null;
        } else if (item.actionType === 'lesson_notes_update') {
          payload.personal_notes = item.notes ?? '';
        }

        const { error: upsertErr } = await client
          .from('lesson_progress')
          .upsert(payload, { onConflict: 'student_id,lesson_id' });

        if (upsertErr) {
          remaining.push(item);
        }
      }

      setOfflineQueue(remaining);
      if (remaining.length < offlineQueue.length) {
        await refreshAllData('offline-queue-flushed');
      }
    } finally {
      isFlushingQueueRef.current = false;
    }
  }, [offlineQueue, refreshAllData]);

  // Initialisation Auth Supabase + Chargement initial + listeners Focus/Online/Visibility
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setIsInitialLoading(false);
      return;
    }

    let active = true;

    const bootstrapAuthAndData = async () => {
      try {
        const { data } = await client.auth.getSession();
        if (!active) return;

        if (data.session?.user) {
          const verified = await fetchVerifiedSupabaseProfile(data.session.user.id);
          if (!active) return;
          if (!verified) {
            await client.auth.signOut();
            setSupabaseUser(null);
            setSession({ userId: null, mfaVerified: false });
          } else {
            activeUserRef.current = verified;
            setSupabaseUser(verified);
            setSession({ userId: verified.id, mfaVerified: verified.role === 'super_admin' });
          }
        } else {
          activeUserRef.current = null;
          setSupabaseUser(null);
        }
      } finally {
        if (active) {
          await refreshAllData('initial-boot');
        }
      }
    };

    void bootstrapAuthAndData();

    const { data: authListener } = client.auth.onAuthStateChange(async (event, sbSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecoveryMode(true);
      }
      if (event === 'SIGNED_OUT' || !sbSession?.user) {
        activeUserRef.current = null;
        setSupabaseUser(null);
        setSupabaseStudent(null);
        setSupabaseInstructor(null);
        setSession({ userId: null, mfaVerified: false });
        void refreshAllData('signed-out');
        return;
      }
      const verified = await fetchVerifiedSupabaseProfile(sbSession.user.id);
      if (!active) return;
      if (!verified) {
        await client.auth.signOut();
        activeUserRef.current = null;
        setSupabaseUser(null);
        setSession({ userId: null, mfaVerified: false });
        void refreshAllData('profile-rejected');
        return;
      }
      activeUserRef.current = verified;
      setSupabaseUser(verified);
      setSession({ userId: verified.id, mfaVerified: verified.role === 'super_admin' });
      void refreshAllData('auth-changed');
    });

    const onOnline = () => {
      void flushOfflineQueue();
      scheduleDebouncedRefresh('browser-online');
    };
    const onOffline = () => {
      setSyncStatus('offline');
    };
    const onFocus = () => {
      if (isBrowserOnline()) scheduleDebouncedRefresh('window-focus');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && isBrowserOnline()) {
        scheduleDebouncedRefresh('tab-visible');
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      authListener.subscription.unsubscribe();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchVerifiedSupabaseProfile, flushOfflineQueue, refreshAllData, scheduleDebouncedRefresh]);

  // Canal Supabase Realtime unique et proprement nettoyé
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    const channel = client
      .channel(`cpa-central-sync-v8-${currentUser?.id ?? 'anon'}`)
      .on('postgres_changes', { event: '*', schema: 'public' }, () => {
        scheduleDebouncedRefresh('realtime-postgres-change');
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      setRealtimeConnected(false);
      void client.removeChannel(channel);
    };
  }, [currentUser?.id, scheduleDebouncedRefresh]);

  // Flush file hors ligne dès que l'utilisateur revient en ligne avec un profil actif
  useEffect(() => {
    if (isSupabaseConfigured && currentUser && offlineQueue.length > 0 && isBrowserOnline()) {
      void flushOfflineQueue();
    }
  }, [currentUser, offlineQueue.length, flushOfflineQueue]);

  // ============================================================================
  // DIAGNOSTIC SUPABASE EN LECTURE SEULE & MIGRATION HÉRITAGE LOCAL
  // ============================================================================

  const runSupabaseDiagnostics = useCallback(async (): Promise<SupabaseDiagnosticReport> => {
    const client = getSupabaseClient();
    const tablesToCheck: { table: string; label: string }[] = [
      { table: 'site_settings', label: 'Paramètres CPA' },
      { table: 'categories', label: 'Catégories' },
      { table: 'instructors', label: 'Formateurs' },
      { table: 'courses', label: 'Formations' },
      { table: 'course_modules', label: 'Modules' },
      { table: 'lessons', label: 'Leçons' },
      { table: 'course_modalities', label: 'Modalités formations' },
      { table: 'course_sessions', label: 'Sessions / Cohortes' },
      { table: 'learning_entitlements', label: 'Droits d’accès LMS' },
      { table: 'student_attendance', label: 'Présences' },
      { table: 'media_assets', label: 'Bibliothèque médias' },
      { table: 'students', label: 'Étudiants' },
      { table: 'enrollments', label: 'Inscriptions' },
      { table: 'installments', label: 'Échéanciers' },
      { table: 'payments', label: 'Paiements' },
      { table: 'certificates', label: 'Certificats' },
      { table: 'announcements', label: 'Annonces ciblées' },
      { table: 'faqs', label: 'FAQ' },
      { table: 'news', label: 'Actualités' },
      { table: 'testimonials', label: 'Témoignages' },
      { table: 'course_price_history', label: 'Historique tarifs' },
      { table: 'newsletter_subscribers', label: 'Newsletter' },
      { table: 'notification_templates', label: 'Modèles notifications' },
      { table: 'audit_logs', label: 'Journal d’audit' },
    ];

    if (!client) {
      return {
        checkedAt: new Date().toISOString(),
        projectRef: 'local',
        supabaseUrlHost: 'non configuré',
        authenticatedRole: currentUser?.role ?? 'local',
        realtimeConnected: false,
        tables: [],
        summary: {
          okCount: 0,
          errorCount: 0,
          hasRlsRecursion: false,
          hasGrantError: false,
          hasMissingTables: false,
        },
      };
    }

    const results: TableDiagnosticResult[] = await Promise.all(
      tablesToCheck.map(async ({ table, label }) => {
        try {
          const res = await client.from(table).select('*', { count: 'exact', head: true });
          if (res.error) {
            const parsed = parseSupabaseError(res.error);
            return {
              table,
              label,
              ok: false,
              statusCode: res.status,
              errorCode: parsed.code,
              errorMessage: parsed.userMessage,
            };
          }
          return {
            table,
            label,
            ok: true,
            statusCode: res.status,
            rowCount: res.count ?? 0,
          };
        } catch (err) {
          const parsed = parseSupabaseError(err);
          return {
            table,
            label,
            ok: false,
            errorCode: parsed.code,
            errorMessage: parsed.userMessage,
          };
        }
      })
    );

    return {
      checkedAt: new Date().toISOString(),
      projectRef: supabaseProjectRef,
      supabaseUrlHost,
      authenticatedRole: currentUser?.role ?? 'anon',
      realtimeConnected,
      tables: results,
      summary: {
        okCount: results.filter((r) => r.ok).length,
        errorCount: results.filter((r) => !r.ok).length,
        hasRlsRecursion: results.some((r) => r.errorCode === '42P17'),
        hasGrantError: results.some((r) => r.errorCode === '42501'),
        hasMissingTables: results.some((r) => r.errorCode === 'PGRST205'),
      },
    };
  }, [currentUser?.role, realtimeConnected]);

  const migrateLegacyLocalDataToSupabase = useCallback(async (): Promise<
    MutationResult<{ migratedCount: number }>
  > => {
    const client = getSupabaseClient();
    if (!client || currentUser?.role !== 'super_admin') {
      return { ok: false, error: 'Seul le Super Administrateur connecté à Supabase peut exécuter cette migration.' };
    }
    if (!isBrowserOnline()) {
      return { ok: false, error: 'Action impossible hors ligne.' };
    }

    try {
      const raw = localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
      if (!raw) {
        setLegacyLocalSummary(null);
        return { ok: true, data: { migratedCount: 0 } };
      }
      const parsed = JSON.parse(raw) as Partial<CpaDatabaseState>;
      let migratedCount = 0;

      const customCategories = (parsed.categories ?? []).filter((c) => !c.id.startsWith('cat-'));
      for (const cat of customCategories) {
        const catId = isUuid(cat.id) ? cat.id : makeId('cat');
        const { error } = await client.from('categories').upsert(
          {
            id: catId,
            name: cat.name,
            slug: slugify(cat.slug || cat.name, 'categorie'),
            description: cat.description ?? '',
            icon_name: cat.iconName ?? 'Layers',
            display_order: cat.displayOrder ?? 1,
            is_active: cat.isActive ?? true,
          },
          { onConflict: 'slug' }
        );
        if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
        migratedCount += 1;
      }

      const customCourses = (parsed.courses ?? []).filter((c) => !c.isDemo && !SEED_COURSE_IDS.has(c.id));
      for (const crs of customCourses) {
        const crsId = isUuid(crs.id) ? crs.id : makeId('crs');
        const { error } = await client.from('courses').upsert(
          mapCourseToRow({
            ...crs,
            id: crsId,
            categoryId: isUuid(crs.categoryId) ? crs.categoryId : '',
            instructorId: isUuid(crs.instructorId) ? crs.instructorId : '',
          }),
          { onConflict: 'code' }
        );
        if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
        migratedCount += 1;
      }

      const customStudents = (parsed.students ?? []).filter(
        (s) => !s.isDemo && !LEGACY_DEMO_EMAILS.has(s.email?.toLowerCase?.() ?? '') && s.id !== 'stu-demo-1'
      );
      for (const st of customStudents) {
        const stId = isUuid(st.id) ? st.id : makeId('stu');
        const { error } = await client.from('students').upsert(
          {
            id: stId,
            student_code: st.studentCode,
            first_name: st.firstName,
            last_name: st.lastName,
            birth_date: st.birthDate || null,
            gender: st.gender || null,
            phone: st.phone,
            email: st.email.toLowerCase(),
            address: st.address,
            city: st.city,
            country: st.country,
            education_level: st.educationLevel,
            status: st.status,
            is_demo: false,
          },
          { onConflict: 'email' }
        );
        if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
        migratedCount += 1;
      }

      await recordAuditRemote(client, 'LEGACY_LOCAL_DATA_MIGRATED', 'platform', undefined, {
        migratedCount,
      });
      localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
      setLegacyLocalSummary(null);
      await refreshAllData('legacy-migrated');
      return { ok: true, data: { migratedCount } };
    } catch (err) {
      return { ok: false, error: parseSupabaseError(err).userMessage };
    }
  }, [currentUser?.role, recordAuditRemote, refreshAllData]);

  const dismissLegacyLocalData = useCallback(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    }
    setLegacyLocalSummary(null);
  }, []);

  // ============================================================================
  // AUTHENTIFICATION
  // ============================================================================

  const loginPublic: CpaContextValue['loginPublic'] = async (email, password) => {
    const normalized = email.trim().toLowerCase();
    const client = getSupabaseClient();

    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Connexion impossible hors ligne.' };
      }
      const { data, error } = await client.auth.signInWithPassword({
        email: normalized,
        password,
      });

      if (error || !data.user) {
        void recordSecurityRemote(client, normalized, 'login_failed', '/connexion', 'Identifiants invalides');
        return { ok: false, error: 'Adresse e-mail ou mot de passe incorrect.' };
      }

      const verifiedProfile = await fetchVerifiedSupabaseProfile(data.user.id);
      if (!verifiedProfile) {
        await client.auth.signOut();
        return { ok: false, error: 'Ce compte est suspendu ou ne dispose pas de profil actif.' };
      }

      activeUserRef.current = verifiedProfile;
      setSupabaseUser(verifiedProfile);
      setSession({
        userId: verifiedProfile.id,
        mfaVerified: verifiedProfile.role === 'super_admin',
      });

      const route =
        verifiedProfile.role === 'super_admin'
          ? '/super-admin'
          : verifiedProfile.role === 'instructor'
            ? '/formateur'
            : '/etudiant';
      void recordSecurityRemote(client, verifiedProfile.email, 'login_success', route, undefined, verifiedProfile.id);
      await refreshAllData('login-public');

      return { ok: true, role: verifiedProfile.role };
    }

    // Mode local sans Supabase
    const user = db.users.find((u) => u.email.toLowerCase() === normalized);
    const hash = await hashPasswordSecure(password);

    if (!user || user.passwordHash !== hash) {
      setDb((prev) => ({
        ...prev,
        securityEvents: [
          {
            id: makeId('sec'),
            userEmail: normalized,
            eventType: 'login_failed',
            targetRoute: '/connexion',
            details: 'Identifiants invalides',
            createdAt: new Date().toISOString(),
          },
          ...prev.securityEvents,
        ],
      }));
      return { ok: false, error: 'Adresse e-mail ou mot de passe incorrect.' };
    }

    if (!user.isActive) {
      return { ok: false, error: 'Ce compte a été suspendu par l’administration.' };
    }

    if (user.role === 'admin') {
      return { ok: false, error: 'Les comptes d’administration standards n’ont pas accès à cet espace.' };
    }

    setSession({
      userId: user.id,
      mfaVerified: user.role === 'super_admin' && !user.mfaEnabled,
    });
    return { ok: true, role: user.role };
  };

  const loginSuperAdmin: CpaContextValue['loginSuperAdmin'] = async (email, password, mfaCode) => {
    const normalized = email.trim().toLowerCase();
    const client = getSupabaseClient();

    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Connexion Super Admin impossible hors ligne.' };
      }
      const { data, error } = await client.auth.signInWithPassword({
        email: normalized,
        password,
      });

      if (error || !data.user) {
        void recordSecurityRemote(
          client,
          normalized,
          'login_failed',
          '/super-admin',
          'Tentative de connexion Super Admin échouée'
        );
        return { ok: false, error: 'Identifiants Super Administrateur invalides.' };
      }

      const verifiedProfile = await fetchVerifiedSupabaseProfile(data.user.id);
      if (!verifiedProfile || !verifiedProfile.isActive) {
        await client.auth.signOut();
        return { ok: false, error: 'Compte désactivé ou introuvable.' };
      }

      if (verifiedProfile.role !== 'super_admin') {
        await client.auth.signOut();
        activeUserRef.current = null;
        setSupabaseUser(null);
        void recordSecurityRemote(
          client,
          verifiedProfile.email,
          'unauthorized_access_attempt',
          '/super-admin',
          `Compte de rôle ${verifiedProfile.role} refusé sur /super-admin`,
          verifiedProfile.id
        );
        return { ok: false, error: 'Accès refusé : seul le compte Super Administrateur est autorisé.' };
      }

      activeUserRef.current = verifiedProfile;
      setSupabaseUser(verifiedProfile);
      setSession({ userId: verifiedProfile.id, mfaVerified: true });
      void recordSecurityRemote(
        client,
        verifiedProfile.email,
        'login_success',
        '/super-admin',
        undefined,
        verifiedProfile.id
      );
      await refreshAllData('login-super-admin');

      return { ok: true };
    }

    // Mode local
    const user = db.users.find((u) => u.email.toLowerCase() === normalized);
    const hash = await hashPasswordSecure(password);

    if (!user || user.passwordHash !== hash || user.role !== 'super_admin' || !user.isActive) {
      return { ok: false, error: 'Identifiants Super Administrateur invalides.' };
    }

    if (db.siteSettings.requireMfaForAdmins && user.mfaEnabled && user.mfaCode) {
      if (!mfaCode || mfaCode.trim() !== user.mfaCode) {
        return { ok: false, error: 'Code de sécurité MFA invalide.' };
      }
    }

    setSession({ userId: user.id, mfaVerified: true });
    return { ok: true };
  };

  const bootstrapSuperAdmin: CpaContextValue['bootstrapSuperAdmin'] = async ({
    firstName,
    lastName,
    email,
    password,
    mfaPin,
  }) => {
    if (isSupabaseConfigured) {
      return {
        ok: false,
        error: 'Le compte Super Administrateur est géré dans Supabase Auth et ne peut pas être recréé ici.',
      };
    }
    if (hasSuperAdminAccount) return { ok: false, error: 'Un Super Administrateur existe déjà.' };
    if (password.length < 8) return { ok: false, error: 'Le mot de passe doit contenir au moins 8 caractères.' };
    if (!/^\d{6}$/.test(mfaPin)) return { ok: false, error: 'Le code MFA doit comporter exactement 6 chiffres.' };

    const normalized = email.trim().toLowerCase();
    const hash = await hashPasswordSecure(password);
    const newId = makeId('sa');
    const now = new Date().toISOString();

    setDb((prev) => ({
      ...prev,
      users: [
        {
          id: newId,
          email: normalized,
          passwordHash: hash,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          role: 'super_admin',
          isActive: true,
          mfaEnabled: true,
          mfaCode: mfaPin,
          createdAt: now,
          lastLoginAt: now,
        },
        ...prev.users,
      ],
    }));
    setSession({ userId: newId, mfaVerified: true });
    return { ok: true };
  };

  const requestPasswordReset: CpaContextValue['requestPasswordReset'] = async (email) => {
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return { ok: false, error: 'Veuillez saisir une adresse électronique valide.' };
    }
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Action impossible hors ligne.' };
      }
      const { error } = await client.auth.resetPasswordForEmail(normalized, {
        redirectTo: getRecoveryRedirectUrl(),
      });
      if (error) {
        return {
          ok: false,
          error: 'Impossible d’envoyer la demande de réinitialisation pour le moment.',
        };
      }
      return {
        ok: true,
        message: 'Si un compte correspond à cette adresse, un lien de réinitialisation vient d’être envoyé.',
      };
    }

    return {
      ok: true,
      message: `Demande enregistrée. Contactez le secrétariat du CPA au ${db.siteSettings.phone}.`,
    };
  };

  const completePasswordRecovery: CpaContextValue['completePasswordRecovery'] = async (newPassword) => {
    if (newPassword.length < 8) {
      return { ok: false, error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' };
    }
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, error: 'Réinitialisation en ligne indisponible en mode hors connexion.' };
    }
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) {
      return { ok: false, error: 'Le lien a expiré ou le mot de passe n’a pas pu être mis à jour.' };
    }
    setIsPasswordRecoveryMode(false);
    return { ok: true };
  };

  const logout = () => {
    const client = getSupabaseClient();
    if (client) {
      if (currentUser) {
        void recordSecurityRemote(
          client,
          currentUser.email,
          'logout',
          typeof window !== 'undefined' ? window.location.pathname : '/',
          undefined,
          currentUser.id
        );
      }
      void client.auth.signOut();
    }
    activeUserRef.current = null;
    setSupabaseUser(null);
    setSupabaseStudent(null);
    setSupabaseInstructor(null);
    setIsPasswordRecoveryMode(false);
    setSession({ userId: null, mfaVerified: false });
  };

  const logUnauthorizedAccess = (route: string) => {
    const client = getSupabaseClient();
    if (client) {
      void recordSecurityRemote(
        client,
        currentUser?.email ?? 'anonyme',
        'unauthorized_access_attempt',
        route,
        `Rôle actuel : ${currentUser?.role ?? 'non connecté'}`,
        currentUser?.id
      );
      return;
    }
    setDb((prev) => ({
      ...prev,
      securityEvents: [
        {
          id: makeId('sec'),
          userEmail: currentUser?.email ?? 'anonyme',
          eventType: 'unauthorized_access_attempt',
          targetRoute: route,
          details: `Rôle actuel : ${currentUser?.role ?? 'non connecté'}`,
          createdAt: new Date().toISOString(),
        },
        ...prev.securityEvents,
      ],
    }));
  };

  // ============================================================================
  // INSCRIPTIONS, PAIEMENTS & PROFIL ÉTUDIANT
  // ============================================================================

  const registerStudentAndEnroll: CpaContextValue['registerStudentAndEnroll'] = async (input) => {
    const email = input.email.trim().toLowerCase();
    const course = db.courses.find((c) => c.id === input.courseId);
    const enrollCheck = canEnrollInCourse(course);
    if (!course || !enrollCheck.allowed) {
      return { ok: false, error: enrollCheck.reason || 'Formation introuvable.' };
    }
    if (input.chosenModality && !isModalitySelectableForCourse(course, db.courseModalities, input.chosenModality)) {
      return { ok: false, error: 'La modalité sélectionnée n’est pas activée pour cette formation.' };
    }

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Inscription impossible hors ligne : vérifiez votre connexion Internet.' };
      }

      const { data: signUpData, error: signUpError } = await client.auth.signUp({
        email,
        password: input.password,
        options: {
          data: {
            first_name: input.firstName.trim(),
            last_name: input.lastName.trim(),
            role_slug: 'student',
          },
        },
      });

      if (signUpError || !signUpData.user) {
        return {
          ok: false,
          error:
            signUpError?.message?.toLowerCase().includes('already') ||
            signUpError?.message?.toLowerCase().includes('registered')
              ? 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous.'
              : parseSupabaseError(signUpError, 'Impossible de créer le compte étudiant.').userMessage,
        };
      }

      const { data: rpcData, error: rpcError } = await client.rpc('register_student_dossier', {
        p_user_id: signUpData.user.id,
        p_email: email,
        p_first_name: input.firstName.trim(),
        p_last_name: input.lastName.trim(),
        p_birth_date: input.birthDate || null,
        p_gender: input.gender || null,
        p_phone: input.phone.trim(),
        p_address: input.address.trim(),
        p_city: input.city.trim(),
        p_country: input.country.trim(),
        p_education_level: input.educationLevel,
        p_supporting_doc_name: input.supportingDocName?.trim() || null,
        p_course_id: course.id,
        p_payment_plan: input.paymentPlan,
        p_discount_code: input.discountCode?.trim() || null,
        p_payment_method_code: input.paymentMethodCode || null,
        p_payment_amount: input.paymentAmount && input.paymentAmount > 0 ? input.paymentAmount : null,
        p_transaction_ref: input.transactionRef?.trim() || null,
        p_chosen_modality: input.chosenModality || null,
        p_session_id: isUuid(input.sessionId) ? input.sessionId : null,
      });

      if (rpcError) {
        return { ok: false, error: parseSupabaseError(rpcError).userMessage };
      }
      const rpcRes = (rpcData ?? {}) as {
        ok?: boolean;
        error?: string;
        studentCode?: string;
        student_code?: string;
      };
      if (!rpcRes.ok) {
        return { ok: false, error: rpcRes.error || 'Échec de création du dossier étudiant dans Supabase.' };
      }

      if (signUpData.session?.user) {
        const verified = await fetchVerifiedSupabaseProfile(signUpData.session.user.id);
        if (verified) {
          activeUserRef.current = verified;
          setSupabaseUser(verified);
          setSession({ userId: verified.id, mfaVerified: false });
        }
      }

      await refreshAllData('student-registered');
      return { ok: true, studentCode: rpcRes.studentCode ?? rpcRes.student_code };
    }

    // Mode local
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous.' };
    }
    const passwordHash = await hashPasswordSecure(input.password);
    const now = new Date().toISOString();
    const userId = makeId('usr');
    const studentId = makeId('stu');
    const studentCode = generateNextStudentCode(db.students.map((s) => s.studentCode));
    const discount = input.discountCode
      ? db.discounts.find((d) => d.code.toUpperCase() === input.discountCode!.trim().toUpperCase())
      : undefined;
    const summary = computeFinancialSummary({ course, discount, paidAmount: 0 });
    const snapshot = createEnrollmentPriceSnapshot(course, summary);
    const isFree = summary.netTotalDue === 0;
    const autoApprove = db.siteSettings.autoApproveEnrollments && isFree;

    const newUser: UserAccount = {
      id: userId,
      email,
      passwordHash,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      country: input.country.trim(),
      role: 'student',
      isActive: true,
      mfaEnabled: false,
      createdAt: now,
      lastLoginAt: now,
    };
    const newStudent: Student = {
      id: studentId,
      userId,
      studentCode,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      birthDate: input.birthDate,
      gender: input.gender,
      phone: input.phone.trim(),
      email,
      address: input.address.trim(),
      city: input.city.trim(),
      country: input.country.trim(),
      educationLevel: input.educationLevel,
      supportingDocName: input.supportingDocName,
      termsAcceptedAt: now,
      status: autoApprove
        ? 'Actif'
        : input.paymentAmount && input.paymentAmount > 0
          ? 'En attente de validation'
          : 'En attente de paiement',
      favorites: [],
      wishlist: [],
      createdAt: now,
    };
    const enrollmentId = makeId('enr');
    const newEnrollment: Enrollment = {
      id: enrollmentId,
      studentId,
      courseId: course.id,
      chosenModality: input.chosenModality,
      sessionId: input.sessionId,
      status: newStudent.status,
      accessGranted: autoApprove,
      paymentPlan: input.paymentPlan,
      ...snapshot,
      totalPaid: 0,
      discountCode: discount?.code,
      enrolledAt: now,
    };

    const newPayment: Payment | null =
      input.paymentMethodCode && input.paymentAmount && input.paymentAmount > 0
        ? {
            id: makeId('pay'),
            reference: `CPA-PAY-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
            studentId,
            courseId: course.id,
            enrollmentId,
            amount: input.paymentAmount,
            currency: course.currency,
            paymentMethodCode: input.paymentMethodCode,
            transactionRef: input.transactionRef?.trim() || 'À vérifier au secrétariat',
            paymentKind: input.paymentPlan === 'installments' ? 'deposit' : 'tuition',
            status: 'En attente',
            paidAt: now,
          }
        : null;

    setDb((prev) => ({
      ...prev,
      users: [newUser, ...prev.users],
      students: [newStudent, ...prev.students],
      enrollments: [newEnrollment, ...prev.enrollments],
      learningEntitlements: [
        {
          id: makeId('ent'),
          enrollmentId,
          studentId,
          courseId: course.id,
          sessionId: input.sessionId,
          modalityCode: input.chosenModality,
          isActive: autoApprove,
          grantedReason: autoApprove ? 'Gratuit approuvé' : 'En attente de validation paiement',
          grantedAt: autoApprove ? now : undefined,
        },
        ...prev.learningEntitlements,
      ],
      payments: newPayment ? [newPayment, ...prev.payments] : prev.payments,
    }));
    setSession({ userId, mfaVerified: false });
    return { ok: true, studentCode };
  };

  const enrollExistingStudent: CpaContextValue['enrollExistingStudent'] = async ({
    courseId,
    paymentPlan,
    discountCode,
    chosenModality,
    sessionId,
  }) => {
    if (!currentStudent) return { ok: false, error: 'Connectez-vous avec un compte étudiant.' };
    if (db.enrollments.some((e) => e.studentId === currentStudent.id && e.courseId === courseId)) {
      return { ok: false, error: 'Vous êtes déjà inscrit(e) à cette formation.' };
    }
    const course = db.courses.find((c) => c.id === courseId);
    const enrollCheck = canEnrollInCourse(course);
    if (!course || !enrollCheck.allowed) {
      return { ok: false, error: enrollCheck.reason || 'Formation indisponible.' };
    }
    if (chosenModality && !isModalitySelectableForCourse(course, db.courseModalities, chosenModality)) {
      return { ok: false, error: 'La modalité sélectionnée n’est pas activée pour cette formation.' };
    }

    const discount = discountCode
      ? db.discounts.find((d) => d.code.toUpperCase() === discountCode.trim().toUpperCase())
      : undefined;
    const summary = computeFinancialSummary({ course, discount, paidAmount: 0 });
    const snapshot = createEnrollmentPriceSnapshot(course, summary);
    const enrollmentId = makeId('enr');
    const now = new Date().toISOString();
    const isFree = summary.netTotalDue === 0;

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Action bloquée hors ligne : une connexion Supabase active est requise.' };
      }
      const { error } = await client.from('enrollments').insert({
        id: enrollmentId,
        student_id: currentStudent.id,
        course_id: courseId,
        chosen_modality: chosenModality ?? null,
        session_id: isUuid(sessionId) ? sessionId : null,
        status: isFree ? 'Actif' : 'En attente de paiement',
        access_granted: isFree,
        payment_plan: paymentPlan,
        total_due: snapshot.totalDue,
        total_paid: 0,
        discount_amount: snapshot.discountAmount,
        scholarship_amount: snapshot.scholarshipAmount,
        discount_code: discount?.code ?? null,
        price_snapshot_normal: snapshot.priceSnapshotNormal ?? null,
        price_snapshot_promo: snapshot.priceSnapshotPromo ?? null,
        registration_fee_snapshot: snapshot.registrationFeeSnapshot ?? null,
        currency_snapshot: snapshot.currencySnapshot ?? course.currency,
      });

      if (error) {
        return { ok: false, error: parseSupabaseError(error).userMessage };
      }

      await client.from('notifications').insert({
        recipient_role: 'super_admin',
        notif_type: 'new_enrollment',
        title: `Nouvelle demande de formation (${currentStudent.studentCode})`,
        body: `${currentStudent.firstName} ${currentStudent.lastName} — ${course.title}`,
        channel: 'internal',
        is_read: false,
      });

      await refreshAllData('existing-student-enrolled');
      return { ok: true, enrollmentId };
    }

    const enrollment: Enrollment = {
      id: enrollmentId,
      studentId: currentStudent.id,
      courseId,
      chosenModality,
      sessionId,
      status: isFree ? 'Actif' : 'En attente de paiement',
      accessGranted: isFree,
      paymentPlan,
      ...snapshot,
      totalPaid: 0,
      discountCode: discount?.code,
      enrolledAt: now,
    };
    setDb((prev) => ({
      ...prev,
      enrollments: [enrollment, ...prev.enrollments],
      learningEntitlements: [
        {
          id: makeId('ent'),
          enrollmentId,
          studentId: currentStudent.id,
          courseId,
          sessionId,
          modalityCode: chosenModality,
          isActive: isFree,
          grantedReason: isFree ? 'Formation gratuite' : 'En attente de paiement',
          grantedAt: isFree ? now : undefined,
        },
        ...prev.learningEntitlements,
      ],
    }));
    return { ok: true, enrollmentId };
  };

  const submitPayment: CpaContextValue['submitPayment'] = async (input) => {
    const course = db.courses.find((c) => c.id === input.courseId);
    if (!course) return { ok: false, error: 'Formation introuvable.' };
    if (input.amount <= 0) return { ok: false, error: 'Le montant doit être supérieur à 0.' };

    const now = new Date().toISOString();
    const payment: Payment = {
      id: makeId('pay'),
      reference: `CPA-PAY-${new Date().getFullYear()}-${String(db.payments.length + 1).padStart(3, '0')}-${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`,
      studentId: input.studentId,
      courseId: input.courseId,
      enrollmentId: input.enrollmentId,
      amount: input.amount,
      currency: course.currency,
      paymentMethodCode: input.paymentMethodCode,
      transactionRef: input.transactionRef.trim(),
      proofName: input.proofName,
      paymentKind: input.paymentKind,
      status: 'En attente',
      paidAt: now,
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Déclaration de paiement impossible hors ligne.' };
      }
      const { error } = await client.from('payments').insert({
        id: payment.id,
        reference: payment.reference,
        student_id: payment.studentId,
        course_id: payment.courseId,
        enrollment_id: payment.enrollmentId,
        amount: payment.amount,
        currency: payment.currency,
        payment_method_code: payment.paymentMethodCode,
        transaction_ref: payment.transactionRef,
        proof_url: payment.proofName ?? null,
        payment_kind: payment.paymentKind,
        status: 'En attente',
        paid_at: payment.paidAt,
      });

      if (error) {
        return { ok: false, error: parseSupabaseError(error).userMessage };
      }

      await client.from('notifications').insert({
        recipient_role: 'super_admin',
        notif_type: 'payment_received',
        title: `Paiement déclaré (${payment.reference})`,
        body: `${input.amount} ${course.currency} via ${input.paymentMethodCode} — En attente de validation`,
        channel: 'internal',
        is_read: false,
      });

      await recordAuditRemote(client, 'PAYMENT_SUBMITTED', 'payments', payment.id, {
        amount: input.amount,
        method: input.paymentMethodCode,
      });
      await refreshAllData('payment-submitted');
      return { ok: true, payment };
    }

    setDb((prev) => ({
      ...prev,
      payments: [payment, ...prev.payments],
    }));
    return { ok: true, payment };
  };

  const toggleFavoriteCourse: CpaContextValue['toggleFavoriteCourse'] = async (courseId) => {
    if (!currentStudent) return { ok: false, error: 'Compte étudiant requis.' };
    const exists = currentStudent.favorites.includes(courseId);
    const nextFavorites = exists
      ? currentStudent.favorites.filter((id) => id !== courseId)
      : [...currentStudent.favorites, courseId];

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action impossible hors ligne.' };
      const { error } = await client
        .from('students')
        .update({ favorites: nextFavorites })
        .eq('id', currentStudent.id);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      setSupabaseStudent((prev) => (prev ? { ...prev, favorites: nextFavorites } : prev));
      await refreshAllData('favorite-toggled');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === currentStudent.id ? { ...s, favorites: nextFavorites } : s
      ),
    }));
    return { ok: true };
  };

  const toggleWishlistCourse: CpaContextValue['toggleWishlistCourse'] = async (courseId) => {
    if (!currentStudent) return { ok: false, error: 'Compte étudiant requis.' };
    const exists = currentStudent.wishlist.includes(courseId);
    const nextWishlist = exists
      ? currentStudent.wishlist.filter((id) => id !== courseId)
      : [...currentStudent.wishlist, courseId];

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action impossible hors ligne.' };
      const { error } = await client
        .from('students')
        .update({ wishlist: nextWishlist })
        .eq('id', currentStudent.id);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      setSupabaseStudent((prev) => (prev ? { ...prev, wishlist: nextWishlist } : prev));
      await refreshAllData('wishlist-toggled');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === currentStudent.id ? { ...s, wishlist: nextWishlist } : s
      ),
    }));
    return { ok: true };
  };

  const updateStudentProfile: CpaContextValue['updateStudentProfile'] = async (updates) => {
    if (!currentUser || !currentStudent) return { ok: false, error: 'Non connecté.' };
    if (updates.newPassword && updates.newPassword.length < 8) {
      return { ok: false, error: 'Le mot de passe doit contenir au moins 8 caractères.' };
    }

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Modification du profil impossible hors ligne.' };
      const profileUpdate = {
        first_name: updates.firstName ?? currentStudent.firstName,
        last_name: updates.lastName ?? currentStudent.lastName,
        phone: updates.phone ?? currentStudent.phone,
        address: updates.address ?? currentStudent.address,
        city: updates.city ?? currentStudent.city,
        country: updates.country ?? currentStudent.country,
      };
      const [pRes, sRes] = await Promise.all([
        client.from('profiles').update(profileUpdate).eq('id', currentUser.id),
        client.from('students').update(profileUpdate).eq('id', currentStudent.id),
      ]);
      if (pRes.error) return { ok: false, error: parseSupabaseError(pRes.error).userMessage };
      if (sRes.error) return { ok: false, error: parseSupabaseError(sRes.error).userMessage };

      if (updates.newPassword) {
        const { error: passErr } = await client.auth.updateUser({ password: updates.newPassword });
        if (passErr) return { ok: false, error: parseSupabaseError(passErr).userMessage };
      }

      const verified = await fetchVerifiedSupabaseProfile(currentUser.id);
      if (verified) setSupabaseUser(verified);
      await refreshAllData('profile-updated');
      return { ok: true };
    }

    const nextHash = updates.newPassword
      ? await hashPasswordSecure(updates.newPassword)
      : currentUser.passwordHash;
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id ? { ...u, ...updates, passwordHash: nextHash } : u
      ),
      students: prev.students.map((s) =>
        s.id === currentStudent.id ? { ...s, ...updates } : s
      ),
    }));
    return { ok: true };
  };

  const markNotificationRead: CpaContextValue['markNotificationRead'] = async (notifId) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action impossible hors ligne.' };
      const { error } = await client.from('notifications').update({ is_read: true }).eq('id', notifId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('notification-read');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === notifId ? { ...n, isRead: true } : n)),
    }));
    return { ok: true };
  };

  // ============================================================================
  // LMS & EXAMENS (AVEC FILE HORS LIGNE POUR PROGRESSION/NOTES UNIQUEMENT)
  // ============================================================================

  const enqueueProgressMutation = (action: PendingOfflineAction) => {
    setOfflineQueue((prev) => {
      const filtered = prev.filter(
        (item) =>
          !(
            item.actionType === action.actionType &&
            item.studentId === action.studentId &&
            item.lessonId === action.lessonId
          )
      );
      return [...filtered, action];
    });
  };

  const markLessonComplete: CpaContextValue['markLessonComplete'] = async (
    courseId,
    lessonId,
    completed
  ) => {
    if (!currentStudent) return { ok: false, error: 'Compte étudiant requis.' };
    const now = new Date().toISOString();
    const lesson = db.lessons.find((l) => l.id === lessonId);

    const applyLocalState = () => {
      setDb((prev) => {
        const existing = prev.lessonProgress.find(
          (p) => p.studentId === currentStudent.id && p.lessonId === lessonId
        );
        if (existing) {
          return {
            ...prev,
            lessonProgress: prev.lessonProgress.map((p) =>
              p.id === existing.id
                ? { ...p, isCompleted: completed, completedAt: completed ? now : undefined, updatedAt: now }
                : p
            ),
          };
        }
        return {
          ...prev,
          lessonProgress: [
            ...prev.lessonProgress,
            {
              id: makeId('prog'),
              studentId: currentStudent.id,
              lessonId,
              courseId,
              isCompleted: completed,
              lastPositionSeconds: 0,
              timeSpentMinutes: lesson?.durationMinutes ?? 15,
              personalNotes: '',
              completedAt: completed ? now : undefined,
              updatedAt: now,
            },
          ],
        };
      });
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        applyLocalState();
        enqueueProgressMutation({
          clientMutationId: makeId('off'),
          actionType: 'lesson_progress_toggle',
          studentId: currentStudent.id,
          courseId,
          lessonId,
          completed,
          clientUpdatedAt: now,
        });
        return { ok: true, queuedOffline: true };
      }

      const { error } = await client.from('lesson_progress').upsert(
        {
          student_id: currentStudent.id,
          lesson_id: lessonId,
          course_id: courseId,
          is_completed: completed,
          time_spent_minutes: lesson?.durationMinutes ?? 15,
          completed_at: completed ? now : null,
          updated_at: now,
        },
        { onConflict: 'student_id,lesson_id' }
      );
      if (error) {
        const parsed = parseSupabaseError(error);
        if (parsed.code === 'NETWORK') {
          applyLocalState();
          enqueueProgressMutation({
            clientMutationId: makeId('off'),
            actionType: 'lesson_progress_toggle',
            studentId: currentStudent.id,
            courseId,
            lessonId,
            completed,
            clientUpdatedAt: now,
          });
          return { ok: true, queuedOffline: true };
        }
        return { ok: false, error: parsed.userMessage };
      }
      await refreshAllData('lesson-progress-updated');
      return { ok: true };
    }

    applyLocalState();
    return { ok: true };
  };

  const updateVideoProgress: CpaContextValue['updateVideoProgress'] = async (
    courseId,
    lessonId,
    watchedSeconds,
    durationSeconds
  ) => {
    if (!currentStudent) return { ok: false, error: 'Compte étudiant requis.' };
    const lesson = db.lessons.find((l) => l.id === lessonId);
    const { watchPercent, meetsCompletionThreshold } = evaluateVideoWatchProgress({
      watchedSeconds,
      durationSeconds,
      minWatchPercent: lesson?.minWatchPercent ?? 80,
    });
    const now = new Date().toISOString();
    const prevRecord = db.lessonProgress.find(
      (p) => p.studentId === currentStudent.id && p.lessonId === lessonId
    );
    const finalCompleted = Boolean(prevRecord?.isCompleted || meetsCompletionThreshold);

    setDb((prev) => {
      const existing = prev.lessonProgress.find(
        (p) => p.studentId === currentStudent.id && p.lessonId === lessonId
      );
      if (existing) {
        return {
          ...prev,
          lessonProgress: prev.lessonProgress.map((p) =>
            p.id === existing.id
              ? {
                  ...p,
                  lastPositionSeconds: Math.max(0, Math.round(watchedSeconds)),
                  watchPercent: Math.max(p.watchPercent ?? 0, watchPercent),
                  videoDurationSeconds: Math.max(0, Math.round(durationSeconds)),
                  isCompleted: finalCompleted,
                  completedAt: finalCompleted ? (p.completedAt || now) : undefined,
                  updatedAt: now,
                }
              : p
          ),
        };
      }
      return {
        ...prev,
        lessonProgress: [
          ...prev.lessonProgress,
          {
            id: makeId('prog'),
            studentId: currentStudent.id,
            lessonId,
            courseId,
            isCompleted: finalCompleted,
            lastPositionSeconds: Math.max(0, Math.round(watchedSeconds)),
            watchPercent,
            videoDurationSeconds: Math.max(0, Math.round(durationSeconds)),
            timeSpentMinutes: Math.max(1, Math.round(watchedSeconds / 60)),
            personalNotes: '',
            completedAt: finalCompleted ? now : undefined,
            updatedAt: now,
          },
        ],
      };
    });

    const client = getSupabaseClient();
    if (client && isBrowserOnline()) {
      const { error } = await client.from('lesson_progress').upsert(
        {
          student_id: currentStudent.id,
          lesson_id: lessonId,
          course_id: courseId,
          last_position_seconds: Math.max(0, Math.round(watchedSeconds)),
          watch_percent: Math.max(prevRecord?.watchPercent ?? 0, watchPercent),
          video_duration_seconds: Math.max(0, Math.round(durationSeconds)),
          is_completed: finalCompleted,
          completed_at: finalCompleted ? (prevRecord?.completedAt || now) : null,
          updated_at: now,
        },
        { onConflict: 'student_id,lesson_id' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
    }
    return { ok: true };
  };

  const saveLessonNotes: CpaContextValue['saveLessonNotes'] = async (courseId, lessonId, notes) => {
    if (!currentStudent) return { ok: false, error: 'Compte étudiant requis.' };
    const now = new Date().toISOString();

    const applyLocalNotes = () => {
      setDb((prev) => {
        const existing = prev.lessonProgress.find(
          (p) => p.studentId === currentStudent.id && p.lessonId === lessonId
        );
        if (existing) {
          return {
            ...prev,
            lessonProgress: prev.lessonProgress.map((p) =>
              p.id === existing.id ? { ...p, personalNotes: notes, updatedAt: now } : p
            ),
          };
        }
        return {
          ...prev,
          lessonProgress: [
            ...prev.lessonProgress,
            {
              id: makeId('prog'),
              studentId: currentStudent.id,
              lessonId,
              courseId,
              isCompleted: false,
              lastPositionSeconds: 0,
              timeSpentMinutes: 0,
              personalNotes: notes,
              updatedAt: now,
            },
          ],
        };
      });
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        applyLocalNotes();
        enqueueProgressMutation({
          clientMutationId: makeId('off'),
          actionType: 'lesson_notes_update',
          studentId: currentStudent.id,
          courseId,
          lessonId,
          notes,
          clientUpdatedAt: now,
        });
        return { ok: true, queuedOffline: true };
      }

      const { error } = await client.from('lesson_progress').upsert(
        {
          student_id: currentStudent.id,
          lesson_id: lessonId,
          course_id: courseId,
          personal_notes: notes,
          updated_at: now,
        },
        { onConflict: 'student_id,lesson_id' }
      );
      if (error) {
        const parsed = parseSupabaseError(error);
        if (parsed.code === 'NETWORK') {
          applyLocalNotes();
          enqueueProgressMutation({
            clientMutationId: makeId('off'),
            actionType: 'lesson_notes_update',
            studentId: currentStudent.id,
            courseId,
            lessonId,
            notes,
            clientUpdatedAt: now,
          });
          return { ok: true, queuedOffline: true };
        }
        return { ok: false, error: parsed.userMessage };
      }
      await refreshAllData('lesson-notes-saved');
      return { ok: true };
    }

    applyLocalNotes();
    return { ok: true };
  };

  const submitExamAttempt: CpaContextValue['submitExamAttempt'] = async (
    examId,
    courseId,
    responses
  ) => {
    if (!currentStudent) return { ok: false, error: 'Étudiant requis.' };
    const exam = db.exams.find((e) => e.id === examId);
    if (!exam) return { ok: false, error: 'Examen introuvable.' };

    const priorCount = db.examAttempts.filter(
      (a) => a.examId === examId && a.studentId === currentStudent.id
    ).length;
    if (priorCount >= exam.maxAttempts) {
      return { ok: false, error: 'Nombre maximal de tentatives atteint.' };
    }

    const graded = gradeExamSubmission(exam, responses);
    const now = new Date().toISOString();
    const attemptId = makeId('att');

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'La soumission d’examen nécessite une connexion Supabase active.' };
      }
      const { error: attErr } = await client.from('exam_attempts').insert({
        id: attemptId,
        exam_id: examId,
        student_id: currentStudent.id,
        course_id: courseId,
        attempt_number: priorCount + 1,
        started_at: now,
        submitted_at: now,
        status: graded.requiresManualReview ? 'pending_review' : 'graded',
      });
      if (attErr) return { ok: false, error: parseSupabaseError(attErr).userMessage };

      if (graded.answers.length > 0) {
        const { error: ansErr } = await client.from('answers').insert(
          graded.answers.map((ans) => ({
            attempt_id: attemptId,
            question_id: ans.questionId,
            response: ans.response,
            points_awarded: ans.pointsAwarded,
            instructor_comment: ans.instructorComment ?? null,
            is_auto_graded: ans.isAutoGraded,
          }))
        );
        if (ansErr) return { ok: false, error: parseSupabaseError(ansErr).userMessage };
      }

      const { error: resErr } = await client.from('exam_results').insert({
        attempt_id: attemptId,
        exam_id: examId,
        student_id: currentStudent.id,
        course_id: courseId,
        score_obtained: graded.scoreObtained,
        score_max: graded.scoreMax,
        percentage: graded.percentage,
        passed: graded.passed,
        graded_at: graded.requiresManualReview ? null : now,
      });
      if (resErr) return { ok: false, error: parseSupabaseError(resErr).userMessage };

      await client.from('notifications').insert({
        recipient_profile_id: currentUser?.id ?? null,
        recipient_role: 'student',
        notif_type: 'result_published',
        title: graded.requiresManualReview
          ? `Examen soumis : ${exam.title}`
          : `Résultat publié : ${exam.title} (${graded.percentage}%)`,
        body: graded.requiresManualReview
          ? 'Votre copie comporte des questions ouvertes en attente de correction par le formateur.'
          : graded.passed
            ? 'Félicitations, examen validé.'
            : 'Score insuffisant pour valider cet examen.',
        channel: 'internal',
        is_read: false,
      });

      await refreshAllData('exam-submitted');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      examAttempts: [
        {
          id: attemptId,
          examId,
          studentId: currentStudent.id,
          courseId,
          attemptNumber: priorCount + 1,
          startedAt: now,
          submittedAt: now,
          status: graded.requiresManualReview ? 'pending_review' : 'graded',
          answers: graded.answers,
          scoreObtained: graded.scoreObtained,
          scoreMax: graded.scoreMax,
          percentage: graded.percentage,
          passed: graded.passed,
          gradedAt: graded.requiresManualReview ? undefined : now,
        },
        ...prev.examAttempts,
      ],
    }));
    return { ok: true };
  };

  const gradeExamAttemptManual: CpaContextValue['gradeExamAttemptManual'] = async (
    attemptId,
    questionPoints,
    questionComments,
    feedback
  ) => {
    const attempt = db.examAttempts.find((a) => a.id === attemptId);
    const exam = attempt ? db.exams.find((e) => e.id === attempt.examId) : undefined;
    if (!attempt || !exam) return { ok: false, error: 'Copie ou examen introuvable.' };

    const now = new Date().toISOString();
    const updatedAnswers = attempt.answers.map((ans) => {
      const manualPts = questionPoints[ans.questionId];
      return {
        ...ans,
        pointsAwarded: typeof manualPts === 'number' ? manualPts : ans.pointsAwarded,
        instructorComment: questionComments[ans.questionId] ?? ans.instructorComment,
      };
    });
    const scoreObtained = updatedAnswers.reduce((s, a) => s + a.pointsAwarded, 0);
    const percentage = attempt.scoreMax === 0 ? 0 : Math.round((scoreObtained / attempt.scoreMax) * 100);
    const passed = percentage >= exam.passingScore;

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Correction impossible hors ligne.' };
      for (const ans of updatedAnswers) {
        await client
          .from('answers')
          .update({
            points_awarded: ans.pointsAwarded,
            instructor_comment: ans.instructorComment ?? null,
          })
          .eq('attempt_id', attemptId)
          .eq('question_id', ans.questionId);
      }
      const { error: attErr } = await client
        .from('exam_attempts')
        .update({ status: 'graded' })
        .eq('id', attemptId);
      if (attErr) return { ok: false, error: parseSupabaseError(attErr).userMessage };

      const { error: resErr } = await client.from('exam_results').upsert(
        {
          attempt_id: attemptId,
          exam_id: attempt.examId,
          student_id: attempt.studentId,
          course_id: attempt.courseId,
          score_obtained: scoreObtained,
          score_max: attempt.scoreMax,
          percentage,
          passed,
          instructor_feedback: feedback,
          graded_by: isUuid(currentUser?.id) ? currentUser?.id : null,
          graded_at: now,
        },
        { onConflict: 'attempt_id' }
      );
      if (resErr) return { ok: false, error: parseSupabaseError(resErr).userMessage };

      await recordAuditRemote(client, 'EXAM_GRADED', 'exam_attempts', attemptId, {
        scoreObtained,
        percentage,
        passed,
      });
      await refreshAllData('exam-graded');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      examAttempts: prev.examAttempts.map((a) =>
        a.id === attemptId
          ? {
              ...a,
              answers: updatedAnswers,
              scoreObtained,
              percentage,
              passed,
              status: 'graded',
              instructorFeedback: feedback,
              gradedBy: currentUser?.email,
              gradedAt: now,
            }
          : a
      ),
    }));
    return { ok: true };
  };

  // ============================================================================
  // CONTACT & NEWSLETTER
  // ============================================================================

  const submitContactMessage: CpaContextValue['submitContactMessage'] = async (input) => {
    const now = new Date().toISOString();
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Envoi impossible hors ligne.' };
      const { error } = await client.from('support_messages').insert({
        sender_profile_id: isUuid(currentUser?.id) ? currentUser?.id : null,
        sender_name: input.senderName.trim(),
        sender_email: input.senderEmail.trim(),
        subject: input.subject.trim(),
        message: input.message.trim(),
        status: 'open',
      });
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('support-message-sent');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      supportMessages: [
        {
          id: makeId('msg'),
          senderUserId: currentUser?.id,
          senderName: input.senderName.trim(),
          senderEmail: input.senderEmail.trim(),
          subject: input.subject.trim(),
          message: input.message.trim(),
          status: 'open',
          createdAt: now,
        },
        ...prev.supportMessages,
      ],
    }));
    return { ok: true };
  };

  const subscribeNewsletter: CpaContextValue['subscribeNewsletter'] = async (email) => {
    const norm = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm)) {
      return { ok: false, message: 'Veuillez saisir une adresse e-mail valide.' };
    }
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, message: 'Inscription impossible hors ligne.' };
      const { error } = await client.from('newsletter_subscribers').insert({ email: norm });
      if (error) {
        const parsed = parseSupabaseError(error);
        if (parsed.code === '23505') {
          return { ok: true, message: 'Vous êtes déjà inscrit(e) à la lettre d’information du CPA.' };
        }
        return { ok: false, message: parsed.userMessage };
      }
      await refreshAllData('newsletter-subscribed');
      return { ok: true, message: 'Inscription à la newsletter enregistrée dans Supabase.' };
    }

    if (db.newsletterSubscribers.some((n) => n.email === norm)) {
      return { ok: true, message: 'Vous êtes déjà inscrit(e) à la lettre d’information du CPA.' };
    }
    setDb((prev) => ({
      ...prev,
      newsletterSubscribers: [
        { id: makeId('news-sub'), email: norm, subscribedAt: new Date().toISOString() },
        ...prev.newsletterSubscribers,
      ],
    }));
    return { ok: true, message: 'Inscription à la newsletter confirmée.' };
  };

  // ============================================================================
  // SUPER ADMIN & FORMATEUR — CRUD CENTRALISÉ SUPABASE
  // ============================================================================

  const saveCourse: CpaContextValue['saveCourse'] = async (courseInput) => {
    const now = new Date().toISOString();
    const existing = courseInput.id ? db.courses.find((c) => c.id === courseInput.id) : undefined;
    const targetStatus: CourseStatus = courseInput.status ?? existing?.status ?? 'draft';

    if (currentUser) {
      const wfCheck = validateCourseWorkflowTransition(
        existing?.status ?? 'draft',
        targetStatus,
        currentUser.role
      );
      if (!wfCheck.allowed) {
        return { ok: false, error: wfCheck.reason || 'Transition de statut non autorisée.' };
      }
    }

    const candidate: Course = existing
      ? { ...existing, ...courseInput, updatedAt: now }
      : {
          id: isUuid(courseInput.id) ? courseInput.id! : makeId('course'),
          code: (courseInput.code || `CPA-${String(db.courses.length + 101)}`).trim(),
          title: (courseInput.title || '').trim(),
          slug: slugify(courseInput.slug || courseInput.title || 'formation', 'formation'),
          categoryId: courseInput.categoryId || db.categories[0]?.id || '',
          coverImageUrl:
            courseInput.coverImageUrl?.trim() ||
            '/src/assets/images/course_informatique_1796838144776.jpg',
          shortDescription: (courseInput.shortDescription || '').trim(),
          fullDescription: (courseInput.fullDescription || courseInput.shortDescription || '').trim(),
          objectives: courseInput.objectives || [],
          skillsAcquired: courseInput.skillsAcquired || [],
          admissionRequirements: courseInput.admissionRequirements || [],
          targetAudience: courseInput.targetAudience || 'Tout public',
          level: courseInput.level || 'Débutant',
          durationHours: courseInput.durationHours || 40,
          durationLabel: (courseInput.durationLabel || '6 semaines').trim(),
          priceNormal: courseInput.priceNormal ?? 15000,
          pricePromo: courseInput.pricePromo,
          promoStartsAt: courseInput.promoStartsAt,
          promoEndsAt: courseInput.promoEndsAt,
          registrationFee: courseInput.registrationFee ?? 1500,
          currency: courseInput.currency || db.siteSettings.defaultCurrency,
          maxSeats: courseInput.maxSeats || 25,
          startDate: courseInput.startDate || '2027-02-01',
          endDate: courseInput.endDate || '2027-04-01',
          modality: courseInput.modality || 'Hybride',
          instructorId: courseInput.instructorId || currentInstructor?.id || db.instructors[0]?.id || '',
          certificateAvailable: courseInput.certificateAvailable ?? true,
          passingScore: courseInput.passingScore ?? 70,
          status: targetStatus,
          reviewFeedback: courseInput.reviewFeedback,
          createdBy: isUuid(currentUser?.id) ? currentUser?.id : undefined,
          isFeatured: courseInput.isFeatured ?? false,
          isRecommended: courseInput.isRecommended ?? false,
          createdAt: now,
          updatedAt: now,
        };

    if (!candidate.slug) {
      candidate.slug = slugify(candidate.title, 'formation');
    }

    if (targetStatus === 'published') {
      const check = validateCourseForPublishing(candidate);
      if (!check.valid) {
        return { ok: false, error: check.errors[0] };
      }
    }

    const priceChanged =
      existing &&
      (existing.priceNormal !== candidate.priceNormal ||
        existing.pricePromo !== candidate.pricePromo ||
        existing.registrationFee !== candidate.registrationFee ||
        existing.currency !== candidate.currency);

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Action bloquée hors ligne : enregistrement de formation impossible sans Supabase.' };
      }

      const payload = mapCourseToRow(candidate);
      const { data: savedRow, error } = await client
        .from('courses')
        .upsert(payload, { onConflict: 'id' })
        .select('*')
        .single();

      if (error || !savedRow) {
        return { ok: false, error: parseSupabaseError(error).userMessage };
      }

      const savedCourse = mapCourseRow(savedRow as Record<string, unknown>);

      if (priceChanged && existing) {
        await client.from('course_price_history').insert({
          course_id: savedCourse.id,
          previous_price_normal: existing.priceNormal,
          new_price_normal: savedCourse.priceNormal,
          previous_price_promo: existing.pricePromo ?? null,
          new_price_promo: savedCourse.pricePromo ?? null,
          previous_registration_fee: existing.registrationFee,
          new_registration_fee: savedCourse.registrationFee,
          currency: savedCourse.currency,
          changed_by: isUuid(currentUser?.id) ? currentUser?.id : null,
          changed_by_email: currentUser?.email ?? null,
        });
      }

      await recordAuditRemote(
        client,
        existing ? (priceChanged ? 'COURSE_PRICE_UPDATED' : 'COURSE_UPDATED') : 'COURSE_CREATED',
        'courses',
        savedCourse.id,
        {
          title: savedCourse.title,
          priceNormal: savedCourse.priceNormal,
          pricePromo: savedCourse.pricePromo,
          status: savedCourse.status,
        }
      );

      await refreshAllData('course-saved');
      return { ok: true, data: savedCourse };
    }

    setDb((prev) => ({
      ...prev,
      courses: existing
        ? prev.courses.map((c) => (c.id === existing.id ? candidate : c))
        : [candidate, ...prev.courses],
      priceHistory:
        priceChanged && existing
          ? [
              {
                id: makeId('ph'),
                courseId: candidate.id,
                previousPriceNormal: existing.priceNormal,
                newPriceNormal: candidate.priceNormal,
                previousPricePromo: existing.pricePromo,
                newPricePromo: candidate.pricePromo,
                previousRegistrationFee: existing.registrationFee,
                newRegistrationFee: candidate.registrationFee,
                currency: candidate.currency,
                changedByEmail: currentUser?.email,
                changedAt: now,
              },
              ...prev.priceHistory,
            ]
          : prev.priceHistory,
    }));
    return { ok: true, data: candidate };
  };

  const updateCourseStatus: CpaContextValue['updateCourseStatus'] = async (courseId, status) => {
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, error: 'Formation introuvable.' };

    if (currentUser) {
      const wfCheck = validateCourseWorkflowTransition(course.status, status, currentUser.role);
      if (!wfCheck.allowed) {
        return { ok: false, error: wfCheck.reason || 'Transition non autorisée.' };
      }
    }

    if (status === 'published') {
      const check = validateCourseForPublishing({ ...course, status });
      if (!check.valid) {
        return { ok: false, error: check.errors[0] };
      }
    }

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('courses').update({ status }).eq('id', courseId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'COURSE_STATUS_UPDATED', 'courses', courseId, { status });
      await refreshAllData('course-status-updated');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => (c.id === courseId ? { ...c, status } : c)),
    }));
    return { ok: true };
  };

  const submitCourseForReview: CpaContextValue['submitCourseForReview'] = async (courseId, notes) => {
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, error: 'Formation introuvable.' };
    const now = new Date().toISOString();

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { data: rpcRes, error: rpcErr } = await client.rpc('submit_course_for_review', {
        p_course_id: courseId,
        p_notes: notes?.trim() || null,
      });
      if (!rpcErr && (rpcRes as { ok?: boolean } | null)?.ok) {
        await refreshAllData('course-submitted-for-review');
        return { ok: true };
      }
      const { error } = await client
        .from('courses')
        .update({
          status: 'in_review',
          submitted_for_review_at: now,
          review_feedback: notes?.trim() || course.reviewFeedback || null,
        })
        .eq('id', courseId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await client.from('notifications').insert({
        recipient_role: 'super_admin',
        notif_type: 'new_course',
        title: `Formation soumise pour révision : ${course.title}`,
        body: notes?.trim() || 'Le formateur demande la révision et mise en ligne de ce cours.',
        channel: 'internal',
        is_read: false,
      });
      await refreshAllData('course-submitted-for-review');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      courses: prev.courses.map((c) =>
        c.id === courseId
          ? { ...c, status: 'in_review', submittedForReviewAt: now, reviewFeedback: notes?.trim() || c.reviewFeedback }
          : c
      ),
      notifications: [
        {
          id: makeId('notif'),
          recipientRole: 'super_admin',
          notifType: 'new_course',
          title: `Formation soumise pour révision : ${course.title}`,
          body: notes?.trim() || 'Soumission pour révision académique.',
          channel: 'internal',
          isRead: false,
          createdAt: now,
        },
        ...prev.notifications,
      ],
    }));
    return { ok: true };
  };

  const reviewCourseSubmission: CpaContextValue['reviewCourseSubmission'] = async (
    courseId,
    decision,
    feedback
  ) => {
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, error: 'Formation introuvable.' };
    if (decision === 'published') {
      const check = validateCourseForPublishing({ ...course, status: decision });
      if (!check.valid) return { ok: false, error: check.errors[0] };
    }
    const now = new Date().toISOString();

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { data: rpcRes, error: rpcErr } = await client.rpc('admin_review_course', {
        p_course_id: courseId,
        p_decision: decision,
        p_feedback: feedback?.trim() || null,
      });
      if (!rpcErr && (rpcRes as { ok?: boolean } | null)?.ok) {
        await refreshAllData('course-reviewed');
        return { ok: true };
      }
      const { error } = await client
        .from('courses')
        .update({
          status: decision,
          review_feedback: feedback?.trim() || null,
          reviewed_by: isUuid(currentUser?.id) ? currentUser?.id : null,
          reviewed_at: now,
        })
        .eq('id', courseId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('course-reviewed');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      courses: prev.courses.map((c) =>
        c.id === courseId
          ? {
              ...c,
              status: decision,
              reviewFeedback: feedback?.trim() || undefined,
              reviewedBy: currentUser?.email,
              reviewedAt: now,
            }
          : c
      ),
    }));
    return { ok: true };
  };

  const saveCourseModalities: CpaContextValue['saveCourseModalities'] = async (courseId, items) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const rows = items.map((item) => ({
        course_id: courseId,
        modality_code: item.modalityCode,
        is_enabled: item.isEnabled,
        custom_price: item.customPrice ?? null,
        max_seats: item.maxSeats ?? null,
        schedule_summary: item.scheduleSummary ?? null,
        venue_details: item.venueDetails ?? null,
        notes: item.notes ?? null,
      }));
      const { error } = await client
        .from('course_modalities')
        .upsert(rows, { onConflict: 'course_id,modality_code' });
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'COURSE_MODALITIES_UPDATED', 'course_modalities', courseId, {
        enabled: items.filter((i) => i.isEnabled).map((i) => i.modalityCode),
      });
      await refreshAllData('course-modalities-saved');
      return { ok: true };
    }

    setDb((prev) => {
      const others = prev.courseModalities.filter((m) => m.courseId !== courseId);
      const next = items.map((item) => ({
        id: makeId('modcfg'),
        courseId,
        ...item,
      }));
      return { ...prev, courseModalities: [...others, ...next] };
    });
    return { ok: true };
  };

  const saveCourseSession: CpaContextValue['saveCourseSession'] = async (sessionInput) => {
    const existing = sessionInput.id ? db.courseSessions.find((s) => s.id === sessionInput.id) : undefined;
    const session: CourseSession = existing
      ? { ...existing, ...sessionInput }
      : {
          id: isUuid(sessionInput.id) ? sessionInput.id! : makeId('sess'),
          courseId: sessionInput.courseId,
          title: (sessionInput.title || 'Nouvelle cohorte').trim(),
          code: (sessionInput.code || `COH-${String(db.courseSessions.length + 1).padStart(2, '0')}`).trim(),
          modalityCode: sessionInput.modalityCode || 'in_person',
          startDate: sessionInput.startDate || new Date().toISOString().slice(0, 10),
          endDate: sessionInput.endDate,
          scheduleText: sessionInput.scheduleText || 'Lundi - Mercredi · 16h - 18h',
          campusLocation: sessionInput.campusLocation || db.siteSettings.address,
          roomName: sessionInput.roomName,
          maxSeats: sessionInput.maxSeats || 25,
          instructorId: sessionInput.instructorId,
          status: sessionInput.status || 'open',
          notes: sessionInput.notes,
        };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { data: row, error } = await client
        .from('course_sessions')
        .upsert(
          {
            id: session.id,
            course_id: session.courseId,
            title: session.title,
            code: session.code,
            modality_code: session.modalityCode,
            start_date: session.startDate,
            end_date: session.endDate || null,
            schedule_text: session.scheduleText,
            campus_location: session.campusLocation,
            room_name: session.roomName || null,
            max_seats: session.maxSeats,
            instructor_id: isUuid(session.instructorId) ? session.instructorId : null,
            status: session.status,
            notes: session.notes || null,
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      if (error || !row) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('course-session-saved');
      return { ok: true, data: mapCourseSessionRow(row as Record<string, unknown>) };
    }

    setDb((prev) => ({
      ...prev,
      courseSessions: existing
        ? prev.courseSessions.map((s) => (s.id === existing.id ? session : s))
        : [...prev.courseSessions, session],
    }));
    return { ok: true, data: session };
  };

  const deleteCourseSession: CpaContextValue['deleteCourseSession'] = async (sessionId) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('course_sessions').delete().eq('id', sessionId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('course-session-deleted');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      courseSessions: prev.courseSessions.filter((s) => s.id !== sessionId),
    }));
    return { ok: true };
  };

  const assignInstructorToSession: CpaContextValue['assignInstructorToSession'] = async (
    instructorId,
    sessionId,
    roleLabel = 'Formateur principal'
  ) => {
    const session = db.courseSessions.find((s) => s.id === sessionId);
    const now = new Date().toISOString();
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('instructor_sessions').upsert(
        {
          instructor_id: instructorId,
          session_id: sessionId,
          role_label: roleLabel,
          assigned_by: isUuid(currentUser?.id) ? currentUser?.id : null,
        },
        { onConflict: 'instructor_id,session_id' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await client.from('course_sessions').update({ instructor_id: instructorId }).eq('id', sessionId);
      await client.from('instructor_assignment_logs').insert({
        instructor_id: instructorId,
        course_id: session?.courseId ?? null,
        session_id: sessionId,
        action: 'assigned',
        acted_by: isUuid(currentUser?.id) ? currentUser?.id : null,
        acted_by_email: currentUser?.email ?? null,
        notes: roleLabel,
      });
      await refreshAllData('instructor-session-assigned');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      courseSessions: prev.courseSessions.map((s) =>
        s.id === sessionId ? { ...s, instructorId } : s
      ),
      instructorSessions: [
        ...prev.instructorSessions.filter(
          (a) => !(a.instructorId === instructorId && a.sessionId === sessionId)
        ),
        { id: makeId('isess'), instructorId, sessionId, roleLabel, assignedAt: now },
      ],
      instructorAssignmentLogs: [
        {
          id: makeId('ialog'),
          instructorId,
          courseId: session?.courseId,
          sessionId,
          action: 'assigned',
          actedByEmail: currentUser?.email,
          notes: roleLabel,
          createdAt: now,
        },
        ...prev.instructorAssignmentLogs,
      ],
    }));
    return { ok: true };
  };

  const unassignInstructorFromSession: CpaContextValue['unassignInstructorFromSession'] = async (
    instructorId,
    sessionId
  ) => {
    const session = db.courseSessions.find((s) => s.id === sessionId);
    const now = new Date().toISOString();
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      await client
        .from('instructor_sessions')
        .delete()
        .eq('instructor_id', instructorId)
        .eq('session_id', sessionId);
      await client.from('instructor_assignment_logs').insert({
        instructor_id: instructorId,
        course_id: session?.courseId ?? null,
        session_id: sessionId,
        action: 'unassigned',
        acted_by: isUuid(currentUser?.id) ? currentUser?.id : null,
        acted_by_email: currentUser?.email ?? null,
      });
      await refreshAllData('instructor-session-unassigned');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      instructorSessions: prev.instructorSessions.filter(
        (a) => !(a.instructorId === instructorId && a.sessionId === sessionId)
      ),
      instructorAssignmentLogs: [
        {
          id: makeId('ialog'),
          instructorId,
          courseId: session?.courseId,
          sessionId,
          action: 'unassigned',
          actedByEmail: currentUser?.email,
          createdAt: now,
        },
        ...prev.instructorAssignmentLogs,
      ],
    }));
    return { ok: true };
  };

  const archiveCourse: CpaContextValue['archiveCourse'] = async (courseId) =>
    updateCourseStatus(courseId, 'archived');

  const saveModule: CpaContextValue['saveModule'] = async (modInput) => {
    const existing = modInput.id ? db.modules.find((m) => m.id === modInput.id) : undefined;
    const nextOrder = db.modules.filter((m) => m.courseId === modInput.courseId).length + 1;
    const mod: CourseModule = existing
      ? { ...existing, ...modInput }
      : {
          id: isUuid(modInput.id) ? modInput.id! : makeId('mod'),
          courseId: modInput.courseId,
          title: modInput.title || `Chapitre ${nextOrder}`,
          description: modInput.description || '',
          objectives: modInput.objectives || [],
          coverImageUrl: modInput.coverImageUrl,
          estimatedMinutes: modInput.estimatedMinutes ?? 60,
          prerequisiteModuleId: modInput.prerequisiteModuleId,
          completionRule: modInput.completionRule ?? 'all_lessons',
          sortOrder: modInput.sortOrder ?? nextOrder,
          isPublished: modInput.isPublished ?? true,
        };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { data: row, error } = await client
        .from('course_modules')
        .upsert(
          {
            id: mod.id,
            course_id: mod.courseId,
            title: mod.title,
            description: mod.description,
            objectives: mod.objectives ?? [],
            cover_image_url: mod.coverImageUrl || null,
            estimated_minutes: mod.estimatedMinutes ?? 0,
            prerequisite_module_id: isUuid(mod.prerequisiteModuleId) ? mod.prerequisiteModuleId : null,
            completion_rule: mod.completionRule ?? 'all_lessons',
            sort_order: mod.sortOrder,
            is_published: mod.isPublished,
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      if (error || !row) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('module-saved');
      return { ok: true, data: mapModuleRow(row as Record<string, unknown>) };
    }

    setDb((prev) => ({
      ...prev,
      modules: existing ? prev.modules.map((m) => (m.id === existing.id ? mod : m)) : [...prev.modules, mod],
    }));
    return { ok: true, data: mod };
  };

  const reorderModules: CpaContextValue['reorderModules'] = async (courseId, orderedModuleIds) => {
    const orderMap = new Map(orderedModuleIds.map((id, idx) => [id, idx + 1]));
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      for (const [id, sortOrder] of orderMap.entries()) {
        await client.from('course_modules').update({ sort_order: sortOrder }).eq('id', id);
      }
      await refreshAllData('modules-reordered');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      modules: prev.modules.map((m) =>
        m.courseId === courseId && orderMap.has(m.id) ? { ...m, sortOrder: orderMap.get(m.id)! } : m
      ),
    }));
    return { ok: true };
  };

  const deleteModule: CpaContextValue['deleteModule'] = async (moduleId) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('course_modules').delete().eq('id', moduleId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('module-deleted');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      modules: prev.modules.filter((m) => m.id !== moduleId),
      lessons: prev.lessons.filter((l) => l.moduleId !== moduleId),
    }));
    return { ok: true };
  };

  const saveLesson: CpaContextValue['saveLesson'] = async (lesInput) => {
    const existing = lesInput.id ? db.lessons.find((l) => l.id === lesInput.id) : undefined;
    const nextOrder = db.lessons.filter((l) => l.moduleId === lesInput.moduleId).length + 1;
    const safeHtml = lesInput.htmlContent !== undefined ? sanitizeRichHtml(lesInput.htmlContent) : existing?.htmlContent;
    const les: Lesson = existing
      ? { ...existing, ...lesInput, htmlContent: safeHtml }
      : {
          id: isUuid(lesInput.id) ? lesInput.id! : makeId('les'),
          moduleId: lesInput.moduleId,
          courseId: lesInput.courseId,
          title: lesInput.title || `Leçon ${nextOrder}`,
          description: lesInput.description,
          contentType: lesInput.contentType || 'text',
          videoUrl: lesInput.videoUrl,
          videoProvider: lesInput.videoProvider,
          videoStoragePath: lesInput.videoStoragePath,
          videoSources: lesInput.videoSources,
          captionsUrl: lesInput.captionsUrl,
          thumbnailUrl: lesInput.thumbnailUrl,
          transcript: lesInput.transcript,
          minWatchPercent: lesInput.minWatchPercent ?? 80,
          textContent: lesInput.textContent || '',
          htmlContent: safeHtml,
          interactiveData: lesInput.interactiveData,
          durationMinutes: lesInput.durationMinutes || 20,
          sortOrder: lesInput.sortOrder ?? nextOrder,
          isFreePreview: lesInput.isFreePreview ?? false,
          isPublished: lesInput.isPublished ?? true,
          status: lesInput.status ?? 'published',
          resources: lesInput.resources || [],
        };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { data: row, error } = await client
        .from('lessons')
        .upsert(
          {
            id: les.id,
            module_id: les.moduleId,
            course_id: les.courseId,
            title: les.title,
            description: les.description ?? null,
            content_type: les.contentType,
            video_url: les.videoUrl ?? null,
            video_provider: les.videoProvider ?? null,
            video_storage_path: les.videoStoragePath ?? null,
            video_sources: les.videoSources ?? [],
            captions_url: les.captionsUrl ?? null,
            thumbnail_url: les.thumbnailUrl ?? null,
            transcript: les.transcript ?? null,
            min_watch_percent: les.minWatchPercent ?? 80,
            text_content: les.textContent,
            html_content: les.htmlContent ?? null,
            interactive_data: les.interactiveData ?? {},
            duration_minutes: les.durationMinutes,
            sort_order: les.sortOrder,
            is_free_preview: les.isFreePreview,
            is_published: les.isPublished,
            status: les.status ?? 'published',
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      if (error || !row) return { ok: false, error: parseSupabaseError(error).userMessage };

      // Synchroniser les ressources attachées
      if (les.resources) {
        await client.from('lesson_resources').delete().eq('lesson_id', les.id);
        if (les.resources.length > 0) {
          await client.from('lesson_resources').insert(
            les.resources.map((res) => ({
              id: isUuid(res.id) ? res.id : makeId('res'),
              lesson_id: les.id,
              title: res.title,
              file_type: res.fileType,
              file_url: res.fileUrl,
              storage_path: res.storagePath ?? null,
              mime_type: res.mimeType ?? null,
              file_size_kb: res.fileSizeKb ?? null,
              is_downloadable: res.isDownloadable,
            }))
          );
        }
      }

      await refreshAllData('lesson-saved');
      return { ok: true, data: mapLessonRow(row as Record<string, unknown>, les.resources) };
    }

    setDb((prev) => ({
      ...prev,
      lessons: existing ? prev.lessons.map((l) => (l.id === existing.id ? les : l)) : [...prev.lessons, les],
    }));
    return { ok: true, data: les };
  };

  const reorderLessons: CpaContextValue['reorderLessons'] = async (moduleId, orderedLessonIds) => {
    const orderMap = new Map(orderedLessonIds.map((id, idx) => [id, idx + 1]));
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      for (const [id, sortOrder] of orderMap.entries()) {
        await client.from('lessons').update({ sort_order: sortOrder }).eq('id', id);
      }
      await refreshAllData('lessons-reordered');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.map((l) =>
        l.moduleId === moduleId && orderMap.has(l.id) ? { ...l, sortOrder: orderMap.get(l.id)! } : l
      ),
    }));
    return { ok: true };
  };

  const deleteLesson: CpaContextValue['deleteLesson'] = async (lessonId) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('lessons').delete().eq('id', lessonId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('lesson-deleted');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      lessons: prev.lessons.filter((l) => l.id !== lessonId),
    }));
    return { ok: true };
  };

  const uploadMediaAsset: CpaContextValue['uploadMediaAsset'] = async ({
    file,
    bucket,
    courseId,
    title,
  }) => {
    const uploadRes = await uploadAssetToBucket({
      bucket,
      file,
      folder: courseId || currentUser?.id || 'cpa',
    });
    if (!uploadRes.ok || !uploadRes.storagePath) {
      return { ok: false, error: uploadRes.error || 'Échec du téléversement.' };
    }

    const asset: MediaAsset = {
      id: makeId('media'),
      ownerProfileId: isUuid(currentUser?.id) ? currentUser?.id : undefined,
      courseId,
      bucketName: bucket,
      storagePath: uploadRes.storagePath,
      publicUrl: uploadRes.publicUrl,
      title: (title || file.name).trim(),
      assetType: inferAssetTypeFromFile(file),
      mimeType: uploadRes.mimeType,
      fileSizeBytes: uploadRes.fileSizeBytes,
      createdAt: new Date().toISOString(),
    };

    const client = getSupabaseClient();
    if (client && isBrowserOnline()) {
      const { data: row, error } = await client
        .from('media_assets')
        .insert({
          id: asset.id,
          owner_profile_id: asset.ownerProfileId ?? null,
          course_id: isUuid(courseId) ? courseId : null,
          bucket_name: asset.bucketName,
          storage_path: asset.storagePath,
          public_url: asset.publicUrl ?? null,
          title: asset.title,
          asset_type: asset.assetType,
          mime_type: asset.mimeType ?? null,
          file_size_bytes: asset.fileSizeBytes ?? null,
        })
        .select('*')
        .single();
      if (!error && row) {
        await refreshAllData('media-asset-uploaded');
        return { ok: true, data: mapMediaAssetRow(row as Record<string, unknown>) };
      }
    }

    setDb((prev) => ({
      ...prev,
      mediaAssets: [asset, ...prev.mediaAssets],
    }));
    return { ok: true, data: asset };
  };

  const deleteMediaAsset: CpaContextValue['deleteMediaAsset'] = async (assetId) => {
    const asset = db.mediaAssets.find((a) => a.id === assetId);
    if (!asset) return { ok: false, error: 'Média introuvable.' };

    await removeAssetFromBucket({
      bucket: asset.bucketName as StorageBucketName,
      storagePath: asset.storagePath,
    });

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('media_assets').delete().eq('id', assetId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('media-asset-deleted');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      mediaAssets: prev.mediaAssets.filter((a) => a.id !== assetId),
    }));
    return { ok: true };
  };

  const recordSessionAttendance: CpaContextValue['recordSessionAttendance'] = async (
    sessionId,
    attendanceDate,
    records
  ) => {
    const session = db.courseSessions.find((s) => s.id === sessionId);
    if (!session) return { ok: false, error: 'Session introuvable.' };
    const now = new Date().toISOString();

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { data: rpcRes, error: rpcErr } = await client.rpc('record_attendance_batch', {
        p_session_id: sessionId,
        p_attendance_date: attendanceDate,
        p_records: records,
      });
      if (!rpcErr && (rpcRes as { ok?: boolean } | null)?.ok) {
        await refreshAllData('attendance-recorded');
        return { ok: true };
      }
      const rows = records.map((r) => ({
        session_id: sessionId,
        course_id: session.courseId,
        student_id: r.studentId,
        attendance_date: attendanceDate,
        status: r.status,
        notes: r.notes?.trim() || null,
        recorded_by: isUuid(currentUser?.id) ? currentUser?.id : null,
      }));
      const { error } = await client
        .from('student_attendance')
        .upsert(rows, { onConflict: 'session_id,student_id,attendance_date' });
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('attendance-recorded');
      return { ok: true };
    }

    setDb((prev) => {
      const remaining = prev.studentAttendance.filter(
        (a) =>
          !(
            a.sessionId === sessionId &&
            a.attendanceDate === attendanceDate &&
            records.some((r) => r.studentId === a.studentId)
          )
      );
      const added = records.map((r) => ({
        id: makeId('attd'),
        sessionId,
        courseId: session.courseId,
        studentId: r.studentId,
        attendanceDate,
        status: r.status,
        notes: r.notes,
        recordedBy: currentUser?.email,
        updatedAt: now,
      }));
      return { ...prev, studentAttendance: [...added, ...remaining] };
    });
    return { ok: true };
  };

  const saveExam: CpaContextValue['saveExam'] = async (exam) => {
    const normalizedExam: Exam = {
      ...exam,
      id: isUuid(exam.id) ? exam.id : makeId('exam'),
      questions: exam.questions.map((q, idx) => ({
        ...q,
        id: isUuid(q.id) ? q.id : makeId('q'),
        sortOrder: q.sortOrder || idx + 1,
      })),
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error: exErr } = await client.from('exams').upsert(
        {
          id: normalizedExam.id,
          course_id: normalizedExam.courseId,
          module_id: normalizedExam.moduleId ?? null,
          title: normalizedExam.title,
          description: normalizedExam.description,
          duration_minutes: normalizedExam.durationMinutes,
          passing_score: normalizedExam.passingScore,
          max_attempts: normalizedExam.maxAttempts,
          available_from: normalizedExam.availableFrom || null,
          available_until: normalizedExam.availableUntil || null,
          shuffle_questions: Boolean(normalizedExam.shuffleQuestions),
          grading_mode: normalizedExam.gradingMode ?? 'mixed',
          results_published: normalizedExam.resultsPublished ?? true,
          is_published: normalizedExam.isPublished,
        },
        { onConflict: 'id' }
      );
      if (exErr) return { ok: false, error: parseSupabaseError(exErr).userMessage };

      const keptIds = normalizedExam.questions.map((q) => q.id);
      const { data: existingQs } = await client
        .from('questions')
        .select('id')
        .eq('exam_id', normalizedExam.id);
      const toDelete = (existingQs ?? [])
        .map((r) => String((r as { id: string }).id))
        .filter((id) => !keptIds.includes(id));
      if (toDelete.length > 0) {
        await client.from('questions').delete().in('id', toDelete);
      }

      if (normalizedExam.questions.length > 0) {
        const { error: qErr } = await client.from('questions').upsert(
          normalizedExam.questions.map((q) => ({
            id: q.id,
            exam_id: normalizedExam.id,
            question_type: q.questionType,
            prompt: q.prompt,
            options: q.options,
            correct_answers: q.correctAnswers,
            explanation: q.explanation ?? null,
            points: q.points,
            sort_order: q.sortOrder,
          })),
          { onConflict: 'id' }
        );
        if (qErr) return { ok: false, error: parseSupabaseError(qErr).userMessage };
      }

      await recordAuditRemote(client, 'EXAM_SAVED', 'exams', normalizedExam.id, {
        title: normalizedExam.title,
      });
      await refreshAllData('exam-saved');
      return { ok: true, data: normalizedExam };
    }

    setDb((prev) => {
      const exists = prev.exams.some((e) => e.id === normalizedExam.id);
      return {
        ...prev,
        exams: exists
          ? prev.exams.map((e) => (e.id === normalizedExam.id ? normalizedExam : e))
          : [...prev.exams, normalizedExam],
      };
    });
    return { ok: true, data: normalizedExam };
  };

  const deleteExam: CpaContextValue['deleteExam'] = async (examId) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('exams').delete().eq('id', examId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('exam-deleted');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      exams: prev.exams.filter((e) => e.id !== examId),
    }));
    return { ok: true };
  };

  const saveCategory: CpaContextValue['saveCategory'] = async (catInput) => {
    const existing = catInput.id ? db.categories.find((c) => c.id === catInput.id) : undefined;
    const cat: Category = {
      id: existing?.id ?? (isUuid(catInput.id) ? catInput.id! : makeId('cat')),
      name: catInput.name.trim(),
      slug: catInput.slug || slugify(catInput.name, 'categorie'),
      description: catInput.description ?? existing?.description ?? '',
      iconName: catInput.iconName ?? existing?.iconName ?? 'Layers',
      displayOrder: catInput.displayOrder ?? existing?.displayOrder ?? db.categories.length + 1,
      isActive: catInput.isActive ?? existing?.isActive ?? true,
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { data: row, error } = await client
        .from('categories')
        .upsert(
          {
            id: cat.id,
            name: cat.name,
            slug: cat.slug,
            description: cat.description,
            icon_name: cat.iconName,
            display_order: cat.displayOrder,
            is_active: cat.isActive,
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      if (error || !row) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'CATEGORY_SAVED', 'categories', cat.id, { name: cat.name });
      await refreshAllData('category-saved');
      return { ok: true, data: mapCategoryRow(row as Record<string, unknown>) };
    }

    setDb((prev) => ({
      ...prev,
      categories: existing
        ? prev.categories.map((c) => (c.id === cat.id ? cat : c))
        : [...prev.categories, cat],
    }));
    return { ok: true, data: cat };
  };

  const deleteCategory: CpaContextValue['deleteCategory'] = async (categoryId) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('categories').delete().eq('id', categoryId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'CATEGORY_DELETED', 'categories', categoryId);
      await refreshAllData('category-deleted');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c.id !== categoryId),
    }));
    return { ok: true };
  };

  const addStudentManual: CpaContextValue['addStudentManual'] = async (input) => {
    const email = input.email.trim().toLowerCase();
    if (db.students.some((s) => s.email.toLowerCase() === email)) {
      return { ok: false, error: 'Un étudiant avec cet e-mail existe déjà.' };
    }
    const now = new Date().toISOString();
    const studentId = makeId('stu');
    const studentCode = generateNextStudentCode(db.students.map((s) => s.studentCode));
    const student: Student = {
      id: studentId,
      studentCode,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      birthDate: '2000-01-01',
      phone: input.phone.trim(),
      email,
      address: '',
      city: input.city.trim(),
      country: 'Haïti',
      educationLevel: input.educationLevel,
      termsAcceptedAt: now,
      status: 'Inscrit',
      favorites: [],
      wishlist: [],
      createdAt: now,
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error: stErr } = await client.from('students').insert({
        id: studentId,
        student_code: studentCode,
        first_name: student.firstName,
        last_name: student.lastName,
        birth_date: student.birthDate,
        phone: student.phone,
        email: student.email,
        address: '',
        city: student.city,
        country: student.country,
        education_level: student.educationLevel,
        status: 'Inscrit',
        is_demo: false,
      });
      if (stErr) return { ok: false, error: parseSupabaseError(stErr).userMessage };

      if (input.courseId) {
        const course = db.courses.find((c) => c.id === input.courseId);
        if (course) {
          const sum = computeFinancialSummary({ course, paidAmount: 0 });
          const snap = createEnrollmentPriceSnapshot(course, sum);
          const { error: enrErr } = await client.from('enrollments').insert({
            id: makeId('enr'),
            student_id: studentId,
            course_id: course.id,
            status: 'Inscrit',
            access_granted: true,
            payment_plan: 'full',
            total_due: snap.totalDue,
            total_paid: 0,
            discount_amount: 0,
            scholarship_amount: 0,
            price_snapshot_normal: snap.priceSnapshotNormal ?? null,
            price_snapshot_promo: snap.priceSnapshotPromo ?? null,
            registration_fee_snapshot: snap.registrationFeeSnapshot ?? null,
            currency_snapshot: snap.currencySnapshot ?? course.currency,
            validated_by: isUuid(currentUser?.id) ? currentUser?.id : null,
            validated_at: now,
          });
          if (enrErr) return { ok: false, error: parseSupabaseError(enrErr).userMessage };
        }
      }

      await recordAuditRemote(client, 'STUDENT_ADDED_MANUAL', 'students', studentId, {
        studentCode,
        email,
      });
      await refreshAllData('student-added');
      return { ok: true, student };
    }

    setDb((prev) => ({
      ...prev,
      students: [student, ...prev.students],
    }));
    return { ok: true, student };
  };

  const updateStudentStatus: CpaContextValue['updateStudentStatus'] = async (studentId, status) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('students').update({ status }).eq('id', studentId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'STUDENT_STATUS_CHANGED', 'students', studentId, { status });
      if (status === 'Suspendu') {
        const target = db.students.find((s) => s.id === studentId);
        await recordSecurityRemote(
          client,
          target?.email ?? studentId,
          'account_suspended',
          '/super-admin',
          'Compte étudiant suspendu'
        );
      }
      await refreshAllData('student-status-updated');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === studentId ? { ...s, status } : s)),
    }));
    return { ok: true };
  };

  const assignCourseToStudent: CpaContextValue['assignCourseToStudent'] = async (
    studentId,
    courseId,
    grantAccessImmediately
  ) => {
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, error: 'Formation introuvable.' };
    if (db.enrollments.some((e) => e.studentId === studentId && e.courseId === courseId)) {
      return { ok: false, error: 'Cet étudiant est déjà inscrit à cette formation.' };
    }
    const sum = computeFinancialSummary({ course, paidAmount: 0 });
    const snap = createEnrollmentPriceSnapshot(course, sum);
    const now = new Date().toISOString();

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('enrollments').insert({
        id: makeId('enr'),
        student_id: studentId,
        course_id: courseId,
        status: grantAccessImmediately ? 'Actif' : 'En attente de paiement',
        access_granted: grantAccessImmediately,
        payment_plan: 'full',
        total_due: snap.totalDue,
        total_paid: 0,
        discount_amount: 0,
        scholarship_amount: 0,
        price_snapshot_normal: snap.priceSnapshotNormal ?? null,
        price_snapshot_promo: snap.priceSnapshotPromo ?? null,
        registration_fee_snapshot: snap.registrationFeeSnapshot ?? null,
        currency_snapshot: snap.currencySnapshot ?? course.currency,
        validated_by: grantAccessImmediately && isUuid(currentUser?.id) ? currentUser?.id : null,
        validated_at: grantAccessImmediately ? now : null,
      });
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'COURSE_ASSIGNED_TO_STUDENT', 'enrollments', studentId, {
        courseId,
        grantAccessImmediately,
      });
      await refreshAllData('course-assigned');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      enrollments: [
        {
          id: makeId('enr'),
          studentId,
          courseId,
          status: grantAccessImmediately ? 'Actif' : 'En attente de paiement',
          accessGranted: grantAccessImmediately,
          paymentPlan: 'full',
          ...snap,
          totalPaid: 0,
          enrolledAt: now,
        },
        ...prev.enrollments,
      ],
    }));
    return { ok: true };
  };

  const validateEnrollment: CpaContextValue['validateEnrollment'] = async (
    enrollmentId,
    grantAccess
  ) => {
    const now = new Date().toISOString();
    const target = db.enrollments.find((e) => e.id === enrollmentId);
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client
        .from('enrollments')
        .update({
          access_granted: grantAccess,
          status: grantAccess ? 'Actif' : 'En attente de paiement',
          validated_by: isUuid(currentUser?.id) ? currentUser?.id : null,
          validated_at: now,
        })
        .eq('id', enrollmentId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      if (target && grantAccess) {
        await client.from('students').update({ status: 'Actif' }).eq('id', target.studentId);
      }
      await recordAuditRemote(client, 'ENROLLMENT_VALIDATED', 'enrollments', enrollmentId, {
        grantAccess,
      });
      await refreshAllData('enrollment-validated');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      enrollments: prev.enrollments.map((e) =>
        e.id === enrollmentId
          ? {
              ...e,
              accessGranted: grantAccess,
              status: grantAccess ? 'Actif' : 'En attente de paiement',
              validatedBy: currentUser?.email,
              validatedAt: now,
            }
          : e
      ),
    }));
    return { ok: true };
  };

  const createInstructorAccount: CpaContextValue['createInstructorAccount'] = async (input) => {
    const email = input.email.trim().toLowerCase();
    const parts = input.fullName.trim().split(/\s+/);
    const client = getSupabaseClient();

    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Création impossible hors ligne.' };
      const ephemeral = createEphemeralAuthClient();
      if (!ephemeral) return { ok: false, error: 'Client Auth Supabase indisponible.' };

      const { data: authData, error: authErr } = await ephemeral.auth.signUp({
        email,
        password: input.password,
        options: {
          data: {
            first_name: parts[0] || input.fullName,
            last_name: parts.slice(1).join(' ') || 'Formateur',
            role_slug: 'instructor',
          },
        },
      });
      if (authErr || !authData.user) {
        return { ok: false, error: parseSupabaseError(authErr, 'Impossible de créer le compte formateur.').userMessage };
      }

      const { error: profErr } = await client.from('profiles').upsert({
        id: authData.user.id,
        email,
        first_name: parts[0] || input.fullName,
        last_name: parts.slice(1).join(' ') || 'Formateur',
        phone: input.phone,
        role_slug: 'instructor',
        is_active: true,
      });
      if (profErr) return { ok: false, error: parseSupabaseError(profErr).userMessage };

      const instId = makeId('inst');
      const { error: instErr } = await client.from('instructors').insert({
        id: instId,
        profile_id: authData.user.id,
        full_name: input.fullName.trim(),
        email,
        phone: input.phone,
        title: input.title,
        specialties: input.specialties,
        bio: input.bio,
        years_experience: input.yearsExperience,
        is_active: true,
      });
      if (instErr) return { ok: false, error: parseSupabaseError(instErr).userMessage };

      await recordAuditRemote(client, 'INSTRUCTOR_CREATED', 'instructors', instId, { email });
      await refreshAllData('instructor-created');
      return { ok: true };
    }

    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'Cet e-mail est déjà utilisé.' };
    }
    const hash = await hashPasswordSecure(input.password);
    const now = new Date().toISOString();
    const userId = makeId('u-inst');
    const instId = makeId('inst');
    setDb((prev) => ({
      ...prev,
      users: [
        {
          id: userId,
          email,
          passwordHash: hash,
          firstName: parts[0] || input.fullName,
          lastName: parts.slice(1).join(' ') || 'Formateur',
          phone: input.phone,
          role: 'instructor',
          isActive: true,
          mfaEnabled: false,
          createdAt: now,
        },
        ...prev.users,
      ],
      instructors: [
        {
          id: instId,
          userId,
          fullName: input.fullName.trim(),
          email,
          phone: input.phone,
          title: input.title,
          specialties: input.specialties,
          bio: input.bio,
          yearsExperience: input.yearsExperience,
          isActive: true,
        },
        ...prev.instructors,
      ],
    }));
    return { ok: true };
  };

  const assignInstructorToCourse: CpaContextValue['assignInstructorToCourse'] = async (
    courseId,
    instructorId
  ) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client
        .from('courses')
        .update({ primary_instructor_id: instructorId })
        .eq('id', courseId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'INSTRUCTOR_ASSIGNED', 'courses', courseId, { instructorId });
      await refreshAllData('instructor-assigned');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => (c.id === courseId ? { ...c, instructorId } : c)),
    }));
    return { ok: true };
  };

  const setPaymentUnderReview: CpaContextValue['setPaymentUnderReview'] = async (paymentId) => {
    const payment = db.payments.find((p) => p.id === paymentId);
    if (!payment) return { ok: false, error: 'Paiement introuvable.' };
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { data: rpcRes, error: rpcErr } = await client.rpc('confirm_payment_and_grant_access', {
        p_payment_id: paymentId,
        p_action: 'En vérification',
        p_reason: null,
      });
      if (!rpcErr && (rpcRes as { ok?: boolean } | null)?.ok) {
        await refreshAllData('payment-under-review');
        return { ok: true };
      }
      const { error } = await client
        .from('payments')
        .update({ status: 'En vérification' })
        .eq('id', paymentId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('payment-under-review');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      payments: prev.payments.map((p) =>
        p.id === paymentId ? { ...p, status: 'En vérification' } : p
      ),
    }));
    return { ok: true };
  };

  const validatePayment: CpaContextValue['validatePayment'] = async (paymentId) => {
    const payment = db.payments.find((p) => p.id === paymentId);
    if (!payment || payment.status === 'Validé') {
      return { ok: false, error: 'Paiement introuvable ou déjà validé.' };
    }
    const now = new Date().toISOString();
    const enrollment = db.enrollments.find((e) => e.id === payment.enrollmentId);
    const student = db.students.find((s) => s.id === payment.studentId);

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return {
          ok: false,
          error: 'Validation de paiement strictement bloquée hors ligne. Reconnectez-vous à Supabase.',
        };
      }
      const { data: rpcRes, error: rpcErr } = await client.rpc('confirm_payment_and_grant_access', {
        p_payment_id: paymentId,
        p_action: 'Validé',
        p_reason: null,
      });
      if (!rpcErr && (rpcRes as { ok?: boolean } | null)?.ok) {
        await refreshAllData('payment-validated');
        return { ok: true };
      }

      const { error: payErr } = await client
        .from('payments')
        .update({
          status: 'Validé',
          validated_by: isUuid(currentUser?.id) ? currentUser?.id : null,
          validated_at: now,
        })
        .eq('id', paymentId);
      if (payErr) return { ok: false, error: parseSupabaseError(payErr).userMessage };

      if (enrollment) {
        const nextPaid = enrollment.totalPaid + payment.amount;
        const { error: enrErr } = await client
          .from('enrollments')
          .update({
            total_paid: nextPaid,
            access_granted: true,
            status: 'Actif',
            validated_by: isUuid(currentUser?.id) ? currentUser?.id : null,
            validated_at: now,
          })
          .eq('id', enrollment.id);
        if (enrErr) return { ok: false, error: parseSupabaseError(enrErr).userMessage };
      }

      await client.from('students').update({ status: 'Actif' }).eq('id', payment.studentId);

      await client.from('notifications').insert({
        recipient_profile_id: isUuid(student?.userId) ? student?.userId : null,
        recipient_role: 'student',
        notif_type: 'payment_validated',
        title: `Paiement validé (${payment.reference})`,
        body: `Votre paiement de ${payment.amount} ${payment.currency} est validé. Accès au cours activé.`,
        channel: 'internal',
        is_read: false,
      });

      await recordAuditRemote(client, 'PAYMENT_VALIDATED', 'payments', paymentId, {
        amount: payment.amount,
        reference: payment.reference,
      });
      await refreshAllData('payment-validated');
      return { ok: true };
    }

    if (!isBrowserOnline()) {
      return { ok: false, error: 'Validation de paiement strictement bloquée hors ligne.' };
    }
    setDb((prev) => ({
      ...prev,
      payments: prev.payments.map((p) =>
        p.id === paymentId
          ? { ...p, status: 'Validé', validatedBy: currentUser?.email, validatedAt: now }
          : p
      ),
      enrollments: prev.enrollments.map((e) =>
        e.id === payment.enrollmentId
          ? {
              ...e,
              totalPaid: e.totalPaid + payment.amount,
              accessGranted: true,
              status: 'Actif',
              validatedBy: currentUser?.email,
              validatedAt: now,
            }
          : e
      ),
      learningEntitlements: prev.learningEntitlements.map((le) =>
        le.enrollmentId === payment.enrollmentId
          ? { ...le, isActive: true, grantedReason: `Paiement ${payment.reference} validé`, grantedAt: now }
          : le
      ),
      students: prev.students.map((s) =>
        s.id === payment.studentId ? { ...s, status: 'Actif' } : s
      ),
    }));
    return { ok: true };
  };

  const refusePayment: CpaContextValue['refusePayment'] = async (paymentId, reason) => {
    const payment = db.payments.find((p) => p.id === paymentId);
    const student = payment ? db.students.find((s) => s.id === payment.studentId) : undefined;
    const now = new Date().toISOString();

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client
        .from('payments')
        .update({
          status: 'Refusé',
          rejection_reason: reason,
          validated_by: isUuid(currentUser?.id) ? currentUser?.id : null,
          validated_at: now,
        })
        .eq('id', paymentId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };

      if (payment) {
        await client.from('notifications').insert({
          recipient_profile_id: isUuid(student?.userId) ? student?.userId : null,
          recipient_role: 'student',
          notif_type: 'payment_refused',
          title: `Paiement refusé (${payment.reference})`,
          body: `Motif : ${reason}`,
          channel: 'internal',
          is_read: false,
        });
      }
      await recordAuditRemote(client, 'PAYMENT_REFUSED', 'payments', paymentId, { reason });
      await refreshAllData('payment-refused');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      payments: prev.payments.map((p) =>
        p.id === paymentId ? { ...p, status: 'Refusé', rejectionReason: reason, validatedAt: now } : p
      ),
    }));
    return { ok: true };
  };

  const refundPayment: CpaContextValue['refundPayment'] = async (paymentId) => {
    const payment = db.payments.find((p) => p.id === paymentId);
    if (!payment || payment.status !== 'Validé') {
      return { ok: false, error: 'Seul un paiement validé peut être remboursé.' };
    }
    const enrollment = db.enrollments.find((e) => e.id === payment.enrollmentId);
    const now = new Date().toISOString();

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client
        .from('payments')
        .update({ status: 'Remboursé', validated_at: now })
        .eq('id', paymentId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      if (enrollment) {
        await client
          .from('enrollments')
          .update({ total_paid: Math.max(0, enrollment.totalPaid - payment.amount) })
          .eq('id', enrollment.id);
      }
      await recordAuditRemote(client, 'PAYMENT_REFUNDED', 'payments', paymentId, {
        amount: payment.amount,
      });
      await refreshAllData('payment-refunded');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      payments: prev.payments.map((p) =>
        p.id === paymentId ? { ...p, status: 'Remboursé', validatedAt: now } : p
      ),
      enrollments: prev.enrollments.map((e) =>
        e.id === payment.enrollmentId
          ? { ...e, totalPaid: Math.max(0, e.totalPaid - payment.amount) }
          : e
      ),
    }));
    return { ok: true };
  };

  const saveInstallmentsForEnrollment: CpaContextValue['saveInstallmentsForEnrollment'] = async (
    enrollmentId,
    items
  ) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      await client.from('installments').delete().eq('enrollment_id', enrollmentId);
      if (items.length > 0) {
        const { error } = await client.from('installments').insert(
          items.map((item) => ({
            enrollment_id: enrollmentId,
            installment_number: item.installmentNumber,
            amount_due: item.amountDue,
            amount_paid: 0,
            due_date: item.dueDate,
            status: item.status ?? 'pending',
          }))
        );
        if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      }
      await refreshAllData('installments-saved');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      installments: [
        ...prev.installments.filter((i) => i.enrollmentId !== enrollmentId),
        ...items.map((item) => ({
          id: makeId('instm'),
          enrollmentId,
          installmentNumber: item.installmentNumber,
          amountDue: item.amountDue,
          amountPaid: 0,
          dueDate: item.dueDate,
          status: item.status ?? ('pending' as const),
        })),
      ],
    }));
    return { ok: true };
  };

  const savePaymentMethod: CpaContextValue['savePaymentMethod'] = async (method) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('payment_methods').upsert(
        {
          code: method.code,
          name: method.name,
          instructions: method.instructions,
          account_number: method.accountNumber,
          is_automated: method.isAutomated,
          is_enabled: method.isEnabled,
        },
        { onConflict: 'code' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'PAYMENT_METHOD_UPDATED', 'payment_methods', method.code, {
        enabled: method.isEnabled,
      });
      await refreshAllData('payment-method-saved');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.map((m) => (m.code === method.code ? method : m)),
    }));
    return { ok: true };
  };

  const saveDiscountCode: CpaContextValue['saveDiscountCode'] = async (disc) => {
    const discId = isUuid(disc.id) ? disc.id! : makeId('disc');
    const codeUpper = disc.code.trim().toUpperCase();
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('discounts').upsert(
        {
          id: discId,
          code: codeUpper,
          description: disc.description,
          discount_type: disc.discountType,
          value: disc.value,
          course_id: disc.courseId || null,
          max_uses: disc.maxUses ?? null,
          is_active: disc.isActive,
        },
        { onConflict: 'id' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'DISCOUNT_SAVED', 'discounts', codeUpper);
      await refreshAllData('discount-saved');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      discounts: disc.id
        ? prev.discounts.map((d) => (d.id === disc.id ? { ...d, ...disc, code: codeUpper } : d))
        : [{ ...disc, id: discId, code: codeUpper, usesCount: 0 }, ...prev.discounts],
    }));
    return { ok: true };
  };

  const grantScholarship: CpaContextValue['grantScholarship'] = async (input) => {
    const now = new Date().toISOString();
    const sch: Scholarship = {
      id: makeId('sch'),
      studentId: input.studentId,
      courseId: input.courseId,
      title: input.title,
      coverageType: input.coverageType,
      coverageValue: input.coverageValue,
      approvedBy: currentUser?.email ?? 'super_admin',
      status: 'active',
      notes: input.notes,
      createdAt: now,
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('scholarships').insert({
        id: sch.id,
        student_id: sch.studentId,
        course_id: sch.courseId || null,
        title: sch.title,
        coverage_type: sch.coverageType,
        coverage_value: sch.coverageValue,
        approved_by: isUuid(currentUser?.id) ? currentUser?.id : null,
        status: 'active',
        notes: sch.notes ?? null,
      });
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };

      const targetEnrollments = db.enrollments.filter(
        (e) => e.studentId === input.studentId && (!input.courseId || e.courseId === input.courseId)
      );
      for (const e of targetEnrollments) {
        const credit =
          input.coverageType === 'full_exemption'
            ? e.totalDue
            : input.coverageType === 'percentage'
              ? Math.round((e.totalDue * input.coverageValue) / 100)
              : input.coverageValue;
        await client
          .from('enrollments')
          .update({
            scholarship_amount: Math.min(e.totalDue, credit),
            access_granted: input.coverageType === 'full_exemption' ? true : e.accessGranted,
            status: input.coverageType === 'full_exemption' ? 'Actif' : e.status,
          })
          .eq('id', e.id);
      }

      await recordAuditRemote(client, 'SCHOLARSHIP_GRANTED', 'scholarships', sch.id, {
        studentId: input.studentId,
        title: input.title,
      });
      await refreshAllData('scholarship-granted');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      scholarships: [sch, ...prev.scholarships],
      enrollments: prev.enrollments.map((e) => {
        if (e.studentId !== input.studentId) return e;
        if (input.courseId && e.courseId !== input.courseId) return e;
        const credit =
          input.coverageType === 'full_exemption'
            ? e.totalDue
            : input.coverageType === 'percentage'
              ? Math.round((e.totalDue * input.coverageValue) / 100)
              : input.coverageValue;
        return {
          ...e,
          scholarshipAmount: Math.min(e.totalDue, credit),
          accessGranted: input.coverageType === 'full_exemption' ? true : e.accessGranted,
          status: input.coverageType === 'full_exemption' ? 'Actif' : e.status,
        };
      }),
    }));
    return { ok: true };
  };

  const issueCertificate: CpaContextValue['issueCertificate'] = async (
    studentId,
    courseId,
    manualOverride
  ) => {
    const student = db.students.find((s) => s.id === studentId);
    const course = db.courses.find((c) => c.id === courseId);
    const enrollment = db.enrollments.find((e) => e.studentId === studentId && e.courseId === courseId);
    if (!student || !course || !enrollment) {
      return { ok: false, error: 'Dossier étudiant / formation introuvable.' };
    }
    const existing = db.certificates.find(
      (c) => c.studentId === studentId && c.courseId === courseId && c.status === 'valid'
    );
    if (existing) {
      return { ok: true, certificate: existing };
    }

    const prog = computeCourseProgress({
      courseId,
      studentId,
      modules: db.modules,
      lessons: db.lessons,
      progressRecords: db.lessonProgress,
      exams: db.exams,
      attempts: db.examAttempts,
    });

    if (!manualOverride) {
      const check = checkCertificateEligibility({
        course,
        enrollment,
        progressPercentage: prog.percentage,
        passedAllPublishedExams: prog.passedAllPublishedExams,
      });
      if (!check.eligible) {
        return { ok: false, error: check.reasons.join(' ') };
      }
    }

    const nowDate = new Date().toISOString().slice(0, 10);
    const cert: Certificate = {
      id: makeId('cert'),
      certificateNumber: `CPA-CERT-${new Date().getFullYear()}-${Math.random()
        .toString(36)
        .slice(2, 8)
        .toUpperCase()}`,
      verificationHash: crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase(),
      studentId,
      courseId,
      studentFullName: `${student.firstName} ${student.lastName}`,
      courseTitle: course.title,
      durationLabel: course.durationLabel,
      finalScore: prog.averageExamScore ?? course.passingScore,
      issuedAt: nowDate,
      authorizedSignatory: db.siteSettings.certificateSignatory,
      issuanceMode: manualOverride ? 'manual' : 'automatic',
      issuedBy: currentUser?.email,
      status: 'valid',
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Délivrance impossible hors ligne.' };
      const { error } = await client.from('certificates').insert({
        id: cert.id,
        certificate_number: cert.certificateNumber,
        verification_hash: cert.verificationHash,
        student_id: cert.studentId,
        course_id: cert.courseId,
        student_full_name: cert.studentFullName,
        course_title: cert.courseTitle,
        duration_label: cert.durationLabel,
        final_score: cert.finalScore,
        issued_at: cert.issuedAt,
        authorized_signatory: cert.authorizedSignatory,
        issuance_mode: cert.issuanceMode,
        issued_by: isUuid(currentUser?.id) ? currentUser?.id : null,
        status: 'valid',
      });
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };

      await client.from('enrollments').update({ status: 'Diplômé' }).eq('id', enrollment.id);
      await client.from('students').update({ status: 'Diplômé' }).eq('id', studentId);
      await client.from('notifications').insert({
        recipient_profile_id: isUuid(student.userId) ? student.userId : null,
        recipient_role: 'student',
        notif_type: 'certificate_issued',
        title: `Certificat délivré (${cert.certificateNumber})`,
        body: `Votre certificat pour "${course.title}" est disponible et vérifiable par QR code.`,
        channel: 'internal',
        is_read: false,
      });

      await recordAuditRemote(client, 'CERTIFICATE_ISSUED', 'certificates', cert.id, {
        certificateNumber: cert.certificateNumber,
        manualOverride,
      });
      await refreshAllData('certificate-issued');
      return { ok: true, certificate: cert };
    }

    setDb((prev) => ({
      ...prev,
      certificates: [cert, ...prev.certificates],
      enrollments: prev.enrollments.map((e) =>
        e.id === enrollment.id ? { ...e, status: 'Diplômé' } : e
      ),
      students: prev.students.map((s) => (s.id === studentId ? { ...s, status: 'Diplômé' } : s)),
    }));
    return { ok: true, certificate: cert };
  };

  const revokeCertificate: CpaContextValue['revokeCertificate'] = async (certificateId) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client
        .from('certificates')
        .update({ status: 'revoked' })
        .eq('id', certificateId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'CERTIFICATE_REVOKED', 'certificates', certificateId);
      await refreshAllData('certificate-revoked');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      certificates: prev.certificates.map((c) =>
        c.id === certificateId ? { ...c, status: 'revoked' } : c
      ),
    }));
    return { ok: true };
  };

  const saveTestimonial: CpaContextValue['saveTestimonial'] = async (t) => {
    const id = isUuid(t.id) ? t.id! : makeId('test');
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('testimonials').upsert(
        {
          id,
          author_name: t.authorName,
          author_role: t.authorRole,
          course_title: t.courseTitle,
          quote: t.quote,
          outcome_summary: t.outcomeSummary,
          status: t.status,
          is_demo: Boolean(t.isDemo),
        },
        { onConflict: 'id' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('testimonial-saved');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      testimonials: t.id
        ? prev.testimonials.map((item) => (item.id === t.id ? { ...item, ...t } : item))
        : [{ ...t, id, createdAt: new Date().toISOString() }, ...prev.testimonials],
    }));
    return { ok: true };
  };

  const setTestimonialStatus: CpaContextValue['setTestimonialStatus'] = async (id, status) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('testimonials').update({ status }).eq('id', id);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('testimonial-status-updated');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      testimonials: prev.testimonials.map((t) => (t.id === id ? { ...t, status } : t)),
    }));
    return { ok: true };
  };

  const saveNews: CpaContextValue['saveNews'] = async (n) => {
    const id = isUuid(n.id) ? n.id! : makeId('news');
    const slug = n.slug || slugify(n.title, 'actualite');
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('news').upsert(
        {
          id,
          title: n.title,
          slug,
          excerpt: n.excerpt,
          body: n.body,
          category: n.category,
          is_published: n.isPublished,
          published_at: n.publishedAt || new Date().toISOString(),
          is_demo: Boolean(n.isDemo),
        },
        { onConflict: 'id' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('news-saved');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      news: n.id
        ? prev.news.map((item) => (item.id === n.id ? { ...item, ...n, slug } : item))
        : [{ ...n, id, slug }, ...prev.news],
    }));
    return { ok: true };
  };

  const saveFaq: CpaContextValue['saveFaq'] = async (f) => {
    const id = isUuid(f.id) ? f.id! : makeId('faq');
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('faqs').upsert(
        {
          id,
          question: f.question,
          answer: f.answer,
          display_order: f.displayOrder,
          is_published: f.isPublished,
        },
        { onConflict: 'id' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('faq-saved');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      faqs: f.id ? prev.faqs.map((item) => (item.id === f.id ? { ...item, ...f } : item)) : [...prev.faqs, { ...f, id }],
    }));
    return { ok: true };
  };

  const sendAnnouncement: CpaContextValue['sendAnnouncement'] = async ({
    title,
    body,
    targetRole,
  }) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('notifications').insert({
        recipient_role: targetRole,
        notif_type: 'announcement',
        title,
        body,
        channel: 'internal',
        is_read: false,
      });
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'ANNOUNCEMENT_SENT', 'notifications', undefined, {
        title,
        targetRole,
      });
      await refreshAllData('announcement-sent');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      notifications: [
        {
          id: makeId('notif'),
          recipientRole: targetRole,
          notifType: 'announcement',
          title,
          body,
          channel: 'internal',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
        ...prev.notifications,
      ],
    }));
    return { ok: true };
  };

  const publishTargetedAnnouncement: CpaContextValue['publishTargetedAnnouncement'] = async ({
    title,
    content,
    targetAudience,
    courseId,
    sessionId,
    expiresAt,
  }) => {
    const now = new Date().toISOString();
    const id = makeId('ann');
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('announcements').insert({
        id,
        title: title.trim(),
        content: content.trim(),
        target_audience: targetAudience,
        course_id: isUuid(courseId) ? courseId : null,
        session_id: isUuid(sessionId) ? sessionId : null,
        expires_at: expiresAt || null,
        created_by: isUuid(currentUser?.id) ? currentUser?.id : null,
        is_published: true,
      });
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('targeted-announcement-published');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      announcements: [
        {
          id,
          title: title.trim(),
          content: content.trim(),
          targetAudience,
          courseId,
          sessionId,
          expiresAt,
          createdBy: currentUser?.email,
          isPublished: true,
          createdAt: now,
        },
        ...prev.announcements,
      ],
    }));
    return { ok: true };
  };

  const saveNotificationTemplate: CpaContextValue['saveNotificationTemplate'] = async (tpl) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('notification_templates').upsert(
        {
          id: isUuid(tpl.id) ? tpl.id : makeId('tpl'),
          code: tpl.code,
          title: tpl.title,
          subject: tpl.subject,
          body_template: tpl.bodyTemplate,
          channel: tpl.channel,
          is_active: tpl.isActive,
        },
        { onConflict: 'code' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('template-saved');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      notificationTemplates: prev.notificationTemplates.map((t) => (t.id === tpl.id ? tpl : t)),
    }));
    return { ok: true };
  };

  const replySupportMessage: CpaContextValue['replySupportMessage'] = async (msgId, replyText) => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client
        .from('support_messages')
        .update({
          status: 'resolved',
          reply_text: replyText,
          replied_by: isUuid(currentUser?.id) ? currentUser?.id : null,
        })
        .eq('id', msgId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await refreshAllData('support-replied');
      return { ok: true };
    }
    setDb((prev) => ({
      ...prev,
      supportMessages: prev.supportMessages.map((m) =>
        m.id === msgId ? { ...m, status: 'resolved', replyText, repliedBy: currentUser?.email } : m
      ),
    }));
    return { ok: true };
  };

  const createAdminUser: CpaContextValue['createAdminUser'] = async (input) => {
    if (input.role === 'super_admin') {
      return { ok: false, error: 'La création d’un nouveau compte Super Administrateur n’est pas autorisée.' };
    }
    const email = input.email.trim().toLowerCase();
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const ephemeral = createEphemeralAuthClient();
      if (!ephemeral) return { ok: false, error: 'Client Auth Supabase indisponible.' };

      const { data: authData, error: authErr } = await ephemeral.auth.signUp({
        email,
        password: input.password,
        options: {
          data: {
            first_name: input.firstName.trim(),
            last_name: input.lastName.trim(),
            role_slug: 'admin',
          },
        },
      });
      if (authErr || !authData.user) {
        return { ok: false, error: parseSupabaseError(authErr, 'Impossible de créer le compte administrateur.').userMessage };
      }

      const { error: profErr } = await client.from('profiles').upsert({
        id: authData.user.id,
        email,
        first_name: input.firstName.trim(),
        last_name: input.lastName.trim(),
        role_slug: 'admin',
        is_active: true,
      });
      if (profErr) return { ok: false, error: parseSupabaseError(profErr).userMessage };

      await recordAuditRemote(client, 'ADMIN_USER_CREATED', 'users', authData.user.id, {
        email,
        role: 'admin',
      });
      await refreshAllData('admin-created');
      return { ok: true };
    }

    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'Un compte existe déjà avec cet e-mail.' };
    }
    const hash = await hashPasswordSecure(input.password);
    const id = makeId('adm');
    setDb((prev) => ({
      ...prev,
      users: [
        {
          id,
          email,
          passwordHash: hash,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          role: 'admin',
          isActive: true,
          mfaEnabled: false,
          createdAt: new Date().toISOString(),
        },
        ...prev.users,
      ],
    }));
    return { ok: true };
  };

  const updateUserRoleAndStatus: CpaContextValue['updateUserRoleAndStatus'] = async (
    userId,
    role,
    isActive
  ) => {
    const targetUser = db.users.find((u) => u.id === userId);
    if (targetUser?.role === 'super_admin' || role === 'super_admin') {
      return { ok: false, error: 'Le compte Super Administrateur ne peut pas être rétrogradé ni désactivé.' };
    }

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Modification des rôles strictement bloquée hors ligne.' };
      }
      const { error } = await client
        .from('profiles')
        .update({ role_slug: role, is_active: isActive })
        .eq('id', userId);
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };

      await recordAuditRemote(client, 'USER_ROLE_OR_STATUS_UPDATED', 'users', userId, {
        role,
        isActive,
      });
      await recordSecurityRemote(
        client,
        targetUser?.email ?? userId,
        'role_changed',
        '/super-admin',
        `Nouveau rôle: ${role}, Actif: ${isActive}`,
        userId
      );
      await refreshAllData('user-role-updated');
      return { ok: true };
    }

    if (!isBrowserOnline()) return { ok: false, error: 'Modification des rôles bloquée hors ligne.' };
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, role, isActive } : u)),
    }));
    return { ok: true };
  };

  const toggleRolePermission: CpaContextValue['toggleRolePermission'] = async (
    roleSlug,
    permissionCode
  ) => {
    if (roleSlug === 'super_admin') {
      return { ok: false, error: 'Les autorisations du Super Administrateur sont immuables.' };
    }
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) {
        return { ok: false, error: 'Modification RBAC strictement bloquée hors ligne.' };
      }
      const [{ data: roleRow }, { data: permRow }] = await Promise.all([
        client.from('roles').select('id').eq('slug', roleSlug).maybeSingle(),
        client.from('permissions').select('id').eq('code', permissionCode).maybeSingle(),
      ]);
      if (!roleRow || !permRow) {
        return { ok: false, error: 'Rôle ou permission introuvable dans Supabase.' };
      }
      const roleId = String((roleRow as { id: string }).id);
      const permId = String((permRow as { id: string }).id);

      const { data: existing } = await client
        .from('role_permissions')
        .select('id')
        .eq('role_id', roleId)
        .eq('permission_id', permId)
        .maybeSingle();

      if (existing) {
        const { error } = await client.from('role_permissions').delete().eq('id', (existing as { id: string }).id);
        if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      } else {
        const { error } = await client.from('role_permissions').insert({
          role_id: roleId,
          permission_id: permId,
          granted_by: isUuid(currentUser?.id) ? currentUser?.id : null,
        });
        if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      }

      await recordAuditRemote(client, 'RBAC_PERMISSION_TOGGLED', 'roles', roleSlug, {
        permissionCode,
      });
      await refreshAllData('rbac-toggled');
      return { ok: true };
    }

    if (!isBrowserOnline()) return { ok: false, error: 'Modification RBAC bloquée hors ligne.' };
    setDb((prev) => ({
      ...prev,
      roles: prev.roles.map((r) => {
        if (r.slug !== roleSlug) return r;
        const has = r.permissions.includes(permissionCode);
        return {
          ...r,
          permissions: has
            ? r.permissions.filter((p) => p !== permissionCode)
            : [...r.permissions, permissionCode],
        };
      }),
    }));
    return { ok: true };
  };

  const saveSiteSettings: CpaContextValue['saveSiteSettings'] = async (settings) => {
    const cleanSettings: SiteSettings = {
      ...settings,
      address: settings.address.trim(),
      mapUrl: settings.mapUrl?.trim() ?? '',
      phone: settings.phone.trim(),
      secondaryPhone: settings.secondaryPhone?.trim() ?? '',
      email: settings.email.trim(),
    };

    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      const { error } = await client.from('site_settings').upsert(
        {
          id: 1,
          institution_name: cleanSettings.institutionName,
          short_name: cleanSettings.shortName,
          slogan: cleanSettings.slogan,
          hero_title: cleanSettings.heroTitle,
          hero_subtitle: cleanSettings.heroSubtitle,
          hero_banner_text: cleanSettings.heroBannerText,
          about_text: cleanSettings.aboutText,
          address: cleanSettings.address,
          map_url: cleanSettings.mapUrl ?? '',
          phone: cleanSettings.phone,
          secondary_phone: cleanSettings.secondaryPhone ?? '',
          email: cleanSettings.email,
          default_currency: cleanSettings.defaultCurrency,
          timezone: cleanSettings.timezone,
          social_links: cleanSettings.socialLinks,
          legal_mentions: cleanSettings.legalMentions,
          privacy_policy: cleanSettings.privacyPolicy,
          terms_of_service: cleanSettings.termsOfService,
          certificate_signatory: cleanSettings.certificateSignatory,
          auto_approve_enrollments: cleanSettings.autoApproveEnrollments,
          require_mfa_for_admins: cleanSettings.requireMfaForAdmins,
          newsletter_enabled: cleanSettings.newsletterEnabled,
        },
        { onConflict: 'id' }
      );
      if (error) return { ok: false, error: parseSupabaseError(error).userMessage };
      await recordAuditRemote(client, 'SITE_SETTINGS_UPDATED', 'site_settings', '1');
      await refreshAllData('site-settings-saved');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      siteSettings: cleanSettings,
    }));
    return { ok: true };
  };

  const purgeDemoData: CpaContextValue['purgeDemoData'] = async () => {
    const client = getSupabaseClient();
    if (client) {
      if (!isBrowserOnline()) return { ok: false, error: 'Action bloquée hors ligne.' };
      await Promise.all([
        client.from('courses').delete().eq('is_demo', true),
        client.from('students').delete().eq('is_demo', true),
        client.from('testimonials').delete().eq('is_demo', true),
        client.from('news').delete().eq('is_demo', true),
      ]);
      await recordAuditRemote(client, 'DEMO_DATA_PURGED', 'platform');
      await refreshAllData('demo-purged');
      return { ok: true };
    }

    setDb((prev) => ({
      ...prev,
      users: prev.users.filter((u) => !u.isDemo),
      instructors: prev.instructors.filter((i) => !i.isDemo),
      courses: prev.courses.filter((c) => !c.isDemo),
      students: prev.students.filter((s) => !s.isDemo),
      payments: prev.payments.filter((p) => !p.isDemo),
      certificates: prev.certificates.filter((c) => !c.isDemo),
      testimonials: prev.testimonials.filter((t) => !t.isDemo),
      news: prev.news.filter((n) => !n.isDemo),
      auditLogs: [makeAudit('DEMO_DATA_PURGED', 'platform'), ...prev.auditLogs],
    }));
    return { ok: true };
  };

  return (
    <CpaContext.Provider
      value={{
        db,
        currentUser,
        currentStudent,
        currentInstructor,
        sessionMfaVerified: session.mfaVerified,
        hasSuperAdminAccount,
        supabaseConnected: isSupabaseConfigured,
        supabaseProjectRef,
        isInitialLoading,
        syncStatus,
        lastSyncedAt,
        lastSyncError,
        realtimeConnected,
        pendingOfflineCount: offlineQueue.length,
        legacyLocalSummary,
        isPasswordRecoveryMode,
        hasPerm,
        refreshAllData,
        runSupabaseDiagnostics,
        migrateLegacyLocalDataToSupabase,
        dismissLegacyLocalData,
        loginPublic,
        loginSuperAdmin,
        bootstrapSuperAdmin,
        requestPasswordReset,
        completePasswordRecovery,
        logout,
        logUnauthorizedAccess,
        registerStudentAndEnroll,
        enrollExistingStudent,
        submitPayment,
        toggleFavoriteCourse,
        toggleWishlistCourse,
        updateStudentProfile,
        markNotificationRead,
        markLessonComplete,
        updateVideoProgress,
        saveLessonNotes,
        submitExamAttempt,
        gradeExamAttemptManual,
        submitContactMessage,
        subscribeNewsletter,
        saveCourse,
        updateCourseStatus,
        submitCourseForReview,
        reviewCourseSubmission,
        saveCourseModalities,
        saveCourseSession,
        deleteCourseSession,
        assignInstructorToSession,
        unassignInstructorFromSession,
        archiveCourse,
        saveModule,
        reorderModules,
        deleteModule,
        saveLesson,
        reorderLessons,
        deleteLesson,
        uploadMediaAsset,
        deleteMediaAsset,
        recordSessionAttendance,
        saveExam,
        deleteExam,
        saveCategory,
        deleteCategory,
        addStudentManual,
        updateStudentStatus,
        assignCourseToStudent,
        validateEnrollment,
        createInstructorAccount,
        assignInstructorToCourse,
        setPaymentUnderReview,
        validatePayment,
        refusePayment,
        refundPayment,
        saveInstallmentsForEnrollment,
        savePaymentMethod,
        saveDiscountCode,
        grantScholarship,
        issueCertificate,
        revokeCertificate,
        saveTestimonial,
        setTestimonialStatus,
        saveNews,
        saveFaq,
        sendAnnouncement,
        publishTargetedAnnouncement,
        saveNotificationTemplate,
        replySupportMessage,
        createAdminUser,
        updateUserRoleAndStatus,
        toggleRolePermission,
        saveSiteSettings,
        purgeDemoData,
      }}
    >
      {children}
    </CpaContext.Provider>
  );
};

export function useCpa(): CpaContextValue {
  const ctx = useContext(CpaContext);
  if (!ctx) throw new Error('useCpa doit être utilisé à l’intérieur de CpaProvider');
  return ctx;
}
