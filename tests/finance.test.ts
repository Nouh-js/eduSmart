import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';

async function startTestServer() {
  const db = createDatabase(':memory:');
  const emailService = new TransactionalEmailService(db, async () => {
    // Transport factice en mémoire pour vérifier l'envoi réel des relances email
  });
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
  ): Promise<{
    status: number;
    data: T;
    contentType: string | null;
    rawText?: string;
  }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const resp = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const contentType = resp.headers.get('content-type');
    if (contentType && contentType.includes('text/csv')) {
      const rawText = await resp.text();
      return { status: resp.status, data: {} as T, contentType, rawText };
    }
    const data = (await resp.json().catch(() => ({}))) as T;
    return { status: resp.status, data, contentType };
  }

  return {
    db,
    request,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function provisionSchool(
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
        phone: '+212 5 22 44 55 66',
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

async function inviteAndLoginUser(
  ctx: Awaited<ReturnType<typeof startTestServer>>,
  dirToken: string,
  payload: {
    fullName: string;
    email: string;
    schoolRole: 'administration' | 'enseignant' | 'parent';
    studentIds?: string[];
  }
) {
  const inv = await ctx.request<{ activationUrl: string; schoolUserId: string; userId: string }>(
    '/api/school/app/users/invite',
    {
      method: 'POST',
      token: dirToken,
      body: payload,
    }
  );
  assert.equal(inv.status, 201);
  const rawToken = new URL(inv.data.activationUrl).searchParams.get('token')!;
  const act = await ctx.request('/api/auth/activate', {
    method: 'POST',
    body: { token: rawToken, password: 'UserPass2026!' },
  });
  assert.equal(act.status, 200);
  const login = await ctx.request<{ token: string; user: { id: string } }>('/api/auth/school/login', {
    method: 'POST',
    body: { email: payload.email, password: 'UserPass2026!' },
  });
  assert.equal(login.status, 200);
  return { token: login.data.token, userId: login.data.user.id };
}

async function run() {
  console.log('🧪 Démarrage des tests Gestion financière enrichie EduSmart AI...');
  const ctx = await startTestServer();

  try {
    // 1. Provisionner Super Admin + 2 écoles isolées
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: { email: 'root@edusmart.test', password: 'SuperPassword123!', fullName: 'Super Admin' },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const schoolA = await provisionSchool(ctx, adminToken, {
      name: 'Lycée Lumière',
      email: 'dir@lumiere.test',
    });
    const schoolB = await provisionSchool(ctx, adminToken, {
      name: 'Collège Étoile',
      email: 'dir@etoile.test',
    });

    // 2. Créer année scolaire, classe, élève + responsable légal avec email dans École A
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
        name: '6ème A',
        level: 'Collège',
        maxCapacity: 30,
      },
    });
    assert.equal(clsRes.status, 201);
    const classId = clsRes.data.id;

    const stu1 = await ctx.request<{ id: string; studentCode: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Yasmine',
        lastName: 'Bennani',
        gender: 'F',
        guardian: {
          fullName: 'Nadia Bennani',
          relationship: 'Mère',
          phone: '+212 6 11 22 33 44',
          email: 'nadia.bennani@parent.test',
        },
        initialEnrollment: {
          academicYearId: yearId,
          classId,
          status: 'confirmee',
        },
      },
    });
    assert.equal(stu1.status, 201);

    const stu2 = await ctx.request<{ id: string; studentCode: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Tazi',
        lastName: '=CMD|calc',
        gender: 'M',
        guardian: {
          fullName: 'Omar Tazi',
          relationship: 'Père',
          phone: '+212 6 55 66 77 88',
          email: 'omar.tazi@parent.test',
        },
        initialEnrollment: {
          academicYearId: yearId,
          classId,
          status: 'confirmee',
        },
      },
    });
    assert.equal(stu2.status, 201);

    // Inviter un compte Administration, un Enseignant et un Parent
    const adminStaff = await inviteAndLoginUser(ctx, schoolA.token, {
      fullName: 'Comptable Admin',
      email: 'compta@lumiere.test',
      schoolRole: 'administration',
    });
    const teacherUser = await inviteAndLoginUser(ctx, schoolA.token, {
      fullName: 'Professeur Math',
      email: 'prof@lumiere.test',
      schoolRole: 'enseignant',
    });
    const parentUser = await inviteAndLoginUser(ctx, schoolA.token, {
      fullName: 'Nadia Bennani',
      email: 'nadia.bennani@parent.test',
      schoolRole: 'parent',
      studentIds: [stu1.data.id],
    });

    // Vérifier RBAC strict sur routes financières
    const teacherDenied = await ctx.request('/api/school/app/finance/dashboard', {
      token: teacherUser.token,
    });
    assert.equal(teacherDenied.status, 403);

    const parentDenied = await ctx.request('/api/school/app/finance/dashboard', {
      token: parentUser.token,
    });
    assert.equal(parentDenied.status, 403);

    // 3. Tester les 8 catégories de frais + modification + désactivation
    const categories = [
      'inscription',
      'reinscription',
      'mensualite',
      'transport',
      'cantine',
      'activites',
      'fournitures',
      'autre',
    ] as const;

    const feeIds: Record<string, string> = {};
    for (const cat of categories) {
      const fRes = await ctx.request<{ id: string }>('/api/school/app/tuition/fee-types', {
        method: 'POST',
        token: schoolA.token,
        body: {
          name: `Frais ${cat}`,
          category: cat,
          defaultAmount: 1000,
          periodicity: cat === 'mensualite' ? 'mensuel' : 'unique',
          targetLevel: 'Collège',
          targetClassId: classId,
          description: `Description ${cat}`,
        },
      });
      assert.equal(fRes.status, 201, `Catégorie ${cat} doit être acceptée`);
      feeIds[cat] = fRes.data.id;
    }

    const editFee = await ctx.request('/api/school/app/finance/fee-types/' + feeIds.cantine, {
      method: 'PATCH',
      token: schoolA.token,
      body: {
        name: 'Cantine Bio',
        defaultAmount: 450,
        enabled: false,
      },
    });
    assert.equal(editFee.status, 200);

    const feesList = await ctx.request<{ items: Array<{ id: string; name: string; enabled: number; target_class_name: string }> }>(
      '/api/school/app/finance/fee-types',
      { token: schoolA.token }
    );
    assert.equal(feesList.status, 200);
    const cantine = feesList.data.items.find((f) => f.id === feeIds.cantine)!;
    assert.equal(cantine.name, 'Cantine Bio');
    assert.equal(cantine.enabled, 0);
    assert.equal(cantine.target_class_name, '6ème A');

    // 4. Paramètres financiers : Administration lecture OK, écriture 403; Direction OK + sync devise
    const adminReadSettings = await ctx.request('/api/school/app/finance/settings', {
      token: adminStaff.token,
    });
    assert.equal(adminReadSettings.status, 200);

    const adminWriteDenied = await ctx.request('/api/school/app/finance/settings', {
      method: 'PUT',
      token: adminStaff.token,
      body: { receiptPrefix: 'HACK' },
    });
    assert.equal(adminWriteDenied.status, 403);

    const dirUpdateSettings = await ctx.request<{ currency: string; receiptPrefix: string; allowPartialPayments: boolean }>(
      '/api/school/app/finance/settings',
      {
        method: 'PUT',
        token: schoolA.token,
        body: {
          currency: 'EUR',
          receiptPrefix: 'QUIT',
          allowPartialPayments: false,
          graceDaysBeforeOverdue: 0,
        },
      }
    );
    assert.equal(dirUpdateSettings.status, 200);
    assert.equal(dirUpdateSettings.data.currency, 'EUR');
    assert.equal(dirUpdateSettings.data.receiptPrefix, 'QUIT');

    // Vérifier synchronisation avec /school/app/settings
    const schoolSettings = await ctx.request<{ currency: string }>('/api/school/app/settings', {
      token: schoolA.token,
    });
    assert.equal(schoolSettings.data.currency, 'EUR');

    // 5. Générateur automatique d'échéancier mensuel (3 mois passés pour tester les retards + anti-doublon)
    const sched1 = await ctx.request<{ createdCount: number; skippedDuplicatesCount: number; createdIds: string[] }>(
      '/api/school/app/finance/charges/generate-schedule',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          academicYearId: yearId,
          targetMode: 'class',
          classId,
          feeTypeId: feeIds.mensualite,
          labelPrefix: 'Scolarité',
          startMonth: '2025-01',
          monthsCount: 3,
          dueDay: 5,
          baseAmount: 1000,
          discountAmount: 100,
          discountReason: 'Bourse excellence',
        },
      }
    );
    assert.equal(sched1.status, 201);
    assert.equal(sched1.data.createdCount, 6); // 2 élèves x 3 mois
    assert.equal(sched1.data.skippedDuplicatesCount, 0);

    // Rejouer exactement le même échéancier : 0 créé, 6 doublons ignorés !
    const schedDup = await ctx.request<{ createdCount: number; skippedDuplicatesCount: number }>(
      '/api/school/app/finance/charges/generate-schedule',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          academicYearId: yearId,
          targetMode: 'class',
          classId,
          feeTypeId: feeIds.mensualite,
          labelPrefix: 'Scolarité',
          startMonth: '2025-01',
          monthsCount: 3,
          dueDay: 5,
          baseAmount: 1000,
        },
      }
    );
    assert.equal(schedDup.status, 201);
    assert.equal(schedDup.data.createdCount, 0);
    assert.equal(schedDup.data.skippedDuplicatesCount, 6);

    // 6. Test paiement partiel bloqué tant que allowPartialPayments=false
    const chargesRes = await ctx.request<{
      charges: Array<{ id: string; student_id: string; computed_status: string; remaining_amount: number }>;
    }>('/api/school/app/finance/charges?academicYearId=' + yearId, { token: schoolA.token });
    assert.equal(chargesRes.status, 200);
    const stu1Charges = chargesRes.data.charges.filter((c) => c.student_id === stu1.data.id);
    assert.equal(stu1Charges.length, 3);
    assert.equal(stu1Charges[0].computed_status, 'overdue');
    assert.equal(stu1Charges[0].remaining_amount, 900);

    const partialBlocked = await ctx.request('/api/school/app/tuition/payments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        chargeId: stu1Charges[0].id,
        amount: 300,
        paymentMethod: 'especes',
      },
    });
    assert.equal(partialBlocked.status, 400);

    // Réactiver les paiements partiels puis encaisser 400 EUR -> vérifier préfixe QUIT
    await ctx.request('/api/school/app/finance/settings', {
      method: 'PUT',
      token: schoolA.token,
      body: { allowPartialPayments: true },
    });

    const partialOk = await ctx.request<{ receiptNumber: string; chargeStatus: string; remainingBalance: number }>(
      '/api/school/app/tuition/payments',
      {
        method: 'POST',
        token: adminStaff.token,
        body: {
          chargeId: stu1Charges[0].id,
          amount: 400,
          paymentMethod: 'virement',
          reference: 'VIR-9988',
        },
      }
    );
    assert.equal(partialOk.status, 201);
    assert.ok(partialOk.data.receiptNumber.startsWith('EDU-QUIT-'));
    assert.equal(partialOk.data.chargeStatus, 'partial');
    assert.equal(partialOk.data.remainingBalance, 500);

    // 7. Report d'échéance & historique
    const futureDate = '2029-05-15';
    const postpone = await ctx.request<{ ok: boolean }>('/api/school/app/finance/charges/' + stu1Charges[1].id, {
      method: 'PATCH',
      token: schoolA.token,
      body: {
        dueDate: futureDate,
        postponedReason: 'Accord exceptionnel direction',
        discountAmount: 200,
        discountReason: 'Ajustement fratrie',
      },
    });
    assert.equal(postpone.status, 200);

    const hist = await ctx.request<{ items: Array<{ action: string }> }>(
      `/api/school/app/finance/charges/${stu1Charges[1].id}/history`,
      { token: schoolA.token }
    );
    assert.equal(hist.status, 200);
    assert.ok(hist.data.items.some((i) => i.action === 'postponed'));
    assert.ok(hist.data.items.some((i) => i.action === 'discount_updated'));

    // Vérifier que l'échéance reportée à 2029 passe en computed_status = 'upcoming'
    const stu1ChargesAfter = await ctx.request<{
      charges: Array<{ id: string; computed_status: string; remaining_amount: number }>;
    }>(`/api/school/app/finance/charges?studentId=${stu1.data.id}`, { token: schoolA.token });
    const shifted = stu1ChargesAfter.data.charges.find((c) => c.id === stu1Charges[1].id)!;
    assert.equal(shifted.computed_status, 'upcoming');
    assert.equal(shifted.remaining_amount, 800);

    // 8. Tableau de bord financier (8 KPI + 5 visualisations)
    const dash = await ctx.request<{
      kpis: { totalBilled: number; totalCollected: number; totalUnpaid: number; debtorStudentsCount: number; collectionRate: number };
      categoryBreakdown: Array<{ category: string }>;
      unpaidByClass: Array<{ className: string }>;
      paymentMethodBreakdown: Array<{ method: string }>;
    }>('/api/school/app/finance/dashboard?academicYearId=' + yearId, { token: schoolA.token });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.kpis.totalCollected, 400);
    assert.equal(dash.data.kpis.debtorStudentsCount, 2);
    assert.ok(dash.data.categoryBreakdown.length >= 1);
    assert.equal(dash.data.unpaidByClass[0].className, '6ème A');
    assert.equal(dash.data.paymentMethodBreakdown[0].method, 'virement');

    // 9. Relances en masse (email + notification Portail Parents)
    const remRes = await ctx.request<{
      sentCount: number;
      reminders: Array<{ studentId: string; notifiedParentUsers: number; status: string }>;
    }>('/api/school/app/finance/reminders', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        studentIds: [stu1.data.id, stu2.data.id],
        channel: 'email',
      },
    });
    assert.equal(remRes.status, 201);
    assert.equal(remRes.data.sentCount, 2);
    const remStu1 = remRes.data.reminders.find((r) => r.studentId === stu1.data.id)!;
    assert.equal(remStu1.notifiedParentUsers, 1);
    assert.equal(remStu1.status, 'sent');

    // Vérifier les notifications dans le portail parent (reçu automatique + relance)
    const parentNotifs = ctx.db
      .prepare(`SELECT * FROM communication_notifications WHERE recipient_user_id = ?`)
      .all(parentUser.userId) as Array<{ target_page: string; title: string }>;
    assert.equal(parentNotifs.length, 2);
    assert.ok(parentNotifs.every((n) => n.target_page === 'parent_finance'));
    assert.ok(parentNotifs.some((n) => /Reçu/i.test(n.title)));
    assert.ok(parentNotifs.some((n) => /Rappel|scolarité/i.test(n.title)));

    // Vérifier l'historique des relances
    const remHistory = await ctx.request<{ items: unknown[] }>('/api/school/app/finance/reminders', {
      token: schoolA.token,
    });
    assert.equal(remHistory.status, 200);
    assert.equal(remHistory.data.items.length, 2);

    // 10. Attestation financière annuelle élève & Export CSV anti-injection
    const stmt = await ctx.request<{
      totals: { totalPaid: number; totalBilled: number; totalRemaining: number };
      payments: Array<{ receipt_number: string }>;
    }>(`/api/school/app/finance/students/${stu1.data.id}/statement?academicYearId=${yearId}`, {
      token: schoolA.token,
    });
    assert.equal(stmt.status, 200);
    assert.equal(stmt.data.totals.totalPaid, 400);
    assert.equal(stmt.data.payments.length, 1);

    const csvRes = await ctx.request('/api/school/app/finance/reports/export.csv?type=charges', {
      token: schoolA.token,
    });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.rawText!.includes(`"'=CMD|calc Tazi"`), 'Neutralisation CSV des formules requise');

    // 11. Isolation multi-tenant stricte (École B ne voit rien d'École A)
    const schoolBCharges = await ctx.request<{ charges: unknown[] }>(
      '/api/school/app/finance/charges',
      { token: schoolB.token }
    );
    assert.equal(schoolBCharges.status, 200);
    assert.equal(schoolBCharges.data.charges.length, 0);

    const crossTenantStmt = await ctx.request(
      `/api/school/app/finance/students/${stu1.data.id}/statement`,
      { token: schoolB.token }
    );
    assert.equal(crossTenantStmt.status, 404);

    const crossTenantPatch = await ctx.request(
      `/api/school/app/finance/charges/${stu1Charges[0].id}`,
      {
        method: 'PATCH',
        token: schoolB.token,
        body: { notes: 'Intrusion' },
      }
    );
    assert.equal(crossTenantPatch.status, 404);

    console.log('✅ Tous les tests Gestion financière enrichie EduSmart AI ont réussi !');
  } finally {
    await ctx.close();
  }
}

run().catch((err) => {
  console.error('❌ Échec des tests finance :', err);
  process.exit(1);
});
