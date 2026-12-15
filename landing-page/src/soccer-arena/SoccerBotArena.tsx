import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Bluetooth,
  Bot,
  Camera,
  Check,
  Copy,
  Gamepad2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RefreshCw,
  Smartphone,
  Users,
  Swords,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { MobileJoystick, type JoystickOutput } from './MobileJoystick';
import {
  buildControllerUrl,
  createArenaWirelessHost,
  type ArenaWirelessHost,
  type WirelessHostStatus,
} from './wirelessLink';
import {
  createInitialMatchState,
  DEFAULT_SPEED_LEVEL,
  resetFullMatch,
  setMatchMode,
  speedLevelToPwm,
  startKickoffCountdown,
  stepMatchPhysics,
} from './physics';
import { createSoccerArenaScene, type SoccerArenaSceneController } from './scene';
import type { CameraMode, GameMode, MatchPhase, TeamSide } from './types';

export interface SoccerBotArenaProps {
  darkMode: boolean;
}

interface WebSerialPort {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(): Promise<WebSerialPort>;
  };
}

type BtControllerStatus = 'disconnected' | 'listening' | 'connected';

interface HudSnapshot {
  mode: GameMode;
  phase: MatchPhase;
  scoreHome: number;
  scoreAway: number;
  lastScorer: TeamSide | null;
  countdownLabel: '3' | '2' | '1' | 'START!' | null;
  deadlockCount: 1 | 2 | 3 | null;
  idleCountdown: number | null;
  pwmLeft: number;
  pwmRight: number;
  speedPwm: number;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function SoccerBotArena({ darkMode }: SoccerBotArenaProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);

  const [nearViewport, setNearViewport] = useState(false);
  const [inView, setInView] = useState(false);
  const [arenaFocused, setArenaFocused] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => {
    if (typeof window === 'undefined') return { w: 1280, h: 800 };
    return { w: window.innerWidth, h: window.innerHeight };
  });
  const [cameraMode, setCameraMode] = useState<CameraMode>('overhead');
  const [speedLevel, setSpeedLevel] = useState<number>(DEFAULT_SPEED_LEVEL);
  const [showJoystick, setShowJoystick] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900;
  });
  const [glbReady, setGlbReady] = useState<boolean | null>(null);
  const [btStatus, setBtStatus] = useState<BtControllerStatus>('disconnected');
  const [btHint, setBtHint] = useState<string | null>(null);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [phoneHostStatus, setPhoneHostStatus] = useState<WirelessHostStatus | null>(null);
  const [qrP1, setQrP1] = useState<string>('');
  const [qrP2, setQrP2] = useState<string>('');
  const [copiedSlot, setCopiedSlot] = useState<'p1' | 'p2' | null>(null);

  const matchRef = useRef(createInitialMatchState('1v1-cpu', DEFAULT_SPEED_LEVEL));
  const sceneRef = useRef<SoccerArenaSceneController | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const nativeFsEnteredRef = useRef(false);
  const joystickRef = useRef<JoystickOutput>({ throttle: 0, turn: 0, active: false });
  const joystickP2Ref = useRef<JoystickOutput>({ throttle: 0, turn: 0, active: false });
  const phoneP1Ref = useRef<{ throttle: number; turn: number; speedLevel: number; active: boolean }>({
    throttle: 0,
    turn: 0,
    speedLevel: DEFAULT_SPEED_LEVEL,
    active: false,
  });
  const phoneP2Ref = useRef<{ throttle: number; turn: number; speedLevel: number; active: boolean }>({
    throttle: 0,
    turn: 0,
    speedLevel: DEFAULT_SPEED_LEVEL,
    active: false,
  });
  const phoneHostRef = useRef<ArenaWirelessHost | null>(null);
  const btInputRef = useRef<{ throttle: number; turn: number; active: boolean; lastByteAt: number }>({
    throttle: 0,
    turn: 0,
    active: false,
    lastByteAt: 0,
  });
  const btPortRef = useRef<WebSerialPort | null>(null);
  const btReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const smoothInputRef = useRef<{ throttle: number; turn: number }>({ throttle: 0, turn: 0 });
  const smoothP2InputRef = useRef<{ throttle: number; turn: number }>({ throttle: 0, turn: 0 });
  const povDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const speedLevelRef = useRef(speedLevel);
  speedLevelRef.current = speedLevel;

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    mode: '1v1-cpu',
    phase: 'READY',
    scoreHome: 0,
    scoreAway: 0,
    lastScorer: null,
    countdownLabel: null,
    deadlockCount: null,
    idleCountdown: null,
    pwmLeft: 0,
    pwmRight: 0,
    speedPwm: speedLevelToPwm(DEFAULT_SPEED_LEVEL),
  }));

  const syncHudFromState = useCallback(() => {
    const s = matchRef.current;
    setHud((prev) => {
      const nextIdle = s.idleCountdown !== null ? Number(s.idleCountdown.toFixed(1)) : null;
      let nextCountdown: '3' | '2' | '1' | 'START!' | null = null;
      if (s.phase === 'COUNTDOWN') {
        const n = Math.ceil(s.countdownTimer);
        nextCountdown = n >= 3 ? '3' : n === 2 ? '2' : '1';
      } else if (s.phase === 'PLAYING' && s.startFlashTimer > 0) {
        nextCountdown = 'START!';
      }

      if (
        prev.mode === s.mode &&
        prev.phase === s.phase &&
        prev.scoreHome === s.scoreHome &&
        prev.scoreAway === s.scoreAway &&
        prev.lastScorer === s.lastScorer &&
        prev.countdownLabel === nextCountdown &&
        prev.deadlockCount === s.deadlockCount &&
        prev.idleCountdown === nextIdle &&
        prev.pwmLeft === s.telemetry.pwmLeft &&
        prev.pwmRight === s.telemetry.pwmRight &&
        prev.speedPwm === s.telemetry.speedPwm
      ) {
        return prev;
      }
      return {
        mode: s.mode,
        phase: s.phase,
        scoreHome: s.scoreHome,
        scoreAway: s.scoreAway,
        lastScorer: s.lastScorer,
        countdownLabel: nextCountdown,
        deadlockCount: s.deadlockCount,
        idleCountdown: nextIdle,
        pwmLeft: s.telemetry.pwmLeft,
        pwmRight: s.telemetry.pwmRight,
        speedPwm: s.telemetry.speedPwm,
      };
    });
  }, []);

  // Lazy-mount WebGL when scrolled near & pause animation when offscreen
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const mountObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setNearViewport(true);
          mountObserver.disconnect();
        }
      },
      { rootMargin: '360px' },
    );
    mountObserver.observe(el);

    const viewObserver = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.05 },
    );
    viewObserver.observe(el);

    return () => {
      mountObserver.disconnect();
      viewObserver.disconnect();
    };
  }, []);

  // Track viewport size & orientation for automatic fullscreen landscape rotation
  useEffect(() => {
    const updateViewport = () => {
      const vv = window.visualViewport;
      const w = Math.round(vv?.width ?? window.innerWidth);
      const h = Math.round(vv?.height ?? window.innerHeight);
      setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      window.visualViewport?.removeEventListener('resize', updateViewport);
    };
  }, []);

  // Keep React fullscreen state synced if user exits native browser fullscreen (Esc / Back gesture)
  useEffect(() => {
    const onFsChange = () => {
      const fsEl =
        document.fullscreenElement ??
        (document as Document & { webkitFullscreenElement?: Element | null })
          .webkitFullscreenElement;
      if (fsEl) {
        nativeFsEnteredRef.current = true;
      } else if (nativeFsEnteredRef.current) {
        nativeFsEnteredRef.current = false;
        setFullscreen(false);
        const orient = screen.orientation as { unlock?: () => void } | undefined;
        try {
          orient?.unlock?.();
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const isPortraitMobile = viewport.h > viewport.w && viewport.w < 900;
  const isCssRotatedLandscape = fullscreen && isPortraitMobile;

  // Lock body scroll and hide global navbar/chat widget in fullscreen mode
  useEffect(() => {
    if (!fullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('eira-lab-fullscreen');
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.classList.remove('eira-lab-fullscreen');
    };
  }, [fullscreen]);

  // Mount Three.js scene once nearViewport
  useEffect(() => {
    if (!nearViewport) return;
    const container = canvasHostRef.current;
    if (!container) return;

    const controller = createSoccerArenaScene(container, {
      darkMode,
      cameraMode,
      onModelLoaded: (ok) => setGlbReady(ok),
    });
    sceneRef.current = controller;

    // Initial render
    controller.syncState(matchRef.current, 0.016);

    const ro = new ResizeObserver(() => {
      controller.resize();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      controller.dispose();
      sceneRef.current = null;
    };
    // Theme & cameraMode are updated reactively via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearViewport]);

  // Sync dark/light theme to Three.js background
  useEffect(() => {
    sceneRef.current?.setTheme(darkMode);
  }, [darkMode]);

  // Sync camera mode
  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  // Resize when toggling fullscreen or rotating into landscape
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      sceneRef.current?.resize();
    });
    const t = window.setTimeout(() => {
      sceneRef.current?.resize();
    }, 180);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [fullscreen, isCssRotatedLandscape, viewport.w, viewport.h]);

  const enterFullscreen = useCallback(async () => {
    setFullscreen(true);
    const isTouchOrNarrow =
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900;

    if (isTouchOrNarrow) {
      setShowJoystick(true);
    }

    // Request true browser fullscreen on <html> (hides browser search/address bar on desktop & Android)
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const fsEl =
      document.fullscreenElement ??
      (document as Document & { webkitFullscreenElement?: Element | null })
        .webkitFullscreenElement;

    if (!fsEl) {
      try {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen({ navigationUI: 'hide' });
          nativeFsEnteredRef.current = true;
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
          nativeFsEnteredRef.current = true;
        }
      } catch {
        // Fallback: CSS fullscreen overlay (e.g. iOS Safari where Fullscreen API is unavailable)
      }
    }

    // Separately lock to landscape on mobile/touch devices when supported
    if (isTouchOrNarrow) {
      try {
        const orient = screen.orientation as { lock?: (mode: string) => Promise<void> } | undefined;
        if (orient?.lock) {
          await orient.lock('landscape');
        }
      } catch {
        // isCssRotatedLandscape automatically rotates stageRef 90deg into landscape
      }
    }
  }, []);

  const exitFullscreen = useCallback(async () => {
    setFullscreen(false);
    nativeFsEnteredRef.current = false;
    try {
      const orient = screen.orientation as { unlock?: () => void } | undefined;
      orient?.unlock?.();
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (doc.fullscreenElement && doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // ignore
    }
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (fullscreen) {
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, [fullscreen, enterFullscreen, exitFullscreen]);

  // Actions
  const handleOpenModeSelect = useCallback(() => {
    const s = matchRef.current;
    s.phase = 'MODE_SELECT';
    keysRef.current.clear();
    joystickRef.current = { throttle: 0, turn: 0, active: false };
    setArenaFocused(true);
    syncHudFromState();
  }, [syncHudFromState]);

  const handleSelectMode = useCallback(
    (mode: GameMode) => {
      const s = matchRef.current;
      setMatchMode(s, mode);
      startKickoffCountdown(s);
      keysRef.current.clear();
      smoothInputRef.current = { throttle: 0, turn: 0 };
      smoothP2InputRef.current = { throttle: 0, turn: 0 };
      setArenaFocused(true);
      syncHudFromState();

      const isTouchOrNarrow =
        window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900;
      if (isTouchOrNarrow) {
        // Force clean Top View on phone when starting
        setCameraMode('overhead');
        sceneRef.current?.setCameraMode('overhead');
        if (!fullscreen) {
          void enterFullscreen();
        }
      }

      // Immediately sync scene so new robots appear right away
      sceneRef.current?.syncState(s, 0.016);
    },
    [fullscreen, enterFullscreen, syncHudFromState],
  );

  const handleTogglePlay = useCallback(() => {
    const s = matchRef.current;
    if (s.phase === 'PLAYING' || s.phase === 'COUNTDOWN') {
      s.phase = 'PAUSED';
      syncHudFromState();
    } else if (s.phase === 'READY') {
      handleOpenModeSelect();
    } else if (s.phase === 'MODE_SELECT') {
      handleSelectMode(s.mode);
    } else {
      s.phase = 'PLAYING';
      setArenaFocused(true);
      syncHudFromState();
    }
  }, [handleOpenModeSelect, handleSelectMode, syncHudFromState]);

  /** Kickoff = Restart current match (0:0 + 3-2-1 countdown) */
  const handleKickoff = useCallback(() => {
    const s = matchRef.current;
    resetFullMatch(s);
    if (s.phase !== 'READY' && s.phase !== 'MODE_SELECT') {
      startKickoffCountdown(s);
    }
    setArenaFocused(true);
    syncHudFromState();
    sceneRef.current?.syncState(s, 0.016);
  }, [syncHudFromState]);

  /** Reset = Open game mode picker so player can choose a new mode */
  const handleReset = useCallback(() => {
    handleOpenModeSelect();
  }, [handleOpenModeSelect]);

  const handleStartOver = useCallback(() => {
    const s = matchRef.current;
    resetFullMatch(s);
    startKickoffCountdown(s);
    setArenaFocused(true);
    syncHudFromState();
    sceneRef.current?.syncState(s, 0.016);
  }, [syncHudFromState]);

  const handleStopNow = useCallback(() => {
    keysRef.current.clear();
    joystickRef.current = { throttle: 0, turn: 0, active: false };
    smoothInputRef.current = { throttle: 0, turn: 0 };
    const p1 = matchRef.current.robots[0];
    if (p1) {
      p1.vx = 0;
      p1.vz = 0;
      p1.omega = 0;
      p1.pwmLeft = 0;
      p1.pwmRight = 0;
    }
    syncHudFromState();
  }, [syncHudFromState]);

  const handleJoystickChange = useCallback((output: JoystickOutput) => {
    joystickRef.current = output;
    if (output.active && (Math.abs(output.throttle) > 0.05 || Math.abs(output.turn) > 0.05)) {
      const s = matchRef.current;
      if (s.phase === 'READY' || s.phase === 'PAUSED') {
        s.phase = 'PLAYING';
      }
      setArenaFocused(true);
    }
  }, []);

  const handleJoystickP2Change = useCallback((output: JoystickOutput) => {
    joystickP2Ref.current = output;
    if (output.active && (Math.abs(output.throttle) > 0.05 || Math.abs(output.turn) > 0.05)) {
      const s = matchRef.current;
      if (s.phase === 'READY' || s.phase === 'PAUSED') {
        s.phase = 'PLAYING';
      }
      setArenaFocused(true);
    }
  }, []);

  // Desktop keyboard controls (WASD / Arrows / 0-9 / Space / Esc)
  useEffect(() => {
    const DRIVE_CODES = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'KeyQ',
      'KeyE',
    ]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;

      const isActive = arenaFocused || fullscreen;

      if (e.code === 'Escape' && isActive) {
        keysRef.current.clear();
        setArenaFocused(false);
        if (fullscreen) void exitFullscreen();
        return;
      }

      if (!isActive) return;

      // Speed keys 0-9
      if (e.key >= '0' && e.key <= '9' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setSpeedLevel(Number(e.key));
        return;
      }

      if (e.code === 'KeyR' && cameraModeRef.current === 'chase') {
        sceneRef.current?.resetChasePov();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      if (DRIVE_CODES.has(e.code)) {
        e.preventDefault();
        keysRef.current.add(e.code);
        if (e.code !== 'KeyQ' && e.code !== 'KeyE') {
          const s = matchRef.current;
          if (s.phase === 'READY' || s.phase === 'PAUSED') {
            s.phase = 'PLAYING';
            syncHudFromState();
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (DRIVE_CODES.has(e.code)) {
        keysRef.current.delete(e.code);
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [arenaFocused, fullscreen, exitFullscreen, handleTogglePlay, syncHudFromState]);

  const handleDisconnectBt = useCallback(async () => {
    try {
      if (btReaderRef.current) {
        await btReaderRef.current.cancel();
        btReaderRef.current.releaseLock();
        btReaderRef.current = null;
      }
      if (btPortRef.current) {
        await btPortRef.current.close();
        btPortRef.current = null;
      }
    } catch {
      // Ignore close errors if port already dropped
    }
    btInputRef.current = { throttle: 0, turn: 0, active: false, lastByteAt: 0 };
    setBtStatus('disconnected');
    setBtHint(null);
  }, []);

  const handleToggleBtController = useCallback(async () => {
    if (btStatus !== 'disconnected') {
      await handleDisconnectBt();
      return;
    }

    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      setBtHint('Use Chrome, Edge, or Brave on desktop for Bluetooth COM serial.');
      return;
    }

    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 115200 });
      btPortRef.current = port;
      setBtStatus('listening');
      setBtHint('Port open! Now press "1. Connect" on your Erovoutika Controller.');

      if (!port.readable) return;
      const reader = port.readable.getReader();
      btReaderRef.current = reader;

      let markedConnected = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value || value.length === 0) continue;

        if (!markedConnected) {
          markedConnected = true;
          setBtStatus('connected');
          setBtHint(null);
        }

        const nowMs = performance.now();
        for (let i = 0; i < value.length; i++) {
          const ch = String.fromCharCode(value[i]);
          if (ch >= '0' && ch <= '9') {
            setSpeedLevel(Number(ch));
          } else if (ch === 'q' || ch === 'Q') {
            setSpeedLevel(9);
          } else if (ch === 'F' || ch === 'f') {
            btInputRef.current = { throttle: 1, turn: 0, active: true, lastByteAt: nowMs };
          } else if (ch === 'B' || ch === 'b') {
            btInputRef.current = { throttle: -1, turn: 0, active: true, lastByteAt: nowMs };
          } else if (ch === 'L' || ch === 'l') {
            btInputRef.current = { throttle: 0, turn: 1, active: true, lastByteAt: nowMs };
          } else if (ch === 'R' || ch === 'r') {
            btInputRef.current = { throttle: 0, turn: -1, active: true, lastByteAt: nowMs };
          } else if (ch === 'G' || ch === 'g') {
            btInputRef.current = { throttle: 1, turn: 0.85, active: true, lastByteAt: nowMs };
          } else if (ch === 'I' || ch === 'i') {
            btInputRef.current = { throttle: 1, turn: -0.85, active: true, lastByteAt: nowMs };
          } else if (ch === 'H' || ch === 'h') {
            btInputRef.current = { throttle: -1, turn: 0.85, active: true, lastByteAt: nowMs };
          } else if (ch === 'J' || ch === 'j') {
            btInputRef.current = { throttle: -1, turn: -0.85, active: true, lastByteAt: nowMs };
          } else if (ch === 'S' || ch === 's') {
            btInputRef.current = { throttle: 0, turn: 0, active: false, lastByteAt: nowMs };
          }
        }
      }
    } catch (err) {
      // User cancelled picker or port dropped
      if (err instanceof Error && err.name !== 'NotFoundError') {
        setBtHint('Could not open COM port. Make sure no other app is using it.');
      }
    } finally {
      await handleDisconnectBt();
    }
  }, [btStatus, handleDisconnectBt]);

  // Clean up Web Serial port & Wireless Phone Host on unmount
  useEffect(() => {
    return () => {
      void handleDisconnectBt();
      phoneHostRef.current?.destroy();
      phoneHostRef.current = null;
    };
  }, [handleDisconnectBt]);

  const handleOpenPhoneHub = useCallback(() => {
    setPhoneModalOpen(true);
    if (phoneHostRef.current) return;

    const host = createArenaWirelessHost({
      onStatus: (status) => {
        setPhoneHostStatus(status);
      },
      onDrive: (pkt) => {
        if (pkt.slot === 'p1') {
          phoneP1Ref.current = {
            throttle: pkt.throttle,
            turn: pkt.turn,
            speedLevel: pkt.speedLevel,
            active: pkt.active,
          };
          setSpeedLevel(pkt.speedLevel);
        } else {
          phoneP2Ref.current = {
            throttle: pkt.throttle,
            turn: pkt.turn,
            speedLevel: pkt.speedLevel,
            active: pkt.active,
          };
        }
      },
      onAction: (pkt) => {
        if (pkt.action === 'camera') {
          setCameraMode((m) => (m === 'overhead' ? 'chase' : 'overhead'));
        } else if (pkt.action === 'pause') {
          handleTogglePlay();
        } else if (pkt.action === 'kickoff') {
          handleKickoff();
        }
      },
    });
    phoneHostRef.current = host;

    const url1 = buildControllerUrl(host.roomCode, 'p1');
    const url2 = buildControllerUrl(host.roomCode, 'p2');
    void QRCode.toDataURL(url1, { width: 200, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }).then(
      setQrP1,
    );
    void QRCode.toDataURL(url2, { width: 200, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } }).then(
      setQrP2,
    );
  }, [handleKickoff, handleTogglePlay]);

  const handleCopyPhoneUrl = useCallback((slot: 'p1' | 'p2') => {
    const code = phoneHostRef.current?.roomCode;
    if (!code) return;
    const url = buildControllerUrl(code, slot);
    void navigator.clipboard?.writeText(url);
    setCopiedSlot(slot);
    window.setTimeout(() => setCopiedSlot((c) => (c === slot ? null : c)), 1600);
  }, []);

  // Main simulation & render loop (only runs while visible)
  useEffect(() => {
    if (!nearViewport || (!inView && !fullscreen)) return;

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Merge keyboard + mobile joystick inputs
      const keys = keysRef.current;
      const isTwoPlayer = matchRef.current.mode === '2p-1v1';

      let p1Throttle = 0;
      let p1Turn = 0;
      if (keys.has('KeyW') || (!isTwoPlayer && keys.has('ArrowUp'))) p1Throttle += 1;
      if (keys.has('KeyS') || (!isTwoPlayer && keys.has('ArrowDown'))) p1Throttle -= 1;
      if (keys.has('KeyA') || (!isTwoPlayer && keys.has('ArrowLeft'))) p1Turn += 1;
      if (keys.has('KeyD') || (!isTwoPlayer && keys.has('ArrowRight'))) p1Turn -= 1;

      if (joystickRef.current.active) {
        p1Throttle = joystickRef.current.throttle;
        p1Turn = joystickRef.current.turn;
      }
      if (phoneP1Ref.current.active) {
        p1Throttle = phoneP1Ref.current.throttle;
        p1Turn = phoneP1Ref.current.turn;
      }

      // Erovoutika Bluetooth SPP Controller override (real F/B/L/R/S + 0-9 serial protocol)
      let usingBtController = false;
      if (btInputRef.current.lastByteAt > 0 && now - btInputRef.current.lastByteAt > 1200) {
        btInputRef.current.throttle = 0;
        btInputRef.current.turn = 0;
        btInputRef.current.active = false;
      }
      if (btInputRef.current.active) {
        p1Throttle = btInputRef.current.throttle;
        p1Turn = btInputRef.current.turn;
        usingBtController = true;
      }

      // Exponential low-pass filter on drive inputs so thumb/key transitions feel silky smooth
      const inputAlpha = 1 - Math.exp(-15 * dt);
      smoothInputRef.current.throttle += (p1Throttle - smoothInputRef.current.throttle) * inputAlpha;
      smoothInputRef.current.turn += (p1Turn - smoothInputRef.current.turn) * inputAlpha;
      if (Math.abs(smoothInputRef.current.throttle) < 0.005) smoothInputRef.current.throttle = 0;
      if (Math.abs(smoothInputRef.current.turn) < 0.005) smoothInputRef.current.turn = 0;

      let p2Input = null;
      if (isTwoPlayer) {
        let p2Throttle = 0;
        let p2Turn = 0;
        if (keys.has('ArrowUp')) p2Throttle += 1;
        if (keys.has('ArrowDown')) p2Throttle -= 1;
        if (keys.has('ArrowLeft')) p2Turn += 1;
        if (keys.has('ArrowRight')) p2Turn -= 1;

        if (joystickP2Ref.current.active) {
          p2Throttle = joystickP2Ref.current.throttle;
          p2Turn = joystickP2Ref.current.turn;
        }
        if (phoneP2Ref.current.active) {
          p2Throttle = phoneP2Ref.current.throttle;
          p2Turn = phoneP2Ref.current.turn;
        }

        smoothP2InputRef.current.throttle +=
          (p2Throttle - smoothP2InputRef.current.throttle) * inputAlpha;
        smoothP2InputRef.current.turn += (p2Turn - smoothP2InputRef.current.turn) * inputAlpha;
        if (Math.abs(smoothP2InputRef.current.throttle) < 0.005) {
          smoothP2InputRef.current.throttle = 0;
        }
        if (Math.abs(smoothP2InputRef.current.turn) < 0.005) {
          smoothP2InputRef.current.turn = 0;
        }
        p2Input = {
          throttle: smoothP2InputRef.current.throttle,
          turn: smoothP2InputRef.current.turn,
          speedLevel: phoneP2Ref.current.active ? phoneP2Ref.current.speedLevel : speedLevelRef.current,
          // Overhead = screen-relative (Right/Left/Up/Down); Chase = behind-the-car (Up=forward)
          controlMode: (cameraModeRef.current === 'overhead' ? 'arcade' : 'car') as
            | 'arcade'
            | 'car',
        };
      }

      // Keyboard Q/E third-person POV orbit
      if (cameraModeRef.current === 'chase') {
        let povTurn = 0;
        if (keys.has('KeyQ')) povTurn += 1;
        if (keys.has('KeyE')) povTurn -= 1;
        if (povTurn !== 0) {
          sceneRef.current?.rotateChasePov(povTurn * 2.1 * dt, 0);
        }
      }

      stepMatchPhysics(
        matchRef.current,
        {
          throttle: smoothInputRef.current.throttle,
          turn: smoothInputRef.current.turn,
          speedLevel: speedLevelRef.current,
          // Physical BT controller always drives in tank/car mode (F=forward, L=left, R=right)
          controlMode:
            usingBtController || cameraModeRef.current === 'chase' ? 'car' : 'arcade',
        },
        p2Input,
        dt,
      );

      sceneRef.current?.syncState(matchRef.current, dt);

      // Throttle React HUD state updates to ~8Hz for smooth 60fps WebGL
      hudTimer += dt;
      if (hudTimer >= 0.125) {
        hudTimer = 0;
        syncHudFromState();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [nearViewport, inView, fullscreen, syncHudFromState]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (cameraMode !== 'chase' || povDragRef.current.pointerId !== null) return;
    povDragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (povDragRef.current.pointerId !== e.pointerId) return;
    const rawDx = e.clientX - povDragRef.current.lastX;
    const rawDy = e.clientY - povDragRef.current.lastY;
    povDragRef.current.lastX = e.clientX;
    povDragRef.current.lastY = e.clientY;
    const dx = isCssRotatedLandscape ? rawDy : rawDx;
    const dy = isCssRotatedLandscape ? -rawDx : rawDy;
    sceneRef.current?.rotateChasePov(-dx * 0.007, dy * 0.005);
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (povDragRef.current.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    povDragRef.current.pointerId = null;
  };

  const cardBg = darkMode ? 'rgba(15, 23, 42, 0.78)' : 'rgba(255, 255, 255, 0.9)';
  const hairline = darkMode ? 'rgba(233, 237, 245, 0.14)' : 'rgba(11, 19, 36, 0.12)';
  const inkSecondary = darkMode ? '#94A3B8' : '#475569';

  const isPlaying =
    hud.phase === 'PLAYING' ||
    hud.phase === 'COUNTDOWN' ||
    hud.phase === 'GOAL_CELEBRATION';

  return (
    <div ref={hostRef} className="mx-auto max-w-6xl">
      {/* Section Header */}
      <div className="mb-6 flex flex-col items-center justify-between gap-4 text-center sm:mb-8 lg:flex-row lg:items-end lg:text-left">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#F05A1A]">
            Interactive 3D Robotics Game
          </p>
          <h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-4xl">
            E-SoccerBot V1 Arena
          </h2>
          <p
            style={{ color: inkSecondary }}
            className="mt-2 max-w-2xl text-sm leading-relaxed sm:text-base"
          >
            Drive the Erobot V1.5 SoccerBot on our 3D indoor pitch using{' '}
            <span className="font-mono text-xs font-semibold text-[#F05A1A]">WASD</span> / Arrow
            keys or the touch joystick. Trap the ball in the front scoop, outmaneuver the CPU bot,
            and score.
          </p>
        </div>

        {/* Live Telemetry Chip */}
        <div
          style={{ borderColor: hairline, backgroundColor: cardBg }}
          className="inline-flex items-center gap-3 rounded-xl border px-3.5 py-2 font-mono text-[11px] backdrop-blur-md"
        >
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                isPlaying ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span>{isPlaying ? 'LIVE' : 'STANDBY'}</span>
          </span>
          <span className="opacity-30">|</span>
          <span>L:{hud.pwmLeft}</span>
          <span>R:{hud.pwmRight}</span>
          <span className="text-[#F05A1A]">SPD:{hud.speedPwm}</span>
        </div>
      </div>

      {/* Fullscreen dark backdrop behind rotated landscape container */}
      {fullscreen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[74] bg-[#070d19]"
        />
      )}

      {/* Main Arena Stage (supports full-viewport mobile landscape fullscreen) */}
      <div
        ref={stageRef}
        tabIndex={0}
        onClick={() => setArenaFocused(true)}
        onFocus={() => setArenaFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setArenaFocused(false);
          }
        }}
        style={
          isCssRotatedLandscape
            ? {
                borderColor: arenaFocused ? '#F05A1A' : hairline,
                width: `${viewport.h}px`,
                height: `${viewport.w}px`,
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%) rotate(90deg)',
                transformOrigin: 'center center',
              }
            : { borderColor: arenaFocused ? '#F05A1A' : hairline }
        }
        className={
          fullscreen
            ? isCssRotatedLandscape
              ? 'fixed z-[75] flex flex-col bg-[#070d19] outline-none'
              : 'fixed inset-0 z-[75] flex flex-col bg-[#070d19] outline-none'
            : `relative overflow-hidden rounded-2xl border shadow-[var(--sc-e3)] outline-none transition-colors ${
                arenaFocused ? 'ring-2 ring-[#F05A1A]/35' : ''
              }`
        }
      >
        {/* Top HUD Bar — single non-wrapping row in fullscreen/desktop, 2 tidy rows on portrait mobile card */}
        <div
          className={`z-20 flex gap-2 border-b px-2.5 py-1.5 sm:px-4 sm:py-2 ${
            fullscreen
              ? 'flex-row items-center justify-between overflow-x-auto'
              : 'flex-col sm:flex-row sm:items-center sm:justify-between'
          } ${
            darkMode || fullscreen
              ? 'border-white/10 bg-slate-950/85 text-slate-100'
              : 'border-slate-900/10 bg-white/90 text-slate-900'
          } backdrop-blur-md`}
        >
          {/* Scoreboard + (non-fullscreen portrait mobile) top-right Fullscreen button */}
          <div className="flex shrink-0 items-center justify-between gap-2">
            <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[11px] sm:gap-2 sm:text-xs">
              {hud.mode === '3v3-cpu' ? (
                <>
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-500/15 px-2 py-1 font-bold text-sky-400">
                    <span className="h-2 w-2 rounded-full bg-sky-400" />
                    BLUE {hud.scoreHome}
                  </span>
                  <span className="font-bold opacity-50">:</span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-red-500/15 px-2 py-1 font-bold text-red-400">
                    {hud.scoreAway} RED
                    <span className="h-2 w-2 rounded-full bg-red-400" />
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F05A1A]/15 px-2 py-1 font-bold text-[#F05A1A]">
                    <span className="h-2 w-2 rounded-full bg-[#F05A1A]" />
                    {hud.mode === '2p-1v1' ? 'P1' : 'YOU'} {hud.scoreHome}
                  </span>
                  <span className="font-bold opacity-50">:</span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-500/15 px-2 py-1 font-bold text-sky-400">
                    {hud.scoreAway} {hud.mode === '2p-1v1' ? 'P2' : 'CPU'}
                    <span className="h-2 w-2 rounded-full bg-sky-400" />
                  </span>
                </>
              )}
            </div>

            {!fullscreen && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleToggleFullscreen();
                }}
                title="Fullscreen Arena (Landscape on Mobile)"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-current/20 px-2.5 py-1.5 font-mono text-xs transition-colors hover:bg-current/10 sm:hidden"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Action Controls — single non-wrapping row with horizontal scroll if needed */}
          <div className="flex shrink-0 flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap sm:gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleTogglePlay();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#F05A1A] px-2.5 py-1 font-mono text-[11px] font-semibold text-white shadow-sm transition-opacity hover:opacity-90 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleKickoff();
              }}
              title="Restart match (0:0 kickoff)"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-current/15 px-2 py-1 font-mono text-[11px] transition-colors hover:bg-current/10 sm:px-2.5 sm:py-1.5 sm:text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Kickoff</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleReset();
              }}
              title="Reset and pick a new game mode"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-current/15 px-2 py-1 font-mono text-[11px] transition-colors hover:bg-current/10 sm:px-2.5 sm:py-1.5 sm:text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenModeSelect();
              }}
              title="Change game mode"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2 py-1 font-mono text-[11px] text-sky-400 transition-colors hover:bg-sky-500/25 sm:px-2.5 sm:py-1.5 sm:text-xs"
            >
              {hud.mode === '2p-1v1' ? (
                <Users className="h-3.5 w-3.5" />
              ) : hud.mode === '3v3-cpu' ? (
                <Swords className="h-3.5 w-3.5" />
              ) : (
                <Bot className="h-3.5 w-3.5" />
              )}
              <span>{hud.mode === '2p-1v1' ? '2P 1v1' : hud.mode === '3v3-cpu' ? '3v3' : '1v1 CPU'}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCameraMode((m) => (m === 'overhead' ? 'chase' : 'overhead'));
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-current/15 px-2 py-1 font-mono text-[11px] transition-colors hover:bg-current/10 sm:px-2.5 sm:py-1.5 sm:text-xs"
            >
              <Camera className="h-3.5 w-3.5" />
              {cameraMode === 'overhead' ? 'Overhead' : 'Chase'}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenPhoneHub();
              }}
              title="Connect 1 or 2 Phones as Wireless Landscape Controllers (QR Code)"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] transition-colors sm:px-2.5 sm:py-1.5 sm:text-xs ${
                phoneHostStatus && (phoneHostStatus.p1Connected || phoneHostStatus.p2Connected)
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                  : 'border-[#F05A1A]/40 bg-[#F05A1A]/10 text-[#F05A1A] hover:bg-[#F05A1A]/20'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {phoneHostStatus && (phoneHostStatus.p1Connected || phoneHostStatus.p2Connected)
                  ? `Phone ${(phoneHostStatus.p1Connected ? 1 : 0) + (phoneHostStatus.p2Connected ? 1 : 0)}P`
                  : 'Phone'}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleToggleBtController();
              }}
              title={
                btStatus === 'connected'
                  ? 'Erovoutika Bluetooth Controller connected (click to disconnect)'
                  : btStatus === 'listening'
                    ? 'COM port open — press 1. Connect on your Erovoutika Controller'
                    : 'Connect Erovoutika Bluetooth Controller (select Incoming COM6)'
              }
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] transition-colors sm:px-2.5 sm:py-1.5 sm:text-xs ${
                btStatus === 'connected'
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                  : btStatus === 'listening'
                    ? 'animate-pulse border-amber-400/60 bg-amber-500/20 text-amber-300'
                    : 'border-current/15 opacity-80 hover:opacity-100'
              }`}
            >
              <Bluetooth className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {btStatus === 'connected' ? 'BT Live' : btStatus === 'listening' ? 'BT Wait…' : 'BT Ctrl'}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowJoystick((v) => !v);
              }}
              title="Toggle touch joystick overlay"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] transition-colors sm:px-2.5 sm:py-1.5 sm:text-xs ${
                showJoystick
                  ? 'border-[#F05A1A]/50 bg-[#F05A1A]/15 text-[#F05A1A]'
                  : 'border-current/15 opacity-75 hover:opacity-100'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Joystick</span>
            </button>

            {/* Top-right Fullscreen button (always visible in fullscreen & on desktop) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleToggleFullscreen();
              }}
              title={fullscreen ? 'Exit Fullscreen' : 'Fullscreen Arena (Landscape on Mobile)'}
              className={`${
                fullscreen ? 'inline-flex' : 'hidden sm:inline-flex'
              } cursor-pointer items-center gap-1 rounded-lg border border-current/20 px-2.5 py-1.5 font-mono text-xs transition-colors hover:bg-current/10`}
            >
              {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* 3D WebGL Viewport */}
        <div
          className={`relative w-full ${
            fullscreen ? 'flex-1 min-h-0' : 'h-[320px] sm:h-[480px] lg:h-[540px]'
          }`}
        >
          <div
            ref={canvasHostRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onDoubleClick={() => {
              if (cameraMode === 'chase') sceneRef.current?.resetChasePov();
            }}
            style={{ touchAction: cameraMode === 'chase' ? 'none' : 'auto' }}
            className={`h-full w-full ${cameraMode === 'chase' ? 'cursor-grab active:cursor-grabbing' : ''}`}
          />

          {/* Split-Screen Divider & P1/P2 Labels (2-Player 1v1 Chase view only) */}
          {cameraMode === 'chase' &&
            hud.mode === '2p-1v1' &&
            hud.phase !== 'READY' &&
            hud.phase !== 'MODE_SELECT' && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-[2px] -translate-x-1/2 bg-white/30 shadow-[0_0_8px_rgba(255,255,255,0.4)]"
              />
              <div className="pointer-events-none absolute left-3 top-2.5 z-10 rounded-md border border-[#F05A1A]/50 bg-slate-950/75 px-2 py-0.5 font-mono text-[10px] font-bold text-[#F05A1A] backdrop-blur-sm">
                P1 ORANGE
              </div>
              <div className="pointer-events-none absolute right-3 top-2.5 z-10 rounded-md border border-sky-400/50 bg-slate-950/75 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-400 backdrop-blur-sm">
                P2 BLUE
              </div>
            </>
          )}

          {/* Chase POV Rotation Hint */}
          {cameraMode === 'chase' && hud.phase !== 'READY' && hud.phase !== 'MODE_SELECT' && (
            <div
              className={`pointer-events-none absolute z-10 rounded-full border border-white/15 bg-slate-950/70 px-3 py-1 font-mono text-[10px] text-slate-200 backdrop-blur-md ${
                hud.mode === '2p-1v1' ? 'bottom-3 left-1/2 -translate-x-1/2' : 'right-3 top-3'
              }`}
            >
              Drag or Q/E to rotate POV · Dbl-click/R to center
            </div>
          )}

          {/* Start / Click-to-Drive Overlay */}
          {hud.phase === 'READY' && (
            <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/30 p-4 text-center backdrop-blur-[1px]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenModeSelect();
                }}
                className="pointer-events-auto inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-[#F05A1A] px-6 py-3 font-display text-sm font-semibold text-white shadow-xl shadow-[#F05A1A]/30 transition-transform hover:scale-105 active:scale-95 sm:text-base"
              >
                <Play className="h-4 w-4 fill-current" />
                Start Match
              </button>
              <p className="mt-3 hidden rounded-full bg-slate-950/75 px-3.5 py-1 font-mono text-[11px] text-slate-200 sm:block">
                1v1 vs CPU · 2 Player (1v1) · 3v3 Arena (1P + 5 CPU)
              </p>
              <p className="mt-2.5 rounded-full bg-slate-950/75 px-3 py-1 font-mono text-[10px] text-slate-200 sm:hidden">
                Tap Start Match to choose game mode
              </p>
            </div>
          )}

          {/* Mode Selection Modal (scrollable on short mobile screens) */}
          {hud.phase === 'MODE_SELECT' && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-slate-950/75 p-3 backdrop-blur-sm sm:items-center sm:p-5">
              <div className="my-auto w-full max-w-2xl rounded-2xl border border-white/15 bg-slate-950/95 p-4 text-center text-white shadow-2xl backdrop-blur-md sm:p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F05A1A]">
                  Select Game Mode
                </p>
                <h3 className="mt-1 font-display text-lg font-semibold sm:text-xl">
                  Choose Your Arena Match
                </h3>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
                  {/* 2 Player 1v1 */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMode('2p-1v1');
                    }}
                    className="group flex cursor-pointer flex-col items-center rounded-xl border border-white/15 bg-white/5 p-3.5 text-center transition-all hover:border-[#F05A1A] hover:bg-[#F05A1A]/15 active:scale-[0.98]"
                  >
                    <Users className="h-6 w-6 text-[#F05A1A]" />
                    <span className="mt-2 font-display text-sm font-semibold">2 Player (1v1)</span>
                    <span className="mt-1 font-mono text-[10px] text-slate-300">
                      Orange (WASD) vs Blue (Arrows)
                    </span>
                  </button>

                  {/* 3v3 Arena: 1P (Orange on Blue team) + 5 CPU vs Red */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMode('3v3-cpu');
                    }}
                    className="group flex cursor-pointer flex-col items-center rounded-xl border border-sky-400/35 bg-sky-500/10 p-3.5 text-center transition-all hover:border-sky-400 hover:bg-sky-500/20 active:scale-[0.98]"
                  >
                    <Swords className="h-6 w-6 text-sky-400" />
                    <span className="mt-2 font-display text-sm font-semibold">3v3 Arena</span>
                    <span className="mt-1 font-mono text-[10px] text-slate-300">
                      Blue Team (You: Orange + 2 CPU) vs 3 Red CPU
                    </span>
                  </button>

                  {/* 1v1 vs CPU */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectMode('1v1-cpu');
                    }}
                    className="group flex cursor-pointer flex-col items-center rounded-xl border border-white/15 bg-white/5 p-3.5 text-center transition-all hover:border-white/40 hover:bg-white/10 active:scale-[0.98]"
                  >
                    <Bot className="h-6 w-6 text-slate-200" />
                    <span className="mt-2 font-display text-sm font-semibold">1v1 vs CPU</span>
                    <span className="mt-1 font-mono text-[10px] text-slate-300">
                      You (Orange) vs 1 Blue CPU
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Paused Overlay — Continue or Start Over */}
          {hud.phase === 'PAUSED' && (
            <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]">
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/15 bg-slate-950/85 px-7 py-6 text-center text-white shadow-2xl backdrop-blur-md">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-amber-400">
                  Match Paused
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTogglePlay();
                    }}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#F05A1A] px-6 py-2.5 font-display text-sm font-semibold text-white shadow-lg shadow-[#F05A1A]/30 transition-transform hover:scale-105 active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Continue
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartOver();
                    }}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 font-display text-sm font-semibold text-white transition-colors hover:bg-white/20 active:scale-95"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Start Over
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3 - 2 - 1 - START! Kickoff Countdown Banner */}
          {hud.countdownLabel && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
              <div
                className={`rounded-2xl border px-8 py-4 font-display font-extrabold tracking-wider text-white shadow-2xl backdrop-blur-md ${
                  hud.countdownLabel === 'START!'
                    ? 'border-emerald-400/70 bg-emerald-500/90 text-3xl sm:text-5xl'
                    : 'border-[#F05A1A]/70 bg-slate-950/85 text-5xl sm:text-6xl'
                }`}
              >
                {hud.countdownLabel}
              </div>
            </div>
          )}

          {/* Goal Celebration Banner */}
          {hud.phase === 'GOAL_CELEBRATION' && hud.lastScorer && (
            <div className="pointer-events-none absolute inset-x-0 top-6 z-20 flex justify-center px-4">
              <div
                className={`rounded-2xl border px-6 py-3 text-center font-display text-lg font-bold tracking-wide text-white shadow-2xl backdrop-blur-md sm:text-2xl ${
                  hud.mode === '3v3-cpu'
                    ? hud.lastScorer === 'home'
                      ? 'border-sky-400/70 bg-sky-600/90'
                      : 'border-red-400/70 bg-red-600/90'
                    : hud.lastScorer === 'home'
                      ? 'border-[#F05A1A]/70 bg-[#F05A1A]/90'
                      : 'border-sky-400/70 bg-sky-600/90'
                }`}
              >
                GOAL! ·{' '}
                {hud.mode === '3v3-cpu'
                  ? hud.lastScorer === 'home'
                    ? 'BLUE TEAM SCORES!'
                    : 'RED TEAM SCORES!'
                  : hud.mode === '2p-1v1'
                    ? hud.lastScorer === 'home'
                      ? 'P1 ORANGE SCORES!'
                      : 'P2 BLUE SCORES!'
                    : hud.lastScorer === 'home'
                      ? 'YOU SCORED!'
                      : 'CPU SCORES!'}
              </div>
            </div>
          )}

          {/* 1 - 2 - 3 Stuck-Ball Countdown (Between Cars or Corner -> Pops to Center Line) */}
          {hud.deadlockCount !== null && hud.phase === 'PLAYING' && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center px-4">
              <div className="flex items-center gap-2.5 rounded-full border border-[#F05A1A]/70 bg-slate-950/90 px-4 py-1.5 font-mono text-xs font-bold tracking-wider text-white shadow-xl backdrop-blur-md">
                <span className="text-amber-300">BALL LOCKED</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#F05A1A] font-display text-sm font-extrabold text-white">
                  {hud.deadlockCount}
                </span>
              </div>
            </div>
          )}

          {/* Wireless Phone Controller QR Hub Modal (1P Orange + 2P Blue) */}
          {phoneModalOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-md"
            >
              <div className="relative max-h-full w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-4 text-slate-100 shadow-2xl sm:p-5">
                <button
                  type="button"
                  onClick={() => setPhoneModalOpen(false)}
                  aria-label="Close Phone Controller Hub"
                  className="absolute right-3 top-3 rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <Smartphone className="h-5 w-5 text-[#F05A1A]" />
                  <h3 className="font-display text-base font-bold sm:text-lg">
                    Phone Wireless Controllers (Landscape)
                  </h3>
                  {phoneHostStatus && (
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        phoneHostStatus.hostReady
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      ROOM {phoneHostStatus.roomCode} ·{' '}
                      {phoneHostStatus.hostReady ? 'READY' : 'CONNECTING…'}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-xs text-slate-400">
                  Scan a QR code with your phone camera to open the dedicated landscape gamepad. Connect 2 phones and pick <strong className="text-sky-300">2P 1v1</strong> to battle wirelessly!
                </p>

                {phoneHostStatus?.error && (
                  <p className="mt-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 font-mono text-[11px] text-red-300">
                    {phoneHostStatus.error}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* P1 Orange Phone Card */}
                  <div className="flex flex-col items-center rounded-xl border border-[#F05A1A]/45 bg-slate-950/70 p-3">
                    <div className="flex w-full items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#F05A1A]">P1 · ORANGE</span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          phoneHostStatus?.p1Connected
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {phoneHostStatus?.p1Connected ? 'CONNECTED' : 'WAITING'}
                      </span>
                    </div>
                    {qrP1 ? (
                      <img
                        src={qrP1}
                        alt="Scan for Player 1 Orange Phone Controller"
                        className="my-2.5 h-32 w-32 rounded-lg bg-white p-1.5"
                      />
                    ) : (
                      <div className="my-2.5 h-32 w-32 animate-pulse rounded-lg bg-slate-800" />
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyPhoneUrl('p1')}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#F05A1A]/40 bg-[#F05A1A]/15 py-1.5 font-mono text-[11px] font-semibold text-[#F05A1A] hover:bg-[#F05A1A]/25"
                    >
                      {copiedSlot === 'p1' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedSlot === 'p1' ? 'Copied P1 Link!' : 'Copy P1 Link'}
                    </button>
                  </div>

                  {/* P2 Blue Phone Card */}
                  <div className="flex flex-col items-center rounded-xl border border-sky-400/45 bg-slate-950/70 p-3">
                    <div className="flex w-full items-center justify-between">
                      <span className="font-mono text-xs font-bold text-sky-400">P2 · BLUE</span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          phoneHostStatus?.p2Connected
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {phoneHostStatus?.p2Connected ? 'CONNECTED' : 'WAITING'}
                      </span>
                    </div>
                    {qrP2 ? (
                      <img
                        src={qrP2}
                        alt="Scan for Player 2 Blue Phone Controller"
                        className="my-2.5 h-32 w-32 rounded-lg bg-white p-1.5"
                      />
                    ) : (
                      <div className="my-2.5 h-32 w-32 animate-pulse rounded-lg bg-slate-800" />
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyPhoneUrl('p2')}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 py-1.5 font-mono text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25"
                    >
                      {copiedSlot === 'p2' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedSlot === 'p2' ? 'Copied P2 Link!' : 'Copy P2 Link'}
                    </button>
                  </div>
                </div>

                <div className="mt-4 flex justify-end gap-2">
                  {phoneHostStatus?.p2Connected && hud.mode !== '2p-1v1' && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectMode('2p-1v1');
                        setPhoneModalOpen(false);
                      }}
                      className="rounded-xl bg-sky-500 px-4 py-2 font-mono text-xs font-bold text-slate-950 hover:bg-sky-400"
                    >
                      Start 2P 1v1 Match
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPhoneModalOpen(false)}
                    className="rounded-xl bg-[#F05A1A] px-4 py-2 font-mono text-xs font-bold text-white hover:bg-[#ff6a2b]"
                  >
                    Done · Play
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bluetooth Controller Connection Helper Toast */}
          {btHint && (
            <div className="pointer-events-none absolute inset-x-0 top-14 z-20 flex justify-center px-4">
              <div className="rounded-full border border-sky-400/50 bg-slate-950/90 px-4 py-1.5 font-mono text-xs font-medium text-sky-200 shadow-lg backdrop-blur-md">
                {btHint}
              </div>
            </div>
          )}

          {/* Idle-Ball Auto-Reset Countdown */}
          {hud.deadlockCount === null && hud.idleCountdown !== null && hud.phase === 'PLAYING' && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-20 flex justify-center px-4">
              <div className="rounded-full border border-amber-400/50 bg-slate-950/85 px-4 py-1.5 font-mono text-xs font-semibold text-amber-300 shadow-lg backdrop-blur-md">
                BALL IDLE — CENTER IN {hud.idleCountdown.toFixed(1)}s
              </div>
            </div>
          )}

          {/* Mobile Legends-style Dynamic Floating Joystick Overlay (Dual P1+P2 in 2P 1v1!) */}
          {showJoystick &&
            hud.phase !== 'READY' &&
            hud.phase !== 'MODE_SELECT' &&
            hud.phase !== 'PAUSED' && (
            <MobileJoystick
              darkMode={darkMode || fullscreen}
              speedLevel={speedLevel}
              rotatedLandscape={isCssRotatedLandscape}
              dualMode={hud.mode === '2p-1v1'}
              onChange={handleJoystickChange}
              onChangeP2={handleJoystickP2Change}
              onSpeedChange={setSpeedLevel}
              onStop={handleStopNow}
            />
          )}
        </div>

        {/* Bottom Controls Legend & Speed Selector (desktop only — mobile uses floating joystick pad) */}
        <div
          className={`z-20 hidden flex-wrap items-center justify-between gap-3 border-t px-3 py-2 text-xs sm:flex sm:px-4 ${
            darkMode || fullscreen
              ? 'border-white/10 bg-slate-950/85 text-slate-300'
              : 'border-slate-900/10 bg-white/90 text-slate-700'
          }`}
        >
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
            {hud.mode === '2p-1v1' ? (
              <span>
                <strong className="text-[#F05A1A]">P1: WASD</strong> ·{' '}
                <strong className="text-sky-400">P2: Arrow Keys</strong>
              </span>
            ) : (
              <span>
                <strong className="text-[#F05A1A]">WASD</strong> / Arrows: Drive
              </span>
            )}
            <span className="hidden sm:inline opacity-40">·</span>
            <span className="hidden sm:inline">
              <strong>0–9</strong>: Speed
            </span>
            <span className="hidden md:inline opacity-40">·</span>
            <span className="hidden md:inline">
              <strong>Space</strong>: Pause · <strong>Esc</strong>: Release keys
            </span>
            {glbReady === true && (
              <span className="hidden lg:inline text-emerald-400">· E-SoccerBot GLB Active</span>
            )}
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="opacity-75">Speed</span>
            <input
              type="range"
              min={1}
              max={9}
              step={1}
              value={speedLevel}
              aria-label="Desktop motor speed level"
              onChange={(e) => setSpeedLevel(Number(e.target.value))}
              className="h-1.5 w-24 cursor-pointer accent-[#F05A1A]"
            />
            <span className="w-16 text-right text-[#F05A1A]">
              {speedLevel} · {hud.speedPwm}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
