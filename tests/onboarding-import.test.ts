import assert from 'node:assert/strict';
import http from 'node:http';
import { zipSync, strToU8 } from 'fflate';
import { createDatabase } from '../server/db.ts';
import { TransactionalEmailService } from '../server/emailService.ts';
import { SaasEngine } from '../server/saasEngine.ts';
import { createExpressApp } from '../server/app.ts';
import { buildXlsxBuffer, buildCsvBuffer } from '../server/spreadsheetParser.ts';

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
      const ab = await resp.arrayBuffer();
      const buf = Buffer.from(ab);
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
        phone: '+212 5 22 10 20 30',
        city: 'Rabat',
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
    schoolId: conv.data.schoolId,
    tenantId: login.data.school.tenantId,
  };
}

async function run() {
  console.log('🧪 Démarrage des tests Onboarding & Import Excel/CSV EduSmart AI...');
  const ctx = await startTestServer();

  try {
    // 1. Setup Super Admin & 2 écoles isolées
    const claim = await ctx.request<{ token: string }>('/api/admin/auth/claim', {
      method: 'POST',
      body: { email: 'root@edusmart.test', password: 'SuperPassword123!', fullName: 'Super Admin' },
    });
    assert.equal(claim.status, 201);
    const adminToken = claim.data.token;

    const schoolA = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Groupe Scolaire Al Amal',
      email: 'dir@alamal.test',
    });
    const schoolB = await provisionAndActivateSchool(ctx, adminToken, {
      name: 'Institut Avenir',
      email: 'dir@avenir.test',
    });

    // 2. État initial après activation : onboardingStatus === 'not_started'
    const meInit = await ctx.request<{ onboardingStatus: string; school: { name: string } }>(
      '/api/school/me',
      { token: schoolA.token }
    );
    assert.equal(meInit.status, 200);
    assert.equal(meInit.data.onboardingStatus, 'not_started');

    // 3. Étape 1 : Informations de l'établissement (met à jour l'unique enregistrement schools)
    const step1 = await ctx.request<{
      progress: { status: string; currentStep: number; completedSteps: number[] };
      schoolSettings: { name: string; city: string; institutionType: string; adminManagerName: string };
    }>('/api/school/app/onboarding/steps/school-info', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: 'Groupe Scolaire Al Amal Excellence',
        city: 'Casablanca',
        address: '14 Boulevard Anfa',
        phone: '+212 5 22 99 88 77',
        contactEmail: 'contact@alamal.test',
        currency: 'MAD',
        institutionType: 'primaire_college_lycee',
        levels: ['Primaire', 'Collège', 'Lycée'],
        adminManagerName: 'Karim Benali',
      },
    });
    assert.equal(step1.status, 200);
    assert.equal(step1.data.progress.status, 'in_progress');
    assert.equal(step1.data.progress.currentStep, 2);
    assert.ok(step1.data.progress.completedSteps.includes(1));
    assert.equal(step1.data.schoolSettings.name, 'Groupe Scolaire Al Amal Excellence');

    const schoolCount = ctx.db
      .prepare('SELECT COUNT(*) AS c FROM schools WHERE tenant_id = ?')
      .get(schoolA.tenantId) as { c: number };
    assert.equal(schoolCount.c, 1, 'Aucun doublon de fiche école ne doit être créé');

    // 4. Étape 2 : Année scolaire + trimestres
    const step2 = await ctx.request<{
      progress: { currentStep: number; completedSteps: number[]; draft: { activeAcademicYearId?: string } };
      counts: { academicYears: number };
    }>('/api/school/app/onboarding/steps/academic-year', {
      method: 'POST',
      token: schoolA.token,
      body: {
        name: '2026-2027',
        startDate: '2026-09-01',
        endDate: '2027-06-30',
      },
    });
    assert.equal(step2.status, 200);
    assert.equal(step2.data.counts.academicYears, 1);
    const yearId = step2.data.progress.draft.activeAcademicYearId!;
    assert.ok(yearId);

    // 5. Étape 3 : Création des classes + skip des doublons
    const step3 = await ctx.request<{
      createdCount: number;
      skippedDuplicates: string[];
      progress: { currentStep: number };
    }>('/api/school/app/onboarding/steps/classes', {
      method: 'POST',
      token: schoolA.token,
      body: {
        academicYearId: yearId,
        levels: ['Primaire', 'Collège', 'Lycée'],
        classes: [
          { name: '3AC-A', level: 'Collège', maxCapacity: 32 },
          { name: '3AC-B', level: 'Collège', maxCapacity: 30 },
          { name: '3AC-A', level: 'Collège', maxCapacity: 32 }, // doublon intra-payload ignoré
        ],
      },
    });
    assert.equal(step3.status, 200);
    assert.equal(step3.data.createdCount, 2);
    assert.deepEqual(step3.data.skippedDuplicates, ['3AC-A']);

    // 6. Sauvegarde brouillon + déconnexion + reconnexion (ne repart pas de zéro)
    const draftSave = await ctx.request<{ progress: { currentStep: number; status: string } }>(
      '/api/school/app/onboarding',
      {
        method: 'PUT',
        token: schoolA.token,
        body: {
          currentStep: 4,
          autoPrompt: false,
          draft: { customNote: 'Pause avant import élèves' },
        },
      }
    );
    assert.equal(draftSave.status, 200);

    await ctx.request('/api/auth/school/logout', { method: 'POST', token: schoolA.token });
    const reLogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'dir@alamal.test', password: 'Password2026!' },
    });
    assert.equal(reLogin.status, 200);
    const tokenA = reLogin.data.token;

    const meResume = await ctx.request<{ onboardingStatus: string }>('/api/school/me', {
      token: tokenA,
    });
    assert.equal(meResume.data.onboardingStatus, 'in_progress');
    const stateResume = await ctx.request<{
      progress: { status: string; currentStep: number; completedSteps: number[]; draft: { customNote?: string } };
    }>('/api/school/app/onboarding', { token: tokenA });
    assert.equal(stateResume.data.progress.status, 'in_progress');
    assert.equal(stateResume.data.progress.currentStep, 4);
    assert.equal(stateResume.data.progress.draft.customNote, 'Pause avant import élèves');

    // 7. Téléchargement des modèles XLSX & CSV
    const tplXlsx = await ctx.request('/api/school/app/imports/template/students?format=xlsx', {
      token: tokenA,
    });
    assert.equal(tplXlsx.status, 200);
    assert.ok(tplXlsx.rawBuffer && tplXlsx.rawBuffer.subarray(0, 2).toString('utf8') === 'PK');

    const tplCsv = await ctx.request('/api/school/app/imports/template/students?format=csv', {
      token: tokenA,
    });
    assert.equal(tplCsv.status, 200);
    assert.ok(tplCsv.rawText && tplCsv.rawText.includes('Nom'));

    // 8. Tests sécurité upload (fichier vide, faux xlsx sans magic PK, XXE XML, dépassement 5 Mo, injection formules)
    const emptyRes = await ctx.request('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: { entityType: 'students', fileName: 'vide.csv', fileBase64: '' },
    });
    assert.equal(emptyRes.status, 400);

    const fakeXlsx = await ctx.request('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: {
        entityType: 'students',
        fileName: 'malicious.xlsx',
        fileBase64: Buffer.from('NOT_A_ZIP_ARCHIVE_EXE').toString('base64'),
      },
    });
    assert.equal(fakeXlsx.status, 400);

    const xxeZip = zipSync({
      '[Content_Types].xml': strToU8(
        `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><Types/>`
      ),
    });
    const xxeRes = await ctx.request('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: {
        entityType: 'students',
        fileName: 'xxe.xlsx',
        fileBase64: Buffer.from(xxeZip).toString('base64'),
      },
    });
    assert.equal(xxeRes.status, 400);

    const oversizedB64 = Buffer.alloc(5 * 1024 * 1024 + 2048, 65).toString('base64');
    const oversizedRes = await ctx.request('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: {
        entityType: 'students',
        fileName: 'huge.csv',
        fileBase64: oversizedB64,
      },
    });
    assert.equal(oversizedRes.status, 400);

    // Test neutralisation d'injection de formules Excel sur CSV brut non échappé
    const rawFormulaCsv = Buffer.from(
      'Nom;Prénom;Date de naissance;Classe\n=CMD|"/C calc"!A0;Test;@SUM(1+1);3AC-A\n',
      'utf8'
    );
    const formulaRes = await ctx.request<{
      formulaNeutralizedCount: number;
      validation: { rows: Array<{ normalized: Record<string, string> }> };
    }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: {
        entityType: 'students',
        fileName: 'formula-attack.csv',
        fileBase64: rawFormulaCsv.toString('base64'),
        academicYearId: yearId,
      },
    });
    assert.equal(formulaRes.status, 201);
    assert.ok(
      formulaRes.data.formulaNeutralizedCount >= 2,
      'Les formules CSV (=CMD, @SUM) doivent être neutralisées'
    );
    assert.ok(!formulaRes.data.validation.rows[0].normalized.lastName.startsWith('='));

    // 9. Analyse d'un fichier XLSX élèves avec en-têtes variés, erreurs intentionnelles et doublons
    const studentsWorkbook = buildXlsxBuffer([
      {
        name: 'Élèves',
        headers: ['Nom élève', 'Prénom élève', 'Date naissance', 'Classe', 'Téléphone', 'Email parent', 'Sexe'],
        rows: [
          ['Bennani', 'Salma', '2012-04-15', '3AC-A', '+212 6 11 22 33 44', 'parent.bennani@test.ma', 'F'],
          ['Tazi', 'Youssef', '31/02/2012', '3AC-A', '+212 6 22 33 44 55', 'parent.tazi@test.ma', 'M'], // Date invalide
          ['Idrissi', 'Lina', '2012-09-20', 'ClasseInconnue', '+212 6 33 44 55 66', 'parent.idrissi@test.ma', 'F'], // Classe introuvable
          ['Bennani', 'Salma', '2012-04-15', '3AC-A', '+212 6 11 22 33 44', 'parent.bennani@test.ma', 'F'], // Doublon intra-fichier
          ['Fassi', 'Omar', '2012-11-02', '3AC-B', '+212 6 44 55 66 77', 'parent.fassi@test.ma', 'M'], // Sera ignorée
        ],
      },
    ]);

    const analyzed = await ctx.request<{
      job: { id: string; totalRows: number; validRows: number; errorRows: number; duplicateRows: number };
      mapping: Record<string, string>;
      formulaNeutralizedCount: number;
      validation: {
        rows: Array<{ rowNumber: number; status: string; errors: Array<{ message: string }> }>;
      };
    }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: {
        entityType: 'students',
        fileName: 'eleves-alamal.xlsx',
        fileBase64: studentsWorkbook.toString('base64'),
        academicYearId: yearId,
      },
    });
    assert.equal(analyzed.status, 201);
    const jobId = analyzed.data.job.id;
    assert.equal(analyzed.data.job.totalRows, 5);
    assert.equal(analyzed.data.mapping['Nom élève'], 'lastName');
    assert.equal(analyzed.data.mapping['Prénom élève'], 'firstName');
    assert.equal(analyzed.data.mapping['Date naissance'], 'birthDate');
    assert.equal(analyzed.data.mapping['Classe'], 'className');

    const rowErrors = analyzed.data.validation.rows;
    assert.ok(
      rowErrors.find((r) => r.rowNumber === 3)?.errors.some((e) => e.message.includes('Date de naissance invalide'))
    );
    assert.ok(
      rowErrors.find((r) => r.rowNumber === 4)?.errors.some((e) => e.message.includes('Classe introuvable'))
    );
    assert.equal(rowErrors.find((r) => r.rowNumber === 5)?.status, 'duplicate');

    // Export CSV des erreurs avant correction (doit contenir BOM et neutraliser formules)
    const errCsv = await ctx.request(`/api/school/app/imports/jobs/${jobId}/errors-export?format=csv`, {
      token: tokenA,
    });
    assert.equal(errCsv.status, 200);
    assert.ok(errCsv.rawText && errCsv.rawText.includes('Date de naissance invalide'));

    // 10. Correction inline + ignorance de ligne + revalidation
    const revalidated = await ctx.request<{
      job: { validRows: number; errorRows: number; duplicateRows: number };
      validation: { ignoredRowsCount: number };
    }>(`/api/school/app/imports/jobs/${jobId}/mapping`, {
      method: 'PUT',
      token: tokenA,
      body: {
        academicYearId: yearId,
        rowOverrides: {
          '3': { birthDate: '2012-02-28' },
          '4': { className: '3AC-B' },
        },
        ignoredRows: [6], // ligne Excel 6 (Omar Fassi) ignorée
      },
    });
    assert.equal(revalidated.status, 200);
    assert.equal(revalidated.data.job.errorRows, 0);
    assert.equal(revalidated.data.job.validRows, 3);
    assert.equal(revalidated.data.validation.ignoredRowsCount, 1);

    // 11. Exécution transactionnelle + idempotence + nettoyage tampon + présence dans module Élèves
    const idemKey = 'idem-students-test-1';
    const exec1 = await ctx.request<{
      alreadyExecuted: boolean;
      job: { status: string; createdCount: number; skippedCount: number };
      report: { createdCount: number; skippedCount: number };
    }>(`/api/school/app/imports/jobs/${jobId}/execute`, {
      method: 'POST',
      token: tokenA,
      body: { idempotencyKey: idemKey, duplicateStrategy: 'skip', batchMode: 'skip_invalid' },
    });
    assert.equal(exec1.status, 200);
    assert.equal(exec1.data.alreadyExecuted, false);
    assert.equal(exec1.data.report.createdCount, 3);

    const execRepeat = await ctx.request<{ alreadyExecuted: boolean; report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${jobId}/execute`,
      {
        method: 'POST',
        token: tokenA,
        body: { idempotencyKey: idemKey },
      }
    );
    assert.equal(execRepeat.status, 200);
    assert.equal(execRepeat.data.alreadyExecuted, true);
    assert.equal(execRepeat.data.report.createdCount, 3);

    // Vérifier nettoyage du buffer parsed_rows_json après exécution
    const jobRowAfter = ctx.db
      .prepare('SELECT parsed_rows_json FROM import_jobs WHERE id = ?')
      .get(jobId) as { parsed_rows_json: string };
    assert.equal(jobRowAfter.parsed_rows_json, '[]');

    // Vérifier présence des élèves dans le module existant
    const studentsList = await ctx.request<{ items: Array<{ last_name: string; first_name: string }> }>(
      '/api/school/app/students',
      { token: tokenA }
    );
    assert.equal(studentsList.status, 200);
    assert.equal(studentsList.data.items.length, 3);
    assert.ok(studentsList.data.items.every((s) => !s.last_name.startsWith('=')));

    // Historique & rapport CSV d'exécution
    const historyRes = await ctx.request<{ history: Array<{ id: string; job_id: string }> }>(
      '/api/school/app/imports/history',
      { token: tokenA }
    );
    assert.equal(historyRes.status, 200);
    assert.ok(historyRes.data.history.some((h) => h.job_id === jobId));

    const reportCsv = await ctx.request(`/api/school/app/imports/jobs/${jobId}/report-export`, {
      token: tokenA,
    });
    assert.equal(reportCsv.status, 200);
    assert.ok(reportCsv.rawText && reportCsv.rawText.includes('eleves-alamal.xlsx'));

    // 12. Imports CSV/XLSX des 5 autres entités (classes, enseignants, matières, parents, frais)
    // 12a. Classes CSV
    const clsCsv = buildCsvBuffer(
      ['Nom classe', 'Niveau', 'Capacité'],
      [
        ['2AC-A', 'Collège', '30'],
        ['TC-S1', 'Lycée', '34'],
      ]
    );
    const clsAna = await ctx.request<{ job: { id: string } }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: { entityType: 'classes', fileName: 'classes.csv', fileBase64: clsCsv.toString('base64'), academicYearId: yearId },
    });
    assert.equal(clsAna.status, 201);
    const clsExec = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${clsAna.data.job.id}/execute`,
      { method: 'POST', token: tokenA, body: {} }
    );
    assert.equal(clsExec.data.report.createdCount, 2);

    // 12b. Enseignants CSV
    const tchCsv = buildCsvBuffer(
      ['Nom', 'Prénom', 'Email', 'Téléphone', 'Spécialité'],
      [['Chraibi', 'Nadia', 'nadia.chraibi@alamal.test', '+212 6 55 44 33 22', 'Mathématiques']]
    );
    const tchAna = await ctx.request<{ job: { id: string } }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: { entityType: 'teachers', fileName: 'profs.csv', fileBase64: tchCsv.toString('base64') },
    });
    assert.equal(tchAna.status, 201);
    const tchExec = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${tchAna.data.job.id}/execute`,
      { method: 'POST', token: tokenA, body: {} }
    );
    assert.equal(tchExec.status, 200);
    assert.equal(tchExec.data.report.createdCount, 1);

    // 12c. Matières XLSX
    const subXlsx = buildXlsxBuffer([
      {
        name: 'Matières',
        headers: ['Nom matière', 'Code', 'Niveau'],
        rows: [['Philosophie', 'PHILO', 'Lycée']],
      },
    ]);
    const subAna = await ctx.request<{ job: { id: string } }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: { entityType: 'subjects', fileName: 'matieres.xlsx', fileBase64: subXlsx.toString('base64') },
    });
    assert.equal(subAna.status, 201);
    const subExec = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${subAna.data.job.id}/execute`,
      { method: 'POST', token: tokenA, body: {} }
    );
    assert.equal(subExec.status, 200);
    assert.equal(subExec.data.report.createdCount, 1);

    // 12d. Parents / Responsables légaux CSV
    const grdCsv = buildCsvBuffer(
      ['Nom élève', 'Prénom élève', 'Nom complet', 'Téléphone', 'Email', 'Lien parenté'],
      [['Tazi', 'Youssef', 'M. Rachid Tazi', '+212 6 22 33 44 55', 'rachid.tazi@test.ma', 'Père']]
    );
    const grdAna = await ctx.request<{ job: { id: string } }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: { entityType: 'guardians', fileName: 'parents.csv', fileBase64: grdCsv.toString('base64') },
    });
    assert.equal(grdAna.status, 201);
    const grdExec = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${grdAna.data.job.id}/execute`,
      { method: 'POST', token: tokenA, body: {} }
    );
    assert.equal(grdExec.status, 200);
    assert.equal(grdExec.data.report.createdCount, 1);

    // 12e. Frais de scolarité CSV
    const tuiCsv = buildCsvBuffer(
      ['Nom élève', 'Prénom élève', 'Libellé de l’échéance', 'Montant brut', 'Date d’échéance'],
      [['Idrissi', 'Lina', 'Scolarité Octobre', '1500', '2026-10-05']]
    );
    const tuiAna = await ctx.request<{ job: { id: string } }>('/api/school/app/imports/analyze', {
      method: 'POST',
      token: tokenA,
      body: { entityType: 'tuition', fileName: 'frais.csv', fileBase64: tuiCsv.toString('base64'), academicYearId: yearId },
    });
    assert.equal(tuiAna.status, 201);
    const tuiExec = await ctx.request<{ report: { createdCount: number } }>(
      `/api/school/app/imports/jobs/${tuiAna.data.job.id}/execute`,
      { method: 'POST', token: tokenA, body: {} }
    );
    assert.equal(tuiExec.status, 200);
    assert.equal(tuiExec.data.report.createdCount, 1);

    // Vérifier propagation dans les modules existants
    const teachersRes = await ctx.request<{ items: Array<{ first_name: string; last_name: string }> }>('/api/school/app/teachers', { token: tokenA });
    assert.ok(teachersRes.data.items.some((t) => `${t.first_name} ${t.last_name}`.toLowerCase().includes('chraibi')));
    const subjectsRes = await ctx.request<{ items: Array<{ name: string }> }>('/api/school/app/subjects', { token: tokenA });
    assert.ok(subjectsRes.data.items.some((s) => s.name === 'Philosophie'));
    const chargesRes = await ctx.request<{ charges: Array<{ label: string }> }>('/api/school/app/tuition/charges', { token: tokenA });
    assert.ok(chargesRes.data.charges.some((c) => c.label === 'Scolarité Octobre'));

    // 13. Finalisation Onboarding Étapes 6, 7 & 9 -> onboardingStatus === 'completed'
    const step6 = await ctx.request('/api/school/app/onboarding/steps/subjects', {
      method: 'POST',
      token: tokenA,
      body: { subjects: [{ name: 'Mathématiques', code: 'MATH', level: 'Collège' }] },
    });
    assert.equal(step6.status, 200);

    const step7 = await ctx.request('/api/school/app/onboarding/steps/tuition', {
      method: 'POST',
      token: tokenA,
      body: {
        currency: 'MAD',
        enabledFeeCategories: ['inscription', 'mensualite'],
        feeTypes: [{ name: 'Mensualité Collège', category: 'mensualite', defaultAmount: 1400 }],
      },
    });
    assert.equal(step7.status, 200);

    const step9 = await ctx.request<{ progress: { status: string } }>(
      '/api/school/app/onboarding/steps/complete',
      { method: 'POST', token: tokenA, body: {} }
    );
    assert.equal(step9.status, 200);
    assert.equal(step9.data.progress.status, 'completed');

    const meDone = await ctx.request<{ onboardingStatus: string }>('/api/school/me', {
      token: tokenA,
    });
    assert.equal(meDone.data.onboardingStatus, 'completed');

    // 14. Sécurité RBAC & Isolation Multi-Tenant
    // School B ne peut pas voir le job ou l'historique de School A
    const crossTenantJob = await ctx.request(`/api/school/app/imports/jobs/${jobId}`, {
      token: schoolB.token,
    });
    assert.equal(crossTenantJob.status, 404);

    const schoolBStudents = await ctx.request<{ items: unknown[] }>('/api/school/app/students', {
      token: schoolB.token,
    });
    assert.equal(schoolBStudents.data.items.length, 0);

    // Enseignant invité ne peut pas accéder à /onboarding ni /imports
    const inviteTeacher = await ctx.request<{ activationUrl: string }>('/api/school/app/users/invite', {
      method: 'POST',
      token: tokenA,
      body: {
        fullName: 'Pr. Nadia Chraibi',
        email: 'nadia.portal@alamal.test',
        schoolRole: 'enseignant',
      },
    });
    assert.equal(inviteTeacher.status, 201);
    const tActToken = new URL(inviteTeacher.data.activationUrl).searchParams.get('token')!;
    const tAct = await ctx.request('/api/auth/activate', {
      method: 'POST',
      body: { token: tActToken, password: 'TeacherPassword2026!' },
    });
    assert.equal(tAct.status, 200);
    const tLogin = await ctx.request<{ token: string }>('/api/auth/school/login', {
      method: 'POST',
      body: { email: 'nadia.portal@alamal.test', password: 'TeacherPassword2026!' },
    });
    assert.equal(tLogin.status, 200);

    const teacherOnboarding = await ctx.request('/api/school/app/onboarding', {
      token: tLogin.data.token,
    });
    assert.equal(teacherOnboarding.status, 403);

    const teacherImport = await ctx.request('/api/school/app/imports/history', {
      token: tLogin.data.token,
    });
    assert.equal(teacherImport.status, 403);

    console.log('✅ Tous les tests Onboarding 9 étapes, Import Excel/CSV, Sécurité & Multi-tenant ont réussi !');
  } finally {
    await ctx.close();
  }
}

run().catch((err) => {
  console.error('❌ Échec test Onboarding/Import:', err);
  process.exit(1);
});
