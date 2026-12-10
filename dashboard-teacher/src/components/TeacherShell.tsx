import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  Building2,
  ChevronRight,
  ClipboardList,
  Layers,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  School,
  Search,
  Sun,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { TEACHER_CERTIFICATIONS } from '../data/teacherCatalog';
import { useTeacher } from '../context/TeacherContext';
import { EiraLogo } from './EiraBrandMark';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { PaymentCheckoutModal } from './PaymentCheckoutModal';

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutGrid;
  matchPrefixes: string[];
}

const TEACHER_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/app/teacher/dashboard', icon: LayoutGrid, matchPrefixes: ['/app/teacher/dashboard'] },
  {
    label: 'Certifications',
    to: '/app/teacher/certifications',
    icon: BookOpen,
    matchPrefixes: ['/app/teacher/certifications', '/app/certifications'],
  },
  {
    label: 'Training',
    to: '/app/teacher/training-assessment',
    icon: ClipboardList,
    matchPrefixes: ['/app/teacher/training-assessment'],
  },
  {
    label: 'Competition',
    to: '/app/teacher/competition',
    icon: Trophy,
    matchPrefixes: ['/app/teacher/competition'],
  },
  {
    label: 'Classrooms',
    to: '/app/teacher/enrollments',
    icon: School,
    matchPrefixes: ['/app/teacher/enrollments'],
  },
  { label: 'LMS', to: '/app/teacher/lms', icon: Layers, matchPrefixes: ['/app/teacher/lms'] },
  {
    label: 'Certificates',
    to: '/app/teacher/certificates',
    icon: Award,
    matchPrefixes: ['/app/teacher/certificates'],
  },
  { label: 'Profile', to: '/app/teacher/profile', icon: User, matchPrefixes: ['/app/teacher/profile'] },
  {
    label: 'Organization',
    to: '/app/teacher/organization',
    icon: Building2,
    matchPrefixes: ['/app/teacher/organization'],
  },
  {
    label: 'Payments',
    to: '/app/teacher/payments',
    icon: Receipt,
    matchPrefixes: ['/app/teacher/payments'],
  },
];

function getRouteMeta(pathname: string): { title: string; crumbs: { label: string; to?: string }[] } {
  if (pathname === '/app/teacher/dashboard') return { title: 'Dashboard', crumbs: [{ label: 'Dashboard' }] };
  if (pathname === '/app/teacher/certifications') return { title: 'Certifications', crumbs: [{ label: 'Certifications' }] };
  if (pathname.startsWith('/app/certifications/')) {
    return {
      title: 'Certification Details',
      crumbs: [
        { label: 'Certifications', to: '/app/teacher/certifications' },
        { label: 'Exam Details' },
      ],
    };
  }
  if (pathname === '/app/teacher/training-assessment') return { title: 'Training', crumbs: [{ label: 'Training' }] };
  if (pathname === '/app/teacher/competition') return { title: 'Competition', crumbs: [{ label: 'Competition' }] };
  if (pathname === '/app/teacher/enrollments') return { title: 'Classrooms', crumbs: [{ label: 'Classrooms' }] };
  if (pathname === '/app/teacher/lms') return { title: 'LMS', crumbs: [{ label: 'LMS' }] };
  if (pathname === '/app/teacher/certificates') return { title: 'Certificates', crumbs: [{ label: 'Certificates' }] };
  if (pathname === '/app/teacher/profile') return { title: 'Profile', crumbs: [{ label: 'Profile' }] };
  if (pathname === '/app/teacher/organization') return { title: 'Organization', crumbs: [{ label: 'Organization' }] };
  if (pathname === '/app/teacher/payments') return { title: 'Payment Verification', crumbs: [{ label: 'Payments' }] };
  if (pathname === '/app/notifications') return { title: 'Notifications', crumbs: [{ label: 'Notifications' }] };
  return { title: 'Teacher Portal', crumbs: [{ label: 'Dashboard' }] };
}

export function TeacherShell({ children }: { children: ReactNode }) {
  const { state, theme, toggleTheme, toast, logout, markNotificationRead, markAllNotificationsRead } = useTeacher();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const notifRef = useRef<HTMLDivElement | null>(null);

  useBodyScrollLock(mobileNavOpen || searchOpen);

  const unreadCount = useMemo(() => state.notifications.filter((n) => !n.read).length, [state.notifications]);
  const routeMeta = useMemo(() => getRouteMeta(location.pathname), [location.pathname]);

  useEffect(() => {
    document.title = `${routeMeta.title} — EIRA Teacher Portal`;
  }, [routeMeta.title]);

  useEffect(() => {
    setMobileNavOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!notifOpen) return;
    const onDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [notifOpen]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = [
      ...TEACHER_NAV.map((n) => ({ label: n.label, group: 'Navigation', to: n.to })),
      { label: 'Notifications', group: 'Navigation', to: '/app/notifications' },
      ...state.classrooms.map((c) => ({ label: `${c.name} (${c.code})`, group: 'Classroom', to: '/app/teacher/enrollments' })),
      ...TEACHER_CERTIFICATIONS.map((c) => ({ label: c.title, group: 'Certification', to: `/app/certifications/${c.id}` })),
    ];
    if (!q) return list.slice(0, 9);
    return list.filter((x) => x.label.toLowerCase().includes(q) || x.group.toLowerCase().includes(q)).slice(0, 10);
  }, [searchQuery, state.classrooms]);

  const renderSidebar = (isCompact: boolean, isMobile = false) => (
    <div className="flex h-full flex-col bg-[var(--eira-surface)]">
      <div className="flex h-14 items-center justify-between border-b border-[var(--eira-hairline)] px-3.5">
        <Link to="/app/teacher/dashboard" aria-label="EIRA Teacher Portal Home">
          <EiraLogo compact={isCompact} />
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-md p-1.5 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={isCompact ? 'Expand sidebar' : 'Collapse sidebar to icon rail'}
            title={isCompact ? 'Expand sidebar' : 'Collapse to icon rail'}
            className="cursor-pointer rounded-md p-1.5 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)] hover:text-[var(--eira-ink)]"
          >
            {isCompact ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav aria-label="Teacher portal navigation" className="flex-1 overflow-y-auto px-2 py-3">
        <ul className="space-y-0.5">
          {TEACHER_NAV.map((item) => {
            const Icon = item.icon;
            const active = item.matchPrefixes.some((p) => location.pathname.startsWith(p));
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  title={isCompact ? item.label : undefined}
                  aria-current={active ? 'page' : undefined}
                  className={`group flex items-center rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-colors ${
                    isCompact ? 'justify-center' : 'gap-2.5'
                  } ${
                    active
                      ? 'bg-[var(--eira-accent-soft)] text-[var(--eira-accent)]'
                      : 'text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]/80 hover:text-[var(--eira-ink)]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[var(--eira-accent)]' : 'text-[var(--eira-ink-muted)] group-hover:text-[var(--eira-ink)]'
                    }`}
                  />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-[var(--eira-hairline)] p-2.5">
        <a
          href={import.meta.env.DEV ? 'http://localhost:5173/?entered=1' : '../?entered=1'}
          title={isCompact ? 'Back to Landing' : undefined}
          className={`mb-1 flex w-full items-center rounded-lg px-2.5 py-2 text-[13px] font-medium text-[var(--eira-ink-soft)] transition-colors hover:bg-[var(--eira-raised)]/70 hover:text-[var(--eira-ink)] ${
            isCompact ? 'justify-center' : 'gap-2'
          }`}
        >
          <ArrowLeft className="h-4 w-4 shrink-0 text-[var(--eira-ink-muted)]" />
          {!isCompact && <span>Back to Landing</span>}
        </a>
        {!isCompact && (
          <Link
            to="/app/teacher/profile"
            className="flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors hover:bg-[var(--eira-raised)]/70"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--eira-blue-soft)] font-display text-xs font-semibold text-[var(--eira-blue)]">
              {state.profile.fullName
                .split(' ')
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-[var(--eira-ink)]">
                {state.profile.fullName}
              </span>
              <span className="block truncate text-[11px] text-[var(--eira-ink-muted)]">Teacher account</span>
            </span>
          </Link>
        )}
        <button
          type="button"
          title={isCompact ? 'Sign out' : undefined}
          onClick={() => {
            logout();
            navigate('/auth', { replace: true });
          }}
          className={`mt-1 flex w-full cursor-pointer items-center rounded-lg px-2.5 py-2 text-[13px] font-medium text-[var(--eira-danger)] transition-colors hover:bg-[var(--eira-raised)]/70 ${
            isCompact ? 'justify-center' : 'gap-2'
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!isCompact && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--eira-canvas)] text-[var(--eira-ink)]">
      {/* Desktop collapsible sidebar (240px expanded / 68px icon rail) */}
      <aside
        className={`hidden shrink-0 border-r border-[var(--eira-hairline)] transition-[width] duration-200 lg:sticky lg:top-0 lg:block lg:h-screen ${
          collapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        {renderSidebar(collapsed, false)}
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex touch-none overscroll-none lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="fixed inset-0 bg-[#071021]/65 backdrop-blur-[2px]" onClick={() => setMobileNavOpen(false)} />
          <div className="relative z-10 h-full w-72 max-w-[85vw] overscroll-contain border-r border-[var(--eira-hairline)] shadow-2xl">
            {renderSidebar(false, true)}
          </div>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--eira-hairline)] bg-[var(--eira-surface)]/92 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="rounded-md p-1.5 text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              {routeMeta.crumbs.map((crumb, idx) => (
                <span key={crumb.label} className="flex min-w-0 items-center gap-1.5">
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--eira-ink-muted)]" />}
                  {crumb.to ? (
                    <Link to={crumb.to} className="truncate text-[var(--eira-ink-muted)] hover:text-[var(--eira-ink)]">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="truncate font-medium text-[var(--eira-ink)]">{crumb.label}</span>
                  )}
                </span>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={import.meta.env.DEV ? 'http://localhost:5173/?entered=1' : '../?entered=1'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--eira-ink-soft)] transition-colors hover:border-[var(--eira-hairline-strong)] hover:text-[var(--eira-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Landing</span>
            </a>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Quick search"
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/70 px-2.5 py-1.5 text-xs text-[var(--eira-ink-muted)] hover:border-[var(--eira-hairline-strong)] hover:text-[var(--eira-ink)]"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Jump to room or page</span>
              <kbd className="hidden rounded border border-[var(--eira-hairline)] bg-[var(--eira-surface)] px-1.5 py-0.5 font-mono text-[10px] sm:inline">
                Ctrl K
              </kbd>
            </button>

            {/* Notifications popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
                className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] hover:border-[var(--eira-hairline-strong)] hover:text-[var(--eira-ink)]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--eira-accent)]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] shadow-lg">
                  <div className="flex items-center justify-between border-b border-[var(--eira-hairline)] px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-[var(--eira-ink)]">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="cursor-pointer text-xs font-medium text-[var(--eira-blue)] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[var(--eira-hairline)]">
                    {state.notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-[var(--eira-ink-muted)]">
                        All caught up. Organization, classroom, and student submission updates appear here.
                      </div>
                    ) : (
                      state.notifications.slice(0, 5).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.id);
                            if (n.actionPath) navigate(n.actionPath);
                            setNotifOpen(false);
                          }}
                          className="block w-full cursor-pointer px-3.5 py-2.5 text-left hover:bg-[var(--eira-raised)]/60"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[var(--eira-ink)]">{n.title}</span>
                            {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--eira-accent)]" />}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] text-[var(--eira-ink-muted)]">{n.detail}</p>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-[var(--eira-hairline)] px-3.5 py-2">
                    <Link
                      to="/app/notifications"
                      className="block text-center text-xs font-medium text-[var(--eira-blue)] hover:underline"
                    >
                      View all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] hover:border-[var(--eira-hairline-strong)] hover:text-[var(--eira-ink)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>

      {/* Quick Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center touch-none overscroll-none bg-[#071021]/65 px-4 pt-16 backdrop-blur-[2px] sm:pt-20"
          role="dialog"
          aria-modal="true"
          aria-label="Quick search"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden overscroll-contain rounded-xl border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--eira-hairline)] px-3.5 py-3">
              <Search className="h-4 w-4 text-[var(--eira-ink-muted)]" />
              <input
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to classrooms, LMS, certifications, or pages..."
                className="w-full bg-transparent text-sm text-[var(--eira-ink)] placeholder:text-[var(--eira-ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="rounded p-1 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-[var(--eira-hairline)]">
              {searchResults.map((res) => (
                <button
                  key={`${res.group}-${res.label}`}
                  type="button"
                  onClick={() => {
                    navigate(res.to);
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left text-sm hover:bg-[var(--eira-raised)]/70"
                >
                  <span className="truncate font-medium text-[var(--eira-ink)]">{res.label}</span>
                  <span className="ml-3 shrink-0 rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px] text-[var(--eira-ink-muted)]">
                    {res.group}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <PaymentCheckoutModal />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-ink)] px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:bg-[var(--eira-raised)] dark:text-[var(--eira-ink)]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
