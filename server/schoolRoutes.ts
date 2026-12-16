import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import type { AuthenticatedSession, SaasEngine } from './saasEngine.ts';
import { SchoolEngine } from './schoolEngine.ts';
import { AutomationEngine } from './automationEngine.ts';

function getRequestOrigin(req: Request): string | undefined {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host || typeof host !== 'string') return undefined;
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  return `${proto}://${host}`;
}

export function mountSchoolAppRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    emailService: TransactionalEmailService;
    automationEngine?: AutomationEngine;
    requireAuth: (req: Request) => AuthenticatedSession;
  }
) {
  const schoolEngine = new SchoolEngine(deps.db, deps.saasEngine, deps.emailService);
  const autoEngine =
    deps.automationEngine || new AutomationEngine(deps.db, deps.saasEngine, deps.emailService);

  // Overview
  router.get('/school/app/overview', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session);
      const yearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      res.json(schoolEngine.getOverview(ctx, yearId));
    } catch (err) {
      next(err);
    }
  });

  // Paramètres établissement (Direction uniquement pour écriture)
  router.get('/school/app/settings', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
      });
      res.json(schoolEngine.getSettings(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/settings', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.updateSettings(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  // Mon abonnement (Direction uniquement, accessible même si essai expiré pour demander un abonnement)
  router.get('/school/app/subscription-requests', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      res.json({ items: deps.saasEngine.listSchoolSubscriptionRequests(session) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/subscription-change-request', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const created = await deps.saasEngine.submitSchoolSubscriptionChangeRequest(
        session,
        req.body || {}
      );
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  // Années scolaires & Périodes
  router.get('/school/app/academic-years', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session);
      res.json({ items: schoolEngine.listAcademicYears(ctx) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/academic-years', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.status(201).json(schoolEngine.createAcademicYear(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/academic-years/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.updateAcademicYear(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/academic-years/:id/activate', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.activateAcademicYear(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/academic-years/:id/archive', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.archiveAcademicYear(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/academic-years/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.deleteAcademicYear(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/academic-years/:yearId/terms', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.status(201).json(schoolEngine.createTerm(ctx, req.params.yearId, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/terms/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.updateTerm(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/terms/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.deleteTerm(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  // Classes
  router.get('/school/app/classes', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        requiredFeature: 'classes_management',
      });
      const yearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      res.json({ items: schoolEngine.listClasses(ctx, yearId) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/classes', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'classes_management',
      });
      res.status(201).json(schoolEngine.createClass(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/classes/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'classes_management',
      });
      res.json(schoolEngine.updateClass(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/classes/export', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'classes_management',
      });
      const file = schoolEngine.exportEntitySpreadsheet(
        ctx,
        'classes',
        String(req.query.format || 'xlsx'),
        { academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined }
      );
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/classes/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'classes_management',
      });
      res.json(schoolEngine.deleteClass(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/classes/:id/roster', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        requiredFeature: 'classes_management',
      });
      res.json(schoolEngine.getClassRoster(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  // Élèves & Responsables
  router.get('/school/app/students', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        requiredFeature: 'students_management',
      });
      res.json(
        schoolEngine.listStudents(ctx, {
          q: req.query.q ? String(req.query.q) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          level: req.query.level ? String(req.query.level) : undefined,
          enrollmentStatus: req.query.enrollmentStatus ? String(req.query.enrollmentStatus) : undefined,
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          page: req.query.page ? Number(req.query.page) : 1,
          pageSize: req.query.pageSize ? Number(req.query.pageSize) : 20,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/students/export', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      const file = schoolEngine.exportEntitySpreadsheet(
        ctx,
        'students',
        String(req.query.format || 'xlsx'),
        {
          q: req.query.q ? String(req.query.q) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          level: req.query.level ? String(req.query.level) : undefined,
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
        }
      );
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/students/export.csv', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      const csv = schoolEngine.exportStudentsCsv(ctx);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="eleves-${ctx.tenantId}.csv"`);
      res.send('\uFEFF' + csv);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/students/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        requiredFeature: 'students_management',
      });
      res.json(schoolEngine.getStudentDetail(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/students', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      res.status(201).json(schoolEngine.createStudent(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/students/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      res.json(schoolEngine.updateStudent(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/students/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'students_management',
      });
      res.json(schoolEngine.deleteStudent(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  // Responsables légaux (profils dédupliqués multi-enfants)
  router.get('/school/app/guardians', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      res.json(
        schoolEngine.listGuardianProfiles(ctx, {
          q: req.query.q ? String(req.query.q) : undefined,
          page: req.query.page ? Number(req.query.page) : 1,
          pageSize: req.query.pageSize ? Number(req.query.pageSize) : 25,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/guardians', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      res.status(201).json(schoolEngine.createGuardianProfile(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/guardians/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      res.json(schoolEngine.updateGuardianProfile(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/guardians/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      res.json(schoolEngine.deleteGuardianProfile(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/guardians/:id/students', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      res.status(201).json(schoolEngine.linkGuardianToStudent(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/guardians/:id/students/:studentId', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'students_management',
      });
      res.json(schoolEngine.unlinkGuardianFromStudent(ctx, req.params.id, req.params.studentId));
    } catch (err) {
      next(err);
    }
  });

  // Inscriptions
  router.get('/school/app/enrollments', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'enrollments_management',
      });
      res.json({
        items: schoolEngine.listEnrollments(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/enrollments', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'enrollments_management',
      });
      const created = schoolEngine.createEnrollment(ctx, req.body || {});
      const enr = deps.db
        .prepare(`SELECT id, class_id, status FROM enrollments WHERE id = ? AND tenant_id = ?`)
        .get(created.id, ctx.tenantId) as
        | { id: string; class_id: string; status: string }
        | undefined;
      if (enr?.status === 'confirmee') {
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'enrollment.confirmed',
          idempotencyKey: `enr_conf:${enr.id}:${enr.class_id}`,
          targetEntityType: 'enrollment',
          targetEntityId: enr.id,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: { enrollmentId: enr.id },
        });
      }
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/enrollments/:id', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'enrollments_management',
      });
      const updated = schoolEngine.updateEnrollment(ctx, req.params.id, req.body || {});
      const enr = deps.db
        .prepare(`SELECT id, class_id, status FROM enrollments WHERE id = ? AND tenant_id = ?`)
        .get(req.params.id, ctx.tenantId) as
        | { id: string; class_id: string; status: string }
        | undefined;
      if (enr?.status === 'confirmee') {
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'enrollment.confirmed',
          idempotencyKey: `enr_conf:${enr.id}:${enr.class_id}`,
          targetEntityType: 'enrollment',
          targetEntityId: enr.id,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: { enrollmentId: enr.id },
        });
      }
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  // Matières & Enseignants
  router.get('/school/app/subjects', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session);
      res.json({ items: schoolEngine.listSubjects(ctx) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/subjects', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
      });
      res.status(201).json(schoolEngine.createSubject(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/subjects/export', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction', 'administration'] });
      const file = schoolEngine.exportEntitySpreadsheet(ctx, 'subjects', String(req.query.format || 'xlsx'));
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/teachers', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'teachers_management',
      });
      res.json(
        schoolEngine.listTeachers(ctx, {
          q: req.query.q ? String(req.query.q) : undefined,
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          subjectId: req.query.subjectId ? String(req.query.subjectId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
          page: req.query.page ? Number(req.query.page) : undefined,
          pageSize: req.query.pageSize ? Number(req.query.pageSize) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/teachers/export', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'teachers_management',
      });
      const file = schoolEngine.exportEntitySpreadsheet(ctx, 'teachers', String(req.query.format || 'xlsx'));
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/teachers/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'teachers_management',
      });
      res.json(schoolEngine.getTeacherDetail(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/teachers', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'teachers_management',
      });
      res.status(201).json(schoolEngine.createTeacher(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/teachers/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'teachers_management',
      });
      res.json(schoolEngine.updateTeacher(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/teachers/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'teachers_management',
      });
      res.json(schoolEngine.deleteTeacher(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/teachers/:id/assignments', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'teachers_management',
      });
      const assignments = Array.isArray(req.body?.assignments) ? req.body.assignments : [];
      const academicYearId = req.body?.academicYearId ? String(req.body.academicYearId) : undefined;
      const result = schoolEngine.assignTeacherClasses(ctx, req.params.id, assignments, academicYearId);
      const sig = assignments
        .map((a: Record<string, unknown>) => `${String(a.classId || '')}:${String(a.subjectId || '')}:${a.isHomeroom ? 1 : 0}`)
        .sort()
        .join('|');
      await autoEngine.dispatchEvent({
        tenantId: ctx.tenantId,
        eventName: 'teacher.assigned',
        idempotencyKey: `teacher_assign:${req.params.id}:${sig}:${new Date().toISOString().slice(0, 16)}`,
        targetEntityType: 'teacher',
        targetEntityId: req.params.id,
        actorUserId: ctx.userId,
        actorRole: ctx.schoolRole,
        payload: { teacherId: req.params.id, assignmentsCount: assignments.length },
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Affectations pédagogiques centralisées
  router.get('/school/app/assignments', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration', 'enseignant'],
      });
      res.json({
        items: schoolEngine.listAssignments(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          teacherId: req.query.teacherId ? String(req.query.teacherId) : undefined,
          subjectId: req.query.subjectId ? String(req.query.subjectId) : undefined,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/assignments', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
      });
      res.status(201).json(schoolEngine.createAssignment(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/assignments/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
      });
      res.json(schoolEngine.deleteAssignment(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  // Utilisateurs & Permissions (Direction uniquement)
  router.get('/school/app/users', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json({ items: schoolEngine.listSchoolUsers(ctx) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/users/invite', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      const created = await schoolEngine.inviteSchoolUser(ctx, req.body || {}, getRequestOrigin(req));
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/users/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.updateSchoolUserStatus(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/users/:id/resend-invitation', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      const result = await schoolEngine.resendSchoolUserInvitation(
        ctx,
        req.params.id,
        getRequestOrigin(req)
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/users/:id/children', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      const studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds : [];
      res.json(
        schoolEngine.updateParentStudentLinks(
          ctx,
          req.params.id,
          studentIds,
          req.body?.relationship
        )
      );
    } catch (err) {
      next(err);
    }
  });

  // Absences & Retards
  router.get('/school/app/attendance', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        requiredFeature: 'attendance_management',
      });
      const classId = String(req.query.classId || '');
      const date = String(req.query.date || new Date().toISOString().slice(0, 10));
      res.json(schoolEngine.getAttendanceSheet(ctx, classId, date));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/attendance/batch', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        requiredFeature: 'attendance_management',
      });
      const result = schoolEngine.saveAttendanceBatch(ctx, req.body || {});
      const classId = String(req.body?.classId || '');
      const attendanceDate = String(req.body?.attendanceDate || '');
      if (classId && attendanceDate) {
        const records = deps.db
          .prepare(
            `SELECT id, student_id, attendance_date, status, parent_notify_status
             FROM attendance_records
             WHERE tenant_id = ? AND class_id = ? AND attendance_date = ?
               AND status IN ('absent', 'late') AND parent_notify_status = 'ready_for_portal'`
          )
          .all(ctx.tenantId, classId, attendanceDate) as Array<{
          id: string;
          student_id: string;
          attendance_date: string;
          status: string;
          parent_notify_status: string;
        }>;
        for (const rec of records) {
          await autoEngine.dispatchEvent({
            tenantId: ctx.tenantId,
            eventName: 'attendance.absence_confirmed',
            idempotencyKey: `att:${rec.id}:${rec.attendance_date}:${rec.status}`,
            targetEntityType: 'attendance_record',
            targetEntityId: rec.id,
            actorUserId: ctx.userId,
            actorRole: ctx.schoolRole,
            payload: { attendanceRecordId: rec.id },
          });
        }
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/attendance/summary', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        requiredFeature: 'attendance_management',
      });
      res.json({
        items: schoolEngine.getAttendanceSummary(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/attendance/justifications', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        requiredFeature: 'attendance_management',
      });
      res.json({
        items: schoolEngine.listParentJustifications(ctx, {
          status: req.query.status ? String(req.query.status) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/attendance/justifications/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'attendance_management',
      });
      const status = req.body?.status === 'approved' ? 'approved' : 'rejected';
      res.json(
        schoolEngine.reviewParentJustification(ctx, req.params.id, {
          status,
          reviewNote: req.body?.reviewNote,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // Frais de scolarité & Paiements (Direction & Administration uniquement)
  router.get('/school/app/tuition/fee-types', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'payments_management',
      });
      res.json({ items: schoolEngine.listFeeTypes(ctx) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/tuition/fee-types', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'payments_management',
      });
      res.status(201).json(schoolEngine.createFeeType(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/tuition/charges', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'payments_management',
      });
      res.json(
        schoolEngine.listStudentCharges(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
          studentId: req.query.studentId ? String(req.query.studentId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/tuition/charges', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'payments_management',
      });
      res.status(201).json(schoolEngine.createStudentCharge(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/tuition/charges/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'payments_management',
      });
      res.json(schoolEngine.updateStudentCharge(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/tuition/payments', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'payments_management',
      });
      const paymentResult = schoolEngine.recordSchoolPayment(ctx, req.body || {});
      await autoEngine.dispatchEvent({
        tenantId: ctx.tenantId,
        eventName: 'finance.payment_confirmed',
        idempotencyKey: `pay:${paymentResult.paymentId}:${paymentResult.receiptId}`,
        targetEntityType: 'school_payment',
        targetEntityId: paymentResult.paymentId,
        actorUserId: ctx.userId,
        actorRole: ctx.schoolRole,
        payload: {
          paymentId: paymentResult.paymentId,
          receiptId: paymentResult.receiptId,
        },
      });
      res.status(201).json(paymentResult);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/tuition/receipts/:paymentId', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'payments_management',
      });
      res.json(schoolEngine.getReceiptDetail(ctx, req.params.paymentId));
    } catch (err) {
      next(err);
    }
  });

  // Rapports & Sauvegarde
  router.get('/school/app/reports', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'advanced_reports',
      });
      res.json(
        schoolEngine.getReports(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/reports/export.csv', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction', 'administration'],
        requiredFeature: 'advanced_reports',
      });
      const csv = schoolEngine.exportReportsCsv(ctx, {
        academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
        classId: req.query.classId ? String(req.query.classId) : undefined,
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="rapport-${ctx.tenantId}.csv"`);
      res.send('\uFEFF' + csv);
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/backup', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, { allowedRoles: ['direction'] });
      res.json(schoolEngine.exportFullTenantBackup(ctx));
    } catch (err) {
      next(err);
    }
  });
}
