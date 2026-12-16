import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  ClipboardEdit,
  FileSpreadsheet,
  Megaphone,
  MessageSquare,
  NotebookPen,
  Users,
} from 'lucide-react';
import type { TeacherDashboardResponse, TeacherPortalPageId } from '../../types/portal';

interface TeacherDashboardViewProps {
  data: TeacherDashboardResponse | null;
  loading: boolean;
  onNavigate: (pageId: TeacherPortalPageId, classId?: string, assessmentId?: string) => void;
}

export function TeacherDashboardView({
  data,
  loading,
  onNavigate,
}: TeacherDashboardViewProps) {
  if (loading && !data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement de votre tableau de bord enseignant...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Données enseignant indisponibles pour le moment.
      </div>
    );
  }

  const kpis = [
    {
      label: 'Mes classes actives',
      value: data.kpis.classesCount,
      detail: `${data.kpis.studentsCount} élève(s) suivi(s)`,
      icon: BookOpen,
      onClick: () => onNavigate('teacher_classes'),
    },
    {
      label: 'Séances aujourd’hui',
      value: data.kpis.todaySessionsCount,
      detail: `${data.kpis.weeklySessionsCount} créneau(x) cette semaine`,
      icon: CalendarClock,
      onClick: () => onNavigate('teacher_timetable'),
    },
    {
      label: 'Notes à compléter',
      value: data.kpis.pendingGradesAssessmentsCount,
      detail: `${data.kpis.publishedHomeworkCount} devoir(s) publié(s)`,
      icon: FileSpreadsheet,
      onClick: () => onNavigate('teacher_grades'),
    },
    {
      label: 'Messages & Alertes',
      value: data.kpis.unreadMessagesCount + data.kpis.unreadNotificationsCount,
      detail: `${data.kpis.unreadMessagesCount} message(s) · ${data.kpis.unreadNotificationsCount} notification(s)`,
      icon: MessageSquare,
      onClick: () => onNavigate('teacher_messages'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.onClick}
              className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#2563EB]/40 transition-colors cursor-pointer space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <Icon className="w-4 h-4 text-[#2563EB]" />
              </div>
              <p className="text-2xl font-display font-bold text-slate-900 font-mono tabular-nums">
                {kpi.value}
              </p>
              <p className="text-[11px] text-slate-500 truncate">{kpi.detail}</p>
            </button>
          );
        })}
      </section>

      {/* Raccourcis rapides */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          <p className="font-display font-bold text-slate-900">Actions pédagogiques rapides</p>
          <p className="text-slate-500">Accès direct aux opérations quotidiennes de vos classes</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('teacher_attendance')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Faire l’appel</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('teacher_grades')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Saisir des notes</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('teacher_homework')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <NotebookPen className="w-3.5 h-3.5" />
            <span>Publier un devoir</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('teacher_assessments')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <ClipboardEdit className="w-3.5 h-3.5" />
            <span>Créer une évaluation</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Séances du jour */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#2563EB]" />
              <span>Cours prévus aujourd’hui</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('teacher_timetable')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <span>Planning complet</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.todaySessions.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Aucun cours planifié aujourd’hui dans votre emploi du temps.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.todaySessions.map((s) => (
                <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {s.subject_name} · {s.class_name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {s.room ? `Salle ${s.room}` : 'Salle non précisée'}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-[#2563EB] tabular-nums">
                    {s.start_time} – {s.end_time}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Mes classes affectées */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-[#2563EB]" />
              <span>Mes classes affectées ({data.classes.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('teacher_classes')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <span>Voir les listes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.classes.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Aucune classe active ne vous est actuellement affectée.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.classes.slice(0, 6).map((c) => (
                <div key={c.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {c.name} <span className="text-slate-500 font-normal">· {c.level}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {c.subjects.length > 0
                        ? c.subjects.map((sub) => sub.name).join(', ')
                        : c.is_homeroom
                        ? 'Professeur principal'
                        : 'Intervenant'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {c.enrolled_count} élève(s)
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {c.today_absences_count} abs. jour
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Évaluations récentes & à compléter */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <ClipboardEdit className="w-4 h-4 text-[#2563EB]" />
              <span>Évaluations & Saisie des notes</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('teacher_assessments')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              Gérer
            </button>
          </div>
          {data.upcomingAssessments.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Aucune évaluation enregistrée sur vos classes.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.upcomingAssessments.slice(0, 5).map((a) => (
                <div key={a.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{a.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {a.class_name} · {a.subject_name} ·{' '}
                      <span className="font-mono">{a.assessment_date}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('teacher_grades', undefined, a.id)}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer shrink-0 font-mono tabular-nums"
                  >
                    {a.entered_count}/{a.expected_count} notes
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Devoirs & Annonces */}
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <NotebookPen className="w-4 h-4 text-[#2563EB]" />
                <span>Devoirs récents</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('teacher_homework')}
                className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
              >
                Tout voir
              </button>
            </div>
            {data.recentHomework.length === 0 ? (
              <p className="p-5 text-xs text-slate-500 text-center">Aucun devoir publié.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {data.recentHomework.slice(0, 4).map((hw) => (
                  <div key={hw.id} className="px-5 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{hw.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {hw.class_name} · {hw.subject_name}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-600 shrink-0 tabular-nums">
                      Pour le {hw.due_date}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#2563EB]" />
                <span>Annonces de l’établissement</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('teacher_announcements')}
                className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Consulter</span>
              </button>
            </div>
            {data.announcements.length === 0 ? (
              <p className="p-5 text-xs text-slate-500 text-center">Aucune annonce récente.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {data.announcements.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onNavigate('teacher_announcements')}
                    className="w-full text-left px-5 py-3 hover:bg-slate-50 cursor-pointer flex items-center justify-between gap-3"
                  >
                    <span className="font-medium text-slate-900 truncate">{a.title}</span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {a.published_at ? a.published_at.slice(0, 10) : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
