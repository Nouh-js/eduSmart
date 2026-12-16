import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';

async function startTestServer() {
  const db = createDatabase(':memory:');
  const emailService = new TransactionalEmailService(db);
  const engine = new SaasEngine(db, emailService);
  const app = createExpressApp({ db, emailService, engine });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Bind failed');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function request<T>(
    path: string,
    options: { method?: string; body?: unknown; token?: string } = {}
  ): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const resp = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = (await resp.json().catch(() => ({}))) as T;
    return { status: resp.status, data };
  }

  return {
    db,
    request,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function provisionAndActivateSchool(
  ctx: Awaited<ReturnType<typeof startTestServer>>,
  adminToken: string,
  params: { name: string; contactName: string; email: string; planCode?: string }
) {
  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
  const conv = await ctx.request<{
    schoolId: string;
    tenantId: string;
    activationUrl: string;
  }>('/api/admin/convert', {
    method: 'POST',
    token: adminToken,
    body: {
      institutionName: params.name,
      contactName: params.contactName,
      email: params.email,
      phone: '+212 5 22 00 11 22',
      city: 'Casablanca',
      planCode: params.planCode || 'business',
      billingCadence: 'annuel',
      startDate: today,
      renewalDate: nextYear,
      paymentStatus: 'paye',
    },
  });
  assert.equal(conv.status, 201);
  const rawToken = new URL(conv.data.activationUrl).searchParams.get('token')!;
  const act = await ctx.request<{ activated: boolean }>('/api/auth/activate', {
    method: 'POST',
    body: { token: rawToken, password: 'SecureSchoolPassword2026!' },
  });
  assert.equal(act.status, 200);

  const login = await ctx.request<{
    token: string;
    user: { schoolRole: string };
    school: { tenantId: string };
  }>('/api/auth/school/login', {
    method: 'POST',
    body: { email: params.email, password: 'SecureSchoolPassword2026!' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.schoolRole, 'direction');
  return { token: login.data.token, tenantId: conv.data.tenantId };
}

async function runSchoolMvpTests() {
  console.log('🧪 Démarrage des tests School Dashboard MVP (multi-tenant, RBAC, métier)...');
  const ctx = await startTestServer();
  try {
    // 0. Super Admin setup + provisionner 2 écoles isolées
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: {
        email: 'superadmin@edusmart.ai',
        password: 'SuperSecurePassword2026!',
        fullName: 'Super Admin',
      },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const schoolA = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Lycée Al Khawarizmi',
      contactName: 'Mme Nadia Berrada',
      email: 'direction@khawarizmi.ma',
      planCode: 'business',
    });

    const schoolB = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Collège Averroès',
      contactName: 'M. Tarik Bennani',
      email: 'direction@averroes.ma',
      planCode: 'starter',
    });

    // 1. Vérifier état vide initial réel (zéro faux chiffre)
    const emptyOverview = await ctx.request<{
      kpis: { activeStudents: number; activeClasses: number; totalCollected: number };
    }>('/api/school/app/overview', { token: schoolA.token });
    assert.equal(emptyOverview.status, 200);
    assert.equal(emptyOverview.data.kpis.activeStudents, 0);
    assert.equal(emptyOverview.data.kpis.activeClasses, 0);
    assert.equal(emptyOverview.data.kpis.totalCollected, 0);

    // 2. Paramètres établissement + Années scolaires + Protection année clôturée
    const settingsUpd = await ctx.request<{ city: string; currency: string }>(
      '/api/school/app/settings',
      {
        method: 'PUT',
        token: schoolA.token,
        body: {
          address: '45 Boulevard Anfa',
          city: 'Casablanca',
          currency: 'MAD',
          levels: ['Collège', 'Lycée'],
        },
      }
    );
    assert.equal(settingsUpd.status, 200);
    assert.equal(settingsUpd.data.currency, 'MAD');

    const oldYearRes = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: '2024-2025',
        startDate: '2024-09-01',
        endDate: '2025-06-30',
        activateNow: false,
      },
    });
    assert.equal(oldYearRes.status, 201);
    const archRes = await ctx.request(
      `/api/school/app/academic-years/${oldYearRes.data.id}/archive`,
      { method: 'POST', token: schoolA.token }
    );
    assert.equal(archRes.status, 200);

    const blockedEditArchived = await ctx.request<{ code: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: oldYearRes.data.id,
        name: 'Classe sur année close',
        level: 'Lycée',
        maxCapacity: 25,
      },
    });
    assert.equal(blockedEditArchived.status, 409);
    assert.equal(blockedEditArchived.data.code, 'YEAR_ARCHIVED');

    // Créer année scolaire active avec trimestres
    const activeYear = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: '2025-2026',
        startDate: '2025-09-01',
        endDate: '2026-06-30',
        activateNow: true,
        createDefaultTerms: true,
      },
    });
    assert.equal(activeYear.status, 201);

    // 3. Créer Enseignant, Matière, Classes (une avec capacité 1 pour tester la règle de capacité)
    const tchRes = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Yassine',
        lastName: 'El Amrani',
        email: 'y.elamrani@khawarizmi.ma',
        specialty: 'Mathématiques',
      },
    });
    assert.equal(tchRes.status, 201);

    const subRes = await ctx.request<{ id: string }>('/api/school/app/subjects', {
      method: 'POST',
      token: schoolA.token,
      body: { name: 'Mathématiques', level: 'Lycée' },
    });
    assert.equal(subRes.status, 201);

    const class1 = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: activeYear.data.id,
        name: 'Terminale S1',
        level: 'Lycée',
        maxCapacity: 1,
        homeroomTeacherId: tchRes.data.id,
      },
    });
    assert.equal(class1.status, 201);

    const class2 = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: activeYear.data.id,
        name: 'Première L2',
        level: 'Lycée',
        maxCapacity: 30,
      },
    });
    assert.equal(class2.status, 201);

    // Affecter l'enseignant uniquement à class1
    const assignRes = await ctx.request(`/api/school/app/teachers/${tchRes.data.id}/assignments`, {
      method: 'PUT',
      token: schoolA.token,
      body: {
        assignments: [
          { classId: class1.data.id, subjectId: subRes.data.id, isHomeroom: true },
        ],
      },
    });
    assert.equal(assignRes.status, 200);

    // 4. Créer 2 élèves et tester inscriptions (anti-doublon + capacité maximale)
    const stu1 = await ctx.request<{ id: string; studentCode: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Lina',
        lastName: 'Chraibi',
        birthDate: '2008-04-12',
        guardian: {
          fullName: 'Samira Chraibi',
          relationship: 'Mère',
          phone: '+212 6 61 10 20 30',
          email: 's.chraibi@parent.ma',
        },
        initialEnrollment: {
          academicYearId: activeYear.data.id,
          classId: class1.data.id,
          status: 'confirmee',
        },
      },
    });
    assert.equal(stu1.status, 201);

    // Anti-doublon inscription sur la même année scolaire
    const dupEnroll = await ctx.request<{ code: string }>('/api/school/app/enrollments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        studentId: stu1.data.id,
        academicYearId: activeYear.data.id,
        classId: class2.data.id,
        enrollmentType: 'new',
        status: 'confirmee',
      },
    });
    assert.equal(dupEnroll.status, 409);
    assert.equal(dupEnroll.data.code, 'DUPLICATE_ENROLLMENT');

    const stu2 = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: { firstName: 'Omar', lastName: 'Kabbaj' },
    });
    assert.equal(stu2.status, 201);

    // Capacité max de class1 = 1 déjà atteinte -> doit refuser stu2 en confirmée
    const capBlocked = await ctx.request<{ code: string }>('/api/school/app/enrollments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        studentId: stu2.data.id,
        academicYearId: activeYear.data.id,
        classId: class1.data.id,
        enrollmentType: 'new',
        status: 'confirmee',
      },
    });
    assert.equal(capBlocked.status, 409);
    assert.equal(capBlocked.data.code, 'CLASS_CAPACITY_REACHED');

    // Inscrire stu2 dans class2 (non assignée au professeur Yassine)
    const enroll2 = await ctx.request<{ id: string }>('/api/school/app/enrollments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        studentId: stu2.data.id,
        academicYearId: activeYear.data.id,
        classId: class2.data.id,
        enrollmentType: 'new',
        status: 'confirmee',
      },
    });
    assert.equal(enroll2.status, 201);

    // 5. Inviter l'enseignant -> Activer via lien sécurisé -> Vérifier RBAC strict
    const inviteTch = await ctx.request<{
      schoolUserId: string;
      activationUrl: string;
    }>('/api/school/app/users/invite', {
      method: 'POST',
      token: schoolA.token,
      body: {
        fullName: 'Yassine El Amrani',
        email: 'y.elamrani@khawarizmi.ma',
        schoolRole: 'enseignant',
        teacherId: tchRes.data.id,
      },
    });
    assert.equal(inviteTch.status, 201);
    const tchInviteToken = new URL(inviteTch.data.activationUrl).searchParams.get('token')!;

    const tchAct = await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: tchInviteToken, password: 'TeacherPassword2026!' },
    });
    assert.equal(tchAct.status, 200);

    const tchLogin = await ctx.request<{
      token: string;
      user: { schoolRole: string; teacherId: string };
    }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'y.elamrani@khawarizmi.ma', password: 'TeacherPassword2026!' },
    });
    assert.equal(tchLogin.status, 200);
    assert.equal(tchLogin.data.user.schoolRole, 'enseignant');
    assert.equal(tchLogin.data.user.teacherId, tchRes.data.id);
    const tchToken = tchLogin.data.token;

    // L'enseignant ne voit QUE class1 et Lina (pas class2 ni Omar)
    const tchClasses = await ctx.request<{ items: Array<{ id: string }> }>(
      '/api/school/app/classes',
      { token: tchToken }
    );
    assert.equal(tchClasses.status, 200);
    assert.equal(tchClasses.data.items.length, 1);
    assert.equal(tchClasses.data.items[0].id, class1.data.id);

    const tchStudents = await ctx.request<{ items: Array<{ id: string }> }>(
      '/api/school/app/students',
      { token: tchToken }
    );
    assert.equal(tchStudents.status, 200);
    assert.equal(tchStudents.data.items.length, 1);
    assert.equal(tchStudents.data.items[0].id, stu1.data.id);

    // Accès refusé à une classe non assignée, aux paiements et aux paramètres
    const forbiddenClass = await ctx.request(
      `/api/school/app/attendance?classId=${class2.data.id}&date=2025-10-10`,
      { token: tchToken }
    );
    assert.equal(forbiddenClass.status, 403);

    const forbiddenTuition = await ctx.request('/api/school/app/tuition/charges', {
      token: tchToken,
    });
    assert.equal(forbiddenTuition.status, 403);

    const forbiddenSettings = await ctx.request('/api/school/app/settings', {
      method: 'PUT',
      token: tchToken,
      body: { name: 'Piratage' },
    });
    assert.equal(forbiddenSettings.status, 403);

    // 6. Saisir absence puis corriger -> vérifier historique
    const todayIso = new Date().toISOString().slice(0, 10);
    const attSave1 = await ctx.request('/api/school/app/attendance/batch', {
      method: 'PUT',
      token: tchToken,
      body: {
        classId: class1.data.id,
        attendanceDate: todayIso,
        entries: [{ studentId: stu1.data.id, status: 'absent', reason: 'Non signalé', justified: false }],
      },
    });
    assert.equal(attSave1.status, 200);

    const attSave2 = await ctx.request('/api/school/app/attendance/batch', {
      method: 'PUT',
      token: tchToken,
      body: {
        classId: class1.data.id,
        attendanceDate: todayIso,
        entries: [{ studentId: stu1.data.id, status: 'late', reason: 'Certificat transport', justified: true }],
      },
    });
    assert.equal(attSave2.status, 200);

    const attSheet = await ctx.request<{
      entries: Array<{ status: string; history: unknown[] }>;
    }>(`/api/school/app/attendance?classId=${class1.data.id}&date=${todayIso}`, {
      token: tchToken,
    });
    assert.equal(attSheet.status, 200);
    assert.equal(attSheet.data.entries[0].status, 'late');
    assert.equal(attSheet.data.entries[0].history.length, 2);

    // 7. Frais de scolarité + Paiement partiel + Reçu + KPI Direction
    const feeTypeRes = await ctx.request<{ id: string }>('/api/school/app/tuition/fee-types', {
      method: 'POST',
      token: schoolA.token,
      body: { name: 'Scolarité Trimestre 1', category: 'mensualite', defaultAmount: 3000 },
    });
    assert.equal(feeTypeRes.status, 201);

    const chargeRes = await ctx.request<{ createdIds: string[] }>('/api/school/app/tuition/charges', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: activeYear.data.id,
        studentId: stu1.data.id,
        feeTypeId: feeTypeRes.data.id,
        label: 'Scolarité Trimestre 1',
        dueDate: todayIso,
        baseAmount: 3000,
        discountAmount: 500,
      },
    });
    assert.equal(chargeRes.status, 201);
    const chargeId = chargeRes.data.createdIds[0];

    const payRes = await ctx.request<{
      paymentId: string;
      receiptNumber: string;
      remainingBalance: number;
      chargeStatus: string;
    }>('/api/school/app/tuition/payments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        chargeId,
        amount: 1000,
        paymentMethod: 'virement',
        reference: 'VIR-2025-88',
      },
    });
    assert.equal(payRes.status, 201);
    assert.ok(payRes.data.receiptNumber.startsWith('EDU-REC-'));
    assert.equal(payRes.data.remainingBalance, 1500);
    assert.equal(payRes.data.chargeStatus, 'partial');

    const overviewAfter = await ctx.request<{
      kpis: { activeStudents: number; totalCollected: number; unpaidBalance: number; todayLate: number };
    }>('/api/school/app/overview', { token: schoolA.token });
    assert.equal(overviewAfter.status, 200);
    assert.equal(overviewAfter.data.kpis.activeStudents, 2);
    assert.equal(overviewAfter.data.kpis.totalCollected, 1000);
    assert.equal(overviewAfter.data.kpis.unpaidBalance, 1500);
    assert.equal(overviewAfter.data.kpis.todayLate, 1);

    // 8. Isolation stricte entre École A et École B (Collège Averroès)
    const schoolBStudents = await ctx.request<{ items: unknown[] }>('/api/school/app/students', {
      token: schoolB.token,
    });
    assert.equal(schoolBStudents.status, 200);
    assert.equal(schoolBStudents.data.items.length, 0);

    const schoolBCrossRead = await ctx.request(`/api/school/app/students/${stu1.data.id}`, {
      token: schoolB.token,
    });
    assert.equal(schoolBCrossRead.status, 404);

    const schoolBCrossReceipt = await ctx.request(
      `/api/school/app/tuition/receipts/${payRes.data.paymentId}`,
      { token: schoolB.token }
    );
    assert.equal(schoolBCrossReceipt.status, 404);

    // 9. Désactivation d'un utilisateur école bloque immédiatement son accès
    const deactRes = await ctx.request(`/api/school/app/users/${inviteTch.data.schoolUserId}`, {
      method: 'PATCH',
      token: schoolA.token,
      body: { status: 'inactive' },
    });
    assert.equal(deactRes.status, 200);

    const tchRelogin = await ctx.request<{ code: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'y.elamrani@khawarizmi.ma', password: 'TeacherPassword2026!' },
    });
    assert.equal(tchRelogin.status, 403);
    assert.equal(tchRelogin.data.code, 'ACCOUNT_SUSPENDED');

    console.log('✅ Tous les tests E2E School Dashboard MVP (isolation, RBAC, métier, persistance) ont réussi !');
  } finally {
    await ctx.close();
  }
}

runSchoolMvpTests().catch((err) => {
  console.error('❌ Échec test School MVP:', err);
  process.exit(1);
});
