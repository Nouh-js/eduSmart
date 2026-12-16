import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FilePlus2,
  LifeBuoy,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  Star,
  X,
} from 'lucide-react';
import {
  downloadSupportAttachment,
  fileToSupportAttachment,
  schoolSupportApi,
} from '../../../services/supportApi';
import type {
  SchoolTicketDetailResponse,
  SupportAttachmentInput,
  SupportCategoryOption,
  SupportPriority,
  SupportStatus,
  SupportTicketItem,
} from '../../../types/support';
import { formatDateShort } from '../../backoffice/BackofficeHelpers';
import { HelpCenterPanel, type TicketDraftPayload } from '../../shared/HelpCenterPanel';

const STATUS_LABELS: Record<SupportStatus, string> = {
  nouveau: 'Nouveau',
  en_cours: 'En cours',
  en_attente_client: 'En attente client',
  resolu: 'Résolu',
  ferme: 'Fermé',
};

const STATUS_STYLES: Record<SupportStatus, string> = {
  nouveau: 'bg-blue-50 text-blue-700 border-blue-200',
  en_cours: 'bg-amber-50 text-amber-800 border-amber-200',
  en_attente_client: 'bg-purple-50 text-purple-700 border-purple-200',
  resolu: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ferme: 'bg-slate-100 text-slate-700 border-slate-200',
};

const PRIORITY_LABELS: Record<SupportPriority, string> = {
  faible: 'Faible',
  normale: 'Normale',
  haute: 'Haute',
  critique: 'Critique',
};

const PRIORITY_STYLES: Record<SupportPriority, string> = {
  faible: 'bg-slate-100 text-slate-700 border-slate-200',
  normale: 'bg-blue-50 text-blue-700 border-blue-200',
  haute: 'bg-amber-50 text-amber-800 border-amber-200',
  critique: 'bg-red-50 text-red-700 border-red-200',
};

interface SchoolSupportHubProps {
  initialSubTab?: string;
}

export function SchoolSupportHub({ initialSubTab }: SchoolSupportHubProps) {
  const [activeTab, setActiveTab] = useState<'tickets' | 'help' | 'ai'>(
    initialSubTab === 'help' ? 'help' : initialSubTab === 'ai' ? 'ai' : 'tickets'
  );

  const [kpis, setKpis] = useState({ total: 0, open: 0, inProgress: 0, resolved: 0, closed: 0 });
  const [categories, setCategories] = useState<SupportCategoryOption[]>([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [selectedDetail, setSelectedDetail] = useState<SchoolTicketDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [replyBody, setReplyBody] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<SupportAttachmentInput[]>([]);
  const [replySubmitting, setReplySubmitting] = useState(false);

  const [reopenReason, setReopenReason] = useState('');
  const [showReopenBox, setShowReopenBox] = useState(false);
  const [ratingValue, setRatingValue] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Modale de création
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newCategory, setNewCategory] = useState('connexion');
  const [newPriority, setNewPriority] = useState<SupportPriority>('normale');
  const [newDescription, setNewDescription] = useState('');
  const [newAttachments, setNewAttachments] = useState<SupportAttachmentInput[]>([]);
  const [newAiAssisted, setNewAiAssisted] = useState(false);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSubTab === 'help') setActiveTab('help');
    else if (initialSubTab === 'ai') setActiveTab('ai');
    else if (initialSubTab === 'tickets') setActiveTab('tickets');
  }, [initialSubTab]);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await schoolSupportApi.listTickets({
        status: statusFilter,
        priority: priorityFilter,
        category: categoryFilter,
        search: search.trim() || undefined,
      });
      setKpis(res.kpis);
      setCategories(res.categories);
      setTickets(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger vos tickets support.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, categoryFilter, search]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const openTicketDetail = async (id: string) => {
    setDetailLoading(true);
    setActionNotice(null);
    setShowReopenBox(false);
    try {
      const detail = await schoolSupportApi.getTicketDetail(id);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ticket introuvable.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAttachmentSelect = async (
    files: FileList | null,
    current: SupportAttachmentInput[],
    setter: (next: SupportAttachmentInput[]) => void,
    onErr: (msg: string | null) => void
  ) => {
    if (!files || files.length === 0) return;
    onErr(null);
    const next = [...current];
    for (const file of Array.from(files)) {
      if (next.length >= 3) {
        onErr('Maximum 3 pièces jointes par envoi.');
        break;
      }
      try {
        const parsed = await fileToSupportAttachment(file);
        next.push(parsed);
      } catch (err) {
        onErr(err instanceof Error ? err.message : 'Fichier invalide.');
        break;
      }
    }
    setter(next);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreateSubmitting(true);
    try {
      const created = await schoolSupportApi.createTicket({
        subject: newSubject,
        category: newCategory,
        priority: newPriority,
        description: newDescription,
        attachments: newAttachments,
        aiAssisted: newAiAssisted,
      });
      setShowCreateModal(false);
      setNewSubject('');
      setNewDescription('');
      setNewAttachments([]);
      setNewAiAssisted(false);
      setActiveTab('tickets');
      setSelectedDetail(created);
      await loadTickets();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setReplySubmitting(true);
    setError(null);
    try {
      const updated = await schoolSupportApi.replyTicket(selectedDetail.ticket.id, {
        body: replyBody,
        attachments: replyAttachments,
      });
      setSelectedDetail(updated);
      setReplyBody('');
      setReplyAttachments([]);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setReplySubmitting(false);
    }
  };

  const handleConfirmResolution = async () => {
    if (!selectedDetail) return;
    setActionBusy(true);
    setError(null);
    try {
      const updated = await schoolSupportApi.confirmResolution(selectedDetail.ticket.id);
      setSelectedDetail(updated);
      setActionNotice('Résolution confirmée. Vous pouvez évaluer la qualité de l’assistance.');
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReopen = async () => {
    if (!selectedDetail) return;
    setActionBusy(true);
    setError(null);
    try {
      const updated = await schoolSupportApi.reopenTicket(
        selectedDetail.ticket.id,
        reopenReason.trim() || undefined
      );
      setSelectedDetail(updated);
      setShowReopenBox(false);
      setReopenReason('');
      setActionNotice('Demande rouverte et transmise à notre équipe support.');
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Réouverture impossible.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setActionBusy(true);
    setError(null);
    try {
      const updated = await schoolSupportApi.rateTicket(selectedDetail.ticket.id, {
        rating: ratingValue,
        comment: ratingComment.trim() || undefined,
      });
      setSelectedDetail(updated);
      setActionNotice('Merci pour votre évaluation !');
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement de l’évaluation impossible.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleUseDraft = (draft: TicketDraftPayload) => {
    setNewSubject(draft.subject);
    setNewCategory(draft.category || 'autre');
    setNewPriority(draft.priority || 'normale');
    setNewDescription(draft.description);
    setNewAiAssisted(true);
    setShowCreateModal(true);
  };

  return (
    <div className="space-y-5">
      {/* En-tête */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <LifeBuoy className="w-5 h-5 text-[#2563EB]" />
            <h2 className="text-lg font-display font-bold text-slate-900">Aide & Support SaaS</h2>
          </div>
          <p className="text-xs text-slate-600">
            Consultez le centre d’aide, interrogez EduSupport AI ou ouvrez un ticket d’assistance
            suivi par l’équipe EduSmart AI.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setNewAiAssisted(false);
            setShowCreateModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer shrink-0"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>Nouvelle demande</span>
        </button>
      </div>

      {/* Sous-navigation interne */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        {[
          { id: 'tickets', label: `Mes tickets (${kpis.total})` },
          { id: 'help', label: 'Centre d’aide & Guides' },
          { id: 'ai', label: 'EduSupport AI' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id as 'tickets' | 'help' | 'ai');
              if (tab.id !== 'tickets') setSelectedDetail(null);
            }}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'tickets' && !selectedDetail && (
        <div className="space-y-4">
          {/* 4 KPI */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Tickets ouverts', value: kpis.open, sub: 'Nouveaux & en attente' },
              { label: 'Tickets en cours', value: kpis.inProgress, sub: 'Traitement support' },
              { label: 'Tickets résolus', value: kpis.resolved, sub: 'À confirmer' },
              { label: 'Tickets fermés', value: kpis.closed, sub: 'Clôturés' },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-1"
              >
                <p className="text-xs text-slate-500">{kpi.label}</p>
                <p className="text-2xl font-display font-bold text-slate-900 tabular-nums">
                  {kpi.value}
                </p>
                <p className="text-[11px] text-slate-500">{kpi.sub}</p>
              </div>
            ))}
          </div>

          {/* Filtres & Tableau */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher par référence EDU-SUP-... ou sujet..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="all">Tous statuts</option>
                {Object.entries(STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="all">Toutes priorités</option>
                {Object.entries(PRIORITY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="all">Toutes catégories</option>
                {categories.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Chargement de vos demandes...
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-xs font-medium text-slate-700">
                  Aucune demande d’assistance enregistrée.
                </p>
                <p className="text-xs text-slate-500">
                  Consultez d’abord le centre d’aide ou cliquez sur « Nouvelle demande ».
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-3 px-4">Référence</th>
                      <th className="py-3 px-4">Sujet & Catégorie</th>
                      <th className="py-3 px-4">Priorité</th>
                      <th className="py-3 px-4">Statut</th>
                      <th className="py-3 px-4">Dernière activité</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {tickets.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                          {t.ticket_number}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{t.subject}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {t.category_label} • {t.public_messages_count ?? 1} message(s)
                            {t.satisfaction_rating ? ` • Note ${t.satisfaction_rating}/5` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                              PRIORITY_STYLES[t.priority]
                            }`}
                          >
                            {PRIORITY_LABELS[t.priority]}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                              STATUS_STYLES[t.status]
                            }`}
                          >
                            {STATUS_LABELS[t.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap tabular-nums">
                          {formatDateShort(t.last_activity_at)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void openTicketDetail(t.id)}
                            className="px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                          >
                            Ouvrir
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'tickets' && selectedDetail && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Retour aux tickets</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {selectedDetail.ticket.status === 'resolu' && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleConfirmResolution()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Confirmer la résolution</span>
                </button>
              )}

              {(selectedDetail.ticket.status === 'resolu' ||
                selectedDetail.ticket.status === 'ferme') && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setShowReopenBox((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Rouvrir le ticket</span>
                </button>
              )}
            </div>
          </div>

          {actionNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {actionNotice}
            </div>
          )}

          {showReopenBox && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-amber-950">Motif de réouverture (optionnel)</p>
              <input
                type="text"
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Précisez ce qui reste bloquant..."
                className="w-full px-3 py-2 text-xs bg-white border border-amber-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReopenBox(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleReopen()}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-amber-700 rounded-lg cursor-pointer"
                >
                  Confirmer la réouverture
                </button>
              </div>
            </div>
          )}

          {detailLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Chargement du ticket...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Fil d'échanges */}
              <div className="lg:col-span-8 space-y-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-700">
                      {selectedDetail.ticket.ticket_number}
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                          PRIORITY_STYLES[selectedDetail.ticket.priority]
                        }`}
                      >
                        Priorité : {PRIORITY_LABELS[selectedDetail.ticket.priority]}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                          STATUS_STYLES[selectedDetail.ticket.status]
                        }`}
                      >
                        {STATUS_LABELS[selectedDetail.ticket.status]}
                      </span>
                    </div>
                  </div>
                  <h3 className="text-base font-display font-bold text-slate-900">
                    {selectedDetail.ticket.subject}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Catégorie : {selectedDetail.ticket.category_label} • Créé le{' '}
                    {formatDateShort(selectedDetail.ticket.created_at)} par{' '}
                    {selectedDetail.ticket.created_by_name}
                  </p>
                </div>

                {/* Messages */}
                <div className="space-y-3">
                  {selectedDetail.messages.map((msg) => {
                    const isSupport = msg.author_scope === 'support';
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-xl border p-4 space-y-2.5 ${
                          isSupport
                            ? 'border-blue-200 bg-blue-50/40'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">
                            {msg.author_name}{' '}
                            <span className="text-[11px] font-normal text-slate-500">
                              ({isSupport ? 'Support EduSmart AI' : 'Votre établissement'})
                            </span>
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {formatDateShort(msg.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                          {msg.body}
                        </p>
                        {msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {msg.attachments.map((att) => (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() =>
                                  void downloadSupportAttachment(
                                    `/api/school/app/support/attachments/${att.id}`,
                                    att.file_name,
                                    'school'
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-[#2563EB] cursor-pointer"
                              >
                                <Download className="w-3 h-3 text-[#2563EB]" />
                                <span>{att.file_name}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Évaluation satisfaction si résolu/fermé */}
                {(selectedDetail.ticket.status === 'resolu' ||
                  selectedDetail.ticket.status === 'ferme') && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Évaluation de l’assistance
                    </h4>
                    {selectedDetail.ticket.satisfaction_rating ? (
                      <div className="space-y-1 text-xs text-slate-700">
                        <div className="flex items-center gap-1 text-amber-500">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-4 h-4 ${
                                n <= (selectedDetail.ticket.satisfaction_rating || 0)
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'text-slate-300'
                              }`}
                            />
                          ))}
                          <span className="ml-1 font-semibold text-slate-900">
                            {selectedDetail.ticket.satisfaction_rating}/5
                          </span>
                        </div>
                        {selectedDetail.ticket.satisfaction_comment && (
                          <p className="text-xs text-slate-600">
                            « {selectedDetail.ticket.satisfaction_comment} »
                          </p>
                        )}
                      </div>
                    ) : (
                      <form onSubmit={(e) => void handleSubmitRating(e)} className="space-y-2.5">
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setRatingValue(n)}
                              className="p-1 cursor-pointer"
                              aria-label={`Note ${n} sur 5`}
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  n <= ratingValue
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                          <span className="text-xs text-slate-600 ml-2">{ratingValue}/5</span>
                        </div>
                        <input
                          type="text"
                          value={ratingComment}
                          onChange={(e) => setRatingComment(e.target.value)}
                          placeholder="Votre retour sur la prise en charge (optionnel)..."
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                        <button
                          type="submit"
                          disabled={actionBusy}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#2563EB] rounded-lg cursor-pointer"
                        >
                          Envoyer mon avis
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* Formulaire de réponse */}
                {selectedDetail.ticket.status !== 'ferme' && (
                  <form
                    onSubmit={(e) => void handleReply(e)}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                  >
                    <label className="block text-xs font-semibold text-slate-800">
                      Répondre au support
                    </label>
                    <textarea
                      rows={3}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Ajoutez des précisions, captures d'écran ou informations complémentaires..."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#2563EB]"
                    />
                    {replyAttachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {replyAttachments.map((att, idx) => (
                          <span
                            key={`${att.fileName}_${idx}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-slate-100 rounded-lg text-slate-700"
                          >
                            <span>{att.fileName}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setReplyAttachments((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-slate-500 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Joindre un fichier (max 3 Mo)</span>
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.xlsx"
                          className="hidden"
                          onChange={(e) =>
                            void handleAttachmentSelect(
                              e.target.files,
                              replyAttachments,
                              setReplyAttachments,
                              setError
                            )
                          }
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={
                          replySubmitting ||
                          (replyBody.trim().length < 2 && replyAttachments.length === 0)
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{replySubmitting ? 'Envoi...' : 'Envoyer la réponse'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Panneau latéral : Suivi & Journal public */}
              <div className="lg:col-span-4 space-y-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
                  <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#2563EB]" />
                    <span>Suivi du traitement</span>
                  </h4>
                  <div className="space-y-1.5 text-slate-600">
                    <p>
                      Responsable support :{' '}
                      <span className="font-medium text-slate-900">
                        {selectedDetail.ticket.assigned_agent_name || 'En cours d’affectation'}
                      </span>
                    </p>
                    <p>
                      Objectif indicatif 1ère réponse :{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {selectedDetail.sla.firstResponseHours} h
                      </span>
                    </p>
                    <p>
                      Objectif indicatif résolution :{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {selectedDetail.sla.resolutionHours} h
                      </span>
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-2">
                    {selectedDetail.sla.disclaimer}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-900">Historique du dossier</h4>
                  <div className="space-y-2.5">
                    {selectedDetail.activities.map((act) => (
                      <div key={act.id} className="text-xs border-l-2 border-slate-200 pl-3 py-0.5">
                        <p className="text-slate-800">{act.details}</p>
                        <p className="text-[11px] text-slate-500">
                          {act.actor_name} • {formatDateShort(act.created_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'help' && (
        <HelpCenterPanel audience="school_admin" onUseTicketDraft={handleUseDraft} />
      )}

      {activeTab === 'ai' && (
        <HelpCenterPanel
          audience="school_admin"
          initialSection="ai"
          onUseTicketDraft={handleUseDraft}
        />
      )}

      {/* Modale de création de demande */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Nouvelle demande d’assistance
                </h3>
                <p className="text-xs text-slate-500">
                  Transmise directement à l’équipe support EduSmart AI.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {createError}
              </div>
            )}

            <form onSubmit={(e) => void handleCreateTicket(e)} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Sujet de la demande</label>
                <input
                  type="text"
                  required
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="Ex. : Erreur lors de l'importation Excel des élèves"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Catégorie</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {(categories.length > 0
                      ? categories
                      : [{ code: 'autre', label: 'Autre problème' }]
                    ).map((cat) => (
                      <option key={cat.code} value={cat.code}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Priorité</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as SupportPriority)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="faible">Faible</option>
                    <option value="normale">Normale</option>
                    <option value="haute">Haute</option>
                    <option value="critique">Critique (blocage total)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Description détaillée</label>
                <textarea
                  rows={4}
                  required
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Décrivez le contexte, la page concernée et les étapes pour reproduire le problème..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="space-y-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Ajouter des pièces jointes (PDF, images, CSV/XLSX, max 3 Mo)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.xlsx"
                    className="hidden"
                    onChange={(e) =>
                      void handleAttachmentSelect(
                        e.target.files,
                        newAttachments,
                        setNewAttachments,
                        setCreateError
                      )
                    }
                  />
                </label>
                {newAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {newAttachments.map((att, idx) => (
                      <span
                        key={`${att.fileName}_${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-slate-100 rounded-lg text-slate-700"
                      >
                        <span>{att.fileName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setNewAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-500 hover:text-red-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {createSubmitting ? 'Envoi...' : 'Envoyer la demande'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
