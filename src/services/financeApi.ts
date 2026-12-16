import { ApiError, getSchoolToken } from './apiClient';
import type {
  ChargeHistoryEntry,
  DebtorStudentSummary,
  EnrichedChargeItem,
  EnrichedFeeTypeItem,
  EnrichedPaymentItem,
  FinanceDashboardResponse,
  FinanceReportsResponse,
  FinancialSettingsRecord,
  PaymentReminderItem,
  ReminderChannel,
  StudentFinancialStatementResponse,
} from '../types/finance';

export interface FinanceFilterParams {
  academicYearId?: string;
  month?: string;
  classId?: string;
  feeTypeId?: string;
  category?: string;
  status?: string;
  studentId?: string;
  search?: string;
  paymentMethod?: string;
}

function buildQueryString(params: FinanceFilterParams): string {
  const qs = new URLSearchParams();
  if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
  if (params.month) qs.set('month', params.month);
  if (params.classId) qs.set('classId', params.classId);
  if (params.feeTypeId) qs.set('feeTypeId', params.feeTypeId);
  if (params.category) qs.set('category', params.category);
  if (params.status) qs.set('status', params.status);
  if (params.studentId) qs.set('studentId', params.studentId);
  if (params.search) qs.set('search', params.search);
  if (params.paymentMethod) qs.set('paymentMethod', params.paymentMethod);
  return qs.toString();
}

async function finFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getSchoolToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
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

async function finDownload(url: string, filename: string): Promise<void> {
  const token = getSchoolToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new ApiError(resp.status, err.code || 'DOWNLOAD_ERROR', err.error || 'Export impossible.');
  }
  const blob = await resp.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(objUrl);
}

export const financeApi = {
  getDashboard: (filters: FinanceFilterParams = {}) =>
    finFetch<FinanceDashboardResponse>(`/api/school/app/finance/dashboard?${buildQueryString(filters)}`),

  listFeeTypes: () =>
    finFetch<{ items: EnrichedFeeTypeItem[] }>('/api/school/app/finance/fee-types'),

  createFeeType: (payload: {
    code?: string;
    name: string;
    category: string;
    defaultAmount: number;
    periodicity?: string;
    targetLevel?: string | null;
    targetClassId?: string | null;
    description?: string | null;
  }) =>
    finFetch<{ id: string; code: string }>('/api/school/app/tuition/fee-types', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateFeeType: (
    id: string,
    payload: {
      name?: string;
      category?: string;
      defaultAmount?: number;
      periodicity?: string;
      targetLevel?: string | null;
      targetClassId?: string | null;
      description?: string | null;
      enabled?: boolean;
    }
  ) =>
    finFetch<{ ok: boolean }>(`/api/school/app/finance/fee-types/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listCharges: (filters: FinanceFilterParams = {}) =>
    finFetch<{
      charges: EnrichedChargeItem[];
      debtorStudents: DebtorStudentSummary[];
      recentPayments: EnrichedPaymentItem[];
      settings: FinancialSettingsRecord;
    }>(`/api/school/app/finance/charges?${buildQueryString(filters)}`),

  generateSchedule: (payload: {
    academicYearId: string;
    targetMode: 'student' | 'class' | 'level';
    studentId?: string;
    classId?: string;
    level?: string;
    feeTypeId?: string | null;
    labelPrefix?: string;
    startMonth: string;
    monthsCount: number;
    dueDay?: number;
    baseAmount: number;
    discountAmount?: number;
    discountReason?: string;
    notes?: string;
  }) =>
    finFetch<{
      batchId: string;
      createdCount: number;
      skippedDuplicatesCount: number;
      createdIds: string[];
      targetStudentsCount: number;
    }>('/api/school/app/finance/charges/generate-schedule', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  editOrPostponeCharge: (
    id: string,
    payload: {
      label?: string;
      baseAmount?: number;
      discountAmount?: number;
      discountReason?: string | null;
      dueDate?: string;
      postponedReason?: string | null;
      notes?: string | null;
      status?: 'cancelled';
    }
  ) =>
    finFetch<{ ok: boolean; status: string; dueDate?: string; netAmount?: number }>(
      `/api/school/app/finance/charges/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  getChargeHistory: (id: string) =>
    finFetch<{ charge: { id: string; label: string }; items: ChargeHistoryEntry[] }>(
      `/api/school/app/finance/charges/${id}/history`
    ),

  listPayments: (filters: FinanceFilterParams = {}) =>
    finFetch<{ items: EnrichedPaymentItem[]; settings: FinancialSettingsRecord }>(
      `/api/school/app/finance/payments?${buildQueryString(filters)}`
    ),

  getStudentStatement: (studentId: string, academicYearId?: string) =>
    finFetch<StudentFinancialStatementResponse>(
      `/api/school/app/finance/students/${studentId}/statement${
        academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''
      }`
    ),

  listReminders: (studentId?: string) =>
    finFetch<{ items: PaymentReminderItem[] }>(
      `/api/school/app/finance/reminders${
        studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''
      }`
    ),

  sendReminders: (payload: {
    chargeIds?: string[];
    studentIds?: string[];
    academicYearId?: string;
    channel: ReminderChannel;
    subject?: string;
    message?: string;
  }) =>
    finFetch<{
      sentCount: number;
      reminders: Array<{
        id: string;
        studentId: string;
        studentName: string;
        amountDue: number;
        channel: ReminderChannel;
        status: string;
        guardianEmail: string | null;
        notifiedParentUsers: number;
      }>;
    }>('/api/school/app/finance/reminders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReports: (filters: FinanceFilterParams = {}) =>
    finFetch<FinanceReportsResponse>(`/api/school/app/finance/reports?${buildQueryString(filters)}`),

  downloadCsv: (type: 'charges' | 'payments' | 'classes', filters: FinanceFilterParams = {}) => {
    const qs = buildQueryString(filters);
    return finDownload(
      `/api/school/app/finance/reports/export.csv?type=${type}${qs ? `&${qs}` : ''}`,
      `finances-${type}.csv`
    );
  },

  getSettings: () => finFetch<FinancialSettingsRecord>('/api/school/app/finance/settings'),

  updateSettings: (payload: Partial<FinancialSettingsRecord>) =>
    finFetch<FinancialSettingsRecord>('/api/school/app/finance/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
