import React, { useState } from 'react';
import { CheckSquare, Plus, Trash2 } from 'lucide-react';
import type { Course, CourseModule, Exam, ExamAttempt, ExamQuestion, QuestionType, Student } from '../../types/cpa';

interface InstructorExamsAndGradingProps {
  mode: 'exams' | 'grading';
  courses: Course[];
  modules: CourseModule[];
  exams: Exam[];
  attempts: ExamAttempt[];
  students: Student[];
  onSaveExam: (exam: Exam) => Promise<{ ok: boolean; error?: string; data?: Exam }>;
  onDeleteExam: (examId: string) => Promise<{ ok: boolean; error?: string }>;
  onGradeManual: (
    attemptId: string,
    questionPoints: Record<string, number>,
    questionComments: Record<string, string>,
    feedback: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: 'QCM (Choix unique)',
  multiple_choice: 'Choix multiples',
  true_false: 'Vrai / Faux',
  short_answer: 'Réponse courte',
  open_text: 'Réponse ouverte / Rédaction',
  practical: 'Cas pratique',
  case_study: 'Étude de cas complète',
};

export const InstructorExamsAndGrading: React.FC<InstructorExamsAndGradingProps> = ({
  mode,
  courses,
  modules,
  exams,
  attempts,
  students,
  onSaveExam,
  onDeleteExam,
  onGradeManual,
  onFeedback,
}) => {
  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id || '');
  const [examDraft, setExamDraft] = useState<Exam>(() => ({
    id: '',
    courseId: courses[0]?.id || '',
    moduleId: '',
    title: '',
    description: '',
    durationMinutes: 45,
    passingScore: 75,
    maxAttempts: 0,
    availableFrom: '',
    availableUntil: '',
    shuffleQuestions: false,
    gradingMode: 'mixed',
    resultsPublished: true,
    isPublished: true,
    questions: [],
  }));

  const [gradingPoints, setGradingPoints] = useState<Record<string, number>>({});
  const [gradingComments, setGradingComments] = useState<Record<string, string>>({});
  const [gradingFeedback, setGradingFeedback] = useState<Record<string, string>>({});

  const assignedCourseIds = new Set(courses.map((c) => c.id));
  const pendingAttempts = attempts.filter(
    (a) => assignedCourseIds.has(a.courseId) && (a.status === 'pending_review' || a.status === 'submitted')
  );

  const loadExamForEdit = (ex: Exam) => {
    setSelectedExamId(ex.id);
    setExamDraft({
      ...ex,
      questions: ex.questions.map((q) => ({ ...q })),
    });
  };

  const resetNewExam = () => {
    setSelectedExamId('');
    setExamDraft({
      id: '',
      courseId: courses[0]?.id || '',
      moduleId: '',
      title: '',
      description: '',
      durationMinutes: 45,
      passingScore: 75,
      maxAttempts: 0,
      availableFrom: '',
      availableUntil: '',
      shuffleQuestions: false,
      gradingMode: 'mixed',
      resultsPublished: true,
      isPublished: true,
      questions: [
        {
          id: `q-${Date.now()}`,
          examId: '',
          questionType: 'single_choice',
          prompt: '',
          options: ['Option A', 'Option B', 'Option C'],
          correctAnswers: ['Option A'],
          points: 5,
          sortOrder: 1,
        },
      ],
    });
  };

  if (mode === 'grading') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              File de correction manuelle ({pendingAttempts.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Évaluez les questions ouvertes, cas pratiques et études de cas avant publication de la note.
            </p>
          </div>
        </div>

        {pendingAttempts.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            Aucune copie en attente de correction manuelle.
          </p>
        ) : (
          pendingAttempts.map((att) => {
            const exam = exams.find((e) => e.id === att.examId);
            const student = students.find((s) => s.id === att.studentId);
            return (
              <div key={att.id} className="rounded-xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-sm">
                  <div>
                    <strong className="text-slate-900">
                      {student ? `${student.firstName} ${student.lastName}` : 'Étudiant'}
                    </strong>
                    <span className="ml-2 font-mono text-xs text-slate-500">{student?.studentCode}</span>
                  </div>
                  <span className="text-xs font-medium text-slate-600">
                    {exam?.title} · Tentative #{att.attemptNumber}
                  </span>
                </div>

                {att.answers
                  .filter((a) => !a.isAutoGraded)
                  .map((ans) => {
                    const q = exam?.questions.find((qq) => qq.id === ans.questionId);
                    return (
                      <div key={ans.questionId} className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">{q?.prompt}</span>
                          <span className="font-mono text-slate-500">Barème : {q?.points ?? 10} pts</span>
                        </div>
                        <div className="rounded-md bg-white border border-slate-200 p-3 text-slate-800 whitespace-pre-line">
                          {ans.response.join('\n') || 'Aucune réponse fournie'}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                          <div>
                            <label className="block font-medium text-slate-600 mb-1">Note attribuée</label>
                            <input
                              type="number"
                              min={0}
                              max={q?.points ?? 10}
                              value={gradingPoints[ans.questionId] ?? 0}
                              onChange={(e) =>
                                setGradingPoints((p) => ({ ...p, [ans.questionId]: Number(e.target.value) }))
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="block font-medium text-slate-600 mb-1">Annotation sur la réponse</label>
                            <input
                              value={gradingComments[ans.questionId] ?? ''}
                              onChange={(e) =>
                                setGradingComments((c) => ({ ...c, [ans.questionId]: e.target.value }))
                              }
                              placeholder="Précision ou conseil pour l’étudiant..."
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}

                <input
                  value={gradingFeedback[att.id] ?? ''}
                  onChange={(e) => setGradingFeedback((f) => ({ ...f, [att.id]: e.target.value }))}
                  placeholder="Appréciation générale du formateur..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />

                <button
                  type="button"
                  onClick={async () => {
                    const res = await onGradeManual(
                      att.id,
                      gradingPoints,
                      gradingComments,
                      gradingFeedback[att.id] ?? ''
                    );
                    onFeedback(
                      res.ok
                        ? { ok: true, text: 'Note définitive publiée et étudiant notifié.' }
                        : { ok: false, text: res.error || 'Échec de la notation.' }
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <CheckSquare className="w-4 h-4" />
                  Publier la note définitive
                </button>
              </div>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Liste des examens existants */}
      <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">Examens ({exams.length})</h2>
          <button
            type="button"
            onClick={resetNewExam}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Nouvel examen
          </button>
        </div>

        <div className="space-y-2">
          {exams.map((ex) => {
            const crs = courses.find((c) => c.id === ex.courseId);
            return (
              <div
                key={ex.id}
                className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                  selectedExamId === ex.id ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => loadExamForEdit(ex)}
                    className="font-bold text-slate-900 text-left truncate flex-1"
                  >
                    {ex.title}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await onDeleteExam(ex.id);
                      if (selectedExamId === ex.id) resetNewExam();
                      onFeedback(
                        res.ok
                          ? { ok: true, text: 'Examen supprimé.' }
                          : { ok: false, text: res.error || 'Suppression impossible.' }
                      );
                    }}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-slate-500 truncate">{crs?.title || 'Formation'}</p>
                <p className="font-mono text-slate-600 tabular-nums">
                  {ex.questions.length} question(s) · {ex.durationMinutes} min · Seuil {ex.passingScore}%
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Éditeur complet d'examen */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!examDraft.courseId || !examDraft.title.trim()) {
            onFeedback({ ok: false, text: 'Sélectionnez une formation et saisissez un titre.' });
            return;
          }
          const payload: Exam = {
            ...examDraft,
            id: examDraft.id || `exam-${Date.now()}`,
            questions: examDraft.questions.map((q, idx) => ({
              ...q,
              sortOrder: idx + 1,
            })),
          };
          const res = await onSaveExam(payload);
          if (res.ok && res.data) {
            loadExamForEdit(res.data);
          }
          onFeedback(
            res.ok
              ? { ok: true, text: 'Examen enregistré et synchronisé.' }
              : { ok: false, text: res.error || 'Impossible d’enregistrer l’examen.' }
          );
        }}
        className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <h2 className="font-display text-lg font-bold text-slate-900">
          {examDraft.id ? `Modifier : ${examDraft.title}` : 'Créer un examen ou devoir évalué'}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Formation</label>
            <select
              value={examDraft.courseId}
              onChange={(e) => setExamDraft((d) => ({ ...d, courseId: e.target.value, moduleId: '' }))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Chapitre associé (ou Final)</label>
            <select
              value={examDraft.moduleId || ''}
              onChange={(e) => setExamDraft((d) => ({ ...d, moduleId: e.target.value || undefined }))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="">Examen Final de la formation</option>
              {modules
                .filter((m) => m.courseId === examDraft.courseId)
                .map((m, idx) => (
                  <option key={m.id} value={m.id}>
                    Chapitre {idx + 1} : {m.title}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Titre de l’examen</label>
            <input
              required
              value={examDraft.title}
              onChange={(e) => setExamDraft((d) => ({ ...d, title: e.target.value }))}
              placeholder="Ex: Évaluation finale — Module Réseaux"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Consignes</label>
            <input
              value={examDraft.description}
              onChange={(e) => setExamDraft((d) => ({ ...d, description: e.target.value }))}
              placeholder="Durée limitée, lisez chaque question attentivement."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Durée (min, 0=libre)</label>
            <input
              type="number"
              min={0}
              value={examDraft.durationMinutes}
              onChange={(e) => setExamDraft((d) => ({ ...d, durationMinutes: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Seuil CPA (min 75%)</label>
            <input
              type="number"
              min={75}
              max={100}
              value={Math.max(75, examDraft.passingScore)}
              onChange={(e) =>
                setExamDraft((d) => ({ ...d, passingScore: Math.max(75, Number(e.target.value)) }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Tentatives (0=Illimité)</label>
            <input
              type="number"
              min={0}
              max={20}
              value={examDraft.maxAttempts}
              onChange={(e) => setExamDraft((d) => ({ ...d, maxAttempts: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Ouverture</label>
            <input
              type="date"
              value={examDraft.availableFrom ? examDraft.availableFrom.slice(0, 10) : ''}
              onChange={(e) => setExamDraft((d) => ({ ...d, availableFrom: e.target.value || undefined }))}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Clôture</label>
            <input
              type="date"
              value={examDraft.availableUntil ? examDraft.availableUntil.slice(0, 10) : ''}
              onChange={(e) => setExamDraft((d) => ({ ...d, availableUntil: e.target.value || undefined }))}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-5 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(examDraft.shuffleQuestions)}
              onChange={(e) => setExamDraft((d) => ({ ...d, shuffleQuestions: e.target.checked }))}
            />
            Mélanger l’ordre des questions par étudiant
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={examDraft.resultsPublished !== false}
              onChange={(e) => setExamDraft((d) => ({ ...d, resultsPublished: e.target.checked }))}
            />
            Publier immédiatement les résultats auto-corrigés
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={examDraft.isPublished}
              onChange={(e) => setExamDraft((d) => ({ ...d, isPublished: e.target.checked }))}
            />
            Examen publié et visible aux étudiants
          </label>
        </div>

        {/* Questions */}
        <div className="space-y-3 pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Questions ({examDraft.questions.length})
            </h3>
            <button
              type="button"
              onClick={() => {
                const nextQ: ExamQuestion = {
                  id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  examId: examDraft.id,
                  questionType: 'single_choice',
                  prompt: '',
                  options: ['Choix 1', 'Choix 2', 'Choix 3'],
                  correctAnswers: ['Choix 1'],
                  points: 5,
                  sortOrder: examDraft.questions.length + 1,
                };
                setExamDraft((d) => ({ ...d, questions: [...d.questions, nextQ] }));
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Ajouter une question
            </button>
          </div>

          {examDraft.questions.map((q, idx) => (
            <div key={q.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">Question #{idx + 1}</span>
                <div className="flex items-center gap-2">
                  <select
                    value={q.questionType}
                    onChange={(e) => {
                      const qt = e.target.value as QuestionType;
                      const defaultOptions =
                        qt === 'true_false'
                          ? ['Vrai', 'Faux']
                          : ['open_text', 'practical', 'case_study', 'short_answer'].includes(qt)
                          ? []
                          : q.options.length > 0
                          ? q.options
                          : ['Option A', 'Option B'];
                      setExamDraft((d) => ({
                        ...d,
                        questions: d.questions.map((x) =>
                          x.id === q.id ? { ...x, questionType: qt, options: defaultOptions } : x
                        ),
                      }));
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1"
                  >
                    {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={q.points}
                    onChange={(e) =>
                      setExamDraft((d) => ({
                        ...d,
                        questions: d.questions.map((x) =>
                          x.id === q.id ? { ...x, points: Number(e.target.value) } : x
                        ),
                      }))
                    }
                    className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 tabular-nums"
                    title="Points"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setExamDraft((d) => ({
                        ...d,
                        questions: d.questions.filter((x) => x.id !== q.id),
                      }))
                    }
                    className="text-rose-600 hover:underline"
                  >
                    Supprimer
                  </button>
                </div>
              </div>

              <textarea
                rows={2}
                required
                value={q.prompt}
                onChange={(e) =>
                  setExamDraft((d) => ({
                    ...d,
                    questions: d.questions.map((x) =>
                      x.id === q.id ? { ...x, prompt: e.target.value } : x
                    ),
                  }))
                }
                placeholder="Énoncé complet de la question..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />

              {['single_choice', 'multiple_choice', 'true_false'].includes(q.questionType) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-600 mb-1">Options (séparées par |)</label>
                    <input
                      value={q.options.join(' | ')}
                      onChange={(e) =>
                        setExamDraft((d) => ({
                          ...d,
                          questions: d.questions.map((x) =>
                            x.id === q.id
                              ? { ...x, options: e.target.value.split('|').map((v) => v.trim()).filter(Boolean) }
                              : x
                          ),
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">
                      Bonnes réponses (séparées par |)
                    </label>
                    <input
                      value={q.correctAnswers.join(' | ')}
                      onChange={(e) =>
                        setExamDraft((d) => ({
                          ...d,
                          questions: d.questions.map((x) =>
                            x.id === q.id
                              ? {
                                  ...x,
                                  correctAnswers: e.target.value
                                    .split('|')
                                    .map((v) => v.trim())
                                    .filter(Boolean),
                                }
                              : x
                          ),
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                  </div>
                </div>
              )}

              {q.questionType === 'short_answer' && (
                <div>
                  <label className="block text-slate-600 mb-1">
                    Réponses exactes acceptées pour correction automatique (séparées par | — laisser vide pour correction manuelle)
                  </label>
                  <input
                    value={q.correctAnswers.join(' | ')}
                    onChange={(e) =>
                      setExamDraft((d) => ({
                        ...d,
                        questions: d.questions.map((x) =>
                          x.id === q.id
                            ? {
                                ...x,
                                correctAnswers: e.target.value
                                  .split('|')
                                  .map((v) => v.trim())
                                  .filter(Boolean),
                              }
                            : x
                        ),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-600 mb-1">
                  Explication pédagogique affichée après soumission (optionnel)
                </label>
                <input
                  value={q.explanation || ''}
                  onChange={(e) =>
                    setExamDraft((d) => ({
                      ...d,
                      questions: d.questions.map((x) =>
                        x.id === q.id ? { ...x, explanation: e.target.value } : x
                      ),
                    }))
                  }
                  placeholder="Expliquez brièvement pourquoi la réponse est correcte..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="submit"
          className="rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"
        >
          Enregistrer et synchroniser l’examen
        </button>
      </form>
    </div>
  );
};
