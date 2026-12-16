import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { onboardingApi } from '../../services/onboardingApi';
import { pedagogyApi } from '../../services/pedagogyApi';
import { schoolAppApi } from '../../services/schoolAppApi';
import type { OnboardingStateResponse } from '../../types/onboarding';
import type {
  AcademicYearItem,
  SchoolClassItem,
  SchoolNavTarget,
  SchoolSettingsData,
  SubjectItem,
  TeacherItem,
} from '../../types/schoolApp';
import { DataImportWizardView } from './DataImportWizardView';
import {
  SchoolSkeletonCards,
  SchoolStepper,
  SchoolStatusText,
  SchoolToastBanner,
  type SchoolStepItem,
} from './ui/SchoolUiPrimitives';

interface OnboardingWizardViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  teachers: TeacherItem[];
  selectedYearId: string;
  onRefreshWorkspace: () => Promise<void>;
  onNavigateModule: (target: SchoolNavTarget) => void;
  onExitToDashboard?: () => void;
}

const STEPS: SchoolStepItem[] = [
  { id: 1, label: 'Année scolaire & périodes', shortLabel: 'Année' },
  { id: 2, label: 'Niveaux & classes', shortLabel: 'Classes' },
  { id: 3, label: 'Enseignants', shortLabel: 'Enseignants' },
  { id: 4, label: 'Matières & coefficients', shortLabel: 'Matières' },
  { id: 5, label: 'Affectations pédagogiques', shortLabel: 'Affectations' },
  { id: 6, label: 'Élèves & inscriptions', shortLabel: 'Élèves' },
  { id: 7, label: 'Responsables légaux', shortLabel: 'Responsables' },
  { id: 8, label: 'Vérification & finalisation', shortLabel: 'Validation' },
];

const SUBJECT_PRESETS = [
  { name: 'Mathématiques', code: 'MATH', level: 'Tronc commun', coefficient: 4 },
  { name: 'Français', code: 'FR', level: 'Tronc commun', coefficient: 3 },
  { name: 'Arabe', code: 'AR', level: 'Tronc commun', coefficient: 3 },
  { name: 'Anglais', code: 'ANG', level: 'Tronc commun', coefficient: 2 },
  { name: 'Physique-Chimie', code: 'PC', level: 'Collège', coefficient: 3 },
  { name: 'SVT', code: 'SVT', level: 'Collège', coefficient: 2 },
  { name: 'Histoire-Géographie', code: 'HG', level: 'Collège', coefficient: 2 },
  { name: 'Informatique', code: 'INFO', level: 'Tronc commun', coefficient: 1 },
];

export function OnboardingWizardView({
  academicYears,
  classes,
  teachers,
  selectedYearId,
  onRefreshWorkspace,
  onNavigateModule,
  onExitToDashboard,
}: OnboardingWizardViewProps) {
  const [state, setState] = useState<OnboardingStateResponse | null>(null);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Carte repliable Identité de l'établissement (étape 1)
  const [showIdentity, setShowIdentity] = useState(false);
  const [schoolForm, setSchoolForm] = useState<SchoolSettingsData>({
    name: '',
    address: '',
    city: '',
    phone: '',
    contactEmail: '',
    website: '',
    logoUrl: '',
    currency: 'MAD',
    institutionType: 'primaire_college_lycee',
    adminManagerName: '',
    levels: ['Primaire', 'Collège', 'Lycée'],
    enabledFeeCategories: ['inscription', 'mensualite'],
    estimatedStudents: null,
  });

  // Étape 1 : Année scolaire
  const [useExistingYearId, setUseExistingYearId] = useState('');
  const [yearName, setYearName] = useState('2026-2027');
  const [yearStart, setYearStart] = useState('2026-09-01');
  const [yearEnd, setYearEnd] = useState('2027-06-30');
  const [termMode, setTermMode] = useState<'trimesters' | 'semesters'>('trimesters');

  // Étape 2 : Classes
  const [classMode, setClassMode] = useState<'manual' | 'import'>('manual');
  const [classRows, setClassRows] = useState<Array<{ name: string; level: string; maxCapacity: number }>>([
    { name: 'CP-A', level: 'Primaire', maxCapacity: 28 },
    { name: 'CE1-A', level: 'Primaire', maxCapacity: 28 },
  ]);

  // Étape 3 : Enseignants
  const [teacherMode, setTeacherMode] = useState<'manual' | 'import'>('manual');
  const [tFirst, setTFirst] = useState('');
  const [tLast, setTLast] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tPhone, setTPhone] = useState('');
  const [tSpecialty, setTSpecialty] = useState('');

  // Étape 4 : Matières
  const [subjectMode, setSubjectMode] = useState<'manual' | 'import'>('manual');
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subLevel, setSubLevel] = useState('Tronc commun');
  const [subCoeff, setSubCoeff] = useState(2);

  // Étape 5 : Affectations
  const [assignMode, setAssignMode] = useState<'manual' | 'import'>('manual');
  const [aTeacherId, setATeacherId] = useState('');
  const [aClassId, setAClassId] = useState('');
  const [aSubjectId, setASubjectId] = useState('');
  const [aHomeroom, setAHomeroom] = useState(false);

  // Étape 6 : Élèves
  const [studentMode, setStudentMode] = useState<'manual' | 'import'>('manual');
  const [sFirst, setSFirst] = useState('');
  const [sLast, setSLast] = useState('');
  const [sBirth, setSBirth] = useState('');
  const [sGender, setSGender] = useState<'M' | 'F' | 'N'>('M');
  const [sClassId, setSClassId] = useState('');

  // Étape 7 : Responsables
  const [guardianMode, setGuardianMode] = useState<'manual' | 'import'>('manual');
  const [gFirst, setGFirst] = useState('');
  const [gLast, setGLast] = useState('');
  const [gRel, setGRel] = useState('Père');
  const [gPhone, setGPhone] = useState('');
  const [gEmail, setGEmail] = useState('');

  const activeYear =
    academicYears.find((y) => y.id === selectedYearId) ||
    academicYears.find((y) => y.status === 'active') ||
    academicYears[0] ||
    null;

  const loadState = useCallback(async () => {
    try {
      const [st, subs] = await Promise.all([
        onboardingApi.getState(),
        schoolAppApi.listSubjects().catch(() => ({ items: [] })),
      ]);
      setState(st);
      setSubjects(subs.items);
      if (st.schoolSettings) {
        setSchoolForm((prev) => ({ ...prev, ...st.schoolSettings }));
      }
      const savedStep = Math.max(1, Math.min(8, st.progress.currentStep || 1));
      setStep(savedStep);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger l’assistant.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (activeYear && !useExistingYearId) {
      setUseExistingYearId(activeYear.id);
    }
  }, [activeYear, useExistingYearId]);

  const completedSteps = state?.progress.completedSteps || [];

  const persistStep = async (nextStep: number, markDone?: number) => {
    const nextCompleted = markDone
      ? Array.from(new Set([...completedSteps, markDone])).sort((a, b) => a - b)
      : completedSteps;
    const updated = await onboardingApi.saveProgress({
      status: nextStep >= 8 && state?.progress.status === 'completed' ? 'completed' : 'in_progress',
      currentStep: nextStep,
      completedSteps: nextCompleted,
    });
    setState(updated);
    setStep(nextStep);
  };

  const refreshAll = async () => {
    await onRefreshWorkspace();
    const [st, subs] = await Promise.all([
      onboardingApi.getState(),
      schoolAppApi.listSubjects().catch(() => ({ items: [] })),
    ]);
    setState(st);
    setSubjects(subs.items);
  };

  const handleSaveIdentity = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const st = await onboardingApi.saveSchoolInfoStep({
        name: schoolForm.name,
        city: schoolForm.city || 'Casablanca',
        address: schoolForm.address,
        phone: schoolForm.phone,
        contactEmail: schoolForm.contactEmail,
        website: schoolForm.website,
        currency: 'MAD',
        institutionType: schoolForm.institutionType || 'primaire_college_lycee',
        levels: schoolForm.levels.length > 0 ? schoolForm.levels : ['Primaire', 'Collège', 'Lycée'],
        adminManagerName: schoolForm.adminManagerName || 'Direction',
      });
      setState(st);
      await onRefreshWorkspace();
      setNotice('Informations établissement enregistrées.');
      setShowIdentity(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’enregistrement.');
    } finally {
      setBusy(false);
    }
  };

  const handleStep1Save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (useExistingYearId) {
        await onboardingApi.saveAcademicYearStep({ useExistingYearId });
      } else {
        const terms =
          termMode === 'semesters'
            ? [
                { name: 'Semestre 1', startDate: yearStart, endDate: `${yearEnd.slice(0, 4)}-01-31` },
                { name: 'Semestre 2', startDate: `${yearEnd.slice(0, 4)}-02-01`, endDate: yearEnd },
              ]
            : undefined;
        await onboardingApi.saveAcademicYearStep({
          name: yearName.trim(),
          startDate: yearStart,
          endDate: yearEnd,
          terms,
        });
      }
      await refreshAll();
      await persistStep(2, 1);
      setNotice('Année scolaire enregistrée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer l’année.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveClasses = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeYear) {
      setError('Veuillez d’abord créer ou sélectionner une année scolaire à l’étape 1.');
      return;
    }
    const valid = classRows.filter((r) => r.name.trim() && r.level.trim());
    if (valid.length === 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await onboardingApi.saveClassesStep({
        academicYearId: activeYear.id,
        classes: valid.map((r) => ({
          name: r.name.trim(),
          level: r.level.trim(),
          maxCapacity: Math.max(1, Number(r.maxCapacity) || 28),
        })),
      });
      await refreshAll();
      setNotice(
        `${res.createdCount} classe(s) ajoutée(s)${
          res.skippedDuplicates.length ? ` (${res.skippedDuplicates.length} déjà existante(s))` : ''
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer les classes.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTeacher = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.createTeacher({
        firstName: tFirst.trim(),
        lastName: tLast.trim(),
        email: tEmail.trim(),
        phone: tPhone.trim() || undefined,
        specialty: tSpecialty.trim() || 'Général',
      });
      setTFirst('');
      setTLast('');
      setTEmail('');
      setTPhone('');
      setTSpecialty('');
      await refreshAll();
      setNotice('Enseignant ajouté.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter l’enseignant.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPresetSubjects = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await onboardingApi.saveSubjectsStep({
        subjects: SUBJECT_PRESETS.map((s) => ({ name: s.name, code: s.code, level: s.level })),
      });
      await refreshAll();
      setNotice(`${res.createdCount} matière(s) standard ajoutée(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter les matières.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSubject = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await pedagogyApi.createSubject({
        name: subName.trim(),
        code: subCode.trim() || undefined,
        level: subLevel.trim() || 'Tronc commun',
        coefficient: Number(subCoeff) || 1,
        academicYearId: activeYear?.id || null,
      });
      setSubName('');
      setSubCode('');
      setSubCoeff(2);
      await refreshAll();
      setNotice('Matière ajoutée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter la matière.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddAssignment = async (e: FormEvent) => {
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
      setASubjectId('');
      setAHomeroom(false);
      await refreshAll();
      setNotice('Affectation enregistrée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer l’affectation.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddStudent = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.createStudent({
        firstName: sFirst.trim(),
        lastName: sLast.trim(),
        birthDate: sBirth || undefined,
        gender: sGender,
        initialEnrollment:
          sClassId && activeYear
            ? { academicYearId: activeYear.id, classId: sClassId, status: 'confirmee' }
            : undefined,
      });
      setSFirst('');
      setSLast('');
      setSBirth('');
      await refreshAll();
      setNotice('Élève ajouté.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter l’élève.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddGuardian = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.createGuardian({
        firstName: gFirst.trim(),
        lastName: gLast.trim(),
        relationship: gRel,
        phone: gPhone.trim(),
        email: gEmail.trim() || undefined,
      });
      setGFirst('');
      setGLast('');
      setGPhone('');
      setGEmail('');
      await refreshAll();
      setNotice('Responsable légal ajouté.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ajouter le responsable.');
    } finally {
      setBusy(false);
    }
  };

  const handleContinue = async () => {
    if (step === 1) {
      await handleStep1Save();
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await persistStep(Math.min(8, step + 1), step);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de progression.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAndLater = async () => {
    setBusy(true);
    try {
      await onboardingApi.saveProgress({ status: 'in_progress', currentStep: step, completedSteps });
      if (onExitToDashboard) {
        onExitToDashboard();
      } else {
        onNavigateModule({ pageId: 'school_home' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFinalize = async () => {
    setBusy(true);
    setError(null);
    try {
      await onboardingApi.completeOnboarding();
      await refreshAll();
      setNotice('Configuration initiale finalisée.');
      onNavigateModule({ pageId: 'school_home' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de finaliser.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <SchoolSkeletonCards count={4} />;
  }

  const counts = state?.counts || {
    academicYears: academicYears.length,
    terms: 0,
    classes: classes.length,
    students: 0,
    enrollments: 0,
    teachers: teachers.length,
    subjects: subjects.length,
    assignments: 0,
    guardians: 0,
    feeTypes: 0,
    users: 0,
  };

  const ModeToggle = ({
    mode,
    setMode,
    manualLabel,
  }: {
    mode: 'manual' | 'import';
    setMode: (m: 'manual' | 'import') => void;
    manualLabel: string;
  }) => (
    <div className="inline-flex rounded-lg border border-slate-200 bg-[#F8FAFC] p-0.5 text-xs">
      <button
        type="button"
        onClick={() => setMode('manual')}
        className={`rounded-md px-3 py-1.5 font-medium cursor-pointer whitespace-nowrap ${
          mode === 'manual' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-slate-900'
        }`}
      >
        {manualLabel}
      </button>
      <button
        type="button"
        onClick={() => setMode('import')}
        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer whitespace-nowrap ${
          mode === 'import' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-slate-900'
        }`}
      >
        <Upload className="w-3.5 h-3.5" />
        <span>Importer Excel / CSV</span>
      </button>
    </div>
  );

  const yearClasses = classes.filter(
    (c) => c.status === 'active' && (!activeYear || c.academic_year_id === activeYear.id)
  );

  return (
    <div className="space-y-5">
      {/* En-tête + Stepper */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-[#0F172A]">
              Assistant de configuration scolaire
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Mettez en place votre structure en 8 étapes. Votre progression est sauvegardée automatiquement.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveAndLater()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Terminer plus tard</span>
          </button>
        </div>

        <SchoolStepper
          steps={STEPS}
          currentStep={step}
          completedSteps={completedSteps}
          onStepClick={(s) => setStep(s)}
        />
      </section>

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      {/* Contenu de l'étape active */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        {step === 1 && (
          <div className="space-y-5">
            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC]">
              <button
                type="button"
                onClick={() => setShowIdentity((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#0F172A] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#2563EB]" />
                  <span>Identité de l’établissement ({schoolForm.name || 'À compléter'})</span>
                </span>
                {showIdentity ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showIdentity && (
                <form
                  onSubmit={handleSaveIdentity}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 p-4 text-xs"
                >
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Nom *</span>
                    <input
                      type="text"
                      required
                      value={schoolForm.name}
                      onChange={(e) => setSchoolForm({ ...schoolForm, name: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Ville *</span>
                    <input
                      type="text"
                      required
                      value={schoolForm.city}
                      onChange={(e) => setSchoolForm({ ...schoolForm, city: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Responsable administratif</span>
                    <input
                      type="text"
                      value={schoolForm.adminManagerName || ''}
                      onChange={(e) => setSchoolForm({ ...schoolForm, adminManagerName: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Téléphone</span>
                    <input
                      type="text"
                      value={schoolForm.phone}
                      onChange={(e) => setSchoolForm({ ...schoolForm, phone: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-medium text-slate-700">Adresse</span>
                    <input
                      type="text"
                      value={schoolForm.address}
                      onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    />
                  </label>
                  <div className="sm:col-span-3 flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Enregistrer l’identité
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-display font-bold text-[#0F172A]">
                  1. Année scolaire et périodes
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Sélectionnez une année existante ou créez l’année active avec ses trimestres ou semestres.
                </p>
              </div>

              {academicYears.length > 0 && (
                <label className="block max-w-md space-y-1 text-xs">
                  <span className="font-medium text-slate-700">Utiliser une année existante</span>
                  <select
                    value={useExistingYearId}
                    onChange={(e) => setUseExistingYearId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="">+ Créer une nouvelle année scolaire</option>
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name} ({y.status === 'active' ? 'Active' : y.status === 'archived' ? 'Clôturée' : 'Préparatoire'}) — {y.terms.length} période(s)
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {!useExistingYearId && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Libellé *</span>
                    <input
                      type="text"
                      value={yearName}
                      onChange={(e) => setYearName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Début *</span>
                    <input
                      type="date"
                      value={yearStart}
                      onChange={(e) => setYearStart(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Fin *</span>
                    <input
                      type="date"
                      value={yearEnd}
                      onChange={(e) => setYearEnd(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Découpage</span>
                    <select
                      value={termMode}
                      onChange={(e) => setTermMode(e.target.value as 'trimesters' | 'semesters')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="trimesters">3 trimestres</option>
                      <option value="semesters">2 semestres</option>
                    </select>
                  </label>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-bold text-[#0F172A]">
                  2. Niveaux et classes ({counts.classes} enregistrée(s))
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Année ciblée : {activeYear ? activeYear.name : 'Aucune année sélectionnée'}.
                </p>
              </div>
              <ModeToggle mode={classMode} setMode={setClassMode} manualLabel="Saisie manuelle" />
            </div>

            {classMode === 'manual' ? (
              <form onSubmit={handleSaveClasses} className="space-y-3">
                {classRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs">
                    <input
                      type="text"
                      placeholder="Nom (ex. CE1-A)"
                      value={row.name}
                      onChange={(e) => {
                        const next = [...classRows];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setClassRows(next);
                      }}
                      className="sm:col-span-5 rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      type="text"
                      placeholder="Niveau (ex. Primaire)"
                      value={row.level}
                      onChange={(e) => {
                        const next = [...classRows];
                        next[idx] = { ...next[idx], level: e.target.value };
                        setClassRows(next);
                      }}
                      className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={row.maxCapacity}
                      onChange={(e) => {
                        const next = [...classRows];
                        next[idx] = { ...next[idx], maxCapacity: Number(e.target.value) || 28 };
                        setClassRows(next);
                      }}
                      className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setClassRows(classRows.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 inline-flex justify-center rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                      aria-label="Retirer la ligne"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setClassRows([...classRows, { name: '', level: 'Primaire', maxCapacity: 28 }])}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter une ligne</span>
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-[#0F172A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    Enregistrer ces classes
                  </button>
                </div>
              </form>
            ) : (
              <DataImportWizardView
                academicYears={academicYears}
                selectedYearId={activeYear?.id || ''}
                lockedEntityType="classes"
                compact
                onImportCompleted={refreshAll}
              />
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-bold text-[#0F172A]">
                  3. Enseignants ({counts.teachers} enregistré(s))
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Ajoutez rapidement vos professeurs ou importez votre liste Excel.
                </p>
              </div>
              <ModeToggle mode={teacherMode} setMode={setTeacherMode} manualLabel="Ajout rapide" />
            </div>

            {teacherMode === 'manual' ? (
              <form onSubmit={handleAddTeacher} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <input required placeholder="Nom *" value={tLast} onChange={(e) => setTLast(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <input required placeholder="Prénom *" value={tFirst} onChange={(e) => setTFirst(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <input required type="email" placeholder="Email professionnel *" value={tEmail} onChange={(e) => setTEmail(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <input placeholder="Téléphone" value={tPhone} onChange={(e) => setTPhone(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <input required placeholder="Spécialité (ex. Français) *" value={tSpecialty} onChange={(e) => setTSpecialty(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <button type="submit" disabled={busy} className="rounded-lg bg-[#0F172A] px-3.5 py-2 font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer">
                  Ajouter l’enseignant
                </button>
              </form>
            ) : (
              <DataImportWizardView
                academicYears={academicYears}
                selectedYearId={activeYear?.id || ''}
                lockedEntityType="teachers"
                compact
                onImportCompleted={refreshAll}
              />
            )}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-bold text-[#0F172A]">
                  4. Matières et coefficients ({counts.subjects} enregistrée(s))
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Référentiel unique partagé avec la gestion pédagogique et les bulletins.
                </p>
              </div>
              <ModeToggle mode={subjectMode} setMode={setSubjectMode} manualLabel="Ajout / Modèles" />
            </div>

            {subjectMode === 'manual' ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-xs">
                  <span className="text-slate-700">
                    Démarrage rapide : charger les 8 matières fondamentales (Mathématiques, Français, Arabe, Anglais, PC, SVT, HG, Informatique).
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAddPresetSubjects()}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-[#0F172A] hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Ajouter le pack standard
                  </button>
                </div>
                <form onSubmit={handleAddSubject} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
                  <input required placeholder="Nom de la matière *" value={subName} onChange={(e) => setSubName(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2" />
                  <input placeholder="Code (ex. MATH)" value={subCode} onChange={(e) => setSubCode(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                  <input placeholder="Niveau" value={subLevel} onChange={(e) => setSubLevel(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                  <div className="flex gap-2">
                    <input type="number" step="0.5" min="0.5" max="20" value={subCoeff} onChange={(e) => setSubCoeff(Number(e.target.value) || 1)} className="w-20 rounded-lg border border-slate-300 px-2.5 py-2 font-mono" title="Coefficient" />
                    <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-[#0F172A] px-3 py-2 font-medium text-white hover:bg-slate-800 cursor-pointer">
                      Ajouter
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <DataImportWizardView
                academicYears={academicYears}
                selectedYearId={activeYear?.id || ''}
                lockedEntityType="subjects"
                compact
                onImportCompleted={refreshAll}
              />
            )}
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-bold text-[#0F172A]">
                  5. Affectations pédagogiques ({counts.assignments ?? 0} enregistrée(s))
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Associez vos enseignants aux classes et matières de l’année {activeYear?.name || ''}.
                </p>
              </div>
              <ModeToggle mode={assignMode} setMode={setAssignMode} manualLabel="Affectation rapide" />
            </div>

            {assignMode === 'manual' ? (
              <form onSubmit={handleAddAssignment} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <select required value={aTeacherId} onChange={(e) => setATeacherId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Choisir un enseignant *</option>
                  {teachers.filter((t) => t.status === 'active').map((t) => (
                    <option key={t.id} value={t.id}>{t.last_name} {t.first_name}</option>
                  ))}
                </select>
                <select required value={aClassId} onChange={(e) => setAClassId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Choisir une classe *</option>
                  {yearClasses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.level})</option>
                  ))}
                </select>
                <select value={aSubjectId} onChange={(e) => setASubjectId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Matière (optionnel)</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#0F172A] px-3.5 py-2 font-medium text-white hover:bg-slate-800 cursor-pointer">
                  Associer
                </button>
                <label className="sm:col-span-4 inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={aHomeroom} onChange={(e) => setAHomeroom(e.target.checked)} />
                  <span>Définir comme professeur principal de la classe</span>
                </label>
              </form>
            ) : (
              <DataImportWizardView
                academicYears={academicYears}
                selectedYearId={activeYear?.id || ''}
                lockedEntityType="assignments"
                compact
                onImportCompleted={refreshAll}
              />
            )}
          </div>
        )}

        {step === 6 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-bold text-[#0F172A]">
                  6. Élèves et inscriptions ({counts.students} élève(s), {counts.enrollments ?? 0} inscription(s))
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Saisissez un élève ou importez votre fichier Excel/CSV complet.
                </p>
              </div>
              <ModeToggle mode={studentMode} setMode={setStudentMode} manualLabel="Ajout rapide" />
            </div>

            {studentMode === 'manual' ? (
              <form onSubmit={handleAddStudent} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <input required placeholder="Nom *" value={sLast} onChange={(e) => setSLast(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <input required placeholder="Prénom *" value={sFirst} onChange={(e) => setSFirst(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <input type="date" value={sBirth} onChange={(e) => setSBirth(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <select value={sGender} onChange={(e) => setSGender(e.target.value as 'M' | 'F' | 'N')} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="M">Garçon</option>
                  <option value="F">Fille</option>
                  <option value="N">Non précisé</option>
                </select>
                <select value={sClassId} onChange={(e) => setSClassId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="">Classe d’inscription (optionnel)</option>
                  {yearClasses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.level})</option>
                  ))}
                </select>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#0F172A] px-3.5 py-2 font-medium text-white hover:bg-slate-800 cursor-pointer">
                  Ajouter l’élève
                </button>
              </form>
            ) : (
              <DataImportWizardView
                academicYears={academicYears}
                selectedYearId={activeYear?.id || ''}
                lockedEntityType="students"
                compact
                onImportCompleted={refreshAll}
              />
            )}
          </div>
        )}

        {step === 7 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-bold text-[#0F172A]">
                  7. Responsables légaux ({counts.guardians ?? 0} profil(s))
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Les profils sont dédupliqués automatiquement pour rattacher plusieurs enfants à un même parent.
                </p>
              </div>
              <ModeToggle mode={guardianMode} setMode={setGuardianMode} manualLabel="Ajout rapide" />
            </div>

            {guardianMode === 'manual' ? (
              <form onSubmit={handleAddGuardian} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <input required placeholder="Nom *" value={gLast} onChange={(e) => setGLast(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <input required placeholder="Prénom *" value={gFirst} onChange={(e) => setGFirst(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <select value={gRel} onChange={(e) => setGRel(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="Père">Père</option>
                  <option value="Mère">Mère</option>
                  <option value="Tuteur">Tuteur légal</option>
                  <option value="Parent">Autre parent</option>
                </select>
                <input required placeholder="Téléphone *" value={gPhone} onChange={(e) => setGPhone(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <input type="email" placeholder="Email (optionnel)" value={gEmail} onChange={(e) => setGEmail(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
                <button type="submit" disabled={busy} className="rounded-lg bg-[#0F172A] px-3.5 py-2 font-medium text-white hover:bg-slate-800 cursor-pointer">
                  Ajouter le responsable
                </button>
              </form>
            ) : (
              <DataImportWizardView
                academicYears={academicYears}
                selectedYearId={activeYear?.id || ''}
                lockedEntityType="guardians"
                compact
                onImportCompleted={refreshAll}
              />
            )}
          </div>
        )}

        {step === 8 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-display font-bold text-[#0F172A]">
                8. Vérification et finalisation
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Contrôlez vos compteurs réels avant d’activer l’espace de gestion scolaire. Vous pourrez toujours compléter ultérieurement.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'Années scolaires', value: counts.academicYears, targetStep: 1 },
                { label: 'Périodes', value: counts.terms ?? 0, targetStep: 1 },
                { label: 'Classes', value: counts.classes, targetStep: 2 },
                { label: 'Enseignants', value: counts.teachers, targetStep: 3 },
                { label: 'Matières', value: counts.subjects, targetStep: 4 },
                { label: 'Affectations', value: counts.assignments ?? 0, targetStep: 5 },
                { label: 'Élèves', value: counts.students, targetStep: 6 },
                { label: 'Responsables légaux', value: counts.guardians ?? 0, targetStep: 7 },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setStep(item.targetStep)}
                  className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 text-left hover:border-[#2563EB]/40 cursor-pointer space-y-1.5"
                >
                  <p className="text-[#64748B]">{item.label}</p>
                  <p className="text-xl font-display font-bold font-mono tabular-nums text-[#0F172A]">
                    {item.value}
                  </p>
                  <SchoolStatusText
                    tone={item.value > 0 ? 'success' : 'warning'}
                    label={item.value > 0 ? 'Configuré' : 'À compléter'}
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Barre de navigation de l'assistant */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            disabled={step <= 1 || busy}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Précédent</span>
          </button>

          <div className="flex items-center gap-2">
            {step < 8 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleContinue()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{busy ? 'Enregistrement...' : 'Enregistrer et continuer'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFinalize()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{busy ? 'Finalisation...' : 'Finaliser la configuration'}</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
