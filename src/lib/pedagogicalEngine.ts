import type {
  AuditLog,
  Certificate,
  Course,
  CourseModule,
  Enrollment,
  Exam,
  ExamAttempt,
  ExamQuestion,
  Lesson,
  LessonProgress,
  SecurityEvent,
  Student,
} from '../types/cpa';

export const CPA_PASSING_SCORE_PERCENT = 75;
export const INACTIVE_STUDENT_DAYS_THRESHOLD = 7;

export type ChapterJourneyStatus =
  | 'Non commencé'
  | 'En cours de lecture'
  | 'Lecture terminée'
  | 'Examen à passer'
  | 'Examen échoué'
  | 'Chapitre validé'
  | 'Chapitre verrouillé';

export type FinalExamJourneyStatus =
  | 'Non configuré'
  | 'Verrouillé'
  | 'Disponible'
  | 'En attente de correction'
  | 'Échoué'
  | 'Admis';

export interface ChapterJourneyItem {
  chapterNumber: number;
  module: CourseModule;
  status: ChapterJourneyStatus;
  unlocked: boolean;
  unlockReason?: string;
  lessonsTotal: number;
  lessonsCompleted: number;
  allLessonsCompleted: boolean;
  readingMinutes: number;
  lastActivityAt?: string;
  chapterExam?: Exam;
  attemptsCount: number;
  bestScore: number | null;
  lastAttempt?: ExamAttempt;
  hasPendingReview: boolean;
  passed: boolean;
  legacyGrandfathered: boolean;
}

export interface StudentCourseJourney {
  course: Course;
  studentId: string;
  chapters: ChapterJourneyItem[];
  totalChapters: number;
  validatedChapters: number;
  chapterCompletionPercent: number;
  lessonCompletionPercent: number;
  totalReadingMinutes: number;
  averageExamScore: number | null;
  finalExam?: Exam;
  finalExamStatus: FinalExamJourneyStatus;
  finalExamUnlocked: boolean;
  finalExamUnlockReason?: string;
  finalExamAttemptsCount: number;
  finalExamBestScore: number | null;
  finalExamLastAttempt?: ExamAttempt;
  finalExamPassed: boolean;
  certificate?: Certificate;
  canReceiveAutomaticCertificate: boolean;
  admissionLabel: 'Admis' | 'En attente de correction' | 'Ajourné / À reprendre' | 'En cours';
  lastActivityAt?: string;
}

export interface ExamQuestionCorrectionItem {
  question: ExamQuestion;
  studentResponse: string[];
  expectedAnswers: string[];
  pointsAwarded: number;
  isAutoGraded: boolean;
  isAnswered: boolean;
  isCorrect: boolean;
  instructorComment?: string;
}

export interface AttemptCorrectionSummary {
  attempt: ExamAttempt;
  exam: Exam;
  scoreObtained: number;
  scoreMax: number;
  percentage: number;
  passingScore: number;
  passed: boolean;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  items: ExamQuestionCorrectionItem[];
}

export interface PedagogicalTimelineEvent {
  id: string;
  timestamp: string;
  category: 'login' | 'reading' | 'lesson' | 'exam' | 'certificate' | 'override';
  title: string;
  detail: string;
  courseId?: string;
}

export interface StudentSupervisionRow {
  student: Student;
  course: Course;
  enrollment: Enrollment;
  journey: StudentCourseJourney;
  lastLoginAt?: string;
  lastActivityAt?: string;
  daysSinceLastActivity: number | null;
  isActive7Days: boolean;
  isInactive: boolean;
  hasFailedAnyExam: boolean;
  chapterSummaryLabel: string;
  timeline: PedagogicalTimelineEvent[];
}

export interface SuperAdminPedagogyMetrics {
  totalEnrolledStudents: number;
  activeStudents: number;
  inactiveStudents: number;
  studentsInTraining: number;
  studentsCompletedAllChapters: number;
  studentsPassedFinalExam: number;
  studentsWaitingFinalExam: number;
  studentsFailedExam: number;
  certificatesIssued: number;
  publishedCoursesCount: number;
  globalPassRate: number;
  averageStudentProgression: number;
}

/**
 * Retourne le seuil de validation officiel CPA (>= 75% par défaut).
 */
export function getEffectivePassingScore(exam?: Pick<Exam, 'passingScore'> | null): number {
  const configured = Number(exam?.passingScore ?? CPA_PASSING_SCORE_PERCENT);
  if (!Number.isFinite(configured) || configured < CPA_PASSING_SCORE_PERCENT) {
    return CPA_PASSING_SCORE_PERCENT;
  }
  return Math.min(100, configured);
}

/**
 * Calcule un pourcentage fiable sans jamais arrondir une note < seuil vers une fausse réussite.
 * Ex: 74.9 / 100 avec seuil 75% -> percentage = 74.9 (ou 74.99 max), passed = false.
 */
export function evaluatePercentageStrict(
  scoreObtained: number,
  scoreMax: number,
  passingScore = CPA_PASSING_SCORE_PERCENT
): { rawPercentage: number; percentage: number; passed: boolean } {
  if (!Number.isFinite(scoreMax) || scoreMax <= 0) {
    return { rawPercentage: 0, percentage: 0, passed: false };
  }
  const clampedObtained = Math.max(0, Math.min(scoreMax, Number.isFinite(scoreObtained) ? scoreObtained : 0));
  const rawPercentage = (clampedObtained / scoreMax) * 100;
  const threshold = Math.max(CPA_PASSING_SCORE_PERCENT, passingScore);
  const passed = rawPercentage + 1e-9 >= threshold;

  let percentage = Math.round(rawPercentage * 100) / 100;
  if (!passed && percentage >= threshold) {
    percentage = Math.floor(rawPercentage * 100) / 100;
    if (percentage >= threshold) {
      percentage = Number((threshold - 0.01).toFixed(2));
    }
  }
  if (passed && percentage < threshold) {
    percentage = threshold;
  }

  return { rawPercentage, percentage, passed };
}

export function isFinalExam(exam: Pick<Exam, 'moduleId'>): boolean {
  return !exam.moduleId || exam.moduleId.trim() === '';
}

export function isUnlimitedAttempts(maxAttempts?: number | null): boolean {
  return typeof maxAttempts !== 'number' || !Number.isFinite(maxAttempts) || maxAttempts <= 0;
}

export function formatReadingDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes || 0));
  if (safe < 60) return `${safe} min`;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours} h` : `${hours} h ${String(mins).padStart(2, '0')} min`;
}

/**
 * Construit le parcours complet chapitre par chapitre + examen final d'un étudiant pour une formation.
 * Préserve intelligemment les acquis des étudiants existants déjà diplômés ou ayant progressé avant la mise à jour.
 */
export function computeStudentCourseJourney(params: {
  course: Course;
  studentId: string;
  modules: CourseModule[];
  lessons: Lesson[];
  progressRecords: LessonProgress[];
  exams: Exam[];
  attempts: ExamAttempt[];
  certificates?: Certificate[];
  enrollment?: Enrollment;
}): StudentCourseJourney {
  const {
    course,
    studentId,
    modules,
    lessons,
    progressRecords,
    exams,
    attempts,
    certificates = [],
    enrollment,
  } = params;

  const courseModules = modules
    .filter((m) => m.courseId === course.id && m.isPublished)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const courseLessons = lessons.filter((l) => l.courseId === course.id && l.isPublished);
  const studentProgress = progressRecords.filter(
    (p) => p.courseId === course.id && p.studentId === studentId
  );
  const progressByLessonId = new Map<string, LessonProgress>(
    studentProgress.map((p) => [p.lessonId, p])
  );

  const courseExams = exams.filter((e) => e.courseId === course.id && e.isPublished);
  const studentAttempts = attempts.filter(
    (a) => a.courseId === course.id && a.studentId === studentId
  );

  const validCert = certificates.find(
    (c) => c.courseId === course.id && c.studentId === studentId && c.status === 'valid'
  );

  // Détection de progression historique dans des chapitres ultérieurs (compatibilité non-destructive §13)
  let highestLegacyChapterIdx = -1;
  if (validCert) {
    highestLegacyChapterIdx = courseModules.length - 1;
  } else {
    courseModules.forEach((mod, idx) => {
      const mLessons = courseLessons.filter((l) => l.moduleId === mod.id);
      const hasAnyProgressInMod = mLessons.some((l) => {
        const p = progressByLessonId.get(l.id);
        return Boolean(p && (p.isCompleted || p.timeSpentMinutes > 0 || p.lastPositionSeconds > 0));
      });
      if (hasAnyProgressInMod) {
        highestLegacyChapterIdx = Math.max(highestLegacyChapterIdx, idx);
      }
    });
  }

  const chapters: ChapterJourneyItem[] = [];
  let previousChapterValidated = true;
  let previousChapterTitle = '';

  courseModules.forEach((mod, index) => {
    const chapterNumber = index + 1;
    const mLessons = courseLessons
      .filter((l) => l.moduleId === mod.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const lessonsTotal = mLessons.length;
    const lessonsCompleted = mLessons.filter((l) => progressByLessonId.get(l.id)?.isCompleted).length;
    const allLessonsCompleted = lessonsTotal > 0 ? lessonsCompleted === lessonsTotal : true;

    const readingMinutes = mLessons.reduce(
      (sum, l) => sum + (progressByLessonId.get(l.id)?.timeSpentMinutes ?? 0),
      0
    );

    const modTimestamps = mLessons
      .map((l) => progressByLessonId.get(l.id)?.updatedAt)
      .filter((t): t is string => Boolean(t));

    const chapterExam = courseExams.find((e) => e.moduleId === mod.id);
    const examAttempts = chapterExam
      ? studentAttempts
          .filter((a) => a.examId === chapterExam.id)
          .sort((a, b) => b.attemptNumber - a.attemptNumber)
      : [];

    const effectiveThreshold = getEffectivePassingScore(chapterExam);
    const gradedAttempts = examAttempts.filter((a) => a.status === 'graded');
    const bestScore =
      gradedAttempts.length > 0
        ? Math.max(...gradedAttempts.map((a) => a.percentage))
        : null;
    const lastAttempt = examAttempts[0];
    const hasPendingReview = examAttempts.some(
      (a) => a.status === 'pending_review' || a.status === 'submitted'
    );

    const passedExamDirectly = gradedAttempts.some(
      (a) => a.passed && a.percentage >= effectiveThreshold
    );

    // Compatibilité douce : si l'étudiant avait déjà un certificat valide avant la mise à niveau,
    // ou avait déjà commencé/complété un chapitre ultérieur avant la mise en place de l'examen de chapitre.
    const legacyGrandfathered =
      !passedExamDirectly &&
      (Boolean(validCert) || (index < highestLegacyChapterIdx && allLessonsCompleted));

    const chapterPassed = chapterExam
      ? passedExamDirectly || legacyGrandfathered
      : allLessonsCompleted;

    // Vérification prérequis explicite + ordre séquentiel strict
    let unlocked = true;
    let unlockReason: string | undefined;

    if (!previousChapterValidated && index > highestLegacyChapterIdx) {
      unlocked = false;
      unlockReason = `Validez d’abord le chapitre ${chapterNumber - 1} (« ${previousChapterTitle} ») avec au moins ${CPA_PASSING_SCORE_PERCENT}% à son examen.`;
    } else if (mod.prerequisiteModuleId) {
      const prereqChapter = chapters.find((c) => c.module.id === mod.prerequisiteModuleId);
      if (prereqChapter && !prereqChapter.passed && index > highestLegacyChapterIdx) {
        unlocked = false;
        unlockReason = `Validez d’abord le chapitre prérequis « ${prereqChapter.module.title} ».`;
      }
    }

    let status: ChapterJourneyStatus;
    if (!unlocked) {
      status = 'Chapitre verrouillé';
    } else if (chapterPassed && (allLessonsCompleted || passedExamDirectly || legacyGrandfathered)) {
      status = 'Chapitre validé';
    } else if (chapterExam) {
      if (hasPendingReview) {
        status = 'Examen à passer';
      } else if (examAttempts.length > 0 && !passedExamDirectly) {
        status = 'Examen échoué';
      } else if (allLessonsCompleted) {
        status = 'Examen à passer';
      } else if (lessonsCompleted > 0 || readingMinutes > 0 || modTimestamps.length > 0) {
        status = 'En cours de lecture';
      } else {
        status = 'Non commencé';
      }
    } else {
      if (allLessonsCompleted) {
        status = 'Chapitre validé';
      } else if (lessonsCompleted > 0 || readingMinutes > 0 || modTimestamps.length > 0) {
        status = 'En cours de lecture';
      } else {
        status = 'Non commencé';
      }
    }

    const attemptTimestamps = examAttempts
      .map((a) => a.submittedAt || a.startedAt)
      .filter(Boolean);
    const allTimestamps = [...modTimestamps, ...attemptTimestamps].sort((a, b) =>
      b.localeCompare(a)
    );

    chapters.push({
      chapterNumber,
      module: mod,
      status,
      unlocked,
      unlockReason,
      lessonsTotal,
      lessonsCompleted,
      allLessonsCompleted,
      readingMinutes,
      lastActivityAt: allTimestamps[0],
      chapterExam,
      attemptsCount: examAttempts.length,
      bestScore,
      lastAttempt,
      hasPendingReview,
      passed: status === 'Chapitre validé',
      legacyGrandfathered,
    });

    previousChapterValidated = status === 'Chapitre validé';
    previousChapterTitle = mod.title;
  });

  const totalChapters = chapters.length;
  const validatedChapters = chapters.filter((c) => c.status === 'Chapitre validé').length;
  const chapterCompletionPercent =
    totalChapters === 0 ? 0 : Math.round((validatedChapters / totalChapters) * 100);

  const totalLessons = courseLessons.length;
  const completedLessons = courseLessons.filter((l) => progressByLessonId.get(l.id)?.isCompleted).length;
  const lessonCompletionPercent =
    totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100);

  const totalReadingMinutes = studentProgress.reduce((s, p) => s + (p.timeSpentMinutes || 0), 0);

  const finalExam = courseExams.find((e) => isFinalExam(e));
  const finalExamAttempts = finalExam
    ? studentAttempts
        .filter((a) => a.examId === finalExam.id)
        .sort((a, b) => b.attemptNumber - a.attemptNumber)
    : [];
  const finalThreshold = getEffectivePassingScore(finalExam);
  const finalGradedAttempts = finalExamAttempts.filter((a) => a.status === 'graded');
  const finalExamBestScore =
    finalGradedAttempts.length > 0
      ? Math.max(...finalGradedAttempts.map((a) => a.percentage))
      : null;
  const finalExamLastAttempt = finalExamAttempts[0];
  const finalExamPending = finalExamAttempts.some(
    (a) => a.status === 'pending_review' || a.status === 'submitted'
  );
  const finalExamPassedDirectly = finalGradedAttempts.some(
    (a) => a.passed && a.percentage >= finalThreshold
  );
  const finalExamPassed = Boolean(finalExamPassedDirectly || validCert);

  const allChaptersValidated = totalChapters > 0 && validatedChapters === totalChapters;
  const finalExamUnlocked = Boolean(
    finalExam && (allChaptersValidated || finalExamAttempts.length > 0 || validCert)
  );
  const finalExamUnlockReason =
    !finalExam
      ? 'Aucun examen final publié pour le moment.'
      : !finalExamUnlocked
        ? `Validez d’abord tous les chapitres (${validatedChapters}/${totalChapters} validés) pour débloquer l’examen final.`
        : undefined;

  let finalExamStatus: FinalExamJourneyStatus = 'Non configuré';
  if (finalExam) {
    if (finalExamPassed) {
      finalExamStatus = 'Admis';
    } else if (!finalExamUnlocked) {
      finalExamStatus = 'Verrouillé';
    } else if (finalExamPending) {
      finalExamStatus = 'En attente de correction';
    } else if (finalExamAttempts.length > 0) {
      finalExamStatus = 'Échoué';
    } else {
      finalExamStatus = 'Disponible';
    }
  }

  // Moyenne des examens passés (meilleur score par examen noté)
  const gradedAllCourse = studentAttempts.filter((a) => a.status === 'graded');
  let averageExamScore: number | null = null;
  if (gradedAllCourse.length > 0) {
    const bestByExam = new Map<string, number>();
    for (const att of gradedAllCourse) {
      const prev = bestByExam.get(att.examId) ?? -1;
      if (att.percentage > prev) bestByExam.set(att.examId, att.percentage);
    }
    const vals = Array.from(bestByExam.values());
    averageExamScore = Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10;
  }

  const netDue = enrollment
    ? Math.max(0, enrollment.totalDue - enrollment.discountAmount - enrollment.scholarshipAmount)
    : 0;
  const financiallySettled = !enrollment || enrollment.totalPaid >= netDue;
  const canReceiveAutomaticCertificate = Boolean(
    course.certificateAvailable &&
      (!enrollment || enrollment.accessGranted) &&
      financiallySettled &&
      allChaptersValidated &&
      (finalExam ? finalExamPassed : true)
  );

  let admissionLabel: StudentCourseJourney['admissionLabel'] = 'En cours';
  if (finalExamPassed || validCert) {
    admissionLabel = 'Admis';
  } else if (finalExamStatus === 'En attente de correction') {
    admissionLabel = 'En attente de correction';
  } else if (finalExamStatus === 'Échoué') {
    admissionLabel = 'Ajourné / À reprendre';
  }

  const timestamps = [
    ...studentProgress.map((p) => p.updatedAt),
    ...studentAttempts.map((a) => a.submittedAt || a.startedAt),
    ...(validCert ? [validCert.issuedAt] : []),
  ]
    .filter((t): t is string => Boolean(t))
    .sort((a, b) => b.localeCompare(a));

  return {
    course,
    studentId,
    chapters,
    totalChapters,
    validatedChapters,
    chapterCompletionPercent,
    lessonCompletionPercent,
    totalReadingMinutes,
    averageExamScore,
    finalExam,
    finalExamStatus,
    finalExamUnlocked,
    finalExamUnlockReason,
    finalExamAttemptsCount: finalExamAttempts.length,
    finalExamBestScore,
    finalExamLastAttempt,
    finalExamPassed,
    certificate: validCert,
    canReceiveAutomaticCertificate,
    admissionLabel,
    lastActivityAt: timestamps[0],
  };
}

/**
 * Construit le corrigé détaillé question par question d'une tentative déjà soumise.
 * Ne doit jamais être utilisé avant soumission de l'examen.
 */
export function buildAttemptCorrectionSummary(
  exam: Exam,
  attempt: ExamAttempt
): AttemptCorrectionSummary {
  const sortedQuestions = [...exam.questions].sort((a, b) => a.sortOrder - b.sortOrder);
  const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));

  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const items: ExamQuestionCorrectionItem[] = sortedQuestions.map((q) => {
    const ans = answerMap.get(q.id);
    const studentResponse = (ans?.response ?? []).map((v) => v.trim()).filter(Boolean);
    const isAnswered = studentResponse.length > 0;
    const pointsAwarded = ans?.pointsAwarded ?? 0;
    const isCorrect = isAnswered && pointsAwarded >= q.points && q.points > 0;

    if (!isAnswered) {
      unansweredCount += 1;
    } else if (isCorrect) {
      correctCount += 1;
    } else {
      wrongCount += 1;
    }

    return {
      question: q,
      studentResponse,
      expectedAnswers: q.correctAnswers,
      pointsAwarded,
      isAutoGraded: ans?.isAutoGraded ?? true,
      isAnswered,
      isCorrect,
      instructorComment: ans?.instructorComment,
    };
  });

  return {
    attempt,
    exam,
    scoreObtained: attempt.scoreObtained,
    scoreMax: attempt.scoreMax,
    percentage: attempt.percentage,
    passingScore: getEffectivePassingScore(exam),
    passed: attempt.passed,
    correctCount,
    wrongCount,
    unansweredCount,
    items,
  };
}

/**
 * Calcule le tableau complet de supervision pédagogique pour le SUPERADMIN.
 */
export function computeSuperAdminPedagogicalSupervision(params: {
  students: Student[];
  courses: Course[];
  modules: CourseModule[];
  lessons: Lesson[];
  progressRecords: LessonProgress[];
  exams: Exam[];
  attempts: ExamAttempt[];
  enrollments: Enrollment[];
  certificates: Certificate[];
  auditLogs: AuditLog[];
  securityEvents: SecurityEvent[];
  now?: Date;
}): {
  metrics: SuperAdminPedagogyMetrics;
  rows: StudentSupervisionRow[];
} {
  const {
    students,
    courses,
    modules,
    lessons,
    progressRecords,
    exams,
    attempts,
    enrollments,
    certificates,
    auditLogs,
    securityEvents,
    now = new Date(),
  } = params;

  const lastLoginByEmail = new Map<string, string>();
  for (const ev of securityEvents) {
    if (ev.eventType !== 'login_success') continue;
    const key = ev.userEmail.trim().toLowerCase();
    const prev = lastLoginByEmail.get(key);
    if (!prev || ev.createdAt > prev) {
      lastLoginByEmail.set(key, ev.createdAt);
    }
  }

  const rows: StudentSupervisionRow[] = [];

  for (const enr of enrollments) {
    const student = students.find((s) => s.id === enr.studentId);
    const course = courses.find((c) => c.id === enr.courseId);
    if (!student || !course) continue;

    const journey = computeStudentCourseJourney({
      course,
      studentId: student.id,
      modules,
      lessons,
      progressRecords,
      exams,
      attempts,
      certificates,
      enrollment: enr,
    });

    const lastLoginAt = lastLoginByEmail.get(student.email.trim().toLowerCase());
    const studentAudit = auditLogs.filter(
      (log) =>
        (log.actorUserId && student.userId && log.actorUserId === student.userId) ||
        log.actorEmail.toLowerCase() === student.email.toLowerCase() ||
        (log.details?.studentId === student.id && log.details?.courseId === course.id)
    );

    const lastActivityCandidates = [
      journey.lastActivityAt,
      lastLoginAt,
      ...studentAudit.map((l) => l.createdAt),
    ].filter((d): d is string => Boolean(d));
    lastActivityCandidates.sort((a, b) => b.localeCompare(a));
    const lastActivityAt = lastActivityCandidates[0];

    const daysSinceLastActivity = lastActivityAt
      ? Math.max(
          0,
          Math.floor((now.getTime() - new Date(lastActivityAt).getTime()) / (1000 * 60 * 60 * 24))
        )
      : null;

    const isActive7Days =
      daysSinceLastActivity !== null && daysSinceLastActivity <= INACTIVE_STUDENT_DAYS_THRESHOLD;
    const isInactive =
      student.status !== 'Diplômé' &&
      !journey.finalExamPassed &&
      (daysSinceLastActivity === null || daysSinceLastActivity > INACTIVE_STUDENT_DAYS_THRESHOLD);

    const hasFailedAnyExam =
      journey.chapters.some((c) => c.status === 'Examen échoué') ||
      journey.finalExamStatus === 'Échoué';

    const timeline: PedagogicalTimelineEvent[] = [];
    if (lastLoginAt) {
      timeline.push({
        id: `login-${student.id}`,
        timestamp: lastLoginAt,
        category: 'login',
        title: 'Connexion plateforme',
        detail: `Dernière connexion enregistrée (${student.email})`,
      });
    }
    for (const lp of progressRecords.filter(
      (p) => p.studentId === student.id && p.courseId === course.id
    )) {
      const les = lessons.find((l) => l.id === lp.lessonId);
      timeline.push({
        id: `lp-${lp.id}`,
        timestamp: lp.completedAt || lp.updatedAt,
        category: lp.isCompleted ? 'lesson' : 'reading',
        title: lp.isCompleted ? 'Leçon complétée' : 'Lecture active enregistrée',
        detail: `${les?.title ?? 'Leçon'} (${formatReadingDuration(lp.timeSpentMinutes)})`,
        courseId: course.id,
      });
    }
    for (const att of attempts.filter(
      (a) => a.studentId === student.id && a.courseId === course.id
    )) {
      const ex = exams.find((e) => e.id === att.examId);
      timeline.push({
        id: `att-${att.id}`,
        timestamp: att.submittedAt || att.startedAt,
        category: 'exam',
        title: `${ex?.title ?? 'Examen'} (#${att.attemptNumber})`,
        detail:
          att.status === 'graded'
            ? `${att.scoreObtained}/${att.scoreMax} (${att.percentage}%) · ${att.passed ? 'Réussi' : 'Échoué'}`
            : 'Copie soumise — en attente de correction',
        courseId: course.id,
      });
    }
    for (const cert of certificates.filter(
      (c) => c.studentId === student.id && c.courseId === course.id
    )) {
      timeline.push({
        id: `cert-${cert.id}`,
        timestamp: cert.issuedAt,
        category: 'certificate',
        title: 'Certificat officiel généré',
        detail: `${cert.certificateNumber} · Score final ${cert.finalScore}%`,
        courseId: course.id,
      });
    }
    for (const log of studentAudit) {
      if (log.action === 'EXAM_GRADE_OVERRIDDEN' || log.action === 'READING_SESSION_RECORDED') {
        timeline.push({
          id: `audit-${log.id}`,
          timestamp: log.createdAt,
          category: log.action === 'EXAM_GRADE_OVERRIDDEN' ? 'override' : 'reading',
          title:
            log.action === 'EXAM_GRADE_OVERRIDDEN'
              ? 'Correction / Modification de note par SuperAdmin'
              : 'Session de lecture',
          detail: String(log.details?.reason ?? log.details?.lessonTitle ?? log.action),
          courseId: course.id,
        });
      }
    }
    timeline.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    rows.push({
      student,
      course,
      enrollment: enr,
      journey,
      lastLoginAt,
      lastActivityAt,
      daysSinceLastActivity,
      isActive7Days,
      isInactive,
      hasFailedAnyExam,
      chapterSummaryLabel: `${journey.validatedChapters}/${journey.totalChapters} chapitres`,
      timeline,
    });
  }

  const uniqueEnrolledStudentIds = new Set(rows.map((r) => r.student.id));
  const activeStudentIds = new Set(rows.filter((r) => r.isActive7Days).map((r) => r.student.id));
  const inactiveStudentIds = new Set(rows.filter((r) => r.isInactive).map((r) => r.student.id));

  const studentsCompletedAllChapters = rows.filter(
    (r) => r.journey.totalChapters > 0 && r.journey.validatedChapters === r.journey.totalChapters
  ).length;
  const studentsPassedFinalExam = rows.filter((r) => r.journey.finalExamPassed).length;
  const studentsWaitingFinalExam = rows.filter(
    (r) =>
      r.journey.finalExamStatus === 'Disponible' ||
      r.journey.finalExamStatus === 'En attente de correction'
  ).length;
  const studentsFailedExam = rows.filter((r) => r.hasFailedAnyExam).length;
  const studentsInTraining = rows.filter(
    (r) => !r.journey.finalExamPassed && r.enrollment.accessGranted
  ).length;

  const certificatesIssued = certificates.filter((c) => c.status === 'valid').length;
  const publishedCoursesCount = courses.filter((c) => c.status === 'published').length;

  const gradedAttempts = attempts.filter((a) => a.status === 'graded');
  const globalPassRate =
    gradedAttempts.length === 0
      ? 0
      : Math.round(
          (gradedAttempts.filter((a) => a.passed).length / gradedAttempts.length) * 100
        );

  const averageStudentProgression =
    rows.length === 0
      ? 0
      : Math.round(
          rows.reduce((sum, r) => sum + r.journey.chapterCompletionPercent, 0) / rows.length
        );

  return {
    metrics: {
      totalEnrolledStudents: uniqueEnrolledStudentIds.size,
      activeStudents: activeStudentIds.size,
      inactiveStudents: inactiveStudentIds.size,
      studentsInTraining,
      studentsCompletedAllChapters,
      studentsPassedFinalExam,
      studentsWaitingFinalExam,
      studentsFailedExam,
      certificatesIssued,
      publishedCoursesCount,
      globalPassRate,
      averageStudentProgression,
    },
    rows,
  };
}

/**
 * Neutralise les préfixes de formules tableur (=, +, -, @) et échappe les champs CSV.
 */
export function sanitizeCsvCell(value: unknown): string {
  let str = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildSupervisionCsvReport(rows: StudentSupervisionRow[]): string {
  const headers = [
    'Code Etudiant',
    'Nom Complet',
    'Email',
    'Formation',
    'Chapitres Valides',
    'Progression (%)',
    'Moyenne Examens (%)',
    'Examen Final (%)',
    'Statut Final',
    'Temps Lecture Total',
    'Certificat',
    'Derniere Activite',
  ];
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.student.studentCode,
        `${r.student.firstName} ${r.student.lastName}`,
        r.student.email,
        r.course.title,
        r.chapterSummaryLabel,
        `${r.journey.chapterCompletionPercent}%`,
        r.journey.averageExamScore ?? '—',
        r.journey.finalExamBestScore ?? '—',
        r.journey.admissionLabel,
        formatReadingDuration(r.journey.totalReadingMinutes),
        r.journey.certificate ? r.journey.certificate.certificateNumber : 'Non délivré',
        r.lastActivityAt ? new Date(r.lastActivityAt).toLocaleString('fr-FR') : 'Aucune',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  return `\uFEFF${lines.join('\n')}`;
}
