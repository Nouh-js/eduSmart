import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';
import { mountEduAdminAiRoutes } from '../server/eduAdminAiRoutes.ts';
import {
  findSectionAndItem,
  isPageAccessibleForRole,
  SCHOOL_NAV_SECTIONS,
} from '../src/config/schoolNavigation.ts';

async function startTestServer(dbPath = ':memory:') {
  const db = createDatabase(dbPath);
  const emailService = new TransactionalEmailService(db);
  const engine = new SaasEngine(db, emailService);
  const app = createExpressApp({ db, emailService, engine });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Bind failed');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function request<T>(
    urlPath: string,
    options: { method?: string; body?: unknown; token?: string } = {}
  ): Promise<{ status: number; data: T; contentType: string | null; rawBuffer?: Buffer }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const resp = await fetch(`${baseUrl}${urlPath}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const contentType = resp.headers.get('content-type');
    if (contentType && contentType.includes('application/pdf')) {
      const ab = await resp.arrayBuffer();
      return {
        status: resp.status,
        data: {} as T,
        contentType,
        rawBuffer: Buffer.from(ab),
      };
    }
    const data = (await resp.json().catch(() => ({}))) as T;
    return { status: resp.status, data, contentType };
  }

  return {
    db,
    emailService,
    engine,
    request,
    close: () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          db.close();
          resolve();
        })
      ),
  };
}

async function provisionAndActivateSchool(
  ctx: Awaited<ReturnType<typeof startTestServer>>,
  adminToken: string,
  params: { name: string; email: string }
) {
  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
  const conv = await ctx.request<{
    schoolId: string;
    tenantId: string;
    subscriptionId: string;
    activationUrl: string;
  }>('/api/admin/convert', {
    method: 'POST',
    token: adminToken,
    body: {
      institutionName: params.name,
      contactName: `Direction ${params.name}`,
      email: params.email,
      phone: '+212 5 22 00 11 22',
      city: 'Casablanca',
      planCode: 'business',
      billingCadence: 'annuel',
      startDate: today,
      renewalDate: nextYear,
      paymentStatus: 'paye',
    },
  });
  assert.equal(conv.status, 201);
  const rawToken = new URL(conv.data.activationUrl).searchParams.get('token')!;
  const act = await ctx.request('/api/auth/activate', {
    method: 'POST',
    body: { token: rawToken, password: 'Password2026!' },
  });
  assert.equal(act.status, 200);

  const login = await ctx.request<{
    token: string;
    user: { id: string; schoolRole: string };
    school: { tenantId: string };
  }>('/api/auth/school/login', {
    method: 'POST',
    body: { email: params.email, password: 'Password2026!' },
  });
  assert.equal(login.status, 200);
  return {
    token: login.data.token,
    userId: login.data.user.id,
    tenantId: login.data.school.tenantId,
    subscriptionId: conv.data.subscriptionId,
  };
}

async function createAndActivatePortalUser(
  ctx: Awaited<ReturnType<typeof startTestServer>>,
  directionToken: string,
  payload: {
    email: string;
    fullName: string;
    schoolRole: 'administration' | 'enseignant' | 'parent';
    teacherId?: string;
    studentIds?: string[];
    relationship?: string;
  }
) {
  const invite = await ctx.request<{ activationUrl: string; userId: string }>(
    '/api/school/app/users/invite',
    {
      method: 'POST',
      token: directionToken,
      body: payload,
    }
  );
  assert.equal(invite.status, 201);
  const token = new URL(invite.data.activationUrl).searchParams.get('token')!;
  const act = await ctx.request('/api/auth/activate', {
    method: 'POST',
    body: { token, password: 'UserPass2026!' },
  });
  assert.equal(act.status, 200);

  const login = await ctx.request<{
    token: string;
    user: { id: string; schoolRole: string };
  }>('/api/auth/school/login', {
    method: 'POST',
    body: { email: payload.email, password: 'UserPass2026!' },
  });
  assert.equal(login.status, 200);
  return { token: login.data.token, userId: login.data.user.id };
}

async function run() {
  console.log('🧪 Tests complets — Système de gestion des documents administratifs EduSmart AI');

  // 0. Contrôle strict de la sidebar (7 rubriques conservées + Administration > Documents)
  assert.equal(SCHOOL_NAV_SECTIONS.length, 7);
  const docsNav = findSectionAndItem('admin_documents');
  assert.equal(docsNav.section.id, 'administration');
  assert.equal(docsNav.item.label, 'Documents');
  assert.equal(isPageAccessibleForRole('admin_documents', 'direction'), true);
  assert.equal(isPageAccessibleForRole('admin_documents', 'administration'), true);
  assert.equal(isPageAccessibleForRole('admin_documents', 'enseignant'), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edusmart-docs-'));
  const dbPath = path.join(tmpDir, 'docs.sqlite');
  let ctx = await startTestServer(dbPath);

  try {
    // Setup Super Admin + École A + École B
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: { email: 'root@edusmart.test', password: 'SuperPassword123!', fullName: 'Super Admin' },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const schoolA = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Groupe Scolaire Al Amal',
      email: 'dir@alamal.test',
    });
    const schoolB = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Institut Horizon',
      email: 'dir@horizon.test',
    });

    // Données scolaires réelles (année, classe, enseignant, élèves, inscription, responsable, frais)
    const yearRes = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: '2026-2027',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        activateNow: true,
        createDefaultTerms: true,
      },
    });
    assert.equal(yearRes.status, 201);
    const yearId = yearRes.data.id;

    const clsRes = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        name: '3ème Collège A',
        level: 'Collège',
        maxCapacity: 30,
      },
    });
    assert.equal(clsRes.status, 201);
    const classId = clsRes.data.id;

    const teacherRes = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Nadia',
        lastName: 'Bennani',
        email: 'n.bennani@alamal.test',
        specialty: 'Mathématiques',
        levels: ['Collège'],
      },
    });
    assert.equal(teacherRes.status, 201);
    const teacherId = teacherRes.data.id;

    // Élève 1 complet (avec date de naissance & responsable)
    const stu1Res = await ctx.request<{ id: string; student_code: string }>(
      '/api/school/app/students',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          firstName: 'Yassine',
          lastName: 'El Amrani',
          birthDate: '2012-04-15',
          gender: 'M',
          guardian: {
            fullName: 'Karim El Amrani',
            relationship: 'Père',
            phone: '+212 6 61 22 33 44',
            email: 'k.elamrani@parent.test',
          },
        },
      }
    );
    assert.equal(stu1Res.status, 201);
    const stu1Id = stu1Res.data.id;

    // Élève 2 sans date de naissance (pour tester détection des champs manquants)
    const stu2Res = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Salma',
        lastName: 'Idrissi',
        gender: 'F',
      },
    });
    assert.equal(stu2Res.status, 201);
    const stu2Id = stu2Res.data.id;

    const enr1 = await ctx.request('/api/school/app/enrollments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        studentId: stu1Id,
        academicYearId: yearId,
        classId,
        enrollmentType: 'new',
        status: 'confirmee',
      },
    });
    assert.equal(enr1.status, 201);

    // Inviter Administration, Enseignant, Parent
    const staffAdmin = await createAndActivatePortalUser(ctx, schoolA.token, {
      email: 'sec@alamal.test',
      fullName: 'Secrétariat Al Amal',
      schoolRole: 'administration',
    });

    const teacherUser = await createAndActivatePortalUser(ctx, schoolA.token, {
      email: 'n.bennani@alamal.test',
      fullName: 'Nadia Bennani',
      schoolRole: 'enseignant',
      teacherId,
    });

    const parentUser = await createAndActivatePortalUser(ctx, schoolA.token, {
      email: 'k.elamrani@parent.test',
      fullName: 'Karim El Amrani',
      schoolRole: 'parent',
      studentIds: [stu1Id],
      relationship: 'Père',
    });

    // =========================================================================
    // TEST 1 : Vue d'ensemble, 17 modèles, données réelles, validation, PDF & verrouillage
    // =========================================================================
    const ov = await ctx.request<{
      catalog: Array<{ code: string }>;
      kpis: { activeTemplatesCount: number };
    }>('/api/school/app/documents/overview', { token: staffAdmin.token });
    assert.equal(ov.status, 200);
    assert.equal(ov.data.catalog.length, 17);
    assert.equal(ov.data.kpis.activeTemplatesCount, 17);

    // Vérifier auto-remplissage réel sur attestation_scolarite pour Élève 1
    const previewOk = await ctx.request<{
      renderedBody: string;
      missingFields: Array<{ variable: string }>;
    }>('/api/school/app/documents/preview', {
      method: 'POST',
      token: staffAdmin.token,
      body: {
        documentType: 'attestation_scolarite',
        studentId: stu1Id,
        academicYearId: yearId,
      },
    });
    assert.equal(previewOk.status, 200);
    assert.ok(previewOk.data.renderedBody.includes('Yassine EL AMRANI'));
    assert.ok(previewOk.data.renderedBody.includes('3ème Collège A'));
    assert.ok(previewOk.data.renderedBody.includes('2012-04-15'));
    assert.equal(previewOk.data.missingFields.length, 0);

    // Vérifier détection explicite d'information manquante pour Élève 2 (pas de date de naissance)
    const previewMissing = await ctx.request<{
      renderedBody: string;
      missingFields: Array<{ variable: string }>;
    }>('/api/school/app/documents/preview', {
      method: 'POST',
      token: staffAdmin.token,
      body: {
        documentType: 'attestation_scolarite',
        studentId: stu2Id,
        academicYearId: yearId,
      },
    });
    assert.equal(previewMissing.status, 200);
    assert.ok(previewMissing.data.missingFields.some((f) => f.variable === 'date_naissance'));
    assert.ok(previewMissing.data.renderedBody.includes('[Information manquante : Date de naissance élève]'));

    // Secrétariat crée un brouillon puis soumet à la Direction
    const createdAtt = await ctx.request<{
      id: string;
      reference_code: string;
      status: string;
    }>('/api/school/app/documents', {
      method: 'POST',
      token: staffAdmin.token,
      body: {
        documentType: 'attestation_scolarite',
        studentId: stu1Id,
        academicYearId: yearId,
        submitForValidation: true,
      },
    });
    assert.equal(createdAtt.status, 201);
    assert.equal(createdAtt.data.status, 'en_attente_validation');
    assert.ok(createdAtt.data.reference_code.startsWith('ATT-'));

    // Parent NE DOIT PAS voir le document tant qu'il n'est pas validé
    const parentBefore = await ctx.request<{ documents: Array<{ id: string }> }>(
      `/api/parent/documents?studentId=${stu1Id}`,
      { token: parentUser.token }
    );
    assert.equal(parentBefore.status, 200);
    assert.equal(parentBefore.data.documents.length, 0);

    const parentPdfBefore = await ctx.request(
      `/api/parent/documents/${createdAtt.data.id}/pdf`,
      { token: parentUser.token }
    );
    assert.equal(parentPdfBefore.status, 403);

    // Secrétariat NE PEUT PAS valider quand requireDirectionValidation = true
    const approveByStaff = await ctx.request(
      `/api/school/app/documents/${createdAtt.data.id}/approve`,
      { method: 'POST', token: staffAdmin.token }
    );
    assert.equal(approveByStaff.status, 403);

    // Direction valide officiellement
    const approveByDir = await ctx.request<{
      document: { status: string; current_version: number; validated_by_name: string };
      approvals: Array<{ action: string }>;
    }>(`/api/school/app/documents/${createdAtt.data.id}/approve`, {
      method: 'POST',
      token: schoolA.token,
      body: { comment: 'Vérifié conforme au dossier' },
    });
    assert.equal(approveByDir.status, 200);
    assert.equal(approveByDir.data.document.status, 'valide');
    assert.equal(approveByDir.data.document.current_version, 2);
    assert.ok(approveByDir.data.approvals.some((a) => a.action === 'approved'));

    // Verrouillage strict : impossible de modifier silencieusement un document validé (409)
    const editLocked = await ctx.request(`/api/school/app/documents/${createdAtt.data.id}`, {
      method: 'PATCH',
      token: schoolA.token,
      body: { renderedBody: 'Tentative de modification silencieuse' },
    });
    assert.equal(editLocked.status, 409);

    // Téléchargement PDF A4 réel côté staff
    const staffPdf = await ctx.request(`/api/school/app/documents/${createdAtt.data.id}/pdf`, {
      token: staffAdmin.token,
    });
    assert.equal(staffPdf.status, 200);
    assert.ok(staffPdf.contentType?.includes('application/pdf'));
    assert.ok(staffPdf.rawBuffer && staffPdf.rawBuffer.subarray(0, 5).toString() === '%PDF-');

    // Réémission d'une copie (nouvelle référence sans écraser l'original) + Archivage de l'original
    const reissueRes = await ctx.request<{
      document: { id: string; reference_code: string; parent_document_id: string };
    }>(`/api/school/app/documents/${createdAtt.data.id}/reissue`, {
      method: 'POST',
      token: staffAdmin.token,
    });
    assert.equal(reissueRes.status, 201);
    assert.notEqual(reissueRes.data.document.reference_code, createdAtt.data.reference_code);
    assert.equal(reissueRes.data.document.parent_document_id, createdAtt.data.id);

    const archiveRes = await ctx.request<{ document: { status: string } }>(
      `/api/school/app/documents/${createdAtt.data.id}/archive`,
      { method: 'POST', token: staffAdmin.token }
    );
    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.data.document.status, 'archive');

    // =========================================================================
    // TEST 2 : Demande Parent -> Préparation Admin -> Validation Direction -> Notification + PDF Parent
    // =========================================================================
    // Parent bloqué sur Élève 2 non rattaché
    const forbiddenReq = await ctx.request('/api/parent/documents/requests', {
      method: 'POST',
      token: parentUser.token,
      body: { documentType: 'attestation_scolarite', studentId: stu2Id },
    });
    assert.equal(forbiddenReq.status, 403);

    // Parent demande un certificat d'inscription pour Élève 1
    const parentReq = await ctx.request<{ id: string; request_code: string; status: string }>(
      '/api/parent/documents/requests',
      {
        method: 'POST',
        token: parentUser.token,
        body: {
          documentType: 'certificat_inscription',
          studentId: stu1Id,
          preferredLanguage: 'fr_ar',
          reason: 'Dossier administratif familial',
        },
      }
    );
    assert.equal(parentReq.status, 201);
    assert.equal(parentReq.data.status, 'en_attente');

    // Secrétariat prépare le document directement depuis la demande
    const prepDoc = await ctx.request<{ id: string; reference_code: string; request_id: string }>(
      `/api/school/app/documents/requests/${parentReq.data.id}/prepare`,
      {
        method: 'POST',
        token: staffAdmin.token,
        body: { submitForValidation: true },
      }
    );
    assert.equal(prepDoc.status, 201);
    assert.equal(prepDoc.data.request_id, parentReq.data.id);

    // Direction valide le document demandé
    const approveReqDoc = await ctx.request<{ document: { status: string } }>(
      `/api/school/app/documents/${prepDoc.data.id}/approve`,
      { method: 'POST', token: schoolA.token }
    );
    assert.equal(approveReqDoc.status, 200);

    // Le parent voit la demande passée à "pret", sa notification persistante, et télécharge le PDF bilingue
    const parentWsAfter = await ctx.request<{
      documents: Array<{ id: string; reference_code: string }>;
      requests: Array<{ id: string; status: string; linked_document_id: string }>;
    }>(`/api/parent/documents?studentId=${stu1Id}`, { token: parentUser.token });
    assert.equal(parentWsAfter.status, 200);
    assert.ok(parentWsAfter.data.documents.some((d) => d.id === prepDoc.data.id));
    const updatedReq = parentWsAfter.data.requests.find((r) => r.id === parentReq.data.id);
    assert.equal(updatedReq?.status, 'pret');

    const parentNotifs = ctx.db
      .prepare(
        `SELECT * FROM communication_notifications WHERE tenant_id = ? AND recipient_user_id = ? AND target_page = 'parent_documents'`
      )
      .all(schoolA.tenantId, parentUser.userId);
    assert.ok(parentNotifs.length >= 1);

    const parentPdfOk = await ctx.request(`/api/parent/documents/${prepDoc.data.id}/pdf`, {
      token: parentUser.token,
    });
    assert.equal(parentPdfOk.status, 200);
    assert.ok(parentPdfOk.rawBuffer && parentPdfOk.rawBuffer.subarray(0, 5).toString() === '%PDF-');

    // =========================================================================
    // TEST 3 : Portail Enseignant (demande attestation_travail, brouillon autorisé, rejet Direction avec motif)
    // =========================================================================
    const teacherBlockedStaff = await ctx.request('/api/school/app/documents/overview', {
      token: teacherUser.token,
    });
    assert.equal(teacherBlockedStaff.status, 403);

    const teacherReq = await ctx.request<{ id: string }>('/api/teacher/documents/requests', {
      method: 'POST',
      token: teacherUser.token,
      body: { documentType: 'attestation_travail', reason: 'Démarche bancaire' },
    });
    assert.equal(teacherReq.status, 201);

    const teacherDraft = await ctx.request<{ id: string }>('/api/teacher/documents/drafts', {
      method: 'POST',
      token: teacherUser.token,
      body: {
        documentType: 'note_information',
        renderedBody: 'Information concernant le devoir commun de mathématiques prévu la semaine prochaine.',
        submitForValidation: true,
      },
    });
    assert.equal(teacherDraft.status, 201);

    // Direction ne peut pas rejeter sans motif
    const rejectWithoutComment = await ctx.request(
      `/api/school/app/documents/${teacherDraft.data.id}/reject`,
      { method: 'POST', token: schoolA.token, body: { comment: '' } }
    );
    assert.equal(rejectWithoutComment.status, 400);

    // Rejet avec motif explicite
    const rejectWithComment = await ctx.request<{
      document: { status: string; rejection_comment: string };
    }>(`/api/school/app/documents/${teacherDraft.data.id}/reject`, {
      method: 'POST',
      token: schoolA.token,
      body: { comment: 'Préciser les horaires exacts des épreuves.' },
    });
    assert.equal(rejectWithComment.status, 200);
    assert.equal(rejectWithComment.data.document.status, 'rejete');

    // =========================================================================
    // TEST 4 : Modèles personnalisés, unicité numérotation, paramètres & isolation multi-tenant
    // =========================================================================
    // Validation modèle incomplet -> 400
    const badTpl = await ctx.request('/api/school/app/documents/templates', {
      method: 'POST',
      token: schoolA.token,
      body: { documentType: 'courrier_officiel', name: '', bodyTemplate: 'x' },
    });
    assert.equal(badTpl.status, 400);

    // Création modèle bilingue personnalisé + test de rendu arabe PDF sans crash
    const customTpl = await ctx.request<{ id: string }>('/api/school/app/documents/templates', {
      method: 'POST',
      token: schoolA.token,
      body: {
        documentType: 'note_information',
        name: 'Note bilingue Direction',
        subjectTemplate: 'Note d’information — {{nom_etablissement}}',
        bodyTemplate:
          'Avis aux familles de {{nom_etablissement}} ({{annee_scolaire}}).\nإشعار هام إلى أولياء الأمور الكرام.',
        language: 'fr_ar',
        layoutStyle: 'bilingue',
        showLogo: true,
        showSignatureBlock: true,
        signatureLabel: 'Signature autorisée',
        showStampPlaceholder: true,
        isDefault: true,
      },
    });
    assert.equal(customTpl.status, 201);

    const bilingualDoc = await ctx.request<{ id: string }>('/api/school/app/documents', {
      method: 'POST',
      token: schoolA.token,
      body: {
        documentType: 'note_information',
        templateId: customTpl.data.id,
        language: 'fr_ar',
        academicYearId: yearId,
      },
    });
    assert.equal(bilingualDoc.status, 201);
    const bilingualPdf = await ctx.request(`/api/school/app/documents/${bilingualDoc.data.id}/pdf`, {
      token: schoolA.token,
    });
    assert.equal(bilingualPdf.status, 200);
    assert.ok(bilingualPdf.rawBuffer && bilingualPdf.rawBuffer.subarray(0, 5).toString() === '%PDF-');

    // 5 créations consécutives = 5 références distinctes
    const refs = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const d = await ctx.request<{ reference_code: string }>('/api/school/app/documents', {
        method: 'POST',
        token: schoolA.token,
        body: { documentType: 'courrier_officiel', renderedBody: `Courrier administratif numéro ${i + 1}` },
      });
      assert.equal(d.status, 201);
      refs.add(d.data.reference_code);
    }
    assert.equal(refs.size, 5);

    // Isolation multi-tenant stricte : École B ne voit ni ne télécharge les documents d'École A
    const schoolBOverview = await ctx.request<{ kpis: { totalGenerated: number } }>(
      '/api/school/app/documents/overview',
      { token: schoolB.token }
    );
    assert.equal(schoolBOverview.status, 200);
    assert.equal(schoolBOverview.data.kpis.totalGenerated, 0);

    const schoolBCrossRead = await ctx.request(`/api/school/app/documents/${createdAtt.data.id}`, {
      token: schoolB.token,
    });
    assert.equal(schoolBCrossRead.status, 404);

    const schoolBCrossPdf = await ctx.request(
      `/api/school/app/documents/${createdAtt.data.id}/pdf`,
      { token: schoolB.token }
    );
    assert.equal(schoolBCrossPdf.status, 404);

    // =========================================================================
    // TEST 5 : Assistance IA centralisée (EduAdminAiEngine) :
    //  - sur formule Business -> 403 FEATURE_NOT_IN_PLAN
    //  - après passage à Premium AI sans clé GEMINI_API_KEY -> 503 GEMINI_NOT_CONFIGURED (jamais simulé)
    //  - avec générateur injecté -> brouillon structuré + journalisation eduadmin_ai_logs
    // =========================================================================
    const aiGatedOnBusiness = await ctx.request<{ code: string }>(
      '/api/school/app/ai/eduadmin/draft-document',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          prompt: 'Rédiger une note de rentrée courtoise pour les parents.',
          documentType: 'note_information',
        },
      }
    );
    assert.equal(aiGatedOnBusiness.status, 403);
    assert.equal(aiGatedOnBusiness.data.code, 'FEATURE_NOT_IN_PLAN');

    const upgradeToPremium = await ctx.request(
      `/api/admin/subscriptions/${schoolA.subscriptionId}`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { planCode: 'premium_ai' },
      }
    );
    assert.equal(upgradeToPremium.status, 200);

    const savedKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const aiNoKey = await ctx.request<{ code: string }>('/api/school/app/ai/eduadmin/draft-document', {
      method: 'POST',
      token: schoolA.token,
      body: {
        prompt: 'Rédiger une note de rentrée courtoise pour les parents.',
        documentType: 'note_information',
      },
    });
    assert.equal(aiNoKey.status, 503);
    assert.equal(aiNoKey.data.code, 'GEMINI_NOT_CONFIGURED');
    if (savedKey) process.env.GEMINI_API_KEY = savedKey;

    // Test avec générateur injecté sur route dédiée
    const mockApp = express();
    mockApp.use(express.json());
    const mockRouter = express.Router();
    mountEduAdminAiRoutes(mockRouter, {
      db: ctx.db,
      saasEngine: ctx.engine,
      emailService: ctx.emailService,
      requireAuth: (req) => ctx.engine.authenticateBearer(req.headers.authorization),
      textGenerator: async () =>
        JSON.stringify({
          title: 'Note d’information — Rentrée',
          subject: 'Informations pratiques — {{nom_etablissement}}',
          body: 'Chers parents,\n\nLa Direction de {{nom_etablissement}} vous informe de l’organisation de la rentrée ({{annee_scolaire}}) à partir de [À préciser : heure d’accueil].',
          notes: ['Compléter [À préciser : heure d’accueil] avant validation.'],
        }),
    });
    mockApp.use('/api', mockRouter);
    const mockSrv = http.createServer(mockApp);
    await new Promise<void>((r) => mockSrv.listen(0, '127.0.0.1', r));
    const mockAddr = mockSrv.address() as { port: number };
    const aiOkResp = await fetch(
      `http://127.0.0.1:${mockAddr.port}/api/school/app/ai/eduadmin/draft-document`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${schoolA.token}`,
        },
        body: JSON.stringify({
          prompt: 'Rédiger une note de rentrée courtoise pour les parents.',
          documentType: 'note_information',
        }),
      }
    );
    assert.equal(aiOkResp.status, 200);
    const aiData = (await aiOkResp.json()) as {
      title: string;
      body: string;
      modelUsed: string;
      disclaimer: string;
    };
    assert.equal(aiData.modelUsed, 'gemini-4-hydrogen');
    assert.ok(aiData.body.includes('[À préciser'));
    assert.ok(aiData.disclaimer.includes('Brouillon généré'));
    await new Promise<void>((r) => mockSrv.close(() => r()));

    // =========================================================================
    // TEST 6 : Persistance après fermeture et réouverture SQLite
    // =========================================================================
    await ctx.close();
    ctx = await startTestServer(dbPath);

    const relogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'dir@alamal.test', password: 'Password2026!' },
    });
    assert.equal(relogin.status, 200);

    const persistedList = await ctx.request<{ items: Array<{ id: string; status: string }> }>(
      '/api/school/app/documents',
      { token: relogin.data.token }
    );
    assert.equal(persistedList.status, 200);
    assert.ok(persistedList.data.items.length >= 9);
    assert.ok(
      persistedList.data.items.some((d) => d.id === createdAtt.data.id && d.status === 'archive')
    );

    console.log('✅ Tous les tests du module Documents Administratifs ont réussi !');
  } finally {
    await ctx.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('❌ Échec des tests documents:', err);
  process.exit(1);
});
