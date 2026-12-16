export type PedagogicalInstitutionType =
  | 'primaire_college_lycee'
  | 'universite_superieur'
  | 'formation_professionnelle'
  | (string & {});

export type OrganizationStructure =
  | 'etablissement_unique'
  | 'groupe_scolaire'
  | 'reseau_multi_campus';

export type TierFamily = 'essentiel' | 'business' | 'premium' | 'enterprise';

export type SupportTier = 'standard' | 'prioritaire' | 'dedie';

export type BillingCadence = 'mensuel' | 'trimestriel' | 'annuel';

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

export interface InstitutionTypeCatalogItem {
  code: PedagogicalInstitutionType;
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

export interface PlanBlueprint {
  id: string;
  code: PlanCode;
  name: string;
  institutionType: PedagogicalInstitutionType | 'all';
  tierFamily: TierFamily;
  monthlyPriceMad: number;
  quarterlyMonthlyPriceMad: number;
  annualMonthlyPriceMad: number;
  maxStudents: number;
  aiMonthlyQuota: number;
  supportTier: SupportTier;
  isCustomQuote: boolean;
  displayOrder: number;
  description: string;
  features: string[];
  plannedFeatures: string[];
}

export const DEFAULT_INSTITUTION_TYPES: InstitutionTypeCatalogItem[] = [
  {
    code: 'primaire_college_lycee',
    label: 'École / Collège / Lycée',
    shortLabel: 'Écoles & Lycées',
    audienceLabel: 'Primaire, Collège, Lycée',
    defaultLevels: ['Maternelle', 'Primaire', 'Collège', 'Lycée'],
    description:
      'Scolarité générale, bulletins périodiques, vie scolaire, portail parents et frais de scolarité.',
    isSystem: true,
    isActive: true,
  },
  {
    code: 'universite_superieur',
    label: 'Université / École supérieure',
    shortLabel: 'Universités & Campus',
    audienceLabel: 'Enseignement supérieur & Grandes écoles',
    defaultLevels: ['Licence 1', 'Licence 2', 'Licence 3', 'Master 1', 'Master 2'],
    description:
      'Gestion des étudiants, enseignants, inscriptions, facturation académique et portail enseignants.',
    isSystem: true,
    isActive: true,
  },
  {
    code: 'formation_professionnelle',
    label: 'Centre de formation professionnelle',
    shortLabel: 'Centres de formation',
    audienceLabel: 'Instituts techniques & formation continue',
    defaultLevels: ['Parcours Initial', 'Perfectionnement', 'Certification'],
    description:
      'Suivi des apprenants, groupes, présences, encaissements, documents administratifs et automatisations.',
    isSystem: true,
    isActive: true,
  },
];

export const ORGANIZATION_STRUCTURES: OrganizationStructureItem[] = [
  {
    code: 'etablissement_unique',
    label: 'Établissement unique',
    shortLabel: 'Site unique',
    description: 'Un seul établissement avec pilotage centralisé et direction dédiée.',
  },
  {
    code: 'groupe_scolaire',
    label: 'Groupe scolaire',
    shortLabel: 'Groupe scolaire',
    description: 'Plusieurs cycles ou entités administrées sous une direction commune.',
  },
  {
    code: 'reseau_multi_campus',
    label: 'Réseau multi-campus',
    shortLabel: 'Multi-campus',
    description: 'Organisation multi-sites nécessitant un déploiement coordonné ou sur devis.',
  },
];

export const SAAS_MODULE_CATALOG: SaasModuleDefinition[] = [
  // --- Modules réellement disponibles sur la plateforme ---
  {
    key: 'students_management',
    label: 'Gestion des élèves & apprenants',
    category: 'scolarite',
    minPlan: 'starter',
    minTierFamily: 'essentiel',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Dossiers apprenants, matricules, fiches de suivi et responsables légaux.',
  },
  {
    key: 'enrollments_management',
    label: 'Gestion des inscriptions',
    category: 'scolarite',
    minPlan: 'starter',
    minTierFamily: 'essentiel',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Inscriptions, réinscriptions annuelles, contrôles de capacité et transferts.',
  },
  {
    key: 'classes_management',
    label: 'Gestion des classes & groupes',
    category: 'scolarite',
    minPlan: 'starter',
    minTierFamily: 'essentiel',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Organisation des niveaux, capacités d’accueil et répartition des apprenants.',
  },
  {
    key: 'teachers_management',
    label: 'Gestion des enseignants',
    category: 'scolarite',
    minPlan: 'starter',
    minTierFamily: 'essentiel',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Répertoire des intervenants, spécialités, affectations aux classes et comptes.',
  },
  {
    key: 'attendance_management',
    label: 'Gestion des absences & présences',
    category: 'scolarite',
    minPlan: 'starter',
    minTierFamily: 'essentiel',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Appel numérique, retards, justificatifs et synthèse d’assiduité.',
  },
  {
    key: 'payments_management',
    label: 'Gestion financière (frais, paiements & reçus)',
    category: 'finances',
    minPlan: 'starter',
    minTierFamily: 'essentiel',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Barèmes, échéances, encaissements en MAD, reçus numérotés et impayés.',
  },
  {
    key: 'onboarding_imports',
    label: 'Configuration initiale & import Excel/CSV',
    category: 'administration',
    minPlan: 'starter',
    minTierFamily: 'essentiel',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Assistant de mise en route guidé et import massif de classes, élèves et équipes.',
  },
  {
    key: 'support_center',
    label: 'Centre d’aide & tickets support',
    category: 'administration',
    minPlan: 'starter',
    minTierFamily: 'essentiel',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Base de connaissances, guides pratiques et suivi des demandes d’assistance.',
  },
  {
    key: 'pedagogical_management',
    label: 'Gestion pédagogique & bulletins PDF',
    category: 'pedagogie',
    minPlan: 'business',
    minTierFamily: 'business',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Matières, coefficients, évaluations, notes, moyennes, emplois du temps, devoirs et bulletins.',
  },
  {
    key: 'parents_portal',
    label: 'Portail Parents',
    category: 'portails',
    minPlan: 'business',
    minTierFamily: 'business',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['primaire_college_lycee', 'universite_superieur', 'formation_professionnelle'],
    description: 'Espace famille sécurisé : notes, absences, devoirs, scolarité et documents.',
  },
  {
    key: 'teachers_portal',
    label: 'Portail Enseignants',
    category: 'portails',
    minPlan: 'business',
    minTierFamily: 'business',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Espace enseignant dédié : appel, saisie des notes, devoirs et messagerie ciblée.',
  },
  {
    key: 'communication_module',
    label: 'Module Communication & Notifications',
    category: 'communication',
    minPlan: 'business',
    minTierFamily: 'business',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Annonces officielles, messagerie interne, notifications et échanges parents.',
  },
  {
    key: 'documents_management',
    label: 'Documents administratifs & modèles PDF',
    category: 'administration',
    minPlan: 'business',
    minTierFamily: 'business',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Attestations, certificats, modèles personnalisables, génération PDF et archivage.',
  },
  {
    key: 'advanced_reports',
    label: 'Rapports & analyses avancées',
    category: 'pilotage',
    minPlan: 'business',
    minTierFamily: 'business',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Tableaux de bord analytiques scolarité, pédagogie, finances et exports CSV/PDF.',
  },
  {
    key: 'ai_assistant',
    label: 'Assistants IA (EduAdmin AI)',
    category: 'ia_automatisation',
    minPlan: 'premium_ai',
    minTierFamily: 'premium',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Analyse assistée des effectifs, rédaction de courriers et suggestions d’automatisation.',
  },
  {
    key: 'automations',
    label: 'Automatisations & relances intelligentes',
    category: 'ia_automatisation',
    minPlan: 'premium_ai',
    minTierFamily: 'premium',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Déclencheurs automatiques : absences, bulletins, reçus de paiement et relances impayés.',
  },
  {
    key: 'priority_support',
    label: 'Support prioritaire SLA',
    category: 'administration',
    minPlan: 'premium_ai',
    minTierFamily: 'premium',
    implementationStatus: 'disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Traitement prioritaire des demandes et suivi dédié par les équipes EduSmart AI.',
  },

  // --- Modules non encore développés (préparés pour intégration future, jamais simulés) ---
  {
    key: 'student_portal',
    label: 'Portail Élève / Étudiant dédié',
    category: 'portails',
    minPlan: 'business',
    minTierFamily: 'business',
    implementationStatus: 'non_disponible',
    applicableInstitutionTypes: ['*'],
    description: 'Accès direct des apprenants à leur emploi du temps, notes et ressources.',
    unavailableReason: 'Portail Élève / Étudiant en cours de développement (non activable).',
  },
  {
    key: 'higher_ed_programs',
    label: 'Filières, Promotions & Semestres LMD',
    category: 'specifique_metier',
    minPlan: 'campus_essentiel',
    minTierFamily: 'essentiel',
    implementationStatus: 'non_disponible',
    applicableInstitutionTypes: ['universite_superieur'],
    description: 'Structuration LMD par départements, filières universitaires et promotions.',
    unavailableReason: 'Module spécifique Enseignement Supérieur en préparation (non activable).',
  },
  {
    key: 'higher_ed_modules_credits',
    label: 'Modules UE, Crédits ECTS & Relevés LMD',
    category: 'specifique_metier',
    minPlan: 'campus_business',
    minTierFamily: 'business',
    implementationStatus: 'non_disponible',
    applicableInstitutionTypes: ['universite_superieur'],
    description: 'Unités d’enseignement, capitalisation ECTS, sessions de rattrapage et relevés LMD.',
    unavailableReason: 'Module Crédits ECTS / LMD en préparation (non activable).',
  },
  {
    key: 'higher_ed_internships_projects',
    label: 'Stages, Mémoires & Projets tutorés',
    category: 'specifique_metier',
    minPlan: 'campus_premium',
    minTierFamily: 'premium',
    implementationStatus: 'non_disponible',
    applicableInstitutionTypes: ['universite_superieur'],
    description: 'Suivi des conventions de stage, encadrements de PFE et soutenances.',
    unavailableReason: 'Module Stages & PFE en préparation (non activable).',
  },
  {
    key: 'training_catalog_sessions',
    label: 'Catalogue formations, Sessions & Émargement',
    category: 'specifique_metier',
    minPlan: 'formation_essentiel',
    minTierFamily: 'essentiel',
    implementationStatus: 'non_disponible',
    applicableInstitutionTypes: ['formation_professionnelle'],
    description: 'Gestion du catalogue par cohortes, sessions datées et feuilles d’émargement certifiantes.',
    unavailableReason: 'Module Sessions & Émargement Formation Pro en préparation (non activable).',
  },
  {
    key: 'training_trainers_certifications',
    label: 'Formateurs externes, Attestations & Facturation OPCO',
    category: 'specifique_metier',
    minPlan: 'formation_business',
    minTierFamily: 'business',
    implementationStatus: 'non_disponible',
    applicableInstitutionTypes: ['formation_professionnelle'],
    description: 'Contrats formateurs vacataires, certificats de compétences et facturation entreprises.',
    unavailableReason: 'Module OPCO & Certifications en préparation (non activable).',
  },
  {
    key: 'multi_campus_consolidation',
    label: 'Consolidation multi-campus & gouvernance réseau',
    category: 'pilotage',
    minPlan: 'enterprise_devis',
    minTierFamily: 'enterprise',
    implementationStatus: 'non_disponible',
    applicableInstitutionTypes: ['*'],
    applicableStructures: ['groupe_scolaire', 'reseau_multi_campus'],
    description: 'Tableaux consolidés inter-sites, transferts inter-campus et facturation groupe.',
    unavailableReason: 'Console consolidée multi-campus en préparation (gestion par tenant actif).',
  },
];

// Alias historiques maintenus pour compatibilité avec les tests et données existantes
export const LEGACY_FEATURE_ALIASES: Record<string, string[]> = {
  communication_module: ['notifications_module', 'smart_communication'],
  notifications_module: ['communication_module'],
  smart_communication: ['communication_module'],
  priority_support: ['advanced_features'],
};

const ESSENTIEL_CORE_FEATURES = [
  'students_management',
  'enrollments_management',
  'classes_management',
  'teachers_management',
  'attendance_management',
  'payments_management',
  'onboarding_imports',
  'support_center',
];

const BUSINESS_SCHOOL_FEATURES = [
  ...ESSENTIEL_CORE_FEATURES,
  'pedagogical_management',
  'parents_portal',
  'teachers_portal',
  'communication_module',
  'notifications_module',
  'documents_management',
  'advanced_reports',
];

const BUSINESS_CAMPUS_OR_TRAINING_FEATURES = [
  ...ESSENTIEL_CORE_FEATURES,
  'pedagogical_management',
  'teachers_portal',
  'communication_module',
  'notifications_module',
  'documents_management',
  'advanced_reports',
];

const PREMIUM_SCHOOL_FEATURES = [
  ...BUSINESS_SCHOOL_FEATURES,
  'ai_assistant',
  'automations',
  'smart_communication',
  'priority_support',
  'advanced_features',
];

const PREMIUM_CAMPUS_OR_TRAINING_FEATURES = [
  ...BUSINESS_CAMPUS_OR_TRAINING_FEATURES,
  'ai_assistant',
  'automations',
  'smart_communication',
  'priority_support',
  'advanced_features',
];

export const DEFAULT_PLAN_BLUEPRINTS: PlanBlueprint[] = [
  // 1. ÉCOLES (Primaire, Collège, Lycée)
  {
    id: 'plan_starter',
    code: 'starter',
    name: 'Essentiel École',
    institutionType: 'primaire_college_lycee',
    tierFamily: 'essentiel',
    monthlyPriceMad: 1900,
    quarterlyMonthlyPriceMad: 1750,
    annualMonthlyPriceMad: 1550,
    maxStudents: 450,
    aiMonthlyQuota: 0,
    supportTier: 'standard',
    isCustomQuote: false,
    displayOrder: 10,
    description:
      'Socle administratif complet pour écoles primaires, collèges et lycées : élèves, inscriptions, classes, enseignants, absences et gestion financière.',
    features: [...ESSENTIEL_CORE_FEATURES],
    plannedFeatures: [],
  },
  {
    id: 'plan_business',
    code: 'business',
    name: 'Business École',
    institutionType: 'primaire_college_lycee',
    tierFamily: 'business',
    monthlyPriceMad: 4900,
    quarterlyMonthlyPriceMad: 4500,
    annualMonthlyPriceMad: 3900,
    maxStudents: 1800,
    aiMonthlyQuota: 0,
    supportTier: 'standard',
    isCustomQuote: false,
    displayOrder: 20,
    description:
      'Pilotage complet avec gestion pédagogique, bulletins PDF, portails Parents & Enseignants, communication, documents et rapports avancés.',
    features: [...BUSINESS_SCHOOL_FEATURES],
    plannedFeatures: ['student_portal'],
  },
  {
    id: 'plan_premium_ai',
    code: 'premium_ai',
    name: 'Premium École',
    institutionType: 'primaire_college_lycee',
    tierFamily: 'premium',
    monthlyPriceMad: 11900,
    quarterlyMonthlyPriceMad: 10900,
    annualMonthlyPriceMad: 9500,
    maxStudents: 50000,
    aiMonthlyQuota: 500,
    supportTier: 'prioritaire',
    isCustomQuote: false,
    displayOrder: 30,
    description:
      'Suite complète incluant assistants IA EduAdmin, moteur d’automatisations, relances financières automatisées et support prioritaire SLA.',
    features: [...PREMIUM_SCHOOL_FEATURES],
    plannedFeatures: ['student_portal'],
  },

  // 2. UNIVERSITÉS & ENSEIGNEMENT SUPÉRIEUR
  {
    id: 'plan_campus_essentiel',
    code: 'campus_essentiel',
    name: 'Essentiel Campus',
    institutionType: 'universite_superieur',
    tierFamily: 'essentiel',
    monthlyPriceMad: 3500,
    quarterlyMonthlyPriceMad: 3200,
    annualMonthlyPriceMad: 2850,
    maxStudents: 1200,
    aiMonthlyQuota: 0,
    supportTier: 'standard',
    isCustomQuote: false,
    displayOrder: 40,
    description:
      'Gestion des étudiants, inscriptions, classes/groupes, enseignants, assiduité et facturation académique en MAD.',
    features: [...ESSENTIEL_CORE_FEATURES],
    plannedFeatures: ['higher_ed_programs'],
  },
  {
    id: 'plan_campus_business',
    code: 'campus_business',
    name: 'Business Campus',
    institutionType: 'universite_superieur',
    tierFamily: 'business',
    monthlyPriceMad: 7900,
    quarterlyMonthlyPriceMad: 7250,
    annualMonthlyPriceMad: 6400,
    maxStudents: 4500,
    aiMonthlyQuota: 0,
    supportTier: 'standard',
    isCustomQuote: false,
    displayOrder: 50,
    description:
      'Ajoute gestion pédagogique (notes, moyennes, emplois du temps), portail Enseignants, communication, documents PDF et rapports analytiques.',
    features: [...BUSINESS_CAMPUS_OR_TRAINING_FEATURES],
    plannedFeatures: ['student_portal', 'higher_ed_programs', 'higher_ed_modules_credits'],
  },
  {
    id: 'plan_campus_premium',
    code: 'campus_premium',
    name: 'Premium Campus',
    institutionType: 'universite_superieur',
    tierFamily: 'premium',
    monthlyPriceMad: 15900,
    quarterlyMonthlyPriceMad: 14600,
    annualMonthlyPriceMad: 12900,
    maxStudents: 50000,
    aiMonthlyQuota: 1000,
    supportTier: 'prioritaire',
    isCustomQuote: false,
    displayOrder: 60,
    description:
      'Déploiement supérieur complet : assistants IA, automatisations administratives, relances financières, quotas IA étendus et support prioritaire.',
    features: [...PREMIUM_CAMPUS_OR_TRAINING_FEATURES],
    plannedFeatures: [
      'student_portal',
      'higher_ed_programs',
      'higher_ed_modules_credits',
      'higher_ed_internships_projects',
    ],
  },

  // 3. CENTRES DE FORMATION PROFESSIONNELLE
  {
    id: 'plan_formation_essentiel',
    code: 'formation_essentiel',
    name: 'Essentiel Formation',
    institutionType: 'formation_professionnelle',
    tierFamily: 'essentiel',
    monthlyPriceMad: 1500,
    quarterlyMonthlyPriceMad: 1380,
    annualMonthlyPriceMad: 1200,
    maxStudents: 350,
    aiMonthlyQuota: 0,
    supportTier: 'standard',
    isCustomQuote: false,
    displayOrder: 70,
    description:
      'Gestion des apprenants, groupes, formateurs, présences, inscriptions et encaissements en MAD.',
    features: [...ESSENTIEL_CORE_FEATURES],
    plannedFeatures: ['training_catalog_sessions'],
  },
  {
    id: 'plan_formation_business',
    code: 'formation_business',
    name: 'Business Formation',
    institutionType: 'formation_professionnelle',
    tierFamily: 'business',
    monthlyPriceMad: 3900,
    quarterlyMonthlyPriceMad: 3580,
    annualMonthlyPriceMad: 3150,
    maxStudents: 1500,
    aiMonthlyQuota: 0,
    supportTier: 'standard',
    isCustomQuote: false,
    displayOrder: 80,
    description:
      'Ajoute évaluations, plannings, documents administratifs et attestations PDF, portail formateurs, communication et rapports avancés.',
    features: [...BUSINESS_CAMPUS_OR_TRAINING_FEATURES],
    plannedFeatures: [
      'student_portal',
      'training_catalog_sessions',
      'training_trainers_certifications',
    ],
  },
  {
    id: 'plan_formation_premium',
    code: 'formation_premium',
    name: 'Premium Formation',
    institutionType: 'formation_professionnelle',
    tierFamily: 'premium',
    monthlyPriceMad: 8900,
    quarterlyMonthlyPriceMad: 8150,
    annualMonthlyPriceMad: 7200,
    maxStudents: 25000,
    aiMonthlyQuota: 500,
    supportTier: 'prioritaire',
    isCustomQuote: false,
    displayOrder: 90,
    description:
      'Inclut assistants IA pour notes et courriers, automatisations de relances et notifications, et support prioritaire dédié.',
    features: [...PREMIUM_CAMPUS_OR_TRAINING_FEATURES],
    plannedFeatures: [
      'student_portal',
      'training_catalog_sessions',
      'training_trainers_certifications',
    ],
  },

  // 4. ENTERPRISE / MULTI-CAMPUS (SUR DEVIS)
  {
    id: 'plan_enterprise_devis',
    code: 'enterprise_devis',
    name: 'Enterprise / Multi-Campus',
    institutionType: 'all',
    tierFamily: 'enterprise',
    monthlyPriceMad: 0,
    quarterlyMonthlyPriceMad: 0,
    annualMonthlyPriceMad: 0,
    maxStudents: 500000,
    aiMonthlyQuota: 2500,
    supportTier: 'dedie',
    isCustomQuote: true,
    displayOrder: 100,
    description:
      'Offre sur devis pour groupes scolaires et réseaux multi-campus : accompagnement déploiement, quotas IA étendus et SLA dédié.',
    features: [...PREMIUM_SCHOOL_FEATURES],
    plannedFeatures: ['student_portal', 'multi_campus_consolidation'],
  },
];

export const ALL_VALID_PLAN_CODES = new Set<string>(
  DEFAULT_PLAN_BLUEPRINTS.map((p) => p.code)
);

export function normalizePlanCode(raw: string): PlanCode {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'starter' || val === 'essentiel' || val === 'essentiel_ecole') return 'starter';
  if (val === 'business' || val === 'etablissement' || val === 'business_ecole') return 'business';
  if (
    val === 'premium_ai' ||
    val === 'premium ai' ||
    val === 'premium_ecole' ||
    val === 'campus'
  ) {
    return 'premium_ai';
  }
  if (val === 'campus_essentiel') return 'campus_essentiel';
  if (val === 'campus_business') return 'campus_business';
  if (val === 'campus_premium') return 'campus_premium';
  if (val === 'formation_essentiel') return 'formation_essentiel';
  if (val === 'formation_business') return 'formation_business';
  if (val === 'formation_premium') return 'formation_premium';
  if (val === 'enterprise_devis' || val === 'enterprise' || val === 'sur_devis') {
    return 'enterprise_devis';
  }
  // Permettre les formules personnalisées créées par Super Admin
  if (/^[a-z0-9_]{3,50}$/.test(val)) {
    return val as PlanCode;
  }
  return 'business';
}

export function normalizeInstitutionAndStructure(
  rawInstitutionType?: string | null,
  rawStructure?: string | null
): {
  institutionType: PedagogicalInstitutionType;
  organizationStructure: OrganizationStructure;
} {
  const instRaw = (rawInstitutionType || '').trim().toLowerCase();
  const structRaw = (rawStructure || '').trim().toLowerCase();

  let organizationStructure: OrganizationStructure = 'etablissement_unique';
  if (
    structRaw === 'groupe_scolaire' ||
    structRaw === 'reseau_multi_campus' ||
    structRaw === 'etablissement_unique'
  ) {
    organizationStructure = structRaw;
  } else if (instRaw === 'reseau_multi_campus') {
    // Rétrocompatibilité : l'ancien champ institutionType contenait parfois reseau_multi_campus
    organizationStructure = 'reseau_multi_campus';
  }

  let institutionType: PedagogicalInstitutionType = 'primaire_college_lycee';
  if (instRaw === 'universite_superieur') {
    institutionType = 'universite_superieur';
  } else if (instRaw === 'formation_professionnelle') {
    institutionType = 'formation_professionnelle';
  } else if (instRaw === 'primaire_college_lycee' || instRaw === 'reseau_multi_campus' || !instRaw) {
    institutionType = 'primaire_college_lycee';
  } else if (/^[a-z0-9_]{3,50}$/.test(instRaw)) {
    institutionType = instRaw as PedagogicalInstitutionType;
  }

  return { institutionType, organizationStructure };
}

export function getModuleDefinition(key: string): SaasModuleDefinition | undefined {
  return SAAS_MODULE_CATALOG.find((m) => m.key === key);
}

export function isModuleImplemented(key: string): boolean {
  const mod = getModuleDefinition(key);
  if (mod) return mod.implementationStatus === 'disponible';
  // Alias techniques connus rattachés à des modules disponibles
  if (key in LEGACY_FEATURE_ALIASES) return true;
  return false;
}

export function expandFeaturesWithAliases(rawFeatures: string[]): string[] {
  const set = new Set<string>();
  for (const key of rawFeatures) {
    if (!isModuleImplemented(key)) continue;
    set.add(key);
    const aliases = LEGACY_FEATURE_ALIASES[key];
    if (aliases) {
      for (const alias of aliases) {
        if (isModuleImplemented(alias)) set.add(alias);
      }
    }
  }
  return Array.from(set);
}

export function filterImplementedFeaturesOnly(rawFeatures: string[]): string[] {
  return Array.from(
    new Set(rawFeatures.filter((k) => typeof k === 'string' && isModuleImplemented(k)))
  );
}

export function getRolePermittedModules(
  schoolRole: 'direction' | 'administration' | 'enseignant' | 'parent' | 'eleve'
): Set<string> | null {
  switch (schoolRole) {
    case 'direction':
    case 'administration':
      return null; // Accès à tous les modules actifs du plan (affinés dans les routes par rôle direction/administration)
    case 'enseignant':
      return new Set([
        'students_management',
        'classes_management',
        'attendance_management',
        'pedagogical_management',
        'teachers_portal',
        'communication_module',
        'notifications_module',
        'documents_management',
        'advanced_reports',
        'support_center',
      ]);
    case 'parent':
      return new Set([
        'parents_portal',
        'communication_module',
        'notifications_module',
        'documents_management',
        'payments_management',
        'support_center',
      ]);
    case 'eleve':
      return new Set([]);
  }
}

export function formatMad(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} MAD`;
}

export function normalizeBillingCadence(raw?: string | null): BillingCadence {
  const v = (raw || '').trim().toLowerCase();
  if (v === 'mensuel') return 'mensuel';
  if (v === 'trimestriel') return 'trimestriel';
  if (v === 'annuel') return 'annuel';
  return 'annuel';
}

export function getCycleMonths(cadence: BillingCadence): 1 | 3 | 12 {
  if (cadence === 'trimestriel') return 3;
  if (cadence === 'annuel') return 12;
  return 1;
}

export function addCalendarMonthsIso(baseIsoDate: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((baseIsoDate || '').trim());
  const now = new Date();
  const year = m ? Number(m[1]) : now.getUTCFullYear();
  const monthIdx = m ? Number(m[2]) - 1 : now.getUTCMonth();
  const day = m ? Number(m[3]) : now.getUTCDate();

  const targetMonthTotal = monthIdx + months;
  const targetYear = year + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
  // Dernier jour réel du mois cible (ex. Février 28/29, Avril 30)
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay)).toISOString().slice(0, 10);
}

export function computeCyclePricing(
  plan: {
    isCustomQuote: boolean;
    monthlyPriceMad: number;
    quarterlyMonthlyPriceMad?: number;
    annualMonthlyPriceMad: number;
  },
  cadence: BillingCadence
): {
  cycleMonths: 1 | 3 | 12;
  unitMonthlyMad: number;
  totalCycleMad: number;
  savingsMad: number;
  discountPercent: number;
} {
  const cycleMonths = getCycleMonths(cadence);
  if (plan.isCustomQuote) {
    return {
      cycleMonths,
      unitMonthlyMad: 0,
      totalCycleMad: 0,
      savingsMad: 0,
      discountPercent: 0,
    };
  }
  const baseMonthly = Math.max(0, Number(plan.monthlyPriceMad) || 0);
  const quarterlyMonthly =
    typeof plan.quarterlyMonthlyPriceMad === 'number' && plan.quarterlyMonthlyPriceMad > 0
      ? plan.quarterlyMonthlyPriceMad
      : Math.round(baseMonthly * 0.92);
  const annualMonthly = Math.max(0, Number(plan.annualMonthlyPriceMad) || baseMonthly);

  const unitMonthlyMad =
    cadence === 'annuel'
      ? annualMonthly
      : cadence === 'trimestriel'
      ? quarterlyMonthly
      : baseMonthly;
  const totalCycleMad = Math.round(unitMonthlyMad * cycleMonths * 100) / 100;
  const fullMonthlyCost = Math.round(baseMonthly * cycleMonths * 100) / 100;
  const savingsMad = Math.max(0, Math.round((fullMonthlyCost - totalCycleMad) * 100) / 100);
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
  };
}
