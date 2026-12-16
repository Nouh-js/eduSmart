import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarPlus,
  ClipboardCheck,
  ClipboardEdit,
  CreditCard,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Plus,
  Sparkles,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type { SchoolRole } from '../../../types/saas';
import type { PedagogicalStatsResponse } from '../../../types/pedagogy';
import type { OverviewResponse, SchoolNavTarget } from '../../../types/schoolApp';
import { HarmonizedStatCard } from '../ui/SchoolUiPrimitives';

interface UnifiedOverviewViewProps {
  overview: OverviewResponse | null;
  pedagogyStats: PedagogicalStatsResponse | null;
  scheduledAssessmentsCount: number;
  loading: boolean;
  schoolRole: SchoolRole;
  currency: string;
  onboardingStatus?: 'not_started' | 'in_progress' | 'completed';
  onNavigate: (target: SchoolNavTarget) => void;
}

export function UnifiedOverviewView({
  overview,
  pedagogyStats,
  scheduledAssessmentsCount,
  loading,
  schoolRole,
  currency,
  onboardingStatus,
  onNavigate,
}: UnifiedOverviewViewProps) {
  if (loading || !overview) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-xs text-slate-500">
        Calcul des indicateurs unifiés de l’établissement...
      </div>
    );
  }

  const { kpis, activeAcademicYear, classDistribution, attendanceTrend, recentActivities } =
    overview;
  const pedKpis = pedagogyStats?.kpis;
  const isStaffAdmin = schoolRole === 'direction' || schoolRole === 'administration';

  const hasAnySetup =
    Boolean(activeAcademicYear) || kpis.activeClasses > 0 || kpis.activeStudents > 0;

  return (
    <div className="space-y-6">
      {/* Bannière de reprise de configuration initiale (Direction) */}
      {schoolRole === 'direction' && onboardingStatus && onboardingStatus !== 'completed' && (
        <section className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#1D4ED8] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {onboardingStatus === 'in_progress'
                  ? 'Configuration initiale en cours'
                  : 'Assistant de configuration initiale disponible'}
              </span>
            </p>
            <p className="text-xs text-slate-700 leading-relaxed">
              Reprenez l’assistant en 9 étapes pour configurer votre établissement, vos classes et
              importer vos listes Excel/CSV sans ressaisie.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate({ pageId: 'admin_import', subTab: 'import' })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importer Excel / CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ pageId: 'admin_onboarding', subTab: 'onboarding' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
            >
              <span>
                {onboardingStatus === 'in_progress'
                  ? 'Reprendre la configuration'
                  : 'Lancer la configuration'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* État vide utile au démarrage */}
      {!hasAnySetup && (
        <section className="rounded-2xl border border-blue-200 bg-white p-6 sm:p-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#2563EB]">
                Démarrage de votre établissement
              </p>
              <h2 className="text-xl font-display font-bold text-slate-900">
                Aucune donnée scolaire enregistrée pour le moment
              </h2>
              <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                Tous les indicateurs scolaires, pédagogiques et financiers sont calculés en temps
                réel depuis votre base établissement. Configurez votre année scolaire, puis créez
                vos classes, élèves et matières.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isStaffAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate({ pageId: 'admin_import', subTab: 'import' })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Importer Excel / CSV</span>
                </button>
              )}
              {schoolRole === 'direction' && (
                <button
                  type="button"
                  onClick={() => onNavigate({ pageId: 'academic_years' })}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Configurer l’année scolaire</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 6 Raccourcis d'actions rapides unifiés */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {isStaffAdmin && (
          <button
            type="button"
            onClick={() => onNavigate({ pageId: 'students' })}
            className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-xs font-semibold text-slate-900">Ajouter un élève</p>
              <p className="text-[11px] text-slate-500">Fiche élève & responsables</p>
            </div>
            <UserPlus className="w-4 h-4 text-[#2563EB] shrink-0" />
          </button>
        )}

        {isStaffAdmin && (
          <button
            type="button"
            onClick={() => onNavigate({ pageId: 'classes' })}
            className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-xs font-semibold text-slate-900">Créer une classe</p>
              <p className="text-[11px] text-slate-500">Niveau, capacité & prof. principal</p>
            </div>
            <Plus className="w-4 h-4 text-[#2563EB] shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate({ pageId: 'attendance' })}
          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
        >
          <div>
            <p className="text-xs font-semibold text-slate-900">Saisir une absence</p>
            <p className="text-[11px] text-slate-500">Feuille d’appel par classe</p>
          </div>
          <ClipboardCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
        </button>

        {isStaffAdmin && (
          <button
            type="button"
            onClick={() => onNavigate({ pageId: 'finance_payments', subTab: 'payments' })}
            className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-xs font-semibold text-slate-900">Enregistrer un paiement</p>
              <p className="text-[11px] text-slate-500">Encaissement & reçu numéroté</p>
            </div>
            <CreditCard className="w-4 h-4 text-[#2563EB] shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate({ pageId: 'ped_assessments' })}
          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
        >
          <div>
            <p className="text-xs font-semibold text-slate-900">Créer une évaluation</p>
            <p className="text-[11px] text-slate-500">Contrôles & examens officiels</p>
          </div>
          <ClipboardEdit className="w-4 h-4 text-[#2563EB] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate({ pageId: 'ped_grades_averages', subTab: 'grades' })}
          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
        >
          <div>
            <p className="text-xs font-semibold text-slate-900">Saisir des notes</p>
            <p className="text-[11px] text-slate-500">Grille par évaluation & calcul</p>
          </div>
          <FileSpreadsheet className="w-4 h-4 text-[#2563EB] shrink-0" />
        </button>
      </section>

      {/* KPIs Unifiés (Vie scolaire + Pédagogie + Finances) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <HarmonizedStatCard
          label="Total élèves"
          value={kpis.activeStudents}
          detail={
            isStaffAdmin
              ? `${kpis.pendingEnrollments} inscription(s) en attente`
              : 'Élèves actifs suivis'
          }
          icon={GraduationCap}
          tone="accent"
          onClick={() => onNavigate({ pageId: 'students' })}
        />

        <HarmonizedStatCard
          label="Enseignants actifs"
          value={kpis.activeTeachers}
          detail={`${pedKpis?.totalSubjects ?? 0} matière(s) actives`}
          icon={Users}
          tone="accent"
          onClick={() => onNavigate({ pageId: isStaffAdmin ? 'teachers' : 'ped_subjects' })}
        />

        <HarmonizedStatCard
          label="Classes actives"
          value={kpis.activeClasses}
          detail={
            activeAcademicYear
              ? `Année : ${activeAcademicYear.name}`
              : 'Aucune année active'
          }
          icon={BookOpen}
          tone="accent"
          onClick={() => onNavigate({ pageId: 'classes' })}
        />

        <HarmonizedStatCard
          label="Absences du jour"
          value={kpis.todayAbsences}
          detail={`${kpis.todayLate} retard(s) signalé(s)`}
          icon={ClipboardCheck}
          tone={kpis.todayAbsences > 0 ? 'warning' : 'positive'}
          onClick={() => onNavigate({ pageId: 'attendance' })}
        />

        {isStaffAdmin && (
          <HarmonizedStatCard
            label="Paiements en attente"
            value={`${kpis.unpaidBalance.toLocaleString('fr-FR')} ${currency}`}
            detail={`${kpis.overdueChargesCount} échéance(s) échue(s) · ${kpis.totalCollected.toLocaleString('fr-FR')} ${currency} reçus`}
            icon={CreditCard}
            tone={kpis.unpaidBalance > 0 ? 'danger' : 'positive'}
            onClick={() => onNavigate({ pageId: 'finance_unpaid', subTab: 'unpaid' })}
          />
        )}

        <HarmonizedStatCard
          label="Évaluations programmées"
          value={scheduledAssessmentsCount}
          detail={`${pedKpis?.totalAssessments ?? 0} évaluation(s) au total`}
          icon={ClipboardEdit}
          tone="accent"
          onClick={() => onNavigate({ pageId: 'ped_assessments' })}
        />

        <HarmonizedStatCard
          label="Notes en attente"
          value={pedKpis?.pendingGradesCount ?? 0}
          detail="Notes élèves à compléter"
          icon={FileSpreadsheet}
          tone={(pedKpis?.pendingGradesCount ?? 0) > 0 ? 'warning' : 'positive'}
          onClick={() => onNavigate({ pageId: 'ped_grades_averages', subTab: 'grades' })}
        />

        <HarmonizedStatCard
          label="Bulletins en cours"
          value={pedKpis?.pendingReportCardsCount ?? 0}
          detail="Brouillons à valider Direction"
          icon={FileText}
          tone={(pedKpis?.pendingReportCardsCount ?? 0) > 0 ? 'warning' : 'positive'}
          onClick={() => onNavigate({ pageId: 'ped_reports_results', subTab: 'validation' })}
        />
      </section>

      {/* Graphiques analytiques calculés depuis SQLite */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Effectifs des classes
            </h2>
            <button
              type="button"
              onClick={() => onNavigate({ pageId: 'classes' })}
              className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Classes</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {classDistribution.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune classe active sur l’année sélectionnée.
            </p>
          ) : (
            <div className="space-y-3">
              {classDistribution.slice(0, 6).map((cls) => {
                const pct =
                  cls.capacity > 0
                    ? Math.min(100, Math.round((cls.enrolled / cls.capacity) * 100))
                    : 0;
                return (
                  <div key={cls.classId} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">
                        {cls.className}{' '}
                        <span className="text-[11px] text-slate-400 font-normal">
                          · {cls.level}
                        </span>
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {cls.enrolled}/{cls.capacity}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          pct >= 95 ? 'bg-amber-500' : 'bg-[#2563EB]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Moyennes par classe
            </h2>
            <button
              type="button"
              onClick={() => onNavigate({ pageId: 'ped_grades_averages', subTab: 'averages' })}
              className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Moyennes</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {!pedagogyStats || pedagogyStats.classAverages.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune moyenne calculée sur l’année sélectionnée.
            </p>
          ) : (
            <div className="space-y-3">
              {pedagogyStats.classAverages.slice(0, 6).map((c) => (
                <div key={c.class_id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">{c.class_name}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {c.avg_score}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${Math.min(100, (c.avg_score / 20) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Derniers appels
            </h2>
            <button
              type="button"
              onClick={() => onNavigate({ pageId: 'attendance' })}
              className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Appel</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {attendanceTrend.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucun appel enregistré pour le moment.
            </p>
          ) : (
            <div className="space-y-3">
              {attendanceTrend.map((day) => {
                const total = day.present_count + day.absent_count + day.late_count;
                const presentPct = total > 0 ? Math.round((day.present_count / total) * 100) : 0;
                const latePct = total > 0 ? Math.round((day.late_count / total) * 100) : 0;
                const absentPct = Math.max(0, 100 - presentPct - latePct);
                return (
                  <div key={day.date} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between font-mono text-[11px] text-slate-600">
                      <span>{day.date}</span>
                      <span className="tabular-nums">
                        {day.present_count} P · {day.late_count} R · {day.absent_count} A
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                      <div className="bg-emerald-500 h-full" style={{ width: `${presentPct}%` }} />
                      <div className="bg-amber-400 h-full" style={{ width: `${latePct}%` }} />
                      <div className="bg-red-500 h-full" style={{ width: `${absentPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Activités récentes unifiées */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#2563EB]" />
            <span>Journal d’activités récentes (Scolaire & Pédagogique)</span>
          </h2>
          <button
            type="button"
            onClick={() => onNavigate({ pageId: 'analytics_general', subTab: 'general' })}
            className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Rapports & Analyses</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {recentActivities.length === 0 && (!pedagogyStats || pedagogyStats.recentAudit.length === 0) ? (
          <p className="text-xs text-slate-500">Aucune action enregistrée dans le journal.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {[
              ...recentActivities.map((a) => ({
                id: `sch-${a.id}`,
                summary: a.summary,
                actor: `${a.actor_email} · ${a.actor_role}`,
                createdAt: a.created_at,
                domain: 'Vie scolaire',
              })),
              ...(pedagogyStats?.recentAudit || []).map((a) => ({
                id: `ped-${a.id}`,
                summary: a.summary,
                actor: `${a.actor_email} · ${a.actor_role}`,
                createdAt: a.created_at,
                domain: 'Pédagogie',
              })),
            ]
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
              .slice(0, 8)
              .map((act) => (
                <div
                  key={act.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                >
                  <div>
                    <p className="font-medium text-slate-900">{act.summary}</p>
                    <p className="text-[11px] text-slate-500">
                      {act.domain} · {act.actor}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                    {new Date(act.createdAt).toLocaleString('fr-FR', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
          </div>
        )}
      </section>
    </div>
  );
}
