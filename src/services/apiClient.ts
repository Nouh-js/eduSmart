import type {
  ApproveDemoTrialPayload,
  ApproveDemoTrialResponse,
  BillingCadence,
  ConvertClientPayload,
  ConvertClientResponse,
  CustomFeaturesOverride,
  InstitutionTypeCatalogItem,
  PaymentStatus,
  PlanCode,
  PublicPlansCatalogResponse,
  SchoolContextResponse,
  SubscriptionRequestStatus,
  SubscriptionStatus,
  SuperAdminWorkspaceData,
  SupportTier,
  TierFamily,
} from '../types/saas';

// Jetons conservés exclusivement en mémoire vive (jamais en localStorage/sessionStorage)
let superAdminToken: string | null = null;
let schoolToken: string | null = null;

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetch(url, {
    ...options,
    headers,
  });

  const data = (await resp.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  } & T;

  if (!resp.ok) {
    throw new ApiError(
      resp.status,
      data.code || 'API_ERROR',
      data.error || `Erreur serveur (${resp.status})`
    );
  }

  return data;
}

export function getSuperAdminToken(): string | null {
  return superAdminToken;
}

export function setSuperAdminToken(token: string | null): void {
  superAdminToken = token;
}

export function getSchoolToken(): string | null {
  return schoolToken;
}

export function setSchoolToken(token: string | null): void {
  schoolToken = token;
}

// =========================================================================
// CATALOGUE PUBLIC SAAS
// =========================================================================

export const publicApi = {
  getPlansCatalog: () => apiRequest<PublicPlansCatalogResponse>('/api/public/plans'),
};

// =========================================================================
// SUPER ADMIN API
// =========================================================================

export const adminApi = {
  getAuthStatus: () =>
    apiRequest<{ claimed: boolean; envConfigured: boolean }>('/api/admin/auth/status'),

  claimAdmin: async (payload: { email: string; password: string; fullName?: string }) => {
    const res = await apiRequest<{
      token: string;
      user: { id: string; email: string; fullName: string; roleCode: 'super_admin' };
    }>('/api/admin/auth/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    superAdminToken = res.token;
    return res;
  },

  loginAdmin: async (payload: { email: string; password: string }) => {
    const res = await apiRequest<{
      token: string;
      user: { id: string; email: string; fullName: string; roleCode: 'super_admin' | 'agent_support' };
    }>('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    superAdminToken = res.token;
    return res;
  },

  getMe: () =>
    apiRequest<{
      user: { id: string; email: string; fullName: string; roleCode: 'super_admin' | 'agent_support' };
    }>('/api/admin/auth/me', {}, superAdminToken),

  logoutAdmin: async () => {
    if (superAdminToken) {
      await apiRequest('/api/auth/logout', { method: 'POST' }, superAdminToken).catch(() => {});
    }
    superAdminToken = null;
  },

  getWorkspace: () =>
    apiRequest<SuperAdminWorkspaceData>('/api/admin/workspace', {}, superAdminToken),

  createProspect: (payload: {
    fullName: string;
    email: string;
    phone?: string;
    city?: string;
    institutionName: string;
    institutionType: string;
    organizationStructure?: string;
    studentRange: string;
    desiredPlan?: PlanCode;
    notes?: string;
  }) =>
    apiRequest<{ id: string; referenceCode: string }>(
      '/api/admin/prospects',
      { method: 'POST', body: JSON.stringify(payload) },
      superAdminToken
    ),

  updateProspect: (
    id: string,
    payload: { followUpStage: string; assignedOwner?: string; notes?: string }
  ) =>
    apiRequest<{ ok: boolean }>(
      `/api/admin/prospects/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      superAdminToken
    ),

  updateDemoRequest: (
    id: string,
    payload: { status: string; scheduledDate?: string; meetingNotes?: string }
  ) =>
    apiRequest<{ ok: boolean }>(
      `/api/admin/demo-requests/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      superAdminToken
    ),

  approveDemoTrial: (demoId: string, payload: ApproveDemoTrialPayload) =>
    apiRequest<ApproveDemoTrialResponse>(
      `/api/admin/demo-requests/${demoId}/approve-trial`,
      { method: 'POST', body: JSON.stringify(payload) },
      superAdminToken
    ),

  updateSubscriptionRequestStatus: (
    id: string,
    status: SubscriptionRequestStatus,
    adminNotes?: string
  ) =>
    apiRequest<{ ok: boolean; status: SubscriptionRequestStatus; adminNotes: string | null }>(
      `/api/admin/subscription-requests/${id}`,
      { method: 'PATCH', body: JSON.stringify({ status, adminNotes }) },
      superAdminToken
    ),

  convertToClient: (payload: ConvertClientPayload) =>
    apiRequest<ConvertClientResponse>(
      '/api/admin/convert',
      { method: 'POST', body: JSON.stringify(payload) },
      superAdminToken
    ),

  resendInvitation: (schoolId: string) =>
    apiRequest<{ invitationId: string; activationUrl: string; email: string }>(
      `/api/admin/schools/${schoolId}/resend-invitation`,
      { method: 'POST' },
      superAdminToken
    ),

  updateSubscription: (
    id: string,
    payload: {
      status?: SubscriptionStatus;
      planCode?: PlanCode;
      billingCadence?: BillingCadence;
      extendDays?: number;
      gracePeriodDays?: number;
      customFeaturesOverride?: CustomFeaturesOverride;
      aiQuotaOverride?: number | null;
      customPriceMad?: number;
      trialDays?: number;
    }
  ) =>
    apiRequest<{
      id: string;
      status: SubscriptionStatus;
      planCode: PlanCode;
      billingCadence: BillingCadence;
      priceMad: number;
      expirationDate: string;
      customFeaturesOverride: CustomFeaturesOverride;
      aiQuotaOverride: number | null;
    }>(
      `/api/admin/subscriptions/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      superAdminToken
    ),

  issueInvoice: (subscriptionId: string) =>
    apiRequest<{ id: string; invoiceNumber: string }>(
      `/api/admin/subscriptions/${subscriptionId}/invoices`,
      { method: 'POST' },
      superAdminToken
    ),

  updatePaymentStatus: (paymentId: string, status: PaymentStatus) =>
    apiRequest<{ ok: boolean }>(
      `/api/admin/payments/${paymentId}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      superAdminToken
    ),

  updatePlanFeatures: (planCode: PlanCode, features: string[]) =>
    apiRequest<{ ok: boolean; code: PlanCode; features: string[] }>(
      `/api/admin/plans/${planCode}/features`,
      { method: 'PATCH', body: JSON.stringify({ features }) },
      superAdminToken
    ),

  updatePlanConfig: (
    planCode: PlanCode,
    payload: {
      name?: string;
      monthlyPriceMad?: number;
      quarterlyMonthlyPriceMad?: number;
      annualMonthlyPriceMad?: number;
      maxStudents?: number;
      aiMonthlyQuota?: number;
      supportTier?: SupportTier;
      description?: string;
      isActive?: boolean;
      isCustomQuote?: boolean;
      features?: string[];
    }
  ) =>
    apiRequest<{
      ok: boolean;
      code: PlanCode;
      name: string;
      monthlyPriceMad: number;
      quarterlyMonthlyPriceMad: number;
      annualMonthlyPriceMad: number;
      maxStudents: number;
      aiMonthlyQuota: number;
      supportTier: SupportTier;
      features: string[];
      isActive: boolean;
      isCustomQuote: boolean;
    }>(
      `/api/admin/plans/${planCode}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      superAdminToken
    ),

  createCustomPlan: (payload: {
    code: string;
    name: string;
    institutionType: string;
    tierFamily?: TierFamily;
    monthlyPriceMad: number;
    quarterlyMonthlyPriceMad?: number;
    annualMonthlyPriceMad: number;
    maxStudents: number;
    aiMonthlyQuota?: number;
    supportTier?: SupportTier;
    isCustomQuote?: boolean;
    description?: string;
    features: string[];
  }) =>
    apiRequest<{ id: string; code: PlanCode; name: string }>(
      '/api/admin/plans',
      { method: 'POST', body: JSON.stringify(payload) },
      superAdminToken
    ),

  listInstitutionTypes: () =>
    apiRequest<{ items: InstitutionTypeCatalogItem[] }>(
      '/api/admin/institution-types',
      {},
      superAdminToken
    ),

  createInstitutionType: (payload: {
    code: string;
    label: string;
    shortLabel?: string;
    audienceLabel?: string;
    defaultLevels?: string[];
    description?: string;
  }) =>
    apiRequest<{ id: string; code: string; label: string }>(
      '/api/admin/institution-types',
      { method: 'POST', body: JSON.stringify(payload) },
      superAdminToken
    ),

  updateSchoolProfile: (
    schoolId: string,
    payload: { institutionType?: string; organizationStructure?: string }
  ) =>
    apiRequest<{ ok: boolean; institutionType: string; organizationStructure: string }>(
      `/api/admin/schools/${schoolId}/profile`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      superAdminToken
    ),

  updateGracePeriod: (days: number) =>
    apiRequest<{ ok: boolean; gracePeriodDays: number }>(
      '/api/admin/settings/grace-period',
      { method: 'POST', body: JSON.stringify({ days }) },
      superAdminToken
    ),

  sweepExpirations: () =>
    apiRequest<{ expiringSoonCount: number }>(
      '/api/admin/subscriptions/sweep-expirations',
      { method: 'POST' },
      superAdminToken
    ),

  markNotificationRead: (id: string) =>
    apiRequest<{ ok: boolean }>(
      `/api/admin/notifications/${id}/read`,
      { method: 'PATCH' },
      superAdminToken
    ),

  markAllNotificationsRead: () =>
    apiRequest<{ ok: boolean }>(
      '/api/admin/notifications/read-all',
      { method: 'POST' },
      superAdminToken
    ),

  processEmailQueue: () =>
    apiRequest<{ processed: number; sent: number; dryRun: number; failed: number }>(
      '/api/admin/emails/process-queue',
      { method: 'POST' },
      superAdminToken
    ),

  seedSample: () =>
    apiRequest<{ seeded: boolean }>(
      '/api/admin/seed-sample',
      { method: 'POST' },
      superAdminToken
    ),
};

// =========================================================================
// INVITATION & PORTAIL ÉCOLE API
// =========================================================================

export const schoolAuthApi = {
  verifyInvitation: (token: string, purpose: 'account_activation' | 'password_reset') =>
    apiRequest<{
      invitationId: string;
      email: string;
      schoolName: string;
      planCode: PlanCode;
      tenantId: string | null;
    }>(`/api/auth/invitation?token=${encodeURIComponent(token)}&purpose=${purpose}`),

  activateAccount: (token: string, password: string) =>
    apiRequest<{ activated: boolean; email: string; schoolName: string | null }>(
      '/api/auth/activate',
      {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      }
    ),

  loginSchool: async (email: string, password: string) => {
    const res = await apiRequest<{ token: string } & SchoolContextResponse>(
      '/api/auth/school/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }
    );
    schoolToken = res.token;
    return res;
  },

  forgotPassword: (email: string) =>
    apiRequest<{ accepted: boolean; previewResetUrl: string | null }>(
      '/api/auth/school/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    ),

  resetPassword: (token: string, password: string) =>
    apiRequest<{ reset: boolean; email: string }>(
      '/api/auth/school/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      }
    ),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ ok: boolean }>(
      '/api/auth/school/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      },
      schoolToken
    ),

  logoutSchool: async () => {
    if (schoolToken) {
      await apiRequest('/api/auth/logout', { method: 'POST' }, schoolToken).catch(() => {});
    }
    schoolToken = null;
  },
};

export const schoolPortalApi = {
  getMe: () => apiRequest<SchoolContextResponse>('/api/school/me', {}, schoolToken),

  createClass: (payload: { name: string; level: string; teacherName: string; studentsCount: number }) =>
    apiRequest('/api/school/classes', { method: 'POST', body: JSON.stringify(payload) }, schoolToken),

  createStudent: (payload: { fullName: string; className: string }) =>
    apiRequest('/api/school/students', { method: 'POST', body: JSON.stringify(payload) }, schoolToken),

  getAdvancedReports: () =>
    apiRequest<{ tenantId: string; classesCount: number; studentsCount: number; generatedAt: string }>(
      '/api/school/reports/advanced',
      {},
      schoolToken
    ),

  generateAiLesson: (topic: string) =>
    apiRequest<{ tenantId: string; topic: string; planGenerated: string[] }>(
      '/api/school/ai-assistant/generate',
      { method: 'POST', body: JSON.stringify({ topic }) },
      schoolToken
    ),

  exportData: () =>
    apiRequest<{ exportedAt: string; tenantId: string; schoolName: string; classes: unknown[]; students: unknown[] }>(
      '/api/school/export',
      {},
      schoolToken
    ),
};
