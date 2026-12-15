import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { ATTENDANCE_LABELS, computeStudentAttendanceRate } from '../../lib/domainRules';
import type {
  AttendanceStatus,
  Course,
  CourseSession,
  Enrollment,
  Student,
  StudentAttendance,
} from '../../types/cpa';

interface InstructorAttendanceAndCalendarProps {
  mode: 'calendar' | 'attendance';
  courses: Course[];
  sessions: CourseSession[];
  enrollments: Enrollment[];
  students: Student[];
  attendanceRecords: StudentAttendance[];
  onRecordAttendance: (
    sessionId: string,
    attendanceDate: string,
    records: Array<{ studentId: string; status: AttendanceStatus; notes?: string }>
  ) => Promise<{ ok: boolean; error?: string }>;
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}

export const InstructorAttendanceAndCalendar: React.FC<InstructorAttendanceAndCalendarProps> = ({
  mode,
  courses,
  sessions,
  enrollments,
  students,
  attendanceRecords,
  onRecordAttendance,
  onFeedback,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState(sessions[0]?.id || '');
  const [attendanceDate, setAttendanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  const activeSession = sessions.find((s) => s.id === selectedSessionId) || sessions[0];

  const sessionStudents = useMemo(() => {
    if (!activeSession) return [];
    const matchedEnrollments = enrollments.filter(
      (e) =>
        e.courseId === activeSession.courseId &&
        (!e.sessionId || e.sessionId === activeSession.id) &&
        !['Suspendu', 'Archivé'].includes(e.status)
    );
    return matchedEnrollments
      .map((e) => students.find((s) => s.id === e.studentId))
      .filter((s): s is Student => Boolean(s));
  }, [activeSession, enrollments, students]);

  if (mode === 'calendar') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Calendrier &amp; Cohortes assignées</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Planification de vos séances en présentiel, hybrides et sessions accompagnées.
          </p>
        </div>

        {sessions.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            Aucune séance de cohorte planifiée pour vos formations pour le moment.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sessions.map((sess) => {
              const crs = courses.find((c) => c.id === sess.courseId);
              const count = enrollments.filter(
                (e) => e.sessionId === sess.id && !['Suspendu', 'Archivé'].includes(e.status)
              ).length;
              return (
                <div key={sess.id} className="rounded-xl border border-slate-200 p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-blue-700">{sess.code}</span>
                    <span className="text-xs font-medium text-slate-600">{sess.status}</span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900">{sess.title}</h3>
                  <p className="text-xs text-slate-600">{crs?.title}</p>
                  <div className="text-xs text-slate-500 space-y-1 pt-2 border-t border-slate-100">
                    <p className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      Début : {sess.startDate} {sess.endDate ? `→ ${sess.endDate}` : ''}
                    </p>
                    <p>Horaires : {sess.scheduleText}</p>
                    <p>
                      Lieu : {sess.campusLocation} {sess.roomName ? `· Salle ${sess.roomName}` : ''}
                    </p>
                    <p className="font-mono tabular-nums">
                      Effectif cohorte : {count} / {sess.maxSeats}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Feuille d’émargement &amp; Présences</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Enregistrez la présence des apprenants pour vos séances présentielles ou synchrones.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Séance / Cohorte</label>
            <select
              value={activeSession?.id || ''}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Date de séance</label>
            <input
              type="date"
              value={attendanceDate}
              onChange={(e) => setAttendanceDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
        </div>
      </div>

      {!activeSession ? (
        <p className="text-sm text-slate-500 py-8 text-center">
          Aucune séance disponible pour l’émargement. Le Super Administrateur peut créer des cohortes.
        </p>
      ) : sessionStudents.length === 0 ? (
        <p className="text-sm text-slate-500 py-8 text-center">
          Aucun étudiant inscrit sur cette séance.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Matricule</th>
                  <th className="py-2 pr-3">Étudiant</th>
                  <th className="py-2 pr-3">Assiduité globale</th>
                  <th className="py-2 pr-3">Statut du jour</th>
                  <th className="py-2">Remarque</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessionStudents.map((st) => {
                  const existingToday = attendanceRecords.find(
                    (a) =>
                      a.sessionId === activeSession.id &&
                      a.studentId === st.id &&
                      a.attendanceDate === attendanceDate
                  );
                  const currentStatus = draftStatuses[st.id] || existingToday?.status || 'present';
                  const currentNote = draftNotes[st.id] ?? existingToday?.notes ?? '';
                  const studentStats = computeStudentAttendanceRate(
                    attendanceRecords.filter((a) => a.sessionId === activeSession.id && a.studentId === st.id)
                  );
                  return (
                    <tr key={st.id}>
                      <td className="py-3 pr-3 font-mono text-slate-600">{st.studentCode}</td>
                      <td className="py-3 pr-3 font-medium text-slate-900">
                        {st.firstName} {st.lastName}
                      </td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-slate-600">
                        {studentStats.attendanceRate}% ({studentStats.total} séance(s))
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          value={currentStatus}
                          onChange={(e) =>
                            setDraftStatuses((prev) => ({
                              ...prev,
                              [st.id]: e.target.value as AttendanceStatus,
                            }))
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        >
                          {Object.entries(ATTENDANCE_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>{lbl}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3">
                        <input
                          value={currentNote}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({ ...prev, [st.id]: e.target.value }))
                          }
                          placeholder="Justificatif, heure d’arrivée..."
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                const payload = sessionStudents.map((st) => {
                  const existingToday = attendanceRecords.find(
                    (a) =>
                      a.sessionId === activeSession.id &&
                      a.studentId === st.id &&
                      a.attendanceDate === attendanceDate
                  );
                  return {
                    studentId: st.id,
                    status: draftStatuses[st.id] || existingToday?.status || 'present',
                    notes: draftNotes[st.id] ?? existingToday?.notes ?? '',
                  };
                });
                const res = await onRecordAttendance(activeSession.id, attendanceDate, payload);
                onFeedback(
                  res.ok
                    ? { ok: true, text: `Feuille de présence du ${attendanceDate} enregistrée.` }
                    : { ok: false, text: res.error || 'Échec de l’enregistrement.' }
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <ClipboardCheck className="w-4 h-4" />
              Enregistrer la feuille de présence
            </button>
          </div>
        </>
      )}
    </div>
  );
};
