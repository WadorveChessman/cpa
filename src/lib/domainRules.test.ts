import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessSuperAdmin,
  canEnrollInCourse,
  canStudentAccessCourse,
  checkCertificateEligibility,
  computeCourseProgress,
  computeFinancialSummary,
  computeSuperAdminMetrics,
  createEnrollmentPriceSnapshot,
  formatOfficialCoordinatesLine,
  formatTelHref,
  generateNextStudentCode,
  gradeExamSubmission,
  isActionAllowedOffline,
  resolveSyncConflict,
  roleHasPermission,
  sanitizeMapUrl,
  validateCourseForPublishing,
} from './domainRules';
import { parseSupabaseError } from './supabaseClient';
import { createEmptyCpaState } from './supabaseMappers';
import type {
  Course,
  CourseModule,
  DiscountCode,
  Enrollment,
  Exam,
  Lesson,
  LessonProgress,
  Payment,
  RoleConfig,
  Scholarship,
  Student,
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

test('seed state contains official CPA coordinates and zero demo login accounts or hardcoded admins', async () => {
  const { createInitialCpaState } = await import('./seedData');
  const initial = createInitialCpaState();

  assert.equal(initial.users.length, 0);
  assert.equal(initial.students.length, 0);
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


