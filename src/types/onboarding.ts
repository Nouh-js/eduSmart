import type { SchoolSettingsData } from './schoolApp';

export type OnboardingStatus = 'not_started' | 'in_progress' | 'completed';

export interface OnboardingProgressRecord {
  status: OnboardingStatus;
  currentStep: number;
  completedSteps: number[];
  draft: Record<string, unknown>;
  autoPrompt: boolean;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string | null;
}

export interface OnboardingStateResponse {
  progress: OnboardingProgressRecord;
  schoolSettings: SchoolSettingsData;
  counts: {
    academicYears: number;
    terms?: number;
    classes: number;
    students: number;
    enrollments?: number;
    teachers: number;
    subjects: number;
    assignments?: number;
    guardians?: number;
    feeTypes: number;
    users: number;
  };
  importHistoryCount: number;
}

export type ImportEntityType =
  | 'students'
  | 'teachers'
  | 'classes'
  | 'subjects'
  | 'guardians'
  | 'assignments'
  | 'tuition';

export interface ImportTargetFieldSpec {
  key: string;
  label: string;
  required: boolean;
  description: string;
  example: string;
}

export interface ImportEntitySchema {
  entityType: ImportEntityType;
  label: string;
  description: string;
  requiresAcademicYear: boolean;
  fields: ImportTargetFieldSpec[];
}

export interface ColumnMappingSuggestion {
  sourceColumn: string;
  targetField: string | null;
  confidence: number;
  strategy: 'tenant_memory' | 'exact_alias' | 'fuzzy_alias' | 'ai_header_hint' | 'unmapped';
}

export interface ImportRowErrorItem {
  rowNumber: number;
  fieldName: string | null;
  severity: 'error' | 'duplicate' | 'warning';
  errorCode: string;
  message: string;
  rawValue: string | null;
}

export interface ImportMappingError {
  fieldKey: string;
  fieldLabel: string;
  message: string;
}

export type ImportRowResolution = 'skip' | 'update' | 'create';

export interface ValidatedImportRow {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: Record<string, string>;
  status: 'valid' | 'error' | 'duplicate' | 'ignored';
  matchedExistingId?: string | null;
  matchedExistingSummary?: string | null;
  duplicateMatchType?: 'reliable' | 'name_only';
  requiresReview?: boolean;
  errors: ImportRowErrorItem[];
}

export interface ImportValidationResult {
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  ignoredRowsCount: number;
  rows: ValidatedImportRow[];
  errors: ImportRowErrorItem[];
  mappingErrors?: ImportMappingError[];
}

export interface ImportJobSummary {
  id: string;
  entityType: ImportEntityType;
  fileName: string;
  fileFormat: 'xlsx' | 'csv';
  fileSizeBytes: number;
  academicYearId: string | null;
  status: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  rejectedCount: number;
  createdAt: string;
  completedAt: string | null;
}

export interface ImportAnalyzeResponse {
  job: ImportJobSummary;
  schema: ImportEntitySchema;
  headers: string[];
  suggestions: ColumnMappingSuggestion[];
  mapping: Record<string, string>;
  formulaNeutralizedCount: number;
  validation: ImportValidationResult;
}

export interface ImportExecutionReport {
  jobId: string;
  fileName: string;
  entityType: ImportEntityType;
  entityLabel: string;
  executedAt: string;
  actorName: string;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  rejectedCount: number;
  errors: ImportRowErrorItem[];
}

export interface ImportHistoryEntry {
  id: string;
  job_id: string;
  actor_user_id: string;
  actor_name: string;
  entity_type: ImportEntityType;
  file_name: string;
  total_rows: number;
  created_count: number;
  updated_count: number;
  rejected_count: number;
  skipped_count: number;
  created_at: string;
  report: ImportExecutionReport;
}
