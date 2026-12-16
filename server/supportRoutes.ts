import type { Request, Response, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import { SUPPORT_CATEGORIES } from './supportDb.ts';
import { SupportEngine } from './supportEngine.ts';

function sendBinaryAttachment(
  res: Response,
  attachment: { fileName: string; mimeType: string; buffer: Buffer }
) {
  const safeName = attachment.fileName.replace(/["\r\n]/g, '_');
  res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(attachment.buffer);
}

export function mountSupportRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    emailService: TransactionalEmailService;
    requireAuth: (req: Request) => AuthenticatedSession;
  }
) {
  const support = new SupportEngine(deps.db, deps.saasEngine, deps.emailService);

  // =========================================================================
  // SUPPORT ÉCOLES CLIENTES (/api/school/app/support/*)
  // =========================================================================

  router.get('/school/app/support/tickets', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const actor = support.requireSchoolSupportUser(session);
      const result = support.listSchoolTickets(actor.tenantId, {
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json({
        ...result,
        categories: SUPPORT_CATEGORIES,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/support/tickets', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const actor = support.requireSchoolSupportUser(session);
      const detail = await support.createSchoolTicket(actor, req.body || {});
      res.status(201).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/support/tickets/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const actor = support.requireSchoolSupportUser(session);
      res.json(support.getSchoolTicketDetail(actor.tenantId, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/support/tickets/:id/reply', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const actor = support.requireSchoolSupportUser(session);
      const detail = await support.addSchoolReply(actor, req.params.id, req.body || {});
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/support/tickets/:id/confirm-resolution', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const actor = support.requireSchoolSupportUser(session);
      const detail = support.confirmSchoolResolution(actor, req.params.id);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/support/tickets/:id/reopen', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const actor = support.requireSchoolSupportUser(session);
      const detail = support.reopenSchoolTicket(actor, req.params.id, req.body?.reason);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/support/tickets/:id/rate', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const actor = support.requireSchoolSupportUser(session);
      const detail = support.rateSchoolTicket(actor, req.params.id, req.body || {});
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/support/attachments/:attachmentId', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const actor = support.requireSchoolSupportUser(session);
      const attachment = support.getAttachmentForSchool(actor.tenantId, req.params.attachmentId);
      sendBinaryAttachment(res, attachment);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/support/help-center', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireSchoolSupportUser(session);
      res.json(
        support.listPublishedHelpCenter({
          audience: 'school_admin',
          category: typeof req.query.category === 'string' ? req.query.category : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // CENTRE D'AIDE PORTAILS PARENTS & ENSEIGNANTS (LECTURE SEULE)
  // =========================================================================

  router.get('/parent/help-center', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const base = deps.saasEngine.verifySchoolAccessFromSession(session);
      if (!base.accessAllowed) {
        throw new SaasError(
          403,
          'SUBSCRIPTION_RESTRICTED',
          base.restrictionReason || 'Accès établissement suspendu ou expiré.'
        );
      }
      if (base.user.schoolRole !== 'parent') {
        throw new SaasError(403, 'FORBIDDEN_ROLE', 'Accès réservé aux comptes Parents.');
      }
      res.json(
        support.listPublishedHelpCenter({
          audience: 'parent',
          category: typeof req.query.category === 'string' ? req.query.category : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/teacher/help-center', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const base = deps.saasEngine.verifySchoolAccessFromSession(session);
      if (!base.accessAllowed) {
        throw new SaasError(
          403,
          'SUBSCRIPTION_RESTRICTED',
          base.restrictionReason || 'Accès établissement suspendu ou expiré.'
        );
      }
      if (base.user.schoolRole !== 'enseignant') {
        throw new SaasError(403, 'FORBIDDEN_ROLE', 'Accès réservé aux comptes Enseignants.');
      }
      res.json(
        support.listPublishedHelpCenter({
          audience: 'teacher',
          category: typeof req.query.category === 'string' ? req.query.category : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // SUPPORT SAAS BACKOFFICE (SUPER ADMIN & AGENTS SUPPORT)
  // =========================================================================

  router.get('/admin/support/me', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      res.json({ operator });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/support/tickets', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      const result = support.listAdminTickets({
        schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
        tenantId: typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        assignedAgentId:
          typeof req.query.assignedAgentId === 'string'
            ? req.query.assignedAgentId
            : typeof req.query.assignedTo === 'string'
            ? req.query.assignedTo
            : undefined,
        dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
        dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json({
        ...result,
        categories: SUPPORT_CATEGORIES,
        operators: support.listSelectableOperators(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/support/tickets/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      res.json(support.getAdminTicketDetail(req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/support/tickets/:id/reply', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      const detail = await support.addAdminReplyOrNote(operator, req.params.id, req.body || {});
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/support/tickets/:id/assign', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      const agentId =
        req.body?.assignedAgentId !== undefined
          ? req.body.assignedAgentId
          : req.body?.agentId;
      const detail = support.assignTicket(operator, req.params.id, {
        agentId,
        note: req.body?.note,
      });
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/support/tickets/:id', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      const detail = await support.updateAdminTicket(operator, req.params.id, req.body || {});
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/support/attachments/:attachmentId', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      const attachment = support.getAttachmentForOperator(req.params.attachmentId);
      sendBinaryAttachment(res, attachment);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/support/analytics', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      res.json(support.getSupportAnalytics());
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/support/sla', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      res.json({ slaSettings: support.getSlaSettings() });
    } catch (err) {
      next(err);
    }
  });

  router.put('/admin/support/sla', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      res.json({ slaSettings: support.updateSlaSettings(operator, req.body?.items) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/support/knowledge-base', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      res.json(
        support.listAdminKnowledgeBase({
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/support/knowledge-base/articles', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      const article = support.upsertKnowledgeArticle(operator, req.body || {});
      res.status(201).json({ article });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/support/knowledge-base/articles/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      const article = support.upsertKnowledgeArticle(operator, {
        ...(req.body || {}),
        id: req.params.id,
      });
      res.json({ article });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/support/knowledge-base/guides', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      const guide = support.upsertSupportGuide(operator, req.body || {});
      res.status(201).json({ guide });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/support/knowledge-base/guides/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const operator = support.requireOperator(session);
      const guide = support.upsertSupportGuide(operator, {
        ...(req.body || {}),
        id: req.params.id,
      });
      res.json({ guide });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/support/agents', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      res.json({ operators: support.listSelectableOperators() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/support/agents', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      const specialty = Array.isArray(req.body?.specialties)
        ? req.body.specialties.join(', ')
        : req.body?.specialty;
      const agent = support.createSupportAgent(session, {
        email: req.body?.email,
        fullName: req.body?.fullName,
        password: req.body?.password,
        specialty,
      });
      res.status(201).json({ agent });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/support/agents/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      support.requireOperator(session);
      const nextStatus: 'active' | 'inactive' =
        req.body?.status === 'inactive' || req.body?.active === false ? 'inactive' : 'active';
      const agent = support.updateSupportAgentStatus(session, req.params.id, nextStatus);
      res.json({ agent });
    } catch (err) {
      next(err);
    }
  });
}
