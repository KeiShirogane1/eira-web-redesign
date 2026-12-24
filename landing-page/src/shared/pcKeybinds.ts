export interface PcKeybinds {
  forward: string;
  backward: string;
  left: string;
  right: string;
  boost: string;
  anchor: string;
  camera: string;
  pause: string;
  p2Forward: string;
  p2Backward: string;
  p2Left: string;
  p2Right: string;
  p2Boost: string;
  p2Anchor: string;
}

export type PcKeybindAction = keyof PcKeybinds;

export const DEFAULT_PC_KEYBINDS: PcKeybinds = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  boost: 'ShiftLeft',
  anchor: 'Space',
  camera: 'KeyC',
  pause: 'KeyP',
  p2Forward: 'ArrowUp',
  p2Backward: 'ArrowDown',
  p2Left: 'ArrowLeft',
  p2Right: 'ArrowRight',
  p2Boost: 'Enter',
  p2Anchor: 'ShiftRight',
};

export const PC_KEYBINDS_STORAGE_KEY = 'eira_pc_keybinds_v1';
export const PC_KEYBINDS_UPDATED_EVENT = 'eira-pc-keybinds-updated';

export function loadPcKeybinds(): PcKeybinds {
  if (typeof window === 'undefined') return { ...DEFAULT_PC_KEYBINDS };
  try {
    const raw = window.localStorage.getItem(PC_KEYBINDS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PC_KEYBINDS };
    const parsed = JSON.parse(raw) as Partial<Record<PcKeybindAction, unknown>>;
    const out: PcKeybinds = { ...DEFAULT_PC_KEYBINDS };
    for (const key of Object.keys(DEFAULT_PC_KEYBINDS) as PcKeybindAction[]) {
      const val = parsed?.[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        out[key] = val.trim();
      }
    }
    return out;
  } catch {
    return { ...DEFAULT_PC_KEYBINDS };
  }
}

export function savePcKeybinds(next: PcKeybinds): PcKeybinds {
  const sanitized: PcKeybinds = { ...DEFAULT_PC_KEYBINDS, ...next };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PC_KEYBINDS_STORAGE_KEY, JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent(PC_KEYBINDS_UPDATED_EVENT, { detail: sanitized }));
    } catch {
      // ignore storage errors
    }
  }
  return sanitized;
}

export function resetPcKeybinds(): PcKeybinds {
  return savePcKeybinds({ ...DEFAULT_PC_KEYBINDS });
}

export function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  switch (code) {
    case 'Space':
      return 'Space';
    case 'ShiftLeft':
      return 'L-Shift';
    case 'ShiftRight':
      return 'R-Shift';
    case 'ControlLeft':
      return 'L-Ctrl';
    case 'ControlRight':
      return 'R-Ctrl';
    case 'AltLeft':
      return 'L-Alt';
    case 'AltRight':
      return 'R-Alt';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'Enter':
      return 'Enter';
    case 'Slash':
      return '/';
    case 'Period':
      return '.';
    case 'Comma':
      return ',';
    case 'Semicolon':
      return ';';
    case 'Quote':
      return "'";
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Tab':
      return 'Tab';
    case 'Backspace':
      return 'Bksp';
    default:
      return code;
  }
}
