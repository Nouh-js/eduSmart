import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import type { AuthenticatedSession, SaasEngine } from './saasEngine.ts';
import { AutomationEngine } from './automationEngine.ts';

export function mountAutomationRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    emailService: TransactionalEmailService;
    automationEngine?: AutomationEngine;
    requireAuth: (req: Request) => AuthenticatedSession;
  }
) {
  const autoEngine =
    deps.automationEngine || new AutomationEngine(deps.db, deps.saasEngine, deps.emailService);

  router.get('/school/app/automations/workspace', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = autoEngine.requireContext(session, ['direction', 'administration']);
      res.json(autoEngine.getWorkspace(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/automations/rules/:ruleKey', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = autoEngine.requireContext(session, ['direction']);
      res.json(autoEngine.updateRuleConfig(ctx, req.params.ruleKey, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/automations/executions', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = autoEngine.requireContext(session, ['direction', 'administration']);
      res.json({
        items: autoEngine.listExecutions(ctx, {
          status: req.query.status ? String(req.query.status) : undefined,
          ruleKey: req.query.ruleKey ? String(req.query.ruleKey) : undefined,
          q: req.query.q ? String(req.query.q) : undefined,
          limit: req.query.limit ? Number(req.query.limit) : 80,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/automations/executions/:id/approve', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = autoEngine.requireContext(session, ['direction', 'administration']);
      const result = await autoEngine.approvePendingExecution(ctx, req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/automations/executions/:id/cancel', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = autoEngine.requireContext(session, ['direction', 'administration']);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      res.json(autoEngine.cancelPendingExecution(ctx, req.params.id, reason));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/automations/executions/:id/retry', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = autoEngine.requireContext(session, ['direction', 'administration']);
      const result = await autoEngine.retryFailedExecution(ctx, req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/automations/run-schedules', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = autoEngine.requireContext(session, ['direction', 'administration']);
      const result = await autoEngine.runScheduledSweepsForTenant(ctx.tenantId, ctx.userId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });
}
