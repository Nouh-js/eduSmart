import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  Info,
  Layers,
  Link2,
  ListChecks,
  Plus,
  Upload,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { onboardingApi } from '../../../services/onboardingApi';
import type { OnboardingStateResponse } from '../../../types/onboarding';
import type { SchoolRole } from '../../../types/saas';
import type {
  AcademicYearItem,
  OverviewResponse,
  SchoolClassItem,
  SchoolNavTarget,
  TeacherItem,
  UnifiedPageId,
} from '../../../types/schoolApp';
import { formatDateShort } from '../../backoffice/BackofficeHelpers';
import {
  HarmonizedStatCard,
  ModuleSectionCard,
  SchoolEmptyState,
} from '../ui/SchoolUiPrimitives';

interface SchoolManagementHubProps {
  schoolRole: SchoolRole;
  overview: OverviewResponse | null;
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  teachers: TeacherItem[];
  onNavigate: (target: SchoolNavTarget) => void;
}

const VALID_ALERT_PAGES = new Set<UnifiedPageId>([
  'school_home',
  'academic_years',
  'classes',
  'students',
  'enrollments',
  'teachers',
  'school_subjects',
  'school_assignments',
  'school_guardians',
  'attendance',
  'ped_subjects',
  'admin_onboarding',
  'admin_import',
  'admin_school',
  'admin_users',
]);

export function SchoolManagementHub({
  schoolRole,
  overview,
  academicYears,
  classes,
  teachers,
  onNavigate,
}: SchoolManagementHubProps) {
  const isStaffAdmin = schoolRole === 'direction' || schoolRole === 'administration';
  const isDirection = schoolRole === 'direction';

  const [onboarding, setOnboarding] = useState<OnboardingStateResponse | null>(null);

  useEffect(() => {
    if (!isStaffAdmin) return;
    let cancelled = false;
    onboardingApi
      .getState()
      .then((res) => {
        if (!cancelled) setOnboarding(res);
      })
      .catch(() => {
        if (!cancelled) setOnboarding(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isStaffAdmin]);

  const activeYear =
    academicYears.find((y) => y.status === 'active') ||
    (overview?.activeAcademicYear
      ? { id: overview.activeAcademicYear.id, name: overview.activeAcademicYear.name, status: overview.activeAcademicYear.status }
      : null);

  const activeClassesCount = classes.filter((c) => c.status === 'active').length;
  const activeTeachersCount =
    overview?.kpis.activeTeachers ?? teachers.filter((t) => t.status === 'active').length;
  const activeStudentsCount = overview?.kpis.activeStudents ?? 0;
  const todayAbsences = overview?.kpis.todayAbsences ?? 0;
  const todayLate = overview?.kpis.todayLate ?? 0;
  const pendingEnrollments = overview?.kpis.pendingEnrollments ?? 0;

  const setupChecks = onboarding
    ? [
        onboarding.counts.academicYears > 0,
        onboarding.counts.classes > 0,
        onboarding.counts.teachers > 0,
        onboarding.counts.subjects > 0,
        (onboarding.counts.assignments ?? 0) > 0,
        onboarding.counts.students > 0,
        (onboarding.counts.enrollments ?? 0) > 0,
        (onboarding.counts.guardians ?? 0) > 0,
      ]
    : [];
  const completedChecks = setupChecks.filter(Boolean).length;
  const setupPct =
    onboarding?.progress.status === 'completed'
      ? 100
      : setupChecks.length > 0
      ? Math.round((completedChecks / setupChecks.length) * 100)
      : 0;

  const alerts = overview?.alerts ?? [];
  const pending = overview?.pendingToFinalize;
  const pendingItems: Array<{ label: string; count: number; pageId: UnifiedPageId }> = pending
    ? (
        [
          { label: 'Inscriptions à confirmer', count: pending.pendingEnrollments, pageId: 'enrollments' },
          { label: 'Classes sans professeur principal', count: pending.classesWithoutHomeroom, pageId: 'classes' },
          { label: 'Enseignants sans classe attribuée', count: pending.teachersWithoutClasses, pageId: 'teachers' },
          { label: 'Élèves sans inscription active', count: pending.studentsWithoutEnrollment, pageId: 'enrollments' },
          { label: 'Matières non affectées', count: pending.subjectsUnassigned, pageId: 'school_assignments' },
        ] satisfies Array<{ label: string; count: number; pageId: UnifiedPageId }>
      ).filter((item) => item.count > 0)
    : [];

  const quickActions: Array<{
    label: string;
    icon: LucideIcon;
    primary?: boolean;
    visible: boolean;
    onClick: () => void;
  }> = [
    {
      label: 'Ajouter un élève',
      icon: Plus,
      primary: true,
      visible: isStaffAdmin,
      onClick: () => onNavigate({ pageId: 'students' }),
    },
    {
      label: 'Ajouter un enseignant',
      icon: Users,
      visible: isStaffAdmin,
      onClick: () => onNavigate({ pageId: 'teachers' }),
    },
    {
      label: 'Créer une classe',
      icon: BookOpen,
      visible: isStaffAdmin,
      onClick: () => onNavigate({ pageId: 'classes' }),
    },
    {
      label: 'Importer Excel',
      icon: Upload,
      visible: isStaffAdmin,
      onClick: () => onNavigate({ pageId: 'admin_import' }),
    },
    {
      label: 'Faire l’appel',
      icon: ClipboardCheck,
      primary: !isStaffAdmin,
      visible: true,
      onClick: () => onNavigate({ pageId: 'attendance' }),
    },
    {
      label: 'Assistant configuration',
      icon: ListChecks,
      visible: isDirection,
      onClick: () => onNavigate({ pageId: 'admin_onboarding' }),
    },
  ];

  const moduleCards: Array<{
    pageId: UnifiedPageId;
    title: string;
    description: string;
    metric: string;
    icon: LucideIcon;
    visible: boolean;
  }> = [
    {
      pageId: 'academic_years',
      title: 'Années scolaires',
      description: 'Créer, activer, clôturer les années académiques, trimestres et semestres.',
      metric: activeYear ? `Active : ${activeYear.name}` : `${academicYears.length} année(s)`,
      icon: CalendarDays,
      visible: isStaffAdmin,
    },
    {
      pageId: 'classes',
      title: 'Niveaux & Classes',
      description: 'Structure des niveaux, capacités d’accueil, professeurs principaux et listes.',
      metric: `${activeClassesCount} classe(s) active(s)`,
      icon: BookOpen,
      visible: true,
    },
    {
      pageId: 'students',
      title: 'Élèves',
      description: 'Dossiers élèves complets, filtres avancés, recherche et export Excel/CSV.',
      metric: `${activeStudentsCount} élève(s) actif(s)`,
      icon: GraduationCap,
      visible: true,
    },
    {
      pageId: 'enrollments',
      title: 'Inscriptions',
      description: 'Parcours guidé d’inscription, réinscriptions annuelles, transferts et frais.',
      metric: `${pendingEnrollments} en attente`,
      icon: FileCheck2,
      visible: isStaffAdmin,
    },
    {
      pageId: 'teachers',
      title: 'Enseignants',
      description: 'Répertoire des professeurs, matières, classes attribuées et accès portail.',
      metric: `${activeTeachersCount} actif(s)`,
      icon: Users,
      visible: isStaffAdmin,
    },
    {
      pageId: 'school_subjects',
      title: 'Matières & Coefficients',
      description: 'Catalogue des disciplines et coefficients par classe protégés après validation.',
      metric: onboarding ? `${onboarding.counts.subjects} matière(s)` : 'Référentiel unique',
      icon: Layers,
      visible: isStaffAdmin,
    },
    {
      pageId: 'school_assignments',
      title: 'Affectations pédagogiques',
      description: 'Vue centralisée des liaisons enseignant, matière, classe et année scolaire.',
      metric: onboarding ? `${onboarding.counts.assignments ?? 0} affectation(s)` : 'Suivi annuel',
      icon: Link2,
      visible: isStaffAdmin,
    },
    {
      pageId: 'school_guardians',
      title: 'Responsables légaux',
      description: 'Annuaire dédupliqué des parents et tuteurs avec rattachement multi-enfants.',
      metric: onboarding ? `${onboarding.counts.guardians ?? 0} profil(s)` : 'Fiches familles',
      icon: UserCheck,
      visible: isStaffAdmin,
    },
    {
      pageId: 'attendance',
      title: 'Absences & Retards',
      description: 'Appel quotidien par classe, justificatifs parents et historique horodaté.',
      metric: `${todayAbsences} absence(s) aujourd’hui`,
      icon: ClipboardCheck,
      visible: true,
    },
  ];

  const handleAlertClick = (targetPage: string) => {
    if (VALID_ALERT_PAGES.has(targetPage as UnifiedPageId)) {
      onNavigate({ pageId: targetPage as UnifiedPageId });
    }
  };

  return (
    <div className="space-y-6">
      {/* Barre d'actions rapides */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-sm font-display font-bold text-[#0F172A]">
            Pilotage de la gestion scolaire
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {activeYear
              ? `Année active : ${activeYear.name} — données synchronisées en temps réel.`
              : 'Aucune année scolaire active. Lancez la configuration initiale ou créez une année.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {quickActions
            .filter((a) => a.visible)
            .map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    action.primary
                      ? 'bg-[#2563EB] text-white hover:bg-blue-700'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-[#0F172A]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{action.label}</span>
                </button>
              );
            })}
        </div>
      </section>

      {/* Progression de configuration initiale (données réelles) */}
      {isStaffAdmin && onboarding && setupPct < 100 && (
        <section className="rounded-xl border border-slate-200 bg-white px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-semibold text-[#0F172A]">
                Avancement de la configuration scolaire ({completedChecks}/{setupChecks.length} étapes remplies)
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#2563EB]">{setupPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-[#2563EB] transition-all duration-300"
                style={{ width: `${setupPct}%` }}
              />
            </div>
            <p className="text-[11px] text-[#64748B]">
              Complétez les années, classes, enseignants, matières, affectations, élèves et responsables depuis l’assistant guidé.
            </p>
          </div>
          {isDirection && (
            <button
              type="button"
              onClick={() => onNavigate({ pageId: 'admin_onboarding' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{onboarding.progress.status === 'not_started' ? 'Démarrer la configuration' : 'Reprendre l’assistant'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </section>
      )}

      {/* 6 KPI réels */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <HarmonizedStatCard
          label="Élèves actifs"
          value={activeStudentsCount}
          detail="Effectif actif"
          icon={GraduationCap}
          tone="accent"
          onClick={() => onNavigate({ pageId: 'students' })}
        />
        <HarmonizedStatCard
          label="Enseignants actifs"
          value={activeTeachersCount}
          detail="Corps professoral"
          icon={Users}
          tone="accent"
          onClick={() => onNavigate({ pageId: isStaffAdmin ? 'teachers' : 'classes' })}
        />
        <HarmonizedStatCard
          label="Classes actives"
          value={activeClassesCount}
          detail={activeYear ? activeYear.name : 'À configurer'}
          icon={BookOpen}
          tone="default"
          onClick={() => onNavigate({ pageId: 'classes' })}
        />
        <HarmonizedStatCard
          label="Absences du jour"
          value={todayAbsences}
          detail={`${todayLate} retard(s)`}
          icon={ClipboardCheck}
          tone={todayAbsences > 0 ? 'warning' : 'positive'}
          onClick={() => onNavigate({ pageId: 'attendance' })}
        />
        <HarmonizedStatCard
          label="Inscriptions en attente"
          value={pendingEnrollments}
          detail="À confirmer"
          icon={FileCheck2}
          tone={pendingEnrollments > 0 ? 'warning' : 'default'}
          onClick={() => onNavigate({ pageId: isStaffAdmin ? 'enrollments' : 'students' })}
        />
        <HarmonizedStatCard
          label="Année active"
          value={activeYear ? activeYear.name : 'Aucune'}
          detail={`${academicYears.length} année(s) au total`}
          icon={CalendarDays}
          tone={activeYear ? 'positive' : 'danger'}
          onClick={() => onNavigate({ pageId: isStaffAdmin ? 'academic_years' : 'school_home' })}
        />
      </section>

      {/* Alertes & Éléments à finaliser + Activité récente */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <ModuleSectionCard
            title="Alertes et points d’attention"
            subtitle="Indicateurs calculés à partir de vos dossiers réels"
          >
            {alerts.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                <span>Aucune alerte bloquante détectée sur votre périmètre scolaire.</span>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 -my-2">
                {alerts.map((alert) => {
                  const Icon =
                    alert.severity === 'danger'
                      ? AlertCircle
                      : alert.severity === 'warning'
                      ? AlertTriangle
                      : Info;
                  const iconColor =
                    alert.severity === 'danger'
                      ? 'text-[#DC2626]'
                      : alert.severity === 'warning'
                      ? 'text-[#F59E0B]'
                      : 'text-[#2563EB]';
                  return (
                    <li key={alert.id} className="py-3">
                      <button
                        type="button"
                        onClick={() => handleAlertClick(alert.targetPage)}
                        className="flex w-full items-start justify-between gap-3 text-left group cursor-pointer"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#0F172A] group-hover:text-[#2563EB] transition-colors">
                              {alert.title}
                            </p>
                            <p className="text-[11px] text-[#64748B] mt-0.5 leading-relaxed">
                              {alert.detail}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#2563EB] shrink-0 mt-1" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {isStaffAdmin && pendingItems.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                  Éléments à finaliser
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {pendingItems.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => onNavigate({ pageId: item.pageId })}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs hover:border-[#2563EB]/40 cursor-pointer"
                    >
                      <span className="text-slate-700 truncate">{item.label}</span>
                      <span className="font-mono font-semibold tabular-nums text-[#0F172A] shrink-0">
                        {item.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </ModuleSectionCard>
        </div>

        <ModuleSectionCard
          title="Activité récente"
          subtitle="Dernières opérations enregistrées"
        >
          {!overview || overview.recentActivities.length === 0 ? (
            <SchoolEmptyState
              icon={ClipboardCheck}
              title="Aucune activité récente"
              description="Les créations, modifications et appels apparaîtront ici automatiquement."
            />
          ) : (
            <ul className="divide-y divide-slate-100 -my-2 max-h-80 overflow-y-auto pr-1">
              {overview.recentActivities.slice(0, 8).map((act) => (
                <li key={act.id} className="py-2.5 space-y-0.5">
                  <p className="text-xs text-[#0F172A] leading-snug">{act.summary}</p>
                  <p className="text-[11px] text-[#64748B] truncate">
                    {act.actor_email} · {formatDateShort(act.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </ModuleSectionCard>
      </section>

      {/* Grille des 9 modules de Gestion scolaire */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Sous-modules de gestion scolaire
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {moduleCards
            .filter((card) => card.visible)
            .map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.pageId}
                  type="button"
                  onClick={() => onNavigate({ pageId: card.pageId })}
                  className="rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-[#2563EB]/45 transition-colors flex flex-col justify-between gap-4 cursor-pointer"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-slate-200 flex items-center justify-center text-[#2563EB]">
                        <Icon className="w-4 h-4" />
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400" />
                    </div>
                    <h4 className="text-sm font-display font-bold text-[#0F172A]">{card.title}</h4>
                    <p className="text-xs text-[#64748B] leading-relaxed">{card.description}</p>
                  </div>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 border-t border-slate-100 pt-3">
                    {card.metric}
                  </p>
                </button>
              );
            })}
        </div>
      </section>
    </div>
  );
}
