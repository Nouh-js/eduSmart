import { ApiError, getSchoolToken } from './apiClient';
import type {
  ParentAttendanceResponse,
  ParentChildrenResponse,
  ParentDashboardResponse,
  ParentFinanceResponse,
  ParentGradesResponse,
  ParentHomeworkResponse,
  ParentReceiptDetailResponse,
  ParentReportCardItem,
  ParentTimetableResponse,
  TeacherClassRosterResponse,
  TeacherDashboardResponse,
  TeacherProfileResponse,
  TeacherScopedClass,
} from '../types/portal';

async function portalFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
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

export const parentPortalApi = {
  getChildren: () => portalFetch<ParentChildrenResponse>('/api/parent/children'),

  getDashboard: (studentId: string) =>
    portalFetch<ParentDashboardResponse>(
      `/api/parent/dashboard?studentId=${encodeURIComponent(studentId)}`
    ),

  getGrades: (studentId: string, params: { academicYearId?: string; termId?: string } = {}) => {
    const qs = new URLSearchParams({ studentId });
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.termId) qs.set('termId', params.termId);
    return portalFetch<ParentGradesResponse>(`/api/parent/grades?${qs.toString()}`);
  },

  getReportCards: (studentId: string, academicYearId?: string) => {
    const qs = new URLSearchParams({ studentId });
    if (academicYearId) qs.set('academicYearId', academicYearId);
    return portalFetch<{ items: ParentReportCardItem[] }>(`/api/parent/report-cards?${qs.toString()}`);
  },

  downloadReportCardPdf: async (reportCardId: string, filename: string) => {
    const token = getSchoolToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const resp = await fetch(
      `/api/parent/report-cards/${encodeURIComponent(reportCardId)}/pdf`,
      { headers }
    );
    if (!resp.ok) {
      const err = (await resp.json().catch(() => ({}))) as { error?: string; code?: string };
      throw new ApiError(
        resp.status,
        err.code || 'PDF_DOWNLOAD_ERROR',
        err.error || 'Téléchargement du bulletin impossible.'
      );
    }
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(objUrl);
  },

  getAttendance: (studentId: string, academicYearId?: string) => {
    const qs = new URLSearchParams({ studentId });
    if (academicYearId) qs.set('academicYearId', academicYearId);
    return portalFetch<ParentAttendanceResponse>(`/api/parent/attendance?${qs.toString()}`);
  },

  submitJustification: (payload: {
    studentId: string;
    attendanceRecordId?: string | null;
    absenceDate: string;
    reason: string;
    attachmentName?: string | null;
    attachmentUrl?: string | null;
  }) =>
    portalFetch<{ id: string }>('/api/parent/justifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getHomework: (studentId: string, params: { academicYearId?: string; subjectId?: string } = {}) => {
    const qs = new URLSearchParams({ studentId });
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.subjectId) qs.set('subjectId', params.subjectId);
    return portalFetch<ParentHomeworkResponse>(`/api/parent/homework?${qs.toString()}`);
  },

  getTimetable: (studentId: string, academicYearId?: string) => {
    const qs = new URLSearchParams({ studentId });
    if (academicYearId) qs.set('academicYearId', academicYearId);
    return portalFetch<ParentTimetableResponse>(`/api/parent/timetable?${qs.toString()}`);
  },

  getFinance: (studentId: string, academicYearId?: string) => {
    const qs = new URLSearchParams({ studentId });
    if (academicYearId) qs.set('academicYearId', academicYearId);
    return portalFetch<ParentFinanceResponse>(`/api/parent/finance?${qs.toString()}`);
  },

  getReceiptDetail: (paymentId: string) =>
    portalFetch<ParentReceiptDetailResponse>(
      `/api/parent/finance/receipts/${encodeURIComponent(paymentId)}`
    ),
};

export const teacherPortalApi = {
  getDashboard: (academicYearId?: string) =>
    portalFetch<TeacherDashboardResponse>(
      `/api/teacher/dashboard${academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''}`
    ),

  getClasses: (academicYearId?: string) =>
    portalFetch<{ items: TeacherScopedClass[] }>(
      `/api/teacher/classes${academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''}`
    ),

  getClassRoster: (classId: string) =>
    portalFetch<TeacherClassRosterResponse>(
      `/api/teacher/classes/${encodeURIComponent(classId)}/roster`
    ),

  getProfile: () => portalFetch<TeacherProfileResponse>('/api/teacher/profile'),
};
