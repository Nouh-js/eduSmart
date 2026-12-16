import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthenticatedSession, SaasEngine } from './saasEngine.ts';
import { PortalEngine } from './portalEngine.ts';

export function mountPortalRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    requireAuth: (req: Request) => AuthenticatedSession;
  }
) {
  const portal = new PortalEngine(deps.db, deps.saasEngine);

  // =========================================================================
  // PORTAIL PARENTS (/api/parent/*)
  // =========================================================================

  router.get('/parent/children', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      res.json(portal.getParentChildren(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/dashboard', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      res.json(portal.getParentDashboard(ctx, studentId));
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/grades', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      res.json(
        portal.getParentGrades(ctx, studentId, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          termId: req.query.termId ? String(req.query.termId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/report-cards', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      res.json(
        portal.getParentReportCards(ctx, studentId, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/report-cards/:id/pdf', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      const { buffer, filename } = await portal.generateParentReportCardPdf(ctx, req.params.id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/attendance', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      res.json(
        portal.getParentAttendance(ctx, studentId, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/parent/justifications', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      res.status(201).json(portal.submitParentJustification(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/homework', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      res.json(
        portal.getParentHomework(ctx, studentId, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          subjectId: req.query.subjectId ? String(req.query.subjectId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/timetable', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      res.json(
        portal.getParentTimetable(ctx, studentId, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/finance', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      const studentId = req.query.studentId ? String(req.query.studentId) : '';
      res.json(
        portal.getParentFinance(ctx, studentId, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/finance/receipts/:paymentId', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireParentContext(session);
      res.json(portal.getParentReceiptDetail(ctx, req.params.paymentId));
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // PORTAIL ENSEIGNANTS (/api/teacher/*)
  // =========================================================================

  router.get('/teacher/dashboard', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireTeacherContext(session);
      res.json(
        portal.getTeacherDashboard(
          ctx,
          req.query.academicYearId ? String(req.query.academicYearId) : undefined
        )
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/teacher/classes', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireTeacherContext(session);
      res.json(
        portal.getTeacherClasses(
          ctx,
          req.query.academicYearId ? String(req.query.academicYearId) : undefined
        )
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/teacher/classes/:id/roster', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireTeacherContext(session);
      res.json(portal.getTeacherClassRoster(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/teacher/profile', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = portal.requireTeacherContext(session);
      res.json(portal.getTeacherProfile(ctx));
    } catch (err) {
      next(err);
    }
  });
}
