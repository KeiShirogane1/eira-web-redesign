import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type {
  BroadcastCameraOverride,
  BroadcastCinematicPhase,
  BroadcastGameType,
  BroadcastOutcomeKind,
  BroadcastStakesBanner,
} from './matchBroadcastTypes';
import {
  announceFight,
  announceMatchOutcome,
  announceReady,
  announceStakes,
  playTekkenImpactSfx,
  preloadRobotAnnouncerClips,
  stopRobotAnnouncer,
  unlockRobotAnnouncer,
} from './robotAnnouncer';

export interface StartIntroOptions {
  gameType: BroadcastGameType;
  stakes: BroadcastStakesBanner;
  homeName?: string;
  awayName?: string;
  fastRound?: boolean;
  onUnlockControls?: () => void;
  onComplete?: () => void;
}

export interface StartEndSequenceOptions {
  outcome: BroadcastOutcomeKind;
  outcomeSubtitle?: string;
  winnerSide?: 'home' | 'away' | null;
  focusX?: number;
  focusZ?: number;
  voiceLine?: string;
  hasHighlight?: boolean;
  bannerDurationMs?: number;
  highlightDurationMs?: number;
  onBannerEnd?: () => void;
  onComplete?: () => void;
}

export interface MatchBroadcastSequenceHandle {
  phase: BroadcastCinematicPhase;
  isActive: boolean;
  isIntroActive: boolean;
  isEndActive: boolean;
  gameType: BroadcastGameType;
  cameraOverrideRef: MutableRefObject<BroadcastCameraOverride | null>;
  highlightProgressRef: MutableRefObject<number>;
  stakes: BroadcastStakesBanner | null;
  homeName: string;
  awayName: string;
  outcome: BroadcastOutcomeKind | null;
  outcomeSubtitle: string;
  highlightProgress: number;
  startIntro: (options: StartIntroOptions) => void;
  startEndSequence: (options: StartEndSequenceOptions) => void;
  skipHighlight: () => void;
  resetSequence: () => void;
}

// Exact user-specified broadcast timelines (ms) — fast Tekken "Ready Fight!" cadence (460ms READY -> immediate FIGHT!)
const ARENA_SHOT_1_END = 1150;
const ARENA_SHOT_2_END = 2250;
const ARENA_READY_END = 2710;
const ARENA_UNLOCK_AT = 2760;
const ARENA_FIGHT_END = 3450;

const FAST_ROUND_CALL_END = 880;
const FAST_ROUND_READY_END = 1340;
const FAST_ROUND_UNLOCK_AT = 1390;
const FAST_ROUND_FIGHT_END = 2050;

const FAST_INSTANT_READY_END = 460;
const FAST_INSTANT_UNLOCK_AT = 510;
const FAST_INSTANT_FIGHT_END = 1180;

const MAZE_FLYDOWN_END = 1100;
const MAZE_READY_END = 1560;
const MAZE_UNLOCK_AT = 1610;
const MAZE_GO_END = 2250;

const DEFAULT_END_BANNER_MS = 2500;
const DEFAULT_END_HIGHLIGHT_MS = 5000;

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

interface ActiveSequenceCallbacks {
  onComplete?: () => void;
  completed: boolean;
}

export function useMatchBroadcastSequence(): MatchBroadcastSequenceHandle {
  const [phase, setPhase] = useState<BroadcastCinematicPhase>('idle');
  const [gameType, setGameType] = useState<BroadcastGameType>('soccer');
  const [stakes, setStakes] = useState<BroadcastStakesBanner | null>(null);
  const [homeName, setHomeName] = useState<string>('HOME');
  const [awayName, setAwayName] = useState<string>('AWAY');
  const [outcome, setOutcome] = useState<BroadcastOutcomeKind | null>(null);
  const [outcomeSubtitle, setOutcomeSubtitle] = useState<string>('');
  const [highlightProgress, setHighlightProgress] = useState<number>(0);

  const cameraOverrideRef = useRef<BroadcastCameraOverride | null>(null);
  const scratchCameraRef = useRef<BroadcastCameraOverride>({ mode: 'ots_home', progress: 0 });
  const highlightProgressRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);
  const seqIdRef = useRef<number>(0);
  const activeEndCbRef = useRef<ActiveSequenceCallbacks | null>(null);

  const writeCameraOverride = useCallback(
    (
      mode: BroadcastCameraOverride['mode'],
      progress: number,
      winnerSide?: 'home' | 'away' | null,
      focusX?: number,
      focusZ?: number,
    ) => {
      const target = scratchCameraRef.current;
      target.mode = mode;
      target.progress = progress;
      target.winnerSide = winnerSide;
      target.focusX = focusX;
      target.focusZ = focusZ;
      cameraOverrideRef.current = target;
    },
    [],
  );

  const cancelActiveLoop = useCallback(() => {
    seqIdRef.current += 1;
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    activeEndCbRef.current = null;
  }, []);

  const resetSequence = useCallback(() => {
    cancelActiveLoop();
    stopRobotAnnouncer();
    cameraOverrideRef.current = null;
    highlightProgressRef.current = 0;
    setPhase('idle');
    setOutcome(null);
    setOutcomeSubtitle('');
    setHighlightProgress(0);
  }, [cancelActiveLoop]);

  const skipHighlight = useCallback(() => {
    const endCb = activeEndCbRef.current;
    cancelActiveLoop();
    stopRobotAnnouncer();
    cameraOverrideRef.current = null;
    highlightProgressRef.current = 0;
    setPhase('idle');
    setOutcome(null);
    setOutcomeSubtitle('');
    setHighlightProgress(0);
    if (endCb && !endCb.completed) {
      endCb.completed = true;
      endCb.onComplete?.();
    }
  }, [cancelActiveLoop]);

  const startIntro = useCallback(
    (options: StartIntroOptions) => {
      cancelActiveLoop();
      const mySeq = seqIdRef.current;

      const isMaze = options.gameType === 'mazebot';
      const isFastRound = !isMaze && Boolean(options.fastRound);

      setGameType(options.gameType);
      setStakes(options.stakes);
      setHomeName(options.homeName?.trim() || 'HOME');
      setAwayName(options.awayName?.trim() || 'AWAY');
      setOutcome(null);
      setOutcomeSubtitle('');
      highlightProgressRef.current = 0;
      setHighlightProgress(0);

      const isFastNumberedRound =
        isFastRound &&
        (options.stakes.clipKey === 'round-2' ||
          options.stakes.clipKey === 'round-3' ||
          options.stakes.clipKey === 'round-4' ||
          options.stakes.clipKey === 'final-round');

      let currentPhase: BroadcastCinematicPhase = isFastRound
        ? isFastNumberedRound
          ? 'intro_shot_1'
          : 'intro_zoom_ready'
        : 'intro_shot_1';
      setPhase(currentPhase);

      let shot2Triggered = false;
      let readyTriggered = isFastRound && !isFastNumberedRound;
      let fightTriggered = false;
      let unlockFired = false;
      let completedFired = false;

      if (isFastRound) {
        writeCameraOverride('zoom_out_in', 0);
        if (isFastNumberedRound) {
          announceStakes(options.stakes);
        } else {
          announceReady(options.gameType);
        }
      } else {
        writeCameraOverride(isMaze ? 'maze_flydown' : 'ots_home', 0);
        announceStakes(options.stakes);
      }

      const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

      const setPhaseIfChanged = (next: BroadcastCinematicPhase): void => {
        if (currentPhase !== next) {
          currentPhase = next;
          setPhase(next);
        }
      };

      const step = (now: number): void => {
        if (mySeq !== seqIdRef.current) return;
        const elapsed = Math.max(0, now - startedAt);

        if (isMaze) {
          if (elapsed < MAZE_FLYDOWN_END) {
            setPhaseIfChanged('intro_shot_1');
            writeCameraOverride('maze_flydown', clamp01(elapsed / MAZE_FLYDOWN_END));
          } else if (elapsed < MAZE_READY_END) {
            setPhaseIfChanged('intro_zoom_ready');
            if (!readyTriggered) {
              readyTriggered = true;
              announceReady('mazebot');
            }
            const seg = clamp01((elapsed - MAZE_FLYDOWN_END) / (MAZE_READY_END - MAZE_FLYDOWN_END));
            writeCameraOverride('zoom_out_in', seg * 0.65);
          } else if (elapsed < MAZE_GO_END) {
            setPhaseIfChanged('intro_fight');
            if (!fightTriggered) {
              fightTriggered = true;
              announceFight('mazebot');
            }
            if (!unlockFired && elapsed >= MAZE_UNLOCK_AT) {
              unlockFired = true;
              options.onUnlockControls?.();
            }
            const seg = clamp01((elapsed - MAZE_READY_END) / (MAZE_GO_END - MAZE_READY_END));
            writeCameraOverride('zoom_out_in', 0.65 + seg * 0.35);
          } else {
            if (!unlockFired) {
              unlockFired = true;
              options.onUnlockControls?.();
            }
            rafIdRef.current = null;
            cameraOverrideRef.current = null;
            setPhaseIfChanged('idle');
            if (!completedFired) {
              completedFired = true;
              options.onComplete?.();
            }
            return;
          }
        } else if (isFastRound) {
          const callEnd = isFastNumberedRound ? FAST_ROUND_CALL_END : 0;
          const readyEnd = isFastNumberedRound ? FAST_ROUND_READY_END : FAST_INSTANT_READY_END;
          const unlockAt = isFastNumberedRound ? FAST_ROUND_UNLOCK_AT : FAST_INSTANT_UNLOCK_AT;
          const fightEnd = isFastNumberedRound ? FAST_ROUND_FIGHT_END : FAST_INSTANT_FIGHT_END;

          if (isFastNumberedRound && elapsed < callEnd) {
            setPhaseIfChanged('intro_shot_1');
            writeCameraOverride('zoom_out_in', clamp01(elapsed / readyEnd) * 0.4);
          } else if (elapsed < readyEnd) {
            setPhaseIfChanged('intro_zoom_ready');
            if (!readyTriggered) {
              readyTriggered = true;
              announceReady(options.gameType);
            }
            const seg = clamp01((elapsed - callEnd) / Math.max(1, readyEnd - callEnd));
            writeCameraOverride('zoom_out_in', (isFastNumberedRound ? 0.4 + seg * 0.25 : seg * 0.65));
          } else if (elapsed < fightEnd) {
            setPhaseIfChanged('intro_fight');
            if (!fightTriggered) {
              fightTriggered = true;
              announceFight(options.gameType);
            }
            if (!unlockFired && elapsed >= unlockAt) {
              unlockFired = true;
              options.onUnlockControls?.();
            }
            const seg = clamp01((elapsed - readyEnd) / Math.max(1, fightEnd - readyEnd));
            writeCameraOverride('zoom_out_in', 0.65 + seg * 0.35);
          } else {
            if (!unlockFired) {
              unlockFired = true;
              options.onUnlockControls?.();
            }
            rafIdRef.current = null;
            cameraOverrideRef.current = null;
            setPhaseIfChanged('idle');
            if (!completedFired) {
              completedFired = true;
              options.onComplete?.();
            }
            return;
          }
        } else {
          if (elapsed < ARENA_SHOT_1_END) {
            setPhaseIfChanged('intro_shot_1');
            writeCameraOverride('ots_home', clamp01(elapsed / ARENA_SHOT_1_END));
          } else if (elapsed < ARENA_SHOT_2_END) {
            setPhaseIfChanged('intro_shot_2');
            if (!shot2Triggered) {
              shot2Triggered = true;
              playTekkenImpactSfx('whoosh');
            }
            writeCameraOverride(
              'ots_away',
              clamp01((elapsed - ARENA_SHOT_1_END) / (ARENA_SHOT_2_END - ARENA_SHOT_1_END)),
            );
          } else if (elapsed < ARENA_READY_END) {
            setPhaseIfChanged('intro_zoom_ready');
            if (!readyTriggered) {
              readyTriggered = true;
              announceReady(options.gameType);
            }
            const seg = clamp01((elapsed - ARENA_SHOT_2_END) / (ARENA_READY_END - ARENA_SHOT_2_END));
            writeCameraOverride('zoom_out_in', seg * 0.65);
          } else if (elapsed < ARENA_FIGHT_END) {
            setPhaseIfChanged('intro_fight');
            if (!fightTriggered) {
              fightTriggered = true;
              announceFight(options.gameType);
            }
            if (!unlockFired && elapsed >= ARENA_UNLOCK_AT) {
              unlockFired = true;
              options.onUnlockControls?.();
            }
            const seg = clamp01((elapsed - ARENA_READY_END) / (ARENA_FIGHT_END - ARENA_READY_END));
            writeCameraOverride('zoom_out_in', 0.65 + seg * 0.35);
          } else {
            if (!unlockFired) {
              unlockFired = true;
              options.onUnlockControls?.();
            }
            rafIdRef.current = null;
            cameraOverrideRef.current = null;
            setPhaseIfChanged('idle');
            if (!completedFired) {
              completedFired = true;
              options.onComplete?.();
            }
            return;
          }
        }

        if (typeof requestAnimationFrame === 'function') {
          rafIdRef.current = requestAnimationFrame(step);
        }
      };

      if (typeof requestAnimationFrame === 'function') {
        rafIdRef.current = requestAnimationFrame(step);
      }
    },
    [cancelActiveLoop, writeCameraOverride],
  );

  const startEndSequence = useCallback(
    (options: StartEndSequenceOptions) => {
      cancelActiveLoop();
      const mySeq = seqIdRef.current;

      const bannerMs = Math.max(0, options.bannerDurationMs ?? DEFAULT_END_BANNER_MS);
      const hasHighlight = options.hasHighlight ?? true;
      const highlightMs = hasHighlight
        ? Math.max(0, options.highlightDurationMs ?? DEFAULT_END_HIGHLIGHT_MS)
        : 0;
      const totalMs = bannerMs + highlightMs;

      const cbState: ActiveSequenceCallbacks = {
        onComplete: options.onComplete,
        completed: false,
      };
      activeEndCbRef.current = cbState;

      setOutcome(options.outcome);
      setOutcomeSubtitle(options.outcomeSubtitle?.trim() ?? '');
      highlightProgressRef.current = 0;
      setHighlightProgress(0);

      let currentPhase: BroadcastCinematicPhase = 'end_banner';
      setPhase('end_banner');

      writeCameraOverride(
        'winner_closeup',
        0,
        options.winnerSide ?? null,
        options.focusX,
        options.focusZ,
      );

      announceMatchOutcome(options.outcome, options.voiceLine);

      let bannerEnded = false;
      let lastPublishedProgress = -1;
      const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

      const step = (now: number): void => {
        if (mySeq !== seqIdRef.current) return;
        const elapsed = Math.max(0, now - startedAt);

        if (elapsed < bannerMs) {
          writeCameraOverride(
            'winner_closeup',
            bannerMs > 0 ? clamp01(elapsed / bannerMs) : 1,
            options.winnerSide ?? null,
            options.focusX,
            options.focusZ,
          );
        } else if (hasHighlight && elapsed < totalMs) {
          if (!bannerEnded) {
            bannerEnded = true;
            currentPhase = 'end_highlight';
            setPhase('end_highlight');
            playTekkenImpactSfx('replay_chime');
            options.onBannerEnd?.();
          }
          const hProgress = highlightMs > 0 ? clamp01((elapsed - bannerMs) / highlightMs) : 1;
          highlightProgressRef.current = hProgress;
          writeCameraOverride(
            'highlight_track',
            hProgress,
            options.winnerSide ?? null,
            options.focusX,
            options.focusZ,
          );
          // Publish UI rail progress at ~20Hz to keep React renders light while camera stays 60fps
          if (Math.abs(hProgress - lastPublishedProgress) >= 0.02 || hProgress >= 0.995) {
            lastPublishedProgress = hProgress;
            setHighlightProgress(hProgress);
          }
        } else {
          if (!bannerEnded) {
            bannerEnded = true;
            options.onBannerEnd?.();
          }
          rafIdRef.current = null;
          activeEndCbRef.current = null;
          cameraOverrideRef.current = null;
          highlightProgressRef.current = 0;
          if (currentPhase !== 'idle') {
            currentPhase = 'idle';
            setPhase('idle');
          }
          setHighlightProgress(0);
          if (!cbState.completed) {
            cbState.completed = true;
            cbState.onComplete?.();
          }
          return;
        }

        if (typeof requestAnimationFrame === 'function') {
          rafIdRef.current = requestAnimationFrame(step);
        }
      };

      if (typeof requestAnimationFrame === 'function') {
        rafIdRef.current = requestAnimationFrame(step);
      }
    },
    [cancelActiveLoop, writeCameraOverride],
  );

  useEffect(() => {
    preloadRobotAnnouncerClips();
    if (typeof window === 'undefined') return;
    const onFirstGesture = () => {
      unlockRobotAnnouncer();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  useEffect(() => {
    return () => {
      cancelActiveLoop();
      stopRobotAnnouncer();
      cameraOverrideRef.current = null;
      highlightProgressRef.current = 0;
    };
  }, [cancelActiveLoop]);

  const isIntroActive =
    phase === 'intro_shot_1' ||
    phase === 'intro_shot_2' ||
    phase === 'intro_zoom_ready' ||
    phase === 'intro_fight';
  const isEndActive = phase === 'end_banner' || phase === 'end_highlight';

  return {
    phase,
    isActive: phase !== 'idle',
    isIntroActive,
    isEndActive,
    gameType,
    cameraOverrideRef,
    highlightProgressRef,
    stakes,
    homeName,
    awayName,
    outcome,
    outcomeSubtitle,
    highlightProgress,
    startIntro,
    startEndSequence,
    skipHighlight,
    resetSequence,
  };
}
