import React, { useMemo, useState } from 'react';
import { useCpa } from '../../lib/cpaStore';
import {
  type AnalyticsPeriod,
  MODALITY_LABELS,
  computeStudentAttendanceRate,
  computeSuperAdminMetrics,
  formatMoney,
} from '../../lib/domainRules';
import type { CourseModalityCode } from '../../types/cpa';
import { SupabaseDiagnosticPanel } from '../../components/SupabaseDiagnosticPanel';

export const SuperAdminOverview: React.FC<{ onOpenDiagnostics?: () => void }> = ({
  onOpenDiagnostics,
}) => {
  const { db } = useCpa();
  const [period, setPeriod] = useState<AnalyticsPeriod>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [courseFilter, setCourseFilter] = useState('');

  const scopedCourses = useMemo(
    () =>
      db.courses.filter((c) => {
        if (categoryFilter && c.categoryId !== categoryFilter) return false;
        if (courseFilter && c.id !== courseFilter) return false;
        return true;
      }),
    [db.courses, categoryFilter, courseFilter]
  );

  const scopedCourseIds = useMemo(() => new Set(scopedCourses.map((c) => c.id)), [scopedCourses]);
  const hasCourseScope = Boolean(categoryFilter || courseFilter);

  const scopedEnrollments = useMemo(
    () => (hasCourseScope ? db.enrollments.filter((e) => scopedCourseIds.has(e.courseId)) : db.enrollments),
    [db.enrollments, hasCourseScope, scopedCourseIds]
  );

  const scopedPayments = useMemo(
    () => (hasCourseScope ? db.payments.filter((p) => scopedCourseIds.has(p.courseId)) : db.payments),
    [db.payments, hasCourseScope, scopedCourseIds]
  );

  const scopedAttempts = useMemo(
    () => (hasCourseScope ? db.examAttempts.filter((a) => scopedCourseIds.has(a.courseId)) : db.examAttempts),
    [db.examAttempts, hasCourseScope, scopedCourseIds]
  );

  const scopedCertificates = useMemo(
    () => (hasCourseScope ? db.certificates.filter((c) => scopedCourseIds.has(c.courseId)) : db.certificates),
    [db.certificates, hasCourseScope, scopedCourseIds]
  );

  const metrics = useMemo(
    () =>
      computeSuperAdminMetrics({
        students: db.students,
        courses: scopedCourses,
        instructorsCount: db.instructors.length,
        enrollments: scopedEnrollments,
        payments: scopedPayments,
        examAttempts: scopedAttempts,
        certificates: scopedCertificates,
        period,
        customStart,
        customEnd,
      }),
    [
      db.students,
      db.instructors.length,
      scopedCourses,
      scopedEnrollments,
      scopedPayments,
      scopedAttempts,
      scopedCertificates,
      period,
      customStart,
      customEnd,
    ]
  );

  const attendanceStats = useMemo(
    () =>
      computeStudentAttendanceRate(
        hasCourseScope
          ? db.studentAttendance.filter((a) => scopedCourseIds.has(a.courseId))
          : db.studentAttendance
      ),
    [db.studentAttendance, hasCourseScope, scopedCourseIds]
  );

  const courseBreakdown = useMemo(() => {
    const maxEnroll = Math.max(
      1,
      ...scopedCourses.map((c) => scopedEnrollments.filter((e) => e.courseId === c.id).length)
    );
    return scopedCourses.slice(0, 6).map((c) => {
      const count = scopedEnrollments.filter((e) => e.courseId === c.id).length;
      const rev = scopedPayments
        .filter((p) => p.courseId === c.id && p.status === 'Validé')
        .reduce((s, p) => s + p.amount, 0);
      return {
        id: c.id,
        title: c.title,
        count,
        pct: Math.round((count / maxEnroll) * 100),
        rev,
        currency: c.currency,
      };
    });
  }, [scopedCourses, scopedEnrollments, scopedPayments]);

  const modalityBreakdown = useMemo(() => {
    const codes: CourseModalityCode[] = ['online_video', 'online_text', 'in_person', 'hybrid'];
    const total = Math.max(1, scopedEnrollments.length);
    return codes.map((code) => {
      const count = scopedEnrollments.filter((e) => (e.chosenModality ?? 'hybrid') === code).length;
      return {
        code,
        label: MODALITY_LABELS[code],
        count,
        pct: Math.round((count / total) * 100),
      };
    });
  }, [scopedEnrollments]);

  const paymentMethodsBreakdown = useMemo(() => {
    const total = Math.max(
      1,
      scopedPayments.filter((p) => p.status === 'Validé').reduce((s, p) => s + p.amount, 0)
    );
    return db.paymentMethods.map((m) => {
      const sum = scopedPayments
        .filter((p) => p.paymentMethodCode === m.code && p.status === 'Validé')
        .reduce((s, p) => s + p.amount, 0);
      return {
        code: m.code,
        name: m.name,
        sum,
        pct: Math.round((sum / total) * 100),
      };
    });
  }, [db.paymentMethods, scopedPayments]);

  const collectionRatio = useMemo(() => {
    if (metrics.expectedRevenue <= 0) return 0;
    return Math.min(100, Math.round((metrics.revenueCollected / metrics.expectedRevenue) * 100));
  }, [metrics.revenueCollected, metrics.expectedRevenue]);

  const activeSessionsCount = db.courseSessions.filter((s) =>
    ['planned', 'open', 'in_progress'].includes(s.status)
  ).length;

  const kpiCards = [
    { label: 'Total étudiants', value: metrics.totalStudents },
    { label: 'Nouveaux / Attente', value: metrics.newStudents },
    { label: 'Étudiants actifs', value: metrics.activeStudents },
    { label: 'Formations publiées', value: `${metrics.publishedCourses}/${metrics.totalCourses}` },
    { label: 'En révision admin', value: metrics.inReviewCourses, highlight: metrics.inReviewCourses > 0 },
    { label: 'Séances actives', value: activeSessionsCount },
    { label: 'Formateurs', value: metrics.totalInstructors },
    { label: 'Inscriptions en attente', value: metrics.pendingEnrollments },
    { label: 'Paiements à vérifier', value: metrics.pendingPayments, highlight: metrics.pendingPayments > 0 },
    { label: 'Revenus encaissés', value: formatMoney(metrics.revenueCollected, db.siteSettings.defaultCurrency) },
    { label: 'Revenus attendus', value: formatMoney(metrics.expectedRevenue, db.siteSettings.defaultCurrency) },
    { label: 'Créances restantes', value: formatMoney(metrics.receivables, db.siteSettings.defaultCurrency) },
    { label: 'Taux de réussite', value: `${metrics.passRate}%` },
    { label: 'Taux d’assiduité', value: `${attendanceStats.attendanceRate}%` },
    { label: 'Certificats délivrés', value: metrics.certificatesIssued },
    { label: 'Étudiants suspendus', value: metrics.suspendedStudents },
  ];

  // Pure SVG ring geometry for collection ratio
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - collectionRatio / 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Tableau de bord central
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Indicateurs calculés en temps réel à partir des enregistrements effectifs de la plateforme.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrer par catégorie"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCourseFilter('');
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="">Toutes catégories</option>
            {db.categories.map((cat) => (
              <option key={cat.id} value={cat.id}>{cat.name}</option>
            ))}
          </select>

          <select
            aria-label="Filtrer par formation"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 max-w-[200px]"
          >
            <option value="">Toutes formations</option>
            {db.courses
              .filter((c) => !categoryFilter || c.categoryId === categoryFilter)
              .map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
          </select>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            {[
              { id: 'all', label: 'Tout' },
              { id: 'today', label: 'Aujourd’hui' },
              { id: 'week', label: 'Semaine' },
              { id: 'month', label: 'Mois' },
              { id: 'year', label: 'Année' },
              { id: 'custom', label: 'Période' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id as AnalyticsPeriod)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  period === p.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {period === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
              />
              <span>→</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
              />
            </div>
          )}
        </div>
      </div>

      {/* Diagnostic Supabase & RLS en 1 clic */}
      <SupabaseDiagnosticPanel compact onOpenFullDiagnostics={onOpenDiagnostics} />

      {/* 16 Indicateurs KPI réels */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {kpiCards.map((k) => (
          <div
            key={k.label}
            className={`rounded-xl border p-4 ${
              k.highlight
                ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
            }`}
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{k.label}</p>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* Visualisations financières & modalités */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex items-center gap-6">
          <svg width="100" height="100" viewBox="0 0 100 100" className="shrink-0" aria-hidden="true">
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              className="text-slate-200 dark:text-slate-800"
            />
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              transform="rotate(-90 50 50)"
              className="text-emerald-600 dark:text-emerald-500"
            />
            <text
              x="50"
              y="54"
              textAnchor="middle"
              className="fill-slate-900 dark:fill-white font-mono text-sm font-bold"
            >
              {collectionRatio}%
            </text>
          </svg>
          <div className="space-y-1.5 text-xs min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Taux de recouvrement
            </h2>
            <p className="text-slate-600 dark:text-slate-300 tabular-nums">
              Encaissé :{' '}
              <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                {formatMoney(metrics.revenueCollected, db.siteSettings.defaultCurrency)}
              </strong>
            </p>
            <p className="text-slate-600 dark:text-slate-300 tabular-nums">
              Créances :{' '}
              <strong className="font-mono text-amber-700 dark:text-amber-400">
                {formatMoney(metrics.receivables, db.siteSettings.defaultCurrency)}
              </strong>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {attendanceStats.total} relevé(s) de présence · {attendanceStats.presentCount} présent(s)
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Inscriptions par modalité pédagogique
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {modalityBreakdown.map((m) => (
              <div key={m.code} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{m.label}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                    {m.count} ({m.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-blue-600 rounded-full" style={{ width: `${m.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Graphiques par formation et par mode de paiement */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Répartition des inscriptions et revenus par formation
          </h2>
          <div className="space-y-3">
            {courseBreakdown.map((item) => (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate pr-4">
                    {item.title}
                  </span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {item.count} inscrit(s) · {formatMoney(item.rev, item.currency)}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 rounded-full transition-all"
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Répartition des paiements validés
          </h2>
          <div className="space-y-3">
            {paymentMethodsBreakdown.map((pm) => (
              <div key={pm.code} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{pm.name}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                    {formatMoney(pm.sum, db.siteSettings.defaultCurrency)} ({pm.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pm.pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            Activité récente : {db.auditLogs.length} événement(s) journalisé(s) ·{' '}
            {db.supportMessages.filter((m) => m.status === 'open').length} message(s) support ouvert(s).
          </div>
        </div>
      </div>
    </div>
  );
};
