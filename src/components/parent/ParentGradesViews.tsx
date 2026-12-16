import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, TrendingUp } from 'lucide-react';
import { parentPortalApi } from '../../services/portalApi';
import type {
  ParentGradesResponse,
  ParentReportCardItem,
  ParentTermOption,
} from '../../types/portal';

interface ParentGradesViewsProps {
  mode: 'grades' | 'averages' | 'report_cards';
  studentId: string;
  selectedYearId: string;
  terms: ParentTermOption[];
}

export function ParentGradesViews({
  mode,
  studentId,
  selectedYearId,
  terms,
}: ParentGradesViewsProps) {
  const [termId, setTermId] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [gradesData, setGradesData] = useState<ParentGradesResponse | null>(null);
  const [reportCards, setReportCards] = useState<ParentReportCardItem[]>([]);
  const [selectedCard, setSelectedCard] = useState<ParentReportCardItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const yearTerms = terms.filter(
    (t) => !selectedYearId || selectedYearId === 'all' || t.academic_year_id === selectedYearId
  );

  const load = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    try {
      if (mode === 'report_cards') {
        const res = await parentPortalApi.getReportCards(
          studentId,
          selectedYearId || undefined
        );
        setReportCards(res.items);
        setSelectedCard(res.items[0] || null);
      } else {
        const res = await parentPortalApi.getGrades(studentId, {
          academicYearId: selectedYearId || undefined,
          termId,
        });
        setGradesData(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [mode, studentId, selectedYearId, termId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDownloadPdf = async (rc: ParentReportCardItem) => {
    setDownloadingId(rc.id);
    setError(null);
    try {
      const safeTerm = rc.term_name.replace(/[^a-zA-Z0-9_-]/g, '_');
      await parentPortalApi.downloadReportCardPdf(rc.id, `bulletin_${safeTerm}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Téléchargement du bulletin impossible.');
    } finally {
      setDownloadingId(null);
    }
  };

  if (mode === 'report_cards') {
    return (
      <div className="space-y-6">
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            {error}
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#2563EB]" />
              <span>Bulletins scolaires validés ({reportCards.length})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seuls les bulletins officiellement validés par la Direction sont accessibles ici.
            </p>
          </div>
        </section>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Chargement des bulletins...
          </div>
        ) : reportCards.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Aucun bulletin validé n’est encore disponible pour cet enfant sur cette période.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="space-y-3">
              {reportCards.map((rc) => {
                const isSelected = selectedCard?.id === rc.id;
                return (
                  <button
                    key={rc.id}
                    type="button"
                    onClick={() => setSelectedCard(rc)}
                    className={`w-full text-left rounded-xl border bg-white p-4 space-y-2 cursor-pointer transition-colors ${
                      isSelected ? 'border-[#2563EB]' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm text-slate-900">
                        {rc.term_name}
                      </span>
                      <span className="font-mono font-bold text-sm text-[#2563EB] tabular-nums">
                        {rc.general_average ?? '—'} / {rc.scale}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {rc.class_name} · {rc.academic_year_name}
                    </p>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      Validé{rc.validated_at ? ` le ${rc.validated_at.slice(0, 10)}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>

            {selectedCard && (
              <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-display font-bold text-slate-900">
                      Bulletin — {selectedCard.term_name} ({selectedCard.academic_year_name})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Classe : {selectedCard.class_name} · Moyenne générale :{' '}
                      <strong className="font-mono text-slate-900">
                        {selectedCard.general_average ?? '—'} / {selectedCard.scale}
                      </strong>
                      {selectedCard.class_average !== null
                        ? ` · Moyenne classe : ${selectedCard.class_average}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingId === selectedCard.id}
                    onClick={() => void handleDownloadPdf(selectedCard)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {downloadingId === selectedCard.id ? 'Préparation PDF...' : 'Télécharger PDF'}
                    </span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-6 py-3 font-medium">Matière</th>
                        <th className="px-4 py-3 font-medium text-center">Coeff.</th>
                        <th className="px-4 py-3 font-medium text-right">Moy. élève</th>
                        <th className="px-4 py-3 font-medium text-right">Moy. classe</th>
                        <th className="px-4 py-3 font-medium">Appréciation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedCard.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-6 py-3 font-medium text-slate-900">
                            {item.subject_name}
                          </td>
                          <td className="px-4 py-3 text-center font-mono">{item.coefficient}</td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-[#2563EB] tabular-nums">
                            {item.student_average !== null
                              ? `${item.student_average} / ${selectedCard.scale}`
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                            {item.class_average !== null ? item.class_average : '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {item.appreciation || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {(selectedCard.general_appreciation || selectedCard.pedagogical_decision) && (
                  <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 text-xs space-y-1.5">
                    {selectedCard.pedagogical_decision && (
                      <p className="font-semibold text-slate-900">
                        Décision : {selectedCard.pedagogical_decision}
                      </p>
                    )}
                    {selectedCard.general_appreciation && (
                      <p className="text-slate-700">
                        Appréciation générale : {selectedCard.general_appreciation}
                      </p>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    );
  }

  const subjectsList = Array.from(
    new Map(
      (gradesData?.grades || []).map((g) => [g.subject_id, { id: g.subject_id, name: g.subject_name }])
    ).values()
  );

  const visibleGrades = (gradesData?.grades || []).filter(
    (g) => subjectFilter === 'all' || g.subject_id === subjectFilter
  );

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Filtres période & matière */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes périodes</option>
            {yearTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          {mode === 'grades' && (
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Toutes matières</option>
              {subjectsList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {gradesData && (
          <div className="font-mono text-xs text-slate-800">
            Moyenne générale publiée :{' '}
            <strong className="text-[#2563EB]">
              {gradesData.generalAverage !== null
                ? `${gradesData.generalAverage} / ${gradesData.rules.default_scale}`
                : '—'}
            </strong>
          </div>
        )}
      </section>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Chargement des résultats publiés...
        </div>
      ) : mode === 'averages' ? (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#2563EB]" />
              <span>Moyennes par matière</span>
            </h2>
            {gradesData && (
              <span className="text-[11px] text-slate-500">
                Calculé uniquement sur les évaluations publiées / validées
              </span>
            )}
          </div>
          {!gradesData || gradesData.subjectAverages.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucune moyenne publiée disponible sur cette période.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 font-medium">Matière</th>
                    <th className="px-4 py-3 font-medium text-center">Code</th>
                    <th className="px-4 py-3 font-medium text-center">Coeff.</th>
                    <th className="px-4 py-3 font-medium text-center">Évaluations</th>
                    <th className="px-6 py-3 font-medium text-right">Moyenne</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gradesData.subjectAverages.map((sa) => (
                    <tr key={sa.subject_id}>
                      <td className="px-6 py-3 font-semibold text-slate-900">{sa.subject_name}</td>
                      <td className="px-4 py-3 text-center font-mono text-slate-500">
                        {sa.subject_code}
                      </td>
                      <td className="px-4 py-3 text-center font-mono">{sa.coefficient}</td>
                      <td className="px-4 py-3 text-center font-mono">{sa.assessments_used}</td>
                      <td className="px-6 py-3 text-right font-mono font-bold text-[#2563EB] tabular-nums">
                        {sa.average !== null ? `${sa.average} / ${sa.scale}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#2563EB]" />
              <span>Notes publiées ({visibleGrades.length})</span>
            </h2>
          </div>
          {visibleGrades.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucune note publiée sur ces critères.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Matière</th>
                    <th className="px-4 py-3 font-medium">Évaluation</th>
                    <th className="px-4 py-3 font-medium">Période</th>
                    <th className="px-4 py-3 font-medium text-center">Coeff.</th>
                    <th className="px-4 py-3 font-medium text-right">Note</th>
                    <th className="px-6 py-3 font-medium">Observation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleGrades.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50/60">
                      <td className="px-6 py-3 font-mono text-slate-600">{g.assessment_date}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{g.subject_name}</td>
                      <td className="px-4 py-3 text-slate-800">{g.assessment_title}</td>
                      <td className="px-4 py-3 text-slate-600">{g.term_name}</td>
                      <td className="px-4 py-3 text-center font-mono">{g.assessment_coefficient}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#2563EB] tabular-nums">
                        {g.status_flag === 'graded' && g.score !== null
                          ? `${g.score} / ${g.max_scale}`
                          : g.status_flag === 'absent'
                          ? 'Absent'
                          : g.status_flag === 'exempt'
                          ? 'Dispensé'
                          : 'Non évalué'}
                      </td>
                      <td className="px-6 py-3 text-slate-600">{g.observation || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
