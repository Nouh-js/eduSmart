import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  Printer,
  Send,
  Shield,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { schoolAppApi } from '../../services/schoolAppApi';
import type { SchoolRole } from '../../types/saas';
import type {
  AcademicYearItem,
  ReportsResponse,
  SchoolClassItem,
  SchoolUserItem,
  StudentListItem,
  TeacherItem,
} from '../../types/schoolApp';

// =========================================================================
// VUE UTILISATEURS & PERMISSIONS ÉTABLISSEMENT
// =========================================================================

interface SchoolUsersViewProps {
  teachers: TeacherItem[];
}

const SCHOOL_ROLE_LABELS: Record<SchoolRole, string> = {
  direction: 'Direction (accès total)',
  administration: 'Administration (gestion courante)',
  enseignant: 'Enseignant (classes assignées)',
  parent: 'Parent (portail famille)',
  eleve: 'Élève (prochainement)',
};

export function SchoolUsersView({ teachers }: SchoolUsersViewProps) {
  const [users, setUsers] = useState<SchoolUserItem[]>([]);
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [relationship, setRelationship] = useState('Parent');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [schoolRole, setSchoolRole] = useState<SchoolRole>('administration');
  const [teacherId, setTeacherId] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteResult, setInviteResult] = useState<{
    email: string;
    activationUrl: string;
  } | null>(null);

  // Modal d'édition des enfants liés pour un compte parent existant
  const [editingParentUser, setEditingParentUser] = useState<SchoolUserItem | null>(null);
  const [editStudentIds, setEditStudentIds] = useState<string[]>([]);
  const [editRelationship, setEditRelationship] = useState('Parent');
  const [editStudentSearch, setEditStudentSearch] = useState('');
  const [savingChildren, setSavingChildren] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      const res = await schoolAppApi.listUsers();
      setUsers(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    }
  }, []);

  const loadStudents = useCallback(async () => {
    try {
      const res = await schoolAppApi.listStudents({ page: 1, pageSize: 200 });
      setStudents(res.items);
    } catch {
      // Non bloquant si liste vide
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadUsers(), loadStudents()]);
  }, [loadUsers, loadStudents]);

  const linkedTeacherIds = new Set(
    users.map((u) => u.teacher_id).filter((id): id is string => Boolean(id))
  );

  const toggleStudentSelection = (studentId: string, list: string[], setter: (v: string[]) => void) => {
    setter(list.includes(studentId) ? list.filter((id) => id !== studentId) : [...list, studentId]);
  };

  const filteredStudents = students.filter((s) => {
    if (!studentSearch.trim()) return true;
    const q = studentSearch.trim().toLowerCase();
    return `${s.first_name} ${s.last_name} ${s.student_code} ${s.current_class_name || ''}`
      .toLowerCase()
      .includes(q);
  });

  const filteredEditStudents = students.filter((s) => {
    if (!editStudentSearch.trim()) return true;
    const q = editStudentSearch.trim().toLowerCase();
    return `${s.first_name} ${s.last_name} ${s.student_code} ${s.current_class_name || ''}`
      .toLowerCase()
      .includes(q);
  });

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (schoolRole === 'parent' && selectedStudentIds.length === 0) {
      setError('Veuillez sélectionner au moins un enfant à rattacher à ce compte parent.');
      return;
    }
    setBusy(true);
    setError(null);
    setInviteResult(null);
    setCopiedUrl(false);
    try {
      const res = await schoolAppApi.inviteUser({
        fullName,
        email,
        schoolRole,
        teacherId: schoolRole === 'enseignant' && teacherId ? teacherId : null,
        studentIds: schoolRole === 'parent' ? selectedStudentIds : undefined,
        relationship: schoolRole === 'parent' ? relationship : undefined,
      });
      setInviteResult({ email: res.email, activationUrl: res.activationUrl });
      setFullName('');
      setEmail('');
      setTeacherId('');
      setSelectedStudentIds([]);
      setStudentSearch('');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invitation refusée.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendInvitation = async (userIdItem: SchoolUserItem) => {
    setResendingId(userIdItem.id);
    setError(null);
    setCopiedUrl(false);
    try {
      const res = await schoolAppApi.resendUserInvitation(userIdItem.id);
      setInviteResult({ email: res.email, activationUrl: res.activationUrl });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de renvoyer l’invitation.');
    } finally {
      setResendingId(null);
    }
  };

  const openEditChildrenModal = (user: SchoolUserItem) => {
    setEditingParentUser(user);
    setEditStudentIds((user.linked_students || []).map((s) => s.student_id));
    setEditRelationship(user.linked_students?.[0]?.relationship || 'Parent');
    setEditStudentSearch('');
  };

  const handleSaveChildren = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingParentUser) return;
    if (editStudentIds.length === 0) {
      setError('Un compte parent doit rester rattaché à au moins un enfant.');
      return;
    }
    setSavingChildren(true);
    setError(null);
    try {
      await schoolAppApi.updateParentChildren(editingParentUser.id, {
        studentIds: editStudentIds,
        relationship: editRelationship,
      });
      setEditingParentUser(null);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setSavingChildren(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {inviteResult && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">
              Lien d’invitation sécurisé à usage unique généré pour {inviteResult.email} :
            </p>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(inviteResult.activationUrl);
                setCopiedUrl(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>{copiedUrl ? 'Copié' : 'Copier le lien'}</span>
            </button>
          </div>
          <p className="font-mono text-[11px] break-all">{inviteResult.activationUrl}</p>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h2 className="text-sm font-display font-bold text-slate-900">
            Inviter un utilisateur (Équipe pédagogique, Administration ou Parent)
          </h2>
          <span className="text-[11px] text-slate-500">Lien d’activation unique 48h · Aucun mot de passe en clair</span>
        </div>

        <form onSubmit={handleInvite} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Nom complet *</span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex: Nadia Bennani"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Email *</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="compte@exemple.ma"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Rôle & Portail</span>
              <select
                value={schoolRole}
                onChange={(e) => {
                  setSchoolRole(e.target.value as SchoolRole);
                  setError(null);
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="direction">Direction</option>
                <option value="administration">Administration</option>
                <option value="enseignant">Enseignant (Portail Enseignant)</option>
                <option value="parent">Parent (Portail Parents)</option>
                <option value="eleve" disabled>
                  Élève / Étudiant (Portail en préparation — non activable)
                </option>
              </select>
            </label>

            {schoolRole === 'enseignant' ? (
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Fiche enseignant liée *</span>
                <select
                  required
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Choisir fiche enseignant</option>
                  {teachers.map((t) => {
                    const alreadyLinked = linkedTeacherIds.has(t.id);
                    return (
                      <option key={t.id} value={t.id} disabled={alreadyLinked}>
                        {t.first_name} {t.last_name}
                        {alreadyLinked ? ' (déjà lié)' : ''}
                      </option>
                    );
                  })}
                </select>
              </label>
            ) : schoolRole === 'parent' ? (
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Lien familial</span>
                <select
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Parent">Parent</option>
                  <option value="Mère">Mère</option>
                  <option value="Père">Père</option>
                  <option value="Tuteur légal">Tuteur légal</option>
                </select>
              </label>
            ) : (
              <div />
            )}
          </div>

          {schoolRole === 'parent' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    Enfant(s) rattaché(s) à ce compte parent * ({selectedStudentIds.length} sélectionné(s))
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Le parent ne pourra consulter que les données des élèves cochés ci-dessous.
                  </p>
                </div>
                <input
                  type="search"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Rechercher élève ou matricule..."
                  className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white w-full sm:w-64"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                {filteredStudents.length === 0 ? (
                  <p className="text-[11px] text-slate-500 col-span-full py-2">
                    Aucun élève correspondant trouvé dans l’établissement.
                  </p>
                ) : (
                  filteredStudents.map((st) => {
                    const checked = selectedStudentIds.includes(st.id);
                    return (
                      <label
                        key={st.id}
                        className={`flex items-start gap-2 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                          checked
                            ? 'border-[#2563EB] bg-blue-50/60'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            toggleStudentSelection(st.id, selectedStudentIds, setSelectedStudentIds)
                          }
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {st.last_name} {st.first_name}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {st.student_code}
                            {st.current_class_name ? ` · ${st.current_class_name}` : ''}
                          </p>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Envoyer l’invitation sécurisée</span>
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <UserCog className="w-4 h-4 text-[#2563EB]" />
            <span>Utilisateurs de l’établissement ({users.length})</span>
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-6 py-3 font-medium">Nom & Email</th>
                <th className="px-4 py-3 font-medium">Rôle & Rattachement</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-6 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-6 py-3.5">
                    <p className="font-semibold text-slate-900">{u.full_name}</p>
                    <p className="font-mono text-[11px] text-slate-500">{u.email}</p>
                  </td>
                  <td className="px-4 py-3.5 text-slate-700">
                    <p>{SCHOOL_ROLE_LABELS[u.school_role]}</p>
                    {u.teacher_first_name ? (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Fiche prof : {u.teacher_first_name} {u.teacher_last_name}
                      </p>
                    ) : null}
                    {u.school_role === 'parent' && u.linked_students && u.linked_students.length > 0 ? (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Enfant(s) :{' '}
                        {u.linked_students
                          .map((s) => `${s.first_name} ${s.last_name} (${s.student_code})`)
                          .join(' · ')}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3.5">
                    {u.status === 'active' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Actif
                      </span>
                    ) : u.status === 'pending_activation' ? (
                      <span className="text-amber-700 font-medium">En attente d’activation</span>
                    ) : (
                      <span className="text-red-700 font-medium">Désactivé</span>
                    )}
                  </td>
                  <td className="px-6 py-3.5 text-right space-x-3">
                    {u.school_role === 'parent' && (
                      <button
                        type="button"
                        onClick={() => openEditChildrenModal(u)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Enfants liés</span>
                      </button>
                    )}

                    {u.status === 'pending_activation' ? (
                      <button
                        type="button"
                        disabled={resendingId === u.id}
                        onClick={() => void handleResendInvitation(u)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-900 underline cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>{resendingId === u.id ? 'Envoi...' : 'Renvoyer l’invitation'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            setError(null);
                            await schoolAppApi.updateUserStatus(u.id, {
                              status: u.status === 'active' ? 'inactive' : 'active',
                            });
                            await loadUsers();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Erreur');
                          }
                        }}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                      >
                        {u.status === 'active' ? 'Désactiver' : 'Réactiver'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* État des portails utilisateurs */}
      <section className="rounded-xl border border-slate-200 bg-slate-50 p-6 flex items-start gap-4 text-xs">
        <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
          <Shield className="w-4 h-4 text-[#2563EB]" />
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="font-display font-bold text-slate-900">
              Portails Enseignants & Parents opérationnels
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" /> Actifs et cloisonnés
            </span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            Les comptes <span className="font-mono">enseignant</span> accèdent à leur portail dédié{' '}
            <span className="font-mono">/teacher/dashboard</span> limité à leurs classes affectées, et les comptes{' '}
            <span className="font-mono">parent</span> accèdent à <span className="font-mono">/parent/dashboard</span>{' '}
            strictement restreint aux enfants rattachés.
          </p>
        </div>
      </section>

      {editingParentUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveChildren}
            className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Enfants rattachés — {editingParentUser.full_name}
                </h3>
                <p className="text-[11px] font-mono text-slate-500">{editingParentUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingParentUser(null)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Lien familial</span>
                <select
                  value={editRelationship}
                  onChange={(e) => setEditRelationship(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Parent">Parent</option>
                  <option value="Mère">Mère</option>
                  <option value="Père">Père</option>
                  <option value="Tuteur légal">Tuteur légal</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Filtrer les élèves</span>
                <input
                  type="search"
                  value={editStudentSearch}
                  onChange={(e) => setEditStudentSearch(e.target.value)}
                  placeholder="Nom ou matricule..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto border border-slate-100 rounded-lg p-2">
              {filteredEditStudents.map((st) => {
                const checked = editStudentIds.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 cursor-pointer ${
                      checked ? 'border-[#2563EB] bg-blue-50/60' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        toggleStudentSelection(st.id, editStudentIds, setEditStudentIds)
                      }
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {st.last_name} {st.first_name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {st.student_code}
                        {st.current_class_name ? ` · ${st.current_class_name}` : ''}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingParentUser(null)}
                className="px-3.5 py-2 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingChildren}
                className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium rounded-lg cursor-pointer disabled:opacity-50"
              >
                {savingChildren ? 'Enregistrement...' : 'Enregistrer les liens'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// VUE RAPPORTS & EXPORTS
// =========================================================================

interface ReportsViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  currency: string;
}

export function ReportsView({
  academicYears,
  classes,
  selectedYearId,
  currency,
}: ReportsViewProps) {
  const [yearFilter, setYearFilter] = useState(selectedYearId || 'all');
  const [classFilter, setClassFilter] = useState('all');
  const [report, setReport] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await schoolAppApi.getReports(yearFilter, classFilter);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setLoading(false);
    }
  }, [yearFilter, classFilter]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes années scolaires</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void schoolAppApi.downloadReportsCsv(yearFilter, classFilter)}
            className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimer / PDF</span>
          </button>
        </div>
      </section>

      {loading || !report ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Génération du rapport...
        </div>
      ) : (
        <div className="space-y-6">
          {report.financeSummary && (
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
                <p className="text-xs text-slate-500">Total facturé scolarité</p>
                <p className="text-xl font-display font-bold font-mono text-slate-900">
                  {report.financeSummary.total_billed.toLocaleString('fr-FR')} {currency}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
                <p className="text-xs text-slate-500">Total encaissé</p>
                <p className="text-xl font-display font-bold font-mono text-emerald-700">
                  {report.financeSummary.total_collected.toLocaleString('fr-FR')} {currency}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
                <p className="text-xs text-slate-500">Reste à recouvrer</p>
                <p className="text-xl font-display font-bold font-mono text-red-700">
                  {report.financeSummary.total_unpaid.toLocaleString('fr-FR')} {currency}
                </p>
              </div>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#2563EB]" />
                <span>Rapport d’effectifs & capacité par classe</span>
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 font-medium">Classe</th>
                    <th className="px-4 py-3 font-medium">Niveau</th>
                    <th className="px-4 py-3 font-medium">Confirmés</th>
                    <th className="px-4 py-3 font-medium">En attente</th>
                    <th className="px-4 py-3 font-medium">Capacité</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.enrollmentStats.map((row) => (
                    <tr key={row.class_id}>
                      <td className="px-6 py-3 font-semibold text-slate-900">{row.class_name}</td>
                      <td className="px-4 py-3 text-slate-600">{row.level}</td>
                      <td className="px-4 py-3 font-mono text-emerald-700">{row.confirmed_count}</td>
                      <td className="px-4 py-3 font-mono text-amber-700">{row.pending_count}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{row.max_capacity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="text-sm font-display font-bold text-slate-900">
                Synthèse des absences par classe
              </h2>
            </div>
            {report.attendanceByClass.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">Aucun appel enregistré sur cette sélection.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3 font-medium">Classe</th>
                      <th className="px-4 py-3 font-medium">Présences</th>
                      <th className="px-4 py-3 font-medium">Absences</th>
                      <th className="px-4 py-3 font-medium">Retards</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.attendanceByClass.map((row) => (
                      <tr key={row.class_id}>
                        <td className="px-6 py-3 font-semibold text-slate-900">{row.class_name}</td>
                        <td className="px-4 py-3 font-mono text-emerald-700">{row.present_count}</td>
                        <td className="px-4 py-3 font-mono text-red-700">{row.absent_count}</td>
                        <td className="px-4 py-3 font-mono text-amber-700">{row.late_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
