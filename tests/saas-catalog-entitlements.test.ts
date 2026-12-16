import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';
import { mountEduAdminAiRoutes } from '../server/eduAdminAiRoutes.ts';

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
  console.log('🧪 Tests — Moteur SaaS dynamique, MAD, catalogues & droits multi-axes');
  const ctx = await startTestServer();

  try {
    // 1. Catalogue public /api/public/plans : MAD, types d'établissement, structures & statuts modules
    const catalogRes = await ctx.request<{
      currency: string;
      plans: Array<{
        code: string;
        monthlyPriceMad: number;
        annualMonthlyPriceMad: number;
        features: string[];
        plannedFeatures: string[];
      }>;
      institutionTypes: Array<{ code: string; label: string }>;
      organizationStructures: Array<{ code: string; label: string }>;
      moduleCatalog: Array<{ key: string; implementationStatus: string }>;
    }>('/api/public/plans');
    assert.equal(catalogRes.status, 200);
    assert.equal(catalogRes.data.currency, 'MAD');
    assert.ok(catalogRes.data.plans.length >= 10);
    const starterPlan = catalogRes.data.plans.find((p) => p.code === 'starter');
    const businessPlan = catalogRes.data.plans.find((p) => p.code === 'business');
    const premiumPlan = catalogRes.data.plans.find((p) => p.code === 'premium_ai');
    assert.equal(starterPlan?.monthlyPriceMad, 1900);
    assert.equal(businessPlan?.monthlyPriceMad, 4900);
    assert.equal(premiumPlan?.monthlyPriceMad, 11900);
    assert.equal(catalogRes.data.institutionTypes.length, 3);
    assert.equal(catalogRes.data.organizationStructures.length, 3);
    assert.ok(
      catalogRes.data.moduleCatalog.some(
        (m) => m.key === 'student_portal' && m.implementationStatus === 'non_disponible'
      )
    );
    assert.ok(
      catalogRes.data.moduleCatalog.some(
        (m) => m.key === 'pedagogical_management' && m.implementationStatus === 'disponible'
      )
    );

    // 2. Capture prospect/démo/demande avec séparation institutionType + organizationStructure
    const subReqRes = await ctx.request<{
      id: string;
      referenceCode: string;
      estimatedMonthlyTotalMad: number;
    }>('/api/public/subscription-requests', {
      method: 'POST',
      body: {
        planId: 'campus_essentiel',
        billingCadence: 'mensuel',
        fullName: 'Pr. Karim Tazi',
        roleTitle: 'Directeur Général',
        email: 'rectorat@supmaroc.test',
        phone: '+212 6 61 00 00 11',
        city: 'Rabat',
        institutionName: 'Institut Supérieur Atlas',
        institutionType: 'universite_superieur',
        organizationStructure: 'reseau_multi_campus',
        estimatedStudents: 800,
        billingCountry: 'Maroc',
      },
    });
    assert.equal(subReqRes.status, 201);
    assert.ok(subReqRes.data.referenceCode.startsWith('EDU-SUB-'));
    assert.ok(subReqRes.data.estimatedMonthlyTotalMad >= 2900);

    // Super Admin claim & convert
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: {
        email: 'saasadmin@edusmart.ai',
        password: 'SuperPassword2026!',
        fullName: 'Admin SaaS',
      },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const today = new Date().toISOString().slice(0, 10);
    const nextYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
    const convStarter = await ctx.request<{
      schoolId: string;
      tenantId: string;
      subscriptionId: string;
      activationUrl: string;
    }>('/api/admin/convert', {
      method: 'POST',
      token: adminToken,
      body: {
        subscriptionRequestId: subReqRes.data.id,
        institutionName: 'Institut Supérieur Atlas',
        contactName: 'Pr. Karim Tazi',
        email: 'rectorat@supmaroc.test',
        phone: '+212 6 61 00 00 11',
        city: 'Rabat',
        institutionType: 'universite_superieur',
        organizationStructure: 'reseau_multi_campus',
        planCode: 'campus_essentiel',
        billingCadence: 'mensuel',
        startDate: today,
        renewalDate: nextYear,
        paymentStatus: 'paye',
      },
    });
    assert.equal(convStarter.status, 201);
    const rawToken = new URL(convStarter.data.activationUrl).searchParams.get('token')!;
    const act = await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: rawToken, password: 'Password2026!' },
    });
    assert.equal(act.status, 200);

    const login = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'rectorat@supmaroc.test', password: 'Password2026!' },
    });
    assert.equal(login.status, 200);
    const schoolToken = login.data.token;

    const meRes = await ctx.request<{
      school: { institutionType: string; organizationStructure: string };
      subscription: { planCode: string; currency: string; monthlyPriceMad: number };
      allowedFeatures: string[];
      entitlements: { unavailableModules: string[]; lockedByPlanModules: string[] };
    }>('/api/school/me', { token: schoolToken });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.school.institutionType, 'universite_superieur');
    assert.equal(meRes.data.school.organizationStructure, 'reseau_multi_campus');
    assert.equal(meRes.data.subscription.currency, 'MAD');
    assert.equal(meRes.data.subscription.monthlyPriceMad, 3500);
    assert.ok(!meRes.data.allowedFeatures.includes('pedagogical_management'));
    assert.ok(meRes.data.entitlements.unavailableModules.includes('student_portal'));

    // 3. Rejet strict des modules non_disponible (jamais simulés)
    const badPlanUpdate = await ctx.request<{ code: string }>('/api/admin/plans/starter', {
      method: 'PATCH',
      token: adminToken,
      body: {
        features: ['students_management', 'student_portal'],
      },
    });
    assert.equal(badPlanUpdate.status, 400);
    assert.equal(badPlanUpdate.data.code, 'MODULE_NOT_IMPLEMENTED');

    const badCustomPlan = await ctx.request<{ code: string }>('/api/admin/plans', {
      method: 'POST',
      token: adminToken,
      body: {
        code: 'invalid_future_pack',
        name: 'Pack Futur Invalide',
        institutionType: 'primaire_college_lycee',
        tierFamily: 'business',
        monthlyPriceMad: 4000,
        annualMonthlyPriceMad: 3500,
        maxStudents: 500,
        features: ['students_management', 'higher_ed_programs'],
      },
    });
    assert.equal(badCustomPlan.status, 400);
    assert.equal(badCustomPlan.data.code, 'MODULE_NOT_IMPLEMENTED');

    const inviteEleve = await ctx.request<{ code: string }>('/api/school/app/users/invite', {
      method: 'POST',
      token: schoolToken,
      body: {
        email: 'etudiant@supmaroc.test',
        fullName: 'Étudiant Test',
        schoolRole: 'eleve',
      },
    });
    assert.equal(inviteEleve.status, 403);
    assert.equal(inviteEleve.data.code, 'MODULE_NOT_IMPLEMENTED');

    // 4. Contrôle serveur strict par formule (Essentiel bloque pédagogie, documents, communication, automatisations, IA)
    const pedBlocked = await ctx.request<{ code: string }>('/api/school/app/pedagogy/stats', {
      token: schoolToken,
    });
    assert.equal(pedBlocked.status, 403);
    assert.equal(pedBlocked.data.code, 'FEATURE_NOT_IN_PLAN');

    const docsBlocked = await ctx.request<{ code: string }>('/api/school/app/documents/overview', {
      token: schoolToken,
    });
    assert.equal(docsBlocked.status, 403);
    assert.equal(docsBlocked.data.code, 'FEATURE_NOT_IN_PLAN');

    const commBlocked = await ctx.request<{ code: string }>(
      '/api/school/app/communication/directory',
      { token: schoolToken }
    );
    assert.equal(commBlocked.status, 403);
    assert.equal(commBlocked.data.code, 'FEATURE_NOT_IN_PLAN');

    const autoBlocked = await ctx.request<{ code: string }>(
      '/api/school/app/automations/workspace',
      { token: schoolToken }
    );
    assert.equal(autoBlocked.status, 403);
    assert.equal(autoBlocked.data.code, 'FEATURE_NOT_IN_PLAN');

    // 5. Override par établissement (+ documents_management) + modification profil établissement
    const overrideRes = await ctx.request(
      `/api/admin/subscriptions/${convStarter.data.subscriptionId}`,
      {
        method: 'PATCH',
        token: adminToken,
        body: {
          customFeaturesOverride: { add: ['documents_management'], remove: [] },
          customPriceMad: 3400,
        },
      }
    );
    assert.equal(overrideRes.status, 200);

    const profileRes = await ctx.request(
      `/api/admin/schools/${convStarter.data.schoolId}/profile`,
      {
        method: 'PATCH',
        token: adminToken,
        body: {
          organizationStructure: 'groupe_scolaire',
        },
      }
    );
    assert.equal(profileRes.status, 200);

    const docsAllowedAfterOverride = await ctx.request('/api/school/app/documents/overview', {
      token: schoolToken,
    });
    assert.equal(docsAllowedAfterOverride.status, 200);

    const meAfterOverride = await ctx.request<{
      school: { organizationStructure: string };
      subscription: { monthlyPriceMad: number };
      allowedFeatures: string[];
    }>('/api/school/me', { token: schoolToken });
    assert.equal(meAfterOverride.data.school.organizationStructure, 'groupe_scolaire');
    assert.equal(meAfterOverride.data.subscription.monthlyPriceMad, 3400);
    assert.ok(meAfterOverride.data.allowedFeatures.includes('documents_management'));

    // 6. Création nouveau type d'établissement + pack personnalisé par Super Admin -> visible dans /api/public/plans
    const newInstType = await ctx.request('/api/admin/institution-types', {
      method: 'POST',
      token: adminToken,
      body: {
        code: 'ecole_art_design',
        label: 'École d’Art & Design',
        shortLabel: 'Art & Design',
        audienceLabel: 'Ateliers, Beaux-Arts & Design',
        defaultLevels: ['Année préparatoire', 'Bachelor', 'Mastère'],
      },
    });
    assert.equal(newInstType.status, 201);

    const newCustomPlan = await ctx.request('/api/admin/plans', {
      method: 'POST',
      token: adminToken,
      body: {
        code: 'atelier_pro',
        name: 'Atelier Pro MAD',
        institutionType: 'ecole_art_design',
        tierFamily: 'business',
        monthlyPriceMad: 4200,
        annualMonthlyPriceMad: 3500,
        maxStudents: 600,
        aiMonthlyQuota: 100,
        supportTier: 'prioritaire',
        features: ['students_management', 'payments_management', 'ai_assistant'],
      },
    });
    assert.equal(newCustomPlan.status, 201);

    const updatedCatalog = await ctx.request<{
      plans: Array<{ code: string; monthlyPriceMad: number }>;
      institutionTypes: Array<{ code: string }>;
    }>('/api/public/plans');
    assert.ok(updatedCatalog.data.institutionTypes.some((t) => t.code === 'ecole_art_design'));
    assert.ok(
      updatedCatalog.data.plans.some(
        (p) => p.code === 'atelier_pro' && p.monthlyPriceMad === 4200
      )
    );

    // 7. Quota mensuel IA (429 AI_QUOTA_EXCEEDED) + suspension d'abonnement
    const upgradeForQuotaTest = await ctx.request(
      `/api/admin/subscriptions/${convStarter.data.subscriptionId}`,
      {
        method: 'PATCH',
        token: adminToken,
        body: {
          planCode: 'premium_ai',
          aiQuotaOverride: 1,
        },
      }
    );
    assert.equal(upgradeForQuotaTest.status, 200);

    const aiApp = express();
    aiApp.use(express.json());
    const aiRouter = express.Router();
    mountEduAdminAiRoutes(aiRouter, {
      db: ctx.db,
      saasEngine: ctx.engine,
      emailService: ctx.emailService,
      requireAuth: (req) => ctx.engine.authenticateBearer(req.headers.authorization),
      textGenerator: async () =>
        JSON.stringify({
          title: 'Note',
          subject: 'Objet',
          body: 'Contenu test [À préciser]',
          notes: [],
        }),
    });
    aiApp.use('/api', aiRouter);
    aiApp.use((err: { statusCode?: number; code?: string; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(err?.statusCode || 500).json({
        code: err?.code || 'INTERNAL_ERROR',
        error: err?.message || 'Erreur interne',
      });
    });
    const aiSrv = http.createServer(aiApp);
    await new Promise<void>((r) => aiSrv.listen(0, '127.0.0.1', r));
    const aiAddr = aiSrv.address() as { port: number };

    const firstAi = await fetch(
      `http://127.0.0.1:${aiAddr.port}/api/school/app/ai/eduadmin/draft-document`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${schoolToken}`,
        },
        body: JSON.stringify({ prompt: 'Note de rentrée', documentType: 'note_information' }),
      }
    );
    assert.equal(firstAi.status, 200);

    const secondAi = await fetch(
      `http://127.0.0.1:${aiAddr.port}/api/school/app/ai/eduadmin/draft-document`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${schoolToken}`,
        },
        body: JSON.stringify({ prompt: 'Autre note', documentType: 'note_information' }),
      }
    );
    assert.equal(secondAi.status, 429);
    const quotaBody = (await secondAi.json()) as { code: string };
    assert.equal(quotaBody.code, 'AI_QUOTA_EXCEEDED');
    await new Promise<void>((r) => aiSrv.close(() => r()));

    // Suspension bloque l'accès établissement
    const suspendRes = await ctx.request(
      `/api/admin/subscriptions/${convStarter.data.subscriptionId}`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'suspendu' },
      }
    );
    assert.equal(suspendRes.status, 200);

    const meSuspended = await ctx.request<{ accessAllowed: boolean }>('/api/school/me', {
      token: schoolToken,
    });
    assert.equal(meSuspended.status, 200);
    assert.equal(meSuspended.data.accessAllowed, false);

    const blockedAfterSuspend = await ctx.request('/api/school/app/students', {
      token: schoolToken,
    });
    assert.equal(blockedAfterSuspend.status, 403);

    console.log('✅ Tous les tests du moteur SaaS dynamique MAD ont réussi !');
  } finally {
    await ctx.close();
  }
}

run().catch((err) => {
  console.error('❌ Échec des tests SaaS catalog/entitlements:', err);
  process.exit(1);
});
