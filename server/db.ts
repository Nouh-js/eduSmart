import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ensureSchoolSchema } from './schoolDb.ts';
import { ensureSupportSchema } from './supportDb.ts';
import {
  DEFAULT_INSTITUTION_TYPES,
  DEFAULT_PLAN_BLUEPRINTS,
  SAAS_MODULE_CATALOG,
  normalizePlanCode,
  type ModuleCategory,
  type ModuleImplementationStatus,
  type OrganizationStructure,
  type PedagogicalInstitutionType,
  type PlanCode,
  type SupportTier,
  type TierFamily,
} from './saasCatalog.ts';

export { normalizePlanCode };
export type {
  ModuleCategory,
  ModuleImplementationStatus,
  OrganizationStructure,
  PedagogicalInstitutionType,
  PlanCode,
  SupportTier,
  TierFamily,
};

export interface PlanDefinitionRow {
  id: string;
  code: PlanCode;
  name: string;
  institution_type: string;
  tier_family: TierFamily;
  monthly_price_eur: number;
  quarterly_monthly_price_eur: number;
  annual_monthly_price_eur: number;
  max_students: number;
  ai_monthly_quota: number;
  support_tier: SupportTier;
  is_custom_quote: number;
  is_active: number;
  display_order: number;
  description: string;
  features_json: string;
  planned_features_json: string;
  currency: string;
  updated_at: string;
}

export const DEFAULT_PLAN_FEATURES: Record<string, string[]> = Object.fromEntries(
  DEFAULT_PLAN_BLUEPRINTS.map((p) => [p.code, p.features])
);

export const FEATURE_CATALOG: {
  key: string;
  label: string;
  category: ModuleCategory;
  minPlan: PlanCode;
  minTierFamily: TierFamily;
  implementationStatus: ModuleImplementationStatus;
  applicableInstitutionTypes: string[];
  applicableStructures?: OrganizationStructure[];
  description: string;
  unavailableReason?: string;
}[] = SAAS_MODULE_CATALOG.map((m) => ({
  key: m.key,
  label: m.label,
  category: m.category,
  minPlan: m.minPlan,
  minTierFamily: m.minTierFamily,
  implementationStatus: m.implementationStatus,
  applicableInstitutionTypes: m.applicableInstitutionTypes,
  applicableStructures: m.applicableStructures,
  description: m.description,
  unavailableReason: m.unavailableReason,
}));

function ensureColumnExists(
  db: DatabaseSync,
  tableName: string,
  columnName: string,
  columnDefinitionSql: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefinitionSql};`);
  }
}

export function createDatabase(dbFilePath?: string): DatabaseSync {
  const targetPath =
    dbFilePath || path.resolve(process.cwd(), 'data', 'edusmart.sqlite');
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL,
      permissions_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS institution_types (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL,
      short_label TEXT NOT NULL,
      audience_label TEXT NOT NULL,
      default_levels_json TEXT NOT NULL,
      description TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      institution_type TEXT NOT NULL DEFAULT 'primaire_college_lycee',
      tier_family TEXT NOT NULL DEFAULT 'business',
      monthly_price_eur REAL NOT NULL,
      quarterly_monthly_price_eur REAL NOT NULL DEFAULT 0,
      annual_monthly_price_eur REAL NOT NULL,
      max_students INTEGER NOT NULL,
      ai_monthly_quota INTEGER NOT NULL DEFAULT 0,
      support_tier TEXT NOT NULL DEFAULT 'standard',
      is_custom_quote INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 50,
      description TEXT NOT NULL DEFAULT '',
      features_json TEXT NOT NULL,
      planned_features_json TEXT NOT NULL DEFAULT '[]',
      currency TEXT NOT NULL DEFAULT 'MAD',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schools (
      id TEXT PRIMARY KEY,
      tenant_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      city TEXT,
      institution_type TEXT NOT NULL,
      organization_structure TEXT NOT NULL DEFAULT 'etablissement_unique',
      admin_email TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      phone TEXT,
      plan_code TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('en_attente', 'actif', 'suspendu', 'expire')),
      activated_at TEXT,
      expires_at TEXT,
      settings_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      role_code TEXT NOT NULL CHECK (role_code IN ('super_admin', 'school_admin', 'school_staff')),
      tenant_id TEXT REFERENCES schools(tenant_id) ON DELETE CASCADE,
      password_hash TEXT,
      status TEXT NOT NULL CHECK (status IN ('pending_activation', 'active', 'suspended')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_code TEXT NOT NULL,
      tenant_id TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prospects (
      id TEXT PRIMARY KEY,
      reference_code TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      city TEXT,
      institution_name TEXT NOT NULL,
      institution_type TEXT NOT NULL,
      organization_structure TEXT NOT NULL DEFAULT 'etablissement_unique',
      student_range TEXT NOT NULL,
      desired_plan TEXT,
      source_section TEXT NOT NULL,
      follow_up_stage TEXT NOT NULL,
      assigned_owner TEXT,
      notes TEXT,
      converted_school_id TEXT REFERENCES schools(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demo_requests (
      id TEXT PRIMARY KEY,
      reference_code TEXT UNIQUE NOT NULL,
      prospect_id TEXT REFERENCES prospects(id),
      full_name TEXT NOT NULL,
      role_title TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      city TEXT,
      institution_name TEXT NOT NULL,
      institution_type TEXT NOT NULL,
      organization_structure TEXT NOT NULL DEFAULT 'etablissement_unique',
      student_range TEXT NOT NULL,
      campus_count INTEGER NOT NULL DEFAULT 1,
      desired_plan TEXT,
      priority_modules_json TEXT NOT NULL,
      preferred_slot TEXT NOT NULL,
      preferred_date TEXT,
      scheduled_date TEXT,
      meeting_notes TEXT,
      message TEXT,
      privacy_accepted INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscription_requests (
      id TEXT PRIMARY KEY,
      reference_code TEXT UNIQUE NOT NULL,
      prospect_id TEXT REFERENCES prospects(id),
      plan_code TEXT NOT NULL,
      plan_name_snapshot TEXT,
      billing_cadence TEXT NOT NULL CHECK (billing_cadence IN ('mensuel', 'trimestriel', 'annuel')),
      billing_cycle_months INTEGER NOT NULL DEFAULT 1,
      full_name TEXT NOT NULL,
      role_title TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      city TEXT,
      institution_name TEXT NOT NULL,
      institution_type TEXT NOT NULL,
      organization_structure TEXT NOT NULL DEFAULT 'etablissement_unique',
      estimated_students INTEGER NOT NULL,
      campus_count INTEGER NOT NULL DEFAULT 1,
      billing_country TEXT NOT NULL,
      estimated_monthly_total_eur REAL NOT NULL,
      quoted_unit_monthly_mad REAL NOT NULL DEFAULT 0,
      quoted_total_mad REAL NOT NULL DEFAULT 0,
      privacy_accepted INTEGER NOT NULL DEFAULT 1,
      source_school_id TEXT REFERENCES schools(id),
      admin_notes TEXT,
      history_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL CHECK (status IN (
        'nouvelle_demande',
        'contacte',
        'en_cours_de_traitement',
        'en_attente_de_paiement',
        'paiement_confirme',
        'en_cours_d_activation',
        'confirmee',
        'actif',
        'refuse',
        'refusee'
      )),
      comments TEXT,
      converted_school_id TEXT REFERENCES schools(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL,
      plan_code TEXT NOT NULL,
      price_eur REAL NOT NULL,
      billing_cadence TEXT NOT NULL CHECK (billing_cadence IN ('mensuel', 'trimestriel', 'annuel')),
      status TEXT NOT NULL CHECK (status IN ('en_attente', 'essai_gratuit', 'actif', 'expire', 'suspendu', 'annule')),
      start_date TEXT NOT NULL,
      renewal_date TEXT NOT NULL,
      expiration_date TEXT NOT NULL,
      grace_period_days INTEGER NOT NULL DEFAULT 7,
      trial_days INTEGER DEFAULT NULL,
      trial_approved_at TEXT DEFAULT NULL,
      activated_at TEXT DEFAULT NULL,
      custom_features_json TEXT DEFAULT NULL,
      ai_quota_override INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      invoice_number TEXT UNIQUE NOT NULL,
      subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL,
      plan_code TEXT NOT NULL,
      cadence TEXT NOT NULL,
      amount_excl_tax_eur REAL NOT NULL,
      tax_rate_percent REAL NOT NULL,
      amount_incl_tax_eur REAL NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('en_attente', 'confirme', 'paye', 'en_retard', 'annule')),
      due_date TEXT NOT NULL,
      paid_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invitations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      school_id TEXT REFERENCES schools(id) ON DELETE CASCADE,
      tenant_id TEXT,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('account_activation', 'password_reset')),
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      reference_code TEXT NOT NULL,
      message TEXT NOT NULL,
      institution_name TEXT NOT NULL,
      target_link TEXT NOT NULL,
      priority TEXT NOT NULL CHECK (priority IN ('normale', 'haute')),
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE NOT NULL,
      event_type TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_preview TEXT NOT NULL,
      action_url TEXT,
      status TEXT NOT NULL CHECK (status IN ('queued', 'sent_dry_run', 'sent', 'failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      actor_email TEXT,
      actor_role TEXT,
      tenant_id TEXT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      institution_name TEXT NOT NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Données métiers multi-tenant de démonstration pour l'espace école
    CREATE TABLE IF NOT EXISTS school_classes (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      level TEXT NOT NULL,
      students_count INTEGER NOT NULL DEFAULT 0,
      teacher_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS school_students (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      class_name TEXT NOT NULL,
      attendance_rate REAL NOT NULL DEFAULT 98.0,
      tuition_status TEXT NOT NULL DEFAULT 'à jour',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_prospects_email ON prospects(email);
    CREATE INDEX IF NOT EXISTS idx_demo_email ON demo_requests(email);
    CREATE INDEX IF NOT EXISTS idx_subreq_email ON subscription_requests(email);
    CREATE INDEX IF NOT EXISTS idx_schools_tenant ON schools(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_users_tenant ON users(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_invitations_hash ON invitations(token_hash);
    CREATE INDEX IF NOT EXISTS idx_subs_tenant ON subscriptions(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_payments_tenant ON payments(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_school_classes_tenant ON school_classes(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_school_students_tenant ON school_students(tenant_id);
  `);

  // Migrations douces sur bases existantes
  ensureColumnExists(db, 'plans', 'institution_type', `TEXT NOT NULL DEFAULT 'primaire_college_lycee'`);
  ensureColumnExists(db, 'plans', 'tier_family', `TEXT NOT NULL DEFAULT 'business'`);
  ensureColumnExists(db, 'plans', 'quarterly_monthly_price_eur', `REAL NOT NULL DEFAULT 0`);
  ensureColumnExists(db, 'plans', 'ai_monthly_quota', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumnExists(db, 'plans', 'support_tier', `TEXT NOT NULL DEFAULT 'standard'`);
  ensureColumnExists(db, 'plans', 'is_custom_quote', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumnExists(db, 'plans', 'is_active', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumnExists(db, 'plans', 'display_order', `INTEGER NOT NULL DEFAULT 50`);
  ensureColumnExists(db, 'plans', 'description', `TEXT NOT NULL DEFAULT ''`);
  ensureColumnExists(db, 'plans', 'planned_features_json', `TEXT NOT NULL DEFAULT '[]'`);
  ensureColumnExists(db, 'plans', 'currency', `TEXT NOT NULL DEFAULT 'MAD'`);

  ensureColumnExists(db, 'schools', 'organization_structure', `TEXT NOT NULL DEFAULT 'etablissement_unique'`);
  ensureColumnExists(db, 'prospects', 'organization_structure', `TEXT NOT NULL DEFAULT 'etablissement_unique'`);
  ensureColumnExists(db, 'demo_requests', 'organization_structure', `TEXT NOT NULL DEFAULT 'etablissement_unique'`);
  ensureColumnExists(db, 'demo_requests', 'campus_count', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumnExists(db, 'demo_requests', 'preferred_date', `TEXT`);
  ensureColumnExists(db, 'demo_requests', 'privacy_accepted', `INTEGER NOT NULL DEFAULT 1`);

  ensureColumnExists(db, 'subscription_requests', 'organization_structure', `TEXT NOT NULL DEFAULT 'etablissement_unique'`);
  ensureColumnExists(db, 'subscription_requests', 'plan_name_snapshot', `TEXT`);
  ensureColumnExists(db, 'subscription_requests', 'billing_cycle_months', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumnExists(db, 'subscription_requests', 'campus_count', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumnExists(db, 'subscription_requests', 'quoted_unit_monthly_mad', `REAL NOT NULL DEFAULT 0`);
  ensureColumnExists(db, 'subscription_requests', 'quoted_total_mad', `REAL NOT NULL DEFAULT 0`);
  ensureColumnExists(db, 'subscription_requests', 'privacy_accepted', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumnExists(db, 'subscription_requests', 'source_school_id', `TEXT`);
  ensureColumnExists(db, 'subscription_requests', 'admin_notes', `TEXT`);
  ensureColumnExists(db, 'subscription_requests', 'history_json', `TEXT NOT NULL DEFAULT '[]'`);

  ensureColumnExists(db, 'subscriptions', 'custom_features_json', `TEXT DEFAULT NULL`);
  ensureColumnExists(db, 'subscriptions', 'ai_quota_override', `INTEGER DEFAULT NULL`);
  ensureColumnExists(db, 'subscriptions', 'trial_days', `INTEGER DEFAULT NULL`);
  ensureColumnExists(db, 'subscriptions', 'trial_approved_at', `TEXT DEFAULT NULL`);
  ensureColumnExists(db, 'subscriptions', 'activated_at', `TEXT DEFAULT NULL`);

  migrateCheckConstraintsIfNeeded(db);

  seedReferenceData(db);
  ensureSchoolSchema(db);
  ensureSupportSchema(db);
  return db;
}

function migrateCheckConstraintsIfNeeded(db: DatabaseSync): void {
  const subReqMeta = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'subscription_requests'`)
    .get() as { sql?: string } | undefined;

  if (subReqMeta?.sql && !subReqMeta.sql.includes("'trimestriel'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE subscription_requests_next (
          id TEXT PRIMARY KEY,
          reference_code TEXT UNIQUE NOT NULL,
          prospect_id TEXT REFERENCES prospects(id),
          plan_code TEXT NOT NULL,
          plan_name_snapshot TEXT,
          billing_cadence TEXT NOT NULL CHECK (billing_cadence IN ('mensuel', 'trimestriel', 'annuel')),
          billing_cycle_months INTEGER NOT NULL DEFAULT 1,
          full_name TEXT NOT NULL,
          role_title TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT NOT NULL,
          city TEXT,
          institution_name TEXT NOT NULL,
          institution_type TEXT NOT NULL,
          organization_structure TEXT NOT NULL DEFAULT 'etablissement_unique',
          estimated_students INTEGER NOT NULL,
          campus_count INTEGER NOT NULL DEFAULT 1,
          billing_country TEXT NOT NULL,
          estimated_monthly_total_eur REAL NOT NULL,
          quoted_unit_monthly_mad REAL NOT NULL DEFAULT 0,
          quoted_total_mad REAL NOT NULL DEFAULT 0,
          privacy_accepted INTEGER NOT NULL DEFAULT 1,
          source_school_id TEXT REFERENCES schools(id),
          admin_notes TEXT,
          history_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL CHECK (status IN (
            'nouvelle_demande',
            'contacte',
            'en_cours_de_traitement',
            'en_attente_de_paiement',
            'paiement_confirme',
            'en_cours_d_activation',
            'confirmee',
            'actif',
            'refuse',
            'refusee'
          )),
          comments TEXT,
          converted_school_id TEXT REFERENCES schools(id),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO subscription_requests_next (
          id, reference_code, prospect_id, plan_code, plan_name_snapshot, billing_cadence, billing_cycle_months,
          full_name, role_title, email, phone, city, institution_name, institution_type, organization_structure,
          estimated_students, campus_count, billing_country, estimated_monthly_total_eur,
          quoted_unit_monthly_mad, quoted_total_mad, privacy_accepted, source_school_id, admin_notes, history_json,
          status, comments, converted_school_id, created_at, updated_at
        )
        SELECT
          id, reference_code, prospect_id, plan_code, plan_name_snapshot, billing_cadence,
          CASE WHEN billing_cadence = 'annuel' THEN 12 ELSE 1 END,
          full_name, role_title, email, phone, city, institution_name, institution_type, organization_structure,
          estimated_students, COALESCE(campus_count, 1), billing_country, estimated_monthly_total_eur,
          CASE WHEN COALESCE(quoted_unit_monthly_mad, 0) > 0 THEN quoted_unit_monthly_mad ELSE estimated_monthly_total_eur END,
          CASE WHEN COALESCE(quoted_total_mad, 0) > 0 THEN quoted_total_mad
               WHEN billing_cadence = 'annuel' THEN estimated_monthly_total_eur * 12
               ELSE estimated_monthly_total_eur END,
          COALESCE(privacy_accepted, 1), source_school_id, admin_notes, COALESCE(history_json, '[]'),
          status, comments, converted_school_id, created_at, updated_at
        FROM subscription_requests;
        DROP TABLE subscription_requests;
        ALTER TABLE subscription_requests_next RENAME TO subscription_requests;
        CREATE INDEX IF NOT EXISTS idx_subreq_email ON subscription_requests(email);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const subsMeta = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'subscriptions'`)
    .get() as { sql?: string } | undefined;

  if (subsMeta?.sql && !subsMeta.sql.includes("'trimestriel'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE subscriptions_next (
          id TEXT PRIMARY KEY,
          school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
          tenant_id TEXT NOT NULL,
          plan_code TEXT NOT NULL,
          price_eur REAL NOT NULL,
          billing_cadence TEXT NOT NULL CHECK (billing_cadence IN ('mensuel', 'trimestriel', 'annuel')),
          status TEXT NOT NULL CHECK (status IN ('en_attente', 'essai_gratuit', 'actif', 'expire', 'suspendu', 'annule')),
          start_date TEXT NOT NULL,
          renewal_date TEXT NOT NULL,
          expiration_date TEXT NOT NULL,
          grace_period_days INTEGER NOT NULL DEFAULT 7,
          trial_days INTEGER DEFAULT NULL,
          trial_approved_at TEXT DEFAULT NULL,
          activated_at TEXT DEFAULT NULL,
          custom_features_json TEXT DEFAULT NULL,
          ai_quota_override INTEGER DEFAULT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO subscriptions_next (
          id, school_id, tenant_id, plan_code, price_eur, billing_cadence, status,
          start_date, renewal_date, expiration_date, grace_period_days,
          trial_days, trial_approved_at, activated_at,
          custom_features_json, ai_quota_override, created_at, updated_at
        )
        SELECT
          id, school_id, tenant_id, plan_code, price_eur, billing_cadence, status,
          start_date, renewal_date, expiration_date, grace_period_days,
          trial_days, trial_approved_at, activated_at,
          custom_features_json, ai_quota_override, created_at, updated_at
        FROM subscriptions;
        DROP TABLE subscriptions;
        ALTER TABLE subscriptions_next RENAME TO subscriptions;
        CREATE INDEX IF NOT EXISTS idx_subs_tenant ON subscriptions(tenant_id);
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

function seedReferenceData(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const insertRole = db.prepare(`
    INSERT OR IGNORE INTO roles (id, code, label, permissions_json) VALUES (?, ?, ?, ?)
  `);
  insertRole.run(
    'role_super_admin',
    'super_admin',
    'Super Administrateur Plateforme',
    JSON.stringify(['*'])
  );
  insertRole.run(
    'role_school_admin',
    'school_admin',
    'Administrateur Établissement',
    JSON.stringify(['school:read', 'school:write', 'school:users'])
  );
  insertRole.run(
    'role_school_staff',
    'school_staff',
    'Équipe Pédagogique',
    JSON.stringify(['school:read'])
  );

  // Types d'établissements pédagogiques
  const insertInstType = db.prepare(`
    INSERT OR IGNORE INTO institution_types (
      id, code, label, short_label, audience_label, default_levels_json, description,
      is_system, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of DEFAULT_INSTITUTION_TYPES) {
    insertInstType.run(
      `inst_${t.code}`,
      t.code,
      t.label,
      t.shortLabel,
      t.audienceLabel,
      JSON.stringify(t.defaultLevels),
      t.description,
      t.isSystem ? 1 : 0,
      t.isActive ? 1 : 0,
      now,
      now
    );
  }

  // Catalogue de formules SaaS (MAD)
  const insertPlan = db.prepare(`
    INSERT OR IGNORE INTO plans (
      id, code, name, institution_type, tier_family, monthly_price_eur, quarterly_monthly_price_eur,
      annual_monthly_price_eur, max_students, ai_monthly_quota, support_tier, is_custom_quote, is_active,
      display_order, description, features_json, planned_features_json, currency, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'MAD', ?)
  `);

  for (const bp of DEFAULT_PLAN_BLUEPRINTS) {
    insertPlan.run(
      bp.id,
      bp.code,
      bp.name,
      bp.institutionType,
      bp.tierFamily,
      bp.monthlyPriceMad,
      bp.quarterlyMonthlyPriceMad,
      bp.annualMonthlyPriceMad,
      bp.maxStudents,
      bp.aiMonthlyQuota,
      bp.supportTier,
      bp.isCustomQuote ? 1 : 0,
      bp.displayOrder,
      bp.description,
      JSON.stringify(bp.features),
      JSON.stringify(bp.plannedFeatures),
      now
    );
  }

  // Migration idempotente unique vers le catalogue MAD enrichi (sans écraser les modifs ultérieures du Super Admin)
  const migrated = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'saas_catalog_mad_v1'`)
    .get() as { value: string } | undefined;

  if (!migrated) {
    const updatePlanStmt = db.prepare(`
      UPDATE plans SET
        name = ?,
        institution_type = ?,
        tier_family = ?,
        monthly_price_eur = ?,
        quarterly_monthly_price_eur = ?,
        annual_monthly_price_eur = ?,
        max_students = ?,
        ai_monthly_quota = ?,
        support_tier = ?,
        is_custom_quote = ?,
        display_order = ?,
        description = ?,
        features_json = ?,
        planned_features_json = ?,
        currency = 'MAD',
        updated_at = ?
      WHERE code = ?
    `);

    for (const bp of DEFAULT_PLAN_BLUEPRINTS) {
      updatePlanStmt.run(
        bp.name,
        bp.institutionType,
        bp.tierFamily,
        bp.monthlyPriceMad,
        bp.quarterlyMonthlyPriceMad,
        bp.annualMonthlyPriceMad,
        bp.maxStudents,
        bp.aiMonthlyQuota,
        bp.supportTier,
        bp.isCustomQuote ? 1 : 0,
        bp.displayOrder,
        bp.description,
        JSON.stringify(bp.features),
        JSON.stringify(bp.plannedFeatures),
        now,
        bp.code
      );
    }

    // Séparer proprement l'ancien champ mixte institution_type = 'reseau_multi_campus'
    for (const tbl of ['schools', 'prospects', 'demo_requests', 'subscription_requests']) {
      db.prepare(
        `UPDATE ${tbl}
         SET organization_structure = 'reseau_multi_campus',
             institution_type = 'primaire_college_lycee'
         WHERE institution_type = 'reseau_multi_campus'`
      ).run();
    }

    db.prepare(
      `INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('saas_catalog_mad_v1', ?, ?)`
    ).run(now, now);
  }

  // Migration idempotente des tarifs trimestriels sur bases existantes
  const quarterlyMigrated = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'saas_catalog_trimestriel_v1'`)
    .get() as { value: string } | undefined;

  if (!quarterlyMigrated) {
    const updateQuarterlyStmt = db.prepare(`
      UPDATE plans SET quarterly_monthly_price_eur = ?
      WHERE code = ? AND COALESCE(quarterly_monthly_price_eur, 0) = 0 AND is_custom_quote = 0
    `);
    for (const bp of DEFAULT_PLAN_BLUEPRINTS) {
      if (!bp.isCustomQuote) {
        updateQuarterlyStmt.run(bp.quarterlyMonthlyPriceMad, bp.code);
      }
    }
    db.prepare(
      `UPDATE plans SET quarterly_monthly_price_eur = ROUND(monthly_price_eur * 0.92)
       WHERE COALESCE(quarterly_monthly_price_eur, 0) = 0 AND is_custom_quote = 0 AND monthly_price_eur > 0`
    ).run();
    db.prepare(
      `INSERT OR REPLACE INTO system_settings (key, value, updated_at) VALUES ('saas_catalog_trimestriel_v1', ?, ?)`
    ).run(now, now);
  }

  db.prepare(`
    INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
  `).run('grace_period_days', '7', now);
}
