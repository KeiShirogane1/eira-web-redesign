import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { JoinContactFooter } from './components/JoinContactFooter';
import {
  AuthModal,
  DashboardModal,
  LegalModal,
  ProgramDetailModal,
} from './components/Modals';
import { Navbar, type UserSession } from './components/Navbar';
import { CurtainLiftFinale } from './components/ScrollytellingLayers';
import {
  SmoothCinemaScroll,
  smoothCinemaScrollTo,
} from './components/SmoothCinemaScroll';
import { Toast } from './components/Toast';
import type { LegalDocKey, ProgramItem, ProgramTab } from './data/eiraData';
import { IS_SOCCER_ONLY } from './shared/buildConfig';

const YansheeAvelonStory = lazy(() =>
  import('./pages/YansheeAvelonStory').then((m) => ({ default: m.YansheeAvelonStory })),
);
const PhoneControllerPage = lazy(() =>
  import('./soccer-arena/PhoneControllerPage').then((m) => ({ default: m.PhoneControllerPage })),
);
const ERobotSoccerPage = lazy(() =>
  import('./pages/ERobotSoccerPage').then((m) => ({ default: m.ERobotSoccerPage })),
);
const MazeBotGame = lazy(() =>
  import('./maze-arena/MazeBotGame').then((m) => ({ default: m.MazeBotGame })),
);
const ESumoPage = lazy(() =>
  import('./pages/ESumoPage').then((m) => ({ default: m.ESumoPage })),
);
const SpectatorPage = lazy(() =>
  import('./soccer-arena/tournament/SpectatorPage').then((m) => ({ default: m.SpectatorPage })),
);
const StraightScrollLanding = lazy(() =>
  import('./components/StraightScrollLanding').then((m) => ({ default: m.StraightScrollLanding })),
);
const AiChatWidget = lazy(() =>
  import('./components/AiChatWidget').then((m) => ({ default: m.AiChatWidget })),
);
const TopoBackground = lazy(() =>
  import('./components/kokonutui/topo-background'),
);

const SMOOTH_SCROLL_DURATION_MS = 620;
const NAVBAR_OFFSET_PX = 64;

const LANDING_SECTIONS = [
  { id: 'hero', label: 'Home' },
  { id: 'story', label: 'Mission' },
  { id: 'pillars', label: 'Pillars' },
  { id: 'editorial-reel', label: 'Archive Reel' },
  { id: 'fleet', label: '3D Fleet' },
  { id: 'lab', label: 'Robotics Lab' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'arenas', label: 'Arenas' },
  { id: 'credentials', label: 'Accreditations' },
  { id: 'catalog', label: 'Programs' },
  { id: 'ecosystem', label: 'Ecosystem' },
  { id: 'community', label: 'Community' },
  { id: 'partners', label: 'Network' },
  { id: 'contact', label: 'Contact' },
] as const;

type AppStage = 'story' | 'landing' | 'controller' | 'soccer' | 'management' | 'spectator' | 'maze' | 'sumo';

function getInitialStage(): AppStage {
  if (typeof window === 'undefined') return 'story';
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (view === 'controller') {
    return 'controller';
  }
  if (view === 'spectator') {
    return 'spectator';
  }
  if (view === 'management' || view === 'tournament') {
    return 'management';
  }
  if (view === 'maze' || /\/maze(?:\.html)?\/?$/i.test(window.location.pathname)) {
    return IS_SOCCER_ONLY ? 'soccer' : 'maze';
  }
  if (view === 'sumo' || /\/sumo(?:\.html)?\/?$/i.test(window.location.pathname)) {
    return IS_SOCCER_ONLY ? 'soccer' : 'sumo';
  }
  if (view === 'soccer' || /\/soccer(?:\.html)?\/?$/i.test(window.location.pathname)) {
    return 'soccer';
  }
  if (view === 'landing' || params.get('entered') === '1') {
    return 'landing';
  }
  if (
    window.location.hash.length > 1 &&
    !/\/story-test(?:\.html)?\/?$/i.test(window.location.pathname)
  ) {
    return 'landing';
  }
  return 'story';
}

export default function App() {
  const rootRef = useRef<HTMLDivElement>(null);
  const flashTimerRef = useRef<number | null>(null);
  const scrollAnimRafRef = useRef<number | null>(null);

  const enteredFromStoryRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('entered') === '1',
  );
  const [stage, setStage] = useState<AppStage>(() => getInitialStage());
  const [flashVisible, setFlashVisible] = useState<boolean>(() => enteredFromStoryRef.current);

  const [darkMode, setDarkMode] = useState<boolean>(true);

  const [activeTab, setActiveTab] = useState<ProgramTab>('certifications');
  const [searchQuery, setSearchQuery] = useState('');
  const [contactTopic, setContactTopic] = useState('General Inquiry');

  const [authModal, setAuthModal] = useState<'login' | 'signup' | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<ProgramItem | null>(null);
  const [pendingEnrollProgram, setPendingEnrollProgram] = useState<ProgramItem | null>(null);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);
  const [virtualArenaOpen, setVirtualArenaOpen] = useState(false);

  const [user, setUser] = useState<UserSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<string>('hero');

  const modalOpen = Boolean(
    authModal || selectedProgram || dashboardOpen || legalDoc || virtualArenaOpen,
  );

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  // Seamless white-flash dissolve + clean URL (strip ?entered=1 and ?view=landing)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'landing' || params.get('entered') === '1') {
      window.history.replaceState({}, '', `${import.meta.env.BASE_URL}${window.location.hash}`);
    }
    if (!enteredFromStoryRef.current) return;
    const raf = window.requestAnimationFrame(() => {
      setFlashVisible(false);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Scroll to URL hash target (e.g. #soccer-arena, #lab) once lazy StraightScrollLanding mounts
  useEffect(() => {
    if (stage !== 'landing') return;
    const rawHash = window.location.hash.replace(/^#/, '').trim();
    if (!rawHash || rawHash === 'hero') return;

    let attempts = 0;
    let timerId = 0;
    let settledTimerId = 0;

    const scrollToHash = () => {
      const target = document.getElementById(rawHash);
      if (target) {
        const y = Math.max(0, Math.round(target.getBoundingClientRect().top + window.scrollY - NAVBAR_OFFSET_PX));
        window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
        // Re-align once after lazy sections/images above settle
        settledTimerId = window.setTimeout(() => {
          const el = document.getElementById(rawHash);
          if (!el) return;
          const settledY = Math.max(
            0,
            Math.round(el.getBoundingClientRect().top + window.scrollY - NAVBAR_OFFSET_PX),
          );
          if (Math.abs(window.scrollY - settledY) > 40) {
            window.scrollTo({ top: settledY, behavior: 'instant' as ScrollBehavior });
          }
        }, 350);
        return;
      }
      if (attempts < 25) {
        attempts += 1;
        timerId = window.setTimeout(scrollToHash, 80);
      }
    };

    timerId = window.setTimeout(scrollToHash, 40);
    return () => {
      window.clearTimeout(timerId);
      window.clearTimeout(settledTimerId);
    };
  }, [stage]);

  // Cancel any in-flight programmatic smooth scroll the instant the user scrolls or interacts
  const cancelSmoothScroll = () => {
    if (scrollAnimRafRef.current !== null) {
      window.cancelAnimationFrame(scrollAnimRafRef.current);
      scrollAnimRafRef.current = null;
    }
  };

  useEffect(() => {
    const onUserInterrupt = () => cancelSmoothScroll();
    const onKeyInterrupt = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
        cancelSmoothScroll();
      }
    };

    window.addEventListener('wheel', onUserInterrupt, { passive: true });
    window.addEventListener('touchstart', onUserInterrupt, { passive: true });
    window.addEventListener('keydown', onKeyInterrupt, { passive: true });
    return () => {
      window.removeEventListener('wheel', onUserInterrupt);
      window.removeEventListener('touchstart', onUserInterrupt);
      window.removeEventListener('keydown', onKeyInterrupt);
      cancelSmoothScroll();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const smoothScrollTo = (targetY: number, durationMs = SMOOTH_SCROLL_DURATION_MS) => {
    cancelSmoothScroll();
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const clampedTarget = Math.max(0, Math.min(targetY, maxY));

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      window.scrollTo({ top: clampedTarget, behavior: 'instant' as ScrollBehavior });
      return;
    }

    const startY = window.scrollY;
    const deltaY = clampedTarget - startY;
    if (Math.abs(deltaY) < 2) {
      window.scrollTo({ top: clampedTarget, behavior: 'instant' as ScrollBehavior });
      return;
    }

    let startTime: number | null = null;
    const step = (now: number) => {
      if (startTime === null) startTime = now;
      const t = Math.min(1, Math.max(0, now - startTime) / durationMs);
      const ease = 1 - Math.pow(1 - t, 4);
      window.scrollTo({ top: startY + deltaY * ease, behavior: 'instant' as ScrollBehavior });
      if (t < 1) {
        scrollAnimRafRef.current = window.requestAnimationFrame(step);
      } else {
        scrollAnimRafRef.current = null;
      }
    };

    scrollAnimRafRef.current = window.requestAnimationFrame(step);
  };

  // Track active landing section accurately for navbar & slide-rail highlight
  useEffect(() => {
    if (stage !== 'landing') return;
    let rafId = 0;

    const updateActiveSection = () => {
      rafId = 0;
      const probeY = window.scrollY + NAVBAR_OFFSET_PX + Math.min(180, window.innerHeight * 0.24);
      let current: string = LANDING_SECTIONS[0].id;
      for (const sec of LANDING_SECTIONS) {
        const el = document.getElementById(sec.id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top + window.scrollY;
        if (top <= probeY) {
          current = sec.id;
        }
      }
      setActiveSection((prev) => (prev === current ? prev : current));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateActiveSection);
      }
    };

    updateActiveSection();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [stage]);

  const scrollTo = (id: string) => {
    if (id === 'hero') {
      if (stage === 'landing') {
        cancelSmoothScroll();
        smoothCinemaScrollTo(0);
      } else {
        smoothScrollTo(0);
      }
      return;
    }
    const el = document.getElementById(id);
    if (!el) return;
    const targetY = Math.max(
      0,
      Math.round(el.getBoundingClientRect().top + window.scrollY - NAVBAR_OFFSET_PX),
    );
    if (stage === 'landing') {
      cancelSmoothScroll();
      smoothCinemaScrollTo(targetY);
    } else {
      smoothScrollTo(targetY);
    }
  };

  const handleEnterAcademyFromStory = () => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    cancelSmoothScroll();
    setFlashVisible(true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    setStage('landing');
    if (
      /\/story-test(?:\.html)?\/?$/i.test(window.location.pathname) ||
      window.location.search.includes('entered=1')
    ) {
      window.history.replaceState({}, '', `${import.meta.env.BASE_URL}${window.location.hash}`);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlashVisible(false);
      flashTimerRef.current = null;
    }, 90);
  };

  const handleReplayStory = () => {
    cancelSmoothScroll();
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    setStage('story');
  };

  const navigateProgram = (tab: ProgramTab, query = '') => {
    setActiveTab(tab);
    setSearchQuery(query);
    scrollTo('catalog');
  };

  const handleAuthenticate = (name: string, email: string, role: 'Student' | 'Educator') => {
    const initialEnrolled = pendingEnrollProgram
      ? [pendingEnrollProgram.id]
      : ['cert-ai-robotics-l2'];

    setUser({
      name,
      email,
      role,
      enrolledIds: initialEnrolled,
    });

    if (pendingEnrollProgram) {
      setToast(`Signed in and enrolled in ${pendingEnrollProgram.title}`);
      setPendingEnrollProgram(null);
    } else {
      setToast(`Signed in as ${name}`);
    }
    setAuthModal(null);
  };

  const handleEnroll = (program: ProgramItem) => {
    if (!user) {
      setPendingEnrollProgram(program);
      setSelectedProgram(null);
      setAuthModal('signup');
      setToast('Create or log in to an account to enroll');
      return;
    }

    if (user.enrolledIds.includes(program.id)) {
      setSelectedProgram(null);
      setDashboardOpen(true);
      return;
    }

    setUser({
      ...user,
      enrolledIds: [...user.enrolledIds, program.id],
    });
    setSelectedProgram(null);
    setToast(`Enrolled in ${program.title}`);
  };

  const handleStartTrial = () => {
    if (user) {
      setDashboardOpen(true);
    } else {
      setAuthModal('signup');
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={rootRef}
        className="min-h-screen bg-[var(--sc-canvas)] text-[var(--sc-ink)]"
      >
        {/* Full-screen camera flash transition into Landing Page */}
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-[70] bg-white transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            flashVisible ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <SmoothCinemaScroll
          enabled={(stage === 'landing' || stage === 'story') && !modalOpen}
        />

        {stage === 'controller' ? (
          <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
            <PhoneControllerPage
              onBackToChooser={() => {
                try {
                  window.sessionStorage.removeItem('eira_soccer_public_choice_v1');
                  window.history.replaceState({}, '', `${import.meta.env.BASE_URL}soccer.html`);
                } catch {
                  // ignore
                }
                setStage('soccer');
              }}
            />
          </Suspense>
        ) : stage === 'spectator' ? (
          <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
            <SpectatorPage />
          </Suspense>
        ) : stage === 'management' ? (
          <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
            <ERobotSoccerPage access="management" />
          </Suspense>
        ) : stage === 'maze' ? (
          <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
            <MazeBotGame />
          </Suspense>
        ) : stage === 'sumo' ? (
          <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
            <ESumoPage />
          </Suspense>
        ) : stage === 'soccer' ? (
          <Suspense fallback={<div className="fixed inset-0 bg-[#060d19]" />}>
            <ERobotSoccerPage access="public" />
          </Suspense>
        ) : stage === 'story' ? (
          <Suspense fallback={<div className="min-h-screen bg-[#000000]" />}>
            <YansheeAvelonStory
              darkMode={darkMode}
              onToggleDark={() => setDarkMode((d) => !d)}
              onEnterAcademy={handleEnterAcademyFromStory}
            />
          </Suspense>
        ) : (
          <>
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0">
              <Suspense fallback={null}>
                <TopoBackground
                  className="h-full w-full min-h-0 bg-transparent"
                  interval={0.075}
                  speed={0.85}
                  interactive
                  labels
                  children={null}
                />
              </Suspense>
            </div>

            {/* Accessible skip link for keyboard users */}
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-[10px] focus:bg-[var(--sc-accent)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-white focus:shadow-lg"
            >
              Skip to main content
            </a>

            {/* Scroll-craft progress hairline */}
            <div data-sc-progress aria-hidden="true" />

            <Navbar
              darkMode={darkMode}
              activeSection={activeSection}
              onToggleDark={() => setDarkMode((d) => !d)}
              onScrollTo={scrollTo}
              onReplayStory={handleReplayStory}
              onOpenAuth={(mode) => setAuthModal(mode)}
              onOpenDashboard={() => setDashboardOpen(true)}
              onLogout={() => {
                setUser(null);
                setToast('Signed out of EIRA');
              }}
              onArenaOpenChange={setVirtualArenaOpen}
              user={user}
            />

            {/* AI support chat (OpenRouter via server-side proxy + on-device TF-IDF retrieval) */}
            <Suspense fallback={null}>
              <AiChatWidget />
            </Suspense>

            <main id="main-content" tabIndex={-1} className="relative z-10">
              <Suspense fallback={<div className="min-h-screen bg-[var(--sc-canvas)]" />}>
                <StraightScrollLanding
                  darkMode={darkMode}
                  activeTab={activeTab}
                  onTabChange={(tab) => {
                    setActiveTab(tab);
                    setSearchQuery('');
                  }}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  enrolledIds={user?.enrolledIds ?? []}
                  onStartTrial={handleStartTrial}
                  onSelectProgram={setSelectedProgram}
                  onScrollTo={scrollTo}
                />
              </Suspense>

              <CurtainLiftFinale
                id="finale"
                stageTheme="cream"
                curtainTheme="navy"
                eyebrow="EROVOUTIKA INTERNATIONAL ROBOTICS ACADEMY · MAKATI, PH"
                headline="Built for real hardware, live arenas, and industry certification."
                wordmark="EROVOUTIKA"
                ctas={[
                  { label: 'Start free trial', onClick: handleStartTrial, variant: 'primary' },
                  {
                    label: 'Explore programs',
                    onClick: () => scrollTo('catalog'),
                    variant: 'secondary',
                  },
                ]}
                copyright="© 2026 Erovoutika International Robotics Academy (EIRA) · Powered by Erovoutika Robotics & Automation Solutions. All rights reserved."
                curtainContent={
                  <JoinContactFooter
                    selectedTopic={contactTopic}
                    onTopicChange={setContactTopic}
                    onShowToast={setToast}
                    onNavigateProgram={navigateProgram}
                    onScrollTo={scrollTo}
                    onOpenLegal={setLegalDoc}
                    onStartTrial={handleStartTrial}
                    darkMode={darkMode}
                  />
                }
              />
            </main>

            {authModal && (
              <AuthModal
                mode={authModal}
                onClose={() => {
                  setAuthModal(null);
                  setPendingEnrollProgram(null);
                }}
                onAuthenticate={handleAuthenticate}
              />
            )}

            {selectedProgram && (
              <ProgramDetailModal
                program={selectedProgram}
                isEnrolled={user?.enrolledIds.includes(selectedProgram.id) ?? false}
                onClose={() => setSelectedProgram(null)}
                onEnroll={handleEnroll}
              />
            )}

            {dashboardOpen && user && (
              <DashboardModal
                user={user}
                onClose={() => setDashboardOpen(false)}
                onBrowseMore={() => navigateProgram('certifications')}
              />
            )}

            {legalDoc && <LegalModal docKey={legalDoc} onClose={() => setLegalDoc(null)} />}

            <Toast message={toast} onDismiss={() => setToast(null)} />
          </>
        )}
      </div>
    </MotionConfig>
  );
}
