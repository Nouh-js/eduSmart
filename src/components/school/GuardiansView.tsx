import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Eye,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Unlink,
  Upload,
  UserCheck,
} from 'lucide-react';
import { schoolAppApi } from '../../services/schoolAppApi';
import type { SchoolRole } from '../../types/saas';
import type {
  AcademicYearItem,
  GuardianProfileItem,
  StudentListItem,
} from '../../types/schoolApp';
import { DataImportWizardView } from './DataImportWizardView';
import {
  SchoolCompactChips,
  SchoolConfirmModal,
  SchoolContextMenu,
  SchoolDrawer,
  SchoolEmptyState,
  SchoolPagination,
  SchoolSkeletonTable,
  SchoolToastBanner,
} from './ui/SchoolUiPrimitives';

interface GuardiansViewProps {
  academicYears: AcademicYearItem[];
  selectedYearId: string;
  schoolRole: SchoolRole;
  onRefreshParent?: () => Promise<void>;
}

const PAGE_SIZE = 20;

export function GuardiansView({
  academicYears,
  selectedYearId,
  schoolRole,
  onRefreshParent,
}: GuardiansViewProps) {
  const canEdit = schoolRole === 'direction' || schoolRole === 'administration';

  const [items, setItems] = useState<GuardianProfileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Liste élèves pour association
  const [allStudents, setAllStudents] = useState<StudentListItem[]>([]);

  // Drawer création / édition
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<GuardianProfileItem | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [relationship, setRelationship] = useState('Père');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  // Drawer consultation & rattachement élèves
  const [selected, setSelected] = useState<GuardianProfileItem | null>(null);
  const [linkStudentId, setLinkStudentId] = useState('');
  const [linkRel, setLinkRel] = useState('Parent');

  // Import Excel
  const [importOpen, setImportOpen] = useState(false);

  // Confirmation suppression
  const [confirmDelete, setConfirmDelete] = useState<GuardianProfileItem | null>(null);

  const loadGuardians = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await schoolAppApi.listGuardians({ q: q.trim() || undefined, page, pageSize: PAGE_SIZE });
      setItems(res.items);
      setTotal(res.total);
      setSelected((prev) => (prev ? res.items.find((i) => i.id === prev.id) || prev : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les responsables légaux.');
    } finally {
      setLoading(false);
    }
  }, [q, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadGuardians(), 180);
    return () => window.clearTimeout(timer);
  }, [loadGuardians]);

  const loadStudentsForSelect = useCallback(async () => {
    if (allStudents.length > 0) return;
    try {
      const res = await schoolAppApi.listStudents({ pageSize: 200 });
      setAllStudents(res.items);
    } catch {
      // ignore
    }
  }, [allStudents.length]);

  const openCreate = () => {
    setEditing(null);
    setFirstName('');
    setLastName('');
    setRelationship('Père');
    setPhone('');
    setEmail('');
    setError(null);
    setDrawerOpen(true);
  };

  const openEdit = (g: GuardianProfileItem) => {
    setEditing(g);
    setFirstName(g.first_name || '');
    setLastName(g.last_name || '');
    setRelationship(g.relationship || 'Parent');
    setPhone(g.phone || '');
    setEmail(g.email || '');
    setError(null);
    setDrawerOpen(true);
  };

  const openConsult = (g: GuardianProfileItem) => {
    setSelected(g);
    setLinkStudentId('');
    setLinkRel(g.relationship || 'Parent');
    void loadStudentsForSelect();
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (editing) {
        await schoolAppApi.updateGuardian(editing.id, {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          relationship,
          phone: phone.trim(),
          email: email.trim() || null,
        });
        setNotice('Fiche responsable mise à jour et synchronisée sur tous les élèves rattachés.');
      } else {
        await schoolAppApi.createGuardian({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          relationship,
          phone: phone.trim(),
          email: email.trim() || undefined,
        });
        setNotice('Responsable légal créé.');
      }
      setDrawerOpen(false);
      await loadGuardians();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’enregistrement.');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || !linkStudentId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.linkGuardianStudent(selected.id, {
        studentId: linkStudentId,
        relationship: linkRel,
      });
      setLinkStudentId('');
      setNotice('Élève associé au responsable légal.');
      await loadGuardians();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Association impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkStudent = async (profileId: string, studentId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.unlinkGuardianStudent(profileId, studentId);
      setNotice('Lien élève retiré.');
      await loadGuardians();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de retirer le lien.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (g: GuardianProfileItem) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.deleteGuardian(g.id);
      setNotice(`Responsable « ${g.full_name} » supprimé.`);
      if (selected?.id === g.id) setSelected(null);
      await loadGuardians();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  const linkedIds = new Set(selected?.linked_students.map((s) => s.student_id) || []);
  const availableStudents = allStudents.filter((s) => !linkedIds.has(s.id));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-bold text-[#0F172A]">
            Responsables légaux et familles
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {total} profil(s) unique(s) — un même parent peut être associé à plusieurs frères et sœurs sans doublon.
          </p>
        </div>
        {canEdit && (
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
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nouveau responsable</span>
            </button>
          </div>
        )}
      </div>

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Rechercher par nom, téléphone ou email..."
            className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-1.5 focus:border-[#2563EB] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <SchoolSkeletonTable rows={6} cols={6} />
      ) : items.length === 0 ? (
        <SchoolEmptyState
          icon={UserCheck}
          title="Aucun responsable légal trouvé"
          description="Ajoutez un parent ou importez un fichier Excel pour relier vos familles aux dossiers élèves."
          actionLabel={canEdit ? 'Nouveau responsable' : undefined}
          onAction={canEdit ? openCreate : undefined}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nom</th>
                  <th className="px-4 py-3">Prénom</th>
                  <th className="px-4 py-3">Relation</th>
                  <th className="px-4 py-3">Téléphone</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Élèves associés</th>
                  <th className="px-4 py-3 text-right w-14">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((g) => (
                  <tr
                    key={g.id}
                    onClick={() => openConsult(g)}
                    className="hover:bg-slate-50/70 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-semibold text-[#0F172A]">
                      {g.last_name || g.full_name}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{g.first_name || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{g.relationship || 'Parent'}</td>
                    <td className="px-4 py-3 font-mono text-slate-700">{g.phone}</td>
                    <td className="px-4 py-3 text-slate-600">{g.email || '—'}</td>
                    <td className="px-4 py-3">
                      <SchoolCompactChips
                        maxVisible={2}
                        popoverTitle="Élèves associés"
                        items={g.linked_students.map((s) => ({
                          id: s.link_id,
                          label: `${s.last_name} ${s.first_name}`,
                          detail: s.class_name || s.student_code,
                        }))}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <SchoolContextMenu
                        items={[
                          { label: 'Consulter', icon: Eye, onClick: () => openConsult(g) },
                          { label: 'Modifier', icon: Pencil, hidden: !canEdit, onClick: () => openEdit(g) },
                          {
                            label: 'Associer un élève',
                            icon: Link2,
                            hidden: !canEdit,
                            onClick: () => openConsult(g),
                          },
                          {
                            label: 'Supprimer',
                            icon: Trash2,
                            tone: 'danger',
                            hidden: !canEdit,
                            onClick: () => setConfirmDelete(g),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <SchoolPagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
        </div>
      )}

      {/* Drawer Création / Édition */}
      <SchoolDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? `Modifier ${editing.full_name}` : 'Nouveau responsable légal'}
        subtitle="Les coordonnées modifiées sont propagées sur toutes les fiches élèves liées."
        width="sm"
        footer={
          <>
            <button type="button" onClick={() => setDrawerOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="submit" form="guardian-form" disabled={busy} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer">
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </>
        }
      >
        <form id="guardian-form" onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Nom *</span>
              <input required value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Prénom *</span>
              <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Lien de parenté</span>
            <select value={relationship} onChange={(e) => setRelationship(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="Père">Père</option>
              <option value="Mère">Mère</option>
              <option value="Tuteur">Tuteur légal</option>
              <option value="Parent">Autre parent</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Téléphone *</span>
            <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0600000000" className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="parent@exemple.ma" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
        </form>
      </SchoolDrawer>

      {/* Drawer Consultation & Rattachement */}
      <SchoolDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.full_name || ''}
        subtitle={selected ? `${selected.relationship} · ${selected.phone}` : undefined}
        width="md"
        footer={
          selected && canEdit ? (
            <button
              type="button"
              onClick={() => {
                const target = selected;
                setSelected(null);
                openEdit(target);
              }}
              className="rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Modifier les coordonnées
            </button>
          ) : undefined
        }
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-[#F8FAFC]">
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-[#64748B]">Nom complet</dt>
                <dd className="font-semibold text-[#0F172A]">{selected.full_name}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-[#64748B]">Relation</dt>
                <dd className="text-[#0F172A]">{selected.relationship}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-[#64748B]">Téléphone</dt>
                <dd className="font-mono text-[#0F172A]">{selected.phone}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-[#64748B]">Email</dt>
                <dd className="text-[#0F172A]">{selected.email || '—'}</dd>
              </div>
            </dl>

            <div className="space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Élèves associés ({selected.linked_students.length})
              </p>
              {selected.linked_students.length === 0 ? (
                <p className="text-[#64748B]">Aucun élève rattaché pour le moment.</p>
              ) : (
                <ul className="space-y-2">
                  {selected.linked_students.map((st) => (
                    <li
                      key={st.link_id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5"
                    >
                      <div>
                        <p className="font-semibold text-[#0F172A]">
                          {st.last_name} {st.first_name}
                        </p>
                        <p className="text-[11px] text-[#64748B] font-mono">
                          {st.student_code} · {st.class_name || 'Sans classe'} · {st.relationship}
                        </p>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUnlinkStudent(selected.id, st.student_id)}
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
                <form
                  onSubmit={handleLinkStudent}
                  className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5"
                >
                  <p className="font-semibold text-[#0F172A]">Associer un élève existant</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      required
                      value={linkStudentId}
                      onChange={(e) => setLinkStudentId(e.target.value)}
                      className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                    >
                      <option value="">Sélectionner un élève...</option>
                      {availableStudents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.last_name} {s.first_name} ({s.student_code}
                          {s.current_class_name ? ` — ${s.current_class_name}` : ''})
                        </option>
                      ))}
                    </select>
                    <input
                      value={linkRel}
                      onChange={(e) => setLinkRel(e.target.value)}
                      placeholder="Lien"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !linkStudentId}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Associer cet élève</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </SchoolDrawer>

      {/* Drawer Import */}
      <SchoolDrawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Importer des responsables légaux"
        width="xl"
      >
        <DataImportWizardView
          academicYears={academicYears}
          selectedYearId={selectedYearId}
          lockedEntityType="guardians"
          compact
          onImportCompleted={loadGuardians}
        />
      </SchoolDrawer>

      <SchoolConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          const target = confirmDelete;
          setConfirmDelete(null);
          await handleDelete(target);
        }}
        title={`Supprimer ${confirmDelete?.full_name || ''} ?`}
        message="La suppression n’est autorisée que si aucun élève n’est encore associé à ce responsable."
        confirmLabel="Supprimer"
        tone="danger"
        loading={busy}
      />
    </div>
  );
}
