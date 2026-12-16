import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  Check,
  Download,
  Edit3,
  Eye,
  FileText,
  Printer,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { pedagogyApi } from '../../../services/pedagogyApi';
import type { SchoolRole } from '../../../types/saas';
import type { AcademicYearItem, SchoolClassItem } from '../../../types/schoolApp';
import type {
  ReportCardDetailResponse,
  ReportCardListItem,
  ReportCardStatus,
} from '../../../types/pedagogy';

interface ReportCardsViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  schoolRole: SchoolRole;
  initialClassId?: string;
  initialStatusFilter?: 'all' | 'draft' | 'validated' | 'archived';
  initialSearchQuery?: string;
  lockStatusFilter?: boolean;
  onClassChange?: (classId: string) => void;
}

const STATUS_LABELS: Record<ReportCardStatus, string> = {
  draft: 'Brouillon',
  validated: 'Validé officiel',
  archived: 'Archivé',
};

export function ReportCardsView({
  academicYears,
  classes,
  selectedYearId,
  schoolRole,
  initialClassId,
  initialStatusFilter,
  initialSearchQuery,
  lockStatusFilter = false,
  onClassChange,
}: ReportCardsViewProps) {
  const currentYear = academicYears.find((y) => y.id === selectedYearId) || academicYears[0];
  const terms = currentYear?.terms || [];
  const activeClasses = classes.filter(
    (c) => c.status === 'active' && (!selectedYearId || c.academic_year_id === selectedYearId)
  );

  const [termId, setTermId] = useState(terms[0]?.id || '');
  const [classId, setClassId] = useState(initialClassId || activeClasses[0]?.id || '');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter || 'all');
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery || '');
  const [items, setItems] = useState<ReportCardListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [detailModal, setDetailModal] = useState<ReportCardDetailResponse | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [generalAppreciation, setGeneralAppreciation] = useState('');
  const [pedagogicalDecision, setPedagogicalDecision] = useState('');
  const [observations, setObservations] = useState('');
  const [itemAppreciations, setItemAppreciations] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!termId && terms[0]?.id) setTermId(terms[0].id);
  }, [terms, termId]);

  useEffect(() => {
    if (initialClassId && activeClasses.some((c) => c.id === initialClassId)) {
      setClassId(initialClassId);
    } else if (!classId && activeClasses[0]?.id) {
      setClassId(activeClasses[0].id);
    }
  }, [activeClasses, classId, initialClassId]);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  useEffect(() => {
    if (typeof initialSearchQuery === 'string') {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pedagogyApi.listReportCards({
        academicYearId: selectedYearId || undefined,
        termId: termId || undefined,
        classId: classId || undefined,
        status: statusFilter,
      });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des bulletins.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId, termId, classId, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleGenerate = async () => {
    if (!selectedYearId || !termId || !classId) return;
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await pedagogyApi.generateReportCards({
        academicYearId: selectedYearId,
        termId,
        classId,
      });
      setNotice(`${res.count} bulletin(s) généré(s) ou mis à jour en brouillon (non publiés).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Génération impossible.');
    } finally {
      setGenerating(false);
    }
  };

  const openDetail = async (id: string, startEditing: boolean) => {
    setError(null);
    try {
      const detail = await pedagogyApi.getReportCardDetail(id);
      setDetailModal(detail);
      setEditMode(startEditing);
      setGeneralAppreciation(detail.reportCard.general_appreciation || '');
      setPedagogicalDecision(detail.reportCard.pedagogical_decision || '');
      setObservations(detail.reportCard.observations || '');
      const map: Record<string, string> = {};
      for (const it of detail.items) {
        map[it.id] = it.appreciation || '';
      }
      setItemAppreciations(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’ouvrir ce bulletin.');
    }
  };

  const handleSaveAppreciations = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailModal) return;
    setError(null);
    try {
      await pedagogyApi.updateReportCard(detailModal.reportCard.id, {
        generalAppreciation,
        pedagogicalDecision,
        observations,
        itemAppreciations: Object.entries(itemAppreciations).map(([itemId, appreciation]) => ({
          itemId,
          appreciation,
        })),
      });
      const refreshed = await pedagogyApi.getReportCardDetail(detailModal.reportCard.id);
      setDetailModal(refreshed);
      setEditMode(false);
      setNotice('Appréciations et décision pédagogique enregistrées.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sauvegarde impossible.');
    }
  };

  const handleValidate = async (id: string) => {
    setError(null);
    try {
      await pedagogyApi.validateReportCard(id);
      setNotice('Bulletin validé officiellement par la Direction.');
      if (detailModal?.reportCard.id === id) {
        setDetailModal(await pedagogyApi.getReportCardDetail(id));
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation impossible.');
    }
  };

  const handleArchive = async (id: string) => {
    setError(null);
    try {
      await pedagogyApi.archiveReportCard(id);
      setNotice('Bulletin archivé.');
      if (detailModal?.reportCard.id === id) {
        setDetailModal(await pedagogyApi.getReportCardDetail(id));
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archivage impossible.');
    }
  };

  const handleDownloadPdf = async (rc: ReportCardListItem) => {
    setError(null);
    try {
      const preview = rc.status === 'draft';
      await pedagogyApi.downloadReportCardPdf(
        rc.id,
        `bulletin-${rc.student_code}-${rc.term_name.replace(/[^a-z0-9]/gi, '_')}.pdf`,
        preview
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Téléchargement PDF impossible.');
    }
  };

  const canGenerate = schoolRole === 'direction' || schoolRole === 'administration';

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

      {/* Filtres & Génération */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrer élève ou code ELV..."
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white min-w-[190px]"
          />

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

          {!lockStatusFilter && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Tous statuts</option>
              <option value="draft">Brouillons</option>
              <option value="validated">Validés</option>
              <option value="archived">Archivés</option>
            </select>
          )}
        </div>

        {canGenerate && (
          <button
            type="button"
            disabled={generating || !termId || !classId}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
            <span>Générer / Recalculer brouillons</span>
          </button>
        )}
      </section>

      {/* Tableau des bulletins */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#2563EB]" />
            <span>Bulletins scolaires ({items.length})</span>
          </h2>
          <span className="text-[11px] text-slate-500">
            Décisions pédagogiques saisies exclusivement par l’équipe
          </span>
        </div>

        {(() => {
          const qNorm = searchQuery.trim().toLowerCase();
          const filteredItems = qNorm
            ? items.filter(
                (rc) =>
                  rc.first_name.toLowerCase().includes(qNorm) ||
                  rc.last_name.toLowerCase().includes(qNorm) ||
                  rc.student_code.toLowerCase().includes(qNorm)
              )
            : items;
          return loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des bulletins...</div>
        ) : filteredItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucun bulletin généré pour cette classe et période. Cliquez sur « Générer / Recalculer brouillons ».
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Élève</th>
                  <th className="px-4 py-3 font-medium">Classe / Période</th>
                  <th className="px-4 py-3 font-medium">Moyenne générale</th>
                  <th className="px-4 py-3 font-medium">Décision</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((rc) => (
                  <tr key={rc.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-3">
                      <p className="font-semibold text-slate-900">
                        {rc.last_name} {rc.first_name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">{rc.student_code}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-900">{rc.class_name}</p>
                      <p className="text-[11px] text-slate-500">{rc.term_name}</p>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-[#2563EB] tabular-nums">
                      {rc.general_average ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {rc.pedagogical_decision || <span className="text-slate-400">Non saisie</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${
                          rc.status === 'validated'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : rc.status === 'archived'
                            ? 'border-slate-300 bg-slate-100 text-slate-700'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {STATUS_LABELS[rc.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openDetail(rc.id, false)}
                          title="Aperçu bulletin"
                          className="p-1.5 text-slate-600 hover:text-[#2563EB] border border-slate-200 rounded-lg cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {rc.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => void openDetail(rc.id, true)}
                            title="Saisir appréciations & décision"
                            className="p-1.5 text-slate-600 hover:text-[#2563EB] border border-slate-200 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(rc.status !== 'draft' || canGenerate) && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadPdf(rc)}
                            title={rc.status === 'draft' ? 'Aperçu PDF brouillon' : 'Télécharger PDF officiel'}
                            className="p-1.5 text-slate-600 hover:text-[#2563EB] border border-slate-200 rounded-lg cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {schoolRole === 'direction' && rc.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => void handleValidate(rc.id)}
                            title="Valider officiellement"
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {schoolRole === 'direction' && rc.status === 'validated' && (
                          <button
                            type="button"
                            onClick={() => void handleArchive(rc.id)}
                            title="Archiver"
                            className="p-1.5 text-slate-600 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        })()}
      </section>

      {/* Modale Aperçu A4 / Édition appréciations */}
      {detailModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full p-6 sm:p-8 space-y-5 text-xs max-h-[92vh] overflow-y-auto print:max-h-none print:border-none print:rounded-none">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 print:hidden">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Bulletin — {detailModal.reportCard.last_name} {detailModal.reportCard.first_name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Statut : {STATUS_LABELS[detailModal.reportCard.status]}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {detailModal.reportCard.status !== 'archived' && (
                  <button
                    type="button"
                    onClick={() => setEditMode(!editMode)}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {editMode ? 'Voir aperçu' : 'Modifier appréciations'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimer</span>
                </button>
                {(detailModal.reportCard.status !== 'draft' || canGenerate) && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf(detailModal.reportCard)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {detailModal.reportCard.status === 'draft' ? 'PDF Brouillon' : 'PDF Officiel'}
                    </span>
                  </button>
                )}
                {schoolRole === 'direction' && detailModal.reportCard.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => void handleValidate(detailModal.reportCard.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Valider</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailModal(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {editMode ? (
              <form onSubmit={(e) => void handleSaveAppreciations(e)} className="space-y-4">
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5">Matière</th>
                        <th className="px-3 py-2.5 text-center">Moy. Élève</th>
                        <th className="px-4 py-2.5">Appréciation enseignant</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailModal.items.map((it) => (
                        <tr key={it.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {it.subject_name} (c.{it.coefficient})
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono font-semibold">
                            {it.student_average ?? '—'}
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="text"
                              value={itemAppreciations[it.id] || ''}
                              onChange={(e) =>
                                setItemAppreciations((prev) => ({
                                  ...prev,
                                  [it.id]: e.target.value,
                                }))
                              }
                              placeholder="Appréciation sur la matière..."
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <label className="space-y-1 block">
                  <span className="font-medium text-slate-700">Appréciation générale du conseil</span>
                  <textarea
                    rows={2}
                    value={generalAppreciation}
                    onChange={(e) => setGeneralAppreciation(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">
                      Décision pédagogique (saisie humaine)
                    </span>
                    <input
                      type="text"
                      value={pedagogicalDecision}
                      onChange={(e) => setPedagogicalDecision(e.target.value)}
                      placeholder="Ex : Félicitations / Encouragements / Passage validé"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">Observations Direction</span>
                    <input
                      type="text"
                      value={observations}
                      onChange={(e) => setObservations(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditMode(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                  >
                    Enregistrer les appréciations
                  </button>
                </div>
              </form>
            ) : (
              /* Aperçu visuel fidèle au PDF A4 */
              <div className="space-y-5 border border-slate-200 rounded-xl p-6 bg-white">
                {detailModal.reportCard.status === 'draft' && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center font-semibold text-red-700">
                    APERÇU BROUILLON — NON VALIDÉ OFFICIELLEMENT
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div className="flex items-center gap-3">
                    {detailModal.school.logoUrl && (
                      <img
                        src={detailModal.school.logoUrl}
                        alt={detailModal.school.name}
                        className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                      />
                    )}
                    <div>
                      <h4 className="text-base font-display font-bold text-slate-900">
                        {detailModal.school.name}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {[detailModal.school.address, detailModal.school.city, detailModal.school.phone]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {detailModal.reportCard.templateConfig.headerNote && (
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          {detailModal.reportCard.templateConfig.headerNote}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-display font-bold text-[#2563EB] text-sm">
                      BULLETIN SCOLAIRE
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {detailModal.reportCard.academic_year_name} · {detailModal.reportCard.term_name}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-sm text-slate-900">
                      {detailModal.reportCard.last_name} {detailModal.reportCard.first_name}
                    </p>
                    <p className="text-[11px] font-mono text-slate-600">
                      Matricule : {detailModal.reportCard.student_code} · Classe :{' '}
                      {detailModal.reportCard.class_name} ({detailModal.reportCard.class_level})
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-slate-500">Moyenne générale</p>
                    <p className="text-lg font-mono font-bold text-[#2563EB]">
                      {detailModal.reportCard.general_average ?? '—'} /{' '}
                      {detailModal.reportCard.templateConfig.scale || 20}
                    </p>
                  </div>
                </div>

                <table className="w-full text-left border border-slate-200">
                  <thead className="bg-slate-900 text-white">
                    <tr>
                      <th className="px-3 py-2">Matière</th>
                      <th className="px-2 py-2 text-center">Coeff.</th>
                      <th className="px-2 py-2 text-center">Moy. Élève</th>
                      {detailModal.reportCard.templateConfig.showClassAverage !== false && (
                        <th className="px-2 py-2 text-center">Moy. Classe</th>
                      )}
                      <th className="px-3 py-2">Appréciation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {detailModal.items.map((it) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">{it.subject_name}</td>
                        <td className="px-2 py-2 text-center font-mono">{it.coefficient}</td>
                        <td className="px-2 py-2 text-center font-mono font-semibold">
                          {it.student_average ?? '—'}
                        </td>
                        {detailModal.reportCard.templateConfig.showClassAverage !== false && (
                          <td className="px-2 py-2 text-center font-mono text-slate-600">
                            {it.class_average ?? '—'}
                          </td>
                        )}
                        <td className="px-3 py-2 text-slate-700">{it.appreciation || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="rounded-lg border border-slate-200 p-4 space-y-2 bg-slate-50/50">
                  <p>
                    <strong>Appréciation générale :</strong>{' '}
                    {detailModal.reportCard.general_appreciation || '—'}
                  </p>
                  <p>
                    <strong>Décision pédagogique :</strong>{' '}
                    {detailModal.reportCard.pedagogical_decision || '—'}
                  </p>
                  {detailModal.reportCard.observations && (
                    <p>
                      <strong>Observations :</strong> {detailModal.reportCard.observations}
                    </p>
                  )}
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap justify-between text-[11px] text-slate-500">
                    <span>
                      {detailModal.reportCard.validated_at
                        ? `Validé par ${detailModal.reportCard.validated_by_name} le ${new Date(
                            detailModal.reportCard.validated_at
                          ).toLocaleDateString('fr-FR')}`
                        : 'En attente de validation Direction'}
                    </span>
                    <span>{detailModal.reportCard.templateConfig.footerNote || ''}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
