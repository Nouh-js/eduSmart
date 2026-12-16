export type InstitutionCategory =
  | 'primaire_college_lycee'
  | 'universite_superieur'
  | 'formation_professionnelle'
  | 'reseau_multi_campus'
  | (string & {});

export type OrganizationStructure =
  | 'etablissement_unique'
  | 'groupe_scolaire'
  | 'reseau_multi_campus';

export type TierFamily = 'essentiel' | 'business' | 'premium' | 'enterprise';

export type SupportTier = 'standard' | 'prioritaire' | 'dedie';

export type PlanCode =
  | 'starter'
  | 'business'
  | 'premium_ai'
  | 'campus_essentiel'
  | 'campus_business'
  | 'campus_premium'
  | 'formation_essentiel'
  | 'formation_business'
  | 'formation_premium'
  | 'enterprise_devis'
  | (string & {});

export type SubscriptionPlanId = PlanCode;

export type BillingCadence = 'mensuel' | 'trimestriel' | 'annuel';

export type ModuleImplementationStatus = 'disponible' | 'non_disponible';

export type ModuleCategory =
  | 'pilotage'
  | 'scolarite'
  | 'pedagogie'
  | 'finances'
  | 'portails'
  | 'communication'
  | 'ia_automatisation'
  | 'administration'
  | 'specifique_metier';

export type CommercialFollowUpStage =
  | 'nouveau'
  | 'nouveau_lead'
  | 'qualification'
  | 'demo_planifiee'
  | 'essai_gratuit'
  | 'offre_envoyee'
  | 'active'
  | 'archive';

export type SubscriptionRequestStatus =
  | 'nouvelle_demande'
  | 'contacte'
  | 'en_cours_de_traitement'
  | 'en_attente_de_paiement'
  | 'paiement_confirme'
  | 'en_cours_d_activation'
  | 'confirmee'
  | 'actif'
  | 'refuse'
  | 'refusee';

export type SubscriptionStatus =
  | 'en_attente'
  | 'essai_gratuit'
  | 'actif'
  | 'expire'
  | 'suspendu'
  | 'annule';

export type PaymentStatus = 'en_attente' | 'confirme' | 'paye' | 'en_retard' | 'annule';

export type SchoolAccountStatus = 'en_attente' | 'actif' | 'suspendu' | 'expire';

export interface InstitutionTypeCatalogItem {
  id?: string;
  code: InstitutionCategory;
  label: string;
  shortLabel: string;
  audienceLabel: string;
  defaultLevels: string[];
  description: string;
  isSystem: boolean;
  isActive: boolean;
}

export interface OrganizationStructureItem {
  code: OrganizationStructure;
  label: string;
  shortLabel: string;
  description: string;
}

export interface SaasModuleDefinition {
  key: string;
  label: string;
  category: ModuleCategory;
  minPlan: PlanCode;
  minTierFamily: TierFamily;
  implementationStatus: ModuleImplementationStatus;
  applicableInstitutionTypes: string[];
  applicableStructures?: OrganizationStructure[];
  description: string;
  unavailableReason?: string;
}

export interface PublicPlanCatalogItem {
  id: string;
  code: PlanCode;
  name: string;
  institutionType: InstitutionCategory | 'all';
  tierFamily: TierFamily;
  monthlyPriceMad: number;
  quarterlyMonthlyPriceMad: number;
  annualMonthlyPriceMad: number;
  monthlyPriceEur?: number;
  quarterlyMonthlyPriceEur?: number;
  annualMonthlyPriceEur?: number;
  maxStudents: number;
  aiMonthlyQuota: number;
  supportTier: SupportTier;
  isCustomQuote: boolean;
  isActive: boolean;
  displayOrder: number;
  description: string;
  features: string[];
  plannedFeatures: string[];
  currency: 'MAD';
}

export interface PublicPlansCatalogResponse {
  currency: 'MAD';
  plans: PublicPlanCatalogItem[];
  institutionTypes: InstitutionTypeCatalogItem[];
  organizationStructures: OrganizationStructureItem[];
  moduleCatalog: SaasModuleDefinition[];
  featureCatalog: FeatureCatalogItem[];
}

export type CustomFeaturesOverride = { add?: string[]; remove?: string[] } | string[] | null;

export interface SchoolEntitlements {
  institutionType: InstitutionCategory;
  institutionTypeLabel: string;
  organizationStructure: OrganizationStructure;
  organizationStructureLabel: string;
  planCode: PlanCode;
  planName: string;
  tierFamily: TierFamily;
  isCustomQuote: boolean;
  billingCadence: BillingCadence;
  currency: 'MAD';
  monthlyPriceMad: number;
  supportTier: SupportTier;
  maxStudents: number;
  aiMonthlyQuota: number;
  aiUsedThisMonth: number;
  aiRemainingThisMonth: number;
  subscriptionStatus: SubscriptionStatus;
  accessAllowed: boolean;
  inGracePeriod: boolean;
  schoolRole: SchoolRole;
  activeModules: string[];
  planModules: string[];
  lockedByPlanModules: string[];
  unavailableModules: string[];
  customFeaturesOverride: CustomFeaturesOverride;
}

export interface ProspectInput {
  fullName: string;
  email: string;
  phone?: string;
  city?: string;
  institutionName: string;
  institutionType: InstitutionCategory;
  organizationStructure?: OrganizationStructure;
  studentRange: string;
  desiredPlan?: SubscriptionPlanId;
  sourceSection: string;
  notes?: string;
  privacyAccepted?: boolean;
  websiteHp?: string;
}

export interface DemoRequestInput {
  fullName: string;
  roleTitle: string;
  email: string;
  phone: string;
  city?: string;
  institutionName: string;
  institutionType: InstitutionCategory;
  organizationStructure?: OrganizationStructure;
  studentRange: string;
  campusCount?: number;
  desiredPlan?: SubscriptionPlanId;
  priorityModules: string[];
  preferredSlot: string;
  preferredDate?: string;
  message?: string;
  privacyAccepted?: boolean;
  websiteHp?: string;
}

export interface SubscriptionRequestInput {
  planId: SubscriptionPlanId;
  billingCadence: BillingCadence;
  fullName: string;
  roleTitle: string;
  email: string;
  phone: string;
  city?: string;
  institutionName: string;
  institutionType: InstitutionCategory;
  organizationStructure?: OrganizationStructure;
  estimatedStudents: number;
  campusCount?: number;
  billingCountry: string;
  comments?: string;
  privacyAccepted?: boolean;
  websiteHp?: string;
}

export interface PublicSubmissionReceipt {
  id: string;
  referenceCode: string;
  status?: string;
  followUpStage?: string;
  planCode?: PlanCode;
  planName?: string;
  billingCadence?: BillingCadence;
  billingCycleMonths?: number;
  quotedUnitMonthlyMad?: number;
  quotedTotalMad?: number;
  estimatedMonthlyTotalMad?: number;
  estimatedMonthlyTotalEur?: number;
}

export interface FeatureCatalogItem {
  key: string;
  label: string;
  minPlan: PlanCode;
  description: string;
}

export interface PlanRow {
  id: string;
  code: PlanCode;
  name: string;
  institution_type?: string;
  tier_family?: TierFamily;
  monthly_price_eur: number;
  quarterly_monthly_price_eur?: number;
  annual_monthly_price_eur: number;
  max_students: number;
  ai_monthly_quota?: number;
  support_tier?: SupportTier;
  is_custom_quote?: number;
  is_active?: number;
  display_order?: number;
  description?: string;
  features_json: string;
  planned_features_json?: string;
  currency?: string;
  updated_at: string;
}

export interface ProspectRow {
  id: string;
  reference_code: string;
  full_name: string;
  email: string;
  phone: string | null;
  city: string | null;
  institution_name: string;
  institution_type: InstitutionCategory;
  organization_structure?: OrganizationStructure;
  student_range: string;
  desired_plan: PlanCode | null;
  source_section: string;
  follow_up_stage: string;
  assigned_owner: string | null;
  notes: string | null;
  converted_school_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DemoRequestRow {
  id: string;
  reference_code: string;
  prospect_id: string | null;
  full_name: string;
  role_title: string;
  email: string;
  phone: string;
  city: string | null;
  institution_name: string;
  institution_type: InstitutionCategory;
  organization_structure?: OrganizationStructure;
  student_range: string;
  campus_count?: number;
  desired_plan: PlanCode | null;
  priority_modules_json: string;
  preferred_slot: string;
  preferred_date?: string | null;
  scheduled_date: string | null;
  meeting_notes: string | null;
  message: string | null;
  privacy_accepted?: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionRequestRow {
  id: string;
  reference_code: string;
  prospect_id: string | null;
  plan_code: PlanCode;
  plan_name_snapshot?: string | null;
  billing_cadence: BillingCadence;
  billing_cycle_months?: number;
  full_name: string;
  role_title: string;
  email: string;
  phone: string;
  city: string | null;
  institution_name: string;
  institution_type: InstitutionCategory;
  organization_structure?: OrganizationStructure;
  estimated_students: number;
  campus_count?: number;
  billing_country: string;
  estimated_monthly_total_eur: number;
  quoted_unit_monthly_mad?: number;
  quoted_total_mad?: number;
  privacy_accepted?: number;
  source_school_id?: string | null;
  admin_notes?: string | null;
  history_json?: string | null;
  status: SubscriptionRequestStatus;
  comments: string | null;
  converted_school_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface SchoolRow {
  id: string;
  tenant_id: string;
  name: string;
  slug: string;
  city: string | null;
  institution_type: InstitutionCategory;
  organization_structure?: OrganizationStructure;
  admin_email: string;
  contact_name: string;
  phone: string | null;
  plan_code: PlanCode;
  status: SchoolAccountStatus;
  activated_at: string | null;
  expires_at: string | null;
  settings_json: string;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionRow {
  id: string;
  school_id: string;
  tenant_id: string;
  plan_code: PlanCode;
  price_eur: number;
  billing_cadence: BillingCadence;
  status: SubscriptionStatus;
  start_date: string;
  renewal_date: string;
  expiration_date: string;
  grace_period_days: number;
  trial_days?: number | null;
  trial_approved_at?: string | null;
  activated_at?: string | null;
  custom_features_json?: string | null;
  ai_quota_override?: number | null;
  school_name: string;
  admin_email: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentRow {
  id: string;
  invoice_number: string;
  subscription_id: string;
  school_id: string;
  tenant_id: string;
  plan_code: PlanCode;
  cadence: BillingCadence;
  amount_excl_tax_eur: number;
  tax_rate_percent: number;
  amount_incl_tax_eur: number;
  status: PaymentStatus;
  due_date: string;
  paid_at: string | null;
  school_name: string;
  created_at: string;
  updated_at: string;
}

export interface InvitationRow {
  id: string;
  user_id: string;
  school_id: string | null;
  tenant_id: string | null;
  email: string;
  purpose: 'account_activation' | 'password_reset';
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  type: string;
  reference_code: string;
  message: string;
  institution_name: string;
  target_link: string;
  priority: 'normale' | 'haute';
  read: number;
  created_at: string;
}

export interface EmailLogRow {
  id: string;
  idempotency_key: string;
  event_type: string;
  recipient_email: string;
  subject: string;
  body_preview: string;
  action_url: string | null;
  status: 'queued' | 'sent_dry_run' | 'sent' | 'failed';
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityLogRow {
  id: string;
  actor_email: string | null;
  actor_role: string | null;
  tenant_id: string | null;
  entity_type: string;
  entity_id: string;
  institution_name: string;
  action: string;
  summary: string;
  created_at: string;
}

export interface SuperAdminWorkspaceData {
  prospects: ProspectRow[];
  demoRequests: DemoRequestRow[];
  subscriptionRequests: SubscriptionRequestRow[];
  schools: SchoolRow[];
  subscriptions: SubscriptionRow[];
  payments: PaymentRow[];
  invitations: InvitationRow[];
  notifications: NotificationRow[];
  emailLogs: EmailLogRow[];
  activityLogs: ActivityLogRow[];
  plans: PlanRow[];
  catalogPlans: PublicPlanCatalogItem[];
  institutionTypes: InstitutionTypeCatalogItem[];
  organizationStructures: OrganizationStructureItem[];
  moduleCatalog: SaasModuleDefinition[];
  currency: 'MAD';
  featureCatalog: FeatureCatalogItem[];
  gracePeriodDays: number;
}

export interface ConvertClientPayload {
  prospectId?: string;
  subscriptionRequestId?: string;
  demoRequestId?: string;
  institutionName: string;
  contactName: string;
  email: string;
  phone: string;
  city?: string;
  institutionType?: InstitutionCategory;
  organizationStructure?: OrganizationStructure;
  planCode: PlanCode;
  billingCadence: BillingCadence;
  startDate: string;
  renewalDate: string;
  paymentStatus: 'en_attente' | 'confirme' | 'paye';
  estimatedStudents?: number;
  customPriceMad?: number;
  upgradeSchoolId?: string;
}

export interface ConvertClientResponse {
  schoolId: string;
  tenantId: string;
  slug: string;
  subscriptionId: string;
  invoiceNumber: string;
  userId: string;
  invitationId: string;
  activationUrl: string;
}

export interface ApproveDemoTrialPayload {
  planCode?: PlanCode;
  trialDays?: number;
  startDate?: string;
  customFeaturesOverride?: CustomFeaturesOverride;
  aiQuotaOverride?: number | null;
  meetingNotes?: string;
}

export interface ApproveDemoTrialResponse {
  schoolId: string;
  tenantId: string;
  slug: string;
  subscriptionId: string;
  userId: string | null;
  activationUrl: string | null;
  trialDays: number;
  startDate: string;
  expirationDate: string;
  planCode: PlanCode;
  planName: string;
}

export interface SchoolClassRow {
  id: string;
  tenant_id: string;
  name: string;
  level: string;
  students_count: number;
  teacher_name: string;
  created_at: string;
}

export interface SchoolStudentRow {
  id: string;
  tenant_id: string;
  full_name: string;
  class_name: string;
  attendance_rate: number;
  tuition_status: string;
  created_at: string;
}

export type SchoolRole = 'direction' | 'administration' | 'enseignant' | 'parent' | 'eleve';

export interface SchoolContextResponse {
  user: {
    id: string;
    email: string;
    fullName: string;
    roleCode: 'school_admin' | 'school_staff';
    schoolRole?: SchoolRole;
    teacherId?: string | null;
    tenantId: string;
  };
  school: {
    id: string;
    tenantId: string;
    name: string;
    slug: string;
    city: string | null;
    institutionType: InstitutionCategory;
    institutionTypeLabel: string;
    organizationStructure: OrganizationStructure;
    organizationStructureLabel: string;
    status: SchoolAccountStatus;
    settings: {
      estimatedStudents?: number;
      illustrativeDomain?: string;
      language?: string;
      currency?: string;
    };
  };
  subscription: {
    id: string;
    planCode: PlanCode;
    planName: string;
    tierFamily: TierFamily;
    isCustomQuote: boolean;
    priceEur: number;
    monthlyPriceMad: number;
    currency: 'MAD';
    billingCadence: BillingCadence;
    status: SubscriptionStatus;
    startDate: string;
    renewalDate: string;
    expirationDate: string;
    gracePeriodDays: number;
    trialDaysTotal?: number | null;
    trialDaysRemaining?: number | null;
    trialApprovedAt?: string | null;
    activatedAt?: string | null;
    supportTier: SupportTier;
    maxStudents: number;
    aiMonthlyQuota: number;
    aiUsedThisMonth: number;
    aiRemainingThisMonth: number;
    customFeaturesOverride: CustomFeaturesOverride;
  };
  accessAllowed: boolean;
  inGracePeriod: boolean;
  restrictionReason: string | null;
  onboardingStatus?: 'not_started' | 'in_progress' | 'completed';
  allowedFeatures: string[];
  entitlements: SchoolEntitlements;
  featureCatalog: FeatureCatalogItem[];
  catalog?: Omit<PublicPlansCatalogResponse, 'featureCatalog'>;
  classes: SchoolClassRow[];
  students: SchoolStudentRow[];
}
