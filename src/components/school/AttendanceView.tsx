import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  Paperclip,
  Save,
  Search,
  XCircle,
} from 'lucide-react';
import { schoolAppApi } from '../../services/schoolAppApi';
import type { SchoolRole } from '../../types/saas';
import type {
  AttendanceHistoryEntry,
  AttendanceSheetEntry,
  AttendanceSummaryItem,
  ParentJustificationItem,
  SchoolClassItem,
} from '../../types/schoolApp';
import { formatDateShort } from '../backoffice/BackofficeHelpers';
import {
  SchoolDrawer,
  SchoolEmptyState,
  SchoolSkeletonTable,
  SchoolStatusText,
  SchoolTabBar,
  SchoolToastBanner,
} from './ui/SchoolUiPrimitives';

interface AttendanceViewProps {
  classes: SchoolClassItem[];
  selectedYearId: string;
  onRefreshParent: () => Promise<void>;
  initialClassId?: string;
  highlightedStudentId?: string;
  onClassChange?: (classId: string) => void;
  schoolRole?: SchoolRole;
}

export function AttendanceView({
  classes,
  selectedYearId,
  onRefreshParent,
  initialClassId,
  highlightedStudentId,
  onClassChange,
  schoolRole = 'direction',
}: AttendanceViewProps) {
  const activeClasses = useMemo(
    () =>
      classes.filter(
        (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
      ),
    [classes, selectedYearId]
  );

  const [subTab, setSubTab] = useState<'roll_call' | 'justifications'>('roll_call');
  const [classId, setClassId] = useState(
    initialClassId || activeClasses[0]?.id || classes[0]?.id || ''
  );
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [notifyParents, setNotifyParents] = useState(true);

  const [entries, setEntries] = useState<AttendanceSheetEntry[]>([]);
  const [summary, setSummary] = useState<AttendanceSummaryItem[]>([]);
  const [justifications, setJustifications] = useState<ParentJustificationItem[]>([]);

  const [rollSearch, setRollSearch] = useState('');
  const [rollStatusFilter, setRollStatusFilter] = useState<'all' | 'present' | 'absent' | 'late'>('all');
  const [summarySearch, setSummarySearch] = useState('');
  const [justStatusFilter, setJustStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyStudent, setHistoryStudent] = useState<{
    name: string;
    history: AttendanceHistoryEntry[];
  } | null>(null);

  const canReviewJustifications = schoolRole === 'direction' || schoolRole === 'administration';

  useEffect(() => {
    if (initialClassId && activeClasses.some((c) => c.id === initialClassId)) {
      setClassId(initialClassId);
    } else if (!classId && activeClasses[0]) {
      setClassId(activeClasses[0].id);
    }
  }, [initialClassId, activeClasses, classId]);

  const loadRollCall = useCallback(async () => {
    if (!classId) {
      setEntries([]);
      setSummary([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [sheet, sum] = await Promise.all([
        schoolAppApi.getAttendanceSheet(classId, date),
        schoolAppApi.getAttendanceSummary(selectedYearId || undefined, classId),
      ]);
      setEntries(sheet.entries);
      setSummary(sum.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger la feuille d’appel.');
    } finally {
      setLoading(false);
    }
  }, [classId, date, selectedYearId]);

  const loadJustifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await schoolAppApi.listParentJustifications({
        status: justStatusFilter === 'all' ? undefined : justStatusFilter,
        classId: classId || undefined,
      });
      setJustifications(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les justificatifs.');
    } finally {
      setLoading(false);
    }
  }, [justStatusFilter, classId]);

  useEffect(() => {
    if (subTab === 'roll_call') void loadRollCall();
    else void loadJustifications();
  }, [subTab, loadRollCall, loadJustifications]);

  const updateEntry = (studentId: string, patch: Partial<AttendanceSheetEntry>) => {
    setEntries((prev) =>
      prev.map((e) => (e.student_id === studentId ? { ...e, ...patch } : e))
    );
  };

  const markAll = (status: 'present' | 'absent') => {
    setEntries((prev) =>
      prev.map((e) => ({
        ...e,
        status,
        justified: status === 'present' ? false : e.justified,
      }))
    );
  };

  const handleSaveBatch = async () => {
    if (!classId || entries.length === 0) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.saveAttendanceBatch({
        classId,
        attendanceDate: date,
        entries: entries.map((e) => ({
          studentId: e.student_id,
          status: e.status,
          reason: e.reason || undefined,
          justified: e.justified,
          parentNotifyStatus:
            e.status === 'present'
              ? 'none'
              : notifyParents
              ? 'ready_for_portal'
              : 'draft',
        })),
      });
      setNotice('Appel enregistré avec succès.');
      await loadRollCall();
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer l’appel.');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewJustification = async (id: string, status: 'approved' | 'rejected') => {
    setReviewingId(id);
    setError(null);
    setNotice(null);
    try {
      await schoolAppApi.reviewParentJustification(id, {
        status,
        reviewNote: reviewNotes[id]?.trim() || undefined,
      });
      setNotice(status === 'approved' ? 'Justificatif approuvé.' : 'Justificatif refusé.');
      await loadJustifications();
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Traitement impossible.');
    } finally {
      setReviewingId(null);
    }
  };

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    entries.forEach((e) => {
      if (e.status === 'present') present++;
      else if (e.status === 'absent') absent++;
      else if (e.status === 'late') late++;
    });
    return { present, absent, late };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = rollSearch.trim().toLowerCase();
    return entries.filter((e) => {
      if (rollStatusFilter !== 'all' && e.status !== rollStatusFilter) return false;
      if (q && !`${e.last_name} ${e.first_name} ${e.student_code}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, rollSearch, rollStatusFilter]);

  const filteredSummary = useMemo(() => {
    const q = summarySearch.trim().toLowerCase();
    if (!q) return summary;
    return summary.filter((s) =>
      `${s.last_name} ${s.first_name} ${s.student_code}`.toLowerCase().includes(q)
    );
  }, [summary, summarySearch]);

  const pendingJustCount = justifications.filter((j) => j.status === 'pending').length;

  return (
    <div className="space-y-5">
      <SchoolTabBar
        activeTab={subTab}
        onChange={(id) => setSubTab(id as 'roll_call' | 'justifications')}
        tabs={[
          { id: 'roll_call', label: 'Appel quotidien & Synthèse' },
          { id: 'justifications', label: 'Justificatifs parents', count: pendingJustCount || undefined },
        ]}
      />

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      {/* Barre classe + date */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2">
            <span className="font-medium text-slate-700">Classe :</span>
            <select
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                onClassChange?.(e.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
            >
              {activeClasses.length === 0 && <option value="">Aucune classe active</option>}
              {activeClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.level})</option>
              ))}
            </select>
          </label>
          {subTab === 'roll_call' && (
            <label className="inline-flex items-center gap-2">
              <span className="font-medium text-slate-700">Date :</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-mono"
              />
            </label>
          )}
        </div>

        {subTab === 'roll_call' && entries.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums text-emerald-700 font-semibold">{counts.present} P</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono tabular-nums text-red-700 font-semibold">{counts.absent} A</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono tabular-nums text-amber-700 font-semibold">{counts.late} R</span>
            <button
              type="button"
              onClick={() => markAll('present')}
              className="ml-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Tous présents
            </button>
            <button
              type="button"
              onClick={() => markAll('absent')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Tous absents
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveBatch()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Enregistrement...' : 'Enregistrer l’appel'}</span>
            </button>
          </div>
        )}
      </div>

      {subTab === 'roll_call' && (
        <div className="space-y-5">
          {!classId ? (
            <SchoolEmptyState
              icon={ClipboardCheck}
              title="Aucune classe sélectionnée"
              description="Créez ou sélectionnez une classe active pour effectuer l’appel quotidien."
            />
          ) : loading ? (
            <SchoolSkeletonTable rows={6} cols={5} />
          ) : entries.length === 0 ? (
            <SchoolEmptyState
              icon={ClipboardCheck}
              title="Aucun élève inscrit dans cette classe"
              description="Confirmez l’inscription des élèves dans cette classe pour démarrer la feuille d’appel."
            />
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={rollSearch}
                        onChange={(e) => setRollSearch(e.target.value)}
                        placeholder="Filtrer un élève..."
                        className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-1.5 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <select
                      value={rollStatusFilter}
                      onChange={(e) => setRollStatusFilter(e.target.value as 'all' | 'present' | 'absent' | 'late')}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="all">Tous les statuts</option>
                      <option value="present">Présents</option>
                      <option value="absent">Absents</option>
                      <option value="late">Retards</option>
                    </select>
                  </div>
                  <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifyParents}
                      onChange={(e) => setNotifyParents(e.target.checked)}
                    />
                    <span>Notifier les parents des absences / retards</span>
                  </label>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5">Élève</th>
                        <th className="px-4 py-2.5">Présence</th>
                        <th className="px-4 py-2.5">Motif / remarque</th>
                        <th className="px-4 py-2.5">Justifiée</th>
                        <th className="px-4 py-2.5 text-right w-20">Historique</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredEntries.map((entry) => {
                        const highlighted = highlightedStudentId === entry.student_id;
                        return (
                          <tr
                            key={entry.student_id}
                            className={highlighted ? 'bg-blue-50/70' : 'hover:bg-slate-50/60'}
                          >
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-[#0F172A]">
                                {entry.last_name} {entry.first_name}
                              </p>
                              <p className="font-mono text-[11px] text-[#64748B]">{entry.student_code}</p>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="inline-flex rounded-lg border border-slate-200 bg-[#F8FAFC] p-0.5">
                                {(
                                  [
                                    { id: 'present', label: 'Présent', icon: Check, active: 'bg-[#16A34A] text-white' },
                                    { id: 'absent', label: 'Absent', icon: XCircle, active: 'bg-[#DC2626] text-white' },
                                    { id: 'late', label: 'Retard', icon: Clock, active: 'bg-[#F59E0B] text-white' },
                                  ] as const
                                ).map((opt) => {
                                  const Icon = opt.icon;
                                  const isSelected = entry.status === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => updateEntry(entry.student_id, { status: opt.id })}
                                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                                        isSelected ? opt.active : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      <Icon className="w-3 h-3" />
                                      <span>{opt.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                disabled={entry.status === 'present'}
                                value={entry.reason || ''}
                                onChange={(e) => updateEntry(entry.student_id, { reason: e.target.value })}
                                placeholder={entry.status === 'present' ? '—' : 'Motif optionnel...'}
                                className="w-full min-w-[160px] rounded-md border border-slate-200 px-2.5 py-1 disabled:bg-slate-50 disabled:text-slate-400"
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <input
                                type="checkbox"
                                disabled={entry.status === 'present'}
                                checked={entry.justified}
                                onChange={(e) => updateEntry(entry.student_id, { justified: e.target.checked })}
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setHistoryStudent({
                                    name: `${entry.last_name} ${entry.first_name}`,
                                    history: entry.history || [],
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5" />
                                <span className="font-mono">{entry.history?.length || 0}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Synthèse cumulée */}
              <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 text-xs">
                  <h3 className="font-display font-bold text-[#0F172A]">Synthèse cumulée de la classe</h3>
                  <div className="relative min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={summarySearch}
                      onChange={(e) => setSummarySearch(e.target.value)}
                      placeholder="Rechercher un élève..."
                      className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-1.5"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5">Élève</th>
                        <th className="px-4 py-2.5 text-right">Présences</th>
                        <th className="px-4 py-2.5 text-right">Absences</th>
                        <th className="px-4 py-2.5 text-right">Non justifiées</th>
                        <th className="px-4 py-2.5 text-right">Retards</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSummary.map((s) => (
                        <tr key={s.student_id}>
                          <td className="px-4 py-2.5 font-medium text-[#0F172A]">
                            {s.last_name} {s.first_name}{' '}
                            <span className="font-mono text-[11px] text-[#64748B]">({s.student_code})</span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">{s.present_count}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-700">{s.absent_count}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-red-700">{s.unjustified_absences}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700">{s.late_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {subTab === 'justifications' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs">
            <select
              value={justStatusFilter}
              onChange={(e) => setJustStatusFilter(e.target.value as 'all' | 'pending' | 'approved' | 'rejected')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            >
              <option value="all">Tous les statuts</option>
              <option value="pending">En attente</option>
              <option value="approved">Approuvés</option>
              <option value="rejected">Refusés</option>
            </select>
          </div>

          {loading ? (
            <SchoolSkeletonTable rows={4} cols={4} />
          ) : justifications.length === 0 ? (
            <SchoolEmptyState
              icon={FileText}
              title="Aucun justificatif parent"
              description="Les justificatifs transmis depuis le portail Parents apparaîtront ici."
            />
          ) : (
            <div className="space-y-3">
              {justifications.map((j) => (
                <article key={j.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {j.last_name} {j.first_name}{' '}
                        <span className="font-normal text-[#64748B]">({j.class_name || '—'})</span>
                      </p>
                      <p className="text-[11px] text-[#64748B] font-mono">
                        Absence du {formatDateShort(j.absence_date)} · Transmis par {j.parent_name || j.parent_email || 'Parent'}
                      </p>
                    </div>
                    <SchoolStatusText
                      tone={j.status === 'approved' ? 'success' : j.status === 'rejected' ? 'danger' : 'warning'}
                      label={j.status === 'approved' ? 'Approuvé' : j.status === 'rejected' ? 'Refusé' : 'En attente'}
                    />
                  </div>
                  <p className="text-slate-700 leading-relaxed">{j.reason}</p>
                  {j.attachment_url && j.attachment_name && (
                    <a
                      href={j.attachment_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{j.attachment_name}</span>
                    </a>
                  )}
                  {canReviewJustifications && j.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        placeholder="Note de validation (optionnel)..."
                        value={reviewNotes[j.id] || ''}
                        onChange={(e) => setReviewNotes((prev) => ({ ...prev, [j.id]: e.target.value }))}
                        className="flex-1 min-w-[200px] rounded-lg border border-slate-200 px-3 py-1.5"
                      />
                      <button
                        type="button"
                        disabled={reviewingId === j.id}
                        onClick={() => void handleReviewJustification(j.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-3 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approuver</span>
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === j.id}
                        onClick={() => void handleReviewJustification(j.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Refuser</span>
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Drawer Historique */}
      <SchoolDrawer
        open={Boolean(historyStudent)}
        onClose={() => setHistoryStudent(null)}
        title={historyStudent ? `Historique — ${historyStudent.name}` : ''}
        subtitle={`Séance du ${formatDateShort(date)}`}
        width="sm"
      >
        {historyStudent && (
          historyStudent.history.length === 0 ? (
            <p className="text-xs text-[#64748B]">Aucune modification enregistrée pour cette journée.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {historyStudent.history.map((h, i) => (
                <li key={i} className="py-2.5 space-y-0.5">
                  <p className="font-semibold text-[#0F172A]">
                    {h.fromStatus ? `${h.fromStatus} → ` : ''}{h.toStatus}
                  </p>
                  {h.reason && <p className="text-slate-600">{h.reason}</p>}
                  <p className="text-[11px] text-[#64748B] font-mono">
                    {h.byName} · {formatDateShort(h.at)}
                  </p>
                </li>
              ))}
            </ul>
          )
        )}
      </SchoolDrawer>
    </div>
  );
}
