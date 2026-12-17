import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import {
  ATTENDANCE_LABELS,
  MODALITY_LABELS,
  canStudentAccessCourse,
  canUnlockModule,
  checkCertificateEligibility,
  computeCourseProgress,
  computeStudentAttendanceRate,
  shuffleExamQuestions,
} from '../lib/domainRules';
import {
  CPA_PASSING_SCORE_PERCENT,
  buildAttemptCorrectionSummary,
  computeStudentCourseJourney,
  formatReadingDuration,
  getEffectivePassingScore,
  isFinalExam,
  isUnlimitedAttempts,
} from '../lib/pedagogicalEngine';
import { plainTextToHtml, sanitizeRichHtml } from '../lib/htmlSanitizer';
import { getAssetAccessUrl } from '../lib/storageService';
import { VideoLessonPlayer } from '../components/VideoLessonPlayer';
import { PrintableCertificateModal } from '../components/PrintableDocuments';
import { AttemptCorrectionView } from '../components/AttemptCorrectionView';

export const LmsPlayerPage: React.FC<{
  slug: string;
  onNavigate: (path: string) => void;
}> = ({ slug, onNavigate }) => {
  const {
    db,
    currentStudent,
    markLessonComplete,
    trackReadingActivity,
    updateVideoProgress,
    saveLessonNotes,
    submitExamAttempt,
    issueCertificate,
  } = useCpa();

  const course = db.courses.find((c) => c.slug === slug);
  const enrollment =
    currentStudent && course
      ? db.enrollments.find((e) => e.studentId === currentStudent.id && e.courseId === course.id)
      : undefined;
  const entitlement = enrollment
    ? db.learningEntitlements.find((ent) => ent.enrollmentId === enrollment.id)
    : undefined;

  const access = canStudentAccessCourse(
    currentStudent ?? undefined,
    enrollment,
    course,
    entitlement
  );

  const modules = useMemo(
    () =>
      course
        ? db.modules
            .filter((m) => m.courseId === course.id && m.isPublished)
            .sort((a, b) => a.sortOrder - b.sortOrder)
        : [],
    [course, db.modules]
  );

  const orderedLessons = useMemo(() => {
    if (!course) return [];
    const list: typeof db.lessons = [];
    for (const mod of modules) {
      const mLessons = db.lessons
        .filter((l) => l.moduleId === mod.id && l.isPublished)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      list.push(...mLessons);
    }
    return list;
  }, [course, modules, db.lessons]);

  const courseExams = useMemo(
    () => (course ? db.exams.filter((e) => e.courseId === course.id && e.isPublished) : []),
    [course, db.exams]
  );

  const journey = useMemo(() => {
    if (!course || !currentStudent) return null;
    return computeStudentCourseJourney({
      course,
      studentId: currentStudent.id,
      modules,
      lessons: orderedLessons,
      progressRecords: db.lessonProgress,
      exams: courseExams,
      attempts: db.examAttempts,
      certificates: db.certificates,
      enrollment,
    });
  }, [
    course,
    currentStudent,
    modules,
    orderedLessons,
    db.lessonProgress,
    courseExams,
    db.examAttempts,
    db.certificates,
    enrollment,
  ]);

  const initialLessonId = useMemo(() => {
    if (!currentStudent || orderedLessons.length === 0) return orderedLessons[0]?.id ?? '';
    const completedSet = new Set(
      db.lessonProgress
        .filter((p) => p.studentId === currentStudent.id && p.isCompleted)
        .map((p) => p.lessonId)
    );
    const unlockedLessonIds = new Set(
      modules
        .filter((m) =>
          canUnlockModule({
            module: m,
            allModules: modules,
            allLessons: orderedLessons,
            progressRecords: db.lessonProgress,
            studentId: currentStudent.id,
            exams: courseExams,
            attempts: db.examAttempts,
            certificates: db.certificates,
          }).unlocked
        )
        .flatMap((m) => orderedLessons.filter((l) => l.moduleId === m.id).map((l) => l.id))
    );
    const nextUnfinished = orderedLessons.find(
      (l) => unlockedLessonIds.has(l.id) && !completedSet.has(l.id)
    );
    const firstUnlocked = orderedLessons.find((l) => unlockedLessonIds.has(l.id));
    return (nextUnfinished ?? firstUnlocked ?? orderedLessons[0]).id;
  }, [
    currentStudent,
    orderedLessons,
    modules,
    db.lessonProgress,
    courseExams,
    db.examAttempts,
    db.certificates,
  ]);

  const [activeView, setActiveView] = useState<
    { type: 'lesson'; id: string } | { type: 'exam'; id: string }
  >({
    type: 'lesson',
    id: initialLessonId,
  });
  const [isFocusMode, setIsFocusMode] = useState(false);

  useEffect(() => {
    if (activeView.type === 'lesson' && !activeView.id && initialLessonId) {
      setActiveView({ type: 'lesson', id: initialLessonId });
    }
  }, [activeView, initialLessonId]);

  const currentLesson =
    activeView.type === 'lesson'
      ? orderedLessons.find((l) => l.id === activeView.id) ?? orderedLessons[0]
      : undefined;

  const currentExam =
    activeView.type === 'exam' ? courseExams.find((e) => e.id === activeView.id) : undefined;

  const currentProgressRecord =
    currentStudent && currentLesson
      ? db.lessonProgress.find(
          (p) => p.studentId === currentStudent.id && p.lessonId === currentLesson.id
        )
      : undefined;

  const [notesDraft, setNotesDraft] = useState('');
  const [notesSavedToast, setNotesSavedToast] = useState<string | null>(null);
  const [lessonActionNotice, setLessonActionNotice] = useState<string | null>(null);
  const [interactiveAnswers, setInteractiveAnswers] = useState<Record<string, string>>({});
  const [interactiveChecked, setInteractiveChecked] = useState(false);
  const [downloadingResId, setDownloadingResId] = useState<string | null>(null);

  useEffect(() => {
    setNotesDraft(currentProgressRecord?.personalNotes ?? '');
    setNotesSavedToast(null);
    setInteractiveAnswers({});
    setInteractiveChecked(false);
  }, [currentLesson?.id, currentProgressRecord?.personalNotes]);

  const sanitizedLessonHtml = useMemo(() => {
    if (!currentLesson) return '';
    return sanitizeRichHtml(
      plainTextToHtml(currentLesson.htmlContent || currentLesson.textContent || '')
    );
  }, [currentLesson?.id, currentLesson?.htmlContent, currentLesson?.textContent]);

  // Suivi du temps actif de lecture (anti-doublon multi-onglets + inactivité 90s)
  const tabIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );
  const lastActivityTsRef = useRef<number>(Date.now());
  const activeSecondsBufferRef = useRef<number>(0);
  const openedLessonsRef = useRef<Set<string>>(new Set());

  const currentLessonChapter = useMemo(() => {
    if (!currentLesson || !journey) return undefined;
    return journey.chapters.find((c) => c.module.id === currentLesson.moduleId);
  }, [currentLesson, journey]);

  const isViewingUnlockedLesson = Boolean(
    activeView.type === 'lesson' &&
      currentLesson &&
      currentLessonChapter &&
      currentLessonChapter.unlocked &&
      access.allowed
  );

  const flushReadingBuffer = useCallback(
    (courseId: string, lessonId: string) => {
      const wholeMinutes = Math.floor(activeSecondsBufferRef.current / 60);
      if (wholeMinutes <= 0) return;
      activeSecondsBufferRef.current -= wholeMinutes * 60;
      void trackReadingActivity({
        courseId,
        lessonId,
        deltaMinutes: wholeMinutes,
        eventType: 'reading_heartbeat',
      });
    },
    [trackReadingActivity]
  );

  useEffect(() => {
    if (!isViewingUnlockedLesson || !course || !currentLesson || !currentStudent) return;

    const courseId = course.id;
    const lessonId = currentLesson.id;
    const lockKey = `cpa_reading_tab_lock_${currentStudent.id}`;

    if (!openedLessonsRef.current.has(lessonId)) {
      openedLessonsRef.current.add(lessonId);
      void trackReadingActivity({
        courseId,
        lessonId,
        deltaMinutes: 0,
        eventType: 'opened',
      });
    }

    const markUserActive = () => {
      lastActivityTsRef.current = Date.now();
    };

    const claimTabLockIfFree = (): boolean => {
      try {
        const now = Date.now();
        const raw = localStorage.getItem(lockKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { tabId?: string; ts?: number };
          if (parsed.tabId && parsed.tabId !== tabIdRef.current && parsed.ts && now - parsed.ts < 8000) {
            return false;
          }
        }
        localStorage.setItem(lockKey, JSON.stringify({ tabId: tabIdRef.current, ts: now }));
        return true;
      } catch {
        return true;
      }
    };

    const events = ['mousemove', 'keydown', 'scroll', 'click', 'touchstart', 'pointerdown'] as const;
    events.forEach((ev) => window.addEventListener(ev, markUserActive, { passive: true }));

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        lastActivityTsRef.current = Date.now();
        claimTabLockIfFree();
      } else {
        flushReadingBuffer(courseId, lessonId);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const tick = window.setInterval(() => {
      const now = Date.now();
      const isVisible = document.visibilityState === 'visible';
      const isRecentlyActive = now - lastActivityTsRef.current <= 90_000;
      if (!isVisible || !isRecentlyActive) return;
      if (!claimTabLockIfFree()) return;

      activeSecondsBufferRef.current += 5;
      if (activeSecondsBufferRef.current >= 60) {
        flushReadingBuffer(courseId, lessonId);
      }
    }, 5000);

    return () => {
      window.clearInterval(tick);
      events.forEach((ev) => window.removeEventListener(ev, markUserActive));
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      flushReadingBuffer(courseId, lessonId);
    };
  }, [
    isViewingUnlockedLesson,
    course,
    currentLesson,
    currentStudent,
    trackReadingActivity,
    flushReadingBuffer,
  ]);

  // État d'examen chronométré + sauvegarde brouillon + corrigé immédiat
  const [examStarted, setExamStarted] = useState(false);
  const [examStartedAtIso, setExamStartedAtIso] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [examResponses, setExamResponses] = useState<Record<string, string[]>>({});
  const [examFeedback, setExamFeedback] = useState<{
    tone: 'info' | 'success' | 'danger';
    text: string;
  } | null>(null);
  const [confirmIncompleteSubmit, setConfirmIncompleteSubmit] = useState(false);
  const [selectedReviewAttemptId, setSelectedReviewAttemptId] = useState<string | null>(null);
  const [autoIssuedCertBanner, setAutoIssuedCertBanner] = useState<string | null>(null);
  const [certModalId, setCertModalId] = useState<string | null>(null);

  const examDraftKey =
    currentStudent && currentExam
      ? `cpa_exam_draft_${currentStudent.id}_${currentExam.id}`
      : '';

  // Persist draft answers while taking exam
  useEffect(() => {
    if (!examStarted || !examDraftKey) return;
    try {
      localStorage.setItem(
        examDraftKey,
        JSON.stringify({ responses: examResponses, startedAtIso: examStartedAtIso })
      );
    } catch {
      // Ignore quota errors
    }
  }, [examStarted, examDraftKey, examResponses, examStartedAtIso]);

  const orderedExamQuestions = useMemo(() => {
    if (!currentExam) return [];
    const sorted = [...currentExam.questions].sort((a, b) => a.sortOrder - b.sortOrder);
    if (currentExam.shuffleQuestions && currentStudent) {
      return shuffleExamQuestions(sorted, `${currentStudent.id}-${currentExam.id}`);
    }
    return sorted;
  }, [currentExam, currentStudent]);

  const executeExamSubmit = useCallback(async () => {
    if (!currentExam || !course) return;
    setConfirmIncompleteSubmit(false);
    const res = await submitExamAttempt(
      currentExam.id,
      course.id,
      examResponses,
      examStartedAtIso || undefined
    );
    if (!res.ok || !res.attempt) {
      setExamFeedback({
        tone: 'danger',
        text: res.error ?? 'Erreur lors de la soumission de votre copie.',
      });
      return;
    }

    if (examDraftKey) {
      try {
        localStorage.removeItem(examDraftKey);
      } catch {
        // ignore
      }
    }

    setExamStarted(false);
    setSelectedReviewAttemptId(res.attempt.id);
    if (res.autoIssuedCertificate) {
      setAutoIssuedCertBanner(res.autoIssuedCertificate.id);
    }

    const threshold = getEffectivePassingScore(currentExam);
    if (res.attempt.status === 'pending_review') {
      setExamFeedback({
        tone: 'info',
        text: 'Copie enregistrée. Les questions ouvertes nécessitent une correction du formateur avant validation définitive.',
      });
    } else if (res.attempt.passed) {
      setExamFeedback({
        tone: 'success',
        text: isFinalExam(currentExam)
          ? `Félicitations ! Vous êtes ADMIS à la formation avec ${res.attempt.percentage}%.`
          : `Félicitations ! Vous avez réussi ce chapitre avec ${res.attempt.percentage}%. Le chapitre suivant est maintenant débloqué.`,
      });
    } else {
      setExamFeedback({
        tone: 'danger',
        text: isFinalExam(currentExam)
          ? `Vous avez obtenu ${res.attempt.percentage}%. Le minimum requis est de ${threshold}% pour obtenir votre certificat.`
          : `Vous avez obtenu ${res.attempt.percentage}%. Le minimum requis est de ${threshold}% pour débloquer le chapitre suivant.`,
      });
    }
  }, [currentExam, course, examResponses, examStartedAtIso, examDraftKey, submitExamAttempt]);

  useEffect(() => {
    if (!examStarted || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [examStarted, secondsLeft]);

  // Auto-submit on timer expiry when durationMinutes > 0
  useEffect(() => {
    if (examStarted && currentExam && currentExam.durationMinutes > 0 && secondsLeft === 0) {
      void executeExamSubmit();
    }
  }, [examStarted, currentExam, secondsLeft, executeExamSubmit]);

  if (!course) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">Cours introuvable</h1>
        <button
          type="button"
          onClick={() => onNavigate('/etudiant')}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Retour à mon espace
        </button>
      </div>
    );
  }

  if (!currentStudent || !access.allowed) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="rounded-xl border border-amber-200 bg-white p-8 text-center space-y-4">
          <Lock className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="font-display text-xl font-bold text-slate-900">Accès au cours protégé</h1>
          <p className="text-sm text-slate-600">{access.reason}</p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate(currentStudent ? '/etudiant' : '/connexion')}
              className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white"
            >
              {currentStudent ? 'Aller à mon espace étudiant' : 'Se connecter'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate(`/formations/${course.slug}`)}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700"
            >
              Fiche de la formation
            </button>
          </div>
        </div>
      </div>
    );
  }

  const progress = computeCourseProgress({
    courseId: course.id,
    studentId: currentStudent.id,
    modules,
    lessons: orderedLessons,
    progressRecords: db.lessonProgress,
    exams: courseExams,
    attempts: db.examAttempts,
  });

  const enrolledSession = enrollment?.sessionId
    ? db.courseSessions.find((s) => s.id === enrollment.sessionId)
    : undefined;
  const courseAttendance = db.studentAttendance.filter(
    (a) => a.courseId === course.id && a.studentId === currentStudent.id
  );
  const attendanceSummary = computeStudentAttendanceRate(courseAttendance);

  const existingCert = db.certificates.find(
    (c) => c.studentId === currentStudent.id && c.courseId === course.id && c.status === 'valid'
  );
  const certEligibility = enrollment
    ? checkCertificateEligibility({
        course,
        enrollment,
        progressPercentage: progress.percentage,
        passedAllPublishedExams: progress.passedAllPublishedExams,
      })
    : { eligible: false, reasons: [] };

  const currentLessonIndex = currentLesson
    ? orderedLessons.findIndex((l) => l.id === currentLesson.id)
    : -1;
  const prevLesson = currentLessonIndex > 0 ? orderedLessons[currentLessonIndex - 1] : null;
  const nextLesson =
    currentLessonIndex >= 0 && currentLessonIndex < orderedLessons.length - 1
      ? orderedLessons[currentLessonIndex + 1]
      : null;

  const isLessonCompleted = Boolean(currentProgressRecord?.isCompleted);

  // Vérifier si currentLesson est la dernière leçon de son chapitre
  const currentChapterLessons = currentLessonChapter
    ? orderedLessons.filter((l) => l.moduleId === currentLessonChapter.module.id)
    : [];
  const isLastLessonOfChapter = Boolean(
    currentLesson &&
      currentChapterLessons.length > 0 &&
      currentChapterLessons[currentChapterLessons.length - 1].id === currentLesson.id
  );

  // Vérifier si nextLesson est dans un chapitre verrouillé
  const nextLessonChapter =
    nextLesson && journey
      ? journey.chapters.find((c) => c.module.id === nextLesson.moduleId)
      : undefined;

  const handleOpenResource = async (res: {
    id: string;
    fileUrl: string;
    storagePath?: string;
    title: string;
  }) => {
    setDownloadingResId(res.id);
    const url = await getAssetAccessUrl({
      bucket: 'course-documents',
      storagePath: res.storagePath,
      fallbackUrl: res.fileUrl,
      expiresInSeconds: 3600,
    });
    setDownloadingResId(null);
    if (!url) {
      setLessonActionNotice(`Impossible de générer le lien sécurisé pour « ${res.title} ».`);
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  };

  const handleStartExam = (exam: NonNullable<typeof currentExam>) => {
    let initialResponses: Record<string, string[]> = {};
    let startedIso = new Date().toISOString();
    const key = `cpa_exam_draft_${currentStudent.id}_${exam.id}`;
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          responses?: Record<string, string[]>;
          startedAtIso?: string;
        };
        if (parsed.responses) initialResponses = parsed.responses;
        if (parsed.startedAtIso) startedIso = parsed.startedAtIso;
      }
    } catch {
      // ignore
    }

    setExamResponses(initialResponses);
    setExamStartedAtIso(startedIso);
    setExamFeedback(null);
    setConfirmIncompleteSubmit(false);
    setSelectedReviewAttemptId(null);
    setAutoIssuedCertBanner(null);
    setSecondsLeft(exam.durationMinutes > 0 ? exam.durationMinutes * 60 : 0);
    setExamStarted(true);
  };

  const handleValidateExamClick = () => {
    const unanswered = orderedExamQuestions.filter((q) => {
      const ans = examResponses[q.id] ?? [];
      return ans.map((v) => v.trim()).filter(Boolean).length === 0;
    });
    if (unanswered.length > 0 && !confirmIncompleteSubmit) {
      setConfirmIncompleteSubmit(true);
      return;
    }
    void executeExamSubmit();
  };

  const handleClaimCertificate = async () => {
    const res = await issueCertificate(currentStudent.id, course.id, false);
    if (res.ok && res.certificate) {
      setCertModalId(res.certificate.id);
    } else if (!res.ok && res.error) {
      setLessonActionNotice(res.error);
    }
  };

  const certToPreview = certModalId
    ? db.certificates.find((c) => c.id === certModalId)
    : undefined;

  const isExamWithinWindow = (ex: typeof currentExam): { ok: boolean; reason?: string } => {
    if (!ex) return { ok: false };
    const now = new Date();
    if (ex.availableFrom && new Date(ex.availableFrom) > now) {
      return { ok: false, reason: `Ouverture prévue le ${ex.availableFrom.slice(0, 10)}.` };
    }
    if (ex.availableUntil && new Date(`${ex.availableUntil.slice(0, 10)}T23:59:59`) < now) {
      return { ok: false, reason: `Examen clôturé depuis le ${ex.availableUntil.slice(0, 10)}.` };
    }
    return { ok: true };
  };

  const openChapterOrFinalExam = (examId: string) => {
    setExamStarted(false);
    setExamFeedback(null);
    setConfirmIncompleteSubmit(false);
    setSelectedReviewAttemptId(null);
    setAutoIssuedCertBanner(null);
    setActiveView({ type: 'exam', id: examId });
  };

  const openLessonSafe = (lessonId: string) => {
    setExamStarted(false);
    setExamFeedback(null);
    setConfirmIncompleteSubmit(false);
    setActiveView({ type: 'lesson', id: lessonId });
  };

  // Vérification verrouillage pour l'examen actuellement affiché
  const currentExamLockState = (() => {
    if (!currentExam || !journey) return { unlocked: true, reason: '' };
    if (isFinalExam(currentExam)) {
      return {
        unlocked: journey.finalExamUnlocked,
        reason: journey.finalExamUnlockReason || '',
      };
    }
    const ch = journey.chapters.find((c) => c.module.id === currentExam.moduleId);
    if (!ch) return { unlocked: true, reason: '' };
    return {
      unlocked: ch.unlocked,
      reason: ch.unlockReason || 'Ce chapitre est encore verrouillé.',
    };
  })();

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50">
      {/* Barre supérieure LMS */}
      <div className="bg-slate-900 text-white border-b border-slate-800">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/etudiant')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              Mon espace
            </button>
            <div>
              <h1 className="font-display text-base sm:text-lg font-bold">{course.title}</h1>
              <p className="text-xs text-slate-400">
                {journey
                  ? `${journey.validatedChapters}/${journey.totalChapters} chapitres validés`
                  : `${progress.completedModules}/${progress.totalModules} chapitres`}{' '}
                · {progress.completedLessons}/{progress.totalLessons} leçons · Temps actif :{' '}
                {formatReadingDuration(journey?.totalReadingMinutes ?? 0)} ·{' '}
                {enrollment?.chosenModality ? MODALITY_LABELS[enrollment.chosenModality] : course.modality}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsFocusMode((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              {isFocusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {isFocusMode ? 'Afficher sommaire' : 'Mode lecture'}
            </button>

            <div className="w-36 hidden sm:block">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300">Progression</span>
                <span className="font-mono font-semibold tabular-nums">{progress.percentage}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all"
                  style={{ width: `${progress.percentage}%` }}
                />
              </div>
            </div>

            {existingCert ? (
              <button
                type="button"
                onClick={() => setCertModalId(existingCert.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Award className="w-4 h-4" />
                Voir mon certificat
              </button>
            ) : certEligibility.eligible ? (
              <button
                type="button"
                onClick={handleClaimCertificate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500"
              >
                <Award className="w-4 h-4" />
                Générer mon certificat
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {!isFocusMode && (
          <aside className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900">Programme du cours</h2>
                <span className="font-mono text-[11px] text-slate-500">
                  Seuil CPA : {CPA_PASSING_SCORE_PERCENT}%
                </span>
              </div>

              <div className="space-y-4">
                {(journey?.chapters ?? []).map((ch) => {
                  const mod = ch.module;
                  const modLessons = orderedLessons.filter((l) => l.moduleId === mod.id);
                  const statusToneClass =
                    ch.status === 'Chapitre validé'
                      ? 'text-emerald-700'
                      : ch.status === 'Examen échoué'
                        ? 'text-rose-700'
                        : ch.status === 'Chapitre verrouillé'
                          ? 'text-amber-700'
                          : ch.status === 'Examen à passer'
                            ? 'text-blue-700'
                            : 'text-slate-500';

                  return (
                    <div key={mod.id} className="rounded-lg border border-slate-100 bg-slate-50/50 p-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2 px-1">
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            Chapitre {ch.chapterNumber} : {mod.title}
                          </p>
                          <p className={`text-[11px] font-medium mt-0.5 ${statusToneClass}`}>
                            {ch.status}
                            {ch.readingMinutes > 0 ? ` · ${formatReadingDuration(ch.readingMinutes)}` : ''}
                          </p>
                        </div>
                        {!ch.unlocked ? (
                          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        ) : ch.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : null}
                      </div>

                      {!ch.unlocked && ch.unlockReason && (
                        <p className="px-1 text-[11px] text-amber-700 leading-snug">{ch.unlockReason}</p>
                      )}

                      <div className="space-y-1">
                        {modLessons.map((les) => {
                          const done = db.lessonProgress.some(
                            (p) =>
                              p.studentId === currentStudent.id &&
                              p.lessonId === les.id &&
                              p.isCompleted
                          );
                          const isActive = activeView.type === 'lesson' && activeView.id === les.id;
                          return (
                            <button
                              key={les.id}
                              type="button"
                              disabled={!ch.unlocked}
                              onClick={() => openLessonSafe(les.id)}
                              className={`w-full text-left rounded-lg px-2.5 py-2 text-xs flex items-center justify-between gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                                isActive
                                  ? 'bg-blue-50 text-blue-800 font-semibold border border-blue-200'
                                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200/60'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {done ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                  <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                                )}
                                <span className="truncate">{les.title}</span>
                              </span>
                              <span className="font-mono text-[11px] text-slate-400 shrink-0">
                                {les.durationMinutes}m
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {ch.chapterExam && (
                        <button
                          key={ch.chapterExam.id}
                          type="button"
                          disabled={!ch.unlocked}
                          onClick={() => openChapterOrFinalExam(ch.chapterExam!.id)}
                          className={`w-full text-left rounded-lg px-2.5 py-2 text-xs flex items-center justify-between gap-2 border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                            activeView.type === 'exam' && activeView.id === ch.chapterExam.id
                              ? 'bg-blue-700 text-white font-semibold border-blue-700'
                              : ch.passed
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0 font-semibold">
                            <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Examen du chapitre {ch.chapterNumber}</span>
                          </span>
                          <span className="font-mono text-[11px] shrink-0">
                            {ch.bestScore !== null ? `${ch.bestScore}%` : `${getEffectivePassingScore(ch.chapterExam)}% min`}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Examen Final de la formation */}
              {journey?.finalExam && (
                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-bold text-slate-900">Évaluation Finale</h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      {journey.finalExamStatus}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!journey.finalExamUnlocked}
                    onClick={() => openChapterOrFinalExam(journey.finalExam!.id)}
                    className={`w-full text-left rounded-lg px-3 py-2.5 text-xs flex items-center justify-between gap-2 border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                      activeView.type === 'exam' && activeView.id === journey.finalExam.id
                        ? 'bg-blue-700 text-white font-semibold border-blue-700'
                        : journey.finalExamPassed
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-300 font-semibold'
                          : 'bg-slate-900 text-white border-slate-900 hover:bg-blue-800'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {!journey.finalExamUnlocked ? (
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Award className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{journey.finalExam.title}</span>
                    </span>
                    <span className="font-mono text-[11px] shrink-0">
                      {journey.finalExamPassed
                        ? `${journey.finalExamBestScore ?? 100}% · ADMIS`
                        : `${getEffectivePassingScore(journey.finalExam)}% min`}
                    </span>
                  </button>
                  {!journey.finalExamUnlocked && journey.finalExamUnlockReason && (
                    <p className="px-1 text-[11px] text-amber-700 leading-snug">
                      {journey.finalExamUnlockReason}
                    </p>
                  )}
                </div>
              )}
            </div>

            {(enrolledSession || courseAttendance.length > 0) && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
                <p className="font-display font-bold text-slate-900 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-blue-700" />
                  Cohorte &amp; Présence
                </p>
                {enrolledSession && (
                  <div className="text-slate-600 space-y-0.5">
                    <p className="font-semibold text-slate-800">{enrolledSession.title}</p>
                    <p>{enrolledSession.scheduleText}</p>
                    <p>
                      {enrolledSession.campusLocation}{' '}
                      {enrolledSession.roomName ? `· Salle ${enrolledSession.roomName}` : ''}
                    </p>
                  </div>
                )}
                {courseAttendance.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <p className="font-mono font-semibold text-slate-800">
                      Assiduité : {attendanceSummary.attendanceRate}% ({attendanceSummary.total} séance(s))
                    </p>
                    <div className="mt-1 space-y-0.5 text-slate-500">
                      {courseAttendance.slice(0, 3).map((att) => (
                        <p key={att.id}>
                          {att.attendanceDate} · {ATTENDANCE_LABELS[att.status]}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}

        {/* Scène principale */}
        <section className={isFocusMode ? 'lg:col-span-12 space-y-6' : 'lg:col-span-8 space-y-6'}>
          {lessonActionNotice && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              {lessonActionNotice}
            </div>
          )}

          {activeView.type === 'lesson' && currentLesson ? (
            !currentLessonChapter?.unlocked ? (
              <div className="rounded-xl border border-amber-200 bg-white p-8 text-center space-y-3">
                <Lock className="w-10 h-10 text-amber-600 mx-auto" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Chapitre verrouillé
                </h2>
                <p className="text-sm text-slate-600 max-w-lg mx-auto">
                  {currentLessonChapter?.unlockReason ||
                    `Vous devez valider le chapitre précédent avec au moins ${CPA_PASSING_SCORE_PERCENT}% à son examen pour accéder à cette leçon.`}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-xs text-blue-700 font-medium">
                      Chapitre {currentLessonChapter.chapterNumber} · {currentLesson.contentType.toUpperCase()} · {currentLesson.durationMinutes} minutes
                    </p>
                    <h2 className="font-display text-2xl font-bold text-slate-900 mt-1">
                      {currentLesson.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setLessonActionNotice(null);
                      const res = await markLessonComplete(course.id, currentLesson.id, !isLessonCompleted);
                      if (!res.ok) {
                        setLessonActionNotice(res.error ?? 'Impossible de mettre à jour la progression.');
                      } else if (res.queuedOffline) {
                        setLessonActionNotice('Hors ligne — progression enregistrée en file de synchronisation.');
                      }
                    }}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                      isLessonCompleted
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-blue-700 text-white hover:bg-blue-800'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isLessonCompleted ? 'Leçon terminée' : 'Marquer comme terminée'}
                  </button>
                </div>

                {(currentLesson.contentType === 'video' ||
                  currentLesson.videoUrl ||
                  currentLesson.videoStoragePath) && (
                  <VideoLessonPlayer
                    lesson={currentLesson}
                    initialPositionSeconds={currentProgressRecord?.lastPositionSeconds ?? 0}
                    initialWatchPercent={currentProgressRecord?.watchPercent ?? 0}
                    isCompleted={isLessonCompleted}
                    onWatchProgress={async ({ watchedSeconds, durationSeconds }) => {
                      await updateVideoProgress(
                        course.id,
                        currentLesson.id,
                        watchedSeconds,
                        durationSeconds
                      );
                    }}
                    onManualEmbedConfirm={() => markLessonComplete(course.id, currentLesson.id, true)}
                  />
                )}

                {sanitizedLessonHtml && (
                  <div
                    className="cpa-prose"
                    dangerouslySetInnerHTML={{ __html: sanitizedLessonHtml }}
                  />
                )}

                {/* Exercice interactif / Quiz formatif intégré */}
                {currentLesson.interactiveData?.questions &&
                  currentLesson.interactiveData.questions.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          Exercice pratique interactif
                        </h3>
                        {currentLesson.interactiveData.instructions && (
                          <p className="text-xs text-slate-600 mt-1">
                            {currentLesson.interactiveData.instructions}
                          </p>
                        )}
                      </div>

                      <div className="space-y-3">
                        {currentLesson.interactiveData.questions.map((iq, idx) => {
                          const chosen = interactiveAnswers[iq.id] || '';
                          const isRight = chosen === iq.correctAnswer;
                          return (
                            <div
                              key={iq.id}
                              className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 text-xs"
                            >
                              <p className="font-bold text-slate-900">
                                {idx + 1}. {iq.prompt}
                              </p>
                              <div className="space-y-1.5">
                                {iq.options.map((opt) => (
                                  <label key={opt} className="flex items-center gap-2 cursor-pointer text-slate-700">
                                    <input
                                      type="radio"
                                      name={`iq-${iq.id}`}
                                      checked={chosen === opt}
                                      onChange={() =>
                                        setInteractiveAnswers((prev) => ({ ...prev, [iq.id]: opt }))
                                      }
                                    />
                                    <span>{opt}</span>
                                  </label>
                                ))}
                              </div>
                              {interactiveChecked && (
                                <p
                                  className={`font-medium ${
                                    isRight ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {isRight
                                    ? 'Bonne réponse !'
                                    : `Réponse attendue : ${iq.correctAnswer}`}
                                  {iq.explanation ? ` — ${iq.explanation}` : ''}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => setInteractiveChecked(true)}
                        className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Vérifier mes réponses
                      </button>
                    </div>
                  )}

                {currentLesson.resources.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-800">
                      Documents &amp; Supports téléchargeables
                    </h3>
                    <div className="space-y-1.5">
                      {currentLesson.resources.map((res) => (
                        <div
                          key={res.id}
                          className="flex items-center justify-between text-xs bg-white rounded border border-slate-200 px-3 py-2"
                        >
                          <span className="flex items-center gap-2 font-medium text-slate-800">
                            <FileText className="w-4 h-4 text-blue-700" />
                            {res.title}
                          </span>
                          <button
                            type="button"
                            disabled={downloadingResId === res.id}
                            onClick={() => handleOpenResource(res)}
                            className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {downloadingResId === res.id
                              ? 'Ouverture...'
                              : res.fileSizeKb
                                ? `Télécharger (${res.fileSizeKb} Ko)`
                                : 'Ouvrir / Télécharger'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Appel à passer l'examen de fin de chapitre */}
                {isLastLessonOfChapter && currentLessonChapter.chapterExam && !currentLessonChapter.passed && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-bold uppercase tracking-wide text-blue-800">
                        Fin du chapitre {currentLessonChapter.chapterNumber}
                      </p>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Évaluation du chapitre requise ({getEffectivePassingScore(currentLessonChapter.chapterExam)}% minimum)
                      </h3>
                      <p className="text-xs text-slate-700">
                        Validez l’examen de ce chapitre avec au moins 75% pour débloquer la suite du programme.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openChapterOrFinalExam(currentLessonChapter.chapterExam!.id)}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                    >
                      <FileCheck2 className="w-4 h-4" />
                      Passer l’examen du chapitre
                    </button>
                  </div>
                )}

                {/* Notes personnelles */}
                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="lesson-notes" className="text-xs font-semibold text-slate-800">
                      Mes notes personnelles sur cette leçon
                    </label>
                    {notesSavedToast && (
                      <span className="text-xs text-emerald-700 font-medium">{notesSavedToast}</span>
                    )}
                  </div>
                  <textarea
                    id="lesson-notes"
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Notez vos points clés, questions ou rappels pratiques..."
                    className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setLessonActionNotice(null);
                      const res = await saveLessonNotes(course.id, currentLesson.id, notesDraft);
                      if (!res.ok) {
                        setLessonActionNotice(res.error ?? 'Impossible d’enregistrer vos notes.');
                        return;
                      }
                      setNotesSavedToast(
                        res.queuedOffline
                          ? 'Hors ligne — enregistré en file de synchronisation'
                          : 'Notes enregistrées'
                      );
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Enregistrer mes notes
                  </button>
                </div>

                <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    disabled={!prevLesson}
                    onClick={() => prevLesson && openLessonSafe(prevLesson.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Leçon précédente
                  </button>
                  {nextLesson && nextLessonChapter && !nextLessonChapter.unlocked && currentLessonChapter.chapterExam ? (
                    <button
                      type="button"
                      onClick={() => openChapterOrFinalExam(currentLessonChapter.chapterExam!.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Passer l’examen du chapitre {currentLessonChapter.chapterNumber}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!nextLesson}
                      onClick={() => nextLesson && openLessonSafe(nextLesson.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      Leçon suivante
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )
          ) : activeView.type === 'exam' && currentExam ? (
            !currentExamLockState.unlocked ? (
              <div className="rounded-xl border border-amber-200 bg-white p-8 text-center space-y-3">
                <Lock className="w-10 h-10 text-amber-600 mx-auto" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {isFinalExam(currentExam) ? 'Examen Final verrouillé' : 'Examen de chapitre verrouillé'}
                </h2>
                <p className="text-sm text-slate-600 max-w-lg mx-auto">
                  {currentExamLockState.reason ||
                    `Vous devez valider les chapitres précédents avec au moins ${CPA_PASSING_SCORE_PERCENT}% pour débloquer cet examen.`}
                </p>
              </div>
            ) : (
              (() => {
                const myAttempts = db.examAttempts
                  .filter((a) => a.examId === currentExam.id && a.studentId === currentStudent.id)
                  .sort((a, b) => b.attemptNumber - a.attemptNumber);

                const windowCheck = isExamWithinWindow(currentExam);
                const unlimited = isUnlimitedAttempts(currentExam.maxAttempts);
                const attemptsExhausted = !unlimited && myAttempts.length >= currentExam.maxAttempts;
                const threshold = getEffectivePassingScore(currentExam);
                const totalPoints = orderedExamQuestions.reduce((s, q) => s + q.points, 0);
                const examChapter = journey?.chapters.find(
                  (c) => c.module.id === currentExam.moduleId
                );
                const nextChapterToUnlock =
                  examChapter && journey
                    ? journey.chapters.find((c) => c.chapterNumber === examChapter.chapterNumber + 1)
                    : undefined;
                const nextChapterFirstLesson = nextChapterToUnlock
                  ? orderedLessons.find((l) => l.moduleId === nextChapterToUnlock.module.id)
                  : undefined;

                const answeredCount = orderedExamQuestions.filter((q) => {
                  const ans = examResponses[q.id] ?? [];
                  return ans.map((v) => v.trim()).filter(Boolean).length > 0;
                }).length;

                const targetReviewAttempt = selectedReviewAttemptId
                  ? myAttempts.find((a) => a.id === selectedReviewAttemptId)
                  : myAttempts[0];

                const canShowCorrection =
                  !examStarted &&
                  targetReviewAttempt &&
                  Boolean(targetReviewAttempt.submittedAt) &&
                  (currentExam.resultsPublished !== false || targetReviewAttempt.status === 'graded');

                const reviewSummary = canShowCorrection
                  ? buildAttemptCorrectionSummary(currentExam, targetReviewAttempt)
                  : null;

                return (
                  <div className="space-y-6">
                    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                        <div className="space-y-1">
                          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                            {course.title} ·{' '}
                            {isFinalExam(currentExam)
                              ? 'Examen Final de la formation'
                              : examChapter
                                ? `Chapitre ${examChapter.chapterNumber} : ${examChapter.module.title}`
                                : 'Évaluation de chapitre'}
                          </p>
                          <h2 className="font-display text-2xl font-bold text-slate-900">
                            {currentExam.title}
                          </h2>
                          {currentExam.description && (
                            <p className="text-sm text-slate-600">{currentExam.description}</p>
                          )}
                          <p className="text-xs text-slate-500 pt-1">
                            {orderedExamQuestions.length} question(s) · {totalPoints} pts · Seuil :{' '}
                            <strong>{threshold}% minimum</strong> ·{' '}
                            {currentExam.durationMinutes > 0
                              ? `Durée : ${currentExam.durationMinutes} min · `
                              : 'Temps libre · '}
                            Tentatives : {myAttempts.length}
                            {unlimited ? ' (Illimité)' : ` / ${currentExam.maxAttempts}`}
                          </p>
                        </div>

                        {examStarted && currentExam.durationMinutes > 0 && (
                          <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 font-mono text-sm font-bold">
                            <Clock className="w-4 h-4" />
                            {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:
                            {String(secondsLeft % 60).padStart(2, '0')}
                          </div>
                        )}
                      </div>

                      {examFeedback && (
                        <div
                          className={`rounded-lg border p-4 text-xs flex flex-wrap items-center justify-between gap-3 ${
                            examFeedback.tone === 'success'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : examFeedback.tone === 'danger'
                                ? 'border-rose-200 bg-rose-50 text-rose-900'
                                : 'border-blue-200 bg-blue-50 text-blue-900'
                          }`}
                        >
                          <span className="font-semibold">{examFeedback.text}</span>

                          {examFeedback.tone === 'success' &&
                            !isFinalExam(currentExam) &&
                            nextChapterFirstLesson && (
                              <button
                                type="button"
                                onClick={() => openLessonSafe(nextChapterFirstLesson.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                              >
                                ACCÉDER AU CHAPITRE SUIVANT
                                <ArrowRight className="w-4 h-4" />
                              </button>
                            )}

                          {examFeedback.tone === 'success' &&
                            !isFinalExam(currentExam) &&
                            !nextChapterFirstLesson &&
                            journey?.finalExam &&
                            journey.finalExamUnlocked && (
                              <button
                                type="button"
                                onClick={() => openChapterOrFinalExam(journey.finalExam!.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                              >
                                PASSER L’EXAMEN FINAL
                                <ArrowRight className="w-4 h-4" />
                              </button>
                            )}

                          {examFeedback.tone === 'success' &&
                            isFinalExam(currentExam) &&
                            (existingCert || autoIssuedCertBanner) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCertModalId(existingCert?.id || autoIssuedCertBanner)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                              >
                                <Award className="w-4 h-4" />
                                Télécharger mon certificat
                              </button>
                            )}

                          {examFeedback.tone === 'danger' && !attemptsExhausted && windowCheck.ok && (
                            <button
                              type="button"
                              onClick={() => handleStartExam(currentExam)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              REPRENDRE L’EXAMEN
                            </button>
                          )}
                        </div>
                      )}

                      {!examStarted ? (
                        <div className="space-y-6">
                          {!windowCheck.ok ? (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                              {windowCheck.reason}
                            </div>
                          ) : attemptsExhausted ? (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                              Nombre maximal de tentatives atteint ({currentExam.maxAttempts}).
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartExam(currentExam)}
                              className="rounded-lg bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
                            >
                              {myAttempts.length > 0
                                ? 'Reprendre cet examen'
                                : 'Démarrer l’examen'}
                            </button>
                          )}

                          <div className="space-y-3">
                            <h3 className="font-display text-sm font-bold text-slate-900">
                              Historique de vos tentatives ({myAttempts.length})
                            </h3>
                            {myAttempts.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                Aucune tentative enregistrée pour le moment.
                              </p>
                            ) : (
                              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                                {myAttempts.map((att) => (
                                  <div
                                    key={att.id}
                                    className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                                  >
                                    <div>
                                      <p className="font-semibold text-slate-900">
                                        Tentative #{att.attemptNumber} ·{' '}
                                        {new Date(att.submittedAt || att.startedAt).toLocaleString('fr-FR')}
                                      </p>
                                      {att.instructorFeedback && (
                                        <p className="text-slate-600 mt-1">
                                          Commentaire formateur : {att.instructorFeedback}
                                        </p>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-3 font-mono">
                                      {currentExam.resultsPublished === false && att.status !== 'graded' ? (
                                        <span className="text-slate-600">En attente de publication</span>
                                      ) : att.status === 'pending_review' ? (
                                        <span className="text-amber-700 font-semibold">
                                          En attente de correction
                                        </span>
                                      ) : (
                                        <span
                                          className={
                                            att.passed
                                              ? 'text-emerald-700 font-bold'
                                              : 'text-rose-700 font-bold'
                                          }
                                        >
                                          {att.scoreObtained}/{att.scoreMax} ({att.percentage}%) ·{' '}
                                          {att.passed ? 'Réussi' : 'Échoué'}
                                        </span>
                                      )}
                                      {Boolean(att.submittedAt) &&
                                        (currentExam.resultsPublished !== false ||
                                          att.status === 'graded') && (
                                          <button
                                            type="button"
                                            onClick={() => setSelectedReviewAttemptId(att.id)}
                                            className="font-sans font-semibold text-blue-700 hover:underline"
                                          >
                                            Voir la correction
                                          </button>
                                        )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-6">
                          {/* Progression questions répondues */}
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700">
                                Progression de la copie
                              </span>
                              <span className="font-mono font-semibold text-slate-900">
                                {answeredCount} / {orderedExamQuestions.length} question(s) répondue(s)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full bg-blue-600 transition-all"
                                style={{
                                  width: `${
                                    orderedExamQuestions.length === 0
                                      ? 0
                                      : Math.round((answeredCount / orderedExamQuestions.length) * 100)
                                  }%`,
                                }}
                              />
                            </div>
                          </div>

                          {orderedExamQuestions.map((q, idx) => (
                            <div key={q.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                              <p className="text-sm font-semibold text-slate-900">
                                {idx + 1}. {q.prompt}{' '}
                                <span className="font-mono text-xs text-slate-500">({q.points} pts)</span>
                              </p>

                              {['open_text', 'practical', 'case_study'].includes(q.questionType) ? (
                                <textarea
                                  rows={q.questionType === 'case_study' ? 5 : 3}
                                  value={examResponses[q.id]?.[0] ?? ''}
                                  onChange={(e) => {
                                    setConfirmIncompleteSubmit(false);
                                    setExamResponses((prev) => ({
                                      ...prev,
                                      [q.id]: [e.target.value],
                                    }));
                                  }}
                                  placeholder="Rédigez votre réponse détaillée..."
                                  className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
                                />
                              ) : q.questionType === 'short_answer' ? (
                                <input
                                  type="text"
                                  value={examResponses[q.id]?.[0] ?? ''}
                                  onChange={(e) => {
                                    setConfirmIncompleteSubmit(false);
                                    setExamResponses((prev) => ({
                                      ...prev,
                                      [q.id]: [e.target.value],
                                    }));
                                  }}
                                  placeholder="Votre réponse courte..."
                                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                                />
                              ) : q.questionType === 'multiple_choice' ? (
                                <div className="space-y-2">
                                  {q.options.map((opt) => {
                                    const selected = (examResponses[q.id] ?? []).includes(opt);
                                    return (
                                      <label
                                        key={opt}
                                        className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={selected}
                                          onChange={(e) => {
                                            setConfirmIncompleteSubmit(false);
                                            setExamResponses((prev) => {
                                              const cur = prev[q.id] ?? [];
                                              return {
                                                ...prev,
                                                [q.id]: e.target.checked
                                                  ? [...cur, opt]
                                                  : cur.filter((x) => x !== opt),
                                              };
                                            });
                                          }}
                                        />
                                        <span>{opt}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  {q.options.map((opt) => (
                                    <label
                                      key={opt}
                                      className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer"
                                    >
                                      <input
                                        type="radio"
                                        name={`q-${q.id}`}
                                        checked={examResponses[q.id]?.[0] === opt}
                                        onChange={() => {
                                          setConfirmIncompleteSubmit(false);
                                          setExamResponses((prev) => ({ ...prev, [q.id]: [opt] }));
                                        }}
                                      />
                                      <span>{opt}</span>
                                    </label>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}

                          {confirmIncompleteSubmit && (
                            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
                              <span className="flex items-center gap-2 font-medium">
                                <AlertCircle className="w-4 h-4 shrink-0" />
                                Certaines questions n’ont pas encore reçu de réponse ({answeredCount}/
                                {orderedExamQuestions.length}). Confirmez-vous la validation de votre copie ?
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConfirmIncompleteSubmit(false)}
                                  className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900"
                                >
                                  Revenir aux questions
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void executeExamSubmit()}
                                  className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
                                >
                                  Confirmer et valider
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={handleValidateExamClick}
                              className="rounded-lg bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
                            >
                              Valider mes réponses
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setExamStarted(false);
                                setConfirmIncompleteSubmit(false);
                              }}
                              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {reviewSummary && <AttemptCorrectionView summary={reviewSummary} />}
                  </div>
                );
              })()
            )
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Sélectionnez une leçon dans le programme pour démarrer votre apprentissage.
            </div>
          )}
        </section>
      </div>

      {certToPreview && (
        <PrintableCertificateModal
          certificate={certToPreview}
          settings={db.siteSettings}
          onClose={() => setCertModalId(null)}
        />
      )}
    </div>
  );
};
