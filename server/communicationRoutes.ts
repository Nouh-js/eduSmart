import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import type { AuthenticatedSession, SaasEngine } from './saasEngine.ts';
import { CommunicationEngine, type ParentCommChannel } from './communicationEngine.ts';
import { AutomationEngine } from './automationEngine.ts';

export function mountCommunicationRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    emailService: TransactionalEmailService;
    automationEngine?: AutomationEngine;
    requireAuth: (req: Request) => AuthenticatedSession;
  }
) {
  const commEngine = new CommunicationEngine(deps.db, deps.saasEngine, deps.emailService);
  const autoEngine =
    deps.automationEngine || new AutomationEngine(deps.db, deps.saasEngine, deps.emailService);

  // Répertoire autorisé (utilisateurs internes, classes, niveaux, élèves + responsables légaux existants)
  router.get('/school/app/communication/directory', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(commEngine.getDirectory(ctx));
    } catch (err) {
      next(err);
    }
  });

  // Contexte pédagogique / absences / finances d'un élève pour pré-remplir les communications parents
  router.get('/school/app/communication/students/:studentId/context', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json(commEngine.getStudentLinkedContext(ctx, req.params.studentId));
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // 1. ANNONCES
  // -------------------------------------------------------------------------
  router.get('/school/app/communication/announcements', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(
        commEngine.listAnnouncements(ctx, {
          q: req.query.q ? String(req.query.q) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
          category: req.query.category ? String(req.query.category) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/communication/announcements/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(commEngine.getAnnouncement(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/communication/announcements', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration']);
      res.status(201).json(commEngine.createAnnouncement(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/communication/announcements/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration']);
      res.json(commEngine.updateAnnouncement(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/communication/announcements/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration']);
      res.json(commEngine.deleteAnnouncement(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // 2. MESSAGERIE INTERNE
  // -------------------------------------------------------------------------
  router.get('/school/app/communication/conversations', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(
        commEngine.listConversations(ctx, {
          q: req.query.q ? String(req.query.q) : undefined,
          archived: req.query.archived === '1' || req.query.archived === 'true',
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/communication/conversations', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.status(201).json(commEngine.createConversation(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/communication/conversations/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      const markRead = req.query.markRead !== '0';
      res.json(commEngine.getConversationDetail(ctx, req.params.id, markRead));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/communication/conversations/:id/messages', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.status(201).json(commEngine.sendMessage(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/communication/conversations/:id/state', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(commEngine.updateConversationState(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // 3. COMMUNICATIONS PARENTS
  // -------------------------------------------------------------------------
  router.get('/school/app/communication/parents', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(
        commEngine.listParentCommunications(ctx, {
          q: req.query.q ? String(req.query.q) : undefined,
          type: req.query.type ? String(req.query.type) : undefined,
          channel: req.query.channel ? String(req.query.channel) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/communication/parents', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const created = await commEngine.createParentCommunication(ctx, req.body || {});
      if (created && (created as { status?: string }).status === 'echec') {
        const commId = String((created as { id?: string }).id || '');
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'communication.schedule_sweep',
          idempotencyKey: `comm_fail:${commId}`,
          targetEntityType: 'parent_communication',
          targetEntityId: commId,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: {
            subEvent: 'parent_comm_failed',
            parentCommId: commId,
            reason: (created as { error_reason?: string }).error_reason || 'Canal indisponible',
          },
        });
      }
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/communication/parents/:id/retry', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const channel = req.body?.channel ? (String(req.body.channel) as ParentCommChannel) : undefined;
      const updated = await commEngine.retryParentCommunication(ctx, req.params.id, channel);
      if (updated && (updated as { status?: string }).status === 'echec') {
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'communication.schedule_sweep',
          idempotencyKey: `comm_fail_retry:${req.params.id}:${new Date().toISOString().slice(0, 16)}`,
          targetEntityType: 'parent_communication',
          targetEntityId: req.params.id,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: {
            subEvent: 'parent_comm_failed',
            parentCommId: req.params.id,
            reason: (updated as { error_reason?: string }).error_reason || 'Échec après tentative',
          },
        });
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // 4. NOTIFICATIONS PERSISTANTES
  // -------------------------------------------------------------------------
  router.get('/school/app/communication/notifications', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(
        commEngine.listNotifications(ctx, {
          unreadOnly: req.query.unreadOnly === '1' || req.query.unreadOnly === 'true',
          limit: req.query.limit ? Number(req.query.limit) : 50,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/communication/notifications/:id/read', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(commEngine.markNotificationRead(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/communication/notifications/read-all', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = commEngine.requireContext(session, ['direction', 'administration', 'enseignant', 'parent']);
      res.json(commEngine.markAllNotificationsRead(ctx));
    } catch (err) {
      next(err);
    }
  });
}
