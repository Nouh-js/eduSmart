import { ApiError, getSchoolToken } from './apiClient';
import type {
  ImportAnalyzeResponse,
  ImportEntitySchema,
  ImportEntityType,
  ImportExecutionReport,
  ImportHistoryEntry,
  ImportJobSummary,
  ImportValidationResult,
  OnboardingStateResponse,
  OnboardingStatus,
} from '../types/onboarding';

async function onboardingReq<T>(url: string, options: RequestInit = {}): Promise<T> {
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

async function downloadAuthenticatedFile(url: string, fallbackName: string): Promise<void> {
  const token = getSchoolToken();
  const resp = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(resp.status, 'DOWNLOAD_ERROR', err.error || 'Téléchargement impossible.');
  }
  const blob = await resp.blob();
  const disposition = resp.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const fileName = match ? match[1] : fallbackName;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(objectUrl);
}

export const onboardingApi = {
  getState: () => onboardingReq<OnboardingStateResponse>('/api/school/app/onboarding'),

  saveProgress: (payload: {
    status?: OnboardingStatus;
    currentStep?: number;
    completedSteps?: number[];
    draft?: Record<string, unknown>;
    autoPrompt?: boolean;
  }) =>
    onboardingReq<OnboardingStateResponse>('/api/school/app/onboarding', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  saveSchoolInfoStep: (payload: {
    name: string;
    logoUrl?: string;
    address?: string;
    city: string;
    phone?: string;
    contactEmail?: string;
    website?: string;
    currency?: string;
    institutionType: string;
    levels: string[];
    adminManagerName: string;
  }) =>
    onboardingReq<OnboardingStateResponse>('/api/school/app/onboarding/steps/school-info', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveAcademicYearStep: (payload: {
    useExistingYearId?: string;
    name?: string;
    startDate?: string;
    endDate?: string;
    terms?: Array<{ name: string; startDate: string; endDate: string }>;
  }) =>
    onboardingReq<OnboardingStateResponse>('/api/school/app/onboarding/steps/academic-year', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveClassesStep: (payload: {
    academicYearId: string;
    levels?: string[];
    classes: Array<{
      name: string;
      level: string;
      sectionGroup?: string;
      maxCapacity?: number;
      homeroomTeacherId?: string;
    }>;
  }) =>
    onboardingReq<
      OnboardingStateResponse & { createdCount: number; skippedDuplicates: string[] }
    >('/api/school/app/onboarding/steps/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveSubjectsStep: (payload: {
    subjects: Array<{ name: string; code?: string; level: string }>;
  }) =>
    onboardingReq<
      OnboardingStateResponse & { createdCount: number; skippedDuplicates: string[] }
    >('/api/school/app/onboarding/steps/subjects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveTuitionStep: (payload: {
    currency?: string;
    enabledFeeCategories?: string[];
    feeTypes?: Array<{
      name: string;
      category: 'inscription' | 'mensualite' | 'transport' | 'cantine' | 'autre';
      defaultAmount: number;
    }>;
  }) =>
    onboardingReq<
      OnboardingStateResponse & { createdCount: number; skippedDuplicates: string[] }
    >('/api/school/app/onboarding/steps/tuition', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  completeOnboarding: () =>
    onboardingReq<OnboardingStateResponse>('/api/school/app/onboarding/steps/complete', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
};

export const importsApi = {
  getSchemas: () =>
    onboardingReq<{ entities: ImportEntitySchema[] }>('/api/school/app/imports/schema'),

  downloadTemplate: (entityType: ImportEntityType, format: 'xlsx' | 'csv') =>
    downloadAuthenticatedFile(
      `/api/school/app/imports/template/${entityType}?format=${format}`,
      `modele-${entityType}.${format}`
    ),

  analyzeFile: (payload: {
    entityType: ImportEntityType;
    fileName: string;
    fileBase64: string;
    academicYearId?: string;
    useAiHeaderAssist?: boolean;
  }) =>
    onboardingReq<ImportAnalyzeResponse>('/api/school/app/imports/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getJobDetail: (jobId: string) =>
    onboardingReq<{
      job: ImportJobSummary;
      schema: ImportEntitySchema;
      headers: string[];
      mapping: Record<string, string>;
      duplicateStrategy: 'skip' | 'update';
      classSeparator?: 'auto' | ';' | ',' | '|';
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      ignoredRows: number[];
      formulaNeutralizedCount: number;
      validation: ImportValidationResult;
      finalReport: ImportExecutionReport | null;
    }>(`/api/school/app/imports/jobs/${jobId}`),

  updateMappingAndValidate: (
    jobId: string,
    payload: {
      mapping?: Record<string, string | null>;
      replaceMapping?: boolean;
      academicYearId?: string | null;
      rowOverrides?: Record<string, Record<string, string>>;
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      classSeparator?: 'auto' | ';' | ',' | '|';
      ignoredRows?: number[];
      duplicateStrategy?: 'skip' | 'update';
      saveMappingsForTenant?: boolean;
    }
  ) =>
    onboardingReq<{
      job: ImportJobSummary;
      mapping: Record<string, string>;
      duplicateStrategy: 'skip' | 'update';
      classSeparator?: 'auto' | ';' | ',' | '|';
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      ignoredRows: number[];
      validation: ImportValidationResult;
    }>(`/api/school/app/imports/jobs/${jobId}/mapping`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  executeImport: (
    jobId: string,
    payload: {
      idempotencyKey?: string;
      mapping?: Record<string, string | null>;
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      classSeparator?: 'auto' | ';' | ',' | '|';
      duplicateStrategy?: 'skip' | 'update';
      batchMode?: 'skip_invalid' | 'atomic_all';
    }
  ) =>
    onboardingReq<{
      alreadyExecuted: boolean;
      job: ImportJobSummary;
      report: ImportExecutionReport | null;
    }>(`/api/school/app/imports/jobs/${jobId}/execute`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  downloadErrorsReport: (jobId: string, format: 'csv' | 'xlsx') =>
    downloadAuthenticatedFile(
      `/api/school/app/imports/jobs/${jobId}/errors-export?format=${format}`,
      `erreurs-import.${format}`
    ),

  downloadExecutionReport: (jobId: string) =>
    downloadAuthenticatedFile(
      `/api/school/app/imports/jobs/${jobId}/report-export`,
      `rapport-import-${jobId}.csv`
    ),

  getHistory: () =>
    onboardingReq<{
      history: ImportHistoryEntry[];
      pendingJobs: ImportJobSummary[];
    }>('/api/school/app/imports/history'),
};
