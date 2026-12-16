import type { DatabaseSync } from 'node:sqlite';
import { generateId } from './crypto.ts';

export type EmailEventType =
  | 'demo_request_admin'
  | 'receipt_confirmation'
  | 'subscription_request_admin'
  | 'subscription_validated'
  | 'account_invitation'
  | 'welcome_school'
  | 'renewal_upcoming'
  | 'subscription_expired'
  | 'subscription_reactivated'
  | 'password_reset'
  | 'support_ticket_created'
  | 'support_ticket_critical'
  | 'support_ticket_reply'
  | 'support_ticket_resolved';

export interface EmailTemplatePayload {
  idempotencyKey: string;
  eventType: EmailEventType;
  recipientEmail: string;
  institutionName?: string;
  referenceCode?: string;
  planName?: string;
  actionUrl?: string;
  expirationDate?: string;
}

export interface RenderedEmail {
  subject: string;
  body: string;
}

export function renderFrenchEmailTemplate(payload: EmailTemplatePayload): RenderedEmail {
  const inst = payload.institutionName || 'votre établissement';
  const ref = payload.referenceCode || '—';
  const plan = payload.planName || 'EduSmart AI';
  const actionUrl = payload.actionUrl || '';

  switch (payload.eventType) {
    case 'demo_request_admin':
      return {
        subject: `Nouvelle demande de démonstration — ${inst}`,
        body: `Bonjour,\n\nUne nouvelle demande de démonstration (${ref}) a été soumise par ${inst}.\n\nConsultez le dossier dans le Super Admin Backoffice.`,
      };
    case 'receipt_confirmation':
      return {
        subject: `Confirmation de réception de votre demande (${ref})`,
        body: `Bonjour,\n\nNous confirmons la bonne réception de votre demande pour ${inst} sous la référence ${ref}.\nNotre équipe vous contactera prochainement.\n\nL'équipe EduSmart AI`,
      };
    case 'subscription_request_admin':
      return {
        subject: `Nouvelle demande d'abonnement ${plan} — ${inst}`,
        body: `Bonjour,\n\nL'établissement ${inst} a déposé une demande d'abonnement ${plan} (référence ${ref}).\nVérifiez les informations et le paiement avant activation.`,
      };
    case 'subscription_validated':
      return {
        subject: `Validation de votre abonnement EduSmart AI (${plan})`,
        body: `Bonjour,\n\nVotre abonnement ${plan} pour ${inst} a été validé par notre équipe.\nVotre espace établissement est en cours de préparation.`,
      };
    case 'account_invitation':
      return {
        subject: 'Bienvenue sur EduSmart AI : activez votre espace établissement',
        body: `Bonjour,\n\nVotre espace EduSmart AI est prêt pour ${inst}.\n\nPour activer votre compte, cliquez sur le lien sécurisé ci-dessous.\n\n[Activer mon compte] : ${actionUrl}\n\nCe lien est temporaire et utilisable une seule fois.`,
      };
    case 'welcome_school':
      return {
        subject: `Bienvenue sur EduSmart AI — Espace ${inst} activé`,
        body: `Bonjour,\n\nVotre compte administrateur pour ${inst} est désormais actif.\nVous pouvez vous connecter à votre tableau de bord école avec votre mot de passe personnel.`,
      };
    case 'renewal_upcoming':
      return {
        subject: `Renouvellement proche de votre abonnement ${plan} — ${inst}`,
        body: `Bonjour,\n\nL'abonnement ${plan} de ${inst} arrive prochainement à échéance (${payload.expirationDate || 'bientôt'}).\nMerci de vérifier votre échéancier afin d'éviter toute interruption.`,
      };
    case 'subscription_expired':
      return {
        subject: `Abonnement EduSmart AI expiré — ${inst}`,
        body: `Bonjour,\n\nVotre abonnement EduSmart AI pour ${inst} est arrivé à expiration.\nVos données sont conservées en sécurité. Contactez notre équipe pour renouveler votre accès.`,
      };
    case 'subscription_reactivated':
      return {
        subject: `Abonnement EduSmart AI réactivé — ${inst}`,
        body: `Bonjour,\n\nVotre abonnement ${plan} pour ${inst} a été réactivé.\nL'ensemble des modules autorisés par votre formule est de nouveau accessible.`,
      };
    case 'password_reset':
      return {
        subject: 'Réinitialisation de votre mot de passe EduSmart AI',
        body: `Bonjour,\n\nUne demande de réinitialisation de mot de passe a été effectuée pour ${inst}.\nUtilisez ce lien temporaire à usage unique pour définir un nouveau mot de passe :\n\n${actionUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
      };
    case 'support_ticket_created':
      return {
        subject: `[Support ${ref}] Demande d'assistance enregistrée — ${inst}`,
        body: `Bonjour,\n\nUne nouvelle demande d'assistance (${ref}) a été créée pour ${inst}.\nNotre équipe support va prendre connaissance de votre ticket dans l'espace dédié.`,
      };
    case 'support_ticket_critical':
      return {
        subject: `[URGENT · ${ref}] Ticket critique signalé — ${inst}`,
        body: `Alerte Support SaaS,\n\nL'établissement ${inst} a ouvert ou escaladé le ticket critique ${ref}.\nMerci de le prendre en charge prioritairement dans le Super Admin Backoffice.`,
      };
    case 'support_ticket_reply':
      return {
        subject: `[Support ${ref}] Nouvelle réponse sur votre ticket — ${inst}`,
        body: `Bonjour,\n\nUne nouvelle réponse a été publiée sur le ticket ${ref} (${inst}).\nConnectez-vous à votre espace Aide & Support pour la consulter.`,
      };
    case 'support_ticket_resolved':
      return {
        subject: `[Support ${ref}] Ticket résolu — Confirmation demandée`,
        body: `Bonjour,\n\nVotre ticket ${ref} (${inst}) a été marqué comme résolu par l'équipe support.\nVous pouvez confirmer la résolution et évaluer votre satisfaction depuis Administration > Aide & Support.`,
      };
  }
}

export class TransactionalEmailService {
  private db: DatabaseSync;
  private customTransport?: (input: {
    to: string;
    subject: string;
    body: string;
  }) => Promise<void>;

  constructor(
    db: DatabaseSync,
    customTransport?: (input: { to: string; subject: string; body: string }) => Promise<void>
  ) {
    this.db = db;
    this.customTransport = customTransport;
  }

  hasRealTransport(): boolean {
    return Boolean(this.customTransport || process.env.TRANSACTIONAL_EMAIL_WEBHOOK_URL?.trim());
  }

  async sendDirectEmail(input: {
    idempotencyKey: string;
    recipientEmail: string;
    subject: string;
    body: string;
  }): Promise<{ delivered: boolean; status: 'sent' | 'failed' | 'unconfigured'; error?: string }> {
    const now = new Date().toISOString();
    const webhookUrl = process.env.TRANSACTIONAL_EMAIL_WEBHOOK_URL?.trim();
    const id = generateId('eml');

    if (!this.customTransport && !webhookUrl) {
      this.db
        .prepare(
          `INSERT INTO email_logs (
            id, idempotency_key, event_type, recipient_email, subject, body_preview,
            action_url, status, attempts, max_attempts, last_error, created_at, updated_at
          ) VALUES (?, ?, 'parent_communication', ?, ?, ?, NULL, 'failed', 1, 1, ?, ?, ?)`
        )
        .run(
          id,
          input.idempotencyKey,
          input.recipientEmail,
          input.subject,
          input.body,
          'Service e-mail externe non configuré.',
          now,
          now
        );
      return {
        delivered: false,
        status: 'unconfigured',
        error: 'Service e-mail externe non configuré (SMTP / webhook absent).',
      };
    }

    try {
      if (this.customTransport) {
        await this.customTransport({
          to: input.recipientEmail,
          subject: input.subject,
          body: input.body,
        });
      } else if (webhookUrl) {
        const resp = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: input.recipientEmail,
            subject: input.subject,
            text: input.body,
          }),
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
      }

      this.db
        .prepare(
          `INSERT INTO email_logs (
            id, idempotency_key, event_type, recipient_email, subject, body_preview,
            action_url, status, attempts, max_attempts, last_error, created_at, updated_at
          ) VALUES (?, ?, 'parent_communication', ?, ?, ?, NULL, 'sent', 1, 1, NULL, ?, ?)`
        )
        .run(id, input.idempotencyKey, input.recipientEmail, input.subject, input.body, now, now);
      return { delivered: true, status: 'sent' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.db
        .prepare(
          `INSERT INTO email_logs (
            id, idempotency_key, event_type, recipient_email, subject, body_preview,
            action_url, status, attempts, max_attempts, last_error, created_at, updated_at
          ) VALUES (?, ?, 'parent_communication', ?, ?, ?, NULL, 'failed', 1, 1, ?, ?, ?)`
        )
        .run(
          id,
          input.idempotencyKey,
          input.recipientEmail,
          input.subject,
          input.body,
          msg.slice(0, 300),
          now,
          now
        );
      return { delivered: false, status: 'failed', error: msg.slice(0, 300) };
    }
  }

  enqueue(payload: EmailTemplatePayload): { id: string; deduplicated: boolean } {
    const existing = this.db
      .prepare('SELECT id FROM email_logs WHERE idempotency_key = ?')
      .get(payload.idempotencyKey) as { id: string } | undefined;

    if (existing) {
      return { id: existing.id, deduplicated: true };
    }

    const rendered = renderFrenchEmailTemplate(payload);
    const id = generateId('eml');
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO email_logs (
          id, idempotency_key, event_type, recipient_email, subject, body_preview,
          action_url, status, attempts, max_attempts, last_error, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', 0, 3, NULL, ?, ?)`
      )
      .run(
        id,
        payload.idempotencyKey,
        payload.eventType,
        payload.recipientEmail,
        rendered.subject,
        rendered.body,
        payload.actionUrl || null,
        now,
        now
      );

    return { id, deduplicated: false };
  }

  async processQueue(limitCount = 20): Promise<{
    processed: number;
    sent: number;
    dryRun: number;
    failed: number;
  }> {
    const rows = this.db
      .prepare(
        `SELECT * FROM email_logs
         WHERE status IN ('queued', 'failed') AND attempts < max_attempts
         ORDER BY created_at ASC LIMIT ?`
      )
      .all(limitCount) as Array<{
      id: string;
      recipient_email: string;
      subject: string;
      body_preview: string;
      attempts: number;
      max_attempts: number;
    }>;

    let sent = 0;
    let dryRun = 0;
    let failed = 0;

    const webhookUrl = process.env.TRANSACTIONAL_EMAIL_WEBHOOK_URL?.trim();

    for (const row of rows) {
      const nextAttempt = row.attempts + 1;
      const now = new Date().toISOString();

      try {
        if (this.customTransport) {
          await this.customTransport({
            to: row.recipient_email,
            subject: row.subject,
            body: row.body_preview,
          });
          this.db
            .prepare(
              `UPDATE email_logs SET status = 'sent', attempts = ?, last_error = NULL, updated_at = ? WHERE id = ?`
            )
            .run(nextAttempt, now, row.id);
          sent += 1;
        } else if (webhookUrl) {
          const resp = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: row.recipient_email,
              subject: row.subject,
              text: row.body_preview,
            }),
          });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          this.db
            .prepare(
              `UPDATE email_logs SET status = 'sent', attempts = ?, last_error = NULL, updated_at = ? WHERE id = ?`
            )
            .run(nextAttempt, now, row.id);
          sent += 1;
        } else {
          // Aucun service d'envoi réel configuré : consignation propre sans envoi externe
          this.db
            .prepare(
              `UPDATE email_logs SET status = 'sent_dry_run', attempts = ?, last_error = NULL, updated_at = ? WHERE id = ?`
            )
            .run(nextAttempt, now, row.id);
          dryRun += 1;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.db
          .prepare(
            `UPDATE email_logs SET status = 'failed', attempts = ?, last_error = ?, updated_at = ? WHERE id = ?`
          )
          .run(nextAttempt, msg.slice(0, 300), now, row.id);
        failed += 1;
      }
    }

    return { processed: rows.length, sent, dryRun, failed };
  }
}
