import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessSuperAdmin,
  canEnrollInCourse,
  canStudentAccessCourse,
  canUnlockModule,
  checkCertificateEligibility,
  classifySupabaseDiagnosticSummary,
  classifyTableRlsStatus,
  computeCourseProgress,
  computeFinancialSummary,
  computeStudentAttendanceRate,
  computeSuperAdminMetrics,
  createEnrollmentPriceSnapshot,
  evaluateVideoWatchProgress,
  formatOfficialCoordinatesLine,
  formatSupabaseAuthError,
  formatTelHref,
  generateNextStudentCode,
  getEnabledCourseModalities,
  getSelectableSessionsForCourse,
  gradeExamSubmission,
  isActionAllowedOffline,
  isModalitySelectableForCourse,
  resolveSyncConflict,
  roleHasPermission,
  sanitizeMapUrl,
  shuffleExamQuestions,
  validateCourseForPublishing,
  validateCourseWorkflowTransition,
} from './domainRules';
import {
  cleanPastedHtml,
  estimateReadingMinutes,
  plainTextToHtml,
  sanitizeCssStyle,
  sanitizeRichHtml,
  stripHtmlToText,
} from './htmlSanitizer';
import { parseSupabaseError } from './supabaseClient';
import { createEmptyCpaState } from './supabaseMappers';
import type {
  Course,
  CourseModalityConfig,
  CourseModule,
  CourseSession,
  DiscountCode,
  Enrollment,
  Exam,
  LearningEntitlement,
  Lesson,
  LessonProgress,
  Payment,
  RoleConfig,
  Scholarship,
  Student,
  StudentAttendance,
  TableDiagnosticResult,
} from '../types/cpa';

const sampleCourse: Course = {
  id: 'c1',
  code: 'CPA-INF-101',
  title: 'Développement Web Full-Stack',
  slug: 'developpement-web-fullstack',
  categoryId: 'cat1',
  coverImageUrl: '',
  shortDescription: 'Formation pratique',
  fullDescription: 'Description',
  objectives: [],
  skillsAcquired: [],
  admissionRequirements: [],
  targetAudience: 'Tous',
  level: 'Intermédiaire',
  durationHours: 120,
  durationLabel: '12 semaines',
  priceNormal: 25000,
  pricePromo: 20000,
  promoStartsAt: '2026-01-01T00:00:00Z',
  promoEndsAt: '2027-12-31T23:59:59Z',
  registrationFee: 2500,
  currency: 'HTG',
  maxSeats: 25,
  startDate: '2027-01-15',
  endDate: '2027-04-15',
  modality: 'Hybride',
  instructorId: 'inst1',
  certificateAvailable: true,
  passingScore: 70,
  status: 'published',
  isFeatured: true,
  isRecommended: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const sampleStudent: Student = {
  id: 'stu1',
  studentCode: 'CPA-2027-000001',
  firstName: 'Jean',
  lastName: 'Baptiste',
  birthDate: '2000-05-10',
  phone: '+509 3700-0000',
  email: 'jean@cpa.test',
  address: 'Delmas 33',
  city: 'Port-de-Paix',
  country: 'Haïti',
  educationLevel: 'Baccalauréat',
  termsAcceptedAt: '2026-12-01T00:00:00Z',
  status: 'Actif',
  favorites: [],
  wishlist: [],
  createdAt: '2026-12-09T09:00:00Z',
};

test('generateNextStudentCode formats sequential zero-padded codes', () => {
  assert.equal(generateNextStudentCode([], 2027), 'CPA-2027-000001');
  assert.equal(
    generateNextStudentCode(['CPA-2027-000001', 'CPA-2027-000014', 'CPA-2026-000099'], 2027),
    'CPA-2027-000015'
  );
});

test('computeFinancialSummary applies active promo, discount coupon, and scholarship accurately', () => {
  const discount: DiscountCode = {
    id: 'd1',
    code: 'CPA10',
    description: '10% de remise',
    discountType: 'percentage',
    value: 10,
    usesCount: 0,
    isActive: true,
  };
  const scholarship: Scholarship = {
    id: 'sch1',
    studentId: 'stu1',
    title: 'Bourse Excellence',
    coverageType: 'fixed',
    coverageValue: 3000,
    approvedBy: 'admin',
    status: 'active',
    createdAt: '2026-12-01T00:00:00Z',
  };
  const summary = computeFinancialSummary({
    course: sampleCourse,
    discount,
    scholarship,
    paidAmount: 10000,
    now: new Date('2026-12-09T12:00:00Z'),
  });
  // Base promo = 20000; 10% = 2000 -> 18000; + 2500 reg fee - 3000 scholarship = 17500
  assert.equal(summary.tuitionBase, 20000);
  assert.equal(summary.discountAmount, 2000);
  assert.equal(summary.scholarshipAmount, 3000);
  assert.equal(summary.netTotalDue, 17500);
  assert.equal(summary.remainingBalance, 7500);
  assert.equal(summary.isSettled, false);
});

test('canStudentAccessCourse blocks unpaid or suspended enrollments', () => {
  const unpaidEnrollment: Enrollment = {
    id: 'e1',
    studentId: 'stu1',
    courseId: 'c1',
    status: 'En attente de paiement',
    accessGranted: false,
    paymentPlan: 'full',
    totalDue: 22500,
    totalPaid: 0,
    discountAmount: 0,
    scholarshipAmount: 0,
    enrolledAt: '2026-12-09T09:00:00Z',
  };
  assert.equal(canStudentAccessCourse(sampleStudent, unpaidEnrollment, sampleCourse).allowed, false);

  const activeEnrollment: Enrollment = {
    ...unpaidEnrollment,
    status: 'Actif',
    accessGranted: true,
    totalPaid: 22500,
  };
  assert.equal(canStudentAccessCourse(sampleStudent, activeEnrollment, sampleCourse).allowed, true);
  assert.equal(
    canStudentAccessCourse({ ...sampleStudent, status: 'Suspendu' }, activeEnrollment, sampleCourse).allowed,
    false
  );
});

test('gradeExamSubmission auto-grades objective questions and flags open_text for instructor review', () => {
  const exam: Exam = {
    id: 'ex1',
    courseId: 'c1',
    title: 'Évaluation Module 1',
    description: 'Test',
    durationMinutes: 30,
    passingScore: 70,
    maxAttempts: 2,
    isPublished: true,
    questions: [
      {
        id: 'q1',
        examId: 'ex1',
        questionType: 'single_choice',
        prompt: 'HTML signifie ?',
        options: ['HyperText Markup Language', 'Home Tool Markup'],
        correctAnswers: ['HyperText Markup Language'],
        points: 5,
        sortOrder: 1,
      },
      {
        id: 'q2',
        examId: 'ex1',
        questionType: 'multiple_choice',
        prompt: 'Langages web ?',
        options: ['TypeScript', 'CSS', 'Diesel'],
        correctAnswers: ['TypeScript', 'CSS'],
        points: 5,
        sortOrder: 2,
      },
    ],
  };

  const res = gradeExamSubmission(exam, {
    q1: ['HyperText Markup Language'],
    q2: ['CSS', 'TypeScript'],
  });
  assert.equal(res.scoreObtained, 10);
  assert.equal(res.percentage, 100);
  assert.equal(res.passed, true);
  assert.equal(res.requiresManualReview, false);

  const examWithOpen: Exam = {
    ...exam,
    questions: [
      ...exam.questions,
      {
        id: 'q3',
        examId: 'ex1',
        questionType: 'open_text',
        prompt: 'Expliquez le DOM.',
        options: [],
        correctAnswers: [],
        points: 10,
        sortOrder: 3,
      },
    ],
  };
  const openRes = gradeExamSubmission(examWithOpen, {
    q1: ['HyperText Markup Language'],
    q2: ['CSS', 'TypeScript'],
    q3: ['Arbre des nœuds HTML'],
  });
  assert.equal(openRes.requiresManualReview, true);
  assert.equal(openRes.passed, false);
});

test('computeCourseProgress and checkCertificateEligibility require 100% progress, passed exams, and full payment', () => {
  const modules: CourseModule[] = [
    { id: 'm1', courseId: 'c1', title: 'M1', description: '', sortOrder: 1, isPublished: true },
  ];
  const lessons: Lesson[] = [
    {
      id: 'l1',
      moduleId: 'm1',
      courseId: 'c1',
      title: 'L1',
      contentType: 'text',
      textContent: 'Contenu',
      durationMinutes: 20,
      sortOrder: 1,
      isFreePreview: true,
      isPublished: true,
      resources: [],
    },
    {
      id: 'l2',
      moduleId: 'm1',
      courseId: 'c1',
      title: 'L2',
      contentType: 'video',
      textContent: 'Contenu 2',
      durationMinutes: 30,
      sortOrder: 2,
      isFreePreview: false,
      isPublished: true,
      resources: [],
    },
  ];
  const progress: LessonProgress[] = [
    {
      id: 'p1',
      studentId: 'stu1',
      lessonId: 'l1',
      courseId: 'c1',
      isCompleted: true,
      lastPositionSeconds: 0,
      timeSpentMinutes: 20,
      personalNotes: '',
      updatedAt: '2026-12-09T10:00:00Z',
    },
  ];

  const prog = computeCourseProgress({
    courseId: 'c1',
    studentId: 'stu1',
    modules,
    lessons,
    progressRecords: progress,
    exams: [],
    attempts: [],
  });
  assert.equal(prog.percentage, 50);
  assert.equal(prog.completedModules, 0);

  const enrollment: Enrollment = {
    id: 'e1',
    studentId: 'stu1',
    courseId: 'c1',
    status: 'Actif',
    accessGranted: true,
    paymentPlan: 'full',
    totalDue: 20000,
    totalPaid: 20000,
    discountAmount: 0,
    scholarshipAmount: 0,
    enrolledAt: '2026-12-09T09:00:00Z',
  };

  const notEligible = checkCertificateEligibility({
    course: sampleCourse,
    enrollment,
    progressPercentage: prog.percentage,
    passedAllPublishedExams: true,
  });
  assert.equal(notEligible.eligible, false);

  const eligible = checkCertificateEligibility({
    course: sampleCourse,
    enrollment,
    progressPercentage: 100,
    passedAllPublishedExams: true,
  });
  assert.equal(eligible.eligible, true);
});

test('roleHasPermission enforces RBAC separation between super_admin and admin', () => {
  const roles: RoleConfig[] = [
    { slug: 'super_admin', name: 'Super Admin', description: '', permissions: [] },
    { slug: 'admin', name: 'Admin', description: '', permissions: ['students.view'] },
    { slug: 'student', name: 'Étudiant', description: '', permissions: [] },
  ];
  assert.equal(roleHasPermission('super_admin', 'rbac.manage', roles), true);
  assert.equal(roleHasPermission('admin', 'students.view', roles), true);
  assert.equal(roleHasPermission('admin', 'rbac.manage', roles), false);
  assert.equal(roleHasPermission('student', 'students.view', roles), false);
});

test('computeSuperAdminMetrics aggregates real data accurately without hardcoded values', () => {
  const payments: Payment[] = [
    {
      id: 'pay1',
      reference: 'PAY-001',
      studentId: 'stu1',
      courseId: 'c1',
      enrollmentId: 'e1',
      amount: 15000,
      currency: 'HTG',
      paymentMethodCode: 'moncash',
      transactionRef: 'MC123',
      paymentKind: 'deposit',
      status: 'Validé',
      paidAt: '2026-12-09T09:00:00Z',
    },
    {
      id: 'pay2',
      reference: 'PAY-002',
      studentId: 'stu1',
      courseId: 'c1',
      enrollmentId: 'e1',
      amount: 5000,
      currency: 'HTG',
      paymentMethodCode: 'natcash',
      transactionRef: 'NC456',
      paymentKind: 'installment',
      status: 'En attente',
      paidAt: '2026-12-09T09:30:00Z',
    },
  ];
  const enrollments: Enrollment[] = [
    {
      id: 'e1',
      studentId: 'stu1',
      courseId: 'c1',
      status: 'Actif',
      accessGranted: true,
      paymentPlan: 'installments',
      totalDue: 22500,
      totalPaid: 15000,
      discountAmount: 0,
      scholarshipAmount: 0,
      enrolledAt: '2026-12-09T09:00:00Z',
    },
  ];
  const metrics = computeSuperAdminMetrics({
    students: [sampleStudent],
    courses: [sampleCourse],
    instructorsCount: 1,
    enrollments,
    payments,
    examAttempts: [],
    certificates: [],
    period: 'month',
    now: new Date('2026-12-09T10:00:00Z'),
  });
  assert.equal(metrics.totalStudents, 1);
  assert.equal(metrics.revenueCollected, 15000);
  assert.equal(metrics.expectedRevenue, 22500);
  assert.equal(metrics.receivables, 7500);
  assert.equal(metrics.pendingPayments, 1);
});

test('official coordinate link formatters sanitize map URLs and format tel: links safely', () => {
  assert.equal(formatTelHref('+509 3355 1309'), 'tel:+50933551309');
  assert.equal(formatTelHref('+509 4035 5128'), 'tel:+50940355128');
  assert.equal(formatTelHref(''), '');

  assert.equal(sanitizeMapUrl('https://maps.google.com/?q=Port-de-Paix'), 'https://maps.google.com/?q=Port-de-Paix');
  assert.equal(sanitizeMapUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeMapUrl('http://insecure.example.com'), null);
  assert.equal(sanitizeMapUrl(''), null);

  assert.equal(
    formatOfficialCoordinatesLine({
      address: 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti',
      phone: '+509 3355 1309',
      secondaryPhone: '+509 4035 5128',
      email: '',
    }),
    'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti · +509 3355 1309 · +509 4035 5128'
  );
});

test('canAccessSuperAdmin strictly enforces super_admin role and active status', () => {
  assert.equal(
    canAccessSuperAdmin(
      { role: 'super_admin', isActive: true, mfaEnabled: false },
      { requireMfa: true, mfaVerified: false }
    ),
    true
  );
  assert.equal(
    canAccessSuperAdmin(
      { role: 'super_admin', isActive: true, mfaEnabled: true },
      { requireMfa: true, mfaVerified: false }
    ),
    false
  );
  assert.equal(
    canAccessSuperAdmin(
      { role: 'super_admin', isActive: true, mfaEnabled: true },
      { requireMfa: true, mfaVerified: true }
    ),
    true
  );
  assert.equal(
    canAccessSuperAdmin(
      { role: 'admin', isActive: true, mfaEnabled: false },
      { requireMfa: false, mfaVerified: true }
    ),
    false
  );
  assert.equal(
    canAccessSuperAdmin(
      { role: 'instructor', isActive: true },
      { requireMfa: false, mfaVerified: true }
    ),
    false
  );
  assert.equal(
    canAccessSuperAdmin(
      { role: 'student', isActive: true },
      { requireMfa: false, mfaVerified: true }
    ),
    false
  );
  assert.equal(
    canAccessSuperAdmin(
      { role: 'super_admin', isActive: false },
      { requireMfa: false, mfaVerified: true }
    ),
    false
  );
});

test('initial empty state contains official CPA coordinates and zero demo accounts, courses, or hardcoded admins', () => {
  const initial = createEmptyCpaState();

  assert.equal(initial.users.length, 0);
  assert.equal(initial.students.length, 0);
  assert.equal(initial.courses.length, 0);
  assert.equal(initial.siteSettings.address, 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti');
  assert.equal(initial.siteSettings.phone, '+509 3355 1309');
  assert.equal(initial.siteSettings.secondaryPhone, '+509 4035 5128');
  assert.equal(initial.siteSettings.email, '');
  assert.deepEqual(initial.siteSettings.socialLinks, {});
});

test('validateCourseForPublishing enforces required fields and pricing bounds', () => {
  const validRes = validateCourseForPublishing(sampleCourse);
  assert.equal(validRes.valid, true);
  assert.equal(validRes.errors.length, 0);

  const invalidRes = validateCourseForPublishing({
    title: 'AB',
    code: '',
    categoryId: '',
    shortDescription: 'non',
    durationHours: 0,
    durationLabel: '',
    priceNormal: 1000,
    pricePromo: 2000,
    registrationFee: -50,
    coverImageUrl: 'javascript:alert(1)',
  });
  assert.equal(invalidRes.valid, false);
  assert.ok(invalidRes.errors.length >= 6);
});

test('canEnrollInCourse allows only published courses and blocks preparing, draft, suspended, archived', () => {
  assert.equal(canEnrollInCourse(sampleCourse).allowed, true);
  assert.equal(canEnrollInCourse({ ...sampleCourse, status: 'preparing' }).allowed, false);
  assert.equal(canEnrollInCourse({ ...sampleCourse, status: 'draft' }).allowed, false);
  assert.equal(canEnrollInCourse({ ...sampleCourse, status: 'suspended' }).allowed, false);
  assert.equal(canEnrollInCourse({ ...sampleCourse, status: 'archived' }).allowed, false);
  assert.equal(canEnrollInCourse(undefined).allowed, false);
});

test('createEnrollmentPriceSnapshot freezes original tuition & registration fee against future course price edits', () => {
  const summary = computeFinancialSummary({
    course: sampleCourse,
    paidAmount: 0,
    now: new Date('2026-12-09T12:00:00Z'),
  });
  const snapshot = createEnrollmentPriceSnapshot(sampleCourse, summary);
  assert.equal(snapshot.priceSnapshotNormal, 25000);
  assert.equal(snapshot.priceSnapshotPromo, 20000);
  assert.equal(snapshot.registrationFeeSnapshot, 2500);
  assert.equal(snapshot.totalDue, 22500);
  assert.equal(snapshot.currencySnapshot, 'HTG');

  // Modifying sampleCourse later does not mutate the frozen snapshot
  const updatedCourse: Course = { ...sampleCourse, priceNormal: 40000, pricePromo: undefined };
  assert.equal(snapshot.totalDue, 22500);
  assert.equal(updatedCourse.priceNormal, 40000);
});

test('isActionAllowedOffline allows student lesson progress/notes only and blocks sensitive admin operations', () => {
  assert.equal(isActionAllowedOffline('lesson_progress_toggle'), true);
  assert.equal(isActionAllowedOffline('lesson_notes_update'), true);
  assert.equal(isActionAllowedOffline('validate_payment'), false);
  assert.equal(isActionAllowedOffline('update_user_role'), false);
  assert.equal(isActionAllowedOffline('save_course'), false);
});

test('resolveSyncConflict prefers server timestamp when newer and keeps local when newer or remote missing', () => {
  assert.equal(
    resolveSyncConflict({ localUpdatedAt: '2026-12-09T10:00:00Z', remoteUpdatedAt: null }),
    'keep_local'
  );
  assert.equal(
    resolveSyncConflict({
      localUpdatedAt: '2026-12-09T10:00:00Z',
      remoteUpdatedAt: '2026-12-09T10:05:00Z',
    }),
    'keep_remote'
  );
  assert.equal(
    resolveSyncConflict({
      localUpdatedAt: '2026-12-09T10:10:00Z',
      remoteUpdatedAt: '2026-12-09T10:05:00Z',
    }),
    'keep_local'
  );
});

test('parseSupabaseError classifies 42501, 42P17, PGRST205, 23505, and network errors accurately', () => {
  assert.equal(parseSupabaseError({ code: '42501', message: 'permission denied' }).code, '42501');
  assert.equal(parseSupabaseError({ code: '42P17', message: 'infinite recursion detected' }).code, '42P17');
  assert.equal(parseSupabaseError({ code: 'PGRST205', message: 'Could not find the table' }).code, 'PGRST205');
  assert.equal(parseSupabaseError({ code: '23505', message: 'duplicate key value' }).code, '23505');
  assert.equal(parseSupabaseError({ message: 'Failed to fetch' }).code, 'NETWORK');
});

test('createEmptyCpaState returns zero demo records and preserves official CPA coordinates', () => {
  const empty = createEmptyCpaState();
  assert.equal(empty.courses.length, 0);
  assert.equal(empty.students.length, 0);
  assert.equal(empty.enrollments.length, 0);
  assert.equal(empty.payments.length, 0);
  assert.equal(empty.siteSettings.address, 'Rue Benito Sylvain, Chalet, Port-de-Paix, Haïti');
  assert.equal(empty.siteSettings.phone, '+509 3355 1309');
  assert.equal(empty.siteSettings.secondaryPhone, '+509 4035 5128');
});

test('sanitizeRichHtml strips XSS vectors while preserving safe pedagogical formatting', () => {
  const dirty = [
    '<h2>Introduction</h2>',
    '<script>alert("xss")</script>',
    '<iframe src="https://evil.test"></iframe>',
    '<p onclick="steal()">Texte <strong>important</strong> et <a href="javascript:alert(1)">lien malveillant</a>.</p>',
    '<p><a href="https://cpa.edu/guide.pdf" target="_blank">Guide officiel</a></p>',
    '<img src="https://cpa.edu/img.png" onerror="alert(2)" alt="Schema" />',
    '<div data-callout="tip"><p>Astuce pratique</p></div>',
  ].join('');
  const clean = sanitizeRichHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('<iframe'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('<h2>Introduction</h2>'), true);
  assert.equal(clean.includes('<strong>important</strong>'), true);
  assert.equal(clean.includes('rel="noopener noreferrer"'), true);
  assert.equal(clean.includes('data-callout="tip"'), true);

  assert.equal(stripHtmlToText('<h2>Chapitre 1</h2><p>Bonjour&nbsp;monde</p>'), 'Chapitre 1 Bonjour monde');
  assert.equal(plainTextToHtml('Ligne 1\nLigne 2'), '<p>Ligne 1<br />Ligne 2</p>');
  assert.equal(estimateReadingMinutes('<p>Un deux trois quatre</p>').words, 4);
});

test('validateCourseWorkflowTransition restricts instructors to draft/preparing/in_review while allowing super_admin full control', () => {
  assert.equal(validateCourseWorkflowTransition('draft', 'in_review', 'instructor').allowed, true);
  assert.equal(validateCourseWorkflowTransition('preparing', 'in_review', 'instructor').allowed, true);
  assert.equal(validateCourseWorkflowTransition('draft', 'published', 'instructor').allowed, false);
  assert.equal(validateCourseWorkflowTransition('in_review', 'approved', 'instructor').allowed, false);
  assert.equal(validateCourseWorkflowTransition('in_review', 'published', 'super_admin').allowed, true);
  assert.equal(validateCourseWorkflowTransition('published', 'suspended', 'super_admin').allowed, true);
  assert.equal(validateCourseWorkflowTransition('draft', 'in_review', 'student').allowed, false);
});

test('course modalities and cohort sessions enforce Super Admin activation and remaining capacity', () => {
  const modalities: CourseModalityConfig[] = [
    { id: 'cm1', courseId: 'c1', modalityCode: 'online_video', isEnabled: true, maxSeats: 40 },
    { id: 'cm2', courseId: 'c1', modalityCode: 'in_person', isEnabled: false, maxSeats: 20 },
  ];
  const enabled = getEnabledCourseModalities(sampleCourse, modalities);
  assert.equal(enabled.length, 1);
  assert.equal(enabled[0].modalityCode, 'online_video');
  assert.equal(isModalitySelectableForCourse(sampleCourse, modalities, 'online_video'), true);
  assert.equal(isModalitySelectableForCourse(sampleCourse, modalities, 'in_person'), false);

  const sessions: CourseSession[] = [
    {
      id: 'sess1',
      courseId: 'c1',
      title: 'Cohorte Janvier',
      code: 'S-JAN',
      modalityCode: 'in_person',
      startDate: '2027-01-15',
      scheduleText: 'Lun & Mer 17h-19h',
      campusLocation: 'Port-de-Paix',
      maxSeats: 1,
      status: 'open',
    },
    {
      id: 'sess2',
      courseId: 'c1',
      title: 'Cohorte Vidéo',
      code: 'S-VID',
      modalityCode: 'online_video',
      startDate: '2027-01-20',
      scheduleText: 'Asynchrone + Live samedi',
      campusLocation: 'En ligne',
      maxSeats: 10,
      status: 'open',
    },
  ];
  const enrollments: Enrollment[] = [
    {
      id: 'e1',
      studentId: 'stu1',
      courseId: 'c1',
      sessionId: 'sess1',
      status: 'Actif',
      accessGranted: true,
      paymentPlan: 'full',
      totalDue: 20000,
      totalPaid: 20000,
      discountAmount: 0,
      scholarshipAmount: 0,
      enrolledAt: '2026-12-09T09:00:00Z',
    },
  ];
  const openSessions = getSelectableSessionsForCourse({ courseId: 'c1', sessions, enrollments });
  assert.equal(openSessions.length, 2);
  assert.equal(openSessions[0].isFull, true);
  assert.equal(openSessions[0].remainingSeats, 0);
  assert.equal(openSessions[1].isFull, false);
  assert.equal(openSessions[1].remainingSeats, 10);
});

test('evaluateVideoWatchProgress never marks completion at opening and respects threshold', () => {
  assert.deepEqual(
    evaluateVideoWatchProgress({ watchedSeconds: 0, durationSeconds: 600, minWatchPercent: 80 }),
    { watchPercent: 0, meetsCompletionThreshold: false }
  );
  assert.deepEqual(
    evaluateVideoWatchProgress({ watchedSeconds: 300, durationSeconds: 600, minWatchPercent: 80 }),
    { watchPercent: 50, meetsCompletionThreshold: false }
  );
  assert.deepEqual(
    evaluateVideoWatchProgress({ watchedSeconds: 480, durationSeconds: 600, minWatchPercent: 80 }),
    { watchPercent: 80, meetsCompletionThreshold: true }
  );
});

test('canUnlockModule blocks dependent chapter until prerequisite lessons are completed', () => {
  const m1: CourseModule = { id: 'm1', courseId: 'c1', title: 'Bases', description: '', sortOrder: 1, isPublished: true };
  const m2: CourseModule = {
    id: 'm2',
    courseId: 'c1',
    title: 'Avancé',
    description: '',
    prerequisiteModuleId: 'm1',
    sortOrder: 2,
    isPublished: true,
  };
  const lessons: Lesson[] = [
    {
      id: 'l1',
      moduleId: 'm1',
      courseId: 'c1',
      title: 'Leçon 1',
      contentType: 'text',
      textContent: 'A',
      durationMinutes: 10,
      sortOrder: 1,
      isFreePreview: false,
      isPublished: true,
      resources: [],
    },
  ];
  assert.equal(
    canUnlockModule({ module: m2, allModules: [m1, m2], allLessons: lessons, progressRecords: [], studentId: 'stu1' }).unlocked,
    false
  );
  const doneProgress: LessonProgress[] = [
    {
      id: 'lp1',
      studentId: 'stu1',
      lessonId: 'l1',
      courseId: 'c1',
      isCompleted: true,
      lastPositionSeconds: 0,
      timeSpentMinutes: 10,
      personalNotes: '',
      updatedAt: '2026-12-10T10:00:00Z',
    },
  ];
  assert.equal(
    canUnlockModule({ module: m2, allModules: [m1, m2], allLessons: lessons, progressRecords: doneProgress, studentId: 'stu1' }).unlocked,
    true
  );
});

test('canStudentAccessCourse honors learning_entitlements and computeStudentAttendanceRate summarizes attendance', () => {
  const unpaidEnrollment: Enrollment = {
    id: 'e1',
    studentId: 'stu1',
    courseId: 'c1',
    status: 'Actif',
    accessGranted: false,
    paymentPlan: 'full',
    totalDue: 22500,
    totalPaid: 0,
    discountAmount: 0,
    scholarshipAmount: 0,
    enrolledAt: '2026-12-09T09:00:00Z',
  };
  const revokedEntitlement: LearningEntitlement = {
    id: 'ent1',
    enrollmentId: 'e1',
    studentId: 'stu1',
    courseId: 'c1',
    isActive: false,
  };
  assert.equal(canStudentAccessCourse(sampleStudent, unpaidEnrollment, sampleCourse, revokedEntitlement).allowed, false);
  const activeEntitlement: LearningEntitlement = { ...revokedEntitlement, isActive: true };
  assert.equal(canStudentAccessCourse(sampleStudent, unpaidEnrollment, sampleCourse, activeEntitlement).allowed, true);

  const attendance: StudentAttendance[] = [
    { id: 'a1', sessionId: 's1', courseId: 'c1', studentId: 'stu1', attendanceDate: '2027-01-15', status: 'present', updatedAt: '2027-01-15T18:00:00Z' },
    { id: 'a2', sessionId: 's1', courseId: 'c1', studentId: 'stu1', attendanceDate: '2027-01-17', status: 'late', updatedAt: '2027-01-17T18:00:00Z' },
    { id: 'a3', sessionId: 's1', courseId: 'c1', studentId: 'stu1', attendanceDate: '2027-01-19', status: 'absent', updatedAt: '2027-01-19T18:00:00Z' },
    { id: 'a4', sessionId: 's1', courseId: 'c1', studentId: 'stu1', attendanceDate: '2027-01-21', status: 'excused', updatedAt: '2027-01-21T18:00:00Z' },
  ];
  const rate = computeStudentAttendanceRate(attendance);
  assert.equal(rate.total, 4);
  assert.equal(rate.presentCount, 1);
  assert.equal(rate.lateCount, 1);
  assert.equal(rate.absentCount, 1);
  assert.equal(rate.excusedCount, 1);
  assert.equal(rate.attendanceRate, 75);
});

test('gradeExamSubmission handles short_answer auto-grading and practical/case_study manual queue, and shuffleExamQuestions preserves set', () => {
  const exam: Exam = {
    id: 'ex9',
    courseId: 'c1',
    title: 'Examen Final',
    description: 'Mixte',
    durationMinutes: 45,
    passingScore: 70,
    maxAttempts: 1,
    isPublished: true,
    questions: [
      {
        id: 'q1',
        examId: 'ex9',
        questionType: 'short_answer',
        prompt: 'Port HTTP par défaut ?',
        options: [],
        correctAnswers: ['80'],
        points: 5,
        sortOrder: 1,
      },
      {
        id: 'q2',
        examId: 'ex9',
        questionType: 'practical',
        prompt: 'Décrivez la procédure de sauvegarde.',
        options: [],
        correctAnswers: [],
        points: 10,
        sortOrder: 2,
      },
    ],
  };

  const shuffled = shuffleExamQuestions(exam.questions, 'seed-abc');
  assert.equal(shuffled.length, 2);
  assert.deepEqual(shuffled.map((q) => q.id).sort(), ['q1', 'q2']);

  const graded = gradeExamSubmission(exam, { q1: ['80'], q2: ['Procédure détaillée'] });
  assert.equal(graded.answers[0].pointsAwarded, 5);
  assert.equal(graded.answers[0].isAutoGraded, true);
  assert.equal(graded.answers[1].isAutoGraded, false);
  assert.equal(graded.requiresManualReview, true);
});

test('classifyTableRlsStatus classifies accessible, blocked, recursion, missing, network, and unconfigured states', () => {
  assert.equal(classifyTableRlsStatus({ ok: false, isConfigured: false }), 'not_configured');
  assert.equal(classifyTableRlsStatus({ ok: true, statusCode: 200 }), 'accessible');
  assert.equal(
    classifyTableRlsStatus({ ok: false, errorCode: '42P17', errorMessage: 'infinite recursion detected' }),
    'rls_recursion'
  );
  assert.equal(
    classifyTableRlsStatus({ ok: false, errorCode: 'PGRST205', errorMessage: 'Could not find the table' }),
    'missing_table'
  );
  assert.equal(
    classifyTableRlsStatus({ ok: false, statusCode: 403, errorCode: '42501', errorMessage: 'permission denied' }),
    'rls_blocked'
  );
  assert.equal(
    classifyTableRlsStatus({ ok: false, errorCode: 'NETWORK', errorMessage: 'Failed to fetch' }),
    'network_error'
  );
});

test('classifySupabaseDiagnosticSummary computes healthy, degraded, critical, and unconfigured overall health accurately', () => {
  const baseTable = (table: string, ok: boolean, rlsState: TableDiagnosticResult['rlsState']): TableDiagnosticResult => ({
    table,
    label: table,
    category: 'Catalogue & LMS',
    ok,
    rlsState,
  });

  const unconfigured = classifySupabaseDiagnosticSummary({
    isConfigured: false,
    databaseReachable: false,
    tables: [baseTable('courses', false, 'not_configured')],
    storageOk: false,
  });
  assert.equal(unconfigured.overallHealth, 'unconfigured');

  const healthy = classifySupabaseDiagnosticSummary({
    isConfigured: true,
    databaseReachable: true,
    tables: [baseTable('courses', true, 'accessible'), baseTable('profiles', true, 'accessible')],
    storageOk: true,
  });
  assert.equal(healthy.overallHealth, 'healthy');
  assert.equal(healthy.okCount, 2);
  assert.equal(healthy.errorCount, 0);

  const degraded = classifySupabaseDiagnosticSummary({
    isConfigured: true,
    databaseReachable: true,
    tables: [baseTable('courses', true, 'accessible'), baseTable('audit_logs', false, 'rls_blocked')],
    storageOk: true,
  });
  assert.equal(degraded.overallHealth, 'degraded');
  assert.equal(degraded.rlsBlockedCount, 1);
  assert.equal(degraded.hasGrantError, true);

  const critical = classifySupabaseDiagnosticSummary({
    isConfigured: true,
    databaseReachable: true,
    tables: [baseTable('courses', true, 'accessible'), baseTable('profiles', false, 'rls_recursion')],
    storageOk: true,
  });
  assert.equal(critical.overallHealth, 'critical');
  assert.equal(critical.hasRlsRecursion, true);
});

test('formatSupabaseAuthError distinguishes disabled email provider, unconfirmed email, rate limit, and invalid credentials', () => {
  assert.equal(
    formatSupabaseAuthError({ error_code: 'email_provider_disabled', msg: 'Email logins are disabled' }).includes('Authentication → Providers → Email'),
    true
  );
  assert.equal(
    formatSupabaseAuthError({ message: 'Email not confirmed' }).includes('non confirmée'),
    true
  );
  assert.equal(
    formatSupabaseAuthError({ status: 429, message: 'Request rate limit reached' }).includes('Trop de tentatives'),
    true
  );
  assert.equal(
    formatSupabaseAuthError(
      { code: 'invalid_credentials', message: 'Invalid login credentials' },
      'Identifiants Super Administrateur invalides.'
    ),
    'Identifiants Super Administrateur invalides.'
  );
});

test('sanitizeCssStyle and sanitizeRichHtml allow safe Word styles while blocking CSS XSS vectors', () => {
  const safeStyle = sanitizeCssStyle('color: #1d4ed8; text-align: center; font-size: 18px; line-height: 1.5; mso-bidi-font-weight: bold');
  assert.equal(safeStyle.includes('color: #1d4ed8'), true);
  assert.equal(safeStyle.includes('text-align: center'), true);
  assert.equal(safeStyle.includes('font-size: 18px'), true);
  assert.equal(safeStyle.includes('line-height: 1.5'), true);
  assert.equal(safeStyle.includes('mso-'), false);

  assert.equal(sanitizeCssStyle('background: url(javascript:alert(1))'), '');
  assert.equal(sanitizeCssStyle('width: expression(alert(1))'), '');
  assert.equal(sanitizeCssStyle('position: fixed; z-index: 9999; color: red'), 'color: red');

  const clean = sanitizeRichHtml(
    '<h1 style="text-align: center; color: #0f172a">Chapitre 1</h1><p style="line-height: 1.75; background-image: url(https://evil.test)">Texte avec <u>soulignement</u> et <s>barré</s>.</p>'
  );
  assert.equal(clean.includes('<h1 style="text-align: center; color: #0f172a">Chapitre 1</h1>'), true);
  assert.equal(clean.includes('background-image'), false);
  assert.equal(clean.includes('<u>soulignement</u>'), true);
  assert.equal(clean.includes('<s>barré</s>'), true);
});

test('cleanPastedHtml removes Google Docs sticky-bold wrapper and Word clutter while keeping intentional bold', () => {
  const googleDocsHtml =
    '<b id="docs-internal-guid-abc123" style="font-weight:normal;"><p dir="ltr" style="line-height:1.5;margin-top:0pt;margin-bottom:0pt;">Bonjour le monde, ceci est un <strong>mot clé</strong> important.</p></b>';
  const cleanedGdocs = cleanPastedHtml(googleDocsHtml, 'clean');
  assert.equal(cleanedGdocs.includes('docs-internal-guid'), false);
  assert.equal(cleanedGdocs.startsWith('<b'), false);
  assert.equal(cleanedGdocs.includes('<strong>mot clé</strong>'), true);
  assert.equal(cleanedGdocs.includes('Bonjour le monde'), true);

  const wordHtml =
    '<!--[if gte mso 9]><xml><w:WordDocument></w:WordDocument></xml><![endif]--><p class="MsoNormal" style="mso-margin-top-alt:auto; color: #1d4ed8">Paragraphe Word<o:p></o:p></p>';
  const cleanedWord = cleanPastedHtml(wordHtml, 'clean');
  assert.equal(cleanedWord.includes('MsoNormal'), false);
  assert.equal(cleanedWord.includes('mso-'), false);
  assert.equal(cleanedWord.includes('<o:p>'), false);
  assert.equal(cleanedWord.includes('color: #1d4ed8'), true);

  const plainPasted = cleanPastedHtml('<p><strong>Tout en gras</strong><br>Deuxième ligne</p>', 'plain');
  assert.equal(plainPasted.includes('<strong'), false);
  assert.equal(/<b(\s|>)/i.test(plainPasted), false);
  assert.equal(plainPasted.includes('Tout en gras'), true);
});


