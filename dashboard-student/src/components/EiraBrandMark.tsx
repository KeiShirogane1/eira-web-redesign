export function EiraLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1.5"
          y="1.5"
          width="29"
          height="29"
          rx="7"
          fill="var(--eira-ink)"
          className="dark:fill-[#172644]"
        />
        <path
          d="M8.5 11.2H18.8M8.5 16H16.4M8.5 20.8H19.4"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="22.8" cy="11.2" r="2.2" fill="var(--eira-accent)" />
        <path
          d="M21.2 16.2L24.4 20.8"
          stroke="var(--eira-accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[15px] font-semibold tracking-tight text-[var(--eira-ink)]">
            EIRA
          </span>
          <span className="mt-0.5 text-[11px] text-[var(--eira-ink-muted)]">
            Student Portal
          </span>
        </span>
      )}
    </span>
  );
}

/**
 * Geometric schematic header strip for catalog cards — eliminates "Image coming soon"
 * placeholders and external hotlink latency while giving each discipline a distinct visual signature.
 */
export function TrackSchematic({
  label,
  variant = 'robotics',
}: {
  label: string;
  variant?: 'robotics' | 'ai' | 'electronics' | 'automation' | 'web' | 'review' | 'bio' | 'chem' | 'math' | 'physics';
}) {
  const accentMap: Record<string, string> = {
    robotics: 'var(--eira-accent)',
    ai: 'var(--eira-blue)',
    electronics: '#0f766e',
    automation: '#b45309',
    web: '#4f46e5',
    review: '#0369a1',
    bio: '#15803d',
    chem: '#7c3aed',
    math: '#1d4ed8',
    physics: '#c2410c',
  };
  const stroke = accentMap[variant] ?? 'var(--eira-blue)';

  return (
    <div className="relative h-24 w-full overflow-hidden border-b border-[var(--eira-hairline)] bg-[var(--eira-raised)]/65">
      <svg
        viewBox="0 0 320 96"
        className="h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <pattern id={`grid-${variant}`} width="20" height="20" patternUnits="userSpaceOnUse">
            <path
              d="M 20 0 L 0 0 0 20"
              fill="none"
              stroke="var(--eira-hairline)"
              strokeWidth="0.75"
            />
          </pattern>
        </defs>
        <rect width="320" height="96" fill={`url(#grid-${variant})`} />
        <path
          d="M 24 72 L 88 72 L 108 48 L 196 48 L 216 26 L 296 26"
          fill="none"
          stroke={stroke}
          strokeWidth="1.6"
          strokeOpacity="0.65"
        />
        <circle cx="88" cy="72" r="3" fill={stroke} />
        <circle cx="196" cy="48" r="3.5" fill={stroke} />
        <circle cx="296" cy="26" r="3" fill={stroke} />
        <circle
          cx="256"
          cy="66"
          r="20"
          fill="none"
          stroke={stroke}
          strokeWidth="1.2"
          strokeDasharray="3 4"
          strokeOpacity="0.45"
        />
        <circle cx="256" cy="66" r="8" fill="none" stroke={stroke} strokeWidth="1.4" strokeOpacity="0.7" />
      </svg>
      <span className="absolute bottom-2.5 left-3.5 rounded border border-[var(--eira-hairline)] bg-[var(--eira-surface)]/92 px-2 py-0.5 text-[11px] font-medium text-[var(--eira-ink-soft)]">
        {label}
      </span>
    </div>
  );
}
