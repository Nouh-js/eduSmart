import type { DatabaseSync } from 'node:sqlite';

export function ensureOnboardingSchema(db: DatabaseSync): void {
  db.exec(`
    -- Progression de l'assistant de configuration initiale (Onboarding)
    CREATE TABLE IF NOT EXISTS onboarding_progress (
      id TEXT PRIMARY KEY,
      tenant_id TEXT UNIQUE NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('not_started', 'in_progress', 'completed')) DEFAULT 'not_started',
      current_step INTEGER NOT NULL DEFAULT 1,
      completed_steps_json TEXT NOT NULL DEFAULT '[]',
      draft_json TEXT NOT NULL DEFAULT '{}',
      auto_prompt INTEGER NOT NULL DEFAULT 1,
      started_at TEXT,
      completed_at TEXT,
      updated_by_user_id TEXT,
      updated_at TEXT NOT NULL
    );

    -- Tâches d'importation Excel / CSV
    CREATE TABLE IF NOT EXISTS import_jobs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      created_by_user_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      entity_type TEXT NOT NULL CHECK (entity_type IN ('students', 'teachers', 'classes', 'subjects', 'guardians', 'assignments', 'tuition')),
      file_name TEXT NOT NULL,
      file_format TEXT NOT NULL CHECK (file_format IN ('xlsx', 'csv')),
      file_size_bytes INTEGER NOT NULL,
      file_sha256 TEXT NOT NULL,
      academic_year_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('analyzed', 'validated', 'importing', 'completed', 'completed_with_errors', 'failed', 'cancelled')),
      headers_json TEXT NOT NULL DEFAULT '[]',
      mapping_json TEXT NOT NULL DEFAULT '{}',
      parsed_rows_json TEXT NOT NULL DEFAULT '[]',
      validation_summary_json TEXT NOT NULL DEFAULT '{}',
      total_rows INTEGER NOT NULL DEFAULT 0,
      valid_rows INTEGER NOT NULL DEFAULT 0,
      error_rows INTEGER NOT NULL DEFAULT 0,
      duplicate_rows INTEGER NOT NULL DEFAULT 0,
      created_count INTEGER NOT NULL DEFAULT 0,
      updated_count INTEGER NOT NULL DEFAULT 0,
      skipped_count INTEGER NOT NULL DEFAULT 0,
      rejected_count INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );

    -- Mémorisation des associations de colonnes par établissement & type
    CREATE TABLE IF NOT EXISTS import_mappings (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      entity_type TEXT NOT NULL CHECK (entity_type IN ('students', 'teachers', 'classes', 'subjects', 'guardians', 'assignments', 'tuition')),
      source_column_normalized TEXT NOT NULL,
      target_field TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 1.0,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, entity_type, source_column_normalized)
    );

    -- Erreurs et avertissements ligne par ligne
    CREATE TABLE IF NOT EXISTS import_errors (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
      row_number INTEGER NOT NULL,
      field_name TEXT,
      severity TEXT NOT NULL CHECK (severity IN ('error', 'duplicate', 'warning')),
      error_code TEXT NOT NULL,
      message TEXT NOT NULL,
      raw_value TEXT,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- Historique immuable des importations exécutées
    CREATE TABLE IF NOT EXISTS import_history (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
      actor_user_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      total_rows INTEGER NOT NULL,
      created_count INTEGER NOT NULL,
      updated_count INTEGER NOT NULL,
      rejected_count INTEGER NOT NULL,
      skipped_count INTEGER NOT NULL,
      report_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_onboarding_tenant ON onboarding_progress(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_import_jobs_tenant ON import_jobs(tenant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_import_jobs_idem ON import_jobs(tenant_id, idempotency_key);
    CREATE INDEX IF NOT EXISTS idx_import_mappings_tenant ON import_mappings(tenant_id, entity_type);
    CREATE INDEX IF NOT EXISTS idx_import_errors_job ON import_errors(tenant_id, job_id, row_number);
    CREATE INDEX IF NOT EXISTS idx_import_history_tenant ON import_history(tenant_id, created_at);
  `);

  migrateOnboardingCheckConstraints(db);
}

function migrateOnboardingCheckConstraints(db: DatabaseSync): void {
  const jobsMeta = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'import_jobs'`)
    .get() as { sql?: string } | undefined;

  if (jobsMeta?.sql && !jobsMeta.sql.includes("'assignments'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE import_jobs_next (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
          created_by_user_id TEXT NOT NULL,
          created_by_name TEXT NOT NULL,
          entity_type TEXT NOT NULL CHECK (entity_type IN ('students', 'teachers', 'classes', 'subjects', 'guardians', 'assignments', 'tuition')),
          file_name TEXT NOT NULL,
          file_format TEXT NOT NULL CHECK (file_format IN ('xlsx', 'csv')),
          file_size_bytes INTEGER NOT NULL,
          file_sha256 TEXT NOT NULL,
          academic_year_id TEXT,
          status TEXT NOT NULL CHECK (status IN ('analyzed', 'validated', 'importing', 'completed', 'completed_with_errors', 'failed', 'cancelled')),
          headers_json TEXT NOT NULL DEFAULT '[]',
          mapping_json TEXT NOT NULL DEFAULT '{}',
          parsed_rows_json TEXT NOT NULL DEFAULT '[]',
          validation_summary_json TEXT NOT NULL DEFAULT '{}',
          total_rows INTEGER NOT NULL DEFAULT 0,
          valid_rows INTEGER NOT NULL DEFAULT 0,
          error_rows INTEGER NOT NULL DEFAULT 0,
          duplicate_rows INTEGER NOT NULL DEFAULT 0,
          created_count INTEGER NOT NULL DEFAULT 0,
          updated_count INTEGER NOT NULL DEFAULT 0,
          skipped_count INTEGER NOT NULL DEFAULT 0,
          rejected_count INTEGER NOT NULL DEFAULT 0,
          idempotency_key TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          completed_at TEXT
        );
        INSERT INTO import_jobs_next SELECT * FROM import_jobs;
        DROP TABLE import_jobs;
        ALTER TABLE import_jobs_next RENAME TO import_jobs;
        CREATE INDEX IF NOT EXISTS idx_import_jobs_tenant ON import_jobs(tenant_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_import_jobs_idem ON import_jobs(tenant_id, idempotency_key);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const mapMeta = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'import_mappings'`)
    .get() as { sql?: string } | undefined;

  if (mapMeta?.sql && !mapMeta.sql.includes("'assignments'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE import_mappings_next (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
          entity_type TEXT NOT NULL CHECK (entity_type IN ('students', 'teachers', 'classes', 'subjects', 'guardians', 'assignments', 'tuition')),
          source_column_normalized TEXT NOT NULL,
          target_field TEXT NOT NULL,
          confidence REAL NOT NULL DEFAULT 1.0,
          updated_at TEXT NOT NULL,
          UNIQUE (tenant_id, entity_type, source_column_normalized)
        );
        INSERT INTO import_mappings_next SELECT * FROM import_mappings;
        DROP TABLE import_mappings;
        ALTER TABLE import_mappings_next RENAME TO import_mappings;
        CREATE INDEX IF NOT EXISTS idx_import_mappings_tenant ON import_mappings(tenant_id, entity_type);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
}
