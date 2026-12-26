import { isSoundMuted } from '../../soccer-arena/soundFx';
import type {
  AnnouncerClipKey,
  BroadcastGameType,
  BroadcastOutcomeKind,
  BroadcastStakesBanner,
} from './matchBroadcastTypes';

export type TekkenImpactSfxKind =
  | 'whoosh'
  | 'ready'
  | 'ready_riser_bed'
  | 'vs_drop_bed'
  | 'vs_impact_drop'
  | 'vs_split_slam'
  | 'fight_slash'
  | 'win_drop'
  | 'lose_drop'
  | 'replay_chime';

export interface SpeakRobotOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
  bedIntensity?: number;
  clipKey?: AnnouncerClipKey;
}

const PRELOAD_CORE_CLIPS: readonly AnnouncerClipKey[] = [
  'get-ready',
  'ready',
  'fight',
  'you-win',
  'you-lose',
  'next-battle',
  'go',
  'maze-start',
  'finish',
  'round-1',
  'round-2',
  'round-3',
  'round-4',
  'final-round',
  'elimination',
  'quarterfinal',
  'semifinal',
  'grand-final',
  'fight-3rd',
  'fight-5th',
  'fight-7th',
  'champion',
];

const decodedClipBuffers = new Map<AnnouncerClipKey, AudioBuffer>();
const inFlightClipLoads = new Map<AnnouncerClipKey, Promise<AudioBuffer | null>>();
let activeVoiceSource: AudioBufferSourceNode | null = null;
let preloadStarted = false;

function getAnnouncerClipUrl(clipKey: AnnouncerClipKey): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}audio/announcer/${clipKey}.mp3`;
}

export function resolveAnnouncerClipKey(text: string): AnnouncerClipKey | null {
  const t = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (t === 'ready') return 'ready';
  if (t === 'fight') return 'fight';
  if (t === 'go') return 'go';
  if (t.includes('tournament champion') || t === 'champion') return 'champion';
  if (t.includes('you win')) return 'you-win';
  if (t.includes('you lose')) return 'you-lose';
  if (t.includes('get ready for the next battle')) return 'get-ready';
  if (t.includes('next battle')) return 'next-battle';
  if (t.includes('grand final')) return 'grand-final';
  if (t.includes('semifinal') || t.includes('semi final')) return 'semifinal';
  if (t.includes('quarterfinal') || t.includes('quarter final')) return 'quarterfinal';
  if (t.includes('elimination')) return 'elimination';
  if (t.includes('third place') || t.includes('3rd place')) return 'fight-3rd';
  if (t.includes('fifth place') || t.includes('5th place')) return 'fight-5th';
  if (t.includes('seventh place') || t.includes('7th place')) return 'fight-7th';
  if (t.includes('final round')) return 'final-round';
  if (t === 'round 1' || t === 'round one') return 'round-1';
  if (t === 'round 2' || t === 'round two') return 'round-2';
  if (t === 'round 3' || t === 'round three') return 'round-3';
  if (t === 'round 4' || t === 'round four') return 'round-4';
  if (t.includes('maze speedrun')) return 'maze-start';
  if (t.includes('mission complete') || t.includes('run complete') || t.startsWith('finish')) return 'finish';
  return null;
}

function stopActiveVoiceClip(): void {
  if (activeVoiceSource) {
    try {
      activeVoiceSource.onended = null;
      activeVoiceSource.stop();
      activeVoiceSource.disconnect();
    } catch {
      // ignore already-stopped source
    }
    activeVoiceSource = null;
  }
}

async function loadAnnouncerClip(ctx: AudioContext, clipKey: AnnouncerClipKey): Promise<AudioBuffer | null> {
  const cached = decodedClipBuffers.get(clipKey);
  if (cached) return cached;

  const existing = inFlightClipLoads.get(clipKey);
  if (existing) return existing;

  if (typeof fetch !== 'function') return null;

  const promise = (async () => {
    try {
      const resp = await fetch(getAnnouncerClipUrl(clipKey), { cache: 'force-cache' });
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      decodedClipBuffers.set(clipKey, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      inFlightClipLoads.delete(clipKey);
    }
  })();

  inFlightClipLoads.set(clipKey, promise);
  return promise;
}

export function preloadRobotAnnouncerClips(keys: readonly AnnouncerClipKey[] = PRELOAD_CORE_CLIPS): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx || typeof fetch !== 'function') return;
    for (const key of keys) {
      if (!decodedClipBuffers.has(key) && !inFlightClipLoads.has(key)) {
        void loadAnnouncerClip(ctx, key);
      }
    }
  } catch {
    // ignore in headless/SSR
  }
}

function playDecodedClip(bus: AnnouncerAudioBus, buffer: AudioBuffer, volume: number): boolean {
  try {
    stopActiveVoiceClip();
    stopActiveVocalBed();
    const { ctx, master } = bus;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.1, Math.min(1.4, volume * 1.12)), ctx.currentTime);
    src.connect(gain);
    gain.connect(master);
    src.onended = () => {
      if (activeVoiceSource === src) {
        activeVoiceSource = null;
      }
    };
    activeVoiceSource = src;
    src.start(0);
    return true;
  } catch {
    return false;
  }
}

const PREFERRED_VOICE_PATTERN =
  /George|Ryan|Guy|David|Mark|Daniel|Google UK English Male|Alex|Microsoft.*Male/i;
const SECONDARY_MALE_PATTERN =
  /\b(male|man|james|arthur|oliver|christopher|eric|andrew|brian|thomas|aaron)\b/i;

interface AnnouncerAudioBus {
  ctx: AudioContext;
  master: DynamicsCompressorNode;
  resonatorIn: GainNode;
  noiseBuffer: AudioBuffer;
}

let audioCtx: AudioContext | null = null;
let audioBus: AnnouncerAudioBus | null = null;
let cachedVoice: SpeechSynthesisVoice | null = null;
let voicesListenerBound = false;
let speechToken = 0;
let pendingSpeakTimer: ReturnType<typeof setTimeout> | null = null;
let activeBedGain: GainNode | null = null;
let activeBedStopTimer: ReturnType<typeof setTimeout> | null = null;
let activeCinemaBedGain: GainNode | null = null;
let activeCinemaBedStopTimer: ReturnType<typeof setTimeout> | null = null;

export function stopCinematicBackgroundBed(): void {
  if (activeCinemaBedStopTimer !== null) {
    clearTimeout(activeCinemaBedStopTimer);
    activeCinemaBedStopTimer = null;
  }
  if (activeCinemaBedGain && audioCtx) {
    try {
      const now = audioCtx.currentTime;
      activeCinemaBedGain.gain.cancelScheduledValues(now);
      activeCinemaBedGain.gain.setValueAtTime(Math.max(0.0001, activeCinemaBedGain.gain.value), now);
      activeCinemaBedGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    } catch {
      // ignore
    }
    activeCinemaBedGain = null;
  }
}

function startCinematicTensionBed(
  bus: AnnouncerAudioBus,
  opts: { durationSec: number; startGain?: number; peakGain: number; rising?: boolean },
): void {
  try {
    stopCinematicBackgroundBed();
    const { ctx, master, resonatorIn, noiseBuffer } = bus;
    const now = ctx.currentTime;
    const dur = Math.max(0.6, Math.min(6.0, opts.durationSec));

    const bedOut = ctx.createGain();
    bedOut.gain.setValueAtTime(0.0001, now);
    if (opts.rising) {
      // Rising tension swell building toward FIGHT!
      bedOut.gain.linearRampToValueAtTime(opts.startGain ?? opts.peakGain * 0.35, now + 0.12);
      bedOut.gain.exponentialRampToValueAtTime(opts.peakGain, now + Math.max(0.25, dur - 0.12));
      bedOut.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    } else {
      // Full VS stage cinematic background sub-pulse bed fading smoothly at end
      bedOut.gain.linearRampToValueAtTime(opts.peakGain * 0.55, now + 0.2);
      bedOut.gain.linearRampToValueAtTime(opts.peakGain, now + 0.8);
      bedOut.gain.setValueAtTime(opts.peakGain * 0.9, now + Math.max(0.95, dur - 0.55));
      bedOut.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    }
    bedOut.connect(master);
    activeCinemaBedGain = bedOut;

    // Deep sub-bass foundation drone (46Hz -> 55Hz when rising)
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(opts.rising ? 48 : 46, now);
    if (opts.rising) {
      sub.frequency.exponentialRampToValueAtTime(68, now + dur);
    } else {
      sub.frequency.setValueAtTime(46, now + dur * 0.5);
      sub.frequency.linearRampToValueAtTime(43, now + dur);
    }
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.72, now);
    sub.connect(subGain);
    subGain.connect(bedOut);

    // Dark detuned cinema brass-synth pad with slow LFO heartbeat pulse
    const padA = ctx.createOscillator();
    const padB = ctx.createOscillator();
    padA.type = 'sawtooth';
    padB.type = 'sawtooth';
    padA.frequency.setValueAtTime(opts.rising ? 96 : 92, now);
    padB.frequency.setValueAtTime(opts.rising ? 144.5 : 138.2, now);
    if (opts.rising) {
      padA.frequency.exponentialRampToValueAtTime(132, now + dur);
      padB.frequency.exponentialRampToValueAtTime(198, now + dur);
    }

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(opts.rising ? 240 : 320, now);
    padFilter.frequency.exponentialRampToValueAtTime(opts.rising ? 1450 : 480, now + dur * 0.72);
    if (!opts.rising) {
      padFilter.frequency.exponentialRampToValueAtTime(210, now + dur);
    }
    padFilter.Q.setValueAtTime(opts.rising ? 3.2 : 1.6, now);

    const pulseVca = ctx.createGain();
    pulseVca.gain.setValueAtTime(0.38, now);
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(opts.rising ? 5.5 : 2.6, now);
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.setValueAtTime(opts.rising ? 0.12 : 0.08, now);
    lfo.connect(lfoAmt);
    lfoAmt.connect(pulseVca.gain);

    padA.connect(padFilter);
    padB.connect(padFilter);
    padFilter.connect(pulseVca);
    pulseVca.connect(bedOut);
    pulseVca.connect(resonatorIn);

    // Air riser / stadium wind texture
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(opts.rising ? 260 : 420, now);
    nFilter.frequency.exponentialRampToValueAtTime(opts.rising ? 2400 : 780, now + dur * 0.85);
    nFilter.Q.setValueAtTime(1.4, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(opts.rising ? 0.16 : 0.075, now);
    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(bedOut);

    const stopAt = now + dur + 0.05;
    sub.start(now);
    padA.start(now);
    padB.start(now);
    lfo.start(now);
    noise.start(now);
    sub.stop(stopAt);
    padA.stop(stopAt);
    padB.stop(stopAt);
    lfo.stop(stopAt);
    noise.stop(stopAt);

    activeCinemaBedStopTimer = setTimeout(() => {
      if (activeCinemaBedGain === bedOut) {
        activeCinemaBedGain = null;
      }
      activeCinemaBedStopTimer = null;
    }, Math.ceil((dur + 0.08) * 1000));
  } catch {
    // ignore Web Audio failures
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

function getAnnouncerBus(ctx: AudioContext): AnnouncerAudioBus {
  if (audioBus && audioBus.ctx === ctx) {
    return audioBus;
  }

  const now = ctx.currentTime;
  const master = ctx.createDynamicsCompressor();
  master.threshold.setValueAtTime(-12, now);
  master.knee.setValueAtTime(16, now);
  master.ratio.setValueAtTime(5, now);
  master.attack.setValueAtTime(0.003, now);
  master.release.setValueAtTime(0.16, now);

  const outGain = ctx.createGain();
  outGain.gain.setValueAtTime(0.86, now);
  master.connect(outGain);
  outGain.connect(ctx.destination);

  // Dark metallic Ultron delay-comb resonator bus (7ms + 13ms parallel comb lines)
  const resonatorIn = ctx.createGain();
  resonatorIn.gain.setValueAtTime(1, now);

  const dryGain = ctx.createGain();
  dryGain.gain.setValueAtTime(0.74, now);
  resonatorIn.connect(dryGain);
  dryGain.connect(master);

  const wetSum = ctx.createGain();
  wetSum.gain.setValueAtTime(0.32, now);
  wetSum.connect(master);

  const buildComb = (delaySec: number, feedbackLevel: number, cutoffHz: number): void => {
    const delay = ctx.createDelay(0.05);
    delay.delayTime.setValueAtTime(delaySec, now);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(cutoffHz, now);

    const feedback = ctx.createGain();
    feedback.gain.setValueAtTime(feedbackLevel, now);

    resonatorIn.connect(delay);
    delay.connect(toneFilter);
    toneFilter.connect(feedback);
    feedback.connect(delay);
    toneFilter.connect(wetSum);
  };

  buildComb(0.007, 0.36, 1750);
  buildComb(0.013, 0.32, 1300);

  const noiseLen = Math.floor(ctx.sampleRate * 1.1);
  const noiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  const channel = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLen; i += 1) {
    channel[i] = Math.random() * 2 - 1;
  }

  audioBus = { ctx, master, resonatorIn, noiseBuffer };
  return audioBus;
}

function getReadyBus(): AnnouncerAudioBus | null {
  if (isSoundMuted()) return null;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return null;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // ignore autoplay policy rejection
      });
    }
  } catch {
    return null;
  }
  return getAnnouncerBus(ctx);
}

function scoreVoice(voice: SpeechSynthesisVoice): number {
  const isEnglish = /^en([-_]|$)/i.test(voice.lang);
  let score = isEnglish ? 100 : 0;
  if (/Google UK English Male/i.test(voice.name)) score += 90;
  else if (/George|Ryan/i.test(voice.name)) score += 85;
  else if (/Daniel|Guy|David|Mark|Alex/i.test(voice.name)) score += 75;
  else if (PREFERRED_VOICE_PATTERN.test(voice.name)) score += 65;
  else if (SECONDARY_MALE_PATTERN.test(voice.name)) score += 35;

  if (/en-GB/i.test(voice.lang)) score += 12;
  if (/natural|online|neural|enhanced/i.test(voice.name)) score += 10;
  if (/female|zira|samantha|victoria|aria|jenny|hazel|susan/i.test(voice.name)) score -= 40;
  return score;
}

function resolveRobotVoice(): SpeechSynthesisVoice | null {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const synth = window.speechSynthesis;
    if (!voicesListenerBound && typeof synth.addEventListener === 'function') {
      voicesListenerBound = true;
      synth.addEventListener('voiceschanged', () => {
        cachedVoice = null;
      });
    }
    if (cachedVoice) return cachedVoice;
    const voices = synth.getVoices();
    if (!voices || voices.length === 0) return null;

    let best: SpeechSynthesisVoice | null = null;
    let bestScore = -Infinity;
    for (const v of voices) {
      const s = scoreVoice(v);
      if (s > bestScore) {
        bestScore = s;
        best = v;
      }
    }
    cachedVoice = best;
    return best;
  } catch {
    return null;
  }
}

function stopActiveVocalBed(): void {
  if (activeBedStopTimer !== null) {
    clearTimeout(activeBedStopTimer);
    activeBedStopTimer = null;
  }
  if (activeBedGain) {
    try {
      const now = activeBedGain.context.currentTime;
      activeBedGain.gain.cancelScheduledValues(now);
      activeBedGain.gain.setTargetAtTime(0.0001, now, 0.03);
    } catch {
      // ignore
    }
    activeBedGain = null;
  }
}

function playUltronVocalBed(durationSec: number, intensity = 1): void {
  try {
    const bus = getReadyBus();
    if (!bus) return;
    stopActiveVocalBed();

    const { ctx, resonatorIn } = bus;
    const now = ctx.currentTime;
    const dur = Math.max(0.45, Math.min(3.0, durationSec));
    const level = Math.max(0.25, Math.min(1.4, intensity));

    const bedMaster = ctx.createGain();
    bedMaster.gain.setValueAtTime(0.0001, now);
    bedMaster.gain.linearRampToValueAtTime(0.085 * level, now + 0.06);
    bedMaster.gain.setValueAtTime(0.075 * level, now + Math.max(0.09, dur - 0.18));
    bedMaster.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    bedMaster.connect(resonatorIn);
    activeBedGain = bedMaster;

    // 68Hz sub-harmonic sawtooth core
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sawtooth';
    subOsc.frequency.setValueAtTime(68, now);
    subOsc.frequency.linearRampToValueAtTime(64, now + dur);

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(240, now);
    subFilter.frequency.linearRampToValueAtTime(360, now + dur * 0.35);
    subFilter.frequency.linearRampToValueAtTime(190, now + dur);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.68, now);

    subOsc.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(bedMaster);

    // 136Hz dark harmonic formant layer
    const harmOsc = ctx.createOscillator();
    harmOsc.type = 'sawtooth';
    harmOsc.frequency.setValueAtTime(136, now);
    harmOsc.frequency.linearRampToValueAtTime(128, now + dur);

    const harmFilter = ctx.createBiquadFilter();
    harmFilter.type = 'bandpass';
    harmFilter.frequency.setValueAtTime(390, now);
    harmFilter.Q.setValueAtTime(2.2, now);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.42, now);

    harmOsc.connect(harmFilter);
    harmFilter.connect(harmGain);
    harmGain.connect(bedMaster);

    // Ring-modulated metallic vocal shimmer (204Hz carrier * 28Hz modulator)
    const ringCarrier = ctx.createOscillator();
    ringCarrier.type = 'sine';
    ringCarrier.frequency.setValueAtTime(204, now);

    const ringLfo = ctx.createOscillator();
    ringLfo.type = 'sine';
    ringLfo.frequency.setValueAtTime(28, now);

    const ringDepth = ctx.createGain();
    ringDepth.gain.setValueAtTime(0.16, now);

    const ringVca = ctx.createGain();
    ringVca.gain.setValueAtTime(0.16, now);

    ringLfo.connect(ringDepth);
    ringDepth.connect(ringVca.gain);
    ringCarrier.connect(ringVca);
    ringVca.connect(bedMaster);

    const stopAt = now + dur + 0.04;
    subOsc.start(now);
    harmOsc.start(now);
    ringCarrier.start(now);
    ringLfo.start(now);
    subOsc.stop(stopAt);
    harmOsc.stop(stopAt);
    ringCarrier.stop(stopAt);
    ringLfo.stop(stopAt);

    activeBedStopTimer = setTimeout(() => {
      if (activeBedGain === bedMaster) {
        activeBedGain = null;
      }
      activeBedStopTimer = null;
    }, Math.ceil((dur + 0.08) * 1000));
  } catch {
    // ignore Web Audio failures on restricted environments
  }
}

function scheduleSynthTone(
  bus: AnnouncerAudioBus,
  opts: {
    type: OscillatorType;
    freq: number;
    endFreq?: number;
    startOffset?: number;
    duration: number;
    gain: number;
    filterType?: BiquadFilterType;
    filterFreq?: number;
    filterEndFreq?: number;
    filterQ?: number;
    useResonator?: boolean;
  },
): void {
  const { ctx, master, resonatorIn } = bus;
  const now = ctx.currentTime + (opts.startOffset ?? 0);
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = opts.type;
  osc.frequency.setValueAtTime(Math.max(20, opts.freq), now);
  if (opts.endFreq !== undefined && opts.endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + opts.duration);
  }

  const peak = Math.max(0.0005, opts.gain);
  const attack = Math.min(0.014, opts.duration * 0.18);
  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.linearRampToValueAtTime(peak, now + attack);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  const destination: AudioNode = opts.useResonator ? resonatorIn : master;
  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, now);
    if (opts.filterEndFreq && opts.filterEndFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(opts.filterEndFreq, now + opts.duration);
    }
    if (opts.filterQ !== undefined) {
      filter.Q.setValueAtTime(opts.filterQ, now);
    }
    osc.connect(filter);
    filter.connect(gainNode);
  } else {
    osc.connect(gainNode);
  }

  gainNode.connect(destination);
  osc.start(now);
  osc.stop(now + opts.duration + 0.03);
}

function scheduleFilteredNoise(
  bus: AnnouncerAudioBus,
  opts: {
    startOffset?: number;
    duration: number;
    gain: number;
    filterType: BiquadFilterType;
    startFreq: number;
    endFreq: number;
    q?: number;
    useResonator?: boolean;
  },
): void {
  const { ctx, master, resonatorIn, noiseBuffer } = bus;
  const now = ctx.currentTime + (opts.startOffset ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.frequency.setValueAtTime(Math.max(40, opts.startFreq), now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), now + opts.duration);
  if (opts.q !== undefined) {
    filter.Q.setValueAtTime(opts.q, now);
  }

  const gainNode = ctx.createGain();
  const attack = Math.min(0.018, opts.duration * 0.2);
  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.linearRampToValueAtTime(Math.max(0.0005, opts.gain), now + attack);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  src.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(opts.useResonator ? resonatorIn : master);

  src.start(now);
  src.stop(now + opts.duration + 0.03);
}

export function playTekkenImpactSfx(kind: TekkenImpactSfxKind): void {
  try {
    const bus = getReadyBus();
    if (!bus) return;

    switch (kind) {
      case 'whoosh': {
        scheduleFilteredNoise(bus, {
          duration: 0.3,
          gain: 0.13,
          filterType: 'bandpass',
          startFreq: 220,
          endFreq: 1450,
          q: 1.8,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sine',
          freq: 118,
          endFreq: 52,
          duration: 0.28,
          gain: 0.18,
          useResonator: true,
        });
        break;
      }
      case 'vs_drop_bed': {
        // 4.5s cinematic stadium background bed + initial 0.72s whoosh riser into the VS. drop!
        startCinematicTensionBed(bus, {
          durationSec: 4.55,
          peakGain: 0.2,
          rising: false,
        });
        scheduleFilteredNoise(bus, {
          duration: 0.72,
          gain: 0.16,
          filterType: 'bandpass',
          startFreq: 180,
          endFreq: 2100,
          q: 1.9,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 54,
          endFreq: 118,
          duration: 0.7,
          gain: 0.16,
          filterFreq: 240,
          filterEndFreq: 960,
          useResonator: true,
        });
        break;
      }
      case 'vs_impact_drop': {
        // Heavy trailer BRAAAM + 808 sub-bass drop when giant VS. slams dead center
        scheduleSynthTone(bus, {
          type: 'sine',
          freq: 128,
          endFreq: 29,
          duration: 0.72,
          gain: 0.44,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 92,
          endFreq: 46,
          duration: 0.62,
          gain: 0.22,
          filterFreq: 1100,
          filterEndFreq: 180,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 138,
          endFreq: 69,
          startOffset: 0.015,
          duration: 0.54,
          gain: 0.15,
          filterFreq: 1250,
          filterEndFreq: 240,
          useResonator: true,
        });
        // Crisp metallic anvil crash transient
        scheduleFilteredNoise(bus, {
          duration: 0.24,
          gain: 0.22,
          filterType: 'bandpass',
          startFreq: 2600,
          endFreq: 520,
          q: 1.8,
          useResonator: true,
        });
        break;
      }
      case 'vs_split_slam': {
        // Electric lightning crackle + heavy left/right panel slam drop
        scheduleSynthTone(bus, {
          type: 'sine',
          freq: 108,
          endFreq: 34,
          duration: 0.48,
          gain: 0.36,
        });
        scheduleSynthTone(bus, {
          type: 'triangle',
          freq: 184,
          endFreq: 52,
          duration: 0.3,
          gain: 0.2,
          filterFreq: 860,
          filterEndFreq: 190,
          useResonator: true,
        });
        // Dual high-voltage lightning crackle bursts
        scheduleFilteredNoise(bus, {
          duration: 0.18,
          gain: 0.2,
          filterType: 'bandpass',
          startFreq: 3800,
          endFreq: 1150,
          q: 3.0,
          useResonator: true,
        });
        scheduleFilteredNoise(bus, {
          startOffset: 0.11,
          duration: 0.16,
          gain: 0.14,
          filterType: 'highpass',
          startFreq: 2900,
          endFreq: 1400,
          useResonator: true,
        });
        break;
      }
      case 'ready_riser_bed': {
        // 2.0s rising stadium tension bed underneath READY culminating directly into FIGHT!
        startCinematicTensionBed(bus, {
          durationSec: 2.05,
          startGain: 0.08,
          peakGain: 0.23,
          rising: true,
        });
        break;
      }
      case 'ready': {
        // Metallic lock-in transient + resonant bass swell + rising tension bed
        startCinematicTensionBed(bus, {
          durationSec: 2.0,
          startGain: 0.075,
          peakGain: 0.22,
          rising: true,
        });
        scheduleSynthTone(bus, {
          type: 'triangle',
          freq: 740,
          endFreq: 690,
          duration: 0.16,
          gain: 0.11,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sine',
          freq: 1110,
          endFreq: 1060,
          startOffset: 0.01,
          duration: 0.14,
          gain: 0.06,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 98,
          endFreq: 58,
          duration: 0.42,
          gain: 0.16,
          filterFreq: 520,
          filterEndFreq: 180,
          useResonator: true,
        });
        scheduleFilteredNoise(bus, {
          duration: 0.18,
          gain: 0.06,
          filterType: 'highpass',
          startFreq: 2200,
          endFreq: 1100,
          useResonator: true,
        });
        break;
      }
      case 'fight_slash': {
        // Release rising READY tension bed cleanly into a thunderous FIGHT! bass drop
        stopCinematicBackgroundBed();
        // Attack: razor blade slash + steel harmonic transient
        scheduleFilteredNoise(bus, {
          duration: 0.18,
          gain: 0.25,
          filterType: 'bandpass',
          startFreq: 3400,
          endFreq: 720,
          q: 2.3,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 1760,
          endFreq: 540,
          duration: 0.12,
          gain: 0.1,
          filterType: 'highpass',
          filterFreq: 900,
          useResonator: true,
        });
        // Body: massive esports sub-bass drop boom + dark brass power hit
        scheduleSynthTone(bus, {
          type: 'sine',
          freq: 156,
          endFreq: 28,
          duration: 0.72,
          gain: 0.45,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 110,
          endFreq: 48,
          duration: 0.56,
          gain: 0.22,
          filterFreq: 1150,
          filterEndFreq: 190,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 220,
          endFreq: 64,
          duration: 0.34,
          gain: 0.18,
          filterFreq: 980,
          filterEndFreq: 210,
          useResonator: true,
        });
        break;
      }
      case 'win_drop': {
        // Cinema sub-drop + heroic dark-brass C-major power chord + shimmer
        scheduleSynthTone(bus, {
          type: 'sine',
          freq: 136,
          endFreq: 42,
          duration: 0.56,
          gain: 0.3,
        });
        const chord = [130.81, 196.0, 261.63, 329.63];
        for (const freq of chord) {
          scheduleSynthTone(bus, {
            type: 'sawtooth',
            freq,
            startOffset: 0.03,
            duration: 0.72,
            gain: 0.072,
            filterFreq: 1550,
            filterEndFreq: 620,
            useResonator: true,
          });
        }
        scheduleSynthTone(bus, {
          type: 'triangle',
          freq: 523.25,
          endFreq: 1046.5,
          startOffset: 0.06,
          duration: 0.42,
          gain: 0.09,
          useResonator: true,
        });
        break;
      }
      case 'lose_drop': {
        // Heavy dark impact + descending robotic turbine power-down
        scheduleSynthTone(bus, {
          type: 'sine',
          freq: 112,
          endFreq: 34,
          duration: 0.48,
          gain: 0.28,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 246.94,
          endFreq: 92,
          startOffset: 0.02,
          duration: 0.74,
          gain: 0.12,
          filterFreq: 1050,
          filterEndFreq: 170,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sawtooth',
          freq: 185.0,
          endFreq: 69.3,
          startOffset: 0.04,
          duration: 0.72,
          gain: 0.11,
          filterFreq: 860,
          filterEndFreq: 140,
          useResonator: true,
        });
        break;
      }
      case 'replay_chime': {
        scheduleFilteredNoise(bus, {
          duration: 0.16,
          gain: 0.075,
          filterType: 'bandpass',
          startFreq: 380,
          endFreq: 1950,
          q: 2.0,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'sine',
          freq: 880,
          startOffset: 0.02,
          duration: 0.18,
          gain: 0.11,
          useResonator: true,
        });
        scheduleSynthTone(bus, {
          type: 'triangle',
          freq: 1318.51,
          startOffset: 0.11,
          duration: 0.28,
          gain: 0.12,
          useResonator: true,
        });
        break;
      }
    }
  } catch {
    // ignore Web Audio errors
  }
}

export function unlockRobotAnnouncer(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // ignore autoplay rejection
        });
      }
      // 1-sample silent buffer reliably unlocks iOS Safari Web Audio
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      if (!preloadStarted) {
        preloadStarted = true;
        preloadRobotAnnouncerClips();
      }
    }
    resolveRobotVoice();
  } catch {
    // ignore
  }
}

export function stopRobotAnnouncer(): void {
  speechToken += 1;
  if (pendingSpeakTimer !== null) {
    clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  stopActiveVoiceClip();
  stopActiveVocalBed();
  stopCinematicBackgroundBed();
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

export function speakRobotLine(text: string, options?: SpeakRobotOptions): void {
  const clean = text.trim();
  if (!clean || isSoundMuted()) return;

  speechToken += 1;
  const myToken = speechToken;
  if (pendingSpeakTimer !== null) {
    clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }

  const rate = options?.rate ?? 0.89;
  const pitch = options?.pitch ?? 0.64;
  const volume = options?.volume ?? 0.96;
  const bedIntensity = options?.bedIntensity ?? 1;
  const clipKey = options?.clipKey ?? resolveAnnouncerClipKey(clean);

  // Stop any prior browser speech or active voice clip cleanly
  stopActiveVoiceClip();
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }

  // Fast path: play pre-rendered studio B2 Tekken-Ultron MP3 clip via Web Audio with 0ms latency!
  const bus = getReadyBus();
  if (clipKey && bus) {
    const cached = decodedClipBuffers.get(clipKey);
    if (cached) {
      if (playDecodedClip(bus, cached, volume)) {
        return;
      }
    } else if (typeof fetch === 'function') {
      void loadAnnouncerClip(bus.ctx, clipKey).then((decoded) => {
        if (myToken !== speechToken || isSoundMuted()) return;
        if (decoded && playDecodedClip(bus, decoded, volume)) {
          return;
        }
        // Fallback to browser synth if audio fetch failed
        speakWithBrowserFallback(clean, myToken, rate, pitch, volume, bedIntensity);
      });
      return;
    }
  }

  speakWithBrowserFallback(clean, myToken, rate, pitch, volume, bedIntensity);
}

function speakWithBrowserFallback(
  clean: string,
  myToken: number,
  rate: number,
  pitch: number,
  volume: number,
  bedIntensity: number,
): void {
  const wordCount = Math.max(1, clean.split(/\s+/).length);
  const estDurationSec = Math.max(0.55, Math.min(2.8, (wordCount * 0.36) / Math.max(0.5, rate)));

  const dispatchSpeech = (): void => {
    if (myToken !== speechToken || isSoundMuted()) return;
    playUltronVocalBed(estDurationSec, bedIntensity);

    try {
      if (
        typeof window === 'undefined' ||
        !('speechSynthesis' in window) ||
        typeof SpeechSynthesisUtterance === 'undefined'
      ) {
        return;
      }
      const synth = window.speechSynthesis;
      const utterance = new SpeechSynthesisUtterance(clean);
      const voice = resolveRobotVoice();
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang || 'en-US';
      } else {
        utterance.lang = 'en-US';
      }
      utterance.pitch = pitch;
      utterance.rate = rate;
      utterance.volume = volume;
      utterance.onend = () => {
        if (myToken === speechToken) {
          stopActiveVocalBed();
        }
      };
      utterance.onerror = () => {
        if (myToken === speechToken) {
          stopActiveVocalBed();
        }
      };
      if (synth.paused) {
        synth.resume();
      }
      synth.speak(utterance);
    } catch {
      // ignore SpeechSynthesis errors on unsupported browsers
    }
  };

  pendingSpeakTimer = setTimeout(() => {
    pendingSpeakTimer = null;
    dispatchSpeech();
  }, 18);
}

export function announceStakes(stakes: BroadcastStakesBanner): void {
  if (isSoundMuted()) return;
  playTekkenImpactSfx('whoosh');
  speakRobotLine(stakes.voiceLine, {
    rate: 0.89,
    pitch: 0.64,
    volume: 0.96,
    bedIntensity: 0.95,
    clipKey: stakes.clipKey,
  });
}

export function announceReady(_gameType?: BroadcastGameType): void {
  if (isSoundMuted()) return;
  playTekkenImpactSfx('ready');
  speakRobotLine('Ready.', {
    rate: 0.91,
    pitch: 0.63,
    volume: 0.96,
    bedIntensity: 1.05,
    clipKey: 'ready',
  });
}

export function announceFight(gameType?: BroadcastGameType): void {
  if (isSoundMuted()) return;
  playTekkenImpactSfx('fight_slash');
  const isMaze = gameType === 'mazebot';
  speakRobotLine(isMaze ? 'Go!' : 'Fight!', {
    rate: 0.96,
    pitch: 0.62,
    volume: 1.0,
    bedIntensity: 1.15,
    clipKey: isMaze ? 'go' : 'fight',
  });
}

export function announceMatchOutcome(outcome: BroadcastOutcomeKind, customLine?: string): void {
  if (isSoundMuted()) return;
  if (outcome === 'win' || outcome === 'finish') {
    playTekkenImpactSfx('win_drop');
  } else if (outcome === 'lose') {
    playTekkenImpactSfx('lose_drop');
  } else {
    playTekkenImpactSfx('ready');
  }

  const defaultLine =
    outcome === 'win'
      ? 'You win.'
      : outcome === 'lose'
        ? 'You lose.'
        : outcome === 'finish'
          ? 'Mission complete.'
          : 'Draw.';

  const spoken = customLine ?? defaultLine;
  const clipKey: AnnouncerClipKey | undefined =
    resolveAnnouncerClipKey(spoken) ??
    (outcome === 'win'
      ? 'you-win'
      : outcome === 'lose'
        ? 'you-lose'
        : outcome === 'finish'
          ? 'finish'
          : undefined);

  speakRobotLine(spoken, {
    rate: 0.87,
    pitch: outcome === 'lose' ? 0.6 : 0.64,
    volume: 0.98,
    bedIntensity: 1.1,
    clipKey,
  });
}

export function announceNextBattle(stakes?: BroadcastStakesBanner | string): void {
  if (isSoundMuted()) return;
  playTekkenImpactSfx('whoosh');
  const line =
    typeof stakes === 'string'
      ? stakes
      : stakes?.voiceLine || 'Next battle.';
  const clipKey =
    typeof stakes === 'string'
      ? resolveAnnouncerClipKey(stakes) ?? 'next-battle'
      : stakes?.clipKey ?? 'next-battle';
  speakRobotLine(line, {
    rate: 0.89,
    pitch: 0.64,
    volume: 0.96,
    bedIntensity: 0.95,
    clipKey,
  });
}
