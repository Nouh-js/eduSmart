import express, { type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  checkRateLimit,
  generateId,
  generateReferenceCode,
  isValidEmail,
  normalizeText,
} from './crypto.ts';
import { FEATURE_CATALOG, normalizePlanCode } from './db.ts';
import { getCycleMonths, normalizeBillingCadence } from './saasCatalog.ts';
import type { TransactionalEmailService } from './emailService.ts';
import {
  SaasEngine,
  SaasError,
  type AuthenticatedSession,
  type SubscriptionStatus,
} from './saasEngine.ts';
import { mountSchoolAppRoutes } from './schoolRoutes.ts';
import { mountPedagogyRoutes } from './pedagogyRoutes.ts';
import { mountCommunicationRoutes } from './communicationRoutes.ts';
import { mountPortalRoutes } from './portalRoutes.ts';
import { mountOnboardingRoutes } from './onboardingRoutes.ts';
import { mountFinanceRoutes } from './financeRoutes.ts';
import { mountEduAdminAiRoutes } from './eduAdminAiRoutes.ts';
import type { EduAdminTextGenerator } from './eduAdminAiEngine.ts';
import { mountDocumentsRoutes } from './documentsRoutes.ts';
import { AutomationEngine } from './automationEngine.ts';
import { mountAutomationRoutes } from './automationRoutes.ts';
import { mountSupportRoutes } from './supportRoutes.ts';

export interface AppDependencies {
  db: DatabaseSync;
  emailService: TransactionalEmailService;
  engine: SaasEngine;
  automationEngine?: AutomationEngine;
  eduAdminTextGenerator?: EduAdminTextGenerator;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function getRequestOrigin(req: Request): string | undefined {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host || typeof host !== 'string') return undefined;
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  return `${proto}://${host}`;
}

export function createApiRouter(deps: AppDependencies) {
  const router = express.Router();
  const { db, emailService, engine } = deps;
  const automationEngine = deps.automationEngine || new AutomationEngine(db, engine, emailService);

  const requireAuth = (req: Request): AuthenticatedSession => {
    return engine.authenticateBearer(req.headers.authorization);
  };

  const requireSuperAdmin = (req: Request): AuthenticatedSession => {
    const session = requireAuth(req);
    if (session.roleCode !== 'super_admin') {
      throw new SaasError(403, 'FORBIDDEN', 'Accès strictement réservé au Super Admin.');
    }
    return session;
  };

  // -------------------------------------------------------------------------
  // ROUTES PUBLIQUES (LANDING PAGE & AUTH)
  // -------------------------------------------------------------------------

  router.get('/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  router.get('/public/plans', (_req, res) => {
    const catalog = engine.listCatalog({ includeInactive: false });
    res.json({
      ...catalog,
      featureCatalog: FEATURE_CATALOG,
    });
  });

  router.post('/public/prospects', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rate = checkRateLimit(`prospect:${ip}`, 10, 60_000);
      if (!rate.allowed) {
        throw new SaasError(
          429,
          'RATE_LIMITED',
          `Trop de requêtes. Réessayez dans ${rate.retryAfterSec} secondes.`
        );
      }
      const created = await engine.registerProspect(req.body || {});
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post('/public/demo-requests', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rate = checkRateLimit(`demo:${ip}`, 8, 60_000);
      if (!rate.allowed) {
        throw new SaasError(
          429,
          'RATE_LIMITED',
          `Trop de requêtes. Réessayez dans ${rate.retryAfterSec} secondes.`
        );
      }
      const created = await engine.submitDemoRequest(req.body || {});
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post('/public/subscription-requests', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rate = checkRateLimit(`subreq:${ip}`, 8, 60_000);
      if (!rate.allowed) {
        throw new SaasError(
          429,
          'RATE_LIMITED',
          `Trop de requêtes. Réessayez dans ${rate.retryAfterSec} secondes.`
        );
      }
      const created = await engine.submitSubscriptionRequest(req.body || {});
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  // -------------------------------------------------------------------------
  // INVITATIONS & AUTHENTIFICATION ÉCOLES
  // -------------------------------------------------------------------------

  router.get('/auth/invitation', (req, res, next) => {
    try {
      const rawToken = String(req.query.token || '');
      const purpose =
        req.query.purpose === 'password_reset' ? 'password_reset' : 'account_activation';
      const info = engine.verifyInvitationToken(rawToken, purpose);
      res.json(info);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/activate', async (req, res, next) => {
    try {
      const { token, password } = req.body || {};
      const result = await engine.completeInvitationWithPassword(
        String(token || ''),
        String(password || ''),
        'account_activation'
      );
      res.json({ activated: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/school/login', (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rate = checkRateLimit(`school_login:${ip}`, 20, 60_000);
      if (!rate.allowed) {
        throw new SaasError(429, 'RATE_LIMITED', 'Trop de tentatives de connexion.');
      }
      const { email, password } = req.body || {};
      const result = engine.loginSchoolUser(String(email || ''), String(password || ''));
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/school/forgot-password', async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rate = checkRateLimit(`forgot:${ip}`, 6, 60_000);
      if (!rate.allowed) {
        throw new SaasError(429, 'RATE_LIMITED', 'Veuillez patienter avant une nouvelle demande.');
      }
      const { email } = req.body || {};
      const result = await engine.requestSchoolPasswordReset(
        String(email || ''),
        getRequestOrigin(req)
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/school/reset-password', async (req, res, next) => {
    try {
      const { token, password } = req.body || {};
      const result = await engine.completeInvitationWithPassword(
        String(token || ''),
        String(password || ''),
        'password_reset'
      );
      res.json({ reset: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/school/change-password', (req, res, next) => {
    try {
      const session = requireAuth(req);
      const { currentPassword, newPassword } = req.body || {};
      res.json(
        engine.changeAuthenticatedPassword(
          session,
          String(currentPassword || ''),
          String(newPassword || '')
        )
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', (req, res) => {
    engine.logoutSession(req.headers.authorization);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // ESPACE ÉCOLE MULTI-TENANT (STRICTEMENT ISOLÉ PAR SESSION.TENANT_ID)
  // -------------------------------------------------------------------------

  router.get('/school/me', (req, res, next) => {
    try {
      const session = requireAuth(req);
      const context = engine.verifySchoolAccessFromSession(session);
      const isStaffAdmin =
        context.user.schoolRole === 'direction' || context.user.schoolRole === 'administration';
      const classes =
        context.accessAllowed && isStaffAdmin
          ? db
              .prepare('SELECT * FROM school_classes WHERE tenant_id = ? ORDER BY created_at DESC')
              .all(context.school.tenantId)
          : [];
      const students =
        context.accessAllowed && isStaffAdmin
          ? db
              .prepare('SELECT * FROM school_students WHERE tenant_id = ? ORDER BY created_at DESC')
              .all(context.school.tenantId)
          : [];

      const onboardingRow = db
        .prepare('SELECT status FROM onboarding_progress WHERE tenant_id = ?')
        .get(context.school.tenantId) as { status: 'not_started' | 'in_progress' | 'completed' } | undefined;

      const catalog = engine.listCatalog({ includeInactive: false });
      res.json({
        ...context,
        onboardingStatus: onboardingRow?.status || 'not_started',
        featureCatalog: FEATURE_CATALOG,
        catalog,
        classes,
        students,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/classes', (req, res, next) => {
    try {
      const session = requireAuth(req);
      const context = engine.requireSchoolFeature(session, 'classes_management');
      const name = normalizeText(req.body?.name, 80);
      const level = normalizeText(req.body?.level, 60) || 'Secondaire';
      const teacherName = normalizeText(req.body?.teacherName, 80) || 'Équipe pédagogique';
      const studentsCount = Math.max(1, Math.min(500, parseInt(req.body?.studentsCount, 10) || 25));

      if (name.length < 2) {
        throw new SaasError(400, 'VALIDATION_ERROR', 'Nom de classe requis.');
      }

      const id = generateId('cls');
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO school_classes (id, tenant_id, name, level, students_count, teacher_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, context.school.tenantId, name, level, studentsCount, teacherName, now);

      res.status(201).json({
        id,
        tenant_id: context.school.tenantId,
        name,
        level,
        students_count: studentsCount,
        teacher_name: teacherName,
        created_at: now,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/students', (req, res, next) => {
    try {
      const session = requireAuth(req);
      const context = engine.requireSchoolFeature(session, 'students_management');
      const fullName = normalizeText(req.body?.fullName, 120);
      const className = normalizeText(req.body?.className, 80) || 'Terminale Sciences A';

      if (fullName.length < 2) {
        throw new SaasError(400, 'VALIDATION_ERROR', 'Nom complet de l’élève requis.');
      }

      const id = generateId('stu');
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO school_students (id, tenant_id, full_name, class_name, attendance_rate, tuition_status, created_at)
         VALUES (?, ?, ?, ?, 100.0, 'à jour', ?)`
      ).run(id, context.school.tenantId, fullName, className, now);

      res.status(201).json({
        id,
        tenant_id: context.school.tenantId,
        full_name: fullName,
        class_name: className,
        attendance_rate: 100.0,
        tuition_status: 'à jour',
        created_at: now,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/reports/advanced', (req, res, next) => {
    try {
      const session = requireAuth(req);
      const context = engine.requireSchoolFeature(session, 'advanced_reports');
      const classesCount = db
        .prepare('SELECT COUNT(*) AS count FROM school_classes WHERE tenant_id = ?')
        .get(context.school.tenantId) as { count: number };
      const studentsCount = db
        .prepare('SELECT COUNT(*) AS count FROM school_students WHERE tenant_id = ?')
        .get(context.school.tenantId) as { count: number };

      res.json({
        tenantId: context.school.tenantId,
        classesCount: classesCount.count,
        studentsCount: studentsCount.count,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/ai-assistant/generate', (req, res, next) => {
    try {
      const session = requireAuth(req);
      const context = engine.requireSchoolFeature(session, 'ai_assistant');
      const topic = normalizeText(req.body?.topic, 140) || 'Séquence pédagogique structurée';
      res.json({
        tenantId: context.school.tenantId,
        topic,
        planGenerated: [
          `Objectif : Maîtriser les notions clés de « ${topic} »`,
          'Activité guidée : mise en situation progressive (20 min)',
          'Évaluation formative : 5 exercices critériés différenciés',
        ],
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/export', (req, res, next) => {
    try {
      const session = requireAuth(req);
      const context = engine.verifySchoolAccessFromSession(session);
      if (
        context.user.schoolRole !== 'direction' &&
        context.user.schoolRole !== 'administration'
      ) {
        throw new SaasError(403, 'FORBIDDEN_ROLE', 'Export réservé à la Direction et à l’Administration.');
      }
      const classes = db
        .prepare('SELECT * FROM school_classes WHERE tenant_id = ?')
        .all(context.school.tenantId);
      const students = db
        .prepare('SELECT * FROM school_students WHERE tenant_id = ?')
        .all(context.school.tenantId);
      res.json({
        exportedAt: new Date().toISOString(),
        tenantId: context.school.tenantId,
        schoolName: context.school.name,
        classes,
        students,
      });
    } catch (err) {
      next(err);
    }
  });

  // Routes complètes du logiciel School Dashboard (/api/school/app/*)
  mountSchoolAppRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    automationEngine,
    requireAuth,
  });

  // Routes du module Gestion pédagogique avancée (/api/school/app/pedagogy/*)
  mountPedagogyRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    automationEngine,
    requireAuth,
  });

  // Routes du module Communication (/api/school/app/communication/*)
  mountCommunicationRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    automationEngine,
    requireAuth,
  });

  // Routes des Portails Parents (/api/parent/*) & Enseignants (/api/teacher/*)
  mountPortalRoutes(router, {
    db,
    saasEngine: engine,
    requireAuth,
  });

  // Routes Onboarding & Importation Excel / CSV (/api/school/app/onboarding/* & /api/school/app/imports/*)
  mountOnboardingRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    requireAuth,
  });

  // Routes enrichies de Gestion financière (/api/school/app/finance/*)
  mountFinanceRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    requireAuth,
  });

  // Routes centralisées de l'assistant IA administratif (/api/school/app/ai/eduadmin/*)
  mountEduAdminAiRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    requireAuth,
    textGenerator: deps.eduAdminTextGenerator,
  });

  // Routes du système de documents administratifs & portails (/api/school/app/documents/*, /api/parent/documents/*, /api/teacher/documents/*)
  mountDocumentsRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    automationEngine,
    requireAuth,
  });

  // Routes centralisées du moteur d'automatisation (/api/school/app/automations/*)
  mountAutomationRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    automationEngine,
    requireAuth,
  });

  // Routes du système de Support & Assistance Clients (/api/school/app/support/*, /api/parent/help-center, /api/teacher/help-center, /api/admin/support/*)
  mountSupportRoutes(router, {
    db,
    saasEngine: engine,
    emailService,
    requireAuth,
  });

  // -------------------------------------------------------------------------
  // SUPER ADMIN BACKOFFICE (/api/admin/*)
  // -------------------------------------------------------------------------

  router.get('/admin/auth/status', (_req, res) => {
    res.json(engine.getSuperAdminAuthStatus());
  });

  router.get('/admin/auth/me', (req, res, next) => {
    try {
      const session = requireAuth(req);
      if (session.roleCode !== 'super_admin' && session.roleCode !== 'agent_support') {
        throw new SaasError(403, 'FORBIDDEN', 'Accès réservé au backoffice SaaS.');
      }
      res.json({
        user: {
          id: session.userId,
          email: session.email,
          fullName: session.fullName,
          roleCode: session.roleCode,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/auth/claim', (req, res, next) => {
    try {
      const { email, password, fullName } = req.body || {};
      const result = engine.claimOrLoginSuperAdmin({
        email: String(email || ''),
        password: String(password || ''),
        fullName: fullName ? String(fullName) : undefined,
        mode: 'claim',
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/auth/login', (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const rate = checkRateLimit(`admin_login:${ip}`, 15, 60_000);
      if (!rate.allowed) {
        throw new SaasError(429, 'RATE_LIMITED', 'Trop de tentatives de connexion.');
      }
      const { email, password } = req.body || {};
      const result = engine.claimOrLoginSuperAdmin({
        email: String(email || ''),
        password: String(password || ''),
        mode: 'login',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/workspace', (req, res, next) => {
    try {
      requireSuperAdmin(req);
      const prospects = db.prepare('SELECT * FROM prospects ORDER BY created_at DESC LIMIT 100').all();
      const demoRequests = db
        .prepare('SELECT * FROM demo_requests ORDER BY created_at DESC LIMIT 100')
        .all();
      const subscriptionRequests = db
        .prepare('SELECT * FROM subscription_requests ORDER BY created_at DESC LIMIT 100')
        .all();
      const schools = db.prepare('SELECT * FROM schools ORDER BY created_at DESC LIMIT 100').all();
      const subscriptions = db
        .prepare(
          `SELECT s.*, sc.name AS school_name, sc.admin_email
           FROM subscriptions s
           JOIN schools sc ON sc.id = s.school_id
           ORDER BY s.created_at DESC LIMIT 100`
        )
        .all();
      const payments = db
        .prepare(
          `SELECT p.*, sc.name AS school_name
           FROM payments p
           JOIN schools sc ON sc.id = p.school_id
           ORDER BY p.created_at DESC LIMIT 100`
        )
        .all();
      const invitations = db
        .prepare(
          `SELECT id, user_id, school_id, tenant_id, email, purpose, expires_at, used_at, created_at
           FROM invitations ORDER BY created_at DESC LIMIT 100`
        )
        .all();
      const notifications = db
        .prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100')
        .all();
      const emailLogs = db
        .prepare('SELECT * FROM email_logs ORDER BY created_at DESC LIMIT 100')
        .all();
      const activityLogs = db
        .prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 100')
        .all();
      const plans = db.prepare('SELECT * FROM plans ORDER BY display_order ASC, monthly_price_eur ASC').all();
      const catalog = engine.listCatalog({ includeInactive: true });
      const graceRow = db
        .prepare(`SELECT value FROM system_settings WHERE key = 'grace_period_days'`)
        .get() as { value: string } | undefined;

      res.json({
        prospects,
        demoRequests,
        subscriptionRequests,
        schools,
        subscriptions,
        payments,
        invitations,
        notifications,
        emailLogs,
        activityLogs,
        plans,
        catalogPlans: catalog.plans,
        institutionTypes: catalog.institutionTypes,
        organizationStructures: catalog.organizationStructures,
        moduleCatalog: catalog.moduleCatalog,
        featureCatalog: FEATURE_CATALOG,
        currency: 'MAD',
        gracePeriodDays: parseInt(graceRow?.value || '7', 10) || 7,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/prospects', async (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const created = await engine.registerProspect({
        ...(req.body || {}),
        sourceSection: 'super_admin_manuel',
      });
      res.status(201).json({ ...created, createdBy: session.email });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/prospects/:id', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const id = req.params.id;
      const existing = db.prepare('SELECT * FROM prospects WHERE id = ?').get(id) as
        | { id: string; institution_name: string }
        | undefined;
      if (!existing) throw new SaasError(404, 'NOT_FOUND', 'Prospect introuvable.');

      const stage = normalizeText(req.body?.followUpStage, 60) || 'qualification';
      const notes = normalizeText(req.body?.notes, 1000);
      const owner = normalizeText(req.body?.assignedOwner, 120) || session.email;
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE prospects SET follow_up_stage = ?, notes = ?, assigned_owner = ?, updated_at = ? WHERE id = ?`
      ).run(stage, notes || null, owner, now, id);

      db.prepare(
        `INSERT INTO activity_logs (id, actor_email, actor_role, tenant_id, entity_type, entity_id, institution_name, action, summary, created_at)
         VALUES (?, ?, ?, NULL, 'prospect', ?, ?, 'PROSPECT_UPDATED', ?, ?)`
      ).run(
        generateId('act'),
        session.email,
        session.roleCode,
        id,
        existing.institution_name,
        `Suivi prospect mis à jour vers « ${stage} »`,
        now
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/demo-requests/:id', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const id = req.params.id;
      const existing = db.prepare('SELECT * FROM demo_requests WHERE id = ?').get(id) as
        | { id: string; institution_name: string }
        | undefined;
      if (!existing) throw new SaasError(404, 'NOT_FOUND', 'Demande introuvable.');

      const status = normalizeText(req.body?.status, 60) || 'en_cours';
      const scheduledDate = normalizeText(req.body?.scheduledDate, 40);
      const meetingNotes = normalizeText(req.body?.meetingNotes, 1000);
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE demo_requests SET status = ?, scheduled_date = ?, meeting_notes = ?, updated_at = ? WHERE id = ?`
      ).run(status, scheduledDate || null, meetingNotes || null, now, id);

      db.prepare(
        `INSERT INTO activity_logs (id, actor_email, actor_role, tenant_id, entity_type, entity_id, institution_name, action, summary, created_at)
         VALUES (?, ?, ?, NULL, 'demo', ?, ?, 'DEMO_UPDATED', ?, ?)`
      ).run(
        generateId('act'),
        session.email,
        session.roleCode,
        id,
        existing.institution_name,
        `Demande de démo mise à jour : statut « ${status} »`,
        now
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/demo-requests/:id/approve-trial', async (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const result = await engine.approveDemoTrial(
        session,
        req.params.id,
        req.body || {},
        getRequestOrigin(req)
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/subscription-requests/:id', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const result = engine.updateSubscriptionRequest(session, req.params.id, {
        status: req.body?.status,
        adminNotes: req.body?.adminNotes,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/convert', async (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const result = await engine.convertToClientAccount(
        session,
        req.body || {},
        getRequestOrigin(req)
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/schools/:id/resend-invitation', async (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const result = await engine.resendInvitation(
        session,
        req.params.id,
        getRequestOrigin(req)
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/subscriptions/:id', async (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const updated = await engine.updateSubscriptionLifecycle(session, req.params.id, {
        status: req.body?.status as SubscriptionStatus | undefined,
        planCode: req.body?.planCode,
        billingCadence: req.body?.billingCadence,
        extendDays: req.body?.extendDays ? Number(req.body.extendDays) : undefined,
        gracePeriodDays:
          req.body?.gracePeriodDays !== undefined ? Number(req.body.gracePeriodDays) : undefined,
        customFeaturesOverride: req.body?.customFeaturesOverride,
        aiQuotaOverride:
          req.body?.aiQuotaOverride !== undefined
            ? req.body.aiQuotaOverride === null
              ? null
              : Number(req.body.aiQuotaOverride)
            : undefined,
        customPriceMad:
          req.body?.customPriceMad !== undefined && req.body?.customPriceMad !== null
            ? Number(req.body.customPriceMad)
            : undefined,
        trialDays:
          req.body?.trialDays !== undefined && req.body?.trialDays !== null
            ? Number(req.body.trialDays)
            : undefined,
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/subscriptions/:id/invoices', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const sub = db
        .prepare(
          `SELECT s.*, sc.name AS school_name
           FROM subscriptions s
           JOIN schools sc ON sc.id = s.school_id
           WHERE s.id = ?`
        )
        .get(req.params.id) as
        | {
            id: string;
            school_id: string;
            tenant_id: string;
            plan_code: string;
            price_eur: number;
            billing_cadence: string;
            school_name: string;
          }
        | undefined;
      if (!sub) throw new SaasError(404, 'NOT_FOUND', 'Abonnement introuvable.');

      const cycleMonths = getCycleMonths(normalizeBillingCadence(sub.billing_cadence));
      const amountExcl = Math.round(sub.price_eur * cycleMonths * 100) / 100;
      const taxRate = 20;
      const amountIncl = Math.round(amountExcl * 1.2 * 100) / 100;
      const invoiceId = generateId('pay');
      const invoiceNumber = generateReferenceCode('FAC');
      const now = new Date();
      const due = new Date(now.getTime() + 15 * 86400_000).toISOString().slice(0, 10);
      const nowIso = now.toISOString();

      db.prepare(
        `INSERT INTO payments (
          id, invoice_number, subscription_id, school_id, tenant_id, plan_code, cadence,
          amount_excl_tax_eur, tax_rate_percent, amount_incl_tax_eur, status, due_date, paid_at,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_attente', ?, NULL, ?, ?)`
      ).run(
        invoiceId,
        invoiceNumber,
        sub.id,
        sub.school_id,
        sub.tenant_id,
        sub.plan_code,
        sub.billing_cadence,
        amountExcl,
        taxRate,
        amountIncl,
        due,
        nowIso,
        nowIso
      );

      db.prepare(
        `INSERT INTO notifications (id, type, reference_code, message, institution_name, target_link, priority, read, created_at)
         VALUES (?, 'PAYMENT_PENDING', ?, ?, ?, '/admin?tab=invoices', 'haute', 0, ?)`
      ).run(
        generateId('notif'),
        invoiceNumber,
        `Paiement en attente de validation (${invoiceNumber} — ${sub.school_name})`,
        sub.school_name,
        nowIso
      );

      db.prepare(
        `INSERT INTO activity_logs (id, actor_email, actor_role, tenant_id, entity_type, entity_id, institution_name, action, summary, created_at)
         VALUES (?, ?, ?, ?, 'payment', ?, ?, 'INVOICE_ISSUED', ?, ?)`
      ).run(
        generateId('act'),
        session.email,
        session.roleCode,
        sub.tenant_id,
        invoiceId,
        sub.school_name,
        `Facture ${invoiceNumber} (${amountIncl} MAD TTC) émise`,
        nowIso
      );

      res.status(201).json({ id: invoiceId, invoiceNumber });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/payments/:id', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const existing = db
        .prepare(
          `SELECT p.*, sc.name AS school_name
           FROM payments p
           JOIN schools sc ON sc.id = p.school_id
           WHERE p.id = ?`
        )
        .get(req.params.id) as
        | { id: string; invoice_number: string; tenant_id: string; school_name: string }
        | undefined;
      if (!existing) throw new SaasError(404, 'NOT_FOUND', 'Facture introuvable.');

      const nextStatus = req.body?.status;
      if (!['en_attente', 'confirme', 'paye', 'en_retard', 'annule'].includes(nextStatus)) {
        throw new SaasError(400, 'INVALID_STATUS', 'Statut de paiement invalide.');
      }

      const nowIso = new Date().toISOString();
      const paidAt = nextStatus === 'paye' ? nowIso.slice(0, 10) : null;
      db.prepare(
        `UPDATE payments SET status = ?, paid_at = COALESCE(?, paid_at), updated_at = ? WHERE id = ?`
      ).run(nextStatus, paidAt, nowIso, existing.id);

      db.prepare(
        `INSERT INTO activity_logs (id, actor_email, actor_role, tenant_id, entity_type, entity_id, institution_name, action, summary, created_at)
         VALUES (?, ?, ?, ?, 'payment', ?, ?, 'PAYMENT_UPDATED', ?, ?)`
      ).run(
        generateId('act'),
        session.email,
        session.roleCode,
        existing.tenant_id,
        existing.id,
        existing.school_name,
        `Facture ${existing.invoice_number} passée au statut « ${nextStatus} »`,
        nowIso
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/plans/:code/features', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const code = normalizePlanCode(req.params.code);
      const features = Array.isArray(req.body?.features)
        ? req.body.features.filter((f: unknown): f is string => typeof f === 'string')
        : null;
      if (!features || features.length === 0) {
        throw new SaasError(400, 'VALIDATION_ERROR', 'Au moins une fonctionnalité doit être active.');
      }

      const result = engine.updatePlanConfig(session, code, { features });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/plans/:code', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const result = engine.updatePlanConfig(session, req.params.code, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/plans', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const created = engine.createCustomPlan(session, req.body || {});
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/institution-types', (req, res, next) => {
    try {
      requireSuperAdmin(req);
      res.json({ items: engine.listCatalog({ includeInactive: true }).institutionTypes });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/institution-types', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const created = engine.createInstitutionType(session, req.body || {});
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/schools/:id/profile', (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const updated = engine.updateSchoolProfile(session, req.params.id, req.body || {});
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/settings/grace-period', (req, res, next) => {
    try {
      requireSuperAdmin(req);
      const days = Math.max(0, Math.min(60, parseInt(req.body?.days, 10) || 0));
      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT INTO system_settings (key, value, updated_at) VALUES ('grace_period_days', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      ).run(String(days), nowIso);
      res.json({ ok: true, gracePeriodDays: days });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/subscriptions/sweep-expirations', async (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const result = await engine.runExpirationAndRenewalSweep(session);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/notifications/:id/read', (req, res, next) => {
    try {
      requireSuperAdmin(req);
      db.prepare('UPDATE notifications SET read = 1 WHERE id = ?').run(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/notifications/read-all', (req, res, next) => {
    try {
      requireSuperAdmin(req);
      db.prepare('UPDATE notifications SET read = 1 WHERE read = 0').run();
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/emails/process-queue', async (req, res, next) => {
    try {
      requireSuperAdmin(req);
      const result = await emailService.processQueue(30);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Initialisation explicite de données de démonstration côté serveur
  router.post('/admin/seed-sample', async (req, res, next) => {
    try {
      const session = requireSuperAdmin(req);
      const existingCount = db.prepare('SELECT COUNT(*) AS c FROM schools').get() as { c: number };
      if (existingCount.c > 0) {
        res.json({ seeded: false, message: 'Des établissements existent déjà.' });
        return;
      }

      await engine.submitDemoRequest({
        fullName: 'Hélène Carpentier',
        roleTitle: 'Directrice Pédagogique',
        email: 'h.carpentier@lycee-horizon.ma',
        phone: '+212 5 22 40 12 88',
        city: 'Casablanca',
        institutionName: 'École Horizon',
        institutionType: 'primaire_college_lycee',
        studentRange: '450 – 1 200 apprenants',
        desiredPlan: 'business',
        preferredSlot: 'Matinée (09:00 – 12:00)',
        message: 'Souhaite déployer le portail parents et le suivi des absences.',
      });

      await engine.submitSubscriptionRequest({
        planId: 'business',
        billingCadence: 'annuel',
        fullName: 'Karim Benjelloun',
        roleTitle: 'Directeur Général',
        email: 'direction@ecole-atlas.ma',
        phone: '+212 5 37 77 14 20',
        city: 'Rabat',
        institutionName: 'École Atlas',
        institutionType: 'primaire_college_lycee',
        estimatedStudents: 820,
        billingCountry: 'Maroc',
        comments: 'Démarrage souhaité pour la rentrée.',
      });

      // Ajouter aussi une demande Premium AI pour tester la conversion
      await engine.registerProspect({
        fullName: 'Salma El Fassi',
        email: 's.elfassi@campus-excellence.ma',
        phone: '+212 5 24 44 90 10',
        city: 'Marrakech',
        institutionName: 'École Excellence',
        institutionType: 'universite_superieur',
        studentRange: '1 200 – 3 500 apprenants',
        desiredPlan: 'premium_ai',
        sourceSection: 'super_admin_manuel',
        notes: `Jeu de démonstration initialisé par ${session.email}`,
      });

      res.status(201).json({ seeded: true });
    } catch (err) {
      next(err);
    }
  });

  // Middleware de gestion d'erreurs JSON structurée
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SaasError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Erreur interne du serveur.';
    console.error('API Error:', err);
    res.status(500).json({ error: msg, code: 'INTERNAL_ERROR' });
  });

  return router;
}

export function createExpressApp(deps: AppDependencies) {
  const app = express();
  app.set('trust proxy', 1);
  app.use('/api/school/app/imports', express.json({ limit: '8mb' }));
  app.use('/api/school/app/onboarding', express.json({ limit: '1mb' }));
  app.use('/api/school/app/support', express.json({ limit: '12mb' }));
  app.use('/api/admin/support', express.json({ limit: '12mb' }));
  app.use(express.json({ limit: '512kb' }));
  app.use('/api', createApiRouter(deps));
  return app;
}
