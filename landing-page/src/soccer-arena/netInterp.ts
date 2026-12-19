import { pickArenaBackdropFromSeed, type MatchState, type PlayerSlot } from './types';
import type { SpectatorStateSnapshot } from './wirelessLink';

export interface TimedSnapshot {
  frame: SpectatorStateSnapshot;
  receivedAt: number;
}

/**
 * Adaptive Jitter-Buffered Snapshot Interpolator with Damped Velocity Coasting.
 *
 * Eliminates the classic multiplayer "stops for 80ms, then suddenly snaps/moves" stutter by:
 * 1. Measuring real-time packet arrival jitter (EMA) and smoothly adapting render delay (36ms–96ms).
 * 2. Linearly interpolating ball + robots (including shortest-angle heading & wheel angles) between
 *    buffered authoritative snapshots at native 60/120fps.
 * 3. Smoothly coasting with exponentially damped velocity for up to 120ms if Wi-Fi drops a packet,
 *    instead of freezing dead and teleporting.
 * 4. Using pre-allocated scratch collections (zero per-frame GC allocations).
 */
export class SnapshotInterpolator {
  private snapshots: TimedSnapshot[] = [];
  private needsSnap = true;
  private adaptiveDelayMs = 44;
  private meanIntervalMs = 18;
  private jitterEmaMs = 4;
  private lastRecvAt = 0;
  private readonly activeSlotsScratch = new Set<string>();
  private readonly robotBySlotScratch = new Map<PlayerSlot, MatchState['robots'][number]>();
  private readonly prevRobotBySlotScratch = new Map<
    PlayerSlot,
    SpectatorStateSnapshot['robots'][number]
  >();

  reset(): void {
    this.snapshots.length = 0;
    this.needsSnap = true;
    this.adaptiveDelayMs = 44;
    this.meanIntervalMs = 18;
    this.jitterEmaMs = 4;
    this.lastRecvAt = 0;
  }

  push(frame: SpectatorStateSnapshot, now: number = performance.now()): void {
    const prevLast = this.snapshots[this.snapshots.length - 1];
    if (
      !prevLast ||
      prevLast.frame.roomCode !== frame.roomCode ||
      prevLast.frame.mode !== frame.mode
    ) {
      this.snapshots.length = 0;
      this.snapshots.push({ frame, receivedAt: now });
      this.needsSnap = true;
      this.lastRecvAt = now;
      this.adaptiveDelayMs = 44;
      this.jitterEmaMs = 4;
      return;
    }

    // Track real-time inter-arrival jitter (only for active motion intervals <= 180ms)
    if (this.lastRecvAt > 0) {
      const gap = now - this.lastRecvAt;
      if (gap >= 4 && gap <= 180) {
        const diff = Math.abs(gap - this.meanIntervalMs);
        this.meanIntervalMs += (gap - this.meanIntervalMs) * 0.1;
        this.jitterEmaMs += (diff - this.jitterEmaMs) * 0.14;
        // Target delay = ~1.5x mean interval + 2.2x jitter, clamped to [36ms, 125ms]
        const targetDelay = Math.max(
          36,
          Math.min(125, this.meanIntervalMs * 1.45 + this.jitterEmaMs * 2.2),
        );
        // Widen quickly on Wi-Fi spikes, tighten gently once stable
        const adaptRate = targetDelay > this.adaptiveDelayMs ? 0.18 : 0.04;
        this.adaptiveDelayMs += (targetDelay - this.adaptiveDelayMs) * adaptRate;
      }
    }
    this.lastRecvAt = now;

    const stampedAt = now > prevLast.receivedAt ? now : prevLast.receivedAt + 1;
    this.snapshots.push({ frame, receivedAt: stampedAt });
    if (this.snapshots.length > 14) {
      this.snapshots.splice(0, this.snapshots.length - 14);
    }
  }

  hasSnapshots(): boolean {
    return this.snapshots.length > 0;
  }

  getDelayMs(): number {
    return Math.round(this.adaptiveDelayMs);
  }

  /**
   * Apply interpolated (or damped-coasted) state into `target` MatchState in-place.
   * Returns the latest authoritative snapshot applied (or null if buffer empty).
   */
  applyToMatch(
    target: MatchState,
    now: number,
    options?: {
      hideMissingSlots?: boolean;
      applyColors?: (m: MatchState, slot: PlayerSlot, body: string, arm: string) => void;
    },
  ): SpectatorStateSnapshot | null {
    const snaps = this.snapshots;
    if (snaps.length === 0) return null;

    const renderTime = now - this.adaptiveDelayMs;
    while (snaps.length > 2 && snaps[1].receivedAt <= renderTime) {
      snaps.shift();
    }

    let prevSnap = snaps[0];
    let nextSnap = snaps[snaps.length - 1];
    let t = 1;
    let coastSec = 0;

    if (snaps.length > 1) {
      if (renderTime <= snaps[0].receivedAt) {
        prevSnap = snaps[0];
        nextSnap = snaps[1];
        t = 0;
      } else if (renderTime >= snaps[snaps.length - 1].receivedAt) {
        prevSnap = snaps[snaps.length - 2];
        nextSnap = snaps[snaps.length - 1];
        t = 1;
        const spanMs = Math.max(12, nextSnap.receivedAt - prevSnap.receivedAt);
        const phase = nextSnap.frame.phase;
        if (
          spanMs <= 260 &&
          phase !== 'PAUSED' &&
          phase !== 'GAME_OVER' &&
          !this.needsSnap
        ) {
          // Smooth exponentially damped coasting up to 200ms so Wi-Fi micro-stalls glide instead of freezing dead
          const rawOverSec = Math.min(0.2, Math.max(0, (renderTime - nextSnap.receivedAt) / 1000));
          // Integral of exp(-k*u) from 0..rawOverSec gives gentle glide with zero snap
          const k = 5.5;
          coastSec = (1 - Math.exp(-k * rawOverSec)) / k;
        }
      } else {
        for (let i = 0; i < snaps.length - 1; i++) {
          if (snaps[i].receivedAt <= renderTime && renderTime <= snaps[i + 1].receivedAt) {
            prevSnap = snaps[i];
            nextSnap = snaps[i + 1];
            break;
          }
        }
        const spanMs = nextSnap.receivedAt - prevSnap.receivedAt;
        t = spanMs > 0.5 ? (renderTime - prevSnap.receivedAt) / spanMs : 1;
      }
    }

    const prevF = prevSnap.frame;
    const nextF = nextSnap.frame;
    const snapAll =
      this.needsSnap || prevF.roomCode !== nextF.roomCode || prevF.mode !== nextF.mode;
    const spanSec = Math.max((nextSnap.receivedAt - prevSnap.receivedAt) / 1000, 0.012);

    target.mode = nextF.mode;
    target.phase = nextF.phase;
    target.arenaBackdrop = nextF.arenaBackdrop ?? pickArenaBackdropFromSeed(nextF.roomCode);
    target.overtime = Boolean(nextF.overtime);
    target.scoreHome = nextF.scoreHome;
    target.scoreAway = nextF.scoreAway;
    target.matchTimeRemaining = nextF.matchTimeRemaining;
    target.targetScore = nextF.targetScore;
    target.lastScorer = nextF.lastScorer;
    target.goalBannerTimer = nextF.goalBannerTimer;
    target.countdownTimer = nextF.countdownTimer;
    target.startFlashTimer = nextF.startFlashTimer;
    target.deadlockCount = nextF.deadlockCount;
    target.idleCountdown = nextF.idleCountdown;

    // Ball interpolation + damped velocity coasting
    const bDist = Math.hypot(nextF.ball.x - prevF.ball.x, nextF.ball.z - prevF.ball.z);
    if (snapAll || bDist > 1.2) {
      target.ball.x = nextF.ball.x;
      target.ball.z = nextF.ball.z;
    } else {
      target.ball.x = prevF.ball.x + (nextF.ball.x - prevF.ball.x) * t + nextF.ball.vx * coastSec;
      target.ball.z = prevF.ball.z + (nextF.ball.z - prevF.ball.z) * t + nextF.ball.vz * coastSec;
    }
    target.ball.vx = nextF.ball.vx;
    target.ball.vz = nextF.ball.vz;

    // Index target & previous robots in O(N) using pre-allocated Maps (zero GC)
    this.robotBySlotScratch.clear();
    for (let i = 0; i < target.robots.length; i++) {
      this.robotBySlotScratch.set(target.robots[i].slot, target.robots[i]);
    }
    this.prevRobotBySlotScratch.clear();
    for (let i = 0; i < prevF.robots.length; i++) {
      this.prevRobotBySlotScratch.set(prevF.robots[i].slot, prevF.robots[i]);
    }

    if (options?.hideMissingSlots !== false) {
      this.activeSlotsScratch.clear();
      for (let i = 0; i < nextF.robots.length; i++) {
        this.activeSlotsScratch.add(nextF.robots[i].slot);
      }
      if (this.activeSlotsScratch.size > 0) {
        for (let i = 0; i < target.robots.length; i++) {
          if (!this.activeSlotsScratch.has(target.robots[i].slot)) {
            target.robots[i].hidden = true;
          }
        }
      }
    }

    for (let i = 0; i < nextF.robots.length; i++) {
      const sr = nextF.robots[i];
      const bot = this.robotBySlotScratch.get(sr.slot);
      if (!bot) continue;
      const wasHidden = bot.hidden;
      bot.hidden = false;

      const pr = this.prevRobotBySlotScratch.get(sr.slot);
      const rDist = pr ? Math.hypot(sr.x - pr.x, sr.z - pr.z) : 99;
      if (snapAll || wasHidden || !pr || rDist > 1.2) {
        bot.x = sr.x;
        bot.z = sr.z;
        bot.heading = sr.heading;
        bot.wheelAngleLeft = sr.wheelAngleLeft;
        bot.wheelAngleRight = sr.wheelAngleRight;
        bot.vx = 0;
        bot.vz = 0;
      } else {
        const vx = Math.max(-4.5, Math.min(4.5, (sr.x - pr.x) / spanSec));
        const vz = Math.max(-4.5, Math.min(4.5, (sr.z - pr.z) / spanSec));
        let dH = sr.heading - pr.heading;
        while (dH > Math.PI) dH -= Math.PI * 2;
        while (dH < -Math.PI) dH += Math.PI * 2;
        const omega = Math.max(-12, Math.min(12, dH / spanSec));

        bot.x = pr.x + (sr.x - pr.x) * t + vx * coastSec;
        bot.z = pr.z + (sr.z - pr.z) * t + vz * coastSec;
        bot.heading = pr.heading + dH * t + omega * coastSec;
        bot.wheelAngleLeft =
          pr.wheelAngleLeft + (sr.wheelAngleLeft - pr.wheelAngleLeft) * t;
        bot.wheelAngleRight =
          pr.wheelAngleRight + (sr.wheelAngleRight - pr.wheelAngleRight) * t;
        bot.vx = vx;
        bot.vz = vz;
      }

      if (options?.applyColors) {
        options.applyColors(target, sr.slot, sr.color, sr.armColor);
      } else {
        bot.color = sr.color;
        bot.armColor = sr.armColor;
      }
      bot.playerName = sr.playerName;
      bot.isReady = Boolean(sr.isReady);
      bot.broken = Boolean(sr.broken);
      bot.repairProgress = sr.repairProgress;
    }

    this.needsSnap = false;
    return nextF;
  }
}
