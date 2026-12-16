import type { DatabaseSync } from 'node:sqlite';
import {
  generateId,
  generateOpaqueToken,
  generateReferenceCode,
  isValidEmail,
  normalizeText,
} from './crypto.ts';
import type { TransactionalEmailService } from './emailService.ts';
import { SaasError, type AuthenticatedSession, type SaasEngine } from './saasEngine.ts';
import { buildCsvBuffer, buildXlsxBuffer } from './spreadsheetParser.ts';

export type SchoolRole = 'direction' | 'administration' | 'enseignant' | 'parent' | 'eleve';

export interface SchoolActorContext {
  userId: string;
  email: string;
  fullName: string;
  schoolRole: SchoolRole;
  teacherId: string | null;
  tenantId: string;
  schoolId: string;
  schoolName: string;
  allowedFeatures: string[];
}

function getAppBaseUrl(requestOrigin?: string): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  if (requestOrigin) {
    return requestOrigin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export class SchoolEngine {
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
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw error;
    }
  }

  requireContext(
    session: AuthenticatedSession,
    options: {
      allowedRoles?: SchoolRole[];
      requiredFeature?: string;
    } = {}
  ): SchoolActorContext {
    const base = this.saasEngine.verifySchoolAccessFromSession(session);
    if (!base.accessAllowed) {
      throw new SaasError(
        403,
        'SUBSCRIPTION_RESTRICTED',
        base.restrictionReason || 'Accès établissement suspendu ou expiré.'
      );
    }

    const schoolRole = (base.user.schoolRole || 'direction') as SchoolRole;
    if (schoolRole === 'eleve') {
      throw new SaasError(
        403,
        'PORTAL_NOT_ENABLED',
        'L’espace dédié Élèves sera activé prochainement.'
      );
    }
    if (schoolRole === 'parent') {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'Accès réservé au personnel de l’établissement. Veuillez utiliser votre Portail Parents.'
      );
    }

    if (options.allowedRoles && !options.allowedRoles.includes(schoolRole)) {
      throw new SaasError(
        403,
        'FORBIDDEN_ROLE',
        'Votre rôle ne permet pas d’effectuer cette opération.'
      );
    }

    if (options.requiredFeature && !base.allowedFeatures.includes(options.requiredFeature)) {
      throw new SaasError(
        403,
        'FEATURE_NOT_IN_PLAN',
        `Module non inclus dans votre formule (${base.subscription.planName}).`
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

  recordAudit(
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

  private getTeacherAssignedClassIds(tenantId: string, teacherId: string | null): Set<string> {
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

  private assertTeacherClassAccess(ctx: SchoolActorContext, classId: string): void {
    if (ctx.schoolRole !== 'enseignant') return;
    const assigned = this.getTeacherAssignedClassIds(ctx.tenantId, ctx.teacherId);
    if (!assigned.has(classId)) {
      throw new SaasError(
        403,
        'FORBIDDEN_CLASS_SCOPE',
        'Vous ne pouvez accéder qu’aux classes qui vous sont affectées.'
      );
    }
  }

  private assertAcademicYearMutable(tenantId: string, academicYearId: string): {
    id: string;
    name: string;
    status: string;
    start_date: string;
    end_date: string;
  } {
    const year = this.db
      .prepare(`SELECT * FROM academic_years WHERE id = ? AND tenant_id = ?`)
      .get(academicYearId, tenantId) as
      | { id: string; name: string; status: string; start_date: string; end_date: string }
      | undefined;
    if (!year) {
      throw new SaasError(404, 'YEAR_NOT_FOUND', 'Année scolaire introuvable.');
    }
    if (year.status === 'archived') {
      throw new SaasError(
        409,
        'YEAR_ARCHIVED',
        `L’année scolaire « ${year.name} » est clôturée et ne peut plus être modifiée.`
      );
    }
    return year;
  }

  // =========================================================================
  // 1. OVERVIEW / TABLEAU DE BORD DIRECTION & ÉQUIPE
  // =========================================================================

  getOverview(ctx: SchoolActorContext, academicYearId?: string) {
    const activeYear =
      (academicYearId
        ? (this.db
            .prepare(`SELECT * FROM academic_years WHERE id = ? AND tenant_id = ?`)
            .get(academicYearId, ctx.tenantId) as { id: string; name: string; status: string } | undefined)
        : undefined) ||
      (this.db
        .prepare(
          `SELECT * FROM academic_years WHERE tenant_id = ? AND status = 'active' ORDER BY start_date DESC LIMIT 1`
        )
        .get(ctx.tenantId) as { id: string; name: string; status: string } | undefined);

    const yearFilterId = activeYear?.id || null;
    const todayIso = new Date().toISOString().slice(0, 10);

    const assignedSet =
      ctx.schoolRole === 'enseignant'
        ? this.getTeacherAssignedClassIds(ctx.tenantId, ctx.teacherId)
        : null;

    let classesQuery = `SELECT id, name, level, max_capacity FROM classes WHERE tenant_id = ? AND status = 'active'`;
    const classesParams: (string | number)[] = [ctx.tenantId];
    if (yearFilterId) {
      classesQuery += ` AND academic_year_id = ?`;
      classesParams.push(yearFilterId);
    }
    const allClasses = this.db.prepare(classesQuery).all(...classesParams) as Array<{
      id: string;
      name: string;
      level: string;
      max_capacity: number;
    }>;

    const visibleClasses = assignedSet
      ? allClasses.filter((c) => assignedSet.has(c.id))
      : allClasses;

    const visibleClassIds = visibleClasses.map((c) => c.id);

    // Comptage élèves actifs (filtré pour enseignant aux classes assignées)
    let activeStudentsCount = 0;
    if (ctx.schoolRole === 'enseignant') {
      if (visibleClassIds.length > 0) {
        const placeholders = visibleClassIds.map(() => '?').join(',');
        const row = this.db
          .prepare(
            `SELECT COUNT(DISTINCT e.student_id) AS c
             FROM enrollments e
             JOIN students s ON s.id = e.student_id
             WHERE e.tenant_id = ? AND e.status = 'confirmee' AND s.status = 'active'
               AND e.class_id IN (${placeholders})`
          )
          .get(ctx.tenantId, ...visibleClassIds) as { c: number };
        activeStudentsCount = row.c;
      }
    } else {
      const row = this.db
        .prepare(`SELECT COUNT(*) AS c FROM students WHERE tenant_id = ? AND status = 'active'`)
        .get(ctx.tenantId) as { c: number };
      activeStudentsCount = row.c;
    }

    const teachersCount =
      ctx.schoolRole === 'enseignant'
        ? 1
        : (
            this.db
              .prepare(`SELECT COUNT(*) AS c FROM teachers WHERE tenant_id = ? AND status = 'active'`)
              .get(ctx.tenantId) as { c: number }
          ).c;

    // Absences & retards du jour
    let todayAbsencesCount = 0;
    let todayLateCount = 0;
    if (ctx.schoolRole !== 'enseignant' || visibleClassIds.length > 0) {
      let attSql = `SELECT status, COUNT(*) AS c FROM attendance_records WHERE tenant_id = ? AND attendance_date = ?`;
      const attParams: (string | number)[] = [ctx.tenantId, todayIso];
      if (ctx.schoolRole === 'enseignant' && visibleClassIds.length > 0) {
        attSql += ` AND class_id IN (${visibleClassIds.map(() => '?').join(',')})`;
        attParams.push(...visibleClassIds);
      }
      attSql += ` GROUP BY status`;
      const attRows = this.db.prepare(attSql).all(...attParams) as Array<{ status: string; c: number }>;
      for (const r of attRows) {
        if (r.status === 'absent') todayAbsencesCount = r.c;
        if (r.status === 'late') todayLateCount = r.c;
      }
    }

    // Finance scolarité (Direction & Administration uniquement)
    let totalCollected = 0;
    let unpaidBalance = 0;
    let overdueChargesCount = 0;
    if (ctx.schoolRole === 'direction' || ctx.schoolRole === 'administration') {
      const finRow = this.db
        .prepare(
          `SELECT
             COALESCE(SUM(paid_amount), 0) AS collected,
             COALESCE(SUM(CASE WHEN status IN ('unpaid', 'partial') THEN MAX(0, net_amount - paid_amount) ELSE 0 END), 0) AS remaining,
             SUM(CASE WHEN status IN ('unpaid', 'partial') AND due_date < ? THEN 1 ELSE 0 END) AS overdue_cnt
           FROM student_charges
           WHERE tenant_id = ? AND status != 'cancelled'`
        )
        .get(todayIso, ctx.tenantId) as {
        collected: number;
        remaining: number;
        overdue_cnt: number | null;
      };
      totalCollected = Math.round((finRow.collected || 0) * 100) / 100;
      unpaidBalance = Math.round((finRow.remaining || 0) * 100) / 100;
      overdueChargesCount = finRow.overdue_cnt || 0;
    }

    // Répartition des effectifs par classe (données réelles calculées)
    const classDistribution = visibleClasses.map((cls) => {
      const enrolledRow = this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM enrollments WHERE tenant_id = ? AND class_id = ? AND status = 'confirmee'`
        )
        .get(ctx.tenantId, cls.id) as { c: number };
      return {
        classId: cls.id,
        className: cls.name,
        level: cls.level,
        enrolled: enrolledRow.c,
        capacity: cls.max_capacity,
      };
    });

    // Tendance présence 7 derniers jours enregistrés
    let attendanceTrendSql = `
      SELECT attendance_date AS date,
             SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_count,
             SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
             SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) AS late_count
      FROM attendance_records
      WHERE tenant_id = ?`;
    const trendParams: (string | number)[] = [ctx.tenantId];
    if (ctx.schoolRole === 'enseignant') {
      if (visibleClassIds.length === 0) {
        attendanceTrendSql += ` AND 1 = 0`;
      } else {
        attendanceTrendSql += ` AND class_id IN (${visibleClassIds.map(() => '?').join(',')})`;
        trendParams.push(...visibleClassIds);
      }
    }
    attendanceTrendSql += ` GROUP BY attendance_date ORDER BY attendance_date DESC LIMIT 7`;
    const attendanceTrend = (
      this.db.prepare(attendanceTrendSql).all(...trendParams) as Array<{
        date: string;
        present_count: number;
        absent_count: number;
        late_count: number;
      }>
    ).reverse();

    const recentActivities =
      ctx.schoolRole === 'enseignant'
        ? this.db
            .prepare(
              `SELECT * FROM school_audit_logs WHERE tenant_id = ? AND actor_user_id = ? ORDER BY created_at DESC LIMIT 12`
            )
            .all(ctx.tenantId, ctx.userId)
        : this.db
            .prepare(
              `SELECT * FROM school_audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 12`
            )
            .all(ctx.tenantId);

    const pendingEnrollments =
      ctx.schoolRole === 'enseignant'
        ? 0
        : (
            this.db
              .prepare(
                `SELECT COUNT(*) AS c FROM enrollments WHERE tenant_id = ? AND status IN ('brouillon', 'en_attente')`
              )
              .get(ctx.tenantId) as { c: number }
          ).c;

    // Alertes réelles et éléments à finaliser
    const alerts: Array<{
      id: string;
      severity: 'info' | 'warning' | 'danger';
      title: string;
      detail: string;
      targetPage: string;
    }> = [];
    let classesWithoutHomeroom = 0;
    let teachersWithoutClasses = 0;
    let studentsWithoutEnrollment = 0;
    let subjectsUnassigned = 0;

    if (ctx.schoolRole !== 'enseignant') {
      if (!activeYear) {
        alerts.push({
          id: 'no_active_year',
          severity: 'danger',
          title: 'Aucune année scolaire active',
          detail: 'Créez ou activez une année scolaire pour inscrire les élèves et organiser les classes.',
          targetPage: 'academic_years',
        });
      }

      const nearFull = classDistribution.filter((c) => c.capacity > 0 && c.enrolled / c.capacity >= 0.9);
      if (nearFull.length > 0) {
        const names = nearFull.slice(0, 3).map((c) => `${c.className} (${c.enrolled}/${c.capacity})`).join(', ');
        alerts.push({
          id: 'classes_near_capacity',
          severity: nearFull.some((c) => c.enrolled >= c.capacity) ? 'danger' : 'warning',
          title: `${nearFull.length} classe(s) proche(s) ou à capacité maximale`,
          detail: `${names}${nearFull.length > 3 ? '…' : ''}`,
          targetPage: 'classes',
        });
      }

      if (yearFilterId) {
        classesWithoutHomeroom = (
          this.db
            .prepare(
              `SELECT COUNT(*) AS c FROM classes WHERE tenant_id = ? AND academic_year_id = ? AND status = 'active' AND (homeroom_teacher_id IS NULL OR homeroom_teacher_id = '')`
            )
            .get(ctx.tenantId, yearFilterId) as { c: number }
        ).c;
        if (classesWithoutHomeroom > 0) {
          alerts.push({
            id: 'classes_no_homeroom',
            severity: 'warning',
            title: `${classesWithoutHomeroom} classe(s) sans professeur principal`,
            detail: 'Attribuez un professeur principal depuis Niveaux & Classes ou Affectations.',
            targetPage: 'classes',
          });
        }

        studentsWithoutEnrollment = (
          this.db
            .prepare(
              `SELECT COUNT(*) AS c FROM students s
               WHERE s.tenant_id = ? AND s.status = 'active'
                 AND NOT EXISTS (
                   SELECT 1 FROM enrollments e
                   WHERE e.tenant_id = s.tenant_id AND e.student_id = s.id AND e.academic_year_id = ? AND e.status != 'annulee'
                 )`
            )
            .get(ctx.tenantId, yearFilterId) as { c: number }
        ).c;

        teachersWithoutClasses = (
          this.db
            .prepare(
              `SELECT COUNT(*) AS c FROM teachers t
               WHERE t.tenant_id = ? AND t.status = 'active'
                 AND NOT EXISTS (
                   SELECT 1 FROM class_assignments ca
                   WHERE ca.tenant_id = t.tenant_id AND ca.teacher_id = t.id AND ca.academic_year_id = ?
                 )`
            )
            .get(ctx.tenantId, yearFilterId) as { c: number }
        ).c;
        if (teachersWithoutClasses > 0) {
          alerts.push({
            id: 'teachers_unassigned',
            severity: 'info',
            title: `${teachersWithoutClasses} enseignant(s) sans classe attribuée`,
            detail: 'Complétez leurs affectations pédagogiques pour l’année active.',
            targetPage: 'school_assignments',
          });
        }

        try {
          subjectsUnassigned = (
            this.db
              .prepare(
                `SELECT COUNT(*) AS c FROM subjects sub
                 WHERE sub.tenant_id = ? AND COALESCE(sub.status, 'active') = 'active'
                   AND NOT EXISTS (
                     SELECT 1 FROM subject_assignments sa
                     WHERE sa.tenant_id = sub.tenant_id AND sa.subject_id = sub.id AND sa.academic_year_id = ?
                   )
                   AND NOT EXISTS (
                     SELECT 1 FROM class_assignments ca
                     WHERE ca.tenant_id = sub.tenant_id AND ca.subject_id = sub.id AND ca.academic_year_id = ?
                   )`
              )
              .get(ctx.tenantId, yearFilterId, yearFilterId) as { c: number }
          ).c;
          if (subjectsUnassigned > 0) {
            alerts.push({
              id: 'subjects_unassigned',
              severity: 'info',
              title: `${subjectsUnassigned} matière(s) non affectée(s)`,
              detail: 'Associez chaque matière à une classe et un enseignant.',
              targetPage: 'school_subjects',
            });
          }
        } catch {
          // Table subject_assignments optionnelle
        }
      }

      if (pendingEnrollments > 0) {
        alerts.push({
          id: 'pending_enrollments',
          severity: 'warning',
          title: `${pendingEnrollments} inscription(s) en attente de validation`,
          detail: 'Confirmez ou complétez les dossiers en cours dans le module Inscriptions.',
          targetPage: 'enrollments',
        });
      }
    }

    return {
      activeAcademicYear: activeYear || null,
      kpis: {
        activeStudents: activeStudentsCount,
        activeTeachers: teachersCount,
        activeClasses: visibleClasses.length,
        todayAbsences: todayAbsencesCount,
        todayLate: todayLateCount,
        totalCollected,
        unpaidBalance,
        overdueChargesCount,
        pendingEnrollments,
      },
      classDistribution,
      attendanceTrend,
      recentActivities,
      alerts,
      pendingToFinalize: {
        pendingEnrollments,
        classesWithoutHomeroom,
        teachersWithoutClasses,
        studentsWithoutEnrollment,
        subjectsUnassigned,
      },
    };
  }

  // =========================================================================
  // 2. PARAMÈTRES ÉTABLISSEMENT & ANNÉES SCOLAIRES
  // =========================================================================

  getSettings(ctx: SchoolActorContext) {
    const school = this.db
      .prepare(
        `SELECT name, city, phone, admin_email, contact_name, institution_type, organization_structure, settings_json
         FROM schools WHERE tenant_id = ?`
      )
      .get(ctx.tenantId) as {
      name: string;
      city: string | null;
      phone: string | null;
      admin_email: string;
      contact_name: string;
      institution_type: string;
      organization_structure?: string | null;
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
      logoUrl: String(parsed.logoUrl || ''),
      currency: String(parsed.currency || 'MAD'),
      institutionType: school.institution_type || 'primaire_college_lycee',
      organizationStructure: school.organization_structure || 'etablissement_unique',
      adminManagerName: String(parsed.adminManagerName || school.contact_name || ''),
      levels: Array.isArray(parsed.levels)
        ? (parsed.levels as string[])
        : ['Primaire', 'Collège', 'Lycée'],
      enabledFeeCategories: Array.isArray(parsed.enabledFeeCategories)
        ? (parsed.enabledFeeCategories as string[])
        : ['inscription', 'mensualite', 'transport', 'cantine'],
      estimatedStudents: parsed.estimatedStudents || null,
    };
  }

  updateSettings(
    ctx: SchoolActorContext,
    input: {
      name?: string;
      address?: string;
      city?: string;
      phone?: string;
      contactEmail?: string;
      website?: string;
      logoUrl?: string;
      currency?: string;
      institutionType?: string;
      adminManagerName?: string;
      levels?: string[];
      enabledFeeCategories?: string[];
    }
  ) {
    const existing = this.db
      .prepare(`SELECT name, city, phone, contact_name, institution_type, settings_json FROM schools WHERE tenant_id = ?`)
      .get(ctx.tenantId) as {
      name: string;
      city: string | null;
      phone: string | null;
      contact_name: string;
      institution_type: string;
      settings_json: string;
    };
    const prevSettings = JSON.parse(existing.settings_json || '{}') as Record<string, unknown>;

    const nextName = normalizeText(input.name, 160) || existing.name;
    const nextCity = input.city !== undefined ? normalizeText(input.city, 80) : existing.city;
    const nextPhone = input.phone !== undefined ? normalizeText(input.phone, 40) : existing.phone;
    const nextContactName =
      input.adminManagerName !== undefined
        ? normalizeText(input.adminManagerName, 120) || existing.contact_name
        : existing.contact_name;
    const nextInstitutionType =
      input.institutionType !== undefined
        ? normalizeText(input.institutionType, 60) || existing.institution_type
        : existing.institution_type;

    let safeLogoUrl = String(prevSettings.logoUrl || '');
    if (input.logoUrl !== undefined) {
      const trimmedLogo = input.logoUrl.trim();
      if (trimmedLogo === '') {
        safeLogoUrl = '';
      } else if (
        trimmedLogo.startsWith('https://') ||
        trimmedLogo.startsWith('http://') ||
        /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmedLogo)
      ) {
        if (trimmedLogo.length > 260_000) {
          throw new SaasError(400, 'LOGO_TOO_LARGE', 'Le logo dépasse la taille maximale autorisée (250 Ko).');
        }
        safeLogoUrl = trimmedLogo;
      } else {
        throw new SaasError(400, 'INVALID_LOGO', 'Format de logo invalide (URL https ou image PNG/JPEG/WEBP).');
      }
    }

    const levels = Array.isArray(input.levels)
      ? input.levels.map((l) => normalizeText(l, 40)).filter(Boolean).slice(0, 15)
      : (prevSettings.levels as string[] | undefined) || ['Primaire', 'Collège', 'Lycée'];

    const enabledFeeCategories = Array.isArray(input.enabledFeeCategories)
      ? input.enabledFeeCategories.filter((c) =>
          [
            'inscription',
            'reinscription',
            'mensualite',
            'transport',
            'cantine',
            'activites',
            'fournitures',
            'autre',
          ].includes(c)
        )
      : (prevSettings.enabledFeeCategories as string[] | undefined) || [
          'inscription',
          'mensualite',
          'transport',
          'cantine',
        ];

    const nextSettings = {
      ...prevSettings,
      address: input.address !== undefined ? normalizeText(input.address, 220) : prevSettings.address || '',
      contactEmail:
        input.contactEmail !== undefined && isValidEmail(input.contactEmail.trim())
          ? input.contactEmail.trim().toLowerCase()
          : prevSettings.contactEmail || '',
      website: input.website !== undefined ? normalizeText(input.website, 160) : prevSettings.website || '',
      logoUrl: safeLogoUrl,
      currency: normalizeText(input.currency, 8) || String(prevSettings.currency || 'MAD'),
      adminManagerName: nextContactName,
      levels: levels.length > 0 ? levels : ['Primaire', 'Collège', 'Lycée'],
      enabledFeeCategories,
    };

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE schools
           SET name = ?, city = ?, phone = ?, contact_name = ?, institution_type = ?, settings_json = ?, updated_at = ?
           WHERE tenant_id = ?`
        )
        .run(
          nextName,
          nextCity || null,
          nextPhone || null,
          nextContactName,
          nextInstitutionType,
          JSON.stringify(nextSettings),
          nowIso,
          ctx.tenantId
        );
      this.recordAudit(ctx, 'settings', ctx.schoolId, 'SETTINGS_UPDATED', `Paramètres de l’établissement mis à jour`);
    });

    return this.getSettings(ctx);
  }

  listAcademicYears(ctx: SchoolActorContext) {
    const years = this.db
      .prepare(`SELECT * FROM academic_years WHERE tenant_id = ? ORDER BY start_date DESC, created_at DESC`)
      .all(ctx.tenantId) as Array<{
      id: string;
      tenant_id: string;
      name: string;
      start_date: string;
      end_date: string;
      status: 'draft' | 'active' | 'archived';
      created_at: string;
      updated_at: string;
    }>;

    const terms = this.db
      .prepare(`SELECT * FROM terms WHERE tenant_id = ? ORDER BY order_index ASC, start_date ASC`)
      .all(ctx.tenantId) as Array<{
      id: string;
      academic_year_id: string;
      name: string;
      start_date: string;
      end_date: string;
      order_index: number;
      is_closed: number;
    }>;

    return years.map((y) => ({
      ...y,
      terms: terms.filter((t) => t.academic_year_id === y.id),
    }));
  }

  createAcademicYear(
    ctx: SchoolActorContext,
    input: { name: string; startDate: string; endDate: string; activateNow?: boolean; createDefaultTerms?: boolean }
  ) {
    const name = normalizeText(input.name, 60);
    const startDate = normalizeText(input.startDate, 20);
    const endDate = normalizeText(input.endDate, 20);
    if (name.length < 4 || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom et dates valides (AAAA-MM-JJ) requis.');
    }
    if (endDate <= startDate) {
      throw new SaasError(400, 'INVALID_DATE_RANGE', 'La date de fin doit être postérieure à la date de début.');
    }

    const dup = this.db
      .prepare(`SELECT id FROM academic_years WHERE tenant_id = ? AND lower(name) = lower(?)`)
      .get(ctx.tenantId, name);
    if (dup) {
      throw new SaasError(409, 'DUPLICATE_YEAR', `L’année scolaire « ${name} » existe déjà.`);
    }

    const yearId = generateId('ay');
    const nowIso = new Date().toISOString();
    const status = input.activateNow ? 'active' : 'draft';

    this.runInTransaction(() => {
      if (status === 'active') {
        this.db
          .prepare(`UPDATE academic_years SET status = 'draft', updated_at = ? WHERE tenant_id = ? AND status = 'active'`)
          .run(nowIso, ctx.tenantId);
      }

      this.db
        .prepare(
          `INSERT INTO academic_years (id, tenant_id, name, start_date, end_date, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(yearId, ctx.tenantId, name, startDate, endDate, status, nowIso, nowIso);

      if (input.createDefaultTerms) {
        const startMs = new Date(startDate).getTime();
        const endMs = new Date(endDate).getTime();
        const span = endMs - startMs;
        const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
        const t1End = fmt(startMs + span * 0.33);
        const t2Start = fmt(startMs + span * 0.33 + 86400_000);
        const t2End = fmt(startMs + span * 0.66);
        const t3Start = fmt(startMs + span * 0.66 + 86400_000);

        const insTerm = this.db.prepare(
          `INSERT INTO terms (id, tenant_id, academic_year_id, name, start_date, end_date, order_index, is_closed, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
        );
        insTerm.run(generateId('trm'), ctx.tenantId, yearId, 'Trimestre 1', startDate, t1End, 1, nowIso);
        insTerm.run(generateId('trm'), ctx.tenantId, yearId, 'Trimestre 2', t2Start, t2End, 2, nowIso);
        insTerm.run(generateId('trm'), ctx.tenantId, yearId, 'Trimestre 3', t3Start, endDate, 3, nowIso);
      }

      this.recordAudit(ctx, 'academic_year', yearId, 'YEAR_CREATED', `Année scolaire « ${name} » créée (${status})`);
    });

    return { id: yearId, name, status };
  }

  updateAcademicYear(
    ctx: SchoolActorContext,
    yearId: string,
    input: { name?: string; startDate?: string; endDate?: string }
  ) {
    const existing = this.assertAcademicYearMutable(ctx.tenantId, yearId);
    const name = input.name !== undefined ? normalizeText(input.name, 60) : existing.name;
    const startDate = input.startDate !== undefined ? normalizeText(input.startDate, 20) : existing.start_date;
    const endDate = input.endDate !== undefined ? normalizeText(input.endDate, 20) : existing.end_date;

    if (name.length < 4 || endDate <= startDate) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom ou plage de dates incohérente.');
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(`UPDATE academic_years SET name = ?, start_date = ?, end_date = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(name, startDate, endDate, nowIso, yearId, ctx.tenantId);
      this.recordAudit(ctx, 'academic_year', yearId, 'YEAR_UPDATED', `Année scolaire « ${name} » mise à jour`);
    });
    return { ok: true };
  }

  activateAcademicYear(ctx: SchoolActorContext, yearId: string) {
    const year = this.assertAcademicYearMutable(ctx.tenantId, yearId);
    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(`UPDATE academic_years SET status = 'draft', updated_at = ? WHERE tenant_id = ? AND status = 'active'`)
        .run(nowIso, ctx.tenantId);
      this.db
        .prepare(`UPDATE academic_years SET status = 'active', updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(nowIso, yearId, ctx.tenantId);
      this.recordAudit(ctx, 'academic_year', yearId, 'YEAR_ACTIVATED', `Année scolaire « ${year.name} » activée`);
    });
    return { ok: true };
  }

  archiveAcademicYear(ctx: SchoolActorContext, yearId: string) {
    const year = this.db
      .prepare(`SELECT id, name, status FROM academic_years WHERE id = ? AND tenant_id = ?`)
      .get(yearId, ctx.tenantId) as { id: string; name: string; status: string } | undefined;
    if (!year) throw new SaasError(404, 'YEAR_NOT_FOUND', 'Année scolaire introuvable.');
    if (year.status === 'archived') return { ok: true };

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(`UPDATE academic_years SET status = 'archived', updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(nowIso, yearId, ctx.tenantId);
      this.db
        .prepare(`UPDATE terms SET is_closed = 1 WHERE academic_year_id = ? AND tenant_id = ?`)
        .run(yearId, ctx.tenantId);
      this.recordAudit(ctx, 'academic_year', yearId, 'YEAR_ARCHIVED', `Année scolaire « ${year.name} » clôturée et archivée`);
    });
    return { ok: true };
  }

  deleteAcademicYear(ctx: SchoolActorContext, yearId: string) {
    const year = this.db
      .prepare(`SELECT id, name, status FROM academic_years WHERE id = ? AND tenant_id = ?`)
      .get(yearId, ctx.tenantId) as { id: string; name: string; status: string } | undefined;
    if (!year) throw new SaasError(404, 'YEAR_NOT_FOUND', 'Année scolaire introuvable.');

    const countOf = (sql: string) => {
      try {
        return (this.db.prepare(sql).get(ctx.tenantId, yearId) as { c: number } | undefined)?.c || 0;
      } catch {
        return 0;
      }
    };
    const reasons: string[] = [];
    const clsCnt = countOf(`SELECT COUNT(*) AS c FROM classes WHERE tenant_id = ? AND academic_year_id = ?`);
    if (clsCnt > 0) reasons.push(`${clsCnt} classe(s)`);
    const enrCnt = countOf(`SELECT COUNT(*) AS c FROM enrollments WHERE tenant_id = ? AND academic_year_id = ?`);
    if (enrCnt > 0) reasons.push(`${enrCnt} inscription(s)`);
    const chgCnt = countOf(`SELECT COUNT(*) AS c FROM student_charges WHERE tenant_id = ? AND academic_year_id = ?`);
    if (chgCnt > 0) reasons.push(`${chgCnt} frais de scolarité`);
    const asmtCnt = countOf(`SELECT COUNT(*) AS c FROM assessments WHERE tenant_id = ? AND academic_year_id = ?`);
    if (asmtCnt > 0) reasons.push(`${asmtCnt} évaluation(s)`);
    const attCnt = countOf(`SELECT COUNT(*) AS c FROM attendance_records WHERE tenant_id = ? AND academic_year_id = ?`);
    if (attCnt > 0) reasons.push(`${attCnt} relevé(s) d’absence`);
    const rcCnt = countOf(`SELECT COUNT(*) AS c FROM report_cards WHERE tenant_id = ? AND academic_year_id = ?`);
    if (rcCnt > 0) reasons.push(`${rcCnt} bulletin(s)`);

    if (reasons.length > 0) {
      throw new SaasError(
        409,
        'YEAR_HAS_LINKED_DATA',
        `Suppression impossible : l’année « ${year.name} » contient encore ${reasons.join(', ')}. Archivez-la plutôt pour préserver l’historique.`
      );
    }

    this.runInTransaction(() => {
      this.db.prepare(`DELETE FROM terms WHERE academic_year_id = ? AND tenant_id = ?`).run(yearId, ctx.tenantId);
      this.db.prepare(`DELETE FROM academic_years WHERE id = ? AND tenant_id = ?`).run(yearId, ctx.tenantId);
      this.recordAudit(ctx, 'academic_year', yearId, 'YEAR_DELETED', `Année scolaire « ${year.name} » supprimée`);
    });
    return { ok: true };
  }

  private assertNoTermOverlap(tenantId: string, yearId: string, startDate: string, endDate: string, excludeTermId?: string) {
    const others = this.db
      .prepare(`SELECT id, name, start_date, end_date FROM terms WHERE tenant_id = ? AND academic_year_id = ?`)
      .all(tenantId, yearId) as Array<{ id: string; name: string; start_date: string; end_date: string }>;
    for (const o of others) {
      if (excludeTermId && o.id === excludeTermId) continue;
      if (!(endDate < o.start_date || startDate > o.end_date)) {
        throw new SaasError(
          409,
          'TERM_OVERLAP',
          `Les dates saisies (${startDate} → ${endDate}) chevauchent la période « ${o.name} » (${o.start_date} → ${o.end_date}).`
        );
      }
    }
  }

  createTerm(
    ctx: SchoolActorContext,
    yearId: string,
    input: { name: string; startDate: string; endDate: string; orderIndex?: number }
  ) {
    const year = this.assertAcademicYearMutable(ctx.tenantId, yearId);
    const name = normalizeText(input.name, 60);
    const startDate = normalizeText(input.startDate, 20);
    const endDate = normalizeText(input.endDate, 20);
    if (name.length < 2 || !startDate || !endDate || endDate <= startDate) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Période invalide (libellé requis et date de fin postérieure au début).');
    }
    if (startDate < year.start_date || endDate > year.end_date) {
      throw new SaasError(
        400,
        'TERM_OUT_OF_YEAR',
        `La période doit être comprise entre ${year.start_date} et ${year.end_date}.`
      );
    }
    this.assertNoTermOverlap(ctx.tenantId, yearId, startDate, endDate);

    const dup = this.db
      .prepare(`SELECT id FROM terms WHERE tenant_id = ? AND academic_year_id = ? AND lower(name) = lower(?)`)
      .get(ctx.tenantId, yearId, name);
    if (dup) {
      throw new SaasError(409, 'DUPLICATE_TERM', `Une période nommée « ${name} » existe déjà sur cette année.`);
    }

    const id = generateId('trm');
    const nowIso = new Date().toISOString();
    const orderIndex = Math.max(1, Math.min(12, Number(input.orderIndex) || 1));

    this.db
      .prepare(
        `INSERT INTO terms (id, tenant_id, academic_year_id, name, start_date, end_date, order_index, is_closed, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(id, ctx.tenantId, yearId, name, startDate, endDate, orderIndex, nowIso);
    this.recordAudit(ctx, 'term', id, 'TERM_CREATED', `Période « ${name} » ajoutée à ${year.name}`);
    return { id };
  }

  updateTerm(
    ctx: SchoolActorContext,
    termId: string,
    input: { isClosed?: boolean; name?: string; startDate?: string; endDate?: string; orderIndex?: number }
  ) {
    const term = this.db
      .prepare(
        `SELECT t.*, ay.status AS year_status, ay.start_date AS year_start, ay.end_date AS year_end
         FROM terms t JOIN academic_years ay ON ay.id = t.academic_year_id
         WHERE t.id = ? AND t.tenant_id = ?`
      )
      .get(termId, ctx.tenantId) as
      | {
          id: string;
          academic_year_id: string;
          name: string;
          start_date: string;
          end_date: string;
          order_index: number;
          year_status: string;
          year_start: string;
          year_end: string;
          is_closed: number;
        }
      | undefined;
    if (!term) throw new SaasError(404, 'TERM_NOT_FOUND', 'Période introuvable.');
    if (term.year_status === 'archived') {
      throw new SaasError(409, 'YEAR_ARCHIVED', 'Impossible de modifier une période d’une année clôturée.');
    }

    const nextClosed = input.isClosed !== undefined ? (input.isClosed ? 1 : 0) : term.is_closed;
    const nextName = input.name !== undefined ? normalizeText(input.name, 60) : term.name;
    const nextStart = input.startDate !== undefined ? normalizeText(input.startDate, 20) : term.start_date;
    const nextEnd = input.endDate !== undefined ? normalizeText(input.endDate, 20) : term.end_date;
    const nextOrder = input.orderIndex !== undefined ? Math.max(1, Math.min(12, Number(input.orderIndex) || 1)) : term.order_index;

    if (nextName.length < 2 || !nextStart || !nextEnd || nextEnd <= nextStart) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Période invalide.');
    }
    if (nextStart < term.year_start || nextEnd > term.year_end) {
      throw new SaasError(
        400,
        'TERM_OUT_OF_YEAR',
        `La période doit être comprise entre ${term.year_start} et ${term.year_end}.`
      );
    }
    if (input.startDate !== undefined || input.endDate !== undefined) {
      this.assertNoTermOverlap(ctx.tenantId, term.academic_year_id, nextStart, nextEnd, termId);
    }

    this.db
      .prepare(`UPDATE terms SET name = ?, start_date = ?, end_date = ?, order_index = ?, is_closed = ? WHERE id = ? AND tenant_id = ?`)
      .run(nextName, nextStart, nextEnd, nextOrder, nextClosed, termId, ctx.tenantId);
    this.recordAudit(ctx, 'term', termId, 'TERM_UPDATED', `Période « ${nextName} » mise à jour`);
    return { ok: true };
  }

  deleteTerm(ctx: SchoolActorContext, termId: string) {
    const term = this.db
      .prepare(
        `SELECT t.id, t.name, ay.status AS year_status FROM terms t JOIN academic_years ay ON ay.id = t.academic_year_id WHERE t.id = ? AND t.tenant_id = ?`
      )
      .get(termId, ctx.tenantId) as { id: string; name: string; year_status: string } | undefined;
    if (!term) throw new SaasError(404, 'TERM_NOT_FOUND', 'Période introuvable.');
    if (term.year_status === 'archived') {
      throw new SaasError(409, 'YEAR_ARCHIVED', 'Impossible de supprimer une période d’une année archivée.');
    }

    const countOf = (sql: string) => {
      try {
        return (this.db.prepare(sql).get(ctx.tenantId, termId) as { c: number } | undefined)?.c || 0;
      } catch {
        return 0;
      }
    };
    const reasons: string[] = [];
    const asmt = countOf(`SELECT COUNT(*) AS c FROM assessments WHERE tenant_id = ? AND term_id = ?`);
    if (asmt > 0) reasons.push(`${asmt} évaluation(s)`);
    const rc = countOf(`SELECT COUNT(*) AS c FROM report_cards WHERE tenant_id = ? AND term_id = ?`);
    if (rc > 0) reasons.push(`${rc} bulletin(s)`);
    const resCnt = countOf(`SELECT COUNT(*) AS c FROM academic_results WHERE tenant_id = ? AND term_id = ?`);
    if (resCnt > 0) reasons.push(`${resCnt} résultat(s)`);

    if (reasons.length > 0) {
      throw new SaasError(
        409,
        'TERM_IN_USE',
        `Suppression impossible : la période « ${term.name} » est liée à ${reasons.join(', ')}. Clôturez-la plutôt.`
      );
    }

    this.db.prepare(`DELETE FROM terms WHERE id = ? AND tenant_id = ?`).run(termId, ctx.tenantId);
    this.recordAudit(ctx, 'term', termId, 'TERM_DELETED', `Période « ${term.name} » supprimée`);
    return { ok: true };
  }

  // =========================================================================
  // 3. CLASSES
  // =========================================================================

  listClasses(ctx: SchoolActorContext, academicYearId?: string) {
    let sql = `
      SELECT c.*, ay.name AS academic_year_name, ay.status AS academic_year_status,
             t.first_name || ' ' || t.last_name AS homeroom_teacher_name,
             (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status = 'confirmee') AS enrolled_count
      FROM classes c
      JOIN academic_years ay ON ay.id = c.academic_year_id
      LEFT JOIN teachers t ON t.id = c.homeroom_teacher_id
      WHERE c.tenant_id = ?`;
    const params: (string | number)[] = [ctx.tenantId];

    if (academicYearId) {
      sql += ` AND c.academic_year_id = ?`;
      params.push(academicYearId);
    }

    if (ctx.schoolRole === 'enseignant') {
      const assigned = Array.from(this.getTeacherAssignedClassIds(ctx.tenantId, ctx.teacherId));
      if (assigned.length === 0) return [];
      sql += ` AND c.id IN (${assigned.map(() => '?').join(',')})`;
      params.push(...assigned);
    }

    sql += ` ORDER BY ay.start_date DESC, c.level ASC, c.name ASC`;
    return this.db.prepare(sql).all(...params);
  }

  createClass(
    ctx: SchoolActorContext,
    input: {
      academicYearId: string;
      name: string;
      level: string;
      sectionGroup?: string;
      maxCapacity?: number;
      homeroomTeacherId?: string | null;
    }
  ) {
    this.assertAcademicYearMutable(ctx.tenantId, input.academicYearId);
    const name = normalizeText(input.name, 80);
    const level = normalizeText(input.level, 60);
    const sectionGroup = normalizeText(input.sectionGroup, 40);
    const maxCapacity = Math.max(1, Math.min(500, Number(input.maxCapacity) || 30));
    if (name.length < 2 || level.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom de classe et niveau requis.');
    }

    const dup = this.db
      .prepare(`SELECT id FROM classes WHERE tenant_id = ? AND academic_year_id = ? AND lower(name) = lower(?)`)
      .get(ctx.tenantId, input.academicYearId, name);
    if (dup) {
      throw new SaasError(409, 'DUPLICATE_CLASS', `La classe « ${name} » existe déjà pour cette année scolaire.`);
    }

    let homeroomId: string | null = null;
    if (input.homeroomTeacherId) {
      const teacher = this.db
        .prepare(`SELECT id FROM teachers WHERE id = ? AND tenant_id = ?`)
        .get(input.homeroomTeacherId, ctx.tenantId) as { id: string } | undefined;
      if (!teacher) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant principal introuvable.');
      homeroomId = teacher.id;
    }

    const id = generateId('cls');
    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO classes (
            id, tenant_id, academic_year_id, name, level, section_group, max_capacity, homeroom_teacher_id, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          input.academicYearId,
          name,
          level,
          sectionGroup || null,
          maxCapacity,
          homeroomId,
          nowIso,
          nowIso
        );
      this.recordAudit(ctx, 'class', id, 'CLASS_CREATED', `Classe « ${name} » (${level}, capacité ${maxCapacity}) créée`);
    });
    return { id };
  }

  updateClass(
    ctx: SchoolActorContext,
    classId: string,
    input: {
      name?: string;
      level?: string;
      sectionGroup?: string;
      maxCapacity?: number;
      homeroomTeacherId?: string | null;
      status?: 'active' | 'archived';
    }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(classId, ctx.tenantId) as
      | {
          id: string;
          academic_year_id: string;
          name: string;
          level: string;
          section_group: string | null;
          max_capacity: number;
          homeroom_teacher_id: string | null;
          status: 'active' | 'archived';
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
    this.assertAcademicYearMutable(ctx.tenantId, existing.academic_year_id);

    const nextName = input.name !== undefined ? normalizeText(input.name, 80) : existing.name;
    const nextLevel = input.level !== undefined ? normalizeText(input.level, 60) : existing.level;
    const nextSection = input.sectionGroup !== undefined ? normalizeText(input.sectionGroup, 40) : existing.section_group;
    const nextCapacity = input.maxCapacity !== undefined ? Math.max(1, Math.min(500, Number(input.maxCapacity) || 30)) : existing.max_capacity;

    const enrolledCount = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM enrollments WHERE class_id = ? AND status = 'confirmee'`)
        .get(classId) as { c: number }
    ).c;
    if (nextCapacity < enrolledCount) {
      throw new SaasError(
        409,
        'CAPACITY_BELOW_ENROLLED',
        `Impossible de réduire la capacité sous ${enrolledCount} élèves déjà inscrits.`
      );
    }

    let nextHomeroom = existing.homeroom_teacher_id;
    if (input.homeroomTeacherId !== undefined) {
      if (!input.homeroomTeacherId) {
        nextHomeroom = null;
      } else {
        const teacher = this.db
          .prepare(`SELECT id FROM teachers WHERE id = ? AND tenant_id = ?`)
          .get(input.homeroomTeacherId, ctx.tenantId) as { id: string } | undefined;
        if (!teacher) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');
        nextHomeroom = teacher.id;
      }
    }

    const nextStatus = input.status === 'archived' ? 'archived' : input.status === 'active' ? 'active' : existing.status;
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE classes SET name = ?, level = ?, section_group = ?, max_capacity = ?, homeroom_teacher_id = ?, status = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          nextName,
          nextLevel,
          nextSection || null,
          nextCapacity,
          nextHomeroom,
          nextStatus,
          nowIso,
          classId,
          ctx.tenantId
        );
      this.recordAudit(ctx, 'class', classId, 'CLASS_UPDATED', `Classe « ${nextName} » mise à jour`);
    });
    return { ok: true };
  }

  getClassRoster(ctx: SchoolActorContext, classId: string) {
    const cls = this.db
      .prepare(`SELECT c.*, ay.name AS academic_year_name FROM classes c JOIN academic_years ay ON ay.id = c.academic_year_id WHERE c.id = ? AND c.tenant_id = ?`)
      .get(classId, ctx.tenantId);
    if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
    this.assertTeacherClassAccess(ctx, classId);

    const students = this.db
      .prepare(
        `SELECT s.id, s.student_code, s.internal_number, s.first_name, s.last_name, s.birth_date, s.status AS student_status,
                e.id AS enrollment_id, e.status AS enrollment_status, e.enrollment_type, e.enrolled_at
         FROM enrollments e
         JOIN students s ON s.id = e.student_id
         WHERE e.tenant_id = ? AND e.class_id = ? AND e.status != 'annulee'
         ORDER BY s.last_name ASC, s.first_name ASC`
      )
      .all(ctx.tenantId, classId);

    const teachers = this.db
      .prepare(
        `SELECT ca.id, t.id AS teacher_id, t.first_name, t.last_name, t.email, t.specialty,
                sub.name AS subject_name, ca.is_homeroom
         FROM class_assignments ca
         JOIN teachers t ON t.id = ca.teacher_id
         LEFT JOIN subjects sub ON sub.id = ca.subject_id
         WHERE ca.tenant_id = ? AND ca.class_id = ?`
      )
      .all(ctx.tenantId, classId);

    return { classInfo: cls, students, teachers };
  }

  deleteClass(ctx: SchoolActorContext, classId: string) {
    const cls = this.db
      .prepare(`SELECT id, name FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(classId, ctx.tenantId) as { id: string; name: string } | undefined;
    if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');

    const countOf = (sql: string) => {
      try {
        return (this.db.prepare(sql).get(ctx.tenantId, classId) as { c: number } | undefined)?.c || 0;
      } catch {
        return 0;
      }
    };
    const reasons: string[] = [];
    const enr = countOf(`SELECT COUNT(*) AS c FROM enrollments WHERE tenant_id = ? AND class_id = ?`);
    if (enr > 0) reasons.push(`${enr} inscription(s)`);
    const att = countOf(`SELECT COUNT(*) AS c FROM attendance_records WHERE tenant_id = ? AND class_id = ?`);
    if (att > 0) reasons.push(`${att} relevé(s) d’absence`);
    const asg = countOf(`SELECT COUNT(*) AS c FROM class_assignments WHERE tenant_id = ? AND class_id = ?`);
    if (asg > 0) reasons.push(`${asg} affectation(s) enseignant`);
    const sba = countOf(`SELECT COUNT(*) AS c FROM subject_assignments WHERE tenant_id = ? AND class_id = ?`);
    if (sba > 0) reasons.push(`${sba} matière(s)/coefficient(s)`);
    const asmt = countOf(`SELECT COUNT(*) AS c FROM assessments WHERE tenant_id = ? AND class_id = ?`);
    if (asmt > 0) reasons.push(`${asmt} évaluation(s)`);
    const tt = countOf(`SELECT COUNT(*) AS c FROM timetable_sessions WHERE tenant_id = ? AND class_id = ?`);
    if (tt > 0) reasons.push(`${tt} séance(s) d’emploi du temps`);

    if (reasons.length > 0) {
      throw new SaasError(
        409,
        'CLASS_IN_USE',
        `Suppression impossible : la classe « ${cls.name} » est liée à ${reasons.join(', ')}. Archivez-la plutôt.`
      );
    }

    this.db.prepare(`DELETE FROM classes WHERE id = ? AND tenant_id = ?`).run(classId, ctx.tenantId);
    this.recordAudit(ctx, 'class', classId, 'CLASS_DELETED', `Classe « ${cls.name} » supprimée`);
    return { ok: true };
  }

  // =========================================================================
  // 4. ÉLÈVES & RESPONSABLES LÉGAUX
  // =========================================================================

  listStudents(
    ctx: SchoolActorContext,
    query: {
      q?: string;
      status?: string;
      classId?: string;
      level?: string;
      enrollmentStatus?: string;
      academicYearId?: string;
      page?: number;
      pageSize?: number;
    }
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.max(1, Math.min(200, Number(query.pageSize) || 20));
    const offset = (page - 1) * pageSize;

    const where: string[] = [`s.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (ctx.schoolRole === 'enseignant') {
      const assigned = Array.from(this.getTeacherAssignedClassIds(ctx.tenantId, ctx.teacherId));
      if (assigned.length === 0) {
        return { items: [], total: 0, page, pageSize };
      }
      where.push(
        `EXISTS (SELECT 1 FROM enrollments e_scope WHERE e_scope.student_id = s.id AND e_scope.tenant_id = s.tenant_id AND e_scope.status != 'annulee' AND e_scope.class_id IN (${assigned
          .map(() => '?')
          .join(',')}))`
      );
      params.push(...assigned);
    }

    if (query.q && query.q.trim()) {
      const like = `%${query.q.trim()}%`;
      where.push(`(s.first_name LIKE ? OR s.last_name LIKE ? OR (s.first_name || ' ' || s.last_name) LIKE ? OR (s.last_name || ' ' || s.first_name) LIKE ? OR s.student_code LIKE ? OR COALESCE(s.internal_number,'') LIKE ?)`);
      params.push(like, like, like, like, like, like);
    }

    if (query.status && query.status !== 'all') {
      where.push(`s.status = ?`);
      params.push(query.status);
    }

    if (query.classId && query.classId !== 'all') {
      where.push(
        `EXISTS (SELECT 1 FROM enrollments ef WHERE ef.student_id = s.id AND ef.tenant_id = s.tenant_id AND ef.class_id = ? AND ef.status != 'annulee')`
      );
      params.push(query.classId);
    }

    if (query.level && query.level !== 'all') {
      where.push(
        `EXISTS (SELECT 1 FROM enrollments el JOIN classes cl ON cl.id = el.class_id WHERE el.student_id = s.id AND el.tenant_id = s.tenant_id AND el.status != 'annulee' AND lower(cl.level) = lower(?))`
      );
      params.push(query.level);
    }

    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(
        `EXISTS (SELECT 1 FROM enrollments ey WHERE ey.student_id = s.id AND ey.tenant_id = s.tenant_id AND ey.academic_year_id = ? AND ey.status != 'annulee')`
      );
      params.push(query.academicYearId);
    }

    if (query.enrollmentStatus && query.enrollmentStatus !== 'all') {
      if (query.enrollmentStatus === 'none') {
        where.push(
          `NOT EXISTS (SELECT 1 FROM enrollments en WHERE en.student_id = s.id AND en.tenant_id = s.tenant_id AND en.status != 'annulee')`
        );
      } else {
        where.push(
          `EXISTS (SELECT 1 FROM enrollments es WHERE es.student_id = s.id AND es.tenant_id = s.tenant_id AND es.status = ?)`
        );
        params.push(query.enrollmentStatus);
      }
    }

    const whereSql = where.join(' AND ');
    const totalRow = this.db
      .prepare(`SELECT COUNT(*) AS c FROM students s WHERE ${whereSql}`)
      .get(...params) as { c: number };

    const items = this.db
      .prepare(
        `SELECT s.*,
          (SELECT c.name FROM enrollments e2 JOIN classes c ON c.id = e2.class_id WHERE e2.student_id = s.id AND e2.status != 'annulee' ORDER BY e2.updated_at DESC LIMIT 1) AS current_class_name,
          (SELECT c.level FROM enrollments e2 JOIN classes c ON c.id = e2.class_id WHERE e2.student_id = s.id AND e2.status != 'annulee' ORDER BY e2.updated_at DESC LIMIT 1) AS current_level,
          (SELECT ay.name FROM enrollments e2 JOIN academic_years ay ON ay.id = e2.academic_year_id WHERE e2.student_id = s.id AND e2.status != 'annulee' ORDER BY e2.updated_at DESC LIMIT 1) AS current_academic_year_name,
          (SELECT e2.status FROM enrollments e2 WHERE e2.student_id = s.id AND e2.status != 'annulee' ORDER BY e2.updated_at DESC LIMIT 1) AS current_enrollment_status,
          (SELECT e2.class_id FROM enrollments e2 WHERE e2.student_id = s.id AND e2.status != 'annulee' ORDER BY e2.updated_at DESC LIMIT 1) AS current_class_id,
          (SELECT g.full_name || ' (' || g.phone || ')' FROM guardians g WHERE g.student_id = s.id ORDER BY g.is_primary DESC, g.created_at ASC LIMIT 1) AS primary_guardian,
          (SELECT COUNT(*) FROM guardians g WHERE g.student_id = s.id AND g.tenant_id = s.tenant_id) AS guardians_count
         FROM students s
         WHERE ${whereSql}
         ORDER BY s.created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset);

    return { items, total: totalRow.c, page, pageSize };
  }

  getStudentDetail(ctx: SchoolActorContext, studentId: string) {
    const student = this.db
      .prepare(`SELECT * FROM students WHERE id = ? AND tenant_id = ?`)
      .get(studentId, ctx.tenantId) as { id: string; student_code: string } | undefined;
    if (!student) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');

    if (ctx.schoolRole === 'enseignant') {
      const assigned = Array.from(this.getTeacherAssignedClassIds(ctx.tenantId, ctx.teacherId));
      if (assigned.length === 0) {
        throw new SaasError(403, 'FORBIDDEN_STUDENT_SCOPE', 'Accès élève restreint.');
      }
      const allowed = this.db
        .prepare(
          `SELECT id FROM enrollments WHERE tenant_id = ? AND student_id = ? AND status != 'annulee' AND class_id IN (${assigned
            .map(() => '?')
            .join(',')}) LIMIT 1`
        )
        .get(ctx.tenantId, studentId, ...assigned);
      if (!allowed) {
        throw new SaasError(403, 'FORBIDDEN_STUDENT_SCOPE', 'Cet élève n’est pas affecté à vos classes.');
      }
    }

    const guardians = this.db
      .prepare(`SELECT * FROM guardians WHERE tenant_id = ? AND student_id = ? ORDER BY is_primary DESC`)
      .all(ctx.tenantId, studentId);

    const enrollments = this.db
      .prepare(
        `SELECT e.*, ay.name AS academic_year_name, c.name AS class_name, c.level AS class_level
         FROM enrollments e
         JOIN academic_years ay ON ay.id = e.academic_year_id
         JOIN classes c ON c.id = e.class_id
         WHERE e.tenant_id = ? AND e.student_id = ?
         ORDER BY e.created_at DESC`
      )
      .all(ctx.tenantId, studentId);

    const attendanceSummary = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END), 0) AS present_count,
           COALESCE(SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END), 0) AS absent_count,
           COALESCE(SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END), 0) AS late_count
         FROM attendance_records WHERE tenant_id = ? AND student_id = ?`
      )
      .get(ctx.tenantId, studentId);

    const attendanceRecords = this.db
      .prepare(
        `SELECT ar.id, ar.attendance_date, ar.status, ar.reason, ar.justified, c.name AS class_name, ar.recorded_by_name
         FROM attendance_records ar
         LEFT JOIN classes c ON c.id = ar.class_id
         WHERE ar.tenant_id = ? AND ar.student_id = ?
         ORDER BY ar.attendance_date DESC
         LIMIT 50`
      )
      .all(ctx.tenantId, studentId);

    let grades: unknown[] = [];
    try {
      grades = this.db
        .prepare(
          `SELECT g.id, g.score,
                  CASE WHEN g.status_flag = 'absent' THEN 1 ELSE 0 END AS absent,
                  g.observation AS comment, g.updated_at,
                  a.title AS assessment_title, a.max_scale AS max_score, a.coefficient, a.assessment_date, a.status AS assessment_status,
                  sub.name AS subject_name, t.name AS term_name
           FROM grades g
           JOIN assessments a ON a.id = g.assessment_id
           LEFT JOIN subjects sub ON sub.id = a.subject_id
           LEFT JOIN terms t ON t.id = a.term_id
           WHERE g.tenant_id = ? AND g.student_id = ?
           ORDER BY COALESCE(a.assessment_date, g.updated_at) DESC
           LIMIT 50`
        )
        .all(ctx.tenantId, studentId);
    } catch {
      grades = [];
    }

    const charges =
      ctx.schoolRole === 'enseignant'
        ? []
        : this.db
            .prepare(
              `SELECT * FROM student_charges WHERE tenant_id = ? AND student_id = ? ORDER BY due_date ASC`
            )
            .all(ctx.tenantId, studentId);

    const payments =
      ctx.schoolRole === 'enseignant'
        ? []
        : this.db
            .prepare(
              `SELECT p.id, p.amount, p.payment_method, p.payment_date, p.reference, p.recorded_by_name,
                      r.receipt_number, sc.label AS charge_label
               FROM school_payments p
               LEFT JOIN school_receipts r ON r.payment_id = p.id
               LEFT JOIN student_charges sc ON sc.id = p.charge_id
               WHERE p.tenant_id = ? AND p.student_id = ?
               ORDER BY p.payment_date DESC, p.created_at DESC
               LIMIT 50`
            )
            .all(ctx.tenantId, studentId);

    let documents: unknown[] = [];
    if (ctx.schoolRole !== 'enseignant') {
      try {
        documents = this.db
          .prepare(
            `SELECT id, reference_code, document_type, title, status, created_by_name, created_at
             FROM generated_documents
             WHERE tenant_id = ? AND student_id = ?
             ORDER BY created_at DESC
             LIMIT 30`
          )
          .all(ctx.tenantId, studentId);
      } catch {
        documents = [];
      }
    }

    const history = this.db
      .prepare(
        `SELECT id, actor_email, actor_role, entity_type, action, summary, created_at
         FROM school_audit_logs
         WHERE tenant_id = ? AND (entity_id = ? OR summary LIKE ?)
         ORDER BY created_at DESC
         LIMIT 40`
      )
      .all(ctx.tenantId, studentId, `%${student.student_code}%`);

    return {
      student,
      guardians,
      enrollments,
      attendanceSummary,
      attendanceRecords,
      grades,
      charges,
      payments,
      documents,
      history,
    };
  }

  deleteStudent(ctx: SchoolActorContext, studentId: string) {
    const student = this.db
      .prepare(`SELECT id, first_name, last_name, student_code FROM students WHERE id = ? AND tenant_id = ?`)
      .get(studentId, ctx.tenantId) as
      | { id: string; first_name: string; last_name: string; student_code: string }
      | undefined;
    if (!student) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');

    const countOf = (sql: string) => {
      try {
        return (this.db.prepare(sql).get(ctx.tenantId, studentId) as { c: number } | undefined)?.c || 0;
      } catch {
        return 0;
      }
    };
    const reasons: string[] = [];
    const enr = countOf(`SELECT COUNT(*) AS c FROM enrollments WHERE tenant_id = ? AND student_id = ?`);
    if (enr > 0) reasons.push(`${enr} inscription(s)`);
    const grd = countOf(`SELECT COUNT(*) AS c FROM grades WHERE tenant_id = ? AND student_id = ?`);
    if (grd > 0) reasons.push(`${grd} note(s)`);
    const pay = countOf(`SELECT COUNT(*) AS c FROM school_payments WHERE tenant_id = ? AND student_id = ?`);
    if (pay > 0) reasons.push(`${pay} paiement(s)`);
    const chg = countOf(`SELECT COUNT(*) AS c FROM student_charges WHERE tenant_id = ? AND student_id = ?`);
    if (chg > 0) reasons.push(`${chg} frais de scolarité`);
    const att = countOf(`SELECT COUNT(*) AS c FROM attendance_records WHERE tenant_id = ? AND student_id = ?`);
    if (att > 0) reasons.push(`${att} relevé(s) d’absence`);
    const doc = countOf(`SELECT COUNT(*) AS c FROM generated_documents WHERE tenant_id = ? AND student_id = ?`);
    if (doc > 0) reasons.push(`${doc} document(s)`);

    if (reasons.length > 0) {
      throw new SaasError(
        409,
        'STUDENT_HAS_LINKED_DATA',
        `Suppression impossible : ${student.first_name} ${student.last_name} possède ${reasons.join(', ')}. Archivez sa fiche plutôt.`
      );
    }

    this.runInTransaction(() => {
      this.db.prepare(`DELETE FROM guardians WHERE student_id = ? AND tenant_id = ?`).run(studentId, ctx.tenantId);
      this.db.prepare(`DELETE FROM students WHERE id = ? AND tenant_id = ?`).run(studentId, ctx.tenantId);
      this.recordAudit(
        ctx,
        'student',
        studentId,
        'STUDENT_DELETED',
        `Élève ${student.first_name} ${student.last_name} (${student.student_code}) supprimé`
      );
    });
    return { ok: true };
  }

  findOrCreateGuardianProfile(
    tenantId: string,
    input: { firstName?: string; lastName?: string; fullName?: string; relationship?: string; phone: string; email?: string | null },
    nowIso = new Date().toISOString()
  ): string {
    const first = normalizeText(input.firstName, 60);
    const last = normalizeText(input.lastName, 60);
    const full = normalizeText(input.fullName || `${first} ${last}`, 120);
    const parts = full.split(/\s+/).filter(Boolean);
    const resolvedFirst = first || (parts.length > 1 ? parts[0] : '');
    const resolvedLast = last || (parts.length > 1 ? parts.slice(1).join(' ') : parts[0] || '');
    const phone = normalizeText(input.phone, 40);
    const normPhone = phone.replace(/\s+/g, '');
    const email = input.email ? normalizeText(input.email, 180).toLowerCase() : '';
    const rel = normalizeText(input.relationship, 40) || 'Parent';

    if (email) {
      const byEmail = this.db
        .prepare(`SELECT id FROM guardian_profiles WHERE tenant_id = ? AND lower(trim(COALESCE(email,''))) = ? LIMIT 1`)
        .get(tenantId, email) as { id: string } | undefined;
      if (byEmail) return byEmail.id;
    }

    const byNamePhone = this.db
      .prepare(
        `SELECT id FROM guardian_profiles
         WHERE tenant_id = ? AND lower(trim(full_name)) = lower(?) AND replace(phone, ' ', '') = ? LIMIT 1`
      )
      .get(tenantId, full, normPhone) as { id: string } | undefined;
    if (byNamePhone) return byNamePhone.id;

    const id = generateId('gp');
    this.db
      .prepare(
        `INSERT INTO guardian_profiles (id, tenant_id, first_name, last_name, full_name, relationship, phone, email, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, tenantId, resolvedFirst, resolvedLast, full, rel, phone, email || null, nowIso, nowIso);
    return id;
  }

  createStudent(
    ctx: SchoolActorContext,
    input: {
      firstName: string;
      lastName: string;
      birthDate?: string;
      gender?: 'M' | 'F' | 'N';
      internalNumber?: string;
      studentCode?: string;
      notesMinimal?: string;
      guardian?: {
        fullName: string;
        relationship: string;
        phone: string;
        email?: string;
        authorizedPickup?: boolean;
      };
      initialEnrollment?: {
        academicYearId: string;
        classId: string;
        status?: 'brouillon' | 'en_attente' | 'confirmee';
      };
    }
  ) {
    const firstName = normalizeText(input.firstName, 80);
    const lastName = normalizeText(input.lastName, 80);
    if (firstName.length < 2 || lastName.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Prénom et nom de l’élève requis.');
    }

    const studentCode = normalizeText(input.studentCode, 40) || generateReferenceCode('ELV');
    const internalNumber = normalizeText(input.internalNumber, 40);
    const birthDate = normalizeText(input.birthDate, 20);
    const gender = input.gender === 'M' || input.gender === 'F' ? input.gender : 'N';
    const notesMinimal = normalizeText(input.notesMinimal, 300);

    const dup = this.db
      .prepare(`SELECT id FROM students WHERE tenant_id = ? AND lower(student_code) = lower(?)`)
      .get(ctx.tenantId, studentCode);
    if (dup) {
      throw new SaasError(409, 'DUPLICATE_STUDENT_CODE', `L’identifiant élève ${studentCode} est déjà utilisé.`);
    }

    const studentId = generateId('stu');
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO students (
            id, tenant_id, student_code, internal_number, first_name, last_name, birth_date, gender, status, notes_minimal, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
        )
        .run(
          studentId,
          ctx.tenantId,
          studentCode,
          internalNumber || null,
          firstName,
          lastName,
          birthDate || null,
          gender,
          notesMinimal || null,
          nowIso,
          nowIso
        );

      if (input.guardian && normalizeText(input.guardian.fullName, 120).length >= 2) {
        const gPhone = normalizeText(input.guardian.phone, 40);
        if (gPhone.length < 6) {
          throw new SaasError(400, 'VALIDATION_ERROR', 'Téléphone du responsable légal requis.');
        }
        const gEmail = input.guardian.email ? normalizeText(input.guardian.email, 180).toLowerCase() : '';
        if (gEmail && !isValidEmail(gEmail)) {
          throw new SaasError(400, 'INVALID_EMAIL', 'Email du responsable légal invalide.');
        }
        const gFull = normalizeText(input.guardian.fullName, 120);
        const gRel = normalizeText(input.guardian.relationship, 40) || 'Parent';
        const profileId = this.findOrCreateGuardianProfile(
          ctx.tenantId,
          { fullName: gFull, relationship: gRel, phone: gPhone, email: gEmail || null },
          nowIso
        );
        this.db
          .prepare(
            `INSERT INTO guardians (
              id, tenant_id, student_id, profile_id, full_name, relationship, phone, email, is_primary, authorized_pickup, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
          )
          .run(
            generateId('grd'),
            ctx.tenantId,
            studentId,
            profileId,
            gFull,
            gRel,
            gPhone,
            gEmail || null,
            input.guardian.authorizedPickup === false ? 0 : 1,
            nowIso
          );
      }

      if (input.initialEnrollment?.academicYearId && input.initialEnrollment?.classId) {
        this.createEnrollmentInternal(ctx, {
          studentId,
          academicYearId: input.initialEnrollment.academicYearId,
          classId: input.initialEnrollment.classId,
          enrollmentType: 'new',
          status: input.initialEnrollment.status || 'confirmee',
        });
      }

      this.recordAudit(
        ctx,
        'student',
        studentId,
        'STUDENT_CREATED',
        `Élève ${firstName} ${lastName} (${studentCode}) ajouté`
      );
    });

    return { id: studentId, studentCode };
  }

  updateStudent(
    ctx: SchoolActorContext,
    studentId: string,
    input: {
      firstName?: string;
      lastName?: string;
      birthDate?: string;
      gender?: 'M' | 'F' | 'N';
      internalNumber?: string;
      status?: 'active' | 'inactive' | 'graduated' | 'transferred' | 'archived';
      notesMinimal?: string;
      guardian?: {
        fullName: string;
        relationship: string;
        phone: string;
        email?: string;
        authorizedPickup?: boolean;
      };
    }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM students WHERE id = ? AND tenant_id = ?`)
      .get(studentId, ctx.tenantId) as
      | {
          id: string;
          first_name: string;
          last_name: string;
          birth_date: string | null;
          gender: string;
          internal_number: string | null;
          status: string;
          notes_minimal: string | null;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');

    const firstName = input.firstName !== undefined ? normalizeText(input.firstName, 80) : existing.first_name;
    const lastName = input.lastName !== undefined ? normalizeText(input.lastName, 80) : existing.last_name;
    const birthDate = input.birthDate !== undefined ? normalizeText(input.birthDate, 20) : existing.birth_date;
    const gender = input.gender === 'M' || input.gender === 'F' || input.gender === 'N' ? input.gender : existing.gender;
    const internalNumber =
      input.internalNumber !== undefined ? normalizeText(input.internalNumber, 40) : existing.internal_number;
    const notesMinimal =
      input.notesMinimal !== undefined ? normalizeText(input.notesMinimal, 300) : existing.notes_minimal;
    const allowedStatuses = ['active', 'inactive', 'graduated', 'transferred', 'archived'];
    const status = input.status && allowedStatuses.includes(input.status) ? input.status : existing.status;
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE students SET first_name = ?, last_name = ?, birth_date = ?, gender = ?, internal_number = ?, status = ?, notes_minimal = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          firstName,
          lastName,
          birthDate || null,
          gender,
          internalNumber || null,
          status,
          notesMinimal || null,
          nowIso,
          studentId,
          ctx.tenantId
        );

      if (input.guardian && normalizeText(input.guardian.fullName, 120).length >= 2) {
        const primary = this.db
          .prepare(`SELECT id FROM guardians WHERE tenant_id = ? AND student_id = ? AND is_primary = 1 LIMIT 1`)
          .get(ctx.tenantId, studentId) as { id: string } | undefined;
        const gPhone = normalizeText(input.guardian.phone, 40);
        const gEmail = input.guardian.email ? normalizeText(input.guardian.email, 180).toLowerCase() : null;
        const gFull = normalizeText(input.guardian.fullName, 120);
        const gRel = normalizeText(input.guardian.relationship, 40) || 'Parent';
        if (primary) {
          this.db
            .prepare(
              `UPDATE guardians SET full_name = ?, relationship = ?, phone = ?, email = ?, authorized_pickup = ? WHERE id = ? AND tenant_id = ?`
            )
            .run(gFull, gRel, gPhone, gEmail, input.guardian.authorizedPickup === false ? 0 : 1, primary.id, ctx.tenantId);
        } else {
          const profileId = this.findOrCreateGuardianProfile(
            ctx.tenantId,
            { fullName: gFull, relationship: gRel, phone: gPhone, email: gEmail },
            nowIso
          );
          this.db
            .prepare(
              `INSERT INTO guardians (id, tenant_id, student_id, profile_id, full_name, relationship, phone, email, is_primary, authorized_pickup, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
            )
            .run(
              generateId('grd'),
              ctx.tenantId,
              studentId,
              profileId,
              gFull,
              gRel,
              gPhone,
              gEmail,
              input.guardian.authorizedPickup === false ? 0 : 1,
              nowIso
            );
        }
      }

      this.recordAudit(ctx, 'student', studentId, 'STUDENT_UPDATED', `Fiche de ${firstName} ${lastName} mise à jour (${status})`);
    });

    return { ok: true };
  }

  exportStudentsCsv(ctx: SchoolActorContext): string {
    const res = this.listStudents(ctx, { page: 1, pageSize: 100 });
    const rows = res.items as Array<{
      student_code: string;
      internal_number: string | null;
      last_name: string;
      first_name: string;
      birth_date: string | null;
      status: string;
      current_class_name: string | null;
      primary_guardian: string | null;
    }>;

    const header = [
      'Code élève',
      'Numéro interne',
      'Nom',
      'Prénom',
      'Date de naissance',
      'Statut',
      'Classe actuelle',
      'Responsable principal',
    ].join(';');

    const lines = rows.map((r) =>
      [
        sanitizeCsvCell(r.student_code),
        sanitizeCsvCell(r.internal_number || ''),
        sanitizeCsvCell(r.last_name),
        sanitizeCsvCell(r.first_name),
        sanitizeCsvCell(r.birth_date || ''),
        sanitizeCsvCell(r.status),
        sanitizeCsvCell(r.current_class_name || ''),
        sanitizeCsvCell(r.primary_guardian || ''),
      ].join(';')
    );

    this.recordAudit(ctx, 'student', 'csv_export', 'STUDENTS_EXPORTED', `Export CSV de ${rows.length} fiches élèves`);
    return [header, ...lines].join('\n');
  }

  // =========================================================================
  // 5. INSCRIPTIONS / RÉINSCRIPTIONS / TRANSFERTS
  // =========================================================================

  listEnrollments(
    ctx: SchoolActorContext,
    query: { academicYearId?: string; classId?: string; status?: string }
  ) {
    const where: string[] = [`e.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`e.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query.classId && query.classId !== 'all') {
      where.push(`e.class_id = ?`);
      params.push(query.classId);
    }
    if (query.status && query.status !== 'all') {
      where.push(`e.status = ?`);
      params.push(query.status);
    }

    return this.db
      .prepare(
        `SELECT e.*, s.student_code, s.first_name, s.last_name, s.status AS student_status,
                ay.name AS academic_year_name, c.name AS class_name, c.level AS class_level, c.max_capacity
         FROM enrollments e
         JOIN students s ON s.id = e.student_id
         JOIN academic_years ay ON ay.id = e.academic_year_id
         JOIN classes c ON c.id = e.class_id
         WHERE ${where.join(' AND ')}
         ORDER BY e.updated_at DESC`
      )
      .all(...params);
  }

  private createEnrollmentInternal(
    ctx: SchoolActorContext,
    input: {
      studentId: string;
      academicYearId: string;
      classId: string;
      enrollmentType: 'new' | 'reenrollment' | 'transfer' | 'departure';
      status: 'brouillon' | 'en_attente' | 'confirmee' | 'annulee';
      notes?: string;
    }
  ) {
    this.assertAcademicYearMutable(ctx.tenantId, input.academicYearId);

    const student = this.db
      .prepare(`SELECT id, first_name, last_name, status FROM students WHERE id = ? AND tenant_id = ?`)
      .get(input.studentId, ctx.tenantId) as
      | { id: string; first_name: string; last_name: string; status: string }
      | undefined;
    if (!student) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');

    const cls = this.db
      .prepare(`SELECT id, name, academic_year_id, max_capacity, status FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(input.classId, ctx.tenantId) as
      | { id: string; name: string; academic_year_id: string; max_capacity: number; status: string }
      | undefined;
    if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
    if (cls.academic_year_id !== input.academicYearId) {
      throw new SaasError(400, 'CLASS_YEAR_MISMATCH', 'La classe sélectionnée n’appartient pas à cette année scolaire.');
    }
    if (cls.status !== 'active') {
      throw new SaasError(409, 'CLASS_ARCHIVED', 'Impossible d’inscrire un élève dans une classe archivée.');
    }

    const dup = this.db
      .prepare(
        `SELECT id, class_id, status FROM enrollments
         WHERE tenant_id = ? AND student_id = ? AND academic_year_id = ? AND status != 'annulee'
         LIMIT 1`
      )
      .get(ctx.tenantId, input.studentId, input.academicYearId) as
      | { id: string; class_id: string; status: string }
      | undefined;

    if (dup) {
      throw new SaasError(
        409,
        'DUPLICATE_ENROLLMENT',
        `${student.first_name} ${student.last_name} possède déjà une inscription active pour cette année scolaire. Utilisez un transfert de classe ou annulez l’inscription existante.`
      );
    }

    if (input.status === 'confirmee') {
      const enrolledRow = this.db
        .prepare(`SELECT COUNT(*) AS c FROM enrollments WHERE class_id = ? AND status = 'confirmee'`)
        .get(cls.id) as { c: number };
      if (enrolledRow.c >= cls.max_capacity) {
        throw new SaasError(
          409,
          'CLASS_CAPACITY_REACHED',
          `La classe « ${cls.name} » a atteint sa capacité maximale (${cls.max_capacity} élèves).`
        );
      }
    }

    const id = generateId('enr');
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO enrollments (
          id, tenant_id, student_id, academic_year_id, class_id, enrollment_type, status, enrolled_at, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        ctx.tenantId,
        input.studentId,
        input.academicYearId,
        input.classId,
        input.enrollmentType,
        input.status,
        nowIso.slice(0, 10),
        normalizeText(input.notes, 400) || null,
        nowIso,
        nowIso
      );

    this.recordAudit(
      ctx,
      'enrollment',
      id,
      'ENROLLMENT_CREATED',
      `Inscription (${input.status}) de ${student.first_name} ${student.last_name} en ${cls.name}`
    );

    return { id };
  }

  createEnrollment(
    ctx: SchoolActorContext,
    input: {
      studentId: string;
      academicYearId: string;
      classId: string;
      enrollmentType?: 'new' | 'reenrollment' | 'transfer' | 'departure';
      status?: 'brouillon' | 'en_attente' | 'confirmee' | 'annulee';
      notes?: string;
    }
  ) {
    return this.runInTransaction(() =>
      this.createEnrollmentInternal(ctx, {
        studentId: input.studentId,
        academicYearId: input.academicYearId,
        classId: input.classId,
        enrollmentType: input.enrollmentType || 'new',
        status: input.status || 'en_attente',
        notes: input.notes,
      })
    );
  }

  updateEnrollment(
    ctx: SchoolActorContext,
    enrollmentId: string,
    input: {
      classId?: string;
      status?: 'brouillon' | 'en_attente' | 'confirmee' | 'annulee';
      enrollmentType?: 'new' | 'reenrollment' | 'transfer' | 'departure';
      notes?: string;
    }
  ) {
    const existing = this.db
      .prepare(
        `SELECT e.*, s.first_name, s.last_name
         FROM enrollments e
         JOIN students s ON s.id = e.student_id
         WHERE e.id = ? AND e.tenant_id = ?`
      )
      .get(enrollmentId, ctx.tenantId) as
      | {
          id: string;
          student_id: string;
          academic_year_id: string;
          class_id: string;
          enrollment_type: 'new' | 'reenrollment' | 'transfer' | 'departure';
          status: 'brouillon' | 'en_attente' | 'confirmee' | 'annulee';
          notes: string | null;
          first_name: string;
          last_name: string;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'ENROLLMENT_NOT_FOUND', 'Inscription introuvable.');
    this.assertAcademicYearMutable(ctx.tenantId, existing.academic_year_id);

    const nextClassId = input.classId || existing.class_id;
    const nextStatus = input.status || existing.status;
    let nextType = input.enrollmentType || existing.enrollment_type;
    if (nextClassId !== existing.class_id && !input.enrollmentType) {
      nextType = 'transfer';
    }

    const targetClass = this.db
      .prepare(`SELECT id, name, academic_year_id, max_capacity, status FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(nextClassId, ctx.tenantId) as
      | { id: string; name: string; academic_year_id: string; max_capacity: number; status: string }
      | undefined;
    if (!targetClass) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe cible introuvable.');
    if (targetClass.academic_year_id !== existing.academic_year_id) {
      throw new SaasError(400, 'CLASS_YEAR_MISMATCH', 'La classe cible doit appartenir à la même année scolaire.');
    }

    if (nextStatus === 'confirmee' && (existing.status !== 'confirmee' || nextClassId !== existing.class_id)) {
      const countRow = this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM enrollments WHERE class_id = ? AND status = 'confirmee' AND id != ?`
        )
        .get(nextClassId, enrollmentId) as { c: number };
      if (countRow.c >= targetClass.max_capacity) {
        throw new SaasError(
          409,
          'CLASS_CAPACITY_REACHED',
          `La classe « ${targetClass.name} » est complète (${targetClass.max_capacity} places).`
        );
      }
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE enrollments SET class_id = ?, enrollment_type = ?, status = ?, notes = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`
        )
        .run(
          nextClassId,
          nextType,
          nextStatus,
          input.notes !== undefined ? normalizeText(input.notes, 400) : existing.notes,
          nowIso,
          enrollmentId,
          ctx.tenantId
        );

      if (nextType === 'departure' && nextStatus === 'confirmee') {
        this.db
          .prepare(`UPDATE students SET status = 'transferred', updated_at = ? WHERE id = ? AND tenant_id = ?`)
          .run(nowIso, existing.student_id, ctx.tenantId);
      }

      this.recordAudit(
        ctx,
        'enrollment',
        enrollmentId,
        'ENROLLMENT_UPDATED',
        `Inscription de ${existing.first_name} ${existing.last_name} → ${targetClass.name} (${nextStatus})`
      );
    });

    return { ok: true };
  }

  // =========================================================================
  // 6. MATIÈRES, ENSEIGNANTS & AFFECTATIONS
  // =========================================================================

  listSubjects(ctx: SchoolActorContext) {
    return this.db
      .prepare(`SELECT * FROM subjects WHERE tenant_id = ? ORDER BY level ASC, name ASC`)
      .all(ctx.tenantId);
  }

  createSubject(ctx: SchoolActorContext, input: { code?: string; name: string; level?: string }) {
    const name = normalizeText(input.name, 80);
    const code = normalizeText(input.code, 20) || name.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const level = normalizeText(input.level, 40) || 'Tous niveaux';
    if (name.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom de matière requis.');
    }
    const dup = this.db
      .prepare(`SELECT id FROM subjects WHERE tenant_id = ? AND lower(name) = lower(?)`)
      .get(ctx.tenantId, name);
    if (dup) throw new SaasError(409, 'DUPLICATE_SUBJECT', `La matière « ${name} » existe déjà.`);

    const id = generateId('sub');
    this.db
      .prepare(`INSERT INTO subjects (id, tenant_id, code, name, level, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(id, ctx.tenantId, code || 'MAT', name, level, new Date().toISOString());
    this.recordAudit(ctx, 'subject', id, 'SUBJECT_CREATED', `Matière « ${name} » ajoutée`);
    return { id };
  }

  listTeachers(
    ctx: SchoolActorContext,
    query?: {
      q?: string;
      academicYearId?: string;
      subjectId?: string;
      classId?: string;
      status?: string;
      page?: number;
      pageSize?: number;
    }
  ) {
    const where: string[] = [`t.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (query?.q && query.q.trim()) {
      const like = `%${query.q.trim()}%`;
      where.push(`(t.first_name LIKE ? OR t.last_name LIKE ? OR (t.first_name || ' ' || t.last_name) LIKE ? OR (t.last_name || ' ' || t.first_name) LIKE ? OR t.employee_code LIKE ? OR t.email LIKE ? OR t.specialty LIKE ?)`);
      params.push(like, like, like, like, like, like, like);
    }

    if (query?.status && query.status !== 'all') {
      where.push(`t.status = ?`);
      params.push(query.status);
    }

    if (query?.academicYearId && query.academicYearId !== 'all') {
      where.push(
        `EXISTS (SELECT 1 FROM class_assignments ca WHERE ca.tenant_id = t.tenant_id AND ca.teacher_id = t.id AND ca.academic_year_id = ?)`
      );
      params.push(query.academicYearId);
    }

    if (query?.classId && query.classId !== 'all') {
      where.push(
        `EXISTS (SELECT 1 FROM class_assignments ca WHERE ca.tenant_id = t.tenant_id AND ca.teacher_id = t.id AND ca.class_id = ?)`
      );
      params.push(query.classId);
    }

    if (query?.subjectId && query.subjectId !== 'all') {
      where.push(
        `EXISTS (SELECT 1 FROM class_assignments ca WHERE ca.tenant_id = t.tenant_id AND ca.teacher_id = t.id AND ca.subject_id = ?)`
      );
      params.push(query.subjectId);
    }

    const whereSql = where.join(' AND ');
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM teachers t WHERE ${whereSql}`).get(...params) as { c: number }
    ).c;

    const usePagination = Boolean(query && (query.page !== undefined || query.pageSize !== undefined));
    const page = Math.max(1, Number(query?.page) || 1);
    const pageSize = Math.max(1, Math.min(200, Number(query?.pageSize) || 200));
    const offset = (page - 1) * pageSize;

    const teachers = this.db
      .prepare(
        `SELECT t.*,
                (SELECT su.id FROM school_users su WHERE su.teacher_id = t.id AND su.tenant_id = t.tenant_id LIMIT 1) AS linked_school_user_id,
                (SELECT su.status FROM school_users su WHERE su.teacher_id = t.id AND su.tenant_id = t.tenant_id LIMIT 1) AS account_status
         FROM teachers t
         WHERE ${whereSql}
         ORDER BY t.last_name ASC, t.first_name ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset) as Array<Record<string, unknown>>;

    const assignments = this.db
      .prepare(
        `SELECT ca.*, c.name AS class_name, c.level AS class_level, ay.name AS academic_year_name, ay.status AS academic_year_status, s.name AS subject_name
         FROM class_assignments ca
         JOIN classes c ON c.id = ca.class_id
         JOIN academic_years ay ON ay.id = ca.academic_year_id
         LEFT JOIN subjects s ON s.id = ca.subject_id
         WHERE ca.tenant_id = ?
         ORDER BY ay.start_date DESC, c.name ASC`
      )
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const items = teachers.map((t) => ({
      ...t,
      levels: JSON.parse(String(t.levels_json || '[]')) as string[],
      assignments: assignments.filter((a) => a.teacher_id === t.id),
    }));

    return { items, total, page: usePagination ? page : 1, pageSize: usePagination ? pageSize : items.length };
  }

  getTeacherDetail(ctx: SchoolActorContext, teacherId: string) {
    const teacher = this.db
      .prepare(
        `SELECT t.*,
                (SELECT su.id FROM school_users su WHERE su.teacher_id = t.id AND su.tenant_id = t.tenant_id LIMIT 1) AS linked_school_user_id,
                (SELECT su.status FROM school_users su WHERE su.teacher_id = t.id AND su.tenant_id = t.tenant_id LIMIT 1) AS account_status
         FROM teachers t WHERE t.id = ? AND t.tenant_id = ?`
      )
      .get(teacherId, ctx.tenantId) as Record<string, unknown> | undefined;
    if (!teacher) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');

    const assignments = this.db
      .prepare(
        `SELECT ca.*, c.name AS class_name, c.level AS class_level, ay.name AS academic_year_name, ay.status AS academic_year_status, s.name AS subject_name
         FROM class_assignments ca
         JOIN classes c ON c.id = ca.class_id
         JOIN academic_years ay ON ay.id = ca.academic_year_id
         LEFT JOIN subjects s ON s.id = ca.subject_id
         WHERE ca.tenant_id = ? AND ca.teacher_id = ?
         ORDER BY ay.start_date DESC, c.name ASC`
      )
      .all(ctx.tenantId, teacherId);

    let timetableSessions: unknown[] = [];
    try {
      timetableSessions = this.db
        .prepare(
          `SELECT ts.id, ts.day_of_week, ts.start_time, ts.end_time, ts.room,
                  c.name AS class_name, sub.name AS subject_name, ay.name AS academic_year_name
           FROM timetable_sessions ts
           LEFT JOIN classes c ON c.id = ts.class_id
           LEFT JOIN subjects sub ON sub.id = ts.subject_id
           LEFT JOIN academic_years ay ON ay.id = ts.academic_year_id
           WHERE ts.tenant_id = ? AND ts.teacher_id = ?
           ORDER BY ts.day_of_week ASC, ts.start_time ASC`
        )
        .all(ctx.tenantId, teacherId);
    } catch {
      timetableSessions = [];
    }

    const history = this.db
      .prepare(
        `SELECT id, actor_email, actor_role, entity_type, action, summary, created_at
         FROM school_audit_logs
         WHERE tenant_id = ? AND entity_id = ?
         ORDER BY created_at DESC
         LIMIT 40`
      )
      .all(ctx.tenantId, teacherId);

    return {
      teacher: {
        ...teacher,
        levels: JSON.parse(String(teacher.levels_json || '[]')) as string[],
      },
      assignments,
      timetableSessions,
      history,
    };
  }

  createTeacher(
    ctx: SchoolActorContext,
    input: {
      firstName: string;
      lastName: string;
      email: string;
      phone?: string;
      specialty: string;
      levels?: string[];
      employeeCode?: string;
    }
  ) {
    const firstName = normalizeText(input.firstName, 80);
    const lastName = normalizeText(input.lastName, 80);
    const email = normalizeText(input.email, 180).toLowerCase();
    const phone = normalizeText(input.phone, 40);
    const specialty = normalizeText(input.specialty, 80);
    const employeeCode = normalizeText(input.employeeCode, 40) || generateReferenceCode('ENS');
    const levels = Array.isArray(input.levels)
      ? input.levels.map((l) => normalizeText(l, 40)).filter(Boolean)
      : ['Lycée'];

    if (firstName.length < 2 || lastName.length < 2 || !isValidEmail(email) || specialty.length < 2) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Prénom, nom, email valide et discipline requis.');
    }

    const dup = this.db
      .prepare(`SELECT id FROM teachers WHERE tenant_id = ? AND (lower(email) = lower(?) OR lower(employee_code) = lower(?))`)
      .get(ctx.tenantId, email, employeeCode);
    if (dup) {
      throw new SaasError(409, 'DUPLICATE_TEACHER', 'Un enseignant avec cet email ou matricule existe déjà.');
    }

    const id = generateId('tch');
    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO teachers (
            id, tenant_id, employee_code, first_name, last_name, email, phone, specialty, levels_json, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        )
        .run(
          id,
          ctx.tenantId,
          employeeCode,
          firstName,
          lastName,
          email,
          phone || null,
          specialty,
          JSON.stringify(levels),
          nowIso,
          nowIso
        );
      this.recordAudit(ctx, 'teacher', id, 'TEACHER_CREATED', `Enseignant ${firstName} ${lastName} (${specialty}) créé`);
    });
    return { id, employeeCode };
  }

  updateTeacher(
    ctx: SchoolActorContext,
    teacherId: string,
    input: {
      firstName?: string;
      lastName?: string;
      email?: string;
      phone?: string;
      specialty?: string;
      levels?: string[];
      status?: 'active' | 'inactive' | 'archived';
    }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM teachers WHERE id = ? AND tenant_id = ?`)
      .get(teacherId, ctx.tenantId) as
      | {
          id: string;
          first_name: string;
          last_name: string;
          email: string;
          phone: string | null;
          specialty: string;
          levels_json: string;
          status: 'active' | 'inactive' | 'archived';
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');

    let nextEmail = existing.email;
    if (input.email !== undefined) {
      const cleaned = normalizeText(input.email, 180).toLowerCase();
      if (!isValidEmail(cleaned)) {
        throw new SaasError(400, 'INVALID_EMAIL', 'Adresse email professionnelle invalide.');
      }
      if (cleaned !== existing.email.toLowerCase()) {
        const dup = this.db
          .prepare(`SELECT id FROM teachers WHERE tenant_id = ? AND lower(email) = ? AND id != ?`)
          .get(ctx.tenantId, cleaned, teacherId);
        if (dup) throw new SaasError(409, 'DUPLICATE_TEACHER', 'Un autre enseignant utilise déjà cet email.');
      }
      nextEmail = cleaned;
    }

    const nowIso = new Date().toISOString();
    const nextStatus =
      input.status === 'archived'
        ? 'archived'
        : input.status === 'inactive'
        ? 'inactive'
        : input.status === 'active'
        ? 'active'
        : existing.status;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE teachers SET first_name = ?, last_name = ?, email = ?, phone = ?, specialty = ?, levels_json = ?, status = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(
          input.firstName !== undefined ? normalizeText(input.firstName, 80) : existing.first_name,
          input.lastName !== undefined ? normalizeText(input.lastName, 80) : existing.last_name,
          nextEmail,
          input.phone !== undefined ? normalizeText(input.phone, 40) : existing.phone,
          input.specialty !== undefined ? normalizeText(input.specialty, 80) : existing.specialty,
          Array.isArray(input.levels) ? JSON.stringify(input.levels) : existing.levels_json,
          nextStatus,
          nowIso,
          teacherId,
          ctx.tenantId
        );
      this.recordAudit(ctx, 'teacher', teacherId, 'TEACHER_UPDATED', `Fiche enseignant mise à jour (${nextStatus})`);
    });
    return { ok: true };
  }

  deleteTeacher(ctx: SchoolActorContext, teacherId: string) {
    const teacher = this.db
      .prepare(`SELECT id, first_name, last_name FROM teachers WHERE id = ? AND tenant_id = ?`)
      .get(teacherId, ctx.tenantId) as { id: string; first_name: string; last_name: string } | undefined;
    if (!teacher) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');

    const countOf = (sql: string) => {
      try {
        return (this.db.prepare(sql).get(ctx.tenantId, teacherId) as { c: number } | undefined)?.c || 0;
      } catch {
        return 0;
      }
    };
    const reasons: string[] = [];
    const ca = countOf(`SELECT COUNT(*) AS c FROM class_assignments WHERE tenant_id = ? AND teacher_id = ?`);
    if (ca > 0) reasons.push(`${ca} affectation(s) de classe`);
    const sa = countOf(`SELECT COUNT(*) AS c FROM subject_assignments WHERE tenant_id = ? AND teacher_id = ?`);
    if (sa > 0) reasons.push(`${sa} matière(s) affectée(s)`);
    const hr = countOf(`SELECT COUNT(*) AS c FROM classes WHERE tenant_id = ? AND homeroom_teacher_id = ?`);
    if (hr > 0) reasons.push(`${hr} classe(s) en tant que professeur principal`);
    const asmt = countOf(`SELECT COUNT(*) AS c FROM assessments WHERE tenant_id = ? AND teacher_id = ?`);
    if (asmt > 0) reasons.push(`${asmt} évaluation(s)`);
    const tt = countOf(`SELECT COUNT(*) AS c FROM timetable_sessions WHERE tenant_id = ? AND teacher_id = ?`);
    if (tt > 0) reasons.push(`${tt} séance(s) d’emploi du temps`);
    const su = countOf(`SELECT COUNT(*) AS c FROM school_users WHERE tenant_id = ? AND teacher_id = ?`);
    if (su > 0) reasons.push(`un compte utilisateur portail actif`);

    if (reasons.length > 0) {
      throw new SaasError(
        409,
        'TEACHER_IN_USE',
        `Suppression impossible : ${teacher.first_name} ${teacher.last_name} est lié à ${reasons.join(', ')}. Désactivez ou archivez sa fiche plutôt.`
      );
    }

    this.db.prepare(`DELETE FROM teachers WHERE id = ? AND tenant_id = ?`).run(teacherId, ctx.tenantId);
    this.recordAudit(ctx, 'teacher', teacherId, 'TEACHER_DELETED', `Enseignant ${teacher.first_name} ${teacher.last_name} supprimé`);
    return { ok: true };
  }

  assignTeacherClasses(
    ctx: SchoolActorContext,
    teacherId: string,
    assignments: Array<{ classId: string; subjectId?: string | null; isHomeroom?: boolean }>,
    academicYearId?: string
  ) {
    const teacher = this.db
      .prepare(`SELECT id, first_name, last_name FROM teachers WHERE id = ? AND tenant_id = ?`)
      .get(teacherId, ctx.tenantId) as { id: string; first_name: string; last_name: string } | undefined;
    if (!teacher) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');

    const scopedYearId = academicYearId ? String(academicYearId).trim() : '';
    const seenPairs = new Set<string>();
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      // Si une année scolaire est précisée, préserver l'historique des autres années
      if (scopedYearId) {
        this.db
          .prepare(`DELETE FROM class_assignments WHERE tenant_id = ? AND teacher_id = ? AND academic_year_id = ?`)
          .run(ctx.tenantId, teacherId, scopedYearId);
      } else {
        this.db
          .prepare(`DELETE FROM class_assignments WHERE tenant_id = ? AND teacher_id = ?`)
          .run(ctx.tenantId, teacherId);
      }

      for (const item of assignments) {
        const cls = this.db
          .prepare(`SELECT id, name, academic_year_id FROM classes WHERE id = ? AND tenant_id = ?`)
          .get(item.classId, ctx.tenantId) as { id: string; name: string; academic_year_id: string } | undefined;
        if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
        if (scopedYearId && cls.academic_year_id !== scopedYearId) {
          throw new SaasError(400, 'CLASS_YEAR_MISMATCH', `La classe « ${cls.name} » n’appartient pas à l’année scolaire sélectionnée.`);
        }

        let validSubjectId: string | null = null;
        if (item.subjectId) {
          const sub = this.db
            .prepare(`SELECT id FROM subjects WHERE id = ? AND tenant_id = ?`)
            .get(item.subjectId, ctx.tenantId) as { id: string } | undefined;
          if (!sub) throw new SaasError(404, 'SUBJECT_NOT_FOUND', 'Matière introuvable.');
          validSubjectId = sub.id;
        }

        const pairKey = `${cls.id}|${validSubjectId || ''}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        this.db
          .prepare(
            `INSERT OR IGNORE INTO class_assignments (id, tenant_id, academic_year_id, class_id, teacher_id, subject_id, is_homeroom, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            generateId('asg'),
            ctx.tenantId,
            cls.academic_year_id,
            cls.id,
            teacherId,
            validSubjectId,
            item.isHomeroom ? 1 : 0,
            nowIso
          );

        if (validSubjectId) {
          try {
            const subCoeff = (
              this.db.prepare(`SELECT COALESCE(coefficient, 1) AS coeff FROM subjects WHERE id = ? AND tenant_id = ?`).get(validSubjectId, ctx.tenantId) as { coeff: number } | undefined
            )?.coeff || 1;
            this.db
              .prepare(
                `INSERT INTO subject_assignments (id, tenant_id, academic_year_id, subject_id, class_id, teacher_id, coefficient, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(tenant_id, academic_year_id, subject_id, class_id) DO UPDATE SET
                   teacher_id = excluded.teacher_id,
                   updated_at = excluded.updated_at`
              )
              .run(generateId('sba'), ctx.tenantId, cls.academic_year_id, validSubjectId, cls.id, teacherId, subCoeff, nowIso, nowIso);
          } catch {
            // Optionnel si pedagogy schema absent
          }
        }

        if (item.isHomeroom) {
          this.db
            .prepare(`UPDATE classes SET homeroom_teacher_id = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
            .run(teacherId, nowIso, cls.id, ctx.tenantId);
        }
      }

      this.recordAudit(
        ctx,
        'teacher',
        teacherId,
        'TEACHER_ASSIGNMENTS_UPDATED',
        `${seenPairs.size} affectation(s) enregistrée(s) pour ${teacher.first_name} ${teacher.last_name}${scopedYearId ? ' (année ciblée)' : ''}`
      );
    });

    return { ok: true };
  }

  // =========================================================================
  // 6B. AFFECTATIONS PÉDAGOGIQUES CENTRALISÉES
  // =========================================================================

  listAssignments(
    ctx: SchoolActorContext,
    query?: { academicYearId?: string; classId?: string; teacherId?: string; subjectId?: string }
  ) {
    const where: string[] = [`ca.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];
    if (ctx.schoolRole === 'enseignant') {
      if (!ctx.teacherId) return [];
      where.push(`ca.teacher_id = ?`);
      params.push(ctx.teacherId);
    }
    if (query?.academicYearId && query.academicYearId !== 'all') {
      where.push(`ca.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query?.classId && query.classId !== 'all') {
      where.push(`ca.class_id = ?`);
      params.push(query.classId);
    }
    if (query?.teacherId && query.teacherId !== 'all') {
      where.push(`ca.teacher_id = ?`);
      params.push(query.teacherId);
    }
    if (query?.subjectId && query.subjectId !== 'all') {
      where.push(`ca.subject_id = ?`);
      params.push(query.subjectId);
    }

    return this.db
      .prepare(
        `SELECT ca.*, c.name AS class_name, c.level AS class_level,
                ay.name AS academic_year_name, ay.status AS academic_year_status,
                t.first_name AS teacher_first_name, t.last_name AS teacher_last_name, t.email AS teacher_email,
                s.name AS subject_name, s.code AS subject_code
         FROM class_assignments ca
         JOIN classes c ON c.id = ca.class_id
         JOIN academic_years ay ON ay.id = ca.academic_year_id
         JOIN teachers t ON t.id = ca.teacher_id
         LEFT JOIN subjects s ON s.id = ca.subject_id
         WHERE ${where.join(' AND ')}
         ORDER BY ay.start_date DESC, c.name ASC, COALESCE(s.name, '') ASC`
      )
      .all(...params);
  }

  createAssignment(
    ctx: SchoolActorContext,
    input: { teacherId: string; classId: string; subjectId?: string | null; isHomeroom?: boolean }
  ) {
    const teacher = this.db
      .prepare(`SELECT id, first_name, last_name FROM teachers WHERE id = ? AND tenant_id = ?`)
      .get(input.teacherId, ctx.tenantId) as { id: string; first_name: string; last_name: string } | undefined;
    if (!teacher) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');

    const cls = this.db
      .prepare(`SELECT id, name, academic_year_id FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(input.classId, ctx.tenantId) as { id: string; name: string; academic_year_id: string } | undefined;
    if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');

    let subjectId: string | null = null;
    let subjectName = 'Toutes / Général';
    if (input.subjectId) {
      const sub = this.db
        .prepare(`SELECT id, name FROM subjects WHERE id = ? AND tenant_id = ?`)
        .get(input.subjectId, ctx.tenantId) as { id: string; name: string } | undefined;
      if (!sub) throw new SaasError(404, 'SUBJECT_NOT_FOUND', 'Matière introuvable.');
      subjectId = sub.id;
      subjectName = sub.name;
    }

    const dup = this.db
      .prepare(
        `SELECT id FROM class_assignments
         WHERE tenant_id = ? AND class_id = ? AND teacher_id = ? AND COALESCE(subject_id, '') = ?`
      )
      .get(ctx.tenantId, cls.id, teacher.id, subjectId || '');
    if (dup) {
      throw new SaasError(409, 'DUPLICATE_ASSIGNMENT', 'Cette affectation existe déjà.');
    }

    const id = generateId('asg');
    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO class_assignments (id, tenant_id, academic_year_id, class_id, teacher_id, subject_id, is_homeroom, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, ctx.tenantId, cls.academic_year_id, cls.id, teacher.id, subjectId, input.isHomeroom ? 1 : 0, nowIso);

      if (subjectId) {
        try {
          const coeff = (
            this.db.prepare(`SELECT COALESCE(coefficient, 1) AS c FROM subjects WHERE id = ? AND tenant_id = ?`).get(subjectId, ctx.tenantId) as { c: number } | undefined
          )?.c || 1;
          this.db
            .prepare(
              `INSERT INTO subject_assignments (id, tenant_id, academic_year_id, subject_id, class_id, teacher_id, coefficient, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(tenant_id, academic_year_id, subject_id, class_id) DO UPDATE SET
                 teacher_id = excluded.teacher_id, updated_at = excluded.updated_at`
            )
            .run(generateId('sba'), ctx.tenantId, cls.academic_year_id, subjectId, cls.id, teacher.id, coeff, nowIso, nowIso);
        } catch {
          // ignore
        }
      }

      if (input.isHomeroom) {
        this.db
          .prepare(`UPDATE classes SET homeroom_teacher_id = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
          .run(teacher.id, nowIso, cls.id, ctx.tenantId);
      }

      this.recordAudit(
        ctx,
        'assignment',
        id,
        'ASSIGNMENT_CREATED',
        `Affectation : ${teacher.first_name} ${teacher.last_name} → ${cls.name} (${subjectName})`
      );
    });
    return { id };
  }

  deleteAssignment(ctx: SchoolActorContext, assignmentId: string) {
    const existing = this.db
      .prepare(`SELECT id, class_id, teacher_id, subject_id, is_homeroom FROM class_assignments WHERE id = ? AND tenant_id = ?`)
      .get(assignmentId, ctx.tenantId) as
      | { id: string; class_id: string; teacher_id: string; subject_id: string | null; is_homeroom: number }
      | undefined;
    if (!existing) throw new SaasError(404, 'ASSIGNMENT_NOT_FOUND', 'Affectation introuvable.');

    this.runInTransaction(() => {
      this.db.prepare(`DELETE FROM class_assignments WHERE id = ? AND tenant_id = ?`).run(assignmentId, ctx.tenantId);
      if (existing.is_homeroom) {
        this.db
          .prepare(`UPDATE classes SET homeroom_teacher_id = NULL WHERE id = ? AND tenant_id = ? AND homeroom_teacher_id = ?`)
          .run(existing.class_id, ctx.tenantId, existing.teacher_id);
      }
      this.recordAudit(ctx, 'assignment', assignmentId, 'ASSIGNMENT_DELETED', `Affectation pédagogique supprimée`);
    });
    return { ok: true };
  }

  // =========================================================================
  // 6C. RESPONSABLES LÉGAUX (SANS DOUBLONS ENTRE FRÈRES ET SŒURS)
  // =========================================================================

  listGuardianProfiles(ctx: SchoolActorContext, query?: { q?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, Number(query?.page) || 1);
    const pageSize = Math.max(1, Math.min(200, Number(query?.pageSize) || 25));
    const offset = (page - 1) * pageSize;

    const where: string[] = [`gp.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];
    if (query?.q && query.q.trim()) {
      const like = `%${query.q.trim()}%`;
      where.push(`(gp.full_name LIKE ? OR gp.phone LIKE ? OR COALESCE(gp.email, '') LIKE ? OR gp.relationship LIKE ?)`);
      params.push(like, like, like, like);
    }

    const whereSql = where.join(' AND ');
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM guardian_profiles gp WHERE ${whereSql}`).get(...params) as { c: number }
    ).c;

    const profiles = this.db
      .prepare(`SELECT gp.* FROM guardian_profiles gp WHERE ${whereSql} ORDER BY gp.full_name ASC LIMIT ? OFFSET ?`)
      .all(...params, pageSize, offset) as Array<Record<string, unknown>>;

    const links = this.db
      .prepare(
        `SELECT g.id AS link_id, g.profile_id, g.student_id, g.relationship, g.is_primary, g.authorized_pickup,
                s.student_code, s.first_name, s.last_name, s.status AS student_status,
                (SELECT c.name FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = s.id AND e.status != 'annulee' ORDER BY e.updated_at DESC LIMIT 1) AS class_name
         FROM guardians g
         JOIN students s ON s.id = g.student_id
         WHERE g.tenant_id = ? AND g.profile_id IS NOT NULL
         ORDER BY s.last_name ASC, s.first_name ASC`
      )
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const items = profiles.map((p) => ({
      ...p,
      linked_students: links.filter((l) => l.profile_id === p.id),
    }));

    return { items, total, page, pageSize };
  }

  createGuardianProfile(
    ctx: SchoolActorContext,
    input: {
      firstName?: string;
      lastName?: string;
      fullName?: string;
      relationship?: string;
      phone: string;
      email?: string;
      studentIds?: string[];
    }
  ) {
    const first = normalizeText(input.firstName, 60);
    const last = normalizeText(input.lastName, 60);
    const full = normalizeText(input.fullName || `${first} ${last}`, 120);
    const phone = normalizeText(input.phone, 40);
    const email = input.email ? normalizeText(input.email, 180).toLowerCase() : '';
    const rel = normalizeText(input.relationship, 40) || 'Parent';

    if (full.length < 2 || phone.length < 6) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom complet et téléphone valide requis.');
    }
    if (email && !isValidEmail(email)) {
      throw new SaasError(400, 'INVALID_EMAIL', 'Adresse email invalide.');
    }

    const dup = email
      ? this.db
          .prepare(`SELECT id FROM guardian_profiles WHERE tenant_id = ? AND lower(trim(COALESCE(email,''))) = ?`)
          .get(ctx.tenantId, email)
      : this.db
          .prepare(`SELECT id FROM guardian_profiles WHERE tenant_id = ? AND lower(trim(full_name)) = lower(?) AND replace(phone,' ','') = ?`)
          .get(ctx.tenantId, full, phone.replace(/\s+/g, ''));
    if (dup) {
      throw new SaasError(409, 'DUPLICATE_GUARDIAN', 'Un responsable légal avec ces coordonnées existe déjà. Associez-le directement à l’élève.');
    }

    const parts = full.split(/\s+/).filter(Boolean);
    const resolvedFirst = first || (parts.length > 1 ? parts[0] : '');
    const resolvedLast = last || (parts.length > 1 ? parts.slice(1).join(' ') : parts[0] || '');
    const id = generateId('gp');
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO guardian_profiles (id, tenant_id, first_name, last_name, full_name, relationship, phone, email, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, ctx.tenantId, resolvedFirst, resolvedLast, full, rel, phone, email || null, nowIso, nowIso);

      if (Array.isArray(input.studentIds)) {
        for (const sid of Array.from(new Set(input.studentIds.filter(Boolean)))) {
          const stu = this.db
            .prepare(`SELECT id FROM students WHERE id = ? AND tenant_id = ?`)
            .get(sid, ctx.tenantId);
          if (!stu) continue;
          this.db
            .prepare(
              `INSERT INTO guardians (id, tenant_id, student_id, profile_id, full_name, relationship, phone, email, is_primary, authorized_pickup, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`
            )
            .run(generateId('grd'), ctx.tenantId, sid, id, full, rel, phone, email || null, nowIso);
        }
      }
      this.recordAudit(ctx, 'guardian', id, 'GUARDIAN_CREATED', `Responsable légal « ${full} » créé`);
    });
    return { id };
  }

  updateGuardianProfile(
    ctx: SchoolActorContext,
    profileId: string,
    input: { firstName?: string; lastName?: string; fullName?: string; relationship?: string; phone?: string; email?: string | null }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM guardian_profiles WHERE id = ? AND tenant_id = ?`)
      .get(profileId, ctx.tenantId) as
      | { id: string; first_name: string; last_name: string; full_name: string; relationship: string; phone: string; email: string | null }
      | undefined;
    if (!existing) throw new SaasError(404, 'GUARDIAN_NOT_FOUND', 'Responsable légal introuvable.');

    const nextFirst = input.firstName !== undefined ? normalizeText(input.firstName, 60) : existing.first_name;
    const nextLast = input.lastName !== undefined ? normalizeText(input.lastName, 60) : existing.last_name;
    const nextFull =
      input.fullName !== undefined
        ? normalizeText(input.fullName, 120)
        : normalizeText(`${nextFirst} ${nextLast}`, 120) || existing.full_name;
    const nextRel = input.relationship !== undefined ? normalizeText(input.relationship, 40) || 'Parent' : existing.relationship;
    const nextPhone = input.phone !== undefined ? normalizeText(input.phone, 40) : existing.phone;
    const nextEmail =
      input.email !== undefined
        ? input.email
          ? normalizeText(input.email, 180).toLowerCase()
          : null
        : existing.email;

    if (nextEmail && !isValidEmail(nextEmail)) {
      throw new SaasError(400, 'INVALID_EMAIL', 'Adresse email invalide.');
    }

    const nowIso = new Date().toISOString();
    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE guardian_profiles SET first_name = ?, last_name = ?, full_name = ?, relationship = ?, phone = ?, email = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(nextFirst, nextLast, nextFull, nextRel, nextPhone, nextEmail, nowIso, profileId, ctx.tenantId);

      // Propaguer aux liens guardians existants pour cohérence avec fiches élèves & portails
      this.db
        .prepare(
          `UPDATE guardians SET full_name = ?, phone = ?, email = ? WHERE profile_id = ? AND tenant_id = ?`
        )
        .run(nextFull, nextPhone, nextEmail, profileId, ctx.tenantId);

      this.recordAudit(ctx, 'guardian', profileId, 'GUARDIAN_UPDATED', `Responsable légal « ${nextFull} » mis à jour`);
    });
    return { ok: true };
  }

  linkGuardianToStudent(
    ctx: SchoolActorContext,
    profileId: string,
    input: { studentId: string; relationship?: string; isPrimary?: boolean; authorizedPickup?: boolean }
  ) {
    const profile = this.db
      .prepare(`SELECT * FROM guardian_profiles WHERE id = ? AND tenant_id = ?`)
      .get(profileId, ctx.tenantId) as
      | { id: string; full_name: string; relationship: string; phone: string; email: string | null }
      | undefined;
    if (!profile) throw new SaasError(404, 'GUARDIAN_NOT_FOUND', 'Responsable légal introuvable.');

    const student = this.db
      .prepare(`SELECT id, first_name, last_name FROM students WHERE id = ? AND tenant_id = ?`)
      .get(input.studentId, ctx.tenantId) as { id: string; first_name: string; last_name: string } | undefined;
    if (!student) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');

    const already = this.db
      .prepare(`SELECT id FROM guardians WHERE tenant_id = ? AND profile_id = ? AND student_id = ?`)
      .get(ctx.tenantId, profileId, student.id);
    if (already) {
      throw new SaasError(409, 'ALREADY_LINKED', 'Ce responsable légal est déjà associé à cet élève.');
    }

    const id = generateId('grd');
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO guardians (id, tenant_id, student_id, profile_id, full_name, relationship, phone, email, is_primary, authorized_pickup, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        ctx.tenantId,
        student.id,
        profile.id,
        profile.full_name,
        normalizeText(input.relationship, 40) || profile.relationship || 'Parent',
        profile.phone,
        profile.email,
        input.isPrimary === false ? 0 : 1,
        input.authorizedPickup === false ? 0 : 1,
        nowIso
      );
    this.recordAudit(
      ctx,
      'guardian',
      profileId,
      'GUARDIAN_LINKED',
      `${profile.full_name} associé(e) à ${student.first_name} ${student.last_name}`
    );
    return { id };
  }

  unlinkGuardianFromStudent(ctx: SchoolActorContext, profileId: string, studentId: string) {
    const existing = this.db
      .prepare(`SELECT id FROM guardians WHERE tenant_id = ? AND profile_id = ? AND student_id = ?`)
      .get(ctx.tenantId, profileId, studentId) as { id: string } | undefined;
    if (!existing) throw new SaasError(404, 'LINK_NOT_FOUND', 'Association introuvable.');
    this.db.prepare(`DELETE FROM guardians WHERE id = ? AND tenant_id = ?`).run(existing.id, ctx.tenantId);
    this.recordAudit(ctx, 'guardian', profileId, 'GUARDIAN_UNLINKED', `Lien responsable-élève dissocié`);
    return { ok: true };
  }

  deleteGuardianProfile(ctx: SchoolActorContext, profileId: string) {
    const profile = this.db
      .prepare(`SELECT id, full_name FROM guardian_profiles WHERE id = ? AND tenant_id = ?`)
      .get(profileId, ctx.tenantId) as { id: string; full_name: string } | undefined;
    if (!profile) throw new SaasError(404, 'GUARDIAN_NOT_FOUND', 'Responsable légal introuvable.');

    const linkedCount = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM guardians WHERE tenant_id = ? AND profile_id = ?`)
        .get(ctx.tenantId, profileId) as { c: number }
    ).c;
    if (linkedCount > 0) {
      throw new SaasError(
        409,
        'GUARDIAN_LINKED',
        `Suppression impossible : « ${profile.full_name} » est encore associé(e) à ${linkedCount} élève(s). Dissociez d’abord les élèves.`
      );
    }

    this.db.prepare(`DELETE FROM guardian_profiles WHERE id = ? AND tenant_id = ?`).run(profileId, ctx.tenantId);
    this.recordAudit(ctx, 'guardian', profileId, 'GUARDIAN_DELETED', `Responsable légal « ${profile.full_name} » supprimé`);
    return { ok: true };
  }

  // =========================================================================
  // 7. UTILISATEURS & INVITATIONS SÉCURISÉES ÉTABLISSEMENT
  // =========================================================================

  listSchoolUsers(ctx: SchoolActorContext) {
    const users = this.db
      .prepare(
        `SELECT su.*, t.first_name AS teacher_first_name, t.last_name AS teacher_last_name,
                (SELECT i.expires_at FROM invitations i WHERE i.user_id = su.user_id AND i.purpose = 'account_activation' AND i.used_at IS NULL ORDER BY i.created_at DESC LIMIT 1) AS pending_invite_expires_at
         FROM school_users su
         LEFT JOIN teachers t ON t.id = su.teacher_id
         WHERE su.tenant_id = ?
         ORDER BY su.created_at DESC`
      )
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const links = this.db
      .prepare(
        `SELECT psl.school_user_id, psl.student_id, psl.guardian_id, psl.relationship,
                st.student_code, st.first_name, st.last_name,
                (SELECT c.name FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.tenant_id = psl.tenant_id AND e.student_id = psl.student_id AND e.status != 'annulee' ORDER BY e.updated_at DESC LIMIT 1) AS class_name
         FROM parent_student_links psl
         JOIN students st ON st.id = psl.student_id
         WHERE psl.tenant_id = ?
         ORDER BY st.last_name ASC, st.first_name ASC`
      )
      .all(ctx.tenantId) as Array<{
      school_user_id: string;
      student_id: string;
      guardian_id: string | null;
      relationship: string;
      student_code: string;
      first_name: string;
      last_name: string;
      class_name: string | null;
    }>;

    const linksByUser = new Map<string, typeof links>();
    for (const l of links) {
      const list = linksByUser.get(l.school_user_id) || [];
      list.push(l);
      linksByUser.set(l.school_user_id, list);
    }

    return users.map((u) => ({
      ...u,
      linked_students: linksByUser.get(String(u.id)) || [],
    }));
  }

  async inviteSchoolUser(
    ctx: SchoolActorContext,
    input: {
      fullName: string;
      email: string;
      schoolRole: SchoolRole;
      teacherId?: string | null;
      studentIds?: string[];
      relationship?: string;
    },
    requestOrigin?: string
  ) {
    const fullName = normalizeText(input.fullName, 120);
    const email = normalizeText(input.email, 180).toLowerCase();
    const allowedRoles: SchoolRole[] = ['direction', 'administration', 'enseignant', 'parent', 'eleve'];
    if (!allowedRoles.includes(input.schoolRole)) {
      throw new SaasError(400, 'INVALID_ROLE', 'Rôle établissement invalide.');
    }
    if (input.schoolRole === 'eleve') {
      throw new SaasError(
        403,
        'MODULE_NOT_IMPLEMENTED',
        'Le Portail Élève / Étudiant est en préparation et ne peut pas encore être activé pour les comptes apprenants.'
      );
    }
    if (fullName.length < 2 || !isValidEmail(email)) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Nom complet et email professionnel valides requis.');
    }

    let validTeacherId: string | null = null;
    if (input.schoolRole === 'enseignant' && input.teacherId) {
      const tch = this.db
        .prepare(`SELECT id FROM teachers WHERE id = ? AND tenant_id = ?`)
        .get(input.teacherId, ctx.tenantId) as { id: string } | undefined;
      if (!tch) throw new SaasError(404, 'TEACHER_NOT_FOUND', 'Enseignant introuvable.');
      const existingTeacherAccount = this.db
        .prepare(`SELECT id, email FROM school_users WHERE tenant_id = ? AND teacher_id = ? LIMIT 1`)
        .get(ctx.tenantId, tch.id) as { id: string; email: string } | undefined;
      if (existingTeacherAccount) {
        throw new SaasError(
          409,
          'DUPLICATE_TEACHER_LINK',
          `Cette fiche enseignant est déjà liée au compte ${existingTeacherAccount.email}.`
        );
      }
      validTeacherId = tch.id;
    }

    const requestedStudentIds = Array.isArray(input.studentIds)
      ? Array.from(new Set(input.studentIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)))
      : [];

    if (input.schoolRole === 'parent' && requestedStudentIds.length === 0) {
      throw new SaasError(
        400,
        'PARENT_STUDENTS_REQUIRED',
        'Veuillez associer au moins un élève autorisé à ce compte parent.'
      );
    }

    if (requestedStudentIds.length > 0) {
      const foundStudents = this.db
        .prepare(
          `SELECT id FROM students WHERE tenant_id = ? AND id IN (${requestedStudentIds.map(() => '?').join(',')})`
        )
        .all(ctx.tenantId, ...requestedStudentIds) as Array<{ id: string }>;
      if (foundStudents.length !== requestedStudentIds.length) {
        throw new SaasError(
          404,
          'STUDENT_NOT_FOUND',
          'Un ou plusieurs élèves sélectionnés sont introuvables dans cet établissement.'
        );
      }
    }

    const relationship = normalizeText(input.relationship, 40) || 'Parent';

    const existingGlobalUser = this.db
      .prepare(`SELECT id, tenant_id FROM users WHERE lower(email) = lower(?) LIMIT 1`)
      .get(email) as { id: string; tenant_id: string | null } | undefined;
    if (existingGlobalUser) {
      throw new SaasError(409, 'DUPLICATE_USER', `L’adresse email ${email} est déjà associée à un compte utilisateur.`);
    }

    const baseUrl = getAppBaseUrl(requestOrigin);

    const tx = this.runInTransaction(() => {
      const now = new Date();
      const nowIso = now.toISOString();
      const userId = generateId('usr');
      const schoolUserId = generateId('su');
      const globalRoleCode = input.schoolRole === 'direction' ? 'school_admin' : 'school_staff';

      this.db
        .prepare(
          `INSERT INTO users (id, email, full_name, role_code, tenant_id, password_hash, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, 'pending_activation', ?, ?)`
        )
        .run(userId, email, fullName, globalRoleCode, ctx.tenantId, nowIso, nowIso);

      this.db
        .prepare(
          `INSERT INTO school_users (
            id, user_id, tenant_id, email, full_name, school_role, teacher_id, status, invited_by_user_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_activation', ?, ?, ?)`
        )
        .run(
          schoolUserId,
          userId,
          ctx.tenantId,
          email,
          fullName,
          input.schoolRole,
          validTeacherId,
          ctx.userId,
          nowIso,
          nowIso
        );

      if (input.schoolRole === 'parent') {
        for (const studentId of requestedStudentIds) {
          const matchingGuardian = this.db
            .prepare(
              `SELECT id, relationship FROM guardians
               WHERE tenant_id = ? AND student_id = ? AND lower(trim(COALESCE(email, ''))) = lower(?)
               ORDER BY is_primary DESC LIMIT 1`
            )
            .get(ctx.tenantId, studentId, email) as
            | { id: string; relationship: string }
            | undefined;

          this.db
            .prepare(
              `INSERT INTO parent_student_links (
                id, tenant_id, school_user_id, user_id, student_id, guardian_id, relationship,
                can_view_grades, can_view_attendance, can_view_finance, can_justify_absences,
                created_by_user_id, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 1, ?, ?)`
            )
            .run(
              generateId('psl'),
              ctx.tenantId,
              schoolUserId,
              userId,
              studentId,
              matchingGuardian?.id || null,
              matchingGuardian?.relationship || relationship,
              ctx.userId,
              nowIso
            );
        }
      }

      const { rawToken, tokenHash } = generateOpaqueToken();
      const invitationId = generateId('inv');
      const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 48).toISOString();

      this.db
        .prepare(
          `INSERT INTO invitations (id, user_id, school_id, tenant_id, email, purpose, token_hash, expires_at, used_at, created_at)
           VALUES (?, ?, ?, ?, ?, 'account_activation', ?, ?, NULL, ?)`
        )
        .run(invitationId, userId, ctx.schoolId, ctx.tenantId, email, tokenHash, expiresAt, nowIso);

      const activationUrl = `${baseUrl}/activate?token=${encodeURIComponent(rawToken)}`;

      this.emailService.enqueue({
        idempotencyKey: `school_staff_invite_${invitationId}`,
        eventType: 'account_invitation',
        recipientEmail: email,
        institutionName: ctx.schoolName,
        actionUrl: activationUrl,
      });

      this.recordAudit(
        ctx,
        'school_user',
        schoolUserId,
        'SCHOOL_USER_INVITED',
        `Invitation envoyée à ${email} (rôle : ${input.schoolRole})`
      );

      return { schoolUserId, userId, invitationId, activationUrl, email };
    });

    await this.emailService.processQueue(5);
    return tx;
  }

  async resendSchoolUserInvitation(
    ctx: SchoolActorContext,
    schoolUserId: string,
    requestOrigin?: string
  ) {
    const target = this.db
      .prepare(`SELECT id, user_id, email, full_name, status FROM school_users WHERE id = ? AND tenant_id = ?`)
      .get(schoolUserId, ctx.tenantId) as
      | { id: string; user_id: string; email: string; full_name: string; status: string }
      | undefined;
    if (!target) throw new SaasError(404, 'USER_NOT_FOUND', 'Utilisateur introuvable.');
    if (target.status === 'active') {
      throw new SaasError(409, 'ALREADY_ACTIVE', 'Ce compte est déjà activé.');
    }
    if (target.status === 'inactive') {
      throw new SaasError(409, 'USER_INACTIVE', 'Réactivez ce compte avant de renvoyer une invitation.');
    }

    const baseUrl = getAppBaseUrl(requestOrigin);

    const tx = this.runInTransaction(() => {
      const now = new Date();
      const nowIso = now.toISOString();

      this.db
        .prepare(
          `UPDATE invitations SET used_at = ? WHERE user_id = ? AND tenant_id = ? AND purpose = 'account_activation' AND used_at IS NULL`
        )
        .run(nowIso, target.user_id, ctx.tenantId);

      const { rawToken, tokenHash } = generateOpaqueToken();
      const invitationId = generateId('inv');
      const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 48).toISOString();

      this.db
        .prepare(
          `INSERT INTO invitations (id, user_id, school_id, tenant_id, email, purpose, token_hash, expires_at, used_at, created_at)
           VALUES (?, ?, ?, ?, ?, 'account_activation', ?, ?, NULL, ?)`
        )
        .run(invitationId, target.user_id, ctx.schoolId, ctx.tenantId, target.email, tokenHash, expiresAt, nowIso);

      const activationUrl = `${baseUrl}/activate?token=${encodeURIComponent(rawToken)}`;

      this.emailService.enqueue({
        idempotencyKey: `school_staff_reinvite_${invitationId}`,
        eventType: 'account_invitation',
        recipientEmail: target.email,
        institutionName: ctx.schoolName,
        actionUrl: activationUrl,
      });

      this.recordAudit(
        ctx,
        'school_user',
        target.id,
        'SCHOOL_USER_INVITATION_RESENT',
        `Nouvelle invitation générée pour ${target.email}`
      );

      return { invitationId, activationUrl, email: target.email, expiresAt };
    });

    await this.emailService.processQueue(5);
    return tx;
  }

  updateParentStudentLinks(
    ctx: SchoolActorContext,
    schoolUserId: string,
    studentIds: string[],
    relationship?: string
  ) {
    const target = this.db
      .prepare(`SELECT id, user_id, email, school_role FROM school_users WHERE id = ? AND tenant_id = ?`)
      .get(schoolUserId, ctx.tenantId) as
      | { id: string; user_id: string; email: string; school_role: SchoolRole }
      | undefined;
    if (!target) throw new SaasError(404, 'USER_NOT_FOUND', 'Utilisateur introuvable.');
    if (target.school_role !== 'parent') {
      throw new SaasError(400, 'NOT_A_PARENT_ACCOUNT', 'Ce compte n’a pas le rôle Parent.');
    }

    const cleanIds = Array.from(
      new Set((Array.isArray(studentIds) ? studentIds : []).filter((s): s is string => typeof s === 'string' && s.trim().length > 0))
    );
    if (cleanIds.length === 0) {
      throw new SaasError(400, 'PARENT_STUDENTS_REQUIRED', 'Un compte parent doit rester associé à au moins un élève.');
    }

    const foundStudents = this.db
      .prepare(
        `SELECT id FROM students WHERE tenant_id = ? AND id IN (${cleanIds.map(() => '?').join(',')})`
      )
      .all(ctx.tenantId, ...cleanIds) as Array<{ id: string }>;
    if (foundStudents.length !== cleanIds.length) {
      throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable dans cet établissement.');
    }

    const rel = normalizeText(relationship, 40) || 'Parent';
    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(`DELETE FROM parent_student_links WHERE tenant_id = ? AND school_user_id = ?`)
        .run(ctx.tenantId, target.id);

      for (const studentId of cleanIds) {
        const matchingGuardian = this.db
          .prepare(
            `SELECT id, relationship FROM guardians
             WHERE tenant_id = ? AND student_id = ? AND lower(trim(COALESCE(email, ''))) = lower(?)
             ORDER BY is_primary DESC LIMIT 1`
          )
          .get(ctx.tenantId, studentId, target.email) as
          | { id: string; relationship: string }
          | undefined;

        this.db
          .prepare(
            `INSERT INTO parent_student_links (
              id, tenant_id, school_user_id, user_id, student_id, guardian_id, relationship,
              can_view_grades, can_view_attendance, can_view_finance, can_justify_absences,
              created_by_user_id, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 1, ?, ?)`
          )
          .run(
            generateId('psl'),
            ctx.tenantId,
            target.id,
            target.user_id,
            studentId,
            matchingGuardian?.id || null,
            matchingGuardian?.relationship || rel,
            ctx.userId,
            nowIso
          );
      }

      this.recordAudit(
        ctx,
        'school_user',
        target.id,
        'PARENT_CHILDREN_UPDATED',
        `Rattachements élèves mis à jour pour ${target.email} (${cleanIds.length} élève(s))`
      );
    });

    return { ok: true, count: cleanIds.length };
  }

  updateSchoolUserStatus(
    ctx: SchoolActorContext,
    schoolUserId: string,
    input: { status?: 'active' | 'inactive'; schoolRole?: SchoolRole; teacherId?: string | null }
  ) {
    const target = this.db
      .prepare(`SELECT * FROM school_users WHERE id = ? AND tenant_id = ?`)
      .get(schoolUserId, ctx.tenantId) as
      | {
          id: string;
          user_id: string;
          email: string;
          school_role: SchoolRole;
          teacher_id: string | null;
          status: string;
        }
      | undefined;
    if (!target) throw new SaasError(404, 'USER_NOT_FOUND', 'Utilisateur introuvable.');
    if (target.user_id === ctx.userId && input.status === 'inactive') {
      throw new SaasError(409, 'CANNOT_DEACTIVATE_SELF', 'Vous ne pouvez pas désactiver votre propre compte.');
    }

    const nextRole = input.schoolRole || target.school_role;
    const nextStatus = input.status || target.status;
    const nextTeacherId = input.teacherId !== undefined ? input.teacherId || null : target.teacher_id;

    if (nextRole === 'enseignant' && nextTeacherId) {
      const dupTeacher = this.db
        .prepare(
          `SELECT id, email FROM school_users WHERE tenant_id = ? AND teacher_id = ? AND id != ? LIMIT 1`
        )
        .get(ctx.tenantId, nextTeacherId, target.id) as { id: string; email: string } | undefined;
      if (dupTeacher) {
        throw new SaasError(
          409,
          'DUPLICATE_TEACHER_LINK',
          `Cette fiche enseignant est déjà rattachée au compte ${dupTeacher.email}.`
        );
      }
    }

    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      this.db
        .prepare(`UPDATE school_users SET school_role = ?, teacher_id = ?, status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(nextRole, nextTeacherId, nextStatus, nowIso, schoolUserId, ctx.tenantId);

      const globalStatus = nextStatus === 'inactive' ? 'suspended' : nextStatus === 'pending_activation' ? 'pending_activation' : 'active';
      const globalRole = nextRole === 'direction' ? 'school_admin' : 'school_staff';
      this.db
        .prepare(`UPDATE users SET role_code = ?, status = ?, updated_at = ? WHERE id = ?`)
        .run(globalRole, globalStatus, nowIso, target.user_id);

      if (nextStatus === 'inactive') {
        this.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(target.user_id);
      }

      this.recordAudit(
        ctx,
        'school_user',
        schoolUserId,
        'SCHOOL_USER_UPDATED',
        `Compte ${target.email} mis à jour (rôle: ${nextRole}, statut: ${nextStatus})`
      );
    });

    return { ok: true };
  }

  // =========================================================================
  // 8. ABSENCES & RETARDS (HISTORIQUEMENT TRAÇABLES)
  // =========================================================================

  getAttendanceSheet(ctx: SchoolActorContext, classId: string, date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new SaasError(400, 'INVALID_DATE', 'Date invalide (format AAAA-MM-JJ requis).');
    }
    const cls = this.db
      .prepare(`SELECT id, name, level, academic_year_id FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(classId, ctx.tenantId) as
      | { id: string; name: string; level: string; academic_year_id: string }
      | undefined;
    if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
    this.assertTeacherClassAccess(ctx, classId);

    const roster = this.db
      .prepare(
        `SELECT s.id AS student_id, s.student_code, s.first_name, s.last_name,
                ar.id AS record_id, ar.status, ar.reason, ar.justified, ar.parent_notify_status,
                ar.recorded_by_name, ar.updated_at, ar.history_json
         FROM enrollments e
         JOIN students s ON s.id = e.student_id
         LEFT JOIN attendance_records ar
           ON ar.tenant_id = e.tenant_id AND ar.class_id = e.class_id AND ar.student_id = e.student_id AND ar.attendance_date = ?
         WHERE e.tenant_id = ? AND e.class_id = ? AND e.status = 'confirmee'
         ORDER BY s.last_name ASC, s.first_name ASC`
      )
      .all(date, ctx.tenantId, classId) as Array<Record<string, unknown>>;

    return {
      classInfo: cls,
      attendanceDate: date,
      entries: roster.map((r) => ({
        ...r,
        status: r.status || 'present',
        justified: Boolean(r.justified),
        history: JSON.parse(String(r.history_json || '[]')),
      })),
    };
  }

  saveAttendanceBatch(
    ctx: SchoolActorContext,
    input: {
      classId: string;
      attendanceDate: string;
      entries: Array<{
        studentId: string;
        status: 'present' | 'absent' | 'late';
        reason?: string;
        justified?: boolean;
        parentNotifyStatus?: 'none' | 'draft' | 'ready_for_portal';
      }>;
    }
  ) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.attendanceDate)) {
      throw new SaasError(400, 'INVALID_DATE', 'Date d’appel invalide.');
    }
    const cls = this.db
      .prepare(`SELECT id, name, academic_year_id FROM classes WHERE id = ? AND tenant_id = ?`)
      .get(input.classId, ctx.tenantId) as
      | { id: string; name: string; academic_year_id: string }
      | undefined;
    if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
    this.assertAcademicYearMutable(ctx.tenantId, cls.academic_year_id);
    this.assertTeacherClassAccess(ctx, input.classId);

    const nowIso = new Date().toISOString();

    this.runInTransaction(() => {
      for (const item of input.entries) {
        if (!['present', 'absent', 'late'].includes(item.status)) {
          throw new SaasError(400, 'INVALID_STATUS', 'Statut de présence invalide.');
        }

        const enrolled = this.db
          .prepare(
            `SELECT id FROM enrollments WHERE tenant_id = ? AND class_id = ? AND student_id = ? AND status != 'annulee' LIMIT 1`
          )
          .get(ctx.tenantId, input.classId, item.studentId);
        if (!enrolled) {
          throw new SaasError(400, 'STUDENT_NOT_IN_CLASS', 'L’élève ne fait pas partie de cette classe.');
        }

        const existing = this.db
          .prepare(
            `SELECT * FROM attendance_records WHERE tenant_id = ? AND class_id = ? AND student_id = ? AND attendance_date = ?`
          )
          .get(ctx.tenantId, input.classId, item.studentId, input.attendanceDate) as
          | {
              id: string;
              status: string;
              reason: string | null;
              justified: number;
              history_json: string;
            }
          | undefined;

        const reason = normalizeText(item.reason, 240);
        const justified = item.justified ? 1 : 0;
        const notifyStatus =
          item.status === 'present'
            ? 'none'
            : item.parentNotifyStatus === 'ready_for_portal'
            ? 'ready_for_portal'
            : 'draft';

        if (existing) {
          const prevHistory = JSON.parse(existing.history_json || '[]') as Array<Record<string, unknown>>;
          const changed =
            existing.status !== item.status ||
            (existing.reason || '') !== reason ||
            existing.justified !== justified;
          if (changed) {
            prevHistory.push({
              at: nowIso,
              byUserId: ctx.userId,
              byName: ctx.fullName,
              fromStatus: existing.status,
              toStatus: item.status,
              reason: reason || null,
              justified: Boolean(justified),
            });
          }
          this.db
            .prepare(
              `UPDATE attendance_records
               SET status = ?, reason = ?, justified = ?, parent_notify_status = ?, recorded_by_user_id = ?, recorded_by_name = ?, history_json = ?, updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(
              item.status,
              reason || null,
              justified,
              notifyStatus,
              ctx.userId,
              ctx.fullName,
              JSON.stringify(prevHistory.slice(-20)),
              nowIso,
              existing.id,
              ctx.tenantId
            );
        } else {
          const initialHistory = [
            {
              at: nowIso,
              byUserId: ctx.userId,
              byName: ctx.fullName,
              fromStatus: null,
              toStatus: item.status,
              reason: reason || null,
              justified: Boolean(justified),
            },
          ];
          this.db
            .prepare(
              `INSERT INTO attendance_records (
                id, tenant_id, academic_year_id, class_id, student_id, attendance_date, status, reason, justified,
                parent_notify_status, recorded_by_user_id, recorded_by_name, history_json, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              generateId('att'),
              ctx.tenantId,
              cls.academic_year_id,
              input.classId,
              item.studentId,
              input.attendanceDate,
              item.status,
              reason || null,
              justified,
              notifyStatus,
              ctx.userId,
              ctx.fullName,
              JSON.stringify(initialHistory),
              nowIso,
              nowIso
            );
        }
      }

      const absentCnt = input.entries.filter((e) => e.status === 'absent').length;
      const lateCnt = input.entries.filter((e) => e.status === 'late').length;
      this.recordAudit(
        ctx,
        'attendance',
        input.classId,
        'ATTENDANCE_SAVED',
        `Appel enregistré pour ${cls.name} (${input.attendanceDate}) : ${absentCnt} absent(s), ${lateCnt} retard(s)`
      );
    });

    return { ok: true };
  }

  getAttendanceSummary(ctx: SchoolActorContext, query: { academicYearId?: string; classId?: string }) {
    const where: string[] = [`ar.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`ar.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query.classId && query.classId !== 'all') {
      this.assertTeacherClassAccess(ctx, query.classId);
      where.push(`ar.class_id = ?`);
      params.push(query.classId);
    } else if (ctx.schoolRole === 'enseignant') {
      const assigned = Array.from(this.getTeacherAssignedClassIds(ctx.tenantId, ctx.teacherId));
      if (assigned.length === 0) return [];
      where.push(`ar.class_id IN (${assigned.map(() => '?').join(',')})`);
      params.push(...assigned);
    }

    return this.db
      .prepare(
        `SELECT s.id AS student_id, s.student_code, s.first_name, s.last_name,
                c.name AS class_name,
                SUM(CASE WHEN ar.status = 'present' THEN 1 ELSE 0 END) AS present_count,
                SUM(CASE WHEN ar.status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
                SUM(CASE WHEN ar.status = 'late' THEN 1 ELSE 0 END) AS late_count,
                SUM(CASE WHEN ar.status = 'absent' AND ar.justified = 0 THEN 1 ELSE 0 END) AS unjustified_absences
         FROM attendance_records ar
         JOIN students s ON s.id = ar.student_id
         JOIN classes c ON c.id = ar.class_id
         WHERE ${where.join(' AND ')}
         GROUP BY s.id, c.id
         ORDER BY absent_count DESC, late_count DESC`
      )
      .all(...params);
  }

  listParentJustifications(
    ctx: SchoolActorContext,
    query: { status?: string; classId?: string }
  ) {
    const where: string[] = [`pj.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];

    if (query.status && query.status !== 'all') {
      where.push(`pj.status = ?`);
      params.push(query.status);
    }
    if (query.classId && query.classId !== 'all') {
      this.assertTeacherClassAccess(ctx, query.classId);
      where.push(`pj.class_id = ?`);
      params.push(query.classId);
    } else if (ctx.schoolRole === 'enseignant') {
      const assigned = Array.from(this.getTeacherAssignedClassIds(ctx.tenantId, ctx.teacherId));
      if (assigned.length === 0) return [];
      where.push(`pj.class_id IN (${assigned.map(() => '?').join(',')})`);
      params.push(...assigned);
    }

    return this.db
      .prepare(
        `SELECT pj.*,
                st.student_code, st.first_name, st.last_name,
                c.name AS class_name,
                u.full_name AS submitted_by_name, u.email AS submitted_by_email,
                ar.status AS attendance_status, ar.justified AS attendance_justified
         FROM parent_justifications pj
         JOIN students st ON st.id = pj.student_id
         LEFT JOIN classes c ON c.id = pj.class_id
         JOIN users u ON u.id = pj.submitted_by_user_id
         LEFT JOIN attendance_records ar ON ar.id = pj.attendance_record_id
         WHERE ${where.join(' AND ')}
         ORDER BY CASE WHEN pj.status = 'pending' THEN 0 ELSE 1 END, pj.created_at DESC
         LIMIT 120`
      )
      .all(...params);
  }

  reviewParentJustification(
    ctx: SchoolActorContext,
    justificationId: string,
    input: { status: 'approved' | 'rejected'; reviewNote?: string }
  ) {
    if (!['direction', 'administration'].includes(ctx.schoolRole)) {
      throw new SaasError(403, 'FORBIDDEN_ROLE', 'Seule la Direction ou l’Administration peut valider un justificatif.');
    }
    if (!['approved', 'rejected'].includes(input.status)) {
      throw new SaasError(400, 'INVALID_STATUS', 'Décision invalide.');
    }

    const row = this.db
      .prepare(
        `SELECT pj.*, st.first_name, st.last_name
         FROM parent_justifications pj
         JOIN students st ON st.id = pj.student_id
         WHERE pj.id = ? AND pj.tenant_id = ?`
      )
      .get(justificationId, ctx.tenantId) as
      | {
          id: string;
          student_id: string;
          class_id: string | null;
          attendance_record_id: string | null;
          absence_date: string;
          submitted_by_user_id: string;
          reason: string;
          status: string;
          first_name: string;
          last_name: string;
        }
      | undefined;
    if (!row) throw new SaasError(404, 'JUSTIFICATION_NOT_FOUND', 'Justificatif introuvable.');

    const nowIso = new Date().toISOString();
    const reviewNote = normalizeText(input.reviewNote, 300) || null;

    this.runInTransaction(() => {
      this.db
        .prepare(
          `UPDATE parent_justifications
           SET status = ?, review_note = ?, reviewed_by_user_id = ?, reviewed_by_name = ?, reviewed_at = ?, updated_at = ?
           WHERE id = ? AND tenant_id = ?`
        )
        .run(input.status, reviewNote, ctx.userId, ctx.fullName, nowIso, nowIso, row.id, ctx.tenantId);

      if (input.status === 'approved') {
        const targetRecord = row.attendance_record_id
          ? (this.db
              .prepare(`SELECT id, status, reason, history_json FROM attendance_records WHERE id = ? AND tenant_id = ?`)
              .get(row.attendance_record_id, ctx.tenantId) as
              | { id: string; status: string; reason: string | null; history_json: string }
              | undefined)
          : (this.db
              .prepare(
                `SELECT id, status, reason, history_json FROM attendance_records
                 WHERE tenant_id = ? AND student_id = ? AND attendance_date = ? AND status IN ('absent', 'late')
                 LIMIT 1`
              )
              .get(ctx.tenantId, row.student_id, row.absence_date) as
              | { id: string; status: string; reason: string | null; history_json: string }
              | undefined);

        if (targetRecord) {
          const hist = JSON.parse(targetRecord.history_json || '[]') as Array<Record<string, unknown>>;
          hist.push({
            at: nowIso,
            byUserId: ctx.userId,
            byName: ctx.fullName,
            fromStatus: targetRecord.status,
            toStatus: targetRecord.status,
            reason: targetRecord.reason || row.reason,
            justified: true,
          });
          this.db
            .prepare(
              `UPDATE attendance_records
               SET justified = 1, reason = COALESCE(NULLIF(reason, ''), ?), history_json = ?, updated_at = ?
               WHERE id = ? AND tenant_id = ?`
            )
            .run(row.reason, JSON.stringify(hist.slice(-20)), nowIso, targetRecord.id, ctx.tenantId);
        }
      }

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
          row.submitted_by_user_id,
          input.status === 'approved'
            ? `Justificatif validé (${row.first_name} ${row.last_name})`
            : `Justificatif non retenu (${row.first_name} ${row.last_name})`,
          reviewNote ||
            (input.status === 'approved'
              ? `Le justificatif du ${row.absence_date} a été validé par l’établissement.`
              : `Le justificatif du ${row.absence_date} nécessite un complément auprès de la vie scolaire.`),
          row.id,
          nowIso
        );

      this.recordAudit(
        ctx,
        'parent_justification',
        row.id,
        input.status === 'approved' ? 'JUSTIFICATION_APPROVED' : 'JUSTIFICATION_REJECTED',
        `Justificatif du ${row.absence_date} pour ${row.first_name} ${row.last_name} → ${input.status}`
      );
    });

    return { ok: true, status: input.status };
  }

  // =========================================================================
  // 9. FRAIS DE SCOLARITÉ, ÉCHÉANCES, PAIEMENTS & REÇUS
  // =========================================================================

  listFeeTypes(ctx: SchoolActorContext) {
    return this.db
      .prepare(`SELECT * FROM fee_types WHERE tenant_id = ? ORDER BY category ASC, name ASC`)
      .all(ctx.tenantId);
  }

  createFeeType(
    ctx: SchoolActorContext,
    input: {
      code?: string;
      name: string;
      category: string;
      defaultAmount: number;
      periodicity?: string;
      targetLevel?: string | null;
      targetClassId?: string | null;
      description?: string | null;
    }
  ) {
    const name = normalizeText(input.name, 80);
    const allowedCategories = [
      'inscription',
      'reinscription',
      'mensualite',
      'transport',
      'cantine',
      'activites',
      'fournitures',
      'autre',
    ];
    const category = allowedCategories.includes(input.category) ? input.category : 'autre';
    const periodicity = ['unique', 'mensuel', 'trimestriel', 'annuel'].includes(
      String(input.periodicity || '')
    )
      ? String(input.periodicity)
      : ['mensualite', 'transport', 'cantine'].includes(category)
      ? 'mensuel'
      : 'unique';
    const targetLevel = normalizeText(input.targetLevel, 50) || null;
    const targetClassId = input.targetClassId ? String(input.targetClassId).trim() : null;
    if (targetClassId) {
      const cls = this.db
        .prepare(`SELECT id FROM classes WHERE id = ? AND tenant_id = ?`)
        .get(targetClassId, ctx.tenantId);
      if (!cls) throw new SaasError(404, 'CLASS_NOT_FOUND', 'Classe cible introuvable.');
    }
    const description = normalizeText(input.description, 240) || null;
    const defaultAmount = Math.max(0, Math.round(Number(input.defaultAmount) * 100) / 100);
    const code = normalizeText(input.code, 24) || generateReferenceCode('FR');
    if (name.length < 2 || defaultAmount <= 0) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Libellé et montant positif requis.');
    }

    const dup = this.db
      .prepare(`SELECT id FROM fee_types WHERE tenant_id = ? AND lower(code) = lower(?)`)
      .get(ctx.tenantId, code);
    if (dup) throw new SaasError(409, 'DUPLICATE_FEE_CODE', `Le code frais ${code} existe déjà.`);

    const id = generateId('fee');
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO fee_types (
          id, tenant_id, code, name, category, default_amount, periodicity,
          target_level, target_class_id, description, enabled, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      )
      .run(
        id,
        ctx.tenantId,
        code,
        name,
        category,
        defaultAmount,
        periodicity,
        targetLevel,
        targetClassId,
        description,
        nowIso,
        nowIso
      );
    this.recordAudit(ctx, 'fee_type', id, 'FEE_TYPE_CREATED', `Type de frais « ${name} » (${defaultAmount}) créé`);
    return { id, code };
  }

  listStudentCharges(
    ctx: SchoolActorContext,
    query: { academicYearId?: string; status?: string; studentId?: string }
  ) {
    const where: string[] = [`sc.tenant_id = ?`];
    const params: (string | number)[] = [ctx.tenantId];
    if (query.academicYearId && query.academicYearId !== 'all') {
      where.push(`sc.academic_year_id = ?`);
      params.push(query.academicYearId);
    }
    if (query.status && query.status !== 'all') {
      where.push(`sc.status = ?`);
      params.push(query.status);
    }
    if (query.studentId) {
      where.push(`sc.student_id = ?`);
      params.push(query.studentId);
    }

    const charges = this.db
      .prepare(
        `SELECT sc.*, s.student_code, s.first_name, s.last_name, ay.name AS academic_year_name,
                ft.category AS fee_category
         FROM student_charges sc
         JOIN students s ON s.id = sc.student_id
         JOIN academic_years ay ON ay.id = sc.academic_year_id
         LEFT JOIN fee_types ft ON ft.id = sc.fee_type_id
         WHERE ${where.join(' AND ')}
         ORDER BY sc.due_date ASC, sc.created_at DESC`
      )
      .all(...params);

    const payments = this.db
      .prepare(
        `SELECT sp.*, sr.receipt_number, s.first_name, s.last_name, s.student_code
         FROM school_payments sp
         LEFT JOIN school_receipts sr ON sr.payment_id = sp.id
         JOIN students s ON s.id = sp.student_id
         WHERE sp.tenant_id = ?
         ORDER BY sp.created_at DESC LIMIT 100`
      )
      .all(ctx.tenantId);

    return { charges, recentPayments: payments };
  }

  createStudentCharge(
    ctx: SchoolActorContext,
    input: {
      academicYearId: string;
      studentId?: string;
      classId?: string;
      feeTypeId?: string | null;
      label: string;
      dueDate: string;
      baseAmount: number;
      discountAmount?: number;
      notes?: string;
    }
  ) {
    this.assertAcademicYearMutable(ctx.tenantId, input.academicYearId);
    const label = normalizeText(input.label, 120);
    const dueDate = normalizeText(input.dueDate, 20);
    const baseAmount = Math.round(Number(input.baseAmount) * 100) / 100;
    const discountAmount = Math.max(0, Math.round((Number(input.discountAmount) || 0) * 100) / 100);
    if (label.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || baseAmount <= 0) {
      throw new SaasError(400, 'VALIDATION_ERROR', 'Libellé, date d’échéance et montant positif requis.');
    }
    if (discountAmount > baseAmount) {
      throw new SaasError(400, 'INVALID_DISCOUNT', 'La remise ne peut pas dépasser le montant de base.');
    }
    if (discountAmount > 0 && ctx.schoolRole !== 'direction' && ctx.schoolRole !== 'administration') {
      throw new SaasError(403, 'FORBIDDEN_DISCOUNT', 'Seuls Direction et Administration peuvent accorder une remise.');
    }

    const netAmount = Math.round((baseAmount - discountAmount) * 100) / 100;
    const status = netAmount === 0 ? 'paid' : 'unpaid';
    const nowIso = new Date().toISOString();

    let targetStudentIds: string[] = [];
    if (input.studentId) {
      const stu = this.db
        .prepare(`SELECT id FROM students WHERE id = ? AND tenant_id = ?`)
        .get(input.studentId, ctx.tenantId) as { id: string } | undefined;
      if (!stu) throw new SaasError(404, 'STUDENT_NOT_FOUND', 'Élève introuvable.');
      targetStudentIds = [stu.id];
    } else if (input.classId) {
      const rows = this.db
        .prepare(`SELECT student_id FROM enrollments WHERE tenant_id = ? AND class_id = ? AND status = 'confirmee'`)
        .all(ctx.tenantId, input.classId) as Array<{ student_id: string }>;
      if (rows.length === 0) {
        throw new SaasError(400, 'EMPTY_CLASS', 'Aucun élève confirmé dans cette classe.');
      }
      targetStudentIds = rows.map((r) => r.student_id);
    } else {
      throw new SaasError(400, 'TARGET_REQUIRED', 'Sélectionnez un élève ou une classe.');
    }

    const createdIds: string[] = [];
    this.runInTransaction(() => {
      const ins = this.db.prepare(
        `INSERT INTO student_charges (
          id, tenant_id, academic_year_id, student_id, class_id, fee_type_id, label, due_date,
          base_amount, discount_amount, net_amount, paid_amount, status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
      );
      const findEnrClass = this.db.prepare(
        `SELECT class_id FROM enrollments
         WHERE tenant_id = ? AND student_id = ? AND academic_year_id = ? AND status = 'confirmee'
         ORDER BY updated_at DESC LIMIT 1`
      );
      const insHistory = this.db.prepare(
        `INSERT INTO financial_charge_history (
          id, tenant_id, charge_id, action, details, new_due_date, new_net_amount, actor_user_id, actor_name, created_at
        ) VALUES (?, ?, ?, 'created', ?, ?, ?, ?, ?, ?)`
      );
      for (const sid of targetStudentIds) {
        const resolvedClassId =
          input.classId ||
          ((findEnrClass.get(ctx.tenantId, sid, input.academicYearId) as { class_id?: string } | undefined)
            ?.class_id ?? null);
        const id = generateId('chg');
        ins.run(
          id,
          ctx.tenantId,
          input.academicYearId,
          sid,
          resolvedClassId,
          input.feeTypeId || null,
          label,
          dueDate,
          baseAmount,
          discountAmount,
          netAmount,
          status,
          normalizeText(input.notes, 300) || null,
          nowIso,
          nowIso
        );
        insHistory.run(
          generateId('fhist'),
          ctx.tenantId,
          id,
          `Échéance « ${label} » créée (net : ${netAmount})`,
          dueDate,
          netAmount,
          ctx.userId,
          ctx.fullName,
          nowIso
        );
        createdIds.push(id);
      }

      this.recordAudit(
        ctx,
        'student_charge',
        createdIds[0],
        'CHARGE_CREATED',
        `Échéance « ${label} » (${netAmount}) créée pour ${createdIds.length} élève(s)`
      );
    });

    return { createdIds, count: createdIds.length };
  }

  updateStudentCharge(
    ctx: SchoolActorContext,
    chargeId: string,
    input: { discountAmount?: number; status?: 'cancelled'; notes?: string }
  ) {
    const existing = this.db
      .prepare(`SELECT * FROM student_charges WHERE id = ? AND tenant_id = ?`)
      .get(chargeId, ctx.tenantId) as
      | {
          id: string;
          base_amount: number;
          discount_amount: number;
          paid_amount: number;
          status: string;
          notes: string | null;
        }
      | undefined;
    if (!existing) throw new SaasError(404, 'CHARGE_NOT_FOUND', 'Échéance introuvable.');

    const nowIso = new Date().toISOString();
    if (input.status === 'cancelled') {
      if (existing.paid_amount > 0) {
        throw new SaasError(409, 'CANNOT_CANCEL_PAID', 'Impossible d’annuler une échéance ayant déjà reçu un paiement.');
      }
      this.db
        .prepare(`UPDATE student_charges SET status = 'cancelled', updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(nowIso, chargeId, ctx.tenantId);
      this.recordAudit(ctx, 'student_charge', chargeId, 'CHARGE_CANCELLED', `Échéance annulée`);
      return { ok: true };
    }

    const nextDiscount =
      input.discountAmount !== undefined
        ? Math.max(0, Math.round(Number(input.discountAmount) * 100) / 100)
        : existing.discount_amount;
    if (nextDiscount > existing.base_amount) {
      throw new SaasError(400, 'INVALID_DISCOUNT', 'Remise supérieure au montant de base.');
    }
    const nextNet = Math.round((existing.base_amount - nextDiscount) * 100) / 100;
    if (nextNet < existing.paid_amount) {
      throw new SaasError(409, 'DISCOUNT_CONFLICT', 'Le net après remise ne peut pas être inférieur au montant déjà encaissé.');
    }

    const nextStatus =
      existing.paid_amount >= nextNet ? 'paid' : existing.paid_amount > 0 ? 'partial' : 'unpaid';

    this.db
      .prepare(
        `UPDATE student_charges SET discount_amount = ?, net_amount = ?, status = ?, notes = ?, updated_at = ?
         WHERE id = ? AND tenant_id = ?`
      )
      .run(
        nextDiscount,
        nextNet,
        nextStatus,
        input.notes !== undefined ? normalizeText(input.notes, 300) : existing.notes,
        nowIso,
        chargeId,
        ctx.tenantId
      );
    this.recordAudit(ctx, 'student_charge', chargeId, 'CHARGE_UPDATED', `Remise/échéance ajustée (net: ${nextNet})`);
    return { ok: true };
  }

  recordSchoolPayment(
    ctx: SchoolActorContext,
    input: {
      chargeId: string;
      amount: number;
      paymentMethod: 'especes' | 'virement' | 'cheque' | 'carte';
      paymentDate?: string;
      reference?: string;
    }
  ) {
    const amount = Math.round(Number(input.amount) * 100) / 100;
    if (amount <= 0) {
      throw new SaasError(400, 'INVALID_AMOUNT', 'Le montant encaissé doit être positif.');
    }
    const method = ['especes', 'virement', 'cheque', 'carte'].includes(input.paymentMethod)
      ? input.paymentMethod
      : 'especes';
    const paymentDate = normalizeText(input.paymentDate, 20) || new Date().toISOString().slice(0, 10);

    return this.runInTransaction(() => {
      const charge = this.db
        .prepare(`SELECT * FROM student_charges WHERE id = ? AND tenant_id = ?`)
        .get(input.chargeId, ctx.tenantId) as
        | {
            id: string;
            student_id: string;
            label: string;
            net_amount: number;
            paid_amount: number;
            status: string;
          }
        | undefined;
      if (!charge) throw new SaasError(404, 'CHARGE_NOT_FOUND', 'Échéance introuvable.');
      if (charge.status === 'cancelled') {
        throw new SaasError(409, 'CHARGE_CANCELLED', 'Cette échéance a été annulée.');
      }

      const remaining = Math.round((charge.net_amount - charge.paid_amount) * 100) / 100;
      if (amount > remaining + 0.001) {
        throw new SaasError(
          400,
          'OVERPAYMENT_NOT_ALLOWED',
          `Le montant (${amount}) dépasse le solde restant dû (${remaining}).`
        );
      }

      const nextPaid = Math.round((charge.paid_amount + amount) * 100) / 100;
      const finSettings = this.db
        .prepare(`SELECT receipt_prefix, allow_partial_payments FROM financial_settings WHERE tenant_id = ?`)
        .get(ctx.tenantId) as { receipt_prefix?: string; allow_partial_payments?: number } | undefined;

      if (finSettings && finSettings.allow_partial_payments === 0 && nextPaid < charge.net_amount - 0.001) {
        throw new SaasError(
          400,
          'PARTIAL_PAYMENT_DISABLED',
          'Les paiements partiels sont désactivés dans les paramètres financiers de l’établissement.'
        );
      }

      const nextStatus = nextPaid >= charge.net_amount - 0.001 ? 'paid' : 'partial';
      const nowIso = new Date().toISOString();

      const paymentId = generateId('spay');
      const receiptId = generateId('rec');
      const receiptPrefix = (finSettings?.receipt_prefix || 'REC').replace(/[^A-Z0-9_-]/gi, '').slice(0, 8) || 'REC';
      const receiptNumber = generateReferenceCode(receiptPrefix);

      this.db
        .prepare(
          `INSERT INTO school_payments (
            id, tenant_id, charge_id, student_id, amount, payment_method, payment_date, reference, recorded_by_user_id, recorded_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          paymentId,
          ctx.tenantId,
          charge.id,
          charge.student_id,
          amount,
          method,
          paymentDate,
          normalizeText(input.reference, 80) || null,
          ctx.userId,
          ctx.fullName,
          nowIso
        );

      this.db
        .prepare(`UPDATE student_charges SET paid_amount = ?, status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`)
        .run(nextPaid, nextStatus, nowIso, charge.id, ctx.tenantId);

      this.db
        .prepare(
          `INSERT INTO school_receipts (id, tenant_id, payment_id, receipt_number, student_id, amount, issued_at, issued_by_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(receiptId, ctx.tenantId, paymentId, receiptNumber, charge.student_id, amount, nowIso, ctx.fullName);

      this.db
        .prepare(
          `INSERT INTO financial_charge_history (
            id, tenant_id, charge_id, action, details, new_net_amount, actor_user_id, actor_name, created_at
          ) VALUES (?, ?, ?, 'payment_recorded', ?, ?, ?, ?, ?)`
        )
        .run(
          generateId('fhist'),
          ctx.tenantId,
          charge.id,
          `Paiement de ${amount} (${method}) — Reçu ${receiptNumber}`,
          charge.net_amount,
          ctx.userId,
          ctx.fullName,
          nowIso
        );

      this.recordAudit(
        ctx,
        'school_payment',
        paymentId,
        'SCHOOL_PAYMENT_RECORDED',
        `Paiement ${amount} (${method}) enregistré — Reçu ${receiptNumber} (${charge.label})`
      );

      return {
        paymentId,
        receiptId,
        receiptNumber,
        newPaidAmount: nextPaid,
        remainingBalance: Math.max(0, Math.round((charge.net_amount - nextPaid) * 100) / 100),
        chargeStatus: nextStatus,
      };
    });
  }

  getReceiptDetail(ctx: SchoolActorContext, paymentId: string) {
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
      .get(paymentId, ctx.tenantId);
    if (!row) throw new SaasError(404, 'RECEIPT_NOT_FOUND', 'Reçu introuvable.');
    return { receipt: row, school: this.getSettings(ctx) };
  }

  // =========================================================================
  // 10. RAPPORTS, EXPORTS & SAUVEGARDE TENANT
  // =========================================================================

  getReports(ctx: SchoolActorContext, query: { academicYearId?: string; classId?: string }) {
    const yearClause = query.academicYearId && query.academicYearId !== 'all' ? ` AND c.academic_year_id = ?` : '';
    const yearParams = query.academicYearId && query.academicYearId !== 'all' ? [query.academicYearId] : [];
    const classClause = query.classId && query.classId !== 'all' ? ` AND c.id = ?` : '';
    const classParams = query.classId && query.classId !== 'all' ? [query.classId] : [];

    const enrollmentStats = this.db
      .prepare(
        `SELECT c.id AS class_id, c.name AS class_name, c.level, c.max_capacity,
                SUM(CASE WHEN e.status = 'confirmee' THEN 1 ELSE 0 END) AS confirmed_count,
                SUM(CASE WHEN e.status IN ('brouillon', 'en_attente') THEN 1 ELSE 0 END) AS pending_count
         FROM classes c
         LEFT JOIN enrollments e ON e.class_id = c.id AND e.tenant_id = c.tenant_id
         WHERE c.tenant_id = ? ${yearClause} ${classClause}
         GROUP BY c.id
         ORDER BY c.level ASC, c.name ASC`
      )
      .all(ctx.tenantId, ...yearParams, ...classParams);

    const attWhere: string[] = [`ar.tenant_id = ?`];
    const attParams: (string | number)[] = [ctx.tenantId];
    if (query.academicYearId && query.academicYearId !== 'all') {
      attWhere.push(`ar.academic_year_id = ?`);
      attParams.push(query.academicYearId);
    }
    if (query.classId && query.classId !== 'all') {
      attWhere.push(`ar.class_id = ?`);
      attParams.push(query.classId);
    }

    const attendanceByClass = this.db
      .prepare(
        `SELECT c.id AS class_id, c.name AS class_name,
                SUM(CASE WHEN ar.status = 'present' THEN 1 ELSE 0 END) AS present_count,
                SUM(CASE WHEN ar.status = 'absent' THEN 1 ELSE 0 END) AS absent_count,
                SUM(CASE WHEN ar.status = 'late' THEN 1 ELSE 0 END) AS late_count
         FROM attendance_records ar
         JOIN classes c ON c.id = ar.class_id
         WHERE ${attWhere.join(' AND ')}
         GROUP BY c.id`
      )
      .all(...attParams);

    let financeSummary = null;
    if (ctx.schoolRole === 'direction' || ctx.schoolRole === 'administration') {
      const finWhere: string[] = [`sc.tenant_id = ?`, `sc.status != 'cancelled'`];
      const finParams: (string | number)[] = [ctx.tenantId];
      if (query.academicYearId && query.academicYearId !== 'all') {
        finWhere.push(`sc.academic_year_id = ?`);
        finParams.push(query.academicYearId);
      }
      financeSummary = this.db
        .prepare(
          `SELECT
             COALESCE(SUM(sc.net_amount), 0) AS total_billed,
             COALESCE(SUM(sc.paid_amount), 0) AS total_collected,
             COALESCE(SUM(MAX(0, sc.net_amount - sc.paid_amount)), 0) AS total_unpaid,
             SUM(CASE WHEN sc.status = 'paid' THEN 1 ELSE 0 END) AS paid_charges,
             SUM(CASE WHEN sc.status IN ('unpaid', 'partial') THEN 1 ELSE 0 END) AS open_charges
           FROM student_charges sc
           WHERE ${finWhere.join(' AND ')}`
        )
        .get(...finParams);
    }

    return {
      generatedAt: new Date().toISOString(),
      enrollmentStats,
      attendanceByClass,
      financeSummary,
    };
  }

  exportReportsCsv(ctx: SchoolActorContext, query: { academicYearId?: string; classId?: string }): string {
    const rep = this.getReports(ctx, query);
    const rows = rep.enrollmentStats as Array<{
      class_name: string;
      level: string;
      max_capacity: number;
      confirmed_count: number;
      pending_count: number;
    }>;

    const header = ['Classe', 'Niveau', 'Capacité', 'Inscrits confirmés', 'En attente'].join(';');
    const lines = rows.map((r) =>
      [
        sanitizeCsvCell(r.class_name),
        sanitizeCsvCell(r.level),
        sanitizeCsvCell(r.max_capacity),
        sanitizeCsvCell(r.confirmed_count),
        sanitizeCsvCell(r.pending_count),
      ].join(';')
    );
    this.recordAudit(ctx, 'report', 'csv', 'REPORT_EXPORTED', `Export CSV du rapport d’effectifs (${rows.length} classes)`);
    return [header, ...lines].join('\n');
  }

  exportFullTenantBackup(ctx: SchoolActorContext) {
    const tenantId = ctx.tenantId;
    const backup = {
      exportedAt: new Date().toISOString(),
      tenantId,
      school: this.getSettings(ctx),
      academicYears: this.db.prepare(`SELECT * FROM academic_years WHERE tenant_id = ?`).all(tenantId),
      terms: this.db.prepare(`SELECT * FROM terms WHERE tenant_id = ?`).all(tenantId),
      subjects: this.db.prepare(`SELECT * FROM subjects WHERE tenant_id = ?`).all(tenantId),
      teachers: this.db.prepare(`SELECT * FROM teachers WHERE tenant_id = ?`).all(tenantId),
      classes: this.db.prepare(`SELECT * FROM classes WHERE tenant_id = ?`).all(tenantId),
      students: this.db.prepare(`SELECT * FROM students WHERE tenant_id = ?`).all(tenantId),
      guardians: this.db.prepare(`SELECT * FROM guardians WHERE tenant_id = ?`).all(tenantId),
      enrollments: this.db.prepare(`SELECT * FROM enrollments WHERE tenant_id = ?`).all(tenantId),
      classAssignments: this.db.prepare(`SELECT * FROM class_assignments WHERE tenant_id = ?`).all(tenantId),
      attendanceRecords: this.db.prepare(`SELECT * FROM attendance_records WHERE tenant_id = ?`).all(tenantId),
      feeTypes: this.db.prepare(`SELECT * FROM fee_types WHERE tenant_id = ?`).all(tenantId),
      studentCharges: this.db.prepare(`SELECT * FROM student_charges WHERE tenant_id = ?`).all(tenantId),
      schoolPayments: this.db.prepare(`SELECT * FROM school_payments WHERE tenant_id = ?`).all(tenantId),
      schoolReceipts: this.db.prepare(`SELECT * FROM school_receipts WHERE tenant_id = ?`).all(tenantId),
    };
    this.recordAudit(ctx, 'backup', tenantId, 'BACKUP_EXPORTED', `Sauvegarde JSON complète de l’établissement exportée`);
    return backup;
  }

  exportEntitySpreadsheet(
    ctx: SchoolActorContext,
    entity: 'students' | 'classes' | 'teachers' | 'subjects',
    formatRaw: string,
    filters?: { academicYearId?: string; status?: string; level?: string; classId?: string; q?: string }
  ): { buffer: Buffer; contentType: string; fileName: string } {
    const format = formatRaw === 'xlsx' ? 'xlsx' : 'csv';
    let sheetName = 'Export';
    let headers: string[] = [];
    let rows: Array<Array<string | number | null | undefined>> = [];

    if (entity === 'students') {
      sheetName = 'Élèves';
      headers = ['Matricule', 'Nom', 'Prénom', 'Date naissance', 'Genre', 'Niveau', 'Classe', 'Année scolaire', 'Statut', 'Responsable'];
      const res = this.listStudents(ctx, { ...filters, page: 1, pageSize: 200 });
      rows = (res.items as Array<Record<string, unknown>>).map((s) => [
        String(s.student_code || ''),
        String(s.last_name || ''),
        String(s.first_name || ''),
        String(s.birth_date || ''),
        String(s.gender || ''),
        String(s.current_level || ''),
        String(s.current_class_name || ''),
        String(s.current_academic_year_name || ''),
        String(s.status || ''),
        String(s.primary_guardian || ''),
      ]);
    } else if (entity === 'classes') {
      sheetName = 'Classes';
      headers = ['Classe', 'Niveau', 'Section', 'Capacité', 'Effectif', 'Professeur principal', 'Année scolaire', 'Statut'];
      const list = this.listClasses(ctx, filters?.academicYearId) as Array<Record<string, unknown>>;
      rows = list.map((c) => [
        String(c.name || ''),
        String(c.level || ''),
        String(c.section_group || ''),
        Number(c.max_capacity || 0),
        Number(c.enrolled_count || 0),
        String(c.homeroom_teacher_name || ''),
        String(c.academic_year_name || ''),
        String(c.status || ''),
      ]);
    } else if (entity === 'teachers') {
      sheetName = 'Enseignants';
      headers = ['Matricule', 'Nom', 'Prénom', 'Email professionnel', 'Téléphone', 'Spécialité', 'Classes attribuées', 'Statut'];
      const res = this.listTeachers(ctx, { ...filters, page: 1, pageSize: 200 });
      rows = (res.items as Array<Record<string, unknown>>).map((t) => {
        const asgs = Array.isArray(t.assignments) ? (t.assignments as Array<Record<string, unknown>>) : [];
        const classNames = Array.from(new Set(asgs.map((a) => String(a.class_name || '')).filter(Boolean))).join('; ');
        return [
          String(t.employee_code || ''),
          String(t.last_name || ''),
          String(t.first_name || ''),
          String(t.email || ''),
          String(t.phone || ''),
          String(t.specialty || ''),
          classNames,
          String(t.status || ''),
        ];
      });
    } else {
      sheetName = 'Matières';
      headers = ['Code', 'Matière', 'Niveau', 'Coefficient', 'Statut'];
      const list = this.db
        .prepare(`SELECT code, name, level, COALESCE(coefficient, 1) AS coefficient, COALESCE(status, 'active') AS status FROM subjects WHERE tenant_id = ? ORDER BY name ASC`)
        .all(ctx.tenantId) as Array<Record<string, unknown>>;
      rows = list.map((s) => [
        String(s.code || ''),
        String(s.name || ''),
        String(s.level || ''),
        Number(s.coefficient || 1),
        String(s.status || 'active'),
      ]);
    }

    const buffer =
      format === 'xlsx'
        ? buildXlsxBuffer([{ name: sheetName, headers, rows }])
        : buildCsvBuffer(headers, rows);
    const contentType =
      format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8';
    const fileName = `${entity}-${ctx.tenantId}.${format}`;
    this.recordAudit(ctx, 'export', entity, 'DATA_EXPORTED', `Export ${format.toUpperCase()} ${entity} (${rows.length} lignes)`);
    return { buffer, contentType, fileName };
  }
}
