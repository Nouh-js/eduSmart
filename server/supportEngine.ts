import type { DatabaseSync } from 'node:sqlite';
import {
  createSlug,
  generateId,
  generateReferenceCode,
  hashPassword,
  isValidEmail,
  normalizeText,
} from './crypto.ts';
import type { TransactionalEmailService } from './emailService.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import { SUPPORT_CATEGORIES, type SupportCategoryCode } from './supportDb.ts';

export type SupportPriority = 'faible' | 'normale' | 'haute' | 'critique';
export type SupportStatus = 'nouveau' | 'en_cours' | 'en_attente_client' | 'resolu' | 'ferme';
export type KnowledgeAudience = 'all' | 'school_admin' | 'teacher' | 'parent';
export type KnowledgeStatus = 'brouillon' | 'publie' | 'archive';

export interface SupportAttachmentInput {
  fileName: string;
  mimeType: string;
  contentBase64: string;
}

export interface SupportOperatorContext {
  userId: string;
  email: string;
  fullName: string;
  roleCode: 'super_admin' | 'agent_support';
}

const ALLOWED_PRIORITIES: SupportPriority[] = ['faible', 'normale', 'haute', 'critique'];
const ALLOWED_STATUSES: SupportStatus[] = [
  'nouveau',
  'en_cours',
  'en_attente_client',
  'resolu',
  'ferme',
];
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);
const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
const MAX_ATTACHMENTS_PER_ACTION = 3;

export function normalizeSupportCategory(raw: unknown): SupportCategoryCode {
  const val = normalizeText(typeof raw === 'string' ? raw : '', 80).toLowerCase();
  for (const cat of SUPPORT_CATEGORIES) {
    if (
      val === cat.code ||
      val === cat.label.toLowerCase() ||
      val.normalize('NFD').replace(/[\u0300-\u036f]/g, '') ===
        cat.label
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
    ) {
      return cat.code;
    }
  }
  return 'autre';
}

export function getSupportCategoryLabel(code: string): string {
  return SUPPORT_CATEGORIES.find((c) => c.code === code)?.label || 'Autre problème';
}

function sanitizeFileName(raw: string): string {
  const base = raw
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim();
  return (base || 'piece_jointe').slice(0, 120);
}

function addHoursIso(baseIso: string, hours: number): string {
  const t = new Date(baseIso).getTime();
  return new Date(t + Math.max(1, hours) * 3600_000).toISOString();
}

export class SupportEngine {
  private readonly db: DatabaseSync;
  private readonly saasEngine: SaasEngine;
  private readonly emailService: TransactionalEmailService;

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

  requireOperator(session: AuthenticatedSession): SupportOperatorContext {
    if (session.roleCode !== 'super_admin' && session.roleCode !== 'agent_support') {
      throw new SaasError(
        403,
        'FORBIDDEN_SUPPORT_ROLE',
        'Accès réservé au Super Admin et aux Agents Support autorisés.'
      );
    }
    return {
      userId: session.userId,
      email: session.email,
      fullName: session.fullName,
      roleCode: session.roleCode,
    };
  }

  requireSchoolSupportUser(session: AuthenticatedSession) {
    const base = this.saasEngine.verifySchoolAccessFromSession(session);
    const schoolRole = base.user.schoolRole || 'direction';
    if (schoolRole !== 'direction' && schoolRole !== 'administration') {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'La création et le suivi des tickets SaaS sont réservés à la Direction et à l’Administration.'
      );
    }
    return {
      userId: base.user.id,
      email: base.user.email,
      fullName: base.user.fullName,
      schoolRole,
      tenantId: base.school.tenantId,
      schoolId: base.school.id,
      schoolName: base.school.name,
      planCode: base.subscription.planCode,
      subscriptionStatus: base.subscription.status,
      accessAllowed: base.accessAllowed,
    };
  }

  private getSlaTarget(priority: SupportPriority): {
    firstResponseHours: number;
    resolutionHours: number;
    escalationEnabled: boolean;
    disclaimer: string;
  } {
    const row = this.db
      .prepare(`SELECT * FROM support_sla_settings WHERE priority = ?`)
      .get(priority) as
      | {
          first_response_target_hours: number;
          resolution_target_hours: number;
          escalation_enabled: number;
          sla_disclaimer: string;
        }
      | undefined;
    if (!row) {
      return {
        firstResponseHours: priority === 'critique' ? 2 : priority === 'haute' ? 4 : 12,
        resolutionHours: priority === 'critique' ? 12 : priority === 'haute' ? 24 : 48,
        escalationEnabled: true,
        disclaimer: 'Objectif indicatif interne de suivi.',
      };
    }
    return {
      firstResponseHours: row.first_response_target_hours,
      resolutionHours: row.resolution_target_hours,
      escalationEnabled: Boolean(row.escalation_enabled),
      disclaimer: row.sla_disclaimer,
    };
  }

  private validateAttachments(rawAttachments: unknown): Array<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64: string;
  }> {
    if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) return [];
    if (rawAttachments.length > MAX_ATTACHMENTS_PER_ACTION) {
      throw new SaasError(
        400,
        'TOO_MANY_ATTACHMENTS',
        `Maximum ${MAX_ATTACHMENTS_PER_ACTION} pièces jointes par message.`
      );
    }

    const validated: Array<{
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      contentBase64: string;
    }> = [];

    for (const item of rawAttachments) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const fileName = sanitizeFileName(String(rec.fileName || 'fichier'));
      const mimeType = String(rec.mimeType || '').trim().toLowerCase();
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        throw new SaasError(
          400,
          'INVALID_FILE_TYPE',
          `Format non autorisé pour « ${fileName} ». Formats acceptés : PDF, PNG, JPEG, WEBP, TXT, CSV, XLSX.`
        );
      }

      let rawB64 = String(rec.contentBase64 || '').trim();
      const commaIdx = rawB64.indexOf(',');
      if (rawB64.startsWith('data:') && commaIdx !== -1) {
        rawB64 = rawB64.slice(commaIdx + 1);
      }
      if (!rawB64) {
        throw new SaasError(400, 'EMPTY_ATTACHMENT', `La pièce jointe « ${fileName} » est vide.`);
      }

      const buf = Buffer.from(rawB64, 'base64');
      if (buf.length === 0) {
        throw new SaasError(400, 'INVALID_ATTACHMENT', `Contenu base64 invalide pour « ${fileName} ».`);
      }
      if (buf.length > MAX_ATTACHMENT_BYTES) {
        throw new SaasError(
          400,
          'ATTACHMENT_TOO_LARGE',
          `La pièce jointe « ${fileName} » dépasse la taille maximale autorisée (3 Mo).`
        );
      }

      validated.push({
        fileName,
        mimeType,
        sizeBytes: buf.length,
        contentBase64: buf.toString('base64'),
      });
    }

    return validated;
  }

  private createAdminNotification(params: {
    type: string;
    referenceCode: string;
    message: string;
    institutionName: string;
    ticketId: string;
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
        `/admin?tab=support&ticketId=${encodeURIComponent(params.ticketId)}`,
        params.priority,
        new Date().toISOString()
      );
  }

  private notifySchoolRecipients(params: {
    tenantId: string;
    ticketId: string;
    createdByUserId: string;
    title: string;
    description: string;
  }): void {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT user_id FROM school_users
         WHERE tenant_id = ? AND status = 'active'
           AND (user_id = ? OR school_role = 'direction')`
      )
      .all(params.tenantId, params.createdByUserId) as Array<{ user_id: string }>;

    const nowIso = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO communication_notifications (
        id, tenant_id, recipient_user_id, type, title, description,
        target_page, target_sub_tab, target_id, is_read, read_at, created_at
      ) VALUES (?, ?, ?, 'message_reply', ?, ?, 'admin_support', 'tickets', ?, 0, NULL, ?)`
    );

    for (const row of rows) {
      stmt.run(
        generateId('cnotif'),
        params.tenantId,
        row.user_id,
        params.title.slice(0, 160),
        params.description.slice(0, 320),
        params.ticketId,
        nowIso
      );
    }
  }

  private recordTicketActivity(params: {
    ticketId: string;
    tenantId: string;
    actorUserId?: string | null;
    actorName: string;
    actorScope: 'client' | 'support' | 'system';
    action: string;
    details: string;
    isInternalOnly?: boolean;
  }): void {
    this.db
      .prepare(
        `INSERT INTO support_activity_logs (
          id, ticket_id, tenant_id, actor_user_id, actor_name, actor_scope, action, details, is_internal_only, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId('sact'),
        params.ticketId,
        params.tenantId,
        params.actorUserId || null,
        params.actorName,
        params.actorScope,
        params.action,
        params.details,
        params.isInternalOnly ? 1 : 0,
        new Date().toISOString()
      );
  }

  private notifyOperatorsByEmail(params: {
    idempotencyKey: string;
    eventType: 'support_ticket_created' | 'support_ticket_critical' | 'support_ticket_reply';
    institutionName: string;
    ticketNumber: string;
    assignedAgentEmail?: string | null;
  }): void {
    const recipients = new Set<string>();
    if (params.assignedAgentEmail && isValidEmail(params.assignedAgentEmail)) {
      recipients.add(params.assignedAgentEmail.toLowerCase());
    }
    const admins = this.db
      .prepare(`SELECT email FROM users WHERE role_code = 'super_admin' AND status = 'active'`)
      .all() as Array<{ email: string }>;
    for (const a of admins) {
      if (isValidEmail(a.email)) recipients.add(a.email.toLowerCase());
    }
    if (recipients.size === 0) {
      recipients.add('support@edusmartai.local');
    }
    for (const recipientEmail of recipients) {
      this.emailService.enqueue({
        idempotencyKey: `${params.idempotencyKey}_${recipientEmail}`,
        eventType: params.eventType,
        recipientEmail,
        institutionName: params.institutionName,
        referenceCode: params.ticketNumber,
      });
    }
  }

  // =========================================================================
  // 1. GESTION DES TICKETS — CÔTÉ ÉCOLE CLIENTE (ISOLÉ PAR TENANT_ID)
  // =========================================================================

  listSchoolTickets(
    tenantId: string,
    filters: {
      status?: string;
      priority?: string;
      category?: string;
      search?: string;
    } = {}
  ) {
    const clauses: string[] = ['t.tenant_id = ?'];
    const params: Array<string | number> = [tenantId];

    if (filters.status && filters.status !== 'all') {
      clauses.push('t.status = ?');
      params.push(filters.status);
    }
    if (filters.priority && filters.priority !== 'all') {
      clauses.push('t.priority = ?');
      params.push(filters.priority);
    }
    if (filters.category && filters.category !== 'all') {
      clauses.push('t.category = ?');
      params.push(normalizeSupportCategory(filters.category));
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push(
        '(lower(t.ticket_number) LIKE ? OR lower(t.subject) LIKE ? OR lower(t.description) LIKE ?)'
      );
      params.push(q, q, q);
    }

    const tickets = this.db
      .prepare(
        `SELECT t.*, r.rating AS satisfaction_rating, r.comment AS satisfaction_comment,
                (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id AND m.is_internal_note = 0) AS public_messages_count,
                (SELECT COUNT(*) FROM support_attachments a WHERE a.ticket_id = t.id AND a.is_internal_only = 0) AS attachments_count
         FROM support_tickets t
         LEFT JOIN support_ratings r ON r.ticket_id = t.id
         WHERE ${clauses.join(' AND ')}
         ORDER BY t.last_activity_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const countsRow = this.db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status IN ('nouveau', 'en_attente_client') THEN 1 ELSE 0 END) AS open_count,
           SUM(CASE WHEN status = 'en_cours' THEN 1 ELSE 0 END) AS in_progress_count,
           SUM(CASE WHEN status = 'resolu' THEN 1 ELSE 0 END) AS resolved_count,
           SUM(CASE WHEN status = 'ferme' THEN 1 ELSE 0 END) AS closed_count
         FROM support_tickets
         WHERE tenant_id = ?`
      )
      .get(tenantId) as {
      total: number;
      open_count: number | null;
      in_progress_count: number | null;
      resolved_count: number | null;
      closed_count: number | null;
    };

    const slaList = this.db.prepare(`SELECT * FROM support_sla_settings`).all();

    return {
      kpis: {
        total: Number(countsRow?.total) || 0,
        open: Number(countsRow?.open_count) || 0,
        inProgress: Number(countsRow?.in_progress_count) || 0,
        resolved: Number(countsRow?.resolved_count) || 0,
        closed: Number(countsRow?.closed_count) || 0,
      },
      categories: SUPPORT_CATEGORIES,
      slaTargets: slaList,
      items: tickets.map((t) => ({
        ...t,
        category_label: getSupportCategoryLabel(String(t.category || 'autre')),
      })),
    };
  }

  async createSchoolTicket(
    actor: ReturnType<SupportEngine['requireSchoolSupportUser']>,
    input: {
      subject?: unknown;
      category?: unknown;
      description?: unknown;
      priority?: unknown;
      attachments?: unknown;
      aiAssisted?: unknown;
    }
  ) {
    const subject = normalizeText(typeof input.subject === 'string' ? input.subject : '', 180);
    const description = normalizeText(
      typeof input.description === 'string' ? input.description : '',
      4000
    );
    const category = normalizeSupportCategory(input.category);
    const requestedPriority = String(input.priority || 'normale').toLowerCase() as SupportPriority;
    const priority: SupportPriority = ALLOWED_PRIORITIES.includes(requestedPriority)
      ? requestedPriority
      : 'normale';

    if (subject.length < 4) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Veuillez indiquer un sujet clair (minimum 4 caractères).'
      );
    }
    if (description.length < 10) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Veuillez décrire votre demande en détail (minimum 10 caractères).'
      );
    }

    const attachments = this.validateAttachments(input.attachments);
    const nowIso = new Date().toISOString();
    const ticketId = generateId('tkt');
    const messageId = generateId('smsg');
    const ticketNumber = generateReferenceCode('SUP');
    const sla = this.getSlaTarget(priority);
    const dueResponseAt = addHoursIso(nowIso, sla.firstResponseHours);
    const dueResolutionAt = addHoursIso(nowIso, sla.resolutionHours);

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO support_tickets (
            id, ticket_number, tenant_id, school_id, created_by_user_id, created_by_name,
            created_by_email, created_by_role, subject, category, description, priority,
            priority_reason, status, assigned_agent_id, assigned_agent_name, assigned_agent_email,
            first_response_at, resolved_at, closed_at, client_confirmed_at, reopened_count,
            last_activity_at, last_client_message_at, last_support_message_at,
            due_response_at, due_resolution_at, ai_assisted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'nouveau', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, ?, ?, NULL, ?, ?, ?, ?, ?)`
        )
        .run(
          ticketId,
          ticketNumber,
          actor.tenantId,
          actor.schoolId,
          actor.userId,
          actor.fullName,
          actor.email,
          actor.schoolRole,
          subject,
          category,
          description,
          priority,
          nowIso,
          nowIso,
          dueResponseAt,
          dueResolutionAt,
          input.aiAssisted ? 1 : 0,
          nowIso,
          nowIso
        );

      this.db
        .prepare(
          `INSERT INTO support_messages (
            id, ticket_id, tenant_id, author_user_id, author_name, author_role, author_scope, is_internal_note, body, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'client', 0, ?, ?)`
        )
        .run(
          messageId,
          ticketId,
          actor.tenantId,
          actor.userId,
          actor.fullName,
          actor.schoolRole,
          description,
          nowIso
        );

      const insertAtt = this.db.prepare(
        `INSERT INTO support_attachments (
          id, ticket_id, message_id, tenant_id, file_name, mime_type, size_bytes,
          content_base64, uploaded_by_user_id, uploaded_by_name, is_internal_only, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      );
      for (const att of attachments) {
        insertAtt.run(
          generateId('satt'),
          ticketId,
          messageId,
          actor.tenantId,
          att.fileName,
          att.mimeType,
          att.sizeBytes,
          att.contentBase64,
          actor.userId,
          actor.fullName,
          nowIso
        );
      }

      this.recordTicketActivity({
        ticketId,
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorScope: 'client',
        action: 'TICKET_CREATED',
        details: `Demande créée (${getSupportCategoryLabel(category)}, priorité ${priority})`,
      });

      const isUrgent = priority === 'critique' || priority === 'haute';
      this.createAdminNotification({
        type: priority === 'critique' ? 'SUPPORT_TICKET_CRITICAL' : 'SUPPORT_TICKET_CREATED',
        referenceCode: ticketNumber,
        message:
          priority === 'critique'
            ? `[CRITIQUE] Ticket ${ticketNumber} — ${actor.schoolName} : ${subject}`
            : `Nouveau ticket support ${ticketNumber} (${actor.schoolName}) : ${subject}`,
        institutionName: actor.schoolName,
        ticketId,
        priority: isUrgent ? 'haute' : 'normale',
      });

      this.notifyOperatorsByEmail({
        idempotencyKey: `sup_new_${ticketId}`,
        eventType: priority === 'critique' ? 'support_ticket_critical' : 'support_ticket_created',
        institutionName: actor.schoolName,
        ticketNumber,
      });
    });

    await this.emailService.processQueue(5).catch(() => undefined);

    return this.getSchoolTicketDetail(actor.tenantId, ticketId);
  }

  getSchoolTicketDetail(tenantId: string, ticketId: string) {
    const ticket = this.db
      .prepare(
        `SELECT t.*, r.rating AS satisfaction_rating, r.comment AS satisfaction_comment, r.created_at AS satisfaction_created_at
         FROM support_tickets t
         LEFT JOIN support_ratings r ON r.ticket_id = t.id
         WHERE t.id = ? AND t.tenant_id = ?`
      )
      .get(ticketId, tenantId) as Record<string, unknown> | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket d’assistance introuvable.');
    }

    // STRICT CONFIDENTIALITY: never return is_internal_note = 1 or is_internal_only = 1 to client schools
    const messages = this.db
      .prepare(
        `SELECT id, ticket_id, author_name, author_role, author_scope, body, created_at
         FROM support_messages
         WHERE ticket_id = ? AND tenant_id = ? AND is_internal_note = 0
         ORDER BY created_at ASC`
      )
      .all(ticketId, tenantId) as Array<Record<string, unknown>>;

    const attachments = this.db
      .prepare(
        `SELECT id, ticket_id, message_id, file_name, mime_type, size_bytes, uploaded_by_name, created_at
         FROM support_attachments
         WHERE ticket_id = ? AND tenant_id = ? AND is_internal_only = 0
         ORDER BY created_at ASC`
      )
      .all(ticketId, tenantId) as Array<Record<string, unknown>>;

    const activities = this.db
      .prepare(
        `SELECT id, actor_name, actor_scope, action, details, created_at
         FROM support_activity_logs
         WHERE ticket_id = ? AND tenant_id = ? AND is_internal_only = 0
         ORDER BY created_at ASC`
      )
      .all(ticketId, tenantId);

    const sla = this.getSlaTarget(ticket.priority as SupportPriority);

    return {
      ticket: {
        ...ticket,
        category_label: getSupportCategoryLabel(String(ticket.category || 'autre')),
      },
      sla,
      messages: messages.map((m) => ({
        ...m,
        attachments: attachments.filter((a) => a.message_id === m.id),
      })),
      attachments,
      activities,
    };
  }

  async addSchoolReply(
    actor: ReturnType<SupportEngine['requireSchoolSupportUser']>,
    ticketId: string,
    input: { body?: unknown; attachments?: unknown }
  ) {
    const body = normalizeText(typeof input.body === 'string' ? input.body : '', 4000);
    const attachments = this.validateAttachments(input.attachments);

    if (body.length < 2 && attachments.length === 0) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Veuillez saisir un message ou joindre un fichier.');
    }

    const ticket = this.db
      .prepare(`SELECT * FROM support_tickets WHERE id = ? AND tenant_id = ?`)
      .get(ticketId, actor.tenantId) as
      | {
          id: string;
          ticket_number: string;
          status: SupportStatus;
          priority: SupportPriority;
          subject: string;
          assigned_agent_email: string | null;
        }
      | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable.');
    }
    if (ticket.status === 'ferme') {
      throw new SaasError(
        409,
        'TICKET_CLOSED',
        'Ce ticket est fermé. Rouvrez-le au préalable si votre problème persiste.'
      );
    }

    const nowIso = new Date().toISOString();
    const messageId = generateId('smsg');
    const nextStatus: SupportStatus =
      ticket.status === 'en_attente_client' || ticket.status === 'resolu'
        ? 'en_cours'
        : ticket.status;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO support_messages (
            id, ticket_id, tenant_id, author_user_id, author_name, author_role, author_scope, is_internal_note, body, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'client', 0, ?, ?)`
        )
        .run(
          messageId,
          ticketId,
          actor.tenantId,
          actor.userId,
          actor.fullName,
          actor.schoolRole,
          body || '(Pièce jointe transmise)',
          nowIso
        );

      const insertAtt = this.db.prepare(
        `INSERT INTO support_attachments (
          id, ticket_id, message_id, tenant_id, file_name, mime_type, size_bytes,
          content_base64, uploaded_by_user_id, uploaded_by_name, is_internal_only, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      );
      for (const att of attachments) {
        insertAtt.run(
          generateId('satt'),
          ticketId,
          messageId,
          actor.tenantId,
          att.fileName,
          att.mimeType,
          att.sizeBytes,
          att.contentBase64,
          actor.userId,
          actor.fullName,
          nowIso
        );
      }

      this.db
        .prepare(
          `UPDATE support_tickets
           SET status = ?, last_activity_at = ?, last_client_message_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextStatus, nowIso, nowIso, nowIso, ticketId);

      this.recordTicketActivity({
        ticketId,
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorScope: 'client',
        action: 'CLIENT_REPLY',
        details:
          attachments.length > 0
            ? `Réponse client avec ${attachments.length} pièce(s) jointe(s)`
            : 'Nouvelle réponse du client',
      });

      this.createAdminNotification({
        type: 'SUPPORT_TICKET_REPLY',
        referenceCode: ticket.ticket_number,
        message: `Réponse client sur ${ticket.ticket_number} (${actor.schoolName}) : ${ticket.subject}`,
        institutionName: actor.schoolName,
        ticketId,
        priority: ticket.priority === 'critique' || ticket.priority === 'haute' ? 'haute' : 'normale',
      });

      this.notifyOperatorsByEmail({
        idempotencyKey: `sup_cli_reply_${messageId}`,
        eventType: 'support_ticket_reply',
        institutionName: actor.schoolName,
        ticketNumber: ticket.ticket_number,
        assignedAgentEmail: ticket.assigned_agent_email,
      });
    });

    await this.emailService.processQueue(5).catch(() => undefined);

    return this.getSchoolTicketDetail(actor.tenantId, ticketId);
  }

  confirmSchoolResolution(
    actor: ReturnType<SupportEngine['requireSchoolSupportUser']>,
    ticketId: string
  ) {
    const ticket = this.db
      .prepare(`SELECT id, ticket_number, status FROM support_tickets WHERE id = ? AND tenant_id = ?`)
      .get(ticketId, actor.tenantId) as
      | { id: string; ticket_number: string; status: SupportStatus }
      | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable.');
    }
    if (ticket.status !== 'resolu' && ticket.status !== 'ferme') {
      throw new SaasError(
        409,
        'TICKET_NOT_RESOLVED',
        'Ce ticket doit d’abord être marqué comme résolu avant confirmation.'
      );
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE support_tickets
           SET status = 'ferme', client_confirmed_at = COALESCE(client_confirmed_at, ?),
               closed_at = COALESCE(closed_at, ?), last_activity_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nowIso, nowIso, nowIso, nowIso, ticketId);

      this.recordTicketActivity({
        ticketId,
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorScope: 'client',
        action: 'RESOLUTION_CONFIRMED',
        details: 'Résolution confirmée par l’établissement et ticket clôturé',
      });
    });

    return this.getSchoolTicketDetail(actor.tenantId, ticketId);
  }

  reopenSchoolTicket(
    actor: ReturnType<SupportEngine['requireSchoolSupportUser']>,
    ticketId: string,
    reasonRaw?: unknown
  ) {
    const reason = normalizeText(typeof reasonRaw === 'string' ? reasonRaw : '', 600);
    const ticket = this.db
      .prepare(
        `SELECT id, ticket_number, subject, status, priority, reopened_count
         FROM support_tickets WHERE id = ? AND tenant_id = ?`
      )
      .get(ticketId, actor.tenantId) as
      | {
          id: string;
          ticket_number: string;
          subject: string;
          status: SupportStatus;
          priority: SupportPriority;
          reopened_count: number;
        }
      | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable.');
    }
    if (ticket.status !== 'resolu' && ticket.status !== 'ferme') {
      throw new SaasError(
        409,
        'REOPEN_NOT_ALLOWED',
        'Seul un ticket résolu ou fermé peut être rouvert.'
      );
    }
    if (ticket.reopened_count >= 5) {
      throw new SaasError(
        409,
        'REOPEN_LIMIT_REACHED',
        'Nombre maximal de réouvertures atteint pour ce ticket. Veuillez créer une nouvelle demande.'
      );
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE support_tickets
           SET status = 'en_cours', reopened_count = reopened_count + 1,
               closed_at = NULL, client_confirmed_at = NULL,
               last_activity_at = ?, last_client_message_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nowIso, nowIso, nowIso, ticketId);

      if (reason) {
        this.db
          .prepare(
            `INSERT INTO support_messages (
              id, ticket_id, tenant_id, author_user_id, author_name, author_role, author_scope, is_internal_note, body, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'client', 0, ?, ?)`
          )
          .run(
            generateId('smsg'),
            ticketId,
            actor.tenantId,
            actor.userId,
            actor.fullName,
            actor.schoolRole,
            `[Réouverture du ticket] ${reason}`,
            nowIso
          );
      }

      this.recordTicketActivity({
        ticketId,
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorScope: 'client',
        action: 'TICKET_REOPENED',
        details: reason ? `Ticket rouvert par le client : ${reason}` : 'Ticket rouvert par le client',
      });

      this.createAdminNotification({
        type: 'SUPPORT_TICKET_REOPENED',
        referenceCode: ticket.ticket_number,
        message: `Ticket rouvert ${ticket.ticket_number} (${actor.schoolName}) : ${ticket.subject}`,
        institutionName: actor.schoolName,
        ticketId,
        priority: 'haute',
      });
    });

    return this.getSchoolTicketDetail(actor.tenantId, ticketId);
  }

  rateSchoolTicket(
    actor: ReturnType<SupportEngine['requireSchoolSupportUser']>,
    ticketId: string,
    input: { rating?: unknown; comment?: unknown }
  ) {
    const rating = Math.round(Number(input.rating));
    const comment = normalizeText(typeof input.comment === 'string' ? input.comment : '', 800);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new SaasError(
        400,
        'INVALID_RATING',
        'Veuillez attribuer une note comprise entre 1 et 5 étoiles.'
      );
    }

    const ticket = this.db
      .prepare(`SELECT id, status FROM support_tickets WHERE id = ? AND tenant_id = ?`)
      .get(ticketId, actor.tenantId) as { id: string; status: SupportStatus } | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable.');
    }
    if (ticket.status !== 'resolu' && ticket.status !== 'ferme') {
      throw new SaasError(
        409,
        'RATING_NOT_ALLOWED',
        'L’évaluation de satisfaction est disponible une fois le ticket résolu.'
      );
    }

    const existing = this.db
      .prepare(`SELECT id FROM support_ratings WHERE ticket_id = ?`)
      .get(ticketId);
    if (existing) {
      throw new SaasError(409, 'ALREADY_RATED', 'Ce ticket a déjà reçu une évaluation.');
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO support_ratings (
            id, ticket_id, tenant_id, rating, comment, rated_by_user_id, rated_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('srat'),
          ticketId,
          actor.tenantId,
          rating,
          comment || null,
          actor.userId,
          actor.fullName,
          nowIso
        );

      this.recordTicketActivity({
        ticketId,
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorScope: 'client',
        action: 'SATISFACTION_RATED',
        details: `Satisfaction enregistrée : ${rating}/5`,
      });
    });

    return this.getSchoolTicketDetail(actor.tenantId, ticketId);
  }

  getAttachmentForSchool(tenantId: string, attachmentId: string) {
    const row = this.db
      .prepare(
        `SELECT * FROM support_attachments
         WHERE id = ? AND tenant_id = ? AND is_internal_only = 0`
      )
      .get(attachmentId, tenantId) as
      | {
          id: string;
          file_name: string;
          mime_type: string;
          content_base64: string;
        }
      | undefined;
    if (!row) {
      throw new SaasError(404, 'ATTACHMENT_NOT_FOUND', 'Pièce jointe introuvable.');
    }
    return {
      fileName: row.file_name,
      mimeType: row.mime_type,
      buffer: Buffer.from(row.content_base64, 'base64'),
    };
  }

  getAttachmentForOperator(attachmentId: string) {
    const row = this.db
      .prepare(`SELECT * FROM support_attachments WHERE id = ?`)
      .get(attachmentId) as
      | {
          id: string;
          file_name: string;
          mime_type: string;
          content_base64: string;
        }
      | undefined;
    if (!row) {
      throw new SaasError(404, 'ATTACHMENT_NOT_FOUND', 'Pièce jointe introuvable.');
    }
    return {
      fileName: row.file_name,
      mimeType: row.mime_type,
      buffer: Buffer.from(row.content_base64, 'base64'),
    };
  }

  // =========================================================================
  // 2. GESTION DES TICKETS — SUPER ADMIN & AGENTS SUPPORT
  // =========================================================================

  listAdminTickets(
    filters: {
      schoolId?: string;
      tenantId?: string;
      status?: string;
      priority?: string;
      category?: string;
      assignedAgentId?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    } = {}
  ) {
    const clauses: string[] = ['1=1'];
    const params: Array<string | number> = [];

    if (filters.schoolId && filters.schoolId !== 'all') {
      clauses.push('t.school_id = ?');
      params.push(filters.schoolId);
    }
    if (filters.tenantId && filters.tenantId !== 'all') {
      clauses.push('t.tenant_id = ?');
      params.push(filters.tenantId);
    }
    if (filters.status && filters.status !== 'all') {
      clauses.push('t.status = ?');
      params.push(filters.status);
    }
    if (filters.priority && filters.priority !== 'all') {
      clauses.push('t.priority = ?');
      params.push(filters.priority);
    }
    if (filters.category && filters.category !== 'all') {
      clauses.push('t.category = ?');
      params.push(normalizeSupportCategory(filters.category));
    }
    if (filters.assignedAgentId === 'unassigned') {
      clauses.push('t.assigned_agent_id IS NULL');
    } else if (filters.assignedAgentId && filters.assignedAgentId !== 'all') {
      clauses.push('t.assigned_agent_id = ?');
      params.push(filters.assignedAgentId);
    }
    if (filters.dateFrom) {
      clauses.push('substr(t.created_at, 1, 10) >= ?');
      params.push(filters.dateFrom.slice(0, 10));
    }
    if (filters.dateTo) {
      clauses.push('substr(t.created_at, 1, 10) <= ?');
      params.push(filters.dateTo.slice(0, 10));
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push(
        `(lower(t.ticket_number) LIKE ? OR lower(t.subject) LIKE ? OR lower(sc.name) LIKE ? OR lower(t.created_by_name) LIKE ?)`
      );
      params.push(q, q, q, q);
    }

    const rows = this.db
      .prepare(
        `SELECT t.*, sc.name AS school_name, sc.plan_code AS school_plan_code, sc.status AS school_status,
                r.rating AS satisfaction_rating, r.comment AS satisfaction_comment,
                (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id AND m.is_internal_note = 0) AS public_messages_count,
                (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id AND m.is_internal_note = 1) AS internal_notes_count
         FROM support_tickets t
         JOIN schools sc ON sc.id = t.school_id
         LEFT JOIN support_ratings r ON r.ticket_id = t.id
         WHERE ${clauses.join(' AND ')}
         ORDER BY
           CASE t.priority WHEN 'critique' THEN 0 WHEN 'haute' THEN 1 WHEN 'normale' THEN 2 ELSE 3 END ASC,
           t.last_activity_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const schools = this.db
      .prepare(`SELECT id, tenant_id, name, plan_code, status FROM schools ORDER BY name ASC`)
      .all();

    return {
      items: rows.map((r) => ({
        ...r,
        category_label: getSupportCategoryLabel(String(r.category || 'autre')),
      })),
      schools,
      operators: this.listSelectableOperators(),
      categories: SUPPORT_CATEGORIES,
    };
  }

  getAdminTicketDetail(ticketId: string) {
    const ticket = this.db
      .prepare(
        `SELECT t.*, sc.name AS school_name, sc.city AS school_city, sc.plan_code AS school_plan_code,
                sc.status AS school_status, sc.admin_email AS school_admin_email,
                sub.status AS subscription_status, sub.expiration_date AS subscription_expiration_date,
                r.rating AS satisfaction_rating, r.comment AS satisfaction_comment, r.created_at AS satisfaction_created_at
         FROM support_tickets t
         JOIN schools sc ON sc.id = t.school_id
         LEFT JOIN subscriptions sub ON sub.school_id = sc.id
         LEFT JOIN support_ratings r ON r.ticket_id = t.id
         WHERE t.id = ?
         ORDER BY sub.created_at DESC
         LIMIT 1`
      )
      .get(ticketId) as Record<string, unknown> | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable.');
    }

    const messages = this.db
      .prepare(`SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY created_at ASC`)
      .all(ticketId) as Array<Record<string, unknown>>;

    const attachments = this.db
      .prepare(
        `SELECT id, ticket_id, message_id, file_name, mime_type, size_bytes, uploaded_by_name, is_internal_only, created_at
         FROM support_attachments WHERE ticket_id = ? ORDER BY created_at ASC`
      )
      .all(ticketId) as Array<Record<string, unknown>>;

    const assignments = this.db
      .prepare(`SELECT * FROM support_assignments WHERE ticket_id = ? ORDER BY created_at DESC`)
      .all(ticketId);

    const activities = this.db
      .prepare(`SELECT * FROM support_activity_logs WHERE ticket_id = ? ORDER BY created_at ASC`)
      .all(ticketId);

    const sla = this.getSlaTarget(ticket.priority as SupportPriority);

    return {
      ticket: {
        ...ticket,
        category_label: getSupportCategoryLabel(String(ticket.category || 'autre')),
      },
      sla,
      messages: messages.map((m) => ({
        ...m,
        attachments: attachments.filter((a) => a.message_id === m.id),
      })),
      attachments,
      assignments,
      activities,
    };
  }

  async addAdminReplyOrNote(
    operator: SupportOperatorContext,
    ticketId: string,
    input: {
      body?: unknown;
      isInternalNote?: unknown;
      nextStatus?: unknown;
      attachments?: unknown;
    }
  ) {
    const body = normalizeText(typeof input.body === 'string' ? input.body : '', 4000);
    const isInternalNote = Boolean(input.isInternalNote);
    const attachments = this.validateAttachments(input.attachments);

    if (body.length < 2 && attachments.length === 0) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Veuillez saisir un contenu ou joindre un fichier.');
    }

    const ticket = this.db
      .prepare(
        `SELECT t.*, sc.name AS school_name
         FROM support_tickets t
         JOIN schools sc ON sc.id = t.school_id
         WHERE t.id = ?`
      )
      .get(ticketId) as
      | {
          id: string;
          ticket_number: string;
          tenant_id: string;
          created_by_user_id: string;
          created_by_email: string;
          subject: string;
          status: SupportStatus;
          first_response_at: string | null;
          resolved_at: string | null;
          closed_at: string | null;
          school_name: string;
        }
      | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable.');
    }

    const nowIso = new Date().toISOString();
    const messageId = generateId('smsg');

    let nextStatus = ticket.status;
    if (!isInternalNote) {
      const requestedStatus =
        typeof input.nextStatus === 'string' ? (input.nextStatus as SupportStatus) : undefined;
      if (requestedStatus && ALLOWED_STATUSES.includes(requestedStatus)) {
        nextStatus = requestedStatus;
      } else if (ticket.status === 'nouveau' || ticket.status === 'en_cours') {
        nextStatus = 'en_attente_client';
      }
    }

    const firstResponseAt =
      !isInternalNote && !ticket.first_response_at ? nowIso : ticket.first_response_at;
    const resolvedAt =
      !isInternalNote && nextStatus === 'resolu' && !ticket.resolved_at
        ? nowIso
        : ticket.resolved_at;
    const closedAt =
      !isInternalNote && nextStatus === 'ferme' && !ticket.closed_at ? nowIso : ticket.closed_at;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO support_messages (
            id, ticket_id, tenant_id, author_user_id, author_name, author_role, author_scope, is_internal_note, body, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'support', ?, ?, ?)`
        )
        .run(
          messageId,
          ticketId,
          ticket.tenant_id,
          operator.userId,
          operator.fullName,
          operator.roleCode,
          isInternalNote ? 1 : 0,
          body || '(Pièce jointe transmise)',
          nowIso
        );

      const insertAtt = this.db.prepare(
        `INSERT INTO support_attachments (
          id, ticket_id, message_id, tenant_id, file_name, mime_type, size_bytes,
          content_base64, uploaded_by_user_id, uploaded_by_name, is_internal_only, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const att of attachments) {
        insertAtt.run(
          generateId('satt'),
          ticketId,
          messageId,
          ticket.tenant_id,
          att.fileName,
          att.mimeType,
          att.sizeBytes,
          att.contentBase64,
          operator.userId,
          operator.fullName,
          isInternalNote ? 1 : 0,
          nowIso
        );
      }

      if (isInternalNote) {
        this.db
          .prepare(`UPDATE support_tickets SET last_activity_at = ?, updated_at = ? WHERE id = ?`)
          .run(nowIso, nowIso, ticketId);

        this.recordTicketActivity({
          ticketId,
          tenantId: ticket.tenant_id,
          actorUserId: operator.userId,
          actorName: operator.fullName,
          actorScope: 'support',
          action: 'INTERNAL_NOTE_ADDED',
          details: 'Note interne ajoutée par l’équipe support',
          isInternalOnly: true,
        });
      } else {
        this.db
          .prepare(
            `UPDATE support_tickets
             SET status = ?, first_response_at = ?, resolved_at = ?, closed_at = ?,
                 last_activity_at = ?, last_support_message_at = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(
            nextStatus,
            firstResponseAt,
            resolvedAt,
            closedAt,
            nowIso,
            nowIso,
            nowIso,
            ticketId
          );

        this.recordTicketActivity({
          ticketId,
          tenantId: ticket.tenant_id,
          actorUserId: operator.userId,
          actorName: operator.fullName,
          actorScope: 'support',
          action: nextStatus === 'resolu' ? 'SUPPORT_RESOLVED' : 'SUPPORT_REPLY',
          details:
            nextStatus === 'resolu'
              ? `Réponse publiée et ticket marqué résolu`
              : `Réponse publiée par ${operator.fullName} (statut : ${nextStatus})`,
        });

        // Notifier le client dans l'espace école + file email
        const isResolved = nextStatus === 'resolu';
        this.notifySchoolRecipients({
          tenantId: ticket.tenant_id,
          ticketId,
          createdByUserId: ticket.created_by_user_id,
          title: isResolved
            ? `Ticket ${ticket.ticket_number} résolu`
            : `Réponse du support (${ticket.ticket_number})`,
          description: isResolved
            ? `Votre demande « ${ticket.subject} » est marquée comme résolue. Confirmez la résolution ou évaluez le support.`
            : `${operator.fullName} a répondu à votre demande « ${ticket.subject} ».`,
        });

        if (isValidEmail(ticket.created_by_email)) {
          this.emailService.enqueue({
            idempotencyKey: `sup_adm_reply_${messageId}`,
            eventType: isResolved ? 'support_ticket_resolved' : 'support_ticket_reply',
            recipientEmail: ticket.created_by_email,
            institutionName: ticket.school_name,
            referenceCode: ticket.ticket_number,
          });
        }
      }
    });

    await this.emailService.processQueue(5).catch(() => undefined);

    return this.getAdminTicketDetail(ticketId);
  }

  assignTicket(
    operator: SupportOperatorContext,
    ticketId: string,
    input: { agentId?: unknown; note?: unknown }
  ) {
    const rawAgentId = input.agentId;
    const explicitUnassign = rawAgentId === null || rawAgentId === 'unassigned' || rawAgentId === '';
    const targetId = typeof rawAgentId === 'string' && rawAgentId !== 'unassigned' ? rawAgentId.trim() : '';
    const note = normalizeText(typeof input.note === 'string' ? input.note : '', 400);

    const ticket = this.db
      .prepare(`SELECT id, ticket_number, tenant_id, status FROM support_tickets WHERE id = ?`)
      .get(ticketId) as
      | { id: string; ticket_number: string; tenant_id: string; status: SupportStatus }
      | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable.');
    }

    const operators = this.listSelectableOperators();
    const target = explicitUnassign && rawAgentId !== undefined
      ? null
      : targetId
      ? operators.find((o) => o.id === targetId && o.status === 'active')
      : operators.find((o) => o.id === operator.userId);

    if (!explicitUnassign && !target) {
      throw new SaasError(404, 'AGENT_NOT_FOUND', 'Responsable support introuvable ou inactif.');
    }
    if (rawAgentId === undefined && !target) {
      throw new SaasError(404, 'AGENT_NOT_FOUND', 'Responsable support introuvable ou inactif.');
    }

    const nowIso = new Date().toISOString();
    const nextStatus =
      target && ticket.status === 'nouveau' ? 'en_cours' : ticket.status;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE support_tickets
           SET assigned_agent_id = ?, assigned_agent_name = ?, assigned_agent_email = ?,
               status = ?, last_activity_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          target ? target.id : null,
          target ? target.fullName : null,
          target ? target.email : null,
          nextStatus,
          nowIso,
          nowIso,
          ticketId
        );

      if (target) {
        this.db
          .prepare(
            `INSERT INTO support_assignments (
              id, ticket_id, tenant_id, assigned_to_id, assigned_to_name, assigned_by_id, assigned_by_name, note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            generateId('sasgn'),
            ticketId,
            ticket.tenant_id,
            target.id,
            target.fullName,
            operator.userId,
            operator.fullName,
            note || null,
            nowIso
          );
      }

      this.recordTicketActivity({
        ticketId,
        tenantId: ticket.tenant_id,
        actorUserId: operator.userId,
        actorName: operator.fullName,
        actorScope: 'support',
        action: target ? 'TICKET_ASSIGNED' : 'TICKET_UNASSIGNED',
        details: target
          ? `Ticket affecté à ${target.fullName}${note ? ` (${note})` : ''}`
          : 'Ticket désaffecté (remis en file commune)',
      });
    });

    return this.getAdminTicketDetail(ticketId);
  }

  async updateAdminTicket(
    operator: SupportOperatorContext,
    ticketId: string,
    input: {
      status?: unknown;
      priority?: unknown;
      priorityReason?: unknown;
    }
  ) {
    const ticket = this.db
      .prepare(
        `SELECT t.*, sc.name AS school_name
         FROM support_tickets t
         JOIN schools sc ON sc.id = t.school_id
         WHERE t.id = ?`
      )
      .get(ticketId) as
      | {
          id: string;
          ticket_number: string;
          tenant_id: string;
          created_by_user_id: string;
          created_by_email: string;
          subject: string;
          status: SupportStatus;
          priority: SupportPriority;
          resolved_at: string | null;
          closed_at: string | null;
          created_at: string;
          school_name: string;
        }
      | undefined;

    if (!ticket) {
      throw new SaasError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable.');
    }

    const nowIso = new Date().toISOString();
    let nextStatus = ticket.status;
    let nextPriority = ticket.priority;
    let priorityReason: string | null = null;
    let statusChanged = false;
    let priorityChanged = false;

    if (typeof input.status === 'string' && ALLOWED_STATUSES.includes(input.status as SupportStatus)) {
      if (input.status !== ticket.status) {
        nextStatus = input.status as SupportStatus;
        statusChanged = true;
      }
    }

    if (
      typeof input.priority === 'string' &&
      ALLOWED_PRIORITIES.includes(input.priority as SupportPriority) &&
      input.priority !== ticket.priority
    ) {
      const reason = normalizeText(
        typeof input.priorityReason === 'string' ? input.priorityReason : '',
        300
      );
      if (reason.length < 3) {
        throw new SaasError(
          400,
          'PRIORITY_REASON_REQUIRED',
          'Veuillez indiquer une justification pour modifier la priorité du ticket.'
        );
      }
      nextPriority = input.priority as SupportPriority;
      priorityReason = reason;
      priorityChanged = true;
    }

    if (!statusChanged && !priorityChanged) {
      return this.getAdminTicketDetail(ticketId);
    }

    const sla = this.getSlaTarget(nextPriority);
    const dueResponseAt = addHoursIso(ticket.created_at, sla.firstResponseHours);
    const dueResolutionAt = addHoursIso(ticket.created_at, sla.resolutionHours);
    const resolvedAt =
      nextStatus === 'resolu' && !ticket.resolved_at ? nowIso : ticket.resolved_at;
    const closedAt =
      nextStatus === 'ferme' && !ticket.closed_at ? nowIso : ticket.closed_at;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE support_tickets
           SET status = ?, priority = ?, priority_reason = COALESCE(?, priority_reason),
               resolved_at = ?, closed_at = ?, due_response_at = ?, due_resolution_at = ?,
               last_activity_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          nextStatus,
          nextPriority,
          priorityReason,
          resolvedAt,
          closedAt,
          dueResponseAt,
          dueResolutionAt,
          nowIso,
          nowIso,
          ticketId
        );

      if (priorityChanged) {
        this.recordTicketActivity({
          ticketId,
          tenantId: ticket.tenant_id,
          actorUserId: operator.userId,
          actorName: operator.fullName,
          actorScope: 'support',
          action: 'PRIORITY_CHANGED',
          details: `Priorité modifiée : ${ticket.priority} → ${nextPriority} (${priorityReason})`,
        });

        if (nextPriority === 'critique') {
          this.createAdminNotification({
            type: 'SUPPORT_TICKET_CRITICAL',
            referenceCode: ticket.ticket_number,
            message: `[CRITIQUE] Ticket escaladé ${ticket.ticket_number} (${ticket.school_name})`,
            institutionName: ticket.school_name,
            ticketId,
            priority: 'haute',
          });
        }
      }

      if (statusChanged) {
        this.recordTicketActivity({
          ticketId,
          tenantId: ticket.tenant_id,
          actorUserId: operator.userId,
          actorName: operator.fullName,
          actorScope: 'support',
          action: 'STATUS_CHANGED',
          details: `Statut modifié : ${ticket.status} → ${nextStatus}`,
        });

        if (nextStatus === 'resolu') {
          this.notifySchoolRecipients({
            tenantId: ticket.tenant_id,
            ticketId,
            createdByUserId: ticket.created_by_user_id,
            title: `Ticket ${ticket.ticket_number} résolu`,
            description: `Votre demande « ${ticket.subject} » a été résolue. Merci de confirmer ou de nous évaluer.`,
          });

          if (isValidEmail(ticket.created_by_email)) {
            this.emailService.enqueue({
              idempotencyKey: `sup_resolved_${ticketId}_${nowIso.slice(0, 16)}`,
              eventType: 'support_ticket_resolved',
              recipientEmail: ticket.created_by_email,
              institutionName: ticket.school_name,
              referenceCode: ticket.ticket_number,
            });
          }
        }
      }
    });

    await this.emailService.processQueue(5).catch(() => undefined);

    return this.getAdminTicketDetail(ticketId);
  }

  // =========================================================================
  // 3. AGENTS SUPPORT & SLA
  // =========================================================================

  listSelectableOperators(): Array<{
    id: string;
    email: string;
    fullName: string;
    role: 'super_admin' | 'agent_support';
    specialty: string;
    status: string;
    createdAt: string;
  }> {
    const superAdmins = this.db
      .prepare(
        `SELECT id, email, full_name, status, created_at FROM users WHERE role_code = 'super_admin' ORDER BY created_at ASC`
      )
      .all() as Array<{
      id: string;
      email: string;
      full_name: string;
      status: string;
      created_at: string;
    }>;

    const agents = this.db
      .prepare(`SELECT id, email, full_name, role, specialty, status, created_at FROM support_agents ORDER BY created_at DESC`)
      .all() as Array<{
      id: string;
      email: string;
      full_name: string;
      role: 'super_admin' | 'agent_support';
      specialty: string;
      status: string;
      created_at: string;
    }>;

    return [
      ...superAdmins.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: 'super_admin' as const,
        specialty: 'Direction Plateforme',
        status: u.status,
        createdAt: u.created_at,
      })),
      ...agents.map((a) => ({
        id: a.id,
        email: a.email,
        fullName: a.full_name,
        role: a.role,
        specialty: a.specialty,
        status: a.status,
        createdAt: a.created_at,
      })),
    ];
  }

  createSupportAgent(
    adminSession: AuthenticatedSession,
    input: { email?: unknown; fullName?: unknown; password?: unknown; specialty?: unknown }
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(
        403,
        'FORBIDDEN',
        'Seul le Super Admin peut créer ou gérer des agents support.'
      );
    }

    const email = normalizeText(typeof input.email === 'string' ? input.email : '', 180).toLowerCase();
    const fullName = normalizeText(typeof input.fullName === 'string' ? input.fullName : '', 120);
    const password = typeof input.password === 'string' ? input.password : '';
    const specialty = normalizeText(typeof input.specialty === 'string' ? input.specialty : '', 80) || 'Support SaaS';

    if (!isValidEmail(email) || fullName.length < 2 || password.length < 8) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Email valide, nom complet et mot de passe (8 caractères min.) requis.'
      );
    }

    const dupUser = this.db.prepare(`SELECT id FROM users WHERE lower(email) = lower(?)`).get(email);
    const dupAgent = this.db
      .prepare(`SELECT id FROM support_agents WHERE lower(email) = lower(?)`)
      .get(email);
    if (dupUser || dupAgent) {
      throw new SaasError(409, 'DUPLICATE_EMAIL', 'Un compte utilise déjà cette adresse email.');
    }

    const id = generateId('sagt');
    const nowIso = new Date().toISOString();
    const passwordHash = hashPassword(password);

    this.db
      .prepare(
        `INSERT INTO support_agents (
          id, email, full_name, role, password_hash, specialty, status, created_at, updated_at
        ) VALUES (?, ?, ?, 'agent_support', ?, ?, 'active', ?, ?)`
      )
      .run(id, email, fullName, passwordHash, specialty, nowIso, nowIso);

    return { id, email, fullName, role: 'agent_support' as const, specialty, status: 'active' };
  }

  updateSupportAgentStatus(
    adminSession: AuthenticatedSession,
    agentId: string,
    status: 'active' | 'inactive'
  ) {
    if (adminSession.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Action réservée au Super Admin.');
    }
    const existing = this.db.prepare(`SELECT id FROM support_agents WHERE id = ?`).get(agentId);
    if (!existing) {
      throw new SaasError(404, 'AGENT_NOT_FOUND', 'Agent support introuvable.');
    }
    this.db
      .prepare(`UPDATE support_agents SET status = ?, updated_at = ? WHERE id = ?`)
      .run(status, new Date().toISOString(), agentId);
    if (status === 'inactive') {
      this.db.prepare(`DELETE FROM support_sessions WHERE agent_id = ?`).run(agentId);
    }
    return { ok: true, status };
  }

  getSlaSettings() {
    return this.db
      .prepare(
        `SELECT * FROM support_sla_settings
         ORDER BY CASE priority WHEN 'critique' THEN 0 WHEN 'haute' THEN 1 WHEN 'normale' THEN 2 ELSE 3 END`
      )
      .all();
  }

  updateSlaSettings(
    operator: SupportOperatorContext,
    items: Array<{
      priority: SupportPriority;
      firstResponseTargetHours: number;
      resolutionTargetHours: number;
      escalationEnabled?: boolean;
      slaDisclaimer?: string;
    }>
  ) {
    if (operator.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Seul le Super Admin peut modifier les cibles SLA.');
    }
    const nowIso = new Date().toISOString();
    const stmt = this.db.prepare(
      `UPDATE support_sla_settings
       SET first_response_target_hours = ?, resolution_target_hours = ?, escalation_enabled = ?, sla_disclaimer = ?, updated_at = ?
       WHERE priority = ?`
    );

    this.runInTransaction(() => {
      for (const item of items) {
        if (!ALLOWED_PRIORITIES.includes(item.priority)) continue;
        const firstH = Math.max(1, Math.min(168, Math.round(Number(item.firstResponseTargetHours) || 12)));
        const resH = Math.max(firstH, Math.min(720, Math.round(Number(item.resolutionTargetHours) || 48)));
        const disclaimer =
          normalizeText(item.slaDisclaimer, 240) ||
          'Objectif indicatif interne de suivi (sous réserve des heures ouvrées).';
        stmt.run(firstH, resH, item.escalationEnabled ? 1 : 0, disclaimer, nowIso, item.priority);
      }
    });

    return this.getSlaSettings();
  }

  // =========================================================================
  // 4. CENTRE D'AIDE (BASE DE CONNAISSANCES & GUIDES D'UTILISATION)
  // =========================================================================

  listPublishedHelpCenter(options: {
    audience?: KnowledgeAudience;
    category?: string;
    search?: string;
  } = {}) {
    const audiences =
      options.audience && options.audience !== 'all'
        ? ['all', options.audience]
        : ['all', 'school_admin', 'teacher', 'parent'];

    const artClauses = [
      `status = 'publie'`,
      `audience IN (${audiences.map(() => '?').join(',')})`,
    ];
    const artParams: string[] = [...audiences];

    const guideClauses = [
      `status = 'publie'`,
      `audience IN (${audiences.map(() => '?').join(',')})`,
    ];
    const guideParams: string[] = [...audiences];

    if (options.category && options.category !== 'all') {
      const cat = normalizeSupportCategory(options.category);
      artClauses.push('category = ?');
      artParams.push(cat);
      guideClauses.push('category = ?');
      guideParams.push(cat);
    }

    if (options.search && options.search.trim()) {
      const q = `%${options.search.trim().toLowerCase()}%`;
      artClauses.push('(lower(title) LIKE ? OR lower(summary) LIKE ? OR lower(content) LIKE ?)');
      artParams.push(q, q, q);
      guideClauses.push('(lower(title) LIKE ? OR lower(summary) LIKE ? OR lower(steps_json) LIKE ?)');
      guideParams.push(q, q, q);
    }

    const articles = this.db
      .prepare(
        `SELECT * FROM knowledge_base_articles WHERE ${artClauses.join(' AND ')} ORDER BY updated_at DESC`
      )
      .all(...artParams) as Array<Record<string, unknown>>;

    const guides = this.db
      .prepare(
        `SELECT * FROM support_guides WHERE ${guideClauses.join(' AND ')} ORDER BY updated_at DESC`
      )
      .all(...guideParams) as Array<Record<string, unknown>>;

    return {
      categories: SUPPORT_CATEGORIES,
      articles: articles.map((a) => ({
        ...a,
        category_label: getSupportCategoryLabel(String(a.category || 'autre')),
        tags: JSON.parse(String(a.tags_json || '[]')),
      })),
      guides: guides.map((g) => ({
        ...g,
        category_label: getSupportCategoryLabel(String(g.category || 'autre')),
        steps: JSON.parse(String(g.steps_json || '[]')),
        faqItems: JSON.parse(String(g.faq_items_json || '[]')),
      })),
    };
  }

  listAdminKnowledgeBase(filters: { status?: string; search?: string } = {}) {
    const clauses: string[] = ['1=1'];
    const params: string[] = [];
    if (filters.status && filters.status !== 'all') {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push('(lower(title) LIKE ? OR lower(summary) LIKE ? OR lower(content) LIKE ?)');
      params.push(q, q, q);
    }

    const articles = this.db
      .prepare(`SELECT * FROM knowledge_base_articles WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`)
      .all(...params) as Array<Record<string, unknown>>;

    const guides = this.db
      .prepare(`SELECT * FROM support_guides WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC`)
      .all(...params) as Array<Record<string, unknown>>;

    return {
      articles: articles.map((a) => ({
        ...a,
        category_label: getSupportCategoryLabel(String(a.category || 'autre')),
        tags: JSON.parse(String(a.tags_json || '[]')),
      })),
      guides: guides.map((g) => ({
        ...g,
        category_label: getSupportCategoryLabel(String(g.category || 'autre')),
        steps: JSON.parse(String(g.steps_json || '[]')),
        faqItems: JSON.parse(String(g.faq_items_json || '[]')),
      })),
    };
  }

  upsertKnowledgeArticle(
    operator: SupportOperatorContext,
    input: {
      id?: string;
      title?: unknown;
      category?: unknown;
      audience?: unknown;
      summary?: unknown;
      content?: unknown;
      tags?: unknown;
      status?: unknown;
    }
  ) {
    const title = normalizeText(typeof input.title === 'string' ? input.title : '', 180);
    const summary = normalizeText(typeof input.summary === 'string' ? input.summary : '', 400);
    const content = String(typeof input.content === 'string' ? input.content : '').trim().slice(0, 12000);
    if (title.length < 4 || content.length < 15) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Titre (4 car. min.) et contenu détaillé (15 car. min.) requis.'
      );
    }

    const category = normalizeSupportCategory(input.category);
    const audience: KnowledgeAudience = ['all', 'school_admin', 'teacher', 'parent'].includes(
      String(input.audience)
    )
      ? (String(input.audience) as KnowledgeAudience)
      : 'all';
    const status: KnowledgeStatus = ['brouillon', 'publie', 'archive'].includes(String(input.status))
      ? (String(input.status) as KnowledgeStatus)
      : 'brouillon';
    const tags = Array.isArray(input.tags)
      ? input.tags.map((t) => normalizeText(t, 40)).filter(Boolean).slice(0, 8)
      : [];
    const nowIso = new Date().toISOString();

    if (input.id) {
      const existing = this.db
        .prepare(`SELECT id FROM knowledge_base_articles WHERE id = ?`)
        .get(input.id);
      if (!existing) {
        throw new SaasError(404, 'ARTICLE_NOT_FOUND', 'Article introuvable.');
      }
      this.db
        .prepare(
          `UPDATE knowledge_base_articles
           SET title = ?, category = ?, audience = ?, summary = ?, content = ?, tags_json = ?, status = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          title,
          category,
          audience,
          summary || title,
          content,
          JSON.stringify(tags),
          status,
          nowIso,
          input.id
        );
      return this.db.prepare(`SELECT * FROM knowledge_base_articles WHERE id = ?`).get(input.id);
    }

    const id = generateId('kb');
    const baseSlug = createSlug(title) || 'article';
    const slugCollision = this.db
      .prepare(`SELECT id FROM knowledge_base_articles WHERE slug = ?`)
      .get(baseSlug);
    const slug = slugCollision ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    this.db
      .prepare(
        `INSERT INTO knowledge_base_articles (
          id, slug, title, category, audience, summary, content, tags_json, status, author_name, view_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(
        id,
        slug,
        title,
        category,
        audience,
        summary || title,
        content,
        JSON.stringify(tags),
        status,
        operator.fullName,
        nowIso,
        nowIso
      );

    return this.db.prepare(`SELECT * FROM knowledge_base_articles WHERE id = ?`).get(id);
  }

  upsertSupportGuide(
    operator: SupportOperatorContext,
    input: {
      id?: string;
      title?: unknown;
      category?: unknown;
      audience?: unknown;
      summary?: unknown;
      steps?: unknown;
      faqItems?: unknown;
      pdfUrl?: unknown;
      status?: unknown;
    }
  ) {
    const title = normalizeText(typeof input.title === 'string' ? input.title : '', 180);
    const summary = normalizeText(typeof input.summary === 'string' ? input.summary : '', 400);
    if (title.length < 4) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Titre du guide requis (4 caractères min.).');
    }

    const category = normalizeSupportCategory(input.category);
    const audience: KnowledgeAudience = ['all', 'school_admin', 'teacher', 'parent'].includes(
      String(input.audience)
    )
      ? (String(input.audience) as KnowledgeAudience)
      : 'all';
    const status: KnowledgeStatus = ['brouillon', 'publie', 'archive'].includes(String(input.status))
      ? (String(input.status) as KnowledgeStatus)
      : 'brouillon';

    const steps = Array.isArray(input.steps)
      ? input.steps
          .map((s) => {
            if (!s || typeof s !== 'object') return null;
            const rec = s as Record<string, unknown>;
            const st = normalizeText(rec.title, 160);
            const dt = normalizeText(rec.detail, 1200);
            if (!st || !dt) return null;
            return { title: st, detail: dt };
          })
          .filter(Boolean)
          .slice(0, 20)
      : [];

    if (steps.length === 0) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Ajoutez au moins une étape structurée.');
    }

    const faqItems = Array.isArray(input.faqItems)
      ? input.faqItems
          .map((f) => {
            if (!f || typeof f !== 'object') return null;
            const rec = f as Record<string, unknown>;
            const q = normalizeText(rec.question, 240);
            const a = normalizeText(rec.answer, 1200);
            if (!q || !a) return null;
            return { question: q, answer: a };
          })
          .filter(Boolean)
          .slice(0, 20)
      : [];

    const pdfUrlRaw = normalizeText(typeof input.pdfUrl === 'string' ? input.pdfUrl : '', 400);
    const pdfUrl =
      pdfUrlRaw && (pdfUrlRaw.startsWith('https://') || pdfUrlRaw.startsWith('/'))
        ? pdfUrlRaw
        : null;

    const nowIso = new Date().toISOString();

    if (input.id) {
      const existing = this.db.prepare(`SELECT id FROM support_guides WHERE id = ?`).get(input.id);
      if (!existing) {
        throw new SaasError(404, 'GUIDE_NOT_FOUND', 'Guide introuvable.');
      }
      this.db
        .prepare(
          `UPDATE support_guides
           SET title = ?, category = ?, audience = ?, summary = ?, steps_json = ?, faq_items_json = ?, pdf_url = ?, status = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          title,
          category,
          audience,
          summary || title,
          JSON.stringify(steps),
          JSON.stringify(faqItems),
          pdfUrl,
          status,
          nowIso,
          input.id
        );
      return this.db.prepare(`SELECT * FROM support_guides WHERE id = ?`).get(input.id);
    }

    const id = generateId('guide');
    const baseSlug = createSlug(title) || 'guide';
    const slugCollision = this.db.prepare(`SELECT id FROM support_guides WHERE slug = ?`).get(baseSlug);
    const slug = slugCollision ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    this.db
      .prepare(
        `INSERT INTO support_guides (
          id, slug, title, category, audience, summary, steps_json, faq_items_json, pdf_url, status, author_name, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        slug,
        title,
        category,
        audience,
        summary || title,
        JSON.stringify(steps),
        JSON.stringify(faqItems),
        pdfUrl,
        status,
        operator.fullName,
        nowIso,
        nowIso
      );

    return this.db.prepare(`SELECT * FROM support_guides WHERE id = ?`).get(id);
  }

  // =========================================================================
  // 5. STATISTIQUES, DÉLAIS & SATISFACTION CLIENT (DONNÉES RÉELLES)
  // =========================================================================

  getSupportAnalytics() {
    const summary = this.db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status IN ('nouveau', 'en_cours', 'en_attente_client') THEN 1 ELSE 0 END) AS open_total,
           SUM(CASE WHEN status = 'nouveau' THEN 1 ELSE 0 END) AS new_count,
           SUM(CASE WHEN status = 'en_cours' THEN 1 ELSE 0 END) AS in_progress_count,
           SUM(CASE WHEN status = 'en_attente_client' THEN 1 ELSE 0 END) AS waiting_client_count,
           SUM(CASE WHEN status = 'resolu' THEN 1 ELSE 0 END) AS resolved_count,
           SUM(CASE WHEN status = 'ferme' THEN 1 ELSE 0 END) AS closed_count,
           SUM(CASE WHEN priority = 'critique' AND status NOT IN ('resolu', 'ferme') THEN 1 ELSE 0 END) AS critical_open_count,
           AVG(CASE WHEN first_response_at IS NOT NULL THEN (julianday(first_response_at) - julianday(created_at)) * 24.0 END) AS avg_first_response_hours,
           AVG(CASE WHEN resolved_at IS NOT NULL THEN (julianday(resolved_at) - julianday(created_at)) * 24.0 END) AS avg_resolution_hours
         FROM support_tickets`
      )
      .get() as Record<string, number | null>;

    const ratingStats = this.db
      .prepare(
        `SELECT COUNT(*) AS ratings_count, AVG(rating) AS avg_rating
         FROM support_ratings`
      )
      .get() as { ratings_count: number; avg_rating: number | null };

    const byCategory = this.db
      .prepare(
        `SELECT category, COUNT(*) AS count
         FROM support_tickets
         GROUP BY category
         ORDER BY count DESC`
      )
      .all() as Array<{ category: string; count: number }>;

    const byPriority = this.db
      .prepare(
        `SELECT priority, COUNT(*) AS count
         FROM support_tickets
         GROUP BY priority`
      )
      .all() as Array<{ priority: string; count: number }>;

    const byDay = this.db
      .prepare(
        `SELECT substr(created_at, 1, 10) AS day,
                COUNT(*) AS created_count,
                SUM(CASE WHEN status IN ('resolu', 'ferme') THEN 1 ELSE 0 END) AS resolved_count
         FROM support_tickets
         GROUP BY substr(created_at, 1, 10)
         ORDER BY day DESC
         LIMIT 14`
      )
      .all() as Array<{ day: string; created_count: number; resolved_count: number }>;

    const ratedTickets = this.db
      .prepare(
        `SELECT r.id, r.rating, r.comment, r.rated_by_name, r.created_at,
                t.id AS ticket_id, t.ticket_number, t.subject, t.category, t.assigned_agent_name,
                sc.name AS school_name
         FROM support_ratings r
         JOIN support_tickets t ON t.id = r.ticket_id
         JOIN schools sc ON sc.id = t.school_id
         ORDER BY r.created_at DESC
         LIMIT 50`
      )
      .all();

    const agentWorkload = this.db
      .prepare(
        `SELECT COALESCE(assigned_agent_name, 'Non affecté') AS agent_name,
                COUNT(*) AS total_tickets,
                SUM(CASE WHEN status NOT IN ('resolu', 'ferme') THEN 1 ELSE 0 END) AS active_tickets,
                SUM(CASE WHEN status IN ('resolu', 'ferme') THEN 1 ELSE 0 END) AS resolved_tickets
         FROM support_tickets
         GROUP BY COALESCE(assigned_agent_name, 'Non affecté')
         ORDER BY total_tickets DESC`
      )
      .all();

    const avgFirstH =
      summary?.avg_first_response_hours !== null && summary?.avg_first_response_hours !== undefined
        ? Math.round(Number(summary.avg_first_response_hours) * 10) / 10
        : null;
    const avgResH =
      summary?.avg_resolution_hours !== null && summary?.avg_resolution_hours !== undefined
        ? Math.round(Number(summary.avg_resolution_hours) * 10) / 10
        : null;
    const avgSat =
      ratingStats?.avg_rating !== null && ratingStats?.avg_rating !== undefined
        ? Math.round(Number(ratingStats.avg_rating) * 100) / 100
        : null;

    return {
      kpis: {
        totalTickets: Number(summary?.total) || 0,
        openTickets: Number(summary?.open_total) || 0,
        newTickets: Number(summary?.new_count) || 0,
        inProgressTickets: Number(summary?.in_progress_count) || 0,
        waitingClientTickets: Number(summary?.waiting_client_count) || 0,
        resolvedTickets: Number(summary?.resolved_count) || 0,
        closedTickets: Number(summary?.closed_count) || 0,
        criticalOpenTickets: Number(summary?.critical_open_count) || 0,
        avgFirstResponseHours: avgFirstH,
        avgResolutionHours: avgResH,
        avgSatisfaction: avgSat,
        ratingsCount: Number(ratingStats?.ratings_count) || 0,
      },
      byCategory: byCategory.map((c) => ({
        category: c.category,
        label: getSupportCategoryLabel(c.category),
        count: Number(c.count) || 0,
      })),
      byPriority: byPriority.map((p) => ({
        priority: p.priority,
        count: Number(p.count) || 0,
      })),
      byDay: byDay.reverse(),
      ratedTickets,
      agentWorkload,
      slaTargets: this.getSlaSettings(),
    };
  }
}
