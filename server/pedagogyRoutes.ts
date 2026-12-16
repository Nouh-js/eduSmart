import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import type { AuthenticatedSession, SaasEngine } from './saasEngine.ts';
import { sanitizeCsvCell } from './schoolEngine.ts';
import { PedagogyEngine } from './pedagogyEngine.ts';
import { AutomationEngine } from './automationEngine.ts';

export function mountPedagogyRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    emailService?: TransactionalEmailService;
    automationEngine?: AutomationEngine;
    requireAuth: (req: Request) => AuthenticatedSession;
  }
) {
  const pedagogyEngine = new PedagogyEngine(deps.db, deps.saasEngine);
  const autoEngine = deps.automationEngine || null;

  // 1. Vue d'ensemble & Statistiques pédagogiques
  router.get('/school/app/pedagogy/overview', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const yearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      res.json(pedagogyEngine.getPedagogicalStats(ctx, yearId));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/pedagogy/stats', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const yearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      res.json(pedagogyEngine.getPedagogicalStats(ctx, yearId));
    } catch (err) {
      next(err);
    }
  });

  // 2. Paramètres pédagogiques & Types d'évaluation
  router.get('/school/app/pedagogy/rules', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const yearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      res.json(pedagogyEngine.getGradingRules(ctx, yearId));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/pedagogy/rules', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction']);
      res.json(pedagogyEngine.updateGradingRules(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/pedagogy/assessment-types', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json({ items: pedagogyEngine.listAssessmentTypes(ctx) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/assessment-types', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      res.status(201).json(pedagogyEngine.createAssessmentType(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  // 3. Matières, coefficients & affectations
  router.get('/school/app/pedagogy/subjects', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json({
        items: pedagogyEngine.listSubjectsDetailed(ctx, {
          q: req.query.q ? String(req.query.q) : undefined,
          level: req.query.level ? String(req.query.level) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/subjects', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      res.status(201).json(pedagogyEngine.createSubjectDetailed(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/pedagogy/subjects/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      res.json(pedagogyEngine.updateSubjectDetailed(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/pedagogy/subjects/:id/assign-class', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      res.json(pedagogyEngine.assignSubjectToClass(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/pedagogy/subjects/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      res.json(pedagogyEngine.deleteSubject(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  // 4. Évaluations & Examens
  router.get('/school/app/pedagogy/assessments', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json({
        items: pedagogyEngine.listAssessments(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          subjectId: req.query.subjectId ? String(req.query.subjectId) : undefined,
          termId: req.query.termId ? String(req.query.termId) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/assessments', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const created = pedagogyEngine.createAssessment(ctx, req.body || {});
      if (autoEngine) {
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'pedagogy.assessment_event',
          idempotencyKey: `asmt_sched:${created.id}`,
          targetEntityType: 'assessment',
          targetEntityId: created.id,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: { assessmentId: created.id, subEvent: 'scheduled' },
        });
      }
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/pedagogy/assessments/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json(pedagogyEngine.updateAssessment(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  // 5. Notes & Validation verrouillée
  router.get('/school/app/pedagogy/assessments/:id/grades', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json(pedagogyEngine.getAssessmentGradesSheet(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/pedagogy/assessments/:id/grades', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const result = pedagogyEngine.saveGradesBatch(ctx, req.params.id, req.body || {});
      if (autoEngine && req.body?.submitForValidation) {
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'pedagogy.assessment_event',
          idempotencyKey: `asmt_submit:${req.params.id}:${new Date().toISOString().slice(0, 13)}`,
          targetEntityType: 'assessment',
          targetEntityId: req.params.id,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: { assessmentId: req.params.id, subEvent: 'grades_submitted_for_validation' },
        });
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/assessments/:id/validate', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction']);
      res.json(pedagogyEngine.validateAssessmentGrades(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/assessments/:id/unlock', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction']);
      res.json(pedagogyEngine.unlockAssessmentGrades(ctx, req.params.id, String(req.body?.reason || '')));
    } catch (err) {
      next(err);
    }
  });

  // 6. Calcul des moyennes
  router.get('/school/app/pedagogy/averages', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json(
        pedagogyEngine.computeClassAverages(ctx, {
          academicYearId: String(req.query.academicYearId || ''),
          termId: String(req.query.termId || ''),
          classId: String(req.query.classId || ''),
        })
      );
    } catch (err) {
      next(err);
    }
  });

  // 7. Bulletins scolaires & PDF officiel
  router.get('/school/app/pedagogy/report-cards', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json({
        items: pedagogyEngine.listReportCards(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          termId: req.query.termId ? String(req.query.termId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/report-cards/generate', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      res.status(201).json(pedagogyEngine.generateReportCardsForClass(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/pedagogy/report-cards/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json(pedagogyEngine.getReportCardDetail(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/pedagogy/report-cards/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json(pedagogyEngine.updateReportCard(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/report-cards/:id/validate', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction']);
      const result = pedagogyEngine.validateReportCard(ctx, req.params.id);
      if (autoEngine) {
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'report_card.published',
          idempotencyKey: `rc_pub:${req.params.id}`,
          targetEntityType: 'report_card',
          targetEntityId: req.params.id,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: { reportCardId: req.params.id },
        });
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/report-cards/:id/archive', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction']);
      res.json(pedagogyEngine.archiveReportCard(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/pedagogy/report-cards/:id/pdf', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const allowPreview =
        req.query.preview === '1' &&
        (ctx.schoolRole === 'direction' || ctx.schoolRole === 'administration');
      const { buffer, filename } = await pedagogyEngine.generateReportCardPdfBuffer(
        ctx,
        req.params.id,
        allowPreview
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // 8. Emplois du temps
  router.get('/school/app/pedagogy/timetable/class', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json(
        pedagogyEngine.getClassTimetable(
          ctx,
          String(req.query.academicYearId || ''),
          String(req.query.classId || '')
        )
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/pedagogy/timetable/my', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['enseignant', 'direction', 'administration']);
      res.json(pedagogyEngine.getMyTeacherTimetable(ctx, String(req.query.academicYearId || '')));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/timetable/sessions', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      res.status(201).json(pedagogyEngine.saveTimetableSession(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.delete('/school/app/pedagogy/timetable/sessions/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      res.json(pedagogyEngine.deleteTimetableSession(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  // 9. Devoirs
  router.get('/school/app/pedagogy/homework', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json({
        items: pedagogyEngine.listHomework(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          subjectId: req.query.subjectId ? String(req.query.subjectId) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/pedagogy/homework', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.status(201).json(pedagogyEngine.createHomework(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/pedagogy/homework/:id/status', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      const st = req.body?.status;
      const nextStatus = st === 'published' || st === 'archived' ? st : 'draft';
      res.json(pedagogyEngine.updateHomeworkStatus(ctx, req.params.id, nextStatus));
    } catch (err) {
      next(err);
    }
  });

  // 10. Résultats scolaires & Export CSV
  router.get('/school/app/pedagogy/results', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration', 'enseignant']);
      res.json(
        pedagogyEngine.getResultsExplorer(ctx, {
          academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
          termId: req.query.termId ? String(req.query.termId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          subjectId: req.query.subjectId ? String(req.query.subjectId) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/pedagogy/results/export.csv', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = pedagogyEngine.requireContext(session, ['direction', 'administration']);
      const data = pedagogyEngine.getResultsExplorer(ctx, {
        academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
        termId: req.query.termId ? String(req.query.termId) : undefined,
        classId: req.query.classId ? String(req.query.classId) : undefined,
        subjectId: req.query.subjectId ? String(req.query.subjectId) : undefined,
      }) as unknown as {
        items: Array<{
          student_code: string;
          last_name: string;
          first_name: string;
          class_name: string;
          term_name: string;
          subject_name: string;
          coefficient: number;
          average_score: number | null;
          normalized_scale: number;
          assessments_used: number;
        }>;
      };

      const header = [
        'Matricule',
        'Nom',
        'Prénom',
        'Classe',
        'Période',
        'Matière',
        'Coefficient',
        'Moyenne',
        'Barème',
        'Évaluations comptées',
      ].join(';');

      const lines = data.items.map((r) =>
        [
          sanitizeCsvCell(r.student_code),
          sanitizeCsvCell(r.last_name),
          sanitizeCsvCell(r.first_name),
          sanitizeCsvCell(r.class_name),
          sanitizeCsvCell(r.term_name),
          sanitizeCsvCell(r.subject_name),
          sanitizeCsvCell(r.coefficient),
          sanitizeCsvCell(r.average_score !== null ? r.average_score : ''),
          sanitizeCsvCell(r.normalized_scale),
          sanitizeCsvCell(r.assessments_used),
        ].join(';')
      );

      const csv = [header, ...lines].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="resultats-pedagogiques-${ctx.tenantId}.csv"`);
      res.send('\uFEFF' + csv);
    } catch (err) {
      next(err);
    }
  });
}
