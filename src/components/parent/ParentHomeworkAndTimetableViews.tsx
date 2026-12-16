import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, ExternalLink, NotebookPen, Printer } from 'lucide-react';
import { parentPortalApi } from '../../services/portalApi';
import type { ParentHomeworkResponse, ParentTimetableResponse } from '../../types/portal';

const DAYS = [
  { id: 1, label: 'Lundi' },
  { id: 2, label: 'Mardi' },
  { id: 3, label: 'Mercredi' },
  { id: 4, label: 'Jeudi' },
  { id: 5, label: 'Vendredi' },
  { id: 6, label: 'Samedi' },
];

interface ParentHomeworkAndTimetableViewsProps {
  studentId: string;
  selectedYearId: string;
}

export function ParentHomeworkAndTimetableViews({
  studentId,
  selectedYearId,
}: ParentHomeworkAndTimetableViewsProps) {
  const [subTab, setSubTab] = useState<'homework' | 'timetable'>('homework');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [homework, setHomework] = useState<ParentHomeworkResponse | null>(null);
  const [timetable, setTimetable] = useState<ParentTimetableResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    try {
      const [hwRes, ttRes] = await Promise.all([
        parentPortalApi.getHomework(studentId, {
          academicYearId: selectedYearId || undefined,
        }),
        parentPortalApi.getTimetable(studentId, selectedYearId || undefined),
      ]);
      setHomework(hwRes);
      setTimetable(ttRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [studentId, selectedYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  const subjects = Array.from(
    new Map(
      (homework?.items || []).map((h) => [h.subject_id, { id: h.subject_id, name: h.subject_name }])
    ).values()
  );

  const visibleHomework = (homework?.items || []).filter(
    (h) => subjectFilter === 'all' || h.subject_id === subjectFilter
  );

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="flex items-center gap-6 border-b border-slate-200 text-xs print:hidden">
        <button
          type="button"
          onClick={() => setSubTab('homework')}
          className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-2 ${
            subTab === 'homework'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <NotebookPen className="w-4 h-4" />
          <span>Devoirs publiés ({homework?.items.length || 0})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('timetable')}
          className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-2 ${
            subTab === 'timetable'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          <span>Emploi du temps de la classe</span>
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Chargement des devoirs et du planning...
        </div>
      ) : subTab === 'homework' ? (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900">
                Cahier de devoirs — {homework?.className || 'Classe'}
              </h2>
              <p className="text-xs text-slate-500">
                Devoirs publiés par les enseignants de la classe
              </p>
            </div>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Toutes matières</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {visibleHomework.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucun devoir publié pour le moment.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {visibleHomework.map((hw) => (
                <div key={hw.id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">{hw.title}</span>
                    <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">
                      À rendre le {hw.due_date}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {hw.subject_name} · {hw.teacher_name || 'Enseignant'}
                  </p>
                  {hw.description && (
                    <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                      {hw.description}
                    </p>
                  )}
                  {hw.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {hw.attachments.map((att) => (
                        <a
                          key={att.id}
                          href={att.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-[#2563EB] hover:bg-blue-50 text-[11px]"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{att.file_name}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900">
                Emploi du temps — {timetable?.className || 'Classe'}
              </h2>
              {timetable?.academicYearName && (
                <p className="text-xs text-slate-500">Année {timetable.academicYearName}</p>
              )}
            </div>
            {timetable?.timetable && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer print:hidden"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer</span>
              </button>
            )}
          </div>

          {!timetable?.timetable ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              {timetable?.message ||
                'L’emploi du temps de cette classe n’a pas encore été publié.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
              {DAYS.map((day) => {
                const daySessions = timetable.sessions.filter((s) => s.day_of_week === day.id);
                return (
                  <div
                    key={day.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2 min-h-[170px]"
                  >
                    <div className="border-b border-slate-200 pb-2 font-display font-bold text-slate-900">
                      {day.label}
                    </div>
                    {daySessions.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic py-4 text-center">Aucun cours</p>
                    ) : (
                      <div className="space-y-2">
                        {daySessions.map((s) => (
                          <div key={s.id} className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-1">
                            <p className="font-mono text-[11px] font-semibold text-[#2563EB] tabular-nums">
                              {s.start_time} – {s.end_time}
                            </p>
                            <p className="font-semibold text-slate-900">{s.subject_name}</p>
                            <p className="text-[11px] text-slate-600">
                              {s.teacher_name || 'Enseignant'}
                            </p>
                            {s.room && (
                              <p className="font-mono text-[10px] text-slate-500">Salle : {s.room}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
