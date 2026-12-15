import React, { useEffect, useState } from 'react';
import { Activity, Database, RefreshCw, ShieldAlert, Trash2, UploadCloud } from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';
import { APP_VERSION } from '../../lib/pwa';
import { ALL_PERMISSIONS } from '../../lib/seedData';
import type { AnnouncementItem, SiteSettings, SupabaseDiagnosticReport, UserRole } from '../../types/cpa';

export const SuperAdminSystem: React.FC<{
  section:
    | 'notifications'
    | 'content'
    | 'users'
    | 'rbac'
    | 'security'
    | 'audit'
    | 'settings';
}> = ({ section }) => {
  const {
    db,
    supabaseConnected,
    supabaseProjectRef,
    syncStatus,
    lastSyncedAt,
    lastSyncError,
    realtimeConnected,
    pendingOfflineCount,
    legacyLocalSummary,
    refreshAllData,
    runSupabaseDiagnostics,
    migrateLegacyLocalDataToSupabase,
    dismissLegacyLocalData,
    sendAnnouncement,
    publishTargetedAnnouncement,
    replySupportMessage,
    setTestimonialStatus,
    saveNews,
    saveFaq,
    createAdminUser,
    updateUserRoleAndStatus,
    toggleRolePermission,
    saveSiteSettings,
    purgeDemoData,
  } = useCpa();

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Notifications & Annonces ciblées
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<AnnouncementItem['targetAudience']>('all');
  const [annCourseId, setAnnCourseId] = useState(db.courses[0]?.id ?? '');
  const [annSessionId, setAnnSessionId] = useState(db.courseSessions[0]?.id ?? '');
  const [annExpiresAt, setAnnExpiresAt] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Contenu public
  const [newsTitle, setNewsTitle] = useState('');
  const [newsExcerpt, setNewsExcerpt] = useState('');
  const [faqQ, setFaqQ] = useState('');
  const [faqA, setFaqA] = useState('');

  // Nouvel administrateur (rôle standard admin uniquement)
  const [admFirst, setAdmFirst] = useState('');
  const [admLast, setAdmLast] = useState('');
  const [admEmail, setAdmEmail] = useState('');
  const [admPass, setAdmPass] = useState('');

  // Paramètres & Diagnostic Supabase
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings>(db.siteSettings);
  const [diagReport, setDiagReport] = useState<SupabaseDiagnosticReport | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [migratingLegacy, setMigratingLegacy] = useState(false);

  useEffect(() => {
    setSettingsDraft(db.siteSettings);
  }, [db.siteSettings]);

  // Audit filter
  const [auditFilter, setAuditFilter] = useState('');

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            feedback.ok
              ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* NOTIFICATIONS & SUPPORT */}
      {section === 'notifications' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await publishTargetedAnnouncement({
                  title: annTitle,
                  content: annBody,
                  targetAudience: annAudience,
                  courseId: annAudience === 'course' ? annCourseId : undefined,
                  sessionId: annAudience === 'session' ? annSessionId : undefined,
                  expiresAt: annExpiresAt || undefined,
                });
                if (!res.ok) {
                  setFeedback({ ok: false, text: res.error ?? 'Impossible de diffuser l’annonce.' });
                  return;
                }
                if (annAudience === 'all' || annAudience === 'students' || annAudience === 'instructors') {
                  const mappedRole: UserRole | 'all' =
                    annAudience === 'students'
                      ? 'student'
                      : annAudience === 'instructors'
                        ? 'instructor'
                        : 'all';
                  await sendAnnouncement({ title: annTitle, body: annBody, targetRole: mappedRole });
                }
                setAnnTitle('');
                setAnnBody('');
                setAnnExpiresAt('');
                setFeedback({ ok: true, text: 'Annonce ciblée publiée et synchronisée.' });
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Diffuser une annonce ciblée
              </h1>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium mb-1">Public cible</label>
                  <select
                    value={annAudience}
                    onChange={(e) =>
                      setAnnAudience(e.target.value as AnnouncementItem['targetAudience'])
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="all">Tous les utilisateurs</option>
                    <option value="students">Étudiants uniquement</option>
                    <option value="instructors">Formateurs uniquement</option>
                    <option value="course">Formation spécifique</option>
                    <option value="session">Séance / Cohorte spécifique</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Expiration (optionnelle)</label>
                  <input
                    type="date"
                    value={annExpiresAt}
                    onChange={(e) => setAnnExpiresAt(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              {annAudience === 'course' && (
                <select
                  value={annCourseId}
                  onChange={(e) => setAnnCourseId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {db.courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              )}

              {annAudience === 'session' && (
                <select
                  value={annSessionId}
                  onChange={(e) => setAnnSessionId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {db.courseSessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.title} ({s.code})</option>
                  ))}
                </select>
              )}

              <input
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Titre de l’annonce"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <textarea
                required
                rows={3}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Contenu du message..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800">
                Publier l’annonce
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">Messages reçus &amp; Assistance</h2>
              {db.supportMessages.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Aucun message reçu.</p>
              ) : (
                db.supportMessages.map((msg) => (
                  <div key={msg.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <strong>{msg.senderName} ({msg.senderEmail})</strong>
                      <span className="font-mono">{msg.status}</span>
                    </div>
                    <p className="font-semibold">{msg.subject}</p>
                    <p className="text-slate-600 dark:text-slate-400">{msg.message}</p>
                    {msg.replyText ? (
                      <p className="text-emerald-700 dark:text-emerald-400">Réponse : {msg.replyText}</p>
                    ) : (
                      <div className="flex gap-2 pt-1">
                        <input
                          value={replyDrafts[msg.id] ?? ''}
                          onChange={(e) => setReplyDrafts((d) => ({ ...d, [msg.id]: e.target.value }))}
                          placeholder="Votre réponse..."
                          className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await replySupportMessage(msg.id, replyDrafts[msg.id] ?? 'Reçu');
                            if (!res.ok) {
                              setFeedback({ ok: false, text: res.error ?? 'Impossible d’envoyer la réponse.' });
                            } else {
                              setFeedback({ ok: true, text: 'Réponse enregistrée.' });
                            }
                          }}
                          className="rounded bg-blue-700 px-3 py-1.5 font-semibold text-white"
                        >
                          Répondre
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Historique des annonces ciblées ({db.announcements.length})
            </h2>
            {db.announcements.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Aucune annonce ciblée publiée pour l’instant.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {db.announcements.slice(0, 12).map((ann) => {
                  const crs = ann.courseId ? db.courses.find((c) => c.id === ann.courseId) : undefined;
                  const sess = ann.sessionId ? db.courseSessions.find((s) => s.id === ann.sessionId) : undefined;
                  return (
                    <div key={ann.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-slate-900 dark:text-white">{ann.title}</strong>
                        <span className="font-mono text-[10px] text-blue-700 dark:text-blue-400">
                          {ann.targetAudience}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{ann.content}</p>
                      <p className="text-[11px] text-slate-400">
                        {crs ? `Formation : ${crs.title} · ` : ''}
                        {sess ? `Séance : ${sess.title} · ` : ''}
                        Publiée le {new Date(ann.createdAt).toLocaleDateString('fr-FR')}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONTENU DU SITE PUBLIC */}
      {section === 'content' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Gestion du contenu public</h1>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="font-display text-base font-bold">Modération des témoignages</h2>
              {db.testimonials.map((t) => (
                <div key={t.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2">
                  <div className="flex justify-between">
                    <strong>{t.authorName}</strong>
                    <span className="font-mono">{t.status}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">« {t.quote} »</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await setTestimonialStatus(t.id, 'approved');
                        if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Erreur.' });
                      }}
                      className="text-emerald-600 font-semibold"
                    >
                      Approuver
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await setTestimonialStatus(t.id, 'rejected');
                        if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Erreur.' });
                      }}
                      className="text-rose-600"
                    >
                      Rejeter
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await saveNews({
                    title: newsTitle,
                    slug: newsTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                    excerpt: newsExcerpt,
                    body: newsExcerpt,
                    category: 'Actualité',
                    isPublished: true,
                    publishedAt: new Date().toISOString().slice(0, 10),
                  });
                  if (!res.ok) {
                    setFeedback({ ok: false, text: res.error ?? 'Erreur publication actualité.' });
                    return;
                  }
                  setNewsTitle('');
                  setNewsExcerpt('');
                  setFeedback({ ok: true, text: 'Actualité publiée sur la page d’accueil.' });
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
              >
                <h2 className="font-display text-base font-bold">Publier une actualité</h2>
                <input required value={newsTitle} onChange={(e) => setNewsTitle(e.target.value)} placeholder="Titre de l’actualité" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <textarea required rows={2} value={newsExcerpt} onChange={(e) => setNewsExcerpt(e.target.value)} placeholder="Résumé..." className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Publier</button>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await saveFaq({
                    question: faqQ,
                    answer: faqA,
                    displayOrder: db.faqs.length + 1,
                    isPublished: true,
                  });
                  if (!res.ok) {
                    setFeedback({ ok: false, text: res.error ?? 'Erreur ajout FAQ.' });
                    return;
                  }
                  setFaqQ('');
                  setFaqA('');
                  setFeedback({ ok: true, text: 'Question fréquente ajoutée.' });
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
              >
                <h2 className="font-display text-base font-bold">Ajouter une FAQ</h2>
                <input required value={faqQ} onChange={(e) => setFaqQ(e.target.value)} placeholder="Question" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <textarea required rows={2} value={faqA} onChange={(e) => setFaqA(e.target.value)} placeholder="Réponse officielle" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <button type="submit" className="rounded-lg bg-slate-900 dark:bg-blue-700 px-4 py-2 font-semibold text-white">Ajouter FAQ</button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* UTILISATEURS */}
      {section === 'users' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Utilisateurs &amp; Comptes administratifs</h1>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await createAdminUser({
                firstName: admFirst,
                lastName: admLast,
                email: admEmail,
                password: admPass,
                role: 'admin',
              });
              if (res.ok) {
                setFeedback({ ok: true, text: `Compte administrateur créé pour ${admEmail}.` });
                setAdmFirst('');
                setAdmLast('');
                setAdmEmail('');
                setAdmPass('');
              } else {
                setFeedback({ ok: false, text: res.error ?? 'Erreur' });
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end text-xs"
          >
            <input required value={admFirst} onChange={(e) => setAdmFirst(e.target.value)} placeholder="Prénom" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input required value={admLast} onChange={(e) => setAdmLast(e.target.value)} placeholder="Nom" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="email" required value={admEmail} onChange={(e) => setAdmEmail(e.target.value)} placeholder="E-mail" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="password" required minLength={8} value={admPass} onChange={(e) => setAdmPass(e.target.value)} placeholder="Mot de passe (8+)" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <button type="submit" className="rounded-lg bg-blue-700 py-2 font-semibold text-white">Créer compte admin</button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="p-3.5">Nom</th>
                  <th className="p-3.5">E-mail</th>
                  <th className="p-3.5">Rôle</th>
                  <th className="p-3.5">Actif</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.users.map((u) => {
                  const isProtectedSuperAdmin = u.role === 'super_admin';
                  return (
                    <tr key={u.id}>
                      <td className="p-3.5 font-medium">{u.firstName} {u.lastName}</td>
                      <td className="p-3.5 font-mono text-xs">{u.email}</td>
                      <td className="p-3.5">
                        {isProtectedSuperAdmin ? (
                          <span className="font-mono text-xs font-semibold text-blue-600">super_admin (protégé)</span>
                        ) : (
                          <select
                            value={u.role}
                            onChange={async (e) => {
                              const res = await updateUserRoleAndStatus(u.id, e.target.value as UserRole, u.isActive);
                              if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Impossible de modifier le rôle.' });
                            }}
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                          >
                            <option value="admin">admin</option>
                            <option value="instructor">instructor</option>
                            <option value="student">student</option>
                          </select>
                        )}
                      </td>
                      <td className="p-3.5">
                        <input
                          type="checkbox"
                          disabled={isProtectedSuperAdmin}
                          checked={u.isActive}
                          onChange={async (e) => {
                            const res = await updateUserRoleAndStatus(u.id, u.role, e.target.checked);
                            if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Impossible de modifier le statut.' });
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* RÔLES & PERMISSIONS RBAC */}
      {section === 'rbac' && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold">Matrice RBAC — Rôles et permissions</h1>
            <p className="text-xs text-slate-500 mt-1">
              Le Super Administrateur conserve l’ensemble des autorisations globales ; attribuez ou retirez précisément les permissions des Administrateurs et Formateurs.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="p-3.5">Permission</th>
                  <th className="p-3.5">Module</th>
                  {db.roles.map((r) => (
                    <th key={r.slug} className="p-3.5 text-center">{r.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ALL_PERMISSIONS.map((perm) => (
                  <tr key={perm.code}>
                    <td className="p-3.5">
                      <span className="font-mono font-semibold">{perm.code}</span>
                      <span className="block text-slate-500">{perm.description}</span>
                    </td>
                    <td className="p-3.5">{perm.module}</td>
                    {db.roles.map((r) => {
                      const checked = r.slug === 'super_admin' || r.permissions.includes(perm.code);
                      return (
                        <td key={r.slug} className="p-3.5 text-center">
                          <input
                            type="checkbox"
                            disabled={r.slug === 'super_admin'}
                            checked={checked}
                            onChange={async () => {
                              const res = await toggleRolePermission(r.slug, perm.code);
                              if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Modification RBAC impossible.' });
                            }}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SÉCURITÉ */}
      {section === 'security' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Sécurité &amp; Contrôle d’accès</h1>

          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-sm font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" />
                Purger les données de démonstration
              </h2>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Supprime les comptes, cours et paiements marqués « Démonstration » pour démarrer une base 100 % réelle.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await purgeDemoData();
                setFeedback(
                  res.ok
                    ? { ok: true, text: 'Données de démonstration purgées.' }
                    : { ok: false, text: res.error ?? 'Purge impossible.' }
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-600"
            >
              <Trash2 className="w-3.5 h-3.5" /> Purger démo
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Événements d’authentification &amp; sécurité</h2>
            {db.securityEvents.length === 0 ? (
              <p className="text-xs text-slate-500">Aucun événement de sécurité enregistré.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {db.securityEvents.slice(0, 30).map((ev) => (
                  <div key={ev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-blue-600">{ev.eventType}</span> ·{' '}
                      <span>{ev.userEmail}</span> · <span className="text-slate-500">{ev.targetRoute}</span>
                      {ev.details && <span className="text-slate-500"> — {ev.details}</span>}
                    </div>
                    <span className="font-mono text-slate-400">
                      {new Date(ev.createdAt).toLocaleString('fr-FR')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* JOURNAUX D'AUDIT */}
      {section === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="font-display text-2xl font-bold">Journaux d’audit système</h1>
            <input
              type="search"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder="Filtrer par action ou utilisateur..."
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-64"
            />
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="p-3">Horodatage</th>
                  <th className="p-3">Utilisateur</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Entité</th>
                  <th className="p-3">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.auditLogs
                  .filter((a) =>
                    `${a.action} ${a.actorEmail} ${a.entityType}`
                      .toLowerCase()
                      .includes(auditFilter.toLowerCase())
                  )
                  .slice(0, 50)
                  .map((log) => (
                    <tr key={log.id}>
                      <td className="p-3 font-mono whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('fr-FR')}
                      </td>
                      <td className="p-3">{log.actorEmail} ({log.actorRole})</td>
                      <td className="p-3 font-mono font-semibold text-blue-600">{log.action}</td>
                      <td className="p-3 font-mono">{log.entityType}</td>
                      <td className="p-3 font-mono text-slate-500 truncate max-w-xs">
                        {JSON.stringify(log.details)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PARAMÈTRES GÉNÉRAUX & DIAGNOSTIC SUPABASE */}
      {section === 'settings' && (
        <div className="space-y-6 max-w-4xl">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await saveSiteSettings(settingsDraft);
              setFeedback(
                res.ok
                  ? {
                      ok: true,
                      text: 'Coordonnées officielles et paramètres globaux enregistrés dans Supabase et appliqués à toute la plateforme.',
                    }
                  : { ok: false, text: res.error ?? 'Impossible d’enregistrer les paramètres.' }
              );
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="font-display text-2xl font-bold">Paramètres généraux de l’établissement</h1>
                <p className="text-xs text-slate-500 mt-1">
                  Gestion centralisée des coordonnées officielles : toute modification s’applique au pied de page, aux pages publiques, à l’inscription et aux documents PDF.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500">
                Backend : {supabaseConnected ? `Supabase Connecté (${supabaseProjectRef})` : 'Base locale navigateur'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label htmlFor="set-inst-name" className="block font-medium mb-1">Nom officiel</label>
                <input id="set-inst-name" required value={settingsDraft.institutionName} onChange={(e) => setSettingsDraft({ ...settingsDraft, institutionName: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="set-slogan" className="block font-medium mb-1">Slogan</label>
                <input id="set-slogan" value={settingsDraft.slogan} onChange={(e) => setSettingsDraft({ ...settingsDraft, slogan: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="set-phone-1" className="block font-medium mb-1">Téléphone 1</label>
                <input id="set-phone-1" required value={settingsDraft.phone} onChange={(e) => setSettingsDraft({ ...settingsDraft, phone: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label htmlFor="set-phone-2" className="block font-medium mb-1">Téléphone 2</label>
                <input id="set-phone-2" value={settingsDraft.secondaryPhone ?? ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, secondaryPhone: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="set-address" className="block font-medium mb-1">Adresse officielle</label>
                <input id="set-address" required value={settingsDraft.address} onChange={(e) => setSettingsDraft({ ...settingsDraft, address: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="set-map-url" className="block font-medium mb-1">Lien cartographique (URL HTTPS, optionnel)</label>
                <input id="set-map-url" type="url" placeholder="https://maps.google.com/..." value={settingsDraft.mapUrl ?? ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, mapUrl: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="set-email" className="block font-medium mb-1">E-mail officiel (optionnel)</label>
                <input id="set-email" type="email" placeholder="Laisser vide si non configuré" value={settingsDraft.email} onChange={(e) => setSettingsDraft({ ...settingsDraft, email: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="set-currency" className="block font-medium mb-1">Devise principale</label>
                <select id="set-currency" value={settingsDraft.defaultCurrency} onChange={(e) => setSettingsDraft({ ...settingsDraft, defaultCurrency: e.target.value as SiteSettings['defaultCurrency'] })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="HTG">HTG (Gourde haïtienne)</option>
                  <option value="USD">USD (Dollar US)</option>
                  <option value="EUR">EUR (Euro)</option>
                </select>
              </div>
              <div>
                <label htmlFor="set-signatory" className="block font-medium mb-1">Signataire des certificats</label>
                <input id="set-signatory" value={settingsDraft.certificateSignatory} onChange={(e) => setSettingsDraft({ ...settingsDraft, certificateSignatory: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="set-hero" className="block font-medium mb-1">Titre Hero page d’accueil</label>
                <input id="set-hero" value={settingsDraft.heroTitle} onChange={(e) => setSettingsDraft({ ...settingsDraft, heroTitle: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
            </div>

            <button type="submit" className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
              Enregistrer les paramètres
            </button>
          </form>

          {/* Diagnostic & Synchronisation Supabase */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-600" />
                  Diagnostic &amp; Synchronisation Supabase (Multi-appareils)
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Vérifie que téléphone et ordinateur interrogent la même base centrale, l’état Realtime et les droits RLS sur chaque table.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => refreshAllData('admin-settings-diagnostic')}
                  disabled={syncStatus === 'syncing'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  Actualiser depuis Supabase
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setDiagLoading(true);
                    const report = await runSupabaseDiagnostics();
                    setDiagReport(report);
                    setDiagLoading(false);
                  }}
                  disabled={diagLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                >
                  <Activity className="w-3.5 h-3.5" />
                  {diagLoading ? 'Analyse en cours...' : 'Exécuter diagnostic Supabase'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Projet Supabase</p>
                <p className="font-mono font-semibold mt-0.5">{supabaseProjectRef || 'Non configuré'}</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Version App</p>
                <p className="font-mono font-semibold mt-0.5">{APP_VERSION}</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Realtime</p>
                <p className={`font-semibold mt-0.5 ${realtimeConnected ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {realtimeConnected ? 'Connecté' : 'Veille / Polling'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">État Sync</p>
                <p className="font-mono font-semibold mt-0.5">{syncStatus}</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Dernière synchro</p>
                <p className="font-mono font-semibold mt-0.5">
                  {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString('fr-FR') : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">File hors ligne</p>
                <p className="font-mono font-semibold mt-0.5">{pendingOfflineCount}</p>
              </div>
            </div>

            {lastSyncError && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200">
                Dernière erreur de synchronisation : {lastSyncError}
              </div>
            )}

            {diagReport && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    Contrôlé le <strong className="font-mono">{new Date(diagReport.checkedAt).toLocaleString('fr-FR')}</strong> ·
                    Rôle : <strong className="font-mono">{diagReport.authenticatedRole}</strong>
                  </span>
                  <span className="font-mono">
                    {diagReport.summary.okCount} OK / {diagReport.summary.errorCount} erreur(s)
                  </span>
                </div>

                {(diagReport.summary.hasGrantError || diagReport.summary.hasRlsRecursion || diagReport.summary.hasMissingTables) && (
                  <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                    Action requise côté Supabase SQL Editor : exécutez les scripts additifs non destructifs{' '}
                    <code className="font-mono font-semibold">supabase/migrations/005_centralize_sync_and_rls.sql</code>{' '}
                    puis <code className="font-mono font-semibold">supabase/migrations/006_lms_platform_9_upgrade.sql</code>{' '}
                    pour corriger les droits GRANT / RLS, activer les tables 9.0, les buckets Storage et Realtime.
                  </div>
                )}

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="p-2.5">Table</th>
                        <th className="p-2.5">Statut</th>
                        <th className="p-2.5">Lignes</th>
                        <th className="p-2.5">Détail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {diagReport.tables.map((t) => (
                        <tr key={t.table}>
                          <td className="p-2.5 font-mono">{t.table}</td>
                          <td className="p-2.5">
                            <span className={`font-semibold ${t.ok ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {t.ok ? 'OK' : `ERREUR ${t.errorCode ?? t.statusCode ?? ''}`}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono tabular-nums">{t.rowCount ?? '—'}</td>
                          <td className="p-2.5 text-slate-500">{t.errorMessage ?? t.label}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {legacyLocalSummary && (
              <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-blue-950 dark:text-blue-200 flex items-center gap-1.5">
                      <UploadCloud className="w-4 h-4" />
                      Ancien cache navigateur détecté ({legacyLocalSummary.totalRecords} enregistrements)
                    </h3>
                    <p className="text-blue-800 dark:text-blue-300 mt-0.5">
                      Formations : {legacyLocalSummary.coursesCount} · Catégories : {legacyLocalSummary.categoriesCount} ·
                      Étudiants : {legacyLocalSummary.studentsCount} · Inscriptions : {legacyLocalSummary.enrollmentsCount} ·
                      Paiements : {legacyLocalSummary.paymentsCount}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={migratingLegacy}
                      onClick={async () => {
                        setMigratingLegacy(true);
                        const res = await migrateLegacyLocalDataToSupabase();
                        setMigratingLegacy(false);
                        setFeedback(
                          res.ok
                            ? {
                                ok: true,
                                text: `Migration terminée : ${res.data?.migratedCount ?? 0} élément(s) transféré(s) vers Supabase.`,
                              }
                            : { ok: false, text: res.error ?? 'Échec de la migration locale.' }
                        );
                      }}
                      className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white disabled:opacity-60"
                    >
                      {migratingLegacy ? 'Migration...' : 'Migrer vers Supabase'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        dismissLegacyLocalData();
                        setFeedback({ ok: true, text: 'Ancien cache navigateur supprimé.' });
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium"
                    >
                      Supprimer le cache local
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
