import type { SchoolRole } from './saas';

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

export interface AnnouncementRecipient {
  id: string;
  announcement_id: string;
  target_type: AnnouncementTargetType;
  target_value: string | null;
  target_label: string;
}

export interface CommunicationAttachment {
  id?: string;
  file_name: string;
  file_url: string;
  file_type?: string | null;
}

export interface AnnouncementItem {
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
  recipients: AnnouncementRecipient[];
  attachments: CommunicationAttachment[];
}

export interface AnnouncementStats {
  total: number;
  publiees: number;
  brouillons: number;
  programmees: number;
  archivees: number;
}

export interface DirectoryUser {
  user_id: string;
  full_name: string;
  email: string;
  school_role: SchoolRole;
  teacher_id: string | null;
}

export interface DirectoryClass {
  id: string;
  name: string;
  level: string;
  academic_year_name: string;
}

export interface DirectoryGuardian {
  id: string;
  student_id: string;
  full_name: string;
  relationship: string;
  phone: string;
  email: string | null;
  is_primary: number;
}

export interface DirectoryStudentWithGuardians {
  id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  class_id: string | null;
  class_name: string | null;
  academic_year_id: string | null;
  guardians: DirectoryGuardian[];
}

export interface CommunicationDirectory {
  users: DirectoryUser[];
  classes: DirectoryClass[];
  levels: string[];
  studentsWithGuardians: DirectoryStudentWithGuardians[];
  capabilities: {
    emailConfigured: boolean;
    smsConfigured: boolean;
  };
}

export interface StudentLinkedContext {
  student: { id: string; first_name: string; last_name: string };
  className: string | null;
  absences: Array<{
    id: string;
    attendance_date: string;
    status: 'absent' | 'late';
    reason: string | null;
    justified: number;
  }>;
  homework: Array<{
    id: string;
    title: string;
    due_date: string;
    subject_name: string;
  }>;
  reportCards: Array<{
    id: string;
    term_name: string;
    general_average: number | null;
    pedagogical_decision: string | null;
  }>;
  unpaidCharges: Array<{
    id: string;
    label: string;
    due_date: string;
    net_amount: number;
    paid_amount: number;
    remaining_amount: number;
  }>;
}

export interface ConversationParticipant {
  id: string;
  conversation_id: string;
  participant_type: 'school_user' | 'guardian';
  user_id: string | null;
  guardian_id: string | null;
  display_name: string;
  role_label: string;
}

export interface ConversationSummary {
  id: string;
  tenant_id: string;
  subject: string;
  type: 'direct' | 'group' | 'parent_thread';
  student_id: string | null;
  student_name: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  my_is_archived: number;
  my_unread_count: number;
  my_last_read_at: string | null;
  created_at: string;
  updated_at: string;
  participants: ConversationParticipant[];
}

export interface MessageItem {
  id: string;
  conversation_id: string;
  sender_user_id: string;
  sender_name: string;
  sender_role: string;
  body: string;
  created_at: string;
  attachments: CommunicationAttachment[];
}

export interface ConversationDetailResponse {
  conversation: {
    id: string;
    subject: string;
    type: 'direct' | 'group' | 'parent_thread';
    student_id: string | null;
    student_name: string | null;
    my_is_archived: number;
    my_unread_count: number;
    created_at: string;
    updated_at: string;
  };
  participants: Array<{
    id: string;
    participant_type: 'school_user' | 'guardian';
    user_id: string | null;
    guardian_id: string | null;
    display_name: string;
    role_label: string;
  }>;
  messages: MessageItem[];
}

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

export interface ParentCommunicationTemplate {
  code: string;
  label: string;
  type: ParentCommType;
  subject: string;
  message: string;
}

export interface ParentCommunicationItem {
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
}

export interface ParentCommStats {
  total: number;
  envoyees: number;
  en_attente: number;
  echecs: number;
  brouillons: number;
}

export interface CommunicationNotificationItem {
  id: string;
  tenant_id: string;
  recipient_user_id: string;
  type:
    | 'announcement_published'
    | 'message_received'
    | 'message_reply'
    | 'parent_communication_sent'
    | 'parent_communication_failed';
  title: string;
  description: string;
  target_page:
    | 'comm_announcements'
    | 'comm_messages'
    | 'comm_parents'
    | 'admin_documents'
    | 'admin_school'
    | 'admin_support'
    | 'enrollments'
    | 'ped_grades_averages'
    | 'parent_documents'
    | 'parent_attendance'
    | 'parent_pedagogy'
    | 'parent_finance'
    | 'teacher_documents'
    | 'teacher_classes'
    | 'teacher_grades';
  target_sub_tab:
    | 'announcements'
    | 'messages'
    | 'parents'
    | 'documents'
    | 'requests'
    | 'overview'
    | 'automations'
    | 'tickets'
    | 'grades';
  target_id: string | null;
  is_read: number;
  read_at: string | null;
  created_at: string;
}
