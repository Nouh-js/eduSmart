import { useMemo, useState, type FormEvent } from 'react';
import { Check, CheckCircle2, ExternalLink, Plus, Search, UserCheck, X } from 'lucide-react';
import {
  INSTITUTION_OPTIONS,
  ORGANIZATION_STRUCTURE_OPTIONS,
} from '../../config/landingContent';
import { adminApi } from '../../services/apiClient';
import type {
  BillingCadence,
  ConvertClientPayload,
  ConvertClientResponse,
  DemoRequestRow,
  InstitutionCategory,
  InstitutionTypeCatalogItem,
  OrganizationStructure,
  OrganizationStructureItem,
  PlanCode,
  ProspectRow,
  PublicPlanCatalogItem,
  SubscriptionRequestRow,
  SubscriptionRequestStatus,
} from '../../types/saas';
import {
  EmptyStateBox,
  formatCurrencyMad,
  formatDateShort,
  getBillingCadenceLabel,
  getDemoStatusProps,
  getInstitutionLabel,
  getPlanLabel,
  getStageStatusProps,
  getStructureLabel,
  getSubRequestStatusProps,
  SUBSCRIPTION_REQUEST_STATUS_LABELS,
  StatusIndicator,
} from './BackofficeHelpers';

const PROSPECT_STAGES = [
  { value: 'nouveau', label: 'Nouveau' },
  { value: 'qualification', label: 'Qualification' },
  { value: 'demo_planifiee', label: 'Démo planifiée' },
  { value: 'essai_gratuit', label: 'Essai gratuit' },
  { value: 'offre_envoyee', label: 'Offre envoyée' },
  { value: 'active', label: 'Converti / Actif' },
  { value: 'archive', label: 'Archivé' },
];

const DEMO_STATUSES = [
  { value: 'nouveau', label: 'Nouveau' },
  { value: 'en_cours', label: 'Planifiée / En cours' },
  { value: 'termine', label: 'Terminée' },
  { value: 'essai_accorde', label: 'Essai gratuit accordé' },
  { value: 'archive', label: 'Archivée' },
];

const SUB_REQ_STATUSES: SubscriptionRequestStatus[] = [
  'nouvelle_demande',
  'contacte',
  'en_cours_de_traitement',
  'en_attente_de_paiement',
  'paiement_confirme',
  'en_cours_d_activation',
  'confirmee',
  'actif',
  'refuse',
  'refusee',
];

function computeRenewalDate(startDateStr: string, cadence: BillingCadence): string {
  const base = startDateStr ? new Date(`${startDateStr.slice(0, 10)}T00:00:00Z`) : new Date();
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  const monthsToAdd = cadence === 'annuel' ? 12 : cadence === 'trimestriel' ? 3 : 1;
  const startDay = base.getUTCDate();
  const target = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + monthsToAdd, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  target.setUTCDate(Math.min(startDay, lastDay));
  return target.toISOString().slice(0, 10);
}

export interface ConversionPrefill {
  prospectId?: string;
  subscriptionRequestId?: string;
  demoRequestId?: string;
  upgradeSchoolId?: string;
  institutionName?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  city?: string;
  institutionType?: InstitutionCategory;
  organizationStructure?: OrganizationStructure;
  planCode?: PlanCode;
  billingCadence?: BillingCadence;
  estimatedStudents?: number;
}

export function ConvertToClientModal({
  prefill,
  catalogPlans,
  institutionTypes,
  organizationStructures,
  onClose,
  onConverted,
  onOpenActivationUrl,
}: {
  prefill: ConversionPrefill;
  catalogPlans?: PublicPlanCatalogItem[];
  institutionTypes?: InstitutionTypeCatalogItem[];
  organizationStructures?: OrganizationStructureItem[];
  onClose: () => void;
  onConverted: () => Promise<void>;
  onOpenActivationUrl?: (url: string) => void;
}) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const initialCadence = prefill.billingCadence || 'annuel';

  const planChoices = useMemo(() => {
    if (catalogPlans && catalogPlans.length > 0) return catalogPlans.filter((p) => p.isActive);
    return [
      {
        code: 'starter',
        name: 'Starter',
        monthlyPriceMad: 1900,
        quarterlyMonthlyPriceMad: 1750,
        annualMonthlyPriceMad: 1550,
        isCustomQuote: false,
      },
      {
        code: 'business',
        name: 'Business',
        monthlyPriceMad: 4900,
        quarterlyMonthlyPriceMad: 4500,
        annualMonthlyPriceMad: 3900,
        isCustomQuote: false,
      },
      {
        code: 'premium_ai',
        name: 'Premium AI',
        monthlyPriceMad: 11900,
        quarterlyMonthlyPriceMad: 10900,
        annualMonthlyPriceMad: 9500,
        isCustomQuote: false,
      },
    ] as Array<
      Pick<
        PublicPlanCatalogItem,
        'code' | 'name' | 'monthlyPriceMad' | 'quarterlyMonthlyPriceMad' | 'annualMonthlyPriceMad' | 'isCustomQuote'
      >
    >;
  }, [catalogPlans]);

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

  const [institutionName, setInstitutionName] = useState(prefill.institutionName || '');
  const [contactName, setContactName] = useState(prefill.contactName || '');
  const [email, setEmail] = useState(prefill.email || '');
  const [phone, setPhone] = useState(prefill.phone || '');
  const [city, setCity] = useState(prefill.city || '');
  const [institutionType, setInstitutionType] = useState<InstitutionCategory>(
    prefill.institutionType === 'reseau_multi_campus'
      ? 'primaire_college_lycee'
      : prefill.institutionType || 'primaire_college_lycee'
  );
  const [organizationStructure, setOrganizationStructure] = useState<OrganizationStructure>(
    prefill.organizationStructure ||
      (prefill.institutionType === 'reseau_multi_campus'
        ? 'reseau_multi_campus'
        : 'etablissement_unique')
  );
  const [planCode, setPlanCode] = useState<PlanCode>(prefill.planCode || 'business');
  const [billingCadence, setBillingCadence] = useState<BillingCadence>(initialCadence);
  const [customPriceMad, setCustomPriceMad] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [renewalDate, setRenewalDate] = useState(() =>
    computeRenewalDate(todayStr, initialCadence)
  );
  const [paymentStatus, setPaymentStatus] = useState<'en_attente' | 'confirme' | 'paye'>('paye');
  const [estimatedStudents, setEstimatedStudents] = useState(
    String(prefill.estimatedStudents || 650)
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConvertClientResponse | null>(null);

  const selectedPlanMeta = planChoices.find((p) => p.code === planCode);

  const handleCadenceChange = (next: BillingCadence) => {
    setBillingCadence(next);
    setRenewalDate(computeRenewalDate(startDate, next));
  };

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart);
    setRenewalDate(computeRenewalDate(nextStart, billingCadence));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const parsedCustom = customPriceMad.trim() ? Number(customPriceMad.trim()) : undefined;

    const payload: ConvertClientPayload & { upgradeSchoolId?: string } = {
      prospectId: prefill.prospectId,
      subscriptionRequestId: prefill.subscriptionRequestId,
      demoRequestId: prefill.demoRequestId,
      upgradeSchoolId: prefill.upgradeSchoolId,
      institutionName: institutionName.trim(),
      contactName: contactName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      city: city.trim() || undefined,
      institutionType,
      organizationStructure,
      planCode,
      billingCadence,
      startDate,
      renewalDate,
      paymentStatus,
      estimatedStudents: parseInt(estimatedStudents, 10) || 450,
      customPriceMad:
        parsedCustom !== undefined && Number.isFinite(parsedCustom) && parsedCustom >= 0
          ? parsedCustom
          : undefined,
    };

    try {
      const created = await adminApi.convertToClient(payload);
      setResult(created);
      await onConverted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de convertir ce dossier en client.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 p-6 space-y-5 shadow-2xl my-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium text-[#2563EB]">
              Validation & Provisionnement Multi-Tenant
            </p>
            <h3 className="text-lg font-display font-bold text-slate-900">
              {result ? 'Compte établissement créé' : 'Convertir en client EduSmart AI'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {result ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-950 space-y-1">
                <p className="font-semibold">
                  Établissement provisionné et invitation générée avec succès.
                </p>
                <p>
                  L’email contenant le lien d’activation à usage unique a été journalisé et envoyé à{' '}
                  <span className="font-mono font-semibold">{email}</span>.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Tenant ID</span>
                <span className="font-mono font-semibold text-slate-900">{result.tenantId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Facture associée (MAD TTC)</span>
                <span className="font-mono text-slate-900">{result.invoiceNumber}</span>
              </div>
              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <span className="block text-slate-500">Lien temporaire d’activation :</span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 block truncate rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-[11px] font-mono text-slate-800">
                    {result.activationUrl}
                  </code>
                  {onOpenActivationUrl && (
                    <button
                      type="button"
                      onClick={() => onOpenActivationUrl(result.activationUrl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Tester l’activation</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Nom de l’établissement *</span>
                <input
                  type="text"
                  required
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Responsable *</span>
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Email administrateur *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Téléphone</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Type d’établissement</span>
                <select
                  value={institutionType}
                  onChange={(e) => setInstitutionType(e.target.value as InstitutionCategory)}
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
                  value={organizationStructure}
                  onChange={(e) =>
                    setOrganizationStructure(e.target.value as OrganizationStructure)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {structChoices.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Formule choisie</span>
                <select
                  value={planCode}
                  onChange={(e) => setPlanCode(e.target.value as PlanCode)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {planChoices.map((p) => {
                    const unitMad =
                      billingCadence === 'annuel'
                        ? p.annualMonthlyPriceMad
                        : billingCadence === 'trimestriel'
                        ? p.quarterlyMonthlyPriceMad || p.monthlyPriceMad
                        : p.monthlyPriceMad;
                    return (
                      <option key={p.code} value={p.code}>
                        {p.name} ({p.isCustomQuote ? 'Sur devis' : `${unitMad} MAD`})
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Cycle de facturation</span>
                <select
                  value={billingCadence}
                  onChange={(e) => handleCadenceChange(e.target.value as BillingCadence)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="mensuel">Mensuel (1 mois)</option>
                  <option value="trimestriel">Trimestriel (3 mois)</option>
                  <option value="annuel">Annuel (12 mois)</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Statut du paiement</span>
                <select
                  value={paymentStatus}
                  onChange={(e) =>
                    setPaymentStatus(e.target.value as 'en_attente' | 'confirme' | 'paye')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="paye">Payé (active l’accès)</option>
                  <option value="confirme">Confirmé (active l’accès)</option>
                  <option value="en_attente">En attente (reste bloqué)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Date de début</span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Renouvellement</span>
                <input
                  type="date"
                  required
                  value={renewalDate}
                  onChange={(e) => setRenewalDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Capacité élèves</span>
                <input
                  type="number"
                  min={20}
                  value={estimatedStudents}
                  onChange={(e) => setEstimatedStudents(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  Tarif négocié MAD {selectedPlanMeta?.isCustomQuote ? '*' : '(opt.)'}
                </span>
                <input
                  type="number"
                  min={0}
                  required={Boolean(selectedPlanMeta?.isCustomQuote)}
                  value={customPriceMad}
                  onChange={(e) => setCustomPriceMad(e.target.value)}
                  placeholder={
                    selectedPlanMeta?.isCustomQuote
                      ? 'Ex: 18500'
                      : String(
                          billingCadence === 'annuel'
                            ? selectedPlanMeta?.annualMonthlyPriceMad ?? 3900
                            : billingCadence === 'trimestriel'
                            ? selectedPlanMeta?.quarterlyMonthlyPriceMad ?? 4500
                            : selectedPlanMeta?.monthlyPriceMad ?? 4900
                        )
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Ville</span>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Casablanca, Rabat, Marrakech..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            {error && (
              <p
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  {submitting ? 'Provisionnement...' : 'Créer le compte & envoyer l’invitation'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function ProspectsView({
  prospects,
  catalogPlans,
  institutionTypes,
  organizationStructures,
  onReload,
  onOpenActivationUrl,
}: {
  prospects: ProspectRow[];
  catalogPlans?: PublicPlanCatalogItem[];
  institutionTypes?: InstitutionTypeCatalogItem[];
  organizationStructures?: OrganizationStructureItem[];
  onReload: () => Promise<void>;
  onOpenActivationUrl?: (url: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('tous');
  const [editing, setEditing] = useState<ProspectRow | null>(null);
  const [editStage, setEditStage] = useState('qualification');
  const [editOwner, setEditOwner] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [converting, setConverting] = useState<ConversionPrefill | null>(null);

  const [addingOpen, setAddingOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newInstitution, setNewInstitution] = useState('');
  const [newType, setNewType] = useState<InstitutionCategory>('primaire_college_lycee');
  const [newStructure, setNewStructure] = useState<OrganizationStructure>('etablissement_unique');
  const [newRange, setNewRange] = useState('450 – 1 200 apprenants');
  const [newPlan, setNewPlan] = useState<PlanCode>('business');
  const [newNotes, setNewNotes] = useState('');

  const instChoices = useMemo(() => {
    if (institutionTypes && institutionTypes.length > 0) {
      return institutionTypes.map((t) => ({ value: t.code, label: t.label }));
    }
    return INSTITUTION_OPTIONS;
  }, [institutionTypes]);

  const planChoices = useMemo(() => {
    if (catalogPlans && catalogPlans.length > 0) return catalogPlans.filter((p) => p.isActive);
    return [
      { code: 'starter', name: 'Starter' },
      { code: 'business', name: 'Business' },
      { code: 'premium_ai', name: 'Premium AI' },
    ];
  }, [catalogPlans]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prospects.filter((p) => {
      const matchStage = stageFilter === 'tous' || p.follow_up_stage === stageFilter;
      const matchQuery =
        !q ||
        p.institution_name.toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.reference_code.toLowerCase().includes(q);
      return matchStage && matchQuery;
    });
  }, [prospects, search, stageFilter]);

  const openEditor = (p: ProspectRow) => {
    setEditing(p);
    setEditStage(p.follow_up_stage);
    setEditOwner(p.assigned_owner || '');
    setEditNotes(p.notes || '');
  };

  const handleSaveFollowUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await adminApi.updateProspect(editing.id, {
        followUpStage: editStage,
        assignedOwner: editOwner.trim() || undefined,
        notes: editNotes.trim(),
      });
      setEditing(null);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateManual = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || !newInstitution.trim()) return;
    setSaving(true);
    try {
      await adminApi.createProspect({
        fullName: newName.trim(),
        email: newEmail.trim(),
        phone: newPhone.trim() || undefined,
        city: newCity.trim() || undefined,
        institutionName: newInstitution.trim(),
        institutionType: newType,
        organizationStructure: newStructure,
        studentRange: newRange,
        desiredPlan: newPlan,
        notes: newNotes.trim() || undefined,
      });
      setAddingOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewCity('');
      setNewInstitution('');
      setNewNotes('');
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un prospect..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Filtrer par étape commerciale"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#2563EB]"
          >
            <option value="tous">Toutes les étapes</option>
            {PROSPECT_STAGES.map((stage) => (
              <option key={stage.value} value={stage.value}>
                {stage.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setAddingOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Nouveau prospect</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyStateBox
          title="Aucun prospect trouvé"
          description="Les contacts enregistrés via la landing page ou ajoutés manuellement apparaîtront ici."
          actionLabel="Ajouter un prospect"
          onAction={() => setAddingOpen(true)}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Référence</th>
                  <th className="py-2.5 px-4">Établissement & Structure</th>
                  <th className="py-2.5 px-4">Contact</th>
                  <th className="py-2.5 px-4">Formule / Ville</th>
                  <th className="py-2.5 px-4">Étape commerciale</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((p) => {
                  const stageProps = getStageStatusProps(p.follow_up_stage);
                  const isConverted = Boolean(p.converted_school_id);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {p.reference_code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{p.institution_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {getInstitutionLabel(p.institution_type, institutionTypes)} ·{' '}
                          {getStructureLabel(p.organization_structure)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div className="font-medium text-slate-800">{p.full_name}</div>
                        <div className="text-[11px] text-slate-500">{p.email}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>
                          {p.desired_plan ? getPlanLabel(p.desired_plan, catalogPlans) : 'À qualifier'}
                        </div>
                        <div className="text-[11px] text-slate-500">{p.city || '—'}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusIndicator variant={stageProps.variant} label={stageProps.label} />
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateShort(p.created_at)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditor(p)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          Suivi
                        </button>
                        {!isConverted && (
                          <button
                            type="button"
                            onClick={() =>
                              setConverting({
                                prospectId: p.id,
                                institutionName: p.institution_name,
                                contactName: p.full_name,
                                email: p.email,
                                phone: p.phone || '',
                                city: p.city || '',
                                institutionType: p.institution_type,
                                organizationStructure: p.organization_structure,
                                planCode: p.desired_plan || 'business',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md transition-colors cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Convertir en client</span>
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

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <form
            onSubmit={handleSaveFollowUp}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <div>
              <p className="text-xs font-mono text-slate-500">{editing.reference_code}</p>
              <h3 className="text-base font-display font-bold text-slate-900">
                Suivi commercial · {editing.institution_name}
              </h3>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Étape du pipeline</span>
              <select
                value={editStage}
                onChange={(e) => setEditStage(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {PROSPECT_STAGES.map((stage) => (
                  <option key={stage.value} value={stage.value}>
                    {stage.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Responsable commercial</span>
              <input
                type="text"
                value={editOwner}
                onChange={(e) => setEditOwner(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Notes de suivi</span>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                placeholder="Compte-rendu d'échange, prochaines actions..."
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {addingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <form
            onSubmit={handleCreateManual}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-display font-bold text-slate-900">
              Enregistrer un nouveau prospect
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nom complet *"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Email *"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newInstitution}
                onChange={(e) => setNewInstitution(e.target.value)}
                placeholder="Établissement *"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="Téléphone"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                placeholder="Ville"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <select
                value={newPlan}
                onChange={(e) => setNewPlan(e.target.value as PlanCode)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {planChoices.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as InstitutionCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {instChoices.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={newStructure}
                onChange={(e) => setNewStructure(e.target.value as OrganizationStructure)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {ORGANIZATION_STRUCTURE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={newRange}
              onChange={(e) => setNewRange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            >
              <option value="Moins de 450 apprenants">Moins de 450 apprenants</option>
              <option value="450 – 1 200 apprenants">450 – 1 200 apprenants</option>
              <option value="1 200 – 3 500 apprenants">1 200 – 3 500 apprenants</option>
              <option value="Plus de 3 500 / Multi-campus">Plus de 3 500 / Multi-campus</option>
            </select>

            <textarea
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Notes commerciales..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddingOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Création...' : 'Créer le prospect'}
              </button>
            </div>
          </form>
        </div>
      )}

      {converting && (
        <ConvertToClientModal
          prefill={converting}
          catalogPlans={catalogPlans}
          institutionTypes={institutionTypes}
          organizationStructures={organizationStructures}
          onClose={() => setConverting(null)}
          onConverted={onReload}
          onOpenActivationUrl={onOpenActivationUrl}
        />
      )}
    </div>
  );
}

export function DemosView({
  demos,
  catalogPlans,
  institutionTypes,
  organizationStructures,
  onReload,
  onOpenActivationUrl,
}: {
  demos: DemoRequestRow[];
  catalogPlans?: PublicPlanCatalogItem[];
  institutionTypes?: InstitutionTypeCatalogItem[];
  organizationStructures?: OrganizationStructureItem[];
  onReload: () => Promise<void>;
  onOpenActivationUrl?: (url: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<DemoRequestRow | null>(null);
  const [status, setStatus] = useState('nouveau');
  const [scheduledDate, setScheduledDate] = useState('');
  const [meetingNotes, setMeetingNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [converting, setConverting] = useState<ConversionPrefill | null>(null);

  // Modal Essai gratuit contrôlé par le Super Admin
  const [trialTarget, setTrialTarget] = useState<DemoRequestRow | null>(null);
  const [trialPlanCode, setTrialPlanCode] = useState<PlanCode>('business');
  const [trialDays, setTrialDays] = useState<number>(14);
  const [trialStartDate, setTrialStartDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [trialAiQuota, setTrialAiQuota] = useState<string>('');
  const [trialNotes, setTrialNotes] = useState<string>('');
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [trialResult, setTrialResult] = useState<{
    institutionName: string;
    tenantId: string;
    planName: string;
    trialDays: number;
    expirationDate: string;
    activationUrl: string | null;
  } | null>(null);

  const activePlans = useMemo(
    () => (catalogPlans || []).filter((p) => p.isActive && !p.isCustomQuote),
    [catalogPlans]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return demos.filter(
      (d) =>
        !q ||
        d.institution_name.toLowerCase().includes(q) ||
        d.full_name.toLowerCase().includes(q) ||
        d.reference_code.toLowerCase().includes(q)
    );
  }, [demos, search]);

  const openEditor = (d: DemoRequestRow) => {
    setEditing(d);
    setStatus(d.status);
    setScheduledDate(d.scheduled_date || '');
    setMeetingNotes(d.meeting_notes || '');
  };

  const openTrialModal = (d: DemoRequestRow) => {
    setTrialTarget(d);
    setTrialPlanCode(d.desired_plan || 'business');
    setTrialDays(14);
    setTrialStartDate(new Date().toISOString().slice(0, 10));
    setTrialAiQuota('');
    setTrialNotes(d.meeting_notes || '');
    setTrialError(null);
    setTrialResult(null);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await adminApi.updateDemoRequest(editing.id, {
        status,
        scheduledDate: scheduledDate.trim(),
        meetingNotes: meetingNotes.trim(),
      });
      setEditing(null);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  const handleApproveTrial = async (e: FormEvent) => {
    e.preventDefault();
    if (!trialTarget) return;
    setTrialBusy(true);
    setTrialError(null);
    try {
      const parsedQuota = trialAiQuota.trim() ? Math.max(0, Number(trialAiQuota)) : undefined;
      const res = await adminApi.approveDemoTrial(trialTarget.id, {
        planCode: trialPlanCode,
        trialDays: Math.max(1, Math.min(90, trialDays)),
        startDate: trialStartDate,
        aiQuotaOverride: parsedQuota,
        meetingNotes: trialNotes.trim() || undefined,
      });
      setTrialResult({
        institutionName: trialTarget.institution_name,
        tenantId: res.tenantId,
        planName: res.planName,
        trialDays: res.trialDays,
        expirationDate: res.expirationDate,
        activationUrl: res.activationUrl,
      });
      await onReload();
    } catch (err) {
      setTrialError(
        err instanceof Error ? err.message : 'Impossible d’accorder cet essai gratuit.'
      );
    } finally {
      setTrialBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="relative w-full sm:w-72">
        <Search
          className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher une demande de démo..."
          className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyStateBox
          title="Aucune demande de démonstration"
          description="Les demandes soumises depuis la landing page apparaîtront ici avec le statut Nouveau."
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Référence</th>
                  <th className="py-2.5 px-4">Établissement & Profil</th>
                  <th className="py-2.5 px-4">Responsable</th>
                  <th className="py-2.5 px-4">Créneau / Formule</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((d) => {
                  const stProps = getDemoStatusProps(d.status);
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {d.reference_code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{d.institution_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {getInstitutionLabel(d.institution_type, institutionTypes)} ·{' '}
                          {getStructureLabel(d.organization_structure)}
                          {d.campus_count && d.campus_count > 1 ? ` · ${d.campus_count} sites` : ''}
                          {d.city ? ` · ${d.city}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div className="font-medium text-slate-800">{d.full_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {d.email} · {d.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>
                          {d.preferred_date ? `${d.preferred_date} · ` : ''}
                          {d.preferred_slot}
                        </div>
                        <div className="text-[11px] text-[#2563EB]">
                          {d.desired_plan ? getPlanLabel(d.desired_plan, catalogPlans) : 'Business'}
                          {d.scheduled_date ? ` · Fixée : ${d.scheduled_date}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusIndicator variant={stProps.variant} label={stProps.label} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEditor(d)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          Planifier
                        </button>
                        {d.status !== 'active' && d.status !== 'essai_accorde' && (
                          <button
                            type="button"
                            onClick={() => openTrialModal(d)}
                            className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors cursor-pointer"
                          >
                            Essai gratuit
                          </button>
                        )}
                        {d.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() =>
                              setConverting({
                                demoRequestId: d.id,
                                prospectId: d.prospect_id || undefined,
                                institutionName: d.institution_name,
                                contactName: d.full_name,
                                email: d.email,
                                phone: d.phone,
                                city: d.city || '',
                                institutionType: d.institution_type,
                                organizationStructure: d.organization_structure,
                                planCode: d.desired_plan || 'business',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Convertir</span>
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

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <div>
              <p className="text-xs font-mono text-slate-500">{editing.reference_code}</p>
              <h3 className="text-base font-display font-bold text-slate-900">
                Gestion démo · {editing.institution_name}
              </h3>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Statut</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {DEMO_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Date confirmée (AAAA-MM-JJ)</span>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Notes de démonstration</span>
              <textarea
                rows={3}
                value={meetingNotes}
                onChange={(e) => setMeetingNotes(e.target.value)}
                placeholder="Besoins identifiés, décisionnaires présents..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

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
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Enregistrement...' : 'Mettre à jour'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Accorder un essai gratuit */}
      {trialTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <p className="text-xs font-medium text-emerald-700">
                  Essai gratuit contrôlé par le Super Admin
                </p>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Accorder un essai · {trialTarget.institution_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTrialTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {trialResult ? (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-1 text-emerald-950">
                  <p className="font-semibold">
                    Essai gratuit activé pour {trialResult.trialDays} jours ({trialResult.planName})
                  </p>
                  <p>
                    Tenant <span className="font-mono">{trialResult.tenantId}</span> · Fin d’essai le{' '}
                    <span className="font-mono font-medium">
                      {formatDateShort(trialResult.expirationDate)}
                    </span>
                    .
                  </p>
                </div>

                {trialResult.activationUrl && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <span className="block text-slate-600 font-medium">
                      Lien d’activation envoyé à {trialTarget.email} :
                    </span>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 block truncate rounded bg-white border border-slate-200 px-2 py-1 text-[11px] font-mono">
                        {trialResult.activationUrl}
                      </code>
                      {onOpenActivationUrl && (
                        <button
                          type="button"
                          onClick={() => onOpenActivationUrl(trialResult.activationUrl!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#2563EB] rounded-lg cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Tester</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setTrialTarget(null)}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleApproveTrial} className="space-y-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">
                    Durée de l’essai gratuit
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {[7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setTrialDays(d)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                          trialDays === d
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {d} jours
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={trialDays}
                      onChange={(e) => setTrialDays(Math.max(1, Math.min(90, Number(e.target.value) || 14)))}
                      aria-label="Durée personnalisée en jours"
                      className="w-24 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-xs font-medium text-slate-700">Formule de test</span>
                    <select
                      value={trialPlanCode}
                      onChange={(e) => setTrialPlanCode(e.target.value as PlanCode)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    >
                      {activePlans.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">Début</span>
                    <input
                      type="date"
                      value={trialStartDate}
                      onChange={(e) => setTrialStartDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    Quota IA exceptionnel (optionnel)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={trialAiQuota}
                    onChange={(e) => setTrialAiQuota(e.target.value)}
                    placeholder="Laisser vide pour utiliser le quota du pack"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Notes internes</span>
                  <textarea
                    rows={2}
                    value={trialNotes}
                    onChange={(e) => setTrialNotes(e.target.value)}
                    placeholder="Objectifs validés pendant la démo..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>

                {trialError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {trialError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setTrialTarget(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={trialBusy}
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {trialBusy ? 'Ouverture...' : `Ouvrir l’essai (${trialDays} j)`}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {converting && (
        <ConvertToClientModal
          prefill={converting}
          catalogPlans={catalogPlans}
          institutionTypes={institutionTypes}
          organizationStructures={organizationStructures}
          onClose={() => setConverting(null)}
          onConverted={onReload}
          onOpenActivationUrl={onOpenActivationUrl}
        />
      )}
    </div>
  );
}

export function SubscriptionRequestsView({
  requests,
  catalogPlans,
  institutionTypes,
  organizationStructures,
  onReload,
  onOpenActivationUrl,
}: {
  requests: SubscriptionRequestRow[];
  catalogPlans?: PublicPlanCatalogItem[];
  institutionTypes?: InstitutionTypeCatalogItem[];
  organizationStructures?: OrganizationStructureItem[];
  onReload: () => Promise<void>;
  onOpenActivationUrl?: (url: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [converting, setConverting] = useState<ConversionPrefill | null>(null);
  const [inspecting, setInspecting] = useState<SubscriptionRequestRow | null>(null);
  const [inspectStatus, setInspectStatus] =
    useState<SubscriptionRequestStatus>('nouvelle_demande');
  const [inspectNotes, setInspectNotes] = useState('');

  const handleStatusChange = async (id: string, nextStatus: SubscriptionRequestStatus) => {
    setBusyId(id);
    try {
      await adminApi.updateSubscriptionRequestStatus(id, nextStatus);
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  const openInspectModal = (req: SubscriptionRequestRow) => {
    setInspecting(req);
    setInspectStatus(req.status);
    setInspectNotes(req.admin_notes || '');
  };

  const handleSaveInspect = async (e: FormEvent) => {
    e.preventDefault();
    if (!inspecting) return;
    setBusyId(inspecting.id);
    try {
      await adminApi.updateSubscriptionRequestStatus(inspecting.id, inspectStatus, inspectNotes);
      setInspecting(null);
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  if (requests.length === 0) {
    return (
      <EmptyStateBox
        title="Aucune demande d’abonnement"
        description="Lorsqu’un établissement sélectionne une formule sur la landing page ou depuis son espace Direction, sa demande apparaît ici pour vérification."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-4">Référence</th>
                <th className="py-2.5 px-4">Établissement & Profil</th>
                <th className="py-2.5 px-4">Formule & Cycle</th>
                <th className="py-2.5 px-4 text-right">Snapshot MAD HT</th>
                <th className="py-2.5 px-4">Statut du dossier</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {requests.map((req) => {
                const isConverted =
                  Boolean(req.converted_school_id) ||
                  req.status === 'confirmee' ||
                  req.status === 'actif';
                const statusProps = getSubRequestStatusProps(req.status);
                const planMeta = catalogPlans?.find((p) => p.code === req.plan_code);
                const unitMad =
                  req.quoted_unit_monthly_mad ?? req.estimated_monthly_total_eur ?? 0;
                const cycleMonths =
                  req.billing_cycle_months ??
                  (req.billing_cadence === 'annuel'
                    ? 12
                    : req.billing_cadence === 'trimestriel'
                    ? 3
                    : 1);
                const totalMad = req.quoted_total_mad ?? unitMad * cycleMonths;

                return (
                  <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      <div>{req.reference_code}</div>
                      {req.source_school_id && (
                        <span className="inline-block mt-0.5 text-[10px] font-sans font-medium text-[#2563EB]">
                          Évolution / Renouvellement
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{req.institution_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {getInstitutionLabel(req.institution_type, institutionTypes)} ·{' '}
                        {getStructureLabel(req.organization_structure)} · {req.estimated_students}{' '}
                        apprenants
                        {req.campus_count && req.campus_count > 1
                          ? ` · ${req.campus_count} campus`
                          : ''}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {req.full_name} · {req.email}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900">
                        {req.plan_name_snapshot || getPlanLabel(req.plan_code, catalogPlans)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {getBillingCadenceLabel(req.billing_cadence)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {planMeta?.isCustomQuote && totalMad === 0 ? (
                        'Sur devis'
                      ) : (
                        <>
                          <div className="font-semibold">{formatCurrencyMad(totalMad)}</div>
                          <div className="text-[10px] text-slate-500">
                            {formatCurrencyMad(unitMad)} / mois
                          </div>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <StatusIndicator variant={statusProps.variant} label={statusProps.label} />
                        {!isConverted && (
                          <select
                            aria-label="Changer le statut de la demande"
                            disabled={busyId === req.id}
                            value={req.status}
                            onChange={(e) =>
                              void handleStatusChange(
                                req.id,
                                e.target.value as SubscriptionRequestStatus
                              )
                            }
                            className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md text-slate-700"
                          >
                            {SUB_REQ_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {SUBSCRIPTION_REQUEST_STATUS_LABELS[s]}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => openInspectModal(req)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                      >
                        Détail & Notes
                      </button>
                      {isConverted ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Compte activé</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setConverting({
                              subscriptionRequestId: req.id,
                              prospectId: req.prospect_id || undefined,
                              upgradeSchoolId: req.source_school_id || undefined,
                              institutionName: req.institution_name,
                              contactName: req.full_name,
                              email: req.email,
                              phone: req.phone,
                              city: req.city || '',
                              institutionType: req.institution_type,
                              organizationStructure: req.organization_structure,
                              planCode: req.plan_code,
                              billingCadence: req.billing_cadence,
                              estimatedStudents: req.estimated_students,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {req.source_school_id ? 'Valider l’évolution' : 'Convertir en client'}
                          </span>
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

      {/* Modal Détail, Notes & Historique */}
      {inspecting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <form
            onSubmit={handleSaveInspect}
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-mono text-slate-500">{inspecting.reference_code}</p>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Dossier · {inspecting.institution_name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inspecting.comments && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                <span className="font-semibold text-slate-900 block mb-1">Message client :</span>
                {inspecting.comments}
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Statut de traitement</span>
              <select
                value={inspectStatus}
                onChange={(e) => setInspectStatus(e.target.value as SubscriptionRequestStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {SUB_REQ_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {SUBSCRIPTION_REQUEST_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Notes internes Super Admin</span>
              <textarea
                rows={3}
                value={inspectNotes}
                onChange={(e) => setInspectNotes(e.target.value)}
                placeholder="Suivi paiement, coordonnées vérifiées, remarques..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            {inspecting.history_json && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-700 block">
                  Historique du dossier
                </span>
                <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1.5 text-[11px]">
                  {(
                    JSON.parse(inspecting.history_json || '[]') as Array<{
                      at: string;
                      actor?: string;
                      status: string;
                      note?: string;
                    }>
                  ).map((h, i) => (
                    <div key={`${h.at}-${i}`} className="flex items-start justify-between gap-2">
                      <span className="text-slate-700">
                        <strong>
                          {SUBSCRIPTION_REQUEST_STATUS_LABELS[h.status as SubscriptionRequestStatus] ||
                            h.status}
                        </strong>
                        {h.note ? ` — ${h.note}` : ''}
                      </span>
                      <span className="font-mono text-slate-400 shrink-0">
                        {formatDateShort(h.at)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Fermer
              </button>
              <button
                type="submit"
                disabled={busyId === inspecting.id}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {converting && (
        <ConvertToClientModal
          prefill={converting}
          catalogPlans={catalogPlans}
          institutionTypes={institutionTypes}
          organizationStructures={organizationStructures}
          onClose={() => setConverting(null)}
          onConverted={onReload}
          onOpenActivationUrl={onOpenActivationUrl}
        />
      )}
    </div>
  );
}
