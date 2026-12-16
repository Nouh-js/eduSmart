import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { generateId, isValidEmail, normalizeText } from './crypto.ts';
import type { AuthenticatedSession } from './saasEngine.ts';
import { SaasError } from './saasEngine.ts';
import type { SchoolActorContext, SchoolEngine } from './schoolEngine.ts';
import {
  IMPORT_ENTITY_SCHEMAS,
  isHeaderExcludedForField,
  normalizeHeaderToken,
  suggestAmbiguousHeadersWithAI,
  suggestColumnMappingsLocal,
  type ColumnMappingSuggestion,
  type ImportEntityType,
} from './importColumnMatcher.ts';
import {
  buildCsvBuffer,
  buildXlsxBuffer,
  MAX_UPLOAD_BYTES,
  parseSpreadsheetBuffer,
} from './spreadsheetParser.ts';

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

function normalizeDateString(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  const euMatch = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (euMatch) {
    day = Number(euMatch[1]);
    month = Number(euMatch[2]);
    year = Number(euMatch[3]);
  } else {
    return null;
  }

  if (year < 1920 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normalizePhoneString(raw: string): { ok: boolean; value: string } {
  const cleaned = raw.trim();
  if (!cleaned) return { ok: true, value: '' };
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 18) {
    return { ok: false, value: cleaned };
  }
  return { ok: true, value: cleaned.slice(0, 40) };
}

function normalizeGender(raw: string): 'M' | 'F' | 'N' | null {
  const v = normalizeHeaderToken(raw);
  if (!v) return 'N';
  if (['m', 'masculin', 'garcon', 'homme', 'h', 'male', 'boy'].includes(v)) return 'M';
  if (['f', 'feminin', 'fille', 'femme', 'female', 'girl'].includes(v)) return 'F';
  if (['n', 'neutre', 'autre', 'non specifie'].includes(v)) return 'N';
  return null;
}

function normalizeBoolFlag(raw: string, fallback: boolean): boolean {
  const v = normalizeHeaderToken(raw);
  if (!v) return fallback;
  if (['1', 'oui', 'yes', 'true', 'vrai', 'o', 'y'].includes(v)) return true;
  if (['0', 'non', 'no', 'false', 'faux', 'n'].includes(v)) return false;
  return fallback;
}

function parsePositiveNumber(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100) / 100;
}

function isSupportedEntityType(val: string): val is ImportEntityType {
  return ['students', 'teachers', 'classes', 'subjects', 'guardians', 'assignments', 'tuition'].includes(val);
}

export class OnboardingEngine {
  private readonly db: DatabaseSync;
  private readonly schoolEngine: SchoolEngine;

  constructor(db: DatabaseSync, schoolEngine: SchoolEngine) {
    this.db = db;
    this.schoolEngine = schoolEngine;
  }

  requireContext(
    session: AuthenticatedSession,
    options?: {
      allowedRoles?: Array<'direction' | 'administration' | 'enseignant' | 'parent'>;
      requiredFeature?: string;
    }
  ): SchoolActorContext {
    return this.schoolEngine.requireContext(session, options);
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  // =========================================================================
  // 1. ASSISTANT D'ONBOARDING MULTI-ÉTAPES (9 ÉTAPES PERSISTANTES)
  // =========================================================================

  getOnboardingStatusSummary(tenantId: string): OnboardingStatus {
    const row = this.db
      .prepare(`SELECT status FROM onboarding_progress WHERE tenant_id = ?`)
      .get(tenantId) as { status: OnboardingStatus } | undefined;
    return row ? row.status : 'not_started';
  }

  getOnboardingState(ctx: SchoolActorContext) {
    const row = this.db
      .prepare(`SELECT * FROM onboarding_progress WHERE tenant_id = ?`)
      .get(ctx.tenantId) as
      | {
          id: string;
          status: OnboardingStatus;
          current_step: number;
          completed_steps_json: string;
          draft_json: string;
          auto_prompt: number;
          started_at: string | null;
          completed_at: string | null;
          updated_at: string;
        }
      | undefined;

    const progress: OnboardingProgressRecord = row
      ? {
          status: row.status,
          currentStep: Math.max(1, Math.min(9, row.current_step || 1)),
          completedSteps: JSON.parse(row.completed_steps_json || '[]') as number[],
          draft: JSON.parse(row.draft_json || '{}') as Record<string, unknown>,
          autoPrompt: Boolean(row.auto_prompt),
          startedAt: row.started_at,
          completedAt: row.completed_at,
          updatedAt: row.updated_at,
        }
      : {
          status: 'not_started',
          currentStep: 1,
          completedSteps: [],
          draft: {},
          autoPrompt: true,
          startedAt: null,
          completedAt: null,
          updatedAt: null,
        };

    const countScalar = (sql: string) =>
      (this.db.prepare(sql).get(ctx.tenantId) as { c: number } | undefined)?.c || 0;

    return {
      progress,
      schoolSettings: this.schoolEngine.getSettings(ctx),
      counts: {
        academicYears: countScalar(`SELECT COUNT(*) AS c FROM academic_years WHERE tenant_id = ?`),
        terms: countScalar(`SELECT COUNT(*) AS c FROM terms WHERE tenant_id = ?`),
        classes: countScalar(`SELECT COUNT(*) AS c FROM classes WHERE tenant_id = ? AND status = 'active'`),
        students: countScalar(`SELECT COUNT(*) AS c FROM students WHERE tenant_id = ? AND status = 'active'`),
        enrollments: countScalar(`SELECT COUNT(*) AS c FROM enrollments WHERE tenant_id = ? AND status != 'annulee'`),
        teachers: countScalar(`SELECT COUNT(*) AS c FROM teachers WHERE tenant_id = ? AND status = 'active'`),
        subjects: countScalar(`SELECT COUNT(*) AS c FROM subjects WHERE tenant_id = ?`),
        assignments: countScalar(`SELECT COUNT(*) AS c FROM class_assignments WHERE tenant_id = ?`),
        guardians: countScalar(`SELECT COUNT(*) AS c FROM guardian_profiles WHERE tenant_id = ?`),
        feeTypes: countScalar(`SELECT COUNT(*) AS c FROM fee_types WHERE tenant_id = ?`),
        users: countScalar(`SELECT COUNT(*) AS c FROM school_users WHERE tenant_id = ?`),
      },
      importHistoryCount: countScalar(`SELECT COUNT(*) AS c FROM import_history WHERE tenant_id = ?`),
    };
  }

  saveOnboardingProgress(
    ctx: SchoolActorContext,
    input: {
      status?: OnboardingStatus;
      currentStep?: number;
      completedSteps?: number[];
      draft?: Record<string, unknown>;
      autoPrompt?: boolean;
    }
  ) {
    const current = this.getOnboardingState(ctx).progress;
    const nowIso = new Date().toISOString();

    const nextStep =
      input.currentStep !== undefined
        ? Math.max(1, Math.min(9, Math.round(Number(input.currentStep) || 1)))
        : current.currentStep;

    const mergedSteps = Array.isArray(input.completedSteps)
      ? Array.from(
          new Set(
            input.completedSteps
              .map((n) => Math.round(Number(n)))
              .filter((n) => n >= 1 && n <= 9)
          )
        ).sort((a, b) => a - b)
      : current.completedSteps;

    const nextDraft =
      input.draft !== undefined && typeof input.draft === 'object' && input.draft !== null
        ? { ...current.draft, ...input.draft }
        : current.draft;

    const nextStatus: OnboardingStatus =
      input.status && ['not_started', 'in_progress', 'completed'].includes(input.status)
        ? input.status
        : current.status === 'completed'
        ? 'completed'
        : 'in_progress';

    const nextAutoPrompt =
      input.autoPrompt !== undefined ? (input.autoPrompt ? 1 : 0) : current.autoPrompt ? 1 : 0;

    const startedAt = current.startedAt || (nextStatus !== 'not_started' ? nowIso : null);
    const completedAt =
      nextStatus === 'completed' ? current.completedAt || nowIso : null;

    const existing = this.db
      .prepare(`SELECT id FROM onboarding_progress WHERE tenant_id = ?`)
      .get(ctx.tenantId) as { id: string } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE onboarding_progress
           SET status = ?, current_step = ?, completed_steps_json = ?, draft_json = ?,
               auto_prompt = ?, started_at = ?, completed_at = ?, updated_by_user_id = ?, updated_at = ?
           WHERE tenant_id = ?`
        )
        .run(
          nextStatus,
          nextStep,
          JSON.stringify(mergedSteps),
          JSON.stringify(nextDraft),
          nextAutoPrompt,
          startedAt,
          completedAt,
          ctx.userId,
          nowIso,
          ctx.tenantId
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO onboarding_progress (
            id, tenant_id, status, current_step, completed_steps_json, draft_json,
            auto_prompt, started_at, completed_at, updated_by_user_id, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('onb'),
          ctx.tenantId,
          nextStatus,
          nextStep,
          JSON.stringify(mergedSteps),
          JSON.stringify(nextDraft),
          nextAutoPrompt,
          startedAt,
          completedAt,
          ctx.userId,
          nowIso
        );
    }

    return this.getOnboardingState(ctx);
  }

  saveStepSchoolInfo(
    ctx: SchoolActorContext,
    input: {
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
    }
  ) {
    const cleanName = normalizeText(input.name, 160);
    const cleanCity = normalizeText(input.city, 80);
    const cleanManager = normalizeText(input.adminManagerName, 120);
    if (cleanName.length < 2 || cleanCity.length < 2 || cleanManager.length < 2) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Nom de l’établissement, ville et responsable administratif sont obligatoires.'
      );
    }
    const cleanLevels = Array.isArray(input.levels)
      ? input.levels.map((l) => normalizeText(l, 40)).filter(Boolean)
      : [];
    if (cleanLevels.length === 0) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Sélectionnez au moins un niveau enseigné.');
    }

    this.schoolEngine.updateSettings(ctx, {
      name: cleanName,
      logoUrl: input.logoUrl,
      address: input.address,
      city: cleanCity,
      phone: input.phone,
      contactEmail: input.contactEmail,
      website: input.website,
      currency: input.currency || 'MAD',
      institutionType: input.institutionType || 'primaire_college_lycee',
      adminManagerName: cleanManager,
      levels: cleanLevels,
    });

    const cur = this.getOnboardingState(ctx).progress;
    return this.saveOnboardingProgress(ctx, {
      status: cur.status === 'completed' ? 'completed' : 'in_progress',
      currentStep: Math.max(cur.currentStep, 2),
      completedSteps: [...cur.completedSteps, 1],
    });
  }

  saveStepAcademicYear(
    ctx: SchoolActorContext,
    input: {
      useExistingYearId?: string;
      name?: string;
      startDate?: string;
      endDate?: string;
      terms?: Array<{ name: string; startDate: string; endDate: string }>;
    }
  ) {
    let yearId = input.useExistingYearId ? String(input.useExistingYearId).trim() : '';

    if (yearId) {
      const existing = this.db
        .prepare(`SELECT id FROM academic_years WHERE id = ? AND tenant_id = ?`)
        .get(yearId, ctx.tenantId) as { id: string } | undefined;
      if (!existing) {
        throw new SaasError(404, 'YEAR_NOT_FOUND', 'Année scolaire sélectionnée introuvable.');
      }
      this.schoolEngine.activateAcademicYear(ctx, yearId);
    } else {
      const name = normalizeText(input.name, 40);
      const startDate = String(input.startDate || '').trim();
      const endDate = String(input.endDate || '').trim();
      if (!name || !startDate || !endDate) {
        throw new SaasError(
          400,
          'VALIDATION_ERROR',
          'Nom et dates de début/fin de l’année scolaire sont obligatoires.'
        );
      }

      const customTerms = Array.isArray(input.terms) ? input.terms.filter((t) => t.name && t.startDate && t.endDate) : [];
      const created = this.schoolEngine.createAcademicYear(ctx, {
        name,
        startDate,
        endDate,
        activateNow: true,
        createDefaultTerms: customTerms.length === 0,
      });
      yearId = created.id;

      for (const term of customTerms) {
        this.schoolEngine.createTerm(ctx, yearId, {
          name: term.name,
          startDate: term.startDate,
          endDate: term.endDate,
        });
      }
    }

    const cur = this.getOnboardingState(ctx).progress;
    return this.saveOnboardingProgress(ctx, {
      status: cur.status === 'completed' ? 'completed' : 'in_progress',
      currentStep: Math.max(cur.currentStep, 3),
      completedSteps: [...cur.completedSteps, 2],
      draft: { activeAcademicYearId: yearId },
    });
  }

  saveStepClasses(
    ctx: SchoolActorContext,
    input: {
      academicYearId: string;
      levels?: string[];
      classes: Array<{
        name: string;
        level: string;
        sectionGroup?: string;
        maxCapacity?: number;
        homeroomTeacherId?: string;
      }>;
    }
  ) {
    const academicYearId = String(input.academicYearId || '').trim();
    if (!academicYearId) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Sélectionnez d’abord une année scolaire.');
    }

    if (Array.isArray(input.levels) && input.levels.length > 0) {
      this.schoolEngine.updateSettings(ctx, { levels: input.levels });
    }

    const existingNames = new Set(
      (
        this.db
          .prepare(`SELECT lower(name) AS lname FROM classes WHERE tenant_id = ? AND academic_year_id = ?`)
          .all(ctx.tenantId, academicYearId) as Array<{ lname: string }>
      ).map((r) => r.lname)
    );

    const list = Array.isArray(input.classes) ? input.classes : [];
    const seenPayload = new Set<string>();
    const createdIds: string[] = [];
    const skippedDuplicates: string[] = [];

    for (const item of list) {
      const cleanName = normalizeText(item.name, 60);
      const cleanLevel = normalizeText(item.level, 40);
      if (!cleanName || !cleanLevel) continue;
      const key = cleanName.toLowerCase();
      if (seenPayload.has(key) || existingNames.has(key)) {
        skippedDuplicates.push(cleanName);
        continue;
      }
      seenPayload.add(key);

      const created = this.schoolEngine.createClass(ctx, {
        academicYearId,
        name: cleanName,
        level: cleanLevel,
        sectionGroup: item.sectionGroup,
        maxCapacity: Number(item.maxCapacity) || 30,
        homeroomTeacherId: item.homeroomTeacherId || undefined,
      });
      createdIds.push(created.id);
      existingNames.add(key);
    }

    const cur = this.getOnboardingState(ctx).progress;
    const state = this.saveOnboardingProgress(ctx, {
      status: cur.status === 'completed' ? 'completed' : 'in_progress',
      currentStep: Math.max(cur.currentStep, 4),
      completedSteps: [...cur.completedSteps, 3],
    });

    return {
      ...state,
      createdCount: createdIds.length,
      skippedDuplicates,
    };
  }

  saveStepSubjects(
    ctx: SchoolActorContext,
    input: {
      subjects: Array<{ name: string; code?: string; level: string }>;
    }
  ) {
    const existingNames = new Set(
      (
        this.db
          .prepare(`SELECT lower(name) AS lname FROM subjects WHERE tenant_id = ?`)
          .all(ctx.tenantId) as Array<{ lname: string }>
      ).map((r) => r.lname)
    );

    const createdIds: string[] = [];
    const skippedDuplicates: string[] = [];
    const seenPayload = new Set<string>();
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      for (const s of input.subjects || []) {
        const name = normalizeText(s.name, 80);
        const level = normalizeText(s.level, 40) || 'Général';
        if (name.length < 2) continue;
        const key = name.toLowerCase();
        if (existingNames.has(key) || seenPayload.has(key)) {
          skippedDuplicates.push(name);
          continue;
        }
        seenPayload.add(key);
        existingNames.add(key);
        const code =
          normalizeText(s.code, 16).toUpperCase() ||
          name
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^A-Za-z0-9]/g, '')
            .slice(0, 6)
            .toUpperCase() ||
          'MAT';
        const id = generateId('sub');
        this.db
          .prepare(
            `INSERT INTO subjects (id, tenant_id, code, name, level, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(id, ctx.tenantId, code, name, level, nowIso);
        createdIds.push(id);
      }
    });

    const cur = this.getOnboardingState(ctx).progress;
    const state = this.saveOnboardingProgress(ctx, {
      status: cur.status === 'completed' ? 'completed' : 'in_progress',
      currentStep: Math.max(cur.currentStep, 7),
      completedSteps: [...cur.completedSteps, 6],
    });
    return { ...state, createdCount: createdIds.length, skippedDuplicates };
  }

  saveStepTuition(
    ctx: SchoolActorContext,
    input: {
      currency?: string;
      enabledFeeCategories?: string[];
      feeTypes?: Array<{
        name: string;
        category: 'inscription' | 'mensualite' | 'transport' | 'cantine' | 'autre';
        defaultAmount: number;
      }>;
    }
  ) {
    this.schoolEngine.updateSettings(ctx, {
      currency: input.currency,
      enabledFeeCategories: input.enabledFeeCategories,
    });

    const existingNames = new Set(
      (
        this.db
          .prepare(`SELECT lower(name) AS lname FROM fee_types WHERE tenant_id = ?`)
          .all(ctx.tenantId) as Array<{ lname: string }>
      ).map((r) => r.lname)
    );

    const createdIds: string[] = [];
    const skippedDuplicates: string[] = [];
    for (const ft of input.feeTypes || []) {
      const name = normalizeText(ft.name, 80);
      const amount = Number(ft.defaultAmount);
      if (!name || !Number.isFinite(amount) || amount <= 0) continue;
      if (existingNames.has(name.toLowerCase())) {
        skippedDuplicates.push(name);
        continue;
      }
      const created = this.schoolEngine.createFeeType(ctx, {
        name,
        category: ft.category || 'mensualite',
        defaultAmount: amount,
      });
      createdIds.push(created.id);
      existingNames.add(name.toLowerCase());
    }

    const cur = this.getOnboardingState(ctx).progress;
    const state = this.saveOnboardingProgress(ctx, {
      status: cur.status === 'completed' ? 'completed' : 'in_progress',
      currentStep: Math.max(cur.currentStep, 8),
      completedSteps: [...cur.completedSteps, 7],
    });
    return { ...state, createdCount: createdIds.length, skippedDuplicates };
  }

  completeOnboarding(ctx: SchoolActorContext) {
    const state = this.getOnboardingState(ctx);
    if (!state.schoolSettings.name || state.schoolSettings.name.trim().length < 2) {
      throw new SaasError(
        400,
        'ONBOARDING_INCOMPLETE',
        'Renseignez au minimum le nom de l’établissement avant de finaliser.'
      );
    }

    const next = this.saveOnboardingProgress(ctx, {
      status: 'completed',
      currentStep: 9,
      completedSteps: Array.from(new Set([...state.progress.completedSteps, 1, 9])),
      autoPrompt: false,
    });

    this.schoolEngine.recordAudit(
      ctx,
      'onboarding',
      ctx.schoolId,
      'ONBOARDING_COMPLETED',
      'Configuration initiale de l’établissement finalisée.'
    );

    return next;
  }

  // =========================================================================
  // 2. IMPORTATION EXCEL & CSV INTELLIGENTE
  // =========================================================================

  getImportSchemaCatalog() {
    return Object.values(IMPORT_ENTITY_SCHEMAS);
  }

  generateTemplateFile(entityTypeRaw: string, formatRaw: string) {
    if (!isSupportedEntityType(entityTypeRaw)) {
      throw new SaasError(400, 'INVALID_ENTITY_TYPE', 'Type de données d’importation invalide.');
    }
    const schema = IMPORT_ENTITY_SCHEMAS[entityTypeRaw];
    const format = formatRaw === 'csv' ? 'csv' : 'xlsx';
    const headers = schema.fields.map((f) => f.label);
    const sampleRows = schema.sampleRows.map((row) =>
      schema.fields.map((f) => row[f.key] || '')
    );

    if (format === 'csv') {
      return {
        buffer: buildCsvBuffer(headers, sampleRows),
        contentType: 'text/csv; charset=utf-8',
        fileName: `modele-${entityTypeRaw}-edusmart.csv`,
      };
    }

    const guideHeaders = ['Colonne', 'Obligatoire', 'Format / Description', 'Exemple'];
    const guideRows = schema.fields.map((f) => [
      f.label,
      f.required ? 'Oui' : 'Optionnel',
      f.description,
      f.example,
    ]);

    return {
      buffer: buildXlsxBuffer([
        { name: schema.label, headers, rows: sampleRows },
        { name: 'Guide des champs', headers: guideHeaders, rows: guideRows },
      ]),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: `modele-${entityTypeRaw}-edusmart.xlsx`,
    };
  }

  async analyzeUploadedFile(
    ctx: SchoolActorContext,
    input: {
      entityType: string;
      fileName: string;
      fileBase64: string;
      academicYearId?: string;
      useAiHeaderAssist?: boolean;
    }
  ) {
    if (!isSupportedEntityType(input.entityType)) {
      throw new SaasError(400, 'INVALID_ENTITY_TYPE', 'Type de données à importer invalide.');
    }
    const entityType = input.entityType;
    const fileName = normalizeText(input.fileName, 180) || 'import.xlsx';
    const rawB64 = String(input.fileBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!rawB64) {
      throw new SaasError(400, 'EMPTY_FILE', 'Aucun fichier reçu.');
    }

    // Contrôle taille avant décodage complet (5 Mo max binaire -> ~7 Mo base64)
    if (rawB64.length > Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 1024) {
      throw new SaasError(400, 'FILE_TOO_LARGE', 'La taille du fichier dépasse la limite autorisée de 5 Mo.');
    }

    const buffer = Buffer.from(rawB64, 'base64');
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new SaasError(400, 'FILE_TOO_LARGE', 'La taille du fichier dépasse la limite autorisée de 5 Mo.');
    }

    const parsed = parseSpreadsheetBuffer(buffer, fileName);
    const fileSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    // Charger mémoire de mapping du tenant
    const memRows = this.db
      .prepare(
        `SELECT source_column_normalized, target_field FROM import_mappings
         WHERE tenant_id = ? AND entity_type = ?`
      )
      .all(ctx.tenantId, entityType) as Array<{
      source_column_normalized: string;
      target_field: string;
    }>;
    const tenantMemory = new Map(memRows.map((m) => [m.source_column_normalized, m.target_field]));

    let suggestions = suggestColumnMappingsLocal(entityType, parsed.headers, tenantMemory);
    if (input.useAiHeaderAssist) {
      suggestions = await suggestAmbiguousHeadersWithAI(entityType, suggestions);
    }

    const mapping: Record<string, string> = {};
    for (const s of suggestions) {
      if (s.targetField) {
        mapping[s.sourceColumn] = s.targetField;
      }
    }

    let academicYearId = input.academicYearId ? String(input.academicYearId).trim() : null;
    if (!academicYearId) {
      const activeYear = this.db
        .prepare(
          `SELECT id FROM academic_years WHERE tenant_id = ? ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, start_date DESC LIMIT 1`
        )
        .get(ctx.tenantId) as { id: string } | undefined;
      academicYearId = activeYear?.id || null;
    }

    const nowIso = new Date().toISOString();
    const jobId = generateId('imp');

    const validation = this.validateJobRows(ctx, {
      entityType,
      academicYearId,
      rawRows: parsed.rows,
      mapping,
      ignoredRows: new Set<number>(),
    });

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO import_jobs (
            id, tenant_id, created_by_user_id, created_by_name, entity_type,
            file_name, file_format, file_size_bytes, file_sha256, academic_year_id,
            status, headers_json, mapping_json, parsed_rows_json, validation_summary_json,
            total_rows, valid_rows, error_rows, duplicate_rows,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          jobId,
          ctx.tenantId,
          ctx.userId,
          ctx.fullName || ctx.email,
          entityType,
          fileName,
          parsed.format,
          buffer.length,
          fileSha256,
          academicYearId,
          'analyzed',
          JSON.stringify(parsed.headers),
          JSON.stringify(mapping),
          JSON.stringify(parsed.rows),
          JSON.stringify({
            formulaNeutralizedCount: parsed.formulaNeutralizedCount,
            ignoredRows: [],
            duplicateStrategy: 'skip',
          }),
          validation.totalRows,
          validation.validRows,
          validation.errorRows,
          validation.duplicateRows,
          nowIso,
          nowIso
        );

      this.replaceJobErrors(ctx.tenantId, jobId, validation.errors, nowIso);
    });

    this.schoolEngine.recordAudit(
      ctx,
      'import_job',
      jobId,
      'IMPORT_FILE_ANALYZED',
      `Fichier « ${fileName} » (${entityType}) analysé : ${validation.totalRows} lignes, ${validation.errorRows} erreurs`
    );

    return {
      job: this.getJobSummaryRow(ctx.tenantId, jobId),
      schema: IMPORT_ENTITY_SCHEMAS[entityType],
      headers: parsed.headers,
      suggestions,
      mapping,
      formulaNeutralizedCount: parsed.formulaNeutralizedCount,
      validation,
    };
  }

  getImportJobDetail(ctx: SchoolActorContext, jobId: string) {
    const job = this.loadJobRecord(ctx.tenantId, jobId);
    const headers = JSON.parse(job.headers_json || '[]') as string[];
    const mapping = JSON.parse(job.mapping_json || '{}') as Record<string, string>;
    const rawRows = JSON.parse(job.parsed_rows_json || '[]') as Array<{
      rowNumber: number;
      values: Record<string, string>;
    }>;
    const summaryMeta = JSON.parse(job.validation_summary_json || '{}') as {
      ignoredRows?: number[];
      duplicateStrategy?: 'skip' | 'update';
      classSeparator?: string;
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      formulaNeutralizedCount?: number;
      report?: unknown;
    };

    const validation =
      rawRows.length > 0
        ? this.validateJobRows(ctx, {
            entityType: job.entity_type,
            academicYearId: job.academic_year_id,
            rawRows,
            mapping,
            ignoredRows: new Set(summaryMeta.ignoredRows || []),
            classSeparator: summaryMeta.classSeparator,
          })
        : {
            totalRows: job.total_rows,
            validRows: job.valid_rows,
            errorRows: job.error_rows,
            duplicateRows: job.duplicate_rows,
            ignoredRowsCount: (summaryMeta.ignoredRows || []).length,
            mappingErrors: [],
            rows: [],
            errors: this.listJobErrorsFromDb(ctx.tenantId, jobId),
          };

    return {
      job: this.toJobSummary(job),
      schema: IMPORT_ENTITY_SCHEMAS[job.entity_type],
      headers,
      mapping,
      duplicateStrategy: summaryMeta.duplicateStrategy || 'skip',
      classSeparator: summaryMeta.classSeparator || 'auto',
      rowResolutions: summaryMeta.rowResolutions || {},
      ignoredRows: summaryMeta.ignoredRows || [],
      formulaNeutralizedCount: summaryMeta.formulaNeutralizedCount || 0,
      validation,
      finalReport: summaryMeta.report || null,
    };
  }

  updateJobMappingAndValidate(
    ctx: SchoolActorContext,
    jobId: string,
    input: {
      mapping?: Record<string, string | null>;
      replaceMapping?: boolean;
      academicYearId?: string | null;
      rowOverrides?: Record<string, Record<string, string>>;
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      classSeparator?: string;
      ignoredRows?: number[];
      duplicateStrategy?: 'skip' | 'update';
      saveMappingsForTenant?: boolean;
    }
  ) {
    const job = this.loadJobRecord(ctx.tenantId, jobId);
    if (job.status === 'completed' || job.status === 'completed_with_errors') {
      throw new SaasError(409, 'IMPORT_ALREADY_EXECUTED', 'Cette importation a déjà été exécutée.');
    }

    const schema = IMPORT_ENTITY_SCHEMAS[job.entity_type];
    const validTargetKeys = new Set(schema.fields.map((f) => f.key));
    const currentMapping = JSON.parse(job.mapping_json || '{}') as Record<string, string>;
    const nextMapping: Record<string, string> = input.replaceMapping ? {} : { ...currentMapping };

    if (input.mapping) {
      for (const k of Object.keys(nextMapping)) {
        if (input.mapping[k] === null || input.mapping[k] === '') {
          delete nextMapping[k];
        }
      }
      for (const [col, target] of Object.entries(input.mapping)) {
        if (target && validTargetKeys.has(target)) {
          // Retirer une éventuelle ancienne colonne pointant vers le même champ cible
          for (const [existingCol, existingTarget] of Object.entries(nextMapping)) {
            if (existingCol !== col && existingTarget === target) {
              delete nextMapping[existingCol];
            }
          }
          nextMapping[col] = target;
        }
      }
    }

    const rawRows = JSON.parse(job.parsed_rows_json || '[]') as Array<{
      rowNumber: number;
      values: Record<string, string>;
    }>;

    // Appliquer corrections manuelles inline par numéro de ligne
    if (input.rowOverrides && typeof input.rowOverrides === 'object') {
      const reverseMap = new Map<string, string>();
      for (const [sourceCol, targetKey] of Object.entries(nextMapping)) {
        reverseMap.set(targetKey, sourceCol);
      }
      for (const row of rawRows) {
        const patch: Record<string, string> | undefined = input.rowOverrides[String(row.rowNumber)];
        if (!patch) continue;
        for (const [fieldOrCol, val] of Object.entries(patch) as Array<[string, string]>) {
          const cleanVal = String(val ?? '').trim();
          const sourceCol: string = reverseMap.get(fieldOrCol) || fieldOrCol;
          if (sourceCol in row.values) {
            row.values[sourceCol] = cleanVal;
          } else {
            row.values[fieldOrCol] = cleanVal;
          }
        }
      }
    }

    const prevMeta = JSON.parse(job.validation_summary_json || '{}') as {
      ignoredRows?: number[];
      duplicateStrategy?: 'skip' | 'update';
      classSeparator?: string;
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      formulaNeutralizedCount?: number;
    };

    const ignoredRowsList = Array.isArray(input.ignoredRows)
      ? Array.from(new Set(input.ignoredRows.map((n) => Number(n)).filter(Number.isInteger)))
      : prevMeta.ignoredRows || [];
    const duplicateStrategy =
      input.duplicateStrategy === 'update' || input.duplicateStrategy === 'skip'
        ? input.duplicateStrategy
        : prevMeta.duplicateStrategy || 'skip';
    const classSeparator =
      input.classSeparator && ['auto', ';', ',', '|'].includes(input.classSeparator)
        ? input.classSeparator
        : prevMeta.classSeparator || 'auto';
    const rowResolutions: Record<string, 'skip' | 'update' | 'create'> = {
      ...(prevMeta.rowResolutions || {}),
    };
    if (input.rowResolutions && typeof input.rowResolutions === 'object') {
      for (const [rn, action] of Object.entries(input.rowResolutions)) {
        if (action === 'skip' || action === 'update' || action === 'create') {
          rowResolutions[rn] = action;
        }
      }
    }
    const academicYearId =
      input.academicYearId !== undefined
        ? input.academicYearId || null
        : job.academic_year_id;

    const validation = this.validateJobRows(ctx, {
      entityType: job.entity_type,
      academicYearId,
      rawRows,
      mapping: nextMapping,
      ignoredRows: new Set(ignoredRowsList),
      classSeparator,
    });

    const nowIso = new Date().toISOString();
    const fieldByKey = new Map(schema.fields.map((f) => [f.key, f]));
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE import_jobs
           SET academic_year_id = ?, status = 'validated', mapping_json = ?, parsed_rows_json = ?,
               validation_summary_json = ?, total_rows = ?, valid_rows = ?, error_rows = ?, duplicate_rows = ?,
               updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          academicYearId,
          JSON.stringify(nextMapping),
          JSON.stringify(rawRows),
          JSON.stringify({
            formulaNeutralizedCount: prevMeta.formulaNeutralizedCount || 0,
            ignoredRows: ignoredRowsList,
            duplicateStrategy,
            classSeparator,
            rowResolutions,
          }),
          validation.totalRows,
          validation.validRows,
          validation.errorRows,
          validation.duplicateRows,
          nowIso,
          jobId,
          ctx.tenantId
        );

      this.replaceJobErrors(ctx.tenantId, jobId, validation.errors, nowIso);

      if (input.saveMappingsForTenant === true) {
        const upsertMem = this.db.prepare(
          `INSERT INTO import_mappings (id, tenant_id, entity_type, source_column_normalized, target_field, confidence, updated_at)
           VALUES (?, ?, ?, ?, ?, 1.0, ?)
           ON CONFLICT (tenant_id, entity_type, source_column_normalized)
           DO UPDATE SET target_field = excluded.target_field, updated_at = excluded.updated_at`
        );
        for (const [col, target] of Object.entries(nextMapping)) {
          const norm = normalizeHeaderToken(col);
          const fObj = fieldByKey.get(target);
          if (norm && fObj && !isHeaderExcludedForField(norm, schema, fObj)) {
            upsertMem.run(generateId('map'), ctx.tenantId, job.entity_type, norm, target, nowIso);
          }
        }
      }
    });

    return {
      job: this.getJobSummaryRow(ctx.tenantId, jobId),
      mapping: nextMapping,
      duplicateStrategy,
      classSeparator,
      rowResolutions,
      ignoredRows: ignoredRowsList,
      validation,
    };
  }

  executeImportJob(
    ctx: SchoolActorContext,
    jobId: string,
    options?: {
      idempotencyKey?: string;
      duplicateStrategy?: 'skip' | 'update';
      batchMode?: 'skip_invalid' | 'atomic_all';
      mapping?: Record<string, string>;
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      classSeparator?: string;
    }
  ) {
    const job = this.loadJobRecord(ctx.tenantId, jobId);

    // Idempotence : si déjà exécuté ou même idempotencyKey déjà complété, retourner le résultat existant
    if (job.status === 'completed' || job.status === 'completed_with_errors') {
      const meta = JSON.parse(job.validation_summary_json || '{}') as { report?: unknown };
      return {
        alreadyExecuted: true,
        job: this.toJobSummary(job),
        report: meta.report || null,
      };
    }

    if (options?.idempotencyKey) {
      const sameIdem = this.db
        .prepare(
          `SELECT id, validation_summary_json FROM import_jobs
           WHERE tenant_id = ? AND idempotency_key = ? AND status IN ('completed', 'completed_with_errors')
           LIMIT 1`
        )
        .get(ctx.tenantId, options.idempotencyKey) as
        | { id: string; validation_summary_json: string }
        | undefined;
      if (sameIdem) {
        const meta = JSON.parse(sameIdem.validation_summary_json || '{}') as { report?: unknown };
        return {
          alreadyExecuted: true,
          job: this.getJobSummaryRow(ctx.tenantId, sameIdem.id),
          report: meta.report || null,
        };
      }
    }

    const schema = IMPORT_ENTITY_SCHEMAS[job.entity_type];
    const validTargetKeys = new Set(schema.fields.map((f) => f.key));
    let mapping = JSON.parse(job.mapping_json || '{}') as Record<string, string>;
    if (options?.mapping && typeof options.mapping === 'object') {
      const clean: Record<string, string> = {};
      const seen = new Set<string>();
      for (const [col, target] of Object.entries(options.mapping)) {
        if (target && validTargetKeys.has(target) && !seen.has(target)) {
          clean[col] = target;
          seen.add(target);
        }
      }
      mapping = clean;
    }
    const rawRows = JSON.parse(job.parsed_rows_json || '[]') as Array<{
      rowNumber: number;
      values: Record<string, string>;
    }>;
    const meta = JSON.parse(job.validation_summary_json || '{}') as {
      ignoredRows?: number[];
      duplicateStrategy?: 'skip' | 'update';
      classSeparator?: string;
      rowResolutions?: Record<string, 'skip' | 'update' | 'create'>;
      formulaNeutralizedCount?: number;
    };

    const duplicateStrategy =
      options?.duplicateStrategy === 'update' || options?.duplicateStrategy === 'skip'
        ? options.duplicateStrategy
        : meta.duplicateStrategy || 'skip';
    const classSeparator = options?.classSeparator || meta.classSeparator || 'auto';
    const rowResolutions: Record<string, 'skip' | 'update' | 'create'> = {
      ...(meta.rowResolutions || {}),
      ...(options?.rowResolutions || {}),
    };
    const batchMode = options?.batchMode === 'atomic_all' ? 'atomic_all' : 'skip_invalid';

    const validation = this.validateJobRows(ctx, {
      entityType: job.entity_type,
      academicYearId: job.academic_year_id,
      rawRows,
      mapping,
      ignoredRows: new Set(meta.ignoredRows || []),
      classSeparator,
    });

    if (validation.mappingErrors.length > 0) {
      throw new SaasError(
        400,
        'MISSING_REQUIRED_MAPPING',
        `Associez les colonnes obligatoires avant d’importer : ${validation.mappingErrors.map((m) => m.fieldLabel).join(', ')}.`
      );
    }

    if (batchMode === 'atomic_all' && validation.errorRows > 0) {
      throw new SaasError(
        400,
        'VALIDATION_ERRORS_BLOCKING',
        `${validation.errorRows} ligne(s) contiennent des erreurs. Corrigez ou ignorez-les avant l’importation.`
      );
    }

    const nowIso = new Date().toISOString();
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let rejectedCount = 0;
    const executionErrors: ImportRowErrorItem[] = [...validation.errors];

    this.runInTransaction(() => {
      for (const row of validation.rows) {
        if (row.status === 'ignored') {
          skippedCount++;
          continue;
        }
        if (row.status === 'error') {
          rejectedCount++;
          continue;
        }

        let effectiveStrategy: 'skip' | 'update' | 'create' = duplicateStrategy;
        if (row.status === 'duplicate') {
          const explicit = rowResolutions[String(row.rowNumber)];
          if (explicit) {
            effectiveStrategy = explicit;
          } else if (row.duplicateMatchType === 'name_only') {
            // Jamais de fusion automatique uniquement sur prénom + nom
            skippedCount++;
            continue;
          } else if (duplicateStrategy === 'skip') {
            skippedCount++;
            continue;
          }
          if (effectiveStrategy === 'skip') {
            skippedCount++;
            continue;
          }
        }

        try {
          const outcome = this.persistValidatedRow(
            ctx,
            job.entity_type,
            job.academic_year_id,
            row,
            effectiveStrategy,
            nowIso
          );
          if (outcome === 'created') createdCount++;
          else if (outcome === 'updated') updatedCount++;
          else skippedCount++;
        } catch (err) {
          if (batchMode === 'atomic_all') throw err;
          rejectedCount++;
          executionErrors.push({
            rowNumber: row.rowNumber,
            fieldName: null,
            severity: 'error',
            errorCode: 'EXECUTION_ERROR',
            message: err instanceof Error ? err.message : 'Erreur d’insertion ligne.',
            rawValue: null,
          });
        }
      }

      const finalStatus =
        rejectedCount > 0 ? 'completed_with_errors' : 'completed';

      const report = {
        jobId,
        fileName: job.file_name,
        entityType: job.entity_type,
        entityLabel: schema.label,
        executedAt: nowIso,
        actorName: ctx.fullName || ctx.email,
        totalRows: validation.totalRows,
        createdCount,
        updatedCount,
        skippedCount,
        rejectedCount,
        errors: executionErrors.slice(0, 500),
      };

      // Purge des données brutes temporaires (parsed_rows_json -> '[]') après intégration
      this.db
        .prepare(
          `UPDATE import_jobs
           SET status = ?, parsed_rows_json = '[]',
               validation_summary_json = ?,
               created_count = ?, updated_count = ?, skipped_count = ?, rejected_count = ?,
               idempotency_key = ?, completed_at = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          finalStatus,
          JSON.stringify({
            formulaNeutralizedCount: meta.formulaNeutralizedCount || 0,
            ignoredRows: meta.ignoredRows || [],
            duplicateStrategy,
            report,
          }),
          createdCount,
          updatedCount,
          skippedCount,
          rejectedCount,
          options?.idempotencyKey || null,
          nowIso,
          nowIso,
          jobId,
          ctx.tenantId
        );

      this.replaceJobErrors(ctx.tenantId, jobId, executionErrors, nowIso);

      this.db
        .prepare(
          `INSERT INTO import_history (
            id, tenant_id, job_id, actor_user_id, actor_name, entity_type, file_name,
            total_rows, created_count, updated_count, rejected_count, skipped_count,
            report_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('imph'),
          ctx.tenantId,
          jobId,
          ctx.userId,
          ctx.fullName || ctx.email,
          job.entity_type,
          job.file_name,
          validation.totalRows,
          createdCount,
          updatedCount,
          rejectedCount,
          skippedCount,
          JSON.stringify(report),
          nowIso
        );

      this.schoolEngine.recordAudit(
        ctx,
        'import_job',
        jobId,
        'IMPORT_EXECUTED',
        `Import « ${job.file_name} » (${schema.label}) : ${createdCount} créés, ${updatedCount} mis à jour, ${skippedCount} ignorés, ${rejectedCount} rejetés`
      );
    });

    const refreshed = this.loadJobRecord(ctx.tenantId, jobId);
    const refreshedMeta = JSON.parse(refreshed.validation_summary_json || '{}') as {
      report?: unknown;
    };

    return {
      alreadyExecuted: false,
      job: this.toJobSummary(refreshed),
      report: refreshedMeta.report || null,
    };
  }

  exportJobErrorsFile(ctx: SchoolActorContext, jobId: string, formatRaw: string) {
    const job = this.loadJobRecord(ctx.tenantId, jobId);
    const errors = this.listJobErrorsFromDb(ctx.tenantId, jobId);
    const headers = ['Ligne', 'Gravité', 'Champ', 'Code', 'Message', 'Valeur brute'];
    const rows = errors.map((e) => [
      e.rowNumber,
      e.severity === 'duplicate' ? 'Doublon potentiel' : e.severity === 'warning' ? 'Avertissement' : 'Erreur',
      e.fieldName || '',
      e.errorCode,
      e.message,
      e.rawValue || '',
    ]);

    const baseName = job.file_name.replace(/\.[^.]+$/, '');
    if (formatRaw === 'xlsx') {
      return {
        buffer: buildXlsxBuffer([{ name: 'Rapport erreurs', headers, rows }]),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: `erreurs-${baseName}.xlsx`,
      };
    }
    return {
      buffer: buildCsvBuffer(headers, rows),
      contentType: 'text/csv; charset=utf-8',
      fileName: `erreurs-${baseName}.csv`,
    };
  }

  exportImportReportCsv(ctx: SchoolActorContext, jobId: string) {
    const job = this.loadJobRecord(ctx.tenantId, jobId);
    const errors = this.listJobErrorsFromDb(ctx.tenantId, jobId);
    const headers = [
      'Fichier',
      'Type',
      'Date',
      'Utilisateur',
      'Total lignes',
      'Créés',
      'Mis à jour',
      'Ignorés',
      'Rejetés',
      'Ligne erreur',
      'Détail',
    ];
    const rows: Array<Array<string | number>> =
      errors.length === 0
        ? [
            [
              job.file_name,
              job.entity_type,
              job.completed_at || job.created_at,
              job.created_by_name,
              job.total_rows,
              job.created_count,
              job.updated_count,
              job.skipped_count,
              job.rejected_count,
              '-',
              'Aucune erreur',
            ],
          ]
        : errors.map((e) => [
            job.file_name,
            job.entity_type,
            job.completed_at || job.created_at,
            job.created_by_name,
            job.total_rows,
            job.created_count,
            job.updated_count,
            job.skipped_count,
            job.rejected_count,
            e.rowNumber,
            `${e.severity}: ${e.message}`,
          ]);

    return {
      buffer: buildCsvBuffer(headers, rows),
      contentType: 'text/csv; charset=utf-8',
      fileName: `rapport-import-${job.id}.csv`,
    };
  }

  listImportHistory(ctx: SchoolActorContext) {
    const history = this.db
      .prepare(
        `SELECT id, job_id, actor_user_id, actor_name, entity_type, file_name,
                total_rows, created_count, updated_count, rejected_count, skipped_count,
                report_json, created_at
         FROM import_history
         WHERE tenant_id = ?
         ORDER BY created_at DESC
         LIMIT 50`
      )
      .all(ctx.tenantId) as Array<{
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
      report_json: string;
      created_at: string;
    }>;

    const pendingJobs = this.db
      .prepare(
        `SELECT * FROM import_jobs
         WHERE tenant_id = ? AND status IN ('analyzed', 'validated')
         ORDER BY updated_at DESC
         LIMIT 15`
      )
      .all(ctx.tenantId) as unknown as Array<ImportJobDbRow>;

    return {
      history: history.map((h) => ({
        ...h,
        report: JSON.parse(h.report_json || '{}'),
      })),
      pendingJobs: pendingJobs.map((j) => this.toJobSummary(j)),
    };
  }

  // =========================================================================
  // 3. MOTEUR DE VALIDATION ET D'INTÉGRATION PAR ENTITÉ
  // =========================================================================

  private validateJobRows(
    ctx: SchoolActorContext,
    params: {
      entityType: ImportEntityType;
      academicYearId: string | null;
      rawRows: Array<{ rowNumber: number; values: Record<string, string> }>;
      mapping: Record<string, string>;
      ignoredRows: Set<number>;
      classSeparator?: string;
    }
  ) {
    const schema = IMPORT_ENTITY_SCHEMAS[params.entityType];
    const reverseMapping = new Map<string, string>();
    for (const [sourceCol, targetKey] of Object.entries(params.mapping)) {
      reverseMapping.set(targetKey, sourceCol);
    }

    const mappingErrors: ImportMappingError[] = schema.fields
      .filter((f) => f.required && !reverseMapping.has(f.key))
      .map((f) => ({
        fieldKey: f.key,
        fieldLabel: f.label,
        message: `La colonne obligatoire « ${f.label} » n’est pas associée.`,
      }));

    // Précharger référentiels du tenant pour validation rapide O(1)
    const classesList = this.db
      .prepare(
        `SELECT id, name, level, academic_year_id FROM classes
         WHERE tenant_id = ? AND status = 'active' ${params.academicYearId ? 'AND academic_year_id = ?' : ''}`
      )
      .all(...(params.academicYearId ? [ctx.tenantId, params.academicYearId] : [ctx.tenantId])) as Array<{
      id: string;
      name: string;
      level: string;
      academic_year_id: string;
    }>;
    const classByName = new Map(classesList.map((c) => [c.name.trim().toLowerCase(), c]));

    const teachersList = this.db
      .prepare(`SELECT id, email, employee_code, first_name, last_name FROM teachers WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<{
      id: string;
      email: string;
      employee_code: string;
      first_name: string;
      last_name: string;
    }>;
    const teacherByEmail = new Map(teachersList.map((t) => [t.email.toLowerCase(), t]));
    const teacherByCode = new Map(teachersList.map((t) => [t.employee_code.toLowerCase(), t]));
    const teachersByFullName = new Map<string, typeof teachersList>();
    for (const t of teachersList) {
      const k = `${t.first_name.trim().toLowerCase()}|${t.last_name.trim().toLowerCase()}`;
      const arr = teachersByFullName.get(k) || [];
      arr.push(t);
      teachersByFullName.set(k, arr);
    }

    const studentsList = this.db
      .prepare(`SELECT id, student_code, first_name, last_name, birth_date FROM students WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<{
      id: string;
      student_code: string;
      first_name: string;
      last_name: string;
      birth_date: string | null;
    }>;
    const studentByCode = new Map(studentsList.map((s) => [s.student_code.toLowerCase(), s]));
    const studentsByFullName = new Map<string, typeof studentsList>();
    for (const s of studentsList) {
      const k = `${s.first_name.trim().toLowerCase()}|${s.last_name.trim().toLowerCase()}`;
      const arr = studentsByFullName.get(k) || [];
      arr.push(s);
      studentsByFullName.set(k, arr);
    }

    const subjectsList = this.db
      .prepare(`SELECT id, name, code FROM subjects WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<{ id: string; name: string; code: string }>;
    const subjectByName = new Map(subjectsList.map((s) => [s.name.trim().toLowerCase(), s]));
    const subjectByCode = new Map(subjectsList.map((s) => [s.code.trim().toLowerCase(), s]));

    const existingAssignments = this.db
      .prepare(`SELECT id, class_id, teacher_id, subject_id FROM class_assignments WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<{ id: string; class_id: string; teacher_id: string; subject_id: string | null }>;

    const feeTypesList = this.db
      .prepare(`SELECT id, name, category FROM fee_types WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<{ id: string; name: string; category: string }>;
    const feeTypeByName = new Map(feeTypesList.map((f) => [f.name.trim().toLowerCase(), f]));

    const guardiansList = this.db
      .prepare(`SELECT id, student_id, full_name, phone FROM guardians WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<{ id: string; student_id: string; full_name: string; phone: string }>;

    const existingCharges = params.academicYearId
      ? (this.db
          .prepare(
            `SELECT id, student_id, label, due_date FROM student_charges
             WHERE tenant_id = ? AND academic_year_id = ? AND status != 'cancelled'`
          )
          .all(ctx.tenantId, params.academicYearId) as Array<{
          id: string;
          student_id: string;
          label: string;
          due_date: string;
        }>)
      : [];

    const seenInFileKeys = new Set<string>();
    const validatedRows: ValidatedImportRow[] = [];
    const allErrors: ImportRowErrorItem[] = [];

    let validRows = 0;
    let errorRows = 0;
    let duplicateRows = 0;
    let ignoredRowsCount = 0;

    for (const rawRow of params.rawRows) {
      const normalized: Record<string, string> = {};
      for (const [targetKey, sourceCol] of reverseMapping.entries()) {
        normalized[targetKey] = (rawRow.values[sourceCol] || '').trim();
      }

      if (params.ignoredRows.has(rawRow.rowNumber)) {
        ignoredRowsCount++;
        validatedRows.push({
          rowNumber: rawRow.rowNumber,
          raw: rawRow.values,
          normalized,
          status: 'ignored',
          errors: [],
        });
        continue;
      }

      const rowErrors: ImportRowErrorItem[] = [];
      let matchedExistingId: string | null = null;
      let matchedExistingSummary: string | null = null;
      let duplicateMatchType: 'reliable' | 'name_only' | undefined = undefined;
      let requiresReview = false;
      let isDuplicate = false;

      const pushErr = (
        fieldName: string | null,
        severity: 'error' | 'duplicate' | 'warning',
        errorCode: string,
        message: string,
        rawValue?: string
      ) => {
        rowErrors.push({
          rowNumber: rawRow.rowNumber,
          fieldName,
          severity,
          errorCode,
          message,
          rawValue: rawValue ?? null,
        });
      };

      if (params.entityType === 'students') {
        const lastName = normalized.lastName || '';
        const firstName = normalized.firstName || '';
        const studentCode = normalized.studentCode || '';
        const birthRaw = normalized.birthDate || '';
        const genderRaw = normalized.gender || '';
        const className = normalized.className || '';
        const guardianPhone = normalized.guardianPhone || '';
        const guardianEmail = normalized.guardianEmail || '';

        if (!lastName) pushErr('lastName', 'error', 'REQUIRED_FIELD', 'Nom de l’élève manquant.');
        if (!firstName) pushErr('firstName', 'error', 'REQUIRED_FIELD', 'Prénom de l’élève manquant.');

        if (birthRaw) {
          const parsedDate = normalizeDateString(birthRaw);
          if (!parsedDate) {
            pushErr('birthDate', 'error', 'INVALID_DATE', 'Date de naissance invalide.', birthRaw);
          } else {
            normalized.birthDate = parsedDate;
          }
        }

        if (genderRaw) {
          const g = normalizeGender(genderRaw);
          if (!g) {
            pushErr('gender', 'error', 'INVALID_GENDER', 'Genre invalide (attendu M, F ou N).', genderRaw);
          } else {
            normalized.gender = g;
          }
        } else {
          normalized.gender = 'N';
        }

        if (className) {
          if (!params.academicYearId) {
            pushErr('className', 'error', 'NO_ACADEMIC_YEAR', 'Aucune année scolaire active sélectionnée pour affecter la classe.', className);
          } else {
            const cls = classByName.get(className.toLowerCase());
            if (!cls) {
              pushErr('className', 'error', 'CLASS_NOT_FOUND', 'Classe introuvable.', className);
            } else {
              normalized._resolvedClassId = cls.id;
            }
          }
        }

        if (guardianPhone) {
          const ph = normalizePhoneString(guardianPhone);
          if (!ph.ok) {
            pushErr('guardianPhone', 'error', 'INVALID_PHONE', 'Numéro de téléphone responsable invalide.', guardianPhone);
          }
        }
        if (guardianEmail && !isValidEmail(guardianEmail)) {
          pushErr('guardianEmail', 'error', 'INVALID_EMAIL', 'Adresse email responsable invalide.', guardianEmail);
        }

        if (studentCode && studentByCode.has(studentCode.toLowerCase())) {
          const hit = studentByCode.get(studentCode.toLowerCase())!;
          isDuplicate = true;
          matchedExistingId = hit.id;
          matchedExistingSummary = `${hit.first_name} ${hit.last_name} (${hit.student_code})`;
          duplicateMatchType = 'reliable';
          pushErr('studentCode', 'duplicate', 'DUPLICATE_STUDENT', 'Élève déjà enregistré (matricule existant).', studentCode);
        } else if (firstName && lastName) {
          const k = `${firstName.toLowerCase()}|${lastName.toLowerCase()}`;
          const candidates = studentsByFullName.get(k) || [];
          const exactDobMatch = normalized.birthDate
            ? candidates.find((c) => c.birth_date && c.birth_date === normalized.birthDate)
            : undefined;
          if (exactDobMatch) {
            isDuplicate = true;
            matchedExistingId = exactDobMatch.id;
            matchedExistingSummary = `${exactDobMatch.first_name} ${exactDobMatch.last_name} (${exactDobMatch.birth_date})`;
            duplicateMatchType = 'reliable';
            pushErr('lastName', 'duplicate', 'DUPLICATE_STUDENT', 'Élève déjà enregistré (nom, prénom et date de naissance identiques).', `${firstName} ${lastName}`);
          } else {
            const nameOnly = candidates[0];
            if (nameOnly) {
              isDuplicate = true;
              matchedExistingId = nameOnly.id;
              matchedExistingSummary = `${nameOnly.first_name} ${nameOnly.last_name}${nameOnly.birth_date ? ` (${nameOnly.birth_date})` : ''}`;
              duplicateMatchType = 'name_only';
              requiresReview = true;
              pushErr(
                'lastName',
                'duplicate',
                'DUPLICATE_STUDENT_NAME_ONLY',
                'Homonyme détecté (nom et prénom uniquement) : vérification manuelle requise, aucune fusion automatique.',
                `${firstName} ${lastName}`
              );
            }
          }
        }

        const fileKey = studentCode
          ? `code:${studentCode.toLowerCase()}`
          : `name:${firstName.toLowerCase()}|${lastName.toLowerCase()}|${normalized.birthDate || ''}`;
        if (firstName && lastName) {
          if (seenInFileKeys.has(fileKey)) {
            isDuplicate = true;
            if (!duplicateMatchType) duplicateMatchType = studentCode || normalized.birthDate ? 'reliable' : 'name_only';
            pushErr('lastName', 'duplicate', 'DUPLICATE_IN_FILE', 'Doublon détecté dans le fichier importé.', `${firstName} ${lastName}`);
          }
          seenInFileKeys.add(fileKey);
        }
      } else if (params.entityType === 'teachers') {
        const lastName = normalized.lastName || '';
        const firstName = normalized.firstName || '';
        const email = (normalized.email || '').toLowerCase();
        const phone = normalized.phone || '';
        const specialty = normalized.specialty || '';
        const employeeCode = normalized.employeeCode || '';
        const classesRaw = normalized.classes || '';

        if (!lastName) pushErr('lastName', 'error', 'REQUIRED_FIELD', 'Nom de l’enseignant manquant.');
        if (!firstName) pushErr('firstName', 'error', 'REQUIRED_FIELD', 'Prénom de l’enseignant manquant.');
        if (!email || !isValidEmail(email)) {
          pushErr('email', 'error', 'INVALID_EMAIL', 'Email professionnel valide requis.', email);
        } else {
          normalized.email = email;
        }
        if (!specialty) pushErr('specialty', 'error', 'REQUIRED_FIELD', 'Spécialité / matière manquante.');
        if (phone) {
          const ph = normalizePhoneString(phone);
          if (!ph.ok) pushErr('phone', 'error', 'INVALID_PHONE', 'Numéro de téléphone invalide.', phone);
        }

        if (classesRaw) {
          const sep =
            params.classSeparator === ';'
              ? /;/
              : params.classSeparator === ','
              ? /,/
              : params.classSeparator === '|'
              ? /\|/
              : /[;|,]/;
          const tokens = classesRaw
            .split(sep)
            .map((t) => t.trim())
            .filter(Boolean);
          const resolvedIds: string[] = [];
          for (const tok of tokens) {
            const cls = classByName.get(tok.toLowerCase());
            if (!cls) {
              pushErr('classes', 'error', 'CLASS_NOT_FOUND', `Classe inconnue : « ${tok} ». Créez la classe avant d’importer.`, tok);
            } else if (!resolvedIds.includes(cls.id)) {
              resolvedIds.push(cls.id);
            }
          }
          if (resolvedIds.length > 0) {
            normalized._resolvedClassIds = JSON.stringify(resolvedIds);
          }
        }

        if (email && teacherByEmail.has(email)) {
          const hit = teacherByEmail.get(email)!;
          isDuplicate = true;
          matchedExistingId = hit.id;
          matchedExistingSummary = `${hit.first_name} ${hit.last_name} (${hit.email})`;
          duplicateMatchType = 'reliable';
          pushErr('email', 'duplicate', 'DUPLICATE_TEACHER', 'Enseignant déjà enregistré avec cet email.', email);
        } else if (employeeCode && teacherByCode.has(employeeCode.toLowerCase())) {
          const hit = teacherByCode.get(employeeCode.toLowerCase())!;
          isDuplicate = true;
          matchedExistingId = hit.id;
          matchedExistingSummary = `${hit.first_name} ${hit.last_name} (${hit.employee_code})`;
          duplicateMatchType = 'reliable';
          pushErr('employeeCode', 'duplicate', 'DUPLICATE_TEACHER', 'Matricule enseignant déjà enregistré.', employeeCode);
        } else if (firstName && lastName) {
          const nameHits = teachersByFullName.get(`${firstName.toLowerCase()}|${lastName.toLowerCase()}`) || [];
          if (nameHits.length > 0) {
            const hit = nameHits[0];
            isDuplicate = true;
            matchedExistingId = hit.id;
            matchedExistingSummary = `${hit.first_name} ${hit.last_name} (${hit.email})`;
            duplicateMatchType = 'name_only';
            requiresReview = true;
            pushErr(
              'lastName',
              'duplicate',
              'DUPLICATE_TEACHER_NAME_ONLY',
              'Homonyme enseignant détecté : vérification manuelle requise, aucune fusion automatique.',
              `${firstName} ${lastName}`
            );
          }
        }

        if (email) {
          const fk = `email:${email}`;
          if (seenInFileKeys.has(fk)) {
            isDuplicate = true;
            duplicateMatchType = 'reliable';
            pushErr('email', 'duplicate', 'DUPLICATE_IN_FILE', 'Email enseignant en doublon dans le fichier.', email);
          }
          seenInFileKeys.add(fk);
        }
      } else if (params.entityType === 'classes') {
        const name = normalized.name || '';
        const level = normalized.level || '';
        const capRaw = normalized.maxCapacity || '';
        const teacherEmail = (normalized.homeroomTeacherEmail || '').toLowerCase();

        if (!params.academicYearId) {
          pushErr('name', 'error', 'NO_ACADEMIC_YEAR', 'Sélectionnez une année scolaire cible.');
        }
        if (!name) pushErr('name', 'error', 'REQUIRED_FIELD', 'Nom de la classe manquant.');
        if (!level) pushErr('level', 'error', 'REQUIRED_FIELD', 'Niveau de la classe manquant.');

        if (capRaw) {
          const cap = Number(capRaw);
          if (!Number.isInteger(cap) || cap < 1 || cap > 500) {
            pushErr('maxCapacity', 'error', 'INVALID_CAPACITY', 'Capacité invalide (entier entre 1 et 500).', capRaw);
          }
        }
        if (teacherEmail) {
          const t = teacherByEmail.get(teacherEmail);
          if (!t) {
            pushErr('homeroomTeacherEmail', 'error', 'TEACHER_NOT_FOUND', 'Enseignant principal introuvable.', teacherEmail);
          } else {
            normalized._resolvedTeacherId = t.id;
          }
        }

        if (name && classByName.has(name.toLowerCase())) {
          isDuplicate = true;
          matchedExistingId = classByName.get(name.toLowerCase())!.id;
          pushErr('name', 'duplicate', 'DUPLICATE_CLASS', 'Classe déjà existante sur cette année scolaire.', name);
        }
        if (name) {
          const fk = `cls:${name.toLowerCase()}`;
          if (seenInFileKeys.has(fk)) {
            isDuplicate = true;
            pushErr('name', 'duplicate', 'DUPLICATE_IN_FILE', 'Nom de classe en doublon dans le fichier.', name);
          }
          seenInFileKeys.add(fk);
        }
      } else if (params.entityType === 'subjects') {
        const name = normalized.name || '';
        const level = normalized.level || '';
        const coeffRaw = normalized.coefficient || '';

        if (!name) pushErr('name', 'error', 'REQUIRED_FIELD', 'Nom de la matière manquant.');
        if (!level) pushErr('level', 'error', 'REQUIRED_FIELD', 'Niveau de la matière manquant.');
        if (coeffRaw) {
          const coeff = parsePositiveNumber(coeffRaw);
          if (coeff === null || coeff <= 0 || coeff > 20) {
            pushErr('coefficient', 'error', 'INVALID_COEFFICIENT', 'Coefficient invalide (nombre entre 0.5 et 20).', coeffRaw);
          } else {
            normalized.coefficient = String(coeff);
          }
        }

        if (name && subjectByName.has(name.toLowerCase())) {
          isDuplicate = true;
          matchedExistingId = subjectByName.get(name.toLowerCase())!.id;
          pushErr('name', 'duplicate', 'DUPLICATE_SUBJECT', 'Matière déjà enregistrée.', name);
        }
        if (name) {
          const fk = `sub:${name.toLowerCase()}`;
          if (seenInFileKeys.has(fk)) {
            isDuplicate = true;
            pushErr('name', 'duplicate', 'DUPLICATE_IN_FILE', 'Matière en doublon dans le fichier.', name);
          }
          seenInFileKeys.add(fk);
        }
      } else if (params.entityType === 'guardians') {
        const studentCode = normalized.studentCode || '';
        const studentFirst = normalized.studentFirstName || '';
        const studentLast = normalized.studentLastName || '';
        const fullName = normalized.fullName || '';
        const phone = normalized.phone || '';
        const email = (normalized.email || '').toLowerCase();

        if (!fullName) pushErr('fullName', 'error', 'REQUIRED_FIELD', 'Nom du responsable légal manquant.');
        if (!phone) {
          pushErr('phone', 'error', 'REQUIRED_FIELD', 'Téléphone du responsable manquant.');
        } else if (!normalizePhoneString(phone).ok) {
          pushErr('phone', 'error', 'INVALID_PHONE', 'Numéro de téléphone invalide.', phone);
        }
        if (email && !isValidEmail(email)) {
          pushErr('email', 'error', 'INVALID_EMAIL', 'Adresse email invalide.', email);
        }

        let targetStudent: (typeof studentsList)[number] | undefined;
        if (studentCode) {
          targetStudent = studentByCode.get(studentCode.toLowerCase());
          if (!targetStudent) {
            pushErr('studentCode', 'error', 'STUDENT_NOT_FOUND', 'Élève introuvable pour ce matricule.', studentCode);
          }
        } else if (studentFirst && studentLast) {
          const matches = studentsByFullName.get(`${studentFirst.toLowerCase()}|${studentLast.toLowerCase()}`) || [];
          if (matches.length === 0) {
            pushErr('studentLastName', 'error', 'STUDENT_NOT_FOUND', 'Élève introuvable.', `${studentFirst} ${studentLast}`);
          } else if (matches.length > 1) {
            pushErr('studentLastName', 'error', 'AMBIGUOUS_STUDENT', 'Plusieurs élèves portent ce nom ; précisez le matricule.', `${studentFirst} ${studentLast}`);
          } else {
            targetStudent = matches[0];
          }
        } else {
          pushErr('studentCode', 'error', 'REQUIRED_FIELD', 'Matricule élève ou Nom/Prénom élève requis.');
        }

        if (targetStudent) {
          normalized._resolvedStudentId = targetStudent.id;
          const dup = guardiansList.find(
            (g) =>
              g.student_id === targetStudent!.id &&
              (g.full_name.trim().toLowerCase() === fullName.toLowerCase() ||
                g.phone.replace(/\s+/g, '') === phone.replace(/\s+/g, ''))
          );
          if (dup) {
            isDuplicate = true;
            matchedExistingId = dup.id;
            pushErr('fullName', 'duplicate', 'DUPLICATE_GUARDIAN', 'Responsable légal déjà associé à cet élève.', fullName);
          }
        }
      } else if (params.entityType === 'assignments') {
        const teacherEmail = (normalized.teacherEmail || '').toLowerCase();
        const teacherCode = (normalized.teacherCode || '').toLowerCase();
        const className = normalized.className || '';
        const subjectName = normalized.subjectName || '';

        if (!params.academicYearId) {
          pushErr('className', 'error', 'NO_ACADEMIC_YEAR', 'Sélectionnez une année scolaire cible.');
        }

        let teacher = teacherEmail ? teacherByEmail.get(teacherEmail) : undefined;
        if (!teacher && teacherCode) teacher = teacherByCode.get(teacherCode);
        if (!teacherEmail && !teacherCode) {
          pushErr('teacherEmail', 'error', 'REQUIRED_FIELD', 'Email ou matricule enseignant requis.');
        } else if (!teacher) {
          pushErr('teacherEmail', 'error', 'TEACHER_NOT_FOUND', 'Enseignant introuvable.', teacherEmail || teacherCode);
        } else {
          normalized._resolvedTeacherId = teacher.id;
        }

        const cls = className ? classByName.get(className.toLowerCase()) : undefined;
        if (!className) pushErr('className', 'error', 'REQUIRED_FIELD', 'Nom de la classe manquant.');
        else if (!cls) pushErr('className', 'error', 'CLASS_NOT_FOUND', `Classe inconnue : « ${className} ».`, className);
        else normalized._resolvedClassId = cls.id;

        const sub = subjectName
          ? subjectByName.get(subjectName.toLowerCase()) || subjectByCode.get(subjectName.toLowerCase())
          : undefined;
        if (!subjectName) pushErr('subjectName', 'error', 'REQUIRED_FIELD', 'Matière manquante.');
        else if (!sub) pushErr('subjectName', 'error', 'SUBJECT_NOT_FOUND', `Matière inconnue : « ${subjectName} ».`, subjectName);
        else normalized._resolvedSubjectId = sub.id;

        if (teacher && cls && sub) {
          const dup = existingAssignments.find(
            (a) => a.teacher_id === teacher!.id && a.class_id === cls.id && a.subject_id === sub.id
          );
          if (dup) {
            isDuplicate = true;
            matchedExistingId = dup.id;
            duplicateMatchType = 'reliable';
            pushErr('className', 'duplicate', 'DUPLICATE_ASSIGNMENT', 'Affectation déjà existante.');
          }
          const fk = `asg:${teacher.id}|${cls.id}|${sub.id}`;
          if (seenInFileKeys.has(fk)) {
            isDuplicate = true;
            duplicateMatchType = 'reliable';
            pushErr('className', 'duplicate', 'DUPLICATE_IN_FILE', 'Affectation en doublon dans le fichier.');
          }
          seenInFileKeys.add(fk);
        }
      } else if (params.entityType === 'tuition') {
        const studentCode = normalized.studentCode || '';
        const studentFirst = normalized.studentFirstName || '';
        const studentLast = normalized.studentLastName || '';
        const label = normalized.label || '';
        const baseRaw = normalized.baseAmount || '';
        const discountRaw = normalized.discountAmount || '';
        const dueRaw = normalized.dueDate || '';
        const feeTypeName = normalized.feeTypeName || '';

        if (!params.academicYearId) {
          pushErr('label', 'error', 'NO_ACADEMIC_YEAR', 'Sélectionnez une année scolaire pour imputer les frais.');
        }
        if (!label) pushErr('label', 'error', 'REQUIRED_FIELD', 'Libellé de l’échéance manquant.');

        const baseAmount = parsePositiveNumber(baseRaw);
        if (baseAmount === null || baseAmount <= 0) {
          pushErr('baseAmount', 'error', 'INVALID_AMOUNT', 'Montant brut positif invalide.', baseRaw);
        } else {
          normalized.baseAmount = String(baseAmount);
        }

        const discountAmount = discountRaw ? parsePositiveNumber(discountRaw) : 0;
        if (discountAmount === null || discountAmount < 0 || (baseAmount !== null && discountAmount > baseAmount)) {
          pushErr('discountAmount', 'error', 'INVALID_DISCOUNT', 'Remise invalide ou supérieure au montant brut.', discountRaw);
        } else {
          normalized.discountAmount = String(discountAmount);
        }

        const parsedDue = normalizeDateString(dueRaw);
        if (!parsedDue) {
          pushErr('dueDate', 'error', 'INVALID_DATE', 'Date d’échéance invalide.', dueRaw);
        } else {
          normalized.dueDate = parsedDue;
        }

        if (feeTypeName) {
          const ft = feeTypeByName.get(feeTypeName.toLowerCase());
          if (ft) normalized._resolvedFeeTypeId = ft.id;
        }

        let targetStudent: (typeof studentsList)[number] | undefined;
        if (studentCode) {
          targetStudent = studentByCode.get(studentCode.toLowerCase());
          if (!targetStudent) {
            pushErr('studentCode', 'error', 'STUDENT_NOT_FOUND', 'Élève introuvable pour ce matricule.', studentCode);
          }
        } else if (studentFirst && studentLast) {
          const matches = studentsByFullName.get(`${studentFirst.toLowerCase()}|${studentLast.toLowerCase()}`) || [];
          if (matches.length === 0) {
            pushErr('studentLastName', 'error', 'STUDENT_NOT_FOUND', 'Élève introuvable.', `${studentFirst} ${studentLast}`);
          } else if (matches.length > 1) {
            pushErr('studentLastName', 'error', 'AMBIGUOUS_STUDENT', 'Plusieurs élèves portent ce nom ; précisez le matricule.', `${studentFirst} ${studentLast}`);
          } else {
            targetStudent = matches[0];
          }
        } else {
          pushErr('studentCode', 'error', 'REQUIRED_FIELD', 'Matricule élève ou Nom/Prénom élève requis.');
        }

        if (targetStudent && label && parsedDue) {
          normalized._resolvedStudentId = targetStudent.id;
          const dup = existingCharges.find(
            (c) =>
              c.student_id === targetStudent!.id &&
              c.label.trim().toLowerCase() === label.toLowerCase() &&
              c.due_date === parsedDue
          );
          if (dup) {
            isDuplicate = true;
            matchedExistingId = dup.id;
            pushErr('label', 'duplicate', 'DUPLICATE_CHARGE', 'Échéance similaire déjà enregistrée pour cet élève.', label);
          }
        }
      }

      const hasFatalError = rowErrors.some((e) => e.severity === 'error');
      const status: ValidatedImportRow['status'] = hasFatalError
        ? 'error'
        : isDuplicate
        ? 'duplicate'
        : 'valid';

      if (status === 'error') errorRows++;
      else if (status === 'duplicate') duplicateRows++;
      else validRows++;

      allErrors.push(...rowErrors);
      validatedRows.push({
        rowNumber: rawRow.rowNumber,
        raw: rawRow.values,
        normalized,
        status,
        matchedExistingId,
        matchedExistingSummary,
        duplicateMatchType,
        requiresReview,
        errors: rowErrors,
      });
    }

    return {
      totalRows: params.rawRows.length,
      validRows,
      errorRows,
      duplicateRows,
      ignoredRowsCount,
      mappingErrors,
      rows: validatedRows,
      errors: allErrors,
    };
  }

  private persistValidatedRow(
    ctx: SchoolActorContext,
    entityType: ImportEntityType,
    academicYearId: string | null,
    row: ValidatedImportRow,
    duplicateStrategy: 'skip' | 'update' | 'create',
    nowIso: string
  ): 'created' | 'updated' | 'skipped' {
    const n = row.normalized;

    if (entityType === 'students') {
      if (row.status === 'duplicate' && row.matchedExistingId && duplicateStrategy !== 'create') {
        if (duplicateStrategy === 'skip') return 'skipped';
        this.db
          .prepare(
            `UPDATE students SET first_name = ?, last_name = ?, birth_date = COALESCE(?, birth_date),
             gender = COALESCE(?, gender), internal_number = COALESCE(?, internal_number), updated_at = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(
            normalizeText(n.firstName, 80),
            normalizeText(n.lastName, 80),
            n.birthDate || null,
            n.gender || null,
            normalizeText(n.internalNumber, 60) || null,
            nowIso,
            row.matchedExistingId,
            ctx.tenantId
          );

        if (n._resolvedClassId && academicYearId) {
          const existingEnr = this.db
            .prepare(
              `SELECT id FROM enrollments WHERE tenant_id = ? AND student_id = ? AND academic_year_id = ? AND status != 'annulee' LIMIT 1`
            )
            .get(ctx.tenantId, row.matchedExistingId, academicYearId) as { id: string } | undefined;
          if (existingEnr) {
            this.db
              .prepare(`UPDATE enrollments SET class_id = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
              .run(n._resolvedClassId, nowIso, existingEnr.id, ctx.tenantId);
          } else {
            this.db
              .prepare(
                `INSERT INTO enrollments (id, tenant_id, student_id, academic_year_id, class_id, enrollment_type, status, enrolled_at, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, 'new', 'confirmee', ?, ?, ?)`
              )
              .run(
                generateId('enr'),
                ctx.tenantId,
                row.matchedExistingId,
                academicYearId,
                n._resolvedClassId,
                nowIso.slice(0, 10),
                nowIso,
                nowIso
              );
          }
        }
        return 'updated';
      }

      const studentId = generateId('stu');
      const code =
        normalizeText(n.studentCode, 40) ||
        `STU-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

      // Éviter collision de code généré dans le même lot
      const existingByCode = this.db
        .prepare(`SELECT id FROM students WHERE tenant_id = ? AND student_code = ?`)
        .get(ctx.tenantId, code) as { id: string } | undefined;
      const finalCode = existingByCode ? `${code}-${Math.floor(10 + Math.random() * 89)}` : code;

      this.db
        .prepare(
          `INSERT INTO students (
            id, tenant_id, student_code, internal_number, first_name, last_name,
            birth_date, gender, status, notes_minimal, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', NULL, ?, ?)`
        )
        .run(
          studentId,
          ctx.tenantId,
          finalCode,
          normalizeText(n.internalNumber, 60) || null,
          normalizeText(n.firstName, 80),
          normalizeText(n.lastName, 80),
          n.birthDate || null,
          n.gender || 'N',
          nowIso,
          nowIso
        );

      if (n._resolvedClassId && academicYearId) {
        this.db
          .prepare(
            `INSERT INTO enrollments (
              id, tenant_id, student_id, academic_year_id, class_id,
              enrollment_type, status, enrolled_at, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'new', 'confirmee', ?, 'Importation Excel/CSV', ?, ?)`
          )
          .run(
            generateId('enr'),
            ctx.tenantId,
            studentId,
            academicYearId,
            n._resolvedClassId,
            nowIso.slice(0, 10),
            nowIso,
            nowIso
          );
      }

      if (n.guardianName && (n.guardianPhone || n.guardianEmail)) {
        const gFull = normalizeText(n.guardianName, 120);
        const gRel = normalizeText(n.guardianRelationship, 40) || 'Parent';
        const gPhone = normalizeText(n.guardianPhone, 40) || 'Non renseigné';
        const gEmail = n.guardianEmail ? n.guardianEmail.toLowerCase() : null;
        const profileId = this.schoolEngine.findOrCreateGuardianProfile(
          ctx.tenantId,
          { fullName: gFull, relationship: gRel, phone: gPhone, email: gEmail },
          nowIso
        );
        this.db
          .prepare(
            `INSERT INTO guardians (
              id, tenant_id, student_id, profile_id, full_name, relationship, phone, email,
              is_primary, authorized_pickup, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`
          )
          .run(generateId('grd'), ctx.tenantId, studentId, profileId, gFull, gRel, gPhone, gEmail, nowIso);
      }
      return 'created';
    }

    if (entityType === 'teachers') {
      const attachTeacherClasses = (tid: string) => {
        if (!n._resolvedClassIds) return;
        let ids: string[] = [];
        try {
          ids = JSON.parse(n._resolvedClassIds) as string[];
        } catch {
          return;
        }
        for (const cid of ids) {
          const cls = this.db
            .prepare(`SELECT id, academic_year_id FROM classes WHERE id = ? AND tenant_id = ?`)
            .get(cid, ctx.tenantId) as { id: string; academic_year_id: string } | undefined;
          if (!cls) continue;
          const exists = this.db
            .prepare(`SELECT id FROM class_assignments WHERE tenant_id = ? AND class_id = ? AND teacher_id = ?`)
            .get(ctx.tenantId, cls.id, tid);
          if (!exists) {
            this.db
              .prepare(
                `INSERT INTO class_assignments (id, tenant_id, academic_year_id, class_id, teacher_id, subject_id, is_homeroom, created_at)
                 VALUES (?, ?, ?, ?, ?, NULL, 0, ?)`
              )
              .run(generateId('asg'), ctx.tenantId, cls.academic_year_id, cls.id, tid, nowIso);
          }
        }
      };

      if (row.status === 'duplicate' && row.matchedExistingId && duplicateStrategy !== 'create') {
        if (duplicateStrategy === 'skip') return 'skipped';
        const levels = (n.levels || '')
          .split(/[,;|]/)
          .map((l) => normalizeText(l, 40))
          .filter(Boolean);
        this.db
          .prepare(
            `UPDATE teachers SET first_name = ?, last_name = ?, phone = COALESCE(?, phone),
             specialty = ?, levels_json = ?, updated_at = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(
            normalizeText(n.firstName, 80),
            normalizeText(n.lastName, 80),
            normalizeText(n.phone, 40) || null,
            normalizeText(n.specialty, 80),
            JSON.stringify(levels.length > 0 ? levels : ['Collège']),
            nowIso,
            row.matchedExistingId,
            ctx.tenantId
          );
        attachTeacherClasses(row.matchedExistingId);
        return 'updated';
      }

      const teacherId = generateId('tch');
      const empCode =
        normalizeText(n.employeeCode, 40) ||
        `TCH-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const levels = (n.levels || '')
        .split(/[,;|]/)
        .map((l) => normalizeText(l, 40))
        .filter(Boolean);

      this.db
        .prepare(
          `INSERT INTO teachers (
            id, tenant_id, employee_code, first_name, last_name, email, phone,
            specialty, levels_json, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        )
        .run(
          teacherId,
          ctx.tenantId,
          empCode,
          normalizeText(n.firstName, 80),
          normalizeText(n.lastName, 80),
          n.email.toLowerCase(),
          normalizeText(n.phone, 40) || null,
          normalizeText(n.specialty, 80),
          JSON.stringify(levels.length > 0 ? levels : ['Primaire', 'Collège', 'Lycée']),
          nowIso,
          nowIso
        );
      attachTeacherClasses(teacherId);
      return 'created';
    }

    if (entityType === 'classes') {
      if (row.status === 'duplicate' && row.matchedExistingId) {
        if (duplicateStrategy === 'skip') return 'skipped';
        this.db
          .prepare(
            `UPDATE classes SET level = ?, section_group = COALESCE(?, section_group),
             max_capacity = COALESCE(?, max_capacity), homeroom_teacher_id = COALESCE(?, homeroom_teacher_id), updated_at = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(
            normalizeText(n.level, 40),
            normalizeText(n.sectionGroup, 40) || null,
            n.maxCapacity ? Number(n.maxCapacity) : null,
            n._resolvedTeacherId || null,
            nowIso,
            row.matchedExistingId,
            ctx.tenantId
          );
        return 'updated';
      }

      if (!academicYearId) throw new SaasError(400, 'NO_ACADEMIC_YEAR', 'Année scolaire requise.');
      const clsId = generateId('cls');
      this.db
        .prepare(
          `INSERT INTO classes (
            id, tenant_id, academic_year_id, name, level, section_group,
            max_capacity, homeroom_teacher_id, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        )
        .run(
          clsId,
          ctx.tenantId,
          academicYearId,
          normalizeText(n.name, 60),
          normalizeText(n.level, 40),
          normalizeText(n.sectionGroup, 40) || null,
          Number(n.maxCapacity) || 30,
          n._resolvedTeacherId || null,
          nowIso,
          nowIso
        );
      return 'created';
    }

    if (entityType === 'subjects') {
      if (row.status === 'duplicate' && row.matchedExistingId) {
        if (duplicateStrategy === 'skip') return 'skipped';
        this.db
          .prepare(`UPDATE subjects SET level = ?, code = COALESCE(?, code) WHERE id = ? AND tenant_id = ?`)
          .run(
            normalizeText(n.level, 40),
            normalizeText(n.code, 16).toUpperCase() || null,
            row.matchedExistingId,
            ctx.tenantId
          );
        return 'updated';
      }

      const subName = normalizeText(n.name, 80);
      const code =
        normalizeText(n.code, 16).toUpperCase() ||
        subName
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(0, 6)
          .toUpperCase() ||
        'MAT';
      const subId = generateId('sub');
      const coeff = n.coefficient ? Math.max(0.25, Math.min(20, Number(n.coefficient) || 1)) : 1;
      try {
        this.db
          .prepare(
            `INSERT INTO subjects (id, tenant_id, code, name, level, coefficient, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
          )
          .run(subId, ctx.tenantId, code, subName, normalizeText(n.level, 40), coeff, nowIso, nowIso);
      } catch {
        this.db
          .prepare(
            `INSERT INTO subjects (id, tenant_id, code, name, level, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(subId, ctx.tenantId, code, subName, normalizeText(n.level, 40), nowIso);
      }
      return 'created';
    }

    if (entityType === 'guardians') {
      const studentId = n._resolvedStudentId;
      if (!studentId) throw new SaasError(400, 'STUDENT_NOT_FOUND', 'Élève introuvable.');

      if (row.status === 'duplicate' && row.matchedExistingId) {
        if (duplicateStrategy === 'skip') return 'skipped';
        this.db
          .prepare(
            `UPDATE guardians SET relationship = ?, phone = ?, email = COALESCE(?, email),
             is_primary = ?, authorized_pickup = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(
            normalizeText(n.relationship, 40) || 'Parent',
            normalizeText(n.phone, 40),
            n.email ? n.email.toLowerCase() : null,
            normalizeBoolFlag(n.isPrimary || '', true) ? 1 : 0,
            normalizeBoolFlag(n.authorizedPickup || '', true) ? 1 : 0,
            row.matchedExistingId,
            ctx.tenantId
          );
        return 'updated';
      }

      const gFull = normalizeText(n.fullName, 120);
      const gRel = normalizeText(n.relationship, 40) || 'Parent';
      const gPhone = normalizeText(n.phone, 40);
      const gEmail = n.email ? n.email.toLowerCase() : null;
      const profileId = this.schoolEngine.findOrCreateGuardianProfile(
        ctx.tenantId,
        { fullName: gFull, relationship: gRel, phone: gPhone, email: gEmail },
        nowIso
      );
      this.db
        .prepare(
          `INSERT INTO guardians (
            id, tenant_id, student_id, profile_id, full_name, relationship, phone, email,
            is_primary, authorized_pickup, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('grd'),
          ctx.tenantId,
          studentId,
          profileId,
          gFull,
          gRel,
          gPhone,
          gEmail,
          normalizeBoolFlag(n.isPrimary || '', true) ? 1 : 0,
          normalizeBoolFlag(n.authorizedPickup || '', true) ? 1 : 0,
          nowIso
        );
      return 'created';
    }

    if (entityType === 'assignments') {
      const teacherId = n._resolvedTeacherId;
      const classId = n._resolvedClassId;
      const subjectId = n._resolvedSubjectId || null;
      if (!teacherId || !classId || !academicYearId) {
        throw new SaasError(400, 'VALIDATION_ERROR', 'Enseignant, classe et année scolaire requis.');
      }
      const isHomeroom = normalizeBoolFlag(n.isHomeroom || '', false) ? 1 : 0;
      if (row.status === 'duplicate' && row.matchedExistingId) {
        if (duplicateStrategy === 'skip') return 'skipped';
        this.db
          .prepare(`UPDATE class_assignments SET is_homeroom = ? WHERE id = ? AND tenant_id = ?`)
          .run(isHomeroom, row.matchedExistingId, ctx.tenantId);
        return 'updated';
      }
      this.db
        .prepare(
          `INSERT OR IGNORE INTO class_assignments (id, tenant_id, academic_year_id, class_id, teacher_id, subject_id, is_homeroom, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(generateId('asg'), ctx.tenantId, academicYearId, classId, teacherId, subjectId, isHomeroom, nowIso);
      if (subjectId) {
        try {
          const coeff = (
            this.db.prepare(`SELECT COALESCE(coefficient, 1) AS c FROM subjects WHERE id = ? AND tenant_id = ?`).get(subjectId, ctx.tenantId) as { c: number } | undefined
          )?.c || 1;
          this.db
            .prepare(
              `INSERT INTO subject_assignments (id, tenant_id, academic_year_id, subject_id, class_id, teacher_id, coefficient, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(tenant_id, academic_year_id, subject_id, class_id) DO UPDATE SET
                 teacher_id = excluded.teacher_id, updated_at = excluded.updated_at`
            )
            .run(generateId('sba'), ctx.tenantId, academicYearId, subjectId, classId, teacherId, coeff, nowIso, nowIso);
        } catch {
          // ignore
        }
      }
      if (isHomeroom) {
        this.db
          .prepare(`UPDATE classes SET homeroom_teacher_id = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
          .run(teacherId, nowIso, classId, ctx.tenantId);
      }
      return 'created';
    }

    if (entityType === 'tuition') {
      const studentId = n._resolvedStudentId;
      if (!studentId || !academicYearId) {
        throw new SaasError(400, 'VALIDATION_ERROR', 'Élève et année scolaire requis.');
      }
      const baseAmount = Number(n.baseAmount);
      const discountAmount = Number(n.discountAmount || 0);
      const netAmount = Math.round((baseAmount - discountAmount) * 100) / 100;

      if (row.status === 'duplicate' && row.matchedExistingId) {
        if (duplicateStrategy === 'skip') return 'skipped';
        this.db
          .prepare(
            `UPDATE student_charges SET base_amount = ?, discount_amount = ?, net_amount = ?,
             notes = COALESCE(?, notes), updated_at = ?
             WHERE id = ? AND tenant_id = ? AND paid_amount <= ?`
          )
          .run(
            baseAmount,
            discountAmount,
            netAmount,
            normalizeText(n.notes, 300) || null,
            nowIso,
            row.matchedExistingId,
            ctx.tenantId,
            netAmount
          );
        return 'updated';
      }

      let feeTypeId = n._resolvedFeeTypeId || null;
      if (!feeTypeId && n.feeTypeName) {
        const ftName = normalizeText(n.feeTypeName, 80);
        const existingFt = this.db
          .prepare(`SELECT id FROM fee_types WHERE tenant_id = ? AND lower(name) = lower(?) LIMIT 1`)
          .get(ctx.tenantId, ftName) as { id: string } | undefined;
        if (existingFt) {
          feeTypeId = existingFt.id;
        } else {
          const createdFt = this.schoolEngine.createFeeType(ctx, {
            name: ftName,
            category: 'autre',
            defaultAmount: baseAmount,
          });
          feeTypeId = createdFt.id;
        }
      }

      this.db
        .prepare(
          `INSERT INTO student_charges (
            id, tenant_id, academic_year_id, student_id, fee_type_id, label, due_date,
            base_amount, discount_amount, net_amount, paid_amount, status, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unpaid', ?, ?, ?)`
        )
        .run(
          generateId('chg'),
          ctx.tenantId,
          academicYearId,
          studentId,
          feeTypeId,
          normalizeText(n.label, 120),
          n.dueDate,
          baseAmount,
          discountAmount,
          netAmount,
          normalizeText(n.notes, 300) || 'Importation Excel/CSV',
          nowIso,
          nowIso
        );
      return 'created';
    }

    return 'skipped';
  }

  private replaceJobErrors(
    tenantId: string,
    jobId: string,
    errors: ImportRowErrorItem[],
    nowIso: string
  ) {
    this.db
      .prepare(`DELETE FROM import_errors WHERE tenant_id = ? AND job_id = ?`)
      .run(tenantId, jobId);

    const ins = this.db.prepare(
      `INSERT INTO import_errors (
        id, tenant_id, job_id, row_number, field_name, severity, error_code, message, raw_value, resolved, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    );

    for (const err of errors.slice(0, 1500)) {
      ins.run(
        generateId('imperr'),
        tenantId,
        jobId,
        err.rowNumber,
        err.fieldName,
        err.severity,
        err.errorCode,
        err.message,
        err.rawValue ? err.rawValue.slice(0, 200) : null,
        nowIso
      );
    }
  }

  private listJobErrorsFromDb(tenantId: string, jobId: string): ImportRowErrorItem[] {
    return (
      this.db
        .prepare(
          `SELECT row_number, field_name, severity, error_code, message, raw_value
           FROM import_errors WHERE tenant_id = ? AND job_id = ? ORDER BY row_number ASC`
        )
        .all(tenantId, jobId) as Array<{
        row_number: number;
        field_name: string | null;
        severity: 'error' | 'duplicate' | 'warning';
        error_code: string;
        message: string;
        raw_value: string | null;
      }>
    ).map((r) => ({
      rowNumber: r.row_number,
      fieldName: r.field_name,
      severity: r.severity,
      errorCode: r.error_code,
      message: r.message,
      rawValue: r.raw_value,
    }));
  }

  private loadJobRecord(tenantId: string, jobId: string): ImportJobDbRow {
    const row = this.db
      .prepare(`SELECT * FROM import_jobs WHERE id = ? AND tenant_id = ?`)
      .get(jobId, tenantId) as ImportJobDbRow | undefined;
    if (!row) {
      throw new SaasError(404, 'IMPORT_JOB_NOT_FOUND', 'Tâche d’importation introuvable.');
    }
    return row;
  }

  private getJobSummaryRow(tenantId: string, jobId: string): ImportJobSummary {
    return this.toJobSummary(this.loadJobRecord(tenantId, jobId));
  }

  private toJobSummary(row: ImportJobDbRow): ImportJobSummary {
    return {
      id: row.id,
      entityType: row.entity_type,
      fileName: row.file_name,
      fileFormat: row.file_format,
      fileSizeBytes: row.file_size_bytes,
      academicYearId: row.academic_year_id,
      status: row.status,
      totalRows: row.total_rows,
      validRows: row.valid_rows,
      errorRows: row.error_rows,
      duplicateRows: row.duplicate_rows,
      createdCount: row.created_count,
      updatedCount: row.updated_count,
      skippedCount: row.skipped_count,
      rejectedCount: row.rejected_count,
      createdAt: row.created_at,
      completedAt: row.completed_at,
    };
  }
}

interface ImportJobDbRow {
  id: string;
  tenant_id: string;
  created_by_user_id: string;
  created_by_name: string;
  entity_type: ImportEntityType;
  file_name: string;
  file_format: 'xlsx' | 'csv';
  file_size_bytes: number;
  file_sha256: string;
  academic_year_id: string | null;
  status: string;
  headers_json: string;
  mapping_json: string;
  parsed_rows_json: string;
  validation_summary_json: string;
  total_rows: number;
  valid_rows: number;
  error_rows: number;
  duplicate_rows: number;
  created_count: number;
  updated_count: number;
  skipped_count: number;
  rejected_count: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}
