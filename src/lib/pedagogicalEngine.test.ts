import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CPA_PASSING_SCORE_PERCENT,
  buildAttemptCorrectionSummary,
  buildSupervisionCsvReport,
  computeStudentCourseJourney,
  computeSuperAdminPedagogicalSupervision,
  evaluatePercentageStrict,
  formatReadingDuration,
  getEffectivePassingScore,
  isFinalExam,
  isUnlimitedAttempts,
  sanitizeCsvCell,
} from './pedagogicalEngine';
import { canUnlockModule, computeCourseProgress, gradeExamSubmission } from './domainRules';
import type {
  Certificate,
  Course,
  CourseModule,
  Enrollment,
  Exam,
  ExamAttempt,
  Lesson,
  LessonProgress,
  Student,
} from '../types/cpa';

const baseCourse: Course = {
  id: 'crs-1',
  code: 'INFO-101',
  slug: 'informatique-bureautique',
  title: 'Informatique Bureautique',
  categoryId: 'cat-1',
  level: 'Débutant',
  modality: 'En ligne',
  durationLabel: '8 semaines',
  durationHours: 40,
  priceNormal: 10000,
  currency: 'HTG',
  registrationFee: 1000,
  shortDescription: 'Formation complète.',
  fullDescription: 'Programme complet CPA.',
  objectives: ['Maîtriser Word et Excel'],
  admissionRequirements: ['Aucun'],
  targetAudience: 'Tout public',
  skillsAcquired: ['Bureautique'],
  coverImageUrl: '',
  status: 'published',
  certificateAvailable: true,
  passingScore: 75,
  instructorId: 'inst-1',
  isFeatured: true,
  isRecommended: true,
  maxSeats: 30,
  startDate: '2026-01-10',
  endDate: '2026-03-10',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const modules: CourseModule[] = [
  { id: 'm1', courseId: 'crs-1', title: 'Introduction', description: 'Bases', sortOrder: 1, isPublished: true },
  { id: 'm2', courseId: 'crs-1', title: 'Tableur Excel', description: 'Calculs', sortOrder: 2, isPublished: true },
  { id: 'm3', courseId: 'crs-1', title: 'Présentation', description: 'Diapos', sortOrder: 3, isPublished: true },
];

const lessons: Lesson[] = [
  {
    id: 'l1',
    moduleId: 'm1',
    courseId: 'crs-1',
    title: 'Découverte PC',
    contentType: 'text',
    textContent: 'Contenu leçon 1',
    durationMinutes: 15,
    sortOrder: 1,
    isFreePreview: true,
    isPublished: true,
    resources: [],
  },
  {
    id: 'l2',
    moduleId: 'm2',
    courseId: 'crs-1',
    title: 'Formules de base',
    contentType: 'text',
    textContent: 'Contenu leçon 2',
    durationMinutes: 20,
    sortOrder: 1,
    isFreePreview: false,
    isPublished: true,
    resources: [],
  },
  {
    id: 'l3',
    moduleId: 'm3',
    courseId: 'crs-1',
    title: 'Diaporamas',
    contentType: 'text',
    textContent: 'Contenu leçon 3',
    durationMinutes: 20,
    sortOrder: 1,
    isFreePreview: false,
    isPublished: true,
    resources: [],
  },
];

const ch1Exam: Exam = {
  id: 'ex-m1',
  courseId: 'crs-1',
  moduleId: 'm1',
  title: 'Examen Chapitre 1',
  description: 'Validation Ch1',
  durationMinutes: 20,
  passingScore: 75,
  maxAttempts: 0,
  isPublished: true,
  resultsPublished: true,
  questions: [
    {
      id: 'q1',
      examId: 'ex-m1',
      questionType: 'single_choice',
      prompt: 'Raccourci copier ?',
      options: ['Ctrl+C', 'Ctrl+V'],
      correctAnswers: ['Ctrl+C'],
      explanation: 'Ctrl+C copie la sélection.',
      points: 80,
      sortOrder: 1,
    },
    {
      id: 'q2',
      examId: 'ex-m1',
      questionType: 'true_false',
      prompt: 'Un tableur sert aux calculs ?',
      options: ['Vrai', 'Faux'],
      correctAnswers: ['Vrai'],
      explanation: 'Oui.',
      points: 20,
      sortOrder: 2,
    },
  ],
};

const ch2Exam: Exam = {
  ...ch1Exam,
  id: 'ex-m2',
  moduleId: 'm2',
  title: 'Examen Chapitre 2',
  questions: ch1Exam.questions.map((q) => ({ ...q, id: `${q.id}-m2`, examId: 'ex-m2' })),
};

const ch3Exam: Exam = {
  ...ch1Exam,
  id: 'ex-m3',
  moduleId: 'm3',
  title: 'Examen Chapitre 3',
  questions: ch1Exam.questions.map((q) => ({ ...q, id: `${q.id}-m3`, examId: 'ex-m3' })),
};

const finalExam: Exam = {
  ...ch1Exam,
  id: 'ex-final',
  moduleId: undefined,
  title: 'Examen Final',
  questions: ch1Exam.questions.map((q) => ({ ...q, id: `${q.id}-fin`, examId: 'ex-final' })),
};

const allExams = [ch1Exam, ch2Exam, ch3Exam, finalExam];

const student: Student = {
  id: 'stu-1',
  studentCode: 'CPA-2026-0001',
  firstName: 'Jean',
  lastName: 'Baptiste',
  birthDate: '2000-01-01',
  phone: '+509 3400-0000',
  email: 'jean@cpa.ht',
  address: 'Port-de-Paix',
  city: 'Port-de-Paix',
  country: 'Haïti',
  educationLevel: 'Secondaire',
  termsAcceptedAt: '2026-01-05T10:00:00.000Z',
  status: 'Actif',
  favorites: [],
  wishlist: [],
  createdAt: '2026-01-05T10:00:00.000Z',
};

const enrollment: Enrollment = {
  id: 'enr-1',
  studentId: 'stu-1',
  courseId: 'crs-1',
  paymentPlan: 'full',
  totalDue: 10000,
  totalPaid: 10000,
  discountAmount: 0,
  scholarshipAmount: 0,
  status: 'Inscrit',
  accessGranted: true,
  enrolledAt: '2026-01-05T10:00:00.000Z',
};

test('strict 75% threshold never rounds 74.99% up to passing', () => {
  assert.equal(CPA_PASSING_SCORE_PERCENT, 75);
  assert.equal(getEffectivePassingScore({ passingScore: 60 }), 75);
  assert.equal(getEffectivePassingScore({ passingScore: 80 }), 80);

  const borderlineFail = evaluatePercentageStrict(74.99, 100, 75);
  assert.equal(borderlineFail.passed, false);
  assert.equal(borderlineFail.percentage < 75, true);

  const strictNineNine = evaluatePercentageStrict(7499, 10000, 75);
  assert.equal(strictNineNine.passed, false);
  assert.equal(strictNineNine.percentage, 74.99);

  const exactPass = evaluatePercentageStrict(75, 100, 75);
  assert.equal(exactPass.passed, true);
  assert.equal(exactPass.percentage, 75);

  assert.equal(isFinalExam(finalExam), true);
  assert.equal(isFinalExam(ch1Exam), false);
  assert.equal(isUnlimitedAttempts(0), true);
  assert.equal(isUnlimitedAttempts(3), false);
});

test('failing chapter 1 (<75%) keeps chapter 2 locked; passing at >=75% unlocks chapter 2 and updates chapter progress', () => {
  const progressDoneCh1: LessonProgress[] = [
    {
      id: 'lp-1',
      studentId: 'stu-1',
      courseId: 'crs-1',
      lessonId: 'l1',
      isCompleted: true,
      watchPercent: 100,
      lastPositionSeconds: 0,
      timeSpentMinutes: 18,
      personalNotes: '',
      updatedAt: '2026-01-10T10:00:00.000Z',
    },
  ];

  const failedAttempt: ExamAttempt = {
    id: 'att-fail',
    examId: 'ex-m1',
    courseId: 'crs-1',
    studentId: 'stu-1',
    attemptNumber: 1,
    startedAt: '2026-01-10T10:15:00.000Z',
    submittedAt: '2026-01-10T10:20:00.000Z',
    answers: [],
    scoreObtained: 60,
    scoreMax: 100,
    percentage: 60,
    passed: false,
    status: 'graded',
  };

  // Before passing ch1: ch2 locked, progress = 0%
  const lockBefore = canUnlockModule({
    module: modules[1],
    allModules: modules,
    allLessons: lessons,
    progressRecords: progressDoneCh1,
    studentId: 'stu-1',
    exams: allExams,
    attempts: [failedAttempt],
  });
  assert.equal(lockBefore.unlocked, false);

  const journeyFail = computeStudentCourseJourney({
    course: baseCourse,
    studentId: 'stu-1',
    modules,
    lessons,
    progressRecords: progressDoneCh1,
    exams: allExams,
    attempts: [failedAttempt],
    enrollment,
  });
  assert.equal(journeyFail.chapters[0].status, 'Examen échoué');
  assert.equal(journeyFail.chapters[1].status, 'Chapitre verrouillé');
  assert.equal(journeyFail.chapterCompletionPercent, 0);
  assert.equal(journeyFail.finalExamUnlocked, false);

  // Retake and pass with 80%
  const graded = gradeExamSubmission(ch1Exam, { q1: ['Ctrl+C'], q2: ['Faux'] });
  assert.equal(graded.scoreObtained, 80);
  assert.equal(graded.percentage, 80);
  assert.equal(graded.passed, true);

  const passedAttempt: ExamAttempt = {
    id: 'att-pass-1',
    examId: 'ex-m1',
    courseId: 'crs-1',
    studentId: 'stu-1',
    attemptNumber: 2,
    startedAt: '2026-01-10T10:25:00.000Z',
    submittedAt: '2026-01-10T10:30:00.000Z',
    answers: graded.answers,
    scoreObtained: graded.scoreObtained,
    scoreMax: graded.scoreMax,
    percentage: graded.percentage,
    passed: graded.passed,
    status: 'graded',
  };

  const lockAfter = canUnlockModule({
    module: modules[1],
    allModules: modules,
    allLessons: lessons,
    progressRecords: progressDoneCh1,
    studentId: 'stu-1',
    exams: allExams,
    attempts: [failedAttempt, passedAttempt],
  });
  assert.equal(lockAfter.unlocked, true);

  const progAfter = computeCourseProgress({
    courseId: 'crs-1',
    studentId: 'stu-1',
    modules,
    lessons,
    progressRecords: progressDoneCh1,
    exams: allExams,
    attempts: [failedAttempt, passedAttempt],
  });
  assert.equal(progAfter.validatedModules, 1);
  assert.equal(progAfter.percentage, 33);

  // Correction summary exposes counts & explanation cleanly after submission
  const correction = buildAttemptCorrectionSummary(ch1Exam, passedAttempt);
  assert.equal(correction.correctCount, 1);
  assert.equal(correction.wrongCount, 1);
  assert.equal(correction.unansweredCount, 0);
  assert.equal(correction.items[0].question.explanation, 'Ctrl+C copie la sélection.');
});

test('final exam remains locked until all 3 chapters are validated; failing final blocks cert; passing >=75% unlocks automatic cert', () => {
  const allProgress: LessonProgress[] = lessons.map((l, i) => ({
    id: `lp-${i}`,
    studentId: 'stu-1',
    courseId: 'crs-1',
    lessonId: l.id,
    isCompleted: true,
    watchPercent: 100,
    lastPositionSeconds: 0,
    timeSpentMinutes: 25,
    personalNotes: '',
    updatedAt: '2026-01-11T10:00:00.000Z',
  }));

  const chapterPassAttempts: ExamAttempt[] = ['ex-m1', 'ex-m2', 'ex-m3'].map((exId, idx) => ({
    id: `pass-${idx}`,
    examId: exId,
    courseId: 'crs-1',
    studentId: 'stu-1',
    attemptNumber: 1,
    startedAt: '2026-01-11T10:00:00.000Z',
    submittedAt: '2026-01-11T10:10:00.000Z',
    answers: [],
    scoreObtained: 80,
    scoreMax: 100,
    percentage: 80,
    passed: true,
    status: 'graded',
  }));

  // Chapter exams passed, final failed at 70%
  const finalFail: ExamAttempt = {
    id: 'fin-fail',
    examId: 'ex-final',
    courseId: 'crs-1',
    studentId: 'stu-1',
    attemptNumber: 1,
    startedAt: '2026-01-12T09:00:00.000Z',
    submittedAt: '2026-01-12T09:15:00.000Z',
    answers: [],
    scoreObtained: 70,
    scoreMax: 100,
    percentage: 70,
    passed: false,
    status: 'graded',
  };

  const journeyBeforePass = computeStudentCourseJourney({
    course: baseCourse,
    studentId: 'stu-1',
    modules,
    lessons,
    progressRecords: allProgress,
    exams: allExams,
    attempts: [...chapterPassAttempts, finalFail],
    enrollment,
  });
  assert.equal(journeyBeforePass.finalExamUnlocked, true);
  assert.equal(journeyBeforePass.finalExamStatus, 'Échoué');
  assert.equal(journeyBeforePass.canReceiveAutomaticCertificate, false);

  // Retake final and get 85%
  const finalPass: ExamAttempt = {
    id: 'fin-pass',
    examId: 'ex-final',
    courseId: 'crs-1',
    studentId: 'stu-1',
    attemptNumber: 2,
    startedAt: '2026-01-12T09:20:00.000Z',
    submittedAt: '2026-01-12T09:35:00.000Z',
    answers: [],
    scoreObtained: 85,
    scoreMax: 100,
    percentage: 85,
    passed: true,
    status: 'graded',
  };

  const journeyAdmis = computeStudentCourseJourney({
    course: baseCourse,
    studentId: 'stu-1',
    modules,
    lessons,
    progressRecords: allProgress,
    exams: allExams,
    attempts: [...chapterPassAttempts, finalFail, finalPass],
    enrollment,
  });
  assert.equal(journeyAdmis.finalExamStatus, 'Admis');
  assert.equal(journeyAdmis.admissionLabel, 'Admis');
  assert.equal(journeyAdmis.canReceiveAutomaticCertificate, true);
  assert.equal(journeyAdmis.totalReadingMinutes, 75);
});

test('legacy student with valid certificate or progress in chapter 3 stays unlocked cleanly', () => {
  const cert: Certificate = {
    id: 'cert-legacy',
    certificateNumber: 'CPA-2025-9999',
    studentId: 'stu-1',
    studentFullName: 'Jean Baptiste',
    courseId: 'crs-1',
    courseTitle: 'Informatique Bureautique',
    durationLabel: '8 semaines',
    finalScore: 88,
    issuedAt: '2025-12-01T12:00:00.000Z',
    status: 'valid',
    issuanceMode: 'automatic',
    authorizedSignatory: 'Direction CPA',
    verificationHash: 'HASH123',
  };

  const lockCh3 = canUnlockModule({
    module: modules[2],
    allModules: modules,
    allLessons: lessons,
    progressRecords: [],
    studentId: 'stu-1',
    exams: allExams,
    attempts: [],
    certificates: [cert],
  });
  assert.equal(lockCh3.unlocked, true);
});

test('SuperAdmin supervision metrics, inactivity detection, reading formatting, and CSV sanitization work accurately', () => {
  assert.equal(formatReadingDuration(45), '45 min');
  assert.equal(formatReadingDuration(75), '1 h 15 min');
  assert.equal(sanitizeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');

  const now = new Date('2026-02-01T12:00:00.000Z');
  const inactiveStudent: Student = {
    ...student,
    id: 'stu-2',
    studentCode: 'CPA-2026-0002',
    firstName: '=Dangerous',
    lastName: 'User',
    email: 'stu2@cpa.ht',
  };
  const enr2: Enrollment = {
    ...enrollment,
    id: 'enr-2',
    studentId: 'stu-2',
  };

  const recentProgress: LessonProgress[] = [
    {
      id: 'lp-r1',
      studentId: 'stu-1',
      courseId: 'crs-1',
      lessonId: 'l1',
      isCompleted: true,
      watchPercent: 100,
      lastPositionSeconds: 0,
      timeSpentMinutes: 40,
      personalNotes: '',
      updatedAt: '2026-01-30T10:00:00.000Z',
    },
  ];

  const sup = computeSuperAdminPedagogicalSupervision({
    students: [student, inactiveStudent],
    courses: [baseCourse],
    modules,
    lessons,
    progressRecords: recentProgress,
    exams: allExams,
    attempts: [],
    enrollments: [enrollment, enr2],
    certificates: [],
    auditLogs: [],
    securityEvents: [],
    now,
  });

  assert.equal(sup.metrics.totalEnrolledStudents, 2);
  assert.equal(sup.metrics.activeStudents, 1);
  assert.equal(sup.metrics.inactiveStudents, 1);
  assert.equal(sup.metrics.publishedCoursesCount, 1);

  const csv = buildSupervisionCsvReport(sup.rows);
  assert.equal(csv.includes('"\'=Dangerous User"'), true);
});
