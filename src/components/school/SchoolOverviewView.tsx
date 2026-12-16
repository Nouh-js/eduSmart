import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarPlus,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  Plus,
  UserPlus,
  Users,
} from 'lucide-react';
import type { SchoolRole } from '../../types/saas';
import type { OverviewResponse, SchoolTabId } from '../../types/schoolApp';

interface SchoolOverviewViewProps {
  overview: OverviewResponse | null;
  loading: boolean;
  schoolRole: SchoolRole;
  currency: string;
  onNavigateTab: (tab: SchoolTabId) => void;
}

export function SchoolOverviewView({
  overview,
  loading,
  schoolRole,
  currency,
  onNavigateTab,
}: SchoolOverviewViewProps) {
  if (loading || !overview) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-xs text-slate-500">
        Calcul des indicateurs de l’établissement...
      </div>
    );
  }

  const { kpis, activeAcademicYear, classDistribution, attendanceTrend, recentActivities } = overview;
  const isStaffFinanceVisible = schoolRole === 'direction' || schoolRole === 'administration';

  const hasAnySetup =
    Boolean(activeAcademicYear) || kpis.activeClasses > 0 || kpis.activeStudents > 0;

  return (
    <div className="space-y-6">
      {/* État vide utile lors du premier démarrage */}
      {!hasAnySetup && (
        <section className="rounded-2xl border border-blue-200 bg-white p-6 sm:p-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#2563EB]">Démarrage de votre établissement</p>
              <h2 className="text-xl font-display font-bold text-slate-900">
                Aucune donnée scolaire enregistrée pour le moment
              </h2>
              <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                Les indicateurs de ce tableau de bord sont calculés en temps réel à partir de votre
                base établissement. Commencez par créer et activer votre année scolaire, puis ajoutez
                vos classes et vos élèves.
              </p>
            </div>
            {schoolRole === 'direction' && (
              <button
                type="button"
                onClick={() => onNavigateTab('academic_years')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl shrink-0 cursor-pointer"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Configurer l’année scolaire</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Raccourcis d'action rapide */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {isStaffFinanceVisible && (
          <button
            type="button"
            onClick={() => onNavigateTab('students')}
            className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-xs font-semibold text-slate-900">Ajouter un élève</p>
              <p className="text-[11px] text-slate-500">Fiche & responsables</p>
            </div>
            <UserPlus className="w-4 h-4 text-[#2563EB] shrink-0" />
          </button>
        )}

        {isStaffFinanceVisible && (
          <button
            type="button"
            onClick={() => onNavigateTab('classes')}
            className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-xs font-semibold text-slate-900">Créer une classe</p>
              <p className="text-[11px] text-slate-500">Niveau & capacité</p>
            </div>
            <Plus className="w-4 h-4 text-[#2563EB] shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigateTab('attendance')}
          className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
        >
          <div>
            <p className="text-xs font-semibold text-slate-900">Saisir une absence</p>
            <p className="text-[11px] text-slate-500">Appel par classe</p>
          </div>
          <ClipboardCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
        </button>

        {isStaffFinanceVisible && (
          <button
            type="button"
            onClick={() => onNavigateTab('tuition')}
            className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-xs font-semibold text-slate-900">Enregistrer paiement</p>
              <p className="text-[11px] text-slate-500">Scolarité & reçu</p>
            </div>
            <CreditCard className="w-4 h-4 text-[#2563EB] shrink-0" />
          </button>
        )}
      </section>

      {/* KPIs réels calculés depuis SQLite */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Élèves actifs</span>
            <GraduationCap className="w-4 h-4 text-[#2563EB]" />
          </div>
          <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">
            {kpis.activeStudents}
          </p>
          <p className="text-[11px] text-slate-500">
            {isStaffFinanceVisible
              ? `${kpis.pendingEnrollments} inscription(s) en attente`
              : 'Périmètre de vos classes'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Classes & Enseignants</span>
            <BookOpen className="w-4 h-4 text-[#2563EB]" />
          </div>
          <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">
            {kpis.activeClasses}{' '}
            <span className="text-sm font-normal text-slate-500">
              classe(s) · {kpis.activeTeachers} enseignant(s)
            </span>
          </p>
          <p className="text-[11px] text-slate-500">
            {activeAcademicYear
              ? `Année : ${activeAcademicYear.name}`
              : 'Aucune année scolaire active'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Absences du jour</span>
            <Users className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">
            {kpis.todayAbsences}{' '}
            <span className="text-sm font-normal text-slate-500">
              absence(s) · {kpis.todayLate} retard(s)
            </span>
          </p>
          <p className="text-[11px] text-slate-500">Saisie du jour en temps réel</p>
        </div>

        {isStaffFinanceVisible && (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Paiements scolarité reçus</span>
                <CreditCard className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-2xl font-display font-bold text-slate-900 font-mono tabular-nums">
                {kpis.totalCollected.toLocaleString('fr-FR')} {currency}
              </p>
              <p className="text-[11px] text-slate-500">Encaissements enregistrés</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Échéances impayées</span>
                <CreditCard className="w-4 h-4 text-red-600" />
              </div>
              <p className="text-2xl font-display font-bold text-slate-900 font-mono tabular-nums">
                {kpis.unpaidBalance.toLocaleString('fr-FR')} {currency}
              </p>
              <p className="text-[11px] text-slate-500">
                {kpis.overdueChargesCount} échéance(s) échue(s)
              </p>
            </div>
          </>
        )}
      </section>

      {/* Graphiques analytiques calculés depuis la base */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Taux de remplissage des classes
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('classes')}
              className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Voir classes</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {classDistribution.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucune classe active créée sur l’année sélectionnée.
            </p>
          ) : (
            <div className="space-y-3">
              {classDistribution.slice(0, 8).map((cls) => {
                const pct = cls.capacity > 0 ? Math.min(100, Math.round((cls.enrolled / cls.capacity) * 100)) : 0;
                return (
                  <div key={cls.classId} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">
                        {cls.className}{' '}
                        <span className="text-[11px] text-slate-400 font-normal">· {cls.level}</span>
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {cls.enrolled}/{cls.capacity} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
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
              Suivi des présences (derniers appels)
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('attendance')}
              className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Ouvrir l’appel</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {attendanceTrend.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Aucun appel de présence enregistré pour le moment.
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
                      <span>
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

      {/* Dernières activités tracées */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#2563EB]" />
          <span>Activités récentes de l’établissement</span>
        </h2>

        {recentActivities.length === 0 ? (
          <p className="text-xs text-slate-500">Aucune action enregistrée dans le journal.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {recentActivities.map((act) => (
              <div key={act.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <p className="font-medium text-slate-900">{act.summary}</p>
                  <p className="text-[11px] text-slate-500">
                    {act.actor_email} · {act.actor_role}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-slate-400 shrink-0">
                  {new Date(act.created_at).toLocaleString('fr-FR', {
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
