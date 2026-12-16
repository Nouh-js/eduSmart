import { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Check,
  CreditCard,
  LayoutDashboard,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';

type PreviewTab =
  | 'dashboard'
  | 'eleves'
  | 'statistiques'
  | 'paiements'
  | 'ia'
  | 'notifications';

interface CohortRow {
  id: string;
  name: string;
  cycle: 'secondaire' | 'superieur';
  learnersCount: number;
  attendanceRate: string;
  tuitionStatus: 'À jour' | 'Échéance en cours' | 'Relance planifiée';
  academicFlag: 'Nominal' | 'Suivi recommandé';
}

const COHORT_ROWS: CohortRow[] = [
  {
    id: 'c1',
    name: 'Terminale Sciences Mathématiques A',
    cycle: 'secondaire',
    learnersCount: 142,
    attendanceRate: '96,4 %',
    tuitionStatus: 'À jour',
    academicFlag: 'Nominal',
  },
  {
    id: 'c2',
    name: 'Licence 2 — Économie & Gestion',
    cycle: 'superieur',
    learnersCount: 318,
    attendanceRate: '91,8 %',
    tuitionStatus: 'Échéance en cours',
    academicFlag: 'Suivi recommandé',
  },
  {
    id: 'c3',
    name: 'Première Bac International',
    cycle: 'secondaire',
    learnersCount: 164,
    attendanceRate: '95,1 %',
    tuitionStatus: 'À jour',
    academicFlag: 'Nominal',
  },
  {
    id: 'c4',
    name: 'Master 1 — Ingénierie Logicielle',
    cycle: 'superieur',
    learnersCount: 126,
    attendanceRate: '94,7 %',
    tuitionStatus: 'Relance planifiée',
    academicFlag: 'Nominal',
  },
];

const AI_EXAMPLES = [
  {
    id: 'q1',
    question: 'Quelles classes présentent le plus d’absences cette semaine ?',
    answer:
      'Synthèse illustrative : Licence 2 Économie & Gestion enregistre 8,2 % d’absences sur les 5 derniers jours. 12 justificatifs parentaux sont en attente de validation.',
  },
  {
    id: 'q2',
    question: 'Quel est l’état des encaissements du trimestre en MAD ?',
    answer:
      'Synthèse illustrative : 428 500 MAD encaissés sur 465 000 MAD exigibles (92,1 %). 9 reçus PDF ont été générés automatiquement aujourd’hui.',
  },
  {
    id: 'q3',
    question: 'Les bulletins du Semestre 1 sont-ils prêts pour diffusion ?',
    answer:
      'Synthèse illustrative : 14 classes sur 16 ont leurs moyennes validées par les enseignants. La publication notifiera automatiquement les parents autorisés.',
  },
];

const PREVIEW_TABS: Array<{ id: PreviewTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'eleves', label: 'Élèves', icon: Users },
  { id: 'statistiques', label: 'Statistiques', icon: BarChart3 },
  { id: 'paiements', label: 'Paiements MAD', icon: CreditCard },
  { id: 'ia', label: 'Assistant IA', icon: Sparkles },
  { id: 'notifications', label: 'Notifications', icon: Bell },
];

export function SoftwarePreview() {
  const [activeTab, setActiveTab] = useState<PreviewTab>('dashboard');
  const [cohortSearch, setCohortSearch] = useState('');
  const [selectedAiId, setSelectedAiId] = useState('q1');
  const [acknowledgedNotifs, setAcknowledgedNotifs] = useState<string[]>([]);

  const filteredCohorts = useMemo(() => {
    const q = cohortSearch.trim().toLowerCase();
    if (!q) return COHORT_ROWS;
    return COHORT_ROWS.filter((r) => r.name.toLowerCase().includes(q));
  }, [cohortSearch]);

  const activeAi = AI_EXAMPLES.find((item) => item.id === selectedAiId) || AI_EXAMPLES[0];

  const toggleNotif = (id: string) => {
    setAcknowledgedNotifs((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="w-full rounded-2xl bg-[#0B1120] border border-slate-800 shadow-2xl overflow-hidden text-slate-100">
      {/* Barre fenêtre logicielle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-[#0F172A] border-b border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
          </div>
          <div className="text-xs text-slate-400 truncate">
            <span className="text-slate-200 font-medium">Aperçu interactif EduSmart AI</span>
            <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
            <span>Données illustratives · Environnement de démonstration</span>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Vues interactives du logiciel"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg"
        >
          {PREVIEW_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Corps du logiciel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[430px]">
        <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-800/90 bg-[#0D1425] p-4 sm:p-5 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-medium text-slate-400">Espace Direction</p>
              <p className="mt-1 text-sm font-display font-semibold text-white">
                Groupe Scolaire Exemple
              </p>
            </div>

            <nav aria-label="Modules de l'aperçu" className="space-y-1">
              {PREVIEW_TABS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-slate-800/80 text-xs text-slate-400 space-y-1.5">
            <div className="flex items-center gap-2 text-slate-300 font-medium">
              <Building2 className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
              <span>Multi-rôles & Multi-tenant</span>
            </div>
            <p className="leading-relaxed">
              Direction, Administration, Enseignants et Parents accèdent uniquement à leur périmètre.
            </p>
          </div>
        </aside>

        <div className="lg:col-span-9 p-5 sm:p-6 bg-[#0B1120]">
          {activeTab === 'dashboard' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <KpiTile label="Apprenants inscrits" value="750" detail="Exemple multi-cycles" />
                <KpiTile label="Assiduité moyenne" value="94,8 %" detail="Semaine en cours" />
                <KpiTile label="Encaissements MAD" value="428 500 MAD" detail="Trimestre 2" />
                <KpiTile label="Documents PDF émis" value="186" detail="Attestations & bulletins" />
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                    Activités récentes automatisées
                  </h3>
                  <span className="text-[11px] text-slate-500">Illustration</span>
                </div>
                <div className="divide-y divide-slate-800 text-xs">
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-slate-200">
                      Bulletin Semestre 1 publié · Terminale Sciences A
                    </span>
                    <span className="text-emerald-400 shrink-0">Parents notifiés</span>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-slate-200">
                      Paiement scolarité validé · 3 200 MAD
                    </span>
                    <span className="text-[#60A5FA] shrink-0">Reçu PDF généré</span>
                  </div>
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-slate-200">
                      Absence signalée en Licence 2 Économie
                    </span>
                    <span className="text-amber-300 shrink-0">Alerte préparée</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'eleves' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-display font-semibold text-white">
                    Cohortes & Effectifs (données d’exemple)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Recherche instantanée par classe, filière ou cycle
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search
                    className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={cohortSearch}
                    onChange={(e) => setCohortSearch(e.target.value)}
                    placeholder="Filtrer une classe ou filière..."
                    aria-label="Filtrer les classes dans l'aperçu"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#111827] border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#0F172A]/60">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                      <th className="py-2.5 px-4">Filière / Classe</th>
                      <th className="py-2.5 px-3 text-right">Effectif</th>
                      <th className="py-2.5 px-3 text-right">Présence</th>
                      <th className="py-2.5 px-4">Situation MAD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs">
                    {filteredCohorts.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-2.5 px-4 font-medium text-slate-100 whitespace-nowrap">
                          {row.name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                          {row.learnersCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                          {row.attendanceRate}
                        </td>
                        <td className="py-2.5 px-4 text-slate-300 whitespace-nowrap">
                          {row.tuitionStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'statistiques' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <KpiTile label="Taux de réinscription" value="91,4 %" detail="Année académique" />
                <KpiTile label="Moyenne générale" value="14,6 / 20" detail="Tous cycles" />
                <KpiTile label="Taux de recouvrement" value="92,1 %" detail="En dirhams (MAD)" />
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
                <p className="text-xs font-semibold text-slate-200">
                  Répartition des moyennes par niveau (aperçu illustratif)
                </p>
                {[
                  { label: 'Maternelle & Primaire', pct: 86, value: '15,4 / 20' },
                  { label: 'Collège', pct: 74, value: '14,1 / 20' },
                  { label: 'Lycée', pct: 79, value: '14,8 / 20' },
                  { label: 'Supérieur & Formation', pct: 72, value: '13,9 / 20' },
                ].map((bar) => (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{bar.label}</span>
                      <span className="font-mono tabular-nums text-slate-200">{bar.value}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2563EB]"
                        style={{ width: `${bar.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'paiements' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <KpiTile label="Total facturé" value="465 000 MAD" detail="Trimestre en cours" />
                <KpiTile label="Encaissé" value="428 500 MAD" detail="Virement, chèque, espèces" />
                <KpiTile label="Reste à percevoir" value="36 500 MAD" detail="Relances ciblées" />
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] divide-y divide-slate-800 text-xs">
                {[
                  { ref: 'REC-2026-0412', student: 'Salma Berrada · Terminale A', amount: '2 800 MAD', status: 'Payé · Reçu PDF' },
                  { ref: 'REC-2026-0413', student: 'Youssef Tazi · Licence 2', amount: '4 500 MAD', status: 'Payé · Reçu PDF' },
                  { ref: 'ECH-2026-0198', student: 'Nadia Benali · 3e Collège', amount: '2 400 MAD', status: 'Échéance J+5' },
                ].map((row) => (
                  <div key={row.ref} className="px-4 py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-100">{row.student}</p>
                      <p className="text-[11px] font-mono text-slate-500">{row.ref}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono tabular-nums font-semibold text-white">{row.amount}</p>
                      <p className="text-[11px] text-emerald-400">{row.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'ia' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-display font-semibold text-white">
                    Assistant IA Direction (EduAdmin AI)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Cliquez sur une question pour simuler une synthèse instantanée
                  </p>
                </div>
                <BookOpen className="w-4 h-4 text-[#60A5FA]" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-1 gap-2">
                {AI_EXAMPLES.map((item) => {
                  const selected = item.id === activeAi.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedAiId(item.id)}
                      className={`text-left px-4 py-2.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'bg-slate-800/90 border-[#2563EB] text-white'
                          : 'bg-[#111827] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {item.question}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-2">
                <p className="text-[11px] font-medium text-[#60A5FA]">Réponse EduAdmin AI</p>
                <p className="text-xs text-slate-200 leading-relaxed">{activeAi.answer}</p>
              </div>
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-semibold text-white">
                  Centre de notifications & automatisations
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {3 - acknowledgedNotifs.length} non lue(s)
                </span>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#111827] divide-y divide-slate-800">
                {[
                  {
                    id: 'n1',
                    title: 'Bulletins du Trimestre 2 prêts à être diffusés',
                    meta: 'Automatisation Pédagogie · Portail Parents',
                  },
                  {
                    id: 'n2',
                    title: 'Reçu PDF #REC-2026-0412 transmis automatiquement',
                    meta: 'Automatisation Finance MAD · Comptabilité',
                  },
                  {
                    id: 'n3',
                    title: '2 justificatifs d’absence reçus depuis le Portail Parents',
                    meta: 'Vie scolaire · En attente de validation',
                  },
                ].map((notif) => {
                  const read = acknowledgedNotifs.includes(notif.id);
                  return (
                    <button
                      key={notif.id}
                      type="button"
                      onClick={() => toggleNotif(notif.id)}
                      className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <div>
                        <p className={`text-xs font-medium ${read ? 'text-slate-500' : 'text-slate-100'}`}>
                          {notif.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{notif.meta}</p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
                          read ? 'text-slate-500' : 'text-[#60A5FA]'
                        }`}
                      >
                        {read && <Check className="w-3 h-3" aria-hidden="true" />}
                        {read ? 'Traité' : 'Marquer lu'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiTile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800">
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className="mt-1 text-base sm:text-lg font-display font-semibold font-mono tabular-nums text-white">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-slate-500">{detail}</p>
    </div>
  );
}
