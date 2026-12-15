import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  FileCheck2,
  Film,
  LayoutDashboard,
  Menu,
  PenTool,
  Send,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useCpa } from '../lib/cpaStore';
import {
  COURSE_STATUS_LABELS,
  MODALITY_LABELS,
  computeCourseProgress,
  computeStudentAttendanceRate,
} from '../lib/domainRules';
import { StatusText, getStatusTone } from '../components/DesignSystem';
import { InstructorCourseEditor } from './instructor/InstructorCourseEditor';
import { InstructorMediaLibrary } from './instructor/InstructorMediaLibrary';
import { InstructorExamsAndGrading } from './instructor/InstructorExamsAndGrading';
import { InstructorAttendanceAndCalendar } from './instructor/InstructorAttendanceAndCalendar';
import { InstructorStudentPreviewModal } from './instructor/InstructorStudentPreviewModal';

type InstructorSection =
  | 'dashboard'
  | 'courses'
  | 'editor'
  | 'media'
  | 'exams'
  | 'grading'
  | 'students'
  | 'calendar'
  | 'attendance'
  | 'notifications'
  | 'profile';

export const InstructorPortalPage: React.FC<{ onNavigate: (path: string) => void }> = ({
  onNavigate,
}) => {
  const {
    db,
    currentUser,
    currentInstructor,
    saveCourse,
    submitCourseForReview,
    saveModule,
    reorderModules,
    deleteModule,
    saveLesson,
    reorderLessons,
    deleteLesson,
    uploadMediaAsset,
    deleteMediaAsset,
    saveExam,
    deleteExam,
    gradeExamAttemptManual,
    recordSessionAttendance,
    markNotificationRead,
    logUnauthorizedAccess,
  } = useCpa();

  const [section, setSection] = useState<InstructorSection>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [portalFeedback, setPortalFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (!currentUser || (currentUser.role !== 'instructor' && currentUser.role !== 'super_admin')) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900">Espace Formateur restreint</h1>
        <p className="text-sm text-slate-600">
          Cet espace est exclusivement réservé aux formateurs habilités.
        </p>
        <button
          type="button"
          onClick={() => {
            logUnauthorizedAccess('/formateur');
            onNavigate('/connexion');
          }}
          className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Se connecter en tant que formateur
        </button>
      </div>
    );
  }

  // Cloisonnement strict : un formateur accède à ses formations attribuées (principales ou via séances)
  const assignedCourses = useMemo(() => {
    if (currentUser.role === 'super_admin') return db.courses;
    if (!currentInstructor) return [];
    const sessionCourseIds = new Set(
      db.courseSessions
        .filter(
          (s) =>
            s.instructorId === currentInstructor.id ||
            db.instructorSessions.some(
              (a) => a.sessionId === s.id && a.instructorId === currentInstructor.id
            )
        )
        .map((s) => s.courseId)
    );
    return db.courses.filter(
      (c) => c.instructorId === currentInstructor.id || sessionCourseIds.has(c.id)
    );
  }, [currentUser.role, currentInstructor, db.courses, db.courseSessions, db.instructorSessions]);

  const activeCourseId = selectedCourseId || assignedCourses[0]?.id || '';
  const activeCourse = assignedCourses.find((c) => c.id === activeCourseId) || assignedCourses[0];
  const assignedCourseIds = new Set(assignedCourses.map((c) => c.id));

  const assignedSessions = useMemo(() => {
    if (currentUser.role === 'super_admin') return db.courseSessions;
    if (!currentInstructor) return [];
    return db.courseSessions.filter(
      (s) =>
        assignedCourseIds.has(s.courseId) ||
        s.instructorId === currentInstructor.id ||
        db.instructorSessions.some(
          (a) => a.sessionId === s.id && a.instructorId === currentInstructor.id
        )
    );
  }, [currentUser.role, currentInstructor, db.courseSessions, db.instructorSessions, assignedCourseIds]);

  const enrolledInAssigned = db.enrollments.filter((e) => assignedCourseIds.has(e.courseId));
  const pendingAttempts = db.examAttempts.filter(
    (a) => assignedCourseIds.has(a.courseId) && (a.status === 'pending_review' || a.status === 'submitted')
  );
  const instructorExams = db.exams.filter((e) => assignedCourseIds.has(e.courseId));
  const instructorMedia = db.mediaAssets.filter(
    (m) => !m.courseId || assignedCourseIds.has(m.courseId) || m.ownerProfileId === currentUser.id
  );
  const instructorNotifications = db.notifications.filter(
    (n) => n.recipientUserId === currentUser.id || n.recipientRole === 'instructor' || n.recipientRole === 'all'
  );
  const instructorAnnouncements = db.announcements.filter(
    (a) =>
      a.isPublished &&
      (a.targetAudience === 'all' ||
        a.targetAudience === 'instructors' ||
        (a.targetAudience === 'course' && a.courseId && assignedCourseIds.has(a.courseId)))
  );

  // Progression moyenne des apprenants sur les cours du formateur
  const avgCompletion = useMemo(() => {
    if (enrolledInAssigned.length === 0) return 0;
    const sum = enrolledInAssigned.reduce((acc, enr) => {
      const p = computeCourseProgress({
        courseId: enr.courseId,
        studentId: enr.studentId,
        modules: db.modules,
        lessons: db.lessons,
        progressRecords: db.lessonProgress,
        exams: db.exams,
        attempts: db.examAttempts,
      });
      return acc + p.percentage;
    }, 0);
    return Math.round(sum / enrolledInAssigned.length);
  }, [enrolledInAssigned, db.modules, db.lessons, db.lessonProgress, db.exams, db.examAttempts]);

  const navItems: Array<{
    id: InstructorSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'courses', label: 'Mes formations', icon: BookOpen, badge: assignedCourses.length },
    { id: 'editor', label: 'Éditeur de cours', icon: PenTool },
    { id: 'media', label: 'Bibliothèque média', icon: Film, badge: instructorMedia.length },
    { id: 'exams', label: 'Examens', icon: FileCheck2, badge: instructorExams.length },
    { id: 'grading', label: 'Corrections', icon: CheckSquare, badge: pendingAttempts.length },
    { id: 'students', label: 'Étudiants', icon: Users, badge: enrolledInAssigned.length },
    { id: 'calendar', label: 'Calendrier', icon: Calendar, badge: assignedSessions.length },
    { id: 'attendance', label: 'Présences', icon: ClipboardCheck },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: instructorNotifications.filter((n) => !n.isRead).length,
    },
    { id: 'profile', label: 'Mon profil', icon: UserCheck },
  ];

  const handleSelectSection = (next: InstructorSection) => {
    setSection(next);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50 flex">
      {/* Sidebar Desktop */}
      <aside
        className={`hidden lg:flex flex-col border-r border-slate-200 bg-white transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[250px]'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4">
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-slate-900 truncate">Studio Formateur</p>
              <p className="text-xs text-slate-500 truncate">
                {currentInstructor?.title || 'Corps professoral CPA'}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? 'Déplier le menu' : 'Réduire le menu'}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!sidebarCollapsed && typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-blue-300' : 'text-slate-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-white h-full flex flex-col p-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-3">
              <span className="font-display text-sm font-bold text-slate-900">Studio Formateur</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-xs font-medium ${
                      section === item.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="font-mono text-xs">{item.badge}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Contenu principal Studio */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg border border-slate-300 p-2 text-slate-700"
              aria-label="Ouvrir le menu formateur"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
                {currentInstructor?.fullName ?? `${currentUser.firstName} ${currentUser.lastName}`}
              </h1>
              <p className="text-xs text-slate-500">
                {assignedCourses.length} formation(s) · {enrolledInAssigned.length} inscription(s) · Taux moyen {avgCompletion}%
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeCourse && (
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                Aperçu étudiant
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSelectSection('editor')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <PenTool className="w-3.5 h-3.5" />
              Éditer un cours
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1360px]">
          {portalFeedback && (
            <div
              role={portalFeedback.ok ? 'status' : 'alert'}
              className={`rounded-lg border px-4 py-3 text-xs ${
                portalFeedback.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {portalFeedback.text}
            </div>
          )}

          {section === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Formations attribuées', value: assignedCourses.length, sub: `${assignedCourses.filter((c) => c.status === 'published').length} publiée(s)` },
                  { label: 'Étudiants suivis', value: enrolledInAssigned.length, sub: `${avgCompletion}% progression moyenne` },
                  { label: 'Copies à corriger', value: pendingAttempts.length, sub: 'Questions ouvertes / cas pratiques' },
                  { label: 'Séances planifiées', value: assignedSessions.length, sub: `${instructorExams.length} examen(s) actif(s)` },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-xs text-slate-500">{kpi.label}</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {kpi.value}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              {/* Graphique SVG réel par formation */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Inscriptions et avancement par formation
                </h2>
                {assignedCourses.length === 0 ? (
                  <p className="text-sm text-slate-500">Aucune formation attribuée.</p>
                ) : (
                  <div className="space-y-3">
                    {assignedCourses.map((crs) => {
                      const crsEnrollments = enrolledInAssigned.filter((e) => e.courseId === crs.id);
                      const crsAvg =
                        crsEnrollments.length === 0
                          ? 0
                          : Math.round(
                              crsEnrollments.reduce(
                                (sum, enr) =>
                                  sum +
                                  computeCourseProgress({
                                    courseId: crs.id,
                                    studentId: enr.studentId,
                                    modules: db.modules,
                                    lessons: db.lessons,
                                    progressRecords: db.lessonProgress,
                                    exams: db.exams,
                                    attempts: db.examAttempts,
                                  }).percentage,
                                0
                              ) / crsEnrollments.length
                            );
                      return (
                        <div key={crs.id} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800">{crs.title}</span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              {crsEnrollments.length} inscrit(s) · {crsAvg}% moyen
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-blue-700"
                              style={{ width: `${Math.max(4, crsAvg)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'courses' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {assignedCourses.map((c) => {
                const count = db.enrollments.filter((e) => e.courseId === c.id).length;
                const modCount = db.modules.filter((m) => m.courseId === c.id).length;
                const lesCount = db.lessons.filter((l) => l.courseId === c.id).length;
                const activeMods = db.courseModalities
                  .filter((cm) => cm.courseId === c.id && cm.isEnabled)
                  .map((cm) => MODALITY_LABELS[cm.modalityCode] || cm.modalityCode);

                return (
                  <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-blue-700">{c.code}</span>
                        <StatusText
                          status={COURSE_STATUS_LABELS[c.status] || c.status}
                          tone={getStatusTone(c.status)}
                        />
                      </div>
                      <h2 className="font-display text-lg font-bold text-slate-900">{c.title}</h2>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {count} inscrit(s) · {modCount} chapitres · {lesCount} leçons
                      </p>
                      {activeMods.length > 0 && (
                        <p className="text-xs text-slate-600">Modalités : {activeMods.join(' · ')}</p>
                      )}
                      {c.reviewFeedback && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                          Retour admin : {c.reviewFeedback}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCourseId(c.id);
                          setSection('editor');
                        }}
                        className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Ouvrir l’éditeur
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await submitCourseForReview(c.id);
                          setPortalFeedback(
                            res.ok
                              ? { ok: true, text: `« ${c.title} » soumise pour validation au Super Admin.` }
                              : { ok: false, text: res.error || 'Soumission impossible.' }
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Soumettre
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {section === 'editor' && (
            <InstructorCourseEditor
              courses={assignedCourses}
              selectedCourseId={activeCourseId}
              onSelectCourse={setSelectedCourseId}
              modules={db.modules}
              lessons={db.lessons}
              mediaAssets={instructorMedia}
              onSaveCourse={saveCourse}
              onSubmitForReview={submitCourseForReview}
              onSaveModule={saveModule}
              onReorderModules={reorderModules}
              onDeleteModule={deleteModule}
              onSaveLesson={saveLesson}
              onReorderLessons={reorderLessons}
              onDeleteLesson={deleteLesson}
              onUploadMediaAsset={uploadMediaAsset}
              onOpenPreview={() => setPreviewOpen(true)}
              onFeedback={setPortalFeedback}
            />
          )}

          {section === 'media' && (
            <InstructorMediaLibrary
              courses={assignedCourses}
              mediaAssets={instructorMedia}
              onUpload={uploadMediaAsset}
              onDelete={deleteMediaAsset}
              onFeedback={setPortalFeedback}
            />
          )}

          {(section === 'exams' || section === 'grading') && (
            <InstructorExamsAndGrading
              mode={section}
              courses={assignedCourses}
              modules={db.modules}
              exams={instructorExams}
              attempts={db.examAttempts}
              students={db.students}
              onSaveExam={saveExam}
              onDeleteExam={deleteExam}
              onGradeManual={gradeExamAttemptManual}
              onFeedback={setPortalFeedback}
            />
          )}

          {section === 'students' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Suivi complet des apprenants ({enrolledInAssigned.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2 pr-4">Matricule</th>
                      <th className="py-2 pr-4">Étudiant</th>
                      <th className="py-2 pr-4">Formation &amp; Modalité</th>
                      <th className="py-2 pr-4">Statut</th>
                      <th className="py-2 pr-4 text-right">Présence</th>
                      <th className="py-2 text-right">Progression LMS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {enrolledInAssigned.map((enr) => {
                      const st = db.students.find((s) => s.id === enr.studentId);
                      const crs = db.courses.find((c) => c.id === enr.courseId);
                      if (!st || !crs) return null;
                      const prog = computeCourseProgress({
                        courseId: crs.id,
                        studentId: st.id,
                        modules: db.modules,
                        lessons: db.lessons,
                        progressRecords: db.lessonProgress,
                        exams: db.exams,
                        attempts: db.examAttempts,
                      });
                      const attStats = computeStudentAttendanceRate(
                        db.studentAttendance.filter((a) => a.courseId === crs.id && a.studentId === st.id)
                      );
                      return (
                        <tr key={enr.id}>
                          <td className="py-3 pr-4 font-mono text-xs text-slate-600">{st.studentCode}</td>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            {st.firstName} {st.lastName}
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-600">
                            {crs.title}
                            {enr.chosenModality ? ` · ${MODALITY_LABELS[enr.chosenModality]}` : ''}
                          </td>
                          <td className="py-3 pr-4">
                            <StatusText status={enr.status} tone={getStatusTone(enr.status)} />
                          </td>
                          <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums">
                            {attStats.total > 0 ? `${attStats.attendanceRate}%` : '—'}
                          </td>
                          <td className="py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {prog.percentage}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(section === 'calendar' || section === 'attendance') && (
            <InstructorAttendanceAndCalendar
              mode={section}
              courses={assignedCourses}
              sessions={assignedSessions}
              enrollments={enrolledInAssigned}
              students={db.students}
              attendanceRecords={db.studentAttendance}
              onRecordAttendance={recordSessionAttendance}
              onFeedback={setPortalFeedback}
            />
          )}

          {section === 'notifications' && (
            <div className="space-y-6">
              {instructorAnnouncements.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                  <h2 className="font-display text-base font-bold text-slate-900">Annonces académiques</h2>
                  <div className="space-y-3">
                    {instructorAnnouncements.map((ann) => (
                      <div key={ann.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                        <p className="font-bold text-slate-900">{ann.title}</p>
                        <p className="text-slate-600 mt-1 whitespace-pre-line">{ann.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Notifications ({instructorNotifications.length})
                </h2>
                {instructorNotifications.length === 0 ? (
                  <p className="text-sm text-slate-500">Aucune notification pour le moment.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {instructorNotifications.map((notif) => (
                      <div key={notif.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{notif.title}</p>
                          <p className="text-slate-600 mt-0.5">{notif.body}</p>
                        </div>
                        {!notif.isRead && (
                          <button
                            type="button"
                            onClick={() => markNotificationRead(notif.id)}
                            className="text-blue-700 font-medium hover:underline shrink-0"
                          >
                            Marquer lu
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'profile' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 max-w-2xl">
              <h2 className="font-display text-lg font-bold text-slate-900">Profil formateur</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Nom complet</p>
                  <p className="font-semibold text-slate-900">
                    {currentInstructor?.fullName ?? `${currentUser.firstName} ${currentUser.lastName}`}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Fonction / Titre</p>
                  <p className="font-semibold text-slate-900">{currentInstructor?.title || 'Formateur CPA'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Email</p>
                  <p className="font-mono text-xs text-slate-800">{currentInstructor?.email || currentUser.email}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Téléphone</p>
                  <p className="font-mono text-xs text-slate-800">{currentInstructor?.phone || currentUser.phone || '—'}</p>
                </div>
              </div>
              {currentInstructor?.specialties && currentInstructor.specialties.length > 0 && (
                <div>
                  <p className="text-xs text-slate-500">Spécialités</p>
                  <p className="text-sm text-slate-800 mt-0.5">{currentInstructor.specialties.join(' · ')}</p>
                </div>
              )}
              {currentInstructor?.bio && (
                <div>
                  <p className="text-xs text-slate-500">Biographie</p>
                  <p className="text-sm text-slate-700 mt-0.5 leading-relaxed">{currentInstructor.bio}</p>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {previewOpen && activeCourse && (
        <InstructorStudentPreviewModal
          course={activeCourse}
          modules={db.modules}
          lessons={db.lessons}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </div>
  );
};
