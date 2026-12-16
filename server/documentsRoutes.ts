import type { Request, Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { TransactionalEmailService } from './emailService.ts';
import type { AuthenticatedSession, SaasEngine } from './saasEngine.ts';
import { SchoolEngine } from './schoolEngine.ts';
import { DocumentsEngine } from './documentsEngine.ts';
import { AutomationEngine } from './automationEngine.ts';

export function mountDocumentsRoutes(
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
  const docsEngine = new DocumentsEngine(
    deps.db,
    deps.saasEngine,
    schoolEngine,
    deps.emailService
  );
  const autoEngine =
    deps.automationEngine || new AutomationEngine(deps.db, deps.saasEngine, deps.emailService);

  // =========================================================================
  // SCHOOL ADMIN & DIRECTION (/api/school/app/documents/*)
  // =========================================================================

  router.get('/school/app/documents/overview', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(docsEngine.getDocumentsOverview(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/documents/settings', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(docsEngine.getDocumentSettings(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.put('/school/app/documents/settings', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction']);
      res.json(docsEngine.updateDocumentSettings(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/documents/audit-logs', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      const limit = req.query.limit ? Number(req.query.limit) : 80;
      res.json({ items: docsEngine.listDocumentAuditLogs(ctx, limit) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/documents/templates', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json({
        items: docsEngine.listTemplates(ctx, {
          category: req.query.category ? String(req.query.category) : undefined,
          documentType: req.query.documentType ? String(req.query.documentType) : undefined,
          includeArchived: req.query.includeArchived === 'true',
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/templates', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction']);
      res.status(201).json(docsEngine.createTemplate(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/documents/templates/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction']);
      res.json(docsEngine.updateTemplate(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/templates/:id/duplicate', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction']);
      res.status(201).json(docsEngine.duplicateTemplate(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/templates/:id/set-default', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction']);
      res.json(docsEngine.setDefaultTemplate(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/preview', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(docsEngine.previewDocument(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/documents/requests', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(
        docsEngine.listDocumentRequests(ctx, {
          status: req.query.status ? String(req.query.status) : undefined,
          search: req.query.search ? String(req.query.search) : undefined,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/documents/requests/:id/status', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(docsEngine.updateDocumentRequestStatus(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/requests/:id/prepare', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.status(201).json(docsEngine.prepareDocumentFromRequest(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/documents', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(
        docsEngine.listDocuments(ctx, {
          status: req.query.status ? String(req.query.status) : undefined,
          category: req.query.category ? String(req.query.category) : undefined,
          documentType: req.query.documentType ? String(req.query.documentType) : undefined,
          studentId: req.query.studentId ? String(req.query.studentId) : undefined,
          teacherId: req.query.teacherId ? String(req.query.teacherId) : undefined,
          classId: req.query.classId ? String(req.query.classId) : undefined,
          authorUserId: req.query.authorUserId ? String(req.query.authorUserId) : undefined,
          dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
          dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
          search: req.query.search ? String(req.query.search) : undefined,
          archivedOnly: req.query.archivedOnly === 'true',
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.status(201).json(docsEngine.createDocument(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/documents/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(docsEngine.getDocumentDetail(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/school/app/documents/:id', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(docsEngine.updateDocument(ctx, req.params.id, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/:id/submit', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      const updated = docsEngine.submitDocument(ctx, req.params.id);
      const dirUsers = deps.db
        .prepare(`SELECT user_id FROM school_users WHERE tenant_id = ? AND school_role = 'direction' AND status = 'active'`)
        .all(ctx.tenantId) as Array<{ user_id: string }>;
      await autoEngine.dispatchEvent({
        tenantId: ctx.tenantId,
        eventName: 'document.workflow_event',
        idempotencyKey: `doc_sub:${req.params.id}:v${updated.document.current_version}`,
        targetEntityType: 'generated_document',
        targetEntityId: req.params.id,
        actorUserId: ctx.userId,
        actorRole: ctx.schoolRole,
        payload: {
          subEvent: 'submitted',
          documentId: req.params.id,
          referenceCode: updated.document.reference_code,
          title: updated.document.title,
          recipientUserIds: dirUsers.map((u) => u.user_id),
          targetPage: 'admin_documents',
          targetSubTab: 'documents',
          notifTitle: `Document à valider : ${updated.document.reference_code}`,
          notifDescription: `${updated.document.title} pour ${updated.document.beneficiary_name} soumis par ${ctx.fullName}.`,
        },
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/:id/approve', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      const approved = docsEngine.approveDocument(
        ctx,
        req.params.id,
        typeof req.body?.comment === 'string' ? req.body.comment : undefined
      );
      await autoEngine.dispatchEvent({
        tenantId: ctx.tenantId,
        eventName: 'document.workflow_event',
        idempotencyKey: `doc_val:${req.params.id}`,
        targetEntityType: 'generated_document',
        targetEntityId: req.params.id,
        actorUserId: ctx.userId,
        actorRole: ctx.schoolRole,
        payload: {
          subEvent: 'validated',
          documentId: req.params.id,
          referenceCode: approved.document.reference_code,
          title: approved.document.title,
          recipientUserIds: [],
          targetPage: 'admin_documents',
          targetSubTab: 'documents',
          notifTitle: `Document validé : ${approved.document.reference_code}`,
          notifDescription: `${approved.document.title} validé et disponible au téléchargement.`,
        },
      });
      res.json(approved);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/:id/reject', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction']);
      const rejected = docsEngine.rejectDocument(ctx, req.params.id, String(req.body?.comment || ''));
      await autoEngine.dispatchEvent({
        tenantId: ctx.tenantId,
        eventName: 'document.workflow_event',
        idempotencyKey: `doc_rej:${req.params.id}:${new Date().toISOString().slice(0, 16)}`,
        targetEntityType: 'generated_document',
        targetEntityId: req.params.id,
        actorUserId: ctx.userId,
        actorRole: ctx.schoolRole,
        payload: {
          subEvent: 'rejected',
          documentId: req.params.id,
          referenceCode: rejected.document.reference_code,
          title: rejected.document.title,
          recipientUserIds: [],
          targetPage: 'admin_documents',
          targetSubTab: 'documents',
          notifTitle: `Document rejeté : ${rejected.document.reference_code}`,
          notifDescription: `Motif Direction : ${String(req.body?.comment || '')}`,
        },
      });
      res.json(rejected);
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/:id/archive', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.json(
        docsEngine.archiveDocument(
          ctx,
          req.params.id,
          typeof req.body?.note === 'string' ? req.body.note : undefined
        )
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/school/app/documents/:id/reissue', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      res.status(201).json(docsEngine.reissueDocumentCopy(ctx, req.params.id));
    } catch (err) {
      next(err);
    }
  });

  router.get('/school/app/documents/:id/pdf', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requireStaffContext(session, ['direction', 'administration']);
      const { buffer, filename } = await docsEngine.renderDocumentPdfBuffer(ctx, req.params.id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // PORTAIL PARENTS (/api/parent/documents/*)
  // =========================================================================

  router.get('/parent/documents', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'parent');
      const studentId = req.query.studentId ? String(req.query.studentId) : undefined;
      res.json(docsEngine.getParentDocumentsWorkspace(ctx, studentId));
    } catch (err) {
      next(err);
    }
  });

  router.post('/parent/documents/requests', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'parent');
      const created = docsEngine.createDocumentRequest(ctx, req.body || {});
      const createdId = String(created?.id || '');
      const createdCode = String(created?.request_code || '');
      if (createdId) {
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'document.workflow_event',
          idempotencyKey: `doc_req:${createdId}`,
          targetEntityType: 'document_request',
          targetEntityId: createdId,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: {
            subEvent: 'request_created',
            requestId: createdId,
            referenceCode: createdCode,
            title: 'Demande de document parent',
            recipientUserIds: [],
            targetPage: 'admin_documents',
            targetSubTab: 'requests',
            notifTitle: `Nouvelle demande de document (${createdCode})`,
            notifDescription: `Demande soumise par ${ctx.fullName}.`,
          },
        });
      }
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post('/parent/documents/requests/:id/cancel', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'parent');
      res.json(docsEngine.updateDocumentRequestStatus(ctx, req.params.id, { status: 'annule' }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/parent/documents/:id/pdf', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'parent');
      const { buffer, filename } = await docsEngine.renderDocumentPdfBuffer(ctx, req.params.id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // PORTAIL ENSEIGNANTS (/api/teacher/documents/*)
  // =========================================================================

  router.get('/teacher/documents', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'enseignant');
      res.json(docsEngine.getTeacherDocumentsWorkspace(ctx));
    } catch (err) {
      next(err);
    }
  });

  router.post('/teacher/documents/requests', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'enseignant');
      const created = docsEngine.createDocumentRequest(ctx, req.body || {});
      const createdId = String(created?.id || '');
      const createdCode = String(created?.request_code || '');
      if (createdId) {
        await autoEngine.dispatchEvent({
          tenantId: ctx.tenantId,
          eventName: 'document.workflow_event',
          idempotencyKey: `doc_req:${createdId}`,
          targetEntityType: 'document_request',
          targetEntityId: createdId,
          actorUserId: ctx.userId,
          actorRole: ctx.schoolRole,
          payload: {
            subEvent: 'request_created',
            requestId: createdId,
            referenceCode: createdCode,
            title: 'Demande de document enseignant',
            recipientUserIds: [],
            targetPage: 'admin_documents',
            targetSubTab: 'requests',
            notifTitle: `Nouvelle demande de document (${createdCode})`,
            notifDescription: `Demande soumise par ${ctx.fullName}.`,
          },
        });
      }
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post('/teacher/documents/drafts', (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'enseignant');
      res.status(201).json(docsEngine.createDocument(ctx, req.body || {}));
    } catch (err) {
      next(err);
    }
  });

  router.post('/teacher/documents/:id/submit', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'enseignant');
      const updated = docsEngine.submitDocument(ctx, req.params.id);
      await autoEngine.dispatchEvent({
        tenantId: ctx.tenantId,
        eventName: 'document.workflow_event',
        idempotencyKey: `doc_sub:${req.params.id}:v${updated.document.current_version}`,
        targetEntityType: 'generated_document',
        targetEntityId: req.params.id,
        actorUserId: ctx.userId,
        actorRole: ctx.schoolRole,
        payload: {
          subEvent: 'submitted',
          documentId: req.params.id,
          referenceCode: updated.document.reference_code,
          title: updated.document.title,
          recipientUserIds: [],
          targetPage: 'admin_documents',
          targetSubTab: 'documents',
          notifTitle: `Document à valider : ${updated.document.reference_code}`,
          notifDescription: `${updated.document.title} soumis par ${ctx.fullName}.`,
        },
      });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/teacher/documents/:id/pdf', async (req, res, next) => {
    try {
      const session = deps.requireAuth(req);
      const ctx = docsEngine.requirePortalContext(session, 'enseignant');
      const { buffer, filename } = await docsEngine.renderDocumentPdfBuffer(ctx, req.params.id);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });
}
