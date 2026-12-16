export type DocumentCategory = 'eleve' | 'administratif' | 'enseignant';

export type DocumentStatus =
  | 'brouillon'
  | 'en_attente_validation'
  | 'valide'
  | 'rejete'
  | 'archive';

export type DocumentRequestStatus =
  | 'en_attente'
  | 'en_preparation'
  | 'pret'
  | 'rejete'
  | 'annule';

export type DocumentLanguage = 'fr' | 'ar' | 'fr_ar';
export type DocumentLayoutStyle = 'institutionnel' | 'sobre' | 'bilingue';

export interface DocumentTypeDefinition {
  code: string;
  label: string;
  category: DocumentCategory;
  targetEntityType: 'student' | 'teacher' | 'school' | 'parent_group';
  defaultPrefix: string;
  parentRequestable: boolean;
  teacherRequestable: boolean;
  teacherDraftAllowed: boolean;
  defaultVisibleToParent: boolean;
  defaultVisibleToTeacher: boolean;
  description: string;
}

export interface DynamicVariableHelpItem {
  key: string;
  label: string;
  scope: 'all' | 'student' | 'teacher' | 'finance' | 'pedagogy';
}

export interface DocumentMissingFieldWarning {
  variable: string;
  label: string;
  message: string;
}

export interface DocumentSettingsRecord {
  tenantId: string;
  referenceFormat: string;
  referencePrefixMap: Record<string, string>;
  headerLine: string;
  footerLine: string;
  directorName: string;
  directorTitle: string;
  stampLabel: string;
  showStampBlock: boolean;
  requireDirectionValidation: boolean;
  allowTeacherDrafts: boolean;
  allowParentRequests: boolean;
  retentionDays: number;
  disclaimerText: string;
  updatedByName: string | null;
  updatedAt: string;
}

export interface DocumentTemplateItem {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  document_type: string;
  category: DocumentCategory;
  description: string | null;
  subject_template: string;
  header_text: string | null;
  body_template: string;
  footer_text: string | null;
  language: DocumentLanguage;
  layout_style: DocumentLayoutStyle;
  show_logo: number;
  show_signature_block: number;
  signature_label: string | null;
  signatory_name: string | null;
  stamp_label: string | null;
  show_stamp_placeholder: number;
  is_default: number;
  is_system: number;
  status: 'active' | 'archived';
  created_by_user_id: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentPreviewResponse {
  definition: DocumentTypeDefinition;
  templateId: string | null;
  templateName: string;
  academicYearId: string | null;
  academicYearName: string | null;
  studentId: string | null;
  teacherId: string | null;
  classId: string | null;
  className: string | null;
  beneficiaryName: string;
  title: string;
  renderedSubject: string;
  renderedBody: string;
  headerText: string | null;
  footerText: string | null;
  language: DocumentLanguage;
  layoutStyle: DocumentLayoutStyle;
  variables: Record<string, string>;
  missingFields: DocumentMissingFieldWarning[];
}

export interface GeneratedDocumentItem {
  id: string;
  tenant_id: string;
  reference_code: string;
  document_type: string;
  category: DocumentCategory;
  template_id: string | null;
  request_id: string | null;
  academic_year_id: string | null;
  academic_year_name: string | null;
  target_entity_type: string;
  student_id: string | null;
  teacher_id: string | null;
  class_id: string | null;
  class_name: string | null;
  beneficiary_name: string;
  title: string;
  rendered_subject: string;
  rendered_body: string;
  header_text: string | null;
  footer_text: string | null;
  variables_json: string;
  missing_fields_json: string;
  missing_fields?: DocumentMissingFieldWarning[];
  language: DocumentLanguage;
  status: DocumentStatus;
  visible_to_parent: number;
  visible_to_teacher: number;
  rejection_comment: string | null;
  ai_assisted: number;
  current_version: number;
  parent_document_id: string | null;
  created_by_user_id: string;
  created_by_name: string;
  submitted_by_name: string | null;
  submitted_at: string | null;
  validated_by_name: string | null;
  validated_at: string | null;
  archived_by_name: string | null;
  archived_at: string | null;
  retention_until: string | null;
  layout_style?: DocumentLayoutStyle | null;
  show_logo?: number | null;
  show_signature_block?: number | null;
  signature_label?: string | null;
  signatory_name?: string | null;
  stamp_label?: string | null;
  show_stamp_placeholder?: number | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentVersionItem {
  id: string;
  document_id: string;
  version_number: number;
  title: string;
  rendered_subject: string;
  rendered_body: string;
  status_at_version: DocumentStatus;
  change_note: string | null;
  created_by_user_id: string;
  created_by_name: string;
  created_at: string;
}

export interface DocumentApprovalItem {
  id: string;
  document_id: string;
  action: 'submitted' | 'approved' | 'rejected' | 'archived' | 'reissued';
  actor_user_id: string;
  actor_name: string;
  actor_role: string;
  comment: string | null;
  created_at: string;
}

export interface DocumentDetailResponse {
  document: GeneratedDocumentItem & { missing_fields: DocumentMissingFieldWarning[] };
  versions: DocumentVersionItem[];
  approvals: DocumentApprovalItem[];
}

export interface DocumentRequestItem {
  id: string;
  tenant_id: string;
  request_code: string;
  requester_user_id: string;
  requester_name: string;
  requester_role: string;
  document_type: string;
  student_id: string | null;
  teacher_id: string | null;
  academic_year_id: string | null;
  reason: string | null;
  preferred_language: DocumentLanguage;
  status: DocumentRequestStatus;
  staff_note: string | null;
  rejection_reason: string | null;
  linked_document_id: string | null;
  linked_document_reference: string | null;
  linked_document_status: DocumentStatus | null;
  handled_by_name: string | null;
  handled_at: string | null;
  student_first_name: string | null;
  student_last_name: string | null;
  student_code: string | null;
  teacher_first_name: string | null;
  teacher_last_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentsOverviewResponse {
  kpis: {
    totalGenerated: number;
    monthGenerated: number;
    draftCount: number;
    pendingValidation: number;
    validatedCount: number;
    rejectedCount: number;
    archivedCount: number;
    pendingRequests: number;
    activeTemplatesCount: number;
  };
  byCategory: Array<{ category: DocumentCategory; cnt: number }>;
  recentDocuments: GeneratedDocumentItem[];
  recentRequests: DocumentRequestItem[];
  catalog: DocumentTypeDefinition[];
  variablesHelp: DynamicVariableHelpItem[];
}

export interface DocumentAuditLogItem {
  id: string;
  document_id: string | null;
  request_id: string | null;
  template_id: string | null;
  actor_user_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  details: string;
  created_at: string;
}

export interface AiDocumentDraftResponse {
  title: string;
  subject: string;
  body: string;
  notes: string[];
  modelUsed: string;
  disclaimer: string;
}

export interface ParentDocumentsWorkspaceResponse {
  allowParentRequests: boolean;
  children: Array<{
    student_id: string;
    relationship: string;
    can_view_grades: number;
    can_view_finance: number;
    student_code: string;
    first_name: string;
    last_name: string;
  }>;
  selectedStudentId: string;
  documents: Array<{
    id: string;
    reference_code: string;
    document_type: string;
    category: DocumentCategory;
    student_id: string;
    beneficiary_name: string;
    title: string;
    rendered_subject: string;
    language: DocumentLanguage;
    status: DocumentStatus;
    validated_by_name: string | null;
    validated_at: string | null;
    created_at: string;
    academic_year_name: string | null;
    class_name: string | null;
  }>;
  requests: DocumentRequestItem[];
  requestableTypes: DocumentTypeDefinition[];
}

export interface TeacherDocumentsWorkspaceResponse {
  allowTeacherDrafts: boolean;
  teacherId: string | null;
  documents: Array<{
    id: string;
    reference_code: string;
    document_type: string;
    category: DocumentCategory;
    teacher_id: string | null;
    beneficiary_name: string;
    title: string;
    rendered_subject: string;
    language: DocumentLanguage;
    status: DocumentStatus;
    rejection_comment: string | null;
    created_by_user_id: string;
    validated_by_name: string | null;
    validated_at: string | null;
    created_at: string;
    academic_year_name: string | null;
  }>;
  requests: DocumentRequestItem[];
  requestableTypes: DocumentTypeDefinition[];
  draftableTypes: DocumentTypeDefinition[];
}
