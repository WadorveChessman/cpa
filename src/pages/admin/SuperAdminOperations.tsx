import React, { useEffect, useState } from 'react';
import { Award, Check, Download, Plus, Printer, Trash2, X } from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';
import { COURSE_STATUS_LABELS, formatMoney } from '../../lib/domainRules';
import type { Course, CourseLevel, CourseModality, CourseStatus, StudentStatus } from '../../types/cpa';
import { getStatusTone, StatusText } from '../../components/DesignSystem';
import { PrintableCertificateModal, PrintableReceiptModal } from '../../components/PrintableDocuments';

export const SuperAdminOperations: React.FC<{
  section:
    | 'courses'
    | 'categories'
    | 'students'
    | 'instructors'
    | 'enrollments'
    | 'payments'
    | 'finances'
    | 'exams'
    | 'certificates';
}> = ({ section }) => {
  const {
    db,
    saveCourse,
    updateCourseStatus,
    archiveCourse,
    saveCategory,
    deleteCategory,
    addStudentManual,
    updateStudentStatus,
    assignCourseToStudent,
    validateEnrollment,
    createInstructorAccount,
    assignInstructorToCourse,
    validatePayment,
    refusePayment,
    refundPayment,
    savePaymentMethod,
    saveDiscountCode,
    grantScholarship,
    issueCertificate,
    revokeCertificate,
    saveExam,
  } = useCpa();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [certModalId, setCertModalId] = useState<string | null>(null);

  // Éditeur de formation
  const [editingCourse, setEditingCourse] = useState<Partial<Course> | null>(null);
  const [courseFormError, setCourseFormError] = useState<string | null>(null);
  const [courseSaving, setCourseSaving] = useState(false);

  // Ajout catégorie
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Ajout étudiant manuel
  const [stuFirst, setStuFirst] = useState('');
  const [stuLast, setStuLast] = useState('');
  const [stuEmail, setStuEmail] = useState('');
  const [stuPhone, setStuPhone] = useState('');
  const [stuCity, setStuCity] = useState('Port-de-Paix');
  const [stuCourse, setStuCourse] = useState(db.courses[0]?.id ?? '');

  // Ajout formateur
  const [instName, setInstName] = useState('');
  const [instEmail, setInstEmail] = useState('');
  const [instPhone, setInstPhone] = useState('');
  const [instTitle, setInstTitle] = useState('');
  const [instPass, setInstPass] = useState('');

  // Refus paiement
  const [refuseTargetId, setRefuseTargetId] = useState<string | null>(null);
  const [refuseReason, setRefuseReason] = useState('');

  // Coupon & Bourse
  const [discCode, setDiscCode] = useState('');
  const [discValue, setDiscValue] = useState(10);
  const [schStudentId, setSchStudentId] = useState(db.students[0]?.id ?? '');
  const [schTitle, setSchTitle] = useState('Bourse d’Excellence');
  const [schAmount, setSchAmount] = useState(5000);

  // Création examen rapide
  const [exCourseId, setExCourseId] = useState(db.courses[0]?.id ?? '');
  const [exTitle, setExTitle] = useState('');
  const [exDuration, setExDuration] = useState(30);
  const [exQuestionPrompt, setExQuestionPrompt] = useState('');
  const [exOptionA, setExOptionA] = useState('');
  const [exOptionB, setExOptionB] = useState('');

  useEffect(() => {
    if (!stuCourse && db.courses[0]?.id) setStuCourse(db.courses[0].id);
    if (!exCourseId && db.courses[0]?.id) setExCourseId(db.courses[0].id);
  }, [db.courses, stuCourse, exCourseId]);

  useEffect(() => {
    if (!schStudentId && db.students[0]?.id) setSchStudentId(db.students[0].id);
  }, [db.students, schStudentId]);

  const exportPaymentsCsv = () => {
    const header = 'Reference,Etudiant,Formation,Montant,Devise,Mode,Statut,Date\n';
    const rows = db.payments
      .map((p) => {
        const st = db.students.find((s) => s.id === p.studentId);
        const crs = db.courses.find((c) => c.id === p.courseId);
        return [
          p.reference,
          `"${st ? `${st.firstName} ${st.lastName}` : p.studentId}"`,
          `"${crs?.title ?? p.courseId}"`,
          p.amount,
          p.currency,
          p.paymentMethodCode,
          p.status,
          p.paidAt,
        ].join(',');
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cpa-rapport-financier-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const receiptPay = receiptId ? db.payments.find((p) => p.id === receiptId) : undefined;
  const certPreview = certModalId ? db.certificates.find((c) => c.id === certModalId) : undefined;

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs flex items-center justify-between ${
            feedback.ok
              ? 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200'
              : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Fermer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. GESTION DES FORMATIONS */}
      {section === 'courses' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Gestion complète des formations
            </h1>
            <button
              type="button"
              onClick={() => {
                setCourseFormError(null);
                setEditingCourse({
                  title: '',
                  code: `CPA-${db.courses.length + 110}`,
                  categoryId: db.categories[0]?.id ?? '',
                  coverImageUrl: '',
                  level: 'Débutant',
                  modality: 'Hybride',
                  durationHours: 60,
                  durationLabel: '6 semaines',
                  priceNormal: 18000,
                  registrationFee: 1500,
                  currency: db.siteSettings.defaultCurrency,
                  maxSeats: 25,
                  startDate: '2027-02-01',
                  endDate: '2027-04-01',
                  instructorId: db.instructors[0]?.id ?? '',
                  certificateAvailable: true,
                  passingScore: 70,
                  status: 'published',
                  shortDescription: '',
                  fullDescription: '',
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="w-4 h-4" />
              Créer une formation
            </button>
          </div>

          {editingCourse && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setCourseFormError(null);
                setCourseSaving(true);
                const res = await saveCourse(editingCourse);
                setCourseSaving(false);
                if (!res.ok || !res.data) {
                  const errMsg = res.error ?? 'Impossible d’enregistrer la formation.';
                  setCourseFormError(errMsg);
                  setFeedback({ ok: false, text: errMsg });
                  return;
                }
                setEditingCourse(null);
                setFeedback({
                  ok: true,
                  text: `Formation « ${res.data.title} » enregistrée et synchronisée dans Supabase.`,
                });
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">
                  {editingCourse.id ? 'Modifier la formation' : 'Nouvelle formation'}
                </h2>
                <button type="button" onClick={() => setEditingCourse(null)} className="text-xs text-slate-500">
                  Annuler
                </button>
              </div>
              {courseFormError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  {courseFormError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">Titre *</label>
                  <input
                    required
                    value={editingCourse.title ?? ''}
                    onChange={(e) => setEditingCourse({ ...editingCourse, title: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Code *</label>
                  <input
                    required
                    value={editingCourse.code ?? ''}
                    onChange={(e) => setEditingCourse({ ...editingCourse, code: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Catégorie</label>
                  <select
                    value={editingCourse.categoryId ?? ''}
                    onChange={(e) => setEditingCourse({ ...editingCourse, categoryId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {db.categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Prix normal ({editingCourse.currency})</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={editingCourse.priceNormal ?? 0}
                    onChange={(e) => setEditingCourse({ ...editingCourse, priceNormal: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Prix promotionnel (optionnel)</label>
                  <input
                    type="number"
                    min={0}
                    value={editingCourse.pricePromo ?? ''}
                    onChange={(e) =>
                      setEditingCourse({
                        ...editingCourse,
                        pricePromo: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Frais d’inscription</label>
                  <input
                    type="number"
                    min={0}
                    value={editingCourse.registrationFee ?? 0}
                    onChange={(e) => setEditingCourse({ ...editingCourse, registrationFee: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Niveau</label>
                  <select
                    value={editingCourse.level ?? 'Débutant'}
                    onChange={(e) => setEditingCourse({ ...editingCourse, level: e.target.value as CourseLevel })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option>Débutant</option>
                    <option>Intermédiaire</option>
                    <option>Avancé</option>
                    <option>Tous niveaux</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Modalité</label>
                  <select
                    value={editingCourse.modality ?? 'Hybride'}
                    onChange={(e) => setEditingCourse({ ...editingCourse, modality: e.target.value as CourseModality })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option>Présentiel</option>
                    <option>En ligne</option>
                    <option>Hybride</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Durée (label)</label>
                  <input
                    value={editingCourse.durationLabel ?? ''}
                    onChange={(e) => setEditingCourse({ ...editingCourse, durationLabel: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Statut publication</label>
                  <select
                    value={editingCourse.status ?? 'draft'}
                    onChange={(e) => setEditingCourse({ ...editingCourse, status: e.target.value as CourseStatus })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {(Object.entries(COURSE_STATUS_LABELS) as [CourseStatus, string][]).map(([val, label]) => (
                      <option key={val} value={val}>{label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Formateur responsable</label>
                  <select
                    value={editingCourse.instructorId ?? ''}
                    onChange={(e) => setEditingCourse({ ...editingCourse, instructorId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option value="">Non assigné</option>
                    {db.instructors.map((i) => (
                      <option key={i.id} value={i.id}>{i.fullName}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-medium mb-1">URL image de couverture (optionnel)</label>
                  <input
                    value={editingCourse.coverImageUrl ?? ''}
                    onChange={(e) => setEditingCourse({ ...editingCourse, coverImageUrl: e.target.value })}
                    placeholder="https://... ou /assets/..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-medium mb-1">Description courte *</label>
                  <input
                    required
                    value={editingCourse.shortDescription ?? ''}
                    onChange={(e) => setEditingCourse({ ...editingCourse, shortDescription: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-medium mb-1">Description complète</label>
                  <textarea
                    rows={3}
                    value={editingCourse.fullDescription ?? ''}
                    onChange={(e) => setEditingCourse({ ...editingCourse, fullDescription: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={courseSaving}
                className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {courseSaving ? 'Enregistrement...' : 'Enregistrer la formation'}
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="p-3.5">Code</th>
                  <th className="p-3.5">Formation</th>
                  <th className="p-3.5">Tarif</th>
                  <th className="p-3.5">Inscrits</th>
                  <th className="p-3.5">Statut</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.courses.map((c) => {
                  const enrolled = db.enrollments.filter((e) => e.courseId === c.id).length;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="p-3.5 font-mono text-xs">{c.code}</td>
                      <td className="p-3.5 font-medium">{c.title}</td>
                      <td className="p-3.5 font-mono tabular-nums">
                        {formatMoney(c.pricePromo ?? c.priceNormal, c.currency)}
                      </td>
                      <td className="p-3.5 font-mono tabular-nums">{enrolled}/{c.maxSeats}</td>
                      <td className="p-3.5">
                        <StatusText status={COURSE_STATUS_LABELS[c.status] ?? c.status} tone={getStatusTone(c.status)} />
                      </td>
                      <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setCourseFormError(null);
                            setEditingCourse(c);
                          }}
                          className="text-xs font-semibold text-blue-600 hover:underline"
                        >
                          Éditer
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus: CourseStatus = c.status === 'published' ? 'suspended' : 'published';
                            const res = await updateCourseStatus(c.id, nextStatus);
                            setFeedback(
                              res.ok
                                ? { ok: true, text: `Statut mis à jour : ${COURSE_STATUS_LABELS[nextStatus]}.` }
                                : { ok: false, text: res.error ?? 'Erreur de mise à jour du statut.' }
                            );
                          }}
                          className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                        >
                          {c.status === 'published' ? 'Suspendre' : 'Publier'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await archiveCourse(c.id);
                            setFeedback(
                              res.ok
                                ? { ok: true, text: `Formation « ${c.title} » archivée.` }
                                : { ok: false, text: res.error ?? 'Impossible d’archiver.' }
                            );
                          }}
                          className="text-xs text-rose-600 hover:underline"
                        >
                          Archiver
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. CATÉGORIES */}
      {section === 'categories' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Catégories de formation</h1>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!catName.trim()) return;
              const res = await saveCategory({ name: catName.trim(), description: catDesc.trim() });
              if (!res.ok) {
                setFeedback({ ok: false, text: res.error ?? 'Impossible d’ajouter la catégorie.' });
                return;
              }
              setCatName('');
              setCatDesc('');
              setFeedback({ ok: true, text: 'Catégorie ajoutée.' });
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap gap-3 items-end"
          >
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium mb-1">Nom de la catégorie</label>
              <input value={catName} onChange={(e) => setCatName(e.target.value)} required className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div className="flex-1 min-w-[240px]">
              <label className="block text-xs font-medium mb-1">Description</label>
              <input value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white">
              Ajouter catégorie
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="p-3.5">Nom</th>
                  <th className="p-3.5">Slug</th>
                  <th className="p-3.5">Description</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.categories.map((cat) => (
                  <tr key={cat.id}>
                    <td className="p-3.5 font-medium">{cat.name}</td>
                    <td className="p-3.5 font-mono text-xs">{cat.slug}</td>
                    <td className="p-3.5 text-xs text-slate-500">{cat.description}</td>
                    <td className="p-3.5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await deleteCategory(cat.id);
                          if (!res.ok) {
                            setFeedback({ ok: false, text: res.error ?? 'Impossible de supprimer.' });
                          }
                        }}
                        aria-label={`Supprimer ${cat.name}`}
                        className="text-rose-600 hover:underline text-xs inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Supprimer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. ÉTUDIANTS */}
      {section === 'students' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="font-display text-2xl font-bold">Gestion des étudiants</h1>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Rechercher par nom, matricule ou e-mail..."
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs w-72"
            />
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await addStudentManual({
                firstName: stuFirst,
                lastName: stuLast,
                email: stuEmail,
                phone: stuPhone,
                city: stuCity,
                educationLevel: 'Secondaire',
                courseId: stuCourse || undefined,
              });
              if (res.ok) {
                setFeedback({ ok: true, text: `Étudiant ${res.student?.studentCode} ajouté.` });
                setStuFirst('');
                setStuLast('');
                setStuEmail('');
                setStuPhone('');
              } else {
                setFeedback({ ok: false, text: res.error ?? 'Erreur lors de l’ajout.' });
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end text-xs"
          >
            <div>
              <label className="block font-medium mb-1">Prénom *</label>
              <input required value={stuFirst} onChange={(e) => setStuFirst(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-medium mb-1">Nom *</label>
              <input required value={stuLast} onChange={(e) => setStuLast(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-medium mb-1">E-mail *</label>
              <input type="email" required value={stuEmail} onChange={(e) => setStuEmail(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-medium mb-1">Téléphone *</label>
              <input required value={stuPhone} onChange={(e) => setStuPhone(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-medium mb-1">Formation</label>
              <select value={stuCourse} onChange={(e) => setStuCourse(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                <option value="">Aucune</option>
                {db.courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <button type="submit" className="rounded-lg bg-blue-700 py-2 text-xs font-semibold text-white">
              + Ajouter étudiant
            </button>
          </form>

          {(() => {
            const filtered = db.students.filter((s) =>
              `${s.firstName} ${s.lastName} ${s.studentCode} ${s.email}`
                .toLowerCase()
                .includes(search.toLowerCase())
            );
            const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
            return (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="p-3.5">Matricule</th>
                      <th className="p-3.5">Nom complet</th>
                      <th className="p-3.5">E-mail / Tél</th>
                      <th className="p-3.5">Statut</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {slice.map((s) => (
                      <tr key={s.id}>
                        <td className="p-3.5 font-mono text-xs">{s.studentCode}</td>
                        <td className="p-3.5 font-medium">{s.firstName} {s.lastName}</td>
                        <td className="p-3.5 text-xs text-slate-500">{s.email} · {s.phone}</td>
                        <td className="p-3.5">
                          <StatusText status={s.status} tone={getStatusTone(s.status)} />
                        </td>
                        <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                          <select
                            aria-label={`Changer le statut de ${s.firstName}`}
                            value={s.status}
                            onChange={async (e) => {
                              const res = await updateStudentStatus(s.id, e.target.value as StudentStatus);
                              if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Erreur.' });
                            }}
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                          >
                            {['Nouveau', 'En attente de validation', 'En attente de paiement', 'Inscrit', 'Actif', 'Suspendu', 'Diplômé', 'Archivé'].map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={async () => {
                              const targetCourse = stuCourse || db.courses[0]?.id;
                              if (targetCourse) {
                                const res = await assignCourseToStudent(s.id, targetCourse, true);
                                setFeedback(
                                  res.ok
                                    ? { ok: true, text: `Formation attribuée à ${s.firstName} ${s.lastName}.` }
                                    : { ok: false, text: res.error ?? 'Erreur lors de l’affectation.' }
                                );
                              }
                            }}
                            className="text-xs font-medium text-blue-600 hover:underline"
                          >
                            Affecter cours
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                  <span>{filtered.length} étudiant(s)</span>
                  <div className="flex gap-2">
                    <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2 py-1 border rounded disabled:opacity-40">Préc.</button>
                    <button type="button" disabled={page * pageSize >= filtered.length} onClick={() => setPage((p) => p + 1)} className="px-2 py-1 border rounded disabled:opacity-40">Suiv.</button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* 4. FORMATEURS */}
      {section === 'instructors' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Gestion des formateurs</h1>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await createInstructorAccount({
                fullName: instName,
                email: instEmail,
                phone: instPhone,
                title: instTitle,
                specialties: ['Technique'],
                bio: 'Formateur CPA',
                yearsExperience: 5,
                password: instPass,
              });
              if (res.ok) {
                setFeedback({ ok: true, text: 'Compte formateur créé.' });
                setInstName('');
                setInstEmail('');
                setInstPhone('');
                setInstTitle('');
                setInstPass('');
              } else {
                setFeedback({ ok: false, text: res.error ?? 'Erreur' });
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end text-xs"
          >
            <div>
              <label className="block font-medium mb-1">Nom complet *</label>
              <input required value={instName} onChange={(e) => setInstName(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-medium mb-1">E-mail *</label>
              <input type="email" required value={instEmail} onChange={(e) => setInstEmail(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-medium mb-1">Téléphone</label>
              <input value={instPhone} onChange={(e) => setInstPhone(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-medium mb-1">Titre / Spécialité *</label>
              <input required value={instTitle} onChange={(e) => setInstTitle(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <div>
              <label className="block font-medium mb-1">Mot de passe *</label>
              <input type="password" required minLength={8} value={instPass} onChange={(e) => setInstPass(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
            <button type="submit" className="rounded-lg bg-blue-700 py-2 text-xs font-semibold text-white">
              + Créer formateur
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {db.instructors.map((inst) => (
              <div key={inst.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex justify-between">
                  <div>
                    <h2 className="font-display text-base font-bold">{inst.fullName}</h2>
                    <p className="text-xs text-blue-600">{inst.title}</p>
                  </div>
                  <span className="text-xs font-mono text-slate-500">{inst.yearsExperience} ans</span>
                </div>
                <p className="text-xs text-slate-500">{inst.email} · {inst.phone}</p>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs">
                  <span>Affecter une formation :</span>
                  <select
                    onChange={async (e) => {
                      if (e.target.value) {
                        const res = await assignInstructorToCourse(e.target.value, inst.id);
                        setFeedback(
                          res.ok
                            ? { ok: true, text: `${inst.fullName} affecté à la formation.` }
                            : { ok: false, text: res.error ?? 'Erreur lors de l’affectation.' }
                        );
                      }
                    }}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                  >
                    <option value="">Choisir...</option>
                    {db.courses.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. INSCRIPTIONS */}
      {section === 'enrollments' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Validation des inscriptions</h1>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="p-3.5">Étudiant</th>
                  <th className="p-3.5">Formation</th>
                  <th className="p-3.5">Payé / Dû</th>
                  <th className="p-3.5">Statut</th>
                  <th className="p-3.5 text-right">Décision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.enrollments.map((e) => {
                  const st = db.students.find((s) => s.id === e.studentId);
                  const crs = db.courses.find((c) => c.id === e.courseId);
                  return (
                    <tr key={e.id}>
                      <td className="p-3.5 font-medium">
                        {st ? `${st.firstName} ${st.lastName}` : e.studentId}
                        <span className="block font-mono text-xs text-slate-500">{st?.studentCode}</span>
                      </td>
                      <td className="p-3.5 text-xs">{crs?.title ?? e.courseId}</td>
                      <td className="p-3.5 font-mono text-xs tabular-nums">
                        {formatMoney(e.totalPaid, e.currencySnapshot ?? crs?.currency)} / {formatMoney(e.totalDue, e.currencySnapshot ?? crs?.currency)}
                      </td>
                      <td className="p-3.5">
                        <StatusText status={e.status} tone={getStatusTone(e.status)} />
                      </td>
                      <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await validateEnrollment(e.id, !e.accessGranted);
                            setFeedback(
                              res.ok
                                ? { ok: true, text: !e.accessGranted ? 'Inscription validée et accès LMS ouvert.' : 'Accès LMS suspendu.' }
                                : { ok: false, text: res.error ?? 'Erreur lors de la mise à jour.' }
                            );
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                            e.accessGranted ? 'bg-slate-700' : 'bg-emerald-700 hover:bg-emerald-600'
                          }`}
                        >
                          {e.accessGranted ? 'Suspendre accès' : 'Valider & Ouvrir accès'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. PAIEMENTS */}
      {section === 'payments' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="font-display text-2xl font-bold">Gestion des paiements</h1>
            <button
              type="button"
              onClick={exportPaymentsCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold"
            >
              <Download className="w-4 h-4" />
              Exporter CSV / Excel
            </button>
          </div>

          {refuseTargetId && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 p-4 flex flex-wrap gap-3 items-center">
              <input
                value={refuseReason}
                onChange={(e) => setRefuseReason(e.target.value)}
                placeholder="Motif du refus..."
                className="flex-1 rounded border border-rose-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await refusePayment(refuseTargetId, refuseReason || 'Référence invalide');
                  if (!res.ok) {
                    setFeedback({ ok: false, text: res.error ?? 'Impossible de refuser le paiement.' });
                    return;
                  }
                  setRefuseTargetId(null);
                  setRefuseReason('');
                  setFeedback({ ok: true, text: 'Paiement refusé.' });
                }}
                className="rounded bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Confirmer refus
              </button>
              <button type="button" onClick={() => setRefuseTargetId(null)} className="text-xs">
                Annuler
              </button>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="p-3.5">Référence</th>
                  <th className="p-3.5">Étudiant</th>
                  <th className="p-3.5">Mode &amp; Réf. Trans.</th>
                  <th className="p-3.5 text-right">Montant</th>
                  <th className="p-3.5">Statut</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.payments.map((p) => {
                  const st = db.students.find((s) => s.id === p.studentId);
                  return (
                    <tr key={p.id}>
                      <td className="p-3.5 font-mono text-xs">{p.reference}</td>
                      <td className="p-3.5 text-xs">
                        {st ? `${st.firstName} ${st.lastName}` : p.studentId}
                      </td>
                      <td className="p-3.5 font-mono text-xs">
                        {p.paymentMethodCode.toUpperCase()} · {p.transactionRef}
                      </td>
                      <td className="p-3.5 text-right font-mono font-semibold tabular-nums">
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td className="p-3.5">
                        <StatusText status={p.status} tone={getStatusTone(p.status)} />
                      </td>
                      <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                        {p.status === 'En attente' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await validatePayment(p.id);
                                setFeedback(
                                  res.ok
                                    ? { ok: true, text: `Paiement ${p.reference} validé et accès activé.` }
                                    : { ok: false, text: res.error ?? 'Validation impossible.' }
                                );
                              }}
                              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              <Check className="w-3 h-3" /> Valider
                            </button>
                            <button
                              type="button"
                              onClick={() => setRefuseTargetId(p.id)}
                              className="rounded bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              Refuser
                            </button>
                          </>
                        )}
                        {p.status === 'Validé' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await refundPayment(p.id);
                              setFeedback(
                                res.ok
                                  ? { ok: true, text: `Paiement ${p.reference} marqué remboursé.` }
                                  : { ok: false, text: res.error ?? 'Remboursement impossible.' }
                              );
                            }}
                            className="text-xs text-amber-600 hover:underline"
                          >
                            Rembourser
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReceiptId(p.id)}
                          className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                        >
                          <Printer className="w-3 h-3" /> Reçu
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. FINANCES & TARIFICATION */}
      {section === 'finances' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Finances, tarifs, promotions &amp; bourses</h1>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h2 className="font-display text-base font-bold">Moyens de paiement configurables</h2>
              <div className="space-y-3">
                {db.paymentMethods.map((m) => (
                  <div key={m.code} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <strong>{m.name}</strong>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={m.isEnabled}
                          onChange={async (e) => {
                            const res = await savePaymentMethod({ ...m, isEnabled: e.target.checked });
                            if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Erreur sauvegarde moyen de paiement.' });
                          }}
                        />
                        <span>Activé</span>
                      </label>
                    </div>
                    <input
                      value={m.accountNumber}
                      onChange={async (e) => {
                        const res = await savePaymentMethod({ ...m, accountNumber: e.target.value });
                        if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Erreur sauvegarde numéro.' });
                      }}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 font-mono"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!discCode.trim()) return;
                  const res = await saveDiscountCode({
                    code: discCode.trim(),
                    description: `Réduction ${discValue}%`,
                    discountType: 'percentage',
                    value: discValue,
                    isActive: true,
                  });
                  if (!res.ok) {
                    setFeedback({ ok: false, text: res.error ?? 'Impossible de créer le code promo.' });
                    return;
                  }
                  setDiscCode('');
                  setFeedback({ ok: true, text: 'Code promotionnel créé.' });
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <h2 className="font-display text-base font-bold">Codes promotionnels</h2>
                <div className="flex gap-2 text-xs">
                  <input required value={discCode} onChange={(e) => setDiscCode(e.target.value)} placeholder="CODE2027" className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase" />
                  <input type="number" min={1} max={100} value={discValue} onChange={(e) => setDiscValue(Number(e.target.value))} className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono" />
                  <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Créer %</button>
                </div>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {db.discounts.map((d) => (
                    <li key={d.id} className="py-2 flex justify-between">
                      <span className="font-mono font-semibold">{d.code}</span>
                      <span>-{d.value}{d.discountType === 'percentage' ? '%' : ' HTG'} · {d.usesCount} util.</span>
                    </li>
                  ))}
                </ul>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!schStudentId) return;
                  const res = await grantScholarship({
                    studentId: schStudentId,
                    title: schTitle,
                    coverageType: 'fixed',
                    coverageValue: schAmount,
                  });
                  setFeedback(
                    res.ok
                      ? { ok: true, text: 'Bourse / exonération accordée.' }
                      : { ok: false, text: res.error ?? 'Impossible d’attribuer la bourse.' }
                  );
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
              >
                <h2 className="font-display text-base font-bold">Attribuer une bourse / exonération</h2>
                <select value={schStudentId} onChange={(e) => setSchStudentId(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {db.students.map((s) => (
                    <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.studentCode})</option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input value={schTitle} onChange={(e) => setSchTitle(e.target.value)} className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <input type="number" min={100} value={schAmount} onChange={(e) => setSchAmount(Number(e.target.value))} className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono" />
                  <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white">Accorder</button>
                </div>
              </form>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Historique des modifications tarifaires</h2>
            {db.priceHistory.length === 0 ? (
              <p className="text-xs text-slate-500">Aucune modification tarifaire enregistrée pour le moment.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3">Formation</th>
                      <th className="py-2 pr-3">Tarif normal</th>
                      <th className="py-2 pr-3">Promo</th>
                      <th className="py-2 pr-3">Inscription</th>
                      <th className="py-2 pr-3">Modifié par</th>
                      <th className="py-2">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {db.priceHistory.slice(0, 30).map((ph) => {
                      const crs = db.courses.find((c) => c.id === ph.courseId);
                      return (
                        <tr key={ph.id}>
                          <td className="py-2 pr-3 font-medium">{crs?.title ?? ph.courseId}</td>
                          <td className="py-2 pr-3 font-mono tabular-nums">
                            {typeof ph.previousPriceNormal === 'number'
                              ? `${formatMoney(ph.previousPriceNormal, ph.currency)} → `
                              : ''}
                            {formatMoney(ph.newPriceNormal, ph.currency)}
                          </td>
                          <td className="py-2 pr-3 font-mono tabular-nums">
                            {typeof ph.newPricePromo === 'number'
                              ? formatMoney(ph.newPricePromo, ph.currency)
                              : '—'}
                          </td>
                          <td className="py-2 pr-3 font-mono tabular-nums">
                            {formatMoney(ph.newRegistrationFee, ph.currency)}
                          </td>
                          <td className="py-2 pr-3 text-slate-500">{ph.changedByEmail ?? 'Direction'}</td>
                          <td className="py-2 font-mono text-slate-400">
                            {new Date(ph.changedAt).toLocaleString('fr-FR')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 8. EXAMENS */}
      {section === 'exams' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Examens &amp; Évaluations</h1>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const targetCourseId = exCourseId || db.courses[0]?.id;
              if (!targetCourseId || !exTitle.trim() || !exQuestionPrompt.trim()) {
                setFeedback({ ok: false, text: 'Sélectionnez une formation et renseignez l’examen.' });
                return;
              }
              const id = crypto.randomUUID();
              const res = await saveExam({
                id,
                courseId: targetCourseId,
                title: exTitle.trim(),
                description: 'Évaluation officielle CPA',
                durationMinutes: exDuration,
                passingScore: 70,
                maxAttempts: 3,
                isPublished: true,
                questions: [
                  {
                    id: crypto.randomUUID(),
                    examId: id,
                    questionType: 'single_choice',
                    prompt: exQuestionPrompt.trim(),
                    options: [exOptionA || 'Option A', exOptionB || 'Option B'],
                    correctAnswers: [exOptionA || 'Option A'],
                    points: 10,
                    sortOrder: 1,
                  },
                ],
              });
              if (!res.ok) {
                setFeedback({ ok: false, text: res.error ?? 'Impossible de publier l’examen.' });
                return;
              }
              setExTitle('');
              setExQuestionPrompt('');
              setExOptionA('');
              setExOptionB('');
              setFeedback({ ok: true, text: 'Nouvel examen publié.' });
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
          >
            <select value={exCourseId} onChange={(e) => setExCourseId(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              {db.courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            <input required value={exTitle} onChange={(e) => setExTitle(e.target.value)} placeholder="Titre de l’examen" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input type="number" min={5} value={exDuration} onChange={(e) => setExDuration(Number(e.target.value))} placeholder="Durée (min)" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input required value={exQuestionPrompt} onChange={(e) => setExQuestionPrompt(e.target.value)} placeholder="Question #1" className="sm:col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <div className="flex gap-2">
              <input value={exOptionA} onChange={(e) => setExOptionA(e.target.value)} placeholder="Réponse correcte" className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
              <input value={exOptionB} onChange={(e) => setExOptionB(e.target.value)} placeholder="Autre choix" className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2" />
            </div>
            <button type="submit" className="rounded-lg bg-blue-700 py-2 font-semibold text-white">Créer examen</button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            {db.exams.map((ex) => {
              const crs = db.courses.find((c) => c.id === ex.courseId);
              return (
                <div key={ex.id} className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 text-sm">
                  <div>
                    <p className="font-semibold">{ex.title}</p>
                    <p className="text-xs text-slate-500">{crs?.title} · {ex.questions.length} question(s) · {ex.durationMinutes} min</p>
                  </div>
                  <span className="font-mono text-xs">Seuil {ex.passingScore}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 9. CERTIFICATS */}
      {section === 'certificates' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Certificats &amp; Diplômes</h1>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="font-display text-base font-bold">Délivrance manuelle / contrôle d’éligibilité</h2>
            <div className="space-y-2">
              {db.enrollments.map((enr) => {
                const st = db.students.find((s) => s.id === enr.studentId);
                const crs = db.courses.find((c) => c.id === enr.courseId);
                if (!st || !crs) return null;
                const existing = db.certificates.find(
                  (c) => c.studentId === st.id && c.courseId === crs.id && c.status === 'valid'
                );
                return (
                  <div key={enr.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs">
                    <div>
                      <strong>{st.firstName} {st.lastName}</strong> ({st.studentCode}) — {crs.title}
                    </div>
                    {existing ? (
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => setCertModalId(existing.id)} className="text-blue-600 font-semibold hover:underline">
                          Voir {existing.certificateNumber}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await revokeCertificate(existing.id);
                            if (!res.ok) setFeedback({ ok: false, text: res.error ?? 'Révocation impossible.' });
                          }}
                          className="text-rose-600 hover:underline"
                        >
                          Révoquer
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await issueCertificate(st.id, crs.id, true);
                          if (res.ok && res.certificate) {
                            setFeedback({ ok: true, text: `Certificat ${res.certificate.certificateNumber} délivré.` });
                          } else {
                            setFeedback({ ok: false, text: res.error ?? 'Impossible de délivrer le certificat.' });
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded bg-slate-900 dark:bg-blue-700 px-3 py-1.5 font-semibold text-white"
                      >
                        <Award className="w-3.5 h-3.5" /> Délivrer (validation direction)
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {receiptPay && (
        <PrintableReceiptModal
          payment={receiptPay}
          student={db.students.find((s) => s.id === receiptPay.studentId)}
          course={db.courses.find((c) => c.id === receiptPay.courseId)}
          settings={db.siteSettings}
          onClose={() => setReceiptId(null)}
        />
      )}

      {certPreview && (
        <PrintableCertificateModal
          certificate={certPreview}
          settings={db.siteSettings}
          onClose={() => setCertModalId(null)}
        />
      )}
    </div>
  );
};
