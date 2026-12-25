import { useEffect } from 'react';

export interface SmoothCinemaScrollProps {
  enabled?: boolean;
}

export const CINEMA_SCROLL_EVENT = 'eira:cinema-scroll-to';

// Desktop wheel physics (BelArosa-grade luxury damping + burst governor)
const WHEEL_DAMP_FACTOR = 0.58;
const WHEEL_IMPULSE_CLAMP_PX = 115;
const DESKTOP_DAMP_LAMBDA = 8.5;
const MAX_DESKTOP_PX_PER_SEC = 1750;
const MAX_DESKTOP_LEAD_PX = 720;

// Mobile Android & iOS touch anti-spam velocity governor
const TOUCH_TAP_THRESHOLD_PX = 8;
const TOUCH_HORIZONTAL_LOCK_RATIO = 1.15;
const TOUCH_DAMP_FACTOR = 0.72;
const TOUCH_TICK_CLAMP_PX = 52;
const MAX_MOBILE_FLICK_VELOCITY = 1150;
const MAX_MOBILE_DRAG_PX_PER_SEC = 1280;
const MAX_MOBILE_LEAD_PX = 320;
const MOBILE_FRICTION_DECAY = 5.2;
const MOBILE_DRAG_FOLLOW_LAMBDA = 14;
const TOUCH_HOLD_RELEASE_MS = 120;

// Loop settle & frame clamping guards
const MAX_FRAME_DT_SEC = 0.05;
const SETTLE_POS_EPSILON_PX = 0.35;
const SETTLE_VEL_EPSILON_PX_S = 4;
const EXTERNAL_SCROLL_DRIFT_PX = 3;

const WHEEL_BYPASS_SELECTOR =
  '[role="dialog"], [data-native-scroll], input, textarea, select, [contenteditable="true"]';

const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

type ScrollMode = 'idle' | 'desktop' | 'touch-drag' | 'touch-glide' | 'programmatic';

type CinemaScrollHandler = (targetY: number) => void;

let activeCinemaScrollHandler: CinemaScrollHandler | null = null;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function getMaxScrollY(): number {
  const doc = document.documentElement;
  const body = document.body;
  const scrollHeight = Math.max(
    doc.scrollHeight,
    body ? body.scrollHeight : 0,
  );
  return Math.max(0, scrollHeight - window.innerHeight);
}

function clampScrollY(y: number): number {
  return clamp(y, 0, getMaxScrollY());
}

function resolveElement(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target;
  if (target instanceof Node && target.parentElement) return target.parentElement;
  return null;
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (el as HTMLElement).isContentEditable === true;
}

function isWheelBypassTarget(el: Element | null): boolean {
  if (document.body.classList.contains('eira-lab-fullscreen')) return true;
  if (!el) return false;
  return el.closest(WHEEL_BYPASS_SELECTOR) !== null;
}

function hasTouchActionNone(el: Element | null): boolean {
  let node: Element | null = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const touchAction = window.getComputedStyle(node).touchAction;
    if (touchAction === 'none' || touchAction === 'pinch-zoom') {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function isPanYCanvas(el: Element | null): boolean {
  if (!el) return false;
  if (el.closest('[data-pan-y-canvas]') !== null) return true;
  if (el.closest('canvas') === null) return false;
  let node: Element | null = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const touchAction = window.getComputedStyle(node).touchAction;
    if (touchAction === 'none' || touchAction === 'pinch-zoom') {
      return false;
    }
    if (touchAction === 'pan-y') {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function isTouchBypassTarget(el: Element | null): boolean {
  if (document.body.classList.contains('eira-lab-fullscreen')) return true;
  if (!el) return false;
  if (el.closest(WHEEL_BYPASS_SELECTOR) !== null) return true;
  if (el.closest('canvas') !== null) {
    // Allow vertical touch-scroll governance over pan-y 3D canvases (e.g. Hero Yanshee, Fleet3D);
    // onTouchMove's horizontal axis lock yields sideways drags to 3D orbit.
    return !isPanYCanvas(el);
  }
  return false;
}

function hasScrollableAncestor(el: Element | null, deltaY: number): boolean {
  let node: Element | null = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
      const maxInner = node.scrollHeight - node.clientHeight;
      if (maxInner > 1) {
        if (deltaY > 0 && node.scrollTop < maxInner - 1) return true;
        if (deltaY < 0 && node.scrollTop > 1) return true;
        if (style.overscrollBehaviorY === 'contain' || style.overscrollBehaviorY === 'none') {
          return true;
        }
      }
    }
    node = node.parentElement;
  }
  return false;
}

function normalizeWheelDeltaY(e: WheelEvent): number {
  if (e.deltaMode === 1) return e.deltaY * 16;
  if (e.deltaMode === 2) return e.deltaY * window.innerHeight * 0.85;
  return e.deltaY;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Smoothly glide the page to `targetY` through the active SmoothCinemaScroll governor
 * (falling back cleanly to native scroll when reduced-motion or governor is inactive).
 */
export function smoothCinemaScrollTo(targetY: number): void {
  if (typeof window === 'undefined') return;
  const clamped = clampScrollY(targetY);

  if (activeCinemaScrollHandler) {
    activeCinemaScrollHandler(clamped);
    return;
  }

  const event = new CustomEvent<{ top: number }>(CINEMA_SCROLL_EVENT, {
    detail: { top: clamped },
    cancelable: true,
  });
  const handled = !window.dispatchEvent(event);
  if (handled) return;

  window.scrollTo({
    top: clamped,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  });
}

export const cinemaScrollTo = smoothCinemaScrollTo;

export function SmoothCinemaScroll({ enabled = true }: SmoothCinemaScrollProps): null {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = mediaQuery.matches;

    const rootEl = document.documentElement;
    const syncRootClass = () => {
      if (reducedMotion) {
        rootEl.classList.remove('eira-cinema-scroll');
      } else {
        rootEl.classList.add('eira-cinema-scroll');
      }
    };
    syncRootClass();

    let mode: ScrollMode = 'idle';
    let currentY = window.scrollY;
    let targetY = currentY;
    let velocity = 0;

    let rafId: number | null = null;
    let lastFrameTime = 0;
    let isApplyingScroll = false;
    let lastAppliedActualY = currentY;

    // Programmatic anchor glide state (runs in the same single rAF loop)
    let progStartY = currentY;
    let progEndY = currentY;
    let progStartTime = 0;
    let progDurationMs = 600;

    // Mobile touch governor state
    let touchActive = false;
    let touchBypassed = false;
    let touchId: number | null = null;
    let touchStartX = 0;
    let touchStartY = 0;
    let lastTouchY = 0;
    let lastTouchTime = 0;
    let touchAxisLock: 'none' | 'vertical' | 'horizontal' = 'none';
    let touchMovedPastTap = false;
    let smoothedTouchVel = 0;

    const stopRaf = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameTime = 0;
    };

    const syncToNative = () => {
      const actualY = window.scrollY;
      currentY = actualY;
      targetY = actualY;
      velocity = 0;
      lastAppliedActualY = actualY;
      mode = 'idle';
      stopRaf();
    };

    const applyScrollY = (nextY: number) => {
      isApplyingScroll = true;
      window.scrollTo(window.scrollX, nextY);
      lastAppliedActualY = window.scrollY;
      isApplyingScroll = false;
    };

    const step = (now: number) => {
      rafId = null;

      if (reducedMotion || document.hidden) {
        syncToNative();
        return;
      }

      if (lastFrameTime === 0) {
        lastFrameTime = now;
      }
      const dt = Math.min(Math.max((now - lastFrameTime) / 1000, 0.001), MAX_FRAME_DT_SEC);
      lastFrameTime = now;

      const maxScroll = getMaxScrollY();
      targetY = clamp(targetY, 0, maxScroll);

      if (mode === 'programmatic') {
        const elapsed = Math.max(0, now - progStartTime);
        const progress = Math.min(1, elapsed / progDurationMs);
        const eased = 1 - Math.pow(1 - progress, 4);
        const nextY = clamp(progStartY + (progEndY - progStartY) * eased, 0, maxScroll);
        velocity = (nextY - currentY) / dt;
        currentY = nextY;
        targetY = nextY;
        applyScrollY(currentY);

        if (progress >= 1 || Math.abs(progEndY - currentY) < SETTLE_POS_EPSILON_PX) {
          currentY = clamp(progEndY, 0, maxScroll);
          targetY = currentY;
          velocity = 0;
          applyScrollY(currentY);
          mode = 'idle';
          lastFrameTime = 0;
          return;
        }
        rafId = window.requestAnimationFrame(step);
        return;
      }

      if (mode === 'desktop') {
        const alpha = 1 - Math.exp(-DESKTOP_DAMP_LAMBDA * dt);
        const desiredStep = (targetY - currentY) * alpha;
        const maxStep = MAX_DESKTOP_PX_PER_SEC * dt;
        const delta = clamp(desiredStep, -maxStep, maxStep);
        const nextY = clamp(currentY + delta, 0, maxScroll);

        velocity = (nextY - currentY) / dt;
        currentY = nextY;
        applyScrollY(currentY);

        if (
          Math.abs(targetY - currentY) < SETTLE_POS_EPSILON_PX &&
          Math.abs(velocity) < SETTLE_VEL_EPSILON_PX_S
        ) {
          currentY = targetY;
          velocity = 0;
          applyScrollY(currentY);
          mode = 'idle';
          lastFrameTime = 0;
          return;
        }

        rafId = window.requestAnimationFrame(step);
        return;
      }

      if (mode === 'touch-drag' || mode === 'touch-glide') {
        if (mode === 'touch-glide') {
          velocity *= Math.exp(-MOBILE_FRICTION_DECAY * dt);
          velocity = clamp(velocity, -MAX_MOBILE_FLICK_VELOCITY, MAX_MOBILE_FLICK_VELOCITY);
          targetY = clamp(targetY + velocity * dt, 0, maxScroll);

          if ((targetY <= 0 && velocity < 0) || (targetY >= maxScroll && velocity > 0)) {
            velocity = 0;
          }
        }

        const alpha = 1 - Math.exp(-MOBILE_DRAG_FOLLOW_LAMBDA * dt);
        const desiredStep = (targetY - currentY) * alpha;
        const speedCap =
          mode === 'touch-glide' ? MAX_MOBILE_FLICK_VELOCITY : MAX_MOBILE_DRAG_PX_PER_SEC;
        const maxStep = speedCap * dt;
        const delta = clamp(desiredStep, -maxStep, maxStep);
        const nextY = clamp(currentY + delta, 0, maxScroll);
        const frameVel = (nextY - currentY) / dt;

        currentY = nextY;
        applyScrollY(currentY);

        const settledPos = Math.abs(targetY - currentY) < SETTLE_POS_EPSILON_PX;
        const settledVel =
          mode === 'touch-drag'
            ? Math.abs(frameVel) < SETTLE_VEL_EPSILON_PX_S
            : Math.abs(velocity) < SETTLE_VEL_EPSILON_PX_S &&
              Math.abs(frameVel) < SETTLE_VEL_EPSILON_PX_S;

        if (settledPos && settledVel) {
          currentY = targetY;
          velocity = 0;
          applyScrollY(currentY);
          if (!touchActive) {
            mode = 'idle';
          }
          lastFrameTime = 0;
          return;
        }

        rafId = window.requestAnimationFrame(step);
        return;
      }

      lastFrameTime = 0;
    };

    const startRaf = () => {
      if (rafId === null && !document.hidden && !reducedMotion) {
        lastFrameTime = 0;
        rafId = window.requestAnimationFrame(step);
      }
    };

    const startProgrammaticGlide = (destY: number) => {
      const clampedDest = clampScrollY(destY);
      if (reducedMotion || document.hidden) {
        syncToNative();
        window.scrollTo({ top: clampedDest, behavior: 'auto' });
        syncToNative();
        return;
      }

      const startY = rafId !== null ? currentY : window.scrollY;
      const dist = Math.abs(clampedDest - startY);
      if (dist < 2) {
        currentY = clampedDest;
        targetY = clampedDest;
        velocity = 0;
        applyScrollY(clampedDest);
        mode = 'idle';
        stopRaf();
        return;
      }

      currentY = startY;
      progStartY = startY;
      progEndY = clampedDest;
      targetY = clampedDest;
      progStartTime = performance.now();
      progDurationMs = clamp(460 + dist * 0.032, 420, 860);
      mode = 'programmatic';
      startRaf();
    };

    activeCinemaScrollHandler = startProgrammaticGlide;

    const onCinemaScrollEvent = (e: Event) => {
      const custom = e as CustomEvent<number | { top?: number }>;
      const raw =
        typeof custom.detail === 'number' ? custom.detail : custom.detail?.top;
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return;
      e.preventDefault();
      startProgrammaticGlide(raw);
    };

    const onWheel = (e: WheelEvent) => {
      if (reducedMotion || e.defaultPrevented || e.ctrlKey || e.metaKey) return;

      const rawDeltaY = normalizeWheelDeltaY(e);
      if (rawDeltaY === 0) return;

      // Yield cleanly to predominantly horizontal trackpad scrolling
      if (Math.abs(e.deltaX) > Math.abs(rawDeltaY) * TOUCH_HORIZONTAL_LOCK_RATIO) {
        return;
      }

      const el = resolveElement(e.target);
      if (isWheelBypassTarget(el) || hasScrollableAncestor(el, rawDeltaY)) {
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      if (mode === 'idle' || mode === 'programmatic') {
        currentY = window.scrollY;
        targetY = currentY;
        velocity = 0;
      } else if (mode === 'touch-drag' || mode === 'touch-glide') {
        velocity = 0;
        targetY = currentY;
      }

      const dampedDelta = clamp(
        rawDeltaY * WHEEL_DAMP_FACTOR,
        -WHEEL_IMPULSE_CLAMP_PX,
        WHEEL_IMPULSE_CLAMP_PX,
      );

      // Reversing scroll direction drops stale opposite-direction backlog immediately
      const remaining = targetY - currentY;
      if (remaining !== 0 && Math.sign(dampedDelta) !== Math.sign(remaining)) {
        targetY = currentY;
      }

      const nextTarget = clamp(
        targetY + dampedDelta,
        currentY - MAX_DESKTOP_LEAD_PX,
        currentY + MAX_DESKTOP_LEAD_PX,
      );
      targetY = clampScrollY(nextTarget);
      if (Math.abs(targetY - currentY) < SETTLE_POS_EPSILON_PX && rafId === null) {
        return;
      }
      mode = 'desktop';
      startRaf();
    };

    const findTrackedTouch = (touches: TouchList): Touch | null => {
      if (touchId !== null) {
        for (let i = 0; i < touches.length; i += 1) {
          if (touches[i].identifier === touchId) return touches[i];
        }
      }
      return touches.length > 0 ? touches[0] : null;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (reducedMotion || e.touches.length !== 1) {
        touchActive = false;
        touchBypassed = true;
        return;
      }

      const el = resolveElement(e.target);
      if (isTouchBypassTarget(el) || hasTouchActionNone(el)) {
        touchActive = false;
        touchBypassed = true;
        return;
      }

      const t = e.touches[0];
      touchActive = true;
      touchBypassed = false;
      touchId = t.identifier;
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      lastTouchY = t.clientY;
      lastTouchTime = performance.now();
      touchAxisLock = 'none';
      touchMovedPastTap = false;
      smoothedTouchVel = 0;

      // Arrest any previous inertial glide or programmatic jump so spam-flicks NEVER stack velocity
      if (mode !== 'idle') {
        currentY = window.scrollY;
        targetY = currentY;
        velocity = 0;
        mode = 'idle';
        stopRaf();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (reducedMotion || !touchActive || touchBypassed) return;
      if (e.touches.length !== 1) {
        touchActive = false;
        return;
      }

      const t = findTrackedTouch(e.touches);
      if (!t) return;

      const totalDx = t.clientX - touchStartX;
      const totalDy = t.clientY - touchStartY;

      if (touchAxisLock === 'none') {
        if (Math.hypot(totalDx, totalDy) < TOUCH_TAP_THRESHOLD_PX) {
          return;
        }

        if (Math.abs(totalDx) > Math.abs(totalDy) * TOUCH_HORIZONTAL_LOCK_RATIO) {
          touchAxisLock = 'horizontal';
          return;
        }

        const rawDir = lastTouchY - t.clientY;
        const el = resolveElement(e.target);
        if (hasScrollableAncestor(el, rawDir)) {
          touchBypassed = true;
          touchActive = false;
          return;
        }

        touchAxisLock = 'vertical';
        touchMovedPastTap = true;
        currentY = window.scrollY;
        targetY = currentY;
      }

      if (touchAxisLock !== 'vertical' || e.defaultPrevented) return;

      if (e.cancelable) {
        e.preventDefault();
      }

      const now = performance.now();
      const dtMs = Math.max(now - lastTouchTime, 8);
      const rawDy = lastTouchY - t.clientY;
      const dampedDy = clamp(
        rawDy * TOUCH_DAMP_FACTOR,
        -TOUCH_TICK_CLAMP_PX,
        TOUCH_TICK_CLAMP_PX,
      );

      const instVel = clamp(
        (dampedDy / dtMs) * 1000,
        -MAX_MOBILE_FLICK_VELOCITY,
        MAX_MOBILE_FLICK_VELOCITY,
      );
      smoothedTouchVel =
        smoothedTouchVel === 0
          ? instVel
          : clamp(
              smoothedTouchVel * 0.55 + instVel * 0.45,
              -MAX_MOBILE_FLICK_VELOCITY,
              MAX_MOBILE_FLICK_VELOCITY,
            );

      lastTouchY = t.clientY;
      lastTouchTime = now;

      const remaining = targetY - currentY;
      if (dampedDy !== 0 && remaining !== 0 && Math.sign(dampedDy) !== Math.sign(remaining)) {
        targetY = currentY;
      }

      const nextTarget = clamp(
        targetY + dampedDy,
        currentY - MAX_MOBILE_LEAD_PX,
        currentY + MAX_MOBILE_LEAD_PX,
      );
      targetY = clampScrollY(nextTarget);
      mode = 'touch-drag';
      startRaf();
    };

    const onTouchEnd = () => {
      if (!touchActive) return;

      const shouldGlide =
        !reducedMotion &&
        !touchBypassed &&
        touchAxisLock === 'vertical' &&
        touchMovedPastTap;
      const idleHoldMs = performance.now() - lastTouchTime;

      touchActive = false;
      touchBypassed = false;
      touchId = null;
      touchAxisLock = 'none';
      touchMovedPastTap = false;

      if (!shouldGlide) return;

      velocity =
        idleHoldMs > TOUCH_HOLD_RELEASE_MS
          ? 0
          : clamp(
              smoothedTouchVel,
              -MAX_MOBILE_FLICK_VELOCITY,
              MAX_MOBILE_FLICK_VELOCITY,
            );
      smoothedTouchVel = 0;
      mode = 'touch-glide';
      startRaf();
    };

    const onNativeScroll = () => {
      if (isApplyingScroll) return;
      const actualY = window.scrollY;

      if (rafId === null) {
        currentY = actualY;
        targetY = actualY;
        lastAppliedActualY = actualY;
        velocity = 0;
        mode = 'idle';
        return;
      }

      if (
        Math.abs(actualY - lastAppliedActualY) > EXTERNAL_SCROLL_DRIFT_PX &&
        Math.abs(actualY - currentY) > EXTERNAL_SCROLL_DRIFT_PX
      ) {
        syncToNative();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!SCROLL_KEYS.has(e.key)) return;
      if (isEditableElement(resolveElement(e.target))) return;
      if (mode !== 'idle') {
        syncToNative();
      }
    };

    const onResize = () => {
      const maxScroll = getMaxScrollY();
      currentY = clamp(currentY, 0, maxScroll);
      targetY = clamp(targetY, 0, maxScroll);
      if (rafId === null) {
        currentY = window.scrollY;
        targetY = currentY;
        lastAppliedActualY = currentY;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        syncToNative();
      }
    };

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      syncRootClass();
      if (reducedMotion) {
        syncToNative();
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('scroll', onNativeScroll, { passive: true });
    window.addEventListener('keydown', onKeyDown, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener(CINEMA_SCROLL_EVENT, onCinemaScrollEvent);
    document.addEventListener('visibilitychange', onVisibilityChange);
    mediaQuery.addEventListener('change', onReducedMotionChange);

    return () => {
      stopRaf();
      if (activeCinemaScrollHandler === startProgrammaticGlide) {
        activeCinemaScrollHandler = null;
      }
      rootEl.classList.remove('eira-cinema-scroll');
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('scroll', onNativeScroll);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener(CINEMA_SCROLL_EVENT, onCinemaScrollEvent);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      mediaQuery.removeEventListener('change', onReducedMotionChange);
    };
  }, [enabled]);

  return null;
}
