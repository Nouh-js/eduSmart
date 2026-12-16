import type {
  BillingCadence,
  DemoRequestInput,
  PlanCode,
  ProspectInput,
  PublicPlanCatalogItem,
  PublicSubmissionReceipt,
  SubscriptionPlanId,
  SubscriptionRequestInput,
} from '../types/saas';

export const PLAN_MONTHLY_PRICING_MAD: Record<
  string,
  { monthly: number; quarterlyMonthly: number; annualMonthlyEquivalent: number }
> = {
  starter: { monthly: 1900, quarterlyMonthly: 1750, annualMonthlyEquivalent: 1550 },
  business: { monthly: 4900, quarterlyMonthly: 4500, annualMonthlyEquivalent: 3900 },
  premium_ai: { monthly: 11900, quarterlyMonthly: 10900, annualMonthlyEquivalent: 9500 },
  campus_essentiel: { monthly: 3500, quarterlyMonthly: 3200, annualMonthlyEquivalent: 2850 },
  campus_business: { monthly: 7900, quarterlyMonthly: 7250, annualMonthlyEquivalent: 6400 },
  campus_premium: { monthly: 15900, quarterlyMonthly: 14600, annualMonthlyEquivalent: 12900 },
  formation_essentiel: { monthly: 1500, quarterlyMonthly: 1380, annualMonthlyEquivalent: 1200 },
  formation_business: { monthly: 3900, quarterlyMonthly: 3580, annualMonthlyEquivalent: 3150 },
  formation_premium: { monthly: 8900, quarterlyMonthly: 8150, annualMonthlyEquivalent: 7200 },
  enterprise_devis: { monthly: 0, quarterlyMonthly: 0, annualMonthlyEquivalent: 0 },
};

export const PLAN_MONTHLY_PRICING_EUR = PLAN_MONTHLY_PRICING_MAD;

export function getCycleMonthsClient(cadence: BillingCadence): 1 | 3 | 12 {
  if (cadence === 'trimestriel') return 3;
  if (cadence === 'annuel') return 12;
  return 1;
}

export function computeCyclePricingClient(
  planId: SubscriptionPlanId,
  cadence: BillingCadence,
  dynamicPlans?: PublicPlanCatalogItem[]
): {
  cycleMonths: 1 | 3 | 12;
  unitMonthlyMad: number;
  totalCycleMad: number;
  savingsMad: number;
  discountPercent: number;
  isCustomQuote: boolean;
} {
  const cycleMonths = getCycleMonthsClient(cadence);
  const fromCatalog = dynamicPlans?.find((p) => p.code === planId);
  const fallback = PLAN_MONTHLY_PRICING_MAD[planId as PlanCode] ?? PLAN_MONTHLY_PRICING_MAD.business;

  const isCustomQuote = fromCatalog ? Boolean(fromCatalog.isCustomQuote) : planId === 'enterprise_devis';
  if (isCustomQuote) {
    return {
      cycleMonths,
      unitMonthlyMad: 0,
      totalCycleMad: 0,
      savingsMad: 0,
      discountPercent: 0,
      isCustomQuote: true,
    };
  }

  const baseMonthly = fromCatalog ? fromCatalog.monthlyPriceMad : fallback.monthly;
  const quarterlyMonthly =
    fromCatalog && fromCatalog.quarterlyMonthlyPriceMad > 0
      ? fromCatalog.quarterlyMonthlyPriceMad
      : fallback.quarterlyMonthly;
  const annualMonthly = fromCatalog ? fromCatalog.annualMonthlyPriceMad : fallback.annualMonthlyEquivalent;

  const unitMonthlyMad =
    cadence === 'annuel' ? annualMonthly : cadence === 'trimestriel' ? quarterlyMonthly : baseMonthly;
  const totalCycleMad = Math.round(unitMonthlyMad * cycleMonths);
  const fullCost = Math.round(baseMonthly * cycleMonths);
  const savingsMad = Math.max(0, fullCost - totalCycleMad);
  const discountPercent =
    baseMonthly > 0 && unitMonthlyMad < baseMonthly
      ? Math.round(((baseMonthly - unitMonthlyMad) / baseMonthly) * 100)
      : 0;

  return {
    cycleMonths,
    unitMonthlyMad,
    totalCycleMad,
    savingsMad,
    discountPercent,
    isCustomQuote: false,
  };
}

export function calculateSubscriptionEstimate(
  planId: SubscriptionPlanId,
  cadence: BillingCadence,
  dynamicPlans?: PublicPlanCatalogItem[]
): number {
  return computeCyclePricingClient(planId, cadence, dynamicPlans).unitMonthlyMad;
}

async function postPublicJson<TResponse>(url: string, body: unknown): Promise<TResponse> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  } & TResponse;

  if (!response.ok) {
    throw new Error(
      payload.error || 'Une erreur est survenue lors de l’envoi de votre demande.'
    );
  }
  return payload;
}

export class BackofficeGateway {
  submitProspect(input: ProspectInput): Promise<PublicSubmissionReceipt> {
    return postPublicJson<PublicSubmissionReceipt>('/api/public/prospects', input);
  }

  submitDemoRequest(input: DemoRequestInput): Promise<PublicSubmissionReceipt> {
    return postPublicJson<PublicSubmissionReceipt>('/api/public/demo-requests', input);
  }

  submitSubscriptionRequest(
    input: SubscriptionRequestInput
  ): Promise<PublicSubmissionReceipt> {
    return postPublicJson<PublicSubmissionReceipt>(
      '/api/public/subscription-requests',
      input
    );
  }
}

export const backofficeGateway = new BackofficeGateway();
