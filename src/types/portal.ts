import type { SchoolRole } from './saas';

export interface PortalSchoolMeta {
  name: string;
  address: string;
  city: string;
  phone: string;
  contactEmail: string;
  website: string;
  currency: string;
}

export interface ParentChildSummary {
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  birth_date: string | null;
  gender: string | null;
  student_status: string;
  relationship: string;
  permissions: {
    can_view_grades: boolean;
    can_view_attendance: boolean;
    can_view_finance: boolean;
    can_submit_justifications: boolean;
  };
  current_enrollment: {
    id: string;
    class_id: string;
    academic_year_id: string;
    status: string;
    class_name: string;
    class_level: string;
    homeroom_teacher_id: string | null;
    academic_year_name: string;
    homeroom_teacher_name: string | null;
  } | null;
}

export interface ParentAcademicYearOption {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
}

export interface ParentTermOption {
  id: string;
  academic_year_id: string;
  name: string;
  start_date: string;
  end_date: string;
  order_index: number;
  is_closed: number;
}

export interface ParentChildrenResponse {
  parent: {
    userId: string;
    fullName: string;
    email: string;
  };
  school: PortalSchoolMeta;
  children: ParentChildSummary[];
  academicYears: ParentAcademicYearOption[];
  terms: ParentTermOption[];
}

export interface ParentPublishedGrade {
  id: string;
  assessment_id: string;
  score: number | null;
  status_flag: 'graded' | 'absent' | 'not_evaluated' | 'exempt';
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
}

export interface ParentSubjectAverage {
  subject_id: string;
  subject_name: string;
  subject_code: string;
  coefficient: number;
  average: number | null;
  assessments_used: number;
  scale: number;
}

export interface ParentDashboardResponse {
  child: {
    student_id: string;
    student_code: string;
    first_name: string;
    last_name: string;
    relationship: string;
    enrollment: ParentChildSummary['current_enrollment'];
  };
  school: PortalSchoolMeta;
  kpis: {
    generalAverage: number | null;
    defaultScale: number;
    publishedGradesCount: number;
    validatedReportCardsCount: number;
    absencesCount: number;
    latesCount: number;
    unjustifiedCount: number;
    pendingJustificationsCount: number;
    upcomingHomeworkCount: number;
    remainingTuitionAmount: number;
    openChargesCount: number;
    unreadMessagesCount: number;
    unreadNotificationsCount: number;
  };
  latestGrades: ParentPublishedGrade[];
  recentAttendance: Array<{
    id: string;
    attendance_date: string;
    status: 'absent' | 'late';
    reason: string | null;
    justified: number;
    class_name: string;
  }>;
  upcomingHomework: Array<{
    id: string;
    title: string;
    description: string | null;
    due_date: string;
    subject_name: string;
    teacher_name: string | null;
  }>;
  todaySessions: Array<{
    id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    room: string | null;
    subject_name: string;
    teacher_name: string | null;
  }>;
  announcements: Array<{
    id: string;
    title: string;
    content: string;
    category: string;
    published_at: string | null;
    expires_at: string | null;
    author_name: string | null;
  }>;
}

export interface ParentGradesResponse {
  child: {
    student_id: string;
    first_name: string;
    last_name: string;
    class_name: string | null;
    academic_year_name: string | null;
  };
  rules: {
    default_scale: number;
    rounding_precision: number;
    rounding_mode: string;
    absence_policy: string;
    min_passing_average: number;
  };
  grades: ParentPublishedGrade[];
  subjectAverages: ParentSubjectAverage[];
  generalAverage: number | null;
}

export interface ParentReportCardItem {
  id: string;
  academic_year_id: string;
  term_id: string;
  class_id: string;
  student_id: string;
  status: 'validated' | 'archived';
  general_average: number | null;
  class_average: number | null;
  total_coefficients: number;
  general_appreciation: string | null;
  pedagogical_decision: string | null;
  observations: string | null;
  validated_by_name: string | null;
  validated_at: string | null;
  academic_year_name: string;
  term_name: string;
  order_index: number;
  class_name: string;
  class_level: string;
  scale: number;
  items: Array<{
    id: string;
    subject_name: string;
    subject_code: string;
    coefficient: number;
    student_average: number | null;
    class_average: number | null;
    assessments_count: number;
    appreciation: string | null;
  }>;
}

export interface ParentAttendanceResponse {
  summary: {
    present: number;
    absent: number;
    late: number;
    justified: number;
    unjustified: number;
  };
  records: Array<{
    id: string;
    academic_year_id: string;
    class_id: string;
    attendance_date: string;
    status: 'absent' | 'late';
    reason: string | null;
    justified: number;
    recorded_by_name: string | null;
    created_at: string;
    class_name: string;
    academic_year_name: string;
  }>;
  justifications: Array<{
    id: string;
    student_id: string;
    class_id: string | null;
    attendance_record_id: string | null;
    absence_date: string;
    reason: string;
    attachment_name: string | null;
    attachment_url: string | null;
    status: 'pending' | 'approved' | 'rejected';
    review_note: string | null;
    reviewed_by_name: string | null;
    reviewed_at: string | null;
    created_at: string;
    class_name: string | null;
    attendance_status: string | null;
  }>;
}

export interface ParentHomeworkResponse {
  className: string | null;
  items: Array<{
    id: string;
    title: string;
    description: string | null;
    published_at: string | null;
    due_date: string;
    subject_id: string;
    subject_name: string;
    subject_code: string;
    teacher_name: string | null;
    class_name: string;
    attachments: Array<{
      id: string;
      homework_id: string;
      file_name: string;
      file_url: string;
      file_type?: string | null;
    }>;
  }>;
}

export interface ParentTimetableResponse {
  className: string | null;
  academicYearName?: string | null;
  timetable: {
    id: string;
    title: string;
    status: string;
    updated_at: string;
  } | null;
  sessions: Array<{
    id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    room: string | null;
    notes: string | null;
    subject_name: string;
    subject_code: string;
    teacher_name: string | null;
  }>;
  message: string | null;
}

export interface ParentFinanceResponse {
  currency: string;
  school: PortalSchoolMeta;
  totals: {
    totalBilled: number;
    totalPaid: number;
    remainingAmount: number;
    openChargesCount: number;
  };
  charges: Array<{
    id: string;
    academic_year_id: string;
    label: string;
    due_date: string;
    base_amount: number;
    discount_amount: number;
    net_amount: number;
    paid_amount: number;
    status: string;
    notes: string | null;
    academic_year_name: string;
    fee_category: string | null;
  }>;
  payments: Array<{
    id: string;
    charge_id: string;
    amount: number;
    payment_method: string;
    payment_date: string;
    reference: string | null;
    recorded_by_name: string | null;
    created_at: string;
    receipt_number: string | null;
    issued_at: string | null;
    issued_by_name: string | null;
    charge_label: string;
    academic_year_name: string;
  }>;
}

export interface ParentReceiptDetailResponse {
  receipt: {
    id: string;
    amount: number;
    payment_method: string;
    payment_date: string;
    reference: string | null;
    recorded_by_name: string | null;
    receipt_number: string;
    issued_at: string;
    issued_by_name: string;
    charge_label: string;
    net_amount: number;
    paid_amount: number;
    student_code: string;
    first_name: string;
    last_name: string;
    academic_year_name: string;
  };
  school: PortalSchoolMeta;
}

// =========================================================================
// PORTAIL ENSEIGNANTS
// =========================================================================

export interface TeacherScopedClass {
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
  is_homeroom: boolean;
  subjects: Array<{
    id: string;
    code: string;
    name: string;
    coefficient: number;
  }>;
  today_absences_count: number;
  assessments_count: number;
}

export interface TeacherDashboardResponse {
  school: PortalSchoolMeta;
  teacherId: string | null;
  kpis: {
    classesCount: number;
    studentsCount: number;
    todaySessionsCount: number;
    weeklySessionsCount: number;
    pendingGradesAssessmentsCount: number;
    publishedHomeworkCount: number;
    unreadMessagesCount: number;
    unreadNotificationsCount: number;
  };
  classes: TeacherScopedClass[];
  todaySessions: Array<{
    id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    room: string | null;
    class_name: string;
    subject_name: string;
    timetable_status: string;
  }>;
  upcomingAssessments: Array<{
    id: string;
    title: string;
    assessment_date: string;
    status: string;
    max_scale: number;
    class_name: string;
    subject_name: string;
    term_name: string;
    entered_count: number;
    expected_count: number;
  }>;
  recentHomework: Array<{
    id: string;
    title: string;
    due_date: string;
    status: string;
    class_name: string;
    subject_name: string;
  }>;
  announcements: Array<{
    id: string;
    title: string;
    category: string;
    published_at: string | null;
    author_name: string | null;
  }>;
}

export interface TeacherClassRosterStudent {
  id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  gender: string | null;
  status: string;
  enrollment_status: string;
  primary_guardian_name: string | null;
  primary_guardian_phone: string | null;
  primary_guardian_email: string | null;
  absences_count: number;
  lates_count: number;
}

export interface TeacherClassRosterResponse {
  classInfo: TeacherScopedClass;
  students: TeacherClassRosterStudent[];
}

export interface TeacherProfileResponse {
  user: {
    id: string;
    fullName: string;
    email: string;
    schoolRole: SchoolRole;
  };
  school: PortalSchoolMeta;
  teacher: {
    id: string;
    employee_code: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string | null;
    specialty: string;
    levels: string[];
    status: string;
  } | null;
  classes: TeacherScopedClass[];
}

export type TeacherPortalPageId =
  | 'teacher_dashboard'
  | 'teacher_classes'
  | 'teacher_assessments'
  | 'teacher_grades'
  | 'teacher_attendance'
  | 'teacher_homework'
  | 'teacher_results'
  | 'teacher_timetable'
  | 'teacher_documents'
  | 'teacher_announcements'
  | 'teacher_messages'
  | 'teacher_notifications'
  | 'teacher_profile';

export type TeacherPortalSectionId =
  | 'dashboard'
  | 'classes'
  | 'pedagogy'
  | 'timetable'
  | 'documents'
  | 'communication'
  | 'profile';

export type ParentPortalPageId =
  | 'parent_dashboard'
  | 'parent_children'
  | 'parent_grades'
  | 'parent_averages'
  | 'parent_report_cards'
  | 'parent_attendance'
  | 'parent_homework_planning'
  | 'parent_finance'
  | 'parent_documents'
  | 'parent_announcements'
  | 'parent_messages'
  | 'parent_notifications'
  | 'parent_profile';

export type ParentPortalSectionId =
  | 'dashboard'
  | 'children'
  | 'tracking'
  | 'homework_planning'
  | 'finance'
  | 'documents'
  | 'communication'
  | 'profile';
