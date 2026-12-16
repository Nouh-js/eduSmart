import { ApiError, getSchoolToken } from './apiClient';
import type {
  AiDocumentDraftResponse,
  DocumentAuditLogItem,
  DocumentDetailResponse,
  DocumentLanguage,
  DocumentLayoutStyle,
  DocumentPreviewResponse,
  DocumentRequestItem,
  DocumentSettingsRecord,
  DocumentsOverviewResponse,
  DocumentTemplateItem,
  GeneratedDocumentItem,
  ParentDocumentsWorkspaceResponse,
  TeacherDocumentsWorkspaceResponse,
} from '../types/documents';

async function docsFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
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

async function fetchAuthenticatedPdfBlob(url: string): Promise<Blob> {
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
      err.code || 'PDF_ERROR',
      err.error || 'Génération ou téléchargement du PDF impossible.'
    );
  }
  return resp.blob();
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
}

export const documentsApi = {
  // Vue d'ensemble & Paramètres
  getOverview: () => docsFetch<DocumentsOverviewResponse>('/api/school/app/documents/overview'),

  getSettings: () => docsFetch<DocumentSettingsRecord>('/api/school/app/documents/settings'),

  updateSettings: (payload: Partial<DocumentSettingsRecord>) =>
    docsFetch<DocumentSettingsRecord>('/api/school/app/documents/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listAuditLogs: (limit = 80) =>
    docsFetch<{ items: DocumentAuditLogItem[] }>(
      `/api/school/app/documents/audit-logs?limit=${encodeURIComponent(String(limit))}`
    ),

  // Modèles
  listTemplates: (params: { category?: string; documentType?: string; includeArchived?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.category) qs.set('category', params.category);
    if (params.documentType) qs.set('documentType', params.documentType);
    if (params.includeArchived) qs.set('includeArchived', 'true');
    const q = qs.toString();
    return docsFetch<{ items: DocumentTemplateItem[] }>(
      `/api/school/app/documents/templates${q ? `?${q}` : ''}`
    );
  },

  createTemplate: (payload: {
    documentType: string;
    name: string;
    code?: string;
    description?: string;
    subjectTemplate: string;
    headerText?: string;
    bodyTemplate: string;
    footerText?: string;
    language: DocumentLanguage;
    layoutStyle: DocumentLayoutStyle;
    showLogo: boolean;
    showSignatureBlock: boolean;
    signatureLabel: string;
    signatoryName?: string;
    stampLabel?: string;
    showStampPlaceholder: boolean;
    isDefault?: boolean;
  }) =>
    docsFetch<DocumentTemplateItem>('/api/school/app/documents/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTemplate: (
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      subjectTemplate: string;
      headerText: string;
      bodyTemplate: string;
      footerText: string;
      language: DocumentLanguage;
      layoutStyle: DocumentLayoutStyle;
      showLogo: boolean;
      showSignatureBlock: boolean;
      signatureLabel: string;
      signatoryName: string;
      stampLabel: string;
      showStampPlaceholder: boolean;
      isDefault: boolean;
      status: 'active' | 'archived';
    }>
  ) =>
    docsFetch<DocumentTemplateItem>(`/api/school/app/documents/templates/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  duplicateTemplate: (id: string) =>
    docsFetch<DocumentTemplateItem>(
      `/api/school/app/documents/templates/${encodeURIComponent(id)}/duplicate`,
      { method: 'POST' }
    ),

  setDefaultTemplate: (id: string) =>
    docsFetch<DocumentTemplateItem>(
      `/api/school/app/documents/templates/${encodeURIComponent(id)}/set-default`,
      { method: 'POST' }
    ),

  // Prévisualisation & Génération
  previewDocument: (payload: {
    documentType: string;
    templateId?: string | null;
    studentId?: string | null;
    teacherId?: string | null;
    academicYearId?: string | null;
    customSubject?: string;
    customBody?: string;
    customVariables?: Record<string, string>;
  }) =>
    docsFetch<DocumentPreviewResponse>('/api/school/app/documents/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  draftWithAi: (payload: {
    prompt: string;
    documentType?: string;
    documentTypeLabel?: string;
    language?: DocumentLanguage;
    tone?: string;
    recipientScope?: string;
    beneficiaryName?: string;
    academicYearId?: string;
  }) =>
    docsFetch<AiDocumentDraftResponse>('/api/school/app/ai/eduadmin/draft-document', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Documents générés & Workflow
  listDocuments: (
    params: {
      status?: string;
      category?: string;
      documentType?: string;
      studentId?: string;
      teacherId?: string;
      classId?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
      archivedOnly?: boolean;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'all') {
        qs.set(k, String(v));
      }
    });
    const q = qs.toString();
    return docsFetch<{ items: GeneratedDocumentItem[] }>(
      `/api/school/app/documents${q ? `?${q}` : ''}`
    );
  },

  createDocument: (payload: {
    documentType: string;
    templateId?: string | null;
    studentId?: string | null;
    teacherId?: string | null;
    academicYearId?: string | null;
    requestId?: string | null;
    title?: string;
    renderedSubject?: string;
    renderedBody?: string;
    headerText?: string | null;
    footerText?: string | null;
    language?: DocumentLanguage;
    visibleToParent?: boolean;
    visibleToTeacher?: boolean;
    aiAssisted?: boolean;
    submitForValidation?: boolean;
    customVariables?: Record<string, string>;
  }) =>
    docsFetch<GeneratedDocumentItem>('/api/school/app/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDocumentDetail: (id: string) =>
    docsFetch<DocumentDetailResponse>(`/api/school/app/documents/${encodeURIComponent(id)}`),

  updateDocument: (
    id: string,
    payload: {
      title?: string;
      renderedSubject?: string;
      renderedBody?: string;
      headerText?: string | null;
      footerText?: string | null;
      language?: DocumentLanguage;
      visibleToParent?: boolean;
      visibleToTeacher?: boolean;
      changeNote?: string;
    }
  ) =>
    docsFetch<DocumentDetailResponse>(`/api/school/app/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  submitDocument: (id: string) =>
    docsFetch<DocumentDetailResponse>(
      `/api/school/app/documents/${encodeURIComponent(id)}/submit`,
      { method: 'POST' }
    ),

  approveDocument: (id: string, comment?: string) =>
    docsFetch<DocumentDetailResponse>(
      `/api/school/app/documents/${encodeURIComponent(id)}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ comment }),
      }
    ),

  rejectDocument: (id: string, comment: string) =>
    docsFetch<DocumentDetailResponse>(
      `/api/school/app/documents/${encodeURIComponent(id)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ comment }),
      }
    ),

  archiveDocument: (id: string, note?: string) =>
    docsFetch<DocumentDetailResponse>(
      `/api/school/app/documents/${encodeURIComponent(id)}/archive`,
      {
        method: 'POST',
        body: JSON.stringify({ note }),
      }
    ),

  reissueDocument: (id: string) =>
    docsFetch<DocumentDetailResponse>(
      `/api/school/app/documents/${encodeURIComponent(id)}/reissue`,
      { method: 'POST' }
    ),

  fetchStaffPdfBlob: (id: string) =>
    fetchAuthenticatedPdfBlob(`/api/school/app/documents/${encodeURIComponent(id)}/pdf`),

  downloadStaffPdf: async (id: string, referenceCode: string) => {
    const blob = await fetchAuthenticatedPdfBlob(
      `/api/school/app/documents/${encodeURIComponent(id)}/pdf`
    );
    triggerBlobDownload(blob, `${referenceCode.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`);
  },

  // Demandes de documents (staff)
  listRequests: (params: { status?: string; search?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.search) qs.set('search', params.search);
    const q = qs.toString();
    return docsFetch<{ items: DocumentRequestItem[] }>(
      `/api/school/app/documents/requests${q ? `?${q}` : ''}`
    );
  },

  updateRequestStatus: (
    id: string,
    payload: {
      status: 'en_preparation' | 'rejete' | 'annule';
      staffNote?: string;
      rejectionReason?: string;
    }
  ) =>
    docsFetch<DocumentRequestItem>(
      `/api/school/app/documents/requests/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  prepareFromRequest: (id: string, overrides: Record<string, unknown> = {}) =>
    docsFetch<GeneratedDocumentItem>(
      `/api/school/app/documents/requests/${encodeURIComponent(id)}/prepare`,
      {
        method: 'POST',
        body: JSON.stringify(overrides),
      }
    ),

  // Portail Parents
  getParentWorkspace: (studentId?: string) =>
    docsFetch<ParentDocumentsWorkspaceResponse>(
      `/api/parent/documents${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`
    ),

  createParentRequest: (payload: {
    documentType: string;
    studentId: string;
    academicYearId?: string | null;
    preferredLanguage?: DocumentLanguage;
    reason?: string;
  }) =>
    docsFetch<DocumentRequestItem>('/api/parent/documents/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelParentRequest: (id: string) =>
    docsFetch<DocumentRequestItem>(
      `/api/parent/documents/requests/${encodeURIComponent(id)}/cancel`,
      { method: 'POST' }
    ),

  downloadParentPdf: async (id: string, referenceCode: string) => {
    const blob = await fetchAuthenticatedPdfBlob(
      `/api/parent/documents/${encodeURIComponent(id)}/pdf`
    );
    triggerBlobDownload(blob, `${referenceCode.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`);
  },

  // Portail Enseignants
  getTeacherWorkspace: () =>
    docsFetch<TeacherDocumentsWorkspaceResponse>('/api/teacher/documents'),

  createTeacherRequest: (payload: {
    documentType: string;
    academicYearId?: string | null;
    preferredLanguage?: DocumentLanguage;
    reason?: string;
  }) =>
    docsFetch<DocumentRequestItem>('/api/teacher/documents/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createTeacherDraft: (payload: {
    documentType: string;
    studentId?: string | null;
    academicYearId?: string | null;
    title?: string;
    renderedSubject?: string;
    renderedBody?: string;
    submitForValidation?: boolean;
  }) =>
    docsFetch<GeneratedDocumentItem>('/api/teacher/documents/drafts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitTeacherDraft: (id: string) =>
    docsFetch<DocumentDetailResponse>(
      `/api/teacher/documents/${encodeURIComponent(id)}/submit`,
      { method: 'POST' }
    ),

  downloadTeacherPdf: async (id: string, referenceCode: string) => {
    const blob = await fetchAuthenticatedPdfBlob(
      `/api/teacher/documents/${encodeURIComponent(id)}/pdf`
    );
    triggerBlobDownload(blob, `${referenceCode.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`);
  },
};
