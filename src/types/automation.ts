export type AutomationCategory =
  | 'scolarite'
  | 'pedagogie'
  | 'finance'
  | 'documents'
  | 'communication'
  | 'support_saas';

export type AutomationChannel = 'portail_parents' | 'email' | 'both' | 'interne';
export type AutomationFrequency = 'immediate' | 'daily' | 'weekly' | 'manual';
export type AutomationExecutionStatus =
  | 'en_attente'
  | 'en_cours'
  | 'reussie'
  | 'echouee'
  | 'annulee';

export interface AutomationTriggerItem {
  id: string;
  rule_id: string;
  event_name: string;
  source_module: string;
  description: string;
}

export interface AutomationConditionItem {
  id: string;
  rule_id: string;
  condition_key: string;
  label: string;
  operator: 'eq' | 'gte' | 'lte' | 'bool' | 'in';
  value_json: string;
  value: unknown;
}

export interface AutomationScheduleItem {
  id: string;
  rule_id: string;
  schedule_key: string;
  cadence_minutes: number;
  last_run_at: string | null;
  next_run_at: string | null;
  is_active: number;
}

export interface AutomationRuleItem {
  id: string;
  tenant_id: string;
  rule_key: string;
  name: string;
  description: string;
  category: AutomationCategory;
  enabled: boolean;
  channel: AutomationChannel;
  allowed_recipients: string;
  require_human_validation: boolean;
  frequency_mode: AutomationFrequency;
  cooldown_minutes: number;
  message_template: string | null;
  last_executed_at: string | null;
  last_status: string | null;
  updated_by_name: string | null;
  updated_at: string;
  triggers: AutomationTriggerItem[];
  conditions: AutomationConditionItem[];
  schedule: AutomationScheduleItem | null;
}

export interface AutomationActionLogItem {
  id: string;
  execution_id: string;
  step_order: number;
  step_name: string;
  target_module: string;
  status: 'ok' | 'skipped' | 'warning' | 'error';
  details: string;
  created_at: string;
}

export interface AutomationExecutionItem {
  id: string;
  tenant_id: string;
  rule_id: string;
  rule_key: string;
  rule_name: string;
  rule_category: AutomationCategory;
  rule_channel: AutomationChannel;
  trigger_event: string;
  target_entity_type: string | null;
  target_entity_id: string | null;
  status: AutomationExecutionStatus;
  requires_validation: boolean;
  validated_by_name: string | null;
  validated_at: string | null;
  action_summary: string;
  result_summary: string | null;
  error_message: string | null;
  attempts: number;
  max_attempts: number;
  loop_depth: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  pending_payload: Record<string, unknown> | null;
  logs: AutomationActionLogItem[];
}

export interface AutomationWorkspaceStats {
  totalRules: number;
  activeRules: number;
  pendingValidations: number;
  succeededExecutions: number;
  failedExecutions: number;
  cancelledExecutions: number;
}

export interface AutomationWorkspaceResponse {
  rules: AutomationRuleItem[];
  stats: AutomationWorkspaceStats;
}

export interface AutomationAiAssistResponse {
  mode: string;
  summary: string;
  suggestedMessageTemplate: string | null;
  suggestedRuleIdeas: string[];
  modelUsed: string;
  humanControlNotice: string;
}
