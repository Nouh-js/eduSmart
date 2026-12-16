import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Download,
  Eye,
  GraduationCap,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Unlink,
  Upload,
  Users,
} from 'lucide-react';
import { schoolAppApi } from '../../services/schoolAppApi';
import type { SchoolRole } from '../../types/saas';
import type {
  AcademicYearItem,
  GuardianProfileItem,
  SchoolClassItem,
  SchoolNavTarget,
  StudentDetailResponse,
  StudentListItem,
  TeacherItem,
} from '../../types/schoolApp';
import { formatCurrencyMad, formatDateShort } from '../backoffice/BackofficeHelpers';
import { DataImportWizardView } from './DataImportWizardView';
import {
  SchoolConfirmModal,
  SchoolContextMenu,
  SchoolDrawer,
  SchoolEmptyState,
  SchoolPagination,
  SchoolSkeletonTable,
  SchoolStatusText,
  SchoolTabBar,
  SchoolToastBanner,
} from './ui/SchoolUiPrimitives';

// =============================================================================
// 1. NIVEAUX & CLASSES
// =============================================================================
interface ClassesViewProps {
  classes: SchoolClassItem[];
  academicYears: AcademicYearItem[];
  teachers: TeacherItem[];
  selectedYearId: string;
  levels: string[];
  schoolRole: SchoolRole;
  onRefresh: () => Promise<void>;
}

const CLASSES_PAGE_SIZE = 20;

export function ClassesView({
  classes,
  academicYears,
  teachers,
  selectedYearId,
  levels,
  schoolRole,
  onRefresh,
}: ClassesViewProps) {
  const canEdit = schoolRole === 'direction' || schoolRole === 'administration';

  const [q, setQ] = useState('');
  const [yearFilter, setYearFilter] = useState(selectedYearId || 'all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Drawer création / édition
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolClassItem | null>(null);
  const [cYearId, setCYearId] = useState(selectedYearId || '');
  const [cName, setCName] = useState('');
  const [cLevel, setCLevel] = useState('');
  const [cSection, setCSection] = useState('');
  const [cCapacity, setCCapacity] = useState(30);
  const [cHomeroomId, setCHomeroomId] = useState('');

  // Drawer consultation liste (roster)
  const [rosterOpen, setRosterOpen] = useState(false);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [roster, setRoster] = useState<Awaited<ReturnType<typeof schoolAppApi.getClassRoster>> | null>(null);

  // Import Excel
  const [importOpen, setImportOpen] = useState(false);

  // Confirmation
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'danger' | 'warning';
    action: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (selectedYearId && yearFilter === 'all') {
      setYearFilter(selectedYearId);
    }
  }, [selectedYearId, yearFilter]);

  const levelOptions = useMemo(() => {
    const set = new Set<string>(levels.filter(Boolean));
    classes.forEach((c) => c.level && set.add(c.level));
    return Array.from(set).sort();
  }, [levels, classes]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return classes.filter((c) => {
      if (yearFilter !== 'all' && c.academic_year_id !== yearFilter) return false;
      if (levelFilter !== 'all' && c.level !== levelFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (
        needle &&
        !c.name.toLowerCase().includes(needle) &&
        !c.level.toLowerCase().includes(needle) &&
        !(c.homeroom_teacher_name || '').toLowerCase().includes(needle)
      ) {
        return false;
      }
      return true;
    });
  }, [classes, q, yearFilter, levelFilter, statusFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * CLASSES_PAGE_SIZE;
    return filtered.slice(start, start + CLASSES_PAGE_SIZE);
  }, [filtered, page]);

  const openCreate = () => {
    const defaultYear =
      (yearFilter !== 'all' ? yearFilter : selectedYearId) ||
      academicYears.find((y) => y.status === 'active')?.id ||
      academicYears[0]?.id ||
      '';
    setEditing(null);
    setCYearId(defaultYear);
    setCName('');
    setCLevel(levelOptions[0] || 'Primaire');
    setCSection('');
    setCCapacity(30);
    setCHomeroomId('');
    setError(null);
    setDrawerOpen(true);
  };

  const openEdit = (cls: SchoolClassItem) => {
    setEditing(cls);
    setCYearId(cls.academic_year_id);
    setCName(cls.name);
    setCLevel(cls.level);
    setCSection(cls.section_group || '');
    setCCapacity(cls.max_capacity);
    setCHomeroomId(cls.homeroom_teacher_id || '');
    setError(null);
    setDrawerOpen(true);
  };

  const openRoster = async (cls: SchoolClassItem) => {
    setRosterOpen(true);
    setRosterLoading(true);
    setRoster(null);
    try {
      const data = await schoolAppApi.getClassRoster(cls.id);
      setRoster(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger la liste.');
      setRosterOpen(false);
    } finally {
      setRosterLoading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (editing) {
        await schoolAppApi.updateClass(editing.id, {
          name: cName.trim(),
          level: cLevel.trim(),
          sectionGroup: cSection.trim(),
          maxCapacity: Math.max(1, Number(cCapacity) || 30),
          homeroomTeacherId: cHomeroomId || null,
        });
        setNotice(`Classe « ${cName.trim()} » mise à jour.`);
      } else {
        await schoolAppApi.createClass({
          academicYearId: cYearId,
          name: cName.trim(),
          level: cLevel.trim(),
          sectionGroup: cSection.trim() || undefined,
          maxCapacity: Math.max(1, Number(cCapacity) || 30),
          homeroomTeacherId: cHomeroomId || null,
        });
        setNotice(`Classe « ${cName.trim()} » créée.`);
      }
      setDrawerOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (fmt: 'xlsx' | 'csv') => {
    try {
      await schoolAppApi.downloadClassesExport(fmt, yearFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export impossible.');
    }
  };

  const resetFilters = () => {
    setQ('');
    setYearFilter('all');
    setLevelFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const hasActiveFilters = Boolean(q || yearFilter !== 'all' || levelFilter !== 'all' || statusFilter !== 'all');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-bold text-[#0F172A]">Niveaux et classes</h2>
          <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
            {filtered.length} classe(s) sur {classes.length}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport('csv')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importer</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle classe</span>
            </button>
          </div>
        )}
      </div>

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Rechercher une classe, niveau ou professeur principal..."
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-1.5 focus:border-[#2563EB] focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={yearFilter}
          onChange={(e) => {
            setYearFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5"
        >
          <option value="all">Toutes les années</option>
          {academicYears.map((y) => (
            <option key={y.id} value={y.id}>{y.name}</option>
          ))}
        </select>
        <select
          value={levelFilter}
          onChange={(e) => {
            setLevelFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5"
        >
          <option value="all">Tous les niveaux</option>
          {levelOptions.map((lvl) => (
            <option key={lvl} value={lvl}>{lvl}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5"
        >
          <option value="all">Tous les statuts</option>
          <option value="active">Actives</option>
          <option value="archived">Archivées</option>
        </select>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réinitialiser</span>
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <SchoolEmptyState
          icon={BookOpen}
          title="Aucune classe trouvée"
          description={
            hasActiveFilters
              ? 'Aucune classe ne correspond à vos critères actuels.'
              : 'Créez votre première classe ou importez un fichier Excel pour structurer votre établissement.'
          }
          actionLabel={canEdit ? 'Nouvelle classe' : undefined}
          onAction={canEdit ? openCreate : undefined}
          secondaryLabel={hasActiveFilters ? 'Réinitialiser les filtres' : undefined}
          onSecondaryAction={hasActiveFilters ? resetFilters : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Niveau</th>
                  <th className="px-4 py-3">Classe</th>
                  <th className="px-4 py-3">Capacité</th>
                  <th className="px-4 py-3">Effectif</th>
                  <th className="px-4 py-3">Prof. principal</th>
                  <th className="px-4 py-3">Année scolaire</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right w-14">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((cls) => {
                  const pct = cls.max_capacity > 0 ? Math.min(100, Math.round((cls.enrolled_count / cls.max_capacity) * 100)) : 0;
                  const barColor =
                    pct >= 95 ? 'bg-[#DC2626]' : pct >= 80 ? 'bg-[#F59E0B]' : 'bg-[#16A34A]';
                  const yearArchived = cls.academic_year_status === 'archived';
                  return (
                    <tr
                      key={cls.id}
                      onClick={() => void openRoster(cls)}
                      className="hover:bg-slate-50/70 cursor-pointer"
                    >
                      <td className="px-4 py-3 text-slate-600">{cls.level}</td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[#0F172A]">{cls.name}</span>
                        {cls.section_group && (
                          <span className="ml-1.5 text-[11px] text-[#64748B]">({cls.section_group})</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                        {cls.max_capacity}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 min-w-[110px]">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-slate-700 w-10 text-right">
                            {cls.enrolled_count}/{cls.max_capacity}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {cls.homeroom_teacher_name || <span className="text-slate-400">Non assigné</span>}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{cls.academic_year_name}</td>
                      <td className="px-4 py-3">
                        <SchoolStatusText
                          tone={cls.status === 'active' ? 'success' : 'neutral'}
                          label={cls.status === 'active' ? 'Active' : 'Archivée'}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <SchoolContextMenu
                          items={[
                            {
                              label: 'Consulter la liste',
                              icon: Eye,
                              onClick: () => void openRoster(cls),
                            },
                            {
                              label: 'Modifier',
                              icon: Pencil,
                              hidden: !canEdit || yearArchived,
                              onClick: () => openEdit(cls),
                            },
                            {
                              label: cls.status === 'active' ? 'Archiver' : 'Réactiver',
                              icon: Archive,
                              hidden: !canEdit || yearArchived,
                              onClick: async () => {
                                setBusy(true);
                                setError(null);
                                try {
                                  await schoolAppApi.updateClass(cls.id, {
                                    status: cls.status === 'active' ? 'archived' : 'active',
                                  });
                                  setNotice(cls.status === 'active' ? 'Classe archivée.' : 'Classe réactivée.');
                                  await onRefresh();
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Erreur.');
                                } finally {
                                  setBusy(false);
                                }
                              },
                            },
                            {
                              label: 'Supprimer',
                              icon: Trash2,
                              tone: 'danger',
                              hidden: !canEdit || yearArchived,
                              onClick: () =>
                                setConfirmState({
                                  title: `Supprimer la classe ${cls.name} ?`,
                                  message:
                                    'La suppression est refusée si des élèves, affectations ou évaluations sont rattachés à cette classe.',
                                  confirmLabel: 'Supprimer',
                                  tone: 'danger',
                                  action: async () => {
                                    setBusy(true);
                                    setError(null);
                                    try {
                                      await schoolAppApi.deleteClass(cls.id);
                                      setNotice(`Classe « ${cls.name} » supprimée.`);
                                      await onRefresh();
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : 'Suppression impossible.');
                                    } finally {
                                      setBusy(false);
                                    }
                                  },
                                }),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <SchoolPagination
            page={page}
            pageSize={CLASSES_PAGE_SIZE}
            total={filtered.length}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Drawer Création / Édition Classe */}
      <SchoolDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? `Modifier ${editing.name}` : 'Nouvelle classe'}
        width="sm"
        footer={
          <>
            <button type="button" onClick={() => setDrawerOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="submit" form="class-drawer-form" disabled={busy} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </>
        }
      >
        <form id="class-drawer-form" onSubmit={handleSave} className="space-y-4 text-xs">
          {!editing && (
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Année scolaire *</span>
              <select required value={cYearId} onChange={(e) => setCYearId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="">Choisir une année</option>
                {academicYears.filter((y) => y.status !== 'archived').map((y) => (
                  <option key={y.id} value={y.id}>{y.name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Nom de la classe *</span>
            <input required value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Ex. CE1-A, 3ème B" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Niveau *</span>
              <input required list="school-levels-datalist" value={cLevel} onChange={(e) => setCLevel(e.target.value)} placeholder="Primaire" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              <datalist id="school-levels-datalist">
                {levelOptions.map((lvl) => <option key={lvl} value={lvl} />)}
              </datalist>
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Capacité max *</span>
              <input required type="number" min={1} max={150} value={cCapacity} onChange={(e) => setCCapacity(Number(e.target.value) || 30)} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Section / groupe (optionnel)</span>
            <input value={cSection} onChange={(e) => setCSection(e.target.value)} placeholder="Ex. International, A" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Professeur principal</span>
            <select value={cHomeroomId} onChange={(e) => setCHomeroomId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Non assigné</option>
              {teachers.filter((t) => t.status === 'active').map((t) => (
                <option key={t.id} value={t.id}>{t.last_name} {t.first_name}</option>
              ))}
            </select>
          </label>
        </form>
      </SchoolDrawer>

      {/* Drawer Liste de classe (roster) */}
      <SchoolDrawer
        open={rosterOpen}
        onClose={() => setRosterOpen(false)}
        title={roster ? `Classe ${roster.classInfo.name}` : 'Chargement...'}
        subtitle={roster ? `${roster.classInfo.level} · ${roster.classInfo.academic_year_name} · ${roster.students.length}/${roster.classInfo.max_capacity} élève(s)` : undefined}
        width="md"
      >
        {rosterLoading ? (
          <SchoolSkeletonTable rows={5} cols={3} />
        ) : roster ? (
          <div className="space-y-6 text-xs">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Équipe pédagogique ({roster.teachers.length})
              </p>
              {roster.teachers.length === 0 ? (
                <p className="text-[#64748B]">Aucun enseignant affecté.</p>
              ) : (
                <ul className="space-y-1.5">
                  {roster.teachers.map((t) => (
                    <li key={t.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                      <div>
                        <p className="font-semibold text-[#0F172A]">{t.last_name} {t.first_name}</p>
                        <p className="text-[11px] text-[#64748B]">{t.subject_name || t.specialty}</p>
                      </div>
                      {t.is_homeroom ? <SchoolStatusText tone="info" label="Prof. principal" /> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Élèves inscrits ({roster.students.length})
              </p>
              {roster.students.length === 0 ? (
                <p className="text-[#64748B]">Aucun élève inscrit dans cette classe.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {roster.students.map((s) => (
                    <li key={s.id} className="flex items-center justify-between px-3.5 py-2.5">
                      <div>
                        <p className="font-semibold text-[#0F172A]">{s.last_name} {s.first_name}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">{s.student_code}</p>
                      </div>
                      <SchoolStatusText
                        tone={s.enrollment_status === 'confirmee' ? 'success' : 'warning'}
                        label={s.enrollment_status === 'confirmee' ? 'Confirmée' : s.enrollment_status}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </SchoolDrawer>

      {/* Drawer Import */}
      <SchoolDrawer open={importOpen} onClose={() => setImportOpen(false)} title="Importer des classes" width="xl">
        <DataImportWizardView
          academicYears={academicYears}
          selectedYearId={yearFilter !== 'all' ? yearFilter : selectedYearId}
          lockedEntityType="classes"
          compact
          onImportCompleted={onRefresh}
        />
      </SchoolDrawer>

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

// =============================================================================
// 2. ÉLÈVES (Liste + Filtres persistants + Fiche 8 onglets)
// =============================================================================
export interface StudentFilterState {
  q: string;
  academicYearId: string;
  level: string;
  classId: string;
  status: string;
  enrollmentStatus: string;
  page: number;
}

export const DEFAULT_STUDENT_FILTERS: StudentFilterState = {
  q: '',
  academicYearId: 'all',
  level: 'all',
  classId: 'all',
  status: 'all',
  enrollmentStatus: 'all',
  page: 1,
};

const STUDENTS_PAGE_SIZE = 20;

interface StudentsViewProps {
  classes: SchoolClassItem[];
  academicYears: AcademicYearItem[];
  selectedYearId: string;
  schoolRole: SchoolRole;
  onRefreshParent: () => Promise<void>;
  initialDetailStudentId?: string;
  onNavigateContext?: (target: SchoolNavTarget) => void;
  filters?: StudentFilterState;
  onFiltersChange?: (next: StudentFilterState) => void;
}

const STUDENT_STATUS_META: Record<
  StudentListItem['status'],
  { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }
> = {
  active: { label: 'Actif', tone: 'success' },
  inactive: { label: 'Inactif', tone: 'warning' },
  graduated: { label: 'Diplômé', tone: 'info' },
  transferred: { label: 'Transféré', tone: 'neutral' },
  archived: { label: 'Archivé', tone: 'neutral' },
};

export function StudentsView({
  classes,
  academicYears,
  selectedYearId,
  schoolRole,
  onRefreshParent,
  initialDetailStudentId,
  filters: controlledFilters,
  onFiltersChange,
}: StudentsViewProps) {
  const canEdit = schoolRole === 'direction' || schoolRole === 'administration';
  const isDirection = schoolRole === 'direction';
  const isTeacher = schoolRole === 'enseignant';

  const [internalFilters, setInternalFilters] = useState<StudentFilterState>({
    ...DEFAULT_STUDENT_FILTERS,
    academicYearId: selectedYearId || 'all',
  });
  const filters = controlledFilters || internalFilters;
  const setFilters = useCallback(
    (updater: StudentFilterState | ((prev: StudentFilterState) => StudentFilterState)) => {
      const next = typeof updater === 'function' ? updater(filters) : updater;
      if (onFiltersChange) onFiltersChange(next);
      else setInternalFilters(next);
    },
    [filters, onFiltersChange]
  );

  const [items, setItems] = useState<StudentListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Vue détail 8 onglets
  const [detailId, setDetailId] = useState<string | null>(initialDetailStudentId || null);
  const [detailTab, setDetailTab] = useState('info');
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<StudentDetailResponse | null>(null);
  const [guardianProfiles, setGuardianProfiles] = useState<GuardianProfileItem[]>([]);
  const [linkProfileId, setLinkProfileId] = useState('');
  const [linkRel, setLinkRel] = useState('Parent');

  // Drawer création / édition
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<StudentListItem | null>(null);
  const [fFirst, setFFirst] = useState('');
  const [fLast, setFLast] = useState('');
  const [fBirth, setFBirth] = useState('');
  const [fGender, setFGender] = useState<'M' | 'F' | 'N'>('M');
  const [fInternal, setFInternal] = useState('');
  const [fNotes, setFNotes] = useState('');
  const [fClassId, setFClassId] = useState('');
  const [fGuardianName, setFGuardianName] = useState('');
  const [fGuardianRel, setFGuardianRel] = useState('Père');
  const [fGuardianPhone, setFGuardianPhone] = useState('');
  const [fGuardianEmail, setFGuardianEmail] = useState('');

  // Import Excel
  const [importOpen, setImportOpen] = useState(false);

  // Confirmation suppression
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'danger' | 'warning';
    action: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (initialDetailStudentId) {
      setDetailId(initialDetailStudentId);
      setDetailTab('info');
    }
  }, [initialDetailStudentId]);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await schoolAppApi.listStudents({
        q: filters.q.trim() || undefined,
        academicYearId: filters.academicYearId,
        level: filters.level,
        classId: filters.classId,
        status: filters.status,
        enrollmentStatus: filters.enrollmentStatus,
        page: filters.page,
        pageSize: STUDENTS_PAGE_SIZE,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les élèves.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadStudents(), 180);
    return () => window.clearTimeout(timer);
  }, [loadStudents]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      const data = await schoolAppApi.getStudentDetail(id);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger la fiche élève.');
      setDetailId(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (detailId) void loadDetail(detailId);
    else setDetail(null);
  }, [detailId, loadDetail]);

  useEffect(() => {
    if (detailId && detailTab === 'guardians' && canEdit && guardianProfiles.length === 0) {
      schoolAppApi
        .listGuardians({ pageSize: 200 })
        .then((r) => setGuardianProfiles(r.items))
        .catch(() => {});
    }
  }, [detailId, detailTab, canEdit, guardianProfiles.length]);

  const levelOptions = useMemo(() => {
    const set = new Set<string>();
    classes.forEach((c) => c.level && set.add(c.level));
    return Array.from(set).sort();
  }, [classes]);

  const classOptions = useMemo(() => {
    return classes.filter((c) => {
      if (filters.academicYearId !== 'all' && c.academic_year_id !== filters.academicYearId) return false;
      if (filters.level !== 'all' && c.level !== filters.level) return false;
      return true;
    });
  }, [classes, filters.academicYearId, filters.level]);

  const openCreate = () => {
    setEditing(null);
    setFFirst('');
    setFLast('');
    setFBirth('');
    setFGender('M');
    setFInternal('');
    setFNotes('');
    setFClassId('');
    setFGuardianName('');
    setFGuardianRel('Père');
    setFGuardianPhone('');
    setFGuardianEmail('');
    setError(null);
    setDrawerOpen(true);
  };

  const openEdit = (st: StudentListItem) => {
    setEditing(st);
    setFFirst(st.first_name);
    setFLast(st.last_name);
    setFBirth(st.birth_date || '');
    setFGender(st.gender || 'M');
    setFInternal(st.internal_number || '');
    setFNotes(st.notes_minimal || '');
    setFClassId('');
    setFGuardianName('');
    setFGuardianPhone('');
    setFGuardianEmail('');
    setError(null);
    setDrawerOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const guardianPayload =
        fGuardianName.trim() && fGuardianPhone.trim()
          ? {
              fullName: fGuardianName.trim(),
              relationship: fGuardianRel,
              phone: fGuardianPhone.trim(),
              email: fGuardianEmail.trim() || undefined,
              authorizedPickup: true,
            }
          : undefined;

      if (editing) {
        await schoolAppApi.updateStudent(editing.id, {
          firstName: fFirst.trim(),
          lastName: fLast.trim(),
          birthDate: fBirth || undefined,
          gender: fGender,
          internalNumber: fInternal.trim() || undefined,
          notesMinimal: fNotes.trim() || undefined,
          ...(guardianPayload ? { guardian: guardianPayload } : {}),
        });
        setNotice(`Fiche de ${fFirst.trim()} ${fLast.trim()} mise à jour.`);
        if (detailId === editing.id) await loadDetail(editing.id);
      } else {
        const activeYearId =
          selectedYearId || academicYears.find((y) => y.status === 'active')?.id || '';
        const chosenCls = classes.find((c) => c.id === fClassId);
        await schoolAppApi.createStudent({
          firstName: fFirst.trim(),
          lastName: fLast.trim(),
          birthDate: fBirth || undefined,
          gender: fGender,
          internalNumber: fInternal.trim() || undefined,
          notesMinimal: fNotes.trim() || undefined,
          guardian: guardianPayload,
          initialEnrollment:
            chosenCls && (chosenCls.academic_year_id || activeYearId)
              ? {
                  academicYearId: chosenCls.academic_year_id || activeYearId,
                  classId: chosenCls.id,
                  status: 'confirmee',
                }
              : undefined,
        });
        setNotice(`Élève ${fFirst.trim()} ${fLast.trim()} créé.`);
      }
      setDrawerOpen(false);
      await loadStudents();
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkGuardian = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !linkProfileId) return;
    setBusy(true);
    setError(null);
    try {
      await schoolAppApi.linkGuardianStudent(linkProfileId, {
        studentId: detail.student.id,
        relationship: linkRel,
      });
      setLinkProfileId('');
      setNotice('Responsable légal associé.');
      await loadDetail(detail.student.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Association impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkGuardian = async (profileId: string) => {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await schoolAppApi.unlinkGuardianStudent(profileId, detail.student.id);
      setNotice('Responsable dissocié.');
      await loadDetail(detail.student.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de dissocier.');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (fmt: 'xlsx' | 'csv') => {
    try {
      await schoolAppApi.downloadStudentsExport(fmt, {
        q: filters.q,
        status: filters.status,
        classId: filters.classId,
        level: filters.level,
        academicYearId: filters.academicYearId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export impossible.');
    }
  };

  const hasActiveFilters = Boolean(
    filters.q ||
      filters.academicYearId !== 'all' ||
      filters.level !== 'all' ||
      filters.classId !== 'all' ||
      filters.status !== 'all' ||
      filters.enrollmentStatus !== 'all'
  );

  // ================= VUE DÉTAIL 8 ONGLETS =================
  if (detailId) {
    const stu = detail?.student;
    const totalBilled = (detail?.charges || [])
      .filter((c) => c.status !== 'cancelled')
      .reduce((acc, c) => acc + (c.net_amount || 0), 0);
    const totalPaid = (detail?.charges || [])
      .filter((c) => c.status !== 'cancelled')
      .reduce((acc, c) => acc + (c.paid_amount || 0), 0);
    const remaining = Math.max(0, totalBilled - totalPaid);

    const linkedProfileIds = new Set((detail?.guardians || []).map((g) => g.profile_id).filter(Boolean));
    const availableProfiles = guardianProfiles.filter((p) => !linkedProfileIds.has(p.id));

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDetailId(null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Retour aux élèves</span>
            </button>
            <div className="min-w-0 text-xs text-[#64748B] truncate">
              <span>Élèves / </span>
              <span className="font-semibold text-[#0F172A]">
                {stu ? `${stu.last_name} ${stu.first_name}` : 'Chargement...'}
              </span>
            </div>
          </div>
          {stu && canEdit && (
            <button
              type="button"
              onClick={() => openEdit(stu)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Modifier la fiche</span>
            </button>
          )}
        </div>

        {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
        {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

        {detailLoading || !detail || !stu ? (
          <SchoolSkeletonTable rows={6} cols={4} />
        ) : (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] font-display font-bold text-base shrink-0">
                  {(stu.first_name[0] || '') + (stu.last_name[0] || '')}
                </div>
                <div>
                  <h2 className="text-base font-display font-bold text-[#0F172A]">
                    {stu.last_name} {stu.first_name}
                  </h2>
                  <p className="text-xs font-mono text-[#64748B] mt-0.5">
                    {stu.student_code}
                    {stu.internal_number ? ` · N° interne ${stu.internal_number}` : ''}
                    {stu.birth_date ? ` · Né(e) le ${formatDateShort(stu.birth_date)}` : ''}
                  </p>
                </div>
              </div>
              <SchoolStatusText
                tone={STUDENT_STATUS_META[stu.status]?.tone || 'neutral'}
                label={STUDENT_STATUS_META[stu.status]?.label || stu.status}
              />
            </section>

            <SchoolTabBar
              activeTab={detailTab}
              onChange={setDetailTab}
              tabs={[
                { id: 'info', label: 'Informations' },
                { id: 'schooling', label: 'Scolarité', count: detail.enrollments.length },
                { id: 'guardians', label: 'Responsables légaux', count: detail.guardians.length },
                { id: 'attendance', label: 'Absences', count: detail.attendanceRecords.length },
                { id: 'grades', label: 'Notes', count: detail.grades.length },
                ...(!isTeacher
                  ? [
                      { id: 'finance', label: 'Situation financière', count: detail.charges.length },
                      { id: 'documents', label: 'Documents', count: detail.documents.length },
                    ]
                  : []),
                { id: 'history', label: 'Historique', count: detail.history.length },
              ]}
            />

            <section className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
              {detailTab === 'info' && (
                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    { label: 'Matricule', value: stu.student_code, mono: true },
                    { label: 'Nom', value: stu.last_name },
                    { label: 'Prénom', value: stu.first_name },
                    { label: 'Date de naissance', value: stu.birth_date ? formatDateShort(stu.birth_date) : '—' },
                    { label: 'Genre', value: stu.gender === 'M' ? 'Garçon' : stu.gender === 'F' ? 'Fille' : 'Non précisé' },
                    { label: 'Numéro interne', value: stu.internal_number || '—', mono: true },
                    { label: 'Statut', value: STUDENT_STATUS_META[stu.status]?.label || stu.status },
                    { label: 'Créé le', value: formatDateShort(stu.created_at) },
                    { label: 'Remarques', value: stu.notes_minimal || '—' },
                  ].map((f) => (
                    <div key={f.label} className="rounded-lg border border-slate-100 bg-[#F8FAFC] p-3.5">
                      <dt className="text-[11px] text-[#64748B]">{f.label}</dt>
                      <dd className={`mt-1 font-semibold text-[#0F172A] ${f.mono ? 'font-mono' : ''}`}>
                        {f.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              {detailTab === 'schooling' && (
                detail.enrollments.length === 0 ? (
                  <p className="text-[#64748B]">Aucune inscription enregistrée pour cet élève.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                        <tr>
                          <th className="py-2.5 pr-4">Année</th>
                          <th className="py-2.5 px-4">Classe</th>
                          <th className="py-2.5 px-4">Niveau</th>
                          <th className="py-2.5 px-4">Type</th>
                          <th className="py-2.5 px-4">Statut</th>
                          <th className="py-2.5 pl-4">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.enrollments.map((en) => (
                          <tr key={en.id}>
                            <td className="py-2.5 pr-4 font-mono">{en.academic_year_name}</td>
                            <td className="py-2.5 px-4 font-semibold text-[#0F172A]">{en.class_name}</td>
                            <td className="py-2.5 px-4 text-slate-600">{en.class_level}</td>
                            <td className="py-2.5 px-4 text-slate-600">{en.enrollment_type}</td>
                            <td className="py-2.5 px-4">
                              <SchoolStatusText
                                tone={en.status === 'confirmee' ? 'success' : en.status === 'annulee' ? 'danger' : 'warning'}
                                label={en.status === 'confirmee' ? 'Confirmée' : en.status === 'en_attente' ? 'En attente' : en.status === 'annulee' ? 'Annulée' : 'Brouillon'}
                              />
                            </td>
                            <td className="py-2.5 pl-4 font-mono text-slate-500">{formatDateShort(en.enrolled_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {detailTab === 'guardians' && (
                <div className="space-y-4">
                  {detail.guardians.length === 0 ? (
                    <p className="text-[#64748B]">Aucun responsable légal rattaché.</p>
                  ) : (
                    <ul className="space-y-2">
                      {detail.guardians.map((g) => (
                        <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
                          <div>
                            <p className="font-semibold text-[#0F172A]">
                              {g.full_name} <span className="font-normal text-[#64748B]">({g.relationship})</span>
                            </p>
                            <p className="text-[11px] font-mono text-[#64748B] mt-0.5">
                              {g.phone}{g.email ? ` · ${g.email}` : ''}
                            </p>
                          </div>
                          {canEdit && g.profile_id && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleUnlinkGuardian(g.profile_id!)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-medium text-[#DC2626] hover:bg-red-50 cursor-pointer"
                            >
                              <Unlink className="w-3 h-3" />
                              <span>Dissocier</span>
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {canEdit && (
                    <form onSubmit={handleLinkGuardian} className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
                      <p className="font-semibold text-[#0F172A]">Associer un responsable légal existant</p>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <select required value={linkProfileId} onChange={(e) => setLinkProfileId(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
                          <option value="">Choisir dans l’annuaire...</option>
                          {availableProfiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.full_name} — {p.phone} {p.email ? `(${p.email})` : ''}
                            </option>
                          ))}
                        </select>
                        <input value={linkRel} onChange={(e) => setLinkRel(e.target.value)} placeholder="Lien (Père, Mère...)" className="rounded-lg border border-slate-300 bg-white px-3 py-2" />
                        <button type="submit" disabled={busy || !linkProfileId} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Associer</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {detailTab === 'attendance' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                      <p className="text-[11px] text-[#64748B]">Présences</p>
                      <p className="text-lg font-mono font-bold text-[#16A34A]">{detail.attendanceSummary?.present_count ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                      <p className="text-[11px] text-[#64748B]">Absences</p>
                      <p className="text-lg font-mono font-bold text-[#DC2626]">{detail.attendanceSummary?.absent_count ?? 0}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                      <p className="text-[11px] text-[#64748B]">Retards</p>
                      <p className="text-lg font-mono font-bold text-[#F59E0B]">{detail.attendanceSummary?.late_count ?? 0}</p>
                    </div>
                  </div>
                  {detail.attendanceRecords.length === 0 ? (
                    <p className="text-[#64748B]">Aucun pointage enregistré.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                          <tr>
                            <th className="py-2 pr-4">Date</th>
                            <th className="py-2 px-4">Classe</th>
                            <th className="py-2 px-4">Statut</th>
                            <th className="py-2 px-4">Motif</th>
                            <th className="py-2 pl-4">Justifié</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detail.attendanceRecords.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2 pr-4 font-mono">{formatDateShort(r.attendance_date)}</td>
                              <td className="py-2 px-4">{r.class_name || '—'}</td>
                              <td className="py-2 px-4">
                                <SchoolStatusText
                                  tone={r.status === 'present' ? 'success' : r.status === 'absent' ? 'danger' : 'warning'}
                                  label={r.status === 'present' ? 'Présent' : r.status === 'absent' ? 'Absent' : 'Retard'}
                                />
                              </td>
                              <td className="py-2 px-4 text-slate-600">{r.reason || '—'}</td>
                              <td className="py-2 pl-4">{r.justified ? 'Oui' : 'Non'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'grades' && (
                detail.grades.length === 0 ? (
                  <p className="text-[#64748B]">Aucune note enregistrée.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pr-4">Matière</th>
                          <th className="py-2 px-4">Évaluation</th>
                          <th className="py-2 px-4">Période</th>
                          <th className="py-2 px-4">Note</th>
                          <th className="py-2 pl-4">Coeff.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.grades.map((g) => (
                          <tr key={g.id}>
                            <td className="py-2 pr-4 font-semibold text-[#0F172A]">{g.subject_name || '—'}</td>
                            <td className="py-2 px-4">{g.assessment_title}</td>
                            <td className="py-2 px-4 text-slate-600">{g.term_name || '—'}</td>
                            <td className="py-2 px-4 font-mono font-semibold">
                              {g.absent ? 'Absent' : g.score !== null ? `${g.score} / ${g.max_score || 20}` : '—'}
                            </td>
                            <td className="py-2 pl-4 font-mono">{g.coefficient}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {detailTab === 'finance' && !isTeacher && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                      <p className="text-[11px] text-[#64748B]">Total facturé</p>
                      <p className="text-base font-mono font-bold text-[#0F172A]">{formatCurrencyMad(totalBilled)}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                      <p className="text-[11px] text-[#64748B]">Total réglé</p>
                      <p className="text-base font-mono font-bold text-[#16A34A]">{formatCurrencyMad(totalPaid)}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                      <p className="text-[11px] text-[#64748B]">Reste à payer</p>
                      <p className="text-base font-mono font-bold text-[#DC2626]">{formatCurrencyMad(remaining)}</p>
                    </div>
                  </div>
                  {detail.charges.length === 0 ? (
                    <p className="text-[#64748B]">Aucune échéance enregistrée.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                          <tr>
                            <th className="py-2 pr-4">Libellé</th>
                            <th className="py-2 px-4">Échéance</th>
                            <th className="py-2 px-4">Net</th>
                            <th className="py-2 px-4">Payé</th>
                            <th className="py-2 pl-4">Statut</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detail.charges.map((c) => (
                            <tr key={c.id}>
                              <td className="py-2 pr-4 font-semibold text-[#0F172A]">{c.label}</td>
                              <td className="py-2 px-4 font-mono">{formatDateShort(c.due_date)}</td>
                              <td className="py-2 px-4 font-mono">{formatCurrencyMad(c.net_amount)}</td>
                              <td className="py-2 px-4 font-mono">{formatCurrencyMad(c.paid_amount)}</td>
                              <td className="py-2 pl-4">
                                <SchoolStatusText
                                  tone={c.status === 'paid' ? 'success' : c.status === 'partial' ? 'warning' : c.status === 'cancelled' ? 'neutral' : 'danger'}
                                  label={c.status === 'paid' ? 'Payée' : c.status === 'partial' ? 'Partielle' : c.status === 'cancelled' ? 'Annulée' : 'Impayée'}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'documents' && !isTeacher && (
                detail.documents.length === 0 ? (
                  <p className="text-[#64748B]">Aucun document généré pour cet élève.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {detail.documents.map((doc) => (
                      <li key={doc.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="font-semibold text-[#0F172A]">{doc.title}</p>
                          <p className="text-[11px] font-mono text-[#64748B]">{doc.reference_code} · {doc.document_type}</p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">{formatDateShort(doc.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )
              )}

              {detailTab === 'history' && (
                detail.history.length === 0 ? (
                  <p className="text-[#64748B]">Aucun événement enregistré.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {detail.history.map((h) => (
                      <li key={h.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div>
                          <p className="text-[#0F172A]">{h.summary}</p>
                          <p className="text-[11px] text-[#64748B]">{h.actor_email} · {h.action}</p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0">{formatDateShort(h.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </section>
          </>
        )}
      </div>
    );
  }

  // ================= FILTRES RÉUTILISABLES (DESKTOP + DRAWER MOBILE) =================
  const renderFilterSelects = () => (
    <>
      <select
        value={filters.academicYearId}
        onChange={(e) => setFilters((p) => ({ ...p, academicYearId: e.target.value, classId: 'all', page: 1 }))}
        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
      >
        <option value="all">Toutes les années</option>
        {academicYears.map((y) => (
          <option key={y.id} value={y.id}>{y.name}</option>
        ))}
      </select>
      <select
        value={filters.level}
        onChange={(e) => setFilters((p) => ({ ...p, level: e.target.value, classId: 'all', page: 1 }))}
        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
      >
        <option value="all">Tous les niveaux</option>
        {levelOptions.map((lvl) => (
          <option key={lvl} value={lvl}>{lvl}</option>
        ))}
      </select>
      <select
        value={filters.classId}
        onChange={(e) => setFilters((p) => ({ ...p, classId: e.target.value, page: 1 }))}
        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
      >
        <option value="all">Toutes les classes</option>
        {classOptions.map((c) => (
          <option key={c.id} value={c.id}>{c.name} ({c.level})</option>
        ))}
      </select>
      <select
        value={filters.status}
        onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value, page: 1 }))}
        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
      >
        <option value="all">Tous les statuts</option>
        <option value="active">Actif</option>
        <option value="inactive">Inactif</option>
        <option value="graduated">Diplômé</option>
        <option value="transferred">Transféré</option>
        <option value="archived">Archivé</option>
      </select>
      <select
        value={filters.enrollmentStatus}
        onChange={(e) => setFilters((p) => ({ ...p, enrollmentStatus: e.target.value, page: 1 }))}
        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
      >
        <option value="all">Inscription : toutes</option>
        <option value="confirmee">Confirmée</option>
        <option value="en_attente">En attente</option>
        <option value="brouillon">Brouillon</option>
      </select>
    </>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-bold text-[#0F172A]">Répertoire des élèves</h2>
          <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
            {total} résultat(s)
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport('csv')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importer</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvel élève</span>
            </button>
          </div>
        )}
      </div>

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      {/* Barre de recherche & filtres */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={filters.q}
            onChange={(e) => setFilters((p) => ({ ...p, q: e.target.value, page: 1 }))}
            placeholder="Rechercher par nom, prénom, matricule..."
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-1.5 focus:border-[#2563EB] focus:bg-white focus:outline-none"
          />
        </div>
        <div className="hidden lg:flex flex-wrap items-center gap-2">{renderFilterSelects()}</div>
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Filtres</span>
        </button>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => setFilters({ ...DEFAULT_STUDENT_FILTERS })}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réinitialiser</span>
          </button>
        )}
      </div>

      {loading ? (
        <SchoolSkeletonTable rows={7} cols={8} />
      ) : items.length === 0 ? (
        <SchoolEmptyState
          icon={GraduationCap}
          title="Aucun élève trouvé"
          description={
            hasActiveFilters
              ? 'Modifiez ou réinitialisez vos filtres pour élargir la recherche.'
              : 'Ajoutez votre premier élève ou importez un fichier Excel pour alimenter le répertoire.'
          }
          actionLabel={canEdit ? 'Nouvel élève' : undefined}
          onAction={canEdit ? openCreate : undefined}
          secondaryLabel={hasActiveFilters ? 'Réinitialiser' : undefined}
          onSecondaryAction={hasActiveFilters ? () => setFilters({ ...DEFAULT_STUDENT_FILTERS }) : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Matricule</th>
                  <th className="px-4 py-3">Nom</th>
                  <th className="px-4 py-3">Prénom</th>
                  <th className="px-4 py-3">Niveau</th>
                  <th className="px-4 py-3">Classe</th>
                  <th className="px-4 py-3">Année scolaire</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right w-14">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((st) => {
                  const meta = STUDENT_STATUS_META[st.status] || { label: st.status, tone: 'neutral' as const };
                  return (
                    <tr
                      key={st.id}
                      onClick={() => {
                        setDetailId(st.id);
                        setDetailTab('info');
                      }}
                      className="hover:bg-slate-50/70 cursor-pointer"
                    >
                      <td className="px-4 py-3 font-mono text-slate-600">{st.student_code}</td>
                      <td className="px-4 py-3 font-semibold text-[#0F172A]">{st.last_name}</td>
                      <td className="px-4 py-3 text-slate-800">{st.first_name}</td>
                      <td className="px-4 py-3 text-slate-600">{st.current_level || '—'}</td>
                      <td className="px-4 py-3 text-slate-800 font-medium">{st.current_class_name || '—'}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{st.current_academic_year_name || '—'}</td>
                      <td className="px-4 py-3">
                        <SchoolStatusText tone={meta.tone} label={meta.label} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <SchoolContextMenu
                          items={[
                            {
                              label: 'Consulter la fiche',
                              icon: Eye,
                              onClick: () => {
                                setDetailId(st.id);
                                setDetailTab('info');
                              },
                            },
                            {
                              label: 'Modifier',
                              icon: Pencil,
                              hidden: !canEdit,
                              onClick: () => openEdit(st),
                            },
                            {
                              label: st.status === 'archived' ? 'Réactiver' : 'Archiver',
                              icon: Archive,
                              hidden: !canEdit,
                              onClick: async () => {
                                setBusy(true);
                                setError(null);
                                try {
                                  await schoolAppApi.updateStudent(st.id, {
                                    status: st.status === 'archived' ? 'active' : 'archived',
                                  });
                                  setNotice(st.status === 'archived' ? 'Élève réactivé.' : 'Élève archivé.');
                                  await loadStudents();
                                  await onRefreshParent();
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'Erreur.');
                                } finally {
                                  setBusy(false);
                                }
                              },
                            },
                            {
                              label: 'Supprimer',
                              icon: Trash2,
                              tone: 'danger',
                              hidden: !isDirection,
                              onClick: () =>
                                setConfirmState({
                                  title: `Supprimer ${st.last_name} ${st.first_name} ?`,
                                  message:
                                    'La suppression définitive est bloquée si cet élève possède des inscriptions, notes, absences ou paiements enregistrés.',
                                  confirmLabel: 'Supprimer',
                                  tone: 'danger',
                                  action: async () => {
                                    setBusy(true);
                                    setError(null);
                                    try {
                                      await schoolAppApi.deleteStudent(st.id);
                                      setNotice('Élève supprimé.');
                                      await loadStudents();
                                      await onRefreshParent();
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : 'Suppression impossible.');
                                    } finally {
                                      setBusy(false);
                                    }
                                  },
                                }),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <SchoolPagination
            page={filters.page}
            pageSize={STUDENTS_PAGE_SIZE}
            total={total}
            onPageChange={(p) => setFilters((prev) => ({ ...prev, page: p }))}
          />
        </div>
      )}

      {/* Drawer Filtres mobile */}
      <SchoolDrawer
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title="Filtrer les élèves"
        width="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setFilters({ ...DEFAULT_STUDENT_FILTERS });
                setMobileFiltersOpen(false);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Réinitialiser
            </button>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Appliquer
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3">{renderFilterSelects()}</div>
      </SchoolDrawer>

      {/* Drawer Création / Édition Élève */}
      <SchoolDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? `Modifier ${editing.last_name} ${editing.first_name}` : 'Nouvel élève'}
        width="md"
        footer={
          <>
            <button type="button" onClick={() => setDrawerOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="submit" form="student-drawer-form" disabled={busy} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </>
        }
      >
        <form id="student-drawer-form" onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Nom *</span>
              <input required value={fLast} onChange={(e) => setFLast(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Prénom *</span>
              <input required value={fFirst} onChange={(e) => setFFirst(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Date de naissance</span>
              <input type="date" value={fBirth} onChange={(e) => setFBirth(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Genre</span>
              <select value={fGender} onChange={(e) => setFGender(e.target.value as 'M' | 'F' | 'N')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="M">Garçon</option>
                <option value="F">Fille</option>
                <option value="N">Non précisé</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Numéro interne (Massar / dossier)</span>
            <input value={fInternal} onChange={(e) => setFInternal(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
          </label>
          {!editing && (
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Classe d’inscription initiale (optionnel)</span>
              <select value={fClassId} onChange={(e) => setFClassId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="">Inscrire plus tard</option>
                {classes.filter((c) => c.status === 'active').map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.level} — {c.academic_year_name})</option>
                ))}
              </select>
            </label>
          )}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <p className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
              <Users className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Responsable légal principal (optionnel)</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input placeholder="Nom complet du parent" value={fGuardianName} onChange={(e) => setFGuardianName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
              <select value={fGuardianRel} onChange={(e) => setFGuardianRel(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="Père">Père</option>
                <option value="Mère">Mère</option>
                <option value="Tuteur">Tuteur légal</option>
                <option value="Parent">Autre</option>
              </select>
              <input placeholder="Téléphone" value={fGuardianPhone} onChange={(e) => setFGuardianPhone(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 font-mono" />
              <input type="email" placeholder="Email" value={fGuardianEmail} onChange={(e) => setFGuardianEmail(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
            </div>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Remarques</span>
            <textarea rows={2} value={fNotes} onChange={(e) => setFNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
        </form>
      </SchoolDrawer>

      {/* Drawer Import */}
      <SchoolDrawer open={importOpen} onClose={() => setImportOpen(false)} title="Importer des élèves" width="xl">
        <DataImportWizardView
          academicYears={academicYears}
          selectedYearId={filters.academicYearId !== 'all' ? filters.academicYearId : selectedYearId}
          lockedEntityType="students"
          compact
          onImportCompleted={async () => {
            await loadStudents();
            await onRefreshParent();
          }}
        />
      </SchoolDrawer>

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
