import type { DatabaseSync } from 'node:sqlite';

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function ensurePedagogySchema(db: DatabaseSync): void {
  // Enrichir la table subjects existante sans casser les requêtes existantes
  ensureColumn(db, 'subjects', 'description', 'TEXT');
  ensureColumn(db, 'subjects', 'coefficient', 'REAL NOT NULL DEFAULT 1.0');
  ensureColumn(db, 'subjects', 'teacher_id', 'TEXT REFERENCES teachers(id) ON DELETE SET NULL');
  ensureColumn(db, 'subjects', 'academic_year_id', 'TEXT REFERENCES academic_years(id) ON DELETE SET NULL');
  ensureColumn(db, 'subjects', 'status', "TEXT NOT NULL DEFAULT 'active'");
  ensureColumn(db, 'subjects', 'updated_at', 'TEXT');

  db.exec(`
    -- Affectations Matière <-> Classe <-> Enseignant <-> Coefficient
    CREATE TABLE IF NOT EXISTS subject_assignments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      coefficient REAL NOT NULL DEFAULT 1.0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, academic_year_id, subject_id, class_id)
    );

    -- Types d'évaluations configurables par établissement
    CREATE TABLE IF NOT EXISTS assessment_types (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      label TEXT NOT NULL,
      default_coefficient REAL NOT NULL DEFAULT 1.0,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (tenant_id, code)
    );

    -- Évaluations et examens
    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      term_id TEXT NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      assessment_type_code TEXT NOT NULL,
      title TEXT NOT NULL,
      assessment_date TEXT NOT NULL,
      max_scale REAL NOT NULL DEFAULT 20.0,
      coefficient REAL NOT NULL DEFAULT 1.0,
      description TEXT,
      include_in_average INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK (status IN ('brouillon', 'programmee', 'en_cours', 'terminee', 'validee')),
      created_by_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Notes saisies par évaluation et élève
    CREATE TABLE IF NOT EXISTS grades (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      score REAL,
      status_flag TEXT NOT NULL CHECK (status_flag IN ('graded', 'absent', 'not_evaluated', 'exempt')),
      observation TEXT,
      is_locked INTEGER NOT NULL DEFAULT 0,
      entered_by_user_id TEXT NOT NULL,
      entered_by_name TEXT NOT NULL,
      validated_by_user_id TEXT,
      validated_at TEXT,
      history_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, assessment_id, student_id)
    );

    -- Règles de notation et calcul par établissement / année
    CREATE TABLE IF NOT EXISTS grading_rules (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      default_scale REAL NOT NULL DEFAULT 20.0,
      rounding_precision INTEGER NOT NULL DEFAULT 2,
      rounding_mode TEXT NOT NULL DEFAULT 'half_up' CHECK (rounding_mode IN ('half_up', 'floor', 'ceil')),
      absence_policy TEXT NOT NULL DEFAULT 'exclude' CHECK (absence_policy IN ('exclude', 'count_as_zero')),
      min_passing_average REAL NOT NULL DEFAULT 10.0,
      show_class_average_on_report INTEGER NOT NULL DEFAULT 1,
      show_rank_on_report INTEGER NOT NULL DEFAULT 0,
      report_header_note TEXT,
      report_footer_note TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, academic_year_id)
    );

    -- Historique des validations et corrections post-validation
    CREATE TABLE IF NOT EXISTS grade_validations (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      action TEXT NOT NULL CHECK (action IN ('submitted', 'validated', 'unlocked', 'post_validation_correction')),
      actor_user_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    );

    -- Résultats calculés par élève / matière / période
    CREATE TABLE IF NOT EXISTS academic_results (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      term_id TEXT NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      average_score REAL,
      normalized_scale REAL NOT NULL DEFAULT 20.0,
      coefficient REAL NOT NULL DEFAULT 1.0,
      assessments_used INTEGER NOT NULL DEFAULT 0,
      calculated_at TEXT NOT NULL,
      UNIQUE (tenant_id, academic_year_id, term_id, student_id, subject_id)
    );

    -- Bulletins scolaires
    CREATE TABLE IF NOT EXISTS report_cards (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      term_id TEXT NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      general_average REAL,
      class_average REAL,
      total_coefficients REAL NOT NULL DEFAULT 0,
      general_appreciation TEXT,
      pedagogical_decision TEXT,
      observations TEXT,
      status TEXT NOT NULL CHECK (status IN ('draft', 'validated', 'archived')),
      validated_by_name TEXT,
      validated_at TEXT,
      archived_at TEXT,
      template_config_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, academic_year_id, term_id, student_id)
    );

    -- Lignes par matière sur un bulletin scolaire
    CREATE TABLE IF NOT EXISTS report_card_items (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      report_card_id TEXT NOT NULL REFERENCES report_cards(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      subject_name TEXT NOT NULL,
      subject_code TEXT NOT NULL,
      coefficient REAL NOT NULL,
      student_average REAL,
      class_average REAL,
      assessments_count INTEGER NOT NULL DEFAULT 0,
      appreciation TEXT
    );

    -- Emplois du temps par classe et année
    CREATE TABLE IF NOT EXISTS timetables (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, academic_year_id, class_id)
    );

    -- Séances hebdomadaires (Lundi=1 .. Samedi=6)
    CREATE TABLE IF NOT EXISTS timetable_sessions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      timetable_id TEXT NOT NULL REFERENCES timetables(id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      room TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Devoirs & travaux à faire
    CREATE TABLE IF NOT EXISTS homework (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT,
      published_at TEXT,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
      parent_visible_ready INTEGER NOT NULL DEFAULT 1,
      created_by_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Pièces jointes de devoirs
    CREATE TABLE IF NOT EXISTS homework_attachments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      homework_id TEXT NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_url TEXT NOT NULL,
      file_type TEXT,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- Journal d'audit pédagogique dédié
    CREATE TABLE IF NOT EXISTS pedagogical_audit_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      actor_user_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sub_assign_tenant ON subject_assignments(tenant_id, academic_year_id, class_id);
    CREATE INDEX IF NOT EXISTS idx_assessments_tenant ON assessments(tenant_id, academic_year_id, class_id, term_id);
    CREATE INDEX IF NOT EXISTS idx_grades_assessment ON grades(tenant_id, assessment_id);
    CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(tenant_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_results_lookup ON academic_results(tenant_id, academic_year_id, term_id, class_id);
    CREATE INDEX IF NOT EXISTS idx_rc_lookup ON report_cards(tenant_id, academic_year_id, term_id, class_id);
    CREATE INDEX IF NOT EXISTS idx_tt_sessions_conflict ON timetable_sessions(tenant_id, academic_year_id, day_of_week);
    CREATE INDEX IF NOT EXISTS idx_homework_tenant ON homework(tenant_id, academic_year_id, class_id);
    CREATE INDEX IF NOT EXISTS idx_ped_audit_tenant ON pedagogical_audit_logs(tenant_id, created_at);
  `);
}
