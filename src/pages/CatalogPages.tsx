import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  GitCompare,
  Heart,
  Search,
  X,
} from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import {
  COURSE_STATUS_LABELS,
  MODALITY_LABELS,
  canEnrollInCourse,
  formatMoney,
  getEffectiveCoursePrice,
  getEnabledCourseModalities,
  getSelectableSessionsForCourse,
} from '../lib/domainRules';
import type { Course, CourseModalityCode } from '../types/cpa';
import { SafeCourseImage } from '../components/DesignSystem';

export const CatalogPage: React.FC<{
  initialCategorySlug?: string;
  onNavigate: (path: string) => void;
}> = ({ initialCategorySlug = '', onNavigate }) => {
  const { db, isInitialLoading, currentStudent, toggleFavoriteCourse } = useCpa();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(initialCategorySlug);
  const [selectedLevel, setSelectedLevel] = useState('all');
  const [selectedModality, setSelectedModality] = useState('all');
  const [maxDuration, setMaxDuration] = useState<'all' | 'short' | 'medium' | 'long'>('all');
  const [maxPrice, setMaxPrice] = useState<number>(50000);
  const [sortBy, setSortBy] = useState<'popular' | 'alpha' | 'price_asc' | 'price_desc'>('popular');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  const publishedCourses = useMemo(
    () => db.courses.filter((c) => c.status === 'published'),
    [db.courses]
  );

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const catObj = db.categories.find((c) => c.slug === selectedCategory);
    const enrollCount = (id: string) => db.enrollments.filter((e) => e.courseId === id).length;

    const list = publishedCourses.filter((c) => {
      if (q) {
        const hay = `${c.title} ${c.shortDescription} ${c.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (catObj && c.categoryId !== catObj.id) return false;
      if (selectedLevel !== 'all' && c.level !== selectedLevel) return false;
      if (selectedModality !== 'all' && c.modality !== selectedModality) return false;
      if (maxDuration === 'short' && c.durationHours > 60) return false;
      if (maxDuration === 'medium' && (c.durationHours <= 60 || c.durationHours > 110)) return false;
      if (maxDuration === 'long' && c.durationHours <= 110) return false;
      const effective = getEffectiveCoursePrice(c).basePrice;
      if (effective > maxPrice) return false;
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'alpha') return a.title.localeCompare(b.title, 'fr');
      if (sortBy === 'price_asc') {
        return getEffectiveCoursePrice(a).basePrice - getEffectiveCoursePrice(b).basePrice;
      }
      if (sortBy === 'price_desc') {
        return getEffectiveCoursePrice(b).basePrice - getEffectiveCoursePrice(a).basePrice;
      }
      return enrollCount(b.id) - enrollCount(a.id) || (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
    });
    return list;
  }, [
    publishedCourses,
    db.categories,
    db.enrollments,
    searchQuery,
    selectedCategory,
    selectedLevel,
    selectedModality,
    maxDuration,
    maxPrice,
    sortBy,
  ]);

  const toggleCompare = (courseId: string) => {
    setCompareIds((prev) =>
      prev.includes(courseId)
        ? prev.filter((id) => id !== courseId)
        : prev.length < 3
          ? [...prev, courseId]
          : prev
    );
  };

  const comparedCourses: Course[] = compareIds
    .map((id) => publishedCourses.find((c) => c.id === id))
    .filter((c): c is Course => Boolean(c));

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900">
            Catalogue intelligent des formations
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Recherche instantanée, filtrage multicritère et comparaison détaillée des programmes CPA.
          </p>
        </div>

        {compareIds.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCompareModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap self-start"
          >
            <GitCompare className="w-4 h-4" />
            Comparer ({compareIds.length}/3)
          </button>
        )}
      </div>

      {/* Barre de recherche et filtres */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4 relative">
            <label htmlFor="catalog-search" className="block text-xs font-medium text-slate-600 mb-1">
              Recherche instantanée
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="catalog-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Titre, mot-clé, code formation..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-2 focus:outline-blue-600"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-cat" className="block text-xs font-medium text-slate-600 mb-1">
              Catégorie
            </label>
            <select
              id="filter-cat"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Toutes</option>
              {db.categories.filter((c) => c.isActive).map((cat) => (
                <option key={cat.id} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-level" className="block text-xs font-medium text-slate-600 mb-1">
              Niveau
            </label>
            <select
              id="filter-level"
              value={selectedLevel}
              onChange={(e) => setSelectedLevel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="all">Tous</option>
              <option value="Débutant">Débutant</option>
              <option value="Intermédiaire">Intermédiaire</option>
              <option value="Avancé">Avancé</option>
              <option value="Tous niveaux">Tous niveaux</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-modality" className="block text-xs font-medium text-slate-600 mb-1">
              Modalité
            </label>
            <select
              id="filter-modality"
              value={selectedModality}
              onChange={(e) => setSelectedModality(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="all">Toutes</option>
              <option value="Présentiel">Présentiel</option>
              <option value="En ligne">En ligne</option>
              <option value="Hybride">Hybride</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="sort-by" className="block text-xs font-medium text-slate-600 mb-1">
              Trier par
            </label>
            <select
              id="sort-by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="popular">Popularité réelle</option>
              <option value="alpha">Ordre alphabétique</option>
              <option value="price_asc">Prix croissant</option>
              <option value="price_desc">Prix décroissant</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-slate-700">
              <span>Durée :</span>
              <select
                value={maxDuration}
                onChange={(e) => setMaxDuration(e.target.value as typeof maxDuration)}
                className="rounded border border-slate-300 px-2 py-1 bg-white"
              >
                <option value="all">Toutes durées</option>
                <option value="short">Courte (≤ 60h)</option>
                <option value="medium">Moyenne (61–110h)</option>
                <option value="long">Longue (&gt; 110h)</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-slate-700">
              <span>Budget max :</span>
              <input
                type="range"
                min={5000}
                max={50000}
                step={1000}
                value={maxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
              />
              <span className="font-mono font-semibold tabular-nums">{formatMoney(maxPrice, db.siteSettings.defaultCurrency)}</span>
            </label>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-slate-500">
              {filteredCourses.length} résultat{filteredCourses.length > 1 ? 's' : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('');
                setSelectedLevel('all');
                setSelectedModality('all');
                setMaxDuration('all');
                setMaxPrice(50000);
              }}
              className="text-blue-700 font-medium hover:underline"
            >
              Réinitialiser les filtres
            </button>
          </div>
        </div>
      </div>

      {/* Grille des formations */}
      {isInitialLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-busy="true">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-white overflow-hidden animate-pulse">
              <div className="aspect-[4/3] w-full bg-slate-200" />
              <div className="p-5 space-y-3">
                <div className="h-3 w-24 rounded bg-slate-200" />
                <div className="h-5 w-3/4 rounded bg-slate-200" />
                <div className="h-4 w-full rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : publishedCourses.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-slate-900">
            Aucune formation publiée pour le moment
          </p>
          <p className="text-sm text-slate-600">
            Le catalogue officiel du Centre Professionnel Aliane est synchronisé en temps réel avec l’administration.
          </p>
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-slate-900">
            Aucune formation ne correspond à vos critères actuels
          </p>
          <p className="text-sm text-slate-600">
            Ajustez vos filtres ou réinitialisez la recherche pour consulter tout le catalogue.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCourses.map((course) => {
            const category = db.categories.find((c) => c.id === course.categoryId);
            const moduleCount = db.modules.filter((m) => m.courseId === course.id).length;
            const pricing = getEffectiveCoursePrice(course);
            const isFav = currentStudent?.favorites.includes(course.id) ?? false;
            const isCompared = compareIds.includes(course.id);

            return (
              <article
                key={course.id}
                className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden"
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
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-medium text-blue-700">{category?.name}</span>
                      <span className="font-mono">{course.code}</span>
                    </div>
                    <h2 className="font-display text-lg font-bold text-slate-900">{course.title}</h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span>{course.durationLabel} ({course.durationHours}h)</span>
                      <span aria-hidden="true">·</span>
                      <span>{course.level}</span>
                      <span aria-hidden="true">·</span>
                      <span>{course.modality}</span>
                      <span aria-hidden="true">·</span>
                      <span>{moduleCount} {moduleCount > 1 ? 'modules' : 'module'}</span>
                    </div>
                    <p className="text-sm text-slate-600 line-clamp-2">{course.shortDescription}</p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 space-y-3">
                    <div className="flex items-baseline justify-between">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                          {formatMoney(pricing.basePrice, course.currency)}
                        </span>
                        {pricing.isPromoActive && (
                          <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                            {formatMoney(course.priceNormal, course.currency)}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500">
                        + {formatMoney(course.registrationFee, course.currency)} inscr.
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleCompare(course.id)}
                          aria-pressed={isCompared}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            isCompared
                              ? 'border-blue-700 bg-blue-50 text-blue-800'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {isCompared ? 'Sélectionné' : 'Comparer'}
                        </button>
                        {currentStudent && (
                          <button
                            type="button"
                            onClick={async () => {
                              await toggleFavoriteCourse(course.id);
                            }}
                            aria-label={isFav ? `Retirer ${course.title} des favoris` : `Ajouter ${course.title} aux favoris`}
                            className={`rounded-lg border p-1.5 ${
                              isFav ? 'border-rose-300 bg-rose-50 text-rose-600' : 'border-slate-200 text-slate-500'
                            }`}
                          >
                            <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/formations/${course.slug}`)}
                        className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                      >
                        Découvrir la formation
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Comparateur */}
      {showCompareModal && comparedCourses.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-5xl rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Comparaison des formations ({comparedCourses.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowCompareModal(false)}
                aria-label="Fermer la comparaison"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="py-3 pr-4 text-xs font-semibold text-slate-500 w-44">Critère</th>
                    {comparedCourses.map((c) => (
                      <th key={c.id} className="py-3 px-4 font-display font-bold text-slate-900">
                        {c.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-3 pr-4 text-slate-500">Tarif effectif</td>
                    {comparedCourses.map((c) => (
                      <td key={c.id} className="py-3 px-4 font-mono font-semibold tabular-nums">
                        {formatMoney(getEffectiveCoursePrice(c).basePrice, c.currency)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 text-slate-500">Frais d’inscription</td>
                    {comparedCourses.map((c) => (
                      <td key={c.id} className="py-3 px-4 font-mono tabular-nums">
                        {formatMoney(c.registrationFee, c.currency)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 text-slate-500">Durée</td>
                    {comparedCourses.map((c) => (
                      <td key={c.id} className="py-3 px-4">
                        {c.durationLabel} ({c.durationHours}h)
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 text-slate-500">Niveau</td>
                    {comparedCourses.map((c) => (
                      <td key={c.id} className="py-3 px-4">{c.level}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 text-slate-500">Modalité</td>
                    {comparedCourses.map((c) => (
                      <td key={c.id} className="py-3 px-4">{c.modality}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 text-slate-500">Certificat</td>
                    {comparedCourses.map((c) => (
                      <td key={c.id} className="py-3 px-4">
                        {c.certificateAvailable ? 'Oui (Vérifiable QR)' : 'Non'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 text-slate-500">Action</td>
                    {comparedCourses.map((c) => (
                      <td key={c.id} className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            setShowCompareModal(false);
                            onNavigate(`/formations/${c.slug}`);
                          }}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          Voir le détail
                        </button>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const CourseDetailPage: React.FC<{
  slug: string;
  onNavigate: (path: string) => void;
}> = ({ slug, onNavigate }) => {
  const { db, currentStudent, enrollExistingStudent, toggleFavoriteCourse, toggleWishlistCourse } = useCpa();
  const [enrollMessage, setEnrollMessage] = useState<string | null>(null);

  const course = db.courses.find((c) => c.slug === slug);
  const enabledModalities = useMemo(
    () => getEnabledCourseModalities(course, db.courseModalities),
    [course, db.courseModalities]
  );
  const [selectedModality, setSelectedModality] = useState<CourseModalityCode | ''>('');
  const activeModalityCode =
    (selectedModality && enabledModalities.some((m) => m.modalityCode === selectedModality)
      ? selectedModality
      : enabledModalities[0]?.modalityCode) || undefined;

  const selectableSessions = useMemo(
    () =>
      course
        ? getSelectableSessionsForCourse({
            courseId: course.id,
            sessions: db.courseSessions,
            enrollments: db.enrollments,
            chosenModality: activeModalityCode,
          })
        : [],
    [course, db.courseSessions, db.enrollments, activeModalityCode]
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const activeSession =
    selectableSessions.find((s) => s.id === selectedSessionId && !s.isFull) ||
    selectableSessions.find((s) => !s.isFull);

  if (!course) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">Formation introuvable</h1>
        <button
          type="button"
          onClick={() => onNavigate('/formations')}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Retour au catalogue
        </button>
      </div>
    );
  }

  const category = db.categories.find((c) => c.id === course.categoryId);
  const instructor = db.instructors.find((i) => i.id === course.instructorId);
  const modules = db.modules
    .filter((m) => m.courseId === course.id && m.isPublished)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const lessons = db.lessons.filter((l) => l.courseId === course.id && l.isPublished);
  const exams = db.exams.filter((e) => e.courseId === course.id && e.isPublished);
  const enrolledCount = db.enrollments.filter((e) => e.courseId === course.id).length;
  const remainingSeats = Math.max(0, course.maxSeats - enrolledCount);
  const pricing = getEffectiveCoursePrice(course);
  const activeModalityConfig = enabledModalities.find((m) => m.modalityCode === activeModalityCode);
  const displayedBasePrice =
    typeof activeModalityConfig?.customPrice === 'number'
      ? activeModalityConfig.customPrice
      : pricing.basePrice;
  const similarCourses = db.courses
    .filter((c) => c.status === 'published' && c.id !== course.id && c.categoryId === course.categoryId)
    .slice(0, 3);

  const existingEnrollment = currentStudent
    ? db.enrollments.find((e) => e.studentId === currentStudent.id && e.courseId === course.id)
    : undefined;

  const isFav = currentStudent?.favorites.includes(course.id) ?? false;
  const isWish = currentStudent?.wishlist.includes(course.id) ?? false;
  const enrollCheck = canEnrollInCourse(course);

  const handleDirectEnroll = async () => {
    if (existingEnrollment) {
      onNavigate(existingEnrollment.accessGranted ? `/lms/${course.slug}` : '/etudiant');
      return;
    }
    if (!enrollCheck.allowed) {
      setEnrollMessage(enrollCheck.reason ?? 'Inscriptions fermées pour cette formation.');
      return;
    }
    if (enabledModalities.length === 0) {
      setEnrollMessage('Aucune modalité active n’est ouverte pour cette formation.');
      return;
    }
    if (!currentStudent) {
      const qs = new URLSearchParams({ course: course.id });
      if (activeModalityCode) qs.set('modality', activeModalityCode);
      if (activeSession?.id) qs.set('session', activeSession.id);
      onNavigate(`/inscription?${qs.toString()}`);
      return;
    }
    const res = await enrollExistingStudent({
      courseId: course.id,
      paymentPlan: 'full',
      chosenModality: activeModalityCode,
      sessionId: activeSession?.id,
    });
    if (res.ok) {
      setEnrollMessage('Inscription ajoutée à votre espace étudiant. Finalisez le paiement depuis votre tableau de bord.');
    } else {
      setEnrollMessage(res.error ?? 'Erreur lors de l’inscription.');
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <button
        type="button"
        onClick={() => onNavigate('/formations')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour au catalogue
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Colonne principale */}
        <div className="lg:col-span-8 space-y-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span className="font-semibold text-blue-700">{category?.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{course.code}</span>
              <span aria-hidden="true">·</span>
              <span>{course.level}</span>
              <span aria-hidden="true">·</span>
              <span>{course.modality}</span>
              <span aria-hidden="true">·</span>
              <span>Statut : {COURSE_STATUS_LABELS[course.status] ?? course.status}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 leading-tight">
              {course.title}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">{course.fullDescription}</p>
          </div>

          <div className="aspect-[16/9] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
            <SafeCourseImage
              src={course.coverImageUrl}
              alt={course.title}
              title={course.title}
              className="w-full h-full object-cover"
            />
          </div>

          {/* Objectifs & Compétences */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="font-display text-lg font-bold text-slate-900">Objectifs pédagogiques</h2>
              <ul className="space-y-2 text-sm text-slate-700">
                {course.objectives.map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="font-display text-lg font-bold text-slate-900">Compétences acquises</h2>
              <ul className="space-y-2 text-sm text-slate-700">
                {course.skillsAcquired.map((sk, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{sk}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Public cible & Conditions d'admission */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Public cible</h2>
              <p className="text-sm text-slate-600 mt-2">{course.targetAudience}</p>
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Conditions d’admission</h2>
              <ul className="mt-2 space-y-1 text-sm text-slate-600">
                {course.admissionRequirements.map((req, i) => (
                  <li key={i}>• {req}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Programme détaillé : Modules, Leçons, Examens */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-slate-900">Programme détaillé</h2>
              <span className="text-xs text-slate-500">
                {modules.length} {modules.length > 1 ? 'modules' : 'module'} · {lessons.length} {lessons.length > 1 ? 'leçons' : 'leçon'} · {exams.length} {exams.length > 1 ? 'examens' : 'examen'}
              </span>
            </div>

            {modules.length === 0 ? (
              <p className="text-sm text-slate-500">Le syllabus détaillé sera publié prochainement.</p>
            ) : (
              <div className="space-y-4">
                {modules.map((mod) => {
                  const modLessons = lessons
                    .filter((l) => l.moduleId === mod.id)
                    .sort((a, b) => a.sortOrder - b.sortOrder);
                  return (
                    <div key={mod.id} className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                      <h3 className="font-display text-base font-bold text-slate-900">{mod.title}</h3>
                      <p className="text-xs text-slate-600">{mod.description}</p>
                      <ul className="divide-y divide-slate-100 pt-1">
                        {modLessons.map((les) => (
                          <li
                            key={les.id}
                            className="py-2 flex items-center justify-between gap-4 text-sm"
                          >
                            <span className="text-slate-800">{les.title}</span>
                            <span className="text-xs text-slate-500 font-mono whitespace-nowrap">
                              {les.contentType} · {les.durationMinutes} min
                              {les.isFreePreview ? ' · Aperçu' : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Colonne latérale d'inscription, modalités, sessions & tarifs */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 sticky top-24">
            <div>
              <p className="text-xs text-slate-500">Frais de formation</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                  {formatMoney(displayedBasePrice, course.currency)}
                </span>
                {pricing.isPromoActive && typeof activeModalityConfig?.customPrice !== 'number' && (
                  <span className="font-mono text-sm text-slate-400 line-through tabular-nums">
                    {formatMoney(course.priceNormal, course.currency)}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Frais d’inscription : <span className="font-mono font-semibold">{formatMoney(course.registrationFee, course.currency)}</span>
              </p>
            </div>

            {enabledModalities.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-800">Modalité d’apprentissage</p>
                <div className="space-y-1.5">
                  {enabledModalities.map((mod) => {
                    const selected = activeModalityCode === mod.modalityCode;
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => {
                          setSelectedModality(mod.modalityCode);
                          setSelectedSessionId('');
                        }}
                        className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'border-blue-700 bg-blue-50 text-blue-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{MODALITY_LABELS[mod.modalityCode]}</span>
                          {typeof mod.customPrice === 'number' && (
                            <span className="font-mono tabular-nums">{formatMoney(mod.customPrice, course.currency)}</span>
                          )}
                        </div>
                        {mod.scheduleSummary && (
                          <p className="text-[11px] font-normal text-slate-500 mt-0.5">{mod.scheduleSummary}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {selectableSessions.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <label className="block text-xs font-semibold text-slate-800">Cohorte / Session disponible</label>
                <select
                  value={activeSession?.id || ''}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {selectableSessions.map((sess) => (
                    <option key={sess.id} value={sess.id} disabled={sess.isFull}>
                      {sess.title} ({sess.startDate}) · {sess.isFull ? 'Complet' : `${sess.remainingSeats} place(s)`}
                    </option>
                  ))}
                </select>
                {activeSession && (
                  <p className="text-[11px] text-slate-500">
                    {activeSession.scheduleText} · {activeSession.campusLocation}
                  </p>
                )}
              </div>
            )}

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex justify-between">
                <dt className="text-slate-500">Durée</dt>
                <dd className="font-medium text-slate-900">{course.durationLabel} ({course.durationHours}h)</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-slate-500">Dates</dt>
                <dd className="font-mono text-xs text-slate-900">{course.startDate} → {course.endDate}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-slate-500">Places disponibles</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {remainingSeats} / {course.maxSeats}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-slate-500">Certificat</dt>
                <dd className="font-medium text-slate-900">
                  {course.certificateAvailable ? 'Inclus (QR vérifiable)' : 'Non inclus'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-slate-500">Formateur</dt>
                <dd className="font-medium text-slate-900">{instructor?.fullName ?? 'Équipe CPA'}</dd>
              </div>
            </dl>

            <button
              type="button"
              disabled={!existingEnrollment && (!enrollCheck.allowed || enabledModalities.length === 0)}
              onClick={handleDirectEnroll}
              className="w-full rounded-lg bg-blue-700 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400 disabled:cursor-not-allowed transition-colors"
            >
              {existingEnrollment
                ? existingEnrollment.accessGranted
                  ? 'Accéder au cours en ligne'
                  : 'Voir mon dossier dans mon espace'
                : enrollCheck.allowed
                  ? 'S’inscrire à cette formation'
                  : 'Inscriptions fermées'}
            </button>

            {!existingEnrollment && !enrollCheck.allowed && enrollCheck.reason && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                {enrollCheck.reason}
              </div>
            )}

            {enrollMessage && (
              <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900 space-y-2">
                <p>{enrollMessage}</p>
                {currentStudent && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/etudiant')}
                    className="font-semibold underline"
                  >
                    Aller à mon espace étudiant
                  </button>
                )}
              </div>
            )}

            {currentStudent && (
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await toggleFavoriteCourse(course.id);
                    if (!res.ok && res.error) setEnrollMessage(res.error);
                  }}
                  className="flex-1 rounded-lg border border-slate-300 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await toggleWishlistCourse(course.id);
                    if (!res.ok && res.error) setEnrollMessage(res.error);
                  }}
                  className="flex-1 rounded-lg border border-slate-300 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {isWish ? 'Dans ma liste' : 'Liste de souhaits'}
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Formations similaires */}
      {similarCourses.length > 0 && (
        <section className="pt-8 border-t border-slate-200 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900">Formations similaires</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {similarCourses.map((sim) => (
              <div key={sim.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <h3 className="font-display text-base font-bold text-slate-900">{sim.title}</h3>
                <p className="text-xs text-slate-500">
                  {sim.durationLabel} · {sim.modality} · {formatMoney(getEffectiveCoursePrice(sim).basePrice, sim.currency)}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(`/formations/${sim.slug}`)}
                  className="text-xs font-semibold text-blue-700 hover:underline pt-1"
                >
                  Consulter la fiche
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
