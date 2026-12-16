export type SupportPriority = 'faible' | 'normale' | 'haute' | 'critique';
export type SupportStatus = 'nouveau' | 'en_cours' | 'en_attente_client' | 'resolu' | 'ferme';
export type KnowledgeAudience = 'all' | 'school_admin' | 'teacher' | 'parent';
export type KnowledgeStatus = 'brouillon' | 'publie' | 'archive';

export interface SupportCategoryOption {
  code: string;
  label: string;
}

export interface SupportAttachmentInput {
  fileName: string;
  mimeType: string;
  contentBase64: string;
}

export interface SupportAttachmentItem {
  id: string;
  ticket_id: string;
  message_id: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_name: string;
  is_internal_only?: number;
  created_at: string;
}

export interface SupportMessageItem {
  id: string;
  ticket_id: string;
  author_name: string;
  author_role: string;
  author_scope: 'client' | 'support';
  is_internal_note?: number;
  body: string;
  created_at: string;
  attachments: SupportAttachmentItem[];
}

export interface SupportActivityItem {
  id: string;
  actor_name: string;
  actor_scope: 'client' | 'support' | 'system';
  action: string;
  details: string;
  is_internal_only?: number;
  created_at: string;
}

export interface SupportAssignmentItem {
  id: string;
  ticket_id: string;
  assigned_agent_id: string | null;
  assigned_agent_name: string | null;
  assigned_by_name: string;
  created_at: string;
}

export interface SupportSlaRow {
  priority: SupportPriority;
  first_response_target_hours: number;
  resolution_target_hours: number;
  escalation_enabled: number;
  sla_disclaimer: string;
  updated_at: string;
}

export interface SupportTicketItem {
  id: string;
  ticket_number: string;
  tenant_id: string;
  school_id: string;
  created_by_user_id: string;
  created_by_name: string;
  created_by_email: string;
  created_by_role: string;
  subject: string;
  category: string;
  category_label: string;
  description: string;
  priority: SupportPriority;
  priority_reason: string | null;
  status: SupportStatus;
  assigned_agent_id: string | null;
  assigned_agent_name: string | null;
  assigned_agent_email: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  client_confirmed_at: string | null;
  reopened_count: number;
  last_activity_at: string;
  last_client_message_at: string | null;
  last_support_message_at: string | null;
  due_response_at: string | null;
  due_resolution_at: string | null;
  ai_assisted: number;
  created_at: string;
  updated_at: string;
  satisfaction_rating: number | null;
  satisfaction_comment: string | null;
  satisfaction_created_at?: string | null;
  public_messages_count?: number;
  internal_notes_count?: number;
  attachments_count?: number;
  school_name?: string;
  school_city?: string | null;
  school_plan_code?: string;
  school_status?: string;
  school_admin_email?: string;
  subscription_status?: string | null;
  subscription_expiration_date?: string | null;
}

export interface SchoolTicketListResponse {
  kpis: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    closed: number;
  };
  categories: SupportCategoryOption[];
  slaTargets: SupportSlaRow[];
  items: SupportTicketItem[];
}

export interface SchoolTicketDetailResponse {
  ticket: SupportTicketItem;
  sla: {
    firstResponseHours: number;
    resolutionHours: number;
    escalationEnabled: boolean;
    disclaimer: string;
  };
  messages: SupportMessageItem[];
  attachments: SupportAttachmentItem[];
  activities: SupportActivityItem[];
}

export interface SupportOperatorOption {
  id: string;
  fullName: string;
  email: string;
  role: 'super_admin' | 'agent_support';
  status: string;
  specialty?: string;
  createdAt?: string;
}

export interface AdminTicketListResponse {
  items: SupportTicketItem[];
  schools: Array<{
    id: string;
    tenant_id: string;
    name: string;
    plan_code: string;
    status: string;
  }>;
  operators: SupportOperatorOption[];
  categories: SupportCategoryOption[];
}

export interface AdminTicketDetailResponse extends SchoolTicketDetailResponse {
  assignments: SupportAssignmentItem[];
}

export interface KnowledgeArticleItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  category_label: string;
  audience: KnowledgeAudience;
  summary: string;
  content: string;
  tags: string[];
  status: KnowledgeStatus;
  author_name: string;
  view_count: number;
  created_at: string;
  updated_at: string;
}

export interface SupportGuideItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  category_label: string;
  audience: KnowledgeAudience;
  summary: string;
  steps: Array<{ title: string; detail: string }>;
  faqItems: Array<{ question: string; answer: string }>;
  pdf_url: string | null;
  status: KnowledgeStatus;
  author_name: string;
  created_at: string;
  updated_at: string;
}

export interface HelpCenterResponse {
  categories: SupportCategoryOption[];
  articles: KnowledgeArticleItem[];
  guides: SupportGuideItem[];
}

export interface EduSupportAiResponse {
  answer: string;
  matchedResources: Array<{
    id: string;
    type: 'article' | 'guide';
    title: string;
    category: string;
  }>;
  recommendHumanSupport: boolean;
  ticketDraft: {
    subject: string;
    category: string;
    priority: SupportPriority;
    description: string;
  } | null;
  modelUsed: string;
  notice: string;
}

export interface SupportAnalyticsResponse {
  kpis: {
    totalTickets: number;
    openTickets: number;
    newTickets: number;
    inProgressTickets: number;
    waitingClientTickets: number;
    resolvedTickets: number;
    closedTickets: number;
    criticalOpenTickets: number;
    avgFirstResponseHours: number | null;
    avgResolutionHours: number | null;
    avgSatisfaction: number | null;
    ratingsCount: number;
  };
  byCategory: Array<{ category: string; label: string; count: number }>;
  byPriority: Array<{ priority: SupportPriority; count: number }>;
  byDay: Array<{ day: string; created_count: number; resolved_count: number }>;
  ratedTickets: Array<{
    id: string;
    rating: number;
    comment: string | null;
    rated_by_name: string;
    created_at: string;
    ticket_id: string;
    ticket_number: string;
    subject: string;
    category: string;
    assigned_agent_name: string | null;
    school_name: string;
  }>;
  agentWorkload: Array<{
    agent_name: string;
    total_tickets: number;
    active_tickets: number;
    resolved_tickets: number;
  }>;
  slaTargets: SupportSlaRow[];
}
