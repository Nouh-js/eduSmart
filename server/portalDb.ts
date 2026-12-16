import type { DatabaseSync } from 'node:sqlite';

export function ensurePortalSchema(db: DatabaseSync): void {
  db.exec(`
    -- Liaison explicite et multi-tenant entre compte Parent et Élève(s) autorisés
    CREATE TABLE IF NOT EXISTS parent_student_links (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      school_user_id TEXT NOT NULL REFERENCES school_users(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      guardian_id TEXT REFERENCES guardians(id) ON DELETE SET NULL,
      relationship TEXT NOT NULL DEFAULT 'Parent',
      can_view_grades INTEGER NOT NULL DEFAULT 1,
      can_view_attendance INTEGER NOT NULL DEFAULT 1,
      can_view_finance INTEGER NOT NULL DEFAULT 1,
      can_justify_absences INTEGER NOT NULL DEFAULT 1,
      created_by_user_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (tenant_id, user_id, student_id)
    );

    -- Justificatifs d'absences / retards soumis par les parents et validés par l'établissement
    CREATE TABLE IF NOT EXISTS parent_justifications (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
      attendance_record_id TEXT REFERENCES attendance_records(id) ON DELETE SET NULL,
      absence_date TEXT NOT NULL,
      submitted_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      attachment_name TEXT,
      attachment_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      review_note TEXT,
      reviewed_by_user_id TEXT,
      reviewed_by_name TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_psl_tenant_user ON parent_student_links(tenant_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_psl_tenant_student ON parent_student_links(tenant_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_pj_tenant_status ON parent_justifications(tenant_id, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_pj_tenant_student ON parent_justifications(tenant_id, student_id);
  `);
}
