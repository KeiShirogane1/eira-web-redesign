import { useEffect, useState } from 'react';
import {
  Bot,
  Camera,
  FlipHorizontal2,
  Gamepad2,
  Gauge,
  Keyboard,
  LogOut,
  Maximize2,
  Minimize2,
  Monitor,
  Palette,
  Play,
  QrCode,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Tag,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ColorWheelPicker } from '../soccer-arena/ColorWheelPicker';

const QUICK_COLOR_SWATCHES = [
  '#F05A1A',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#EC4899',
  '#F8FAFC',
  '#1E293B',
] as const;

type SettingsTabId = 'display' | 'robot' | 'controls';

export interface GameSettingsMenuModalProps {
  open: boolean;
  isPaused?: boolean;
  gameTitle?: string;
  modeLabel?: string;
  onChangeMode?: () => void;
  cpuDifficulty?: 'easy' | 'medium' | 'hard';
  onChangeCpuDifficulty?: (d: 'easy' | 'medium' | 'hard') => void;
  flippedOverhead?: boolean;
  onToggleFlip?: () => void;
  speedLevel?: number;
  onChangeSpeedLevel?: (lvl: number) => void;
  graphicsQuality?: 'high' | 'fast';
  onToggleGraphicsQuality?: () => void;
  cameraLabel: string;
  soundOn: boolean;
  isFullscreen: boolean;
  showPhoneQr?: boolean;
  showCarColor?: boolean;
  showRestart?: boolean;
  restartLabel?: string;
  teamName?: string;
  teamNameLabel?: string;
  onTeamNameChange?: (nextName: string) => void;
  bodyColorHex?: string;
  armColorHex?: string;
  onBodyColorChange?: (hex: string) => void;
  onArmColorChange?: (hex: string) => void;
  onResume: () => void;
  onControllers: () => void;
  onCycleCamera: () => void;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
  onPhoneQr?: () => void;
  onCarColor?: () => void;
  onRestart?: () => void;
  onExit: () => void;
}

const rowBtn =
  'flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.10] bg-[#070e1c] px-3.5 py-2.5 text-left text-xs font-semibold text-slate-100 transition-colors hover:border-white/25 hover:bg-[#101b31] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]';

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  id: 'easy' | 'medium' | 'hard';
  label: string;
}> = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Med' },
  { id: 'hard', label: 'Hard' },
];

export function GameSettingsMenuModal({
  open,
  isPaused = false,
  gameTitle,
  modeLabel,
  onChangeMode,
  cpuDifficulty,
  onChangeCpuDifficulty,
  flippedOverhead,
  onToggleFlip,
  speedLevel,
  onChangeSpeedLevel,
  graphicsQuality,
  onToggleGraphicsQuality,
  cameraLabel,
  soundOn,
  isFullscreen,
  showPhoneQr = false,
  showCarColor = false,
  showRestart = false,
  restartLabel,
  teamName,
  teamNameLabel = 'Team / Player Name',
  onTeamNameChange,
  bodyColorHex,
  armColorHex,
  onBodyColorChange,
  onArmColorChange,
  onResume,
  onControllers,
  onCycleCamera,
  onToggleSound,
  onToggleFullscreen,
  onPhoneQr,
  onCarColor,
  onRestart,
  onExit,
}: GameSettingsMenuModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('display');
  const [colorPart, setColorPart] = useState<'body' | 'arm'>('body');
  const [wheelOpen, setWheelOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!open) {
      setWheelOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onResume();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onResume]);

  if (!open) return null;

  const hasArmControl = Boolean(onArmColorChange && armColorHex);
  const activeHex =
    colorPart === 'arm' && hasArmControl
      ? armColorHex || '#F8FAFC'
      : bodyColorHex || '#F05A1A';
  const applyColor = (hex: string) => {
    if (colorPart === 'arm' && onArmColorChange) {
      onArmColorChange(hex);
    } else if (onBodyColorChange) {
      onBodyColorChange(hex);
    }
  };

  const hasPhoneQr = Boolean(showPhoneQr && onPhoneQr);
  const hasCarColorFallback = Boolean(showCarColor && onCarColor && !onBodyColorChange);
  const hasRestart = Boolean(showRestart && onRestart);

  const tabs: ReadonlyArray<{ id: SettingsTabId; label: string }> = [
    { id: 'display', label: 'Match & Display' },
    { id: 'robot', label: 'Robot & Team' },
    { id: 'controls', label: 'Controls' },
  ];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#020612]/88 p-3"
      onClick={onResume}
      role="dialog"
      aria-modal="true"
      aria-label={gameTitle ? `${gameTitle} Options` : 'Game Options'}
    >
      <div
        className="relative flex max-h-[90dvh] w-full max-w-[460px] flex-col gap-3 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0b1324] p-4 shadow-[0_28px_64px_-20px_rgba(0,0,0,0.92)] sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <span
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#F05A1A]"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.10] bg-white/[0.04] text-[#F05A1A]">
              <Settings className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-['Space_Grotesk'] text-base font-bold leading-tight text-white">
                  {gameTitle ? `${gameTitle} Options` : 'Game Options'}
                </h2>
                {isPaused && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                    <span>Paused</span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onResume}
            aria-label="Close Game Options"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Persistent Primary Resume CTA */}
        <button
          type="button"
          onClick={onResume}
          className="inline-flex min-h-[44px] w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#F05A1A] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#d94e12] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1324]"
        >
          <Play className="h-4 w-4 shrink-0 fill-current" aria-hidden="true" />
          <span>Resume Match</span>
        </button>

        {/* 3-Tab Segmented Navigation */}
        <div
          role="tablist"
          aria-label="Options categories"
          className="grid shrink-0 grid-cols-3 gap-1 rounded-xl border border-white/[0.10] bg-[#060c18] p-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] cursor-pointer rounded-lg px-2 py-1.5 font-mono text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A] ${
                  active
                    ? 'bg-[#F05A1A] text-white shadow-sm'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Body (scrolls cleanly on short mobile viewports) */}
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5">
          {activeTab === 'display' && (
            <>
              {onChangeMode && (
                <button type="button" onClick={onChangeMode} className={rowBtn}>
                  <span className="inline-flex items-center gap-2.5">
                    <Swords className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                    <span>Match Mode</span>
                  </span>
                  <span className="rounded-md border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 font-mono text-[11px] font-bold text-slate-200">
                    {modeLabel || 'Switch'}
                  </span>
                </button>
              )}

              {cpuDifficulty && onChangeCpuDifficulty && (
                <div className="flex flex-col gap-2 rounded-xl border border-white/[0.10] bg-[#070e1c] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                      <Bot className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
                      <span>CPU Difficulty</span>
                    </span>
                    <span className="font-mono text-[10.5px] font-bold uppercase text-slate-400">
                      {cpuDifficulty}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#040914] p-1">
                    {DIFFICULTY_OPTIONS.map((opt) => {
                      const active = cpuDifficulty === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onChangeCpuDifficulty(opt.id)}
                          className={`min-h-[34px] cursor-pointer rounded-md font-mono text-[11px] font-bold uppercase transition-colors ${
                            active
                              ? 'bg-[#F05A1A] text-white'
                              : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {typeof speedLevel === 'number' && onChangeSpeedLevel && (
                <div className="flex flex-col gap-2 rounded-xl border border-white/[0.10] bg-[#070e1c] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                      <Gauge className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                      <span>Drive Speed</span>
                    </span>
                    <span className="rounded-md border border-[#F05A1A]/35 bg-[#F05A1A]/12 px-2 py-0.5 font-mono text-[11px] font-bold text-[#fdba74] tabular-nums">
                      Lv {speedLevel}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={9}
                    step={1}
                    value={speedLevel}
                    aria-label="Drive speed level"
                    onChange={(e) => onChangeSpeedLevel(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer accent-[#F05A1A]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button type="button" onClick={onCycleCamera} className={rowBtn}>
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <Camera className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                    <span className="truncate">Camera</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-bold text-sky-300">
                    {cameraLabel}
                  </span>
                </button>

                {onToggleFlip && (
                  <button type="button" onClick={onToggleFlip} className={rowBtn}>
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <FlipHorizontal2
                        className={`h-4 w-4 shrink-0 ${
                          flippedOverhead ? 'text-[#F05A1A]' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">Flip Arena</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        flippedOverhead
                          ? 'bg-[#F05A1A]/20 text-[#fdba74]'
                          : 'bg-white/[0.06] text-slate-400'
                      }`}
                    >
                      {flippedOverhead ? 'On' : 'Off'}
                    </span>
                  </button>
                )}

                <button type="button" onClick={onToggleSound} className={rowBtn}>
                  <span className="inline-flex min-w-0 items-center gap-2">
                    {soundOn ? (
                      <Volume2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <VolumeX className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    )}
                    <span className="truncate">Sound &amp; Voice</span>
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      soundOn
                        ? 'bg-emerald-500/18 text-emerald-300'
                        : 'bg-white/[0.06] text-slate-400'
                    }`}
                  >
                    {soundOn ? 'On' : 'Muted'}
                  </span>
                </button>

                <button type="button" onClick={onToggleFullscreen} className={rowBtn}>
                  <span className="inline-flex min-w-0 items-center gap-2">
                    {isFullscreen ? (
                      <Minimize2 className="h-4 w-4 shrink-0 text-slate-200" aria-hidden="true" />
                    ) : (
                      <Maximize2 className="h-4 w-4 shrink-0 text-slate-200" aria-hidden="true" />
                    )}
                    <span className="truncate">Fullscreen</span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-bold uppercase text-slate-400">
                    {isFullscreen ? 'Exit' : 'Enter'}
                  </span>
                </button>

                {graphicsQuality && onToggleGraphicsQuality && (
                  <button
                    type="button"
                    onClick={onToggleGraphicsQuality}
                    className={`${rowBtn} sm:col-span-2`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      {graphicsQuality === 'high' ? (
                        <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      ) : (
                        <Monitor className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                      )}
                      <span className="truncate">Graphics Quality</span>
                    </span>
                    <span className="shrink-0 rounded-md border border-white/[0.12] bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-200">
                      {graphicsQuality === 'high' ? 'High' : 'Fast'}
                    </span>
                  </button>
                )}
              </div>
            </>
          )}

          {activeTab === 'robot' && (
            <div className="flex flex-col gap-3 rounded-xl border border-white/[0.10] bg-[#070e1c] p-3.5">
              {onTeamNameChange && (
                <label className="flex flex-col gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Tag className="h-3.5 w-3.5 text-[#F05A1A]" aria-hidden="true" />
                    {teamNameLabel}
                  </span>
                  <input
                    type="text"
                    maxLength={14}
                    value={teamName ?? ''}
                    onChange={(e) => onTeamNameChange(e.target.value)}
                    placeholder="Enter team name..."
                    className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#0b1324] px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wide text-white outline-none transition-colors placeholder:normal-case placeholder:text-slate-500 focus:border-[#F05A1A]"
                  />
                </label>
              )}

              {onBodyColorChange ? (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <Palette className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                      Robot Paint
                    </span>
                    <button
                      type="button"
                      onClick={() => setWheelOpen((v) => !v)}
                      className="cursor-pointer rounded-md border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] font-bold text-slate-200 transition-colors hover:border-[#F05A1A]/60 hover:bg-white/[0.08] hover:text-white"
                    >
                      {wheelOpen ? 'Hide Wheel' : 'Custom Wheel'}
                    </button>
                  </div>

                  {hasArmControl && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#040914] p-1 font-mono text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => setColorPart('body')}
                        className={`inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-md font-bold uppercase transition-colors ${
                          colorPart === 'body'
                            ? 'bg-[#F05A1A] text-white'
                            : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/70"
                          style={{ backgroundColor: bodyColorHex || '#F05A1A' }}
                        />
                        Body
                      </button>
                      <button
                        type="button"
                        onClick={() => setColorPart('arm')}
                        className={`inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-md font-bold uppercase transition-colors ${
                          colorPart === 'arm'
                            ? 'bg-[#F05A1A] text-white'
                            : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/70"
                          style={{ backgroundColor: armColorHex || '#F8FAFC' }}
                        />
                        Front Arm
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-8 gap-1.5">
                    {QUICK_COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => applyColor(hex)}
                        aria-label={`Select ${colorPart} color ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`h-8 w-full cursor-pointer rounded-lg border-2 transition-transform active:scale-90 ${
                          activeHex.toUpperCase() === hex.toUpperCase()
                            ? 'scale-105 border-white shadow-[0_0_8px_rgba(255,255,255,0.55)]'
                            : 'border-white/20'
                        }`}
                      />
                    ))}
                  </div>

                  {wheelOpen && (
                    <div className="mt-1 flex justify-center rounded-xl border border-white/10 bg-[#040914] p-2.5">
                      <ColorWheelPicker value={activeHex} onChange={applyColor} size={136} />
                    </div>
                  )}
                </div>
              ) : hasCarColorFallback ? (
                <button type="button" onClick={onCarColor} className={rowBtn}>
                  <span className="inline-flex items-center gap-2.5">
                    <Palette className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                    <span>Customize Robot Color</span>
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase text-slate-400">
                    Open
                  </span>
                </button>
              ) : !onTeamNameChange ? (
                <p className="py-2 text-center font-mono text-xs text-slate-400">
                  Robot customization is managed in the match lobby.
                </p>
              ) : null}
            </div>
          )}

          {activeTab === 'controls' && (
            <div className="flex flex-col gap-2.5">
              <button type="button" onClick={onControllers} className={rowBtn}>
                <span className="inline-flex items-center gap-2.5">
                  <Gamepad2 className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                  <span>Keyboard &amp; Touch Controls</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-200">
                  <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                  <span>Configure</span>
                </span>
              </button>

              {hasPhoneQr && (
                <button type="button" onClick={onPhoneQr} className={rowBtn}>
                  <span className="inline-flex items-center gap-2.5">
                    <QrCode className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
                    <span>Pair Phone Controller (QR)</span>
                  </span>
                  <span className="rounded-md border border-white/[0.12] bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-200">
                    Open QR
                  </span>
                </button>
              )}

              <div className="rounded-xl border border-white/[0.08] bg-[#070e1c] p-3">
                <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Keyboard className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                  <span>Quick Reference</span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[11px] text-slate-300">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Drive</span>
                    <span className="font-bold text-white">WASD / Arrows</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Boost</span>
                    <span className="font-bold text-amber-300">Shift / Space</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Pause</span>
                    <span className="font-bold text-white">P</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Menu</span>
                    <span className="font-bold text-white">Esc</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Persistent Footer Row: Restart & Exit */}
        <div
          className={`grid shrink-0 gap-2 border-t border-white/[0.08] pt-3 ${
            hasRestart ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {hasRestart && (
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-white/25 hover:bg-white/[0.09] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
            >
              <RotateCcw className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span className="truncate">{restartLabel || 'Restart Match'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/12 px-3.5 py-2 text-xs font-semibold text-rose-200 transition-colors hover:border-rose-400/65 hover:bg-rose-500/20 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <LogOut className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span className="truncate">Exit to Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
