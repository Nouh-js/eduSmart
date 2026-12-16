import { useCallback, useEffect, useState } from 'react';
import { communicationApi } from '../../../services/communicationApi';
import { pedagogyApi } from '../../../services/pedagogyApi';
import type { SchoolRole } from '../../../types/saas';
import type {
  CommunicationDirectory,
  CommunicationNotificationItem,
} from '../../../types/communication';
import type { OverviewResponse, SchoolNavTarget } from '../../../types/schoolApp';
import { SchoolTabBar } from '../ui/SchoolUiPrimitives';
import { NotificationsPanel } from '../communication/NotificationsPanel';
import { AnnouncementsView } from '../communication/AnnouncementsView';
import { MessagesView } from '../communication/MessagesView';
import { ParentCommunicationsView } from '../communication/ParentCommunicationsView';

export type CommunicationSubTab =
  | 'notifications'
  | 'announcements'
  | 'messages'
  | 'parents';

interface CommunicationHubViewProps {
  activeSubTab: CommunicationSubTab;
  onSelectSubTab: (tab: CommunicationSubTab) => void;
  selectedYearId: string;
  schoolRole: SchoolRole;
  currentUserId?: string;
  schoolName?: string;
  overview: OverviewResponse | null;
  pedagogyEnabled?: boolean;
  onNavigate: (target: SchoolNavTarget) => void;
}

export function CommunicationHubView({
  activeSubTab,
  onSelectSubTab,
  selectedYearId,
  schoolRole,
  currentUserId = '',
  schoolName = 'Établissement',
  overview,
  pedagogyEnabled = true,
  onNavigate,
}: CommunicationHubViewProps) {
  const [publishedHomeworkCount, setPublishedHomeworkCount] = useState<number>(0);
  const [homeworkLoading, setHomeworkLoading] = useState(true);

  const [directory, setDirectory] = useState<CommunicationDirectory | null>(null);
  const [notifications, setNotifications] = useState<CommunicationNotificationItem[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [notifLoading, setNotifLoading] = useState(true);
  const [notifError, setNotifError] = useState<string | null>(null);

  const [focusedAnnouncementId, setFocusedAnnouncementId] = useState<string | null>(null);
  const [focusedConversationId, setFocusedConversationId] = useState<string | null>(null);
  const [focusedParentCommId, setFocusedParentCommId] = useState<string | null>(null);

  const loadReadiness = useCallback(async () => {
    if (!pedagogyEnabled) {
      setPublishedHomeworkCount(0);
      setHomeworkLoading(false);
      return;
    }
    setHomeworkLoading(true);
    try {
      const hw = await pedagogyApi.listHomework({
        academicYearId: selectedYearId || undefined,
        status: 'published',
      });
      setPublishedHomeworkCount(hw.items.filter((h) => Boolean(h.parent_visible_ready)).length);
    } catch {
      setPublishedHomeworkCount(0);
    } finally {
      setHomeworkLoading(false);
    }
  }, [selectedYearId, pedagogyEnabled]);

  const loadDirectory = useCallback(async () => {
    try {
      const dir = await communicationApi.getDirectory();
      setDirectory(dir);
    } catch {
      // Directory errors surface cleanly inside sub-views if needed
    }
  }, []);

  const loadNotificationsAndBadges = useCallback(async () => {
    setNotifLoading(true);
    setNotifError(null);
    try {
      const [notifRes, convRes] = await Promise.all([
        communicationApi.listNotifications({ limit: 50 }),
        communicationApi.listConversations({}),
      ]);
      setNotifications(notifRes.items);
      setUnreadNotificationsCount(notifRes.unreadCount);
      setUnreadMessagesCount(convRes.totalUnread);
    } catch (err) {
      setNotifError(
        err instanceof Error ? err.message : 'Impossible de charger les notifications.'
      );
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReadiness();
    void loadDirectory();
    void loadNotificationsAndBadges();
  }, [loadReadiness, loadDirectory, loadNotificationsAndBadges]);

  const handleMarkNotificationRead = async (id: string) => {
    await communicationApi.markNotificationRead(id);
    await loadNotificationsAndBadges();
  };

  const handleMarkAllNotificationsRead = async () => {
    await communicationApi.markAllNotificationsRead();
    await loadNotificationsAndBadges();
  };

  const handleOpenNotificationTarget = async (notif: CommunicationNotificationItem) => {
    if (!notif.is_read) {
      await communicationApi.markNotificationRead(notif.id).catch(() => undefined);
      void loadNotificationsAndBadges();
    }
    if (
      notif.target_page === 'admin_documents' ||
      notif.target_page === 'admin_school' ||
      notif.target_page === 'admin_support' ||
      notif.target_page === 'enrollments' ||
      notif.target_page === 'ped_grades_averages' ||
      notif.target_page === 'teacher_documents' ||
      notif.target_page === 'teacher_classes' ||
      notif.target_page === 'teacher_grades'
    ) {
      onNavigate({
        pageId: notif.target_page as SchoolNavTarget['pageId'],
        subTab: notif.target_sub_tab || undefined,
      });
      return;
    }
    if (notif.target_page === 'comm_parents' || notif.target_sub_tab === 'parents') {
      setFocusedParentCommId(notif.target_id || null);
      onSelectSubTab('parents');
    } else if (notif.target_sub_tab === 'announcements') {
      setFocusedAnnouncementId(notif.target_id || null);
      onSelectSubTab('announcements');
    } else if (notif.target_sub_tab === 'messages') {
      setFocusedConversationId(notif.target_id || null);
      onSelectSubTab('messages');
    }
  };

  const tabs = [
    {
      id: 'notifications',
      label: 'Notifications',
      count: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
    },
    { id: 'announcements', label: 'Annonces' },
    {
      id: 'messages',
      label: 'Messages',
      count: unreadMessagesCount > 0 ? unreadMessagesCount : undefined,
    },
    { id: 'parents', label: 'Communications parents' },
  ];

  return (
    <div className="space-y-5">
      <SchoolTabBar
        tabs={tabs}
        activeTab={activeSubTab}
        onChange={(id) => onSelectSubTab(id as CommunicationSubTab)}
      />

      {activeSubTab === 'notifications' && (
        <NotificationsPanel
          notifications={notifications}
          unreadCount={unreadNotificationsCount}
          loading={notifLoading}
          error={notifError}
          overview={overview}
          publishedHomeworkCount={publishedHomeworkCount}
          homeworkLoading={homeworkLoading}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onOpenNotificationTarget={(n) => void handleOpenNotificationTarget(n)}
          onNavigate={onNavigate}
        />
      )}

      {activeSubTab === 'announcements' && (
        <AnnouncementsView
          schoolRole={schoolRole}
          directory={directory}
          focusedAnnouncementId={focusedAnnouncementId}
          onClearFocus={() => setFocusedAnnouncementId(null)}
          onRefreshNotifications={loadNotificationsAndBadges}
        />
      )}

      {activeSubTab === 'messages' && (
        <MessagesView
          currentUserId={currentUserId}
          directory={directory}
          focusedConversationId={focusedConversationId}
          onClearFocus={() => setFocusedConversationId(null)}
          onRefreshNotifications={loadNotificationsAndBadges}
        />
      )}

      {activeSubTab === 'parents' && (
        <ParentCommunicationsView
          schoolName={schoolName}
          schoolRole={schoolRole}
          directory={directory}
          focusedCommId={focusedParentCommId}
          onClearFocus={() => setFocusedParentCommId(null)}
          onRefreshNotifications={loadNotificationsAndBadges}
        />
      )}
    </div>
  );
}
