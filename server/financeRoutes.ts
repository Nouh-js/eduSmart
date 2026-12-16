import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import type { AuthenticatedSession, SaasEngine } from './saasEngine.ts';
import { SchoolEngine } from './schoolEngine.ts';
import { FinanceEngine, type FinanceFilterInput } from './financeEngine.ts';

function parseFinanceFilters(req: Request): FinanceFilterInput & { paymentMethod?: string } {
  return {
    academicYearId: req.query.academicYearId ? String(req.query.academicYearId) : undefined,
    month: req.query.month ? String(req.query.month) : undefined,
    classId: req.query.classId ? String(req.query.classId) : undefined,
    feeTypeId: req.query.feeTypeId ? String(req.query.feeTypeId) : undefined,
    category: req.query.category ? String(req.query.category) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
    studentId: req.query.studentId ? String(req.query.studentId) : undefined,
    search: req.query.search ? String(req.query.search) : undefined,
    paymentMethod: req.query.paymentMethod ? String(req.query.paymentMethod) : undefined,
  };
}

export function mountFinanceRoutes(
  router: Router,
  deps: {
    db: DatabaseSync;
    saasEngine: SaasEngine;
    emailService: TransactionalEmailService;
    requireAuth: (req: Request) => AuthenticatedSession;
  }
) {
  const schoolEngine = new SchoolEngine(deps.db, deps.saasEngine, deps.emailService);
  const financeEngine = new FinanceEngine(deps.db, schoolEngine, deps.emailService);

  const requireFinanceStaff = (req: Request) => {
    const session = deps.requireAuth(req);
    return schoolEngine.requireContext(session, {
      allowedRoles: ['direction', 'administration'],
      requiredFeature: 'payments_management',
    });
  };

  // 1. Tableau de bord financier complet (8 KPI + 5 graphiques + filtres)
  router.get('/school/app/finance/dashboard', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json(financeEngine.getFinanceDashboard(ctx, parseFinanceFilters(req)));
    } catch (err) {
      next(err);
    }
  });

  // 2. Barème & Types de frais enrichis
  router.get('/school/app/finance/fee-types', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json({ items: financeEngine.listFeeTypesEnriched(ctx) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/finance/fee-types/:id', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json(financeEngine.updateFeeType(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  // 3. Échéances enrichies, génération multi-mois, report & historique
  router.get('/school/app/finance/charges', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json(financeEngine.listChargesEnriched(ctx, parseFinanceFilters(req)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/finance/charges/generate-schedule', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.status(201).json(financeEngine.generateMonthlySchedule(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/finance/charges/:id', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json(financeEngine.editOrPostponeCharge(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/finance/charges/:id/history', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json(financeEngine.getChargeHistory(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  // 4. Paiements, Reçus & Attestation financière annuelle par élève
  router.get('/school/app/finance/payments', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json(financeEngine.listPaymentsAndReceipts(ctx, parseFinanceFilters(req)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/finance/students/:studentId/statement', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      const yearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
      res.json(financeEngine.getStudentFinancialStatement(ctx, req.params.studentId, yearId));
    } catch (err) {
      next(err);
    }
  });

  // 5. Impayés & Relances (individuelles + en masse)
  router.get('/school/app/finance/reminders', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      const studentId = req.query.studentId ? String(req.query.studentId) : undefined;
      res.json(financeEngine.listPaymentReminders(ctx, studentId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/finance/reminders', async (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      const result = await financeEngine.sendPaymentReminders(ctx, req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // 6. Rapports financiers & Export CSV sécurisé
  router.get('/school/app/finance/reports', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json(financeEngine.getFinancialReports(ctx, parseFinanceFilters(req)));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/finance/reports/export.csv', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      const typeRaw = String(req.query.type || 'charges');
      const exportType =
        typeRaw === 'payments' ? 'payments' : typeRaw === 'classes' ? 'classes' : 'charges';
      const csv = financeEngine.exportFinanceCsv(ctx, exportType, parseFinanceFilters(req));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="finances-${exportType}-${ctx.tenantId}.csv"`
      );
      res.send('\uFEFF' + csv);
    } catch (err) {
      next(err);
    }
  });

  // 7. Paramètres financiers (lecture Direction/Administration, écriture Direction uniquement)
  router.get('/school/app/finance/settings', (req, res, next) => {
    try {
      const ctx = requireFinanceStaff(req);
      res.json(financeEngine.getFinancialSettings(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/finance/settings', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = schoolEngine.requireContext(session, {
        allowedRoles: ['direction'],
        requiredFeature: 'payments_management',
      });
      res.json(financeEngine.updateFinancialSettings(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });
}
