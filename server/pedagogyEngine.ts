import type { DatabaseSync } from 'node:sqlite';
import { generateId, normalizeText } from './crypto.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import type { SchoolActorContext, SchoolRole } from './schoolEngine.ts';
import { renderReportCardPdf } from './pedagogyPdf.ts';

export type RoundingMode = 'half_up' | 'floor' | 'ceil';
export type AbsencePolicy = 'exclude' | 'count_as_zero';
export type GradeFlag = 'graded' | 'absent' | 'not_evaluated' | 'exempt';

export interface GradingRulesData {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  default_scale: number;
  rounding_precision: number;
  rounding_mode: RoundingMode;
  absence_policy: AbsencePolicy;
  min_passing_average: number;
  show_class_average_on_report: number;
  show_rank_on_report: number;
  report_header_note: string | null;
  report_footer_note: string | null;
  updated_at: string;
}

export function roundWithRule(value: number, precision: number, mode: RoundingMode): number {
  const factor = Math.pow(10, Math.max(0, Math.min(3, precision)));
  const scaled = value * factor;
  if (mode === 'floor') {
    return Math.floor(scaled + 1e-9) / factor;
  }
  if (mode === 'ceil') {
    return Math.ceil(scaled - 1e-9) / factor;
  }
  return Math.round(scaled + 1e-9) / factor;
}

function isSafeAttachmentUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^https?:\/\/.+/i.test(trimmed) || /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
}

const DEFAULT_ASSESSMENT_TYPES = [
  { code: 'controle_continu', label: 'Contrôle continu', defaultCoefficient: 1.0 },
  { code: 'devoir_surveille', label: 'Devoir surveillé', defaultCoefficient: 2.0 },
  { code: 'examen', label: 'Examen', defaultCoefficient: 3.0 },
  { code: 'projet', label: 'Projet', defaultCoefficient: 1.5 },
  { code: 'oral', label: 'Évaluation orale', defaultCoefficient: 1.0 },
  { code: 'tp', label: 'Travaux pratiques', defaultCoefficient: 1.0 },
];

export class PedagogyEngine {
  private db: DatabaseSync;
  private saasEngine: SaasEngine;

  constructor(db: DatabaseSync, saasEngine: SaasEngine) {
    this.db = db;
    this.saasEngine = saasEngine;
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const res = fn();
      this.db.exec('COMMIT');
      return res;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  }

  requireContext(
    session: AuthenticatedSession,
    allowedRoles?: SchoolRole[]
  ): SchoolActorContext {
    const base = this.saasEngine.requireSchoolFeature(session, 'pedagogical_management');

    const schoolRole = (base.user.schoolRole || 'direction') as SchoolRole;
    if (schoolRole === 'parent' || schoolRole === 'eleve') {
      throw new SaasError(
        403,
        'PORTAL_NOT_ENABLED',
        'L’espace dédié Parents / Élèves sera activé prochainement.'
      );
    }

    if (allowedRoles && !allowedRoles.includes(schoolRole)) {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'Votre rôle ne permet pas d’effectuer cette opération pédagogique.'
      );
    }

    return {
      userId: base.user.id,
      email: base.user.email,
      fullName: base.user.fullName,
      schoolRole,
      teacherId: base.user.teacherId || null,
      tenantId: base.school.tenantId,
      schoolId: base.school.id,
      schoolName: base.school.name,
      allowedFeatures: base.allowedFeatures,
    };
  }

  private getTeacherScopedClassIds(tenantId: string, teacherId: string | null): Set<string> {
    if (!teacherId) return new Set();
    const rows = this.db
      .prepare(
        `SELECT id AS class_id FROM classes WHERE tenant_id = ? AND homeroom_teacher_id = ?
         UNION
         SELECT class_id FROM class_assignments WHERE tenant_id = ? AND teacher_id = ?
         UNION
         SELECT class_id FROM subject_assignments WHERE tenant_id = ? AND teacher_id = ?`
      )
      .all(tenantId, teacherId, tenantId, teacherId, tenantId, teacherId) as Array<{
      class_id: string;
    }>;
    return new Set(rows.map((r) => r.class_id));
  }

  private assertClassAccess(ctx: SchoolActorContext, classId: string): {
    id: string;
    name: string;
    level: string;
    academic_year_id: string;
  } {
    const cls = this.db
      .prepare(`SELECT id, name, level, academic_year_id FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(classId, ctx.tenantId) as
      | { id: string; name: string; level: string; academic_year_id: string }
      | undefined;
    if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');

    if (ctx.schoolRole === 'enseignant') {
      const allowed = this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId);
      if (!allowed.has(classId)) {
        throw new SaasError(
          403,
          'FORBIDDEN_CLASS_SCOPE',
          'Vous ne pouvez accéder qu’aux classes qui vous sont affectées.'
        );
      }
    }
    return cls;
  }

  private assertYearMutable(tenantId: string, academicYearId: string) {
    const year = this.db
      .prepare(`SELECT id, name, status FROM academic_years WHERE id = ? AND tenant_id = ?`)
      .get(academicYearId, tenantId) as { id: string; name: string; status: string } | undefined;
    if (!year) throw new SaasError(404, 'YEAR_NOT_FOUND', 'Année scolaire introuvable.');
    if (year.status === 'archived') {
      throw new SaasError(
        409,
        'YEAR_ARCHIVED',
        `L’année scolaire « ${year.name} » est clôturée et ne peut plus être modifiée.`
      );
    }
    return year;
  }

  private audit(
    ctx: SchoolActorContext,
    entityType: string,
    entityId: string,
    action: string,
    summary: string,
    metadata: Record<string, unknown> = {}
  ): void {
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO pedagogical_audit_logs (
          id, tenant_id, actor_user_id, actor_email, actor_role, entity_type, entity_id, action, summary, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId('paud'),
        ctx.tenantId,
        ctx.userId,
        ctx.email,
        ctx.schoolRole,
        entityType,
        entityId,
        action,
        summary,
        JSON.stringify(metadata),
        nowIso
      );

    this.db
      .prepare(
        `INSERT INTO school_audit_logs (
          id, tenant_id, actor_user_id, actor_email, actor_role, entity_type, entity_id, action, summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId('aud'),
        ctx.tenantId,
        ctx.userId,
        ctx.email,
        ctx.schoolRole,
        entityType,
        entityId,
        action,
        summary,
        nowIso
      );
  }

  private ensureDefaultAssessmentTypes(tenantId: string): void {
    const count = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM assessment_types WHERE tenant_id = ?`)
        .get(tenantId) as { c: number }
    ).c;
    if (count > 0) return;

    const nowIso = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT OR IGNORE INTO assessment_types (id, tenant_id, code, label, default_coefficient, is_system, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    );
    for (const item of DEFAULT_ASSESSMENT_TYPES) {
      stmt.run(generateId('atype'), tenantId, item.code, item.label, item.defaultCoefficient, nowIso);
    }
  }

  // =========================================================================
  // 1. PARAMÈTRES PÉDAGOGIQUES & TYPES D'ÉVALUATION
  // =========================================================================

  getGradingRules(ctx: SchoolActorContext, academicYearId?: string): GradingRulesData {
    let targetYearId = academicYearId;
    if (!targetYearId) {
      const active = this.db
        .prepare(
          `SELECT id FROM academic_years WHERE tenant_id = ? ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END, start_date DESC LIMIT 1`
        )
        .get(ctx.tenantId) as { id: string } | undefined;
      targetYearId = active?.id;
    }
    if (!targetYearId) {
      return {
        id: 'default',
        tenant_id: ctx.tenantId,
        academic_year_id: '',
        default_scale: 20,
        rounding_precision: 2,
        rounding_mode: 'half_up',
        absence_policy: 'exclude',
        min_passing_average: 10,
        show_class_average_on_report: 1,
        show_rank_on_report: 0,
        report_header_note: null,
        report_footer_note: null,
        updated_at: new Date().toISOString(),
      };
    }

    const row = this.db
      .prepare(`SELECT * FROM grading_rules WHERE tenant_id = ? AND academic_year_id = ?`)
      .get(ctx.tenantId, targetYearId) as GradingRulesData | undefined;
    if (row) return row;

    return {
      id: 'default',
      tenant_id: ctx.tenantId,
      academic_year_id: targetYearId,
      default_scale: 20,
      rounding_precision: 2,
      rounding_mode: 'half_up',
      absence_policy: 'exclude',
      min_passing_average: 10,
      show_class_average_on_report: 1,
      show_rank_on_report: 0,
      report_header_note: null,
      report_footer_note: null,
      updated_at: new Date().toISOString(),
    };
  }

  updateGradingRules(
    ctx: SchoolActorContext,
    input: {
      academicYearId: string;
      defaultScale?: number;
      roundingPrecision?: number;
      roundingMode?: RoundingMode;
      absencePolicy?: AbsencePolicy;
      minPassingAverage?: number;
      showClassAverageOnReport?: boolean;
      showRankOnReport?: boolean;
      reportHeaderNote?: string;
      reportFooterNote?: string;
    }
  ) {
    this.assertYearMutable(ctx.tenantId, input.academicYearId);
    const prev = this.getGradingRules(ctx, input.academicYearId);

    const defaultScale =
      input.defaultScale !== undefined
        ? Math.max(1, Math.min(1000, Number(input.defaultScale) || 20))
        : prev.default_scale;
    const roundingPrecision =
      input.roundingPrecision !== undefined
        ? Math.max(0, Math.min(2, Math.round(Number(input.roundingPrecision))))
        : prev.rounding_precision;
    const roundingMode: RoundingMode =
      input.roundingMode && ['half_up', 'floor', 'ceil'].includes(input.roundingMode)
        ? input.roundingMode
        : prev.rounding_mode;
    const absencePolicy: AbsencePolicy =
      input.absencePolicy && ['exclude', 'count_as_zero'].includes(input.absencePolicy)
        ? input.absencePolicy
        : prev.absence_policy;
    const minPassing =
      input.minPassingAverage !== undefined
        ? Math.max(0, Math.min(defaultScale, Number(input.minPassingAverage) || 0))
        : prev.min_passing_average;
    const showClassAvg =
      input.showClassAverageOnReport !== undefined
        ? input.showClassAverageOnReport
          ? 1
          : 0
        : prev.show_class_average_on_report;
    const showRank =
      input.showRankOnReport !== undefined ? (input.showRankOnReport ? 1 : 0) : prev.show_rank_on_report;
    const headerNote =
      input.reportHeaderNote !== undefined
        ? normalizeText(input.reportHeaderNote, 240)
        : prev.report_header_note;
    const footerNote =
      input.reportFooterNote !== undefined
        ? normalizeText(input.reportFooterNote, 240)
        : prev.report_footer_note;
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO grading_rules (
            id, tenant_id, academic_year_id, default_scale, rounding_precision, rounding_mode,
            absence_policy, min_passing_average, show_class_average_on_report, show_rank_on_report,
            report_header_note, report_footer_note, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, academic_year_id) DO UPDATE SET
            default_scale = excluded.default_scale,
            rounding_precision = excluded.rounding_precision,
            rounding_mode = excluded.rounding_mode,
            absence_policy = excluded.absence_policy,
            min_passing_average = excluded.min_passing_average,
            show_class_average_on_report = excluded.show_class_average_on_report,
            show_rank_on_report = excluded.show_rank_on_report,
            report_header_note = excluded.report_header_note,
            report_footer_note = excluded.report_footer_note,
            updated_at = excluded.updated_at`
        )
        .run(
          generateId('grul'),
          ctx.tenantId,
          input.academicYearId,
          defaultScale,
          roundingPrecision,
          roundingMode,
          absencePolicy,
          minPassing,
          showClassAvg,
          showRank,
          headerNote || null,
          footerNote || null,
          nowIso
        );

      this.audit(
        ctx,
        'grading_rules',
        input.academicYearId,
        'GRADING_RULES_UPDATED',
        `Règles pédagogiques mises à jour (barème /${defaultScale}, absences: ${absencePolicy}, arrondi: ${roundingMode})`
      );
    });

    return this.getGradingRules(ctx, input.academicYearId);
  }

  listAssessmentTypes(ctx: SchoolActorContext) {
    this.ensureDefaultAssessmentTypes(ctx.tenantId);
    return this.db
      .prepare(`SELECT * FROM assessment_types WHERE tenant_id = ? ORDER BY is_system DESC, label ASC`)
      .all(ctx.tenantId);
  }

  createAssessmentType(
    ctx: SchoolActorContext,
    input: { label: string; defaultCoefficient?: number }
  ) {
    this.ensureDefaultAssessmentTypes(ctx.tenantId);
    const label = normalizeText(input.label, 60);
    if (label.length < 2) throw new SaasError(400, 'VALIDATION_ERROR', 'Libellé requis.');
    const code = label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const coeff = Math.max(0.1, Math.min(20, Number(input.defaultCoefficient) || 1));

    const dup = this.db
      .prepare(`SELECT id FROM assessment_types WHERE tenant_id = ? AND code = ?`)
      .get(ctx.tenantId, code);
    if (dup) throw new SaasError(409, 'DUPLICATE_TYPE', `Le type « ${label} » existe déjà.`);

    const id = generateId('atype');
    this.db
      .prepare(
        `INSERT INTO assessment_types (id, tenant_id, code, label, default_coefficient, is_system, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`
      )
      .run(id, ctx.tenantId, code, label, coeff, new Date().toISOString());
    return { id, code, label };
  }

  // =========================================================================
  // 2. MATIÈRES, COEFFICIENTS & AFFECTATIONS PAR CLASSE
  // =========================================================================

  listSubjectsDetailed(
    ctx: SchoolActorContext,
    query: { q?: string; level?: string; status?: string; academicYearId?: string }
  ) {
    const where: string[] = [`s.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (query.q && query.q.trim()) {
      const like = `%${query.q.trim()}%`;
      where.push(`(s.name LIKE ? OR s.code LIKE ? OR COALESCE(s.description,'') LIKE ?)`);
      params.push(like, like, like);
    }
    if (query.level && query.level !== 'all') {
      where.push(`s.level = ?`);
      params.push(query.level);
    }
    if (query.status && query.status !== 'all') {
      where.push(`COALESCE(s.status, 'active') = ?`);
      params.push(query.status);
    }

    const subjects = this.db
      .prepare(
        `SELECT s.*, t.first_name || ' ' || t.last_name AS responsible_teacher_name
         FROM subjects s
         LEFT JOIN teachers t ON t.id = s.teacher_id
         WHERE ${where.join(' AND ')}
         ORDER BY s.level ASC, s.name ASC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    let assignSql = `
      SELECT sa.*, c.name AS class_name, c.level AS class_level,
             t.first_name || ' ' || t.last_name AS teacher_name
      FROM subject_assignments sa
      JOIN classes c ON c.id = sa.class_id
      LEFT JOIN teachers t ON t.id = sa.teacher_id
      WHERE sa.tenant_id = ?`;
    const assignParams: (string | number)[] = [ctx.tenantId];
    if (query.academicYearId && query.academicYearId !== 'all') {
      assignSql += ` AND sa.academic_year_id = ?`;
      assignParams.push(query.academicYearId);
    }
    const assignments = this.db.prepare(assignSql).all(...assignParams) as Array<
      Record<string, unknown>
    >;

    if (ctx.schoolRole === 'enseignant') {
      const scoped = this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId);
      return subjects
        .map((sub) => ({
          ...sub,
          assignments: assignments.filter(
            (a) => a.subject_id === sub.id && scoped.has(String(a.class_id))
          ),
        }))
        .filter(
          (sub) =>
            (sub as Record<string, unknown>).teacher_id === ctx.teacherId ||
            (sub.assignments as unknown[]).length > 0
        );
    }

    return subjects.map((sub) => ({
      ...sub,
      assignments: assignments.filter((a) => a.subject_id === sub.id),
    }));
  }

  createSubjectDetailed(
    ctx: SchoolActorContext,
    input: {
      name: string;
      code?: string;
      description?: string;
      level?: string;
      coefficient?: number;
      teacherId?: string | null;
      academicYearId?: string | null;
    }
  ) {
    const name = normalizeText(input.name, 80);
    const code =
      normalizeText(input.code, 20) ||
      name
        .slice(0, 6)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '') ||
      'MAT';
    const level = normalizeText(input.level, 50) || 'Tous niveaux';
    const description = normalizeText(input.description, 400);
    const coefficient = Math.max(0.25, Math.min(20, Number(input.coefficient) || 1.0));
    if (name.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom de matière requis.');
    }

    const dup = this.db
      .prepare(`SELECT id FROM subjects WHERE tenant_id = ? AND lower(name) = lower(?)`)
      .get(ctx.tenantId, name);
    if (dup) throw new SaasError(409, 'DUPLICATE_SUBJECT', `La matière « ${name} » existe déjà.`);

    let validTeacherId: string | null = null;
    if (input.teacherId) {
      const tch = this.db
        .prepare(`SELECT id FROM teachers WHERE id = ? AND tenant_id = ?`)
        .get(input.teacherId, ctx.tenantId) as { id: string } | undefined;
      if (!tch) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');
      validTeacherId = tch.id;
    }

    if (input.academicYearId) {
      this.assertYearMutable(ctx.tenantId, input.academicYearId);
    }

    const id = generateId('sub');
    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO subjects (
            id, tenant_id, code, name, level, description, coefficient, teacher_id, academic_year_id, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          code,
          name,
          level,
          description || null,
          coefficient,
          validTeacherId,
          input.academicYearId || null,
          nowIso,
          nowIso
        );
      this.audit(
        ctx,
        'subject',
        id,
        'SUBJECT_CREATED',
        `Matière « ${name} » (coeff ${coefficient}) créée`
      );
    });

    return { id, code };
  }

  updateSubjectDetailed(
    ctx: SchoolActorContext,
    subjectId: string,
    input: {
      name?: string;
      code?: string;
      description?: string;
      level?: string;
      coefficient?: number;
      teacherId?: string | null;
      status?: 'active' | 'archived';
    }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM subjects WHERE id = ? AND tenant_id = ?`)
      .get(subjectId, ctx.tenantId) as
      | {
          id: string;
          name: string;
          code: string;
          description: string | null;
          level: string;
          coefficient: number;
          teacher_id: string | null;
          status: string;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'SUBJECT_NOT_FOUND', 'Matière introuvable.');

    const nextName = input.name !== undefined ? normalizeText(input.name, 80) : existing.name;
    const nextCode = input.code !== undefined ? normalizeText(input.code, 20) : existing.code;
    const nextDesc =
      input.description !== undefined ? normalizeText(input.description, 400) : existing.description;
    const nextLevel = input.level !== undefined ? normalizeText(input.level, 50) : existing.level;
    const nextCoeff =
      input.coefficient !== undefined
        ? Math.max(0.25, Math.min(20, Number(input.coefficient) || 1))
        : existing.coefficient;
    const nextStatus =
      input.status === 'archived' ? 'archived' : input.status === 'active' ? 'active' : existing.status;

    let nextTeacherId = existing.teacher_id;
    if (input.teacherId !== undefined) {
      if (!input.teacherId) {
        nextTeacherId = null;
      } else {
        const tch = this.db
          .prepare(`SELECT id FROM teachers WHERE id = ? AND tenant_id = ?`)
          .get(input.teacherId, ctx.tenantId) as { id: string } | undefined;
        if (!tch) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');
        nextTeacherId = tch.id;
      }
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE subjects SET name = ?, code = ?, description = ?, level = ?, coefficient = ?, teacher_id = ?, status = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          nextName,
          nextCode,
          nextDesc || null,
          nextLevel,
          nextCoeff,
          nextTeacherId,
          nextStatus,
          nowIso,
          subjectId,
          ctx.tenantId
        );
      this.audit(
        ctx,
        'subject',
        subjectId,
        'SUBJECT_UPDATED',
        `Matière « ${nextName} » mise à jour (coeff ${nextCoeff}, ${nextStatus})`
      );
    });
    return { ok: true };
  }

  assignSubjectToClass(
    ctx: SchoolActorContext,
    subjectId: string,
    input: {
      academicYearId: string;
      classId: string;
      teacherId?: string | null;
      coefficient?: number;
    }
  ) {
    this.assertYearMutable(ctx.tenantId, input.academicYearId);
    const subject = this.db
      .prepare(`SELECT id, name, coefficient FROM subjects WHERE id = ? AND tenant_id = ?`)
      .get(subjectId, ctx.tenantId) as { id: string; name: string; coefficient: number } | undefined;
    if (!subject) throw new SaasError(404, 'SUBJECT_NOT_FOUND', 'Matière introuvable.');

    const cls = this.db
      .prepare(`SELECT id, name, academic_year_id FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(input.classId, ctx.tenantId) as
      | { id: string; name: string; academic_year_id: string }
      | undefined;
    if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
    if (cls.academic_year_id !== input.academicYearId) {
      throw new SaasError(400, 'CLASS_YEAR_MISMATCH', 'Classe et année scolaire incompatibles.');
    }

    let validTeacherId: string | null = null;
    if (input.teacherId) {
      const tch = this.db
        .prepare(`SELECT id FROM teachers WHERE id = ? AND tenant_id = ?`)
        .get(input.teacherId, ctx.tenantId) as { id: string } | undefined;
      if (!tch) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');
      validTeacherId = tch.id;
    }

    const coefficient = Math.max(
      0.25,
      Math.min(20, Number(input.coefficient ?? subject.coefficient) || 1)
    );

    const existingAssignment = this.db
      .prepare(
        `SELECT id, coefficient FROM subject_assignments
         WHERE tenant_id = ? AND academic_year_id = ? AND subject_id = ? AND class_id = ?`
      )
      .get(ctx.tenantId, input.academicYearId, subjectId, cls.id) as
      | { id: string; coefficient: number }
      | undefined;

    if (existingAssignment && Math.abs(existingAssignment.coefficient - coefficient) > 0.001) {
      const validatedAssessments = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM assessments
           WHERE tenant_id = ? AND academic_year_id = ? AND class_id = ? AND subject_id = ?
             AND status IN ('validee', 'verrouillee', 'publiee')`
        )
        .get(ctx.tenantId, input.academicYearId, cls.id, subjectId) as { cnt: number };
      const validatedCards = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM report_cards
           WHERE tenant_id = ? AND academic_year_id = ? AND class_id = ?
             AND status IN ('validated', 'published')`
        )
        .get(ctx.tenantId, input.academicYearId, cls.id) as { cnt: number };

      if ((validatedAssessments?.cnt || 0) > 0 || (validatedCards?.cnt || 0) > 0) {
        throw new SaasError(
          409,
          'VALIDATED_GRADES_EXIST',
          `Impossible de modifier le coefficient de « ${subject.name} » pour ${cls.name} : des évaluations ou bulletins validés existent déjà sur cette année.`
        );
      }
    }

    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO subject_assignments (
            id, tenant_id, academic_year_id, subject_id, class_id, teacher_id, coefficient, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, academic_year_id, subject_id, class_id) DO UPDATE SET
            teacher_id = excluded.teacher_id,
            coefficient = excluded.coefficient,
            updated_at = excluded.updated_at`
        )
        .run(
          generateId('sba'),
          ctx.tenantId,
          input.academicYearId,
          subjectId,
          cls.id,
          validTeacherId,
          coefficient,
          nowIso,
          nowIso
        );

      if (validTeacherId) {
        this.db
          .prepare(
            `INSERT OR IGNORE INTO class_assignments (id, tenant_id, academic_year_id, class_id, teacher_id, subject_id, is_homeroom, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
          )
          .run(generateId('asg'), ctx.tenantId, input.academicYearId, cls.id, validTeacherId, subjectId, nowIso);
      }

      this.audit(
        ctx,
        'subject_assignment',
        subjectId,
        'SUBJECT_ASSIGNED',
        `Matière « ${subject.name} » associée à ${cls.name} (coeff ${coefficient})`
      );
    });

    return { ok: true };
  }

  deleteSubject(ctx: SchoolActorContext, subjectId: string) {
    const existing = this.db
      .prepare(`SELECT id, name FROM subjects WHERE id = ? AND tenant_id = ?`)
      .get(subjectId, ctx.tenantId) as { id: string; name: string } | undefined;
    if (!existing) throw new SaasError(404, 'SUBJECT_NOT_FOUND', 'Matière introuvable.');

    const checks: Array<{ label: string; count: number }> = [];
    const countOf = (sql: string) => {
      try {
        const row = this.db.prepare(sql).get(ctx.tenantId, subjectId) as { cnt: number } | undefined;
        return row?.cnt || 0;
      } catch {
        return 0;
      }
    };
    const asmt = countOf(`SELECT COUNT(*) AS cnt FROM assessments WHERE tenant_id = ? AND subject_id = ?`);
    if (asmt > 0) checks.push({ label: `${asmt} évaluation(s)`, count: asmt });
    const sba = countOf(`SELECT COUNT(*) AS cnt FROM subject_assignments WHERE tenant_id = ? AND subject_id = ?`);
    if (sba > 0) checks.push({ label: `${sba} coefficient(s) / classe(s)`, count: sba });
    const cas = countOf(`SELECT COUNT(*) AS cnt FROM class_assignments WHERE tenant_id = ? AND subject_id = ?`);
    if (cas > 0) checks.push({ label: `${cas} affectation(s) enseignant`, count: cas });
    const tt = countOf(`SELECT COUNT(*) AS cnt FROM timetable_sessions WHERE tenant_id = ? AND subject_id = ?`);
    if (tt > 0) checks.push({ label: `${tt} séance(s) d'emploi du temps`, count: tt });
    const hw = countOf(`SELECT COUNT(*) AS cnt FROM homework WHERE tenant_id = ? AND subject_id = ?`);
    if (hw > 0) checks.push({ label: `${hw} devoir(s)`, count: hw });

    if (checks.length > 0) {
      throw new SaasError(
        409,
        'SUBJECT_IN_USE',
        `Suppression impossible : « ${existing.name} » est utilisée par ${checks.map((c) => c.label).join(', ')}. Archivez-la plutôt.`
      );
    }

    this.runInTransaction(() => {
      this.db.prepare(`DELETE FROM subjects WHERE id = ? AND tenant_id = ?`).run(subjectId, ctx.tenantId);
      this.audit(ctx, 'subject', subjectId, 'SUBJECT_DELETED', `Matière « ${existing.name} » supprimée`);
    });
    return { ok: true };
  }

  // =========================================================================
  // 3. ÉVALUATIONS & EXAMENS
  // =========================================================================

  listAssessments(
    ctx: SchoolActorContext,
    query: { academicYearId?: string; classId?: string; subjectId?: string; termId?: string; status?: string }
  ) {
    const where: string[] = [`a.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (ctx.schoolRole === 'enseignant') {
      const scoped = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
      if (scoped.length === 0) return [];
      where.push(`a.class_id IN (${scoped.map(() => '?').join(',')})`);
      params.push(...scoped);
    }

    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`a.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query.classId && query.classId !== 'all') {
      where.push(`a.class_id = ?`);
      params.push(query.classId);
    }
    if (query.subjectId && query.subjectId !== 'all') {
      where.push(`a.subject_id = ?`);
      params.push(query.subjectId);
    }
    if (query.termId && query.termId !== 'all') {
      where.push(`a.term_id = ?`);
      params.push(query.termId);
    }
    if (query.status && query.status !== 'all') {
      where.push(`a.status = ?`);
      params.push(query.status);
    }

    return this.db
      .prepare(
        `SELECT a.*, c.name AS class_name, c.level AS class_level,
                s.name AS subject_name, s.code AS subject_code,
                trm.name AS term_name, ay.name AS academic_year_name,
                t.first_name || ' ' || t.last_name AS teacher_name,
                (SELECT COUNT(*) FROM grades g WHERE g.assessment_id = a.id) AS graded_count,
                (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = a.class_id AND e.status = 'confirmee') AS class_students_count
         FROM assessments a
         JOIN classes c ON c.id = a.class_id
         JOIN subjects s ON s.id = a.subject_id
         JOIN terms trm ON trm.id = a.term_id
         JOIN academic_years ay ON ay.id = a.academic_year_id
         LEFT JOIN teachers t ON t.id = a.teacher_id
         WHERE ${where.join(' AND ')}
         ORDER BY a.assessment_date DESC, a.created_at DESC`
      )
      .all(...params);
  }

  createAssessment(
    ctx: SchoolActorContext,
    input: {
      academicYearId: string;
      termId: string;
      classId: string;
      subjectId: string;
      teacherId?: string | null;
      assessmentTypeCode: string;
      title: string;
      assessmentDate: string;
      maxScale?: number;
      coefficient?: number;
      description?: string;
      includeInAverage?: boolean;
      status?: 'brouillon' | 'programmee' | 'en_cours' | 'terminee';
    }
  ) {
    this.assertYearMutable(ctx.tenantId, input.academicYearId);
    const cls = this.assertClassAccess(ctx, input.classId);
    if (cls.academic_year_id !== input.academicYearId) {
      throw new SaasError(400, 'CLASS_YEAR_MISMATCH', 'La classe ne correspond pas à cette année scolaire.');
    }

    const term = this.db
      .prepare(`SELECT id, academic_year_id, is_closed FROM terms WHERE id = ? AND tenant_id = ?`)
      .get(input.termId, ctx.tenantId) as
      | { id: string; academic_year_id: string; is_closed: number }
      | undefined;
    if (!term || term.academic_year_id !== input.academicYearId) {
      throw new SaasError(400, 'TERM_INVALID', 'Période/Trimestre invalide pour cette année.');
    }

    const subject = this.db
      .prepare(`SELECT id, name FROM subjects WHERE id = ? AND tenant_id = ?`)
      .get(input.subjectId, ctx.tenantId) as { id: string; name: string } | undefined;
    if (!subject) throw new SaasError(404, 'SUBJECT_NOT_FOUND', 'Matière introuvable.');

    const title = normalizeText(input.title, 120);
    const assessmentDate = normalizeText(input.assessmentDate, 20);
    const maxScale = Math.max(1, Math.min(1000, Number(input.maxScale) || 20));
    const coefficient = Math.max(0.1, Math.min(20, Number(input.coefficient) || 1));
    if (title.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(assessmentDate)) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Titre et date valides (AAAA-MM-JJ) requis.');
    }

    const teacherId =
      ctx.schoolRole === 'enseignant' ? ctx.teacherId : input.teacherId || null;

    const status =
      input.status && ['brouillon', 'programmee', 'en_cours', 'terminee'].includes(input.status)
        ? input.status
        : 'programmee';

    const id = generateId('asmt');
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO assessments (
            id, tenant_id, academic_year_id, term_id, class_id, subject_id, teacher_id,
            assessment_type_code, title, assessment_date, max_scale, coefficient, description,
            include_in_average, status, created_by_user_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          input.academicYearId,
          term.id,
          cls.id,
          subject.id,
          teacherId,
          normalizeText(input.assessmentTypeCode, 40) || 'controle_continu',
          title,
          assessmentDate,
          maxScale,
          coefficient,
          normalizeText(input.description, 400) || null,
          input.includeInAverage === false ? 0 : 1,
          status,
          ctx.userId,
          nowIso,
          nowIso
        );

      this.audit(
        ctx,
        'assessment',
        id,
        'ASSESSMENT_CREATED',
        `Évaluation « ${title} » (${subject.name} — ${cls.name}, /${maxScale})`
      );
    });

    return { id };
  }

  updateAssessment(
    ctx: SchoolActorContext,
    assessmentId: string,
    input: {
      title?: string;
      assessmentDate?: string;
      maxScale?: number;
      coefficient?: number;
      description?: string;
      includeInAverage?: boolean;
      status?: 'brouillon' | 'programmee' | 'en_cours' | 'terminee';
    }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM assessments WHERE id = ? AND tenant_id = ?`)
      .get(assessmentId, ctx.tenantId) as
      | {
          id: string;
          academic_year_id: string;
          class_id: string;
          title: string;
          assessment_date: string;
          max_scale: number;
          coefficient: number;
          description: string | null;
          include_in_average: number;
          status: string;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'ASSESSMENT_NOT_FOUND', 'Évaluation introuvable.');
    this.assertYearMutable(ctx.tenantId, existing.academic_year_id);
    this.assertClassAccess(ctx, existing.class_id);

    if (existing.status === 'validee') {
      throw new SaasError(
        409,
        'ASSESSMENT_VALIDATED',
        'Cette évaluation est validée et verrouillée. Déverrouillez-la depuis la Direction pour la modifier.'
      );
    }

    const nextTitle = input.title !== undefined ? normalizeText(input.title, 120) : existing.title;
    const nextDate =
      input.assessmentDate !== undefined ? normalizeText(input.assessmentDate, 20) : existing.assessment_date;
    const nextScale =
      input.maxScale !== undefined
        ? Math.max(1, Math.min(1000, Number(input.maxScale) || 20))
        : existing.max_scale;
    const nextCoeff =
      input.coefficient !== undefined
        ? Math.max(0.1, Math.min(20, Number(input.coefficient) || 1))
        : existing.coefficient;
    const nextStatus =
      input.status && ['brouillon', 'programmee', 'en_cours', 'terminee'].includes(input.status)
        ? input.status
        : existing.status;

    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE assessments SET title = ?, assessment_date = ?, max_scale = ?, coefficient = ?, description = ?, include_in_average = ?, status = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .run(
        nextTitle,
        nextDate,
        nextScale,
        nextCoeff,
        input.description !== undefined ? normalizeText(input.description, 400) : existing.description,
        input.includeInAverage !== undefined ? (input.includeInAverage ? 1 : 0) : existing.include_in_average,
        nextStatus,
        nowIso,
        assessmentId,
        ctx.tenantId
      );
    this.audit(ctx, 'assessment', assessmentId, 'ASSESSMENT_UPDATED', `Évaluation « ${nextTitle} » mise à jour`);
    return { ok: true };
  }

  // =========================================================================
  // 4. SAISIE DES NOTES, MENTIONS & VALIDATION VERROUILLÉE
  // =========================================================================

  getAssessmentGradesSheet(ctx: SchoolActorContext, assessmentId: string) {
    const assessment = this.db
      .prepare(
        `SELECT a.*, c.name AS class_name, s.name AS subject_name, trm.name AS term_name, ay.name AS academic_year_name
         FROM assessments a
         JOIN classes c ON c.id = a.class_id
         JOIN subjects s ON s.id = a.subject_id
         JOIN terms trm ON trm.id = a.term_id
         JOIN academic_years ay ON ay.id = a.academic_year_id
         WHERE a.id = ? AND a.tenant_id = ?`
      )
      .get(assessmentId, ctx.tenantId) as
      | {
          id: string;
          class_id: string;
          max_scale: number;
          status: string;
          [k: string]: unknown;
        }
      | undefined;
    if (!assessment) throw new SaasError(404, 'ASSESSMENT_NOT_FOUND', 'Évaluation introuvable.');
    this.assertClassAccess(ctx, assessment.class_id);

    const rows = this.db
      .prepare(
        `SELECT st.id AS student_id, st.student_code, st.first_name, st.last_name,
                g.id AS grade_id, g.score, g.status_flag, g.observation, g.is_locked,
                g.entered_by_name, g.validated_at, g.history_json, g.updated_at
         FROM enrollments e
         JOIN students st ON st.id = e.student_id
         LEFT JOIN grades g
           ON g.tenant_id = e.tenant_id AND g.assessment_id = ? AND g.student_id = e.student_id
         WHERE e.tenant_id = ? AND e.class_id = ? AND e.status = 'confirmee'
         ORDER BY st.last_name ASC, st.first_name ASC`
      )
      .all(assessmentId, ctx.tenantId, assessment.class_id) as Array<Record<string, unknown>>;

    const validations = this.db
      .prepare(
        `SELECT * FROM grade_validations WHERE tenant_id = ? AND assessment_id = ? ORDER BY created_at DESC`
      )
      .all(ctx.tenantId, assessmentId);

    return {
      assessment,
      entries: rows.map((r) => ({
        ...r,
        status_flag: r.status_flag || 'not_evaluated',
        is_locked: Boolean(r.is_locked) || assessment.status === 'validee',
        history: JSON.parse(String(r.history_json || '[]')),
      })),
      validations,
    };
  }

  saveGradesBatch(
    ctx: SchoolActorContext,
    assessmentId: string,
    input: {
      entries: Array<{
        studentId: string;
        score?: number | null;
        statusFlag: GradeFlag;
        observation?: string;
      }>;
      submitForValidation?: boolean;
      correctionReason?: string;
    }
  ) {
    const assessment = this.db
      .prepare(`SELECT * FROM assessments WHERE id = ? AND tenant_id = ?`)
      .get(assessmentId, ctx.tenantId) as
      | {
          id: string;
          academic_year_id: string;
          term_id: string;
          class_id: string;
          subject_id: string;
          title: string;
          max_scale: number;
          status: string;
        }
      | undefined;
    if (!assessment) throw new SaasError(404, 'ASSESSMENT_NOT_FOUND', 'Évaluation introuvable.');
    this.assertYearMutable(ctx.tenantId, assessment.academic_year_id);
    this.assertClassAccess(ctx, assessment.class_id);

    const isValidatedAssessment = assessment.status === 'validee';
    if (isValidatedAssessment) {
      if (ctx.schoolRole !== 'direction') {
        throw new SaasError(
          403,
          'GRADE_LOCKED',
          'Les notes validées sont verrouillées. Seule la Direction peut autoriser ou effectuer une correction tracée.'
        );
      }
      if (!input.correctionReason || normalizeText(input.correctionReason, 240).length < 3) {
        throw new SaasError(
          400,
          'CORRECTION_REASON_REQUIRED',
          'Un motif explicite est obligatoire pour corriger des notes déjà validées.'
        );
      }
    }

    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      for (const item of input.entries) {
        const flag: GradeFlag = ['graded', 'absent', 'not_evaluated', 'exempt'].includes(item.statusFlag)
          ? item.statusFlag
          : 'not_evaluated';

        const enrolled = this.db
          .prepare(
            `SELECT id FROM enrollments WHERE tenant_id = ? AND class_id = ? AND student_id = ? AND status = 'confirmee' LIMIT 1`
          )
          .get(ctx.tenantId, assessment.class_id, item.studentId);
        if (!enrolled) {
          throw new SaasError(400, 'STUDENT_NOT_IN_CLASS', 'Élève non inscrit dans cette classe.');
        }

        let storedScore: number | null = null;
        if (flag === 'graded') {
          if (item.score === null || item.score === undefined || Number.isNaN(Number(item.score))) {
            throw new SaasError(400, 'SCORE_REQUIRED', 'Une note numérique est requise pour le statut Noté.');
          }
          const num = Number(item.score);
          if (num < 0 || num > assessment.max_scale) {
            throw new SaasError(
              400,
              'SCORE_OUT_OF_RANGE',
              `La note (${num}) doit être comprise entre 0 et ${assessment.max_scale}.`
            );
          }
          storedScore = Math.round(num * 100) / 100;
        }
        // IMPORTANT : absent / not_evaluated / exempt conservent score = null (jamais 0 automatique)

        const obs = normalizeText(item.observation, 300) || null;
        const existing = this.db
          .prepare(`SELECT * FROM grades WHERE tenant_id = ? AND assessment_id = ? AND student_id = ?`)
          .get(ctx.tenantId, assessmentId, item.studentId) as
          | {
              id: string;
              score: number | null;
              status_flag: string;
              observation: string | null;
              is_locked: number;
              history_json: string;
            }
          | undefined;

        if (existing) {
          if (existing.is_locked && ctx.schoolRole !== 'direction') {
            throw new SaasError(403, 'GRADE_LOCKED', 'Note verrouillée après validation.');
          }
          const hist = JSON.parse(existing.history_json || '[]') as Array<Record<string, unknown>>;
          const changed =
            existing.score !== storedScore ||
            existing.status_flag !== flag ||
            (existing.observation || null) !== obs;

          if (changed) {
            hist.push({
              at: nowIso,
              byUserId: ctx.userId,
              byName: ctx.fullName,
              fromScore: existing.score,
              fromFlag: existing.status_flag,
              toScore: storedScore,
              toFlag: flag,
              reason: input.correctionReason ? normalizeText(input.correctionReason, 240) : null,
            });
          }

          this.db
            .prepare(
              `UPDATE grades SET score = ?, status_flag = ?, observation = ?, entered_by_user_id = ?, entered_by_name = ?, history_json = ?, updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(
              storedScore,
              flag,
              obs,
              ctx.userId,
              ctx.fullName,
              JSON.stringify(hist.slice(-30)),
              nowIso,
              existing.id,
              ctx.tenantId
            );
        } else {
          const hist = [
            {
              at: nowIso,
              byUserId: ctx.userId,
              byName: ctx.fullName,
              fromScore: null,
              fromFlag: null,
              toScore: storedScore,
              toFlag: flag,
              reason: null,
            },
          ];
          this.db
            .prepare(
              `INSERT INTO grades (
                id, tenant_id, assessment_id, student_id, score, status_flag, observation,
                is_locked, entered_by_user_id, entered_by_name, validated_by_user_id, validated_at,
                history_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`
            )
            .run(
              generateId('grd'),
              ctx.tenantId,
              assessmentId,
              item.studentId,
              storedScore,
              flag,
              obs,
              isValidatedAssessment ? 1 : 0,
              ctx.userId,
              ctx.fullName,
              JSON.stringify(hist),
              nowIso,
              nowIso
            );
        }
      }

      if (input.submitForValidation && !isValidatedAssessment) {
        this.db
          .prepare(`UPDATE assessments SET status = 'terminee', updated_at = ? WHERE id = ? AND tenant_id = ?`)
          .run(nowIso, assessmentId, ctx.tenantId);
        this.db
          .prepare(
            `INSERT INTO grade_validations (id, tenant_id, assessment_id, action, actor_user_id, actor_email, actor_role, reason, created_at)
             VALUES (?, ?, ?, 'submitted', ?, ?, ?, NULL, ?)`
          )
          .run(generateId('gval'), ctx.tenantId, assessmentId, ctx.userId, ctx.email, ctx.schoolRole, nowIso);
      }

      if (isValidatedAssessment && input.correctionReason) {
        this.db
          .prepare(
            `INSERT INTO grade_validations (id, tenant_id, assessment_id, action, actor_user_id, actor_email, actor_role, reason, created_at)
             VALUES (?, ?, ?, 'post_validation_correction', ?, ?, ?, ?, ?)`
          )
          .run(
            generateId('gval'),
            ctx.tenantId,
            assessmentId,
            ctx.userId,
            ctx.email,
            ctx.schoolRole,
            normalizeText(input.correctionReason, 240),
            nowIso
          );
      }

      this.computeClassTermAveragesInternal(
        ctx.tenantId,
        assessment.academic_year_id,
        assessment.term_id,
        assessment.class_id
      );

      this.audit(
        ctx,
        'grades',
        assessmentId,
        isValidatedAssessment ? 'GRADES_POST_VALIDATION_CORRECTED' : 'GRADES_SAVED',
        `${input.entries.length} note(s) enregistrée(s) sur « ${assessment.title} »`
      );
    });

    return { ok: true };
  }

  validateAssessmentGrades(ctx: SchoolActorContext, assessmentId: string) {
    const assessment = this.db
      .prepare(`SELECT * FROM assessments WHERE id = ? AND tenant_id = ?`)
      .get(assessmentId, ctx.tenantId) as
      | { id: string; academic_year_id: string; term_id: string; class_id: string; title: string }
      | undefined;
    if (!assessment) throw new SaasError(404, 'ASSESSMENT_NOT_FOUND', 'Évaluation introuvable.');
    this.assertYearMutable(ctx.tenantId, assessment.academic_year_id);

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(`UPDATE assessments SET status = 'validee', updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(nowIso, assessmentId, ctx.tenantId);

      this.db
        .prepare(
          `UPDATE grades SET is_locked = 1, validated_by_user_id = ?, validated_at = ?, updated_at = ?
           WHERE assessment_id = ? AND tenant_id = ?`
        )
        .run(ctx.userId, nowIso, nowIso, assessmentId, ctx.tenantId);

      this.db
        .prepare(
          `INSERT INTO grade_validations (id, tenant_id, assessment_id, action, actor_user_id, actor_email, actor_role, reason, created_at)
           VALUES (?, ?, ?, 'validated', ?, ?, ?, NULL, ?)`
        )
        .run(generateId('gval'), ctx.tenantId, assessmentId, ctx.userId, ctx.email, ctx.schoolRole, nowIso);

      this.computeClassTermAveragesInternal(
        ctx.tenantId,
        assessment.academic_year_id,
        assessment.term_id,
        assessment.class_id
      );

      this.audit(
        ctx,
        'assessment',
        assessmentId,
        'ASSESSMENT_VALIDATED',
        `Notes validées et verrouillées pour « ${assessment.title} »`
      );
    });

    return { ok: true };
  }

  unlockAssessmentGrades(ctx: SchoolActorContext, assessmentId: string, reason: string) {
    const cleanReason = normalizeText(reason, 240);
    if (cleanReason.length < 3) {
      throw new SaasError(400, 'REASON_REQUIRED', 'Un motif de déverrouillage est requis.');
    }
    const assessment = this.db
      .prepare(`SELECT * FROM assessments WHERE id = ? AND tenant_id = ?`)
      .get(assessmentId, ctx.tenantId) as
      | { id: string; academic_year_id: string; title: string }
      | undefined;
    if (!assessment) throw new SaasError(404, 'ASSESSMENT_NOT_FOUND', 'Évaluation introuvable.');
    this.assertYearMutable(ctx.tenantId, assessment.academic_year_id);

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(`UPDATE assessments SET status = 'terminee', updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(nowIso, assessmentId, ctx.tenantId);
      this.db
        .prepare(`UPDATE grades SET is_locked = 0, updated_at = ? WHERE assessment_id = ? AND tenant_id = ?`)
        .run(nowIso, assessmentId, ctx.tenantId);
      this.db
        .prepare(
          `INSERT INTO grade_validations (id, tenant_id, assessment_id, action, actor_user_id, actor_email, actor_role, reason, created_at)
           VALUES (?, ?, ?, 'unlocked', ?, ?, ?, ?, ?)`
        )
        .run(generateId('gval'), ctx.tenantId, assessmentId, ctx.userId, ctx.email, ctx.schoolRole, cleanReason, nowIso);
      this.audit(ctx, 'assessment', assessmentId, 'ASSESSMENT_UNLOCKED', `Notes déverrouillées : ${cleanReason}`);
    });
    return { ok: true };
  }

  // =========================================================================
  // 5. MOTEUR DE CALCUL DES MOYENNES (SERVEUR)
  // =========================================================================

  private computeClassTermAveragesInternal(
    tenantId: string,
    academicYearId: string,
    termId: string,
    classId: string
  ) {
    const ruleRow = this.db
      .prepare(`SELECT * FROM grading_rules WHERE tenant_id = ? AND academic_year_id = ?`)
      .get(tenantId, academicYearId) as GradingRulesData | undefined;

    const rules: GradingRulesData = ruleRow || {
      id: 'default',
      tenant_id: tenantId,
      academic_year_id: academicYearId,
      default_scale: 20,
      rounding_precision: 2,
      rounding_mode: 'half_up',
      absence_policy: 'exclude',
      min_passing_average: 10,
      show_class_average_on_report: 1,
      show_rank_on_report: 0,
      report_header_note: null,
      report_footer_note: null,
      updated_at: new Date().toISOString(),
    };

    const students = this.db
      .prepare(
        `SELECT st.id, st.student_code, st.first_name, st.last_name
         FROM enrollments e
         JOIN students st ON st.id = e.student_id
         WHERE e.tenant_id = ? AND e.class_id = ? AND e.status = 'confirmee'
         ORDER BY st.last_name ASC, st.first_name ASC`
      )
      .all(tenantId, classId) as Array<{
      id: string;
      student_code: string;
      first_name: string;
      last_name: string;
    }>;

    const assessments = this.db
      .prepare(
        `SELECT a.id, a.subject_id, a.max_scale, a.coefficient, a.include_in_average
         FROM assessments a
         WHERE a.tenant_id = ? AND a.academic_year_id = ? AND a.term_id = ? AND a.class_id = ?
           AND a.include_in_average = 1`
      )
      .all(tenantId, academicYearId, termId, classId) as Array<{
      id: string;
      subject_id: string;
      max_scale: number;
      coefficient: number;
      include_in_average: number;
    }>;

    // Matières concernées (affectées à la classe OU présentes via évaluations)
    const subjectRows = this.db
      .prepare(
        `SELECT s.id, s.code, s.name,
                COALESCE(sa.coefficient, s.coefficient, 1.0) AS effective_coeff
         FROM subjects s
         LEFT JOIN subject_assignments sa
           ON sa.subject_id = s.id AND sa.tenant_id = s.tenant_id AND sa.academic_year_id = ? AND sa.class_id = ?
         WHERE s.tenant_id = ?
           AND (
             sa.id IS NOT NULL
             OR EXISTS (SELECT 1 FROM assessments ax WHERE ax.subject_id = s.id AND ax.class_id = ? AND ax.term_id = ? AND ax.tenant_id = ?)
           )
         ORDER BY s.name ASC`
      )
      .all(academicYearId, classId, tenantId, classId, termId, tenantId) as Array<{
      id: string;
      code: string;
      name: string;
      effective_coeff: number;
    }>;

    const assessmentIds = assessments.map((a) => a.id);
    const gradesMap = new Map<string, { score: number | null; status_flag: GradeFlag }>();
    if (assessmentIds.length > 0) {
      const rows = this.db
        .prepare(
          `SELECT assessment_id, student_id, score, status_flag FROM grades
           WHERE tenant_id = ? AND assessment_id IN (${assessmentIds.map(() => '?').join(',')})`
        )
        .all(tenantId, ...assessmentIds) as Array<{
        assessment_id: string;
        student_id: string;
        score: number | null;
        status_flag: GradeFlag;
      }>;
      for (const r of rows) {
        gradesMap.set(`${r.assessment_id}::${r.student_id}`, {
          score: r.score,
          status_flag: r.status_flag,
        });
      }
    }

    const nowIso = new Date().toISOString();

    // Nettoyer les anciens résultats calculés pour ce triplet avant recalcul déterministe
    this.db
      .prepare(
        `DELETE FROM academic_results WHERE tenant_id = ? AND academic_year_id = ? AND term_id = ? AND class_id = ?`
      )
      .run(tenantId, academicYearId, termId, classId);

    const insResult = this.db.prepare(
      `INSERT INTO academic_results (
        id, tenant_id, academic_year_id, term_id, class_id, student_id, subject_id,
        average_score, normalized_scale, coefficient, assessments_used, calculated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const studentResults = students.map((stu) => {
      const subjectBreakdown: Array<{
        subjectId: string;
        subjectName: string;
        subjectCode: string;
        coefficient: number;
        average: number | null;
        assessmentsUsed: number;
      }> = [];

      let generalWeightedSum = 0;
      let generalCoeffSum = 0;

      for (const sub of subjectRows) {
        const subAssessments = assessments.filter((a) => a.subject_id === sub.id);
        let weightedSum = 0;
        let coeffSum = 0;
        let used = 0;

        for (const asmt of subAssessments) {
          const gr = gradesMap.get(`${asmt.id}::${stu.id}`);
          if (!gr) continue;

          if (gr.status_flag === 'graded' && gr.score !== null) {
            const normalized = (gr.score / asmt.max_scale) * rules.default_scale;
            weightedSum += normalized * asmt.coefficient;
            coeffSum += asmt.coefficient;
            used += 1;
          } else if (gr.status_flag === 'absent' && rules.absence_policy === 'count_as_zero') {
            weightedSum += 0;
            coeffSum += asmt.coefficient;
            used += 1;
          }
          // 'not_evaluated' et 'exempt' (et 'absent' si policy='exclude') ne sont pas comptabilisés
        }

        const subAvg =
          coeffSum > 0
            ? roundWithRule(weightedSum / coeffSum, rules.rounding_precision, rules.rounding_mode)
            : null;

        if (subAvg !== null) {
          generalWeightedSum += subAvg * sub.effective_coeff;
          generalCoeffSum += sub.effective_coeff;
        }

        insResult.run(
          generateId('res'),
          tenantId,
          academicYearId,
          termId,
          classId,
          stu.id,
          sub.id,
          subAvg,
          rules.default_scale,
          sub.effective_coeff,
          used,
          nowIso
        );

        subjectBreakdown.push({
          subjectId: sub.id,
          subjectName: sub.name,
          subjectCode: sub.code,
          coefficient: sub.effective_coeff,
          average: subAvg,
          assessmentsUsed: used,
        });
      }

      const generalAverage =
        generalCoeffSum > 0
          ? roundWithRule(
              generalWeightedSum / generalCoeffSum,
              rules.rounding_precision,
              rules.rounding_mode
            )
          : null;

      return {
        studentId: stu.id,
        studentCode: stu.student_code,
        firstName: stu.first_name,
        lastName: stu.last_name,
        generalAverage,
        totalCoefficients: Math.round(generalCoeffSum * 100) / 100,
        subjects: subjectBreakdown,
      };
    });

    // Moyenne de classe par matière & générale
    const subjectClassAverages: Record<string, number | null> = {};
    for (const sub of subjectRows) {
      const vals = studentResults
        .map((sr) => sr.subjects.find((s) => s.subjectId === sub.id)?.average)
        .filter((v): v is number => v !== null && v !== undefined);
      subjectClassAverages[sub.id] =
        vals.length > 0
          ? roundWithRule(
              vals.reduce((a, b) => a + b, 0) / vals.length,
              rules.rounding_precision,
              rules.rounding_mode
            )
          : null;
    }

    const genVals = studentResults
      .map((sr) => sr.generalAverage)
      .filter((v): v is number => v !== null);
    const classGeneralAverage =
      genVals.length > 0
        ? roundWithRule(
            genVals.reduce((a, b) => a + b, 0) / genVals.length,
            rules.rounding_precision,
            rules.rounding_mode
          )
        : null;

    return {
      rules,
      subjects: subjectRows,
      subjectClassAverages,
      classGeneralAverage,
      students: studentResults,
    };
  }

  computeClassAverages(
    ctx: SchoolActorContext,
    input: { academicYearId: string; termId: string; classId: string }
  ) {
    this.assertClassAccess(ctx, input.classId);
    const computed = this.runInTransaction(() =>
      this.computeClassTermAveragesInternal(
        ctx.tenantId,
        input.academicYearId,
        input.termId,
        input.classId
      )
    );

    // Calculer également la moyenne annuelle par élève sur tous les trimestres de l'année
    const terms = this.db
      .prepare(`SELECT id, name FROM terms WHERE tenant_id = ? AND academic_year_id = ? ORDER BY order_index ASC`)
      .all(ctx.tenantId, input.academicYearId) as Array<{ id: string; name: string }>;

    const annualByStudent: Record<string, number | null> = {};
    for (const stu of computed.students) {
      const termAvgs: number[] = [];
      for (const trm of terms) {
        if (trm.id === input.termId) {
          if (stu.generalAverage !== null) termAvgs.push(stu.generalAverage);
        } else {
          const rows = this.db
            .prepare(
              `SELECT average_score, coefficient FROM academic_results
               WHERE tenant_id = ? AND academic_year_id = ? AND term_id = ? AND student_id = ? AND average_score IS NOT NULL`
            )
            .all(ctx.tenantId, input.academicYearId, trm.id, stu.studentId) as Array<{
            average_score: number;
            coefficient: number;
          }>;
          if (rows.length > 0) {
            const w = rows.reduce((s, r) => s + r.average_score * r.coefficient, 0);
            const c = rows.reduce((s, r) => s + r.coefficient, 0);
            if (c > 0) termAvgs.push(w / c);
          }
        }
      }
      annualByStudent[stu.studentId] =
        termAvgs.length > 0
          ? roundWithRule(
              termAvgs.reduce((a, b) => a + b, 0) / termAvgs.length,
              computed.rules.rounding_precision,
              computed.rules.rounding_mode
            )
          : null;
    }

    return {
      ...computed,
      annualByStudent,
    };
  }

  // =========================================================================
  // 6. BULLETINS SCOLAIRES & GÉNÉRATION PDF
  // =========================================================================

  listReportCards(
    ctx: SchoolActorContext,
    query: { academicYearId?: string; termId?: string; classId?: string; status?: string }
  ) {
    const where: string[] = [`rc.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (ctx.schoolRole === 'enseignant') {
      const scoped = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
      if (scoped.length === 0) return [];
      where.push(`rc.class_id IN (${scoped.map(() => '?').join(',')})`);
      params.push(...scoped);
    }

    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`rc.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query.termId && query.termId !== 'all') {
      where.push(`rc.term_id = ?`);
      params.push(query.termId);
    }
    if (query.classId && query.classId !== 'all') {
      where.push(`rc.class_id = ?`);
      params.push(query.classId);
    }
    if (query.status && query.status !== 'all') {
      where.push(`rc.status = ?`);
      params.push(query.status);
    }

    return this.db
      .prepare(
        `SELECT rc.*, st.student_code, st.first_name, st.last_name,
                c.name AS class_name, c.level AS class_level,
                trm.name AS term_name, ay.name AS academic_year_name
         FROM report_cards rc
         JOIN students st ON st.id = rc.student_id
         JOIN classes c ON c.id = rc.class_id
         JOIN terms trm ON trm.id = rc.term_id
         JOIN academic_years ay ON ay.id = rc.academic_year_id
         WHERE ${where.join(' AND ')}
         ORDER BY st.last_name ASC, st.first_name ASC`
      )
      .all(...params);
  }

  generateReportCardsForClass(
    ctx: SchoolActorContext,
    input: { academicYearId: string; termId: string; classId: string }
  ) {
    this.assertYearMutable(ctx.tenantId, input.academicYearId);
    this.assertClassAccess(ctx, input.classId);

    const computed = this.runInTransaction(() => {
      const calc = this.computeClassTermAveragesInternal(
        ctx.tenantId,
        input.academicYearId,
        input.termId,
        input.classId
      );
      const nowIso = new Date().toISOString();
      const generatedIds: string[] = [];

      for (const stu of calc.students) {
        const existing = this.db
          .prepare(
            `SELECT id, status, general_appreciation, pedagogical_decision, observations
             FROM report_cards
             WHERE tenant_id = ? AND academic_year_id = ? AND term_id = ? AND student_id = ?`
          )
          .get(ctx.tenantId, input.academicYearId, input.termId, stu.studentId) as
          | {
              id: string;
              status: string;
              general_appreciation: string | null;
              pedagogical_decision: string | null;
              observations: string | null;
            }
          | undefined;

        // Ne jamais écraser un bulletin déjà validé ou archivé sans action explicite
        if (existing && (existing.status === 'validated' || existing.status === 'archived')) {
          generatedIds.push(existing.id);
          continue;
        }

        const rcId = existing?.id || generateId('rc');
        const templateConfig = JSON.stringify({
          scale: calc.rules.default_scale,
          showClassAverage: Boolean(calc.rules.show_class_average_on_report),
          headerNote: calc.rules.report_header_note,
          footerNote: calc.rules.report_footer_note,
        });

        if (existing) {
          this.db
            .prepare(
              `UPDATE report_cards
               SET class_id = ?, general_average = ?, class_average = ?, total_coefficients = ?,
                   template_config_json = ?, updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(
              input.classId,
              stu.generalAverage,
              calc.classGeneralAverage,
              stu.totalCoefficients,
              templateConfig,
              nowIso,
              rcId,
              ctx.tenantId
            );
          this.db.prepare(`DELETE FROM report_card_items WHERE report_card_id = ?`).run(rcId);
        } else {
          this.db
            .prepare(
              `INSERT INTO report_cards (
                id, tenant_id, academic_year_id, term_id, class_id, student_id,
                general_average, class_average, total_coefficients, general_appreciation,
                pedagogical_decision, observations, status, validated_by_name, validated_at,
                archived_at, template_config_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 'draft', NULL, NULL, NULL, ?, ?, ?)`
            )
            .run(
              rcId,
              ctx.tenantId,
              input.academicYearId,
              input.termId,
              input.classId,
              stu.studentId,
              stu.generalAverage,
              calc.classGeneralAverage,
              stu.totalCoefficients,
              templateConfig,
              nowIso,
              nowIso
            );
        }

        const insItem = this.db.prepare(
          `INSERT INTO report_card_items (
            id, tenant_id, report_card_id, subject_id, subject_name, subject_code,
            coefficient, student_average, class_average, assessments_count, appreciation
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
        );

        for (const sub of stu.subjects) {
          insItem.run(
            generateId('rci'),
            ctx.tenantId,
            rcId,
            sub.subjectId,
            sub.subjectName,
            sub.subjectCode,
            sub.coefficient,
            sub.average,
            calc.subjectClassAverages[sub.subjectId] ?? null,
            sub.assessmentsUsed
          );
        }

        generatedIds.push(rcId);
      }

      this.audit(
        ctx,
        'report_card',
        input.classId,
        'REPORT_CARDS_GENERATED',
        `${generatedIds.length} bulletin(s) généré(s) en brouillon`
      );
      return generatedIds;
    });

    return { generatedIds: computed, count: computed.length };
  }

  getReportCardDetail(ctx: SchoolActorContext, reportCardId: string) {
    const rc = this.db
      .prepare(
        `SELECT rc.*, st.student_code, st.first_name, st.last_name,
                c.name AS class_name, c.level AS class_level,
                trm.name AS term_name, ay.name AS academic_year_name
         FROM report_cards rc
         JOIN students st ON st.id = rc.student_id
         JOIN classes c ON c.id = rc.class_id
         JOIN terms trm ON trm.id = rc.term_id
         JOIN academic_years ay ON ay.id = rc.academic_year_id
         WHERE rc.id = ? AND rc.tenant_id = ?`
      )
      .get(reportCardId, ctx.tenantId) as
      | {
          id: string;
          class_id: string;
          status: string;
          template_config_json: string;
          [k: string]: unknown;
        }
      | undefined;
    if (!rc) throw new SaasError(404, 'REPORT_CARD_NOT_FOUND', 'Bulletin introuvable.');
    this.assertClassAccess(ctx, rc.class_id);

    const items = this.db
      .prepare(`SELECT * FROM report_card_items WHERE report_card_id = ? AND tenant_id = ? ORDER BY subject_name ASC`)
      .all(reportCardId, ctx.tenantId);

    const schoolRow = this.db
      .prepare(`SELECT name, city, phone, admin_email, settings_json FROM schools WHERE tenant_id = ?`)
      .get(ctx.tenantId) as {
      name: string;
      city: string | null;
      phone: string | null;
      admin_email: string;
      settings_json: string;
    };
    const parsedSettings = JSON.parse(schoolRow.settings_json || '{}') as Record<string, unknown>;

    return {
      reportCard: {
        ...rc,
        templateConfig: JSON.parse(rc.template_config_json || '{}'),
      },
      items,
      school: {
        name: schoolRow.name,
        address: String(parsedSettings.address || ''),
        city: schoolRow.city || '',
        phone: schoolRow.phone || '',
        contactEmail: String(parsedSettings.contactEmail || schoolRow.admin_email),
        logoUrl: String(parsedSettings.logoUrl || ''),
      },
    };
  }

  updateReportCard(
    ctx: SchoolActorContext,
    reportCardId: string,
    input: {
      generalAppreciation?: string;
      pedagogicalDecision?: string;
      observations?: string;
      itemAppreciations?: Array<{ itemId: string; appreciation: string }>;
    }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM report_cards WHERE id = ? AND tenant_id = ?`)
      .get(reportCardId, ctx.tenantId) as
      | {
          id: string;
          class_id: string;
          status: string;
          general_appreciation: string | null;
          pedagogical_decision: string | null;
          observations: string | null;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'REPORT_CARD_NOT_FOUND', 'Bulletin introuvable.');
    this.assertClassAccess(ctx, existing.class_id);
    if (existing.status === 'archived') {
      throw new SaasError(409, 'REPORT_ARCHIVED', 'Un bulletin archivé ne peut plus être modifié.');
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE report_cards
           SET general_appreciation = ?, pedagogical_decision = ?, observations = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          input.generalAppreciation !== undefined
            ? normalizeText(input.generalAppreciation, 500)
            : existing.general_appreciation,
          input.pedagogicalDecision !== undefined
            ? normalizeText(input.pedagogicalDecision, 200)
            : existing.pedagogical_decision,
          input.observations !== undefined
            ? normalizeText(input.observations, 500)
            : existing.observations,
          nowIso,
          reportCardId,
          ctx.tenantId
        );

      if (Array.isArray(input.itemAppreciations)) {
        const upd = this.db.prepare(
          `UPDATE report_card_items SET appreciation = ? WHERE id = ? AND report_card_id = ? AND tenant_id = ?`
        );
        for (const it of input.itemAppreciations) {
          upd.run(normalizeText(it.appreciation, 300) || null, it.itemId, reportCardId, ctx.tenantId);
        }
      }
      this.audit(ctx, 'report_card', reportCardId, 'REPORT_CARD_UPDATED', `Appréciations du bulletin mises à jour`);
    });
    return { ok: true };
  }

  validateReportCard(ctx: SchoolActorContext, reportCardId: string) {
    const existing = this.db
      .prepare(`SELECT id, status FROM report_cards WHERE id = ? AND tenant_id = ?`)
      .get(reportCardId, ctx.tenantId) as { id: string; status: string } | undefined;
    if (!existing) throw new SaasError(404, 'REPORT_CARD_NOT_FOUND', 'Bulletin introuvable.');
    if (existing.status === 'archived') {
      throw new SaasError(409, 'REPORT_ARCHIVED', 'Bulletin déjà archivé.');
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE report_cards SET status = 'validated', validated_by_name = ?, validated_at = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(ctx.fullName, nowIso, nowIso, reportCardId, ctx.tenantId);
      this.audit(ctx, 'report_card', reportCardId, 'REPORT_CARD_VALIDATED', `Bulletin validé par la Direction`);
    });
    return { ok: true };
  }

  archiveReportCard(ctx: SchoolActorContext, reportCardId: string) {
    const existing = this.db
      .prepare(`SELECT id, status FROM report_cards WHERE id = ? AND tenant_id = ?`)
      .get(reportCardId, ctx.tenantId) as { id: string; status: string } | undefined;
    if (!existing) throw new SaasError(404, 'REPORT_CARD_NOT_FOUND', 'Bulletin introuvable.');
    if (existing.status !== 'validated') {
      throw new SaasError(409, 'REPORT_NOT_VALIDATED', 'Seul un bulletin validé peut être archivé.');
    }

    const nowIso = new Date().toISOString();
    this.db
      .prepare(`UPDATE report_cards SET status = 'archived', archived_at = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
      .run(nowIso, nowIso, reportCardId, ctx.tenantId);
    this.audit(ctx, 'report_card', reportCardId, 'REPORT_CARD_ARCHIVED', `Bulletin archivé`);
    return { ok: true };
  }

  async generateReportCardPdfBuffer(
    ctx: SchoolActorContext,
    reportCardId: string,
    allowDraftPreview = false
  ): Promise<{ buffer: Buffer; filename: string }> {
    const detail = this.getReportCardDetail(ctx, reportCardId);
    const rc = detail.reportCard as unknown as {
      id: string;
      status: string;
      academic_year_name: string;
      term_name: string;
      class_name: string;
      class_level: string;
      student_code: string;
      first_name: string;
      last_name: string;
      general_average: number | null;
      class_average: number | null;
      total_coefficients: number;
      general_appreciation: string | null;
      pedagogical_decision: string | null;
      observations: string | null;
      validated_by_name: string | null;
      validated_at: string | null;
      templateConfig: {
        scale?: number;
        showClassAverage?: boolean;
        headerNote?: string | null;
        footerNote?: string | null;
      };
    };

    if (rc.status === 'draft' && !allowDraftPreview) {
      throw new SaasError(
        403,
        'REPORT_NOT_VALIDATED',
        'Ce bulletin est encore en brouillon et doit être validé par la Direction avant téléchargement officiel.'
      );
    }

    const buffer = await renderReportCardPdf({
      school: detail.school,
      reportCard: {
        ...rc,
        scale: rc.templateConfig.scale || 20,
        showClassAverage: rc.templateConfig.showClassAverage !== false,
        headerNote: rc.templateConfig.headerNote,
        footerNote: rc.templateConfig.footerNote,
      },
      items: detail.items as Array<{
        subject_name: string;
        subject_code: string;
        coefficient: number;
        student_average: number | null;
        class_average: number | null;
        assessments_count: number;
        appreciation: string | null;
      }>,
    });

    this.audit(ctx, 'report_card', reportCardId, 'REPORT_CARD_PDF_DOWNLOADED', `PDF généré pour ${rc.student_code}`);
    return {
      buffer,
      filename: `bulletin-${rc.student_code}-${rc.term_name.replace(/[^a-z0-9]/gi, '_')}.pdf`,
    };
  }

  // =========================================================================
  // 7. EMPLOIS DU TEMPS & DÉTECTION DE CONFLITS
  // =========================================================================

  getClassTimetable(ctx: SchoolActorContext, academicYearId: string, classId: string) {
    this.assertClassAccess(ctx, classId);
    const timetable = this.db
      .prepare(`SELECT * FROM timetables WHERE tenant_id = ? AND academic_year_id = ? AND class_id = ?`)
      .get(ctx.tenantId, academicYearId, classId) || null;

    const sessions = this.db
      .prepare(
        `SELECT ts.*, s.name AS subject_name, s.code AS subject_code,
                t.first_name || ' ' || t.last_name AS teacher_name,
                c.name AS class_name
         FROM timetable_sessions ts
         JOIN subjects s ON s.id = ts.subject_id
         JOIN classes c ON c.id = ts.class_id
         LEFT JOIN teachers t ON t.id = ts.teacher_id
         WHERE ts.tenant_id = ? AND ts.academic_year_id = ? AND ts.class_id = ?
         ORDER BY ts.day_of_week ASC, ts.start_time ASC`
      )
      .all(ctx.tenantId, academicYearId, classId);

    return { timetable, sessions };
  }

  getMyTeacherTimetable(ctx: SchoolActorContext, academicYearId: string) {
    if (!ctx.teacherId) return { sessions: [] };
    const sessions = this.db
      .prepare(
        `SELECT ts.*, s.name AS subject_name, s.code AS subject_code,
                c.name AS class_name, c.level AS class_level
         FROM timetable_sessions ts
         JOIN subjects s ON s.id = ts.subject_id
         JOIN classes c ON c.id = ts.class_id
         WHERE ts.tenant_id = ? AND ts.academic_year_id = ? AND ts.teacher_id = ?
         ORDER BY ts.day_of_week ASC, ts.start_time ASC`
      )
      .all(ctx.tenantId, academicYearId, ctx.teacherId);
    return { sessions };
  }

  saveTimetableSession(
    ctx: SchoolActorContext,
    input: {
      sessionId?: string;
      academicYearId: string;
      classId: string;
      subjectId: string;
      teacherId?: string | null;
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      room?: string;
      notes?: string;
    }
  ) {
    this.assertYearMutable(ctx.tenantId, input.academicYearId);
    const cls = this.db
      .prepare(`SELECT id, name, academic_year_id FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(input.classId, ctx.tenantId) as
      | { id: string; name: string; academic_year_id: string }
      | undefined;
    if (!cls || cls.academic_year_id !== input.academicYearId) {
      throw new SaasError(400, 'CLASS_INVALID', 'Classe invalide pour cette année scolaire.');
    }

    const subject = this.db
      .prepare(`SELECT id, name FROM subjects WHERE id = ? AND tenant_id = ?`)
      .get(input.subjectId, ctx.tenantId) as { id: string; name: string } | undefined;
    if (!subject) throw new SaasError(404, 'SUBJECT_NOT_FOUND', 'Matière introuvable.');

    const dayOfWeek = Math.round(Number(input.dayOfWeek));
    const startTime = normalizeText(input.startTime, 10);
    const endTime = normalizeText(input.endTime, 10);
    const room = normalizeText(input.room, 40);

    if (
      dayOfWeek < 1 ||
      dayOfWeek > 6 ||
      !/^\d{2}:\d{2}$/.test(startTime) ||
      !/^\d{2}:\d{2}$/.test(endTime) ||
      endTime <= startTime
    ) {
      throw new SaasError(
        400,
        'INVALID_TIMESLOT',
        'Jour (1-6) et plage horaire valides (HH:MM, fin > début) requis.'
      );
    }

    let validTeacherId: string | null = null;
    if (input.teacherId) {
      const tch = this.db
        .prepare(`SELECT id FROM teachers WHERE id = ? AND tenant_id = ?`)
        .get(input.teacherId, ctx.tenantId) as { id: string } | undefined;
      if (!tch) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');
      validTeacherId = tch.id;
    }

    // Détection stricte des conflits sur l'année scolaire et le jour donnés
    const excludeClause = input.sessionId ? ` AND ts.id != ?` : '';
    const excludeParam = input.sessionId ? [input.sessionId] : [];

    // 1. Chevauchement dans la même classe
    const classConflict = this.db
      .prepare(
        `SELECT ts.start_time, ts.end_time, s.name AS subject_name
         FROM timetable_sessions ts
         JOIN subjects s ON s.id = ts.subject_id
         WHERE ts.tenant_id = ? AND ts.academic_year_id = ? AND ts.class_id = ? AND ts.day_of_week = ?
           AND ts.start_time < ? AND ts.end_time > ? ${excludeClause}
         LIMIT 1`
      )
      .get(ctx.tenantId, input.academicYearId, cls.id, dayOfWeek, endTime, startTime, ...excludeParam) as
      | { start_time: string; end_time: string; subject_name: string }
      | undefined;
    if (classConflict) {
      throw new SaasError(
        409,
        'CLASS_TIME_CONFLICT',
        `Chevauchement horaire : la classe ${cls.name} a déjà « ${classConflict.subject_name} » de ${classConflict.start_time} à ${classConflict.end_time}.`
      );
    }

    // 2. Enseignant affecté à deux classes au même horaire
    if (validTeacherId) {
      const teacherConflict = this.db
        .prepare(
          `SELECT ts.start_time, ts.end_time, c.name AS class_name
           FROM timetable_sessions ts
           JOIN classes c ON c.id = ts.class_id
           WHERE ts.tenant_id = ? AND ts.academic_year_id = ? AND ts.teacher_id = ? AND ts.day_of_week = ?
             AND ts.start_time < ? AND ts.end_time > ? ${excludeClause}
           LIMIT 1`
        )
        .get(
          ctx.tenantId,
          input.academicYearId,
          validTeacherId,
          dayOfWeek,
          endTime,
          startTime,
          ...excludeParam
        ) as { start_time: string; end_time: string; class_name: string } | undefined;
      if (teacherConflict) {
        throw new SaasError(
          409,
          'TEACHER_TIME_CONFLICT',
          `Conflit enseignant : déjà affecté en ${teacherConflict.class_name} de ${teacherConflict.start_time} à ${teacherConflict.end_time}.`
        );
      }
    }

    // 3. Salle occupée simultanément
    if (room) {
      const roomConflict = this.db
        .prepare(
          `SELECT ts.start_time, ts.end_time, c.name AS class_name
           FROM timetable_sessions ts
           JOIN classes c ON c.id = ts.class_id
           WHERE ts.tenant_id = ? AND ts.academic_year_id = ? AND lower(trim(ts.room)) = lower(trim(?))
             AND ts.day_of_week = ? AND ts.start_time < ? AND ts.end_time > ? ${excludeClause}
           LIMIT 1`
        )
        .get(ctx.tenantId, input.academicYearId, room, dayOfWeek, endTime, startTime, ...excludeParam) as
        | { start_time: string; end_time: string; class_name: string }
        | undefined;
      if (roomConflict) {
        throw new SaasError(
          409,
          'ROOM_TIME_CONFLICT',
          `Conflit de salle : la salle « ${room} » est occupée par ${roomConflict.class_name} de ${roomConflict.start_time} à ${roomConflict.end_time}.`
        );
      }
    }

    const nowIso = new Date().toISOString();

    return this.runInTransaction(() => {
      let tt = this.db
        .prepare(`SELECT id FROM timetables WHERE tenant_id = ? AND academic_year_id = ? AND class_id = ?`)
        .get(ctx.tenantId, input.academicYearId, cls.id) as { id: string } | undefined;
      if (!tt) {
        const ttId = generateId('tt');
        this.db
          .prepare(
            `INSERT INTO timetables (id, tenant_id, academic_year_id, class_id, title, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'published', ?, ?)`
          )
          .run(ttId, ctx.tenantId, input.academicYearId, cls.id, `Emploi du temps ${cls.name}`, nowIso, nowIso);
        tt = { id: ttId };
      }

      if (input.sessionId) {
        this.db
          .prepare(
            `UPDATE timetable_sessions
             SET subject_id = ?, teacher_id = ?, day_of_week = ?, start_time = ?, end_time = ?, room = ?, notes = ?, updated_at = ?
             WHERE id = ? AND tenant_id = ?`
          )
          .run(
            subject.id,
            validTeacherId,
            dayOfWeek,
            startTime,
            endTime,
            room || null,
            normalizeText(input.notes, 200) || null,
            nowIso,
            input.sessionId,
            ctx.tenantId
          );
        this.audit(ctx, 'timetable_session', input.sessionId, 'TIMETABLE_SESSION_UPDATED', `Séance modifiée (${cls.name})`);
        return { id: input.sessionId };
      }

      const id = generateId('tts');
      this.db
        .prepare(
          `INSERT INTO timetable_sessions (
            id, tenant_id, timetable_id, academic_year_id, class_id, subject_id, teacher_id,
            day_of_week, start_time, end_time, room, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          tt.id,
          input.academicYearId,
          cls.id,
          subject.id,
          validTeacherId,
          dayOfWeek,
          startTime,
          endTime,
          room || null,
          normalizeText(input.notes, 200) || null,
          nowIso,
          nowIso
        );
      this.audit(
        ctx,
        'timetable_session',
        id,
        'TIMETABLE_SESSION_CREATED',
        `Séance « ${subject.name} » ajoutée à ${cls.name} (${startTime}-${endTime})`
      );
      return { id };
    });
  }

  deleteTimetableSession(ctx: SchoolActorContext, sessionId: string) {
    const existing = this.db
      .prepare(`SELECT id, academic_year_id FROM timetable_sessions WHERE id = ? AND tenant_id = ?`)
      .get(sessionId, ctx.tenantId) as { id: string; academic_year_id: string } | undefined;
    if (!existing) throw new SaasError(404, 'SESSION_NOT_FOUND', 'Séance introuvable.');
    this.assertYearMutable(ctx.tenantId, existing.academic_year_id);
    this.db.prepare(`DELETE FROM timetable_sessions WHERE id = ? AND tenant_id = ?`).run(sessionId, ctx.tenantId);
    this.audit(ctx, 'timetable_session', sessionId, 'TIMETABLE_SESSION_DELETED', `Séance supprimée`);
    return { ok: true };
  }

  // =========================================================================
  // 8. DEVOIRS & PIÈCES JOINTES
  // =========================================================================

  listHomework(
    ctx: SchoolActorContext,
    query: { academicYearId?: string; classId?: string; subjectId?: string; status?: string }
  ) {
    const where: string[] = [`h.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (ctx.schoolRole === 'enseignant') {
      const scoped = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
      if (scoped.length === 0) return [];
      where.push(`h.class_id IN (${scoped.map(() => '?').join(',')})`);
      params.push(...scoped);
    }

    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`h.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query.classId && query.classId !== 'all') {
      where.push(`h.class_id = ?`);
      params.push(query.classId);
    }
    if (query.subjectId && query.subjectId !== 'all') {
      where.push(`h.subject_id = ?`);
      params.push(query.subjectId);
    }
    if (query.status && query.status !== 'all') {
      where.push(`h.status = ?`);
      params.push(query.status);
    }

    const rows = this.db
      .prepare(
        `SELECT h.*, c.name AS class_name, s.name AS subject_name,
                t.first_name || ' ' || t.last_name AS teacher_name
         FROM homework h
         JOIN classes c ON c.id = h.class_id
         JOIN subjects s ON s.id = h.subject_id
         LEFT JOIN teachers t ON t.id = h.teacher_id
         WHERE ${where.join(' AND ')}
         ORDER BY h.due_date DESC, h.created_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const attRows = this.db
      .prepare(`SELECT * FROM homework_attachments WHERE tenant_id = ?`)
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    return rows.map((h) => ({
      ...h,
      attachments: attRows.filter((a) => a.homework_id === h.id),
    }));
  }

  createHomework(
    ctx: SchoolActorContext,
    input: {
      academicYearId: string;
      classId: string;
      subjectId: string;
      title: string;
      description?: string;
      dueDate: string;
      status?: 'draft' | 'published';
      attachments?: Array<{ fileName: string; fileUrl: string; fileType?: string }>;
    }
  ) {
    this.assertYearMutable(ctx.tenantId, input.academicYearId);
    const cls = this.assertClassAccess(ctx, input.classId);
    const subject = this.db
      .prepare(`SELECT id, name FROM subjects WHERE id = ? AND tenant_id = ?`)
      .get(input.subjectId, ctx.tenantId) as { id: string; name: string } | undefined;
    if (!subject) throw new SaasError(404, 'SUBJECT_NOT_FOUND', 'Matière introuvable.');

    const title = normalizeText(input.title, 140);
    const dueDate = normalizeText(input.dueDate, 20);
    if (title.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Titre et date limite (AAAA-MM-JJ) requis.');
    }

    const status = input.status === 'published' ? 'published' : 'draft';
    const nowIso = new Date().toISOString();
    const id = generateId('hw');

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO homework (
            id, tenant_id, academic_year_id, class_id, subject_id, teacher_id, title, description,
            published_at, due_date, status, parent_visible_ready, created_by_user_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          input.academicYearId,
          cls.id,
          subject.id,
          ctx.teacherId,
          title,
          normalizeText(input.description, 1000) || null,
          status === 'published' ? nowIso : null,
          dueDate,
          status,
          ctx.userId,
          nowIso,
          nowIso
        );

      if (Array.isArray(input.attachments)) {
        const insAtt = this.db.prepare(
          `INSERT INTO homework_attachments (id, tenant_id, homework_id, file_name, file_url, file_type, file_size_bytes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
        );
        for (const att of input.attachments.slice(0, 5)) {
          if (!isSafeAttachmentUrl(att.fileUrl)) {
            throw new SaasError(400, 'UNSAFE_URL', 'URL de document invalide (https:// ou http:// requis).');
          }
          insAtt.run(
            generateId('hwa'),
            ctx.tenantId,
            id,
            normalizeText(att.fileName, 120) || 'Document',
            att.fileUrl.trim(),
            normalizeText(att.fileType, 40) || 'lien',
            nowIso
          );
        }
      }

      this.audit(ctx, 'homework', id, 'HOMEWORK_CREATED', `Devoir « ${title} » (${subject.name} — ${cls.name})`);
    });

    return { id };
  }

  updateHomeworkStatus(
    ctx: SchoolActorContext,
    homeworkId: string,
    status: 'draft' | 'published' | 'archived'
  ) {
    const hw = this.db
      .prepare(`SELECT id, class_id, academic_year_id, title FROM homework WHERE id = ? AND tenant_id = ?`)
      .get(homeworkId, ctx.tenantId) as
      | { id: string; class_id: string; academic_year_id: string; title: string }
      | undefined;
    if (!hw) throw new SaasError(404, 'HOMEWORK_NOT_FOUND', 'Devoir introuvable.');
    this.assertYearMutable(ctx.tenantId, hw.academic_year_id);
    this.assertClassAccess(ctx, hw.class_id);

    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE homework SET status = ?, published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .run(status, status, nowIso, nowIso, homeworkId, ctx.tenantId);
    this.audit(ctx, 'homework', homeworkId, 'HOMEWORK_STATUS_UPDATED', `Devoir « ${hw.title} » → ${status}`);
    return { ok: true };
  }

  // =========================================================================
  // 9. RÉSULTATS SCOLAIRES & STATISTIQUES PÉDAGOGIQUES (100% RÉELS)
  // =========================================================================

  getResultsExplorer(
    ctx: SchoolActorContext,
    query: { academicYearId?: string; termId?: string; classId?: string; subjectId?: string }
  ) {
    const where: string[] = [`ar.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (ctx.schoolRole === 'enseignant') {
      const scoped = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
      if (scoped.length === 0) return { items: [], periodComparison: [] };
      where.push(`ar.class_id IN (${scoped.map(() => '?').join(',')})`);
      params.push(...scoped);
    }

    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`ar.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query.termId && query.termId !== 'all') {
      where.push(`ar.term_id = ?`);
      params.push(query.termId);
    }
    if (query.classId && query.classId !== 'all') {
      where.push(`ar.class_id = ?`);
      params.push(query.classId);
    }
    if (query.subjectId && query.subjectId !== 'all') {
      where.push(`ar.subject_id = ?`);
      params.push(query.subjectId);
    }

    const items = this.db
      .prepare(
        `SELECT ar.*, st.student_code, st.first_name, st.last_name,
                c.name AS class_name, sub.name AS subject_name, trm.name AS term_name
         FROM academic_results ar
         JOIN students st ON st.id = ar.student_id
         JOIN classes c ON c.id = ar.class_id
         JOIN subjects sub ON sub.id = ar.subject_id
         JOIN terms trm ON trm.id = ar.term_id
         WHERE ${where.join(' AND ')}
         ORDER BY trm.order_index ASC, st.last_name ASC, sub.name ASC
         LIMIT 500`
      )
      .all(...params);

    // Comparaison des périodes (moyennes par trimestre)
    const compWhere: string[] = [`ar.tenant_id = ?`, `ar.average_score IS NOT NULL`];
    const compParams: (string | number)[] = [ctx.tenantId];
    if (ctx.schoolRole === 'enseignant') {
      const scoped = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
      compWhere.push(`ar.class_id IN (${scoped.map(() => '?').join(',')})`);
      compParams.push(...scoped);
    }
    if (query.academicYearId && query.academicYearId !== 'all') {
      compWhere.push(`ar.academic_year_id = ?`);
      compParams.push(query.academicYearId);
    }
    if (query.classId && query.classId !== 'all') {
      compWhere.push(`ar.class_id = ?`);
      compParams.push(query.classId);
    }
    const periodComparison = this.db
      .prepare(
        `SELECT trm.id AS term_id, trm.name AS term_name,
                ROUND(AVG(ar.average_score), 2) AS avg_score,
                COUNT(DISTINCT ar.student_id) AS students_count
         FROM academic_results ar
         JOIN terms trm ON trm.id = ar.term_id
         WHERE ${compWhere.join(' AND ')}
         GROUP BY trm.id
         ORDER BY trm.order_index ASC`
      )
      .all(...compParams);

    return { items, periodComparison };
  }

  getPedagogicalStats(ctx: SchoolActorContext, academicYearId?: string) {
    const scopedSet =
      ctx.schoolRole === 'enseignant'
        ? this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId)
        : null;
    const scopedArr = scopedSet ? Array.from(scopedSet) : null;

    if (scopedArr && scopedArr.length === 0) {
      return {
        kpis: {
          totalSubjects: 0,
          totalAssessments: 0,
          completedAssessments: 0,
          pendingGradesCount: 0,
          pendingReportCardsCount: 0,
          publishedHomeworkCount: 0,
        },
        classAverages: [],
        subjectAverages: [],
        periodAverages: [],
        gradeDistribution: [],
        recentAudit: [],
      };
    }

    const yearClause = academicYearId ? ` AND academic_year_id = ?` : '';
    const yearParams = academicYearId ? [academicYearId] : [];
    const classScopeClause = scopedArr
      ? ` AND class_id IN (${scopedArr.map(() => '?').join(',')})`
      : '';
    const classScopeParams = scopedArr || [];

    const totalSubjects = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM subjects WHERE tenant_id = ? AND COALESCE(status,'active') = 'active'`)
        .get(ctx.tenantId) as { c: number }
    ).c;

    const totalAssessments = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM assessments WHERE tenant_id = ? ${yearClause} ${classScopeClause}`)
        .get(ctx.tenantId, ...yearParams, ...classScopeParams) as { c: number }
    ).c;

    const completedAssessments = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM assessments WHERE tenant_id = ? ${yearClause} ${classScopeClause} AND status IN ('terminee', 'validee')`
        )
        .get(ctx.tenantId, ...yearParams, ...classScopeParams) as { c: number }
    ).c;

    // Notes en attente : évaluations non validées dont au moins un élève inscrit n'a pas encore de ligne dans grades
    const pendingGradesCount = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS c
           FROM assessments a
           JOIN enrollments e ON e.class_id = a.class_id AND e.tenant_id = a.tenant_id AND e.status = 'confirmee'
           LEFT JOIN grades g ON g.assessment_id = a.id AND g.student_id = e.student_id AND g.tenant_id = a.tenant_id
           WHERE a.tenant_id = ? ${academicYearId ? 'AND a.academic_year_id = ?' : ''} ${
            scopedArr ? `AND a.class_id IN (${scopedArr.map(() => '?').join(',')})` : ''
          } AND g.id IS NULL`
        )
        .get(ctx.tenantId, ...yearParams, ...classScopeParams) as { c: number }
    ).c;

    const pendingReportCardsCount = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM report_cards WHERE tenant_id = ? ${yearClause} ${classScopeClause} AND status = 'draft'`
        )
        .get(ctx.tenantId, ...yearParams, ...classScopeParams) as { c: number }
    ).c;

    const publishedHomeworkCount = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM homework WHERE tenant_id = ? ${yearClause} ${classScopeClause} AND status = 'published'`
        )
        .get(ctx.tenantId, ...yearParams, ...classScopeParams) as { c: number }
    ).c;

    const classAverages = this.db
      .prepare(
        `SELECT c.id AS class_id, c.name AS class_name,
                ROUND(AVG(ar.average_score), 2) AS avg_score
         FROM academic_results ar
         JOIN classes c ON c.id = ar.class_id
         WHERE ar.tenant_id = ? ${academicYearId ? 'AND ar.academic_year_id = ?' : ''} ${
          scopedArr ? `AND ar.class_id IN (${scopedArr.map(() => '?').join(',')})` : ''
        } AND ar.average_score IS NOT NULL
         GROUP BY c.id
         ORDER BY avg_score DESC`
      )
      .all(ctx.tenantId, ...yearParams, ...classScopeParams);

    const subjectAverages = this.db
      .prepare(
        `SELECT s.id AS subject_id, s.name AS subject_name,
                ROUND(AVG(ar.average_score), 2) AS avg_score
         FROM academic_results ar
         JOIN subjects s ON s.id = ar.subject_id
         WHERE ar.tenant_id = ? ${academicYearId ? 'AND ar.academic_year_id = ?' : ''} ${
          scopedArr ? `AND ar.class_id IN (${scopedArr.map(() => '?').join(',')})` : ''
        } AND ar.average_score IS NOT NULL
         GROUP BY s.id
         ORDER BY avg_score DESC`
      )
      .all(ctx.tenantId, ...yearParams, ...classScopeParams);

    const periodAverages = this.db
      .prepare(
        `SELECT trm.id AS term_id, trm.name AS term_name,
                ROUND(AVG(ar.average_score), 2) AS avg_score
         FROM academic_results ar
         JOIN terms trm ON trm.id = ar.term_id
         WHERE ar.tenant_id = ? ${academicYearId ? 'AND ar.academic_year_id = ?' : ''} ${
          scopedArr ? `AND ar.class_id IN (${scopedArr.map(() => '?').join(',')})` : ''
        } AND ar.average_score IS NOT NULL
         GROUP BY trm.id
         ORDER BY trm.order_index ASC`
      )
      .all(ctx.tenantId, ...yearParams, ...classScopeParams);

    // Distribution normalisée sur /20 des notes saisies
    const gradedRows = this.db
      .prepare(
        `SELECT (g.score / a.max_scale) * 20.0 AS norm20
         FROM grades g
         JOIN assessments a ON a.id = g.assessment_id
         WHERE g.tenant_id = ? AND g.status_flag = 'graded' AND g.score IS NOT NULL
           ${academicYearId ? 'AND a.academic_year_id = ?' : ''}
           ${scopedArr ? `AND a.class_id IN (${scopedArr.map(() => '?').join(',')})` : ''}`
      )
      .all(ctx.tenantId, ...yearParams, ...classScopeParams) as Array<{ norm20: number }>;

    const buckets = [
      { label: '< 10 / 20', count: 0 },
      { label: '10 – 12', count: 0 },
      { label: '12 – 14', count: 0 },
      { label: '14 – 16', count: 0 },
      { label: '>= 16', count: 0 },
    ];
    for (const r of gradedRows) {
      if (r.norm20 < 10) buckets[0].count += 1;
      else if (r.norm20 < 12) buckets[1].count += 1;
      else if (r.norm20 < 14) buckets[2].count += 1;
      else if (r.norm20 < 16) buckets[3].count += 1;
      else buckets[4].count += 1;
    }

    const recentAudit = this.db
      .prepare(
        `SELECT * FROM pedagogical_audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 12`
      )
      .all(ctx.tenantId);

    return {
      kpis: {
        totalSubjects,
        totalAssessments,
        completedAssessments,
        pendingGradesCount,
        pendingReportCardsCount,
        publishedHomeworkCount,
      },
      classAverages,
      subjectAverages,
      periodAverages,
      gradeDistribution: gradedRows.length > 0 ? buckets : [],
      recentAudit,
    };
  }
}
