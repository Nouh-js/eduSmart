import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import { SchoolEngine } from './schoolEngine.ts';
import { EduAdminAiEngine, type EduAdminTextGenerator } from './eduAdminAiEngine.ts';

export function mountEduAdminAiRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    emailService: TransactionalEmailService;
    requireAuth: (req: Request) => AuthenticatedSession;
    textGenerator?: EduAdminTextGenerator;
  }
) {
  const schoolEngine = new SchoolEngine(deps.db, deps.saasEngine, deps.emailService);
  const aiEngine = new EduAdminAiEngine(deps.db, schoolEngine, deps.textGenerator);

  router.get('/school/app/ai/eduadmin/context', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = aiEngine.requireAuthorizedContext(session);
      const academicYearId =
        typeof req.query.academicYearId === 'string' ? req.query.academicYearId : undefined;
      res.json(aiEngine.getContext(ctx, academicYearId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/ai/eduadmin/ask', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = aiEngine.requireAuthorizedContext(session);
      const result = await aiEngine.askEffectifsQuestion(ctx, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/ai/eduadmin/draft-document', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = aiEngine.requireAuthorizedContext(session);
      const result = await aiEngine.draftAdministrativeDocument(ctx, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/ai/eduadmin/automation-assist', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = aiEngine.requireAuthorizedContext(session);
      const result = await aiEngine.assistAutomation(ctx, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/ai/eduadmin/support-assist', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const base = deps.saasEngine.verifySchoolAccessFromSession(session);
      const schoolRole = base.user.schoolRole || 'direction';
      if (schoolRole !== 'direction' && schoolRole !== 'administration') {
        throw new SaasError(
          403,
          'FORBIDDEN_ROLE',
          'Accès réservé à la Direction et à l’Administration.'
        );
      }
      const result = await aiEngine.assistSupport({
        question: req.body?.question,
        audience: 'school_admin',
        tenantId: base.school.tenantId,
        schoolName: base.school.name,
        userId: base.user.id,
        userRole: schoolRole,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/portal/help-center/assist', async (req, res, next) => {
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
      const schoolRole = base.user.schoolRole;
      if (schoolRole !== 'parent' && schoolRole !== 'enseignant') {
        throw new SaasError(
          403,
          'FORBIDDEN_ROLE',
          'Accès réservé aux portails Parents et Enseignants.'
        );
      }
      const audience = schoolRole === 'enseignant' ? 'teacher' : 'parent';
      const result = await aiEngine.assistSupport({
        question: req.body?.question,
        audience,
        tenantId: base.school.tenantId,
        schoolName: base.school.name,
        userId: base.user.id,
        userRole: schoolRole,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/ai/eduadmin/history', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = aiEngine.requireAuthorizedContext(session);
      res.json(aiEngine.clearHistory(ctx));
    } catch (err) {
      next(err);
    }
  });
}
