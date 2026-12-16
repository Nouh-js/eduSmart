import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Printer } from 'lucide-react';
import { pedagogyApi } from '../../services/pedagogyApi';
import type { TimetableSessionItem } from '../../types/pedagogy';

const DAYS = [
  { id: 1, label: 'Lundi' },
  { id: 2, label: 'Mardi' },
  { id: 3, label: 'Mercredi' },
  { id: 4, label: 'Jeudi' },
  { id: 5, label: 'Vendredi' },
  { id: 6, label: 'Samedi' },
];

interface TeacherTimetableViewProps {
  selectedYearId: string;
}

export function TeacherTimetableView({ selectedYearId }: TeacherTimetableViewProps) {
  const [sessions, setSessions] = useState<TimetableSessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!selectedYearId) {
      setSessions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await pedagogyApi.getMyTeacherTimetable(selectedYearId);
      setSessions(res.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement du planning.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#2563EB]" />
              <span>Mon emploi du temps hebdomadaire ({sessions.length} séance(s))</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Créneaux de cours planifiés pour vos classes et matières
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer print:hidden"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimer</span>
          </button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-slate-500">Chargement de votre planning...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
            {DAYS.map((day) => {
              const daySessions = sessions.filter((s) => s.day_of_week === day.id);
              return (
                <div
                  key={day.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2 min-h-[180px]"
                >
                  <div className="border-b border-slate-200 pb-2">
                    <span className="font-display font-bold text-slate-900">{day.label}</span>
                  </div>
                  {daySessions.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic py-4 text-center">Aucun cours</p>
                  ) : (
                    <div className="space-y-2">
                      {daySessions.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-1"
                        >
                          <p className="font-mono text-[11px] font-semibold text-[#2563EB] tabular-nums">
                            {s.start_time} – {s.end_time}
                          </p>
                          <p className="font-semibold text-slate-900">{s.subject_name}</p>
                          <p className="text-[11px] text-slate-600">{s.class_name}</p>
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
    </div>
  );
}
