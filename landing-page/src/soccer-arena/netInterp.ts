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
  private predSlot: PlayerSlot | null = null;
  private predX = 0;
  private predZ = 0;
  private predHeading = 0;
  private predInit = false;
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
    this.predSlot = null;
    this.predInit = false;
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
      localPrediction?: {
        slot: PlayerSlot;
        throttle: number;
        turn: number;
        speedLevel: number;
        controlMode: 'arcade' | 'car';
        dt: number;
        flippedOverhead: boolean;
        isChase: boolean;
        rttMs: number;
      };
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

      // Client-side prediction + smooth reconciliation for the local player's own robot
      const lp = options?.localPrediction;
      if (
        lp &&
        lp.slot === sr.slot &&
        (nextF.phase === 'PLAYING' || nextF.phase === 'READY') &&
        !bot.broken
      ) {
        const predDt = Math.min(Math.max(lp.dt, 0.001), 0.05);
        if (!this.predInit || this.predSlot !== lp.slot || snapAll || wasHidden || rDist > 1.2) {
          this.predSlot = lp.slot;
          this.predX = bot.x;
          this.predZ = bot.z;
          this.predHeading = bot.heading;
          this.predInit = true;
        } else {
          // Kinematic prediction step matching local steering & speed level
          const speedScale = Math.max(0, Math.min(1.5, lp.speedLevel / 255));
          const maxLinear = 2.05 * speedScale;
          const maxOmega = 5.4 * Math.max(0.55, speedScale);
          let fwdCmd = 0;
          let turnCmd = 0;

          if (lp.controlMode === 'arcade' && !lp.isChase) {
            const flipSign = lp.flippedOverhead ? -1 : 1;
            const dirX = -lp.turn * flipSign;
            const dirUp = lp.throttle * flipSign;
            const mag = Math.min(1, Math.hypot(dirX, dirUp));
            if (mag >= 0.04) {
              const desiredHeading = Math.atan2(dirUp, dirX);
              let err = desiredHeading - this.predHeading;
              while (err > Math.PI) err -= Math.PI * 2;
              while (err < -Math.PI) err += Math.PI * 2;
              turnCmd = Math.abs(err) < 0.04 ? 0 : Math.max(-1, Math.min(1, err / 0.55));
              const align = Math.abs(err) >= 2.0 ? 0 : Math.cos(err * 0.78);
              fwdCmd = mag * Math.max(0, align);
            }
          } else {
            fwdCmd = Math.max(-1, Math.min(1, lp.throttle));
            turnCmd = Math.max(-1, Math.min(1, lp.turn));
          }

          const leadSec = Math.min(0.08, (lp.rttMs * 0.4 + this.adaptiveDelayMs * 0.5) / 1000);
          const stepSec = predDt + leadSec * 0.06;
          this.predHeading += turnCmd * maxOmega * stepSec;
          while (this.predHeading > Math.PI) this.predHeading -= Math.PI * 2;
          while (this.predHeading < -Math.PI) this.predHeading += Math.PI * 2;
          this.predX += Math.cos(this.predHeading) * fwdCmd * maxLinear * stepSec;
          this.predZ += Math.sin(this.predHeading) * fwdCmd * maxLinear * stepSec;

          // Smooth reconciliation toward authoritative snapshot (snap if large correction e.g. kickoff/collision)
          const errDist = Math.hypot(sr.x - this.predX, sr.z - this.predZ);
          if (errDist > 0.85) {
            this.predX = sr.x;
            this.predZ = sr.z;
            this.predHeading = sr.heading;
          } else {
            const alpha = 1 - Math.exp(-12 * predDt);
            this.predX += (sr.x - this.predX) * alpha;
            this.predZ += (sr.z - this.predZ) * alpha;
            let dh = sr.heading - this.predHeading;
            while (dh > Math.PI) dh -= Math.PI * 2;
            while (dh < -Math.PI) dh += Math.PI * 2;
            this.predHeading += dh * alpha;
          }
        }
        bot.x = this.predX;
        bot.z = this.predZ;
        bot.heading = this.predHeading;
      }
    }

    this.needsSnap = false;
    return nextF;
  }
}
