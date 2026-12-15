import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  HardDrive,
  Lock,
  Radio,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import { APP_VERSION } from '../lib/pwa';
import type {
  DiagnosticRlsState,
  DiagnosticTableCategory,
  SupabaseDiagnosticReport,
} from '../types/cpa';

interface SupabaseDiagnosticPanelProps {
  compact?: boolean;
  onOpenFullDiagnostics?: () => void;
}

const HEALTH_BANNER_STYLES: Record<
  SupabaseDiagnosticReport['summary']['overallHealth'],
  { wrapper: string; badge: string; label: string }
> = {
  healthy: {
    wrapper:
      'border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100',
    badge: 'bg-emerald-600 text-white',
    label: 'Système Sain (100 % Opérationnel)',
  },
  degraded: {
    wrapper:
      'border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100',
    badge: 'bg-amber-600 text-white',
    label: 'Vérification Requise (Dégradé)',
  },
  critical: {
    wrapper:
      'border-rose-300 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/30 text-rose-950 dark:text-rose-100',
    badge: 'bg-rose-600 text-white',
    label: 'Anomalie Critique Base / RLS',
  },
  unconfigured: {
    wrapper:
      'border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100',
    badge: 'bg-slate-700 text-white',
    label: 'Supabase Non Configuré',
  },
};

const RLS_STATE_BADGE: Record<DiagnosticRlsState, { label: string; cls: string }> = {
  accessible: {
    label: 'OK · Lecture autorisée',
    cls: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800',
  },
  rls_blocked: {
    label: 'RLS bloqué / GRANT',
    cls: 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800',
  },
  rls_recursion: {
    label: 'Récursion RLS',
    cls: 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800',
  },
  missing_table: {
    label: 'Table absente',
    cls: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800',
  },
  network_error: {
    label: 'Erreur réseau',
    cls: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800',
  },
  not_configured: {
    label: 'Non configuré',
    cls: 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700',
  },
};

const CATEGORY_OPTIONS: Array<'all' | DiagnosticTableCategory> = [
  'all',
  'Sécurité & Auth',
  'Catalogue & LMS',
  'Finances & Certificats',
  'Contenu & Audit',
];

export const SupabaseDiagnosticPanel: React.FC<SupabaseDiagnosticPanelProps> = ({
  compact = false,
  onOpenFullDiagnostics,
}) => {
  const {
    supabaseConnected,
    supabaseProjectRef,
    syncStatus,
    lastSyncedAt,
    lastSyncError,
    realtimeConnected,
    pendingOfflineCount,
    refreshAllData,
    runSupabaseDiagnostics,
  } = useCpa();

  const [report, setReport] = useState<SupabaseDiagnosticReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | DiagnosticTableCategory>('all');
  const [errorsOnly, setErrorsOnly] = useState(false);

  const handleRunDiagnostic = async () => {
    setLoading(true);
    try {
      const res = await runSupabaseDiagnostics();
      setReport(res);
    } finally {
      setLoading(false);
    }
  };

  const avgLatencyMs = useMemo(() => {
    if (!report) return null;
    const measured = report.tables
      .map((t) => t.latencyMs)
      .filter((v): v is number => typeof v === 'number' && v >= 0);
    if (measured.length === 0) return null;
    return Math.round(measured.reduce((sum, n) => sum + n, 0) / measured.length);
  }, [report]);

  const filteredTables = useMemo(() => {
    if (!report) return [];
    return report.tables.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (errorsOnly && t.ok) return false;
      return true;
    });
  }, [report, categoryFilter, errorsOnly]);

  const healthMeta = report ? HEALTH_BANNER_STYLES[report.summary.overallHealth] : null;

  return (
    <section
      aria-label="Diagnostic central Supabase et politiques RLS"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Diagnostic Supabase, RLS, Storage &amp; Realtime
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Vérifie en un clic la connexion à la base centrale, la session Auth vérifiée, les{' '}
            {report?.summary.totalTables ?? 46} tables PostgreSQL, les politiques RLS, les 7 buckets
            Storage et la synchronisation multi-appareils.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {compact && onOpenFullDiagnostics && (
            <button
              type="button"
              onClick={onOpenFullDiagnostics}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Vue détaillée
            </button>
          )}
          <button
            type="button"
            onClick={() => refreshAllData('diagnostic-panel-refresh')}
            disabled={syncStatus === 'syncing' || !supabaseConnected}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            Synchroniser
          </button>
          <button
            type="button"
            onClick={handleRunDiagnostic}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Activity className={`w-4 h-4 ${loading ? 'animate-pulse' : ''}`} />
            {loading ? 'Analyse en cours...' : 'Lancer le diagnostic Supabase & RLS'}
          </button>
        </div>
      </div>

      {/* État temps réel permanent (avant même le clic) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-slate-500 dark:text-slate-400">Connexion Supabase</p>
          <p
            className={`font-semibold mt-0.5 ${
              supabaseConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {supabaseConnected ? 'Configuré' : 'Non configuré'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-slate-500 dark:text-slate-400">Projet Ref</p>
          <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
            {supabaseProjectRef || '—'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-slate-500 dark:text-slate-400">Version App</p>
          <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">{APP_VERSION}</p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-slate-500 dark:text-slate-400">Realtime</p>
          <p
            className={`font-semibold mt-0.5 ${
              realtimeConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {realtimeConnected ? 'Connecté' : 'Veille / Polling'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-slate-500 dark:text-slate-400">Dernière synchro</p>
          <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString('fr-FR') : '—'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-slate-500 dark:text-slate-400">File hors ligne</p>
          <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {pendingOfflineCount}
          </p>
        </div>
      </div>

      {lastSyncError && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200">
          Dernière erreur de synchronisation : {lastSyncError}
        </div>
      )}

      {report && healthMeta && (
        <div className="space-y-5 pt-2 border-t border-slate-200 dark:border-slate-800">
          {/* Bandeau de santé global */}
          <div className={`rounded-lg border p-4 flex flex-wrap items-center justify-between gap-3 ${healthMeta.wrapper}`}>
            <div className="flex items-center gap-3">
              {report.summary.overallHealth === 'healthy' ? (
                <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
              )}
              <div>
                <p className="font-display text-sm font-bold">{healthMeta.label}</p>
                <p className="text-xs opacity-90 mt-0.5">
                  Contrôlé le{' '}
                  <span className="font-mono">{new Date(report.checkedAt).toLocaleString('fr-FR')}</span> ·
                  Hôte : <span className="font-mono">{report.supabaseUrlHost}</span>
                  {avgLatencyMs !== null ? ` · Latence moyenne ${avgLatencyMs} ms` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 font-mono text-xs font-bold tabular-nums">
              <span className={`rounded-md px-2.5 py-1 ${healthMeta.badge}`}>
                {report.summary.okCount}/{report.summary.totalTables} tables OK
              </span>
              <span className="rounded-md border border-current/25 px-2.5 py-1">
                {report.storage.accessibleBuckets.length}/{report.storage.expectedBuckets.length} buckets
              </span>
            </div>
          </div>

          {/* 4 cartes d'état détaillées */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Database className="w-4 h-4 text-blue-600" aria-hidden="true" />
                <span>Base PostgreSQL</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                Joignable :{' '}
                <strong className={report.databaseReachable ? 'text-emerald-600' : 'text-rose-600'}>
                  {report.databaseReachable ? 'Oui' : 'Non'}
                </strong>
              </p>
              <p className="text-slate-500 dark:text-slate-400 font-mono">
                Tables OK : {report.summary.okCount} · Bloquées RLS : {report.summary.rlsBlockedCount}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <UserCheck className="w-4 h-4 text-blue-600" aria-hidden="true" />
                <span>Auth &amp; Profil vérifié</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 truncate">
                Session :{' '}
                <strong>{report.authSessionActive ? report.authEmail || 'Active' : 'Aucune'}</strong>
              </p>
              <p className="text-slate-500 dark:text-slate-400 font-mono">
                Rôle DB : {report.verifiedProfileFound ? report.verifiedProfileRole : report.authenticatedRole}
                {typeof report.superAdminCount === 'number'
                  ? ` · Super Admin(s) : ${report.superAdminCount}`
                  : ''}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Radio className="w-4 h-4 text-blue-600" aria-hidden="true" />
                <span>Temps réel &amp; Sync</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                Canal Realtime :{' '}
                <strong className={report.realtimeConnected ? 'text-emerald-600' : 'text-amber-600'}>
                  {report.realtimeConnected ? 'Souscrit' : 'Inactif / Repli'}
                </strong>
              </p>
              <p className="text-slate-500 dark:text-slate-400 font-mono">
                État : {syncStatus} · File : {pendingOfflineCount}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <HardDrive className="w-4 h-4 text-blue-600" aria-hidden="true" />
                <span>Supabase Storage</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                Buckets prêts :{' '}
                <strong className={report.storage.ok ? 'text-emerald-600' : 'text-amber-600'}>
                  {report.storage.accessibleBuckets.length} / {report.storage.expectedBuckets.length}
                </strong>
              </p>
              <p className="text-slate-500 dark:text-slate-400 truncate">
                {report.storage.missingOrInaccessibleBuckets.length > 0
                  ? `Manquants : ${report.storage.missingOrInaccessibleBuckets.join(', ')}`
                  : 'Tous les buckets requis répondent.'}
              </p>
            </div>
          </div>

          {/* Alerte remédiation SQL si besoin */}
          {(report.summary.hasGrantError ||
            report.summary.hasRlsRecursion ||
            report.summary.hasMissingTables ||
            report.summary.errorCount > 0 ||
            !report.storage.ok) &&
            report.isConfigured && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-950 dark:text-amber-100 space-y-1.5">
                <p className="font-semibold flex items-center gap-1.5">
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Actions recommandées dans Supabase SQL Editor :
                </p>
                <p className="leading-relaxed">
                  Exécutez les scripts idempotents{' '}
                  <code className="font-mono font-semibold">supabase/migrations/005_centralize_sync_and_rls.sql</code>{' '}
                  puis <code className="font-mono font-semibold">supabase/migrations/006_lms_platform_9_upgrade.sql</code>{' '}
                  pour corriger les droits GRANT / RLS et les buckets Storage. Pour nettoyer les données de test en
                  préservant votre Super Admin, exécutez d’abord l’audit{' '}
                  <code className="font-mono font-semibold">supabase/diagnostics/002_audit_v10_inventory.sql</code>{' '}
                  puis <code className="font-mono font-semibold">supabase/migrations/007_cleanup_demo_data_preserve_super_admin.sql</code>.
                </p>
              </div>
            )}

          {!compact && (
            <>
              {/* Vérification des 7 buckets Storage */}
              <div className="space-y-2">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Buckets Storage ({report.storage.expectedBuckets.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  {report.storage.expectedBuckets.map((bucket) => {
                    const ok = report.storage.accessibleBuckets.includes(bucket);
                    return (
                      <div
                        key={bucket}
                        className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 ${
                          ok
                            ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20'
                            : 'border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20'
                        }`}
                      >
                        <span className="font-mono font-medium truncate">{bucket}</span>
                        {ok ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-label="Accessible" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0" aria-label="Inaccessible" />
                        )}
                      </div>
                    );
                  })}
                </div>
                {report.storage.listingRestrictedByPolicy && report.storage.errorMessage && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Note Storage : {report.storage.errorMessage}
                  </p>
                )}
              </div>

              {/* Filtres et matrice des 46 tables RLS */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Matrice de vérification RLS ({filteredTables.length} / {report.tables.length} tables)
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      aria-label="Filtrer les tables par domaine"
                      value={categoryFilter}
                      onChange={(e) =>
                        setCategoryFilter(e.target.value as 'all' | DiagnosticTableCategory)
                      }
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                    >
                      {CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat === 'all' ? 'Tous les domaines' : cat}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setErrorsOnly((v) => !v)}
                      aria-pressed={errorsOnly}
                      className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                        errorsOnly
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      Erreurs uniquement ({report.summary.errorCount})
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                        <th className="p-2.5">Table</th>
                        <th className="p-2.5">Domaine</th>
                        <th className="p-2.5">Statut RLS</th>
                        <th className="p-2.5 text-right">Lignes</th>
                        <th className="p-2.5 text-right">Latence</th>
                        <th className="p-2.5">Détail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredTables.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-4 text-center text-slate-500">
                            Aucune table ne correspond au filtre sélectionné.
                          </td>
                        </tr>
                      ) : (
                        filteredTables.map((t) => {
                          const meta = RLS_STATE_BADGE[t.rlsState];
                          return (
                            <tr key={t.table}>
                              <td className="p-2.5 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                {t.table}
                              </td>
                              <td className="p-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {t.category}
                              </td>
                              <td className="p-2.5 whitespace-nowrap">
                                <span className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.cls}`}>
                                  {meta.label}
                                </span>
                              </td>
                              <td className="p-2.5 font-mono text-right tabular-nums">
                                {t.rowCount ?? '—'}
                              </td>
                              <td className="p-2.5 font-mono text-right tabular-nums text-slate-500">
                                {typeof t.latencyMs === 'number' ? `${t.latencyMs} ms` : '—'}
                              </td>
                              <td className="p-2.5 text-slate-500 dark:text-slate-400">
                                {t.errorMessage ?? t.label}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
