import type { DatabaseSync } from 'node:sqlite';
import { generateId, isValidEmail, normalizeText } from './crypto.ts';
import type { TransactionalEmailService } from './emailService.ts';
import { SaasError } from './saasEngine.ts';
import {
  sanitizeCsvCell,
  type SchoolActorContext,
  type SchoolEngine,
} from './schoolEngine.ts';

export const FEE_CATEGORIES = [
  'inscription',
  'reinscription',
  'mensualite',
  'transport',
  'cantine',
  'activites',
  'fournitures',
  'autre',
] as const;
export type FeeCategory = (typeof FEE_CATEGORIES)[number];

export const FEE_CATEGORY_LABELS: Record<FeeCategory, string> = {
  inscription: 'Frais d’inscription',
  reinscription: 'Frais de réinscription',
  mensualite: 'Mensualité / Scolarité',
  transport: 'Transport scolaire',
  cantine: 'Cantine',
  activites: 'Activités extrascolaires',
  fournitures: 'Fournitures & manuels',
  autre: 'Autre frais',
};

export const PERIODICITIES = ['unique', 'mensuel', 'trimestriel', 'annuel'] as const;
export const PAYMENT_METHODS = ['especes', 'virement', 'cheque', 'carte'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  especes: 'Espèces',
  virement: 'Virement bancaire',
  cheque: 'Chèque',
  carte: 'Carte bancaire',
};

export const REMINDER_CHANNELS = ['portail_parent', 'email', 'sms_log', 'courrier'] as const;
export type ReminderChannel = (typeof REMINDER_CHANNELS)[number];

export type ComputedChargeStatus =
  | 'upcoming'
  | 'pending'
  | 'partial'
  | 'paid'
  | 'overdue'
  | 'cancelled';

const FRENCH_MONTHS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

function formatMonthLabel(ym: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!match) return ym;
  const year = match[1];
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  return `${FRENCH_MONTHS[monthIdx]} ${year}`;
}

function addDaysUtc(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

function diffDaysUtc(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const a = Date.UTC(fy, (fm || 1) - 1, fd || 1);
  const b = Date.UTC(ty, (tm || 1) - 1, td || 1);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function addMonthsYm(startYm: string, offset: number): { ym: string; year: number; month: number } {
  const [yStr, mStr] = startYm.split('-');
  const baseYear = Number(yStr) || new Date().getUTCFullYear();
  const baseMonth = (Number(mStr) || 1) - 1 + offset;
  const dt = new Date(Date.UTC(baseYear, baseMonth, 1));
  const year = dt.getUTCFullYear();
  const month = dt.getUTCMonth() + 1;
  return {
    ym: `${year}-${String(month).padStart(2, '0')}`,
    year,
    month,
  };
}

function buildDueDateForMonth(year: number, month: number, dueDay: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const clampedDay = Math.max(1, Math.min(lastDay, dueDay));
  return `${year}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function previousMonthYm(ym: string): string {
  return addMonthsYm(ym, -1).ym;
}

export function computeChargeStatus(
  charge: { due_date: string; net_amount: number; paid_amount: number; status: string },
  todayIso: string,
  graceDays = 0
): { computedStatus: ComputedChargeStatus; daysOverdue: number; remainingAmount: number } {
  const remainingAmount = Math.max(
    0,
    Math.round((Number(charge.net_amount) - Number(charge.paid_amount)) * 100) / 100
  );
  if (charge.status === 'cancelled') {
    return { computedStatus: 'cancelled', daysOverdue: 0, remainingAmount: 0 };
  }
  if (charge.status === 'paid' || remainingAmount <= 0.001) {
    return { computedStatus: 'paid', daysOverdue: 0, remainingAmount: 0 };
  }
  const cutoffIso = graceDays > 0 ? addDaysUtc(charge.due_date, graceDays) : charge.due_date;
  if (todayIso > cutoffIso) {
    return {
      computedStatus: 'overdue',
      daysOverdue: Math.max(1, diffDaysUtc(charge.due_date, todayIso)),
      remainingAmount,
    };
  }
  if (Number(charge.paid_amount) > 0) {
    return { computedStatus: 'partial', daysOverdue: 0, remainingAmount };
  }
  if (charge.due_date > todayIso) {
    return { computedStatus: 'upcoming', daysOverdue: 0, remainingAmount };
  }
  return { computedStatus: 'pending', daysOverdue: 0, remainingAmount };
}

export interface FinancialSettingsRecord {
  tenantId: string;
  currency: string;
  receiptPrefix: string;
  defaultDueDay: number;
  graceDaysBeforeOverdue: number;
  allowPartialPayments: boolean;
  defaultSchoolMonths: number;
  lateFeePercent: number;
  receiptFooterNote: string;
  reminderTemplateSubject: string;
  reminderTemplateBody: string;
  enabledPaymentMethods: PaymentMethod[];
  updatedByName: string | null;
  updatedAt: string;
}

export interface FinanceFilterInput {
  academicYearId?: string;
  month?: string;
  classId?: string;
  feeTypeId?: string;
  category?: string;
  status?: string;
  studentId?: string;
  search?: string;
}

interface RawEnrichedChargeRow {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  academic_year_name: string;
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  class_id: string | null;
  class_name: string | null;
  class_level: string | null;
  fee_type_id: string | null;
  fee_category: string | null;
  fee_type_name: string | null;
  label: string;
  due_date: string;
  period_key: string | null;
  schedule_batch_id: string | null;
  base_amount: number;
  discount_amount: number;
  discount_reason: string | null;
  net_amount: number;
  paid_amount: number;
  status: 'unpaid' | 'partial' | 'paid' | 'cancelled';
  notes: string | null;
  postponed_from_date: string | null;
  postponed_reason: string | null;
  reminder_count: number;
  last_reminded_at: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  created_at: string;
  updated_at: string;
}

interface RawEnrichedPaymentRow {
  id: string;
  tenant_id: string;
  charge_id: string;
  student_id: string;
  amount: number;
  payment_method: PaymentMethod;
  payment_date: string;
  reference: string | null;
  notes: string | null;
  recorded_by_user_id: string | null;
  recorded_by_name: string;
  created_at: string;
  receipt_id: string | null;
  receipt_number: string | null;
  issued_at: string | null;
  issued_by_name: string | null;
  charge_label: string;
  academic_year_id: string;
  academic_year_name: string;
  net_amount: number;
  paid_amount: number;
  fee_category: string | null;
  class_id: string | null;
  class_name: string | null;
  student_code: string;
  first_name: string;
  last_name: string;
}

export class FinanceEngine {
  private db: DatabaseSync;
  private schoolEngine: SchoolEngine;
  private emailService: TransactionalEmailService;

  constructor(
    db: DatabaseSync,
    schoolEngine: SchoolEngine,
    emailService: TransactionalEmailService
  ) {
    this.db = db;
    this.schoolEngine = schoolEngine;
    this.emailService = emailService;
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback errors
      }
      throw error;
    }
  }

  private getTodayIso(): string {
    return new Date().toISOString().slice(0, 10);
  }

  // =========================================================================
  // 1. PARAMÈTRES FINANCIERS
  // =========================================================================

  getFinancialSettings(ctx: SchoolActorContext): FinancialSettingsRecord {
    const existing = this.db
      .prepare(`SELECT * FROM financial_settings WHERE tenant_id = ?`)
      .get(ctx.tenantId) as
      | {
          tenant_id: string;
          currency: string;
          receipt_prefix: string;
          default_due_day: number;
          grace_days_before_overdue: number;
          allow_partial_payments: number;
          default_school_months: number;
          late_fee_percent: number;
          receipt_footer_note: string | null;
          reminder_template_subject: string | null;
          reminder_template_body: string | null;
          enabled_payment_methods_json: string;
          updated_by_name: string | null;
          updated_at: string;
        }
      | undefined;

    const schoolSettings = this.schoolEngine.getSettings(ctx);
    const schoolCurrency = schoolSettings.currency || 'MAD';

    if (!existing) {
      const nowIso = new Date().toISOString();
      const defaultSubject = 'Rappel de règlement des frais scolaires — {{student_name}}';
      const defaultBody =
        'Bonjour {{guardian_name}},\n\nSauf règlement récent de votre part, un solde de {{amount_due}} {{currency}} reste dû pour la scolarité de {{student_name}} ({{class_name}}).\n\nMerci de contacter le secrétariat de {{school_name}} pour régularisation.\n\nCordialement,\nLa Direction';
      this.db
        .prepare(
          `INSERT INTO financial_settings (
            tenant_id, currency, receipt_prefix, default_due_day, grace_days_before_overdue,
            allow_partial_payments, default_school_months, late_fee_percent, receipt_footer_note,
            reminder_template_subject, reminder_template_body, enabled_payment_methods_json,
            updated_by_name, updated_at
          ) VALUES (?, ?, 'REC', 5, 0, 1, 10, 0, ?, ?, ?, ?, NULL, ?)`
        )
        .run(
          ctx.tenantId,
          schoolCurrency,
          'Reçu officiel généré par le service financier de l’établissement.',
          defaultSubject,
          defaultBody,
          JSON.stringify(PAYMENT_METHODS),
          nowIso
        );

      return {
        tenantId: ctx.tenantId,
        currency: schoolCurrency,
        receiptPrefix: 'REC',
        defaultDueDay: 5,
        graceDaysBeforeOverdue: 0,
        allowPartialPayments: true,
        defaultSchoolMonths: 10,
        lateFeePercent: 0,
        receiptFooterNote: 'Reçu officiel généré par le service financier de l’établissement.',
        reminderTemplateSubject: defaultSubject,
        reminderTemplateBody: defaultBody,
        enabledPaymentMethods: [...PAYMENT_METHODS],
        updatedByName: null,
        updatedAt: nowIso,
      };
    }

    let methods: PaymentMethod[] = [...PAYMENT_METHODS];
    try {
      const parsed = JSON.parse(existing.enabled_payment_methods_json || '[]') as string[];
      const valid = parsed.filter((m): m is PaymentMethod =>
        (PAYMENT_METHODS as readonly string[]).includes(m)
      );
      if (valid.length > 0) methods = valid;
    } catch {
      methods = [...PAYMENT_METHODS];
    }

    return {
      tenantId: existing.tenant_id,
      currency: schoolCurrency || existing.currency || 'MAD',
      receiptPrefix: existing.receipt_prefix || 'REC',
      defaultDueDay: existing.default_due_day || 5,
      graceDaysBeforeOverdue: Math.max(0, existing.grace_days_before_overdue || 0),
      allowPartialPayments: Boolean(existing.allow_partial_payments),
      defaultSchoolMonths: existing.default_school_months || 10,
      lateFeePercent: Number(existing.late_fee_percent) || 0,
      receiptFooterNote:
        existing.receipt_footer_note ||
        'Reçu officiel généré par le service financier de l’établissement.',
      reminderTemplateSubject:
        existing.reminder_template_subject ||
        'Rappel de règlement des frais scolaires — {{student_name}}',
      reminderTemplateBody:
        existing.reminder_template_body ||
        'Bonjour {{guardian_name}},\n\nSauf règlement récent de votre part, un solde de {{amount_due}} {{currency}} reste dû pour la scolarité de {{student_name}} ({{class_name}}).\n\nCordialement,\nLa Direction',
      enabledPaymentMethods: methods,
      updatedByName: existing.updated_by_name,
      updatedAt: existing.updated_at,
    };
  }

  updateFinancialSettings(
    ctx: SchoolActorContext,
    input: {
      currency?: string;
      receiptPrefix?: string;
      defaultDueDay?: number;
      graceDaysBeforeOverdue?: number;
      allowPartialPayments?: boolean;
      defaultSchoolMonths?: number;
      lateFeePercent?: number;
      receiptFooterNote?: string;
      reminderTemplateSubject?: string;
      reminderTemplateBody?: string;
      enabledPaymentMethods?: string[];
    }
  ): FinancialSettingsRecord {
    if (ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'Seule la Direction peut modifier les paramètres financiers de l’établissement.'
      );
    }

    const current = this.getFinancialSettings(ctx);
    const currency =
      input.currency !== undefined
        ? normalizeText(input.currency, 8).toUpperCase() || current.currency
        : current.currency;
    if (currency.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Code devise invalide (ex: MAD, EUR, XOF).');
    }

    const receiptPrefixRaw =
      input.receiptPrefix !== undefined
        ? normalizeText(input.receiptPrefix, 8)
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '')
        : current.receiptPrefix;
    const receiptPrefix = receiptPrefixRaw.length >= 2 ? receiptPrefixRaw : current.receiptPrefix;

    const defaultDueDay =
      input.defaultDueDay !== undefined
        ? Math.max(1, Math.min(28, Math.round(Number(input.defaultDueDay) || 5)))
        : current.defaultDueDay;
    const graceDaysBeforeOverdue =
      input.graceDaysBeforeOverdue !== undefined
        ? Math.max(0, Math.min(60, Math.round(Number(input.graceDaysBeforeOverdue) || 0)))
        : current.graceDaysBeforeOverdue;
    const allowPartialPayments =
      input.allowPartialPayments !== undefined
        ? Boolean(input.allowPartialPayments)
        : current.allowPartialPayments;
    const defaultSchoolMonths =
      input.defaultSchoolMonths !== undefined
        ? Math.max(1, Math.min(12, Math.round(Number(input.defaultSchoolMonths) || 10)))
        : current.defaultSchoolMonths;
    const lateFeePercent =
      input.lateFeePercent !== undefined
        ? Math.max(0, Math.min(50, Math.round((Number(input.lateFeePercent) || 0) * 100) / 100))
        : current.lateFeePercent;

    const receiptFooterNote =
      input.receiptFooterNote !== undefined
        ? normalizeText(input.receiptFooterNote, 300)
        : current.receiptFooterNote;
    const reminderTemplateSubject =
      input.reminderTemplateSubject !== undefined
        ? normalizeText(input.reminderTemplateSubject, 160) || current.reminderTemplateSubject
        : current.reminderTemplateSubject;
    const reminderTemplateBody =
      input.reminderTemplateBody !== undefined
        ? String(input.reminderTemplateBody || '').trim().slice(0, 1500) ||
          current.reminderTemplateBody
        : current.reminderTemplateBody;

    let enabledPaymentMethods = current.enabledPaymentMethods;
    if (Array.isArray(input.enabledPaymentMethods)) {
      const filtered = input.enabledPaymentMethods.filter((m): m is PaymentMethod =>
        (PAYMENT_METHODS as readonly string[]).includes(m)
      );
      if (filtered.length === 0) {
        throw new SaasError(
          400,
          'VALIDATION_ERROR',
          'Au moins un mode de règlement doit rester activé.'
        );
      }
      enabledPaymentMethods = Array.from(new Set(filtered));
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO financial_settings (
            tenant_id, currency, receipt_prefix, default_due_day, grace_days_before_overdue,
            allow_partial_payments, default_school_months, late_fee_percent, receipt_footer_note,
            reminder_template_subject, reminder_template_body, enabled_payment_methods_json,
            updated_by_name, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id) DO UPDATE SET
            currency = excluded.currency,
            receipt_prefix = excluded.receipt_prefix,
            default_due_day = excluded.default_due_day,
            grace_days_before_overdue = excluded.grace_days_before_overdue,
            allow_partial_payments = excluded.allow_partial_payments,
            default_school_months = excluded.default_school_months,
            late_fee_percent = excluded.late_fee_percent,
            receipt_footer_note = excluded.receipt_footer_note,
            reminder_template_subject = excluded.reminder_template_subject,
            reminder_template_body = excluded.reminder_template_body,
            enabled_payment_methods_json = excluded.enabled_payment_methods_json,
            updated_by_name = excluded.updated_by_name,
            updated_at = excluded.updated_at`
        )
        .run(
          ctx.tenantId,
          currency,
          receiptPrefix,
          defaultDueDay,
          graceDaysBeforeOverdue,
          allowPartialPayments ? 1 : 0,
          defaultSchoolMonths,
          lateFeePercent,
          receiptFooterNote || null,
          reminderTemplateSubject,
          reminderTemplateBody,
          JSON.stringify(enabledPaymentMethods),
          ctx.fullName,
          nowIso
        );

      this.schoolEngine.recordAudit(
        ctx,
        'financial_settings',
        ctx.tenantId,
        'FINANCE_SETTINGS_UPDATED',
        `Paramètres financiers mis à jour (devise: ${currency}, préfixe reçus: ${receiptPrefix}, paiement partiel: ${
          allowPartialPayments ? 'oui' : 'non'
        })`
      );
    });

    if (currency !== current.currency) {
      this.schoolEngine.updateSettings(ctx, { currency });
    }

    return this.getFinancialSettings(ctx);
  }

  // =========================================================================
  // 2. TYPES DE FRAIS SCOLAIRES (8 CATÉGORIES)
  // =========================================================================

  listFeeTypesEnriched(ctx: SchoolActorContext) {
    return this.db
      .prepare(
        `SELECT ft.*, c.name AS target_class_name
         FROM fee_types ft
         LEFT JOIN classes c ON c.id = ft.target_class_id AND c.tenant_id = ft.tenant_id
         WHERE ft.tenant_id = ?
         ORDER BY ft.enabled DESC, ft.category ASC, ft.name ASC`
      )
      .all(ctx.tenantId);
  }

  updateFeeType(
    ctx: SchoolActorContext,
    feeTypeId: string,
    input: {
      name?: string;
      category?: string;
      defaultAmount?: number;
      periodicity?: string;
      targetLevel?: string | null;
      targetClassId?: string | null;
      description?: string | null;
      enabled?: boolean;
    }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM fee_types WHERE id = ? AND tenant_id = ?`)
      .get(feeTypeId, ctx.tenantId) as
      | {
          id: string;
          name: string;
          category: string;
          default_amount: number;
          periodicity: string;
          target_level: string | null;
          target_class_id: string | null;
          description: string | null;
          enabled: number;
        }
      | undefined;

    if (!existing) {
      throw new SaasError(404, 'FEE_TYPE_NOT_FOUND', 'Type de frais introuvable.');
    }

    const nextName =
      input.name !== undefined ? normalizeText(input.name, 80) : existing.name;
    if (nextName.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Libellé du frais requis.');
    }

    const nextCategory =
      input.category !== undefined && (FEE_CATEGORIES as readonly string[]).includes(input.category)
        ? input.category
        : existing.category;

    const nextAmount =
      input.defaultAmount !== undefined
        ? Math.round(Number(input.defaultAmount) * 100) / 100
        : existing.default_amount;
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Le montant par défaut doit être positif.');
    }

    const nextPeriodicity =
      input.periodicity !== undefined &&
      (PERIODICITIES as readonly string[]).includes(input.periodicity)
        ? input.periodicity
        : existing.periodicity || 'unique';

    const nextTargetLevel =
      input.targetLevel !== undefined
        ? normalizeText(input.targetLevel, 50) || null
        : existing.target_level;

    let nextTargetClassId = existing.target_class_id;
    if (input.targetClassId !== undefined) {
      const trimmed = input.targetClassId ? String(input.targetClassId).trim() : '';
      if (!trimmed) {
        nextTargetClassId = null;
      } else {
        const cls = this.db
          .prepare(`SELECT id FROM classes WHERE id = ? AND tenant_id = ?`)
          .get(trimmed, ctx.tenantId);
        if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe cible introuvable.');
        nextTargetClassId = trimmed;
      }
    }

    const nextDescription =
      input.description !== undefined
        ? normalizeText(input.description, 240) || null
        : existing.description;

    const nextEnabled =
      input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing.enabled;

    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE fee_types
         SET name = ?, category = ?, default_amount = ?, periodicity = ?,
             target_level = ?, target_class_id = ?, description = ?, enabled = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .run(
        nextName,
        nextCategory,
        nextAmount,
        nextPeriodicity,
        nextTargetLevel,
        nextTargetClassId,
        nextDescription,
        nextEnabled,
        nowIso,
        feeTypeId,
        ctx.tenantId
      );

    this.schoolEngine.recordAudit(
      ctx,
      'fee_type',
      feeTypeId,
      'FEE_TYPE_UPDATED',
      `Type de frais « ${nextName} » mis à jour (${nextAmount}, actif: ${nextEnabled ? 'oui' : 'non'})`
    );

    return { ok: true };
  }

  // =========================================================================
  // 3. LECTURE ENRICHIE DES ÉCHÉANCES & SOLDE DÉBITEURS
  // =========================================================================

  private queryRawCharges(ctx: SchoolActorContext, filters: FinanceFilterInput): RawEnrichedChargeRow[] {
    const where: string[] = [`sc.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (filters.academicYearId && filters.academicYearId !== 'all') {
      where.push(`sc.academic_year_id = ?`);
      params.push(filters.academicYearId);
    }
    if (filters.studentId && filters.studentId !== 'all') {
      where.push(`sc.student_id = ?`);
      params.push(filters.studentId);
    }
    if (filters.feeTypeId && filters.feeTypeId !== 'all') {
      where.push(`sc.fee_type_id = ?`);
      params.push(filters.feeTypeId);
    }
    if (filters.month && filters.month !== 'all' && /^\d{4}-\d{2}$/.test(filters.month)) {
      where.push(`(sc.period_key = ? OR substr(sc.due_date, 1, 7) = ?)`);
      params.push(filters.month, filters.month);
    }

    return this.db
      .prepare(
        `SELECT sc.*,
                ay.name AS academic_year_name,
                s.student_code, s.first_name, s.last_name,
                COALESCE(
                  sc.class_id,
                  (SELECT e.class_id
                   FROM enrollments e
                   WHERE e.tenant_id = sc.tenant_id
                     AND e.student_id = sc.student_id
                     AND e.academic_year_id = sc.academic_year_id
                     AND e.status != 'annulee'
                   ORDER BY e.updated_at DESC LIMIT 1)
                ) AS resolved_class_id,
                cls.name AS class_name,
                cls.level AS class_level,
                ft.category AS fee_category,
                ft.name AS fee_type_name,
                (SELECT g.full_name FROM guardians g WHERE g.tenant_id = sc.tenant_id AND g.student_id = sc.student_id ORDER BY g.is_primary DESC, g.created_at ASC LIMIT 1) AS guardian_name,
                (SELECT g.phone FROM guardians g WHERE g.tenant_id = sc.tenant_id AND g.student_id = sc.student_id ORDER BY g.is_primary DESC, g.created_at ASC LIMIT 1) AS guardian_phone,
                (SELECT g.email FROM guardians g WHERE g.tenant_id = sc.tenant_id AND g.student_id = sc.student_id ORDER BY g.is_primary DESC, g.created_at ASC LIMIT 1) AS guardian_email
         FROM student_charges sc
         JOIN students s ON s.id = sc.student_id
         JOIN academic_years ay ON ay.id = sc.academic_year_id
         LEFT JOIN classes cls ON cls.id = COALESCE(
                  sc.class_id,
                  (SELECT e.class_id
                   FROM enrollments e
                   WHERE e.tenant_id = sc.tenant_id
                     AND e.student_id = sc.student_id
                     AND e.academic_year_id = sc.academic_year_id
                     AND e.status != 'annulee'
                   ORDER BY e.updated_at DESC LIMIT 1)
                )
         LEFT JOIN fee_types ft ON ft.id = sc.fee_type_id
         WHERE ${where.join(' AND ')}
         ORDER BY sc.due_date ASC, s.last_name ASC, s.first_name ASC`
      )
      .all(...params)
      .map((row) => {
        const r = row as unknown as RawEnrichedChargeRow & { resolved_class_id?: string | null };
        return {
          ...r,
          class_id: r.resolved_class_id ?? r.class_id ?? null,
        };
      });
  }

  listChargesEnriched(ctx: SchoolActorContext, filters: FinanceFilterInput = {}) {
    const settings = this.getFinancialSettings(ctx);
    const todayIso = this.getTodayIso();
    const raw = this.queryRawCharges(ctx, filters);

    const searchNorm = (filters.search || '').trim().toLowerCase();

    const enriched = raw
      .map((r) => {
        const { computedStatus, daysOverdue, remainingAmount } = computeChargeStatus(
          r,
          todayIso,
          settings.graceDaysBeforeOverdue
        );
        return {
          ...r,
          computed_status: computedStatus,
          days_overdue: daysOverdue,
          remaining_amount: remainingAmount,
          category_label:
            FEE_CATEGORY_LABELS[(r.fee_category as FeeCategory) || 'autre'] || 'Autre frais',
        };
      })
      .filter((item) => {
        if (filters.classId && filters.classId !== 'all' && item.class_id !== filters.classId) {
          return false;
        }
        if (filters.category && filters.category !== 'all') {
          const cat = item.fee_category || 'autre';
          if (cat !== filters.category) return false;
        }
        if (filters.status && filters.status !== 'all') {
          if (filters.status === 'unpaid_or_partial') {
            if (!['upcoming', 'pending', 'partial', 'overdue'].includes(item.computed_status)) {
              return false;
            }
          } else if (filters.status === 'unpaid') {
            if (!['upcoming', 'pending', 'overdue'].includes(item.computed_status)) {
              return false;
            }
          } else if (item.computed_status !== filters.status) {
            return false;
          }
        }
        if (searchNorm) {
          const hay = [
            item.first_name,
            item.last_name,
            item.student_code,
            item.label,
            item.class_name || '',
            item.guardian_name || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchNorm)) return false;
        }
        return true;
      });

    // Regroupement par élève débiteur
    const debtorMap = new Map<
      string,
      {
        studentId: string;
        studentCode: string;
        firstName: string;
        lastName: string;
        classId: string | null;
        className: string | null;
        guardianName: string | null;
        guardianPhone: string | null;
        guardianEmail: string | null;
        totalBilled: number;
        totalPaid: number;
        totalRemaining: number;
        overdueAmount: number;
        openChargesCount: number;
        overdueChargesCount: number;
        maxDaysOverdue: number;
        lastRemindedAt: string | null;
        chargeIds: string[];
      }
    >();

    for (const item of enriched) {
      if (item.computed_status === 'cancelled' || item.remaining_amount <= 0) continue;
      const existing = debtorMap.get(item.student_id) || {
        studentId: item.student_id,
        studentCode: item.student_code,
        firstName: item.first_name,
        lastName: item.last_name,
        classId: item.class_id,
        className: item.class_name,
        guardianName: item.guardian_name,
        guardianPhone: item.guardian_phone,
        guardianEmail: item.guardian_email,
        totalBilled: 0,
        totalPaid: 0,
        totalRemaining: 0,
        overdueAmount: 0,
        openChargesCount: 0,
        overdueChargesCount: 0,
        maxDaysOverdue: 0,
        lastRemindedAt: item.last_reminded_at,
        chargeIds: [],
      };
      existing.totalBilled = Math.round((existing.totalBilled + item.net_amount) * 100) / 100;
      existing.totalPaid = Math.round((existing.totalPaid + item.paid_amount) * 100) / 100;
      existing.totalRemaining =
        Math.round((existing.totalRemaining + item.remaining_amount) * 100) / 100;
      existing.openChargesCount += 1;
      existing.chargeIds.push(item.id);
      if (item.computed_status === 'overdue') {
        existing.overdueAmount =
          Math.round((existing.overdueAmount + item.remaining_amount) * 100) / 100;
        existing.overdueChargesCount += 1;
        existing.maxDaysOverdue = Math.max(existing.maxDaysOverdue, item.days_overdue);
      }
      if (
        item.last_reminded_at &&
        (!existing.lastRemindedAt || item.last_reminded_at > existing.lastRemindedAt)
      ) {
        existing.lastRemindedAt = item.last_reminded_at;
      }
      debtorMap.set(item.student_id, existing);
    }

    const debtorStudents = Array.from(debtorMap.values()).sort(
      (a, b) => b.overdueAmount - a.overdueAmount || b.totalRemaining - a.totalRemaining
    );

    const payments = this.listPaymentsAndReceipts(ctx, filters);

    return {
      charges: enriched,
      debtorStudents,
      recentPayments: payments.items,
      settings,
    };
  }

  // =========================================================================
  // 4. GÉNÉRATEUR AUTOMATIQUE D'ÉCHÉANCIER MENSUEL (ANTI-DOUBLONS)
  // =========================================================================

  generateMonthlySchedule(
    ctx: SchoolActorContext,
    input: {
      academicYearId: string;
      targetMode: 'student' | 'class' | 'level';
      studentId?: string;
      classId?: string;
      level?: string;
      feeTypeId?: string | null;
      labelPrefix?: string;
      startMonth: string; // YYYY-MM
      monthsCount: number; // 1..12
      dueDay?: number; // 1..28
      baseAmount: number;
      discountAmount?: number;
      discountReason?: string;
      notes?: string;
    }
  ) {
    const ay = this.db
      .prepare(`SELECT id, name, status FROM academic_years WHERE id = ? AND tenant_id = ?`)
      .get(input.academicYearId, ctx.tenantId) as
      | { id: string; name: string; status: string }
      | undefined;
    if (!ay) throw new SaasError(404, 'YEAR_NOT_FOUND', 'Année scolaire introuvable.');
    if (ay.status === 'archived') {
      throw new SaasError(
        409,
        'YEAR_ARCHIVED',
        `L’année scolaire « ${ay.name} » est clôturée et ne peut plus être modifiée.`
      );
    }

    if (!/^\d{4}-\d{2}$/.test(String(input.startMonth || ''))) {
      throw new SaasError(
        400,
        'INVALID_START_MONTH',
        'Mois de départ invalide (format AAAA-MM requis).'
      );
    }

    const monthsCount = Math.max(1, Math.min(12, Math.round(Number(input.monthsCount) || 1)));
    const settings = this.getFinancialSettings(ctx);
    const dueDay = Math.max(
      1,
      Math.min(28, Math.round(Number(input.dueDay) || settings.defaultDueDay || 5))
    );

    let feeType: { id: string; name: string; default_amount: number } | undefined;
    if (input.feeTypeId) {
      feeType = this.db
        .prepare(`SELECT id, name, default_amount FROM fee_types WHERE id = ? AND tenant_id = ?`)
        .get(input.feeTypeId, ctx.tenantId) as
        | { id: string; name: string; default_amount: number }
        | undefined;
      if (!feeType) throw new SaasError(404, 'FEE_TYPE_NOT_FOUND', 'Modèle de frais introuvable.');
    }

    const labelPrefix = normalizeText(input.labelPrefix || feeType?.name || 'Mensualité', 80);
    const baseAmount = Math.round((Number(input.baseAmount) || feeType?.default_amount || 0) * 100) / 100;
    const discountAmount = Math.max(
      0,
      Math.round((Number(input.discountAmount) || 0) * 100) / 100
    );
    const discountReason = normalizeText(input.discountReason, 160) || null;

    if (labelPrefix.length < 2 || baseAmount <= 0) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Libellé de frais et montant mensuel positif requis.'
      );
    }
    if (discountAmount > baseAmount) {
      throw new SaasError(
        400,
        'INVALID_DISCOUNT',
        'La remise ne peut pas dépasser le montant de base.'
      );
    }
    if (discountAmount > 0 && !['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(
        403,
        'FORBIDDEN_DISCOUNT',
        'Seuls Direction et Administration peuvent accorder une remise.'
      );
    }

    // Résolution des élèves cibles + leur classe pour l'année scolaire
    let targets: Array<{ studentId: string; classId: string | null }> = [];
    if (input.targetMode === 'student') {
      if (!input.studentId) {
        throw new SaasError(400, 'TARGET_REQUIRED', 'Veuillez sélectionner un élève.');
      }
      const stu = this.db
        .prepare(`SELECT id FROM students WHERE id = ? AND tenant_id = ?`)
        .get(input.studentId, ctx.tenantId) as { id: string } | undefined;
      if (!stu) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');
      const enr = this.db
        .prepare(
          `SELECT class_id FROM enrollments
           WHERE tenant_id = ? AND student_id = ? AND academic_year_id = ? AND status != 'annulee'
           ORDER BY updated_at DESC LIMIT 1`
        )
        .get(ctx.tenantId, stu.id, input.academicYearId) as { class_id?: string } | undefined;
      targets = [{ studentId: stu.id, classId: enr?.class_id || null }];
    } else if (input.targetMode === 'class') {
      if (!input.classId) {
        throw new SaasError(400, 'TARGET_REQUIRED', 'Veuillez sélectionner une classe.');
      }
      const rows = this.db
        .prepare(
          `SELECT DISTINCT e.student_id, e.class_id
           FROM enrollments e
           WHERE e.tenant_id = ? AND e.class_id = ? AND e.academic_year_id = ? AND e.status = 'confirmee'`
        )
        .all(ctx.tenantId, input.classId, input.academicYearId) as Array<{
        student_id: string;
        class_id: string;
      }>;
      if (rows.length === 0) {
        throw new SaasError(
          400,
          'EMPTY_CLASS',
          'Aucun élève confirmé dans cette classe pour cette année scolaire.'
        );
      }
      targets = rows.map((r) => ({ studentId: r.student_id, classId: r.class_id }));
    } else if (input.targetMode === 'level') {
      const level = normalizeText(input.level, 60);
      if (!level) {
        throw new SaasError(400, 'TARGET_REQUIRED', 'Veuillez sélectionner un niveau scolaire.');
      }
      const rows = this.db
        .prepare(
          `SELECT DISTINCT e.student_id, e.class_id
           FROM enrollments e
           JOIN classes c ON c.id = e.class_id
           WHERE e.tenant_id = ? AND e.academic_year_id = ? AND c.level = ? AND e.status = 'confirmee'`
        )
        .all(ctx.tenantId, input.academicYearId, level) as Array<{
        student_id: string;
        class_id: string;
      }>;
      if (rows.length === 0) {
        throw new SaasError(
          400,
          'EMPTY_LEVEL',
          `Aucun élève inscrit en niveau « ${level} » pour cette année scolaire.`
        );
      }
      targets = rows.map((r) => ({ studentId: r.student_id, classId: r.class_id }));
    } else {
      throw new SaasError(400, 'INVALID_TARGET_MODE', 'Mode de ciblage invalide.');
    }

    const netAmount = Math.round((baseAmount - discountAmount) * 100) / 100;
    const initialStatus = netAmount === 0 ? 'paid' : 'unpaid';
    const batchId = generateId('sched');
    const nowIso = new Date().toISOString();
    const notes = normalizeText(input.notes, 300) || null;

    const createdIds: string[] = [];
    let skippedDuplicatesCount = 0;

    this.runInTransaction(() => {
      const checkDupByFeeType = this.db.prepare(
        `SELECT id FROM student_charges
         WHERE tenant_id = ? AND academic_year_id = ? AND student_id = ?
           AND period_key = ? AND fee_type_id = ? AND status != 'cancelled'
         LIMIT 1`
      );
      const checkDupByLabel = this.db.prepare(
        `SELECT id FROM student_charges
         WHERE tenant_id = ? AND academic_year_id = ? AND student_id = ?
           AND period_key = ? AND lower(label) = lower(?) AND status != 'cancelled'
         LIMIT 1`
      );
      const ins = this.db.prepare(
        `INSERT INTO student_charges (
          id, tenant_id, academic_year_id, student_id, class_id, fee_type_id,
          label, due_date, schedule_batch_id, period_key,
          base_amount, discount_amount, discount_reason, net_amount, paid_amount,
          status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
      );
      const insHistory = this.db.prepare(
        `INSERT INTO financial_charge_history (
          id, tenant_id, charge_id, action, details, new_due_date, new_net_amount,
          actor_user_id, actor_name, created_at
        ) VALUES (?, ?, ?, 'created', ?, ?, ?, ?, ?, ?)`
      );

      for (let m = 0; m < monthsCount; m++) {
        const { ym, year, month } = addMonthsYm(input.startMonth, m);
        const dueDate = buildDueDateForMonth(year, month, dueDay);
        const monthLabel = formatMonthLabel(ym);
        const fullLabel = normalizeText(`${labelPrefix} — ${monthLabel}`, 120);

        for (const target of targets) {
          const dup = feeType?.id
            ? checkDupByFeeType.get(
                ctx.tenantId,
                input.academicYearId,
                target.studentId,
                ym,
                feeType.id
              )
            : checkDupByLabel.get(
                ctx.tenantId,
                input.academicYearId,
                target.studentId,
                ym,
                fullLabel
              );

          if (dup) {
            skippedDuplicatesCount += 1;
            continue;
          }

          const chargeId = generateId('chg');
          ins.run(
            chargeId,
            ctx.tenantId,
            input.academicYearId,
            target.studentId,
            target.classId,
            feeType?.id || null,
            fullLabel,
            dueDate,
            batchId,
            ym,
            baseAmount,
            discountAmount,
            discountReason,
            netAmount,
            initialStatus,
            notes,
            nowIso,
            nowIso
          );
          insHistory.run(
            generateId('fhist'),
            ctx.tenantId,
            chargeId,
            `Échéancier automatique (${monthLabel}) généré — Net : ${netAmount}`,
            dueDate,
            netAmount,
            ctx.userId,
            ctx.fullName,
            nowIso
          );
          createdIds.push(chargeId);
        }
      }

      if (createdIds.length > 0) {
        this.schoolEngine.recordAudit(
          ctx,
          'student_charge',
          batchId,
          'FINANCE_SCHEDULE_GENERATED',
          `Échéancier « ${labelPrefix} » généré : ${createdIds.length} échéance(s) créée(s), ${skippedDuplicatesCount} doublon(s) évité(s)`
        );
      }
    });

    return {
      batchId,
      createdCount: createdIds.length,
      skippedDuplicatesCount,
      createdIds,
      targetStudentsCount: targets.length,
    };
  }

  // =========================================================================
  // 5. MODIFICATION, REMISE, REPORT D'ÉCHÉANCE & HISTORIQUE
  // =========================================================================

  editOrPostponeCharge(
    ctx: SchoolActorContext,
    chargeId: string,
    input: {
      label?: string;
      baseAmount?: number;
      discountAmount?: number;
      discountReason?: string | null;
      dueDate?: string;
      postponedReason?: string | null;
      notes?: string | null;
      status?: 'cancelled';
    }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM student_charges WHERE id = ? AND tenant_id = ?`)
      .get(chargeId, ctx.tenantId) as
      | {
          id: string;
          label: string;
          due_date: string;
          base_amount: number;
          discount_amount: number;
          discount_reason: string | null;
          net_amount: number;
          paid_amount: number;
          status: string;
          notes: string | null;
          postponed_from_date: string | null;
          postponed_reason: string | null;
        }
      | undefined;

    if (!existing) {
      throw new SaasError(404, 'CHARGE_NOT_FOUND', 'Échéance introuvable.');
    }

    const nowIso = new Date().toISOString();

    if (input.status === 'cancelled') {
      if (existing.paid_amount > 0) {
        throw new SaasError(
          409,
          'CANNOT_CANCEL_PAID',
          'Impossible d’annuler une échéance ayant déjà reçu un paiement.'
        );
      }
      this.runInTransaction(() => {
        this.db
          .prepare(
            `UPDATE student_charges SET status = 'cancelled', updated_at = ? WHERE id = ? AND tenant_id = ?`
          )
          .run(nowIso, chargeId, ctx.tenantId);

        this.db
          .prepare(
            `INSERT INTO financial_charge_history (
              id, tenant_id, charge_id, action, details, previous_due_date, new_due_date,
              previous_net_amount, new_net_amount, actor_user_id, actor_name, created_at
            ) VALUES (?, ?, ?, 'cancelled', ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            generateId('fhist'),
            ctx.tenantId,
            chargeId,
            `Échéance « ${existing.label} » annulée${
              input.notes ? ` (${normalizeText(input.notes, 160)})` : ''
            }`,
            existing.due_date,
            existing.due_date,
            existing.net_amount,
            0,
            ctx.userId,
            ctx.fullName,
            nowIso
          );

        this.schoolEngine.recordAudit(
          ctx,
          'student_charge',
          chargeId,
          'CHARGE_CANCELLED',
          `Échéance « ${existing.label} » annulée`
        );
      });
      return { ok: true, status: 'cancelled' };
    }

    if (existing.status === 'cancelled') {
      throw new SaasError(409, 'CHARGE_CANCELLED', 'Une échéance annulée ne peut plus être modifiée.');
    }

    const nextLabel =
      input.label !== undefined ? normalizeText(input.label, 120) : existing.label;
    if (nextLabel.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Libellé d’échéance requis.');
    }

    let nextBase = existing.base_amount;
    if (input.baseAmount !== undefined) {
      const candidateBase = Math.round(Number(input.baseAmount) * 100) / 100;
      if (!Number.isFinite(candidateBase) || candidateBase <= 0) {
        throw new SaasError(400, 'VALIDATION_ERROR', 'Le montant brut doit être positif.');
      }
      if (candidateBase !== existing.base_amount && existing.paid_amount > 0) {
        throw new SaasError(
          409,
          'BASE_LOCKED_AFTER_PAYMENT',
          'Le montant de base ne peut plus être modifié après un premier encaissement.'
        );
      }
      nextBase = candidateBase;
    }

    const nextDiscount =
      input.discountAmount !== undefined
        ? Math.max(0, Math.round(Number(input.discountAmount) * 100) / 100)
        : existing.discount_amount;
    if (nextDiscount > nextBase) {
      throw new SaasError(400, 'INVALID_DISCOUNT', 'La remise dépasse le montant de base.');
    }
    if (
      nextDiscount !== existing.discount_amount &&
      nextDiscount > 0 &&
      !['direction', 'administration'].includes(ctx.schoolRole)
    ) {
      throw new SaasError(
        403,
        'FORBIDDEN_DISCOUNT',
        'Seuls Direction et Administration peuvent accorder une remise.'
      );
    }

    const nextNet = Math.round((nextBase - nextDiscount) * 100) / 100;
    if (nextNet < existing.paid_amount - 0.001) {
      throw new SaasError(
        409,
        'DISCOUNT_CONFLICT',
        `Le montant net (${nextNet}) ne peut pas être inférieur au montant déjà encaissé (${existing.paid_amount}).`
      );
    }

    let nextDueDate = existing.due_date;
    let postponedFromDate = existing.postponed_from_date;
    let postponedReason = existing.postponed_reason;
    const dueDateChanged =
      input.dueDate !== undefined && input.dueDate.trim() !== '' && input.dueDate !== existing.due_date;

    if (dueDateChanged) {
      const candidateDate = normalizeText(input.dueDate, 20);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(candidateDate)) {
        throw new SaasError(400, 'INVALID_DATE', 'Date d’échéance invalide (AAAA-MM-JJ).');
      }
      nextDueDate = candidateDate;
      postponedFromDate = existing.due_date;
      postponedReason = normalizeText(input.postponedReason, 200) || 'Report administratif';
    }

    const nextDiscountReason =
      input.discountReason !== undefined
        ? normalizeText(input.discountReason, 160) || null
        : existing.discount_reason;
    const nextNotes =
      input.notes !== undefined ? normalizeText(input.notes, 300) || null : existing.notes;

    const nextDbStatus =
      existing.paid_amount >= nextNet - 0.001
        ? 'paid'
        : existing.paid_amount > 0
        ? 'partial'
        : 'unpaid';

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE student_charges
           SET label = ?, due_date = ?, base_amount = ?, discount_amount = ?, discount_reason = ?,
               net_amount = ?, status = ?, notes = ?, postponed_from_date = ?, postponed_reason = ?,
               updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          nextLabel,
          nextDueDate,
          nextBase,
          nextDiscount,
          nextDiscountReason,
          nextNet,
          nextDbStatus,
          nextNotes,
          postponedFromDate,
          postponedReason,
          nowIso,
          chargeId,
          ctx.tenantId
        );

      const insHist = this.db.prepare(
        `INSERT INTO financial_charge_history (
          id, tenant_id, charge_id, action, details, previous_due_date, new_due_date,
          previous_net_amount, new_net_amount, actor_user_id, actor_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      if (dueDateChanged) {
        insHist.run(
          generateId('fhist'),
          ctx.tenantId,
          chargeId,
          'postponed',
          `Échéance reportée du ${existing.due_date} au ${nextDueDate}${
            postponedReason ? ` — ${postponedReason}` : ''
          }`,
          existing.due_date,
          nextDueDate,
          existing.net_amount,
          nextNet,
          ctx.userId,
          ctx.fullName,
          nowIso
        );
      }

      if (nextDiscount !== existing.discount_amount) {
        insHist.run(
          generateId('fhist'),
          ctx.tenantId,
          chargeId,
          'discount_updated',
          `Remise ajustée : ${existing.discount_amount} → ${nextDiscount}${
            nextDiscountReason ? ` (${nextDiscountReason})` : ''
          }`,
          existing.due_date,
          nextDueDate,
          existing.net_amount,
          nextNet,
          ctx.userId,
          ctx.fullName,
          nowIso
        );
      }

      if (!dueDateChanged && nextDiscount === existing.discount_amount) {
        insHist.run(
          generateId('fhist'),
          ctx.tenantId,
          chargeId,
          'updated',
          `Échéance modifiée (net : ${nextNet})`,
          existing.due_date,
          nextDueDate,
          existing.net_amount,
          nextNet,
          ctx.userId,
          ctx.fullName,
          nowIso
        );
      }

      this.schoolEngine.recordAudit(
        ctx,
        'student_charge',
        chargeId,
        dueDateChanged ? 'CHARGE_POSTPONED' : 'CHARGE_UPDATED',
        dueDateChanged
          ? `Échéance « ${nextLabel} » reportée au ${nextDueDate}`
          : `Échéance « ${nextLabel} » mise à jour (net: ${nextNet})`
      );
    });

    return { ok: true, status: nextDbStatus, dueDate: nextDueDate, netAmount: nextNet };
  }

  getChargeHistory(ctx: SchoolActorContext, chargeId: string) {
    const charge = this.db
      .prepare(`SELECT id, label FROM student_charges WHERE id = ? AND tenant_id = ?`)
      .get(chargeId, ctx.tenantId) as { id: string; label: string } | undefined;
    if (!charge) throw new SaasError(404, 'CHARGE_NOT_FOUND', 'Échéance introuvable.');

    const items = this.db
      .prepare(
        `SELECT * FROM financial_charge_history
         WHERE tenant_id = ? AND charge_id = ?
         ORDER BY created_at DESC`
      )
      .all(ctx.tenantId, chargeId);

    return { charge, items };
  }

  // =========================================================================
  // 6. PAIEMENTS & REÇUS NUMÉROTÉS + ATTESTATION ANNUELLE ÉLÈVE
  // =========================================================================

  listPaymentsAndReceipts(ctx: SchoolActorContext, filters: FinanceFilterInput & { paymentMethod?: string } = {}) {
    const settings = this.getFinancialSettings(ctx);
    const where: string[] = [`sp.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (filters.academicYearId && filters.academicYearId !== 'all') {
      where.push(`sc.academic_year_id = ?`);
      params.push(filters.academicYearId);
    }
    if (filters.studentId && filters.studentId !== 'all') {
      where.push(`sp.student_id = ?`);
      params.push(filters.studentId);
    }
    if (filters.paymentMethod && filters.paymentMethod !== 'all') {
      where.push(`sp.payment_method = ?`);
      params.push(filters.paymentMethod);
    }
    if (filters.month && filters.month !== 'all' && /^\d{4}-\d{2}$/.test(filters.month)) {
      where.push(`substr(sp.payment_date, 1, 7) = ?`);
      params.push(filters.month);
    }

    const raw = this.db
      .prepare(
        `SELECT sp.*,
                sr.id AS receipt_id,
                sr.receipt_number,
                sr.issued_at,
                sr.issued_by_name,
                sc.label AS charge_label,
                sc.academic_year_id,
                ay.name AS academic_year_name,
                sc.net_amount,
                sc.paid_amount,
                ft.category AS fee_category,
                COALESCE(
                  sc.class_id,
                  (SELECT e.class_id
                   FROM enrollments e
                   WHERE e.tenant_id = sc.tenant_id
                     AND e.student_id = sc.student_id
                     AND e.academic_year_id = sc.academic_year_id
                     AND e.status != 'annulee'
                   ORDER BY e.updated_at DESC LIMIT 1)
                ) AS class_id,
                cls.name AS class_name,
                s.student_code, s.first_name, s.last_name
         FROM school_payments sp
         LEFT JOIN school_receipts sr ON sr.payment_id = sp.id
         JOIN student_charges sc ON sc.id = sp.charge_id
         JOIN academic_years ay ON ay.id = sc.academic_year_id
         JOIN students s ON s.id = sp.student_id
         LEFT JOIN fee_types ft ON ft.id = sc.fee_type_id
         LEFT JOIN classes cls ON cls.id = COALESCE(
                  sc.class_id,
                  (SELECT e.class_id
                   FROM enrollments e
                   WHERE e.tenant_id = sc.tenant_id
                     AND e.student_id = sc.student_id
                     AND e.academic_year_id = sc.academic_year_id
                     AND e.status != 'annulee'
                   ORDER BY e.updated_at DESC LIMIT 1)
                )
         WHERE ${where.join(' AND ')}
         ORDER BY sp.payment_date DESC, sp.created_at DESC
         LIMIT 300`
      )
      .all(...params) as unknown as RawEnrichedPaymentRow[];

    const searchNorm = (filters.search || '').trim().toLowerCase();
    const items = raw.filter((p) => {
      if (filters.classId && filters.classId !== 'all' && p.class_id !== filters.classId) {
        return false;
      }
      if (filters.category && filters.category !== 'all') {
        if ((p.fee_category || 'autre') !== filters.category) return false;
      }
      if (searchNorm) {
        const hay = [
          p.first_name,
          p.last_name,
          p.student_code,
          p.receipt_number || '',
          p.charge_label,
          p.reference || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });

    return { items, settings };
  }

  getStudentFinancialStatement(ctx: SchoolActorContext, studentId: string, academicYearId?: string) {
    const student = this.db
      .prepare(`SELECT * FROM students WHERE id = ? AND tenant_id = ?`)
      .get(studentId, ctx.tenantId) as
      | {
          id: string;
          student_code: string;
          first_name: string;
          last_name: string;
          birth_date: string | null;
        }
      | undefined;
    if (!student) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');

    const guardian = this.db
      .prepare(
        `SELECT full_name, relationship, phone, email
         FROM guardians WHERE tenant_id = ? AND student_id = ?
         ORDER BY is_primary DESC, created_at ASC LIMIT 1`
      )
      .get(ctx.tenantId, studentId) as
      | { full_name: string; relationship: string; phone: string; email: string | null }
      | undefined;

    const enrollment = this.db
      .prepare(
        `SELECT e.class_id, c.name AS class_name, c.level AS class_level, ay.id AS academic_year_id, ay.name AS academic_year_name
         FROM enrollments e
         JOIN classes c ON c.id = e.class_id
         JOIN academic_years ay ON ay.id = e.academic_year_id
         WHERE e.tenant_id = ? AND e.student_id = ? AND e.status != 'annulee'
           ${academicYearId && academicYearId !== 'all' ? 'AND e.academic_year_id = ?' : ''}
         ORDER BY e.updated_at DESC LIMIT 1`
      )
      .get(
        ...(academicYearId && academicYearId !== 'all'
          ? [ctx.tenantId, studentId, academicYearId]
          : [ctx.tenantId, studentId])
      ) as
      | {
          class_id: string;
          class_name: string;
          class_level: string;
          academic_year_id: string;
          academic_year_name: string;
        }
      | undefined;

    const { charges } = this.listChargesEnriched(ctx, {
      studentId,
      academicYearId: academicYearId || 'all',
    });
    const activeCharges = charges.filter((c) => c.computed_status !== 'cancelled');
    const paymentsRes = this.listPaymentsAndReceipts(ctx, {
      studentId,
      academicYearId: academicYearId || 'all',
    });

    const totalBase =
      Math.round(activeCharges.reduce((s, c) => s + Number(c.base_amount), 0) * 100) / 100;
    const totalDiscount =
      Math.round(activeCharges.reduce((s, c) => s + Number(c.discount_amount), 0) * 100) / 100;
    const totalBilled =
      Math.round(activeCharges.reduce((s, c) => s + Number(c.net_amount), 0) * 100) / 100;
    const totalPaid =
      Math.round(activeCharges.reduce((s, c) => s + Number(c.paid_amount), 0) * 100) / 100;
    const totalRemaining = Math.max(0, Math.round((totalBilled - totalPaid) * 100) / 100);

    return {
      generatedAt: new Date().toISOString(),
      school: this.schoolEngine.getSettings(ctx),
      financialSettings: paymentsRes.settings,
      student,
      guardian: guardian || null,
      enrollment: enrollment || null,
      charges: activeCharges,
      payments: paymentsRes.items,
      totals: {
        totalBase,
        totalDiscount,
        totalBilled,
        totalPaid,
        totalRemaining,
      },
    };
  }

  // =========================================================================
  // 7. RELANCES D'IMPAYÉS (INDIVIDUELLES & EN MASSE)
  // =========================================================================

  listPaymentReminders(ctx: SchoolActorContext, studentId?: string) {
    const where: string[] = [`pr.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];
    if (studentId) {
      where.push(`pr.student_id = ?`);
      params.push(studentId);
    }

    const items = this.db
      .prepare(
        `SELECT pr.*, s.student_code, s.first_name, s.last_name, sc.label AS charge_label
         FROM payment_reminders pr
         JOIN students s ON s.id = pr.student_id
         LEFT JOIN student_charges sc ON sc.id = pr.charge_id
         WHERE ${where.join(' AND ')}
         ORDER BY pr.created_at DESC
         LIMIT 200`
      )
      .all(...params);

    return { items };
  }

  async sendPaymentReminders(
    ctx: SchoolActorContext,
    input: {
      chargeIds?: string[];
      studentIds?: string[];
      academicYearId?: string;
      channel: ReminderChannel;
      subject?: string;
      message?: string;
    }
  ) {
    const channel: ReminderChannel = (REMINDER_CHANNELS as readonly string[]).includes(
      input.channel
    )
      ? input.channel
      : 'portail_parent';

    const requestedChargeIds = Array.from(
      new Set((Array.isArray(input.chargeIds) ? input.chargeIds : []).filter(Boolean))
    );
    const requestedStudentIds = Array.from(
      new Set((Array.isArray(input.studentIds) ? input.studentIds : []).filter(Boolean))
    );

    if (requestedChargeIds.length === 0 && requestedStudentIds.length === 0) {
      throw new SaasError(
        400,
        'TARGETS_REQUIRED',
        'Sélectionnez au moins une échéance ou un élève à relancer.'
      );
    }

    const { charges, settings } = this.listChargesEnriched(ctx, {
      academicYearId: input.academicYearId || 'all',
    });

    const openCharges = charges.filter((c) => {
      if (c.computed_status === 'cancelled' || c.remaining_amount <= 0) return false;
      if (requestedChargeIds.length > 0 && requestedChargeIds.includes(c.id)) return true;
      if (requestedStudentIds.length > 0 && requestedStudentIds.includes(c.student_id)) return true;
      return false;
    });

    if (openCharges.length === 0) {
      throw new SaasError(
        400,
        'NO_UNPAID_CHARGES',
        'Aucune échéance impayée ou partielle correspondante trouvée.'
      );
    }

    // Regrouper par élève pour éviter d'envoyer 5 notifications au même parent en un clic
    const byStudent = new Map<string, typeof openCharges>();
    for (const ch of openCharges) {
      const list = byStudent.get(ch.student_id) || [];
      list.push(ch);
      byStudent.set(ch.student_id, list);
    }

    const customSubject = normalizeText(input.subject, 160);
    const customMessage = String(input.message || '').trim().slice(0, 1500);
    const nowIso = new Date().toISOString();

    const createdReminders: Array<{
      id: string;
      studentId: string;
      studentName: string;
      amountDue: number;
      channel: ReminderChannel;
      status: string;
      guardianEmail: string | null;
      notifiedParentUsers: number;
    }> = [];

    const emailJobs: Array<{
      reminderId: string;
      email: string;
      subject: string;
      body: string;
    }> = [];

    this.runInTransaction(() => {
      const insReminder = this.db.prepare(
        `INSERT INTO payment_reminders (
          id, tenant_id, student_id, charge_id, guardian_name, guardian_email, guardian_phone,
          channel, subject, message, amount_due, status, sent_by_user_id, sent_by_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const updCharge = this.db.prepare(
        `UPDATE student_charges
         SET reminder_count = COALESCE(reminder_count, 0) + 1, last_reminded_at = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      );
      const insHist = this.db.prepare(
        `INSERT INTO financial_charge_history (
          id, tenant_id, charge_id, action, details, actor_user_id, actor_name, created_at
        ) VALUES (?, ?, ?, 'reminded', ?, ?, ?, ?)`
      );
      const findParentUsers = this.db.prepare(
        `SELECT DISTINCT psl.user_id
         FROM parent_student_links psl
         JOIN school_users su ON su.id = psl.school_user_id
         WHERE psl.tenant_id = ? AND psl.student_id = ? AND su.status = 'active'`
      );
      const insNotif = this.db.prepare(
        `INSERT INTO communication_notifications (
          id, tenant_id, recipient_user_id, type, title, description,
          target_page, target_sub_tab, target_id, is_read, read_at, created_at
        ) VALUES (?, ?, ?, 'parent_communication_sent', ?, ?, 'parent_finance', 'finance', ?, 0, NULL, ?)`
      );

      for (const [studentId, stuCharges] of byStudent.entries()) {
        const first = stuCharges[0];
        const totalDue =
          Math.round(stuCharges.reduce((s, c) => s + c.remaining_amount, 0) * 100) / 100;
        const studentName = `${first.first_name} ${first.last_name}`;
        const guardianName = first.guardian_name || 'Responsable légal';
        const className = first.class_name || 'Non affectée';
        const chargeLabels = stuCharges.map((c) => `${c.label} (${c.remaining_amount} ${settings.currency})`).join(', ');

        const applyTokens = (tpl: string) =>
          tpl
            .replace(/\{\{student_name\}\}/g, studentName)
            .replace(/\{\{guardian_name\}\}/g, guardianName)
            .replace(/\{\{class_name\}\}/g, className)
            .replace(/\{\{amount_due\}\}/g, totalDue.toLocaleString('fr-FR'))
            .replace(/\{\{currency\}\}/g, settings.currency)
            .replace(/\{\{school_name\}\}/g, ctx.schoolName)
            .replace(/\{\{charges_detail\}\}/g, chargeLabels);

        const subject = applyTokens(customSubject || settings.reminderTemplateSubject);
        const body = applyTokens(customMessage || settings.reminderTemplateBody);

        const reminderId = generateId('rem');
        const initialStatus =
          channel === 'email' && first.guardian_email && isValidEmail(first.guardian_email)
            ? 'queued'
            : channel === 'portail_parent'
            ? 'sent'
            : 'recorded';

        insReminder.run(
          reminderId,
          ctx.tenantId,
          studentId,
          stuCharges[0].id,
          first.guardian_name || null,
          first.guardian_email || null,
          first.guardian_phone || null,
          channel,
          subject,
          body,
          totalDue,
          initialStatus,
          ctx.userId,
          ctx.fullName,
          nowIso
        );

        for (const ch of stuCharges) {
          updCharge.run(nowIso, nowIso, ch.id, ctx.tenantId);
          insHist.run(
            generateId('fhist'),
            ctx.tenantId,
            ch.id,
            `Relance (${channel}) envoyée — Solde : ${ch.remaining_amount} ${settings.currency}`,
            ctx.userId,
            ctx.fullName,
            nowIso
          );
        }

        const parentUsers = findParentUsers.all(ctx.tenantId, studentId) as Array<{
          user_id: string;
        }>;
        for (const pu of parentUsers) {
          insNotif.run(
            generateId('cnot'),
            ctx.tenantId,
            pu.user_id,
            subject.slice(0, 140),
            `Solde en attente pour ${studentName} : ${totalDue.toLocaleString('fr-FR')} ${
              settings.currency
            }.`,
            studentId,
            nowIso
          );
        }

        if (channel === 'email' && first.guardian_email && isValidEmail(first.guardian_email)) {
          emailJobs.push({
            reminderId,
            email: first.guardian_email,
            subject,
            body,
          });
        }

        createdReminders.push({
          id: reminderId,
          studentId,
          studentName,
          amountDue: totalDue,
          channel,
          status: initialStatus,
          guardianEmail: first.guardian_email || null,
          notifiedParentUsers: parentUsers.length,
        });
      }

      this.schoolEngine.recordAudit(
        ctx,
        'payment_reminder',
        createdReminders[0]?.id || ctx.tenantId,
        'PAYMENT_REMINDER_SENT',
        `${createdReminders.length} relance(s) de paiement émise(s) via ${channel}`
      );
    });

    // Exécution réelle du transport email hors transaction SQLite
    for (const job of emailJobs) {
      const res = await this.emailService.sendDirectEmail({
        idempotencyKey: `finance_reminder_${job.reminderId}`,
        recipientEmail: job.email,
        subject: job.subject,
        body: job.body,
      });
      const finalStatus = res.delivered ? 'sent' : 'recorded';
      this.db
        .prepare(`UPDATE payment_reminders SET status = ? WHERE id = ? AND tenant_id = ?`)
        .run(finalStatus, job.reminderId, ctx.tenantId);
      const item = createdReminders.find((r) => r.id === job.reminderId);
      if (item) item.status = finalStatus;
    }

    return {
      sentCount: createdReminders.length,
      reminders: createdReminders,
    };
  }

  // =========================================================================
  // 8. TABLEAU DE BORD FINANCIER & VISUALISATIONS (8 KPI + 5 GRAPHIQUES)
  // =========================================================================

  getFinanceDashboard(ctx: SchoolActorContext, filters: FinanceFilterInput = {}) {
    const settings = this.getFinancialSettings(ctx);
    const { charges, debtorStudents } = this.listChargesEnriched(ctx, filters);
    const paymentsRes = this.listPaymentsAndReceipts(ctx, filters);

    const activeCharges = charges.filter((c) => c.computed_status !== 'cancelled');
    const totalBilled =
      Math.round(activeCharges.reduce((s, c) => s + Number(c.net_amount), 0) * 100) / 100;
    const totalCollectedFromCharges =
      Math.round(activeCharges.reduce((s, c) => s + Number(c.paid_amount), 0) * 100) / 100;
    const totalUnpaid =
      Math.round(activeCharges.reduce((s, c) => s + c.remaining_amount, 0) * 100) / 100;

    const upcomingCharges = activeCharges.filter((c) => c.computed_status === 'upcoming');
    const overdueCharges = activeCharges.filter((c) => c.computed_status === 'overdue');

    const upcomingAmount =
      Math.round(upcomingCharges.reduce((s, c) => s + c.remaining_amount, 0) * 100) / 100;
    const overdueAmount =
      Math.round(overdueCharges.reduce((s, c) => s + c.remaining_amount, 0) * 100) / 100;

    const refMonth =
      filters.month && /^\d{4}-\d{2}$/.test(filters.month)
        ? filters.month
        : this.getTodayIso().slice(0, 7);
    const prevMonth = previousMonthYm(refMonth);

    // Paiements dans la portée de l'année/classe/catégorie (hors filtre mois pour évolution & comparaison)
    const allYearPayments = this.listPaymentsAndReceipts(ctx, {
      ...filters,
      month: 'all',
    }).items;

    const monthCollected =
      Math.round(
        allYearPayments
          .filter((p) => String(p.payment_date || '').slice(0, 7) === refMonth)
          .reduce((s, p) => s + Number(p.amount), 0) * 100
      ) / 100;
    const prevMonthCollected =
      Math.round(
        allYearPayments
          .filter((p) => String(p.payment_date || '').slice(0, 7) === prevMonth)
          .reduce((s, p) => s + Number(p.amount), 0) * 100
      ) / 100;

    const collectionRate =
      totalBilled > 0 ? Math.round((totalCollectedFromCharges / totalBilled) * 1000) / 10 : 0;

    // 1. Évolution mensuelle (Facturé vs Encaissé)
    const yearCharges = this.listChargesEnriched(ctx, {
      ...filters,
      month: 'all',
      status: 'all',
    }).charges.filter((c) => c.computed_status !== 'cancelled');

    const monthMap = new Map<
      string,
      { month: string; label: string; billed: number; collected: number; unpaid: number }
    >();
    const ensureMonth = (ym: string) => {
      let entry = monthMap.get(ym);
      if (!entry) {
        entry = {
          month: ym,
          label: formatMonthLabel(ym),
          billed: 0,
          collected: 0,
          unpaid: 0,
        };
        monthMap.set(ym, entry);
      }
      return entry;
    };

    for (const ch of yearCharges) {
      const ym = ch.period_key || String(ch.due_date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const e = ensureMonth(ym);
      e.billed = Math.round((e.billed + ch.net_amount) * 100) / 100;
      e.unpaid = Math.round((e.unpaid + ch.remaining_amount) * 100) / 100;
    }
    for (const p of allYearPayments) {
      const ym = String(p.payment_date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const e = ensureMonth(ym);
      e.collected = Math.round((e.collected + Number(p.amount)) * 100) / 100;
    }
    const monthlyEvolution = Array.from(monthMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-12);

    const refMonthBilled = monthMap.get(refMonth)?.billed || 0;
    const prevMonthBilled = monthMap.get(prevMonth)?.billed || 0;
    const deltaPercent =
      prevMonthCollected > 0
        ? Math.round(((monthCollected - prevMonthCollected) / prevMonthCollected) * 1000) / 10
        : monthCollected > 0
        ? 100
        : 0;

    // 2. Répartition par catégorie de frais
    const catMap = new Map<
      string,
      { category: string; label: string; billed: number; collected: number; unpaid: number; count: number }
    >();
    for (const ch of activeCharges) {
      const cat = (ch.fee_category || 'autre') as FeeCategory;
      const cur = catMap.get(cat) || {
        category: cat,
        label: FEE_CATEGORY_LABELS[cat] || 'Autre frais',
        billed: 0,
        collected: 0,
        unpaid: 0,
        count: 0,
      };
      cur.billed = Math.round((cur.billed + ch.net_amount) * 100) / 100;
      cur.collected = Math.round((cur.collected + ch.paid_amount) * 100) / 100;
      cur.unpaid = Math.round((cur.unpaid + ch.remaining_amount) * 100) / 100;
      cur.count += 1;
      catMap.set(cat, cur);
    }
    const categoryBreakdown = Array.from(catMap.values()).sort((a, b) => b.billed - a.billed);

    // 3. Impayés & recouvrement par classe
    const clsMap = new Map<
      string,
      {
        classId: string;
        className: string;
        level: string;
        billed: number;
        collected: number;
        unpaid: number;
        debtors: Set<string>;
      }
    >();
    for (const ch of activeCharges) {
      const key = ch.class_id || 'unassigned';
      const cur = clsMap.get(key) || {
        classId: key,
        className: ch.class_name || 'Hors classe',
        level: ch.class_level || '—',
        billed: 0,
        collected: 0,
        unpaid: 0,
        debtors: new Set<string>(),
      };
      cur.billed = Math.round((cur.billed + ch.net_amount) * 100) / 100;
      cur.collected = Math.round((cur.collected + ch.paid_amount) * 100) / 100;
      cur.unpaid = Math.round((cur.unpaid + ch.remaining_amount) * 100) / 100;
      if (ch.remaining_amount > 0) cur.debtors.add(ch.student_id);
      clsMap.set(key, cur);
    }
    const unpaidByClass = Array.from(clsMap.values())
      .map((c) => ({
        classId: c.classId,
        className: c.className,
        level: c.level,
        billed: c.billed,
        collected: c.collected,
        unpaid: c.unpaid,
        debtorCount: c.debtors.size,
      }))
      .sort((a, b) => b.unpaid - a.unpaid || b.billed - a.billed);

    // 4. Répartition par mode de règlement
    const methodMap = new Map<PaymentMethod, { method: PaymentMethod; label: string; total: number; count: number }>();
    for (const p of paymentsRes.items) {
      const m = PAYMENT_METHODS.includes(p.payment_method) ? p.payment_method : 'especes';
      const cur = methodMap.get(m) || {
        method: m,
        label: PAYMENT_METHOD_LABELS[m],
        total: 0,
        count: 0,
      };
      cur.total = Math.round((cur.total + Number(p.amount)) * 100) / 100;
      cur.count += 1;
      methodMap.set(m, cur);
    }
    const paymentMethodBreakdown = Array.from(methodMap.values()).sort((a, b) => b.total - a.total);

    return {
      currency: settings.currency,
      settings,
      kpis: {
        totalBilled,
        totalCollected: totalCollectedFromCharges,
        totalUnpaid,
        monthCollected,
        upcomingAmount,
        upcomingCount: upcomingCharges.length,
        overdueAmount,
        overdueCount: overdueCharges.length,
        collectionRate,
        debtorStudentsCount: debtorStudents.length,
      },
      monthlyEvolution,
      categoryBreakdown,
      unpaidByClass,
      paymentMethodBreakdown,
      periodComparison: {
        currentMonth: refMonth,
        currentMonthLabel: formatMonthLabel(refMonth),
        currentCollected: monthCollected,
        currentBilled: refMonthBilled,
        previousMonth: prevMonth,
        previousMonthLabel: formatMonthLabel(prevMonth),
        previousCollected: prevMonthCollected,
        previousBilled: prevMonthBilled,
        deltaPercent,
      },
    };
  }

  // =========================================================================
  // 9. RAPPORTS FINANCIERS & EXPORTS CSV SÉCURISÉS
  // =========================================================================

  getFinancialReports(ctx: SchoolActorContext, filters: FinanceFilterInput = {}) {
    const dash = this.getFinanceDashboard(ctx, filters);
    const { charges, debtorStudents } = this.listChargesEnriched(ctx, filters);
    const payments = this.listPaymentsAndReceipts(ctx, filters).items;

    return {
      generatedAt: new Date().toISOString(),
      currency: dash.currency,
      kpis: dash.kpis,
      byClass: dash.unpaidByClass,
      byCategory: dash.categoryBreakdown,
      byMethod: dash.paymentMethodBreakdown,
      monthlyEvolution: dash.monthlyEvolution,
      chargesCount: charges.filter((c) => c.computed_status !== 'cancelled').length,
      paymentsCount: payments.length,
      debtorsCount: debtorStudents.length,
    };
  }

  exportFinanceCsv(
    ctx: SchoolActorContext,
    type: 'charges' | 'payments' | 'classes',
    filters: FinanceFilterInput = {}
  ): string {
    if (type === 'payments') {
      const { items: rows } = this.listPaymentsAndReceipts(ctx, filters);
      const header = [
        'N° Reçu',
        'Date paiement',
        'Matricule',
        'Élève',
        'Classe',
        'Libellé frais',
        'Mode règlement',
        'Montant',
        'Référence',
        'Encaissé par',
      ].join(';');
      const lines = rows.map((r) =>
        [
          sanitizeCsvCell(r.receipt_number || ''),
          sanitizeCsvCell(r.payment_date),
          sanitizeCsvCell(r.student_code),
          sanitizeCsvCell(`${r.last_name} ${r.first_name}`),
          sanitizeCsvCell(r.class_name || ''),
          sanitizeCsvCell(r.charge_label),
          sanitizeCsvCell(PAYMENT_METHOD_LABELS[r.payment_method] || r.payment_method),
          sanitizeCsvCell(r.amount),
          sanitizeCsvCell(r.reference || ''),
          sanitizeCsvCell(r.recorded_by_name),
        ].join(';')
      );
      this.schoolEngine.recordAudit(
        ctx,
        'finance_report',
        'payments_csv',
        'FINANCE_CSV_EXPORTED',
        `Export CSV des paiements (${rows.length} ligne(s))`
      );
      return [header, ...lines].join('\n');
    }

    if (type === 'classes') {
      const rep = this.getFinancialReports(ctx, filters);
      const header = [
        'Classe',
        'Niveau',
        'Total facturé',
        'Total encaissé',
        'Reste impayé',
        'Élèves débiteurs',
      ].join(';');
      const lines = rep.byClass.map((c) =>
        [
          sanitizeCsvCell(c.className),
          sanitizeCsvCell(c.level),
          sanitizeCsvCell(c.billed),
          sanitizeCsvCell(c.collected),
          sanitizeCsvCell(c.unpaid),
          sanitizeCsvCell(c.debtorCount),
        ].join(';')
      );
      this.schoolEngine.recordAudit(
        ctx,
        'finance_report',
        'classes_csv',
        'FINANCE_CSV_EXPORTED',
        `Export CSV financier par classe (${rep.byClass.length} classe(s))`
      );
      return [header, ...lines].join('\n');
    }

    // Default: charges / unpaid
    const { charges } = this.listChargesEnriched(ctx, filters);
    const statusLabels: Record<ComputedChargeStatus, string> = {
      upcoming: 'À venir',
      pending: 'En attente',
      partial: 'Partiellement payé',
      paid: 'Payé',
      overdue: 'En retard',
      cancelled: 'Annulé',
    };
    const header = [
      'Matricule',
      'Élève',
      'Classe',
      'Catégorie',
      'Libellé échéance',
      'Date échéance',
      'Montant brut',
      'Remise',
      'Net dû',
      'Réglé',
      'Solde restant',
      'Statut',
      'Jours retard',
    ].join(';');
    const lines = charges.map((c) =>
      [
        sanitizeCsvCell(c.student_code),
        sanitizeCsvCell(`${c.last_name} ${c.first_name}`),
        sanitizeCsvCell(c.class_name || ''),
        sanitizeCsvCell(c.category_label),
        sanitizeCsvCell(c.label),
        sanitizeCsvCell(c.due_date),
        sanitizeCsvCell(c.base_amount),
        sanitizeCsvCell(c.discount_amount),
        sanitizeCsvCell(c.net_amount),
        sanitizeCsvCell(c.paid_amount),
        sanitizeCsvCell(c.remaining_amount),
        sanitizeCsvCell(statusLabels[c.computed_status] || c.computed_status),
        sanitizeCsvCell(c.days_overdue),
      ].join(';')
    );
    this.schoolEngine.recordAudit(
      ctx,
      'finance_report',
      'charges_csv',
      'FINANCE_CSV_EXPORTED',
      `Export CSV des échéances (${charges.length} ligne(s))`
    );
    return [header, ...lines].join('\n');
  }
}
