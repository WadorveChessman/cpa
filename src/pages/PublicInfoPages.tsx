import React, { useState } from 'react';
import { Award, CheckCircle2, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import { CpaOfficialCoordinates } from '../components/DesignSystem';
import { PrintableCertificateModal } from '../components/PrintableDocuments';

export const HowItWorksPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => (
  <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-12 space-y-10">
    <div className="space-y-3">
      <h1 className="font-display text-3xl font-bold text-slate-900">Comment fonctionne la formation au CPA ?</h1>
      <p className="text-base text-slate-600">
        Un parcours clair de l’inscription en ligne jusqu’à l’obtention de votre certificat vérifiable.
      </p>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {[
        {
          step: '01. Choix de la formation et inscription',
          text: 'Consultez le catalogue, comparez les programmes et remplissez votre dossier d’inscription pour recevoir immédiatement votre matricule unique CPA.',
        },
        {
          step: '02. Validation administrative et paiement',
          text: 'Réglez les frais (en totalité ou par tranches) via MonCash, NatCash, virement ou au secrétariat. L’équipe administrative valide votre reçu et ouvre votre accès.',
        },
        {
          step: '03. Apprentissage en ligne et en atelier',
          text: 'Accédez à vos modules, vidéos, documents PDF, exercices pratiques et examens chronométrés depuis votre Espace Étudiant.',
        },
        {
          step: '04. Évaluation et certification QR',
          text: 'Une fois les modules terminés, les examens réussis et le solde réglé, votre certificat officiel muni d’un QR code est délivré.',
        },
      ].map((item) => (
        <div key={item.step} className="rounded-xl border border-slate-200 bg-white p-6 space-y-2">
          <h2 className="font-display text-lg font-bold text-slate-900">{item.step}</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{item.text}</p>
        </div>
      ))}
    </div>

    <div className="flex flex-wrap gap-3">
      <button
        type="button"
        onClick={() => onNavigate('/formations')}
        className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
      >
        Parcourir les formations
      </button>
      <button
        type="button"
        onClick={() => onNavigate('/inscription')}
        className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800"
      >
        Démarrer mon inscription
      </button>
    </div>
  </div>
);

export const InstructorsPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const { db } = useCpa();
  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900">Nos formateurs</h1>
        <p className="text-sm text-slate-600 mt-1">
          Des praticiens et ingénieurs dédiés à la réussite technique de chaque apprenant.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {db.instructors
          .filter((i) => i.isActive)
          .map((inst) => {
            const assigned = db.courses.filter((c) => c.instructorId === inst.id && c.status === 'published');
            return (
              <div key={inst.id} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">{inst.fullName}</h2>
                  <p className="text-xs font-medium text-blue-700 mt-0.5">{inst.title}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {inst.yearsExperience} ans d’expérience · {inst.specialties.join(' · ')}
                  </p>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{inst.bio}</p>
                {assigned.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-700">Formations animées :</p>
                    {assigned.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onNavigate(`/formations/${c.slug}`)}
                        className="block text-left text-xs text-blue-700 hover:underline"
                      >
                        • {c.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
};

export const CertificationsPublicPage: React.FC = () => {
  const { db } = useCpa();
  const initialCode =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('code') ?? ''
      : '';
  const [queryCode, setQueryCode] = useState(initialCode);
  const [searchedCode, setSearchedCode] = useState(initialCode);
  const [previewCertId, setPreviewCertId] = useState<string | null>(null);

  const matchedCert = searchedCode
    ? db.certificates.find(
        (c) =>
          c.certificateNumber.toUpperCase() === searchedCode.trim().toUpperCase() ||
          c.verificationHash.toUpperCase() === searchedCode.trim().toUpperCase()
      )
    : undefined;

  const previewCert = previewCertId ? db.certificates.find((c) => c.id === previewCertId) : undefined;

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-slate-900">
          Certifications &amp; Vérification officielle
        </h1>
        <p className="text-sm text-slate-600">
          Vérifiez l’authenticité d’un certificat délivré par le Centre Professionnel Aliane grâce à son numéro unique ou son code QR.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSearchedCode(queryCode);
        }}
        className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row gap-3"
      >
        <div className="flex-1 relative">
          <label htmlFor="cert-verify-input" className="sr-only">
            Numéro de certificat ou code de vérification
          </label>
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="cert-verify-input"
            type="text"
            value={queryCode}
            onChange={(e) => setQueryCode(e.target.value)}
            placeholder="Ex : CPA-CERT-2027-000001"
            className="w-full rounded-lg border border-slate-300 pl-10 pr-4 py-2.5 text-sm font-mono focus:outline-2 focus:outline-blue-600"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
        >
          Vérifier le certificat
        </button>
      </form>

      {searchedCode && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          {matchedCert ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                  <ShieldCheck className="w-5 h-5" />
                  <span>
                    {matchedCert.status === 'valid'
                      ? 'Certificat authentique et valide'
                      : 'Certificat révoqué par l’administration'}
                  </span>
                </div>
                <span className="font-mono text-xs text-slate-500">{matchedCert.certificateNumber}</span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Titulaire</dt>
                  <dd className="font-semibold text-slate-900">{matchedCert.studentFullName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Formation</dt>
                  <dd className="font-semibold text-slate-900">{matchedCert.courseTitle}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Durée &amp; Résultat</dt>
                  <dd className="font-mono text-slate-800">
                    {matchedCert.durationLabel} · {matchedCert.finalScore}%
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Délivré le</dt>
                  <dd className="font-mono text-slate-800">{matchedCert.issuedAt}</dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => setPreviewCertId(matchedCert.id)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Award className="w-4 h-4" />
                Afficher l’attestation &amp; le QR code
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 text-rose-700 text-sm">
              <XCircle className="w-5 h-5 shrink-0" />
              <span>
                Aucun certificat enregistré ne correspond au code « {searchedCode} ».
              </span>
            </div>
          )}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-xs text-slate-600 space-y-1">
        <p className="font-semibold text-slate-800">Règles de délivrance CPA</p>
        <p>
          Les certificats ne sont émis que lorsque les conditions pédagogiques (100 % des modules complétés et examens réussis) et administratives (dossier validé et solde réglé) sont satisfaites ou validées manuellement par la direction.
        </p>
      </div>

      {previewCert && (
        <PrintableCertificateModal
          certificate={previewCert}
          settings={db.siteSettings}
          onClose={() => setPreviewCertId(null)}
        />
      )}
    </div>
  );
};

export const AboutPage: React.FC = () => {
  const { db } = useCpa();
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="space-y-3">
        <h1 className="font-display text-3xl font-bold text-slate-900">
          À propos du {db.siteSettings.institutionName}
        </h1>
        <p className="text-sm font-medium text-blue-700">{db.siteSettings.slogan}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-8 space-y-4 text-sm text-slate-700 leading-relaxed">
        <p>{db.siteSettings.aboutText}</p>
        <p>
          L’établissement associe des parcours techniques manuels (électricité, plomberie, carrelage, construction, mécanique automobile) à des filières tertiaires et numériques (informatique, bureautique, gestion, développement logiciel).
        </p>
        <div className="pt-4 border-t border-slate-100 space-y-2">
          <h2 className="font-display text-base font-bold text-slate-900">
            Coordonnées officielles de l’établissement
          </h2>
          <CpaOfficialCoordinates settings={db.siteSettings} />
        </div>
        <p className="pt-2 text-xs text-slate-500">
          Architecture numérique CPA Platform 10.0 réalisée par ING. WORVENSKY-WADSON PIERRE.
        </p>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { db, submitContactMessage } = useCpa();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSent(false);
    setSubmitting(true);
    const res = await submitContactMessage({ senderName: name, senderEmail: email, subject, message });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Impossible d’envoyer votre message pour le moment.');
      return;
    }
    setSent(true);
    setName('');
    setEmail('');
    setSubject('');
    setMessage('');
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
      <div className="md:col-span-5 space-y-4">
        <h1 className="font-display text-3xl font-bold text-slate-900">Contactez le CPA</h1>
        <p className="text-sm text-slate-600">
          Une question sur une formation, les horaires ou les modalités de paiement ? Écrivez-nous directement.
        </p>
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <p className="font-display text-sm font-bold text-slate-900">
            {db.siteSettings.institutionName} ({db.siteSettings.shortName})
          </p>
          <CpaOfficialCoordinates settings={db.siteSettings} />
        </div>
      </div>

      <div className="md:col-span-7">
        <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Envoyer un message</h2>
          {error && (
            <div role="alert" className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
          {sent && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Message enregistré et transmis à l’équipe administrative.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="c-name" className="block text-xs font-medium text-slate-700 mb-1">Nom complet</label>
              <input
                id="c-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="c-email" className="block text-xs font-medium text-slate-700 mb-1">Adresse e-mail</label>
              <input
                id="c-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="c-subj" className="block text-xs font-medium text-slate-700 mb-1">Objet</label>
            <input
              id="c-subj"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="c-msg" className="block text-xs font-medium text-slate-700 mb-1">Message</label>
            <textarea
              id="c-msg"
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {submitting ? 'Envoi en cours...' : 'Envoyer le message'}
          </button>
        </form>
      </div>
    </div>
  );
};

export const LegalPage: React.FC = () => {
  const { db } = useCpa();
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-12 space-y-6">
      <h1 className="font-display text-3xl font-bold text-slate-900">
        Mentions légales &amp; Politique de confidentialité
      </h1>
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-sm text-slate-700 leading-relaxed">
        <section>
          <h2 className="font-display text-base font-bold text-slate-900">Mentions légales</h2>
          <p className="mt-1">{db.siteSettings.legalMentions}</p>
        </section>
        <section className="pt-4 border-t border-slate-100">
          <h2 className="font-display text-base font-bold text-slate-900">Confidentialité &amp; Sécurité</h2>
          <p className="mt-1">{db.siteSettings.privacyPolicy}</p>
        </section>
        <section className="pt-4 border-t border-slate-100">
          <h2 className="font-display text-base font-bold text-slate-900">Conditions d’inscription</h2>
          <p className="mt-1">{db.siteSettings.termsOfService}</p>
        </section>
      </div>
    </div>
  );
};
