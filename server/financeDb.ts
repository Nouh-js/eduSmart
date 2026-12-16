import type { DatabaseSync } from 'node:sqlite';

function hasColumn(db: DatabaseSync, tableName: string, colName: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === colName);
}

function addColumnIfMissing(db: DatabaseSync, tableName: string, colName: string, definition: string) {
  if (!hasColumn(db, tableName, colName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${definition};`);
  }
}

export function ensureFinanceSchema(db: DatabaseSync): void {
  // 1. Migration sûre et idempotente de fee_types (ajout des 8 catégories + périodicité + niveau/classe)
  const feeTableRow = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'fee_types'`)
    .get() as { sql?: string } | undefined;

  if (feeTableRow?.sql && !feeTableRow.sql.includes('reinscription')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE fee_types_v2 (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          category TEXT NOT NULL CHECK (
            category IN (
              'inscription',
              'reinscription',
              'mensualite',
              'transport',
              'cantine',
              'activites',
              'fournitures',
              'autre'
            )
          ),
          default_amount REAL NOT NULL,
          periodicity TEXT NOT NULL DEFAULT 'unique' CHECK (
            periodicity IN ('unique', 'mensuel', 'trimestriel', 'annuel')
          ),
          target_level TEXT,
          target_class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
          description TEXT,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT,
          UNIQUE (tenant_id, code)
        );

        INSERT INTO fee_types_v2 (
          id, tenant_id, code, name, category, default_amount, periodicity,
          target_level, target_class_id, description, enabled, created_at, updated_at
        )
        SELECT
          id, tenant_id, code, name, category, default_amount,
          CASE WHEN category = 'mensualite' OR category = 'transport' OR category = 'cantine' THEN 'mensuel' ELSE 'unique' END,
          NULL, NULL, NULL, enabled, created_at, created_at
        FROM fee_types;

        DROP TABLE fee_types;
        ALTER TABLE fee_types_v2 RENAME TO fee_types;
        CREATE INDEX IF NOT EXISTS idx_fee_types_tenant ON fee_types(tenant_id);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  } else if (feeTableRow?.sql) {
    addColumnIfMissing(
      db,
      'fee_types',
      'periodicity',
      `TEXT NOT NULL DEFAULT 'unique' CHECK (periodicity IN ('unique', 'mensuel', 'trimestriel', 'annuel'))`
    );
    addColumnIfMissing(db, 'fee_types', 'target_level', 'TEXT');
    addColumnIfMissing(db, 'fee_types', 'target_class_id', 'TEXT REFERENCES classes(id) ON DELETE SET NULL');
    addColumnIfMissing(db, 'fee_types', 'description', 'TEXT');
    addColumnIfMissing(db, 'fee_types', 'updated_at', 'TEXT');
  }

  // 2. Colonnes enrichies sur student_charges (compatibles à 100% avec l'existant)
  addColumnIfMissing(db, 'student_charges', 'class_id', 'TEXT REFERENCES classes(id) ON DELETE SET NULL');
  addColumnIfMissing(db, 'student_charges', 'schedule_batch_id', 'TEXT');
  addColumnIfMissing(db, 'student_charges', 'period_key', 'TEXT');
  addColumnIfMissing(db, 'student_charges', 'discount_reason', 'TEXT');
  addColumnIfMissing(db, 'student_charges', 'postponed_from_date', 'TEXT');
  addColumnIfMissing(db, 'student_charges', 'postponed_reason', 'TEXT');
  addColumnIfMissing(db, 'student_charges', 'reminder_count', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'student_charges', 'last_reminded_at', 'TEXT');

  // 3. Colonnes enrichies sur school_payments
  addColumnIfMissing(db, 'school_payments', 'notes', 'TEXT');

  // 4. Nouvelles tables financières : Relances, Historique d'échéances & Paramètres financiers
  db.exec(`
    CREATE TABLE IF NOT EXISTS payment_reminders (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      charge_id TEXT REFERENCES student_charges(id) ON DELETE SET NULL,
      guardian_name TEXT,
      guardian_email TEXT,
      guardian_phone TEXT,
      channel TEXT NOT NULL CHECK (channel IN ('portail_parent', 'email', 'sms_log', 'courrier')),
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      amount_due REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'queued', 'recorded')),
      sent_by_user_id TEXT NOT NULL,
      sent_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_charge_history (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      charge_id TEXT NOT NULL REFERENCES student_charges(id) ON DELETE CASCADE,
      action TEXT NOT NULL CHECK (
        action IN (
          'created',
          'updated',
          'postponed',
          'discount_updated',
          'cancelled',
          'payment_recorded',
          'reminded'
        )
      ),
      details TEXT NOT NULL,
      previous_due_date TEXT,
      new_due_date TEXT,
      previous_net_amount REAL,
      new_net_amount REAL,
      actor_user_id TEXT,
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS financial_settings (
      tenant_id TEXT PRIMARY KEY REFERENCES schools(tenant_id) ON DELETE CASCADE,
      currency TEXT NOT NULL DEFAULT 'MAD',
      receipt_prefix TEXT NOT NULL DEFAULT 'REC',
      default_due_day INTEGER NOT NULL DEFAULT 5,
      grace_days_before_overdue INTEGER NOT NULL DEFAULT 0,
      allow_partial_payments INTEGER NOT NULL DEFAULT 1,
      default_school_months INTEGER NOT NULL DEFAULT 10,
      late_fee_percent REAL NOT NULL DEFAULT 0,
      receipt_footer_note TEXT,
      reminder_template_subject TEXT,
      reminder_template_body TEXT,
      enabled_payment_methods_json TEXT NOT NULL DEFAULT '["especes","virement","cheque","carte"]',
      updated_by_name TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_charges_tenant_due ON student_charges(tenant_id, academic_year_id, due_date);
    CREATE INDEX IF NOT EXISTS idx_charges_tenant_period ON student_charges(tenant_id, student_id, academic_year_id, period_key);
    CREATE INDEX IF NOT EXISTS idx_payments_tenant_date ON school_payments(tenant_id, payment_date);
    CREATE INDEX IF NOT EXISTS idx_reminders_tenant ON payment_reminders(tenant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_charge_history_charge ON financial_charge_history(tenant_id, charge_id, created_at);
  `);
}
