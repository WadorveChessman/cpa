import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  Database,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Globe,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';
import { canAccessSuperAdmin } from '../../lib/domainRules';
import { SuperAdminGate } from './SuperAdminGate';
import { SuperAdminOverview } from './SuperAdminOverview';
import { SuperAdminOperations } from './SuperAdminOperations';
import { SuperAdminPedagogy } from './SuperAdminPedagogy';
import { SuperAdminSystem } from './SuperAdminSystem';

type AdminSection =
  | 'overview'
  | 'pedagogy'
  | 'courses'
  | 'sessions'
  | 'categories'
  | 'students'
  | 'instructors'
  | 'enrollments'
  | 'payments'
  | 'finances'
  | 'exams'
  | 'certificates'
  | 'notifications'
  | 'content'
  | 'users'
  | 'rbac'
  | 'security'
  | 'audit'
  | 'diagnostics'
  | 'settings';

const SIDEBAR_ITEMS: {
  id: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Vue générale', icon: LayoutDashboard },
  { id: 'pedagogy', label: 'Supervision pédagogique', icon: GraduationCap },
  { id: 'courses', label: 'Formations', icon: BookOpen },
  { id: 'sessions', label: 'Séances & Présences', icon: CalendarDays },
  { id: 'categories', label: 'Catégories', icon: FolderTree },
  { id: 'students', label: 'Étudiants', icon: Users },
  { id: 'instructors', label: 'Formateurs', icon: UserCheck },
  { id: 'enrollments', label: 'Inscriptions', icon: ClipboardCheck },
  { id: 'payments', label: 'Paiements', icon: CreditCard },
  { id: 'finances', label: 'Finances', icon: FileSpreadsheet },
  { id: 'exams', label: 'Examens', icon: FileText },
  { id: 'certificates', label: 'Certificats', icon: Award },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'content', label: 'Contenu du site', icon: Globe },
  { id: 'users', label: 'Utilisateurs', icon: Users },
  { id: 'rbac', label: 'Rôles et permissions', icon: Shield },
  { id: 'security', label: 'Sécurité', icon: Lock },
  { id: 'audit', label: 'Journaux', icon: Activity },
  { id: 'diagnostics', label: 'Diagnostic Supabase', icon: Database },
  { id: 'settings', label: 'Paramètres', icon: Settings },
];

export const SuperAdminConsole: React.FC<{ onNavigate: (path: string) => void }> = ({
  onNavigate,
}) => {
  const {
    db,
    currentUser,
    sessionMfaVerified,
    logout,
    supabaseConnected,
    supabaseProjectRef,
    syncStatus,
    lastSyncedAt,
    lastSyncError,
    realtimeConnected,
    refreshAllData,
  } = useCpa();
  const [section, setSection] = useState<AdminSection>('overview');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    return () => {
      root.classList.remove('dark');
    };
  }, [darkMode]);

  const isAuthorized = canAccessSuperAdmin(currentUser, {
    requireMfa: db.siteSettings.requireMfaForAdmins,
    mfaVerified: sessionMfaVerified,
  });

  if (!isAuthorized || !currentUser) {
    return <SuperAdminGate onNavigate={onNavigate} />;
  }

  const unreadNotifs = db.notifications.filter(
    (n) => (n.recipientRole === 'super_admin' || n.recipientRole === 'all') && !n.isRead
  ).length;
  const inReviewCoursesCount = db.courses.filter((c) => c.status === 'in_review').length;
  const pendingPaymentsCount = db.payments.filter((p) =>
    ['En attente', 'En vérification'].includes(p.status)
  ).length;

  const getSidebarCount = (id: AdminSection): number => {
    if (id === 'courses') return inReviewCoursesCount;
    if (id === 'payments') return pendingPaymentsCount;
    if (id === 'notifications') return unreadNotifs;
    return 0;
  };

  const searchResults = globalSearch.trim()
    ? [
        ...db.students
          .filter((s) =>
            `${s.firstName} ${s.lastName} ${s.studentCode}`
              .toLowerCase()
              .includes(globalSearch.toLowerCase())
          )
          .slice(0, 3)
          .map((s) => ({ label: `${s.firstName} ${s.lastName} (${s.studentCode})`, target: 'students' as AdminSection })),
        ...db.courses
          .filter((c) => c.title.toLowerCase().includes(globalSearch.toLowerCase()))
          .slice(0, 3)
          .map((c) => ({ label: `Formation : ${c.title}`, target: 'courses' as AdminSection })),
      ]
    : [];

  return (
    <div className="min-h-screen flex bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Sidebar Desktop */}
      <aside
        className={`hidden lg:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all shrink-0 ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          {!collapsed && (
            <span className="font-display text-sm font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
              CPA Control Center
            </span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav aria-label="Navigation Super Admin" className="flex-1 overflow-y-auto p-2.5 space-y-0.5">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const count = getSidebarCount(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                title={item.label}
                className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && count > 0 && (
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                      active ? 'text-blue-100' : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Sidebar */}
      {mobileMenu && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-3 space-y-1 overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-white">CPA Control Center</span>
              <button type="button" onClick={() => setMobileMenu(false)} className="text-xs px-2 py-1 text-slate-600 dark:text-slate-300">Fermer</button>
            </div>
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const count = getSidebarCount(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileMenu(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap ${
                    section === item.id ? 'bg-blue-700 text-white' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {count > 0 && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums">{count}</span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex-1 bg-slate-950/50" onClick={() => setMobileMenu(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md relative">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              aria-label="Menu administration"
              className="lg:hidden rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Recherche globale (étudiants, formations)..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-1.5 text-xs"
              />
              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg z-30 p-1">
                  {searchResults.map((res, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSection(res.target);
                        setGlobalSearch('');
                      }}
                      className="w-full text-left px-3 py-2 text-xs rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {res.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 text-xs">
            <button
              type="button"
              onClick={() => setSection('diagnostics')}
              title="Ouvrir le diagnostic Supabase & RLS"
              className="hidden xl:flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 transition-colors"
            >
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  syncStatus === 'error'
                    ? 'bg-rose-500'
                    : syncStatus === 'offline'
                      ? 'bg-amber-500'
                      : supabaseConnected && realtimeConnected
                        ? 'bg-emerald-500'
                        : 'bg-blue-500'
                }`}
              />
              <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {supabaseConnected ? `Supabase ${supabaseProjectRef || ''}` : 'Supabase non configuré'}
              </span>
              {lastSyncedAt && (
                <span className="font-mono text-[10px] text-slate-400">
                  {new Date(lastSyncedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => refreshAllData('admin-header-refresh')}
              disabled={syncStatus === 'syncing'}
              aria-label="Actualiser les données depuis Supabase"
              title="Actualiser depuis Supabase"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Actualiser</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('notifications')}
              aria-label="Notifications administrateur"
              className="relative rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-1 -right-1 rounded-full bg-blue-700 px-1.5 text-[10px] font-bold text-white tabular-nums">
                  {unreadNotifs}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Passer en mode clair' : 'Passer en mode sombre'}
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="hidden sm:inline rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Site public
            </button>

            <div className="hidden sm:block text-right">
              <p className="font-semibold text-slate-900 dark:text-white leading-tight">
                {currentUser.firstName} {currentUser.lastName}
              </p>
              <p className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                {currentUser.role}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                logout();
                onNavigate('/');
              }}
              aria-label="Déconnexion"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {lastSyncError && (
          <div className="bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800 px-4 sm:px-6 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
            <span>Erreur de synchronisation Supabase : {lastSyncError}</span>
            <button
              type="button"
              onClick={() => setSection('diagnostics')}
              className="font-semibold underline"
            >
              Ouvrir le diagnostic
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          {section === 'overview' && (
            <SuperAdminOverview onOpenDiagnostics={() => setSection('diagnostics')} />
          )}
          {section === 'pedagogy' && <SuperAdminPedagogy />}
          {[
            'courses',
            'sessions',
            'categories',
            'students',
            'instructors',
            'enrollments',
            'payments',
            'finances',
            'exams',
            'certificates',
          ].includes(section) && (
            <SuperAdminOperations
              section={
                section as
                  | 'courses'
                  | 'sessions'
                  | 'categories'
                  | 'students'
                  | 'instructors'
                  | 'enrollments'
                  | 'payments'
                  | 'finances'
                  | 'exams'
                  | 'certificates'
              }
            />
          )}
          {['notifications', 'content', 'users', 'rbac', 'security', 'audit', 'diagnostics', 'settings'].includes(section) && (
            <SuperAdminSystem
              section={
                section as
                  | 'notifications'
                  | 'content'
                  | 'users'
                  | 'rbac'
                  | 'security'
                  | 'audit'
                  | 'diagnostics'
                  | 'settings'
              }
            />
          )}
        </main>
      </div>
    </div>
  );
};
