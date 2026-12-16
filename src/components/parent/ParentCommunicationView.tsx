import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Mail,
  Megaphone,
  MessageSquare,
  Paperclip,
  Search,
} from 'lucide-react';
import { communicationApi } from '../../services/communicationApi';
import { PARENT_CATEGORY_LABELS } from '../../config/parentNavigation';
import type {
  AnnouncementItem,
  CommunicationDirectory,
  CommunicationNotificationItem,
  ParentCommunicationItem,
} from '../../types/communication';
import { MessagesView } from '../school/communication/MessagesView';
import { FormattedText, formatDateFr, formatDateTimeFr } from '../school/communication/FormattedText';

import type { ParentPortalPageId } from '../../types/portal';

export type ParentCommTab = 'announcements' | 'messages' | 'notifications';

interface ParentCommunicationViewProps {
  activeTab: ParentCommTab;
  onSelectTab: (tab: ParentCommTab) => void;
  currentUserId: string;
  onNavigatePage?: (page: ParentPortalPageId) => void;
  onBadgesChange?: (counts: { unreadMessages: number; unreadNotifications: number }) => void;
}

export function ParentCommunicationView({
  activeTab,
  onSelectTab,
  currentUserId,
  onNavigatePage,
  onBadgesChange,
}: ParentCommunicationViewProps) {
  const [directory, setDirectory] = useState<CommunicationDirectory | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [parentComms, setParentComms] = useState<ParentCommunicationItem[]>([]);
  const [notifications, setNotifications] = useState<CommunicationNotificationItem[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [searchAnn, setSearchAnn] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [focusedConversationId, setFocusedConversationId] = useState<string | null>(null);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);

  const loadBadgesAndDirectory = useCallback(async () => {
    try {
      const [dirRes, notifRes, convRes] = await Promise.all([
        communicationApi.getDirectory(),
        communicationApi.listNotifications({ limit: 50 }),
        communicationApi.listConversations({}),
      ]);
      setDirectory(dirRes);
      setNotifications(notifRes.items);
      setUnreadNotificationsCount(notifRes.unreadCount);
      setUnreadMessagesCount(convRes.totalUnread);
      onBadgesChange?.({
        unreadMessages: convRes.totalUnread,
        unreadNotifications: notifRes.unreadCount,
      });
    } catch {
      // ignore non-blocking badge error
    }
  }, [onBadgesChange]);

  const loadAnnouncementsAndComms = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [annRes, pcRes] = await Promise.all([
        communicationApi.listAnnouncements({ q: searchAnn || undefined }),
        communicationApi.listParentCommunications({}),
      ]);
      setAnnouncements(annRes.items);
      setParentComms(pcRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement des communications.');
    } finally {
      setLoading(false);
    }
  }, [searchAnn]);

  useEffect(() => {
    void loadBadgesAndDirectory();
    void loadAnnouncementsAndComms();
  }, [loadBadgesAndDirectory, loadAnnouncementsAndComms]);

  const handleMarkRead = async (id: string) => {
    await communicationApi.markNotificationRead(id);
    await loadBadgesAndDirectory();
  };

  const handleMarkAllRead = async () => {
    await communicationApi.markAllNotificationsRead();
    await loadBadgesAndDirectory();
  };

  const handleOpenNotif = async (notif: CommunicationNotificationItem) => {
    if (!notif.is_read) {
      await communicationApi.markNotificationRead(notif.id).catch(() => undefined);
      void loadBadgesAndDirectory();
    }
    if (notif.target_page === 'parent_attendance' && onNavigatePage) {
      onNavigatePage('parent_attendance');
    } else if (notif.target_page === 'parent_pedagogy' && onNavigatePage) {
      onNavigatePage('parent_report_cards');
    } else if (notif.target_page === 'parent_finance' && onNavigatePage) {
      onNavigatePage('parent_finance');
    } else if (notif.target_page === 'parent_documents' && onNavigatePage) {
      onNavigatePage('parent_documents');
    } else if (notif.target_sub_tab === 'messages' && notif.target_id) {
      setFocusedConversationId(notif.target_id);
      onSelectTab('messages');
    } else if (notif.target_sub_tab === 'announcements') {
      onSelectTab('announcements');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Sous-navigation */}
      <div className="flex items-center gap-6 border-b border-slate-200 text-xs">
        <button
          type="button"
          onClick={() => onSelectTab('announcements')}
          className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-2 ${
            activeTab === 'announcements'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          <span>Annonces & Communications ({announcements.length + parentComms.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('messages')}
          className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-2 ${
            activeTab === 'messages'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>Messagerie</span>
          {unreadMessagesCount > 0 && (
            <span className="font-mono font-bold text-[#2563EB]">({unreadMessagesCount})</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('notifications')}
          className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-2 ${
            activeTab === 'notifications'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>Notifications</span>
          {unreadNotificationsCount > 0 && (
            <span className="font-mono font-bold text-[#2563EB]">({unreadNotificationsCount})</span>
          )}
        </button>
      </div>

      {activeTab === 'announcements' && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="relative max-w-sm w-full">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchAnn}
                onChange={(e) => setSearchAnn(e.target.value)}
                placeholder="Rechercher une annonce..."
                className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <p className="text-slate-500">
              Annonces publiées par l’établissement et messages officiels reçus pour vos enfants
            </p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#2563EB]" />
                <span>Annonces de l’établissement ({announcements.length})</span>
              </h2>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Chargement...</div>
            ) : announcements.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Aucune annonce publiée pour vos classes ou parents.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {announcements.map((a) => (
                  <div key={a.id} className="p-5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900">{a.title}</span>
                        <span className="text-[#2563EB] font-medium">
                          · {PARENT_CATEGORY_LABELS[a.category] || a.category}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">
                        {a.published_at ? formatDateFr(a.published_at) : ''}
                      </span>
                    </div>
                    <div className="text-slate-700 leading-relaxed">
                      <FormattedText
                        content={
                          selectedAnnouncement?.id === a.id
                            ? a.content
                            : a.content.slice(0, 260) + (a.content.length > 260 ? '...' : '')
                        }
                      />
                    </div>
                    {a.content.length > 260 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedAnnouncement(selectedAnnouncement?.id === a.id ? null : a)
                        }
                        className="text-[#2563EB] font-medium hover:underline cursor-pointer"
                      >
                        {selectedAnnouncement?.id === a.id ? 'Réduire' : 'Lire la suite'}
                      </button>
                    )}
                    {a.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {a.attachments.map((att, idx) => (
                          <a
                            key={idx}
                            href={att.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-slate-50 text-[#2563EB] text-[11px]"
                          >
                            <Paperclip className="w-3 h-3" />
                            <span>{att.file_name}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {parentComms.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#2563EB]" />
                  <span>Communications individuelles reçues ({parentComms.length})</span>
                </h3>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {parentComms.map((pc) => (
                  <div key={pc.id} className="p-5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{pc.subject}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {pc.sent_at ? formatDateTimeFr(pc.sent_at) : formatDateTimeFr(pc.created_at)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Élève : {pc.student_first_name} {pc.student_last_name} · Émis par{' '}
                      {pc.created_by_name}
                    </p>
                    <p className="text-slate-700 whitespace-pre-line">{pc.message}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {activeTab === 'messages' && (
        <MessagesView
          currentUserId={currentUserId}
          directory={directory}
          focusedConversationId={focusedConversationId}
          onClearFocus={() => setFocusedConversationId(null)}
          onRefreshNotifications={loadBadgesAndDirectory}
        />
      )}

      {activeTab === 'notifications' && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#2563EB]" />
              <span>Notifications ({unreadNotificationsCount} non lue(s))</span>
            </h2>
            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Tout marquer comme lu</span>
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucune notification pour le moment.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    n.is_read ? 'bg-white' : 'bg-blue-50/40'
                  }`}
                >
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => void handleOpenNotif(n)}
                      className="text-left font-semibold text-slate-900 hover:text-[#2563EB] cursor-pointer"
                    >
                      {n.title}
                    </button>
                    <p className="text-slate-600">{n.description}</p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {formatDateTimeFr(n.created_at)}
                    </p>
                  </div>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.id)}
                      className="px-3 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer shrink-0"
                    >
                      Marquer lu
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
