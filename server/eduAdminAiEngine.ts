import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { DatabaseSync } from 'node:sqlite';
import { generateId, normalizeText } from './crypto.ts';
import type { AuthenticatedSession } from './saasEngine.ts';
import { SaasError } from './saasEngine.ts';
import type { SchoolActorContext, SchoolEngine } from './schoolEngine.ts';

export const EDUADMIN_AI_MODEL = 'gemini-4-hydrogen';

export interface EffectifsClassBreakdown {
  id: string;
  name: string;
  level: string;
  sectionGroup: string | null;
  maxCapacity: number;
  enrolledCount: number;
  availableSeats: number;
  fillRatePercent: number;
  homeroomTeacherName: string | null;
}

export interface EffectifsLevelBreakdown {
  level: string;
  classesCount: number;
  totalCapacity: number;
  enrolledCount: number;
  availableSeats: number;
  fillRatePercent: number;
}

export interface EffectifsSnapshot {
  generatedAt: string;
  scope: {
    domain: 'effectifs';
    tenantId: string;
    schoolName: string;
    city: string | null;
    actorRole: string;
    academicYear: {
      id: string;
      name: string;
      startDate: string;
      endDate: string;
      status: string;
    } | null;
    availableYears: Array<{
      id: string;
      name: string;
      status: string;
    }>;
  };
  students: {
    totalRegistered: number;
    active: number;
    inactive: number;
    graduated: number;
    transferred: number;
    archived: number;
    activeGender: {
      male: number;
      female: number;
      unspecified: number;
    };
    unassignedActiveInYear: number;
  };
  enrollments: {
    totalInYear: number;
    confirmed: number;
    pending: number;
    draft: number;
    cancelled: number;
    byTypeConfirmedOrPending: {
      new: number;
      reenrollment: number;
      transfer: number;
      departure: number;
    };
  };
  classes: {
    activeCount: number;
    totalCapacity: number;
    totalEnrolledConfirmed: number;
    availableSeats: number;
    overallFillRatePercent: number;
    nearFullCount: number;
    emptyCount: number;
    byLevel: EffectifsLevelBreakdown[];
    items: EffectifsClassBreakdown[];
  };
  teachers: {
    total: number;
    active: number;
    inactive: number;
    assignedInYear: number;
    bySpecialty: Array<{ specialty: string; activeCount: number }>;
  };
  schoolUsers: {
    total: number;
    active: number;
    pendingActivation: number;
    byRole: {
      direction: number;
      administration: number;
      enseignant: number;
      parent: number;
    };
  };
}

export interface EduAdminAiHistoryRecord {
  id: string;
  academicYearId: string | null;
  question: string;
  answer: string;
  modelUsed: string;
  createdAt: string;
  snapshotSummary: {
    academicYearName: string | null;
    activeStudents: number;
    confirmedEnrollments: number;
    activeClasses: number;
    overallFillRatePercent: number;
    activeTeachers: number;
  };
}

export type EduAdminTextGenerator = (params: {
  model: string;
  systemInstruction: string;
  prompt: string;
}) => Promise<string>;

function createDefaultGeminiGenerator(): EduAdminTextGenerator {
  return async ({ model, systemInstruction, prompt }) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      throw new SaasError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'La clé serveur du service IA n’est pas encore configurée dans Settings > Secrets.'
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw new SaasError(
          502,
          'GEMINI_EMPTY_RESPONSE',
          'EduAdmin AI n’a reçu aucune réponse exploitable du modèle.'
        );
      }
      return text;
    } catch (err) {
      if (err instanceof SaasError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        throw new SaasError(
          502,
          'GEMINI_AUTH_ERROR',
          'Clé API Gemini refusée ou non autorisée. Vérifiez Settings > Secrets.'
        );
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        throw new SaasError(
          429,
          'GEMINI_RATE_LIMIT',
          'Quota du service IA temporairement atteint. Veuillez réessayer dans quelques instants.'
        );
      }
      if (/NOT_FOUND|404/i.test(msg)) {
        throw new SaasError(
          502,
          'GEMINI_MODEL_NOT_FOUND',
          'Modèle IA indisponible. Vérifiez la configuration du modèle serveur.'
        );
      }
      throw new SaasError(
        502,
        'GEMINI_UPSTREAM_ERROR',
        `Erreur du service IA lors de la génération : ${msg}`
      );
    }
  };
}

export function ensureEduAdminAiSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS eduadmin_ai_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES schools(tenant_id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      user_role TEXT NOT NULL,
      academic_year_id TEXT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      model_used TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_eduadmin_ai_tenant_user
      ON eduadmin_ai_logs(tenant_id, user_id, created_at DESC);
  `);
}

export class EduAdminAiEngine {
  private readonly db: DatabaseSync;
  private readonly schoolEngine: SchoolEngine;
  private readonly generateText: EduAdminTextGenerator;

  constructor(
    db: DatabaseSync,
    schoolEngine: SchoolEngine,
    textGenerator?: EduAdminTextGenerator
  ) {
    this.db = db;
    this.schoolEngine = schoolEngine;
    ensureEduAdminAiSchema(db);
    this.generateText = textGenerator || createDefaultGeminiGenerator();
  }

  requireAuthorizedContext(session: AuthenticatedSession): SchoolActorContext {
    return this.schoolEngine.requireContext(session, {
      allowedRoles: ['direction', 'administration'],
      requiredFeature: 'ai_assistant',
    });
  }

  getAiQuotaSummary(tenantId: string): {
    monthlyQuota: number;
    usedThisMonth: number;
    remainingThisMonth: number;
    monthKey: string;
  } {
    const monthKey = new Date().toISOString().slice(0, 7);
    const planRow = this.db
      .prepare(
        `SELECT sub.ai_quota_override, p.ai_monthly_quota
         FROM schools s
         JOIN subscriptions sub ON sub.school_id = s.id
         JOIN plans p ON p.code = sub.plan_code
         WHERE s.tenant_id = ?
         ORDER BY sub.created_at DESC
         LIMIT 1`
      )
      .get(tenantId) as
      | { ai_quota_override: number | null; ai_monthly_quota: number | null }
      | undefined;

    const monthlyQuota =
      planRow?.ai_quota_override !== null && planRow?.ai_quota_override !== undefined
        ? Math.max(0, Number(planRow.ai_quota_override) || 0)
        : Math.max(0, Number(planRow?.ai_monthly_quota) || 0);

    const usedRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM eduadmin_ai_logs
         WHERE tenant_id = ?
           AND substr(created_at, 1, 7) = ?
           AND question NOT LIKE '[EduSupport AI]%'`
      )
      .get(tenantId, monthKey) as { cnt: number } | undefined;

    const usedThisMonth = Number(usedRow?.cnt) || 0;
    const remainingThisMonth = Math.max(0, monthlyQuota - usedThisMonth);

    return {
      monthlyQuota,
      usedThisMonth,
      remainingThisMonth,
      monthKey,
    };
  }

  private enforceMonthlyAiQuota(ctx: SchoolActorContext): void {
    const quota = this.getAiQuotaSummary(ctx.tenantId);
    if (quota.monthlyQuota <= 0 || quota.usedThisMonth >= quota.monthlyQuota) {
      throw new SaasError(
        429,
        'AI_QUOTA_EXCEEDED',
        `Votre quota mensuel d’utilisation IA (${quota.usedThisMonth}/${quota.monthlyQuota} requêtes ce mois-ci) est atteint. Contactez l’équipe EduSmart AI ou passez à un quota supérieur.`
      );
    }
  }

  getEffectifsSnapshot(
    ctx: SchoolActorContext,
    requestedAcademicYearId?: string | null
  ): EffectifsSnapshot {
    const schoolRow = this.db
      .prepare(`SELECT name, city FROM schools WHERE tenant_id = ?`)
      .get(ctx.tenantId) as { name: string; city: string | null } | undefined;

    const availableYears = this.db
      .prepare(
        `SELECT id, name, start_date, end_date, status
         FROM academic_years
         WHERE tenant_id = ?
         ORDER BY CASE WHEN status = 'active' THEN 0 WHEN status = 'draft' THEN 1 ELSE 2 END, start_date DESC`
      )
      .all(ctx.tenantId) as Array<{
      id: string;
      name: string;
      start_date: string;
      end_date: string;
      status: string;
    }>;

    let selectedYear: (typeof availableYears)[number] | null = null;
    if (requestedAcademicYearId && requestedAcademicYearId.trim()) {
      const targetId = requestedAcademicYearId.trim();
      selectedYear = availableYears.find((y) => y.id === targetId) || null;
      if (!selectedYear) {
        throw new SaasError(404, 'YEAR_NOT_FOUND', 'Année scolaire demandée introuvable.');
      }
    } else {
      selectedYear = availableYears[0] || null;
    }

    // 1. Effectifs élèves (données agrégées uniquement, sans aucune donnée nominative)
    const studentStatusRows = this.db
      .prepare(
        `SELECT status, COUNT(*) AS cnt
         FROM students
         WHERE tenant_id = ?
         GROUP BY status`
      )
      .all(ctx.tenantId) as Array<{ status: string; cnt: number }>;

    const statusCounts: Record<string, number> = {};
    let totalRegistered = 0;
    for (const r of studentStatusRows) {
      statusCounts[r.status] = Number(r.cnt) || 0;
      totalRegistered += Number(r.cnt) || 0;
    }

    const genderRows = this.db
      .prepare(
        `SELECT COALESCE(gender, 'N') AS gender_code, COUNT(*) AS cnt
         FROM students
         WHERE tenant_id = ? AND status = 'active'
         GROUP BY COALESCE(gender, 'N')`
      )
      .all(ctx.tenantId) as Array<{ gender_code: string; cnt: number }>;

    const genderMap: Record<string, number> = {};
    for (const g of genderRows) {
      genderMap[g.gender_code] = Number(g.cnt) || 0;
    }

    // 2. Inscriptions sur l'année sélectionnée
    let totalInYear = 0;
    const enrollStatusMap: Record<string, number> = {};
    const enrollTypeMap: Record<string, number> = {};
    let unassignedActiveInYear = statusCounts.active || 0;

    if (selectedYear) {
      const enrollRows = this.db
        .prepare(
          `SELECT status, enrollment_type, COUNT(*) AS cnt
           FROM enrollments
           WHERE tenant_id = ? AND academic_year_id = ?
           GROUP BY status, enrollment_type`
        )
        .all(ctx.tenantId, selectedYear.id) as Array<{
        status: string;
        enrollment_type: string;
        cnt: number;
      }>;

      for (const row of enrollRows) {
        const c = Number(row.cnt) || 0;
        totalInYear += c;
        enrollStatusMap[row.status] = (enrollStatusMap[row.status] || 0) + c;
        if (row.status === 'confirmee' || row.status === 'en_attente') {
          enrollTypeMap[row.enrollment_type] = (enrollTypeMap[row.enrollment_type] || 0) + c;
        }
      }

      const unassignedRow = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM students s
           WHERE s.tenant_id = ? AND s.status = 'active'
             AND NOT EXISTS (
               SELECT 1 FROM enrollments e
               WHERE e.tenant_id = s.tenant_id
                 AND e.student_id = s.id
                 AND e.academic_year_id = ?
                 AND e.status = 'confirmee'
             )`
        )
        .get(ctx.tenantId, selectedYear.id) as { cnt: number };
      unassignedActiveInYear = Number(unassignedRow?.cnt) || 0;
    }

    // 3. Classes, capacités et taux de remplissage
    const classItems: EffectifsClassBreakdown[] = [];
    if (selectedYear) {
      const classRows = this.db
        .prepare(
          `SELECT c.id, c.name, c.level, c.section_group, c.max_capacity,
                  t.first_name AS teacher_first_name, t.last_name AS teacher_last_name,
                  COUNT(e.id) AS enrolled_count
           FROM classes c
           LEFT JOIN teachers t
             ON t.id = c.homeroom_teacher_id AND t.tenant_id = c.tenant_id
           LEFT JOIN enrollments e
             ON e.class_id = c.id
            AND e.tenant_id = c.tenant_id
            AND e.academic_year_id = c.academic_year_id
            AND e.status = 'confirmee'
           WHERE c.tenant_id = ? AND c.academic_year_id = ? AND c.status = 'active'
           GROUP BY c.id
           ORDER BY c.level ASC, c.name ASC`
        )
        .all(ctx.tenantId, selectedYear.id) as Array<{
        id: string;
        name: string;
        level: string;
        section_group: string | null;
        max_capacity: number;
        teacher_first_name: string | null;
        teacher_last_name: string | null;
        enrolled_count: number;
      }>;

      for (const c of classRows) {
        const cap = Math.max(0, Number(c.max_capacity) || 0);
        const enrolled = Number(c.enrolled_count) || 0;
        const available = Math.max(0, cap - enrolled);
        const fillRate = cap > 0 ? Math.round((enrolled / cap) * 1000) / 10 : 0;
        const homeroom =
          c.teacher_first_name && c.teacher_last_name
            ? `${c.teacher_first_name} ${c.teacher_last_name}`
            : null;
        classItems.push({
          id: c.id,
          name: c.name,
          level: c.level,
          sectionGroup: c.section_group,
          maxCapacity: cap,
          enrolledCount: enrolled,
          availableSeats: available,
          fillRatePercent: fillRate,
          homeroomTeacherName: homeroom,
        });
      }
    }

    const levelAggMap = new Map<
      string,
      { classesCount: number; totalCapacity: number; enrolledCount: number }
    >();
    let totalCapacity = 0;
    let totalEnrolledConfirmed = 0;
    let nearFullCount = 0;
    let emptyCount = 0;

    for (const c of classItems) {
      totalCapacity += c.maxCapacity;
      totalEnrolledConfirmed += c.enrolledCount;
      if (c.fillRatePercent >= 85) nearFullCount++;
      if (c.enrolledCount === 0) emptyCount++;

      const prev = levelAggMap.get(c.level) || {
        classesCount: 0,
        totalCapacity: 0,
        enrolledCount: 0,
      };
      prev.classesCount += 1;
      prev.totalCapacity += c.maxCapacity;
      prev.enrolledCount += c.enrolledCount;
      levelAggMap.set(c.level, prev);
    }

    const byLevel: EffectifsLevelBreakdown[] = Array.from(levelAggMap.entries()).map(
      ([level, agg]) => ({
        level,
        classesCount: agg.classesCount,
        totalCapacity: agg.totalCapacity,
        enrolledCount: agg.enrolledCount,
        availableSeats: Math.max(0, agg.totalCapacity - agg.enrolledCount),
        fillRatePercent:
          agg.totalCapacity > 0
            ? Math.round((agg.enrolledCount / agg.totalCapacity) * 1000) / 10
            : 0,
      })
    );

    const overallFillRatePercent =
      totalCapacity > 0
        ? Math.round((totalEnrolledConfirmed / totalCapacity) * 1000) / 10
        : 0;

    // 4. Effectifs Enseignants
    const teacherStatusRows = this.db
      .prepare(
        `SELECT status, COUNT(*) AS cnt
         FROM teachers
         WHERE tenant_id = ?
         GROUP BY status`
      )
      .all(ctx.tenantId) as Array<{ status: string; cnt: number }>;

    let activeTeachers = 0;
    let inactiveTeachers = 0;
    for (const r of teacherStatusRows) {
      if (r.status === 'active') activeTeachers = Number(r.cnt) || 0;
      else if (r.status === 'inactive') inactiveTeachers = Number(r.cnt) || 0;
    }

    const specialtyRows = this.db
      .prepare(
        `SELECT specialty, COUNT(*) AS cnt
         FROM teachers
         WHERE tenant_id = ? AND status = 'active'
         GROUP BY specialty
         ORDER BY cnt DESC, specialty ASC`
      )
      .all(ctx.tenantId) as Array<{ specialty: string; cnt: number }>;

    let assignedTeachersCount = 0;
    if (selectedYear) {
      const assignedRow = this.db
        .prepare(
          `SELECT COUNT(DISTINCT teacher_id) AS cnt FROM (
             SELECT teacher_id FROM class_assignments
             WHERE tenant_id = ? AND academic_year_id = ?
             UNION
             SELECT homeroom_teacher_id AS teacher_id FROM classes
             WHERE tenant_id = ? AND academic_year_id = ? AND status = 'active' AND homeroom_teacher_id IS NOT NULL
           )`
        )
        .get(ctx.tenantId, selectedYear.id, ctx.tenantId, selectedYear.id) as { cnt: number };
      assignedTeachersCount = Number(assignedRow?.cnt) || 0;
    }

    // 5. Utilisateurs internes de l'établissement
    const userRows = this.db
      .prepare(
        `SELECT school_role, status, COUNT(*) AS cnt
         FROM school_users
         WHERE tenant_id = ?
         GROUP BY school_role, status`
      )
      .all(ctx.tenantId) as Array<{ school_role: string; status: string; cnt: number }>;

    let totalUsers = 0;
    let activeUsers = 0;
    let pendingActivation = 0;
    const roleCounts = {
      direction: 0,
      administration: 0,
      enseignant: 0,
      parent: 0,
    };

    for (const r of userRows) {
      const c = Number(r.cnt) || 0;
      totalUsers += c;
      if (r.status === 'active') activeUsers += c;
      if (r.status === 'pending_activation') pendingActivation += c;
      if (r.school_role in roleCounts) {
        roleCounts[r.school_role as keyof typeof roleCounts] += c;
      }
    }

    return {
      generatedAt: new Date().toISOString(),
      scope: {
        domain: 'effectifs',
        tenantId: ctx.tenantId,
        schoolName: schoolRow?.name || ctx.schoolName,
        city: schoolRow?.city || null,
        actorRole: ctx.schoolRole,
        academicYear: selectedYear
          ? {
              id: selectedYear.id,
              name: selectedYear.name,
              startDate: selectedYear.start_date,
              endDate: selectedYear.end_date,
              status: selectedYear.status,
            }
          : null,
        availableYears: availableYears.map((y) => ({
          id: y.id,
          name: y.name,
          status: y.status,
        })),
      },
      students: {
        totalRegistered,
        active: statusCounts.active || 0,
        inactive: statusCounts.inactive || 0,
        graduated: statusCounts.graduated || 0,
        transferred: statusCounts.transferred || 0,
        archived: statusCounts.archived || 0,
        activeGender: {
          male: genderMap.M || 0,
          female: genderMap.F || 0,
          unspecified: genderMap.N || 0,
        },
        unassignedActiveInYear,
      },
      enrollments: {
        totalInYear,
        confirmed: enrollStatusMap.confirmee || 0,
        pending: enrollStatusMap.en_attente || 0,
        draft: enrollStatusMap.brouillon || 0,
        cancelled: enrollStatusMap.annulee || 0,
        byTypeConfirmedOrPending: {
          new: enrollTypeMap.new || 0,
          reenrollment: enrollTypeMap.reenrollment || 0,
          transfer: enrollTypeMap.transfer || 0,
          departure: enrollTypeMap.departure || 0,
        },
      },
      classes: {
        activeCount: classItems.length,
        totalCapacity,
        totalEnrolledConfirmed,
        availableSeats: Math.max(0, totalCapacity - totalEnrolledConfirmed),
        overallFillRatePercent,
        nearFullCount,
        emptyCount,
        byLevel,
        items: classItems,
      },
      teachers: {
        total: activeTeachers + inactiveTeachers,
        active: activeTeachers,
        inactive: inactiveTeachers,
        assignedInYear: assignedTeachersCount,
        bySpecialty: specialtyRows.map((s) => ({
          specialty: s.specialty,
          activeCount: Number(s.cnt) || 0,
        })),
      },
      schoolUsers: {
        total: totalUsers,
        active: activeUsers,
        pendingActivation,
        byRole: roleCounts,
      },
    };
  }

  getContext(
    ctx: SchoolActorContext,
    requestedAcademicYearId?: string | null
  ): {
    assistant: {
      id: 'eduadmin_ai';
      name: 'EduAdmin AI';
      hubName: 'IA centralisée';
      domain: 'effectifs';
      description: string;
      model: string;
      suggestedQuestions: string[];
    };
    snapshot: EffectifsSnapshot;
    history: EduAdminAiHistoryRecord[];
    quota: {
      monthlyQuota: number;
      usedThisMonth: number;
      remainingThisMonth: number;
      monthKey: string;
    };
  } {
    const snapshot = this.getEffectifsSnapshot(ctx, requestedAcademicYearId);
    const history = this.listHistory(ctx);
    const quota = this.getAiQuotaSummary(ctx.tenantId);

    return {
      assistant: {
        id: 'eduadmin_ai',
        name: 'EduAdmin AI',
        hubName: 'IA centralisée',
        domain: 'effectifs',
        description:
          'Assistant analytique réservé à la Direction et à l’Administration pour interroger les effectifs réels et autorisés de l’établissement.',
        model: EDUADMIN_AI_MODEL,
        suggestedQuestions: [
          'Quel est l’effectif total de mon établissement et la répartition par niveau ?',
          'Quelles classes approchent de leur capacité maximale ou ont encore des places disponibles ?',
          'Combien d’élèves actifs ne sont pas encore affectés à une classe cette année ?',
          'Quel est l’effectif des enseignants actifs et leur répartition par spécialité ?',
        ],
      },
      snapshot,
      history,
      quota,
    };
  }

  listHistory(ctx: SchoolActorContext): EduAdminAiHistoryRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, academic_year_id, question, answer, model_used, snapshot_json, created_at
         FROM eduadmin_ai_logs
         WHERE tenant_id = ? AND user_id = ?
         ORDER BY created_at DESC
         LIMIT 20`
      )
      .all(ctx.tenantId, ctx.userId) as Array<{
      id: string;
      academic_year_id: string | null;
      question: string;
      answer: string;
      model_used: string;
      snapshot_json: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      academicYearId: r.academic_year_id,
      question: r.question,
      answer: r.answer,
      modelUsed: r.model_used,
      createdAt: r.created_at,
      snapshotSummary: JSON.parse(r.snapshot_json || '{}'),
    }));
  }

  clearHistory(ctx: SchoolActorContext): { clearedCount: number } {
    const res = this.db
      .prepare(`DELETE FROM eduadmin_ai_logs WHERE tenant_id = ? AND user_id = ?`)
      .run(ctx.tenantId, ctx.userId);
    return { clearedCount: Number(res.changes) || 0 };
  }

  async askEffectifsQuestion(
    ctx: SchoolActorContext,
    input: { question?: unknown; academicYearId?: unknown }
  ): Promise<{
    entry: EduAdminAiHistoryRecord;
    snapshot: EffectifsSnapshot;
  }> {
    const question = normalizeText(typeof input.question === 'string' ? input.question : '', 600);
    if (question.length < 3) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Veuillez saisir une question claire sur les effectifs de votre établissement.'
      );
    }

    this.enforceMonthlyAiQuota(ctx);

    const requestedYearId =
      typeof input.academicYearId === 'string' ? input.academicYearId.trim() : undefined;
    const snapshot = this.getEffectifsSnapshot(ctx, requestedYearId);

    const systemInstruction = [
      'Tu es EduAdmin AI, l’assistant officiel du pôle IA centralisée d’EduSmart AI.',
      `Tu réponds exclusivement au profil autorisé (${ctx.schoolRole}) de l’établissement « ${snapshot.scope.schoolName} ».`,
      'PÉRIMÈTRE STRICT : effectifs de l’établissement uniquement (élèves, inscriptions, classes, capacités, taux de remplissage, niveaux, élèves non affectés, enseignants par spécialité, comptes utilisateurs internes).',
      'RÈGLES ABSOLUES :',
      '1. Fonde chaque chiffre EXCLUSIVEMENT sur le snapshot JSON vérifié fourni ci-dessous. N’invente et n’extrapole jamais aucune donnée.',
      '2. Si une donnée est à 0 ou absente (par exemple aucune classe créée ou aucun élève enregistré), dis-le explicitement et factuellement.',
      '3. Si la question porte sur un sujet hors effectifs (ex : notes individuelles d’un élève, impayés nominatifs, données d’un autre établissement, informations personnelles d’élèves ou parents), indique clairement que ce périmètre n’est pas couvert par EduAdmin AI — Effectifs.',
      '4. Réponds en français professionnel, concis et structuré (chiffres exacts, pourcentages et puces claires). Ne révèle jamais d’identifiants techniques internes (UUID, tenant_id).',
    ].join('\n');

    const safeGroundingPayload = {
      etablissement: snapshot.scope.schoolName,
      ville: snapshot.scope.city,
      anneeScolaireSelectionnee: snapshot.scope.academicYear
        ? {
            nom: snapshot.scope.academicYear.name,
            statut: snapshot.scope.academicYear.status,
          }
        : null,
      eleves: snapshot.students,
      inscriptions: snapshot.enrollments,
      classes: {
        nombreClassesActives: snapshot.classes.activeCount,
        capaciteTotale: snapshot.classes.totalCapacity,
        effectifConfirmeEnClasses: snapshot.classes.totalEnrolledConfirmed,
        placesDisponibles: snapshot.classes.availableSeats,
        tauxRemplissageGlobalPct: snapshot.classes.overallFillRatePercent,
        classesPresquePleines85PctOuPlus: snapshot.classes.nearFullCount,
        classesVides: snapshot.classes.emptyCount,
        parNiveau: snapshot.classes.byLevel,
        detailClasses: snapshot.classes.items.map((c) => ({
          classe: c.name,
          niveau: c.level,
          filiere: c.sectionGroup,
          inscritsConfirmes: c.enrolledCount,
          capaciteMax: c.maxCapacity,
          placesDisponibles: c.availableSeats,
          tauxRemplissagePct: c.fillRatePercent,
          professeurPrincipal: c.homeroomTeacherName,
        })),
      },
      enseignants: snapshot.teachers,
      utilisateursInternes: snapshot.schoolUsers,
    };

    const prompt = [
      'DONNÉES RÉELLES ET AUTORISÉES DE L’ÉTABLISSEMENT (SNAPSHOT SQL EN TEMPS RÉEL) :',
      JSON.stringify(safeGroundingPayload, null, 2),
      '',
      `QUESTION DE LA DIRECTION / ADMINISTRATION : ${question}`,
    ].join('\n');

    const answer = await this.generateText({
      model: EDUADMIN_AI_MODEL,
      systemInstruction,
      prompt,
    });

    const nowIso = new Date().toISOString();
    const id = generateId('edai');
    const snapshotSummary = {
      academicYearName: snapshot.scope.academicYear?.name || null,
      activeStudents: snapshot.students.active,
      confirmedEnrollments: snapshot.enrollments.confirmed,
      activeClasses: snapshot.classes.activeCount,
      overallFillRatePercent: snapshot.classes.overallFillRatePercent,
      activeTeachers: snapshot.teachers.active,
    };

    this.db
      .prepare(
        `INSERT INTO eduadmin_ai_logs (
          id, tenant_id, user_id, user_role, academic_year_id,
          question, answer, model_used, snapshot_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        ctx.tenantId,
        ctx.userId,
        ctx.schoolRole,
        snapshot.scope.academicYear?.id || null,
        question,
        answer,
        EDUADMIN_AI_MODEL,
        JSON.stringify(snapshotSummary),
        nowIso
      );

    this.schoolEngine.recordAudit(
      ctx,
      'eduadmin_ai',
      id,
      'EDUADMIN_AI_QUERY',
      `Consultation EduAdmin AI (Effectifs) : « ${question.slice(0, 80)} »`
    );

    return {
      entry: {
        id,
        academicYearId: snapshot.scope.academicYear?.id || null,
        question,
        answer,
        modelUsed: EDUADMIN_AI_MODEL,
        createdAt: nowIso,
        snapshotSummary,
      },
      snapshot,
    };
  }

  async draftAdministrativeDocument(
    ctx: SchoolActorContext,
    input: {
      prompt?: unknown;
      documentType?: unknown;
      documentTypeLabel?: unknown;
      language?: unknown;
      tone?: unknown;
      recipientScope?: unknown;
      beneficiaryName?: unknown;
      academicYearId?: unknown;
    }
  ): Promise<{
    title: string;
    subject: string;
    body: string;
    notes: string[];
    modelUsed: string;
    disclaimer: string;
  }> {
    const userPrompt = normalizeText(typeof input.prompt === 'string' ? input.prompt : '', 800);
    if (userPrompt.length < 5) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Veuillez décrire le document administratif à rédiger (minimum 5 caractères).'
      );
    }

    this.enforceMonthlyAiQuota(ctx);

    const requestedYearId =
      typeof input.academicYearId === 'string' ? input.academicYearId.trim() : undefined;
    const snapshot = this.getEffectifsSnapshot(ctx, requestedYearId);
    const schoolSettings = this.schoolEngine.getSettings(ctx);

    const docTypeCode = normalizeText(input.documentType, 80) || 'courrier_officiel';
    const docTypeLabel = normalizeText(input.documentTypeLabel, 120) || 'Document administratif';
    const language = ['fr', 'ar', 'fr_ar'].includes(String(input.language))
      ? String(input.language)
      : 'fr';
    const tone = normalizeText(input.tone, 60) || 'institutionnel et bienveillant';
    const recipientScope = normalizeText(input.recipientScope, 120) || 'parents et communauté scolaire';
    const beneficiaryName = normalizeText(input.beneficiaryName, 140);

    const languageDirective =
      language === 'ar'
        ? 'Rédige entièrement en arabe formel et professionnel.'
        : language === 'fr_ar'
        ? 'Rédige en français professionnel puis propose une version arabe équivalente en dessous.'
        : 'Rédige en français administratif clair, sobre et professionnel.';

    const systemInstruction = [
      'Tu es l’assistant de rédaction documentaire centralisé d’EduSmart AI (EduAdmin AI).',
      `Tu assistes la Direction / Administration de l’établissement « ${schoolSettings.name} ».`,
      languageDirective,
      `Ton demandé : ${tone}. Destinataire cible : ${recipientScope}.`,
      'RÈGLES ABSOLUES ANTI-HALLUCINATION :',
      '1. N’invente JAMAIS aucune date précise, heure, lieu spécifique, nom de personne, numéro ou montant non fourni dans la demande ou le contexte.',
      '2. Utilise les variables dynamiques disponibles lorsqu’une information provient du dossier : {{nom_etablissement}}, {{adresse_etablissement}}, {{ville_etablissement}}, {{telephone_etablissement}}, {{email_etablissement}}, {{annee_scolaire}}, {{date_document}}, {{nom_directeur}}, {{nom_complet_eleve}}, {{classe}}, {{responsable_legal}}, {{nom_complet_enseignant}}.',
      '3. Pour toute donnée manquante non présente dans la demande (ex. heure de réunion, motif exact, salle), insère un repère explicite entre crochets comme [À préciser : heure de la réunion] ou [À préciser : lieu].',
      '4. Retourne UNIQUEMENT un objet JSON valide (sans markdown) avec les clés exactes : {"title": string, "subject": string, "body": string, "notes": string[]}.',
    ].join('\n');

    const contextPayload = {
      typeDocument: docTypeLabel,
      codeType: docTypeCode,
      etablissement: {
        nom: schoolSettings.name,
        ville: schoolSettings.city || null,
        adresse: schoolSettings.address || null,
        telephone: schoolSettings.phone || null,
        email: schoolSettings.contactEmail || null,
        direction: schoolSettings.adminManagerName || null,
      },
      anneeScolaire: snapshot.scope.academicYear?.name || null,
      beneficiaireFourni: beneficiaryName || null,
    };

    const prompt = [
      'CONTEXTE VÉRIFIÉ DE L’ÉTABLISSEMENT :',
      JSON.stringify(contextPayload, null, 2),
      '',
      `INSTRUCTION UTILISATEUR : ${userPrompt}`,
    ].join('\n');

    const rawText = await this.generateText({
      model: EDUADMIN_AI_MODEL,
      systemInstruction,
      prompt,
    });

    let parsed: { title?: string; subject?: string; body?: string; notes?: string[] } = {};
    try {
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsed = JSON.parse(cleaned) as typeof parsed;
    } catch {
      parsed = {
        title: docTypeLabel,
        subject: `${docTypeLabel} — ${schoolSettings.name}`,
        body: rawText,
        notes: ['Vérifiez les informations et complétez les champs entre crochets avant validation.'],
      };
    }

    const title = normalizeText(parsed.title, 160) || docTypeLabel;
    const subject = normalizeText(parsed.subject, 220) || `${docTypeLabel} — ${schoolSettings.name}`;
    const body = String(parsed.body || rawText).trim().slice(0, 12000);
    const notes = Array.isArray(parsed.notes)
      ? parsed.notes.map((n) => normalizeText(n, 200)).filter(Boolean).slice(0, 6)
      : [];

    const nowIso = new Date().toISOString();
    const id = generateId('edai');
    this.db
      .prepare(
        `INSERT INTO eduadmin_ai_logs (
          id, tenant_id, user_id, user_role, academic_year_id,
          question, answer, model_used, snapshot_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        ctx.tenantId,
        ctx.userId,
        ctx.schoolRole,
        snapshot.scope.academicYear?.id || null,
        `[Rédaction document : ${docTypeLabel}] ${userPrompt}`,
        body,
        EDUADMIN_AI_MODEL,
        JSON.stringify({
          mode: 'document_draft',
          documentType: docTypeCode,
          academicYearName: snapshot.scope.academicYear?.name || null,
        }),
        nowIso
      );

    this.schoolEngine.recordAudit(
      ctx,
      'eduadmin_ai',
      id,
      'EDUADMIN_AI_DOCUMENT_DRAFT',
      `Brouillon IA proposé pour « ${title} »`
    );

    return {
      title,
      subject,
      body,
      notes,
      modelUsed: EDUADMIN_AI_MODEL,
      disclaimer:
        'Brouillon généré par l’assistant IA : vérifiez chaque fait administratif avant soumission et validation par la Direction.',
    };
  }

  async assistAutomation(
    ctx: SchoolActorContext,
    input: {
      mode?: unknown;
      ruleKey?: unknown;
      executionId?: unknown;
      question?: unknown;
    }
  ): Promise<{
    mode: string;
    summary: string;
    suggestedMessageTemplate: string | null;
    suggestedRuleIdeas: string[];
    modelUsed: string;
    humanControlNotice: string;
  }> {
    const modeRaw = typeof input.mode === 'string' ? input.mode.trim() : 'summary';
    const mode = [
      'summary',
      'diagnose_errors',
      'suggest_rules',
      'draft_message',
      'prepare_reminder',
      'explain_execution',
    ].includes(modeRaw)
      ? modeRaw
      : 'summary';

    this.enforceMonthlyAiQuota(ctx);

    const schoolSettings = this.schoolEngine.getSettings(ctx);
    const rules = this.db
      .prepare(
        `SELECT rule_key, name, category, enabled, channel, require_human_validation,
                frequency_mode, last_executed_at, last_status
         FROM automation_rules
         WHERE tenant_id = ?
         ORDER BY category ASC, name ASC`
      )
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const recentExecs = this.db
      .prepare(
        `SELECT id, rule_key, trigger_event, status, action_summary, result_summary,
                error_message, attempts, max_attempts, created_at
         FROM automation_executions
         WHERE tenant_id = ?
         ORDER BY created_at DESC
         LIMIT 20`
      )
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const focusedRuleKey = normalizeText(input.ruleKey, 80);
    const focusedExecId = normalizeText(input.executionId, 80);
    const userQuestion = normalizeText(typeof input.question === 'string' ? input.question : '', 400);

    const focusedRule = focusedRuleKey
      ? rules.find((r) => r.rule_key === focusedRuleKey) || null
      : null;
    const focusedExec = focusedExecId
      ? recentExecs.find((e) => e.id === focusedExecId) || null
      : null;

    const systemInstruction = [
      'Tu es l’assistant IA centralisé d’EduSmart AI (EduAdmin AI) pour le module Automatisations.',
      `Tu accompagnes l’établissement « ${schoolSettings.name} ».`,
      'RÈGLES STRICTES :',
      '1. Tu es purement consultatif : tu ne modifies JAMAIS les règles, les notes ou les finances.',
      '2. Toute suggestion doit être validée par un utilisateur autorisé.',
      '3. N’invente aucun chiffre ou erreur qui ne figure pas dans le contexte technique fourni.',
      '4. Ne demande ni ne mentionne aucune donnée personnelle sensible de mineurs.',
      '5. Retourne UNIQUEMENT un JSON valide (sans markdown) : {"summary": string, "suggestedMessageTemplate": string | null, "suggestedRuleIdeas": string[]}.',
    ].join('\n');

    const prompt = JSON.stringify(
      {
        mode,
        question: userQuestion || null,
        focusedRule,
        focusedExecution: focusedExec,
        rulesSummary: rules,
        recentExecutions: recentExecs,
      },
      null,
      2
    );

    const rawText = await this.generateText({
      model: EDUADMIN_AI_MODEL,
      systemInstruction,
      prompt,
    });

    let parsed: {
      summary?: string;
      suggestedMessageTemplate?: string | null;
      suggestedRuleIdeas?: string[];
    } = {};
    try {
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsed = JSON.parse(cleaned) as typeof parsed;
    } catch {
      parsed = {
        summary: rawText.trim(),
        suggestedMessageTemplate: null,
        suggestedRuleIdeas: [],
      };
    }

    const summary = String(parsed.summary || rawText).trim().slice(0, 4000);
    const suggestedMessageTemplate =
      typeof parsed.suggestedMessageTemplate === 'string' && parsed.suggestedMessageTemplate.trim()
        ? parsed.suggestedMessageTemplate.trim().slice(0, 1200)
        : null;
    const suggestedRuleIdeas = Array.isArray(parsed.suggestedRuleIdeas)
      ? parsed.suggestedRuleIdeas.map((s) => normalizeText(s, 220)).filter(Boolean).slice(0, 6)
      : [];

    const nowIso = new Date().toISOString();
    const id = generateId('edai');
    this.db
      .prepare(
        `INSERT INTO eduadmin_ai_logs (
          id, tenant_id, user_id, user_role, academic_year_id,
          question, answer, model_used, snapshot_json, created_at
        ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        ctx.tenantId,
        ctx.userId,
        ctx.schoolRole,
        `[Automatisations : ${mode}] ${userQuestion || focusedRuleKey || focusedExecId || 'Synthèse'}`,
        summary,
        EDUADMIN_AI_MODEL,
        JSON.stringify({ mode, rulesCount: rules.length, executionsCount: recentExecs.length }),
        nowIso
      );

    return {
      mode,
      summary,
      suggestedMessageTemplate,
      suggestedRuleIdeas,
      modelUsed: EDUADMIN_AI_MODEL,
      humanControlNotice:
        'Conseil IA uniquement : aucune règle n’a été modifiée automatiquement. Validez et enregistrez manuellement toute modification.',
    };
  }

  async assistSupport(params: {
    question?: unknown;
    audience: 'school_admin' | 'teacher' | 'parent';
    tenantId?: string;
    schoolName?: string;
    userId?: string;
    userRole?: string;
  }): Promise<{
    answer: string;
    matchedResources: Array<{
      id: string;
      type: 'article' | 'guide';
      title: string;
      category: string;
    }>;
    recommendHumanSupport: boolean;
    ticketDraft: {
      subject: string;
      category: string;
      priority: 'faible' | 'normale' | 'haute' | 'critique';
      description: string;
    } | null;
    modelUsed: string;
    notice: string;
  }> {
    const question = normalizeText(typeof params.question === 'string' ? params.question : '', 700);
    if (question.length < 3) {
      throw new SaasError(
        400,
        'VALIDATION_ERROR',
        'Veuillez décrire votre question d’assistance (minimum 3 caractères).'
      );
    }

    const audiences =
      params.audience === 'school_admin'
        ? ['all', 'school_admin']
        : params.audience === 'teacher'
        ? ['all', 'teacher']
        : ['all', 'parent'];

    const articles = this.db
      .prepare(
        `SELECT id, title, category, summary, content
         FROM knowledge_base_articles
         WHERE status = 'publie' AND audience IN (${audiences.map(() => '?').join(',')})
         ORDER BY updated_at DESC LIMIT 20`
      )
      .all(...audiences) as Array<{
      id: string;
      title: string;
      category: string;
      summary: string;
      content: string;
    }>;

    const guides = this.db
      .prepare(
        `SELECT id, title, category, summary, steps_json, faq_items_json
         FROM support_guides
         WHERE status = 'publie' AND audience IN (${audiences.map(() => '?').join(',')})
         ORDER BY updated_at DESC LIMIT 15`
      )
      .all(...audiences) as Array<{
      id: string;
      title: string;
      category: string;
      summary: string;
      steps_json: string;
      faq_items_json: string;
    }>;

    const isSchoolAdmin = params.audience === 'school_admin';

    const systemInstruction = [
      'Tu es EduSupport AI, l’assistant d’aide et de support client intégré à EduSmart AI.',
      `Public actuel : ${
        isSchoolAdmin
          ? `Direction / Administration de l’établissement « ${params.schoolName || 'Établissement'} »`
          : params.audience === 'teacher'
          ? 'Enseignant (Portail Enseignants)'
          : 'Parent / Responsable légal (Portail Parents)'
      }.`,
      'RÈGLES ABSOLUES :',
      '1. Réponds UNIQUEMENT à partir des articles et guides officiels fournis dans le contexte JSON ci-dessous. N’invente JAMAIS de fonctionnalités, boutons, raccourcis ou procédures absents de la documentation fournie.',
      '2. Ne demande JAMAIS de mot de passe, de jeton de session, de coordonnées bancaires ou de données personnelles sensibles.',
      '3. Ne promets JAMAIS de délai contractuel de réponse ou de résolution.',
      isSchoolAdmin
        ? '4. Si la question révèle un blocage technique, une anomalie de facturation/abonnement SaaS ou n’est pas couverte par les articles, mets "recommendHumanSupport": true et propose un brouillon "ticketDraft" clair et vérifiable que l’utilisateur confirmera avant envoi.'
        : '4. Pour les parents et enseignants : n’invente pas de ticket SaaS ("ticketDraft": null). Pour les questions liées à la vie scolaire (absences, notes, paiements de scolarité, compte), oriente l’utilisateur vers la direction de son établissement via le module Communication > Messages.',
      '5. Retourne UNIQUEMENT un objet JSON valide (sans markdown) avec les clés exactes : {"answer": string, "matchedIds": string[], "recommendHumanSupport": boolean, "ticketDraft": {"subject": string, "category": string, "priority": "faible"|"normale"|"haute"|"critique", "description": string} | null}.',
      'Catégories autorisées pour ticketDraft.category : connexion, gestion_scolaire, gestion_pedagogique, gestion_financiere, portail_parents, portail_enseignants, importation_excel, assistant_ia, abonnement_saas, facturation_saas, autre.',
    ].join('\n');

    const prompt = JSON.stringify(
      {
        question,
        articles: articles.map((a) => ({
          id: a.id,
          type: 'article',
          title: a.title,
          category: a.category,
          summary: a.summary,
          content: a.content,
        })),
        guides: guides.map((g) => ({
          id: g.id,
          type: 'guide',
          title: g.title,
          category: g.category,
          summary: g.summary,
          steps: JSON.parse(g.steps_json || '[]'),
          faq: JSON.parse(g.faq_items_json || '[]'),
        })),
      },
      null,
      2
    );

    const rawText = await this.generateText({
      model: EDUADMIN_AI_MODEL,
      systemInstruction,
      prompt,
    });

    let parsed: {
      answer?: string;
      matchedIds?: string[];
      recommendHumanSupport?: boolean;
      ticketDraft?: {
        subject?: string;
        category?: string;
        priority?: string;
        description?: string;
      } | null;
    } = {};

    try {
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsed = JSON.parse(cleaned) as typeof parsed;
    } catch {
      parsed = {
        answer: rawText.trim(),
        matchedIds: [],
        recommendHumanSupport: isSchoolAdmin,
        ticketDraft: null,
      };
    }

    const answer = String(parsed.answer || rawText).trim().slice(0, 4000);
    const idSet = new Set(Array.isArray(parsed.matchedIds) ? parsed.matchedIds.map(String) : []);
    const matchedResources: Array<{
      id: string;
      type: 'article' | 'guide';
      title: string;
      category: string;
    }> = [];

    for (const a of articles) {
      if (idSet.has(a.id)) {
        matchedResources.push({ id: a.id, type: 'article', title: a.title, category: a.category });
      }
    }
    for (const g of guides) {
      if (idSet.has(g.id)) {
        matchedResources.push({ id: g.id, type: 'guide', title: g.title, category: g.category });
      }
    }

    const recommendHumanSupport = Boolean(parsed.recommendHumanSupport);
    let ticketDraft: {
      subject: string;
      category: string;
      priority: 'faible' | 'normale' | 'haute' | 'critique';
      description: string;
    } | null = null;

    if (isSchoolAdmin && parsed.ticketDraft && typeof parsed.ticketDraft === 'object') {
      const p = String(parsed.ticketDraft.priority || 'normale').toLowerCase();
      const validPriority = (['faible', 'normale', 'haute', 'critique'].includes(p)
        ? p
        : 'normale') as 'faible' | 'normale' | 'haute' | 'critique';
      const subj = normalizeText(parsed.ticketDraft.subject, 160);
      const desc = normalizeText(parsed.ticketDraft.description, 2000);
      if (subj.length >= 4 && desc.length >= 8) {
        ticketDraft = {
          subject: subj,
          category: normalizeText(parsed.ticketDraft.category, 40) || 'autre',
          priority: validPriority,
          description: desc,
        };
      }
    } else if (isSchoolAdmin && recommendHumanSupport) {
      ticketDraft = {
        subject: question.slice(0, 120),
        category: 'autre',
        priority: 'normale',
        description: `Demande d’assistance suite à une question dans EduSupport AI :\n\n${question}`,
      };
    }

    if (isSchoolAdmin && params.tenantId && params.userId) {
      this.db
        .prepare(
          `INSERT INTO eduadmin_ai_logs (
            id, tenant_id, user_id, user_role, academic_year_id,
            question, answer, model_used, snapshot_json, created_at
          ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('edai'),
          params.tenantId,
          params.userId,
          params.userRole || 'direction',
          `[EduSupport AI] ${question}`,
          answer,
          EDUADMIN_AI_MODEL,
          JSON.stringify({
            mode: 'support_assist',
            matchedCount: matchedResources.length,
            recommendHumanSupport,
          }),
          new Date().toISOString()
        );
    }

    return {
      answer,
      matchedResources,
      recommendHumanSupport,
      ticketDraft,
      modelUsed: EDUADMIN_AI_MODEL,
      notice:
        'Réponse générée uniquement depuis la base de connaissances publiée. Aucun ticket n’est envoyé sans votre confirmation explicite.',
    };
  }
}
