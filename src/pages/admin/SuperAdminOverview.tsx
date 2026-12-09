import React, { useMemo, useState } from 'react';
import { useCpa } from '../../lib/cpaStore';
import {
  type AnalyticsPeriod,
  computeSuperAdminMetrics,
  formatMoney,
} from '../../lib/domainRules';

export const SuperAdminOverview: React.FC = () => {
  const { db } = useCpa();
  const [period, setPeriod] = useState<AnalyticsPeriod>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const metrics = useMemo(
    () =>
      computeSuperAdminMetrics({
        students: db.students,
        courses: db.courses,
        instructorsCount: db.instructors.length,
        enrollments: db.enrollments,
        payments: db.payments,
        examAttempts: db.examAttempts,
        certificates: db.certificates,
        period,
        customStart,
        customEnd,
      }),
    [db, period, customStart, customEnd]
  );

  const courseBreakdown = useMemo(() => {
    const maxEnroll = Math.max(
      1,
      ...db.courses.map((c) => db.enrollments.filter((e) => e.courseId === c.id).length)
    );
    return db.courses.slice(0, 6).map((c) => {
      const count = db.enrollments.filter((e) => e.courseId === c.id).length;
      const rev = db.payments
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
  }, [db.courses, db.enrollments, db.payments]);

  const paymentMethodsBreakdown = useMemo(() => {
    const total = Math.max(
      1,
      db.payments.filter((p) => p.status === 'Validé').reduce((s, p) => s + p.amount, 0)
    );
    return db.paymentMethods.map((m) => {
      const sum = db.payments
        .filter((p) => p.paymentMethodCode === m.code && p.status === 'Validé')
        .reduce((s, p) => s + p.amount, 0);
      return {
        code: m.code,
        name: m.name,
        sum,
        pct: Math.round((sum / total) * 100),
      };
    });
  }, [db.paymentMethods, db.payments]);

  const kpiCards = [
    { label: 'Total étudiants', value: metrics.totalStudents },
    { label: 'Nouveaux / Attente', value: metrics.newStudents },
    { label: 'Étudiants actifs', value: metrics.activeStudents },
    { label: 'Étudiants suspendus', value: metrics.suspendedStudents },
    { label: 'Total formations', value: metrics.totalCourses },
    { label: 'Formations publiées', value: metrics.publishedCourses },
    { label: 'En préparation', value: metrics.draftCourses },
    { label: 'Formateurs', value: metrics.totalInstructors },
    { label: 'Inscriptions en attente', value: metrics.pendingEnrollments },
    { label: 'Paiements en attente', value: metrics.pendingPayments },
    { label: 'Revenus encaissés', value: formatMoney(metrics.revenueCollected, db.siteSettings.defaultCurrency) },
    { label: 'Revenus attendus', value: formatMoney(metrics.expectedRevenue, db.siteSettings.defaultCurrency) },
    { label: 'Créances restantes', value: formatMoney(metrics.receivables, db.siteSettings.defaultCurrency) },
    { label: 'Taux de réussite', value: `${metrics.passRate}%` },
    { label: 'Certificats délivrés', value: metrics.certificatesIssued },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Tableau de bord central
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Indicateurs calculés en temps réel à partir des enregistrements effectifs de la plateforme.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            {[
              { id: 'all', label: 'Tout' },
              { id: 'today', label: 'Aujourd’hui' },
              { id: 'week', label: 'Semaine' },
              { id: 'month', label: 'Mois' },
              { id: 'year', label: 'Année' },
              { id: 'custom', label: 'Personnalisée' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id as AnalyticsPeriod)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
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

      {/* 15 Indicateurs KPI réels */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpiCards.map((k) => (
          <div
            key={k.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{k.label}</p>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* Graphiques dynamiques */}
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
