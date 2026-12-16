import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Clock,
  Download,
  FilePlus2,
  LifeBuoy,
  Lock,
  Paperclip,
  Plus,
  Search,
  Send,
  Shield,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  adminSupportApi,
  downloadSupportAttachment,
  fileToSupportAttachment,
} from '../../services/supportApi';
import type {
  AdminTicketDetailResponse,
  AdminTicketListResponse,
  KnowledgeArticleItem,
  KnowledgeAudience,
  KnowledgeStatus,
  SupportAnalyticsResponse,
  SupportAttachmentInput,
  SupportCategoryOption,
  SupportGuideItem,
  SupportOperatorOption,
  SupportPriority,
  SupportSlaRow,
  SupportStatus,
  SupportTicketItem,
} from '../../types/support';
import { formatDateShort } from './BackofficeHelpers';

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

const AUDIENCE_LABELS: Record<KnowledgeAudience, string> = {
  all: 'Tous publics',
  school_admin: 'Direction & Administration',
  teacher: 'Enseignants',
  parent: 'Parents',
};

interface BackofficeSupportViewProps {
  operatorRole: 'super_admin' | 'agent_support';
}

export function BackofficeSupportView({ operatorRole }: BackofficeSupportViewProps) {
  const isSuperAdmin = operatorRole === 'super_admin';

  const [subTab, setSubTab] = useState<'tickets' | 'analytics' | 'kb' | 'team'>('tickets');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Queue state
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [schools, setSchools] = useState<AdminTicketListResponse['schools']>([]);
  const [operators, setOperators] = useState<SupportOperatorOption[]>([]);
  const [categories, setCategories] = useState<SupportCategoryOption[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(true);

  const [schoolFilter, setSchoolFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  // Ticket detail state
  const [selectedDetail, setSelectedDetail] = useState<AdminTicketDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [replyBody, setReplyBody] = useState('');
  const [replyIsInternal, setReplyIsInternal] = useState(false);
  const [replyNextStatus, setReplyNextStatus] = useState<SupportStatus | ''>('');
  const [replyAttachments, setReplyAttachments] = useState<SupportAttachmentInput[]>([]);
  const [replySending, setReplySending] = useState(false);

  const [pendingPriority, setPendingPriority] = useState<SupportPriority>('normale');
  const [priorityReason, setPriorityReason] = useState('');
  const [updatingMeta, setUpdatingMeta] = useState(false);

  // Analytics state
  const [analytics, setAnalytics] = useState<SupportAnalyticsResponse | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  // KB & Guides state
  const [articles, setArticles] = useState<KnowledgeArticleItem[]>([]);
  const [guides, setGuides] = useState<SupportGuideItem[]>([]);
  const [kbLoading, setKbLoading] = useState(false);
  const [kbStatusFilter, setKbStatusFilter] = useState('all');
  const [kbSearch, setKbSearch] = useState('');

  const [articleModal, setArticleModal] = useState<{
    id?: string;
    title: string;
    category: string;
    audience: KnowledgeAudience;
    summary: string;
    content: string;
    tags: string;
    status: KnowledgeStatus;
  } | null>(null);

  const [guideModal, setGuideModal] = useState<{
    id?: string;
    title: string;
    category: string;
    audience: KnowledgeAudience;
    summary: string;
    steps: Array<{ title: string; detail: string }>;
    faqItems: Array<{ question: string; answer: string }>;
    status: KnowledgeStatus;
  } | null>(null);

  // Team & SLA state
  const [slaRows, setSlaRows] = useState<SupportSlaRow[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [savingSla, setSavingSla] = useState(false);

  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentEmail, setNewAgentEmail] = useState('');
  const [newAgentPassword, setNewAgentPassword] = useState('');
  const [newAgentSpecialties, setNewAgentSpecialties] = useState('');
  const [creatingAgent, setCreatingAgent] = useState(false);

  const loadTickets = useCallback(async () => {
    setLoadingTickets(true);
    setError(null);
    try {
      const res = await adminSupportApi.listTickets({
        schoolId: schoolFilter,
        status: statusFilter,
        priority: priorityFilter,
        category: categoryFilter,
        assignedAgentId: agentFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search: search.trim() || undefined,
      });
      setTickets(res.items);
      setSchools(res.schools);
      setOperators(res.operators);
      setCategories(res.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement des tickets.');
    } finally {
      setLoadingTickets(false);
    }
  }, [
    schoolFilter,
    statusFilter,
    priorityFilter,
    categoryFilter,
    agentFilter,
    dateFrom,
    dateTo,
    search,
  ]);

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    setError(null);
    try {
      const res = await adminSupportApi.getAnalytics();
      setAnalytics(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement statistiques.');
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  const loadKnowledgeBase = useCallback(async () => {
    setKbLoading(true);
    setError(null);
    try {
      const res = await adminSupportApi.listKnowledgeBase({
        status: kbStatusFilter,
        search: kbSearch.trim() || undefined,
      });
      setArticles(res.articles);
      setGuides(res.guides);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement base de connaissances.');
    } finally {
      setKbLoading(false);
    }
  }, [kbStatusFilter, kbSearch]);

  const loadTeamAndSla = useCallback(async () => {
    setTeamLoading(true);
    setError(null);
    try {
      const [slaRes, agentsRes] = await Promise.all([
        adminSupportApi.getSlaSettings(),
        adminSupportApi.listAgents(),
      ]);
      setSlaRows(slaRes.slaSettings);
      setOperators(agentsRes.operators);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement équipe & SLA.');
    } finally {
      setTeamLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (subTab === 'analytics') void loadAnalytics();
    else if (subTab === 'kb') void loadKnowledgeBase();
    else if (subTab === 'team') void loadTeamAndSla();
  }, [subTab, loadAnalytics, loadKnowledgeBase, loadTeamAndSla]);

  const openTicket = async (id: string) => {
    setDetailLoading(true);
    setError(null);
    setNotice(null);
    try {
      const detail = await adminSupportApi.getTicketDetail(id);
      setSelectedDetail(detail);
      setPendingPriority(detail.ticket.priority);
      setPriorityReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ticket introuvable.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAssign = async (assignedAgentId: string) => {
    if (!selectedDetail) return;
    setUpdatingMeta(true);
    setError(null);
    try {
      const detail = await adminSupportApi.assignTicket(
        selectedDetail.ticket.id,
        assignedAgentId === 'unassigned' ? null : assignedAgentId
      );
      setSelectedDetail(detail);
      setNotice('Responsable mis à jour.');
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Affectation impossible.');
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handleStatusChange = async (status: SupportStatus) => {
    if (!selectedDetail) return;
    setUpdatingMeta(true);
    setError(null);
    try {
      const detail = await adminSupportApi.updateTicket(selectedDetail.ticket.id, { status });
      setSelectedDetail(detail);
      setNotice(`Statut passé à « ${STATUS_LABELS[status]} ».`);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Changement de statut impossible.');
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handlePriorityUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setUpdatingMeta(true);
    setError(null);
    try {
      const detail = await adminSupportApi.updateTicket(selectedDetail.ticket.id, {
        priority: pendingPriority,
        priorityReason,
      });
      setSelectedDetail(detail);
      setPriorityReason('');
      setNotice(`Priorité mise à jour (${PRIORITY_LABELS[pendingPriority]}).`);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification de priorité impossible.');
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handleSendReplyOrNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setReplySending(true);
    setError(null);
    try {
      const detail = await adminSupportApi.replyOrNote(selectedDetail.ticket.id, {
        body: replyBody,
        isInternalNote: replyIsInternal,
        nextStatus: !replyIsInternal && replyNextStatus ? replyNextStatus : undefined,
        attachments: replyAttachments,
      });
      setSelectedDetail(detail);
      setReplyBody('');
      setReplyAttachments([]);
      setReplyNextStatus('');
      setNotice(
        replyIsInternal
          ? 'Note interne enregistrée (confidentielle, invisible côté école).'
          : 'Réponse transmise à l’établissement.'
      );
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setReplySending(false);
    }
  };

  const handleSelectReplyFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const next = [...replyAttachments];
    for (const f of Array.from(files)) {
      if (next.length >= 3) {
        setError('Maximum 3 pièces jointes par message.');
        break;
      }
      try {
        next.push(await fileToSupportAttachment(f));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Fichier invalide.');
        break;
      }
    }
    setReplyAttachments(next);
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!articleModal) return;
    setError(null);
    try {
      await adminSupportApi.upsertArticle({
        id: articleModal.id,
        title: articleModal.title,
        category: articleModal.category,
        audience: articleModal.audience,
        summary: articleModal.summary,
        content: articleModal.content,
        tags: articleModal.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        status: articleModal.status,
      });
      setArticleModal(null);
      setNotice('Article enregistré dans la base de connaissances.');
      await loadKnowledgeBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur enregistrement article.');
    }
  };

  const handleSaveGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guideModal) return;
    setError(null);
    try {
      await adminSupportApi.upsertGuide({
        id: guideModal.id,
        title: guideModal.title,
        category: guideModal.category,
        audience: guideModal.audience,
        summary: guideModal.summary,
        steps: guideModal.steps,
        faqItems: guideModal.faqItems,
        status: guideModal.status,
      });
      setGuideModal(null);
      setNotice('Guide d’utilisation enregistré.');
      await loadKnowledgeBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur enregistrement guide.');
    }
  };

  const handleSaveSla = async () => {
    setSavingSla(true);
    setError(null);
    try {
      const res = await adminSupportApi.updateSlaSettings(
        slaRows.map((row) => ({
          priority: row.priority,
          firstResponseTargetHours: row.first_response_target_hours,
          resolutionTargetHours: row.resolution_target_hours,
          escalationEnabled: Boolean(row.escalation_enabled),
          slaDisclaimer: row.sla_disclaimer,
        }))
      );
      setSlaRows(res.slaSettings);
      setNotice('Objectifs indicatifs SLA enregistrés.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur sauvegarde SLA.');
    } finally {
      setSavingSla(false);
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingAgent(true);
    setError(null);
    try {
      await adminSupportApi.createAgent({
        fullName: newAgentName,
        email: newAgentEmail,
        password: newAgentPassword,
        specialty: newAgentSpecialties.trim() || undefined,
      });
      setNewAgentName('');
      setNewAgentEmail('');
      setNewAgentPassword('');
      setNewAgentSpecialties('');
      setNotice('Agent Support créé.');
      await loadTeamAndSla();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création agent impossible.');
    } finally {
      setCreatingAgent(false);
    }
  };

  const handleToggleAgent = async (id: string, currentStatus: string) => {
    setError(null);
    try {
      await adminSupportApi.updateAgentStatus(
        id,
        currentStatus === 'active' ? 'inactive' : 'active'
      );
      await loadTeamAndSla();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Navigation interne du module Support client */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'tickets', label: 'File des tickets', icon: LifeBuoy },
            { id: 'analytics', label: 'Statistiques & Satisfaction', icon: BarChart3 },
            { id: 'kb', label: 'Base de connaissances & Guides', icon: BookOpen },
            { id: 'team', label: 'Équipe Support & SLA', icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSubTab(tab.id as typeof subTab);
                  if (tab.id !== 'tickets') setSelectedDetail(null);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      {/* 1. FILE DES TICKETS */}
      {subTab === 'tickets' && !selectedDetail && (
        <div className="space-y-4">
          {/* Barre de filtres multi-critères */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher référence EDU-SUP-..., établissement, sujet..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <select
              value={schoolFilter}
              onChange={(e) => setSchoolFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="all">Tous les établissements</option>
              {schools.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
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
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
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
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="all">Toutes catégories</option>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="all">Tous responsables</option>
              <option value="unassigned">Non affectés</option>
              {operators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.fullName}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Date début"
                className="flex-1 px-2 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Date fin"
                className="flex-1 px-2 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
              />
            </div>
          </div>

          {/* Tableau des tickets */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {loadingTickets ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Chargement de la file de support...
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Aucun ticket ne correspond aux filtres sélectionnés.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-3 px-4">Référence</th>
                      <th className="py-3 px-4">Établissement</th>
                      <th className="py-3 px-4">Sujet & Catégorie</th>
                      <th className="py-3 px-4">Priorité</th>
                      <th className="py-3 px-4">Statut</th>
                      <th className="py-3 px-4">Responsable</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {tickets.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                          {t.ticket_number}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{t.school_name}</p>
                          <p className="text-[11px] text-slate-500">
                            {t.school_plan_code || 'standard'} • {t.created_by_name}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{t.subject}</p>
                          <p className="text-[11px] text-slate-500">
                            {t.category_label} • {t.public_messages_count ?? 1} msg
                            {(t.internal_notes_count ?? 0) > 0
                              ? ` • ${t.internal_notes_count} note(s) int.`
                              : ''}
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
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {t.assigned_agent_name || (
                            <span className="text-slate-400">Non affecté</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void openTicket(t.id)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                          >
                            Traiter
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

      {/* DÉTAIL TICKET OPÉRATEUR */}
      {subTab === 'tickets' && selectedDetail && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedDetail(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Retour à la file</span>
          </button>

          {detailLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Chargement du ticket...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 space-y-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-800">
                      {selectedDetail.ticket.ticket_number}
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                          PRIORITY_STYLES[selectedDetail.ticket.priority]
                        }`}
                      >
                        {PRIORITY_LABELS[selectedDetail.ticket.priority]}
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
                    {selectedDetail.ticket.category_label} • Créé par{' '}
                    {selectedDetail.ticket.created_by_name} (
                    {selectedDetail.ticket.created_by_email}) le{' '}
                    {formatDateShort(selectedDetail.ticket.created_at)}
                  </p>
                </div>

                {/* Conversation + Notes internes */}
                <div className="space-y-3">
                  {selectedDetail.messages.map((m) => {
                    const isInternal = Boolean(m.is_internal_note);
                    const isSupport = m.author_scope === 'support';
                    return (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-4 space-y-2 ${
                          isInternal
                            ? 'border-amber-300 bg-amber-50/70'
                            : isSupport
                            ? 'border-blue-200 bg-blue-50/40'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            {isInternal && <Lock className="w-3.5 h-3.5 text-amber-800" />}
                            <span className="font-semibold text-slate-900">{m.author_name}</span>
                            <span className="text-[11px] text-slate-500">
                              {isInternal
                                ? 'Note interne (invisible client)'
                                : isSupport
                                ? 'Réponse support'
                                : 'Client établissement'}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {formatDateShort(m.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                          {m.body}
                        </p>
                        {m.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {m.attachments.map((att) => (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() =>
                                  void downloadSupportAttachment(
                                    `/api/admin/support/attachments/${att.id}`,
                                    att.file_name,
                                    'admin'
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

                {/* Compositeur réponse / note interne */}
                <form
                  onSubmit={(e) => void handleSendReplyOrNote(e)}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => setReplyIsInternal(false)}
                        className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                          !replyIsInternal ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        Réponse client
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyIsInternal(true)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                          replyIsInternal
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        <Lock className="w-3 h-3" />
                        <span>Note interne confidentielle</span>
                      </button>
                    </div>

                    {!replyIsInternal && (
                      <select
                        value={replyNextStatus}
                        onChange={(e) => setReplyNextStatus(e.target.value as SupportStatus | '')}
                        className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      >
                        <option value="">Statut automatique (En attente client / En cours)</option>
                        <option value="en_cours">Laisser En cours</option>
                        <option value="en_attente_client">Passer en Attente client</option>
                        <option value="resolu">Marquer Résolu</option>
                      </select>
                    )}
                  </div>

                  <textarea
                    rows={3}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={
                      replyIsInternal
                        ? 'Note interne destinée uniquement à l’équipe support (jamais visible par l’école)...'
                        : 'Rédigez votre réponse claire et vérifiée pour l’établissement...'
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#2563EB]"
                  />

                  {replyAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {replyAttachments.map((att, idx) => (
                        <span
                          key={`${att.fileName}_${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-slate-100 rounded-lg"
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
                      <span>Pièce jointe (max 3 Mo)</span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.xlsx"
                        className="hidden"
                        onChange={(e) => void handleSelectReplyFiles(e.target.files)}
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={
                        replySending ||
                        (replyBody.trim().length < 2 && replyAttachments.length === 0)
                      }
                      className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-lg cursor-pointer disabled:opacity-50 ${
                        replyIsInternal
                          ? 'bg-amber-700 hover:bg-amber-800'
                          : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                      }`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {replySending
                          ? 'Envoi...'
                          : replyIsInternal
                          ? 'Enregistrer la note interne'
                          : 'Envoyer la réponse'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Panneau opérateur : Contexte école, Affectation, Priorité, Statut, Historique */}
              <div className="lg:col-span-4 space-y-4 text-xs">
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                  <h4 className="font-semibold text-slate-900">Établissement & Abonnement</h4>
                  <p className="font-medium text-slate-900">{selectedDetail.ticket.school_name}</p>
                  <p className="text-slate-600">
                    Formule : <strong className="uppercase">{selectedDetail.ticket.school_plan_code}</strong> •
                    Statut école : <strong>{selectedDetail.ticket.school_status}</strong>
                  </p>
                  {selectedDetail.ticket.subscription_status && (
                    <p className="text-slate-600">
                      Contrat : {selectedDetail.ticket.subscription_status} (échéance{' '}
                      {selectedDetail.ticket.subscription_expiration_date
                        ? formatDateShort(selectedDetail.ticket.subscription_expiration_date)
                        : '—'}
                      )
                    </p>
                  )}
                  <p className="text-[11px] font-mono text-slate-400">
                    {selectedDetail.ticket.tenant_id}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-[#2563EB]" />
                    <span>Affectation & Statut</span>
                  </h4>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      Responsable assigné
                    </label>
                    <select
                      disabled={updatingMeta}
                      value={selectedDetail.ticket.assigned_agent_id || 'unassigned'}
                      onChange={(e) => void handleAssign(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50"
                    >
                      <option value="unassigned">Non affecté</option>
                      {operators.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.fullName} ({op.role === 'super_admin' ? 'Super Admin' : 'Agent'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Statut du ticket</label>
                    <select
                      disabled={updatingMeta}
                      value={selectedDetail.ticket.status}
                      onChange={(e) => void handleStatusChange(e.target.value as SupportStatus)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50"
                    >
                      {Object.entries(STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <form
                  onSubmit={(e) => void handlePriorityUpdate(e)}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
                >
                  <h4 className="font-semibold text-slate-900">Modifier la priorité (justifié)</h4>
                  <select
                    value={pendingPriority}
                    onChange={(e) => setPendingPriority(e.target.value as SupportPriority)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50"
                  >
                    {Object.entries(PRIORITY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={priorityReason}
                    onChange={(e) => setPriorityReason(e.target.value)}
                    placeholder="Motif obligatoire de réévaluation..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={updatingMeta || priorityReason.trim().length < 4}
                    className="w-full py-2 font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    Appliquer la priorité
                  </button>
                </form>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                  <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#2563EB]" />
                    <span>Cibles SLA indicatives</span>
                  </h4>
                  <p className="text-slate-600">
                    1ère réponse : <strong>{selectedDetail.sla.firstResponseHours} h</strong> •
                    Résolution : <strong>{selectedDetail.sla.resolutionHours} h</strong>
                  </p>
                  <p className="text-[11px] text-slate-500">{selectedDetail.sla.disclaimer}</p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 max-h-72 overflow-y-auto">
                  <h4 className="font-semibold text-slate-900">Journal & Affectations</h4>
                  {selectedDetail.activities.map((act) => (
                    <div key={act.id} className="border-l-2 border-slate-200 pl-2.5 py-0.5">
                      <p className="text-slate-800">{act.details}</p>
                      <p className="text-[11px] text-slate-500">
                        {act.actor_name} • {formatDateShort(act.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. STATISTIQUES & SATISFACTION */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          {loadingAnalytics || !analytics ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Calcul des statistiques réelles du support...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Total tickets', value: analytics.kpis.totalTickets },
                  { label: 'Tickets ouverts', value: analytics.kpis.openTickets },
                  { label: 'Critiques actifs', value: analytics.kpis.criticalOpenTickets },
                  {
                    label: '1ère réponse moy.',
                    value:
                      analytics.kpis.avgFirstResponseHours !== null
                        ? `${analytics.kpis.avgFirstResponseHours} h`
                        : '—',
                  },
                  {
                    label: 'Résolution moy.',
                    value:
                      analytics.kpis.avgResolutionHours !== null
                        ? `${analytics.kpis.avgResolutionHours} h`
                        : '—',
                  },
                  {
                    label: 'Satisfaction moy.',
                    value:
                      analytics.kpis.avgSatisfaction !== null
                        ? `${analytics.kpis.avgSatisfaction}/5 (${analytics.kpis.ratingsCount})`
                        : '—',
                  },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-[11px] text-slate-500">{k.label}</p>
                    <p className="text-xl font-display font-bold text-slate-900 tabular-nums mt-1">
                      {k.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-display font-bold text-slate-900">
                    Répartition par catégorie
                  </h3>
                  {analytics.byCategory.length === 0 ? (
                    <p className="text-xs text-slate-500">Aucune donnée disponible.</p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {analytics.byCategory.map((c) => {
                        const pct = analytics.kpis.totalTickets
                          ? Math.round((c.count / analytics.kpis.totalTickets) * 100)
                          : 0;
                        return (
                          <div key={c.category} className="space-y-1">
                            <div className="flex justify-between">
                              <span className="text-slate-700">{c.label}</span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                                {c.count} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-[#2563EB] rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-display font-bold text-slate-900">
                    Charge par agent / responsable
                  </h3>
                  {analytics.agentWorkload.length === 0 ? (
                    <p className="text-xs text-slate-500">Aucun ticket affecté pour le moment.</p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                          <th className="py-2">Responsable</th>
                          <th className="py-2 text-right">Actifs</th>
                          <th className="py-2 text-right">Résolus</th>
                          <th className="py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.agentWorkload.map((row) => (
                          <tr key={row.agent_name}>
                            <td className="py-2 font-medium text-slate-800">{row.agent_name}</td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {row.active_tickets}
                            </td>
                            <td className="py-2 text-right font-mono tabular-nums text-emerald-700">
                              {row.resolved_tickets}
                            </td>
                            <td className="py-2 text-right font-mono font-semibold tabular-nums">
                              {row.total_tickets}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Évaluations de satisfaction reçues
                </h3>
                {analytics.ratedTickets.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Aucune évaluation enregistrée par les établissements pour le moment.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {analytics.ratedTickets.map((r) => (
                      <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="font-medium text-slate-900">
                            {r.school_name} — <span className="font-mono">{r.ticket_number}</span>
                          </p>
                          <p className="text-slate-600">{r.subject}</p>
                          {r.comment && (
                            <p className="text-slate-700 italic mt-0.5">« {r.comment} »</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-amber-500 shrink-0">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-4 h-4 ${
                                n <= r.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                              }`}
                            />
                          ))}
                          <span className="ml-1 font-mono font-bold text-slate-900">
                            {r.rating}/5
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. BASE DE CONNAISSANCES & GUIDES */}
      {subTab === 'kb' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                value={kbSearch}
                onChange={(e) => setKbSearch(e.target.value)}
                placeholder="Rechercher un article ou guide..."
                className="px-3 py-1.5 border border-slate-200 rounded-lg bg-slate-50 w-56"
              />
              <select
                value={kbStatusFilter}
                onChange={(e) => setKbStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
              >
                <option value="all">Tous statuts</option>
                <option value="publie">Publiés</option>
                <option value="brouillon">Brouillons</option>
                <option value="archive">Archivés</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setArticleModal({
                    title: '',
                    category: categories[0]?.code || 'autre',
                    audience: 'all',
                    summary: '',
                    content: '',
                    tags: '',
                    status: 'publie',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvel article</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setGuideModal({
                    title: '',
                    category: categories[0]?.code || 'autre',
                    audience: 'all',
                    summary: '',
                    steps: [{ title: 'Étape 1', detail: '' }],
                    faqItems: [],
                    status: 'publie',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Nouveau guide</span>
              </button>
            </div>
          </div>

          {kbLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Chargement de la documentation...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Articles Base de connaissances ({articles.length})
                </h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {articles.map((art) => (
                    <div key={art.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-900">{art.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {art.category_label} • {AUDIENCE_LABELS[art.audience]} • Statut :{' '}
                          <strong>{art.status}</strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setArticleModal({
                            id: art.id,
                            title: art.title,
                            category: art.category,
                            audience: art.audience,
                            summary: art.summary,
                            content: art.content,
                            tags: art.tags.join(', '),
                            status: art.status,
                          })
                        }
                        className="px-2.5 py-1 text-xs font-medium text-[#2563EB] bg-blue-50 rounded-lg cursor-pointer shrink-0"
                      >
                        Modifier
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Guides d’utilisation structurés ({guides.length})
                </h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {guides.map((g) => (
                    <div key={g.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-900">{g.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {g.category_label} • {AUDIENCE_LABELS[g.audience]} • {g.steps.length} étapes •{' '}
                          <strong>{g.status}</strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setGuideModal({
                            id: g.id,
                            title: g.title,
                            category: g.category,
                            audience: g.audience,
                            summary: g.summary,
                            steps: g.steps,
                            faqItems: g.faqItems,
                            status: g.status,
                          })
                        }
                        className="px-2.5 py-1 text-xs font-medium text-[#2563EB] bg-blue-50 rounded-lg cursor-pointer shrink-0"
                      >
                        Modifier
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. ÉQUIPE SUPPORT & SLA */}
      {subTab === 'team' && (
        <div className="space-y-6">
          {teamLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Chargement de l’équipe et des paramètres SLA...
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-display font-bold text-slate-900">
                      Objectifs indicatifs de délais (SLA internes)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Utilisés pour les alertes automatiques de relance interne (non contractuels).
                    </p>
                  </div>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={savingSla}
                      onClick={() => void handleSaveSla()}
                      className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                    >
                      {savingSla ? 'Enregistrement...' : 'Enregistrer les cibles SLA'}
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                        <th className="py-2 pr-4">Priorité</th>
                        <th className="py-2 pr-4">1ère réponse (h)</th>
                        <th className="py-2 pr-4">Résolution (h)</th>
                        <th className="py-2 pr-4">Mention d’information</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {slaRows.map((row, idx) => (
                        <tr key={row.priority}>
                          <td className="py-2.5 pr-4 font-semibold">
                            {PRIORITY_LABELS[row.priority]}
                          </td>
                          <td className="py-2.5 pr-4">
                            <input
                              type="number"
                              min={1}
                              max={168}
                              disabled={!isSuperAdmin}
                              value={row.first_response_target_hours}
                              onChange={(e) => {
                                const val = Number(e.target.value) || 1;
                                setSlaRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, first_response_target_hours: val } : r
                                  )
                                );
                              }}
                              className="w-20 px-2 py-1 border border-slate-200 rounded-md font-mono"
                            />
                          </td>
                          <td className="py-2.5 pr-4">
                            <input
                              type="number"
                              min={1}
                              max={720}
                              disabled={!isSuperAdmin}
                              value={row.resolution_target_hours}
                              onChange={(e) => {
                                const val = Number(e.target.value) || 1;
                                setSlaRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, resolution_target_hours: val } : r
                                  )
                                );
                              }}
                              className="w-20 px-2 py-1 border border-slate-200 rounded-md font-mono"
                            />
                          </td>
                          <td className="py-2.5 pr-4">
                            <input
                              type="text"
                              disabled={!isSuperAdmin}
                              value={row.sla_disclaimer}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSlaRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, sla_disclaimer: val } : r
                                  )
                                );
                              }}
                              className="w-full px-2.5 py-1 border border-slate-200 rounded-md"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[#2563EB]" />
                    <span>Opérateurs Support autorisés ({operators.length})</span>
                  </h3>
                  <div className="divide-y divide-slate-100 text-xs">
                    {operators.map((op) => (
                      <div key={op.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {op.fullName}{' '}
                            <span className="font-normal text-[11px] text-slate-500">
                              ({op.role === 'super_admin' ? 'Super Admin' : 'Agent Support'})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {op.email}
                            {op.specialty ? ` • ${op.specialty}` : ''}
                          </p>
                        </div>
                        {op.role === 'agent_support' && isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => void handleToggleAgent(op.id, op.status)}
                            className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                              op.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {op.status === 'active' ? 'Actif (Désactiver)' : 'Inactif (Activer)'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {isSuperAdmin && (
                  <form
                    onSubmit={(e) => void handleCreateAgent(e)}
                    className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs"
                  >
                    <h3 className="text-sm font-display font-bold text-slate-900">
                      Créer un compte Agent Support
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Accès strictement limité à « Support client » (aucun accès facturation SaaS ni
                      données privées hors tickets).
                    </p>
                    <input
                      type="text"
                      required
                      value={newAgentName}
                      onChange={(e) => setNewAgentName(e.target.value)}
                      placeholder="Nom complet"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                    <input
                      type="email"
                      required
                      value={newAgentEmail}
                      onChange={(e) => setNewAgentEmail(e.target.value)}
                      placeholder="agent@edusmart.ai"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newAgentPassword}
                      onChange={(e) => setNewAgentPassword(e.target.value)}
                      placeholder="Mot de passe (8 caractères min.)"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={newAgentSpecialties}
                      onChange={(e) => setNewAgentSpecialties(e.target.value)}
                      placeholder="Spécialités (ex. : Finance, Import Excel)"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={creatingAgent}
                      className="w-full py-2 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      {creatingAgent ? 'Création...' : 'Créer l’Agent Support'}
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* MODALE ARTICLE KB */}
      {articleModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveArticle(e)}
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 space-y-3 text-xs max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-display font-bold text-slate-900">
                {articleModal.id ? 'Modifier l’article' : 'Nouvel article Base de connaissances'}
              </h3>
              <button
                type="button"
                onClick={() => setArticleModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={articleModal.title}
              onChange={(e) => setArticleModal({ ...articleModal, title: e.target.value })}
              placeholder="Titre de l'article"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-3 gap-2.5">
              <select
                value={articleModal.category}
                onChange={(e) => setArticleModal({ ...articleModal, category: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              >
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={articleModal.audience}
                onChange={(e) =>
                  setArticleModal({ ...articleModal, audience: e.target.value as KnowledgeAudience })
                }
                className="px-3 py-2 border border-slate-200 rounded-lg"
              >
                {Object.entries(AUDIENCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={articleModal.status}
                onChange={(e) =>
                  setArticleModal({ ...articleModal, status: e.target.value as KnowledgeStatus })
                }
                className="px-3 py-2 border border-slate-200 rounded-lg"
              >
                <option value="brouillon">Brouillon</option>
                <option value="publie">Publié</option>
                <option value="archive">Archivé</option>
              </select>
            </div>
            <input
              type="text"
              value={articleModal.summary}
              onChange={(e) => setArticleModal({ ...articleModal, summary: e.target.value })}
              placeholder="Résumé court"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <textarea
              rows={7}
              required
              value={articleModal.content}
              onChange={(e) => setArticleModal({ ...articleModal, content: e.target.value })}
              placeholder="Contenu détaillé de la procédure..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={articleModal.tags}
              onChange={(e) => setArticleModal({ ...articleModal, tags: e.target.value })}
              placeholder="Mots-clés séparés par des virgules"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setArticleModal(null)}
                className="px-4 py-2 bg-slate-100 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-white bg-[#2563EB] rounded-lg cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE GUIDE STRUCTURÉ */}
      {guideModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveGuide(e)}
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 space-y-3 text-xs max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-display font-bold text-slate-900">
                {guideModal.id ? 'Modifier le guide' : 'Nouveau guide d’utilisation'}
              </h3>
              <button
                type="button"
                onClick={() => setGuideModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              required
              value={guideModal.title}
              onChange={(e) => setGuideModal({ ...guideModal, title: e.target.value })}
              placeholder="Titre du guide"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-3 gap-2.5">
              <select
                value={guideModal.category}
                onChange={(e) => setGuideModal({ ...guideModal, category: e.target.value })}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              >
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={guideModal.audience}
                onChange={(e) =>
                  setGuideModal({ ...guideModal, audience: e.target.value as KnowledgeAudience })
                }
                className="px-3 py-2 border border-slate-200 rounded-lg"
              >
                {Object.entries(AUDIENCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={guideModal.status}
                onChange={(e) =>
                  setGuideModal({ ...guideModal, status: e.target.value as KnowledgeStatus })
                }
                className="px-3 py-2 border border-slate-200 rounded-lg"
              >
                <option value="brouillon">Brouillon</option>
                <option value="publie">Publié</option>
                <option value="archive">Archivé</option>
              </select>
            </div>
            <input
              type="text"
              value={guideModal.summary}
              onChange={(e) => setGuideModal({ ...guideModal, summary: e.target.value })}
              placeholder="Résumé du guide"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">Étapes pas à pas</span>
                <button
                  type="button"
                  onClick={() =>
                    setGuideModal({
                      ...guideModal,
                      steps: [
                        ...guideModal.steps,
                        { title: `Étape ${guideModal.steps.length + 1}`, detail: '' },
                      ],
                    })
                  }
                  className="text-[#2563EB] font-medium cursor-pointer"
                >
                  + Ajouter une étape
                </button>
              </div>
              {guideModal.steps.map((st, idx) => (
                <div key={idx} className="p-2.5 border border-slate-200 rounded-lg space-y-1.5">
                  <input
                    type="text"
                    required
                    value={st.title}
                    onChange={(e) => {
                      const next = [...guideModal.steps];
                      next[idx] = { ...next[idx], title: e.target.value };
                      setGuideModal({ ...guideModal, steps: next });
                    }}
                    placeholder="Titre de l'étape"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                  />
                  <textarea
                    rows={2}
                    required
                    value={st.detail}
                    onChange={(e) => {
                      const next = [...guideModal.steps];
                      next[idx] = { ...next[idx], detail: e.target.value };
                      setGuideModal({ ...guideModal, steps: next });
                    }}
                    placeholder="Instruction détaillée..."
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setGuideModal(null)}
                className="px-4 py-2 bg-slate-100 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-white bg-[#2563EB] rounded-lg cursor-pointer"
              >
                Enregistrer le guide
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
