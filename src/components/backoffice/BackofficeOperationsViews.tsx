import { useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCheck,
  Clock,
  ExternalLink,
  FileText,
  Mail,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Send,
  Shield,
  Sliders,
  X,
} from 'lucide-react';
import {
  INSTITUTION_OPTIONS,
  ORGANIZATION_STRUCTURE_OPTIONS,
} from '../../config/landingContent';
import { adminApi } from '../../services/apiClient';
import type {
  ActivityLogRow,
  BillingCadence,
  CustomFeaturesOverride,
  EmailLogRow,
  FeatureCatalogItem,
  InstitutionCategory,
  InstitutionTypeCatalogItem,
  InvitationRow,
  NotificationRow,
  OrganizationStructure,
  OrganizationStructureItem,
  PaymentRow,
  PaymentStatus,
  PlanCode,
  PlanRow,
  PublicPlanCatalogItem,
  SaasModuleDefinition,
  SchoolRow,
  SubscriptionRow,
  SubscriptionStatus,
  SupportTier,
  TierFamily,
} from '../../types/saas';
import { ConvertToClientModal } from './BackofficeCommercialViews';
import {
  EmptyStateBox,
  formatCurrencyMad,
  formatDateShort,
  getAccountStatusProps,
  getBillingCadenceLabel,
  getInstitutionLabel,
  getPaymentStatusProps,
  getPlanLabel,
  getStructureLabel,
  getSubscriptionStatusProps,
  StatusIndicator,
  SUPPORT_TIER_LABELS,
} from './BackofficeHelpers';

export function ClientAccountsView({
  schools,
  invitations,
  catalogPlans,
  institutionTypes,
  organizationStructures,
  onReload,
  onOpenActivationUrl,
}: {
  schools: SchoolRow[];
  invitations: InvitationRow[];
  catalogPlans?: PublicPlanCatalogItem[];
  institutionTypes?: InstitutionTypeCatalogItem[];
  organizationStructures?: OrganizationStructureItem[];
  onReload: () => Promise<void>;
  onOpenActivationUrl?: (url: string) => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [resentBanner, setResentBanner] = useState<{
    email: string;
    url: string;
  } | null>(null);

  const [editingProfile, setEditingProfile] = useState<SchoolRow | null>(null);
  const [profileInstType, setProfileInstType] = useState<string>('primaire_college_lycee');
  const [profileStructure, setProfileStructure] =
    useState<OrganizationStructure>('etablissement_unique');
  const [savingProfile, setSavingProfile] = useState(false);

  const instChoices = useMemo(() => {
    if (institutionTypes && institutionTypes.length > 0) {
      return institutionTypes.map((t) => ({ value: t.code, label: t.label }));
    }
    return INSTITUTION_OPTIONS;
  }, [institutionTypes]);

  const structChoices = useMemo(() => {
    if (organizationStructures && organizationStructures.length > 0) {
      return organizationStructures.map((s) => ({ value: s.code, label: s.label }));
    }
    return ORGANIZATION_STRUCTURE_OPTIONS;
  }, [organizationStructures]);

  const handleResendInvitation = async (schoolId: string) => {
    setResendingId(schoolId);
    setResentBanner(null);
    try {
      const res = await adminApi.resendInvitation(schoolId);
      setResentBanner({ email: res.email, url: res.activationUrl });
      await onReload();
    } finally {
      setResendingId(null);
    }
  };

  const openProfileModal = (school: SchoolRow) => {
    setEditingProfile(school);
    setProfileInstType(school.institution_type || 'primaire_college_lycee');
    setProfileStructure(school.organization_structure || 'etablissement_unique');
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;
    setSavingProfile(true);
    try {
      await adminApi.updateSchoolProfile(editingProfile.id, {
        institutionType: profileInstType,
        organizationStructure: profileStructure,
      });
      setEditingProfile(null);
      await onReload();
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-slate-500">
          {schools.length} établissement{schools.length > 1 ? 's' : ''} isolé
          {schools.length > 1 ? 's' : ''} par <span className="font-mono">tenant_id</span>
        </p>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Créer un compte établissement</span>
        </button>
      </div>

      {resentBanner && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <p className="font-semibold text-slate-900">
              Nouveau lien d’invitation généré pour {resentBanner.email}
            </p>
            <code className="block font-mono text-[11px] text-slate-700 break-all">
              {resentBanner.url}
            </code>
          </div>
          {onOpenActivationUrl && (
            <button
              type="button"
              onClick={() => onOpenActivationUrl(resentBanner.url)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Ouvrir l’activation</span>
            </button>
          )}
        </div>
      )}

      {schools.length === 0 ? (
        <EmptyStateBox
          title="Aucun compte établissement créé"
          description="Convertissez un prospect ou une demande d’abonnement en client, ou créez un compte directement."
          actionLabel="Créer un compte"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Établissement / Profil</th>
                  <th className="py-2.5 px-4">Administrateur</th>
                  <th className="py-2.5 px-4">Formule</th>
                  <th className="py-2.5 px-4">Invitation</th>
                  <th className="py-2.5 px-4">Expiration</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {schools.map((acc) => {
                  const statusProps = getAccountStatusProps(acc.status);
                  const latestInvite = invitations.find(
                    (i) => i.school_id === acc.id && i.purpose === 'account_activation'
                  );
                  const inviteActivated = Boolean(latestInvite?.used_at);
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{acc.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {getInstitutionLabel(acc.institution_type, institutionTypes)} ·{' '}
                          {getStructureLabel(acc.organization_structure)}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">{acc.tenant_id}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">{acc.contact_name}</div>
                        <div className="text-[11px] text-slate-500">{acc.admin_email}</div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {getPlanLabel(acc.plan_code, catalogPlans)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {inviteActivated ? (
                          <span className="text-emerald-700 font-medium">Activée</span>
                        ) : latestInvite ? (
                          <span className="text-amber-700 font-medium">En attente</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateShort(acc.expires_at)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusIndicator variant={statusProps.variant} label={statusProps.label} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openProfileModal(acc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          <Building2 className="w-3 h-3" />
                          <span>Profil</span>
                        </button>
                        <button
                          type="button"
                          disabled={resendingId === acc.id}
                          onClick={() => void handleResendInvitation(acc.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-blue-50 rounded-md transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Send className="w-3 h-3" />
                          <span>
                            {resendingId === acc.id ? 'Envoi...' : 'Renvoyer l’invitation'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editingProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <div>
              <p className="text-xs font-mono text-slate-500">{editingProfile.tenant_id}</p>
              <h3 className="text-base font-display font-bold text-slate-900">
                Profil SaaS · {editingProfile.name}
              </h3>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Type d’établissement</span>
              <select
                value={profileInstType}
                onChange={(e) => setProfileInstType(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {instChoices.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Structure organisationnelle</span>
              <select
                value={profileStructure}
                onChange={(e) => setProfileStructure(e.target.value as OrganizationStructure)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {structChoices.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {savingProfile ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {createOpen && (
        <ConvertToClientModal
          prefill={{}}
          catalogPlans={catalogPlans}
          institutionTypes={institutionTypes}
          organizationStructures={organizationStructures}
          onClose={() => setCreateOpen(false)}
          onConverted={onReload}
          onOpenActivationUrl={onOpenActivationUrl}
        />
      )}
    </div>
  );
}

export function SubscriptionsContractsView({
  subscriptions,
  catalogPlans,
  moduleCatalog,
  onReload,
}: {
  subscriptions: SubscriptionRow[];
  catalogPlans?: PublicPlanCatalogItem[];
  moduleCatalog?: SaasModuleDefinition[];
  onReload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<SubscriptionRow | null>(null);
  const [planCode, setPlanCode] = useState<PlanCode>('business');
  const [cadence, setCadence] = useState<BillingCadence>('annuel');
  const [status, setStatus] = useState<SubscriptionStatus>('actif');
  const [extendDays, setExtendDays] = useState('0');
  const [trialDays, setTrialDays] = useState('14');
  const [gracePeriodDays, setGracePeriodDays] = useState('7');
  const [customPriceMad, setCustomPriceMad] = useState('');
  const [aiQuotaOverride, setAiQuotaOverride] = useState('');
  const [overrideAdd, setOverrideAdd] = useState<string[]>([]);
  const [overrideRemove, setOverrideRemove] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [sweepMsg, setSweepMsg] = useState<string | null>(null);

  const planChoices = useMemo(() => {
    if (catalogPlans && catalogPlans.length > 0) return catalogPlans;
    return [
      {
        code: 'starter',
        name: 'Starter',
        monthlyPriceMad: 1900,
        annualMonthlyPriceMad: 1550,
        features: [],
        aiMonthlyQuota: 0,
      },
      {
        code: 'business',
        name: 'Business',
        monthlyPriceMad: 4900,
        annualMonthlyPriceMad: 3900,
        features: [],
        aiMonthlyQuota: 0,
      },
      {
        code: 'premium_ai',
        name: 'Premium AI',
        monthlyPriceMad: 11900,
        annualMonthlyPriceMad: 9500,
        features: [],
        aiMonthlyQuota: 300,
      },
    ] as Array<
      Pick<
        PublicPlanCatalogItem,
        'code' | 'name' | 'monthlyPriceMad' | 'annualMonthlyPriceMad' | 'features' | 'aiMonthlyQuota'
      >
    >;
  }, [catalogPlans]);

  const implementedModules = useMemo(
    () => (moduleCatalog || []).filter((m) => m.implementationStatus === 'disponible'),
    [moduleCatalog]
  );

  const openEdit = (sub: SubscriptionRow) => {
    setEditing(sub);
    setPlanCode(sub.plan_code);
    setCadence(sub.billing_cadence);
    setStatus(sub.status);
    setExtendDays('0');
    setTrialDays(String(sub.trial_days && sub.trial_days > 0 ? sub.trial_days : 14));
    setGracePeriodDays(String(sub.grace_period_days));
    setCustomPriceMad('');
    setAiQuotaOverride(
      sub.ai_quota_override !== null && sub.ai_quota_override !== undefined
        ? String(sub.ai_quota_override)
        : ''
    );
    let add: string[] = [];
    let remove: string[] = [];
    if (sub.custom_features_json) {
      try {
        const parsed = JSON.parse(sub.custom_features_json);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          add = Array.isArray(parsed.add) ? parsed.add : [];
          remove = Array.isArray(parsed.remove) ? parsed.remove : [];
        }
      } catch {
        // Ignorer
      }
    }
    setOverrideAdd(add);
    setOverrideRemove(remove);
    setSaveError(null);
  };

  const selectedPlanFeatures = useMemo(() => {
    const plan = planChoices.find((p) => p.code === planCode);
    return new Set(plan?.features || []);
  }, [planChoices, planCode]);

  const toggleModuleOverride = (moduleKey: string) => {
    const inPlan = selectedPlanFeatures.has(moduleKey);
    if (inPlan) {
      // Est dans le plan -> basculer dans remove
      setOverrideRemove((prev) =>
        prev.includes(moduleKey) ? prev.filter((k) => k !== moduleKey) : [...prev, moduleKey]
      );
      setOverrideAdd((prev) => prev.filter((k) => k !== moduleKey));
    } else {
      // Hors du plan -> basculer dans add
      setOverrideAdd((prev) =>
        prev.includes(moduleKey) ? prev.filter((k) => k !== moduleKey) : [...prev, moduleKey]
      );
      setOverrideRemove((prev) => prev.filter((k) => k !== moduleKey));
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusyId(editing.id);
    setSaveError(null);
    try {
      const overridePayload: CustomFeaturesOverride =
        overrideAdd.length === 0 && overrideRemove.length === 0
          ? null
          : { add: overrideAdd, remove: overrideRemove };

      const parsedPrice = customPriceMad.trim() ? Number(customPriceMad.trim()) : undefined;
      const parsedQuota =
        aiQuotaOverride.trim() === '' ? null : Math.max(0, parseInt(aiQuotaOverride.trim(), 10) || 0);

      const parsedTrialDays =
        status === 'essai_gratuit'
          ? Math.max(1, Math.min(90, parseInt(trialDays, 10) || 14))
          : undefined;

      await adminApi.updateSubscription(editing.id, {
        planCode,
        billingCadence: cadence,
        status,
        extendDays: parseInt(extendDays, 10) || 0,
        gracePeriodDays: parseInt(gracePeriodDays, 10) || 0,
        customFeaturesOverride: overridePayload,
        aiQuotaOverride: parsedQuota,
        customPriceMad:
          parsedPrice !== undefined && Number.isFinite(parsedPrice) && parsedPrice >= 0
            ? parsedPrice
            : undefined,
        trialDays: parsedTrialDays,
      });
      setEditing(null);
      await onReload();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickRenew = async (sub: SubscriptionRow, days: number) => {
    setBusyId(sub.id);
    try {
      await adminApi.updateSubscription(sub.id, {
        status: 'actif',
        extendDays: days,
      });
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueInvoice = async (sub: SubscriptionRow) => {
    setBusyId(sub.id);
    try {
      await adminApi.issueInvoice(sub.id);
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  const handleSweep = async () => {
    setSweeping(true);
    setSweepMsg(null);
    try {
      const res = await adminApi.sweepExpirations();
      setSweepMsg(
        `${res.expiringSoonCount} abonnement(s) proche(s) de l’échéance vérifié(s) et notifié(s).`
      );
      await onReload();
    } finally {
      setSweeping(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Cycle de vie, tarification MAD et dérogations de modules / quotas IA par établissement.
        </p>
        <button
          type="button"
          disabled={sweeping}
          onClick={() => void handleSweep()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${sweeping ? 'animate-spin' : ''}`} />
          <span>Vérifier expirations & renouvellements</span>
        </button>
      </div>

      {sweepMsg && (
        <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2">
          {sweepMsg}
        </p>
      )}

      {subscriptions.length === 0 ? (
        <EmptyStateBox
          title="Aucun abonnement enregistré"
          description="Les abonnements sont générés automatiquement lors de la conversion d’un prospect ou d’une demande."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Établissement</th>
                  <th className="py-2.5 px-4">Formule & Overrides</th>
                  <th className="py-2.5 px-4">Cycle</th>
                  <th className="py-2.5 px-4 text-right">Mensualité MAD HT</th>
                  <th className="py-2.5 px-4">Expiration / Grâce</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {subscriptions.map((sub) => {
                  const statusProps = getSubscriptionStatusProps(sub.status);
                  const hasCustomOverride = Boolean(sub.custom_features_json);
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{sub.school_name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{sub.tenant_id}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">
                          {getPlanLabel(sub.plan_code, catalogPlans)}
                        </div>
                        {(hasCustomOverride ||
                          (sub.ai_quota_override !== null && sub.ai_quota_override !== undefined)) && (
                          <div className="text-[11px] text-[#2563EB]">
                            {hasCustomOverride ? 'Modules personnalisés' : ''}
                            {hasCustomOverride &&
                            sub.ai_quota_override !== null &&
                            sub.ai_quota_override !== undefined
                              ? ' · '
                              : ''}
                            {sub.ai_quota_override !== null && sub.ai_quota_override !== undefined
                              ? `Quota IA : ${sub.ai_quota_override}/mois`
                              : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {getBillingCadenceLabel(sub.billing_cadence)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatCurrencyMad(sub.price_eur)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                        <div>{formatDateShort(sub.expiration_date)}</div>
                        <div className="text-[11px] text-slate-400">
                          {sub.status === 'essai_gratuit' && sub.trial_days
                            ? `Essai ${sub.trial_days} j · Grâce : ${sub.grace_period_days} j`
                            : `Grâce : ${sub.grace_period_days} j`}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusIndicator variant={statusProps.variant} label={statusProps.label} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          disabled={busyId === sub.id}
                          onClick={() => void handleQuickRenew(sub, 30)}
                          className="px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                        >
                          +30j
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(sub)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          Gérer
                        </button>
                        <button
                          type="button"
                          disabled={busyId === sub.id}
                          onClick={() => void handleIssueInvoice(sub)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-blue-50 rounded-md cursor-pointer disabled:opacity-60"
                        >
                          <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Facturer</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Piloter l’abonnement · {editing.school_name}
                </h3>
                <p className="text-xs text-slate-500">
                  Ajustement de formule, cycle, tarif MAD négocié, quota IA et modules client.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Formule</span>
                <select
                  value={planCode}
                  onChange={(e) => setPlanCode(e.target.value as PlanCode)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {planChoices.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Cadence</span>
                <select
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value as BillingCadence)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="mensuel">Mensuel (1 mois)</option>
                  <option value="trimestriel">Trimestriel (3 mois)</option>
                  <option value="annuel">Annuel (12 mois)</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Statut</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SubscriptionStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="actif">Actif</option>
                  <option value="essai_gratuit">Essai gratuit</option>
                  <option value="en_attente">En attente</option>
                  <option value="expire">Expiré</option>
                  <option value="suspendu">Suspendu</option>
                  <option value="annule">Annulé</option>
                </select>
              </label>
            </div>

            <div className={`grid grid-cols-2 ${status === 'essai_gratuit' ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-3`}>
              {status === 'essai_gratuit' && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-blue-800">Durée essai (j)</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={trialDays}
                    onChange={(e) => setTrialDays(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-blue-200 bg-blue-50/40 rounded-lg font-mono"
                  />
                </label>
              )}
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Prolonger (jours)</span>
                <input
                  type="number"
                  min={0}
                  max={730}
                  value={extendDays}
                  onChange={(e) => setExtendDays(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Grâce (jours)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={gracePeriodDays}
                  onChange={(e) => setGracePeriodDays(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Tarif MAD custom</span>
                <input
                  type="number"
                  min={0}
                  value={customPriceMad}
                  onChange={(e) => setCustomPriceMad(e.target.value)}
                  placeholder="Tarif catalogue"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Quota IA/mois</span>
                <input
                  type="number"
                  min={0}
                  value={aiQuotaOverride}
                  onChange={(e) => setAiQuotaOverride(e.target.value)}
                  placeholder="Défaut pack"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
            </div>

            {implementedModules.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Dérogations modules pour ce client (uniquement modules disponibles)
                  </span>
                  {(overrideAdd.length > 0 || overrideRemove.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setOverrideAdd([]);
                        setOverrideRemove([]);
                      }}
                      className="text-[11px] text-[#2563EB] hover:underline cursor-pointer"
                    >
                      Réinitialiser au pack
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto p-2 rounded-xl bg-slate-50 border border-slate-200">
                  {implementedModules.map((mod) => {
                    const inPlan = selectedPlanFeatures.has(mod.key);
                    const effective = inPlan
                      ? !overrideRemove.includes(mod.key)
                      : overrideAdd.includes(mod.key);
                    const isOverridden =
                      (inPlan && overrideRemove.includes(mod.key)) ||
                      (!inPlan && overrideAdd.includes(mod.key));
                    return (
                      <label
                        key={mod.key}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200/80 text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={effective}
                            onChange={() => toggleModuleOverride(mod.key)}
                            className="rounded border-slate-300 text-[#2563EB]"
                          />
                          <span className="truncate text-slate-800">{mod.label}</span>
                        </span>
                        {isOverridden && (
                          <span className="text-[10px] font-mono text-[#2563EB] shrink-0">
                            {effective ? '+Ajout' : '-Retrait'}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {saveError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {saveError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyId === editing.id}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function InvoicesView({
  payments,
  catalogPlans,
  onReload,
}: {
  payments: PaymentRow[];
  catalogPlans?: PublicPlanCatalogItem[];
  onReload: () => Promise<void>;
}) {
  const [statusFilter, setStatusFilter] = useState<'tous' | PaymentStatus>('tous');
  const [selectedInvoice, setSelectedInvoice] = useState<PaymentRow | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return payments.filter((inv) => statusFilter === 'tous' || inv.status === statusFilter);
  }, [payments, statusFilter]);

  const handleStatusChange = async (id: string, nextStatus: PaymentStatus) => {
    setUpdatingId(id);
    try {
      await adminApi.updatePaymentStatus(id, nextStatus);
      await onReload();
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
          {(
            [
              { id: 'tous', label: 'Toutes' },
              { id: 'en_attente', label: 'En attente' },
              { id: 'confirme', label: 'Confirmées' },
              { id: 'paye', label: 'Payées' },
              { id: 'en_retard', label: 'En retard' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStatusFilter(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                statusFilter === item.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyStateBox
          title="Aucune facture dans cette catégorie"
          description="Les factures générées lors des conversions ou depuis les abonnements s’affichent ici en MAD."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">N° Facture</th>
                  <th className="py-2.5 px-4">Établissement</th>
                  <th className="py-2.5 px-4">Formule</th>
                  <th className="py-2.5 px-4 text-right">Montant HT (MAD)</th>
                  <th className="py-2.5 px-4 text-right">Montant TTC (MAD)</th>
                  <th className="py-2.5 px-4">Échéance</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((inv) => {
                  const statusProps = getPaymentStatusProps(inv.status);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {inv.invoice_number}
                      </td>
                      <td className="py-3 px-4 text-slate-800">{inv.school_name}</td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {getPlanLabel(inv.plan_code, catalogPlans)} ({inv.cadence})
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatCurrencyMad(inv.amount_excl_tax_eur)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatCurrencyMad(inv.amount_incl_tax_eur)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateShort(inv.due_date)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusIndicator variant={statusProps.variant} label={statusProps.label} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Détail</span>
                        </button>
                        {inv.status !== 'paye' && (
                          <button
                            type="button"
                            disabled={updatingId === inv.id}
                            onClick={() => void handleStatusChange(inv.id, 'paye')}
                            className="px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer disabled:opacity-60"
                          >
                            Marquer payée
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-mono text-slate-500">Facture EduSmart AI (MAD)</p>
                <h3 className="text-lg font-display font-bold font-mono text-slate-900">
                  {selectedInvoice.invoice_number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Client facturé</span>
                <span className="font-medium text-slate-900">{selectedInvoice.school_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Formule</span>
                <span className="text-slate-900">
                  {getPlanLabel(selectedInvoice.plan_code, catalogPlans)} ({selectedInvoice.cadence})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Échéance</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatDateShort(selectedInvoice.due_date)}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Total HT</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatCurrencyMad(selectedInvoice.amount_excl_tax_eur)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">TVA ({selectedInvoice.tax_rate_percent} %)</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatCurrencyMad(
                    selectedInvoice.amount_incl_tax_eur - selectedInvoice.amount_excl_tax_eur
                  )}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-semibold">
                <span className="text-slate-900">Net à payer TTC</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatCurrencyMad(selectedInvoice.amount_incl_tax_eur)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex gap-2">
                {selectedInvoice.status !== 'en_retard' && selectedInvoice.status !== 'paye' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleStatusChange(selectedInvoice.id, 'en_retard');
                      setSelectedInvoice(null);
                    }}
                    className="px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                  >
                    Signaler en retard
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationsView({
  notifications,
  onReload,
}: {
  notifications: NotificationRow[];
  onReload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkOne = async (id: string) => {
    setBusy(true);
    try {
      await adminApi.markNotificationRead(id);
      await onReload();
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await adminApi.markAllNotificationsRead();
      await onReload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-slate-500 font-mono tabular-nums">
          {unreadCount} notification{unreadCount > 1 ? 's' : ''} non lue{unreadCount > 1 ? 's' : ''}
        </p>
        {unreadCount > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleMarkAll()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tout marquer comme lu</span>
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <EmptyStateBox
          title="Aucune notification administrateur"
          description="Les alertes liées aux nouveaux prospects, démos, souscriptions, paiements et expirations apparaîtront ici."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                n.read ? 'bg-white' : 'bg-blue-50/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="font-mono text-slate-700">{n.reference_code}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDateShort(n.created_at)}</span>
                  {n.priority === 'haute' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">Priorité haute</span>
                    </>
                  )}
                </div>
                <p className={`text-sm ${n.read ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                  {n.message}
                </p>
              </div>

              {!n.read && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleMarkOne(n.id)}
                  className="self-start sm:self-auto px-3 py-1.5 text-xs font-medium text-[#2563EB] hover:bg-blue-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Marquer comme lu
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PlansFeaturesView({
  plans,
  catalogPlans,
  institutionTypes,
  moduleCatalog,
  featureCatalog,
  gracePeriodDays,
  onReload,
}: {
  plans: PlanRow[];
  catalogPlans?: PublicPlanCatalogItem[];
  institutionTypes?: InstitutionTypeCatalogItem[];
  moduleCatalog?: SaasModuleDefinition[];
  featureCatalog: FeatureCatalogItem[];
  gracePeriodDays: number;
  onReload: () => Promise<void>;
}) {
  const [graceInput, setGraceInput] = useState(String(gracePeriodDays));
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedFilter, setSelectedFilter] = useState<string>('tous');
  const [editingPlan, setEditingPlan] = useState<PublicPlanCatalogItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editMonthly, setEditMonthly] = useState('0');
  const [editQuarterly, setEditQuarterly] = useState('0');
  const [editAnnual, setEditAnnual] = useState('0');
  const [editMaxStudents, setEditMaxStudents] = useState('500');
  const [editAiQuota, setEditAiQuota] = useState('0');
  const [editSupportTier, setEditSupportTier] = useState<SupportTier>('standard');
  const [editCustomQuote, setEditCustomQuote] = useState(false);
  const [editDescription, setEditDescription] = useState('');
  const [editFeatures, setEditFeatures] = useState<string[]>([]);

  const [createPlanOpen, setCreatePlanOpen] = useState(false);
  const [newPlanCode, setNewPlanCode] = useState('');
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanInstType, setNewPlanInstType] = useState('primaire_college_lycee');
  const [newPlanTier, setNewPlanTier] = useState<TierFamily>('business');
  const [newPlanMonthly, setNewPlanMonthly] = useState('5900');
  const [newPlanQuarterly, setNewPlanQuarterly] = useState('5400');
  const [newPlanAnnual, setNewPlanAnnual] = useState('4700');
  const [newPlanMaxStudents, setNewPlanMaxStudents] = useState('1500');
  const [newPlanAiQuota, setNewPlanAiQuota] = useState('100');
  const [newPlanSupport, setNewPlanSupport] = useState<SupportTier>('prioritaire');
  const [newPlanDesc, setNewPlanDesc] = useState('');
  const [newPlanFeatures, setNewPlanFeatures] = useState<string[]>([
    'students_management',
    'classes_management',
    'payments_management',
  ]);

  const [createInstOpen, setCreateInstOpen] = useState(false);
  const [newInstCode, setNewInstCode] = useState('');
  const [newInstLabel, setNewInstLabel] = useState('');
  const [newInstShort, setNewInstShort] = useState('');
  const [newInstLevels, setNewInstLevels] = useState('Niveau 1, Niveau 2, Perfectionnement');
  const [newInstDesc, setNewInstDesc] = useState('');

  const effectivePlans: PublicPlanCatalogItem[] = useMemo(() => {
    if (catalogPlans && catalogPlans.length > 0) return catalogPlans;
    return plans.map((p, idx) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      institutionType: (p.institution_type || 'primaire_college_lycee') as InstitutionCategory,
      tierFamily: p.tier_family || 'business',
      monthlyPriceMad: p.monthly_price_eur,
      quarterlyMonthlyPriceMad:
        p.quarterly_monthly_price_eur ?? Math.round(p.monthly_price_eur * 0.92),
      annualMonthlyPriceMad: p.annual_monthly_price_eur,
      maxStudents: p.max_students,
      aiMonthlyQuota: p.ai_monthly_quota || 0,
      supportTier: p.support_tier || 'standard',
      isCustomQuote: Boolean(p.is_custom_quote),
      isActive: p.is_active !== 0,
      displayOrder: p.display_order || (idx + 1) * 10,
      description: p.description || '',
      features: JSON.parse(p.features_json || '[]') as string[],
      plannedFeatures: JSON.parse(p.planned_features_json || '[]') as string[],
      currency: 'MAD',
    }));
  }, [catalogPlans, plans]);

  const implementedModules = useMemo(() => {
    if (moduleCatalog && moduleCatalog.length > 0) {
      return moduleCatalog.filter((m) => m.implementationStatus === 'disponible');
    }
    return featureCatalog.map((f) => ({
      key: f.key,
      label: f.label,
      category: 'scolarite' as const,
      minPlan: f.minPlan,
      minTierFamily: 'essentiel' as const,
      implementationStatus: 'disponible' as const,
      applicableInstitutionTypes: ['*'],
      description: f.description,
    }));
  }, [moduleCatalog, featureCatalog]);

  const unavailableModules = useMemo(
    () => (moduleCatalog || []).filter((m) => m.implementationStatus === 'non_disponible'),
    [moduleCatalog]
  );

  const visiblePlans = useMemo(() => {
    if (selectedFilter === 'tous') return effectivePlans;
    return effectivePlans.filter((p) => p.institutionType === selectedFilter);
  }, [effectivePlans, selectedFilter]);

  const openPlanEditor = (plan: PublicPlanCatalogItem) => {
    setEditingPlan(plan);
    setEditName(plan.name);
    setEditMonthly(String(plan.monthlyPriceMad));
    setEditQuarterly(
      String(plan.quarterlyMonthlyPriceMad || Math.round(plan.monthlyPriceMad * 0.92))
    );
    setEditAnnual(String(plan.annualMonthlyPriceMad));
    setEditMaxStudents(String(plan.maxStudents));
    setEditAiQuota(String(plan.aiMonthlyQuota));
    setEditSupportTier(plan.supportTier);
    setEditCustomQuote(plan.isCustomQuote);
    setEditDescription(plan.description);
    setEditFeatures([...plan.features]);
    setErrorMsg(null);
  };

  const handleSavePlanConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    setSavingCode(editingPlan.code);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await adminApi.updatePlanConfig(editingPlan.code, {
        name: editName.trim(),
        monthlyPriceMad: Math.max(0, Number(editMonthly) || 0),
        quarterlyMonthlyPriceMad: Math.max(0, Number(editQuarterly) || 0),
        annualMonthlyPriceMad: Math.max(0, Number(editAnnual) || 0),
        maxStudents: Math.max(10, Number(editMaxStudents) || 100),
        aiMonthlyQuota: Math.max(0, Number(editAiQuota) || 0),
        supportTier: editSupportTier,
        isCustomQuote: editCustomQuote,
        description: editDescription.trim(),
        features: editFeatures,
      });
      setFeedback(`Formule « ${editName.trim()} » mise à jour en MAD.`);
      setEditingPlan(null);
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSavingCode(null);
    }
  };

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    setSavingCode('new_plan');
    setErrorMsg(null);
    try {
      await adminApi.createCustomPlan({
        code: newPlanCode.trim() || newPlanName.trim(),
        name: newPlanName.trim(),
        institutionType: newPlanInstType,
        tierFamily: newPlanTier,
        monthlyPriceMad: Math.max(0, Number(newPlanMonthly) || 0),
        quarterlyMonthlyPriceMad: Math.max(0, Number(newPlanQuarterly) || 0),
        annualMonthlyPriceMad: Math.max(0, Number(newPlanAnnual) || 0),
        maxStudents: Math.max(10, Number(newPlanMaxStudents) || 500),
        aiMonthlyQuota: Math.max(0, Number(newPlanAiQuota) || 0),
        supportTier: newPlanSupport,
        description: newPlanDesc.trim(),
        features: newPlanFeatures,
      });
      setFeedback(`Nouvelle formule « ${newPlanName.trim()} » ajoutée au catalogue MAD.`);
      setCreatePlanOpen(false);
      setNewPlanCode('');
      setNewPlanName('');
      setNewPlanDesc('');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de créer la formule.');
    } finally {
      setSavingCode(null);
    }
  };

  const handleCreateInstType = async (e: FormEvent) => {
    e.preventDefault();
    setSavingCode('new_inst');
    setErrorMsg(null);
    try {
      await adminApi.createInstitutionType({
        code: newInstCode.trim() || newInstLabel.trim(),
        label: newInstLabel.trim(),
        shortLabel: newInstShort.trim() || undefined,
        defaultLevels: newInstLevels
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        description: newInstDesc.trim() || undefined,
      });
      setFeedback(`Type d’établissement « ${newInstLabel.trim()} » ajouté au catalogue.`);
      setCreateInstOpen(false);
      setNewInstCode('');
      setNewInstLabel('');
      setNewInstShort('');
      setNewInstDesc('');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de créer ce type.');
    } finally {
      setSavingCode(null);
    }
  };

  const handleSaveGrace = async (e: FormEvent) => {
    e.preventDefault();
    setSavingCode('grace');
    setFeedback(null);
    try {
      const days = Math.max(0, Math.min(60, parseInt(graceInput, 10) || 0));
      await adminApi.updateGracePeriod(days);
      setFeedback(`Période de grâce globale fixée à ${days} jours.`);
      await onReload();
    } finally {
      setSavingCode(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Période de grâce & actions catalogue */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            Moteur SaaS : Tarifs MAD, Quotas IA & Types d’établissement
          </h2>
          <p className="text-xs text-slate-500">
            Configurez les packs par segment, ajustez les quotas mensuels IA et ajoutez des types
            d’établissement sans activer de modules non développés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <form onSubmit={handleSaveGrace} className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Grâce :</span>
            <input
              type="number"
              min={0}
              max={60}
              value={graceInput}
              onChange={(e) => setGraceInput(e.target.value)}
              className="w-16 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              disabled={savingCode === 'grace'}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              OK
            </button>
          </form>

          <button
            type="button"
            onClick={() => setCreateInstOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nouveau type</span>
          </button>

          <button
            type="button"
            onClick={() => setCreatePlanOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nouvelle formule</span>
          </button>
        </div>
      </div>

      {feedback && (
        <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2">
          {feedback}
        </p>
      )}
      {errorMsg && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">
          {errorMsg}
        </p>
      )}

      {/* Filtre par type d'établissement */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setSelectedFilter('tous')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
            selectedFilter === 'tous' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Toutes les formules ({effectivePlans.length})
        </button>
        {(institutionTypes || []).map((inst) => (
          <button
            key={inst.code}
            type="button"
            onClick={() => setSelectedFilter(inst.code)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              selectedFilter === inst.code
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {inst.shortLabel || inst.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setSelectedFilter('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
            selectedFilter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Multi-campus / Devis
        </button>
      </div>

      {/* Cartes des formules */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {visiblePlans.map((plan) => (
          <div
            key={plan.code}
            className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <p className="text-[11px] font-medium text-[#2563EB]">
                    {plan.institutionType === 'all'
                      ? 'Tous types · Multi-campus'
                      : getInstitutionLabel(plan.institutionType, institutionTypes)}
                  </p>
                  <h3 className="text-base font-display font-bold text-slate-900">{plan.name}</h3>
                  <p className="text-[11px] font-mono text-slate-400">{plan.code}</p>
                </div>
                <Shield className="w-4 h-4 text-[#2563EB] shrink-0" />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-slate-50 rounded-lg p-3 border border-slate-100">
                <div>
                  <span className="text-[11px] text-slate-500 block">Mensuel HT</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {plan.isCustomQuote ? 'Sur devis' : formatCurrencyMad(plan.monthlyPriceMad)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Trimestriel / mois HT</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {plan.isCustomQuote
                      ? 'Sur devis'
                      : formatCurrencyMad(plan.quarterlyMonthlyPriceMad)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Annuel / mois HT</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {plan.isCustomQuote
                      ? 'Sur devis'
                      : formatCurrencyMad(plan.annualMonthlyPriceMad)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Max apprenants</span>
                  <span className="font-mono text-slate-800">
                    {plan.maxStudents.toLocaleString('fr-FR')}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Quota IA / mois</span>
                  <span className="font-mono text-slate-800">{plan.aiMonthlyQuota} req.</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Support SLA</span>
                  <span className="text-slate-800">
                    {SUPPORT_TIER_LABELS[plan.supportTier] || plan.supportTier}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{plan.description}</p>

              <div className="space-y-1 text-xs">
                <p className="text-[11px] font-semibold text-slate-700">
                  {plan.features.length} module(s) disponible(s) activé(s)
                </p>
                {plan.plannedFeatures.length > 0 && (
                  <p className="text-[11px] text-amber-700 flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{plan.plannedFeatures.length} module(s) en préparation (non activés)</span>
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => openPlanEditor(plan)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Configurer tarifs, quotas & modules</span>
            </button>
          </div>
        ))}
      </div>

      {/* Section honnête des modules non développés */}
      {unavailableModules.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900">
            <Clock className="w-4 h-4 shrink-0" />
            <h3 className="text-xs font-semibold uppercase tracking-wide">
              Modules en préparation (non développés — non activables dans les packs)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {unavailableModules.map((mod) => (
              <div
                key={mod.key}
                className="rounded-lg border border-amber-200/80 bg-white p-3 text-xs space-y-1 opacity-85"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">{mod.label}</span>
                  <span className="text-[10px] font-mono text-amber-700">En préparation</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {mod.unavailableReason || mod.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal édition d'une formule */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePlanConfig}
            className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-mono text-slate-500">{editingPlan.code}</p>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Configurer la formule · {editingPlan.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Nom commercial</span>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Support SLA</span>
                <select
                  value={editSupportTier}
                  onChange={(e) => setEditSupportTier(e.target.value as SupportTier)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="standard">Standard</option>
                  <option value="prioritaire">Prioritaire</option>
                  <option value="dedie">Dédié & SLA</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Mensuel (MAD)</span>
                <input
                  type="number"
                  min={0}
                  value={editMonthly}
                  onChange={(e) => setEditMonthly(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Trimestriel/m (MAD)</span>
                <input
                  type="number"
                  min={0}
                  value={editQuarterly}
                  onChange={(e) => setEditQuarterly(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Annuel/mois (MAD)</span>
                <input
                  type="number"
                  min={0}
                  value={editAnnual}
                  onChange={(e) => setEditAnnual(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Max apprenants</span>
                <input
                  type="number"
                  min={10}
                  value={editMaxStudents}
                  onChange={(e) => setEditMaxStudents(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Quota IA / mois</span>
                <input
                  type="number"
                  min={0}
                  value={editAiQuota}
                  onChange={(e) => setEditAiQuota(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={editCustomQuote}
                onChange={(e) => setEditCustomQuote(e.target.checked)}
                className="rounded border-slate-300 text-[#2563EB]"
              />
              <span>Tarification « Sur devis » (masque le prix fixe sur la landing page)</span>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Description commerciale</span>
              <textarea
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-800 block">
                Modules réellement disponibles inclus ({editFeatures.length})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto p-2 rounded-xl bg-slate-50 border border-slate-200">
                {implementedModules.map((mod) => {
                  const checked = editFeatures.includes(mod.key);
                  return (
                    <label
                      key={mod.key}
                      className="flex items-start gap-2 p-2 rounded-lg bg-white border border-slate-200/80 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditFeatures((prev) =>
                            prev.includes(mod.key)
                              ? prev.length > 1
                                ? prev.filter((k) => k !== mod.key)
                                : prev
                              : [...prev, mod.key]
                          )
                        }
                        className="mt-0.5 rounded border-slate-300 text-[#2563EB]"
                      />
                      <div>
                        <p className="font-medium text-slate-800">{mod.label}</p>
                        <p className="text-[11px] text-slate-500">{mod.description}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingCode === editingPlan.code}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer la formule</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal création nouvelle formule */}
      {createPlanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
          <form
            onSubmit={handleCreatePlan}
            className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl my-8"
          >
            <h3 className="text-base font-display font-bold text-slate-900">
              Créer une nouvelle formule SaaS (MAD)
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Code unique *</span>
                <input
                  type="text"
                  required
                  value={newPlanCode}
                  onChange={(e) => setNewPlanCode(e.target.value)}
                  placeholder="ex: lycee_excellence"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Nom commercial *</span>
                <input
                  type="text"
                  required
                  value={newPlanName}
                  onChange={(e) => setNewPlanName(e.target.value)}
                  placeholder="Lycée Excellence"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Type d’établissement</span>
                <select
                  value={newPlanInstType}
                  onChange={(e) => setNewPlanInstType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {(institutionTypes || []).map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.shortLabel || t.label}
                    </option>
                  ))}
                  <option value="all">Tous types</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Gamme</span>
                <select
                  value={newPlanTier}
                  onChange={(e) => setNewPlanTier(e.target.value as TierFamily)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="essentiel">Essentiel</option>
                  <option value="business">Business</option>
                  <option value="premium">Premium</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Support SLA</span>
                <select
                  value={newPlanSupport}
                  onChange={(e) => setNewPlanSupport(e.target.value as SupportTier)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="standard">Standard</option>
                  <option value="prioritaire">Prioritaire</option>
                  <option value="dedie">Dédié</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Mensuel MAD</span>
                <input
                  type="number"
                  min={0}
                  value={newPlanMonthly}
                  onChange={(e) => setNewPlanMonthly(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Trimestriel MAD</span>
                <input
                  type="number"
                  min={0}
                  value={newPlanQuarterly}
                  onChange={(e) => setNewPlanQuarterly(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Annuel MAD</span>
                <input
                  type="number"
                  min={0}
                  value={newPlanAnnual}
                  onChange={(e) => setNewPlanAnnual(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Max élèves</span>
                <input
                  type="number"
                  min={10}
                  value={newPlanMaxStudents}
                  onChange={(e) => setNewPlanMaxStudents(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Quota IA</span>
                <input
                  type="number"
                  min={0}
                  value={newPlanAiQuota}
                  onChange={(e) => setNewPlanAiQuota(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
            </div>

            <textarea
              rows={2}
              value={newPlanDesc}
              onChange={(e) => setNewPlanDesc(e.target.value)}
              placeholder="Description commerciale..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />

            <div className="space-y-1.5 max-h-44 overflow-y-auto p-2 rounded-xl bg-slate-50 border border-slate-200">
              {implementedModules.map((mod) => (
                <label key={mod.key} className="flex items-center gap-2 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={newPlanFeatures.includes(mod.key)}
                    onChange={() =>
                      setNewPlanFeatures((prev) =>
                        prev.includes(mod.key)
                          ? prev.length > 1
                            ? prev.filter((k) => k !== mod.key)
                            : prev
                          : [...prev, mod.key]
                      )
                    }
                  />
                  <span>{mod.label}</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreatePlanOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingCode === 'new_plan'}
                className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                Créer la formule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal création nouveau type d'établissement */}
      {createInstOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <form
            onSubmit={handleCreateInstType}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-display font-bold text-slate-900">
              Ajouter un type d’établissement
            </h3>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Code technique *</span>
              <input
                type="text"
                required
                value={newInstCode}
                onChange={(e) => setNewInstCode(e.target.value)}
                placeholder="ex: institut_langues"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Libellé complet *</span>
              <input
                type="text"
                required
                value={newInstLabel}
                onChange={(e) => setNewInstLabel(e.target.value)}
                placeholder="Institut de langues & certifications"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Libellé court (onglet)</span>
              <input
                type="text"
                value={newInstShort}
                onChange={(e) => setNewInstShort(e.target.value)}
                placeholder="Instituts de langues"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                Niveaux par défaut (séparés par des virgules)
              </span>
              <input
                type="text"
                value={newInstLevels}
                onChange={(e) => setNewInstLevels(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            <textarea
              rows={2}
              value={newInstDesc}
              onChange={(e) => setNewInstDesc(e.target.value)}
              placeholder="Description..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateInstOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingCode === 'new_inst'}
                className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                Ajouter ce type
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function EmailsAuditView({
  emailLogs,
  activityLogs,
  onReload,
  onOpenActivationUrl,
}: {
  emailLogs: EmailLogRow[];
  activityLogs: ActivityLogRow[];
  onReload: () => Promise<void>;
  onOpenActivationUrl?: (url: string) => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const [subTab, setSubTab] = useState<'emails' | 'audit'>('emails');

  const handleRetryQueue = async () => {
    setRetrying(true);
    try {
      await adminApi.processEmailQueue();
      await onReload();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('emails')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'emails' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Emails transactionnels ({emailLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'audit' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Journal d’audit ({activityLogs.length})
          </button>
        </div>

        {subTab === 'emails' && (
          <button
            type="button"
            disabled={retrying}
            onClick={() => void handleRetryQueue()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{retrying ? 'Traitement...' : 'Relancer la file d’envoi'}</span>
          </button>
        )}
      </div>

      {subTab === 'emails' ? (
        emailLogs.length === 0 ? (
          <EmptyStateBox
            title="Aucun email journalisé"
            description="Les notifications, confirmations et invitations d’activation générées par le système sont consignées ici."
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {emailLogs.map((eml) => (
              <div key={eml.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {eml.event_type}
                    </span>
                    <span className="font-medium text-slate-900">{eml.recipient_email}</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500">
                    <span>
                      Statut :{' '}
                      <strong
                        className={
                          eml.status === 'failed'
                            ? 'text-red-700'
                            : eml.status === 'sent'
                            ? 'text-emerald-700'
                            : 'text-slate-800'
                        }
                      >
                        {eml.status}
                      </strong>{' '}
                      ({eml.attempts}/{eml.max_attempts})
                    </span>
                    <span>{formatDateShort(eml.created_at)}</span>
                  </div>
                </div>
                <p className="text-xs font-semibold text-slate-800">{eml.subject}</p>
                <p className="text-xs text-slate-600 whitespace-pre-line">{eml.body_preview}</p>
                {eml.action_url && onOpenActivationUrl && (
                  <button
                    type="button"
                    onClick={() => onOpenActivationUrl(eml.action_url!)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Ouvrir le lien sécurisé ({eml.action_url})</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      ) : activityLogs.length === 0 ? (
        <EmptyStateBox
          title="Journal d’audit vide"
          description="Toutes les actions administrateur et activations de comptes sont tracées ici."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Acteur</th>
                  <th className="py-2.5 px-4">Établissement / Tenant</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {activityLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateShort(log.created_at)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {log.actor_email || 'Système'}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-medium text-slate-900">{log.institution_name}</span>
                      {log.tenant_id && (
                        <span className="block text-[10px] font-mono text-slate-400">
                          {log.tenant_id}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
