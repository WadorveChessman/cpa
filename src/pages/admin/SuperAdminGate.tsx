import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Database, Eye, EyeOff, Lock, ShieldAlert } from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';

export const SuperAdminGate: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const {
    currentUser,
    supabaseConnected,
    loginSuperAdmin,
    logUnauthorizedAccess,
  } = useCpa();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await loginSuperAdmin(email, password);
    setLoading(false);
    if (!res.ok) setError(res.error ?? 'Authentification refusée.');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-xl border border-slate-800 bg-slate-900 p-8 space-y-6 shadow-2xl">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-400">
            <Lock className="w-4 h-4" />
            <span>Portail Privé d’Administration CPA</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Connexion Super Administrateur
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Authentification stricte via Supabase Auth et vérification du rôle dans la base centrale. Aucun compte local n’est autorisé.
          </p>
        </div>

        {!supabaseConnected && (
          <div className="rounded-lg border border-amber-700/70 bg-amber-950/50 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
            <Database className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-100">Configuration Supabase requise</p>
              <p className="leading-relaxed">
                Les variables <code className="font-mono">VITE_SUPABASE_URL</code> et{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> ne sont pas injectées dans ce build. Renseignez-les dans les{' '}
                <strong>Secrets / Variables GitHub Actions</strong> (ou dans <code className="font-mono">.env</code> / les Secrets de votre environnement), puis recompilez l’application.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-800 bg-rose-950/60 p-3 text-xs text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="sal-email" className="block text-xs font-medium text-slate-300 mb-1">
              Adresse e-mail
            </label>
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
            <label htmlFor="sal-pass" className="block text-xs font-medium text-slate-300 mb-1">
              Mot de passe
            </label>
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
          <button
            type="submit"
            disabled={loading || !supabaseConnected}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 py-2.5 text-sm font-semibold text-white transition-colors"
          >
            {loading ? 'Vérification...' : 'Accéder au Centre de Contrôle'}
          </button>
        </form>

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
