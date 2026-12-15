import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, FileText, Video, X } from 'lucide-react';
import { VideoLessonPlayer } from '../../components/VideoLessonPlayer';
import { plainTextToHtml, sanitizeRichHtml } from '../../lib/htmlSanitizer';
import type { Course, CourseModule, Lesson } from '../../types/cpa';

interface InstructorStudentPreviewModalProps {
  course: Course;
  modules: CourseModule[];
  lessons: Lesson[];
  onClose: () => void;
}

export const InstructorStudentPreviewModal: React.FC<InstructorStudentPreviewModalProps> = ({
  course,
  modules,
  lessons,
  onClose,
}) => {
  const orderedModules = useMemo(
    () => modules.filter((m) => m.courseId === course.id).sort((a, b) => a.sortOrder - b.sortOrder),
    [modules, course.id]
  );
  const courseLessons = useMemo(
    () => lessons.filter((l) => l.courseId === course.id).sort((a, b) => a.sortOrder - b.sortOrder),
    [lessons, course.id]
  );

  const [selectedLessonId, setSelectedLessonId] = useState<string>(courseLessons[0]?.id || '');
  const activeLesson = courseLessons.find((l) => l.id === selectedLessonId) || courseLessons[0];
  const sanitizedHtml = useMemo(
    () => sanitizeRichHtml(plainTextToHtml(activeLesson?.htmlContent || activeLesson?.textContent || '')),
    [activeLesson?.htmlContent, activeLesson?.textContent]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
      <div className="flex h-[90vh] w-full max-w-6xl flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-5 py-3 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="font-display text-sm font-bold truncate">
              Aperçu Étudiant LMS · {course.title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <X className="w-3.5 h-3.5" />
            Fermer l’aperçu
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 lg:grid-cols-12 overflow-hidden">
          <aside className="lg:col-span-4 border-r border-slate-200 bg-slate-50 overflow-y-auto p-4 space-y-4">
            {orderedModules.map((mod, idx) => (
              <div key={mod.id} className="space-y-1.5">
                <p className="text-xs font-bold text-slate-900">
                  Chapitre {idx + 1} · {mod.title}
                </p>
                <div className="space-y-1">
                  {courseLessons
                    .filter((l) => l.moduleId === mod.id)
                    .map((les) => (
                      <button
                        key={les.id}
                        type="button"
                        onClick={() => setSelectedLessonId(les.id)}
                        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs ${
                          activeLesson?.id === les.id
                            ? 'bg-blue-700 text-white font-semibold'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {les.contentType === 'video' ? (
                          <Video className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">{les.title}</span>
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </aside>

          <main className="lg:col-span-8 overflow-y-auto p-6 space-y-5">
            {!activeLesson ? (
              <p className="text-sm text-slate-500">Aucune leçon créée dans cette formation pour l’instant.</p>
            ) : (
              <>
                <div className="border-b border-slate-200 pb-4">
                  <p className="text-xs text-slate-500">
                    {activeLesson.contentType} · {activeLesson.durationMinutes} min
                    {!activeLesson.isPublished ? ' · Brouillon non visible aux étudiants' : ''}
                  </p>
                  <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                    {activeLesson.title}
                  </h2>
                </div>

                {activeLesson.contentType === 'video' && <VideoLessonPlayer lesson={activeLesson} />}

                {sanitizedHtml && (
                  <div
                    className="cpa-prose"
                    dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
                  />
                )}

                {activeLesson.interactiveData?.questions && activeLesson.interactiveData.questions.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                    <p className="font-bold text-slate-900">Aperçu de l’exercice interactif</p>
                    {activeLesson.interactiveData.questions.map((iq, idx) => (
                      <div key={iq.id} className="rounded bg-white border border-slate-200 p-3">
                        <p className="font-semibold">
                          {idx + 1}. {iq.prompt}
                        </p>
                        <p className="text-slate-500 mt-1">Options : {iq.options.join(' / ')}</p>
                      </div>
                    ))}
                  </div>
                )}

                {activeLesson.resources.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                    <p className="text-xs font-bold text-slate-900">Ressources jointes</p>
                    {activeLesson.resources.map((r) => (
                      <div key={r.id} className="flex items-center gap-2 text-xs text-blue-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{r.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
