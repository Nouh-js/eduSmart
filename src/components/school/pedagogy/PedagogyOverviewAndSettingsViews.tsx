import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  Check,
  ClipboardEdit,
  FileSpreadsheet,
  FileText,
  NotebookPen,
  Plus,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import { pedagogyApi } from '../../../services/pedagogyApi';
import type { SchoolRole } from '../../../types/saas';
import type { AcademicYearItem, SchoolTabId } from '../../../types/schoolApp';
import type {
  AbsencePolicy,
  AssessmentTypeItem,
  GradingRulesData,
  PedagogicalStatsResponse,
  RoundingMode,
} from '../../../types/pedagogy';

interface PedagogyOverviewViewProps {
  selectedYearId: string;
  schoolRole: SchoolRole;
  onNavigateTab: (tab: SchoolTabId) => void;
}

export function PedagogyOverviewView({
  selectedYearId,
  schoolRole,
  onNavigateTab,
}: PedagogyOverviewViewProps) {
  const [data, setData] = useState<PedagogicalStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pedagogyApi.getOverview(selectedYearId || undefined);
      setData(res);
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
        Chargement de la vue d’ensemble pédagogique...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
        {error || 'Données pédagogiques indisponibles.'}
      </div>
    );
  }

  const { kpis, classAverages, recentAudit } = data;
  const isEmpty = kpis.totalSubjects === 0 && kpis.totalAssessments === 0;

  return (
    <div className="space-y-6">
      {isEmpty && (
        <section className="rounded-2xl border border-blue-200 bg-white p-6 space-y-3">
          <p className="text-xs font-medium text-[#2563EB]">Module Pédagogie avancée</p>
          <h2 className="text-lg font-display font-bold text-slate-900">
            Configurez vos matières et évaluations pour démarrer le suivi académique
          </h2>
          <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
            Aucune matière ou évaluation n’a encore été créée sur cet espace. Commencez par
            paramétrer vos matières avec leurs coefficients, puis planifiez vos contrôles et
            examens.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {schoolRole !== 'enseignant' && (
              <button
                type="button"
                onClick={() => onNavigateTab('ped_subjects')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Créer les matières</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('ped_assessments')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <ClipboardEdit className="w-3.5 h-3.5" />
              <span>Planifier une évaluation</span>
            </button>
          </div>
        </section>
      )}

      {/* Accès rapides pédagogiques */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('ped_grades')}
          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left cursor-pointer"
        >
          <div>
            <p className="text-xs font-semibold text-slate-900">Saisir des notes</p>
            <p className="text-[11px] text-slate-500">Feuille & validation</p>
          </div>
          <FileSpreadsheet className="w-4 h-4 text-[#2563EB] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('ped_report_cards')}
          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left cursor-pointer"
        >
          <div>
            <p className="text-xs font-semibold text-slate-900">Bulletins scolaires</p>
            <p className="text-[11px] text-slate-500">Aperçu & PDF officiel</p>
          </div>
          <FileText className="w-4 h-4 text-[#2563EB] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('ped_timetable')}
          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left cursor-pointer"
        >
          <div>
            <p className="text-xs font-semibold text-slate-900">Emplois du temps</p>
            <p className="text-[11px] text-slate-500">Grille hebdomadaire</p>
          </div>
          <CalendarClock className="w-4 h-4 text-[#2563EB] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('ped_homework')}
          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left cursor-pointer"
        >
          <div>
            <p className="text-xs font-semibold text-slate-900">Cahier de devoirs</p>
            <p className="text-[11px] text-slate-500">Travaux & documents</p>
          </div>
          <NotebookPen className="w-4 h-4 text-[#2563EB] shrink-0" />
        </button>
      </section>

      {/* KPIs Pédagogiques */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1.5">
          <p className="text-xs text-slate-500">Matières actives</p>
          <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">
            {kpis.totalSubjects}
          </p>
          <p className="text-[11px] text-slate-500">Coefficients configurables par classe</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1.5">
          <p className="text-xs text-slate-500">Évaluations & Examens</p>
          <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">
            {kpis.totalAssessments}{' '}
            <span className="text-xs font-normal text-slate-500">
              ({kpis.completedAssessments} terminée(s)/validée(s))
            </span>
          </p>
          <p className="text-[11px] text-slate-500">
            {kpis.pendingGradesCount} note(s) élève à saisir
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1.5">
          <p className="text-xs text-slate-500">Bulletins & Devoirs</p>
          <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">
            {kpis.pendingReportCardsCount}{' '}
            <span className="text-xs font-normal text-slate-500">brouillon(s) bulletin</span>
          </p>
          <p className="text-[11px] text-slate-500">
            {kpis.publishedHomeworkCount} devoir(s) publié(s)
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#2563EB]" />
              <span>Moyennes calculées par classe</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('ped_stats')}
              className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Statistiques</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {classAverages.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Aucune moyenne calculée sur cette année pour le moment.
            </p>
          ) : (
            <div className="space-y-3">
              {classAverages.slice(0, 6).map((c) => (
                <div key={c.class_id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">{c.class_name}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {c.avg_score}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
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
          <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#2563EB]" />
            <span>Journal pédagogique récent</span>
          </h3>
          {recentAudit.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Aucune activité pédagogique enregistrée.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {recentAudit.slice(0, 6).map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 truncate">{log.summary}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {log.actor_email} · {log.actor_role}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {new Date(log.created_at).toLocaleDateString('fr-FR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

interface PedagogySettingsViewProps {
  academicYears: AcademicYearItem[];
  selectedYearId: string;
  schoolRole: SchoolRole;
}

export function PedagogySettingsView({
  academicYears,
  selectedYearId,
  schoolRole,
}: PedagogySettingsViewProps) {
  const [yearId, setYearId] = useState(selectedYearId || academicYears[0]?.id || '');
  const [rules, setRules] = useState<GradingRulesData | null>(null);
  const [types, setTypes] = useState<AssessmentTypeItem[]>([]);
  const [newTypeLabel, setNewTypeLabel] = useState('');
  const [newTypeCoeff, setNewTypeCoeff] = useState('1');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!yearId && (selectedYearId || academicYears[0]?.id)) {
      setYearId(selectedYearId || academicYears[0].id);
    }
  }, [academicYears, selectedYearId, yearId]);

  const loadSettings = useCallback(async () => {
    if (!yearId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [r, t] = await Promise.all([
        pedagogyApi.getRules(yearId),
        pedagogyApi.listAssessmentTypes(),
      ]);
      setRules(r);
      setTypes(t.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [yearId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const isDirection = schoolRole === 'direction';

  const handleSaveRules = async (e: FormEvent) => {
    e.preventDefault();
    if (!rules || !yearId) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const updated = await pedagogyApi.updateRules({
        academicYearId: yearId,
        defaultScale: rules.default_scale,
        roundingPrecision: rules.rounding_precision,
        roundingMode: rules.rounding_mode,
        absencePolicy: rules.absence_policy,
        minPassingAverage: rules.min_passing_average,
        showClassAverageOnReport: Boolean(rules.show_class_average_on_report),
        showRankOnReport: Boolean(rules.show_rank_on_report),
        reportHeaderNote: rules.report_header_note || '',
        reportFooterNote: rules.report_footer_note || '',
      });
      setRules(updated);
      setNotice('Règles pédagogiques enregistrées pour cette année scolaire.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateType = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTypeLabel.trim()) return;
    setError(null);
    setNotice(null);
    try {
      await pedagogyApi.createAssessmentType({
        label: newTypeLabel.trim(),
        defaultCoefficient: Number(newTypeCoeff) || 1,
      });
      setNewTypeLabel('');
      setNewTypeCoeff('1');
      const t = await pedagogyApi.listAssessmentTypes();
      setTypes(t.items);
      setNotice('Type d’évaluation personnalisé ajouté.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de création.');
    }
  };

  if (academicYears.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-600">
        Créez d’abord une année scolaire pour configurer les barèmes et règles de calcul.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#2563EB]" />
            <h2 className="text-sm font-display font-bold text-slate-900">
              Barèmes, arrondis et règles d’évaluation
            </h2>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <span>Année :</span>
            <select
              value={yearId}
              onChange={(e) => setYearId(e.target.value)}
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {loading || !rules ? (
          <p className="text-xs text-slate-500">Chargement des paramètres...</p>
        ) : (
          <form onSubmit={(e) => void handleSaveRules(e)} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Barème de normalisation</span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  disabled={!isDirection}
                  value={rules.default_scale}
                  onChange={(e) =>
                    setRules({ ...rules, default_scale: Number(e.target.value) || 20 })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700">Précision d’arrondi (décimales)</span>
                <select
                  disabled={!isDirection}
                  value={rules.rounding_precision}
                  onChange={(e) =>
                    setRules({ ...rules, rounding_precision: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value={0}>0 décimale (entier)</option>
                  <option value={1}>1 décimale (0,1)</option>
                  <option value={2}>2 décimales (0,01)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700">Méthode d’arrondi</span>
                <select
                  disabled={!isDirection}
                  value={rules.rounding_mode}
                  onChange={(e) =>
                    setRules({ ...rules, rounding_mode: e.target.value as RoundingMode })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value="half_up">Standard (au plus proche)</option>
                  <option value="floor">Inférieur (troncature)</option>
                  <option value="ceil">Supérieur</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700">Traitement des absences aux évaluations</span>
                <select
                  disabled={!isDirection}
                  value={rules.absence_policy}
                  onChange={(e) =>
                    setRules({ ...rules, absence_policy: e.target.value as AbsencePolicy })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value="exclude">Exclure du calcul (neutre, recommandé)</option>
                  <option value="count_as_zero">Compter comme 0 dans la moyenne</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700">Seuil indicatif de réussite</span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={rules.default_scale}
                  disabled={!isDirection}
                  value={rules.min_passing_average}
                  onChange={(e) =>
                    setRules({ ...rules, min_passing_average: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>

              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isDirection}
                    checked={Boolean(rules.show_class_average_on_report)}
                    onChange={(e) =>
                      setRules({
                        ...rules,
                        show_class_average_on_report: e.target.checked ? 1 : 0,
                      })
                    }
                  />
                  <span className="text-slate-700 font-medium">
                    Afficher la moyenne de classe sur les bulletins
                  </span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">En-tête des bulletins (optionnel)</span>
                <input
                  type="text"
                  disabled={!isDirection}
                  value={rules.report_header_note || ''}
                  onChange={(e) => setRules({ ...rules, report_header_note: e.target.value })}
                  placeholder="Ex : Année académique officielle — Ministère de l'Éducation"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700">Pied de page des bulletins (optionnel)</span>
                <input
                  type="text"
                  disabled={!isDirection}
                  value={rules.report_footer_note || ''}
                  onChange={(e) => setRules({ ...rules, report_footer_note: e.target.value })}
                  placeholder="Ex : Document officiel délivré par l'établissement."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </label>
            </div>

            {isDirection ? (
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Enregistrer les règles pédagogiques</span>
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Seule la Direction peut modifier les règles de calcul officielles de l’établissement.
              </p>
            )}
          </form>
        )}
      </section>

      {/* Types d'évaluation configurables */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="text-sm font-display font-bold text-slate-900">
          Types d’évaluation configurés
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {types.map((t) => (
            <div
              key={t.id}
              className="rounded-lg border border-slate-200 px-3.5 py-2.5 flex items-center justify-between"
            >
              <div>
                <p className="font-semibold text-slate-900">{t.label}</p>
                <p className="font-mono text-[11px] text-slate-500">{t.code}</p>
              </div>
              <span className="font-mono text-[11px] text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                Coeff {t.default_coefficient}
              </span>
            </div>
          ))}
        </div>

        {schoolRole !== 'enseignant' && (
          <form onSubmit={(e) => void handleCreateType(e)} className="flex flex-wrap items-end gap-3 pt-2 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Nouveau type personnalisé</span>
              <input
                type="text"
                required
                value={newTypeLabel}
                onChange={(e) => setNewTypeLabel(e.target.value)}
                placeholder="Ex : Soutenance ou Dictée"
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Coeff. par défaut</span>
              <input
                type="number"
                step="0.5"
                min="0.1"
                max="20"
                value={newTypeCoeff}
                onChange={(e) => setNewTypeCoeff(e.target.value)}
                className="w-28 px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ajouter un type</span>
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
