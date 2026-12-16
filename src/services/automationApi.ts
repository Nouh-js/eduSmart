import { ApiError, getSchoolToken } from './apiClient';
import type {
  AutomationAiAssistResponse,
  AutomationChannel,
  AutomationExecutionItem,
  AutomationFrequency,
  AutomationRuleItem,
  AutomationWorkspaceResponse,
} from '../types/automation';

async function autoFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getSchoolToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(url, { ...options, headers });
  const data = (await resp.json().catch(() => ({}))) as { error?: string; code?: string } & T;
  if (!resp.ok) {
    throw new ApiError(
      resp.status,
      data.code || 'API_ERROR',
      data.error || `Erreur serveur (${resp.status})`
    );
  }
  return data;
}

export const automationApi = {
  getWorkspace: () =>
    autoFetch<AutomationWorkspaceResponse>('/api/school/app/automations/workspace'),

  updateRule: (
    ruleKey: string,
    payload: {
      enabled?: boolean;
      channel?: AutomationChannel;
      requireHumanValidation?: boolean;
      frequencyMode?: AutomationFrequency;
      cooldownMinutes?: number;
      messageTemplate?: string;
      conditions?: Record<string, unknown>;
    }
  ) =>
    autoFetch<AutomationRuleItem>(
      `/api/school/app/automations/rules/${encodeURIComponent(ruleKey)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  listExecutions: (params?: {
    status?: string;
    ruleKey?: string;
    q?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.ruleKey && params.ruleKey !== 'all') qs.set('ruleKey', params.ruleKey);
    if (params?.q) qs.set('q', params.q);
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return autoFetch<{ items: AutomationExecutionItem[] }>(
      `/api/school/app/automations/executions${query ? `?${query}` : ''}`
    );
  },

  approveExecution: (id: string) =>
    autoFetch<{ ok: boolean; status: string; summary: string }>(
      `/api/school/app/automations/executions/${encodeURIComponent(id)}/approve`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  cancelExecution: (id: string, reason?: string) =>
    autoFetch<{ ok: boolean; status: string }>(
      `/api/school/app/automations/executions/${encodeURIComponent(id)}/cancel`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),

  retryExecution: (id: string) =>
    autoFetch<{ ok: boolean; status: string; attempts: number; summary: string }>(
      `/api/school/app/automations/executions/${encodeURIComponent(id)}/retry`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  runSchedulesNow: () =>
    autoFetch<{ ok: boolean; rulesProcessed: number; results: Array<Record<string, unknown>> }>(
      '/api/school/app/automations/run-schedules',
      { method: 'POST', body: JSON.stringify({}) }
    ),

  assistAutomation: (payload: {
    mode:
      | 'summary'
      | 'diagnose_errors'
      | 'suggest_rules'
      | 'draft_message'
      | 'prepare_reminder'
      | 'explain_execution';
    ruleKey?: string;
    executionId?: string;
    question?: string;
  }) =>
    autoFetch<AutomationAiAssistResponse>('/api/school/app/ai/eduadmin/automation-assist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
