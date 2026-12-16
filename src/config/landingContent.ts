import type {
  BillingCadence,
  InstitutionCategory,
  OrganizationStructure,
  PlanCode,
  PublicPlanCatalogItem,
  SubscriptionPlanId,
  SupportTier,
  TierFamily,
} from '../types/saas';

export interface InstitutionOption {
  value: InstitutionCategory;
  label: string;
}

export interface OrganizationStructureOption {
  value: OrganizationStructure;
  label: string;
  description: string;
}

export interface PricingTierSeed {
  id: string;
  code: PlanCode;
  name: string;
  institutionType: InstitutionCategory | 'all';
  tierFamily: TierFamily;
  monthlyPriceMad: number;
  quarterlyMonthlyPriceMad: number;
  annualMonthlyPriceMad: number;
  maxStudents: number;
  aiMonthlyQuota: number;
  supportTier: SupportTier;
  isCustomQuote: boolean;
  description: string;
  features: string[];
  plannedFeatures: string[];
}

export interface SolutionCardItem {
  id: string;
  badge: string;
  title: string;
  headline: string;
  description: string;
  institutionType: InstitutionCategory;
  organizationStructure: OrganizationStructure;
  recommendedPlanCode: PlanCode;
  workflows: string[];
  imageSrc: string;
  imageAlt: string;
}

export interface CapabilityBentoItem {
  index: string;
  audience: string;
  title: string;
  mechanism: string;
  outcome: string;
  highlights: string[];
  span: 'wide' | 'normal';
}

export interface HowItWorksStep {
  step: string;
  title: string;
  description: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface PricingComparisonRow {
  criterion: string;
  starter: string;
  business: string;
  premium_ai: string;
}

export type LegalModalTopic = 'privacy' | 'terms' | 'mentions';

export interface LegalDocument {
  title: string;
  updatedAt: string;
  sections: Array<{ heading: string; body: string }>;
}

export interface LandingDraft {
  institutionType: InstitutionCategory;
  organizationStructure: OrganizationStructure;
  cadence: BillingCadence;
  planCode: SubscriptionPlanId;
  estimatedStudents: number;
  campusCount: number;
  selectedModuleKeys: string[];
}

export const INSTITUTION_OPTIONS: InstitutionOption[] = [
  {
    value: 'primaire_college_lycee',
    label: 'École / Collège / Lycée',
  },
  {
    value: 'universite_superieur',
    label: 'Université / École supérieure',
  },
  {
    value: 'formation_professionnelle',
    label: 'Centre de formation professionnelle',
  },
];

export const ORGANIZATION_STRUCTURE_OPTIONS: OrganizationStructureOption[] = [
  {
    value: 'etablissement_unique',
    label: 'Établissement unique',
    description: 'Un seul établissement avec pilotage centralisé et direction dédiée.',
  },
  {
    value: 'groupe_scolaire',
    label: 'Groupe scolaire',
    description: 'Plusieurs cycles ou entités administrées sous une direction commune.',
  },
  {
    value: 'reseau_multi_campus',
    label: 'Réseau multi-campus',
    description: 'Organisation multi-sites nécessitant un déploiement coordonné ou sur devis.',
  },
];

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

export const PRICING_TIERS: PricingTierSeed[] = [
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
    description:
      'Suite complète incluant assistants IA EduAdmin, moteur d’automatisations, relances financières automatisées et support prioritaire SLA.',
    features: [...PREMIUM_SCHOOL_FEATURES],
    plannedFeatures: ['student_portal'],
  },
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
    description:
      'Inclut assistants IA pour notes et courriers, automatisations de relances et notifications, et support prioritaire dédié.',
    features: [...PREMIUM_CAMPUS_OR_TRAINING_FEATURES],
    plannedFeatures: [
      'student_portal',
      'training_catalog_sessions',
      'training_trainers_certifications',
    ],
  },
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
    description:
      'Offre sur devis pour groupes scolaires et réseaux multi-campus : accompagnement déploiement, quotas IA étendus et SLA dédié.',
    features: [...PREMIUM_SCHOOL_FEATURES],
    plannedFeatures: ['student_portal', 'multi_campus_consolidation'],
  },
];

export const SOLUTION_CARDS: SolutionCardItem[] = [
  {
    id: 'sol_ecole',
    badge: 'Primaire · Collège · Lycée',
    title: 'Écoles & Lycées',
    headline: 'Toute la vie scolaire et les familles réunies',
    description:
      'Centralisez les inscriptions, l’appel numérique, les évaluations, les bulletins PDF et les frais de scolarité en MAD avec des portails dédiés pour les parents et les enseignants.',
    institutionType: 'primaire_college_lycee',
    organizationStructure: 'etablissement_unique',
    recommendedPlanCode: 'business',
    workflows: [
      'Dossiers élèves complets, responsables légaux multi-enfants et inscriptions guidées',
      'Appel numérique par classe, justificatifs parents et alertes d’absence automatisées',
      'Saisie des notes, coefficients protégés, calcul des moyennes et bulletins PDF',
      'Échéances en MAD, encaissements, reçus numérotés et suivi des impayés',
    ],
    imageSrc: '/src/assets/images/classroom_seminar_editorial_1796913636052.jpg',
    imageAlt: 'Salle de classe moderne équipée pour le suivi pédagogique EduSmart AI',
  },
  {
    id: 'sol_campus',
    badge: 'Enseignement supérieur',
    title: 'Universités & Campus',
    headline: 'Structuration académique et pilotage financier',
    description:
      'Organisez vos cohortes d’étudiants, enseignants intervenants, évaluations, plannings et encaissements académiques dans un environnement cloisonné et évolutif.',
    institutionType: 'universite_superieur',
    organizationStructure: 'etablissement_unique',
    recommendedPlanCode: 'campus_business',
    workflows: [
      'Import Excel/CSV intelligent des étudiants, groupes et affectations enseignantes',
      'Portail enseignants dédié : présence, notes, devoirs et messagerie ciblée',
      'Génération et validation des attestations et documents administratifs PDF',
      'Facturation académique en MAD avec suivi des soldes et relances automatisées',
    ],
    imageSrc: '/src/assets/images/campus_architecture_editorial_1796913635446.jpg',
    imageAlt: 'Campus universitaire contemporain géré avec la plateforme EduSmart AI',
  },
  {
    id: 'sol_formation',
    badge: 'Formation continue & technique',
    title: 'Centres de formation',
    headline: 'Agilité sur les groupes, présences et paiements',
    description:
      'Pilotez rapidement vos apprenants, formateurs, feuilles de présence, évaluations et attestations de formation tout en gardant la maîtrise exacte de votre trésorerie.',
    institutionType: 'formation_professionnelle',
    organizationStructure: 'etablissement_unique',
    recommendedPlanCode: 'formation_business',
    workflows: [
      'Mise en route rapide par assistant guidé et import massif de fichiers Excel',
      'Suivi d’assiduité et génération d’attestations officielles à partir de modèles',
      'Barèmes de frais souples en MAD, remises, paiements partiels et reçus immédiats',
      'Communication centralisée et automatisations de notifications clés',
    ],
    imageSrc: '/src/assets/images/classroom_seminar_editorial_1796913636052.jpg',
    imageAlt: 'Session de formation professionnelle et suivi d’assiduité numérique',
  },
  {
    id: 'sol_multicampus',
    badge: 'Groupes & réseaux',
    title: 'Multi-Campus',
    headline: 'Déploiement coordonné et accompagnement dédié',
    description:
      'Pour les groupes scolaires et réseaux multi-sites souhaitant standardiser leurs processus administratifs, financiers et pédagogiques avec des quotas IA étendus et un SLA dédié.',
    institutionType: 'primaire_college_lycee',
    organizationStructure: 'reseau_multi_campus',
    recommendedPlanCode: 'enterprise_devis',
    workflows: [
      'Cloisonnement strict par établissement (tenant) et gouvernance des rôles',
      'Paramétrage sur mesure des cycles de facturation, tarifs et packs en MAD',
      'Quotas IA étendus et moteur d’automatisations administratives avancées',
      'Onboarding accompagné, reprise de données Excel et support prioritaire dédié',
    ],
    imageSrc: '/src/assets/images/campus_architecture_editorial_1796913635446.jpg',
    imageAlt: 'Architecture d’un réseau multi-campus éducatif',
  },
];

export const CAPABILITIES_BENTO: CapabilityBentoItem[] = [
  {
    index: '01',
    audience: 'Direction & Secrétariat',
    title: 'Gestion scolaire & import Excel unifié',
    mechanism:
      'Années scolaires, périodes sans chevauchement, classes avec contrôle de capacité, élèves, inscriptions guidées, responsables légaux multi-enfants et affectations enseignantes par année.',
    outcome: 'Une rentrée structurée en quelques heures grâce à l’assistant d’onboarding et au mapping Excel réactif.',
    highlights: ['Multi-années', 'Anti-doublons strict', 'Exports XLSX/CSV', 'Responsables dédupliqués'],
    span: 'wide',
  },
  {
    index: '02',
    audience: 'Équipe pédagogique',
    title: 'Pédagogie & bulletins PDF',
    mechanism:
      'Matières, coefficients protégés dès la validation des notes, évaluations, calcul automatique des moyennes, emplois du temps, devoirs et bulletins officiels.',
    outcome: 'Moins de ressaisie et zéro erreur de calcul lors des conseils de classe.',
    highlights: ['Verrouillage des notes', 'Emplois du temps', 'Bulletins PDF'],
    span: 'normal',
  },
  {
    index: '03',
    audience: 'Économat & Comptabilité',
    title: 'Finance & recouvrement en MAD',
    mechanism:
      'Barèmes de frais personnalisés, échéances individuelles ou par classe, remises, paiements partiels, reçus numérotés et suivi en direct des impayés.',
    outcome: 'Synchronisation instantanée entre chaque encaissement, son reçu et le solde élève.',
    highlights: ['Barèmes MAD', 'Reçus numérotés', 'Suivi des impayés'],
    span: 'normal',
  },
  {
    index: '04',
    audience: 'Parents & Enseignants',
    title: 'Portails dédiés & communication ciblée',
    mechanism:
      'Espace Enseignants restreint à leurs classes (appel, notes, devoirs) et Portail Parents sécurisé pour consulter absences, justificatifs, résultats, scolarité et annonces.',
    outcome: 'Des échanges fluides et traçables avec un cloisonnement strict des données sensibles.',
    highlights: ['Portail Parents', 'Portail Enseignants', 'Annonces & messagerie', 'Justificatifs en ligne'],
    span: 'wide',
  },
  {
    index: '05',
    audience: 'Direction & Administration',
    title: 'Automatisations & assistants IA',
    mechanism:
      'Moteur centralisé déclenchant notifications d’absence, alertes de bulletins publiés, relances financières et journaux d’exécution, complété par des assistants IA pour courriers et support.',
    outcome: 'Des tâches répétitives exécutées sans doublon avec historique complet et contrôle humain.',
    highlights: ['Relances automatisées', 'Historique d’exécution', 'Assistants IA', 'Idempotence'],
    span: 'wide',
  },
  {
    index: '06',
    audience: 'Administration & Support',
    title: 'Documents PDF & assistance intégrée',
    mechanism:
      'Génération d’attestations et courriers à partir de modèles, validation avant diffusion, centre d’aide intégré et suivi des tickets directement reliés au Backoffice.',
    outcome: 'Des documents officiels homogènes et un support client réactif sans quitter l’application.',
    highlights: ['Modèles PDF', 'Circuit de validation', 'Tickets support'],
    span: 'normal',
  },
];

export const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
  {
    step: '01',
    title: 'Démonstration ciblée',
    description:
      'Configurez votre profil en ligne et échangez avec notre équipe autour des besoins réels de votre établissement.',
  },
  {
    step: '02',
    title: 'Validation & essai encadré',
    description:
      'Nous validons ensemble votre formule en MAD ou ouvrons un essai gratuit de 7 à 30 jours sans perte de données.',
  },
  {
    step: '03',
    title: 'Activation & import rapide',
    description:
      'Recevez votre lien d’activation sécurisé, paramétrez l’année scolaire et importez vos fichiers Excel existants.',
  },
  {
    step: '04',
    title: 'Pilotage & accompagnement',
    description:
      'Invitez vos équipes, enseignants et parents, activez vos automatisations et appuyez-vous sur notre support intégré.',
  },
];

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Comment sont calculés les tarifs d’EduSmart AI ?',
    answer:
      'Les tarifs sont exprimés en Dirhams marocains (MAD HT) selon votre type d’établissement, la formule choisie (Essentiel, Business, Premium ou Enterprise sur devis) et votre cycle de facturation (mensuel, trimestriel ou annuel avec remise dégressive).',
  },
  {
    question: 'Peut-on tester la plateforme avant de s’engager ?',
    answer:
      'Oui. Après une démonstration de présentation, notre équipe peut activer une période d’essai gratuite encadrée (7 à 30 jours). Si vous poursuivez sur un abonnement, toutes vos données saisies ou importées sont conservées intactes.',
  },
  {
    question: 'Comment importer nos élèves, enseignants et classes existants ?',
    answer:
      'EduSmart AI intègre un assistant d’import Excel/CSV unifié avec modèles téléchargeables, détection automatique des colonnes, mapping manuel réactif, contrôle strict des doublons et rapport d’erreurs exportable.',
  },
  {
    question: 'Les données de notre établissement sont-elles isolées ?',
    answer:
      'Oui. Chaque établissement fonctionne dans un périmètre multi-tenant strictement cloisonné. De plus, chaque rôle (Direction, Administration, Enseignant, Parent) n’accède qu’aux modules et informations autorisés.',
  },
  {
    question: 'Les enseignants voient-ils les informations financières des élèves ?',
    answer:
      'Non. Le portail et les accès Enseignants sont limités à leurs classes affectées (appel, notes, devoirs, messagerie). Les frais de scolarité, paiements, reçus et documents administratifs restent masqués.',
  },
  {
    question: 'Peut-on changer de pack ou de cycle de facturation plus tard ?',
    answer:
      'Oui. Depuis votre espace Direction (rubrique Abonnement), vous pouvez soumettre à tout moment une demande d’évolution de formule ou de cycle. L’activation est validée avec notre équipe sans interruption de service.',
  },
];

export const PRICING_COMPARISON: PricingComparisonRow[] = [
  {
    criterion: 'Gestion scolaire & inscriptions',
    starter: 'Inclus',
    business: 'Inclus',
    premium_ai: 'Inclus',
  },
  {
    criterion: 'Absences, retards & justificatifs',
    starter: 'Inclus',
    business: 'Inclus',
    premium_ai: 'Inclus',
  },
  {
    criterion: 'Import Excel/CSV & onboarding guidé',
    starter: 'Inclus',
    business: 'Inclus',
    premium_ai: 'Inclus',
  },
  {
    criterion: 'Finance (frais, paiements & reçus MAD)',
    starter: 'Inclus',
    business: 'Inclus',
    premium_ai: 'Inclus',
  },
  {
    criterion: 'Gestion pédagogique & bulletins PDF',
    starter: '—',
    business: 'Inclus',
    premium_ai: 'Inclus',
  },
  {
    criterion: 'Portails Parents & Enseignants',
    starter: '—',
    business: 'Inclus',
    premium_ai: 'Inclus',
  },
  {
    criterion: 'Communication, annonces & documents PDF',
    starter: '—',
    business: 'Inclus',
    premium_ai: 'Inclus',
  },
  {
    criterion: 'Automatisations & relances financières',
    starter: '—',
    business: '—',
    premium_ai: 'Inclus',
  },
  {
    criterion: 'Assistants IA & support prioritaire',
    starter: 'Standard',
    business: 'Standard',
    premium_ai: 'Prioritaire + IA',
  },
];

export const LEGAL_DOCUMENTS: Record<LegalModalTopic, LegalDocument> = {
  privacy: {
    title: 'Politique de confidentialité',
    updatedAt: '2026',
    sections: [
      {
        heading: '1. Données collectées',
        body: 'Nous collectons uniquement les informations nécessaires au traitement de vos demandes commerciales (nom, fonction, e-mail professionnel, téléphone, établissement) et à l’exploitation de votre espace EduSmart AI.',
      },
      {
        heading: '2. Cloisonnement et sécurité',
        body: 'Les données de chaque établissement sont isolées dans un espace dédié avec contrôle d’accès par rôle. Elles ne sont jamais revendues ni partagées avec d’autres établissements.',
      },
      {
        heading: '3. Conservation et droits',
        body: 'Vos données restent la propriété de votre établissement. Vous pouvez demander la consultation, la rectification ou la suppression de vos coordonnées de contact à tout moment auprès de notre équipe support.',
      },
    ],
  },
  terms: {
    title: 'Conditions d’utilisation',
    updatedAt: '2026',
    sections: [
      {
        heading: '1. Objet du service',
        body: 'EduSmart AI fournit une plateforme SaaS de gestion scolaire, pédagogique, financière et documentaire destinée aux établissements d’enseignement et centres de formation.',
      },
      {
        heading: '2. Accès et abonnements',
        body: 'L’accès est activé après validation de la demande ou ouverture d’une période d’essai encadrée. Les tarifs, quotas et modules accessibles dépendent de la formule et du cycle de facturation sélectionnés en MAD HT.',
      },
      {
        heading: '3. Responsabilités',
        body: 'Chaque établissement administre les comptes et permissions de ses utilisateurs (administration, enseignants, parents) et veille à l’exactitude des données scolaires importées ou saisies.',
      },
    ],
  },
  mentions: {
    title: 'Mentions légales',
    updatedAt: '2026',
    sections: [
      {
        heading: '1. Éditeur de la plateforme',
        body: 'EduSmart AI — Plateforme SaaS de gestion et d’accompagnement pour les établissements d’enseignement (tarification de référence en Dirhams marocains, MAD HT).',
      },
      {
        heading: '2. Contact commercial & support',
        body: 'Pour toute demande d’information, de démonstration ou d’assistance technique, utilisez les formulaires de cette page ou le centre de support intégré à votre espace établissement.',
      },
      {
        heading: '3. Propriété intellectuelle',
        body: 'L’ensemble des interfaces, marques, textes et composants logiciels d’EduSmart AI sont protégés. Les données métier saisies par chaque établissement lui appartiennent exclusivement.',
      },
    ],
  },
};

export function formatMadAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('fr-FR')} MAD`;
}

export function formatTierPrice(
  tier: Pick<
    PublicPlanCatalogItem,
    'isCustomQuote' | 'monthlyPriceMad' | 'quarterlyMonthlyPriceMad' | 'annualMonthlyPriceMad'
  >,
  cadence: BillingCadence
): string {
  if (tier.isCustomQuote) return 'Sur devis';
  const unit =
    cadence === 'annuel'
      ? tier.annualMonthlyPriceMad
      : cadence === 'trimestriel'
      ? tier.quarterlyMonthlyPriceMad
      : tier.monthlyPriceMad;
  return formatMadAmount(unit);
}

const LANDING_DRAFT_KEY = 'edusmart_landing_draft_v1';

export function loadLandingDraft(): Partial<LandingDraft> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LANDING_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Partial<LandingDraft>;
  } catch {
    return null;
  }
}

export function saveLandingDraft(patch: Partial<LandingDraft>): void {
  if (typeof window === 'undefined') return;
  try {
    const prev = loadLandingDraft() || {};
    window.localStorage.setItem(LANDING_DRAFT_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // Ignore storage quota / private mode errors
  }
}
