import { ApiError, getSchoolToken } from './apiClient';
import type { SchoolRole } from '../types/saas';
import type {
  AcademicYearItem,
  AssignmentListItem,
  AttendanceSheetEntry,
  AttendanceSummaryItem,
  EnrollmentItem,
  FeeTypeItem,
  GuardianProfileItem,
  OverviewResponse,
  ParentJustificationItem,
  ReportsResponse,
  SchoolClassItem,
  SchoolPaymentItem,
  SchoolSettingsData,
  SchoolUserItem,
  StudentChargeItem,
  StudentDetailResponse,
  StudentListItem,
  SubjectItem,
  TeacherDetailResponse,
  TeacherItem,
} from '../types/schoolApp';

async function schoolFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getSchoolToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(url, { ...options, headers });
  const data = (await resp.json().catch(() => ({}))) as { error?: string; code?: string } & T;
  if (!resp.ok) {
    throw new ApiError(
      resp.status,
      data.code || 'API_ERROR',
      data.error || `Erreur serveur (${resp.status})`
    );
  }
  return data;
}

async function schoolDownload(url: string, filename: string): Promise<void> {
  const token = getSchoolToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new ApiError(resp.status, err.code || 'DOWNLOAD_ERROR', err.error || 'Téléchargement impossible.');
  }
  const blob = await resp.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(objUrl);
}

export const schoolAppApi = {
  getOverview: (academicYearId?: string) =>
    schoolFetch<OverviewResponse>(
      `/api/school/app/overview${academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''}`
    ),

  getSettings: () => schoolFetch<SchoolSettingsData>('/api/school/app/settings'),
  updateSettings: (payload: Partial<SchoolSettingsData>) =>
    schoolFetch<SchoolSettingsData>('/api/school/app/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listAcademicYears: () =>
    schoolFetch<{ items: AcademicYearItem[] }>('/api/school/app/academic-years'),
  createAcademicYear: (payload: {
    name: string;
    startDate: string;
    endDate: string;
    activateNow?: boolean;
    createDefaultTerms?: boolean;
  }) =>
    schoolFetch<{ id: string; name: string; status: string }>('/api/school/app/academic-years', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAcademicYear: (
    id: string,
    payload: { name?: string; startDate?: string; endDate?: string }
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/academic-years/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  activateAcademicYear: (id: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/academic-years/${id}/activate`, {
      method: 'POST',
    }),
  archiveAcademicYear: (id: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/academic-years/${id}/archive`, {
      method: 'POST',
    }),
  deleteAcademicYear: (id: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/academic-years/${id}`, {
      method: 'DELETE',
    }),
  createTerm: (yearId: string, payload: { name: string; startDate: string; endDate: string; orderIndex?: number }) =>
    schoolFetch<{ id: string }>(`/api/school/app/academic-years/${yearId}/terms`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTerm: (
    termId: string,
    payload: { isClosed?: boolean; name?: string; startDate?: string; endDate?: string; orderIndex?: number }
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/terms/${termId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  toggleTermClosed: (termId: string, isClosed: boolean) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/terms/${termId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isClosed }),
    }),
  deleteTerm: (termId: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/terms/${termId}`, {
      method: 'DELETE',
    }),

  listClasses: (academicYearId?: string) =>
    schoolFetch<{ items: SchoolClassItem[] }>(
      `/api/school/app/classes${academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''}`
    ),
  createClass: (payload: {
    academicYearId: string;
    name: string;
    level: string;
    sectionGroup?: string;
    maxCapacity: number;
    homeroomTeacherId?: string | null;
  }) =>
    schoolFetch<{ id: string }>('/api/school/app/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateClass: (
    id: string,
    payload: {
      name?: string;
      level?: string;
      sectionGroup?: string;
      maxCapacity?: number;
      homeroomTeacherId?: string | null;
      status?: 'active' | 'archived';
    }
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/classes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteClass: (id: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/classes/${id}`, {
      method: 'DELETE',
    }),
  downloadClassesExport: (format: 'xlsx' | 'csv', academicYearId?: string) => {
    const qs = new URLSearchParams({ format });
    if (academicYearId && academicYearId !== 'all') qs.set('academicYearId', academicYearId);
    return schoolDownload(`/api/school/app/classes/export?${qs.toString()}`, `classes-edusmart.${format}`);
  },
  getClassRoster: (classId: string) =>
    schoolFetch<{
      classInfo: SchoolClassItem;
      students: Array<{
        id: string;
        student_code: string;
        first_name: string;
        last_name: string;
        student_status: string;
        enrollment_status: string;
        enrollment_type: string;
      }>;
      teachers: Array<{
        id: string;
        teacher_id: string;
        first_name: string;
        last_name: string;
        specialty: string;
        subject_name: string | null;
        is_homeroom: number;
      }>;
    }>(`/api/school/app/classes/${classId}/roster`),

  listStudents: (params: {
    q?: string;
    status?: string;
    classId?: string;
    level?: string;
    enrollmentStatus?: string;
    academicYearId?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.classId && params.classId !== 'all') qs.set('classId', params.classId);
    if (params.level && params.level !== 'all') qs.set('level', params.level);
    if (params.enrollmentStatus && params.enrollmentStatus !== 'all') {
      qs.set('enrollmentStatus', params.enrollmentStatus);
    }
    if (params.academicYearId && params.academicYearId !== 'all') {
      qs.set('academicYearId', params.academicYearId);
    }
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return schoolFetch<{ items: StudentListItem[]; total: number; page: number; pageSize: number }>(
      `/api/school/app/students?${qs.toString()}`
    );
  },
  getStudentDetail: (id: string) =>
    schoolFetch<StudentDetailResponse>(`/api/school/app/students/${id}`),
  createStudent: (payload: {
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
  }) =>
    schoolFetch<{ id: string; studentCode: string }>('/api/school/app/students', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStudent: (
    id: string,
    payload: {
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
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/students/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteStudent: (id: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/students/${id}`, {
      method: 'DELETE',
    }),
  downloadStudentsExport: (
    format: 'xlsx' | 'csv',
    filters?: { q?: string; status?: string; classId?: string; level?: string; academicYearId?: string }
  ) => {
    const qs = new URLSearchParams({ format });
    if (filters?.q) qs.set('q', filters.q);
    if (filters?.status && filters.status !== 'all') qs.set('status', filters.status);
    if (filters?.classId && filters.classId !== 'all') qs.set('classId', filters.classId);
    if (filters?.level && filters.level !== 'all') qs.set('level', filters.level);
    if (filters?.academicYearId && filters.academicYearId !== 'all') qs.set('academicYearId', filters.academicYearId);
    return schoolDownload(`/api/school/app/students/export?${qs.toString()}`, `eleves-edusmart.${format}`);
  },
  downloadStudentsCsv: () => schoolDownload('/api/school/app/students/export.csv', 'eleves-edusmart.csv'),

  listGuardians: (params: { q?: string; page?: number; pageSize?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return schoolFetch<{ items: GuardianProfileItem[]; total: number; page: number; pageSize: number }>(
      `/api/school/app/guardians?${qs.toString()}`
    );
  },
  createGuardian: (payload: {
    firstName?: string;
    lastName?: string;
    fullName?: string;
    relationship?: string;
    phone: string;
    email?: string;
    studentIds?: string[];
  }) =>
    schoolFetch<{ id: string }>('/api/school/app/guardians', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateGuardian: (
    id: string,
    payload: {
      firstName?: string;
      lastName?: string;
      fullName?: string;
      relationship?: string;
      phone?: string;
      email?: string | null;
    }
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/guardians/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteGuardian: (id: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/guardians/${id}`, {
      method: 'DELETE',
    }),
  linkGuardianStudent: (
    guardianId: string,
    payload: { studentId: string; relationship?: string; isPrimary?: boolean; authorizedPickup?: boolean }
  ) =>
    schoolFetch<{ id: string }>(`/api/school/app/guardians/${guardianId}/students`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  unlinkGuardianStudent: (guardianId: string, studentId: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/guardians/${guardianId}/students/${studentId}`, {
      method: 'DELETE',
    }),

  listEnrollments: (params: { academicYearId?: string; classId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.classId) qs.set('classId', params.classId);
    if (params.status) qs.set('status', params.status);
    return schoolFetch<{ items: EnrollmentItem[] }>(`/api/school/app/enrollments?${qs.toString()}`);
  },
  createEnrollment: (payload: {
    studentId: string;
    academicYearId: string;
    classId: string;
    enrollmentType: 'new' | 'reenrollment' | 'transfer' | 'departure';
    status: 'brouillon' | 'en_attente' | 'confirmee' | 'annulee';
    notes?: string;
  }) =>
    schoolFetch<{ id: string }>('/api/school/app/enrollments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateEnrollment: (
    id: string,
    payload: {
      classId?: string;
      status?: 'brouillon' | 'en_attente' | 'confirmee' | 'annulee';
      enrollmentType?: 'new' | 'reenrollment' | 'transfer' | 'departure';
      notes?: string;
    }
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/enrollments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listSubjects: () => schoolFetch<{ items: SubjectItem[] }>('/api/school/app/subjects'),
  createSubject: (payload: { code?: string; name: string; level?: string }) =>
    schoolFetch<{ id: string }>('/api/school/app/subjects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  downloadSubjectsExport: (format: 'xlsx' | 'csv') =>
    schoolDownload(`/api/school/app/subjects/export?format=${format}`, `matieres-edusmart.${format}`),

  listTeachers: (params?: {
    q?: string;
    academicYearId?: string;
    subjectId?: string;
    classId?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.academicYearId && params.academicYearId !== 'all') qs.set('academicYearId', params.academicYearId);
    if (params?.subjectId && params.subjectId !== 'all') qs.set('subjectId', params.subjectId);
    if (params?.classId && params.classId !== 'all') qs.set('classId', params.classId);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return schoolFetch<{ items: TeacherItem[]; total: number; page: number; pageSize: number }>(
      `/api/school/app/teachers${suffix}`
    );
  },
  getTeacherDetail: (id: string) =>
    schoolFetch<TeacherDetailResponse>(`/api/school/app/teachers/${id}`),
  createTeacher: (payload: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    specialty: string;
    levels?: string[];
  }) =>
    schoolFetch<{ id: string; employeeCode: string }>('/api/school/app/teachers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTeacher: (
    id: string,
    payload: {
      firstName?: string;
      lastName?: string;
      email?: string;
      phone?: string;
      specialty?: string;
      levels?: string[];
      status?: 'active' | 'inactive' | 'archived';
    }
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/teachers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteTeacher: (id: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/teachers/${id}`, {
      method: 'DELETE',
    }),
  assignTeacherClasses: (
    teacherId: string,
    assignments: Array<{ classId: string; subjectId?: string | null; isHomeroom?: boolean }>,
    academicYearId?: string
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/teachers/${teacherId}/assignments`, {
      method: 'PUT',
      body: JSON.stringify({ assignments, ...(academicYearId ? { academicYearId } : {}) }),
    }),
  downloadTeachersExport: (format: 'xlsx' | 'csv') =>
    schoolDownload(`/api/school/app/teachers/export?format=${format}`, `enseignants-edusmart.${format}`),

  listAssignments: (params: {
    academicYearId?: string;
    classId?: string;
    teacherId?: string;
    subjectId?: string;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.academicYearId && params.academicYearId !== 'all') qs.set('academicYearId', params.academicYearId);
    if (params.classId && params.classId !== 'all') qs.set('classId', params.classId);
    if (params.teacherId && params.teacherId !== 'all') qs.set('teacherId', params.teacherId);
    if (params.subjectId && params.subjectId !== 'all') qs.set('subjectId', params.subjectId);
    return schoolFetch<{ items: AssignmentListItem[] }>(`/api/school/app/assignments?${qs.toString()}`);
  },
  createAssignment: (payload: {
    teacherId: string;
    classId: string;
    subjectId?: string | null;
    isHomeroom?: boolean;
  }) =>
    schoolFetch<{ id: string }>('/api/school/app/assignments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteAssignment: (id: string) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/assignments/${id}`, {
      method: 'DELETE',
    }),

  listUsers: () => schoolFetch<{ items: SchoolUserItem[] }>('/api/school/app/users'),
  inviteUser: (payload: {
    fullName: string;
    email: string;
    schoolRole: SchoolRole;
    teacherId?: string | null;
    studentIds?: string[];
    relationship?: string;
  }) =>
    schoolFetch<{
      schoolUserId: string;
      userId: string;
      invitationId: string;
      activationUrl: string;
      email: string;
    }>('/api/school/app/users/invite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUserStatus: (
    id: string,
    payload: { status?: 'active' | 'inactive'; schoolRole?: SchoolRole; teacherId?: string | null }
  ) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  resendUserInvitation: (id: string) =>
    schoolFetch<{ invitationId: string; activationUrl: string; email: string }>(
      `/api/school/app/users/${id}/resend-invitation`,
      { method: 'POST' }
    ),
  updateParentChildren: (id: string, payload: { studentIds: string[]; relationship?: string }) =>
    schoolFetch<{ ok: boolean; studentIds: string[] }>(`/api/school/app/users/${id}/children`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getAttendanceSheet: (classId: string, date: string) =>
    schoolFetch<{
      classInfo: { id: string; name: string; level: string };
      attendanceDate: string;
      entries: AttendanceSheetEntry[];
    }>(`/api/school/app/attendance?classId=${encodeURIComponent(classId)}&date=${encodeURIComponent(date)}`),
  saveAttendanceBatch: (payload: {
    classId: string;
    attendanceDate: string;
    entries: Array<{
      studentId: string;
      status: 'present' | 'absent' | 'late';
      reason?: string;
      justified?: boolean;
      parentNotifyStatus?: 'none' | 'draft' | 'ready_for_portal';
    }>;
  }) =>
    schoolFetch<{ ok: boolean }>('/api/school/app/attendance/batch', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getAttendanceSummary: (academicYearId?: string, classId?: string) => {
    const qs = new URLSearchParams();
    if (academicYearId) qs.set('academicYearId', academicYearId);
    if (classId) qs.set('classId', classId);
    return schoolFetch<{ items: AttendanceSummaryItem[] }>(
      `/api/school/app/attendance/summary?${qs.toString()}`
    );
  },
  listParentJustifications: (params: { status?: string; classId?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.classId) qs.set('classId', params.classId);
    return schoolFetch<{ items: ParentJustificationItem[] }>(
      `/api/school/app/attendance/justifications?${qs.toString()}`
    );
  },
  reviewParentJustification: (
    id: string,
    payload: { status: 'approved' | 'rejected'; reviewNote?: string }
  ) =>
    schoolFetch<ParentJustificationItem>(`/api/school/app/attendance/justifications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listFeeTypes: () => schoolFetch<{ items: FeeTypeItem[] }>('/api/school/app/tuition/fee-types'),
  createFeeType: (payload: { code?: string; name: string; category: string; defaultAmount: number }) =>
    schoolFetch<{ id: string; code: string }>('/api/school/app/tuition/fee-types', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listCharges: (params: { academicYearId?: string; status?: string; studentId?: string }) => {
    const qs = new URLSearchParams();
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.status) qs.set('status', params.status);
    if (params.studentId) qs.set('studentId', params.studentId);
    return schoolFetch<{ charges: StudentChargeItem[]; recentPayments: SchoolPaymentItem[] }>(
      `/api/school/app/tuition/charges?${qs.toString()}`
    );
  },
  createCharge: (payload: {
    academicYearId: string;
    studentId?: string;
    classId?: string;
    feeTypeId?: string | null;
    label: string;
    dueDate: string;
    baseAmount: number;
    discountAmount?: number;
    notes?: string;
  }) =>
    schoolFetch<{ createdIds: string[]; count: number }>('/api/school/app/tuition/charges', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCharge: (id: string, payload: { discountAmount?: number; status?: 'cancelled'; notes?: string }) =>
    schoolFetch<{ ok: boolean }>(`/api/school/app/tuition/charges/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  recordPayment: (payload: {
    chargeId: string;
    amount: number;
    paymentMethod: 'especes' | 'virement' | 'cheque' | 'carte';
    paymentDate?: string;
    reference?: string;
  }) =>
    schoolFetch<{
      paymentId: string;
      receiptId: string;
      receiptNumber: string;
      newPaidAmount: number;
      remainingBalance: number;
      chargeStatus: string;
    }>('/api/school/app/tuition/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getReceipt: (paymentId: string) =>
    schoolFetch<{
      receipt: SchoolPaymentItem & {
        receipt_number: string;
        issued_at: string;
        issued_by_name: string;
        charge_label: string;
        net_amount: number;
        paid_amount: number;
        academic_year_name: string;
      };
      school: SchoolSettingsData;
    }>(`/api/school/app/tuition/receipts/${paymentId}`),

  getReports: (academicYearId?: string, classId?: string) => {
    const qs = new URLSearchParams();
    if (academicYearId) qs.set('academicYearId', academicYearId);
    if (classId) qs.set('classId', classId);
    return schoolFetch<ReportsResponse>(`/api/school/app/reports?${qs.toString()}`);
  },
  downloadReportsCsv: (academicYearId?: string, classId?: string) => {
    const qs = new URLSearchParams();
    if (academicYearId) qs.set('academicYearId', academicYearId);
    if (classId) qs.set('classId', classId);
    return schoolDownload(`/api/school/app/reports/export.csv?${qs.toString()}`, 'rapport-etablissement.csv');
  },
  exportBackup: () => schoolFetch<Record<string, unknown>>('/api/school/app/backup'),

  listSubscriptionRequests: () =>
    schoolFetch<{
      items: Array<{
        id: string;
        reference_code: string;
        plan_code: string;
        plan_name_snapshot: string | null;
        billing_cadence: 'mensuel' | 'trimestriel' | 'annuel';
        billing_cycle_months: number;
        estimated_students: number;
        campus_count: number;
        quoted_unit_monthly_mad: number;
        quoted_total_mad: number;
        status: string;
        comments: string | null;
        created_at: string;
        updated_at: string;
      }>;
    }>('/api/school/app/subscription-requests'),

  requestSubscriptionChange: (payload: {
    planId: string;
    billingCadence: 'mensuel' | 'trimestriel' | 'annuel';
    estimatedStudents?: number;
    campusCount?: number;
    comments?: string;
  }) =>
    schoolFetch<{
      id: string;
      referenceCode: string;
      planCode: string;
      planName: string;
      billingCadence: 'mensuel' | 'trimestriel' | 'annuel';
      billingCycleMonths: number;
      status: string;
      quotedUnitMonthlyMad: number;
      quotedTotalMad: number;
    }>('/api/school/app/subscription-change-request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
