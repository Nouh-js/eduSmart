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
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral port');
  }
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
    server,
    baseUrl,
    request,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function runTests() {
  console.log('1. Test E2E complet (Landing -> Super Admin -> Conversion -> Activation -> School Portal)...');
  const ctx = await startTestServer();
  try {
    // 1. Demande d'abonnement Business depuis la Landing Page
    const subReqRes = await ctx.request<{
      id: string;
      referenceCode: string;
      status: string;
      planCode: string;
    }>('/api/public/subscription-requests', {
      method: 'POST',
      body: {
        planId: 'business',
        billingCadence: 'annuel',
        fullName: 'Karim Benjelloun',
        roleTitle: 'Directeur Général',
        email: 'direction@ecole-atlas.ma',
        phone: '+212 5 37 77 14 20',
        city: 'Rabat',
        institutionName: 'École Atlas',
        institutionType: 'primaire_college_lycee',
        estimatedStudents: 820,
        billingCountry: 'Maroc',
      },
    });
    assert.equal(subReqRes.status, 201);
    assert.equal(subReqRes.data.status, 'nouvelle_demande');
    assert.equal(subReqRes.data.planCode, 'business');

    // Vérifier l'anti-doublon sur les demandes d'abonnement
    const dupSubRes = await ctx.request<{ code: string }>('/api/public/subscription-requests', {
      method: 'POST',
      body: {
        planId: 'business',
        billingCadence: 'annuel',
        fullName: 'Karim Benjelloun',
        email: 'direction@ecole-atlas.ma',
        phone: '+212 5 37 77 14 20',
        institutionName: 'École Atlas',
        estimatedStudents: 820,
      },
    });
    assert.equal(dupSubRes.status, 409);
    assert.equal(dupSubRes.data.code, 'DUPLICATE_SUBSCRIPTION_REQUEST');

    // Vérifier formulaire Démo + anti-doublon
    const demoRes = await ctx.request<{ id: string; status: string }>('/api/public/demo-requests', {
      method: 'POST',
      body: {
        fullName: 'Hélène Carpentier',
        email: 'h.carpentier@lycee-horizon.ma',
        phone: '+212 5 22 40 12 88',
        city: 'Casablanca',
        institutionName: 'École Horizon',
        desiredPlan: 'premium_ai',
      },
    });
    assert.equal(demoRes.status, 201);
    assert.equal(demoRes.data.status, 'nouveau');

    const dupDemoRes = await ctx.request<{ code: string }>('/api/public/demo-requests', {
      method: 'POST',
      body: {
        fullName: 'Hélène Carpentier',
        email: 'h.carpentier@lycee-horizon.ma',
        phone: '+212 5 22 40 12 88',
        institutionName: 'École Horizon',
      },
    });
    assert.equal(dupDemoRes.status, 409);
    assert.equal(dupDemoRes.data.code, 'DUPLICATE_DEMO_REQUEST');

    // 2. Super Admin non authentifié refusé (401)
    const unauthAdmin = await ctx.request('/api/admin/workspace');
    assert.equal(unauthAdmin.status, 401);

    // 3. Initialisation et connexion Super Admin
    const claimRes = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: {
        email: 'superadmin@edusmart.ai',
        password: 'SuperSecurePassword2026!',
        fullName: 'Admin Plateforme',
      },
    });
    assert.equal(claimRes.status, 201);
    const adminToken = claimRes.data.token;
    assert.ok(adminToken);

    // Vérifier la présence dans le workspace Super Admin
    const ws1 = await ctx.request<{
      subscriptionRequests: Array<{ id: string; status: string }>;
      demoRequests: Array<{ id: string; status: string }>;
      notifications: Array<{ id: string }>;
      emailLogs: Array<{ event_type: string }>;
    }>('/api/admin/workspace', { token: adminToken });
    assert.equal(ws1.status, 200);
    assert.equal(ws1.data.subscriptionRequests.length, 1);
    assert.equal(ws1.data.demoRequests.length, 1);
    assert.ok(ws1.data.notifications.length >= 2);

    // Transition statut demande d'abonnement
    const statusUpdate = await ctx.request('/api/admin/subscription-requests/' + subReqRes.data.id, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'en_attente_de_paiement' },
    });
    assert.equal(statusUpdate.status, 200);

    // 4. Conversion en client (École Atlas - Business)
    const today = new Date().toISOString().slice(0, 10);
    const nextYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);
    const convertRes = await ctx.request<{
      schoolId: string;
      tenantId: string;
      subscriptionId: string;
      activationUrl: string;
    }>('/api/admin/convert', {
      method: 'POST',
      token: adminToken,
      body: {
        subscriptionRequestId: subReqRes.data.id,
        institutionName: 'École Atlas',
        contactName: 'Karim Benjelloun',
        email: 'direction@ecole-atlas.ma',
        phone: '+212 5 37 77 14 20',
        city: 'Rabat',
        planCode: 'business',
        billingCadence: 'annuel',
        startDate: today,
        renewalDate: nextYear,
        paymentStatus: 'paye',
      },
    });
    assert.equal(convertRes.status, 201);
    assert.ok(convertRes.data.tenantId.startsWith('ten_'));
    assert.ok(convertRes.data.activationUrl.includes('/activate?token='));

    const atlasTokenUrl = new URL(convertRes.data.activationUrl);
    const atlasRawToken = atlasTokenUrl.searchParams.get('token')!;
    assert.ok(atlasRawToken.length >= 20);

    // Vérifier que le jeton brut n'est pas stocké en clair dans SQLite
    const invRow = ctx.db
      .prepare('SELECT token_hash FROM invitations WHERE id = ?')
      .get((await ctx.db.prepare('SELECT id FROM invitations ORDER BY created_at DESC LIMIT 1').get() as { id: string }).id) as {
      token_hash: string;
    };
    assert.notEqual(invRow.token_hash, atlasRawToken);

    // Vérifier que le compte ne peut pas se connecter avant activation
    const loginBeforeActivation = await ctx.request<{ code: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'direction@ecole-atlas.ma', password: 'SomePassword123!' },
    });
    assert.equal(loginBeforeActivation.status, 401);

    // 5. Activation du compte École Atlas via lien temporaire
    const verifyInvite = await ctx.request<{ email: string; schoolName: string }>(
      `/api/auth/invitation?token=${encodeURIComponent(atlasRawToken)}&purpose=account_activation`
    );
    assert.equal(verifyInvite.status, 200);
    assert.equal(verifyInvite.data.email, 'direction@ecole-atlas.ma');

    const activateRes = await ctx.request<{ activated: boolean }>('/api/auth/activate', {
      method: 'POST',
      body: { token: atlasRawToken, password: 'AtlasPassword2026!' },
    });
    assert.equal(activateRes.status, 200);
    assert.equal(activateRes.data.activated, true);

    // Vérifier que le jeton à usage unique est refusé à la 2e tentative
    const reuseInvite = await ctx.request<{ code: string }>('/api/auth/activate', {
      method: 'POST',
      body: { token: atlasRawToken, password: 'AtlasPassword2026!' },
    });
    assert.equal(reuseInvite.status, 410);
    assert.equal(reuseInvite.data.code, 'TOKEN_ALREADY_USED');

    // 6. Connexion École Atlas + vérification des fonctionnalités Business vs Premium AI
    const atlasLogin = await ctx.request<{
      token: string;
      accessAllowed: boolean;
      allowedFeatures: string[];
      school: { tenantId: string };
    }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'direction@ecole-atlas.ma', password: 'AtlasPassword2026!' },
    });
    assert.equal(atlasLogin.status, 200);
    assert.equal(atlasLogin.data.accessAllowed, true);
    assert.equal(atlasLogin.data.school.tenantId, convertRes.data.tenantId);
    assert.ok(atlasLogin.data.allowedFeatures.includes('advanced_reports'));
    assert.ok(!atlasLogin.data.allowedFeatures.includes('ai_assistant'));

    const atlasSessionToken = atlasLogin.data.token;

    // Route Business autorisée
    const advRep = await ctx.request('/api/school/reports/advanced', {
      token: atlasSessionToken,
    });
    assert.equal(advRep.status, 200);

    // Route Premium AI refusée côté serveur (403 FEATURE_NOT_IN_PLAN)
    const aiDenied = await ctx.request<{ code: string }>('/api/school/ai-assistant/generate', {
      method: 'POST',
      token: atlasSessionToken,
      body: { topic: 'Algèbre' },
    });
    assert.equal(aiDenied.status, 403);
    assert.equal(aiDenied.data.code, 'FEATURE_NOT_IN_PLAN');

    // Un compte école ne peut JAMAIS accéder au Super Admin (403 FORBIDDEN)
    const schoolToAdmin = await ctx.request<{ code: string }>('/api/admin/workspace', {
      token: atlasSessionToken,
    });
    assert.equal(schoolToAdmin.status, 403);
    assert.equal(schoolToAdmin.data.code, 'FORBIDDEN');

    // 7. Isolation Multi-Tenant : créer une 2e école (École Horizon - Premium AI)
    const convertHorizon = await ctx.request<{
      tenantId: string;
      activationUrl: string;
    }>('/api/admin/convert', {
      method: 'POST',
      token: adminToken,
      body: {
        demoRequestId: demoRes.data.id,
        institutionName: 'École Horizon',
        contactName: 'Hélène Carpentier',
        email: 'h.carpentier@lycee-horizon.ma',
        phone: '+212 5 22 40 12 88',
        city: 'Casablanca',
        planCode: 'premium_ai',
        billingCadence: 'mensuel',
        startDate: today,
        renewalDate: nextYear,
        paymentStatus: 'paye',
      },
    });
    assert.equal(convertHorizon.status, 201);
    const horizonToken = new URL(convertHorizon.data.activationUrl).searchParams.get('token')!;
    await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: horizonToken, password: 'HorizonPassword2026!' },
    });
    const horizonLogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'h.carpentier@lycee-horizon.ma', password: 'HorizonPassword2026!' },
    });
    const horizonSessionToken = horizonLogin.data.token;

    // Créer une classe exclusive à École Horizon
    const createdClass = await ctx.request('/api/school/classes', {
      method: 'POST',
      token: horizonSessionToken,
      body: { name: 'Classe Exclusive Horizon', level: 'Supérieur', teacherName: 'Dr. Alami' },
    });
    assert.equal(createdClass.status, 201);

    // École Horizon a accès à l'IA Premium
    const aiAllowed = await ctx.request('/api/school/ai-assistant/generate', {
      method: 'POST',
      token: horizonSessionToken,
      body: { topic: 'Physique quantique' },
    });
    assert.equal(aiAllowed.status, 200);

    // Vérifier qu'École Atlas ne voit JAMAIS la classe d'École Horizon
    const atlasMe = await ctx.request<{
      classes: Array<{ name: string; tenant_id: string }>;
    }>('/api/school/me', { token: atlasSessionToken });
    assert.equal(atlasMe.status, 200);
    assert.ok(atlasMe.data.classes.every((c) => c.tenant_id === convertRes.data.tenantId));
    assert.ok(!atlasMe.data.classes.some((c) => c.name === 'Classe Exclusive Horizon'));

    // 8. Expiration / Suspension d'abonnement
    const expireSub = await ctx.request(
      `/api/admin/subscriptions/${convertRes.data.subscriptionId}`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'expire', gracePeriodDays: 0 },
      }
    );
    assert.equal(expireSub.status, 200);

    const atlasMeExpired = await ctx.request<{
      accessAllowed: boolean;
      restrictionReason: string;
      allowedFeatures: string[];
    }>('/api/school/me', { token: atlasSessionToken });
    assert.equal(atlasMeExpired.status, 200);
    assert.equal(atlasMeExpired.data.accessAllowed, false);
    assert.ok(atlasMeExpired.data.restrictionReason.includes('arrivé à expiration'));
    assert.equal(atlasMeExpired.data.allowedFeatures.length, 0);

    // Les mutations métier sont bloquées mais les données restent exportables
    const blockedCreate = await ctx.request<{ code: string }>('/api/school/classes', {
      method: 'POST',
      token: atlasSessionToken,
      body: { name: 'Test Bloqué' },
    });
    assert.equal(blockedCreate.status, 403);
    assert.equal(blockedCreate.data.code, 'SUBSCRIPTION_RESTRICTED');

    const exportPreserved = await ctx.request<{ classes: unknown[]; tenantId: string }>(
      '/api/school/export',
      { token: atlasSessionToken }
    );
    assert.equal(exportPreserved.status, 200);
    assert.equal(exportPreserved.data.tenantId, convertRes.data.tenantId);

    // 9. Réinitialisation mot de passe école
    const forgotRes = await ctx.request<{ accepted: boolean; previewResetUrl: string | null }>(
      '/api/auth/school/forgot-password',
      {
        method: 'POST',
        body: { email: 'direction@ecole-atlas.ma' },
      }
    );
    assert.equal(forgotRes.status, 200);
    assert.ok(forgotRes.data.previewResetUrl);
    const resetTok = new URL(forgotRes.data.previewResetUrl!).searchParams.get('token')!;
    const resetDo = await ctx.request<{ reset: boolean }>('/api/auth/school/reset-password', {
      method: 'POST',
      body: { token: resetTok, password: 'NewAtlasPassword2026!' },
    });
    assert.equal(resetDo.status, 200);
    assert.equal(resetDo.data.reset, true);

    const oldPassFail = await ctx.request('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'direction@ecole-atlas.ma', password: 'AtlasPassword2026!' },
    });
    assert.equal(oldPassFail.status, 401);

    const newPassOk = await ctx.request('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'direction@ecole-atlas.ma', password: 'NewAtlasPassword2026!' },
    });
    assert.equal(newPassOk.status, 200);

    // 10. Jeton d'invitation expiré
    const resendRes = await ctx.request<{ activationUrl: string }>(
      `/api/admin/schools/${convertRes.data.schoolId}/resend-invitation`,
      { method: 'POST', token: adminToken }
    );
    assert.equal(resendRes.status, 200);
    const expiredRawToken = new URL(resendRes.data.activationUrl).searchParams.get('token')!;
    ctx.db
      .prepare(`UPDATE invitations SET expires_at = '2020-01-01T00:00:00.000Z' WHERE used_at IS NULL`)
      .run();
    const expiredCheck = await ctx.request<{ code: string }>(
      `/api/auth/invitation?token=${encodeURIComponent(expiredRawToken)}&purpose=account_activation`
    );
    assert.equal(expiredCheck.status, 410);
    assert.equal(expiredCheck.data.code, 'TOKEN_EXPIRED');

    console.log('✅ Tous les tests E2E SaaS, multi-tenant et sécurité ont réussi.');
  } finally {
    await ctx.close();
  }

  console.log('2. Test de résilience et retries du service Email...');
  const emailDb = createDatabase(':memory:');
  let shouldFail = true;
  const emailSvc = new TransactionalEmailService(emailDb, async () => {
    if (shouldFail) throw new Error('SMTP connection timeout');
  });
  emailSvc.enqueue({
    idempotencyKey: 'retry_test_1',
    eventType: 'account_invitation',
    recipientEmail: 'test@ecole.ma',
    institutionName: 'École Test',
    actionUrl: 'http://localhost:3000/activate?token=abc',
  });
  const firstPass = await emailSvc.processQueue(5);
  assert.equal(firstPass.failed, 1);
  const failedRow = emailDb.prepare('SELECT status, attempts, last_error FROM email_logs').get() as {
    status: string;
    attempts: number;
    last_error: string;
  };
  assert.equal(failedRow.status, 'failed');
  assert.equal(failedRow.attempts, 1);
  assert.ok(failedRow.last_error.includes('SMTP connection timeout'));

  shouldFail = false;
  const secondPass = await emailSvc.processQueue(5);
  assert.equal(secondPass.sent, 1);
  const sentRow = emailDb.prepare('SELECT status, attempts FROM email_logs').get() as {
    status: string;
    attempts: number;
  };
  assert.equal(sentRow.status, 'sent');
  assert.equal(sentRow.attempts, 2);
  console.log('✅ Test de reprise sur erreur email réussi.');
}

runTests().catch((err) => {
  console.error('❌ Échec des tests E2E:', err);
  process.exit(1);
});
