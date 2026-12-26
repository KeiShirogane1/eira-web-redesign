const STORAGE_KEY = 'erovoutika-soccer-muted';

export type HapticPattern =
  | 'tap'
  | 'boost'
  | 'clash'
  | 'ready'
  | 'countdown'
  | 'start'
  | 'vs_drop'
  | 'vs_slam'
  | 'fight'
  | 'goal'
  | 'overtime'
  | 'opponent'
  | 'champion'
  | 'elim_stamp'
  | 'your_turn';

export type DeviceHapticSupport = 'android-vibrate' | 'ios-taptic' | 'none';

let audioCtx: AudioContext | null = null;
let masterBus: DynamicsCompressorNode | null = null;
let masterGainNode: GainNode | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;
let cachedMuted: boolean | null = null;
let runtimeMuteOverride: boolean | null = null;

// Cooldown timestamps (ms) to keep rapid kinetic physics impacts crisp without audio spam
let lastKickSoundAt = 0;
let lastWallSoundAt = 0;
let lastClashSoundAt = 0;
let lastBoostSoundAt = 0;

function getMasterBus(ctx: AudioContext): AudioNode {
  if (masterBus && masterBus.context === ctx && masterGainNode) {
    return masterBus;
  }
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, ctx.currentTime);
  compressor.knee.setValueAtTime(18, ctx.currentTime);
  compressor.ratio.setValueAtTime(6, ctx.currentTime);
  compressor.attack.setValueAtTime(0.004, ctx.currentTime);
  compressor.release.setValueAtTime(0.14, ctx.currentTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.88, ctx.currentTime);

  compressor.connect(gain);
  gain.connect(ctx.destination);
  masterBus = compressor;
  masterGainNode = gain;
  return compressor;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const len = Math.floor(ctx.sampleRate * 1.2);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

function readStoredMuted(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function isSoundMuted(): boolean {
  if (runtimeMuteOverride !== null) {
    return runtimeMuteOverride;
  }
  if (cachedMuted === null) {
    cachedMuted = readStoredMuted();
  }
  return cachedMuted;
}

/**
 * In-memory per-tab mute override used by PhoneControllerPage so phone auto-silencing
 * (silent when PC screen audio is ON; automatically unmuted when PC screen is MUTED)
 * never overwrites or poisons localStorage['erovoutika-soccer-muted'] on the PC tab!
 */
export function setRuntimeSoundMutedOverride(muted: boolean | null): void {
  runtimeMuteOverride = muted === null ? null : Boolean(muted);
}

export function setSoundMuted(muted: boolean): void {
  cachedMuted = Boolean(muted);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, cachedMuted ? 'true' : 'false');
    }
  } catch {
    // ignore storage errors (private mode / restricted iframe)
  }
}

function getOrCreateAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function unlockAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // ignore autoplay policy rejection
      });
    }
    // Play a 1-sample silent buffer to reliably unlock iOS Safari audio
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // ignore
  }
}

function getReadyContext(): AudioContext | null {
  if (isSoundMuted()) return null;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return null;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // ignore
      });
    }
  } catch {
    return null;
  }
  return ctx;
}

interface ToneOptions {
  type: OscillatorType;
  freq: number;
  endFreq?: number;
  startOffset?: number;
  duration: number;
  gain: number;
  filterFreq?: number;
}

function scheduleTone(ctx: AudioContext, opts: ToneOptions): void {
  const now = ctx.currentTime + (opts.startOffset ?? 0);
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.endFreq !== undefined && opts.endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(opts.endFreq, now + opts.duration);
  }

  const peakGain = Math.max(0.0005, opts.gain);
  const attack = Math.min(0.012, opts.duration * 0.2);
  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.linearRampToValueAtTime(peakGain, now + attack);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, now);
    osc.connect(filter);
    filter.connect(gainNode);
  } else {
    osc.connect(gainNode);
  }

  gainNode.connect(getMasterBus(ctx));
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

export function playCountdownTick(step: 3 | 2 | 1): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    const freqMap: Record<3 | 2 | 1, number> = {
      3: 523.25, // C5
      2: 587.33, // D5
      1: 659.25, // E5
    };
    const freq = freqMap[step];
    scheduleTone(ctx, { type: 'triangle', freq, duration: 0.14, gain: 0.18 });
    scheduleTone(ctx, { type: 'sine', freq: freq * 2, duration: 0.09, gain: 0.05 });
  } catch {
    // ignore
  }
}

export function playWhistleStart(): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const duration = 0.34;

    // Referee pea-whistle trill (carrier + subtle LFO modulation)
    const carrier = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const masterGain = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(2720, now);
    carrier.frequency.exponentialRampToValueAtTime(2880, now + 0.08);
    carrier.frequency.setValueAtTime(2800, now + 0.18);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(34, now);
    lfoGain.gain.setValueAtTime(110, now);

    lfo.connect(lfoGain);
    lfoGain.connect(carrier.frequency);

    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.14, now + 0.015);
    masterGain.gain.setValueAtTime(0.14, now + duration - 0.07);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    carrier.connect(masterGain);
    masterGain.connect(getMasterBus(ctx));
    carrier.start(now);
    lfo.start(now);
    carrier.stop(now + duration + 0.02);
    lfo.stop(now + duration + 0.02);

    // Bright kickoff chord accent
    scheduleTone(ctx, { type: 'triangle', freq: 880, duration: 0.22, gain: 0.12 });
    scheduleTone(ctx, { type: 'triangle', freq: 1108.73, startOffset: 0.03, duration: 0.2, gain: 0.08 });
  } catch {
    // ignore
  }
}

export function playGoalHorn(team: 'home' | 'away'): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    const notes =
      team === 'home'
        ? [261.63, 329.63, 392.0, 523.25] // C major stadium horn
        : [293.66, 369.99, 440.0, 587.33]; // D major stadium horn

    // Warm brass blast
    for (let i = 0; i < 3; i++) {
      scheduleTone(ctx, {
        type: 'sawtooth',
        freq: notes[i],
        duration: 0.52,
        gain: 0.065,
        filterFreq: 1450,
      });
    }
    // Bright celebratory chime arpeggio
    notes.forEach((f, idx) => {
      scheduleTone(ctx, {
        type: 'triangle',
        freq: f * 2,
        startOffset: 0.04 + idx * 0.075,
        duration: 0.26,
        gain: 0.09,
      });
    });

    // Subtle stadium crowd swell layered underneath the horn
    const now = ctx.currentTime;
    const crowdSrc = ctx.createBufferSource();
    crowdSrc.buffer = getNoiseBuffer(ctx);
    const crowdFilter = ctx.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.setValueAtTime(420, now);
    crowdFilter.frequency.exponentialRampToValueAtTime(1180, now + 0.32);
    crowdFilter.frequency.exponentialRampToValueAtTime(640, now + 1.15);
    crowdFilter.Q.setValueAtTime(0.95, now);

    const crowdGain = ctx.createGain();
    crowdGain.gain.setValueAtTime(0.0001, now);
    crowdGain.gain.linearRampToValueAtTime(0.065, now + 0.18);
    crowdGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    crowdSrc.connect(crowdFilter);
    crowdFilter.connect(crowdGain);
    crowdGain.connect(getMasterBus(ctx));
    crowdSrc.start(now);
    crowdSrc.stop(now + 1.18);
  } catch {
    // ignore
  }
}

export function playBallKick(intensity: number): void {
  try {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastKickSoundAt < 55) return;
    lastKickSoundAt = nowMs;

    const ctx = getReadyContext();
    if (!ctx) return;
    const k = Math.max(0.12, Math.min(1, intensity));
    // Velocity-scaled punchy ball thump + crisp scoop tap
    scheduleTone(ctx, {
      type: 'triangle',
      freq: 155 + k * 95,
      endFreq: 52 + k * 24,
      duration: 0.07 + k * 0.045,
      gain: 0.06 + k * 0.12,
      filterFreq: 680 + k * 900,
    });
    scheduleTone(ctx, {
      type: 'sine',
      freq: 360 + k * 240,
      endFreq: 140,
      duration: 0.032 + k * 0.018,
      gain: 0.025 + k * 0.055,
    });
  } catch {
    // ignore
  }
}

export function playWallHit(intensity: number, isPost = false): void {
  try {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!isPost && nowMs - lastWallSoundAt < 65) return;
    if (isPost && nowMs - lastWallSoundAt < 45) return;
    lastWallSoundAt = nowMs;

    const ctx = getReadyContext();
    if (!ctx) return;
    const k = Math.max(0.15, Math.min(1, intensity));
    const now = ctx.currentTime;

    if (isPost) {
      // Bright metallic goalpost clang (inharmonic partials)
      scheduleTone(ctx, {
        type: 'triangle',
        freq: 890,
        endFreq: 845,
        duration: 0.18 + k * 0.12,
        gain: 0.07 + k * 0.11,
      });
      scheduleTone(ctx, {
        type: 'sine',
        freq: 1410,
        endFreq: 1360,
        duration: 0.14 + k * 0.09,
        gain: 0.045 + k * 0.075,
      });
      scheduleTone(ctx, {
        type: 'sine',
        freq: 2260,
        endFreq: 2180,
        duration: 0.09 + k * 0.05,
        gain: 0.02 + k * 0.045,
      });
      return;
    }

    // Solid polycarbonate arena-wall thud
    scheduleTone(ctx, {
      type: 'triangle',
      freq: 135 + k * 45,
      endFreq: 54,
      duration: 0.065 + k * 0.04,
      gain: 0.045 + k * 0.095,
      filterFreq: 520 + k * 480,
    });

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520 + k * 640, now);
    filter.Q.setValueAtTime(1.4, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.02 + k * 0.045, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05 + k * 0.03);
    noiseSrc.connect(filter);
    filter.connect(g);
    g.connect(getMasterBus(ctx));
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.09);
  } catch {
    // ignore
  }
}

export function playRobotClash(intensity: number): void {
  try {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastClashSoundAt < 75) return;
    lastClashSoundAt = nowMs;

    const ctx = getReadyContext();
    if (!ctx) return;
    const k = Math.max(0.15, Math.min(1, intensity));
    const now = ctx.currentTime;

    // Crunchy PLA/chassis bumper clack
    scheduleTone(ctx, {
      type: 'sawtooth',
      freq: 210 + k * 85,
      endFreq: 78,
      duration: 0.08 + k * 0.05,
      gain: 0.045 + k * 0.085,
      filterFreq: 850 + k * 750,
    });
    scheduleTone(ctx, {
      type: 'square',
      freq: 325 + k * 110,
      endFreq: 135,
      duration: 0.05 + k * 0.03,
      gain: 0.025 + k * 0.05,
      filterFreq: 1200,
    });

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(900, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.03 + k * 0.06, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055 + k * 0.035);
    noiseSrc.connect(filter);
    filter.connect(g);
    g.connect(getMasterBus(ctx));
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.1);
  } catch {
    // ignore
  }
}

export function playBoostWhoosh(): void {
  try {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastBoostSoundAt < 180) return;
    lastBoostSoundAt = nowMs;

    const ctx = getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Rising filtered turbine whoosh
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.16);
    filter.Q.setValueAtTime(2.2, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    noiseSrc.connect(filter);
    filter.connect(g);
    g.connect(getMasterBus(ctx));
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.22);

    scheduleTone(ctx, {
      type: 'sine',
      freq: 230,
      endFreq: 510,
      duration: 0.15,
      gain: 0.045,
    });
  } catch {
    // ignore
  }
}

export function playOvertimeSiren(): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    // Dramatic golden-goal double rising siren sweep
    scheduleTone(ctx, {
      type: 'sawtooth',
      freq: 392,
      endFreq: 784,
      startOffset: 0,
      duration: 0.36,
      gain: 0.11,
      filterFreq: 1600,
    });
    scheduleTone(ctx, {
      type: 'triangle',
      freq: 587.33,
      endFreq: 1174.66,
      startOffset: 0.38,
      duration: 0.42,
      gain: 0.13,
      filterFreq: 2000,
    });
  } catch {
    // ignore
  }
}

export function playDeadlockTick(step: 1 | 2 | 3): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    const freq = step === 1 ? 410 : step === 2 ? 500 : 620;
    scheduleTone(ctx, {
      type: 'square',
      freq,
      endFreq: freq * 0.88,
      duration: 0.075,
      gain: 0.07,
      filterFreq: 1100,
    });
  } catch {
    // ignore
  }
}

export function playOpponentArrived(): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    // Welcoming 2-note chime (G5 -> C6)
    scheduleTone(ctx, { type: 'sine', freq: 783.99, startOffset: 0, duration: 0.18, gain: 0.14 });
    scheduleTone(ctx, { type: 'triangle', freq: 1046.5, startOffset: 0.13, duration: 0.28, gain: 0.15 });
  } catch {
    // ignore
  }
}

export function playChampionFanfare(): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    const melody: ReadonlyArray<{ freq: number; offset: number; dur: number; gain: number }> = [
      { freq: 523.25, offset: 0.0, dur: 0.18, gain: 0.14 }, // C5
      { freq: 659.25, offset: 0.14, dur: 0.18, gain: 0.14 }, // E5
      { freq: 783.99, offset: 0.28, dur: 0.18, gain: 0.15 }, // G5
      { freq: 1046.5, offset: 0.44, dur: 0.78, gain: 0.17 }, // C6
    ];
    for (const n of melody) {
      scheduleTone(ctx, {
        type: 'triangle',
        freq: n.freq,
        startOffset: n.offset,
        duration: n.dur,
        gain: n.gain,
      });
      scheduleTone(ctx, {
        type: 'sawtooth',
        freq: n.freq * 0.5,
        startOffset: n.offset,
        duration: n.dur,
        gain: n.gain * 0.35,
        filterFreq: 1500,
      });
    }
    // Sustained triumphant harmonic bed on final note
    for (const chordFreq of [523.25, 659.25, 783.99]) {
      scheduleTone(ctx, {
        type: 'sine',
        freq: chordFreq,
        startOffset: 0.44,
        duration: 0.85,
        gain: 0.075,
      });
    }
  } catch {
    // ignore
  }
}

export function playReadyClick(ready: boolean): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    if (ready) {
      scheduleTone(ctx, { type: 'triangle', freq: 520, startOffset: 0, duration: 0.06, gain: 0.11 });
      scheduleTone(ctx, { type: 'triangle', freq: 780, startOffset: 0.055, duration: 0.09, gain: 0.12 });
    } else {
      scheduleTone(ctx, { type: 'sine', freq: 440, endFreq: 310, duration: 0.09, gain: 0.09 });
    }
  } catch {
    // ignore
  }
}

export function playEliminationStamp(): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    // Punchy low-mid impact stamp thud + dramatic cross transient
    scheduleTone(ctx, {
      type: 'triangle',
      freq: 185,
      endFreq: 56,
      startOffset: 0,
      duration: 0.22,
      gain: 0.22,
    });
    scheduleTone(ctx, {
      type: 'sawtooth',
      freq: 290,
      endFreq: 95,
      startOffset: 0,
      duration: 0.16,
      gain: 0.11,
      filterFreq: 680,
    });
    scheduleTone(ctx, {
      type: 'square',
      freq: 480,
      endFreq: 210,
      startOffset: 0.015,
      duration: 0.1,
      gain: 0.06,
      filterFreq: 950,
    });
  } catch {
    // ignore
  }
}

export function playYourTurnAlert(): void {
  try {
    const ctx = getReadyContext();
    if (!ctx) return;
    // Energetic rising 3-note alert chime (E5 -> G#5 -> B5) + bright E6 sparkle
    const notes: ReadonlyArray<{ freq: number; offset: number; dur: number; gain: number }> = [
      { freq: 659.25, offset: 0.0, dur: 0.14, gain: 0.14 },
      { freq: 830.61, offset: 0.1, dur: 0.14, gain: 0.15 },
      { freq: 987.77, offset: 0.2, dur: 0.24, gain: 0.17 },
      { freq: 1318.51, offset: 0.22, dur: 0.26, gain: 0.09 },
    ];
    for (const n of notes) {
      scheduleTone(ctx, {
        type: 'triangle',
        freq: n.freq,
        startOffset: n.offset,
        duration: n.dur,
        gain: n.gain,
      });
      scheduleTone(ctx, {
        type: 'sine',
        freq: n.freq * 2,
        startOffset: n.offset,
        duration: n.dur * 0.7,
        gain: n.gain * 0.28,
      });
    }
  } catch {
    // ignore
  }
}

const HAPTIC_PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 14,
  boost: [20, 18, 32],
  clash: [30, 22, 42],
  ready: [18, 35, 28],
  countdown: 24,
  start: [35, 30, 75],
  vs_drop: [28, 25, 55],
  vs_slam: [45, 28, 80],
  fight: [55, 28, 95],
  goal: [60, 40, 60, 40, 120],
  overtime: [80, 50, 80, 50, 140],
  opponent: [25, 45, 50],
  champion: [50, 35, 50, 35, 70, 45, 160],
  elim_stamp: [45, 30, 85],
  your_turn: [30, 35, 30, 35, 95],
};

let hapticUserGestureSeen = false;
let hapticGestureListenersAttached = false;
let iosTapticLabelEl: HTMLLabelElement | null = null;

function ensureHapticGestureTracker(): void {
  if (hapticGestureListenersAttached || typeof window === 'undefined') return;
  hapticGestureListenersAttached = true;
  const markGesture = () => {
    hapticUserGestureSeen = true;
  };
  window.addEventListener('pointerdown', markGesture, { passive: true, capture: true });
  window.addEventListener('touchstart', markGesture, { passive: true, capture: true });
  window.addEventListener('keydown', markGesture, { passive: true, capture: true });
}

if (typeof window !== 'undefined') {
  ensureHapticGestureTracker();
}

function isIosSafariLike(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1)
  );
}

/**
 * Detect haptic capability honestly across mobile platforms:
 * - Android browsers support full `navigator.vibrate(pattern)` rumbles.
 * - iOS Safari (17.4+) does NOT support `navigator.vibrate`, but toggling a hidden
 *   `<input type="checkbox" switch />` via `<label>.click()` inside a user tap fires
 *   the native iOS Taptic Engine feedback tick.
 */
export function getDeviceHapticSupport(): DeviceHapticSupport {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && !isIosSafariLike()) {
    return 'android-vibrate';
  }
  if (isIosSafariLike()) {
    return 'ios-taptic';
  }
  return 'none';
}

function triggerIosTapticTick(): void {
  if (typeof document === 'undefined' || !document.body) return;
  try {
    if (!iosTapticLabelEl || !document.body.contains(iosTapticLabelEl)) {
      const id = 'eira-ios-taptic-switch';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = id;
      input.setAttribute('switch', '');
      input.setAttribute('aria-hidden', 'true');
      input.tabIndex = -1;
      input.style.cssText =
        'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
      const label = document.createElement('label');
      label.htmlFor = id;
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText =
        'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
      document.body.appendChild(input);
      document.body.appendChild(label);
      iosTapticLabelEl = label;
    }
    iosTapticLabelEl.click();
  } catch {
    // ignore on older iOS / restricted DOM
  }
}

export function triggerHaptic(pattern: HapticPattern): void {
  try {
    ensureHapticGestureTracker();
    // Respect browser user-activation gate so Chrome never logs Blocked call to navigator.vibrate
    const navActivation = (
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation
        : undefined
    )?.hasBeenActive;
    if (!hapticUserGestureSeen && !navActivation) return;

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && !isIosSafariLike()) {
      navigator.vibrate(HAPTIC_PATTERNS[pattern]);
      return;
    }
    if (isIosSafariLike()) {
      triggerIosTapticTick();
    }
  } catch {
    // ignore
  }
}
