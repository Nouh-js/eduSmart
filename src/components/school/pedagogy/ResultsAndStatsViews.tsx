import { useCallback, useEffect, useState } from 'react';
import { Award, BarChart3, Download, Search, TrendingUp } from 'lucide-react';
import { pedagogyApi } from '../../../services/pedagogyApi';
import type { SchoolRole } from '../../../types/saas';
import type { AcademicYearItem, SchoolClassItem } from '../../../types/schoolApp';
import type {
  DetailedSubjectItem,
  PedagogicalStatsResponse,
  ResultsExplorerResponse,
} from '../../../types/pedagogy';

interface PedagogyResultsViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  schoolRole: SchoolRole;
  initialClassId?: string;
  initialSearchQuery?: string;
  onClassChange?: (classId: string) => void;
}

export function PedagogyResultsView({
  academicYears,
  classes,
  selectedYearId,
  schoolRole,
  initialClassId,
  initialSearchQuery,
  onClassChange,
}: PedagogyResultsViewProps) {
  const currentYear = academicYears.find((y) => y.id === selectedYearId) || academicYears[0];
  const terms = currentYear?.terms || [];
  const activeClasses = classes.filter(
    (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
  );

  const [termId, setTermId] = useState('all');
  const [classId, setClassId] = useState(initialClassId || 'all');
  const [subjectId, setSubjectId] = useState('all');
  const [search, setSearch] = useState(initialSearchQuery || '');
  const [subjects, setSubjects] = useState<DetailedSubjectItem[]>([]);
  const [data, setData] = useState<ResultsExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialClassId) setClassId(initialClassId);
  }, [initialClassId]);

  useEffect(() => {
    if (typeof initialSearchQuery === 'string') setSearch(initialSearchQuery);
  }, [initialSearchQuery]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, subRes] = await Promise.all([
        pedagogyApi.getResults({
          academicYearId: selectedYearId || undefined,
          termId,
          classId,
          subjectId,
        }),
        pedagogyApi.listSubjects({ status: 'active', academicYearId: selectedYearId || undefined }),
      ]);
      setData(res);
      setSubjects(subRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId, termId, classId, subjectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredItems = (data?.items || []).filter((item) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      item.first_name.toLowerCase().includes(q) ||
      item.last_name.toLowerCase().includes(q) ||
      item.student_code.toLowerCase().includes(q)
    );
  });

  const handleExport = async () => {
    setError(null);
    try {
      await pedagogyApi.downloadResultsCsv({
        academicYearId: selectedYearId || undefined,
        termId,
        classId,
        subjectId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export impossible.');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Filtres & Export */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrer par élève..."
              className="pl-8 pr-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>

          <select
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes périodes</option>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              onClassChange?.(e.target.value === 'all' ? '' : e.target.value);
            }}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes classes</option>
            {activeClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes matières</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {(schoolRole === 'direction' || schoolRole === 'administration') && (
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Exporter CSV</span>
          </button>
        )}
      </section>

      {/* Comparaison des périodes */}
      {data && data.periodComparison.length > 0 && (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {data.periodComparison.map((pc) => (
            <div key={pc.term_id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
              <p className="text-xs text-slate-500">{pc.term_name}</p>
              <p className="text-xl font-display font-bold text-slate-900 font-mono tabular-nums">
                {pc.avg_score ?? '—'}
              </p>
              <p className="text-[11px] text-slate-500">
                {pc.students_count} élève(s) évalué(s)
              </p>
            </div>
          ))}
        </section>
      )}

      {/* Tableau détaillé des résultats */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-[#2563EB]" />
            <span>Résultats scolaires calculés ({filteredItems.length})</span>
          </h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des résultats...</div>
        ) : filteredItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucun résultat enregistré pour ces critères. Saisissez des notes et calculez les moyennes.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Élève</th>
                  <th className="px-4 py-3 font-medium">Classe</th>
                  <th className="px-4 py-3 font-medium">Période</th>
                  <th className="px-4 py-3 font-medium">Matière</th>
                  <th className="px-4 py-3 font-medium text-center">Coeff.</th>
                  <th className="px-4 py-3 font-medium text-right">Moyenne</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-3">
                      <p className="font-semibold text-slate-900">
                        {row.last_name} {row.first_name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">{row.student_code}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{row.class_name}</td>
                    <td className="px-4 py-3 text-slate-700">{row.term_name}</td>
                    <td className="px-4 py-3 text-slate-900 font-medium">{row.subject_name}</td>
                    <td className="px-4 py-3 text-center font-mono">{row.coefficient}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#2563EB] tabular-nums">
                      {row.average_score !== null ? `${row.average_score} / ${row.normalized_scale}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

interface PedagogyStatsViewProps {
  selectedYearId: string;
}

export function PedagogyStatsView({ selectedYearId }: PedagogyStatsViewProps) {
  const [stats, setStats] = useState<PedagogicalStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pedagogyApi.getStats(selectedYearId || undefined);
      setStats(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-xs text-slate-500">
        Calcul des statistiques pédagogiques...
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
        {error || 'Statistiques indisponibles.'}
      </div>
    );
  }

  const maxBucket = Math.max(1, ...stats.gradeDistribution.map((b) => b.count));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#2563EB]" />
            <span>Moyennes par classe</span>
          </h2>
          {stats.classAverages.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune moyenne enregistrée sur cette année scolaire.
            </p>
          ) : (
            <div className="space-y-3">
              {stats.classAverages.map((c) => (
                <div key={c.class_id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">{c.class_name}</span>
                    <span className="font-mono font-semibold text-slate-900">{c.avg_score}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] rounded-full"
                      style={{ width: `${Math.min(100, (c.avg_score / 20) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <span>Moyennes par matière</span>
          </h2>
          {stats.subjectAverages.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune donnée matière calculée pour le moment.
            </p>
          ) : (
            <div className="space-y-3">
              {stats.subjectAverages.map((s) => (
                <div key={s.subject_id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">{s.subject_name}</span>
                    <span className="font-mono font-semibold text-slate-900">{s.avg_score}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${Math.min(100, (s.avg_score / 20) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-sm font-display font-bold text-slate-900">
            Répartition des notes (normalisées /20)
          </h3>
          {stats.gradeDistribution.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune note chiffrée saisie pour établir une distribution.
            </p>
          ) : (
            <div className="space-y-3">
              {stats.gradeDistribution.map((b) => (
                <div key={b.label} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">{b.label}</span>
                    <span className="font-mono text-slate-700">{b.count} note(s)</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{ width: `${Math.round((b.count / maxBucket) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-sm font-display font-bold text-slate-900">
            Évolution entre périodes
          </h3>
          {stats.periodAverages.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune comparaison inter-périodes disponible.
            </p>
          ) : (
            <div className="space-y-3">
              {stats.periodAverages.map((p) => (
                <div key={p.term_id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">{p.term_name}</span>
                    <span className="font-mono font-semibold text-slate-900">{p.avg_score}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full"
                      style={{ width: `${Math.min(100, (p.avg_score / 20) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
