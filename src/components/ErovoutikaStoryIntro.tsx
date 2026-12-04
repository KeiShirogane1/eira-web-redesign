import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { SafeImage } from './SafeImage';

export interface ErovoutikaStoryIntroProps {
  onSkipToLanding: () => void;
}

interface StoryScene {
  index: number;
  code: string;
  eyebrow: string;
  headline: string;
  body: string;
  targetProgress: number;
}

const SCENES: StoryScene[] = [
  {
    index: 0,
    code: '01',
    eyebrow: 'The Spark / 25+ Years',
    headline: 'Before every autonomous machine is a curious builder.',
    body: 'For over 25 years, Erovoutika has engineered robotics and automation ecosystems that turn classroom curiosity into hands-on hardware mastery.',
    targetProgress: 0.06,
  },
  {
    index: 1,
    code: '02',
    eyebrow: 'The Platform / EIRA',
    headline: "Erovoutika built EIRA, the Philippines' first AI Robotics certification platform.",
    body: 'Structured labs connect sensors, microcontrollers, edge AI models, and mechanical actuators into a single verifiable engineering pathway.',
    targetProgress: 0.34,
  },
  {
    index: 2,
    code: '03',
    eyebrow: 'Nationwide Proof',
    headline: '56,000+ learners, 170+ instructors, and 61 school & industry partners.',
    body: 'From university robotics labs to national eROBOLUTION arenas, learners earn industry-backed credentials recognized by CompTIA and PRC.',
    targetProgress: 0.62,
  },
  {
    index: 3,
    code: '04',
    eyebrow: 'Step Into the Lab',
    headline: 'Now it is your turn on the workbench.',
    body: 'Test the live 2-DOF pick-and-place robotic arm, inspect our certification tracks, and start building verifiable robotics skills today.',
    targetProgress: 0.92,
  },
];

const PIPELINE_NODES = [
  { id: 'SENSOR', x: 74, y: 112, threshold: 0.12 },
  { id: 'MCU', x: 198, y: 112, threshold: 0.36 },
  { id: 'AI', x: 322, y: 112, threshold: 0.6 },
  { id: 'ACTUATOR', x: 446, y: 112, threshold: 0.82 },
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function buildGearPath(
  outerR: number,
  innerR: number,
  teeth: number,
): string {
  const step = (Math.PI * 2) / teeth;
  const parts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.2;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.68;
    const a4 = a0 + step * 0.8;

    const p0x = Math.cos(a0) * innerR;
    const p0y = Math.sin(a0) * innerR;
    const p1x = Math.cos(a1) * innerR;
    const p1y = Math.sin(a1) * innerR;
    const p2x = Math.cos(a2) * outerR;
    const p2y = Math.sin(a2) * outerR;
    const p3x = Math.cos(a3) * outerR;
    const p3y = Math.sin(a3) * outerR;
    const p4x = Math.cos(a4) * innerR;
    const p4y = Math.sin(a4) * innerR;

    parts.push(
      `${i === 0 ? 'M' : 'L'} ${p0x.toFixed(2)} ${p0y.toFixed(2)} L ${p1x.toFixed(2)} ${p1y.toFixed(2)} L ${p2x.toFixed(2)} ${p2y.toFixed(2)} L ${p3x.toFixed(2)} ${p3y.toFixed(2)} L ${p4x.toFixed(2)} ${p4y.toFixed(2)}`,
    );
  }
  parts.push('Z');
  return parts.join(' ');
}

export function ErovoutikaStoryIntro({
  onSkipToLanding,
}: ErovoutikaStoryIntroProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  const gearLargePath = useMemo(() => buildGearPath(76, 62, 16), []);
  const gearMidPath = useMemo(() => buildGearPath(50, 39, 12), []);
  const gearSmallPath = useMemo(() => buildGearPath(34, 25, 9), []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onMqChange);

    let rafId = 0;

    const measure = () => {
      rafId = 0;
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const nextP = clamp01(-rect.top / scrollable);
      setProgress((prev) => (Math.abs(prev - nextP) > 0.0012 ? nextP : prev));
    };

    const schedule = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      mq.removeEventListener('change', onMqChange);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const jumpToScene = (targetProgress: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const trackTop = rect.top + window.scrollY;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    window.scrollTo({
      top: trackTop + targetProgress * scrollable,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  const activeSceneIndex =
    progress < 0.25 ? 0 : progress < 0.5 ? 1 : progress < 0.75 ? 2 : 3;

  // Per-scene local progress values (0..1)
  const p1 = clamp01(progress / 0.25);
  const p2 = clamp01((progress - 0.25) / 0.25);
  const p3 = clamp01((progress - 0.5) / 0.25);
  const p4 = clamp01((progress - 0.75) / 0.25);

  const blueprintOffset = (1 - easeOutCubic(clamp01(progress / 0.22))) * 1000;
  const pipelineOffset = (1 - easeOutCubic(p2)) * 1000;

  const photo2Reveal = easeOutCubic(clamp01(p2 * 1.15));
  const photo3Reveal = easeOutCubic(clamp01(p3 * 1.15));
  const apertureReveal = easeOutCubic(clamp01(p4 * 1.25));

  const gear1Deg = progress * 240;
  const gear2Deg = -progress * 320 + 15;
  const gear3Deg = progress * 426;

  return (
    <section
      id="prologue"
      aria-label="Erovoutika interactive story prologue"
      className="relative border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)]"
    >
      {/* Desktop Sticky Scroll-Driven Stage (lg+ and no reduced motion) */}
      {!reducedMotion && (
        <div ref={trackRef} className="relative hidden lg:block lg:min-h-[360vh]">
          <div className="sticky top-0 flex h-[100svh] w-full flex-col justify-between overflow-hidden bg-[var(--sc-canvas)]">
            {/* Top prologue utility header */}
            <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-8 pt-20">
              <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--sc-ink-muted)]">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--sc-accent)]" />
                <span>Erovoutika Prologue</span>
                <span className="text-[var(--sc-hairline-strong)]">/</span>
                <span className="tabular-nums text-[var(--sc-ink-soft)]">
                  {SCENES[activeSceneIndex].code} / 04
                </span>
              </div>
            </div>

            {/* Main 2-column split stage */}
            <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-12 items-center gap-12 px-8 py-6">
              {/* Left Column: Morphing Narrative Copy (5 cols) */}
              <div className="relative col-span-5 min-h-[260px]">
                {SCENES.map((scene, idx) => {
                  const isActive = idx === activeSceneIndex;
                  const yShift =
                    idx < activeSceneIndex ? -20 : idx > activeSceneIndex ? 24 : 0;

                  return (
                    <div
                      key={scene.code}
                      aria-hidden={!isActive}
                      style={{
                        opacity: isActive ? 1 : 0,
                        transform: `translate3d(0, ${yShift}px, 0)`,
                        pointerEvents: isActive ? 'auto' : 'none',
                      }}
                      className="absolute inset-0 flex flex-col justify-center transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    >
                      <p className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--sc-accent)]">
                        {scene.eyebrow}
                      </p>
                      <h2 className="mt-3 font-display text-[clamp(2rem,3.3vw,3rem)] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--sc-ink)]">
                        {scene.headline}
                      </h2>
                      <p className="mt-4 max-w-[30rem] text-base leading-relaxed text-[var(--sc-ink-soft)]">
                        {scene.body}
                      </p>

                      {idx === 3 && (
                        <div className="mt-7">
                          <button
                            type="button"
                            onClick={onSkipToLanding}
                            className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-[10px] bg-[var(--sc-accent)] px-6 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98]"
                          >
                            <span>Enter the EIRA workbench</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Right Column: Interactive SVG & Real Photo Stage (7 cols) */}
              <div className="col-span-7">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[18px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] shadow-[var(--sc-e2)]">
                  {/* Persistent subtle engineering blueprint grid */}
                  <svg
                    viewBox="0 0 560 350"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                    aria-hidden="true"
                  >
                    <defs>
                      <pattern
                        id="prologue-grid"
                        width="35"
                        height="35"
                        patternUnits="userSpaceOnUse"
                      >
                        <path
                          d="M 35 0 L 0 0 0 35"
                          fill="none"
                          stroke="var(--sc-hairline)"
                          strokeWidth="1"
                        />
                      </pattern>
                    </defs>
                    <rect width="560" height="350" fill="url(#prologue-grid)" />
                  </svg>

                  {/* SCENE 1 VISUAL: Interlocking SVG Gears + Live-Drawn Schematic Blueprint */}
                  <div
                    style={{
                      opacity: activeSceneIndex === 0 ? 1 : 0,
                      transform: `scale(${activeSceneIndex === 0 ? 1 : 0.96})`,
                    }}
                    className="pointer-events-none absolute inset-0 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  >
                    <svg viewBox="0 0 560 350" className="h-full w-full" aria-hidden="true">
                      {/* Live-drawn schematic blueprint circuit lines */}
                      <path
                        d="M 36 284 L 116 284 L 154 246 L 230 246 M 330 112 L 418 112 L 456 74 L 524 74 M 418 112 L 462 156 L 524 156 M 36 78 L 138 78 L 172 112"
                        fill="none"
                        stroke="var(--sc-accent)"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pathLength={1000}
                        strokeDasharray={1000}
                        strokeDashoffset={blueprintOffset}
                      />
                      <circle cx="36" cy="284" r="3.5" fill="var(--sc-accent)" />
                      <circle cx="524" cy="74" r="3.5" fill="var(--sc-accent)" />
                      <circle cx="524" cy="156" r="3.5" fill="var(--sc-ink-muted)" />

                      {/* Interlocking 3-gear mechanical train driven directly by scroll progress */}
                      <g transform={`translate(220 186) rotate(${gear1Deg.toFixed(1)})`}>
                        <path
                          d={gearLargePath}
                          fill="var(--sc-raised)"
                          stroke="var(--sc-hairline-strong)"
                          strokeWidth="1.6"
                        />
                        <circle cx="0" cy="0" r="40" fill="var(--sc-surface)" stroke="var(--sc-hairline)" strokeWidth="1.2" />
                        <circle cx="0" cy="0" r="14" fill="var(--sc-raised)" stroke="var(--sc-accent)" strokeWidth="1.75" />
                        <line x1="-34" y1="0" x2="34" y2="0" stroke="var(--sc-hairline-strong)" strokeWidth="1.4" />
                        <line x1="0" y1="-34" x2="0" y2="34" stroke="var(--sc-hairline-strong)" strokeWidth="1.4" />
                      </g>

                      <g transform={`translate(328 134) rotate(${gear2Deg.toFixed(1)})`}>
                        <path
                          d={gearMidPath}
                          fill="var(--sc-raised)"
                          stroke="var(--sc-accent)"
                          strokeWidth="1.6"
                        />
                        <circle cx="0" cy="0" r="24" fill="var(--sc-surface)" stroke="var(--sc-hairline)" strokeWidth="1.2" />
                        <circle cx="0" cy="0" r="9" fill="var(--sc-accent)" />
                      </g>

                      <g transform={`translate(352 222) rotate(${gear3Deg.toFixed(1)})`}>
                        <path
                          d={gearSmallPath}
                          fill="var(--sc-raised)"
                          stroke="var(--sc-hairline-strong)"
                          strokeWidth="1.5"
                        />
                        <circle cx="0" cy="0" r="12" fill="var(--sc-surface)" stroke="var(--sc-hairline)" strokeWidth="1.2" />
                        <circle cx="0" cy="0" r="4.5" fill="var(--sc-ink-soft)" />
                      </g>

                      <text
                        x="36"
                        y="324"
                        fill="var(--sc-ink-muted)"
                        fontSize="10"
                        fontFamily="var(--sc-font-mono)"
                        letterSpacing="0.08em"
                      >
                        SCHEMATIC 01 // DRIVE TRAIN CALIBRATION ({Math.round(p1 * 100)}%)
                      </text>
                    </svg>
                  </div>

                  {/* SCENE 2 VISUAL: Sensor -> MCU -> AI -> Actuator Flow + EIRA Lab Photo Clip-Path Wipe */}
                  <div
                    style={{
                      opacity: activeSceneIndex === 1 ? 1 : 0,
                      transform: `translate3d(0, ${activeSceneIndex === 1 ? 0 : 12}px, 0)`,
                    }}
                    className="pointer-events-none absolute inset-0 flex flex-col justify-between p-5 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  >
                    <svg viewBox="0 0 520 144" className="w-full shrink-0" aria-hidden="true">
                      <line
                        x1="74"
                        y1="112"
                        x2="446"
                        y2="112"
                        stroke="var(--sc-hairline-strong)"
                        strokeWidth="2"
                      />
                      <path
                        d="M 74 112 L 446 112"
                        fill="none"
                        stroke="var(--sc-accent)"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        pathLength={1000}
                        strokeDasharray={1000}
                        strokeDashoffset={pipelineOffset}
                      />
                      {PIPELINE_NODES.map((node) => {
                        const lit = p2 >= node.threshold;
                        return (
                          <g key={node.id} transform={`translate(${node.x} ${node.y})`}>
                            <rect
                              x="-42"
                              y="-58"
                              width="84"
                              height="32"
                              rx="7"
                              fill="var(--sc-raised)"
                              stroke={lit ? 'var(--sc-accent)' : 'var(--sc-hairline-strong)'}
                              strokeWidth="1.4"
                            />
                            <text
                              x="0"
                              y="-38"
                              textAnchor="middle"
                              fill={lit ? 'var(--sc-ink)' : 'var(--sc-ink-muted)'}
                              fontSize="10"
                              fontFamily="var(--sc-font-mono)"
                              fontWeight="500"
                              letterSpacing="0.06em"
                            >
                              {node.id}
                            </text>
                            <line
                              x1="0"
                              y1="-26"
                              x2="0"
                              y2="-7"
                              stroke={lit ? 'var(--sc-accent)' : 'var(--sc-hairline-strong)'}
                              strokeWidth="1.2"
                            />
                            <circle
                              cx="0"
                              cy="0"
                              r="6"
                              fill="var(--sc-surface)"
                              stroke={lit ? 'var(--sc-accent)' : 'var(--sc-hairline-strong)'}
                              strokeWidth="2"
                            />
                            <circle
                              cx="0"
                              cy="0"
                              r="2.4"
                              fill={lit ? 'var(--sc-accent)' : 'var(--sc-ink-muted)'}
                            />
                          </g>
                        );
                      })}
                    </svg>

                    <div
                      style={{
                        clipPath: `inset(${((1 - photo2Reveal) * 100).toFixed(1)}% 0% 0% 0% round 12px)`,
                      }}
                      className="relative mt-2 flex-1 overflow-hidden rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)]"
                    >
                      <SafeImage
                        src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                        alt="EIRA robotics certification hardware showcase"
                        fallbackLabel="EIRA Robotics Lab"
                        className="h-full w-full object-cover object-center"
                      />
                      <div className="absolute bottom-3 left-3 rounded-[8px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/90 px-3 py-1 font-mono text-[11px] text-[var(--sc-ink)] backdrop-blur-sm">
                        EIRA Hardware &amp; AI Certification Lab
                      </div>
                    </div>
                  </div>

                  {/* SCENE 3 VISUAL: Competition Track Photo + CompTIA & PRC Credential Lock */}
                  <div
                    style={{
                      opacity: activeSceneIndex === 2 ? 1 : 0,
                      transform: `translate3d(0, ${activeSceneIndex === 2 ? 0 : 12}px, 0)`,
                    }}
                    className="pointer-events-none absolute inset-0 p-5 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  >
                    <div
                      style={{
                        clipPath: `inset(0% ${((1 - photo3Reveal) * 100).toFixed(1)}% 0% 0% round 14px)`,
                      }}
                      className="relative h-full w-full overflow-hidden rounded-[14px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)]"
                    >
                      <SafeImage
                        src="https://eira.erovoutika.ph/hero/competition-track.jpg"
                        alt="EIRA autonomous line-following robotics competition arena"
                        fallbackLabel="eROBOLUTION Competition Track"
                        className="h-full w-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[var(--sc-canvas)]/92 via-[var(--sc-canvas)]/28 to-transparent" />

                      {/* CompTIA & PRC credential badge locking cleanly into place */}
                      <div
                        style={{
                          opacity: photo3Reveal,
                          transform: `translate3d(0, ${((1 - photo3Reveal) * 20).toFixed(1)}px, 0)`,
                        }}
                        className="absolute inset-x-4 bottom-4 flex flex-wrap items-end justify-between gap-3"
                      >
                        <div className="rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)]/95 px-4 py-3 backdrop-blur-sm">
                          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--sc-accent)]">
                            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                            <span>Verified Accreditation</span>
                          </div>
                          <p className="mt-1 font-display text-sm font-medium text-[var(--sc-ink)]">
                            CompTIA Authorized Partner · PRC ECE-2022-014
                          </p>
                        </div>

                        <div className="flex items-center gap-4 rounded-[12px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)]/92 px-4 py-2.5 font-mono text-xs tabular-nums backdrop-blur-sm">
                          <div>
                            <div className="text-[var(--sc-ink)] font-medium">56,000+</div>
                            <div className="text-[10px] text-[var(--sc-ink-muted)]">Learners</div>
                          </div>
                          <div className="h-6 w-px bg-[var(--sc-hairline)]" />
                          <div>
                            <div className="text-[var(--sc-ink)] font-medium">170+</div>
                            <div className="text-[10px] text-[var(--sc-ink-muted)]">Instructors</div>
                          </div>
                          <div className="h-6 w-px bg-[var(--sc-hairline)]" />
                          <div>
                            <div className="text-[var(--sc-ink)] font-medium">61</div>
                            <div className="text-[10px] text-[var(--sc-ink-muted)]">Partners</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SCENE 4 VISUAL: Geometric Aperture Opening Toward Hero Workbench */}
                  <div
                    style={{
                      opacity: activeSceneIndex === 3 ? 1 : 0,
                    }}
                    className="absolute inset-0 flex items-center justify-center p-6 transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  >
                    <div
                      style={{
                        clipPath: `inset(${((1 - apertureReveal) * 24).toFixed(1)}% ${((1 - apertureReveal) * 20).toFixed(1)}% round 16px)`,
                      }}
                      className="relative flex h-full w-full flex-col items-center justify-center rounded-[16px] border border-[var(--sc-accent)]/60 bg-[var(--sc-canvas)] p-8 text-center"
                    >
                      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--sc-accent)] bg-[var(--sc-surface)] text-[var(--sc-accent)]">
                        <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                      </div>
                      <p className="mt-4 font-mono text-xs uppercase tracking-[0.12em] text-[var(--sc-accent)]">
                        Workbench Calibrated · Rig Ready
                      </p>
                      <h3 className="mt-2 max-w-md font-display text-2xl font-medium text-[var(--sc-ink)]">
                        Take control of the 2-DOF pick-and-place robotic arm
                      </h3>
                      <p className="mt-2 max-w-sm text-sm text-[var(--sc-ink-soft)]">
                        Continue scrolling or jump straight to the interactive hardware bench below.
                      </p>
                      <button
                        type="button"
                        onClick={onSkipToLanding}
                        className="mt-6 inline-flex h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-5 font-mono text-xs font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)]"
                      >
                        <span>Enter the EIRA workbench</span>
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom-left scene progress indicator & clickable scene dots */}
            <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-8 pb-8">
              <div className="flex items-center gap-4">
                <span className="font-mono text-xs font-medium tabular-nums text-[var(--sc-ink)]">
                  {SCENES[activeSceneIndex].code} / 04
                </span>
                <div className="flex items-center gap-2" role="tablist" aria-label="Prologue scenes">
                  {SCENES.map((scene, idx) => {
                    const isCurrent = idx === activeSceneIndex;
                    return (
                      <button
                        key={scene.code}
                        type="button"
                        role="tab"
                        aria-selected={isCurrent}
                        aria-label={`Jump to scene ${scene.code}: ${scene.eyebrow}`}
                        onClick={() => jumpToScene(scene.targetProgress)}
                        className="group flex cursor-pointer items-center gap-1.5 rounded-full py-1"
                      >
                        <span
                          className="block h-1.5 rounded-full transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                          style={{
                            width: isCurrent ? '28px' : '8px',
                            backgroundColor: isCurrent
                              ? 'var(--sc-accent)'
                              : idx < activeSceneIndex
                                ? 'var(--sc-ink-soft)'
                                : 'var(--sc-hairline-strong)',
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <span className="font-mono text-[11px] tracking-[0.06em] text-[var(--sc-ink-muted)]">
                Scroll to advance prologue
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Mobile (< 1024px) & prefers-reduced-motion: Clean vertical 4-scene editorial flow */}
      <div className={reducedMotion ? 'block' : 'block lg:hidden'}>
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sc-hairline)] pb-4">
            <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--sc-ink-muted)]">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--sc-accent)]" />
              <span>Erovoutika Prologue · 01 to 04</span>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
            {/* Scene 1 Card */}
            <article className="flex flex-col justify-between rounded-[16px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--sc-accent)]">
                  01 / {SCENES[0].eyebrow}
                </p>
                <h2 className="mt-2 font-display text-xl font-medium leading-snug text-[var(--sc-ink)]">
                  {SCENES[0].headline}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                  {SCENES[0].body}
                </p>
              </div>
              <svg viewBox="0 0 360 150" className="mt-5 w-full rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]" aria-hidden="true">
                <path
                  d="M 24 120 L 90 120 L 118 92 L 260 92 L 292 60 L 336 60"
                  fill="none"
                  stroke="var(--sc-accent)"
                  strokeWidth="1.5"
                />
                <g transform="translate(148 76) scale(0.55)">
                  <path d={gearLargePath} fill="var(--sc-raised)" stroke="var(--sc-hairline-strong)" strokeWidth="2.5" />
                  <circle cx="0" cy="0" r="18" fill="var(--sc-surface)" stroke="var(--sc-accent)" strokeWidth="2.5" />
                </g>
                <g transform="translate(212 56) scale(0.55)">
                  <path d={gearMidPath} fill="var(--sc-raised)" stroke="var(--sc-accent)" strokeWidth="2.5" />
                  <circle cx="0" cy="0" r="12" fill="var(--sc-accent)" />
                </g>
              </svg>
            </article>

            {/* Scene 2 Card */}
            <article className="flex flex-col justify-between rounded-[16px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--sc-accent)]">
                  02 / {SCENES[1].eyebrow}
                </p>
                <h2 className="mt-2 font-display text-xl font-medium leading-snug text-[var(--sc-ink)]">
                  {SCENES[1].headline}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                  {SCENES[1].body}
                </p>
              </div>
              <div className="mt-5 overflow-hidden rounded-[10px] border border-[var(--sc-hairline)]">
                <SafeImage
                  src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                  alt="EIRA robotics certification hardware showcase"
                  fallbackLabel="EIRA Robotics Lab"
                  className="aspect-[16/9] w-full object-cover"
                />
              </div>
            </article>

            {/* Scene 3 Card */}
            <article className="flex flex-col justify-between rounded-[16px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--sc-accent)]">
                  03 / {SCENES[2].eyebrow}
                </p>
                <h2 className="mt-2 font-display text-xl font-medium leading-snug text-[var(--sc-ink)]">
                  {SCENES[2].headline}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                  {SCENES[2].body}
                </p>
              </div>
              <div className="mt-5 space-y-3">
                <div className="overflow-hidden rounded-[10px] border border-[var(--sc-hairline)]">
                  <SafeImage
                    src="https://eira.erovoutika.ph/hero/competition-track.jpg"
                    alt="EIRA autonomous line-following robotics competition arena"
                    fallbackLabel="eROBOLUTION Competition Track"
                    className="aspect-[16/9] w-full object-cover"
                  />
                </div>
                <div className="flex items-center gap-2 rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] px-3 py-2 font-mono text-[11px] text-[var(--sc-ink-soft)]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--sc-accent)]" aria-hidden="true" />
                  <span>CompTIA Authorized Partner · PRC ECE-2022-014</span>
                </div>
              </div>
            </article>

            {/* Scene 4 Card */}
            <article className="flex flex-col justify-between rounded-[16px] border border-[var(--sc-accent)]/50 bg-[var(--sc-surface)] p-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--sc-accent)]">
                  04 / {SCENES[3].eyebrow}
                </p>
                <h2 className="mt-2 font-display text-xl font-medium leading-snug text-[var(--sc-ink)]">
                  {SCENES[3].headline}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                  {SCENES[3].body}
                </p>
              </div>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={onSkipToLanding}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-[var(--sc-accent)] px-5 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98]"
                >
                  <span>Enter the EIRA workbench</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
