import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';

export const SuperAdminGate: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const {
    currentUser,
    hasSuperAdminAccount,
    supabaseConnected,
    loginSuperAdmin,
    bootstrapSuperAdmin,
    logUnauthorizedAccess,
  } = useCpa();

  // Mode Login
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Mode Initialisation premier Super Admin (mode local hors Supabase uniquement)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupMfaPin, setSetupMfaPin] = useState('');

  const loggedDeniedUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      currentUser &&
      currentUser.role !== 'super_admin' &&
      loggedDeniedUserRef.current !== currentUser.id
    ) {
      loggedDeniedUserRef.current = currentUser.id;
      logUnauthorizedAccess('/super-admin');
    }
  }, [currentUser, logUnauthorizedAccess]);

  // Refus strict si tout compte non-super_admin (étudiant, formateur ou admin) tente d'accéder à /super-admin
  if (currentUser && currentUser.role !== 'super_admin') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-rose-900/60 bg-slate-900 p-8 text-center space-y-4">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
          <h1 className="font-display text-xl font-bold">Accès non autorisé</h1>
          <p className="text-sm text-slate-400">
            Votre compte ({currentUser.email}) ne possède pas les privilèges Super Administrateur requis pour accéder à cette console. Cet incident a été journalisé.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="w-full rounded-lg bg-slate-800 hover:bg-slate-700 py-2.5 text-sm font-semibold text-white"
          >
            Retour à l’accueil public
          </button>
        </div>
      </div>
    );
  }

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await bootstrapSuperAdmin({
      firstName,
      lastName,
      email: setupEmail,
      password: setupPassword,
      mfaPin: setupMfaPin,
    });
    setLoading(false);
    if (!res.ok) setError(res.error ?? 'Erreur d’initialisation.');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await loginSuperAdmin(email, password, mfaCode);
    setLoading(false);
    if (!res.ok) setError(res.error ?? 'Authentification refusée.');
  };

  // Quand Supabase est configuré, ne jamais proposer la création d'un nouveau Super Admin
  const showLocalBootstrap = !supabaseConnected && !hasSuperAdminAccount;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-xl border border-slate-800 bg-slate-900 p-8 space-y-6 shadow-2xl">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-400">
            <Lock className="w-4 h-4" />
            <span>Portail Privé d’Administration CPA</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            {showLocalBootstrap
              ? 'Initialisation du Premier Super Admin'
              : 'Connexion Super Administrateur'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            {showLocalBootstrap
              ? 'Mode local hors ligne : définissez un compte local pour les tests d’administration.'
              : 'Authentification réservée au Super Administrateur enregistré. Accès vérifié côté base sécurisée.'}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-800 bg-rose-950/60 p-3 text-xs text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {showLocalBootstrap ? (
          <form onSubmit={handleBootstrap} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sa-first" className="block text-xs font-medium text-slate-300 mb-1">Prénom</label>
                <input
                  id="sa-first"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="sa-last" className="block text-xs font-medium text-slate-300 mb-1">Nom</label>
                <input
                  id="sa-last"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label htmlFor="sa-email" className="block text-xs font-medium text-slate-300 mb-1">E-mail Super Admin</label>
              <input
                id="sa-email"
                type="email"
                required
                value={setupEmail}
                onChange={(e) => setSetupEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="sa-pass" className="block text-xs font-medium text-slate-300 mb-1">Mot de passe fort (8+ caractères)</label>
              <input
                id="sa-pass"
                type="password"
                required
                minLength={8}
                value={setupPassword}
                onChange={(e) => setSetupPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="sa-mfa" className="block text-xs font-medium text-slate-300 mb-1">Code PIN MFA (6 chiffres)</label>
              <input
                id="sa-mfa"
                type="text"
                required
                pattern="\d{6}"
                maxLength={6}
                value={setupMfaPin}
                onChange={(e) => setSetupMfaPin(e.target.value)}
                placeholder="6 chiffres"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white"
            >
              {loading ? 'Initialisation...' : 'Créer le Super Admin et ouvrir la console'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="sal-email" className="block text-xs font-medium text-slate-300 mb-1">Adresse e-mail</label>
              <input
                id="sal-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="sal-pass" className="block text-xs font-medium text-slate-300 mb-1">Mot de passe</label>
              <div className="relative">
                <input
                  id="sal-pass"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-3 pr-10 py-2 text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {!supabaseConnected && (
              <div>
                <label htmlFor="sal-mfa" className="block text-xs font-medium text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1"><KeyRound className="w-3.5 h-3.5" /> Code MFA (6 chiffres, si activé)</span>
                </label>
                <input
                  id="sal-mfa"
                  type="text"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="Code MFA"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white"
            >
              {loading ? 'Vérification...' : 'Accéder au Centre de Contrôle'}
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-slate-800 text-center">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            Retour à l’accueil
          </button>
        </div>
      </div>
    </div>
  );
};
