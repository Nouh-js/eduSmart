import type { DatabaseSync } from 'node:sqlite';
import { generateId, normalizeText } from './crypto.ts';
import type { TransactionalEmailService } from './emailService.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import type { SchoolActorContext, SchoolRole, SchoolEngine } from './schoolEngine.ts';
import { renderAdministrativeDocumentPdf } from './documentsPdf.ts';

export type DocumentCategory = 'eleve' | 'administratif' | 'enseignant';
export type DocumentStatus =
  | 'brouillon'
  | 'en_attente_validation'
  | 'valide'
  | 'rejete'
  | 'archive';
export type DocumentRequestStatus =
  | 'en_attente'
  | 'en_preparation'
  | 'pret'
  | 'rejete'
  | 'annule';
export type DocumentLanguage = 'fr' | 'ar' | 'fr_ar';
export type DocumentLayoutStyle = 'institutionnel' | 'sobre' | 'bilingue';

export interface DocumentTypeDefinition {
  code: string;
  label: string;
  category: DocumentCategory;
  targetEntityType: 'student' | 'teacher' | 'school' | 'parent_group';
  defaultPrefix: string;
  parentRequestable: boolean;
  teacherRequestable: boolean;
  teacherDraftAllowed: boolean;
  defaultVisibleToParent: boolean;
  defaultVisibleToTeacher: boolean;
  description: string;
}

export const DOCUMENT_TYPES_CATALOG: DocumentTypeDefinition[] = [
  // DOCUMENTS ÉLÈVES
  {
    code: 'attestation_scolarite',
    label: 'Attestation de scolarité',
    category: 'eleve',
    targetEntityType: 'student',
    defaultPrefix: 'ATT',
    parentRequestable: true,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: false,
    description: 'Confirme l’inscription active et la classe de l’élève pour l’année scolaire.',
  },
  {
    code: 'certificat_inscription',
    label: 'Certificat d’inscription',
    category: 'eleve',
    targetEntityType: 'student',
    defaultPrefix: 'INS',
    parentRequestable: true,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: false,
    description: 'Atteste de l’enregistrement initial de l’inscription d’un élève.',
  },
  {
    code: 'certificat_reinscription',
    label: 'Certificat de réinscription',
    category: 'eleve',
    targetEntityType: 'student',
    defaultPrefix: 'REI',
    parentRequestable: true,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: false,
    description: 'Confirme le renouvellement d’inscription pour la nouvelle année scolaire.',
  },
  {
    code: 'certificat_radiation',
    label: 'Certificat de radiation',
    category: 'eleve',
    targetEntityType: 'student',
    defaultPrefix: 'RAD',
    parentRequestable: true,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: false,
    description: 'Atteste de la fin de scolarité ou du départ de l’élève.',
  },
  {
    code: 'releve_notes',
    label: 'Relevé de notes administratif',
    category: 'eleve',
    targetEntityType: 'student',
    defaultPrefix: 'REL',
    parentRequestable: true,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: false,
    description: 'Synthèse administrative des moyennes et notes validées de l’élève.',
  },
  {
    code: 'attestation_presence',
    label: 'Attestation de présence élève',
    category: 'eleve',
    targetEntityType: 'student',
    defaultPrefix: 'PRE',
    parentRequestable: true,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: false,
    description: 'Récapitulatif d’assiduité établi à partir des relevés de présence.',
  },
  {
    code: 'attestation_paiement',
    label: 'Attestation de paiement scolarité',
    category: 'eleve',
    targetEntityType: 'student',
    defaultPrefix: 'PAI',
    parentRequestable: true,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: false,
    description: 'Situation consolidée des frais facturés et encaissés pour l’élève.',
  },
  // DOCUMENTS ADMINISTRATIFS
  {
    code: 'courrier_officiel',
    label: 'Courrier officiel',
    category: 'administratif',
    targetEntityType: 'school',
    defaultPrefix: 'COR',
    parentRequestable: false,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: false,
    defaultVisibleToTeacher: false,
    description: 'Correspondance administrative à l’en-tête de l’établissement.',
  },
  {
    code: 'convocation_parents',
    label: 'Convocation des parents',
    category: 'administratif',
    targetEntityType: 'student',
    defaultPrefix: 'CNV',
    parentRequestable: false,
    teacherRequestable: false,
    teacherDraftAllowed: true,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: false,
    description: 'Convocation nominative adressée aux responsables légaux d’un élève.',
  },
  {
    code: 'autorisation_sortie',
    label: 'Autorisation de sortie',
    category: 'administratif',
    targetEntityType: 'student',
    defaultPrefix: 'AUT',
    parentRequestable: false,
    teacherRequestable: false,
    teacherDraftAllowed: true,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: true,
    description: 'Document d’autorisation pour sortie pédagogique ou exceptionnelle.',
  },
  {
    code: 'invitation_reunion',
    label: 'Invitation à une réunion',
    category: 'administratif',
    targetEntityType: 'parent_group',
    defaultPrefix: 'INV',
    parentRequestable: false,
    teacherRequestable: false,
    teacherDraftAllowed: true,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: true,
    description: 'Invitation formelle aux réunions parents-professeurs ou conseils.',
  },
  {
    code: 'note_information',
    label: 'Note d’information',
    category: 'administratif',
    targetEntityType: 'school',
    defaultPrefix: 'NOT',
    parentRequestable: false,
    teacherRequestable: false,
    teacherDraftAllowed: true,
    defaultVisibleToParent: true,
    defaultVisibleToTeacher: true,
    description: 'Note interne ou note d’information générale à diffuser.',
  },
  {
    code: 'attestation_personnalisee',
    label: 'Attestation personnalisée',
    category: 'administratif',
    targetEntityType: 'school',
    defaultPrefix: 'PER',
    parentRequestable: false,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: false,
    defaultVisibleToTeacher: false,
    description: 'Modèle libre configurable selon les besoins de l’établissement.',
  },
  // DOCUMENTS ENSEIGNANTS
  {
    code: 'attestation_travail',
    label: 'Attestation de travail',
    category: 'enseignant',
    targetEntityType: 'teacher',
    defaultPrefix: 'TRV',
    parentRequestable: false,
    teacherRequestable: true,
    teacherDraftAllowed: false,
    defaultVisibleToParent: false,
    defaultVisibleToTeacher: true,
    description: 'Atteste de l’activité d’enseignement au sein de l’établissement.',
  },
  {
    code: 'attestation_presence_enseignant',
    label: 'Attestation de présence enseignant',
    category: 'enseignant',
    targetEntityType: 'teacher',
    defaultPrefix: 'PRS',
    parentRequestable: false,
    teacherRequestable: true,
    teacherDraftAllowed: false,
    defaultVisibleToParent: false,
    defaultVisibleToTeacher: true,
    description: 'Atteste de la prise de poste ou présence effective de l’enseignant.',
  },
  {
    code: 'convocation_enseignant',
    label: 'Convocation enseignant',
    category: 'enseignant',
    targetEntityType: 'teacher',
    defaultPrefix: 'CVE',
    parentRequestable: false,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: false,
    defaultVisibleToTeacher: true,
    description: 'Convocation à une réunion pédagogique, conseil ou entretien.',
  },
  {
    code: 'courrier_administratif_enseignant',
    label: 'Courrier administratif enseignant',
    category: 'enseignant',
    targetEntityType: 'teacher',
    defaultPrefix: 'CAE',
    parentRequestable: false,
    teacherRequestable: false,
    teacherDraftAllowed: false,
    defaultVisibleToParent: false,
    defaultVisibleToTeacher: true,
    description: 'Notification ou courrier administratif adressé à un enseignant.',
  },
];

export const DYNAMIC_VARIABLES_HELP: Array<{
  key: string;
  label: string;
  scope: 'all' | 'student' | 'teacher' | 'finance' | 'pedagogy';
}> = [
  { key: 'nom_etablissement', label: 'Nom de l’établissement', scope: 'all' },
  { key: 'adresse_etablissement', label: 'Adresse de l’établissement', scope: 'all' },
  { key: 'ville_etablissement', label: 'Ville', scope: 'all' },
  { key: 'telephone_etablissement', label: 'Téléphone établissement', scope: 'all' },
  { key: 'email_etablissement', label: 'Email établissement', scope: 'all' },
  { key: 'annee_scolaire', label: 'Année scolaire', scope: 'all' },
  { key: 'date_document', label: 'Date du document', scope: 'all' },
  { key: 'nom_directeur', label: 'Nom du directeur / signataire', scope: 'all' },
  { key: 'titre_directeur', label: 'Fonction du signataire', scope: 'all' },
  { key: 'reference_document', label: 'Référence unique du document', scope: 'all' },
  { key: 'nom_eleve', label: 'Nom de l’élève', scope: 'student' },
  { key: 'prenom_eleve', label: 'Prénom de l’élève', scope: 'student' },
  { key: 'nom_complet_eleve', label: 'Nom complet de l’élève', scope: 'student' },
  { key: 'matricule', label: 'Matricule élève', scope: 'student' },
  { key: 'date_naissance', label: 'Date de naissance élève', scope: 'student' },
  { key: 'classe', label: 'Classe actuelle', scope: 'student' },
  { key: 'niveau', label: 'Niveau scolaire', scope: 'student' },
  { key: 'statut_inscription', label: 'Statut d’inscription', scope: 'student' },
  { key: 'responsable_legal', label: 'Responsable légal principal', scope: 'student' },
  { key: 'moyenne_generale', label: 'Moyenne générale validée', scope: 'pedagogy' },
  { key: 'synthese_notes', label: 'Synthèse des notes publiées', scope: 'pedagogy' },
  { key: 'jours_presence', label: 'Séances de présence enregistrées', scope: 'pedagogy' },
  { key: 'jours_absence', label: 'Absences enregistrées', scope: 'pedagogy' },
  { key: 'retards', label: 'Retards enregistrés', scope: 'pedagogy' },
  { key: 'total_facture', label: 'Total frais facturés', scope: 'finance' },
  { key: 'total_paye', label: 'Total réglé', scope: 'finance' },
  { key: 'reste_a_payer', label: 'Reste à payer', scope: 'finance' },
  { key: 'devise', label: 'Devise de l’établissement', scope: 'finance' },
  { key: 'nom_enseignant', label: 'Nom de l’enseignant', scope: 'teacher' },
  { key: 'prenom_enseignant', label: 'Prénom de l’enseignant', scope: 'teacher' },
  { key: 'nom_complet_enseignant', label: 'Nom complet de l’enseignant', scope: 'teacher' },
  { key: 'matricule_enseignant', label: 'Matricule enseignant', scope: 'teacher' },
  { key: 'specialite', label: 'Spécialité / matière', scope: 'teacher' },
  { key: 'classes_affectees', label: 'Classes affectées', scope: 'teacher' },
];

export interface DocumentMissingFieldWarning {
  variable: string;
  label: string;
  message: string;
}

export interface DocumentSettingsRecord {
  tenantId: string;
  referenceFormat: string;
  referencePrefixMap: Record<string, string>;
  headerLine: string;
  footerLine: string;
  directorName: string;
  directorTitle: string;
  stampLabel: string;
  showStampBlock: boolean;
  requireDirectionValidation: boolean;
  allowTeacherDrafts: boolean;
  allowParentRequests: boolean;
  retentionDays: number;
  disclaimerText: string;
  updatedByName: string | null;
  updatedAt: string;
}

const DEFAULT_TEMPLATE_BODIES: Record<
  string,
  { subject: string; body: string; header?: string }
> = {
  attestation_scolarite: {
    subject: 'Attestation de scolarité — {{nom_complet_eleve}}',
    body: [
      'La Direction de l’établissement {{nom_etablissement}} atteste par la présente que l’élève :',
      '',
      'Nom et prénom : {{nom_complet_eleve}}',
      'Matricule : {{matricule}}',
      'Date de naissance : {{date_naissance}}',
      'Classe / Niveau : {{classe}} ({{niveau}})',
      'Année scolaire : {{annee_scolaire}}',
      '',
      'est régulièrement inscrit(e) et poursuit sa scolarité au sein de notre établissement pour l’année scolaire en cours.',
      '',
      'La présente attestation est délivrée à la demande de l’intéressé(e) ou de son responsable légal ({{responsable_legal}}) pour servir et valoir ce que de droit.',
    ].join('\n'),
  },
  certificat_inscription: {
    subject: 'Certificat d’inscription — {{nom_complet_eleve}}',
    body: [
      'L’établissement {{nom_etablissement}} certifie que l’élève {{nom_complet_eleve}} (matricule {{matricule}}) est dûment inscrit(e) en classe de {{classe}} ({{niveau}}) pour l’année scolaire {{annee_scolaire}}.',
      '',
      'Statut administratif du dossier : {{statut_inscription}}.',
      'Responsable légal enregistré : {{responsable_legal}}.',
      '',
      'Fait à {{ville_etablissement}}, le {{date_document}}.',
    ].join('\n'),
  },
  certificat_reinscription: {
    subject: 'Certificat de réinscription — {{nom_complet_eleve}}',
    body: [
      'La Direction de {{nom_etablissement}} certifie la réinscription de l’élève {{nom_complet_eleve}} (matricule {{matricule}}) pour l’année scolaire {{annee_scolaire}} en classe de {{classe}} ({{niveau}}).',
      '',
      'Fait à {{ville_etablissement}}, le {{date_document}}.',
    ].join('\n'),
  },
  certificat_radiation: {
    subject: 'Certificat de radiation — {{nom_complet_eleve}}',
    body: [
      'La Direction de {{nom_etablissement}} certifie que l’élève {{nom_complet_eleve}}, né(e) le {{date_naissance}}, matricule {{matricule}}, inscrit(e) en classe de {{classe}} au titre de l’année scolaire {{annee_scolaire}}, a cessé de fréquenter l’établissement et a été radié(e) de nos effectifs à compter du {{date_document}}.',
      '',
      'Situation financière enregistrée : total payé {{total_paye}} {{devise}} sur {{total_facture}} {{devise}} (solde restant : {{reste_a_payer}} {{devise}}).',
      '',
      'Ce certificat est délivré au responsable légal ({{responsable_legal}}) pour toute démarche de transfert.',
    ].join('\n'),
  },
  releve_notes: {
    subject: 'Relevé de notes administratif — {{nom_complet_eleve}}',
    body: [
      'Établissement : {{nom_etablissement}}',
      'Élève : {{nom_complet_eleve}} (Matricule : {{matricule}}) — Classe : {{classe}}',
      'Année scolaire : {{annee_scolaire}}',
      '',
      'Moyenne générale constatée sur les bulletins validés : {{moyenne_generale}}',
      '',
      'Détail des évaluations et matières enregistrées :',
      '{{synthese_notes}}',
      '',
      'Fait à {{ville_etablissement}}, le {{date_document}}.',
    ].join('\n'),
  },
  attestation_presence: {
    subject: 'Attestation de présence élève — {{nom_complet_eleve}}',
    body: [
      'La Direction de {{nom_etablissement}} atteste de la fréquentation scolaire de l’élève {{nom_complet_eleve}} (matricule {{matricule}}), inscrit(e) en {{classe}} pour l’année {{annee_scolaire}}.',
      '',
      'Relevé enregistré dans le suivi d’assiduité :',
      '- Séances de présence relevées : {{jours_presence}}',
      '- Absences enregistrées : {{jours_absence}}',
      '- Retards enregistrés : {{retards}}',
      '',
      'Fait à {{ville_etablissement}}, le {{date_document}}.',
    ].join('\n'),
  },
  attestation_paiement: {
    subject: 'Attestation de paiement des frais de scolarité — {{nom_complet_eleve}}',
    body: [
      'La Direction administrative et financière de {{nom_etablissement}} atteste de la situation financière suivante pour l’élève {{nom_complet_eleve}} (matricule {{matricule}}), classe {{classe}}, année scolaire {{annee_scolaire}} :',
      '',
      '- Total des frais facturés : {{total_facture}} {{devise}}',
      '- Total des règlements encaissés : {{total_paye}} {{devise}}',
      '- Solde restant dû à ce jour : {{reste_a_payer}} {{devise}}',
      '',
      'Responsable légal : {{responsable_legal}}.',
      'Document établi le {{date_document}}.',
    ].join('\n'),
  },
  courrier_officiel: {
    subject: 'Courrier administratif — {{nom_etablissement}}',
    body: [
      'Objet : Communication officielle de l’établissement {{nom_etablissement}}',
      '',
      'Madame, Monsieur,',
      '',
      '[Saisir ici le contenu du courrier officiel après vérification des faits administratifs.]',
      '',
      'Nous vous prions d’agréer, Madame, Monsieur, l’expression de nos salutations distinguées.',
    ].join('\n'),
  },
  convocation_parents: {
    subject: 'Convocation des parents — {{nom_complet_eleve}} ({{classe}})',
    body: [
      'À l’attention de {{responsable_legal}}, responsable légal de l’élève {{nom_complet_eleve}} ({{classe}}).',
      '',
      'Nous vous prions de bien vouloir vous présenter à l’établissement {{nom_etablissement}} ({{adresse_etablissement}}) afin d’échanger au sujet de la scolarité de votre enfant.',
      '',
      'Merci de confirmer votre disponibilité auprès de l’administration au {{telephone_etablissement}} ou par retour via votre Portail Parents.',
    ].join('\n'),
  },
  autorisation_sortie: {
    subject: 'Autorisation de sortie scolaire — {{nom_complet_eleve}} ({{classe}})',
    body: [
      'L’établissement {{nom_etablissement}} informe les responsables légaux ({{responsable_legal}}) de l’élève {{nom_complet_eleve}} (classe {{classe}}) de l’organisation d’une sortie encadrée.',
      '',
      'Ce document récapitule les modalités d’encadrement et doit être complété/vérifié avant diffusion.',
      '',
      'Fait à {{ville_etablissement}}, le {{date_document}}.',
    ].join('\n'),
  },
  invitation_reunion: {
    subject: 'Invitation à une réunion — {{nom_etablissement}}',
    body: [
      'Chers parents et membres de la communauté éducative,',
      '',
      'La Direction de {{nom_etablissement}} a le plaisir de vous convier à une réunion d’information et d’échange pour l’année scolaire {{annee_scolaire}}.',
      '',
      'Lieu : {{adresse_etablissement}}, {{ville_etablissement}}.',
      'Contact administration : {{telephone_etablissement}} · {{email_etablissement}}.',
    ].join('\n'),
  },
  note_information: {
    subject: 'Note d’information — {{nom_etablissement}}',
    body: [
      'NOTE D’INFORMATION — {{annee_scolaire}}',
      '',
      'À l’attention des familles, enseignants et personnels de {{nom_etablissement}} :',
      '',
      '[Renseigner ou générer avec l’assistant IA le contenu de la note d’information.]',
      '',
      'Fait le {{date_document}}.',
    ].join('\n'),
  },
  attestation_personnalisee: {
    subject: 'Attestation — {{nom_etablissement}}',
    body: [
      'La Direction de {{nom_etablissement}} ({{adresse_etablissement}}, {{ville_etablissement}}) certifie les éléments suivants pour l’année scolaire {{annee_scolaire}} :',
      '',
      '[Compléter le texte de l’attestation personnalisée avant soumission à validation.]',
      '',
      'Fait le {{date_document}}.',
    ].join('\n'),
  },
  attestation_travail: {
    subject: 'Attestation de travail — {{nom_complet_enseignant}}',
    body: [
      'La Direction de l’établissement {{nom_etablissement}} atteste que :',
      '',
      'M./Mme : {{nom_complet_enseignant}}',
      'Matricule interne : {{matricule_enseignant}}',
      'Spécialité : {{specialite}}',
      'Classes / Affectations ({{annee_scolaire}}) : {{classes_affectees}}',
      '',
      'exerce au sein de notre établissement en qualité d’enseignant(e) pour l’année scolaire {{annee_scolaire}}.',
      '',
      'La présente attestation est délivrée à l’intéressé(e) pour servir et valoir ce que de droit.',
    ].join('\n'),
  },
  attestation_presence_enseignant: {
    subject: 'Attestation de présence — {{nom_complet_enseignant}}',
    body: [
      'La Direction de {{nom_etablissement}} atteste que M./Mme {{nom_complet_enseignant}} (matricule {{matricule_enseignant}}, spécialité {{specialite}}) assure effectivement ses fonctions pédagogiques au sein de l’établissement pour l’année scolaire {{annee_scolaire}}.',
      '',
      'Classes suivies : {{classes_affectees}}.',
      'Fait à {{ville_etablissement}}, le {{date_document}}.',
    ].join('\n'),
  },
  convocation_enseignant: {
    subject: 'Convocation — {{nom_complet_enseignant}}',
    body: [
      'M./Mme {{nom_complet_enseignant}} ({{specialite}}, matricule {{matricule_enseignant}}),',
      '',
      'Vous êtes convié(e) à une rencontre administrative / conseil pédagogique organisé par la Direction de {{nom_etablissement}}.',
      '',
      'Merci de confirmer votre présence auprès de l’administration ({{email_etablissement}}).',
    ].join('\n'),
  },
  courrier_administratif_enseignant: {
    subject: 'Courrier administratif — {{nom_complet_enseignant}}',
    body: [
      'À l’attention de M./Mme {{nom_complet_enseignant}} ({{specialite}}).',
      '',
      '[Saisir le contenu du courrier administratif destiné à l’enseignant(e).]',
      '',
      'Cordialement,\n{{nom_directeur}} — {{titre_directeur}}',
    ].join('\n'),
  },
};

export function getDocumentTypeDefinition(code: string): DocumentTypeDefinition | undefined {
  return DOCUMENT_TYPES_CATALOG.find((d) => d.code === code);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class DocumentsEngine {
  private readonly db: DatabaseSync;
  private readonly saasEngine: SaasEngine;
  private readonly schoolEngine: SchoolEngine;
  private readonly emailService: TransactionalEmailService;

  constructor(
    db: DatabaseSync,
    saasEngine: SaasEngine,
    schoolEngine: SchoolEngine,
    emailService: TransactionalEmailService
  ) {
    this.db = db;
    this.saasEngine = saasEngine;
    this.schoolEngine = schoolEngine;
    this.emailService = emailService;
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const res = fn();
      this.db.exec('COMMIT');
      return res;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }
  }

  requireStaffContext(
    session: AuthenticatedSession,
    allowedRoles: SchoolRole[] = ['direction', 'administration']
  ): SchoolActorContext {
    return this.schoolEngine.requireContext(session, {
      allowedRoles,
      requiredFeature: 'documents_management',
    });
  }

  requirePortalContext(
    session: AuthenticatedSession,
    requiredRole: 'parent' | 'enseignant'
  ): SchoolActorContext {
    const portalFeature = requiredRole === 'parent' ? 'parents_portal' : 'teachers_portal';
    const base = this.saasEngine.requireSchoolFeature(session, portalFeature);
    if (!base.entitlements.planModules.includes('documents_management')) {
      throw new SaasError(
        403,
        'FEATURE_NOT_IN_PLAN',
        `La gestion documentaire n’est pas incluse dans la formule ${base.subscription.planName}.`
      );
    }
    const role = (base.user.schoolRole || 'direction') as SchoolRole;
    if (role !== requiredRole) {
      throw new SaasError(403, 'FORBIDDEN_ROLE', 'Rôle non autorisé pour cet espace.');
    }
    return {
      userId: base.user.id,
      email: base.user.email,
      fullName: base.user.fullName,
      schoolRole: role,
      teacherId: base.user.teacherId || null,
      tenantId: base.school.tenantId,
      schoolId: base.school.id,
      schoolName: base.school.name,
      allowedFeatures: base.allowedFeatures,
    };
  }

  // =========================================================================
  // 1. PARAMÈTRES & MODÈLES PAR DÉFAUT (PAR ÉTABLISSEMENT)
  // =========================================================================

  getDocumentSettings(ctx: SchoolActorContext): DocumentSettingsRecord {
    const schoolSettings = this.schoolEngine.getSettings(ctx);
    const row = this.db
      .prepare(`SELECT * FROM document_settings WHERE tenant_id = ?`)
      .get(ctx.tenantId) as Record<string, unknown> | undefined;

    const defaultPrefixMap: Record<string, string> = {};
    for (const def of DOCUMENT_TYPES_CATALOG) {
      defaultPrefixMap[def.code] = def.defaultPrefix;
    }

    if (!row) {
      return {
        tenantId: ctx.tenantId,
        referenceFormat: '{PREFIX}-{YEAR}-{SEQ}',
        referencePrefixMap: defaultPrefixMap,
        headerLine: `${schoolSettings.name}${schoolSettings.city ? ` — ${schoolSettings.city}` : ''}`,
        footerLine: [schoolSettings.address, schoolSettings.phone, schoolSettings.contactEmail]
          .filter(Boolean)
          .join(' · '),
        directorName: schoolSettings.adminManagerName || '',
        directorTitle: 'La Direction',
        stampLabel: 'Cachet de l’établissement',
        showStampBlock: true,
        requireDirectionValidation: true,
        allowTeacherDrafts: true,
        allowParentRequests: true,
        retentionDays: 1825,
        disclaimerText:
          'Modèle configurable établi par l’établissement — Traçabilité documentaire EduSmart AI.',
        updatedByName: null,
        updatedAt: new Date().toISOString(),
      };
    }

    let parsedPrefixMap: Record<string, string> = { ...defaultPrefixMap };
    try {
      const rawMap = JSON.parse(String(row.reference_prefix_map_json || '{}')) as Record<
        string,
        string
      >;
      parsedPrefixMap = { ...defaultPrefixMap, ...rawMap };
    } catch {
      // keep defaults
    }

    return {
      tenantId: ctx.tenantId,
      referenceFormat: String(row.reference_format || '{PREFIX}-{YEAR}-{SEQ}'),
      referencePrefixMap: parsedPrefixMap,
      headerLine: String(row.header_line || ''),
      footerLine: String(row.footer_line || ''),
      directorName: String(row.director_name || schoolSettings.adminManagerName || ''),
      directorTitle: String(row.director_title || 'La Direction'),
      stampLabel: String(row.stamp_label || 'Cachet de l’établissement'),
      showStampBlock: Number(row.show_stamp_block) === 1,
      requireDirectionValidation: Number(row.require_direction_validation) === 1,
      allowTeacherDrafts: Number(row.allow_teacher_drafts) === 1,
      allowParentRequests: Number(row.allow_parent_requests) === 1,
      retentionDays: Math.max(90, Math.min(36500, Number(row.retention_days) || 1825)),
      disclaimerText: String(
        row.disclaimer_text ||
          'Modèle configurable établi par l’établissement — Traçabilité documentaire EduSmart AI.'
      ),
      updatedByName: row.updated_by_name ? String(row.updated_by_name) : null,
      updatedAt: String(row.updated_at),
    };
  }

  updateDocumentSettings(ctx: SchoolActorContext, input: Record<string, unknown>): DocumentSettingsRecord {
    if (ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'DIRECTION_ONLY',
        'Seule la Direction peut modifier les paramètres documentaires.'
      );
    }

    const current = this.getDocumentSettings(ctx);
    const nowIso = new Date().toISOString();

    const referenceFormat =
      normalizeText(input.referenceFormat, 40) || current.referenceFormat || '{PREFIX}-{YEAR}-{SEQ}';
    if (!referenceFormat.includes('{SEQ}')) {
      throw new SaasError(
        400,
        'INVALID_REFERENCE_FORMAT',
        'Le format de numérotation doit inclure le compteur {SEQ}.'
      );
    }

    const nextPrefixMap = { ...current.referencePrefixMap };
    if (input.referencePrefixMap && typeof input.referencePrefixMap === 'object') {
      for (const [k, v] of Object.entries(input.referencePrefixMap as Record<string, unknown>)) {
        if (getDocumentTypeDefinition(k) && typeof v === 'string') {
          const cleanPrefix = v
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 6);
          if (cleanPrefix.length >= 2) {
            nextPrefixMap[k] = cleanPrefix;
          }
        }
      }
    }

    const headerLine =
      input.headerLine !== undefined ? normalizeText(input.headerLine, 220) : current.headerLine;
    const footerLine =
      input.footerLine !== undefined ? normalizeText(input.footerLine, 220) : current.footerLine;
    const directorName =
      input.directorName !== undefined
        ? normalizeText(input.directorName, 120)
        : current.directorName;
    const directorTitle =
      input.directorTitle !== undefined
        ? normalizeText(input.directorTitle, 100) || 'La Direction'
        : current.directorTitle;
    const stampLabel =
      input.stampLabel !== undefined ? normalizeText(input.stampLabel, 120) : current.stampLabel;
    const disclaimerText =
      input.disclaimerText !== undefined
        ? normalizeText(input.disclaimerText, 240)
        : current.disclaimerText;

    const showStampBlock =
      typeof input.showStampBlock === 'boolean' ? input.showStampBlock : current.showStampBlock;
    const requireDirectionValidation =
      typeof input.requireDirectionValidation === 'boolean'
        ? input.requireDirectionValidation
        : current.requireDirectionValidation;
    const allowTeacherDrafts =
      typeof input.allowTeacherDrafts === 'boolean'
        ? input.allowTeacherDrafts
        : current.allowTeacherDrafts;
    const allowParentRequests =
      typeof input.allowParentRequests === 'boolean'
        ? input.allowParentRequests
        : current.allowParentRequests;
    const retentionDays =
      input.retentionDays !== undefined
        ? Math.max(90, Math.min(36500, Math.round(Number(input.retentionDays) || 1825)))
        : current.retentionDays;

    this.db
      .prepare(
        `INSERT INTO document_settings (
          tenant_id, reference_format, reference_prefix_map_json, header_line, footer_line,
          director_name, director_title, stamp_label, show_stamp_block,
          require_direction_validation, allow_teacher_drafts, allow_parent_requests,
          retention_days, disclaimer_text, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id) DO UPDATE SET
          reference_format = excluded.reference_format,
          reference_prefix_map_json = excluded.reference_prefix_map_json,
          header_line = excluded.header_line,
          footer_line = excluded.footer_line,
          director_name = excluded.director_name,
          director_title = excluded.director_title,
          stamp_label = excluded.stamp_label,
          show_stamp_block = excluded.show_stamp_block,
          require_direction_validation = excluded.require_direction_validation,
          allow_teacher_drafts = excluded.allow_teacher_drafts,
          allow_parent_requests = excluded.allow_parent_requests,
          retention_days = excluded.retention_days,
          disclaimer_text = excluded.disclaimer_text,
          updated_by_name = excluded.updated_by_name,
          updated_at = excluded.updated_at`
      )
      .run(
        ctx.tenantId,
        referenceFormat,
        JSON.stringify(nextPrefixMap),
        headerLine,
        footerLine,
        directorName,
        directorTitle,
        stampLabel,
        showStampBlock ? 1 : 0,
        requireDirectionValidation ? 1 : 0,
        allowTeacherDrafts ? 1 : 0,
        allowParentRequests ? 1 : 0,
        retentionDays,
        disclaimerText,
        ctx.fullName,
        nowIso
      );

    this.recordDocumentAudit(ctx, {
      action: 'SETTINGS_UPDATED',
      details: `Mise à jour des paramètres documentaires (conservation ${retentionDays} j)`,
    });

    return this.getDocumentSettings(ctx);
  }

  ensureDefaultTemplates(ctx: SchoolActorContext): void {
    const existingCountRow = this.db
      .prepare(`SELECT COUNT(*) AS c FROM document_templates WHERE tenant_id = ?`)
      .get(ctx.tenantId) as { c: number };
    if ((existingCountRow?.c || 0) > 0) return;

    const nowIso = new Date().toISOString();
    const docSettings = this.getDocumentSettings(ctx);
    const ins = this.db.prepare(
      `INSERT OR IGNORE INTO document_templates (
        id, tenant_id, code, name, document_type, category, description,
        subject_template, header_text, body_template, footer_text,
        language, layout_style, show_logo, show_signature_block,
        signature_label, signatory_name, stamp_label, show_stamp_placeholder,
        is_default, is_system, status, created_by_user_id, created_by_name, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'fr', 'institutionnel', 1, 1, 'Signature autorisée', ?, ?, 1, 1, 1, 'active', ?, ?, ?, ?)`
    );

    this.runInTransaction(() => {
      for (const def of DOCUMENT_TYPES_CATALOG) {
        const tplBody = DEFAULT_TEMPLATE_BODIES[def.code];
        if (!tplBody) continue;
        ins.run(
          generateId('dtpl'),
          ctx.tenantId,
          `TPL_${def.code.toUpperCase()}`,
          `${def.label} (Modèle standard)`,
          def.code,
          def.category,
          def.description,
          tplBody.subject,
          docSettings.headerLine || null,
          tplBody.body,
          docSettings.footerLine || null,
          docSettings.directorName || null,
          docSettings.stampLabel || 'Cachet de l’établissement',
          ctx.userId,
          'Système EduSmart AI',
          nowIso,
          nowIso
        );
      }
    });
  }

  listTemplates(
    ctx: SchoolActorContext,
    filters: { category?: string; documentType?: string; includeArchived?: boolean } = {}
  ) {
    this.ensureDefaultTemplates(ctx);

    const where = [`tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];
    if (!filters.includeArchived) {
      where.push(`status = 'active'`);
    }
    if (filters.category && filters.category !== 'all') {
      where.push(`category = ?`);
      params.push(filters.category);
    }
    if (filters.documentType && filters.documentType !== 'all') {
      where.push(`document_type = ?`);
      params.push(filters.documentType);
    }

    return this.db
      .prepare(
        `SELECT * FROM document_templates
         WHERE ${where.join(' AND ')}
         ORDER BY category ASC, document_type ASC, is_default DESC, name ASC`
      )
      .all(...params);
  }

  createTemplate(ctx: SchoolActorContext, input: Record<string, unknown>) {
    if (ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'DIRECTION_ONLY',
        'Seule la Direction peut créer des modèles de documents.'
      );
    }
    this.ensureDefaultTemplates(ctx);

    const documentType = String(input.documentType || '').trim();
    const def = getDocumentTypeDefinition(documentType);
    if (!def) {
      throw new SaasError(400, 'INVALID_DOCUMENT_TYPE', 'Type de document inconnu.');
    }

    const name = normalizeText(input.name, 140);
    const subjectTemplate = normalizeText(input.subjectTemplate, 200) || def.label;
    const bodyTemplate = String(input.bodyTemplate || '').trim().slice(0, 12000);
    if (!name || bodyTemplate.length < 10) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Nom du modèle et contenu du modèle (minimum 10 caractères) requis.'
      );
    }

    const code =
      normalizeText(input.code, 40)
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '_') || `TPL_${def.defaultPrefix}_${Date.now().toString(36).toUpperCase()}`;
    const language = (['fr', 'ar', 'fr_ar'].includes(String(input.language))
      ? String(input.language)
      : 'fr') as DocumentLanguage;
    const layoutStyle = (['institutionnel', 'sobre', 'bilingue'].includes(String(input.layoutStyle))
      ? String(input.layoutStyle)
      : 'institutionnel') as DocumentLayoutStyle;

    const isDefault = Boolean(input.isDefault);
    const nowIso = new Date().toISOString();
    const id = generateId('dtpl');

    this.runInTransaction(() => {
      const dup = this.db
        .prepare(`SELECT id FROM document_templates WHERE tenant_id = ? AND code = ?`)
        .get(ctx.tenantId, code);
      if (dup) {
        throw new SaasError(409, 'DUPLICATE_TEMPLATE_CODE', 'Ce code modèle existe déjà.');
      }

      if (isDefault) {
        this.db
          .prepare(
            `UPDATE document_templates SET is_default = 0, updated_at = ?
             WHERE tenant_id = ? AND document_type = ?`
          )
          .run(nowIso, ctx.tenantId, documentType);
      }

      this.db
        .prepare(
          `INSERT INTO document_templates (
            id, tenant_id, code, name, document_type, category, description,
            subject_template, header_text, body_template, footer_text,
            language, layout_style, show_logo, show_signature_block,
            signature_label, signatory_name, stamp_label, show_stamp_placeholder,
            is_default, is_system, status, created_by_user_id, created_by_name, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?, ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          code,
          name,
          documentType,
          def.category,
          normalizeText(input.description, 250) || null,
          subjectTemplate,
          normalizeText(input.headerText, 240) || null,
          bodyTemplate,
          normalizeText(input.footerText, 240) || null,
          language,
          layoutStyle,
          input.showLogo === false ? 0 : 1,
          input.showSignatureBlock === false ? 0 : 1,
          normalizeText(input.signatureLabel, 100) || 'Signature autorisée',
          normalizeText(input.signatoryName, 120) || null,
          normalizeText(input.stampLabel, 120) || null,
          input.showStampPlaceholder === false ? 0 : 1,
          isDefault ? 1 : 0,
          ctx.userId,
          ctx.fullName,
          nowIso,
          nowIso
        );

      this.recordDocumentAudit(ctx, {
        templateId: id,
        action: 'TEMPLATE_CREATED',
        details: `Création du modèle « ${name} » (${def.label})`,
      });
    });

    return this.db.prepare(`SELECT * FROM document_templates WHERE id = ?`).get(id);
  }

  updateTemplate(ctx: SchoolActorContext, templateId: string, input: Record<string, unknown>) {
    if (ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'DIRECTION_ONLY',
        'Seule la Direction peut modifier les modèles de documents.'
      );
    }

    const existing = this.db
      .prepare(`SELECT * FROM document_templates WHERE id = ? AND tenant_id = ?`)
      .get(templateId, ctx.tenantId) as Record<string, unknown> | undefined;
    if (!existing) {
      throw new SaasError(404, 'TEMPLATE_NOT_FOUND', 'Modèle introuvable.');
    }

    const nowIso = new Date().toISOString();
    const name =
      input.name !== undefined ? normalizeText(input.name, 140) : String(existing.name);
    const bodyTemplate =
      input.bodyTemplate !== undefined
        ? String(input.bodyTemplate || '').trim().slice(0, 12000)
        : String(existing.body_template);
    if (!name || bodyTemplate.length < 10) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom ou corps du modèle invalide.');
    }

    const subjectTemplate =
      input.subjectTemplate !== undefined
        ? normalizeText(input.subjectTemplate, 200) || String(existing.subject_template)
        : String(existing.subject_template);
    const language = (['fr', 'ar', 'fr_ar'].includes(String(input.language))
      ? String(input.language)
      : String(existing.language)) as DocumentLanguage;
    const layoutStyle = (['institutionnel', 'sobre', 'bilingue'].includes(String(input.layoutStyle))
      ? String(input.layoutStyle)
      : String(existing.layout_style)) as DocumentLayoutStyle;

    const isDefault =
      typeof input.isDefault === 'boolean'
        ? input.isDefault
        : Number(existing.is_default) === 1;
    const status =
      input.status === 'archived' || input.status === 'active'
        ? String(input.status)
        : String(existing.status);

    this.runInTransaction(() => {
      if (isDefault) {
        this.db
          .prepare(
            `UPDATE document_templates SET is_default = 0, updated_at = ?
             WHERE tenant_id = ? AND document_type = ? AND id != ?`
          )
          .run(nowIso, ctx.tenantId, String(existing.document_type), templateId);
      }

      this.db
        .prepare(
          `UPDATE document_templates
           SET name = ?, description = ?, subject_template = ?, header_text = ?, body_template = ?,
               footer_text = ?, language = ?, layout_style = ?, show_logo = ?, show_signature_block = ?,
               signature_label = ?, signatory_name = ?, stamp_label = ?, show_stamp_placeholder = ?,
               is_default = ?, status = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          name,
          input.description !== undefined
            ? normalizeText(input.description, 250) || null
            : (existing.description as string | null),
          subjectTemplate,
          input.headerText !== undefined
            ? normalizeText(input.headerText, 240) || null
            : (existing.header_text as string | null),
          bodyTemplate,
          input.footerText !== undefined
            ? normalizeText(input.footerText, 240) || null
            : (existing.footer_text as string | null),
          language,
          layoutStyle,
          typeof input.showLogo === 'boolean'
            ? input.showLogo
              ? 1
              : 0
            : Number(existing.show_logo),
          typeof input.showSignatureBlock === 'boolean'
            ? input.showSignatureBlock
              ? 1
              : 0
            : Number(existing.show_signature_block),
          input.signatureLabel !== undefined
            ? normalizeText(input.signatureLabel, 100) || 'Signature autorisée'
            : (existing.signature_label as string | null),
          input.signatoryName !== undefined
            ? normalizeText(input.signatoryName, 120) || null
            : (existing.signatory_name as string | null),
          input.stampLabel !== undefined
            ? normalizeText(input.stampLabel, 120) || null
            : (existing.stamp_label as string | null),
          typeof input.showStampPlaceholder === 'boolean'
            ? input.showStampPlaceholder
              ? 1
              : 0
            : Number(existing.show_stamp_placeholder),
          isDefault ? 1 : 0,
          status,
          nowIso,
          templateId,
          ctx.tenantId
        );

      this.recordDocumentAudit(ctx, {
        templateId,
        action: status === 'archived' && existing.status !== 'archived' ? 'TEMPLATE_ARCHIVED' : 'TEMPLATE_UPDATED',
        details: `Mise à jour du modèle « ${name} »`,
      });
    });

    return this.db.prepare(`SELECT * FROM document_templates WHERE id = ?`).get(templateId);
  }

  duplicateTemplate(ctx: SchoolActorContext, templateId: string) {
    if (ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'DIRECTION_ONLY',
        'Seule la Direction peut dupliquer un modèle de document.'
      );
    }

    const src = this.db
      .prepare(`SELECT * FROM document_templates WHERE id = ? AND tenant_id = ?`)
      .get(templateId, ctx.tenantId) as Record<string, unknown> | undefined;
    if (!src) throw new SaasError(404, 'TEMPLATE_NOT_FOUND', 'Modèle introuvable.');

    const nowIso = new Date().toISOString();
    const id = generateId('dtpl');
    const code = `${String(src.code)}_COPY_${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const copyName = `${String(src.name)} (Copie)`;

    this.db
      .prepare(
        `INSERT INTO document_templates (
          id, tenant_id, code, name, document_type, category, description,
          subject_template, header_text, body_template, footer_text,
          language, layout_style, show_logo, show_signature_block,
          signature_label, signatory_name, stamp_label, show_stamp_placeholder,
          is_default, is_system, status, created_by_user_id, created_by_name, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'active', ?, ?, ?, ?)`
      )
      .run(
        id,
        ctx.tenantId,
        code,
        copyName,
        String(src.document_type),
        String(src.category),
        src.description as string | null,
        String(src.subject_template),
        src.header_text as string | null,
        String(src.body_template),
        src.footer_text as string | null,
        String(src.language),
        String(src.layout_style),
        Number(src.show_logo),
        Number(src.show_signature_block),
        src.signature_label as string | null,
        src.signatory_name as string | null,
        src.stamp_label as string | null,
        Number(src.show_stamp_placeholder),
        ctx.userId,
        ctx.fullName,
        nowIso,
        nowIso
      );

    this.recordDocumentAudit(ctx, {
      templateId: id,
      action: 'TEMPLATE_DUPLICATED',
      details: `Duplication de « ${String(src.name)} » vers « ${copyName} »`,
    });

    return this.db.prepare(`SELECT * FROM document_templates WHERE id = ?`).get(id);
  }

  setDefaultTemplate(ctx: SchoolActorContext, templateId: string) {
    if (ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'DIRECTION_ONLY',
        'Seule la Direction peut définir un modèle par défaut.'
      );
    }

    const tpl = this.db
      .prepare(`SELECT * FROM document_templates WHERE id = ? AND tenant_id = ?`)
      .get(templateId, ctx.tenantId) as { id: string; document_type: string; name: string } | undefined;
    if (!tpl) throw new SaasError(404, 'TEMPLATE_NOT_FOUND', 'Modèle introuvable.');

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE document_templates SET is_default = 0, updated_at = ?
           WHERE tenant_id = ? AND document_type = ?`
        )
        .run(nowIso, ctx.tenantId, tpl.document_type);
      this.db
        .prepare(
          `UPDATE document_templates SET is_default = 1, status = 'active', updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(nowIso, templateId, ctx.tenantId);

      this.recordDocumentAudit(ctx, {
        templateId,
        action: 'TEMPLATE_SET_DEFAULT',
        details: `Modèle « ${tpl.name} » défini par défaut`,
      });
    });

    return this.db.prepare(`SELECT * FROM document_templates WHERE id = ?`).get(templateId);
  }

  // =========================================================================
  // 2. RÉSOLUTION DES DONNÉES RÉELLES & VARIABLES DYNAMIQUES
  // =========================================================================

  resolveDocumentContext(
    ctx: SchoolActorContext,
    input: {
      documentType: string;
      templateId?: string | null;
      studentId?: string | null;
      teacherId?: string | null;
      academicYearId?: string | null;
      customVariables?: Record<string, string>;
      referenceCode?: string;
    }
  ) {
    this.ensureDefaultTemplates(ctx);
    const def = getDocumentTypeDefinition(input.documentType);
    if (!def) {
      throw new SaasError(400, 'INVALID_DOCUMENT_TYPE', 'Type de document inconnu.');
    }

    const schoolSettings = this.schoolEngine.getSettings(ctx);
    const docSettings = this.getDocumentSettings(ctx);

    let template: Record<string, unknown> | undefined;
    if (input.templateId) {
      template = this.db
        .prepare(`SELECT * FROM document_templates WHERE id = ? AND tenant_id = ?`)
        .get(input.templateId, ctx.tenantId) as Record<string, unknown> | undefined;
      if (!template) {
        throw new SaasError(404, 'TEMPLATE_NOT_FOUND', 'Modèle sélectionné introuvable.');
      }
    } else {
      template = this.db
        .prepare(
          `SELECT * FROM document_templates
           WHERE tenant_id = ? AND document_type = ? AND status = 'active'
           ORDER BY is_default DESC, created_at ASC LIMIT 1`
        )
        .get(ctx.tenantId, def.code) as Record<string, unknown> | undefined;
    }

    // Année scolaire active ou demandée
    let yearRow:
      | { id: string; name: string; start_date: string; end_date: string; status: string }
      | undefined;
    if (input.academicYearId && input.academicYearId !== 'all') {
      yearRow = this.db
        .prepare(
          `SELECT id, name, start_date, end_date, status FROM academic_years WHERE id = ? AND tenant_id = ?`
        )
        .get(input.academicYearId, ctx.tenantId) as typeof yearRow;
    } else {
      yearRow = this.db
        .prepare(
          `SELECT id, name, start_date, end_date, status FROM academic_years
           WHERE tenant_id = ?
           ORDER BY CASE WHEN status = 'active' THEN 0 WHEN status = 'draft' THEN 1 ELSE 2 END, start_date DESC LIMIT 1`
        )
        .get(ctx.tenantId) as typeof yearRow;
    }

    const values: Record<string, string> = {
      nom_etablissement: schoolSettings.name || '',
      adresse_etablissement: schoolSettings.address || '',
      ville_etablissement: schoolSettings.city || '',
      telephone_etablissement: schoolSettings.phone || '',
      email_etablissement: schoolSettings.contactEmail || '',
      annee_scolaire: yearRow?.name || '',
      date_document: new Date().toLocaleDateString('fr-FR'),
      nom_directeur: docSettings.directorName || schoolSettings.adminManagerName || '',
      titre_directeur: docSettings.directorTitle || 'La Direction',
      reference_document: input.referenceCode || 'À attribuer',
      devise: schoolSettings.currency || 'MAD',
    };

    let beneficiaryName = schoolSettings.name;
    let resolvedClassId: string | null = null;
    let resolvedClassName: string | null = null;
    let targetStudentId: string | null = null;
    let targetTeacherId: string | null = null;

    if (input.studentId) {
      const stu = this.db
        .prepare(`SELECT * FROM students WHERE id = ? AND tenant_id = ?`)
        .get(input.studentId, ctx.tenantId) as
        | {
            id: string;
            student_code: string;
            first_name: string;
            last_name: string;
            birth_date: string | null;
            status: string;
          }
        | undefined;
      if (!stu) {
        throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable dans cet établissement.');
      }
      targetStudentId = stu.id;
      beneficiaryName = `${stu.last_name.toUpperCase()} ${stu.first_name}`;

      const enroll = this.db
        .prepare(
          `SELECT e.class_id, e.status, e.enrollment_type, c.name AS class_name, c.level AS class_level,
                  ay.id AS year_id, ay.name AS year_name
           FROM enrollments e
           JOIN classes c ON c.id = e.class_id
           JOIN academic_years ay ON ay.id = e.academic_year_id
           WHERE e.tenant_id = ? AND e.student_id = ? ${yearRow ? 'AND e.academic_year_id = ?' : ''}
             AND e.status != 'annulee'
           ORDER BY CASE WHEN e.status = 'confirmee' THEN 0 ELSE 1 END, e.updated_at DESC LIMIT 1`
        )
        .get(...(yearRow ? [ctx.tenantId, stu.id, yearRow.id] : [ctx.tenantId, stu.id])) as
        | {
            class_id: string;
            status: string;
            enrollment_type: string;
            class_name: string;
            class_level: string;
            year_id: string;
            year_name: string;
          }
        | undefined;

      if (enroll) {
        resolvedClassId = enroll.class_id;
        resolvedClassName = enroll.class_name;
        if (!values.annee_scolaire) values.annee_scolaire = enroll.year_name;
      }

      const guardian = this.db
        .prepare(
          `SELECT full_name, relationship FROM guardians
           WHERE tenant_id = ? AND student_id = ?
           ORDER BY is_primary DESC, created_at ASC LIMIT 1`
        )
        .get(ctx.tenantId, stu.id) as { full_name: string; relationship: string } | undefined;

      const enrollStatusLabel: Record<string, string> = {
        confirmee: 'Confirmée',
        en_attente: 'En attente',
        brouillon: 'Brouillon',
        annulee: 'Annulée',
      };

      values.nom_eleve = stu.last_name.toUpperCase();
      values.prenom_eleve = stu.first_name;
      values.nom_complet_eleve = `${stu.first_name} ${stu.last_name.toUpperCase()}`;
      values.matricule = stu.student_code;
      values.date_naissance = stu.birth_date || '';
      values.classe = enroll?.class_name || '';
      values.niveau = enroll?.class_level || '';
      values.statut_inscription = enroll
        ? enrollStatusLabel[enroll.status] || enroll.status
        : '';
      values.responsable_legal = guardian
        ? `${guardian.full_name} (${guardian.relationship})`
        : '';

      // Assiduité réelle
      const attRow = this.db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_cnt,
             SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_cnt,
             SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) AS late_cnt
           FROM attendance_records
           WHERE tenant_id = ? AND student_id = ? ${yearRow ? 'AND academic_year_id = ?' : ''}`
        )
        .get(...(yearRow ? [ctx.tenantId, stu.id, yearRow.id] : [ctx.tenantId, stu.id])) as
        | { present_cnt: number | null; absent_cnt: number | null; late_cnt: number | null }
        | undefined;

      values.jours_presence = String(Number(attRow?.present_cnt || 0));
      values.jours_absence = String(Number(attRow?.absent_cnt || 0));
      values.retards = String(Number(attRow?.late_cnt || 0));

      // Moyennes & relevé de notes réel (bulletins validés ou notes publiées)
      const rcRow = this.db
        .prepare(
          `SELECT rc.id, rc.general_average, t.name AS term_name
           FROM report_cards rc
           JOIN terms t ON t.id = rc.term_id
           WHERE rc.tenant_id = ? AND rc.student_id = ? ${yearRow ? 'AND rc.academic_year_id = ?' : ''}
             AND rc.status IN ('validated', 'archived')
           ORDER BY t.order_index DESC LIMIT 1`
        )
        .get(...(yearRow ? [ctx.tenantId, stu.id, yearRow.id] : [ctx.tenantId, stu.id])) as
        | { id: string; general_average: number | null; term_name: string }
        | undefined;

      if (rcRow) {
        values.moyenne_generale =
          rcRow.general_average !== null
            ? `${Number(rcRow.general_average).toFixed(2)} / 20 (${rcRow.term_name})`
            : '';
        const rcItems = this.db
          .prepare(
            `SELECT s.name AS subject_name, rci.student_average, rci.coefficient
             FROM report_card_items rci
             JOIN subjects s ON s.id = rci.subject_id
             WHERE rci.tenant_id = ? AND rci.report_card_id = ?
             ORDER BY s.name ASC`
          )
          .all(ctx.tenantId, rcRow.id) as Array<{
          subject_name: string;
          student_average: number | null;
          coefficient: number;
        }>;
        values.synthese_notes =
          rcItems.length > 0
            ? rcItems
                .map(
                  (i) =>
                    `- ${i.subject_name} (coeff ${i.coefficient}) : ${
                      i.student_average !== null ? `${Number(i.student_average).toFixed(2)}/20` : 'N/E'
                    }`
                )
                .join('\n')
            : '';
      } else {
        const gradeRows = this.db
          .prepare(
            `SELECT s.name AS subject_name, a.title, g.score, a.max_scale
             FROM grades g
             JOIN assessments a ON a.id = g.assessment_id
             JOIN subjects s ON s.id = a.subject_id
             WHERE g.tenant_id = ? AND g.student_id = ?
               ${yearRow ? 'AND a.academic_year_id = ?' : ''}
               AND a.status IN ('publiee', 'cloturee')
               AND g.status_flag = 'graded' AND g.score IS NOT NULL
             ORDER BY a.assessment_date DESC LIMIT 15`
          )
          .all(...(yearRow ? [ctx.tenantId, stu.id, yearRow.id] : [ctx.tenantId, stu.id])) as Array<{
          subject_name: string;
          title: string;
          score: number;
          max_scale: number;
        }>;
        values.moyenne_generale = '';
        values.synthese_notes =
          gradeRows.length > 0
            ? gradeRows
                .map((g) => `- ${g.subject_name} (${g.title}) : ${g.score}/${g.max_scale}`)
                .join('\n')
            : '';
      }

      // Situation financière réelle
      const finRow = this.db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN status != 'cancelled' THEN net_amount ELSE 0 END), 0) AS total_billed,
             COALESCE(SUM(CASE WHEN status != 'cancelled' THEN paid_amount ELSE 0 END), 0) AS total_paid
           FROM student_charges
           WHERE tenant_id = ? AND student_id = ? ${yearRow ? 'AND academic_year_id = ?' : ''}`
        )
        .get(...(yearRow ? [ctx.tenantId, stu.id, yearRow.id] : [ctx.tenantId, stu.id])) as
        | { total_billed: number; total_paid: number }
        | undefined;
      const billed = Math.round(Number(finRow?.total_billed || 0) * 100) / 100;
      const paid = Math.round(Number(finRow?.total_paid || 0) * 100) / 100;
      const remaining = Math.max(0, Math.round((billed - paid) * 100) / 100);
      values.total_facture = billed.toFixed(2);
      values.total_paye = paid.toFixed(2);
      values.reste_a_payer = remaining.toFixed(2);
    }

    if (input.teacherId) {
      const tch = this.db
        .prepare(`SELECT * FROM teachers WHERE id = ? AND tenant_id = ?`)
        .get(input.teacherId, ctx.tenantId) as
        | {
            id: string;
            employee_code: string;
            first_name: string;
            last_name: string;
            specialty: string;
          }
        | undefined;
      if (!tch) {
        throw new SaasError(
          404,
          'TEACHER_NOT_FOUND',
          'Enseignant introuvable dans cet établissement.'
        );
      }
      targetTeacherId = tch.id;
      if (!targetStudentId) {
        beneficiaryName = `${tch.last_name.toUpperCase()} ${tch.first_name}`;
      }

      const assigns = this.db
        .prepare(
          `SELECT DISTINCT c.name AS class_name, s.name AS subject_name
           FROM class_assignments ca
           JOIN classes c ON c.id = ca.class_id
           LEFT JOIN subjects s ON s.id = ca.subject_id
           WHERE ca.tenant_id = ? AND ca.teacher_id = ? ${yearRow ? 'AND ca.academic_year_id = ?' : ''}
           ORDER BY c.name ASC`
        )
        .all(...(yearRow ? [ctx.tenantId, tch.id, yearRow.id] : [ctx.tenantId, tch.id])) as Array<{
        class_name: string;
        subject_name: string | null;
      }>;

      values.nom_enseignant = tch.last_name.toUpperCase();
      values.prenom_enseignant = tch.first_name;
      values.nom_complet_enseignant = `${tch.first_name} ${tch.last_name.toUpperCase()}`;
      values.matricule_enseignant = tch.employee_code;
      values.specialite = tch.specialty;
      values.classes_affectees =
        assigns.length > 0
          ? assigns
              .map((a) => (a.subject_name ? `${a.class_name} (${a.subject_name})` : a.class_name))
              .join(', ')
          : '';
    }

    // Surcharges manuelles autorisées (ex. champs additionnels non existants)
    if (input.customVariables && typeof input.customVariables === 'object') {
      for (const [k, v] of Object.entries(input.customVariables)) {
        if (typeof v === 'string' && v.trim()) {
          values[k] = normalizeText(v, 500);
        }
      }
    }

    return {
      definition: def,
      template,
      schoolSettings,
      docSettings,
      academicYearId: yearRow?.id || null,
      academicYearName: yearRow?.name || null,
      targetStudentId,
      targetTeacherId,
      classId: resolvedClassId,
      className: resolvedClassName,
      beneficiaryName,
      variables: values,
    };
  }

  renderTemplateText(
    rawText: string,
    variables: Record<string, string>
  ): { renderedText: string; missingFields: DocumentMissingFieldWarning[] } {
    const missingMap = new Map<string, DocumentMissingFieldWarning>();
    const helpMap = new Map(DYNAMIC_VARIABLES_HELP.map((v) => [v.key, v.label]));

    const renderedText = rawText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
      const val = variables[key];
      if (val !== undefined && String(val).trim().length > 0) {
        return String(val);
      }
      const label = helpMap.get(key) || key;
      if (!missingMap.has(key)) {
        missingMap.set(key, {
          variable: key,
          label,
          message: `Information manquante dans les données autorisées : ${label} ({{${key}}}).`,
        });
      }
      return `[Information manquante : ${label}]`;
    });

    return {
      renderedText,
      missingFields: Array.from(missingMap.values()),
    };
  }

  previewDocument(ctx: SchoolActorContext, input: Record<string, unknown>) {
    const documentType = String(input.documentType || '').trim();
    const resolved = this.resolveDocumentContext(ctx, {
      documentType,
      templateId: input.templateId ? String(input.templateId) : null,
      studentId: input.studentId ? String(input.studentId) : null,
      teacherId: input.teacherId ? String(input.teacherId) : null,
      academicYearId: input.academicYearId ? String(input.academicYearId) : null,
      customVariables:
        input.customVariables && typeof input.customVariables === 'object'
          ? (input.customVariables as Record<string, string>)
          : undefined,
    });

    const subjectTpl =
      typeof input.customSubject === 'string' && input.customSubject.trim()
        ? input.customSubject.trim()
        : String(resolved.template?.subject_template || resolved.definition.label);
    const bodyTpl =
      typeof input.customBody === 'string' && input.customBody.trim()
        ? input.customBody.trim()
        : String(
            resolved.template?.body_template ||
              DEFAULT_TEMPLATE_BODIES[resolved.definition.code]?.body ||
              ''
          );

    const subjectRes = this.renderTemplateText(subjectTpl, resolved.variables);
    const bodyRes = this.renderTemplateText(bodyTpl, resolved.variables);

    const combinedMissing = new Map<string, DocumentMissingFieldWarning>();
    for (const w of [...subjectRes.missingFields, ...bodyRes.missingFields]) {
      combinedMissing.set(w.variable, w);
    }

    // Vérifications de cohérence métier selon le type
    if (resolved.definition.targetEntityType === 'student' && !resolved.targetStudentId) {
      combinedMissing.set('student_selection', {
        variable: 'student_selection',
        label: 'Sélection de l’élève',
        message: 'Aucun élève sélectionné pour ce document élève.',
      });
    }
    if (resolved.definition.targetEntityType === 'teacher' && !resolved.targetTeacherId) {
      combinedMissing.set('teacher_selection', {
        variable: 'teacher_selection',
        label: 'Sélection de l’enseignant',
        message: 'Aucun enseignant sélectionné pour ce document enseignant.',
      });
    }
    if (resolved.definition.code === 'releve_notes' && !resolved.variables.synthese_notes) {
      combinedMissing.set('notes_donnees', {
        variable: 'notes_donnees',
        label: 'Notes / Bulletins publiés',
        message: 'Aucune note publiée ni bulletin validé trouvé pour cet élève sur cette période.',
      });
    }

    return {
      definition: resolved.definition,
      templateId: resolved.template ? String(resolved.template.id) : null,
      templateName: resolved.template ? String(resolved.template.name) : resolved.definition.label,
      academicYearId: resolved.academicYearId,
      academicYearName: resolved.academicYearName,
      studentId: resolved.targetStudentId,
      teacherId: resolved.targetTeacherId,
      classId: resolved.classId,
      className: resolved.className,
      beneficiaryName: resolved.beneficiaryName,
      title: resolved.definition.label,
      renderedSubject: subjectRes.renderedText,
      renderedBody: bodyRes.renderedText,
      headerText: resolved.template?.header_text
        ? String(resolved.template.header_text)
        : resolved.docSettings.headerLine || null,
      footerText: resolved.template?.footer_text
        ? String(resolved.template.footer_text)
        : resolved.docSettings.footerLine || null,
      language: (resolved.template?.language || 'fr') as DocumentLanguage,
      layoutStyle: (resolved.template?.layout_style || 'institutionnel') as DocumentLayoutStyle,
      variables: resolved.variables,
      missingFields: Array.from(combinedMissing.values()),
    };
  }

  // =========================================================================
  // 3. NUMÉROTATION ATOMIQUE SANS DOUBLONS
  // =========================================================================

  allocateUniqueReference(
    tenantId: string,
    documentType: string,
    docSettings: DocumentSettingsRecord
  ): string {
    const def = getDocumentTypeDefinition(documentType);
    const prefix =
      (docSettings.referencePrefixMap[documentType] || def?.defaultPrefix || 'DOC')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 6) || 'DOC';
    const yearNum = new Date().getUTCFullYear();
    const format = docSettings.referenceFormat || '{PREFIX}-{YEAR}-{SEQ}';

    // Assurer unicité absolue même en cas de modification de format ou collisions manuelles
    for (let attempt = 0; attempt < 25; attempt++) {
      this.db
        .prepare(
          `INSERT INTO document_counters (tenant_id, prefix, year_num, last_seq)
           VALUES (?, ?, ?, 1)
           ON CONFLICT(tenant_id, prefix, year_num)
           DO UPDATE SET last_seq = last_seq + 1`
        )
        .run(tenantId, prefix, yearNum);

      const counter = this.db
        .prepare(
          `SELECT last_seq FROM document_counters WHERE tenant_id = ? AND prefix = ? AND year_num = ?`
        )
        .get(tenantId, prefix, yearNum) as { last_seq: number };

      const seqPadded = String(counter.last_seq).padStart(4, '0');
      const candidate = format
        .replace(/\{PREFIX\}/g, prefix)
        .replace(/\{YEAR\}/g, String(yearNum))
        .replace(/\{SEQ\}/g, seqPadded);

      const exists = this.db
        .prepare(`SELECT id FROM generated_documents WHERE tenant_id = ? AND reference_code = ?`)
        .get(tenantId, candidate);
      if (!exists) return candidate;
    }

    return `${prefix}-${yearNum}-${Date.now().toString(36).toUpperCase()}`;
  }

  // =========================================================================
  // 4. CRÉATION, BROUILLONS, VERSIONS, VALIDATION & ARCHIVAGE
  // =========================================================================

  createDocument(ctx: SchoolActorContext, input: Record<string, unknown>) {
    const documentType = String(input.documentType || '').trim();
    const def = getDocumentTypeDefinition(documentType);
    if (!def) {
      throw new SaasError(400, 'INVALID_DOCUMENT_TYPE', 'Type de document inconnu.');
    }

    const docSettings = this.getDocumentSettings(ctx);

    // Contrôle strict des permissions de création
    if (ctx.schoolRole === 'parent') {
      throw new SaasError(
        403,
        'PARENT_CANNOT_GENERATE',
        'Un compte parent ne peut pas générer directement un document administratif.'
      );
    }
    if (ctx.schoolRole === 'enseignant') {
      if (!docSettings.allowTeacherDrafts || !def.teacherDraftAllowed) {
        throw new SaasError(
          403,
          'TEACHER_DRAFT_FORBIDDEN',
          'Votre rôle enseignant ne permet pas de préparer ce type de document.'
        );
      }
    }

    const preview = this.previewDocument(ctx, input);
    const submitImmediately = Boolean(input.submitForValidation);

    // Un enseignant ne peut soumettre que des brouillons ou en attente de validation, jamais valider directement
    const title = normalizeText(input.title, 160) || preview.title;
    const renderedSubject = normalizeText(input.renderedSubject, 220) || preview.renderedSubject;
    const renderedBody =
      typeof input.renderedBody === 'string' && input.renderedBody.trim()
        ? input.renderedBody.trim().slice(0, 20000)
        : preview.renderedBody;
    const headerText =
      input.headerText !== undefined
        ? normalizeText(input.headerText, 240) || null
        : preview.headerText;
    const footerText =
      input.footerText !== undefined
        ? normalizeText(input.footerText, 240) || null
        : preview.footerText;
    const language = (['fr', 'ar', 'fr_ar'].includes(String(input.language))
      ? String(input.language)
      : preview.language) as DocumentLanguage;

    const visibleToParent =
      typeof input.visibleToParent === 'boolean'
        ? input.visibleToParent
        : def.defaultVisibleToParent;
    const visibleToTeacher =
      typeof input.visibleToTeacher === 'boolean'
        ? input.visibleToTeacher
        : def.defaultVisibleToTeacher;

    const requestId = input.requestId ? String(input.requestId).trim() : null;
    if (requestId) {
      const reqRow = this.db
        .prepare(`SELECT id FROM document_requests WHERE id = ? AND tenant_id = ?`)
        .get(requestId, ctx.tenantId);
      if (!reqRow) {
        throw new SaasError(404, 'REQUEST_NOT_FOUND', 'Demande associée introuvable.');
      }
    }

    const nowIso = new Date().toISOString();
    const docId = generateId('doc');

    const createdDoc = this.runInTransaction(() => {
      const referenceCode = this.allocateUniqueReference(ctx.tenantId, def.code, docSettings);
      const finalBody = renderedBody.replace(
        new RegExp(escapeRegExp('À attribuer'), 'g'),
        referenceCode
      );
      const varsWithRef = { ...preview.variables, reference_document: referenceCode };

      const initialStatus: DocumentStatus = submitImmediately
        ? 'en_attente_validation'
        : 'brouillon';

      this.db
        .prepare(
          `INSERT INTO generated_documents (
            id, tenant_id, reference_code, document_type, category, template_id, request_id,
            academic_year_id, target_entity_type, student_id, teacher_id, class_id,
            beneficiary_name, title, rendered_subject, rendered_body, header_text, footer_text,
            variables_json, missing_fields_json, language, status, visible_to_parent, visible_to_teacher,
            ai_assisted, current_version, created_by_user_id, created_by_name,
            submitted_by_user_id, submitted_by_name, submitted_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          docId,
          ctx.tenantId,
          referenceCode,
          def.code,
          def.category,
          preview.templateId,
          requestId,
          preview.academicYearId,
          def.targetEntityType,
          preview.studentId,
          preview.teacherId,
          preview.classId,
          preview.beneficiaryName,
          title,
          renderedSubject,
          finalBody,
          headerText,
          footerText,
          JSON.stringify(varsWithRef),
          JSON.stringify(preview.missingFields),
          language,
          initialStatus,
          visibleToParent ? 1 : 0,
          visibleToTeacher ? 1 : 0,
          input.aiAssisted ? 1 : 0,
          ctx.userId,
          ctx.fullName,
          submitImmediately ? ctx.userId : null,
          submitImmediately ? ctx.fullName : null,
          submitImmediately ? nowIso : null,
          nowIso,
          nowIso
        );

      this.db
        .prepare(
          `INSERT INTO document_versions (
            id, tenant_id, document_id, version_number, title, rendered_subject, rendered_body,
            variables_json, status_at_version, change_note, created_by_user_id, created_by_name, created_at
          ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('dver'),
          ctx.tenantId,
          docId,
          title,
          renderedSubject,
          finalBody,
          JSON.stringify(varsWithRef),
          initialStatus,
          submitImmediately
            ? 'Création et soumission pour validation'
            : 'Création du brouillon initial',
          ctx.userId,
          ctx.fullName,
          nowIso
        );

      if (submitImmediately) {
        this.db
          .prepare(
            `INSERT INTO document_approvals (
              id, tenant_id, document_id, action, actor_user_id, actor_name, actor_role, comment, created_at
            ) VALUES (?, ?, ?, 'submitted', ?, ?, ?, ?, ?)`
          )
          .run(
            generateId('dapp'),
            ctx.tenantId,
            docId,
            ctx.userId,
            ctx.fullName,
            ctx.schoolRole,
            'Document soumis à la validation de la Direction.',
            nowIso
          );
      }

      if (requestId) {
        this.db
          .prepare(
            `UPDATE document_requests
             SET status = CASE WHEN status = 'en_attente' THEN 'en_preparation' ELSE status END,
                 linked_document_id = ?,
                 handled_by_user_id = ?,
                 handled_by_name = ?,
                 updated_at = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(docId, ctx.userId, ctx.fullName, nowIso, requestId, ctx.tenantId);
      }

      this.recordDocumentAudit(ctx, {
        documentId: docId,
        requestId: requestId || undefined,
        action: submitImmediately ? 'DOCUMENT_SUBMITTED' : 'DOCUMENT_DRAFT_CREATED',
        details: `${referenceCode} (${title}) — ${
          submitImmediately ? 'soumis à validation' : 'enregistré en brouillon'
        }`,
      });

      this.schoolEngine.recordAudit(
        ctx,
        'administrative_document',
        docId,
        submitImmediately ? 'DOCUMENT_SUBMITTED' : 'DOCUMENT_CREATED',
        `Document ${referenceCode} (${title}) préparé pour ${preview.beneficiaryName}`
      );

      return this.getDocumentByIdRaw(ctx.tenantId, docId);
    });

    return createdDoc;
  }

  updateDocument(ctx: SchoolActorContext, documentId: string, input: Record<string, unknown>) {
    const existing = this.getDocumentByIdRaw(ctx.tenantId, documentId);
    if (!existing) {
      throw new SaasError(404, 'DOCUMENT_NOT_FOUND', 'Document introuvable.');
    }

    // Interdiction absolue de modifier silencieusement un document validé ou archivé
    if (existing.status === 'valide' || existing.status === 'archive') {
      throw new SaasError(
        409,
        'DOCUMENT_LOCKED_VALIDATED',
        'Un document validé ou archivé est verrouillé et ne peut pas être modifié silencieusement. Utilisez « Émettre une nouvelle copie / version ».'
      );
    }

    if (
      ctx.schoolRole === 'enseignant' &&
      existing.created_by_user_id !== ctx.userId
    ) {
      throw new SaasError(
        403,
        'FORBIDDEN',
        'Vous ne pouvez modifier que vos propres brouillons.'
      );
    }

    const nowIso = new Date().toISOString();
    const title =
      input.title !== undefined ? normalizeText(input.title, 160) : existing.title;
    const renderedSubject =
      input.renderedSubject !== undefined
        ? normalizeText(input.renderedSubject, 220)
        : existing.rendered_subject;
    const renderedBody =
      input.renderedBody !== undefined
        ? String(input.renderedBody || '').trim().slice(0, 20000)
        : existing.rendered_body;
    if (!title || !renderedBody) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Titre et contenu requis.');
    }

    const headerText =
      input.headerText !== undefined
        ? normalizeText(input.headerText, 240) || null
        : existing.header_text;
    const footerText =
      input.footerText !== undefined
        ? normalizeText(input.footerText, 240) || null
        : existing.footer_text;
    const language = (['fr', 'ar', 'fr_ar'].includes(String(input.language))
      ? String(input.language)
      : existing.language) as DocumentLanguage;
    const visibleToParent =
      typeof input.visibleToParent === 'boolean'
        ? input.visibleToParent
          ? 1
          : 0
        : existing.visible_to_parent;
    const visibleToTeacher =
      typeof input.visibleToTeacher === 'boolean'
        ? input.visibleToTeacher
          ? 1
          : 0
        : existing.visible_to_teacher;

    const nextVersion = Number(existing.current_version) + 1;
    const nextStatus: DocumentStatus =
      existing.status === 'rejete' ? 'brouillon' : (existing.status as DocumentStatus);

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE generated_documents
           SET title = ?, rendered_subject = ?, rendered_body = ?, header_text = ?, footer_text = ?,
               language = ?, visible_to_parent = ?, visible_to_teacher = ?,
               status = ?, current_version = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          title,
          renderedSubject,
          renderedBody,
          headerText,
          footerText,
          language,
          visibleToParent,
          visibleToTeacher,
          nextStatus,
          nextVersion,
          nowIso,
          documentId,
          ctx.tenantId
        );

      this.db
        .prepare(
          `INSERT INTO document_versions (
            id, tenant_id, document_id, version_number, title, rendered_subject, rendered_body,
            variables_json, status_at_version, change_note, created_by_user_id, created_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('dver'),
          ctx.tenantId,
          documentId,
          nextVersion,
          title,
          renderedSubject,
          renderedBody,
          existing.variables_json,
          nextStatus,
          normalizeText(input.changeNote, 180) || 'Modification du brouillon',
          ctx.userId,
          ctx.fullName,
          nowIso
        );

      this.recordDocumentAudit(ctx, {
        documentId,
        action: 'DOCUMENT_UPDATED',
        details: `${existing.reference_code} mis à jour (version ${nextVersion})`,
      });
    });

    return this.getDocumentDetail(ctx, documentId);
  }

  submitDocument(ctx: SchoolActorContext, documentId: string) {
    const existing = this.getDocumentByIdRaw(ctx.tenantId, documentId);
    if (!existing) throw new SaasError(404, 'DOCUMENT_NOT_FOUND', 'Document introuvable.');

    if (existing.status === 'valide' || existing.status === 'archive') {
      throw new SaasError(409, 'ALREADY_VALIDATED', 'Ce document est déjà validé ou archivé.');
    }
    if (
      ctx.schoolRole === 'enseignant' &&
      existing.created_by_user_id !== ctx.userId
    ) {
      throw new SaasError(403, 'FORBIDDEN', 'Action non autorisée sur ce document.');
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE generated_documents
           SET status = 'en_attente_validation',
               submitted_by_user_id = ?, submitted_by_name = ?, submitted_at = ?,
               rejection_comment = NULL, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(ctx.userId, ctx.fullName, nowIso, nowIso, documentId, ctx.tenantId);

      this.db
        .prepare(
          `INSERT INTO document_approvals (
            id, tenant_id, document_id, action, actor_user_id, actor_name, actor_role, comment, created_at
          ) VALUES (?, ?, ?, 'submitted', ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('dapp'),
          ctx.tenantId,
          documentId,
          ctx.userId,
          ctx.fullName,
          ctx.schoolRole,
          'Soumis à la validation de la Direction.',
          nowIso
        );

      // Notifier les comptes Direction de l'établissement
      const directionUsers = this.db
        .prepare(
          `SELECT user_id FROM school_users
           WHERE tenant_id = ? AND school_role = 'direction' AND status = 'active' AND user_id != ?`
        )
        .all(ctx.tenantId, ctx.userId) as Array<{ user_id: string }>;

      const insNotif = this.db.prepare(
        `INSERT INTO communication_notifications (
          id, tenant_id, recipient_user_id, type, title, description,
          target_page, target_sub_tab, target_id, is_read, read_at, created_at
        ) VALUES (?, ?, ?, 'announcement_published', ?, ?, 'admin_documents', 'documents', ?, 0, NULL, ?)`
      );
      for (const du of directionUsers) {
        insNotif.run(
          generateId('cnot'),
          ctx.tenantId,
          du.user_id,
          `Document à valider : ${existing.reference_code}`,
          `${existing.title} pour ${existing.beneficiary_name} soumis par ${ctx.fullName}.`,
          documentId,
          nowIso
        );
      }

      this.recordDocumentAudit(ctx, {
        documentId,
        action: 'DOCUMENT_SUBMITTED',
        details: `${existing.reference_code} soumis à la validation Direction`,
      });
    });

    return this.getDocumentDetail(ctx, documentId);
  }

  approveDocument(ctx: SchoolActorContext, documentId: string, comment?: string) {
    const docSettings = this.getDocumentSettings(ctx);
    if (docSettings.requireDirectionValidation && ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'DIRECTION_ONLY',
        'Seule la Direction peut valider officiellement un document administratif.'
      );
    }
    if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN', 'Rôle non autorisé.');
    }

    const existing = this.getDocumentByIdRaw(ctx.tenantId, documentId);
    if (!existing) throw new SaasError(404, 'DOCUMENT_NOT_FOUND', 'Document introuvable.');
    if (existing.status === 'archive') {
      throw new SaasError(409, 'DOCUMENT_ARCHIVED', 'Ce document est déjà archivé.');
    }
    if (existing.status === 'valide') {
      return this.getDocumentDetail(ctx, documentId);
    }

    const nowIso = new Date().toISOString();
    const retentionUntil = new Date(
      Date.now() + docSettings.retentionDays * 86_400_000
    ).toISOString();
    const cleanComment = normalizeText(comment, 260) || 'Validé par la Direction';

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE generated_documents
           SET status = 'valide',
               validated_by_user_id = ?, validated_by_name = ?, validated_at = ?,
               rejection_comment = NULL, retention_until = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          ctx.userId,
          ctx.fullName,
          nowIso,
          retentionUntil,
          nowIso,
          documentId,
          ctx.tenantId
        );

      this.db
        .prepare(
          `INSERT INTO document_approvals (
            id, tenant_id, document_id, action, actor_user_id, actor_name, actor_role, comment, created_at
          ) VALUES (?, ?, ?, 'approved', ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('dapp'),
          ctx.tenantId,
          documentId,
          ctx.userId,
          ctx.fullName,
          ctx.schoolRole,
          cleanComment,
          nowIso
        );

      this.db
        .prepare(
          `INSERT INTO document_versions (
            id, tenant_id, document_id, version_number, title, rendered_subject, rendered_body,
            variables_json, status_at_version, change_note, created_by_user_id, created_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'valide', ?, ?, ?, ?)`
        )
        .run(
          generateId('dver'),
          ctx.tenantId,
          documentId,
          Number(existing.current_version) + 1,
          existing.title,
          existing.rendered_subject,
          existing.rendered_body,
          existing.variables_json,
          `Validation Direction : ${cleanComment}`,
          ctx.userId,
          ctx.fullName,
          nowIso
        );

      this.db
        .prepare(`UPDATE generated_documents SET current_version = current_version + 1 WHERE id = ?`)
        .run(documentId);

      // Si le document est lié à une demande, marquer la demande "pret" et notifier le demandeur
      if (existing.request_id) {
        const reqRow = this.db
          .prepare(`SELECT * FROM document_requests WHERE id = ? AND tenant_id = ?`)
          .get(existing.request_id, ctx.tenantId) as
          | {
              id: string;
              request_code: string;
              requester_user_id: string;
              requester_role: string;
            }
          | undefined;

        if (reqRow) {
          this.db
            .prepare(
              `UPDATE document_requests
               SET status = 'pret', linked_document_id = ?, handled_by_user_id = ?, handled_by_name = ?,
                   handled_at = ?, updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(documentId, ctx.userId, ctx.fullName, nowIso, nowIso, reqRow.id, ctx.tenantId);

          const targetPage =
            reqRow.requester_role === 'parent'
              ? 'parent_documents'
              : reqRow.requester_role === 'enseignant'
              ? 'teacher_documents'
              : 'admin_documents';

          this.db
            .prepare(
              `INSERT INTO communication_notifications (
                id, tenant_id, recipient_user_id, type, title, description,
                target_page, target_sub_tab, target_id, is_read, read_at, created_at
              ) VALUES (?, ?, ?, 'parent_communication_sent', ?, ?, ?, 'documents', ?, 0, NULL, ?)`
            )
            .run(
              generateId('cnot'),
              ctx.tenantId,
              reqRow.requester_user_id,
              `Document disponible : ${existing.title}`,
              `Votre demande ${reqRow.request_code} a été validée (${existing.reference_code}). Le PDF est prêt au téléchargement.`,
              targetPage,
              documentId,
              nowIso
            );
        }
      }

      // Notifier aussi les parents rattachés si visible_to_parent = 1 et élève ciblé (sans doublon avec le demandeur)
      if (existing.visible_to_parent === 1 && existing.student_id) {
        const parents = this.db
          .prepare(
            `SELECT DISTINCT psl.user_id
             FROM parent_student_links psl
             JOIN school_users su ON su.id = psl.school_user_id
             WHERE psl.tenant_id = ? AND psl.student_id = ? AND su.status = 'active'`
          )
          .all(ctx.tenantId, existing.student_id) as Array<{ user_id: string }>;

        const reqUserId = existing.request_id
          ? (
              this.db
                .prepare(`SELECT requester_user_id FROM document_requests WHERE id = ?`)
                .get(existing.request_id) as { requester_user_id?: string } | undefined
            )?.requester_user_id
          : null;

        const insParentNotif = this.db.prepare(
          `INSERT INTO communication_notifications (
            id, tenant_id, recipient_user_id, type, title, description,
            target_page, target_sub_tab, target_id, is_read, read_at, created_at
          ) VALUES (?, ?, ?, 'parent_communication_sent', ?, ?, 'parent_documents', 'documents', ?, 0, NULL, ?)`
        );
        for (const p of parents) {
          if (p.user_id === reqUserId) continue;
          insParentNotif.run(
            generateId('cnot'),
            ctx.tenantId,
            p.user_id,
            `Nouveau document : ${existing.title}`,
            `Le document ${existing.reference_code} concernant ${existing.beneficiary_name} est disponible dans « Mes documents ».`,
            documentId,
            nowIso
          );
        }
      }

      this.recordDocumentAudit(ctx, {
        documentId,
        requestId: existing.request_id || undefined,
        action: 'DOCUMENT_VALIDATED',
        details: `${existing.reference_code} validé par ${ctx.fullName}`,
      });

      this.schoolEngine.recordAudit(
        ctx,
        'administrative_document',
        documentId,
        'DOCUMENT_VALIDATED',
        `Document ${existing.reference_code} validé (${existing.beneficiary_name})`
      );
    });

    return this.getDocumentDetail(ctx, documentId);
  }

  rejectDocument(ctx: SchoolActorContext, documentId: string, comment: string) {
    if (ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'DIRECTION_ONLY',
        'Seule la Direction peut rejeter un document en validation.'
      );
    }

    const cleanComment = normalizeText(comment, 400);
    if (cleanComment.length < 3) {
      throw new SaasError(
        400,
        'REJECTION_COMMENT_REQUIRED',
        'Veuillez saisir un motif explicite pour le rejet du document.'
      );
    }

    const existing = this.getDocumentByIdRaw(ctx.tenantId, documentId);
    if (!existing) throw new SaasError(404, 'DOCUMENT_NOT_FOUND', 'Document introuvable.');
    if (existing.status === 'valide' || existing.status === 'archive') {
      throw new SaasError(
        409,
        'CANNOT_REJECT_VALIDATED',
        'Un document déjà validé ou archivé ne peut pas être rejeté.'
      );
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE generated_documents
           SET status = 'rejete', rejection_comment = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(cleanComment, nowIso, documentId, ctx.tenantId);

      this.db
        .prepare(
          `INSERT INTO document_approvals (
            id, tenant_id, document_id, action, actor_user_id, actor_name, actor_role, comment, created_at
          ) VALUES (?, ?, ?, 'rejected', ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('dapp'),
          ctx.tenantId,
          documentId,
          ctx.userId,
          ctx.fullName,
          ctx.schoolRole,
          cleanComment,
          nowIso
        );

      if (existing.created_by_user_id && existing.created_by_user_id !== ctx.userId) {
        this.db
          .prepare(
            `INSERT INTO communication_notifications (
              id, tenant_id, recipient_user_id, type, title, description,
              target_page, target_sub_tab, target_id, is_read, read_at, created_at
            ) VALUES (?, ?, ?, 'parent_communication_failed', ?, ?, 'admin_documents', 'documents', ?, 0, NULL, ?)`
          )
          .run(
            generateId('cnot'),
            ctx.tenantId,
            existing.created_by_user_id,
            `Document rejeté : ${existing.reference_code}`,
            `Motif Direction : ${cleanComment}`,
            documentId,
            nowIso
          );
      }

      this.recordDocumentAudit(ctx, {
        documentId,
        action: 'DOCUMENT_REJECTED',
        details: `${existing.reference_code} rejeté : ${cleanComment}`,
      });
    });

    return this.getDocumentDetail(ctx, documentId);
  }

  archiveDocument(ctx: SchoolActorContext, documentId: string, note?: string) {
    if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN', 'Action réservée à la Direction et Administration.');
    }

    const existing = this.getDocumentByIdRaw(ctx.tenantId, documentId);
    if (!existing) throw new SaasError(404, 'DOCUMENT_NOT_FOUND', 'Document introuvable.');
    if (existing.status === 'archive') {
      return this.getDocumentDetail(ctx, documentId);
    }

    const docSettings = this.getDocumentSettings(ctx);
    const nowIso = new Date().toISOString();
    const retentionUntil =
      existing.retention_until ||
      new Date(Date.now() + docSettings.retentionDays * 86_400_000).toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE generated_documents
           SET status = 'archive', archived_by_user_id = ?, archived_by_name = ?,
               archived_at = ?, retention_until = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          ctx.userId,
          ctx.fullName,
          nowIso,
          retentionUntil,
          nowIso,
          documentId,
          ctx.tenantId
        );

      this.db
        .prepare(
          `INSERT INTO document_approvals (
            id, tenant_id, document_id, action, actor_user_id, actor_name, actor_role, comment, created_at
          ) VALUES (?, ?, ?, 'archived', ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('dapp'),
          ctx.tenantId,
          documentId,
          ctx.userId,
          ctx.fullName,
          ctx.schoolRole,
          normalizeText(note, 220) || 'Document archivé',
          nowIso
        );

      this.recordDocumentAudit(ctx, {
        documentId,
        action: 'DOCUMENT_ARCHIVED',
        details: `${existing.reference_code} archivé (conservation jusqu’au ${retentionUntil.slice(0, 10)})`,
      });
    });

    return this.getDocumentDetail(ctx, documentId);
  }

  reissueDocumentCopy(ctx: SchoolActorContext, sourceDocumentId: string) {
    if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN', 'Action réservée à la Direction et Administration.');
    }

    const src = this.getDocumentByIdRaw(ctx.tenantId, sourceDocumentId);
    if (!src) throw new SaasError(404, 'DOCUMENT_NOT_FOUND', 'Document source introuvable.');
    if (src.status !== 'valide' && src.status !== 'archive') {
      throw new SaasError(
        400,
        'COPY_REQUIRES_VALIDATED',
        'Seul un document validé ou archivé peut faire l’objet d’une copie régénérée.'
      );
    }

    const docSettings = this.getDocumentSettings(ctx);
    const nowIso = new Date().toISOString();
    const copyId = generateId('doc');

    this.runInTransaction(() => {
      const referenceCode = this.allocateUniqueReference(
        ctx.tenantId,
        src.document_type,
        docSettings
      );
      const copyBody = src.rendered_body.replace(
        new RegExp(escapeRegExp(src.reference_code), 'g'),
        referenceCode
      );

      this.db
        .prepare(
          `INSERT INTO generated_documents (
            id, tenant_id, reference_code, document_type, category, template_id, request_id,
            academic_year_id, target_entity_type, student_id, teacher_id, class_id,
            beneficiary_name, title, rendered_subject, rendered_body, header_text, footer_text,
            variables_json, missing_fields_json, language, status, visible_to_parent, visible_to_teacher,
            ai_assisted, current_version, parent_document_id, created_by_user_id, created_by_name,
            submitted_by_user_id, submitted_by_name, submitted_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_attente_validation', ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          copyId,
          ctx.tenantId,
          referenceCode,
          src.document_type,
          src.category,
          src.template_id,
          src.academic_year_id,
          src.target_entity_type,
          src.student_id,
          src.teacher_id,
          src.class_id,
          src.beneficiary_name,
          `${src.title} (Copie)`,
          src.rendered_subject,
          copyBody,
          src.header_text,
          src.footer_text,
          src.variables_json,
          src.missing_fields_json,
          src.language,
          src.visible_to_parent,
          src.visible_to_teacher,
          src.ai_assisted,
          src.id,
          ctx.userId,
          ctx.fullName,
          ctx.userId,
          ctx.fullName,
          nowIso,
          nowIso,
          nowIso
        );

      this.db
        .prepare(
          `INSERT INTO document_versions (
            id, tenant_id, document_id, version_number, title, rendered_subject, rendered_body,
            variables_json, status_at_version, change_note, created_by_user_id, created_by_name, created_at
          ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, 'en_attente_validation', ?, ?, ?, ?)`
        )
        .run(
          generateId('dver'),
          ctx.tenantId,
          copyId,
          `${src.title} (Copie)`,
          src.rendered_subject,
          copyBody,
          src.variables_json,
          `Copie régénérée depuis ${src.reference_code}`,
          ctx.userId,
          ctx.fullName,
          nowIso
        );

      this.db
        .prepare(
          `INSERT INTO document_approvals (
            id, tenant_id, document_id, action, actor_user_id, actor_name, actor_role, comment, created_at
          ) VALUES (?, ?, ?, 'reissued', ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('dapp'),
          ctx.tenantId,
          copyId,
          ctx.userId,
          ctx.fullName,
          ctx.schoolRole,
          `Copie émise à partir de ${src.reference_code}`,
          nowIso
        );

      this.recordDocumentAudit(ctx, {
        documentId: copyId,
        action: 'DOCUMENT_REISSUED',
        details: `Copie ${referenceCode} régénérée depuis ${src.reference_code}`,
      });
    });

    return this.getDocumentDetail(ctx, copyId);
  }

  // =========================================================================
  // 5. CONSULTATION, RECHERCHE, HISTORIQUES & PDF SÉCURISÉ
  // =========================================================================

  private getDocumentByIdRaw(tenantId: string, documentId: string) {
    return this.db
      .prepare(
        `SELECT gd.*,
                ay.name AS academic_year_name,
                cls.name AS class_name,
                dt.layout_style, dt.show_logo, dt.show_signature_block,
                dt.signature_label, dt.signatory_name, dt.stamp_label, dt.show_stamp_placeholder
         FROM generated_documents gd
         LEFT JOIN academic_years ay ON ay.id = gd.academic_year_id
         LEFT JOIN classes cls ON cls.id = gd.class_id
         LEFT JOIN document_templates dt ON dt.id = gd.template_id
         WHERE gd.id = ? AND gd.tenant_id = ?`
      )
      .get(documentId, tenantId) as
      | {
          id: string;
          tenant_id: string;
          reference_code: string;
          document_type: string;
          category: DocumentCategory;
          template_id: string | null;
          request_id: string | null;
          academic_year_id: string | null;
          academic_year_name: string | null;
          target_entity_type: string;
          student_id: string | null;
          teacher_id: string | null;
          class_id: string | null;
          class_name: string | null;
          beneficiary_name: string;
          title: string;
          rendered_subject: string;
          rendered_body: string;
          header_text: string | null;
          footer_text: string | null;
          variables_json: string;
          missing_fields_json: string;
          language: DocumentLanguage;
          status: DocumentStatus;
          visible_to_parent: number;
          visible_to_teacher: number;
          rejection_comment: string | null;
          ai_assisted: number;
          current_version: number;
          parent_document_id: string | null;
          created_by_user_id: string;
          created_by_name: string;
          submitted_by_name: string | null;
          submitted_at: string | null;
          validated_by_name: string | null;
          validated_at: string | null;
          archived_by_name: string | null;
          archived_at: string | null;
          retention_until: string | null;
          layout_style: DocumentLayoutStyle | null;
          show_logo: number | null;
          show_signature_block: number | null;
          signature_label: string | null;
          signatory_name: string | null;
          stamp_label: string | null;
          show_stamp_placeholder: number | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;
  }

  listDocuments(
    ctx: SchoolActorContext,
    filters: {
      status?: string;
      category?: string;
      documentType?: string;
      studentId?: string;
      teacherId?: string;
      classId?: string;
      authorUserId?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
      archivedOnly?: boolean;
    } = {}
  ) {
    const where = [`gd.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (filters.archivedOnly) {
      where.push(`gd.status = 'archive'`);
    } else if (filters.status && filters.status !== 'all') {
      where.push(`gd.status = ?`);
      params.push(filters.status);
    }

    if (filters.category && filters.category !== 'all') {
      where.push(`gd.category = ?`);
      params.push(filters.category);
    }
    if (filters.documentType && filters.documentType !== 'all') {
      where.push(`gd.document_type = ?`);
      params.push(filters.documentType);
    }
    if (filters.studentId && filters.studentId !== 'all') {
      where.push(`gd.student_id = ?`);
      params.push(filters.studentId);
    }
    if (filters.teacherId && filters.teacherId !== 'all') {
      where.push(`gd.teacher_id = ?`);
      params.push(filters.teacherId);
    }
    if (filters.classId && filters.classId !== 'all') {
      where.push(`gd.class_id = ?`);
      params.push(filters.classId);
    }
    if (filters.authorUserId && filters.authorUserId !== 'all') {
      where.push(`gd.created_by_user_id = ?`);
      params.push(filters.authorUserId);
    }
    if (filters.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateFrom)) {
      where.push(`substr(gd.created_at, 1, 10) >= ?`);
      params.push(filters.dateFrom);
    }
    if (filters.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo)) {
      where.push(`substr(gd.created_at, 1, 10) <= ?`);
      params.push(filters.dateTo);
    }

    const rows = this.db
      .prepare(
        `SELECT gd.*,
                ay.name AS academic_year_name,
                cls.name AS class_name
         FROM generated_documents gd
         LEFT JOIN academic_years ay ON ay.id = gd.academic_year_id
         LEFT JOIN classes cls ON cls.id = gd.class_id
         WHERE ${where.join(' AND ')}
         ORDER BY gd.created_at DESC
         LIMIT 250`
      )
      .all(...params) as Array<{
      id: string;
      reference_code: string;
      beneficiary_name: string;
      title: string;
      rendered_subject: string;
      created_by_name: string;
      class_name: string | null;
      document_type: string;
      category: string;
      status: string;
      current_version: number;
      created_at: string;
      validated_at: string | null;
      archived_at: string | null;
    }>;

    const searchNorm = (filters.search || '').trim().toLowerCase();
    const filtered = searchNorm
      ? rows.filter((r) =>
          [
            r.reference_code,
            r.beneficiary_name,
            r.title,
            r.rendered_subject,
            r.created_by_name,
            r.class_name || '',
          ]
            .join(' ')
            .toLowerCase()
            .includes(searchNorm)
        )
      : rows;

    return { items: filtered };
  }

  getDocumentDetail(ctx: SchoolActorContext, documentId: string) {
    const doc = this.getDocumentByIdRaw(ctx.tenantId, documentId);
    if (!doc) throw new SaasError(404, 'DOCUMENT_NOT_FOUND', 'Document introuvable.');

    // Contrôle d'accès si appelé par parent ou enseignant
    this.assertCanReadDocument(ctx, doc);

    const versions = this.db
      .prepare(
        `SELECT * FROM document_versions
         WHERE tenant_id = ? AND document_id = ?
         ORDER BY version_number DESC`
      )
      .all(ctx.tenantId, documentId);

    const approvals = this.db
      .prepare(
        `SELECT * FROM document_approvals
         WHERE tenant_id = ? AND document_id = ?
         ORDER BY created_at DESC`
      )
      .all(ctx.tenantId, documentId);

    return {
      document: {
        ...doc,
        missing_fields: JSON.parse(doc.missing_fields_json || '[]'),
      },
      versions,
      approvals,
    };
  }

  private assertCanReadDocument(
    ctx: SchoolActorContext,
    doc: NonNullable<ReturnType<DocumentsEngine['getDocumentByIdRaw']>>
  ) {
    if (ctx.schoolRole === 'direction' || ctx.schoolRole === 'administration') {
      return;
    }
    if (ctx.schoolRole === 'parent') {
      if (
        (doc.status !== 'valide' && doc.status !== 'archive') ||
        doc.visible_to_parent !== 1 ||
        !doc.student_id
      ) {
        throw new SaasError(
          403,
          'FORBIDDEN_DOCUMENT',
          'Ce document n’est pas autorisé pour votre espace parent.'
        );
      }
      const link = this.db
        .prepare(
          `SELECT id FROM parent_student_links
           WHERE tenant_id = ? AND user_id = ? AND student_id = ?`
        )
        .get(ctx.tenantId, ctx.userId, doc.student_id);
      if (!link) {
        throw new SaasError(
          403,
          'FORBIDDEN_CHILD_SCOPE',
          'Vous ne pouvez accéder qu’aux documents de vos enfants autorisés.'
        );
      }
      return;
    }
    if (ctx.schoolRole === 'enseignant') {
      const isOwnDraft = doc.created_by_user_id === ctx.userId;
      const isValidatedForTeacher =
        (doc.status === 'valide' || doc.status === 'archive') &&
        ((ctx.teacherId && doc.teacher_id === ctx.teacherId && doc.visible_to_teacher === 1) ||
          (doc.target_entity_type === 'school' && doc.visible_to_teacher === 1));
      if (!isOwnDraft && !isValidatedForTeacher) {
        throw new SaasError(
          403,
          'FORBIDDEN_DOCUMENT',
          'Ce document n’est pas accessible depuis votre Portail Enseignant.'
        );
      }
      return;
    }
    throw new SaasError(403, 'FORBIDDEN', 'Accès refusé.');
  }

  async renderDocumentPdfBuffer(ctx: SchoolActorContext, documentId: string) {
    const doc = this.getDocumentByIdRaw(ctx.tenantId, documentId);
    if (!doc) throw new SaasError(404, 'DOCUMENT_NOT_FOUND', 'Document introuvable.');

    this.assertCanReadDocument(ctx, doc);

    // Un parent ne peut télécharger le PDF que lorsque le document est validé / archivé
    if (ctx.schoolRole === 'parent' && doc.status !== 'valide' && doc.status !== 'archive') {
      throw new SaasError(403, 'DOCUMENT_NOT_VALIDATED', 'Document non encore validé.');
    }

    const schoolSettings = this.schoolEngine.getSettings(ctx);
    const docSettings = this.getDocumentSettings(ctx);
    const def = getDocumentTypeDefinition(doc.document_type);

    const buffer = await renderAdministrativeDocumentPdf({
      school: {
        name: schoolSettings.name,
        address: schoolSettings.address,
        city: schoolSettings.city,
        phone: schoolSettings.phone,
        contactEmail: schoolSettings.contactEmail,
        logoUrl: schoolSettings.logoUrl || null,
      },
      document: {
        id: doc.id,
        referenceCode: doc.reference_code,
        documentTypeLabel: def?.label || doc.title,
        title: doc.title,
        renderedSubject: doc.rendered_subject,
        renderedBody: doc.rendered_body,
        headerText: doc.header_text,
        footerText: doc.footer_text,
        beneficiaryName: doc.beneficiary_name,
        academicYearName: doc.academic_year_name,
        className: doc.class_name,
        language: doc.language,
        layoutStyle: (doc.layout_style || 'institutionnel') as DocumentLayoutStyle,
        status: doc.status,
        showLogo: doc.show_logo !== 0,
        showSignatureBlock: doc.show_signature_block !== 0,
        signatureLabel: doc.signature_label || 'Signature autorisée',
        signatoryName: doc.signatory_name || docSettings.directorName || docSettings.directorTitle,
        showStampPlaceholder:
          doc.show_stamp_placeholder !== null
            ? doc.show_stamp_placeholder === 1
            : docSettings.showStampBlock,
        stampLabel: doc.stamp_label || docSettings.stampLabel,
        disclaimerText: docSettings.disclaimerText,
        currentVersion: doc.current_version,
        validatedByName: doc.validated_by_name,
        validatedAt: doc.validated_at,
        createdAt: doc.created_at,
      },
    });

    this.recordDocumentAudit(ctx, {
      documentId: doc.id,
      action: 'DOCUMENT_PDF_DOWNLOADED',
      details: `Téléchargement PDF de ${doc.reference_code} par ${ctx.fullName} (${ctx.schoolRole})`,
    });

    const safeFilename = `${doc.reference_code.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
    return { buffer, filename: safeFilename };
  }

  // =========================================================================
  // 6. DEMANDES DE DOCUMENTS (PARENTS, ENSEIGNANTS, ADMINISTRATION)
  // =========================================================================

  createDocumentRequest(ctx: SchoolActorContext, input: Record<string, unknown>) {
    const docSettings = this.getDocumentSettings(ctx);
    const documentType = String(input.documentType || '').trim();
    const def = getDocumentTypeDefinition(documentType);
    if (!def) {
      throw new SaasError(400, 'INVALID_DOCUMENT_TYPE', 'Type de document inconnu.');
    }

    let studentId: string | null = input.studentId ? String(input.studentId).trim() : null;
    let teacherId: string | null = input.teacherId ? String(input.teacherId).trim() : null;

    if (ctx.schoolRole === 'parent') {
      if (!docSettings.allowParentRequests) {
        throw new SaasError(
          403,
          'PARENT_REQUESTS_DISABLED',
          'Les demandes de documents depuis le Portail Parents sont temporairement désactivées.'
        );
      }
      if (!def.parentRequestable) {
        throw new SaasError(
          403,
          'DOCUMENT_TYPE_NOT_REQUESTABLE',
          'Ce type de document ne peut pas être demandé depuis l’espace parent.'
        );
      }
      if (!studentId) {
        throw new SaasError(400, 'STUDENT_REQUIRED', 'Veuillez sélectionner votre enfant.');
      }
      const link = this.db
        .prepare(
          `SELECT can_view_grades, can_view_finance
           FROM parent_student_links
           WHERE tenant_id = ? AND user_id = ? AND student_id = ?`
        )
        .get(ctx.tenantId, ctx.userId, studentId) as
        | { can_view_grades: number; can_view_finance: number }
        | undefined;
      if (!link) {
        throw new SaasError(
          403,
          'FORBIDDEN_CHILD_SCOPE',
          'Vous ne pouvez demander des documents que pour vos enfants rattachés.'
        );
      }
      if (documentType === 'attestation_paiement' && link.can_view_finance !== 1) {
        throw new SaasError(403, 'FORBIDDEN_FINANCE', 'Accès financier non autorisé pour cet élève.');
      }
      if (documentType === 'releve_notes' && link.can_view_grades !== 1) {
        throw new SaasError(403, 'FORBIDDEN_GRADES', 'Accès aux notes non autorisé pour cet élève.');
      }
      teacherId = null;
    } else if (ctx.schoolRole === 'enseignant') {
      if (!def.teacherRequestable) {
        throw new SaasError(
          403,
          'TEACHER_REQUEST_FORBIDDEN',
          'Ce type de document n’est pas disponible en demande enseignant.'
        );
      }
      if (!ctx.teacherId) {
        throw new SaasError(
          400,
          'TEACHER_PROFILE_UNLINKED',
          'Votre compte utilisateur n’est pas relié à une fiche enseignant.'
        );
      }
      teacherId = ctx.teacherId;
      studentId = null;
    }

    const reason = normalizeText(input.reason, 400) || null;
    const preferredLanguage = (['fr', 'ar', 'fr_ar'].includes(String(input.preferredLanguage))
      ? String(input.preferredLanguage)
      : 'fr') as DocumentLanguage;
    const academicYearId = input.academicYearId ? String(input.academicYearId).trim() : null;

    const nowIso = new Date().toISOString();
    const requestId = generateId('dreq');
    const requestCode = `DEM-${new Date().getUTCFullYear()}-${Date.now()
      .toString(36)
      .toUpperCase()
      .slice(-5)}`;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO document_requests (
            id, tenant_id, request_code, requester_user_id, requester_name, requester_role,
            document_type, student_id, teacher_id, academic_year_id, reason,
            preferred_language, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_attente', ?, ?)`
        )
        .run(
          requestId,
          ctx.tenantId,
          requestCode,
          ctx.userId,
          ctx.fullName,
          ctx.schoolRole,
          def.code,
          studentId,
          teacherId,
          academicYearId,
          reason,
          preferredLanguage,
          nowIso,
          nowIso
        );

      // Notifier Administration & Direction
      const staffUsers = this.db
        .prepare(
          `SELECT user_id FROM school_users
           WHERE tenant_id = ? AND school_role IN ('direction', 'administration') AND status = 'active'`
        )
        .all(ctx.tenantId) as Array<{ user_id: string }>;

      const insNotif = this.db.prepare(
        `INSERT INTO communication_notifications (
          id, tenant_id, recipient_user_id, type, title, description,
          target_page, target_sub_tab, target_id, is_read, read_at, created_at
        ) VALUES (?, ?, ?, 'parent_communication_sent', ?, ?, 'admin_documents', 'requests', ?, 0, NULL, ?)`
      );
      for (const su of staffUsers) {
        if (su.user_id === ctx.userId) continue;
        insNotif.run(
          generateId('cnot'),
          ctx.tenantId,
          su.user_id,
          `Nouvelle demande de document (${requestCode})`,
          `${ctx.fullName} demande : ${def.label}.`,
          requestId,
          nowIso
        );
      }

      this.recordDocumentAudit(ctx, {
        requestId,
        action: 'REQUEST_CREATED',
        details: `Demande ${requestCode} (${def.label}) soumise par ${ctx.fullName}`,
      });
    });

    return this.db.prepare(`SELECT * FROM document_requests WHERE id = ?`).get(requestId);
  }

  listDocumentRequests(
    ctx: SchoolActorContext,
    filters: { status?: string; search?: string } = {}
  ) {
    const where = [`dr.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (ctx.schoolRole === 'parent' || ctx.schoolRole === 'enseignant') {
      where.push(`dr.requester_user_id = ?`);
      params.push(ctx.userId);
    }
    if (filters.status && filters.status !== 'all') {
      where.push(`dr.status = ?`);
      params.push(filters.status);
    }

    const rows = this.db
      .prepare(
        `SELECT dr.*,
                s.first_name AS student_first_name,
                s.last_name AS student_last_name,
                s.student_code,
                t.first_name AS teacher_first_name,
                t.last_name AS teacher_last_name,
                gd.reference_code AS linked_document_reference,
                gd.status AS linked_document_status
         FROM document_requests dr
         LEFT JOIN students s ON s.id = dr.student_id
         LEFT JOIN teachers t ON t.id = dr.teacher_id
         LEFT JOIN generated_documents gd ON gd.id = dr.linked_document_id
         WHERE ${where.join(' AND ')}
         ORDER BY dr.created_at DESC
         LIMIT 200`
      )
      .all(...params) as Array<{
      id: string;
      request_code: string;
      requester_name: string;
      document_type: string;
      student_first_name: string | null;
      student_last_name: string | null;
      teacher_first_name: string | null;
      teacher_last_name: string | null;
    }>;

    const searchNorm = (filters.search || '').trim().toLowerCase();
    const items = searchNorm
      ? rows.filter((r) =>
          [
            r.request_code,
            r.requester_name,
            r.document_type,
            r.student_first_name || '',
            r.student_last_name || '',
            r.teacher_first_name || '',
            r.teacher_last_name || '',
          ]
            .join(' ')
            .toLowerCase()
            .includes(searchNorm)
        )
      : rows;

    return { items };
  }

  updateDocumentRequestStatus(
    ctx: SchoolActorContext,
    requestId: string,
    input: { status: 'en_preparation' | 'rejete' | 'annule'; staffNote?: string; rejectionReason?: string }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM document_requests WHERE id = ? AND tenant_id = ?`)
      .get(requestId, ctx.tenantId) as
      | {
          id: string;
          request_code: string;
          requester_user_id: string;
          requester_role: string;
          document_type: string;
          status: string;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'REQUEST_NOT_FOUND', 'Demande introuvable.');

    if (input.status === 'annule') {
      if (
        existing.requester_user_id !== ctx.userId &&
        !['direction', 'administration'].includes(ctx.schoolRole)
      ) {
        throw new SaasError(403, 'FORBIDDEN', 'Annulation non autorisée.');
      }
    } else if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN', 'Traitement réservé à l’Administration ou Direction.');
    }

    if (input.status === 'rejete' && !normalizeText(input.rejectionReason, 300)) {
      throw new SaasError(
        400,
        'REJECTION_REASON_REQUIRED',
        'Veuillez indiquer un motif de refus pour le demandeur.'
      );
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE document_requests
           SET status = ?, staff_note = COALESCE(?, staff_note),
               rejection_reason = COALESCE(?, rejection_reason),
               handled_by_user_id = ?, handled_by_name = ?, handled_at = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          input.status,
          input.staffNote ? normalizeText(input.staffNote, 300) : null,
          input.rejectionReason ? normalizeText(input.rejectionReason, 300) : null,
          ctx.userId,
          ctx.fullName,
          nowIso,
          nowIso,
          requestId,
          ctx.tenantId
        );

      if (input.status === 'rejete' && existing.requester_user_id !== ctx.userId) {
        const targetPage =
          existing.requester_role === 'parent'
            ? 'parent_documents'
            : existing.requester_role === 'enseignant'
            ? 'teacher_documents'
            : 'admin_documents';
        this.db
          .prepare(
            `INSERT INTO communication_notifications (
              id, tenant_id, recipient_user_id, type, title, description,
              target_page, target_sub_tab, target_id, is_read, read_at, created_at
            ) VALUES (?, ?, ?, 'parent_communication_failed', ?, ?, ?, 'requests', ?, 0, NULL, ?)`
          )
          .run(
            generateId('cnot'),
            ctx.tenantId,
            existing.requester_user_id,
            `Demande refusée : ${existing.request_code}`,
            normalizeText(input.rejectionReason, 300),
            targetPage,
            requestId,
            nowIso
          );
      }

      this.recordDocumentAudit(ctx, {
        requestId,
        action: `REQUEST_${input.status.toUpperCase()}`,
        details: `Demande ${existing.request_code} passée au statut ${input.status}`,
      });
    });

    return this.db.prepare(`SELECT * FROM document_requests WHERE id = ?`).get(requestId);
  }

  prepareDocumentFromRequest(
    ctx: SchoolActorContext,
    requestId: string,
    overrides: Record<string, unknown> = {}
  ) {
    if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN', 'Réservé à la Direction et Administration.');
    }

    const reqRow = this.db
      .prepare(`SELECT * FROM document_requests WHERE id = ? AND tenant_id = ?`)
      .get(requestId, ctx.tenantId) as
      | {
          id: string;
          document_type: string;
          student_id: string | null;
          teacher_id: string | null;
          academic_year_id: string | null;
          preferred_language: DocumentLanguage;
        }
      | undefined;
    if (!reqRow) throw new SaasError(404, 'REQUEST_NOT_FOUND', 'Demande introuvable.');

    return this.createDocument(ctx, {
      documentType: reqRow.document_type,
      studentId: reqRow.student_id,
      teacherId: reqRow.teacher_id,
      academicYearId: reqRow.academic_year_id,
      language: reqRow.preferred_language,
      requestId: reqRow.id,
      submitForValidation: Boolean(overrides.submitForValidation),
      visibleToParent: reqRow.student_id ? true : undefined,
      visibleToTeacher: reqRow.teacher_id ? true : undefined,
      ...overrides,
    });
  }

  // =========================================================================
  // 7. VUE PORTAIL PARENTS & PORTAIL ENSEIGNANTS ("MES DOCUMENTS")
  // =========================================================================

  getParentDocumentsWorkspace(ctx: SchoolActorContext, studentId?: string) {
    const docSettings = this.getDocumentSettings(ctx);
    const links = this.db
      .prepare(
        `SELECT psl.student_id, psl.relationship, psl.can_view_grades, psl.can_view_finance,
                s.student_code, s.first_name, s.last_name
         FROM parent_student_links psl
         JOIN students s ON s.id = psl.student_id AND s.tenant_id = psl.tenant_id
         WHERE psl.tenant_id = ? AND psl.user_id = ?
         ORDER BY s.last_name ASC, s.first_name ASC`
      )
      .all(ctx.tenantId, ctx.userId) as Array<{
      student_id: string;
      relationship: string;
      can_view_grades: number;
      can_view_finance: number;
      student_code: string;
      first_name: string;
      last_name: string;
    }>;

    const allowedStudentIds = links.map((l) => l.student_id);
    const targetId =
      studentId && allowedStudentIds.includes(studentId) ? studentId : allowedStudentIds[0] || '';

    const documents =
      allowedStudentIds.length > 0
        ? this.db
            .prepare(
              `SELECT gd.id, gd.reference_code, gd.document_type, gd.category, gd.student_id,
                      gd.beneficiary_name, gd.title, gd.rendered_subject, gd.language,
                      gd.status, gd.validated_by_name, gd.validated_at, gd.created_at,
                      ay.name AS academic_year_name, cls.name AS class_name
               FROM generated_documents gd
               LEFT JOIN academic_years ay ON ay.id = gd.academic_year_id
               LEFT JOIN classes cls ON cls.id = gd.class_id
               WHERE gd.tenant_id = ?
                 AND gd.status IN ('valide', 'archive')
                 AND gd.visible_to_parent = 1
                 AND gd.student_id IN (${allowedStudentIds.map(() => '?').join(',')})
                 ${targetId ? 'AND gd.student_id = ?' : ''}
               ORDER BY COALESCE(gd.validated_at, gd.created_at) DESC
               LIMIT 100`
            )
            .all(
              ctx.tenantId,
              ...allowedStudentIds,
              ...(targetId ? [targetId] : [])
            )
        : [];

    const requests = this.listDocumentRequests(ctx).items;
    const requestableTypes = DOCUMENT_TYPES_CATALOG.filter((d) => d.parentRequestable);

    return {
      allowParentRequests: docSettings.allowParentRequests,
      children: links,
      selectedStudentId: targetId,
      documents,
      requests,
      requestableTypes,
    };
  }

  getTeacherDocumentsWorkspace(ctx: SchoolActorContext) {
    const docSettings = this.getDocumentSettings(ctx);
    const docs = this.db
      .prepare(
        `SELECT gd.id, gd.reference_code, gd.document_type, gd.category, gd.teacher_id,
                gd.beneficiary_name, gd.title, gd.rendered_subject, gd.language,
                gd.status, gd.rejection_comment, gd.created_by_user_id, gd.validated_by_name,
                gd.validated_at, gd.created_at, ay.name AS academic_year_name
         FROM generated_documents gd
         LEFT JOIN academic_years ay ON ay.id = gd.academic_year_id
         WHERE gd.tenant_id = ?
           AND (
             gd.created_by_user_id = ?
             OR (
               gd.status IN ('valide', 'archive')
               AND gd.visible_to_teacher = 1
               AND (gd.teacher_id = ? OR gd.target_entity_type = 'school')
             )
           )
         ORDER BY gd.created_at DESC
         LIMIT 100`
      )
      .all(ctx.tenantId, ctx.userId, ctx.teacherId || '__none__');

    const requests = this.listDocumentRequests(ctx).items;

    return {
      allowTeacherDrafts: docSettings.allowTeacherDrafts,
      teacherId: ctx.teacherId,
      documents: docs,
      requests,
      requestableTypes: DOCUMENT_TYPES_CATALOG.filter((d) => d.teacherRequestable),
      draftableTypes: DOCUMENT_TYPES_CATALOG.filter((d) => d.teacherDraftAllowed),
    };
  }

  // =========================================================================
  // 8. VUE D'ENSEMBLE & JOURNAL D'AUDIT
  // =========================================================================

  getDocumentsOverview(ctx: SchoolActorContext) {
    this.ensureDefaultTemplates(ctx);
    const monthPrefix = new Date().toISOString().slice(0, 7);

    const statusRows = this.db
      .prepare(
        `SELECT status, COUNT(*) AS cnt
         FROM generated_documents
         WHERE tenant_id = ?
         GROUP BY status`
      )
      .all(ctx.tenantId) as Array<{ status: string; cnt: number }>;

    const byStatus: Record<string, number> = {};
    let totalGenerated = 0;
    for (const r of statusRows) {
      byStatus[r.status] = Number(r.cnt) || 0;
      totalGenerated += Number(r.cnt) || 0;
    }

    const monthRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM generated_documents
         WHERE tenant_id = ? AND substr(created_at, 1, 7) = ?`
      )
      .get(ctx.tenantId, monthPrefix) as { cnt: number };

    const reqRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM document_requests
         WHERE tenant_id = ? AND status IN ('en_attente', 'en_preparation')`
      )
      .get(ctx.tenantId) as { cnt: number };

    const templatesRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM document_templates WHERE tenant_id = ? AND status = 'active'`
      )
      .get(ctx.tenantId) as { cnt: number };

    const recentDocuments = this.listDocuments(ctx).items.slice(0, 8);
    const recentRequests = this.listDocumentRequests(ctx).items.slice(0, 8);

    const byCategoryRows = this.db
      .prepare(
        `SELECT category, COUNT(*) AS cnt
         FROM generated_documents
         WHERE tenant_id = ?
         GROUP BY category`
      )
      .all(ctx.tenantId) as Array<{ category: string; cnt: number }>;

    return {
      kpis: {
        totalGenerated,
        monthGenerated: Number(monthRow?.cnt) || 0,
        draftCount: byStatus.brouillon || 0,
        pendingValidation: byStatus.en_attente_validation || 0,
        validatedCount: byStatus.valide || 0,
        rejectedCount: byStatus.rejete || 0,
        archivedCount: byStatus.archive || 0,
        pendingRequests: Number(reqRow?.cnt) || 0,
        activeTemplatesCount: Number(templatesRow?.cnt) || 0,
      },
      byCategory: byCategoryRows,
      recentDocuments,
      recentRequests,
      catalog: DOCUMENT_TYPES_CATALOG,
      variablesHelp: DYNAMIC_VARIABLES_HELP,
    };
  }

  listDocumentAuditLogs(ctx: SchoolActorContext, limit = 80) {
    const cleanLimit = Math.max(1, Math.min(200, Number(limit) || 80));
    return this.db
      .prepare(
        `SELECT * FROM document_audit_logs
         WHERE tenant_id = ?
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(ctx.tenantId, cleanLimit);
  }

  private recordDocumentAudit(
    ctx: SchoolActorContext,
    payload: {
      documentId?: string;
      requestId?: string;
      templateId?: string;
      action: string;
      details: string;
    }
  ) {
    this.db
      .prepare(
        `INSERT INTO document_audit_logs (
          id, tenant_id, document_id, request_id, template_id,
          actor_user_id, actor_name, actor_role, action, details, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId('daud'),
        ctx.tenantId,
        payload.documentId || null,
        payload.requestId || null,
        payload.templateId || null,
        ctx.userId,
        ctx.fullName,
        ctx.schoolRole,
        payload.action,
        payload.details,
        new Date().toISOString()
      );
  }
}
