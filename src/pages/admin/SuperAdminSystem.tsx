import React, { useEffect, useState } from 'react';
import { ShieldAlert, Trash2 } from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';
import { ALL_PERMISSIONS } from '../../lib/seedData';
import type { SiteSettings, UserRole } from '../../types/cpa';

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
    sendAnnouncement,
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

  const [feedback, setFeedback] = useState<string | null>(null);

  // Notifications
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annTarget, setAnnTarget] = useState<UserRole | 'all'>('all');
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

  // Paramètres
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings>(db.siteSettings);

  useEffect(() => {
    setSettingsDraft(db.siteSettings);
  }, [db.siteSettings]);

  // Audit filter
  const [auditFilter, setAuditFilter] = useState('');

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-4 py-3 text-xs text-blue-900 dark:text-blue-200">
          {feedback}
        </div>
      )}

      {/* NOTIFICATIONS & SUPPORT */}
      {section === 'notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendAnnouncement({ title: annTitle, body: annBody, targetRole: annTarget });
              setAnnTitle('');
              setAnnBody('');
              setFeedback('Annonce générale diffusée.');
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h1 className="font-display text-xl font-bold">Diffuser une annonce</h1>
            <select
              value={annTarget}
              onChange={(e) => setAnnTarget(e.target.value as UserRole | 'all')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="all">Tous les utilisateurs</option>
              <option value="student">Étudiants uniquement</option>
              <option value="instructor">Formateurs uniquement</option>
            </select>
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
            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white">
              Envoyer la notification
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-xl font-bold">Messages reçus &amp; Assistance</h2>
            {db.supportMessages.length === 0 ? (
              <p className="text-xs text-slate-500">Aucun message reçu.</p>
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
                        onClick={() => replySupportMessage(msg.id, replyDrafts[msg.id] ?? 'Reçu')}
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
                    <button type="button" onClick={() => setTestimonialStatus(t.id, 'approved')} className="text-emerald-600 font-semibold">Approuver</button>
                    <button type="button" onClick={() => setTestimonialStatus(t.id, 'rejected')} className="text-rose-600">Rejeter</button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveNews({
                    title: newsTitle,
                    slug: newsTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                    excerpt: newsExcerpt,
                    body: newsExcerpt,
                    category: 'Actualité',
                    isPublished: true,
                    publishedAt: new Date().toISOString().slice(0, 10),
                  });
                  setNewsTitle('');
                  setNewsExcerpt('');
                  setFeedback('Actualité publiée sur la page d’accueil.');
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
              >
                <h2 className="font-display text-base font-bold">Publier une actualité</h2>
                <input required value={newsTitle} onChange={(e) => setNewsTitle(e.target.value)} placeholder="Titre de l’actualité" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <textarea required rows={2} value={newsExcerpt} onChange={(e) => setNewsExcerpt(e.target.value)} placeholder="Résumé..." className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Publier</button>
              </form>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveFaq({
                    question: faqQ,
                    answer: faqA,
                    displayOrder: db.faqs.length + 1,
                    isPublished: true,
                  });
                  setFaqQ('');
                  setFaqA('');
                  setFeedback('Question fréquente ajoutée.');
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
                setFeedback(`Compte administrateur créé pour ${admEmail}.`);
                setAdmFirst('');
                setAdmLast('');
                setAdmEmail('');
                setAdmPass('');
              } else {
                setFeedback(res.error ?? 'Erreur');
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
                            onChange={(e) => updateUserRoleAndStatus(u.id, e.target.value as UserRole, u.isActive)}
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
                          onChange={(e) => updateUserRoleAndStatus(u.id, u.role, e.target.checked)}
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
                            onChange={() => toggleRolePermission(r.slug, perm.code)}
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
              onClick={() => {
                purgeDemoData();
                setFeedback('Données de démonstration purgées.');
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

      {/* PARAMÈTRES GÉNÉRAUX */}
      {section === 'settings' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveSiteSettings(settingsDraft);
            setFeedback('Coordonnées officielles et paramètres globaux enregistrés et appliqués à toute la plateforme.');
          }}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 max-w-3xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-2xl font-bold">Paramètres généraux de l’établissement</h1>
              <p className="text-xs text-slate-500 mt-1">
                Gestion centralisée des coordonnées officielles : toute modification s’applique au pied de page, aux pages publiques, à l’inscription et aux documents PDF.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500">
              Backend : {supabaseConnected ? 'Supabase Connecté' : 'Base locale navigateur'}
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
      )}
    </div>
  );
};
