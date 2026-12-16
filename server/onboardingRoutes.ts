import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import type { AuthenticatedSession, SaasEngine } from './saasEngine.ts';
import { SchoolEngine } from './schoolEngine.ts';
import { OnboardingEngine } from './onboardingEngine.ts';

export function mountOnboardingRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    emailService: TransactionalEmailService;
    requireAuth: (req: Request) => AuthenticatedSession;
  }
) {
  const schoolEngine = new SchoolEngine(deps.db, deps.saasEngine, deps.emailService);
  const onboarding = new OnboardingEngine(deps.db, schoolEngine);

  // =========================================================================
  // 1. ASSISTANT DE CONFIGURATION INITIALE (ONBOARDING)
  // =========================================================================

  router.get('/school/app/onboarding', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.getOnboardingState(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/onboarding', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.saveOnboardingProgress(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/onboarding/steps/school-info', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.saveStepSchoolInfo(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/onboarding/steps/academic-year', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.saveStepAcademicYear(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/onboarding/steps/classes', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.saveStepClasses(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/onboarding/steps/subjects', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.saveStepSubjects(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/onboarding/steps/tuition', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.saveStepTuition(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/onboarding/steps/complete', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.completeOnboarding(ctx));
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // 2. IMPORTATION INTELLIGENTE EXCEL & CSV
  // =========================================================================

  router.get('/school/app/imports/schema', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      res.json({ entities: onboarding.getImportSchemaCatalog() });
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/imports/template/:entityType', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
      const tpl = onboarding.generateTemplateFile(req.params.entityType, format);
      res.setHeader('Content-Type', tpl.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${tpl.fileName}"`);
      res.send(tpl.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/imports/history', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.listImportHistory(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/imports/analyze', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      const result = await onboarding.analyzeUploadedFile(ctx, req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/imports/jobs/:jobId', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.getImportJobDetail(ctx, req.params.jobId));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/imports/jobs/:jobId/mapping', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.updateJobMappingAndValidate(ctx, req.params.jobId, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/imports/jobs/:jobId/execute', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      res.json(onboarding.executeImportJob(ctx, req.params.jobId, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/imports/jobs/:jobId/errors-export', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
      const file = onboarding.exportJobErrorsFile(ctx, req.params.jobId, format);
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/imports/jobs/:jobId/report-export', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = onboarding.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'onboarding_imports',
      });
      const file = onboarding.exportImportReportCsv(ctx, req.params.jobId);
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });
}
