import type { DatabaseSync } from 'node:sqlite';
import { generateId, generateReferenceCode, isValidEmail, normalizeText } from './crypto.ts';
import type { TransactionalEmailService } from './emailService.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import { expandFeaturesWithAliases, filterImplementedFeaturesOnly } from './saasCatalog.ts';
import type { SchoolActorContext, SchoolRole } from './schoolEngine.ts';

export type AutomationCategory =
  | 'scolarite'
  | 'pedagogie'
  | 'finance'
  | 'documents'
  | 'communication'
  | 'support_saas';

export type AutomationChannel = 'portail_parents' | 'email' | 'both' | 'interne';
export type AutomationFrequency = 'immediate' | 'daily' | 'weekly' | 'manual';
export type AutomationExecutionStatus =
  | 'en_attente'
  | 'en_cours'
  | 'reussie'
  | 'echouee'
  | 'annulee';

export type AutomationRuleKey =
  | 'auto_absence_parent_notify'
  | 'auto_report_card_publish_notify'
  | 'auto_payment_receipt_notify'
  | 'auto_unpaid_reminder_prepare'
  | 'auto_enrollment_sync'
  | 'auto_teacher_assignment_sync'
  | 'auto_assessment_reminder'
  | 'auto_document_workflow_notify'
  | 'auto_communication_scheduler'
  | 'auto_saas_support_triage';

export interface AutomationEventInput {
  eventId?: string;
  tenantId: string;
  eventName: string;
  idempotencyKey: string;
  targetEntityType?: string;
  targetEntityId?: string;
  actorUserId?: string | null;
  actorRole?: string | null;
  loopDepth?: number;
  parentExecutionId?: string | null;
  payload?: Record<string, unknown>;
}

interface DefaultRuleBlueprint {
  ruleKey: AutomationRuleKey;
  name: string;
  description: string;
  category: AutomationCategory;
  enabled: boolean;
  channel: AutomationChannel;
  allowedRecipients: string;
  requireHumanValidation: boolean;
  frequencyMode: AutomationFrequency;
  cooldownMinutes: number;
  messageTemplate: string;
  trigger: {
    eventName: string;
    sourceModule: string;
    description: string;
  };
  conditions: Array<{
    key: string;
    label: string;
    operator: 'eq' | 'gte' | 'lte' | 'bool' | 'in';
    value: unknown;
  }>;
  schedule?: {
    scheduleKey: string;
    cadenceMinutes: number;
  };
}

const DEFAULT_RULE_BLUEPRINTS: DefaultRuleBlueprint[] = [
  {
    ruleKey: 'auto_absence_parent_notify',
    name: 'Notification parent sur absence confirmée',
    description:
      'Prépare et envoie une notification aux responsables autorisés dès qu’une absence confirmée est enregistrée.',
    category: 'scolarite',
    enabled: true,
    channel: 'portail_parents',
    allowedRecipients: 'Responsables légaux autorisés (Portail Parents)',
    requireHumanValidation: false,
    frequencyMode: 'immediate',
    cooldownMinutes: 0,
    messageTemplate:
      "Une absence a été enregistrée pour votre enfant {{student_name}} ({{class_name}}) le {{attendance_date}}.\n\nVeuillez consulter votre espace EduSmart AI pour plus de détails.",
    trigger: {
      eventName: 'attendance.absence_confirmed',
      sourceModule: 'Gestion des absences',
      description: 'Absence ou retard confirmé (prêt pour portail parents)',
    },
    conditions: [
      {
        key: 'onlyConfirmedReadyForPortal',
        label: 'Uniquement absences confirmées pour le portail',
        operator: 'bool',
        value: true,
      },
      {
        key: 'includeLate',
        label: 'Inclure les retards confirmés',
        operator: 'bool',
        value: true,
      },
      {
        key: 'onlyUnjustified',
        label: 'Exclure les absences déjà justifiées',
        operator: 'bool',
        value: false,
      },
    ],
  },
  {
    ruleKey: 'auto_report_card_publish_notify',
    name: 'Notification de publication de bulletin',
    description:
      'Informe les parents autorisés et synchronise le Portail Parents uniquement après validation officielle du bulletin.',
    category: 'pedagogie',
    enabled: true,
    channel: 'portail_parents',
    allowedRecipients: 'Parents autorisés (droit consultation notes)',
    requireHumanValidation: false,
    frequencyMode: 'immediate',
    cooldownMinutes: 0,
    messageTemplate:
      'Le bulletin scolaire de votre enfant {{student_name}} ({{term_name}}) est maintenant disponible dans votre espace EduSmart AI.',
    trigger: {
      eventName: 'report_card.published',
      sourceModule: 'Gestion pédagogique & Bulletins',
      description: 'Bulletin validé et publié par la Direction',
    },
    conditions: [
      {
        key: 'requireValidatedStatus',
        label: 'Exiger le statut validé (jamais en brouillon)',
        operator: 'bool',
        value: true,
      },
    ],
  },
  {
    ruleKey: 'auto_payment_receipt_notify',
    name: 'Notification de paiement & disponibilité du reçu',
    description:
      'Vérifie le paiement et le reçu généré, puis informe le responsable autorisé du solde mis à jour.',
    category: 'finance',
    enabled: true,
    channel: 'portail_parents',
    allowedRecipients: 'Parents autorisés (droit suivi financier)',
    requireHumanValidation: false,
    frequencyMode: 'immediate',
    cooldownMinutes: 0,
    messageTemplate:
      'Votre paiement de {{amount}} {{currency}} pour {{student_name}} ({{charge_label}}) est confirmé. Le reçu {{receipt_number}} est disponible dans votre espace.',
    trigger: {
      eventName: 'finance.payment_confirmed',
      sourceModule: 'Gestion financière',
      description: 'Paiement scolaire vérifié avec reçu numéroté',
    },
    conditions: [
      {
        key: 'requireVerifiedReceipt',
        label: 'Exiger un reçu officiel vérifié',
        operator: 'bool',
        value: true,
      },
      {
        key: 'includePartialPayments',
        label: 'Notifier aussi les règlements partiels',
        operator: 'bool',
        value: true,
      },
    ],
  },
  {
    ruleKey: 'auto_unpaid_reminder_prepare',
    name: 'Préparation contrôlée des relances d’impayés',
    description:
      'Détecte les échéances dépassées et prépare une relance sans doublon soumise à validation humaine.',
    category: 'finance',
    enabled: true,
    channel: 'portail_parents',
    allowedRecipients: 'Responsables légaux avec suivi financier autorisé',
    requireHumanValidation: true,
    frequencyMode: 'daily',
    cooldownMinutes: 10080,
    messageTemplate:
      'Bonjour {{guardian_name}}, une échéance de {{amount_due}} {{currency}} pour {{student_name}} ({{charge_label}}) est arrivée à échéance le {{due_date}}. Merci de régulariser auprès de l’administration.',
    trigger: {
      eventName: 'finance.charge_overdue_sweep',
      sourceModule: 'Gestion financière & Impayés',
      description: 'Échéance impayée dépassant sa date limite',
    },
    conditions: [
      {
        key: 'minOverdueDays',
        label: 'Délai minimum après date limite (jours)',
        operator: 'gte',
        value: 3,
      },
      {
        key: 'minDaysBetweenReminders',
        label: 'Intervalle minimum entre deux relances (jours)',
        operator: 'gte',
        value: 7,
      },
      {
        key: 'maxRemindersPerCharge',
        label: 'Nombre maximal de relances par échéance',
        operator: 'lte',
        value: 3,
      },
    ],
    schedule: {
      scheduleKey: 'sched_overdue_charges',
      cadenceMinutes: 1440,
    },
  },
  {
    ruleKey: 'auto_enrollment_sync',
    name: 'Synchronisation post-inscription élève',
    description:
      'Actualise les effectifs de classe, prépare les frais d’inscription applicables et alerte l’administration sans dupliquer l’élève.',
    category: 'scolarite',
    enabled: true,
    channel: 'interne',
    allowedRecipients: 'Administration & Direction',
    requireHumanValidation: false,
    frequencyMode: 'immediate',
    cooldownMinutes: 0,
    messageTemplate:
      'Inscription confirmée pour {{student_name}} en {{class_name}}. Effectifs et dossier financier mis à jour.',
    trigger: {
      eventName: 'enrollment.confirmed',
      sourceModule: 'Inscriptions & Élèves',
      description: 'Inscription élève confirmée dans une classe',
    },
    conditions: [
      {
        key: 'prepareDefaultRegistrationFee',
        label: 'Préparer automatiquement les frais d’inscription si absents',
        operator: 'bool',
        value: true,
      },
      {
        key: 'notifyAdministration',
        label: 'Notifier l’administration lors de la confirmation',
        operator: 'bool',
        value: true,
      },
    ],
  },
  {
    ruleKey: 'auto_teacher_assignment_sync',
    name: 'Synchronisation des affectations enseignants',
    description:
      'Met à jour l’espace et notifie l’enseignant lors d’une affectation de classe, sans modifier ses permissions de rôle.',
    category: 'scolarite',
    enabled: true,
    channel: 'interne',
    allowedRecipients: 'Enseignant affecté uniquement',
    requireHumanValidation: false,
    frequencyMode: 'immediate',
    cooldownMinutes: 0,
    messageTemplate:
      'Vos affectations de classes ont été mises à jour ({{assignments_count}} affectation(s)). Consultez « Mes classes » et votre emploi du temps.',
    trigger: {
      eventName: 'teacher.assigned',
      sourceModule: 'Gestion des enseignants',
      description: 'Affectation d’un enseignant à une ou plusieurs classes',
    },
    conditions: [
      {
        key: 'notifyTeacher',
        label: 'Notifier le compte enseignant activé',
        operator: 'bool',
        value: true,
      },
    ],
  },
  {
    ruleKey: 'auto_assessment_reminder',
    name: 'Rappels évaluations & soumission des notes',
    description:
      'Alerte les enseignants sur les évaluations proches et informe la Direction lorsque des notes sont soumises à validation.',
    category: 'pedagogie',
    enabled: true,
    channel: 'interne',
    allowedRecipients: 'Enseignant assigné / Direction',
    requireHumanValidation: false,
    frequencyMode: 'daily',
    cooldownMinutes: 720,
    messageTemplate:
      'Évaluation « {{assessment_title}} » ({{class_name}}) — action requise : {{action_detail}}.',
    trigger: {
      eventName: 'pedagogy.assessment_event',
      sourceModule: 'Gestion pédagogique',
      description: 'Évaluation programmée, proche ou notes soumises',
    },
    conditions: [
      {
        key: 'upcomingDaysThreshold',
        label: 'Rappel avant date d’évaluation (jours)',
        operator: 'lte',
        value: 2,
      },
      {
        key: 'notifyDirectionOnSubmission',
        label: 'Alerter la Direction quand des notes sont soumises',
        operator: 'bool',
        value: true,
      },
    ],
    schedule: {
      scheduleKey: 'sched_upcoming_assessments',
      cadenceMinutes: 1440,
    },
  },
  {
    ruleKey: 'auto_document_workflow_notify',
    name: 'Suivi automatisé des documents administratifs',
    description:
      'Synchronise les notifications pour chaque demande, soumission, validation et rejet de document administratif.',
    category: 'documents',
    enabled: true,
    channel: 'interne',
    allowedRecipients: 'Administration, Direction & Demandeur autorisé',
    requireHumanValidation: false,
    frequencyMode: 'immediate',
    cooldownMinutes: 0,
    messageTemplate:
      'Mise à jour documentaire ({{reference_code}}) : {{status_label}}.',
    trigger: {
      eventName: 'document.workflow_event',
      sourceModule: 'Administration > Documents',
      description: 'Demande, soumission, validation ou rejet d’un document',
    },
    conditions: [
      {
        key: 'notifyOnRequest',
        label: 'Notifier l’administration sur nouvelle demande',
        operator: 'bool',
        value: true,
      },
      {
        key: 'notifyDirectionOnSubmit',
        label: 'Notifier la Direction sur soumission à validation',
        operator: 'bool',
        value: true,
      },
      {
        key: 'notifyRequesterOnDecision',
        label: 'Informer le demandeur / parent sur validation ou rejet',
        operator: 'bool',
        value: true,
      },
    ],
  },
  {
    ruleKey: 'auto_communication_scheduler',
    name: 'Planification des annonces & suivi des échecs',
    description:
      'Publie à l’heure prévue les annonces programmées et alerte l’administration en cas d’échec d’envoi parent.',
    category: 'communication',
    enabled: true,
    channel: 'interne',
    allowedRecipients: 'Destinataires ciblés / Administration',
    requireHumanValidation: false,
    frequencyMode: 'daily',
    cooldownMinutes: 0,
    messageTemplate:
      'Publication programmée ou alerte d’envoi traitée par le moteur Communication.',
    trigger: {
      eventName: 'communication.schedule_sweep',
      sourceModule: 'Module Communication',
      description: 'Échéance d’annonce programmée ou échec d’envoi parent',
    },
    conditions: [
      {
        key: 'publishDueAnnouncements',
        label: 'Publier automatiquement les annonces arrivées à échéance',
        operator: 'bool',
        value: true,
      },
      {
        key: 'notifyStaffOnDeliveryFailure',
        label: 'Créer une alerte interne si un envoi parent échoue',
        operator: 'bool',
        value: true,
      },
    ],
    schedule: {
      scheduleKey: 'sched_communication_announcements',
      cadenceMinutes: 15,
    },
  },
  {
    ruleKey: 'auto_saas_support_triage',
    name: 'Triage & rappels support plateforme SaaS',
    description:
      'Relie les demandes SaaS et abonnements non traités aux alertes Super Admin tout en les séparant de la communication scolaire.',
    category: 'support_saas',
    enabled: true,
    channel: 'interne',
    allowedRecipients: 'Équipe Support SaaS / Super Admin',
    requireHumanValidation: false,
    frequencyMode: 'daily',
    cooldownMinutes: 1440,
    messageTemplate:
      'Rappel support SaaS : une demande reste en attente de traitement au-delà du délai cible.',
    trigger: {
      eventName: 'saas.support_event',
      sourceModule: 'Support SaaS',
      description: 'Demande ou relance SaaS sans réponse',
    },
    conditions: [
      {
        key: 'unansweredHoursThreshold',
        label: 'Délai avant rappel sans réponse (heures)',
        operator: 'gte',
        value: 24,
      },
    ],
    schedule: {
      scheduleKey: 'sched_saas_support_triage',
      cadenceMinutes: 360,
    },
  },
];

function applyMessageTokens(template: string, vars: Record<string, string | number | null | undefined>): string {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_match, key: string) => {
    const val = vars[key];
    return val === null || val === undefined ? '' : String(val);
  });
}

function getIsoDateDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
}

function getIsoDateDaysAhead(days: number): string {
  return new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
}

export class AutomationEngine {
  private readonly db: DatabaseSync;
  private readonly saasEngine: SaasEngine;
  private readonly emailService: TransactionalEmailService;
  private readonly pendingQueue: AutomationEventInput[] = [];
  private isDrainingQueue = false;

  constructor(
    db: DatabaseSync,
    saasEngine: SaasEngine,
    emailService: TransactionalEmailService
  ) {
    this.db = db;
    this.saasEngine = saasEngine;
    this.emailService = emailService;
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  }

  requireContext(
    session: AuthenticatedSession,
    allowedRoles: SchoolRole[] = ['direction', 'administration']
  ): SchoolActorContext {
    const base = this.saasEngine.requireSchoolFeature(session, 'automations');

    const schoolRole = (base.user.schoolRole || 'direction') as SchoolRole;
    if (!allowedRoles.includes(schoolRole)) {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'Votre rôle ne permet pas d’accéder aux automatisations de l’établissement.'
      );
    }

    return {
      userId: base.user.id,
      email: base.user.email,
      fullName: base.user.fullName,
      schoolRole,
      teacherId: base.user.teacherId || null,
      tenantId: base.school.tenantId,
      schoolId: base.school.id,
      schoolName: base.school.name,
      allowedFeatures: base.allowedFeatures,
    };
  }

  private hasAutomationEntitlement(tenantId: string): boolean {
    const row = this.db
      .prepare(
        `SELECT s.id AS school_id, s.status AS school_status,
                sub.status AS sub_status, sub.expiration_date, sub.grace_period_days,
                sub.custom_features_json, p.features_json
         FROM schools s
         JOIN subscriptions sub ON sub.school_id = s.id
         JOIN plans p ON p.code = sub.plan_code
         WHERE s.tenant_id = ?
         ORDER BY sub.created_at DESC
         LIMIT 1`
      )
      .get(tenantId) as
      | {
          school_id: string;
          school_status: string;
          sub_status: string;
          expiration_date: string;
          grace_period_days: number;
          custom_features_json: string | null;
          features_json: string;
        }
      | undefined;

    if (!row) return false;
    if (row.school_status === 'suspendu' || row.sub_status === 'suspendu' || row.sub_status === 'annule' || row.sub_status === 'en_attente' || row.sub_status === 'expire') {
      return false;
    }
    const expMs = new Date(`${row.expiration_date}T23:59:59Z`).getTime();
    const graceMs = expMs + (Number(row.grace_period_days) || 0) * 86_400_000;
    if (Date.now() > graceMs) {
      return false;
    }

    const baseFeatures = filterImplementedFeaturesOnly(
      JSON.parse(row.features_json || '[]') as string[]
    );
    const featureSet = new Set<string>(baseFeatures);
    if (row.custom_features_json) {
      try {
        const override = JSON.parse(row.custom_features_json);
        if (Array.isArray(override)) {
          featureSet.clear();
          for (const k of filterImplementedFeaturesOnly(override.map(String))) {
            featureSet.add(k);
          }
        } else if (override && typeof override === 'object') {
          const addList = Array.isArray(override.add)
            ? filterImplementedFeaturesOnly(override.add.map(String))
            : [];
          const removeList = Array.isArray(override.remove) ? override.remove.map(String) : [];
          for (const k of addList) featureSet.add(k);
          for (const k of removeList) featureSet.delete(k);
        }
      } catch {
        // Ignore malformed custom_features_json
      }
    }
    const expanded = expandFeaturesWithAliases(Array.from(featureSet));
    return expanded.includes('automations');
  }

  // =========================================================================
  // 1. PROVISIONING IDEMPOTENT DES RÈGLES PAR ÉTABLISSEMENT
  // =========================================================================

  ensureTenantRules(tenantId: string): void {
    const schoolExists = this.db
      .prepare(`SELECT tenant_id FROM schools WHERE tenant_id = ?`)
      .get(tenantId);
    if (!schoolExists) return;

    const nowIso = new Date().toISOString();
    const existingRows = this.db
      .prepare(`SELECT id, rule_key FROM automation_rules WHERE tenant_id = ?`)
      .all(tenantId) as Array<{ id: string; rule_key: string }>;
    const byKey = new Map(existingRows.map((r) => [r.rule_key, r.id]));

    for (const bp of DEFAULT_RULE_BLUEPRINTS) {
      let ruleId = byKey.get(bp.ruleKey);
      if (!ruleId) {
        ruleId = generateId('arul');
        this.db
          .prepare(
            `INSERT OR IGNORE INTO automation_rules (
              id, tenant_id, rule_key, name, description, category, enabled, channel,
              allowed_recipients, require_human_validation, frequency_mode, cooldown_minutes,
              message_template, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            ruleId,
            tenantId,
            bp.ruleKey,
            bp.name,
            bp.description,
            bp.category,
            bp.enabled ? 1 : 0,
            bp.channel,
            bp.allowedRecipients,
            bp.requireHumanValidation ? 1 : 0,
            bp.frequencyMode,
            bp.cooldownMinutes,
            bp.messageTemplate,
            nowIso,
            nowIso
          );
        const inserted = this.db
          .prepare(`SELECT id FROM automation_rules WHERE tenant_id = ? AND rule_key = ?`)
          .get(tenantId, bp.ruleKey) as { id: string } | undefined;
        if (inserted) ruleId = inserted.id;
      }

      this.db
        .prepare(
          `INSERT OR IGNORE INTO automation_triggers (
            id, tenant_id, rule_id, event_name, source_module, trigger_description, is_active, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          generateId('atrg'),
          tenantId,
          ruleId,
          bp.trigger.eventName,
          bp.trigger.sourceModule,
          bp.trigger.description,
          nowIso
        );

      for (const cond of bp.conditions) {
        this.db
          .prepare(
            `INSERT OR IGNORE INTO automation_conditions (
              id, tenant_id, rule_id, condition_key, condition_label, operator, value_json, is_active, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
          )
          .run(
            generateId('acnd'),
            tenantId,
            ruleId,
            cond.key,
            cond.label,
            cond.operator,
            JSON.stringify(cond.value),
            nowIso
          );
      }

      if (bp.schedule) {
        this.db
          .prepare(
            `INSERT OR IGNORE INTO automation_schedules (
              id, tenant_id, rule_id, schedule_key, cadence_minutes, is_active, next_run_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
          )
          .run(
            generateId('asch'),
            tenantId,
            ruleId,
            bp.schedule.scheduleKey,
            bp.schedule.cadenceMinutes,
            nowIso,
            nowIso
          );
      }
    }
  }

  private getConditionsMap(tenantId: string, ruleId: string): Record<string, unknown> {
    const rows = this.db
      .prepare(
        `SELECT condition_key, value_json, is_active
         FROM automation_conditions
         WHERE tenant_id = ? AND rule_id = ?`
      )
      .all(tenantId, ruleId) as Array<{
      condition_key: string;
      value_json: string;
      is_active: number;
    }>;

    const map: Record<string, unknown> = {};
    for (const row of rows) {
      if (!row.is_active) continue;
      try {
        map[row.condition_key] = JSON.parse(row.value_json);
      } catch {
        map[row.condition_key] = row.value_json;
      }
    }
    return map;
  }

  private appendActionLog(
    tenantId: string,
    executionId: string,
    stepOrder: number,
    stepName: string,
    targetModule: string,
    status: 'ok' | 'skipped' | 'error' | 'pending_validation',
    details: string
  ): void {
    this.db
      .prepare(
        `INSERT INTO automation_action_logs (
          id, tenant_id, execution_id, step_order, step_name, target_module, status, details, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId('alog'),
        tenantId,
        executionId,
        stepOrder,
        normalizeText(stepName, 120),
        normalizeText(targetModule, 80),
        status,
        normalizeText(details, 300),
        new Date().toISOString()
      );
  }

  private insertNotificationIdempotent(params: {
    tenantId: string;
    recipientUserId: string;
    type:
      | 'announcement_published'
      | 'message_received'
      | 'message_reply'
      | 'parent_communication_sent'
      | 'parent_communication_failed';
    title: string;
    description: string;
    targetPage: string;
    targetSubTab: string;
    targetId: string | null;
    createdAt: string;
  }): boolean {
    const dup = this.db
      .prepare(
        `SELECT id FROM communication_notifications
         WHERE tenant_id = ? AND recipient_user_id = ? AND target_page = ?
           AND COALESCE(target_id, '') = COALESCE(?, '') AND title = ?
         LIMIT 1`
      )
      .get(
        params.tenantId,
        params.recipientUserId,
        params.targetPage,
        params.targetId,
        params.title
      );
    if (dup) return false;

    this.db
      .prepare(
        `INSERT INTO communication_notifications (
          id, tenant_id, recipient_user_id, type, title, description,
          target_page, target_sub_tab, target_id, is_read, read_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`
      )
      .run(
        generateId('cnot'),
        params.tenantId,
        params.recipientUserId,
        params.type,
        normalizeText(params.title, 180),
        normalizeText(params.description, 400),
        params.targetPage,
        params.targetSubTab,
        params.targetId,
        params.createdAt
      );
    return true;
  }

  private getStaffRecipientUsers(
    tenantId: string,
    roles: Array<'direction' | 'administration'>
  ): Array<{ user_id: string; email: string; full_name: string; school_role: string }> {
    return this.db
      .prepare(
        `SELECT user_id, email, full_name, school_role
         FROM school_users
         WHERE tenant_id = ? AND status = 'active'
           AND school_role IN (${roles.map(() => '?').join(',')})`
      )
      .all(tenantId, ...roles) as Array<{
      user_id: string;
      email: string;
      full_name: string;
      school_role: string;
    }>;
  }

  // =========================================================================
  // 2. PIPELINE ÉVÉNEMENTIEL CENTRALISÉ (VÉRIF -> CONDITIONS -> AUTH -> EXEC -> LOG)
  // =========================================================================

  enqueueEvent(input: AutomationEventInput): void {
    this.pendingQueue.push({
      ...input,
      eventId: input.eventId || generateId('evt'),
      loopDepth: input.loopDepth ?? 0,
    });
  }

  async processQueue(limit = 30): Promise<number> {
    if (this.isDrainingQueue) return 0;
    this.isDrainingQueue = true;
    let processed = 0;
    try {
      while (this.pendingQueue.length > 0 && processed < limit) {
        const next = this.pendingQueue.shift();
        if (!next) break;
        await this.dispatchEvent(next);
        processed += 1;
      }
    } finally {
      this.isDrainingQueue = false;
    }
    return processed;
  }

  async dispatchEvent(input: AutomationEventInput): Promise<{
    dispatched: number;
    skipped: number;
    pendingValidation: number;
    failed: number;
    executionIds: string[];
  }> {
    const loopDepth = Number(input.loopDepth || 0);
    if (loopDepth > 2) {
      return { dispatched: 0, skipped: 1, pendingValidation: 0, failed: 0, executionIds: [] };
    }

    const school = this.db
      .prepare(`SELECT tenant_id, name, status FROM schools WHERE tenant_id = ?`)
      .get(input.tenantId) as { tenant_id: string; name: string; status: string } | undefined;
    if (!school || (school.status !== 'actif' && school.status !== 'en_attente')) {
      return { dispatched: 0, skipped: 1, pendingValidation: 0, failed: 0, executionIds: [] };
    }

    if (!this.hasAutomationEntitlement(input.tenantId)) {
      return { dispatched: 0, skipped: 1, pendingValidation: 0, failed: 0, executionIds: [] };
    }

    this.ensureTenantRules(input.tenantId);

    const matchingRules = this.db
      .prepare(
        `SELECT r.*
         FROM automation_rules r
         JOIN automation_triggers t ON t.rule_id = r.id AND t.tenant_id = r.tenant_id
         WHERE r.tenant_id = ? AND t.event_name = ? AND t.is_active = 1`
      )
      .all(input.tenantId, input.eventName) as Array<{
      id: string;
      tenant_id: string;
      rule_key: AutomationRuleKey;
      name: string;
      enabled: number;
      channel: AutomationChannel;
      require_human_validation: number;
      frequency_mode: AutomationFrequency;
      cooldown_minutes: number;
      message_template: string | null;
      last_executed_at: string | null;
    }>;

    let dispatched = 0;
    let skipped = 0;
    let pendingValidation = 0;
    let failed = 0;
    const executionIds: string[] = [];

    for (const rule of matchingRules) {
      const ruleIdempotencyKey = `${rule.rule_key}:${input.idempotencyKey}`;

      // 1. Idempotence stricte (évite tout doublon sur événement répété)
      const existingExec = this.db
        .prepare(
          `SELECT id, status FROM automation_executions WHERE tenant_id = ? AND idempotency_key = ?`
        )
        .get(input.tenantId, ruleIdempotencyKey) as
        | { id: string; status: AutomationExecutionStatus }
        | undefined;
      if (existingExec) {
        skipped += 1;
        continue;
      }

      // 2. Règle désactivée : aucune exécution automatique
      if (!rule.enabled) {
        skipped += 1;
        continue;
      }

      // 3. Fréquence / Délai minimum entre exécutions (hors mode immédiat)
      if (rule.cooldown_minutes > 0 && rule.last_executed_at && rule.frequency_mode !== 'immediate') {
        const elapsedMs = Date.now() - Date.parse(rule.last_executed_at);
        if (elapsedMs >= 0 && elapsedMs < rule.cooldown_minutes * 60_000 && !input.payload?.bypassCooldown) {
          skipped += 1;
          continue;
        }
      }

      const executionId = generateId('aexec');
      const nowIso = new Date().toISOString();
      const eventId = input.eventId || generateId('evt');
      const conditions = this.getConditionsMap(input.tenantId, rule.id);

      // 4. Pré-création idempotente de l'exécution
      try {
        this.db
          .prepare(
            `INSERT INTO automation_executions (
              id, tenant_id, rule_id, rule_key, event_id, idempotency_key, trigger_event,
              target_entity_type, target_entity_id, actor_user_id, actor_role,
              action_summary, status, requires_validation, attempts, max_attempts,
              loop_depth, parent_execution_id, started_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_cours', ?, 1, 3, ?, ?, ?, ?, ?)`
          )
          .run(
            executionId,
            input.tenantId,
            rule.id,
            rule.rule_key,
            eventId,
            ruleIdempotencyKey,
            input.eventName,
            input.targetEntityType || null,
            input.targetEntityId || null,
            input.actorUserId || null,
            input.actorRole || null,
            rule.name,
            rule.require_human_validation ? 1 : 0,
            loopDepth,
            input.parentExecutionId || null,
            nowIso,
            nowIso,
            nowIso
          );
      } catch {
        skipped += 1;
        continue;
      }

      executionIds.push(executionId);

      try {
        this.appendActionLog(
          input.tenantId,
          executionId,
          1,
          'Vérification événement & idempotence',
          'AutomationEngine',
          'ok',
          `Événement ${input.eventName} vérifié (profondeur=${loopDepth})`
        );

        const outcome = await this.executeRuleAction({
          executionId,
          tenantId: input.tenantId,
          schoolName: school.name,
          rule,
          conditions,
          payload: input.payload || {},
          actorUserId: input.actorUserId || null,
        });

        const doneIso = new Date().toISOString();
        if (outcome.status === 'skipped') {
          this.db
            .prepare(
              `UPDATE automation_executions
               SET status = 'annulee', result_summary = ?, completed_at = ?, updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(outcome.summary, doneIso, doneIso, executionId, input.tenantId);
          skipped += 1;
        } else if (outcome.status === 'en_attente') {
          this.db
            .prepare(
              `UPDATE automation_executions
               SET status = 'en_attente', result_summary = ?, pending_payload_json = ?, updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(
              outcome.summary,
              outcome.pendingPayload ? JSON.stringify(outcome.pendingPayload) : null,
              doneIso,
              executionId,
              input.tenantId
            );
          this.db
            .prepare(
              `UPDATE automation_rules SET last_executed_at = ?, last_status = 'en_attente', updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(doneIso, doneIso, rule.id, input.tenantId);
          pendingValidation += 1;
        } else {
          this.db
            .prepare(
              `UPDATE automation_executions
               SET status = 'reussie', result_summary = ?, completed_at = ?, updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(outcome.summary, doneIso, doneIso, executionId, input.tenantId);
          this.db
            .prepare(
              `UPDATE automation_rules SET last_executed_at = ?, last_status = 'reussie', updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(doneIso, doneIso, rule.id, input.tenantId);
          dispatched += 1;
        }
      } catch (err) {
        const failIso = new Date().toISOString();
        const message = err instanceof Error ? err.message : 'Erreur d’exécution inattendue.';
        this.db
          .prepare(
            `UPDATE automation_executions
             SET status = 'echouee', error_message = ?, result_summary = ?, updated_at = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(normalizeText(message, 400), 'Exécution interrompue — reprise disponible.', failIso, executionId, input.tenantId);
        this.db
          .prepare(
            `UPDATE automation_rules SET last_executed_at = ?, last_status = 'echouee', updated_at = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(failIso, failIso, rule.id, input.tenantId);
        this.appendActionLog(
          input.tenantId,
          executionId,
          99,
          'Gestion erreur',
          'AutomationEngine',
          'error',
          message
        );
        failed += 1;
      }
    }

    return { dispatched, skipped, pendingValidation, failed, executionIds };
  }

  private async executeRuleAction(params: {
    executionId: string;
    tenantId: string;
    schoolName: string;
    rule: {
      id: string;
      rule_key: AutomationRuleKey;
      channel: AutomationChannel;
      require_human_validation: number;
      message_template: string | null;
    };
    conditions: Record<string, unknown>;
    payload: Record<string, unknown>;
    actorUserId: string | null;
  }): Promise<{
    status: 'reussie' | 'en_attente' | 'skipped';
    summary: string;
    pendingPayload?: Record<string, unknown>;
  }> {
    const { executionId, tenantId, schoolName, rule, conditions, payload } = params;
    const nowIso = new Date().toISOString();

    switch (rule.rule_key) {
      // ---------------------------------------------------------------------
      // MODULE 4 : AUTOMATISATION DES ABSENCES
      // ---------------------------------------------------------------------
      case 'auto_absence_parent_notify': {
        const attendanceRecordId = String(payload.attendanceRecordId || '');
        const rec = this.db
          .prepare(
            `SELECT ar.*, st.first_name, st.last_name, c.name AS class_name
             FROM attendance_records ar
             JOIN students st ON st.id = ar.student_id AND st.tenant_id = ar.tenant_id
             JOIN classes c ON c.id = ar.class_id AND c.tenant_id = ar.tenant_id
             WHERE ar.id = ? AND ar.tenant_id = ?`
          )
          .get(attendanceRecordId, tenantId) as
          | {
              id: string;
              academic_year_id: string;
              class_id: string;
              student_id: string;
              attendance_date: string;
              status: 'present' | 'absent' | 'late';
              justified: number;
              parent_notify_status: 'none' | 'draft' | 'ready_for_portal';
              first_name: string;
              last_name: string;
              class_name: string;
            }
          | undefined;

        if (!rec || rec.status === 'present') {
          this.appendActionLog(tenantId, executionId, 2, 'Conditions absence', 'Absences', 'skipped', 'Élève présent ou fiche introuvable.');
          return { status: 'skipped', summary: 'Aucune absence active à notifier.' };
        }
        if (conditions.onlyConfirmedReadyForPortal !== false && rec.parent_notify_status !== 'ready_for_portal') {
          this.appendActionLog(tenantId, executionId, 2, 'Conditions absence', 'Absences', 'skipped', 'Absence non confirmée (statut brouillon).');
          return { status: 'skipped', summary: 'Absence non confirmée pour envoi parent.' };
        }
        if (rec.status === 'late' && conditions.includeLate === false) {
          this.appendActionLog(tenantId, executionId, 2, 'Conditions absence', 'Absences', 'skipped', 'Retards exclus par la configuration.');
          return { status: 'skipped', summary: 'Retard ignoré selon la règle.' };
        }
        if (conditions.onlyUnjustified === true && rec.justified === 1) {
          this.appendActionLog(tenantId, executionId, 2, 'Conditions absence', 'Absences', 'skipped', 'Absence déjà justifiée.');
          return { status: 'skipped', summary: 'Absence déjà justifiée.' };
        }

        const parentLinks = this.db
          .prepare(
            `SELECT psl.user_id, psl.guardian_id, u.email AS user_email
             FROM parent_student_links psl
             JOIN school_users su ON su.id = psl.school_user_id
             JOIN users u ON u.id = psl.user_id
             WHERE psl.tenant_id = ? AND psl.student_id = ? AND su.status = 'active' AND psl.can_view_attendance = 1`
          )
          .all(tenantId, rec.student_id) as Array<{
          user_id: string;
          guardian_id: string | null;
          user_email: string;
        }>;

        const guardians = this.db
          .prepare(
            `SELECT id, full_name, email
             FROM guardians
             WHERE tenant_id = ? AND student_id = ?
             ORDER BY is_primary DESC, created_at ASC`
          )
          .all(tenantId, rec.student_id) as Array<{
          id: string;
          full_name: string;
          email: string | null;
        }>;

        if (parentLinks.length === 0 && guardians.length === 0) {
          this.appendActionLog(tenantId, executionId, 2, 'Autorisations parents', 'Portail Parents', 'skipped', 'Aucun responsable légal autorisé rattaché.');
          return { status: 'skipped', summary: 'Aucun responsable autorisé à notifier.' };
        }

        const studentName = `${rec.first_name} ${rec.last_name}`;
        const label = rec.status === 'late' ? 'Retard enregistré' : 'Absence enregistrée';
        const template =
          rule.message_template ||
          "Une absence a été enregistrée pour votre enfant aujourd'hui.\n\nVeuillez consulter votre espace EduSmart AI pour plus de détails.";
        const messageText = applyMessageTokens(template, {
          student_name: studentName,
          class_name: rec.class_name,
          attendance_date: rec.attendance_date,
          school_name: schoolName,
        });

        if (rule.require_human_validation === 1 && !payload.humanApproved) {
          this.appendActionLog(
            tenantId,
            executionId,
            2,
            'Validation humaine requise',
            'Portail Parents',
            'pending_validation',
            'Notification d’absence préparée en attente de validation.'
          );
          return {
            status: 'en_attente',
            summary: 'Notification d’absence préparée en attente de validation humaine.',
            pendingPayload: { attendanceRecordId: rec.id, studentId: rec.student_id },
          };
        }

        let notifCount = 0;
        let emailCount = 0;

        if (rule.channel === 'portail_parents' || rule.channel === 'both' || rule.channel === 'interne') {
          for (const link of parentLinks) {
            const inserted = this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: link.user_id,
              type: 'parent_communication_sent',
              title: `${label} — ${studentName}`,
              description: messageText,
              targetPage: 'parent_attendance',
              targetSubTab: 'attendance',
              targetId: rec.id,
              createdAt: nowIso,
            });
            if (inserted) notifCount += 1;
          }
          if (guardians[0]) {
            const dupPc = this.db
              .prepare(
                `SELECT id FROM parent_communications
                 WHERE tenant_id = ? AND related_entity_type = 'attendance_record' AND related_entity_id = ?
                 LIMIT 1`
              )
              .get(tenantId, rec.id);
            if (!dupPc) {
              this.db
                .prepare(
                  `INSERT INTO parent_communications (
                    id, tenant_id, academic_year_id, class_id, student_id, guardian_id,
                    type, channel, template_code, subject, message, related_entity_type,
                    related_entity_id, related_summary, scheduled_at, sent_at, status,
                    error_reason, created_by_user_id, created_by_name, created_at, updated_at
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, 'portail_parents', 'absence', ?, ?, 'attendance_record', ?, ?, NULL, ?, 'envoye', NULL, ?, 'Automatisation EduSmart', ?, ?)`
                )
                .run(
                  generateId('pcomm'),
                  tenantId,
                  rec.academic_year_id,
                  rec.class_id,
                  rec.student_id,
                  guardians[0].id,
                  rec.status === 'late' ? 'retard' : 'absence',
                  `${label} — ${rec.attendance_date}`,
                  messageText,
                  rec.id,
                  `${rec.class_name} • ${rec.attendance_date}`,
                  nowIso,
                  params.actorUserId || parentLinks[0]?.user_id || 'system',
                  nowIso,
                  nowIso
                );
            }
          }
        }

        if (rule.channel === 'email' || rule.channel === 'both') {
          const emailTargets = Array.from(
            new Set(
              [
                ...parentLinks.map((l) => l.user_email),
                ...guardians.map((g) => g.email || ''),
              ].filter((em) => isValidEmail(em))
            )
          );
          if (rule.channel === 'email' && emailTargets.length === 0) {
            throw new Error('Aucun email valide trouvé pour le responsable autorisé.');
          }
          for (const em of emailTargets) {
            await this.emailService.sendDirectEmail({
              idempotencyKey: `auto_abs:${executionId}:${em}`,
              recipientEmail: em,
              subject: `[${schoolName}] ${label} — ${studentName}`,
              body: messageText,
            });
            emailCount += 1;
          }
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          'Envoi notification parents',
          'Notifications & Portail Parents',
          'ok',
          `${notifCount} notification(s) portail et ${emailCount} email(s) générés pour l'élève #${rec.student_id}.`
        );
        return {
          status: 'reussie',
          summary: `Notification absence envoyée (${notifCount} portail, ${emailCount} email).`,
        };
      }

      // ---------------------------------------------------------------------
      // MODULE 5 : AUTOMATISATION DES BULLETINS
      // ---------------------------------------------------------------------
      case 'auto_report_card_publish_notify': {
        const reportCardId = String(payload.reportCardId || '');
        const rc = this.db
          .prepare(
            `SELECT rc.*, st.first_name, st.last_name, t.name AS term_name, c.name AS class_name
             FROM report_cards rc
             JOIN students st ON st.id = rc.student_id AND st.tenant_id = rc.tenant_id
             JOIN terms t ON t.id = rc.term_id
             JOIN classes c ON c.id = rc.class_id
             WHERE rc.id = ? AND rc.tenant_id = ?`
          )
          .get(reportCardId, tenantId) as
          | {
              id: string;
              student_id: string;
              status: string;
              first_name: string;
              last_name: string;
              term_name: string;
              class_name: string;
            }
          | undefined;

        if (!rc) {
          this.appendActionLog(tenantId, executionId, 2, 'Vérification bulletin', 'Pédagogie', 'skipped', 'Bulletin introuvable.');
          return { status: 'skipped', summary: 'Bulletin introuvable.' };
        }

        if (conditions.requireValidatedStatus !== false && rc.status !== 'validated' && rc.status !== 'archived') {
          this.appendActionLog(tenantId, executionId, 2, 'Vérification statut bulletin', 'Pédagogie', 'skipped', 'Publication bloquée : bulletin encore en brouillon.');
          return { status: 'skipped', summary: 'Bulletin non validé : aucune notification envoyée.' };
        }

        const parentLinks = this.db
          .prepare(
            `SELECT psl.user_id, u.email AS user_email
             FROM parent_student_links psl
             JOIN school_users su ON su.id = psl.school_user_id
             JOIN users u ON u.id = psl.user_id
             WHERE psl.tenant_id = ? AND psl.student_id = ? AND su.status = 'active' AND psl.can_view_grades = 1`
          )
          .all(tenantId, rc.student_id) as Array<{ user_id: string; user_email: string }>;

        if (parentLinks.length === 0) {
          this.appendActionLog(tenantId, executionId, 2, 'Autorisations parents', 'Portail Parents', 'skipped', 'Aucun compte parent actif autorisé.');
          return { status: 'skipped', summary: 'Bulletin publié ; aucun parent actif lié à notifier.' };
        }

        const studentName = `${rc.first_name} ${rc.last_name}`;
        const msg = applyMessageTokens(
          rule.message_template ||
            'Le bulletin scolaire de votre enfant {{student_name}} ({{term_name}}) est maintenant disponible.',
          {
            student_name: studentName,
            term_name: rc.term_name,
            class_name: rc.class_name,
            school_name: schoolName,
          }
        );

        let notifCount = 0;
        let emailCount = 0;
        for (const p of parentLinks) {
          if (rule.channel === 'portail_parents' || rule.channel === 'both' || rule.channel === 'interne') {
            const inserted = this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: p.user_id,
              type: 'parent_communication_sent',
              title: `Bulletin disponible — ${studentName}`,
              description: msg,
              targetPage: 'parent_pedagogy',
              targetSubTab: 'bulletins',
              targetId: rc.id,
              createdAt: nowIso,
            });
            if (inserted) notifCount += 1;
          }
          if ((rule.channel === 'email' || rule.channel === 'both') && isValidEmail(p.user_email)) {
            await this.emailService.sendDirectEmail({
              idempotencyKey: `auto_rc:${executionId}:${p.user_id}`,
              recipientEmail: p.user_email,
              subject: `[${schoolName}] Bulletin disponible — ${studentName}`,
              body: msg,
            });
            emailCount += 1;
          }
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          'Notification Portail Parents',
          'Bulletins & Portail Parents',
          'ok',
          `${notifCount} parent(s) informé(s) de la mise à disposition du bulletin (${rc.term_name}).`
        );
        return {
          status: 'reussie',
          summary: `Bulletin validé synchronisé : ${notifCount} notification(s) parent, ${emailCount} email(s).`,
        };
      }

      // ---------------------------------------------------------------------
      // MODULE 6 : AUTOMATISATION DES PAIEMENTS & REÇUS
      // ---------------------------------------------------------------------
      case 'auto_payment_receipt_notify': {
        const paymentId = String(payload.paymentId || '');
        const payRow = this.db
          .prepare(
            `SELECT sp.id AS payment_id, sp.amount, sp.payment_date, sp.student_id,
                    sr.id AS receipt_id, sr.receipt_number,
                    sc.label AS charge_label, sc.net_amount, sc.paid_amount,
                    st.first_name, st.last_name
             FROM school_payments sp
             JOIN school_receipts sr ON sr.payment_id = sp.id AND sr.tenant_id = sp.tenant_id
             JOIN student_charges sc ON sc.id = sp.charge_id AND sc.tenant_id = sp.tenant_id
             JOIN students st ON st.id = sp.student_id AND st.tenant_id = sp.tenant_id
             WHERE sp.id = ? AND sp.tenant_id = ?`
          )
          .get(paymentId, tenantId) as
          | {
              payment_id: string;
              amount: number;
              payment_date: string;
              student_id: string;
              receipt_id: string;
              receipt_number: string;
              charge_label: string;
              net_amount: number;
              paid_amount: number;
              first_name: string;
              last_name: string;
            }
          | undefined;

        if (!payRow) {
          this.appendActionLog(tenantId, executionId, 2, 'Vérification paiement & reçu', 'Gestion financière', 'skipped', 'Paiement ou reçu officiel non vérifié.');
          return { status: 'skipped', summary: 'Paiement non vérifié ou reçu absent.' };
        }

        const isPartial = payRow.paid_amount < payRow.net_amount - 0.001;
        if (isPartial && conditions.includePartialPayments === false) {
          this.appendActionLog(tenantId, executionId, 2, 'Vérification règlement', 'Gestion financière', 'skipped', 'Paiement partiel ignoré par configuration.');
          return { status: 'skipped', summary: 'Paiement partiel non notifié selon la règle.' };
        }

        const finRow = this.db
          .prepare(`SELECT currency FROM financial_settings WHERE tenant_id = ?`)
          .get(tenantId) as { currency?: string } | undefined;
        const schoolRow = this.db
          .prepare(`SELECT settings_json FROM schools WHERE tenant_id = ?`)
          .get(tenantId) as { settings_json?: string } | undefined;
        const currency =
          finRow?.currency ||
          String((JSON.parse(schoolRow?.settings_json || '{}') as Record<string, unknown>).currency || 'MAD');

        const parentLinks = this.db
          .prepare(
            `SELECT psl.user_id, u.email AS user_email
             FROM parent_student_links psl
             JOIN school_users su ON su.id = psl.school_user_id
             JOIN users u ON u.id = psl.user_id
             WHERE psl.tenant_id = ? AND psl.student_id = ? AND su.status = 'active' AND psl.can_view_finance = 1`
          )
          .all(tenantId, payRow.student_id) as Array<{ user_id: string; user_email: string }>;

        const studentName = `${payRow.first_name} ${payRow.last_name}`;
        const remainingBalance = Math.max(0, Math.round((payRow.net_amount - payRow.paid_amount) * 100) / 100);
        const msg = applyMessageTokens(
          rule.message_template ||
            'Paiement confirmé ({{amount}} {{currency}}) pour {{student_name}}. Reçu {{receipt_number}} disponible.',
          {
            student_name: studentName,
            amount: payRow.amount,
            currency,
            charge_label: payRow.charge_label,
            receipt_number: payRow.receipt_number,
            remaining_balance: remainingBalance,
            school_name: schoolName,
          }
        );

        let notifCount = 0;
        let emailCount = 0;
        for (const p of parentLinks) {
          if (rule.channel === 'portail_parents' || rule.channel === 'both' || rule.channel === 'interne') {
            const inserted = this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: p.user_id,
              type: 'parent_communication_sent',
              title: `Reçu disponible : ${payRow.receipt_number}`,
              description: `${msg} Solde restant sur cette échéance : ${remainingBalance} ${currency}.`,
              targetPage: 'parent_finance',
              targetSubTab: 'receipts',
              targetId: payRow.payment_id,
              createdAt: nowIso,
            });
            if (inserted) notifCount += 1;
          }
          if ((rule.channel === 'email' || rule.channel === 'both') && isValidEmail(p.user_email)) {
            await this.emailService.sendDirectEmail({
              idempotencyKey: `auto_pay:${executionId}:${p.user_id}`,
              recipientEmail: p.user_email,
              subject: `[${schoolName}] Reçu de paiement ${payRow.receipt_number}`,
              body: msg,
            });
            emailCount += 1;
          }
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          'Synchronisation reçu & solde',
          'Finance & Portail Parents',
          'ok',
          `Reçu ${payRow.receipt_number} vérifié ; ${notifCount} parent(s) notifié(s), solde restant=${remainingBalance}.`
        );
        return {
          status: 'reussie',
          summary: `Reçu ${payRow.receipt_number} disponible (${notifCount} notification(s) parent).`,
        };
      }

      // ---------------------------------------------------------------------
      // MODULE 7 : AUTOMATISATION DES IMPAYÉS (RELANCE CONTRÔLÉE)
      // ---------------------------------------------------------------------
      case 'auto_unpaid_reminder_prepare': {
        const chargeId = String(payload.chargeId || '');
        const ch = this.db
          .prepare(
            `SELECT sc.*, st.first_name, st.last_name,
                    (SELECT g.id FROM guardians g WHERE g.tenant_id = sc.tenant_id AND g.student_id = sc.student_id ORDER BY g.is_primary DESC, g.created_at ASC LIMIT 1) AS guardian_id,
                    (SELECT g.full_name FROM guardians g WHERE g.tenant_id = sc.tenant_id AND g.student_id = sc.student_id ORDER BY g.is_primary DESC, g.created_at ASC LIMIT 1) AS guardian_name,
                    (SELECT g.email FROM guardians g WHERE g.tenant_id = sc.tenant_id AND g.student_id = sc.student_id ORDER BY g.is_primary DESC, g.created_at ASC LIMIT 1) AS guardian_email,
                    (SELECT g.phone FROM guardians g WHERE g.tenant_id = sc.tenant_id AND g.student_id = sc.student_id ORDER BY g.is_primary DESC, g.created_at ASC LIMIT 1) AS guardian_phone
             FROM student_charges sc
             JOIN students st ON st.id = sc.student_id AND st.tenant_id = sc.tenant_id
             WHERE sc.id = ? AND sc.tenant_id = ?`
          )
          .get(chargeId, tenantId) as
          | {
              id: string;
              student_id: string;
              label: string;
              due_date: string;
              net_amount: number;
              paid_amount: number;
              status: string;
              reminder_count: number;
              last_reminded_at: string | null;
              first_name: string;
              last_name: string;
              guardian_id: string | null;
              guardian_name: string | null;
              guardian_email: string | null;
              guardian_phone: string | null;
            }
          | undefined;

        if (!ch || ch.status === 'cancelled' || ch.status === 'paid') {
          this.appendActionLog(tenantId, executionId, 2, 'Conditions impayé', 'Impayés', 'skipped', 'Échéance soldée ou annulée.');
          return { status: 'skipped', summary: 'Échéance déjà soldée ou annulée.' };
        }

        const remaining = Math.round((ch.net_amount - ch.paid_amount) * 100) / 100;
        if (remaining <= 0) {
          return { status: 'skipped', summary: 'Solde nul.' };
        }

        const minOverdueDays = Math.max(0, Number(conditions.minOverdueDays ?? 3));
        const cutoffDueDate = getIsoDateDaysAgo(minOverdueDays);
        if (ch.due_date > cutoffDueDate) {
          this.appendActionLog(tenantId, executionId, 2, 'Conditions impayé', 'Impayés', 'skipped', `Retard inférieur à ${minOverdueDays} jour(s).`);
          return { status: 'skipped', summary: `Délai de grâce (${minOverdueDays}j) non dépassé.` };
        }

        const maxReminders = Math.max(1, Number(conditions.maxRemindersPerCharge ?? 3));
        if ((ch.reminder_count || 0) >= maxReminders) {
          this.appendActionLog(tenantId, executionId, 2, 'Limitation des envois', 'Impayés', 'skipped', 'Plafond de relances atteint.');
          return { status: 'skipped', summary: 'Plafond maximal de relances atteint pour cette échéance.' };
        }

        const minDaysBetween = Math.max(1, Number(conditions.minDaysBetweenReminders ?? 7));
        if (ch.last_reminded_at) {
          const daysSince = (Date.now() - Date.parse(ch.last_reminded_at)) / 86400_000;
          if (daysSince < minDaysBetween) {
            this.appendActionLog(tenantId, executionId, 2, 'Limitation fréquence', 'Impayés', 'skipped', 'Délai minimum entre relances non écoulé.');
            return { status: 'skipped', summary: 'Relance récente existante : envoi différé.' };
          }
        }

        const parentLinks = this.db
          .prepare(
            `SELECT psl.user_id, u.email AS user_email
             FROM parent_student_links psl
             JOIN school_users su ON su.id = psl.school_user_id
             JOIN users u ON u.id = psl.user_id
             WHERE psl.tenant_id = ? AND psl.student_id = ? AND su.status = 'active' AND psl.can_view_finance = 1`
          )
          .all(tenantId, ch.student_id) as Array<{ user_id: string; user_email: string }>;

        if (parentLinks.length === 0 && !ch.guardian_id) {
          this.appendActionLog(tenantId, executionId, 2, 'Vérification destinataire', 'Impayés', 'skipped', 'Aucun responsable financier autorisé trouvé.');
          return { status: 'skipped', summary: 'Destinataire autorisé manquant.' };
        }

        const finRow = this.db
          .prepare(`SELECT currency FROM financial_settings WHERE tenant_id = ?`)
          .get(tenantId) as { currency?: string } | undefined;
        const currency = finRow?.currency || 'MAD';
        const studentName = `${ch.first_name} ${ch.last_name}`;
        const guardianName = ch.guardian_name || 'Responsable légal';
        const subject = `Rappel d'échéance — ${ch.label}`;
        const body = applyMessageTokens(
          rule.message_template ||
            'Bonjour {{guardian_name}}, une échéance de {{amount_due}} {{currency}} pour {{student_name}} ({{charge_label}}) est en attente depuis le {{due_date}}.',
          {
            guardian_name: guardianName,
            student_name: studentName,
            charge_label: ch.label,
            due_date: ch.due_date,
            amount_due: remaining,
            currency,
            school_name: schoolName,
          }
        );

        // Si validation humaine activée (défaut sur relance financière), préparer sans envoyer !
        if (rule.require_human_validation === 1 && !payload.humanApproved) {
          const staffUsers = this.getStaffRecipientUsers(tenantId, ['direction', 'administration']);
          for (const stUser of staffUsers) {
            this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: stUser.user_id,
              type: 'parent_communication_sent',
              title: `Relance impayé prête à valider`,
              description: `Échéance « ${ch.label} » (${remaining} ${currency}) échue le ${ch.due_date} — validation requise dans Paramètres > Automatisations.`,
              targetPage: 'admin_school',
              targetSubTab: 'automations',
              targetId: executionId,
              createdAt: nowIso,
            });
          }
          this.appendActionLog(
            tenantId,
            executionId,
            2,
            'Préparation relance (validation humaine)',
            'Impayés & Communications parents',
            'pending_validation',
            `Relance préparée pour l'échéance #${ch.id} (${remaining} ${currency}), en attente de validation Direction/Administration.`
          );
          return {
            status: 'en_attente',
            summary: `Relance préparée (${remaining} ${currency}) en attente de validation humaine.`,
            pendingPayload: {
              chargeId: ch.id,
              studentId: ch.student_id,
              amountDue: remaining,
              currency,
              subject,
            },
          };
        }

        // Exécution effective de la relance après validation ou en mode direct
        const effectiveChannel =
          rule.channel === 'email' && ch.guardian_email && isValidEmail(ch.guardian_email)
            ? 'email'
            : 'portail_parent';

        const reminderId = generateId('rem');
        this.db
          .prepare(
            `INSERT INTO payment_reminders (
              id, tenant_id, student_id, charge_id, guardian_name, guardian_email, guardian_phone,
              channel, subject, message, amount_due, status, sent_by_user_id, sent_by_name, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            reminderId,
            tenantId,
            ch.student_id,
            ch.id,
            ch.guardian_name || null,
            ch.guardian_email || null,
            ch.guardian_phone || null,
            effectiveChannel,
            subject,
            body,
            remaining,
            effectiveChannel === 'email' ? 'queued' : 'sent',
            params.actorUserId || 'system_automation',
            payload.approvedByName ? String(payload.approvedByName) : 'AutomationEngine',
            nowIso
          );

        this.db
          .prepare(
            `UPDATE student_charges
             SET reminder_count = COALESCE(reminder_count, 0) + 1, last_reminded_at = ?, updated_at = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(nowIso, nowIso, ch.id, tenantId);

        this.db
          .prepare(
            `INSERT INTO financial_charge_history (
              id, tenant_id, charge_id, action, details, actor_user_id, actor_name, created_at
            ) VALUES (?, ?, ?, 'reminded', ?, ?, ?, ?)`
          )
          .run(
            generateId('fhist'),
            tenantId,
            ch.id,
            `Relance automatisée (${effectiveChannel}) — Solde : ${remaining} ${currency}`,
            params.actorUserId || 'system_automation',
            payload.approvedByName ? String(payload.approvedByName) : 'AutomationEngine',
            nowIso
          );

        let sentNotifs = 0;
        for (const p of parentLinks) {
          const inserted = this.insertNotificationIdempotent({
            tenantId,
            recipientUserId: p.user_id,
            type: 'parent_communication_sent',
            title: subject,
            description: body,
            targetPage: 'parent_finance',
            targetSubTab: 'finance',
            targetId: ch.id,
            createdAt: nowIso,
          });
          if (inserted) sentNotifs += 1;
        }

        if ((rule.channel === 'email' || rule.channel === 'both') && ch.guardian_email && isValidEmail(ch.guardian_email)) {
          await this.emailService.sendDirectEmail({
            idempotencyKey: `auto_rem_email:${executionId}:${ch.id}`,
            recipientEmail: ch.guardian_email,
            subject: `[${schoolName}] ${subject}`,
            body,
          });
        }

        this.appendActionLog(
          tenantId,
          executionId,
          3,
          'Envoi relance contrôlée',
          'Finance & Portail Parents',
          'ok',
          `Relance #${reminderId} enregistrée (${sentNotifs} notification(s) portail).`
        );
        return {
          status: 'reussie',
          summary: `Relance envoyée (${remaining} ${currency}, ${sentNotifs} notification(s) parent).`,
        };
      }

      // ---------------------------------------------------------------------
      // MODULE 8 : AUTOMATISATION DES INSCRIPTIONS
      // ---------------------------------------------------------------------
      case 'auto_enrollment_sync': {
        const enrollmentId = String(payload.enrollmentId || '');
        const enr = this.db
          .prepare(
            `SELECT e.*, s.first_name, s.last_name, s.status AS student_status, c.name AS class_name
             FROM enrollments e
             JOIN students s ON s.id = e.student_id AND s.tenant_id = e.tenant_id
             JOIN classes c ON c.id = e.class_id AND c.tenant_id = e.tenant_id
             WHERE e.id = ? AND e.tenant_id = ?`
          )
          .get(enrollmentId, tenantId) as
          | {
              id: string;
              student_id: string;
              academic_year_id: string;
              class_id: string;
              enrollment_type: string;
              status: string;
              first_name: string;
              last_name: string;
              student_status: string;
              class_name: string;
            }
          | undefined;

        if (!enr || enr.status !== 'confirmee') {
          this.appendActionLog(tenantId, executionId, 2, 'Vérification inscription', 'Inscriptions', 'skipped', 'Inscription non confirmée.');
          return { status: 'skipped', summary: 'Inscription non confirmée.' };
        }

        // Réutiliser le dossier élève existant (mise à jour statut sans création de doublon)
        if (enr.enrollment_type !== 'departure' && enr.student_status !== 'active') {
          this.db
            .prepare(`UPDATE students SET status = 'active', updated_at = ? WHERE id = ? AND tenant_id = ?`)
            .run(nowIso, enr.student_id, tenantId);
        }

        // Recalculer l'effectif confirmé de la classe & synchroniser un éventuel miroir school_classes
        const countRow = this.db
          .prepare(`SELECT COUNT(*) AS cnt FROM enrollments WHERE tenant_id = ? AND class_id = ? AND status = 'confirmee'`)
          .get(tenantId, enr.class_id) as { cnt: number };
        this.db
          .prepare(`UPDATE classes SET updated_at = ? WHERE id = ? AND tenant_id = ?`)
          .run(nowIso, enr.class_id, tenantId);
        this.db
          .prepare(`UPDATE school_classes SET students_count = ? WHERE tenant_id = ? AND lower(name) = lower(?)`)
          .run(countRow.cnt, tenantId, enr.class_name);

        // Préparer les frais d'inscription applicables s'il existe un fee_type d'inscription actif et aucun frais déjà créé
        let feePrepared = false;
        if (conditions.prepareDefaultRegistrationFee !== false && enr.enrollment_type !== 'departure') {
          const existingRegCharge = this.db
            .prepare(
              `SELECT sc.id
               FROM student_charges sc
               LEFT JOIN fee_types ft ON ft.id = sc.fee_type_id
               WHERE sc.tenant_id = ? AND sc.student_id = ? AND sc.academic_year_id = ?
                 AND sc.status != 'cancelled'
                 AND (ft.category = 'inscription' OR lower(sc.label) LIKE '%inscription%')
               LIMIT 1`
            )
            .get(tenantId, enr.student_id, enr.academic_year_id);

          if (!existingRegCharge) {
            const regFeeType = this.db
              .prepare(
                `SELECT id, name, default_amount
                 FROM fee_types
                 WHERE tenant_id = ? AND category = 'inscription' AND enabled = 1
                 ORDER BY created_at ASC LIMIT 1`
              )
              .get(tenantId) as { id: string; name: string; default_amount: number } | undefined;

            if (regFeeType && regFeeType.default_amount > 0) {
              const due = getIsoDateDaysAhead(15);
              this.db
                .prepare(
                  `INSERT INTO student_charges (
                    id, tenant_id, academic_year_id, student_id, class_id, fee_type_id,
                    label, due_date, base_amount, discount_amount, net_amount, paid_amount,
                    status, notes, created_at, updated_at
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 'unpaid', ?, ?, ?)`
                )
                .run(
                  generateId('chg'),
                  tenantId,
                  enr.academic_year_id,
                  enr.student_id,
                  enr.class_id,
                  regFeeType.id,
                  regFeeType.name,
                  due,
                  regFeeType.default_amount,
                  regFeeType.default_amount,
                  'Frais préparé automatiquement lors de la confirmation d’inscription.',
                  nowIso,
                  nowIso
                );
              feePrepared = true;
            }
          }
        }

        let adminNotifs = 0;
        if (conditions.notifyAdministration !== false) {
          const staff = this.getStaffRecipientUsers(tenantId, ['direction', 'administration']);
          for (const stUser of staff) {
            const inserted = this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: stUser.user_id,
              type: 'parent_communication_sent',
              title: `Inscription confirmée : ${enr.first_name} ${enr.last_name}`,
              description: `Classe ${enr.class_name} (${countRow.cnt} inscrit(s) confirmé(s))${
                feePrepared ? ' — frais d’inscription préparés.' : '.'
              }`,
              targetPage: 'enrollments',
              targetSubTab: 'enrollments',
              targetId: enr.id,
              createdAt: nowIso,
            });
            if (inserted) adminNotifs += 1;
          }
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          'Synchronisation effectifs & frais',
          'Inscriptions / Classes / Finance',
          'ok',
          `Effectif ${enr.class_name}=${countRow.cnt}, frais préparé=${feePrepared ? 'oui' : 'non'}, ${adminNotifs} notif(s) admin.`
        );
        return {
          status: 'reussie',
          summary: `Effectif ${enr.class_name} actualisé (${countRow.cnt})${feePrepared ? ', frais d’inscription préparés' : ''}.`,
        };
      }

      // ---------------------------------------------------------------------
      // MODULE 9 : AUTOMATISATION DES AFFECTATIONS ENSEIGNANTS
      // ---------------------------------------------------------------------
      case 'auto_teacher_assignment_sync': {
        const teacherId = String(payload.teacherId || '');
        const teacher = this.db
          .prepare(`SELECT id, first_name, last_name FROM teachers WHERE id = ? AND tenant_id = ?`)
          .get(teacherId, tenantId) as
          | { id: string; first_name: string; last_name: string }
          | undefined;
        if (!teacher) {
          return { status: 'skipped', summary: 'Enseignant introuvable.' };
        }

        const assignedClasses = this.db
          .prepare(
            `SELECT DISTINCT c.id, c.name
             FROM class_assignments ca
             JOIN classes c ON c.id = ca.class_id
             WHERE ca.tenant_id = ? AND ca.teacher_id = ?`
          )
          .all(tenantId, teacherId) as Array<{ id: string; name: string }>;

        const linkedAccount = this.db
          .prepare(
            `SELECT user_id, school_role, status
             FROM school_users
             WHERE tenant_id = ? AND teacher_id = ? AND status = 'active'
             LIMIT 1`
          )
          .get(tenantId, teacherId) as
          | { user_id: string; school_role: string; status: string }
          | undefined;

        let notified = 0;
        if (linkedAccount && conditions.notifyTeacher !== false) {
          const classNames = assignedClasses.map((c) => c.name).join(', ') || 'aucune classe';
          const inserted = this.insertNotificationIdempotent({
            tenantId,
            recipientUserId: linkedAccount.user_id,
            type: 'parent_communication_sent',
            title: `Affectation de classes mise à jour`,
            description: `Votre espace enseignant reflète désormais vos classes autorisées : ${classNames}.`,
            targetPage: 'teacher_classes',
            targetSubTab: 'classes',
            targetId: teacherId,
            createdAt: nowIso,
          });
          if (inserted) notified += 1;
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          'Synchronisation espace enseignant',
          'Enseignants & Portail Enseignant',
          'ok',
          `${assignedClasses.length} classe(s) autorisée(s) synchronisée(s) sans élévation de rôle (${notified} notification).`
        );
        return {
          status: 'reussie',
          summary: `Espace enseignant mis à jour (${assignedClasses.length} classe(s), ${notified} notification).`,
        };
      }

      // ---------------------------------------------------------------------
      // MODULE 10 : AUTOMATISATION DES ÉVALUATIONS
      // ---------------------------------------------------------------------
      case 'auto_assessment_reminder': {
        const assessmentId = String(payload.assessmentId || '');
        const subEvent = String(payload.subEvent || 'scheduled');
        const asmt = this.db
          .prepare(
            `SELECT a.*, c.name AS class_name, s.name AS subject_name
             FROM assessments a
             JOIN classes c ON c.id = a.class_id
             JOIN subjects s ON s.id = a.subject_id
             WHERE a.id = ? AND a.tenant_id = ?`
          )
          .get(assessmentId, tenantId) as
          | {
              id: string;
              title: string;
              assessment_date: string;
              status: string;
              class_id: string;
              teacher_id: string | null;
              class_name: string;
              subject_name: string;
            }
          | undefined;

        if (!asmt) {
          return { status: 'skipped', summary: 'Évaluation introuvable.' };
        }

        // Ne jamais publier automatiquement les notes non validées
        if (subEvent === 'grades_submitted_for_validation') {
          if (conditions.notifyDirectionOnSubmission === false) {
            return { status: 'skipped', summary: 'Notification soumission désactivée.' };
          }
          const dirUsers = this.getStaffRecipientUsers(tenantId, ['direction']);
          let count = 0;
          for (const d of dirUsers) {
            const inserted = this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: d.user_id,
              type: 'parent_communication_sent',
              title: `Notes à valider : ${asmt.title}`,
              description: `Des notes ont été soumises pour « ${asmt.title} » (${asmt.class_name} — ${asmt.subject_name}). Validation Direction requise avant publication.`,
              targetPage: 'ped_grades_averages',
              targetSubTab: 'grades',
              targetId: asmt.id,
              createdAt: nowIso,
            });
            if (inserted) count += 1;
          }
          this.appendActionLog(
            tenantId,
            executionId,
            2,
            'Alerte validation Direction',
            'Gestion pédagogique',
            'ok',
            `${count} membre(s) de la Direction notifié(s) pour validation des notes (aucune publication auto).`
          );
          return { status: 'reussie', summary: `Direction informée pour validation (${count}).` };
        }

        // Rappel enseignant (évaluation programmée ou échéance proche)
        const targetTeacherIds = new Set<string>();
        if (asmt.teacher_id) targetTeacherIds.add(asmt.teacher_id);
        const classTeachers = this.db
          .prepare(`SELECT DISTINCT teacher_id FROM class_assignments WHERE tenant_id = ? AND class_id = ?`)
          .all(tenantId, asmt.class_id) as Array<{ teacher_id: string }>;
        for (const ct of classTeachers) targetTeacherIds.add(ct.teacher_id);

        let notified = 0;
        if (targetTeacherIds.size > 0) {
          const teacherUsers = this.db
            .prepare(
              `SELECT user_id FROM school_users
               WHERE tenant_id = ? AND status = 'active' AND school_role = 'enseignant'
                 AND teacher_id IN (${Array.from(targetTeacherIds).map(() => '?').join(',')})`
            )
            .all(tenantId, ...Array.from(targetTeacherIds)) as Array<{ user_id: string }>;

          for (const tu of teacherUsers) {
            const inserted = this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: tu.user_id,
              type: 'parent_communication_sent',
              title:
                subEvent === 'upcoming'
                  ? `Évaluation proche : ${asmt.title}`
                  : `Évaluation programmée : ${asmt.title}`,
              description: `${asmt.subject_name} (${asmt.class_name}) prévue le ${asmt.assessment_date}. Pensez à la saisie des notes.`,
              targetPage: 'teacher_grades',
              targetSubTab: 'grades',
              targetId: asmt.id,
              createdAt: nowIso,
            });
            if (inserted) notified += 1;
          }
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          'Rappel enseignant évaluation',
          'Pédagogie & Portail Enseignant',
          'ok',
          `${notified} enseignant(s) notifié(s) pour l’évaluation « ${asmt.title} » (${asmt.assessment_date}).`
        );
        return { status: 'reussie', summary: `Rappel évaluation traité (${notified} enseignant(s)).` };
      }

      // ---------------------------------------------------------------------
      // MODULE 11 : AUTOMATISATION DES DOCUMENTS ADMINISTRATIFS
      // ---------------------------------------------------------------------
      case 'auto_document_workflow_notify': {
        const subEvent = String(payload.subEvent || '');
        const documentId = payload.documentId ? String(payload.documentId) : null;
        const requestId = payload.requestId ? String(payload.requestId) : null;
        const referenceCode = String(payload.referenceCode || '');
        const title = String(payload.title || 'Document administratif');
        const recipientUserIds = Array.isArray(payload.recipientUserIds)
          ? payload.recipientUserIds.map(String).filter(Boolean)
          : [];
        const targetPage = String(payload.targetPage || 'admin_documents');
        const targetSubTab = String(payload.targetSubTab || 'documents');
        const notifTitle = String(payload.notifTitle || title);
        const notifDescription = String(payload.notifDescription || `Mise à jour ${referenceCode}`);
        const notifType =
          subEvent === 'rejected' ? 'parent_communication_failed' : 'parent_communication_sent';

        if (subEvent === 'request_created' && conditions.notifyOnRequest === false) {
          return { status: 'skipped', summary: 'Notification de demande désactivée.' };
        }
        if (subEvent === 'submitted' && conditions.notifyDirectionOnSubmit === false) {
          return { status: 'skipped', summary: 'Notification de soumission désactivée.' };
        }
        if ((subEvent === 'validated' || subEvent === 'rejected') && conditions.notifyRequesterOnDecision === false) {
          return { status: 'skipped', summary: 'Notification de décision désactivée.' };
        }

        let createdCount = 0;
        for (const uid of Array.from(new Set(recipientUserIds))) {
          const inserted = this.insertNotificationIdempotent({
            tenantId,
            recipientUserId: uid,
            type: notifType,
            title: notifTitle,
            description: notifDescription,
            targetPage,
            targetSubTab,
            targetId: documentId || requestId,
            createdAt: nowIso,
          });
          if (inserted) createdCount += 1;
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          `Workflow document (${subEvent})`,
          'Administration > Documents',
          'ok',
          `${createdCount} notification(s) acheminée(s) sans altérer le statut officiel.`
        );
        return {
          status: 'reussie',
          summary: `Workflow documentaire (${subEvent}) synchronisé (${createdCount} notification(s)).`,
        };
      }

      // ---------------------------------------------------------------------
      // MODULE 12 : AUTOMATISATION DES COMMUNICATIONS
      // ---------------------------------------------------------------------
      case 'auto_communication_scheduler': {
        const subEvent = String(payload.subEvent || 'sweep');
        if (subEvent === 'parent_comm_failed') {
          if (conditions.notifyStaffOnDeliveryFailure === false) {
            return { status: 'skipped', summary: 'Alerte échec envoi désactivée.' };
          }
          const staff = this.getStaffRecipientUsers(tenantId, ['direction', 'administration']);
          let count = 0;
          for (const st of staff) {
            const inserted = this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: st.user_id,
              type: 'parent_communication_failed',
              title: 'Échec d’envoi communication parent',
              description: String(payload.reason || 'Vérifiez les coordonnées du destinataire ou relancez l’envoi.'),
              targetPage: 'comm_parents',
              targetSubTab: 'parents',
              targetId: payload.parentCommId ? String(payload.parentCommId) : null,
              createdAt: nowIso,
            });
            if (inserted) count += 1;
          }
          this.appendActionLog(tenantId, executionId, 2, 'Suivi échec envoi', 'Communication', 'ok', `${count} alerte(s) équipe créées.`);
          return { status: 'reussie', summary: `Alerte échec communication enregistrée (${count}).` };
        }

        if (conditions.publishDueAnnouncements === false) {
          return { status: 'skipped', summary: 'Publication programmée désactivée.' };
        }

        const due = this.db
          .prepare(
            `SELECT id, title, author_user_id FROM announcements
             WHERE tenant_id = ? AND status = 'programmee' AND publish_at IS NOT NULL AND publish_at <= ?`
          )
          .all(tenantId, nowIso) as Array<{ id: string; title: string; author_user_id: string }>;

        if (due.length === 0) {
          return { status: 'skipped', summary: 'Aucune annonce programmée arrivée à échéance.' };
        }

        for (const ann of due) {
          this.db
            .prepare(
              `UPDATE announcements SET status = 'publiee', published_at = COALESCE(published_at, ?), updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(nowIso, nowIso, ann.id, tenantId);
          const users = this.db
            .prepare(`SELECT user_id FROM school_users WHERE tenant_id = ? AND status = 'active' AND user_id != ?`)
            .all(tenantId, ann.author_user_id) as Array<{ user_id: string }>;
          for (const u of users) {
            this.insertNotificationIdempotent({
              tenantId,
              recipientUserId: u.user_id,
              type: 'announcement_published',
              title: `Nouvelle annonce : ${ann.title}`,
              description: 'Une annonce programmée vient d’être publiée sur votre espace EduSmart AI.',
              targetPage: 'comm_announcements',
              targetSubTab: 'announcements',
              targetId: ann.id,
              createdAt: nowIso,
            });
          }
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          'Publication annonces programmées',
          'Communication',
          'ok',
          `${due.length} annonce(s) programmée(s) publiée(s) et notifiée(s).`
        );
        return { status: 'reussie', summary: `${due.length} annonce(s) programmée(s) publiée(s).` };
      }

      // ---------------------------------------------------------------------
      // MODULE 13 : AUTOMATISATION SUPPORT SAAS (SÉPARÉ DE LA COM SCOLAIRE)
      // ---------------------------------------------------------------------
      case 'auto_saas_support_triage': {
        const hours = Math.max(1, Number(conditions.unansweredHoursThreshold ?? 24));
        const cutoff = new Date(Date.now() - hours * 3600_000).toISOString();
        const todayKey = nowIso.slice(0, 10);
        const schoolRow = this.db
          .prepare(`SELECT name, admin_email FROM schools WHERE tenant_id = ?`)
          .get(tenantId) as { name: string; admin_email: string } | undefined;

        const staleTickets = this.db
          .prepare(
            `SELECT id, ticket_number, subject, priority
             FROM support_tickets
             WHERE tenant_id = ?
               AND status IN ('nouveau', 'en_cours')
               AND COALESCE(last_support_message_at, created_at) <= ?
             ORDER BY CASE priority WHEN 'critique' THEN 0 WHEN 'haute' THEN 1 ELSE 2 END ASC, created_at ASC
             LIMIT 10`
          )
          .all(tenantId, cutoff) as Array<{
          id: string;
          ticket_number: string;
          subject: string;
          priority: string;
        }>;

        const staleDemo = this.db
          .prepare(
            `SELECT id, reference_code, institution_name
             FROM demo_requests
             WHERE lower(email) = lower(?) AND status IN ('nouveau', 'en_cours') AND created_at <= ?
             LIMIT 5`
          )
          .all(schoolRow?.admin_email || '', cutoff) as Array<{
          id: string;
          reference_code: string;
          institution_name: string;
        }>;

        const staleSubs = this.db
          .prepare(
            `SELECT id, reference_code, institution_name
             FROM subscription_requests
             WHERE lower(email) = lower(?) AND status IN ('nouvelle_demande', 'en_cours_de_traitement') AND created_at <= ?
             LIMIT 5`
          )
          .all(schoolRow?.admin_email || '', cutoff) as Array<{
          id: string;
          reference_code: string;
          institution_name: string;
        }>;

        let createdAlerts = 0;
        for (const tkt of staleTickets) {
          const refKey = `${tkt.ticket_number}_STALE_${todayKey}`;
          const alreadyNotified = this.db
            .prepare(`SELECT id FROM notifications WHERE reference_code = ? LIMIT 1`)
            .get(refKey);
          if (!alreadyNotified) {
            this.db
              .prepare(
                `INSERT INTO notifications (id, type, reference_code, message, institution_name, target_link, priority, read, created_at)
                 VALUES (?, 'SUPPORT_TICKET_STALE', ?, ?, ?, ?, ?, 0, ?)`
              )
              .run(
                generateId('notif'),
                refKey,
                `Relance ticket sans réponse (>${hours}h) : ${tkt.ticket_number} — ${tkt.subject}`,
                schoolRow?.name || schoolName,
                `/admin?tab=support&ticketId=${encodeURIComponent(tkt.id)}`,
                tkt.priority === 'critique' || tkt.priority === 'haute' ? 'haute' : 'normale',
                nowIso
              );
            createdAlerts += 1;
          }
        }

        const totalPending = staleTickets.length + staleDemo.length + staleSubs.length;
        if (totalPending === 0 && !payload.referenceCode) {
          return { status: 'skipped', summary: 'Aucune demande ni ticket SaaS en attente au-delà du seuil.' };
        }

        if (staleDemo.length + staleSubs.length > 0 || payload.referenceCode) {
          const ref = String(payload.referenceCode || staleSubs[0]?.reference_code || staleDemo[0]?.reference_code || 'SAAS');
          const reqNotifKey = `${ref}_REQ_${todayKey}`;
          const exists = this.db
            .prepare(`SELECT id FROM notifications WHERE reference_code = ? LIMIT 1`)
            .get(reqNotifKey);
          if (!exists) {
            this.db
              .prepare(
                `INSERT INTO notifications (id, type, reference_code, message, institution_name, target_link, priority, read, created_at)
                 VALUES (?, 'SAAS_SUPPORT_REMINDER', ?, ?, ?, '/admin?tab=requests', 'normale', 0, ?)`
              )
              .run(
                generateId('notif'),
                reqNotifKey,
                `Suivi support SaaS automatique : ${Math.max(1, staleDemo.length + staleSubs.length)} demande(s) commerciale(s) à traiter pour ${schoolRow?.name || schoolName}.`,
                schoolRow?.name || schoolName,
                nowIso
              );
            createdAlerts += 1;
          }
        }

        this.appendActionLog(
          tenantId,
          executionId,
          2,
          'Alerte support SaaS isolée',
          'Support SaaS Backoffice',
          'ok',
          `${staleTickets.length} ticket(s) support sans réponse vérifié(s), ${createdAlerts} alerte(s) Super Admin créée(s) (strictement isolées des portails scolaires).`
        );
        return {
          status: 'reussie',
          summary: `${staleTickets.length} ticket(s) et ${staleDemo.length + staleSubs.length} demande(s) SaaS vérifiés (${createdAlerts} alerte(s)).`,
        };
      }
    }
  }

  // =========================================================================
  // 3. PLANIFICATION & TÂCHES PÉRIODIQUES
  // =========================================================================

  async runScheduledSweepsForTenant(
    tenantId: string,
    actorUserId?: string | null
  ): Promise<{
    overdueChecked: number;
    overdueTriggered: number;
    upcomingAssessmentsChecked: number;
    announcementsPublished: number;
    saasChecked: number;
  }> {
    this.ensureTenantRules(tenantId);
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const weekWindow = `${today.slice(0, 7)}-w${Math.ceil(Number(today.slice(8, 10)) / 7)}`;

    // 1. Impayés dépassés
    const unpaidCharges = this.db
      .prepare(
        `SELECT id FROM student_charges
         WHERE tenant_id = ? AND status IN ('unpaid', 'partial')
           AND (net_amount - paid_amount) > 0 AND due_date <= ?
         ORDER BY due_date ASC
         LIMIT 40`
      )
      .all(tenantId, today) as Array<{ id: string }>;

    let overdueTriggered = 0;
    for (const ch of unpaidCharges) {
      const res = await this.dispatchEvent({
        tenantId,
        eventName: 'finance.charge_overdue_sweep',
        idempotencyKey: `overdue:${ch.id}:${weekWindow}`,
        targetEntityType: 'student_charge',
        targetEntityId: ch.id,
        actorUserId: actorUserId || null,
        actorRole: 'system',
        payload: { chargeId: ch.id },
      });
      overdueTriggered += res.dispatched + res.pendingValidation;
    }

    // 2. Évaluations proches (dans les 2 prochains jours)
    const upcomingLimit = getIsoDateDaysAhead(2);
    const upcomingAssessments = this.db
      .prepare(
        `SELECT id FROM assessments
         WHERE tenant_id = ? AND status IN ('programmee', 'en_cours')
           AND assessment_date >= ? AND assessment_date <= ?
         LIMIT 30`
      )
      .all(tenantId, today, upcomingLimit) as Array<{ id: string }>;

    for (const asmt of upcomingAssessments) {
      await this.dispatchEvent({
        tenantId,
        eventName: 'pedagogy.assessment_event',
        idempotencyKey: `asmt_upcoming:${asmt.id}:${today}`,
        targetEntityType: 'assessment',
        targetEntityId: asmt.id,
        actorUserId: actorUserId || null,
        actorRole: 'system',
        payload: { assessmentId: asmt.id, subEvent: 'upcoming' },
      });
    }

    // 3. Annonces programmées arrivées à échéance
    const dueAnnouncements = this.db
      .prepare(
        `SELECT id FROM announcements
         WHERE tenant_id = ? AND status = 'programmee' AND publish_at IS NOT NULL AND publish_at <= ?
         ORDER BY publish_at ASC LIMIT 30`
      )
      .all(tenantId, nowIso) as Array<{ id: string }>;

    const commRes =
      dueAnnouncements.length > 0
        ? await this.dispatchEvent({
            tenantId,
            eventName: 'communication.schedule_sweep',
            idempotencyKey: `comm_due:${dueAnnouncements.map((a) => a.id).join(',')}`,
            targetEntityType: 'announcement',
            actorUserId: actorUserId || null,
            actorRole: 'system',
            payload: { subEvent: 'sweep', dueCount: dueAnnouncements.length },
          })
        : { dispatched: 0, pendingValidation: 0, skipped: 0, failed: 0 };

    // 4. Support SaaS
    const saasRes = await this.dispatchEvent({
      tenantId,
      eventName: 'saas.support_event',
      idempotencyKey: `saas_sweep:${today}`,
      targetEntityType: 'saas_support',
      actorUserId: actorUserId || null,
      actorRole: 'system',
      payload: { subEvent: 'sweep' },
    });

    // Mise à jour des horaires de planification
    this.db
      .prepare(
        `UPDATE automation_schedules
         SET last_run_at = ?, next_run_at = ?, last_summary = ?, updated_at = ?
         WHERE tenant_id = ?`
      )
      .run(
        nowIso,
        new Date(Date.now() + 3600_000).toISOString(),
        `${overdueTriggered} impayé(s), ${upcomingAssessments.length} éval(s), ${commRes.dispatched} annonce(s)`,
        nowIso,
        tenantId
      );

    return {
      overdueChecked: unpaidCharges.length,
      overdueTriggered,
      upcomingAssessmentsChecked: upcomingAssessments.length,
      announcementsPublished: commRes.dispatched,
      saasChecked: saasRes.dispatched,
    };
  }

  async runDueSchedulesAllTenants(): Promise<void> {
    const activeTenants = this.db
      .prepare(`SELECT tenant_id FROM schools WHERE status = 'actif'`)
      .all() as Array<{ tenant_id: string }>;
    for (const t of activeTenants) {
      await this.runScheduledSweepsForTenant(t.tenant_id).catch(() => undefined);
    }
  }

  // =========================================================================
  // 4. CONSULTATION, CONFIGURATION, VALIDATION HUMAINE & REPRISE CONTRÔLÉE
  // =========================================================================

  getWorkspace(ctx: SchoolActorContext) {
    this.ensureTenantRules(ctx.tenantId);

    const rules = this.db
      .prepare(
        `SELECT * FROM automation_rules WHERE tenant_id = ? ORDER BY category ASC, name ASC`
      )
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const triggers = this.db
      .prepare(`SELECT * FROM automation_triggers WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const conditions = this.db
      .prepare(`SELECT * FROM automation_conditions WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const schedules = this.db
      .prepare(`SELECT * FROM automation_schedules WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const statsRows = this.db
      .prepare(
        `SELECT status, COUNT(*) AS cnt
         FROM automation_executions
         WHERE tenant_id = ?
         GROUP BY status`
      )
      .all(ctx.tenantId) as Array<{ status: string; cnt: number }>;

    const counts: Record<string, number> = {
      en_attente: 0,
      en_cours: 0,
      reussie: 0,
      echouee: 0,
      annulee: 0,
    };
    for (const s of statsRows) {
      counts[s.status] = s.cnt;
    }

    return {
      rules: rules.map((r) => ({
        ...r,
        enabled: Boolean(r.enabled),
        require_human_validation: Boolean(r.require_human_validation),
        triggers: triggers.filter((t) => t.rule_id === r.id),
        conditions: conditions
          .filter((c) => c.rule_id === r.id)
          .map((c) => ({
            ...c,
            value: (() => {
              try {
                return JSON.parse(String(c.value_json));
              } catch {
                return c.value_json;
              }
            })(),
          })),
        schedule: schedules.find((s) => s.rule_id === r.id) || null,
      })),
      stats: {
        totalRules: rules.length,
        activeRules: rules.filter((r) => Boolean(r.enabled)).length,
        pendingValidations: counts.en_attente,
        succeededExecutions: counts.reussie,
        failedExecutions: counts.echouee,
        cancelledExecutions: counts.annulee,
      },
    };
  }

  updateRuleConfig(
    ctx: SchoolActorContext,
    ruleKey: string,
    input: {
      enabled?: boolean;
      channel?: AutomationChannel;
      requireHumanValidation?: boolean;
      frequencyMode?: AutomationFrequency;
      cooldownMinutes?: number;
      messageTemplate?: string;
      conditions?: Record<string, unknown>;
    }
  ) {
    if (ctx.schoolRole !== 'direction') {
      throw new SaasError(
        403,
        'DIRECTION_ONLY',
        'Seule la Direction peut modifier les règles d’automatisation.'
      );
    }

    this.ensureTenantRules(ctx.tenantId);

    const existing = this.db
      .prepare(`SELECT * FROM automation_rules WHERE tenant_id = ? AND rule_key = ?`)
      .get(ctx.tenantId, ruleKey) as
      | {
          id: string;
          enabled: number;
          channel: AutomationChannel;
          require_human_validation: number;
          frequency_mode: AutomationFrequency;
          cooldown_minutes: number;
          message_template: string | null;
        }
      | undefined;

    if (!existing) {
      throw new SaasError(404, 'RULE_NOT_FOUND', 'Règle d’automatisation introuvable.');
    }

    const nextEnabled = input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing.enabled;
    const nextChannel =
      input.channel && ['portail_parents', 'email', 'both', 'interne'].includes(input.channel)
        ? input.channel
        : existing.channel;
    const nextValidation =
      input.requireHumanValidation !== undefined
        ? input.requireHumanValidation
          ? 1
          : 0
        : existing.require_human_validation;
    const nextFrequency =
      input.frequencyMode && ['immediate', 'daily', 'weekly', 'manual'].includes(input.frequencyMode)
        ? input.frequencyMode
        : existing.frequency_mode;
    const nextCooldown =
      input.cooldownMinutes !== undefined
        ? Math.max(0, Math.min(43200, Math.round(Number(input.cooldownMinutes) || 0)))
        : existing.cooldown_minutes;
    const nextTemplate =
      input.messageTemplate !== undefined
        ? String(input.messageTemplate).trim().slice(0, 1500)
        : existing.message_template;

    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE automation_rules
           SET enabled = ?, channel = ?, require_human_validation = ?, frequency_mode = ?,
               cooldown_minutes = ?, message_template = ?, updated_by_user_id = ?, updated_by_name = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          nextEnabled,
          nextChannel,
          nextValidation,
          nextFrequency,
          nextCooldown,
          nextTemplate || null,
          ctx.userId,
          ctx.fullName,
          nowIso,
          existing.id,
          ctx.tenantId
        );

      if (input.conditions && typeof input.conditions === 'object') {
        const updCond = this.db.prepare(
          `UPDATE automation_conditions SET value_json = ?, updated_at = ?
           WHERE tenant_id = ? AND rule_id = ? AND condition_key = ?`
        );
        for (const [k, v] of Object.entries(input.conditions)) {
          updCond.run(JSON.stringify(v), nowIso, ctx.tenantId, existing.id, k);
        }
      }

      this.db
        .prepare(
          `INSERT INTO school_audit_logs (
            id, tenant_id, actor_user_id, actor_email, actor_role, entity_type, entity_id, action, summary, created_at
          ) VALUES (?, ?, ?, ?, ?, 'automation_rule', ?, 'AUTOMATION_RULE_UPDATED', ?, ?)`
        )
        .run(
          generateId('saud'),
          ctx.tenantId,
          ctx.userId,
          ctx.email,
          ctx.schoolRole,
          existing.id,
          `Règle ${ruleKey} mise à jour (active=${Boolean(nextEnabled)}, validation=${Boolean(nextValidation)}, canal=${nextChannel})`,
          nowIso
        );
    });

    return this.getWorkspace(ctx).rules.find(
      (r) => (r as Record<string, unknown>).rule_key === ruleKey
    );
  }

  listExecutions(
    ctx: SchoolActorContext,
    filters: { status?: string; ruleKey?: string; q?: string; limit?: number } = {}
  ) {
    this.ensureTenantRules(ctx.tenantId);
    const where = [`e.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (filters.status && filters.status !== 'all') {
      where.push(`e.status = ?`);
      params.push(filters.status);
    }
    if (filters.ruleKey && filters.ruleKey !== 'all') {
      where.push(`e.rule_key = ?`);
      params.push(filters.ruleKey);
    }
    if (filters.q && filters.q.trim()) {
      const like = `%${filters.q.trim().toLowerCase()}%`;
      where.push(
        `(lower(e.action_summary) LIKE ? OR lower(COALESCE(e.result_summary, '')) LIKE ? OR lower(e.trigger_event) LIKE ? OR lower(e.id) LIKE ?)`
      );
      params.push(like, like, like, like);
    }

    const limit = Math.max(1, Math.min(200, Number(filters.limit) || 80));
    const items = this.db
      .prepare(
        `SELECT e.*, r.name AS rule_name, r.category AS rule_category, r.channel AS rule_channel
         FROM automation_executions e
         JOIN automation_rules r ON r.id = e.rule_id
         WHERE ${where.join(' AND ')}
         ORDER BY e.created_at DESC
         LIMIT ?`
      )
      .all(...params, limit) as Array<Record<string, unknown>>;

    const ids = items.map((i) => String(i.id));
    const logsByExec = new Map<string, Array<Record<string, unknown>>>();
    if (ids.length > 0) {
      const logRows = this.db
        .prepare(
          `SELECT * FROM automation_action_logs
           WHERE tenant_id = ? AND execution_id IN (${ids.map(() => '?').join(',')})
           ORDER BY step_order ASC, created_at ASC`
        )
        .all(ctx.tenantId, ...ids) as Array<Record<string, unknown>>;
      for (const l of logRows) {
        const execId = String(l.execution_id);
        const list = logsByExec.get(execId) || [];
        list.push(l);
        logsByExec.set(execId, list);
      }
    }

    return items.map((it) => ({
      ...it,
      requires_validation: Boolean(it.requires_validation),
      pending_payload: it.pending_payload_json
        ? (() => {
            try {
              return JSON.parse(String(it.pending_payload_json));
            } catch {
              return null;
            }
          })()
        : null,
      logs: logsByExec.get(String(it.id)) || [],
    }));
  }

  async approvePendingExecution(ctx: SchoolActorContext, executionId: string) {
    const exec = this.db
      .prepare(
        `SELECT e.*, r.channel, r.message_template
         FROM automation_executions e
         JOIN automation_rules r ON r.id = e.rule_id
         WHERE e.id = ? AND e.tenant_id = ?`
      )
      .get(executionId, ctx.tenantId) as
      | {
          id: string;
          rule_id: string;
          rule_key: AutomationRuleKey;
          status: AutomationExecutionStatus;
          pending_payload_json: string | null;
          channel: AutomationChannel;
          message_template: string | null;
        }
      | undefined;

    if (!exec) throw new SaasError(404, 'EXECUTION_NOT_FOUND', 'Exécution introuvable.');
    if (exec.status !== 'en_attente') {
      throw new SaasError(409, 'NOT_PENDING_VALIDATION', 'Cette exécution n’est pas en attente de validation.');
    }

    const pendingPayload = exec.pending_payload_json
      ? (JSON.parse(exec.pending_payload_json) as Record<string, unknown>)
      : {};
    const nowIso = new Date().toISOString();

    const ruleRow = this.db
      .prepare(`SELECT * FROM automation_rules WHERE id = ? AND tenant_id = ?`)
      .get(exec.rule_id, ctx.tenantId) as {
      id: string;
      rule_key: AutomationRuleKey;
      channel: AutomationChannel;
      require_human_validation: number;
      message_template: string | null;
    };
    const schoolRow = this.db
      .prepare(`SELECT name FROM schools WHERE tenant_id = ?`)
      .get(ctx.tenantId) as { name: string };
    const conditions = this.getConditionsMap(ctx.tenantId, exec.rule_id);

    const outcome = await this.executeRuleAction({
      executionId: exec.id,
      tenantId: ctx.tenantId,
      schoolName: schoolRow.name,
      rule: ruleRow,
      conditions,
      payload: {
        ...pendingPayload,
        humanApproved: true,
        approvedByName: ctx.fullName,
      },
      actorUserId: ctx.userId,
    });

    const finalStatus = outcome.status === 'skipped' ? 'annulee' : 'reussie';
    this.db
      .prepare(
        `UPDATE automation_executions
         SET status = ?, result_summary = ?, validated_by_user_id = ?, validated_by_name = ?,
             validated_at = ?, completed_at = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .run(
        finalStatus,
        outcome.summary,
        ctx.userId,
        ctx.fullName,
        nowIso,
        nowIso,
        nowIso,
        exec.id,
        ctx.tenantId
      );

    this.db
      .prepare(`UPDATE automation_rules SET last_executed_at = ?, last_status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
      .run(nowIso, finalStatus, nowIso, exec.rule_id, ctx.tenantId);

    return { ok: true, status: finalStatus, summary: outcome.summary };
  }

  cancelPendingExecution(ctx: SchoolActorContext, executionId: string, reason?: string) {
    const exec = this.db
      .prepare(`SELECT id, status FROM automation_executions WHERE id = ? AND tenant_id = ?`)
      .get(executionId, ctx.tenantId) as { id: string; status: string } | undefined;
    if (!exec) throw new SaasError(404, 'EXECUTION_NOT_FOUND', 'Exécution introuvable.');
    if (exec.status !== 'en_attente') {
      throw new SaasError(409, 'CANNOT_CANCEL', 'Seule une exécution en attente peut être annulée.');
    }

    const nowIso = new Date().toISOString();
    const note = normalizeText(reason, 240) || `Annulée manuellement par ${ctx.fullName}`;
    this.db
      .prepare(
        `UPDATE automation_executions
         SET status = 'annulee', result_summary = ?, validated_by_user_id = ?, validated_by_name = ?,
             validated_at = ?, completed_at = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .run(note, ctx.userId, ctx.fullName, nowIso, nowIso, nowIso, exec.id, ctx.tenantId);

    this.appendActionLog(ctx.tenantId, exec.id, 90, 'Annulation humaine', 'AutomationEngine', 'skipped', note);
    return { ok: true, status: 'annulee' };
  }

  async retryFailedExecution(ctx: SchoolActorContext, executionId: string) {
    const exec = this.db
      .prepare(
        `SELECT * FROM automation_executions WHERE id = ? AND tenant_id = ?`
      )
      .get(executionId, ctx.tenantId) as
      | {
          id: string;
          rule_id: string;
          rule_key: AutomationRuleKey;
          trigger_event: string;
          target_entity_type: string | null;
          target_entity_id: string | null;
          status: AutomationExecutionStatus;
          attempts: number;
          max_attempts: number;
          pending_payload_json: string | null;
        }
      | undefined;

    if (!exec) throw new SaasError(404, 'EXECUTION_NOT_FOUND', 'Exécution introuvable.');
    if (exec.status !== 'echouee') {
      throw new SaasError(409, 'NOT_FAILED_EXECUTION', 'Seule une exécution échouée peut être relancée.');
    }
    if (exec.attempts >= exec.max_attempts) {
      throw new SaasError(
        409,
        'MAX_RETRIES_REACHED',
        `Nombre maximal de tentatives atteint (${exec.attempts}/${exec.max_attempts}).`
      );
    }

    const ruleRow = this.db
      .prepare(`SELECT * FROM automation_rules WHERE id = ? AND tenant_id = ?`)
      .get(exec.rule_id, ctx.tenantId) as {
      id: string;
      rule_key: AutomationRuleKey;
      channel: AutomationChannel;
      require_human_validation: number;
      message_template: string | null;
    };
    const schoolRow = this.db
      .prepare(`SELECT name FROM schools WHERE tenant_id = ?`)
      .get(ctx.tenantId) as { name: string };
    const conditions = this.getConditionsMap(ctx.tenantId, exec.rule_id);

    const payload: Record<string, unknown> = exec.pending_payload_json
      ? (JSON.parse(exec.pending_payload_json) as Record<string, unknown>)
      : {};
    if (exec.target_entity_type === 'attendance_record' && exec.target_entity_id) {
      payload.attendanceRecordId = exec.target_entity_id;
    } else if (exec.target_entity_type === 'report_card' && exec.target_entity_id) {
      payload.reportCardId = exec.target_entity_id;
    } else if (exec.target_entity_type === 'school_payment' && exec.target_entity_id) {
      payload.paymentId = exec.target_entity_id;
    } else if (exec.target_entity_type === 'student_charge' && exec.target_entity_id) {
      payload.chargeId = exec.target_entity_id;
    } else if (exec.target_entity_type === 'enrollment' && exec.target_entity_id) {
      payload.enrollmentId = exec.target_entity_id;
    } else if (exec.target_entity_type === 'teacher' && exec.target_entity_id) {
      payload.teacherId = exec.target_entity_id;
    } else if (exec.target_entity_type === 'assessment' && exec.target_entity_id) {
      payload.assessmentId = exec.target_entity_id;
    }

    const nextAttempts = exec.attempts + 1;
    const nowIso = new Date().toISOString();
    this.db
      .prepare(`UPDATE automation_executions SET status = 'en_cours', attempts = ?, error_message = NULL, updated_at = ? WHERE id = ? AND tenant_id = ?`)
      .run(nextAttempts, nowIso, exec.id, ctx.tenantId);

    try {
      const outcome = await this.executeRuleAction({
        executionId: exec.id,
        tenantId: ctx.tenantId,
        schoolName: schoolRow.name,
        rule: ruleRow,
        conditions,
        payload,
        actorUserId: ctx.userId,
      });

      const finalStatus =
        outcome.status === 'en_attente'
          ? 'en_attente'
          : outcome.status === 'skipped'
          ? 'annulee'
          : 'reussie';
      const doneIso = new Date().toISOString();
      this.db
        .prepare(
          `UPDATE automation_executions
           SET status = ?, result_summary = ?, completed_at = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          finalStatus,
          `${outcome.summary} (Reprise #${nextAttempts})`,
          finalStatus === 'en_attente' ? null : doneIso,
          doneIso,
          exec.id,
          ctx.tenantId
        );
      this.db
        .prepare(`UPDATE automation_rules SET last_executed_at = ?, last_status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(doneIso, finalStatus, doneIso, exec.rule_id, ctx.tenantId);

      return { ok: true, status: finalStatus, attempts: nextAttempts, summary: outcome.summary };
    } catch (err) {
      const failIso = new Date().toISOString();
      const msg = err instanceof Error ? err.message : 'Échec lors de la reprise.';
      this.db
        .prepare(
          `UPDATE automation_executions SET status = 'echouee', error_message = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`
        )
        .run(normalizeText(msg, 400), failIso, exec.id, ctx.tenantId);
      this.appendActionLog(ctx.tenantId, exec.id, 99, `Reprise #${nextAttempts} échouée`, 'AutomationEngine', 'error', msg);
      throw new SaasError(422, 'RETRY_FAILED', msg);
    }
  }
}

export { generateReferenceCode };
