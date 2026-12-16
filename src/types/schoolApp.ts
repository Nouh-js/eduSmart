import type { SchoolRole } from './saas';

export interface SchoolSettingsData {
  name: string;
  address: string;
  city: string;
  phone: string;
  contactEmail: string;
  website: string;
  logoUrl: string;
  currency: string;
  institutionType?: string;
  organizationStructure?: string;
  adminManagerName?: string;
  levels: string[];
  enabledFeeCategories: string[];
  estimatedStudents: number | null;
}

export interface TermItem {
  id: string;
  academic_year_id: string;
  name: string;
  start_date: string;
  end_date: string;
  order_index: number;
  is_closed: number;
}

export interface AcademicYearItem {
  id: string;
  tenant_id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: 'draft' | 'active' | 'archived';
  created_at: string;
  updated_at: string;
  terms: TermItem[];
}

export interface SchoolClassItem {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  academic_year_name: string;
  academic_year_status: string;
  name: string;
  level: string;
  section_group: string | null;
  max_capacity: number;
  homeroom_teacher_id: string | null;
  homeroom_teacher_name: string | null;
  enrolled_count: number;
  status: 'active' | 'archived';
  created_at: string;
}

export interface StudentListItem {
  id: string;
  tenant_id: string;
  student_code: string;
  internal_number: string | null;
  first_name: string;
  last_name: string;
  birth_date: string | null;
  gender: 'M' | 'F' | 'N';
  status: 'active' | 'inactive' | 'graduated' | 'transferred' | 'archived';
  notes_minimal: string | null;
  current_class_name: string | null;
  current_class_id: string | null;
  current_level?: string | null;
  current_academic_year_name?: string | null;
  current_enrollment_status?: string | null;
  guardians_count?: number;
  primary_guardian: string | null;
  created_at: string;
}

export interface GuardianItem {
  id: string;
  student_id: string;
  profile_id?: string | null;
  full_name: string;
  relationship: string;
  phone: string;
  email: string | null;
  is_primary: number;
  authorized_pickup: number;
}

export interface GuardianLinkedStudent {
  link_id: string;
  profile_id: string;
  student_id: string;
  relationship: string;
  is_primary: number;
  authorized_pickup: number;
  student_code: string;
  first_name: string;
  last_name: string;
  student_status: string;
  class_name: string | null;
}

export interface GuardianProfileItem {
  id: string;
  tenant_id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  relationship: string;
  phone: string;
  email: string | null;
  created_at: string;
  updated_at: string;
  linked_students: GuardianLinkedStudent[];
}

export interface EnrollmentItem {
  id: string;
  student_id: string;
  academic_year_id: string;
  class_id: string;
  enrollment_type: 'new' | 'reenrollment' | 'transfer' | 'departure';
  status: 'brouillon' | 'en_attente' | 'confirmee' | 'annulee';
  enrolled_at: string;
  notes: string | null;
  student_code: string;
  first_name: string;
  last_name: string;
  student_status: string;
  academic_year_name: string;
  class_name: string;
  class_level: string;
  max_capacity: number;
  updated_at: string;
}

export interface SubjectItem {
  id: string;
  code: string;
  name: string;
  level: string;
}

export interface TeacherAssignmentItem {
  id: string;
  class_id: string;
  teacher_id: string;
  subject_id: string | null;
  academic_year_id?: string;
  academic_year_status?: string;
  is_homeroom: number;
  class_name: string;
  class_level: string;
  academic_year_name: string;
  subject_name: string | null;
}

export interface AssignmentListItem {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  academic_year_name: string;
  academic_year_status: string;
  class_id: string;
  class_name: string;
  class_level: string;
  teacher_id: string;
  teacher_first_name: string;
  teacher_last_name: string;
  teacher_email: string;
  subject_id: string | null;
  subject_name: string | null;
  subject_code: string | null;
  is_homeroom: number;
  created_at: string;
}

export interface TeacherItem {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  specialty: string;
  levels: string[];
  status: 'active' | 'inactive' | 'archived';
  linked_school_user_id: string | null;
  account_status: string | null;
  assignments: TeacherAssignmentItem[];
}

export interface StudentDetailResponse {
  student: StudentListItem;
  guardians: GuardianItem[];
  enrollments: EnrollmentItem[];
  attendanceSummary: { present_count: number | null; absent_count: number | null; late_count: number | null };
  attendanceRecords: Array<{
    id: string;
    attendance_date: string;
    status: 'present' | 'absent' | 'late';
    reason: string | null;
    justified: number;
    class_name: string | null;
    recorded_by_name: string | null;
  }>;
  grades: Array<{
    id: string;
    score: number | null;
    absent: number;
    comment: string | null;
    updated_at: string;
    assessment_title: string;
    max_score: number;
    coefficient: number;
    assessment_date: string | null;
    assessment_status: string;
    subject_name: string | null;
    term_name: string | null;
  }>;
  charges: StudentChargeItem[];
  payments: Array<{
    id: string;
    amount: number;
    payment_method: string;
    payment_date: string;
    reference: string | null;
    recorded_by_name: string | null;
    receipt_number: string | null;
    charge_label: string | null;
  }>;
  documents: Array<{
    id: string;
    reference_code: string;
    document_type: string;
    title: string;
    status: string;
    created_by_name: string | null;
    created_at: string;
  }>;
  history: Array<{
    id: string;
    actor_email: string;
    actor_role: string;
    entity_type: string;
    action: string;
    summary: string;
    created_at: string;
  }>;
}

export interface TeacherDetailResponse {
  teacher: Omit<TeacherItem, 'assignments'>;
  assignments: TeacherAssignmentItem[];
  timetableSessions: Array<{
    id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    room: string | null;
    class_name: string | null;
    subject_name: string | null;
    academic_year_name: string | null;
  }>;
  history: Array<{
    id: string;
    actor_email: string;
    actor_role: string;
    entity_type: string;
    action: string;
    summary: string;
    created_at: string;
  }>;
}

export interface SchoolUserLinkedStudent {
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  relationship: string;
}

export interface SchoolUserItem {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  school_role: SchoolRole;
  teacher_id: string | null;
  teacher_first_name: string | null;
  teacher_last_name: string | null;
  status: 'pending_activation' | 'active' | 'inactive';
  pending_invite_expires_at: string | null;
  linked_students?: SchoolUserLinkedStudent[];
  created_at: string;
}

export interface ParentJustificationItem {
  id: string;
  student_id: string;
  class_id: string | null;
  attendance_record_id: string | null;
  absence_date: string;
  submitted_by_user_id: string;
  reason: string;
  attachment_name: string | null;
  attachment_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string | null;
  reviewed_by_user_id: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  created_at: string;
  student_code: string;
  first_name: string;
  last_name: string;
  class_name: string | null;
  parent_name: string | null;
  parent_email: string | null;
}

export interface AttendanceHistoryEntry {
  at: string;
  byUserId: string;
  byName: string;
  fromStatus: string | null;
  toStatus: string;
  reason: string | null;
  justified: boolean;
}

export interface AttendanceSheetEntry {
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  record_id: string | null;
  status: 'present' | 'absent' | 'late';
  reason: string | null;
  justified: boolean;
  parent_notify_status: 'none' | 'draft' | 'ready_for_portal';
  recorded_by_name: string | null;
  updated_at: string | null;
  history: AttendanceHistoryEntry[];
}

export interface AttendanceSummaryItem {
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  class_name: string;
  present_count: number;
  absent_count: number;
  late_count: number;
  unjustified_absences: number;
}

export interface FeeTypeItem {
  id: string;
  code: string;
  name: string;
  category:
    | 'inscription'
    | 'reinscription'
    | 'mensualite'
    | 'transport'
    | 'cantine'
    | 'activites'
    | 'fournitures'
    | 'autre';
  default_amount: number;
  periodicity?: 'unique' | 'mensuel' | 'trimestriel' | 'annuel';
  target_level?: string | null;
  target_class_id?: string | null;
  target_class_name?: string | null;
  description?: string | null;
  enabled: number;
}

export interface StudentChargeItem {
  id: string;
  academic_year_id: string;
  academic_year_name: string;
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  fee_type_id: string | null;
  fee_category: string | null;
  label: string;
  due_date: string;
  base_amount: number;
  discount_amount: number;
  net_amount: number;
  paid_amount: number;
  status: 'unpaid' | 'partial' | 'paid' | 'cancelled';
  notes: string | null;
}

export interface SchoolPaymentItem {
  id: string;
  charge_id: string;
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  amount: number;
  payment_method: 'especes' | 'virement' | 'cheque' | 'carte';
  payment_date: string;
  reference: string | null;
  recorded_by_name: string;
  receipt_number: string | null;
  created_at: string;
}

export interface OverviewResponse {
  activeAcademicYear: { id: string; name: string; status: string } | null;
  kpis: {
    activeStudents: number;
    activeTeachers: number;
    activeClasses: number;
    todayAbsences: number;
    todayLate: number;
    totalCollected: number;
    unpaidBalance: number;
    overdueChargesCount: number;
    pendingEnrollments: number;
  };
  classDistribution: Array<{
    classId: string;
    className: string;
    level: string;
    enrolled: number;
    capacity: number;
  }>;
  attendanceTrend: Array<{
    date: string;
    present_count: number;
    absent_count: number;
    late_count: number;
  }>;
  recentActivities: Array<{
    id: string;
    actor_email: string;
    actor_role: string;
    entity_type: string;
    action: string;
    summary: string;
    created_at: string;
  }>;
  alerts?: Array<{
    id: string;
    severity: 'info' | 'warning' | 'danger';
    title: string;
    detail: string;
    targetPage: string;
  }>;
  pendingToFinalize?: {
    pendingEnrollments: number;
    classesWithoutHomeroom: number;
    teachersWithoutClasses: number;
    studentsWithoutEnrollment: number;
    subjectsUnassigned: number;
  };
}

export interface ReportsResponse {
  generatedAt: string;
  enrollmentStats: Array<{
    class_id: string;
    class_name: string;
    level: string;
    max_capacity: number;
    confirmed_count: number;
    pending_count: number;
  }>;
  attendanceByClass: Array<{
    class_id: string;
    class_name: string;
    present_count: number;
    absent_count: number;
    late_count: number;
  }>;
  financeSummary: {
    total_billed: number;
    total_collected: number;
    total_unpaid: number;
    paid_charges: number;
    open_charges: number;
  } | null;
}

export type PedagogyTabId =
  | 'ped_overview'
  | 'ped_subjects'
  | 'ped_assessments'
  | 'ped_grades'
  | 'ped_averages'
  | 'ped_report_cards'
  | 'ped_timetable'
  | 'ped_homework'
  | 'ped_results'
  | 'ped_stats'
  | 'ped_settings';

export type SchoolTabId =
  | 'overview'
  | 'academic_years'
  | 'students'
  | 'enrollments'
  | 'teachers'
  | 'classes'
  | 'attendance'
  | 'tuition'
  | 'users'
  | 'reports'
  | 'settings'
  | PedagogyTabId;

export type UnifiedSectionId =
  | 'dashboard'
  | 'school_life'
  | 'pedagogy'
  | 'finance'
  | 'communication'
  | 'analytics'
  | 'administration';

export type UnifiedPageId =
  | 'unified_dashboard'
  | 'school_home'
  | 'academic_years'
  | 'students'
  | 'enrollments'
  | 'teachers'
  | 'classes'
  | 'school_subjects'
  | 'school_assignments'
  | 'school_guardians'
  | 'attendance'
  | 'ped_overview'
  | 'ped_subjects'
  | 'ped_assessments'
  | 'ped_grades_averages'
  | 'ped_reports_results'
  | 'ped_timetable'
  | 'ped_homework'
  | 'finance_overview'
  | 'finance_fees'
  | 'finance_charges'
  | 'finance_payments'
  | 'finance_unpaid'
  | 'comm_notifications'
  | 'comm_announcements'
  | 'comm_messages'
  | 'comm_parents'
  | 'analytics_general'
  | 'analytics_school'
  | 'analytics_pedagogy'
  | 'analytics_finance'
  | 'admin_users'
  | 'admin_school'
  | 'admin_pedagogy'
  | 'admin_documents'
  | 'admin_onboarding'
  | 'admin_import'
  | 'admin_support';

export interface SchoolNavTarget {
  pageId: UnifiedPageId;
  subTab?: string;
  classId?: string;
  termId?: string;
  assessmentId?: string;
  studentId?: string;
  studentName?: string;
  searchQuery?: string;
}

