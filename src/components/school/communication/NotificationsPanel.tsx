import { useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCheck,
  ExternalLink,
  Megaphone,
  MessageSquare,
  NotebookPen,
  Users,
} from 'lucide-react';
import type { CommunicationNotificationItem } from '../../../types/communication';
import type { OverviewResponse, SchoolNavTarget } from '../../../types/schoolApp';
import { HarmonizedStatCard } from '../ui/SchoolUiPrimitives';
import { formatDateTimeFr } from './FormattedText';

interface NotificationsPanelProps {
  notifications: CommunicationNotificationItem[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  overview: OverviewResponse | null;
  publishedHomeworkCount: number;
  homeworkLoading: boolean;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenNotificationTarget: (notif: CommunicationNotificationItem) => void;
  onNavigate: (target: SchoolNavTarget) => void;
}

const TYPE_META: Record<
  CommunicationNotificationItem['type'],
  { label: string; icon: typeof Bell; toneClass: string }
> = {
  announcement_published: {
    label: 'Annonce publiée',
    icon: Megaphone,
    toneClass: 'text-[#2563EB]',
  },
  message_received: {
    label: 'Nouveau message',
    icon: MessageSquare,
    toneClass: 'text-emerald-700',
  },
  message_reply: {
    label: 'Réponse message',
    icon: MessageSquare,
    toneClass: 'text-emerald-700',
  },
  parent_communication_sent: {
    label: 'Communication parent',
    icon: Users,
    toneClass: 'text-slate-700',
  },
  parent_communication_failed: {
    label: 'Échec d’envoi parent',
    icon: AlertCircle,
    toneClass: 'text-red-600',
  },
};

export function NotificationsPanel({
  notifications,
  unreadCount,
  loading,
  error,
  overview,
  publishedHomeworkCount,
  homeworkLoading,
  onMarkRead,
  onMarkAllRead,
  onOpenNotificationTarget,
  onNavigate,
}: NotificationsPanelProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [busyAll, setBusyAll] = useState(false);

  const todayAbsences = overview?.kpis.todayAbsences ?? 0;
  const todayLate = overview?.kpis.todayLate ?? 0;

  const visibleNotifications =
    filterMode === 'unread' ? notifications.filter((n) => !n.is_read) : notifications;

  const handleMarkAll = async () => {
    setBusyAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setBusyAll(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <HarmonizedStatCard
          label="Absences / retards enregistrés aujourd’hui"
          value={todayAbsences + todayLate}
          detail={`${todayAbsences} absence(s) · ${todayLate} retard(s) journalisés`}
          icon={Bell}
          tone={todayAbsences > 0 ? 'warning' : 'default'}
          onClick={() => onNavigate({ pageId: 'attendance' })}
        />
        <HarmonizedStatCard
          label="Devoirs publiés prêts pour le portail"
          value={homeworkLoading ? '—' : publishedHomeworkCount}
          detail="Visibilité parentale préparée en base"
          icon={NotebookPen}
          tone="accent"
          onClick={() => onNavigate({ pageId: 'ped_homework' })}
        />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900">
              Centre de notifications
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {unreadCount} notification(s) non lue(s) sur {notifications.length} enregistrée(s)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                  filterMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Toutes ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('unread')}
                className={`px-3 py-1 rounded-md font-medium cursor-pointer ${
                  filterMode === 'unread' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Non lues ({unreadCount})
              </button>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busyAll}
                onClick={() => void handleMarkAll()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Tout marquer comme lu</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="px-6 py-4 bg-red-50 border-b border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Chargement des notifications...
          </div>
        ) : visibleNotifications.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Bell className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-xs font-medium text-slate-700">
              {filterMode === 'unread'
                ? 'Aucune notification non lue.'
                : 'Aucune notification enregistrée pour le moment.'}
            </p>
            <p className="text-[11px] text-slate-500 max-w-md mx-auto">
              Les nouvelles annonces publiées, messages reçus et suivis de communications parents
              apparaîtront ici en temps réel.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visibleNotifications.map((n) => {
              const meta = TYPE_META[n.type] || TYPE_META.announcement_published;
              const Icon = meta.icon;
              return (
                <li
                  key={n.id}
                  className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    n.is_read ? 'bg-white' : 'bg-blue-50/40'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg border border-slate-200 bg-white flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className={`w-4 h-4 ${meta.toneClass}`} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className={`font-medium ${meta.toneClass}`}>{meta.label}</span>
                        <span className="text-slate-300">•</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {formatDateTimeFr(n.created_at)}
                        </span>
                        {!n.is_read && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#2563EB]">
                            Non lue
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-slate-900 truncate">{n.title}</p>
                      <p className="text-xs text-slate-600 leading-relaxed">{n.description}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={() => void onMarkRead(n.id)}
                        className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Marquer lu
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenNotificationTarget(n)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                    >
                      <span>Ouvrir</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
