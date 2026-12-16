import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Building2, Check, SlidersHorizontal } from 'lucide-react';
import { CAPABILITIES_BENTO, SOLUTION_CARDS } from '../config/landingContent';
import type {
  InstitutionCategory,
  OrganizationStructure,
  PlanCode,
} from '../types/saas';

interface CapabilitiesBentoProps {
  selectedInstitutionType: InstitutionCategory;
  selectedStructure: OrganizationStructure;
  onSelectSolution: (payload: {
    institutionType: InstitutionCategory;
    organizationStructure: OrganizationStructure;
    recommendedPlanCode: PlanCode;
  }) => void;
  onRequestDemoForSolution: (payload: {
    institutionType: InstitutionCategory;
    organizationStructure: OrganizationStructure;
    recommendedPlanCode: PlanCode;
  }) => void;
}

export function CapabilitiesBento({
  selectedInstitutionType,
  selectedStructure,
  onSelectSolution,
  onRequestDemoForSolution,
}: CapabilitiesBentoProps) {
  const [selectedCardId, setSelectedCardId] = useState<string>(() => {
    if (selectedStructure === 'reseau_multi_campus') return 'sol_multicampus';
    const match = SOLUTION_CARDS.find((c) => c.institutionType === selectedInstitutionType);
    return match?.id ?? SOLUTION_CARDS[0].id;
  });
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const activeSolution =
    SOLUTION_CARDS.find((c) => c.id === selectedCardId) ?? SOLUTION_CARDS[0];

  const handleChooseCard = (cardId: string) => {
    setSelectedCardId(cardId);
    const card = SOLUTION_CARDS.find((c) => c.id === cardId);
    if (card) {
      onSelectSolution({
        institutionType: card.institutionType,
        organizationStructure: card.organizationStructure,
        recommendedPlanCode: card.recommendedPlanCode,
      });
    }
  };

  return (
    <>
      {/* Section Solutions par profil d'établissement */}
      <section id="solutions" className="py-20 sm:py-28 bg-white border-t border-slate-200/80 scroll-mt-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-12">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                Solutions par profil
              </p>
              <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                Une solution adaptée à votre établissement
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Sélectionnez votre profil d’établissement pour préconfigurer les modules adaptés,
                la structure organisationnelle et le pack recommandé en MAD.
              </p>
            </div>

            <a
              href="#configurateur"
              className="inline-flex items-center gap-2 self-start lg:self-auto px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 bg-[#F8FAFC] border border-slate-200 hover:border-slate-300 rounded-xl transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Configurer mon offre</span>
            </a>
          </div>

          {/* 4 cartes interactives */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SOLUTION_CARDS.map((card) => {
              const isSelected = card.id === activeSolution.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleChooseCard(card.id)}
                  aria-pressed={isSelected}
                  className={`text-left rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                    isSelected
                      ? 'bg-[#0B1120] text-white border-[#0B1120] shadow-lg'
                      : 'bg-[#F8FAFC] text-slate-900 border-slate-200 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="space-y-2.5">
                    <span
                      className={`inline-block text-[11px] font-medium ${
                        isSelected ? 'text-[#60A5FA]' : 'text-[#2563EB]'
                      }`}
                    >
                      {card.badge}
                    </span>
                    <h3
                      className={`text-base font-display font-bold leading-snug ${
                        isSelected ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {card.title}
                    </h3>
                    <p
                      className={`text-xs leading-relaxed ${
                        isSelected ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {card.headline}
                    </p>
                  </div>

                  <div
                    className={`pt-3 border-t flex items-center justify-between text-xs font-medium ${
                      isSelected
                        ? 'border-slate-800 text-[#60A5FA]'
                        : 'border-slate-200/80 text-slate-700'
                    }`}
                  >
                    <span>{isSelected ? 'Profil sélectionné' : 'Explorer ce profil'}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Détail du profil sélectionné */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#2563EB]">{activeSolution.badge}</span>
                  <span className="text-xs text-slate-500 font-medium">
                    {activeSolution.organizationStructure === 'reseau_multi_campus'
                      ? 'Déploiement multi-campus'
                      : 'Déploiement établissement'}
                  </span>
                </div>

                <h3 className="text-2xl font-display font-bold tracking-tight text-slate-900">
                  {activeSolution.title} — {activeSolution.headline}
                </h3>

                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  {activeSolution.description}
                </p>

                <ul className="pt-4 space-y-3 border-t border-slate-200/80">
                  {activeSolution.workflows.map((workflow) => (
                    <li
                      key={workflow}
                      className="flex items-start gap-3 text-sm text-slate-700 leading-snug"
                    >
                      <Check
                        className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{workflow}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <a
                  href="#configurateur"
                  onClick={() =>
                    onSelectSolution({
                      institutionType: activeSolution.institutionType,
                      organizationStructure: activeSolution.organizationStructure,
                      recommendedPlanCode: activeSolution.recommendedPlanCode,
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors whitespace-nowrap"
                >
                  <span>Simuler cette formule en MAD</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() =>
                    onRequestDemoForSolution({
                      institutionType: activeSolution.institutionType,
                      organizationStructure: activeSolution.organizationStructure,
                      recommendedPlanCode: activeSolution.recommendedPlanCode,
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Planifier une démonstration</span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[260px] lg:min-h-[360px] relative">
              {!failedImages[activeSolution.imageSrc] ? (
                <img
                  src={activeSolution.imageSrc}
                  alt={activeSolution.imageAlt}
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [activeSolution.imageSrc]: true }))
                  }
                  className="w-full h-full lg:absolute lg:inset-0 object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600">
                  <Building2 className="w-8 h-8 mb-3 text-slate-400" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-800">{activeSolution.title}</p>
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-transparent"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Section Fonctionnalités / Architecture Bento */}
      <section
        id="fonctionnalites"
        className="py-20 sm:py-28 bg-[#F8FAFC] border-t border-slate-200/80 scroll-mt-16"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
              Fonctionnalités connectées
            </p>
            <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Chaque service travaille sur la même source de vérité
            </h2>
            <p className="text-base text-slate-600 leading-relaxed">
              Six briques métier nativement reliées entre elles : des inscriptions et absences jusqu’aux
              bulletins PDF, reçus en MAD, documents intelligents et automatisations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {CAPABILITIES_BENTO.map((item) => (
              <article
                key={item.index}
                className={`group rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between gap-6 transition-colors duration-150 hover:border-slate-300 ${
                  item.span === 'wide' ? 'md:col-span-2' : 'md:col-span-1'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4 text-xs text-slate-500">
                    <span className="font-mono font-medium tabular-nums text-slate-900">
                      {item.index}
                    </span>
                    <span>{item.audience}</span>
                  </div>

                  <h3 className="text-xl font-display font-semibold tracking-tight text-slate-900">
                    {item.title}
                  </h3>

                  <p className="text-sm text-slate-600 leading-relaxed">{item.mechanism}</p>
                </div>

                <div className="pt-5 border-t border-slate-200/80 space-y-3">
                  <p className="text-xs font-medium text-slate-900">{item.outcome}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    {item.highlights.map((highlight, idx) => (
                      <span key={highlight} className="inline-flex items-center gap-3">
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        <span>{highlight}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
