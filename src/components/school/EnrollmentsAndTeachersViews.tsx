import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCheck2,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserX,
  Users,
  XCircle,
} from 'lucide-react';
import { schoolAppApi } from '../../services/schoolAppApi';
import type { SchoolRole } from '../../types/saas';
import type {
  AcademicYearItem,
  EnrollmentItem,
  FeeTypeItem,
  GuardianProfileItem,
  SchoolClassItem,
  StudentListItem,
  SubjectItem,
  TeacherDetailResponse,
  TeacherItem,
} from '../../types/schoolApp';
import { formatCurrencyMad, formatDateShort } from '../backoffice/BackofficeHelpers';
import { DataImportWizardView } from './DataImportWizardView';
import {
  SchoolCompactChips,
  SchoolConfirmModal,
  SchoolContextMenu,
  SchoolDrawer,
  SchoolEmptyState,
  SchoolMultiSelect,
  SchoolPagination,
  SchoolSkeletonTable,
  SchoolStatusText,
  SchoolStepper,
  SchoolTabBar,
  SchoolToastBanner,
  type SchoolStepItem,
} from './ui/SchoolUiPrimitives';

// =============================================================================
// 1. INSCRIPTIONS (Parcours guidé en 7 étapes)
// =============================================================================
interface EnrollmentsViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  onRefreshParent: () => Promise<void>;
}

const ENROLL_STEPS: SchoolStepItem[] = [
  { id: 1, label: 'Élève', shortLabel: 'Élève' },
  { id: 2, label: 'Informations', shortLabel: 'Infos' },
  { id: 3, label: 'Responsables', shortLabel: 'Parents' },
  { id: 4, label: 'Année', shortLabel: 'Année' },
  { id: 5, label: 'Classe', shortLabel: 'Classe' },
  { id: 6, label: 'Frais', shortLabel: 'Frais' },
  { id: 7, label: 'Confirmation', shortLabel: 'Valider' },
];

const ENROLL_STATUS_META: Record<
  EnrollmentItem['status'],
  { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  confirmee: { label: 'Confirmée', tone: 'success' },
  en_attente: { label: 'En attente', tone: 'warning' },
  brouillon: { label: 'Brouillon', tone: 'neutral' },
  annulee: { label: 'Annulée', tone: 'danger' },
};

const ENROLL_TYPE_LABELS: Record<EnrollmentItem['enrollment_type'], string> = {
  new: 'Nouvelle',
  reenrollment: 'Réinscription',
  transfer: 'Transfert',
  departure: 'Départ',
};

export function EnrollmentsView({
  academicYears,
  classes,
  selectedYearId,
  onRefreshParent,
}: EnrollmentsViewProps) {
  const [items, setItems] = useState<EnrollmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filtres
  const [q, setQ] = useState('');
  const [yearFilter, setYearFilter] = useState(selectedYearId || 'all');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Import Excel
  const [importOpen, setImportOpen] = useState(false);

  // Drawer Transfert
  const [transferTarget, setTransferTarget] = useState<EnrollmentItem | null>(null);
  const [transferClassId, setTransferClassId] = useState('');

  // Drawer guidé 7 étapes
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wStep, setWStep] = useState(1);
  const [allStudents, setAllStudents] = useState<StudentListItem[]>([]);
  const [allGuardians, setAllGuardians] = useState<GuardianProfileItem[]>([]);
  const [feeTypes, setFeeTypes] = useState<FeeTypeItem[]>([]);
  const [studentSearch, setStudentSearch] = useState('');

  const [isNewStudent, setIsNewStudent] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [wFirst, setWFirst] = useState('');
  const [wLast, setWLast] = useState('');
  const [wBirth, setWBirth] = useState('');
  const [wGender, setWGender] = useState<'M' | 'F' | 'N'>('M');
  const [wNotes, setWNotes] = useState('');

  const [selectedGuardianIds, setSelectedGuardianIds] = useState<string[]>([]);
  const [newGName, setNewGName] = useState('');
  const [newGRel, setNewGRel] = useState('Père');
  const [newGPhone, setNewGPhone] = useState('');
  const [newGEmail, setNewGEmail] = useState('');

  const [wYearId, setWYearId] = useState(selectedYearId || '');
  const [wType, setWType] = useState<'new' | 'reenrollment' | 'transfer'>('new');
  const [wStatus, setWStatus] = useState<'confirmee' | 'en_attente'>('confirmee');
  const [wClassId, setWClassId] = useState('');

  const [selectedFees, setSelectedFees] = useState<Record<string, { checked: boolean; amount: number; dueDate: string }>>({});

  useEffect(() => {
    if (selectedYearId && yearFilter === 'all') setYearFilter(selectedYearId);
  }, [selectedYearId, yearFilter]);

  const loadEnrollments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await schoolAppApi.listEnrollments({
        academicYearId: yearFilter !== 'all' ? yearFilter : undefined,
        classId: classFilter !== 'all' ? classFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
      });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les inscriptions.');
    } finally {
      setLoading(false);
    }
  }, [yearFilter, classFilter, statusFilter]);

  useEffect(() => {
    void loadEnrollments();
  }, [loadEnrollments]);

  const openWizard = async () => {
    const defYear =
      (yearFilter !== 'all' ? yearFilter : selectedYearId) ||
      academicYears.find((y) => y.status === 'active')?.id ||
      academicYears[0]?.id ||
      '';
    setWStep(1);
    setIsNewStudent(false);
    setSelectedStudentId('');
    setStudentSearch('');
    setWFirst('');
    setWLast('');
    setWBirth('');
    setWGender('M');
    setWNotes('');
    setSelectedGuardianIds([]);
    setNewGName('');
    setNewGPhone('');
    setNewGEmail('');
    setWYearId(defYear);
    setWType('new');
    setWStatus('confirmee');
    setWClassId('');
    setError(null);
    setWizardOpen(true);

    try {
      const [sRes, gRes, fRes] = await Promise.all([
        schoolAppApi.listStudents({ pageSize: 200 }),
        schoolAppApi.listGuardians({ pageSize: 200 }),
        schoolAppApi.listFeeTypes().catch(() => ({ items: [] })),
      ]);
      setAllStudents(sRes.items);
      setAllGuardians(gRes.items);
      const enabledFees = fRes.items.filter((f) => f.enabled);
      setFeeTypes(enabledFees);
      const today = new Date().toISOString().slice(0, 10);
      const feeMap: Record<string, { checked: boolean; amount: number; dueDate: string }> = {};
      enabledFees.forEach((f) => {
        feeMap[f.id] = { checked: f.category === 'inscription', amount: f.default_amount, dueDate: today };
      });
      setSelectedFees(feeMap);
    } catch {
      // keep drawer usable
    }
  };

  const handleSelectExistingStudent = (st: StudentListItem) => {
    setSelectedStudentId(st.id);
    setIsNewStudent(false);
    setWFirst(st.first_name);
    setWLast(st.last_name);
    setWBirth(st.birth_date || '');
    setWGender(st.gender || 'M');
    setWNotes(st.notes_minimal || '');
    const linked = allGuardians
      .filter((g) => g.linked_students.some((ls) => ls.student_id === st.id))
      .map((g) => g.id);
    setSelectedGuardianIds(linked);
    if (st.current_class_id) setWType('reenrollment');
  };

  const handleSubmitWizard = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let studentId = selectedStudentId;
      if (isNewStudent) {
        const created = await schoolAppApi.createStudent({
          firstName: wFirst.trim(),
          lastName: wLast.trim(),
          birthDate: wBirth || undefined,
          gender: wGender,
          notesMinimal: wNotes.trim() || undefined,
        });
        studentId = created.id;
      } else if (studentId) {
        await schoolAppApi.updateStudent(studentId, {
          firstName: wFirst.trim(),
          lastName: wLast.trim(),
          birthDate: wBirth || undefined,
          gender: wGender,
          notesMinimal: wNotes.trim() || undefined,
        });
      }

      if (!studentId) throw new Error('Veuillez sélectionner ou créer un élève.');

      for (const gid of selectedGuardianIds) {
        await schoolAppApi
          .linkGuardianStudent(gid, { studentId })
          .catch(() => {});
      }
      if (newGName.trim() && newGPhone.trim()) {
        const createdG = await schoolAppApi.createGuardian({
          fullName: newGName.trim(),
          relationship: newGRel,
          phone: newGPhone.trim(),
          email: newGEmail.trim() || undefined,
          studentIds: [studentId],
        });
        if (!createdG.id) {
          // ignore
        }
      }

      await schoolAppApi.createEnrollment({
        studentId,
        academicYearId: wYearId,
        classId: wClassId,
        enrollmentType: wType,
        status: wStatus,
        notes: wNotes.trim() || undefined,
      });

      const chosenFeeIds = Object.entries(selectedFees).filter(([, cfg]) => cfg.checked && cfg.amount > 0);
      for (const [fid, cfg] of chosenFeeIds) {
        const ft = feeTypes.find((f) => f.id === fid);
        await schoolAppApi
          .createCharge({
            academicYearId: wYearId,
            studentId,
            feeTypeId: fid,
            label: ft?.name || 'Frais de scolarité',
            dueDate: cfg.dueDate || new Date().toISOString().slice(0, 10),
            baseAmount: Number(cfg.amount),
          })
          .catch(() => {});
      }

      setWizardOpen(false);
      setNotice(`Inscription de ${wFirst.trim()} ${wLast.trim()} enregistrée.`);
      await loadEnrollments();
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de finaliser l’inscription.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: FormEvent) => {
    e.preventDefault();
    if (!transferTarget || !transferClassId) return;
    setBusy(true);
    setError(null);
    try {
      await schoolAppApi.updateEnrollment(transferTarget.id, {
        classId: transferClassId,
        enrollmentType: 'transfer',
      });
      setTransferTarget(null);
      setNotice('Élève transféré vers sa nouvelle classe.');
      await loadEnrollments();
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfert impossible.');
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (i) =>
        `${i.last_name} ${i.first_name}`.toLowerCase().includes(needle) ||
        i.student_code.toLowerCase().includes(needle) ||
        i.class_name.toLowerCase().includes(needle)
    );
  }, [items, q]);

  const wYearClasses = classes.filter(
    (c) => c.status === 'active' && (!wYearId || c.academic_year_id === wYearId)
  );
  const chosenClass = wYearClasses.find((c) => c.id === wClassId) || null;
  const chosenYear = academicYears.find((y) => y.id === wYearId) || null;
  const feesTotal = Object.values(selectedFees)
    .filter((f) => f.checked)
    .reduce((sum, f) => sum + (Number(f.amount) || 0), 0);

  const canAdvance = () => {
    if (wStep === 1) return isNewStudent || Boolean(selectedStudentId);
    if (wStep === 2) return wFirst.trim().length > 0 && wLast.trim().length > 0;
    if (wStep === 4) return Boolean(wYearId);
    if (wStep === 5) return Boolean(wClassId);
    return true;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-bold text-[#0F172A]">Inscriptions et réinscriptions</h2>
          <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">{filtered.length} dossier(s)</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importer Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void openWizard()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle inscription</span>
          </button>
        </div>
      </div>

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un élève, matricule ou classe..."
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-1.5 focus:border-[#2563EB] focus:bg-white focus:outline-none"
          />
        </div>
        <select value={yearFilter} onChange={(e) => { setYearFilter(e.target.value); setClassFilter('all'); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
          <option value="all">Toutes les années</option>
          {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
        </select>
        <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
          <option value="all">Toutes les classes</option>
          {classes.filter((c) => yearFilter === 'all' || c.academic_year_id === yearFilter).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
          <option value="all">Tous les statuts</option>
          <option value="confirmee">Confirmée</option>
          <option value="en_attente">En attente</option>
          <option value="brouillon">Brouillon</option>
          <option value="annulee">Annulée</option>
        </select>
      </div>

      {loading ? (
        <SchoolSkeletonTable rows={6} cols={6} />
      ) : filtered.length === 0 ? (
        <SchoolEmptyState
          icon={FileCheck2}
          title="Aucune inscription trouvée"
          description="Lancez le parcours guidé en 7 étapes pour inscrire ou réinscrire un élève."
          actionLabel="Nouvelle inscription"
          onAction={() => void openWizard()}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Élève</th>
                  <th className="px-4 py-3">Année</th>
                  <th className="px-4 py-3">Classe</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right w-14">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((en) => {
                  const meta = ENROLL_STATUS_META[en.status] || { label: en.status, tone: 'neutral' as const };
                  return (
                    <tr key={en.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F172A]">{en.last_name} {en.first_name}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">{en.student_code}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{en.academic_year_name}</td>
                      <td className="px-4 py-3 font-medium text-slate-800">{en.class_name}</td>
                      <td className="px-4 py-3 text-slate-600">{ENROLL_TYPE_LABELS[en.enrollment_type] || en.enrollment_type}</td>
                      <td className="px-4 py-3"><SchoolStatusText tone={meta.tone} label={meta.label} /></td>
                      <td className="px-4 py-3 font-mono text-slate-500">{formatDateShort(en.enrolled_at)}</td>
                      <td className="px-4 py-3 text-right">
                        <SchoolContextMenu
                          items={[
                            {
                              label: 'Confirmer',
                              icon: CheckCircle2,
                              hidden: en.status === 'confirmee' || en.status === 'annulee',
                              onClick: async () => {
                                await schoolAppApi.updateEnrollment(en.id, { status: 'confirmee' });
                                setNotice('Inscription confirmée.');
                                await loadEnrollments();
                                await onRefreshParent();
                              },
                            },
                            {
                              label: 'Transférer de classe',
                              icon: ArrowRightLeft,
                              hidden: en.status === 'annulee',
                              onClick: () => {
                                setTransferTarget(en);
                                setTransferClassId('');
                              },
                            },
                            {
                              label: 'Annuler',
                              icon: XCircle,
                              tone: 'danger',
                              hidden: en.status === 'annulee',
                              onClick: async () => {
                                await schoolAppApi.updateEnrollment(en.id, { status: 'annulee' });
                                setNotice('Inscription annulée.');
                                await loadEnrollments();
                                await onRefreshParent();
                              },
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
        </div>
      )}

      {/* Drawer Parcours guidé 7 étapes */}
      <SchoolDrawer
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        title="Nouvelle inscription guidée"
        subtitle="Parcours complet en 7 étapes avec rattachement des parents et des frais."
        width="lg"
        footer={
          <div className="flex w-full items-center justify-between">
            <button
              type="button"
              disabled={wStep <= 1 || busy}
              onClick={() => setWStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Précédent</span>
            </button>
            {wStep < 7 ? (
              <button
                type="button"
                disabled={!canAdvance() || busy}
                onClick={() => setWStep((s) => Math.min(7, s + 1))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <span>Suivant</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmitWizard()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{busy ? 'Enregistrement...' : 'Confirmer l’inscription'}</span>
              </button>
            )}
          </div>
        }
      >
        <div className="space-y-5 text-xs">
          <SchoolStepper steps={ENROLL_STEPS} currentStep={wStep} completedSteps={Array.from({ length: wStep - 1 }, (_, i) => i + 1)} onStepClick={(s) => s <= wStep && setWStep(s)} />

          {wStep === 1 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[#0F172A]">Sélectionner un élève existant ou en créer un</p>
                <button
                  type="button"
                  onClick={() => {
                    setIsNewStudent(true);
                    setSelectedStudentId('');
                    setWFirst('');
                    setWLast('');
                    setWType('new');
                    setWStep(2);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-medium text-[#2563EB] hover:bg-blue-100 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Créer un nouvel élève</span>
                </button>
              </div>
              <input
                type="search"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Rechercher par nom, prénom ou matricule..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
                {allStudents
                  .filter((s) => {
                    const n = studentSearch.trim().toLowerCase();
                    if (!n) return true;
                    return `${s.last_name} ${s.first_name} ${s.student_code}`.toLowerCase().includes(n);
                  })
                  .slice(0, 50)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectExistingStudent(s)}
                      className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left cursor-pointer ${
                        selectedStudentId === s.id ? 'bg-blue-50 text-[#2563EB]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <p className="font-semibold text-[#0F172A]">{s.last_name} {s.first_name}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">{s.student_code} · {s.current_class_name || 'Sans classe'}</p>
                      </div>
                      {selectedStudentId === s.id && <CheckCircle2 className="w-4 h-4 text-[#2563EB]" />}
                    </button>
                  ))}
              </div>
            </div>
          )}

          {wStep === 2 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Nom *</span>
                <input required value={wLast} onChange={(e) => setWLast(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Prénom *</span>
                <input required value={wFirst} onChange={(e) => setWFirst(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Date de naissance</span>
                <input type="date" value={wBirth} onChange={(e) => setWBirth(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Genre</span>
                <select value={wGender} onChange={(e) => setWGender(e.target.value as 'M' | 'F' | 'N')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="M">Garçon</option>
                  <option value="F">Fille</option>
                  <option value="N">Non précisé</option>
                </select>
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-medium text-slate-700">Remarques</span>
                <textarea rows={2} value={wNotes} onChange={(e) => setWNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
            </div>
          )}

          {wStep === 3 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <span className="font-medium text-slate-700">Associer des responsables existants (sans doublon)</span>
                <SchoolMultiSelect
                  options={allGuardians.map((g) => ({
                    value: g.id,
                    label: g.full_name,
                    sublabel: `${g.relationship} · ${g.phone}`,
                  }))}
                  selected={selectedGuardianIds}
                  onChange={setSelectedGuardianIds}
                  placeholder="Rechercher un parent existant..."
                />
              </div>
              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5">
                <p className="font-semibold text-[#0F172A]">Ou ajouter un nouveau responsable</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input placeholder="Nom complet" value={newGName} onChange={(e) => setNewGName(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2" />
                  <select value={newGRel} onChange={(e) => setNewGRel(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                    <option value="Père">Père</option>
                    <option value="Mère">Mère</option>
                    <option value="Tuteur">Tuteur</option>
                  </select>
                  <input placeholder="Téléphone" value={newGPhone} onChange={(e) => setNewGPhone(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono" />
                  <input type="email" placeholder="Email" value={newGEmail} onChange={(e) => setNewGEmail(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2" />
                </div>
              </div>
            </div>
          )}

          {wStep === 4 && (
            <div className="space-y-4">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Année scolaire *</span>
                <select value={wYearId} onChange={(e) => { setWYearId(e.target.value); setWClassId(''); }} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Choisir une année</option>
                  {academicYears.filter((y) => y.status !== 'archived').map((y) => (
                    <option key={y.id} value={y.id}>{y.name} {y.status === 'active' ? '(Active)' : ''}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Type d’inscription</span>
                  <select value={wType} onChange={(e) => setWType(e.target.value as 'new' | 'reenrollment' | 'transfer')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                    <option value="new">Nouvelle inscription</option>
                    <option value="reenrollment">Réinscription</option>
                    <option value="transfer">Transfert</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Statut initial</span>
                  <select value={wStatus} onChange={(e) => setWStatus(e.target.value as 'confirmee' | 'en_attente')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                    <option value="confirmee">Confirmée</option>
                    <option value="en_attente">En attente</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {wStep === 5 && (
            <div className="space-y-2.5">
              <p className="font-semibold text-[#0F172A]">Choisir la classe d’affectation ({chosenYear?.name})</p>
              {wYearClasses.length === 0 ? (
                <p className="text-[#64748B]">Aucune classe active pour cette année scolaire.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {wYearClasses.map((c) => {
                    const full = c.enrolled_count >= c.max_capacity;
                    const selected = wClassId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setWClassId(c.id)}
                        className={`rounded-lg border p-3.5 text-left cursor-pointer space-y-1 ${
                          selected ? 'border-[#2563EB] bg-blue-50/60' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#0F172A]">{c.name}</span>
                          <span className={`font-mono text-[11px] ${full ? 'text-[#DC2626] font-semibold' : 'text-[#64748B]'}`}>
                            {c.enrolled_count}/{c.max_capacity}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B]">
                          {c.level} {full ? '· Capacité atteinte' : ''}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {wStep === 6 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[#0F172A]">Frais de scolarité à générer (optionnel)</p>
                <span className="font-mono font-bold text-[#2563EB]">Total : {formatCurrencyMad(feesTotal)}</span>
              </div>
              {feeTypes.length === 0 ? (
                <p className="text-[#64748B]">Aucun type de frais configuré. Vous pourrez facturer ultérieurement dans Gestion financière.</p>
              ) : (
                <div className="space-y-2">
                  {feeTypes.map((ft) => {
                    const cfg = selectedFees[ft.id] || { checked: false, amount: ft.default_amount, dueDate: '' };
                    return (
                      <div key={ft.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cfg.checked}
                            onChange={(e) =>
                              setSelectedFees((prev) => ({
                                ...prev,
                                [ft.id]: { ...cfg, checked: e.target.checked },
                              }))
                            }
                          />
                          <span className="font-medium text-[#0F172A]">{ft.name}</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            disabled={!cfg.checked}
                            value={cfg.amount}
                            onChange={(e) =>
                              setSelectedFees((prev) => ({
                                ...prev,
                                [ft.id]: { ...cfg, amount: Number(e.target.value) || 0 },
                              }))
                            }
                            className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-right disabled:bg-slate-50"
                          />
                          <span className="text-[#64748B]">MAD</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {wStep === 7 && (
            <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-[#F8FAFC]">
              <div className="flex justify-between px-4 py-3">
                <dt className="text-[#64748B]">Élève</dt>
                <dd className="font-semibold text-[#0F172A]">{wLast} {wFirst} {isNewStudent ? '(Nouveau)' : ''}</dd>
              </div>
              <div className="flex justify-between px-4 py-3">
                <dt className="text-[#64748B]">Responsables</dt>
                <dd className="text-[#0F172A]">{selectedGuardianIds.length + (newGName.trim() ? 1 : 0)} associé(s)</dd>
              </div>
              <div className="flex justify-between px-4 py-3">
                <dt className="text-[#64748B]">Année / Type</dt>
                <dd className="text-[#0F172A]">{chosenYear?.name || '—'} · {ENROLL_TYPE_LABELS[wType]}</dd>
              </div>
              <div className="flex justify-between px-4 py-3">
                <dt className="text-[#64748B]">Classe</dt>
                <dd className="font-semibold text-[#0F172A]">{chosenClass ? `${chosenClass.name} (${chosenClass.level})` : '—'}</dd>
              </div>
              <div className="flex justify-between px-4 py-3">
                <dt className="text-[#64748B]">Frais générés</dt>
                <dd className="font-mono font-bold text-[#2563EB]">{formatCurrencyMad(feesTotal)}</dd>
              </div>
            </dl>
          )}
        </div>
      </SchoolDrawer>

      {/* Drawer Transfert */}
      <SchoolDrawer
        open={Boolean(transferTarget)}
        onClose={() => setTransferTarget(null)}
        title="Transférer l’élève"
        subtitle={transferTarget ? `${transferTarget.last_name} ${transferTarget.first_name} — actuellement en ${transferTarget.class_name}` : undefined}
        width="sm"
        footer={
          <>
            <button type="button" onClick={() => setTransferTarget(null)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="submit" form="transfer-form" disabled={busy || !transferClassId} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer">
              Confirmer le transfert
            </button>
          </>
        }
      >
        <form id="transfer-form" onSubmit={handleTransfer} className="space-y-4 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Nouvelle classe *</span>
            <select required value={transferClassId} onChange={(e) => setTransferClassId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">Choisir une classe...</option>
              {classes
                .filter((c) => c.status === 'active' && c.academic_year_id === transferTarget?.academic_year_id && c.id !== transferTarget?.class_id)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.enrolled_count}/{c.max_capacity})</option>
                ))}
            </select>
          </label>
        </form>
      </SchoolDrawer>

      <SchoolDrawer open={importOpen} onClose={() => setImportOpen(false)} title="Importer des élèves et inscriptions" width="xl">
        <DataImportWizardView
          academicYears={academicYears}
          selectedYearId={yearFilter !== 'all' ? yearFilter : selectedYearId}
          lockedEntityType="students"
          compact
          onImportCompleted={async () => {
            await loadEnrollments();
            await onRefreshParent();
          }}
        />
      </SchoolDrawer>
    </div>
  );
}

// =============================================================================
// 2. ENSEIGNANTS (Multi-select classes, compact chips, fiche 4 onglets)
// =============================================================================
interface TeachersViewProps {
  teachers: TeacherItem[];
  subjects: SubjectItem[];
  classes: SchoolClassItem[];
  academicYears?: AcademicYearItem[];
  selectedYearId?: string;
  schoolRole: SchoolRole;
  onRefresh: () => Promise<void>;
}

const TEACHERS_PAGE_SIZE = 20;
const DAY_LABELS: Record<number, string> = {
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
  7: 'Dimanche',
};

interface AssignDraftRow {
  classId: string;
  subjectId: string;
  isHomeroom: boolean;
}

export function TeachersView({
  teachers: _initialTeachers,
  subjects,
  classes,
  academicYears = [],
  selectedYearId = '',
  schoolRole,
  onRefresh,
}: TeachersViewProps) {
  const canEdit = schoolRole === 'direction' || schoolRole === 'administration';
  const isDirection = schoolRole === 'direction';

  const [items, setItems] = useState<TeacherItem[]>(_initialTeachers);
  const [total, setTotal] = useState(_initialTeachers.length);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filtres combinables serveur
  const [q, setQ] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Drawer création / édition enseignant
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherItem | null>(null);
  const [tFirst, setTFirst] = useState('');
  const [tLast, setTLast] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tSpecialty, setTSpecialty] = useState('');
  const [tStatus, setTStatus] = useState<'active' | 'inactive' | 'archived'>('active');
  const [assignYearId, setAssignYearId] = useState('');
  const [assignRows, setAssignRows] = useState<AssignDraftRow[]>([]);

  // Drawer détail 4 onglets
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTab, setDetailTab] = useState('info');
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<TeacherDetailResponse | null>(null);

  // Drawer invitation portail
  const [inviteTarget, setInviteTarget] = useState<TeacherItem | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);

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

  const loadTeachers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await schoolAppApi.listTeachers({
        q: q.trim() || undefined,
        academicYearId: yearFilter,
        subjectId: subjectFilter,
        classId: classFilter,
        status: statusFilter,
        page,
        pageSize: TEACHERS_PAGE_SIZE,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les enseignants.');
    } finally {
      setLoading(false);
    }
  }, [q, yearFilter, subjectFilter, classFilter, statusFilter, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadTeachers(), 180);
    return () => window.clearTimeout(timer);
  }, [loadTeachers]);

  const derivedYears = useMemo(() => {
    if (academicYears.length > 0) return academicYears.map((y) => ({ id: y.id, name: y.name, status: y.status }));
    const map = new Map<string, { id: string; name: string; status: string }>();
    classes.forEach((c) => {
      if (!map.has(c.academic_year_id)) {
        map.set(c.academic_year_id, { id: c.academic_year_id, name: c.academic_year_name, status: c.academic_year_status });
      }
    });
    return Array.from(map.values());
  }, [academicYears, classes]);

  const defaultAssignYearId =
    selectedYearId ||
    derivedYears.find((y) => y.status === 'active')?.id ||
    derivedYears[0]?.id ||
    '';

  const hydrateAssignRowsForYear = useCallback((teacher: TeacherItem | null, yrId: string) => {
    if (!teacher) return [];
    return teacher.assignments
      .filter((a) => !yrId || !a.academic_year_id || a.academic_year_id === yrId)
      .map((a) => ({
        classId: a.class_id,
        subjectId: a.subject_id || '',
        isHomeroom: Boolean(a.is_homeroom),
      }));
  }, []);

  const openCreate = () => {
    setEditing(null);
    setTFirst('');
    setTLast('');
    setTEmail('');
    setTPhone('');
    setTSpecialty('');
    setTStatus('active');
    setAssignYearId(defaultAssignYearId);
    setAssignRows([]);
    setError(null);
    setDrawerOpen(true);
  };

  const openEdit = (t: TeacherItem) => {
    setEditing(t);
    setTFirst(t.first_name);
    setTLast(t.last_name);
    setTEmail(t.email);
    setTPhone(t.phone || '');
    setTSpecialty(t.specialty || '');
    setTStatus(t.status);
    setAssignYearId(defaultAssignYearId);
    setAssignRows(hydrateAssignRowsForYear(t, defaultAssignYearId));
    setError(null);
    setDrawerOpen(true);
  };

  const openDetail = async (t: TeacherItem) => {
    setDetailOpen(true);
    setDetailTab('info');
    setDetailLoading(true);
    setDetail(null);
    try {
      const data = await schoolAppApi.getTeacherDetail(t.id);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger la fiche enseignant.');
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAssignClassesChange = (nextClassIds: string[]) => {
    const nextSet = new Set(nextClassIds);
    const kept = assignRows.filter((r) => nextSet.has(r.classId));
    const existingSet = new Set(kept.map((r) => r.classId));
    const added: AssignDraftRow[] = nextClassIds
      .filter((cid) => !existingSet.has(cid))
      .map((cid) => ({ classId: cid, subjectId: '', isHomeroom: false }));
    setAssignRows([...kept, ...added]);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let teacherId = editing?.id || '';
      if (editing) {
        await schoolAppApi.updateTeacher(editing.id, {
          firstName: tFirst.trim(),
          lastName: tLast.trim(),
          email: tEmail.trim(),
          phone: tPhone.trim() || undefined,
          specialty: tSpecialty.trim() || 'Général',
          status: tStatus,
        });
      } else {
        const created = await schoolAppApi.createTeacher({
          firstName: tFirst.trim(),
          lastName: tLast.trim(),
          email: tEmail.trim(),
          phone: tPhone.trim() || undefined,
          specialty: tSpecialty.trim() || 'Général',
        });
        teacherId = created.id;
      }

      if (teacherId && (editing || assignRows.length > 0)) {
        await schoolAppApi.assignTeacherClasses(
          teacherId,
          assignRows.map((r) => ({
            classId: r.classId,
            subjectId: r.subjectId || null,
            isHomeroom: r.isHomeroom,
          })),
          assignYearId || undefined
        );
      }

      setDrawerOpen(false);
      setNotice(editing ? 'Fiche enseignant mise à jour.' : 'Enseignant créé.');
      await loadTeachers();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePortalInvite = async () => {
    if (!inviteTarget) return;
    setBusy(true);
    setError(null);
    try {
      const res = await schoolAppApi.inviteUser({
        fullName: `${inviteTarget.first_name} ${inviteTarget.last_name}`.trim(),
        email: inviteTarget.email,
        schoolRole: 'enseignant',
        teacherId: inviteTarget.id,
      });
      setInviteUrl(res.activationUrl);
      await loadTeachers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invitation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const assignYearClasses = classes.filter(
    (c) => c.status === 'active' && (!assignYearId || c.academic_year_id === assignYearId)
  );
  const selectedClassIds = Array.from(new Set(assignRows.map((r) => r.classId)));

  const hasActiveFilters = Boolean(
    q || yearFilter !== 'all' || subjectFilter !== 'all' || classFilter !== 'all' || statusFilter !== 'all'
  );

  const resetFilters = () => {
    setQ('');
    setYearFilter('all');
    setSubjectFilter('all');
    setClassFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const renderFilterSelects = () => (
    <>
      <select value={yearFilter} onChange={(e) => { setYearFilter(e.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
        <option value="all">Toutes les années</option>
        {derivedYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
      </select>
      <select value={subjectFilter} onChange={(e) => { setSubjectFilter(e.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
        <option value="all">Toutes les matières</option>
        {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <select value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
        <option value="all">Toutes les classes</option>
        {classes.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.academic_year_name})</option>)}
      </select>
      <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
        <option value="all">Tous les statuts</option>
        <option value="active">Actif</option>
        <option value="inactive">Inactif</option>
        <option value="archived">Archivé</option>
      </select>
    </>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-bold text-[#0F172A]">Corps enseignant</h2>
          <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">{total} résultat(s)</p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void schoolAppApi.downloadTeachersExport('xlsx').catch((e) => setError(e instanceof Error ? e.message : 'Export impossible'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => void schoolAppApi.downloadTeachersExport('csv').catch((e) => setError(e instanceof Error ? e.message : 'Export impossible'))}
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
              <span>Nouvel enseignant</span>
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
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            placeholder="Rechercher par nom, email, matricule ou spécialité..."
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
          <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réinitialiser</span>
          </button>
        )}
      </div>

      {loading ? (
        <SchoolSkeletonTable rows={6} cols={8} />
      ) : items.length === 0 ? (
        <SchoolEmptyState
          icon={Users}
          title="Aucun enseignant trouvé"
          description={hasActiveFilters ? 'Ajustez vos filtres pour retrouver vos enseignants.' : 'Ajoutez un enseignant ou importez votre liste Excel.'}
          actionLabel={canEdit ? 'Nouvel enseignant' : undefined}
          onAction={canEdit ? openCreate : undefined}
          secondaryLabel={hasActiveFilters ? 'Réinitialiser' : undefined}
          onSecondaryAction={hasActiveFilters ? resetFilters : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Matricule</th>
                  <th className="px-4 py-3">Nom & Prénom</th>
                  <th className="px-4 py-3">Email pro</th>
                  <th className="px-4 py-3">Téléphone</th>
                  <th className="px-4 py-3">Matières</th>
                  <th className="px-4 py-3">Classes attribuées</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right w-14">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((t) => {
                  const uniqueSubjects = Array.from(
                    new Set(t.assignments.map((a) => a.subject_name).filter(Boolean) as string[])
                  );
                  const subjectLabel = uniqueSubjects.length > 0 ? uniqueSubjects.join(', ') : t.specialty || '—';
                  const classChips = t.assignments.map((a) => ({
                    id: a.id,
                    label: a.class_name,
                    detail: [a.subject_name, a.academic_year_name].filter(Boolean).join(' · '),
                  }));
                  const statusTone =
                    t.status === 'active' ? 'success' : t.status === 'inactive' ? 'warning' : 'neutral';
                  const statusLabel =
                    t.status === 'active' ? 'Actif' : t.status === 'inactive' ? 'Inactif' : 'Archivé';

                  return (
                    <tr
                      key={t.id}
                      onClick={() => void openDetail(t)}
                      className="hover:bg-slate-50/70 cursor-pointer"
                    >
                      <td className="px-4 py-3 font-mono text-slate-600">{t.employee_code}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F172A]">{t.last_name} {t.first_name}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{t.email}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{t.phone || '—'}</td>
                      <td className="px-4 py-3 text-slate-700 max-w-[160px] truncate" title={subjectLabel}>
                        {subjectLabel}
                      </td>
                      <td className="px-4 py-3">
                        <SchoolCompactChips
                          maxVisible={2}
                          popoverTitle="Classes attribuées"
                          items={classChips}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <SchoolStatusText tone={statusTone} label={statusLabel} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <SchoolContextMenu
                          items={[
                            { label: 'Consulter la fiche', icon: Eye, onClick: () => void openDetail(t) },
                            { label: 'Modifier / Affecter', icon: Pencil, hidden: !canEdit, onClick: () => openEdit(t) },
                            {
                              label: 'Affecter classes & matières',
                              icon: Link2,
                              hidden: !canEdit,
                              onClick: () => openEdit(t),
                            },
                            {
                              label: 'Créer accès portail',
                              icon: KeyRound,
                              hidden: !isDirection || Boolean(t.linked_school_user_id),
                              onClick: () => {
                                setInviteTarget(t);
                                setInviteUrl(null);
                              },
                            },
                            {
                              label: t.status === 'active' ? 'Désactiver' : 'Réactiver',
                              icon: UserX,
                              hidden: !canEdit,
                              onClick: async () => {
                                await schoolAppApi.updateTeacher(t.id, {
                                  status: t.status === 'active' ? 'inactive' : 'active',
                                });
                                setNotice('Statut enseignant mis à jour.');
                                await loadTeachers();
                                await onRefresh();
                              },
                            },
                            {
                              label: 'Archiver',
                              icon: Archive,
                              hidden: !canEdit || t.status === 'archived',
                              onClick: async () => {
                                await schoolAppApi.updateTeacher(t.id, { status: 'archived' });
                                setNotice('Enseignant archivé.');
                                await loadTeachers();
                                await onRefresh();
                              },
                            },
                            {
                              label: 'Supprimer',
                              icon: Trash2,
                              tone: 'danger',
                              hidden: !isDirection,
                              onClick: () =>
                                setConfirmState({
                                  title: `Supprimer ${t.last_name} ${t.first_name} ?`,
                                  message:
                                    'La suppression est refusée si cet enseignant a des affectations, séances d’emploi du temps, évaluations ou devoirs.',
                                  confirmLabel: 'Supprimer',
                                  tone: 'danger',
                                  action: async () => {
                                    setBusy(true);
                                    setError(null);
                                    try {
                                      await schoolAppApi.deleteTeacher(t.id);
                                      setNotice('Enseignant supprimé.');
                                      await loadTeachers();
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
          <SchoolPagination page={page} pageSize={TEACHERS_PAGE_SIZE} total={total} onPageChange={setPage} />
        </div>
      )}

      {/* Drawer Filtres mobile */}
      <SchoolDrawer
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title="Filtrer les enseignants"
        width="sm"
        footer={
          <button type="button" onClick={() => setMobileFiltersOpen(false)} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white cursor-pointer">
            Appliquer
          </button>
        }
      >
        <div className="flex flex-col gap-3">{renderFilterSelects()}</div>
      </SchoolDrawer>

      {/* Drawer Création / Édition Enseignant + Multi-select Classes */}
      <SchoolDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? `Modifier ${editing.last_name} ${editing.first_name}` : 'Nouvel enseignant'}
        subtitle="Les affectations sont enregistrées sur l’année choisie sans effacer l’historique des années précédentes."
        width="lg"
        footer={
          <>
            <button type="button" onClick={() => setDrawerOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="submit" form="teacher-drawer-form" disabled={busy} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </>
        }
      >
        <form id="teacher-drawer-form" onSubmit={handleSave} className="space-y-5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Nom *</span>
              <input required value={tLast} onChange={(e) => setTLast(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Prénom *</span>
              <input required value={tFirst} onChange={(e) => setTFirst(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Email professionnel *</span>
              <input required type="email" value={tEmail} onChange={(e) => setTEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Téléphone</span>
              <input value={tPhone} onChange={(e) => setTPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Spécialité principale *</span>
              <input required value={tSpecialty} onChange={(e) => setTSpecialty(e.target.value)} placeholder="Ex. Mathématiques" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            {editing && (
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Statut</span>
                <select value={tStatus} onChange={(e) => setTStatus(e.target.value as 'active' | 'inactive' | 'archived')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="active">Actif</option>
                  <option value="inactive">Inactif</option>
                  <option value="archived">Archivé</option>
                </select>
              </label>
            )}
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#0F172A]">Classes attribuées et matières</p>
              {derivedYears.length > 0 && (
                <select
                  value={assignYearId}
                  onChange={(e) => {
                    const nextYr = e.target.value;
                    setAssignYearId(nextYr);
                    setAssignRows(hydrateAssignRowsForYear(editing, nextYr));
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                >
                  {derivedYears.map((y) => (
                    <option key={y.id} value={y.id}>{y.name}</option>
                  ))}
                </select>
              )}
            </div>

            <SchoolMultiSelect
              options={assignYearClasses.map((c) => ({
                value: c.id,
                label: c.name,
                sublabel: `${c.level} · ${c.enrolled_count}/${c.max_capacity} élèves`,
              }))}
              selected={selectedClassIds}
              onChange={handleAssignClassesChange}
              placeholder="Sélectionner une ou plusieurs classes existantes..."
              searchPlaceholder="Rechercher une classe..."
              emptyMessage="Aucune classe active sur cette année."
            />

            {assignRows.length > 0 && (
              <div className="space-y-2 pt-1">
                {assignRows.map((row, idx) => {
                  const cls = classes.find((c) => c.id === row.classId);
                  return (
                    <div key={`${row.classId}-${idx}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5">
                      <span className="font-semibold text-[#0F172A] min-w-[90px]">{cls?.name || 'Classe'}</span>
                      <span className="text-slate-400">→</span>
                      <select
                        value={row.subjectId}
                        onChange={(e) => {
                          const next = [...assignRows];
                          next[idx] = { ...next[idx], subjectId: e.target.value };
                          setAssignRows(next);
                        }}
                        className="flex-1 min-w-[140px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Toutes / Général</option>
                        {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={row.isHomeroom}
                          onChange={(e) => {
                            const next = [...assignRows];
                            next[idx] = { ...next[idx], isHomeroom: e.target.checked };
                            setAssignRows(next);
                          }}
                        />
                        <span>Prof. principal</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setAssignRows([...assignRows, { classId: row.classId, subjectId: '', isHomeroom: false }])}
                        title="Ajouter une autre matière sur cette classe"
                        className="rounded px-1.5 py-1 text-[11px] font-medium text-[#2563EB] hover:bg-blue-50 cursor-pointer whitespace-nowrap"
                      >
                        + matière
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssignRows(assignRows.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                        aria-label="Retirer cette ligne"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      </SchoolDrawer>

      {/* Drawer Détail 4 onglets */}
      <SchoolDrawer
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detail ? `${detail.teacher.last_name} ${detail.teacher.first_name}` : 'Fiche enseignant'}
        subtitle={detail ? `${detail.teacher.employee_code} · ${detail.teacher.specialty}` : undefined}
        width="lg"
      >
        {detailLoading || !detail ? (
          <SchoolSkeletonTable rows={5} cols={3} />
        ) : (
          <div className="space-y-4 text-xs">
            <SchoolTabBar
              activeTab={detailTab}
              onChange={setDetailTab}
              tabs={[
                { id: 'info', label: 'Informations' },
                { id: 'assignments', label: 'Classes & Matières', count: detail.assignments.length },
                { id: 'timetable', label: 'Emploi du temps', count: detail.timetableSessions.length },
                { id: 'history', label: 'Historique', count: detail.history.length },
              ]}
            />

            {detailTab === 'info' && (
              <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-[#F8FAFC]">
                <div className="flex justify-between px-4 py-2.5"><dt className="text-[#64748B]">Matricule</dt><dd className="font-mono">{detail.teacher.employee_code}</dd></div>
                <div className="flex justify-between px-4 py-2.5"><dt className="text-[#64748B]">Email</dt><dd>{detail.teacher.email}</dd></div>
                <div className="flex justify-between px-4 py-2.5"><dt className="text-[#64748B]">Téléphone</dt><dd className="font-mono">{detail.teacher.phone || '—'}</dd></div>
                <div className="flex justify-between px-4 py-2.5"><dt className="text-[#64748B]">Spécialité</dt><dd>{detail.teacher.specialty}</dd></div>
                <div className="flex justify-between px-4 py-2.5"><dt className="text-[#64748B]">Accès portail</dt><dd>{detail.teacher.linked_school_user_id ? detail.teacher.account_status || 'Actif' : 'Non créé'}</dd></div>
              </dl>
            )}

            {detailTab === 'assignments' && (
              detail.assignments.length === 0 ? (
                <p className="text-[#64748B]">Aucune affectation enregistrée.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detail.assignments.map((a) => (
                    <li key={a.id} className="flex items-center justify-between px-4 py-2.5">
                      <div>
                        <p className="font-semibold text-[#0F172A]">{a.class_name} <span className="font-normal text-[#64748B]">({a.class_level})</span></p>
                        <p className="text-[11px] text-[#64748B]">{a.subject_name || 'Général'} · {a.academic_year_name}</p>
                      </div>
                      {a.is_homeroom ? <SchoolStatusText tone="info" label="Prof. principal" /> : null}
                    </li>
                  ))}
                </ul>
              )
            )}

            {detailTab === 'timetable' && (
              detail.timetableSessions.length === 0 ? (
                <p className="text-[#64748B]">Aucune séance planifiée dans l’emploi du temps.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detail.timetableSessions.map((s) => (
                    <li key={s.id} className="flex items-center justify-between px-4 py-2.5">
                      <div>
                        <p className="font-semibold text-[#0F172A]">{DAY_LABELS[s.day_of_week] || `Jour ${s.day_of_week}`} · {s.start_time}–{s.end_time}</p>
                        <p className="text-[11px] text-[#64748B]">{s.class_name || '—'} · {s.subject_name || '—'}{s.room ? ` · Salle ${s.room}` : ''}</p>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">{s.academic_year_name || ''}</span>
                    </li>
                  ))}
                </ul>
              )
            )}

            {detailTab === 'history' && (
              detail.history.length === 0 ? (
                <p className="text-[#64748B]">Aucun événement enregistré.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detail.history.map((h) => (
                    <li key={h.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                      <div>
                        <p className="text-[#0F172A]">{h.summary}</p>
                        <p className="text-[11px] text-[#64748B]">{h.actor_email}</p>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">{formatDateShort(h.created_at)}</span>
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        )}
      </SchoolDrawer>

      {/* Drawer Invitation Portail */}
      <SchoolDrawer
        open={Boolean(inviteTarget)}
        onClose={() => { setInviteTarget(null); setInviteUrl(null); }}
        title="Créer un accès portail enseignant"
        subtitle={inviteTarget ? `${inviteTarget.first_name} ${inviteTarget.last_name} (${inviteTarget.email})` : undefined}
        width="sm"
        footer={
          !inviteUrl ? (
            <button type="button" disabled={busy} onClick={() => void handleCreatePortalInvite()} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer">
              {busy ? 'Génération...' : 'Générer le lien d’activation'}
            </button>
          ) : undefined
        }
      >
        <div className="space-y-3 text-xs">
          {inviteUrl ? (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-900">
              <p className="font-semibold">Lien d’activation prêt</p>
              <p className="break-all font-mono text-[11px]">{inviteUrl}</p>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(inviteUrl)}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-800 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Copier le lien</span>
              </button>
            </div>
          ) : (
            <p className="text-[#64748B]">
              Un compte enseignant sera créé avec l’adresse <strong>{inviteTarget?.email}</strong> et lié à ses classes affectées.
            </p>
          )}
        </div>
      </SchoolDrawer>

      {/* Drawer Import */}
      <SchoolDrawer open={importOpen} onClose={() => setImportOpen(false)} title="Importer des enseignants" width="xl">
        <DataImportWizardView
          academicYears={academicYears}
          selectedYearId={selectedYearId}
          lockedEntityType="teachers"
          compact
          onImportCompleted={async () => {
            await loadTeachers();
            await onRefresh();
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
