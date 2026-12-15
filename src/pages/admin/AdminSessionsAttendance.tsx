import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckSquare, Download, Plus, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { useCpa } from '../../lib/cpaStore';
import {
  ATTENDANCE_LABELS,
  MODALITY_LABELS,
  computeStudentAttendanceRate,
} from '../../lib/domainRules';
import type {
  AttendanceStatus,
  CourseModalityCode,
  CourseSession,
  SessionStatus,
} from '../../types/cpa';
import { getStatusTone, StatusText } from '../../components/DesignSystem';

const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  planned: 'Planifiée',
  open: 'Ouverte aux inscriptions',
  in_progress: 'En cours',
  completed: 'Terminée',
  cancelled: 'Annulée',
};

export const AdminSessionsAttendance: React.FC<{
  onFeedback: (fb: { ok: boolean; text: string }) => void;
}> = ({ onFeedback }) => {
  const {
    db,
    saveCourseSession,
    deleteCourseSession,
    assignInstructorToSession,
    unassignInstructorFromSession,
    recordSessionAttendance,
  } = useCpa();

  const [subTab, setSubTab] = useState<'sessions' | 'attendance'>('sessions');
  const [filterCourseId, setFilterCourseId] = useState('');
  const [editingSession, setEditingSession] = useState<Partial<CourseSession> | null>(null);
  const [savingSession, setSavingSession] = useState(false);

  // Attendance state
  const [attSessionId, setAttSessionId] = useState(db.courseSessions[0]?.id ?? '');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attDraft, setAttDraft] = useState<Record<string, { status: AttendanceStatus; notes: string }>>({});
  const [savingAtt, setSavingAtt] = useState(false);

  useEffect(() => {
    if (!attSessionId && db.courseSessions[0]?.id) {
      setAttSessionId(db.courseSessions[0].id);
    }
  }, [db.courseSessions, attSessionId]);

  const activeAttSession = db.courseSessions.find((s) => s.id === attSessionId);

  const sessionStudents = useMemo(() => {
    if (!activeAttSession) return [];
    const directEnrollments = db.enrollments.filter(
      (e) =>
        e.sessionId === activeAttSession.id &&
        !['Suspendu', 'Archivé'].includes(e.status)
    );
    const fallbackEnrollments =
      directEnrollments.length > 0
        ? directEnrollments
        : db.enrollments.filter(
            (e) =>
              e.courseId === activeAttSession.courseId &&
              !['Suspendu', 'Archivé'].includes(e.status)
          );

    const seen = new Set<string>();
    return fallbackEnrollments
      .map((e) => db.students.find((s) => s.id === e.studentId))
      .filter((s): s is NonNullable<typeof s> => {
        if (!s || seen.has(s.id)) return false;
        seen.add(s.id);
        return true;
      });
  }, [activeAttSession, db.enrollments, db.students]);

  useEffect(() => {
    if (!activeAttSession) return;
    const nextDraft: Record<string, { status: AttendanceStatus; notes: string }> = {};
    for (const st of sessionStudents) {
      const existing = db.studentAttendance.find(
        (a) =>
          a.sessionId === activeAttSession.id &&
          a.studentId === st.id &&
          a.attendanceDate === attDate
      );
      nextDraft[st.id] = {
        status: existing?.status ?? 'present',
        notes: existing?.notes ?? '',
      };
    }
    setAttDraft(nextDraft);
  }, [activeAttSession, attDate, sessionStudents, db.studentAttendance]);

  const filteredSessions = useMemo(
    () =>
      db.courseSessions.filter((s) => !filterCourseId || s.courseId === filterCourseId),
    [db.courseSessions, filterCourseId]
  );

  const attendanceSummary = useMemo(
    () => computeStudentAttendanceRate(db.studentAttendance),
    [db.studentAttendance]
  );

  const exportAttendanceCsv = () => {
    const header = 'Date,Seance,Formation,Matricule,Etudiant,Statut,Remarques\n';
    const rows = db.studentAttendance
      .filter((a) => !attSessionId || a.sessionId === attSessionId)
      .map((a) => {
        const sess = db.courseSessions.find((s) => s.id === a.sessionId);
        const crs = db.courses.find((c) => c.id === a.courseId);
        const st = db.students.find((s) => s.id === a.studentId);
        return [
          a.attendanceDate,
          `"${sess?.title ?? a.sessionId}"`,
          `"${crs?.title ?? a.courseId}"`,
          st?.studentCode ?? '',
          `"${st ? `${st.firstName} ${st.lastName}` : a.studentId}"`,
          ATTENDANCE_LABELS[a.status] ?? a.status,
          `"${(a.notes ?? '').replace(/"/g, '""')}"`,
        ].join(',');
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cpa-presences-${attDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Séances, Cohortes &amp; Présences
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Planification des cohortes en présentiel/hybride/en ligne, affectation des formateurs et registre d’assiduité.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('sessions')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'sessions'
                ? 'bg-blue-700 text-white'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Séances ({db.courseSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'attendance'
                ? 'bg-blue-700 text-white'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            Feuille de présence ({attendanceSummary.attendanceRate}%)
          </button>
        </div>
      </div>

      {subTab === 'sessions' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              aria-label="Filtrer les séances par formation"
              value={filterCourseId}
              onChange={(e) => setFilterCourseId(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="">Toutes les formations</option>
              {db.courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                setEditingSession({
                  courseId: db.courses[0]?.id ?? '',
                  title: '',
                  code: `SES-${new Date().getFullYear()}-${db.courseSessions.length + 1}`,
                  modalityCode: 'in_person',
                  startDate: new Date().toISOString().slice(0, 10),
                  endDate: '',
                  scheduleText: 'Lun & Mer · 14h00 - 17h00',
                  campusLocation: db.siteSettings.address,
                  roomName: 'Salle A1',
                  maxSeats: 25,
                  instructorId: db.instructors[0]?.id ?? '',
                  status: 'open',
                  notes: '',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nouvelle séance
            </button>
          </div>

          {editingSession && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!editingSession.courseId) return;
                setSavingSession(true);
                const res = await saveCourseSession({
                  ...editingSession,
                  courseId: editingSession.courseId,
                });
                setSavingSession(false);
                if (!res.ok) {
                  onFeedback({ ok: false, text: res.error ?? 'Impossible d’enregistrer la séance.' });
                  return;
                }
                setEditingSession(null);
                onFeedback({ ok: true, text: 'Séance / cohorte enregistrée et synchronisée.' });
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {editingSession.id ? 'Modifier la séance' : 'Planifier une séance / cohorte'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingSession(null)}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Annuler
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">Formation *</label>
                  <select
                    required
                    value={editingSession.courseId ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, courseId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {db.courses.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Code séance *</label>
                  <input
                    required
                    value={editingSession.code ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, code: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">Intitulé de la cohorte *</label>
                  <input
                    required
                    value={editingSession.title ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, title: e.target.value })}
                    placeholder="Ex: Cohorte Port-de-Paix — Soir"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Modalité</label>
                  <select
                    value={editingSession.modalityCode ?? 'in_person'}
                    onChange={(e) =>
                      setEditingSession({
                        ...editingSession,
                        modalityCode: e.target.value as CourseModalityCode,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {(Object.entries(MODALITY_LABELS) as [CourseModalityCode, string][]).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Date de début *</label>
                  <input
                    type="date"
                    required
                    value={editingSession.startDate ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, startDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Date de fin</label>
                  <input
                    type="date"
                    value={editingSession.endDate ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, endDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Statut</label>
                  <select
                    value={editingSession.status ?? 'open'}
                    onChange={(e) =>
                      setEditingSession({ ...editingSession, status: e.target.value as SessionStatus })
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {(Object.entries(SESSION_STATUS_LABELS) as [SessionStatus, string][]).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Horaires</label>
                  <input
                    value={editingSession.scheduleText ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, scheduleText: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Campus / Lieu</label>
                  <input
                    value={editingSession.campusLocation ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, campusLocation: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Salle / Lien visio</label>
                  <input
                    value={editingSession.roomName ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, roomName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Capacité max</label>
                  <input
                    type="number"
                    min={1}
                    value={editingSession.maxSeats ?? 25}
                    onChange={(e) =>
                      setEditingSession({ ...editingSession, maxSeats: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">Formateur principal</label>
                  <select
                    value={editingSession.instructorId ?? ''}
                    onChange={(e) => setEditingSession({ ...editingSession, instructorId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="">Non assigné</option>
                    {db.instructors.map((i) => (
                      <option key={i.id} value={i.id}>{i.fullName}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={savingSession}
                className="rounded-lg bg-blue-700 px-5 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {savingSession ? 'Enregistrement...' : 'Enregistrer la séance'}
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredSessions.length === 0 ? (
              <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Aucune séance planifiée pour ce filtre. Cliquez sur « Nouvelle séance » pour créer une cohorte.
              </div>
            ) : (
              filteredSessions.map((sess) => {
                const crs = db.courses.find((c) => c.id === sess.courseId);
                const lead = db.instructors.find((i) => i.id === sess.instructorId);
                const coInstructors = db.instructorSessions.filter((is) => is.sessionId === sess.id);
                const enrolledCount = db.enrollments.filter(
                  (e) => e.sessionId === sess.id && !['Suspendu', 'Archivé'].includes(e.status)
                ).length;

                return (
                  <div
                    key={sess.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">{sess.code}</span>
                          <span>·</span>
                          <span>{MODALITY_LABELS[sess.modalityCode]}</span>
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5">
                          {sess.title}
                        </h3>
                        <p className="text-slate-600 dark:text-slate-400">{crs?.title ?? sess.courseId}</p>
                      </div>
                      <StatusText
                        status={SESSION_STATUS_LABELS[sess.status] ?? sess.status}
                        tone={getStatusTone(sess.status)}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 rounded-lg p-3">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-400">Horaires</span>
                        <span className="font-medium">{sess.scheduleText}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-400">Lieu / Salle</span>
                        <span className="font-medium">{sess.roomName || sess.campusLocation}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-400">Début</span>
                        <span className="font-mono tabular-nums">{sess.startDate}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-400">Places</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {enrolledCount} / {sess.maxSeats}
                        </span>
                      </div>
                    </div>

                    {/* Instructor assignments */}
                    <div className="space-y-2 pt-1">
                      <p className="font-semibold text-slate-700 dark:text-slate-300">
                        Encadrement : {lead?.fullName ?? 'Principal non défini'}
                      </p>
                      {coInstructors.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {coInstructors.map((assign) => {
                            const inst = db.instructors.find((i) => i.id === assign.instructorId);
                            return (
                              <span
                                key={assign.id}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px]"
                              >
                                {inst?.fullName ?? assign.instructorId}
                                <button
                                  type="button"
                                  aria-label={`Retirer ${inst?.fullName ?? 'formateur'}`}
                                  onClick={async () => {
                                    const res = await unassignInstructorFromSession(assign.instructorId, sess.id);
                                    onFeedback(
                                      res.ok
                                        ? { ok: true, text: 'Formateur retiré de la séance.' }
                                        : { ok: false, text: res.error ?? 'Erreur.' }
                                    );
                                  }}
                                  className="text-rose-600 hover:text-rose-700"
                                >
                                  <UserMinus className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-1.5">
                          <UserPlus className="w-3.5 h-3.5 text-slate-400" />
                          <select
                            aria-label={`Affecter un formateur à ${sess.title}`}
                            defaultValue=""
                            onChange={async (e) => {
                              const instId = e.target.value;
                              e.target.value = '';
                              if (!instId) return;
                              const res = await assignInstructorToSession(instId, sess.id, 'Intervenant');
                              onFeedback(
                                res.ok
                                  ? { ok: true, text: 'Formateur affecté à la séance.' }
                                  : { ok: false, text: res.error ?? 'Impossible d’affecter.' }
                              );
                            }}
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"
                          >
                            <option value="">+ Affecter formateur...</option>
                            {db.instructors.map((i) => (
                              <option key={i.id} value={i.id}>{i.fullName}</option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setAttSessionId(sess.id);
                              setSubTab('attendance');
                            }}
                            className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                          >
                            Présences
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSession(sess)}
                            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            Éditer
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await deleteCourseSession(sess.id);
                              onFeedback(
                                res.ok
                                  ? { ok: true, text: `Séance « ${sess.title} » supprimée.` }
                                  : { ok: false, text: res.error ?? 'Suppression impossible.' }
                              );
                            }}
                            className="text-rose-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Supprimer
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subTab === 'attendance' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-end justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="att-session-select" className="block font-medium mb-1">Séance / Cohorte</label>
                <select
                  id="att-session-select"
                  value={attSessionId}
                  onChange={(e) => setAttSessionId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 min-w-[240px]"
                >
                  {db.courseSessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.title} ({s.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="att-date-input" className="block font-medium mb-1">Date d’appel</label>
                <input
                  id="att-date-input"
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={exportAttendanceCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter présences CSV
              </button>
              <button
                type="button"
                disabled={savingAtt || !activeAttSession || sessionStudents.length === 0}
                onClick={async () => {
                  if (!activeAttSession) return;
                  setSavingAtt(true);
                  const payload = sessionStudents.map((st) => ({
                    studentId: st.id,
                    status: attDraft[st.id]?.status ?? 'present',
                    notes: attDraft[st.id]?.notes || undefined,
                  }));
                  const res = await recordSessionAttendance(activeAttSession.id, attDate, payload);
                  setSavingAtt(false);
                  onFeedback(
                    res.ok
                      ? { ok: true, text: `Feuille de présence du ${attDate} enregistrée (${payload.length} étudiant(s)).` }
                      : { ok: false, text: res.error ?? 'Échec d’enregistrement des présences.' }
                  );
                }}
                className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {savingAtt ? 'Enregistrement...' : 'Enregistrer l’appel'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            {!activeAttSession || sessionStudents.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Aucun étudiant inscrit sur cette séance ou formation pour le moment.
              </p>
            ) : (
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="p-3.5">Matricule</th>
                    <th className="p-3.5">Étudiant</th>
                    <th className="p-3.5">Statut de présence</th>
                    <th className="p-3.5">Observation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {sessionStudents.map((st) => {
                    const entry = attDraft[st.id] ?? { status: 'present' as AttendanceStatus, notes: '' };
                    return (
                      <tr key={st.id}>
                        <td className="p-3.5 font-mono">{st.studentCode}</td>
                        <td className="p-3.5 font-medium text-slate-900 dark:text-white">
                          {st.firstName} {st.lastName}
                        </td>
                        <td className="p-3.5">
                          <select
                            aria-label={`Présence de ${st.firstName} ${st.lastName}`}
                            value={entry.status}
                            onChange={(e) =>
                              setAttDraft((prev) => ({
                                ...prev,
                                [st.id]: { ...entry, status: e.target.value as AttendanceStatus },
                              }))
                            }
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                          >
                            {(Object.entries(ATTENDANCE_LABELS) as [AttendanceStatus, string][]).map(([k, lbl]) => (
                              <option key={k} value={k}>{lbl}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3.5">
                          <input
                            value={entry.notes}
                            onChange={(e) =>
                              setAttDraft((prev) => ({
                                ...prev,
                                [st.id]: { ...entry, notes: e.target.value },
                              }))
                            }
                            placeholder="Remarque optionnelle..."
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
