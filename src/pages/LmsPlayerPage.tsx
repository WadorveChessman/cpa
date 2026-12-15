import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  FileText,
  Lock,
  Maximize2,
  Minimize2,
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
import { plainTextToHtml, sanitizeRichHtml } from '../lib/htmlSanitizer';
import { getAssetAccessUrl } from '../lib/storageService';
import { VideoLessonPlayer } from '../components/VideoLessonPlayer';
import { PrintableCertificateModal } from '../components/PrintableDocuments';

export const LmsPlayerPage: React.FC<{
  slug: string;
  onNavigate: (path: string) => void;
}> = ({ slug, onNavigate }) => {
  const {
    db,
    currentStudent,
    markLessonComplete,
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

  const initialLessonId = useMemo(() => {
    if (!currentStudent || orderedLessons.length === 0) return orderedLessons[0]?.id ?? '';
    const completedSet = new Set(
      db.lessonProgress
        .filter((p) => p.studentId === currentStudent.id && p.isCompleted)
        .map((p) => p.lessonId)
    );
    const nextUnfinished = orderedLessons.find((l) => !completedSet.has(l.id));
    return (nextUnfinished ?? orderedLessons[0]).id;
  }, [currentStudent, orderedLessons, db.lessonProgress]);

  const [activeView, setActiveView] = useState<{ type: 'lesson'; id: string } | { type: 'exam'; id: string }>({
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

  // État d'examen chronométré
  const [examStarted, setExamStarted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [examResponses, setExamResponses] = useState<Record<string, string[]>>({});
  const [examFeedback, setExamFeedback] = useState<string | null>(null);
  const [certModalId, setCertModalId] = useState<string | null>(null);

  useEffect(() => {
    if (!examStarted || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [examStarted, secondsLeft]);

  const orderedExamQuestions = useMemo(() => {
    if (!currentExam) return [];
    const sorted = [...currentExam.questions].sort((a, b) => a.sortOrder - b.sortOrder);
    if (currentExam.shuffleQuestions && currentStudent) {
      return shuffleExamQuestions(sorted, `${currentStudent.id}-${currentExam.id}`);
    }
    return sorted;
  }, [currentExam, currentStudent]);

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

  const handleStartExam = (durationMinutes: number) => {
    setExamResponses({});
    setExamFeedback(null);
    setSecondsLeft(durationMinutes * 60);
    setExamStarted(true);
  };

  const handleExamSubmit = async () => {
    if (!currentExam) return;
    const res = await submitExamAttempt(currentExam.id, course.id, examResponses);
    if (!res.ok) {
      setExamFeedback(res.error ?? 'Erreur lors de la soumission.');
      return;
    }
    setExamStarted(false);
    setExamFeedback(
      currentExam.resultsPublished === false
        ? 'Copie enregistrée. Les résultats seront publiés ultérieurement par le formateur.'
        : 'Copie enregistrée. Consultez votre résultat ci-dessous.'
    );
  };

  const handleClaimCertificate = async () => {
    const res = await issueCertificate(currentStudent.id, course.id, false);
    if (res.ok && res.certificate) {
      setCertModalId(res.certificate.id);
    } else if (!res.ok && res.error) {
      setLessonActionNotice(res.error);
    }
  };

  const certToPreview = certModalId ? db.certificates.find((c) => c.id === certModalId) : undefined;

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
                {progress.completedLessons}/{progress.totalLessons} leçons ·{' '}
                {progress.completedModules}/{progress.totalModules} chapitres ·{' '}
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
              <h2 className="font-display text-sm font-bold text-slate-900">Programme du cours</h2>

              <div className="space-y-4">
                {modules.map((mod) => {
                  const modLessons = orderedLessons.filter((l) => l.moduleId === mod.id);
                  const lockState = canUnlockModule({
                    module: mod,
                    allModules: modules,
                    allLessons: orderedLessons,
                    progressRecords: db.lessonProgress,
                    studentId: currentStudent.id,
                  });

                  return (
                    <div key={mod.id} className="space-y-1.5">
                      <div className="flex items-center justify-between px-2">
                        <p className="text-xs font-semibold text-slate-800">{mod.title}</p>
                        {!lockState.unlocked && <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                      </div>
                      {!lockState.unlocked && lockState.reason && (
                        <p className="px-2 text-[11px] text-amber-700">{lockState.reason}</p>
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
                              disabled={!lockState.unlocked}
                              onClick={() => {
                                setExamStarted(false);
                                setActiveView({ type: 'lesson', id: les.id });
                              }}
                              className={`w-full text-left rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                                isActive
                                  ? 'bg-blue-50 text-blue-800 font-semibold border border-blue-200'
                                  : 'text-slate-700 hover:bg-slate-50'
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
                    </div>
                  );
                })}
              </div>

              {courseExams.length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-800 px-2">Examens &amp; Évaluations</h3>
                  {courseExams.map((ex) => {
                    const isActive = activeView.type === 'exam' && activeView.id === ex.id;
                    const passed = db.examAttempts.some(
                      (a) => a.examId === ex.id && a.studentId === currentStudent.id && a.passed
                    );
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setExamStarted(false);
                          setExamFeedback(null);
                          setActiveView({ type: 'exam', id: ex.id });
                        }}
                        className={`w-full text-left rounded-lg px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                          isActive
                            ? 'bg-blue-50 text-blue-800 font-semibold border border-blue-200'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{ex.title}</span>
                        <span className={`font-mono text-[11px] ${passed ? 'text-emerald-700 font-semibold' : 'text-slate-400'}`}>
                          {passed ? 'Validé' : `${ex.durationMinutes}m`}
                        </span>
                      </button>
                    );
                  })}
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
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-blue-700 font-medium">
                    {currentLesson.contentType.toUpperCase()} · {currentLesson.durationMinutes} minutes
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
                  onClick={() => prevLesson && setActiveView({ type: 'lesson', id: prevLesson.id })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Leçon précédente
                </button>
                <button
                  type="button"
                  disabled={!nextLesson}
                  onClick={() => nextLesson && setActiveView({ type: 'lesson', id: nextLesson.id })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
                >
                  Leçon suivante
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : activeView.type === 'exam' && currentExam ? (
            (() => {
              const myAttempts = db.examAttempts.filter(
                (a) => a.examId === currentExam.id && a.studentId === currentStudent.id
              );
              const windowCheck = isExamWithinWindow(currentExam);
              const attemptsExhausted = myAttempts.length >= currentExam.maxAttempts;

              return (
                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-slate-900">{currentExam.title}</h2>
                      <p className="text-sm text-slate-600 mt-1">{currentExam.description}</p>
                      <p className="text-xs text-slate-500 mt-2">
                        Durée : {currentExam.durationMinutes} min · Seuil : {currentExam.passingScore}% · Tentatives : {myAttempts.length}/{currentExam.maxAttempts}
                      </p>
                    </div>

                    {examStarted && (
                      <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 font-mono text-sm font-bold">
                        <Clock className="w-4 h-4" />
                        {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:
                        {String(secondsLeft % 60).padStart(2, '0')}
                      </div>
                    )}
                  </div>

                  {examFeedback && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                      {examFeedback}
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
                          onClick={() => handleStartExam(currentExam.durationMinutes)}
                          className="rounded-lg bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
                        >
                          Démarrer une tentative d’examen
                        </button>
                      )}

                      <div className="space-y-3">
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          Historique de vos tentatives
                        </h3>
                        {myAttempts.length === 0 ? (
                          <p className="text-xs text-slate-500">Aucune tentative enregistrée pour le moment.</p>
                        ) : (
                          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                            {myAttempts.map((att) => (
                              <div key={att.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                                <div>
                                  <p className="font-semibold text-slate-900">
                                    Tentative #{att.attemptNumber} · {new Date(att.startedAt).toLocaleDateString('fr-FR')}
                                  </p>
                                  {att.instructorFeedback && (
                                    <p className="text-slate-600 mt-1">
                                      Commentaire formateur : {att.instructorFeedback}
                                    </p>
                                  )}
                                </div>
                                <div className="text-right font-mono">
                                  {currentExam.resultsPublished === false && att.status !== 'graded' ? (
                                    <span className="text-slate-600">En attente de publication</span>
                                  ) : att.status === 'pending_review' ? (
                                    <span className="text-amber-700 font-semibold">En attente de correction</span>
                                  ) : (
                                    <span className={att.passed ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                                      {att.scoreObtained}/{att.scoreMax} ({att.percentage}%) · {att.passed ? 'Réussi' : 'Échoué'}
                                    </span>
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
                              onChange={(e) =>
                                setExamResponses((prev) => ({ ...prev, [q.id]: [e.target.value] }))
                              }
                              placeholder="Rédigez votre réponse détaillée..."
                              className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
                            />
                          ) : q.questionType === 'short_answer' ? (
                            <input
                              type="text"
                              value={examResponses[q.id]?.[0] ?? ''}
                              onChange={(e) =>
                                setExamResponses((prev) => ({ ...prev, [q.id]: [e.target.value] }))
                              }
                              placeholder="Votre réponse courte..."
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          ) : q.questionType === 'multiple_choice' ? (
                            <div className="space-y-2">
                              {q.options.map((opt) => {
                                const selected = (examResponses[q.id] ?? []).includes(opt);
                                return (
                                  <label key={opt} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={selected}
                                      onChange={(e) => {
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
                                <label key={opt} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                                  <input
                                    type="radio"
                                    name={`q-${q.id}`}
                                    checked={examResponses[q.id]?.[0] === opt}
                                    onChange={() =>
                                      setExamResponses((prev) => ({ ...prev, [q.id]: [opt] }))
                                    }
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleExamSubmit}
                          className="rounded-lg bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
                        >
                          Soumettre ma copie
                        </button>
                        <button
                          type="button"
                          onClick={() => setExamStarted(false)}
                          className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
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
