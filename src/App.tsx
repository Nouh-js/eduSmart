import { useEffect, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { ArrowRight, Play, SlidersHorizontal } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { SoftwarePreview } from './components/SoftwarePreview';
import { CapabilitiesBento } from './components/CapabilitiesBento';
import { OfferConfiguratorSection } from './components/OfferConfiguratorSection';
import { PricingSection } from './components/PricingSection';
import { EcosystemSection } from './components/EcosystemSection';
import { ConversionDrawer, type ConversionMode } from './components/ConversionDrawer';
import { Footer } from './components/Footer';
import { BackofficeErrorBoundary } from './components/backoffice/BackofficeErrorBoundary';
import { SuperAdminBackoffice } from './components/backoffice/SuperAdminBackoffice';
import { ActivateAccountPage } from './components/school/ActivateAccountPage';
import { SchoolLoginPage } from './components/school/SchoolLoginPage';
import { SchoolDashboard } from './components/school/SchoolDashboard';
import { TeacherPortal } from './components/teacher/TeacherPortal';
import { ParentPortal } from './components/parent/ParentPortal';
import {
  INSTITUTION_OPTIONS,
  ORGANIZATION_STRUCTURE_OPTIONS,
  PRICING_TIERS,
  loadLandingDraft,
  saveLandingDraft,
} from './config/landingContent';
import { getSchoolToken, publicApi } from './services/apiClient';
import type {
  BillingCadence,
  InstitutionCategory,
  InstitutionTypeCatalogItem,
  OrganizationStructure,
  OrganizationStructureItem,
  PlanCode,
  PublicPlanCatalogItem,
  SaasModuleDefinition,
  SchoolContextResponse,
  SchoolRole,
  SubscriptionPlanId,
} from './types/saas';

type AppRoute =
  | 'landing'
  | 'super_admin'
  | 'activate'
  | 'school_login'
  | 'school_forgot'
  | 'school_reset'
  | 'school_dashboard'
  | 'teacher_dashboard'
  | 'parent_dashboard';

function getDefaultRouteForRole(role?: SchoolRole): string {
  if (role === 'enseignant') return '/teacher/dashboard';
  if (role === 'parent') return '/parent/dashboard';
  return '/school/dashboard';
}

function resolveRouteState(): { route: AppRoute; token: string } {
  if (typeof window === 'undefined') return { route: 'landing', token: '' };
  const path = window.location.pathname;
  const hash = window.location.hash;
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';

  if (path === '/admin' || hash.startsWith('#/admin')) {
    return { route: 'super_admin', token: '' };
  }
  if (path === '/activate') {
    return { route: 'activate', token };
  }
  if (path === '/school/login') {
    return { route: 'school_login', token: '' };
  }
  if (path === '/school/forgot-password') {
    return { route: 'school_forgot', token: '' };
  }
  if (path === '/school/reset-password') {
    return { route: 'school_reset', token };
  }
  if (path === '/teacher/dashboard') {
    return { route: 'teacher_dashboard', token: '' };
  }
  if (path === '/parent/dashboard') {
    return { route: 'parent_dashboard', token: '' };
  }
  if (path === '/school/dashboard') {
    return { route: 'school_dashboard', token: '' };
  }
  return { route: 'landing', token: '' };
}

const FALLBACK_PLANS: PublicPlanCatalogItem[] = PRICING_TIERS.map((t, idx) => ({
  id: t.id,
  code: t.code,
  name: t.name,
  institutionType: t.institutionType,
  tierFamily: t.tierFamily,
  monthlyPriceMad: t.monthlyPriceMad,
  quarterlyMonthlyPriceMad: t.quarterlyMonthlyPriceMad,
  annualMonthlyPriceMad: t.annualMonthlyPriceMad,
  maxStudents: t.maxStudents,
  aiMonthlyQuota: t.aiMonthlyQuota,
  supportTier: t.supportTier,
  isCustomQuote: t.isCustomQuote,
  isActive: true,
  displayOrder: (idx + 1) * 10,
  description: t.description,
  features: t.features,
  plannedFeatures: t.plannedFeatures,
  currency: 'MAD',
}));

const FALLBACK_INSTITUTION_TYPES: InstitutionTypeCatalogItem[] = INSTITUTION_OPTIONS.map((o) => ({
  code: o.value,
  label: o.label,
  shortLabel: o.label,
  audienceLabel: o.label,
  defaultLevels: [],
  description: '',
  isSystem: true,
  isActive: true,
}));

const FALLBACK_STRUCTURES: OrganizationStructureItem[] = ORGANIZATION_STRUCTURE_OPTIONS.map(
  (s) => ({
    code: s.value,
    label: s.label,
    shortLabel: s.label,
    description: s.description,
  })
);

export default function App() {
  const [routeState, setRouteState] = useState(resolveRouteState);
  const [schoolContext, setSchoolContext] = useState<SchoolContextResponse | null>(null);

  const initialDraft = loadLandingDraft();
  const [catalogPlans, setCatalogPlans] = useState<PublicPlanCatalogItem[]>(FALLBACK_PLANS);
  const [institutionTypes, setInstitutionTypes] =
    useState<InstitutionTypeCatalogItem[]>(FALLBACK_INSTITUTION_TYPES);
  const [organizationStructures, setOrganizationStructures] =
    useState<OrganizationStructureItem[]>(FALLBACK_STRUCTURES);
  const [moduleCatalog, setModuleCatalog] = useState<SaasModuleDefinition[]>([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<ConversionMode>('demo');
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId>(
    initialDraft?.planCode || 'business'
  );
  const [billingCadence, setBillingCadence] = useState<BillingCadence>(
    initialDraft?.cadence || 'annuel'
  );
  const [institutionType, setInstitutionType] = useState<InstitutionCategory>(
    initialDraft?.institutionType || 'primaire_college_lycee'
  );
  const [organizationStructure, setOrganizationStructure] = useState<OrganizationStructure>(
    initialDraft?.organizationStructure || 'etablissement_unique'
  );
  const [estimatedStudents, setEstimatedStudents] = useState<number>(
    initialDraft?.estimatedStudents || 650
  );
  const [campusCount, setCampusCount] = useState<number>(initialDraft?.campusCount || 1);
  const [selectedModuleKeys, setSelectedModuleKeys] = useState<string[]>(
    initialDraft?.selectedModuleKeys || [
      'students_management',
      'pedagogical_management',
      'payments_management',
      'parents_portal',
      'documents_management',
    ]
  );

  useEffect(() => {
    const sync = () => setRouteState(resolveRouteState());
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  useEffect(() => {
    if (routeState.route !== 'landing') return;
    let active = true;
    publicApi
      .getPlansCatalog()
      .then((catalog) => {
        if (!active) return;
        if (catalog.plans?.length) setCatalogPlans(catalog.plans);
        if (catalog.institutionTypes?.length) setInstitutionTypes(catalog.institutionTypes);
        if (catalog.organizationStructures?.length) {
          setOrganizationStructures(catalog.organizationStructures);
        }
        if (catalog.moduleCatalog?.length) setModuleCatalog(catalog.moduleCatalog);
      })
      .catch(() => {
        // Fallback transparent sur FALLBACK_PLANS
      });
    return () => {
      active = false;
    };
  }, [routeState.route]);

  useEffect(() => {
    if (routeState.route !== 'landing') return;
    saveLandingDraft({
      institutionType,
      organizationStructure,
      cadence: billingCadence,
      planCode: selectedPlanId,
      estimatedStudents,
      campusCount,
      selectedModuleKeys,
    });
  }, [
    routeState.route,
    institutionType,
    organizationStructure,
    billingCadence,
    selectedPlanId,
    estimatedStudents,
    campusCount,
    selectedModuleKeys,
  ]);

  const navigateToPath = (pathWithQuery: string) => {
    window.history.pushState(null, '', pathWithQuery);
    setRouteState(resolveRouteState());
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const navigateToSuperAdmin = () => navigateToPath('/admin');
  const navigateToLanding = () => navigateToPath('/');

  const handleChangeInstitutionType = (nextType: InstitutionCategory) => {
    setInstitutionType(nextType);
    const matching = catalogPlans.filter(
      (p) => p.institutionType === nextType || p.institutionType === 'all'
    );
    if (matching.length > 0 && !matching.some((p) => p.code === selectedPlanId)) {
      const preferred = matching.find((p) => p.tierFamily === 'business') || matching[0];
      setSelectedPlanId(preferred.code);
    }
  };

  const handleToggleModuleKey = (key: string) => {
    setSelectedModuleKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const openDemoDrawer = (payload?: {
    institutionType?: InstitutionCategory;
    organizationStructure?: OrganizationStructure;
    planCode?: PlanCode;
  }) => {
    if (payload?.institutionType) setInstitutionType(payload.institutionType);
    if (payload?.organizationStructure) setOrganizationStructure(payload.organizationStructure);
    if (payload?.planCode) setSelectedPlanId(payload.planCode);
    setDrawerMode('demo');
    setDrawerOpen(true);
  };

  const openSubscriptionDrawer = (planId: SubscriptionPlanId) => {
    setSelectedPlanId(planId);
    setDrawerMode('subscription');
    setDrawerOpen(true);
  };

  const handleSchoolAuthenticated = (ctx: SchoolContextResponse) => {
    setSchoolContext(ctx);
    navigateToPath(getDefaultRouteForRole(ctx.user.schoolRole));
  };

  const handleRedirectRolePortal = (ctx: SchoolContextResponse) => {
    setSchoolContext(ctx);
    navigateToPath(getDefaultRouteForRole(ctx.user.schoolRole));
  };

  if (routeState.route === 'super_admin') {
    return (
      <BackofficeErrorBoundary onResetView={navigateToLanding}>
        <SuperAdminBackoffice
          onBackToLanding={navigateToLanding}
          onNavigatePath={navigateToPath}
        />
      </BackofficeErrorBoundary>
    );
  }

  if (routeState.route === 'activate') {
    return (
      <ActivateAccountPage
        token={routeState.token}
        onGoToSchoolLogin={() => navigateToPath('/school/login')}
        onBackToLanding={navigateToLanding}
      />
    );
  }

  if (
    routeState.route === 'school_login' ||
    routeState.route === 'school_forgot' ||
    routeState.route === 'school_reset'
  ) {
    const mode =
      routeState.route === 'school_forgot'
        ? 'forgot'
        : routeState.route === 'school_reset'
        ? 'reset'
        : 'login';

    return (
      <SchoolLoginPage
        mode={mode}
        resetToken={routeState.token}
        onAuthenticated={handleSchoolAuthenticated}
        onNavigateMode={(nextMode, token) => {
          if (nextMode === 'forgot') navigateToPath('/school/forgot-password');
          else if (nextMode === 'reset')
            navigateToPath(`/school/reset-password?token=${encodeURIComponent(token || '')}`);
          else navigateToPath('/school/login');
        }}
        onBackToLanding={navigateToLanding}
      />
    );
  }

  if (
    routeState.route === 'school_dashboard' ||
    routeState.route === 'teacher_dashboard' ||
    routeState.route === 'parent_dashboard'
  ) {
    if (!getSchoolToken()) {
      return (
        <SchoolLoginPage
          mode="login"
          onAuthenticated={handleSchoolAuthenticated}
          onNavigateMode={(nextMode, token) => {
            if (nextMode === 'forgot') navigateToPath('/school/forgot-password');
            else if (nextMode === 'reset')
              navigateToPath(`/school/reset-password?token=${encodeURIComponent(token || '')}`);
            else navigateToPath('/school/login');
          }}
          onBackToLanding={navigateToLanding}
        />
      );
    }

    const activeRole = schoolContext?.user.schoolRole;

    if (routeState.route === 'teacher_dashboard' || activeRole === 'enseignant') {
      if (routeState.route !== 'teacher_dashboard' && activeRole === 'enseignant') {
        window.history.replaceState(null, '', '/teacher/dashboard');
      }
      return (
        <TeacherPortal
          initialContext={schoolContext}
          onRequireLogin={() => {
            setSchoolContext(null);
            navigateToPath('/school/login');
          }}
          onRedirectToRolePortal={handleRedirectRolePortal}
          onBackToLanding={navigateToLanding}
        />
      );
    }

    if (routeState.route === 'parent_dashboard' || activeRole === 'parent') {
      if (routeState.route !== 'parent_dashboard' && activeRole === 'parent') {
        window.history.replaceState(null, '', '/parent/dashboard');
      }
      return (
        <ParentPortal
          initialContext={schoolContext}
          onRequireLogin={() => {
            setSchoolContext(null);
            navigateToPath('/school/login');
          }}
          onRedirectToRolePortal={handleRedirectRolePortal}
          onBackToLanding={navigateToLanding}
        />
      );
    }

    return (
      <SchoolDashboard
        initialContext={schoolContext}
        onRequireLogin={() => {
          setSchoolContext(null);
          navigateToPath('/school/login');
        }}
        onRedirectToRolePortal={handleRedirectRolePortal}
        onBackToLanding={navigateToLanding}
      />
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div id="top" className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
        <Navbar
          onRequestDemo={() => openDemoDrawer()}
          onOpenSchoolLogin={() => navigateToPath('/school/login')}
        />

        <main className="flex-1">
          {/* Hero + Aperçu logiciel interactif */}
          <section className="relative overflow-hidden architectural-grid pt-14 pb-20 sm:pt-20 sm:pb-28">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-white via-white/75 to-transparent"
            />

            <div className="relative mx-auto max-w-6xl px-4 sm:px-6 space-y-14">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="max-w-3xl mx-auto text-center space-y-5"
              >
                <p className="text-xs sm:text-sm font-semibold text-[#2563EB]">
                  La plateforme intelligente pour les établissements d’enseignement
                </p>

                <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-display font-bold tracking-tight text-slate-900 leading-[1.08] [text-wrap:balance]">
                  Une nouvelle façon de gérer votre établissement.
                </h1>

                <p className="max-w-2xl mx-auto text-base sm:text-lg text-slate-600 leading-relaxed">
                  Centralisez inscriptions, absences, bulletins PDF, paiements en MAD, portails
                  Parents &amp; Enseignants, documents intelligents et automatisations au sein d’une
                  plateforme SaaS pensée pour les écoles, universités et centres de formation.
                </p>

                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => openDemoDrawer()}
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                  >
                    <span>Demander une démonstration</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>

                  <a
                    href="#configurateur"
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-slate-800 hover:text-slate-950 bg-white border border-slate-200 hover:border-slate-300 rounded-xl transition-colors duration-150 whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                    <span>Simuler mon tarif MAD</span>
                  </a>

                  <a
                    href="#apercu"
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors duration-150 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                    <span>Aperçu produit</span>
                  </a>
                </div>
              </motion.div>

              <motion.div
                id="apercu"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                className="scroll-mt-24"
              >
                <SoftwarePreview />
              </motion.div>
            </div>
          </section>

          <CapabilitiesBento
            selectedInstitutionType={institutionType}
            selectedStructure={organizationStructure}
            onSelectSolution={({
              institutionType: nextType,
              organizationStructure: nextStructure,
              recommendedPlanCode,
            }) => {
              setInstitutionType(nextType);
              setOrganizationStructure(nextStructure);
              setSelectedPlanId(recommendedPlanCode);
            }}
            onRequestDemoForSolution={({
              institutionType: nextType,
              organizationStructure: nextStructure,
              recommendedPlanCode,
            }) =>
              openDemoDrawer({
                institutionType: nextType,
                organizationStructure: nextStructure,
                planCode: recommendedPlanCode,
              })
            }
          />

          <OfferConfiguratorSection
            plans={catalogPlans}
            institutionTypes={institutionTypes}
            organizationStructures={organizationStructures}
            moduleCatalog={moduleCatalog}
            institutionType={institutionType}
            organizationStructure={organizationStructure}
            cadence={billingCadence}
            estimatedStudents={estimatedStudents}
            campusCount={campusCount}
            selectedModuleKeys={selectedModuleKeys}
            selectedPlanCode={selectedPlanId}
            onChangeInstitutionType={handleChangeInstitutionType}
            onChangeOrganizationStructure={setOrganizationStructure}
            onChangeCadence={setBillingCadence}
            onChangeEstimatedStudents={setEstimatedStudents}
            onChangeCampusCount={setCampusCount}
            onToggleModuleKey={handleToggleModuleKey}
            onSelectPlanCode={setSelectedPlanId}
            onRequestDemo={(code) => openDemoDrawer({ planCode: code })}
            onRequestSubscription={openSubscriptionDrawer}
          />

          <PricingSection
            plans={catalogPlans}
            institutionTypes={institutionTypes}
            moduleCatalog={moduleCatalog}
            selectedInstitutionType={institutionType}
            onChangeInstitutionType={handleChangeInstitutionType}
            cadence={billingCadence}
            onChangeCadence={setBillingCadence}
            onSelectPlan={openSubscriptionDrawer}
          />

          <EcosystemSection
            onOpenDemo={() => openDemoDrawer()}
            onOpenConfigurator={() => {}}
          />
        </main>

        <Footer
          onRequestDemo={() => openDemoDrawer()}
          onOpenSuperAdmin={navigateToSuperAdmin}
          onOpenSchoolPortal={() => navigateToPath('/school/login')}
          onProspectRecorded={() => {}}
        />

        <ConversionDrawer
          open={drawerOpen}
          mode={drawerMode}
          plans={catalogPlans}
          institutionTypes={institutionTypes}
          organizationStructures={organizationStructures}
          initialPlanId={selectedPlanId}
          initialCadence={billingCadence}
          initialInstitutionType={institutionType}
          initialOrganizationStructure={organizationStructure}
          initialEstimatedStudents={estimatedStudents}
          initialCampusCount={campusCount}
          onClose={() => setDrawerOpen(false)}
          onSubmitted={() => {}}
        />
      </div>
    </MotionConfig>
  );
}
