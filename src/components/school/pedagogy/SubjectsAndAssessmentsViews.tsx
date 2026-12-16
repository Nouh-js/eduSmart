import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  ClipboardEdit,
  Edit3,
  FileSpreadsheet,
  Link2,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { pedagogyApi } from '../../../services/pedagogyApi';
import type { SchoolRole } from '../../../types/saas';
import type { AcademicYearItem, SchoolClassItem, TeacherItem } from '../../../types/schoolApp';
import type {
  AssessmentItem,
  AssessmentStatus,
  AssessmentTypeItem,
  DetailedSubjectItem,
} from '../../../types/pedagogy';

interface SubjectsViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  teachers: TeacherItem[];
  selectedYearId: string;
  levels: string[];
  schoolRole: SchoolRole;
  onRefreshParent: () => Promise<void>;
}

export function SubjectsView({
  classes,
  teachers,
  selectedYearId,
  levels,
  schoolRole,
  onRefreshParent,
}: SubjectsViewProps) {
  const [subjects, setSubjects] = useState<DetailedSubjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<DetailedSubjectItem | null>(null);
  const [assignModalSubject, setAssignModalSubject] = useState<DetailedSubjectItem | null>(null);

  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formLevel, setFormLevel] = useState(levels[0] || 'Tous niveaux');
  const [formCoeff, setFormCoeff] = useState('2');
  const [formTeacherId, setFormTeacherId] = useState('');
  const [formDesc, setFormDesc] = useState('');

  const [assignClassId, setAssignClassId] = useState('');
  const [assignTeacherId, setAssignTeacherId] = useState('');
  const [assignCoeff, setAssignCoeff] = useState('2');

  const canManage = schoolRole === 'direction' || schoolRole === 'administration';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pedagogyApi.listSubjects({
        q: search || undefined,
        status: statusFilter,
        academicYearId: selectedYearId || undefined,
      });
      setSubjects(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des matières.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, selectedYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingSubject(null);
    setFormName('');
    setFormCode('');
    setFormLevel(levels[0] || 'Tous niveaux');
    setFormCoeff('2');
    setFormTeacherId('');
    setFormDesc('');
    setShowCreateModal(true);
  };

  const openEdit = (sub: DetailedSubjectItem) => {
    setEditingSubject(sub);
    setFormName(sub.name);
    setFormCode(sub.code);
    setFormLevel(sub.level);
    setFormCoeff(String(sub.coefficient));
    setFormTeacherId(sub.teacher_id || '');
    setFormDesc(sub.description || '');
    setShowCreateModal(true);
  };

  const handleSaveSubject = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      if (editingSubject) {
        await pedagogyApi.updateSubject(editingSubject.id, {
          name: formName,
          code: formCode,
          level: formLevel,
          coefficient: Number(formCoeff) || 1,
          teacherId: formTeacherId || null,
          description: formDesc,
        });
        setNotice(`Matière « ${formName} » mise à jour.`);
      } else {
        await pedagogyApi.createSubject({
          name: formName,
          code: formCode || undefined,
          level: formLevel,
          coefficient: Number(formCoeff) || 1,
          teacherId: formTeacherId || null,
          academicYearId: selectedYearId || null,
          description: formDesc || undefined,
        });
        setNotice(`Matière « ${formName} » créée.`);
      }
      setShowCreateModal(false);
      await Promise.all([load(), onRefreshParent()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    }
  };

  const handleToggleArchive = async (sub: DetailedSubjectItem) => {
    setError(null);
    try {
      const nextStatus = sub.status === 'archived' ? 'active' : 'archived';
      await pedagogyApi.updateSubject(sub.id, { status: nextStatus });
      setNotice(
        nextStatus === 'archived' ? `Matière « ${sub.name} » archivée.` : `Matière « ${sub.name} » réactivée.`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de modifier le statut.');
    }
  };

  const openAssignModal = (sub: DetailedSubjectItem) => {
    const yearClasses = classes.filter(
      (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
    );
    setAssignModalSubject(sub);
    setAssignClassId(yearClasses[0]?.id || '');
    setAssignTeacherId(sub.teacher_id || '');
    setAssignCoeff(String(sub.coefficient));
  };

  const handleAssignClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignModalSubject || !assignClassId || !selectedYearId) return;
    setError(null);
    try {
      await pedagogyApi.assignSubjectToClass(assignModalSubject.id, {
        academicYearId: selectedYearId,
        classId: assignClassId,
        teacherId: assignTeacherId || null,
        coefficient: Number(assignCoeff) || assignModalSubject.coefficient,
      });
      setAssignModalSubject(null);
      setNotice(`Matière « ${assignModalSubject.name} » associée à la classe.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’affectation.');
    }
  };

  const activeClasses = classes.filter(
    (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
  );

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}

      {/* Barre de recherche & actions */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher matière ou code..."
              className="pl-8 pr-3 py-2 border border-slate-200 rounded-lg min-w-[220px]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'active' | 'archived' | 'all')}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="active">Actives</option>
            <option value="archived">Archivées</option>
            <option value="all">Toutes</option>
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter une matière</span>
          </button>
        )}
      </section>

      {/* Liste des matières */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#2563EB]" />
            <span>Référentiel des matières ({subjects.length})</span>
          </h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des matières...</div>
        ) : subjects.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucune matière trouvée sur ce périmètre.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Matière</th>
                  <th className="px-4 py-3 font-medium">Niveau</th>
                  <th className="px-4 py-3 font-medium">Coeff. défaut</th>
                  <th className="px-4 py-3 font-medium">Responsable</th>
                  <th className="px-4 py-3 font-medium">Classes associées</th>
                  {canManage && <th className="px-4 py-3 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-3">
                      <p className="font-semibold text-slate-900">{sub.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {sub.code}
                        {sub.status === 'archived' ? ' · Archivée' : ''}
                      </p>
                      {sub.description && (
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {sub.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{sub.level}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                      {sub.coefficient}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {sub.responsible_teacher_name || 'Non défini'}
                    </td>
                    <td className="px-4 py-3">
                      {sub.assignments.length === 0 ? (
                        <span className="text-slate-400">Aucune classe</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {sub.assignments.map((a) => (
                            <span
                              key={a.id}
                              className="inline-block border border-slate-200 bg-slate-50 rounded px-2 py-0.5 text-[11px] text-slate-700"
                            >
                              {a.class_name} (c.{a.coefficient})
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openAssignModal(sub)}
                            title="Associer à une classe"
                            className="p-1.5 text-slate-600 hover:text-[#2563EB] border border-slate-200 rounded-lg cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(sub)}
                            title="Modifier"
                            className="p-1.5 text-slate-600 hover:text-[#2563EB] border border-slate-200 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleArchive(sub)}
                            title={sub.status === 'archived' ? 'Réactiver' : 'Archiver'}
                            className="p-1.5 text-slate-600 hover:text-amber-700 border border-slate-200 rounded-lg cursor-pointer"
                          >
                            {sub.status === 'archived' ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modale Création / Modification matière */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                {editingSubject ? 'Modifier la matière' : 'Nouvelle matière'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveSubject(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Nom de la matière *</span>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ex : Mathématiques"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Code matière</span>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="Ex : MATH"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg uppercase"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Niveau scolaire</span>
                  <select
                    value={formLevel}
                    onChange={(e) => setFormLevel(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Tous niveaux">Tous niveaux</option>
                    {levels.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Coefficient par défaut</span>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    max="20"
                    required
                    value={formCoeff}
                    onChange={(e) => setFormCoeff(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-medium text-slate-700">Enseignant responsable</span>
                <select
                  value={formTeacherId}
                  onChange={(e) => setFormTeacherId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Non assigné</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.first_name} {t.last_name} ({t.specialty})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-medium text-slate-700">Description</span>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modale Association Matière -> Classe */}
      {assignModalSubject && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Associer « {assignModalSubject.name} » à une classe
              </h3>
              <button
                type="button"
                onClick={() => setAssignModalSubject(null)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {!selectedYearId || activeClasses.length === 0 ? (
              <p className="text-slate-500">Aucune classe active disponible sur l’année sélectionnée.</p>
            ) : (
              <form onSubmit={(e) => void handleAssignClass(e)} className="space-y-3">
                <label className="space-y-1 block">
                  <span className="font-medium text-slate-700">Classe *</span>
                  <select
                    required
                    value={assignClassId}
                    onChange={(e) => setAssignClassId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {activeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.level})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="font-medium text-slate-700">Coefficient dans cette classe</span>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    max="20"
                    required
                    value={assignCoeff}
                    onChange={(e) => setAssignCoeff(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-medium text-slate-700">Enseignant intervenant</span>
                  <select
                    value={assignTeacherId}
                    onChange={(e) => setAssignTeacherId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Non défini</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.first_name} {t.last_name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAssignModalSubject(null)}
                    className="px-4 py-2 text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                  >
                    Associer
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const ASSESSMENT_STATUS_LABELS: Record<AssessmentStatus, string> = {
  brouillon: 'Brouillon',
  programmee: 'Programmée',
  en_cours: 'En cours',
  terminee: 'Terminée (soumise)',
  validee: 'Validée & Verrouillée',
};

interface AssessmentsViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  teachers: TeacherItem[];
  selectedYearId: string;
  schoolRole: SchoolRole;
  onOpenGrades: (assessmentId: string) => void;
}

export function AssessmentsView({
  academicYears,
  classes,
  teachers,
  selectedYearId,
  schoolRole,
  onOpenGrades,
}: AssessmentsViewProps) {
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [subjects, setSubjects] = useState<DetailedSubjectItem[]>([]);
  const [types, setTypes] = useState<AssessmentTypeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [filterClassId, setFilterClassId] = useState('all');
  const [filterSubjectId, setFilterSubjectId] = useState('all');
  const [filterTermId, setFilterTermId] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [termId, setTermId] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [typeCode, setTypeCode] = useState('controle_continu');
  const [assessmentDate, setAssessmentDate] = useState(new Date().toISOString().slice(0, 10));
  const [maxScale, setMaxScale] = useState('20');
  const [coefficient, setCoefficient] = useState('1');
  const [includeInAvg, setIncludeInAvg] = useState(true);
  const [description, setDescription] = useState('');

  const currentYear = academicYears.find((y) => y.id === selectedYearId) || academicYears[0];
  const terms = currentYear?.terms || [];
  const activeClasses = classes.filter(
    (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [asmtRes, subRes, typRes] = await Promise.all([
        pedagogyApi.listAssessments({
          academicYearId: selectedYearId || undefined,
          classId: filterClassId,
          subjectId: filterSubjectId,
          termId: filterTermId,
          status: filterStatus,
        }),
        pedagogyApi.listSubjects({ status: 'active', academicYearId: selectedYearId || undefined }),
        pedagogyApi.listAssessmentTypes(),
      ]);
      setAssessments(asmtRes.items);
      setSubjects(subRes.items);
      setTypes(typRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des évaluations.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId, filterClassId, filterSubjectId, filterTermId, filterStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const openNewModal = () => {
    setTitle('');
    setTermId(terms[0]?.id || '');
    setClassId(activeClasses[0]?.id || '');
    setSubjectId(subjects[0]?.id || '');
    setTeacherId('');
    setTypeCode(types[0]?.code || 'controle_continu');
    setAssessmentDate(new Date().toISOString().slice(0, 10));
    setMaxScale('20');
    setCoefficient(String(types[0]?.default_coefficient || 1));
    setIncludeInAvg(true);
    setDescription('');
    setShowModal(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedYearId || !termId || !classId || !subjectId) return;
    setError(null);
    try {
      await pedagogyApi.createAssessment({
        academicYearId: selectedYearId,
        termId,
        classId,
        subjectId,
        teacherId: teacherId || null,
        assessmentTypeCode: typeCode,
        title,
        assessmentDate,
        maxScale: Number(maxScale) || 20,
        coefficient: Number(coefficient) || 1,
        includeInAverage: includeInAvg,
        description,
      });
      setShowModal(false);
      setNotice(`Évaluation « ${title} » planifiée.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}

      {/* Filtres */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={filterTermId}
            onChange={(e) => setFilterTermId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes périodes</option>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes classes</option>
            {activeClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filterSubjectId}
            onChange={(e) => setFilterSubjectId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes matières</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Tous statuts</option>
            <option value="programmee">Programmée</option>
            <option value="en_cours">En cours</option>
            <option value="terminee">Terminée (soumise)</option>
            <option value="validee">Validée</option>
          </select>
        </div>

        <button
          type="button"
          disabled={!selectedYearId || terms.length === 0 || activeClasses.length === 0 || subjects.length === 0}
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Créer une évaluation</span>
        </button>
      </section>

      {/* Tableau des évaluations */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <ClipboardEdit className="w-4 h-4 text-[#2563EB]" />
            <span>Évaluations et examens ({assessments.length})</span>
          </h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des évaluations...</div>
        ) : assessments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucune évaluation enregistrée pour ces critères.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Titre & Type</th>
                  <th className="px-4 py-3 font-medium">Classe / Matière</th>
                  <th className="px-4 py-3 font-medium">Période & Date</th>
                  <th className="px-4 py-3 font-medium">Barème / Coeff</th>
                  <th className="px-4 py-3 font-medium">Saisie</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assessments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-3">
                      <p className="font-semibold text-slate-900">{a.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {types.find((t) => t.code === a.assessment_type_code)?.label || a.assessment_type_code}
                        {a.include_in_average ? '' : ' · Hors moyenne'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{a.class_name}</p>
                      <p className="text-[11px] text-slate-500">{a.subject_name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-800">{a.term_name}</p>
                      <p className="font-mono text-[11px] text-slate-500">{a.assessment_date}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-800">
                      /{a.max_scale} · c.{a.coefficient}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {a.graded_count}/{a.class_students_count}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${
                          a.status === 'validee'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : a.status === 'terminee'
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {ASSESSMENT_STATUS_LABELS[a.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenGrades(a.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Saisir / Voir</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Nouvelle évaluation / examen
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-slate-700">Titre de l’évaluation *</span>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex : Devoir surveillé n°1 — Algèbre"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Période / Trimestre *</span>
                  <select
                    required
                    value={termId}
                    onChange={(e) => setTermId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {terms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Type d’évaluation *</span>
                  <select
                    value={typeCode}
                    onChange={(e) => {
                      const next = e.target.value;
                      setTypeCode(next);
                      const found = types.find((t) => t.code === next);
                      if (found) setCoefficient(String(found.default_coefficient));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {types.map((t) => (
                      <option key={t.id} value={t.code}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Classe *</span>
                  <select
                    required
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {activeClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.level})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Matière *</span>
                  <select
                    required
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Date *</span>
                  <input
                    type="date"
                    required
                    value={assessmentDate}
                    onChange={(e) => setAssessmentDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Barème</span>
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      required
                      value={maxScale}
                      onChange={(e) => setMaxScale(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Coeff.</span>
                    <input
                      type="number"
                      step="0.25"
                      min="0.1"
                      max="20"
                      required
                      value={coefficient}
                      onChange={(e) => setCoefficient(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>

                {schoolRole !== 'enseignant' && (
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-medium text-slate-700">Enseignant surveillant / correcteur</span>
                    <select
                      value={teacherId}
                      onChange={(e) => setTeacherId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Automatique / Non précisé</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.first_name} {t.last_name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="flex items-center gap-2 sm:col-span-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeInAvg}
                    onChange={(e) => setIncludeInAvg(e.target.checked)}
                  />
                  <span className="font-medium text-slate-700">
                    Inclure dans le calcul automatique des moyennes
                  </span>
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="font-medium text-slate-700">Consignes / Description</span>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  Planifier l’évaluation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
