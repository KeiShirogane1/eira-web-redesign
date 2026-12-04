import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, LayoutDashboard, LogOut, Menu, Moon, Sun, X } from 'lucide-react';

const HIDE_OFFSET_PX = 80;
const SCROLL_DELTA_PX = 8;
const PROGRAMMATIC_SCROLL_LOCK_MS = 900;

export interface UserSession {
  name: string;
  email: string;
  role: 'Student' | 'Educator';
  enrolledIds: string[];
}

interface NavbarProps {
  darkMode: boolean;
  onToggleDark: () => void;
  onScrollTo: (sectionId: string) => void;
  onReplayStory: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onOpenDashboard: () => void;
  onLogout: () => void;
  user: UserSession | null;
}

export function Navbar({
  darkMode,
  onToggleDark,
  onScrollTo,
  onReplayStory,
  onOpenAuth,
  onOpenDashboard,
  onLogout,
  user,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [hidden, setHidden] = useState(false);

  const lastScrollYRef = useRef(0);
  const scrollLockUntilRef = useRef(0);

  useEffect(() => {
    lastScrollYRef.current = Math.max(window.scrollY, 0);
    let rafId: number | null = null;

    const updateVisibility = () => {
      rafId = null;
      const currentY = Math.max(window.scrollY, 0);

      if (currentY <= HIDE_OFFSET_PX || performance.now() < scrollLockUntilRef.current) {
        setHidden(false);
        lastScrollYRef.current = currentY;
        return;
      }

      const delta = currentY - lastScrollYRef.current;
      if (Math.abs(delta) < SCROLL_DELTA_PX) {
        return;
      }

      setHidden(delta > 0);
      lastScrollYRef.current = currentY;
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateVisibility);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  const lockNavbarVisible = () => {
    scrollLockUntilRef.current = performance.now() + PROGRAMMATIC_SCROLL_LOCK_MS;
    lastScrollYRef.current = Math.max(window.scrollY, 0);
    setHidden(false);
  };

  const handleSection = (id: string) => {
    lockNavbarVisible();
    setMobileOpen(false);
    onScrollTo(id);
  };

  const handleReplayStory = () => {
    setMobileOpen(false);
    onReplayStory();
  };

  const isHidden = hidden && !mobileOpen;

  return (
    <header
      className={`sticky top-0 z-40 h-16 w-full border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/92 backdrop-blur-md transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none focus-within:translate-y-0 ${
        isHidden ? '-translate-y-full' : 'translate-y-0'
      }`}
    >
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          type="button"
          onClick={() => handleSection('hero')}
          className="flex items-center gap-3 rounded-lg py-1 text-left transition-opacity duration-150 hover:opacity-90"
          aria-label="EIRA Academy, back to top"
        >
          {!logoError ? (
            <img
              src={
                darkMode
                  ? 'https://eira.erovoutika.ph/eiraLogoWhite.png'
                  : 'https://eira.erovoutika.ph/eiralogo.png'
              }
              alt="EIRA Academy"
              onError={() => setLogoError(true)}
              className="h-7 w-auto object-contain"
            />
          ) : (
            <span className="font-display text-lg font-medium tracking-tight text-[var(--sc-ink)]">
              EIRA
            </span>
          )}
          <span className="hidden border-l border-[var(--sc-hairline-strong)] pl-3 text-xs text-[var(--sc-ink-muted)] sm:inline-block">
            Erovoutika Academy
          </span>
        </button>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
          <button
            type="button"
            onClick={handleReplayStory}
            className="inline-flex h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
          >
            Story
          </button>
          <button
            type="button"
            onClick={() => handleSection('story')}
            className="inline-flex h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
          >
            How it works
          </button>
          <button
            type="button"
            onClick={() => handleSection('tracks')}
            className="inline-flex h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
          >
            Certifications
          </button>
          <button
            type="button"
            onClick={() => handleSection('partners')}
            className="inline-flex h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
          >
            Network
          </button>
          <button
            type="button"
            onClick={() => handleSection('contact')}
            className="inline-flex h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
          >
            Contact
          </button>
          <a
            href="https://robocrabs.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1 rounded-lg px-3 text-sm whitespace-nowrap text-[var(--sc-ink-muted)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
          >
            CRABS
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </a>
        </nav>

        {/* Quiet Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--sc-hairline)] bg-[var(--sc-surface)] text-[var(--sc-ink-soft)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)] hover:text-[var(--sc-ink)] active:scale-[0.97]"
          >
            {darkMode ? (
              <Sun className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>

          {user ? (
            <div className="hidden items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={onOpenDashboard}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--sc-accent)] px-4 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98]"
              >
                <LayoutDashboard className="h-4 w-4" strokeWidth={1.5} />
                Dashboard
              </button>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--sc-hairline)] text-[var(--sc-ink-soft)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)] hover:text-[var(--sc-ink)]"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="inline-flex h-9 items-center rounded-lg bg-[var(--sc-accent)] px-4 text-sm font-medium whitespace-nowrap text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98]"
              >
                Start free trial
              </button>
            </div>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => {
              setHidden(false);
              lastScrollYRef.current = Math.max(window.scrollY, 0);
              setMobileOpen((prev) => !prev);
            }}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--sc-hairline)] bg-[var(--sc-surface)] text-[var(--sc-ink)] lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Menu className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-4 py-4 lg:hidden">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={handleReplayStory}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              Story
            </button>
            <button
              type="button"
              onClick={() => handleSection('story')}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={() => handleSection('tracks')}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              Certifications
            </button>
            <button
              type="button"
              onClick={() => handleSection('partners')}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              Network
            </button>
            <button
              type="button"
              onClick={() => handleSection('contact')}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              Contact
            </button>
            <a
              href="https://robocrabs.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[44px] items-center justify-between rounded-lg px-3 text-sm text-[var(--sc-ink-soft)] hover:bg-[var(--sc-raised)]"
            >
              <span>CRABS</span>
              <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
            </a>
          </div>

          <div className="mt-4 flex gap-2.5 border-t border-[var(--sc-hairline)] pt-4">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenDashboard();
                  }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-[var(--sc-accent)] px-4 text-sm font-medium text-[var(--sc-accent-ink)]"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onLogout();
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--sc-hairline)] px-4 text-sm text-[var(--sc-ink)]"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth('login');
                  }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-[var(--sc-hairline)] px-4 text-sm text-[var(--sc-ink)]"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth('signup');
                  }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-[var(--sc-accent)] px-4 text-sm font-medium text-[var(--sc-accent-ink)]"
                >
                  Start free trial
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
