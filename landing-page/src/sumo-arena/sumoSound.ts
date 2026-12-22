let audioCtx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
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
  return audioCtx;
}

export function setSumoMuted(next: boolean): void {
  muted = next;
}

export function playCountdownBeep(isGo: boolean): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = isGo ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(isGo ? 880 : 520, now);
  if (isGo) osc.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(isGo ? 0.22 : 0.14, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.28 : 0.14));
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + (isGo ? 0.3 : 0.16));
}

export function playPlowClash(intensity = 0.6): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const amp = Math.min(0.28, Math.max(0.06, intensity * 0.24));

  // Low metallic thud
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(140 + intensity * 90, now);
  osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
  gain.gain.setValueAtTime(amp, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.13);
}

export function playBoostSurge(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190, now);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.16);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.19);
}

export function playRingOutSound(p1Won: boolean): void {
  const ctx = getCtx();
  if (!ctx) return;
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
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  });
}
