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
    options: { method?: string; body?: unknown; token?: string; rawBuffer?: boolean } = {}
  ): Promise<{ status: number; data: T; buffer?: Buffer }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const resp = await fetch(`${baseUrl}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    if (options.rawBuffer && resp.ok) {
      const ab = await resp.arrayBuffer();
      return { status: resp.status, data: {} as T, buffer: Buffer.from(ab) };
    }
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
      city: 'Rabat',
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

  const login = await ctx.request<{ token: string }>('/api/auth/school/login', {
    method: 'POST',
    body: { email: params.email, password: 'SecureSchoolPassword2026!' },
  });
  assert.equal(login.status, 200);
  return { token: login.data.token, tenantId: conv.data.tenantId };
}

async function runPedagogyTests() {
  console.log('🧪 Démarrage des tests Module Pédagogie Avancée...');
  const ctx = await startTestServer();
  try {
    // 0. Super Admin + 2 écoles isolées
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
      name: 'Institut Ibn Sina',
      contactName: 'Mme Leila Mansouri',
      email: 'direction@ibnsina.ma',
      planCode: 'business',
    });

    const schoolB = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Lycée Pasteur',
      contactName: 'M. Paul Laurent',
      email: 'direction@pasteur.ma',
      planCode: 'business',
    });

    // 1. Vérifier état vide initial pédagogique
    const emptyStats = await ctx.request<{
      kpis: { totalSubjects: number; totalAssessments: number };
    }>('/api/school/app/pedagogy/stats', { token: schoolA.token });
    assert.equal(emptyStats.status, 200);
    assert.equal(emptyStats.data.kpis.totalSubjects, 0);
    assert.equal(emptyStats.data.kpis.totalAssessments, 0);

    // 2. Créer année scolaire avec trimestres + 2 classes + 2 enseignants + 2 élèves dans class1
    const yearRes = await ctx.request<{ id: string }>('/api/school/app/academic-years', {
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
    assert.equal(yearRes.status, 201);
    const yearId = yearRes.data.id;

    const yearsList = await ctx.request<{
      items: Array<{ id: string; terms: Array<{ id: string; name: string }> }>;
    }>('/api/school/app/academic-years', { token: schoolA.token });
    const term1Id = yearsList.data.items[0].terms[0].id;
    const term2Id = yearsList.data.items[0].terms[1].id;

    const tch1 = await ctx.request<{ id: string }>('/api/school/app/teachers', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Karim',
        lastName: 'Ziani',
        email: 'k.ziani@ibnsina.ma',
        specialty: 'Mathématiques',
      },
    });
    assert.equal(tch1.status, 201);

    const cls1 = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: { academicYearId: yearId, name: '3ème A', level: 'Collège', maxCapacity: 30 },
    });
    assert.equal(cls1.status, 201);

    const cls2 = await ctx.request<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      token: schoolA.token,
      body: { academicYearId: yearId, name: '3ème B', level: 'Collège', maxCapacity: 30 },
    });
    assert.equal(cls2.status, 201);

    const stu1 = await ctx.request<{ id: string; studentCode: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Amina',
        lastName: 'Bennani',
        initialEnrollment: { academicYearId: yearId, classId: cls1.data.id, status: 'confirmee' },
      },
    });
    const stu2 = await ctx.request<{ id: string; studentCode: string }>('/api/school/app/students', {
      method: 'POST',
      token: schoolA.token,
      body: {
        firstName: 'Youssef',
        lastName: 'Tazi',
        initialEnrollment: { academicYearId: yearId, classId: cls1.data.id, status: 'confirmee' },
      },
    });
    assert.equal(stu1.status, 201);
    assert.equal(stu2.status, 201);

    // 3. Créer Matières avec coefficients configurables & associer Math à 3ème A (coeff 4) + Physique (coeff 2)
    const mathSub = await ctx.request<{ id: string }>('/api/school/app/pedagogy/subjects', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: 'Mathématiques',
        code: 'MATH',
        level: 'Collège',
        coefficient: 3,
        teacherId: tch1.data.id,
        academicYearId: yearId,
      },
    });
    const phySub = await ctx.request<{ id: string }>('/api/school/app/pedagogy/subjects', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: 'Physique-Chimie',
        code: 'PHYS',
        level: 'Collège',
        coefficient: 2,
        academicYearId: yearId,
      },
    });
    assert.equal(mathSub.status, 201);
    assert.equal(phySub.status, 201);

    // Associer Mathématiques à 3ème A avec coeff spécifique 4 + Enseignant Karim
    const assignSub = await ctx.request(
      `/api/school/app/pedagogy/subjects/${mathSub.data.id}/assign-class`,
      {
        method: 'PUT',
        token: schoolA.token,
        body: {
          academicYearId: yearId,
          classId: cls1.data.id,
          teacherId: tch1.data.id,
          coefficient: 4,
        },
      }
    );
    assert.equal(assignSub.status, 200);

    // 4. Inviter & activer l'enseignant Karim (affecté uniquement à 3ème A)
    const invTch = await ctx.request<{ activationUrl: string }>('/api/school/app/users/invite', {
      method: 'POST',
      token: schoolA.token,
      body: {
        fullName: 'Karim Ziani',
        email: 'k.ziani@ibnsina.ma',
        schoolRole: 'enseignant',
        teacherId: tch1.data.id,
      },
    });
    assert.equal(invTch.status, 201);
    const tchTokenRaw = new URL(invTch.data.activationUrl).searchParams.get('token')!;
    await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: tchTokenRaw, password: 'TeacherPassword2026!' },
    });
    const tchLogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'k.ziani@ibnsina.ma', password: 'TeacherPassword2026!' },
    });
    const tchToken = tchLogin.data.token;

    // RBAC : l'enseignant ne peut pas modifier les règles pédagogiques ni créer une évaluation sur 3ème B
    const forbiddenRules = await ctx.request('/api/school/app/pedagogy/rules', {
      method: 'PUT',
      token: tchToken,
      body: { academicYearId: yearId, defaultScale: 100 },
    });
    assert.equal(forbiddenRules.status, 403);

    const forbiddenUnassignedClass = await ctx.request('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      token: tchToken,
      body: {
        academicYearId: yearId,
        termId: term1Id,
        classId: cls2.data.id,
        subjectId: mathSub.data.id,
        assessmentTypeCode: 'controle_continu',
        title: 'Test non autorisé',
        assessmentDate: '2025-10-10',
      },
    });
    assert.equal(forbiddenUnassignedClass.status, 403);

    // 5. L'enseignant crée 2 évaluations en 3ème A (une sur /20 coeff 1, une sur /40 coeff 2 pour vérifier normalisation)
    const asmt1 = await ctx.request<{ id: string }>('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      token: tchToken,
      body: {
        academicYearId: yearId,
        termId: term1Id,
        classId: cls1.data.id,
        subjectId: mathSub.data.id,
        assessmentTypeCode: 'controle_continu',
        title: 'Contrôle Algèbre',
        assessmentDate: '2025-10-12',
        maxScale: 20,
        coefficient: 1,
      },
    });
    const asmt2 = await ctx.request<{ id: string }>('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      token: tchToken,
      body: {
        academicYearId: yearId,
        termId: term1Id,
        classId: cls1.data.id,
        subjectId: mathSub.data.id,
        assessmentTypeCode: 'examen',
        title: 'Examen Trimestre 1',
        assessmentDate: '2025-12-05',
        maxScale: 40,
        coefficient: 2,
      },
    });
    assert.equal(asmt1.status, 201);
    assert.equal(asmt2.status, 201);

    // 6. Vérifier contrôle barème (note > maxScale refusée)
    const outOfRange = await ctx.request<{ code: string }>(
      `/api/school/app/pedagogy/assessments/${asmt1.data.id}/grades`,
      {
        method: 'PUT',
        token: tchToken,
        body: {
          entries: [{ studentId: stu1.data.id, statusFlag: 'graded', score: 25 }],
        },
      }
    );
    assert.equal(outOfRange.status, 400);
    assert.equal(outOfRange.data.code, 'SCORE_OUT_OF_RANGE');

    // Saisir notes :
    // - asmt1 (/20, c.1) : Amina = 14, Youssef = 10
    // - asmt2 (/40, c.2) : Amina = 34 (=17/20), Youssef = absent (score=null, NE DOIT PAS valoir 0 !)
    await ctx.request(`/api/school/app/pedagogy/assessments/${asmt1.data.id}/grades`, {
      method: 'PUT',
      token: tchToken,
      body: {
        entries: [
          { studentId: stu1.data.id, statusFlag: 'graded', score: 14, observation: 'Bon niveau' },
          { studentId: stu2.data.id, statusFlag: 'graded', score: 10, observation: 'Correct' },
        ],
      },
    });

    await ctx.request(`/api/school/app/pedagogy/assessments/${asmt2.data.id}/grades`, {
      method: 'PUT',
      token: tchToken,
      body: {
        entries: [
          { studentId: stu1.data.id, statusFlag: 'graded', score: 34, observation: 'Excellent' },
          { studentId: stu2.data.id, statusFlag: 'absent', score: 0, observation: 'Certificat médical' },
        ],
        submitForValidation: true,
      },
    });

    // Vérifier en base / fiche que Youssef absent a score === null (jamais 0 forcé)
    const sheet2 = await ctx.request<{
      entries: Array<{ student_id: string; score: number | null; status_flag: string }>;
    }>(`/api/school/app/pedagogy/assessments/${asmt2.data.id}/grades`, { token: tchToken });
    const youssefGrade = sheet2.data.entries.find((e) => e.student_id === stu2.data.id)!;
    assert.equal(youssefGrade.status_flag, 'absent');
    assert.equal(youssefGrade.score, null);

    // 7. Vérifier calcul mathématique exact des moyennes :
    // Amina Math : (14*1 + 17*2) / 3 = 48 / 3 = 16.00
    // Youssef Math (policy=exclude) : seulement asmt1=10 -> 10.00 (pas de 0 sur asmt2 !)
    // Moyenne classe Math : (16 + 10) / 2 = 13.00
    const avgExclude = await ctx.request<{
      subjectClassAverages: Record<string, number | null>;
      students: Array<{ studentId: string; generalAverage: number | null }>;
    }>(
      `/api/school/app/pedagogy/averages?academicYearId=${yearId}&termId=${term1Id}&classId=${cls1.data.id}`,
      { token: tchToken }
    );
    assert.equal(avgExclude.status, 200);
    assert.equal(avgExclude.data.students.find((s) => s.studentId === stu1.data.id)?.generalAverage, 16);
    assert.equal(avgExclude.data.students.find((s) => s.studentId === stu2.data.id)?.generalAverage, 10);
    assert.equal(avgExclude.data.subjectClassAverages[mathSub.data.id], 13);

    // Passer la règle d'absence à 'count_as_zero' + arrondi 'floor' 1 décimale -> Youssef devient (10*1 + 0*2)/3 = 3.3
    await ctx.request('/api/school/app/pedagogy/rules', {
      method: 'PUT',
      token: schoolA.token,
      body: { academicYearId: yearId, absencePolicy: 'count_as_zero', roundingMode: 'floor', roundingPrecision: 1 },
    });
    const avgZero = await ctx.request<{
      students: Array<{ studentId: string; generalAverage: number | null }>;
    }>(
      `/api/school/app/pedagogy/averages?academicYearId=${yearId}&termId=${term1Id}&classId=${cls1.data.id}`,
      { token: schoolA.token }
    );
    assert.equal(avgZero.data.students.find((s) => s.studentId === stu2.data.id)?.generalAverage, 3.3);

    // Rétablir policy 'exclude' standard 2 décimales
    await ctx.request('/api/school/app/pedagogy/rules', {
      method: 'PUT',
      token: schoolA.token,
      body: { academicYearId: yearId, absencePolicy: 'exclude', roundingMode: 'half_up', roundingPrecision: 2 },
    });

    // 8. Validation & Verrouillage des notes (Enseignant interdit de valider -> Direction valide -> Enseignant bloqué -> Correction Direction tracée)
    const tchValidateAttempt = await ctx.request(
      `/api/school/app/pedagogy/assessments/${asmt2.data.id}/validate`,
      { method: 'POST', token: tchToken }
    );
    assert.equal(tchValidateAttempt.status, 403);

    const dirValidate = await ctx.request(
      `/api/school/app/pedagogy/assessments/${asmt2.data.id}/validate`,
      { method: 'POST', token: schoolA.token }
    );
    assert.equal(dirValidate.status, 200);

    const tchEditLocked = await ctx.request<{ code: string }>(
      `/api/school/app/pedagogy/assessments/${asmt2.data.id}/grades`,
      {
        method: 'PUT',
        token: tchToken,
        body: { entries: [{ studentId: stu1.data.id, statusFlag: 'graded', score: 38 }] },
      }
    );
    assert.equal(tchEditLocked.status, 403);
    assert.equal(tchEditLocked.data.code, 'GRADE_LOCKED');

    // Direction sans motif -> 400
    const dirNoReason = await ctx.request<{ code: string }>(
      `/api/school/app/pedagogy/assessments/${asmt2.data.id}/grades`,
      {
        method: 'PUT',
        token: schoolA.token,
        body: { entries: [{ studentId: stu1.data.id, statusFlag: 'graded', score: 36 }] },
      }
    );
    assert.equal(dirNoReason.status, 400);
    assert.equal(dirNoReason.data.code, 'CORRECTION_REASON_REQUIRED');

    // Direction avec motif -> 200 + trace dans historique
    const dirWithReason = await ctx.request(
      `/api/school/app/pedagogy/assessments/${asmt2.data.id}/grades`,
      {
        method: 'PUT',
        token: schoolA.token,
        body: {
          entries: [{ studentId: stu1.data.id, statusFlag: 'graded', score: 36, observation: 'Recomptage points' }],
          correctionReason: 'Erreur de recomptage exercice 3',
        },
      }
    );
    assert.equal(dirWithReason.status, 200);

    const sheetAfterCorrection = await ctx.request<{
      entries: Array<{ student_id: string; score: number; history: unknown[] }>;
      validations: Array<{ action: string; reason: string | null }>;
    }>(`/api/school/app/pedagogy/assessments/${asmt2.data.id}/grades`, { token: schoolA.token });
    assert.equal(
      sheetAfterCorrection.data.entries.find((e) => e.student_id === stu1.data.id)?.history.length,
      2
    );
    assert.ok(
      sheetAfterCorrection.data.validations.some((v) => v.action === 'post_validation_correction')
    );

    // 9. Bulletins scolaires : génération en brouillon, blocage PDF officiel avant validation, appréciations, validation & PDF binaire réel
    const genRc = await ctx.request<{ generatedIds: string[]; count: number }>(
      '/api/school/app/pedagogy/report-cards/generate',
      {
        method: 'POST',
        token: schoolA.token,
        body: { academicYearId: yearId, termId: term1Id, classId: cls1.data.id },
      }
    );
    assert.equal(genRc.status, 201);
    assert.equal(genRc.data.count, 2);
    const rcId1 = genRc.data.generatedIds[0];

    // Téléchargement PDF officiel sans preview=1 doit être refusé sur brouillon
    const blockedOfficialPdf = await ctx.request<{ code: string }>(
      `/api/school/app/pedagogy/report-cards/${rcId1}/pdf`,
      { token: schoolA.token }
    );
    assert.equal(blockedOfficialPdf.status, 403);
    assert.equal(blockedOfficialPdf.data.code, 'REPORT_NOT_VALIDATED');

    // Enregistrer appréciation + décision humaine
    await ctx.request(`/api/school/app/pedagogy/report-cards/${rcId1}`, {
      method: 'PATCH',
      token: schoolA.token,
      body: {
        generalAppreciation: 'Très bon trimestre, élève sérieuse et impliquée.',
        pedagogicalDecision: 'Félicitations du conseil de classe',
      },
    });

    // Enseignant interdit de valider le bulletin -> Direction valide -> PDF officiel généré et valide (%PDF-)
    const tchValRc = await ctx.request(`/api/school/app/pedagogy/report-cards/${rcId1}/validate`, {
      method: 'POST',
      token: tchToken,
    });
    assert.equal(tchValRc.status, 403);

    const dirValRc = await ctx.request(`/api/school/app/pedagogy/report-cards/${rcId1}/validate`, {
      method: 'POST',
      token: schoolA.token,
    });
    assert.equal(dirValRc.status, 200);

    const officialPdf = await ctx.request<unknown>(
      `/api/school/app/pedagogy/report-cards/${rcId1}/pdf`,
      { token: schoolA.token, rawBuffer: true }
    );
    assert.equal(officialPdf.status, 200);
    assert.ok(officialPdf.buffer && officialPdf.buffer.length > 1000);
    assert.equal(officialPdf.buffer.subarray(0, 5).toString('utf8'), '%PDF-');

    // 10. Emplois du temps & détection stricte des 3 types de conflits
    const tt1 = await ctx.request('/api/school/app/pedagogy/timetable/sessions', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        classId: cls1.data.id,
        subjectId: mathSub.data.id,
        teacherId: tch1.data.id,
        dayOfWeek: 1,
        startTime: '08:30',
        endTime: '10:30',
        room: 'Salle A1',
      },
    });
    assert.equal(tt1.status, 201);

    // Conflit classe (même classe, horaire qui chevauche)
    const ttClassConflict = await ctx.request<{ code: string }>(
      '/api/school/app/pedagogy/timetable/sessions',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          academicYearId: yearId,
          classId: cls1.data.id,
          subjectId: phySub.data.id,
          dayOfWeek: 1,
          startTime: '09:30',
          endTime: '11:00',
          room: 'Salle A2',
        },
      }
    );
    assert.equal(ttClassConflict.status, 409);
    assert.equal(ttClassConflict.data.code, 'CLASS_TIME_CONFLICT');

    // Conflit enseignant (autre classe, même enseignant au même horaire)
    const ttTeacherConflict = await ctx.request<{ code: string }>(
      '/api/school/app/pedagogy/timetable/sessions',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          academicYearId: yearId,
          classId: cls2.data.id,
          subjectId: mathSub.data.id,
          teacherId: tch1.data.id,
          dayOfWeek: 1,
          startTime: '09:00',
          endTime: '10:00',
          room: 'Salle B1',
        },
      }
    );
    assert.equal(ttTeacherConflict.status, 409);
    assert.equal(ttTeacherConflict.data.code, 'TEACHER_TIME_CONFLICT');

    // Conflit salle (autre classe, autre matière, même salle au même horaire)
    const ttRoomConflict = await ctx.request<{ code: string }>(
      '/api/school/app/pedagogy/timetable/sessions',
      {
        method: 'POST',
        token: schoolA.token,
        body: {
          academicYearId: yearId,
          classId: cls2.data.id,
          subjectId: phySub.data.id,
          dayOfWeek: 1,
          startTime: '09:00',
          endTime: '10:00',
          room: 'Salle A1',
        },
      }
    );
    assert.equal(ttRoomConflict.status, 409);
    assert.equal(ttRoomConflict.data.code, 'ROOM_TIME_CONFLICT');

    // Vérifier vue "Mon emploi du temps" de l'enseignant
    const myTt = await ctx.request<{ sessions: unknown[] }>(
      `/api/school/app/pedagogy/timetable/my?academicYearId=${yearId}`,
      { token: tchToken }
    );
    assert.equal(myTt.status, 200);
    assert.equal(myTt.data.sessions.length, 1);

    // 11. Devoirs + validation URL pièce jointe
    const unsafeHw = await ctx.request<{ code: string }>('/api/school/app/pedagogy/homework', {
      method: 'POST',
      token: tchToken,
      body: {
        academicYearId: yearId,
        classId: cls1.data.id,
        subjectId: mathSub.data.id,
        title: 'Test XSS',
        dueDate: '2025-11-20',
        attachments: [{ fileName: 'Piege', fileUrl: 'javascript:alert(1)' }],
      },
    });
    assert.equal(unsafeHw.status, 400);
    assert.equal(unsafeHw.data.code, 'UNSAFE_URL');

    const validHw = await ctx.request<{ id: string }>('/api/school/app/pedagogy/homework', {
      method: 'POST',
      token: tchToken,
      body: {
        academicYearId: yearId,
        classId: cls1.data.id,
        subjectId: mathSub.data.id,
        title: 'Exercices Équations du second degré',
        description: 'Faire les exercices 1 à 5 page 42.',
        dueDate: '2025-11-20',
        status: 'published',
        attachments: [{ fileName: 'Fiche TD', fileUrl: 'https://cdn.ibnsina.ma/td3.pdf' }],
      },
    });
    assert.equal(validHw.status, 201);

    // 12. Comparaison Trimestre 1 vs Trimestre 2 + Stats + Export CSV
    const asmtT2 = await ctx.request<{ id: string }>('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      token: tchToken,
      body: {
        academicYearId: yearId,
        termId: term2Id,
        classId: cls1.data.id,
        subjectId: mathSub.data.id,
        assessmentTypeCode: 'controle_continu',
        title: 'Contrôle T2',
        assessmentDate: '2026-02-10',
        maxScale: 20,
        coefficient: 1,
      },
    });
    await ctx.request(`/api/school/app/pedagogy/assessments/${asmtT2.data.id}/grades`, {
      method: 'PUT',
      token: tchToken,
      body: { entries: [{ studentId: stu1.data.id, statusFlag: 'graded', score: 18 }] },
    });

    const results = await ctx.request<{
      items: unknown[];
      periodComparison: Array<{ term_id: string; avg_score: number }>;
    }>(`/api/school/app/pedagogy/results?academicYearId=${yearId}`, { token: schoolA.token });
    assert.equal(results.status, 200);
    assert.equal(results.data.periodComparison.length, 2);

    // 13. Isolation multi-tenant stricte (École B ne voit rien de l'École A)
    const schoolBSubjects = await ctx.request<{ items: unknown[] }>(
      '/api/school/app/pedagogy/subjects',
      { token: schoolB.token }
    );
    assert.equal(schoolBSubjects.status, 200);
    assert.equal(schoolBSubjects.data.items.length, 0);

    const schoolBCrossGrade = await ctx.request(
      `/api/school/app/pedagogy/assessments/${asmt1.data.id}/grades`,
      { token: schoolB.token }
    );
    assert.equal(schoolBCrossGrade.status, 404);

    const schoolBCrossPdf = await ctx.request(
      `/api/school/app/pedagogy/report-cards/${rcId1}/pdf`,
      { token: schoolB.token }
    );
    assert.equal(schoolBCrossPdf.status, 404);

    console.log('✅ Tous les tests Module Pédagogie Avancée ont réussi (calculs, verrouillage, PDF, conflits, RBAC, isolation) !');
  } finally {
    await ctx.close();
  }
}

runPedagogyTests().catch((err) => {
  console.error('❌ Échec tests Pédagogie:', err);
  process.exit(1);
});
