import { ApiError, getSchoolToken, getSuperAdminToken } from './apiClient';
import type {
  AdminTicketDetailResponse,
  AdminTicketListResponse,
  EduSupportAiResponse,
  HelpCenterResponse,
  KnowledgeArticleItem,
  KnowledgeAudience,
  KnowledgeStatus,
  SchoolTicketDetailResponse,
  SchoolTicketListResponse,
  SupportAnalyticsResponse,
  SupportAttachmentInput,
  SupportGuideItem,
  SupportOperatorOption,
  SupportPriority,
  SupportSlaRow,
  SupportStatus,
} from '../types/support';

async function supportFetch<T>(
  url: string,
  options: RequestInit = {},
  token: string | null
): Promise<T> {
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
    throw new ApiError(resp.status, data.code || 'API_ERROR', data.error || `Erreur serveur (${resp.status})`);
  }
  return data;
}

function buildQuery(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && value !== 'all') qs.set(key, value);
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export async function downloadSupportAttachment(
  url: string,
  fileName: string,
  scope: 'school' | 'admin'
): Promise<void> {
  const token = scope === 'admin' ? getSuperAdminToken() : getSchoolToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    throw new ApiError(resp.status, 'DOWNLOAD_ERROR', 'Impossible de télécharger la pièce jointe.');
  }
  const blob = await resp.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(objectUrl);
}

export async function fileToSupportAttachment(file: File): Promise<SupportAttachmentInput> {
  const maxBytes = 3 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`Le fichier « ${file.name} » dépasse la limite de 3 Mo.`);
  }
  const allowedMimes = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]);
  const mimeType = file.type || 'application/octet-stream';
  if (!allowedMimes.has(mimeType)) {
    throw new Error(
      `Format non autorisé pour « ${file.name} » (PDF, PNG, JPG, WEBP, TXT, CSV, XLSX uniquement).`
    );
  }
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error(`Lecture impossible pour « ${file.name} ».`));
    reader.readAsDataURL(file);
  });
  return {
    fileName: file.name,
    mimeType,
    contentBase64: base64,
  };
}

export const schoolSupportApi = {
  listTickets: (filters: {
    status?: string;
    priority?: string;
    category?: string;
    search?: string;
  } = {}) =>
    supportFetch<SchoolTicketListResponse>(
      `/api/school/app/support/tickets${buildQuery(filters)}`,
      {},
      getSchoolToken()
    ),

  createTicket: (payload: {
    subject: string;
    category: string;
    priority: SupportPriority;
    description: string;
    attachments?: SupportAttachmentInput[];
    aiAssisted?: boolean;
  }) =>
    supportFetch<SchoolTicketDetailResponse>(
      '/api/school/app/support/tickets',
      { method: 'POST', body: JSON.stringify(payload) },
      getSchoolToken()
    ),

  getTicketDetail: (id: string) =>
    supportFetch<SchoolTicketDetailResponse>(
      `/api/school/app/support/tickets/${id}`,
      {},
      getSchoolToken()
    ),

  replyTicket: (
    id: string,
    payload: { body: string; attachments?: SupportAttachmentInput[] }
  ) =>
    supportFetch<SchoolTicketDetailResponse>(
      `/api/school/app/support/tickets/${id}/reply`,
      { method: 'POST', body: JSON.stringify(payload) },
      getSchoolToken()
    ),

  confirmResolution: (id: string) =>
    supportFetch<SchoolTicketDetailResponse>(
      `/api/school/app/support/tickets/${id}/confirm-resolution`,
      { method: 'POST', body: JSON.stringify({}) },
      getSchoolToken()
    ),

  reopenTicket: (id: string, reason?: string) =>
    supportFetch<SchoolTicketDetailResponse>(
      `/api/school/app/support/tickets/${id}/reopen`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      getSchoolToken()
    ),

  rateTicket: (id: string, payload: { rating: number; comment?: string }) =>
    supportFetch<SchoolTicketDetailResponse>(
      `/api/school/app/support/tickets/${id}/rate`,
      { method: 'POST', body: JSON.stringify(payload) },
      getSchoolToken()
    ),

  getHelpCenter: (filters: { category?: string; search?: string } = {}) =>
    supportFetch<HelpCenterResponse>(
      `/api/school/app/support/help-center${buildQuery(filters)}`,
      {},
      getSchoolToken()
    ),

  askEduSupportAi: (question: string) =>
    supportFetch<EduSupportAiResponse>(
      '/api/school/app/ai/eduadmin/support-assist',
      { method: 'POST', body: JSON.stringify({ question }) },
      getSchoolToken()
    ),
};

export const portalHelpApi = {
  getHelpCenter: (audience: 'parent' | 'teacher', filters: { category?: string; search?: string } = {}) =>
    supportFetch<HelpCenterResponse>(
      `/api/${audience}/help-center${buildQuery(filters)}`,
      {},
      getSchoolToken()
    ),

  askEduSupportAi: (question: string) =>
    supportFetch<EduSupportAiResponse>(
      '/api/portal/help-center/assist',
      { method: 'POST', body: JSON.stringify({ question }) },
      getSchoolToken()
    ),
};

export const adminSupportApi = {
  getMe: () =>
    supportFetch<{
      operator: {
        userId: string;
        email: string;
        fullName: string;
        roleCode: 'super_admin' | 'agent_support';
      };
    }>('/api/admin/support/me', {}, getSuperAdminToken()),

  listTickets: (filters: {
    schoolId?: string;
    tenantId?: string;
    category?: string;
    priority?: string;
    status?: string;
    assignedAgentId?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
  } = {}) =>
    supportFetch<AdminTicketListResponse>(
      `/api/admin/support/tickets${buildQuery(filters)}`,
      {},
      getSuperAdminToken()
    ),

  getTicketDetail: (id: string) =>
    supportFetch<AdminTicketDetailResponse>(
      `/api/admin/support/tickets/${id}`,
      {},
      getSuperAdminToken()
    ),

  replyOrNote: (
    id: string,
    payload: {
      body: string;
      isInternalNote?: boolean;
      nextStatus?: SupportStatus;
      attachments?: SupportAttachmentInput[];
    }
  ) =>
    supportFetch<AdminTicketDetailResponse>(
      `/api/admin/support/tickets/${id}/reply`,
      { method: 'POST', body: JSON.stringify(payload) },
      getSuperAdminToken()
    ),

  assignTicket: (id: string, assignedAgentId: string | null) =>
    supportFetch<AdminTicketDetailResponse>(
      `/api/admin/support/tickets/${id}/assign`,
      { method: 'POST', body: JSON.stringify({ assignedAgentId }) },
      getSuperAdminToken()
    ),

  updateTicket: (
    id: string,
    payload: {
      status?: SupportStatus;
      priority?: SupportPriority;
      priorityReason?: string;
    }
  ) =>
    supportFetch<AdminTicketDetailResponse>(
      `/api/admin/support/tickets/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      getSuperAdminToken()
    ),

  getAnalytics: () =>
    supportFetch<SupportAnalyticsResponse>('/api/admin/support/analytics', {}, getSuperAdminToken()),

  getSlaSettings: () =>
    supportFetch<{ slaSettings: SupportSlaRow[] }>('/api/admin/support/sla', {}, getSuperAdminToken()),

  updateSlaSettings: (
    items: Array<{
      priority: SupportPriority;
      firstResponseTargetHours: number;
      resolutionTargetHours: number;
      escalationEnabled: boolean;
      slaDisclaimer: string;
    }>
  ) =>
    supportFetch<{ slaSettings: SupportSlaRow[] }>(
      '/api/admin/support/sla',
      { method: 'PUT', body: JSON.stringify({ items }) },
      getSuperAdminToken()
    ),

  listKnowledgeBase: (filters: { status?: string; search?: string } = {}) =>
    supportFetch<{ articles: KnowledgeArticleItem[]; guides: SupportGuideItem[] }>(
      `/api/admin/support/knowledge-base${buildQuery(filters)}`,
      {},
      getSuperAdminToken()
    ),

  upsertArticle: (payload: {
    id?: string;
    title: string;
    category: string;
    audience: KnowledgeAudience;
    summary: string;
    content: string;
    tags?: string[];
    status: KnowledgeStatus;
  }) =>
    supportFetch<{ article: KnowledgeArticleItem }>(
      payload.id
        ? `/api/admin/support/knowledge-base/articles/${payload.id}`
        : '/api/admin/support/knowledge-base/articles',
      { method: payload.id ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
      getSuperAdminToken()
    ),

  upsertGuide: (payload: {
    id?: string;
    title: string;
    category: string;
    audience: KnowledgeAudience;
    summary: string;
    steps: Array<{ title: string; detail: string }>;
    faqItems: Array<{ question: string; answer: string }>;
    pdfUrl?: string;
    status: KnowledgeStatus;
  }) =>
    supportFetch<{ guide: SupportGuideItem }>(
      payload.id
        ? `/api/admin/support/knowledge-base/guides/${payload.id}`
        : '/api/admin/support/knowledge-base/guides',
      { method: payload.id ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
      getSuperAdminToken()
    ),

  listAgents: () =>
    supportFetch<{ operators: SupportOperatorOption[] }>(
      '/api/admin/support/agents',
      {},
      getSuperAdminToken()
    ),

  createAgent: (payload: {
    fullName: string;
    email: string;
    password: string;
    specialty?: string;
  }) =>
    supportFetch<{ agent: SupportOperatorOption }>(
      '/api/admin/support/agents',
      { method: 'POST', body: JSON.stringify(payload) },
      getSuperAdminToken()
    ),

  updateAgentStatus: (id: string, status: 'active' | 'inactive') =>
    supportFetch<{ agent: { ok: boolean; status: string } }>(
      `/api/admin/support/agents/${id}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      getSuperAdminToken()
    ),
};
