import { useState } from 'react';
import {
  ArrowUpRight,
  Gamepad2,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { VirtualArenaModal } from './VirtualArenaModal';

export interface UserSession {
  name: string;
  email: string;
  role: 'Student' | 'Educator';
  enrolledIds: string[];
}

interface NavbarProps {
  darkMode: boolean;
  activeSection?: string;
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
  activeSection = 'hero',
  onToggleDark,
  onScrollTo,
  onReplayStory,
  onOpenAuth,
  onOpenDashboard,
  onLogout,
  user,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [arenaOpen, setArenaOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const handleSection = (id: string) => {
    setMobileOpen(false);
    onScrollTo(id);
  };

  const handleReplayStory = () => {
    setMobileOpen(false);
    onReplayStory();
  };

  return (
    <header
      data-eira-navbar
      className="fixed inset-x-0 top-0 z-40 h-16 w-full border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)]/82 backdrop-blur-md transition-colors duration-200"
    >
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        {/* Brand — Elevated EIRA / Erovoutika Credit Lockup */}
        <button
          type="button"
          onClick={() => handleSection('hero')}
          className="group flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-xl py-1 pr-2 text-left transition-opacity duration-150 hover:opacity-95 sm:gap-3"
          aria-label="Erovoutika International Robotics Academy, back to top"
        >
          <span className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/90 px-2 shadow-xs transition-colors duration-150 group-hover:border-[var(--sc-accent)]/60 sm:h-10 sm:px-2.5">
            {!logoError ? (
              <img
                src={
                  darkMode
                    ? 'https://eira.erovoutika.ph/eiraLogoWhite.png'
                    : 'https://eira.erovoutika.ph/eiralogo.png'
                }
                alt="EIRA — Erovoutika International Robotics Academy"
                onError={() => setLogoError(true)}
                className="h-6 w-auto object-contain sm:h-7"
              />
            ) : (
              <span className="font-display text-base font-semibold tracking-tight text-[var(--sc-ink)]">
                EIRA
              </span>
            )}
          </span>
          <span className="flex shrink-0 flex-col whitespace-nowrap leading-none">
            <span className="font-display text-xs font-semibold tracking-tight text-[var(--sc-ink)] sm:text-sm">
              Erovoutika <span className="hidden 2xl:inline">International Academy</span>
            </span>
            <span className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.11em] text-[var(--sc-accent)] sm:text-[10px]">
              Robotics &amp; Automation
            </span>
          </span>
        </button>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-0.5 lg:flex 2xl:gap-1" aria-label="Primary navigation">
          <button
            type="button"
            onClick={handleReplayStory}
            className="inline-flex h-9 cursor-pointer items-center rounded-lg px-1.5 text-[13px] whitespace-nowrap text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)] 2xl:px-2.5 2xl:text-sm"
          >
            3D Story
          </button>
          <button
            type="button"
            onClick={() => handleSection('fleet')}
            className={`inline-flex h-9 cursor-pointer items-center rounded-lg px-1.5 text-[13px] whitespace-nowrap transition-colors duration-150 2xl:px-2.5 2xl:text-sm ${
              activeSection === 'fleet' || activeSection === 'lab'
                ? 'bg-[var(--sc-surface)] font-medium text-[var(--sc-accent)]'
                : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
            }`}
          >
            Robots &amp; Labs
          </button>
          <button
            type="button"
            onClick={() => handleSection('how-it-works')}
            className={`inline-flex h-9 cursor-pointer items-center rounded-lg px-1.5 text-[13px] whitespace-nowrap transition-colors duration-150 2xl:px-2.5 2xl:text-sm ${
              activeSection === 'how-it-works'
                ? 'bg-[var(--sc-surface)] font-medium text-[var(--sc-accent)]'
                : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
            }`}
          >
            How It Works
          </button>
          <button
            type="button"
            onClick={() => handleSection('catalog')}
            className={`inline-flex h-9 cursor-pointer items-center rounded-lg px-1.5 text-[13px] whitespace-nowrap transition-colors duration-150 2xl:px-2.5 2xl:text-sm ${
              activeSection === 'catalog' || activeSection === 'credentials'
                ? 'bg-[var(--sc-surface)] font-medium text-[var(--sc-accent)]'
                : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
            }`}
          >
            Programs
          </button>
          <button
            type="button"
            onClick={() => handleSection('partners')}
            className={`inline-flex h-9 cursor-pointer items-center rounded-lg px-1.5 text-[13px] whitespace-nowrap transition-colors duration-150 2xl:px-2.5 2xl:text-sm ${
              activeSection === 'partners' || activeSection === 'ecosystem' || activeSection === 'community'
                ? 'bg-[var(--sc-surface)] font-medium text-[var(--sc-accent)]'
                : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
            }`}
          >
            Network
          </button>
          <button
            type="button"
            onClick={() => handleSection('contact')}
            className={`inline-flex h-9 cursor-pointer items-center rounded-lg px-1.5 text-[13px] whitespace-nowrap transition-colors duration-150 2xl:px-2.5 2xl:text-sm ${
              activeSection === 'contact'
                ? 'bg-[var(--sc-surface)] font-medium text-[var(--sc-accent)]'
                : 'text-[var(--sc-ink-soft)] hover:text-[var(--sc-ink)]'
            }`}
          >
            Contact
          </button>
          <button
            type="button"
            onClick={() => setArenaOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={arenaOpen}
            className="group relative inline-flex h-9 cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg border border-[#F05A1A]/50 bg-[#F05A1A]/12 px-2.5 text-[13px] font-semibold whitespace-nowrap text-[#F05A1A] shadow-[0_0_0_rgba(240,90,26,0)] transition-all duration-200 hover:-translate-y-[1px] hover:border-[#F05A1A] hover:bg-[#F05A1A]/20 hover:text-white hover:shadow-[0_6px_22px_rgba(240,90,26,0.28)] active:scale-[0.97] 2xl:px-3.5 2xl:text-sm"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/15 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
            />
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F05A1A] opacity-65" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#F05A1A]" />
            </span>
            <Gamepad2 className="relative h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:rotate-[-8deg] group-hover:scale-110" strokeWidth={1.9} />
            <span className="relative">Virtual Games</span>
          </button>
          <a
            href="https://robocrabs.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1 rounded-lg px-1.5 text-[13px] whitespace-nowrap text-[var(--sc-ink-muted)] transition-colors duration-150 hover:text-[var(--sc-ink)] 2xl:px-2.5 2xl:text-sm"
          >
            CRABS
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </a>
        </nav>

        {/* Quiet Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--sc-hairline)] bg-[var(--sc-surface)] text-[var(--sc-ink-soft)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)] hover:text-[var(--sc-ink)] active:scale-[0.97] sm:h-9 sm:w-9"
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
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--sc-hairline)] bg-[var(--sc-surface)] text-[var(--sc-ink)] lg:hidden"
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
        <div className="max-h-[calc(100svh-4rem)] overflow-y-auto border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl lg:hidden">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleReplayStory}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              3D Story
            </button>
            <button
              type="button"
              onClick={() => handleSection('fleet')}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              Robots &amp; Labs
            </button>
            <button
              type="button"
              onClick={() => handleSection('how-it-works')}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => handleSection('catalog')}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm text-[var(--sc-ink)] hover:bg-[var(--sc-raised)]"
            >
              Programs &amp; Certifications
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
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setArenaOpen(true);
              }}
              aria-haspopup="dialog"
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-[#F05A1A]/45 bg-[#F05A1A]/12 px-3 text-sm font-semibold text-[#F05A1A] transition-colors hover:bg-[#F05A1A]/20 active:scale-[0.98]"
            >
              <span className="inline-flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#F05A1A]" aria-hidden="true" />
                <Gamepad2 className="h-4 w-4" strokeWidth={1.9} />
                Virtual Games
              </span>
              <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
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
      <VirtualArenaModal open={arenaOpen} onClose={() => setArenaOpen(false)} />
    </header>
  );
}
