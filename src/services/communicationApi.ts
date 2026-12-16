import { ApiError, getSchoolToken } from './apiClient';
import type {
  AnnouncementCategory,
  AnnouncementItem,
  AnnouncementStats,
  AnnouncementStatus,
  AnnouncementTargetType,
  CommunicationDirectory,
  CommunicationNotificationItem,
  ConversationDetailResponse,
  ConversationSummary,
  ParentCommChannel,
  ParentCommStats,
  ParentCommType,
  ParentCommunicationItem,
  ParentCommunicationTemplate,
  StudentLinkedContext,
} from '../types/communication';

async function commFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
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

export const communicationApi = {
  getDirectory: () =>
    commFetch<CommunicationDirectory>('/api/school/app/communication/directory'),

  getStudentContext: (studentId: string) =>
    commFetch<StudentLinkedContext>(
      `/api/school/app/communication/students/${encodeURIComponent(studentId)}/context`
    ),

  // Annonces
  listAnnouncements: (params: { q?: string; status?: string; category?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.status) qs.set('status', params.status);
    if (params.category) qs.set('category', params.category);
    return commFetch<{ items: AnnouncementItem[]; stats: AnnouncementStats }>(
      `/api/school/app/communication/announcements?${qs.toString()}`
    );
  },

  getAnnouncement: (id: string) =>
    commFetch<AnnouncementItem>(`/api/school/app/communication/announcements/${encodeURIComponent(id)}`),

  createAnnouncement: (payload: {
    title: string;
    content: string;
    category: AnnouncementCategory;
    status: Exclude<AnnouncementStatus, 'archivee'>;
    publishAt?: string | null;
    expiresAt?: string | null;
    recipients: Array<{ targetType: AnnouncementTargetType; targetValue?: string | null }>;
    attachments?: Array<{ fileName: string; fileUrl: string; fileType?: string | null }>;
  }) =>
    commFetch<AnnouncementItem>('/api/school/app/communication/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAnnouncement: (
    id: string,
    payload: {
      title?: string;
      content?: string;
      category?: AnnouncementCategory;
      status?: AnnouncementStatus;
      publishAt?: string | null;
      expiresAt?: string | null;
      recipients?: Array<{ targetType: AnnouncementTargetType; targetValue?: string | null }>;
      attachments?: Array<{ fileName: string; fileUrl: string; fileType?: string | null }>;
    }
  ) =>
    commFetch<AnnouncementItem>(
      `/api/school/app/communication/announcements/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteAnnouncement: (id: string) =>
    commFetch<{ ok: boolean }>(
      `/api/school/app/communication/announcements/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  // Messagerie interne
  listConversations: (params: { q?: string; archived?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.archived) qs.set('archived', '1');
    return commFetch<{ items: ConversationSummary[]; totalUnread: number }>(
      `/api/school/app/communication/conversations?${qs.toString()}`
    );
  },

  createConversation: (payload: {
    subject: string;
    body: string;
    participantUserIds?: string[];
    guardianIds?: string[];
    studentId?: string | null;
    attachments?: Array<{ fileName: string; fileUrl: string; fileType?: string | null }>;
  }) =>
    commFetch<ConversationDetailResponse>('/api/school/app/communication/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getConversation: (id: string, markRead = true) =>
    commFetch<ConversationDetailResponse>(
      `/api/school/app/communication/conversations/${encodeURIComponent(id)}?markRead=${markRead ? '1' : '0'}`
    ),

  sendMessage: (
    conversationId: string,
    payload: {
      body: string;
      attachments?: Array<{ fileName: string; fileUrl: string; fileType?: string | null }>;
    }
  ) =>
    commFetch<ConversationDetailResponse>(
      `/api/school/app/communication/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateConversationState: (
    conversationId: string,
    payload: { isArchived?: boolean; markUnread?: boolean }
  ) =>
    commFetch<{ ok: boolean }>(
      `/api/school/app/communication/conversations/${encodeURIComponent(conversationId)}/state`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  // Communications parents
  listParentCommunications: (
    params: { q?: string; type?: string; channel?: string; status?: string; classId?: string } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.type) qs.set('type', params.type);
    if (params.channel) qs.set('channel', params.channel);
    if (params.status) qs.set('status', params.status);
    if (params.classId) qs.set('classId', params.classId);
    return commFetch<{
      items: ParentCommunicationItem[];
      stats: ParentCommStats;
      templates: ParentCommunicationTemplate[];
      capabilities: { emailConfigured: boolean; smsConfigured: boolean };
    }>(`/api/school/app/communication/parents?${qs.toString()}`);
  },

  createParentCommunication: (payload: {
    studentId: string;
    guardianId: string;
    classId?: string | null;
    academicYearId?: string | null;
    type: ParentCommType;
    channel: ParentCommChannel;
    templateCode?: string | null;
    subject: string;
    message: string;
    relatedEntityType?: string | null;
    relatedEntityId?: string | null;
    relatedSummary?: string | null;
    scheduledAt?: string | null;
    saveAsDraft?: boolean;
  }) =>
    commFetch<ParentCommunicationItem>('/api/school/app/communication/parents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  retryParentCommunication: (id: string, channel?: ParentCommChannel) =>
    commFetch<ParentCommunicationItem>(
      `/api/school/app/communication/parents/${encodeURIComponent(id)}/retry`,
      {
        method: 'POST',
        body: JSON.stringify({ channel }),
      }
    ),

  // Notifications
  listNotifications: (params: { unreadOnly?: boolean; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.unreadOnly) qs.set('unreadOnly', '1');
    if (params.limit) qs.set('limit', String(params.limit));
    return commFetch<{ items: CommunicationNotificationItem[]; unreadCount: number }>(
      `/api/school/app/communication/notifications?${qs.toString()}`
    );
  },

  markNotificationRead: (id: string) =>
    commFetch<{ ok: boolean }>(
      `/api/school/app/communication/notifications/${encodeURIComponent(id)}/read`,
      { method: 'PATCH' }
    ),

  markAllNotificationsRead: () =>
    commFetch<{ ok: boolean }>('/api/school/app/communication/notifications/read-all', {
      method: 'POST',
    }),
};
