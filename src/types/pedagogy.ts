export type RoundingMode = 'half_up' | 'floor' | 'ceil';
export type AbsencePolicy = 'exclude' | 'count_as_zero';
export type GradeFlag = 'graded' | 'absent' | 'not_evaluated' | 'exempt';
export type AssessmentStatus = 'brouillon' | 'programmee' | 'en_cours' | 'terminee' | 'validee';
export type ReportCardStatus = 'draft' | 'validated' | 'archived';
export type HomeworkStatus = 'draft' | 'published' | 'archived';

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

export interface AssessmentTypeItem {
  id: string;
  code: string;
  label: string;
  default_coefficient: number;
  is_system: number;
}

export interface SubjectAssignmentDetail {
  id: string;
  academic_year_id: string;
  subject_id: string;
  class_id: string;
  class_name: string;
  class_level: string;
  teacher_id: string | null;
  teacher_name: string | null;
  coefficient: number;
}

export interface DetailedSubjectItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  level: string;
  coefficient: number;
  teacher_id: string | null;
  responsible_teacher_name: string | null;
  academic_year_id: string | null;
  status: 'active' | 'archived';
  assignments: SubjectAssignmentDetail[];
}

export interface AssessmentItem {
  id: string;
  academic_year_id: string;
  academic_year_name: string;
  term_id: string;
  term_name: string;
  class_id: string;
  class_name: string;
  class_level: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  teacher_id: string | null;
  teacher_name: string | null;
  assessment_type_code: string;
  title: string;
  assessment_date: string;
  max_scale: number;
  coefficient: number;
  description: string | null;
  include_in_average: number;
  status: AssessmentStatus;
  graded_count: number;
  class_students_count: number;
}

export interface GradeHistoryEntry {
  at: string;
  byUserId: string;
  byName: string;
  fromScore: number | null;
  fromFlag: GradeFlag | null;
  toScore: number | null;
  toFlag: GradeFlag;
  reason: string | null;
}

export interface GradeSheetEntry {
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  grade_id: string | null;
  score: number | null;
  status_flag: GradeFlag;
  observation: string | null;
  is_locked: boolean;
  entered_by_name: string | null;
  validated_at: string | null;
  updated_at: string | null;
  history: GradeHistoryEntry[];
}

export interface GradeValidationLog {
  id: string;
  action: 'submitted' | 'validated' | 'unlocked' | 'post_validation_correction';
  actor_email: string;
  actor_role: string;
  reason: string | null;
  created_at: string;
}

export interface GradesSheetResponse {
  assessment: AssessmentItem;
  entries: GradeSheetEntry[];
  validations: GradeValidationLog[];
}

export interface ClassAveragesResponse {
  rules: GradingRulesData;
  subjects: Array<{ id: string; code: string; name: string; effective_coeff: number }>;
  subjectClassAverages: Record<string, number | null>;
  classGeneralAverage: number | null;
  annualByStudent: Record<string, number | null>;
  students: Array<{
    studentId: string;
    studentCode: string;
    firstName: string;
    lastName: string;
    generalAverage: number | null;
    totalCoefficients: number;
    subjects: Array<{
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      coefficient: number;
      average: number | null;
      assessmentsUsed: number;
    }>;
  }>;
}

export interface ReportCardListItem {
  id: string;
  academic_year_id: string;
  academic_year_name: string;
  term_id: string;
  term_name: string;
  class_id: string;
  class_name: string;
  class_level: string;
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  general_average: number | null;
  class_average: number | null;
  total_coefficients: number;
  general_appreciation: string | null;
  pedagogical_decision: string | null;
  observations: string | null;
  status: ReportCardStatus;
  validated_by_name: string | null;
  validated_at: string | null;
  archived_at: string | null;
}

export interface ReportCardItemRow {
  id: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  coefficient: number;
  student_average: number | null;
  class_average: number | null;
  assessments_count: number;
  appreciation: string | null;
}

export interface ReportCardDetailResponse {
  reportCard: ReportCardListItem & {
    templateConfig: {
      scale?: number;
      showClassAverage?: boolean;
      headerNote?: string | null;
      footerNote?: string | null;
    };
  };
  items: ReportCardItemRow[];
  school: {
    name: string;
    address: string;
    city: string;
    phone: string;
    contactEmail: string;
    logoUrl: string;
  };
}

export interface TimetableSessionItem {
  id: string;
  timetable_id: string;
  academic_year_id: string;
  class_id: string;
  class_name: string;
  class_level?: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  teacher_id: string | null;
  teacher_name?: string | null;
  day_of_week: number; // 1=Lundi .. 6=Samedi
  start_time: string;
  end_time: string;
  room: string | null;
  notes: string | null;
}

export interface HomeworkAttachmentItem {
  id: string;
  homework_id: string;
  file_name: string;
  file_url: string;
  file_type: string;
}

export interface HomeworkItem {
  id: string;
  academic_year_id: string;
  class_id: string;
  class_name: string;
  subject_id: string;
  subject_name: string;
  teacher_id: string | null;
  teacher_name: string | null;
  title: string;
  description: string | null;
  published_at: string | null;
  due_date: string;
  status: HomeworkStatus;
  parent_visible_ready: number;
  attachments: HomeworkAttachmentItem[];
}

export interface ResultsExplorerResponse {
  items: Array<{
    id: string;
    student_id: string;
    student_code: string;
    first_name: string;
    last_name: string;
    class_id: string;
    class_name: string;
    subject_id: string;
    subject_name: string;
    term_id: string;
    term_name: string;
    average_score: number | null;
    normalized_scale: number;
    coefficient: number;
    assessments_used: number;
  }>;
  periodComparison: Array<{
    term_id: string;
    term_name: string;
    avg_score: number | null;
    students_count: number;
  }>;
}

export interface PedagogicalStatsResponse {
  kpis: {
    totalSubjects: number;
    totalAssessments: number;
    completedAssessments: number;
    pendingGradesCount: number;
    pendingReportCardsCount: number;
    publishedHomeworkCount: number;
  };
  classAverages: Array<{ class_id: string; class_name: string; avg_score: number }>;
  subjectAverages: Array<{ subject_id: string; subject_name: string; avg_score: number }>;
  periodAverages: Array<{ term_id: string; term_name: string; avg_score: number }>;
  gradeDistribution: Array<{ label: string; count: number }>;
  recentAudit: Array<{
    id: string;
    actor_email: string;
    actor_role: string;
    entity_type: string;
    action: string;
    summary: string;
    created_at: string;
  }>;
}
