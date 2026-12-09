import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AuditLog,
  Category,
  Certificate,
  Course,
  CourseModule,
  CpaDatabaseState,
  DiscountCode,
  Enrollment,
  Exam,
  FaqItem,
  Instructor,
  Lesson,
  NewsItem,
  NotificationTemplate,
  Payment,
  PaymentMethodCode,
  PaymentMethodConfig,
  Scholarship,
  SiteSettings,
  Student,
  StudentStatus,
  Testimonial,
  UserAccount,
  UserRole,
} from '../types/cpa';
import {
  checkCertificateEligibility,
  computeCourseProgress,
  computeFinancialSummary,
  generateNextStudentCode,
  gradeExamSubmission,
  roleHasPermission,
} from './domainRules';
import { createInitialCpaState } from './seedData';
import { getSupabaseClient, hashPasswordSecure, isSupabaseConfigured } from './supabaseClient';

const STORAGE_KEY = 'cpa_platform_8_db_v1';
const SESSION_KEY = 'cpa_platform_8_session_v1';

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
  isPasswordRecoveryMode: boolean;
  hasPerm: (permissionCode: string) => boolean;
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
  }) => Promise<{ ok: boolean; error?: string; studentCode?: string }>;
  enrollExistingStudent: (input: {
    courseId: string;
    paymentPlan: 'full' | 'installments';
    discountCode?: string;
  }) => { ok: boolean; error?: string; enrollmentId?: string };
  submitPayment: (input: {
    studentId: string;
    courseId: string;
    enrollmentId: string;
    amount: number;
    paymentMethodCode: PaymentMethodCode;
    transactionRef: string;
    paymentKind: 'registration' | 'tuition' | 'installment' | 'deposit';
    proofName?: string;
  }) => { ok: boolean; error?: string; payment?: Payment };
  toggleFavoriteCourse: (courseId: string) => void;
  toggleWishlistCourse: (courseId: string) => void;
  updateStudentProfile: (updates: Partial<Pick<Student, 'firstName' | 'lastName' | 'phone' | 'address' | 'city' | 'country'>> & { newPassword?: string }) => Promise<{ ok: boolean; error?: string }>;
  markNotificationRead: (notifId: string) => void;
  // LMS & Exams
  markLessonComplete: (courseId: string, lessonId: string, completed: boolean) => void;
  saveLessonNotes: (courseId: string, lessonId: string, notes: string) => void;
  submitExamAttempt: (examId: string, courseId: string, responses: Record<string, string[]>) => { ok: boolean; error?: string };
  gradeExamAttemptManual: (
    attemptId: string,
    questionPoints: Record<string, number>,
    questionComments: Record<string, string>,
    feedback: string
  ) => void;
  // Content & Contact
  submitContactMessage: (input: { senderName: string; senderEmail: string; subject: string; message: string }) => void;
  subscribeNewsletter: (email: string) => { ok: boolean; message: string };
  // Super Admin & Instructor CRUD
  saveCourse: (course: Partial<Course> & { id?: string }) => Course;
  archiveCourse: (courseId: string) => void;
  saveModule: (mod: Partial<CourseModule> & { courseId: string }) => void;
  saveLesson: (les: Partial<Lesson> & { moduleId: string; courseId: string }) => void;
  saveExam: (exam: Exam) => void;
  saveCategory: (cat: Partial<Category> & { name: string }) => void;
  deleteCategory: (categoryId: string) => void;
  addStudentManual: (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    city: string;
    educationLevel: string;
    courseId?: string;
  }) => { ok: boolean; student?: Student; error?: string };
  updateStudentStatus: (studentId: string, status: StudentStatus) => void;
  assignCourseToStudent: (studentId: string, courseId: string, grantAccessImmediately: boolean) => void;
  validateEnrollment: (enrollmentId: string, grantAccess: boolean) => void;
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
  assignInstructorToCourse: (courseId: string, instructorId: string) => void;
  validatePayment: (paymentId: string) => void;
  refusePayment: (paymentId: string, reason: string) => void;
  refundPayment: (paymentId: string) => void;
  savePaymentMethod: (method: PaymentMethodConfig) => void;
  saveDiscountCode: (discount: Omit<DiscountCode, 'id' | 'usesCount'> & { id?: string }) => void;
  grantScholarship: (input: {
    studentId: string;
    courseId?: string;
    title: string;
    coverageType: Scholarship['coverageType'];
    coverageValue: number;
    notes?: string;
  }) => void;
  issueCertificate: (studentId: string, courseId: string, manualOverride: boolean) => { ok: boolean; error?: string; certificate?: Certificate };
  revokeCertificate: (certificateId: string) => void;
  saveTestimonial: (t: Omit<Testimonial, 'id' | 'createdAt'> & { id?: string }) => void;
  setTestimonialStatus: (id: string, status: Testimonial['status']) => void;
  saveNews: (n: Omit<NewsItem, 'id'> & { id?: string }) => void;
  saveFaq: (f: Omit<FaqItem, 'id'> & { id?: string }) => void;
  sendAnnouncement: (input: { title: string; body: string; targetRole: UserRole | 'all' }) => void;
  saveNotificationTemplate: (tpl: NotificationTemplate) => void;
  replySupportMessage: (msgId: string, replyText: string) => void;
  createAdminUser: (input: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role: 'admin' | 'super_admin';
  }) => Promise<{ ok: boolean; error?: string }>;
  updateUserRoleAndStatus: (userId: string, role: UserRole, isActive: boolean) => void;
  toggleRolePermission: (roleSlug: UserRole, permissionCode: string) => void;
  saveSiteSettings: (settings: SiteSettings) => void;
  purgeDemoData: () => void;
}

const CpaContext = createContext<CpaContextValue | null>(null);

const LEGACY_DEMO_EMAILS = new Set([
  'etudiant.demo@cpa-aliane.edu',
  'formateur.demo@cpa-aliane.edu',
]);

const OFFICIAL_CPA_ADDRESS = 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti';
const OFFICIAL_CPA_PHONE_1 = '+509 3355 1309';
const OFFICIAL_CPA_PHONE_2 = '+509 4035 5128';

function normalizeSiteSettings(raw: Partial<SiteSettings> | undefined, defaults: SiteSettings): SiteSettings {
  const merged = { ...defaults, ...(raw ?? {}) };
  const isLegacyPlaceholderAddress =
    !merged.address || merged.address.trim() === 'Port-au-Prince, Haïti';
  const isLegacyPlaceholderPhone =
    !merged.phone ||
    merged.phone.trim() === '+509 3700-1000' ||
    merged.phone.trim() === '+509 0000-0000';
  const isLegacyFakeEmail = merged.email?.trim() === 'contact@cpa-aliane.edu';
  const social = merged.socialLinks ?? {};
  const isLegacyFakeSocials =
    social.facebook === 'https://facebook.com' ||
    social.linkedin === 'https://linkedin.com' ||
    social.youtube === 'https://youtube.com' ||
    social.whatsapp === '+50937001000';

  return {
    ...merged,
    address: isLegacyPlaceholderAddress ? OFFICIAL_CPA_ADDRESS : merged.address,
    mapUrl: merged.mapUrl ?? '',
    phone: isLegacyPlaceholderPhone ? OFFICIAL_CPA_PHONE_1 : merged.phone,
    secondaryPhone: merged.secondaryPhone?.trim() || OFFICIAL_CPA_PHONE_2,
    email: isLegacyFakeEmail ? '' : (merged.email ?? ''),
    socialLinks: isLegacyFakeSocials ? {} : social,
  };
}

function sanitizeLoadedDb(parsed: CpaDatabaseState): CpaDatabaseState {
  const defaults = createInitialCpaState();
  const filteredUsers = (parsed.users ?? []).filter(
    (u) => !LEGACY_DEMO_EMAILS.has(u.email.toLowerCase()) && !u.isDemo
  );
  const filteredStudents = (parsed.students ?? []).filter(
    (s) => !LEGACY_DEMO_EMAILS.has(s.email.toLowerCase()) && s.id !== 'stu-demo-1'
  );
  const filteredEnrollments = (parsed.enrollments ?? []).filter(
    (e) => e.id !== 'enr-demo-1' && e.studentId !== 'stu-demo-1'
  );
  const filteredPayments = (parsed.payments ?? []).filter(
    (p) => p.id !== 'pay-demo-1' && p.studentId !== 'stu-demo-1'
  );
  const filteredCerts = (parsed.certificates ?? []).filter(
    (c) => c.id !== 'cert-demo-1' && c.studentId !== 'stu-demo-1'
  );
  const filteredProgress = (parsed.lessonProgress ?? []).filter(
    (p) => p.id !== 'prog-demo-1' && p.studentId !== 'stu-demo-1'
  );
  const filteredNotifs = (parsed.notifications ?? []).filter(
    (n) => n.id !== 'notif-1' && n.recipientUserId !== 'user-stu-1'
  );

  const sanitizedInstructors = (parsed.instructors ?? defaults.instructors).map((inst) => ({
    ...inst,
    userId: inst.userId === 'user-inst-1' ? undefined : inst.userId,
    email: LEGACY_DEMO_EMAILS.has((inst.email ?? '').toLowerCase()) ||
      inst.email === 'claire.laurent@cpa-aliane.edu' ||
      inst.email === 'ph.toussaint@cpa-aliane.edu'
      ? ''
      : inst.email,
    phone:
      inst.phone === '+509 3410-2200' || inst.phone === '+509 3711-8840'
        ? OFFICIAL_CPA_PHONE_1
        : inst.phone === '+509 3602-1910'
          ? OFFICIAL_CPA_PHONE_2
          : inst.phone,
  }));

  const sanitizedPaymentMethods = (parsed.paymentMethods ?? defaults.paymentMethods).map((pm) => {
    if (pm.code === 'moncash' && pm.accountNumber?.includes('3700-1000')) {
      return { ...pm, accountNumber: `${OFFICIAL_CPA_PHONE_1} (CPA Aliane)` };
    }
    if (pm.code === 'natcash' && pm.accountNumber?.includes('4100-2000')) {
      return { ...pm, accountNumber: `${OFFICIAL_CPA_PHONE_2} (CPA Aliane)` };
    }
    return pm;
  });

  const sanitizedTemplates = (parsed.notificationTemplates ?? defaults.notificationTemplates).map((tpl) => {
    if ((tpl.id === 'tpl-1' || tpl.id === 'tpl-2') && !tpl.bodyTemplate.includes('Port-de-Paix')) {
      const fresh = defaults.notificationTemplates.find((d) => d.id === tpl.id);
      return fresh ?? tpl;
    }
    return tpl;
  });

  return {
    ...defaults,
    ...parsed,
    users: filteredUsers,
    instructors: sanitizedInstructors,
    students: filteredStudents,
    enrollments: filteredEnrollments,
    payments: filteredPayments,
    certificates: filteredCerts,
    lessonProgress: filteredProgress,
    notifications: filteredNotifs,
    paymentMethods: sanitizedPaymentMethods,
    notificationTemplates: sanitizedTemplates,
    siteSettings: normalizeSiteSettings(parsed.siteSettings, defaults.siteSettings),
  };
}

function loadInitialDb(): CpaDatabaseState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CpaDatabaseState;
      if (parsed && parsed.version === 8 && Array.isArray(parsed.courses)) {
        return sanitizeLoadedDb(parsed);
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return createInitialCpaState();
}

function loadSession(): SessionState {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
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

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getRecoveryRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  const rawBase = import.meta.env.BASE_URL || '/';
  const basePrefix = rawBase === '/' ? '' : rawBase.replace(/\/+$/, '');
  return `${window.location.origin}${basePrefix}/connexion`;
}

export const CpaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<CpaDatabaseState>(loadInitialDb);
  const [session, setSession] = useState<SessionState>(loadSession);
  const [supabaseUser, setSupabaseUser] = useState<UserAccount | null>(null);
  const [supabaseStudent, setSupabaseStudent] = useState<Student | null>(null);
  const [supabaseInstructor, setSupabaseInstructor] = useState<Instructor | null>(null);
  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // storage quota guard
    }
  }, [db]);

  useEffect(() => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }, [session]);

  const currentUser = useMemo(() => {
    if (isSupabaseConfigured) {
      return supabaseUser && supabaseUser.isActive ? supabaseUser : null;
    }
    return db.users.find((u) => u.id === session.userId && u.isActive) ?? null;
  }, [isSupabaseConfigured, supabaseUser, db.users, session.userId]);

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

  const hasPerm = (permissionCode: string) => {
    if (!currentUser) return false;
    return roleHasPermission(currentUser.role, permissionCode, db.roles);
  };

  const makeAudit = (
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
  });

  // Synchronisation Supabase Auth, Profils & Paramètres globaux si configuré
  const fetchVerifiedSupabaseProfile = async (userId: string): Promise<UserAccount | null> => {
    const client = getSupabaseClient();
    if (!client) return null;

    const { data: profile, error } = await client
      .from('profiles')
      .select('id, email, first_name, last_name, phone, address, city, country, role_slug, is_active, mfa_enabled, created_at')
      .eq('id', userId)
      .single();

    if (error || !profile || !profile.is_active) {
      return null;
    }

    const mappedUser: UserAccount = {
      id: profile.id,
      email: profile.email,
      passwordHash: '',
      firstName: profile.first_name ?? '',
      lastName: profile.last_name ?? '',
      phone: profile.phone ?? undefined,
      address: profile.address ?? undefined,
      city: profile.city ?? undefined,
      country: profile.country ?? undefined,
      role: profile.role_slug as UserRole,
      isActive: Boolean(profile.is_active),
      mfaEnabled: Boolean(profile.mfa_enabled),
      createdAt: profile.created_at ?? new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };

    if (mappedUser.role === 'student') {
      const { data: st } = await client
        .from('students')
        .select('*')
        .eq('profile_id', userId)
        .maybeSingle();
      if (st) {
        setSupabaseStudent({
          id: st.id,
          userId: st.profile_id,
          studentCode: st.student_code,
          firstName: st.first_name,
          lastName: st.last_name,
          birthDate: st.birth_date ?? '2000-01-01',
          gender: st.gender ?? undefined,
          phone: st.phone ?? '',
          email: st.email,
          address: st.address ?? '',
          city: st.city ?? 'Port-de-Paix',
          country: st.country ?? 'Haïti',
          educationLevel: st.education_level ?? '',
          termsAcceptedAt: st.terms_accepted_at ?? st.created_at ?? new Date().toISOString(),
          status: (st.status as StudentStatus) ?? 'Nouveau',
          favorites: [],
          wishlist: [],
          createdAt: st.created_at ?? new Date().toISOString(),
        });
      } else {
        setSupabaseStudent(null);
      }
      setSupabaseInstructor(null);
    } else if (mappedUser.role === 'instructor') {
      const { data: inst } = await client
        .from('instructors')
        .select('*')
        .eq('profile_id', userId)
        .maybeSingle();
      if (inst) {
        setSupabaseInstructor({
          id: inst.id,
          userId: inst.profile_id,
          fullName: inst.full_name,
          email: inst.email ?? mappedUser.email,
          phone: inst.phone ?? '',
          title: inst.title ?? '',
          specialties: Array.isArray(inst.specialties) ? inst.specialties : [],
          bio: inst.bio ?? '',
          yearsExperience: Number(inst.years_experience ?? 0),
          isActive: Boolean(inst.is_active),
        });
      } else {
        setSupabaseInstructor(null);
      }
      setSupabaseStudent(null);
    } else {
      setSupabaseStudent(null);
      setSupabaseInstructor(null);
    }

    return mappedUser;
  };

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;

    client
      .from('site_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setDb((prev) => ({
          ...prev,
          siteSettings: normalizeSiteSettings(
            {
              institutionName: data.institution_name ?? prev.siteSettings.institutionName,
              shortName: data.short_name ?? prev.siteSettings.shortName,
              slogan: data.slogan ?? prev.siteSettings.slogan,
              heroTitle: data.hero_title ?? prev.siteSettings.heroTitle,
              heroSubtitle: data.hero_subtitle ?? prev.siteSettings.heroSubtitle,
              aboutText: data.about_text ?? prev.siteSettings.aboutText,
              address: data.address ?? prev.siteSettings.address,
              mapUrl: data.map_url ?? prev.siteSettings.mapUrl,
              phone: data.phone ?? prev.siteSettings.phone,
              secondaryPhone: data.secondary_phone ?? prev.siteSettings.secondaryPhone,
              email: data.email ?? prev.siteSettings.email,
              defaultCurrency: data.default_currency ?? prev.siteSettings.defaultCurrency,
              timezone: data.timezone ?? prev.siteSettings.timezone,
              socialLinks: data.social_links ?? prev.siteSettings.socialLinks,
              legalMentions: data.legal_mentions ?? prev.siteSettings.legalMentions,
              privacyPolicy: data.privacy_policy ?? prev.siteSettings.privacyPolicy,
              termsOfService: data.terms_of_service ?? prev.siteSettings.termsOfService,
              certificateSignatory: data.certificate_signatory ?? prev.siteSettings.certificateSignatory,
            },
            prev.siteSettings
          ),
        }));
      });

    client.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      if (!data.session?.user) {
        setSupabaseUser(null);
        return;
      }
      const verified = await fetchVerifiedSupabaseProfile(data.session.user.id);
      if (!active) return;
      if (!verified) {
        await client.auth.signOut();
        setSupabaseUser(null);
        setSession({ userId: null, mfaVerified: false });
        return;
      }
      setSupabaseUser(verified);
      setSession({ userId: verified.id, mfaVerified: verified.role === 'super_admin' });
    });

    const { data: authListener } = client.auth.onAuthStateChange(async (event, sbSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecoveryMode(true);
      }
      if (event === 'SIGNED_OUT' || !sbSession?.user) {
        setSupabaseUser(null);
        setSupabaseStudent(null);
        setSupabaseInstructor(null);
        setSession({ userId: null, mfaVerified: false });
        return;
      }
      const verified = await fetchVerifiedSupabaseProfile(sbSession.user.id);
      if (!active) return;
      if (!verified) {
        await client.auth.signOut();
        setSupabaseUser(null);
        setSession({ userId: null, mfaVerified: false });
        return;
      }
      setSupabaseUser(verified);
      setSession({ userId: verified.id, mfaVerified: verified.role === 'super_admin' });
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const loginPublic: CpaContextValue['loginPublic'] = async (email, password) => {
    const normalized = email.trim().toLowerCase();
    const client = getSupabaseClient();

    if (client) {
      const { data, error } = await client.auth.signInWithPassword({
        email: normalized,
        password,
      });

      if (error || !data.user) {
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

      const verifiedProfile = await fetchVerifiedSupabaseProfile(data.user.id);
      if (!verifiedProfile) {
        await client.auth.signOut();
        return { ok: false, error: 'Ce compte est suspendu ou ne dispose pas de profil actif.' };
      }

      setSupabaseUser(verifiedProfile);
      setSession({
        userId: verifiedProfile.id,
        mfaVerified: verifiedProfile.role === 'super_admin',
      });
      setDb((prev) => ({
        ...prev,
        securityEvents: [
          {
            id: makeId('sec'),
            userEmail: verifiedProfile.email,
            eventType: 'login_success',
            targetRoute:
              verifiedProfile.role === 'super_admin'
                ? '/super-admin'
                : verifiedProfile.role === 'instructor'
                  ? '/formateur'
                  : '/etudiant',
            createdAt: new Date().toISOString(),
          },
          ...prev.securityEvents,
        ],
      }));

      return { ok: true, role: verifiedProfile.role };
    }

    // Mode local (sans Supabase configuré)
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
      return {
        ok: false,
        error: 'Les comptes d’administration standards n’ont pas accès à cet espace.',
      };
    }

    setSession({
      userId: user.id,
      mfaVerified: user.role === 'super_admin' && !user.mfaEnabled,
    });
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === user.id ? { ...u, lastLoginAt: new Date().toISOString() } : u
      ),
      securityEvents: [
        {
          id: makeId('sec'),
          userEmail: user.email,
          eventType: 'login_success',
          targetRoute:
            user.role === 'super_admin'
              ? '/super-admin'
              : user.role === 'instructor'
                ? '/formateur'
                : '/etudiant',
          createdAt: new Date().toISOString(),
        },
        ...prev.securityEvents,
      ],
    }));

    return { ok: true, role: user.role };
  };

  const loginSuperAdmin: CpaContextValue['loginSuperAdmin'] = async (email, password, mfaCode) => {
    const normalized = email.trim().toLowerCase();
    const client = getSupabaseClient();

    if (client) {
      const { data, error } = await client.auth.signInWithPassword({
        email: normalized,
        password,
      });

      if (error || !data.user) {
        setDb((prev) => ({
          ...prev,
          securityEvents: [
            {
              id: makeId('sec'),
              userEmail: normalized,
              eventType: 'login_failed',
              targetRoute: '/super-admin',
              details: 'Tentative de connexion Super Admin échouée',
              createdAt: new Date().toISOString(),
            },
            ...prev.securityEvents,
          ],
        }));
        return { ok: false, error: 'Identifiants Super Administrateur invalides.' };
      }

      const verifiedProfile = await fetchVerifiedSupabaseProfile(data.user.id);
      if (!verifiedProfile || !verifiedProfile.isActive) {
        await client.auth.signOut();
        return { ok: false, error: 'Compte désactivé ou introuvable.' };
      }

      if (verifiedProfile.role !== 'super_admin') {
        await client.auth.signOut();
        setSupabaseUser(null);
        setDb((prev) => ({
          ...prev,
          securityEvents: [
            {
              id: makeId('sec'),
              userEmail: verifiedProfile.email,
              eventType: 'unauthorized_access_attempt',
              targetRoute: '/super-admin',
              details: `Compte de rôle ${verifiedProfile.role} refusé sur /super-admin`,
              createdAt: new Date().toISOString(),
            },
            ...prev.securityEvents,
          ],
        }));
        return { ok: false, error: 'Accès refusé : seul le compte Super Administrateur est autorisé.' };
      }

      setSupabaseUser(verifiedProfile);
      setSession({ userId: verifiedProfile.id, mfaVerified: true });
      setDb((prev) => ({
        ...prev,
        securityEvents: [
          {
            id: makeId('sec'),
            userEmail: verifiedProfile.email,
            eventType: 'login_success',
            targetRoute: '/super-admin',
            createdAt: new Date().toISOString(),
          },
          ...prev.securityEvents,
        ],
      }));

      return { ok: true };
    }

    // Mode local (sans Supabase configuré)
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
            targetRoute: '/super-admin',
            details: 'Tentative de connexion administrative échouée',
            createdAt: new Date().toISOString(),
          },
          ...prev.securityEvents,
        ],
      }));
      return { ok: false, error: 'Identifiants administrateur invalides.' };
    }

    if (user.role !== 'super_admin') {
      setDb((prev) => ({
        ...prev,
        securityEvents: [
          {
            id: makeId('sec'),
            userEmail: user.email,
            eventType: 'unauthorized_access_attempt',
            targetRoute: '/super-admin',
            details: `Compte de rôle ${user.role} refusé sur /super-admin`,
            createdAt: new Date().toISOString(),
          },
          ...prev.securityEvents,
        ],
      }));
      return { ok: false, error: 'Accès refusé : seul le rôle Super Administrateur est autorisé.' };
    }

    if (!user.isActive) {
      return { ok: false, error: 'Compte Super Administrateur désactivé.' };
    }

    if (db.siteSettings.requireMfaForAdmins && user.mfaEnabled && user.mfaCode) {
      if (!mfaCode || mfaCode.trim() !== user.mfaCode) {
        setDb((prev) => ({
          ...prev,
          securityEvents: [
            {
              id: makeId('sec'),
              userEmail: user.email,
              eventType: 'login_failed',
              targetRoute: '/super-admin',
              details: 'Code MFA incorrect',
              createdAt: new Date().toISOString(),
            },
            ...prev.securityEvents,
          ],
        }));
        return { ok: false, error: 'Code de sécurité MFA invalide.' };
      }
    }

    setSession({ userId: user.id, mfaVerified: true });
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === user.id ? { ...u, lastLoginAt: new Date().toISOString() } : u
      ),
      securityEvents: [
        {
          id: makeId('sec'),
          userEmail: user.email,
          eventType: 'mfa_verified',
          targetRoute: '/super-admin',
          createdAt: new Date().toISOString(),
        },
        {
          id: makeId('sec'),
          userEmail: user.email,
          eventType: 'login_success',
          targetRoute: '/super-admin',
          createdAt: new Date().toISOString(),
        },
        ...prev.securityEvents,
      ],
    }));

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
        error: 'Le compte Super Administrateur est déjà géré dans Supabase Auth et ne peut pas être recréé ici.',
      };
    }
    if (hasSuperAdminAccount) {
      return { ok: false, error: 'Un Super Administrateur existe déjà.' };
    }
    if (password.length < 8) {
      return { ok: false, error: 'Le mot de passe doit contenir au moins 8 caractères.' };
    }
    if (!/^\d{6}$/.test(mfaPin)) {
      return { ok: false, error: 'Le code MFA doit comporter exactement 6 chiffres.' };
    }
    const normalized = email.trim().toLowerCase();
    const hash = await hashPasswordSecure(password);
    const newId = makeId('sa');
    const now = new Date().toISOString();

    const newUser: UserAccount = {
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
    };

    setDb((prev) => ({
      ...prev,
      users: [newUser, ...prev.users],
      auditLogs: [
        makeAudit('BOOTSTRAP_SUPER_ADMIN', 'users', newId, { email: normalized }, {
          email: normalized,
          role: 'super_admin',
          id: newId,
        }),
        ...prev.auditLogs,
      ],
      securityEvents: [
        {
          id: makeId('sec'),
          userEmail: normalized,
          eventType: 'account_created',
          targetRoute: '/super-admin',
          details: 'Création initiale sécurisée du Super Administrateur',
          createdAt: now,
        },
        ...prev.securityEvents,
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
      const { error } = await client.auth.resetPasswordForEmail(normalized, {
        redirectTo: getRecoveryRedirectUrl(),
      });
      if (error) {
        return {
          ok: false,
          error: 'Impossible d’envoyer la demande de réinitialisation pour le moment. Réessayez plus tard.',
        };
      }
      return {
        ok: true,
        message: 'Si un compte correspond à cette adresse, un lien de réinitialisation vient d’être envoyé.',
      };
    }

    return {
      ok: true,
      message: `Demande enregistrée. Si besoin d’assistance, contactez le secrétariat du CPA au ${db.siteSettings.phone}${
        db.siteSettings.secondaryPhone ? ` / ${db.siteSettings.secondaryPhone}` : ''
      }.`,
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
      void client.auth.signOut();
    }
    if (currentUser) {
      setDb((prev) => ({
        ...prev,
        securityEvents: [
          {
            id: makeId('sec'),
            userEmail: currentUser.email,
            eventType: 'logout',
            targetRoute: window.location.pathname,
            createdAt: new Date().toISOString(),
          },
          ...prev.securityEvents,
        ],
      }));
    }
    setSupabaseUser(null);
    setSupabaseStudent(null);
    setSupabaseInstructor(null);
    setIsPasswordRecoveryMode(false);
    setSession({ userId: null, mfaVerified: false });
  };

  const logUnauthorizedAccess = (route: string) => {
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

  const registerStudentAndEnroll: CpaContextValue['registerStudentAndEnroll'] = async (input) => {
    const email = input.email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous.' };
    }
    const course = db.courses.find((c) => c.id === input.courseId);
    if (!course) {
      return { ok: false, error: 'Formation introuvable.' };
    }

    const passwordHash = await hashPasswordSecure(input.password);
    const now = new Date().toISOString();
    const userId = makeId('usr');
    const studentId = makeId('stu');
    const studentCode = generateNextStudentCode(db.students.map((s) => s.studentCode));

    const discount = input.discountCode
      ? db.discounts.find((d) => d.code.toUpperCase() === input.discountCode!.trim().toUpperCase())
      : undefined;

    const summary = computeFinancialSummary({
      course,
      discount,
      paidAmount: 0,
    });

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
      status: autoApprove ? 'Actif' : input.paymentAmount && input.paymentAmount > 0 ? 'En attente de validation' : 'En attente de paiement',
      favorites: [],
      wishlist: [],
      createdAt: now,
    };

    const enrollmentId = makeId('enr');
    const newEnrollment: Enrollment = {
      id: enrollmentId,
      studentId,
      courseId: course.id,
      status: newStudent.status,
      accessGranted: autoApprove,
      paymentPlan: input.paymentPlan,
      totalDue: summary.tuitionBase + summary.registrationFee,
      totalPaid: 0,
      discountAmount: summary.discountAmount,
      scholarshipAmount: summary.scholarshipAmount,
      discountCode: discount?.code,
      enrolledAt: now,
    };

    const newPayments: Payment[] = [];
    if (input.paymentMethodCode && input.paymentAmount && input.paymentAmount > 0) {
      newPayments.push({
        id: makeId('pay'),
        reference: `CPA-PAY-${new Date().getFullYear()}-${String(db.payments.length + 1).padStart(3, '0')}`,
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
      });
    }

    setDb((prev) => ({
      ...prev,
      users: [newUser, ...prev.users],
      students: [newStudent, ...prev.students],
      enrollments: [newEnrollment, ...prev.enrollments],
      payments: [...newPayments, ...prev.payments],
      discounts: discount
        ? prev.discounts.map((d) => (d.id === discount.id ? { ...d, usesCount: d.usesCount + 1 } : d))
        : prev.discounts,
      notifications: [
        {
          id: makeId('notif'),
          recipientRole: 'super_admin',
          notifType: 'new_enrollment',
          title: `Nouvelle inscription : ${newStudent.firstName} ${newStudent.lastName}`,
          body: `Matricule ${studentCode} — Formation : ${course.title}`,
          channel: 'internal',
          isRead: false,
          createdAt: now,
        },
        {
          id: makeId('notif'),
          recipientUserId: userId,
          recipientRole: 'student',
          notifType: 'new_enrollment',
          title: `Dossier enregistré (${studentCode})`,
          body: `Votre demande pour "${course.title}" est enregistrée (${newEnrollment.status}).`,
          channel: 'internal',
          isRead: false,
          linkPath: '/etudiant',
          createdAt: now,
        },
        ...prev.notifications,
      ],
      auditLogs: [
        makeAudit(
          'STUDENT_REGISTERED',
          'students',
          studentId,
          { studentCode, courseId: course.id },
          { email, role: 'student', id: userId }
        ),
        ...prev.auditLogs,
      ],
      securityEvents: [
        {
          id: makeId('sec'),
          userEmail: email,
          eventType: 'account_created',
          targetRoute: '/inscription',
          createdAt: now,
        },
        ...prev.securityEvents,
      ],
    }));

    setSession({ userId, mfaVerified: false });
    return { ok: true, studentCode };
  };

  const enrollExistingStudent: CpaContextValue['enrollExistingStudent'] = ({
    courseId,
    paymentPlan,
    discountCode,
  }) => {
    if (!currentStudent) return { ok: false, error: 'Connectez-vous avec un compte étudiant.' };
    if (db.enrollments.some((e) => e.studentId === currentStudent.id && e.courseId === courseId)) {
      return { ok: false, error: 'Vous êtes déjà inscrit(e) à cette formation.' };
    }
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) return { ok: false, error: 'Formation introuvable.' };

    const discount = discountCode
      ? db.discounts.find((d) => d.code.toUpperCase() === discountCode.trim().toUpperCase())
      : undefined;
    const summary = computeFinancialSummary({ course, discount, paidAmount: 0 });
    const now = new Date().toISOString();
    const enrollmentId = makeId('enr');

    const enrollment: Enrollment = {
      id: enrollmentId,
      studentId: currentStudent.id,
      courseId,
      status: summary.netTotalDue === 0 ? 'Actif' : 'En attente de paiement',
      accessGranted: summary.netTotalDue === 0,
      paymentPlan,
      totalDue: summary.tuitionBase + summary.registrationFee,
      totalPaid: 0,
      discountAmount: summary.discountAmount,
      scholarshipAmount: 0,
      discountCode: discount?.code,
      enrolledAt: now,
    };

    setDb((prev) => ({
      ...prev,
      enrollments: [enrollment, ...prev.enrollments],
      notifications: [
        {
          id: makeId('notif'),
          recipientRole: 'super_admin',
          notifType: 'new_enrollment',
          title: `Nouvelle demande de formation (${currentStudent.studentCode})`,
          body: `${currentStudent.firstName} ${currentStudent.lastName} — ${course.title}`,
          channel: 'internal',
          isRead: false,
          createdAt: now,
        },
        ...prev.notifications,
      ],
    }));

    return { ok: true, enrollmentId };
  };

  const submitPayment: CpaContextValue['submitPayment'] = (input) => {
    const course = db.courses.find((c) => c.id === input.courseId);
    if (!course) return { ok: false, error: 'Formation introuvable.' };
    if (input.amount <= 0) return { ok: false, error: 'Le montant doit être supérieur à 0.' };

    const now = new Date().toISOString();
    const payment: Payment = {
      id: makeId('pay'),
      reference: `CPA-PAY-${new Date().getFullYear()}-${String(db.payments.length + 1).padStart(3, '0')}`,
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

    setDb((prev) => ({
      ...prev,
      payments: [payment, ...prev.payments],
      notifications: [
        {
          id: makeId('notif'),
          recipientRole: 'super_admin',
          notifType: 'payment_received',
          title: `Paiement déclaré (${payment.reference})`,
          body: `${input.amount} ${course.currency} via ${input.paymentMethodCode} — En attente de validation`,
          channel: 'internal',
          isRead: false,
          createdAt: now,
        },
        ...prev.notifications,
      ],
      auditLogs: [
        makeAudit('PAYMENT_SUBMITTED', 'payments', payment.id, {
          amount: input.amount,
          method: input.paymentMethodCode,
        }),
        ...prev.auditLogs,
      ],
    }));

    return { ok: true, payment };
  };

  const toggleFavoriteCourse = (courseId: string) => {
    if (!currentStudent) return;
    setDb((prev) => ({
      ...prev,
      students: prev.students.map((s) => {
        if (s.id !== currentStudent.id) return s;
        const exists = s.favorites.includes(courseId);
        return {
          ...s,
          favorites: exists ? s.favorites.filter((id) => id !== courseId) : [...s.favorites, courseId],
        };
      }),
    }));
  };

  const toggleWishlistCourse = (courseId: string) => {
    if (!currentStudent) return;
    setDb((prev) => ({
      ...prev,
      students: prev.students.map((s) => {
        if (s.id !== currentStudent.id) return s;
        const exists = s.wishlist.includes(courseId);
        return {
          ...s,
          wishlist: exists ? s.wishlist.filter((id) => id !== courseId) : [...s.wishlist, courseId],
        };
      }),
    }));
  };

  const updateStudentProfile: CpaContextValue['updateStudentProfile'] = async (updates) => {
    if (!currentUser || !currentStudent) return { ok: false, error: 'Non connecté.' };
    let nextHash = currentUser.passwordHash;
    if (updates.newPassword) {
      if (updates.newPassword.length < 8) {
        return { ok: false, error: 'Le mot de passe doit contenir au moins 8 caractères.' };
      }
      nextHash = await hashPasswordSecure(updates.newPassword);
    }
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id
          ? {
              ...u,
              firstName: updates.firstName ?? u.firstName,
              lastName: updates.lastName ?? u.lastName,
              phone: updates.phone ?? u.phone,
              address: updates.address ?? u.address,
              city: updates.city ?? u.city,
              country: updates.country ?? u.country,
              passwordHash: nextHash,
            }
          : u
      ),
      students: prev.students.map((s) =>
        s.id === currentStudent.id
          ? {
              ...s,
              firstName: updates.firstName ?? s.firstName,
              lastName: updates.lastName ?? s.lastName,
              phone: updates.phone ?? s.phone,
              address: updates.address ?? s.address,
              city: updates.city ?? s.city,
              country: updates.country ?? s.country,
            }
          : s
      ),
    }));
    return { ok: true };
  };

  const markNotificationRead = (notifId: string) => {
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === notifId ? { ...n, isRead: true } : n)),
    }));
  };

  const markLessonComplete = (courseId: string, lessonId: string, completed: boolean) => {
    if (!currentStudent) return;
    const now = new Date().toISOString();
    const lesson = db.lessons.find((l) => l.id === lessonId);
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
                  isCompleted: completed,
                  completedAt: completed ? now : undefined,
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

  const saveLessonNotes = (courseId: string, lessonId: string, notes: string) => {
    if (!currentStudent) return;
    const now = new Date().toISOString();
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

  const submitExamAttempt: CpaContextValue['submitExamAttempt'] = (examId, courseId, responses) => {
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
      notifications: [
        {
          id: makeId('notif'),
          recipientUserId: currentUser?.id,
          recipientRole: 'student',
          notifType: 'result_published',
          title: graded.requiresManualReview
            ? `Examen soumis : ${exam.title}`
            : `Résultat publié : ${exam.title} (${graded.percentage}%)`,
          body: graded.requiresManualReview
            ? 'Votre copie comporte des questions ouvertes en attente de correction par le formateur.'
            : graded.passed
              ? 'Félicitations, examen validé.'
              : 'Score insuffisant pour valider cet examen.',
          channel: 'internal',
          isRead: false,
          createdAt: now,
        },
        ...prev.notifications,
      ],
    }));

    return { ok: true };
  };

  const gradeExamAttemptManual: CpaContextValue['gradeExamAttemptManual'] = (
    attemptId,
    questionPoints,
    questionComments,
    feedback
  ) => {
    const now = new Date().toISOString();
    setDb((prev) => {
      const attempt = prev.examAttempts.find((a) => a.id === attemptId);
      const exam = attempt ? prev.exams.find((e) => e.id === attempt.examId) : undefined;
      if (!attempt || !exam) return prev;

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

      return {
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
        auditLogs: [
          makeAudit('EXAM_GRADED', 'exam_attempts', attemptId, { scoreObtained, percentage, passed }),
          ...prev.auditLogs,
        ],
      };
    });
  };

  const submitContactMessage: CpaContextValue['submitContactMessage'] = (input) => {
    const now = new Date().toISOString();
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
  };

  const subscribeNewsletter: CpaContextValue['subscribeNewsletter'] = (email) => {
    const norm = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm)) {
      return { ok: false, message: 'Veuillez saisir une adresse e-mail valide.' };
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

  const saveCourse: CpaContextValue['saveCourse'] = (courseInput) => {
    const now = new Date().toISOString();
    const existing = courseInput.id ? db.courses.find((c) => c.id === courseInput.id) : undefined;
    const slug =
      courseInput.slug ||
      (courseInput.title || 'formation')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

    const saved: Course = existing
      ? { ...existing, ...courseInput, slug, updatedAt: now }
      : {
          id: makeId('course'),
          code: courseInput.code || `CPA-${String(db.courses.length + 101)}`,
          title: courseInput.title || 'Nouvelle formation',
          slug,
          categoryId: courseInput.categoryId || db.categories[0]?.id || 'cat-inf',
          coverImageUrl: courseInput.coverImageUrl || '/src/assets/images/course_informatique_1796838144776.jpg',
          shortDescription: courseInput.shortDescription || '',
          fullDescription: courseInput.fullDescription || '',
          objectives: courseInput.objectives || [],
          skillsAcquired: courseInput.skillsAcquired || [],
          admissionRequirements: courseInput.admissionRequirements || [],
          targetAudience: courseInput.targetAudience || 'Tout public',
          level: courseInput.level || 'Débutant',
          durationHours: courseInput.durationHours || 40,
          durationLabel: courseInput.durationLabel || '6 semaines',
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
          instructorId: courseInput.instructorId || db.instructors[0]?.id || '',
          certificateAvailable: courseInput.certificateAvailable ?? true,
          passingScore: courseInput.passingScore ?? 70,
          status: courseInput.status || 'draft',
          isFeatured: courseInput.isFeatured ?? false,
          isRecommended: courseInput.isRecommended ?? false,
          createdAt: now,
          updatedAt: now,
        };

    const priceChanged = existing && (existing.priceNormal !== saved.priceNormal || existing.pricePromo !== saved.pricePromo);

    setDb((prev) => ({
      ...prev,
      courses: existing
        ? prev.courses.map((c) => (c.id === existing.id ? saved : c))
        : [saved, ...prev.courses],
      auditLogs: [
        makeAudit(
          existing ? (priceChanged ? 'COURSE_PRICE_UPDATED' : 'COURSE_UPDATED') : 'COURSE_CREATED',
          'courses',
          saved.id,
          {
            title: saved.title,
            priceNormal: saved.priceNormal,
            pricePromo: saved.pricePromo,
            status: saved.status,
          }
        ),
        ...prev.auditLogs,
      ],
    }));
    return saved;
  };

  const archiveCourse = (courseId: string) => {
    setDb((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => (c.id === courseId ? { ...c, status: 'archived' } : c)),
      auditLogs: [makeAudit('COURSE_ARCHIVED', 'courses', courseId), ...prev.auditLogs],
    }));
  };

  const saveModule: CpaContextValue['saveModule'] = (modInput) => {
    setDb((prev) => {
      const existing = modInput.id ? prev.modules.find((m) => m.id === modInput.id) : undefined;
      if (existing) {
        return {
          ...prev,
          modules: prev.modules.map((m) => (m.id === existing.id ? { ...m, ...modInput } : m)),
        };
      }
      const nextOrder = prev.modules.filter((m) => m.courseId === modInput.courseId).length + 1;
      const newMod: CourseModule = {
        id: makeId('mod'),
        courseId: modInput.courseId,
        title: modInput.title || `Module ${nextOrder}`,
        description: modInput.description || '',
        sortOrder: modInput.sortOrder ?? nextOrder,
        isPublished: modInput.isPublished ?? true,
      };
      return { ...prev, modules: [...prev.modules, newMod] };
    });
  };

  const saveLesson: CpaContextValue['saveLesson'] = (lesInput) => {
    setDb((prev) => {
      const existing = lesInput.id ? prev.lessons.find((l) => l.id === lesInput.id) : undefined;
      if (existing) {
        return {
          ...prev,
          lessons: prev.lessons.map((l) => (l.id === existing.id ? { ...l, ...lesInput } : l)),
        };
      }
      const nextOrder = prev.lessons.filter((l) => l.moduleId === lesInput.moduleId).length + 1;
      const newLes: Lesson = {
        id: makeId('les'),
        moduleId: lesInput.moduleId,
        courseId: lesInput.courseId,
        title: lesInput.title || `Leçon ${nextOrder}`,
        contentType: lesInput.contentType || 'text',
        videoUrl: lesInput.videoUrl,
        textContent: lesInput.textContent || '',
        durationMinutes: lesInput.durationMinutes || 20,
        sortOrder: lesInput.sortOrder ?? nextOrder,
        isFreePreview: lesInput.isFreePreview ?? false,
        isPublished: lesInput.isPublished ?? true,
        resources: lesInput.resources || [],
      };
      return { ...prev, lessons: [...prev.lessons, newLes] };
    });
  };

  const saveExam = (exam: Exam) => {
    setDb((prev) => {
      const exists = prev.exams.some((e) => e.id === exam.id);
      return {
        ...prev,
        exams: exists ? prev.exams.map((e) => (e.id === exam.id ? exam : e)) : [...prev.exams, exam],
        auditLogs: [makeAudit(exists ? 'EXAM_UPDATED' : 'EXAM_CREATED', 'exams', exam.id, { title: exam.title }), ...prev.auditLogs],
      };
    });
  };

  const saveCategory: CpaContextValue['saveCategory'] = (catInput) => {
    const slug =
      catInput.slug ||
      catInput.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-');
    setDb((prev) => {
      const exists = catInput.id && prev.categories.some((c) => c.id === catInput.id);
      if (exists) {
        return {
          ...prev,
          categories: prev.categories.map((c) => (c.id === catInput.id ? { ...c, ...catInput, slug } : c)),
        };
      }
      const newCat: Category = {
        id: makeId('cat'),
        name: catInput.name,
        slug,
        description: catInput.description || '',
        iconName: catInput.iconName || 'Layers',
        displayOrder: catInput.displayOrder ?? prev.categories.length + 1,
        isActive: catInput.isActive ?? true,
      };
      return { ...prev, categories: [...prev.categories, newCat] };
    });
  };

  const deleteCategory = (categoryId: string) => {
    setDb((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c.id !== categoryId),
    }));
  };

  const addStudentManual: CpaContextValue['addStudentManual'] = (input) => {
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
    const extraEnrollments: Enrollment[] = [];
    if (input.courseId) {
      const course = db.courses.find((c) => c.id === input.courseId);
      if (course) {
        const sum = computeFinancialSummary({ course, paidAmount: 0 });
        extraEnrollments.push({
          id: makeId('enr'),
          studentId,
          courseId: course.id,
          status: 'Inscrit',
          accessGranted: true,
          paymentPlan: 'full',
          totalDue: sum.tuitionBase + sum.registrationFee,
          totalPaid: 0,
          discountAmount: 0,
          scholarshipAmount: 0,
          validatedBy: currentUser?.email,
          validatedAt: now,
          enrolledAt: now,
        });
      }
    }

    setDb((prev) => ({
      ...prev,
      students: [student, ...prev.students],
      enrollments: [...extraEnrollments, ...prev.enrollments],
      auditLogs: [
        makeAudit('STUDENT_ADDED_MANUAL', 'students', studentId, { studentCode, email }),
        ...prev.auditLogs,
      ],
    }));
    return { ok: true, student };
  };

  const updateStudentStatus = (studentId: string, status: StudentStatus) => {
    setDb((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === studentId ? { ...s, status } : s)),
      auditLogs: [makeAudit('STUDENT_STATUS_CHANGED', 'students', studentId, { status }), ...prev.auditLogs],
      securityEvents:
        status === 'Suspendu'
          ? [
              {
                id: makeId('sec'),
                userEmail: prev.students.find((s) => s.id === studentId)?.email ?? studentId,
                eventType: 'account_suspended',
                targetRoute: '/super-admin',
                createdAt: new Date().toISOString(),
              },
              ...prev.securityEvents,
            ]
          : prev.securityEvents,
    }));
  };

  const assignCourseToStudent = (studentId: string, courseId: string, grantAccessImmediately: boolean) => {
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) return;
    if (db.enrollments.some((e) => e.studentId === studentId && e.courseId === courseId)) return;
    const sum = computeFinancialSummary({ course, paidAmount: 0 });
    const now = new Date().toISOString();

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
          totalDue: sum.tuitionBase + sum.registrationFee,
          totalPaid: 0,
          discountAmount: 0,
          scholarshipAmount: 0,
          validatedBy: grantAccessImmediately ? currentUser?.email : undefined,
          validatedAt: grantAccessImmediately ? now : undefined,
          enrolledAt: now,
        },
        ...prev.enrollments,
      ],
      auditLogs: [
        makeAudit('COURSE_ASSIGNED_TO_STUDENT', 'enrollments', studentId, { courseId, grantAccessImmediately }),
        ...prev.auditLogs,
      ],
    }));
  };

  const validateEnrollment = (enrollmentId: string, grantAccess: boolean) => {
    const now = new Date().toISOString();
    setDb((prev) => {
      const target = prev.enrollments.find((e) => e.id === enrollmentId);
      return {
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
        students: target
          ? prev.students.map((s) =>
              s.id === target.studentId && grantAccess ? { ...s, status: 'Actif' } : s
            )
          : prev.students,
        auditLogs: [
          makeAudit('ENROLLMENT_VALIDATED', 'enrollments', enrollmentId, { grantAccess }),
          ...prev.auditLogs,
        ],
      };
    });
  };

  const createInstructorAccount: CpaContextValue['createInstructorAccount'] = async (input) => {
    const email = input.email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'Cet e-mail est déjà utilisé.' };
    }
    const hash = await hashPasswordSecure(input.password);
    const now = new Date().toISOString();
    const userId = makeId('u-inst');
    const instId = makeId('inst');
    const parts = input.fullName.trim().split(/\s+/);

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
      auditLogs: [makeAudit('INSTRUCTOR_CREATED', 'instructors', instId, { email }), ...prev.auditLogs],
    }));
    return { ok: true };
  };

  const assignInstructorToCourse = (courseId: string, instructorId: string) => {
    setDb((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => (c.id === courseId ? { ...c, instructorId } : c)),
      auditLogs: [
        makeAudit('INSTRUCTOR_ASSIGNED', 'courses', courseId, { instructorId }),
        ...prev.auditLogs,
      ],
    }));
  };

  const validatePayment = (paymentId: string) => {
    const now = new Date().toISOString();
    setDb((prev) => {
      const payment = prev.payments.find((p) => p.id === paymentId);
      if (!payment || payment.status === 'Validé') return prev;
      const student = prev.students.find((s) => s.id === payment.studentId);

      return {
        ...prev,
        payments: prev.payments.map((p) =>
          p.id === paymentId
            ? { ...p, status: 'Validé', validatedBy: currentUser?.email, validatedAt: now }
            : p
        ),
        enrollments: prev.enrollments.map((e) => {
          if (e.id !== payment.enrollmentId) return e;
          const nextPaid = e.totalPaid + payment.amount;
          return {
            ...e,
            totalPaid: nextPaid,
            accessGranted: true,
            status: 'Actif',
            validatedBy: currentUser?.email,
            validatedAt: now,
          };
        }),
        students: prev.students.map((s) =>
          s.id === payment.studentId ? { ...s, status: 'Actif' } : s
        ),
        notifications: [
          {
            id: makeId('notif'),
            recipientUserId: student?.userId,
            recipientRole: 'student',
            notifType: 'payment_validated',
            title: `Paiement validé (${payment.reference})`,
            body: `Votre paiement de ${payment.amount} ${payment.currency} est validé. Accès au cours activé.`,
            channel: 'internal',
            isRead: false,
            createdAt: now,
          },
          ...prev.notifications,
        ],
        auditLogs: [
          makeAudit('PAYMENT_VALIDATED', 'payments', paymentId, {
            amount: payment.amount,
            reference: payment.reference,
          }),
          ...prev.auditLogs,
        ],
      };
    });
  };

  const refusePayment = (paymentId: string, reason: string) => {
    const now = new Date().toISOString();
    setDb((prev) => {
      const payment = prev.payments.find((p) => p.id === paymentId);
      const student = payment ? prev.students.find((s) => s.id === payment.studentId) : undefined;
      return {
        ...prev,
        payments: prev.payments.map((p) =>
          p.id === paymentId
            ? {
                ...p,
                status: 'Refusé',
                rejectionReason: reason,
                validatedBy: currentUser?.email,
                validatedAt: now,
              }
            : p
        ),
        notifications: payment
          ? [
              {
                id: makeId('notif'),
                recipientUserId: student?.userId,
                recipientRole: 'student',
                notifType: 'payment_refused',
                title: `Paiement refusé (${payment.reference})`,
                body: `Motif : ${reason}`,
                channel: 'internal',
                isRead: false,
                createdAt: now,
              },
              ...prev.notifications,
            ]
          : prev.notifications,
        auditLogs: [makeAudit('PAYMENT_REFUSED', 'payments', paymentId, { reason }), ...prev.auditLogs],
      };
    });
  };

  const refundPayment = (paymentId: string) => {
    const now = new Date().toISOString();
    setDb((prev) => {
      const payment = prev.payments.find((p) => p.id === paymentId);
      if (!payment || payment.status !== 'Validé') return prev;
      return {
        ...prev,
        payments: prev.payments.map((p) =>
          p.id === paymentId ? { ...p, status: 'Remboursé', validatedAt: now } : p
        ),
        enrollments: prev.enrollments.map((e) =>
          e.id === payment.enrollmentId
            ? { ...e, totalPaid: Math.max(0, e.totalPaid - payment.amount) }
            : e
        ),
        auditLogs: [
          makeAudit('PAYMENT_REFUNDED', 'payments', paymentId, { amount: payment.amount }),
          ...prev.auditLogs,
        ],
      };
    });
  };

  const savePaymentMethod = (method: PaymentMethodConfig) => {
    setDb((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.map((m) => (m.code === method.code ? method : m)),
      auditLogs: [
        makeAudit('PAYMENT_METHOD_UPDATED', 'payment_methods', method.code, { enabled: method.isEnabled }),
        ...prev.auditLogs,
      ],
    }));
  };

  const saveDiscountCode: CpaContextValue['saveDiscountCode'] = (disc) => {
    setDb((prev) => {
      if (disc.id) {
        return {
          ...prev,
          discounts: prev.discounts.map((d) =>
            d.id === disc.id ? { ...d, ...disc, code: disc.code.toUpperCase() } : d
          ),
        };
      }
      return {
        ...prev,
        discounts: [
          {
            id: makeId('disc'),
            code: disc.code.toUpperCase(),
            description: disc.description,
            discountType: disc.discountType,
            value: disc.value,
            courseId: disc.courseId,
            maxUses: disc.maxUses,
            usesCount: 0,
            isActive: disc.isActive,
          },
          ...prev.discounts,
        ],
        auditLogs: [makeAudit('DISCOUNT_CREATED', 'discounts', disc.code), ...prev.auditLogs],
      };
    });
  };

  const grantScholarship: CpaContextValue['grantScholarship'] = (input) => {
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
      auditLogs: [
        makeAudit('SCHOLARSHIP_GRANTED', 'scholarships', sch.id, { studentId: input.studentId, title: input.title }),
        ...prev.auditLogs,
      ],
    }));
  };

  const issueCertificate: CpaContextValue['issueCertificate'] = (studentId, courseId, manualOverride) => {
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
      certificateNumber: `CPA-CERT-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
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

    setDb((prev) => ({
      ...prev,
      certificates: [cert, ...prev.certificates],
      enrollments: prev.enrollments.map((e) =>
        e.id === enrollment.id ? { ...e, status: 'Diplômé' } : e
      ),
      students: prev.students.map((s) =>
        s.id === studentId ? { ...s, status: 'Diplômé' } : s
      ),
      notifications: [
        {
          id: makeId('notif'),
          recipientUserId: student.userId,
          recipientRole: 'student',
          notifType: 'certificate_issued',
          title: `Certificat délivré (${cert.certificateNumber})`,
          body: `Votre certificat pour "${course.title}" est disponible et vérifiable par QR code.`,
          channel: 'internal',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
        ...prev.notifications,
      ],
      auditLogs: [
        makeAudit('CERTIFICATE_ISSUED', 'certificates', cert.id, {
          certificateNumber: cert.certificateNumber,
          manualOverride,
        }),
        ...prev.auditLogs,
      ],
    }));

    return { ok: true, certificate: cert };
  };

  const revokeCertificate = (certificateId: string) => {
    setDb((prev) => ({
      ...prev,
      certificates: prev.certificates.map((c) =>
        c.id === certificateId ? { ...c, status: 'revoked' } : c
      ),
      auditLogs: [makeAudit('CERTIFICATE_REVOKED', 'certificates', certificateId), ...prev.auditLogs],
    }));
  };

  const saveTestimonial: CpaContextValue['saveTestimonial'] = (t) => {
    setDb((prev) => ({
      ...prev,
      testimonials: t.id
        ? prev.testimonials.map((item) => (item.id === t.id ? { ...item, ...t } : item))
        : [{ ...t, id: makeId('test'), createdAt: new Date().toISOString() }, ...prev.testimonials],
    }));
  };

  const setTestimonialStatus = (id: string, status: Testimonial['status']) => {
    setDb((prev) => ({
      ...prev,
      testimonials: prev.testimonials.map((t) => (t.id === id ? { ...t, status } : t)),
    }));
  };

  const saveNews: CpaContextValue['saveNews'] = (n) => {
    setDb((prev) => ({
      ...prev,
      news: n.id
        ? prev.news.map((item) => (item.id === n.id ? { ...item, ...n } : item))
        : [{ ...n, id: makeId('news') }, ...prev.news],
    }));
  };

  const saveFaq: CpaContextValue['saveFaq'] = (f) => {
    setDb((prev) => ({
      ...prev,
      faqs: f.id
        ? prev.faqs.map((item) => (item.id === f.id ? { ...item, ...f } : item))
        : [...prev.faqs, { ...f, id: makeId('faq') }],
    }));
  };

  const sendAnnouncement: CpaContextValue['sendAnnouncement'] = ({ title, body, targetRole }) => {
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
      auditLogs: [makeAudit('ANNOUNCEMENT_SENT', 'notifications', undefined, { title, targetRole }), ...prev.auditLogs],
    }));
  };

  const saveNotificationTemplate = (tpl: NotificationTemplate) => {
    setDb((prev) => ({
      ...prev,
      notificationTemplates: prev.notificationTemplates.map((t) => (t.id === tpl.id ? tpl : t)),
    }));
  };

  const replySupportMessage = (msgId: string, replyText: string) => {
    setDb((prev) => ({
      ...prev,
      supportMessages: prev.supportMessages.map((m) =>
        m.id === msgId
          ? { ...m, status: 'resolved', replyText, repliedBy: currentUser?.email }
          : m
      ),
    }));
  };

  const createAdminUser: CpaContextValue['createAdminUser'] = async (input) => {
    if (input.role === 'super_admin') {
      return { ok: false, error: 'La création d’un nouveau compte Super Administrateur n’est pas autorisée.' };
    }
    const email = input.email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: 'Un compte existe déjà avec cet e-mail.' };
    }
    const hash = await hashPasswordSecure(input.password);
    const id = makeId('adm');
    const now = new Date().toISOString();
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
          createdAt: now,
        },
        ...prev.users,
      ],
      auditLogs: [makeAudit('ADMIN_USER_CREATED', 'users', id, { email, role: 'admin' }), ...prev.auditLogs],
    }));
    return { ok: true };
  };

  const updateUserRoleAndStatus = (userId: string, role: UserRole, isActive: boolean) => {
    const targetUser = db.users.find((u) => u.id === userId);
    if (targetUser?.role === 'super_admin' || role === 'super_admin') {
      return;
    }
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, role, isActive } : u)),
      auditLogs: [makeAudit('USER_ROLE_OR_STATUS_UPDATED', 'users', userId, { role, isActive }), ...prev.auditLogs],
      securityEvents: [
        {
          id: makeId('sec'),
          userEmail: prev.users.find((u) => u.id === userId)?.email ?? userId,
          eventType: 'role_changed',
          targetRoute: '/super-admin',
          details: `Nouveau rôle: ${role}, Actif: ${isActive}`,
          createdAt: new Date().toISOString(),
        },
        ...prev.securityEvents,
      ],
    }));
  };

  const toggleRolePermission = (roleSlug: UserRole, permissionCode: string) => {
    if (roleSlug === 'super_admin') return;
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
      auditLogs: [
        makeAudit('RBAC_PERMISSION_TOGGLED', 'roles', roleSlug, { permissionCode }),
        ...prev.auditLogs,
      ],
    }));
  };

  const saveSiteSettings = (settings: SiteSettings) => {
    const cleanSettings: SiteSettings = {
      ...settings,
      address: settings.address.trim(),
      mapUrl: settings.mapUrl?.trim() ?? '',
      phone: settings.phone.trim(),
      secondaryPhone: settings.secondaryPhone?.trim() ?? '',
      email: settings.email.trim(),
    };

    setDb((prev) => ({
      ...prev,
      siteSettings: cleanSettings,
      auditLogs: [makeAudit('SITE_SETTINGS_UPDATED', 'site_settings', '1'), ...prev.auditLogs],
    }));

    const client = getSupabaseClient();
    if (client && currentUser?.role === 'super_admin') {
      void client
        .from('site_settings')
        .update({
          institution_name: cleanSettings.institutionName,
          short_name: cleanSettings.shortName,
          slogan: cleanSettings.slogan,
          hero_title: cleanSettings.heroTitle,
          hero_subtitle: cleanSettings.heroSubtitle,
          about_text: cleanSettings.aboutText,
          address: cleanSettings.address,
          map_url: cleanSettings.mapUrl ?? '',
          phone: cleanSettings.phone,
          secondary_phone: cleanSettings.secondaryPhone ?? '',
          email: cleanSettings.email,
          default_currency: cleanSettings.defaultCurrency,
          certificate_signatory: cleanSettings.certificateSignatory,
        })
        .eq('id', 1);
    }
  };

  const purgeDemoData = () => {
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
        isPasswordRecoveryMode,
        hasPerm,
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
        saveLessonNotes,
        submitExamAttempt,
        gradeExamAttemptManual,
        submitContactMessage,
        subscribeNewsletter,
        saveCourse,
        archiveCourse,
        saveModule,
        saveLesson,
        saveExam,
        saveCategory,
        deleteCategory,
        addStudentManual,
        updateStudentStatus,
        assignCourseToStudent,
        validateEnrollment,
        createInstructorAccount,
        assignInstructorToCourse,
        validatePayment,
        refusePayment,
        refundPayment,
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
