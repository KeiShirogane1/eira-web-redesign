import { useEffect } from 'react';
import {
  Camera,
  Gamepad2,
  LogOut,
  Maximize2,
  Minimize2,
  Palette,
  Play,
  QrCode,
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

export interface GameSettingsMenuModalProps {
  open: boolean;
  isPaused?: boolean;
  cameraLabel: string;
  soundOn: boolean;
  isFullscreen: boolean;
  showPhoneQr?: boolean;
  showCarColor?: boolean;
  showRestart?: boolean;
  restartLabel?: string;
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

const tileBtn =
  'inline-flex min-h-[44px] cursor-pointer items-center justify-start gap-2.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3.5 py-2.5 text-left text-xs font-semibold text-slate-100 transition-colors hover:border-white/25 hover:bg-white/[0.08] active:scale-[0.99]';

export function GameSettingsMenuModal({
  open,
  isPaused = false,
  cameraLabel,
  soundOn,
  isFullscreen,
  showPhoneQr = false,
  showCarColor = false,
  showRestart = false,
  restartLabel,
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
  useEffect(() => {
    if (!open) return;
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

  const hasPhoneQr = Boolean(showPhoneQr && onPhoneQr);
  const hasCarColor = Boolean(showCarColor && onCarColor);
  const hasRestart = Boolean(showRestart && onRestart);
  const totalGridItems = 5 + (hasPhoneQr ? 1 : 0) + (hasCarColor ? 1 : 0) + (hasRestart ? 1 : 0);
  const exitFullWidth = totalGridItems % 2 === 1;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#020612]/80 p-3"
      onClick={onResume}
      role="dialog"
      aria-modal="true"
      aria-label="Game Menu"
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0b1324] p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Settings className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
            <h2 className="font-['Space_Grotesk'] text-base font-bold text-white">Game Menu</h2>
            {isPaused && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                <span>Game Paused</span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onResume}
            aria-label="Close Game Menu"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onResume}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#F05A1A] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#d94e12] active:scale-[0.99]"
        >
          <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Resume</span>
        </button>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button type="button" onClick={onControllers} className={tileBtn}>
            <Gamepad2 className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
            <span className="truncate">Controllers</span>
          </button>

          <button type="button" onClick={onCycleCamera} className={tileBtn}>
            <Camera className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
            <span className="truncate">Camera: {cameraLabel}</span>
          </button>

          <button type="button" onClick={onToggleSound} className={tileBtn}>
            {soundOn ? (
              <Volume2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            )}
            <span className="truncate">Sound: {soundOn ? 'On' : 'Off'}</span>
          </button>

          <button type="button" onClick={onToggleFullscreen} className={tileBtn}>
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4 shrink-0 text-slate-200" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4 shrink-0 text-slate-200" aria-hidden="true" />
            )}
            <span className="truncate">{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>

          {hasPhoneQr && (
            <button type="button" onClick={onPhoneQr} className={tileBtn}>
              <QrCode className="h-4 w-4 shrink-0 text-[#F05A1A]" aria-hidden="true" />
              <span className="truncate">Phone QR</span>
            </button>
          )}

          {hasCarColor && (
            <button type="button" onClick={onCarColor} className={tileBtn}>
              <Palette className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
              <span className="truncate">Car Color</span>
            </button>
          )}

          {hasRestart && (
            <button type="button" onClick={onRestart} className={tileBtn}>
              <RotateCcw className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span className="truncate">{restartLabel || 'Restart Match'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/12 px-3.5 py-2.5 text-xs font-semibold text-rose-200 transition-colors hover:border-rose-400/60 hover:bg-rose-500/20 active:scale-[0.99] ${
              exitFullWidth ? 'justify-start sm:col-span-2 sm:justify-center' : 'justify-start'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span className="truncate">Exit to Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
