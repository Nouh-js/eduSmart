import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Clock,
  CreditCard,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { FAQ_ITEMS, HOW_IT_WORKS_STEPS } from '../config/landingContent';

interface EcosystemSectionProps {
  onOpenDemo: () => void;
  onOpenConfigurator: () => void;
}

const REASSURANCE_PILLARS = [
  {
    icon: Lock,
    title: 'Isolation multi-tenant stricte',
    description:
      'Chaque établissement dispose d’un périmètre de données cloisonné et d’un contrôle d’accès par rôle (Direction, Administration, Enseignants, Parents).',
  },
  {
    icon: CreditCard,
    title: 'Facturation claire en Dirhams (MAD)',
    description:
      'Aucun frais caché : tarifs HT transparents selon votre effectif et votre cycle mensuel, trimestriel ou annuel.',
  },
  {
    icon: Clock,
    title: 'Essais gratuits encadrés & données conservées',
    description:
      'Après démonstration, notre équipe peut ouvrir un essai gratuit de 7 à 30 jours. À l’échéance, vos données scolaires restent intactes.',
  },
  {
    icon: ShieldCheck,
    title: 'Validation humaine avant activation',
    description:
      'Chaque souscription ou évolution de pack est vérifiée avec votre direction pour garantir un paramétrage sans rupture.',
  },
];

export function EcosystemSection({
  onOpenDemo,
  onOpenConfigurator,
}: EcosystemSectionProps) {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  return (
    <>
      {/* Comment ça marche */}
      <section
        id="comment-ca-marche"
        className="py-20 sm:py-28 bg-white border-t border-slate-200/80 scroll-mt-16"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-14">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                Comment ça marche
              </p>
              <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                De la démonstration au déploiement de votre établissement
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Un parcours maîtrisé en quatre étapes, sans interruption de votre organisation
                scolaire et avec un accompagnement dédié.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto shrink-0">
              <a
                href="#configurateur"
                onClick={onOpenConfigurator}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 bg-[#F8FAFC] border border-slate-200 hover:border-slate-300 rounded-xl transition-colors whitespace-nowrap"
              >
                <span>Simuler mon tarif MAD</span>
              </a>
              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Demander une démonstration</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {HOW_IT_WORKS_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6 space-y-3"
              >
                <span className="inline-block font-mono text-xs font-semibold tabular-nums text-[#2563EB]">
                  Étape {item.step}
                </span>
                <h3 className="text-base font-display font-bold text-slate-900">{item.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>

          {/* Bloc Réassurance honnête (zéro faux témoignage ou badge inventé) */}
          <div className="rounded-2xl border border-slate-200 bg-[#0B1120] text-slate-100 p-6 sm:p-10 space-y-8">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#60A5FA]">
                Engagements plateforme
              </p>
              <h3 className="text-2xl font-display font-bold text-white">
                Conçue pour la fiabilité opérationnelle et la souveraineté de vos données
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {REASSURANCE_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div key={pillar.title} className="space-y-2.5">
                    <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-[#60A5FA]">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h4 className="text-sm font-semibold text-white">{pillar.title}</h4>
                    <p className="text-xs text-slate-400 leading-relaxed">{pillar.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section
        id="faq"
        className="py-20 sm:py-24 bg-[#F8FAFC] border-t border-slate-200/80 scroll-mt-16"
      >
        <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-10">
          <div className="text-center space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
              Questions fréquentes
            </p>
            <h2 className="text-3xl font-display font-bold tracking-tight text-slate-900">
              Tout savoir avant de démarrer
            </h2>
          </div>

          <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors cursor-pointer"
                  >
                    <span className="text-sm sm:text-base font-medium text-slate-900">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#2563EB]' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
