import type { SumoCollisionFX } from './types';

let audioCtx: AudioContext | null = null;
let masterCompressor: DynamicsCompressorNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = false;
let lastChirpTime = 0;
let lastEdgePulseTime = 0;

function getAudioBus(): { ctx: AudioContext; out: AudioNode } | null {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  if (!masterCompressor) {
    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-16, audioCtx.currentTime);
    comp.knee.setValueAtTime(14, audioCtx.currentTime);
    comp.ratio.setValueAtTime(6, audioCtx.currentTime);
    comp.attack.setValueAtTime(0.004, audioCtx.currentTime);
    comp.release.setValueAtTime(0.14, audioCtx.currentTime);
    comp.connect(audioCtx.destination);
    masterCompressor = comp;
  }
  return { ctx: audioCtx, out: masterCompressor };
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 0.28);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 0x51a7c3;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 2147483648) - 1;
  }
  noiseBuffer = buf;
  return buf;
}

export function setSumoMuted(next: boolean): void {
  muted = next;
}

export function playCountdownBeep(isGo: boolean): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = isGo ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(isGo ? 880 : 520, now);
  if (isGo) osc.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(isGo ? 0.22 : 0.14, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.28 : 0.14));
  osc.connect(gain).connect(out);
  osc.start(now);
  osc.stop(now + (isGo ? 0.3 : 0.16));
}

export function playSumoImpact(
  type: NonNullable<SumoCollisionFX['type']> = 'clash',
  intensity = 0.6,
): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;
  const power = Math.min(1, Math.max(0.2, intensity));

  if (type === 'bump') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135 + power * 65, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
    gain.gain.setValueAtTime(0.08 + power * 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.105);
    return;
  }

  if (type === 'scoop') {
    // Metal wedge scrape: bandpass noise + rising metallic ring
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.14);
    filter.Q.setValueAtTime(4.5, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.14 + power * 0.10, now + 0.015);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    noise.connect(filter).connect(nGain).connect(out);
    noise.start(now);
    noise.stop(now + 0.18);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(610, now + 0.11);
    gain.gain.setValueAtTime(0.06 + power * 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.14);
    return;
  }

  if (type === 'brace') {
    // Resonant anvil clang + heavy kinetic reflection thud
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(165, now);
    sub.frequency.exponentialRampToValueAtTime(46, now + 0.14);
    subGain.gain.setValueAtTime(0.24, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    sub.connect(subGain).connect(out);
    sub.start(now);
    sub.stop(now + 0.16);

    const partials = [640, 1190, 1860];
    for (let i = 0; i < partials.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(partials[i], now);
      osc.frequency.exponentialRampToValueAtTime(partials[i] * 0.94, now + 0.24);
      const amp = (0.14 / (i + 1)) * (0.7 + power * 0.3);
      gain.gain.setValueAtTime(amp, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25 - i * 0.04);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.26);
    }
    return;
  }

  if (type === 'clinch') {
    // Short steel-on-steel grind pulse
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115 + power * 45, now);
    osc.frequency.linearRampToValueAtTime(88, now + 0.09);
    gain.gain.setValueAtTime(0.08 + power * 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.11);
    return;
  }

  // 'clash': heavy welding impact (deep metallic thud + crackle burst + bright ping)
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(160 + power * 100, now);
  osc.frequency.exponentialRampToValueAtTime(44, now + 0.14);
  gain.gain.setValueAtTime(0.24 * power + 0.06, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
  osc.connect(gain).connect(out);
  osc.start(now);
  osc.stop(now + 0.17);

  const crackle = ctx.createBufferSource();
  crackle.buffer = getNoiseBuffer(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(2200, now);
  const cGain = ctx.createGain();
  cGain.gain.setValueAtTime(0.18 * power, now);
  cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
  crackle.connect(hp).connect(cGain).connect(out);
  crackle.start(now);
  crackle.stop(now + 0.20);
}

export function playPlowClash(intensity = 0.6): void {
  playSumoImpact('clash', intensity);
}

export function playTireChirp(intensity = 0.6): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;
  if (now - lastChirpTime < 0.16) return;
  lastChirpTime = now;

  const power = Math.min(1, Math.max(0.2, intensity));
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1380 + power * 240, now);
  osc.frequency.exponentialRampToValueAtTime(1920, now + 0.055);
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1680, now);
  filter.Q.setValueAtTime(3.0, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.055 * power, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
  osc.connect(filter).connect(gain).connect(out);
  osc.start(now);
  osc.stop(now + 0.085);
}

export function playLaunchCue(kind: 'perfect' | 'early'): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;
  if (kind === 'perfect') {
    const notes = [740, 1110];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  } else {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.15);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }
}

export function playEdgePulse(danger: number): void {
  if (danger < 0.72) return;
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;
  const interval = Math.max(0.18, 0.38 - (danger - 0.72) * 0.65);
  if (now - lastEdgePulseTime < interval) return;
  lastEdgePulseTime = now;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(420 + danger * 240, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.055 * danger, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  osc.connect(gain).connect(out);
  osc.start(now);
  osc.stop(now + 0.09);
}

export function playBoostSurge(): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190, now);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.16);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  osc.connect(gain).connect(out);
  osc.start(now);
  osc.stop(now + 0.19);
}

export function playRingOutSound(p1Won: boolean): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;
  const notes = p1Won ? [523.25, 659.25, 783.99] : [392.0, 329.63, 261.63];
  notes.forEach((freq, idx) => {
    const t = now + idx * 0.085;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + 0.25);
  });
}
