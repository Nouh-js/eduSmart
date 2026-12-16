import { useMemo } from 'react';
import { ArrowRight, Check, Clock, Info, Layers, Sparkles } from 'lucide-react';
import {
  INSTITUTION_OPTIONS,
  ORGANIZATION_STRUCTURE_OPTIONS,
  formatMadAmount,
} from '../config/landingContent';
import { computeCyclePricingClient } from '../services/backofficeGateway';
import type {
  BillingCadence,
  InstitutionCategory,
  InstitutionTypeCatalogItem,
  OrganizationStructure,
  OrganizationStructureItem,
  PlanCode,
  PublicPlanCatalogItem,
  SaasModuleDefinition,
} from '../types/saas';

interface OfferConfiguratorSectionProps {
  plans: PublicPlanCatalogItem[];
  institutionTypes: InstitutionTypeCatalogItem[];
  organizationStructures: OrganizationStructureItem[];
  moduleCatalog: SaasModuleDefinition[];
  institutionType: InstitutionCategory;
  organizationStructure: OrganizationStructure;
  cadence: BillingCadence;
  estimatedStudents: number;
  campusCount: number;
  selectedModuleKeys: string[];
  selectedPlanCode: PlanCode;
  onChangeInstitutionType: (value: InstitutionCategory) => void;
  onChangeOrganizationStructure: (value: OrganizationStructure) => void;
  onChangeCadence: (value: BillingCadence) => void;
  onChangeEstimatedStudents: (value: number) => void;
  onChangeCampusCount: (value: number) => void;
  onToggleModuleKey: (key: string) => void;
  onSelectPlanCode: (code: PlanCode) => void;
  onRequestDemo: (planCode: PlanCode) => void;
  onRequestSubscription: (planCode: PlanCode) => void;
}

const PRIORITY_MODULE_KEYS = [
  'students_management',
  'pedagogical_management',
  'payments_management',
  'parents_portal',
  'teachers_portal',
  'documents_management',
  'automations',
  'ai_assistant',
];

const CADENCE_OPTIONS: Array<{ value: BillingCadence; label: string; sub: string }> = [
  { value: 'mensuel', label: 'Mensuel', sub: 'Cycle de 1 mois' },
  { value: 'trimestriel', label: 'Trimestriel', sub: 'Cycle de 3 mois' },
  { value: 'annuel', label: 'Annuel', sub: 'Cycle de 12 mois' },
];

export function OfferConfiguratorSection({
  plans,
  institutionTypes,
  organizationStructures,
  moduleCatalog,
  institutionType,
  organizationStructure,
  cadence,
  estimatedStudents,
  campusCount,
  selectedModuleKeys,
  selectedPlanCode,
  onChangeInstitutionType,
  onChangeOrganizationStructure,
  onChangeCadence,
  onChangeEstimatedStudents,
  onChangeCampusCount,
  onToggleModuleKey,
  onSelectPlanCode,
  onRequestDemo,
  onRequestSubscription,
}: OfferConfiguratorSectionProps) {
  const instOptions =
    institutionTypes.length > 0
      ? institutionTypes.map((t) => ({ value: t.code, label: t.shortLabel || t.label }))
      : INSTITUTION_OPTIONS;

  const structOptions =
    organizationStructures.length > 0
      ? organizationStructures.map((s) => ({
          value: s.code,
          label: s.label,
          description: s.description,
        }))
      : ORGANIZATION_STRUCTURE_OPTIONS;

  const availableModules = useMemo(() => {
    const filtered = moduleCatalog.filter(
      (m) =>
        m.implementationStatus === 'disponible' &&
        (m.applicableInstitutionTypes.includes('*') ||
          m.applicableInstitutionTypes.includes(institutionType))
    );
    const prioritized = filtered.filter((m) => PRIORITY_MODULE_KEYS.includes(m.key));
    return prioritized.length >= 4 ? prioritized : filtered.slice(0, 8);
  }, [moduleCatalog, institutionType]);

  const upcomingModules = useMemo(
    () =>
      moduleCatalog
        .filter(
          (m) =>
            m.implementationStatus === 'non_disponible' &&
            (m.applicableInstitutionTypes.includes('*') ||
              m.applicableInstitutionTypes.includes(institutionType))
        )
        .slice(0, 3),
    [moduleCatalog, institutionType]
  );

  const matchingPlans = useMemo(() => {
    const matched = plans.filter(
      (p) => p.institutionType === institutionType || p.institutionType === 'all'
    );
    return matched.length > 0 ? matched : plans;
  }, [plans, institutionType]);

  // Recommandation dynamique basée sur les données réelles du catalogue
  const recommendedPlan = useMemo(() => {
    if (organizationStructure === 'reseau_multi_campus' || campusCount > 1 || estimatedStudents > 3500) {
      return matchingPlans.find((p) => p.isCustomQuote) ?? matchingPlans[matchingPlans.length - 1];
    }

    const nonCustom = matchingPlans
      .filter((p) => !p.isCustomQuote)
      .sort((a, b) => a.monthlyPriceMad - b.monthlyPriceMad);

    const candidate = nonCustom.find((plan) => {
      const fitsCapacity = plan.maxStudents >= estimatedStudents;
      const fitsModules = selectedModuleKeys.every((key) => plan.features.includes(key));
      return fitsCapacity && fitsModules;
    });

    if (candidate) return candidate;
    return matchingPlans.find((p) => p.tierFamily === 'premium') ?? matchingPlans[matchingPlans.length - 1];
  }, [matchingPlans, organizationStructure, campusCount, estimatedStudents, selectedModuleKeys]);

  const activePlan =
    matchingPlans.find((p) => p.code === selectedPlanCode) ?? recommendedPlan ?? matchingPlans[0];

  const pricing = useMemo(
    () => computeCyclePricingClient(activePlan?.code || 'business', cadence, plans),
    [activePlan?.code, cadence, plans]
  );

  const missingModules = useMemo(() => {
    if (!activePlan) return [];
    return selectedModuleKeys.filter((k) => !activePlan.features.includes(k));
  }, [activePlan, selectedModuleKeys]);

  return (
    <section
      id="configurateur"
      className="py-20 sm:py-28 bg-white border-t border-slate-200/80 scroll-mt-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-10">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
            Simulateur connecté au catalogue
          </p>
          <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 [text-wrap:balance]">
            Trouvez la formule adaptée à votre établissement
          </h2>
          <p className="text-base text-slate-600 leading-relaxed">
            Configurez votre profil, votre effectif et vos modules prioritaires en 6 étapes.
            Les tarifs en MAD HT et la disponibilité des modules proviennent directement de notre catalogue SaaS.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Colonne gauche : 6 étapes interactives */}
          <div className="lg:col-span-7 space-y-6 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6 sm:p-8">
            {/* Étape 1 : Type d'établissement */}
            <div className="space-y-2.5">
              <StepLabel step="01" title="Type d’établissement" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {instOptions.map((opt) => {
                  const active = opt.value === institutionType;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeInstitutionType(opt.value)}
                      className={`px-3.5 py-2.5 text-left text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Étape 2 : Structure organisationnelle */}
            <div className="space-y-2.5">
              <StepLabel step="02" title="Structure organisationnelle" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {structOptions.map((opt) => {
                  const active = opt.value === organizationStructure;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeOrganizationStructure(opt.value)}
                      className={`px-3.5 py-2.5 text-left rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{opt.label}</span>
                      <span
                        className={`block mt-1 text-[11px] leading-snug ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Étape 3 & 4 : Effectif & Sites */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2 rounded-xl bg-white border border-slate-200 p-4">
                <StepLabel step="03" title="Effectif estimé d’apprenants" />
                <div className="flex items-center justify-between gap-3">
                  <input
                    type="range"
                    min={50}
                    max={5000}
                    step={50}
                    value={Math.min(5000, Math.max(50, estimatedStudents))}
                    onChange={(e) => onChangeEstimatedStudents(Number(e.target.value))}
                    aria-label="Effectif estimé d'apprenants"
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                  <input
                    type="number"
                    min={20}
                    max={50000}
                    value={estimatedStudents}
                    onChange={(e) =>
                      onChangeEstimatedStudents(Math.max(20, Number(e.target.value) || 20))
                    }
                    aria-label="Nombre exact d'apprenants"
                    className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums text-right border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl bg-white border border-slate-200 p-4">
                <StepLabel step="04" title="Nombre de campus / sites" />
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1.5">
                    {[1, 2, 3, 5].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => onChangeCampusCount(count)}
                        className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border cursor-pointer ${
                          campusCount === count
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {count === 5 ? '5+' : count}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={campusCount}
                    onChange={(e) => onChangeCampusCount(Math.max(1, Number(e.target.value) || 1))}
                    aria-label="Nombre de campus"
                    className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums text-right border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Étape 5 : Cycle de facturation */}
            <div className="space-y-2.5">
              <StepLabel step="05" title="Cycle de facturation (MAD HT)" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {CADENCE_OPTIONS.map((opt) => {
                  const active = opt.value === cadence;
                  const optPricing = activePlan
                    ? computeCyclePricingClient(activePlan.code, opt.value, plans)
                    : null;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeCadence(opt.value)}
                      className={`px-3.5 py-2.5 text-left rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{opt.label}</span>
                        {optPricing && optPricing.discountPercent > 0 && (
                          <span
                            className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            −{optPricing.discountPercent}%
                          </span>
                        )}
                      </div>
                      <span
                        className={`block mt-0.5 text-[11px] ${
                          active ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Étape 6 : Modules prioritaires disponibles */}
            <div className="space-y-3">
              <StepLabel step="06" title="Modules prioritaires souhaités" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {availableModules.map((mod) => {
                  const selected = selectedModuleKeys.includes(mod.key);
                  return (
                    <button
                      key={mod.key}
                      type="button"
                      onClick={() => onToggleModuleKey(mod.key)}
                      aria-pressed={selected}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 text-left text-xs rounded-xl border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-white border-[#2563EB] text-slate-900 font-medium shadow-xs'
                          : 'bg-white/70 border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <span className="truncate">{mod.label}</span>
                      <span
                        className={`w-4 h-4 rounded-md inline-flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#2563EB] text-white'
                            : 'border border-slate-300 bg-white'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {upcomingModules.length > 0 && (
                <div className="rounded-xl border border-amber-200/70 bg-amber-50/60 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-amber-900">
                  <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Modules en préparation (non inclus dans la tarification actuelle) :{' '}
                    {upcomingModules.map((m) => m.label).join(', ')}.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Colonne droite : Recommandation & Récapitulatif MAD */}
          <div className="lg:col-span-5 rounded-2xl bg-[#0B1120] text-slate-100 border border-slate-800 p-6 sm:p-8 space-y-6 lg:sticky lg:top-24">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA]">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {activePlan?.code === recommendedPlan?.code
                    ? 'Formule recommandée selon vos critères'
                    : 'Formule sélectionnée'}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-2xl font-display font-bold text-white">
                  {activePlan?.name || 'Business École'}
                </h3>
                {activePlan?.code !== recommendedPlan?.code && recommendedPlan && (
                  <button
                    type="button"
                    onClick={() => onSelectPlanCode(recommendedPlan.code)}
                    className="text-[11px] text-[#60A5FA] hover:text-white underline cursor-pointer"
                  >
                    Revenir à {recommendedPlan.name}
                  </button>
                )}
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{activePlan?.description}</p>
            </div>

            {/* Sélecteur rapide de pack dans le profil */}
            <div className="space-y-1.5">
              <label className="text-[11px] text-slate-400">
                Comparer un autre pack compatible :
              </label>
              <div className="flex flex-wrap gap-1.5">
                {matchingPlans.map((plan) => {
                  const active = plan.code === activePlan?.code;
                  return (
                    <button
                      key={plan.code}
                      type="button"
                      onClick={() => onSelectPlanCode(plan.code)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#2563EB] border-[#2563EB] text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {plan.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bloc Prix MAD */}
            <div className="rounded-xl bg-[#111827] border border-slate-800 p-5 space-y-3">
              {pricing.isCustomQuote ? (
                <div className="space-y-1">
                  <p className="text-2xl font-display font-bold text-white">Sur devis MAD</p>
                  <p className="text-xs text-slate-400">
                    Tarification calibrée pour {campusCount} campus et {estimatedStudents.toLocaleString('fr-FR')} apprenants.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <div>
                      <span className="text-3xl font-display font-bold font-mono tabular-nums text-white">
                        {formatMadAmount(pricing.unitMonthlyMad)}
                      </span>
                      <span className="text-xs text-slate-400 ml-1.5">HT / mois</span>
                    </div>
                    {pricing.discountPercent > 0 && (
                      <span className="text-xs font-mono tabular-nums text-emerald-400 font-medium">
                        Économie : {formatMadAmount(pricing.savingsMad)}
                      </span>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400">
                      Total cycle ({pricing.cycleMonths} mois)
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-white">
                      {formatMadAmount(pricing.totalCycleMad)} HT
                    </span>
                  </div>
                </>
              )}

              <div className="pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-3 text-[11px] text-slate-300">
                <div>
                  <span className="block text-slate-400">Capacité incluse</span>
                  <span className="font-mono tabular-nums font-medium">
                    {activePlan?.isCustomQuote
                      ? 'Multi-campus sur mesure'
                      : `${activePlan?.maxStudents.toLocaleString('fr-FR')} apprenants`}
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400">Quota IA Direction</span>
                  <span className="font-mono tabular-nums font-medium">
                    {activePlan && activePlan.aiMonthlyQuota > 0
                      ? `${activePlan.aiMonthlyQuota} req./mois`
                      : 'Non inclus'}
                  </span>
                </div>
              </div>
            </div>

            {missingModules.length > 0 && (
              <div className="rounded-xl bg-amber-950/40 border border-amber-700/40 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-200">
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Certains modules cochés nécessitent un pack supérieur ({missingModules.length} non inclus dans {activePlan?.name}).
                </span>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => onRequestSubscription(activePlan?.code || 'business')}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors cursor-pointer"
              >
                <span>
                  {pricing.isCustomQuote
                    ? 'Demander un devis sur mesure'
                    : 'Demander un abonnement'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onRequestDemo(activePlan?.code || 'business')}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-200 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-xl transition-colors cursor-pointer"
              >
                <Layers className="w-4 h-4 text-[#60A5FA]" aria-hidden="true" />
                <span>Demander une démo personnalisée</span>
              </button>

              <p className="text-[11px] text-slate-400 text-center">
                Toute souscription ou période d’essai est validée par notre équipe avant activation.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StepLabel({ step, title }: { step: string; title: string }) {
  return (
    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
      <span className="font-mono text-[#2563EB] tabular-nums">{step}.</span>
      <span>{title}</span>
    </div>
  );
}
