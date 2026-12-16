import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FilePlus2,
  Inbox,
  Search,
  XCircle,
} from 'lucide-react';
import { documentsApi } from '../../../services/documentsApi';
import type {
  DocumentRequestItem,
  DocumentRequestStatus,
  DocumentTypeDefinition,
  GeneratedDocumentItem,
} from '../../../types/documents';
import { ModuleSectionCard } from '../ui/SchoolUiPrimitives';
import { formatDocDateTime, LANGUAGE_LABELS, RequestStatusBadge } from './DocumentsShared';

interface DocumentRequestsTabProps {
  catalog: DocumentTypeDefinition[];
  onPreparedDocument: (doc: GeneratedDocumentItem) => void;
  onRefreshOverview: () => Promise<void>;
}

export function DocumentRequestsTab({
  catalog,
  onPreparedDocument,
  onRefreshOverview,
}: DocumentRequestsTabProps) {
  const [requests, setRequests] = useState<DocumentRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<DocumentRequestStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await documentsApi.listRequests({
        status: statusFilter,
        search: search || undefined,
      });
      setRequests(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les demandes.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleMarkInPrep = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await documentsApi.updateRequestStatus(id, { status: 'en_preparation' });
      await loadRequests();
      await onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePrepare = async (req: DocumentRequestItem) => {
    setBusyId(req.id);
    setError(null);
    try {
      const created = await documentsApi.prepareFromRequest(req.id, {
        submitForValidation: true,
      });
      await loadRequests();
      await onRefreshOverview();
      onPreparedDocument(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Préparation impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectingId || rejectReason.trim().length < 3) return;
    setBusyId(rejectingId);
    setError(null);
    try {
      await documentsApi.updateRequestStatus(rejectingId, {
        status: 'rejete',
        rejectionReason: rejectReason.trim(),
      });
      setRejectingId(null);
      setRejectReason('');
      await loadRequests();
      await onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refus impossible.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <ModuleSectionCard
        title="Demandes de documents (Portails Parents & Enseignants)"
        subtitle="Suivez les demandes d’attestations ou relevés, préparez le document en 1 clic à partir des données réelles et soumettez à validation."
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Code demande, demandeur, élève..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Toutes'],
                ['en_attente', 'En attente'],
                ['en_preparation', 'En préparation'],
                ['pret', 'Prêtes'],
                ['rejete', 'Refusées'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  statusFilter === val
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {rejectingId && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 space-y-2">
            <p className="text-xs font-semibold text-red-900">
              Motif du refus de la demande (notifié au demandeur)
            </p>
            <textarea
              rows={2}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ex. : Merci de préciser la période ou de régulariser le dossier..."
              className="w-full px-3 py-2 text-xs bg-white border border-red-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejectingId(null);
                  setRejectReason('');
                }}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={rejectReason.trim().length < 3 || busyId === rejectingId}
                onClick={() => void handleReject()}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer disabled:opacity-50"
              >
                Confirmer le refus
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <p className="text-xs text-slate-500 py-8 text-center">Chargement des demandes...</p>
        ) : requests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-1">
            <Inbox className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-xs font-medium text-slate-600">
              Aucune demande enregistrée pour ce filtre.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {requests.map((req) => {
              const typeLabel =
                catalog.find((c) => c.code === req.document_type)?.label || req.document_type;
              const beneficiary = req.student_first_name
                ? `${req.student_first_name} ${req.student_last_name} (${req.student_code})`
                : req.teacher_first_name
                ? `${req.teacher_first_name} ${req.teacher_last_name}`
                : 'Établissement';

              return (
                <div
                  key={req.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-800">
                        {req.request_code}
                      </span>
                      <RequestStatusBadge status={req.status} />
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {LANGUAGE_LABELS[req.preferred_language]}
                      </span>
                      {req.linked_document_reference && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                          <CheckCircle2 className="w-3 h-3" />
                          {req.linked_document_reference}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-900">
                      {typeLabel} — <span className="text-[#2563EB]">{beneficiary}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Demandé par <strong>{req.requester_name}</strong> ({req.requester_role}) le{' '}
                      {formatDocDateTime(req.created_at)}
                      {req.reason ? ` · Motif : « ${req.reason} »` : ''}
                    </p>
                    {req.rejection_reason && (
                      <p className="text-[11px] text-red-700">Refus : {req.rejection_reason}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {req.status === 'en_attente' && (
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleMarkInPrep(req.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>En préparation</span>
                      </button>
                    )}
                    {(req.status === 'en_attente' || req.status === 'en_preparation') && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handlePrepare(req)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                        >
                          <FilePlus2 className="w-3.5 h-3.5" />
                          <span>Préparer le document</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => {
                            setRejectingId(req.id);
                            setRejectReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Refuser</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ModuleSectionCard>
    </div>
  );
}
