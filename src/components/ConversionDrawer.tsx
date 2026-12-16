import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Info, X } from 'lucide-react';
import {
  INSTITUTION_OPTIONS,
  ORGANIZATION_STRUCTURE_OPTIONS,
  formatMadAmount,
  formatTierPrice,
  saveLandingDraft,
} from '../config/landingContent';
import {
  backofficeGateway,
  computeCyclePricingClient,
} from '../services/backofficeGateway';
import type {
  BillingCadence,
  InstitutionCategory,
  InstitutionTypeCatalogItem,
  OrganizationStructure,
  OrganizationStructureItem,
  PublicPlanCatalogItem,
  PublicSubmissionReceipt,
  SubscriptionPlanId,
} from '../types/saas';

export type ConversionMode = 'demo' | 'subscription';

interface ConversionDrawerProps {
  open: boolean;
  mode: ConversionMode;
  plans: PublicPlanCatalogItem[];
  institutionTypes: InstitutionTypeCatalogItem[];
  organizationStructures: OrganizationStructureItem[];
  initialPlanId: SubscriptionPlanId;
  initialCadence: BillingCadence;
  initialInstitutionType: InstitutionCategory;
  initialOrganizationStructure: OrganizationStructure;
  initialEstimatedStudents: number;
  initialCampusCount: number;
  onClose: () => void;
  onSubmitted: () => void;
}

const MODULE_CHOICES = [
  'Scolarité, inscriptions & absences',
  'Gestion pédagogique & bulletins PDF',
  'Gestion financière MAD & reçus',
  'Portails Parents & Enseignants',
  'Documents administratifs & automatisations',
  'Assistant IA Direction',
];

const SLOT_CHOICES = [
  'Matinée (09:00 – 12:00)',
  'Après-midi (14:00 – 17:30)',
  'Fin de journée (17:30 – 19:00)',
];

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function ConversionDrawer({
  open,
  mode,
  plans,
  institutionTypes,
  organizationStructures,
  initialPlanId,
  initialCadence,
  initialInstitutionType,
  initialOrganizationStructure,
  initialEstimatedStudents,
  initialCampusCount,
  onClose,
  onSubmitted,
}: ConversionDrawerProps) {
  const [activeMode, setActiveMode] = useState<ConversionMode>(mode);
  const [subStep, setSubStep] = useState<1 | 2>(1);
  const [planId, setPlanId] = useState<SubscriptionPlanId>(initialPlanId);
  const [cadence, setCadence] = useState<BillingCadence>(initialCadence);

  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [institutionType, setInstitutionType] =
    useState<InstitutionCategory>(initialInstitutionType);
  const [organizationStructure, setOrganizationStructure] = useState<OrganizationStructure>(
    initialOrganizationStructure
  );
  const [studentRange, setStudentRange] = useState('450 – 1 200 apprenants');
  const [estimatedStudents, setEstimatedStudents] = useState(
    String(initialEstimatedStudents || 650)
  );
  const [campusCount, setCampusCount] = useState(String(initialCampusCount || 1));
  const [priorityModules, setPriorityModules] = useState<string[]>([
    'Scolarité, inscriptions & absences',
    'Gestion financière MAD & reçus',
  ]);
  const [preferredSlot, setPreferredSlot] = useState(SLOT_CHOICES[0]);
  const [preferredDate, setPreferredDate] = useState('');
  const [billingCountry, setBillingCountry] = useState('Maroc');
  const [message, setMessage] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [websiteHp, setWebsiteHp] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicSubmissionReceipt | null>(null);

  const effectiveInstitutionTypes = useMemo(
    () =>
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
          })),
    [institutionTypes]
  );

  const effectiveStructures = useMemo(
    () =>
      organizationStructures.length > 0
        ? organizationStructures
        : ORGANIZATION_STRUCTURE_OPTIONS.map((s) => ({
            code: s.value,
            label: s.label,
            shortLabel: s.label,
            description: s.description,
          })),
    [organizationStructures]
  );

  useEffect(() => {
    if (!open) return;
    setActiveMode(mode);
    setSubStep(1);
    setPlanId(initialPlanId);
    setCadence(initialCadence);
    setInstitutionType(
      initialInstitutionType === 'reseau_multi_campus'
        ? 'primaire_college_lycee'
        : initialInstitutionType
    );
    setOrganizationStructure(initialOrganizationStructure);
    setEstimatedStudents(String(initialEstimatedStudents || 650));
    setCampusCount(String(initialCampusCount || 1));
    setErrorMessage(null);
    setReceipt(null);
  }, [
    open,
    mode,
    initialPlanId,
    initialCadence,
    initialInstitutionType,
    initialOrganizationStructure,
    initialEstimatedStudents,
    initialCampusCount,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const availablePlansForType = useMemo(() => {
    const filtered = plans.filter(
      (p) => p.institutionType === institutionType || p.institutionType === 'all'
    );
    return filtered.length > 0 ? filtered : plans;
  }, [plans, institutionType]);

  const selectedTier = useMemo(
    () =>
      availablePlansForType.find((t) => t.code === planId) ??
      plans.find((t) => t.code === planId) ??
      availablePlansForType[0] ??
      plans[0],
    [availablePlansForType, plans, planId]
  );

  const livePricing = useMemo(
    () => computeCyclePricingClient(selectedTier?.code || planId, cadence, plans),
    [selectedTier?.code, planId, cadence, plans]
  );

  if (!open) return null;

  const handleChangeInstitutionType = (nextType: InstitutionCategory) => {
    setInstitutionType(nextType);
    const matching = plans.filter(
      (p) => p.institutionType === nextType || p.institutionType === 'all'
    );
    if (matching.length > 0 && !matching.some((p) => p.code === planId)) {
      const preferred = matching.find((p) => p.tierFamily === 'business') || matching[0];
      setPlanId(preferred.code);
    }
  };

  const toggleModule = (mod: string) => {
    setPriorityModules((prev) =>
      prev.includes(mod) ? prev.filter((item) => item !== mod) : [...prev, mod]
    );
  };

  const handleNextSubscriptionStep = () => {
    setErrorMessage(null);
    const parsedCampus = Math.max(1, parseInt(campusCount, 10) || 1);
    const parsedStudents = Math.max(20, parseInt(estimatedStudents, 10) || 450);
    saveLandingDraft({
      planCode: selectedTier?.code || planId,
      cadence,
      institutionType,
      organizationStructure,
      estimatedStudents: parsedStudents,
      campusCount: parsedCampus,
    });
    setSubStep(2);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!fullName.trim() || !institutionName.trim() || !phone.trim()) {
      setErrorMessage('Veuillez renseigner votre nom, votre établissement et votre téléphone.');
      return;
    }

    if (!isValidEmail(email)) {
      setErrorMessage('Veuillez saisir une adresse email professionnelle valide.');
      return;
    }

    if (!privacyAccepted) {
      setErrorMessage(
        'Veuillez accepter la politique de confidentialité pour transmettre votre demande.'
      );
      return;
    }

    const parsedCampus = Math.max(1, parseInt(campusCount, 10) || 1);
    const parsedCount = Math.max(20, parseInt(estimatedStudents, 10) || 450);

    setSubmitting(true);
    try {
      if (activeMode === 'demo') {
        const saved = await backofficeGateway.submitDemoRequest({
          fullName: fullName.trim(),
          roleTitle: roleTitle.trim() || 'Direction',
          email: email.trim(),
          phone: phone.trim(),
          city: city.trim() || undefined,
          institutionName: institutionName.trim(),
          institutionType,
          organizationStructure,
          studentRange,
          campusCount: parsedCampus,
          desiredPlan: selectedTier?.code || planId,
          priorityModules:
            priorityModules.length > 0 ? priorityModules : ['Scolarité, inscriptions & absences'],
          preferredSlot,
          preferredDate: preferredDate || undefined,
          message: message.trim() || undefined,
          privacyAccepted: true,
          websiteHp,
        });
        setReceipt(saved);
      } else {
        const saved = await backofficeGateway.submitSubscriptionRequest({
          planId: selectedTier?.code || planId,
          billingCadence: cadence,
          fullName: fullName.trim(),
          roleTitle: roleTitle.trim() || 'Direction',
          email: email.trim(),
          phone: phone.trim(),
          city: city.trim() || undefined,
          institutionName: institutionName.trim(),
          institutionType,
          organizationStructure,
          estimatedStudents: parsedCount,
          campusCount: parsedCampus,
          billingCountry: billingCountry.trim() || 'Maroc',
          comments: message.trim() || undefined,
          privacyAccepted: true,
          websiteHp,
        });
        setReceipt(saved);
      }
      saveLandingDraft({
        planCode: selectedTier?.code || planId,
        cadence,
        institutionType,
        organizationStructure,
        estimatedStudents: parsedCount,
        campusCount: parsedCampus,
      });
      onSubmitted();
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Une erreur est survenue lors de l’enregistrement de votre demande. Veuillez réessayer.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conversion-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-xl bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col">
        {/* En-tête tiroir */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <h2
              id="conversion-drawer-title"
              className="text-lg font-display font-bold text-slate-900"
            >
              {activeMode === 'demo'
                ? 'Demander une démonstration'
                : `Demande d’abonnement · ${selectedTier?.name || planId}`}
            </h2>
            <p className="text-xs text-slate-500">
              {activeMode === 'demo'
                ? 'Présentation ciblée et qualification pour votre établissement'
                : 'Votre demande d’abonnement sera examinée par notre équipe.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le formulaire"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sélecteur Démo vs Abonnement */}
        {!receipt && (
          <div className="px-6 pt-5 space-y-3">
            <div className="inline-flex w-full p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setActiveMode('demo');
                  setErrorMessage(null);
                }}
                className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  activeMode === 'demo'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Demander une démo
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveMode('subscription');
                  setErrorMessage(null);
                }}
                className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  activeMode === 'subscription'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Demander un abonnement
              </button>
            </div>

            {activeMode === 'subscription' && (
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                <span className={subStep === 1 ? 'text-[#2563EB] font-semibold' : ''}>
                  1. Formule & cycle MAD
                </span>
                <span>→</span>
                <span className={subStep === 2 ? 'text-[#2563EB] font-semibold' : ''}>
                  2. Coordonnées & confirmation
                </span>
              </div>
            )}
          </div>
        )}

        {/* Contenu principal */}
        <div className="p-6 flex-1">
          {receipt ? (
            <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6 sm:p-8 space-y-5">
              <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-display font-bold text-slate-900">
                  {activeMode === 'demo'
                    ? 'Demande de démonstration enregistrée'
                    : 'Demande d’abonnement transmise'}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Votre dossier pour <strong className="text-slate-900">{institutionName}</strong>{' '}
                  a bien été enregistré.{' '}
                  {activeMode === 'subscription'
                    ? 'Votre demande d’abonnement sera examinée par notre équipe avant activation de votre espace.'
                    : 'Un conseiller EduSmart AI vous recontactera pour confirmer le créneau et préparer la démonstration.'}
                </p>
              </div>

              <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Référence dossier</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {receipt.referenceCode}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Statut initial</span>
                  <span className="text-slate-900 font-medium">
                    {activeMode === 'demo' ? 'Nouveau' : 'Nouvelle demande'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Contact principal</span>
                  <span className="text-slate-900 font-medium">{email}</span>
                </div>
                {activeMode === 'subscription' && selectedTier && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Formule & cycle</span>
                      <span className="text-slate-900 font-medium font-mono tabular-nums">
                        {receipt.planName || selectedTier.name} ·{' '}
                        {receipt.billingCycleMonths || livePricing.cycleMonths} mois ({cadence})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Montant estimé du cycle</span>
                      <span className="text-slate-900 font-semibold font-mono tabular-nums">
                        {selectedTier.isCustomQuote
                          ? 'Sur devis MAD'
                          : `${formatMadAmount(
                              receipt.quotedTotalMad ?? livePricing.totalCycleMad
                            )} HT`}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                >
                  Revenir à la page
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReceipt(null);
                    setSubStep(1);
                    setMessage('');
                  }}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  Nouvelle demande
                </button>
              </div>
            </div>
          ) : activeMode === 'subscription' && subStep === 1 ? (
            <div className="space-y-5">
              {/* Carte récapitulative dynamique MAD */}
              <div className="rounded-2xl border border-slate-200 bg-[#0B1120] text-slate-100 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#60A5FA] font-semibold">
                      Récapitulatif tarifaire
                    </p>
                    <h3 className="text-lg font-display font-bold text-white">
                      {selectedTier?.name || planId}
                    </h3>
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-display font-bold font-mono tabular-nums text-white">
                      {selectedTier?.isCustomQuote
                        ? 'Sur devis'
                        : formatMadAmount(livePricing.unitMonthlyMad)}
                    </span>
                    {!selectedTier?.isCustomQuote && (
                      <span className="block text-[11px] text-slate-400">HT / mois</span>
                    )}
                  </div>
                </div>

                {!selectedTier?.isCustomQuote && (
                  <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-300">
                      Total pour {livePricing.cycleMonths} mois ({cadence})
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-white">
                      {formatMadAmount(livePricing.totalCycleMad)} HT
                    </span>
                  </div>
                )}

                <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-slate-300">
                  <Info className="w-3.5 h-3.5 text-[#60A5FA] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Votre demande d’abonnement sera examinée par notre équipe.</span>
                </div>
              </div>

              {/* Cycle de facturation (Mensuel / Trimestriel / Annuel) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700">
                  Cycle de facturation
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['mensuel', 'trimestriel', 'annuel'] as BillingCadence[]).map((c) => {
                    const active = cadence === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCadence(c)}
                        className={`py-2 px-3 text-xs font-medium rounded-xl border capitalize cursor-pointer transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Type d’établissement" required>
                  <select
                    value={institutionType}
                    onChange={(e) =>
                      handleChangeInstitutionType(e.target.value as InstitutionCategory)
                    }
                    className={INPUT_CLASS}
                  >
                    {effectiveInstitutionTypes.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Structure organisationnelle" required>
                  <select
                    value={organizationStructure}
                    onChange={(e) =>
                      setOrganizationStructure(e.target.value as OrganizationStructure)
                    }
                    className={INPUT_CLASS}
                  >
                    {effectiveStructures.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <Field label="Pack sélectionné" required>
                <select
                  value={selectedTier?.code || planId}
                  onChange={(e) => setPlanId(e.target.value as SubscriptionPlanId)}
                  className={INPUT_CLASS}
                >
                  {availablePlansForType.map((tier) => (
                    <option key={tier.code} value={tier.code}>
                      {tier.name} —{' '}
                      {tier.isCustomQuote
                        ? 'Sur devis'
                        : `${formatTierPrice(tier, cadence)} HT/mois · max ${tier.maxStudents} apprenants`}
                    </option>
                  ))}
                </select>
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Nombre estimé d’apprenants">
                  <input
                    type="number"
                    min={20}
                    max={100000}
                    value={estimatedStudents}
                    onChange={(e) => setEstimatedStudents(e.target.value)}
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Nombre de campus / sites">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={campusCount}
                    onChange={(e) => setCampusCount(e.target.value)}
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                </Field>
              </div>

              <button
                type="button"
                onClick={handleNextSubscriptionStep}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl transition-colors cursor-pointer"
              >
                <span>Continuer vers vos coordonnées</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Honeypot anti-spam caché */}
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={websiteHp}
                onChange={(e) => setWebsiteHp(e.target.value)}
                className="hidden"
              />

              {activeMode === 'subscription' && (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {selectedTier?.name} · {cadence} ({livePricing.cycleMonths} mois)
                    </p>
                    <p className="text-slate-600 font-mono tabular-nums mt-0.5">
                      {selectedTier?.isCustomQuote
                        ? 'Devis multi-campus personnalisé'
                        : `${formatMadAmount(livePricing.totalCycleMad)} HT / cycle (${campusCount} site${Number(campusCount) > 1 ? 's' : ''})`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubStep(1)}
                    className="inline-flex items-center gap-1 text-[#2563EB] hover:text-[#1D4ED8] font-medium cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Modifier</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Nom du responsable" required>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Karim Benjelloun"
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="Fonction">
                  <input
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="Directeur / Fondateur"
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Email professionnel" required>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="direction@etablissement.ma"
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="Téléphone" required>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+212 6 00 00 00 00"
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Nom de l’établissement" required>
                  <input
                    type="text"
                    required
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    placeholder="Groupe Scolaire / Institut..."
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="Ville">
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Casablanca, Rabat, Tanger..."
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>

              {activeMode === 'demo' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Type d’établissement" required>
                      <select
                        value={institutionType}
                        onChange={(e) =>
                          handleChangeInstitutionType(e.target.value as InstitutionCategory)
                        }
                        className={INPUT_CLASS}
                      >
                        {effectiveInstitutionTypes.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Structure organisationnelle" required>
                      <select
                        value={organizationStructure}
                        onChange={(e) =>
                          setOrganizationStructure(e.target.value as OrganizationStructure)
                        }
                        className={INPUT_CLASS}
                      >
                        {effectiveStructures.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Field label="Formule souhaitée">
                      <select
                        value={selectedTier?.code || planId}
                        onChange={(e) => setPlanId(e.target.value as SubscriptionPlanId)}
                        className={INPUT_CLASS}
                      >
                        {availablePlansForType.map((tier) => (
                          <option key={tier.code} value={tier.code}>
                            {tier.name} (
                            {tier.isCustomQuote ? 'Sur devis' : formatTierPrice(tier, cadence)})
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Effectif estimé">
                      <select
                        value={studentRange}
                        onChange={(e) => setStudentRange(e.target.value)}
                        className={INPUT_CLASS}
                      >
                        <option value="Moins de 350 apprenants">Moins de 350</option>
                        <option value="350 – 1 200 apprenants">350 – 1 200</option>
                        <option value="1 200 – 3 500 apprenants">1 200 – 3 500</option>
                        <option value="Plus de 3 500 / Multi-campus">+ 3 500 / Multi-sites</option>
                      </select>
                    </Field>

                    <Field label="Campus / Sites">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={campusCount}
                        onChange={(e) => setCampusCount(e.target.value)}
                        className={`${INPUT_CLASS} font-mono tabular-nums`}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Date souhaitée (optionnel)">
                      <input
                        type="date"
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </Field>

                    <Field label="Créneau préféré">
                      <select
                        value={preferredSlot}
                        onChange={(e) => setPreferredSlot(e.target.value)}
                        className={INPUT_CLASS}
                      >
                        {SLOT_CHOICES.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-slate-700">
                      Modules prioritaires à présenter
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {MODULE_CHOICES.map((mod) => {
                        const checked = priorityModules.includes(mod);
                        return (
                          <button
                            key={mod}
                            type="button"
                            onClick={() => toggleModule(mod)}
                            className={`text-left px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer ${
                              checked
                                ? 'bg-[#2563EB]/5 border-[#2563EB] text-[#1D4ED8] font-medium'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            {mod}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {activeMode === 'subscription' && (
                <Field label="Pays de facturation">
                  <input
                    type="text"
                    value={billingCountry}
                    onChange={(e) => setBillingCountry(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Field>
              )}

              <Field label="Précisions complémentaires (optionnel)">
                <textarea
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Calendrier de rentrée, reprise de données Excel, besoins spécifiques..."
                  className={INPUT_CLASS}
                />
              </Field>

              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={privacyAccepted}
                  onChange={(e) => setPrivacyAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                />
                <span>
                  J’accepte que mes coordonnées soient traitées par EduSmart AI conformément à la{' '}
                  <strong className="font-medium text-slate-800">
                    politique de confidentialité
                  </strong>{' '}
                  pour le suivi de ma demande. *
                </span>
              </label>

              {activeMode === 'subscription' && (
                <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  Votre demande d’abonnement sera examinée par notre équipe. Aucun débit ni
                  activation automatique n’est effectué sans validation.
                </p>
              )}

              {errorMessage && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
                >
                  {errorMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] px-5 py-3 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Enregistrement en cours...'
                  : activeMode === 'demo'
                  ? 'Confirmer la demande de démonstration'
                  : 'Confirmer ma demande'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

const INPUT_CLASS =
  'w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB] transition-colors';

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-[#2563EB] ml-0.5">*</span>}
      </span>
      {children}
    </label>
  );
}
