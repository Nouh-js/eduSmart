import type { DatabaseSync } from 'node:sqlite';

export function ensureAutomationSchema(db: DatabaseSync): void {
  db.exec(`
    -- Règles d'automatisation configurables par établissement
    CREATE TABLE IF NOT EXISTS automation_rules (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      rule_key TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL CHECK (
        category IN ('scolarite', 'pedagogie', 'finance', 'documents', 'communication', 'support_saas')
      ),
      enabled INTEGER NOT NULL DEFAULT 1,
      channel TEXT NOT NULL DEFAULT 'portail_parents' CHECK (
        channel IN ('portail_parents', 'email', 'both', 'interne')
      ),
      allowed_recipients TEXT NOT NULL,
      require_human_validation INTEGER NOT NULL DEFAULT 0,
      frequency_mode TEXT NOT NULL DEFAULT 'immediate' CHECK (
        frequency_mode IN ('immediate', 'daily', 'weekly', 'manual')
      ),
      cooldown_minutes INTEGER NOT NULL DEFAULT 0,
      message_template TEXT,
      last_executed_at TEXT,
      last_status TEXT,
      updated_by_user_id TEXT,
      updated_by_name TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, rule_key)
    );

    -- Déclencheurs associés aux règles
    CREATE TABLE IF NOT EXISTS automation_triggers (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE,
      event_name TEXT NOT NULL,
      source_module TEXT NOT NULL,
      trigger_description TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      UNIQUE (rule_id, event_name)
    );

    -- Conditions paramétrables associées aux règles
    CREATE TABLE IF NOT EXISTS automation_conditions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE,
      condition_key TEXT NOT NULL,
      condition_label TEXT NOT NULL,
      operator TEXT NOT NULL CHECK (operator IN ('eq', 'gte', 'lte', 'bool', 'in')),
      value_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE (rule_id, condition_key)
    );

    -- Planification des tâches périodiques par établissement
    CREATE TABLE IF NOT EXISTS automation_schedules (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE,
      schedule_key TEXT NOT NULL,
      cadence_minutes INTEGER NOT NULL DEFAULT 1440,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      next_run_at TEXT,
      last_summary TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, schedule_key)
    );

    -- Historique & file d'exécution idempotente des automatisations
    CREATE TABLE IF NOT EXISTS automation_executions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE,
      rule_key TEXT NOT NULL,
      event_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      trigger_event TEXT NOT NULL,
      target_entity_type TEXT,
      target_entity_id TEXT,
      actor_user_id TEXT,
      actor_role TEXT,
      action_summary TEXT NOT NULL,
      result_summary TEXT,
      status TEXT NOT NULL CHECK (
        status IN ('en_attente', 'en_cours', 'reussie', 'echouee', 'annulee')
      ),
      requires_validation INTEGER NOT NULL DEFAULT 0,
      validated_by_user_id TEXT,
      validated_by_name TEXT,
      validated_at TEXT,
      pending_payload_json TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      error_message TEXT,
      loop_depth INTEGER NOT NULL DEFAULT 0,
      parent_execution_id TEXT,
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (tenant_id, idempotency_key)
    );

    -- Journal granulaire des étapes d'exécution (sans données sensibles mineurs)
    CREATE TABLE IF NOT EXISTS automation_action_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      execution_id TEXT NOT NULL REFERENCES automation_executions(id) ON DELETE CASCADE,
      step_order INTEGER NOT NULL DEFAULT 1,
      step_name TEXT NOT NULL,
      target_module TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ok', 'skipped', 'error', 'pending_validation')),
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_auto_rules_tenant ON automation_rules(tenant_id, category, enabled);
    CREATE INDEX IF NOT EXISTS idx_auto_triggers_event ON automation_triggers(tenant_id, event_name, is_active);
    CREATE INDEX IF NOT EXISTS idx_auto_conditions_rule ON automation_conditions(tenant_id, rule_id);
    CREATE INDEX IF NOT EXISTS idx_auto_schedules_due ON automation_schedules(tenant_id, is_active, next_run_at);
    CREATE INDEX IF NOT EXISTS idx_auto_exec_tenant ON automation_executions(tenant_id, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_auto_exec_rule ON automation_executions(tenant_id, rule_key, created_at);
    CREATE INDEX IF NOT EXISTS idx_auto_action_logs_exec ON automation_action_logs(tenant_id, execution_id, step_order);
  `);
}
