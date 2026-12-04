import { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import './engine/scrollcraft.js';
import { EnrollmentSplitSteps } from './components/EnrollmentSplitSteps';
import { ErovoutikaStoryExperience } from './components/ErovoutikaStoryExperience';
import { InfinityLabAndNetwork } from './components/InfinityLabAndNetwork';
import { JoinContactFooter } from './components/JoinContactFooter';
import {
  AuthModal,
  DashboardModal,
  LegalModal,
  ProgramDetailModal,
} from './components/Modals';
import { Navbar, type UserSession } from './components/Navbar';
import { PinnedStorySlider } from './components/PinnedStorySlider';
import { Preloader } from './components/Preloader';
import { RoboticArmHero } from './components/RoboticArmHero';
import { RoboticCursor } from './components/RoboticCursor';
import { RotundaTracks } from './components/RotundaTracks';
import { StoryBar } from './components/StoryBar';
import { Toast } from './components/Toast';
import type { LegalDocKey, ProgramItem, ProgramTab } from './data/eiraData';

const LANDING_SLIDES = ['hero', 'story', 'tracks', 'steps', 'partners'] as const;
const SLIDE_EDGE_TOLERANCE_PX = 48;
const SINGLE_VIEWPORT_EDGE_TOLERANCE_PX = 160;
const SLIDE_SCROLL_DURATION_MS = 400;
const SLIDE_LOCK_MS = 430;
const SLIDE_BLINK_PEAK_MS = 90;

export default function App() {
  const rootRef = useRef<HTMLDivElement>(null);
  const flashTimerRef = useRef<number | null>(null);
  const blinkTimerRef = useRef<number | null>(null);
  const scrollAnimRafRef = useRef<number | null>(null);
  const slideLockUntilRef = useRef(0);

  const [stage, setStage] = useState<'story' | 'landing'>('story');
  const [flashVisible, setFlashVisible] = useState(false);
  const [slideBlink, setSlideBlink] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('eira_theme_v2');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  const [activeTab, setActiveTab] = useState<ProgramTab>('certifications');
  const [searchQuery, setSearchQuery] = useState('');
  const [contactTopic, setContactTopic] = useState('General Inquiry');

  const [authModal, setAuthModal] = useState<'login' | 'signup' | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<ProgramItem | null>(null);
  const [pendingEnrollProgram, setPendingEnrollProgram] = useState<ProgramItem | null>(null);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);

  const [user, setUser] = useState<UserSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const hasOpenModal = Boolean(authModal || selectedProgram || dashboardOpen || legalDoc);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('eira_theme_v2', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  // Remount scroll-craft runtime cleanly when entering the landing stage
  useEffect(() => {
    if (stage !== 'landing' || !rootRef.current || !window.ScrollCraft) return;
    const instance = window.ScrollCraft.mount(rootRef.current);
    return () => {
      instance.destroy();
    };
  }, [stage]);

  // 4-Slide One-Scroll "Blink-to-Next-Slide" engine on desktop landing page
  useEffect(() => {
    if (stage !== 'landing' || hasOpenModal) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const smoothScrollTo = (targetY: number, durationMs = SLIDE_SCROLL_DURATION_MS) => {
      if (scrollAnimRafRef.current !== null) {
        window.cancelAnimationFrame(scrollAnimRafRef.current);
        scrollAnimRafRef.current = null;
      }

      const startY = window.scrollY;
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const clampedTarget = Math.max(0, Math.min(targetY, maxY));
      const deltaY = clampedTarget - startY;

      if (Math.abs(deltaY) < 1) {
        window.scrollTo({ top: clampedTarget, behavior: 'instant' as ScrollBehavior });
        return;
      }

      let startTime: number | null = null;
      const step = (now: number) => {
        if (startTime === null) startTime = now;
        const elapsed = Math.max(0, now - startTime);
        const t = Math.min(elapsed / durationMs, 1);
        const ease = 1 - Math.pow(1 - t, 3);

        window.scrollTo({
          top: startY + deltaY * ease,
          behavior: 'instant' as ScrollBehavior,
        });

        if (t < 1) {
          scrollAnimRafRef.current = window.requestAnimationFrame(step);
        } else {
          scrollAnimRafRef.current = null;
        }
      };

      scrollAnimRafRef.current = window.requestAnimationFrame(step);
    };

    const triggerSlideBlink = () => {
      if (blinkTimerRef.current !== null) {
        window.clearTimeout(blinkTimerRef.current);
      }
      setSlideBlink(true);
      blinkTimerRef.current = window.setTimeout(() => {
        setSlideBlink(false);
        blinkTimerRef.current = null;
      }, SLIDE_BLINK_PEAK_MS);
    };

    const onWheel = (e: WheelEvent) => {
      if (e.defaultPrevented || window.innerWidth < 1024 || e.ctrlKey || e.metaKey) return;

      const now = performance.now();
      if (now < slideLockUntilRef.current) {
        e.preventDefault();
        return;
      }

      if (Math.abs(e.deltaY) <= 10) return;

      const slideEls = LANDING_SLIDES.map((id) => document.getElementById(id));
      if (slideEls.some((el) => !el)) return;

      const scrollY = window.scrollY;
      const viewportH = window.innerHeight;
      const tops = slideEls.map((el) => el!.getBoundingClientRect().top + scrollY);

      // Identify which of the 4 slides currently owns the viewport
      const probeY = scrollY + Math.min(viewportH * 0.35, 220);
      let currentIdx = 0;
      for (let i = 0; i < tops.length; i += 1) {
        if (tops[i] <= probeY + 2) {
          currentIdx = i;
        }
      }

      const currentEl = slideEls[currentIdx]!;
      const edgeTolerance =
        currentEl.offsetHeight <= viewportH + SINGLE_VIEWPORT_EDGE_TOLERANCE_PX
          ? SINGLE_VIEWPORT_EDGE_TOLERANCE_PX
          : SLIDE_EDGE_TOLERANCE_PX;

      const currentTop = tops[currentIdx];
      const currentBottom =
        currentIdx < tops.length - 1
          ? tops[currentIdx + 1]
          : document.documentElement.scrollHeight;

      const scrollingDown = e.deltaY > 10;
      const scrollingUp = e.deltaY < -10;

      if (
        scrollingDown &&
        currentIdx < LANDING_SLIDES.length - 1 &&
        scrollY + viewportH >= currentBottom - edgeTolerance
      ) {
        if (e.defaultPrevented || currentEl.dataset.rotundaComplete === 'false') return;
        e.preventDefault();
        slideLockUntilRef.current = now + SLIDE_LOCK_MS;
        triggerSlideBlink();
        const nextEl = slideEls[currentIdx + 1]!;
        smoothScrollTo(nextEl.offsetTop, SLIDE_SCROLL_DURATION_MS);
        return;
      }

      if (
        scrollingUp &&
        currentIdx > 0 &&
        scrollY <= currentTop + edgeTolerance
      ) {
        e.preventDefault();
        slideLockUntilRef.current = now + SLIDE_LOCK_MS;
        triggerSlideBlink();
        const prevIdx = currentIdx - 1;
        const targetTop = prevIdx === 0 ? 0 : slideEls[prevIdx]!.offsetTop;
        smoothScrollTo(targetTop, SLIDE_SCROLL_DURATION_MS);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('wheel', onWheel);
      if (scrollAnimRafRef.current !== null) {
        window.cancelAnimationFrame(scrollAnimRafRef.current);
        scrollAnimRafRef.current = null;
      }
    };
  }, [stage, hasOpenModal]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      if (blinkTimerRef.current !== null) {
        window.clearTimeout(blinkTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleEnterLanding = () => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    setFlashVisible(true);
    setStage('landing');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    flashTimerRef.current = window.setTimeout(() => {
      setFlashVisible(false);
      flashTimerRef.current = null;
    }, 100);
  };

  const handleReplayStory = () => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    setFlashVisible(false);
    setSlideBlink(false);
    setStage('story');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const navigateProgram = (tab: ProgramTab, query = '') => {
    setActiveTab(tab);
    setSearchQuery(query);
    scrollTo('tracks');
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
      <RoboticCursor />
      <div
        ref={rootRef}
        className="min-h-screen bg-[var(--sc-canvas)] text-[var(--sc-ink)]"
      >
        <Preloader darkMode={darkMode} />

        {/* Snappy 180ms optical blink pulse for 4-slide desktop transitions */}
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-[65] bg-[var(--sc-canvas)] transition-opacity duration-[90ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            slideBlink ? 'opacity-[0.12]' : 'opacity-0'
          }`}
        />

        {/* Full-screen camera flash transition into Landing Page */}
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-[70] bg-white transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            flashVisible ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <div className="sc-grain" aria-hidden="true" />

        {stage === 'story' ? (
          <ErovoutikaStoryExperience onEnterLanding={handleEnterLanding} />
        ) : (
          <>
            {/* Scroll-craft progress hairline */}
            <div data-sc-progress aria-hidden="true" />

            {/* Right-edge vertical robotics StoryBar */}
            <StoryBar onJump={scrollTo} />

            <Navbar
              darkMode={darkMode}
              onToggleDark={() => setDarkMode((d) => !d)}
              onScrollTo={scrollTo}
              onReplayStory={handleReplayStory}
              onOpenAuth={(mode) => setAuthModal(mode)}
              onOpenDashboard={() => setDashboardOpen(true)}
              onLogout={() => {
                setUser(null);
                setToast('Signed out of EIRA');
              }}
              user={user}
            />

            <main>
              <RoboticArmHero
                onStartTrial={handleStartTrial}
                onExploreTracks={() => scrollTo('tracks')}
              />

              <PinnedStorySlider
                onStartTrial={handleStartTrial}
                onBrowseTracks={navigateProgram}
                onSelectProgram={setSelectedProgram}
              />

              <RotundaTracks
                activeTab={activeTab}
                onTabChange={(tab) => {
                  setActiveTab(tab);
                  setSearchQuery('');
                }}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onSelectProgram={setSelectedProgram}
                enrolledIds={user?.enrolledIds ?? []}
              />

              <EnrollmentSplitSteps onStartTrial={handleStartTrial} />

              <InfinityLabAndNetwork />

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
