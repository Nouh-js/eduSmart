import {
  Award,
  Bell,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  TrendingUp,
  UserCircle2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ParentPortalPageId, ParentPortalSectionId } from '../types/portal';

export interface ParentNavSubItem {
  id: ParentPortalPageId;
  label: string;
  icon: LucideIcon;
}

export interface ParentNavSection {
  id: ParentPortalSectionId;
  label: string;
  icon: LucideIcon;
  directPageId?: ParentPortalPageId;
  items: ParentNavSubItem[];
}

export const PARENT_NAV_SECTIONS: ParentNavSection[] = [
  {
    id: 'dashboard',
    label: 'Tableau de bord',
    icon: LayoutDashboard,
    directPageId: 'parent_dashboard',
    items: [
      { id: 'parent_dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    ],
  },
  {
    id: 'children',
    label: 'Mes enfants',
    icon: Users,
    directPageId: 'parent_children',
    items: [
      { id: 'parent_children', label: 'Mes enfants', icon: Users },
    ],
  },
  {
    id: 'tracking',
    label: 'Suivi scolaire',
    icon: GraduationCap,
    items: [
      { id: 'parent_grades', label: 'Notes', icon: FileSpreadsheet },
      { id: 'parent_averages', label: 'Moyennes', icon: TrendingUp },
      { id: 'parent_report_cards', label: 'Bulletins', icon: FileText },
      { id: 'parent_attendance', label: 'Absences', icon: ClipboardCheck },
    ],
  },
  {
    id: 'homework_planning',
    label: 'Devoirs & Planning',
    icon: CalendarClock,
    directPageId: 'parent_homework_planning',
    items: [
      { id: 'parent_homework_planning', label: 'Devoirs & Emploi du temps', icon: CalendarClock },
    ],
  },
  {
    id: 'finance',
    label: 'Scolarité & Paiements',
    icon: CreditCard,
    directPageId: 'parent_finance',
    items: [
      { id: 'parent_finance', label: 'Scolarité & Paiements', icon: CreditCard },
    ],
  },
  {
    id: 'documents',
    label: 'Mes documents',
    icon: FileText,
    directPageId: 'parent_documents',
    items: [
      { id: 'parent_documents', label: 'Mes documents', icon: FileText },
    ],
  },
  {
    id: 'communication',
    label: 'Communication',
    icon: MessageSquare,
    items: [
      { id: 'parent_announcements', label: 'Annonces', icon: Megaphone },
      { id: 'parent_messages', label: 'Messages', icon: MessageSquare },
      { id: 'parent_notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    id: 'profile',
    label: 'Mon profil',
    icon: UserCircle2,
    directPageId: 'parent_profile',
    items: [
      { id: 'parent_profile', label: 'Mon profil', icon: UserCircle2 },
    ],
  },
];

export function findParentSectionAndItem(pageId: ParentPortalPageId): {
  section: ParentNavSection;
  item: ParentNavSubItem;
} {
  for (const section of PARENT_NAV_SECTIONS) {
    const item = section.items.find((i) => i.id === pageId);
    if (item) return { section, item };
  }
  return {
    section: PARENT_NAV_SECTIONS[0],
    item: PARENT_NAV_SECTIONS[0].items[0],
  };
}

export const PARENT_CATEGORY_LABELS: Record<string, string> = {
  reunion: 'Réunion des parents',
  vacances: 'Vacances scolaires',
  horaires: 'Modification des horaires',
  sortie: 'Sortie pédagogique',
  examens: 'Examens',
  evenement: 'Événement scolaire',
  administration: 'Information administrative',
  general: 'Information générale',
};
export { Award };
