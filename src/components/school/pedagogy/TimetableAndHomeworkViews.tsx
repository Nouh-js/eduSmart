import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  CalendarClock,
  Check,
  ExternalLink,
  NotebookPen,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { pedagogyApi } from '../../../services/pedagogyApi';
import type { SchoolRole } from '../../../types/saas';
import type { SchoolClassItem, TeacherItem } from '../../../types/schoolApp';
import type {
  DetailedSubjectItem,
  HomeworkItem,
  HomeworkStatus,
  TimetableSessionItem,
} from '../../../types/pedagogy';

const DAYS = [
  { id: 1, label: 'Lundi' },
  { id: 2, label: 'Mardi' },
  { id: 3, label: 'Mercredi' },
  { id: 4, label: 'Jeudi' },
  { id: 5, label: 'Vendredi' },
  { id: 6, label: 'Samedi' },
];

interface TimetableViewProps {
  classes: SchoolClassItem[];
  teachers: TeacherItem[];
  selectedYearId: string;
  schoolRole: SchoolRole;
}

export function TimetableView({
  classes,
  teachers,
  selectedYearId,
  schoolRole,
}: TimetableViewProps) {
  const activeClasses = classes.filter(
    (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
  );
  const [viewMode, setViewMode] = useState<'class' | 'my'>(
    schoolRole === 'enseignant' ? 'my' : 'class'
  );
  const [classId, setClassId] = useState(activeClasses[0]?.id || '');
  const [sessions, setSessions] = useState<TimetableSessionItem[]>([]);
  const [subjects, setSubjects] = useState<DetailedSubjectItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formTeacherId, setFormTeacherId] = useState('');
  const [formDay, setFormDay] = useState(1);
  const [formStart, setFormStart] = useState('08:30');
  const [formEnd, setFormEnd] = useState('10:00');
  const [formRoom, setFormRoom] = useState('');
  const [formNotes, setFormNotes] = useState('');

  useEffect(() => {
    if (!classId && activeClasses[0]?.id) setClassId(activeClasses[0].id);
  }, [activeClasses, classId]);

  const load = useCallback(async () => {
    if (!selectedYearId) return;
    setLoading(true);
    setError(null);
    try {
      const subRes = await pedagogyApi.listSubjects({
        status: 'active',
        academicYearId: selectedYearId,
      });
      setSubjects(subRes.items);

      if (viewMode === 'my') {
        const res = await pedagogyApi.getMyTeacherTimetable(selectedYearId);
        setSessions(res.sessions);
      } else if (classId) {
        const res = await pedagogyApi.getClassTimetable(selectedYearId, classId);
        setSessions(res.sessions);
      } else {
        setSessions([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId, viewMode, classId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAddModal = (day = 1) => {
    setEditingId(undefined);
    setFormSubjectId(subjects[0]?.id || '');
    setFormTeacherId('');
    setFormDay(day);
    setFormStart('08:30');
    setFormEnd('10:00');
    setFormRoom('');
    setFormNotes('');
    setShowModal(true);
  };

  const handleSaveSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedYearId || !classId || !formSubjectId) return;
    setError(null);
    setNotice(null);
    try {
      await pedagogyApi.saveTimetableSession({
        sessionId: editingId,
        academicYearId: selectedYearId,
        classId,
        subjectId: formSubjectId,
        teacherId: formTeacherId || null,
        dayOfWeek: formDay,
        startTime: formStart,
        endTime: formEnd,
        room: formRoom || undefined,
        notes: formNotes || undefined,
      });
      setShowModal(false);
      setNotice('Créneau enregistré sans conflit.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conflit ou erreur lors de l’ajout.');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await pedagogyApi.deleteTimetableSession(id);
      setNotice('Séance supprimée.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  const canEdit = schoolRole === 'direction' || schoolRole === 'administration';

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

      {/* Contrôles */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          {schoolRole === 'enseignant' && (
            <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('my')}
                className={`px-3 py-2 font-medium cursor-pointer ${
                  viewMode === 'my' ? 'bg-[#2563EB] text-white' : 'bg-white text-slate-700'
                }`}
              >
                Mon emploi du temps
              </button>
              <button
                type="button"
                onClick={() => setViewMode('class')}
                className={`px-3 py-2 font-medium cursor-pointer ${
                  viewMode === 'class' ? 'bg-[#2563EB] text-white' : 'bg-white text-slate-700'
                }`}
              >
                Par classe
              </button>
            </div>
          )}

          {viewMode === 'class' && (
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              {activeClasses.length === 0 && <option value="">Aucune classe</option>}
              {activeClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.level})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimer</span>
          </button>

          {canEdit && viewMode === 'class' && (
            <button
              type="button"
              disabled={!classId || subjects.length === 0}
              onClick={() => openAddModal(1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Ajouter un cours</span>
            </button>
          )}
        </div>
      </section>

      {/* Grille hebdomadaire Lundi -> Samedi */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-[#2563EB]" />
          <span>
            {viewMode === 'my'
              ? 'Mon planning hebdomadaire'
              : `Emploi du temps — ${activeClasses.find((c) => c.id === classId)?.name || ''}`}
          </span>
        </h2>

        {loading ? (
          <p className="text-xs text-slate-500 py-6 text-center">Chargement de l’emploi du temps...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
            {DAYS.map((day) => {
              const daySessions = sessions.filter((s) => s.day_of_week === day.id);
              return (
                <div
                  key={day.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2 min-h-[180px]"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="font-display font-bold text-slate-900">{day.label}</span>
                    {canEdit && viewMode === 'class' && classId && subjects.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openAddModal(day.id)}
                        className="text-[#2563EB] hover:underline text-[11px] cursor-pointer print:hidden"
                      >
                        + Cours
                      </button>
                    )}
                  </div>

                  {daySessions.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic py-4 text-center">Aucun cours</p>
                  ) : (
                    <div className="space-y-2">
                      {daySessions.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-1 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                              {s.start_time} – {s.end_time}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => void handleDelete(s.id)}
                                title="Supprimer"
                                className="text-slate-400 hover:text-red-600 cursor-pointer print:hidden"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <p className="font-semibold text-slate-900">{s.subject_name}</p>
                          <p className="text-[11px] text-slate-600">
                            {viewMode === 'my' ? s.class_name : s.teacher_name || 'Enseignant non défini'}
                          </p>
                          {s.room && (
                            <p className="font-mono text-[10px] text-slate-500">Salle : {s.room}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Ajouter une séance à l’emploi du temps
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveSession(e)} className="space-y-3">
              <label className="space-y-1 block">
                <span className="font-medium text-slate-700">Jour *</span>
                <select
                  value={formDay}
                  onChange={(e) => setFormDay(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {DAYS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Heure début *</span>
                  <input
                    type="time"
                    required
                    value={formStart}
                    onChange={(e) => setFormStart(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Heure fin *</span>
                  <input
                    type="time"
                    required
                    value={formEnd}
                    onChange={(e) => setFormEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-medium text-slate-700">Matière *</span>
                <select
                  required
                  value={formSubjectId}
                  onChange={(e) => setFormSubjectId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-medium text-slate-700">Enseignant (vérifié anti-conflit)</span>
                <select
                  value={formTeacherId}
                  onChange={(e) => setFormTeacherId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Non assigné</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.first_name} {t.last_name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-medium text-slate-700">Salle (vérifiée anti-conflit)</span>
                <input
                  type="text"
                  value={formRoom}
                  onChange={(e) => setFormRoom(e.target.value)}
                  placeholder="Ex : Salle B12"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  Valider le créneau
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface HomeworkViewProps {
  classes: SchoolClassItem[];
  selectedYearId: string;
}

const HW_STATUS_LABELS: Record<HomeworkStatus, string> = {
  draft: 'Brouillon',
  published: 'Publié (prêt portail)',
  archived: 'Archivé',
};

export function HomeworkView({ classes, selectedYearId }: HomeworkViewProps) {
  const activeClasses = classes.filter(
    (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
  );
  const [items, setItems] = useState<HomeworkItem[]>([]);
  const [subjects, setSubjects] = useState<DetailedSubjectItem[]>([]);
  const [filterClassId, setFilterClassId] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [classId, setClassId] = useState(activeClasses[0]?.id || '');
  const [subjectId, setSubjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10));
  const [publishNow, setPublishNow] = useState(true);
  const [attName, setAttName] = useState('');
  const [attUrl, setAttUrl] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hwRes, subRes] = await Promise.all([
        pedagogyApi.listHomework({
          academicYearId: selectedYearId || undefined,
          classId: filterClassId,
          status: filterStatus,
        }),
        pedagogyApi.listSubjects({ status: 'active', academicYearId: selectedYearId || undefined }),
      ]);
      setItems(hwRes.items);
      setSubjects(subRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId, filterClassId, filterStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const openNew = () => {
    setClassId(activeClasses[0]?.id || '');
    setSubjectId(subjects[0]?.id || '');
    setTitle('');
    setDescription('');
    setDueDate(new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10));
    setPublishNow(true);
    setAttName('');
    setAttUrl('');
    setShowModal(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedYearId || !classId || !subjectId) return;
    setError(null);
    try {
      await pedagogyApi.createHomework({
        academicYearId: selectedYearId,
        classId,
        subjectId,
        title,
        description,
        dueDate,
        status: publishNow ? 'published' : 'draft',
        attachments:
          attUrl.trim().length > 0
            ? [{ fileName: attName.trim() || 'Ressource pédagogique', fileUrl: attUrl.trim() }]
            : undefined,
      });
      setShowModal(false);
      setNotice(`Devoir « ${title} » enregistré.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    }
  };

  const handleStatus = async (id: string, status: HomeworkStatus) => {
    setError(null);
    try {
      await pedagogyApi.updateHomeworkStatus(id, status);
      setNotice(`Statut mis à jour : ${HW_STATUS_LABELS[status]}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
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

      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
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
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Tous statuts</option>
            <option value="published">Publiés</option>
            <option value="draft">Brouillons</option>
            <option value="archived">Archivés</option>
          </select>
        </div>

        <button
          type="button"
          disabled={!selectedYearId || activeClasses.length === 0 || subjects.length === 0}
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Donner un devoir</span>
        </button>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <NotebookPen className="w-4 h-4 text-[#2563EB]" />
            <span>Cahier de devoirs ({items.length})</span>
          </h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des devoirs...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucun devoir enregistré pour ces critères.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {items.map((hw) => (
              <div key={hw.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">{hw.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                        hw.status === 'published'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : hw.status === 'archived'
                          ? 'border-slate-200 bg-slate-100 text-slate-600'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {HW_STATUS_LABELS[hw.status]}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {hw.class_name} · {hw.subject_name} · Pour le{' '}
                    <strong className="font-mono text-slate-700">{hw.due_date}</strong>
                  </p>
                  {hw.description && (
                    <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                      {hw.description}
                    </p>
                  )}
                  {hw.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {hw.attachments.map((att) => (
                        <a
                          key={att.id}
                          href={att.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-[#2563EB] hover:bg-blue-50 text-[11px]"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{att.file_name}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {hw.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => void handleStatus(hw.id, 'published')}
                      className="px-3 py-1.5 font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                    >
                      Publier
                    </button>
                  )}
                  {hw.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => void handleStatus(hw.id, 'archived')}
                      title="Archiver"
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Archiver</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">Nouveau devoir</h3>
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
                        {c.name}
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
              </div>

              <label className="space-y-1 block">
                <span className="font-medium text-slate-700">Titre du devoir *</span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex : Exercices chapitre 3 — Fonctions"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-medium text-slate-700">Consignes détaillées</span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Date limite *</span>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={publishNow}
                      onChange={(e) => setPublishNow(e.target.checked)}
                    />
                    <span className="font-medium text-slate-700">Publier immédiatement</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Libellé pièce jointe (optionnel)</span>
                  <input
                    type="text"
                    value={attName}
                    onChange={(e) => setAttName(e.target.value)}
                    placeholder="Ex : Fiche TD n°3"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700">Lien document (https://)</span>
                  <input
                    type="url"
                    value={attUrl}
                    onChange={(e) => setAttUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  Enregistrer le devoir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
