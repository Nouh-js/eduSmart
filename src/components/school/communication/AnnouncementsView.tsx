import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Bold,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Eye,
  FileEdit,
  Italic,
  Link2,
  List,
  Megaphone,
  Paperclip,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { communicationApi } from '../../../services/communicationApi';
import type { SchoolRole } from '../../../types/saas';
import type {
  AnnouncementCategory,
  AnnouncementItem,
  AnnouncementStats,
  AnnouncementStatus,
  AnnouncementTargetType,
  CommunicationAttachment,
  CommunicationDirectory,
} from '../../../types/communication';
import { HarmonizedStatCard } from '../ui/SchoolUiPrimitives';
import { FormattedText, formatDateFr, formatDateTimeFr } from './FormattedText';

interface AnnouncementsViewProps {
  schoolRole: SchoolRole;
  directory: CommunicationDirectory | null;
  focusedAnnouncementId?: string | null;
  onClearFocus?: () => void;
  onRefreshNotifications: () => Promise<void>;
}

const CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  reunion: 'Réunion des parents',
  vacances: 'Vacances scolaires',
  horaires: 'Modification des horaires',
  sortie: 'Sortie pédagogique',
  examens: 'Examens',
  evenement: 'Événement scolaire',
  administration: 'Information administrative',
  general: 'Information générale',
};

const STATUS_META: Record<AnnouncementStatus, { label: string; colorClass: string }> = {
  brouillon: { label: 'Brouillon', colorClass: 'text-slate-600' },
  programmee: { label: 'Programmée', colorClass: 'text-amber-700' },
  publiee: { label: 'Publiée', colorClass: 'text-emerald-700' },
  archivee: { label: 'Archivée', colorClass: 'text-slate-400' },
};

export function AnnouncementsView({
  schoolRole,
  directory,
  focusedAnnouncementId,
  onClearFocus,
  onRefreshNotifications,
}: AnnouncementsViewProps) {
  const canManage = schoolRole === 'direction' || schoolRole === 'administration';
  const canArchive = schoolRole === 'direction';

  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [stats, setStats] = useState<AnnouncementStats>({
    total: 0,
    publiees: 0,
    brouillons: 0,
    programmees: 0,
    archivees: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [viewingItem, setViewingItem] = useState<AnnouncementItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AnnouncementItem | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('general');
  const [content, setContent] = useState('');
  const [targetType, setTargetType] = useState<AnnouncementTargetType>('all');
  const [targetValue, setTargetValue] = useState('');
  const [publishMode, setPublishMode] = useState<'publiee' | 'brouillon' | 'programmee'>('publiee');
  const [publishAt, setPublishAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [attachments, setAttachments] = useState<CommunicationAttachment[]>([]);
  const [newAttName, setNewAttName] = useState('');
  const [newAttUrl, setNewAttUrl] = useState('');

  const loadAnnouncements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await communicationApi.listAnnouncements({
        q: search || undefined,
        status: statusFilter,
        category: categoryFilter,
      });
      setItems(res.items);
      setStats(res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les annonces.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, categoryFilter]);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  useEffect(() => {
    if (!focusedAnnouncementId) return;
    const match = items.find((i) => i.id === focusedAnnouncementId);
    if (match) {
      setViewingItem(match);
      onClearFocus?.();
    } else {
      communicationApi
        .getAnnouncement(focusedAnnouncementId)
        .then((item) => {
          setViewingItem(item);
          onClearFocus?.();
        })
        .catch(() => {
          onClearFocus?.();
        });
    }
  }, [focusedAnnouncementId, items, onClearFocus]);

  const openCreateModal = () => {
    setEditingItem(null);
    setTitle('');
    setCategory('reunion');
    setContent('');
    setTargetType('all');
    setTargetValue('');
    setPublishMode('publiee');
    setPublishAt('');
    setExpiresAt('');
    setAttachments([]);
    setNewAttName('');
    setNewAttUrl('');
    setPreviewMode(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: AnnouncementItem) => {
    setEditingItem(item);
    setTitle(item.title);
    setCategory(item.category);
    setContent(item.content);
    const firstRec = item.recipients[0];
    setTargetType(firstRec?.target_type || 'all');
    setTargetValue(firstRec?.target_value || '');
    setPublishMode(
      item.status === 'programmee' ? 'programmee' : item.status === 'brouillon' ? 'brouillon' : 'publiee'
    );
    setPublishAt(item.publish_at ? item.publish_at.slice(0, 16) : '');
    setExpiresAt(item.expires_at ? item.expires_at.slice(0, 10) : '');
    setAttachments(item.attachments || []);
    setNewAttName('');
    setNewAttUrl('');
    setPreviewMode(false);
    setFormError(null);
    setModalOpen(true);
  };

  const applyFormatSnippet = (snippet: string) => {
    setContent((prev) => (prev ? `${prev}${snippet}` : snippet.trimStart()));
  };

  const handleAddAttachment = () => {
    if (!newAttName.trim() || !newAttUrl.trim()) return;
    setAttachments((prev) => [
      ...prev,
      { file_name: newAttName.trim(), file_url: newAttUrl.trim(), file_type: 'link' },
    ]);
    setNewAttName('');
    setNewAttUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        content: content.trim(),
        category,
        status: publishMode,
        publishAt: publishMode === 'programmee' && publishAt ? new Date(publishAt).toISOString() : null,
        expiresAt: expiresAt || null,
        recipients: [
          {
            targetType,
            targetValue:
              targetType === 'class' || targetType === 'level' || targetType === 'group'
                ? targetValue.trim() || null
                : null,
          },
        ],
        attachments: attachments.map((a) => ({
          fileName: a.file_name,
          fileUrl: a.file_url,
          fileType: a.file_type || null,
        })),
      };

      if (editingItem) {
        await communicationApi.updateAnnouncement(editingItem.id, payload);
      } else {
        await communicationApi.createAnnouncement(payload);
      }
      setModalOpen(false);
      await loadAnnouncements();
      await onRefreshNotifications();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchive = async (item: AnnouncementItem) => {
    try {
      await communicationApi.updateAnnouncement(item.id, { status: 'archivee' });
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archivage impossible.');
    }
  };

  const handlePublishNow = async (item: AnnouncementItem) => {
    try {
      await communicationApi.updateAnnouncement(item.id, { status: 'publiee' });
      await loadAnnouncements();
      await onRefreshNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication impossible.');
    }
  };

  const handleDeleteDraft = async (item: AnnouncementItem) => {
    try {
      await communicationApi.deleteAnnouncement(item.id);
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900">
            Annonces de l’établissement
          </h2>
          <p className="text-xs text-slate-500">
            {canManage
              ? 'Publiez, programmez et ciblez les informations officielles.'
              : 'Consultez les annonces officielles qui vous concernent.'}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle annonce</span>
          </button>
        )}
      </div>

      {/* Statistiques */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <HarmonizedStatCard
          label="Total annonces"
          value={stats.total}
          icon={Megaphone}
          tone="default"
        />
        <HarmonizedStatCard
          label="Publiées"
          value={stats.publiees}
          icon={CheckCircle2}
          tone="positive"
        />
        <HarmonizedStatCard
          label="Brouillons"
          value={stats.brouillons}
          icon={FileEdit}
          tone="default"
        />
        <HarmonizedStatCard
          label="Programmées"
          value={stats.programmees}
          icon={CalendarClock}
          tone="warning"
        />
      </section>

      {/* Filtres */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par titre, contenu ou destinataire..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#2563EB]"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">Toutes catégories</option>
          {(Object.keys(CATEGORY_LABELS) as AnnouncementCategory[]).map((cat) => (
            <option key={cat} value={cat}>
              {CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>
        {canManage && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">Tous statuts</option>
            <option value="publiee">Publiées</option>
            <option value="programmee">Programmées</option>
            <option value="brouillon">Brouillons</option>
            <option value="archivee">Archivées</option>
          </select>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Tableau des annonces */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Chargement des annonces...
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Megaphone className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-xs font-medium text-slate-700">Aucune annonce trouvée.</p>
            <p className="text-[11px] text-slate-500">
              {canManage
                ? 'Cliquez sur « + Nouvelle annonce » pour diffuser une note officielle.'
                : 'Aucune annonce active ne cible vos classes ou votre équipe.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 font-semibold">Titre &amp; Catégorie</th>
                  <th className="py-3 px-4 font-semibold">Destinataires</th>
                  <th className="py-3 px-4 font-semibold">Publication</th>
                  <th className="py-3 px-4 font-semibold">Statut</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const stMeta = STATUS_META[item.status];
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 max-w-xs">
                        <button
                          type="button"
                          onClick={() => setViewingItem(item)}
                          className="font-semibold text-slate-900 hover:text-[#2563EB] text-left cursor-pointer"
                        >
                          {item.title}
                        </button>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                          <span>{CATEGORY_LABELS[item.category]}</span>
                          <span>·</span>
                          <span>Par {item.author_name}</span>
                          {item.attachments.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-slate-600">
                                <Paperclip className="w-3 h-3" />
                                {item.attachments.length}
                              </span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        {item.recipients.map((r) => r.target_label).join(', ')}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[11px] text-slate-600">
                        {item.status === 'programmee' && item.publish_at
                          ? `Prév. ${formatDateTimeFr(item.publish_at)}`
                          : item.published_at
                          ? formatDateTimeFr(item.published_at)
                          : formatDateFr(item.created_at)}
                        {item.expires_at && (
                          <div className="text-slate-400">Exp. {formatDateFr(item.expires_at)}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`font-medium ${stMeta.colorClass}`}>{stMeta.label}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingItem(item)}
                          title="Consulter"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Lire</span>
                        </button>
                        {canManage && item.status !== 'archivee' && (
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Modifier"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Modifier</span>
                          </button>
                        )}
                        {canManage && item.status === 'brouillon' && (
                          <button
                            type="button"
                            onClick={() => void handlePublishNow(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>Publier</span>
                          </button>
                        )}
                        {canArchive && item.status !== 'archivee' && (
                          <button
                            type="button"
                            onClick={() => void handleArchive(item)}
                            title="Archiver"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Archive className="w-3 h-3" />
                          </button>
                        )}
                        {canManage && item.status === 'brouillon' && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteDraft(item)}
                            title="Supprimer le brouillon"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-red-600 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modale de consultation */}
      {viewingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span className="font-medium text-[#2563EB]">
                    {CATEGORY_LABELS[viewingItem.category]}
                  </span>
                  <span>·</span>
                  <span className={STATUS_META[viewingItem.status].colorClass}>
                    {STATUS_META[viewingItem.status].label}
                  </span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {formatDateTimeFr(viewingItem.published_at || viewingItem.created_at)}
                  </span>
                </div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  {viewingItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingItem(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs space-y-1">
                <p>
                  <span className="text-slate-500">Publiée par :</span>{' '}
                  <span className="font-medium text-slate-800">{viewingItem.author_name}</span>
                </p>
                <p>
                  <span className="text-slate-500">Destinataires :</span>{' '}
                  <span className="font-medium text-slate-800">
                    {viewingItem.recipients.map((r) => r.target_label).join(', ')}
                  </span>
                </p>
                {viewingItem.expires_at && (
                  <p>
                    <span className="text-slate-500">Valable jusqu’au :</span>{' '}
                    <span className="font-mono tabular-nums text-slate-800">
                      {formatDateFr(viewingItem.expires_at)}
                    </span>
                  </p>
                )}
              </div>

              <div className="prose-sm">
                <FormattedText content={viewingItem.content} />
              </div>

              {viewingItem.attachments.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Pièces jointes ({viewingItem.attachments.length})
                  </p>
                  <ul className="space-y-1.5">
                    {viewingItem.attachments.map((att, idx) => (
                      <li key={idx}>
                        <a
                          href={att.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-[#2563EB] hover:underline"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          <span>{att.file_name}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              {canManage && viewingItem.status !== 'archivee' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingItem;
                    setViewingItem(null);
                    openEditModal(target);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Modifier
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingItem(null)}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Création / Modification */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-display font-bold text-slate-900">
                {editingItem ? 'Modifier l’annonce' : 'Nouvelle annonce officielle'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="font-medium text-slate-700">Titre de l’annonce *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex. : Réunion parents-professeurs du 1er trimestre"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Catégorie</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {(Object.keys(CATEGORY_LABELS) as AnnouncementCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Ciblage */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Ciblage des destinataires</label>
                  <select
                    value={targetType}
                    onChange={(e) => {
                      setTargetType(e.target.value as AnnouncementTargetType);
                      setTargetValue('');
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">Tout l’établissement</option>
                    <option value="teachers">Équipe enseignante</option>
                    <option value="parents">Responsables légaux (Portail parents)</option>
                    <option value="level">Un niveau scolaire</option>
                    <option value="class">Une classe spécifique</option>
                    <option value="group">Un groupe personnalisé</option>
                  </select>
                </div>

                {targetType === 'class' && (
                  <div className="space-y-1">
                    <label className="font-medium text-slate-700">Classe cible *</label>
                    <select
                      required
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Sélectionner une classe</option>
                      {(directory?.classes || []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.level})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {targetType === 'level' && (
                  <div className="space-y-1">
                    <label className="font-medium text-slate-700">Niveau cible *</label>
                    <select
                      required
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Sélectionner un niveau</option>
                      {(directory?.levels || []).map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {targetType === 'group' && (
                  <div className="space-y-1">
                    <label className="font-medium text-slate-700">Nom du groupe *</label>
                    <input
                      type="text"
                      required
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      placeholder="Ex. : Club Sciences / Terminale S"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                )}
              </div>

              {/* Éditeur texte enrichi + Aperçu */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-medium text-slate-700">Contenu de l’annonce *</label>
                  <div className="flex items-center gap-1">
                    {!previewMode && (
                      <>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet(' **texte en gras**')}
                          title="Gras"
                          className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <Bold className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet(' _italique_')}
                          title="Italique"
                          className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <Italic className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet('\n- Élément de liste')}
                          title="Liste"
                          className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <List className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet(' https://')}
                          title="Lien"
                          className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <Link2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewMode((p) => !p)}
                      className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      {previewMode ? 'Éditer' : 'Aperçu'}
                    </button>
                  </div>
                </div>
                {previewMode ? (
                  <div className="min-h-[140px] rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    {content.trim() ? (
                      <FormattedText content={content} />
                    ) : (
                      <p className="text-slate-400">Aucun contenu à prévisualiser.</p>
                    )}
                  </div>
                ) : (
                  <textarea
                    required
                    rows={6}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Rédigez le message officiel (supporte **gras**, _italique_, listes '- ' et liens https://)..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                )}
              </div>

              {/* Publication & Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Mode de diffusion</label>
                  <select
                    value={publishMode}
                    onChange={(e) =>
                      setPublishMode(e.target.value as 'publiee' | 'brouillon' | 'programmee')
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="publiee">Publier immédiatement</option>
                    <option value="programmee">Programmer une date</option>
                    <option value="brouillon">Enregistrer en brouillon</option>
                  </select>
                </div>
                {publishMode === 'programmee' && (
                  <div className="space-y-1">
                    <label className="font-medium text-slate-700">Date de publication *</label>
                    <input
                      type="datetime-local"
                      required
                      value={publishAt}
                      onChange={(e) => setPublishAt(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Date d’expiration (optionnel)</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Pièces jointes */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="font-medium text-slate-700 block">
                  Pièces jointes (liens documents https://)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newAttName}
                    onChange={(e) => setNewAttName(e.target.value)}
                    placeholder="Nom du document (ex. : Circulaire rentrée.pdf)"
                    className="flex-1 min-w-[160px] px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="url"
                    value={newAttUrl}
                    onChange={(e) => setNewAttUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleAddAttachment}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-medium cursor-pointer"
                  >
                    Ajouter
                  </button>
                </div>
                {attachments.length > 0 && (
                  <ul className="space-y-1 pt-1">
                    {attachments.map((att, idx) => (
                      <li
                        key={idx}
                        className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                      >
                        <span className="truncate text-slate-700">
                          {att.file_name} — <span className="text-slate-400">{att.file_url}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-red-600 hover:underline ml-2 shrink-0 cursor-pointer"
                        >
                          Retirer
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? 'Enregistrement...'
                  : editingItem
                  ? 'Enregistrer les modifications'
                  : publishMode === 'publiee'
                  ? 'Publier l’annonce'
                  : publishMode === 'programmee'
                  ? 'Programmer'
                  : 'Enregistrer brouillon'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
