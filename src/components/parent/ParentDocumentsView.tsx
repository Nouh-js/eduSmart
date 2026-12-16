import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FilePlus2,
  FileText,
  GraduationCap,
  Send,
  XCircle,
} from 'lucide-react';
import { documentsApi } from '../../services/documentsApi';
import { parentPortalApi } from '../../services/portalApi';
import type {
  DocumentLanguage,
  ParentDocumentsWorkspaceResponse,
} from '../../types/documents';
import type { ParentPortalPageId, ParentReportCardItem } from '../../types/portal';
import {
  DocumentStatusBadge,
  formatDocDate,
  LANGUAGE_LABELS,
  RequestStatusBadge,
} from '../school/documents/DocumentsShared';

interface ParentDocumentsViewProps {
  studentId: string;
  selectedYearId: string;
  onNavigate?: (pageId: ParentPortalPageId) => void;
}

export function ParentDocumentsView({
  studentId,
  selectedYearId,
  onNavigate,
}: ParentDocumentsViewProps) {
  const [workspace, setWorkspace] = useState<ParentDocumentsWorkspaceResponse | null>(null);
  const [reportCards, setReportCards] = useState<ParentReportCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Formulaire de demande de document
  const [docType, setDocType] = useState('attestation_scolarite');
  const [preferredLanguage, setPreferredLanguage] = useState<DocumentLanguage>('fr');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ws, rc] = await Promise.all([
        documentsApi.getParentWorkspace(studentId || undefined),
        studentId
          ? parentPortalApi.getReportCards(studentId, selectedYearId || undefined).catch(() => ({
              items: [],
            }))
          : Promise.resolve({ items: [] }),
      ]);
      setWorkspace(ws);
      setReportCards(rc.items || []);
      if (ws.requestableTypes.length > 0 && !ws.requestableTypes.some((t) => t.code === docType)) {
        setDocType(ws.requestableTypes[0].code);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger vos documents.');
    } finally {
      setLoading(false);
    }
  }, [studentId, selectedYearId, docType]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await documentsApi.createParentRequest({
        documentType: docType,
        studentId,
        academicYearId: selectedYearId || null,
        preferredLanguage,
        reason: reason.trim() || undefined,
      });
      setReason('');
      setSuccessMsg(
        `Votre demande ${created.request_code} a bien été transmise à l’administration de l’établissement.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi de la demande impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async (id: string) => {
    setError(null);
    try {
      await documentsApi.cancelParentRequest(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Annulation impossible.');
    }
  };

  if (loading && !workspace) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement de vos documents scolaires...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Documents administratifs validés */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900">
              Documents administratifs validés
            </h2>
            <p className="text-[11px] text-slate-500">
              Attestations, certificats et courriers validés par la Direction pour votre enfant.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('parent_finance')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              Voir mes reçus de paiement →
            </button>
          )}
        </div>

        <div className="p-6">
          {!workspace || workspace.documents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center space-y-1">
              <FileText className="w-6 h-6 text-slate-300 mx-auto" />
              <p className="text-xs font-medium text-slate-700">
                Aucun document administratif validé disponible pour cet élève pour le moment.
              </p>
              <p className="text-[11px] text-slate-500">
                Vous pouvez déposer une demande ci-dessous auprès du secrétariat.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {workspace.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4 hover:border-blue-200 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#2563EB]">
                        {doc.reference_code}
                      </span>
                      <DocumentStatusBadge status={doc.status} />
                      <span className="text-[11px] text-slate-500">
                        {LANGUAGE_LABELS[doc.language]}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900">{doc.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {doc.beneficiary_name}
                      {doc.class_name ? ` · ${doc.class_name}` : ''}
                      {doc.academic_year_name ? ` · ${doc.academic_year_name}` : ''} · Validé le{' '}
                      {formatDocDate(doc.validated_at || doc.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void documentsApi.downloadParentPdf(doc.id, doc.reference_code)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger PDF</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bulletins scolaires publiés (réutilisation directe du module Pédagogie) */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[#2563EB]" />
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900">
                Bulletins scolaires publiés
              </h2>
              <p className="text-[11px] text-slate-500">
                Bulletins officiels validés par la Direction et accessibles en PDF.
              </p>
            </div>
          </div>
        </div>
        <div className="p-6">
          {reportCards.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">
              Aucun bulletin publié pour la période sélectionnée.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reportCards.map((rc) => (
                <div
                  key={rc.id}
                  className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      Bulletin — {rc.term_name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {rc.class_name} · {rc.academic_year_name}
                      {rc.general_average !== null
                        ? ` · Moyenne : ${Number(rc.general_average).toFixed(2)}/${rc.scale}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void parentPortalApi.downloadReportCardPdf(
                        rc.id,
                        `bulletin-${rc.term_name.replace(/\s+/g, '_')}.pdf`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Demander un document + suivi */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Demander un document administratif
            </h2>
            <p className="text-[11px] text-slate-500">
              Votre demande est transmise au secrétariat puis validée par la Direction.
            </p>
          </div>
          <div className="p-6">
            {workspace && !workspace.allowParentRequests ? (
              <p className="text-xs text-slate-500">
                Les demandes en ligne sont temporairement désactivées par l’établissement.
              </p>
            ) : (
              <form onSubmit={handleSubmitRequest} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Document souhaité
                  </label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {(workspace?.requestableTypes || []).map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Langue souhaitée
                  </label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as DocumentLanguage)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="fr">Français</option>
                    <option value="ar">Arabe</option>
                    <option value="fr_ar">Bilingue FR / AR</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Précision / Motif (optionnel)
                  </label>
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ex. : Dossier mutuelle, inscription transport, démarche administrative..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || !studentId}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Envoi...' : 'Envoyer la demande'}</span>
                </button>
              </form>
            )}
          </div>
        </section>

        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Suivi de mes demandes
            </h2>
            <p className="text-[11px] text-slate-500">
              Historique et état d’avancement en temps réel.
            </p>
          </div>
          <div className="p-6">
            {!workspace || workspace.requests.length === 0 ? (
              <div className="text-center py-6 space-y-1">
                <FilePlus2 className="w-6 h-6 text-slate-300 mx-auto" />
                <p className="text-xs text-slate-500">Aucune demande déposée pour le moment.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {workspace.requests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-slate-700">
                          {req.request_code}
                        </span>
                        <RequestStatusBadge status={req.status} />
                      </div>
                      <p className="text-xs font-semibold text-slate-900">
                        {workspace.requestableTypes.find((t) => t.code === req.document_type)
                          ?.label || req.document_type}
                        {req.student_first_name
                          ? ` — ${req.student_first_name} ${req.student_last_name}`
                          : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Demandé le {formatDocDate(req.created_at)}
                        {req.reason ? ` · ${req.reason}` : ''}
                      </p>
                      {req.rejection_reason && (
                        <p className="text-[11px] text-red-700">
                          Motif du refus : {req.rejection_reason}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {req.status === 'pret' && req.linked_document_id && (
                        <button
                          type="button"
                          onClick={() =>
                            void documentsApi.downloadParentPdf(
                              req.linked_document_id!,
                              req.linked_document_reference || req.request_code
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>Télécharger</span>
                        </button>
                      )}
                      {req.status === 'en_attente' && (
                        <button
                          type="button"
                          onClick={() => void handleCancelRequest(req.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:text-red-700 bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Annuler</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
