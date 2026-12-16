import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';
import { buildXlsxBuffer } from '../server/spreadsheetParser.ts';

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

  async function request<T = Record<string, unknown>>(
    path: string,
    options: { method?: string; body?: unknown; token?: string } = {}
  ): Promise<{
    status: number;
    data: T;
    contentType: string | null;
    rawBuffer?: Buffer;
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
    if (
      contentType &&
      (contentType.includes('spreadsheetml') ||
        contentType.includes('text/csv') ||
        contentType.includes('application/octet-stream'))
    ) {
      const buf = Buffer.from(await resp.arrayBuffer());
      return {
        status: resp.status,
        data: {} as T,
        contentType,
        rawBuffer: buf,
        rawText: buf.toString('utf8'),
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
        phone: '+212 5 22 00 11 22',
        city: 'Casablanca',
        planCode: 'business',
        billingCadence: 'annuel',
        startDate: today,
        renewalDate: nextYear,
        paymentStatus: 'paye',
      },
    }
  );
  assert.equal(conv.status, 201, `Convert failed for ${params.name}`);
  const rawToken = new URL(conv.data.activationUrl).searchParams.get('token')!;
  const act = await ctx.request('/api/auth/activate', {
    method: 'POST',
    body: { token: rawToken, password: 'SecurePassword2026!' },
  });
  assert.equal(act.status, 200);
  const login = await ctx.request<{ token: string; user: { id: string } }>('/api/auth/school/login', {
    method: 'POST',
    body: { email: params.email, password: 'SecurePassword2026!' },
  });
  assert.equal(login.status, 200);
  return { token: login.data.token, tenantId: conv.data.tenantId, userId: login.data.user.id };
}

async function run() {
  console.log('🧪 Démarrage des tests Refonte Gestion scolaire (CRUD, gardes, imports stricts, RBAC, isolation)...');
  const ctx = await startTestServer();
  try {
    // 0. Super Admin + 2 écoles isolées
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: {
        email: 'super@edusmart.ai',
        password: 'SuperSecurePassword2026!',
        fullName: 'Super Admin',
      },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const schoolA = await provisionSchool(ctx, adminToken, {
      name: 'Groupe Scolaire Atlas',
      email: 'dir@atlas.ma',
    });
    const schoolB = await provisionSchool(ctx, adminToken, {
      name: 'Institut Zellige',
      email: 'dir@zellige.ma',
    });
    const tokA = schoolA.token;
    const tokB = schoolB.token;

    // 1. Années scolaires & Périodes (CRUD, chevauchement 409 TERM_OVERLAP, suppression protégée)
    const y1Res = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
      method: 'POST',
      token: tokA,
      body: { name: '2025-2026', startDate: '2025-09-01', endDate: '2026-06-30', activateNow: false },
    });
    assert.equal(y1Res.status, 201);
    const year2025 = y1Res.data.id;

    const y2Res = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
      method: 'POST',
      token: tokA,
      body: { name: '2026-2027', startDate: '2026-09-01', endDate: '2027-06-30', activateNow: true },
    });
    assert.equal(y2Res.status, 201);
    const year2026 = y2Res.data.id;

    const yEmptyRes = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
      method: 'POST',
      token: tokA,
      body: { name: '2028-2029', startDate: '2028-09-01', endDate: '2029-06-30', activateNow: false },
    });
    assert.equal(yEmptyRes.status, 201);
    const delEmptyYear = await ctx.request(`/api/school/app/academic-years/${yEmptyRes.data.id}`, {
      method: 'DELETE',
      token: tokA,
    });
    assert.equal(delEmptyYear.status, 200);

    // Périodes & chevauchement
    const t1Res = await ctx.request<{ id: string }>(`/api/school/app/academic-years/${year2026}/terms`, {
      method: 'POST',
      token: tokA,
      body: { name: 'Trimestre 1', startDate: '2026-09-01', endDate: '2026-12-20', orderIndex: 1 },
    });
    assert.equal(t1Res.status, 201);
    const term1Id = t1Res.data.id;

    const tOverlap = await ctx.request<{ code: string }>(`/api/school/app/academic-years/${year2026}/terms`, {
      method: 'POST',
      token: tokA,
      body: { name: 'Trimestre Chevauchant', startDate: '2026-12-01', endDate: '2027-03-15', orderIndex: 2 },
    });
    assert.equal(tOverlap.status, 409);
    assert.equal(tOverlap.data.code, 'TERM_OVERLAP');

    const t2Res = await ctx.request<{ id: string }>(`/api/school/app/academic-years/${year2026}/terms`, {
      method: 'POST',
      token: tokA,
      body: { name: 'Trimestre 2', startDate: '2027-01-05', endDate: '2027-03-31', orderIndex: 2 },
    });
    assert.equal(t2Res.status, 201);
    const t2Update = await ctx.request(`/api/school/app/terms/${t2Res.data.id}`, {
      method: 'PATCH',
      token: tokA,
      body: { name: 'Trimestre 2 (MAJ)' },
    });
    assert.equal(t2Update.status, 200);
    // Mise à jour qui chevauche T1 -> 409
    const t2OverlapPatch = await ctx.request<{ code: string }>(`/api/school/app/terms/${t2Res.data.id}`, {
      method: 'PATCH',
      token: tokA,
      body: { startDate: '2026-12-10' },
    });
    assert.equal(t2OverlapPatch.status, 409);
    assert.equal(t2OverlapPatch.data.code, 'TERM_OVERLAP');

    // Suppression période vide autorisée
    const tTempRes = await ctx.request<{ id: string }>(`/api/school/app/academic-years/${year2026}/terms`, {
      method: 'POST',
      token: tokA,
      body: { name: 'Période test', startDate: '2027-04-05', endDate: '2027-04-20', orderIndex: 3 },
    });
    assert.equal(tTempRes.status, 201);
    const tTempDel = await ctx.request(`/api/school/app/terms/${tTempRes.data.id}`, {
      method: 'DELETE',
      token: tokA,
    });
    assert.equal(tTempDel.status, 200);

    // 2. Classes CRUD + suppression bloquée si liée
    const c2025Res = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: tokA,
      body: { academicYearId: year2025, name: '6ème A (2025)', level: 'Collège', maxCapacity: 30 },
    });
    assert.equal(c2025Res.status, 201);
    const class2025 = c2025Res.data.id;

    const c1Res = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: tokA,
      body: { academicYearId: year2026, name: '6ème A', level: 'Collège', maxCapacity: 30 },
    });
    assert.equal(c1Res.status, 201);
    const class6A = c1Res.data.id;

    const c2Res = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: tokA,
      body: { academicYearId: year2026, name: 'CM2 A', level: 'Primaire', maxCapacity: 25 },
    });
    assert.equal(c2Res.status, 201);
    const classCM2 = c2Res.data.id;

    const cEmptyRes = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: tokA,
      body: { academicYearId: year2026, name: 'Classe Vide', level: 'Primaire', maxCapacity: 20 },
    });
    assert.equal(cEmptyRes.status, 201);
    assert.equal(
      (await ctx.request(`/api/school/app/classes/${cEmptyRes.data.id}`, { method: 'DELETE', token: tokA })).status,
      200
    );

    // Année 2026 contient des classes -> suppression bloquée 409
    const delUsedYear = await ctx.request(`/api/school/app/academic-years/${year2026}`, {
      method: 'DELETE',
      token: tokA,
    });
    assert.equal(delUsedYear.status, 409);

    // 3. Matières, enseignants, statut archived, affectations multi-années & filtres combinés
    const subMath = await ctx.request<{ id: string }>('/api/school/app/pedagogy/subjects', {
      method: 'POST',
      token: tokA,
      body: { name: 'Mathématiques', code: 'MATH', level: 'Collège', coefficient: 4 },
    });
    assert.equal(subMath.status, 201);
    const mathId = subMath.data.id;

    const subFr = await ctx.request<{ id: string }>('/api/school/app/pedagogy/subjects', {
      method: 'POST',
      token: tokA,
      body: { name: 'Français', code: 'FR', level: 'Collège', coefficient: 3 },
    });
    assert.equal(subFr.status, 201);
    const frId = subFr.data.id;

    const subUnused = await ctx.request<{ id: string }>('/api/school/app/pedagogy/subjects', {
      method: 'POST',
      token: tokA,
      body: { name: 'Matière Temporaire', code: 'TMP', level: 'Primaire', coefficient: 1 },
    });
    assert.equal(subUnused.status, 201);
    assert.equal(
      (await ctx.request(`/api/school/app/pedagogy/subjects/${subUnused.data.id}`, { method: 'DELETE', token: tokA })).status,
      200
    );

    const tch1 = await ctx.request<{ id: string; employeeCode: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: tokA,
      body: {
        firstName: 'Karim',
        lastName: 'El Amrani',
        email: 'k.elamrani@atlas.ma',
        phone: '+212 6 11 00 22 33',
        specialty: 'Mathématiques',
        levels: ['Collège'],
      },
    });
    assert.equal(tch1.status, 201);
    const teacher1Id = tch1.data.id;

    const tch2 = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: tokA,
      body: {
        firstName: 'Salma',
        lastName: 'Chraibi',
        email: 's.chraibi@atlas.ma',
        specialty: 'Français',
        levels: ['Primaire', 'Collège'],
      },
    });
    assert.equal(tch2.status, 201);
    const teacher2Id = tch2.data.id;

    // Statut archived accepté + email modifiable
    const tchArch = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: tokA,
      body: {
        firstName: 'Ancien',
        lastName: 'Prof',
        email: 'ancien@atlas.ma',
        specialty: 'Histoire',
      },
    });
    assert.equal(tchArch.status, 201);
    const patchArch = await ctx.request(`/api/school/app/teachers/${tchArch.data.id}`, {
      method: 'PATCH',
      token: tokA,
      body: { status: 'archived', email: 'ancien.archive@atlas.ma' },
    });
    assert.equal(patchArch.status, 200);

    // Affectation 2025 puis affectation 2026 avec academicYearId (ne doit PAS écraser 2025)
    assert.equal(
      (
        await ctx.request(`/api/school/app/teachers/${teacher1Id}/assignments`, {
          method: 'PUT',
          token: tokA,
          body: { academicYearId: year2025, assignments: [{ classId: class2025, subjectId: mathId, isHomeroom: true }] },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await ctx.request(`/api/school/app/teachers/${teacher1Id}/assignments`, {
          method: 'PUT',
          token: tokA,
          body: {
            academicYearId: year2026,
            assignments: [{ classId: class6A, subjectId: mathId, isHomeroom: true }],
          },
        })
      ).status,
      200
    );

    const tch1Detail = await ctx.request<{
      assignments: Array<{ academic_year_id: string; class_id: string }>;
      timetableSessions: unknown[];
      history: unknown[];
    }>(`/api/school/app/teachers/${teacher1Id}`, { token: tokA });
    assert.equal(tch1Detail.status, 200);
    assert.equal(tch1Detail.data.assignments.length, 2, 'L’historique 2025 doit être conservé après affectation 2026');
    assert.ok(tch1Detail.data.assignments.some((a) => a.academic_year_id === year2025));
    assert.ok(tch1Detail.data.assignments.some((a) => a.academic_year_id === year2026));

    // Suppression enseignant affecté bloquée 409 ; enseignant archivé non affecté supprimable
    assert.equal(
      (await ctx.request(`/api/school/app/teachers/${teacher1Id}`, { method: 'DELETE', token: tokA })).status,
      409
    );
    assert.equal(
      (await ctx.request(`/api/school/app/teachers/${tchArch.data.id}`, { method: 'DELETE', token: tokA })).status,
      200
    );

    // Filtres combinés enseignants
    const tchFilter = await ctx.request<{ items: Array<{ id: string }>; total: number }>(
      `/api/school/app/teachers?q=Karim&academicYearId=${year2026}&subjectId=${mathId}&classId=${class6A}&status=active`,
      { token: tokA }
    );
    assert.equal(tchFilter.status, 200);
    assert.equal(tchFilter.data.total, 1);
    assert.equal(tchFilter.data.items[0].id, teacher1Id);

    // 4. Affectations centralisées CRUD + protection matière utilisée + protection coefficient sur notes validées
    const asgCreate = await ctx.request<{ id: string }>('/api/school/app/assignments', {
      method: 'POST',
      token: tokA,
      body: { teacherId: teacher2Id, classId: classCM2, subjectId: frId, isHomeroom: true },
    });
    assert.equal(asgCreate.status, 201);
    const asgList = await ctx.request<{ items: Array<{ id: string }> }>(
      `/api/school/app/assignments?academicYearId=${year2026}&classId=${classCM2}`,
      { token: tokA }
    );
    assert.equal(asgList.status, 200);
    assert.equal(asgList.data.items.length, 1);

    // Suppression matière utilisée bloquée 409
    assert.equal(
      (await ctx.request(`/api/school/app/pedagogy/subjects/${mathId}`, { method: 'DELETE', token: tokA })).status,
      409
    );
    // Suppression affectation temporaire OK
    assert.equal(
      (await ctx.request(`/api/school/app/assignments/${asgCreate.data.id}`, { method: 'DELETE', token: tokA })).status,
      200
    );

    // Assignation matière coefficient + évaluation validée -> modification coeff bloquée 409 VALIDATED_GRADES_EXIST
    assert.equal(
      (
        await ctx.request(`/api/school/app/pedagogy/subjects/${mathId}/assign-class`, {
          method: 'PUT',
          token: tokA,
          body: { academicYearId: year2026, classId: class6A, teacherId: teacher1Id, coefficient: 4 },
        })
      ).status,
      200
    );
    const asmtTypes = await ctx.request<{ items: Array<{ code: string }> }>(
      '/api/school/app/pedagogy/assessment-types',
      { token: tokA }
    );
    const typeCode = asmtTypes.data.items[0]?.code || 'DEVOIR';

    // 5. Élèves : création, inscription, note, charge, paiement, filtres combinés, fiche 8 onglets, RBAC enseignant
    const st1 = await ctx.request<{ id: string; studentCode: string }>('/api/school/app/students', {
      method: 'POST',
      token: tokA,
      body: {
        firstName: 'Youssef',
        lastName: 'Bennani',
        birthDate: '2014-05-12',
        gender: 'M',
        initialEnrollment: { academicYearId: year2026, classId: class6A, status: 'confirmee' },
      },
    });
    assert.equal(st1.status, 201);
    const student1Id = st1.data.id;
    const student1Code = st1.data.studentCode;

    const st2 = await ctx.request<{ id: string; studentCode: string }>('/api/school/app/students', {
      method: 'POST',
      token: tokA,
      body: {
        firstName: 'Lina',
        lastName: 'Bennani',
        birthDate: '2015-08-22',
        gender: 'F',
        initialEnrollment: { academicYearId: year2026, classId: classCM2, status: 'en_attente' },
      },
    });
    assert.equal(st2.status, 201);
    const student2Id = st2.data.id;
    const student2Code = st2.data.studentCode;

    const stEmpty = await ctx.request<{ id: string }>('/api/school/app/students', {
      method: 'POST',
      token: tokA,
      body: { firstName: 'Sans', lastName: 'Lien', gender: 'N' },
    });
    assert.equal(stEmpty.status, 201);

    // Classe 6ème A occupée -> suppression bloquée 409
    assert.equal(
      (await ctx.request(`/api/school/app/classes/${class6A}`, { method: 'DELETE', token: tokA })).status,
      409
    );

    // Évaluation + note + validation
    const asmtRes = await ctx.request<{ id: string }>('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      token: tokA,
      body: {
        academicYearId: year2026,
        termId: term1Id,
        classId: class6A,
        subjectId: mathId,
        teacherId: teacher1Id,
        assessmentTypeCode: typeCode,
        title: 'DS1 Algèbre',
        assessmentDate: '2026-10-15',
        maxScale: 20,
        coefficient: 2,
      },
    });
    assert.equal(asmtRes.status, 201);
    const saveGrades = await ctx.request(`/api/school/app/pedagogy/assessments/${asmtRes.data.id}/grades`, {
      method: 'PUT',
      token: tokA,
      body: { entries: [{ studentId: student1Id, score: 17.5, statusFlag: 'graded', observation: 'Très bien' }] },
    });
    assert.equal(saveGrades.status, 200);
    const valGrades = await ctx.request(`/api/school/app/pedagogy/assessments/${asmtRes.data.id}/validate`, {
      method: 'POST',
      token: tokA,
      body: {},
    });
    assert.equal(valGrades.status, 200);

    // Modification coefficient bloquée 409 VALIDATED_GRADES_EXIST
    const coeffBlocked = await ctx.request<{ code: string }>(
      `/api/school/app/pedagogy/subjects/${mathId}/assign-class`,
      {
        method: 'PUT',
        token: tokA,
        body: { academicYearId: year2026, classId: class6A, teacherId: teacher1Id, coefficient: 6 },
      }
    );
    assert.equal(coeffBlocked.status, 409);
    assert.equal(coeffBlocked.data.code, 'VALIDATED_GRADES_EXIST');

    // Suppression période liée à évaluation bloquée 409
    assert.equal(
      (await ctx.request(`/api/school/app/terms/${term1Id}`, { method: 'DELETE', token: tokA })).status,
      409
    );

    // Charge & paiement MAD pour student1
    const chgRes = await ctx.request<{ createdIds: string[] }>('/api/school/app/tuition/charges', {
      method: 'POST',
      token: tokA,
      body: {
        academicYearId: year2026,
        studentId: student1Id,
        label: 'Scolarité Octobre',
        dueDate: '2026-10-05',
        baseAmount: 2500,
      },
    });
    assert.equal(chgRes.status, 201);
    const payRes = await ctx.request('/api/school/app/tuition/payments', {
      method: 'POST',
      token: tokA,
      body: { chargeId: chgRes.data.createdIds[0], amount: 1500, paymentMethod: 'virement' },
    });
    assert.equal(payRes.status, 201);

    // Absence pour student1
    assert.equal(
      (
        await ctx.request('/api/school/app/attendance/batch', {
          method: 'PUT',
          token: tokA,
          body: {
            classId: class6A,
            attendanceDate: '2026-10-16',
            entries: [{ studentId: student1Id, status: 'late', reason: 'Transport' }],
          },
        })
      ).status,
      200
    );

    // Filtres combinés élèves
    const stFilter = await ctx.request<{ items: Array<{ id: string }>; total: number }>(
      `/api/school/app/students?q=Bennani&level=Coll%C3%A8ge&classId=${class6A}&academicYearId=${year2026}&status=active&enrollmentStatus=confirmee`,
      { token: tokA }
    );
    assert.equal(stFilter.status, 200);
    assert.equal(stFilter.data.total, 1);
    assert.equal(stFilter.data.items[0].id, student1Id);

    // Fiche élève 8 onglets (direction voit notes, paiements, absences, historique)
    const detailDir = await ctx.request<{
      attendanceRecords: unknown[];
      grades: Array<{ score: number; max_score: number; comment: string }>;
      charges: unknown[];
      payments: Array<{ amount: number }>;
      documents: unknown[];
      history: unknown[];
    }>(`/api/school/app/students/${student1Id}`, { token: tokA });
    assert.equal(detailDir.status, 200);
    assert.equal(detailDir.data.attendanceRecords.length, 1);
    assert.equal(detailDir.data.grades.length, 1, 'La note validée doit remonter dans getStudentDetail');
    assert.equal(detailDir.data.grades[0].score, 17.5);
    assert.equal(detailDir.data.grades[0].max_score, 20);
    assert.equal(detailDir.data.grades[0].comment, 'Très bien');
    assert.equal(detailDir.data.charges.length, 1);
    assert.equal(detailDir.data.payments.length, 1);
    assert.equal(detailDir.data.payments[0].amount, 1500);
    assert.ok(Array.isArray(detailDir.data.documents));
    assert.ok(detailDir.data.history.length >= 1);

    // Suppression élève lié bloquée 409 ; élève sans lien supprimable
    assert.equal(
      (await ctx.request(`/api/school/app/students/${student1Id}`, { method: 'DELETE', token: tokA })).status,
      409
    );
    assert.equal(
      (await ctx.request(`/api/school/app/students/${stEmpty.data.id}`, { method: 'DELETE', token: tokA })).status,
      200
    );

    // 6. RBAC enseignant : invite + activate teacher1
    const invTch = await ctx.request<{ activationUrl: string }>('/api/school/app/users/invite', {
      method: 'POST',
      token: tokA,
      body: {
        fullName: 'Karim El Amrani',
        email: 'k.elamrani@atlas.ma',
        schoolRole: 'enseignant',
        teacherId: teacher1Id,
      },
    });
    assert.equal(invTch.status, 201);
    const tchTokRaw = new URL(invTch.data.activationUrl).searchParams.get('token')!;
    assert.equal(
      (
        await ctx.request('/api/auth/activate', {
          method: 'POST',
          body: { token: tchTokRaw, password: 'TeacherPassword2026!' },
        })
      ).status,
      200
    );
    const tchLogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'k.elamrani@atlas.ma', password: 'TeacherPassword2026!' },
    });
    assert.equal(tchLogin.status, 200);
    const tokTch = tchLogin.data.token;

    // Enseignant voit student1 (dans 6ème A) SANS paiements/charges/documents
    const detailTch = await ctx.request<{ charges: unknown[]; payments: unknown[]; documents: unknown[]; grades: unknown[] }>(
      `/api/school/app/students/${student1Id}`,
      { token: tokTch }
    );
    assert.equal(detailTch.status, 200);
    assert.equal(detailTch.data.charges.length, 0);
    assert.equal(detailTch.data.payments.length, 0);
    assert.equal(detailTch.data.documents.length, 0);
    assert.equal(detailTch.data.grades.length, 1);

    // Enseignant ne voit PAS student2 (CM2 A non affectée) -> 403
    assert.equal(
      (await ctx.request(`/api/school/app/students/${student2Id}`, { token: tokTch })).status,
      403
    );
    // Enseignant reçoit 403 sur routes admin/suppressions/responsables/exports
    assert.equal((await ctx.request('/api/school/app/guardians', { token: tokTch })).status, 403);
    assert.equal((await ctx.request(`/api/school/app/students/${student1Id}`, { method: 'DELETE', token: tokTch })).status, 403);
    assert.equal((await ctx.request(`/api/school/app/teachers/${teacher1Id}`, { method: 'DELETE', token: tokTch })).status, 403);
    assert.equal((await ctx.request('/api/school/app/students/export?format=csv', { token: tokTch })).status, 403);
    // listAssignments ne retourne que ses propres affectations
    const tchAsg = await ctx.request<{ items: Array<{ teacher_id: string }> }>('/api/school/app/assignments', {
      token: tokTch,
    });
    assert.equal(tchAsg.status, 200);
    assert.ok(tchAsg.data.items.every((a) => a.teacher_id === teacher1Id));

    // 7. Responsables légaux : profil dédupliqué multi-enfants, propagation, suppression protégée
    const gCreate = await ctx.request<{ id: string }>('/api/school/app/guardians', {
      method: 'POST',
      token: tokA,
      body: {
        firstName: 'Nadia',
        lastName: 'Bennani',
        relationship: 'Mère',
        phone: '+212 6 55 44 33 22',
        email: 'nadia.bennani@famille.ma',
        studentIds: [student1Id, student2Id],
      },
    });
    assert.equal(gCreate.status, 201);
    const guardianId = gCreate.data.id;

    // Mise à jour profil -> propagée vers `guardians`
    assert.equal(
      (
        await ctx.request(`/api/school/app/guardians/${guardianId}`, {
          method: 'PATCH',
          token: tokA,
          body: { phone: '+212 6 99 88 77 66' },
        })
      ).status,
      200
    );
    const linkedRows = ctx.db
      .prepare(`SELECT phone FROM guardians WHERE tenant_id = ? AND profile_id = ?`)
      .all(schoolA.tenantId, guardianId) as Array<{ phone: string }>;
    assert.equal(linkedRows.length, 2);
    assert.ok(linkedRows.every((r) => r.phone === '+212 6 99 88 77 66'));

    // Suppression bloquée tant que lié -> 409
    assert.equal(
      (await ctx.request(`/api/school/app/guardians/${guardianId}`, { method: 'DELETE', token: tokA })).status,
      409
    );
    // Déliaison des 2 enfants puis suppression autorisée
    assert.equal(
      (await ctx.request(`/api/school/app/guardians/${guardianId}/students/${student1Id}`, { method: 'DELETE', token: tokA })).status,
      200
    );
    assert.equal(
      (await ctx.request(`/api/school/app/guardians/${guardianId}/students/${student2Id}`, { method: 'DELETE', token: tokA })).status,
      200
    );
    assert.equal(
      (await ctx.request(`/api/school/app/guardians/${guardianId}`, { method: 'DELETE', token: tokA })).status,
      200
    );

    // 8. Import Excel — Isolation stricte des colonnes (enseignants avec colonnes parent/élève parasites)
    const mixedTchWb = buildXlsxBuffer([
      {
        name: 'Enseignants',
        headers: ['Nom parent', 'Email parent', 'Prénom élève', 'Nom enseignant', 'Prénom enseignant', 'Email pro', 'Spécialité'],
        rows: [
          ['ParentX', 'parent@x.ma', 'EnfantY', 'Tazi', 'Omar', 'o.tazi@atlas.ma', 'Physique'],
        ],
      },
    ]);
    const mixedAna = await ctx.request<{
      job: { id: string; validRows: number };
      mapping: Record<string, string>;
    }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokA,
      body: {
        entityType: 'teachers',
        fileName: 'profs-mix.xlsx',
        fileBase64: mixedTchWb.toString('base64'),
        academicYearId: year2026,
      },
    });
    assert.equal(mixedAna.status, 201);
    assert.equal(mixedAna.data.mapping['Nom parent'], undefined, 'Nom parent ne doit PAS être mappé pour teachers');
    assert.equal(mixedAna.data.mapping['Email parent'], undefined, 'Email parent ne doit PAS être mappé pour teachers');
    assert.equal(mixedAna.data.mapping['Prénom élève'], undefined, 'Prénom élève ne doit PAS être mappé pour teachers');
    assert.equal(mixedAna.data.mapping['Nom enseignant'], 'lastName');
    assert.equal(mixedAna.data.mapping['Prénom enseignant'], 'firstName');
    assert.equal(mixedAna.data.mapping['Email pro'], 'email');
    assert.equal(mixedAna.data.job.validRows, 1);

    // 9. Import Excel — Mapping manuel réactif (replaceMapping: true) + mappingErrors séparés des erreurs ligne
    const vagueTchWb = buildXlsxBuffer([
      {
        name: 'Feuille1',
        headers: ['ColA', 'ColB', 'ColC', 'ColD', 'ColE'],
        rows: [
          ['Alami', 'Mehdi', 'm.alami@atlas.ma', 'SVT', '6ème A'],
        ],
      },
    ]);
    const vagueAna = await ctx.request<{
      job: { id: string; validRows: number };
      validation: { mappingErrors?: Array<{ fieldKey: string }> };
    }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokA,
      body: {
        entityType: 'teachers',
        fileName: 'profs-vagues.xlsx',
        fileBase64: vagueTchWb.toString('base64'),
        academicYearId: year2026,
      },
    });
    assert.equal(vagueAna.status, 201);
    assert.ok((vagueAna.data.validation.mappingErrors?.length || 0) >= 3, 'mappingErrors doit signaler les colonnes obligatoires non mappées');

    // Exécution bloquée tant que mappingErrors non vide
    const blockedExec = await ctx.request(`/api/school/app/imports/jobs/${vagueAna.data.job.id}/execute`, {
      method: 'POST',
      token: tokA,
      body: { batchMode: 'skip_invalid' },
    });
    assert.ok(blockedExec.status >= 400 && blockedExec.status < 500);

    // Correction mapping réactive avec replaceMapping: true
    const remap = await ctx.request<{
      job: { validRows: number; errorRows: number };
      validation: { mappingErrors?: Array<{ fieldKey: string }> };
    }>(`/api/school/app/imports/jobs/${vagueAna.data.job.id}/mapping`, {
      method: 'PUT',
      token: tokA,
      body: {
        replaceMapping: true,
        saveMappingsForTenant: false,
        academicYearId: year2026,
        mapping: {
          ColA: 'lastName',
          ColB: 'firstName',
          ColC: 'email',
          ColD: 'specialty',
          ColE: 'classes',
        },
      },
    });
    assert.equal(remap.status, 200);
    assert.equal(remap.data.validation.mappingErrors?.length || 0, 0);
    assert.equal(remap.data.job.validRows, 1);
    assert.equal(remap.data.job.errorRows, 0);

    // Exécution avec le mapping validé -> crée l'enseignant + affectation à 6ème A
    const vagueExec = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${vagueAna.data.job.id}/execute`,
      {
        method: 'POST',
        token: tokA,
        body: { idempotencyKey: 'idem-vague-tch-1' },
      }
    );
    assert.equal(vagueExec.status, 200);
    assert.equal(vagueExec.data.report.createdCount, 1);
    const mehdiAsg = ctx.db
      .prepare(
        `SELECT ca.class_id FROM class_assignments ca JOIN teachers t ON t.id = ca.teacher_id
         WHERE ca.tenant_id = ? AND t.email = 'm.alami@atlas.ma'`
      )
      .all(schoolA.tenantId) as Array<{ class_id: string }>;
    assert.equal(mehdiAsg.length, 1);
    assert.equal(mehdiAsg[0].class_id, class6A);

    // 10. Import enseignants avec classe inconnue -> CLASS_NOT_FOUND, aucune création auto
    const unknownClsWb = buildXlsxBuffer([
      {
        name: 'Profs',
        headers: ['Nom', 'Prénom', 'Email', 'Spécialité', 'Classes'],
        rows: [['Fassi', 'Nabil', 'n.fassi@atlas.ma', 'Anglais', 'ClasseFantome']],
      },
    ]);
    const unknownAna = await ctx.request<{
      job: { errorRows: number };
      validation: { rows: Array<{ errors: Array<{ errorCode: string }> }> };
    }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokA,
      body: {
        entityType: 'teachers',
        fileName: 'profs-unknown-cls.xlsx',
        fileBase64: unknownClsWb.toString('base64'),
        academicYearId: year2026,
      },
    });
    assert.equal(unknownAna.status, 201);
    assert.equal(unknownAna.data.job.errorRows, 1);
    assert.ok(unknownAna.data.validation.rows[0].errors.some((e) => e.errorCode === 'CLASS_NOT_FOUND'));
    const ghostClass = ctx.db
      .prepare(`SELECT id FROM classes WHERE tenant_id = ? AND name = 'ClasseFantome'`)
      .get(schoolA.tenantId);
    assert.equal(ghostClass, undefined, 'Une classe inconnue ne doit jamais être créée automatiquement');

    // 11. Import doublon homonyme (name_only) : jamais fusionné auto même avec duplicateStrategy: 'update'
    const homonymWb = buildXlsxBuffer([
      {
        name: 'Profs',
        headers: ['Nom', 'Prénom', 'Email', 'Spécialité'],
        rows: [['El Amrani', 'Karim', 'k.elamrani.homonyme@atlas.ma', 'Chimie']],
      },
    ]);
    const homAna = await ctx.request<{
      job: { id: string };
      validation: { rows: Array<{ rowNumber: number; status: string; duplicateMatchType?: string; requiresReview?: boolean }> };
    }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokA,
      body: {
        entityType: 'teachers',
        fileName: 'profs-homonyme.xlsx',
        fileBase64: homonymWb.toString('base64'),
      },
    });
    assert.equal(homAna.status, 201);
    assert.equal(homAna.data.validation.rows[0].status, 'duplicate');
    assert.equal(homAna.data.validation.rows[0].duplicateMatchType, 'name_only');
    assert.equal(homAna.data.validation.rows[0].requiresReview, true);

    const homExecSkip = await ctx.request<{ report: { skippedCount: number; updatedCount: number; createdCount: number } }>(
      `/api/school/app/imports/jobs/${homAna.data.job.id}/execute`,
      {
        method: 'POST',
        token: tokA,
        body: { duplicateStrategy: 'update', idempotencyKey: 'idem-hom-skip' },
      }
    );
    assert.equal(homExecSkip.status, 200);
    assert.equal(homExecSkip.data.report.skippedCount, 1);
    assert.equal(homExecSkip.data.report.updatedCount, 0);
    assert.equal(homExecSkip.data.report.createdCount, 0);

    // Avec résolution explicite 'create', l'homonyme est bien créé comme fiche distincte
    const homAna2 = await ctx.request<{
      job: { id: string };
      validation: { rows: Array<{ rowNumber: number }> };
    }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokA,
      body: {
        entityType: 'teachers',
        fileName: 'profs-homonyme-2.xlsx',
        fileBase64: homonymWb.toString('base64'),
      },
    });
    assert.equal(homAna2.status, 201);
    const rn = String(homAna2.data.validation.rows[0].rowNumber);
    const homExecCreate = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${homAna2.data.job.id}/execute`,
      {
        method: 'POST',
        token: tokA,
        body: { rowResolutions: { [rn]: 'create' }, idempotencyKey: 'idem-hom-create' },
      }
    );
    assert.equal(homExecCreate.status, 200);
    assert.equal(homExecCreate.data.report.createdCount, 1);

    // 12. Import Excel affectations (assignments)
    const asgWb = buildXlsxBuffer([
      {
        name: 'Affectations',
        headers: ['Email enseignant', 'Classe', 'Matière', 'Professeur principal'],
        rows: [['s.chraibi@atlas.ma', '6ème A', 'Français', 'Non']],
      },
    ]);
    const asgAna = await ctx.request<{ job: { id: string; validRows: number } }>(
      '/api/school/app/imports/analyze',
      {
        method: 'POST',
        token: tokA,
        body: {
          entityType: 'assignments',
          fileName: 'affectations.xlsx',
          fileBase64: asgWb.toString('base64'),
          academicYearId: year2026,
        },
      }
    );
    assert.equal(asgAna.status, 201);
    assert.equal(asgAna.data.job.validRows, 1);
    const asgExec = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${asgAna.data.job.id}/execute`,
      { method: 'POST', token: tokA, body: { idempotencyKey: 'idem-asg-1' } }
    );
    assert.equal(asgExec.status, 200);
    assert.equal(asgExec.data.report.createdCount, 1);

    // 13. Import Excel responsables pour 2 frères/sœurs -> 1 seul guardian_profiles + 2 liens
    const grdWb = buildXlsxBuffer([
      {
        name: 'Responsables',
        headers: ['Matricule élève', 'Nom complet du responsable', 'Lien de parenté', 'Téléphone', 'Email'],
        rows: [
          [student1Code, 'Nadia Bennani', 'Mère', '+212 6 55 44 33 22', 'nadia.import@famille.ma'],
          [student2Code, 'Nadia Bennani', 'Mère', '+212 6 55 44 33 22', 'nadia.import@famille.ma'],
        ],
      },
    ]);
    const grdAna = await ctx.request<{ job: { id: string; validRows: number } }>(
      '/api/school/app/imports/analyze',
      {
        method: 'POST',
        token: tokA,
        body: {
          entityType: 'guardians',
          fileName: 'responsables.xlsx',
          fileBase64: grdWb.toString('base64'),
        },
      }
    );
    assert.equal(grdAna.status, 201);
    assert.equal(grdAna.data.job.validRows, 2);
    const grdExec = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${grdAna.data.job.id}/execute`,
      { method: 'POST', token: tokA, body: { idempotencyKey: 'idem-grd-1' } }
    );
    assert.equal(grdExec.status, 200);
    assert.equal(grdExec.data.report.createdCount, 2);
    const profCount = ctx.db
      .prepare(`SELECT COUNT(*) AS c FROM guardian_profiles WHERE tenant_id = ? AND email = 'nadia.import@famille.ma'`)
      .get(schoolA.tenantId) as { c: number };
    assert.equal(profCount.c, 1, 'Un seul guardian_profiles doit être créé pour la fratrie');
    const linkCount = ctx.db
      .prepare(`SELECT COUNT(*) AS c FROM guardians WHERE tenant_id = ? AND email = 'nadia.import@famille.ma'`)
      .get(schoolA.tenantId) as { c: number };
    assert.equal(linkCount.c, 2, 'Les 2 élèves doivent être liés au profil responsable');

    // 14. Isolation multi-tenant sur les nouveaux endpoints
    const grdListB = await ctx.request<{ items: unknown[]; total: number }>('/api/school/app/guardians', { token: tokB });
    assert.equal(grdListB.status, 200);
    assert.equal(grdListB.data.total, 0);
    assert.equal((await ctx.request(`/api/school/app/students/${student1Id}`, { token: tokB })).status, 404);
    assert.equal((await ctx.request(`/api/school/app/teachers/${teacher1Id}`, { token: tokB })).status, 404);
    assert.equal((await ctx.request(`/api/school/app/classes/${class6A}`, { method: 'DELETE', token: tokB })).status, 404);
    assert.equal((await ctx.request(`/api/school/app/pedagogy/subjects/${mathId}`, { method: 'DELETE', token: tokB })).status, 404);
    assert.equal((await ctx.request(`/api/school/app/academic-years/${year2026}`, { method: 'DELETE', token: tokB })).status, 404);
    const asgListB = await ctx.request<{ items: unknown[] }>('/api/school/app/assignments', { token: tokB });
    assert.equal(asgListB.status, 200);
    assert.equal(asgListB.data.items.length, 0);

    // 15. Endpoints d'export XLSX (magic bytes PK) & CSV
    for (const entity of ['students', 'classes', 'teachers', 'subjects']) {
      const xlsx = await ctx.request(`/api/school/app/${entity}/export?format=xlsx`, { token: tokA });
      assert.equal(xlsx.status, 200, `Export XLSX failed for ${entity}`);
      assert.ok(xlsx.rawBuffer && xlsx.rawBuffer[0] === 0x50 && xlsx.rawBuffer[1] === 0x4b, `XLSX ${entity} doit commencer par PK`);

      const csv = await ctx.request(`/api/school/app/${entity}/export?format=csv`, { token: tokA });
      assert.equal(csv.status, 200, `Export CSV failed for ${entity}`);
      assert.ok(csv.rawText && csv.rawText.length > 10, `CSV ${entity} vide`);
    }

    // 16. Overview enrichi (alerts + pendingToFinalize) & onboarding counts enrichis
    const ov = await ctx.request<{ alerts?: unknown[]; pendingToFinalize?: Record<string, number> }>(
      '/api/school/app/overview',
      { token: tokA }
    );
    assert.equal(ov.status, 200);
    assert.ok(Array.isArray(ov.data.alerts));
    assert.ok(ov.data.pendingToFinalize && typeof ov.data.pendingToFinalize.pendingEnrollments === 'number');

    const ob = await ctx.request<{ counts: Record<string, number> }>('/api/school/app/onboarding', { token: tokA });
    assert.equal(ob.status, 200);
    assert.ok((ob.data.counts.terms || 0) >= 2);
    assert.ok((ob.data.counts.assignments || 0) >= 2);
    assert.ok((ob.data.counts.guardians || 0) >= 1);

    console.log('✅ Tous les tests Refonte Gestion scolaire ont réussi (16 groupes d’assertions) !');
  } finally {
    await ctx.close();
  }
}

run().catch((err) => {
  console.error('❌ Échec test gestion-scolaire-refonte:', err);
  process.exit(1);
});
