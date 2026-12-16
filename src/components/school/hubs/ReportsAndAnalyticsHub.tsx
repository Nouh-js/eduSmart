import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Download,
  GraduationCap,
  Printer,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { schoolAppApi } from '../../../services/schoolAppApi';
import type { SchoolRole } from '../../../types/saas';
import type { PedagogicalStatsResponse } from '../../../types/pedagogy';
import type {
  AcademicYearItem,
  OverviewResponse,
  ReportsResponse,
  SchoolClassItem,
  SchoolNavTarget,
} from '../../../types/schoolApp';
import { ReportsView } from '../UsersAndReportsViews';
import { PedagogyStatsView } from '../pedagogy/ResultsAndStatsViews';
import { HarmonizedStatCard, ModuleLockedPanel, SchoolTabBar } from '../ui/SchoolUiPrimitives';

export type AnalyticsSubTab = 'general' | 'school' | 'pedagogy' | 'finance';

interface ReportsAndAnalyticsHubProps {
  activeSubTab: AnalyticsSubTab;
  onSelectSubTab: (tab: AnalyticsSubTab) => void;
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  currency: string;
  schoolRole: SchoolRole;
  overview: OverviewResponse | null;
  pedagogyStats: PedagogicalStatsResponse | null;
  allowedFeatures?: string[];
  planName?: string;
  onOpenSupport?: () => void;
  onNavigate: (target: SchoolNavTarget) => void;
}

export function ReportsAndAnalyticsHub({
  activeSubTab,
  onSelectSubTab,
  academicYears,
  classes,
  selectedYearId,
  currency,
  schoolRole,
  overview,
  pedagogyStats,
  allowedFeatures,
  planName,
  onOpenSupport,
  onNavigate,
}: ReportsAndAnalyticsHubProps) {
  const isStaffAdmin = schoolRole === 'direction' || schoolRole === 'administration';
  const hasAdvancedReports = !allowedFeatures || allowedFeatures.includes('advanced_reports');
  const hasPedagogy = !allowedFeatures || allowedFeatures.includes('pedagogical_management');
  const [financeReport, setFinanceReport] = useState<ReportsResponse | null>(null);
  const [financeLoading, setFinanceLoading] = useState(false);

  const loadFinanceReport = useCallback(async () => {
    if (!isStaffAdmin || activeSubTab !== 'finance' || !hasAdvancedReports) return;
    setFinanceLoading(true);
    try {
      const res = await schoolAppApi.getReports(selectedYearId || 'all', 'all');
      setFinanceReport(res);
    } finally {
      setFinanceLoading(false);
    }
  }, [isStaffAdmin, activeSubTab, selectedYearId, hasAdvancedReports]);

  useEffect(() => {
    void loadFinanceReport();
  }, [loadFinanceReport]);

  const visibleTabs = [
    { id: 'general', label: 'Vue générale' },
    ...(isStaffAdmin ? [{ id: 'school', label: 'Scolarité' }] : []),
    { id: 'pedagogy', label: 'Pédagogie' },
    ...(isStaffAdmin ? [{ id: 'finance', label: 'Finances' }] : []),
  ];

  const effectiveTab: AnalyticsSubTab = visibleTabs.some((t) => t.id === activeSubTab)
    ? activeSubTab
    : 'general';

  return (
    <div className="space-y-5">
      <SchoolTabBar
        tabs={visibleTabs}
        activeTab={effectiveTab}
        onChange={(id) => onSelectSubTab(id as AnalyticsSubTab)}
      />

      {effectiveTab === 'general' && (
        <div className="space-y-6">
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <HarmonizedStatCard
              label="Effectifs suivis"
              value={overview?.kpis.activeStudents ?? 0}
              detail={`${overview?.kpis.activeClasses ?? 0} classe(s) · ${overview?.kpis.activeTeachers ?? 0} enseignant(s)`}
              icon={GraduationCap}
              tone="accent"
              onClick={isStaffAdmin ? () => onSelectSubTab('school') : undefined}
            />
            <HarmonizedStatCard
              label="Évaluations & Matières"
              value={pedagogyStats?.kpis.totalAssessments ?? 0}
              detail={`${pedagogyStats?.kpis.totalSubjects ?? 0} matière(s) actives · ${pedagogyStats?.kpis.completedAssessments ?? 0} terminée(s)`}
              icon={TrendingUp}
              tone="accent"
              onClick={() => onSelectSubTab('pedagogy')}
            />
            {isStaffAdmin && (
              <HarmonizedStatCard
                label="Encaissements scolarité"
                value={`${(overview?.kpis.totalCollected ?? 0).toLocaleString('fr-FR')} ${currency}`}
                detail={`Impayés ouverts : ${(overview?.kpis.unpaidBalance ?? 0).toLocaleString('fr-FR')} ${currency}`}
                icon={Wallet}
                tone="positive"
                onClick={() => onSelectSubTab('finance')}
              />
            )}
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {isStaffAdmin && (
              <button
                type="button"
                onClick={() => onSelectSubTab('school')}
                className="rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-[#2563EB]/40 space-y-2 cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-[#2563EB]">
                  <span>Rapport Scolarité</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <p className="text-xs text-slate-600">
                  Effectifs par classe, taux de remplissage, absences cumulées et exports CSV/PDF.
                </p>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectSubTab('pedagogy')}
              className="rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-[#2563EB]/40 space-y-2 cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#2563EB]">
                <span>Statistiques Pédagogiques</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
              <p className="text-xs text-slate-600">
                Moyennes par classe et matière, distribution des notes et comparaison inter-périodes.
              </p>
            </button>

            {isStaffAdmin && (
              <button
                type="button"
                onClick={() => onSelectSubTab('finance')}
                className="rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-[#2563EB]/40 space-y-2 cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-[#2563EB]">
                  <span>Analyse Financière</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <p className="text-xs text-slate-600">
                  Synthèse facturé / encaissé / reste à recouvrer calculée depuis le module Frais.
                </p>
              </button>
            )}
          </section>
        </div>
      )}

      {effectiveTab === 'school' && isStaffAdmin && (
        hasAdvancedReports ? (
          <ReportsView
            academicYears={academicYears}
            classes={classes}
            selectedYearId={selectedYearId}
            currency={currency}
          />
        ) : (
          <ModuleLockedPanel
            moduleLabel="Rapports & analyses avancées"
            description="Tableaux de bord analytiques scolarité, pédagogie, finances et exports CSV/PDF."
            planName={planName}
            requiredPlanLabel="Business"
            onOpenSupport={onOpenSupport}
          />
        )
      )}

      {effectiveTab === 'pedagogy' && (
        hasPedagogy ? (
          <PedagogyStatsView selectedYearId={selectedYearId} />
        ) : (
          <ModuleLockedPanel
            moduleLabel="Statistiques pédagogiques"
            description="Moyennes par classe et matière, distribution des notes et comparaison inter-périodes."
            planName={planName}
            requiredPlanLabel="Business"
            onOpenSupport={onOpenSupport}
          />
        )
      )}

      {effectiveTab === 'finance' && isStaffAdmin && (
        !hasAdvancedReports ? (
          <ModuleLockedPanel
            moduleLabel="Rapports & analyses financières"
            description="Synthèse facturé / encaissé / reste à recouvrer et exports consolidés."
            planName={planName}
            requiredPlanLabel="Business"
            onOpenSupport={onOpenSupport}
          />
        ) : (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs print:hidden">
            <span className="text-slate-600">
              Synthèse financière consolidée pour l’année sélectionnée (source unique Frais de
              scolarité).
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void schoolAppApi.downloadReportsCsv(selectedYearId || 'all', 'all')
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer</span>
              </button>
            </div>
          </section>

          {financeLoading || !financeReport?.financeSummary ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Chargement des indicateurs financiers...
            </div>
          ) : (
            <div className="space-y-5">
              <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <HarmonizedStatCard
                  label="Total facturé scolarité"
                  value={`${financeReport.financeSummary.total_billed.toLocaleString('fr-FR')} ${currency}`}
                  detail={`${financeReport.financeSummary.paid_charges + financeReport.financeSummary.open_charges} échéance(s) au total`}
                  icon={BarChart3}
                  tone="accent"
                />
                <HarmonizedStatCard
                  label="Total encaissé"
                  value={`${financeReport.financeSummary.total_collected.toLocaleString('fr-FR')} ${currency}`}
                  detail={`${financeReport.financeSummary.paid_charges} échéance(s) soldée(s)`}
                  icon={Wallet}
                  tone="positive"
                />
                <HarmonizedStatCard
                  label="Reste à recouvrer"
                  value={`${financeReport.financeSummary.total_unpaid.toLocaleString('fr-FR')} ${currency}`}
                  detail={`${financeReport.financeSummary.open_charges} échéance(s) ouverte(s)`}
                  icon={BarChart3}
                  tone={financeReport.financeSummary.total_unpaid > 0 ? 'danger' : 'positive'}
                  onClick={() => onNavigate({ pageId: 'finance_unpaid', subTab: 'unpaid' })}
                />
              </section>

              <div className="rounded-xl border border-slate-200 bg-white p-5 flex items-center justify-between text-xs">
                <span className="text-slate-600">
                  Accédez au détail par élève, aux encaissements et aux reçus numérotés dans le
                  module Gestion financière.
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate({ pageId: 'finance_overview', subTab: 'overview' })}
                  className="text-[#2563EB] hover:underline font-medium cursor-pointer shrink-0"
                >
                  Ouvrir Gestion financière
                </button>
              </div>
            </div>
          )}
        </div>
        )
      )}
    </div>
  );
}
