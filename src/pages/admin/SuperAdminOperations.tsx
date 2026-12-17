import React, { useEffect, useState } from 'react';
import { Award, CalendarClock, Check, Download, Eye, Layers, Plus, Printer, Trash2, X } from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';
import { COURSE_STATUS_LABELS, MODALITY_LABELS, formatMoney } from '../../lib/domainRules';
import type {
  Course,
  CourseLevel,
  CourseModality,
  CourseModalityCode,
  CourseModalityConfig,
  CourseStatus,
  InstallmentRecord,
  PaymentStatus,
  StudentStatus,
} from '../../types/cpa';
import { getStatusTone, StatusText } from '../../components/DesignSystem';
import { PrintableCertificateModal, PrintableReceiptModal } from '../../components/PrintableDocuments';
import { AdminCourseReviewModal } from './AdminCourseReviewModal';
import { AdminSessionsAttendance } from './AdminSessionsAttendance';

const ALL_MODALITY_CODES: CourseModalityCode[] = ['online_video', 'online_text', 'in_person', 'hybrid'];

export const SuperAdminOperations: React.FC<{
  section:
    | 'courses'
    | 'sessions'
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
    reviewCourseSubmission,
    saveCourseModalities,
    archiveCourse,
    saveCategory,
    deleteCategory,
    addStudentManual,
    updateStudentStatus,
    assignCourseToStudent,
    validateEnrollment,
    createInstructorAccount,
    assignInstructorToCourse,
    assignInstructorToSession,
    setPaymentUnderReview,
    validatePayment,
    refusePayment,
    refundPayment,
    saveInstallmentsForEnrollment,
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

  // Éditeur & Workflow de formation
  const [editingCourse, setEditingCourse] = useState<Partial<Course> | null>(null);
  const [courseFormError, setCourseFormError] = useState<string | null>(null);
  const [courseSaving, setCourseSaving] = useState(false);
  const [courseStatusFilter, setCourseStatusFilter] = useState<'all' | 'in_review' | 'published' | 'drafts' | 'archived'>('all');
  const [reviewCourseId, setReviewCourseId] = useState<string | null>(null);

  // Éditeur des 4 modalités d'une formation
  const [modalityCourseId, setModalityCourseId] = useState<string | null>(null);
  const [modalityDrafts, setModalityDrafts] = useState<Array<Omit<CourseModalityConfig, 'id' | 'courseId'>>>([]);
  const [savingModalities, setSavingModalities] = useState(false);

  // Paiements & Échéancier
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [installmentEnrollmentId, setInstallmentEnrollmentId] = useState<string | null>(null);
  const [installmentDrafts, setInstallmentDrafts] = useState<
    Array<{ installmentNumber: number; amountDue: number; dueDate: string; status: InstallmentRecord['status'] }>
  >([]);
  const [savingInstallments, setSavingInstallments] = useState(false);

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

  // Création / Gestion examen (Chapitre ou Examen Final, seuil >= 75%, tentatives illimitées par défaut)
  const [exCourseId, setExCourseId] = useState(db.courses[0]?.id ?? '');
  const [exModuleId, setExModuleId] = useState('');
  const [exTitle, setExTitle] = useState('');
  const [exDuration, setExDuration] = useState(30);
  const [exPassingScore, setExPassingScore] = useState(75);
  const [exMaxAttempts, setExMaxAttempts] = useState(0);
  const [exQuestionsDraft, setExQuestionsDraft] = useState<
    Array<{
      prompt: string;
      questionType: 'single_choice' | 'true_false' | 'short_answer';
      optionA: string;
      optionB: string;
      optionC: string;
      correctAnswer: string;
      explanation: string;
      points: number;
    }>
  >([
    {
      prompt: '',
      questionType: 'single_choice',
      optionA: 'Option A',
      optionB: 'Option B',
      optionC: 'Option C',
      correctAnswer: 'Option A',
      explanation: '',
      points: 10,
    },
  ]);

  useEffect(() => {
    if (!stuCourse && db.courses[0]?.id) setStuCourse(db.courses[0].id);
    if (!exCourseId && db.courses[0]?.id) setExCourseId(db.courses[0].id);
  }, [db.courses, stuCourse, exCourseId]);

  useEffect(() => {
    if (!schStudentId && db.students[0]?.id) setSchStudentId(db.students[0].id);
  }, [db.students, schStudentId]);

  const openModalitiesEditor = (course: Course) => {
    const existing = db.courseModalities.filter((m) => m.courseId === course.id);
    const rows = ALL_MODALITY_CODES.map((code) => {
      const found = existing.find((m) => m.modalityCode === code);
      if (found) {
        return {
          modalityCode: found.modalityCode,
          isEnabled: found.isEnabled,
          customPrice: found.customPrice,
          maxSeats: found.maxSeats ?? course.maxSeats,
          scheduleSummary: found.scheduleSummary ?? '',
          venueDetails: found.venueDetails ?? '',
          notes: found.notes ?? '',
        };
      }
      return {
        modalityCode: code,
        isEnabled: code === 'hybrid',
        customPrice: undefined,
        maxSeats: course.maxSeats,
        scheduleSummary: '',
        venueDetails: code === 'in_person' || code === 'hybrid' ? db.siteSettings.address : '',
        notes: '',
      };
    });
    setModalityDrafts(rows);
    setModalityCourseId(course.id);
  };

  const openInstallmentsEditor = (enrollmentId: string) => {
    const enr = db.enrollments.find((e) => e.id === enrollmentId);
    if (!enr) return;
    const existing = db.installments
      .filter((i) => i.enrollmentId === enrollmentId)
      .sort((a, b) => a.installmentNumber - b.installmentNumber);
    if (existing.length > 0) {
      setInstallmentDrafts(
        existing.map((i) => ({
          installmentNumber: i.installmentNumber,
          amountDue: i.amountDue,
          dueDate: i.dueDate,
          status: i.status,
        }))
      );
    } else {
      const net = Math.max(0, enr.totalDue - enr.discountAmount - enr.scholarshipAmount);
      const half = Math.round(net / 2);
      const today = new Date();
      const nextMonth = new Date(today.getTime() + 30 * 86400000).toISOString().slice(0, 10);
      const twoMonths = new Date(today.getTime() + 60 * 86400000).toISOString().slice(0, 10);
      setInstallmentDrafts([
        { installmentNumber: 1, amountDue: half, dueDate: nextMonth, status: 'pending' },
        { installmentNumber: 2, amountDue: Math.max(0, net - half), dueDate: twoMonths, status: 'pending' },
      ]);
    }
    setInstallmentEnrollmentId(enrollmentId);
  };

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

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `Toutes (${db.courses.length})` },
              {
                id: 'in_review',
                label: `En révision (${db.courses.filter((c) => c.status === 'in_review').length})`,
              },
              {
                id: 'published',
                label: `Publiées (${db.courses.filter((c) => c.status === 'published').length})`,
              },
              {
                id: 'drafts',
                label: `Préparation / Brouillon (${db.courses.filter((c) => ['draft', 'preparing', 'approved'].includes(c.status)).length})`,
              },
              {
                id: 'archived',
                label: `Suspendues / Archivées (${db.courses.filter((c) => ['suspended', 'archived'].includes(c.status)).length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCourseStatusFilter(f.id as typeof courseStatusFilter)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  courseStatusFilter === f.id
                    ? 'bg-blue-700 text-white'
                    : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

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
                {db.courses
                  .filter((c) => {
                    if (courseStatusFilter === 'in_review') return c.status === 'in_review';
                    if (courseStatusFilter === 'published') return c.status === 'published';
                    if (courseStatusFilter === 'drafts') return ['draft', 'preparing', 'approved'].includes(c.status);
                    if (courseStatusFilter === 'archived') return ['suspended', 'archived'].includes(c.status);
                    return true;
                  })
                  .map((c) => {
                    const enrolled = db.enrollments.filter((e) => e.courseId === c.id).length;
                    const enabledMods = db.courseModalities.filter((m) => m.courseId === c.id && m.isEnabled).length;
                    return (
                      <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="p-3.5 font-mono text-xs">{c.code}</td>
                        <td className="p-3.5 font-medium">
                          <span>{c.title}</span>
                          {enabledMods > 0 && (
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              {enabledMods} modalité(s) configurée(s)
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums">
                          {formatMoney(c.pricePromo ?? c.priceNormal, c.currency)}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums">{enrolled}/{c.maxSeats}</td>
                        <td className="p-3.5">
                          <StatusText status={COURSE_STATUS_LABELS[c.status] ?? c.status} tone={getStatusTone(c.status)} />
                        </td>
                        <td className="p-3.5 text-right space-x-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setReviewCourseId(c.id)}
                            className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                              c.status === 'in_review'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {c.status === 'in_review' ? 'Examiner' : 'Inspecter'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openModalitiesEditor(c)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 dark:text-indigo-400 hover:underline"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            Modalités
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCourseFormError(null);
                              setEditingCourse(c);
                            }}
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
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

      {/* 1B. SÉANCES & PRÉSENCES */}
      {section === 'sessions' && (
        <AdminSessionsAttendance onFeedback={(fb) => setFeedback(fb)} />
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
            {db.instructors.map((inst) => {
              const assignedCourses = db.courses.filter((c) => c.instructorId === inst.id);
              const assignedSessions = db.courseSessions.filter(
                (s) =>
                  s.instructorId === inst.id ||
                  db.instructorSessions.some((is) => is.instructorId === inst.id && is.sessionId === s.id)
              );
              return (
                <div key={inst.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex justify-between">
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">{inst.fullName}</h2>
                      <p className="text-xs text-blue-600 dark:text-blue-400">{inst.title}</p>
                    </div>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">{inst.yearsExperience} ans</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{inst.email} · {inst.phone}</p>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                    <p>
                      <strong>Formations ({assignedCourses.length}) :</strong>{' '}
                      {assignedCourses.length > 0 ? assignedCourses.map((c) => c.title).join(', ') : 'Aucune'}
                    </p>
                    <p>
                      <strong>Séances ({assignedSessions.length}) :</strong>{' '}
                      {assignedSessions.length > 0 ? assignedSessions.map((s) => s.title).join(', ') : 'Aucune'}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <select
                      aria-label={`Affecter une formation à ${inst.fullName}`}
                      defaultValue=""
                      onChange={async (e) => {
                        const val = e.target.value;
                        e.target.value = '';
                        if (val) {
                          const res = await assignInstructorToCourse(val, inst.id);
                          setFeedback(
                            res.ok
                              ? { ok: true, text: `${inst.fullName} affecté à la formation.` }
                              : { ok: false, text: res.error ?? 'Erreur lors de l’affectation.' }
                          );
                        }
                      }}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                    >
                      <option value="">+ Affecter formation...</option>
                      {db.courses.map((c) => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                    <select
                      aria-label={`Affecter une séance à ${inst.fullName}`}
                      defaultValue=""
                      onChange={async (e) => {
                        const val = e.target.value;
                        e.target.value = '';
                        if (val) {
                          const res = await assignInstructorToSession(inst.id, val, 'Formateur cohorte');
                          setFeedback(
                            res.ok
                              ? { ok: true, text: `${inst.fullName} affecté à la séance.` }
                              : { ok: false, text: res.error ?? 'Erreur lors de l’affectation séance.' }
                          );
                        }
                      }}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                    >
                      <option value="">+ Affecter séance...</option>
                      {db.courseSessions.map((s) => (
                        <option key={s.id} value={s.id}>{s.title} ({s.code})</option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Historique des affectations formateurs */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Historique des affectations formateurs
            </h2>
            {db.instructorAssignmentLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Aucune affectation récente journalisée.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Formateur</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Cible</th>
                      <th className="py-2">Par</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {db.instructorAssignmentLogs.slice(0, 20).map((log) => {
                      const inst = db.instructors.find((i) => i.id === log.instructorId);
                      const crs = log.courseId ? db.courses.find((c) => c.id === log.courseId) : undefined;
                      const sess = log.sessionId ? db.courseSessions.find((s) => s.id === log.sessionId) : undefined;
                      return (
                        <tr key={log.id}>
                          <td className="py-2 pr-3 font-mono text-slate-500 whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString('fr-FR')}
                          </td>
                          <td className="py-2 pr-3 font-medium">{inst?.fullName ?? log.instructorId}</td>
                          <td className="py-2 pr-3 font-mono text-blue-600 dark:text-blue-400">{log.action}</td>
                          <td className="py-2 pr-3">{crs?.title ?? sess?.title ?? '—'}</td>
                          <td className="py-2 text-slate-500">{log.actedByEmail ?? 'Administration'}</td>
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

      {/* 5. INSCRIPTIONS */}
      {section === 'enrollments' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold">Validation des inscriptions</h1>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="p-3.5">Étudiant</th>
                  <th className="p-3.5">Formation &amp; Modalité</th>
                  <th className="p-3.5">Payé / Dû</th>
                  <th className="p-3.5">Statut</th>
                  <th className="p-3.5 text-right">Décision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.enrollments.map((e) => {
                  const st = db.students.find((s) => s.id === e.studentId);
                  const crs = db.courses.find((c) => c.id === e.courseId);
                  const sess = e.sessionId ? db.courseSessions.find((s) => s.id === e.sessionId) : undefined;
                  return (
                    <tr key={e.id}>
                      <td className="p-3.5 font-medium">
                        {st ? `${st.firstName} ${st.lastName}` : e.studentId}
                        <span className="block font-mono text-xs text-slate-500">{st?.studentCode}</span>
                      </td>
                      <td className="p-3.5 text-xs">
                        <span className="font-medium">{crs?.title ?? e.courseId}</span>
                        {(e.chosenModality || sess) && (
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            {e.chosenModality ? MODALITY_LABELS[e.chosenModality] : ''}
                            {e.chosenModality && sess ? ' · ' : ''}
                            {sess ? sess.title : ''}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-xs tabular-nums">
                        {formatMoney(e.totalPaid, e.currencySnapshot ?? crs?.currency)} / {formatMoney(e.totalDue, e.currencySnapshot ?? crs?.currency)}
                      </td>
                      <td className="p-3.5">
                        <StatusText status={e.status} tone={getStatusTone(e.status)} />
                      </td>
                      <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openInstallmentsEditor(e.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          Échéancier
                        </button>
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-4 h-4" />
              Exporter CSV / Excel
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'En attente', 'En vérification', 'Validé', 'Refusé', 'Remboursé'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPaymentStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  paymentStatusFilter === st
                    ? 'bg-blue-700 text-white'
                    : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
              >
                {st === 'all' ? `Tous (${db.payments.length})` : st}
              </button>
            ))}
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
                {db.payments
                  .filter((p) => paymentStatusFilter === 'all' || p.status === paymentStatusFilter)
                  .map((p) => {
                    const st = db.students.find((s) => s.id === p.studentId);
                    const canVerify = p.status === 'En attente' || p.status === 'En vérification';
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
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await setPaymentUnderReview(p.id);
                                setFeedback(
                                  res.ok
                                    ? { ok: true, text: `Paiement ${p.reference} placé en vérification.` }
                                    : { ok: false, text: res.error ?? 'Action impossible.' }
                                );
                              }}
                              className="rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300"
                            >
                              Vérifier
                            </button>
                          )}
                          {canVerify && (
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
                            onClick={() => openInstallmentsEditor(p.enrollmentId)}
                            className="text-xs text-slate-600 dark:text-slate-300 hover:underline"
                          >
                            Échéancier
                          </button>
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-2xl font-bold">Examens &amp; Évaluations</h1>
              <p className="text-xs text-slate-500">
                Configurez les examens de chapitre et l’examen final de chaque formation (seuil CPA ≥ 75%, reprises illimitées par défaut).
              </p>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const targetCourseId = exCourseId || db.courses[0]?.id;
              const validQuestions = exQuestionsDraft.filter((q) => q.prompt.trim().length > 0);
              if (!targetCourseId || !exTitle.trim() || validQuestions.length === 0) {
                setFeedback({
                  ok: false,
                  text: 'Sélectionnez une formation, saisissez un titre et au moins une question.',
                });
                return;
              }
              const id = crypto.randomUUID();
              const threshold = Math.max(75, Math.min(100, Number(exPassingScore) || 75));
              const res = await saveExam({
                id,
                courseId: targetCourseId,
                moduleId: exModuleId || undefined,
                title: exTitle.trim(),
                description: exModuleId
                  ? 'Évaluation de fin de chapitre CPA (75% minimum requis)'
                  : 'Examen Final de certification CPA (75% minimum requis)',
                durationMinutes: Math.max(0, Number(exDuration) || 0),
                passingScore: threshold,
                maxAttempts: Math.max(0, Number(exMaxAttempts) || 0),
                isPublished: true,
                resultsPublished: true,
                questions: validQuestions.map((q, idx) => {
                  const opts =
                    q.questionType === 'true_false'
                      ? ['Vrai', 'Faux']
                      : q.questionType === 'short_answer'
                        ? []
                        : [q.optionA, q.optionB, q.optionC]
                            .map((v) => v.trim())
                            .filter(Boolean);
                  const expected = q.correctAnswer.trim() || opts[0] || '';
                  return {
                    id: crypto.randomUUID(),
                    examId: id,
                    questionType: q.questionType,
                    prompt: q.prompt.trim(),
                    options: opts,
                    correctAnswers: expected ? [expected] : [],
                    explanation: q.explanation.trim() || undefined,
                    points: Math.max(1, Number(q.points) || 10),
                    sortOrder: idx + 1,
                  };
                }),
              });
              if (!res.ok) {
                setFeedback({ ok: false, text: res.error ?? 'Impossible de publier l’examen.' });
                return;
              }
              setExTitle('');
              setExModuleId('');
              setExPassingScore(75);
              setExMaxAttempts(0);
              setExQuestionsDraft([
                {
                  prompt: '',
                  questionType: 'single_choice',
                  optionA: 'Option A',
                  optionB: 'Option B',
                  optionC: 'Option C',
                  correctAnswer: 'Option A',
                  explanation: '',
                  points: 10,
                },
              ]);
              setFeedback({ ok: true, text: 'Examen publié avec succès et synchronisé.' });
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Formation</label>
                <select
                  value={exCourseId}
                  onChange={(e) => {
                    setExCourseId(e.target.value);
                    setExModuleId('');
                  }}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {db.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Type d’examen</label>
                <select
                  value={exModuleId}
                  onChange={(e) => setExModuleId(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="">Examen Final de la formation</option>
                  {db.modules
                    .filter((m) => m.courseId === exCourseId)
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((m, idx) => (
                      <option key={m.id} value={m.id}>
                        Chapitre {idx + 1} : {m.title}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Titre de l’examen</label>
                <input
                  required
                  value={exTitle}
                  onChange={(e) => setExTitle(e.target.value)}
                  placeholder="Ex : Évaluation Chapitre 1"
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Seuil (min 75%)</label>
                <input
                  type="number"
                  min={75}
                  max={100}
                  value={exPassingScore}
                  onChange={(e) => setExPassingScore(Math.max(75, Number(e.target.value)))}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Durée (m)</label>
                  <input
                    type="number"
                    min={0}
                    value={exDuration}
                    onChange={(e) => setExDuration(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1" title="0 = Illimité">
                    Tentatives (0=∞)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={exMaxAttempts}
                    onChange={(e) => setExMaxAttempts(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Questions ({exQuestionsDraft.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setExQuestionsDraft((prev) => [
                      ...prev,
                      {
                        prompt: '',
                        questionType: 'single_choice',
                        optionA: 'Option A',
                        optionB: 'Option B',
                        optionC: 'Option C',
                        correctAnswer: 'Option A',
                        explanation: '',
                        points: 10,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 font-semibold hover:bg-slate-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ajouter une question
                </button>
              </div>

              {exQuestionsDraft.map((qd, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">Question #{idx + 1}</span>
                    <div className="flex items-center gap-2">
                      <select
                        value={qd.questionType}
                        onChange={(e) => {
                          const qt = e.target.value as 'single_choice' | 'true_false' | 'short_answer';
                          setExQuestionsDraft((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    questionType: qt,
                                    correctAnswer: qt === 'true_false' ? 'Vrai' : row.optionA,
                                  }
                                : row
                            )
                          );
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                      >
                        <option value="single_choice">QCM (Choix unique)</option>
                        <option value="true_false">Vrai / Faux</option>
                        <option value="short_answer">Réponse courte</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={qd.points}
                        onChange={(e) =>
                          setExQuestionsDraft((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, points: Number(e.target.value) } : row
                            )
                          )
                        }
                        className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono"
                        title="Points"
                      />
                      {exQuestionsDraft.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExQuestionsDraft((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-rose-600 hover:underline"
                        >
                          Supprimer
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    required
                    value={qd.prompt}
                    onChange={(e) =>
                      setExQuestionsDraft((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, prompt: e.target.value } : row
                        )
                      )
                    }
                    placeholder={`Énoncé de la question #${idx + 1}...`}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                  />
                  {qd.questionType === 'single_choice' && (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        value={qd.optionA}
                        onChange={(e) =>
                          setExQuestionsDraft((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, optionA: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Option A"
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                      />
                      <input
                        value={qd.optionB}
                        onChange={(e) =>
                          setExQuestionsDraft((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, optionB: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Option B"
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                      />
                      <input
                        value={qd.optionC}
                        onChange={(e) =>
                          setExQuestionsDraft((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, optionC: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Option C (opt.)"
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                      />
                      <input
                        value={qd.correctAnswer}
                        onChange={(e) =>
                          setExQuestionsDraft((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, correctAnswer: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Bonne réponse exacte"
                        className="rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                      />
                    </div>
                  )}
                  {qd.questionType !== 'single_choice' && (
                    <input
                      value={qd.correctAnswer}
                      onChange={(e) =>
                        setExQuestionsDraft((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, correctAnswer: e.target.value } : row
                          )
                        )
                      }
                      placeholder={
                        qd.questionType === 'true_false' ? 'Vrai ou Faux' : 'Réponse exacte attendue'
                      }
                      className="w-full rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                    />
                  )}
                  <input
                    value={qd.explanation}
                    onChange={(e) =>
                      setExQuestionsDraft((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, explanation: e.target.value } : row
                        )
                      )
                    }
                    placeholder="Explication pédagogique affichée après validation (optionnel)"
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>

            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-5 py-2 font-semibold text-white hover:bg-blue-800"
            >
              Publier l’examen
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            {db.exams.map((ex) => {
              const crs = db.courses.find((c) => c.id === ex.courseId);
              const mod = ex.moduleId ? db.modules.find((m) => m.id === ex.moduleId) : undefined;
              return (
                <div
                  key={ex.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3 text-sm"
                >
                  <div>
                    <p className="font-semibold">
                      {ex.title}{' '}
                      <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
                        · {mod ? `Chapitre : ${mod.title}` : 'Examen Final'}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {crs?.title} · {ex.questions.length} question(s) ·{' '}
                      {ex.durationMinutes > 0 ? `${ex.durationMinutes} min` : 'Temps libre'} ·{' '}
                      {ex.maxAttempts <= 0 ? 'Tentatives illimitées' : `${ex.maxAttempts} tent. max`}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold">
                    Seuil {Math.max(75, ex.passingScore)}%
                  </span>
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

      {reviewCourseId && (() => {
        const crs = db.courses.find((c) => c.id === reviewCourseId);
        if (!crs) return null;
        return (
          <AdminCourseReviewModal
            course={crs}
            instructor={db.instructors.find((i) => i.id === crs.instructorId)}
            modules={db.modules}
            lessons={db.lessons}
            modalities={db.courseModalities.filter((m) => m.courseId === crs.id)}
            onReview={async (decision, note) => {
              const res = await reviewCourseSubmission(crs.id, decision, note);
              if (res.ok) {
                setFeedback({
                  ok: true,
                  text: `Formation « ${crs.title} » mise à jour : ${COURSE_STATUS_LABELS[decision]}.`,
                });
              }
              return res;
            }}
            onClose={() => setReviewCourseId(null)}
          />
        );
      })()}

      {modalityCourseId && (() => {
        const crs = db.courses.find((c) => c.id === modalityCourseId);
        if (!crs) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto" role="dialog" aria-modal="true">
            <div className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Modalités pédagogiques : {crs.title}
                  </h2>
                  <p className="text-slate-500 dark:text-slate-400">
                    Activez jusqu’à 4 modalités avec tarif personnalisé, capacité et lieu/horaire dédiés.
                  </p>
                </div>
                <button type="button" onClick={() => setModalityCourseId(null)} aria-label="Fermer" className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 max-h-[65vh] overflow-y-auto">
                {modalityDrafts.map((item, idx) => (
                  <div key={item.modalityCode} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {MODALITY_LABELS[item.modalityCode]}
                      </span>
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={item.isEnabled}
                          onChange={(e) =>
                            setModalityDrafts((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, isEnabled: e.target.checked } : row))
                            )
                          }
                        />
                        <span>Activée</span>
                      </label>
                    </div>
                    {item.isEnabled && (
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block font-medium mb-1">Tarif spécifique ({crs.currency})</label>
                          <input
                            type="number"
                            min={0}
                            placeholder={String(crs.pricePromo ?? crs.priceNormal)}
                            value={item.customPrice ?? ''}
                            onChange={(e) =>
                              setModalityDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, customPrice: e.target.value === '' ? undefined : Number(e.target.value) }
                                    : row
                                )
                              )
                            }
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Places max</label>
                          <input
                            type="number"
                            min={1}
                            value={item.maxSeats ?? crs.maxSeats}
                            onChange={(e) =>
                              setModalityDrafts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, maxSeats: Number(e.target.value) } : row
                                )
                              )
                            }
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Horaires / Rythme</label>
                          <input
                            value={item.scheduleSummary ?? ''}
                            onChange={(e) =>
                              setModalityDrafts((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, scheduleSummary: e.target.value } : row))
                              )
                            }
                            placeholder="Ex: Accès 24/7 ou Soir"
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Campus / Plateforme</label>
                          <input
                            value={item.venueDetails ?? ''}
                            onChange={(e) =>
                              setModalityDrafts((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, venueDetails: e.target.value } : row))
                              )
                            }
                            placeholder="Ex: Port-de-Paix / LMS"
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setModalityCourseId(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium">
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={savingModalities}
                  onClick={async () => {
                    setSavingModalities(true);
                    const res = await saveCourseModalities(crs.id, modalityDrafts);
                    setSavingModalities(false);
                    if (!res.ok) {
                      setFeedback({ ok: false, text: res.error ?? 'Erreur sauvegarde modalités.' });
                      return;
                    }
                    setModalityCourseId(null);
                    setFeedback({ ok: true, text: `Modalités enregistrées pour « ${crs.title} ».` });
                  }}
                  className="rounded-lg bg-blue-700 px-5 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {savingModalities ? 'Enregistrement...' : 'Enregistrer les modalités'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {installmentEnrollmentId && (() => {
        const enr = db.enrollments.find((e) => e.id === installmentEnrollmentId);
        const crs = enr ? db.courses.find((c) => c.id === enr.courseId) : undefined;
        const st = enr ? db.students.find((s) => s.id === enr.studentId) : undefined;
        if (!enr) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto" role="dialog" aria-modal="true">
            <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Échéancier de paiement
                  </h2>
                  <p className="text-slate-500 dark:text-slate-400">
                    {st ? `${st.firstName} ${st.lastName}` : enr.studentId} · {crs?.title ?? enr.courseId} · Total dû :{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatMoney(Math.max(0, enr.totalDue - enr.discountAmount - enr.scholarshipAmount), enr.currencySnapshot ?? crs?.currency)}
                    </span>
                  </p>
                </div>
                <button type="button" onClick={() => setInstallmentEnrollmentId(null)} aria-label="Fermer" className="p-1.5 text-slate-500">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                {installmentDrafts.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <span className="col-span-2 font-mono font-semibold">Tranche #{row.installmentNumber}</span>
                    <input
                      type="number"
                      min={0}
                      value={row.amountDue}
                      onChange={(e) =>
                        setInstallmentDrafts((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, amountDue: Number(e.target.value) } : r))
                        )
                      }
                      className="col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                    />
                    <input
                      type="date"
                      value={row.dueDate}
                      onChange={(e) =>
                        setInstallmentDrafts((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, dueDate: e.target.value } : r))
                        )
                      }
                      className="col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                    />
                    <select
                      value={row.status}
                      onChange={(e) =>
                        setInstallmentDrafts((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, status: e.target.value as InstallmentRecord['status'] } : r
                          )
                        )
                      }
                      className="col-span-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                    >
                      <option value="pending">En attente</option>
                      <option value="paid">Réglée</option>
                      <option value="overdue">En retard</option>
                      <option value="waived">Exonérée</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setInstallmentDrafts((prev) =>
                          prev
                            .filter((_, i) => i !== idx)
                            .map((r, i) => ({ ...r, installmentNumber: i + 1 }))
                        )
                      }
                      aria-label="Supprimer tranche"
                      className="col-span-1 text-rose-600 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setInstallmentDrafts((prev) => [
                      ...prev,
                      {
                        installmentNumber: prev.length + 1,
                        amountDue: 0,
                        dueDate: new Date().toISOString().slice(0, 10),
                        status: 'pending',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" /> Ajouter une tranche
                </button>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setInstallmentEnrollmentId(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium">
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={savingInstallments}
                    onClick={async () => {
                      setSavingInstallments(true);
                      const res = await saveInstallmentsForEnrollment(enr.id, installmentDrafts);
                      setSavingInstallments(false);
                      if (!res.ok) {
                        setFeedback({ ok: false, text: res.error ?? 'Échec de sauvegarde de l’échéancier.' });
                        return;
                      }
                      setInstallmentEnrollmentId(null);
                      setFeedback({ ok: true, text: 'Échéancier enregistré et synchronisé.' });
                    }}
                    className="rounded-lg bg-blue-700 px-5 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                  >
                    {savingInstallments ? 'Enregistrement...' : 'Enregistrer l’échéancier'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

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
