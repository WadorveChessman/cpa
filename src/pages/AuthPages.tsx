import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import { computeFinancialSummary, formatMoney } from '../lib/domainRules';
import type { PaymentMethodCode } from '../types/cpa';

export const LoginPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const { loginPublic } = useCpa();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
    onNavigate(res.role === 'instructor' ? '/formateur' : '/etudiant');
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-xl border border-slate-200 bg-white p-8 space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Connexion à votre espace</h1>
          <p className="text-sm text-slate-600 mt-1">
            Accédez à vos formations, cours en ligne, examens et certificats.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1">
              Adresse e-mail
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1">
              Mot de passe
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {loading ? 'Vérification...' : 'Se connecter'}
          </button>
        </form>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-2">
          <p className="font-semibold text-slate-800">Comptes de démonstration identifiés :</p>
          <div className="space-y-1">
            <p>
              Étudiant : <span className="font-mono">etudiant.demo@cpa-aliane.edu</span> · Mot de passe :{' '}
              <span className="font-mono">DemoCpa2027!</span>
            </p>
            <p>
              Formateur : <span className="font-mono">formateur.demo@cpa-aliane.edu</span> · Mot de passe :{' '}
              <span className="font-mono">DemoCpa2027!</span>
            </p>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setEmail('etudiant.demo@cpa-aliane.edu');
                setPassword('DemoCpa2027!');
              }}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100"
            >
              Remplir Étudiant Démo
            </button>
            <button
              type="button"
              onClick={() => {
                setEmail('formateur.demo@cpa-aliane.edu');
                setPassword('DemoCpa2027!');
              }}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100"
            >
              Remplir Formateur Démo
            </button>
          </div>
        </div>

        <p className="text-center text-xs text-slate-600">
          Pas encore inscrit(e) ?{' '}
          <a
            href="/inscription"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/inscription');
            }}
            className="font-semibold text-blue-700 hover:underline"
          >
            Créer mon dossier étudiant
          </a>
        </p>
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
  const [city, setCity] = useState('Port-au-Prince');
  const [country, setCountry] = useState('Haïti');
  const [educationLevel, setEducationLevel] = useState('Baccalauréat / Secondaire');
  const [courseId, setCourseId] = useState(initialCourseId || publishedCourses[0]?.id || '');
  const [paymentPlan, setPaymentPlan] = useState<'full' | 'installments'>('full');
  const [discountCode, setDiscountCode] = useState('');
  const [declarePaymentNow, setDeclarePaymentNow] = useState(false);
  const [paymentMethodCode, setPaymentMethodCode] = useState<PaymentMethodCode>(
    enabledPaymentMethods[0]?.code ?? 'moncash'
  );
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [transactionRef, setTransactionRef] = useState('');
  const [supportingDocName, setSupportingDocName] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  const selectedCourse = publishedCourses.find((c) => c.id === courseId);
  const activeDiscount = discountCode
    ? db.discounts.find((d) => d.code.toUpperCase() === discountCode.trim().toUpperCase() && d.isActive)
    : undefined;

  const summary = useMemo(() => {
    if (!selectedCourse) return null;
    return computeFinancialSummary({
      course: selectedCourse,
      discount: activeDiscount,
      paidAmount: 0,
    });
  }, [selectedCourse, activeDiscount]);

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
    if (!courseId) {
      setError('Veuillez choisir une formation.');
      return;
    }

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
    });

    if (!res.ok) {
      setError(res.error ?? 'Erreur lors de l’enregistrement.');
      return;
    }
    setCreatedCode(res.studentCode ?? null);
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
          <p className="text-xs text-slate-500">
            L’accès complet aux modules payants sera activé dès validation administrative du paiement.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/etudiant')}
            className="w-full rounded-lg bg-blue-700 py-3 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Accéder à mon espace étudiant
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
          Créez votre dossier personnel, générez votre matricule unique et sélectionnez votre formation.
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
            <h2 className="font-display text-base font-bold text-slate-900">Choix de formation &amp; Paiement</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="reg-course" className="block text-xs font-medium text-slate-700 mb-1">Formation souhaitée *</label>
                <select
                  id="reg-course"
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {publishedCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.modality})
                    </option>
                  ))}
                </select>
              </div>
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
                  onChange={(e) => setSupportingDocName(e.target.files?.[0]?.name ?? '')}
                  className="w-full text-xs text-slate-600"
                />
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
              className="w-full rounded-lg bg-blue-700 py-3 text-sm font-semibold text-white hover:bg-blue-800 transition-colors"
            >
              Valider mon inscription et générer mon matricule
            </button>
          </div>
        </div>

        {/* Récapitulatif financier dynamique */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-6 space-y-4 sticky top-24">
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
        </aside>
      </form>
    </div>
  );
};
