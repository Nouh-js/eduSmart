import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  Download,
  Layers,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { pedagogyApi } from '../../services/pedagogyApi';
import { schoolAppApi } from '../../services/schoolAppApi';
import type { DetailedSubjectItem } from '../../types/pedagogy';
import type { SchoolRole } from '../../types/saas';
import type {
  AcademicYearItem,
  AssignmentListItem,
  SchoolClassItem,
  SchoolNavTarget,
  TeacherItem,
} from '../../types/schoolApp';
import { DataImportWizardView } from './DataImportWizardView';
import {
  SchoolConfirmModal,
  SchoolContextMenu,
  SchoolDrawer,
  SchoolEmptyState,
  SchoolSkeletonTable,
  SchoolStatusText,
  SchoolTabBar,
  SchoolToastBanner,
} from './ui/SchoolUiPrimitives';

export type SubjectsAndAssignmentsTab = 'subjects' | 'coefficients' | 'assignments';

interface SubjectsAndAssignmentsViewProps {
  initialTab?: SubjectsAndAssignmentsTab;
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  teachers: TeacherItem[];
  selectedYearId: string;
  levels?: string[];
  role: SchoolRole;
  onRefreshParent?: () => Promise<void>;
  onNavigate?: (target: SchoolNavTarget) => void;
}

export function SubjectsAndAssignmentsView({
  initialTab = 'subjects',
  academicYears,
  classes,
  teachers,
  selectedYearId,
  levels = [],
  role,
  onRefreshParent,
}: SubjectsAndAssignmentsViewProps) {
  const canEdit = role === 'direction' || role === 'administration';

  const [tab, setTab] = useState<SubjectsAndAssignmentsTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [subjects, setSubjects] = useState<DetailedSubjectItem[]>([]);
  const [assignments, setAssignments] = useState<AssignmentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filtres Matières
  const [subQ, setSubQ] = useState('');
  const [subLevel, setSubLevel] = useState('all');
  const [subStatus, setSubStatus] = useState('all');

  // Filtres Coefficients & Affectations
  const [filterYearId, setFilterYearId] = useState(selectedYearId || 'all');
  const [filterClassId, setFilterClassId] = useState('all');
  const [filterTeacherId, setFilterTeacherId] = useState('all');
  const [filterSubjectId, setFilterSubjectId] = useState('all');

  // Drawer Matière (création / édition)
  const [subjectDrawerOpen, setSubjectDrawerOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<DetailedSubjectItem | null>(null);
  const [sName, setSName] = useState('');
  const [sCode, setSCode] = useState('');
  const [sLevel, setSLevel] = useState('Tronc commun');
  const [sCoeff, setSCoeff] = useState(2);
  const [sDesc, setSDesc] = useState('');
  const [sTeacherId, setSTeacherId] = useState('');

  // Drawer Coefficient
  const [coeffDrawerOpen, setCoeffDrawerOpen] = useState(false);
  const [cSubjectId, setCSubjectId] = useState('');
  const [cClassId, setCClassId] = useState('');
  const [cTeacherId, setCTeacherId] = useState('');
  const [cValue, setCValue] = useState(2);

  // Drawer Affectation
  const [assignDrawerOpen, setAssignDrawerOpen] = useState(false);
  const [aTeacherId, setATeacherId] = useState('');
  const [aClassId, setAClassId] = useState('');
  const [aSubjectId, setASubjectId] = useState('');
  const [aHomeroom, setAHomeroom] = useState(false);

  // Drawer Import Excel
  const [importEntity, setImportEntity] = useState<'subjects' | 'assignments' | null>(null);

  // Confirmation
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'danger' | 'warning';
    action: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (selectedYearId && filterYearId === 'all') {
      setFilterYearId(selectedYearId);
    }
  }, [selectedYearId, filterYearId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const yearParam = filterYearId !== 'all' ? filterYearId : undefined;
      const [subRes, asgRes] = await Promise.all([
        pedagogyApi.listSubjects({ academicYearId: yearParam }),
        schoolAppApi.listAssignments({
          academicYearId: yearParam,
          classId: filterClassId !== 'all' ? filterClassId : undefined,
          teacherId: filterTeacherId !== 'all' ? filterTeacherId : undefined,
          subjectId: filterSubjectId !== 'all' ? filterSubjectId : undefined,
        }),
      ]);
      setSubjects(subRes.items);
      setAssignments(asgRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les données.');
    } finally {
      setLoading(false);
    }
  }, [filterYearId, filterClassId, filterTeacherId, filterSubjectId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const levelOptions = useMemo(() => {
    const set = new Set<string>(levels.filter(Boolean));
    subjects.forEach((s) => s.level && set.add(s.level));
    classes.forEach((c) => c.level && set.add(c.level));
    return Array.from(set).sort();
  }, [levels, subjects, classes]);

  const filteredSubjects = useMemo(() => {
    const q = subQ.trim().toLowerCase();
    return subjects.filter((s) => {
      if (subLevel !== 'all' && s.level !== subLevel) return false;
      if (subStatus !== 'all' && s.status !== subStatus) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subjects, subQ, subLevel, subStatus]);

  const coefficientRows = useMemo(() => {
    const rows: Array<{
      key: string;
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      classId: string;
      className: string;
      classLevel: string;
      academicYearId: string;
      academicYearName: string;
      coefficient: number;
      teacherId: string | null;
      teacherName: string | null;
    }> = [];
    const yearMap = new Map(academicYears.map((y) => [y.id, y.name]));
    for (const s of subjects) {
      for (const a of s.assignments || []) {
        if (filterYearId !== 'all' && a.academic_year_id !== filterYearId) continue;
        if (filterClassId !== 'all' && a.class_id !== filterClassId) continue;
        if (filterSubjectId !== 'all' && s.id !== filterSubjectId) continue;
        rows.push({
          key: a.id || `${s.id}-${a.class_id}-${a.academic_year_id}`,
          subjectId: s.id,
          subjectName: s.name,
          subjectCode: s.code,
          classId: a.class_id,
          className: a.class_name,
          classLevel: a.class_level,
          academicYearId: a.academic_year_id,
          academicYearName: yearMap.get(a.academic_year_id) || '—',
          coefficient: a.coefficient ?? s.coefficient ?? 1,
          teacherId: a.teacher_id,
          teacherName: a.teacher_name,
        });
      }
    }
    return rows.sort((a, b) => a.className.localeCompare(b.className) || a.subjectName.localeCompare(b.subjectName));
  }, [subjects, academicYears, filterYearId, filterClassId, filterSubjectId]);

  const openCreateSubject = () => {
    setEditingSubject(null);
    setSName('');
    setSCode('');
    setSLevel(levelOptions[0] || 'Tronc commun');
    setSCoeff(2);
    setSDesc('');
    setSTeacherId('');
    setError(null);
    setSubjectDrawerOpen(true);
  };

  const openEditSubject = (s: DetailedSubjectItem) => {
    setEditingSubject(s);
    setSName(s.name);
    setSCode(s.code);
    setSLevel(s.level);
    setSCoeff(s.coefficient || 1);
    setSDesc(s.description || '');
    setSTeacherId(s.teacher_id || '');
    setError(null);
    setSubjectDrawerOpen(true);
  };

  const handleSaveSubject = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (editingSubject) {
        await pedagogyApi.updateSubject(editingSubject.id, {
          name: sName.trim(),
          code: sCode.trim() || undefined,
          level: sLevel.trim(),
          coefficient: Number(sCoeff) || 1,
          description: sDesc.trim(),
          teacherId: sTeacherId || null,
        });
        setNotice(`Matière « ${sName.trim()} » mise à jour.`);
      } else {
        await pedagogyApi.createSubject({
          name: sName.trim(),
          code: sCode.trim() || undefined,
          level: sLevel.trim(),
          coefficient: Number(sCoeff) || 1,
          description: sDesc.trim() || undefined,
          teacherId: sTeacherId || null,
          academicYearId: selectedYearId || null,
        });
        setNotice(`Matière « ${sName.trim()} » créée.`);
      }
      setSubjectDrawerOpen(false);
      await loadData();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’enregistrement.');
    } finally {
      setBusy(false);
    }
  };

  const openEditCoeff = (preset?: {
    subjectId: string;
    classId: string;
    teacherId: string | null;
    coefficient: number;
  }) => {
    setCSubjectId(preset?.subjectId || subjects[0]?.id || '');
    setCClassId(preset?.classId || classes[0]?.id || '');
    setCTeacherId(preset?.teacherId || '');
    setCValue(preset?.coefficient ?? 2);
    setError(null);
    setCoeffDrawerOpen(true);
  };

  const handleSaveCoeff = async (e: FormEvent) => {
    e.preventDefault();
    const cls = classes.find((c) => c.id === cClassId);
    const yearId = cls?.academic_year_id || (filterYearId !== 'all' ? filterYearId : selectedYearId);
    if (!cSubjectId || !cClassId || !yearId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await pedagogyApi.assignSubjectToClass(cSubjectId, {
        academicYearId: yearId,
        classId: cClassId,
        teacherId: cTeacherId || null,
        coefficient: Number(cValue) || 1,
      });
      setCoeffDrawerOpen(false);
      setNotice('Coefficient enregistré.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de modifier le coefficient.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAssignment = async (e: FormEvent) => {
    e.preventDefault();
    if (!aTeacherId || !aClassId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.createAssignment({
        teacherId: aTeacherId,
        classId: aClassId,
        subjectId: aSubjectId || null,
        isHomeroom: aHomeroom,
      });
      setAssignDrawerOpen(false);
      setATeacherId('');
      setAClassId('');
      setASubjectId('');
      setAHomeroom(false);
      setNotice('Affectation pédagogique ajoutée.');
      await loadData();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer l’affectation.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportSubjects = async (fmt: 'xlsx' | 'csv') => {
    try {
      await schoolAppApi.downloadSubjectsExport(fmt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export impossible.');
    }
  };

  const yearScopedClasses =
    filterYearId === 'all' ? classes : classes.filter((c) => c.academic_year_id === filterYearId);

  const resetFilters = () => {
    setSubQ('');
    setSubLevel('all');
    setSubStatus('all');
    setFilterClassId('all');
    setFilterTeacherId('all');
    setFilterSubjectId('all');
  };

  return (
    <div className="space-y-5">
      {/* Onglets */}
      <SchoolTabBar
        activeTab={tab}
        onChange={(id) => setTab(id as SubjectsAndAssignmentsTab)}
        tabs={[
          { id: 'subjects', label: 'Matières', count: subjects.length },
          { id: 'coefficients', label: 'Coefficients par classe', count: coefficientRows.length },
          { id: 'assignments', label: 'Affectations pédagogiques', count: assignments.length },
        ]}
      />

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      {/* ================= TAB 1 : MATIÈRES ================= */}
      {tab === 'subjects' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#64748B]">
              {filteredSubjects.length} matière(s) affichée(s) — référentiel partagé avec la pédagogie et les bulletins.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleExportSubjects('xlsx')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportSubjects('csv')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportEntity('subjects')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Importer</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateSubject}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nouvelle matière</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={subQ}
                onChange={(e) => setSubQ(e.target.value)}
                placeholder="Rechercher par nom ou code..."
                className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-1.5 focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={subLevel}
              onChange={(e) => setSubLevel(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            >
              <option value="all">Tous les niveaux</option>
              {levelOptions.map((lvl) => (
                <option key={lvl} value={lvl}>{lvl}</option>
              ))}
            </select>
            <select
              value={subStatus}
              onChange={(e) => setSubStatus(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            >
              <option value="all">Tous les statuts</option>
              <option value="active">Actives</option>
              <option value="archived">Archivées</option>
            </select>
            {(subQ || subLevel !== 'all' || subStatus !== 'all') && (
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

          {loading ? (
            <SchoolSkeletonTable rows={5} cols={6} />
          ) : filteredSubjects.length === 0 ? (
            <SchoolEmptyState
              icon={Layers}
              title="Aucune matière trouvée"
              description="Créez vos disciplines ou ajustez vos filtres de recherche."
              actionLabel={canEdit ? 'Nouvelle matière' : undefined}
              onAction={canEdit ? openCreateSubject : undefined}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Matière</th>
                      <th className="px-4 py-3">Niveau</th>
                      <th className="px-4 py-3">Coeff. par défaut</th>
                      <th className="px-4 py-3">Classes affectées</th>
                      <th className="px-4 py-3">Statut</th>
                      <th className="px-4 py-3 text-right w-14">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSubjects.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-slate-600">{s.code}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#0F172A]">{s.name}</p>
                          {s.responsible_teacher_name && (
                            <p className="text-[11px] text-[#64748B]">Référent : {s.responsible_teacher_name}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{s.level || '—'}</td>
                        <td className="px-4 py-3 font-mono tabular-nums font-semibold text-[#0F172A]">
                          {s.coefficient ?? 1}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-600">
                          {s.assignments?.length ?? 0}
                        </td>
                        <td className="px-4 py-3">
                          <SchoolStatusText
                            tone={s.status === 'active' ? 'success' : 'neutral'}
                            label={s.status === 'active' ? 'Active' : 'Archivée'}
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <SchoolContextMenu
                            items={[
                              {
                                label: 'Modifier',
                                icon: Pencil,
                                hidden: !canEdit,
                                onClick: () => openEditSubject(s),
                              },
                              {
                                label: s.status === 'active' ? 'Archiver' : 'Réactiver',
                                icon: Archive,
                                hidden: !canEdit,
                                onClick: async () => {
                                  setBusy(true);
                                  setError(null);
                                  try {
                                    await pedagogyApi.updateSubject(s.id, {
                                      status: s.status === 'active' ? 'archived' : 'active',
                                    });
                                    setNotice(
                                      s.status === 'active' ? 'Matière archivée.' : 'Matière réactivée.'
                                    );
                                    await loadData();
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
                                hidden: !canEdit,
                                onClick: () =>
                                  setConfirmState({
                                    title: `Supprimer « ${s.name} » ?`,
                                    message:
                                      'La suppression est refusée si cette matière est référencée par des évaluations, affectations, devoirs ou séances d’emploi du temps.',
                                    confirmLabel: 'Supprimer',
                                    tone: 'danger',
                                    action: async () => {
                                      setBusy(true);
                                      setError(null);
                                      try {
                                        await pedagogyApi.deleteSubject(s.id);
                                        setNotice(`Matière « ${s.name} » supprimée.`);
                                        await loadData();
                                        if (onRefreshParent) await onRefreshParent();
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
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 2 : COEFFICIENTS ================= */}
      {tab === 'coefficients' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#64748B]">
              Les coefficients sont verrouillés dès qu’une évaluation ou un bulletin est validé pour le couple classe / matière.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => openEditCoeff()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Définir un coefficient</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
            <select value={filterYearId} onChange={(e) => setFilterYearId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
              <option value="all">Toutes les années</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
            <select value={filterClassId} onChange={(e) => setFilterClassId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
              <option value="all">Toutes les classes</option>
              {yearScopedClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.level})</option>
              ))}
            </select>
            <select value={filterSubjectId} onChange={(e) => setFilterSubjectId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
              <option value="all">Toutes les matières</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <SchoolSkeletonTable rows={5} cols={6} />
          ) : coefficientRows.length === 0 ? (
            <SchoolEmptyState
              icon={Layers}
              title="Aucun coefficient configuré"
              description="Associez une matière à une classe pour définir son coefficient annuel."
              actionLabel={canEdit ? 'Définir un coefficient' : undefined}
              onAction={canEdit ? () => openEditCoeff() : undefined}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Classe</th>
                      <th className="px-4 py-3">Matière</th>
                      <th className="px-4 py-3">Année</th>
                      <th className="px-4 py-3">Coefficient</th>
                      <th className="px-4 py-3">Enseignant</th>
                      <th className="px-4 py-3 text-right w-14">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {coefficientRows.map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-[#0F172A]">
                          {row.className}{' '}
                          <span className="font-normal text-[#64748B]">({row.classLevel})</span>
                        </td>
                        <td className="px-4 py-3 text-slate-800">{row.subjectName}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{row.academicYearName}</td>
                        <td className="px-4 py-3 font-mono font-bold tabular-nums text-[#2563EB]">
                          {row.coefficient}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{row.teacherName || '—'}</td>
                        <td className="px-4 py-3 text-right">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditCoeff(row)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Modifier</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 3 : AFFECTATIONS ================= */}
      {tab === 'assignments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#64748B]">
              {assignments.length} affectation(s) enseignant / classe / matière.
            </p>
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportEntity('assignments')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importer Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAssignDrawerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nouvelle affectation</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
            <select value={filterYearId} onChange={(e) => setFilterYearId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
              <option value="all">Toutes les années</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
            <select value={filterClassId} onChange={(e) => setFilterClassId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
              <option value="all">Toutes les classes</option>
              {yearScopedClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select value={filterTeacherId} onChange={(e) => setFilterTeacherId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
              <option value="all">Tous les enseignants</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.last_name} {t.first_name}</option>
              ))}
            </select>
            <select value={filterSubjectId} onChange={(e) => setFilterSubjectId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
              <option value="all">Toutes les matières</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            {(filterClassId !== 'all' || filterTeacherId !== 'all' || filterSubjectId !== 'all') && (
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

          {loading ? (
            <SchoolSkeletonTable rows={5} cols={6} />
          ) : assignments.length === 0 ? (
            <SchoolEmptyState
              icon={Link2}
              title="Aucune affectation trouvée"
              description="Affectez vos enseignants aux classes et matières de l’année active."
              actionLabel={canEdit ? 'Nouvelle affectation' : undefined}
              onAction={canEdit ? () => setAssignDrawerOpen(true) : undefined}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Enseignant</th>
                      <th className="px-4 py-3">Classe</th>
                      <th className="px-4 py-3">Matière</th>
                      <th className="px-4 py-3">Année</th>
                      <th className="px-4 py-3">Rôle</th>
                      <th className="px-4 py-3 text-right w-14">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assignments.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#0F172A]">
                            {a.teacher_last_name} {a.teacher_first_name}
                          </p>
                          <p className="text-[11px] text-[#64748B]">{a.teacher_email}</p>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {a.class_name}{' '}
                          <span className="text-[#64748B] font-normal">({a.class_level})</span>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{a.subject_name || 'Général'}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{a.academic_year_name}</td>
                        <td className="px-4 py-3">
                          {a.is_homeroom ? (
                            <SchoolStatusText tone="info" label="Prof. principal" />
                          ) : (
                            <span className="text-slate-400">Intervenant</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <SchoolContextMenu
                            items={[
                              {
                                label: 'Retirer l’affectation',
                                icon: Trash2,
                                tone: 'danger',
                                hidden: !canEdit,
                                onClick: () =>
                                  setConfirmState({
                                    title: 'Supprimer cette affectation ?',
                                    message: `Retirer ${a.teacher_first_name} ${a.teacher_last_name} de la classe ${a.class_name}${a.subject_name ? ` (${a.subject_name})` : ''} ?`,
                                    confirmLabel: 'Retirer',
                                    tone: 'danger',
                                    action: async () => {
                                      setBusy(true);
                                      setError(null);
                                      try {
                                        await schoolAppApi.deleteAssignment(a.id);
                                        setNotice('Affectation supprimée.');
                                        await loadData();
                                        if (onRefreshParent) await onRefreshParent();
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
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Drawer Matière */}
      <SchoolDrawer
        open={subjectDrawerOpen}
        onClose={() => setSubjectDrawerOpen(false)}
        title={editingSubject ? `Modifier « ${editingSubject.name} »` : 'Nouvelle matière'}
        width="sm"
        footer={
          <>
            <button type="button" onClick={() => setSubjectDrawerOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="submit" form="subject-drawer-form" disabled={busy} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </>
        }
      >
        <form id="subject-drawer-form" onSubmit={handleSaveSubject} className="space-y-4 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Nom de la matière *</span>
            <input required value={sName} onChange={(e) => setSName(e.target.value)} placeholder="Ex. Mathématiques" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Code</span>
              <input value={sCode} onChange={(e) => setSCode(e.target.value)} placeholder="MATH" className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono uppercase" />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Coeff. par défaut *</span>
              <input required type="number" step="0.5" min="0.5" max="20" value={sCoeff} onChange={(e) => setSCoeff(Number(e.target.value) || 1)} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Niveau</span>
            <input value={sLevel} onChange={(e) => setSLevel(e.target.value)} placeholder="Ex. Collège" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Enseignant référent (optionnel)</span>
            <select value={sTeacherId} onChange={(e) => setSTeacherId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Aucun</option>
              {teachers.filter((t) => t.status === 'active').map((t) => (
                <option key={t.id} value={t.id}>{t.last_name} {t.first_name}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Description</span>
            <textarea rows={3} value={sDesc} onChange={(e) => setSDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
        </form>
      </SchoolDrawer>

      {/* Drawer Coefficient */}
      <SchoolDrawer
        open={coeffDrawerOpen}
        onClose={() => setCoeffDrawerOpen(false)}
        title="Définir un coefficient par classe"
        subtitle="Refusé si des évaluations ou bulletins validés existent déjà."
        width="sm"
        footer={
          <>
            <button type="button" onClick={() => setCoeffDrawerOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="submit" form="coeff-drawer-form" disabled={busy} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </>
        }
      >
        <form id="coeff-drawer-form" onSubmit={handleSaveCoeff} className="space-y-4 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Classe *</span>
            <select required value={cClassId} onChange={(e) => setCClassId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Choisir une classe</option>
              {classes.filter((c) => c.status === 'active').map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.academic_year_name})</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Matière *</span>
            <select required value={cSubjectId} onChange={(e) => setCSubjectId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Choisir une matière</option>
              {subjects.filter((s) => s.status === 'active').map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Coefficient *</span>
            <input required type="number" step="0.5" min="0.5" max="20" value={cValue} onChange={(e) => setCValue(Number(e.target.value) || 1)} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Enseignant associé (optionnel)</span>
            <select value={cTeacherId} onChange={(e) => setCTeacherId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Aucun</option>
              {teachers.filter((t) => t.status === 'active').map((t) => (
                <option key={t.id} value={t.id}>{t.last_name} {t.first_name}</option>
              ))}
            </select>
          </label>
        </form>
      </SchoolDrawer>

      {/* Drawer Nouvelle affectation */}
      <SchoolDrawer
        open={assignDrawerOpen}
        onClose={() => setAssignDrawerOpen(false)}
        title="Nouvelle affectation pédagogique"
        width="sm"
        footer={
          <>
            <button type="button" onClick={() => setAssignDrawerOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="submit" form="assign-drawer-form" disabled={busy} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
              {busy ? 'Enregistrement...' : 'Créer l’affectation'}
            </button>
          </>
        }
      >
        <form id="assign-drawer-form" onSubmit={handleCreateAssignment} className="space-y-4 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Enseignant *</span>
            <select required value={aTeacherId} onChange={(e) => setATeacherId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Choisir un enseignant</option>
              {teachers.filter((t) => t.status === 'active').map((t) => (
                <option key={t.id} value={t.id}>{t.last_name} {t.first_name} — {t.specialty}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Classe *</span>
            <select required value={aClassId} onChange={(e) => setAClassId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Choisir une classe</option>
              {classes.filter((c) => c.status === 'active').map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.level} — {c.academic_year_name})</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Matière</span>
            <select value={aSubjectId} onChange={(e) => setASubjectId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Général / toutes matières</option>
              {subjects.filter((s) => s.status === 'active').map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-slate-700 cursor-pointer pt-1">
            <input type="checkbox" checked={aHomeroom} onChange={(e) => setAHomeroom(e.target.checked)} />
            <span>Définir comme professeur principal de cette classe</span>
          </label>
        </form>
      </SchoolDrawer>

      {/* Drawer Import Excel */}
      <SchoolDrawer
        open={Boolean(importEntity)}
        onClose={() => setImportEntity(null)}
        title={importEntity === 'assignments' ? 'Importer des affectations' : 'Importer des matières'}
        width="xl"
      >
        {importEntity && (
          <DataImportWizardView
            academicYears={academicYears}
            selectedYearId={selectedYearId}
            lockedEntityType={importEntity}
            compact
            onImportCompleted={async () => {
              await loadData();
              if (onRefreshParent) await onRefreshParent();
            }}
          />
        )}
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
