import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  ChevronRight,
  ClipboardList,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  School,
  Search,
  Sun,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { CERTIFICATIONS, COMPETITIONS, TRAINING_COURSES } from '../data/eiraCatalog';
import { usePortal } from '../context/PortalContext';
import { EiraLogo } from './EiraBrandMark';
import { JoinClassroomModal } from './JoinClassroomModal';
import { PaymentCheckoutModal } from './PaymentCheckoutModal';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutGrid;
  matchPrefixes: string[];
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/app/student/dashboard', icon: LayoutGrid, matchPrefixes: ['/app/student/dashboard'] },
  { label: 'Notifications', to: '/app/notifications', icon: Bell, matchPrefixes: ['/app/notifications'] },
  {
    label: 'Certifications',
    to: '/app/student/certifications',
    icon: BookOpen,
    matchPrefixes: ['/app/student/certifications', '/preview/certification'],
  },
  {
    label: 'Training',
    to: '/app/student/training-assessment',
    icon: ClipboardList,
    matchPrefixes: ['/app/student/training-assessment'],
  },
  {
    label: 'Competition',
    to: '/app/student/competition',
    icon: Trophy,
    matchPrefixes: ['/app/student/competition', '/preview/competition'],
  },
  {
    label: 'Classrooms',
    to: '/app/student/classroom',
    icon: School,
    matchPrefixes: ['/app/student/classroom', '/app/learn', '/app/join-classroom'],
  },
  { label: 'My Certificates', to: '/app/student/certificates', icon: Award, matchPrefixes: ['/app/student/certificates'] },
  { label: 'Profile', to: '/app/student/profile', icon: User, matchPrefixes: ['/app/student/profile'] },
];

function getRouteMeta(pathname: string): { title: string; crumbs: { label: string; to?: string }[] } {
  if (pathname === '/app/student/dashboard') return { title: 'Dashboard', crumbs: [{ label: 'Dashboard' }] };
  if (pathname === '/app/notifications') return { title: 'Notifications', crumbs: [{ label: 'Notifications' }] };
  if (pathname === '/app/student/certifications') return { title: 'Certifications', crumbs: [{ label: 'Certifications' }] };
  if (pathname.startsWith('/preview/certification/')) {
    return {
      title: 'Certification Details',
      crumbs: [
        { label: 'Certifications', to: '/app/student/certifications' },
        { label: 'Program Overview' },
      ],
    };
  }
  if (pathname === '/app/student/training-assessment') return { title: 'Training', crumbs: [{ label: 'Training' }] };
  if (pathname === '/app/student/competition') return { title: 'Competition', crumbs: [{ label: 'Competition' }] };
  if (pathname.startsWith('/preview/competition/')) {
    return {
      title: 'Competition Details',
      crumbs: [
        { label: 'Competition', to: '/app/student/competition' },
        { label: 'Round Overview' },
      ],
    };
  }
  if (pathname === '/app/student/classroom') return { title: 'Classrooms', crumbs: [{ label: 'Classrooms' }] };
  if (pathname.startsWith('/app/join-classroom')) {
    return {
      title: 'Join Classroom',
      crumbs: [
        { label: 'Classrooms', to: '/app/student/classroom' },
        { label: 'Invite Link' },
      ],
    };
  }
  if (pathname === '/app/learn/courses') {
    return {
      title: 'Course Catalog',
      crumbs: [
        { label: 'Classrooms', to: '/app/student/classroom' },
        { label: 'Course Catalog' },
      ],
    };
  }
  if (pathname === '/app/learn/grades') {
    return {
      title: 'My Grades',
      crumbs: [
        { label: 'Classrooms', to: '/app/student/classroom' },
        { label: 'My Grades' },
      ],
    };
  }
  if (pathname === '/app/learn/analytics') {
    return {
      title: 'My Analytics',
      crumbs: [
        { label: 'Classrooms', to: '/app/student/classroom' },
        { label: 'My Analytics' },
      ],
    };
  }
  if (pathname === '/app/student/certificates') return { title: 'My Certificates', crumbs: [{ label: 'My Certificates' }] };
  if (pathname === '/app/student/profile') return { title: 'Profile', crumbs: [{ label: 'Profile' }] };
  return { title: 'EIRA Student Portal', crumbs: [{ label: 'Dashboard' }] };
}

export function AppShell({ children }: { children: ReactNode }) {
  const { state, theme, toggleTheme, toast, logout, markNotificationRead, markAllNotificationsRead } = usePortal();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const notifRef = useRef<HTMLDivElement | null>(null);

  useBodyScrollLock(mobileNavOpen || searchOpen);

  const unreadCount = useMemo(() => state.notifications.filter((n) => !n.read).length, [state.notifications]);
  const routeMeta = useMemo(() => getRouteMeta(location.pathname), [location.pathname]);

  // Fix live portal's stale document.title bug on every route change
  useEffect(() => {
    document.title = `${routeMeta.title} — EIRA Student Portal`;
  }, [routeMeta.title]);

  // Close mobile drawer & popover on navigation
  useEffect(() => {
    setMobileNavOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  // Keyboard shortcuts: Ctrl/Cmd+K for quick jump, Escape to close overlays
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

  // Outside click closes notifications popover
  useEffect(() => {
    if (!notifOpen) return;
    const onDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [notifOpen]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const items: { label: string; group: string; to: string }[] = [
      ...NAV_ITEMS.map((n) => ({ label: n.label, group: 'Navigation', to: n.to })),
      ...CERTIFICATIONS.map((c) => ({
        label: c.title,
        group: 'Certifications',
        to: `/preview/certification/${c.id}`,
      })),
      ...TRAINING_COURSES.map((t) => ({
        label: t.title,
        group: t.kind === 'training' ? 'Training' : 'Online Review',
        to: '/app/student/training-assessment',
      })),
      ...COMPETITIONS.map((comp) => ({
        label: `${comp.title} (${comp.gradeBand})`,
        group: 'Competitions',
        to: `/preview/competition/${comp.id}`,
      })),
    ];
    if (!q) return items.slice(0, 8);
    return items.filter((item) => item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)).slice(0, 10);
  }, [searchQuery]);

  const isActiveNav = (item: NavItem) => {
    const fromTraining = location.search.includes('source=training');
    if (fromTraining && item.to === '/app/student/training-assessment') return true;
    if (fromTraining && item.to === '/app/student/certifications') return false;
    return item.matchPrefixes.some((prefix) => location.pathname.startsWith(prefix));
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--eira-surface)]">
      <div className="flex h-14 items-center justify-between border-b border-[var(--eira-hairline)] px-4">
        <Link to="/app/student/dashboard" aria-label="EIRA Student Dashboard Home" className="focus:outline-none">
          <EiraLogo />
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-md p-1.5 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)] hover:text-[var(--eira-ink)] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Student portal navigation" className="flex-1 overflow-y-auto px-2.5 py-3">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActiveNav(item);
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`group relative flex items-center justify-between rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--eira-accent-soft)] text-[var(--eira-accent)]'
                      : 'text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]/80 hover:text-[var(--eira-ink)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[var(--eira-accent)]' : 'text-[var(--eira-ink-muted)] group-hover:text-[var(--eira-ink)]'
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.label === 'Notifications' && unreadCount > 0 && (
                    <span className="tabular-nums rounded-full bg-[var(--eira-accent)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                      {unreadCount}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-[var(--eira-hairline)] p-3">
        <a
          href={import.meta.env.DEV ? 'http://localhost:5173/?entered=1' : '../?entered=1'}
          className="mb-1.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[var(--eira-ink-soft)] transition-colors hover:bg-[var(--eira-raised)]/70 hover:text-[var(--eira-ink)]"
        >
          <ArrowLeft className="h-4 w-4 shrink-0 text-[var(--eira-ink-muted)]" />
          <span>Back to Landing</span>
        </a>
        <Link
          to="/app/student/profile"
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
            <span className="block truncate text-[11px] text-[var(--eira-ink-muted)]">
              Student account
            </span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/auth', { replace: true });
          }}
          className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[var(--eira-danger)] transition-colors hover:bg-[var(--eira-raised)]/70"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--eira-canvas)] text-[var(--eira-ink)]">
      {/* Desktop fixed left rail */}
      <aside className="hidden w-60 shrink-0 border-r border-[var(--eira-hairline)] lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex touch-none overscroll-none lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#071021]/65 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] overscroll-contain border-r border-[var(--eira-hairline)] shadow-2xl">
            {sidebarContent}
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
                    <Link
                      to={crumb.to}
                      className="truncate text-[var(--eira-ink-muted)] transition-colors hover:text-[var(--eira-ink)]"
                    >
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
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/70 px-2.5 py-1.5 text-xs text-[var(--eira-ink-muted)] transition-colors hover:border-[var(--eira-hairline-strong)] hover:text-[var(--eira-ink)]"
              aria-label="Quick search"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Jump to program or route</span>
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
                className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] transition-colors hover:border-[var(--eira-hairline-strong)] hover:text-[var(--eira-ink)]"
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
                        No updates yet. Exam results, classroom invites, and access codes appear here.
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
                          className="block w-full cursor-pointer px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--eira-raised)]/60"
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
                      Open all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] transition-colors hover:border-[var(--eira-hairline-strong)] hover:text-[var(--eira-ink)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      {/* Quick Search / Command Palette */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center touch-none overscroll-none bg-[#071021]/65 px-4 pt-16 backdrop-blur-[2px] sm:pt-20"
          role="dialog"
          aria-modal="true"
          aria-label="Quick navigation search"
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
                placeholder="Search certifications, competitions, training, or pages..."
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
              {searchResults.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-[var(--eira-ink-muted)]">
                  No matching pages or programs.
                </p>
              ) : (
                searchResults.map((res) => (
                  <button
                    key={`${res.group}-${res.label}`}
                    type="button"
                    onClick={() => {
                      navigate(res.to);
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left text-sm transition-colors hover:bg-[var(--eira-raised)]/70"
                  >
                    <span className="truncate font-medium text-[var(--eira-ink)]">{res.label}</span>
                    <span className="ml-3 shrink-0 rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px] text-[var(--eira-ink-muted)]">
                      {res.group}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <JoinClassroomModal />
      <PaymentCheckoutModal />

      {/* Toast notification */}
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
