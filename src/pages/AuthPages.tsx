import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import {
  MODALITY_LABELS,
  canEnrollInCourse,
  computeFinancialSummary,
  formatMoney,
  getEnabledCourseModalities,
  getSelectableSessionsForCourse,
} from '../lib/domainRules';
import { uploadAssetToBucket } from '../lib/storageService';
import { CpaLogoMark, CpaOfficialCoordinates } from '../components/DesignSystem';
import type { CourseModalityCode, PaymentMethodCode } from '../types/cpa';

export const LoginPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const {
    db,
    loginPublic,
    requestPasswordReset,
    completePasswordRecovery,
    isPasswordRecoveryMode,
  } = useCpa();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Réinitialisation mot de passe
  const [forgotMode, setForgotMode] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await loginPublic(email, password);
    setLoading(false);
    if (!res.ok) {
      setError(res.error ?? 'Connexion impossible.');
      return;
    }
    if (res.role === 'super_admin') {
      onNavigate('/super-admin');
    } else if (res.role === 'instructor') {
      onNavigate('/formateur');
    } else {
      onNavigate('/etudiant');
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMessage(null);
    setLoading(true);
    const res = await requestPasswordReset(email);
    setLoading(false);
    if (!res.ok) {
      setError(res.error ?? 'Impossible de traiter la demande.');
      return;
    }
    setResetMessage(res.message ?? 'Demande envoyée.');
  };

  const handleRecoveryUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMessage(null);
    setLoading(true);
    const res = await completePasswordRecovery(newPassword);
    setLoading(false);
    if (!res.ok) {
      setError(res.error ?? 'Mise à jour impossible.');
      return;
    }
    setNewPassword('');
    setResetMessage('Votre mot de passe a été mis à jour. Vous pouvez maintenant vous connecter.');
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:py-20">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <CpaLogoMark label="" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
            {db.siteSettings.institutionName}
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {isPasswordRecoveryMode
              ? 'Nouveau mot de passe'
              : forgotMode
                ? 'Réinitialiser le mot de passe'
                : 'Bienvenue sur votre espace'}
          </h1>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {resetMessage && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{resetMessage}</span>
          </div>
        )}

        {isPasswordRecoveryMode ? (
          <form onSubmit={handleRecoveryUpdate} className="space-y-4">
            <div>
              <label htmlFor="recovery-password" className="block text-xs font-medium text-slate-700 mb-1">
                Nouveau mot de passe
              </label>
              <div className="relative">
                <input
                  id="recovery-password"
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 pl-3.5 pr-10 py-2.5 text-sm focus:outline-2 focus:outline-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              {loading ? 'Enregistrement...' : 'Enregistrer le mot de passe'}
            </button>
          </form>
        ) : forgotMode ? (
          <form onSubmit={handleForgotSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className="block text-xs font-medium text-slate-700 mb-1">
                Adresse électronique
              </label>
              <input
                id="reset-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-2 focus:outline-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              {loading ? 'Envoi...' : 'Envoyer le lien de réinitialisation'}
            </button>
            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setError(null);
                  setResetMessage(null);
                }}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Retour à la connexion
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1">
                Adresse électronique
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-2 focus:outline-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                  Mot de passe
                </label>
                <a
                  href="#mot-de-passe-oublie"
                  onClick={(e) => {
                    e.preventDefault();
                    setForgotMode(true);
                    setError(null);
                    setResetMessage(null);
                  }}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  Mot de passe oublié ?
                </a>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 pl-3.5 pr-10 py-2.5 text-sm focus:outline-2 focus:outline-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              {loading ? 'Vérification...' : 'Se connecter'}
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-slate-100 text-center">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
          >
            Retour à l’accueil
          </a>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC<{
  initialCourseId?: string;
  onNavigate: (path: string) => void;
}> = ({ initialCourseId = '', onNavigate }) => {
  const { db, registerStudentAndEnroll } = useCpa();
  const publishedCourses = db.courses.filter((c) => c.status === 'published');
  const enabledPaymentMethods = db.paymentMethods.filter((m) => m.isEnabled);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState<'F' | 'M' | 'Autre' | ''>('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Port-de-Paix');
  const [country, setCountry] = useState('Haïti');
  const [educationLevel, setEducationLevel] = useState('Baccalauréat / Secondaire');
  const [courseId, setCourseId] = useState(initialCourseId || publishedCourses[0]?.id || '');
  const [chosenModality, setChosenModality] = useState<CourseModalityCode | ''>('');
  const [sessionId, setSessionId] = useState<string>('');
  const [paymentPlan, setPaymentPlan] = useState<'full' | 'installments'>('full');
  const [discountCode, setDiscountCode] = useState('');
  const [declarePaymentNow, setDeclarePaymentNow] = useState(false);
  const [paymentMethodCode, setPaymentMethodCode] = useState<PaymentMethodCode>(
    enabledPaymentMethods[0]?.code ?? 'moncash'
  );
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [transactionRef, setTransactionRef] = useState('');
  const [supportingDocName, setSupportingDocName] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);

  useEffect(() => {
    if (publishedCourses.length === 0) return;
    const requestedPublished = initialCourseId
      ? publishedCourses.find((c) => c.id === initialCourseId)
      : undefined;
    if (requestedPublished) {
      setCourseId(requestedPublished.id);
      return;
    }
    if (!courseId || !publishedCourses.some((c) => c.id === courseId)) {
      setCourseId(publishedCourses[0].id);
    }
  }, [initialCourseId, publishedCourses, courseId]);

  const selectedCourse = publishedCourses.find((c) => c.id === courseId);
  const enabledModalities = useMemo(
    () => getEnabledCourseModalities(selectedCourse, db.courseModalities),
    [selectedCourse, db.courseModalities]
  );

  useEffect(() => {
    if (enabledModalities.length === 0) {
      setChosenModality('');
      return;
    }
    if (!chosenModality || !enabledModalities.some((m) => m.modalityCode === chosenModality)) {
      const urlMod =
        typeof window !== 'undefined'
          ? (new URLSearchParams(window.location.search).get('modality') as CourseModalityCode | null)
          : null;
      const matched = urlMod && enabledModalities.find((m) => m.modalityCode === urlMod);
      setChosenModality(matched ? matched.modalityCode : enabledModalities[0].modalityCode);
    }
  }, [enabledModalities, chosenModality]);

  const selectableSessions = useMemo(
    () =>
      selectedCourse
        ? getSelectableSessionsForCourse({
            courseId: selectedCourse.id,
            sessions: db.courseSessions,
            enrollments: db.enrollments,
            chosenModality: chosenModality || undefined,
          })
        : [],
    [selectedCourse, db.courseSessions, db.enrollments, chosenModality]
  );

  useEffect(() => {
    if (selectableSessions.length === 0) {
      setSessionId('');
      return;
    }
    if (!sessionId || !selectableSessions.some((s) => s.id === sessionId && !s.isFull)) {
      const urlSess =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('session') : null;
      const fromUrl = urlSess ? selectableSessions.find((s) => s.id === urlSess && !s.isFull) : undefined;
      const firstOpen = fromUrl || selectableSessions.find((s) => !s.isFull);
      setSessionId(firstOpen?.id || '');
    }
  }, [selectableSessions, sessionId]);

  const activeDiscount = discountCode
    ? db.discounts.find((d) => d.code.toUpperCase() === discountCode.trim().toUpperCase() && d.isActive)
    : undefined;

  const activeModalityConfig = enabledModalities.find((m) => m.modalityCode === chosenModality);

  const summary = useMemo(() => {
    if (!selectedCourse) return null;
    const courseForPrice =
      typeof activeModalityConfig?.customPrice === 'number'
        ? { ...selectedCourse, priceNormal: activeModalityConfig.customPrice, pricePromo: undefined }
        : selectedCourse;
    return computeFinancialSummary({
      course: courseForPrice,
      discount: activeDiscount,
      paidAmount: 0,
    });
  }, [selectedCourse, activeModalityConfig, activeDiscount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!acceptedTerms) {
      setError('Vous devez accepter les conditions générales d’inscription du CPA.');
      return;
    }
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (!courseId || !selectedCourse) {
      setError('Veuillez choisir une formation ouverte aux inscriptions.');
      return;
    }
    const enrollCheck = canEnrollInCourse(selectedCourse);
    if (!enrollCheck.allowed) {
      setError(enrollCheck.reason ?? 'Cette formation n’accepte pas d’inscriptions.');
      return;
    }
    if (enabledModalities.length > 0 && !chosenModality) {
      setError('Veuillez sélectionner une modalité d’apprentissage active.');
      return;
    }

    setSubmitting(true);
    const res = await registerStudentAndEnroll({
      firstName,
      lastName,
      birthDate,
      gender: gender || undefined,
      phone,
      email,
      password,
      address,
      city,
      country,
      educationLevel,
      courseId,
      paymentPlan,
      discountCode: activeDiscount?.code,
      paymentMethodCode: declarePaymentNow ? paymentMethodCode : undefined,
      paymentAmount: declarePaymentNow ? paymentAmount : undefined,
      transactionRef: declarePaymentNow ? transactionRef : undefined,
      supportingDocName: supportingDocName || undefined,
      chosenModality: chosenModality || undefined,
      sessionId: sessionId || undefined,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error ?? 'Erreur lors de l’enregistrement.');
      return;
    }
    setNeedsEmailConfirm(Boolean(res.needsEmailConfirmation));
    setCreatedCode(res.studentCode ?? 'Dossier validé');
  };

  if (createdCode) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="rounded-xl border border-emerald-200 bg-white p-8 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Dossier étudiant enregistré
          </h1>
          <p className="text-sm text-slate-600">
            Votre matricule unique attribué par le Centre Professionnel Aliane est :
          </p>
          <p className="font-mono text-2xl font-bold text-blue-700 bg-blue-50 py-3 rounded-lg border border-blue-200">
            {createdCode}
          </p>
          {needsEmailConfirm ? (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 leading-relaxed">
              Vérifiez votre boîte e-mail pour confirmer votre adresse avant de vous connecter (ou contactez le secrétariat CPA pour activer votre accès).
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              L’accès complet aux modules payants sera activé dès validation administrative du paiement.
            </p>
          )}
          <button
            type="button"
            onClick={() => onNavigate(needsEmailConfirm ? '/connexion' : '/etudiant')}
            className="w-full rounded-lg bg-blue-700 py-3 text-sm font-semibold text-white hover:bg-blue-800"
          >
            {needsEmailConfirm ? 'Aller à la page de connexion' : 'Accéder à mon espace étudiant'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-slate-900">Inscription étudiant</h1>
        <p className="text-sm text-slate-600 mt-1">
          Créez votre dossier personnel, générez votre matricule unique et sélectionnez votre modalité de formation.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-last" className="block text-xs font-medium text-slate-700 mb-1">Nom *</label>
              <input id="reg-last" required value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="reg-first" className="block text-xs font-medium text-slate-700 mb-1">Prénom *</label>
              <input id="reg-first" required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="reg-birth" className="block text-xs font-medium text-slate-700 mb-1">Date de naissance *</label>
              <input id="reg-birth" type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="reg-gender" className="block text-xs font-medium text-slate-700 mb-1">Sexe (administratif)</label>
              <select id="reg-gender" value={gender} onChange={(e) => setGender(e.target.value as typeof gender)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="">Non précisé</option>
                <option value="F">Féminin</option>
                <option value="M">Masculin</option>
                <option value="Autre">Autre</option>
              </select>
            </div>
            <div>
              <label htmlFor="reg-phone" className="block text-xs font-medium text-slate-700 mb-1">Téléphone *</label>
              <input id="reg-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+509 ..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1">E-mail *</label>
              <input id="reg-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="reg-pass" className="block text-xs font-medium text-slate-700 mb-1">Mot de passe (8+ caractères) *</label>
              <input id="reg-pass" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="reg-edu" className="block text-xs font-medium text-slate-700 mb-1">Niveau d’études *</label>
              <select id="reg-edu" value={educationLevel} onChange={(e) => setEducationLevel(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option>Fondamental / Primaire</option>
                <option>Baccalauréat / Secondaire</option>
                <option>Technique / Professionnel</option>
                <option>Universitaire (Licence / Master)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="reg-addr" className="block text-xs font-medium text-slate-700 mb-1">Adresse complète *</label>
              <input id="reg-addr" required value={address} onChange={(e) => setAddress(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="reg-city" className="block text-xs font-medium text-slate-700 mb-1">Ville *</label>
              <input id="reg-city" required value={city} onChange={(e) => setCity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="reg-country" className="block text-xs font-medium text-slate-700 mb-1">Pays *</label>
              <input id="reg-country" required value={country} onChange={(e) => setCountry(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900">Choix de formation, Modalité &amp; Paiement</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="reg-course" className="block text-xs font-medium text-slate-700 mb-1">Formation souhaitée *</label>
                {publishedCourses.length === 0 ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Aucune formation publiée n’est actuellement ouverte aux inscriptions.
                  </p>
                ) : (
                  <select
                    id="reg-course"
                    value={courseId}
                    onChange={(e) => {
                      setCourseId(e.target.value);
                      setChosenModality('');
                      setSessionId('');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {publishedCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.modality})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {enabledModalities.length > 0 && (
                <div>
                  <label htmlFor="reg-modality" className="block text-xs font-medium text-slate-700 mb-1">
                    Modalité d’apprentissage *
                  </label>
                  <select
                    id="reg-modality"
                    value={chosenModality}
                    onChange={(e) => {
                      setChosenModality(e.target.value as CourseModalityCode);
                      setSessionId('');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {enabledModalities.map((m) => (
                      <option key={m.id} value={m.modalityCode}>
                        {MODALITY_LABELS[m.modalityCode]}
                        {typeof m.customPrice === 'number' && selectedCourse
                          ? ` (${formatMoney(m.customPrice, selectedCourse.currency)})`
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectableSessions.length > 0 && (
                <div>
                  <label htmlFor="reg-session" className="block text-xs font-medium text-slate-700 mb-1">
                    Cohorte / Session
                  </label>
                  <select
                    id="reg-session"
                    value={sessionId}
                    onChange={(e) => setSessionId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {selectableSessions.map((sess) => (
                      <option key={sess.id} value={sess.id} disabled={sess.isFull}>
                        {sess.title} · {sess.startDate} ({sess.isFull ? 'Complet' : `${sess.remainingSeats} places`})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="reg-plan" className="block text-xs font-medium text-slate-700 mb-1">Modalité financière</label>
                <select id="reg-plan" value={paymentPlan} onChange={(e) => setPaymentPlan(e.target.value as 'full' | 'installments')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  <option value="full">Paiement intégral</option>
                  <option value="installments">Paiement échelonné (acompte + tranches)</option>
                </select>
              </div>
              <div>
                <label htmlFor="reg-coupon" className="block text-xs font-medium text-slate-700 mb-1">Code promotionnel (optionnel)</label>
                <input
                  id="reg-coupon"
                  value={discountCode}
                  onChange={(e) => setDiscountCode(e.target.value)}
                  placeholder="Ex : RENTREE2027"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="reg-doc" className="block text-xs font-medium text-slate-700 mb-1">
                  Document justificatif (pièce d’identité ou diplôme, facultatif)
                </label>
                <input
                  id="reg-doc"
                  type="file"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploadingDoc(true);
                    const up = await uploadAssetToBucket({
                      bucket: 'student-documents',
                      file,
                      folder: 'registrations',
                    });
                    setUploadingDoc(false);
                    setSupportingDocName(up.ok && up.storagePath ? up.storagePath : file.name);
                  }}
                  className="w-full text-xs text-slate-600"
                />
                {uploadingDoc && <p className="text-[11px] text-blue-700 mt-1">Téléversement sécurisé...</p>}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={declarePaymentNow}
                  onChange={(e) => {
                    setDeclarePaymentNow(e.target.checked);
                    if (e.target.checked && summary) setPaymentAmount(summary.netTotalDue);
                  }}
                />
                Déclarer un premier paiement maintenant (pour validation administrative)
              </label>

              {declarePaymentNow && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div>
                    <label htmlFor="pay-method" className="block text-xs font-medium text-slate-700 mb-1">Moyen</label>
                    <select
                      id="pay-method"
                      value={paymentMethodCode}
                      onChange={(e) => setPaymentMethodCode(e.target.value as PaymentMethodCode)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
                    >
                      {enabledPaymentMethods.map((m) => (
                        <option key={m.code} value={m.code}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pay-amount" className="block text-xs font-medium text-slate-700 mb-1">Montant versé</label>
                    <input
                      id="pay-amount"
                      type="number"
                      min={1}
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="pay-ref" className="block text-xs font-medium text-slate-700 mb-1">Référence transaction</label>
                    <input
                      id="pay-ref"
                      required={declarePaymentNow}
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder="Ex : MC-902814"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                J’accepte le règlement intérieur et les conditions d’inscription du Centre Professionnel Aliane.
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting || uploadingDoc || publishedCourses.length === 0}
              className="w-full rounded-lg bg-blue-700 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Enregistrement en cours...' : 'Valider mon inscription et générer mon matricule'}
            </button>
          </div>
        </div>

        {/* Récapitulatif financier & Coordonnées CPA */}
        <aside className="lg:col-span-4 space-y-4 sticky top-24">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">Récapitulatif financier</h2>
            {selectedCourse && summary ? (
              <div className="space-y-3 text-sm">
                <p className="font-semibold text-slate-900">{selectedCourse.title}</p>
                <dl className="divide-y divide-slate-100">
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Frais de scolarité</dt>
                    <dd className="font-mono tabular-nums">{formatMoney(summary.tuitionBase, selectedCourse.currency)}</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Frais d’inscription</dt>
                    <dd className="font-mono tabular-nums">{formatMoney(summary.registrationFee, selectedCourse.currency)}</dd>
                  </div>
                  {summary.discountAmount > 0 && (
                    <div className="py-2 flex justify-between text-emerald-700">
                      <dt>Remise ({activeDiscount?.code})</dt>
                      <dd className="font-mono tabular-nums">-{formatMoney(summary.discountAmount, selectedCourse.currency)}</dd>
                    </div>
                  )}
                  <div className="py-3 flex justify-between font-bold text-slate-900">
                    <dt>Total net à régler</dt>
                    <dd className="font-mono text-base tabular-nums">{formatMoney(summary.netTotalDue, selectedCourse.currency)}</dd>
                  </div>
                </dl>
                <p className="text-xs text-slate-500">
                  Moyens acceptés : {enabledPaymentMethods.map((m) => m.name).join(', ')}.
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Sélectionnez une formation pour afficher le détail.</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Assistance &amp; Secrétariat {db.siteSettings.shortName}
            </h3>
            <CpaOfficialCoordinates settings={db.siteSettings} compact />
          </div>
        </aside>
      </form>
    </div>
  );
};
