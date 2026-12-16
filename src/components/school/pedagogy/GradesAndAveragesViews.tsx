import { useCallback, useEffect, useState } from 'react';
import {
  Calculator,
  Check,
  FileSpreadsheet,
  History,
  Lock,
  Save,
  Send,
  ShieldCheck,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { pedagogyApi } from '../../../services/pedagogyApi';
import type { SchoolRole } from '../../../types/saas';
import type { AcademicYearItem, SchoolClassItem } from '../../../types/schoolApp';
import type {
  AssessmentItem,
  ClassAveragesResponse,
  GradeFlag,
  GradeHistoryEntry,
  GradeSheetEntry,
  GradeValidationLog,
} from '../../../types/pedagogy';

interface GradesEntryViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  initialAssessmentId?: string;
  initialClassId?: string;
  onClassChange?: (classId: string) => void;
  schoolRole: SchoolRole;
}

const FLAG_LABELS: Record<GradeFlag, string> = {
  graded: 'Noté',
  absent: 'Absent',
  not_evaluated: 'Non évalué',
  exempt: 'Dispensé',
};

export function GradesEntryView({
  classes,
  selectedYearId,
  initialAssessmentId,
  initialClassId,
  onClassChange,
  schoolRole,
}: GradesEntryViewProps) {
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState(initialAssessmentId || '');
  const [filterClassId, setFilterClassId] = useState(initialClassId || 'all');

  const [assessmentInfo, setAssessmentInfo] = useState<AssessmentItem | null>(null);
  const [entries, setEntries] = useState<GradeSheetEntry[]>([]);
  const [validations, setValidations] = useState<GradeValidationLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [historyModal, setHistoryModal] = useState<{ name: string; history: GradeHistoryEntry[] } | null>(null);
  const [importText, setImportText] = useState('');
  const [showImportModal, setShowImportModal] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [unlockReason, setUnlockReason] = useState('');
  const [showUnlockModal, setShowUnlockModal] = useState(false);

  const activeClasses = classes.filter(
    (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
  );

  const loadAssessmentsList = useCallback(async () => {
    try {
      const res = await pedagogyApi.listAssessments({
        academicYearId: selectedYearId || undefined,
        classId: filterClassId,
      });
      setAssessments(res.items);
      if (initialAssessmentId && res.items.some((a) => a.id === initialAssessmentId)) {
        setSelectedAssessmentId(initialAssessmentId);
      } else if (!selectedAssessmentId && res.items.length > 0) {
        setSelectedAssessmentId(res.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les évaluations.');
    }
  }, [selectedYearId, filterClassId, initialAssessmentId, selectedAssessmentId]);

  useEffect(() => {
    void loadAssessmentsList();
  }, [loadAssessmentsList]);

  const loadSheet = useCallback(async () => {
    if (!selectedAssessmentId) {
      setAssessmentInfo(null);
      setEntries([]);
      setValidations([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const sheet = await pedagogyApi.getGradesSheet(selectedAssessmentId);
      setAssessmentInfo(sheet.assessment);
      setEntries(sheet.entries);
      setValidations(sheet.validations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des notes.');
    } finally {
      setLoading(false);
    }
  }, [selectedAssessmentId]);

  useEffect(() => {
    void loadSheet();
  }, [loadSheet]);

  const updateEntry = (
    studentId: string,
    patch: Partial<Pick<GradeSheetEntry, 'score' | 'status_flag' | 'observation'>>
  ) => {
    setEntries((prev) =>
      prev.map((row) => {
        if (row.student_id !== studentId) return row;
        const next = { ...row, ...patch };
        if (patch.status_flag && patch.status_flag !== 'graded') {
          next.score = null;
        }
        return next;
      })
    );
  };

  const handleSave = async (submitForValidation = false) => {
    if (!assessmentInfo) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await pedagogyApi.saveGradesBatch(assessmentInfo.id, {
        entries: entries.map((e) => ({
          studentId: e.student_id,
          score: e.status_flag === 'graded' ? e.score : null,
          statusFlag: e.status_flag,
          observation: e.observation || undefined,
        })),
        submitForValidation,
        correctionReason:
          assessmentInfo.status === 'validee' ? correctionReason.trim() : undefined,
      });
      setCorrectionReason('');
      setNotice(
        submitForValidation
          ? 'Notes enregistrées et soumises pour validation Direction.'
          : 'Notes enregistrées et moyennes recalculées.'
      );
      await Promise.all([loadSheet(), loadAssessmentsList()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleValidate = async () => {
    if (!assessmentInfo) return;
    setSaving(true);
    setError(null);
    try {
      await pedagogyApi.validateAssessmentGrades(assessmentInfo.id);
      setNotice('Notes validées et verrouillées officiellement par la Direction.');
      await Promise.all([loadSheet(), loadAssessmentsList()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnlock = async () => {
    if (!assessmentInfo || !unlockReason.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await pedagogyApi.unlockAssessmentGrades(assessmentInfo.id, unlockReason.trim());
      setShowUnlockModal(false);
      setUnlockReason('');
      setNotice('Évaluation déverrouillée avec traçabilité.');
      await Promise.all([loadSheet(), loadAssessmentsList()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Déverrouillage impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyPasteImport = () => {
    if (!assessmentInfo) return;
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let updatedCount = 0;

    setEntries((prev) =>
      prev.map((row) => {
        const match = lines.find((line) => {
          const parts = line.split(/[;\t,]/).map((p) => p.trim());
          return parts[0]?.toUpperCase() === row.student_code.toUpperCase();
        });
        if (!match) return row;
        const parts = match.split(/[;\t,]/).map((p) => p.trim());
        const rawScore = (parts[1] || '').toLowerCase();
        const obs = parts[2] || row.observation || '';

        if (rawScore === 'abs' || rawScore === 'absent') {
          updatedCount += 1;
          return { ...row, status_flag: 'absent', score: null, observation: obs };
        }
        if (rawScore === 'disp' || rawScore === 'exempt') {
          updatedCount += 1;
          return { ...row, status_flag: 'exempt', score: null, observation: obs };
        }
        const num = Number(rawScore.replace(',', '.'));
        if (!Number.isNaN(num) && num >= 0 && num <= assessmentInfo.max_scale) {
          updatedCount += 1;
          return { ...row, status_flag: 'graded', score: Math.round(num * 100) / 100, observation: obs };
        }
        return row;
      })
    );

    setShowImportModal(false);
    setImportText('');
    setNotice(`${updatedCount} ligne(s) pré-remplie(s) depuis l’import. Vérifiez puis enregistrez.`);
  };

  const isValidated = assessmentInfo?.status === 'validee';
  const isLockedForRole = isValidated && schoolRole !== 'direction';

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

      {/* Sélection Classe -> Évaluation */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={filterClassId}
            onChange={(e) => {
              setFilterClassId(e.target.value);
              setSelectedAssessmentId('');
              onClassChange?.(e.target.value === 'all' ? '' : e.target.value);
            }}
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
            value={selectedAssessmentId}
            onChange={(e) => setSelectedAssessmentId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white min-w-[260px]"
          >
            <option value="">Sélectionner une évaluation...</option>
            {assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.class_name} · {a.subject_name} — {a.title} ({a.term_name})
              </option>
            ))}
          </select>
        </div>

        {assessmentInfo && (
          <div className="flex flex-wrap items-center gap-2">
            {!isLockedForRole && (
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Importer CSV/Copier</span>
              </button>
            )}

            {!isValidated && (
              <>
                <button
                  type="button"
                  disabled={saving || entries.length === 0}
                  onClick={() => void handleSave(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 rounded-lg cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Enregistrer</span>
                </button>
                <button
                  type="button"
                  disabled={saving || entries.length === 0}
                  onClick={() => void handleSave(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Soumettre validation</span>
                </button>
              </>
            )}

            {schoolRole === 'direction' && !isValidated && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleValidate()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Valider & Verrouiller</span>
              </button>
            )}

            {schoolRole === 'direction' && isValidated && (
              <button
                type="button"
                onClick={() => setShowUnlockModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Déverrouiller</span>
              </button>
            )}
          </div>
        )}
      </section>

      {isValidated && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Cette évaluation est <strong>validée et verrouillée</strong>.{' '}
              {schoolRole === 'direction'
                ? 'En tant que Direction, toute correction directe exige un motif tracé ci-dessous.'
                : 'Seule la Direction peut déverrouiller ou corriger les notes.'}
            </span>
          </div>
          {schoolRole === 'direction' && (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Motif obligatoire de correction..."
                className="px-3 py-1.5 border border-emerald-300 rounded-lg bg-white min-w-[240px]"
              />
              <button
                type="button"
                disabled={saving || correctionReason.trim().length < 3}
                onClick={() => void handleSave(false)}
                className="px-3 py-1.5 font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg cursor-pointer"
              >
                Corriger
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tableau de saisie */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#2563EB]" />
            <span>
              {assessmentInfo
                ? `${assessmentInfo.title} — ${assessmentInfo.class_name} (Barème /${assessmentInfo.max_scale})`
                : 'Feuille de saisie des notes'}
            </span>
          </h2>
          {assessmentInfo && (
            <span className="text-[11px] font-mono text-slate-500">
              {assessmentInfo.subject_name} · {assessmentInfo.term_name} · Coeff {assessmentInfo.coefficient}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement de la grille...</div>
        ) : !assessmentInfo ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Sélectionnez une évaluation ci-dessus pour saisir ou consulter les notes.
          </div>
        ) : entries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucun élève confirmé dans cette classe.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Matricule</th>
                  <th className="px-4 py-3 font-medium">Élève</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium">Note (/ {assessmentInfo.max_scale})</th>
                  <th className="px-4 py-3 font-medium">Appréciation / Observation</th>
                  <th className="px-4 py-3 font-medium">Traçabilité</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((row) => (
                  <tr key={row.student_id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-2.5 font-mono text-slate-600">{row.student_code}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {row.last_name} {row.first_name}
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        disabled={isLockedForRole}
                        value={row.status_flag}
                        onChange={(e) =>
                          updateEntry(row.student_id, {
                            status_flag: e.target.value as GradeFlag,
                          })
                        }
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                      >
                        {(Object.keys(FLAG_LABELS) as GradeFlag[]).map((flg) => (
                          <option key={flg} value={flg}>
                            {FLAG_LABELS[flg]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      {row.status_flag === 'graded' ? (
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          max={assessmentInfo.max_scale}
                          disabled={isLockedForRole}
                          value={row.score ?? ''}
                          onChange={(e) =>
                            updateEntry(row.student_id, {
                              score: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="w-24 px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
                        />
                      ) : (
                        <span className="text-slate-400 italic">{FLAG_LABELS[row.status_flag]}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="text"
                        disabled={isLockedForRole}
                        value={row.observation || ''}
                        onChange={(e) =>
                          updateEntry(row.student_id, { observation: e.target.value })
                        }
                        placeholder="Observation..."
                        className="w-full min-w-[180px] px-2.5 py-1.5 border border-slate-200 rounded-lg disabled:bg-slate-50"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-500">
                      <div className="flex items-center gap-2">
                        <span>{row.entered_by_name || '—'}</span>
                        {row.history.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setHistoryModal({
                                name: `${row.last_name} ${row.first_name}`,
                                history: row.history,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[#2563EB] hover:underline cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            <span>({row.history.length})</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {validations.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
          <h3 className="font-display font-bold text-slate-900">Historique de validation</h3>
          <div className="space-y-1.5">
            {validations.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                <span>
                  <strong>{v.action}</strong> par {v.actor_email} ({v.actor_role})
                  {v.reason ? ` — Motif : ${v.reason}` : ''}
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {new Date(v.created_at).toLocaleString('fr-FR')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Modale Import CSV/Copier */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Importer des notes par matricule
              </h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600">
              Collez une ligne par élève au format :{' '}
              <code className="font-mono bg-slate-100 px-1">MATRICULE;NOTE;OBSERVATION</code> (ou{' '}
              <code>abs</code> / <code>disp</code>).
            </p>
            <textarea
              rows={6}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={'ELV-2026-0001;15.5;Très bon travail\nELV-2026-0002;abs;Justifiée'}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleApplyPasteImport}
                className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                Pré-remplir la grille
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Déverrouillage Direction */}
      {showUnlockModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 text-xs">
            <h3 className="text-sm font-display font-bold text-slate-900">
              Déverrouiller les notes (Direction)
            </h3>
            <label className="space-y-1 block">
              <span className="font-medium text-slate-700">Motif obligatoire *</span>
              <input
                type="text"
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder="Ex : Erreur de report sur copie n°12"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnlockModal(false)}
                className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={unlockReason.trim().length < 3 || saving}
                onClick={() => void handleUnlock()}
                className="px-4 py-2 font-medium text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-40 rounded-lg cursor-pointer"
              >
                Confirmer le déverrouillage
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Historique note */}
      {historyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Historique des modifications — {historyModal.name}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {historyModal.history.map((h, idx) => (
                <div key={idx} className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                    <span>{new Date(h.at).toLocaleString('fr-FR')}</span>
                    <span>{h.byName}</span>
                  </div>
                  <p className="text-slate-800">
                    {h.fromFlag ? `${h.fromFlag} (${h.fromScore ?? '—'}) → ` : 'Initial : '}
                    <strong>
                      {h.toFlag} ({h.toScore ?? '—'})
                    </strong>
                    {h.reason ? ` · Motif : ${h.reason}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface AveragesViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  initialClassId?: string;
  initialTermId?: string;
  onClassChange?: (classId: string) => void;
}

export function AveragesView({
  academicYears,
  classes,
  selectedYearId,
  initialClassId,
  initialTermId,
  onClassChange,
}: AveragesViewProps) {
  const currentYear = academicYears.find((y) => y.id === selectedYearId) || academicYears[0];
  const terms = currentYear?.terms || [];
  const activeClasses = classes.filter(
    (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
  );

  const [termId, setTermId] = useState(initialTermId || terms[0]?.id || '');
  const [classId, setClassId] = useState(initialClassId || activeClasses[0]?.id || '');
  const [data, setData] = useState<ClassAveragesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialTermId && terms.some((t) => t.id === initialTermId)) {
      setTermId(initialTermId);
    } else if (!termId && terms[0]?.id) {
      setTermId(terms[0].id);
    }
  }, [terms, termId, initialTermId]);

  useEffect(() => {
    if (initialClassId && activeClasses.some((c) => c.id === initialClassId)) {
      setClassId(initialClassId);
    } else if (!classId && activeClasses[0]?.id) {
      setClassId(activeClasses[0].id);
    }
  }, [activeClasses, classId, initialClassId]);

  const compute = useCallback(async () => {
    if (!selectedYearId || !termId || !classId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await pedagogyApi.getClassAverages(selectedYearId, termId, classId);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de calcul des moyennes.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId, termId, classId]);

  useEffect(() => {
    void compute();
  }, [compute]);

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            {terms.length === 0 && <option value="">Aucune période</option>}
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              onClassChange?.(e.target.value);
            }}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            {activeClasses.length === 0 && <option value="">Aucune classe</option>}
            {activeClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={loading || !termId || !classId}
          onClick={() => void compute()}
          className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 rounded-lg cursor-pointer"
        >
          <Calculator className="w-4 h-4" />
          <span>Recalculer les moyennes</span>
        </button>
      </section>

      {data && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            Règles actives : Barème <strong>/{data.rules.default_scale}</strong> · Arrondi{' '}
            <strong>{data.rules.rounding_precision} déc.</strong> ({data.rules.rounding_mode}) · Absences :{' '}
            <strong>
              {data.rules.absence_policy === 'count_as_zero' ? 'Comptées 0' : 'Exclues (neutre)'}
            </strong>
          </span>
          <span className="font-mono font-semibold text-slate-900">
            Moyenne générale classe : {data.classGeneralAverage ?? '—'} / {data.rules.default_scale}
          </span>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Calcul côté serveur en cours...</div>
        ) : !data || data.students.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucune donnée élève disponible pour cette classe et période.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-medium">Élève</th>
                  {data.subjects.map((sub) => (
                    <th key={sub.id} className="px-3 py-3 font-medium text-center">
                      <div>{sub.code}</div>
                      <div className="text-[10px] font-normal text-slate-400">c.{sub.effective_coeff}</div>
                    </th>
                  ))}
                  <th className="px-4 py-3 font-medium text-right bg-blue-50/50 text-slate-900">
                    Moy. Période
                  </th>
                  <th className="px-4 py-3 font-medium text-right bg-slate-100/70 text-slate-900">
                    Moy. Annuelle
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.students.map((stu) => (
                  <tr key={stu.studentId} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">
                        {stu.lastName} {stu.firstName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">{stu.studentCode}</p>
                    </td>
                    {data.subjects.map((sub) => {
                      const found = stu.subjects.find((s) => s.subjectId === sub.id);
                      return (
                        <td key={sub.id} className="px-3 py-3 text-center font-mono tabular-nums">
                          {found?.average !== null && found?.average !== undefined ? found.average : '—'}
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#2563EB] bg-blue-50/30 tabular-nums">
                      {stu.generalAverage ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800 bg-slate-50/60 tabular-nums">
                      {data.annualByStudent[stu.studentId] ?? '—'}
                    </td>
                  </tr>
                ))}
                {/* Ligne moyennes de classe */}
                <tr className="bg-slate-50 font-semibold border-t border-slate-200">
                  <td className="px-5 py-3 text-slate-700">Moyenne de classe</td>
                  {data.subjects.map((sub) => (
                    <td key={sub.id} className="px-3 py-3 text-center font-mono text-slate-700 tabular-nums">
                      {data.subjectClassAverages[sub.id] ?? '—'}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                    {data.classGeneralAverage ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-400">—</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
