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
  ): Promise<{ status: number; data: T; contentType: string | null; rawBuffer?: Buffer }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const resp = await fetch(`${baseUrl}${path}`, {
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
    request,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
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

async function run() {
  const ctx = await startTestServer();

  try {
    // 1. Setup Super Admin + 2 écoles isolées
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: { email: 'root@edusmart.test', password: 'SuperPassword123!', fullName: 'Super Admin' },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const schoolA = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Lycée Atlas',
      email: 'dir@atlas.test',
    });
    const schoolB = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Collège Horizon',
      email: 'dir@horizon.test',
    });

    // 2. Année scolaire + Trimestres + Classes + Matière + Enseignants + Élèves
    const yearRes = await ctx.request<{ id: string }>(
      '/api/school/app/academic-years',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          name: '2026-2027',
          startDate: '2026-09-01',
          endDate: '2027-06-30',
          activateNow: true,
          createDefaultTerms: true,
        },
      }
    );
    assert.equal(yearRes.status, 201);
    const yearId = yearRes.data.id;

    const yearsList = await ctx.request<{
      items: Array<{ id: string; terms: Array<{ id: string; name: string }> }>;
    }>('/api/school/app/academic-years', { token: schoolA.token });
    assert.equal(yearsList.status, 200);
    const termId = yearsList.data.items[0].terms[0].id;

    const t1 = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Karim',
        lastName: 'Prof6A',
        email: 'karim.6a@atlas.test',
        specialty: 'Mathématiques',
        levels: ['Collège'],
      },
    });
    assert.equal(t1.status, 201);

    const t2 = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Salma',
        lastName: 'Prof6B',
        email: 'salma.6b@atlas.test',
        specialty: 'Physique',
        levels: ['Collège'],
      },
    });
    assert.equal(t2.status, 201);

    const class6A = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        name: '6ème A',
        level: 'Collège',
        homeroomTeacherId: t1.data.id,
        maxCapacity: 30,
      },
    });
    assert.equal(class6A.status, 201);

    const class6B = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        name: '6ème B',
        level: 'Collège',
        homeroomTeacherId: t2.data.id,
        maxCapacity: 30,
      },
    });
    assert.equal(class6B.status, 201);

    const mathSub = await ctx.request<{ id: string }>('/api/school/app/pedagogy/subjects', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: 'Mathématiques',
        code: 'MATH',
        level: 'Collège',
        coefficient: 4,
        teacherId: t1.data.id,
        academicYearId: yearId,
      },
    });
    assert.equal(mathSub.status, 201);

    const assignSub = await ctx.request(
      `/api/school/app/pedagogy/subjects/${mathSub.data.id}/assign-class`,
      {
        method: 'PUT',
        token: schoolA.token,
        body: {
          academicYearId: yearId,
          classId: class6A.data.id,
          teacherId: t1.data.id,
          coefficient: 4,
        },
      }
    );
    assert.equal(assignSub.status, 200);

    // Élève 1 (6A, enfant du parent P1), Élève 2 (6A, autre famille), Élève 3 (6B)
    const s1 = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Yanis',
        lastName: 'Bennani',
        initialEnrollment: { academicYearId: yearId, classId: class6A.data.id, status: 'confirmee' },
        guardian: {
          fullName: 'Nadia Bennani',
          relationship: 'Mère',
          phone: '+212 6 00 00 00 01',
          email: 'nadia.parent@atlas.test',
        },
      },
    });
    assert.equal(s1.status, 201);

    const s2 = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Omar',
        lastName: 'Alami',
        initialEnrollment: { academicYearId: yearId, classId: class6A.data.id, status: 'confirmee' },
        guardian: {
          fullName: 'Hassan Alami',
          relationship: 'Père',
          phone: '+212 6 00 00 00 02',
          email: 'hassan.parent@atlas.test',
        },
      },
    });
    assert.equal(s2.status, 201);

    const s3 = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Lina',
        lastName: 'Tazi',
        initialEnrollment: { academicYearId: yearId, classId: class6B.data.id, status: 'confirmee' },
      },
    });
    assert.equal(s3.status, 201);

    // 3. Invitations & validations Administration
    // Parent sans élève -> 400
    const badParentInvite = await ctx.request('/api/school/app/users/invite', {
      method: 'POST',
      token: schoolA.token,
      body: {
        fullName: 'Parent Sans Enfant',
        email: 'noparent@atlas.test',
        schoolRole: 'parent',
        studentIds: [],
      },
    });
    assert.equal(badParentInvite.status, 400);

    // Invitation Enseignant T1 & T2
    const invT1 = await ctx.request<{ userId: string; activationUrl: string }>(
      '/api/school/app/users/invite',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          fullName: 'Karim Prof6A',
          email: 'karim.6a@atlas.test',
          schoolRole: 'enseignant',
          teacherId: t1.data.id,
        },
      }
    );
    assert.equal(invT1.status, 201);

    // Doublon enseignant déjà lié -> 409
    const dupT1 = await ctx.request('/api/school/app/users/invite', {
      method: 'POST',
      token: schoolA.token,
      body: {
        fullName: 'Doublon Karim',
        email: 'karim2@atlas.test',
        schoolRole: 'enseignant',
        teacherId: t1.data.id,
      },
    });
    assert.equal(dupT1.status, 409);

    const invT2 = await ctx.request<{ userId: string; activationUrl: string }>(
      '/api/school/app/users/invite',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          fullName: 'Salma Prof6B',
          email: 'salma.6b@atlas.test',
          schoolRole: 'enseignant',
          teacherId: t2.data.id,
        },
      }
    );
    assert.equal(invT2.status, 201);

    // Activation T1 et T2
    await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: {
        token: new URL(invT1.data.activationUrl).searchParams.get('token'),
        password: 'TeacherPassword2026!',
      },
    });
    await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: {
        token: new URL(invT2.data.activationUrl).searchParams.get('token'),
        password: 'TeacherPassword2026!',
      },
    });

    // Invitation Parent P1 avec test Renvoyer invitation (invalidation ancien jeton)
    const invP1 = await ctx.request<{ schoolUserId: string; userId: string; activationUrl: string }>(
      '/api/school/app/users/invite',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          fullName: 'Nadia Bennani',
          email: 'nadia.parent@atlas.test',
          schoolRole: 'parent',
          studentIds: [s1.data.id],
          relationship: 'Mère',
        },
      }
    );
    assert.equal(invP1.status, 201);
    const oldP1Token = new URL(invP1.data.activationUrl).searchParams.get('token')!;

    const resendP1 = await ctx.request<{ activationUrl: string }>(
      `/api/school/app/users/${invP1.data.schoolUserId}/resend-invitation`,
      { method: 'POST', token: schoolA.token }
    );
    assert.equal(resendP1.status, 200);
    const newP1Token = new URL(resendP1.data.activationUrl).searchParams.get('token')!;
    assert.notEqual(oldP1Token, newP1Token);

    // L'ancien token ne doit plus fonctionner
    const oldVerify = await ctx.request(
      `/api/auth/invitation?token=${encodeURIComponent(oldP1Token)}&purpose=account_activation`
    );
    assert.equal(oldVerify.status, 410);

    // Activation avec le nouveau token, puis réutilisation bloquée (410)
    const actP1 = await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: newP1Token, password: 'ParentPassword2026!' },
    });
    assert.equal(actP1.status, 200);

    const reuseP1 = await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: newP1Token, password: 'ParentPassword2026!' },
    });
    assert.equal(reuseP1.status, 410);

    // Connexions Parent & Enseignant + vérification rôle retourné
    const p1Login = await ctx.request<{
      token: string;
      user: { id: string; schoolRole: string };
    }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'nadia.parent@atlas.test', password: 'ParentPassword2026!' },
    });
    assert.equal(p1Login.status, 200);
    assert.equal(p1Login.data.user.schoolRole, 'parent');
    const p1Token = p1Login.data.token;

    const p1Me = await ctx.request<{
      classes: unknown[];
      students: unknown[];
    }>('/api/school/me', { token: p1Token });
    assert.equal(p1Me.status, 200);
    assert.equal(p1Me.data.classes.length, 0);
    assert.equal(p1Me.data.students.length, 0);

    // Changement de mot de passe Parent + reconnexion
    const badPwdChange = await ctx.request('/api/auth/school/change-password', {
      method: 'POST',
      token: p1Token,
      body: { currentPassword: 'WrongPassword!', newPassword: 'NewParentPassword2026!' },
    });
    assert.equal(badPwdChange.status, 401);

    const okPwdChange = await ctx.request('/api/auth/school/change-password', {
      method: 'POST',
      token: p1Token,
      body: { currentPassword: 'ParentPassword2026!', newPassword: 'NewParentPassword2026!' },
    });
    assert.equal(okPwdChange.status, 200);

    const p1ReLogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'nadia.parent@atlas.test', password: 'NewParentPassword2026!' },
    });
    assert.equal(p1ReLogin.status, 200);
    const p1ActiveToken = p1ReLogin.data.token;

    const t1Login = await ctx.request<{
      token: string;
      user: { id: string; schoolRole: string };
    }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'karim.6a@atlas.test', password: 'TeacherPassword2026!' },
    });
    assert.equal(t1Login.status, 200);
    assert.equal(t1Login.data.user.schoolRole, 'enseignant');
    const t1Token = t1Login.data.token;

    // 4. Isolation stricte Parent & Enseignant sur routes non autorisées
    assert.equal(
      (await ctx.request('/api/school/app/students', { token: p1ActiveToken })).status,
      403
    );
    assert.equal(
      (await ctx.request('/api/school/app/tuition/charges', { token: p1ActiveToken })).status,
      403
    );
    assert.equal(
      (await ctx.request('/api/teacher/dashboard', { token: p1ActiveToken })).status,
      403
    );
    assert.equal((await ctx.request('/api/school/export', { token: p1ActiveToken })).status, 403);
    assert.equal(
      (await ctx.request('/api/school/app/users', { token: t1Token })).status,
      403
    );
    assert.equal(
      (await ctx.request('/api/school/app/tuition/charges', { token: t1Token })).status,
      403
    );
    assert.equal((await ctx.request('/api/parent/children', { token: t1Token })).status, 403);

    // 5. Portail Enseignant : classes affectées uniquement + blocage 6B
    const t1Classes = await ctx.request<{ items: Array<{ id: string }> }>('/api/teacher/classes', {
      token: t1Token,
    });
    assert.equal(t1Classes.status, 200);
    assert.equal(t1Classes.data.items.length, 1);
    assert.equal(t1Classes.data.items[0].id, class6A.data.id);

    const roster6A = await ctx.request<{ students: Array<{ id: string }> }>(
      `/api/teacher/classes/${class6A.data.id}/roster`,
      { token: t1Token }
    );
    assert.equal(roster6A.status, 200);
    assert.equal(roster6A.data.students.length, 2);

    const roster6BForbidden = await ctx.request(
      `/api/teacher/classes/${class6B.data.id}/roster`,
      { token: t1Token }
    );
    assert.equal(roster6BForbidden.status, 403);

    // 6. Notes brouillon vs publiées + Bulletins brouillon vs validés + PDF
    const asmtPub = await ctx.request<{ id: string }>('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      token: t1Token,
      body: {
        academicYearId: yearId,
        termId,
        classId: class6A.data.id,
        subjectId: mathSub.data.id,
        assessmentTypeCode: 'devoir_surveille',
        title: 'DS1 Publié',
        assessmentDate: '2026-10-10',
        maxScale: 20,
        coefficient: 1,
      },
    });
    assert.equal(asmtPub.status, 201);

    const asmtDraft = await ctx.request<{ id: string }>('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      token: t1Token,
      body: {
        academicYearId: yearId,
        termId,
        classId: class6A.data.id,
        subjectId: mathSub.data.id,
        assessmentTypeCode: 'controle_continu',
        title: 'Contrôle Brouillon Secret',
        assessmentDate: '2026-10-12',
        maxScale: 20,
        coefficient: 1,
        status: 'brouillon',
      },
    });
    assert.equal(asmtDraft.status, 201);

    // T1 saisit 16 sur DS1 (et soumet pour validation -> status = 'terminee') et 4 sur Brouillon
    const savePub = await ctx.request(
      `/api/school/app/pedagogy/assessments/${asmtPub.data.id}/grades`,
      {
        method: 'PUT',
        token: t1Token,
        body: {
          entries: [
            { studentId: s1.data.id, score: 16, statusFlag: 'graded', observation: 'Très bien' },
            { studentId: s2.data.id, score: 12, statusFlag: 'graded' },
          ],
          submitForValidation: true,
        },
      }
    );
    assert.equal(savePub.status, 200);

    const saveDraft = await ctx.request(
      `/api/school/app/pedagogy/assessments/${asmtDraft.data.id}/grades`,
      {
        method: 'PUT',
        token: t1Token,
        body: {
          entries: [{ studentId: s1.data.id, score: 4, statusFlag: 'graded' }],
          submitForValidation: false,
        },
      }
    );
    assert.equal(saveDraft.status, 200);

    // Direction valide et verrouille DS1 -> Enseignant ne peut plus modifier DS1 (403)
    const validateAsmt = await ctx.request(
      `/api/school/app/pedagogy/assessments/${asmtPub.data.id}/validate`,
      { method: 'POST', token: schoolA.token }
    );
    assert.equal(validateAsmt.status, 200);

    const teacherEditLocked = await ctx.request(
      `/api/school/app/pedagogy/assessments/${asmtPub.data.id}/grades`,
      {
        method: 'PUT',
        token: t1Token,
        body: { entries: [{ studentId: s1.data.id, score: 19, statusFlag: 'graded' }] },
      }
    );
    assert.equal(teacherEditLocked.status, 403);

    // Parent P1 vérifie : ne voit QUE DS1 (16), JAMAIS le brouillon (4), ni élève 2!
    const p1Children = await ctx.request<{ children: Array<{ student_id: string }> }>(
      '/api/parent/children',
      { token: p1ActiveToken }
    );
    assert.equal(p1Children.status, 200);
    assert.equal(p1Children.data.children.length, 1);
    assert.equal(p1Children.data.children[0].student_id, s1.data.id);

    const p1OtherChild = await ctx.request(`/api/parent/grades?studentId=${s2.data.id}`, {
      token: p1ActiveToken,
    });
    assert.equal(p1OtherChild.status, 403);

    const p1Grades = await ctx.request<{
      grades: Array<{ assessment_title: string; score: number }>;
      generalAverage: number | null;
    }>(`/api/parent/grades?studentId=${s1.data.id}`, { token: p1ActiveToken });
    assert.equal(p1Grades.status, 200);
    assert.equal(p1Grades.data.grades.length, 1);
    assert.equal(p1Grades.data.grades[0].assessment_title, 'DS1 Publié');
    assert.equal(p1Grades.data.grades[0].score, 16);
    assert.equal(p1Grades.data.generalAverage, 16);

    // Génération des bulletins -> encore brouillon -> invisibles & PDF bloqué 403 côté Parent
    const genRc = await ctx.request<{ generatedIds: string[] }>(
      '/api/school/app/pedagogy/report-cards/generate',
      {
        method: 'POST',
        token: schoolA.token,
        body: { academicYearId: yearId, termId, classId: class6A.data.id },
      }
    );
    assert.equal(genRc.status, 201);

    const rcListAdmin = await ctx.request<{ items: Array<{ id: string; student_id: string }> }>(
      `/api/school/app/pedagogy/report-cards?academicYearId=${yearId}&termId=${termId}&classId=${class6A.data.id}`,
      { token: schoolA.token }
    );
    const s1RcId = rcListAdmin.data.items.find((r) => r.student_id === s1.data.id)!.id;

    const p1RcDraft = await ctx.request<{ items: unknown[] }>(
      `/api/parent/report-cards?studentId=${s1.data.id}`,
      { token: p1ActiveToken }
    );
    assert.equal(p1RcDraft.status, 200);
    assert.equal(p1RcDraft.data.items.length, 0);

    const p1PdfDraft = await ctx.request(`/api/parent/report-cards/${s1RcId}/pdf`, {
      token: p1ActiveToken,
    });
    assert.equal(p1PdfDraft.status, 403);

    // Direction valide le bulletin -> Parent peut le lire et télécharger son PDF
    const valRc = await ctx.request(`/api/school/app/pedagogy/report-cards/${s1RcId}/validate`, {
      method: 'POST',
      token: schoolA.token,
    });
    assert.equal(valRc.status, 200);

    const p1RcValidated = await ctx.request<{ items: Array<{ id: string }> }>(
      `/api/parent/report-cards?studentId=${s1.data.id}`,
      { token: p1ActiveToken }
    );
    assert.equal(p1RcValidated.status, 200);
    assert.equal(p1RcValidated.data.items.length, 1);

    const p1PdfValid = await ctx.request(`/api/parent/report-cards/${s1RcId}/pdf`, {
      token: p1ActiveToken,
    });
    assert.equal(p1PdfValid.status, 200);
    assert.ok(p1PdfValid.rawBuffer?.toString('utf8', 0, 5) === '%PDF-');

    // 7. Absences + Justificatif parent -> Approbation Admin -> Mise à jour attendance_records
    const attSave = await ctx.request('/api/school/app/attendance/batch', {
      method: 'PUT',
      token: t1Token,
      body: {
        classId: class6A.data.id,
        attendanceDate: '2026-10-15',
        entries: [
          { studentId: s1.data.id, status: 'absent', reason: 'Non signalé', justified: false },
          { studentId: s2.data.id, status: 'present', justified: false },
        ],
      },
    });
    assert.equal(attSave.status, 200);

    const p1Att = await ctx.request<{
      records: Array<{ id: string; justified: number }>;
    }>(`/api/parent/attendance?studentId=${s1.data.id}`, { token: p1ActiveToken });
    assert.equal(p1Att.status, 200);
    assert.equal(p1Att.data.records.length, 1);
    assert.equal(p1Att.data.records[0].justified, 0);

    const submitJust = await ctx.request<{ id: string }>('/api/parent/justifications', {
      method: 'POST',
      token: p1ActiveToken,
      body: {
        studentId: s1.data.id,
        attendanceRecordId: p1Att.data.records[0].id,
        absenceDate: '2026-10-15',
        reason: 'Certificat médical fourni',
      },
    });
    assert.equal(submitJust.status, 201);

    // Approbation par la Direction
    const approveJust = await ctx.request(
      `/api/school/app/attendance/justifications/${submitJust.data.id}`,
      {
        method: 'PATCH',
        token: schoolA.token,
        body: { status: 'approved', reviewNote: 'Certificat accepté' },
      }
    );
    assert.equal(approveJust.status, 200);

    const p1AttAfter = await ctx.request<{
      records: Array<{ justified: number }>;
      justifications: Array<{ status: string }>;
    }>(`/api/parent/attendance?studentId=${s1.data.id}`, { token: p1ActiveToken });
    assert.equal(p1AttAfter.data.records[0].justified, 1);
    assert.equal(p1AttAfter.data.justifications[0].status, 'approved');

    // 8. Devoirs & Emploi du temps + Scolarité & Reçu
    await ctx.request('/api/school/app/pedagogy/homework', {
      method: 'POST',
      token: t1Token,
      body: {
        academicYearId: yearId,
        classId: class6A.data.id,
        subjectId: mathSub.data.id,
        title: 'Devoir Brouillon',
        dueDate: '2026-10-20',
        status: 'draft',
      },
    });
    await ctx.request('/api/school/app/pedagogy/homework', {
      method: 'POST',
      token: t1Token,
      body: {
        academicYearId: yearId,
        classId: class6A.data.id,
        subjectId: mathSub.data.id,
        title: 'Exercices Chapitre 1',
        dueDate: '2026-10-21',
        status: 'published',
      },
    });

    const p1Hw = await ctx.request<{ items: Array<{ title: string }> }>(
      `/api/parent/homework?studentId=${s1.data.id}`,
      { token: p1ActiveToken }
    );
    assert.equal(p1Hw.status, 200);
    assert.equal(p1Hw.data.items.length, 1);
    assert.equal(p1Hw.data.items[0].title, 'Exercices Chapitre 1');

    // Scolarité : échéance + paiement + reçu
    const feeType = await ctx.request<{ id: string }>('/api/school/app/tuition/fee-types', {
      method: 'POST',
      token: schoolA.token,
      body: { name: 'Frais scolarité T1', category: 'tuition', defaultAmount: 2500 },
    });
    assert.equal(feeType.status, 201);

    const chargeS1 = await ctx.request<{ createdIds: string[] }>('/api/school/app/tuition/charges', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        studentId: s1.data.id,
        feeTypeId: feeType.data.id,
        label: 'Scolarité Trimestre 1',
        dueDate: '2026-10-05',
        baseAmount: 2500,
      },
    });
    assert.equal(chargeS1.status, 201);

    const payS1 = await ctx.request<{ paymentId: string }>('/api/school/app/tuition/payments', {
      method: 'POST',
      token: schoolA.token,
      body: {
        chargeId: chargeS1.data.createdIds[0],
        amount: 1500,
        paymentMethod: 'virement',
        paymentDate: '2026-10-02',
      },
    });
    assert.equal(payS1.status, 201);

    const p1Fin = await ctx.request<{
      totals: { totalBilled: number; totalPaid: number; remainingAmount: number };
      payments: Array<{ id: string }>;
    }>(`/api/parent/finance?studentId=${s1.data.id}`, { token: p1ActiveToken });
    assert.equal(p1Fin.status, 200);
    assert.equal(p1Fin.data.totals.totalBilled, 2500);
    assert.equal(p1Fin.data.totals.totalPaid, 1500);
    assert.equal(p1Fin.data.totals.remainingAmount, 1000);
    assert.equal(p1Fin.data.payments.length, 1);

    const p1Receipt = await ctx.request(
      `/api/parent/finance/receipts/${p1Fin.data.payments[0].id}`,
      { token: p1ActiveToken }
    );
    assert.equal(p1Receipt.status, 200);

    // 9. Communication Parent : Annonces filtrées + Annuaire professeurs restreint aux profs de son enfant
    await ctx.request('/api/school/app/communication/announcements', {
      method: 'POST',
      token: schoolA.token,
      body: {
        title: 'Réunion Parents',
        content: 'Bienvenue aux parents.',
        category: 'reunion',
        status: 'publiee',
        recipients: [{ targetType: 'parents' }],
      },
    });
    await ctx.request('/api/school/app/communication/announcements', {
      method: 'POST',
      token: schoolA.token,
      body: {
        title: 'Note interne Enseignants',
        content: 'Réservé aux profs.',
        category: 'general',
        status: 'publiee',
        recipients: [{ targetType: 'teachers' }],
      },
    });

    const p1Ann = await ctx.request<{ items: Array<{ title: string }> }>(
      '/api/school/app/communication/announcements',
      { token: p1ActiveToken }
    );
    assert.equal(p1Ann.status, 200);
    assert.equal(p1Ann.data.items.length, 1);
    assert.equal(p1Ann.data.items[0].title, 'Réunion Parents');

    const p1Dir = await ctx.request<{ users: Array<{ user_id: string }> }>(
      '/api/school/app/communication/directory',
      { token: p1ActiveToken }
    );
    assert.equal(p1Dir.status, 200);
    const dirIds = new Set(p1Dir.data.users.map((u) => u.user_id));
    assert.ok(dirIds.has(invT1.data.userId));
    assert.ok(!dirIds.has(invT2.data.userId));

    // Parent bloqué s'il essaie de contacter T2 (prof de 6B)
    const msgT2Blocked = await ctx.request('/api/school/app/communication/conversations', {
      method: 'POST',
      token: p1ActiveToken,
      body: {
        subject: 'Question',
        body: 'Bonjour',
        participantUserIds: [invT2.data.userId],
      },
    });
    assert.equal(msgT2Blocked.status, 403);

    // Parent autorisé à contacter T1 (prof de 6A)
    const msgT1Ok = await ctx.request('/api/school/app/communication/conversations', {
      method: 'POST',
      token: p1ActiveToken,
      body: {
        subject: 'Suivi Yanis',
        body: 'Bonjour professeur',
        participantUserIds: [invT1.data.userId],
      },
    });
    assert.equal(msgT1Ok.status, 201);

    // 10. Isolation inter-tenant École B
    const bOnA = await ctx.request(`/api/parent/children`, { token: schoolB.token });
    assert.equal(bOnA.status, 403);

    // 11. Désactivation utilisateur -> invalidation immédiate de session
    const disableP1 = await ctx.request(`/api/school/app/users/${invP1.data.schoolUserId}`, {
      method: 'PATCH',
      token: schoolA.token,
      body: { status: 'inactive' },
    });
    assert.equal(disableP1.status, 200);

    const p1AfterDisable = await ctx.request('/api/parent/children', { token: p1ActiveToken });
    assert.ok(p1AfterDisable.status === 401 || p1AfterDisable.status === 403);

    console.log('ALL PORTAL TESTS PASSED!');
  } finally {
    await ctx.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
