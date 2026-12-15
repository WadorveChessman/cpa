import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import { formatMoney, getEffectiveCoursePrice } from '../lib/domainRules';
import { HERO_IMAGE_URL } from '../lib/cpaConstants';
import { resolveAppAssetUrl } from '../lib/pwa';
import { SafeCourseImage } from '../components/DesignSystem';

interface PublicHomeProps {
  onNavigate: (path: string) => void;
}

export const PublicHome: React.FC<PublicHomeProps> = ({ onNavigate }) => {
  const { db, isInitialLoading, subscribeNewsletter } = useCpa();
  const [courseTab, setCourseTab] = useState<'popular' | 'recent' | 'recommended'>('popular');
  const [openFaqId, setOpenFaqId] = useState<string | null>(db.faqs[0]?.id ?? null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterFeedback, setNewsletterFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);

  const publishedCourses = useMemo(
    () => db.courses.filter((c) => c.status === 'published'),
    [db.courses]
  );

  // Statistiques publiques calculées dynamiquement depuis les données réelles de la plateforme
  const realStats = useMemo(() => {
    const validCertificates = db.certificates.filter((c) => c.status === 'valid').length;
    const activeInstructors = db.instructors.filter((i) => i.isActive).length;
    const totalStudents = db.students.filter((s) => s.status !== 'Archivé').length;
    return {
      publishedCourses: publishedCourses.length,
      activeInstructors,
      totalStudents,
      validCertificates,
    };
  }, [publishedCourses.length, db.instructors, db.students, db.certificates]);

  const displayedCourses = useMemo(() => {
    const enrollCount = (courseId: string) =>
      db.enrollments.filter((e) => e.courseId === courseId).length;
    const list = [...publishedCourses];
    if (courseTab === 'popular') {
      list.sort((a, b) => enrollCount(b.id) - enrollCount(a.id) || (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0));
    } else if (courseTab === 'recent') {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else {
      return list.filter((c) => c.isRecommended).slice(0, 6);
    }
    return list.slice(0, 6);
  }, [publishedCourses, courseTab, db.enrollments]);

  const approvedTestimonials = useMemo(
    () => db.testimonials.filter((t) => t.status === 'approved'),
    [db.testimonials]
  );

  const publishedNews = useMemo(
    () => db.news.filter((n) => n.isPublished),
    [db.news]
  );

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewsletterSubmitting(true);
    const res = await subscribeNewsletter(newsletterEmail);
    setNewsletterSubmitting(false);
    setNewsletterFeedback({ ok: res.ok, text: res.message });
    if (res.ok) setNewsletterEmail('');
  };

  return (
    <div>
      {/* A. HERO SECTION */}
      <section className="bg-white border-b border-slate-200">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-semibold tracking-wider uppercase text-blue-700">
                {db.siteSettings.institutionName} · {db.siteSettings.slogan}
              </p>
              <h1
                className="font-display font-extrabold tracking-tight text-slate-900 leading-[1.12]"
                style={{ fontSize: 'clamp(2.1rem, 3.6vw, 3.4rem)', textWrap: 'balance' }}
              >
                {db.siteSettings.heroTitle}
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                {db.siteSettings.heroSubtitle}
              </p>
              <p className="text-sm text-slate-500">
                {db.siteSettings.heroBannerText}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('/formations')}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
                >
                  Découvrir nos formations
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/inscription')}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Commencer mon inscription
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={resolveAppAssetUrl(HERO_IMAGE_URL)}
                  alt="Apprenants et formateur au Centre Professionnel Aliane"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-6 text-white">
                  <p className="text-xs font-medium text-blue-200">
                    Formation pratique en atelier et environnement LMS en ligne
                  </p>
                  <p className="font-display text-base font-semibold mt-1">
                    Suivi pédagogique personnalisé, examens certifiants et vérification par QR code
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Bandeau d'indicateurs réels en pleine largeur sous le Hero */}
          <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-2 md:grid-cols-4 gap-6">
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {realStats.publishedCourses}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">Formations publiées au catalogue</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {realStats.activeInstructors}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">Formateurs qualifiés actifs</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {realStats.totalStudents}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">Dossiers étudiants enregistrés</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {realStats.validCertificates}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">Certificats valides délivrés</p>
            </div>
          </div>
        </div>
      </section>

      {/* B. FORMATIONS POPULAIRES / RÉCENTES / RECOMMANDÉES */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Catalogue des formations
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Tarifs, places et programmes actualisés directement depuis la gestion du centre.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
            {[
              { id: 'popular', label: 'Populaires' },
              { id: 'recent', label: 'Récemment ajoutées' },
              { id: 'recommended', label: 'Recommandées' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCourseTab(tab.id as typeof courseTab)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  courseTab === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isInitialLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-busy="true">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] w-full bg-slate-200" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-28 rounded bg-slate-200" />
                  <div className="h-5 w-3/4 rounded bg-slate-200" />
                  <div className="h-4 w-full rounded bg-slate-100" />
                  <div className="h-9 w-full rounded bg-slate-100 pt-2" />
                </div>
              </div>
            ))}
          </div>
        ) : publishedCourses.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Aucune formation publiée pour le moment
            </h3>
            <p className="text-sm text-slate-600 max-w-xl mx-auto">
              Les formations publiées par la direction du Centre Professionnel Aliane apparaîtront automatiquement ici.
            </p>
          </div>
        ) : displayedCourses.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Aucune formation ne correspond à ce filtre pour le moment.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedCourses.map((course) => {
              const category = db.categories.find((c) => c.id === course.categoryId);
              const moduleCount = db.modules.filter((m) => m.courseId === course.id).length;
              const pricing = getEffectiveCoursePrice(course);

              return (
                <article
                  key={course.id}
                  className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden hover:border-slate-300 transition-colors"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <SafeCourseImage
                      src={course.coverImageUrl}
                      alt={course.title}
                      title={course.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-medium text-blue-700">{category?.name ?? 'Formation'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{course.durationLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{course.level}</span>
                        <span aria-hidden="true">·</span>
                        <span>{course.modality}</span>
                      </div>

                      <h3 className="font-display text-lg font-bold text-slate-900 leading-snug">
                        {course.title}
                      </h3>

                      <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                        {course.shortDescription}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                            {formatMoney(pricing.basePrice, course.currency)}
                          </span>
                          {pricing.isPromoActive && (
                            <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                              {formatMoney(course.priceNormal, course.currency)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {moduleCount} {moduleCount > 1 ? 'modules' : 'module'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/formations/${course.slug}`)}
                        className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                      >
                        Découvrir la formation
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => onNavigate('/formations')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Voir tout le catalogue ({publishedCourses.length} formations)
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* C. POURQUOI CHOISIR LE CPA ? */}
      <section className="bg-white border-y border-slate-200 py-14">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Pourquoi choisir le Centre Professionnel Aliane ?
            </h2>
            <p className="text-sm text-slate-600 mt-2">
              Une pédagogie structurée autour de la maîtrise technique réelle et de l’insertion professionnelle.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: Compass,
                title: '01. Formations pratiques',
                desc: 'Ateliers équipés, études de cas concrets et exercices appliqués à la réalité du terrain.',
              },
              {
                icon: Users,
                title: '02. Formateurs qualifiés',
                desc: 'Ingénieurs, chefs d’atelier et praticiens expérimentés assurant un encadrement direct.',
              },
              {
                icon: BookOpen,
                title: '03. Accompagnement pédagogique',
                desc: 'Suivi module par module dans notre environnement LMS, notes personnelles et retours d’examens.',
              },
              {
                icon: ShieldCheck,
                title: '04. Certifications vérifiables',
                desc: 'Chaque diplôme délivré comporte un identifiant unique et un QR code contrôlable en ligne.',
              },
              {
                icon: Award,
                title: '05. Compétences professionnelles',
                desc: 'Programmes actualisés alignés sur les normes techniques et numériques actuelles.',
              },
              {
                icon: Briefcase,
                title: '06. Opportunités de carrière',
                desc: 'Préparation à l’emploi salarié, au travail indépendant et à la création d’entreprise.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 space-y-2.5"
                >
                  <Icon className="w-5 h-5 text-blue-700" aria-hidden="true" />
                  <h3 className="font-display text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* D. CATÉGORIES DE FORMATION */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Domaines et filières de formation
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Explorez nos catégories administrables et filtrez instantanément le catalogue.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {db.categories
            .filter((c) => c.isActive)
            .sort((a, b) => a.displayOrder - b.displayOrder)
            .map((cat) => {
              const count = publishedCourses.filter((crs) => crs.categoryId === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate(`/formations?cat=${encodeURIComponent(cat.slug)}`)}
                  className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-600 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-900">{cat.name}</h3>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">{count}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">{cat.description}</p>
                </button>
              );
            })}
        </div>
      </section>

      {/* E. TÉMOIGNAGES VALIDÉS & ACTUALITÉS */}
      <section className="bg-white border-y border-slate-200 py-14">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7 space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Retours d’apprenants validés
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Témoignages vérifiés avant publication par la direction pédagogique.
              </p>
            </div>
            {approvedTestimonials.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun témoignage validé publié pour le moment.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {approvedTestimonials.map((t) => (
                  <blockquote
                    key={t.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-3"
                  >
                    <p className="text-sm text-slate-800 leading-relaxed">« {t.quote} »</p>
                    <footer className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                      <strong className="text-slate-900">{t.authorName}</strong>
                      <span aria-hidden="true">·</span>
                      <span>{t.authorRole}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.outcomeSummary}</span>
                    </footer>
                  </blockquote>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900">Actualités du centre</h2>
              <p className="text-sm text-slate-600 mt-1">Informations officielles et rentrées académiques.</p>
            </div>
            <div className="space-y-4">
              {publishedNews.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-2"
                >
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-blue-700">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{item.publishedAt}</span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600">{item.excerpt}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* F. FAQ, PARTENAIRES & NEWSLETTER */}
      <section className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-2xl font-bold text-slate-900">Questions fréquentes</h2>
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {db.faqs
              .filter((f) => f.isPublished)
              .sort((a, b) => a.displayOrder - b.displayOrder)
              .map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div key={faq.id} className="p-4">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                      className="w-full flex items-center justify-between gap-4 text-left font-display text-sm font-semibold text-slate-900"
                    >
                      <span>{faq.question}</span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 shrink-0 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 text-slate-500" />
                      )}
                    </button>
                    {isOpen && <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{faq.answer}</p>}
                  </div>
                );
              })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-900">Partenaires &amp; Réseau</h2>
            <ul className="divide-y divide-slate-100">
              {db.partners
                .filter((p) => p.isActive)
                .map((p) => (
                  <li key={p.id} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-900">{p.name}</span>
                    <span className="text-xs text-slate-500">{p.sector}</span>
                  </li>
                ))}
            </ul>
          </div>

          {db.siteSettings.newsletterEnabled && (
            <div className="rounded-xl border border-slate-200 bg-slate-900 text-white p-6 space-y-4">
              <h2 className="font-display text-xl font-bold">Lettre d’information CPA</h2>
              <p className="text-sm text-slate-300">
                Recevez les dates des prochaines cohortes, bourses d’études et nouvelles formations.
              </p>
              <form onSubmit={handleNewsletterSubmit} className="flex flex-col sm:flex-row gap-2">
                <label htmlFor="newsletter-email" className="sr-only">
                  Adresse e-mail
                </label>
                <input
                  id="newsletter-email"
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="votre.email@exemple.com"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-2 focus:outline-blue-500"
                />
                <button
                  type="submit"
                  disabled={newsletterSubmitting}
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {newsletterSubmitting ? 'Envoi...' : 'S’abonner'}
                </button>
              </form>
              {newsletterFeedback && (
                <p
                  className={`text-xs flex items-center gap-1.5 ${
                    newsletterFeedback.ok ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {newsletterFeedback.text}
                </p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
