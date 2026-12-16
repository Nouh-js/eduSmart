import {
  Award,
  Bell,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  ClipboardCheck,
  ClipboardEdit,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  NotebookPen,
  UserCircle2,
  type LucideIcon,
} from 'lucide-react';
import type { TeacherPortalPageId, TeacherPortalSectionId } from '../types/portal';

export interface TeacherNavSubItem {
  id: TeacherPortalPageId;
  label: string;
  icon: LucideIcon;
}

export interface TeacherNavSection {
  id: TeacherPortalSectionId;
  label: string;
  icon: LucideIcon;
  directPageId?: TeacherPortalPageId;
  items: TeacherNavSubItem[];
}

export const TEACHER_NAV_SECTIONS: TeacherNavSection[] = [
  {
    id: 'dashboard',
    label: 'Tableau de bord',
    icon: LayoutDashboard,
    directPageId: 'teacher_dashboard',
    items: [
      { id: 'teacher_dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    ],
  },
  {
    id: 'classes',
    label: 'Mes classes',
    icon: BookOpen,
    directPageId: 'teacher_classes',
    items: [
      { id: 'teacher_classes', label: 'Mes classes & Élèves', icon: BookOpen },
    ],
  },
  {
    id: 'pedagogy',
    label: 'Gestion pédagogique',
    icon: BookOpenCheck,
    items: [
      { id: 'teacher_assessments', label: 'Évaluations', icon: ClipboardEdit },
      { id: 'teacher_grades', label: 'Notes', icon: FileSpreadsheet },
      { id: 'teacher_attendance', label: 'Absences', icon: ClipboardCheck },
      { id: 'teacher_homework', label: 'Devoirs', icon: NotebookPen },
      { id: 'teacher_results', label: 'Résultats autorisés', icon: Award },
    ],
  },
  {
    id: 'timetable',
    label: 'Emploi du temps',
    icon: CalendarClock,
    directPageId: 'teacher_timetable',
    items: [
      { id: 'teacher_timetable', label: 'Mon emploi du temps', icon: CalendarClock },
    ],
  },
  {
    id: 'documents',
    label: 'Mes documents',
    icon: FileText,
    directPageId: 'teacher_documents',
    items: [
      { id: 'teacher_documents', label: 'Mes documents', icon: FileText },
    ],
  },
  {
    id: 'communication',
    label: 'Communication',
    icon: MessageSquare,
    items: [
      { id: 'teacher_announcements', label: 'Annonces', icon: Megaphone },
      { id: 'teacher_messages', label: 'Messages', icon: MessageSquare },
      { id: 'teacher_notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    id: 'profile',
    label: 'Mon profil',
    icon: UserCircle2,
    directPageId: 'teacher_profile',
    items: [
      { id: 'teacher_profile', label: 'Mon profil', icon: UserCircle2 },
    ],
  },
];

export function findTeacherSectionAndItem(pageId: TeacherPortalPageId): {
  section: TeacherNavSection;
  item: TeacherNavSubItem;
} {
  for (const section of TEACHER_NAV_SECTIONS) {
    const item = section.items.find((i) => i.id === pageId);
    if (item) return { section, item };
  }
  return {
    section: TEACHER_NAV_SECTIONS[0],
    item: TEACHER_NAV_SECTIONS[0].items[0],
  };
}
