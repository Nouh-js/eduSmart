import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Clock, CreditCard, Download, Lock, Send, X } from 'lucide-react';
import {
  findSectionAndItem,
  isPageAccessibleForRole,
  resolveLegacyTab,
} from '../../config/schoolNavigation';
import { schoolAuthApi, schoolPortalApi } from '../../services/apiClient';
import { computeCyclePricingClient } from '../../services/backofficeGateway';
import { pedagogyApi } from '../../services/pedagogyApi';
import { schoolAppApi } from '../../services/schoolAppApi';
import {
  formatCurrencyMad,
  formatDateShort,
  getBillingCadenceLabel,
  getPlanLabel,
} from '../backoffice/BackofficeHelpers';
import type {
  BillingCadence,
  PlanCode,
  SchoolContextResponse,
  SchoolRole,
} from '../../types/saas';
import type { PedagogicalStatsResponse } from '../../types/pedagogy';
import type {
  AcademicYearItem,
  OverviewResponse,
  SchoolClassItem,
  SchoolNavTarget,
  SchoolSettingsData,
  SchoolTabId,
  SubjectItem,
  TeacherItem,
  UnifiedPageId,
} from '../../types/schoolApp';
import { SchoolShell } from './SchoolShell';
import { ModuleLockedPanel } from './ui/SchoolUiPrimitives';
import { AcademicYearsView } from './AcademicYearsAndSettingsViews';
import {
  ClassesView,
  DEFAULT_STUDENT_FILTERS,
  StudentsView,
  type StudentFilterState,
} from './StudentsAndClassesViews';
import { EnrollmentsView, TeachersView } from './EnrollmentsAndTeachersViews';
import { AttendanceView } from './AttendanceView';
import { SubjectsAndAssignmentsView } from './SubjectsAndAssignmentsView';
import { GuardiansView } from './GuardiansView';
import { PedagogyOverviewView } from './pedagogy/PedagogyOverviewAndSettingsViews';
import { AssessmentsView } from './pedagogy/SubjectsAndAssessmentsViews';
import { HomeworkView, TimetableView } from './pedagogy/TimetableAndHomeworkViews';
import { UnifiedOverviewView } from './hubs/UnifiedOverviewView';
import { SchoolManagementHub } from './hubs/SchoolManagementHub';
import {
  GradesAndAveragesHub,
  ReportCardsAndResultsHub,
  type GradesAveragesSubTab,
  type ReportsResultsSubTab,
} from './hubs/PedagogyMergedHubs';
import { FinanceHub } from './hubs/FinanceHub';
import type { FinanceSectionTab } from './TuitionView';
import {
  CommunicationHubView,
  type CommunicationSubTab,
} from './hubs/CommunicationHubView';
import {
  ReportsAndAnalyticsHub,
  type AnalyticsSubTab,
} from './hubs/ReportsAndAnalyticsHub';
import {
  AdministrationHub,
  type AdministrationSubTab,
} from './hubs/AdministrationHub';

interface NavHistoryEntry {
  pageId: UnifiedPageId;
  pageLabel: string;
  subTab: string;
  classId: string;
  termId: string;
  studentId: string;
  studentName: string;
  searchQuery: string;
  restoreStudentDetailId: string;
}

interface SchoolDashboardProps {
  initialContext: SchoolContextResponse | null;
  onRequireLogin: () => void;
  onRedirectToRolePortal?: (ctx: SchoolContextResponse) => void;
  onBackToLanding: () => void;
}

const FINANCE_PAGE_BY_TAB: Record<FinanceSectionTab, UnifiedPageId> = {
  overview: 'finance_overview',
  fees: 'finance_fees',
  charges: 'finance_charges',
  payments: 'finance_payments',
  unpaid: 'finance_unpaid',
  receipts: 'finance_payments',
  reports: 'finance_overview',
  settings: 'finance_overview',
};

const FINANCE_TAB_BY_PAGE: Partial<Record<UnifiedPageId, FinanceSectionTab>> = {
  finance_overview: 'overview',
  finance_fees: 'fees',
  finance_charges: 'charges',
  finance_payments: 'payments',
  finance_unpaid: 'unpaid',
};

const COMM_PAGE_BY_TAB: Record<CommunicationSubTab, UnifiedPageId> = {
  notifications: 'comm_notifications',
  announcements: 'comm_announcements',
  messages: 'comm_messages',
  parents: 'comm_parents',
};

const COMM_TAB_BY_PAGE: Partial<Record<UnifiedPageId, CommunicationSubTab>> = {
  comm_notifications: 'notifications',
  comm_announcements: 'announcements',
  comm_messages: 'messages',
  comm_parents: 'parents',
};

const ANALYTICS_PAGE_BY_TAB: Record<AnalyticsSubTab, UnifiedPageId> = {
  general: 'analytics_general',
  school: 'analytics_school',
  pedagogy: 'analytics_pedagogy',
  finance: 'analytics_finance',
};

const ANALYTICS_TAB_BY_PAGE: Partial<Record<UnifiedPageId, AnalyticsSubTab>> = {
  analytics_general: 'general',
  analytics_school: 'school',
  analytics_pedagogy: 'pedagogy',
  analytics_finance: 'finance',
};

const ADMIN_PAGE_BY_TAB: Record<AdministrationSubTab, UnifiedPageId> = {
  documents: 'admin_documents',
  onboarding: 'admin_onboarding',
  import: 'admin_import',
  users: 'admin_users',
  school: 'admin_school',
  pedagogy: 'admin_pedagogy',
  support: 'admin_support',
};

const ADMIN_TAB_BY_PAGE: Partial<Record<UnifiedPageId, AdministrationSubTab>> = {
  admin_documents: 'documents',
  admin_onboarding: 'onboarding',
  admin_import: 'import',
  admin_users: 'users',
  admin_school: 'school',
  admin_pedagogy: 'pedagogy',
  admin_support: 'support',
};

export function SchoolDashboard({
  initialContext,
  onRequireLogin,
  onRedirectToRolePortal,
  onBackToLanding,
}: SchoolDashboardProps) {
  const [context, setContext] = useState<SchoolContextResponse | null>(initialContext);
  const [loading, setLoading] = useState(!initialContext);

  const [activePage, setActivePage] = useState<UnifiedPageId>('unified_dashboard');
  const [activeSubTab, setActiveSubTab] = useState<string>('');
  const [sharedClassId, setSharedClassId] = useState<string>('');
  const [sharedTermId, setSharedTermId] = useState<string>('');
  const [selectedAssessmentIdForGrades, setSelectedAssessmentIdForGrades] = useState<string>('');
  const [contextStudentId, setContextStudentId] = useState<string>('');
  const [contextStudentName, setContextStudentName] = useState<string>('');
  const [contextSearchQuery, setContextSearchQuery] = useState<string>('');
  const [restoreStudentDetailId, setRestoreStudentDetailId] = useState<string>('');
  const [studentFilters, setStudentFilters] = useState<StudentFilterState>({ ...DEFAULT_STUDENT_FILTERS });
  const [navHistory, setNavHistory] = useState<NavHistoryEntry[]>([]);

  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [selectedYearId, setSelectedYearId] = useState('');
  const [classes, setClasses] = useState<SchoolClassItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [settings, setSettings] = useState<SchoolSettingsData | null>(null);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [pedagogyStats, setPedagogyStats] = useState<PedagogicalStatsResponse | null>(null);
  const [scheduledAssessmentsCount, setScheduledAssessmentsCount] = useState(0);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const initialOnboardingCheckedRef = useRef(false);

  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradePlanCode, setUpgradePlanCode] = useState<PlanCode>('business');
  const [upgradeCadence, setUpgradeCadence] = useState<BillingCadence>('annuel');
  const [upgradeComments, setUpgradeComments] = useState('');
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [upgradeSuccess, setUpgradeSuccess] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(
    async (ctx: SchoolContextResponse, yearOverride?: string) => {
      if (!ctx.accessAllowed) return;
      const role = (ctx.user.schoolRole || 'direction') as SchoolRole;
      const allowed = new Set(ctx.allowedFeatures || []);
      setOverviewLoading(true);
      try {
        const [yearsRes, subjectsRes] = await Promise.all([
          schoolAppApi.listAcademicYears(),
          schoolAppApi.listSubjects().catch(() => ({ items: [] })),
        ]);
        setAcademicYears(yearsRes.items);
        setSubjects(subjectsRes.items);

        const effectiveYearId =
          yearOverride ||
          selectedYearId ||
          yearsRes.items.find((y) => y.status === 'active')?.id ||
          yearsRes.items[0]?.id ||
          '';
        if (effectiveYearId && effectiveYearId !== selectedYearId) {
          setSelectedYearId(effectiveYearId);
        }

        const pedEnabled = allowed.has('pedagogical_management');
        const [ovRes, clsRes, pedOvRes, scheduledRes] = await Promise.all([
          schoolAppApi.getOverview(effectiveYearId || undefined),
          schoolAppApi.listClasses(effectiveYearId || undefined),
          pedEnabled
            ? pedagogyApi.getOverview(effectiveYearId || undefined).catch(() => null)
            : Promise.resolve(null),
          pedEnabled
            ? pedagogyApi
                .listAssessments({
                  academicYearId: effectiveYearId || undefined,
                  status: 'programmee',
                })
                .catch(() => ({ items: [] }))
            : Promise.resolve({ items: [] }),
        ]);
        setOverview(ovRes);
        setClasses(clsRes.items);
        setPedagogyStats(pedOvRes);
        setScheduledAssessmentsCount(scheduledRes.items.length);

        if (role === 'direction' || role === 'administration') {
          const teachersEnabled = allowed.has('teachers_management');
          const [tchRes, setRes] = await Promise.all([
            teachersEnabled
              ? schoolAppApi.listTeachers().catch(() => ({ items: [] }))
              : Promise.resolve({ items: [] }),
            schoolAppApi.getSettings(),
          ]);
          setTeachers(tchRes.items);
          setSettings(setRes);
        }
      } finally {
        setOverviewLoading(false);
      }
    },
    [selectedYearId]
  );

  const refreshContext = useCallback(async () => {
    setLoading(true);
    try {
      const next = await schoolPortalApi.getMe();
      const role = (next.user.schoolRole || 'direction') as SchoolRole;
      if ((role === 'enseignant' || role === 'parent') && onRedirectToRolePortal) {
        onRedirectToRolePortal(next);
        return;
      }
      setContext(next);
      if (!initialOnboardingCheckedRef.current) {
        initialOnboardingCheckedRef.current = true;
        if (
          next.accessAllowed &&
          role === 'direction' &&
          next.onboardingStatus === 'not_started'
        ) {
          setActivePage('admin_onboarding');
          setActiveSubTab('onboarding');
        }
      }
      await loadWorkspaceData(next);
    } catch {
      onRequireLogin();
    } finally {
      setLoading(false);
    }
  }, [onRequireLogin, onRedirectToRolePortal, loadWorkspaceData]);

  useEffect(() => {
    void refreshContext();
  }, [refreshContext]);

  const navigateToTarget = useCallback(
    (target: SchoolNavTarget, recordHistory = false) => {
      const role = (context?.user.schoolRole || 'direction') as SchoolRole;
      if (!isPageAccessibleForRole(target.pageId, role)) {
        return;
      }

      if (recordHistory) {
        const { item } = findSectionAndItem(activePage);
        setNavHistory((prev) => [
          ...prev.slice(-7),
          {
            pageId: activePage,
            pageLabel: item.label,
            subTab: activeSubTab,
            classId: sharedClassId,
            termId: sharedTermId,
            studentId: contextStudentId,
            studentName: contextStudentName,
            searchQuery: contextSearchQuery,
            restoreStudentDetailId:
              activePage === 'students' && target.studentId ? target.studentId : '',
          },
        ]);
      } else {
        setNavHistory([]);
      }

      setActivePage(target.pageId);

      // Résolution cohérente du sous-onglet
      const defaultSub =
        target.subTab ||
        FINANCE_TAB_BY_PAGE[target.pageId] ||
        COMM_TAB_BY_PAGE[target.pageId] ||
        ANALYTICS_TAB_BY_PAGE[target.pageId] ||
        (target.pageId === 'admin_documents'
          ? 'overview'
          : ADMIN_TAB_BY_PAGE[target.pageId]) ||
        (target.pageId === 'ped_grades_averages'
          ? 'grades'
          : target.pageId === 'ped_reports_results'
          ? 'report_cards'
          : '');
      setActiveSubTab(defaultSub);

      if (target.classId !== undefined) setSharedClassId(target.classId);
      if (target.termId !== undefined) setSharedTermId(target.termId);
      if (target.assessmentId !== undefined) {
        setSelectedAssessmentIdForGrades(target.assessmentId);
      }
      if (recordHistory) {
        setContextStudentId(target.studentId || '');
        setContextStudentName(target.studentName || '');
        setContextSearchQuery(target.searchQuery || '');
        setRestoreStudentDetailId('');
      } else {
        setContextStudentId(target.studentId || '');
        setContextStudentName(target.studentName || '');
        setContextSearchQuery(target.searchQuery || '');
        setRestoreStudentDetailId('');
      }
    },
    [
      context,
      activePage,
      activeSubTab,
      sharedClassId,
      sharedTermId,
      contextStudentId,
      contextStudentName,
      contextSearchQuery,
    ]
  );

  const handleGoBack = () => {
    if (navHistory.length === 0) return;
    const prev = navHistory[navHistory.length - 1];
    setNavHistory((h) => h.slice(0, -1));
    setActivePage(prev.pageId);
    setActiveSubTab(prev.subTab);
    setSharedClassId(prev.classId);
    setSharedTermId(prev.termId);
    setContextStudentId(prev.studentId);
    setContextStudentName(prev.studentName);
    setContextSearchQuery(prev.searchQuery);
    setRestoreStudentDetailId(prev.restoreStudentDetailId);
  };

  const handleLegacyTabNavigate = (tab: SchoolTabId) => {
    navigateToTarget(resolveLegacyTab(tab), false);
  };

  const handleSelectYear = async (yearId: string) => {
    setSelectedYearId(yearId);
    setSharedClassId('');
    setSharedTermId('');
    if (context) {
      await loadWorkspaceData(context, yearId);
    }
  };

  const handleRefreshWorkspace = async () => {
    if (context) {
      const latestCtx = await schoolPortalApi.getMe().catch(() => null);
      if (latestCtx) {
        setContext(latestCtx);
      }
      await loadWorkspaceData(latestCtx || context, selectedYearId || undefined);
    }
  };

  const handleLogout = async () => {
    await schoolAuthApi.logoutSchool();
    onRequireLogin();
  };

  const handleExportRestrictedData = async () => {
    const exported = await schoolPortalApi.exportData();
    const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `edusmart-${exported.tenantId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading || !context) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 text-xs text-slate-600">
        Chargement de votre espace établissement...
      </div>
    );
  }

  // Écran de restriction si abonnement expiré, suspendu ou en attente de validation
  if (!context.accessAllowed) {
    const isDirectionRestricted =
      context.user.schoolRole === 'direction' || !context.user.schoolRole;
    const allPlans = context.catalog?.plans || [];
    const compatiblePlans = allPlans.filter(
      (p) =>
        p.isActive &&
        (p.institutionType === 'all' || p.institutionType === context.school.institutionType)
    );
    const selectablePlans = compatiblePlans.length > 0 ? compatiblePlans : allPlans;
    const upgradeEstimate = computeCyclePricingClient(upgradePlanCode, upgradeCadence, allPlans);

    const openUpgradeModal = () => {
      const preferred =
        selectablePlans.find((p) => p.code === context.subscription.planCode)?.code ||
        selectablePlans[0]?.code ||
        context.subscription.planCode;
      setUpgradePlanCode(preferred);
      setUpgradeCadence('annuel');
      setUpgradeError(null);
      setUpgradeSuccess(null);
      setUpgradeModalOpen(true);
    };

    const handleSubmitRestrictedUpgrade = async (e: FormEvent) => {
      e.preventDefault();
      setUpgradeBusy(true);
      setUpgradeError(null);
      try {
        const res = await schoolAppApi.requestSubscriptionChange({
          planId: upgradePlanCode,
          billingCadence: upgradeCadence,
          estimatedStudents:
            context.school.settings?.estimatedStudents ||
            Math.min(context.subscription.maxStudents, 500),
          campusCount: 1,
          comments: upgradeComments.trim() || undefined,
        });
        setUpgradeSuccess(
          `Demande ${res.referenceCode} enregistrée (${res.planName}). Votre demande d'abonnement sera examinée par notre équipe.`
        );
        setUpgradeComments('');
      } catch (err) {
        setUpgradeError(
          err instanceof Error ? err.message : 'Impossible d’enregistrer votre demande.'
        );
      } finally {
        setUpgradeBusy(false);
      }
    };

    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="rounded-2xl border border-red-200 bg-white p-8 sm:p-12 max-w-2xl w-full text-center space-y-5 shadow-sm">
          <div className="mx-auto w-12 h-12 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-display font-bold text-slate-900">
            Accès établissement restreint
          </h1>
          <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
            {context.restrictionReason ||
              'Votre abonnement EduSmart AI est arrivé à expiration.\n\nVeuillez contacter notre équipe pour renouveler votre accès.'}
          </p>
          <p className="text-xs text-slate-500">
            Vos données scolaires ({context.school.tenantId}) sont intégralement conservées et
            restent exportables.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {isDirectionRestricted && (
              <button
                type="button"
                onClick={openUpgradeModal}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Demander un abonnement</span>
              </button>
            )}
            {(context.user.schoolRole === 'direction' ||
              context.user.schoolRole === 'administration' ||
              !context.user.schoolRole) && (
              <button
                type="button"
                onClick={() => void handleExportRestrictedData()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger nos données</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBackToLanding}
              className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
            >
              Contacter l’équipe EduSmart AI
            </button>
          </div>
        </div>

        {upgradeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
            <form
              onSubmit={handleSubmitRestrictedUpgrade}
              className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-display font-bold text-slate-900">
                    Demander un abonnement · {context.school.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Votre espace et toutes vos données seront réactivés dès validation.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUpgradeModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {upgradeError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {upgradeError}
                </div>
              )}

              {upgradeSuccess ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                    {upgradeSuccess}
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setUpgradeModalOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
                    >
                      Fermer
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-700">Formule souhaitée</span>
                    <select
                      value={upgradePlanCode}
                      onChange={(e) => setUpgradePlanCode(e.target.value as PlanCode)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      {selectablePlans.map((plan) => (
                        <option key={plan.code} value={plan.code}>
                          {plan.name}{' '}
                          {plan.isCustomQuote
                            ? '— Sur devis'
                            : `— ${formatCurrencyMad(plan.monthlyPriceMad)}/mois`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-1 text-xs">
                    <span className="font-medium text-slate-700 block">Cycle de facturation</span>
                    <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-100 border border-slate-200">
                      {(
                        [
                          { value: 'mensuel', label: 'Mensuel' },
                          { value: 'trimestriel', label: 'Trimestriel' },
                          { value: 'annuel', label: 'Annuel' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setUpgradeCadence(opt.value)}
                          className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                            upgradeCadence === opt.value
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-700">Commentaire (optionnel)</span>
                    <textarea
                      rows={2}
                      value={upgradeComments}
                      onChange={(e) => setUpgradeComments(e.target.value)}
                      placeholder="Précisez vos disponibilités ou besoins..."
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </label>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-0.5">
                    <p className="font-semibold text-slate-900">
                      {getPlanLabel(upgradePlanCode, allPlans)} ·{' '}
                      {getBillingCadenceLabel(upgradeCadence)}
                    </p>
                    <p className="text-slate-600 font-mono tabular-nums">
                      {upgradeEstimate.isCustomQuote
                        ? 'Tarification sur devis en MAD'
                        : `${formatCurrencyMad(upgradeEstimate.unitMonthlyMad)} / mois HT · Total (${
                            upgradeEstimate.cycleMonths
                          } mois) : ${formatCurrencyMad(upgradeEstimate.totalCycleMad)} HT`}
                    </p>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setUpgradeModalOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={upgradeBusy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{upgradeBusy ? 'Envoi...' : 'Confirmer ma demande'}</span>
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        )}
      </div>
    );
  }

  const schoolRole = (context.user.schoolRole || 'direction') as SchoolRole;
  const currency = settings?.currency || 'MAD';
  const levels = settings?.levels || ['Primaire', 'Collège', 'Lycée'];
  const allowedFeatures = context.allowedFeatures || [];
  const hasFeature = (featureKey: string) => allowedFeatures.includes(featureKey);
  const renderLockedModule = (
    featureKey: string,
    fallbackLabel: string,
    fallbackDescription: string,
    requiredPlanLabel?: string
  ) => {
    const catalogMod = context.catalog?.moduleCatalog?.find((m) => m.key === featureKey);
    const unavailable =
      catalogMod?.implementationStatus === 'non_disponible' ||
      Boolean(context.entitlements?.unavailableModules?.includes(featureKey));
    return (
      <ModuleLockedPanel
        moduleLabel={catalogMod?.label || fallbackLabel}
        description={catalogMod?.description || fallbackDescription}
        unavailable={unavailable}
        unavailableReason={catalogMod?.unavailableReason}
        planName={context.subscription.planName}
        requiredPlanLabel={requiredPlanLabel}
        onOpenSupport={
          schoolRole === 'direction' || schoolRole === 'administration'
            ? () => navigateToTarget({ pageId: 'admin_support', subTab: 'tickets' }, false)
            : undefined
        }
      />
    );
  };

  const activeClassName = classes.find((c) => c.id === sharedClassId)?.name || null;
  const headerContextDetail =
    contextStudentName ||
    ([
      'attendance',
      'ped_grades_averages',
      'ped_reports_results',
    ].includes(activePage)
      ? activeClassName
      : null);

  const lastHistory = navHistory[navHistory.length - 1];

  return (
    <SchoolShell
      context={context}
      activePage={activePage}
      onSelectPage={(pageId, subTab) => navigateToTarget({ pageId, subTab }, false)}
      contextDetail={headerContextDetail}
      canGoBack={navHistory.length > 0}
      backLabel={lastHistory ? `Retour (${lastHistory.pageLabel})` : undefined}
      onGoBack={handleGoBack}
      academicYears={academicYears}
      selectedYearId={selectedYearId}
      onSelectYearId={(id) => void handleSelectYear(id)}
      logoUrl={settings?.logoUrl}
      onLogout={() => void handleLogout()}
    >
      {context.subscription.status === 'essai_gratuit' && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-800 print:hidden">
          <div className="flex items-start sm:items-center gap-3">
            <Clock className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <p className="font-semibold text-slate-900">
                {(() => {
                  const days = Math.max(0, context.subscription.trialDaysRemaining ?? 0);
                  return `Il vous reste ${days} jour${days > 1 ? 's' : ''} d'essai gratuit`;
                })()}
              </p>
              <p className="text-[11px] text-slate-600">
                Formule : {context.subscription.planName} · Fin prévue le{' '}
                {formatDateShort(context.subscription.expirationDate)}. Vos données sont conservées
                lors du passage à un abonnement.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigateToTarget({ pageId: 'admin_school', subTab: 'subscription' }, false)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>{schoolRole === 'direction' ? 'Passer à un abonnement' : 'Mon abonnement'}</span>
          </button>
        </div>
      )}

      {context.inGracePeriod && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-center gap-3 text-xs text-amber-950">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
          <p>
            Votre abonnement a dépassé sa date d’échéance (
            {formatDateShort(context.subscription.expirationDate)}). Vous bénéficiez d’une période de
            grâce de {context.subscription.gracePeriodDays} jours avant suspension automatique.
          </p>
        </div>
      )}

      {/* 1. TABLEAU DE BORD UNIFIÉ */}
      {activePage === 'unified_dashboard' && (
        <UnifiedOverviewView
          overview={overview}
          pedagogyStats={pedagogyStats}
          scheduledAssessmentsCount={scheduledAssessmentsCount}
          loading={overviewLoading}
          schoolRole={schoolRole}
          currency={currency}
          onboardingStatus={context.onboardingStatus}
          onNavigate={(target) => navigateToTarget(target, false)}
        />
      )}

      {/* 2. GESTION SCOLAIRE */}
      {activePage === 'school_home' && (
        <SchoolManagementHub
          schoolRole={schoolRole}
          overview={overview}
          academicYears={academicYears}
          classes={classes}
          teachers={teachers}
          onNavigate={(target) => navigateToTarget(target, false)}
        />
      )}

      {activePage === 'academic_years' && (
        <AcademicYearsView
          years={academicYears}
          schoolRole={schoolRole}
          onRefresh={handleRefreshWorkspace}
        />
      )}

      {activePage === 'classes' && (
        <ClassesView
          classes={classes}
          academicYears={academicYears}
          teachers={teachers}
          selectedYearId={selectedYearId}
          levels={levels}
          schoolRole={schoolRole}
          onRefresh={handleRefreshWorkspace}
        />
      )}

      {activePage === 'students' && (
        <StudentsView
          classes={classes}
          academicYears={academicYears}
          selectedYearId={selectedYearId}
          schoolRole={schoolRole}
          onRefreshParent={handleRefreshWorkspace}
          initialDetailStudentId={restoreStudentDetailId || undefined}
          onNavigateContext={(target) => navigateToTarget(target, true)}
          filters={studentFilters}
          onFiltersChange={setStudentFilters}
        />
      )}

      {activePage === 'enrollments' &&
        (hasFeature('enrollments_management') ? (
          <EnrollmentsView
            academicYears={academicYears}
            classes={classes}
            selectedYearId={selectedYearId}
            onRefreshParent={handleRefreshWorkspace}
          />
        ) : (
          renderLockedModule(
            'enrollments_management',
            'Gestion des inscriptions',
            'Inscriptions, réinscriptions annuelles, contrôles de capacité et transferts.',
            'Essentiel'
          )
        ))}

      {activePage === 'teachers' &&
        (hasFeature('teachers_management') ? (
          <TeachersView
            teachers={teachers}
            subjects={subjects}
            classes={classes}
            academicYears={academicYears}
            selectedYearId={selectedYearId}
            schoolRole={schoolRole}
            onRefresh={handleRefreshWorkspace}
          />
        ) : (
          renderLockedModule(
            'teachers_management',
            'Gestion des enseignants',
            'Répertoire des intervenants, spécialités, affectations aux classes et comptes.',
            'Essentiel'
          )
        ))}

      {(activePage === 'school_subjects' || activePage === 'school_assignments') && (
        <SubjectsAndAssignmentsView
          initialTab={activePage === 'school_assignments' ? 'assignments' : 'subjects'}
          academicYears={academicYears}
          classes={classes}
          teachers={teachers}
          selectedYearId={selectedYearId}
          levels={levels}
          role={schoolRole}
          onRefreshParent={handleRefreshWorkspace}
          onNavigate={(target) => navigateToTarget(target, false)}
        />
      )}

      {activePage === 'school_guardians' && (
        <GuardiansView
          academicYears={academicYears}
          selectedYearId={selectedYearId}
          schoolRole={schoolRole}
          onRefreshParent={handleRefreshWorkspace}
        />
      )}

      {activePage === 'attendance' && (
        <AttendanceView
          classes={classes}
          selectedYearId={selectedYearId}
          onRefreshParent={handleRefreshWorkspace}
          initialClassId={sharedClassId || undefined}
          highlightedStudentId={contextStudentId || undefined}
          onClassChange={setSharedClassId}
          schoolRole={schoolRole}
        />
      )}

      {/* 3. GESTION PÉDAGOGIQUE */}
      {(activePage === 'ped_overview' ||
        activePage === 'ped_subjects' ||
        activePage === 'ped_assessments' ||
        activePage === 'ped_grades_averages' ||
        activePage === 'ped_reports_results' ||
        activePage === 'ped_timetable' ||
        activePage === 'ped_homework') &&
        !hasFeature('pedagogical_management') &&
        renderLockedModule(
          'pedagogical_management',
          'Gestion pédagogique & bulletins PDF',
          'Matières, coefficients, évaluations, notes, moyennes, emplois du temps, devoirs et bulletins.',
          'Business'
        )}

      {activePage === 'ped_overview' && hasFeature('pedagogical_management') && (
        <PedagogyOverviewView
          selectedYearId={selectedYearId}
          schoolRole={schoolRole}
          onNavigateTab={handleLegacyTabNavigate}
        />
      )}

      {activePage === 'ped_subjects' && hasFeature('pedagogical_management') && (
        <SubjectsAndAssignmentsView
          initialTab="subjects"
          academicYears={academicYears}
          classes={classes}
          teachers={teachers}
          selectedYearId={selectedYearId}
          levels={levels}
          role={schoolRole}
          onRefreshParent={handleRefreshWorkspace}
          onNavigate={(target) => navigateToTarget(target, false)}
        />
      )}

      {activePage === 'ped_assessments' && hasFeature('pedagogical_management') && (
        <AssessmentsView
          academicYears={academicYears}
          classes={classes}
          teachers={teachers}
          selectedYearId={selectedYearId}
          schoolRole={schoolRole}
          onOpenGrades={(assessmentId) =>
            navigateToTarget(
              {
                pageId: 'ped_grades_averages',
                subTab: 'grades',
                assessmentId,
              },
              true
            )
          }
        />
      )}

      {activePage === 'ped_grades_averages' && hasFeature('pedagogical_management') && (
        <GradesAndAveragesHub
          activeSubTab={(activeSubTab === 'averages' ? 'averages' : 'grades') as GradesAveragesSubTab}
          onSelectSubTab={(subTab) => setActiveSubTab(subTab)}
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          initialAssessmentId={selectedAssessmentIdForGrades || undefined}
          sharedClassId={sharedClassId}
          sharedTermId={sharedTermId}
          onClassChange={setSharedClassId}
          schoolRole={schoolRole}
        />
      )}

      {activePage === 'ped_reports_results' && hasFeature('pedagogical_management') && (
        <ReportCardsAndResultsHub
          activeSubTab={
            (['results', 'report_cards', 'validation', 'history'].includes(activeSubTab)
              ? activeSubTab
              : 'report_cards') as ReportsResultsSubTab
          }
          onSelectSubTab={(subTab) => setActiveSubTab(subTab)}
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          sharedClassId={sharedClassId}
          initialSearchQuery={contextSearchQuery || undefined}
          onClassChange={setSharedClassId}
          schoolRole={schoolRole}
        />
      )}

      {activePage === 'ped_timetable' && hasFeature('pedagogical_management') && (
        <TimetableView
          classes={classes}
          teachers={teachers}
          selectedYearId={selectedYearId}
          schoolRole={schoolRole}
        />
      )}

      {activePage === 'ped_homework' && hasFeature('pedagogical_management') && (
        <HomeworkView classes={classes} selectedYearId={selectedYearId} />
      )}

      {/* 4. GESTION FINANCIÈRE */}
      {(activePage === 'finance_overview' ||
        activePage === 'finance_fees' ||
        activePage === 'finance_charges' ||
        activePage === 'finance_payments' ||
        activePage === 'finance_unpaid') && (
        <FinanceHub
          activeSubTab={
            (activeSubTab || FINANCE_TAB_BY_PAGE[activePage] || 'overview') as FinanceSectionTab
          }
          onSelectSubTab={(tab) => {
            setActiveSubTab(tab);
            setActivePage(FINANCE_PAGE_BY_TAB[tab]);
          }}
          academicYears={academicYears}
          classes={classes}
          levels={levels}
          schoolRole={schoolRole}
          selectedYearId={selectedYearId}
          currency={currency}
          overview={overview}
          initialStudentQuery={contextSearchQuery || undefined}
          onRefreshParent={handleRefreshWorkspace}
        />
      )}

      {/* 5. COMMUNICATION */}
      {(activePage === 'comm_notifications' ||
        activePage === 'comm_announcements' ||
        activePage === 'comm_messages' ||
        activePage === 'comm_parents') &&
        (hasFeature('communication_module') ? (
          <CommunicationHubView
            activeSubTab={
              (COMM_TAB_BY_PAGE[activePage] ||
                activeSubTab ||
                'notifications') as CommunicationSubTab
            }
            onSelectSubTab={(tab) => {
              setActiveSubTab(tab);
              setActivePage(COMM_PAGE_BY_TAB[tab]);
            }}
            selectedYearId={selectedYearId}
            schoolRole={schoolRole}
            currentUserId={context.user.id}
            schoolName={context.school.name}
            overview={overview}
            pedagogyEnabled={hasFeature('pedagogical_management')}
            onNavigate={(target) => navigateToTarget(target, false)}
          />
        ) : (
          renderLockedModule(
            'communication_module',
            'Module Communication & Notifications',
            'Annonces officielles, messagerie interne, notifications et échanges parents.',
            'Business'
          )
        ))}

      {/* 6. RAPPORTS & ANALYSES */}
      {(activePage === 'analytics_general' ||
        activePage === 'analytics_school' ||
        activePage === 'analytics_pedagogy' ||
        activePage === 'analytics_finance') && (
        <ReportsAndAnalyticsHub
          activeSubTab={
            (ANALYTICS_TAB_BY_PAGE[activePage] || activeSubTab || 'general') as AnalyticsSubTab
          }
          onSelectSubTab={(tab) => {
            setActiveSubTab(tab);
            setActivePage(ANALYTICS_PAGE_BY_TAB[tab]);
          }}
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          currency={currency}
          schoolRole={schoolRole}
          overview={overview}
          pedagogyStats={pedagogyStats}
          allowedFeatures={allowedFeatures}
          planName={context.subscription.planName}
          onOpenSupport={
            schoolRole === 'direction' || schoolRole === 'administration'
              ? () => navigateToTarget({ pageId: 'admin_support', subTab: 'tickets' }, false)
              : undefined
          }
          onNavigate={(target) => navigateToTarget(target, false)}
        />
      )}

      {/* 7. ADMINISTRATION */}
      {(activePage === 'admin_documents' ||
        activePage === 'admin_onboarding' ||
        activePage === 'admin_import' ||
        activePage === 'admin_users' ||
        activePage === 'admin_school' ||
        activePage === 'admin_pedagogy' ||
        activePage === 'admin_support') && (
        <AdministrationHub
          activeSubTab={
            (activePage === 'admin_documents'
              ? 'documents'
              : ADMIN_TAB_BY_PAGE[activePage] || activeSubTab || 'pedagogy') as AdministrationSubTab
          }
          documentsSubTab={activePage === 'admin_documents' ? activeSubTab : undefined}
          schoolSubTab={activePage === 'admin_school' ? activeSubTab : undefined}
          supportSubTab={activePage === 'admin_support' ? activeSubTab : undefined}
          onSelectSubTab={(tab) => {
            setActiveSubTab(tab === 'documents' ? 'overview' : tab === 'support' ? 'tickets' : tab);
            setActivePage(ADMIN_PAGE_BY_TAB[tab]);
          }}
          schoolRole={schoolRole}
          classes={classes}
          teachers={teachers}
          settings={settings}
          academicYears={academicYears}
          selectedYearId={selectedYearId}
          saasContext={context}
          onSavedSettings={(next) => {
            setSettings(next);
            void refreshContext();
          }}
          onRefreshWorkspace={handleRefreshWorkspace}
          onNavigateModule={(target) => navigateToTarget(target, false)}
          onExitToDashboard={() => navigateToTarget({ pageId: 'unified_dashboard' }, false)}
        />
      )}
    </SchoolShell>
  );
}
