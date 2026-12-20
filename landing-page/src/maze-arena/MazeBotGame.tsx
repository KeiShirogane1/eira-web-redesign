import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  buildRoomJoinUrl,
  connectMatchmakingQueue,
  createArenaWirelessHost,
  generateRoomCode,
  type ArenaWirelessHost,
  type MatchmakingQueueClient,
} from '../soccer-arena/wirelessLink';
import { BlindMinimap, FullMapModal, type MinimapData } from './BlindMinimap';
import { generateMaze, randomSeed } from './mazeGenerator';
import { createMazeScene, type MazeSceneController } from './mazeScene';
import { MazeSim, type MazeStepResult } from './sensorPhysics';
import type {
  FinishPlacement,
  MazeAlgorithm,
  MazeData,
  MazeDifficulty,
  MazeDriveInput,
  MazeMode,
  MazeOptions,
  MazeRunStats,
} from './types';

/* ───────────────────────── constants & small helpers ───────────────────────── */

const DIFFICULTIES: Array<{ id: MazeDifficulty; label: string; size: string }> = [
  { id: 'easy', label: 'Easy', size: '7×7' },
  { id: 'medium', label: 'Medium', size: '11×11' },
  { id: 'hard', label: 'Hard', size: '15×15' },
];
const ALGORITHMS: Array<{ id: MazeAlgorithm; label: string }> = [
  { id: 'dfs-corridor', label: 'DFS Corridor' },
  { id: 'prim-branching', label: 'Prim Branching' },
  { id: 'braided-loops', label: 'Braided Loops' },
];
const FINISHES: Array<{ id: FinishPlacement; label: string }> = [
  { id: 'corner-end', label: 'Corner End' },
  { id: 'center-core', label: 'Center Core' },
];
const MODES: Array<{ id: MazeMode; label: string }> = [
  { id: 'practice', label: 'Practice' },
  { id: 'pvp-queue', label: 'PVP Queue' },
  { id: 'spectator', label: 'Spectator' },
  { id: 'management', label: 'Management' },
];
const SENSOR_LABELS: Record<string, string> = {
  L: 'L -90°',
  FL: 'FL -48°',
  F: 'FRONT 0°',
  FR: 'FR +48°',
  R: 'R +90°',
};

const OPT_KEY = 'mazebot_options_v1';
const NAME_KEY = 'mazebot_player_name_v1';
const DIFF_KEY = 'mazebot_difficulty_v1';
const HEATS_KEY = 'mazebot_heats_v1';

const DEFAULT_OPTS: MazeOptions = {
  robotModel: 'v2',
  cameraMode: 'overhead',
  controlMode: 'car',
  speedLevel: 5,
  sensorRangeCm: 80,
  soundFx: true,
};

const btn =
  'inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400';
const btnPrimary = `${btn} bg-[#F05A1A] text-white hover:bg-[#d94e12]`;
const btnGhost = `${btn} border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10`;
const btnSm = 'px-3 py-1.5 text-xs';
const card = 'rounded-xl border border-white/10 bg-[#0F172A]/95 shadow-2xl backdrop-blur';
const field =
  'w-full rounded-lg border border-white/15 bg-[#060D19] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none';
const label = 'mb-1 block font-mono text-[11px] uppercase tracking-wider text-slate-400';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}
function saveJson(key: string, v: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}
function loadStr(key: string, fallback: string) {
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function fmtTime(ms: number) {
  const s = ms / 1000;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}
const algoLabel = (a: MazeAlgorithm) => ALGORITHMS.find((x) => x.id === a)?.label ?? a;
const finishLabel = (f: FinishPlacement) => FINISHES.find((x) => x.id === f)?.label ?? f;
const mappedPct = (s: MazeRunStats) =>
  s.totalWalls ? Math.min(100, Math.round((s.wallsDiscovered / s.totalWalls) * 100)) : 0;

function sensorColor(cm: number | null) {
  if (cm === null) return '#334155';
  if (cm < 16) return '#EF4444';
  if (cm < 30) return '#F59E0B';
  return '#06B6D4';
}

function copyText(text: string) {
  void navigator.clipboard?.writeText(text).catch(() => undefined);
}

/* ───────────────────────── sound (Web Audio, no assets) ───────────────────────── */

function createSfx() {
  let ctx: AudioContext | null = null;
  const tone = (freq: number, dur: number, type: OscillatorType, gain: number, when = 0, slideTo?: number) => {
    try {
      ctx ??= new AudioContext();
      if (ctx.state === 'suspended') void ctx.resume();
      const t0 = ctx.currentTime + when;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      /* audio unavailable */
    }
  };
  return {
    ping: () => tone(1250, 0.22, 'sine', 0.035, 0, 900),
    bump: () => tone(110, 0.16, 'square', 0.07, 0, 60),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.07, i * 0.13)),
    close: () => void ctx?.close().catch(() => undefined),
  };
}

/* ───────────────────────── autopilot (menu preview + spectator heat) ───────────────────────── */

function autopilot(sim: MazeSim, speedLevel: number): MazeDriveInput {
  const d = (id: string) => sim.sensors.find((s) => s.id === id)?.distanceCm ?? 999;
  const F = d('F');
  const FL = d('FL');
  const FR = d('FR');
  const R = d('R');
  let throttle = 0.8;
  let turn = 0;
  if (F < 26 || FL < 15 || FR < 15) {
    throttle = 0;
    turn = d('L') > R ? 1 : R > 40 ? -1 : 1;
  } else if (R > 45) {
    throttle = 0.5;
    turn = -0.8;
  } else {
    turn = Math.max(-0.5, Math.min(0.5, (R - 22) * -0.03));
  }
  return { throttle, turn, speedLevel, controlMode: 'car' };
}

/* ───────────────────────── types for local state ───────────────────────── */

type RunKind = 'practice' | 'pvp' | 'spectator';
interface RunConfig {
  kind: RunKind;
  seed?: string;
  difficulty: MazeDifficulty;
  algorithm?: MazeAlgorithm;
  finishPlacement?: FinishPlacement;
  opponent?: string;
  reveal?: boolean;
}
interface Heat {
  name: string;
  difficulty: MazeDifficulty;
  seed: string;
  timeMs: number;
  bumps: number;
  mapped: number;
  at: number;
}
interface RoomConfig {
  seed: string;
  difficulty: MazeDifficulty;
  algorithm: MazeAlgorithm;
  finishPlacement: FinishPlacement;
}

function initialParams() {
  const p = new URLSearchParams(window.location.search);
  const diff = p.get('difficulty');
  const algo = p.get('algo');
  const finish = p.get('finish');
  const seed = p.get('seed');
  const mode = p.get('mode');
  return {
    seed: seed ? seed.slice(0, 24) : null,
    difficulty: DIFFICULTIES.some((d) => d.id === diff) ? (diff as MazeDifficulty) : null,
    algorithm: ALGORITHMS.some((a) => a.id === algo) ? (algo as MazeAlgorithm) : null,
    finishPlacement: FINISHES.some((f) => f.id === finish) ? (finish as FinishPlacement) : null,
    mode: MODES.some((m) => m.id === mode) ? (mode as MazeMode) : null,
  };
}

/* ───────────────────────── main component ───────────────────────── */

export function MazeBotGame() {
  const urlInit = useMemo(initialParams, []);
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MazeSceneController | null>(null);
  const simRef = useRef<MazeSim | null>(null);
  const mazeRef = useRef<MazeData | null>(null);
  const lastRes = useRef<MazeStepResult | null>(null);
  const keys = useRef(new Set<string>());
  const sfx = useRef<ReturnType<typeof createSfx> | null>(null);
  const hostRef = useRef<ArenaWirelessHost | null>(null);
  const queueRef = useRef<MatchmakingQueueClient | null>(null);
  const phoneDrive = useRef({ throttle: 0, turn: 0, speedLevel: 5, active: false, at: 0 });

  const [name, setName] = useState(() => loadStr(NAME_KEY, 'Pilot 1'));
  const [difficulty, setDifficulty] = useState<MazeDifficulty>(
    () => urlInit.difficulty ?? (loadStr(DIFF_KEY, 'easy') as MazeDifficulty),
  );
  const [opts, setOpts] = useState<MazeOptions>(() => loadJson(OPT_KEY, DEFAULT_OPTS));
  const [mode, setMode] = useState<MazeMode>(urlInit.mode ?? 'practice');
  const [screen, setScreen] = useState<'menu' | 'play'>('menu');
  const [run, setRun] = useState<RunConfig | null>(null);
  const [mazeMeta, setMazeMeta] = useState<MazeData | null>(null);
  const [hud, setHud] = useState<MinimapData | null>(null);
  const [stats, setStats] = useState<MazeRunStats | null>(null);
  const [sensors, setSensors] = useState<MazeStepResult['sensors']>([]);
  const [paused, setPaused] = useState(false);
  const [victory, setVictory] = useState<MazeRunStats | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [godView, setGodView] = useState(false);
  const [heats, setHeats] = useState<Heat[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(HEATS_KEY) || '[]') as Heat[];
    } catch {
      return [];
    }
  });

  // pvp
  const [pvpSeed, setPvpSeed] = useState('');
  const [queueState, setQueueState] = useState<'idle' | 'searching' | 'error'>('idle');
  const [queueMsg, setQueueMsg] = useState('');
  // spectator
  const [specCode, setSpecCode] = useState('');
  // management
  const [room, setRoom] = useState<RoomConfig>(() => ({
    seed: urlInit.seed ?? randomSeed(),
    difficulty: urlInit.difficulty ?? 'medium',
    algorithm: urlInit.algorithm ?? 'dfs-corridor',
    finishPlacement: urlInit.finishPlacement ?? 'corner-end',
  }));
  const [roomCode, setRoomCode] = useState(() => generateRoomCode());
  const [mgmtQr, setMgmtQr] = useState('');
  // phone link
  const [phone, setPhone] = useState<{ code: string; url: string; qr: string; connected: boolean; error: string | null }>({
    code: '',
    url: '',
    qr: '',
    connected: false,
    error: null,
  });

  // latest-value mirror for event handlers and the animation loop
  const live = useRef({ screen, paused, run, opts, victory, showOptions, showQr, showMap, godView, name, difficulty });
  live.current = { screen, paused, run, opts, victory, showOptions, showQr, showMap, godView, name, difficulty };

  /* persistence */
  useEffect(() => saveJson(NAME_KEY, name), [name]);
  useEffect(() => saveJson(DIFF_KEY, difficulty), [difficulty]);
  useEffect(() => {
    saveJson(OPT_KEY, opts);
    sceneRef.current?.setOptions(opts);
  }, [opts]);

  /* ── run lifecycle ── */
  const startRun = useCallback((cfg: RunConfig) => {
    const maze = generateMaze({
      seed: cfg.seed,
      difficulty: cfg.difficulty,
      algorithm: cfg.algorithm,
      finishPlacement: cfg.finishPlacement,
    });
    const sim = new MazeSim(maze, live.current.opts.speedLevel);
    mazeRef.current = maze;
    simRef.current = sim;
    lastRes.current = null;
    sceneRef.current?.loadMaze(maze);
    sceneRef.current?.setRevealAll(cfg.kind === 'spectator' ? !!cfg.reveal : false);
    setGodView(cfg.kind === 'spectator' ? !!cfg.reveal : false);
    setMazeMeta(maze);
    setRun(cfg);
    setPaused(false);
    setVictory(null);
    setShowMap(false);
    setScreen('play');
  }, []);

  const loadPreview = useCallback(() => {
    const maze = generateMaze({ difficulty: 'easy' });
    mazeRef.current = maze;
    simRef.current = new MazeSim(maze, 3);
    lastRes.current = null;
    sceneRef.current?.loadMaze(maze);
    sceneRef.current?.setRevealAll(true);
  }, []);

  const resetSame = useCallback(() => {
    simRef.current?.reset();
    lastRes.current = null;
    setVictory(null);
    setPaused(false);
  }, []);

  const newMaze = useCallback(() => {
    const r = live.current.run;
    if (r) startRun({ ...r, seed: randomSeed(), reveal: live.current.godView });
  }, [startRun]);

  const replaySeed = useCallback(() => {
    const r = live.current.run;
    if (r && mazeRef.current) startRun({ ...r, seed: mazeRef.current.seed });
  }, [startRun]);

  const toMenu = useCallback(() => {
    queueRef.current?.cancel();
    queueRef.current = null;
    setQueueState('idle');
    setScreen('menu');
    setPaused(false);
    setVictory(null);
    setRun(null);
    loadPreview();
  }, [loadPreview]);

  const exitGame = () => {
    window.location.href = `${import.meta.env.BASE_URL}?entered=1`;
  };

  /* ── scene + main loop ── */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const scene = createMazeScene(el, loadJson(OPT_KEY, DEFAULT_OPTS));
    sceneRef.current = scene;
    sfx.current = createSfx();
    loadPreview();

    let raf = 0;
    let last = performance.now();
    let hudAt = 0;
    let pingAt = 0;
    const onResize = () => scene.resize();
    window.addEventListener('resize', onResize);

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((t - last) / 1000, 0.1);
      last = t;
      const sim = simRef.current;
      if (!sim) return;
      const L = live.current;
      const playing = L.screen === 'play';
      const auto = !playing || L.run?.kind === 'spectator';
      const running = !L.paused && !L.victory && (!playing || !sim.finished || auto);

      if (auto && sim.finished && running) {
        // loop the demo heat on a fresh maze
        if (!playing) loadPreview();
        else sim.reset();
      }
      const spd = auto && !playing ? 3 : L.opts.speedLevel;
      const input: MazeDriveInput = auto ? autopilot(sim, spd) : readInput(keys.current, phoneDrive.current, L.opts);
      const res = sim.step(running ? input : { ...input, throttle: 0, turn: 0 }, running ? dt : 0, t, L.opts.sensorRangeCm);
      lastRes.current = res;
      scene.updateFrame(res.state, res.sensors, res.discoveredWallIds, res.lastHitTimes, res.finishDiscovered, res.trail, dt);

      if (playing && L.opts.soundFx) {
        if (res.bumpedThisStep) sfx.current?.bump();
        const near = res.sensors.reduce<number>((m, s) => Math.min(m, s.distanceCm ?? 999), 999);
        if (running && !auto && near < 40 && t - pingAt > 1400) {
          pingAt = t;
          sfx.current?.ping();
        }
      }
      if (playing && !auto && res.stats.finished && !L.victory) {
        setVictory(res.stats);
        if (L.opts.soundFx) sfx.current?.win();
        const maze = mazeRef.current;
        if (maze) {
          const heat: Heat = {
            name: L.name,
            difficulty: maze.difficulty,
            seed: maze.seed,
            timeMs: res.stats.elapsedMs,
            bumps: res.stats.wallBumps,
            mapped: mappedPct(res.stats),
            at: Date.now(),
          };
          setHeats((h) => {
            const next = [heat, ...h].slice(0, 30);
            saveJson(HEATS_KEY, next);
            return next;
          });
        }
      }
      if (playing && t - hudAt > 100) {
        hudAt = t;
        const maze = mazeRef.current;
        if (maze) {
          setStats(res.stats);
          setSensors(res.sensors);
          setHud({
            maze,
            state: { ...res.state },
            discoveredWallIds: res.discoveredWallIds,
            trail: res.trail,
            finishDiscovered: res.finishDiscovered,
            wallBumps: res.stats.wallBumps,
            mappedPct: mappedPct(res.stats),
          });
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      sfx.current?.close();
      scene.dispose();
      sceneRef.current = null;
      hostRef.current?.destroy();
      hostRef.current = null;
      queueRef.current?.cancel();
    };
  }, [loadPreview]);

  /* ── keyboard ── */
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e) && e.key !== 'Escape') return;
      const k = e.key.toLowerCase();
      const L = live.current;
      if (k === 'escape') {
        if (L.showMap) return; // map modal handles its own Esc
        if (L.showOptions) setShowOptions(false);
        else if (L.showQr) setShowQr(false);
        else if (L.screen === 'play' && !L.victory) setPaused((p) => !p);
        return;
      }
      if (L.screen !== 'play') return;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (/^[1-9]$/.test(k)) {
        setOpts((o) => ({ ...o, speedLevel: Number(k) }));
        return;
      }
      if (k === 'm') setShowMap((v) => !v);
      else if (k === 'p' || k === ' ') {
        if (!L.victory) setPaused((p) => !p);
      } else if (k === 'r') resetSame();
      else keys.current.add(k);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [resetSame]);

  /* ── phone controller link ── */
  useEffect(() => {
    if (!showQr || hostRef.current) return;
    let cancelled = false;
    try {
      const host = createArenaWirelessHost({
        initialMode: '1v1-cpu',
        initialTeamNames: { home: live.current.name.toUpperCase().slice(0, 14), away: 'MAZE' },
        initialMatchPhase: 'PLAYING',
        onStatus: (s) =>
          setPhone((p) => ({ ...p, connected: !!s.connectedSlots.p1, error: s.error })),
        onProfileChange: () => undefined,
        onDrive: (pkt) => {
          phoneDrive.current = {
            throttle: pkt.throttle,
            turn: pkt.turn,
            speedLevel: pkt.speedLevel,
            active: pkt.active,
            at: performance.now(),
          };
        },
        onAction: (pkt) => {
          if (pkt.action === 'pause') setPaused((p) => !p);
          else if (pkt.action === 'restart') resetSame();
        },
      });
      hostRef.current = host;
      const url = new URL(buildRoomJoinUrl(host.roomCode, '1v1-cpu'));
      url.searchParams.set('slot', 'p1');
      QRCode.toDataURL(url.toString(), { margin: 1, width: 240, color: { dark: '#060D19', light: '#FFFFFF' } })
        .then((qr) => !cancelled && setPhone((p) => ({ ...p, code: host.roomCode, url: url.toString(), qr })))
        .catch(() => !cancelled && setPhone((p) => ({ ...p, code: host.roomCode, url: url.toString(), error: 'QR render failed' })));
    } catch {
      setPhone((p) => ({ ...p, error: 'Wireless link unavailable. Keyboard controls still work.' }));
    }
    return () => {
      cancelled = true;
    };
  }, [showQr, resetSame]);

  /* ── management QR ── */
  const joinUrl = useMemo(() => {
    const u = new URL(`${window.location.origin}${import.meta.env.BASE_URL}`);
    u.searchParams.set('view', 'maze');
    u.searchParams.set('seed', room.seed);
    u.searchParams.set('difficulty', room.difficulty);
    u.searchParams.set('algo', room.algorithm);
    u.searchParams.set('finish', room.finishPlacement);
    return u.toString();
  }, [room]);
  const spectateUrl = useMemo(() => `${joinUrl}&mode=spectator`, [joinUrl]);
  useEffect(() => {
    if (mode !== 'management' || screen !== 'menu') return;
    let cancelled = false;
    QRCode.toDataURL(joinUrl, { margin: 1, width: 180, color: { dark: '#060D19', light: '#FFFFFF' } })
      .then((q) => !cancelled && setMgmtQr(q))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [joinUrl, mode, screen]);

  /* ── pvp queue ── */
  const joinQueue = () => {
    queueRef.current?.cancel();
    setQueueState('searching');
    setQueueMsg('Connecting to matchmaking…');
    queueRef.current = connectMatchmakingQueue({
      playerName: name,
      bodyColor: '#F05A1A',
      armColor: '#06B6D4',
      onConnected: () => setQueueMsg('Searching for an opponent…'),
      onStatus: (n) => setQueueMsg(`Searching… ${n} waiting in queue`),
      onMatchFound: (m) => {
        queueRef.current = null;
        setQueueState('idle');
        const opponent = m.role === 'host' ? m.awayName : m.homeName;
        startRun({ kind: 'pvp', seed: `PVP${m.roomCode}`, difficulty, opponent });
      },
      onDisconnected: (reason) => {
        setQueueState('error');
        setQueueMsg(reason ? `Disconnected: ${reason}` : 'Matchmaking is offline. Use a shared seed below instead.');
      },
    });
  };
  const cancelQueue = () => {
    queueRef.current?.cancel();
    queueRef.current = null;
    setQueueState('idle');
    setQueueMsg('');
  };

  /* ── derived ── */
  const revealAllNow = run?.kind === 'spectator' && godView;
  const toggleGod = (v: boolean) => {
    setGodView(v);
    sceneRef.current?.setRevealAll(v);
  };
  const closeMap = useCallback(() => setShowMap(false), []);
  const diffLabel = DIFFICULTIES.find((d) => d.id === (mazeMeta?.difficulty ?? difficulty));

  /* ───────────────────────── render ───────────────────────── */
  return (
    <div className="fixed inset-0 overflow-hidden bg-[#060D19] font-['Plus_Jakarta_Sans',sans-serif] text-slate-100">
      <div ref={containerRef} className="absolute inset-0" />
      {screen === 'menu' && <div className="pointer-events-none absolute inset-0 bg-[#060D19]/70" />}

      {screen === 'menu' && (
        <MenuScreen
          mode={mode}
          setMode={(m) => {
            cancelQueue();
            setMode(m);
          }}
          name={name}
          setName={setName}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          urlSeed={urlInit.seed}
          onStart={() => {
            if (mode === 'spectator') {
              startRun({ kind: 'spectator', seed: specCode.trim() || undefined, difficulty, reveal: godView });
            } else {
              startRun({
                kind: 'practice',
                seed: urlInit.seed ?? undefined,
                difficulty,
                algorithm: urlInit.algorithm ?? undefined,
                finishPlacement: urlInit.finishPlacement ?? undefined,
              });
            }
          }}
          onOptions={() => setShowOptions(true)}
          onExit={exitGame}
          pvp={{
            seed: pvpSeed,
            setSeed: setPvpSeed,
            queueState,
            queueMsg,
            join: joinQueue,
            cancel: cancelQueue,
            race: () =>
              startRun({ kind: 'pvp', seed: pvpSeed.trim() || randomSeed(), difficulty, opponent: 'Shared seed' }),
          }}
          spec={{ code: specCode, setCode: setSpecCode, god: godView, setGod: setGodView }}
          mgmt={{
            room,
            setRoom,
            roomCode,
            newCode: () => setRoomCode(generateRoomCode()),
            joinUrl,
            spectateUrl,
            qr: mgmtQr,
            heats,
            clearHeats: () => {
              setHeats([]);
              saveJson(HEATS_KEY, []);
            },
            startHeat: () =>
              startRun({
                kind: 'practice',
                seed: room.seed,
                difficulty: room.difficulty,
                algorithm: room.algorithm,
                finishPlacement: room.finishPlacement,
              }),
          }}
        />
      )}

      {screen === 'play' && run && mazeMeta && (
        <>
          {/* telemetry */}
          <div className={`${card} absolute left-2 top-2 w-[min(15.5rem,calc(100vw-9rem))] p-3 sm:left-4 sm:top-4 sm:w-64`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-['Space_Grotesk'] text-sm font-semibold text-white">
                {run.kind === 'spectator' ? 'Autopilot heat' : name}
              </span>
              <span className="font-mono text-lg font-bold tabular-nums text-[#F05A1A]">
                {fmtTime(stats?.elapsedMs ?? 0)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1 font-mono text-[10px] text-slate-300">
              <Chip>{diffLabel?.label} {diffLabel?.size}</Chip>
              <Chip>{algoLabel(mazeMeta.algorithm)}</Chip>
              <Chip>{finishLabel(mazeMeta.finishPlacement)}</Chip>
              <Chip>SPD {opts.speedLevel}</Chip>
            </div>
            {run.kind === 'pvp' && (
              <p className="mt-1 font-mono text-[10px] text-cyan-300">
                vs {run.opponent} · seed {mazeMeta.seed}
              </p>
            )}
            {run.kind === 'spectator' && (
              <div className="mt-2 flex gap-1">
                <button type="button" className={`${godView ? btnGhost : btnPrimary} ${btnSm}`} onClick={() => toggleGod(false)}>
                  Blind
                </button>
                <button type="button" className={`${godView ? btnPrimary : btnGhost} ${btnSm}`} onClick={() => toggleGod(true)}>
                  God view
                </button>
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-1">
              <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => setPaused(true)}>Pause</button>
              <button type="button" className={`${btnGhost} ${btnSm}`} onClick={resetSame}>Reset</button>
              <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => setShowQr(true)}>
                QR Phone{phone.connected ? ' ●' : ''}
              </button>
              <button type="button" className={`${btnGhost} ${btnSm}`} onClick={toMenu}>Menu</button>
            </div>
          </div>

          {/* minimap */}
          {hud && (
            <div className="absolute right-2 top-2 sm:right-4 sm:top-4">
              <BlindMinimap data={hud} revealAll={revealAllNow} onOpen={() => setShowMap(true)} />
            </div>
          )}

          {/* sensor bar */}
          <div className="absolute inset-x-2 bottom-2 flex justify-center sm:bottom-4">
            <div className={`${card} grid w-full max-w-[34rem] grid-cols-5 gap-1.5 p-2 sm:gap-2 sm:p-3`}>
              {['L', 'FL', 'F', 'FR', 'R'].map((id) => {
                const s = sensors.find((x) => x.id === id);
                const cm = s?.distanceCm ?? null;
                const pct = cm === null ? 0 : Math.max(6, 100 - (cm / opts.sensorRangeCm) * 100);
                return (
                  <div key={id} className="min-w-0 text-center">
                    <div className="truncate font-mono text-[9px] text-slate-400 sm:text-[10px]">{SENSOR_LABELS[id]}</div>
                    <div className="font-mono text-xs font-bold tabular-nums sm:text-sm" style={{ color: sensorColor(cm) }}>
                      {cm === null ? '—' : `${cm.toFixed(1)} cm`}
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full transition-[width] duration-100" style={{ width: `${pct}%`, background: sensorColor(cm) }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {run.kind !== 'spectator' && <TouchPad keys={keys.current} />}
        </>
      )}

      {hud && (
        <FullMapModal data={hud} revealAll={revealAllNow} open={showMap && screen === 'play'} onClose={closeMap} />
      )}

      {paused && screen === 'play' && !victory && (
        <Overlay title="Paused">
          <button type="button" className={btnPrimary} onClick={() => setPaused(false)}>Resume</button>
          <button type="button" className={btnGhost} onClick={resetSame}>Restart Maze</button>
          <button type="button" className={btnGhost} onClick={newMaze}>New Random Maze</button>
          <button type="button" className={btnGhost} onClick={() => setShowOptions(true)}>Options</button>
          <button type="button" className={btnGhost} onClick={toMenu}>Exit to Menu</button>
        </Overlay>
      )}

      {victory && screen === 'play' && (
        <Overlay title="Finish reached">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 font-mono text-sm">
            <Stat k="Time" v={fmtTime(victory.elapsedMs)} />
            <Stat k="Walls mapped" v={`${mappedPct(victory)}%`} />
            <Stat k="Wall bumps" v={String(victory.wallBumps)} />
            <Stat k="Distance" v={`${victory.distanceTraveledM.toFixed(1)} m`} />
            <Stat k="Map seed" v={mazeMeta?.seed ?? ''} />
            {run?.kind === 'pvp' && <Stat k="Opponent" v={run.opponent ?? ''} />}
          </dl>
          {run?.kind === 'pvp' && (
            <p className="text-xs text-slate-400">Share your time with your opponent. Both of you raced seed {mazeMeta?.seed}.</p>
          )}
          <button type="button" className={btnPrimary} onClick={newMaze}>New Random Maze</button>
          <button type="button" className={btnGhost} onClick={replaySeed}>Replay Same Seed</button>
          <button type="button" className={btnGhost} onClick={toMenu}>Menu</button>
        </Overlay>
      )}

      {showOptions && (
        <OptionsModal opts={opts} setOpts={setOpts} onClose={() => setShowOptions(false)} />
      )}

      {showQr && (
        <Modal title="Phone controller" onClose={() => setShowQr(false)}>
          {phone.qr ? (
            <img src={phone.qr} alt="QR code to open the phone controller" className="mx-auto h-48 w-48 rounded-lg bg-white p-1" />
          ) : (
            <p className="py-8 text-center text-sm text-slate-400">{phone.error ?? 'Creating room…'}</p>
          )}
          {phone.code && (
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Room code</span>
                <span className="font-mono text-lg font-bold tracking-widest text-[#F05A1A]">{phone.code}</span>
              </div>
              <div className="flex gap-2">
                <input readOnly value={phone.url} className={`${field} font-mono text-[11px]`} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => copyText(phone.url)}>Copy</button>
              </div>
              <p className={`font-mono text-xs ${phone.connected ? 'text-emerald-400' : 'text-slate-400'}`}>
                {phone.connected ? '● Phone connected. Drive from your phone.' : '○ Waiting for a phone to scan…'}
              </p>
              {phone.error && <p className="text-xs text-amber-400">{phone.error} Keyboard controls still work.</p>}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function readInput(
  keys: Set<string>,
  phone: { throttle: number; turn: number; speedLevel: number; active: boolean; at: number },
  o: MazeOptions,
): MazeDriveInput {
  if (phone.active && performance.now() - phone.at < 600) {
    return { throttle: phone.throttle, turn: phone.turn, speedLevel: phone.speedLevel || o.speedLevel, controlMode: o.controlMode };
  }
  const has = (...k: string[]) => k.some((x) => keys.has(x));
  return {
    throttle: (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0),
    turn: (has('a', 'arrowleft') ? 1 : 0) - (has('d', 'arrowright') ? 1 : 0),
    speedLevel: o.speedLevel,
    controlMode: o.controlMode,
  };
}

/* ───────────────────────── presentational pieces ───────────────────────── */

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded bg-white/5 px-1.5 py-0.5">{children}</span>;
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-slate-400">{k}</dt>
      <dd className="text-right font-bold text-white">{v}</dd>
    </>
  );
}

function Overlay({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#060D19]/80 p-4">
      <div className={`${card} flex w-full max-w-sm flex-col gap-2 p-5`}>
        <h2 className="mb-1 font-['Space_Grotesk'] text-xl font-semibold text-white">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`${card} max-h-full w-full max-w-md space-y-4 overflow-y-auto p-5`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-['Space_Grotesk'] text-lg font-semibold text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="h-8 w-8 rounded-lg border border-white/10 text-slate-300 hover:bg-white/5">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Seg<T extends string | number>({
  value,
  items,
  onChange,
}: {
  value: T;
  items: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1 rounded-lg bg-[#060D19] p-1">
      {items.map((it) => (
        <button
          key={String(it.id)}
          type="button"
          onClick={() => onChange(it.id)}
          aria-pressed={value === it.id}
          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
            value === it.id ? 'bg-[#F05A1A] text-white' : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

function OptionsModal({
  opts,
  setOpts,
  onClose,
}: {
  opts: MazeOptions;
  setOpts: React.Dispatch<React.SetStateAction<MazeOptions>>;
  onClose: () => void;
}) {
  const set = <K extends keyof MazeOptions>(k: K, v: MazeOptions[K]) => setOpts((o) => ({ ...o, [k]: v }));
  return (
    <Modal title="Options" onClose={onClose}>
      <div>
        <span className={label}>Robot model</span>
        <Seg value={opts.robotModel} onChange={(v) => set('robotModel', v)} items={[{ id: 'v2', label: 'MazeBot V2 (Treaded)' }, { id: 'v1', label: 'MazeBot V1 (Orange Smooth)' }]} />
      </div>
      <div>
        <span className={label}>Camera</span>
        <Seg value={opts.cameraMode} onChange={(v) => set('cameraMode', v)} items={[{ id: 'overhead', label: 'Overhead' }, { id: 'top', label: 'Top-Down' }]} />
      </div>
      <div>
        <span className={label}>Control mode</span>
        <Seg value={opts.controlMode} onChange={(v) => set('controlMode', v)} items={[{ id: 'car', label: 'Car (Steer + Throttle)' }, { id: 'arcade', label: 'Arcade (Screen-Relative)' }]} />
      </div>
      <div>
        <span className={label}>Speed level · {opts.speedLevel}</span>
        <div className="grid grid-cols-9 gap-1">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
            <button key={n} type="button" onClick={() => set('speedLevel', n)} aria-pressed={opts.speedLevel === n}
              className={`rounded-md py-1.5 font-mono text-xs font-bold ${opts.speedLevel === n ? 'bg-[#F05A1A] text-white' : 'bg-[#060D19] text-slate-300 hover:bg-white/5'}`}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className={label} htmlFor="sensor-range">Sensor range · {opts.sensorRangeCm} cm</label>
        <input id="sensor-range" type="range" min={60} max={100} step={5} value={opts.sensorRangeCm}
          onChange={(e) => set('sensorRangeCm', Number(e.target.value))} className="w-full accent-[#06B6D4]" />
      </div>
      <label className="flex cursor-pointer items-center justify-between text-sm">
        <span>Sound FX (sonar ping, bump, victory chime)</span>
        <input type="checkbox" checked={opts.soundFx} onChange={(e) => set('soundFx', e.target.checked)} className="h-4 w-4 accent-[#F05A1A]" />
      </label>
      <button type="button" className={`${btnPrimary} w-full`} onClick={onClose}>Done</button>
    </Modal>
  );
}

function TouchPad({ keys }: { keys: Set<string> }) {
  const bind = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      keys.add(k);
    },
    onPointerUp: () => keys.delete(k),
    onPointerLeave: () => keys.delete(k),
    onPointerCancel: () => keys.delete(k),
  });
  const pad = 'h-12 w-12 select-none touch-none rounded-xl border border-white/15 bg-[#0F172A]/90 text-lg text-slate-200 active:bg-[#F05A1A]';
  return (
    <div className="pointer-events-auto absolute bottom-24 right-3 grid grid-cols-3 gap-1 [@media(pointer:fine)]:hidden">
      <span />
      <button type="button" aria-label="Forward" className={pad} {...bind('w')}>↑</button>
      <span />
      <button type="button" aria-label="Turn left" className={pad} {...bind('a')}>←</button>
      <button type="button" aria-label="Reverse" className={pad} {...bind('s')}>↓</button>
      <button type="button" aria-label="Turn right" className={pad} {...bind('d')}>→</button>
    </div>
  );
}

/* ───────────────────────── menu ───────────────────────── */

interface MenuProps {
  mode: MazeMode;
  setMode: (m: MazeMode) => void;
  name: string;
  setName: (n: string) => void;
  difficulty: MazeDifficulty;
  setDifficulty: (d: MazeDifficulty) => void;
  urlSeed: string | null;
  onStart: () => void;
  onOptions: () => void;
  onExit: () => void;
  pvp: {
    seed: string;
    setSeed: (s: string) => void;
    queueState: 'idle' | 'searching' | 'error';
    queueMsg: string;
    join: () => void;
    cancel: () => void;
    race: () => void;
  };
  spec: { code: string; setCode: (s: string) => void; god: boolean; setGod: (b: boolean) => void };
  mgmt: {
    room: RoomConfig;
    setRoom: React.Dispatch<React.SetStateAction<RoomConfig>>;
    roomCode: string;
    newCode: () => void;
    joinUrl: string;
    spectateUrl: string;
    qr: string;
    heats: Heat[];
    clearHeats: () => void;
    startHeat: () => void;
  };
}

function MenuScreen(p: MenuProps) {
  const diffItems = DIFFICULTIES.map((d) => ({ id: d.id, label: `${d.label} ${d.size}` }));
  const nameField = (
    <div>
      <label className={label} htmlFor="player-name">Player name</label>
      <input id="player-name" className={field} value={p.name} maxLength={14} onChange={(e) => p.setName(e.target.value)} onBlur={() => !p.name.trim() && p.setName('Pilot 1')} />
    </div>
  );
  const diffField = (
    <div>
      <span className={label}>Difficulty</span>
      <Seg value={p.difficulty} items={diffItems} onChange={p.setDifficulty} />
    </div>
  );
  const { room, setRoom } = p.mgmt;
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto p-3">
      <div className={`${card} my-auto w-full max-w-lg space-y-4 p-5`}>
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-[#F05A1A]">Erovoutika</p>
          <h1 className="font-['Space_Grotesk'] text-2xl font-bold text-white">E-MazeBot</h1>
          <p className="text-sm text-slate-400">Drive blind. Your five distance sensors are the only way to see the maze.</p>
        </div>

        <div role="tablist" className="grid grid-cols-4 gap-1 rounded-lg bg-[#060D19] p-1">
          {MODES.map((m) => (
            <button key={m.id} role="tab" aria-selected={p.mode === m.id} type="button" onClick={() => p.setMode(m.id)}
              className={`rounded-md px-1 py-1.5 text-[11px] font-semibold sm:text-xs ${p.mode === m.id ? 'bg-[#06B6D4] text-[#060D19]' : 'text-slate-300 hover:bg-white/5'}`}>
              {m.label}
            </button>
          ))}
        </div>

        {p.mode === 'practice' && (
          <div className="space-y-3">
            {nameField}
            {diffField}
            {p.urlSeed && <p className="font-mono text-xs text-cyan-300">Room link loaded: seed {p.urlSeed}</p>}
          </div>
        )}

        {p.mode === 'pvp-queue' && (
          <div className="space-y-3">
            {nameField}
            {diffField}
            <div className="flex gap-2">
              {p.pvp.queueState === 'searching' ? (
                <button type="button" className={`${btnGhost} flex-1`} onClick={p.pvp.cancel}>Cancel search</button>
              ) : (
                <button type="button" className={`${btnPrimary} flex-1`} onClick={p.pvp.join}>Find opponent</button>
              )}
            </div>
            {p.pvp.queueMsg && (
              <p className={`font-mono text-xs ${p.pvp.queueState === 'error' ? 'text-amber-400' : 'text-cyan-300'}`}>{p.pvp.queueMsg}</p>
            )}
            <div>
              <label className={label} htmlFor="pvp-seed">Shared seed (both players enter the same code)</label>
              <div className="flex gap-2">
                <input id="pvp-seed" className={`${field} font-mono`} value={p.pvp.seed} maxLength={24} placeholder="e.g. RACE42" onChange={(e) => p.pvp.setSeed(e.target.value)} />
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => p.pvp.setSeed(randomSeed())}>Random</button>
              </div>
              <button type="button" className={`${btnGhost} mt-2 w-full`} onClick={p.pvp.race}>Race this seed</button>
            </div>
            <p className="text-xs text-slate-500">Matched players get the same maze and compare finish times. Live opponent progress is not streamed yet.</p>
          </div>
        )}

        {p.mode === 'spectator' && (
          <div className="space-y-3">
            {diffField}
            <div>
              <label className={label} htmlFor="spec-code">Maze seed or room code (optional)</label>
              <input id="spec-code" className={`${field} font-mono`} value={p.spec.code} maxLength={24} placeholder="Leave empty for a random heat" onChange={(e) => p.spec.setCode(e.target.value)} />
            </div>
            <div>
              <span className={label}>View</span>
              <Seg value={p.spec.god ? 'god' : 'blind'} onChange={(v) => p.spec.setGod(v === 'god')} items={[{ id: 'blind', label: 'Blind View' }, { id: 'god', label: 'Full-Maze Reveal' }]} />
            </div>
            <p className="text-xs text-slate-500">Watches an autopilot robot run the maze locally. Remote rooms are not available yet.</p>
          </div>
        )}

        {p.mode === 'management' && (
          <div className="space-y-3">
            <div>
              <span className={label}>Difficulty</span>
              <Seg value={room.difficulty} items={diffItems} onChange={(d) => setRoom((r) => ({ ...r, difficulty: d }))} />
            </div>
            <div>
              <span className={label}>Algorithm</span>
              <Seg value={room.algorithm} items={ALGORITHMS} onChange={(a) => setRoom((r) => ({ ...r, algorithm: a }))} />
            </div>
            <div>
              <span className={label}>Finish placement</span>
              <Seg value={room.finishPlacement} items={FINISHES} onChange={(f) => setRoom((r) => ({ ...r, finishPlacement: f }))} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={label} htmlFor="room-seed">Seed</label>
                <div className="flex gap-1">
                  <input id="room-seed" className={`${field} font-mono`} value={room.seed} maxLength={24} onChange={(e) => setRoom((r) => ({ ...r, seed: e.target.value }))} />
                  <button type="button" aria-label="Randomize seed" className={`${btnGhost} ${btnSm}`} onClick={() => setRoom((r) => ({ ...r, seed: randomSeed() }))}>⟳</button>
                </div>
              </div>
              <div>
                <span className={label}>Room code</span>
                <div className="flex items-center gap-1">
                  <span className="flex-1 rounded-lg border border-white/15 bg-[#060D19] px-3 py-2 text-center font-mono text-sm font-bold tracking-widest text-[#F05A1A]">{p.mgmt.roomCode}</span>
                  <button type="button" aria-label="New room code" className={`${btnGhost} ${btnSm}`} onClick={p.mgmt.newCode}>⟳</button>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {p.mgmt.qr && <img src={p.mgmt.qr} alt="QR code for the room join link" className="h-24 w-24 rounded-lg bg-white p-1" />}
              <div className="flex flex-1 flex-col gap-1">
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => copyText(p.mgmt.joinUrl)}>Copy join URL</button>
                <button type="button" className={`${btnGhost} ${btnSm}`} onClick={() => copyText(p.mgmt.spectateUrl)}>Copy spectator URL</button>
                <button type="button" className={`${btnPrimary} ${btnSm}`} onClick={p.mgmt.startHeat}>Start heat</button>
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className={label}>Heat roster (this browser)</span>
                <button type="button" className="text-xs text-slate-400 underline hover:text-white" onClick={p.mgmt.clearHeats}>Reset</button>
              </div>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-white/10">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="sticky top-0 bg-[#060D19] text-slate-400">
                    <tr><th className="px-2 py-1">Pilot</th><th>Map</th><th>Time</th><th>Bumps</th><th>Mapped</th></tr>
                  </thead>
                  <tbody>
                    {p.mgmt.heats.length === 0 && (
                      <tr><td colSpan={5} className="px-2 py-3 text-center text-slate-500">No finished heats yet</td></tr>
                    )}
                    {p.mgmt.heats.map((h) => (
                      <tr key={h.at} className="border-t border-white/5">
                        <td className="px-2 py-1">{h.name}</td>
                        <td>{h.difficulty}</td>
                        <td>{fmtTime(h.timeMs)}</td>
                        <td>{h.bumps}</td>
                        <td>{h.mapped}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {p.mode !== 'management' && p.mode !== 'pvp-queue' && (
          <button type="button" className={`${btnPrimary} w-full`} onClick={p.onStart}>
            {p.mode === 'spectator' ? 'Watch heat' : 'Start'}
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={btnGhost} onClick={p.onOptions}>Options</button>
          <button type="button" className={btnGhost} onClick={p.onExit}>Exit</button>
        </div>
        <p className="text-center font-mono text-[10px] text-slate-500">WASD / arrows drive · 1–9 speed · M map · P pause · R reset</p>
      </div>
    </div>
  );
}
