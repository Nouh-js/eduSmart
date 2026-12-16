import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FilePlus2,
  FileText,
  Send,
} from 'lucide-react';
import { documentsApi } from '../../services/documentsApi';
import type {
  DocumentLanguage,
  TeacherDocumentsWorkspaceResponse,
} from '../../types/documents';
import {
  DocumentStatusBadge,
  formatDocDate,
  LANGUAGE_LABELS,
  RequestStatusBadge,
} from '../school/documents/DocumentsShared';

interface TeacherDocumentsViewProps {
  selectedYearId: string;
}

export function TeacherDocumentsView({ selectedYearId }: TeacherDocumentsViewProps) {
  const [workspace, setWorkspace] = useState<TeacherDocumentsWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Demande de document enseignant (attestation de travail, présence)
  const [reqType, setReqType] = useState('attestation_travail');
  const [reqLang, setReqLang] = useState<DocumentLanguage>('fr');
  const [reqReason, setReqReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Préparation d'un brouillon autorisé pour validation Direction
  const [draftType, setDraftType] = useState('note_information');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [submittingDraft, setSubmittingDraft] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ws = await documentsApi.getTeacherWorkspace();
      setWorkspace(ws);
      if (ws.requestableTypes.length > 0 && !ws.requestableTypes.some((t) => t.code === reqType)) {
        setReqType(ws.requestableTypes[0].code);
      }
      if (ws.draftableTypes.length > 0 && !ws.draftableTypes.some((t) => t.code === draftType)) {
        setDraftType(ws.draftableTypes[0].code);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger vos documents.');
    } finally {
      setLoading(false);
    }
  }, [reqType, draftType]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReq(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await documentsApi.createTeacherRequest({
        documentType: reqType,
        academicYearId: selectedYearId || null,
        preferredLanguage: reqLang,
        reason: reqReason.trim() || undefined,
      });
      setReqReason('');
      setSuccessMsg(`Demande ${created.request_code} transmise à la Direction.`);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la demande.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleDraftSubmit = async (submitForValidation: boolean) => {
    if (!draftBody.trim()) {
      setError('Veuillez saisir le contenu du document.');
      return;
    }
    setSubmittingDraft(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await documentsApi.createTeacherDraft({
        documentType: draftType,
        academicYearId: selectedYearId || null,
        title: draftTitle.trim() || undefined,
        renderedSubject: draftSubject.trim() || undefined,
        renderedBody: draftBody.trim(),
        submitForValidation,
      });
      setDraftTitle('');
      setDraftSubject('');
      setDraftBody('');
      setSuccessMsg(
        submitForValidation
          ? `Document ${created.reference_code} soumis à la Direction pour validation.`
          : `Brouillon ${created.reference_code} enregistré.`
      );
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création du brouillon impossible.');
    } finally {
      setSubmittingDraft(false);
    }
  };

  const handleSubmitExistingDraft = async (docId: string) => {
    setError(null);
    try {
      await documentsApi.submitTeacherDraft(docId);
      setSuccessMsg('Brouillon soumis à la validation de la Direction.');
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Soumission impossible.');
    }
  };

  if (loading && !workspace) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement de votre espace documents...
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

      {/* Mes documents autorisés */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-sm font-display font-bold text-slate-900">
            Mes documents administratifs & préparations
          </h2>
          <p className="text-[11px] text-slate-500">
            Consultez vos attestations validées, notes autorisées et suivez vos brouillons soumis à
            la Direction.
          </p>
        </div>
        <div className="p-6">
          {!workspace || workspace.documents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center space-y-1">
              <FileText className="w-6 h-6 text-slate-300 mx-auto" />
              <p className="text-xs font-medium text-slate-700">
                Aucun document administratif disponible pour le moment.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {workspace.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4"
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
                      {doc.rendered_subject} · {formatDocDate(doc.created_at)}
                    </p>
                    {doc.rejection_comment && (
                      <p className="text-[11px] text-red-700">
                        Motif rejet Direction : {doc.rejection_comment}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {(doc.status === 'brouillon' || doc.status === 'rejete') && (
                      <button
                        type="button"
                        onClick={() => void handleSubmitExistingDraft(doc.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Soumettre</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void documentsApi.downloadTeacherPdf(doc.id, doc.reference_code)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Demander une attestation personnelle */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Demander une attestation administrative
            </h2>
            <p className="text-[11px] text-slate-500">
              Attestation de travail ou attestation de présence établie par la Direction.
            </p>
          </div>
          <div className="p-6 space-y-5">
            <form onSubmit={handleRequestSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Type d’attestation
                  </label>
                  <select
                    value={reqType}
                    onChange={(e) => setReqType(e.target.value)}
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
                    Langue
                  </label>
                  <select
                    value={reqLang}
                    onChange={(e) => setReqLang(e.target.value as DocumentLanguage)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="fr">Français</option>
                    <option value="ar">Arabe</option>
                    <option value="fr_ar">Bilingue FR / AR</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Précision (optionnel)
                </label>
                <input
                  type="text"
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  placeholder="Ex. : Dossier bancaire, démarche administrative..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={submittingReq}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingReq ? 'Envoi...' : 'Demander à la Direction'}</span>
              </button>
            </form>

            {workspace && workspace.requests.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <p className="text-[11px] font-semibold text-slate-600">Mes demandes récentes</p>
                {workspace.requests.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 text-xs bg-slate-50 rounded-lg px-3 py-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] font-semibold mr-2">
                        {r.request_code}
                      </span>
                      <span className="text-slate-800">
                        {workspace.requestableTypes.find((t) => t.code === r.document_type)
                          ?.label || r.document_type}
                      </span>
                    </div>
                    <RequestStatusBadge status={r.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Préparer un brouillon autorisé (si activé dans les paramètres école) */}
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Préparer un projet de document (soumis à validation)
            </h2>
            <p className="text-[11px] text-slate-500">
              Rédigez une invitation, sortie pédagogique ou note d’information à valider par la
              Direction.
            </p>
          </div>
          <div className="p-6">
            {workspace && !workspace.allowTeacherDrafts ? (
              <p className="text-xs text-slate-500">
                La préparation de brouillons par les enseignants est désactivée dans les paramètres
                de l’établissement.
              </p>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Type autorisé
                  </label>
                  <select
                    value={draftType}
                    onChange={(e) => setDraftType(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {(workspace?.draftableTypes || []).map((t) => (
                      <option key={t.code} value={t.code}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="Intitulé (optionnel)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    value={draftSubject}
                    onChange={(e) => setDraftSubject(e.target.value)}
                    placeholder="Objet (optionnel)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <textarea
                  rows={5}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  placeholder="Rédigez votre proposition de document administratif..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={submittingDraft}
                    onClick={() => void handleDraftSubmit(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>Enregistrer brouillon</span>
                  </button>
                  <button
                    type="button"
                    disabled={submittingDraft}
                    onClick={() => void handleDraftSubmit(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Soumettre à la Direction</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
