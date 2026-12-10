import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import type { NotificationItem } from '../types/eira';

type FilterTab = 'all' | 'unread' | 'classroom' | 'exam';

export function NotificationsPage() {
  const { state, markNotificationRead, markAllNotificationsRead, showToast } = usePortal();
  const [filter, setFilter] = useState<FilterTab>('all');

  const unreadCount = state.notifications.filter((n) => !n.read).length;

  const filtered = state.notifications.filter((n: NotificationItem) => {
    if (filter === 'unread') return !n.read;
    if (filter === 'classroom') return n.category === 'classroom';
    if (filter === 'exam') return n.category === 'exam' || n.category === 'certificate';
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Notifications</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            {unreadCount === 0
              ? 'You are all caught up.'
              : `${unreadCount} unread update${unreadCount === 1 ? '' : 's'} across your classrooms and exams.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
          <button
            type="button"
            onClick={() => showToast('Notifications synced')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--eira-hairline)] pb-3">
        {(
          [
            { id: 'all', label: `All (${state.notifications.length})` },
            { id: 'unread', label: `Unread (${unreadCount})` },
            { id: 'classroom', label: 'Classrooms' },
            { id: 'exam', label: 'Exams & access' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === tab.id
                ? 'bg-[var(--eira-ink)] text-white dark:bg-[var(--eira-blue)] dark:text-[#071021]'
                : 'text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Feed */}
      <section className="overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)]">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <Bell className="h-6 w-6 text-[var(--eira-ink-muted)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--eira-ink)]">No notifications to show</p>
            <p className="mt-1 max-w-md text-xs text-[var(--eira-ink-muted)]">
              Teacher announcements, graded sample exams, access code activations, and classroom updates will appear here.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                to="/app/student/classroom"
                className="rounded-lg border border-[var(--eira-hairline-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
              >
                Go to Classrooms
              </Link>
              <Link
                to="/app/student/certifications"
                className="rounded-lg bg-[var(--eira-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
              >
                Browse Certifications
              </Link>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--eira-hairline)]">
            {filtered.map((item) => (
              <li
                key={item.id}
                className={`flex flex-wrap items-start justify-between gap-4 px-5 py-4 ${
                  item.read ? '' : 'bg-[var(--eira-blue-soft)]/35'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {!item.read && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--eira-accent)]" />}
                    <p className="text-sm font-semibold text-[var(--eira-ink)]">{item.title}</p>
                    <span className="rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px] capitalize text-[var(--eira-ink-muted)]">
                      {item.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--eira-ink-soft)]">{item.detail}</p>
                  <p className="tabular-nums mt-1.5 font-mono text-[11px] text-[var(--eira-ink-muted)]">
                    {new Date(item.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {item.actionPath && (
                    <Link
                      to={item.actionPath}
                      onClick={() => markNotificationRead(item.id)}
                      className="rounded-lg border border-[var(--eira-hairline-strong)] px-3 py-1.5 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                    >
                      {item.actionLabel ?? 'Open'}
                    </Link>
                  )}
                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(item.id)}
                      className="cursor-pointer text-xs font-medium text-[var(--eira-blue)] hover:underline"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
