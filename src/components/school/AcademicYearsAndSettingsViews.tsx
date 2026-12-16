import { useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Eye,
  Lock,
  Pencil,
  Plus,
  Save,
  Send,
  Settings,
  Trash2,
  Unlock,
} from 'lucide-react';
import { computeCyclePricingClient } from '../../services/backofficeGateway';
import { schoolAppApi } from '../../services/schoolAppApi';
import type {
  BillingCadence,
  PlanCode,
  SchoolContextResponse,
  SchoolRole,
  SubscriptionRequestStatus,
} from '../../types/saas';
import type { AcademicYearItem, SchoolSettingsData, TermItem } from '../../types/schoolApp';
import {
  formatCurrencyMad,
  formatDateShort,
  getBillingCadenceLabel,
  getPlanLabel,
  getSubRequestStatusProps,
  getSubscriptionStatusProps,
  StatusIndicator,
  SUPPORT_TIER_LABELS,
} from '../backoffice/BackofficeHelpers';
import { AutomationsSettingsPanel } from './AutomationsSettingsPanel';
import {
  ModuleLockedPanel,
  SchoolConfirmModal,
  SchoolContextMenu,
  SchoolDrawer,
  SchoolEmptyState,
  SchoolStatusText,
  SchoolTabBar,
  SchoolToastBanner,
} from './ui/SchoolUiPrimitives';

interface AcademicYearsViewProps {
  years: AcademicYearItem[];
  schoolRole: SchoolRole;
  onRefresh: () => Promise<void>;
}

function splitYearIntoSemesters(startDate: string, endDate: string) {
  const s = new Date(startDate);
  const e = new Date(endDate);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) return [];
  const midMs = Math.floor((s.getTime() + e.getTime()) / 2);
  const mid = new Date(midMs);
  const next = new Date(midMs + 86400000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return [
    { name: 'Semestre 1', startDate, endDate: fmt(mid), orderIndex: 1 },
    { name: 'Semestre 2', startDate: fmt(next), endDate, orderIndex: 2 },
  ];
}

export function AcademicYearsView({ years, schoolRole, onRefresh }: AcademicYearsViewProps) {
  const isDirection = schoolRole === 'direction';

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Drawer Année (création / édition)
  const [yearDrawerOpen, setYearDrawerOpen] = useState(false);
  const [editingYear, setEditingYear] = useState<AcademicYearItem | null>(null);
  const [yearName, setYearName] = useState('2026-2027');
  const [yearStart, setYearStart] = useState('2026-09-01');
  const [yearEnd, setYearEnd] = useState('2027-06-30');
  const [activateNow, setActivateNow] = useState(true);
  const [termMode, setTermMode] = useState<'trimesters' | 'semesters' | 'none'>('trimesters');

  // Drawer Consultation année
  const [consultYear, setConsultYear] = useState<AcademicYearItem | null>(null);

  // Drawer Période (création / édition)
  const [termDrawerOpen, setTermDrawerOpen] = useState(false);
  const [termYear, setTermYear] = useState<AcademicYearItem | null>(null);
  const [editingTerm, setEditingTerm] = useState<TermItem | null>(null);
  const [termName, setTermName] = useState('');
  const [termStart, setTermStart] = useState('');
  const [termEnd, setTermEnd] = useState('');
  const [termOrder, setTermOrder] = useState(1);

  // Modale confirmation
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
    action: () => Promise<void>;
  } | null>(null);

  const openCreateYear = () => {
    const nowY = new Date().getFullYear();
    setEditingYear(null);
    setYearName(`${nowY}-${nowY + 1}`);
    setYearStart(`${nowY}-09-01`);
    setYearEnd(`${nowY + 1}-06-30`);
    setActivateNow(years.every((y) => y.status !== 'active'));
    setTermMode('trimesters');
    setError(null);
    setYearDrawerOpen(true);
  };

  const openEditYear = (ay: AcademicYearItem) => {
    setEditingYear(ay);
    setYearName(ay.name);
    setYearStart(ay.start_date);
    setYearEnd(ay.end_date);
    setError(null);
    setYearDrawerOpen(true);
  };

  const handleSaveYear = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (editingYear) {
        await schoolAppApi.updateAcademicYear(editingYear.id, {
          name: yearName.trim(),
          startDate: yearStart,
          endDate: yearEnd,
        });
        setNotice(`Année scolaire « ${yearName.trim()} » mise à jour.`);
      } else {
        const created = await schoolAppApi.createAcademicYear({
          name: yearName.trim(),
          startDate: yearStart,
          endDate: yearEnd,
          activateNow,
          createDefaultTerms: termMode === 'trimesters',
        });
        if (termMode === 'semesters') {
          const sems = splitYearIntoSemesters(yearStart, yearEnd);
          for (const sem of sems) {
            await schoolAppApi.createTerm(created.id, sem);
          }
        }
        setNotice(`Année scolaire « ${yearName.trim()} » créée.`);
      }
      setYearDrawerOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setBusy(false);
    }
  };

  const openAddTerm = (ay: AcademicYearItem) => {
    setTermYear(ay);
    setEditingTerm(null);
    setTermName(`Période ${ay.terms.length + 1}`);
    setTermStart(ay.start_date);
    setTermEnd(ay.end_date);
    setTermOrder(ay.terms.length + 1);
    setError(null);
    setTermDrawerOpen(true);
  };

  const openEditTerm = (ay: AcademicYearItem, trm: TermItem) => {
    setTermYear(ay);
    setEditingTerm(trm);
    setTermName(trm.name);
    setTermStart(trm.start_date);
    setTermEnd(trm.end_date);
    setTermOrder(trm.order_index || 1);
    setError(null);
    setTermDrawerOpen(true);
  };

  const handleSaveTerm = async (e: FormEvent) => {
    e.preventDefault();
    if (!termYear) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (editingTerm) {
        await schoolAppApi.updateTerm(editingTerm.id, {
          name: termName.trim(),
          startDate: termStart,
          endDate: termEnd,
          orderIndex: Number(termOrder) || 1,
        });
        setNotice(`Période « ${termName.trim()} » mise à jour.`);
      } else {
        await schoolAppApi.createTerm(termYear.id, {
          name: termName.trim(),
          startDate: termStart,
          endDate: termEnd,
          orderIndex: Number(termOrder) || termYear.terms.length + 1,
        });
        setNotice(`Période « ${termName.trim()} » ajoutée.`);
      }
      setTermDrawerOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer la période.');
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (fn: () => Promise<void>, successMsg: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successMsg);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opération impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* En-tête d'action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-bold text-[#0F172A]">
            Années scolaires et périodes d’évaluation
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {years.length} année(s) configurée(s). Une seule année peut être active à la fois.
          </p>
        </div>
        {isDirection && (
          <button
            type="button"
            onClick={openCreateYear}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle année scolaire</span>
          </button>
        )}
      </div>

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      {/* Liste des années */}
      {years.length === 0 ? (
        <SchoolEmptyState
          icon={Calendar}
          title="Aucune année scolaire configurée"
          description="Créez votre première année académique et ses trimestres ou semestres pour démarrer les inscriptions."
          actionLabel={isDirection ? 'Nouvelle année scolaire' : undefined}
          onAction={isDirection ? openCreateYear : undefined}
        />
      ) : (
        <div className="space-y-4">
          {years.map((ay) => {
            const isArchived = ay.status === 'archived';
            const statusTone =
              ay.status === 'active' ? 'success' : isArchived ? 'neutral' : 'warning';
            const statusLabel =
              ay.status === 'active'
                ? 'Active'
                : isArchived
                ? 'Clôturée (lecture seule)'
                : 'Préparatoire';
            const sortedTerms = [...ay.terms].sort((a, b) => (a.order_index || 0) - (b.order_index || 0));

            return (
              <section
                key={ay.id}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#2563EB] shrink-0">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-sm font-display font-bold text-[#0F172A]">{ay.name}</h3>
                        <SchoolStatusText tone={statusTone} label={statusLabel} />
                      </div>
                      <p className="text-xs font-mono tabular-nums text-[#64748B] mt-0.5">
                        Du {formatDateShort(ay.start_date)} au {formatDateShort(ay.end_date)} ·{' '}
                        {sortedTerms.length} période(s)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isDirection && !isArchived && (
                      <button
                        type="button"
                        onClick={() => openAddTerm(ay)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Ajouter une période</span>
                      </button>
                    )}
                    <SchoolContextMenu
                      items={[
                        {
                          label: 'Consulter le détail',
                          icon: Eye,
                          onClick: () => setConsultYear(ay),
                        },
                        {
                          label: 'Modifier l’année',
                          icon: Pencil,
                          hidden: !isDirection || isArchived,
                          onClick: () => openEditYear(ay),
                        },
                        {
                          label: 'Activer comme année en cours',
                          icon: CheckCircle2,
                          hidden: !isDirection || isArchived || ay.status === 'active',
                          onClick: () =>
                            void runAction(
                              async () => {
                                await schoolAppApi.activateAcademicYear(ay.id);
                              },
                              `Année « ${ay.name} » activée.`
                            ),
                        },
                        {
                          label: 'Ajouter une période',
                          icon: Plus,
                          hidden: !isDirection || isArchived,
                          onClick: () => openAddTerm(ay),
                        },
                        {
                          label: 'Clôturer / Archiver',
                          icon: Archive,
                          hidden: !isDirection || isArchived,
                          onClick: () =>
                            setConfirmState({
                              title: `Clôturer l’année ${ay.name} ?`,
                              message:
                                'Une année clôturée passe en lecture seule. Les notes, classes et inscriptions restent consultables dans l’historique.',
                              confirmLabel: 'Clôturer l’année',
                              tone: 'warning',
                              action: async () => {
                                await runAction(
                                  async () => {
                                    await schoolAppApi.archiveAcademicYear(ay.id);
                                  },
                                  `Année « ${ay.name} » clôturée.`
                                );
                              },
                            }),
                        },
                        {
                          label: 'Supprimer',
                          icon: Trash2,
                          tone: 'danger',
                          hidden: !isDirection || isArchived,
                          onClick: () =>
                            setConfirmState({
                              title: `Supprimer l’année ${ay.name} ?`,
                              message:
                                'La suppression n’est autorisée que si aucune classe, inscription, évaluation ou période utilisée n’est rattachée à cette année.',
                              confirmLabel: 'Supprimer définitivement',
                              tone: 'danger',
                              action: async () => {
                                await runAction(
                                  async () => {
                                    await schoolAppApi.deleteAcademicYear(ay.id);
                                  },
                                  `Année « ${ay.name} » supprimée.`
                                );
                              },
                            }),
                        },
                      ]}
                    />
                  </div>
                </div>

                {/* Tableau des périodes */}
                {sortedTerms.length === 0 ? (
                  <div className="px-5 py-4 text-xs text-[#64748B]">
                    Aucune période définie pour cette année.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-100">
                        <tr>
                          <th className="px-5 py-2.5 w-14">Ordre</th>
                          <th className="px-4 py-2.5">Période</th>
                          <th className="px-4 py-2.5">Début</th>
                          <th className="px-4 py-2.5">Fin</th>
                          <th className="px-4 py-2.5">Statut</th>
                          <th className="px-5 py-2.5 text-right w-16">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sortedTerms.map((trm, idx) => (
                          <tr key={trm.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3 font-mono tabular-nums text-slate-500">
                              {trm.order_index || idx + 1}
                            </td>
                            <td className="px-4 py-3 font-semibold text-[#0F172A]">{trm.name}</td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                              {formatDateShort(trm.start_date)}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                              {formatDateShort(trm.end_date)}
                            </td>
                            <td className="px-4 py-3">
                              <SchoolStatusText
                                tone={trm.is_closed ? 'neutral' : 'success'}
                                label={trm.is_closed ? 'Clôturée' : 'Ouverte'}
                              />
                            </td>
                            <td className="px-5 py-3 text-right">
                              <SchoolContextMenu
                                items={[
                                  {
                                    label: 'Modifier',
                                    icon: Pencil,
                                    hidden: !isDirection || isArchived,
                                    onClick: () => openEditTerm(ay, trm),
                                  },
                                  {
                                    label: trm.is_closed ? 'Rouvrir la période' : 'Clore la période',
                                    icon: trm.is_closed ? Unlock : Lock,
                                    hidden: !isDirection || isArchived,
                                    onClick: () =>
                                      void runAction(
                                        async () => {
                                          await schoolAppApi.updateTerm(trm.id, {
                                            isClosed: !trm.is_closed,
                                          });
                                        },
                                        trm.is_closed
                                          ? `Période « ${trm.name} » rouverte.`
                                          : `Période « ${trm.name} » clôturée.`
                                      ),
                                  },
                                  {
                                    label: 'Supprimer',
                                    icon: Trash2,
                                    tone: 'danger',
                                    hidden: !isDirection || isArchived,
                                    onClick: () =>
                                      setConfirmState({
                                        title: `Supprimer ${trm.name} ?`,
                                        message:
                                          'Cette action est bloquée si des évaluations ou bulletins existent sur cette période.',
                                        confirmLabel: 'Supprimer',
                                        tone: 'danger',
                                        action: async () => {
                                          await runAction(
                                            async () => {
                                              await schoolAppApi.deleteTerm(trm.id);
                                            },
                                            `Période « ${trm.name} » supprimée.`
                                          );
                                        },
                                      }),
                                  },
                                ]}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Drawer Création / Édition Année */}
      <SchoolDrawer
        open={yearDrawerOpen}
        onClose={() => setYearDrawerOpen(false)}
        title={editingYear ? `Modifier ${editingYear.name}` : 'Nouvelle année scolaire'}
        subtitle="Définissez la plage officielle et le découpage en périodes."
        footer={
          <>
            <button
              type="button"
              onClick={() => setYearDrawerOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              form="academic-year-form"
              disabled={busy}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Enregistrement...' : editingYear ? 'Enregistrer' : 'Créer l’année'}
            </button>
          </>
        }
      >
        <form id="academic-year-form" onSubmit={handleSaveYear} className="space-y-4">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700">Libellé de l’année *</span>
            <input
              type="text"
              required
              value={yearName}
              onChange={(e) => setYearName(e.target.value)}
              placeholder="Ex. 2026-2027"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#2563EB] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700">Date de début *</span>
              <input
                type="date"
                required
                value={yearStart}
                onChange={(e) => setYearStart(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#2563EB] focus:outline-none"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700">Date de fin *</span>
              <input
                type="date"
                required
                value={yearEnd}
                onChange={(e) => setYearEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#2563EB] focus:outline-none"
              />
            </label>
          </div>

          {!editingYear && (
            <>
              <div className="space-y-2 pt-1">
                <span className="block text-xs font-medium text-slate-700">
                  Découpage automatique des périodes
                </span>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    { id: 'trimesters', label: '3 trimestres', desc: 'Trimestre 1, 2 et 3 générés automatiquement' },
                    { id: 'semesters', label: '2 semestres', desc: 'Semestre 1 et 2 répartis sur la plage' },
                    { id: 'none', label: 'Personnalisé', desc: 'Vous ajouterez les périodes manuellement' },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs cursor-pointer ${
                        termMode === opt.id
                          ? 'border-[#2563EB] bg-blue-50/50'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="termMode"
                        checked={termMode === opt.id}
                        onChange={() => setTermMode(opt.id as 'trimesters' | 'semesters' | 'none')}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="block font-semibold text-[#0F172A]">{opt.label}</span>
                        <span className="block text-[11px] text-[#64748B]">{opt.desc}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={activateNow}
                  onChange={(e) => setActivateNow(e.target.checked)}
                />
                <span>Activer immédiatement comme année scolaire en cours</span>
              </label>
            </>
          )}
        </form>
      </SchoolDrawer>

      {/* Drawer Création / Édition Période */}
      <SchoolDrawer
        open={termDrawerOpen}
        onClose={() => setTermDrawerOpen(false)}
        title={editingTerm ? `Modifier ${editingTerm.name}` : 'Ajouter une période'}
        subtitle={termYear ? `Année ${termYear.name} (${termYear.start_date} → ${termYear.end_date})` : undefined}
        width="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTermDrawerOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              form="term-form"
              disabled={busy}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </>
        }
      >
        <form id="term-form" onSubmit={handleSaveTerm} className="space-y-4">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700">Nom de la période *</span>
            <input
              type="text"
              required
              value={termName}
              onChange={(e) => setTermName(e.target.value)}
              placeholder="Ex. Trimestre 1"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#2563EB] focus:outline-none"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700">Date de début *</span>
              <input
                type="date"
                required
                value={termStart}
                onChange={(e) => setTermStart(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#2563EB] focus:outline-none"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700">Date de fin *</span>
              <input
                type="date"
                required
                value={termEnd}
                onChange={(e) => setTermEnd(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#2563EB] focus:outline-none"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700">Ordre d’affichage</span>
            <input
              type="number"
              min={1}
              max={12}
              value={termOrder}
              onChange={(e) => setTermOrder(Number(e.target.value) || 1)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono focus:border-[#2563EB] focus:outline-none"
            />
          </label>
          <p className="text-[11px] text-[#64748B]">
            Les dates doivent rester comprises dans l’année scolaire et ne pas chevaucher une autre période.
          </p>
        </form>
      </SchoolDrawer>

      {/* Drawer Consultation année */}
      <SchoolDrawer
        open={Boolean(consultYear)}
        onClose={() => setConsultYear(null)}
        title={consultYear ? `Année ${consultYear.name}` : ''}
        subtitle="Synthèse et calendrier officiel"
        width="sm"
      >
        {consultYear && (
          <div className="space-y-4 text-xs">
            <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-[#F8FAFC]">
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-[#64748B]">Statut</dt>
                <dd className="font-semibold text-[#0F172A]">
                  {consultYear.status === 'active'
                    ? 'Active'
                    : consultYear.status === 'archived'
                    ? 'Clôturée'
                    : 'Préparatoire'}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-[#64748B]">Début</dt>
                <dd className="font-mono text-[#0F172A]">{formatDateShort(consultYear.start_date)}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-[#64748B]">Fin</dt>
                <dd className="font-mono text-[#0F172A]">{formatDateShort(consultYear.end_date)}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-[#64748B]">Périodes</dt>
                <dd className="font-mono text-[#0F172A]">{consultYear.terms.length}</dd>
              </div>
            </dl>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Périodes rattachées
              </p>
              {consultYear.terms.length === 0 ? (
                <p className="text-[#64748B]">Aucune période enregistrée.</p>
              ) : (
                <ul className="space-y-2">
                  {consultYear.terms.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5"
                    >
                      <div>
                        <p className="font-semibold text-[#0F172A]">{t.name}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">
                          {formatDateShort(t.start_date)} → {formatDateShort(t.end_date)}
                        </p>
                      </div>
                      <SchoolStatusText
                        tone={t.is_closed ? 'neutral' : 'success'}
                        label={t.is_closed ? 'Clôturée' : 'Ouverte'}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </SchoolDrawer>

      {/* Modale de confirmation */}
      <SchoolConfirmModal
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          const act = confirmState.action;
          setConfirmState(null);
          await act();
        }}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.tone}
        loading={busy}
      />
    </div>
  );
}

interface SchoolSettingsViewProps {
  settings: SchoolSettingsData | null;
  onSaved: (next: SchoolSettingsData) => void;
  schoolRole?: SchoolRole;
  initialSubTab?: string;
  saasContext?: SchoolContextResponse | null;
  onOpenSupport?: () => void;
}

export function SchoolSettingsView({
  settings,
  onSaved,
  schoolRole = 'direction',
  initialSubTab,
  saasContext,
  onOpenSupport,
}: SchoolSettingsViewProps) {
  const isDirection = schoolRole === 'direction';
  const hasAutomations = !saasContext || saasContext.allowedFeatures.includes('automations');
  const [activeSubTab, setActiveSubTab] = useState<'general' | 'subscription' | 'automations'>(
    initialSubTab === 'subscription'
      ? 'subscription'
      : initialSubTab === 'automations' || !isDirection
      ? 'automations'
      : 'general'
  );

  useEffect(() => {
    if (initialSubTab === 'subscription') {
      setActiveSubTab('subscription');
    } else if (initialSubTab === 'automations') {
      setActiveSubTab('automations');
    } else if (initialSubTab === 'school' || initialSubTab === 'general') {
      setActiveSubTab(isDirection ? 'general' : 'automations');
    }
  }, [initialSubTab, isDirection]);

  const [form, setForm] = useState<SchoolSettingsData>(
    settings || {
      name: '',
      address: '',
      city: '',
      phone: '',
      contactEmail: '',
      website: '',
      logoUrl: '',
      currency: 'MAD',
      levels: ['Primaire', 'Collège', 'Lycée'],
      enabledFeeCategories: ['inscription', 'mensualite', 'transport', 'cantine'],
      estimatedStudents: null,
    }
  );
  const [levelsInput, setLevelsInput] = useState((settings?.levels || ['Primaire', 'Collège', 'Lycée']).join(', '));
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!isDirection) return;
    setBusy(true);
    setError(null);
    setSavedNotice(null);
    try {
      const levels = levelsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await schoolAppApi.updateSettings({
        ...form,
        levels,
      });
      setForm(updated);
      onSaved(updated);
      setSavedNotice('Paramètres de l’établissement enregistrés.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    const backup = await schoolAppApi.exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sauvegarde-${String(backup.tenantId || 'ecole')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <SchoolTabBar
        tabs={[
          ...(isDirection ? [{ id: 'general', label: 'Paramètres généraux' }] : []),
          { id: 'subscription', label: 'Mon abonnement' },
          { id: 'automations', label: 'Automatisations' },
        ]}
        activeTab={activeSubTab}
        onChange={(id) => setActiveSubTab(id as 'general' | 'subscription' | 'automations')}
      />

      {activeSubTab === 'subscription' ? (
        saasContext ? (
          <SchoolSubscriptionPanel saasContext={saasContext} isDirection={isDirection} />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Informations d’abonnement indisponibles.
          </div>
        )
      ) : activeSubTab === 'automations' ? (
        hasAutomations ? (
          <AutomationsSettingsPanel schoolRole={schoolRole} />
        ) : (
          <ModuleLockedPanel
            moduleLabel="Automatisations & relances intelligentes"
            description="Déclencheurs automatiques : absences, bulletins, reçus de paiement et relances d’impayés."
            planName={saasContext?.subscription.planName}
            requiredPlanLabel="Premium AI"
            onOpenSupport={onOpenSupport}
          />
        )
      ) : (
        <>
          {saasContext && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-display font-bold text-slate-900">
                    Profil SaaS & Droits de votre abonnement
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Paramétrage dynamique calculé depuis votre type d’établissement, structure et formule active.
                  </p>
                </div>
                <span className="text-[11px] font-mono font-semibold text-[#2563EB]">
                  {saasContext.subscription.planName} ·{' '}
                  {saasContext.subscription.isCustomQuote
                    ? 'Sur devis'
                    : `${formatCurrencyMad(saasContext.subscription.monthlyPriceMad)} / mois`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
                  <p className="text-[11px] text-slate-500">Type d’établissement</p>
                  <p className="font-semibold text-slate-900">
                    {saasContext.school.institutionTypeLabel}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
                  <p className="text-[11px] text-slate-500">Structure organisationnelle</p>
                  <p className="font-semibold text-slate-900">
                    {saasContext.school.organizationStructureLabel}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
                  <p className="text-[11px] text-slate-500">Capacité & Cycle</p>
                  <p className="font-semibold text-slate-900 tabular-nums">
                    Jusqu’à {saasContext.subscription.maxStudents.toLocaleString('fr-FR')} élèves ·{' '}
                    {getBillingCadenceLabel(saasContext.subscription.billingCadence)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-0.5">
                  <p className="text-[11px] text-slate-500">Quota IA & Support</p>
                  <p className="font-semibold text-slate-900 tabular-nums">
                    {saasContext.subscription.aiMonthlyQuota > 0
                      ? `${saasContext.subscription.aiUsedThisMonth} / ${saasContext.subscription.aiMonthlyQuota} req. IA`
                      : 'IA non incluse'}{' '}
                    · Support {SUPPORT_TIER_LABELS[saasContext.subscription.supportTier] || 'Standard'}
                  </p>
                </div>
              </div>
            </section>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {error}
            </div>
          )}
          {savedNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
              {savedNotice}
            </div>
          )}

          <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#2563EB]" />
            <h2 className="text-sm font-display font-bold text-slate-900">
              Identité & Paramètres généraux de l’établissement
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void handleDownloadBackup()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Sauvegarde JSON complète</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="font-medium text-slate-700">Nom de l’établissement</span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700">Email de contact</span>
            <input
              type="email"
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700">Téléphone</span>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700">Ville</span>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="font-medium text-slate-700">Adresse complète</span>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Ex: 14 Avenue Mohammed VI"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700">Devise scolarité</span>
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="MAD">MAD (Dirham marocain)</option>
              <option value="EUR">EUR (Euro)</option>
              <option value="XOF">XOF (Franc CFA)</option>
              <option value="USD">USD (Dollar)</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700">URL du logo (https)</span>
            <input
              type="url"
              value={form.logoUrl}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
              placeholder="https://..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="font-medium text-slate-700">
              Niveaux / Cycles configurés (séparés par des virgules)
            </span>
            <input
              type="text"
              value={levelsInput}
              onChange={(e) => setLevelsInput(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
        </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Enregistrer les paramètres</span>
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}

interface SchoolSubscriptionRequestItem {
  id: string;
  reference_code: string;
  plan_code: string;
  plan_name_snapshot: string | null;
  billing_cadence: BillingCadence;
  billing_cycle_months: number;
  estimated_students: number;
  campus_count: number;
  quoted_unit_monthly_mad: number;
  quoted_total_mad: number;
  status: string;
  comments: string | null;
  created_at: string;
  updated_at: string;
}

function SchoolSubscriptionPanel({
  saasContext,
  isDirection,
}: {
  saasContext: SchoolContextResponse;
  isDirection: boolean;
}) {
  const sub = saasContext.subscription;
  const allPlans = saasContext.catalog?.plans || [];
  const compatiblePlans = allPlans.filter(
    (p) =>
      p.isActive &&
      (p.institutionType === 'all' || p.institutionType === saasContext.school.institutionType)
  );
  const selectablePlans = compatiblePlans.length > 0 ? compatiblePlans : allPlans;
  const defaultPlanCode: PlanCode =
    selectablePlans.find((p) => p.code === sub.planCode)?.code ||
    selectablePlans[0]?.code ||
    sub.planCode;

  const [requests, setRequests] = useState<SchoolSubscriptionRequestItem[]>([]);
  const [loadingReqs, setLoadingReqs] = useState(true);
  const [reqPlanCode, setReqPlanCode] = useState<PlanCode>(defaultPlanCode);
  const [reqCadence, setReqCadence] = useState<BillingCadence>(
    sub.billingCadence === 'mensuel' ||
      sub.billingCadence === 'trimestriel' ||
      sub.billingCadence === 'annuel'
      ? sub.billingCadence
      : 'annuel'
  );
  const [reqStudents, setReqStudents] = useState(
    String(saasContext.school.settings?.estimatedStudents || Math.min(sub.maxStudents, 500))
  );
  const [reqCampus, setReqCampus] = useState('1');
  const [reqComments, setReqComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqSuccess, setReqSuccess] = useState<{
    referenceCode: string;
    planName: string;
    billingCycleMonths: number;
    quotedTotalMad: number;
  } | null>(null);

  const loadRequests = async () => {
    setLoadingReqs(true);
    try {
      const res = await schoolAppApi.listSubscriptionRequests();
      setRequests(res.items || []);
    } catch {
      setRequests([]);
    } finally {
      setLoadingReqs(false);
    }
  };

  useEffect(() => {
    void loadRequests();
  }, []);

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!isDirection) return;
    setSubmitting(true);
    setReqError(null);
    setReqSuccess(null);
    try {
      const created = await schoolAppApi.requestSubscriptionChange({
        planId: reqPlanCode,
        billingCadence: reqCadence,
        estimatedStudents: Math.max(10, parseInt(reqStudents, 10) || 300),
        campusCount: Math.max(1, parseInt(reqCampus, 10) || 1),
        comments: reqComments.trim() || undefined,
      });
      setReqSuccess({
        referenceCode: created.referenceCode,
        planName: created.planName,
        billingCycleMonths: created.billingCycleMonths,
        quotedTotalMad: created.quotedTotalMad,
      });
      setReqComments('');
      await loadRequests();
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Impossible d’enregistrer votre demande.');
    } finally {
      setSubmitting(false);
    }
  };

  const statusProps = getSubscriptionStatusProps(sub.status);
  const moduleCatalog = saasContext.catalog?.moduleCatalog || [];
  const activeModules = moduleCatalog.filter(
    (m) => m.implementationStatus === 'disponible' && saasContext.allowedFeatures.includes(m.key)
  );
  const lockedModules = moduleCatalog.filter(
    (m) => m.implementationStatus === 'disponible' && !saasContext.allowedFeatures.includes(m.key)
  );
  const estimate = computeCyclePricingClient(reqPlanCode, reqCadence, allPlans);
  const isTrial = sub.status === 'essai_gratuit';
  const trialDaysLeft = Math.max(0, sub.trialDaysRemaining ?? 0);

  return (
    <div className="space-y-6">
      {/* Synthèse abonnement actif */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#2563EB]" />
              <h2 className="text-base font-display font-bold text-slate-900">
                {sub.planName || getPlanLabel(sub.planCode, allPlans)}
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              {saasContext.school.institutionTypeLabel} ·{' '}
              {saasContext.school.organizationStructureLabel}
            </p>
          </div>
          <StatusIndicator variant={statusProps.variant} label={statusProps.label} />
        </div>

        {isTrial && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex items-start gap-3 text-xs text-slate-800">
            <Clock className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-slate-900">
                Il vous reste {trialDaysLeft} jour{trialDaysLeft > 1 ? 's' : ''} d’essai gratuit
                {sub.trialDaysTotal ? ` (sur ${sub.trialDaysTotal} jours accordés)` : ''}.
              </p>
              <p className="text-slate-600">
                Fin de la période d’essai prévue le {formatDateShort(sub.expirationDate)}. Soumettez
                une demande d’abonnement ci-dessous pour poursuivre sans interruption ni perte de
                données.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
            <p className="text-[11px] text-slate-500">Cycle & Tarification</p>
            <p className="font-semibold text-slate-900">
              {getBillingCadenceLabel(sub.billingCadence)}
            </p>
            <p className="font-mono text-[11px] text-slate-600 tabular-nums">
              {isTrial
                ? '0 MAD (période d’essai)'
                : sub.isCustomQuote
                ? 'Sur devis'
                : `${formatCurrencyMad(sub.monthlyPriceMad)} / mois HT`}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
            <p className="text-[11px] text-slate-500">Validité & Échéance</p>
            <p className="font-semibold text-slate-900 font-mono tabular-nums">
              {formatDateShort(sub.expirationDate)}
            </p>
            <p className="text-[11px] text-slate-600">
              Début : {formatDateShort(sub.startDate)}
              {sub.gracePeriodDays > 0 ? ` · Grâce ${sub.gracePeriodDays} j` : ''}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
            <p className="text-[11px] text-slate-500">Capacité d’accueil</p>
            <p className="font-semibold text-slate-900 tabular-nums">
              {sub.maxStudents.toLocaleString('fr-FR')} apprenants
            </p>
            <p className="text-[11px] text-slate-600">Plafond de la formule active</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
            <p className="text-[11px] text-slate-500">Quota IA & Support</p>
            <p className="font-semibold text-slate-900 tabular-nums">
              {sub.aiMonthlyQuota > 0
                ? `${sub.aiUsedThisMonth} / ${sub.aiMonthlyQuota} req. / mois`
                : 'IA non incluse'}
            </p>
            <p className="text-[11px] text-slate-600">
              Support {SUPPORT_TIER_LABELS[sub.supportTier] || 'Standard'}
            </p>
          </div>
        </div>

        {/* Modules inclus */}
        <div className="space-y-3 pt-1">
          <h3 className="text-xs font-semibold text-slate-800">
            Modules actifs sur votre espace ({activeModules.length})
          </h3>
          {activeModules.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {activeModules.map((mod) => (
                <div
                  key={mod.key}
                  className="flex items-start gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="text-slate-800 leading-snug">{mod.label}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Aucun module répertorié.</p>
          )}
          {lockedModules.length > 0 && (
            <p className="text-[11px] text-slate-500">
              Autres modules disponibles en formule supérieure :{' '}
              {lockedModules.map((m) => m.label).join(', ')}.
            </p>
          )}
        </div>
      </section>

      {/* Formulaire de demande d'abonnement / changement de formule (Direction uniquement) */}
      {isDirection ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="space-y-1 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-display font-bold text-slate-900">
              {isTrial ? 'Demander un abonnement payant' : 'Demander un changement de formule'}
            </h3>
            <p className="text-xs text-slate-500">
              Votre demande est transmise directement à l’équipe EduSmart AI avec le tarif MAD HT en
              vigueur. Aucune facturation automatique n’est déclenchée sans validation.
            </p>
          </div>

          {reqError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              {reqError}
            </div>
          )}

          {reqSuccess && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-xs text-emerald-900 space-y-1">
              <p className="font-semibold">
                Demande enregistrée ({reqSuccess.referenceCode}) — {reqSuccess.planName}
              </p>
              <p>
                Votre demande d’abonnement sera examinée par notre équipe.{' '}
                {reqSuccess.quotedTotalMad > 0
                  ? `Montant indicatif du cycle (${reqSuccess.billingCycleMonths} mois) : ${formatCurrencyMad(
                      reqSuccess.quotedTotalMad
                    )} HT.`
                  : 'Notre équipe vous transmettra un devis personnalisé en MAD.'}
              </p>
            </div>
          )}

          <form onSubmit={handleSubmitRequest} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1.5">
                <span className="font-medium text-slate-700">Formule souhaitée</span>
                <select
                  value={reqPlanCode}
                  onChange={(e) => setReqPlanCode(e.target.value as PlanCode)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {selectablePlans.map((plan) => (
                    <option key={plan.code} value={plan.code}>
                      {plan.name}{' '}
                      {plan.isCustomQuote
                        ? '— Sur devis'
                        : `— ${formatCurrencyMad(plan.monthlyPriceMad)}/mois`}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1.5">
                <span className="font-medium text-slate-700 block">Cycle de facturation</span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-100 border border-slate-200">
                  {(
                    [
                      { value: 'mensuel', label: 'Mensuel' },
                      { value: 'trimestriel', label: 'Trimestriel' },
                      { value: 'annuel', label: 'Annuel' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setReqCadence(opt.value)}
                      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        reqCadence === opt.value
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="space-y-1.5">
                <span className="font-medium text-slate-700">Effectif estimé (apprenants)</span>
                <input
                  type="number"
                  min={10}
                  max={500000}
                  value={reqStudents}
                  onChange={(e) => setReqStudents(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>

              <label className="space-y-1.5">
                <span className="font-medium text-slate-700">Nombre de campus / sites</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={reqCampus}
                  onChange={(e) => setReqCampus(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>

              <label className="space-y-1.5 md:col-span-2">
                <span className="font-medium text-slate-700">
                  Précisions complémentaires (optionnel)
                </span>
                <textarea
                  rows={2}
                  value={reqComments}
                  onChange={(e) => setReqComments(e.target.value)}
                  placeholder="Modules spécifiques souhaités, date de démarrage, besoins d’accompagnement..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900">
                  {getPlanLabel(reqPlanCode, allPlans)} · {getBillingCadenceLabel(reqCadence)}
                </p>
                {estimate.isCustomQuote ? (
                  <p className="text-slate-600">Tarification établie sur devis personnalisé en MAD.</p>
                ) : (
                  <p className="text-slate-600 font-mono tabular-nums">
                    {formatCurrencyMad(estimate.unitMonthlyMad)} / mois HT · Total cycle (
                    {estimate.cycleMonths} mois) :{' '}
                    <strong className="text-slate-900">
                      {formatCurrencyMad(estimate.totalCycleMad)} HT
                    </strong>
                    {estimate.discountPercent > 0 && (
                      <span className="ml-2 text-emerald-700 font-sans font-medium">
                        (−{estimate.discountPercent} %, économie{' '}
                        {formatCurrencyMad(estimate.savingsMad)})
                      </span>
                    )}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Envoi...' : 'Confirmer ma demande'}</span>
              </button>
            </div>
          </form>
        </section>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          Seule la Direction de l’établissement peut soumettre une demande d’abonnement ou de
          changement de formule.
        </div>
      )}

      {/* Historique des demandes */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-sm font-display font-bold text-slate-900">
            Historique de vos demandes d’abonnement
          </h3>
        </div>
        {loadingReqs ? (
          <p className="p-6 text-xs text-slate-500">Chargement de l’historique...</p>
        ) : requests.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">
            Aucune demande d’abonnement enregistrée pour le moment.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Référence</th>
                  <th className="py-2.5 px-4">Formule</th>
                  <th className="py-2.5 px-4">Cycle</th>
                  <th className="py-2.5 px-4 text-right">Total estimé HT</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => {
                  const st = getSubRequestStatusProps(r.status as SubscriptionRequestStatus);
                  return (
                    <tr key={r.id}>
                      <td className="py-3 px-4 font-mono text-slate-800 whitespace-nowrap">
                        {r.reference_code}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {r.plan_name_snapshot || getPlanLabel(r.plan_code, allPlans)}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {getBillingCadenceLabel(r.billing_cadence)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {r.quoted_total_mad > 0
                          ? formatCurrencyMad(r.quoted_total_mad)
                          : 'Sur devis'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateShort(r.created_at)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusIndicator variant={st.variant} label={st.label} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
