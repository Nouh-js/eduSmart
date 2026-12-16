export type ImportEntityType =
  | 'students'
  | 'teachers'
  | 'classes'
  | 'subjects'
  | 'guardians'
  | 'assignments'
  | 'tuition';

export interface ImportTargetFieldSpec {
  key: string;
  label: string;
  required: boolean;
  description: string;
  example: string;
  aliases: string[];
  /** Jetons / expressions normalisés interdits pour l'auto-mapping sur ce champ */
  exclusions?: string[];
}

export interface ImportEntitySchema {
  entityType: ImportEntityType;
  label: string;
  description: string;
  requiresAcademicYear: boolean;
  excludedHeaderTokens?: string[];
  fields: ImportTargetFieldSpec[];
  sampleRows: Array<Record<string, string>>;
}

const PARENT_EXCLUSIONS = [
  'parent',
  'parents',
  'tuteur',
  'tutrice',
  'responsable',
  'guardian',
  'mere',
  'pere',
  'famille',
];

const STUDENT_EXCLUSIONS = ['eleve', 'eleves', 'student', 'students', 'apprenant', 'pupil', 'enfant'];

const TEACHER_EXCLUSIONS = ['enseignant', 'enseignante', 'professeur', 'prof', 'teacher', 'formateur'];

const SUBJECT_EXCLUSIONS = ['matiere', 'discipline', 'subject', 'cours'];

export const STUDENT_IMPORT_SCHEMA: ImportEntitySchema = {
  entityType: 'students',
  label: 'Élèves',
  description:
    'Importez vos élèves avec leur classe d’affectation et, optionnellement, les coordonnées de leur responsable légal.',
  requiresAcademicYear: true,
  fields: [
    {
      key: 'lastName',
      label: 'Nom de l’élève',
      required: true,
      description: 'Nom de famille de l’élève',
      example: 'Bennani',
      aliases: [
        'nom',
        'nom eleve',
        'nom de famille',
        'last name',
        'lastname',
        'surname',
        'family name',
        'nom apprenant',
      ],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS, 'classe', 'matiere'],
    },
    {
      key: 'firstName',
      label: 'Prénom de l’élève',
      required: true,
      description: 'Prénom de l’élève',
      example: 'Yanis',
      aliases: [
        'prenom',
        'prenom eleve',
        'first name',
        'firstname',
        'given name',
        'prenom apprenant',
      ],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'studentCode',
      label: 'Matricule / Code élève',
      required: false,
      description: 'Code unique (généré automatiquement si vide)',
      example: 'STU-2026-001',
      aliases: ['matricule', 'code eleve', 'id eleve', 'code', 'massar', 'code massar', 'student code'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS, 'employe', 'matiere'],
    },
    {
      key: 'birthDate',
      label: 'Date de naissance',
      required: false,
      description: 'Format YYYY-MM-DD ou DD/MM/YYYY',
      example: '2012-05-14',
      aliases: ['date naissance', 'date de naissance', 'naissance', 'ne le', 'dob', 'birth date', 'birthdate'],
      exclusions: ['inscription', 'echeance', 'paiement'],
    },
    {
      key: 'gender',
      label: 'Genre / Sexe',
      required: false,
      description: 'M / F / N (ou Garçon / Fille)',
      example: 'M',
      aliases: ['sexe', 'genre', 'gender', 'civilite'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'className',
      label: 'Classe d’affectation',
      required: false,
      description: 'Nom exact d’une classe existante (ex : 6ème A)',
      example: '6ème A',
      aliases: ['classe', 'niveau classe', 'groupe', 'class', 'class name', 'salle', 'division'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS, ...SUBJECT_EXCLUSIONS],
    },
    {
      key: 'internalNumber',
      label: 'Numéro interne',
      required: false,
      description: 'Référence administrative interne',
      example: 'INT-402',
      aliases: ['numero interne', 'num interne', 'ref interne', 'dossier'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'guardianName',
      label: 'Responsable légal',
      required: false,
      description: 'Nom complet du parent ou tuteur principal',
      example: 'Nadia Bennani',
      aliases: ['responsable', 'responsable legal', 'parent', 'nom parent', 'tuteur', 'nom tuteur', 'guardian'],
      exclusions: [...STUDENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'guardianRelationship',
      label: 'Lien de parenté',
      required: false,
      description: 'Mère, Père, Tuteur...',
      example: 'Mère',
      aliases: ['lien parente', 'relation', 'parente', 'relationship'],
      exclusions: [...TEACHER_EXCLUSIONS],
    },
    {
      key: 'guardianPhone',
      label: 'Téléphone responsable',
      required: false,
      description: 'Numéro de téléphone du responsable légal',
      example: '+212 6 12 34 56 78',
      aliases: ['telephone', 'tel', 'gsm', 'mobile', 'portable', 'phone', 'tel parent', 'telephone parent', 'tel tuteur', 'telephone responsable'],
      exclusions: [...STUDENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'guardianEmail',
      label: 'Email responsable',
      required: false,
      description: 'Adresse email du responsable légal',
      example: 'nadia.bennani@exemple.ma',
      aliases: ['email', 'email parent', 'email responsable', 'adresse electronique', 'courriel', 'mail', 'e mail', 'guardian email'],
      exclusions: [...STUDENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
  ],
  sampleRows: [
    {
      lastName: 'Bennani',
      firstName: 'Yanis',
      studentCode: 'STU-2026-001',
      birthDate: '2013-04-12',
      gender: 'M',
      className: '6ème A',
      internalNumber: 'INT-101',
      guardianName: 'Nadia Bennani',
      guardianRelationship: 'Mère',
      guardianPhone: '+212 6 11 22 33 44',
      guardianEmail: 'nadia.bennani@exemple.ma',
    },
    {
      lastName: 'Alami',
      firstName: 'Salma',
      studentCode: 'STU-2026-002',
      birthDate: '2013-09-23',
      gender: 'F',
      className: '6ème A',
      internalNumber: 'INT-102',
      guardianName: 'Karim Alami',
      guardianRelationship: 'Père',
      guardianPhone: '+212 6 55 66 77 88',
      guardianEmail: 'karim.alami@exemple.ma',
    },
  ],
};

export const TEACHER_IMPORT_SCHEMA: ImportEntitySchema = {
  entityType: 'teachers',
  label: 'Enseignants',
  description: 'Importez le corps professoral avec spécialité, niveaux enseignés, coordonnées et classes existantes.',
  requiresAcademicYear: false,
  fields: [
    {
      key: 'lastName',
      label: 'Nom de l’enseignant',
      required: true,
      description: 'Nom de famille de l’enseignant',
      example: 'El Idrissi',
      aliases: ['nom', 'nom enseignant', 'nom de famille', 'last name', 'lastname', 'nom professeur', 'nom prof'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, 'classe', 'matiere', 'ecole'],
    },
    {
      key: 'firstName',
      label: 'Prénom de l’enseignant',
      required: true,
      description: 'Prénom de l’enseignant',
      example: 'Samir',
      aliases: ['prenom', 'prenom enseignant', 'first name', 'firstname', 'prenom professeur', 'prenom prof'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
    {
      key: 'email',
      label: 'Email professionnel',
      required: true,
      description: 'Adresse email unique de l’enseignant',
      example: 's.elidrissi@ecole.ma',
      aliases: ['email', 'email pro', 'email professionnel', 'email enseignant', 'adresse electronique', 'courriel', 'mail', 'e mail'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
    {
      key: 'phone',
      label: 'Téléphone',
      required: false,
      description: 'Numéro GSM / fixe de l’enseignant',
      example: '+212 6 22 33 44 55',
      aliases: ['telephone', 'telephone enseignant', 'tel', 'tel pro', 'gsm', 'mobile', 'portable', 'phone'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
    {
      key: 'specialty',
      label: 'Spécialité / Discipline',
      required: true,
      description: 'Matière principale enseignée',
      example: 'Mathématiques',
      aliases: ['specialite', 'matiere', 'matieres', 'discipline', 'specialty', 'subject'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
    {
      key: 'levels',
      label: 'Niveaux enseignés',
      required: false,
      description: 'Séparés par virgule ou point-virgule',
      example: 'Collège, Lycée',
      aliases: ['niveaux', 'niveau', 'niveaux enseignes', 'cycles', 'levels'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
    {
      key: 'classes',
      label: 'Classes attribuées',
      required: false,
      description: 'Classes existantes séparées par « ; » ou « , » (jamais créées automatiquement)',
      example: '6ème A; 6ème B',
      aliases: ['classes', 'classe', 'classes attribuees', 'classes affectees', 'assigned classes'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, ...SUBJECT_EXCLUSIONS],
    },
    {
      key: 'employeeCode',
      label: 'Matricule employé',
      required: false,
      description: 'Généré automatiquement si vide',
      example: 'TCH-2026-01',
      aliases: ['matricule', 'matricule employe', 'matricule enseignant', 'code employe', 'code enseignant', 'employee code'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, 'massar', 'matiere'],
    },
  ],
  sampleRows: [
    {
      lastName: 'El Idrissi',
      firstName: 'Samir',
      email: 's.elidrissi@ecole.ma',
      phone: '+212 6 22 33 44 55',
      specialty: 'Mathématiques',
      levels: 'Collège, Lycée',
      classes: '6ème A',
      employeeCode: 'TCH-001',
    },
    {
      lastName: 'Mansouri',
      firstName: 'Leila',
      email: 'l.mansouri@ecole.ma',
      phone: '+212 6 33 44 55 66',
      specialty: 'Français',
      levels: 'Primaire, Collège',
      classes: '6ème A; CM2 B',
      employeeCode: 'TCH-002',
    },
  ],
};

export const CLASS_IMPORT_SCHEMA: ImportEntitySchema = {
  entityType: 'classes',
  label: 'Classes',
  description: 'Importez les classes de l’année scolaire active avec leur niveau, capacité et professeur principal.',
  requiresAcademicYear: true,
  fields: [
    {
      key: 'name',
      label: 'Nom de la classe',
      required: true,
      description: 'Intitulé unique sur l’année scolaire',
      example: '6ème A',
      aliases: ['classe', 'nom classe', 'nom de la classe', 'nom', 'groupe', 'division', 'class name'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, ...SUBJECT_EXCLUSIONS, 'ecole'],
    },
    {
      key: 'level',
      label: 'Niveau',
      required: true,
      description: 'Primaire, Collège, Lycée ou niveau précis',
      example: 'Collège',
      aliases: ['niveau', 'cycle', 'level', 'degre'],
      exclusions: [...PARENT_EXCLUSIONS],
    },
    {
      key: 'sectionGroup',
      label: 'Section / Filière',
      required: false,
      description: 'Section ou groupe pédagogique',
      example: 'Sciences',
      aliases: ['section', 'filiere', 'branche', 'section group'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
    {
      key: 'maxCapacity',
      label: 'Capacité maximale',
      required: false,
      description: 'Nombre maximal d’élèves (défaut 30)',
      example: '32',
      aliases: ['capacite', 'capacite maximale', 'effectif max', 'max capacity', 'places'],
    },
    {
      key: 'homeroomTeacherEmail',
      label: 'Email professeur principal',
      required: false,
      description: 'Email d’un enseignant déjà enregistré',
      example: 's.elidrissi@ecole.ma',
      aliases: ['professeur principal', 'enseignant principal', 'email enseignant', 'email professeur principal', 'titulaire', 'homeroom'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
  ],
  sampleRows: [
    {
      name: '6ème A',
      level: 'Collège',
      sectionGroup: 'Général',
      maxCapacity: '30',
      homeroomTeacherEmail: 's.elidrissi@ecole.ma',
    },
    {
      name: 'CM2 B',
      level: 'Primaire',
      sectionGroup: 'Bilingue',
      maxCapacity: '28',
      homeroomTeacherEmail: '',
    },
  ],
};

export const SUBJECT_IMPORT_SCHEMA: ImportEntitySchema = {
  entityType: 'subjects',
  label: 'Matières',
  description: 'Importez les matières scolaires avec leur code, niveau et coefficient par défaut.',
  requiresAcademicYear: false,
  fields: [
    {
      key: 'name',
      label: 'Nom de la matière',
      required: true,
      description: 'Intitulé complet de la discipline',
      example: 'Mathématiques',
      aliases: ['matiere', 'nom matiere', 'nom de la matiere', 'discipline', 'intitule', 'nom', 'subject'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS, 'classe'],
    },
    {
      key: 'code',
      label: 'Code matière',
      required: false,
      description: 'Code court (généré si vide)',
      example: 'MATH',
      aliases: ['code', 'code matiere', 'abreviation', 'sigle'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS, 'massar', 'employe'],
    },
    {
      key: 'level',
      label: 'Niveau',
      required: true,
      description: 'Cycle ou niveau concerné',
      example: 'Collège',
      aliases: ['niveau', 'cycle', 'level'],
      exclusions: [...PARENT_EXCLUSIONS],
    },
    {
      key: 'coefficient',
      label: 'Coefficient',
      required: false,
      description: 'Coefficient de référence (ex: 3)',
      example: '4',
      aliases: ['coefficient', 'coeff', 'coef', 'poids'],
    },
  ],
  sampleRows: [
    { name: 'Mathématiques', code: 'MATH', level: 'Collège', coefficient: '4' },
    { name: 'Physique-Chimie', code: 'PHYS', level: 'Collège', coefficient: '3' },
  ],
};

export const GUARDIAN_IMPORT_SCHEMA: ImportEntitySchema = {
  entityType: 'guardians',
  label: 'Responsables légaux',
  description: 'Associez des parents ou tuteurs légaux aux élèves existants sans dupliquer les profils parents.',
  requiresAcademicYear: false,
  fields: [
    {
      key: 'studentCode',
      label: 'Matricule élève',
      required: false,
      description: 'Matricule exact (ou fournir Nom + Prénom élève)',
      example: 'STU-2026-001',
      aliases: ['matricule eleve', 'code eleve', 'matricule', 'student code', 'id eleve', 'massar'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS, 'employe'],
    },
    {
      key: 'studentLastName',
      label: 'Nom élève',
      required: false,
      description: 'Nom de l’élève si matricule non fourni',
      example: 'Bennani',
      aliases: ['nom eleve', 'eleve nom', 'student last name'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'studentFirstName',
      label: 'Prénom élève',
      required: false,
      description: 'Prénom de l’élève si matricule non fourni',
      example: 'Yanis',
      aliases: ['prenom eleve', 'eleve prenom', 'student first name'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'fullName',
      label: 'Nom complet du responsable',
      required: true,
      description: 'Nom et prénom du parent / tuteur',
      example: 'Nadia Bennani',
      aliases: ['responsable', 'responsable legal', 'nom complet', 'nom complet du responsable', 'nom parent', 'parent', 'tuteur', 'full name'],
      exclusions: [...STUDENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'relationship',
      label: 'Lien de parenté',
      required: false,
      description: 'Mère, Père, Tuteur...',
      example: 'Mère',
      aliases: ['lien', 'lien parente', 'lien de parente', 'relation', 'relationship', 'qualite'],
      exclusions: [...TEACHER_EXCLUSIONS],
    },
    {
      key: 'phone',
      label: 'Téléphone',
      required: true,
      description: 'Numéro de téléphone joignable du responsable',
      example: '+212 6 11 22 33 44',
      aliases: ['telephone', 'telephone parent', 'telephone responsable', 'tel', 'gsm', 'mobile', 'portable', 'phone'],
      exclusions: [...STUDENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'email',
      label: 'Email',
      required: false,
      description: 'Adresse email du responsable',
      example: 'nadia.bennani@exemple.ma',
      aliases: ['email', 'email parent', 'email responsable', 'adresse electronique', 'courriel', 'mail'],
      exclusions: [...STUDENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'isPrimary',
      label: 'Contact principal',
      required: false,
      description: 'Oui / Non',
      example: 'Oui',
      aliases: ['principal', 'contact principal', 'is primary'],
    },
    {
      key: 'authorizedPickup',
      label: 'Autorisé sortie',
      required: false,
      description: 'Oui / Non',
      example: 'Oui',
      aliases: ['autorise sortie', 'autorise', 'recuperation', 'authorized pickup'],
    },
  ],
  sampleRows: [
    {
      studentCode: 'STU-2026-001',
      studentLastName: 'Bennani',
      studentFirstName: 'Yanis',
      fullName: 'Nadia Bennani',
      relationship: 'Mère',
      phone: '+212 6 11 22 33 44',
      email: 'nadia.bennani@exemple.ma',
      isPrimary: 'Oui',
      authorizedPickup: 'Oui',
    },
  ],
};

export const ASSIGNMENT_IMPORT_SCHEMA: ImportEntitySchema = {
  entityType: 'assignments',
  label: 'Affectations pédagogiques',
  description: 'Associez les enseignants aux classes et matières existantes pour l’année scolaire sélectionnée.',
  requiresAcademicYear: true,
  fields: [
    {
      key: 'teacherEmail',
      label: 'Email enseignant',
      required: false,
      description: 'Email exact de l’enseignant (ou fournir Matricule enseignant)',
      example: 's.elidrissi@ecole.ma',
      aliases: ['email enseignant', 'email professeur', 'email', 'email pro', 'teacher email'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
    {
      key: 'teacherCode',
      label: 'Matricule enseignant',
      required: false,
      description: 'Matricule employé (si email non fourni)',
      example: 'TCH-001',
      aliases: ['matricule enseignant', 'code enseignant', 'code employe', 'matricule', 'teacher code'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, 'massar'],
    },
    {
      key: 'className',
      label: 'Classe',
      required: true,
      description: 'Nom exact d’une classe existante',
      example: '6ème A',
      aliases: ['classe', 'nom classe', 'class', 'class name'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, ...SUBJECT_EXCLUSIONS],
    },
    {
      key: 'subjectName',
      label: 'Matière',
      required: true,
      description: 'Nom ou code d’une matière existante',
      example: 'Mathématiques',
      aliases: ['matiere', 'nom matiere', 'discipline', 'subject', 'subject name'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS, 'classe'],
    },
    {
      key: 'isHomeroom',
      label: 'Professeur principal',
      required: false,
      description: 'Oui / Non',
      example: 'Non',
      aliases: ['professeur principal', 'prof principal', 'titulaire', 'homeroom', 'principal'],
      exclusions: [...PARENT_EXCLUSIONS, ...STUDENT_EXCLUSIONS],
    },
  ],
  sampleRows: [
    {
      teacherEmail: 's.elidrissi@ecole.ma',
      teacherCode: 'TCH-001',
      className: '6ème A',
      subjectName: 'Mathématiques',
      isHomeroom: 'Oui',
    },
  ],
};

export const TUITION_IMPORT_SCHEMA: ImportEntitySchema = {
  entityType: 'tuition',
  label: 'Frais de scolarité',
  description: 'Importez les échéances de frais attribuées aux élèves (avec remise éventuelle).',
  requiresAcademicYear: true,
  fields: [
    {
      key: 'studentCode',
      label: 'Matricule élève',
      required: false,
      description: 'Matricule exact (ou Nom + Prénom élève)',
      example: 'STU-2026-001',
      aliases: ['matricule eleve', 'code eleve', 'matricule', 'student code'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'studentLastName',
      label: 'Nom élève',
      required: false,
      description: 'Nom de l’élève si matricule absent',
      example: 'Bennani',
      aliases: ['nom eleve', 'eleve nom', 'nom'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'studentFirstName',
      label: 'Prénom élève',
      required: false,
      description: 'Prénom de l’élève si matricule absent',
      example: 'Yanis',
      aliases: ['prenom eleve', 'eleve prenom', 'prenom'],
      exclusions: [...PARENT_EXCLUSIONS, ...TEACHER_EXCLUSIONS],
    },
    {
      key: 'feeTypeName',
      label: 'Type de frais',
      required: false,
      description: 'Catégorie ou intitulé du barème (ex : Mensualité)',
      example: 'Mensualité',
      aliases: ['type de frais', 'type frais', 'categorie', 'frais', 'fee type'],
    },
    {
      key: 'label',
      label: 'Libellé de l’échéance',
      required: true,
      description: 'Ex : Scolarité Octobre 2026',
      example: 'Scolarité Trimestre 1',
      aliases: ['libelle', 'intitule', 'motif', 'echeance', 'description', 'label'],
    },
    {
      key: 'baseAmount',
      label: 'Montant brut',
      required: true,
      description: 'Montant positif en devise établissement',
      example: '2500',
      aliases: ['montant', 'montant brut', 'tarif', 'prix', 'somme', 'amount', 'base amount'],
    },
    {
      key: 'discountAmount',
      label: 'Remise',
      required: false,
      description: 'Montant de réduction (défaut 0)',
      example: '200',
      aliases: ['remise', 'reduction', 'bourse', 'discount'],
    },
    {
      key: 'dueDate',
      label: 'Date d’échéance',
      required: true,
      description: 'Format YYYY-MM-DD ou DD/MM/YYYY',
      example: '2026-10-05',
      aliases: ['date echeance', 'echeance date', 'date limite', 'due date', 'date'],
    },
    {
      key: 'notes',
      label: 'Notes',
      required: false,
      description: 'Commentaire administratif optionnel',
      example: 'Paiement trimestriel',
      aliases: ['notes', 'commentaire', 'observation', 'remarque'],
    },
  ],
  sampleRows: [
    {
      studentCode: 'STU-2026-001',
      studentLastName: 'Bennani',
      studentFirstName: 'Yanis',
      feeTypeName: 'Mensualité',
      label: 'Scolarité Trimestre 1',
      baseAmount: '2500',
      discountAmount: '0',
      dueDate: '2026-10-05',
      notes: 'Tarif standard',
    },
  ],
};

export const IMPORT_ENTITY_SCHEMAS: Record<ImportEntityType, ImportEntitySchema> = {
  students: STUDENT_IMPORT_SCHEMA,
  teachers: TEACHER_IMPORT_SCHEMA,
  classes: CLASS_IMPORT_SCHEMA,
  subjects: SUBJECT_IMPORT_SCHEMA,
  guardians: GUARDIAN_IMPORT_SCHEMA,
  assignments: ASSIGNMENT_IMPORT_SCHEMA,
  tuition: TUITION_IMPORT_SCHEMA,
};

export function normalizeHeaderToken(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_/\-.'’()+:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isHeaderExcludedForField(
  normHeader: string,
  schema: ImportEntitySchema,
  field: ImportTargetFieldSpec
): boolean {
  if (!normHeader) return true;
  const headerTokens = new Set(normHeader.split(' ').filter(Boolean));
  const checkList = [...(schema.excludedHeaderTokens || []), ...(field.exclusions || [])];
  for (const rawEx of checkList) {
    const ex = normalizeHeaderToken(rawEx);
    if (!ex) continue;
    if (ex.includes(' ')) {
      if (normHeader.includes(ex)) return true;
    } else if (headerTokens.has(ex)) {
      return true;
    }
  }
  return false;
}

const GENERIC_SHORT_TOKENS = new Set(['nom', 'tel', 'mail', 'code', 'id', 'date', 'email', 'phone']);
const ALL_DOMAIN_QUALIFIERS = new Set([
  ...PARENT_EXCLUSIONS,
  ...STUDENT_EXCLUSIONS,
  ...TEACHER_EXCLUSIONS,
  ...SUBJECT_EXCLUSIONS,
  'classe',
  'classes',
  'ecole',
  'employe',
  'urgence',
  'banque',
  'facture',
]);

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

export interface ColumnMappingSuggestion {
  sourceColumn: string;
  targetField: string | null;
  confidence: number;
  strategy: 'tenant_memory' | 'exact_alias' | 'fuzzy_alias' | 'ai_header_hint' | 'unmapped';
}

export function suggestColumnMappingsLocal(
  entityType: ImportEntityType,
  headers: string[],
  tenantMemory: Map<string, string>
): ColumnMappingSuggestion[] {
  const schema = IMPORT_ENTITY_SCHEMAS[entityType];
  const fieldByKey = new Map(schema.fields.map((f) => [f.key, f]));
  const usedTargets = new Set<string>();
  const suggestions: ColumnMappingSuggestion[] = headers.map((h) => ({
    sourceColumn: h,
    targetField: null,
    confidence: 0,
    strategy: 'unmapped',
  }));

  // Passe 1 : mémoire du tenant + correspondances exactes (clé ou alias) avec exclusions strictes
  for (let i = 0; i < headers.length; i++) {
    const raw = headers[i];
    const norm = normalizeHeaderToken(raw);
    if (!norm) continue;

    const remembered = tenantMemory.get(norm);
    const rememberedField = remembered ? fieldByKey.get(remembered) : undefined;
    if (
      remembered &&
      rememberedField &&
      !usedTargets.has(remembered) &&
      !isHeaderExcludedForField(norm, schema, rememberedField)
    ) {
      suggestions[i] = {
        sourceColumn: raw,
        targetField: remembered,
        confidence: 1,
        strategy: 'tenant_memory',
      };
      usedTargets.add(remembered);
      continue;
    }

    let matchedKey: string | null = null;
    for (const f of schema.fields) {
      if (usedTargets.has(f.key)) continue;
      if (isHeaderExcludedForField(norm, schema, f)) continue;
      if (
        normalizeHeaderToken(f.key) === norm ||
        normalizeHeaderToken(f.label) === norm ||
        f.aliases.some((al) => normalizeHeaderToken(al) === norm)
      ) {
        matchedKey = f.key;
        break;
      }
    }
    if (matchedKey) {
      suggestions[i] = {
        sourceColumn: raw,
        targetField: matchedKey,
        confidence: 0.98,
        strategy: 'exact_alias',
      };
      usedTargets.add(matchedKey);
    }
  }

  // Passe 2 : similarité fuzzy / inclusion de jetons avec exclusions strictes et garde sur jetons génériques
  for (let i = 0; i < headers.length; i++) {
    if (suggestions[i].targetField) continue;
    const norm = normalizeHeaderToken(headers[i]);
    if (!norm) continue;
    const normTokens = norm.split(' ').filter(Boolean);
    const headerHasDomainQualifier = normTokens.some((t) => ALL_DOMAIN_QUALIFIERS.has(t));

    let bestField: string | null = null;
    let bestScore = 0;

    for (const f of schema.fields) {
      if (usedTargets.has(f.key)) continue;
      if (isHeaderExcludedForField(norm, schema, f)) continue;

      const candidates = [f.label, ...f.aliases].map(normalizeHeaderToken);
      for (const cand of candidates) {
        if (!cand) continue;
        // Éviter qu'un alias générique court ("nom", "email", "tel", "code") n'absorbe un en-tête qualifié multi-mots
        if (normTokens.length > 1 && GENERIC_SHORT_TOKENS.has(cand) && headerHasDomainQualifier) {
          continue;
        }
        let score = 0;
        if (norm.includes(cand) || cand.includes(norm)) {
          const minLen = Math.min(norm.length, cand.length);
          const maxLen = Math.max(norm.length, cand.length);
          if (minLen >= 3) {
            score = 0.72 + 0.2 * (minLen / Math.max(1, maxLen));
          }
        } else {
          const dist = levenshtein(norm, cand);
          const maxLen = Math.max(norm.length, cand.length);
          const sim = 1 - dist / Math.max(1, maxLen);
          if (sim >= 0.74) score = sim * 0.9;
        }
        if (score > bestScore) {
          bestScore = score;
          bestField = f.key;
        }
      }
    }

    if (bestField && bestScore >= 0.68) {
      suggestions[i] = {
        sourceColumn: headers[i],
        targetField: bestField,
        confidence: Math.round(bestScore * 100) / 100,
        strategy: 'fuzzy_alias',
      };
      usedTargets.add(bestField);
    }
  }

  return suggestions;
}

/**
 * Assistance IA strictement anonymisée (en-têtes uniquement, JAMAIS les lignes de données élèves/PII)
 * activée uniquement si GEMINI_API_KEY est configurée côté serveur.
 */
export async function suggestAmbiguousHeadersWithAI(
  entityType: ImportEntityType,
  currentSuggestions: ColumnMappingSuggestion[]
): Promise<ColumnMappingSuggestion[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return currentSuggestions;

  const unmapped = currentSuggestions.filter((s) => !s.targetField).map((s) => s.sourceColumn);
  if (unmapped.length === 0) return currentSuggestions;

  const schema = IMPORT_ENTITY_SCHEMAS[entityType];
  const fieldByKey = new Map(schema.fields.map((f) => [f.key, f]));
  const used = new Set(currentSuggestions.map((s) => s.targetField).filter(Boolean) as string[]);
  const availableFields = schema.fields
    .filter((f) => !used.has(f.key))
    .map((f) => ({ key: f.key, label: f.label, description: f.description }));

  if (availableFields.length === 0) return currentSuggestions;

  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      `Type d'entité cible : ${schema.label} (${schema.entityType}).`,
      'Associe uniquement les noms de colonnes bruts suivants aux clés de champs cibles disponibles.',
      'NE JAMAIS associer une colonne parent/tuteur ou élève à un champ enseignant (et inversement).',
      'Retourne null si la colonne ne correspond pas clairement à un champ cible de cette entité.',
      'Retourne uniquement un objet JSON plat { "NomColonne": "targetKeyOrNull" }.',
      `Colonnes non associées: ${JSON.stringify(unmapped)}`,
      `Champs disponibles: ${JSON.stringify(availableFields)}`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });

    const text = response.text || '{}';
    const parsed = JSON.parse(text) as Record<string, string | null>;
    const validKeys = new Set(availableFields.map((f) => f.key));

    return currentSuggestions.map((item) => {
      if (item.targetField) return item;
      const suggested = parsed[item.sourceColumn];
      const targetFieldObj = suggested ? fieldByKey.get(suggested) : undefined;
      if (
        suggested &&
        targetFieldObj &&
        validKeys.has(suggested) &&
        !used.has(suggested) &&
        !isHeaderExcludedForField(normalizeHeaderToken(item.sourceColumn), schema, targetFieldObj)
      ) {
        used.add(suggested);
        return {
          sourceColumn: item.sourceColumn,
          targetField: suggested,
          confidence: 0.78,
          strategy: 'ai_header_hint',
        };
      }
      return item;
    });
  } catch {
    return currentSuggestions;
  }
}
