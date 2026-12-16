import {
  ArrowRight,
  Bell,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Megaphone,
  MessageSquare,
  NotebookPen,
  TrendingUp,
} from 'lucide-react';
import type { ParentDashboardResponse, ParentPortalPageId } from '../../types/portal';

interface ParentDashboardViewProps {
  data: ParentDashboardResponse | null;
  loading: boolean;
  onNavigate: (pageId: ParentPortalPageId) => void;
}

export function ParentDashboardView({
  data,
  loading,
  onNavigate,
}: ParentDashboardViewProps) {
  if (loading && !data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement du tableau de bord parent...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Sélectionnez un enfant pour consulter son suivi scolaire.
      </div>
    );
  }

  const currency = data.school.currency || 'MAD';
  const kpis = [
    {
      label: 'Moyenne générale',
      value:
        data.kpis.generalAverage !== null
          ? `${data.kpis.generalAverage} / ${data.kpis.defaultScale}`
          : '—',
      detail: `${data.kpis.publishedGradesCount} note(s) publiée(s) · ${data.kpis.validatedReportCardsCount} bulletin(s)`,
      icon: TrendingUp,
      onClick: () => onNavigate('parent_averages'),
    },
    {
      label: 'Absences & Retards',
      value: `${data.kpis.absencesCount + data.kpis.latesCount}`,
      detail: `${data.kpis.unjustifiedCount} non justifiée(s) · ${data.kpis.pendingJustificationsCount} justificatif(s) en attente`,
      icon: ClipboardCheck,
      onClick: () => onNavigate('parent_attendance'),
    },
    {
      label: 'Devoirs à venir',
      value: data.kpis.upcomingHomeworkCount,
      detail: `${data.todaySessions.length} cours prévu(s) aujourd’hui`,
      icon: NotebookPen,
      onClick: () => onNavigate('parent_homework_planning'),
    },
    {
      label: 'Solde scolarité restant',
      value: `${data.kpis.remainingTuitionAmount.toLocaleString('fr-FR')} ${currency}`,
      detail: `${data.kpis.openChargesCount} échéance(s) ouverte(s)`,
      icon: CreditCard,
      onClick: () => onNavigate('parent_finance'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Bandeau Enfant Actif */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-display font-bold text-slate-900">
              {data.child.first_name} {data.child.last_name}
            </h2>
            <span className="font-mono text-xs text-slate-500">{data.child.student_code}</span>
          </div>
          <p className="text-xs text-slate-600">
            {data.child.enrollment
              ? `Classe : ${data.child.enrollment.class_name} (${data.child.enrollment.class_level}) · Année ${data.child.enrollment.academic_year_name}`
              : 'Aucune inscription active enregistrée'}
            {data.child.enrollment?.homeroom_teacher_name
              ? ` · Prof. principal : ${data.child.enrollment.homeroom_teacher_name}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('parent_report_cards')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Bulletins PDF</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('parent_attendance')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Justifier une absence</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('parent_messages')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Contacter l’école</span>
          </button>
        </div>
      </section>

      {/* KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.onClick}
              className="text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-[#2563EB]/40 transition-colors cursor-pointer space-y-2.5"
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Dernières notes publiées */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#2563EB]" />
              <span>Dernières notes publiées</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('parent_grades')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <span>Toutes les notes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.latestGrades.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Aucune note publiée pour cet élève pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.latestGrades.map((g) => (
                <div key={g.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {g.subject_name} — {g.assessment_title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {g.term_name} · <span className="font-mono">{g.assessment_date}</span>
                    </p>
                  </div>
                  <span className="font-mono font-bold text-[#2563EB] shrink-0 tabular-nums">
                    {g.status_flag === 'graded' && g.score !== null
                      ? `${g.score} / ${g.max_scale}`
                      : g.status_flag === 'absent'
                      ? 'Absent'
                      : g.status_flag === 'exempt'
                      ? 'Dispensé'
                      : 'Non évalué'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Emploi du temps du jour */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#2563EB]" />
              <span>Cours du jour</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('parent_homework_planning')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <span>Semaine & Devoirs</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.todaySessions.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Aucun cours publié pour aujourd’hui.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.todaySessions.map((s) => (
                <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{s.subject_name}</p>
                    <p className="text-[11px] text-slate-500">
                      {s.teacher_name || 'Enseignant'}
                      {s.room ? ` · Salle ${s.room}` : ''}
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

        {/* Devoirs à rendre */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <NotebookPen className="w-4 h-4 text-[#2563EB]" />
              <span>Devoirs à faire</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('parent_homework_planning')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              Tout voir
            </button>
          </div>
          {data.upcomingHomework.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Aucun devoir à venir publié pour sa classe.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.upcomingHomework.map((hw) => (
                <div key={hw.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{hw.title}</p>
                    <p className="text-[11px] text-slate-500">{hw.subject_name}</p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-700 shrink-0 tabular-nums">
                    Pour le {hw.due_date}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Dernières annonces & vie scolaire */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#2563EB]" />
              <span>Annonces de l’établissement</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('parent_announcements')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Toutes</span>
            </button>
          </div>
          {data.announcements.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              Aucune annonce publiée récemment.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.announcements.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onNavigate('parent_announcements')}
                  className="w-full text-left px-5 py-3 hover:bg-slate-50 cursor-pointer space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900 truncate">{a.title}</p>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {a.published_at ? a.published_at.slice(0, 10) : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-2">{a.content}</p>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
