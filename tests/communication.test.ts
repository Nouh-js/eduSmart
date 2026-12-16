import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';

async function startTestServer(
  customEmailTransport?: (input: { to: string; subject: string; body: string }) => Promise<void>
) {
  const db = createDatabase(':memory:');
  const emailService = new TransactionalEmailService(db, customEmailTransport);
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
        phone: '+212 5 22 00 00 00',
        city: 'Casablanca',
        planCode: 'business',
        billingCadence: 'annuel',
        startDate: today,
        renewalDate: nextYear,
        paymentStatus: 'paye',
      },
    }
  );
  assert.equal(conv.status, 201);
  const rawToken = new URL(conv.data.activationUrl).searchParams.get('token')!;
  await ctx.request('/api/auth/activate', {
    method: 'POST',
    body: { token: rawToken, password: 'Password2026!' },
  });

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

async function inviteAndActivateStaff(
  ctx: Awaited<ReturnType<typeof startTestServer>>,
  directionToken: string,
  payload: { fullName: string; email: string; schoolRole: 'administration' | 'enseignant'; teacherId?: string }
) {
  const inv = await ctx.request<{ userId: string; activationUrl: string }>(
    '/api/school/app/users/invite',
    {
      method: 'POST',
      token: directionToken,
      body: payload,
    }
  );
  assert.equal(inv.status, 201);
  const rawToken = new URL(inv.data.activationUrl).searchParams.get('token')!;
  const act = await ctx.request<{ activated: boolean }>('/api/auth/activate', {
    method: 'POST',
    body: { token: rawToken, password: 'StaffPassword2026!' },
  });
  assert.equal(act.status, 200);

  const login = await ctx.request<{ token: string; user: { id: string; schoolRole: string } }>(
    '/api/auth/school/login',
    {
      method: 'POST',
      body: { email: payload.email, password: 'StaffPassword2026!' },
    }
  );
  assert.equal(login.status, 200);
  return { token: login.data.token, userId: login.data.user.id };
}

async function runCommunicationTests() {
  console.log('🧪 Démarrage des tests Communication (Annonces, Messagerie, Parents, Notifications, Isolation)...');

  const sentEmails: Array<{ to: string; subject: string }> = [];
  const ctx = await startTestServer(async ({ to, subject }) => {
    sentEmails.push({ to, subject });
  });

  try {
    // 0. Super Admin + 2 écoles isolées (Atlas et Horizon)
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: {
        email: 'admin@edusmart.ai',
        password: 'SuperAdminPassword2026!',
        fullName: 'Super Admin',
      },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const atlas = await provisionSchool(ctx, adminToken, {
      name: 'École Atlas',
      email: 'dir@atlas.ma',
    });
    const horizon = await provisionSchool(ctx, adminToken, {
      name: 'École Horizon',
      email: 'dir@horizon.ma',
    });

    // 1. Créer année scolaire, 2 classes, 1 enseignant affecté uniquement à classA, 2 élèves + responsables
    const yearRes = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
      method: 'POST',
      token: atlas.token,
      body: {
        name: '2026-2027',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        activateNow: true,
        createDefaultTerms: true,
      },
    });
    assert.equal(yearRes.status, 201);

    const teacherRes = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: atlas.token,
      body: {
        firstName: 'Nadia',
        lastName: 'Berrada',
        email: 'n.berrada@atlas.ma',
        specialty: 'Mathématiques',
      },
    });
    assert.equal(teacherRes.status, 201);

    const classA = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: atlas.token,
      body: {
        academicYearId: yearRes.data.id,
        name: '6ème A',
        level: 'Collège',
        maxCapacity: 30,
        homeroomTeacherId: teacherRes.data.id,
      },
    });
    assert.equal(classA.status, 201);

    const classB = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: atlas.token,
      body: {
        academicYearId: yearRes.data.id,
        name: 'Terminale B',
        level: 'Lycée',
        maxCapacity: 30,
      },
    });
    assert.equal(classB.status, 201);

    const staffAdmin = await inviteAndActivateStaff(ctx, atlas.token, {
      fullName: 'Karim Admin',
      email: 'admin.atlas@atlas.ma',
      schoolRole: 'administration',
    });
    const staffTeacher = await inviteAndActivateStaff(ctx, atlas.token, {
      fullName: 'Nadia Berrada',
      email: 'n.berrada@atlas.ma',
      schoolRole: 'enseignant',
      teacherId: teacherRes.data.id,
    });

    const studentA = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: atlas.token,
      body: {
        firstName: 'Youssef',
        lastName: 'Amrani',
        guardian: {
          fullName: 'Hassan Amrani',
          relationship: 'Père',
          phone: '+212 6 11 22 33 44',
          email: 'h.amrani@example.com',
        },
        initialEnrollment: {
          academicYearId: yearRes.data.id,
          classId: classA.data.id,
          status: 'confirmee',
        },
      },
    });
    assert.equal(studentA.status, 201);

    const studentB = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: atlas.token,
      body: {
        firstName: 'Salma',
        lastName: 'Tazi',
        guardian: {
          fullName: 'Mounia Tazi',
          relationship: 'Mère',
          phone: '+212 6 55 66 77 88',
          email: 'm.tazi@example.com',
        },
        initialEnrollment: {
          academicYearId: yearRes.data.id,
          classId: classB.data.id,
          status: 'confirmee',
        },
      },
    });
    assert.equal(studentB.status, 201);

    // Enregistrer une absence pour Youssef (studentA)
    const attRes = await ctx.request('/api/school/app/attendance/batch', {
      method: 'PUT',
      token: atlas.token,
      body: {
        classId: classA.data.id,
        attendanceDate: '2026-10-12',
        entries: [{ studentId: studentA.data.id, status: 'absent', reason: 'Non justifiée' }],
      },
    });
    assert.equal(attRes.status, 200);

    // 2. ANNONCES : brouillon -> publication -> ciblage -> RBAC enseignant & admin -> isolation Horizon
    const teacherCreateAnn = await ctx.request('/api/school/app/communication/announcements', {
      method: 'POST',
      token: staffTeacher.token,
      body: {
        title: 'Interdit',
        content: 'Un enseignant ne peut pas publier une annonce officielle.',
        category: 'general',
        status: 'publiee',
        recipients: [{ targetType: 'all' }],
      },
    });
    assert.equal(teacherCreateAnn.status, 403);

    const draftAnn = await ctx.request<{ id: string; status: string }>(
      '/api/school/app/communication/announcements',
      {
        method: 'POST',
        token: staffAdmin.token,
        body: {
          title: 'Réunion parents-professeurs 6ème A',
          content: 'Présence souhaitée le **samedi à 10h**.',
          category: 'reunion',
          status: 'brouillon',
          recipients: [{ targetType: 'class', targetValue: classA.data.id }],
        },
      }
    );
    assert.equal(draftAnn.status, 201);
    assert.equal(draftAnn.data.status, 'brouillon');

    // Enseignant ne voit pas le brouillon
    const teacherListBefore = await ctx.request<{ items: Array<{ id: string }> }>(
      '/api/school/app/communication/announcements',
      { token: staffTeacher.token }
    );
    assert.equal(teacherListBefore.data.items.some((a) => a.id === draftAnn.data.id), false);

    // Administration publie l'annonce
    const pubAnn = await ctx.request<{ id: string; status: string }>(
      `/api/school/app/communication/announcements/${draftAnn.data.id}`,
      {
        method: 'PATCH',
        token: staffAdmin.token,
        body: { status: 'publiee' },
      }
    );
    assert.equal(pubAnn.status, 200);
    assert.equal(pubAnn.data.status, 'publiee');

    // Annonce ciblant uniquement classB (Lycée) — enseignant de 6ème A ne doit PAS la voir
    const otherClassAnn = await ctx.request<{ id: string }>(
      '/api/school/app/communication/announcements',
      {
        method: 'POST',
        token: atlas.token,
        body: {
          title: 'Examens Terminale B',
          content: 'Bac blanc semaine prochaine.',
          category: 'examens',
          status: 'publiee',
          recipients: [{ targetType: 'class', targetValue: classB.data.id }],
        },
      }
    );
    assert.equal(otherClassAnn.status, 201);

    const teacherListAfter = await ctx.request<{ items: Array<{ id: string }> }>(
      '/api/school/app/communication/announcements',
      { token: staffTeacher.token }
    );
    assert.equal(teacherListAfter.data.items.some((a) => a.id === draftAnn.data.id), true);
    assert.equal(teacherListAfter.data.items.some((a) => a.id === otherClassAnn.data.id), false);

    // Administration ne peut pas archiver (Direction uniquement)
    const adminArchive = await ctx.request(
      `/api/school/app/communication/announcements/${draftAnn.data.id}`,
      { method: 'PATCH', token: staffAdmin.token, body: { status: 'archivee' } }
    );
    assert.equal(adminArchive.status, 403);

    // Direction archive avec succès
    const dirArchive = await ctx.request<{ status: string }>(
      `/api/school/app/communication/announcements/${draftAnn.data.id}`,
      { method: 'PATCH', token: atlas.token, body: { status: 'archivee' } }
    );
    assert.equal(dirArchive.status, 200);
    assert.equal(dirArchive.data.status, 'archivee');

    // Isolation multi-tenant : Horizon ne peut pas accéder aux annonces d'Atlas
    const horizonReadAtlas = await ctx.request(
      `/api/school/app/communication/announcements/${otherClassAnn.data.id}`,
      { token: horizon.token }
    );
    assert.equal(horizonReadAtlas.status, 404);

    // 3. MESSAGERIE INTERNE : création, non-lus, réponse, non-participant rejeté, archivage
    const convCreate = await ctx.request<{
      conversation: { id: string };
      messages: Array<{ id: string }>;
    }>('/api/school/app/communication/conversations', {
      method: 'POST',
      token: atlas.token,
      body: {
        subject: 'Suivi absence Youssef',
        body: 'Merci de faire un point avec la famille cette semaine.',
        participantUserIds: [staffTeacher.userId],
        studentId: studentA.data.id,
      },
    });
    assert.equal(convCreate.status, 201);
    const convId = convCreate.data.conversation.id;

    // Enseignant a 1 non-lu et 1 notification
    const teacherConvs = await ctx.request<{
      items: Array<{ id: string; my_unread_count: number }>;
      totalUnread: number;
    }>('/api/school/app/communication/conversations', { token: staffTeacher.token });
    assert.equal(teacherConvs.data.totalUnread, 1);

    // Non-participant (staffAdmin) rejeté (403) et Horizon rejeté (404)
    const nonPartRead = await ctx.request(
      `/api/school/app/communication/conversations/${convId}`,
      { token: staffAdmin.token }
    );
    assert.equal(nonPartRead.status, 403);

    const crossTenantConv = await ctx.request(
      `/api/school/app/communication/conversations/${convId}`,
      { token: horizon.token }
    );
    assert.equal(crossTenantConv.status, 404);

    // Enseignant lit puis répond
    const teacherOpen = await ctx.request<{ messages: Array<{ body: string }> }>(
      `/api/school/app/communication/conversations/${convId}`,
      { token: staffTeacher.token }
    );
    assert.equal(teacherOpen.status, 200);
    assert.equal(teacherOpen.data.messages.length, 1);

    const teacherReply = await ctx.request<{ messages: Array<{ body: string }> }>(
      `/api/school/app/communication/conversations/${convId}/messages`,
      {
        method: 'POST',
        token: staffTeacher.token,
        body: { body: 'Bien reçu, j’appelle le père aujourd’hui.' },
      }
    );
    assert.equal(teacherReply.status, 201);
    assert.equal(teacherReply.data.messages.length, 2);

    // Enseignant ne peut pas démarrer une conversation avec un responsable d'élève hors de ses classes
    const dirAtlas = await ctx.request<{
      studentsWithGuardians: Array<{ id: string; guardians: Array<{ id: string }> }>;
    }>('/api/school/app/communication/directory', { token: atlas.token });
    const stuAData = dirAtlas.data.studentsWithGuardians.find((s) => s.id === studentA.data.id)!;
    const stuBData = dirAtlas.data.studentsWithGuardians.find((s) => s.id === studentB.data.id)!;

    const forbiddenTeacherGuardianThread = await ctx.request(
      '/api/school/app/communication/conversations',
      {
        method: 'POST',
        token: staffTeacher.token,
        body: {
          subject: 'Hors périmètre',
          body: 'Test',
          guardianIds: [stuBData.guardians[0].id],
        },
      }
    );
    assert.equal(forbiddenTeacherGuardianThread.status, 403);

    // 4. COMMUNICATIONS PARENTS : contexte réel, portail_parents, email réel, sms honnête (échec), RBAC
    const studentCtx = await ctx.request<{ absences: Array<{ id: string; attendance_date: string }> }>(
      `/api/school/app/communication/students/${studentA.data.id}/context`,
      { token: staffTeacher.token }
    );
    assert.equal(studentCtx.status, 200);
    assert.equal(studentCtx.data.absences.length, 1);

    // Envoi Portail parents (réussi en base)
    const pcommPortal = await ctx.request<{ id: string; status: string }>(
      '/api/school/app/communication/parents',
      {
        method: 'POST',
        token: staffTeacher.token,
        body: {
          studentId: studentA.data.id,
          guardianId: stuAData.guardians[0].id,
          type: 'absence',
          channel: 'portail_parents',
          templateCode: 'absence',
          subject: 'Information concernant une absence',
          message: 'Youssef a été absent le 2026-10-12.',
          relatedEntityType: 'attendance',
          relatedEntityId: studentCtx.data.absences[0].id,
          relatedSummary: 'Absence du 2026-10-12',
        },
      }
    );
    assert.equal(pcommPortal.status, 201);
    assert.equal(pcommPortal.data.status, 'envoye');

    // Envoi Email réel via customTransport
    const pcommEmail = await ctx.request<{ id: string; status: string }>(
      '/api/school/app/communication/parents',
      {
        method: 'POST',
        token: atlas.token,
        body: {
          studentId: studentA.data.id,
          guardianId: stuAData.guardians[0].id,
          type: 'reunion',
          channel: 'email',
          subject: 'Invitation à une réunion',
          message: 'Rendez-vous pédagogique vendredi à 16h.',
        },
      }
    );
    assert.equal(pcommEmail.status, 201);
    assert.equal(pcommEmail.data.status, 'envoye');
    assert.equal(sentEmails.some((e) => e.to === 'h.amrani@example.com'), true);

    // Envoi SMS : jamais simulé comme réussi !
    const pcommSms = await ctx.request<{ id: string; status: string; error_reason: string }>(
      '/api/school/app/communication/parents',
      {
        method: 'POST',
        token: atlas.token,
        body: {
          studentId: studentA.data.id,
          guardianId: stuAData.guardians[0].id,
          type: 'info_administrative',
          channel: 'sms',
          subject: 'Information SMS',
          message: 'Test de non-simulation SMS.',
        },
      }
    );
    assert.equal(pcommSms.status, 201);
    assert.equal(pcommSms.data.status, 'echec');
    assert.ok(pcommSms.data.error_reason.includes('SMS'));

    // Enseignant interdit de rappel_paiement et interdit sur élève de classB
    const teacherPaymentReminder = await ctx.request('/api/school/app/communication/parents', {
      method: 'POST',
      token: staffTeacher.token,
      body: {
        studentId: studentA.data.id,
        guardianId: stuAData.guardians[0].id,
        type: 'rappel_paiement',
        channel: 'portail_parents',
        subject: 'Rappel paiement',
        message: 'Interdit pour enseignant.',
      },
    });
    assert.equal(teacherPaymentReminder.status, 403);

    const teacherOutOfScope = await ctx.request('/api/school/app/communication/parents', {
      method: 'POST',
      token: staffTeacher.token,
      body: {
        studentId: studentB.data.id,
        guardianId: stuBData.guardians[0].id,
        type: 'absence',
        channel: 'portail_parents',
        subject: 'Absence',
        message: 'Hors périmètre enseignant.',
      },
    });
    assert.equal(teacherOutOfScope.status, 403);

    // Vérifier notifications persistées et marquage lu
    const dirNotifs = await ctx.request<{
      items: Array<{ id: string; type: string; is_read: number }>;
      unreadCount: number;
    }>('/api/school/app/communication/notifications', { token: atlas.token });
    assert.equal(dirNotifs.status, 200);
    assert.ok(dirNotifs.data.unreadCount >= 2);
    assert.equal(
      dirNotifs.data.items.some((n) => n.type === 'parent_communication_failed'),
      true
    );
    assert.equal(
      dirNotifs.data.items.some((n) => n.type === 'message_reply'),
      true
    );

    const markAll = await ctx.request('/api/school/app/communication/notifications/read-all', {
      method: 'POST',
      token: atlas.token,
    });
    assert.equal(markAll.status, 200);

    const dirNotifsAfter = await ctx.request<{ unreadCount: number }>(
      '/api/school/app/communication/notifications',
      { token: atlas.token }
    );
    assert.equal(dirNotifsAfter.data.unreadCount, 0);

    // Horizon ne voit aucune notification ni communication d'Atlas
    const horizonPcomms = await ctx.request<{ items: unknown[] }>(
      '/api/school/app/communication/parents',
      { token: horizon.token }
    );
    assert.equal(horizonPcomms.data.items.length, 0);

    // 5. Test honnête : Email sans transport configuré -> status 'echec' (jamais simulé)
    const ctxNoEmail = await startTestServer();
    try {
      const claim2 = await ctxNoEmail.request<{ token: string }>('/api/admin/auth/claim', {
        method: 'POST',
        body: {
          email: 'admin2@edusmart.ai',
          password: 'SuperAdminPassword2026!',
          fullName: 'Super Admin',
        },
      });
      const sch = await provisionSchool(ctxNoEmail, claim2.data.token, {
        name: 'École Sans SMTP',
        email: 'dir@nosmtp.ma',
      });
      const yr = await ctxNoEmail.request<{ id: string }>('/api/school/app/academic-years', {
        method: 'POST',
        token: sch.token,
        body: { name: '2026-2027', startDate: '2026-09-01', endDate: '2027-06-30', activateNow: true },
      });
      const cls = await ctxNoEmail.request<{ id: string }>('/api/school/app/classes', {
        method: 'POST',
        token: sch.token,
        body: { academicYearId: yr.data.id, name: '5ème A', level: 'Collège', maxCapacity: 25 },
      });
      const stu = await ctxNoEmail.request<{ id: string }>('/api/school/app/students', {
        method: 'POST',
        token: sch.token,
        body: {
          firstName: 'Lina',
          lastName: 'Chraibi',
          guardian: { fullName: 'Nabil Chraibi', relationship: 'Père', phone: '0600000000', email: 'nabil@example.com' },
          initialEnrollment: { academicYearId: yr.data.id, classId: cls.data.id, status: 'confirmee' },
        },
      });
      const dirNoEmail = await ctxNoEmail.request<{
        studentsWithGuardians: Array<{ id: string; guardians: Array<{ id: string }> }>;
        capabilities: { emailConfigured: boolean; smsConfigured: boolean };
      }>('/api/school/app/communication/directory', { token: sch.token });
      assert.equal(dirNoEmail.data.capabilities.emailConfigured, false);
      assert.equal(dirNoEmail.data.capabilities.smsConfigured, false);

      const failEmail = await ctxNoEmail.request<{ status: string; error_reason: string }>(
        '/api/school/app/communication/parents',
        {
          method: 'POST',
          token: sch.token,
          body: {
            studentId: stu.data.id,
            guardianId: dirNoEmail.data.studentsWithGuardians[0].guardians[0].id,
            type: 'info_administrative',
            channel: 'email',
            subject: 'Test sans SMTP',
            message: 'Ne doit jamais simuler un envoi réussi.',
          },
        }
      );
      assert.equal(failEmail.status, 201);
      assert.equal(failEmail.data.status, 'echec');
      assert.ok(failEmail.data.error_reason.includes('non configuré'));
    } finally {
      await ctxNoEmail.close();
    }

    console.log('✅ Tous les tests Communication (Annonces, Messagerie, Parents, Notifications, Isolation) ont réussi.');
  } finally {
    await ctx.close();
  }
}

runCommunicationTests().catch((err) => {
  console.error('❌ Échec test Communication :', err);
  process.exit(1);
});
