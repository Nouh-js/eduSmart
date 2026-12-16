import {
  AlertCircle,
  CheckCircle2,
  Clock,
  PauseCircle,
  XCircle,
} from 'lucide-react';
import type {
  CommercialFollowUpStage,
  InstitutionCategory,
  InstitutionTypeCatalogItem,
  OrganizationStructure,
  PaymentStatus,
  PlanCode,
  PublicPlanCatalogItem,
  SchoolAccountStatus,
  SubscriptionRequestStatus,
  SubscriptionStatus,
} from '../../types/saas';

export const INSTITUTION_LABELS: Record<string, string> = {
  primaire_college_lycee: 'École / Collège / Lycée',
  universite_superieur: 'Université / Supérieur',
  formation_professionnelle: 'Formation professionnelle',
  reseau_multi_campus: 'Réseau multi-campus',
};

export const ORGANIZATION_STRUCTURE_LABELS: Record<OrganizationStructure, string> = {
  etablissement_unique: 'Établissement unique',
  groupe_scolaire: 'Groupe scolaire',
  reseau_multi_campus: 'Réseau multi-campus',
};

export const FOLLOW_UP_STAGE_LABELS: Record<CommercialFollowUpStage, string> = {
  nouveau: 'Nouveau',
  nouveau_lead: 'Nouveau',
  qualification: 'Qualification',
  demo_planifiee: 'Démo planifiée',
  essai_gratuit: 'Essai gratuit',
  offre_envoyee: 'Offre envoyée',
  active: 'Converti / Actif',
  archive: 'Archivé',
};

export const PLAN_LABELS: Record<string, string> = {
  starter: 'Starter',
  business: 'Business',
  premium_ai: 'Premium AI',
  campus_essentiel: 'Campus Essentiel',
  campus_business: 'Campus Business',
  campus_premium: 'Campus Premium AI',
  formation_essentiel: 'Formation Essentiel',
  formation_business: 'Formation Business',
  formation_premium: 'Formation Premium AI',
  enterprise_devis: 'Entreprise & Multi-Campus',
};

export const SUPPORT_TIER_LABELS: Record<string, string> = {
  standard: 'Standard',
  prioritaire: 'Prioritaire',
  dedie: 'Dédié & SLA',
};

export function getBillingCadenceLabel(cadence?: string | null): string {
  if (cadence === 'trimestriel') return 'Trimestriel (3 mois)';
  if (cadence === 'annuel') return 'Annuel (12 mois)';
  return 'Mensuel (1 mois)';
}

export function getPlanLabel(
  code: PlanCode | string | null | undefined,
  catalogPlans?: PublicPlanCatalogItem[]
): string {
  if (!code) return '—';
  const match = catalogPlans?.find((p) => p.code === code);
  if (match) return match.name;
  return PLAN_LABELS[code] || code;
}

export function getInstitutionLabel(
  code: InstitutionCategory | string | null | undefined,
  institutionTypes?: InstitutionTypeCatalogItem[]
): string {
  if (!code) return '—';
  const match = institutionTypes?.find((t) => t.code === code);
  if (match) return match.label;
  return INSTITUTION_LABELS[code] || code;
}

export function getStructureLabel(code?: OrganizationStructure | string | null): string {
  if (!code) return ORGANIZATION_STRUCTURE_LABELS.etablissement_unique;
  return ORGANIZATION_STRUCTURE_LABELS[code as OrganizationStructure] || code;
}

export const SUBSCRIPTION_REQUEST_STATUS_LABELS: Record<SubscriptionRequestStatus, string> = {
  nouvelle_demande: 'Nouvelle demande',
  contacte: 'Contacté',
  en_cours_de_traitement: 'En cours de traitement',
  en_attente_de_paiement: 'En attente de paiement',
  paiement_confirme: 'Paiement confirmé',
  en_cours_d_activation: 'En cours d’activation',
  confirmee: 'Confirmée',
  actif: 'Actif',
  refuse: 'Refusée',
  refusee: 'Refusée',
};

export function formatCurrencyMad(amount: number): string {
  return `${amount.toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} MAD`;
}

// Alias rétrocompatible : tous les montants backoffice sont en MAD
export const formatCurrencyEur = formatCurrencyMad;

export function formatDateShort(isoString?: string | null): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function StatusIndicator({
  variant,
  label,
}: {
  variant: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  label: string;
}) {
  const styles = {
    success: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    info: 'text-[#1D4ED8]',
    neutral: 'text-slate-600',
  }[variant];

  const Icon = {
    success: CheckCircle2,
    warning: Clock,
    danger: AlertCircle,
    info: CheckCircle2,
    neutral: PauseCircle,
  }[variant];

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${styles}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function getPaymentStatusProps(status: PaymentStatus): {
  variant: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  label: string;
} {
  switch (status) {
    case 'paye':
      return { variant: 'success', label: 'Payée' };
    case 'confirme':
      return { variant: 'info', label: 'Confirmé' };
    case 'en_retard':
      return { variant: 'danger', label: 'En retard' };
    case 'annule':
      return { variant: 'neutral', label: 'Annulée' };
    default:
      return { variant: 'warning', label: 'En attente' };
  }
}

export function getAccountStatusProps(status: SchoolAccountStatus): {
  variant: 'success' | 'warning' | 'danger' | 'neutral';
  label: string;
} {
  switch (status) {
    case 'actif':
      return { variant: 'success', label: 'Actif' };
    case 'en_attente':
      return { variant: 'warning', label: 'En attente' };
    case 'expire':
      return { variant: 'danger', label: 'Expiré' };
    default:
      return { variant: 'danger', label: 'Suspendu' };
  }
}

export function getSubscriptionStatusProps(status: SubscriptionStatus): {
  variant: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  label: string;
} {
  switch (status) {
    case 'actif':
      return { variant: 'success', label: 'Actif' };
    case 'essai_gratuit':
      return { variant: 'info', label: 'Essai gratuit' };
    case 'en_attente':
      return { variant: 'warning', label: 'En attente' };
    case 'expire':
      return { variant: 'danger', label: 'Expiré' };
    case 'suspendu':
      return { variant: 'danger', label: 'Suspendu' };
    default:
      return { variant: 'neutral', label: 'Annulé' };
  }
}

export function getSubRequestStatusProps(status: SubscriptionRequestStatus): {
  variant: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  label: string;
} {
  const label = SUBSCRIPTION_REQUEST_STATUS_LABELS[status] || status;
  switch (status) {
    case 'confirmee':
    case 'actif':
    case 'paiement_confirme':
      return { variant: 'success', label };
    case 'en_attente_de_paiement':
      return { variant: 'warning', label };
    case 'contacte':
    case 'en_cours_de_traitement':
    case 'en_cours_d_activation':
      return { variant: 'info', label };
    case 'refuse':
    case 'refusee':
      return { variant: 'danger', label };
    default:
      return { variant: 'warning', label };
  }
}

export function getDemoStatusProps(status: string): {
  variant: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  label: string;
} {
  switch (status) {
    case 'active':
    case 'termine':
      return { variant: 'success', label: status === 'active' ? 'Converti' : 'Terminée' };
    case 'essai_accorde':
      return { variant: 'info', label: 'Essai gratuit accordé' };
    case 'en_cours':
      return { variant: 'info', label: 'Planifiée / En cours' };
    case 'archive':
      return { variant: 'neutral', label: 'Archivée' };
    default:
      return { variant: 'warning', label: 'Nouveau' };
  }
}

export function getStageStatusProps(stage: string): {
  variant: 'success' | 'warning' | 'danger' | 'neutral' | 'info';
  label: string;
} {
  const label = FOLLOW_UP_STAGE_LABELS[stage as CommercialFollowUpStage] || stage;
  switch (stage) {
    case 'active':
      return { variant: 'success', label };
    case 'offre_envoyee':
    case 'demo_planifiee':
    case 'essai_gratuit':
      return { variant: 'info', label };
    case 'qualification':
    case 'nouveau':
    case 'nouveau_lead':
      return { variant: 'warning', label };
    default:
      return { variant: 'neutral', label };
  }
}

export function EmptyStateBox({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3">
      <div className="mx-auto w-9 h-9 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center">
        <XCircle className="w-4 h-4" aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-md mx-auto">
        <p className="text-sm font-display font-semibold text-slate-900">{title}</p>
        <p className="text-xs text-slate-500 leading-relaxed">{description}</p>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 inline-flex items-center px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
