import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  formatKeyCode,
  loadPcKeybinds,
  PC_KEYBINDS_UPDATED_EVENT,
  resetPcKeybinds,
  savePcKeybinds,
  type PcKeybindAction,
  type PcKeybinds,
} from './pcKeybinds';

export interface PcKeyMountPanelProps {
  /** Show Anchor / Grip binding (E-Sumo) */
  showAnchor?: boolean;
  /** Show P2 Local 1v1 bindings */
  showP2?: boolean;
  /** Show Camera & Pause bindings */
  showCameraPause?: boolean;
  /** Optional callback whenever keybinds change */
  onChange?: (next: PcKeybinds) => void;
}

interface KeyRowDef {
  action: PcKeybindAction;
  label: string;
  accent?: 'orange' | 'amber' | 'sky' | 'slate';
}

export function PcKeyMountPanel({
  showAnchor = false,
  showP2 = false,
  showCameraPause = true,
  onChange,
}: PcKeyMountPanelProps) {
  const [binds, setBinds] = useState<PcKeybinds>(() => loadPcKeybinds());
  const [listening, setListening] = useState<PcKeybindAction | null>(null);

  useEffect(() => {
    const sync = () => setBinds(loadPcKeybinds());
    window.addEventListener(PC_KEYBINDS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PC_KEYBINDS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (!listening) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListening(null);
        return;
      }
      const next: PcKeybinds = { ...binds, [listening]: e.code };
      const saved = savePcKeybinds(next);
      setBinds(saved);
      onChange?.(saved);
      setListening(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [binds, listening, onChange]);

  const p1Rows: KeyRowDef[] = [
    { action: 'forward', label: 'Drive Forward', accent: 'orange' },
    { action: 'backward', label: 'Reverse / Brake', accent: 'orange' },
    { action: 'left', label: 'Steer Left', accent: 'orange' },
    { action: 'right', label: 'Steer Right', accent: 'orange' },
    { action: 'boost', label: 'Boost / Turbo', accent: 'amber' },
    ...(showAnchor ? [{ action: 'anchor' as const, label: 'Anchor / Grip', accent: 'amber' as const }] : []),
    ...(showCameraPause
      ? [
          { action: 'camera' as const, label: 'Switch Camera', accent: 'slate' as const },
          { action: 'pause' as const, label: 'Pause Match', accent: 'slate' as const },
        ]
      : []),
  ];

  const p2Rows: KeyRowDef[] = showP2
    ? [
        { action: 'p2Forward', label: 'P2 Forward', accent: 'sky' },
        { action: 'p2Backward', label: 'P2 Reverse', accent: 'sky' },
        { action: 'p2Left', label: 'P2 Left', accent: 'sky' },
        { action: 'p2Right', label: 'P2 Right', accent: 'sky' },
        { action: 'p2Boost', label: 'P2 Boost / Turbo', accent: 'sky' },
        ...(showAnchor ? [{ action: 'p2Anchor' as const, label: 'P2 Anchor / Grip', accent: 'sky' as const }] : []),
      ]
    : [];

  const renderRow = (row: KeyRowDef) => {
    const isListening = listening === row.action;
    const toneCls = isListening
      ? 'border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse'
      : row.accent === 'orange'
        ? 'border-[#F05A1A]/45 bg-[#F05A1A]/12 text-[#fdba74] hover:border-[#F05A1A]'
        : row.accent === 'amber'
          ? 'border-amber-400/45 bg-amber-500/12 text-amber-200 hover:border-amber-300'
          : row.accent === 'sky'
            ? 'border-sky-400/45 bg-sky-500/12 text-sky-200 hover:border-sky-300'
            : 'border-white/15 bg-white/[0.05] text-slate-200 hover:border-white/30';

    return (
      <div
        key={row.action}
        className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0B1526] px-3 py-1.5"
      >
        <span className="truncate font-mono text-[11.5px] text-slate-300">{row.label}</span>
        <button
          type="button"
          onClick={() => setListening(isListening ? null : row.action)}
          title="Click then press any keyboard key to remap"
          className={`min-w-[84px] shrink-0 cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] font-extrabold tracking-wide transition-colors ${toneCls}`}
        >
          {isListening ? 'Press key…' : formatKeyCode(binds[row.action])}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
          Click any key to mount / remap
        </span>
        <button
          type="button"
          onClick={() => {
            setListening(null);
            const def = resetPcKeybinds();
            setBinds(def);
            onChange?.(def);
          }}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-white/[0.04] px-2 py-1 font-mono text-[10px] font-bold text-slate-300 transition-colors hover:border-white/30 hover:text-white"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      <div className="grid max-h-[42dvh] grid-cols-1 gap-1.5 overflow-y-auto pr-0.5">
        {p1Rows.map(renderRow)}
        {p2Rows.length > 0 && (
          <>
            <div className="mt-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
              Player 2 (Local 1v1)
            </div>
            {p2Rows.map(renderRow)}
          </>
        )}
      </div>

      {listening && (
        <p className="font-mono text-[10.5px] text-amber-300">
          Press any keyboard key to assign, or press <strong>Esc</strong> to cancel.
        </p>
      )}
    </div>
  );
}
