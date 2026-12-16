import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  ClipboardEdit,
  Compass,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Home,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  ListChecks,
  Megaphone,
  MessageSquare,
  NotebookPen,
  PieChart,
  Receipt,
  Settings,
  SlidersHorizontal,
  TrendingUp,
  Upload,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  AlertCircle,
  type LucideIcon,
} from 'lucide-react';
import type { SchoolRole } from '../types/saas';
import type {
  SchoolNavTarget,
  SchoolTabId,
  UnifiedPageId,
  UnifiedSectionId,
} from '../types/schoolApp';

export interface NavSubItemConfig {
  id: UnifiedPageId;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
  roles: SchoolRole[];
  keywords: string[];
  defaultSubTab?: string;
}

export interface NavSectionConfig {
  id: UnifiedSectionId;
  label: string;
  icon: LucideIcon;
  roles: SchoolRole[];
  directPageId?: UnifiedPageId;
  items: NavSubItemConfig[];
}

export const SCHOOL_NAV_SECTIONS: NavSectionConfig[] = [
  {
    id: 'dashboard',
    label: 'Tableau de bord',
    icon: LayoutDashboard,
    roles: ['direction', 'administration', 'enseignant'],
    directPageId: 'unified_dashboard',
    items: [
      {
        id: 'unified_dashboard',
        label: 'Tableau de bord',
        icon: LayoutDashboard,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['accueil', 'kpis', 'tableau de bord', 'direction', 'synthese'],
      },
    ],
  },
  {
    id: 'school_life',
    label: 'Gestion scolaire',
    icon: GraduationCap,
    roles: ['direction', 'administration', 'enseignant'],
    items: [
      {
        id: 'school_home',
        label: 'Accueil du module',
        icon: Home,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['gestion scolaire', 'raccourcis', 'accueil'],
      },
      {
        id: 'academic_years',
        label: 'Années scolaires',
        icon: CalendarDays,
        roles: ['direction', 'administration'],
        keywords: ['annee', 'trimestres', 'semestres', 'periodes', 'cloture'],
      },
      {
        id: 'classes',
        label: 'Niveaux & Classes',
        icon: BookOpen,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['classes', 'effectifs', 'niveaux', 'capacite'],
      },
      {
        id: 'students',
        label: 'Élèves',
        icon: GraduationCap,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['eleves', 'fiches', 'matricule', 'dossier'],
      },
      {
        id: 'enrollments',
        label: 'Inscriptions',
        icon: FileCheck2,
        roles: ['direction', 'administration'],
        keywords: ['inscriptions', 'reinscriptions', 'transferts'],
      },
      {
        id: 'teachers',
        label: 'Enseignants',
        icon: Users,
        roles: ['direction', 'administration'],
        keywords: ['professeurs', 'enseignants', 'intervenants', 'comptes'],
      },
      {
        id: 'school_subjects',
        label: 'Matières & Coefficients',
        icon: Layers,
        roles: ['direction', 'administration'],
        keywords: ['matieres', 'coefficients', 'disciplines', 'programme'],
      },
      {
        id: 'school_assignments',
        label: 'Affectations pédagogiques',
        icon: Link2,
        roles: ['direction', 'administration'],
        keywords: ['affectations', 'attribution', 'professeur', 'classe', 'matiere'],
      },
      {
        id: 'school_guardians',
        label: 'Responsables légaux',
        icon: UserCheck,
        roles: ['direction', 'administration'],
        keywords: ['parents', 'tuteurs', 'responsables', 'familles'],
      },
      {
        id: 'attendance',
        label: 'Absences & Retards',
        icon: ClipboardCheck,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['absences', 'retards', 'appel', 'presences', 'justificatifs'],
      },
    ],
  },
  {
    id: 'pedagogy',
    label: 'Gestion pédagogique',
    icon: BookOpenCheck,
    roles: ['direction', 'administration', 'enseignant'],
    items: [
      {
        id: 'ped_overview',
        label: 'Vue d’ensemble pédagogique',
        icon: Compass,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['pedagogie', 'vue ensemble', 'indicateurs'],
      },
      {
        id: 'ped_subjects',
        label: 'Matières & Coefficients',
        icon: BookOpenCheck,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['matieres', 'coefficients', 'disciplines'],
      },
      {
        id: 'ped_assessments',
        label: 'Évaluations & Examens',
        icon: ClipboardEdit,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['evaluations', 'examens', 'controles', 'devoirs surveilles'],
      },
      {
        id: 'ped_grades_averages',
        label: 'Notes & Moyennes',
        icon: FileSpreadsheet,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['notes', 'saisie', 'moyennes', 'calcul', 'validation'],
        defaultSubTab: 'grades',
      },
      {
        id: 'ped_reports_results',
        label: 'Bulletins & Résultats',
        icon: FileText,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['bulletins', 'pdf', 'resultats', 'historique', 'appreciations'],
        defaultSubTab: 'report_cards',
      },
      {
        id: 'ped_timetable',
        label: 'Emplois du temps',
        icon: CalendarClock,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['emploi du temps', 'planning', 'horaires', 'salles'],
      },
      {
        id: 'ped_homework',
        label: 'Devoirs',
        icon: NotebookPen,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['devoirs', 'cahier de textes', 'exercices'],
      },
    ],
  },
  {
    id: 'finance',
    label: 'Gestion financière',
    icon: CreditCard,
    roles: ['direction', 'administration'],
    items: [
      {
        id: 'finance_overview',
        label: 'Vue d’ensemble financière',
        icon: Wallet,
        roles: ['direction', 'administration'],
        keywords: ['finances', 'scolarite', 'encaissements', 'resume'],
        defaultSubTab: 'overview',
      },
      {
        id: 'finance_fees',
        label: 'Frais de scolarité',
        icon: CreditCard,
        roles: ['direction', 'administration'],
        keywords: ['bareme', 'types de frais', 'tarifs'],
        defaultSubTab: 'fees',
      },
      {
        id: 'finance_charges',
        label: 'Échéances',
        icon: CalendarDays,
        roles: ['direction', 'administration'],
        keywords: ['echeances', 'facturation', 'remises'],
        defaultSubTab: 'charges',
      },
      {
        id: 'finance_payments',
        label: 'Paiements & Reçus',
        icon: Receipt,
        roles: ['direction', 'administration'],
        keywords: ['paiements', 'encaisser', 'recus', 'imprimer'],
        defaultSubTab: 'payments',
      },
      {
        id: 'finance_unpaid',
        label: 'Impayés',
        icon: AlertCircle,
        roles: ['direction', 'administration'],
        keywords: ['impayes', 'retards paiement', 'recouvrement'],
        defaultSubTab: 'unpaid',
      },
    ],
  },
  {
    id: 'communication',
    label: 'Communication',
    icon: MessageSquare,
    roles: ['direction', 'administration', 'enseignant'],
    items: [
      {
        id: 'comm_notifications',
        label: 'Notifications',
        icon: Bell,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['notifications', 'alertes', 'absences'],
        defaultSubTab: 'notifications',
      },
      {
        id: 'comm_announcements',
        label: 'Annonces',
        icon: Megaphone,
        roles: ['direction', 'administration'],
        keywords: ['annonces', 'diffusion', 'etablissement'],
        defaultSubTab: 'announcements',
      },
      {
        id: 'comm_messages',
        label: 'Messages',
        icon: MessageSquare,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['messages', 'messagerie', 'interne'],
        defaultSubTab: 'messages',
      },
      {
        id: 'comm_parents',
        label: 'Communications parents',
        icon: Users,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['parents', 'portail', 'familles'],
        defaultSubTab: 'parents',
      },
    ],
  },
  {
    id: 'analytics',
    label: 'Rapports & Analyses',
    icon: BarChart3,
    roles: ['direction', 'administration', 'enseignant'],
    items: [
      {
        id: 'analytics_general',
        label: 'Vue générale',
        icon: PieChart,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['rapports', 'analyses', 'vue generale'],
        defaultSubTab: 'general',
      },
      {
        id: 'analytics_school',
        label: 'Scolarité',
        icon: Award,
        roles: ['direction', 'administration'],
        keywords: ['effectifs', 'absences', 'csv', 'rapports scolarite'],
        defaultSubTab: 'school',
      },
      {
        id: 'analytics_pedagogy',
        label: 'Pédagogie',
        icon: TrendingUp,
        roles: ['direction', 'administration', 'enseignant'],
        keywords: ['statistiques pedagogiques', 'moyennes', 'distribution notes'],
        defaultSubTab: 'pedagogy',
      },
      {
        id: 'analytics_finance',
        label: 'Finances',
        icon: BarChart3,
        roles: ['direction', 'administration'],
        keywords: ['rapport financier', 'recouvrement', 'encaissements'],
        defaultSubTab: 'finance',
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: Settings,
    roles: ['direction', 'administration'],
    items: [
      {
        id: 'admin_documents',
        label: 'Documents',
        icon: FileText,
        roles: ['direction', 'administration'],
        keywords: [
          'documents',
          'attestations',
          'certificats',
          'modeles',
          'archives',
          'demandes',
          'pdf',
          'courriers',
        ],
        defaultSubTab: 'overview',
      },
      {
        id: 'admin_users',
        label: 'Utilisateurs & Permissions',
        icon: UserCog,
        roles: ['direction'],
        keywords: ['utilisateurs', 'roles', 'invitations', 'permissions'],
      },
      {
        id: 'admin_school',
        label: 'Paramètres établissement',
        icon: Settings,
        roles: ['direction', 'administration'],
        keywords: [
          'parametres',
          'logo',
          'devise',
          'niveaux',
          'sauvegarde',
          'automatisation',
          'automatisations',
          'regles',
          'relances',
          'notifications automatiques',
        ],
      },
      {
        id: 'admin_pedagogy',
        label: 'Paramètres pédagogiques',
        icon: SlidersHorizontal,
        roles: ['direction', 'administration'],
        keywords: ['bareme', 'arrondi', 'regles calcul', 'types evaluation'],
      },
      {
        id: 'admin_onboarding',
        label: 'Configuration initiale',
        icon: ListChecks,
        roles: ['direction'],
        keywords: ['onboarding', 'assistant', 'configuration initiale', 'demarrage'],
        defaultSubTab: 'onboarding',
      },
      {
        id: 'admin_import',
        label: 'Importation de données',
        icon: Upload,
        roles: ['direction', 'administration'],
        keywords: ['import', 'excel', 'xlsx', 'csv', 'eleves', 'enseignants', 'classes'],
        defaultSubTab: 'import',
      },
      {
        id: 'admin_support',
        label: 'Aide & Support',
        icon: LifeBuoy,
        roles: ['direction', 'administration'],
        keywords: ['aide', 'support', 'ticket', 'assistance', 'centre aide', 'guide', 'edusupport'],
        defaultSubTab: 'tickets',
      },
    ],
  },
];

export function resolveLegacyTab(tab: SchoolTabId): SchoolNavTarget {
  switch (tab) {
    case 'overview':
      return { pageId: 'unified_dashboard' };
    case 'academic_years':
      return { pageId: 'academic_years' };
    case 'students':
      return { pageId: 'students' };
    case 'enrollments':
      return { pageId: 'enrollments' };
    case 'teachers':
      return { pageId: 'teachers' };
    case 'classes':
      return { pageId: 'classes' };
    case 'attendance':
      return { pageId: 'attendance' };
    case 'tuition':
      return { pageId: 'finance_overview', subTab: 'overview' };
    case 'users':
      return { pageId: 'admin_users' };
    case 'reports':
      return { pageId: 'analytics_school', subTab: 'school' };
    case 'settings':
      return { pageId: 'admin_school' };
    case 'ped_overview':
      return { pageId: 'ped_overview' };
    case 'ped_subjects':
      return { pageId: 'ped_subjects' };
    case 'ped_assessments':
      return { pageId: 'ped_assessments' };
    case 'ped_grades':
      return { pageId: 'ped_grades_averages', subTab: 'grades' };
    case 'ped_averages':
      return { pageId: 'ped_grades_averages', subTab: 'averages' };
    case 'ped_report_cards':
      return { pageId: 'ped_reports_results', subTab: 'report_cards' };
    case 'ped_results':
      return { pageId: 'ped_reports_results', subTab: 'results' };
    case 'ped_timetable':
      return { pageId: 'ped_timetable' };
    case 'ped_homework':
      return { pageId: 'ped_homework' };
    case 'ped_stats':
      return { pageId: 'analytics_pedagogy', subTab: 'pedagogy' };
    case 'ped_settings':
      return { pageId: 'admin_pedagogy' };
    default:
      return { pageId: 'unified_dashboard' };
  }
}

export function findSectionAndItem(pageId: UnifiedPageId): {
  section: NavSectionConfig;
  item: NavSubItemConfig;
} {
  for (const section of SCHOOL_NAV_SECTIONS) {
    const item = section.items.find((i) => i.id === pageId);
    if (item) return { section, item };
  }
  return {
    section: SCHOOL_NAV_SECTIONS[0],
    item: SCHOOL_NAV_SECTIONS[0].items[0],
  };
}

export function isPageAccessibleForRole(pageId: UnifiedPageId, role: SchoolRole): boolean {
  const { item } = findSectionAndItem(pageId);
  return item.roles.includes(role);
}
