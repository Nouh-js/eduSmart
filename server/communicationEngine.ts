import type { DatabaseSync } from 'node:sqlite';
import { generateId, isValidEmail, normalizeText } from './crypto.ts';
import type { TransactionalEmailService } from './emailService.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import type { SchoolActorContext, SchoolRole } from './schoolEngine.ts';

export type AnnouncementCategory =
  | 'reunion'
  | 'vacances'
  | 'horaires'
  | 'sortie'
  | 'examens'
  | 'evenement'
  | 'administration'
  | 'general';

export type AnnouncementStatus = 'brouillon' | 'programmee' | 'publiee' | 'archivee';
export type AnnouncementTargetType = 'all' | 'level' | 'class' | 'teachers' | 'parents' | 'group';

export type ParentCommType =
  | 'absence'
  | 'retard'
  | 'reunion'
  | 'evenement'
  | 'devoir'
  | 'info_pedagogique'
  | 'info_administrative'
  | 'rappel_paiement';

export type ParentCommChannel = 'portail_parents' | 'email' | 'sms';
export type ParentCommStatus = 'brouillon' | 'en_attente' | 'envoye' | 'echec';

const ALLOWED_CATEGORIES: AnnouncementCategory[] = [
  'reunion',
  'vacances',
  'horaires',
  'sortie',
  'examens',
  'evenement',
  'administration',
  'general',
];

const ALLOWED_TARGET_TYPES: AnnouncementTargetType[] = [
  'all',
  'level',
  'class',
  'teachers',
  'parents',
  'group',
];

const ALLOWED_PARENT_TYPES: ParentCommType[] = [
  'absence',
  'retard',
  'reunion',
  'evenement',
  'devoir',
  'info_pedagogique',
  'info_administrative',
  'rappel_paiement',
];

const ALLOWED_PARENT_CHANNELS: ParentCommChannel[] = ['portail_parents', 'email', 'sms'];

export const PARENT_COMMUNICATION_TEMPLATES = [
  {
    code: 'absence',
    label: 'Modèle 1 — Absence',
    type: 'absence' as ParentCommType,
    subject: 'Information concernant une absence',
    message:
      'Bonjour {{guardian_name}},\n\nNous vous informons que votre enfant {{student_name}} ({{class_name}}) a été enregistré(e) absent(e){{context_detail}}.\n\nMerci de bien vouloir transmettre un justificatif auprès de la vie scolaire ou de l’administration.\n\nCordialement,\nLa Direction — {{school_name}}',
  },
  {
    code: 'reunion',
    label: 'Modèle 2 — Réunion',
    type: 'reunion' as ParentCommType,
    subject: 'Invitation à une réunion',
    message:
      'Bonjour {{guardian_name}},\n\nVous êtes convié(e) à une réunion concernant la scolarité de {{student_name}} ({{class_name}}){{context_detail}}.\n\nNous comptons sur votre présence.\n\nCordialement,\nL’équipe pédagogique — {{school_name}}',
  },
  {
    code: 'rappel_paiement',
    label: 'Modèle 3 — Rappel de paiement',
    type: 'rappel_paiement' as ParentCommType,
    subject: 'Rappel des frais de scolarité',
    message:
      'Bonjour {{guardian_name}},\n\nSauf erreur ou règlement récent de votre part, une échéance de frais de scolarité concernant {{student_name}} ({{class_name}}) reste en attente{{context_detail}}.\n\nNous vous invitons à contacter le service administratif pour régularisation.\n\nCordialement,\nL’administration — {{school_name}}',
  },
];

function isSafeAttachmentUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2_000_000) return false;
  return (
    /^https?:\/\/.+/i.test(trimmed) ||
    /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  );
}

export class CommunicationEngine {
  private db: DatabaseSync;
  private saasEngine: SaasEngine;
  private emailService: TransactionalEmailService;

  constructor(db: DatabaseSync, saasEngine: SaasEngine, emailService: TransactionalEmailService) {
    this.db = db;
    this.saasEngine = saasEngine;
    this.emailService = emailService;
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
    const base = this.saasEngine.requireSchoolFeature(session, 'communication_module');

    const schoolRole = (base.user.schoolRole || 'direction') as SchoolRole;
    if (schoolRole === 'eleve') {
      throw new SaasError(
        403,
        'PORTAL_NOT_ENABLED',
        'L’espace dédié Élèves sera activé prochainement.'
      );
    }

    if (allowedRoles && !allowedRoles.includes(schoolRole)) {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'Votre rôle ne permet pas d’effectuer cette opération de communication.'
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

  private getTeacherScopedLevels(tenantId: string, teacherId: string | null): Set<string> {
    const classIds = Array.from(this.getTeacherScopedClassIds(tenantId, teacherId));
    if (classIds.length === 0) return new Set();
    const rows = this.db
      .prepare(
        `SELECT DISTINCT level FROM classes WHERE tenant_id = ? AND id IN (${classIds.map(() => '?').join(',')})`
      )
      .all(tenantId, ...classIds) as Array<{ level: string }>;
    return new Set(rows.map((r) => r.level));
  }

  private getParentScopedChildren(tenantId: string, userId: string): Array<{
    student_id: string;
    guardian_id: string | null;
    class_id: string | null;
    class_level: string | null;
    class_name: string | null;
  }> {
    return this.db
      .prepare(
        `SELECT psl.student_id, psl.guardian_id,
                (SELECT e.class_id FROM enrollments e
                 WHERE e.tenant_id = psl.tenant_id AND e.student_id = psl.student_id AND e.status != 'annulee'
                 ORDER BY e.updated_at DESC LIMIT 1) AS class_id,
                (SELECT c.level FROM enrollments e
                 JOIN classes c ON c.id = e.class_id
                 WHERE e.tenant_id = psl.tenant_id AND e.student_id = psl.student_id AND e.status != 'annulee'
                 ORDER BY e.updated_at DESC LIMIT 1) AS class_level,
                (SELECT c.name FROM enrollments e
                 JOIN classes c ON c.id = e.class_id
                 WHERE e.tenant_id = psl.tenant_id AND e.student_id = psl.student_id AND e.status != 'annulee'
                 ORDER BY e.updated_at DESC LIMIT 1) AS class_name
         FROM parent_student_links psl
         JOIN students s ON s.id = psl.student_id AND s.tenant_id = psl.tenant_id
         WHERE psl.tenant_id = ? AND psl.user_id = ?`
      )
      .all(tenantId, userId) as Array<{
      student_id: string;
      guardian_id: string | null;
      class_id: string | null;
      class_level: string | null;
      class_name: string | null;
    }>;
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

  private getLinkedParentUserIdsForStudent(
    tenantId: string,
    studentId: string,
    guardianId?: string | null
  ): string[] {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT psl.user_id
         FROM parent_student_links psl
         JOIN school_users su ON su.tenant_id = psl.tenant_id AND su.user_id = psl.user_id
         WHERE psl.tenant_id = ? AND psl.student_id = ? AND su.status = 'active'
           AND (? IS NULL OR psl.guardian_id IS NULL OR psl.guardian_id = ?)`
      )
      .all(tenantId, studentId, guardianId || null, guardianId || null) as Array<{ user_id: string }>;
    return rows.map((r) => r.user_id);
  }

  private getTeacherIdsForClasses(tenantId: string, classIds: string[]): string[] {
    if (classIds.length === 0) return [];
    const ph = classIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT DISTINCT homeroom_teacher_id AS teacher_id FROM classes WHERE tenant_id = ? AND id IN (${ph}) AND homeroom_teacher_id IS NOT NULL
         UNION
         SELECT DISTINCT teacher_id FROM class_assignments WHERE tenant_id = ? AND class_id IN (${ph})
         UNION
         SELECT DISTINCT teacher_id FROM subject_assignments WHERE tenant_id = ? AND class_id IN (${ph})`
      )
      .all(tenantId, ...classIds, tenantId, ...classIds, tenantId, ...classIds) as Array<{
      teacher_id: string;
    }>;
    return rows.map((r) => r.teacher_id).filter(Boolean);
  }

  private recordAudit(
    ctx: SchoolActorContext,
    entityType: string,
    entityId: string,
    action: string,
    summary: string
  ): void {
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
        new Date().toISOString()
      );
  }

  private createNotification(input: {
    tenantId: string;
    recipientUserId: string;
    type:
      | 'announcement_published'
      | 'message_received'
      | 'message_reply'
      | 'parent_communication_sent'
      | 'parent_communication_failed';
    title: string;
    description: string;
    targetPage: 'comm_announcements' | 'comm_messages' | 'comm_parents';
    targetSubTab: 'announcements' | 'messages' | 'parents';
    targetId?: string | null;
  }): void {
    this.db
      .prepare(
        `INSERT INTO communication_notifications (
          id, tenant_id, recipient_user_id, type, title, description,
          target_page, target_sub_tab, target_id, is_read, read_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`
      )
      .run(
        generateId('cnot'),
        input.tenantId,
        input.recipientUserId,
        input.type,
        input.title,
        input.description,
        input.targetPage,
        input.targetSubTab,
        input.targetId || null,
        new Date().toISOString()
      );
  }

  private notifyAnnouncementRecipients(
    tenantId: string,
    announcementId: string,
    title: string,
    authorUserId: string,
    recipients: Array<{ target_type: string; target_value: string | null }>
  ): void {
    const activeUsers = this.db
      .prepare(
        `SELECT user_id, school_role, teacher_id
         FROM school_users
         WHERE tenant_id = ? AND status = 'active' AND user_id != ?`
      )
      .all(tenantId, authorUserId) as Array<{
      user_id: string;
      school_role: SchoolRole;
      teacher_id: string | null;
    }>;

    for (const user of activeUsers) {
      if (user.school_role === 'eleve') continue;
      let matched = user.school_role === 'direction' || user.school_role === 'administration';
      if (!matched && user.school_role === 'enseignant') {
        const teacherClassIds = this.getTeacherScopedClassIds(tenantId, user.teacher_id);
        const teacherLevels = this.getTeacherScopedLevels(tenantId, user.teacher_id);
        matched = recipients.some((r) => {
          if (r.target_type === 'all' || r.target_type === 'teachers') return true;
          if (r.target_type === 'class' && r.target_value) return teacherClassIds.has(r.target_value);
          if (r.target_type === 'level' && r.target_value) return teacherLevels.has(r.target_value);
          if (r.target_type === 'group') return true;
          return false;
        });
      } else if (!matched && user.school_role === 'parent') {
        const children = this.getParentScopedChildren(tenantId, user.user_id);
        const parentClassIds = new Set(
          children.map((c) => c.class_id).filter((v): v is string => Boolean(v))
        );
        const parentLevels = new Set(
          children.map((c) => c.class_level).filter((v): v is string => Boolean(v))
        );
        matched = recipients.some((r) => {
          if (r.target_type === 'all' || r.target_type === 'parents' || r.target_type === 'group') {
            return true;
          }
          if (r.target_type === 'class' && r.target_value) return parentClassIds.has(r.target_value);
          if (r.target_type === 'level' && r.target_value) return parentLevels.has(r.target_value);
          return false;
        });
      }
      if (matched) {
        this.createNotification({
          tenantId,
          recipientUserId: user.user_id,
          type: 'announcement_published',
          title: `Nouvelle annonce : ${title}`,
          description: 'Une information officielle vient d’être publiée dans l’établissement.',
          targetPage: 'comm_announcements',
          targetSubTab: 'announcements',
          targetId: announcementId,
        });
      }
    }
  }

  private syncScheduledAnnouncements(tenantId: string): void {
    const nowIso = new Date().toISOString();
    const dueRows = this.db
      .prepare(
        `SELECT id, title, author_user_id
         FROM announcements
         WHERE tenant_id = ? AND status = 'programmee' AND publish_at IS NOT NULL AND publish_at <= ?`
      )
      .all(tenantId, nowIso) as Array<{
      id: string;
      title: string;
      author_user_id: string;
    }>;

    if (dueRows.length === 0) return;

    this.runInTransaction(() => {
      for (const row of dueRows) {
        const updated = this.db
          .prepare(
            `UPDATE announcements
             SET status = 'publiee', published_at = COALESCE(published_at, ?), updated_at = ?
             WHERE id = ? AND tenant_id = ? AND status = 'programmee'`
          )
          .run(nowIso, nowIso, row.id, tenantId);
        if (Number(updated.changes) > 0) {
          const recipients = this.db
            .prepare(
              `SELECT target_type, target_value FROM announcement_recipients WHERE tenant_id = ? AND announcement_id = ?`
            )
            .all(tenantId, row.id) as Array<{ target_type: string; target_value: string | null }>;
          this.notifyAnnouncementRecipients(
            tenantId,
            row.id,
            row.title,
            row.author_user_id,
            recipients
          );
        }
      }
    });
  }

  // =========================================================================
  // 0. RÉPERTOIRE AUTORISÉ & CONTEXTE ÉLÈVE
  // =========================================================================

  getDirectory(ctx: SchoolActorContext) {
    if (ctx.schoolRole === 'parent') {
      const children = this.getParentScopedChildren(ctx.tenantId, ctx.userId);
      const childClassIds = Array.from(
        new Set(children.map((c) => c.class_id).filter((v): v is string => Boolean(v)))
      );
      const allowedTeacherIds = new Set(this.getTeacherIdsForClasses(ctx.tenantId, childClassIds));

      const staffUsers = this.db
        .prepare(
          `SELECT user_id, full_name, email, school_role, teacher_id
           FROM school_users
           WHERE tenant_id = ? AND status = 'active' AND school_role IN ('direction', 'administration', 'enseignant')
           ORDER BY school_role ASC, full_name ASC`
        )
        .all(ctx.tenantId) as Array<{
        user_id: string;
        full_name: string;
        email: string;
        school_role: SchoolRole;
        teacher_id: string | null;
      }>;

      const filteredUsers = staffUsers.filter((u) => {
        if (u.user_id === ctx.userId) return false;
        if (u.school_role === 'direction' || u.school_role === 'administration') return true;
        return Boolean(u.teacher_id && allowedTeacherIds.has(u.teacher_id));
      });

      const childIds = children.map((c) => c.student_id);
      const studentsRows =
        childIds.length > 0
          ? (this.db
              .prepare(
                `SELECT s.id, s.student_code, s.first_name, s.last_name
                 FROM students s
                 WHERE s.tenant_id = ? AND s.id IN (${childIds.map(() => '?').join(',')})
                 ORDER BY s.last_name ASC, s.first_name ASC`
              )
              .all(ctx.tenantId, ...childIds) as Array<{
              id: string;
              student_code: string;
              first_name: string;
              last_name: string;
            }>)
          : [];
      const childMetaMap = new Map(children.map((c) => [c.student_id, c]));

      return {
        users: filteredUsers,
        classes: [],
        levels: [],
        studentsWithGuardians: studentsRows.map((st) => ({
          ...st,
          class_id: childMetaMap.get(st.id)?.class_id || null,
          class_name: childMetaMap.get(st.id)?.class_name || null,
          academic_year_id: null,
          guardians: [],
        })),
        capabilities: {
          emailConfigured: this.emailService.hasRealTransport(),
          smsConfigured: false,
        },
      };
    }

    const users = this.db
      .prepare(
        `SELECT user_id, full_name, email, school_role, teacher_id
         FROM school_users
         WHERE tenant_id = ? AND status = 'active' AND school_role IN ('direction', 'administration', 'enseignant')
         ORDER BY school_role ASC, full_name ASC`
      )
      .all(ctx.tenantId) as Array<{
      user_id: string;
      full_name: string;
      email: string;
      school_role: SchoolRole;
      teacher_id: string | null;
    }>;

    let classQuery = `SELECT c.id, c.name, c.level, ay.name AS academic_year_name
                      FROM classes c
                      JOIN academic_years ay ON ay.id = c.academic_year_id
                      WHERE c.tenant_id = ? AND c.status = 'active'`;
    const classParams: (string | number)[] = [ctx.tenantId];
    if (ctx.schoolRole === 'enseignant') {
      const assigned = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
      if (assigned.length === 0) {
        return {
          users: users.filter((u) => u.user_id !== ctx.userId),
          classes: [],
          levels: [],
          studentsWithGuardians: [],
          capabilities: {
            emailConfigured: this.emailService.hasRealTransport(),
            smsConfigured: false,
          },
        };
      }
      classQuery += ` AND c.id IN (${assigned.map(() => '?').join(',')})`;
      classParams.push(...assigned);
    }
    classQuery += ` ORDER BY c.level ASC, c.name ASC`;

    const classes = this.db.prepare(classQuery).all(...classParams) as Array<{
      id: string;
      name: string;
      level: string;
      academic_year_name: string;
    }>;

    const levels = Array.from(new Set(classes.map((c) => c.level)));

    let studentWhere = `s.tenant_id = ? AND s.status = 'active'`;
    const studentParams: (string | number)[] = [ctx.tenantId];
    if (ctx.schoolRole === 'enseignant') {
      const assigned = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
      studentWhere += ` AND EXISTS (
        SELECT 1 FROM enrollments e_sc
        WHERE e_sc.tenant_id = s.tenant_id AND e_sc.student_id = s.id
          AND e_sc.status != 'annulee' AND e_sc.class_id IN (${assigned.map(() => '?').join(',')})
      )`;
      studentParams.push(...assigned);
    }

    const students = this.db
      .prepare(
        `SELECT s.id, s.student_code, s.first_name, s.last_name,
                (SELECT e2.class_id FROM enrollments e2 WHERE e2.tenant_id = s.tenant_id AND e2.student_id = s.id AND e2.status != 'annulee' ORDER BY e2.updated_at DESC LIMIT 1) AS class_id,
                (SELECT c.name FROM enrollments e2 JOIN classes c ON c.id = e2.class_id WHERE e2.tenant_id = s.tenant_id AND e2.student_id = s.id AND e2.status != 'annulee' ORDER BY e2.updated_at DESC LIMIT 1) AS class_name,
                (SELECT e2.academic_year_id FROM enrollments e2 WHERE e2.tenant_id = s.tenant_id AND e2.student_id = s.id AND e2.status != 'annulee' ORDER BY e2.updated_at DESC LIMIT 1) AS academic_year_id
         FROM students s
         WHERE ${studentWhere}
         ORDER BY s.last_name ASC, s.first_name ASC`
      )
      .all(...studentParams) as Array<{
      id: string;
      student_code: string;
      first_name: string;
      last_name: string;
      class_id: string | null;
      class_name: string | null;
      academic_year_id: string | null;
    }>;

    const guardians = this.db
      .prepare(
        `SELECT id, student_id, full_name, relationship, phone, email, is_primary
         FROM guardians
         WHERE tenant_id = ?
         ORDER BY is_primary DESC, created_at ASC`
      )
      .all(ctx.tenantId) as Array<{
      id: string;
      student_id: string;
      full_name: string;
      relationship: string;
      phone: string;
      email: string | null;
      is_primary: number;
    }>;

    const guardiansByStudent = new Map<string, typeof guardians>();
    for (const g of guardians) {
      const list = guardiansByStudent.get(g.student_id) || [];
      list.push(g);
      guardiansByStudent.set(g.student_id, list);
    }

    return {
      users: users.filter((u) => u.user_id !== ctx.userId),
      classes,
      levels,
      studentsWithGuardians: students.map((st) => ({
        ...st,
        guardians: guardiansByStudent.get(st.id) || [],
      })),
      capabilities: {
        emailConfigured: this.emailService.hasRealTransport(),
        smsConfigured: false,
      },
    };
  }

  getStudentLinkedContext(ctx: SchoolActorContext, studentId: string) {
    const student = this.db
      .prepare(`SELECT id, first_name, last_name FROM students WHERE id = ? AND tenant_id = ?`)
      .get(studentId, ctx.tenantId) as
      | { id: string; first_name: string; last_name: string }
      | undefined;
    if (!student) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');

    const enrollment = this.db
      .prepare(
        `SELECT e.class_id, e.academic_year_id, c.name AS class_name
         FROM enrollments e
         JOIN classes c ON c.id = e.class_id
         WHERE e.tenant_id = ? AND e.student_id = ? AND e.status != 'annulee'
         ORDER BY e.updated_at DESC LIMIT 1`
      )
      .get(ctx.tenantId, studentId) as
      | { class_id: string; academic_year_id: string; class_name: string }
      | undefined;

    if (ctx.schoolRole === 'enseignant') {
      const assigned = this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId);
      if (!enrollment || !assigned.has(enrollment.class_id)) {
        throw new SaasError(403, 'FORBIDDEN_STUDENT_SCOPE', 'Cet élève ne dépend pas de vos classes.');
      }
    }

    const absences = this.db
      .prepare(
        `SELECT id, attendance_date, status, reason, justified
         FROM attendance_records
         WHERE tenant_id = ? AND student_id = ? AND status IN ('absent', 'late')
         ORDER BY attendance_date DESC LIMIT 10`
      )
      .all(ctx.tenantId, studentId) as Array<{
      id: string;
      attendance_date: string;
      status: 'absent' | 'late';
      reason: string | null;
      justified: number;
    }>;

    const homework = enrollment
      ? (this.db
          .prepare(
            `SELECT h.id, h.title, h.due_date, s.name AS subject_name
             FROM homework h
             JOIN subjects s ON s.id = h.subject_id
             WHERE h.tenant_id = ? AND h.class_id = ? AND h.status = 'published'
             ORDER BY h.due_date DESC LIMIT 10`
          )
          .all(ctx.tenantId, enrollment.class_id) as Array<{
          id: string;
          title: string;
          due_date: string;
          subject_name: string;
        }>)
      : [];

    const reportCards = this.db
      .prepare(
        `SELECT rc.id, t.name AS term_name, rc.general_average, rc.pedagogical_decision
         FROM report_cards rc
         JOIN terms t ON t.id = rc.term_id
         WHERE rc.tenant_id = ? AND rc.student_id = ? AND rc.status = 'validated'
         ORDER BY rc.validated_at DESC LIMIT 5`
      )
      .all(ctx.tenantId, studentId) as Array<{
      id: string;
      term_name: string;
      general_average: number | null;
      pedagogical_decision: string | null;
    }>;

    const unpaidCharges =
      ctx.schoolRole === 'direction' || ctx.schoolRole === 'administration'
        ? (this.db
            .prepare(
              `SELECT id, label, due_date, net_amount, paid_amount, (net_amount - paid_amount) AS remaining_amount
               FROM student_charges
               WHERE tenant_id = ? AND student_id = ? AND status IN ('unpaid', 'partial')
               ORDER BY due_date ASC LIMIT 10`
            )
            .all(ctx.tenantId, studentId) as Array<{
            id: string;
            label: string;
            due_date: string;
            net_amount: number;
            paid_amount: number;
            remaining_amount: number;
          }>)
        : [];

    return {
      student,
      className: enrollment?.class_name || null,
      absences,
      homework,
      reportCards,
      unpaidCharges,
    };
  }

  // =========================================================================
  // 1. MODULE ANNONCES
  // =========================================================================

  private isAnnouncementVisibleToTeacher(
    ctx: SchoolActorContext,
    announcement: { status: string; expires_at: string | null },
    recipients: Array<{ target_type: string; target_value: string | null }>
  ): boolean {
    if (announcement.status !== 'publiee') return false;
    const nowIso = new Date().toISOString();
    if (announcement.expires_at && announcement.expires_at < nowIso.slice(0, 10)) {
      return false;
    }
    const teacherClasses = this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId);
    const teacherLevels = this.getTeacherScopedLevels(ctx.tenantId, ctx.teacherId);
    return recipients.some((r) => {
      if (r.target_type === 'all' || r.target_type === 'teachers' || r.target_type === 'group') {
        return true;
      }
      if (r.target_type === 'class' && r.target_value) {
        return teacherClasses.has(r.target_value);
      }
      if (r.target_type === 'level' && r.target_value) {
        return teacherLevels.has(r.target_value);
      }
      return false;
    });
  }

  private isAnnouncementVisibleToParent(
    ctx: SchoolActorContext,
    announcement: { status: string; expires_at: string | null },
    recipients: Array<{ target_type: string; target_value: string | null }>
  ): boolean {
    if (announcement.status !== 'publiee') return false;
    const nowIso = new Date().toISOString();
    if (announcement.expires_at && announcement.expires_at < nowIso.slice(0, 10)) {
      return false;
    }
    const children = this.getParentScopedChildren(ctx.tenantId, ctx.userId);
    const parentClassIds = new Set(
      children.map((c) => c.class_id).filter((v): v is string => Boolean(v))
    );
    const parentLevels = new Set(
      children.map((c) => c.class_level).filter((v): v is string => Boolean(v))
    );
    return recipients.some((r) => {
      if (r.target_type === 'all' || r.target_type === 'parents' || r.target_type === 'group') {
        return true;
      }
      if (r.target_type === 'class' && r.target_value) {
        return parentClassIds.has(r.target_value);
      }
      if (r.target_type === 'level' && r.target_value) {
        return parentLevels.has(r.target_value);
      }
      return false;
    });
  }

  private hydrateAnnouncements(
    tenantId: string,
    rows: Array<{
      id: string;
      tenant_id: string;
      title: string;
      content: string;
      category: AnnouncementCategory;
      status: AnnouncementStatus;
      publish_at: string | null;
      expires_at: string | null;
      published_at: string | null;
      author_user_id: string;
      author_name: string;
      author_role: string;
      created_at: string;
      updated_at: string;
    }>
  ) {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => '?').join(',');
    const recipients = this.db
      .prepare(
        `SELECT id, announcement_id, target_type, target_value, target_label
         FROM announcement_recipients
         WHERE tenant_id = ? AND announcement_id IN (${placeholders})`
      )
      .all(tenantId, ...ids) as Array<{
      id: string;
      announcement_id: string;
      target_type: AnnouncementTargetType;
      target_value: string | null;
      target_label: string;
    }>;

    const attachments = this.db
      .prepare(
        `SELECT id, announcement_id, file_name, file_url, file_type, created_at
         FROM announcement_attachments
         WHERE tenant_id = ? AND announcement_id IN (${placeholders})`
      )
      .all(tenantId, ...ids) as Array<{
      id: string;
      announcement_id: string;
      file_name: string;
      file_url: string;
      file_type: string | null;
      created_at: string;
    }>;

    const recMap = new Map<string, typeof recipients>();
    for (const r of recipients) {
      const list = recMap.get(r.announcement_id) || [];
      list.push(r);
      recMap.set(r.announcement_id, list);
    }

    const attMap = new Map<string, typeof attachments>();
    for (const a of attachments) {
      const list = attMap.get(a.announcement_id) || [];
      list.push(a);
      attMap.set(a.announcement_id, list);
    }

    return rows.map((row) => ({
      ...row,
      recipients: recMap.get(row.id) || [],
      attachments: attMap.get(row.id) || [],
    }));
  }

  listAnnouncements(
    ctx: SchoolActorContext,
    query: { q?: string; status?: string; category?: string }
  ) {
    this.syncScheduledAnnouncements(ctx.tenantId);

    const allRows = this.db
      .prepare(
        `SELECT * FROM announcements WHERE tenant_id = ? ORDER BY COALESCE(published_at, publish_at, created_at) DESC`
      )
      .all(ctx.tenantId) as Array<{
      id: string;
      tenant_id: string;
      title: string;
      content: string;
      category: AnnouncementCategory;
      status: AnnouncementStatus;
      publish_at: string | null;
      expires_at: string | null;
      published_at: string | null;
      author_user_id: string;
      author_name: string;
      author_role: string;
      created_at: string;
      updated_at: string;
    }>;

    let hydrated = this.hydrateAnnouncements(ctx.tenantId, allRows);
    if (ctx.schoolRole === 'enseignant') {
      hydrated = hydrated.filter((a) => this.isAnnouncementVisibleToTeacher(ctx, a, a.recipients));
    } else if (ctx.schoolRole === 'parent') {
      hydrated = hydrated.filter((a) => this.isAnnouncementVisibleToParent(ctx, a, a.recipients));
    }

    const stats = {
      total: hydrated.length,
      publiees: hydrated.filter((a) => a.status === 'publiee').length,
      brouillons: hydrated.filter((a) => a.status === 'brouillon').length,
      programmees: hydrated.filter((a) => a.status === 'programmee').length,
      archivees: hydrated.filter((a) => a.status === 'archivee').length,
    };

    const filtered = hydrated.filter((item) => {
      if (query.status && query.status !== 'all' && item.status !== query.status) return false;
      if (query.category && query.category !== 'all' && item.category !== query.category) return false;
      if (query.q && query.q.trim()) {
        const needle = query.q.trim().toLowerCase();
        const hay = `${item.title} ${item.content} ${item.author_name} ${item.recipients
          .map((r) => r.target_label)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    return { items: filtered, stats };
  }

  getAnnouncement(ctx: SchoolActorContext, id: string) {
    this.syncScheduledAnnouncements(ctx.tenantId);
    const row = this.db
      .prepare(`SELECT * FROM announcements WHERE id = ? AND tenant_id = ?`)
      .get(id, ctx.tenantId) as
      | {
          id: string;
          tenant_id: string;
          title: string;
          content: string;
          category: AnnouncementCategory;
          status: AnnouncementStatus;
          publish_at: string | null;
          expires_at: string | null;
          published_at: string | null;
          author_user_id: string;
          author_name: string;
          author_role: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!row) throw new SaasError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Annonce introuvable.');
    const [hydrated] = this.hydrateAnnouncements(ctx.tenantId, [row]);
    if (
      ctx.schoolRole === 'enseignant' &&
      !this.isAnnouncementVisibleToTeacher(ctx, hydrated, hydrated.recipients)
    ) {
      throw new SaasError(403, 'FORBIDDEN_ANNOUNCEMENT', 'Cette annonce ne vous est pas destinée.');
    }
    if (
      ctx.schoolRole === 'parent' &&
      !this.isAnnouncementVisibleToParent(ctx, hydrated, hydrated.recipients)
    ) {
      throw new SaasError(403, 'FORBIDDEN_ANNOUNCEMENT', 'Cette annonce ne vous est pas destinée.');
    }
    return hydrated;
  }

  private normalizeAnnouncementRecipients(
    tenantId: string,
    rawRecipients: unknown
  ): Array<{ targetType: AnnouncementTargetType; targetValue: string | null; targetLabel: string }> {
    const input = Array.isArray(rawRecipients) ? rawRecipients : [];
    if (input.length === 0) {
      return [{ targetType: 'all', targetValue: null, targetLabel: 'Tout l’établissement' }];
    }

    const out: Array<{
      targetType: AnnouncementTargetType;
      targetValue: string | null;
      targetLabel: string;
    }> = [];
    const seen = new Set<string>();

    for (const item of input) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as { targetType?: string; targetValue?: string | null };
      const targetType = rec.targetType as AnnouncementTargetType;
      if (!ALLOWED_TARGET_TYPES.includes(targetType)) {
        throw new SaasError(400, 'INVALID_RECIPIENT', 'Type de destinataire d’annonce invalide.');
      }

      let targetValue: string | null = rec.targetValue ? normalizeText(rec.targetValue, 120) : null;
      let targetLabel = 'Tout l’établissement';

      if (targetType === 'all') {
        targetValue = null;
        targetLabel = 'Tout l’établissement';
      } else if (targetType === 'teachers') {
        targetValue = null;
        targetLabel = 'Équipe enseignante';
      } else if (targetType === 'parents') {
        targetValue = null;
        targetLabel = 'Responsables légaux (Portail parents)';
      } else if (targetType === 'class') {
        if (!targetValue) {
          throw new SaasError(400, 'CLASS_REQUIRED', 'Veuillez sélectionner une classe cible.');
        }
        const cls = this.db
          .prepare(`SELECT id, name, level FROM classes WHERE id = ? AND tenant_id = ?`)
          .get(targetValue, tenantId) as { id: string; name: string; level: string } | undefined;
        if (!cls) {
          throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe cible introuvable dans cet établissement.');
        }
        targetLabel = `Classe ${cls.name}`;
      } else if (targetType === 'level') {
        if (!targetValue) {
          throw new SaasError(400, 'LEVEL_REQUIRED', 'Veuillez préciser le niveau scolaire cible.');
        }
        targetLabel = `Niveau ${targetValue}`;
      } else if (targetType === 'group') {
        if (!targetValue) {
          throw new SaasError(400, 'GROUP_REQUIRED', 'Veuillez préciser le groupe cible.');
        }
        targetLabel = `Groupe : ${targetValue}`;
      }

      const key = `${targetType}:${targetValue || ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ targetType, targetValue, targetLabel });
      }
    }

    return out.length > 0
      ? out
      : [{ targetType: 'all', targetValue: null, targetLabel: 'Tout l’établissement' }];
  }

  private normalizeAttachments(raw: unknown): Array<{
    fileName: string;
    fileUrl: string;
    fileType: string | null;
  }> {
    if (!Array.isArray(raw)) return [];
    const out: Array<{ fileName: string; fileUrl: string; fileType: string | null }> = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const a = item as { fileName?: string; fileUrl?: string; fileType?: string };
      const fileName = normalizeText(a.fileName, 140);
      const fileUrl = typeof a.fileUrl === 'string' ? a.fileUrl.trim() : '';
      if (!fileName || !fileUrl) continue;
      if (!isSafeAttachmentUrl(fileUrl)) {
        throw new SaasError(
          400,
          'INVALID_ATTACHMENT',
          `Lien ou fichier joint non autorisé pour « ${fileName} ». Utilisez https:// ou un PDF/image valide.`
        );
      }
      out.push({
        fileName,
        fileUrl,
        fileType: a.fileType ? normalizeText(a.fileType, 60) : null,
      });
    }
    return out;
  }

  createAnnouncement(
    ctx: SchoolActorContext,
    input: {
      title?: string;
      content?: string;
      category?: string;
      status?: string;
      publishAt?: string | null;
      expiresAt?: string | null;
      recipients?: unknown;
      attachments?: unknown;
    }
  ) {
    if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN_ROLE', 'Seule la Direction ou l’Administration peut créer une annonce.');
    }

    const title = normalizeText(input.title, 180);
    const content = typeof input.content === 'string' ? input.content.trim().slice(0, 12000) : '';
    if (title.length < 3) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Le titre de l’annonce doit contenir au moins 3 caractères.');
    }
    if (content.length < 5) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Le contenu de l’annonce est requis.');
    }

    const category = (input.category || 'general') as AnnouncementCategory;
    if (!ALLOWED_CATEGORIES.includes(category)) {
      throw new SaasError(400, 'INVALID_CATEGORY', 'Catégorie d’annonce invalide.');
    }

    let status = (input.status || 'brouillon') as AnnouncementStatus;
    if (!['brouillon', 'programmee', 'publiee'].includes(status)) {
      throw new SaasError(400, 'INVALID_STATUS', 'Statut initial d’annonce invalide.');
    }

    const nowIso = new Date().toISOString();
    const publishAt = input.publishAt ? String(input.publishAt).trim() : null;
    const expiresAt = input.expiresAt ? String(input.expiresAt).trim() : null;

    if (status === 'programmee') {
      if (!publishAt || Number.isNaN(Date.parse(publishAt))) {
        throw new SaasError(400, 'PUBLISH_DATE_REQUIRED', 'Une date de publication valide est requise pour programmer une annonce.');
      }
      if (Date.parse(publishAt) <= Date.now()) {
        status = 'publiee';
      }
    }

    if (expiresAt && Number.isNaN(Date.parse(expiresAt))) {
      throw new SaasError(400, 'INVALID_EXPIRES_AT', 'Date d’expiration invalide.');
    }
    if (publishAt && expiresAt && Date.parse(expiresAt) < Date.parse(publishAt)) {
      throw new SaasError(400, 'INVALID_DATES', 'La date d’expiration doit être postérieure à la date de publication.');
    }

    const recipients = this.normalizeAnnouncementRecipients(ctx.tenantId, input.recipients);
    const attachments = this.normalizeAttachments(input.attachments);
    const id = generateId('ann');
    const publishedAt = status === 'publiee' ? nowIso : null;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO announcements (
            id, tenant_id, title, content, category, status, publish_at, expires_at,
            published_at, author_user_id, author_name, author_role, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          title,
          content,
          category,
          status,
          publishAt,
          expiresAt,
          publishedAt,
          ctx.userId,
          ctx.fullName,
          ctx.schoolRole,
          nowIso,
          nowIso
        );

      for (const rec of recipients) {
        this.db
          .prepare(
            `INSERT INTO announcement_recipients (
              id, tenant_id, announcement_id, target_type, target_value, target_label, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(generateId('arec'), ctx.tenantId, id, rec.targetType, rec.targetValue, rec.targetLabel, nowIso);
      }

      for (const att of attachments) {
        this.db
          .prepare(
            `INSERT INTO announcement_attachments (
              id, tenant_id, announcement_id, file_name, file_url, file_type, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(generateId('aatt'), ctx.tenantId, id, att.fileName, att.fileUrl, att.fileType, nowIso);
      }

      if (status === 'publiee') {
        this.notifyAnnouncementRecipients(
          ctx.tenantId,
          id,
          title,
          ctx.userId,
          recipients.map((r) => ({ target_type: r.targetType, target_value: r.targetValue }))
        );
      }

      this.recordAudit(
        ctx,
        'announcement',
        id,
        status === 'publiee' ? 'ANNOUNCEMENT_PUBLISHED' : 'ANNOUNCEMENT_CREATED',
        `Annonce « ${title} » (${status})`
      );
    });

    return this.getAnnouncement(ctx, id);
  }

  updateAnnouncement(
    ctx: SchoolActorContext,
    id: string,
    input: {
      title?: string;
      content?: string;
      category?: string;
      status?: string;
      publishAt?: string | null;
      expiresAt?: string | null;
      recipients?: unknown;
      attachments?: unknown;
    }
  ) {
    if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN_ROLE', 'Action non autorisée.');
    }

    const existing = this.db
      .prepare(`SELECT * FROM announcements WHERE id = ? AND tenant_id = ?`)
      .get(id, ctx.tenantId) as
      | {
          id: string;
          title: string;
          content: string;
          category: AnnouncementCategory;
          status: AnnouncementStatus;
          publish_at: string | null;
          expires_at: string | null;
          published_at: string | null;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Annonce introuvable.');

    const nextTitle =
      input.title !== undefined ? normalizeText(input.title, 180) : existing.title;
    const nextContent =
      input.content !== undefined ? String(input.content).trim().slice(0, 12000) : existing.content;
    if (nextTitle.length < 3 || nextContent.length < 5) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Titre et contenu requis.');
    }

    const nextCategory = (input.category || existing.category) as AnnouncementCategory;
    if (!ALLOWED_CATEGORIES.includes(nextCategory)) {
      throw new SaasError(400, 'INVALID_CATEGORY', 'Catégorie invalide.');
    }

    let nextStatus = (input.status || existing.status) as AnnouncementStatus;
    if (!['brouillon', 'programmee', 'publiee', 'archivee'].includes(nextStatus)) {
      throw new SaasError(400, 'INVALID_STATUS', 'Statut invalide.');
    }
    if (nextStatus === 'archivee' && ctx.schoolRole !== 'direction') {
      throw new SaasError(403, 'FORBIDDEN_ROLE', 'Seule la Direction peut archiver une annonce.');
    }

    const nowIso = new Date().toISOString();
    const nextPublishAt =
      input.publishAt !== undefined
        ? input.publishAt
          ? String(input.publishAt).trim()
          : null
        : existing.publish_at;
    const nextExpiresAt =
      input.expiresAt !== undefined
        ? input.expiresAt
          ? String(input.expiresAt).trim()
          : null
        : existing.expires_at;

    if (nextStatus === 'programmee') {
      if (!nextPublishAt || Number.isNaN(Date.parse(nextPublishAt))) {
        throw new SaasError(400, 'PUBLISH_DATE_REQUIRED', 'Date de publication requise.');
      }
      if (Date.parse(nextPublishAt) <= Date.now()) {
        nextStatus = 'publiee';
      }
    }

    const nextPublishedAt =
      nextStatus === 'publiee' ? existing.published_at || nowIso : existing.published_at;
    const becamePublished = existing.status !== 'publiee' && nextStatus === 'publiee';

    const recipients =
      input.recipients !== undefined
        ? this.normalizeAnnouncementRecipients(ctx.tenantId, input.recipients)
        : null;
    const attachments =
      input.attachments !== undefined ? this.normalizeAttachments(input.attachments) : null;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE announcements
           SET title = ?, content = ?, category = ?, status = ?, publish_at = ?,
               expires_at = ?, published_at = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          nextTitle,
          nextContent,
          nextCategory,
          nextStatus,
          nextPublishAt,
          nextExpiresAt,
          nextPublishedAt,
          nowIso,
          id,
          ctx.tenantId
        );

      if (recipients) {
        this.db
          .prepare(`DELETE FROM announcement_recipients WHERE tenant_id = ? AND announcement_id = ?`)
          .run(ctx.tenantId, id);
        for (const rec of recipients) {
          this.db
            .prepare(
              `INSERT INTO announcement_recipients (
                id, tenant_id, announcement_id, target_type, target_value, target_label, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              generateId('arec'),
              ctx.tenantId,
              id,
              rec.targetType,
              rec.targetValue,
              rec.targetLabel,
              nowIso
            );
        }
      }

      if (attachments) {
        this.db
          .prepare(`DELETE FROM announcement_attachments WHERE tenant_id = ? AND announcement_id = ?`)
          .run(ctx.tenantId, id);
        for (const att of attachments) {
          this.db
            .prepare(
              `INSERT INTO announcement_attachments (
                id, tenant_id, announcement_id, file_name, file_url, file_type, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .run(generateId('aatt'), ctx.tenantId, id, att.fileName, att.fileUrl, att.fileType, nowIso);
        }
      }

      if (becamePublished) {
        const finalRecipients = this.db
          .prepare(
            `SELECT target_type, target_value FROM announcement_recipients WHERE tenant_id = ? AND announcement_id = ?`
          )
          .all(ctx.tenantId, id) as Array<{ target_type: string; target_value: string | null }>;
        this.notifyAnnouncementRecipients(
          ctx.tenantId,
          id,
          nextTitle,
          ctx.userId,
          finalRecipients
        );
      }

      this.recordAudit(
        ctx,
        'announcement',
        id,
        becamePublished ? 'ANNOUNCEMENT_PUBLISHED' : 'ANNOUNCEMENT_UPDATED',
        `Annonce « ${nextTitle} » mise à jour (${nextStatus})`
      );
    });

    return this.getAnnouncement(ctx, id);
  }

  deleteAnnouncement(ctx: SchoolActorContext, id: string) {
    if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN_ROLE', 'Action non autorisée.');
    }
    const existing = this.db
      .prepare(`SELECT id, title, status FROM announcements WHERE id = ? AND tenant_id = ?`)
      .get(id, ctx.tenantId) as { id: string; title: string; status: string } | undefined;
    if (!existing) throw new SaasError(404, 'ANNOUNCEMENT_NOT_FOUND', 'Annonce introuvable.');
    if (existing.status !== 'brouillon' && ctx.schoolRole !== 'direction') {
      throw new SaasError(403, 'FORBIDDEN_DELETE', 'Seuls les brouillons peuvent être supprimés par l’Administration.');
    }

    this.db.prepare(`DELETE FROM announcements WHERE id = ? AND tenant_id = ?`).run(id, ctx.tenantId);
    this.recordAudit(ctx, 'announcement', id, 'ANNOUNCEMENT_DELETED', `Annonce « ${existing.title} » supprimée`);
    return { ok: true };
  }

  // =========================================================================
  // 2. MODULE MESSAGES (MESSAGERIE INTERNE MULTI-TENANT)
  // =========================================================================

  private assertConversationParticipant(ctx: SchoolActorContext, conversationId: string) {
    const conv = this.db
      .prepare(`SELECT * FROM conversations WHERE id = ? AND tenant_id = ?`)
      .get(conversationId, ctx.tenantId) as
      | {
          id: string;
          tenant_id: string;
          subject: string;
          type: 'direct' | 'group' | 'parent_thread';
          student_id: string | null;
          created_by_user_id: string;
          last_message_at: string | null;
          last_message_preview: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!conv) {
      throw new SaasError(404, 'CONVERSATION_NOT_FOUND', 'Conversation introuvable.');
    }

    let me = this.db
      .prepare(
        `SELECT * FROM conversation_participants
         WHERE tenant_id = ? AND conversation_id = ? AND user_id = ?`
      )
      .get(ctx.tenantId, conversationId, ctx.userId) as
      | {
          id: string;
          is_archived: number;
          unread_count: number;
          last_read_at: string | null;
        }
      | undefined;

    if (!me && ctx.schoolRole === 'parent') {
      const guardianIds = this.getParentLinkedGuardianIds(ctx.tenantId, ctx.userId, ctx.email);
      if (guardianIds.length > 0) {
        me = this.db
          .prepare(
            `SELECT * FROM conversation_participants
             WHERE tenant_id = ? AND conversation_id = ? AND participant_type = 'guardian'
               AND guardian_id IN (${guardianIds.map(() => '?').join(',')})
             LIMIT 1`
          )
          .get(ctx.tenantId, conversationId, ...guardianIds) as
          | {
              id: string;
              is_archived: number;
              unread_count: number;
              last_read_at: string | null;
            }
          | undefined;
      }
    }

    if (!me) {
      throw new SaasError(
        403,
        'FORBIDDEN_CONVERSATION',
        'Vous ne participez pas à cette conversation.'
      );
    }
    return { conv, me };
  }

  listConversations(ctx: SchoolActorContext, query: { q?: string; archived?: boolean }) {
    const archivedFlag = query.archived ? 1 : 0;
    const parentGuardianIds =
      ctx.schoolRole === 'parent'
        ? this.getParentLinkedGuardianIds(ctx.tenantId, ctx.userId, ctx.email)
        : [];
    const guardianClause =
      ctx.schoolRole === 'parent' && parentGuardianIds.length > 0
        ? ` OR (cp.participant_type = 'guardian' AND cp.guardian_id IN (${parentGuardianIds.map(() => '?').join(',')}))`
        : '';

    const convs = this.db
      .prepare(
        `SELECT c.*, cp.is_archived AS my_is_archived, cp.unread_count AS my_unread_count, cp.last_read_at AS my_last_read_at,
                st.first_name AS student_first_name, st.last_name AS student_last_name
         FROM conversations c
         JOIN conversation_participants cp
           ON cp.conversation_id = c.id AND cp.tenant_id = c.tenant_id
           AND (cp.user_id = ?${guardianClause})
         LEFT JOIN students st ON st.id = c.student_id AND st.tenant_id = c.tenant_id
         WHERE c.tenant_id = ? AND cp.is_archived = ?
         GROUP BY c.id
         ORDER BY COALESCE(c.last_message_at, c.created_at) DESC`
      )
      .all(
        ctx.userId,
        ...(ctx.schoolRole === 'parent' ? parentGuardianIds : []),
        ctx.tenantId,
        archivedFlag
      ) as Array<{
      id: string;
      tenant_id: string;
      subject: string;
      type: 'direct' | 'group' | 'parent_thread';
      student_id: string | null;
      student_first_name: string | null;
      student_last_name: string | null;
      last_message_at: string | null;
      last_message_preview: string | null;
      my_is_archived: number;
      my_unread_count: number;
      my_last_read_at: string | null;
      created_at: string;
      updated_at: string;
    }>;

    const totalUnreadRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(cp.unread_count), 0) AS total
         FROM conversation_participants cp
         WHERE cp.tenant_id = ? AND cp.is_archived = 0
           AND (cp.user_id = ?${guardianClause})`
      )
      .get(
        ctx.tenantId,
        ctx.userId,
        ...(ctx.schoolRole === 'parent' ? parentGuardianIds : [])
      ) as { total: number };

    if (convs.length === 0) {
      return { items: [], totalUnread: totalUnreadRow.total };
    }

    const ids = convs.map((c) => c.id);
    const participants = this.db
      .prepare(
        `SELECT id, conversation_id, participant_type, user_id, guardian_id, display_name, role_label
         FROM conversation_participants
         WHERE tenant_id = ? AND conversation_id IN (${ids.map(() => '?').join(',')})`
      )
      .all(ctx.tenantId, ...ids) as Array<{
      id: string;
      conversation_id: string;
      participant_type: string;
      user_id: string | null;
      guardian_id: string | null;
      display_name: string;
      role_label: string;
    }>;

    const partMap = new Map<string, typeof participants>();
    for (const p of participants) {
      const list = partMap.get(p.conversation_id) || [];
      list.push(p);
      partMap.set(p.conversation_id, list);
    }

    const hydrated = convs
      .map((c) => ({
        ...c,
        student_name:
          c.student_first_name && c.student_last_name
            ? `${c.student_first_name} ${c.student_last_name}`
            : null,
        participants: partMap.get(c.id) || [],
      }))
      .filter((c) => {
        if (!query.q || !query.q.trim()) return true;
        const needle = query.q.trim().toLowerCase();
        const hay = `${c.subject} ${c.last_message_preview || ''} ${c.student_name || ''} ${c.participants
          .map((p) => p.display_name)
          .join(' ')}`.toLowerCase();
        return hay.includes(needle);
      });

    return { items: hydrated, totalUnread: totalUnreadRow.total };
  }

  getConversationDetail(ctx: SchoolActorContext, conversationId: string, markRead = true) {
    const { conv, me } = this.assertConversationParticipant(ctx, conversationId);
    const nowIso = new Date().toISOString();

    if (markRead && me.unread_count > 0) {
      this.db
        .prepare(
          `UPDATE conversation_participants
           SET unread_count = 0, last_read_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(nowIso, me.id, ctx.tenantId);
    }

    const participants = this.db
      .prepare(
        `SELECT id, participant_type, user_id, guardian_id, display_name, role_label, is_archived, unread_count
         FROM conversation_participants
         WHERE tenant_id = ? AND conversation_id = ?
         ORDER BY created_at ASC`
      )
      .all(ctx.tenantId, conversationId);

    const msgs = this.db
      .prepare(
        `SELECT * FROM messages WHERE tenant_id = ? AND conversation_id = ? ORDER BY created_at ASC`
      )
      .all(ctx.tenantId, conversationId) as Array<{
      id: string;
      conversation_id: string;
      sender_user_id: string;
      sender_name: string;
      sender_role: string;
      body: string;
      created_at: string;
    }>;

    const msgIds = msgs.map((m) => m.id);
    const attMap = new Map<
      string,
      Array<{ id: string; message_id: string; file_name: string; file_url: string; file_type: string | null }>
    >();
    if (msgIds.length > 0) {
      const atts = this.db
        .prepare(
          `SELECT id, message_id, file_name, file_url, file_type
           FROM message_attachments
           WHERE tenant_id = ? AND message_id IN (${msgIds.map(() => '?').join(',')})`
        )
        .all(ctx.tenantId, ...msgIds) as Array<{
        id: string;
        message_id: string;
        file_name: string;
        file_url: string;
        file_type: string | null;
      }>;
      for (const a of atts) {
        const list = attMap.get(a.message_id) || [];
        list.push(a);
        attMap.set(a.message_id, list);
      }
    }

    let studentName: string | null = null;
    if (conv.student_id) {
      const st = this.db
        .prepare(`SELECT first_name, last_name FROM students WHERE id = ? AND tenant_id = ?`)
        .get(conv.student_id, ctx.tenantId) as { first_name: string; last_name: string } | undefined;
      if (st) studentName = `${st.first_name} ${st.last_name}`;
    }

    return {
      conversation: {
        ...conv,
        student_name: studentName,
        my_is_archived: me.is_archived,
        my_unread_count: markRead ? 0 : me.unread_count,
      },
      participants,
      messages: msgs.map((m) => ({
        ...m,
        attachments: attMap.get(m.id) || [],
      })),
    };
  }

  createConversation(
    ctx: SchoolActorContext,
    input: {
      subject?: string;
      body?: string;
      participantUserIds?: string[];
      guardianIds?: string[];
      studentId?: string | null;
      attachments?: unknown;
    }
  ) {
    const subject = normalizeText(input.subject, 160);
    const body = typeof input.body === 'string' ? input.body.trim().slice(0, 6000) : '';
    if (subject.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Objet de conversation requis.');
    }
    if (body.length < 1) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Le message initial ne peut pas être vide.');
    }

    const userIds = Array.isArray(input.participantUserIds)
      ? Array.from(new Set(input.participantUserIds.filter((id) => typeof id === 'string' && id !== ctx.userId)))
      : [];
    const guardianIds =
      ctx.schoolRole === 'parent'
        ? []
        : Array.isArray(input.guardianIds)
        ? Array.from(new Set(input.guardianIds.filter((id) => typeof id === 'string')))
        : [];

    if (ctx.schoolRole === 'parent' && Array.isArray(input.guardianIds) && input.guardianIds.length > 0) {
      throw new SaasError(
        403,
        'FORBIDDEN_RECIPIENT',
        'Un parent ne peut écrire qu’à la Direction, l’Administration ou aux enseignants de ses enfants.'
      );
    }

    if (userIds.length === 0 && guardianIds.length === 0) {
      throw new SaasError(400, 'PARTICIPANTS_REQUIRED', 'Sélectionnez au moins un destinataire autorisé.');
    }

    // Valider les utilisateurs internes dans le même tenant
    const validUsers: Array<{ user_id: string; full_name: string; school_role: SchoolRole; teacher_id: string | null }> = [];
    if (userIds.length > 0) {
      const rows = this.db
        .prepare(
          `SELECT user_id, full_name, school_role, teacher_id
           FROM school_users
           WHERE tenant_id = ? AND status = 'active' AND school_role IN ('direction', 'administration', 'enseignant')
             AND user_id IN (${userIds.map(() => '?').join(',')})`
        )
        .all(ctx.tenantId, ...userIds) as Array<{
        user_id: string;
        full_name: string;
        school_role: SchoolRole;
        teacher_id: string | null;
      }>;
      if (rows.length !== userIds.length) {
        throw new SaasError(
          403,
          'INVALID_PARTICIPANT',
          'Un ou plusieurs destinataires ne font pas partie de cet établissement.'
        );
      }
      if (ctx.schoolRole === 'parent') {
        const children = this.getParentScopedChildren(ctx.tenantId, ctx.userId);
        const childClassIds = Array.from(
          new Set(children.map((c) => c.class_id).filter((v): v is string => Boolean(v)))
        );
        const allowedTeacherIds = new Set(this.getTeacherIdsForClasses(ctx.tenantId, childClassIds));
        for (const u of rows) {
          if (
            u.school_role === 'enseignant' &&
            (!u.teacher_id || !allowedTeacherIds.has(u.teacher_id))
          ) {
            throw new SaasError(
              403,
              'FORBIDDEN_TEACHER_SCOPE',
              'Vous ne pouvez contacter que les enseignants intervenant dans la classe de vos enfants.'
            );
          }
        }
      }
      validUsers.push(...rows);
    }

    // Valider les responsables légaux autorisés dans le même tenant
    const validGuardians: Array<{
      id: string;
      student_id: string;
      full_name: string;
      relationship: string;
    }> = [];
    if (guardianIds.length > 0) {
      const rows = this.db
        .prepare(
          `SELECT id, student_id, full_name, relationship
           FROM guardians
           WHERE tenant_id = ? AND id IN (${guardianIds.map(() => '?').join(',')})`
        )
        .all(ctx.tenantId, ...guardianIds) as Array<{
        id: string;
        student_id: string;
        full_name: string;
        relationship: string;
      }>;
      if (rows.length !== guardianIds.length) {
        throw new SaasError(403, 'INVALID_GUARDIAN', 'Responsable légal introuvable dans cet établissement.');
      }
      if (ctx.schoolRole === 'enseignant') {
        const assigned = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
        for (const g of rows) {
          const allowed =
            assigned.length > 0 &&
            this.db
              .prepare(
                `SELECT id FROM enrollments
                 WHERE tenant_id = ? AND student_id = ? AND status != 'annulee'
                   AND class_id IN (${assigned.map(() => '?').join(',')}) LIMIT 1`
              )
              .get(ctx.tenantId, g.student_id, ...assigned);
          if (!allowed) {
            throw new SaasError(
              403,
              'FORBIDDEN_GUARDIAN_SCOPE',
              'Un enseignant ne peut échanger qu’avec les responsables des élèves de ses classes.'
            );
          }
        }
      }
      validGuardians.push(...rows);
    }

    let studentId: string | null = input.studentId ? String(input.studentId) : null;
    if (studentId) {
      const st = this.db
        .prepare(`SELECT id FROM students WHERE id = ? AND tenant_id = ?`)
        .get(studentId, ctx.tenantId);
      if (!st) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');
      if (ctx.schoolRole === 'parent') {
        const children = this.getParentScopedChildren(ctx.tenantId, ctx.userId);
        if (!children.some((c) => c.student_id === studentId)) {
          throw new SaasError(403, 'FORBIDDEN_STUDENT_SCOPE', 'Cet élève n’est pas rattaché à votre compte.');
        }
      }
    } else if (validGuardians.length === 1) {
      studentId = validGuardians[0].student_id;
    } else if (ctx.schoolRole === 'parent') {
      const children = this.getParentScopedChildren(ctx.tenantId, ctx.userId);
      if (children.length === 1) studentId = children[0].student_id;
    }

    const attachments = this.normalizeAttachments(input.attachments);
    const convType =
      ctx.schoolRole === 'parent' || validGuardians.length > 0
        ? 'parent_thread'
        : validUsers.length > 1
        ? 'group'
        : 'direct';

    const convId = generateId('conv');
    const msgId = generateId('msg');
    const nowIso = new Date().toISOString();
    const preview = body.slice(0, 140);

    const roleDisplay = (r: SchoolRole) =>
      r === 'direction'
        ? 'Direction'
        : r === 'administration'
        ? 'Administration'
        : r === 'parent'
        ? 'Parent'
        : 'Enseignant';

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO conversations (
            id, tenant_id, subject, type, student_id, created_by_user_id,
            last_message_at, last_message_preview, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          convId,
          ctx.tenantId,
          subject,
          convType,
          studentId,
          ctx.userId,
          nowIso,
          preview,
          nowIso,
          nowIso
        );

      // Créateur (lu par défaut)
      this.db
        .prepare(
          `INSERT INTO conversation_participants (
            id, tenant_id, conversation_id, participant_type, user_id, guardian_id,
            display_name, role_label, is_archived, unread_count, last_read_at, created_at
          ) VALUES (?, ?, ?, 'school_user', ?, NULL, ?, ?, 0, 0, ?, ?)`
        )
        .run(
          generateId('cpart'),
          ctx.tenantId,
          convId,
          ctx.userId,
          ctx.fullName,
          roleDisplay(ctx.schoolRole),
          nowIso,
          nowIso
        );

      for (const u of validUsers) {
        this.db
          .prepare(
            `INSERT INTO conversation_participants (
              id, tenant_id, conversation_id, participant_type, user_id, guardian_id,
              display_name, role_label, is_archived, unread_count, last_read_at, created_at
            ) VALUES (?, ?, ?, 'school_user', ?, NULL, ?, ?, 0, 1, NULL, ?)`
          )
          .run(
            generateId('cpart'),
            ctx.tenantId,
            convId,
            u.user_id,
            u.full_name,
            roleDisplay(u.school_role),
            nowIso
          );

        this.createNotification({
          tenantId: ctx.tenantId,
          recipientUserId: u.user_id,
          type: 'message_received',
          title: `Nouveau message : ${subject}`,
          description: `${ctx.fullName} vous a envoyé un message.`,
          targetPage: 'comm_messages',
          targetSubTab: 'messages',
          targetId: convId,
        });
      }

      for (const g of validGuardians) {
        this.db
          .prepare(
            `INSERT INTO conversation_participants (
              id, tenant_id, conversation_id, participant_type, user_id, guardian_id,
              display_name, role_label, is_archived, unread_count, last_read_at, created_at
            ) VALUES (?, ?, ?, 'guardian', NULL, ?, ?, ?, 0, 1, NULL, ?)`
          )
          .run(
            generateId('cpart'),
            ctx.tenantId,
            convId,
            g.id,
            g.full_name,
            `Responsable (${g.relationship})`,
            nowIso
          );

        // Notifier les comptes parents actifs rattachés à cet élève/responsable
        const linkedParentIds = this.getLinkedParentUserIdsForStudent(ctx.tenantId, g.student_id, g.id);
        for (const parentUserId of linkedParentIds) {
          this.createNotification({
            tenantId: ctx.tenantId,
            recipientUserId: parentUserId,
            type: 'message_received',
            title: `Nouveau message : ${subject}`,
            description: `${ctx.fullName} vous a envoyé un message.`,
            targetPage: 'comm_messages',
            targetSubTab: 'messages',
            targetId: convId,
          });
        }
      }

      this.db
        .prepare(
          `INSERT INTO messages (
            id, tenant_id, conversation_id, sender_user_id, sender_name, sender_role, body, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(msgId, ctx.tenantId, convId, ctx.userId, ctx.fullName, ctx.schoolRole, body, nowIso);

      for (const att of attachments) {
        this.db
          .prepare(
            `INSERT INTO message_attachments (
              id, tenant_id, message_id, file_name, file_url, file_type, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(generateId('matt'), ctx.tenantId, msgId, att.fileName, att.fileUrl, att.fileType, nowIso);
      }
    });

    return this.getConversationDetail(ctx, convId, false);
  }

  sendMessage(
    ctx: SchoolActorContext,
    conversationId: string,
    input: { body?: string; attachments?: unknown }
  ) {
    const { conv, me } = this.assertConversationParticipant(ctx, conversationId);
    const body = typeof input.body === 'string' ? input.body.trim().slice(0, 6000) : '';
    if (body.length < 1) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Le message ne peut pas être vide.');
    }
    const attachments = this.normalizeAttachments(input.attachments);
    const msgId = generateId('msg');
    const nowIso = new Date().toISOString();
    const preview = body.slice(0, 140);

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO messages (
            id, tenant_id, conversation_id, sender_user_id, sender_name, sender_role, body, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          msgId,
          ctx.tenantId,
          conversationId,
          ctx.userId,
          ctx.fullName,
          ctx.schoolRole,
          body,
          nowIso
        );

      for (const att of attachments) {
        this.db
          .prepare(
            `INSERT INTO message_attachments (
              id, tenant_id, message_id, file_name, file_url, file_type, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(generateId('matt'), ctx.tenantId, msgId, att.fileName, att.fileUrl, att.fileType, nowIso);
      }

      this.db
        .prepare(
          `UPDATE conversations
           SET last_message_at = ?, last_message_preview = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(nowIso, preview, nowIso, conversationId, ctx.tenantId);

      // Désarchiver et incrémenter non-lus pour les autres participants
      this.db
        .prepare(
          `UPDATE conversation_participants
           SET is_archived = 0, unread_count = unread_count + 1
           WHERE tenant_id = ? AND conversation_id = ? AND id != ?`
        )
        .run(ctx.tenantId, conversationId, me.id);

      this.db
        .prepare(
          `UPDATE conversation_participants
           SET is_archived = 0, unread_count = 0, last_read_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(nowIso, me.id, ctx.tenantId);

      const otherUsers = this.db
        .prepare(
          `SELECT user_id FROM conversation_participants
           WHERE tenant_id = ? AND conversation_id = ? AND participant_type = 'school_user' AND user_id IS NOT NULL AND user_id != ?`
        )
        .all(ctx.tenantId, conversationId, ctx.userId) as Array<{ user_id: string }>;

      const notified = new Set<string>();
      for (const u of otherUsers) {
        notified.add(u.user_id);
        this.createNotification({
          tenantId: ctx.tenantId,
          recipientUserId: u.user_id,
          type: 'message_reply',
          title: `Réponse : ${conv.subject}`,
          description: `${ctx.fullName} : ${preview}`,
          targetPage: 'comm_messages',
          targetSubTab: 'messages',
          targetId: conversationId,
        });
      }

      // Notifier également les comptes parents liés aux guardians participants
      if (conv.student_id) {
        const guardianParts = this.db
          .prepare(
            `SELECT guardian_id FROM conversation_participants
             WHERE tenant_id = ? AND conversation_id = ? AND participant_type = 'guardian' AND guardian_id IS NOT NULL`
          )
          .all(ctx.tenantId, conversationId) as Array<{ guardian_id: string }>;
        for (const gp of guardianParts) {
          const parentIds = this.getLinkedParentUserIdsForStudent(ctx.tenantId, conv.student_id, gp.guardian_id);
          for (const pid of parentIds) {
            if (pid === ctx.userId || notified.has(pid)) continue;
            notified.add(pid);
            this.createNotification({
              tenantId: ctx.tenantId,
              recipientUserId: pid,
              type: 'message_reply',
              title: `Réponse : ${conv.subject}`,
              description: `${ctx.fullName} : ${preview}`,
              targetPage: 'comm_messages',
              targetSubTab: 'messages',
              targetId: conversationId,
            });
          }
        }
      }
    });

    return this.getConversationDetail(ctx, conversationId, true);
  }

  updateConversationState(
    ctx: SchoolActorContext,
    conversationId: string,
    input: { isArchived?: boolean; markUnread?: boolean }
  ) {
    const { me } = this.assertConversationParticipant(ctx, conversationId);
    const nowIso = new Date().toISOString();

    if (input.isArchived !== undefined) {
      this.db
        .prepare(
          `UPDATE conversation_participants SET is_archived = ? WHERE id = ? AND tenant_id = ?`
        )
        .run(input.isArchived ? 1 : 0, me.id, ctx.tenantId);
    }

    if (input.markUnread !== undefined) {
      this.db
        .prepare(
          `UPDATE conversation_participants
           SET unread_count = ?, last_read_at = CASE WHEN ? = 0 THEN ? ELSE last_read_at END
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          input.markUnread ? Math.max(1, me.unread_count || 1) : 0,
          input.markUnread ? 1 : 0,
          nowIso,
          me.id,
          ctx.tenantId
        );
    }

    return { ok: true };
  }

  // =========================================================================
  // 3. MODULE COMMUNICATIONS PARENTS
  // =========================================================================

  listParentCommunications(
    ctx: SchoolActorContext,
    query: { q?: string; type?: string; channel?: string; status?: string; classId?: string }
  ) {
    const where: string[] = [`pc.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (ctx.schoolRole === 'enseignant') {
      const assigned = Array.from(this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId));
      if (assigned.length === 0) {
        return {
          items: [],
          stats: { total: 0, envoyees: 0, en_attente: 0, echecs: 0, brouillons: 0 },
          templates: PARENT_COMMUNICATION_TEMPLATES,
          capabilities: {
            emailConfigured: this.emailService.hasRealTransport(),
            smsConfigured: false,
          },
        };
      }
      where.push(
        `(pc.class_id IN (${assigned.map(() => '?').join(',')}) OR pc.created_by_user_id = ?)`
      );
      params.push(...assigned, ctx.userId);
    } else if (ctx.schoolRole === 'parent') {
      const children = this.getParentScopedChildren(ctx.tenantId, ctx.userId);
      const childIds = children.map((c) => c.student_id);
      if (childIds.length === 0) {
        return {
          items: [],
          stats: { total: 0, envoyees: 0, en_attente: 0, echecs: 0, brouillons: 0 },
          templates: PARENT_COMMUNICATION_TEMPLATES,
          capabilities: {
            emailConfigured: this.emailService.hasRealTransport(),
            smsConfigured: false,
          },
        };
      }
      where.push(
        `pc.student_id IN (${childIds.map(() => '?').join(',')}) AND pc.status = 'envoye' AND pc.channel IN ('portail_parents', 'email')`
      );
      params.push(...childIds);
    }

    const rows = this.db
      .prepare(
        `SELECT pc.*,
                st.first_name AS student_first_name, st.last_name AS student_last_name, st.student_code,
                c.name AS class_name,
                g.full_name AS guardian_name, g.relationship AS guardian_relationship,
                g.phone AS guardian_phone, g.email AS guardian_email
         FROM parent_communications pc
         JOIN students st ON st.id = pc.student_id
         JOIN guardians g ON g.id = pc.guardian_id
         LEFT JOIN classes c ON c.id = pc.class_id
         WHERE ${where.join(' AND ')}
         ORDER BY pc.created_at DESC`
      )
      .all(...params) as Array<{
      id: string;
      tenant_id: string;
      academic_year_id: string | null;
      class_id: string | null;
      student_id: string;
      guardian_id: string;
      type: ParentCommType;
      channel: ParentCommChannel;
      template_code: string | null;
      subject: string;
      message: string;
      related_entity_type: string | null;
      related_entity_id: string | null;
      related_summary: string | null;
      scheduled_at: string | null;
      sent_at: string | null;
      status: ParentCommStatus;
      error_reason: string | null;
      created_by_user_id: string;
      created_by_name: string;
      created_at: string;
      updated_at: string;
      student_first_name: string;
      student_last_name: string;
      student_code: string;
      class_name: string | null;
      guardian_name: string;
      guardian_relationship: string;
      guardian_phone: string;
      guardian_email: string | null;
    }>;

    const stats = {
      total: rows.length,
      envoyees: rows.filter((r) => r.status === 'envoye').length,
      en_attente: rows.filter((r) => r.status === 'en_attente').length,
      echecs: rows.filter((r) => r.status === 'echec').length,
      brouillons: rows.filter((r) => r.status === 'brouillon').length,
    };

    const filtered = rows.filter((r) => {
      if (query.type && query.type !== 'all' && r.type !== query.type) return false;
      if (query.channel && query.channel !== 'all' && r.channel !== query.channel) return false;
      if (query.status && query.status !== 'all' && r.status !== query.status) return false;
      if (query.classId && query.classId !== 'all' && r.class_id !== query.classId) return false;
      if (query.q && query.q.trim()) {
        const needle = query.q.trim().toLowerCase();
        const hay = `${r.student_first_name} ${r.student_last_name} ${r.student_code} ${r.guardian_name} ${r.subject} ${r.message} ${r.class_name || ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    return {
      items: filtered,
      stats,
      templates: PARENT_COMMUNICATION_TEMPLATES,
      capabilities: {
        emailConfigured: this.emailService.hasRealTransport(),
        smsConfigured: false,
      },
    };
  }

  private async resolveChannelDelivery(input: {
    id: string;
    channel: ParentCommChannel;
    guardianEmail: string | null;
    subject: string;
    message: string;
    scheduledAt: string | null;
    saveAsDraft: boolean;
  }): Promise<{ status: ParentCommStatus; sentAt: string | null; errorReason: string | null }> {
    const nowIso = new Date().toISOString();
    if (input.saveAsDraft) {
      return { status: 'brouillon', sentAt: null, errorReason: null };
    }
    if (input.scheduledAt && Date.parse(input.scheduledAt) > Date.now()) {
      return { status: 'en_attente', sentAt: null, errorReason: null };
    }

    if (input.channel === 'portail_parents') {
      return { status: 'envoye', sentAt: nowIso, errorReason: null };
    }

    if (input.channel === 'email') {
      const email = input.guardianEmail ? input.guardianEmail.trim() : '';
      if (!email || !isValidEmail(email)) {
        return {
          status: 'echec',
          sentAt: null,
          errorReason: 'Aucune adresse e-mail valide enregistrée pour ce responsable légal.',
        };
      }
      const res = await this.emailService.sendDirectEmail({
        idempotencyKey: `parent_comm:${input.id}:${Date.now()}`,
        recipientEmail: email,
        subject: input.subject,
        body: input.message,
      });
      if (res.delivered) {
        return { status: 'envoye', sentAt: nowIso, errorReason: null };
      }
      return {
        status: 'echec',
        sentAt: null,
        errorReason:
          res.error ||
          'Échec d’envoi e-mail : service SMTP/webhook non configuré ou indisponible.',
      };
    }

    // SMS : ne jamais simuler un envoi réussi
    return {
      status: 'echec',
      sentAt: null,
      errorReason:
        'Passerelle SMS non intégrée : l’envoi SMS réel n’est pas encore activé. Utilisez le canal Portail parents ou Email configuré.',
    };
  }

  private notifyParentCommunicationOutcome(
    ctx: SchoolActorContext,
    commId: string,
    status: ParentCommStatus,
    studentId: string,
    guardianId: string,
    studentName: string,
    guardianName: string,
    errorReason: string | null
  ): void {
    if (status === 'envoye') {
      this.createNotification({
        tenantId: ctx.tenantId,
        recipientUserId: ctx.userId,
        type: 'parent_communication_sent',
        title: `Communication parent envoyée (${studentName})`,
        description: `Destinataire : ${guardianName}.`,
        targetPage: 'comm_parents',
        targetSubTab: 'parents',
        targetId: commId,
      });

      const parentUserIds = this.getLinkedParentUserIdsForStudent(ctx.tenantId, studentId, guardianId);
      for (const pid of parentUserIds) {
        this.createNotification({
          tenantId: ctx.tenantId,
          recipientUserId: pid,
          type: 'parent_communication_sent',
          title: `Message de l’établissement (${studentName})`,
          description: `Une nouvelle communication scolaire a été publiée pour ${studentName}.`,
          targetPage: 'comm_parents',
          targetSubTab: 'parents',
          targetId: commId,
        });
      }
      return;
    }

    if (status === 'echec') {
      // Notifier l'émetteur et la Direction
      const targets = new Set<string>([ctx.userId]);
      const dirs = this.db
        .prepare(
          `SELECT user_id FROM school_users WHERE tenant_id = ? AND school_role = 'direction' AND status = 'active'`
        )
        .all(ctx.tenantId) as Array<{ user_id: string }>;
      for (const d of dirs) targets.add(d.user_id);

      for (const recipientUserId of targets) {
        this.createNotification({
          tenantId: ctx.tenantId,
          recipientUserId,
          type: 'parent_communication_failed',
          title: `Échec communication parent (${studentName})`,
          description: errorReason || `Impossible de joindre ${guardianName}.`,
          targetPage: 'comm_parents',
          targetSubTab: 'parents',
          targetId: commId,
        });
      }
    }
  }

  async createParentCommunication(
    ctx: SchoolActorContext,
    input: {
      studentId?: string;
      guardianId?: string;
      classId?: string | null;
      academicYearId?: string | null;
      type?: string;
      channel?: string;
      templateCode?: string | null;
      subject?: string;
      message?: string;
      relatedEntityType?: string | null;
      relatedEntityId?: string | null;
      relatedSummary?: string | null;
      scheduledAt?: string | null;
      saveAsDraft?: boolean;
    }
  ) {
    const studentId = String(input.studentId || '').trim();
    const guardianId = String(input.guardianId || '').trim();
    if (!studentId || !guardianId) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Sélectionnez un élève et un responsable légal autorisé.');
    }

    const type = (input.type || 'info_administrative') as ParentCommType;
    if (!ALLOWED_PARENT_TYPES.includes(type)) {
      throw new SaasError(400, 'INVALID_TYPE', 'Type de communication invalide.');
    }
    if (type === 'rappel_paiement' && ctx.schoolRole === 'enseignant') {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'Les rappels de paiement sont réservés à la Direction et à l’Administration.'
      );
    }

    const channel = (input.channel || 'portail_parents') as ParentCommChannel;
    if (!ALLOWED_PARENT_CHANNELS.includes(channel)) {
      throw new SaasError(400, 'INVALID_CHANNEL', 'Canal de communication invalide.');
    }

    const subject = normalizeText(input.subject, 180);
    const message = typeof input.message === 'string' ? input.message.trim().slice(0, 8000) : '';
    if (subject.length < 2 || message.length < 5) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Objet et message requis.');
    }

    const student = this.db
      .prepare(`SELECT id, first_name, last_name FROM students WHERE id = ? AND tenant_id = ?`)
      .get(studentId, ctx.tenantId) as
      | { id: string; first_name: string; last_name: string }
      | undefined;
    if (!student) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable dans cet établissement.');

    const guardian = this.db
      .prepare(
        `SELECT id, student_id, full_name, email, phone FROM guardians WHERE id = ? AND student_id = ? AND tenant_id = ?`
      )
      .get(guardianId, studentId, ctx.tenantId) as
      | { id: string; student_id: string; full_name: string; email: string | null; phone: string }
      | undefined;
    if (!guardian) {
      throw new SaasError(
        403,
        'GUARDIAN_NOT_AUTHORIZED',
        'Ce responsable légal n’est pas rattaché à cet élève dans votre établissement.'
      );
    }

    const activeEnrollment = this.db
      .prepare(
        `SELECT class_id, academic_year_id FROM enrollments
         WHERE tenant_id = ? AND student_id = ? AND status != 'annulee'
         ORDER BY updated_at DESC LIMIT 1`
      )
      .get(ctx.tenantId, studentId) as { class_id: string; academic_year_id: string } | undefined;

    const classId = input.classId ? String(input.classId) : activeEnrollment?.class_id || null;
    const academicYearId = input.academicYearId
      ? String(input.academicYearId)
      : activeEnrollment?.academic_year_id || null;

    if (classId) {
      const cls = this.db
        .prepare(`SELECT id FROM classes WHERE id = ? AND tenant_id = ?`)
        .get(classId, ctx.tenantId);
      if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
    }

    if (ctx.schoolRole === 'enseignant') {
      const assigned = this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId);
      if (!classId || !assigned.has(classId)) {
        throw new SaasError(
          403,
          'FORBIDDEN_CLASS_SCOPE',
          'Vous ne pouvez communiquer qu’avec les responsables des élèves de vos classes.'
        );
      }
    }

    const scheduledAt = input.scheduledAt ? String(input.scheduledAt).trim() : null;
    if (scheduledAt && Number.isNaN(Date.parse(scheduledAt))) {
      throw new SaasError(400, 'INVALID_SCHEDULED_AT', 'Date d’envoi programmée invalide.');
    }

    const id = generateId('pcomm');
    const nowIso = new Date().toISOString();

    const delivery = await this.resolveChannelDelivery({
      id,
      channel,
      guardianEmail: guardian.email,
      subject,
      message,
      scheduledAt,
      saveAsDraft: Boolean(input.saveAsDraft),
    });

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO parent_communications (
            id, tenant_id, academic_year_id, class_id, student_id, guardian_id,
            type, channel, template_code, subject, message,
            related_entity_type, related_entity_id, related_summary,
            scheduled_at, sent_at, status, error_reason,
            created_by_user_id, created_by_name, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          academicYearId,
          classId,
          studentId,
          guardianId,
          type,
          channel,
          input.templateCode ? normalizeText(input.templateCode, 40) : null,
          subject,
          message,
          input.relatedEntityType ? normalizeText(input.relatedEntityType, 40) : null,
          input.relatedEntityId ? normalizeText(input.relatedEntityId, 80) : null,
          input.relatedSummary ? normalizeText(input.relatedSummary, 200) : null,
          scheduledAt,
          delivery.sentAt,
          delivery.status,
          delivery.errorReason,
          ctx.userId,
          ctx.fullName,
          nowIso,
          nowIso
        );

      const studentName = `${student.first_name} ${student.last_name}`;
      this.notifyParentCommunicationOutcome(
        ctx,
        id,
        delivery.status,
        studentId,
        guardianId,
        studentName,
        guardian.full_name,
        delivery.errorReason
      );

      this.recordAudit(
        ctx,
        'parent_communication',
        id,
        'PARENT_COMM_CREATED',
        `Communication parent (${channel}/${delivery.status}) pour ${studentName} → ${guardian.full_name}`
      );
    });

    const created = this.listParentCommunications(ctx, {}).items.find((i) => i.id === id);
    return created;
  }

  async retryParentCommunication(
    ctx: SchoolActorContext,
    id: string,
    overrideChannel?: ParentCommChannel
  ) {
    const existing = this.db
      .prepare(
        `SELECT pc.*, st.first_name, st.last_name, g.full_name AS guardian_name, g.email AS guardian_email
         FROM parent_communications pc
         JOIN students st ON st.id = pc.student_id
         JOIN guardians g ON g.id = pc.guardian_id
         WHERE pc.id = ? AND pc.tenant_id = ?`
      )
      .get(id, ctx.tenantId) as
      | {
          id: string;
          class_id: string | null;
          channel: ParentCommChannel;
          subject: string;
          message: string;
          first_name: string;
          last_name: string;
          guardian_name: string;
          guardian_email: string | null;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'PARENT_COMM_NOT_FOUND', 'Communication parent introuvable.');

    if (ctx.schoolRole === 'enseignant') {
      const assigned = this.getTeacherScopedClassIds(ctx.tenantId, ctx.teacherId);
      if (!existing.class_id || !assigned.has(existing.class_id)) {
        throw new SaasError(403, 'FORBIDDEN_CLASS_SCOPE', 'Accès restreint à vos classes.');
      }
    }

    const nextChannel = overrideChannel || existing.channel;
    if (!ALLOWED_PARENT_CHANNELS.includes(nextChannel)) {
      throw new SaasError(400, 'INVALID_CHANNEL', 'Canal invalide.');
    }

    const delivery = await this.resolveChannelDelivery({
      id: existing.id,
      channel: nextChannel,
      guardianEmail: existing.guardian_email,
      subject: existing.subject,
      message: existing.message,
      scheduledAt: null,
      saveAsDraft: false,
    });

    const fullRow = this.db
      .prepare(`SELECT student_id, guardian_id FROM parent_communications WHERE id = ? AND tenant_id = ?`)
      .get(existing.id, ctx.tenantId) as { student_id: string; guardian_id: string };

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE parent_communications
           SET channel = ?, status = ?, sent_at = COALESCE(?, sent_at), error_reason = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          nextChannel,
          delivery.status,
          delivery.sentAt,
          delivery.errorReason,
          nowIso,
          existing.id,
          ctx.tenantId
        );

      this.notifyParentCommunicationOutcome(
        ctx,
        existing.id,
        delivery.status,
        fullRow.student_id,
        fullRow.guardian_id,
        `${existing.first_name} ${existing.last_name}`,
        existing.guardian_name,
        delivery.errorReason
      );
    });

    return this.listParentCommunications(ctx, {}).items.find((i) => i.id === id);
  }

  // =========================================================================
  // 4. NOTIFICATIONS PERSISTANTES
  // =========================================================================

  listNotifications(ctx: SchoolActorContext, query: { unreadOnly?: boolean; limit?: number }) {
    this.syncScheduledAnnouncements(ctx.tenantId);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 50));

    const unreadCountRow = this.db
      .prepare(
        `SELECT COUNT(*) AS c FROM communication_notifications
         WHERE tenant_id = ? AND recipient_user_id = ? AND is_read = 0`
      )
      .get(ctx.tenantId, ctx.userId) as { c: number };

    const where = [`tenant_id = ?`, `recipient_user_id = ?`];
    const params: (string | number)[] = [ctx.tenantId, ctx.userId];
    if (query.unreadOnly) {
      where.push(`is_read = 0`);
    }

    const items = this.db
      .prepare(
        `SELECT * FROM communication_notifications
         WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(...params, limit);

    return {
      items,
      unreadCount: unreadCountRow.c,
    };
  }

  markNotificationRead(ctx: SchoolActorContext, id: string) {
    const existing = this.db
      .prepare(
        `SELECT id FROM communication_notifications
         WHERE id = ? AND tenant_id = ? AND recipient_user_id = ?`
      )
      .get(id, ctx.tenantId, ctx.userId);
    if (!existing) throw new SaasError(404, 'NOTIFICATION_NOT_FOUND', 'Notification introuvable.');

    this.db
      .prepare(
        `UPDATE communication_notifications
         SET is_read = 1, read_at = COALESCE(read_at, ?)
         WHERE id = ? AND tenant_id = ? AND recipient_user_id = ?`
      )
      .run(new Date().toISOString(), id, ctx.tenantId, ctx.userId);
    return { ok: true };
  }

  markAllNotificationsRead(ctx: SchoolActorContext) {
    this.db
      .prepare(
        `UPDATE communication_notifications
         SET is_read = 1, read_at = COALESCE(read_at, ?)
         WHERE tenant_id = ? AND recipient_user_id = ? AND is_read = 0`
      )
      .run(new Date().toISOString(), ctx.tenantId, ctx.userId);
    return { ok: true };
  }
}
