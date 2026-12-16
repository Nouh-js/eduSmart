import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';
import type { EduAdminTextGenerator } from '../server/eduAdminAiEngine.ts';
import {
  findSectionAndItem,
  isPageAccessibleForRole,
  SCHOOL_NAV_SECTIONS,
} from '../src/config/schoolNavigation.ts';

async function startTestServer(
  dbPath = ':memory:',
  eduAdminTextGenerator?: EduAdminTextGenerator
) {
  const db = createDatabase(dbPath);
  const emailService = new TransactionalEmailService(db);
  const engine = new SaasEngine(db, emailService);
  const app = createExpressApp({ db, emailService, engine, eduAdminTextGenerator });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Bind failed');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function request<T>(
    urlPath: string,
    options: { method?: string; body?: unknown; token?: string } = {}
  ): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const resp = await fetch(`${baseUrl}${urlPath}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = (await resp.json().catch(() => ({}))) as T;
    return { status: resp.status, data };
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
  const conv = await ctx.request<{ schoolId: string; tenantId: string; activationUrl: string }>(
    '/api/admin/convert',
    {
      method: 'POST',
      token: adminToken,
      body: {
        institutionName: params.name,
        contactName: `Direction ${params.name}`,
        email: params.email,
        phone: '+212 5 22 00 11 22',
        city: 'Casablanca',
        planCode: 'premium_ai',
        billingCadence: 'annuel',
        startDate: today,
        renewalDate: nextYear,
        paymentStatus: 'paye',
      },
    }
  );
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
  };
}

async function createAndActivateUser(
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
  console.log('🧪 Tests complets — Moteur centralisé AutomationEngine EduSmart AI');

  // 0. Contrôle strict de la sidebar minimaliste (7 rubriques conservées)
  assert.equal(SCHOOL_NAV_SECTIONS.length, 7);
  const settingsNav = findSectionAndItem('admin_school');
  assert.equal(settingsNav.section.id, 'administration');
  assert.equal(settingsNav.item.label, 'Paramètres établissement');
  assert.equal(isPageAccessibleForRole('admin_school', 'direction'), true);
  assert.equal(isPageAccessibleForRole('admin_school', 'administration'), true);
  assert.equal(isPageAccessibleForRole('admin_school', 'enseignant'), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edusmart-auto-'));
  const dbPath = path.join(tmpDir, 'auto.sqlite');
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
      name: 'Collège Al Amal',
      email: 'dir@alamal.test',
    });
    const schoolB = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Lycée Horizon',
      email: 'dir@horizon.test',
    });

    // Données de base École A : Année, Trimestres, Classe, Enseignant, Élèves, Matière, Frais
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

    const yearsRes = await ctx.request<{
      items: Array<{ id: string; terms: Array<{ id: string }> }>;
    }>('/api/school/app/academic-years', { token: schoolA.token });
    const term1Id = yearsRes.data.items[0].terms[0].id;

    const clsRes = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        name: '3ème A',
        level: 'Collège',
        maxCapacity: 25,
      },
    });
    assert.equal(clsRes.status, 201);
    const classId = clsRes.data.id;

    const teacherRes = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Karim',
        lastName: 'Ziani',
        email: 'k.ziani@alamal.test',
        specialty: 'Mathématiques',
        levels: ['Collège'],
      },
    });
    assert.equal(teacherRes.status, 201);
    const teacherId = teacherRes.data.id;

    const subjectRes = await ctx.request<{ id: string }>('/api/school/app/pedagogy/subjects', {
      method: 'POST',
      token: schoolA.token,
      body: {
        code: 'MATH3',
        name: 'Mathématiques',
        level: 'Collège',
        coefficient: 4,
      },
    });
    assert.equal(subjectRes.status, 201);
    const subjectId = subjectRes.data.id;

    const assignSubRes = await ctx.request(
      `/api/school/app/pedagogy/subjects/${subjectId}/assign-class`,
      {
        method: 'PUT',
        token: schoolA.token,
        body: { academicYearId: yearId, classId, coefficient: 4, teacherId },
      }
    );
    assert.equal(assignSubRes.status, 200);

    const student1Res = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Lina',
        lastName: 'Berrada',
        gender: 'F',
        guardian: {
          fullName: 'Salma Berrada',
          relationship: 'Mère',
          phone: '+212 6 11 22 33 44',
          email: 'parent.berrada@alamal.test',
        },
      },
    });
    assert.equal(student1Res.status, 201);
    const student1Id = student1Res.data.id;

    const student2Res = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Youssef',
        lastName: 'Idrissi',
        gender: 'M',
        guardian: {
          fullName: 'Hassan Idrissi',
          relationship: 'Père',
          phone: '+212 6 55 66 77 88',
          email: 'parent.idrissi@alamal.test',
        },
      },
    });
    assert.equal(student2Res.status, 201);
    const student2Id = student2Res.data.id;

    // Fee type inscription (1500 MAD)
    const feeTypeRes = await ctx.request<{ id: string }>('/api/school/app/tuition/fee-types', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: 'Frais d’inscription annuels',
        category: 'inscription',
        defaultAmount: 1500,
        recurrence: 'annuel',
      },
    });
    assert.equal(feeTypeRes.status, 201);
    const feeTypeId = feeTypeRes.data.id;

    // Activer utilisateurs Administration, Enseignant et Parent
    const adminUser = await createAndActivateUser(ctx, schoolA.token, {
      email: 'admin@alamal.test',
      fullName: 'Nadia Admin',
      schoolRole: 'administration',
    });
    const teacherUser = await createAndActivateUser(ctx, schoolA.token, {
      email: 'k.ziani@alamal.test',
      fullName: 'Karim Ziani',
      schoolRole: 'enseignant',
      teacherId,
    });
    const parentUser = await createAndActivateUser(ctx, schoolA.token, {
      email: 'parent.berrada@alamal.test',
      fullName: 'Salma Berrada',
      schoolRole: 'parent',
      studentIds: [student1Id],
      relationship: 'Mère',
    });

    // Inscrire student1 (confirmée) dans classId
    const enr1Res = await ctx.request<{ id: string }>('/api/school/app/enrollments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        studentId: student1Id,
        academicYearId: yearId,
        classId,
        enrollmentType: 'new',
        status: 'confirmee',
      },
    });
    assert.equal(enr1Res.status, 201);

    // Vérifier workspace initial (10 règles créées pour École A)
    const wsInit = await ctx.request<{
      rules: Array<{ rule_key: string; enabled: boolean }>;
      stats: { totalRules: number; activeRules: number };
    }>('/api/school/app/automations/workspace', { token: schoolA.token });
    assert.equal(wsInit.status, 200);
    assert.equal(wsInit.data.rules.length, 10);
    assert.equal(wsInit.data.stats.totalRules, 10);

    // =========================================================================
    // TEST 1 : Absence confirmée vs brouillon non confirmé
    // =========================================================================
    const attDraft = await ctx.request('/api/school/app/attendance/batch', {
      method: 'PUT',
      token: schoolA.token,
      body: {
        classId,
        attendanceDate: '2026-10-05',
        entries: [
          {
            studentId: student1Id,
            status: 'absent',
            reason: 'Brouillon non confirmé',
            parentNotifyStatus: 'draft',
          },
        ],
      },
    });
    assert.equal(attDraft.status, 200);

    const execsAfterDraft = await ctx.request<{
      items: Array<{ rule_key: string }>;
    }>('/api/school/app/automations/executions?ruleKey=auto_absence_parent_notify', {
      token: schoolA.token,
    });
    assert.equal(
      execsAfterDraft.data.items.length,
      0,
      'Un brouillon d’absence ne doit PAS déclencher de notification parent'
    );

    // Maintenant confirmer l'absence (ready_for_portal)
    const attConfirm = await ctx.request('/api/school/app/attendance/batch', {
      method: 'PUT',
      token: schoolA.token,
      body: {
        classId,
        attendanceDate: '2026-10-05',
        entries: [
          {
            studentId: student1Id,
            status: 'absent',
            reason: 'Absence matinée',
            parentNotifyStatus: 'ready_for_portal',
          },
        ],
      },
    });
    assert.equal(attConfirm.status, 200);

    // Répéter le même appel pour tester l'idempotence (aucune exécution dupliquée)
    await ctx.request('/api/school/app/attendance/batch', {
      method: 'PUT',
      token: schoolA.token,
      body: {
        classId,
        attendanceDate: '2026-10-05',
        entries: [
          {
            studentId: student1Id,
            status: 'absent',
            reason: 'Absence matinée',
            parentNotifyStatus: 'ready_for_portal',
          },
        ],
      },
    });

    const absExecs = await ctx.request<{
      items: Array<{ id: string; status: string; rule_key: string }>;
    }>('/api/school/app/automations/executions?ruleKey=auto_absence_parent_notify', {
      token: schoolA.token,
    });
    assert.equal(absExecs.data.items.length, 1, 'Idempotence : exactement 1 exécution absence');
    assert.equal(absExecs.data.items[0].status, 'reussie');

    const parentNotifs1 = await ctx.request<{
      items: Array<{ title: string; target_page: string }>;
    }>('/api/school/app/communication/notifications', { token: parentUser.token });
    assert.ok(
      parentNotifs1.data.items.some((n) => n.target_page === 'parent_attendance'),
      'Le parent doit recevoir une notification ciblant parent_attendance'
    );

    // =========================================================================
    // TEST 2 : Évaluation + Bulletin validé vs brouillon
    // =========================================================================
    const asmtRes = await ctx.request<{ id: string }>('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      token: teacherUser.token,
      body: {
        academicYearId: yearId,
        termId: term1Id,
        classId,
        subjectId,
        title: 'Contrôle n°1 Algèbre',
        assessmentType: 'devoir_surveille',
        maxScore: 20,
        assessmentDate: '2026-10-12',
      },
    });
    assert.equal(asmtRes.status, 201);
    const assessmentId = asmtRes.data.id;

    // Soumission de notes par l'enseignant -> doit notifier Direction mais JAMAIS publier automatiquement
    const gradesSubmit = await ctx.request(
      `/api/school/app/pedagogy/assessments/${assessmentId}/grades`,
      {
        method: 'PUT',
        token: teacherUser.token,
        body: {
          submitForValidation: true,
          entries: [{ studentId: student1Id, score: 16.5, appreciation: 'Très bon travail' }],
        },
      }
    );
    assert.equal(gradesSubmit.status, 200);

    const asmtRow = ctx.db
      .prepare(`SELECT status FROM assessments WHERE id = ?`)
      .get(assessmentId) as { status: string };
    assert.notEqual(
      asmtRow.status,
      'valide',
      'L’automatisation ne doit jamais valider/publier des notes automatiquement'
    );

    const valAsmt = await ctx.request(
      `/api/school/app/pedagogy/assessments/${assessmentId}/validate`,
      { method: 'POST', token: schoolA.token }
    );
    assert.equal(valAsmt.status, 200);

    // Générer bulletin en brouillon -> aucune notification parent
    const genRc = await ctx.request<{ generatedIds: string[]; count: number }>(
      '/api/school/app/pedagogy/report-cards/generate',
      {
        method: 'POST',
        token: schoolA.token,
        body: { academicYearId: yearId, termId: term1Id, classId },
      }
    );
    assert.equal(genRc.status, 201);
    const rcId = genRc.data.generatedIds[0];

    const rcExecsBefore = await ctx.request<{ items: Array<unknown> }>(
      '/api/school/app/automations/executions?ruleKey=auto_report_card_publish_notify',
      { token: schoolA.token }
    );
    assert.equal(
      rcExecsBefore.data.items.length,
      0,
      'Un bulletin brouillon ne doit déclencher aucune notification'
    );

    // Valider officiellement le bulletin
    const valRc = await ctx.request(`/api/school/app/pedagogy/report-cards/${rcId}/validate`, {
      method: 'POST',
      token: schoolA.token,
    });
    assert.equal(valRc.status, 200);

    const rcExecsAfter = await ctx.request<{
      items: Array<{ status: string }>;
    }>('/api/school/app/automations/executions?ruleKey=auto_report_card_publish_notify', {
      token: schoolA.token,
    });
    assert.equal(rcExecsAfter.data.items.length, 1);
    assert.equal(rcExecsAfter.data.items[0].status, 'reussie');

    const parentNotifs2 = await ctx.request<{
      items: Array<{ target_page: string }>;
    }>('/api/school/app/communication/notifications', { token: parentUser.token });
    assert.ok(
      parentNotifs2.data.items.some((n) => n.target_page === 'parent_pedagogy'),
      'Le parent doit être informé de la disponibilité du bulletin'
    );

    // =========================================================================
    // TEST 3 : Paiement enregistré -> Reçu disponible + notification parent
    // =========================================================================
    const charge1Res = await ctx.request<{ createdIds: string[]; count: number }>(
      '/api/school/app/tuition/charges',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          academicYearId: yearId,
          studentId: student1Id,
          feeTypeId,
          label: 'Scolarité Octobre 2026',
          dueDate: '2026-10-10',
          baseAmount: 1500,
        },
      }
    );
    assert.equal(charge1Res.status, 201);

    const payRes = await ctx.request<{
      paymentId: string;
      receiptId: string;
      receiptNumber: string;
    }>('/api/school/app/tuition/payments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        chargeId: charge1Res.data.createdIds[0],
        amount: 500,
        paymentMethod: 'virement',
        reference: 'VIR-1001',
      },
    });
    assert.equal(payRes.status, 201);

    const payExecs = await ctx.request<{
      items: Array<{ id: string; status: string; result_summary: string }>;
    }>('/api/school/app/automations/executions?ruleKey=auto_payment_receipt_notify', {
      token: schoolA.token,
    });
    assert.equal(payExecs.data.items.length, 1);
    assert.equal(payExecs.data.items[0].status, 'reussie');
    assert.match(payExecs.data.items[0].result_summary || '', /Reçu/);

    const parentNotifs3 = await ctx.request<{
      items: Array<{ target_page: string; description: string }>;
    }>('/api/school/app/communication/notifications', { token: parentUser.token });
    assert.ok(
      parentNotifs3.data.items.some(
        (n) => n.target_page === 'parent_finance' && n.description.includes(payRes.data.receiptNumber)
      ),
      'Le parent doit recevoir une notification mentionnant le reçu de paiement'
    );

    // =========================================================================
    // TEST 4 : Impayé dépassé -> Validation humaine requise -> Envoi + Cooldown
    // =========================================================================
    const pastDueDate = new Date(Date.now() - 12 * 86_400_000).toISOString().slice(0, 10);
    const overdueChargeRes = await ctx.request<{ id: string }>('/api/school/app/tuition/charges', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        studentId: student1Id,
        label: 'Cantine échue',
        dueDate: pastDueDate,
        baseAmount: 600,
      },
    });
    assert.equal(overdueChargeRes.status, 201);

    const sweep1 = await ctx.request<{ ok: boolean }>('/api/school/app/automations/run-schedules', {
      method: 'POST',
      token: schoolA.token,
    });
    assert.equal(sweep1.status, 200);

    const remExecs1 = await ctx.request<{
      items: Array<{ id: string; status: string; requires_validation: boolean }>;
    }>('/api/school/app/automations/executions?ruleKey=auto_unpaid_reminder_prepare', {
      token: schoolA.token,
    });
    assert.ok(remExecs1.data.items.length >= 1);
    const pendingRemExec = remExecs1.data.items.find((e) => e.status === 'en_attente');
    assert.ok(pendingRemExec, 'La relance doit être en attente de validation humaine');
    assert.equal(pendingRemExec.requires_validation, true);

    // Vérifier qu'aucune relance finance n'a encore été envoyée avant validation humaine
    const remindersBefore = await ctx.request<{ items: Array<unknown> }>(
      '/api/school/app/finance/reminders',
      { token: schoolA.token }
    );
    assert.equal(remindersBefore.data.items.length, 0);

    // Re-balayage immédiat : pas de doublon d'exécution en_attente
    await ctx.request('/api/school/app/automations/run-schedules', {
      method: 'POST',
      token: schoolA.token,
    });
    const remExecsAfterSecondSweep = await ctx.request<{ items: Array<{ status: string }> }>(
      '/api/school/app/automations/executions?ruleKey=auto_unpaid_reminder_prepare',
      { token: schoolA.token }
    );
    assert.equal(
      remExecsAfterSecondSweep.data.items.filter((e) => e.status === 'en_attente').length,
      1,
      'Aucun doublon en_attente ne doit être préparé pour la même échéance'
    );

    // L'Administration (staff autorisé) valide la relance en attente
    const approveRes = await ctx.request<{ ok: boolean; status: string }>(
      `/api/school/app/automations/executions/${pendingRemExec.id}/approve`,
      { method: 'POST', token: adminUser.token }
    );
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.status, 'reussie');

    const remindersAfter = await ctx.request<{ items: Array<{ status: string }> }>(
      '/api/school/app/finance/reminders',
      { token: schoolA.token }
    );
    assert.equal(remindersAfter.data.items.length, 1);

    // Cooldown anti-harcèlement : un nouveau balayage immédiat ne recrée pas de relance
    await ctx.request('/api/school/app/automations/run-schedules', {
      method: 'POST',
      token: schoolA.token,
    });
    const remExecsAfterCooldown = await ctx.request<{ items: Array<{ status: string }> }>(
      '/api/school/app/automations/executions?ruleKey=auto_unpaid_reminder_prepare',
      { token: schoolA.token }
    );
    assert.equal(
      remExecsAfterCooldown.data.items.filter((e) => e.status === 'en_attente').length,
      0
    );

    // =========================================================================
    // TEST 5 : Inscription confirmée -> Effectifs + Frais inscription sans dupliquer l'élève
    // =========================================================================
    const studentsBeforeCount = (
      ctx.db.prepare(`SELECT COUNT(*) AS c FROM students WHERE tenant_id = ?`).get(schoolA.tenantId) as {
        c: number;
      }
    ).c;

    const enr2Res = await ctx.request<{ id: string }>('/api/school/app/enrollments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        studentId: student2Id,
        academicYearId: yearId,
        classId,
        enrollmentType: 'new',
        status: 'confirmee',
      },
    });
    assert.equal(enr2Res.status, 201);

    const studentsAfterCount = (
      ctx.db.prepare(`SELECT COUNT(*) AS c FROM students WHERE tenant_id = ?`).get(schoolA.tenantId) as {
        c: number;
      }
    ).c;
    assert.equal(studentsAfterCount, studentsBeforeCount, 'Aucun élève ne doit être dupliqué');

    const enrExecs = await ctx.request<{ items: Array<{ status: string; result_summary: string }> }>(
      '/api/school/app/automations/executions?ruleKey=auto_enrollment_sync',
      { token: schoolA.token }
    );
    assert.ok(enrExecs.data.items.some((e) => e.status === 'reussie'));

    const student2Charges = await ctx.request<{
      charges: Array<{ label: string; base_amount: number }>;
    }>(`/api/school/app/tuition/charges?studentId=${student2Id}`, { token: schoolA.token });
    assert.ok(
      student2Charges.data.charges.some((c) => c.base_amount === 1500),
      'Un frais d’inscription manquant doit être préparé automatiquement à la confirmation'
    );

    // =========================================================================
    // TEST 6 : Affectation enseignant -> Espace sync + Notification sans élévation de rôle
    // =========================================================================
    const assignRes = await ctx.request(`/api/school/app/teachers/${teacherId}/assignments`, {
      method: 'PUT',
      token: schoolA.token,
      body: {
        assignments: [{ classId, subjectId, isHomeroom: true }],
      },
    });
    assert.equal(assignRes.status, 200);

    const teacherExecs = await ctx.request<{ items: Array<{ status: string }> }>(
      '/api/school/app/automations/executions?ruleKey=auto_teacher_assignment_sync',
      { token: schoolA.token }
    );
    assert.equal(teacherExecs.data.items.length, 1);
    assert.equal(teacherExecs.data.items[0].status, 'reussie');

    const teacherNotifs = await ctx.request<{ items: Array<{ target_page: string }> }>(
      '/api/school/app/communication/notifications',
      { token: teacherUser.token }
    );
    assert.ok(teacherNotifs.data.items.some((n) => n.target_page === 'teacher_classes'));

    // Vérifier qu'aucune élévation de privilège n'a eu lieu
    const teacherWsAttempt = await ctx.request('/api/school/app/automations/workspace', {
      token: teacherUser.token,
    });
    assert.equal(teacherWsAttempt.status, 403);

    // =========================================================================
    // TEST 7 : Documents workflow + Annonce planifiée due
    // =========================================================================
    const docReqRes = await ctx.request<{ id: string }>('/api/parent/documents/requests', {
      method: 'POST',
      token: parentUser.token,
      body: {
        studentId: student1Id,
        documentType: 'certificat_inscription',
        notes: 'Pour dossier bourse',
      },
    });
    assert.equal(docReqRes.status, 201);

    const docExecs = await ctx.request<{ items: Array<{ status: string }> }>(
      '/api/school/app/automations/executions?ruleKey=auto_document_workflow_notify',
      { token: schoolA.token }
    );
    assert.ok(docExecs.data.items.some((e) => e.status === 'reussie'));

    // Créer annonce programmée puis simuler l'échéance avant d'exécuter le balayage planifié
    const schedFuture = new Date(Date.now() + 60 * 60_000).toISOString();
    const annRes = await ctx.request<{ id: string }>('/api/school/app/communication/announcements', {
      method: 'POST',
      token: schoolA.token,
      body: {
        title: 'Réunion rentrée programmée',
        category: 'general',
        content: 'Réunion générale samedi à 10h.',
        recipients: [{ targetType: 'all' }],
        status: 'programmee',
        publishAt: schedFuture,
      },
    });
    assert.equal(annRes.status, 201);

    const schedPast = new Date(Date.now() - 10 * 60_000).toISOString();
    ctx.db
      .prepare(`UPDATE announcements SET publish_at = ? WHERE id = ?`)
      .run(schedPast, annRes.data.id);

    await ctx.request('/api/school/app/automations/run-schedules', {
      method: 'POST',
      token: schoolA.token,
    });

    const annRow = ctx.db
      .prepare(`SELECT status FROM announcements WHERE id = ?`)
      .get(annRes.data.id) as { status: string };
    assert.equal(
      annRow.status,
      'publiee',
      'L’annonce planifiée arrivée à échéance doit être publiée par le scheduler'
    );

    // =========================================================================
    // TEST 8 : Règle désactivée + Échec & Reprise contrôlée
    // =========================================================================
    // Administration ne peut PAS modifier une règle (RBAC Direction only)
    const adminToggleAttempt = await ctx.request(
      '/api/school/app/automations/rules/auto_absence_parent_notify',
      {
        method: 'PUT',
        token: adminUser.token,
        body: { enabled: false },
      }
    );
    assert.equal(adminToggleAttempt.status, 403);

    // Direction désactive la règle auto_absence_parent_notify
    const dirToggle = await ctx.request<{ enabled: boolean }>(
      '/api/school/app/automations/rules/auto_absence_parent_notify',
      {
        method: 'PUT',
        token: schoolA.token,
        body: { enabled: false },
      }
    );
    assert.equal(dirToggle.status, 200);
    assert.equal(dirToggle.data.enabled, false);

    // Enregistrer absence confirmée pour student2 -> ne doit PAS exécuter la règle désactivée
    await ctx.request('/api/school/app/attendance/batch', {
      method: 'PUT',
      token: schoolA.token,
      body: {
        classId,
        attendanceDate: '2026-10-06',
        entries: [
          {
            studentId: student2Id,
            status: 'absent',
            reason: 'Absence test règle off',
            parentNotifyStatus: 'ready_for_portal',
          },
        ],
      },
    });
    const absExecsAfterDisable = await ctx.request<{ items: Array<unknown> }>(
      '/api/school/app/automations/executions?ruleKey=auto_absence_parent_notify',
      { token: schoolA.token }
    );
    assert.equal(
      absExecsAfterDisable.data.items.length,
      1,
      'Une règle désactivée ne doit pas créer de nouvelle exécution'
    );

    // Tester la reprise contrôlée sur une exécution en échec
    const failedExecId = 'aexec_test_retry_1';
    const payRuleRow = ctx.db
      .prepare(`SELECT id FROM automation_rules WHERE tenant_id = ? AND rule_key = 'auto_payment_receipt_notify'`)
      .get(schoolA.tenantId) as { id: string };
    const nowIso = new Date().toISOString();
    ctx.db
      .prepare(
        `INSERT INTO automation_executions (
          id, tenant_id, rule_id, rule_key, event_id, trigger_event, idempotency_key,
          target_entity_type, target_entity_id, status, requires_validation,
          action_summary, error_message, attempts, max_attempts, loop_depth,
          pending_payload_json, created_at, updated_at
        ) VALUES (?, ?, ?, 'auto_payment_receipt_notify', ?, 'finance.payment_confirmed', ?, 'school_payment', ?, 'echouee', 0, 'Test reprise', 'Erreur réseau temporaire', 1, 3, 0, ?, ?, ?)`
      )
      .run(
        failedExecId,
        schoolA.tenantId,
        payRuleRow.id,
        'evt_retry_test_1',
        `retry_test:${payRes.data.paymentId}`,
        payRes.data.paymentId,
        JSON.stringify({ paymentId: payRes.data.paymentId, receiptId: payRes.data.receiptId }),
        nowIso,
        nowIso
      );

    const retryRes = await ctx.request<{ ok: boolean; status: string; attempts: number }>(
      `/api/school/app/automations/executions/${failedExecId}/retry`,
      { method: 'POST', token: adminUser.token }
    );
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.data.status, 'reussie');
    assert.equal(retryRes.data.attempts, 2);

    // =========================================================================
    // TEST 9 : Isolation multi-tenant stricte
    // =========================================================================
    const wsB = await ctx.request<{ stats: { succeededExecutions: number } }>(
      '/api/school/app/automations/workspace',
      { token: schoolB.token }
    );
    assert.equal(wsB.status, 200);
    assert.equal(wsB.data.stats.succeededExecutions, 0);

    const crossTenantApprove = await ctx.request(
      `/api/school/app/automations/executions/${failedExecId}/retry`,
      { method: 'POST', token: schoolB.token }
    );
    assert.equal(crossTenantApprove.status, 404);

    // =========================================================================
    // TEST 10 : Assistant IA consultatif (503 sans clé + mock avec générateur)
    // =========================================================================
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const aiNoKey = await ctx.request<{ code: string }>(
      '/api/school/app/ai/eduadmin/automation-assist',
      {
        method: 'POST',
        token: schoolA.token,
        body: { mode: 'summary' },
      }
    );
    assert.equal(aiNoKey.status, 503);
    assert.equal(aiNoKey.data.code, 'GEMINI_NOT_CONFIGURED');
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;

    await ctx.close();

    // =========================================================================
    // TEST 11 : Persistance SQLite + Assistant IA mocké (purement consultatif)
    // =========================================================================
    const mockGenerator: EduAdminTextGenerator = async () =>
      JSON.stringify({
        summary: 'Santé nominale : 1 règle désactivée volontairement, aucune erreur bloquante.',
        suggestedMessageTemplate:
          'Bonjour, votre enfant {{student_name}} a été absent le {{attendance_date}}.',
        suggestedRuleIdeas: ['Activer le rappel 48h avant échéance pour les familles volontaires'],
      });

    ctx = await startTestServer(dbPath, mockGenerator);

    const relogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'dir@alamal.test', password: 'Password2026!' },
    });
    assert.equal(relogin.status, 200);

    const wsPersisted = await ctx.request<{
      rules: Array<{ rule_key: string; enabled: boolean }>;
      stats: { succeededExecutions: number };
    }>('/api/school/app/automations/workspace', { token: relogin.data.token });
    assert.equal(wsPersisted.status, 200);
    const absRuleAfterReopen = wsPersisted.data.rules.find(
      (r) => r.rule_key === 'auto_absence_parent_notify'
    );
    assert.equal(
      absRuleAfterReopen?.enabled,
      false,
      'La configuration de règle doit persister après réouverture'
    );
    assert.ok(wsPersisted.data.stats.succeededExecutions >= 6);

    const aiMocked = await ctx.request<{
      summary: string;
      suggestedMessageTemplate: string | null;
      humanControlNotice: string;
    }>('/api/school/app/ai/eduadmin/automation-assist', {
      method: 'POST',
      token: relogin.data.token,
      body: { mode: 'draft_message', ruleKey: 'auto_absence_parent_notify' },
    });
    assert.equal(aiMocked.status, 200);
    assert.match(aiMocked.data.summary, /Santé nominale/);
    assert.ok(aiMocked.data.suggestedMessageTemplate);
    assert.match(aiMocked.data.humanControlNotice, /aucune règle/i);

    console.log('✅ Tous les tests AutomationEngine EduSmart AI ont réussi !');
  } finally {
    await ctx.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('❌ Échec test AutomationEngine :', err);
  process.exit(1);
});
