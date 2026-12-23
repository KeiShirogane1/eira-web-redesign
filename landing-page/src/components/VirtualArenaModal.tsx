import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, X } from 'lucide-react';
import { IS_SOCCER_ONLY } from '../shared/buildConfig';

interface VirtualArenaModalProps {
  open: boolean;
  onClose: () => void;
}

const CARD_SPRING = { type: 'spring' as const, stiffness: 360, damping: 30 };

export function VirtualArenaModal({ open, onClose }: VirtualArenaModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  const base = import.meta.env.BASE_URL;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="virtual-arena-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Virtual Games"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          onClick={onClose}
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#020408]/90 p-4 backdrop-blur-md sm:p-6"
        >
          <motion.div
            key="virtual-arena-dialog"
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`relative my-auto w-full rounded-2xl border border-white/[0.12] bg-[#040914] p-4 shadow-[0_32px_96px_rgba(0,0,0,0.85)] sm:p-6 ${
              IS_SOCCER_ONLY ? 'max-w-[440px]' : 'max-w-[940px]'
            }`}
          >
            {/* Header */}
            <div className="mb-4 flex items-start justify-between gap-4 border-b border-white/[0.08] pb-3.5 sm:mb-5">
              <div>
                <div className="inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#F05A1A]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#F05A1A]" />
                  <span>Erovoutika Virtual Games</span>
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-[28px]">
                  {IS_SOCCER_ONLY ? 'Featured Virtual Game' : 'Select Your Game'}
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Virtual Arena selector"
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 font-mono text-[11px] font-semibold text-slate-300 transition-colors duration-150 hover:border-white/[0.25] hover:bg-white/[0.08] hover:text-white active:scale-[0.97]"
              >
                <span className="hidden rounded border border-white/15 bg-[#020408]/60 px-1.5 py-0.5 text-[9px] text-slate-400 sm:inline">
                  ESC
                </span>
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Portrait Showcase Grid (1 centered card in Soccer-only mode, 3 cards in full build) */}
            <div
              className={`grid grid-cols-1 gap-4 ${
                IS_SOCCER_ONLY ? 'mx-auto max-w-[360px]' : 'sm:grid-cols-3'
              }`}
            >
              {/* Card 1: E-Robot Soccer (Rendered 3D Poster) */}
              <motion.a
                href={`${base}soccer.html`}
                onClick={onClose}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -6, transition: CARD_SPRING }}
                whileTap={{ scale: 0.985 }}
                className="group relative flex aspect-[3/4] max-h-[440px] w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#F05A1A]/35 bg-[#060D19] shadow-[0_12px_36px_rgba(0,0,0,0.5)] transition-[border-color,box-shadow] duration-300 hover:border-[#F05A1A] hover:shadow-[0_20px_50px_rgba(240,90,26,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F05A1A]"
              >
                <img
                  src={`${base}posters/e-robot-soccer-poster.webp`}
                  alt="E-Robot Soccer Arena Championship"
                  className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                />
                {/* Subtle bottom gradient for CTA legibility */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#020408]/95 via-[#020408]/55 to-transparent"
                />

                {/* Top Badge Row */}
                <div className="relative z-10 flex items-center justify-between p-3.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-[#020408]/85 px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-widest text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Live
                  </span>
                  <span className="rounded-full border border-white/15 bg-[#020408]/75 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                    01
                  </span>
                </div>

                {/* Bottom Action Bar */}
                <div className="relative z-10 p-3.5">
                  <div className="flex items-center justify-between rounded-xl border border-[#F05A1A]/60 bg-[#F05A1A] px-3.5 py-2.5 text-sm font-bold text-white shadow-[0_8px_24px_rgba(240,90,26,0.35)] transition-all duration-200 group-hover:bg-[#ff6a2b] sm:translate-y-1 sm:opacity-95 sm:group-hover:translate-y-0 sm:group-hover:opacity-100">
                    <span>Play E-Robot Soccer</span>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      strokeWidth={2}
                    />
                  </div>
                </div>
              </motion.a>

              {/* Card 2: Ero-MazeBot (Rendered 3D Poster) */}
              {!IS_SOCCER_ONLY && (
                <>
              <motion.a
                href={`${base}maze.html`}
                onClick={onClose}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.09, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -6, transition: CARD_SPRING }}
                whileTap={{ scale: 0.985 }}
                className="group relative flex aspect-[3/4] max-h-[440px] w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#06B6D4]/35 bg-[#060D19] shadow-[0_12px_36px_rgba(0,0,0,0.5)] transition-[border-color,box-shadow] duration-300 hover:border-[#06B6D4] hover:shadow-[0_20px_50px_rgba(6,182,212,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4]"
              >
                <img
                  src={`${base}posters/ero-mazebot-poster.webp`}
                  alt="Ero-MazeBot Labyrinth Blind Sensor Time Trial"
                  className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                />
                {/* Subtle bottom gradient for CTA legibility */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#020408]/95 via-[#020408]/55 to-transparent"
                />

                {/* Top Badge Row */}
                <div className="relative z-10 flex items-center justify-between p-3.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-[#020408]/85 px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-widest text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Live
                  </span>
                  <span className="rounded-full border border-white/15 bg-[#020408]/75 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                    02
                  </span>
                </div>

                {/* Bottom Action Bar */}
                <div className="relative z-10 p-3.5">
                  <div className="flex items-center justify-between rounded-xl border border-[#06B6D4]/60 bg-[#06B6D4] px-3.5 py-2.5 text-sm font-bold text-[#020408] shadow-[0_8px_24px_rgba(6,182,212,0.35)] transition-all duration-200 group-hover:bg-[#22D3EE] sm:translate-y-1 sm:opacity-95 sm:group-hover:translate-y-0 sm:group-hover:opacity-100">
                    <span>Play Ero-MazeBot</span>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      strokeWidth={2}
                    />
                  </div>
                </div>
              </motion.a>

              {/* Card 3: E-Sumo (Rendered 3D Poster) */}
              <motion.a
                href={`${base}sumo.html`}
                onClick={onClose}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.14, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -6, transition: CARD_SPRING }}
                whileTap={{ scale: 0.985 }}
                className="group relative flex aspect-[3/4] max-h-[440px] w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#F59E0B]/35 bg-[#060D19] shadow-[0_12px_36px_rgba(0,0,0,0.5)] transition-[border-color,box-shadow] duration-300 hover:border-[#F59E0B] hover:shadow-[0_20px_50px_rgba(245,158,11,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
              >
                <img
                  src={`${base}posters/e-sumo-poster.webp`}
                  alt="E-Sumo Autonomous Dohyo Pure Ring-Out Physics"
                  className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                />
                {/* Subtle bottom gradient for CTA legibility */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#020408]/95 via-[#020408]/55 to-transparent"
                />

                {/* Top Badge Row */}
                <div className="relative z-10 flex items-center justify-between p-3.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-[#020408]/85 px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-widest text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Live
                  </span>
                  <span className="rounded-full border border-white/15 bg-[#020408]/75 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                    03
                  </span>
                </div>

                {/* Bottom Action Bar */}
                <div className="relative z-10 p-3.5">
                  <div className="flex items-center justify-between rounded-xl border border-[#F59E0B]/60 bg-[#F59E0B] px-3.5 py-2.5 text-sm font-bold text-[#020408] shadow-[0_8px_24px_rgba(245,158,11,0.35)] transition-all duration-200 group-hover:bg-[#FBBF24] sm:translate-y-1 sm:opacity-95 sm:group-hover:translate-y-0 sm:group-hover:opacity-100">
                    <span>Play E-Sumo</span>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      strokeWidth={2}
                    />
                  </div>
                </div>
              </motion.a>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
