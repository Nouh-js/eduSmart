import type { DatabaseSync } from 'node:sqlite';
import { ensurePedagogySchema } from './pedagogyDb.ts';
import { ensureCommunicationSchema } from './communicationDb.ts';
import { ensurePortalSchema } from './portalDb.ts';
import { ensureOnboardingSchema } from './onboardingDb.ts';
import { ensureFinanceSchema } from './financeDb.ts';
import { ensureDocumentsSchema } from './documentsDb.ts';
import { ensureAutomationSchema } from './automationDb.ts';

export function ensureSchoolSchema(db: DatabaseSync): void {
  db.exec(`
    -- Années scolaires
    CREATE TABLE IF NOT EXISTS academic_years (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'archived')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, name)
    );

    -- Trimestres / Périodes
    CREATE TABLE IF NOT EXISTS terms (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      order_index INTEGER NOT NULL DEFAULT 1,
      is_closed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (tenant_id, academic_year_id, name)
    );

    -- Matières
    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      level TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (tenant_id, name)
    );

    -- Enseignants
    CREATE TABLE IF NOT EXISTS teachers (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      employee_code TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      specialty TEXT NOT NULL,
      levels_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive', 'archived')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, employee_code),
      UNIQUE (tenant_id, email)
    );

    -- Classes
    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      level TEXT NOT NULL,
      section_group TEXT,
      max_capacity INTEGER NOT NULL DEFAULT 30,
      homeroom_teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      status TEXT NOT NULL CHECK (status IN ('active', 'archived')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, academic_year_id, name)
    );

    -- Élèves (données minimisées pour mineurs)
    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      student_code TEXT NOT NULL,
      internal_number TEXT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      birth_date TEXT,
      gender TEXT CHECK (gender IN ('M', 'F', 'N')),
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive', 'graduated', 'transferred', 'archived')),
      notes_minimal TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, student_code)
    );

    -- Responsables légaux autorisés
    CREATE TABLE IF NOT EXISTS guardians (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      is_primary INTEGER NOT NULL DEFAULT 1,
      authorized_pickup INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    -- Inscriptions / Réinscriptions / Transferts
    CREATE TABLE IF NOT EXISTS enrollments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      enrollment_type TEXT NOT NULL CHECK (enrollment_type IN ('new', 'reenrollment', 'transfer', 'departure')),
      status TEXT NOT NULL CHECK (status IN ('brouillon', 'en_attente', 'confirmee', 'annulee')),
      enrolled_at TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Affectations Enseignants <-> Classes <-> Matières
    CREATE TABLE IF NOT EXISTS class_assignments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      is_homeroom INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (tenant_id, class_id, teacher_id, subject_id)
    );

    -- Absences & Retards
    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late')),
      reason TEXT,
      justified INTEGER NOT NULL DEFAULT 0,
      parent_notify_status TEXT NOT NULL DEFAULT 'draft' CHECK (parent_notify_status IN ('none', 'draft', 'ready_for_portal')),
      recorded_by_user_id TEXT NOT NULL,
      recorded_by_name TEXT NOT NULL,
      history_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, class_id, student_id, attendance_date)
    );

    -- Types de frais de scolarité
    CREATE TABLE IF NOT EXISTS fee_types (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('inscription', 'mensualite', 'transport', 'cantine', 'autre')),
      default_amount REAL NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      UNIQUE (tenant_id, code)
    );

    -- Échéances / Frais attribués aux élèves
    CREATE TABLE IF NOT EXISTS student_charges (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      academic_year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      fee_type_id TEXT REFERENCES fee_types(id) ON DELETE SET NULL,
      label TEXT NOT NULL,
      due_date TEXT NOT NULL,
      base_amount REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      net_amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('unpaid', 'partial', 'paid', 'cancelled')),
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Paiements scolarité (strictement distincts de la facturation SaaS Super Admin)
    CREATE TABLE IF NOT EXISTS school_payments (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      charge_id TEXT NOT NULL REFERENCES student_charges(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('especes', 'virement', 'cheque', 'carte')),
      payment_date TEXT NOT NULL,
      reference TEXT,
      recorded_by_user_id TEXT NOT NULL,
      recorded_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Reçus numérotés de scolarité
    CREATE TABLE IF NOT EXISTS school_receipts (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      payment_id TEXT UNIQUE NOT NULL REFERENCES school_payments(id) ON DELETE CASCADE,
      receipt_number TEXT NOT NULL,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      issued_at TEXT NOT NULL,
      issued_by_name TEXT NOT NULL,
      UNIQUE (tenant_id, receipt_number)
    );

    -- Utilisateurs internes à l'établissement & Permissions par rôle
    CREATE TABLE IF NOT EXISTS school_users (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      full_name TEXT NOT NULL,
      school_role TEXT NOT NULL CHECK (school_role IN ('direction', 'administration', 'enseignant', 'parent', 'eleve')),
      teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      status TEXT NOT NULL CHECK (status IN ('pending_activation', 'active', 'inactive')),
      invited_by_user_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, email)
    );

    -- Journal d'audit interne à l'établissement
    CREATE TABLE IF NOT EXISTS school_audit_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      actor_user_id TEXT,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Profils uniques de responsables légaux (évite les doublons entre frères et sœurs)
    CREATE TABLE IF NOT EXISTS guardian_profiles (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      first_name TEXT NOT NULL DEFAULT '',
      last_name TEXT NOT NULL DEFAULT '',
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL DEFAULT 'Parent',
      phone TEXT NOT NULL,
      email TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ay_tenant ON academic_years(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_terms_year ON terms(tenant_id, academic_year_id);
    CREATE INDEX IF NOT EXISTS idx_subjects_tenant ON subjects(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_teachers_tenant ON teachers(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_classes_tenant_year ON classes(tenant_id, academic_year_id);
    CREATE INDEX IF NOT EXISTS idx_students_tenant ON students(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_guardians_student ON guardians(tenant_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_guardian_profiles_tenant ON guardian_profiles(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_tenant ON enrollments(tenant_id, academic_year_id, class_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(tenant_id, student_id, academic_year_id);
    CREATE INDEX IF NOT EXISTS idx_assignments_tenant ON class_assignments(tenant_id, teacher_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_tenant_date ON attendance_records(tenant_id, class_id, attendance_date);
    CREATE INDEX IF NOT EXISTS idx_fee_types_tenant ON fee_types(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_charges_tenant ON student_charges(tenant_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_school_payments_tenant ON school_payments(tenant_id, charge_id);
    CREATE INDEX IF NOT EXISTS idx_school_receipts_tenant ON school_receipts(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_school_users_tenant ON school_users(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_school_audit_tenant ON school_audit_logs(tenant_id, created_at);
  `);

  migrateSchoolSchemaIfNeeded(db);

  ensurePedagogySchema(db);
  ensureCommunicationSchema(db);
  ensurePortalSchema(db);
  ensureOnboardingSchema(db);
  ensureFinanceSchema(db);
  ensureDocumentsSchema(db);
  ensureAutomationSchema(db);
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: '', lastName: parts[0] };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function migrateSchoolSchemaIfNeeded(db: DatabaseSync): void {
  // 1. Autoriser status = 'archived' sur teachers sans perdre aucune ligne ni FK
  const teachersMeta = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'teachers'`)
    .get() as { sql?: string } | undefined;

  if (teachersMeta?.sql && !teachersMeta.sql.includes("'archived'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE teachers_next (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
          employee_code TEXT NOT NULL,
          first_name TEXT NOT NULL,
          last_name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT,
          specialty TEXT NOT NULL,
          levels_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL CHECK (status IN ('active', 'inactive', 'archived')),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE (tenant_id, employee_code),
          UNIQUE (tenant_id, email)
        );
        INSERT INTO teachers_next (
          id, tenant_id, employee_code, first_name, last_name, email, phone,
          specialty, levels_json, status, created_at, updated_at
        )
        SELECT id, tenant_id, employee_code, first_name, last_name, email, phone,
               specialty, levels_json, status, created_at, updated_at
        FROM teachers;
        DROP TABLE teachers;
        ALTER TABLE teachers_next RENAME TO teachers;
        CREATE INDEX IF NOT EXISTS idx_teachers_tenant ON teachers(tenant_id);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // 2. Colonne additive profile_id sur guardians + index + rétro-remplissage idempotent
  ensureColumn(db, 'guardians', 'profile_id', `TEXT REFERENCES guardian_profiles(id) ON DELETE SET NULL`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_guardians_profile ON guardians(tenant_id, profile_id);`);

  const unlinked = db
    .prepare(`SELECT id, tenant_id, full_name, relationship, phone, email, created_at FROM guardians WHERE profile_id IS NULL`)
    .all() as Array<{
      id: string;
      tenant_id: string;
      full_name: string;
      relationship: string;
      phone: string;
      email: string | null;
      created_at: string;
    }>;

  if (unlinked.length > 0) {
    const existingProfiles = db
      .prepare(`SELECT id, tenant_id, full_name, phone, email FROM guardian_profiles`)
      .all() as Array<{ id: string; tenant_id: string; full_name: string; phone: string; email: string | null }>;

    const byEmail = new Map<string, string>();
    const byNamePhone = new Map<string, string>();
    for (const p of existingProfiles) {
      const em = (p.email || '').trim().toLowerCase();
      if (em) byEmail.set(`${p.tenant_id}|${em}`, p.id);
      const np = `${p.tenant_id}|${p.full_name.trim().toLowerCase()}|${p.phone.replace(/\s+/g, '')}`;
      byNamePhone.set(np, p.id);
    }

    const insertProfile = db.prepare(`
      INSERT INTO guardian_profiles (id, tenant_id, first_name, last_name, full_name, relationship, phone, email, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const updateLink = db.prepare(`UPDATE guardians SET profile_id = ? WHERE id = ?`);

    for (let idx = 0; idx < unlinked.length; idx++) {
      const g = unlinked[idx];
      const em = (g.email || '').trim().toLowerCase();
      const emailKey = em ? `${g.tenant_id}|${em}` : '';
      const npKey = `${g.tenant_id}|${g.full_name.trim().toLowerCase()}|${(g.phone || '').replace(/\s+/g, '')}`;
      let profileId = (emailKey ? byEmail.get(emailKey) : undefined) || byNamePhone.get(npKey);
      if (!profileId) {
        const { firstName, lastName } = splitFullName(g.full_name);
        profileId = `gp_${g.id}`;
        const exists = db.prepare(`SELECT id FROM guardian_profiles WHERE id = ?`).get(profileId);
        if (exists) {
          profileId = `gp_${g.id}_${idx}`;
        }
        const now = g.created_at || new Date().toISOString();
        insertProfile.run(
          profileId,
          g.tenant_id,
          firstName,
          lastName,
          g.full_name.trim(),
          g.relationship || 'Parent',
          g.phone || '',
          em || null,
          now,
          now
        );
        if (emailKey) byEmail.set(emailKey, profileId);
        byNamePhone.set(npKey, profileId);
      }
      updateLink.run(profileId, g.id);
    }
  }
}
