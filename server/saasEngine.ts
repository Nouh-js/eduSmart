import type { DatabaseSync } from 'node:sqlite';
import {
  createSlug,
  generateId,
  generateOpaqueToken,
  generateReferenceCode,
  hashPassword,
  hashToken,
  isValidEmail,
  isValidPhone,
  normalizeText,
  signSessionToken,
  verifyPassword,
  verifySignedSessionToken,
} from './crypto.ts';
import {
  normalizePlanCode,
  type OrganizationStructure,
  type PlanCode,
  type PlanDefinitionRow,
  type SupportTier,
  type TierFamily,
} from './db.ts';
import {
  ORGANIZATION_STRUCTURES,
  SAAS_MODULE_CATALOG,
  addCalendarMonthsIso,
  computeCyclePricing,
  expandFeaturesWithAliases,
  filterImplementedFeaturesOnly,
  getCycleMonths,
  getModuleDefinition,
  getRolePermittedModules,
  isModuleImplemented,
  normalizeBillingCadence,
  normalizeInstitutionAndStructure,
  type BillingCadence,
} from './saasCatalog.ts';
import type { TransactionalEmailService } from './emailService.ts';

export type SubscriptionStatus =
  | 'en_attente'
  | 'essai_gratuit'
  | 'actif'
  | 'expire'
  | 'suspendu'
  | 'annule';

export type SubscriptionRequestStatus =
  | 'nouvelle_demande'
  | 'contacte'
  | 'en_cours_de_traitement'
  | 'en_attente_de_paiement'
  | 'paiement_confirme'
  | 'en_cours_d_activation'
  | 'confirmee'
  | 'actif'
  | 'refuse'
  | 'refusee';

export interface AuthenticatedSession {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  roleCode: 'super_admin' | 'agent_support' | 'school_admin' | 'school_staff';
  tenantId: string | null;
}

export class SaasError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function addDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function getAppBaseUrl(requestOrigin?: string): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  if (requestOrigin) {
    return requestOrigin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export class SaasEngine {
  private db: DatabaseSync;
  private emailService: TransactionalEmailService;

  constructor(db: DatabaseSync, emailService: TransactionalEmailService) {
    this.db = db;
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
        // Ignore rollback failure when transaction already aborted
      }
      throw error;
    }
  }

  private logActivity(params: {
    actorEmail?: string | null;
    actorRole?: string | null;
    tenantId?: string | null;
    entityType: string;
    entityId: string;
    institutionName: string;
    action: string;
    summary: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO activity_logs (
          id, actor_email, actor_role, tenant_id, entity_type, entity_id, institution_name, action, summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId('act'),
        params.actorEmail || null,
        params.actorRole || null,
        params.tenantId || null,
        params.entityType,
        params.entityId,
        params.institutionName,
        params.action,
        params.summary,
        new Date().toISOString()
      );
  }

  private createAdminNotification(params: {
    type: string;
    referenceCode: string;
    message: string;
    institutionName: string;
    targetLink: string;
    priority: 'normale' | 'haute';
  }): void {
    this.db
      .prepare(
        `INSERT INTO notifications (
          id, type, reference_code, message, institution_name, target_link, priority, read, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        generateId('notif'),
        params.type,
        params.referenceCode,
        params.message,
        params.institutionName,
        params.targetLink,
        params.priority,
        new Date().toISOString()
      );
  }

  private getPlanRow(planCodeRaw: string): PlanDefinitionRow {
    const code = normalizePlanCode(planCodeRaw);
    const row = this.db
      .prepare('SELECT * FROM plans WHERE code = ?')
      .get(code) as PlanDefinitionRow | undefined;
    if (!row) {
      throw new SaasError(400, 'INVALID_PLAN', 'Formule d’abonnement inconnue.');
    }
    return row;
  }

  private getInstitutionTypeRow(codeRaw: string): {
    code: string;
    label: string;
    short_label: string;
    audience_label: string;
    default_levels_json: string;
    description: string;
    is_system: number;
    is_active: number;
  } | null {
    const row = this.db
      .prepare('SELECT * FROM institution_types WHERE code = ?')
      .get(codeRaw) as
      | {
          code: string;
          label: string;
          short_label: string;
          audience_label: string;
          default_levels_json: string;
          description: string;
          is_system: number;
          is_active: number;
        }
      | undefined;
    return row || null;
  }

  private countMonthlyAiUsage(tenantId: string): number {
    try {
      const hasTable = this.db
        .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'eduadmin_ai_logs'`)
        .get();
      if (!hasTable) return 0;
      const monthPrefix = new Date().toISOString().slice(0, 7);
      const row = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM eduadmin_ai_logs
           WHERE tenant_id = ?
             AND substr(created_at, 1, 7) = ?
             AND question NOT LIKE '[EduSupport AI]%'`
        )
        .get(tenantId, monthPrefix) as { cnt: number } | undefined;
      return Number(row?.cnt) || 0;
    } catch {
      return 0;
    }
  }

  private upsertProspect(params: {
    fullName: string;
    email: string;
    phone?: string;
    city?: string;
    institutionName: string;
    institutionType: string;
    organizationStructure: OrganizationStructure;
    studentRange: string;
    desiredPlan?: string;
    sourceSection: string;
    notes?: string;
  }): { id: string; referenceCode: string; created: boolean } {
    const existing = this.db
      .prepare(
        `SELECT id, reference_code FROM prospects
         WHERE lower(email) = lower(?) OR lower(institution_name) = lower(?)
         LIMIT 1`
      )
      .get(params.email, params.institutionName) as
      | { id: string; reference_code: string }
      | undefined;

    const now = new Date().toISOString();

    if (existing) {
      this.db
        .prepare(
          `UPDATE prospects SET
            phone = COALESCE(NULLIF(?, ''), phone),
            city = COALESCE(NULLIF(?, ''), city),
            desired_plan = COALESCE(NULLIF(?, ''), desired_plan),
            institution_type = COALESCE(NULLIF(?, ''), institution_type),
            organization_structure = COALESCE(NULLIF(?, ''), organization_structure),
            updated_at = ?
           WHERE id = ?`
        )
        .run(
          params.phone || '',
          params.city || '',
          params.desiredPlan || '',
          params.institutionType,
          params.organizationStructure,
          now,
          existing.id
        );
      return { id: existing.id, referenceCode: existing.reference_code, created: false };
    }

    const id = generateId('pro');
    const referenceCode = generateReferenceCode('PRO');
    this.db
      .prepare(
        `INSERT INTO prospects (
          id, reference_code, full_name, email, phone, city, institution_name, institution_type,
          organization_structure, student_range, desired_plan, source_section, follow_up_stage,
          assigned_owner, notes, converted_school_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nouveau', NULL, ?, NULL, ?, ?)`
      )
      .run(
        id,
        referenceCode,
        params.fullName,
        params.email.toLowerCase(),
        params.phone || null,
        params.city || null,
        params.institutionName,
        params.institutionType,
        params.organizationStructure,
        params.studentRange,
        params.desiredPlan || null,
        params.sourceSection,
        params.notes || null,
        now,
        now
      );

    return { id, referenceCode, created: true };
  }

  // =========================================================================
  // 1. LANDING PAGE -> BASE DE DONNÉES
  // =========================================================================

  async registerProspect(input: {
    fullName: string;
    email: string;
    phone?: string;
    city?: string;
    institutionName: string;
    institutionType: string;
    organizationStructure?: string;
    studentRange?: string;
    desiredPlan?: string;
    sourceSection?: string;
    notes?: string;
    privacyAccepted?: boolean;
    websiteHp?: string;
  }) {
    if (typeof input.websiteHp === 'string' && input.websiteHp.trim().length > 0) {
      throw new SaasError(400, 'SPAM_DETECTED', 'Soumission invalide détectée.');
    }
    if (input.privacyAccepted === false) {
      throw new SaasError(
        400,
        'PRIVACY_REQUIRED',
        'Veuillez accepter la politique de confidentialité pour envoyer votre demande.'
      );
    }
    const fullName = normalizeText(input.fullName, 120);
    const email = normalizeText(input.email, 180).toLowerCase();
    const institutionName = normalizeText(input.institutionName, 180);
    const phone = normalizeText(input.phone, 40);
    const city = normalizeText(input.city, 80);
    const { institutionType, organizationStructure } = normalizeInstitutionAndStructure(
      normalizeText(input.institutionType, 60),
      normalizeText(input.organizationStructure, 60)
    );

    if (fullName.length < 2 || institutionName.length < 2 || !isValidEmail(email)) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Veuillez renseigner un nom, un établissement et un email professionnel valides.'
      );
    }

    const result = this.runInTransaction(() => {
      const prospect = this.upsertProspect({
        fullName,
        email,
        phone: phone || undefined,
        city: city || undefined,
        institutionName,
        institutionType,
        organizationStructure,
        studentRange: normalizeText(input.studentRange, 80) || 'À qualifier',
        desiredPlan: input.desiredPlan ? normalizePlanCode(input.desiredPlan) : undefined,
        sourceSection: normalizeText(input.sourceSection, 80) || 'footer_contact_prospect',
        notes: normalizeText(input.notes, 1000) || undefined,
      });

      this.createAdminNotification({
        type: 'PROSPECT_REGISTERED',
        referenceCode: prospect.referenceCode,
        message: `Nouveau prospect : ${institutionName}`,
        institutionName,
        targetLink: '/admin?tab=prospects',
        priority: 'normale',
      });

      this.logActivity({
        actorEmail: email,
        actorRole: 'visitor',
        entityType: 'prospect',
        entityId: prospect.id,
        institutionName,
        action: 'PROSPECT_CREATED',
        summary: `Prospect enregistré (${prospect.referenceCode})`,
      });

      this.emailService.enqueue({
        idempotencyKey: `prospect_receipt_${prospect.id}_${Date.now()}`,
        eventType: 'receipt_confirmation',
        recipientEmail: email,
        institutionName,
        referenceCode: prospect.referenceCode,
      });

      return prospect;
    });

    await this.emailService.processQueue(5);

    return {
      id: result.id,
      referenceCode: result.referenceCode,
      followUpStage: 'nouveau',
    };
  }

  async submitDemoRequest(input: {
    fullName: string;
    roleTitle?: string;
    email: string;
    phone: string;
    city?: string;
    institutionName: string;
    institutionType?: string;
    organizationStructure?: string;
    studentRange?: string;
    campusCount?: number;
    desiredPlan?: string;
    priorityModules?: string[];
    preferredSlot?: string;
    preferredDate?: string;
    message?: string;
    privacyAccepted?: boolean;
    websiteHp?: string;
  }) {
    if (typeof input.websiteHp === 'string' && input.websiteHp.trim().length > 0) {
      throw new SaasError(400, 'SPAM_DETECTED', 'Soumission invalide détectée.');
    }
    if (input.privacyAccepted === false) {
      throw new SaasError(
        400,
        'PRIVACY_REQUIRED',
        'Veuillez accepter la politique de confidentialité pour envoyer votre demande.'
      );
    }

    const fullName = normalizeText(input.fullName, 120);
    const roleTitle = normalizeText(input.roleTitle, 120) || 'Direction';
    const email = normalizeText(input.email, 180).toLowerCase();
    const phone = normalizeText(input.phone, 40);
    const city = normalizeText(input.city, 80);
    const institutionName = normalizeText(input.institutionName, 180);
    const { institutionType, organizationStructure } = normalizeInstitutionAndStructure(
      normalizeText(input.institutionType, 60),
      normalizeText(input.organizationStructure, 60)
    );
    const studentRange = normalizeText(input.studentRange, 80) || '450 – 1 200 apprenants';
    const campusCount = Math.max(1, Math.min(200, Math.round(Number(input.campusCount) || 1)));
    const desiredPlan = normalizePlanCode(input.desiredPlan || 'business');
    const preferredSlot = normalizeText(input.preferredSlot, 80) || 'Matinée (09:00 – 12:00)';
    const preferredDate = normalizeText(input.preferredDate, 40) || null;
    const message = normalizeText(input.message, 1000);
    const priorityModules =
      Array.isArray(input.priorityModules) && input.priorityModules.length > 0
        ? input.priorityModules.slice(0, 10).map((m) => normalizeText(m, 120))
        : ['Pilotage direction & effectifs'];

    if (
      fullName.length < 2 ||
      institutionName.length < 2 ||
      !isValidEmail(email) ||
      !isValidPhone(phone)
    ) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Veuillez vérifier votre nom, votre établissement, votre email et votre téléphone.'
      );
    }

    // Anti-doublon : rejeter une demande active identique récente pour le même établissement/email
    const duplicate = this.db
      .prepare(
        `SELECT id, reference_code FROM demo_requests
         WHERE lower(email) = lower(?) AND lower(institution_name) = lower(?)
         AND status IN ('nouveau', 'en_cours')
         LIMIT 1`
      )
      .get(email, institutionName) as { id: string; reference_code: string } | undefined;

    if (duplicate) {
      throw new SaasError(
        409,
        'DUPLICATE_DEMO_REQUEST',
        `Une demande de démonstration est déjà enregistrée pour cet établissement (${duplicate.reference_code}).`
      );
    }

    const demoId = generateId('demo');
    const referenceCode = generateReferenceCode('DEMO');
    const now = new Date().toISOString();

    this.runInTransaction(() => {
      const prospect = this.upsertProspect({
        fullName,
        email,
        phone,
        city,
        institutionName,
        institutionType,
        organizationStructure,
        studentRange,
        desiredPlan,
        sourceSection: 'demo_request_form',
        notes: message || undefined,
      });

      this.db
        .prepare(
          `INSERT INTO demo_requests (
            id, reference_code, prospect_id, full_name, role_title, email, phone, city,
            institution_name, institution_type, organization_structure, student_range, campus_count,
            desired_plan, priority_modules_json, preferred_slot, preferred_date, scheduled_date,
            meeting_notes, message, privacy_accepted, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, 'nouveau', ?, ?)`
        )
        .run(
          demoId,
          referenceCode,
          prospect.id,
          fullName,
          roleTitle,
          email,
          phone,
          city || null,
          institutionName,
          institutionType,
          organizationStructure,
          studentRange,
          campusCount,
          desiredPlan,
          JSON.stringify(priorityModules),
          preferredSlot,
          preferredDate,
          message || null,
          input.privacyAccepted === false ? 0 : 1,
          now,
          now
        );

      this.createAdminNotification({
        type: 'DEMO_REQUEST_CREATED',
        referenceCode,
        message: `Nouvelle demande de démonstration (${institutionName})`,
        institutionName,
        targetLink: '/admin?tab=demos',
        priority: 'haute',
      });

      this.logActivity({
        actorEmail: email,
        actorRole: 'visitor',
        entityType: 'demo',
        entityId: demoId,
        institutionName,
        action: 'DEMO_REQUEST_SUBMITTED',
        summary: `Demande de démonstration ${referenceCode} enregistrée (statut : Nouveau)`,
      });

      this.emailService.enqueue({
        idempotencyKey: `demo_admin_${demoId}`,
        eventType: 'demo_request_admin',
        recipientEmail: 'admin@edusmartai.local',
        institutionName,
        referenceCode,
      });

      this.emailService.enqueue({
        idempotencyKey: `demo_receipt_${demoId}`,
        eventType: 'receipt_confirmation',
        recipientEmail: email,
        institutionName,
        referenceCode,
      });
    });

    await this.emailService.processQueue(5);

    return {
      id: demoId,
      referenceCode,
      status: 'nouveau',
    };
  }

  async submitSubscriptionRequest(input: {
    planId: string;
    billingCadence: BillingCadence | string;
    fullName: string;
    roleTitle?: string;
    email: string;
    phone: string;
    city?: string;
    institutionName: string;
    institutionType?: string;
    organizationStructure?: string;
    estimatedStudents: number;
    campusCount?: number;
    billingCountry?: string;
    comments?: string;
    privacyAccepted?: boolean;
    websiteHp?: string;
    sourceSchoolId?: string;
  }) {
    if (typeof input.websiteHp === 'string' && input.websiteHp.trim().length > 0) {
      throw new SaasError(400, 'SPAM_DETECTED', 'Soumission invalide détectée.');
    }
    if (input.privacyAccepted === false) {
      throw new SaasError(
        400,
        'PRIVACY_REQUIRED',
        'Veuillez accepter la politique de confidentialité pour envoyer votre demande.'
      );
    }

    const plan = this.getPlanRow(input.planId);
    const cadence = normalizeBillingCadence(input.billingCadence);
    const fullName = normalizeText(input.fullName, 120);
    const roleTitle = normalizeText(input.roleTitle, 120) || 'Direction';
    const email = normalizeText(input.email, 180).toLowerCase();
    const phone = normalizeText(input.phone, 40);
    const city = normalizeText(input.city, 80);
    const institutionName = normalizeText(input.institutionName, 180);
    const { institutionType, organizationStructure } = normalizeInstitutionAndStructure(
      normalizeText(input.institutionType, 60),
      normalizeText(input.organizationStructure, 60)
    );
    const estimatedStudents = Math.max(10, Math.min(500000, Math.round(Number(input.estimatedStudents) || 300)));
    const campusCount = Math.max(1, Math.min(200, Math.round(Number(input.campusCount) || 1)));
    const billingCountry = normalizeText(input.billingCountry, 80) || 'Maroc';
    const comments = normalizeText(input.comments, 1000);

    if (
      fullName.length < 2 ||
      institutionName.length < 2 ||
      !isValidEmail(email) ||
      !isValidPhone(phone)
    ) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Veuillez renseigner un nom, un établissement, un email et un téléphone valides.'
      );
    }

    const duplicate = this.db
      .prepare(
        `SELECT id, reference_code FROM subscription_requests
         WHERE lower(email) = lower(?) AND lower(institution_name) = lower(?)
         AND status IN ('nouvelle_demande', 'contacte', 'en_cours_de_traitement', 'en_attente_de_paiement', 'en_cours_d_activation')
         LIMIT 1`
      )
      .get(email, institutionName) as { id: string; reference_code: string } | undefined;

    if (duplicate) {
      throw new SaasError(
        409,
        'DUPLICATE_SUBSCRIPTION_REQUEST',
        `Une demande d’abonnement est déjà en cours pour cet établissement (${duplicate.reference_code}).`
      );
    }

    const pricing = computeCyclePricing(
      {
        isCustomQuote: Boolean(plan.is_custom_quote),
        monthlyPriceMad: plan.monthly_price_eur,
        quarterlyMonthlyPriceMad: plan.quarterly_monthly_price_eur,
        annualMonthlyPriceMad: plan.annual_monthly_price_eur,
      },
      cadence
    );

    const subReqId = generateId('subreq');
    const referenceCode = generateReferenceCode('SUB');
    const now = new Date().toISOString();
    const initialHistory = [
      {
        at: now,
        actor: email,
        status: 'nouvelle_demande',
        note: `Demande soumise (${plan.name} · ${cadence})`,
      },
    ];

    this.runInTransaction(() => {
      const prospect = this.upsertProspect({
        fullName,
        email,
        phone,
        city,
        institutionName,
        institutionType,
        organizationStructure,
        studentRange: `${estimatedStudents} apprenants`,
        desiredPlan: plan.code,
        sourceSection: input.sourceSchoolId ? 'school_subscription_portal' : 'subscription_request_form',
        notes: comments || undefined,
      });

      this.db
        .prepare(
          `INSERT INTO subscription_requests (
            id, reference_code, prospect_id, plan_code, plan_name_snapshot, billing_cadence, billing_cycle_months,
            full_name, role_title, email, phone, city, institution_name, institution_type, organization_structure,
            estimated_students, campus_count, billing_country, estimated_monthly_total_eur,
            quoted_unit_monthly_mad, quoted_total_mad, privacy_accepted, source_school_id, admin_notes, history_json,
            status, comments, converted_school_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'nouvelle_demande', ?, NULL, ?, ?)`
        )
        .run(
          subReqId,
          referenceCode,
          prospect.id,
          plan.code,
          plan.name,
          cadence,
          pricing.cycleMonths,
          fullName,
          roleTitle,
          email,
          phone,
          city || null,
          institutionName,
          institutionType,
          organizationStructure,
          estimatedStudents,
          campusCount,
          billingCountry,
          pricing.unitMonthlyMad,
          pricing.unitMonthlyMad,
          pricing.totalCycleMad,
          input.privacyAccepted === false ? 0 : 1,
          input.sourceSchoolId || null,
          JSON.stringify(initialHistory),
          comments || null,
          now,
          now
        );

      this.createAdminNotification({
        type: 'SUBSCRIPTION_REQUEST_CREATED',
        referenceCode,
        message: `Nouvelle demande d'abonnement ${plan.name} (${cadence}) — ${institutionName}`,
        institutionName,
        targetLink: '/admin?tab=subscriptions_requests',
        priority: 'haute',
      });

      this.logActivity({
        actorEmail: email,
        actorRole: input.sourceSchoolId ? 'school_admin' : 'visitor',
        entityType: 'subscription_request',
        entityId: subReqId,
        institutionName,
        action: 'SUBSCRIPTION_REQUEST_CREATED',
        summary: `Demande d'abonnement ${plan.name} (${cadence}, ${pricing.totalCycleMad} MAD / ${pricing.cycleMonths} mois) créée — statut : Nouvelle demande`,
      });

      this.emailService.enqueue({
        idempotencyKey: `subreq_admin_${subReqId}`,
        eventType: 'subscription_request_admin',
        recipientEmail: 'admin@edusmartai.local',
        institutionName,
        referenceCode,
        planName: plan.name,
      });

      this.emailService.enqueue({
        idempotencyKey: `subreq_receipt_${subReqId}`,
        eventType: 'receipt_confirmation',
        recipientEmail: email,
        institutionName,
        referenceCode,
        planName: plan.name,
      });
    });

    await this.emailService.processQueue(5);

    // IMPORTANT : Ne jamais activer automatiquement l'abonnement après une simple demande
    return {
      id: subReqId,
      referenceCode,
      planCode: plan.code,
      planName: plan.name,
      billingCadence: cadence,
      billingCycleMonths: pricing.cycleMonths,
      status: 'nouvelle_demande' as SubscriptionRequestStatus,
      quotedUnitMonthlyMad: pricing.unitMonthlyMad,
      quotedTotalMad: pricing.totalCycleMad,
      estimatedMonthlyTotalEur: pricing.unitMonthlyMad,
      estimatedMonthlyTotalMad: pricing.unitMonthlyMad,
      currency: 'MAD',
    };
  }

  updateSubscriptionRequest(
    adminSession: AuthenticatedSession,
    id: string,
    updates: {
      status?: SubscriptionRequestStatus;
      adminNotes?: string;
    }
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const existing = this.db
      .prepare(`SELECT * FROM subscription_requests WHERE id = ?`)
      .get(id) as
      | {
          id: string;
          reference_code: string;
          institution_name: string;
          status: SubscriptionRequestStatus;
          admin_notes: string | null;
          history_json: string | null;
        }
      | undefined;

    if (!existing) {
      throw new SaasError(404, 'NOT_FOUND', 'Demande introuvable.');
    }

    const allowedStatuses: SubscriptionRequestStatus[] = [
      'nouvelle_demande',
      'contacte',
      'en_cours_de_traitement',
      'en_attente_de_paiement',
      'paiement_confirme',
      'en_cours_d_activation',
      'confirmee',
      'actif',
      'refuse',
      'refusee',
    ];

    const nextStatus = updates.status || existing.status;
    if (!allowedStatuses.includes(nextStatus)) {
      throw new SaasError(400, 'INVALID_STATUS', 'Statut de demande invalide.');
    }

    const nextNotes =
      typeof updates.adminNotes === 'string' ? normalizeText(updates.adminNotes, 1000) : existing.admin_notes;

    let history: Array<{ at: string; actor: string; status: string; note?: string }> = [];
    try {
      const parsed = JSON.parse(existing.history_json || '[]');
      if (Array.isArray(parsed)) history = parsed;
    } catch {
      history = [];
    }

    const now = new Date().toISOString();
    history.push({
      at: now,
      actor: adminSession.email,
      status: nextStatus,
      note: nextNotes || `Statut mis à jour vers ${nextStatus}`,
    });

    this.db
      .prepare(
        `UPDATE subscription_requests
         SET status = ?, admin_notes = ?, history_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextStatus, nextNotes || null, JSON.stringify(history.slice(-30)), now, id);

    this.logActivity({
      actorEmail: adminSession.email,
      actorRole: adminSession.roleCode,
      entityType: 'subscription_request',
      entityId: id,
      institutionName: existing.institution_name,
      action: 'SUBSCRIPTION_REQUEST_STATUS',
      summary: `Demande ${existing.reference_code} passée au statut « ${nextStatus} »`,
    });

    return {
      ok: true,
      id,
      status: nextStatus,
      adminNotes: nextNotes || null,
      history,
    };
  }

  async approveDemoTrial(
    adminSession: AuthenticatedSession,
    demoId: string,
    input: {
      planCode?: string;
      trialDays?: number;
      startDate?: string;
      customFeaturesOverride?: { add?: string[]; remove?: string[] } | string[] | null;
      aiQuotaOverride?: number | null;
      meetingNotes?: string;
    },
    requestOrigin?: string
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const demo = this.db
      .prepare(`SELECT * FROM demo_requests WHERE id = ?`)
      .get(demoId) as
      | {
          id: string;
          reference_code: string;
          prospect_id: string | null;
          full_name: string;
          email: string;
          phone: string;
          city: string | null;
          institution_name: string;
          institution_type: string;
          organization_structure: string;
          student_range: string;
          desired_plan: string | null;
          status: string;
        }
      | undefined;

    if (!demo) {
      throw new SaasError(404, 'DEMO_NOT_FOUND', 'Demande de démonstration introuvable.');
    }

    const trialDays = Math.max(1, Math.min(90, Math.round(Number(input.trialDays) || 14)));
    const plan = this.getPlanRow(input.planCode || demo.desired_plan || 'business');
    const startDate =
      typeof input.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
        ? input.startDate.trim()
        : new Date().toISOString().slice(0, 10);
    const expirationDate = addDaysIso(new Date(`${startDate}T00:00:00Z`), trialDays);

    let serializedOverride: string | null = null;
    if (input.customFeaturesOverride !== undefined && input.customFeaturesOverride !== null) {
      if (Array.isArray(input.customFeaturesOverride)) {
        for (const f of input.customFeaturesOverride) {
          if (!isModuleImplemented(f)) {
            throw new SaasError(400, 'MODULE_NOT_IMPLEMENTED', `Module non disponible : ${f}`);
          }
        }
        serializedOverride = JSON.stringify(Array.from(new Set(input.customFeaturesOverride)));
      } else if (typeof input.customFeaturesOverride === 'object') {
        const addList = Array.isArray(input.customFeaturesOverride.add)
          ? Array.from(new Set(input.customFeaturesOverride.add.map(String)))
          : [];
        const removeList = Array.isArray(input.customFeaturesOverride.remove)
          ? Array.from(new Set(input.customFeaturesOverride.remove.map(String)))
          : [];
        for (const f of addList) {
          if (!isModuleImplemented(f)) {
            throw new SaasError(400, 'MODULE_NOT_IMPLEMENTED', `Module non disponible : ${f}`);
          }
        }
        serializedOverride =
          addList.length === 0 && removeList.length === 0
            ? null
            : JSON.stringify({ add: addList, remove: removeList });
      }
    }

    const aiQuotaOverride =
      input.aiQuotaOverride !== undefined && input.aiQuotaOverride !== null
        ? Math.max(0, Math.round(Number(input.aiQuotaOverride) || 0))
        : null;

    const baseUrl = getAppBaseUrl(requestOrigin);

    const txResult = this.runInTransaction(() => {
      const now = new Date();
      const nowIso = now.toISOString();

      const existingSchool = this.db
        .prepare(
          `SELECT id, tenant_id, name, slug FROM schools
           WHERE lower(name) = lower(?) OR lower(admin_email) = lower(?)
           LIMIT 1`
        )
        .get(demo.institution_name, demo.email) as
        | { id: string; tenant_id: string; name: string; slug: string }
        | undefined;

      let schoolId: string;
      let tenantId: string;
      let slug: string;
      let subscriptionId: string;
      let activationUrl: string | null = null;
      let userId: string | null = null;

      if (existingSchool) {
        schoolId = existingSchool.id;
        tenantId = existingSchool.tenant_id;
        slug = existingSchool.slug;

        this.db
          .prepare(
            `UPDATE schools SET plan_code = ?, status = 'actif', activated_at = COALESCE(activated_at, ?), expires_at = ?, updated_at = ? WHERE id = ?`
          )
          .run(plan.code, nowIso, expirationDate, nowIso, schoolId);

        const existingSub = this.db
          .prepare(`SELECT id FROM subscriptions WHERE school_id = ? ORDER BY created_at DESC LIMIT 1`)
          .get(schoolId) as { id: string } | undefined;

        if (existingSub) {
          subscriptionId = existingSub.id;
          this.db
            .prepare(
              `UPDATE subscriptions SET
                plan_code = ?, price_eur = 0, billing_cadence = 'mensuel', status = 'essai_gratuit',
                start_date = ?, renewal_date = ?, expiration_date = ?, grace_period_days = 0,
                trial_days = ?, trial_approved_at = ?, activated_at = ?,
                custom_features_json = ?, ai_quota_override = ?, updated_at = ?
               WHERE id = ?`
            )
            .run(
              plan.code,
              startDate,
              expirationDate,
              expirationDate,
              trialDays,
              nowIso,
              nowIso,
              serializedOverride,
              aiQuotaOverride,
              nowIso,
              subscriptionId
            );
        } else {
          subscriptionId = generateId('sub');
          this.db
            .prepare(
              `INSERT INTO subscriptions (
                id, school_id, tenant_id, plan_code, price_eur, billing_cadence, status,
                start_date, renewal_date, expiration_date, grace_period_days,
                trial_days, trial_approved_at, activated_at, custom_features_json, ai_quota_override,
                created_at, updated_at
              ) VALUES (?, ?, ?, ?, 0, 'mensuel', 'essai_gratuit', ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              subscriptionId,
              schoolId,
              tenantId,
              plan.code,
              startDate,
              expirationDate,
              expirationDate,
              trialDays,
              nowIso,
              nowIso,
              serializedOverride,
              aiQuotaOverride,
              nowIso,
              nowIso
            );
        }
      } else {
        const existingUser = this.db
          .prepare(`SELECT id FROM users WHERE lower(email) = lower(?) LIMIT 1`)
          .get(demo.email) as { id: string } | undefined;
        if (existingUser) {
          throw new SaasError(
            409,
            'DUPLICATE_USER',
            `L’adresse email ${demo.email} est déjà associée à un autre compte.`
          );
        }

        const normProfile = normalizeInstitutionAndStructure(
          demo.institution_type,
          demo.organization_structure
        );
        const instTypeMeta = this.getInstitutionTypeRow(normProfile.institutionType);
        const defaultLevels = instTypeMeta
          ? (JSON.parse(instTypeMeta.default_levels_json || '[]') as string[])
          : ['Primaire', 'Collège', 'Lycée'];

        schoolId = generateId('sch');
        tenantId = `ten_${createSlug(demo.institution_name).slice(0, 18)}_${generateId('x').slice(-4)}`;
        const baseSlug = createSlug(demo.institution_name);
        const slugCollision = this.db.prepare('SELECT id FROM schools WHERE slug = ?').get(baseSlug);
        slug = slugCollision ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

        this.db
          .prepare(
            `INSERT INTO schools (
              id, tenant_id, name, slug, city, institution_type, organization_structure,
              admin_email, contact_name, phone, plan_code, status, activated_at, expires_at,
              settings_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'actif', ?, ?, ?, ?, ?)`
          )
          .run(
            schoolId,
            tenantId,
            demo.institution_name,
            slug,
            demo.city || null,
            normProfile.institutionType,
            normProfile.organizationStructure,
            demo.email.toLowerCase(),
            demo.full_name,
            demo.phone || null,
            plan.code,
            nowIso,
            expirationDate,
            JSON.stringify({
              estimatedStudents: plan.max_students,
              illustrativeDomain: `${slug}.app.edusmartai.ma`,
              language: 'fr',
              currency: 'MAD',
              defaultLevels,
            }),
            nowIso,
            nowIso
          );

        subscriptionId = generateId('sub');
        this.db
          .prepare(
            `INSERT INTO subscriptions (
              id, school_id, tenant_id, plan_code, price_eur, billing_cadence, status,
              start_date, renewal_date, expiration_date, grace_period_days,
              trial_days, trial_approved_at, activated_at, custom_features_json, ai_quota_override,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, 0, 'mensuel', 'essai_gratuit', ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            subscriptionId,
            schoolId,
            tenantId,
            plan.code,
            startDate,
            expirationDate,
            expirationDate,
            trialDays,
            nowIso,
            nowIso,
            serializedOverride,
            aiQuotaOverride,
            nowIso,
            nowIso
          );

        userId = generateId('usr');
        this.db
          .prepare(
            `INSERT INTO users (
              id, email, full_name, role_code, tenant_id, password_hash, status, created_at, updated_at
            ) VALUES (?, ?, ?, 'school_admin', ?, NULL, 'pending_activation', ?, ?)`
          )
          .run(userId, demo.email.toLowerCase(), demo.full_name, tenantId, nowIso, nowIso);

        this.db
          .prepare(
            `INSERT INTO school_users (
              id, user_id, tenant_id, email, full_name, school_role, teacher_id, status, invited_by_user_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'direction', NULL, 'pending_activation', ?, ?, ?)`
          )
          .run(
            generateId('su'),
            userId,
            tenantId,
            demo.email.toLowerCase(),
            demo.full_name,
            adminSession.userId,
            nowIso,
            nowIso
          );

        const { rawToken, tokenHash } = generateOpaqueToken();
        const invitationId = generateId('inv');
        const inviteExpiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 48).toISOString();
        this.db
          .prepare(
            `INSERT INTO invitations (
              id, user_id, school_id, tenant_id, email, purpose, token_hash, expires_at, used_at, created_at
            ) VALUES (?, ?, ?, ?, ?, 'account_activation', ?, ?, NULL, ?)`
          )
          .run(
            invitationId,
            userId,
            schoolId,
            tenantId,
            demo.email.toLowerCase(),
            tokenHash,
            inviteExpiresAt,
            nowIso
          );

        this.seedIsolatedSchoolWorkspace(tenantId, nowIso);
        activationUrl = `${baseUrl}/activate?token=${encodeURIComponent(rawToken)}`;

        this.emailService.enqueue({
          idempotencyKey: `invite_trial_${invitationId}`,
          eventType: 'account_invitation',
          recipientEmail: demo.email.toLowerCase(),
          institutionName: demo.institution_name,
          actionUrl: activationUrl,
          planName: `${plan.name} (Essai ${trialDays} jours)`,
        });
      }

      if (demo.prospect_id) {
        this.db
          .prepare(
            `UPDATE prospects SET follow_up_stage = 'essai_gratuit', converted_school_id = ?, updated_at = ? WHERE id = ?`
          )
          .run(schoolId, nowIso, demo.prospect_id);
      }

      const meetingNotes = normalizeText(input.meetingNotes, 1000);
      this.db
        .prepare(
          `UPDATE demo_requests
           SET status = 'essai_accorde',
               meeting_notes = COALESCE(NULLIF(?, ''), meeting_notes),
               updated_at = ?
           WHERE id = ?`
        )
        .run(meetingNotes, nowIso, demo.id);

      this.createAdminNotification({
        type: 'TRIAL_GRANTED',
        referenceCode: tenantId,
        message: `Essai gratuit ${trialDays}j accordé : ${demo.institution_name} (${plan.name})`,
        institutionName: demo.institution_name,
        targetLink: '/admin?tab=accounts',
        priority: 'normale',
      });

      this.logActivity({
        actorEmail: adminSession.email,
        actorRole: adminSession.roleCode,
        tenantId,
        entityType: 'subscription',
        entityId: subscriptionId,
        institutionName: demo.institution_name,
        action: 'TRIAL_APPROVED_FROM_DEMO',
        summary: `Essai gratuit de ${trialDays} jours accordé (${plan.name}, du ${startDate} au ${expirationDate}) suite à la démo ${demo.reference_code}`,
      });

      return {
        schoolId,
        tenantId,
        slug,
        subscriptionId,
        userId,
        activationUrl,
        trialDays,
        startDate,
        expirationDate,
        planCode: plan.code,
        planName: plan.name,
      };
    });

    await this.emailService.processQueue(10);
    return txResult;
  }

  async submitSchoolSubscriptionChangeRequest(
    session: AuthenticatedSession,
    input: {
      planId: string;
      billingCadence: BillingCadence | string;
      estimatedStudents?: number;
      campusCount?: number;
      comments?: string;
    }
  ) {
    const context = this.verifySchoolAccessFromSession(session);
    if (context.user.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'Seule la Direction peut soumettre une demande d’abonnement ou de changement de formule.'
      );
    }

    const schoolRow = this.db
      .prepare(`SELECT * FROM schools WHERE id = ?`)
      .get(context.school.id) as
      | {
          id: string;
          name: string;
          city: string | null;
          admin_email: string;
          contact_name: string;
          phone: string | null;
          institution_type: string;
          organization_structure: string;
        }
      | undefined;

    if (!schoolRow) {
      throw new SaasError(404, 'SCHOOL_NOT_FOUND', 'Établissement introuvable.');
    }

    return this.submitSubscriptionRequest({
      planId: input.planId,
      billingCadence: input.billingCadence,
      fullName: schoolRow.contact_name || context.user.fullName,
      roleTitle: 'Direction',
      email: schoolRow.admin_email || context.user.email,
      phone: schoolRow.phone && isValidPhone(schoolRow.phone) ? schoolRow.phone : '+212 5 22 00 00 00',
      city: schoolRow.city || undefined,
      institutionName: schoolRow.name,
      institutionType: schoolRow.institution_type,
      organizationStructure: schoolRow.organization_structure,
      estimatedStudents: input.estimatedStudents || context.subscription.maxStudents || 300,
      campusCount: input.campusCount || 1,
      billingCountry: 'Maroc',
      comments: input.comments,
      privacyAccepted: true,
      sourceSchoolId: schoolRow.id,
    });
  }

  listSchoolSubscriptionRequests(session: AuthenticatedSession) {
    const context = this.verifySchoolAccessFromSession(session);
    return this.db
      .prepare(
        `SELECT id, reference_code, plan_code, plan_name_snapshot, billing_cadence, billing_cycle_months,
                estimated_students, campus_count, quoted_unit_monthly_mad, quoted_total_mad,
                status, comments, created_at, updated_at
         FROM subscription_requests
         WHERE source_school_id = ? OR lower(email) = lower(?)
         ORDER BY created_at DESC LIMIT 25`
      )
      .all(context.school.id, context.user.email);
  }

  // =========================================================================
  // 2. SUPER ADMIN AUTHENTICATION & SESSIONS
  // =========================================================================

  getSuperAdminAuthStatus(): { claimed: boolean; envConfigured: boolean } {
    const envPass = process.env.SUPER_ADMIN_PASSWORD?.trim();
    const row = this.db
      .prepare(`SELECT id FROM users WHERE role_code = 'super_admin' LIMIT 1`)
      .get() as { id: string } | undefined;
    return {
      claimed: Boolean(row),
      envConfigured: Boolean(envPass && envPass.length >= 6),
    };
  }

  claimOrLoginSuperAdmin(params: {
    email: string;
    password: string;
    fullName?: string;
    mode: 'claim' | 'login';
  }): {
    token: string;
    user: { id: string; email: string; fullName: string; roleCode: 'super_admin' | 'agent_support' };
  } {
    const email = normalizeText(params.email, 180).toLowerCase();
    const password = params.password || '';
    if (!isValidEmail(email) || password.length < 8) {
      throw new SaasError(
        400,
        'INVALID_CREDENTIALS',
        'Email invalide ou mot de passe trop court (8 caractères minimum).'
      );
    }

    const envPass = process.env.SUPER_ADMIN_PASSWORD?.trim();
    const existingAdmin = this.db
      .prepare(`SELECT * FROM users WHERE role_code = 'super_admin' LIMIT 1`)
      .get() as
      | {
          id: string;
          email: string;
          full_name: string;
          password_hash: string | null;
        }
      | undefined;

    if (params.mode === 'claim') {
      if (existingAdmin) {
        throw new SaasError(
          409,
          'ADMIN_ALREADY_CLAIMED',
          'Le compte Super Admin est déjà initialisé. Utilisez la connexion.'
        );
      }
      const userId = generateId('usr');
      const now = new Date().toISOString();
      const fullName = normalizeText(params.fullName, 120) || 'Super Admin EduSmart';
      const passwordHash = hashPassword(password);

      this.db
        .prepare(
          `INSERT INTO users (id, email, full_name, role_code, tenant_id, password_hash, status, created_at, updated_at)
           VALUES (?, ?, ?, 'super_admin', NULL, ?, 'active', ?, ?)`
        )
        .run(userId, email, fullName, passwordHash, now, now);

      const sessionToken = this.createSession(userId, 'super_admin', null);
      return {
        token: sessionToken,
        user: { id: userId, email, fullName, roleCode: 'super_admin' },
      };
    }

    // Mode login
    if (envPass && envPass.length >= 6 && password === envPass) {
      // S'assurer que l'enregistrement super_admin existe
      let admin = existingAdmin;
      if (!admin) {
        const userId = generateId('usr');
        const now = new Date().toISOString();
        this.db
          .prepare(
            `INSERT INTO users (id, email, full_name, role_code, tenant_id, password_hash, status, created_at, updated_at)
             VALUES (?, ?, 'Super Admin EduSmart', 'super_admin', NULL, ?, 'active', ?, ?)`
          )
          .run(userId, email, hashPassword(password), now, now);
        admin = {
          id: userId,
          email,
          full_name: 'Super Admin EduSmart',
          password_hash: null,
        };
      }
      const sessionToken = this.createSession(admin.id, 'super_admin', null);
      return {
        token: sessionToken,
        user: {
          id: admin.id,
          email: admin.email,
          fullName: admin.full_name,
          roleCode: 'super_admin',
        },
      };
    }

    const adminByEmail = this.db
      .prepare(`SELECT * FROM users WHERE lower(email) = lower(?) AND role_code = 'super_admin'`)
      .get(email) as
      | {
          id: string;
          email: string;
          full_name: string;
          password_hash: string | null;
        }
      | undefined;

    if (adminByEmail && adminByEmail.password_hash && verifyPassword(password, adminByEmail.password_hash)) {
      const sessionToken = this.createSession(adminByEmail.id, 'super_admin', null);
      return {
        token: sessionToken,
        user: {
          id: adminByEmail.id,
          email: adminByEmail.email,
          fullName: adminByEmail.full_name,
          roleCode: 'super_admin',
        },
      };
    }

    // Authentification des Agents Support (table support_agents) sur le portail Backoffice
    const agent = this.db
      .prepare(`SELECT id, email, full_name, role, password_hash, status FROM support_agents WHERE lower(email) = lower(?)`)
      .get(email) as
      | {
          id: string;
          email: string;
          full_name: string;
          role: 'super_admin' | 'agent_support';
          password_hash: string;
          status: string;
        }
      | undefined;

    if (agent) {
      if (agent.status !== 'active') {
        throw new SaasError(403, 'AGENT_INACTIVE', 'Ce compte agent support est désactivé.');
      }
      if (!verifyPassword(password, agent.password_hash)) {
        throw new SaasError(401, 'INVALID_CREDENTIALS', 'Identifiants Support incorrects.');
      }
      const sessionId = generateId('supsess');
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 12).toISOString();
      this.db
        .prepare(
          `INSERT INTO support_sessions (id, agent_id, role_code, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(sessionId, agent.id, agent.role, expiresAt, now.toISOString());

      return {
        token: signSessionToken(sessionId),
        user: {
          id: agent.id,
          email: agent.email,
          fullName: agent.full_name,
          roleCode: agent.role,
        },
      };
    }

    throw new SaasError(401, 'INVALID_CREDENTIALS', 'Identifiants Super Admin incorrects.');
  }

  private createSession(
    userId: string,
    roleCode: 'super_admin' | 'school_admin' | 'school_staff',
    tenantId: string | null
  ): string {
    const sessionId = generateId('sess');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 12).toISOString();
    this.db
      .prepare(
        `INSERT INTO sessions (id, user_id, role_code, tenant_id, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(sessionId, userId, roleCode, tenantId, expiresAt, now.toISOString());
    return signSessionToken(sessionId);
  }

  authenticateBearer(authHeader?: string): AuthenticatedSession {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new SaasError(401, 'UNAUTHORIZED', 'Authentification requise.');
    }
    const rawToken = authHeader.slice(7).trim();
    const sessionId = verifySignedSessionToken(rawToken);
    if (!sessionId) {
      throw new SaasError(401, 'INVALID_SESSION', 'Jeton de session invalide.');
    }

    if (sessionId.startsWith('supsess_')) {
      const supRow = this.db
        .prepare(
          `SELECT ss.id AS session_id, ss.agent_id, ss.role_code, ss.expires_at,
                  sa.email, sa.full_name, sa.status AS agent_status
           FROM support_sessions ss
           JOIN support_agents sa ON sa.id = ss.agent_id
           WHERE ss.id = ?`
        )
        .get(sessionId) as
        | {
            session_id: string;
            agent_id: string;
            role_code: 'super_admin' | 'agent_support';
            expires_at: string;
            email: string;
            full_name: string;
            agent_status: string;
          }
        | undefined;

      if (!supRow) {
        throw new SaasError(401, 'SESSION_NOT_FOUND', 'Session expirée ou introuvable.');
      }
      if (new Date(supRow.expires_at).getTime() <= Date.now()) {
        this.db.prepare('DELETE FROM support_sessions WHERE id = ?').run(supRow.session_id);
        throw new SaasError(401, 'SESSION_EXPIRED', 'Votre session a expiré. Veuillez vous reconnecter.');
      }
      if (supRow.agent_status !== 'active') {
        throw new SaasError(403, 'USER_INACTIVE', 'Ce compte agent support n’est pas actif.');
      }
      return {
        sessionId: supRow.session_id,
        userId: supRow.agent_id,
        email: supRow.email,
        fullName: supRow.full_name,
        roleCode: supRow.role_code,
        tenantId: null,
      };
    }

    const row = this.db
      .prepare(
        `SELECT s.id AS session_id, s.user_id, s.role_code, s.tenant_id, s.expires_at,
                u.email, u.full_name, u.status AS user_status
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`
      )
      .get(sessionId) as
      | {
          session_id: string;
          user_id: string;
          role_code: 'super_admin' | 'school_admin' | 'school_staff';
          tenant_id: string | null;
          expires_at: string;
          email: string;
          full_name: string;
          user_status: string;
        }
      | undefined;

    if (!row) {
      throw new SaasError(401, 'SESSION_NOT_FOUND', 'Session expirée ou introuvable.');
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
      throw new SaasError(401, 'SESSION_EXPIRED', 'Votre session a expiré. Veuillez vous reconnecter.');
    }

    if (row.user_status !== 'active') {
      throw new SaasError(403, 'USER_INACTIVE', 'Ce compte utilisateur n’est pas actif.');
    }

    return {
      sessionId: row.session_id,
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      roleCode: row.role_code,
      tenantId: row.tenant_id,
    };
  }

  logoutSession(authHeader?: string): void {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return;
    const sessionId = verifySignedSessionToken(authHeader.slice(7).trim());
    if (sessionId) {
      if (sessionId.startsWith('supsess_')) {
        this.db.prepare('DELETE FROM support_sessions WHERE id = ?').run(sessionId);
      } else {
        this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
      }
    }
  }

  // =========================================================================
  // 3. CONVERSION PROSPECT / SOUSCRIPTION -> CLIENT + COMPTE ÉCOLE + INVITATION
  // =========================================================================

  async convertToClientAccount(
    adminSession: AuthenticatedSession,
    input: {
      prospectId?: string;
      subscriptionRequestId?: string;
      demoRequestId?: string;
      institutionName: string;
      contactName: string;
      email: string;
      phone: string;
      city?: string;
      institutionType?: string;
      organizationStructure?: string;
      planCode: string;
      billingCadence: BillingCadence | string;
      startDate: string;
      renewalDate?: string;
      paymentStatus: 'en_attente' | 'confirme' | 'paye';
      estimatedStudents?: number;
      customPriceMad?: number;
      upgradeSchoolId?: string;
    },
    requestOrigin?: string
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const institutionName = normalizeText(input.institutionName, 180);
    const contactName = normalizeText(input.contactName, 120);
    const email = normalizeText(input.email, 180).toLowerCase();
    const phone = normalizeText(input.phone, 40);
    const city = normalizeText(input.city, 80);
    const { institutionType, organizationStructure } = normalizeInstitutionAndStructure(
      normalizeText(input.institutionType, 60),
      normalizeText(input.organizationStructure, 60)
    );
    const plan = this.getPlanRow(input.planCode);
    const cadence = normalizeBillingCadence(input.billingCadence);

    if (institutionName.length < 2 || contactName.length < 2 || !isValidEmail(email)) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Nom d’établissement, responsable et email valides requis.'
      );
    }

    const baseUrl = getAppBaseUrl(requestOrigin);
    const instTypeMeta = this.getInstitutionTypeRow(institutionType);
    const defaultLevels = instTypeMeta
      ? (JSON.parse(instTypeMeta.default_levels_json || '[]') as string[])
      : ['Primaire', 'Collège', 'Lycée'];

    const txResult = this.runInTransaction(() => {
      let targetSchoolId: string | null = input.upgradeSchoolId || null;
      if (!targetSchoolId && input.subscriptionRequestId) {
        const reqRow = this.db
          .prepare(`SELECT source_school_id FROM subscription_requests WHERE id = ?`)
          .get(input.subscriptionRequestId) as { source_school_id: string | null } | undefined;
        if (reqRow?.source_school_id) {
          targetSchoolId = reqRow.source_school_id;
        }
      }

      const existingSchool = this.db
        .prepare(
          `SELECT id, tenant_id, name, slug FROM schools
           WHERE lower(name) = lower(?) OR lower(admin_email) = lower(?)
           LIMIT 1`
        )
        .get(institutionName, email) as
        | { id: string; tenant_id: string; name: string; slug: string }
        | undefined;

      // Autoriser la mise à niveau si la demande provient d'un compte déjà existant (ex. essai gratuit -> abonnement payant)
      if (existingSchool && existingSchool.id !== targetSchoolId) {
        throw new SaasError(
          409,
          'DUPLICATE_SCHOOL',
          `Un compte établissement existe déjà pour « ${existingSchool.name} » (${existingSchool.tenant_id}).`
        );
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const isPaidOrConfirmed = input.paymentStatus === 'confirme' || input.paymentStatus === 'paye';
      const schoolStatus = isPaidOrConfirmed ? 'actif' : 'en_attente';
      const subStatus: SubscriptionStatus = isPaidOrConfirmed ? 'actif' : 'en_attente';

      const cycleMonths = getCycleMonths(cadence);
      const startDate =
        typeof input.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
          ? input.startDate.trim()
          : nowIso.slice(0, 10);
      const renewalDate =
        typeof input.renewalDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.renewalDate.trim())
          ? input.renewalDate.trim()
          : addCalendarMonthsIso(startDate, cycleMonths);
      const expirationDate = renewalDate;
      const graceRow = this.db
        .prepare(`SELECT value FROM system_settings WHERE key = 'grace_period_days'`)
        .get() as { value: string } | undefined;
      const graceDays = Math.max(0, parseInt(graceRow?.value || '7', 10) || 7);

      const pricing = computeCyclePricing(
        {
          isCustomQuote: Boolean(plan.is_custom_quote),
          monthlyPriceMad: plan.monthly_price_eur,
          quarterlyMonthlyPriceMad: plan.quarterly_monthly_price_eur,
          annualMonthlyPriceMad: plan.annual_monthly_price_eur,
        },
        cadence
      );

      const hasNegotiatedPrice =
        typeof input.customPriceMad === 'number' && Number.isFinite(input.customPriceMad) && input.customPriceMad >= 0;
      const monthlyRate = hasNegotiatedPrice
        ? Math.round(Number(input.customPriceMad) * 100) / 100
        : pricing.unitMonthlyMad;

      let schoolId: string;
      let tenantId: string;
      let slug: string;
      let userId: string | null = null;
      let invitationId: string | null = null;
      let activationUrl: string | null = null;

      if (existingSchool && existingSchool.id === targetSchoolId) {
        schoolId = existingSchool.id;
        tenantId = existingSchool.tenant_id;
        slug = existingSchool.slug;

        this.db
          .prepare(
            `UPDATE schools
             SET plan_code = ?, status = ?, activated_at = COALESCE(activated_at, ?), expires_at = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(plan.code, schoolStatus, isPaidOrConfirmed ? nowIso : null, expirationDate, nowIso, schoolId);
      } else {
        const existingUser = this.db
          .prepare(`SELECT id FROM users WHERE lower(email) = lower(?) LIMIT 1`)
          .get(email) as { id: string } | undefined;

        if (existingUser) {
          throw new SaasError(
            409,
            'DUPLICATE_USER',
            `L’adresse email ${email} est déjà associée à un compte utilisateur.`
          );
        }

        schoolId = generateId('sch');
        tenantId = `ten_${createSlug(institutionName).slice(0, 18)}_${generateId('x').slice(-4)}`;
        const baseSlug = createSlug(institutionName);
        const slugCollision = this.db
          .prepare('SELECT id FROM schools WHERE slug = ?')
          .get(baseSlug);
        slug = slugCollision ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

        this.db
          .prepare(
            `INSERT INTO schools (
              id, tenant_id, name, slug, city, institution_type, organization_structure,
              admin_email, contact_name, phone, plan_code, status, activated_at, expires_at,
              settings_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            schoolId,
            tenantId,
            institutionName,
            slug,
            city || null,
            institutionType,
            organizationStructure,
            email,
            contactName,
            phone || null,
            plan.code,
            schoolStatus,
            isPaidOrConfirmed ? nowIso : null,
            expirationDate,
            JSON.stringify({
              estimatedStudents: input.estimatedStudents || plan.max_students,
              illustrativeDomain: `${slug}.app.edusmartai.ma`,
              language: 'fr',
              currency: 'MAD',
              defaultLevels,
            }),
            nowIso,
            nowIso
          );

        userId = generateId('usr');
        this.db
          .prepare(
            `INSERT INTO users (
              id, email, full_name, role_code, tenant_id, password_hash, status, created_at, updated_at
            ) VALUES (?, ?, ?, 'school_admin', ?, NULL, 'pending_activation', ?, ?)`
          )
          .run(userId, email, contactName, tenantId, nowIso, nowIso);

        this.db
          .prepare(
            `INSERT INTO school_users (
              id, user_id, tenant_id, email, full_name, school_role, teacher_id, status, invited_by_user_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'direction', NULL, 'pending_activation', ?, ?, ?)`
          )
          .run(generateId('su'), userId, tenantId, email, contactName, adminSession.userId, nowIso, nowIso);

        const { rawToken, tokenHash } = generateOpaqueToken();
        invitationId = generateId('inv');
        const inviteExpiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 48).toISOString();
        this.db
          .prepare(
            `INSERT INTO invitations (
              id, user_id, school_id, tenant_id, email, purpose, token_hash, expires_at, used_at, created_at
            ) VALUES (?, ?, ?, ?, ?, 'account_activation', ?, ?, NULL, ?)`
          )
          .run(invitationId, userId, schoolId, tenantId, email, tokenHash, inviteExpiresAt, nowIso);

        this.seedIsolatedSchoolWorkspace(tenantId, nowIso);
        activationUrl = `${baseUrl}/activate?token=${encodeURIComponent(rawToken)}`;

        this.emailService.enqueue({
          idempotencyKey: `invite_${invitationId}`,
          eventType: 'account_invitation',
          recipientEmail: email,
          institutionName,
          actionUrl: activationUrl,
          planName: plan.name,
        });
      }

      // Associer le prospect existant
      const prospectId = input.prospectId;
      if (prospectId) {
        this.db
          .prepare(
            `UPDATE prospects SET follow_up_stage = 'active', converted_school_id = ?, updated_at = ? WHERE id = ?`
          )
          .run(schoolId, nowIso, prospectId);
      } else {
        const linked = this.db
          .prepare(`SELECT id FROM prospects WHERE lower(email) = lower(?) LIMIT 1`)
          .get(email) as { id: string } | undefined;
        if (linked) {
          this.db
            .prepare(
              `UPDATE prospects SET follow_up_stage = 'active', converted_school_id = ?, updated_at = ? WHERE id = ?`
            )
            .run(schoolId, nowIso, linked.id);
        }
      }

      if (input.subscriptionRequestId) {
        const existingReq = this.db
          .prepare(`SELECT history_json FROM subscription_requests WHERE id = ?`)
          .get(input.subscriptionRequestId) as { history_json: string | null } | undefined;
        let history: Array<{ at: string; actor: string; status: string; note?: string }> = [];
        try {
          const parsed = JSON.parse(existingReq?.history_json || '[]');
          if (Array.isArray(parsed)) history = parsed;
        } catch {
          history = [];
        }
        const finalReqStatus: SubscriptionRequestStatus = isPaidOrConfirmed ? 'actif' : 'en_attente_de_paiement';
        history.push({
          at: nowIso,
          actor: adminSession.email,
          status: finalReqStatus,
          note: isPaidOrConfirmed ? `Abonnement activé (${plan.name})` : `Compte créé en attente de paiement`,
        });
        this.db
          .prepare(
            `UPDATE subscription_requests SET status = ?, converted_school_id = ?, history_json = ?, updated_at = ? WHERE id = ?`
          )
          .run(finalReqStatus, schoolId, JSON.stringify(history.slice(-30)), nowIso, input.subscriptionRequestId);
      }

      if (input.demoRequestId) {
        this.db
          .prepare(`UPDATE demo_requests SET status = 'active', updated_at = ? WHERE id = ?`)
          .run(nowIso, input.demoRequestId);
      }

      const subscriptionId = generateId('sub');
      this.db
        .prepare(
          `INSERT INTO subscriptions (
            id, school_id, tenant_id, plan_code, price_eur, billing_cadence, status,
            start_date, renewal_date, expiration_date, grace_period_days,
            activated_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          subscriptionId,
          schoolId,
          tenantId,
          plan.code,
          monthlyRate,
          cadence,
          subStatus,
          startDate,
          renewalDate,
          expirationDate,
          graceDays,
          isPaidOrConfirmed ? nowIso : null,
          nowIso,
          nowIso
        );

      const amountExclTax = Math.round(monthlyRate * cycleMonths * 100) / 100;
      const taxRate = 20;
      const amountInclTax = Math.round(amountExclTax * (1 + taxRate / 100) * 100) / 100;
      const paymentId = generateId('pay');
      const invoiceNumber = generateReferenceCode('FAC');

      this.db
        .prepare(
          `INSERT INTO payments (
            id, invoice_number, subscription_id, school_id, tenant_id, plan_code, cadence,
            amount_excl_tax_eur, tax_rate_percent, amount_incl_tax_eur, status, due_date, paid_at,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          paymentId,
          invoiceNumber,
          subscriptionId,
          schoolId,
          tenantId,
          plan.code,
          cadence,
          amountExclTax,
          taxRate,
          amountInclTax,
          input.paymentStatus,
          addDaysIso(now, 15),
          input.paymentStatus === 'paye' ? nowIso.slice(0, 10) : null,
          nowIso,
          nowIso
        );

      this.createAdminNotification({
        type: 'ACCOUNT_ACTIVATED',
        referenceCode: tenantId,
        message: `Établissement activé : ${institutionName} (${plan.name} · ${cadence})`,
        institutionName,
        targetLink: '/admin?tab=accounts',
        priority: 'normale',
      });

      this.logActivity({
        actorEmail: adminSession.email,
        actorRole: adminSession.roleCode,
        tenantId,
        entityType: 'school',
        entityId: schoolId,
        institutionName,
        action: 'PROSPECT_CONVERTED_TO_CLIENT',
        summary: `Abonnement ${plan.name} (${cadence}, ${subStatus}, fin ${expirationDate}) configuré pour ${tenantId}`,
      });

      this.emailService.enqueue({
        idempotencyKey: `sub_validated_${subscriptionId}`,
        eventType: 'subscription_validated',
        recipientEmail: email,
        institutionName,
        referenceCode: invoiceNumber,
        planName: plan.name,
      });

      return {
        schoolId,
        tenantId,
        slug,
        subscriptionId,
        invoiceNumber,
        userId,
        invitationId,
        activationUrl,
        billingCadence: cadence,
        expirationDate,
      };
    });

    await this.emailService.processQueue(10);
    return txResult;
  }

  private seedIsolatedSchoolWorkspace(tenantId: string, nowIso: string): void {
    const insertClass = this.db.prepare(
      `INSERT INTO school_classes (id, tenant_id, name, level, students_count, teacher_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insertClass.run(generateId('cls'), tenantId, 'Terminale Sciences A', 'Lycée', 32, 'Mme El Amrani', nowIso);
    insertClass.run(generateId('cls'), tenantId, 'Première Économie B', 'Lycée', 28, 'M. Benjelloun', nowIso);

    const insertStudent = this.db.prepare(
      `INSERT INTO school_students (id, tenant_id, full_name, class_name, attendance_rate, tuition_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insertStudent.run(generateId('stu'), tenantId, 'Salma Berrada', 'Terminale Sciences A', 97.5, 'à jour', nowIso);
    insertStudent.run(generateId('stu'), tenantId, 'Youssef Tazi', 'Première Économie B', 93.0, 'échéance en cours', nowIso);
  }

  async resendInvitation(
    adminSession: AuthenticatedSession,
    schoolId: string,
    requestOrigin?: string
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const school = this.db
      .prepare('SELECT * FROM schools WHERE id = ?')
      .get(schoolId) as
      | {
          id: string;
          tenant_id: string;
          name: string;
          admin_email: string;
        }
      | undefined;

    if (!school) {
      throw new SaasError(404, 'SCHOOL_NOT_FOUND', 'Établissement introuvable.');
    }

    const user = this.db
      .prepare(`SELECT * FROM users WHERE tenant_id = ? AND role_code = 'school_admin' LIMIT 1`)
      .get(school.tenant_id) as { id: string; email: string } | undefined;

    if (!user) {
      throw new SaasError(404, 'ADMIN_USER_NOT_FOUND', 'Compte administrateur école introuvable.');
    }

    const baseUrl = getAppBaseUrl(requestOrigin);

    const result = this.runInTransaction(() => {
      const now = new Date();
      const nowIso = now.toISOString();

      // Invalider les anciens jetons d'activation non utilisés
      this.db
        .prepare(
          `UPDATE invitations SET used_at = ? WHERE user_id = ? AND purpose = 'account_activation' AND used_at IS NULL`
        )
        .run(nowIso, user.id);

      const { rawToken, tokenHash } = generateOpaqueToken();
      const invitationId = generateId('inv');
      const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 48).toISOString();

      this.db
        .prepare(
          `INSERT INTO invitations (
            id, user_id, school_id, tenant_id, email, purpose, token_hash, expires_at, used_at, created_at
          ) VALUES (?, ?, ?, ?, ?, 'account_activation', ?, ?, NULL, ?)`
        )
        .run(invitationId, user.id, school.id, school.tenant_id, user.email, tokenHash, expiresAt, nowIso);

      const activationUrl = `${baseUrl}/activate?token=${encodeURIComponent(rawToken)}`;

      this.emailService.enqueue({
        idempotencyKey: `invite_resend_${invitationId}`,
        eventType: 'account_invitation',
        recipientEmail: user.email,
        institutionName: school.name,
        actionUrl: activationUrl,
      });

      this.logActivity({
        actorEmail: adminSession.email,
        actorRole: adminSession.roleCode,
        tenantId: school.tenant_id,
        entityType: 'invitation',
        entityId: invitationId,
        institutionName: school.name,
        action: 'INVITATION_RESENT',
        summary: `Invitation renvoyée à ${user.email}`,
      });

      return { invitationId, activationUrl, email: user.email };
    });

    await this.emailService.processQueue(5);
    return result;
  }

  // =========================================================================
  // 4. ACTIVATION DU COMPTE ÉCOLE & AUTHENTIFICATION ÉTABLISSEMENT
  // =========================================================================

  verifyInvitationToken(rawToken: string, expectedPurpose: 'account_activation' | 'password_reset') {
    if (!rawToken || rawToken.length < 16) {
      throw new SaasError(400, 'INVALID_TOKEN', 'Lien de sécurité invalide.');
    }
    const tokenHash = hashToken(rawToken);
    const inv = this.db
      .prepare(
        `SELECT i.*, s.name AS school_name, s.plan_code
         FROM invitations i
         LEFT JOIN schools s ON s.id = i.school_id
         WHERE i.token_hash = ? AND i.purpose = ?`
      )
      .get(tokenHash, expectedPurpose) as
      | {
          id: string;
          user_id: string;
          school_id: string | null;
          tenant_id: string | null;
          email: string;
          expires_at: string;
          used_at: string | null;
          school_name: string | null;
          plan_code: string | null;
        }
      | undefined;

    if (!inv) {
      throw new SaasError(404, 'TOKEN_NOT_FOUND', 'Ce lien est invalide ou introuvable.');
    }
    if (inv.used_at) {
      throw new SaasError(410, 'TOKEN_ALREADY_USED', 'Ce lien a déjà été utilisé.');
    }
    if (new Date(inv.expires_at).getTime() <= Date.now()) {
      throw new SaasError(410, 'TOKEN_EXPIRED', 'Ce lien temporaire a expiré.');
    }

    return {
      invitationId: inv.id,
      email: inv.email,
      schoolName: inv.school_name || 'Votre établissement',
      planCode: inv.plan_code || 'business',
      tenantId: inv.tenant_id,
    };
  }

  async completeInvitationWithPassword(
    rawToken: string,
    password: string,
    purpose: 'account_activation' | 'password_reset'
  ) {
    if (!password || password.length < 8) {
      throw new SaasError(
        400,
        'WEAK_PASSWORD',
        'Le mot de passe doit contenir au moins 8 caractères.'
      );
    }

    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();

    const result = this.runInTransaction(() => {
      const inv = this.db
        .prepare(
          `SELECT i.*, s.name AS school_name
           FROM invitations i
           LEFT JOIN schools s ON s.id = i.school_id
           WHERE i.token_hash = ? AND i.purpose = ?`
        )
        .get(tokenHash, purpose) as
        | {
            id: string;
            user_id: string;
            school_id: string | null;
            tenant_id: string | null;
            email: string;
            expires_at: string;
            used_at: string | null;
            school_name: string | null;
          }
        | undefined;

      if (!inv) {
        throw new SaasError(404, 'TOKEN_NOT_FOUND', 'Lien d’activation invalide.');
      }
      if (inv.used_at) {
        throw new SaasError(410, 'TOKEN_ALREADY_USED', 'Ce lien a déjà été utilisé.');
      }
      if (new Date(inv.expires_at).getTime() <= Date.now()) {
        throw new SaasError(410, 'TOKEN_EXPIRED', 'Ce lien temporaire a expiré.');
      }

      const passwordHash = hashPassword(password);

      this.db
        .prepare(
          `UPDATE users SET password_hash = ?, status = 'active', updated_at = ? WHERE id = ?`
        )
        .run(passwordHash, nowIso, inv.user_id);

      this.db
        .prepare(
          `UPDATE school_users SET status = 'active', updated_at = ? WHERE user_id = ?`
        )
        .run(nowIso, inv.user_id);

      this.db
        .prepare(`UPDATE invitations SET used_at = ? WHERE id = ?`)
        .run(nowIso, inv.id);

      if (purpose === 'account_activation') {
        this.emailService.enqueue({
          idempotencyKey: `welcome_${inv.user_id}`,
          eventType: 'welcome_school',
          recipientEmail: inv.email,
          institutionName: inv.school_name || 'Votre établissement',
        });
      }

      this.logActivity({
        actorEmail: inv.email,
        actorRole: 'school_admin',
        tenantId: inv.tenant_id,
        entityType: 'user',
        entityId: inv.user_id,
        institutionName: inv.school_name || inv.email,
        action: purpose === 'account_activation' ? 'SCHOOL_ACCOUNT_ACTIVATED' : 'PASSWORD_RESET_COMPLETED',
        summary:
          purpose === 'account_activation'
            ? `Compte administrateur activé pour ${inv.email}`
            : `Mot de passe réinitialisé pour ${inv.email}`,
      });

      return { email: inv.email, schoolName: inv.school_name };
    });

    await this.emailService.processQueue(5);
    return result;
  }

  loginSchoolUser(emailRaw: string, password: string) {
    const email = normalizeText(emailRaw, 180).toLowerCase();
    if (!isValidEmail(email) || !password) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Email et mot de passe requis.');
    }

    const user = this.db
      .prepare(`SELECT * FROM users WHERE lower(email) = lower(?)`)
      .get(email) as
      | {
          id: string;
          email: string;
          full_name: string;
          role_code: 'super_admin' | 'school_admin' | 'school_staff';
          tenant_id: string | null;
          password_hash: string | null;
          status: string;
        }
      | undefined;

    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      throw new SaasError(401, 'INVALID_CREDENTIALS', 'Email ou mot de passe incorrect.');
    }

    if (user.role_code === 'super_admin' || !user.tenant_id) {
      throw new SaasError(
        403,
        'WRONG_PORTAL',
        'Ce compte n’est pas rattaché à un établissement scolaire.'
      );
    }

    if (user.status === 'pending_activation') {
      throw new SaasError(
        403,
        'ACCOUNT_PENDING',
        'Votre compte n’est pas encore activé. Utilisez le lien reçu par email.'
      );
    }

    if (user.status !== 'active') {
      throw new SaasError(403, 'ACCOUNT_SUSPENDED', 'Votre compte utilisateur est suspendu.');
    }

    const schoolUserRow = this.db
      .prepare(`SELECT status, school_role FROM school_users WHERE user_id = ?`)
      .get(user.id) as { status: string; school_role: string } | undefined;

    if (schoolUserRow) {
      if (schoolUserRow.status === 'inactive') {
        throw new SaasError(
          403,
          'SCHOOL_USER_INACTIVE',
          'Votre accès à cet établissement a été désactivé par la direction.'
        );
      }
      if (schoolUserRow.school_role === 'eleve') {
        throw new SaasError(
          403,
          'PORTAL_NOT_ENABLED',
          'L’espace dédié Élèves est en cours de déploiement pour votre établissement.'
        );
      }
    }

    const token = this.createSession(user.id, user.role_code, user.tenant_id);
    const context = this.verifySchoolAccessFromSession({
      sessionId: '',
      userId: user.id,
      email: user.email,
      fullName: user.full_name,
      roleCode: user.role_code,
      tenantId: user.tenant_id,
    });

    return {
      token,
      ...context,
    };
  }

  async requestSchoolPasswordReset(emailRaw: string, requestOrigin?: string) {
    const email = normalizeText(emailRaw, 180).toLowerCase();
    if (!isValidEmail(email)) {
      throw new SaasError(400, 'INVALID_EMAIL', 'Adresse email invalide.');
    }

    const user = this.db
      .prepare(
        `SELECT u.id, u.email, u.tenant_id, s.id AS school_id, s.name AS school_name
         FROM users u
         LEFT JOIN schools s ON s.tenant_id = u.tenant_id
         WHERE lower(u.email) = lower(?) AND u.role_code IN ('school_admin', 'school_staff')`
      )
      .get(email) as
      | {
          id: string;
          email: string;
          tenant_id: string | null;
          school_id: string | null;
          school_name: string | null;
        }
      | undefined;

    if (!user) {
      // Réponse neutre pour ne pas divulguer l'existence d'un compte
      return { accepted: true, previewResetUrl: null };
    }

    const baseUrl = getAppBaseUrl(requestOrigin);

    const resetUrl = this.runInTransaction(() => {
      const now = new Date();
      const nowIso = now.toISOString();
      this.db
        .prepare(
          `UPDATE invitations SET used_at = ? WHERE user_id = ? AND purpose = 'password_reset' AND used_at IS NULL`
        )
        .run(nowIso, user.id);

      const { rawToken, tokenHash } = generateOpaqueToken();
      const invId = generateId('rst');
      const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 2).toISOString();

      this.db
        .prepare(
          `INSERT INTO invitations (
            id, user_id, school_id, tenant_id, email, purpose, token_hash, expires_at, used_at, created_at
          ) VALUES (?, ?, ?, ?, ?, 'password_reset', ?, ?, NULL, ?)`
        )
        .run(invId, user.id, user.school_id, user.tenant_id, user.email, tokenHash, expiresAt, nowIso);

      const url = `${baseUrl}/school/reset-password?token=${encodeURIComponent(rawToken)}`;

      this.emailService.enqueue({
        idempotencyKey: `pwd_reset_${invId}`,
        eventType: 'password_reset',
        recipientEmail: user.email,
        institutionName: user.school_name || 'EduSmart AI',
        actionUrl: url,
      });

      return url;
    });

    await this.emailService.processQueue(5);
    return { accepted: true, previewResetUrl: resetUrl };
  }

  changeAuthenticatedPassword(
    session: AuthenticatedSession,
    currentPassword: string,
    newPassword: string
  ) {
    if (!currentPassword || !newPassword || newPassword.length < 8) {
      throw new SaasError(
        400,
        'WEAK_PASSWORD',
        'Le mot de passe actuel et un nouveau mot de passe (8 caractères minimum) sont requis.'
      );
    }

    const user = this.db
      .prepare(`SELECT id, email, password_hash, status FROM users WHERE id = ?`)
      .get(session.userId) as
      | { id: string; email: string; password_hash: string | null; status: string }
      | undefined;

    if (!user || user.status !== 'active' || !user.password_hash) {
      throw new SaasError(403, 'USER_INACTIVE', 'Compte utilisateur inactif.');
    }

    if (!verifyPassword(currentPassword, user.password_hash)) {
      throw new SaasError(401, 'INVALID_CURRENT_PASSWORD', 'Mot de passe actuel incorrect.');
    }

    const nextHash = hashPassword(newPassword);
    const nowIso = new Date().toISOString();
    this.db
      .prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`)
      .run(nextHash, nowIso, user.id);

    this.logActivity({
      actorEmail: user.email,
      actorRole: session.roleCode,
      tenantId: session.tenantId,
      entityType: 'user',
      entityId: user.id,
      institutionName: session.tenantId || 'EduSmart AI',
      action: 'PASSWORD_CHANGED',
      summary: `Mot de passe modifié par l’utilisateur ${user.email}`,
    });

    return { ok: true };
  }

  // =========================================================================
  // 5. VÉRIFICATION AUTOMATIQUE DES ACCÈS & FEATURE FLAGS CÔTÉ SERVEUR
  // =========================================================================

  verifySchoolAccessFromSession(session: AuthenticatedSession) {
    if (session.roleCode === 'super_admin' || !session.tenantId) {
      throw new SaasError(
        403,
        'SCHOOL_CONTEXT_REQUIRED',
        'Accès réservé aux comptes établissements authentifiés.'
      );
    }

    const school = this.db
      .prepare(`SELECT * FROM schools WHERE tenant_id = ?`)
      .get(session.tenantId) as
      | {
          id: string;
          tenant_id: string;
          name: string;
          slug: string;
          city: string | null;
          institution_type: string;
          organization_structure?: string;
          plan_code: PlanCode;
          status: string;
          activated_at: string | null;
          expires_at: string | null;
          settings_json: string;
        }
      | undefined;

    if (!school) {
      throw new SaasError(404, 'TENANT_NOT_FOUND', 'Établissement introuvable.');
    }

    const sub = this.db
      .prepare(
        `SELECT * FROM subscriptions WHERE school_id = ? ORDER BY created_at DESC LIMIT 1`
      )
      .get(school.id) as
      | {
          id: string;
          plan_code: PlanCode;
          price_eur: number;
          billing_cadence: BillingCadence;
          status: SubscriptionStatus;
          start_date: string;
          renewal_date: string;
          expiration_date: string;
          grace_period_days: number;
          trial_days?: number | null;
          trial_approved_at?: string | null;
          activated_at?: string | null;
          custom_features_json?: string | null;
          ai_quota_override?: number | null;
        }
      | undefined;

    if (!sub) {
      throw new SaasError(403, 'NO_SUBSCRIPTION', 'Aucun abonnement actif pour cet établissement.');
    }

    const plan = this.getPlanRow(sub.plan_code);
    const basePlanFeatures = filterImplementedFeaturesOnly(
      JSON.parse(plan.features_json || '[]') as string[]
    );

    let parsedOverride: { add?: string[]; remove?: string[] } | string[] | null = null;
    const effectivePlanFeatureSet = new Set<string>(basePlanFeatures);
    if (sub.custom_features_json) {
      try {
        const rawOverride = JSON.parse(sub.custom_features_json);
        if (Array.isArray(rawOverride)) {
          parsedOverride = filterImplementedFeaturesOnly(rawOverride.map(String));
          effectivePlanFeatureSet.clear();
          for (const k of parsedOverride) effectivePlanFeatureSet.add(k);
        } else if (rawOverride && typeof rawOverride === 'object') {
          const addList = Array.isArray(rawOverride.add)
            ? filterImplementedFeaturesOnly(rawOverride.add.map(String))
            : [];
          const removeList = Array.isArray(rawOverride.remove)
            ? rawOverride.remove.map(String)
            : [];
          parsedOverride = { add: addList, remove: removeList };
          for (const k of addList) effectivePlanFeatureSet.add(k);
          for (const k of removeList) effectivePlanFeatureSet.delete(k);
        }
      } catch {
        parsedOverride = null;
      }
    }

    const activePlanModules = expandFeaturesWithAliases(Array.from(effectivePlanFeatureSet));

    const nowMs = Date.now();
    const startMs = new Date(`${sub.start_date}T00:00:00Z`).getTime();
    const expMs = new Date(`${sub.expiration_date}T23:59:59Z`).getTime();
    const effectiveGraceDays = sub.status === 'essai_gratuit' ? 0 : sub.grace_period_days;
    const graceMs = expMs + effectiveGraceDays * 24 * 60 * 60 * 1000;

    let accessAllowed = false;
    let inGracePeriod = false;
    let restrictionReason: string | null = null;

    if (school.status === 'suspendu' || sub.status === 'suspendu' || sub.status === 'annule') {
      accessAllowed = false;
      restrictionReason =
        'Votre abonnement EduSmart AI est suspendu. Veuillez contacter notre équipe pour réactiver votre accès.';
    } else if (sub.status === 'en_attente') {
      accessAllowed = false;
      restrictionReason =
        'Votre abonnement est en attente de validation du paiement par notre équipe.';
    } else if (sub.status === 'essai_gratuit') {
      if (nowMs > expMs) {
        accessAllowed = false;
        restrictionReason =
          'Votre période d’essai gratuit EduSmart AI est arrivée à expiration.\n\nVos données sont conservées en sécurité. Contactez notre équipe pour activer votre abonnement.';
      } else {
        accessAllowed = true;
      }
    } else if (sub.status === 'expire' || nowMs > graceMs) {
      accessAllowed = false;
      restrictionReason =
        'Votre abonnement EduSmart AI est arrivé à expiration.\n\nVeuillez contacter notre équipe pour renouveler votre accès.';
    } else if (nowMs > expMs && nowMs <= graceMs) {
      accessAllowed = true;
      inGracePeriod = true;
    } else if (sub.status === 'actif') {
      accessAllowed = true;
    }

    const trialDaysTotal =
      sub.status === 'essai_gratuit'
        ? sub.trial_days || Math.max(1, Math.round((expMs - startMs) / 86_400_000))
        : null;
    const trialDaysRemaining =
      sub.status === 'essai_gratuit'
        ? accessAllowed
          ? Math.max(0, Math.ceil((expMs - nowMs) / 86_400_000))
          : 0
        : null;

    let schoolUser = this.db
      .prepare(`SELECT id, school_role, teacher_id, status FROM school_users WHERE user_id = ?`)
      .get(session.userId) as
      | {
          id: string;
          school_role: 'direction' | 'administration' | 'enseignant' | 'parent' | 'eleve';
          teacher_id: string | null;
          status: string;
        }
      | undefined;

    // Auto-synchronisation douce pour les comptes direction créés avant la migration School MVP
    if (!schoolUser) {
      const derivedRole = session.roleCode === 'school_admin' ? 'direction' : 'enseignant';
      const nowIso = new Date().toISOString();
      this.db
        .prepare(
          `INSERT OR IGNORE INTO school_users (
            id, user_id, tenant_id, email, full_name, school_role, teacher_id, status, invited_by_user_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'active', NULL, ?, ?)`
        )
        .run(
          generateId('su'),
          session.userId,
          session.tenantId,
          session.email.toLowerCase(),
          session.fullName,
          derivedRole,
          nowIso,
          nowIso
        );
      schoolUser = {
        id: '',
        school_role: derivedRole,
        teacher_id: null,
        status: 'active',
      };
    }

    if (schoolUser.status === 'inactive') {
      throw new SaasError(
        403,
        'SCHOOL_USER_INACTIVE',
        'Votre compte établissement a été désactivé par la direction.'
      );
    }

    // Intersecter les modules du plan avec le périmètre réel du rôle
    const rolePermitted = getRolePermittedModules(schoolUser.school_role);
    const roleFilteredFeatures = rolePermitted
      ? activePlanModules.filter((k) => rolePermitted.has(k))
      : activePlanModules;

    const normProfile = normalizeInstitutionAndStructure(
      school.institution_type,
      school.organization_structure
    );
    const instTypeRow = this.getInstitutionTypeRow(normProfile.institutionType);
    const structMeta =
      ORGANIZATION_STRUCTURES.find((s) => s.code === normProfile.organizationStructure) ||
      ORGANIZATION_STRUCTURES[0];

    const activePlanSet = new Set(activePlanModules);
    const lockedByPlanModules = SAAS_MODULE_CATALOG.filter(
      (m) =>
        m.implementationStatus === 'disponible' &&
        (m.applicableInstitutionTypes.includes('*') ||
          m.applicableInstitutionTypes.includes(normProfile.institutionType)) &&
        !activePlanSet.has(m.key)
    ).map((m) => m.key);

    const unavailableModules = SAAS_MODULE_CATALOG.filter(
      (m) =>
        m.implementationStatus === 'non_disponible' &&
        (m.applicableInstitutionTypes.includes('*') ||
          m.applicableInstitutionTypes.includes(normProfile.institutionType)) &&
        (!m.applicableStructures || m.applicableStructures.includes(normProfile.organizationStructure))
    ).map((m) => m.key);

    const aiMonthlyQuota =
      sub.ai_quota_override !== null && sub.ai_quota_override !== undefined
        ? Math.max(0, Number(sub.ai_quota_override) || 0)
        : Math.max(0, Number(plan.ai_monthly_quota) || 0);
    const aiUsedThisMonth = this.countMonthlyAiUsage(school.tenant_id);
    const aiRemainingThisMonth = Math.max(0, aiMonthlyQuota - aiUsedThisMonth);

    return {
      user: {
        id: session.userId,
        email: session.email,
        fullName: session.fullName,
        roleCode: session.roleCode,
        schoolRole: schoolUser.school_role,
        teacherId: schoolUser.teacher_id,
        tenantId: session.tenantId,
      },
      school: {
        id: school.id,
        tenantId: school.tenant_id,
        name: school.name,
        slug: school.slug,
        city: school.city,
        institutionType: normProfile.institutionType,
        institutionTypeLabel: instTypeRow?.label || normProfile.institutionType,
        organizationStructure: normProfile.organizationStructure,
        organizationStructureLabel: structMeta.label,
        status: school.status,
        settings: JSON.parse(school.settings_json || '{}'),
      },
      subscription: {
        id: sub.id,
        planCode: sub.plan_code,
        planName: plan.name,
        tierFamily: (plan.tier_family || 'business') as TierFamily,
        isCustomQuote: Boolean(plan.is_custom_quote),
        priceEur: sub.price_eur,
        monthlyPriceMad: sub.price_eur,
        currency: 'MAD',
        billingCadence: sub.billing_cadence,
        status: sub.status,
        startDate: sub.start_date,
        renewalDate: sub.renewal_date,
        expirationDate: sub.expiration_date,
        gracePeriodDays: sub.grace_period_days,
        trialDaysTotal,
        trialDaysRemaining,
        trialApprovedAt: sub.trial_approved_at || null,
        activatedAt: sub.activated_at || null,
        supportTier: (plan.support_tier || 'standard') as SupportTier,
        maxStudents: plan.max_students,
        aiMonthlyQuota,
        aiUsedThisMonth,
        aiRemainingThisMonth,
        customFeaturesOverride: parsedOverride,
      },
      accessAllowed,
      inGracePeriod,
      restrictionReason,
      allowedFeatures: accessAllowed ? roleFilteredFeatures : [],
      entitlements: {
        institutionType: normProfile.institutionType,
        institutionTypeLabel: instTypeRow?.label || normProfile.institutionType,
        organizationStructure: normProfile.organizationStructure,
        organizationStructureLabel: structMeta.label,
        planCode: plan.code,
        planName: plan.name,
        tierFamily: (plan.tier_family || 'business') as TierFamily,
        isCustomQuote: Boolean(plan.is_custom_quote),
        billingCadence: sub.billing_cadence,
        currency: 'MAD',
        monthlyPriceMad: sub.price_eur,
        supportTier: (plan.support_tier || 'standard') as SupportTier,
        maxStudents: plan.max_students,
        aiMonthlyQuota,
        aiUsedThisMonth,
        aiRemainingThisMonth,
        subscriptionStatus: sub.status,
        accessAllowed,
        inGracePeriod,
        schoolRole: schoolUser.school_role,
        activeModules: accessAllowed ? roleFilteredFeatures : [],
        planModules: accessAllowed ? activePlanModules : [],
        lockedByPlanModules,
        unavailableModules,
        customFeaturesOverride: parsedOverride,
      },
    };
  }

  requireSchoolFeature(session: AuthenticatedSession, requiredFeature: string) {
    if (!isModuleImplemented(requiredFeature)) {
      const mod = getModuleDefinition(requiredFeature);
      throw new SaasError(
        403,
        'MODULE_NOT_IMPLEMENTED',
        mod?.unavailableReason ||
          `Le module « ${requiredFeature} » est en préparation et n’est pas encore activable.`
      );
    }

    const context = this.verifySchoolAccessFromSession(session);
    if (!context.accessAllowed) {
      throw new SaasError(
        403,
        'SUBSCRIPTION_RESTRICTED',
        context.restrictionReason || 'Accès suspendu ou expiré.'
      );
    }

    if (!context.entitlements.planModules.includes(requiredFeature)) {
      const mod = getModuleDefinition(requiredFeature);
      throw new SaasError(
        403,
        'FEATURE_NOT_IN_PLAN',
        `La fonctionnalité « ${mod?.label || requiredFeature} » n’est pas incluse dans votre formule ${context.subscription.planName}.`
      );
    }

    if (!context.allowedFeatures.includes(requiredFeature)) {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        `Votre rôle (${context.user.schoolRole}) ne donne pas accès à cette fonctionnalité.`
      );
    }

    return context;
  }

  // =========================================================================
  // 6. MOTEUR D'ABONNEMENTS, CATALOGUE & CONFIGURATION SUPER ADMIN
  // =========================================================================

  listCatalog(options: { includeInactive?: boolean } = {}) {
    const planRows = this.db
      .prepare(
        options.includeInactive
          ? 'SELECT * FROM plans ORDER BY display_order ASC, monthly_price_eur ASC'
          : 'SELECT * FROM plans WHERE is_active = 1 ORDER BY display_order ASC, monthly_price_eur ASC'
      )
      .all() as unknown as PlanDefinitionRow[];

    const instRows = this.db
      .prepare(
        options.includeInactive
          ? 'SELECT * FROM institution_types ORDER BY is_system DESC, created_at ASC'
          : 'SELECT * FROM institution_types WHERE is_active = 1 ORDER BY is_system DESC, created_at ASC'
      )
      .all() as Array<{
      id: string;
      code: string;
      label: string;
      short_label: string;
      audience_label: string;
      default_levels_json: string;
      description: string;
      is_system: number;
      is_active: number;
    }>;

    return {
      currency: 'MAD' as const,
      plans: planRows.map((p) => {
        const quarterlyMonthly =
          p.quarterly_monthly_price_eur > 0
            ? p.quarterly_monthly_price_eur
            : p.is_custom_quote
            ? 0
            : Math.round(p.monthly_price_eur * 0.92);
        return {
          id: p.id,
          code: p.code,
          name: p.name,
          institutionType: p.institution_type || 'primaire_college_lycee',
          tierFamily: (p.tier_family || 'business') as TierFamily,
          monthlyPriceMad: p.monthly_price_eur,
          quarterlyMonthlyPriceMad: quarterlyMonthly,
          annualMonthlyPriceMad: p.annual_monthly_price_eur,
          monthlyPriceEur: p.monthly_price_eur,
          quarterlyMonthlyPriceEur: quarterlyMonthly,
          annualMonthlyPriceEur: p.annual_monthly_price_eur,
          maxStudents: p.max_students,
          aiMonthlyQuota: p.ai_monthly_quota || 0,
          supportTier: (p.support_tier || 'standard') as SupportTier,
          isCustomQuote: Boolean(p.is_custom_quote),
          isActive: p.is_active !== 0,
          displayOrder: p.display_order || 50,
          description: p.description || '',
          features: filterImplementedFeaturesOnly(JSON.parse(p.features_json || '[]') as string[]),
          plannedFeatures: JSON.parse(p.planned_features_json || '[]') as string[],
          currency: p.currency || 'MAD',
        };
      }),
      institutionTypes: instRows.map((t) => ({
        id: t.id,
        code: t.code,
        label: t.label,
        shortLabel: t.short_label,
        audienceLabel: t.audience_label,
        defaultLevels: JSON.parse(t.default_levels_json || '[]') as string[],
        description: t.description,
        isSystem: Boolean(t.is_system),
        isActive: Boolean(t.is_active),
      })),
      organizationStructures: ORGANIZATION_STRUCTURES,
      moduleCatalog: SAAS_MODULE_CATALOG,
    };
  }

  updatePlanConfig(
    adminSession: AuthenticatedSession,
    planCodeRaw: string,
    updates: {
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
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const plan = this.getPlanRow(planCodeRaw);

    let nextFeatures = JSON.parse(plan.features_json || '[]') as string[];
    if (Array.isArray(updates.features)) {
      const cleaned = Array.from(
        new Set(updates.features.filter((f): f is string => typeof f === 'string' && f.trim().length > 0))
      );
      if (cleaned.length === 0) {
        throw new SaasError(400, 'VALIDATION_ERROR', 'Au moins un module disponible doit être actif.');
      }
      for (const f of cleaned) {
        if (!isModuleImplemented(f)) {
          const mod = getModuleDefinition(f);
          throw new SaasError(
            400,
            'MODULE_NOT_IMPLEMENTED',
            mod?.unavailableReason ||
              `Impossible d’activer « ${f} » : ce module n’est pas encore développé.`
          );
        }
      }
      nextFeatures = cleaned;
    }

    const nextName = updates.name ? normalizeText(updates.name, 100) : plan.name;
    const nextMonthly =
      typeof updates.monthlyPriceMad === 'number' && Number.isFinite(updates.monthlyPriceMad) && updates.monthlyPriceMad >= 0
        ? Math.round(updates.monthlyPriceMad)
        : plan.monthly_price_eur;
    const nextQuarterly =
      typeof updates.quarterlyMonthlyPriceMad === 'number' &&
      Number.isFinite(updates.quarterlyMonthlyPriceMad) &&
      updates.quarterlyMonthlyPriceMad >= 0
        ? Math.round(updates.quarterlyMonthlyPriceMad)
        : plan.quarterly_monthly_price_eur || Math.round(nextMonthly * 0.92);
    const nextAnnual =
      typeof updates.annualMonthlyPriceMad === 'number' &&
      Number.isFinite(updates.annualMonthlyPriceMad) &&
      updates.annualMonthlyPriceMad >= 0
        ? Math.round(updates.annualMonthlyPriceMad)
        : plan.annual_monthly_price_eur;
    const nextMaxStudents =
      typeof updates.maxStudents === 'number' && Number.isFinite(updates.maxStudents) && updates.maxStudents >= 10
        ? Math.round(updates.maxStudents)
        : plan.max_students;
    const nextAiQuota =
      typeof updates.aiMonthlyQuota === 'number' && Number.isFinite(updates.aiMonthlyQuota) && updates.aiMonthlyQuota >= 0
        ? Math.round(updates.aiMonthlyQuota)
        : plan.ai_monthly_quota;
    const nextSupportTier: SupportTier =
      updates.supportTier && ['standard', 'prioritaire', 'dedie'].includes(updates.supportTier)
        ? updates.supportTier
        : (plan.support_tier as SupportTier) || 'standard';
    const nextDescription =
      typeof updates.description === 'string' ? normalizeText(updates.description, 400) : plan.description;
    const nextIsActive = typeof updates.isActive === 'boolean' ? (updates.isActive ? 1 : 0) : plan.is_active;
    const nextIsCustomQuote =
      typeof updates.isCustomQuote === 'boolean' ? (updates.isCustomQuote ? 1 : 0) : plan.is_custom_quote;

    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE plans SET
          name = ?, monthly_price_eur = ?, quarterly_monthly_price_eur = ?, annual_monthly_price_eur = ?,
          max_students = ?, ai_monthly_quota = ?, support_tier = ?,
          description = ?, is_active = ?, is_custom_quote = ?,
          features_json = ?, updated_at = ?
         WHERE code = ?`
      )
      .run(
        nextName,
        nextMonthly,
        nextQuarterly,
        nextAnnual,
        nextMaxStudents,
        nextAiQuota,
        nextSupportTier,
        nextDescription,
        nextIsActive,
        nextIsCustomQuote,
        JSON.stringify(nextFeatures),
        nowIso,
        plan.code
      );

    this.logActivity({
      actorEmail: adminSession.email,
      actorRole: adminSession.roleCode,
      entityType: 'plan',
      entityId: plan.code,
      institutionName: 'Plateforme',
      action: 'PLAN_CONFIG_UPDATED',
      summary: `Formule ${nextName} (${plan.code}) mise à jour : ${nextMonthly} MAD/mois, ${nextFeatures.length} modules actifs, quota IA ${nextAiQuota}/mois`,
    });

    return {
      ok: true,
      code: plan.code,
      name: nextName,
      monthlyPriceMad: nextMonthly,
      quarterlyMonthlyPriceMad: nextQuarterly,
      annualMonthlyPriceMad: nextAnnual,
      maxStudents: nextMaxStudents,
      aiMonthlyQuota: nextAiQuota,
      supportTier: nextSupportTier,
      features: nextFeatures,
      isActive: Boolean(nextIsActive),
      isCustomQuote: Boolean(nextIsCustomQuote),
    };
  }

  createCustomPlan(
    adminSession: AuthenticatedSession,
    input: {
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
    }
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const code = createSlug(input.code || input.name).replace(/-/g, '_');
    if (!/^[a-z0-9_]{3,50}$/.test(code)) {
      throw new SaasError(400, 'INVALID_CODE', 'Code formule invalide (3 à 50 caractères alphanumériques).');
    }
    const existing = this.db.prepare('SELECT id FROM plans WHERE code = ?').get(code);
    if (existing) {
      throw new SaasError(409, 'DUPLICATE_PLAN', `Une formule avec le code « ${code} » existe déjà.`);
    }

    const name = normalizeText(input.name, 100);
    if (name.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom de formule requis.');
    }

    const rawFeatures = Array.isArray(input.features)
      ? input.features.filter((f): f is string => typeof f === 'string')
      : [];
    if (rawFeatures.length === 0) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Sélectionnez au moins un module disponible.');
    }
    for (const f of rawFeatures) {
      if (!isModuleImplemented(f)) {
        throw new SaasError(
          400,
          'MODULE_NOT_IMPLEMENTED',
          `Impossible d’activer « ${f} » : module non développé.`
        );
      }
    }

    const instType =
      input.institutionType === 'all'
        ? 'all'
        : normalizeInstitutionAndStructure(input.institutionType).institutionType;
    const tierFamily: TierFamily = ['essentiel', 'business', 'premium', 'enterprise'].includes(
      String(input.tierFamily)
    )
      ? (input.tierFamily as TierFamily)
      : 'business';
    const supportTier: SupportTier = ['standard', 'prioritaire', 'dedie'].includes(
      String(input.supportTier)
    )
      ? (input.supportTier as SupportTier)
      : 'standard';

    const nowIso = new Date().toISOString();
    const id = generateId('plan');
    const monthly = Math.max(0, Math.round(Number(input.monthlyPriceMad) || 0));
    const quarterly =
      typeof input.quarterlyMonthlyPriceMad === 'number' && input.quarterlyMonthlyPriceMad >= 0
        ? Math.round(Number(input.quarterlyMonthlyPriceMad))
        : Math.round(monthly * 0.92);
    const annual = Math.max(0, Math.round(Number(input.annualMonthlyPriceMad) || monthly));
    const maxStudents = Math.max(10, Math.round(Number(input.maxStudents) || 500));
    const aiQuota = Math.max(0, Math.round(Number(input.aiMonthlyQuota) || 0));

    this.db
      .prepare(
        `INSERT INTO plans (
          id, code, name, institution_type, tier_family, monthly_price_eur, quarterly_monthly_price_eur, annual_monthly_price_eur,
          max_students, ai_monthly_quota, support_tier, is_custom_quote, is_active, display_order,
          description, features_json, planned_features_json, currency, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 120, ?, ?, '[]', 'MAD', ?)`
      )
      .run(
        id,
        code,
        name,
        instType,
        tierFamily,
        monthly,
        quarterly,
        annual,
        maxStudents,
        aiQuota,
        supportTier,
        input.isCustomQuote ? 1 : 0,
        normalizeText(input.description, 400),
        JSON.stringify(Array.from(new Set(rawFeatures))),
        nowIso
      );

    this.logActivity({
      actorEmail: adminSession.email,
      actorRole: adminSession.roleCode,
      entityType: 'plan',
      entityId: code,
      institutionName: 'Plateforme',
      action: 'PLAN_CREATED',
      summary: `Nouvelle formule créée : ${name} (${code}) — ${monthly} MAD/mois`,
    });

    return { id, code, name };
  }

  createInstitutionType(
    adminSession: AuthenticatedSession,
    input: {
      code: string;
      label: string;
      shortLabel?: string;
      audienceLabel?: string;
      defaultLevels?: string[];
      description?: string;
    }
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const code = createSlug(input.code || input.label).replace(/-/g, '_');
    const label = normalizeText(input.label, 120);
    if (!/^[a-z0-9_]{3,50}$/.test(code) || label.length < 3) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Code et libellé de type d’établissement requis.');
    }

    const existing = this.db.prepare('SELECT id FROM institution_types WHERE code = ?').get(code);
    if (existing) {
      throw new SaasError(409, 'DUPLICATE_INSTITUTION_TYPE', `Le type « ${code} » existe déjà.`);
    }

    const defaultLevels = Array.isArray(input.defaultLevels)
      ? input.defaultLevels.map((l) => normalizeText(l, 60)).filter(Boolean).slice(0, 12)
      : ['Niveau 1', 'Niveau 2'];
    const nowIso = new Date().toISOString();
    const id = generateId('inst');

    this.db
      .prepare(
        `INSERT INTO institution_types (
          id, code, label, short_label, audience_label, default_levels_json, description,
          is_system, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`
      )
      .run(
        id,
        code,
        label,
        normalizeText(input.shortLabel, 60) || label,
        normalizeText(input.audienceLabel, 100) || label,
        JSON.stringify(defaultLevels),
        normalizeText(input.description, 400) || `Configuration dédiée pour ${label}.`,
        nowIso,
        nowIso
      );

    this.logActivity({
      actorEmail: adminSession.email,
      actorRole: adminSession.roleCode,
      entityType: 'institution_type',
      entityId: code,
      institutionName: 'Plateforme',
      action: 'INSTITUTION_TYPE_CREATED',
      summary: `Type d’établissement créé : ${label} (${code})`,
    });

    return { id, code, label };
  }

  updateSchoolProfile(
    adminSession: AuthenticatedSession,
    schoolId: string,
    updates: {
      institutionType?: string;
      organizationStructure?: string;
    }
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const school = this.db
      .prepare('SELECT id, tenant_id, name, institution_type, organization_structure FROM schools WHERE id = ?')
      .get(schoolId) as
      | {
          id: string;
          tenant_id: string;
          name: string;
          institution_type: string;
          organization_structure: string;
        }
      | undefined;

    if (!school) {
      throw new SaasError(404, 'SCHOOL_NOT_FOUND', 'Établissement introuvable.');
    }

    const normalized = normalizeInstitutionAndStructure(
      updates.institutionType || school.institution_type,
      updates.organizationStructure || school.organization_structure
    );

    const instRow = this.getInstitutionTypeRow(normalized.institutionType);
    if (!instRow) {
      throw new SaasError(400, 'INVALID_INSTITUTION_TYPE', 'Type d’établissement inconnu.');
    }

    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE schools SET institution_type = ?, organization_structure = ?, updated_at = ? WHERE id = ?`
      )
      .run(normalized.institutionType, normalized.organizationStructure, nowIso, school.id);

    this.logActivity({
      actorEmail: adminSession.email,
      actorRole: adminSession.roleCode,
      tenantId: school.tenant_id,
      entityType: 'school',
      entityId: school.id,
      institutionName: school.name,
      action: 'SCHOOL_PROFILE_UPDATED',
      summary: `Profil établissement mis à jour : type « ${instRow.label} », structure « ${normalized.organizationStructure} »`,
    });

    return {
      ok: true,
      institutionType: normalized.institutionType,
      organizationStructure: normalized.organizationStructure,
    };
  }

  async updateSubscriptionLifecycle(
    adminSession: AuthenticatedSession,
    subscriptionId: string,
    updates: {
      status?: SubscriptionStatus;
      planCode?: string;
      billingCadence?: BillingCadence | string;
      extendDays?: number;
      gracePeriodDays?: number;
      customFeaturesOverride?: { add?: string[]; remove?: string[] } | string[] | null;
      aiQuotaOverride?: number | null;
      customPriceMad?: number;
      trialDays?: number;
    }
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const existing = this.db
      .prepare(
        `SELECT s.*, sc.name AS school_name, sc.admin_email
         FROM subscriptions s
         JOIN schools sc ON sc.id = s.school_id
         WHERE s.id = ?`
      )
      .get(subscriptionId) as
      | {
          id: string;
          school_id: string;
          tenant_id: string;
          plan_code: PlanCode;
          price_eur: number;
          billing_cadence: BillingCadence;
          status: SubscriptionStatus;
          expiration_date: string;
          renewal_date: string;
          grace_period_days: number;
          trial_days?: number | null;
          trial_approved_at?: string | null;
          activated_at?: string | null;
          custom_features_json?: string | null;
          ai_quota_override?: number | null;
          school_name: string;
          admin_email: string;
        }
      | undefined;

    if (!existing) {
      throw new SaasError(404, 'SUBSCRIPTION_NOT_FOUND', 'Abonnement introuvable.');
    }

    let nextCustomFeaturesJson = existing.custom_features_json ?? null;
    if (updates.customFeaturesOverride !== undefined) {
      if (updates.customFeaturesOverride === null) {
        nextCustomFeaturesJson = null;
      } else if (Array.isArray(updates.customFeaturesOverride)) {
        for (const f of updates.customFeaturesOverride) {
          if (!isModuleImplemented(f)) {
            throw new SaasError(
              400,
              'MODULE_NOT_IMPLEMENTED',
              `Impossible d’activer « ${f} » sur ce client : module non développé.`
            );
          }
        }
        nextCustomFeaturesJson = JSON.stringify(Array.from(new Set(updates.customFeaturesOverride)));
      } else if (typeof updates.customFeaturesOverride === 'object') {
        const addList = Array.isArray(updates.customFeaturesOverride.add)
          ? Array.from(new Set(updates.customFeaturesOverride.add.map(String)))
          : [];
        const removeList = Array.isArray(updates.customFeaturesOverride.remove)
          ? Array.from(new Set(updates.customFeaturesOverride.remove.map(String)))
          : [];
        for (const f of addList) {
          if (!isModuleImplemented(f)) {
            const mod = getModuleDefinition(f);
            throw new SaasError(
              400,
              'MODULE_NOT_IMPLEMENTED',
              mod?.unavailableReason ||
                `Impossible d’activer « ${f} » sur ce client : module non développé.`
            );
          }
        }
        nextCustomFeaturesJson =
          addList.length === 0 && removeList.length === 0
            ? null
            : JSON.stringify({ add: addList, remove: removeList });
      }
    }

    let nextAiQuotaOverride = existing.ai_quota_override ?? null;
    if (updates.aiQuotaOverride !== undefined) {
      nextAiQuotaOverride =
        updates.aiQuotaOverride === null
          ? null
          : Math.max(0, Math.round(Number(updates.aiQuotaOverride) || 0));
    }

    const nextPlan = updates.planCode ? this.getPlanRow(updates.planCode) : this.getPlanRow(existing.plan_code);
    const nextCadence: BillingCadence = updates.billingCadence
      ? normalizeBillingCadence(updates.billingCadence)
      : existing.billing_cadence;
    const pricing = computeCyclePricing(
      {
        isCustomQuote: Boolean(nextPlan.is_custom_quote),
        monthlyPriceMad: nextPlan.monthly_price_eur,
        quarterlyMonthlyPriceMad: nextPlan.quarterly_monthly_price_eur,
        annualMonthlyPriceMad: nextPlan.annual_monthly_price_eur,
      },
      nextCadence
    );

    const nextPrice =
      typeof updates.customPriceMad === 'number' &&
      Number.isFinite(updates.customPriceMad) &&
      updates.customPriceMad >= 0
        ? Math.round(updates.customPriceMad * 100) / 100
        : nextPlan.is_custom_quote && (!updates.planCode || updates.planCode === existing.plan_code)
        ? existing.price_eur
        : pricing.unitMonthlyMad;
    const nextStatus = updates.status || existing.status;
    const nextGrace =
      typeof updates.gracePeriodDays === 'number'
        ? Math.max(0, Math.min(60, updates.gracePeriodDays))
        : existing.grace_period_days;

    let nextExpiration = existing.expiration_date;
    let nextRenewal = existing.renewal_date;
    let nextTrialDays = existing.trial_days ?? null;
    let nextTrialApprovedAt = existing.trial_approved_at ?? null;

    if (nextStatus === 'essai_gratuit' && updates.trialDays && updates.trialDays > 0) {
      const days = Math.max(1, Math.min(90, Math.round(updates.trialDays)));
      const todayIso = new Date().toISOString().slice(0, 10);
      nextExpiration = addDaysIso(new Date(`${todayIso}T00:00:00Z`), days);
      nextRenewal = nextExpiration;
      nextTrialDays = days;
      nextTrialApprovedAt = new Date().toISOString();
    } else if (updates.extendDays && updates.extendDays > 0) {
      const base = new Date(existing.expiration_date);
      const effectiveBase = base.getTime() < Date.now() ? new Date() : base;
      nextExpiration = addDaysIso(effectiveBase, updates.extendDays);
      nextRenewal = nextExpiration;
    }

    const nowIso = new Date().toISOString();
    const nextActivatedAt =
      nextStatus === 'actif' || nextStatus === 'essai_gratuit'
        ? existing.activated_at || nowIso
        : existing.activated_at || null;
    const schoolStatus =
      nextStatus === 'actif' || nextStatus === 'essai_gratuit'
        ? 'actif'
        : nextStatus === 'suspendu' || nextStatus === 'annule'
        ? 'suspendu'
        : nextStatus === 'expire'
        ? 'expire'
        : 'en_attente';

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE subscriptions SET
            plan_code = ?, price_eur = ?, billing_cadence = ?, status = ?,
            renewal_date = ?, expiration_date = ?, grace_period_days = ?,
            trial_days = ?, trial_approved_at = ?, activated_at = ?,
            custom_features_json = ?, ai_quota_override = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          nextPlan.code,
          nextPrice,
          nextCadence,
          nextStatus,
          nextRenewal,
          nextExpiration,
          nextGrace,
          nextTrialDays,
          nextTrialApprovedAt,
          nextActivatedAt,
          nextCustomFeaturesJson,
          nextAiQuotaOverride,
          nowIso,
          subscriptionId
        );

      this.db
        .prepare(
          `UPDATE schools SET plan_code = ?, status = ?, activated_at = COALESCE(activated_at, ?), expires_at = ?, updated_at = ? WHERE id = ?`
        )
        .run(
          nextPlan.code,
          schoolStatus,
          nextStatus === 'actif' || nextStatus === 'essai_gratuit' ? nowIso : null,
          nextExpiration,
          nowIso,
          existing.school_id
        );

      this.logActivity({
        actorEmail: adminSession.email,
        actorRole: adminSession.roleCode,
        tenantId: existing.tenant_id,
        entityType: 'subscription',
        entityId: subscriptionId,
        institutionName: existing.school_name,
        action: 'SUBSCRIPTION_UPDATED',
        summary: `Abonnement ${nextPlan.name} (${nextCadence}, ${nextPrice} MAD) → statut : ${nextStatus}, expiration : ${nextExpiration}`,
      });

      if (existing.status !== 'actif' && nextStatus === 'actif') {
        this.emailService.enqueue({
          idempotencyKey: `reactivated_${subscriptionId}_${nowIso.slice(0, 16)}`,
          eventType: 'subscription_reactivated',
          recipientEmail: existing.admin_email,
          institutionName: existing.school_name,
          planName: nextPlan.name,
        });
      } else if (nextStatus === 'expire') {
        this.emailService.enqueue({
          idempotencyKey: `expired_${subscriptionId}_${nextExpiration}`,
          eventType: 'subscription_expired',
          recipientEmail: existing.admin_email,
          institutionName: existing.school_name,
          planName: nextPlan.name,
        });
      }
    });

    await this.emailService.processQueue(5);
    return {
      id: subscriptionId,
      status: nextStatus,
      planCode: nextPlan.code,
      billingCadence: nextCadence,
      priceMad: nextPrice,
      expirationDate: nextExpiration,
      customFeaturesOverride: nextCustomFeaturesJson ? JSON.parse(nextCustomFeaturesJson) : null,
      aiQuotaOverride: nextAiQuotaOverride,
    };
  }

  async runExpirationAndRenewalSweep(adminSession: AuthenticatedSession) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au Super Admin.');
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const soonIso = addDaysIso(new Date(), 7);
    const nowIso = new Date().toISOString();

    // 1. Expiration automatique des essais gratuits arrivés à échéance (sans suppression de données)
    const expiredTrials = this.db
      .prepare(
        `SELECT s.id, s.school_id, s.tenant_id, s.plan_code, s.expiration_date, sc.name AS school_name, sc.admin_email
         FROM subscriptions s
         JOIN schools sc ON sc.id = s.school_id
         WHERE s.status = 'essai_gratuit' AND s.expiration_date < ?`
      )
      .all(todayIso) as Array<{
      id: string;
      school_id: string;
      tenant_id: string;
      plan_code: PlanCode;
      expiration_date: string;
      school_name: string;
      admin_email: string;
    }>;

    // 2. Expiration automatique des abonnements actifs dépassant échéance + grâce
    const activePastDue = this.db
      .prepare(
        `SELECT s.id, s.school_id, s.tenant_id, s.plan_code, s.expiration_date, s.grace_period_days, sc.name AS school_name, sc.admin_email
         FROM subscriptions s
         JOIN schools sc ON sc.id = s.school_id
         WHERE s.status = 'actif' AND s.expiration_date < ?`
      )
      .all(todayIso) as Array<{
      id: string;
      school_id: string;
      tenant_id: string;
      plan_code: PlanCode;
      expiration_date: string;
      grace_period_days: number;
      school_name: string;
      admin_email: string;
    }>;

    let autoExpiredCount = 0;
    const nowMs = Date.now();

    for (const trial of expiredTrials) {
      const plan = this.getPlanRow(trial.plan_code);
      this.db.prepare(`UPDATE subscriptions SET status = 'expire', updated_at = ? WHERE id = ?`).run(nowIso, trial.id);
      this.db.prepare(`UPDATE schools SET status = 'expire', updated_at = ? WHERE id = ?`).run(nowIso, trial.school_id);
      autoExpiredCount += 1;

      this.emailService.enqueue({
        idempotencyKey: `trial_expired_${trial.id}_${trial.expiration_date}`,
        eventType: 'subscription_expired',
        recipientEmail: trial.admin_email,
        institutionName: trial.school_name,
        planName: `${plan.name} (Essai gratuit)`,
      });

      const notifKey = `TRIAL_EXP_${trial.id}_${trial.expiration_date}`;
      const exists = this.db.prepare(`SELECT id FROM notifications WHERE reference_code = ? LIMIT 1`).get(notifKey);
      if (!exists) {
        this.createAdminNotification({
          type: 'TRIAL_EXPIRED',
          referenceCode: notifKey,
          message: `Essai gratuit expiré : ${trial.school_name}`,
          institutionName: trial.school_name,
          targetLink: '/admin?tab=accounts',
          priority: 'haute',
        });
      }
    }

    for (const sub of activePastDue) {
      const expMs = new Date(`${sub.expiration_date}T23:59:59Z`).getTime();
      const graceMs = expMs + (Number(sub.grace_period_days) || 0) * 86_400_000;
      if (nowMs > graceMs) {
        const plan = this.getPlanRow(sub.plan_code);
        this.db.prepare(`UPDATE subscriptions SET status = 'expire', updated_at = ? WHERE id = ?`).run(nowIso, sub.id);
        this.db.prepare(`UPDATE schools SET status = 'expire', updated_at = ? WHERE id = ?`).run(nowIso, sub.school_id);
        autoExpiredCount += 1;
        this.emailService.enqueue({
          idempotencyKey: `sub_expired_${sub.id}_${sub.expiration_date}`,
          eventType: 'subscription_expired',
          recipientEmail: sub.admin_email,
          institutionName: sub.school_name,
          planName: plan.name,
        });
      }
    }

    const expiringSoon = this.db
      .prepare(
        `SELECT s.id, s.tenant_id, s.plan_code, s.expiration_date, s.status, sc.name AS school_name, sc.admin_email
         FROM subscriptions s
         JOIN schools sc ON sc.id = s.school_id
         WHERE s.status IN ('actif', 'essai_gratuit') AND s.expiration_date <= ? AND s.expiration_date >= ?`
      )
      .all(soonIso, todayIso) as Array<{
      id: string;
      tenant_id: string;
      plan_code: PlanCode;
      expiration_date: string;
      status: string;
      school_name: string;
      admin_email: string;
    }>;

    for (const item of expiringSoon) {
      const plan = this.getPlanRow(item.plan_code);
      this.emailService.enqueue({
        idempotencyKey: `renewal_soon_${item.id}_${item.expiration_date}`,
        eventType: 'renewal_upcoming',
        recipientEmail: item.admin_email,
        institutionName: item.school_name,
        planName: plan.name,
        expirationDate: item.expiration_date,
      });

      const notifKey = `EXP_${item.id}_${item.expiration_date}`;
      const exists = this.db
        .prepare(`SELECT id FROM notifications WHERE reference_code = ? LIMIT 1`)
        .get(notifKey);
      if (!exists) {
        this.createAdminNotification({
          type: 'SUBSCRIPTION_EXPIRING_SOON',
          referenceCode: notifKey,
          message:
            item.status === 'essai_gratuit'
              ? `Essai gratuit ${plan.name} proche de l'expiration (${item.school_name})`
              : `Abonnement ${plan.name} proche de l'expiration (${item.school_name})`,
          institutionName: item.school_name,
          targetLink: '/admin?tab=contracts',
          priority: 'haute',
        });
      }
    }

    await this.emailService.processQueue(15);
    return { expiringSoonCount: expiringSoon.length, autoExpiredCount };
  }
}
