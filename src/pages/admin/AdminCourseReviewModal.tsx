import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, FileText, RotateCcw, Video, X, XCircle } from 'lucide-react';
import type { Course, CourseModalityConfig, CourseModule, CourseStatus, Instructor, Lesson } from '../../types/cpa';
import { COURSE_STATUS_LABELS, MODALITY_LABELS, formatMoney } from '../../lib/domainRules';
import { plainTextToHtml, sanitizeRichHtml } from '../../lib/htmlSanitizer';
import { getStatusTone, StatusText } from '../../components/DesignSystem';

interface AdminCourseReviewModalProps {
  course: Course;
  instructor?: Instructor;
  modules: CourseModule[];
  lessons: Lesson[];
  modalities: CourseModalityConfig[];
  onReview: (decision: CourseStatus, feedback?: string) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export const AdminCourseReviewModal: React.FC<AdminCourseReviewModalProps> = ({
  course,
  instructor,
  modules,
  lessons,
  modalities,
  onReview,
  onClose,
}) => {
  const courseModules = useMemo(
    () =>
      modules
        .filter((m) => m.courseId === course.id)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [modules, course.id]
  );

  const courseLessons = useMemo(
    () =>
      lessons
        .filter((l) => l.courseId === course.id)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [lessons, course.id]
  );

  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(
    () => courseLessons[0]?.id ?? null
  );
  const [feedbackNote, setFeedbackNote] = useState(course.reviewFeedback ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeLesson =
    courseLessons.find((l) => l.id === selectedLessonId) ?? courseLessons[0] ?? null;

  const activeHtml = useMemo(() => {
    if (!activeLesson) return '';
    const raw =
      activeLesson.htmlContent && activeLesson.htmlContent.trim().length > 0
        ? activeLesson.htmlContent
        : plainTextToHtml(activeLesson.textContent || '');
    return sanitizeRichHtml(raw);
  }, [activeLesson]);

  const handleDecision = async (decision: CourseStatus) => {
    if (decision === 'preparing' && !feedbackNote.trim()) {
      setErrorMsg('Veuillez préciser les points à corriger avant de renvoyer la formation en préparation.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    const res = await onReview(decision, feedbackNote.trim() || undefined);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Impossible d’enregistrer la décision.');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
    >
      <div className="w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50 dark:bg-slate-950">
          <div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">{course.code}</span>
              <span aria-hidden="true">·</span>
              <StatusText status={COURSE_STATUS_LABELS[course.status] ?? course.status} tone={getStatusTone(course.status)} />
              {course.submittedForReviewAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Soumis le {new Date(course.submittedForReviewAt).toLocaleDateString('fr-FR')}</span>
                </>
              )}
            </div>
            <h2 id="review-modal-title" className="font-display text-xl font-bold mt-1 text-slate-900 dark:text-white">
              Inspection académique : {course.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Formateur : {instructor?.fullName ?? 'Non assigné'} · Tarif normal :{' '}
              <span className="font-mono tabular-nums font-semibold">
                {formatMoney(course.priceNormal, course.currency)}
              </span>{' '}
              · {courseModules.length} chapitre(s) · {courseLessons.length} leçon(s)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l’inspection"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Modalities summary */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Modalités configurées ({modalities.filter((m) => m.isEnabled).length} active(s))
            </p>
            {modalities.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configuration par défaut ({course.modality}). Vous pouvez personnaliser les 4 modalités depuis « Modalités ».
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                {modalities.map((m) => (
                  <div
                    key={m.modalityCode}
                    className={`rounded-lg border px-3 py-2 ${
                      m.isEnabled
                        ? 'border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900'
                        : 'border-slate-200 dark:border-slate-800 opacity-50 bg-slate-100 dark:bg-slate-950'
                    }`}
                  >
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      {MODALITY_LABELS[m.modalityCode]}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {m.isEnabled
                        ? `${typeof m.customPrice === 'number' ? formatMoney(m.customPrice, course.currency) : 'Tarif standard'} · ${m.maxSeats ?? course.maxSeats} places`
                        : 'Désactivée'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Curriculum split viewer */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3 max-h-[360px] overflow-y-auto">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-600" />
                Programme &amp; Leçons
              </h3>
              {courseModules.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Aucun chapitre créé pour cette formation.
                </p>
              ) : (
                courseModules.map((mod, idx) => {
                  const modLessons = courseLessons.filter((l) => l.moduleId === mod.id);
                  return (
                    <div key={mod.id} className="space-y-1.5">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {idx + 1}. {mod.title}
                      </p>
                      <div className="space-y-1 pl-2">
                        {modLessons.map((les) => {
                          const isSelected = activeLesson?.id === les.id;
                          return (
                            <button
                              key={les.id}
                              type="button"
                              onClick={() => setSelectedLessonId(les.id)}
                              className={`w-full text-left rounded-lg px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                                isSelected
                                  ? 'bg-blue-700 text-white font-semibold'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="truncate flex items-center gap-1.5">
                                {les.contentType === 'video' ? (
                                  <Video className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="truncate">{les.title}</span>
                              </span>
                              <span className="font-mono text-[10px] shrink-0 opacity-80 tabular-nums">
                                {les.durationMinutes}m
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 max-h-[360px] overflow-y-auto space-y-3">
              {activeLesson ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {activeLesson.title}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Type : {activeLesson.contentType} · {activeLesson.durationMinutes} min ·{' '}
                        {activeLesson.isPublished ? 'Publiée' : 'Brouillon'}
                      </p>
                    </div>
                    {activeLesson.videoUrl && (
                      <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400 truncate max-w-xs">
                        Vidéo : {activeLesson.videoProvider ?? 'externe'}
                      </span>
                    )}
                  </div>
                  <div
                    className="cpa-prose text-sm"
                    dangerouslySetInnerHTML={{ __html: activeHtml || '<p>Aucun contenu texte saisi.</p>' }}
                  />
                  {activeLesson.resources.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                      <p className="font-semibold mb-1">Ressources jointes ({activeLesson.resources.length})</p>
                      <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                        {activeLesson.resources.map((r) => (
                          <li key={r.id}>• {r.title} ({r.fileType})</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sélectionnez une leçon à gauche pour inspecter son contenu pédagogique.
                </p>
              )}
            </div>
          </div>

          {/* Decision & Feedback */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
            <label htmlFor="review-feedback-input" className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
              Commentaire / Retour académique à destination du formateur
            </label>
            <textarea
              id="review-feedback-input"
              rows={2}
              value={feedbackNote}
              onChange={(e) => setFeedbackNote(e.target.value)}
              placeholder="Indiquez vos remarques de validation ou les corrections attendues..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            {errorMsg && (
              <p className="text-xs text-rose-700 dark:text-rose-400 font-medium">{errorMsg}</p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDecision('preparing')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70 disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Demander révision
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDecision('suspended')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-60"
              >
                <XCircle className="w-3.5 h-3.5" />
                Suspendre
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDecision('approved')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 px-3.5 py-2 text-xs font-semibold text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 disabled:opacity-60"
              >
                Approuver (sans publier)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDecision('published')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {submitting ? 'Validation...' : 'Approuver & Publier'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
