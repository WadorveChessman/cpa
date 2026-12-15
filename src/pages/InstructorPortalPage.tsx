import React, { useMemo, useState } from 'react';
import { BookOpen, CheckSquare, Plus, Users } from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import { computeCourseProgress } from '../lib/domainRules';
import type { LessonContentType } from '../types/cpa';

export const InstructorPortalPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const { db, currentUser, currentInstructor, saveModule, saveLesson, gradeExamAttemptManual, logUnauthorizedAccess } = useCpa();
  const [tab, setTab] = useState<'courses' | 'lessons' | 'grading' | 'students'>('courses');
  const [selectedCourseId, setSelectedCourseId] = useState('');

  // Création de module / leçon
  const [newModTitle, setNewModTitle] = useState('');
  const [newLessonModuleId, setNewLessonModuleId] = useState('');
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [newLessonType, setNewLessonType] = useState<LessonContentType>('text');
  const [newLessonContent, setNewLessonContent] = useState('');
  const [portalFeedback, setPortalFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Correction manuelle
  const [gradingPoints, setGradingPoints] = useState<Record<string, number>>({});
  const [gradingFeedback, setGradingFeedback] = useState<Record<string, string>>({});

  if (!currentUser || (currentUser.role !== 'instructor' && currentUser.role !== 'super_admin')) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">Espace Formateur restreint</h1>
        <p className="text-sm text-slate-600">
          Cet espace est exclusivement réservé aux formateurs habilités.
        </p>
        <button
          type="button"
          onClick={() => {
            logUnauthorizedAccess('/formateur');
            onNavigate('/connexion');
          }}
          className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Se connecter en tant que formateur
        </button>
      </div>
    );
  }

  // Cloisonnement strict : un formateur ne voit que SES formations attribuées
  const assignedCourses = useMemo(() => {
    if (currentUser.role === 'super_admin') return db.courses;
    if (!currentInstructor) return [];
    return db.courses.filter((c) => c.instructorId === currentInstructor.id);
  }, [currentUser.role, currentInstructor, db.courses]);

  const activeCourseId = selectedCourseId || assignedCourses[0]?.id || '';
  const courseModules = db.modules.filter((m) => m.courseId === activeCourseId);
  const courseLessons = db.lessons.filter((l) => l.courseId === activeCourseId);
  const assignedCourseIds = new Set(assignedCourses.map((c) => c.id));
  const pendingAttempts = db.examAttempts.filter(
    (a) => assignedCourseIds.has(a.courseId) && (a.status === 'pending_review' || a.status === 'submitted')
  );
  const enrolledInAssigned = db.enrollments.filter((e) => assignedCourseIds.has(e.courseId));

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Espace Formateur · {currentInstructor?.fullName ?? `${currentUser.firstName} ${currentUser.lastName}`}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Accès cloisonné à vos formations attribuées ({assignedCourses.length} formation(s))
          </p>
        </div>

        <div className="flex items-center gap-2">
          {[
            { id: 'courses', label: 'Formations attribuées', icon: BookOpen },
            { id: 'lessons', label: 'Modules & Leçons', icon: Plus },
            { id: 'grading', label: `Corrections (${pendingAttempts.length})`, icon: CheckSquare },
            { id: 'students', label: 'Suivi étudiants', icon: Users },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                  tab === item.id
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {portalFeedback && (
        <div
          role={portalFeedback.ok ? 'status' : 'alert'}
          className={`rounded-lg border px-4 py-3 text-xs ${
            portalFeedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {portalFeedback.text}
        </div>
      )}

      {tab === 'courses' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {assignedCourses.map((c) => {
            const count = db.enrollments.filter((e) => e.courseId === c.id).length;
            const modCount = db.modules.filter((m) => m.courseId === c.id).length;
            return (
              <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                <p className="font-mono text-xs text-blue-700">{c.code}</p>
                <h2 className="font-display text-lg font-bold text-slate-900">{c.title}</h2>
                <p className="text-xs text-slate-500">
                  {count} étudiant(s) · {modCount} module(s) · {c.modality}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCourseId(c.id);
                    setTab('lessons');
                  }}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white"
                >
                  Gérer modules &amp; leçons
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'lessons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Formation attribuée</label>
              <select
                value={activeCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {assignedCourses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!activeCourseId || !newModTitle.trim()) return;
                setPortalFeedback(null);
                const res = await saveModule({ courseId: activeCourseId, title: newModTitle.trim() });
                if (!res.ok) {
                  setPortalFeedback({ ok: false, text: res.error ?? 'Impossible de créer le module.' });
                  return;
                }
                setNewModTitle('');
                setPortalFeedback({ ok: true, text: 'Module enregistré et synchronisé.' });
              }}
              className="space-y-2 pt-3 border-t border-slate-100"
            >
              <label className="block text-xs font-semibold text-slate-800">Ajouter un module</label>
              <div className="flex gap-2">
                <input
                  value={newModTitle}
                  onChange={(e) => setNewModTitle(e.target.value)}
                  placeholder="Titre du module..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button type="submit" className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white">
                  Créer
                </button>
              </div>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const modId = newLessonModuleId || courseModules[0]?.id;
                if (!activeCourseId || !modId || !newLessonTitle.trim()) return;
                setPortalFeedback(null);
                const res = await saveLesson({
                  courseId: activeCourseId,
                  moduleId: modId,
                  title: newLessonTitle.trim(),
                  contentType: newLessonType,
                  textContent: newLessonContent.trim(),
                  isPublished: true,
                });
                if (!res.ok) {
                  setPortalFeedback({ ok: false, text: res.error ?? 'Impossible de publier la leçon.' });
                  return;
                }
                setNewLessonTitle('');
                setNewLessonContent('');
                setPortalFeedback({ ok: true, text: 'Leçon publiée et synchronisée dans le LMS.' });
              }}
              className="space-y-3 pt-4 border-t border-slate-100"
            >
              <h3 className="text-xs font-semibold text-slate-800">Publier une nouvelle leçon</h3>
              <select
                value={newLessonModuleId || courseModules[0]?.id || ''}
                onChange={(e) => setNewLessonModuleId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                {courseModules.map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
              <input
                required
                value={newLessonTitle}
                onChange={(e) => setNewLessonTitle(e.target.value)}
                placeholder="Titre de la leçon"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <select
                value={newLessonType}
                onChange={(e) => setNewLessonType(e.target.value as LessonContentType)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                <option value="text">Cours texte</option>
                <option value="video">Vidéo pédagogique</option>
                <option value="pdf">Document PDF</option>
                <option value="presentation">Présentation</option>
                <option value="exercise">Exercice pratique</option>
                <option value="assignment">Travail à remettre</option>
              </select>
              <textarea
                rows={4}
                required
                value={newLessonContent}
                onChange={(e) => setNewLessonContent(e.target.value)}
                placeholder="Contenu pédagogique, consignes ou liens..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button type="submit" className="w-full rounded-lg bg-blue-700 py-2 text-xs font-semibold text-white">
                Publier la leçon
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">Contenu publié du cours</h2>
            {courseModules.map((mod) => (
              <div key={mod.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                <h3 className="font-display text-sm font-bold text-slate-900">{mod.title}</h3>
                <ul className="divide-y divide-slate-100 text-xs">
                  {courseLessons
                    .filter((l) => l.moduleId === mod.id)
                    .map((l) => (
                      <li key={l.id} className="py-2 flex justify-between">
                        <span>{l.title}</span>
                        <span className="font-mono text-slate-500">{l.contentType} · {l.durationMinutes} min</span>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'grading' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Copies en attente de correction</h2>
          {pendingAttempts.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune copie en attente de correction manuelle.</p>
          ) : (
            pendingAttempts.map((att) => {
              const exam = db.exams.find((e) => e.id === att.examId);
              const student = db.students.find((s) => s.id === att.studentId);
              return (
                <div key={att.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                  <div className="flex justify-between text-sm">
                    <strong>{student ? `${student.firstName} ${student.lastName}` : 'Étudiant'}</strong>
                    <span className="text-xs text-slate-500">{exam?.title}</span>
                  </div>
                  {att.answers
                    .filter((a) => !a.isAutoGraded)
                    .map((ans) => {
                      const q = exam?.questions.find((qq) => qq.id === ans.questionId);
                      return (
                        <div key={ans.questionId} className="rounded bg-slate-50 p-3 text-xs space-y-2">
                          <p className="font-semibold">{q?.prompt}</p>
                          <p className="text-slate-700">Réponse : {ans.response.join(', ')}</p>
                          <div className="flex items-center gap-2">
                            <label>Points (max {q?.points}) :</label>
                            <input
                              type="number"
                              min={0}
                              max={q?.points ?? 10}
                              value={gradingPoints[ans.questionId] ?? 0}
                              onChange={(e) =>
                                setGradingPoints((p) => ({ ...p, [ans.questionId]: Number(e.target.value) }))
                              }
                              className="w-20 rounded border border-slate-300 px-2 py-1"
                            />
                          </div>
                        </div>
                      );
                    })}
                  <input
                    value={gradingFeedback[att.id] ?? ''}
                    onChange={(e) => setGradingFeedback((f) => ({ ...f, [att.id]: e.target.value }))}
                    placeholder="Commentaire pédagogique..."
                    className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setPortalFeedback(null);
                      const res = await gradeExamAttemptManual(
                        att.id,
                        gradingPoints,
                        {},
                        gradingFeedback[att.id] ?? ''
                      );
                      if (!res.ok) {
                        setPortalFeedback({ ok: false, text: res.error ?? 'Échec de la notation.' });
                      } else {
                        setPortalFeedback({ ok: true, text: 'Note définitive enregistrée et synchronisée.' });
                      }
                    }}
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Publier la note définitive
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'students' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Suivi pédagogique des inscrits</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-4">Matricule</th>
                  <th className="py-2 pr-4">Étudiant</th>
                  <th className="py-2 pr-4">Formation</th>
                  <th className="py-2 text-right">Progression</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enrolledInAssigned.map((enr) => {
                  const st = db.students.find((s) => s.id === enr.studentId);
                  const crs = db.courses.find((c) => c.id === enr.courseId);
                  if (!st || !crs) return null;
                  const prog = computeCourseProgress({
                    courseId: crs.id,
                    studentId: st.id,
                    modules: db.modules,
                    lessons: db.lessons,
                    progressRecords: db.lessonProgress,
                    exams: db.exams,
                    attempts: db.examAttempts,
                  });
                  return (
                    <tr key={enr.id}>
                      <td className="py-3 pr-4 font-mono text-xs">{st.studentCode}</td>
                      <td className="py-3 pr-4 font-medium">{st.firstName} {st.lastName}</td>
                      <td className="py-3 pr-4 text-xs text-slate-600">{crs.title}</td>
                      <td className="py-3 text-right font-mono tabular-nums">{prog.percentage}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
