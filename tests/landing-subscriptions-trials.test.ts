import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';
import { addCalendarMonthsIso, computeCyclePricing } from '../server/saasCatalog.ts';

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

async function run() {
  console.log('🧪 Tests — Landing Page, Cycles 3 paliers, Essais gratuits & Snapshots MAD');

  // 1. Calculs calendaires exacts et tarification 3 cycles (mensuel, trimestriel, annuel)
  assert.equal(addCalendarMonthsIso('2025-01-31', 1), '2025-02-28');
  assert.equal(addCalendarMonthsIso('2024-01-31', 1), '2024-02-29');
  assert.equal(addCalendarMonthsIso('2026-01-31', 3), '2026-04-30');
  assert.equal(addCalendarMonthsIso('2024-02-29', 12), '2025-02-28');
  assert.equal(addCalendarMonthsIso('2026-10-15', 3), '2027-01-15');

  const businessSample = {
    isCustomQuote: false,
    monthlyPriceMad: 4900,
    quarterlyMonthlyPriceMad: 4500,
    annualMonthlyPriceMad: 3900,
  };
  const mPrice = computeCyclePricing(businessSample, 'mensuel');
  assert.equal(mPrice.cycleMonths, 1);
  assert.equal(mPrice.unitMonthlyMad, 4900);
  assert.equal(mPrice.totalCycleMad, 4900);
  assert.equal(mPrice.savingsMad, 0);
  assert.equal(mPrice.discountPercent, 0);

  const qPrice = computeCyclePricing(businessSample, 'trimestriel');
  assert.equal(qPrice.cycleMonths, 3);
  assert.equal(qPrice.unitMonthlyMad, 4500);
  assert.equal(qPrice.totalCycleMad, 13500);
  assert.equal(qPrice.savingsMad, 1200);
  assert.equal(qPrice.discountPercent, 8);

  const aPrice = computeCyclePricing(businessSample, 'annuel');
  assert.equal(aPrice.cycleMonths, 12);
  assert.equal(aPrice.unitMonthlyMad, 3900);
  assert.equal(aPrice.totalCycleMad, 46800);
  assert.equal(aPrice.savingsMad, 12000);
  assert.equal(aPrice.discountPercent, 20);

  const customPrice = computeCyclePricing(
    { isCustomQuote: true, monthlyPriceMad: 0, quarterlyMonthlyPriceMad: 0, annualMonthlyPriceMad: 0 },
    'trimestriel'
  );
  assert.equal(customPrice.totalCycleMad, 0);
  assert.equal(customPrice.discountPercent, 0);

  const ctx = await startTestServer();
  try {
    // 2. Anti-spam honeypot & privacyAccepted === false sur les 3 endpoints publics
    const spamProspect = await ctx.request<{ code: string }>('/api/public/prospects', {
      method: 'POST',
      body: {
        fullName: 'Bot Spam',
        email: 'bot@spam.test',
        institutionName: 'Fake School',
        institutionType: 'primaire_college_lycee',
        studentRange: '100-300',
        sourceSection: 'footer',
        websiteHp: 'https://spam.example',
      },
    });
    assert.equal(spamProspect.status, 400);
    assert.equal(spamProspect.data.code, 'SPAM_DETECTED');

    const noPrivacyProspect = await ctx.request<{ code: string }>('/api/public/prospects', {
      method: 'POST',
      body: {
        fullName: 'Nadia Benali',
        email: 'nadia@ecole.test',
        institutionName: 'École Nadia',
        institutionType: 'primaire_college_lycee',
        studentRange: '100-300',
        sourceSection: 'footer',
        privacyAccepted: false,
      },
    });
    assert.equal(noPrivacyProspect.status, 400);
    assert.equal(noPrivacyProspect.data.code, 'PRIVACY_REQUIRED');

    const spamDemo = await ctx.request<{ code: string }>('/api/public/demo-requests', {
      method: 'POST',
      body: {
        fullName: 'Bot Demo',
        roleTitle: 'Directeur',
        email: 'botdemo@spam.test',
        phone: '+212 6 00 00 00 01',
        institutionName: 'Bot School',
        institutionType: 'primaire_college_lycee',
        studentRange: '100-300',
        priorityModules: [],
        preferredSlot: 'Matin',
        websiteHp: 'filled',
      },
    });
    assert.equal(spamDemo.status, 400);
    assert.equal(spamDemo.data.code, 'SPAM_DETECTED');

    const noPrivacySub = await ctx.request<{ code: string }>('/api/public/subscription-requests', {
      method: 'POST',
      body: {
        planId: 'business',
        billingCadence: 'trimestriel',
        fullName: 'Omar Chraibi',
        roleTitle: 'Directeur',
        email: 'omar@lycee.test',
        phone: '+212 6 61 22 33 44',
        institutionName: 'Lycée Omar',
        institutionType: 'primaire_college_lycee',
        estimatedStudents: 400,
        billingCountry: 'Maroc',
        privacyAccepted: false,
      },
    });
    assert.equal(noPrivacySub.status, 400);
    assert.equal(noPrivacySub.data.code, 'PRIVACY_REQUIRED');

    // Super Admin claim
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: {
        email: 'admin-trials@edusmart.ai',
        password: 'SuperPassword2026!',
        fullName: 'Super Admin',
      },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    // 3. Immutabilité du snapshot tarifaire lors d'une demande trimestrielle
    const subReqRes = await ctx.request<{
      id: string;
      referenceCode: string;
      billingCadence: string;
      billingCycleMonths: number;
      quotedUnitMonthlyMad: number;
      quotedTotalMad: number;
    }>('/api/public/subscription-requests', {
      method: 'POST',
      body: {
        planId: 'business',
        billingCadence: 'trimestriel',
        fullName: 'Salma Idrissi',
        roleTitle: 'Directrice',
        email: 'salma@atlas-ecole.test',
        phone: '+212 6 61 11 22 33',
        city: 'Casablanca',
        institutionName: 'Groupe Scolaire Atlas',
        institutionType: 'primaire_college_lycee',
        organizationStructure: 'groupe_scolaire',
        estimatedStudents: 650,
        campusCount: 2,
        billingCountry: 'Maroc',
        privacyAccepted: true,
      },
    });
    assert.equal(subReqRes.status, 201);
    assert.equal(subReqRes.data.billingCadence, 'trimestriel');
    assert.equal(subReqRes.data.billingCycleMonths, 3);
    assert.equal(subReqRes.data.quotedUnitMonthlyMad, 4500);
    assert.equal(subReqRes.data.quotedTotalMad, 13500);

    // Modification du tarif trimestriel du plan Business par le Super Admin
    const updatePlanRes = await ctx.request('/api/admin/plans/business', {
      method: 'PATCH',
      token: adminToken,
      body: {
        monthlyPriceMad: 5200,
        quarterlyMonthlyPriceMad: 4800,
        annualMonthlyPriceMad: 4200,
      },
    });
    assert.equal(updatePlanRes.status, 200);

    // Le snapshot de la demande déjà enregistrée reste inchangé à 13 500 MAD
    const savedReqRow = ctx.db
      .prepare(
        `SELECT quoted_unit_monthly_mad, quoted_total_mad, billing_cycle_months, campus_count
         FROM subscription_requests WHERE id = ?`
      )
      .get(subReqRes.data.id) as {
      quoted_unit_monthly_mad: number;
      quoted_total_mad: number;
      billing_cycle_months: number;
      campus_count: number;
    };
    assert.equal(savedReqRow.quoted_unit_monthly_mad, 4500);
    assert.equal(savedReqRow.quoted_total_mad, 13500);
    assert.equal(savedReqRow.billing_cycle_months, 3);
    assert.equal(savedReqRow.campus_count, 2);

    // 4. Flux Démo -> Approbation Essai gratuit 14j -> Activation -> Décompte -> Expiration -> Données conservées
    const demoRes = await ctx.request<{ id: string; referenceCode: string }>(
      '/api/public/demo-requests',
      {
        method: 'POST',
        body: {
          fullName: 'Youssef Berrada',
          roleTitle: 'Directeur Pédagogique',
          email: 'youssef@horizon-lycee.test',
          phone: '+212 6 62 33 44 55',
          city: 'Marrakech',
          institutionName: 'Lycée Horizon',
          institutionType: 'primaire_college_lycee',
          organizationStructure: 'etablissement_unique',
          studentRange: '300-600',
          campusCount: 1,
          desiredPlan: 'starter',
          priorityModules: ['students_management', 'payments_management'],
          preferredSlot: 'Après-midi',
          preferredDate: '2026-12-22',
          privacyAccepted: true,
        },
      }
    );
    assert.equal(demoRes.status, 201);

    const trialRes = await ctx.request<{
      schoolId: string;
      tenantId: string;
      subscriptionId: string;
      activationUrl: string;
      trialDays: number;
      expirationDate: string;
    }>(`/api/admin/demo-requests/${demoRes.data.id}/approve-trial`, {
      method: 'POST',
      token: adminToken,
      body: {
        planCode: 'starter',
        trialDays: 14,
        meetingNotes: 'Démo validée, essai 14j accordé.',
      },
    });
    assert.equal(trialRes.status, 201);
    assert.equal(trialRes.data.trialDays, 14);
    assert.ok(trialRes.data.activationUrl.includes('/activate?token='));

    const rawToken = new URL(trialRes.data.activationUrl).searchParams.get('token')!;
    const actRes = await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: rawToken, password: 'TrialPassword2026!' },
    });
    assert.equal(actRes.status, 200);

    const loginRes = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'youssef@horizon-lycee.test', password: 'TrialPassword2026!' },
    });
    assert.equal(loginRes.status, 200);
    const dirToken = loginRes.data.token;

    const meTrial = await ctx.request<{
      accessAllowed: boolean;
      subscription: {
        status: string;
        trialDaysTotal: number;
        trialDaysRemaining: number;
        planCode: string;
      };
      allowedFeatures: string[];
    }>('/api/school/me', { token: dirToken });
    assert.equal(meTrial.status, 200);
    assert.equal(meTrial.data.accessAllowed, true);
    assert.equal(meTrial.data.subscription.status, 'essai_gratuit');
    assert.equal(meTrial.data.subscription.trialDaysTotal, 14);
    assert.ok(meTrial.data.subscription.trialDaysRemaining >= 13 && meTrial.data.subscription.trialDaysRemaining <= 15);
    // Starter ne donne pas accès à pedagogical_management
    assert.ok(!meTrial.data.allowedFeatures.includes('pedagogical_management'));

    // Création de données métier pendant l'essai (année, classe, élève)
    const yearRes = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
      method: 'POST',
      token: dirToken,
      body: {
        name: '2026-2027',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        activateNow: true,
        createDefaultTerms: true,
      },
    });
    assert.equal(yearRes.status, 201);

    const classRes = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: dirToken,
      body: {
        academicYearId: yearRes.data.id,
        name: 'Tronc Commun A',
        level: 'Lycée',
        maxCapacity: 30,
      },
    });
    assert.equal(classRes.status, 201);

    const studentRes = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: dirToken,
      body: {
        firstName: 'Ines',
        lastName: 'Fassi',
        initialEnrollment: {
          academicYearId: yearRes.data.id,
          classId: classRes.data.id,
          status: 'confirmee',
        },
      },
    });
    assert.equal(studentRes.status, 201);

    // Inviter un utilisateur administration pour vérifier le RBAC sur la demande d'abonnement
    const inviteStaff = await ctx.request<{ activationUrl: string }>(
      '/api/school/app/users/invite',
      {
        method: 'POST',
        token: dirToken,
        body: {
          fullName: 'Karima Secrétariat',
          email: 'karima@horizon-lycee.test',
          schoolRole: 'administration',
        },
      }
    );
    assert.equal(inviteStaff.status, 201);
    const staffTokenRaw = new URL(inviteStaff.data.activationUrl).searchParams.get('token')!;
    await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: staffTokenRaw, password: 'StaffPassword2026!' },
    });
    const staffLogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'karima@horizon-lycee.test', password: 'StaffPassword2026!' },
    });
    assert.equal(staffLogin.status, 200);
    const staffToken = staffLogin.data.token;

    // 5. Simulation d'expiration de l'essai gratuit (pas de période de grâce sur essai)
    const yesterday = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    ctx.db
      .prepare(`UPDATE subscriptions SET expiration_date = ?, renewal_date = ? WHERE id = ?`)
      .run(yesterday, yesterday, trialRes.data.subscriptionId);

    const meExpired = await ctx.request<{
      accessAllowed: boolean;
      subscription: { trialDaysRemaining: number };
    }>('/api/school/me', { token: dirToken });
    assert.equal(meExpired.status, 200);
    assert.equal(meExpired.data.accessAllowed, false);
    assert.equal(meExpired.data.subscription.trialDaysRemaining, 0);

    const blockedStudents = await ctx.request('/api/school/app/students', { token: dirToken });
    assert.equal(blockedStudents.status, 403);

    // Export reste disponible
    const exportRes = await ctx.request<{ tenantId: string }>('/api/school/export', {
      token: dirToken,
    });
    assert.equal(exportRes.status, 200);
    assert.equal(exportRes.data.tenantId, trialRes.data.tenantId);

    // Non-direction refusé (403) sur subscription-change-request
    const staffUpgradeAttempt = await ctx.request<{ code: string }>(
      '/api/school/app/subscription-change-request',
      {
        method: 'POST',
        token: staffToken,
        body: { planId: 'business', billingCadence: 'annuel' },
      }
    );
    assert.equal(staffUpgradeAttempt.status, 403);
    assert.equal(staffUpgradeAttempt.data.code, 'FORBIDDEN_ROLE');

    // Direction peut soumettre une demande d'abonnement même pendant l'expiration de l'essai
    const dirUpgradeReq = await ctx.request<{
      id: string;
      referenceCode: string;
      planCode: string;
      billingCadence: string;
      quotedUnitMonthlyMad: number;
      quotedTotalMad: number;
    }>('/api/school/app/subscription-change-request', {
      method: 'POST',
      token: dirToken,
      body: {
        planId: 'business',
        billingCadence: 'trimestriel',
        estimatedStudents: 420,
        campusCount: 1,
        comments: 'Passage en Business suite essai concluant.',
      },
    });
    assert.equal(dirUpgradeReq.status, 201);
    assert.equal(dirUpgradeReq.data.planCode, 'business');
    // Utilise le nouveau tarif trimestriel mis à jour (4800 * 3 = 14400)
    assert.equal(dirUpgradeReq.data.quotedUnitMonthlyMad, 4800);
    assert.equal(dirUpgradeReq.data.quotedTotalMad, 14400);

    // 6. Isolation multi-tenant : listSchoolSubscriptionRequests ne renvoie PAS la demande du Groupe Scolaire Atlas
    const schoolReqList = await ctx.request<{ items: Array<{ id: string; reference_code: string }> }>(
      '/api/school/app/subscription-requests',
      { token: dirToken }
    );
    assert.equal(schoolReqList.status, 200);
    assert.equal(schoolReqList.data.items.length, 1);
    assert.equal(schoolReqList.data.items[0].id, dirUpgradeReq.data.id);
    assert.ok(!schoolReqList.data.items.some((r) => r.id === subReqRes.data.id));

    // Conversion Super Admin de la demande en mettant à niveau l'école existante (upgradeSchoolId)
    const convUpgrade = await ctx.request<{
      schoolId: string;
      tenantId: string;
      invoiceNumber: string;
    }>('/api/admin/convert', {
      method: 'POST',
      token: adminToken,
      body: {
        subscriptionRequestId: dirUpgradeReq.data.id,
        upgradeSchoolId: trialRes.data.schoolId,
        institutionName: 'Lycée Horizon',
        contactName: 'Youssef Berrada',
        email: 'youssef@horizon-lycee.test',
        phone: '+212 6 62 33 44 55',
        city: 'Marrakech',
        institutionType: 'primaire_college_lycee',
        organizationStructure: 'etablissement_unique',
        planCode: 'business',
        billingCadence: 'trimestriel',
        startDate: new Date().toISOString().slice(0, 10),
        paymentStatus: 'paye',
      },
    });
    assert.equal(convUpgrade.status, 201);
    assert.equal(convUpgrade.data.schoolId, trialRes.data.schoolId);
    assert.equal(convUpgrade.data.tenantId, trialRes.data.tenantId);

    // Accès réactivé + pédagogie débloquée + données d'essai (Ines Fassi) intégralement conservées
    const meUpgraded = await ctx.request<{
      accessAllowed: boolean;
      subscription: { status: string; planCode: string; billingCadence: string };
      allowedFeatures: string[];
    }>('/api/school/me', { token: dirToken });
    assert.equal(meUpgraded.status, 200);
    assert.equal(meUpgraded.data.accessAllowed, true);
    assert.equal(meUpgraded.data.subscription.status, 'actif');
    assert.equal(meUpgraded.data.subscription.planCode, 'business');
    assert.equal(meUpgraded.data.subscription.billingCadence, 'trimestriel');
    assert.ok(meUpgraded.data.allowedFeatures.includes('pedagogical_management'));

    const studentsAfterUpgrade = await ctx.request<{
      items: Array<{ first_name: string; last_name: string }>;
      total: number;
    }>('/api/school/app/students', { token: dirToken });
    assert.equal(studentsAfterUpgrade.status, 200);
    assert.ok(
      studentsAfterUpgrade.data.items.some(
        (s) => s.first_name === 'Ines' && s.last_name === 'Fassi'
      ),
      'L’élève créé pendant l’essai doit être conservé après passage en abonnement payant.'
    );

    console.log('✅ Tous les tests Landing Page, cycles, essais gratuits et snapshots ont réussi !');
  } finally {
    await ctx.close();
  }
}

run().catch((err) => {
  console.error('❌ Échec des tests landing-subscriptions-trials:', err);
  process.exit(1);
});
