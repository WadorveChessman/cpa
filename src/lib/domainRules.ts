import type {
  AttendanceStatus,
  Certificate,
  Course,
  CourseModalityCode,
  CourseModalityConfig,
  CourseModule,
  CourseSession,
  CourseStatus,
  DiscountCode,
  Enrollment,
  Exam,
  ExamAnswerRecord,
  ExamAttempt,
  ExamQuestion,
  LearningEntitlement,
  Lesson,
  LessonProgress,
  OfflineAllowedActionType,
  Payment,
  RoleConfig,
  Scholarship,
  Student,
  StudentAttendance,
  UserRole,
} from '../types/cpa';
import {
  CPA_PASSING_SCORE_PERCENT,
  evaluatePercentageStrict,
  getEffectivePassingScore,
} from './pedagogicalEngine';

export const COURSE_STATUS_LABELS: Record<CourseStatus, string> = {
  published: 'Publiée',
  approved: 'Approuvée',
  in_review: 'En révision',
  preparing: 'En préparation',
  draft: 'Brouillon',
  suspended: 'Suspendue',
  archived: 'Archivée',
};

export const MODALITY_LABELS: Record<CourseModalityCode, string> = {
  online_video: 'En ligne — Vidéo',
  online_text: 'En ligne — Texte & Documentation',
  in_person: 'Présentiel sur campus',
  hybrid: 'Hybride (En ligne + Présentiel)',
};

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: 'Présent',
  absent: 'Absent',
  late: 'En retard',
  excused: 'Excusé',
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

export function validateCourseWorkflowTransition(
  fromStatus: CourseStatus,
  toStatus: CourseStatus,
  actorRole: UserRole
): { allowed: boolean; reason?: string } {
  if (fromStatus === toStatus) return { allowed: true };

  if (actorRole === 'super_admin' || actorRole === 'admin') {
    return { allowed: true };
  }

  if (actorRole === 'instructor') {
    const instructorAllowedTargets: CourseStatus[] = ['draft', 'preparing', 'in_review'];
    if (!instructorAllowedTargets.includes(toStatus)) {
      return {
        allowed: false,
        reason: 'Seul le Super Administrateur peut approuver, publier, suspendre ou archiver officiellement une formation.',
      };
    }
    return { allowed: true };
  }

  return { allowed: false, reason: 'Rôle non autorisé à modifier le statut d’une formation.' };
}

export function getDefaultModalityCodesForCourse(course: Course): CourseModalityCode[] {
  if (course.modality === 'Présentiel') return ['in_person'];
  if (course.modality === 'En ligne') return ['online_video', 'online_text'];
  return ['hybrid', 'online_video', 'online_text', 'in_person'];
}

export function getEnabledCourseModalities(
  course: Course | undefined,
  modalities: CourseModalityConfig[]
): CourseModalityConfig[] {
  if (!course) return [];
  const configured = modalities.filter((m) => m.courseId === course.id);
  if (configured.length > 0) {
    return configured.filter((m) => m.isEnabled);
  }
  return getDefaultModalityCodesForCourse(course).map((code) => ({
    id: `default-${course.id}-${code}`,
    courseId: course.id,
    modalityCode: code,
    isEnabled: true,
    maxSeats: course.maxSeats,
  }));
}

export function isModalitySelectableForCourse(
  course: Course | undefined,
  modalities: CourseModalityConfig[],
  chosenCode: CourseModalityCode
): boolean {
  const enabled = getEnabledCourseModalities(course, modalities);
  return enabled.some((m) => m.modalityCode === chosenCode);
}

export function getSelectableSessionsForCourse(params: {
  courseId: string;
  sessions: CourseSession[];
  enrollments: Enrollment[];
  chosenModality?: CourseModalityCode;
}): Array<CourseSession & { enrolledCount: number; remainingSeats: number; isFull: boolean }> {
  const { courseId, sessions, enrollments, chosenModality } = params;
  return sessions
    .filter(
      (s) =>
        s.courseId === courseId &&
        ['planned', 'open', 'in_progress'].includes(s.status) &&
        (!chosenModality || s.modalityCode === chosenModality || s.modalityCode === 'hybrid')
    )
    .map((session) => {
      const enrolledCount = enrollments.filter(
        (e) => e.sessionId === session.id && !['Suspendu', 'Archivé'].includes(e.status)
      ).length;
      const remainingSeats = Math.max(0, session.maxSeats - enrolledCount);
      return {
        ...session,
        enrolledCount,
        remainingSeats,
        isFull: remainingSeats === 0,
      };
    });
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
  if (course.status === 'in_review') {
    return {
      allowed: false,
      reason: 'Cette formation est en cours de révision académique par l’administration.',
    };
  }
  if (course.status === 'approved') {
    return {
      allowed: false,
      reason: 'Cette formation est approuvée et en attente de mise en ligne officielle.',
    };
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
  course: Course | undefined,
  entitlement?: LearningEntitlement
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
  if (entitlement && !entitlement.isActive && !enrollment.accessGranted) {
    return {
      allowed: false,
      reason: 'Accès verrouillé : validation administrative ou règlement du paiement requis.',
    };
  }
  const effectiveDue = Math.max(
    0,
    enrollment.totalDue - enrollment.discountAmount - enrollment.scholarshipAmount
  );
  const isFree = effectiveDue === 0;
  const hasServerEntitlement = Boolean(entitlement?.isActive) || enrollment.accessGranted;
  if (!hasServerEntitlement && !isFree) {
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
 * Évalue la progression réelle de lecture vidéo sans jamais marquer 100% à la simple ouverture.
 */
export function evaluateVideoWatchProgress(params: {
  watchedSeconds: number;
  durationSeconds: number;
  minWatchPercent?: number;
}): { watchPercent: number; meetsCompletionThreshold: boolean } {
  const { watchedSeconds, durationSeconds, minWatchPercent = 80 } = params;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return { watchPercent: 0, meetsCompletionThreshold: false };
  }
  if (!Number.isFinite(watchedSeconds) || watchedSeconds <= 0) {
    return { watchPercent: 0, meetsCompletionThreshold: false };
  }
  const clampedPercent = Math.min(100, Math.max(0, Math.round((watchedSeconds / durationSeconds) * 100)));
  const threshold = Math.min(100, Math.max(10, minWatchPercent));
  return {
    watchPercent: clampedPercent,
    meetsCompletionThreshold: clampedPercent >= threshold,
  };
}

/**
 * Vérifie si un chapitre est débloqué selon l'ordre séquentiel, les prérequis et l'examen de chapitre (>= 75%).
 */
export function canUnlockModule(params: {
  module: CourseModule;
  allModules: CourseModule[];
  allLessons: Lesson[];
  progressRecords: LessonProgress[];
  studentId: string;
  exams?: Exam[];
  attempts?: ExamAttempt[];
  certificates?: Certificate[];
}): { unlocked: boolean; reason?: string } {
  const {
    module,
    allModules,
    allLessons,
    progressRecords,
    studentId,
    exams = [],
    attempts = [],
    certificates = [],
  } = params;

  const hasValidCert = certificates.some(
    (c) => c.studentId === studentId && c.courseId === module.courseId && c.status === 'valid'
  );
  if (hasValidCert) return { unlocked: true };

  const completedSet = new Set(
    progressRecords
      .filter((p) => p.studentId === studentId && p.isCompleted)
      .map((p) => p.lessonId)
  );

  const orderedModules = [...allModules]
    .filter((m) => m.courseId === module.courseId && m.isPublished)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const targetIndex = orderedModules.findIndex((m) => m.id === module.id);

  // Compatibilité non-destructive : si l'étudiant a déjà une progression enregistrée dans ce chapitre ou après
  const hasProgressAtOrAfterTarget =
    targetIndex >= 0 &&
    orderedModules.slice(targetIndex).some((m) =>
      allLessons.some(
        (l) =>
          l.moduleId === m.id &&
          progressRecords.some(
            (p) =>
              p.studentId === studentId &&
              p.lessonId === l.id &&
              (p.isCompleted || p.timeSpentMinutes > 0 || p.lastPositionSeconds > 0)
          )
      )
    );

  const checkPrereqModuleValidated = (prereq: CourseModule): { ok: boolean; reason?: string } => {
    const prereqLessons = allLessons.filter((l) => l.moduleId === prereq.id && l.isPublished);
    const allDone = prereqLessons.length === 0 || prereqLessons.every((l) => completedSet.has(l.id));
    if (!allDone) {
      return {
        ok: false,
        reason: `Terminez d’abord le chapitre prérequis : « ${prereq.title} ».`,
      };
    }
    const chapterExam = exams.find((e) => e.moduleId === prereq.id && e.isPublished);
    if (chapterExam) {
      const threshold = getEffectivePassingScore(chapterExam);
      const passedExam = attempts.some(
        (a) =>
          a.examId === chapterExam.id &&
          a.studentId === studentId &&
          a.status === 'graded' &&
          a.passed &&
          a.percentage >= threshold
      );
      if (!passedExam) {
        return {
          ok: false,
          reason: `Réussissez l’examen du chapitre « ${prereq.title} » (minimum ${threshold}%) pour débloquer la suite.`,
        };
      }
    }
    return { ok: true };
  };

  if (module.prerequisiteModuleId) {
    const prereq = allModules.find((m) => m.id === module.prerequisiteModuleId);
    if (prereq && !hasProgressAtOrAfterTarget) {
      const check = checkPrereqModuleValidated(prereq);
      if (!check.ok) return { unlocked: false, reason: check.reason };
    }
  }

  // Verrouillage séquentiel automatique dès qu'un module précédent existe
  if (targetIndex > 0 && !hasProgressAtOrAfterTarget) {
    for (let i = 0; i < targetIndex; i += 1) {
      const prev = orderedModules[i];
      const prevLessons = allLessons.filter((l) => l.moduleId === prev.id && l.isPublished);
      const prevExam = exams.find((e) => e.moduleId === prev.id && e.isPublished);
      // Si des examens de chapitre sont configurés dans le cours, on applique la règle stricte leçons + examen >= 75%
      const courseHasAnyChapterExam = exams.some(
        (e) => e.courseId === module.courseId && e.isPublished && Boolean(e.moduleId)
      );
      if (prevExam || courseHasAnyChapterExam) {
        const check = checkPrereqModuleValidated(prev);
        if (!check.ok) return { unlocked: false, reason: check.reason };
      } else if (prevLessons.length > 0 && !prevLessons.every((l) => completedSet.has(l.id))) {
        return {
          unlocked: false,
          reason: `Complétez d’abord le chapitre « ${prev.title} ».`,
        };
      }
    }
  }

  return { unlocked: true };
}

export function computeStudentAttendanceRate(records: StudentAttendance[]): {
  total: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
  attendanceRate: number;
} {
  const total = records.length;
  const presentCount = records.filter((r) => r.status === 'present').length;
  const lateCount = records.filter((r) => r.status === 'late').length;
  const absentCount = records.filter((r) => r.status === 'absent').length;
  const excusedCount = records.filter((r) => r.status === 'excused').length;
  const attendanceRate =
    total === 0 ? 100 : Math.round(((presentCount + lateCount + excusedCount) / total) * 100);
  return { total, presentCount, lateCount, absentCount, excusedCount, attendanceRate };
}

/**
 * Calcule la progression pédagogique complète d'un étudiant sur une formation.
 * Lorsque des examens de chapitre existent, la progression est fondée sur les chapitres validés (>= 75%).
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
  validatedModules: number;
  chapterPercentage: number;
  percentage: number;
  totalMinutesSpent: number;
  averageExamScore: number | null;
  passedAllPublishedExams: boolean;
} {
  const { courseId, studentId, modules, lessons, progressRecords, exams, attempts } = params;
  const courseModules = modules
    .filter((m) => m.courseId === courseId && m.isPublished)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const courseLessons = lessons.filter((l) => l.courseId === courseId && l.isPublished);
  const completedSet = new Set(
    progressRecords
      .filter((p) => p.courseId === courseId && p.studentId === studentId && p.isCompleted)
      .map((p) => p.lessonId)
  );

  const completedLessons = courseLessons.filter((l) => completedSet.has(l.id)).length;
  const totalLessons = courseLessons.length;

  const courseExams = exams.filter((e) => e.courseId === courseId && e.isPublished);
  const studentAttempts = attempts.filter(
    (a) => a.courseId === courseId && a.studentId === studentId && a.status === 'graded'
  );

  let completedModules = 0;
  let validatedModules = 0;

  for (const mod of courseModules) {
    const modLessons = courseLessons.filter((l) => l.moduleId === mod.id);
    const lessonsDone = modLessons.length > 0 && modLessons.every((l) => completedSet.has(l.id));
    if (lessonsDone) {
      completedModules += 1;
    }
    const chapterExam = courseExams.find((e) => e.moduleId === mod.id);
    if (chapterExam) {
      const threshold = getEffectivePassingScore(chapterExam);
      const passedChapterExam = studentAttempts.some(
        (a) => a.examId === chapterExam.id && a.passed && a.percentage >= threshold
      );
      if (passedChapterExam) {
        validatedModules += 1;
      }
    } else if (lessonsDone) {
      validatedModules += 1;
    }
  }

  const chapterPercentage =
    courseModules.length === 0 ? 0 : Math.round((validatedModules / courseModules.length) * 100);
  const hasChapterExams = courseExams.some((e) => Boolean(e.moduleId));
  const percentage =
    hasChapterExams && courseModules.length > 0
      ? chapterPercentage
      : totalLessons === 0
        ? 0
        : Math.round((completedLessons / totalLessons) * 100);

  const totalMinutesSpent = progressRecords
    .filter((p) => p.courseId === courseId && p.studentId === studentId)
    .reduce((acc, p) => acc + (p.timeSpentMinutes || 0), 0);

  let averageExamScore: number | null = null;
  if (studentAttempts.length > 0) {
    const bestByExam = new Map<string, number>();
    for (const att of studentAttempts) {
      const prev = bestByExam.get(att.examId) ?? 0;
      if (att.percentage > prev) bestByExam.set(att.examId, att.percentage);
    }
    const vals = Array.from(bestByExam.values());
    averageExamScore = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  }

  const passedAllPublishedExams =
    courseExams.length === 0 ||
    courseExams.every((exam) => {
      const threshold = getEffectivePassingScore(exam);
      return studentAttempts.some(
        (a) => a.examId === exam.id && a.passed && a.percentage >= threshold
      );
    });

  return {
    totalLessons,
    completedLessons,
    totalModules: courseModules.length,
    completedModules,
    validatedModules,
    chapterPercentage,
    percentage,
    totalMinutesSpent,
    averageExamScore,
    passedAllPublishedExams,
  };
}

export function shuffleExamQuestions(questions: ExamQuestion[], seed?: string): ExamQuestion[] {
  const copy = [...questions];
  let state = 1337;
  if (seed) {
    for (let i = 0; i < seed.length; i += 1) {
      state = (state * 31 + seed.charCodeAt(i)) >>> 0;
    }
  }
  const nextRand = () => {
    if (!seed) return Math.random();
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Correction automatique des questions objectives (QCM, choix multiples, vrai/faux, réponse courte normée)
 * et mise en file de correction manuelle si des questions ouvertes/pratiques/cas existent.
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

    const isAlwaysManual =
      q.questionType === 'open_text' ||
      q.questionType === 'practical' ||
      q.questionType === 'case_study' ||
      (q.questionType === 'short_answer' && q.correctAnswers.length === 0);

    if (isAlwaysManual) {
      requiresManualReview = true;
      answers.push({
        questionId: q.id,
        response,
        pointsAwarded: 0,
        isAutoGraded: false,
      });
      continue;
    }

    if (q.questionType === 'short_answer') {
      const normalizedResponse = (response[0] ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
      const accepted = q.correctAnswers.map((a) => a.toLowerCase().replace(/\s+/g, ' ').trim());
      const isMatch = normalizedResponse.length > 0 && accepted.includes(normalizedResponse);
      const pointsAwarded = isMatch ? q.points : 0;
      scoreObtained += pointsAwarded;
      answers.push({
        questionId: q.id,
        response,
        pointsAwarded,
        isAutoGraded: true,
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

  const threshold = Math.max(CPA_PASSING_SCORE_PERCENT, getEffectivePassingScore(exam));
  const { percentage, passed: meetsThreshold } = evaluatePercentageStrict(
    scoreObtained,
    scoreMax,
    threshold
  );
  const passed = !requiresManualReview && meetsThreshold;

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
    draftCourses: courses.filter((c) => ['draft', 'preparing', 'in_review', 'approved'].includes(c.status)).length,
    inReviewCourses: courses.filter((c) => c.status === 'in_review').length,
    suspendedCourses: courses.filter((c) => c.status === 'suspended').length,
    totalInstructors: instructorsCount,
    pendingEnrollments: pEnrollments.filter((e) =>
      ['Nouveau', 'En attente de validation', 'En attente de paiement'].includes(e.status)
    ).length,
    pendingPayments: pPayments.filter((p) => ['En attente', 'En vérification'].includes(p.status)).length,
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

export function classifyTableRlsStatus(params: {
  ok: boolean;
  statusCode?: number;
  errorCode?: string;
  errorMessage?: string;
  isConfigured?: boolean;
}): import('../types/cpa').DiagnosticRlsState {
  if (params.isConfigured === false) return 'not_configured';
  if (params.ok) return 'accessible';
  const code = String(params.errorCode ?? params.statusCode ?? '');
  const msg = (params.errorMessage ?? '').toLowerCase();

  if (code === '42P17' || msg.includes('infinite recursion')) return 'rls_recursion';
  if (code === 'PGRST205' || code === '42P01' || msg.includes('could not find the table')) return 'missing_table';
  if (code === '42501' || code === '401' || code === '403' || msg.includes('permission denied') || msg.includes('row-level security')) {
    return 'rls_blocked';
  }
  if (code === 'NETWORK' || msg.includes('failed to fetch') || msg.includes('networkerror')) {
    return 'network_error';
  }
  return 'rls_blocked';
}

export function classifySupabaseDiagnosticSummary(params: {
  isConfigured: boolean;
  databaseReachable: boolean;
  tables: import('../types/cpa').TableDiagnosticResult[];
  storageOk: boolean;
}): import('../types/cpa').SupabaseDiagnosticReport['summary'] {
  const totalTables = params.tables.length;
  const okCount = params.tables.filter((t) => t.ok).length;
  const errorCount = totalTables - okCount;
  const rlsBlockedCount = params.tables.filter((t) => t.rlsState === 'rls_blocked').length;
  const hasRlsRecursion = params.tables.some((t) => t.rlsState === 'rls_recursion');
  const hasGrantError = rlsBlockedCount > 0;
  const hasMissingTables = params.tables.some((t) => t.rlsState === 'missing_table');

  let overallHealth: 'healthy' | 'degraded' | 'critical' | 'unconfigured' = 'healthy';
  if (!params.isConfigured) {
    overallHealth = 'unconfigured';
  } else if (!params.databaseReachable || hasRlsRecursion || hasMissingTables || okCount === 0) {
    overallHealth = 'critical';
  } else if (errorCount > 0 || !params.storageOk) {
    overallHealth = 'degraded';
  }

  return {
    totalTables,
    okCount,
    errorCount,
    rlsBlockedCount,
    hasRlsRecursion,
    hasGrantError,
    hasMissingTables,
    overallHealth,
  };
}

export function formatSupabaseAuthError(
  error: unknown,
  defaultInvalidMessage = 'Identifiants invalides.'
): string {
  const errObj = (error && typeof error === 'object' ? error : {}) as {
    code?: string;
    error_code?: string;
    message?: string;
    msg?: string;
    status?: number;
  };
  const code = String(errObj.error_code ?? errObj.code ?? '').toLowerCase();
  const msg = String(errObj.message ?? errObj.msg ?? '').toLowerCase();

  if (code === 'email_provider_disabled' || msg.includes('email logins are disabled')) {
    return 'Connexion par e-mail désactivée dans votre projet Supabase : activez Authentication → Providers → Email dans votre tableau de bord Supabase.';
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Adresse e-mail non confirmée dans Supabase Auth : confirmez ce compte dans Authentication → Users.';
  }
  if (code === 'over_request_rate_limit' || errObj.status === 429 || msg.includes('rate limit')) {
    return 'Trop de tentatives de connexion. Patientez quelques instants avant de réessayer.';
  }
  if (msg.includes('failed to fetch') || msg.includes('networkerror')) {
    return 'Connexion réseau vers Supabase impossible pour le moment.';
  }
  if (code === 'invalid_api_key' || msg.includes('invalid api key')) {
    return 'Clé API Supabase refusée : vérifiez VITE_SUPABASE_ANON_KEY.';
  }
  return defaultInvalidMessage;
}

