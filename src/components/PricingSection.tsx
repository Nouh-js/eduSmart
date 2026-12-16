import { useMemo } from 'react';
import { Check, Clock } from 'lucide-react';
import {
  INSTITUTION_OPTIONS,
  PRICING_COMPARISON,
  formatMadAmount,
  formatTierPrice,
} from '../config/landingContent';
import { computeCyclePricingClient } from '../services/backofficeGateway';
import type {
  BillingCadence,
  InstitutionCategory,
  InstitutionTypeCatalogItem,
  PublicPlanCatalogItem,
  SaasModuleDefinition,
  SubscriptionPlanId,
} from '../types/saas';

interface PricingSectionProps {
  plans: PublicPlanCatalogItem[];
  institutionTypes: InstitutionTypeCatalogItem[];
  moduleCatalog: SaasModuleDefinition[];
  selectedInstitutionType: InstitutionCategory;
  onChangeInstitutionType: (inst: InstitutionCategory) => void;
  cadence: BillingCadence;
  onChangeCadence: (cadence: BillingCadence) => void;
  onSelectPlan: (planId: SubscriptionPlanId) => void;
}

const SUPPORT_LABELS: Record<string, string> = {
  standard: 'Support standard',
  prioritaire: 'Support prioritaire',
  dedie: 'Support dédié',
};

export function PricingSection({
  plans,
  institutionTypes,
  moduleCatalog,
  selectedInstitutionType,
  onChangeInstitutionType,
  cadence,
  onChangeCadence,
  onSelectPlan,
}: PricingSectionProps) {
  const effectiveInstitutionTypes =
    institutionTypes.length > 0
      ? institutionTypes
      : INSTITUTION_OPTIONS.map((o) => ({
          code: o.value,
          label: o.label,
          shortLabel: o.label,
          audienceLabel: o.label,
          defaultLevels: [],
          description: '',
          isSystem: true,
          isActive: true,
        }));

  const moduleMap = useMemo(() => {
    const map = new Map<string, SaasModuleDefinition>();
    for (const m of moduleCatalog) map.set(m.key, m);
    return map;
  }, [moduleCatalog]);

  const visiblePlans = useMemo(() => {
    const matching = plans.filter(
      (p) => p.institutionType === selectedInstitutionType || p.institutionType === 'all'
    );
    if (matching.length > 0) return matching;
    return plans.filter(
      (p) => p.institutionType === 'primaire_college_lycee' || p.institutionType === 'all'
    );
  }, [plans, selectedInstitutionType]);

  const corePlansForMatrix = useMemo(
    () => visiblePlans.filter((p) => !p.isCustomQuote).slice(0, 3),
    [visiblePlans]
  );

  const implementedModulesForType = useMemo(() => {
    return moduleCatalog.filter(
      (m) =>
        m.implementationStatus === 'disponible' &&
        (m.applicableInstitutionTypes.includes('*') ||
          m.applicableInstitutionTypes.includes(selectedInstitutionType))
    );
  }, [moduleCatalog, selectedInstitutionType]);

  // Calcule la remise maximale réellement observée dans le catalogue pour le badge de cycle
  const maxCycleDiscount = useMemo(() => {
    const nonCustom = visiblePlans.filter((p) => !p.isCustomQuote);
    let quarterlyMax = 0;
    let annualMax = 0;
    for (const p of nonCustom) {
      quarterlyMax = Math.max(
        quarterlyMax,
        computeCyclePricingClient(p.code, 'trimestriel', plans).discountPercent
      );
      annualMax = Math.max(
        annualMax,
        computeCyclePricingClient(p.code, 'annuel', plans).discountPercent
      );
    }
    return { quarterlyMax, annualMax };
  }, [visiblePlans, plans]);

  const activeInstMeta = effectiveInstitutionTypes.find(
    (t) => t.code === selectedInstitutionType
  );

  return (
    <section
      id="tarifs"
      className="py-20 sm:py-28 bg-[#F8FAFC] border-t border-slate-200/80 scroll-mt-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-12">
        {/* En-tête & sélecteur 3 cycles : Mensuel / Trimestriel / Annuel */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
              Tarification transparente en Dirhams (MAD)
            </p>
            <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Des offres adaptées à vos besoins
            </h2>
            <p className="text-base text-slate-600 leading-relaxed">
              Choisissez votre rythme de facturation — mensuel, trimestriel ou annuel — et comparez
              les modules réellement inclus pour votre type d’établissement.
            </p>
          </div>

          <div
            role="group"
            aria-label="Cycle de facturation"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl self-start md:self-auto"
          >
            <button
              type="button"
              onClick={() => onChangeCadence('mensuel')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cadence === 'mensuel'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mensuel
            </button>
            <button
              type="button"
              onClick={() => onChangeCadence('trimestriel')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cadence === 'trimestriel'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Trimestriel
              {maxCycleDiscount.quarterlyMax > 0
                ? ` · jusqu’à −${maxCycleDiscount.quarterlyMax}%`
                : ''}
            </button>
            <button
              type="button"
              onClick={() => onChangeCadence('annuel')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cadence === 'annuel'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Annuel
              {maxCycleDiscount.annualMax > 0
                ? ` · jusqu’à −${maxCycleDiscount.annualMax}%`
                : ''}
            </button>
          </div>
        </div>

        {/* Sélecteur de type d'établissement */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div
            role="tablist"
            aria-label="Type d'établissement"
            className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-xl self-start"
          >
            {effectiveInstitutionTypes.map((inst) => {
              const active = inst.code === selectedInstitutionType;
              return (
                <button
                  key={inst.code}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeInstitutionType(inst.code)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {inst.shortLabel || inst.label}
                </button>
              );
            })}
          </div>
          {activeInstMeta?.audienceLabel && (
            <p className="text-xs text-slate-500">{activeInstMeta.audienceLabel}</p>
          )}
        </div>

        {/* Cartes des formules */}
        <div
          className={`grid grid-cols-1 gap-6 items-stretch ${
            visiblePlans.length >= 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'lg:grid-cols-3'
          }`}
        >
          {visiblePlans.map((tier) => {
            const isFeatured = tier.tierFamily === 'business';
            const pricing = computeCyclePricingClient(tier.code, cadence, plans);
            const topFeatures = tier.features.slice(0, 6);
            const remainingCount = Math.max(0, tier.features.length - topFeatures.length);

            return (
              <div
                key={tier.code}
                className={`rounded-2xl p-6 flex flex-col justify-between gap-6 transition-colors ${
                  isFeatured
                    ? 'bg-[#0B1120] text-slate-100 border border-slate-800 shadow-xl'
                    : 'bg-white text-slate-900 border border-slate-200'
                }`}
              >
                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3
                        className={`text-lg font-display font-bold ${
                          isFeatured ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {tier.name}
                      </h3>
                      {isFeatured && (
                        <span className="text-[11px] font-medium text-[#60A5FA]">Populaire</span>
                      )}
                    </div>
                    <p
                      className={`text-xs font-medium ${
                        isFeatured ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {tier.isCustomQuote
                        ? 'Réseau multi-campus & déploiement sur mesure'
                        : `Jusqu’à ${new Intl.NumberFormat('fr-FR').format(tier.maxStudents)} apprenants`}
                    </p>
                  </div>

                  <div
                    className={`pb-5 border-b ${
                      isFeatured ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span
                        className={`text-3xl font-display font-bold font-mono tabular-nums tracking-tight ${
                          isFeatured ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {formatTierPrice(tier, cadence)}
                      </span>
                      {!tier.isCustomQuote && (
                        <span
                          className={`text-xs ${
                            isFeatured ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          HT / mois
                        </span>
                      )}
                    </div>

                    {!tier.isCustomQuote && cadence !== 'mensuel' && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
                        <span
                          className={`font-mono tabular-nums ${
                            isFeatured ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {formatMadAmount(pricing.totalCycleMad)} HT / {pricing.cycleMonths} mois
                        </span>
                        {pricing.savingsMad > 0 && (
                          <span
                            className={`font-mono tabular-nums font-medium ${
                              isFeatured ? 'text-emerald-400' : 'text-emerald-700'
                            }`}
                          >
                            (−{pricing.discountPercent}% · {formatMadAmount(pricing.savingsMad)} d’économie)
                          </span>
                        )}
                      </div>
                    )}

                    <div
                      className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums ${
                        isFeatured ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      <span>{SUPPORT_LABELS[tier.supportTier] || tier.supportTier}</span>
                      <span>·</span>
                      <span>
                        {tier.aiMonthlyQuota > 0
                          ? `${tier.aiMonthlyQuota} req. IA/mois`
                          : 'IA Direction : non incluse'}
                      </span>
                    </div>

                    <p
                      className={`mt-3 text-xs leading-relaxed ${
                        isFeatured ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {tier.description}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <p
                      className={`text-[11px] font-semibold uppercase tracking-wide ${
                        isFeatured ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      Modules inclus ({tier.features.length})
                    </p>
                    <ul className="space-y-2">
                      {topFeatures.map((key) => {
                        const mod = moduleMap.get(key);
                        return (
                          <li
                            key={key}
                            className={`flex items-start gap-2 text-xs leading-snug ${
                              isFeatured ? 'text-slate-200' : 'text-slate-700'
                            }`}
                          >
                            <Check
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                isFeatured ? 'text-[#60A5FA]' : 'text-[#2563EB]'
                              }`}
                              aria-hidden="true"
                            />
                            <span>{mod?.label || key}</span>
                          </li>
                        );
                      })}
                      {remainingCount > 0 && (
                        <li
                          className={`text-[11px] pl-5 ${
                            isFeatured ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          + {remainingCount} autre(s) module(s) opérationnel(s)
                        </li>
                      )}
                    </ul>

                    {tier.plannedFeatures.length > 0 && (
                      <div
                        className={`mt-3 pt-3 border-t space-y-1.5 ${
                          isFeatured ? 'border-slate-800' : 'border-slate-100'
                        }`}
                      >
                        <p
                          className={`text-[11px] font-medium flex items-center gap-1.5 ${
                            isFeatured ? 'text-amber-300' : 'text-amber-700'
                          }`}
                        >
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          En préparation (non activés)
                        </p>
                        <ul className="space-y-1">
                          {tier.plannedFeatures.slice(0, 2).map((key) => {
                            const mod = moduleMap.get(key);
                            return (
                              <li
                                key={key}
                                className={`text-[11px] leading-snug ${
                                  isFeatured ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                • {mod?.label || key}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectPlan(tier.code)}
                  className={`w-full min-h-[44px] px-4 py-2.5 text-sm font-medium rounded-xl transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                    isFeatured
                      ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {tier.isCustomQuote ? 'Demander un devis MAD' : `Choisir ${tier.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Matrice comparative dynamique */}
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-base font-display font-semibold text-slate-900">
              Comparatif des modules réellement disponibles (
              {activeInstMeta?.shortLabel || 'Établissements'})
            </h3>
            <span className="text-xs text-slate-500">Montants en MAD HT · Cycle {cadence}</span>
          </div>
          <div className="overflow-x-auto">
            {implementedModulesForType.length > 0 && corePlansForMatrix.length > 0 ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Critère / Module</th>
                    {corePlansForMatrix.map((p) => (
                      <th
                        key={p.code}
                        className={`py-3 px-4 ${
                          p.tierFamily === 'business' ? 'text-[#1D4ED8]' : ''
                        }`}
                      >
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-xs sm:text-sm">
                  <tr className="bg-slate-50/60">
                    <td className="py-3 px-6 font-medium text-slate-900">
                      Tarif mensuel ({cadence})
                    </td>
                    {corePlansForMatrix.map((p) => (
                      <td
                        key={p.code}
                        className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900"
                      >
                        {formatTierPrice(p, cadence)}
                      </td>
                    ))}
                  </tr>
                  {cadence !== 'mensuel' && (
                    <tr className="bg-slate-50/60">
                      <td className="py-3 px-6 font-medium text-slate-900">
                        Total facturé ({cadence === 'trimestriel' ? '3 mois' : '12 mois'})
                      </td>
                      {corePlansForMatrix.map((p) => {
                        const pr = computeCyclePricingClient(p.code, cadence, plans);
                        return (
                          <td
                            key={p.code}
                            className="py-3 px-4 font-mono tabular-nums text-slate-700"
                          >
                            {formatMadAmount(pr.totalCycleMad)}
                          </td>
                        );
                      })}
                    </tr>
                  )}
                  <tr className="bg-slate-50/60">
                    <td className="py-3 px-6 font-medium text-slate-900">Quota Assistant IA</td>
                    {corePlansForMatrix.map((p) => (
                      <td key={p.code} className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {p.aiMonthlyQuota > 0 ? `${p.aiMonthlyQuota} / mois` : 'Non inclus'}
                      </td>
                    ))}
                  </tr>
                  {implementedModulesForType.map((mod) => (
                    <tr key={mod.key} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-6 font-medium text-slate-900">{mod.label}</td>
                      {corePlansForMatrix.map((p) => {
                        const included = p.features.includes(mod.key);
                        return (
                          <td
                            key={p.code}
                            className={`py-3 px-4 ${
                              included ? 'text-emerald-700 font-medium' : 'text-slate-400'
                            }`}
                          >
                            {included ? 'Inclus' : 'Non inclus'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Critère opérationnel</th>
                    <th className="py-3 px-4">Essentiel</th>
                    <th className="py-3 px-4 text-[#1D4ED8]">Business</th>
                    <th className="py-3 px-6">Premium AI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-sm">
                  {PRICING_COMPARISON.map((row) => (
                    <tr key={row.criterion} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-6 font-medium text-slate-900">{row.criterion}</td>
                      <td className="py-3.5 px-4 text-slate-600">{row.starter}</td>
                      <td className="py-3.5 px-4 text-slate-900 font-medium">{row.business}</td>
                      <td className="py-3.5 px-6 text-slate-600">{row.premium_ai}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
