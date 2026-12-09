import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import { CpaLogoMark, PWAInstallButton } from './DesignSystem';

interface PublicLayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

const PUBLIC_LINKS = [
  { label: 'Accueil', path: '/' },
  { label: 'Nos formations', path: '/formations' },
  { label: 'Comment ça marche', path: '/comment-ca-marche' },
  { label: 'Nos formateurs', path: '/formateurs' },
  { label: 'Certifications', path: '/certificats' },
  { label: 'À propos', path: '/a-propos' },
  { label: 'Contact', path: '/contact' },
];

export const PublicLayout: React.FC<PublicLayoutProps> = ({ currentPath, onNavigate, children }) => {
  const { db, currentUser, logout, supabaseConnected } = useCpa();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          {/* Zone 1 : Identité */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleNav('/');
            }}
            className="focus-visible:outline-2 focus-visible:outline-blue-700 rounded-md"
          >
            <CpaLogoMark />
          </a>

          {/* Zone 2 : Liens de navigation publique (strictement sans lien Admin) */}
          <nav aria-label="Navigation principale" className="hidden xl:flex items-center gap-6">
            {PUBLIC_LINKS.map((item) => {
              const active =
                item.path === '/'
                  ? currentPath === '/'
                  : currentPath.startsWith(item.path);
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(item.path);
                  }}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                    active
                      ? 'text-blue-700 border-b-2 border-blue-700'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Zone 3 : Actions compte utilisateur */}
          <div className="hidden xl:flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            {currentUser && (currentUser.role === 'student' || currentUser.role === 'instructor') ? (
              <>
                <button
                  type="button"
                  onClick={() => handleNav(currentUser.role === 'instructor' ? '/formateur' : '/etudiant')}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {currentUser.role === 'instructor' ? 'Espace formateur' : 'Mon espace étudiant'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    handleNav('/');
                  }}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1.5 whitespace-nowrap shrink-0"
                >
                  Déconnexion
                </button>
              </>
            ) : (
              <>
                <a
                  href="/connexion"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav('/connexion');
                  }}
                  className="text-sm font-medium text-slate-700 hover:text-slate-900 px-3 py-2 whitespace-nowrap shrink-0"
                >
                  Se connecter
                </a>
                <a
                  href="/inscription"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav('/inscription');
                  }}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  S’inscrire
                </a>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={mobileOpen}
            className="xl:hidden rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Drawer mobile */}
        {mobileOpen && (
          <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
            {PUBLIC_LINKS.map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.path);
                }}
                className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                  currentPath === item.path
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </a>
            ))}
            <div className="pt-3 border-t border-slate-200 flex flex-col gap-2">
              <PWAInstallButton />
              {currentUser && (currentUser.role === 'student' || currentUser.role === 'instructor') ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleNav(currentUser.role === 'instructor' ? '/formateur' : '/etudiant')}
                    className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white"
                  >
                    {currentUser.role === 'instructor' ? 'Espace formateur' : 'Mon espace étudiant'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      handleNav('/');
                    }}
                    className="w-full rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-700"
                  >
                    Déconnexion
                  </button>
                </>
              ) : (
                <>
                  <a
                    href="/connexion"
                    onClick={(e) => {
                      e.preventDefault();
                      handleNav('/connexion');
                    }}
                    className="w-full text-center rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-800"
                  >
                    Se connecter
                  </a>
                  <a
                    href="/inscription"
                    onClick={(e) => {
                      e.preventDefault();
                      handleNav('/inscription');
                    }}
                    className="w-full text-center rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white"
                  >
                    S’inscrire
                  </a>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 bg-slate-950 text-slate-300">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <CpaLogoMark dark />
            <p className="text-sm text-slate-400 leading-relaxed">
              {db.siteSettings.institutionName} — {db.siteSettings.slogan}
            </p>
            <p className="text-xs text-slate-500">
              {db.siteSettings.address} · {db.siteSettings.phone} · {db.siteSettings.email}
            </p>
            {!supabaseConnected && (
              <p className="text-xs text-amber-400">
                Environnement actif : Mode Démonstration Locale (données de test identifiées).
              </p>
            )}
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white mb-3">Navigation</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              {PUBLIC_LINKS.map((l) => (
                <li key={l.path}>
                  <a
                    href={l.path}
                    onClick={(e) => {
                      e.preventDefault();
                      handleNav(l.path);
                    }}
                    className="hover:text-white transition-colors"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white mb-3">Apprenants &amp; Accès</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <a
                  href="/connexion"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav('/connexion');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Se connecter (Étudiant / Formateur)
                </a>
              </li>
              <li>
                <a
                  href="/inscription"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav('/inscription');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Commencer mon inscription
                </a>
              </li>
              <li>
                <a
                  href="/certificats"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav('/certificats');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Vérifier un certificat
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white mb-3">Informations légales</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <a
                  href="/mentions-legales"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav('/mentions-legales');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Mentions légales &amp; Confidentialité
                </a>
              </li>
              <li className="text-xs text-slate-500 pt-2">
                Conception &amp; Ingénierie : ING. WORVENSKY-WADSON PIERRE
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-800/80">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              © {new Date().getFullYear()} {db.siteSettings.institutionName} ({db.siteSettings.shortName}). Tous droits réservés.
            </span>
            <span>CPA Platform 8.0</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
