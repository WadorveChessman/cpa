import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Heart,
  HelpCircle,
  LayoutDashboard,
  Lock,
  Play,
  User,
} from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import {
  ATTENDANCE_LABELS,
  MODALITY_LABELS,
  computeCourseProgress,
  computeStudentAttendanceRate,
  formatMoney,
} from '../lib/domainRules';
import {
  buildAttemptCorrectionSummary,
  computeStudentCourseJourney,
  formatReadingDuration,
  getEffectivePassingScore,
  isFinalExam,
} from '../lib/pedagogicalEngine';
import { uploadAssetToBucket } from '../lib/storageService';
import type { PaymentMethodCode } from '../types/cpa';
import { getStatusTone, StatusText } from '../components/DesignSystem';
import { PrintableCertificateModal, PrintableReceiptModal } from '../components/PrintableDocuments';
import { AttemptCorrectionView } from '../components/AttemptCorrectionView';

type StudentTab =
  | 'overview'
  | 'courses'
  | 'sessions'
  | 'exams'
  | 'activity'
  | 'certificates'
  | 'payments'
  | 'favorites'
  | 'notifications'
  | 'support'
  | 'profile';

export const StudentPortalPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const {
    db,
    currentUser,
    currentStudent,
    submitPayment,
    markNotificationRead,
    submitContactMessage,
    updateStudentProfile,
  } = useCpa();

  const [activeTab, setActiveTab] = useState<StudentTab>('overview');
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);
  const [certModalId, setCertModalId] = useState<string | null>(null);

  // Déclaration de paiement
  const [payEnrollmentId, setPayEnrollmentId] = useState('');
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethodCode>('moncash');
  const [payRef, setPayRef] = useState('');
  const [payProofName, setPayProofName] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payFeedback, setPayFeedback] = useState<string | null>(null);

  // Assistance
  const [supportSubject, setSupportSubject] = useState('');
  const [supportBody, setSupportBody] = useState('');
  const [supportSent, setSupportSent] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);

  // Profil
  const [pFirst, setPFirst] = useState(currentStudent?.firstName ?? '');
  const [pLast, setPLast] = useState(currentStudent?.lastName ?? '');
  const [pPhone, setPPhone] = useState(currentStudent?.phone ?? '');
  const [pAddr, setPAddr] = useState(currentStudent?.address ?? '');
  const [pCity, setPCity] = useState(currentStudent?.city ?? '');
  const [pPass, setPPass] = useState('');
  const [profileSaved, setProfileSaved] = useState<string | null>(null);

  const studentEnrollments = useMemo(
    () => (currentStudent ? db.enrollments.filter((e) => e.studentId === currentStudent.id) : []),
    [currentStudent, db.enrollments]
  );

  const studentPayments = useMemo(
    () => (currentStudent ? db.payments.filter((p) => p.studentId === currentStudent.id) : []),
    [currentStudent, db.payments]
  );

  const studentCertificates = useMemo(
    () => (currentStudent ? db.certificates.filter((c) => c.studentId === currentStudent.id) : []),
    [currentStudent, db.certificates]
  );

  const studentAttempts = useMemo(
    () => (currentStudent ? db.examAttempts.filter((a) => a.studentId === currentStudent.id) : []),
    [currentStudent, db.examAttempts]
  );

  const studentNotifs = useMemo(
    () =>
      db.notifications.filter(
        (n) =>
          n.recipientUserId === currentUser?.id ||
          n.recipientRole === 'student' ||
          n.recipientRole === 'all'
      ),
    [db.notifications, currentUser?.id]
  );

  const studentCourseIds = useMemo(
    () => new Set(studentEnrollments.map((e) => e.courseId)),
    [studentEnrollments]
  );
  const studentSessionIds = useMemo(
    () => new Set(studentEnrollments.map((e) => e.sessionId).filter((id): id is string => Boolean(id))),
    [studentEnrollments]
  );

  const studentAnnouncements = useMemo(
    () =>
      db.announcements.filter(
        (a) =>
          a.isPublished &&
          (a.targetAudience === 'all' ||
            a.targetAudience === 'students' ||
            (a.targetAudience === 'course' && a.courseId && studentCourseIds.has(a.courseId)) ||
            (a.targetAudience === 'session' && a.sessionId && studentSessionIds.has(a.sessionId)))
      ),
    [db.announcements, studentCourseIds, studentSessionIds]
  );

  const studentSessions = useMemo(
    () =>
      db.courseSessions.filter(
        (s) => studentSessionIds.has(s.id) || (studentCourseIds.has(s.courseId) && s.modalityCode !== 'online_video' && s.modalityCode !== 'online_text')
      ),
    [db.courseSessions, studentSessionIds, studentCourseIds]
  );

  const studentAttendanceLogs = useMemo(
    () => (currentStudent ? db.studentAttendance.filter((a) => a.studentId === currentStudent.id) : []),
    [currentStudent, db.studentAttendance]
  );
  const attendanceStats = useMemo(
    () => computeStudentAttendanceRate(studentAttendanceLogs),
    [studentAttendanceLogs]
  );

  const studentInstallments = useMemo(() => {
    const enrIds = new Set(studentEnrollments.map((e) => e.id));
    return db.installments.filter((inst) => enrIds.has(inst.enrollmentId));
  }, [db.installments, studentEnrollments]);

  const [selectedCorrectionAttemptId, setSelectedCorrectionAttemptId] = useState<string | null>(null);

  const studentJourneys = useMemo(() => {
    if (!currentStudent) return [];
    return studentEnrollments
      .map((enr) => {
        const crs = db.courses.find((c) => c.id === enr.courseId);
        if (!crs) return null;
        return {
          enrollment: enr,
          journey: computeStudentCourseJourney({
            course: crs,
            studentId: currentStudent.id,
            modules: db.modules,
            lessons: db.lessons,
            progressRecords: db.lessonProgress,
            exams: db.exams,
            attempts: db.examAttempts,
            certificates: db.certificates,
            enrollment: enr,
          }),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [
    currentStudent,
    studentEnrollments,
    db.courses,
    db.modules,
    db.lessons,
    db.lessonProgress,
    db.exams,
    db.examAttempts,
    db.certificates,
  ]);

  const studentAggregatedStats = useMemo(() => {
    const totalChapters = studentJourneys.reduce((s, item) => s + item.journey.totalChapters, 0);
    const validatedChapters = studentJourneys.reduce(
      (s, item) => s + item.journey.validatedChapters,
      0
    );
    const totalReadingMinutes = studentJourneys.reduce(
      (s, item) => s + item.journey.totalReadingMinutes,
      0
    );
    const graded = studentAttempts.filter((a) => a.status === 'graded');
    const examAvg =
      graded.length === 0
        ? null
        : Math.round((graded.reduce((s, a) => s + a.percentage, 0) / graded.length) * 10) / 10;
    const bestExamScore =
      graded.length === 0 ? null : Math.max(...graded.map((a) => a.percentage));
    const passedExamsCount = graded.filter((a) => a.passed).length;

    const overallPct =
      studentJourneys.length === 0
        ? 0
        : Math.round(
            studentJourneys.reduce((s, item) => s + item.journey.chapterCompletionPercent, 0) /
              studentJourneys.length
          );

    return {
      totalChapters,
      validatedChapters,
      totalReadingMinutes,
      examAvg,
      bestExamScore,
      passedExamsCount,
      overallPct,
    };
  }, [studentJourneys, studentAttempts]);

  const overallProgress = studentAggregatedStats.overallPct;

  if (!currentUser || !currentStudent) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">Espace Étudiant protégé</h1>
        <p className="text-sm text-slate-600">
          Connectez-vous avec votre compte étudiant ou créez un dossier pour accéder à vos cours.
        </p>
        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/connexion')}
            className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Se connecter
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/inscription')}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-800"
          >
            S’inscrire
          </button>
        </div>
      </div>
    );
  }

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEnr =
      studentEnrollments.find((en) => en.id === payEnrollmentId) ?? studentEnrollments[0];
    if (!targetEnr) return;
    setPaySubmitting(true);
    setPayFeedback(null);
    const res = await submitPayment({
      studentId: currentStudent.id,
      courseId: targetEnr.courseId,
      enrollmentId: targetEnr.id,
      amount: payAmount,
      paymentMethodCode: payMethod,
      transactionRef: payRef,
      paymentKind: targetEnr.totalPaid > 0 ? 'installment' : 'tuition',
      proofName: payProofName || undefined,
    });
    setPaySubmitting(false);
    if (res.ok) {
      setPayFeedback('Déclaration de paiement enregistrée (En attente de validation administrative).');
      setPayRef('');
      setPayProofName('');
      setPayAmount(0);
    } else {
      setPayFeedback(res.error ?? 'Erreur lors de l’envoi du paiement.');
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await updateStudentProfile({
      firstName: pFirst,
      lastName: pLast,
      phone: pPhone,
      address: pAddr,
      city: pCity,
      newPassword: pPass || undefined,
    });
    setProfileSaved(res.ok ? 'Profil mis à jour.' : res.error ?? 'Erreur.');
    setPPass('');
  };

  const receiptPayment = receiptPaymentId
    ? db.payments.find((p) => p.id === receiptPaymentId)
    : undefined;
  const certPreview = certModalId
    ? db.certificates.find((c) => c.id === certModalId)
    : undefined;

  const tabs: { id: StudentTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Mon espace d’apprentissage', icon: LayoutDashboard },
    { id: 'courses', label: 'Mes formations', icon: BookOpen },
    { id: 'sessions', label: 'Séances & Présences', icon: Calendar },
    { id: 'exams', label: 'Examens, notes & corrections', icon: FileText },
    { id: 'activity', label: 'Mon activité', icon: Activity },
    { id: 'certificates', label: 'Certificats', icon: Award },
    { id: 'payments', label: 'Paiements & Reçus', icon: CreditCard },
    { id: 'favorites', label: 'Favoris & Souhaits', icon: Heart },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'support', label: 'Assistance', icon: HelpCircle },
    { id: 'profile', label: 'Mon profil', icon: User },
  ];

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* En-tête étudiant */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-slate-900 text-white font-display font-bold flex items-center justify-center text-base shrink-0">
            {currentStudent.firstName[0]}
            {currentStudent.lastName[0]}
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Bienvenue, {currentStudent.firstName} {currentStudent.lastName}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
              <span className="font-mono font-semibold text-blue-700">{currentStudent.studentCode}</span>
              <span aria-hidden="true">·</span>
              <StatusText status={currentStudent.status} tone={getStatusTone(currentStudent.status)} />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/formations')}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 self-start sm:self-auto"
        >
          Explorer d’autres formations
        </button>
      </div>

      {/* Navigation par onglets */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Progression globale</p>
              <p className="font-mono text-2xl font-bold text-blue-700 mt-1 tabular-nums">
                {overallProgress}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Chapitres validés</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {studentAggregatedStats.validatedChapters} / {studentAggregatedStats.totalChapters}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Moyenne aux examens</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {studentAggregatedStats.examAvg !== null ? `${studentAggregatedStats.examAvg}%` : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Temps total de lecture</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {formatReadingDuration(studentAggregatedStats.totalReadingMinutes)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 col-span-2 lg:col-span-1">
              <p className="text-xs text-slate-500">Certificats obtenus</p>
              <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {studentCertificates.filter((c) => c.status === 'valid').length}
              </p>
            </div>
          </div>

          {/* Tableau détaillé chapitre par chapitre par formation */}
          {studentJourneys.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
              Aucune formation inscrite pour le moment.
            </div>
          ) : (
            studentJourneys.map(({ enrollment: enr, journey }) => (
              <div
                key={enr.id}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        {journey.course.title}
                      </h2>
                      <span
                        className={`text-xs font-semibold ${
                          journey.admissionLabel === 'Admis'
                            ? 'text-emerald-700'
                            : journey.admissionLabel === 'Ajourné / À reprendre'
                              ? 'text-rose-700'
                              : 'text-blue-700'
                        }`}
                      >
                        · {journey.admissionLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {journey.validatedChapters}/{journey.totalChapters} chapitres validés ({journey.chapterCompletionPercent}%) · Temps de lecture :{' '}
                      <strong className="text-slate-700">
                        {formatReadingDuration(journey.totalReadingMinutes)}
                      </strong>
                    </p>
                  </div>

                  {enr.accessGranted ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(`/lms/${journey.course.slug}`)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Ouvrir la formation
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab('payments')}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 whitespace-nowrap"
                    >
                      Régler / Valider l’accès
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-4">Chapitre</th>
                        <th className="py-2 pr-4">Leçons</th>
                        <th className="py-2 pr-4">Temps lecture</th>
                        <th className="py-2 pr-4">Statut</th>
                        <th className="py-2 pr-4">Score examen</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {journey.chapters.map((ch) => {
                        const actionLabel = !ch.unlocked
                          ? 'Verrouillé'
                          : ch.status === 'Examen échoué'
                            ? 'Reprendre l’examen'
                            : ch.status === 'Examen à passer'
                              ? 'Passer l’examen'
                              : ch.status === 'En cours de lecture'
                                ? 'Continuer'
                                : ch.status === 'Chapitre validé'
                                  ? 'Revoir'
                                  : 'Lire';

                        return (
                          <tr key={ch.module.id}>
                            <td className="py-3 pr-4 font-semibold text-slate-900">
                              Chapitre {ch.chapterNumber} : {ch.module.title}
                            </td>
                            <td className="py-3 pr-4 font-mono text-slate-600">
                              {ch.lessonsCompleted}/{ch.lessonsTotal}
                            </td>
                            <td className="py-3 pr-4 font-mono text-slate-600">
                              {formatReadingDuration(ch.readingMinutes)}
                            </td>
                            <td className="py-3 pr-4">
                              <span
                                className={`font-semibold ${
                                  ch.status === 'Chapitre validé'
                                    ? 'text-emerald-700'
                                    : ch.status === 'Examen échoué'
                                      ? 'text-rose-700'
                                      : ch.status === 'Chapitre verrouillé'
                                        ? 'text-amber-700'
                                        : 'text-blue-700'
                                }`}
                              >
                                {ch.status}
                              </span>
                            </td>
                            <td className="py-3 pr-4 font-mono text-slate-700">
                              {ch.chapterExam
                                ? ch.bestScore !== null
                                  ? `${ch.bestScore}% (${ch.attemptsCount} tent.)`
                                  : 'Non passé'
                                : 'Sans examen'}
                            </td>
                            <td className="py-3 text-right">
                              {enr.accessGranted && ch.unlocked ? (
                                <button
                                  type="button"
                                  onClick={() => onNavigate(`/lms/${journey.course.slug}`)}
                                  className="font-semibold text-blue-700 hover:underline"
                                >
                                  {actionLabel}
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-slate-400">
                                  <Lock className="w-3 h-3" /> Verrouillé
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {journey.finalExam && (
                        <tr className="bg-slate-50/70">
                          <td className="py-3 pr-4 font-bold text-slate-900">
                            Examen Final : {journey.finalExam.title}
                          </td>
                          <td className="py-3 pr-4 font-mono text-slate-500">
                            Seuil {getEffectivePassingScore(journey.finalExam)}%
                          </td>
                          <td className="py-3 pr-4 font-mono text-slate-500">—</td>
                          <td className="py-3 pr-4 font-semibold text-slate-800">
                            {journey.finalExamStatus}
                          </td>
                          <td className="py-3 pr-4 font-mono text-slate-700">
                            {journey.finalExamBestScore !== null
                              ? `${journey.finalExamBestScore}% (${journey.finalExamAttemptsCount} tent.)`
                              : 'Non passé'}
                          </td>
                          <td className="py-3 text-right">
                            {enr.accessGranted && journey.finalExamUnlocked ? (
                              <button
                                type="button"
                                onClick={() => onNavigate(`/lms/${journey.course.slug}`)}
                                className="font-semibold text-blue-700 hover:underline"
                              >
                                {journey.finalExamPassed
                                  ? 'Consulter'
                                  : journey.finalExamStatus === 'Échoué'
                                    ? 'Reprendre'
                                    : 'Passer'}
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-400">
                                <Lock className="w-3 h-3" /> Verrouillé
                              </span>
                            )}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">Dernières notifications</h2>
            {studentNotifs.length === 0 ? (
              <p className="text-xs text-slate-500">Aucune notification récente.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {studentNotifs.slice(0, 5).map((n) => (
                  <div key={n.id} className="py-3 text-xs space-y-1">
                    <p className="font-semibold text-slate-900">{n.title}</p>
                    <p className="text-slate-600">{n.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'courses' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {studentEnrollments.map((enr) => {
            const course = db.courses.find((c) => c.id === enr.courseId);
            if (!course) return null;
            const prog = computeCourseProgress({
              courseId: course.id,
              studentId: currentStudent.id,
              modules: db.modules,
              lessons: db.lessons,
              progressRecords: db.lessonProgress,
              exams: db.exams,
              attempts: db.examAttempts,
            });
            const netDue = Math.max(0, enr.totalDue - enr.discountAmount - enr.scholarshipAmount);
            const balance = Math.max(0, netDue - enr.totalPaid);
            const sess = enr.sessionId ? db.courseSessions.find((s) => s.id === enr.sessionId) : undefined;
            const ent = db.learningEntitlements.find((e) => e.enrollmentId === enr.id);
            const hasAccess = Boolean(ent?.isActive) || enr.accessGranted;

            return (
              <div key={enr.id} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">{course.title}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {course.durationLabel} · {enr.chosenModality ? MODALITY_LABELS[enr.chosenModality] : course.modality}
                    </p>
                    {sess && (
                      <p className="text-xs text-blue-700 mt-0.5">
                        Cohorte : {sess.title} · {sess.scheduleText}
                      </p>
                    )}
                  </div>
                  <StatusText status={enr.status} tone={getStatusTone(enr.status)} />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Avancement LMS</span>
                    <span className="font-mono font-semibold">{prog.percentage}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-blue-700" style={{ width: `${prog.percentage}%` }} />
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 text-xs space-y-1">
                  <div className="flex justify-between text-slate-600">
                    <span>Tarif garanti à l’inscription</span>
                    <span className="font-mono font-medium">
                      {formatMoney(netDue, enr.currencySnapshot ?? course.currency)}
                    </span>
                  </div>
                  {typeof enr.priceSnapshotNormal === 'number' && (
                    <div className="flex justify-between text-slate-500">
                      <span>Base scolarité figée</span>
                      <span className="font-mono">
                        {formatMoney(
                          enr.priceSnapshotPromo ?? enr.priceSnapshotNormal,
                          enr.currencySnapshot ?? course.currency
                        )}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Déjà réglé</span>
                    <span className="font-mono text-emerald-700 font-medium">
                      {formatMoney(enr.totalPaid, enr.currencySnapshot ?? course.currency)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <span>
                    Solde restant :{' '}
                    <strong className="font-mono">
                      {formatMoney(balance, enr.currencySnapshot ?? course.currency)}
                    </strong>
                  </span>
                  {hasAccess ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(`/lms/${course.slug}`)}
                      className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Ouvrir le lecteur de cours
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPayEnrollmentId(enr.id);
                        setPayAmount(balance);
                        setActiveTab('payments');
                      }}
                      className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
                    >
                      Déclarer un paiement
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'sessions' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Taux d’assiduité</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {attendanceStats.attendanceRate}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Présences</p>
              <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {attendanceStats.presentCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Retards / Excusés</p>
              <p className="font-mono text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                {attendanceStats.lateCount + attendanceStats.excusedCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Absences</p>
              <p className="font-mono text-2xl font-bold text-rose-700 mt-1 tabular-nums">
                {attendanceStats.absentCount}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">Mes séances planifiées</h2>
            {studentSessions.length === 0 ? (
              <p className="text-sm text-slate-500">Aucune séance présentielle ou hybride planifiée pour vos formations.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {studentSessions.map((sess) => {
                  const crs = db.courses.find((c) => c.id === sess.courseId);
                  const inst = db.instructors.find((i) => i.id === (sess.instructorId || crs?.instructorId));
                  return (
                    <div key={sess.id} className="rounded-lg border border-slate-200 p-4 space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="font-mono text-blue-700">{sess.code}</span>
                        <StatusText status={sess.status} tone={getStatusTone(sess.status)} />
                      </div>
                      <p className="font-display text-sm font-bold text-slate-900">{sess.title}</p>
                      <p className="text-slate-600">{crs?.title}</p>
                      <p className="text-slate-500">Horaires : {sess.scheduleText}</p>
                      <p className="text-slate-500">
                        Lieu : {sess.campusLocation} {sess.roomName ? `· Salle ${sess.roomName}` : ''}
                      </p>
                      <p className="text-slate-500">Formateur : {inst?.fullName || 'Équipe CPA'}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">Historique de présence</h2>
            {studentAttendanceLogs.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun pointage de présence enregistré pour le moment.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Formation</th>
                      <th className="py-2 pr-4">Statut</th>
                      <th className="py-2">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentAttendanceLogs.map((att) => {
                      const crs = db.courses.find((c) => c.id === att.courseId);
                      return (
                        <tr key={att.id}>
                          <td className="py-2.5 pr-4 font-mono">{att.attendanceDate}</td>
                          <td className="py-2.5 pr-4 font-medium">{crs?.title || 'Formation'}</td>
                          <td className="py-2.5 pr-4">
                            <StatusText
                              status={ATTENDANCE_LABELS[att.status] || att.status}
                              tone={getStatusTone(att.status)}
                            />
                          </td>
                          <td className="py-2.5 text-slate-500">{att.notes || '—'}</td>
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

      {activeTab === 'exams' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Moyenne générale</p>
              <p className="font-mono text-2xl font-bold text-blue-700 mt-1 tabular-nums">
                {studentAggregatedStats.examAvg !== null ? `${studentAggregatedStats.examAvg}%` : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Meilleur score</p>
              <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {studentAggregatedStats.bestExamScore !== null
                  ? `${studentAggregatedStats.bestExamScore}%`
                  : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Examens réussis (≥ 75%)</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {studentAggregatedStats.passedExamsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Tentatives enregistrées</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {studentAttempts.length}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Examens, notes &amp; corrections détaillées
            </h2>
            {studentAttempts.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun examen passé pour le moment.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2.5 pr-4">Formation / Examen</th>
                      <th className="py-2.5 pr-4">Type</th>
                      <th className="py-2.5 pr-4">Tentative</th>
                      <th className="py-2.5 pr-4">Statut</th>
                      <th className="py-2.5 pr-4 text-right">Note</th>
                      <th className="py-2.5 text-right">Corrigé</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentAttempts
                      .slice()
                      .sort((a, b) =>
                        (b.submittedAt || b.startedAt).localeCompare(a.submittedAt || a.startedAt)
                      )
                      .map((att) => {
                        const ex = db.exams.find((e) => e.id === att.examId);
                        const crs = db.courses.find((c) => c.id === att.courseId);
                        const canReview =
                          Boolean(ex && att.submittedAt) &&
                          (ex?.resultsPublished !== false || att.status === 'graded');
                        return (
                          <tr key={att.id}>
                            <td className="py-3 pr-4">
                              <p className="font-semibold text-slate-900">{ex?.title ?? 'Examen'}</p>
                              <p className="text-xs text-slate-500">{crs?.title}</p>
                            </td>
                            <td className="py-3 pr-4 text-xs text-slate-600">
                              {ex && isFinalExam(ex) ? 'Examen Final' : 'Examen de chapitre'}
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs">
                              #{att.attemptNumber} ·{' '}
                              {new Date(att.submittedAt || att.startedAt).toLocaleDateString('fr-FR')}
                            </td>
                            <td className="py-3 pr-4">
                              <StatusText
                                status={
                                  att.status === 'graded'
                                    ? att.passed
                                      ? 'Réussi'
                                      : 'Échoué'
                                    : 'Correction en attente'
                                }
                                tone={
                                  att.status === 'graded'
                                    ? att.passed
                                      ? 'success'
                                      : 'danger'
                                    : 'warning'
                                }
                              />
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              {att.scoreObtained}/{att.scoreMax} ({att.percentage}%)
                            </td>
                            <td className="py-3 text-right">
                              {canReview ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedCorrectionAttemptId(att.id)}
                                  className="text-xs font-semibold text-blue-700 hover:underline"
                                >
                                  Voir la correction
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400">En attente</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {selectedCorrectionAttemptId &&
            (() => {
              const targetAttempt = studentAttempts.find(
                (a) => a.id === selectedCorrectionAttemptId && Boolean(a.submittedAt)
              );
              const targetExam = targetAttempt
                ? db.exams.find((e) => e.id === targetAttempt.examId)
                : undefined;
              if (!targetAttempt || !targetExam) return null;
              const summary = buildAttemptCorrectionSummary(targetExam, targetAttempt);
              return (
                <AttemptCorrectionView
                  summary={summary}
                  onClose={() => setSelectedCorrectionAttemptId(null)}
                />
              );
            })()}
        </div>
      )}

      {activeTab === 'activity' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-blue-700" />
                Temps total de lecture active
              </p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1">
                {formatReadingDuration(studentAggregatedStats.totalReadingMinutes)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Leçons suivies / complétées</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1">
                {
                  db.lessonProgress.filter(
                    (p) => p.studentId === currentStudent.id && p.isCompleted
                  ).length
                }
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Évaluations soumises</p>
              <p className="font-mono text-2xl font-bold text-slate-900 mt-1">
                {studentAttempts.length}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Temps de lecture par chapitre
            </h2>
            {studentJourneys.length === 0 ? (
              <p className="text-sm text-slate-500">Aucune activité de lecture enregistrée.</p>
            ) : (
              <div className="space-y-4">
                {studentJourneys.map(({ journey }) => (
                  <div key={journey.course.id} className="space-y-2">
                    <p className="text-xs font-bold text-slate-800">
                      {journey.course.title} — Total :{' '}
                      {formatReadingDuration(journey.totalReadingMinutes)}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {journey.chapters.map((ch) => (
                        <div
                          key={ch.module.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              Ch. {ch.chapterNumber} · {ch.module.title}
                            </p>
                            <p className="text-[11px] text-slate-500">{ch.status}</p>
                          </div>
                          <span className="font-mono font-bold text-blue-700 shrink-0">
                            {formatReadingDuration(ch.readingMinutes)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Journal détaillé d’apprentissage
            </h2>
            {(() => {
              const myProgressLogs = db.lessonProgress
                .filter((p) => p.studentId === currentStudent.id)
                .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

              if (myProgressLogs.length === 0 && studentAttempts.length === 0) {
                return (
                  <p className="text-sm text-slate-500">
                    Aucune session enregistrée pour l’instant.
                  </p>
                );
              }

              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-4">Dernière activité</th>
                        <th className="py-2 pr-4">Formation</th>
                        <th className="py-2 pr-4">Leçon</th>
                        <th className="py-2 pr-4">Temps actif</th>
                        <th className="py-2">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {myProgressLogs.map((lp) => {
                        const crs = db.courses.find((c) => c.id === lp.courseId);
                        const les = db.lessons.find((l) => l.id === lp.lessonId);
                        return (
                          <tr key={lp.id}>
                            <td className="py-2.5 pr-4 font-mono text-slate-500">
                              {lp.updatedAt
                                ? new Date(lp.updatedAt).toLocaleString('fr-FR')
                                : '—'}
                            </td>
                            <td className="py-2.5 pr-4 font-medium text-slate-900">
                              {crs?.title || 'Formation'}
                            </td>
                            <td className="py-2.5 pr-4 text-slate-700">
                              {les?.title || 'Leçon'}
                            </td>
                            <td className="py-2.5 pr-4 font-mono font-semibold text-blue-700">
                              {formatReadingDuration(lp.timeSpentMinutes)}
                            </td>
                            <td className="py-2.5">
                              <StatusText
                                status={lp.isCompleted ? 'Terminée' : 'En lecture'}
                                tone={lp.isCompleted ? 'success' : 'warning'}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {activeTab === 'certificates' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Mes certificats obtenus
            </h2>
            {studentCertificates.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p>
                  Vous devez réussir l’examen final avec au moins 75% et valider tous les chapitres pour obtenir votre certificat.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {studentCertificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="rounded-lg border border-slate-200 p-5 flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="font-mono text-xs text-blue-700 font-semibold">
                        {cert.certificateNumber} · ADMIS
                      </p>
                      <h3 className="font-display text-base font-bold text-slate-900 mt-1">
                        {cert.courseTitle}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Délivré le {new Date(cert.issuedAt).toLocaleDateString('fr-FR')} · Score final :{' '}
                        {cert.finalScore}%
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCertModalId(cert.id)}
                      className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                    >
                      Ouvrir / PDF
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {studentJourneys.some((item) => !item.journey.certificate) && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Suivi d’éligibilité au certificat par formation
              </h3>
              <div className="space-y-3">
                {studentJourneys
                  .filter((item) => !item.journey.certificate)
                  .map(({ journey }) => (
                    <div
                      key={journey.course.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1">
                        <p className="font-bold text-slate-900">{journey.course.title}</p>
                        <p className="text-slate-600">
                          Vous devez réussir l’examen final avec au moins 75% et valider tous les chapitres pour obtenir votre certificat.
                        </p>
                        <p className="font-mono text-slate-500">
                          Chapitres validés : {journey.validatedChapters}/{journey.totalChapters} ·
                          Examen final : {journey.finalExamStatus}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/lms/${journey.course.slug}`)}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        Continuer la formation
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'payments' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Historique des paiements</h2>
              {studentPayments.length === 0 ? (
                <p className="text-sm text-slate-500">Aucun paiement enregistré.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2 pr-3">Référence</th>
                        <th className="py-2 pr-3">Mode</th>
                        <th className="py-2 pr-3">Statut</th>
                        <th className="py-2 pr-3 text-right">Montant</th>
                        <th className="py-2 text-right">Reçu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {studentPayments.map((pay) => (
                        <tr key={pay.id}>
                          <td className="py-3 pr-3 font-mono text-xs">{pay.reference}</td>
                          <td className="py-3 pr-3 uppercase font-mono text-xs">{pay.paymentMethodCode}</td>
                          <td className="py-3 pr-3">
                            <StatusText status={pay.status} tone={getStatusTone(pay.status)} />
                          </td>
                          <td className="py-3 pr-3 text-right font-mono tabular-nums">
                            {formatMoney(pay.amount, pay.currency)}
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setReceiptPaymentId(pay.id)}
                              className="text-xs font-semibold text-blue-700 hover:underline"
                            >
                              Reçu PDF
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {studentInstallments.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h3 className="text-sm font-bold text-slate-900">Échéancier des tranches</h3>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
                    {studentInstallments.map((inst) => (
                      <div key={inst.id} className="flex items-center justify-between px-3 py-2">
                        <span>
                          Tranche #{inst.installmentNumber} · Échéance {inst.dueDate}
                        </span>
                        <div className="flex items-center gap-3">
                          <span className="font-mono tabular-nums">
                            {formatMoney(inst.amountDue, db.siteSettings.defaultCurrency)}
                          </span>
                          <StatusText status={inst.status} tone={getStatusTone(inst.status)} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handlePaymentSubmit} className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Déclarer un paiement</h2>
              {payFeedback && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                  {payFeedback}
                </div>
              )}
              <div>
                <label htmlFor="sp-enr" className="block text-xs font-medium text-slate-700 mb-1">Formation</label>
                <select
                  id="sp-enr"
                  value={payEnrollmentId || studentEnrollments[0]?.id || ''}
                  onChange={(e) => setPayEnrollmentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {studentEnrollments.map((enr) => {
                    const crs = db.courses.find((c) => c.id === enr.courseId);
                    return (
                      <option key={enr.id} value={enr.id}>
                        {crs?.title ?? enr.courseId}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label htmlFor="sp-method" className="block text-xs font-medium text-slate-700 mb-1">Moyen de paiement</label>
                <select
                  id="sp-method"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethodCode)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {db.paymentMethods
                    .filter((m) => m.isEnabled)
                    .map((m) => (
                      <option key={m.code} value={m.code}>
                        {m.name} — {m.accountNumber}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label htmlFor="sp-amount" className="block text-xs font-medium text-slate-700 mb-1">Montant versé</label>
                <input
                  id="sp-amount"
                  type="number"
                  required
                  min={1}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="sp-ref" className="block text-xs font-medium text-slate-700 mb-1">Référence de transaction / Bordereau</label>
                <input
                  id="sp-ref"
                  required
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Ex : MC-948201"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="sp-proof" className="block text-xs font-medium text-slate-700 mb-1">Preuve / Reçu (facultatif)</label>
                <input
                  id="sp-proof"
                  type="file"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploadingProof(true);
                    const up = await uploadAssetToBucket({
                      bucket: 'student-documents',
                      file,
                      folder: currentStudent.id,
                    });
                    setUploadingProof(false);
                    setPayProofName(up.ok && up.storagePath ? up.storagePath : file.name);
                  }}
                  className="w-full text-xs text-slate-600"
                />
                {uploadingProof && <p className="text-[11px] text-blue-700 mt-1">Envoi du justificatif...</p>}
              </div>
              <button
                type="submit"
                disabled={paySubmitting || uploadingProof}
                className="w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {paySubmitting ? 'Enregistrement...' : 'Soumettre pour validation'}
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'favorites' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Favoris &amp; Liste de souhaits</h2>
          {currentStudent.favorites.length === 0 && currentStudent.wishlist.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune formation enregistrée en favori ou souhait.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from(new Set([...currentStudent.favorites, ...currentStudent.wishlist])).map((cid) => {
                const c = db.courses.find((x) => x.id === cid);
                if (!c) return null;
                return (
                  <div key={c.id} className="rounded-lg border border-slate-200 p-4 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-sm text-slate-900">{c.title}</p>
                      <p className="text-xs text-slate-500">{c.durationLabel} · {c.modality}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/formations/${c.slug}`)}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Consulter
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'notifications' && (
        <div className="space-y-6">
          {studentAnnouncements.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="font-display text-lg font-bold text-slate-900">Annonces officielles</h2>
              {studentAnnouncements.map((ann) => (
                <div key={ann.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                  <p className="font-bold text-slate-900">{ann.title}</p>
                  <p className="text-slate-600 mt-1 whitespace-pre-line">{ann.content}</p>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900">Centre de notifications</h2>
            {notifError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {notifError}
              </div>
            )}
            {studentNotifs.map((n) => (
              <div key={n.id} className="rounded-lg border border-slate-200 p-4 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="text-xs text-slate-600 mt-1">{n.body}</p>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={async () => {
                      setNotifError(null);
                      const res = await markNotificationRead(n.id);
                      if (!res.ok) setNotifError(res.error ?? 'Impossible de marquer comme lu.');
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Marquer lu
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'support' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSupportSubmitting(true);
            setSupportError(null);
            setSupportSent(false);
            const res = await submitContactMessage({
              senderName: `${currentStudent.firstName} ${currentStudent.lastName}`,
              senderEmail: currentStudent.email,
              subject: supportSubject,
              message: supportBody,
            });
            setSupportSubmitting(false);
            if (!res.ok) {
              setSupportError(res.error ?? 'Impossible d’envoyer le message.');
              return;
            }
            setSupportSent(true);
            setSupportSubject('');
            setSupportBody('');
          }}
          className="rounded-xl border border-slate-200 bg-white p-6 max-w-2xl space-y-4"
        >
          <h2 className="font-display text-lg font-bold text-slate-900">Contacter un formateur ou l’assistance</h2>
          {supportError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {supportError}
            </div>
          )}
          {supportSent && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              Message envoyé à l’administration et à votre équipe pédagogique.
            </div>
          )}
          <div>
            <label htmlFor="sup-subj" className="block text-xs font-medium text-slate-700 mb-1">Objet</label>
            <input
              id="sup-subj"
              required
              value={supportSubject}
              onChange={(e) => setSupportSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="sup-body" className="block text-xs font-medium text-slate-700 mb-1">Message</label>
            <textarea
              id="sup-body"
              required
              rows={4}
              value={supportBody}
              onChange={(e) => setSupportBody(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={supportSubmitting}
            className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {supportSubmitting ? 'Envoi...' : 'Envoyer la demande'}
          </button>
        </form>
      )}

      {activeTab === 'profile' && (
        <form onSubmit={handleProfileSave} className="rounded-xl border border-slate-200 bg-white p-6 max-w-2xl space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Mon profil personnel</h2>
          {profileSaved && (
            <p className="text-xs text-emerald-700 font-medium">{profileSaved}</p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prénom</label>
              <input value={pFirst} onChange={(e) => setPFirst(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nom</label>
              <input value={pLast} onChange={(e) => setPLast(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone</label>
              <input value={pPhone} onChange={(e) => setPPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ville</label>
              <input value={pCity} onChange={(e) => setPCity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Adresse</label>
              <input value={pAddr} onChange={(e) => setPAddr(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Nouveau mot de passe (optionnel)</label>
              <input type="password" value={pPass} onChange={(e) => setPPass(e.target.value)} placeholder="Laisser vide pour conserver l’actuel" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <button type="submit" className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
            Enregistrer les modifications
          </button>
        </form>
      )}

      {receiptPayment && (
        <PrintableReceiptModal
          payment={receiptPayment}
          student={currentStudent}
          course={db.courses.find((c) => c.id === receiptPayment.courseId)}
          settings={db.siteSettings}
          onClose={() => setReceiptPaymentId(null)}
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
