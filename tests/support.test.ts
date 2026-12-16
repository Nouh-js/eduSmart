import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';
import { AutomationEngine } from '../server/automationEngine.ts';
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
  const automationEngine = new AutomationEngine(db, engine, emailService);
  const app = createExpressApp({
    db,
    emailService,
    engine,
    automationEngine,
    eduAdminTextGenerator,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Bind failed');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function request<T>(
    urlPath: string,
    options: { method?: string; body?: unknown; token?: string } = {}
  ): Promise<{ status: number; data: T; headers: Headers; text: string }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const resp = await fetch(`${baseUrl}${urlPath}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await resp.text();
    let data = {} as T;
    try {
      data = JSON.parse(text) as T;
    } catch {
      // Binary or non-JSON
    }
    return { status: resp.status, data, headers: resp.headers, text };
  }

  return {
    db,
    emailService,
    engine,
    automationEngine,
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
    schoolId: conv.data.schoolId,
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
  const created = await ctx.request<{ activationUrl: string }>('/api/school/app/users/invite', {
    method: 'POST',
    token: directionToken,
    body: payload,
  });
  assert.equal(created.status, 201);
  const rawToken = new URL(created.data.activationUrl).searchParams.get('token')!;
  const act = await ctx.request('/api/auth/activate', {
    method: 'POST',
    body: { token: rawToken, password: 'UserPass2026!' },
  });
  assert.equal(act.status, 200);

  const login = await ctx.request<{ token: string; user: { id: string; schoolRole: string } }>(
    '/api/auth/school/login',
    {
      method: 'POST',
      body: { email: payload.email, password: 'UserPass2026!' },
    }
  );
  assert.equal(login.status, 200);
  return { token: login.data.token, userId: login.data.user.id };
}

async function runTests() {
  console.log('🧪 Tests complets du module Support & Assistance Clients EduSmart AI...');

  // 1. Vérification navigation minimaliste (toujours exactement 7 rubriques + admin_support intégré)
  assert.equal(SCHOOL_NAV_SECTIONS.length, 7);
  const supportNav = findSectionAndItem('admin_support');
  assert.equal(supportNav.section.id, 'administration');
  assert.equal(supportNav.item.label, 'Aide & Support');
  assert.equal(isPageAccessibleForRole('admin_support', 'direction'), true);
  assert.equal(isPageAccessibleForRole('admin_support', 'administration'), true);
  assert.equal(isPageAccessibleForRole('admin_support', 'enseignant'), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edusmart-support-'));
  const dbPath = path.join(tmpDir, 'support.sqlite');

  let capturedSystemPrompt = '';
  const mockAi: EduAdminTextGenerator = async ({ systemInstruction, prompt }) => {
    capturedSystemPrompt = `${systemInstruction}\n${prompt}`;
    const isParent = systemInstruction.includes('Parent / Responsable légal');
    if (isParent) {
      return JSON.stringify({
        answer:
          'Consultez le guide Portail Parents pour télécharger vos bulletins PDF ou contactez la direction via Communication > Messages.',
        matchedIds: [],
        recommendHumanSupport: false,
        ticketDraft: null,
      });
    }
    return JSON.stringify({
      answer:
        'Vérifiez le format du fichier Excel selon le guide Importation Excel. Si le blocage persiste, créez un ticket vers le support.',
      matchedIds: [],
      recommendHumanSupport: true,
      ticketDraft: {
        subject: 'Blocage importation Excel des élèves',
        category: 'importation_excel',
        priority: 'haute',
        description: 'Erreur détectée lors de la validation du fichier Excel d’import.',
      },
    });
  };

  let ctx = await startTestServer(dbPath, mockAi);

  try {
    // 2. Initialiser Super Admin + 2 écoles + Parent + Enseignant
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: {
        email: 'superadmin@edusmart.ai',
        password: 'AdminPassword2026!',
        fullName: 'Super Admin',
      },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const schoolA = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Lycée Atlas',
      email: 'dir.atlas@edusmart.ma',
    });
    const schoolB = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Collège Horizon',
      email: 'dir.horizon@edusmart.ma',
    });

    const teacherRec = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Prof',
        lastName: 'Atlas',
        email: 'prof.a@edusmart.ma',
        specialty: 'Sciences',
        levels: ['Lycée'],
      },
    });
    assert.equal(teacherRec.status, 201);

    const studentRec = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Sami',
        lastName: 'Atlas',
        gender: 'M',
        guardian: {
          fullName: 'Parent A',
          relationship: 'Mère',
          phone: '+212 6 11 22 33 44',
          email: 'parent.a@edusmart.ma',
        },
      },
    });
    assert.equal(studentRec.status, 201);

    const parentA = await createAndActivateUser(ctx, schoolA.token, {
      email: 'parent.a@edusmart.ma',
      fullName: 'Parent A',
      schoolRole: 'parent',
      studentIds: [studentRec.data.id],
      relationship: 'Mère',
    });
    const teacherA = await createAndActivateUser(ctx, schoolA.token, {
      email: 'prof.a@edusmart.ma',
      fullName: 'Professeur A',
      schoolRole: 'enseignant',
      teacherId: teacherRec.data.id,
    });

    // 3. Rejet MIME dangereux & création ticket École A avec pièce jointe PDF valide
    const badMime = await ctx.request('/api/school/app/support/tickets', {
      method: 'POST',
      token: schoolA.token,
      body: {
        subject: 'Test pièce jointe',
        category: 'connexion',
        priority: 'normale',
        description: 'Tentative upload HTML non autorisé.',
        attachments: [
          {
            fileName: 'exploit.html',
            mimeType: 'text/html',
            contentBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
          },
        ],
      },
    });
    assert.equal(badMime.status, 400);

    const pdfBase64 = Buffer.from('%PDF-1.4\nSupport Diagnostic').toString('base64');
    const createdTicket = await ctx.request<{
      ticket: { id: string; ticket_number: string; status: string; priority: string };
      attachments: Array<{ id: string; file_name: string }>;
    }>('/api/school/app/support/tickets', {
      method: 'POST',
      token: schoolA.token,
      body: {
        subject: 'Impossible de valider l’import Excel',
        category: 'importation_excel',
        priority: 'haute',
        description: 'La colonne matricule bloque la prévisualisation sur 120 élèves.',
        attachments: [
          {
            fileName: 'capture_import.pdf',
            mimeType: 'application/pdf',
            contentBase64: pdfBase64,
          },
        ],
      },
    });
    assert.equal(createdTicket.status, 201);
    assert.equal(createdTicket.data.ticket.status, 'nouveau');
    assert.ok(createdTicket.data.ticket.ticket_number.startsWith('EDU-SUP-'));
    assert.equal(createdTicket.data.attachments.length, 1);

    const ticketId = createdTicket.data.ticket.id;
    const attachmentId = createdTicket.data.attachments[0].id;

    // Vérifier notification Super Admin générée
    const workspaceAfterCreate = await ctx.request<{
      notifications: Array<{ type: string; reference_code: string }>;
    }>('/api/admin/workspace', { token: adminToken });
    assert.equal(workspaceAfterCreate.status, 200);
    assert.ok(
      workspaceAfterCreate.data.notifications.some(
        (n) =>
          n.type === 'SUPPORT_TICKET_CREATED' &&
          n.reference_code === createdTicket.data.ticket.ticket_number
      )
    );

    // 4. Créer un Agent Support & vérifier son RBAC strict
    const agentCreate = await ctx.request<{
      agent: { id: string; email: string; roleCode: string };
    }>('/api/admin/support/agents', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Nadia Support',
        email: 'nadia.support@edusmart.ai',
        password: 'AgentPassword2026!',
        specialties: ['importation_excel', 'gestion_financiere'],
      },
    });
    assert.equal(agentCreate.status, 201);
    const agentId = agentCreate.data.agent.id;

    const agentLogin = await ctx.request<{
      token: string;
      user: { roleCode: string; email: string };
    }>('/api/admin/auth/login', {
      method: 'POST',
      body: { email: 'nadia.support@edusmart.ai', password: 'AgentPassword2026!' },
    });
    assert.equal(agentLogin.status, 200);
    assert.equal(agentLogin.data.user.roleCode, 'agent_support');
    const agentToken = agentLogin.data.token;

    // L'agent support est bloqué sur le backoffice commercial/facturation et sur la création d'agents / SLA
    const agentWorkspaceDenied = await ctx.request('/api/admin/workspace', { token: agentToken });
    assert.equal(agentWorkspaceDenied.status, 403);
    const agentCreateDenied = await ctx.request('/api/admin/support/agents', {
      method: 'POST',
      token: agentToken,
      body: { fullName: 'Pirate', email: 'pirate@edusmart.ai', password: 'Password2026!' },
    });
    assert.equal(agentCreateDenied.status, 403);

    // 5. Super Admin affecte le ticket à Nadia Support
    const assigned = await ctx.request<{
      ticket: { assigned_agent_id: string; assigned_agent_name: string; status: string };
    }>(`/api/admin/support/tickets/${ticketId}/assign`, {
      method: 'POST',
      token: adminToken,
      body: { assignedAgentId: agentId },
    });
    assert.equal(assigned.status, 200);
    assert.equal(assigned.data.ticket.assigned_agent_id, agentId);
    assert.equal(assigned.data.ticket.status, 'en_cours');

    // 6. L'agent ajoute une NOTE INTERNE confidentielle, puis vérifie que l'école NE la voit JAMAIS
    const internalNote = await ctx.request<{
      messages: Array<{ is_internal_note: number; body: string }>;
    }>(`/api/admin/support/tickets/${ticketId}/reply`, {
      method: 'POST',
      token: agentToken,
      body: {
        body: 'Note interne confidentielle : vérifier le parser XLSX ligne 42.',
        isInternalNote: true,
      },
    });
    assert.equal(internalNote.status, 200);
    assert.ok(internalNote.data.messages.some((m) => m.is_internal_note === 1));

    const schoolViewAfterInternal = await ctx.request<{
      messages: Array<{ body: string; is_internal_note?: number }>;
    }>(`/api/school/app/support/tickets/${ticketId}`, { token: schoolA.token });
    assert.equal(schoolViewAfterInternal.status, 200);
    assert.equal(
      schoolViewAfterInternal.data.messages.some((m) => m.body.includes('confidentielle')),
      false
    );

    // 7. L'agent répond publiquement au client
    const publicReply = await ctx.request<{
      ticket: { status: string; first_response_at: string | null };
    }>(`/api/admin/support/tickets/${ticketId}/reply`, {
      method: 'POST',
      token: agentToken,
      body: {
        body: 'Bonjour, veuillez exporter votre fichier en UTF-8 ou XLSX standard puis relancer.',
        isInternalNote: false,
      },
    });
    assert.equal(publicReply.status, 200);
    assert.equal(publicReply.data.ticket.status, 'en_attente_client');
    assert.ok(publicReply.data.ticket.first_response_at);

    // Vérifier notification reçue par l'école dans communication_notifications
    const schoolNotifs = await ctx.request<{
      items: Array<{ target_page: string; target_id: string; title: string }>;
    }>('/api/school/app/communication/notifications', { token: schoolA.token });
    assert.equal(schoolNotifs.status, 200);
    assert.ok(
      schoolNotifs.data.items.some(
        (n) => n.target_page === 'admin_support' && n.target_id === ticketId
      )
    );

    // 8. Isolation multi-tenant & téléchargement sécurisé pièce jointe
    const crossTenantDetail = await ctx.request(`/api/school/app/support/tickets/${ticketId}`, {
      token: schoolB.token,
    });
    assert.equal(crossTenantDetail.status, 404);

    const crossTenantAttachment = await ctx.request(
      `/api/school/app/support/attachments/${attachmentId}`,
      { token: schoolB.token }
    );
    assert.equal(crossTenantAttachment.status, 404);

    const ownAttachment = await ctx.request(
      `/api/school/app/support/attachments/${attachmentId}`,
      { token: schoolA.token }
    );
    assert.equal(ownAttachment.status, 200);
    assert.equal(ownAttachment.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(
      (ownAttachment.headers.get('content-disposition') || '').includes('capture_import.pdf')
    );

    // 9. Changement de priorité (refus sans motif, accepté avec motif) + Résolution -> Confirmation -> Note 5/5 -> Réouverture
    const missingReason = await ctx.request<{ code: string }>(
      `/api/admin/support/tickets/${ticketId}`,
      {
        method: 'PATCH',
        token: agentToken,
        body: { priority: 'critique' },
      }
    );
    assert.equal(missingReason.status, 400);
    assert.equal(missingReason.data.code, 'PRIORITY_REASON_REQUIRED');

    const resolved = await ctx.request<{
      ticket: { priority: string; status: string; resolved_at: string | null };
    }>(`/api/admin/support/tickets/${ticketId}`, {
      method: 'PATCH',
      token: agentToken,
      body: {
        priority: 'critique',
        priorityReason: 'Impacte 120 inscriptions de rentrée',
        status: 'resolu',
      },
    });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.data.ticket.priority, 'critique');
    assert.equal(resolved.data.ticket.status, 'resolu');
    assert.ok(resolved.data.ticket.resolved_at);

    const confirmed = await ctx.request<{
      ticket: { status: string; closed_at: string | null };
    }>(`/api/school/app/support/tickets/${ticketId}/confirm-resolution`, {
      method: 'POST',
      token: schoolA.token,
      body: {},
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.data.ticket.status, 'ferme');

    const rated = await ctx.request<{
      ticket: { satisfaction_rating: number };
    }>(`/api/school/app/support/tickets/${ticketId}/rate`, {
      method: 'POST',
      token: schoolA.token,
      body: { rating: 5, comment: 'Intervention rapide et efficace.' },
    });
    assert.equal(rated.status, 200);
    assert.equal(rated.data.ticket.satisfaction_rating, 5);

    const analytics = await ctx.request<{
      kpis: {
        totalTickets: number;
        closedTickets: number;
        avgSatisfaction: number;
        ratingsCount: number;
      };
    }>('/api/admin/support/analytics', { token: adminToken });
    assert.equal(analytics.status, 200);
    assert.equal(analytics.data.kpis.totalTickets, 1);
    assert.equal(analytics.data.kpis.closedTickets, 1);
    assert.equal(analytics.data.kpis.avgSatisfaction, 5);
    assert.equal(analytics.data.kpis.ratingsCount, 1);

    // Réouverture
    const reopened = await ctx.request<{
      ticket: { status: string; reopened_count: number };
    }>(`/api/school/app/support/tickets/${ticketId}/reopen`, {
      method: 'POST',
      token: schoolA.token,
      body: { reason: 'Besoin de vérifier un autre fichier.' },
    });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.data.ticket.status, 'en_cours');
    assert.equal(reopened.data.ticket.reopened_count, 1);

    // 10. Parent & Enseignant bloqués sur les tickets SaaS, autorisés sur leur Centre d'aide lecture seule
    const parentTicketDenied = await ctx.request('/api/school/app/support/tickets', {
      method: 'POST',
      token: parentA.token,
      body: { subject: 'Interdit', description: 'Parent ne doit pas créer de ticket SaaS.' },
    });
    assert.equal(parentTicketDenied.status, 403);

    // Créer un article réservé school_admin + un brouillon + un article parent
    await ctx.request('/api/admin/support/knowledge-base/articles', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Guide réservé Direction uniquement',
        category: 'gestion_financiere',
        audience: 'school_admin',
        summary: 'Réservé aux gestionnaires.',
        content: 'Contenu administratif interne sur les remises.',
        status: 'publie',
      },
    });
    await ctx.request('/api/admin/support/knowledge-base/articles', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Brouillon non publié',
        category: 'autre',
        audience: 'all',
        summary: 'Ne doit pas apparaître.',
        content: 'Texte en cours de rédaction.',
        status: 'brouillon',
      },
    });

    const parentHelp = await ctx.request<{
      articles: Array<{ title: string; audience: string; status: string }>;
    }>('/api/parent/help-center', { token: parentA.token });
    assert.equal(parentHelp.status, 200);
    assert.equal(
      parentHelp.data.articles.some((a) => a.title === 'Guide réservé Direction uniquement'),
      false
    );
    assert.equal(
      parentHelp.data.articles.some((a) => a.title === 'Brouillon non publié'),
      false
    );
    assert.ok(parentHelp.data.articles.every((a) => a.status === 'publie'));

    const teacherHelp = await ctx.request<{
      guides: Array<{ title: string }>;
    }>('/api/teacher/help-center', { token: teacherA.token });
    assert.equal(teacherHelp.status, 200);
    assert.ok(teacherHelp.data.guides.length >= 1);

    // 11. EduSupport AI (Direction reçoit ticketDraft, Parent reçoit ticketDraft: null)
    const aiSchool = await ctx.request<{
      answer: string;
      ticketDraft: { subject: string; category: string } | null;
    }>('/api/school/app/ai/eduadmin/support-assist', {
      method: 'POST',
      token: schoolA.token,
      body: { question: 'Comment importer mes élèves Excel ?' },
    });
    assert.equal(aiSchool.status, 200);
    assert.ok(aiSchool.data.ticketDraft);
    assert.ok(capturedSystemPrompt.includes('EduSupport AI'));

    const aiParent = await ctx.request<{
      answer: string;
      ticketDraft: unknown;
    }>('/api/portal/help-center/assist', {
      method: 'POST',
      token: parentA.token,
      body: { question: 'Comment voir les bulletins de mon enfant ?' },
    });
    assert.equal(aiParent.status, 200);
    assert.equal(aiParent.data.ticketDraft, null);

    // 12. Automatisation auto_saas_support_triage sur ticket ancien sans doublon
    const staleTicket = await ctx.request<{ ticket: { id: string; ticket_number: string } }>(
      '/api/school/app/support/tickets',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          subject: 'Ticket ancien à relancer',
          category: 'autre',
          priority: 'haute',
          description: 'Demande restée sans réponse depuis 30 heures.',
        },
      }
    );
    const oldTime = new Date(Date.now() - 30 * 3600_000).toISOString();
    ctx.db
      .prepare(`UPDATE support_tickets SET created_at = ?, updated_at = ? WHERE id = ?`)
      .run(oldTime, oldTime, staleTicket.data.ticket.id);

    const sweep1 = await ctx.automationEngine.runScheduledSweepsForTenant(schoolA.tenantId);
    assert.equal(sweep1.saasChecked, 1);

    const staleNotifs1 = ctx.db
      .prepare(
        `SELECT COUNT(*) AS c FROM notifications WHERE type = 'SUPPORT_TICKET_STALE' AND reference_code LIKE ?`
      )
      .get(`${staleTicket.data.ticket.ticket_number}_STALE_%`) as { c: number };
    assert.equal(staleNotifs1.c, 1);

    const sweep2 = await ctx.automationEngine.runScheduledSweepsForTenant(schoolA.tenantId);
    assert.equal(sweep2.saasChecked, 0);

    const staleNotifs2 = ctx.db
      .prepare(
        `SELECT COUNT(*) AS c FROM notifications WHERE type = 'SUPPORT_TICKET_STALE' AND reference_code LIKE ?`
      )
      .get(`${staleTicket.data.ticket.ticket_number}_STALE_%`) as { c: number };
    assert.equal(staleNotifs2.c, 1);

    // 13. Persistance après fermeture et réouverture de la base SQLite + erreur 503 IA sans clé Gemini
    await ctx.close();
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    ctx = await startTestServer(dbPath);
    try {
      const loginAgain = await ctx.request<{ token: string }>('/api/auth/school/login', {
        method: 'POST',
        body: { email: 'dir.atlas@edusmart.ma', password: 'Password2026!' },
      });
      assert.equal(loginAgain.status, 200);

      const persistedList = await ctx.request<{
        items: Array<{ id: string; reopened_count: number; satisfaction_rating: number | null }>;
      }>('/api/school/app/support/tickets', { token: loginAgain.data.token });
      assert.equal(persistedList.status, 200);
      const found = persistedList.data.items.find((t) => t.id === ticketId);
      assert.ok(found);
      assert.equal(found.reopened_count, 1);
      assert.equal(found.satisfaction_rating, 5);

      const aiNoKey = await ctx.request<{ code: string }>(
        '/api/school/app/ai/eduadmin/support-assist',
        {
          method: 'POST',
          token: loginAgain.data.token,
          body: { question: 'Test sans clé' },
        }
      );
      assert.equal(aiNoKey.status, 503);
      assert.equal(aiNoKey.data.code, 'GEMINI_NOT_CONFIGURED');
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }

    console.log('✅ Tous les tests Support & Assistance Clients EduSmart AI ont réussi !');
  } finally {
    await ctx.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('❌ Échec test support :', err);
  process.exit(1);
});
