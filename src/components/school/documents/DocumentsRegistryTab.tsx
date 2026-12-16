import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CopyPlus,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Lock,
  Printer,
  Search,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { documentsApi } from '../../../services/documentsApi';
import type {
  DocumentCategory,
  DocumentDetailResponse,
  DocumentSettingsRecord,
  DocumentStatus,
  DocumentTypeDefinition,
  GeneratedDocumentItem,
} from '../../../types/documents';
import type { SchoolRole } from '../../../types/saas';
import type { SchoolClassItem } from '../../../types/schoolApp';
import { ModuleSectionCard } from '../ui/SchoolUiPrimitives';
import {
  CATEGORY_LABELS,
  DocumentStatusBadge,
  formatDocDate,
  formatDocDateTime,
  LANGUAGE_LABELS,
} from './DocumentsShared';

interface DocumentsRegistryTabProps {
  archivedOnly: boolean;
  catalog: DocumentTypeDefinition[];
  classes: SchoolClassItem[];
  schoolRole: SchoolRole;
  docSettings: DocumentSettingsRecord | null;
  selectedDocumentId?: string | null;
  onClearSelectedDocument?: () => void;
  onRefreshAll: () => Promise<void>;
}

export function DocumentsRegistryTab({
  archivedOnly,
  catalog,
  classes,
  schoolRole,
  docSettings,
  selectedDocumentId,
  onClearSelectedDocument,
  onRefreshAll,
}: DocumentsRegistryTabProps) {
  const isDirection = schoolRole === 'direction';
  const canApprove =
    isDirection || (docSettings ? !docSettings.requireDirectionValidation : false);

  const [items, setItems] = useState<GeneratedDocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filtres
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DocumentCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Modal détail
  const [detail, setDetail] = useState<DocumentDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<'preview' | 'pdf' | 'versions' | 'approvals'>(
    'preview'
  );
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Édition brouillon
  const [editMode, setEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editChangeNote, setEditChangeNote] = useState('');

  // Rejet avec commentaire obligatoire
  const [rejectPromptOpen, setRejectPromptOpen] = useState(false);
  const [rejectComment, setRejectComment] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const revokePdfUrl = useCallback(() => {
    setPdfBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      revokePdfUrl();
    };
  }, [revokePdfUrl]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await documentsApi.listDocuments({
        archivedOnly,
        status: archivedOnly ? undefined : statusFilter,
        category: categoryFilter,
        documentType: typeFilter,
        classId: classFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search: search || undefined,
      });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des documents.');
    } finally {
      setLoading(false);
    }
  }, [
    archivedOnly,
    statusFilter,
    categoryFilter,
    typeFilter,
    classFilter,
    dateFrom,
    dateTo,
    search,
  ]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openDocument = useCallback(
    async (docId: string) => {
      setDetailLoading(true);
      setModalError(null);
      setEditMode(false);
      setRejectPromptOpen(false);
      setRejectComment('');
      setDetailTab('preview');
      revokePdfUrl();
      try {
        const res = await documentsApi.getDocumentDetail(docId);
        setDetail(res);
        setEditTitle(res.document.title);
        setEditSubject(res.document.rendered_subject);
        setEditBody(res.document.rendered_body);
        setEditChangeNote('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Document inaccessible.');
      } finally {
        setDetailLoading(false);
      }
    },
    [revokePdfUrl]
  );

  useEffect(() => {
    if (selectedDocumentId) {
      void openDocument(selectedDocumentId);
      onClearSelectedDocument?.();
    }
  }, [selectedDocumentId, openDocument, onClearSelectedDocument]);

  const closeDetail = () => {
    setDetail(null);
    revokePdfUrl();
  };

  const loadPdfPreview = async (docId: string) => {
    setDetailTab('pdf');
    if (pdfBlobUrl) return;
    setModalError(null);
    try {
      const blob = await documentsApi.fetchStaffPdfBlob(docId);
      const url = URL.createObjectURL(blob);
      setPdfBlobUrl(url);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur de chargement du PDF.');
    }
  };

  const handlePrintPdf = async () => {
    if (!detail) return;
    try {
      if (!pdfBlobUrl) {
        const blob = await documentsApi.fetchStaffPdfBlob(detail.document.id);
        const url = URL.createObjectURL(blob);
        setPdfBlobUrl(url);
        setDetailTab('pdf');
        setTimeout(() => {
          pdfIframeRef.current?.contentWindow?.print();
        }, 500);
      } else {
        setDetailTab('pdf');
        pdfIframeRef.current?.contentWindow?.print();
      }
    } catch {
      window.print();
    }
  };

  const handleSaveEdit = async () => {
    if (!detail) return;
    setActionBusy(true);
    setModalError(null);
    try {
      const updated = await documentsApi.updateDocument(detail.document.id, {
        title: editTitle,
        renderedSubject: editSubject,
        renderedBody: editBody,
        changeNote: editChangeNote || 'Révision du brouillon',
      });
      setDetail(updated);
      setEditMode(false);
      revokePdfUrl();
      await loadList();
      await onRefreshAll();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Modification impossible.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleWorkflowAction = async (
    action: 'submit' | 'approve' | 'reject' | 'archive' | 'reissue'
  ) => {
    if (!detail) return;
    setActionBusy(true);
    setModalError(null);
    try {
      let next: DocumentDetailResponse;
      if (action === 'submit') {
        next = await documentsApi.submitDocument(detail.document.id);
      } else if (action === 'approve') {
        next = await documentsApi.approveDocument(detail.document.id);
      } else if (action === 'reject') {
        next = await documentsApi.rejectDocument(detail.document.id, rejectComment);
        setRejectPromptOpen(false);
        setRejectComment('');
      } else if (action === 'archive') {
        next = await documentsApi.archiveDocument(detail.document.id);
      } else {
        next = await documentsApi.reissueDocument(detail.document.id);
      }
      revokePdfUrl();
      setDetail(next);
      await loadList();
      await onRefreshAll();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Opération refusée.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <ModuleSectionCard
        title={
          archivedOnly
            ? 'Archives documentaires de l’établissement'
            : 'Registre des documents administratifs générés'
        }
        subtitle={
          archivedOnly
            ? 'Documents archivés et conservés selon la politique de rétention, consultables et rééditables en copie.'
            : 'Recherche multicritères, prévisualisation PDF A4, workflow de validation Direction et suivi des versions.'
        }
      >
        {/* Barre de filtres */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 mb-5">
          <div className="lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Référence, élève, enseignant, intitulé..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as DocumentCategory | 'all')}
            className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">Toutes catégories</option>
            <option value="eleve">Élèves</option>
            <option value="administratif">Administratifs</option>
            <option value="enseignant">Enseignants</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">Tous types (17)</option>
            {catalog.map((d) => (
              <option key={d.code} value={d.code}>
                {d.label}
              </option>
            ))}
          </select>

          {!archivedOnly ? (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as DocumentStatus | 'all')}
              className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">Tous statuts</option>
              <option value="brouillon">Brouillon</option>
              <option value="en_attente_validation">En attente validation</option>
              <option value="valide">Validé</option>
              <option value="rejete">Rejeté</option>
              <option value="archive">Archivé</option>
            </select>
          ) : (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">Toutes classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="Date de début"
              className="w-1/2 px-2 py-2 text-[11px] border border-slate-200 rounded-lg"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Date de fin"
              className="w-1/2 px-2 py-2 text-[11px] border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-xs text-slate-500 py-8 text-center">Chargement du registre...</p>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-1">
            <FileText className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-xs font-medium text-slate-700">
              {archivedOnly
                ? 'Aucun document archivé ne correspond à vos filtres.'
                : 'Aucun document trouvé pour les critères sélectionnés.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="py-2.5 pr-3">Référence</th>
                  <th className="py-2.5 px-3">Document</th>
                  <th className="py-2.5 px-3">Bénéficiaire / Classe</th>
                  <th className="py-2.5 px-3">Catégorie</th>
                  <th className="py-2.5 px-3">Statut</th>
                  <th className="py-2.5 px-3">Date / V</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {items.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {doc.reference_code}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-slate-900">{doc.title}</p>
                      <p className="text-[11px] text-slate-500 truncate max-w-xs">
                        {doc.rendered_subject}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="text-slate-800 font-medium">{doc.beneficiary_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {doc.class_name || doc.academic_year_name || 'Établissement'}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-600">
                      {CATEGORY_LABELS[doc.category]}
                    </td>
                    <td className="py-2.5 px-3">
                      <DocumentStatusBadge status={doc.status} />
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-500 whitespace-nowrap">
                      <div>{formatDocDate(doc.created_at)}</div>
                      <div className="font-mono text-[10px] text-slate-400">
                        v{doc.current_version}
                      </div>
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => void openDocument(doc.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Ouvrir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void documentsApi.downloadStaffPdf(doc.id, doc.reference_code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        title="Télécharger le PDF"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ModuleSectionCard>

      {/* Modal détail + workflow + PDF + versions */}
      {(detail || detailLoading) && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
              {detail ? (
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#2563EB]">
                      {detail.document.reference_code}
                    </span>
                    <DocumentStatusBadge status={detail.document.status} />
                    <span className="text-[11px] font-mono text-slate-400">
                      v{detail.document.current_version} · {LANGUAGE_LABELS[detail.document.language]}
                    </span>
                    {(detail.document.status === 'valide' ||
                      detail.document.status === 'archive') && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                        <Lock className="w-3 h-3" />
                        <span>Verrouillé</span>
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-display font-bold text-slate-900 truncate mt-0.5">
                    {detail.document.title} — {detail.document.beneficiary_name}
                  </h3>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Chargement du document...</p>
              )}

              <button
                type="button"
                onClick={closeDetail}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detail && (
              <>
                {/* Sous-onglets internes du modal */}
                <div className="px-6 border-b border-slate-100 flex items-center justify-between gap-4 bg-slate-50/60 shrink-0">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setDetailTab('preview')}
                      className={`px-3 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${
                        detailTab === 'preview'
                          ? 'border-[#2563EB] text-[#2563EB]'
                          : 'border-transparent text-slate-600'
                      }`}
                    >
                      Aperçu & Contenu
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadPdfPreview(detail.document.id)}
                      className={`px-3 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${
                        detailTab === 'pdf'
                          ? 'border-[#2563EB] text-[#2563EB]'
                          : 'border-transparent text-slate-600'
                      }`}
                    >
                      Aperçu PDF A4
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('versions')}
                      className={`px-3 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${
                        detailTab === 'versions'
                          ? 'border-[#2563EB] text-[#2563EB]'
                          : 'border-transparent text-slate-600'
                      }`}
                    >
                      Versions ({detail.versions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('approvals')}
                      className={`px-3 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${
                        detailTab === 'approvals'
                          ? 'border-[#2563EB] text-[#2563EB]'
                          : 'border-transparent text-slate-600'
                      }`}
                    >
                      Validation ({detail.approvals.length})
                    </button>
                  </div>

                  <div className="flex items-center gap-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => void handlePrintPdf()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Imprimer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void documentsApi.downloadStaffPdf(
                          detail.document.id,
                          detail.document.reference_code
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Télécharger PDF</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                  {modalError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {modalError}
                    </div>
                  )}

                  {detail.document.status === 'rejete' && detail.document.rejection_comment && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
                      <strong>Motif du rejet par la Direction :</strong>{' '}
                      {detail.document.rejection_comment}
                    </div>
                  )}

                  {detail.document.missing_fields?.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                      <div>
                        <strong>Champs manquants signalés :</strong>{' '}
                        {detail.document.missing_fields.map((m) => m.label).join(', ')}
                      </div>
                    </div>
                  )}

                  {detailTab === 'preview' && (
                    <>
                      {editMode ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Intitulé
                              </label>
                              <input
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Objet
                              </label>
                              <input
                                type="text"
                                value={editSubject}
                                onChange={(e) => setEditSubject(e.target.value)}
                                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Contenu
                            </label>
                            <textarea
                              rows={10}
                              value={editBody}
                              onChange={(e) => setEditBody(e.target.value)}
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Note de révision (journal des versions)
                            </label>
                            <input
                              type="text"
                              value={editChangeNote}
                              onChange={(e) => setEditChangeNote(e.target.value)}
                              placeholder="Ex. : Correction de l’objet ou ajout de précisions"
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditMode(false)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
                            >
                              Annuler
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleSaveEdit()}
                              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2563EB] rounded-lg cursor-pointer"
                            >
                              Enregistrer la nouvelle version
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-6 space-y-4">
                          {detail.document.header_text && (
                            <p className="text-[11px] text-slate-500 border-b border-slate-200 pb-2">
                              {detail.document.header_text}
                            </p>
                          )}
                          <div>
                            <p className="text-base font-display font-bold text-slate-900">
                              {detail.document.title}
                            </p>
                            <p className="text-xs font-medium text-[#2563EB]">
                              {detail.document.rendered_subject}
                            </p>
                          </div>
                          <div className="bg-white border border-slate-200 rounded-lg p-5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                            {detail.document.rendered_body}
                          </div>
                          <div className="flex flex-wrap justify-between gap-3 text-[11px] text-slate-500 pt-2 border-t border-slate-200">
                            <span>
                              Créé par : <strong>{detail.document.created_by_name}</strong> (
                              {formatDocDateTime(detail.document.created_at)})
                            </span>
                            {detail.document.validated_by_name && (
                              <span className="text-emerald-700">
                                Validé par : <strong>{detail.document.validated_by_name}</strong> (
                                {formatDocDateTime(detail.document.validated_at)})
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {detailTab === 'pdf' && (
                    <div className="rounded-xl border border-slate-200 bg-slate-100 overflow-hidden h-[520px]">
                      {pdfBlobUrl ? (
                        <iframe
                          ref={pdfIframeRef}
                          src={pdfBlobUrl}
                          title={`PDF ${detail.document.reference_code}`}
                          className="w-full h-full border-0"
                        />
                      ) : (
                        <div className="h-full flex items-center justify-center text-xs text-slate-500">
                          Génération de l’aperçu PDF A4 en cours...
                        </div>
                      )}
                    </div>
                  )}

                  {detailTab === 'versions' && (
                    <div className="space-y-2.5">
                      {detail.versions.map((v) => (
                        <div
                          key={v.id}
                          className="rounded-xl border border-slate-200 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                              <History className="w-3.5 h-3.5 text-[#2563EB]" />
                              <span>Version {v.version_number}</span>
                              <DocumentStatusBadge status={v.status_at_version} />
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {v.created_by_name} · {formatDocDateTime(v.created_at)}
                            </span>
                          </div>
                          {v.change_note && (
                            <p className="text-[11px] text-slate-600">{v.change_note}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {detailTab === 'approvals' && (
                    <div className="space-y-2.5">
                      {detail.approvals.length === 0 ? (
                        <p className="text-xs text-slate-500 text-center py-6">
                          Aucun événement de validation enregistré pour l’instant.
                        </p>
                      ) : (
                        detail.approvals.map((a) => (
                          <div
                            key={a.id}
                            className="rounded-xl border border-slate-200 p-3.5 flex items-start justify-between gap-3 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-slate-900 uppercase text-[11px]">
                                {a.action} · {a.actor_name} ({a.actor_role})
                              </p>
                              {a.comment && (
                                <p className="text-[11px] text-slate-600 mt-0.5">{a.comment}</p>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-400 whitespace-nowrap">
                              {formatDocDateTime(a.created_at)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {rejectPromptOpen && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2.5">
                      <label className="block text-xs font-semibold text-red-900">
                        Motif obligatoire du rejet (notifié au préparateur)
                      </label>
                      <textarea
                        rows={2}
                        value={rejectComment}
                        onChange={(e) => setRejectComment(e.target.value)}
                        placeholder="Précisez les corrections attendues..."
                        className="w-full px-3 py-2 text-xs bg-white border border-red-200 rounded-lg"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setRejectPromptOpen(false)}
                          className="px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy || rejectComment.trim().length < 3}
                          onClick={() => void handleWorkflowAction('reject')}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          Confirmer le rejet
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Pied de actions workflow */}
                <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap gap-2">
                    {(detail.document.status === 'brouillon' ||
                      detail.document.status === 'rejete') && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setDetailTab('preview');
                            setEditMode(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Modifier le brouillon</span>
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleWorkflowAction('submit')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Soumettre à la Direction</span>
                        </button>
                      </>
                    )}

                    {(detail.document.status === 'brouillon' ||
                      detail.document.status === 'en_attente_validation' ||
                      detail.document.status === 'rejete') &&
                      canApprove && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleWorkflowAction('approve')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Valider officiellement</span>
                        </button>
                      )}

                    {detail.document.status === 'en_attente_validation' && isDirection && (
                      <button
                        type="button"
                        onClick={() => setRejectPromptOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Rejeter</span>
                      </button>
                    )}

                    {(detail.document.status === 'valide' ||
                      detail.document.status === 'archive') && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleWorkflowAction('reissue')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                        <span>Émettre une nouvelle copie</span>
                      </button>
                    )}

                    {detail.document.status !== 'archive' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleWorkflowAction('archive')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archiver</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={closeDetail}
                    className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
