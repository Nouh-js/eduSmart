import type { DatabaseSync } from 'node:sqlite';

export function ensureCommunicationSchema(db: DatabaseSync): void {
  db.exec(`
    -- Annonces officielles de l'établissement
    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      category TEXT NOT NULL CHECK (
        category IN (
          'reunion',
          'vacances',
          'horaires',
          'sortie',
          'examens',
          'evenement',
          'administration',
          'general'
        )
      ),
      status TEXT NOT NULL CHECK (status IN ('brouillon', 'programmee', 'publiee', 'archivee')),
      publish_at TEXT,
      expires_at TEXT,
      published_at TEXT,
      author_user_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Ciblage des destinataires d'une annonce
    CREATE TABLE IF NOT EXISTS announcement_recipients (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      announcement_id TEXT NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL CHECK (
        target_type IN ('all', 'level', 'class', 'teachers', 'parents', 'group')
      ),
      target_value TEXT,
      target_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Pièces jointes des annonces
    CREATE TABLE IF NOT EXISTS announcement_attachments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      announcement_id TEXT NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_url TEXT NOT NULL,
      file_type TEXT,
      created_at TEXT NOT NULL
    );

    -- Conversations de messagerie interne (strictement multi-tenant)
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('direct', 'group', 'parent_thread')),
      student_id TEXT REFERENCES students(id) ON DELETE SET NULL,
      created_by_user_id TEXT NOT NULL,
      last_message_at TEXT,
      last_message_preview TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Participants autorisés d'une conversation
    CREATE TABLE IF NOT EXISTS conversation_participants (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      participant_type TEXT NOT NULL CHECK (participant_type IN ('school_user', 'guardian')),
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      guardian_id TEXT REFERENCES guardians(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      role_label TEXT NOT NULL,
      is_archived INTEGER NOT NULL DEFAULT 0,
      unread_count INTEGER NOT NULL DEFAULT 0,
      last_read_at TEXT,
      created_at TEXT NOT NULL
    );

    -- Messages d'une conversation
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_user_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Pièces jointes de messages
    CREATE TABLE IF NOT EXISTS message_attachments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_url TEXT NOT NULL,
      file_type TEXT,
      created_at TEXT NOT NULL
    );

    -- Communications ciblées avec les responsables légaux existants
    CREATE TABLE IF NOT EXISTS parent_communications (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT REFERENCES academic_years(id) ON DELETE SET NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      guardian_id TEXT NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (
        type IN (
          'absence',
          'retard',
          'reunion',
          'evenement',
          'devoir',
          'info_pedagogique',
          'info_administrative',
          'rappel_paiement'
        )
      ),
      channel TEXT NOT NULL CHECK (channel IN ('portail_parents', 'email', 'sms')),
      template_code TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      related_entity_type TEXT,
      related_entity_id TEXT,
      related_summary TEXT,
      scheduled_at TEXT,
      sent_at TEXT,
      status TEXT NOT NULL CHECK (status IN ('brouillon', 'en_attente', 'envoye', 'echec')),
      error_reason TEXT,
      created_by_user_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Notifications persistantes internes à l'établissement (module Communication)
    CREATE TABLE IF NOT EXISTS communication_notifications (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (
        type IN (
          'announcement_published',
          'message_received',
          'message_reply',
          'parent_communication_sent',
          'parent_communication_failed'
        )
      ),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      target_page TEXT NOT NULL,
      target_sub_tab TEXT NOT NULL,
      target_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      read_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_announcements_tenant ON announcements(tenant_id, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_announcement_recips ON announcement_recipients(tenant_id, announcement_id);
    CREATE INDEX IF NOT EXISTS idx_announcement_attach ON announcement_attachments(tenant_id, announcement_id);
    CREATE INDEX IF NOT EXISTS idx_conversations_tenant ON conversations(tenant_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_conv_part_user ON conversation_participants(tenant_id, user_id, conversation_id);
    CREATE INDEX IF NOT EXISTS idx_conv_part_conv ON conversation_participants(tenant_id, conversation_id);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(tenant_id, conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_msg_attach ON message_attachments(tenant_id, message_id);
    CREATE INDEX IF NOT EXISTS idx_parent_comm_tenant ON parent_communications(tenant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_parent_comm_student ON parent_communications(tenant_id, student_id, guardian_id);
    CREATE INDEX IF NOT EXISTS idx_comm_notif_user ON communication_notifications(tenant_id, recipient_user_id, is_read, created_at);
  `);
}
