import type { DatabaseSync } from 'node:sqlite';

export const SUPPORT_CATEGORIES = [
  { code: 'connexion', label: 'Problème de connexion' },
  { code: 'gestion_scolaire', label: 'Gestion scolaire' },
  { code: 'gestion_pedagogique', label: 'Gestion pédagogique' },
  { code: 'gestion_financiere', label: 'Gestion financière' },
  { code: 'portail_parents', label: 'Portail Parents' },
  { code: 'portail_enseignants', label: 'Portail Enseignants' },
  { code: 'importation_excel', label: 'Importation Excel' },
  { code: 'assistant_ia', label: 'Assistant IA' },
  { code: 'abonnement_saas', label: 'Abonnement SaaS' },
  { code: 'facturation_saas', label: 'Facturation SaaS' },
  { code: 'autre', label: 'Autre problème' },
] as const;

export type SupportCategoryCode = (typeof SUPPORT_CATEGORIES)[number]['code'];

export function ensureSupportSchema(db: DatabaseSync): void {
  db.exec(`
    -- Agents Support SaaS (distincts des utilisateurs école, gérés par le Super Admin)
    CREATE TABLE IF NOT EXISTS support_agents (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('super_admin', 'agent_support')),
      password_hash TEXT NOT NULL,
      specialty TEXT NOT NULL DEFAULT 'Général',
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive')) DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_sessions (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES support_agents(id) ON DELETE CASCADE,
      role_code TEXT NOT NULL CHECK (role_code IN ('super_admin', 'agent_support')),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Configuration des délais cibles par priorité (indicatifs tant que non contractualisés)
    CREATE TABLE IF NOT EXISTS support_sla_settings (
      priority TEXT PRIMARY KEY CHECK (priority IN ('faible', 'normale', 'haute', 'critique')),
      first_response_target_hours INTEGER NOT NULL,
      resolution_target_hours INTEGER NOT NULL,
      escalation_enabled INTEGER NOT NULL DEFAULT 1,
      sla_disclaimer TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Tickets d'assistance SaaS (isolation stricte par tenant_id)
    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      ticket_number TEXT UNIQUE NOT NULL,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_by_name TEXT NOT NULL,
      created_by_email TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      subject TEXT NOT NULL,
      category TEXT NOT NULL CHECK (
        category IN (
          'connexion',
          'gestion_scolaire',
          'gestion_pedagogique',
          'gestion_financiere',
          'portail_parents',
          'portail_enseignants',
          'importation_excel',
          'assistant_ia',
          'abonnement_saas',
          'facturation_saas',
          'autre'
        )
      ),
      description TEXT NOT NULL,
      priority TEXT NOT NULL CHECK (priority IN ('faible', 'normale', 'haute', 'critique')) DEFAULT 'normale',
      priority_reason TEXT,
      status TEXT NOT NULL CHECK (
        status IN ('nouveau', 'en_cours', 'en_attente_client', 'resolu', 'ferme')
      ) DEFAULT 'nouveau',
      assigned_agent_id TEXT,
      assigned_agent_name TEXT,
      assigned_agent_email TEXT,
      first_response_at TEXT,
      resolved_at TEXT,
      closed_at TEXT,
      client_confirmed_at TEXT,
      reopened_count INTEGER NOT NULL DEFAULT 0,
      last_activity_at TEXT NOT NULL,
      last_client_message_at TEXT,
      last_support_message_at TEXT,
      due_response_at TEXT,
      due_resolution_at TEXT,
      ai_assisted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Messages & notes internes (is_internal_note = 1 strictement masqué aux écoles clientes)
    CREATE TABLE IF NOT EXISTS support_messages (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      author_user_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL,
      author_scope TEXT NOT NULL CHECK (author_scope IN ('client', 'support', 'system')),
      is_internal_note INTEGER NOT NULL DEFAULT 0,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Pièces jointes sécurisées liées aux tickets et messages
    CREATE TABLE IF NOT EXISTS support_attachments (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
      message_id TEXT REFERENCES support_messages(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      content_base64 TEXT NOT NULL,
      uploaded_by_user_id TEXT NOT NULL,
      uploaded_by_name TEXT NOT NULL,
      is_internal_only INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- Historique des affectations et réaffectations
    CREATE TABLE IF NOT EXISTS support_assignments (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      assigned_to_id TEXT NOT NULL,
      assigned_to_name TEXT NOT NULL,
      assigned_by_id TEXT NOT NULL,
      assigned_by_name TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );

    -- Base de connaissances (Centre d'aide)
    CREATE TABLE IF NOT EXISTS knowledge_base_articles (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      audience TEXT NOT NULL CHECK (audience IN ('all', 'school_admin', 'teacher', 'parent')) DEFAULT 'all',
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK (status IN ('brouillon', 'publie', 'archive')) DEFAULT 'brouillon',
      author_name TEXT NOT NULL,
      view_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Guides d'utilisation structurés (pas à pas, FAQ)
    CREATE TABLE IF NOT EXISTS support_guides (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      audience TEXT NOT NULL CHECK (audience IN ('all', 'school_admin', 'teacher', 'parent')) DEFAULT 'all',
      summary TEXT NOT NULL,
      steps_json TEXT NOT NULL DEFAULT '[]',
      faq_items_json TEXT NOT NULL DEFAULT '[]',
      pdf_url TEXT,
      status TEXT NOT NULL CHECK (status IN ('brouillon', 'publie', 'archive')) DEFAULT 'brouillon',
      author_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Évaluations de satisfaction client (après résolution uniquement)
    CREATE TABLE IF NOT EXISTS support_ratings (
      id TEXT PRIMARY KEY,
      ticket_id TEXT UNIQUE NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      comment TEXT,
      rated_by_user_id TEXT NOT NULL,
      rated_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Journal chronologique d'activité sur les tickets
    CREATE TABLE IF NOT EXISTS support_activity_logs (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      actor_user_id TEXT,
      actor_name TEXT NOT NULL,
      actor_scope TEXT NOT NULL CHECK (actor_scope IN ('client', 'support', 'system')),
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      is_internal_only INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_support_tickets_tenant ON support_tickets(tenant_id, status, last_activity_at DESC);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_admin ON support_tickets(status, priority, last_activity_at DESC);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_agent ON support_tickets(assigned_agent_id, status);
    CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON support_messages(ticket_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_support_attach_ticket ON support_attachments(ticket_id, message_id);
    CREATE INDEX IF NOT EXISTS idx_support_activity_ticket ON support_activity_logs(ticket_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_kb_status_audience ON knowledge_base_articles(status, audience, category);
    CREATE INDEX IF NOT EXISTS idx_guides_status_audience ON support_guides(status, audience, category);
  `);

  seedSupportDefaults(db);
}

function seedSupportDefaults(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const insertSla = db.prepare(`
    INSERT OR IGNORE INTO support_sla_settings (
      priority, first_response_target_hours, resolution_target_hours, escalation_enabled, sla_disclaimer, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  const disclaimer =
    'Objectif indicatif interne de suivi (sous réserve des heures ouvrées et de la complexité technique).';

  insertSla.run('critique', 2, 12, 1, disclaimer, now);
  insertSla.run('haute', 4, 24, 1, disclaimer, now);
  insertSla.run('normale', 12, 48, 1, disclaimer, now);
  insertSla.run('faible', 24, 72, 0, disclaimer, now);

  const insertKb = db.prepare(`
    INSERT OR IGNORE INTO knowledge_base_articles (
      id, slug, title, category, audience, summary, content, tags_json, status, author_name, view_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'publie', 'Équipe Support EduSmart AI', 0, ?, ?)
  `);

  insertKb.run(
    'kb_activation_compte',
    'activer-compte-et-reinitialiser-mot-de-passe',
    'Activer un compte utilisateur et réinitialiser un mot de passe',
    'connexion',
    'all',
    'Procédure officielle pour activer une invitation EduSmart AI ou définir un nouveau mot de passe.',
    [
      '1. Ouvrez le lien sécurisé d’activation reçu lors de la création de votre espace établissement ou de votre compte personnel.',
      '2. Définissez un mot de passe personnel d’au moins 8 caractères.',
      '3. En cas d’oubli ultérieur, cliquez sur « Mot de passe oublié ? » sur l’écran de connexion pour générer un lien temporaire à usage unique.',
      '4. Si le lien a expiré (validité 48 h), demandez à votre Direction (ou au Support SaaS pour le compte Direction) de renvoyer une invitation.',
    ].join('\n\n'),
    JSON.stringify(['connexion', 'mot de passe', 'invitation', 'activation']),
    now,
    now
  );

  insertKb.run(
    'kb_import_excel',
    'preparer-et-importer-donnees-excel-csv',
    'Réussir l’importation Excel / CSV des élèves, classes et enseignants',
    'importation_excel',
    'school_admin',
    'Format des colonnes, encodage UTF-8, prévisualisation et résolution des doublons lors de l’importation.',
    [
      'Accédez à Administration > Importation de données.',
      '1. Choisissez le type de données (Élèves & responsables, Classes ou Enseignants).',
      '2. Téléchargez le modèle structuré ou importez votre fichier .xlsx / .csv (jusqu’à 8 Mo).',
      '3. Vérifiez le mappage automatique des colonnes (l’assistant IA peut aider à rapprocher les en-têtes ambigus sans transmettre de données personnelles).',
      '4. Corrigez les lignes signalées en anomalie dans l’aperçu avant de confirmer l’enregistrement.',
    ].join('\n\n'),
    JSON.stringify(['excel', 'csv', 'importation', 'élèves', 'classes']),
    now,
    now
  );

  insertKb.run(
    'kb_finance_scolarite',
    'configurer-frais-echeanciers-et-recus-scolarite',
    'Configurer les frais de scolarité, échéanciers, remises et reçus',
    'gestion_financiere',
    'school_admin',
    'Comment paramétrer les tarifs, générer les échéances et encaisser les paiements partiels ou complets.',
    [
      'Dans Gestion financière, commencez par vérifier vos catégories de frais (Inscription, Mensualité, Transport, Cantine, etc.) dans l’onglet Frais de scolarité.',
      'Attribuez ensuite des échéances individuelles ou groupées par classe depuis l’onglet Échéances, avec remise éventuelle.',
      'Lors de l’enregistrement d’un paiement (espèces, virement, chèque ou carte), un reçu numéroté est automatiquement généré et synchronisé avec le solde de l’élève et le Portail Parents.',
    ].join('\n\n'),
    JSON.stringify(['finance', 'frais', 'reçus', 'paiement', 'impayés']),
    now,
    now
  );

  insertKb.run(
    'kb_portail_parents_acces',
    'acceder-au-portail-parents-notes-absences-et-messages',
    'Portail Parents : consulter les bulletins, absences et contacter l’école',
    'portail_parents',
    'parent',
    'Guide rapide pour les familles : basculer entre enfants, justifier une absence et écrire à l’école.',
    [
      'Connectez-vous avec l’adresse email invitée par votre établissement.',
      '• Sélecteur « Choisir un enfant » en haut à droite : permet d’afficher instantanément les notes, moyennes, bulletins validés, absences et paiements de chaque enfant rattaché.',
      '• Absences : vous pouvez déposer un justificatif d’absence depuis la rubrique Suivi scolaire > Absences.',
      '• Contacter l’école : utilisez Communication > Messages pour échanger directement avec la Direction ou les enseignants de votre établissement.',
    ].join('\n\n'),
    JSON.stringify(['parents', 'bulletins', 'absences', 'messages']),
    now,
    now
  );

  insertKb.run(
    'kb_portail_enseignants',
    'saisie-notes-absences-et-devoirs-portail-enseignant',
    'Portail Enseignants : saisir les notes, l’appel et publier des devoirs',
    'portail_enseignants',
    'teacher',
    'Fonctionnement de l’espace enseignant isolé pour vos classes affectées.',
    [
      'Votre Portail Enseignant affiche uniquement les classes et matières qui vous sont affectées pour l’année scolaire sélectionnée.',
      '• Gestion pédagogique > Évaluations & Notes : créez une évaluation puis saisissez les notes sur le barème défini.',
      '• Gestion pédagogique > Absences : enregistrez l’appel quotidien par classe.',
      '• Gestion pédagogique > Devoirs : publiez les travaux à faire visibles immédiatement côté Portail Parents.',
    ].join('\n\n'),
    JSON.stringify(['enseignant', 'notes', 'appel', 'devoirs']),
    now,
    now
  );

  const insertGuide = db.prepare(`
    INSERT OR IGNORE INTO support_guides (
      id, slug, title, category, audience, summary, steps_json, faq_items_json, pdf_url, status, author_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'publie', 'Équipe Support EduSmart AI', ?, ?)
  `);

  insertGuide.run(
    'guide_demarrage_etablissement',
    'demarrage-rapide-etablissement',
    'Guide de démarrage : configurer votre établissement en 5 étapes',
    'gestion_scolaire',
    'school_admin',
    'Parcours complet de mise en service : paramètres, année scolaire, classes, enseignants, élèves et portails.',
    JSON.stringify([
      {
        title: '1. Paramètres de l’établissement',
        detail: 'Renseignez le nom officiel, le logo, la devise et les niveaux dans Administration > Paramètres établissement.',
      },
      {
        title: '2. Année scolaire et trimestres',
        detail: 'Créez ou activez votre année scolaire en cours ainsi que ses périodes (trimestres ou semestres) dans Gestion scolaire > Années scolaires.',
      },
      {
        title: '3. Importation ou création des classes & élèves',
        detail: 'Importez vos listes Excel/CSV depuis Administration > Importation de données ou saisissez-les manuellement.',
      },
      {
        title: '4. Affectation des enseignants',
        detail: 'Associez chaque enseignant à ses classes et matières, puis envoyez les invitations d’activation de compte.',
      },
      {
        title: '5. Automatisations & Documents',
        detail: 'Activez vos règles de notification (absences, bulletins, reçus) dans Administration > Paramètres > Automatisations.',
      },
    ]),
    JSON.stringify([
      {
        question: 'Puis-je tester une importation sans écraser mes données ?',
        answer: 'Oui. L’assistant d’importation affiche un aperçu complet de validation et signale les doublons avant toute écriture définitive.',
      },
      {
        question: 'Comment activer le Portail Parents ?',
        answer: 'Créez ou liez le compte parent depuis Administration > Utilisateurs & Rôles (rôle Parent) en l’associant à son ou ses élèves.',
      },
    ]),
    now,
    now
  );

  insertGuide.run(
    'guide_portail_famille',
    'guide-portail-parents',
    'Mode d’emploi du Portail Parents',
    'portail_parents',
    'parent',
    'Tout savoir pour suivre la scolarité, les absences, la facturation scolaire et les documents officiels.',
    JSON.stringify([
      {
        title: '1. Sélectionner un enfant',
        detail: 'Utilisez le menu « Choisir un enfant » dans la barre supérieure pour filtrer toutes les vues.',
      },
      {
        title: '2. Consulter bulletins et relevés',
        detail: 'Les bulletins validés par la direction apparaissent dans Suivi scolaire > Bulletins avec export PDF.',
      },
      {
        title: '3. Suivre les paiements scolaires',
        detail: 'Retrouvez vos échéances et téléchargez vos reçus numérotés dans Scolarité & Paiements.',
      },
      {
        title: '4. Écrire à l’établissement',
        detail: 'Pour toute question scolaire (absence, note, rendez-vous, frais), utilisez Communication > Messages.',
      },
    ]),
    JSON.stringify([
      {
        question: 'Pourquoi un bulletin n’apparaît pas encore ?',
        answer: 'Seuls les bulletins officiellement validés et publiés par la direction de votre établissement sont visibles sur le Portail Parents.',
      },
    ]),
    now,
    now
  );

  insertGuide.run(
    'guide_portail_enseignant',
    'guide-portail-enseignants',
    'Mode d’emploi du Portail Enseignants',
    'portail_enseignants',
    'teacher',
    'Prenez en main vos classes, évaluations, appels numériques et documents professionnels.',
    JSON.stringify([
      {
        title: '1. Vérifier vos classes affectées',
        detail: 'La rubrique Mes classes liste les groupes, matières et effectifs qui vous sont attribués.',
      },
      {
        title: '2. Créer et noter une évaluation',
        detail: 'Dans Gestion pédagogique > Évaluations puis Notes, créez le contrôle et saisissez les notes par élève.',
      },
      {
        title: '3. Faire l’appel en classe',
        detail: 'Enregistrez les absences et retards dans Gestion pédagogique > Absences ; l’administration est notifiée selon les règles de l’école.',
      },
    ]),
    JSON.stringify([
      {
        question: 'Comment demander une attestation de travail ?',
        answer: 'Rendez-vous dans Mes documents et utilisez le formulaire de demande de document administratif adressé à l’administration de votre école.',
      },
    ]),
    now,
    now
  );
}
