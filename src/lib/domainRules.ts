import type {
  Certificate,
  Course,
  CourseModule,
  CourseStatus,
  DiscountCode,
  Enrollment,
  Exam,
  ExamAnswerRecord,
  ExamAttempt,
  Lesson,
  LessonProgress,
  OfflineAllowedActionType,
  Payment,
  RoleConfig,
  Scholarship,
  Student,
  UserRole,
} from '../types/cpa';

export const COURSE_STATUS_LABELS: Record<CourseStatus, string> = {
  published: 'Publiée',
  preparing: 'En préparation',
  draft: 'Brouillon',
  suspended: 'Suspendue',
  archived: 'Archivée',
};

/**
 * Valide les champs obligatoires avant la publication officielle d'une formation
 */
export function validateCourseForPublishing(course: Partial<Course>): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!course.title || course.title.trim().length < 3) {
    errors.push('Le titre de la formation est obligatoire (minimum 3 caractères).');
  }
  if (!course.code || course.code.trim().length < 2) {
    errors.push('Le code de la formation est obligatoire.');
  }
  if (!course.categoryId || !course.categoryId.trim()) {
    errors.push('La catégorie de la formation est obligatoire.');
  }
  if (!course.shortDescription || course.shortDescription.trim().length < 5) {
    errors.push('La description courte est obligatoire (minimum 5 caractères).');
  }
  if (typeof course.durationHours !== 'number' || !Number.isFinite(course.durationHours) || course.durationHours <= 0) {
    errors.push('La durée en heures doit être supérieure à 0.');
  }
  if (!course.durationLabel || !course.durationLabel.trim()) {
    errors.push('Le libellé de durée est obligatoire.');
  }
  if (typeof course.priceNormal !== 'number' || !Number.isFinite(course.priceNormal) || course.priceNormal < 0) {
    errors.push('Le tarif normal doit être un nombre positif ou nul.');
  }
  if (
    typeof course.pricePromo === 'number' &&
    (course.pricePromo < 0 || (typeof course.priceNormal === 'number' && course.pricePromo > course.priceNormal))
  ) {
    errors.push('Le tarif promotionnel doit être compris entre 0 et le tarif normal.');
  }
  if (
    typeof course.registrationFee !== 'number' ||
    !Number.isFinite(course.registrationFee) ||
    course.registrationFee < 0
  ) {
    errors.push('Les frais d’inscription doivent être positifs ou nuls.');
  }
  if (course.coverImageUrl && course.coverImageUrl.trim()) {
    const img = course.coverImageUrl.trim();
    if (!/^(\/|https?:\/\/|data:image\/)/i.test(img)) {
      errors.push('L’URL de l’image de couverture doit commencer par / ou https://.');
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Vérifie si une formation accepte de nouvelles inscriptions
 */
export function canEnrollInCourse(course: Course | undefined): {
  allowed: boolean;
  reason?: string;
} {
  if (!course) {
    return { allowed: false, reason: 'Formation introuvable.' };
  }
  if (course.status === 'published') {
    return { allowed: true };
  }
  if (course.status === 'suspended') {
    return {
      allowed: false,
      reason: 'Cette formation est temporairement suspendue et n’accepte pas de nouvelles inscriptions.',
    };
  }
  if (course.status === 'preparing') {
    return {
      allowed: false,
      reason: 'Cette formation est en cours de préparation et sera bientôt ouverte aux inscriptions.',
    };
  }
  if (course.status === 'archived') {
    return {
      allowed: false,
      reason: 'Cette formation est archivée et n’accepte plus d’inscriptions.',
    };
  }
  return {
    allowed: false,
    reason: 'Cette formation n’est pas encore publiée.',
  };
}

/**
 * Gèle les tarifs appliqués au moment exact de l'inscription afin qu'une mise à jour tarifaire
 * ultérieure n'altère jamais les inscriptions validées existantes.
 */
export function createEnrollmentPriceSnapshot(
  course: Course,
  summary: ReturnType<typeof computeFinancialSummary>
): Pick<
  Enrollment,
  | 'totalDue'
  | 'discountAmount'
  | 'scholarshipAmount'
  | 'priceSnapshotNormal'
  | 'priceSnapshotPromo'
  | 'registrationFeeSnapshot'
  | 'currencySnapshot'
> {
  const isPromoApplied =
    typeof course.pricePromo === 'number' &&
    course.pricePromo >= 0 &&
    course.pricePromo < course.priceNormal &&
    summary.tuitionBase === course.pricePromo;
  return {
    totalDue: summary.tuitionBase + summary.registrationFee,
    discountAmount: summary.discountAmount,
    scholarshipAmount: summary.scholarshipAmount,
    priceSnapshotNormal: course.priceNormal,
    priceSnapshotPromo: isPromoApplied ? course.pricePromo : undefined,
    registrationFeeSnapshot: course.registrationFee,
    currencySnapshot: course.currency,
  };
}

const OFFLINE_ALLOWED_ACTIONS = new Set<OfflineAllowedActionType>([
  'lesson_progress_toggle',
  'lesson_notes_update',
]);

/**
 * Seules les actions pédagogiques non sensibles de l'étudiant sont autorisées en file hors ligne.
 * Les validations de paiement, changements de rôle ou publications restent strictement en ligne.
 */
export function isActionAllowedOffline(actionType: string): actionType is OfflineAllowedActionType {
  return OFFLINE_ALLOWED_ACTIONS.has(actionType as OfflineAllowedActionType);
}

/**
 * Résolution de conflit par horodatage serveur vs local
 */
export function resolveSyncConflict(params: {
  localUpdatedAt: string;
  remoteUpdatedAt?: string | null;
}): 'keep_local' | 'keep_remote' {
  const { localUpdatedAt, remoteUpdatedAt } = params;
  if (!remoteUpdatedAt) return 'keep_local';
  const localTs = Date.parse(localUpdatedAt);
  const remoteTs = Date.parse(remoteUpdatedAt);
  if (!Number.isFinite(remoteTs)) return 'keep_local';
  if (!Number.isFinite(localTs)) return 'keep_remote';
  return remoteTs > localTs ? 'keep_remote' : 'keep_local';
}

/**
 * Génère le prochain matricule étudiant unique au format CPA-YYYY-NNNNNN
 */
export function generateNextStudentCode(existingCodes: string[], year = new Date().getFullYear()): string {
  const prefix = `CPA-${year}-`;
  let maxSeq = 0;
  for (const code of existingCodes) {
    if (code.startsWith(prefix)) {
      const num = Number.parseInt(code.slice(prefix.length), 10);
      if (Number.isFinite(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(6, '0')}`;
}

/**
 * Détermine le tarif effectif d'une formation en tenant compte des promotions actives
 */
export function getEffectiveCoursePrice(course: Course, now = new Date()): {
  basePrice: number;
  isPromoActive: boolean;
  savingsAmount: number;
} {
  if (typeof course.pricePromo === 'number' && course.pricePromo >= 0 && course.pricePromo < course.priceNormal) {
    const afterStart = !course.promoStartsAt || new Date(course.promoStartsAt) <= now;
    const beforeEnd = !course.promoEndsAt || new Date(course.promoEndsAt) >= now;
    if (afterStart && beforeEnd) {
      return {
        basePrice: course.pricePromo,
        isPromoActive: true,
        savingsAmount: Math.max(0, course.priceNormal - course.pricePromo),
      };
    }
  }
  return {
    basePrice: course.priceNormal,
    isPromoActive: false,
    savingsAmount: 0,
  };
}

/**
 * Calcule le résumé financier complet d'une inscription (tarif, frais, coupon, bourse, solde)
 */
export function computeFinancialSummary(params: {
  course: Course;
  discount?: DiscountCode | null;
  scholarship?: Scholarship | null;
  paidAmount: number;
  now?: Date;
}): {
  tuitionBase: number;
  registrationFee: number;
  discountAmount: number;
  scholarshipAmount: number;
  netTotalDue: number;
  paidAmount: number;
  remainingBalance: number;
  isSettled: boolean;
} {
  const { course, discount, scholarship, paidAmount, now = new Date() } = params;
  const { basePrice } = getEffectiveCoursePrice(course, now);
  const registrationFee = Math.max(0, course.registrationFee);

  let discountAmount = 0;
  if (discount && discount.isActive) {
    const validCourse = !discount.courseId || discount.courseId === course.id;
    const validWindow =
      (!discount.startsAt || new Date(discount.startsAt) <= now) &&
      (!discount.endsAt || new Date(discount.endsAt) >= now);
    const validUses = !discount.maxUses || discount.usesCount < discount.maxUses;
    if (validCourse && validWindow && validUses) {
      discountAmount =
        discount.discountType === 'percentage'
          ? Math.round((basePrice * Math.min(100, discount.value)) / 100)
          : Math.min(basePrice, discount.value);
    }
  }

  const afterDiscount = Math.max(0, basePrice - discountAmount);
  let scholarshipAmount = 0;
  if (scholarship && scholarship.status === 'active') {
    const validCourse = !scholarship.courseId || scholarship.courseId === course.id;
    if (validCourse) {
      if (scholarship.coverageType === 'full_exemption') {
        scholarshipAmount = afterDiscount + registrationFee;
      } else if (scholarship.coverageType === 'percentage') {
        scholarshipAmount = Math.round((afterDiscount * Math.min(100, scholarship.coverageValue)) / 100);
      } else {
        scholarshipAmount = Math.min(afterDiscount, scholarship.coverageValue);
      }
    }
  }

  const netTotalDue = Math.max(0, afterDiscount + registrationFee - scholarshipAmount);
  const safePaid = Math.max(0, paidAmount);
  const remainingBalance = Math.max(0, netTotalDue - safePaid);

  return {
    tuitionBase: basePrice,
    registrationFee,
    discountAmount,
    scholarshipAmount,
    netTotalDue,
    paidAmount: safePaid,
    remainingBalance,
    isSettled: remainingBalance === 0,
  };
}

/**
 * Contrôle d'accès strict au contenu LMS d'une formation payante ou gratuite
 */
export function canStudentAccessCourse(
  student: Student | undefined,
  enrollment: Enrollment | undefined,
  course: Course | undefined
): { allowed: boolean; reason: string } {
  if (!student || !course) {
    return { allowed: false, reason: 'Compte étudiant ou formation introuvable.' };
  }
  if (student.status === 'Suspendu' || student.status === 'Archivé') {
    return { allowed: false, reason: 'Votre compte étudiant est actuellement suspendu ou archivé.' };
  }
  if (!enrollment) {
    return { allowed: false, reason: 'Aucune inscription active pour cette formation.' };
  }
  if (enrollment.status === 'Suspendu' || enrollment.status === 'Archivé') {
    return { allowed: false, reason: 'Inscription suspendue par l’administration.' };
  }
  const effectiveDue = Math.max(
    0,
    enrollment.totalDue - enrollment.discountAmount - enrollment.scholarshipAmount
  );
  const isFree = effectiveDue === 0;
  if (!enrollment.accessGranted && !isFree) {
    return {
      allowed: false,
      reason: 'Accès verrouillé : validation administrative ou règlement du paiement requis.',
    };
  }
  if (!['Inscrit', 'Actif', 'Diplômé'].includes(enrollment.status)) {
    return {
      allowed: false,
      reason: `Statut actuel : ${enrollment.status}. L’accès s’ouvrira après validation.`,
    };
  }
  return { allowed: true, reason: 'Accès autorisé.' };
}

/**
 * Calcule la progression pédagogique complète d'un étudiant sur une formation
 */
export function computeCourseProgress(params: {
  courseId: string;
  studentId: string;
  modules: CourseModule[];
  lessons: Lesson[];
  progressRecords: LessonProgress[];
  exams: Exam[];
  attempts: ExamAttempt[];
}): {
  totalLessons: number;
  completedLessons: number;
  totalModules: number;
  completedModules: number;
  percentage: number;
  totalMinutesSpent: number;
  averageExamScore: number | null;
  passedAllPublishedExams: boolean;
} {
  const { courseId, studentId, modules, lessons, progressRecords, exams, attempts } = params;
  const courseModules = modules.filter((m) => m.courseId === courseId && m.isPublished);
  const courseLessons = lessons.filter((l) => l.courseId === courseId && l.isPublished);
  const completedSet = new Set(
    progressRecords
      .filter((p) => p.courseId === courseId && p.studentId === studentId && p.isCompleted)
      .map((p) => p.lessonId)
  );

  const completedLessons = courseLessons.filter((l) => completedSet.has(l.id)).length;
  const totalLessons = courseLessons.length;

  let completedModules = 0;
  for (const mod of courseModules) {
    const modLessons = courseLessons.filter((l) => l.moduleId === mod.id);
    if (modLessons.length > 0 && modLessons.every((l) => completedSet.has(l.id))) {
      completedModules += 1;
    }
  }

  const percentage = totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100);
  const totalMinutesSpent = progressRecords
    .filter((p) => p.courseId === courseId && p.studentId === studentId)
    .reduce((acc, p) => acc + (p.timeSpentMinutes || 0), 0);

  const courseExams = exams.filter((e) => e.courseId === courseId && e.isPublished);
  const studentAttempts = attempts.filter(
    (a) => a.courseId === courseId && a.studentId === studentId && a.status === 'graded'
  );

  let averageExamScore: number | null = null;
  if (studentAttempts.length > 0) {
    const bestByExam = new Map<string, number>();
    for (const att of studentAttempts) {
      const prev = bestByExam.get(att.examId) ?? 0;
      if (att.percentage > prev) bestByExam.set(att.examId, att.percentage);
    }
    const vals = Array.from(bestByExam.values());
    averageExamScore = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }

  const passedAllPublishedExams =
    courseExams.length === 0 ||
    courseExams.every((exam) =>
      studentAttempts.some((a) => a.examId === exam.id && a.passed)
    );

  return {
    totalLessons,
    completedLessons,
    totalModules: courseModules.length,
    completedModules,
    percentage,
    totalMinutesSpent,
    averageExamScore,
    passedAllPublishedExams,
  };
}

/**
 * Correction automatique des questions objectives (QCM, choix multiples, vrai/faux)
 * et mise en file de correction manuelle si des questions ouvertes existent.
 */
export function gradeExamSubmission(
  exam: Exam,
  submittedResponses: Record<string, string[]>
): {
  answers: ExamAnswerRecord[];
  scoreObtained: number;
  scoreMax: number;
  percentage: number;
  passed: boolean;
  requiresManualReview: boolean;
} {
  let scoreObtained = 0;
  let scoreMax = 0;
  let requiresManualReview = false;
  const answers: ExamAnswerRecord[] = [];

  for (const q of exam.questions) {
    scoreMax += q.points;
    const response = (submittedResponses[q.id] ?? []).map((v) => v.trim());

    if (q.questionType === 'open_text') {
      requiresManualReview = true;
      answers.push({
        questionId: q.id,
        response,
        pointsAwarded: 0,
        isAutoGraded: false,
      });
      continue;
    }

    const expected = [...q.correctAnswers].map((v) => v.trim()).sort();
    const actual = [...response].sort();
    const isExactMatch =
      expected.length === actual.length && expected.every((val, idx) => val === actual[idx]);

    const pointsAwarded = isExactMatch ? q.points : 0;
    scoreObtained += pointsAwarded;
    answers.push({
      questionId: q.id,
      response,
      pointsAwarded,
      isAutoGraded: true,
    });
  }

  const percentage = scoreMax === 0 ? 0 : Math.round((scoreObtained / scoreMax) * 100);
  const passed = !requiresManualReview && percentage >= exam.passingScore;

  return {
    answers,
    scoreObtained,
    scoreMax,
    percentage,
    passed,
    requiresManualReview,
  };
}

/**
 * Vérifie l'éligibilité à la délivrance d'un certificat CPA
 */
export function checkCertificateEligibility(params: {
  course: Course;
  enrollment: Enrollment;
  progressPercentage: number;
  passedAllPublishedExams: boolean;
}): { eligible: boolean; reasons: string[] } {
  const { course, enrollment, progressPercentage, passedAllPublishedExams } = params;
  const reasons: string[] = [];

  if (!course.certificateAvailable) {
    reasons.push('Cette formation ne délivre pas de certificat.');
  }
  if (!enrollment.accessGranted) {
    reasons.push('Accès administratif non validé.');
  }
  const netDue = Math.max(0, enrollment.totalDue - enrollment.discountAmount - enrollment.scholarshipAmount);
  if (enrollment.totalPaid < netDue) {
    reasons.push('Solde financier non réglé en totalité.');
  }
  if (progressPercentage < 100) {
    reasons.push(`Progression pédagogique incomplète (${progressPercentage}% / 100%).`);
  }
  if (!passedAllPublishedExams) {
    reasons.push('Tous les examens obligatoires ne sont pas encore validés.');
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

/**
 * Contrôle RBAC : vérifie si un rôle dispose d'une permission donnée
 */
export function roleHasPermission(
  role: UserRole,
  permissionCode: string,
  rolesConfig: RoleConfig[]
): boolean {
  if (role === 'super_admin') return true;
  const found = rolesConfig.find((r) => r.slug === role);
  if (!found) return false;
  return found.permissions.includes(permissionCode);
}

/**
 * Calcul en temps réel des 15 indicateurs du Super Admin à partir des données réelles du store
 */
export type AnalyticsPeriod = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';

export function filterByPeriod<T>(
  items: T[],
  getDate: (item: T) => string,
  period: AnalyticsPeriod,
  customStart?: string,
  customEnd?: string,
  now = new Date()
): T[] {
  if (period === 'all') return items;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return items.filter((item) => {
    const d = new Date(getDate(item));
    if (Number.isNaN(d.getTime())) return false;
    if (period === 'today') return d >= startOfToday;
    if (period === 'week') {
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      return d >= weekAgo;
    }
    if (period === 'month') {
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    }
    if (period === 'year') {
      return d.getFullYear() === now.getFullYear();
    }
    if (period === 'custom') {
      const afterStart = !customStart || d >= new Date(customStart);
      const beforeEnd = !customEnd || d <= new Date(`${customEnd}T23:59:59`);
      return afterStart && beforeEnd;
    }
    return true;
  });
}

export function computeSuperAdminMetrics(params: {
  students: Student[];
  courses: Course[];
  instructorsCount: number;
  enrollments: Enrollment[];
  payments: Payment[];
  examAttempts: ExamAttempt[];
  certificates: Certificate[];
  period: AnalyticsPeriod;
  customStart?: string;
  customEnd?: string;
  now?: Date;
}) {
  const {
    students,
    courses,
    instructorsCount,
    enrollments,
    payments,
    examAttempts,
    certificates,
    period,
    customStart,
    customEnd,
    now = new Date(),
  } = params;

  const pStudents = filterByPeriod(students, (s) => s.createdAt, period, customStart, customEnd, now);
  const pEnrollments = filterByPeriod(enrollments, (e) => e.enrolledAt, period, customStart, customEnd, now);
  const pPayments = filterByPeriod(payments, (p) => p.paidAt, period, customStart, customEnd, now);
  const pAttempts = filterByPeriod(
    examAttempts.filter((a) => a.status === 'graded'),
    (a) => a.gradedAt || a.startedAt,
    period,
    customStart,
    customEnd,
    now
  );
  const pCertificates = filterByPeriod(
    certificates.filter((c) => c.status === 'valid'),
    (c) => c.issuedAt,
    period,
    customStart,
    customEnd,
    now
  );

  const revenueCollected = pPayments
    .filter((p) => p.status === 'Validé')
    .reduce((sum, p) => sum + p.amount, 0);

  const expectedRevenue = pEnrollments
    .filter((e) => !['Archivé', 'Suspendu'].includes(e.status))
    .reduce((sum, e) => sum + Math.max(0, e.totalDue - e.discountAmount - e.scholarshipAmount), 0);

  const receivables = pEnrollments
    .filter((e) => !['Archivé', 'Suspendu'].includes(e.status))
    .reduce(
      (sum, e) =>
        sum + Math.max(0, e.totalDue - e.discountAmount - e.scholarshipAmount - e.totalPaid),
      0
    );

  const passRate =
    pAttempts.length === 0
      ? 0
      : Math.round((pAttempts.filter((a) => a.passed).length / pAttempts.length) * 100);

  return {
    totalStudents: students.length,
    newStudents: pStudents.filter((s) => s.status === 'Nouveau' || s.status === 'En attente de validation').length,
    activeStudents: students.filter((s) => s.status === 'Actif' || s.status === 'Inscrit').length,
    suspendedStudents: students.filter((s) => s.status === 'Suspendu').length,
    totalCourses: courses.length,
    publishedCourses: courses.filter((c) => c.status === 'published').length,
    draftCourses: courses.filter((c) => c.status === 'draft' || c.status === 'preparing').length,
    suspendedCourses: courses.filter((c) => c.status === 'suspended').length,
    totalInstructors: instructorsCount,
    pendingEnrollments: pEnrollments.filter((e) =>
      ['Nouveau', 'En attente de validation', 'En attente de paiement'].includes(e.status)
    ).length,
    pendingPayments: pPayments.filter((p) => p.status === 'En attente').length,
    revenueCollected,
    expectedRevenue,
    receivables,
    passRate,
    certificatesIssued: pCertificates.length,
  };
}

export function formatMoney(amount: number, currency = 'HTG'): string {
  const formatted = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  return `${formatted} ${currency}`;
}

/**
 * Formate un numéro de téléphone vers une URI tel: valide (ex: +509 3355 1309 -> tel:+50933551309)
 */
export function formatTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  return `tel:${cleaned}`;
}

/**
 * Valide qu'une URL cartographique utilise uniquement le protocole HTTPS sécurisé
 */
export function sanitizeMapUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Formate la ligne synthétique des coordonnées officielles de l'établissement (sans inventer d'email)
 */
export function formatOfficialCoordinatesLine(settings: {
  address: string;
  phone: string;
  secondaryPhone?: string;
  email?: string;
}): string {
  const parts = [
    settings.address?.trim(),
    settings.phone?.trim(),
    settings.secondaryPhone?.trim(),
    settings.email?.trim(),
  ].filter((part): part is string => Boolean(part));
  return parts.join(' · ');
}

/**
 * Contrôle strict : seul un compte actif disposant réellement du rôle super_admin peut accéder à /super-admin
 */
export function canAccessSuperAdmin(
  user: { role: UserRole; isActive: boolean; mfaEnabled?: boolean } | null | undefined,
  options: { requireMfa: boolean; mfaVerified: boolean }
): boolean {
  if (!user || !user.isActive) return false;
  if (user.role !== 'super_admin') return false;
  if (options.requireMfa && user.mfaEnabled && !options.mfaVerified) return false;
  return true;
}

