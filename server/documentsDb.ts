import type { DatabaseSync } from 'node:sqlite';

export function ensureDocumentsSchema(db: DatabaseSync): void {
  db.exec(`
    -- Paramètres documentaires par établissement (multi-tenant)
    CREATE TABLE IF NOT EXISTS document_settings (
      tenant_id TEXT PRIMARY KEY REFERENCES schools(tenant_id) ON DELETE CASCADE,
      reference_format TEXT NOT NULL DEFAULT '{PREFIX}-{YEAR}-{SEQ}',
      reference_prefix_map_json TEXT NOT NULL DEFAULT '{}',
      header_line TEXT,
      footer_line TEXT,
      director_name TEXT,
      director_title TEXT NOT NULL DEFAULT 'La Direction',
      stamp_label TEXT DEFAULT 'Cachet de l’établissement',
      show_stamp_block INTEGER NOT NULL DEFAULT 1,
      require_direction_validation INTEGER NOT NULL DEFAULT 1,
      allow_teacher_drafts INTEGER NOT NULL DEFAULT 1,
      allow_parent_requests INTEGER NOT NULL DEFAULT 1,
      retention_days INTEGER NOT NULL DEFAULT 1825,
      disclaimer_text TEXT DEFAULT 'Document généré par l’établissement à partir des modèles configurés en interne.',
      updated_by_name TEXT,
      updated_at TEXT NOT NULL
    );

    -- Modèles de documents personnalisables par établissement
    CREATE TABLE IF NOT EXISTS document_templates (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      document_type TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('eleve', 'administratif', 'enseignant')),
      description TEXT,
      subject_template TEXT NOT NULL,
      header_text TEXT,
      body_template TEXT NOT NULL,
      footer_text TEXT,
      language TEXT NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'ar', 'fr_ar')),
      layout_style TEXT NOT NULL DEFAULT 'institutionnel' CHECK (layout_style IN ('institutionnel', 'sobre', 'bilingue')),
      show_logo INTEGER NOT NULL DEFAULT 1,
      show_signature_block INTEGER NOT NULL DEFAULT 1,
      signature_label TEXT DEFAULT 'Signature autorisée',
      signatory_name TEXT,
      stamp_label TEXT,
      show_stamp_placeholder INTEGER NOT NULL DEFAULT 1,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_system INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
      created_by_user_id TEXT,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, code)
    );

    -- Compteurs atomiques de numérotation par préfixe et année
    CREATE TABLE IF NOT EXISTS document_counters (
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      prefix TEXT NOT NULL,
      year_num INTEGER NOT NULL,
      last_seq INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (tenant_id, prefix, year_num)
    );

    -- Demandes de documents (Parents, Enseignants, Administration)
    CREATE TABLE IF NOT EXISTS document_requests (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      request_code TEXT NOT NULL,
      requester_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      requester_name TEXT NOT NULL,
      requester_role TEXT NOT NULL CHECK (requester_role IN ('parent', 'enseignant', 'administration', 'direction')),
      document_type TEXT NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE SET NULL,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      academic_year_id TEXT REFERENCES academic_years(id) ON DELETE SET NULL,
      reason TEXT,
      preferred_language TEXT NOT NULL DEFAULT 'fr' CHECK (preferred_language IN ('fr', 'ar', 'fr_ar')),
      status TEXT NOT NULL DEFAULT 'en_attente' CHECK (status IN ('en_attente', 'en_preparation', 'pret', 'rejete', 'annule')),
      staff_note TEXT,
      rejection_reason TEXT,
      linked_document_id TEXT,
      handled_by_user_id TEXT,
      handled_by_name TEXT,
      handled_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, request_code)
    );

    -- Documents administratifs générés
    CREATE TABLE IF NOT EXISTS generated_documents (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      reference_code TEXT NOT NULL,
      document_type TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('eleve', 'administratif', 'enseignant')),
      template_id TEXT REFERENCES document_templates(id) ON DELETE SET NULL,
      request_id TEXT REFERENCES document_requests(id) ON DELETE SET NULL,
      academic_year_id TEXT REFERENCES academic_years(id) ON DELETE SET NULL,
      target_entity_type TEXT NOT NULL CHECK (target_entity_type IN ('student', 'teacher', 'school', 'parent_group')),
      student_id TEXT REFERENCES students(id) ON DELETE SET NULL,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
      beneficiary_name TEXT NOT NULL,
      title TEXT NOT NULL,
      rendered_subject TEXT NOT NULL,
      rendered_body TEXT NOT NULL,
      header_text TEXT,
      footer_text TEXT,
      variables_json TEXT NOT NULL DEFAULT '{}',
      missing_fields_json TEXT NOT NULL DEFAULT '[]',
      language TEXT NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'ar', 'fr_ar')),
      status TEXT NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon', 'en_attente_validation', 'valide', 'rejete', 'archive')),
      visible_to_parent INTEGER NOT NULL DEFAULT 0,
      visible_to_teacher INTEGER NOT NULL DEFAULT 0,
      rejection_comment TEXT,
      ai_assisted INTEGER NOT NULL DEFAULT 0,
      current_version INTEGER NOT NULL DEFAULT 1,
      parent_document_id TEXT REFERENCES generated_documents(id) ON DELETE SET NULL,
      created_by_user_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      submitted_by_user_id TEXT,
      submitted_by_name TEXT,
      submitted_at TEXT,
      validated_by_user_id TEXT,
      validated_by_name TEXT,
      validated_at TEXT,
      archived_by_user_id TEXT,
      archived_by_name TEXT,
      archived_at TEXT,
      retention_until TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, reference_code)
    );

    -- Historique complet des versions d'un document
    CREATE TABLE IF NOT EXISTS document_versions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      document_id TEXT NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      rendered_subject TEXT NOT NULL,
      rendered_body TEXT NOT NULL,
      variables_json TEXT NOT NULL DEFAULT '{}',
      status_at_version TEXT NOT NULL,
      change_note TEXT NOT NULL,
      created_by_user_id TEXT,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (document_id, version_number)
    );

    -- Circuit d'approbation et décisions de la Direction
    CREATE TABLE IF NOT EXISTS document_approvals (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      document_id TEXT NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
      action TEXT NOT NULL CHECK (action IN ('submitted', 'approved', 'rejected', 'archived', 'restored', 'reissued')),
      actor_user_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      comment TEXT,
      created_at TEXT NOT NULL
    );

    -- Journal d'audit dédié aux opérations documentaires
    CREATE TABLE IF NOT EXISTS document_audit_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      document_id TEXT REFERENCES generated_documents(id) ON DELETE SET NULL,
      request_id TEXT REFERENCES document_requests(id) ON DELETE SET NULL,
      template_id TEXT REFERENCES document_templates(id) ON DELETE SET NULL,
      actor_user_id TEXT,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_doc_templates_tenant ON document_templates(tenant_id, document_type, status);
    CREATE INDEX IF NOT EXISTS idx_doc_requests_tenant ON document_requests(tenant_id, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_doc_requests_requester ON document_requests(tenant_id, requester_user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_gen_docs_tenant_status ON generated_documents(tenant_id, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_gen_docs_student ON generated_documents(tenant_id, student_id, status);
    CREATE INDEX IF NOT EXISTS idx_gen_docs_teacher ON generated_documents(tenant_id, teacher_id, status);
    CREATE INDEX IF NOT EXISTS idx_doc_versions_doc ON document_versions(tenant_id, document_id, version_number);
    CREATE INDEX IF NOT EXISTS idx_doc_approvals_doc ON document_approvals(tenant_id, document_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_doc_audit_tenant ON document_audit_logs(tenant_id, created_at);
  `);
}
