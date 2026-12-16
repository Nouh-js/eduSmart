import { ApiError, getSchoolToken } from './apiClient';
import type {
  AbsencePolicy,
  AssessmentItem,
  AssessmentStatus,
  AssessmentTypeItem,
  ClassAveragesResponse,
  DetailedSubjectItem,
  GradeFlag,
  GradesSheetResponse,
  GradingRulesData,
  HomeworkItem,
  HomeworkStatus,
  PedagogicalStatsResponse,
  ReportCardDetailResponse,
  ReportCardListItem,
  ResultsExplorerResponse,
  RoundingMode,
  TimetableSessionItem,
} from '../types/pedagogy';

async function pedFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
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

async function pedDownloadBlob(url: string, filename: string): Promise<void> {
  const token = getSchoolToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new ApiError(
      resp.status,
      err.code || 'DOWNLOAD_ERROR',
      err.error || 'Téléchargement impossible.'
    );
  }
  const blob = await resp.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(objUrl);
}

export const pedagogyApi = {
  // Vue d'ensemble & Statistiques
  getOverview: (academicYearId?: string) =>
    pedFetch<PedagogicalStatsResponse>(
      `/api/school/app/pedagogy/overview${academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''}`
    ),

  getStats: (academicYearId?: string) =>
    pedFetch<PedagogicalStatsResponse>(
      `/api/school/app/pedagogy/stats${academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''}`
    ),

  // Paramètres & Types d'évaluation
  getRules: (academicYearId?: string) =>
    pedFetch<GradingRulesData>(
      `/api/school/app/pedagogy/rules${academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : ''}`
    ),

  updateRules: (payload: {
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
  }) =>
    pedFetch<GradingRulesData>('/api/school/app/pedagogy/rules', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listAssessmentTypes: () =>
    pedFetch<{ items: AssessmentTypeItem[] }>('/api/school/app/pedagogy/assessment-types'),

  createAssessmentType: (payload: { label: string; defaultCoefficient?: number }) =>
    pedFetch<{ id: string; code: string; label: string }>('/api/school/app/pedagogy/assessment-types', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Matières & Affectations
  listSubjects: (params: { q?: string; level?: string; status?: string; academicYearId?: string }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.level) qs.set('level', params.level);
    if (params.status) qs.set('status', params.status);
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    return pedFetch<{ items: DetailedSubjectItem[] }>(`/api/school/app/pedagogy/subjects?${qs.toString()}`);
  },

  createSubject: (payload: {
    name: string;
    code?: string;
    description?: string;
    level?: string;
    coefficient?: number;
    teacherId?: string | null;
    academicYearId?: string | null;
  }) =>
    pedFetch<{ id: string; code: string }>('/api/school/app/pedagogy/subjects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSubject: (
    id: string,
    payload: {
      name?: string;
      code?: string;
      description?: string;
      level?: string;
      coefficient?: number;
      teacherId?: string | null;
      status?: 'active' | 'archived';
    }
  ) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/subjects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  assignSubjectToClass: (
    subjectId: string,
    payload: { academicYearId: string; classId: string; teacherId?: string | null; coefficient?: number }
  ) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/subjects/${subjectId}/assign-class`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteSubject: (id: string) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/subjects/${id}`, {
      method: 'DELETE',
    }),

  // Évaluations & Examens
  listAssessments: (params: {
    academicYearId?: string;
    classId?: string;
    subjectId?: string;
    termId?: string;
    status?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.classId) qs.set('classId', params.classId);
    if (params.subjectId) qs.set('subjectId', params.subjectId);
    if (params.termId) qs.set('termId', params.termId);
    if (params.status) qs.set('status', params.status);
    return pedFetch<{ items: AssessmentItem[] }>(`/api/school/app/pedagogy/assessments?${qs.toString()}`);
  },

  createAssessment: (payload: {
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
    status?: Exclude<AssessmentStatus, 'validee'>;
  }) =>
    pedFetch<{ id: string }>('/api/school/app/pedagogy/assessments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAssessment: (
    id: string,
    payload: {
      title?: string;
      assessmentDate?: string;
      maxScale?: number;
      coefficient?: number;
      description?: string;
      includeInAverage?: boolean;
      status?: Exclude<AssessmentStatus, 'validee'>;
    }
  ) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/assessments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Notes & Validation
  getGradesSheet: (assessmentId: string) =>
    pedFetch<GradesSheetResponse>(`/api/school/app/pedagogy/assessments/${assessmentId}/grades`),

  saveGradesBatch: (
    assessmentId: string,
    payload: {
      entries: Array<{
        studentId: string;
        score?: number | null;
        statusFlag: GradeFlag;
        observation?: string;
      }>;
      submitForValidation?: boolean;
      correctionReason?: string;
    }
  ) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/assessments/${assessmentId}/grades`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  validateAssessmentGrades: (assessmentId: string) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/assessments/${assessmentId}/validate`, {
      method: 'POST',
    }),

  unlockAssessmentGrades: (assessmentId: string, reason: string) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/assessments/${assessmentId}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  // Moyennes
  getClassAverages: (academicYearId: string, termId: string, classId: string) => {
    const qs = new URLSearchParams({ academicYearId, termId, classId });
    return pedFetch<ClassAveragesResponse>(`/api/school/app/pedagogy/averages?${qs.toString()}`);
  },

  // Bulletins scolaires & PDF
  listReportCards: (params: { academicYearId?: string; termId?: string; classId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.termId) qs.set('termId', params.termId);
    if (params.classId) qs.set('classId', params.classId);
    if (params.status) qs.set('status', params.status);
    return pedFetch<{ items: ReportCardListItem[] }>(`/api/school/app/pedagogy/report-cards?${qs.toString()}`);
  },

  generateReportCards: (payload: { academicYearId: string; termId: string; classId: string }) =>
    pedFetch<{ generatedIds: string[]; count: number }>('/api/school/app/pedagogy/report-cards/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReportCardDetail: (id: string) =>
    pedFetch<ReportCardDetailResponse>(`/api/school/app/pedagogy/report-cards/${id}`),

  updateReportCard: (
    id: string,
    payload: {
      generalAppreciation?: string;
      pedagogicalDecision?: string;
      observations?: string;
      itemAppreciations?: Array<{ itemId: string; appreciation: string }>;
    }
  ) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/report-cards/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  validateReportCard: (id: string) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/report-cards/${id}/validate`, {
      method: 'POST',
    }),

  archiveReportCard: (id: string) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/report-cards/${id}/archive`, {
      method: 'POST',
    }),

  downloadReportCardPdf: (id: string, filename: string, previewDraft = false) =>
    pedDownloadBlob(
      `/api/school/app/pedagogy/report-cards/${id}/pdf${previewDraft ? '?preview=1' : ''}`,
      filename
    ),

  // Emplois du temps
  getClassTimetable: (academicYearId: string, classId: string) => {
    const qs = new URLSearchParams({ academicYearId, classId });
    return pedFetch<{ timetable: { id: string; title: string } | null; sessions: TimetableSessionItem[] }>(
      `/api/school/app/pedagogy/timetable/class?${qs.toString()}`
    );
  },

  getMyTeacherTimetable: (academicYearId: string) =>
    pedFetch<{ sessions: TimetableSessionItem[] }>(
      `/api/school/app/pedagogy/timetable/my?academicYearId=${encodeURIComponent(academicYearId)}`
    ),

  saveTimetableSession: (payload: {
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
  }) =>
    pedFetch<{ id: string }>('/api/school/app/pedagogy/timetable/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTimetableSession: (id: string) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/timetable/sessions/${id}`, {
      method: 'DELETE',
    }),

  // Devoirs
  listHomework: (params: { academicYearId?: string; classId?: string; subjectId?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.classId) qs.set('classId', params.classId);
    if (params.subjectId) qs.set('subjectId', params.subjectId);
    if (params.status) qs.set('status', params.status);
    return pedFetch<{ items: HomeworkItem[] }>(`/api/school/app/pedagogy/homework?${qs.toString()}`);
  },

  createHomework: (payload: {
    academicYearId: string;
    classId: string;
    subjectId: string;
    title: string;
    description?: string;
    dueDate: string;
    status?: 'draft' | 'published';
    attachments?: Array<{ fileName: string; fileUrl: string; fileType?: string }>;
  }) =>
    pedFetch<{ id: string }>('/api/school/app/pedagogy/homework', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateHomeworkStatus: (id: string, status: HomeworkStatus) =>
    pedFetch<{ ok: boolean }>(`/api/school/app/pedagogy/homework/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Résultats scolaires & Export
  getResults: (params: { academicYearId?: string; termId?: string; classId?: string; subjectId?: string }) => {
    const qs = new URLSearchParams();
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.termId) qs.set('termId', params.termId);
    if (params.classId) qs.set('classId', params.classId);
    if (params.subjectId) qs.set('subjectId', params.subjectId);
    return pedFetch<ResultsExplorerResponse>(`/api/school/app/pedagogy/results?${qs.toString()}`);
  },

  downloadResultsCsv: (params: { academicYearId?: string; termId?: string; classId?: string; subjectId?: string }) => {
    const qs = new URLSearchParams();
    if (params.academicYearId) qs.set('academicYearId', params.academicYearId);
    if (params.termId) qs.set('termId', params.termId);
    if (params.classId) qs.set('classId', params.classId);
    if (params.subjectId) qs.set('subjectId', params.subjectId);
    return pedDownloadBlob(`/api/school/app/pedagogy/results/export.csv?${qs.toString()}`, 'resultats-pedagogiques.csv');
  },
};
