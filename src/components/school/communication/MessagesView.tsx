import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  MailCheck,
  MailOpen,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import { communicationApi } from '../../../services/communicationApi';
import type {
  CommunicationAttachment,
  CommunicationDirectory,
  ConversationDetailResponse,
  ConversationSummary,
} from '../../../types/communication';
import { formatDateTimeFr } from './FormattedText';

interface MessagesViewProps {
  currentUserId: string;
  directory: CommunicationDirectory | null;
  focusedConversationId?: string | null;
  onClearFocus?: () => void;
  onRefreshNotifications: () => Promise<void>;
}

export function MessagesView({
  currentUserId,
  directory,
  focusedConversationId,
  onClearFocus,
  onRefreshNotifications,
}: MessagesViewProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [listLoading, setListLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);

  // Compose reply
  const [replyBody, setReplyBody] = useState('');
  const [replyAttName, setReplyAttName] = useState('');
  const [replyAttUrl, setReplyAttUrl] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<CommunicationAttachment[]>([]);
  const [showAttachBox, setShowAttachBox] = useState(false);
  const [sending, setSending] = useState(false);

  // New conversation modal
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newBody, setNewBody] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedGuardianId, setSelectedGuardianId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadConversations = useCallback(
    async (silent = false) => {
      if (!silent) setListLoading(true);
      try {
        const res = await communicationApi.listConversations({
          q: search || undefined,
          archived: showArchived,
        });
        setConversations(res.items);
        setTotalUnread(res.totalUnread);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur chargement des conversations.');
      } finally {
        if (!silent) setListLoading(false);
      }
    },
    [search, showArchived]
  );

  const loadDetail = useCallback(
    async (conversationId: string, silent = false) => {
      if (!silent) setDetailLoading(true);
      try {
        const res = await communicationApi.getConversation(conversationId, true);
        setDetail(res);
        setError(null);
        await loadConversations(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Conversation inaccessible.');
      } finally {
        if (!silent) setDetailLoading(false);
      }
    },
    [loadConversations]
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (focusedConversationId) {
      setShowArchived(false);
      setSelectedId(focusedConversationId);
      setMobileThreadOpen(true);
      void loadDetail(focusedConversationId);
      onClearFocus?.();
    }
  }, [focusedConversationId, loadDetail, onClearFocus]);

  // Controlled polling every 12s while viewing messaging
  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadConversations(true);
      if (selectedId) {
        void loadDetail(selectedId, true);
      }
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [loadConversations, loadDetail, selectedId]);

  const handleSelectConversation = (convId: string) => {
    setSelectedId(convId);
    setMobileThreadOpen(true);
    void loadDetail(convId);
  };

  const handleAddReplyAttachment = () => {
    if (!replyAttName.trim() || !replyAttUrl.trim()) return;
    setReplyAttachments((prev) => [
      ...prev,
      { file_name: replyAttName.trim(), file_url: replyAttUrl.trim(), file_type: 'link' },
    ]);
    setReplyAttName('');
    setReplyAttUrl('');
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !replyBody.trim()) return;
    setSending(true);
    setError(null);
    try {
      const updated = await communicationApi.sendMessage(selectedId, {
        body: replyBody.trim(),
        attachments: replyAttachments.map((a) => ({
          fileName: a.file_name,
          fileUrl: a.file_url,
          fileType: a.file_type || null,
        })),
      });
      setDetail(updated);
      setReplyBody('');
      setReplyAttachments([]);
      setShowAttachBox(false);
      await loadConversations(true);
      await onRefreshNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi du message impossible.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!detail) return;
    const nextArchived = !detail.conversation.my_is_archived;
    try {
      await communicationApi.updateConversationState(detail.conversation.id, {
        isArchived: nextArchived,
      });
      setDetail(null);
      setSelectedId(null);
      setMobileThreadOpen(false);
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const handleMarkUnread = async () => {
    if (!detail) return;
    try {
      await communicationApi.updateConversationState(detail.conversation.id, {
        markUnread: true,
      });
      await loadConversations(true);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              conversation: { ...prev.conversation, my_unread_count: 1 },
            }
          : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const openNewConversation = () => {
    setNewSubject('');
    setNewBody('');
    setSelectedUserIds([]);
    setSelectedStudentId('');
    setSelectedGuardianId('');
    setCreateError(null);
    setNewModalOpen(true);
  };

  const handleToggleUserRecipient = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const selectedStudent = (directory?.studentsWithGuardians || []).find(
    (s) => s.id === selectedStudentId
  );

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const created = await communicationApi.createConversation({
        subject: newSubject.trim(),
        body: newBody.trim(),
        participantUserIds: selectedUserIds,
        guardianIds: selectedGuardianId ? [selectedGuardianId] : [],
        studentId: selectedStudentId || null,
      });
      setNewModalOpen(false);
      setShowArchived(false);
      setDetail(created);
      setSelectedId(created.conversation.id);
      setMobileThreadOpen(true);
      await loadConversations(true);
      await onRefreshNotifications();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setCreating(false);
    }
  };

  const getOtherParticipantLabel = (conv: ConversationSummary) => {
    const others = conv.participants.filter((p) => p.user_id !== currentUserId);
    if (others.length === 0) return conv.participants.map((p) => p.display_name).join(', ');
    return others.map((p) => p.display_name).join(', ');
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[560px]">
        {/* Colonne gauche : Liste des conversations */}
        <aside
          className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col ${
            mobileThreadOpen ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900">Messagerie</h2>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {totalUnread} non lu(s)
                </p>
              </div>
              <button
                type="button"
                onClick={openNewConversation}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher une conversation..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#2563EB]"
              />
            </div>

            <div className="flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setShowArchived(false);
                  setSelectedId(null);
                  setDetail(null);
                }}
                className={`flex-1 py-1.5 rounded-md font-medium cursor-pointer ${
                  !showArchived
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                Boîte de réception
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowArchived(true);
                  setSelectedId(null);
                  setDetail(null);
                }}
                className={`flex-1 py-1.5 rounded-md font-medium cursor-pointer ${
                  showArchived
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                Archives
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[480px]">
            {listLoading ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Chargement des échanges...
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <MessageSquare className="w-6 h-6 text-slate-300 mx-auto" />
                <p className="text-xs font-medium text-slate-700">
                  {showArchived ? 'Aucune conversation archivée.' : 'Aucune conversation active.'}
                </p>
                {!showArchived && (
                  <button
                    type="button"
                    onClick={openNewConversation}
                    className="text-xs text-[#2563EB] hover:underline font-medium cursor-pointer"
                  >
                    Démarrer une conversation
                  </button>
                )}
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === selectedId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {getOtherParticipantLabel(conv)}
                      </p>
                      <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                        {formatDateTimeFr(conv.last_message_at || conv.created_at).slice(0, 10)}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-700 truncate mt-0.5">
                      {conv.subject}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <p className="text-[11px] text-slate-500 truncate">
                        {conv.last_message_preview || 'Aucun message'}
                      </p>
                      {conv.my_unread_count > 0 && (
                        <span className="font-mono tabular-nums text-[10px] font-bold text-white bg-[#2563EB] px-1.5 py-0.5 rounded">
                          {conv.my_unread_count}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Zone centrale : Fil de conversation */}
        <div
          className={`lg:col-span-8 flex flex-col bg-slate-50/40 ${
            mobileThreadOpen ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300" />
              <p className="text-sm font-display font-semibold text-slate-700">
                Sélectionnez une conversation
              </p>
              <p className="text-xs text-slate-500 max-w-sm">
                Tous vos échanges internes (Direction, Administration, Enseignants) et fils
                responsables légaux sont isolés et conservés dans l’établissement.
              </p>
            </div>
          ) : detailLoading && !detail ? (
            <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500">
              Chargement de la conversation...
            </div>
          ) : detail ? (
            <>
              {/* En-tête thread */}
              <div className="bg-white px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileThreadOpen(false)}
                    className="lg:hidden p-1.5 border border-slate-200 rounded-lg text-slate-600 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-sm font-display font-bold text-slate-900 truncate">
                      {detail.conversation.subject}
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      Participants :{' '}
                      {detail.participants
                        .map((p) => `${p.display_name} (${p.role_label})`)
                        .join(' · ')}
                      {detail.conversation.student_name &&
                        ` — Élève : ${detail.conversation.student_name}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadDetail(detail.conversation.id)}
                    title="Actualiser"
                    className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMarkUnread()}
                    title="Marquer non lu"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    {detail.conversation.my_unread_count > 0 ? (
                      <MailCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                    ) : (
                      <MailOpen className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">Non lu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleArchive()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    {detail.conversation.my_is_archived ? (
                      <>
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Désarchiver</span>
                      </>
                    ) : (
                      <>
                        <Archive className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Archiver</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Historique messages */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[380px]">
                {detail.messages.map((msg) => {
                  const isMine = msg.sender_user_id === currentUserId;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1">
                        <span className="font-medium text-slate-700">{msg.sender_name}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {formatDateTimeFr(msg.created_at)}
                        </span>
                      </div>
                      <div
                        className={`max-w-[85%] rounded-xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap border ${
                          isMine
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-white text-slate-800 border-slate-200'
                        }`}
                      >
                        {msg.body}
                        {msg.attachments.length > 0 && (
                          <div
                            className={`mt-2 pt-2 border-t space-y-1 ${
                              isMine ? 'border-blue-400/50' : 'border-slate-100'
                            }`}
                          >
                            {msg.attachments.map((att, idx) => (
                              <a
                                key={idx}
                                href={att.file_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1 underline text-[11px] ${
                                  isMine ? 'text-white' : 'text-[#2563EB]'
                                }`}
                              >
                                <Paperclip className="w-3 h-3" />
                                <span>{att.file_name}</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Zone d'envoi */}
              <form
                onSubmit={handleSendReply}
                className="bg-white p-4 border-t border-slate-200 space-y-2.5"
              >
                {showAttachBox && (
                  <div className="flex flex-wrap gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <input
                      type="text"
                      value={replyAttName}
                      onChange={(e) => setReplyAttName(e.target.value)}
                      placeholder="Nom du fichier"
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                    />
                    <input
                      type="url"
                      value={replyAttUrl}
                      onChange={(e) => setReplyAttUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddReplyAttachment}
                      className="px-3 py-1.5 bg-slate-900 text-white rounded font-medium cursor-pointer"
                    >
                      Joindre
                    </button>
                  </div>
                )}

                {replyAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {replyAttachments.map((att, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-700"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{att.file_name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setReplyAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-red-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAttachBox((v) => !v)}
                    title="Ajouter une pièce jointe"
                    className="p-2.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <textarea
                    rows={2}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Écrivez votre réponse..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB] resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyBody.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sending ? 'Envoi...' : 'Envoyer'}</span>
                  </button>
                </div>
              </form>
            </>
          ) : null}
        </div>
      </div>

      {/* Modale Nouvelle Conversation */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateConversation}
            className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Nouvelle conversation
              </h3>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {createError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-700">
                  {createError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="font-medium text-slate-700 block">
                  Destinataires internes (Équipe de l’établissement)
                </label>
                {!directory || directory.users.length === 0 ? (
                  <p className="text-slate-500">Aucun autre utilisateur actif dans cet établissement.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                    {directory.users.map((u) => (
                      <label
                        key={u.user_id}
                        className="flex items-center justify-between px-3 py-2 hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selectedUserIds.includes(u.user_id)}
                            onChange={() => handleToggleUserRecipient(u.user_id)}
                          />
                          <span className="font-medium text-slate-800">{u.full_name}</span>
                        </div>
                        <span className="text-[11px] text-slate-500 capitalize">
                          {u.school_role}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-100">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">
                    Élève concerné (optionnel)
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => {
                      setSelectedStudentId(e.target.value);
                      setSelectedGuardianId('');
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Aucun élève lié</option>
                    {(directory?.studentsWithGuardians || []).map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.last_name} {st.first_name}
                        {st.class_name ? ` (${st.class_name})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700">
                    Inclure responsable légal (optionnel)
                  </label>
                  <select
                    disabled={!selectedStudent || selectedStudent.guardians.length === 0}
                    value={selectedGuardianId}
                    onChange={(e) => setSelectedGuardianId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                  >
                    <option value="">Discussion interne uniquement</option>
                    {(selectedStudent?.guardians || []).map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.full_name} ({g.relationship})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-medium text-slate-700">Objet *</label>
                <input
                  type="text"
                  required
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="Ex. : Suivi pédagogique / Organisation conseil de classe"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="space-y-1">
                <label className="font-medium text-slate-700">Message initial *</label>
                <textarea
                  required
                  rows={4}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Saisissez votre message..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {creating ? 'Création...' : 'Envoyer le message'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
