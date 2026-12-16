import type { DatabaseSync } from 'node:sqlite';
import { generateId, normalizeText } from './crypto.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import type { SchoolActorContext, SchoolRole } from './schoolEngine.ts';
import { roundWithRule, type AbsencePolicy, type GradeFlag, type RoundingMode } from './pedagogyEngine.ts';
import { renderReportCardPdf } from './pedagogyPdf.ts';

function isSafeAttachmentUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2_000_000) return false;
  return (
    /^https?:\/\/.+/i.test(trimmed) ||
    /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  );
}

function getIsoWeekdayToday(): number {
  const day = new Date().getDay(); // 0=Sun..6=Sat
  return day === 0 ? 7 : day;
}

export class PortalEngine {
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
        // ignore
      }
      throw err;
    }
  }

  private buildActorContext(session: AuthenticatedSession, requiredRole: 'parent' | 'enseignant'): SchoolActorContext {
    const requiredFeature = requiredRole === 'parent' ? 'parents_portal' : 'teachers_portal';
    const base = this.saasEngine.requireSchoolFeature(session, requiredFeature);

    const schoolRole = (base.user.schoolRole || 'direction') as SchoolRole;
    if (schoolRole !== requiredRole) {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        requiredRole === 'parent'
          ? 'Accès strictement réservé aux comptes Parents.'
          : 'Accès strictement réservé aux comptes Enseignants.'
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

  requireParentContext(session: AuthenticatedSession): SchoolActorContext {
    return this.buildActorContext(session, 'parent');
  }

  requireTeacherContext(session: AuthenticatedSession): SchoolActorContext {
    return this.buildActorContext(session, 'enseignant');
  }

  private getSchoolSettings(tenantId: string) {
    const school = this.db
      .prepare(`SELECT name, city, phone, admin_email, institution_type, settings_json FROM schools WHERE tenant_id = ?`)
      .get(tenantId) as {
      name: string;
      city: string | null;
      phone: string | null;
      admin_email: string;
      institution_type: string;
      settings_json: string;
    };

    const parsed = JSON.parse(school.settings_json || '{}') as Record<string, unknown>;
    return {
      name: school.name,
      address: String(parsed.address || ''),
      city: school.city || '',
      phone: school.phone || '',
      contactEmail: String(parsed.contactEmail || school.admin_email),
      website: String(parsed.website || ''),
      currency: String(parsed.currency || 'MAD'),
    };
  }

  private assertParentChild(ctx: SchoolActorContext, studentId: string) {
    const cleanId = String(studentId || '').trim();
    if (!cleanId) {
      throw new SaasError(400, 'STUDENT_REQUIRED', 'Veuillez sélectionner un enfant.');
    }
    const row = this.db
      .prepare(
        `SELECT psl.*, st.student_code, st.first_name, st.last_name, st.birth_date, st.gender, st.status AS student_status
         FROM parent_student_links psl
         JOIN students st ON st.id = psl.student_id AND st.tenant_id = psl.tenant_id
         WHERE psl.tenant_id = ? AND psl.user_id = ? AND psl.student_id = ?`
      )
      .get(ctx.tenantId, ctx.userId, cleanId) as
      | {
          id: string;
          student_id: string;
          guardian_id: string | null;
          relationship: string;
          can_view_grades: number;
          can_view_attendance: number;
          can_view_finance: number;
          can_justify_absences: number;
          student_code: string;
          first_name: string;
          last_name: string;
          birth_date: string | null;
          gender: string | null;
          student_status: string;
        }
      | undefined;
    if (!row) {
      throw new SaasError(
        403,
        'FORBIDDEN_CHILD_SCOPE',
        'Cet élève n’est pas rattaché à votre compte parent.'
      );
    }
    return row;
  }

  private getChildEnrollment(tenantId: string, studentId: string, academicYearId?: string) {
    if (academicYearId && academicYearId !== 'all') {
      const byYear = this.db
        .prepare(
          `SELECT e.id, e.class_id, e.academic_year_id, e.status,
                  c.name AS class_name, c.level AS class_level, c.homeroom_teacher_id,
                  ay.name AS academic_year_name,
                  (t.first_name || ' ' || t.last_name) AS homeroom_teacher_name
           FROM enrollments e
           JOIN classes c ON c.id = e.class_id
           JOIN academic_years ay ON ay.id = e.academic_year_id
           LEFT JOIN teachers t ON t.id = c.homeroom_teacher_id
           WHERE e.tenant_id = ? AND e.student_id = ? AND e.academic_year_id = ? AND e.status != 'annulee'
           ORDER BY CASE WHEN e.status = 'confirmee' THEN 0 ELSE 1 END, e.updated_at DESC
           LIMIT 1`
        )
        .get(tenantId, studentId, academicYearId) as
        | {
            id: string;
            class_id: string;
            academic_year_id: string;
            status: string;
            class_name: string;
            class_level: string;
            homeroom_teacher_id: string | null;
            academic_year_name: string;
            homeroom_teacher_name: string | null;
          }
        | undefined;
      if (byYear) return byYear;
    }

    return this.db
      .prepare(
        `SELECT e.id, e.class_id, e.academic_year_id, e.status,
                c.name AS class_name, c.level AS class_level, c.homeroom_teacher_id,
                ay.name AS academic_year_name,
                (t.first_name || ' ' || t.last_name) AS homeroom_teacher_name
         FROM enrollments e
         JOIN classes c ON c.id = e.class_id
         JOIN academic_years ay ON ay.id = e.academic_year_id
         LEFT JOIN teachers t ON t.id = c.homeroom_teacher_id
         WHERE e.tenant_id = ? AND e.student_id = ? AND e.status != 'annulee'
         ORDER BY CASE WHEN ay.status = 'active' THEN 0 ELSE 1 END,
                  CASE WHEN e.status = 'confirmee' THEN 0 ELSE 1 END,
                  e.updated_at DESC
         LIMIT 1`
      )
      .get(tenantId, studentId) as
      | {
          id: string;
          class_id: string;
          academic_year_id: string;
          status: string;
          class_name: string;
          class_level: string;
          homeroom_teacher_id: string | null;
          academic_year_name: string;
          homeroom_teacher_name: string | null;
        }
      | undefined;
  }

  private getParentLinkedGuardianIds(tenantId: string, userId: string, userEmail: string): string[] {
    const direct = this.db
      .prepare(
        `SELECT guardian_id FROM parent_student_links
         WHERE tenant_id = ? AND user_id = ? AND guardian_id IS NOT NULL`
      )
      .all(tenantId, userId) as Array<{ guardian_id: string }>;
    const byEmail = this.db
      .prepare(
        `SELECT g.id AS guardian_id
         FROM guardians g
         JOIN parent_student_links psl ON psl.tenant_id = g.tenant_id AND psl.student_id = g.student_id
         WHERE psl.tenant_id = ? AND psl.user_id = ? AND LOWER(COALESCE(g.email, '')) = LOWER(?)`
      )
      .all(tenantId, userId, userEmail) as Array<{ guardian_id: string }>;
    return Array.from(new Set([...direct.map((r) => r.guardian_id), ...byEmail.map((r) => r.guardian_id)]));
  }

  private getUnreadMessagesCountForUser(ctx: SchoolActorContext): number {
    if (ctx.schoolRole === 'parent') {
      const guardianIds = this.getParentLinkedGuardianIds(ctx.tenantId, ctx.userId, ctx.email);
      const guardianClause =
        guardianIds.length > 0
          ? ` OR (cp.participant_type = 'guardian' AND cp.guardian_id IN (${guardianIds.map(() => '?').join(',')}))`
          : '';
      const row = this.db
        .prepare(
          `SELECT COALESCE(SUM(cp.unread_count), 0) AS total
           FROM conversation_participants cp
           WHERE cp.tenant_id = ? AND cp.is_archived = 0
             AND (cp.user_id = ?${guardianClause})`
        )
        .get(ctx.tenantId, ctx.userId, ...guardianIds) as { total: number };
      return row.total;
    }

    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(unread_count), 0) AS total
         FROM conversation_participants
         WHERE tenant_id = ? AND user_id = ? AND is_archived = 0`
      )
      .get(ctx.tenantId, ctx.userId) as { total: number };
    return row.total;
  }

  private getUnreadNotificationsCountForUser(ctx: SchoolActorContext): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS c FROM communication_notifications
         WHERE tenant_id = ? AND recipient_user_id = ? AND is_read = 0`
      )
      .get(ctx.tenantId, ctx.userId) as { c: number };
    return row.c;
  }

  // =========================================================================
  // 1. PORTAIL PARENTS
  // =========================================================================

  getParentChildren(ctx: SchoolActorContext) {
    const links = this.db
      .prepare(
        `SELECT psl.*, st.student_code, st.first_name, st.last_name, st.birth_date, st.gender, st.status AS student_status
         FROM parent_student_links psl
         JOIN students st ON st.id = psl.student_id AND st.tenant_id = psl.tenant_id
         WHERE psl.tenant_id = ? AND psl.user_id = ?
         ORDER BY st.last_name ASC, st.first_name ASC`
      )
      .all(ctx.tenantId, ctx.userId) as Array<{
      id: string;
      student_id: string;
      guardian_id: string | null;
      relationship: string;
      can_view_grades: number;
      can_view_attendance: number;
      can_view_finance: number;
      can_justify_absences: number;
      student_code: string;
      first_name: string;
      last_name: string;
      birth_date: string | null;
      gender: string | null;
      student_status: string;
    }>;

    const children = links.map((link) => {
      const enrollment = this.getChildEnrollment(ctx.tenantId, link.student_id);
      return {
        student_id: link.student_id,
        student_code: link.student_code,
        first_name: link.first_name,
        last_name: link.last_name,
        birth_date: link.birth_date,
        gender: link.gender,
        student_status: link.student_status,
        relationship: link.relationship,
        permissions: {
          can_view_grades: Boolean(link.can_view_grades),
          can_view_attendance: Boolean(link.can_view_attendance),
          can_view_finance: Boolean(link.can_view_finance),
          can_submit_justifications: Boolean(link.can_justify_absences),
        },
        current_enrollment: enrollment || null,
      };
    });

    const academicYears = this.db
      .prepare(
        `SELECT id, name, start_date, end_date, status
         FROM academic_years
         WHERE tenant_id = ?
         ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, start_date DESC`
      )
      .all(ctx.tenantId) as Array<{
      id: string;
      name: string;
      start_date: string;
      end_date: string;
      status: string;
    }>;

    const terms = this.db
      .prepare(
        `SELECT id, academic_year_id, name, start_date, end_date, order_index, is_closed
         FROM terms
         WHERE tenant_id = ?
         ORDER BY order_index ASC`
      )
      .all(ctx.tenantId);

    return {
      parent: {
        userId: ctx.userId,
        fullName: ctx.fullName,
        email: ctx.email,
      },
      school: this.getSchoolSettings(ctx.tenantId),
      children,
      academicYears,
      terms,
    };
  }

  private computePublishedChildGrades(
    tenantId: string,
    studentId: string,
    academicYearId?: string,
    termId?: string
  ) {
    // Identifier l'année cible (ou active) pour charger grading_rules
    const activeYear = this.db
      .prepare(
        `SELECT id FROM academic_years WHERE tenant_id = ? ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, start_date DESC LIMIT 1`
      )
      .get(tenantId) as { id: string } | undefined;

    const effectiveYearId =
      academicYearId && academicYearId !== 'all' ? academicYearId : activeYear?.id || '';

    const ruleRow = effectiveYearId
      ? (this.db
          .prepare(`SELECT * FROM grading_rules WHERE tenant_id = ? AND academic_year_id = ?`)
          .get(tenantId, effectiveYearId) as
          | {
              default_scale: number;
              rounding_precision: number;
              rounding_mode: RoundingMode;
              absence_policy: AbsencePolicy;
              min_passing_average: number;
            }
          | undefined)
      : undefined;

    const rules = ruleRow || {
      default_scale: 20,
      rounding_precision: 2,
      rounding_mode: 'half_up' as RoundingMode,
      absence_policy: 'exclude' as AbsencePolicy,
      min_passing_average: 10,
    };

    const where: string[] = [
      `g.tenant_id = ?`,
      `g.student_id = ?`,
      `a.status IN ('terminee', 'validee')`,
    ];
    const params: (string | number)[] = [tenantId, studentId];

    if (academicYearId && academicYearId !== 'all') {
      where.push(`a.academic_year_id = ?`);
      params.push(academicYearId);
    }
    if (termId && termId !== 'all') {
      where.push(`a.term_id = ?`);
      params.push(termId);
    }

    const gradeRows = this.db
      .prepare(
        `SELECT g.id, g.assessment_id, g.score, g.status_flag, g.observation, g.updated_at,
                a.title AS assessment_title, a.assessment_date, a.assessment_type_code,
                a.max_scale, a.coefficient AS assessment_coefficient, a.include_in_average,
                a.status AS assessment_status, a.academic_year_id, a.term_id, a.class_id, a.subject_id,
                sub.name AS subject_name, sub.code AS subject_code,
                COALESCE(sa.coefficient, sub.coefficient, 1.0) AS subject_coefficient,
                trm.name AS term_name, trm.order_index AS term_order,
                c.name AS class_name,
                ay.name AS academic_year_name,
                (t.first_name || ' ' || t.last_name) AS teacher_name
         FROM grades g
         JOIN assessments a ON a.id = g.assessment_id AND a.tenant_id = g.tenant_id
         JOIN subjects sub ON sub.id = a.subject_id
         JOIN terms trm ON trm.id = a.term_id
         JOIN classes c ON c.id = a.class_id
         JOIN academic_years ay ON ay.id = a.academic_year_id
         LEFT JOIN subject_assignments sa
           ON sa.tenant_id = a.tenant_id AND sa.academic_year_id = a.academic_year_id
           AND sa.class_id = a.class_id AND sa.subject_id = a.subject_id
         LEFT JOIN teachers t ON t.id = COALESCE(a.teacher_id, sa.teacher_id)
         WHERE ${where.join(' AND ')}
         ORDER BY a.assessment_date DESC, g.updated_at DESC`
      )
      .all(...params) as Array<{
      id: string;
      assessment_id: string;
      score: number | null;
      status_flag: GradeFlag;
      observation: string | null;
      updated_at: string;
      assessment_title: string;
      assessment_date: string;
      assessment_type_code: string;
      max_scale: number;
      assessment_coefficient: number;
      include_in_average: number;
      assessment_status: string;
      academic_year_id: string;
      term_id: string;
      class_id: string;
      subject_id: string;
      subject_name: string;
      subject_code: string;
      subject_coefficient: number;
      term_name: string;
      term_order: number;
      class_name: string;
      academic_year_name: string;
      teacher_name: string | null;
    }>;

    // Calcul des moyennes uniquement à partir des notes publiées (terminee / validee) et incluses dans la moyenne
    const bySubject = new Map<
      string,
      {
        subjectId: string;
        subjectName: string;
        subjectCode: string;
        coefficient: number;
        weightedSum: number;
        coeffSum: number;
        gradesCount: number;
      }
    >();

    for (const g of gradeRows) {
      if (!g.include_in_average) continue;
      let entry = bySubject.get(g.subject_id);
      if (!entry) {
        entry = {
          subjectId: g.subject_id,
          subjectName: g.subject_name,
          subjectCode: g.subject_code,
          coefficient: g.subject_coefficient || 1,
          weightedSum: 0,
          coeffSum: 0,
          gradesCount: 0,
        };
        bySubject.set(g.subject_id, entry);
      }

      if (g.status_flag === 'graded' && g.score !== null) {
        const normalized = (g.score / g.max_scale) * rules.default_scale;
        entry.weightedSum += normalized * g.assessment_coefficient;
        entry.coeffSum += g.assessment_coefficient;
        entry.gradesCount += 1;
      } else if (g.status_flag === 'absent' && rules.absence_policy === 'count_as_zero') {
        entry.weightedSum += 0;
        entry.coeffSum += g.assessment_coefficient;
        entry.gradesCount += 1;
      }
    }

    const subjectAverages = Array.from(bySubject.values())
      .map((s) => ({
        subject_id: s.subjectId,
        subject_name: s.subjectName,
        subject_code: s.subjectCode,
        coefficient: s.coefficient,
        average:
          s.coeffSum > 0
            ? roundWithRule(s.weightedSum / s.coeffSum, rules.rounding_precision, rules.rounding_mode)
            : null,
        assessments_used: s.gradesCount,
        scale: rules.default_scale,
      }))
      .sort((a, b) => a.subject_name.localeCompare(b.subject_name));

    let genWeighted = 0;
    let genCoeff = 0;
    for (const sa of subjectAverages) {
      if (sa.average !== null) {
        genWeighted += sa.average * sa.coefficient;
        genCoeff += sa.coefficient;
      }
    }

    const generalAverage =
      genCoeff > 0
        ? roundWithRule(genWeighted / genCoeff, rules.rounding_precision, rules.rounding_mode)
        : null;

    return {
      rules,
      grades: gradeRows,
      subjectAverages,
      generalAverage,
    };
  }

  getParentDashboard(ctx: SchoolActorContext, studentId: string) {
    const child = this.assertParentChild(ctx, studentId);
    const enrollment = this.getChildEnrollment(ctx.tenantId, studentId);
    const school = this.getSchoolSettings(ctx.tenantId);

    const gradesInfo = child.can_view_grades
      ? this.computePublishedChildGrades(
          ctx.tenantId,
          studentId,
          enrollment?.academic_year_id || undefined,
          undefined
        )
      : {
          rules: { default_scale: 20, min_passing_average: 10 },
          grades: [],
          subjectAverages: [],
          generalAverage: null,
        };

    const attendanceSummary = child.can_view_attendance
      ? (this.db
          .prepare(
            `SELECT
               SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absences_count,
               SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) AS lates_count,
               SUM(CASE WHEN status IN ('absent', 'late') AND justified = 0 THEN 1 ELSE 0 END) AS unjustified_count
             FROM attendance_records
             WHERE tenant_id = ? AND student_id = ?`
          )
          .get(ctx.tenantId, studentId) as {
          absences_count: number | null;
          lates_count: number | null;
          unjustified_count: number | null;
        })
      : { absences_count: 0, lates_count: 0, unjustified_count: 0 };

    const pendingJustificationsRow = this.db
      .prepare(
        `SELECT COUNT(*) AS c FROM parent_justifications
         WHERE tenant_id = ? AND student_id = ? AND status = 'pending'`
      )
      .get(ctx.tenantId, studentId) as { c: number };

    const recentAttendance = child.can_view_attendance
      ? this.db
          .prepare(
            `SELECT ar.id, ar.attendance_date, ar.status, ar.reason, ar.justified, c.name AS class_name
             FROM attendance_records ar
             JOIN classes c ON c.id = ar.class_id
             WHERE ar.tenant_id = ? AND ar.student_id = ? AND ar.status IN ('absent', 'late')
             ORDER BY ar.attendance_date DESC LIMIT 5`
          )
          .all(ctx.tenantId, studentId)
      : [];

    const todayIso = new Date().toISOString().slice(0, 10);
    const upcomingHomework = enrollment
      ? this.db
          .prepare(
            `SELECT h.id, h.title, h.description, h.due_date, sub.name AS subject_name,
                    (t.first_name || ' ' || t.last_name) AS teacher_name
             FROM homework h
             JOIN subjects sub ON sub.id = h.subject_id
             LEFT JOIN teachers t ON t.id = h.teacher_id
             WHERE h.tenant_id = ? AND h.class_id = ? AND h.status = 'published'
               AND h.parent_visible_ready = 1 AND h.due_date >= ?
             ORDER BY h.due_date ASC LIMIT 5`
          )
          .all(ctx.tenantId, enrollment.class_id, todayIso)
      : [];

    const weekday = getIsoWeekdayToday();
    const todaySessions = enrollment
      ? this.db
          .prepare(
            `SELECT ts.id, ts.day_of_week, ts.start_time, ts.end_time, ts.room,
                    sub.name AS subject_name,
                    (t.first_name || ' ' || t.last_name) AS teacher_name
             FROM timetable_sessions ts
             JOIN timetables tt ON tt.id = ts.timetable_id
             JOIN subjects sub ON sub.id = ts.subject_id
             LEFT JOIN teachers t ON t.id = ts.teacher_id
             WHERE ts.tenant_id = ? AND ts.class_id = ? AND ts.academic_year_id = ?
               AND tt.status = 'published' AND ts.day_of_week = ?
             ORDER BY ts.start_time ASC`
          )
          .all(ctx.tenantId, enrollment.class_id, enrollment.academic_year_id, weekday)
      : [];

    const financeRow = child.can_view_finance
      ? (this.db
          .prepare(
            `SELECT
               COALESCE(SUM(net_amount), 0) AS total_billed,
               COALESCE(SUM(paid_amount), 0) AS total_paid,
               COALESCE(SUM(CASE WHEN status IN ('unpaid', 'partial') THEN net_amount - paid_amount ELSE 0 END), 0) AS remaining_amount,
               SUM(CASE WHEN status IN ('unpaid', 'partial') THEN 1 ELSE 0 END) AS open_charges_count
             FROM student_charges
             WHERE tenant_id = ? AND student_id = ? AND status != 'cancelled'`
          )
          .get(ctx.tenantId, studentId) as {
          total_billed: number;
          total_paid: number;
          remaining_amount: number;
          open_charges_count: number | null;
        })
      : { total_billed: 0, total_paid: 0, remaining_amount: 0, open_charges_count: 0 };

    const validatedReportCardsRow = this.db
      .prepare(
        `SELECT COUNT(*) AS c FROM report_cards
         WHERE tenant_id = ? AND student_id = ? AND status IN ('validated', 'archived')`
      )
      .get(ctx.tenantId, studentId) as { c: number };

    // Dernières annonces visibles pour ce parent
    const announcements = this.db
      .prepare(
        `SELECT a.id, a.title, a.content, a.category, a.published_at, a.expires_at, a.author_name
         FROM announcements a
         WHERE a.tenant_id = ? AND a.status = 'publiee'
           AND (a.expires_at IS NULL OR a.expires_at >= ?)
           AND EXISTS (
             SELECT 1 FROM announcement_recipients ar
             WHERE ar.tenant_id = a.tenant_id AND ar.announcement_id = a.id
               AND (
                 ar.target_type IN ('all', 'parents', 'group')
                 OR (ar.target_type = 'class' AND ar.target_value = ?)
                 OR (ar.target_type = 'level' AND ar.target_value = ?)
               )
           )
         ORDER BY COALESCE(a.published_at, a.created_at) DESC
         LIMIT 4`
      )
      .all(
        ctx.tenantId,
        todayIso,
        enrollment?.class_id || '__none__',
        enrollment?.class_level || '__none__'
      );

    return {
      child: {
        student_id: child.student_id,
        student_code: child.student_code,
        first_name: child.first_name,
        last_name: child.last_name,
        relationship: child.relationship,
        enrollment: enrollment || null,
      },
      school,
      kpis: {
        generalAverage: gradesInfo.generalAverage,
        defaultScale: gradesInfo.rules.default_scale,
        publishedGradesCount: gradesInfo.grades.length,
        validatedReportCardsCount: validatedReportCardsRow.c,
        absencesCount: attendanceSummary.absences_count || 0,
        latesCount: attendanceSummary.lates_count || 0,
        unjustifiedCount: attendanceSummary.unjustified_count || 0,
        pendingJustificationsCount: pendingJustificationsRow.c,
        upcomingHomeworkCount: upcomingHomework.length,
        remainingTuitionAmount: Math.round((financeRow.remaining_amount || 0) * 100) / 100,
        openChargesCount: financeRow.open_charges_count || 0,
        unreadMessagesCount: this.getUnreadMessagesCountForUser(ctx),
        unreadNotificationsCount: this.getUnreadNotificationsCountForUser(ctx),
      },
      latestGrades: gradesInfo.grades.slice(0, 6),
      recentAttendance,
      upcomingHomework,
      todaySessions,
      announcements,
    };
  }

  getParentGrades(
    ctx: SchoolActorContext,
    studentId: string,
    query: { academicYearId?: string; termId?: string }
  ) {
    const child = this.assertParentChild(ctx, studentId);
    if (!child.can_view_grades) {
      throw new SaasError(403, 'FORBIDDEN_PERMISSION', 'Consultation des notes non autorisée.');
    }

    const enrollment = this.getChildEnrollment(ctx.tenantId, studentId, query.academicYearId);
    const computed = this.computePublishedChildGrades(
      ctx.tenantId,
      studentId,
      query.academicYearId,
      query.termId
    );

    return {
      child: {
        student_id: child.student_id,
        first_name: child.first_name,
        last_name: child.last_name,
        class_name: enrollment?.class_name || null,
        academic_year_name: enrollment?.academic_year_name || null,
      },
      ...computed,
    };
  }

  getParentReportCards(
    ctx: SchoolActorContext,
    studentId: string,
    query: { academicYearId?: string }
  ) {
    const child = this.assertParentChild(ctx, studentId);
    if (!child.can_view_grades) {
      throw new SaasError(403, 'FORBIDDEN_PERMISSION', 'Consultation des bulletins non autorisée.');
    }

    const where: string[] = [
      `rc.tenant_id = ?`,
      `rc.student_id = ?`,
      `rc.status IN ('validated', 'archived')`,
    ];
    const params: (string | number)[] = [ctx.tenantId, studentId];
    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`rc.academic_year_id = ?`);
      params.push(query.academicYearId);
    }

    const cards = this.db
      .prepare(
        `SELECT rc.*, ay.name AS academic_year_name, trm.name AS term_name, trm.order_index,
                c.name AS class_name, c.level AS class_level,
                COALESCE(gr.default_scale, 20) AS scale
         FROM report_cards rc
         JOIN academic_years ay ON ay.id = rc.academic_year_id
         JOIN terms trm ON trm.id = rc.term_id
         JOIN classes c ON c.id = rc.class_id
         LEFT JOIN grading_rules gr ON gr.tenant_id = rc.tenant_id AND gr.academic_year_id = rc.academic_year_id
         WHERE ${where.join(' AND ')}
         ORDER BY ay.start_date DESC, trm.order_index ASC`
      )
      .all(...params) as Array<Record<string, unknown> & { id: string }>;

    if (cards.length === 0) return { items: [] };

    const ids = cards.map((c) => c.id);
    const itemsRows = this.db
      .prepare(
        `SELECT * FROM report_card_items
         WHERE tenant_id = ? AND report_card_id IN (${ids.map(() => '?').join(',')})
         ORDER BY subject_name ASC`
      )
      .all(ctx.tenantId, ...ids) as Array<{ report_card_id: string }>;

    const map = new Map<string, Array<{ report_card_id: string }>>();
    for (const item of itemsRows) {
      const list = map.get(item.report_card_id) || [];
      list.push(item);
      map.set(item.report_card_id, list);
    }

    return {
      items: cards.map((card) => ({
        ...card,
        items: map.get(card.id) || [],
      })),
    };
  }

  async generateParentReportCardPdf(ctx: SchoolActorContext, reportCardId: string) {
    const rc = this.db
      .prepare(
        `SELECT rc.*, ay.name AS academic_year_name, trm.name AS term_name,
                c.name AS class_name, c.level AS class_level,
                st.student_code, st.first_name, st.last_name
         FROM report_cards rc
         JOIN academic_years ay ON ay.id = rc.academic_year_id
         JOIN terms trm ON trm.id = rc.term_id
         JOIN classes c ON c.id = rc.class_id
         JOIN students st ON st.id = rc.student_id
         WHERE rc.id = ? AND rc.tenant_id = ?`
      )
      .get(reportCardId, ctx.tenantId) as
      | {
          id: string;
          tenant_id: string;
          academic_year_id: string;
          student_id: string;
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
        }
      | undefined;

    if (!rc) {
      throw new SaasError(404, 'REPORT_CARD_NOT_FOUND', 'Bulletin introuvable.');
    }

    const child = this.assertParentChild(ctx, rc.student_id);
    if (!child.can_view_grades) {
      throw new SaasError(403, 'FORBIDDEN_PERMISSION', 'Téléchargement de bulletin non autorisé.');
    }
    if (rc.status !== 'validated' && rc.status !== 'archived') {
      throw new SaasError(
        403,
        'REPORT_CARD_NOT_PUBLISHED',
        'Ce bulletin est encore en brouillon et n’a pas encore été validé par la Direction.'
      );
    }

    const items = this.db
      .prepare(
        `SELECT subject_name, subject_code, coefficient, student_average, class_average, assessments_count, appreciation
         FROM report_card_items
         WHERE tenant_id = ? AND report_card_id = ?
         ORDER BY subject_name ASC`
      )
      .all(ctx.tenantId, rc.id) as Array<{
      subject_name: string;
      subject_code: string;
      coefficient: number;
      student_average: number | null;
      class_average: number | null;
      assessments_count: number;
      appreciation: string | null;
    }>;

    const rules = this.db
      .prepare(`SELECT * FROM grading_rules WHERE tenant_id = ? AND academic_year_id = ?`)
      .get(ctx.tenantId, rc.academic_year_id) as
      | {
          default_scale: number;
          show_class_average_on_report: number;
          report_header_note: string | null;
          report_footer_note: string | null;
        }
      | undefined;

    const school = this.getSchoolSettings(ctx.tenantId);

    const buffer = await renderReportCardPdf({
      school: {
        name: school.name,
        address: school.address,
        city: school.city,
        phone: school.phone,
        contactEmail: school.contactEmail,
      },
      reportCard: {
        id: rc.id,
        status: rc.status,
        academic_year_name: rc.academic_year_name,
        term_name: rc.term_name,
        class_name: rc.class_name,
        class_level: rc.class_level,
        student_code: rc.student_code,
        first_name: rc.first_name,
        last_name: rc.last_name,
        general_average: rc.general_average,
        class_average: rc.class_average,
        total_coefficients: rc.total_coefficients,
        general_appreciation: rc.general_appreciation,
        pedagogical_decision: rc.pedagogical_decision,
        observations: rc.observations,
        validated_by_name: rc.validated_by_name,
        validated_at: rc.validated_at,
        scale: rules?.default_scale || 20,
        showClassAverage: rules ? Boolean(rules.show_class_average_on_report) : true,
        headerNote: rules?.report_header_note || null,
        footerNote: rules?.report_footer_note || null,
      },
      items,
    });

    const filename = `bulletin_${rc.student_code}_${rc.term_name.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    return { buffer, filename };
  }

  getParentAttendance(
    ctx: SchoolActorContext,
    studentId: string,
    query: { academicYearId?: string }
  ) {
    const child = this.assertParentChild(ctx, studentId);
    if (!child.can_view_attendance) {
      throw new SaasError(403, 'FORBIDDEN_PERMISSION', 'Consultation des absences non autorisée.');
    }

    const where: string[] = [`ar.tenant_id = ?`, `ar.student_id = ?`];
    const params: (string | number)[] = [ctx.tenantId, studentId];
    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`ar.academic_year_id = ?`);
      params.push(query.academicYearId);
    }

    const records = this.db
      .prepare(
        `SELECT ar.id, ar.academic_year_id, ar.class_id, ar.attendance_date, ar.status, ar.reason,
                ar.justified, ar.recorded_by_name, ar.created_at, c.name AS class_name, ay.name AS academic_year_name
         FROM attendance_records ar
         JOIN classes c ON c.id = ar.class_id
         JOIN academic_years ay ON ay.id = ar.academic_year_id
         WHERE ${where.join(' AND ')}
         ORDER BY ar.attendance_date DESC
         LIMIT 200`
      )
      .all(...params) as Array<{
      id: string;
      status: 'present' | 'absent' | 'late';
      justified: number;
    }>;

    const justifications = this.db
      .prepare(
        `SELECT pj.*, c.name AS class_name, ar.status AS attendance_status
         FROM parent_justifications pj
         LEFT JOIN classes c ON c.id = pj.class_id
         LEFT JOIN attendance_records ar ON ar.id = pj.attendance_record_id
         WHERE pj.tenant_id = ? AND pj.student_id = ?
         ORDER BY pj.created_at DESC`
      )
      .all(ctx.tenantId, studentId);

    return {
      summary: {
        present: records.filter((r) => r.status === 'present').length,
        absent: records.filter((r) => r.status === 'absent').length,
        late: records.filter((r) => r.status === 'late').length,
        justified: records.filter((r) => r.status !== 'present' && r.justified === 1).length,
        unjustified: records.filter((r) => r.status !== 'present' && r.justified === 0).length,
      },
      records: records.filter((r) => r.status !== 'present'),
      justifications,
    };
  }

  submitParentJustification(
    ctx: SchoolActorContext,
    input: {
      studentId?: string;
      attendanceRecordId?: string | null;
      absenceDate?: string;
      reason?: string;
      attachmentName?: string | null;
      attachmentUrl?: string | null;
    }
  ) {
    const studentId = String(input.studentId || '').trim();
    const child = this.assertParentChild(ctx, studentId);
    if (!child.can_justify_absences) {
      throw new SaasError(403, 'FORBIDDEN_PERMISSION', 'Dépôt de justificatif non autorisé.');
    }

    const absenceDate = normalizeText(input.absenceDate, 20);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(absenceDate)) {
      throw new SaasError(400, 'INVALID_DATE', 'Date d’absence invalide (format YYYY-MM-DD requis).');
    }

    const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 2000) : '';
    if (reason.length < 3) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Veuillez préciser le motif du justificatif (3 caractères min.).');
    }

    let attendanceRecordId: string | null = input.attendanceRecordId
      ? String(input.attendanceRecordId).trim()
      : null;
    let classId: string | null = null;

    if (attendanceRecordId) {
      const att = this.db
        .prepare(
          `SELECT id, class_id, attendance_date, status FROM attendance_records
           WHERE id = ? AND tenant_id = ? AND student_id = ?`
        )
        .get(attendanceRecordId, ctx.tenantId, studentId) as
        | { id: string; class_id: string; attendance_date: string; status: string }
        | undefined;
      if (!att) {
        throw new SaasError(404, 'ATTENDANCE_NOT_FOUND', 'Enregistrement d’absence introuvable pour cet enfant.');
      }
      classId = att.class_id;
    } else {
      const enrollment = this.getChildEnrollment(ctx.tenantId, studentId);
      classId = enrollment?.class_id || null;
    }

    const attachmentName = input.attachmentName ? normalizeText(input.attachmentName, 140) : null;
    const attachmentUrl =
      typeof input.attachmentUrl === 'string' && input.attachmentUrl.trim()
        ? input.attachmentUrl.trim()
        : null;
    if (attachmentUrl && !isSafeAttachmentUrl(attachmentUrl)) {
      throw new SaasError(
        400,
        'INVALID_ATTACHMENT',
        'Pièce jointe invalide. Utilisez un lien https:// ou un fichier PDF/image valide (max 1,5 Mo).'
      );
    }

    const id = generateId('pjust');
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO parent_justifications (
            id, tenant_id, student_id, class_id, attendance_record_id, absence_date,
            submitted_by_user_id, reason, attachment_name, attachment_url,
            status, review_note, reviewed_by_user_id, reviewed_by_name, reviewed_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, NULL, ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          studentId,
          classId,
          attendanceRecordId,
          absenceDate,
          ctx.userId,
          reason,
          attachmentName,
          attachmentUrl,
          nowIso,
          nowIso
        );

      // Notifier Direction et Administration
      const staff = this.db
        .prepare(
          `SELECT user_id FROM school_users
           WHERE tenant_id = ? AND status = 'active' AND school_role IN ('direction', 'administration')`
        )
        .all(ctx.tenantId) as Array<{ user_id: string }>;

      for (const s of staff) {
        this.db
          .prepare(
            `INSERT INTO communication_notifications (
              id, tenant_id, recipient_user_id, type, title, description,
              target_page, target_sub_tab, target_id, is_read, read_at, created_at
            ) VALUES (?, ?, ?, 'parent_communication_sent', ?, ?, 'comm_parents', 'parents', ?, 0, NULL, ?)`
          )
          .run(
            generateId('cnot'),
            ctx.tenantId,
            s.user_id,
            `Justificatif d’absence soumis (${child.first_name} ${child.last_name})`,
            `${ctx.fullName} a transmis un justificatif pour le ${absenceDate}.`,
            id,
            nowIso
          );
      }

      this.db
        .prepare(
          `INSERT INTO school_audit_logs (
            id, tenant_id, actor_user_id, actor_email, actor_role, entity_type, entity_id, action, summary, created_at
          ) VALUES (?, ?, ?, ?, ?, 'parent_justification', ?, 'JUSTIFICATION_SUBMITTED', ?, ?)`
        )
        .run(
          generateId('aud'),
          ctx.tenantId,
          ctx.userId,
          ctx.email,
          ctx.schoolRole,
          id,
          `Justificatif soumis par ${ctx.fullName} pour ${child.first_name} ${child.last_name} (${absenceDate})`,
          nowIso
        );
    });

    return this.db.prepare(`SELECT * FROM parent_justifications WHERE id = ?`).get(id);
  }

  getParentHomework(
    ctx: SchoolActorContext,
    studentId: string,
    query: { academicYearId?: string; subjectId?: string }
  ) {
    this.assertParentChild(ctx, studentId);
    const enrollment = this.getChildEnrollment(ctx.tenantId, studentId, query.academicYearId);
    if (!enrollment) {
      return { className: null, items: [] };
    }

    const where: string[] = [
      `h.tenant_id = ?`,
      `h.class_id = ?`,
      `h.status = 'published'`,
      `h.parent_visible_ready = 1`,
    ];
    const params: (string | number)[] = [ctx.tenantId, enrollment.class_id];

    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`h.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query.subjectId && query.subjectId !== 'all') {
      where.push(`h.subject_id = ?`);
      params.push(query.subjectId);
    }

    const rows = this.db
      .prepare(
        `SELECT h.id, h.title, h.description, h.published_at, h.due_date, h.subject_id,
                sub.name AS subject_name, sub.code AS subject_code,
                (t.first_name || ' ' || t.last_name) AS teacher_name,
                c.name AS class_name
         FROM homework h
         JOIN subjects sub ON sub.id = h.subject_id
         JOIN classes c ON c.id = h.class_id
         LEFT JOIN teachers t ON t.id = h.teacher_id
         WHERE ${where.join(' AND ')}
         ORDER BY h.due_date ASC`
      )
      .all(...params) as Array<Record<string, unknown> & { id: string }>;

    const hwIds = rows.map((r) => r.id);
    const attMap = new Map<string, Array<{ id: string; homework_id: string; file_name: string; file_url: string }>>();
    if (hwIds.length > 0) {
      const atts = this.db
        .prepare(
          `SELECT id, homework_id, file_name, file_url, file_type
           FROM homework_attachments
           WHERE tenant_id = ? AND homework_id IN (${hwIds.map(() => '?').join(',')})`
        )
        .all(ctx.tenantId, ...hwIds) as Array<{
        id: string;
        homework_id: string;
        file_name: string;
        file_url: string;
      }>;
      for (const a of atts) {
        const list = attMap.get(a.homework_id) || [];
        list.push(a);
        attMap.set(a.homework_id, list);
      }
    }

    return {
      className: enrollment.class_name,
      items: rows.map((r) => ({
        ...r,
        attachments: attMap.get(r.id) || [],
      })),
    };
  }

  getParentTimetable(
    ctx: SchoolActorContext,
    studentId: string,
    query: { academicYearId?: string }
  ) {
    this.assertParentChild(ctx, studentId);
    const enrollment = this.getChildEnrollment(ctx.tenantId, studentId, query.academicYearId);
    if (!enrollment) {
      return {
        className: null,
        timetable: null,
        sessions: [],
        message: 'Aucune inscription active trouvée pour cet élève.',
      };
    }

    const timetable = this.db
      .prepare(
        `SELECT id, title, status, academic_year_id, class_id, updated_at
         FROM timetables
         WHERE tenant_id = ? AND academic_year_id = ? AND class_id = ? AND status = 'published'`
      )
      .get(ctx.tenantId, enrollment.academic_year_id, enrollment.class_id) as
      | { id: string; title: string; status: string; updated_at: string }
      | undefined;

    if (!timetable) {
      return {
        className: enrollment.class_name,
        academicYearName: enrollment.academic_year_name,
        timetable: null,
        sessions: [],
        message: 'L’emploi du temps de cette classe n’a pas encore été publié par l’établissement.',
      };
    }

    const sessions = this.db
      .prepare(
        `SELECT ts.id, ts.day_of_week, ts.start_time, ts.end_time, ts.room, ts.notes,
                sub.name AS subject_name, sub.code AS subject_code,
                (t.first_name || ' ' || t.last_name) AS teacher_name
         FROM timetable_sessions ts
         JOIN subjects sub ON sub.id = ts.subject_id
         LEFT JOIN teachers t ON t.id = ts.teacher_id
         WHERE ts.tenant_id = ? AND ts.timetable_id = ?
         ORDER BY ts.day_of_week ASC, ts.start_time ASC`
      )
      .all(ctx.tenantId, timetable.id);

    return {
      className: enrollment.class_name,
      academicYearName: enrollment.academic_year_name,
      timetable,
      sessions,
      message: null,
    };
  }

  getParentFinance(
    ctx: SchoolActorContext,
    studentId: string,
    query: { academicYearId?: string }
  ) {
    const child = this.assertParentChild(ctx, studentId);
    if (!child.can_view_finance) {
      throw new SaasError(403, 'FORBIDDEN_PERMISSION', 'Consultation financière non autorisée.');
    }

    const where: string[] = [`sc.tenant_id = ?`, `sc.student_id = ?`, `sc.status != 'cancelled'`];
    const params: (string | number)[] = [ctx.tenantId, studentId];
    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`sc.academic_year_id = ?`);
      params.push(query.academicYearId);
    }

    const charges = this.db
      .prepare(
        `SELECT sc.id, sc.academic_year_id, sc.label, sc.due_date, sc.base_amount,
                sc.discount_amount, sc.net_amount, sc.paid_amount, sc.status, sc.notes,
                ay.name AS academic_year_name, ft.category AS fee_category
         FROM student_charges sc
         JOIN academic_years ay ON ay.id = sc.academic_year_id
         LEFT JOIN fee_types ft ON ft.id = sc.fee_type_id
         WHERE ${where.join(' AND ')}
         ORDER BY sc.due_date ASC`
      )
      .all(...params) as Array<{
      net_amount: number;
      paid_amount: number;
      status: string;
    }>;

    const payWhere: string[] = [`sp.tenant_id = ?`, `sp.student_id = ?`];
    const payParams: (string | number)[] = [ctx.tenantId, studentId];
    if (query.academicYearId && query.academicYearId !== 'all') {
      payWhere.push(`sc.academic_year_id = ?`);
      payParams.push(query.academicYearId);
    }

    const payments = this.db
      .prepare(
        `SELECT sp.id, sp.charge_id, sp.amount, sp.payment_method, sp.payment_date, sp.reference,
                sp.recorded_by_name, sp.created_at,
                sr.receipt_number, sr.issued_at, sr.issued_by_name,
                sc.label AS charge_label, ay.name AS academic_year_name
         FROM school_payments sp
         JOIN student_charges sc ON sc.id = sp.charge_id
         JOIN academic_years ay ON ay.id = sc.academic_year_id
         LEFT JOIN school_receipts sr ON sr.payment_id = sp.id
         WHERE ${payWhere.join(' AND ')}
         ORDER BY sp.payment_date DESC, sp.created_at DESC`
      )
      .all(...payParams);

    const totalBilled = charges.reduce((s, c) => s + Number(c.net_amount || 0), 0);
    const totalPaid = charges.reduce((s, c) => s + Number(c.paid_amount || 0), 0);
    const remainingAmount = Math.max(0, Math.round((totalBilled - totalPaid) * 100) / 100);
    const school = this.getSchoolSettings(ctx.tenantId);

    return {
      currency: school.currency,
      school,
      totals: {
        totalBilled: Math.round(totalBilled * 100) / 100,
        totalPaid: Math.round(totalPaid * 100) / 100,
        remainingAmount,
        openChargesCount: charges.filter((c) => c.status === 'unpaid' || c.status === 'partial').length,
      },
      charges,
      payments,
    };
  }

  getParentReceiptDetail(ctx: SchoolActorContext, paymentId: string) {
    const row = this.db
      .prepare(
        `SELECT sp.*, sr.receipt_number, sr.issued_at, sr.issued_by_name,
                sc.label AS charge_label, sc.net_amount, sc.paid_amount,
                s.student_code, s.first_name, s.last_name,
                ay.name AS academic_year_name
         FROM school_payments sp
         JOIN school_receipts sr ON sr.payment_id = sp.id
         JOIN student_charges sc ON sc.id = sp.charge_id
         JOIN students s ON s.id = sp.student_id
         JOIN academic_years ay ON ay.id = sc.academic_year_id
         WHERE sp.id = ? AND sp.tenant_id = ?`
      )
      .get(paymentId, ctx.tenantId) as { student_id: string } | undefined;

    if (!row) {
      throw new SaasError(404, 'RECEIPT_NOT_FOUND', 'Reçu introuvable.');
    }

    const child = this.assertParentChild(ctx, row.student_id);
    if (!child.can_view_finance) {
      throw new SaasError(403, 'FORBIDDEN_PERMISSION', 'Consultation financière non autorisée.');
    }

    return {
      receipt: row,
      school: this.getSchoolSettings(ctx.tenantId),
    };
  }

  // =========================================================================
  // 2. PORTAIL ENSEIGNANTS
  // =========================================================================

  private getTeacherScopedClassList(tenantId: string, teacherId: string | null, academicYearId?: string) {
    if (!teacherId) return [];

    const yearClause = academicYearId && academicYearId !== 'all' ? ` AND c.academic_year_id = ?` : '';
    const yearParams = academicYearId && academicYearId !== 'all' ? [academicYearId] : [];

    const classes = this.db
      .prepare(
        `SELECT DISTINCT c.id, c.name, c.level, c.section_group, c.max_capacity,
                c.homeroom_teacher_id, c.academic_year_id, c.status,
                ay.name AS academic_year_name, ay.status AS academic_year_status,
                (SELECT COUNT(*) FROM enrollments e
                 WHERE e.tenant_id = c.tenant_id AND e.class_id = c.id AND e.status = 'confirmee') AS enrolled_count
         FROM classes c
         JOIN academic_years ay ON ay.id = c.academic_year_id
         WHERE c.tenant_id = ? AND c.status = 'active' ${yearClause}
           AND (
             c.homeroom_teacher_id = ?
             OR EXISTS (SELECT 1 FROM class_assignments ca WHERE ca.tenant_id = c.tenant_id AND ca.class_id = c.id AND ca.teacher_id = ?)
             OR EXISTS (SELECT 1 FROM subject_assignments sa WHERE sa.tenant_id = c.tenant_id AND sa.class_id = c.id AND sa.teacher_id = ?)
           )
         ORDER BY ay.start_date DESC, c.level ASC, c.name ASC`
      )
      .all(tenantId, ...yearParams, teacherId, teacherId, teacherId) as Array<{
      id: string;
      name: string;
      level: string;
      section_group: string | null;
      max_capacity: number;
      homeroom_teacher_id: string | null;
      academic_year_id: string;
      status: string;
      academic_year_name: string;
      academic_year_status: string;
      enrolled_count: number;
    }>;

    const todayIso = new Date().toISOString().slice(0, 10);

    return classes.map((cls) => {
      const subjects = this.db
        .prepare(
          `SELECT DISTINCT sub.id, sub.code, sub.name,
                  COALESCE(sa.coefficient, sub.coefficient, 1.0) AS coefficient
           FROM subjects sub
           LEFT JOIN subject_assignments sa
             ON sa.tenant_id = sub.tenant_id AND sa.subject_id = sub.id AND sa.class_id = ? AND sa.teacher_id = ?
           LEFT JOIN class_assignments ca
             ON ca.tenant_id = sub.tenant_id AND ca.subject_id = sub.id AND ca.class_id = ? AND ca.teacher_id = ?
           WHERE sub.tenant_id = ? AND (sa.id IS NOT NULL OR ca.id IS NOT NULL)
           ORDER BY sub.name ASC`
        )
        .all(cls.id, teacherId, cls.id, teacherId, tenantId) as Array<{
        id: string;
        code: string;
        name: string;
        coefficient: number;
      }>;

      const todayAbsencesRow = this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM attendance_records
           WHERE tenant_id = ? AND class_id = ? AND attendance_date = ? AND status IN ('absent', 'late')`
        )
        .get(tenantId, cls.id, todayIso) as { c: number };

      const assessmentsRow = this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM assessments
           WHERE tenant_id = ? AND class_id = ?`
        )
        .get(tenantId, cls.id) as { c: number };

      return {
        ...cls,
        is_homeroom: cls.homeroom_teacher_id === teacherId,
        subjects,
        today_absences_count: todayAbsencesRow.c,
        assessments_count: assessmentsRow.c,
      };
    });
  }

  getTeacherDashboard(ctx: SchoolActorContext, academicYearId?: string) {
    const school = this.getSchoolSettings(ctx.tenantId);
    const assignedClasses = this.getTeacherScopedClassList(ctx.tenantId, ctx.teacherId, academicYearId);
    const classIds = assignedClasses.map((c) => c.id);

    if (classIds.length === 0) {
      return {
        school,
        teacherId: ctx.teacherId,
        kpis: {
          classesCount: 0,
          studentsCount: 0,
          todaySessionsCount: 0,
          weeklySessionsCount: 0,
          pendingGradesAssessmentsCount: 0,
          publishedHomeworkCount: 0,
          unreadMessagesCount: this.getUnreadMessagesCountForUser(ctx),
          unreadNotificationsCount: this.getUnreadNotificationsCountForUser(ctx),
        },
        classes: [],
        todaySessions: [],
        upcomingAssessments: [],
        recentHomework: [],
        announcements: [],
      };
    }

    const ph = classIds.map(() => '?').join(',');
    const uniqueStudentsRow = this.db
      .prepare(
        `SELECT COUNT(DISTINCT student_id) AS c FROM enrollments
         WHERE tenant_id = ? AND status = 'confirmee' AND class_id IN (${ph})`
      )
      .get(ctx.tenantId, ...classIds) as { c: number };

    const weekday = getIsoWeekdayToday();
    const todaySessions = ctx.teacherId
      ? this.db
          .prepare(
            `SELECT ts.id, ts.day_of_week, ts.start_time, ts.end_time, ts.room,
                    c.name AS class_name, sub.name AS subject_name, tt.status AS timetable_status
             FROM timetable_sessions ts
             JOIN timetables tt ON tt.id = ts.timetable_id
             JOIN classes c ON c.id = ts.class_id
             JOIN subjects sub ON sub.id = ts.subject_id
             WHERE ts.tenant_id = ? AND ts.teacher_id = ? AND ts.day_of_week = ? AND tt.status != 'archived'
             ORDER BY ts.start_time ASC`
          )
          .all(ctx.tenantId, ctx.teacherId, weekday)
      : [];

    const weeklySessionsRow = ctx.teacherId
      ? (this.db
          .prepare(
            `SELECT COUNT(*) AS c
             FROM timetable_sessions ts
             JOIN timetables tt ON tt.id = ts.timetable_id
             WHERE ts.tenant_id = ? AND ts.teacher_id = ? AND tt.status != 'archived'`
          )
          .get(ctx.tenantId, ctx.teacherId) as { c: number })
      : { c: 0 };

    const upcomingAssessments = this.db
      .prepare(
        `SELECT a.id, a.title, a.assessment_date, a.status, a.max_scale,
                c.name AS class_name, sub.name AS subject_name, trm.name AS term_name,
                (SELECT COUNT(*) FROM grades g WHERE g.tenant_id = a.tenant_id AND g.assessment_id = a.id) AS entered_count,
                (SELECT COUNT(*) FROM enrollments e WHERE e.tenant_id = a.tenant_id AND e.class_id = a.class_id AND e.status = 'confirmee') AS expected_count
         FROM assessments a
         JOIN classes c ON c.id = a.class_id
         JOIN subjects sub ON sub.id = a.subject_id
         JOIN terms trm ON trm.id = a.term_id
         WHERE a.tenant_id = ? AND a.class_id IN (${ph})
         ORDER BY a.assessment_date DESC LIMIT 8`
      )
      .all(ctx.tenantId, ...classIds) as Array<{
      id: string;
      status: string;
      entered_count: number;
      expected_count: number;
    }>;

    const pendingGradesCount = upcomingAssessments.filter(
      (a) => a.status !== 'validee' && a.entered_count < a.expected_count
    ).length;

    const recentHomework = this.db
      .prepare(
        `SELECT h.id, h.title, h.due_date, h.status, c.name AS class_name, sub.name AS subject_name
         FROM homework h
         JOIN classes c ON c.id = h.class_id
         JOIN subjects sub ON sub.id = h.subject_id
         WHERE h.tenant_id = ? AND h.class_id IN (${ph})
         ORDER BY h.due_date ASC LIMIT 6`
      )
      .all(ctx.tenantId, ...classIds) as Array<{ status: string }>;

    const publishedHomeworkRow = this.db
      .prepare(
        `SELECT COUNT(*) AS c FROM homework
         WHERE tenant_id = ? AND class_id IN (${ph}) AND status = 'published'`
      )
      .get(ctx.tenantId, ...classIds) as { c: number };

    const todayIso = new Date().toISOString().slice(0, 10);
    const announcements = this.db
      .prepare(
        `SELECT a.id, a.title, a.category, a.published_at, a.author_name
         FROM announcements a
         WHERE a.tenant_id = ? AND a.status = 'publiee'
           AND (a.expires_at IS NULL OR a.expires_at >= ?)
           AND EXISTS (
             SELECT 1 FROM announcement_recipients ar
             WHERE ar.tenant_id = a.tenant_id AND ar.announcement_id = a.id
               AND (
                 ar.target_type IN ('all', 'teachers', 'group')
                 OR (ar.target_type = 'class' AND ar.target_value IN (${ph}))
               )
           )
         ORDER BY COALESCE(a.published_at, a.created_at) DESC
         LIMIT 4`
      )
      .all(ctx.tenantId, todayIso, ...classIds);

    return {
      school,
      teacherId: ctx.teacherId,
      kpis: {
        classesCount: assignedClasses.length,
        studentsCount: uniqueStudentsRow.c,
        todaySessionsCount: todaySessions.length,
        weeklySessionsCount: weeklySessionsRow.c,
        pendingGradesAssessmentsCount: pendingGradesCount,
        publishedHomeworkCount: publishedHomeworkRow.c,
        unreadMessagesCount: this.getUnreadMessagesCountForUser(ctx),
        unreadNotificationsCount: this.getUnreadNotificationsCountForUser(ctx),
      },
      classes: assignedClasses,
      todaySessions,
      upcomingAssessments,
      recentHomework,
      announcements,
    };
  }

  getTeacherClasses(ctx: SchoolActorContext, academicYearId?: string) {
    return {
      items: this.getTeacherScopedClassList(ctx.tenantId, ctx.teacherId, academicYearId),
    };
  }

  getTeacherClassRoster(ctx: SchoolActorContext, classId: string) {
    const classes = this.getTeacherScopedClassList(ctx.tenantId, ctx.teacherId);
    const targetClass = classes.find((c) => c.id === classId);
    if (!targetClass) {
      throw new SaasError(
        403,
        'FORBIDDEN_CLASS_SCOPE',
        'Vous ne pouvez consulter que les classes qui vous sont affectées.'
      );
    }

    const students = this.db
      .prepare(
        `SELECT st.id, st.student_code, st.first_name, st.last_name, st.gender, st.status,
                e.status AS enrollment_status,
                (SELECT g.full_name FROM guardians g WHERE g.tenant_id = st.tenant_id AND g.student_id = st.id ORDER BY g.is_primary DESC LIMIT 1) AS primary_guardian_name,
                (SELECT g.phone FROM guardians g WHERE g.tenant_id = st.tenant_id AND g.student_id = st.id ORDER BY g.is_primary DESC LIMIT 1) AS primary_guardian_phone,
                (SELECT g.email FROM guardians g WHERE g.tenant_id = st.tenant_id AND g.student_id = st.id ORDER BY g.is_primary DESC LIMIT 1) AS primary_guardian_email,
                (SELECT COUNT(*) FROM attendance_records ar WHERE ar.tenant_id = st.tenant_id AND ar.class_id = e.class_id AND ar.student_id = st.id AND ar.status = 'absent') AS absences_count,
                (SELECT COUNT(*) FROM attendance_records ar WHERE ar.tenant_id = st.tenant_id AND ar.class_id = e.class_id AND ar.student_id = st.id AND ar.status = 'late') AS lates_count
         FROM enrollments e
         JOIN students st ON st.id = e.student_id
         WHERE e.tenant_id = ? AND e.class_id = ? AND e.status != 'annulee'
         ORDER BY st.last_name ASC, st.first_name ASC`
      )
      .all(ctx.tenantId, classId);

    return {
      classInfo: targetClass,
      students,
    };
  }

  getTeacherProfile(ctx: SchoolActorContext) {
    const teacher = ctx.teacherId
      ? (this.db
          .prepare(
            `SELECT id, employee_code, first_name, last_name, email, phone, specialty, levels_json, status
             FROM teachers WHERE id = ? AND tenant_id = ?`
          )
          .get(ctx.teacherId, ctx.tenantId) as
          | {
              id: string;
              employee_code: string;
              first_name: string;
              last_name: string;
              email: string;
              phone: string | null;
              specialty: string;
              levels_json: string;
              status: string;
            }
          | undefined)
      : undefined;

    const classes = this.getTeacherScopedClassList(ctx.tenantId, ctx.teacherId);

    return {
      user: {
        id: ctx.userId,
        fullName: ctx.fullName,
        email: ctx.email,
        schoolRole: ctx.schoolRole,
      },
      school: this.getSchoolSettings(ctx.tenantId),
      teacher: teacher
        ? {
            ...teacher,
            levels: JSON.parse(teacher.levels_json || '[]') as string[],
          }
        : null,
      classes,
    };
  }
}
