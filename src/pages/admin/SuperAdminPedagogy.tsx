import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  Clock,
  Download,
  Eye,
  GraduationCap,
  Printer,
  Search,
  ShieldAlert,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';
import {
  buildSupervisionCsvReport,
  computeSuperAdminPedagogicalSupervision,
  formatReadingDuration,
  getEffectivePassingScore,
  isFinalExam,
  type StudentSupervisionRow,
} from '../../lib/pedagogicalEngine';

type SupervisionStatusFilter =
  | 'all'
  | 'active_7d'
  | 'inactive'
  | 'in_training'
  | 'completed_chapters'
  | 'waiting_final'
  | 'failed_exam'
  | 'admis_certified';

type SortMode =
  | 'activity_desc'
  | 'progression_desc'
  | 'progression_asc'
  | 'name_asc'
  | 'score_desc';

export const SuperAdminPedagogy: React.FC = () => {
  const { db, overrideExamResultBySuperAdmin, issueCertificate } = useCpa();

  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<SupervisionStatusFilter>('all');
  const [minProgress, setMinProgress] = useState<number>(0);
  const [maxProgress, setMaxProgress] = useState<number>(100);
  const [sortMode, setSortMode] = useState<SortMode>('activity_desc');

  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
  const [overrideTargetAttemptId, setOverrideTargetAttemptId] = useState<string | null>(null);
  const [overrideScoreInput, setOverrideScoreInput] = useState<number>(75);
  const [overrideReasonInput, setOverrideReasonInput] = useState<string>('');
  const [overrideSubmitting, setOverrideSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const supervision = useMemo(
    () =>
      computeSuperAdminPedagogicalSupervision({
        students: db.students,
        courses: db.courses,
        modules: db.modules,
        lessons: db.lessons,
        progressRecords: db.lessonProgress,
        exams: db.exams,
        attempts: db.examAttempts,
        enrollments: db.enrollments,
        certificates: db.certificates,
        auditLogs: db.auditLogs,
        securityEvents: db.securityEvents,
      }),
    [
      db.students,
      db.courses,
      db.modules,
      db.lessons,
      db.lessonProgress,
      db.exams,
      db.examAttempts,
      db.enrollments,
      db.certificates,
      db.auditLogs,
      db.securityEvents,
    ]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = supervision.rows.filter((r) => {
      if (q) {
        const hay = `${r.student.firstName} ${r.student.lastName} ${r.student.email} ${r.student.studentCode} ${r.course.title}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (courseFilter !== 'all' && r.course.id !== courseFilter) return false;
      if (
        r.journey.chapterCompletionPercent < minProgress ||
        r.journey.chapterCompletionPercent > maxProgress
      ) {
        return false;
      }
      if (statusFilter === 'active_7d' && !r.isActive7Days) return false;
      if (statusFilter === 'inactive' && !r.isInactive) return false;
      if (
        statusFilter === 'in_training' &&
        (r.journey.finalExamPassed || !r.enrollment.accessGranted)
      ) {
        return false;
      }
      if (
        statusFilter === 'completed_chapters' &&
        !(
          r.journey.totalChapters > 0 &&
          r.journey.validatedChapters === r.journey.totalChapters
        )
      ) {
        return false;
      }
      if (
        statusFilter === 'waiting_final' &&
        !(
          r.journey.finalExamStatus === 'Disponible' ||
          r.journey.finalExamStatus === 'En attente de correction'
        )
      ) {
        return false;
      }
      if (statusFilter === 'failed_exam' && !r.hasFailedAnyExam) return false;
      if (
        statusFilter === 'admis_certified' &&
        !(r.journey.finalExamPassed || Boolean(r.journey.certificate))
      ) {
        return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === 'progression_desc') {
        return b.journey.chapterCompletionPercent - a.journey.chapterCompletionPercent;
      }
      if (sortMode === 'progression_asc') {
        return a.journey.chapterCompletionPercent - b.journey.chapterCompletionPercent;
      }
      if (sortMode === 'name_asc') {
        return `${a.student.lastName} ${a.student.firstName}`.localeCompare(
          `${b.student.lastName} ${b.student.firstName}`,
          'fr'
        );
      }
      if (sortMode === 'score_desc') {
        return (b.journey.averageExamScore ?? -1) - (a.journey.averageExamScore ?? -1);
      }
      return (b.lastActivityAt || '').localeCompare(a.lastActivityAt || '');
    });
    return sorted;
  }, [
    supervision.rows,
    search,
    courseFilter,
    statusFilter,
    minProgress,
    maxProgress,
    sortMode,
  ]);

  const selectedRow: StudentSupervisionRow | undefined = useMemo(() => {
    if (!selectedRowKey) return undefined;
    return supervision.rows.find((r) => `${r.student.id}::${r.course.id}` === selectedRowKey);
  }, [selectedRowKey, supervision.rows]);

  const exportCsv = () => {
    const csv = buildSupervisionCsvReport(filteredRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cpa-supervision-pedagogique-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const { metrics } = supervision;
  const kpiCards = [
    {
      label: 'Étudiants inscrits',
      value: metrics.totalEnrolledStudents,
      icon: Users,
      tone: 'text-slate-900 dark:text-white',
    },
    {
      label: 'Actifs (≤ 7 jours)',
      value: metrics.activeStudents,
      icon: Activity,
      tone: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Inactifs (> 7 jours)',
      value: metrics.inactiveStudents,
      icon: Clock,
      tone: 'text-amber-700 dark:text-amber-400',
    },
    {
      label: 'En formation',
      value: metrics.studentsInTraining,
      icon: BookOpen,
      tone: 'text-blue-700 dark:text-blue-400',
    },
    {
      label: 'Tous chapitres validés',
      value: metrics.studentsCompletedAllChapters,
      icon: GraduationCap,
      tone: 'text-slate-900 dark:text-white',
    },
    {
      label: 'Admis examen final',
      value: metrics.studentsPassedFinalExam,
      icon: Award,
      tone: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'En attente examen final',
      value: metrics.studentsWaitingFinalExam,
      icon: Clock,
      tone: 'text-blue-700 dark:text-blue-400',
    },
    {
      label: 'En échec d’examen',
      value: metrics.studentsFailedExam,
      icon: ShieldAlert,
      tone: 'text-rose-700 dark:text-rose-400',
    },
    {
      label: 'Certificats délivrés',
      value: metrics.certificatesIssued,
      icon: Award,
      tone: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Formations publiées',
      value: metrics.publishedCoursesCount,
      icon: BookOpen,
      tone: 'text-slate-900 dark:text-white',
    },
    {
      label: 'Taux de réussite global',
      value: `${metrics.globalPassRate}%`,
      icon: TrendingUp,
      tone: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      label: 'Progression moyenne',
      value: `${metrics.averageStudentProgression}%`,
      icon: TrendingUp,
      tone: 'text-blue-700 dark:text-blue-400',
    },
  ];

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTargetAttemptId) return;
    setOverrideSubmitting(true);
    setFeedback(null);
    const res = await overrideExamResultBySuperAdmin(
      overrideTargetAttemptId,
      overrideScoreInput,
      overrideReasonInput
    );
    setOverrideSubmitting(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error ?? 'Modification impossible.' });
      return;
    }
    setFeedback({
      ok: true,
      text: 'Note modifiée avec succès et enregistrée dans le journal d’audit officiel.',
    });
    setOverrideTargetAttemptId(null);
    setOverrideReasonInput('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Centre de supervision pédagogique
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pilotage temps réel de la progression par chapitre, des examens (seuil ≥ 75%), du temps actif et des certificats.
          </p>
        </div>

        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Exporter CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimer / PDF
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs flex items-center justify-between ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Fermer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 12 Indicateurs clés réels */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-slate-500">
                <span className="text-[11px] font-medium leading-tight">{card.label}</span>
                <Icon className="w-3.5 h-3.5 shrink-0" />
              </div>
              <p className={`font-mono text-xl font-bold tabular-nums ${card.tone}`}>{card.value}</p>
            </div>
          );
        })}
      </div>

      {/* Barre de filtres multi-critères */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs no-print">
        <div className="lg:col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher nom, email, code étudiant..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2"
          />
        </div>

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
        >
          <option value="all">Toutes les formations</option>
          {db.courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as SupervisionStatusFilter)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
        >
          <option value="all">Tous les statuts</option>
          <option value="active_7d">Actifs (≤ 7 jours)</option>
          <option value="inactive">Inactifs (&gt; 7 jours)</option>
          <option value="in_training">En formation</option>
          <option value="completed_chapters">Tous chapitres validés</option>
          <option value="waiting_final">En attente examen final</option>
          <option value="failed_exam">En échec d’examen</option>
          <option value="admis_certified">Admis / Certifiés</option>
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0}
            max={100}
            value={minProgress}
            onChange={(e) => setMinProgress(Number(e.target.value))}
            title="Progression min (%)"
            className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono"
          />
          <span className="text-slate-400">–</span>
          <input
            type="number"
            min={0}
            max={100}
            value={maxProgress}
            onChange={(e) => setMaxProgress(Number(e.target.value))}
            title="Progression max (%)"
            className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono"
          />
        </div>

        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
        >
          <option value="activity_desc">Tri : Dernière activité</option>
          <option value="progression_desc">Tri : Progression (décroissant)</option>
          <option value="progression_asc">Tri : Progression (croissant)</option>
          <option value="score_desc">Tri : Moyenne examens</option>
          <option value="name_asc">Tri : Nom (A–Z)</option>
        </select>
      </div>

      {/* Tableau général de supervision */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            Dossiers suivis ({filteredRows.length})
          </span>
          <span className="text-slate-500">
            Cliquez sur « Fiche détaillée » pour consulter le détail par chapitre ou ajuster une note avec audit.
          </span>
        </div>

        {filteredRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Aucun dossier étudiant ne correspond aux critères sélectionnés.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-950/60">
                  <th className="py-3 px-4">Étudiant</th>
                  <th className="py-3 px-4">Formation</th>
                  <th className="py-3 px-4">Chapitres</th>
                  <th className="py-3 px-4">Progression</th>
                  <th className="py-3 px-4">Moy. Examens</th>
                  <th className="py-3 px-4">Examen Final</th>
                  <th className="py-3 px-4">Temps lecture</th>
                  <th className="py-3 px-4">Certificat</th>
                  <th className="py-3 px-4">Dernière activité</th>
                  <th className="py-3 px-4 text-right no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRows.map((row) => (
                  <tr
                    key={`${row.student.id}::${row.course.id}`}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {row.student.firstName} {row.student.lastName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {row.student.studentCode} · {row.student.email}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-200">
                      {row.course.title}
                    </td>
                    <td className="py-3 px-4 font-mono">{row.chapterSummaryLabel}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full bg-blue-600"
                            style={{ width: `${row.journey.chapterCompletionPercent}%` }}
                          />
                        </div>
                        <span className="font-mono font-semibold">
                          {row.journey.chapterCompletionPercent}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {row.journey.averageExamScore !== null
                        ? `${row.journey.averageExamScore}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          row.journey.finalExamPassed
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : row.journey.finalExamStatus === 'Échoué'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {row.journey.finalExamBestScore !== null
                          ? `${row.journey.finalExamBestScore}% (${row.journey.admissionLabel})`
                          : row.journey.finalExamStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {formatReadingDuration(row.journey.totalReadingMinutes)}
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {row.journey.certificate ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          {row.journey.certificate.certificateNumber}
                        </span>
                      ) : (
                        <span className="text-slate-400">En attente</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500">
                      {row.lastActivityAt
                        ? new Date(row.lastActivityAt).toLocaleDateString('fr-FR')
                        : 'Aucune'}
                      {row.isInactive && (
                        <span className="block text-[10px] font-sans font-semibold text-amber-700">
                          Inactif &gt; 7j
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right no-print">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRowKey(`${row.student.id}::${row.course.id}`);
                          setOverrideTargetAttemptId(null);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Fiche détaillée
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Fiche Pédagogique Détaillée de l'étudiant */}
      {selectedRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-blue-700 dark:text-blue-400 font-semibold">
                  {selectedRow.student.studentCode} · Dossier pédagogique individuel
                </p>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {selectedRow.student.firstName} {selectedRow.student.lastName} —{' '}
                  {selectedRow.course.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRowKey(null)}
                aria-label="Fermer la fiche"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto text-xs">
              {/* Bloc Informations générales */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                <div>
                  <p className="text-slate-500">Coordonnées</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedRow.student.email}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">{selectedRow.student.phone}</p>
                </div>
                <div>
                  <p className="text-slate-500">Inscription &amp; Statut</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    Inscrit le{' '}
                    {new Date(selectedRow.enrollment.enrolledAt).toLocaleDateString('fr-FR')}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    Statut : {selectedRow.student.status} · {selectedRow.journey.admissionLabel}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Connexion &amp; Activité</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    Dernière connexion :{' '}
                    {selectedRow.lastLoginAt
                      ? new Date(selectedRow.lastLoginAt).toLocaleDateString('fr-FR')
                      : 'Non tracée'}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    Temps lecture : {formatReadingDuration(selectedRow.journey.totalReadingMinutes)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Certification</p>
                  {selectedRow.journey.certificate ? (
                    <p className="font-mono font-bold text-emerald-700 mt-0.5">
                      {selectedRow.journey.certificate.certificateNumber} (
                      {selectedRow.journey.certificate.finalScore}%)
                    </p>
                  ) : (
                    <div className="mt-1 space-y-1">
                      <p className="text-amber-700 font-semibold">Non encore délivré</p>
                      {selectedRow.journey.canReceiveAutomaticCertificate && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await issueCertificate(
                              selectedRow.student.id,
                              selectedRow.course.id,
                              false
                            );
                            setFeedback(
                              res.ok
                                ? {
                                    ok: true,
                                    text: `Certificat ${res.certificate?.certificateNumber} généré.`,
                                  }
                                : { ok: false, text: res.error ?? 'Erreur.' }
                            );
                          }}
                          className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Délivrer certificat
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Bloc Progression chapitre par chapitre */}
              <div className="space-y-2">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Progression détaillée chapitre par chapitre ({selectedRow.chapterSummaryLabel})
                </h3>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                        <th className="py-2.5 px-3">Chapitre</th>
                        <th className="py-2.5 px-3">Statut</th>
                        <th className="py-2.5 px-3">Leçons</th>
                        <th className="py-2.5 px-3">Temps lecture</th>
                        <th className="py-2.5 px-3">Tentatives</th>
                        <th className="py-2.5 px-3">Meilleur score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedRow.journey.chapters.map((ch) => (
                        <tr key={ch.module.id}>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                            Chapitre {ch.chapterNumber} : {ch.module.title}
                          </td>
                          <td className="py-2.5 px-3 font-medium">{ch.status}</td>
                          <td className="py-2.5 px-3 font-mono">
                            {ch.lessonsCompleted}/{ch.lessonsTotal}
                          </td>
                          <td className="py-2.5 px-3 font-mono">
                            {formatReadingDuration(ch.readingMinutes)}
                          </td>
                          <td className="py-2.5 px-3 font-mono">{ch.attemptsCount}</td>
                          <td className="py-2.5 px-3 font-mono font-semibold">
                            {ch.bestScore !== null ? `${ch.bestScore}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bloc Tentatives d'examens & Ajustement SuperAdmin audité */}
              {(() => {
                const studentCourseAttempts = db.examAttempts
                  .filter(
                    (a) =>
                      a.studentId === selectedRow.student.id &&
                      a.courseId === selectedRow.course.id
                  )
                  .sort((a, b) =>
                    (b.submittedAt || b.startedAt).localeCompare(a.submittedAt || a.startedAt)
                  );

                return (
                  <div className="space-y-3">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Évaluations &amp; Modification de note (SuperAdmin uniquement, avec audit)
                    </h3>

                    {studentCourseAttempts.length === 0 ? (
                      <p className="text-slate-500">Aucune tentative soumise sur cette formation.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                        {studentCourseAttempts.map((att) => {
                          const ex = db.exams.find((e) => e.id === att.examId);
                          const threshold = getEffectivePassingScore(ex);
                          return (
                            <div
                              key={att.id}
                              className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div>
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  {ex?.title ?? 'Examen'} (
                                  {ex && isFinalExam(ex) ? 'Examen Final' : 'Chapitre'}) · Tentative #
                                  {att.attemptNumber}
                                </p>
                                <p className="text-slate-500">
                                  Soumis le{' '}
                                  {new Date(att.submittedAt || att.startedAt).toLocaleString('fr-FR')}{' '}
                                  · Seuil {threshold}%
                                </p>
                              </div>
                              <div className="flex items-center gap-3">
                                <span
                                  className={`font-mono font-bold ${
                                    att.passed ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {att.scoreObtained}/{att.scoreMax} ({att.percentage}%) ·{' '}
                                  {att.passed ? 'Réussi' : 'Échoué'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOverrideTargetAttemptId(att.id);
                                    setOverrideScoreInput(att.percentage);
                                    setOverrideReasonInput('');
                                  }}
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100"
                                >
                                  Corriger note
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {overrideTargetAttemptId && (
                      <form
                        onSubmit={handleOverrideSubmit}
                        className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3"
                      >
                        <p className="font-bold text-amber-950">
                          Ajustement exceptionnel de note (journalisé dans l’audit de sécurité)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block font-medium text-amber-900 mb-1">
                              Nouvelle note (%)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.01"
                              required
                              value={overrideScoreInput}
                              onChange={(e) => setOverrideScoreInput(Number(e.target.value))}
                              className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-mono text-slate-900"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block font-medium text-amber-900 mb-1">
                              Motif obligatoire (≥ 5 caractères)
                            </label>
                            <input
                              required
                              minLength={5}
                              value={overrideReasonInput}
                              onChange={(e) => setOverrideReasonInput(e.target.value)}
                              placeholder="Ex : Réévaluation manuelle d’une question ouverte validée en commission"
                              className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-slate-900"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={overrideSubmitting}
                            className="rounded-lg bg-slate-900 px-4 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                          >
                            {overrideSubmitting
                              ? 'Enregistrement...'
                              : 'Appliquer et journaliser'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setOverrideTargetAttemptId(null)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700"
                          >
                            Annuler
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })()}

              {/* Timeline chronologique */}
              <div className="space-y-2">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Historique chronologique complet ({selectedRow.timeline.length})
                </h3>
                {selectedRow.timeline.length === 0 ? (
                  <p className="text-slate-500">Aucun événement tracé pour le moment.</p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {selectedRow.timeline.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-start justify-between gap-4"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{ev.title}</p>
                          <p className="text-slate-600 dark:text-slate-400">{ev.detail}</p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0">
                          {new Date(ev.timestamp).toLocaleString('fr-FR')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
