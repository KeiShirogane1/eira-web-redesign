import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, QrCode, RotateCcw, ShieldCheck } from 'lucide-react';
import { JOURNEY_QUIZ, type ProgramTab } from '../data/eiraData';
import { SafeImage } from './SafeImage';

interface PlatformJourneyProps {
  onStartTrial: () => void;
  onBrowseCourses: (tab: ProgramTab) => void;
}

const STEPS = [
  {
    title: 'Learn',
    subtitle: 'Industry-aligned modules',
    summary: 'Self-paced robotics, electronics, and AI lessons guided by 170+ instructors.',
  },
  {
    title: 'Practice',
    subtitle: 'Proctored exam drills',
    summary: 'Test your circuit and control-loop knowledge on timed questions before the exam.',
  },
  {
    title: 'Get certified',
    subtitle: 'Verifiable microcredentials',
    summary: 'Earn QR-verifiable digital certificates accepted by partner schools and employers.',
  },
  {
    title: 'Compete',
    subtitle: 'ERamps, CRABS and Robolutions',
    summary: 'Bring your build to national qualifiers and live autonomous robotics arenas.',
  },
];

export function PlatformJourney({ onStartTrial, onBrowseCourses }: PlatformJourneyProps) {
  const [activeStep, setActiveStep] = useState(1);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [quizChecked, setQuizChecked] = useState(false);
  const [certVerified, setCertVerified] = useState(false);

  const isCorrect = selectedOption === JOURNEY_QUIZ.correctIndex;

  return (
    <section
      id="about"
      data-sc-act="flow"
      className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] py-20 sm:py-28 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div
          data-sc-in
          data-sc-stagger="60"
          className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between"
        >
          <div className="max-w-2xl">
            <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-ink-muted)] tabular-nums">
              04 / Journey
            </span>
            <h2 className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-4xl">
              From your first lesson to a verified certificate
            </h2>
            <p className="mt-3 text-base text-[var(--sc-ink-soft)]">
              Try a real line-follower exam question, inspect the verifiable certificate plate, or
              walk through the four stages of EIRA.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onStartTrial}
              className="h-10 rounded-[10px] bg-[var(--sc-accent)] px-4 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98]"
            >
              Start free trial
            </button>
            <button
              type="button"
              onClick={() => onBrowseCourses('certifications')}
              className="h-10 rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] px-4 text-sm font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-ink-muted)]"
            >
              Browse courses
            </button>
          </div>
        </div>

        <div
          data-sc-in
          data-sc-stagger="60"
          className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-12"
        >
          {/* Left Stage Selector (hairline list, no numbered slop pills) */}
          <div
            className="divide-y divide-[var(--sc-hairline)] border-y border-[var(--sc-hairline)] lg:col-span-5"
            role="tablist"
            aria-label="EIRA platform stages"
          >
            {STEPS.map((step, index) => {
              const active = activeStep === index;
              return (
                <button
                  key={step.title}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveStep(index)}
                  className={`flex w-full items-start gap-4 px-4 py-5 text-left transition-colors duration-150 ${
                    active ? 'bg-[var(--sc-raised)]' : 'hover:bg-[var(--sc-raised)]/50'
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      active ? 'bg-[var(--sc-accent)]' : 'bg-[var(--sc-hairline-strong)]'
                    }`}
                  />
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="font-display text-base font-medium text-[var(--sc-ink)]">
                        {step.title}
                      </h3>
                      <span className="text-xs text-[var(--sc-ink-muted)]">{step.subtitle}</span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                      {step.summary}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Interactive Peak Stage */}
          <div className="lg:col-span-7">
            <div className="h-full rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-6">
              <AnimatePresence mode="wait">
                {activeStep === 0 && (
                  <motion.div
                    key="step-learn"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex h-full flex-col justify-between gap-5"
                  >
                    <figure className="overflow-hidden rounded-[12px] border border-[var(--sc-hairline)]">
                      <SafeImage
                        src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
                        alt="Erovoutika hands-on robotics learning booth"
                        fallbackLabel="EIRA robotics labs"
                        className="h-64 w-full object-cover sm:h-72"
                      />
                    </figure>
                    <div className="grid grid-cols-1 gap-4 border-t border-[var(--sc-hairline)] pt-4 sm:grid-cols-3">
                      <div>
                        <p className="text-xs text-[var(--sc-ink-muted)]">Format</p>
                        <p className="mt-1 text-sm font-medium text-[var(--sc-ink)]">
                          Self-paced and live labs
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[var(--sc-ink-muted)]">Instructors</p>
                        <p className="mt-1 text-sm font-medium text-[var(--sc-ink)]">
                          170+ engineers and faculty
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[var(--sc-ink-muted)]">Payment</p>
                        <p className="mt-1 text-sm font-medium text-[var(--sc-ink)]">
                          GCash, Maya and bank transfer
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeStep === 1 && (
                  <motion.div
                    key="step-practice"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex h-full flex-col justify-between gap-5"
                  >
                    <div>
                      <div className="flex items-center justify-between border-b border-[var(--sc-hairline)] pb-3 text-xs">
                        <span className="text-[var(--sc-ink-soft)]">
                          Sample exam question (10 of 20)
                        </span>
                        <span className="font-mono text-[var(--sc-accent)] tabular-nums">
                          55:45 remaining
                        </span>
                      </div>

                      <p className="mt-5 text-base font-medium leading-relaxed text-[var(--sc-ink)]">
                        {JOURNEY_QUIZ.question}
                      </p>

                      <div className="mt-5 space-y-2.5">
                        {JOURNEY_QUIZ.options.map((opt, idx) => {
                          const chosen = selectedOption === idx;
                          let stateClass =
                            'border-[var(--sc-hairline)] bg-[var(--sc-surface)] hover:border-[var(--sc-hairline-strong)]';
                          if (quizChecked && idx === JOURNEY_QUIZ.correctIndex) {
                            stateClass = 'border-[#4cc38a]/70 bg-[#4cc38a]/10';
                          } else if (quizChecked && chosen && !isCorrect) {
                            stateClass = 'border-[#e5484d]/70 bg-[#e5484d]/10';
                          } else if (chosen) {
                            stateClass = 'border-[var(--sc-accent)] bg-[var(--sc-accent)]/10';
                          }

                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => {
                                setSelectedOption(idx);
                                setQuizChecked(false);
                              }}
                              className={`flex w-full items-start gap-3 rounded-[10px] border p-3.5 text-left text-sm transition-colors duration-150 ${stateClass}`}
                            >
                              <span className="mt-0.5 font-mono text-xs text-[var(--sc-ink-muted)]">
                                {String.fromCharCode(65 + idx)}
                              </span>
                              <span className="text-[var(--sc-ink)]">{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-3 border-t border-[var(--sc-hairline)] pt-4">
                      {quizChecked && (
                        <div
                          className={`rounded-[10px] border p-3.5 text-xs leading-relaxed ${
                            isCorrect
                              ? 'border-[#4cc38a]/40 bg-[#4cc38a]/10 text-[var(--sc-ink)]'
                              : 'border-[#e5484d]/40 bg-[#e5484d]/10 text-[var(--sc-ink)]'
                          }`}
                        >
                          <strong className="font-medium">
                            {isCorrect ? 'Correct. ' : 'Not quite. '}
                          </strong>
                          {JOURNEY_QUIZ.explanation}
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          disabled={selectedOption === null}
                          onClick={() => setQuizChecked(true)}
                          className="h-9 rounded-[8px] bg-[var(--sc-accent)] px-4 text-xs font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] disabled:opacity-40"
                        >
                          Check answer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOption(null);
                            setQuizChecked(false);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs text-[var(--sc-ink-soft)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Reset question
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeStep === 2 && (
                  <motion.div
                    key="step-cert"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex h-full flex-col justify-between gap-5"
                  >
                    <div className="rounded-[14px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] p-6">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs text-[var(--sc-accent)]">EIRA Microcredential</p>
                          <h4 className="mt-1.5 font-display text-xl font-medium text-[var(--sc-ink)]">
                            Certificate of Professional Achievement
                          </h4>
                          <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                            Sample credential for{' '}
                            <span className="font-medium text-[var(--sc-ink)]">Juan Dela Cruz</span>{' '}
                            for completing AI Robotics &amp; Electronics Level II.
                          </p>
                        </div>
                        <QrCode
                          className="h-12 w-12 shrink-0 text-[var(--sc-ink)]"
                          strokeWidth={1.5}
                        />
                      </div>

                      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--sc-hairline)] pt-4">
                        <span className="font-mono text-xs text-[var(--sc-ink-muted)] tabular-nums">
                          Credential ID: EIRA-2026-88412
                        </span>
                        <button
                          type="button"
                          onClick={() => setCertVerified((v) => !v)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--sc-accent)] px-4 text-xs font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
                        >
                          <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                          {certVerified ? 'Verified: Valid credential' : 'Verify credential ID'}
                        </button>
                      </div>

                      {certVerified && (
                        <div className="mt-4 flex items-center gap-2 rounded-[10px] border border-[#4cc38a]/40 bg-[#4cc38a]/10 p-3 text-xs text-[var(--sc-ink)]">
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-[#4cc38a]"
                            strokeWidth={1.5}
                          />
                          <span>
                            Record confirmed: Juan Dela Cruz, AI Robotics &amp; Electronics Level
                            II, Erovoutika International Academy.
                          </span>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}

                {activeStep === 3 && (
                  <motion.div
                    key="step-compete"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="flex h-full flex-col justify-between gap-5"
                  >
                    <figure className="overflow-hidden rounded-[12px] border border-[var(--sc-hairline)]">
                      <SafeImage
                        src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
                        alt="Autonomous sumo robots competing inside the arena"
                        fallbackLabel="ERamps and CRABS robotics arena"
                        className="h-64 w-full object-cover sm:h-72"
                      />
                    </figure>
                    <div className="flex flex-col gap-3 border-t border-[var(--sc-hairline)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-sm text-[var(--sc-ink)]">
                        20 active eROBOLUTION qualifying rounds open now
                      </span>
                      <button
                        type="button"
                        onClick={() => onBrowseCourses('competitions')}
                        className="h-9 rounded-[8px] bg-[var(--sc-accent)] px-4 text-xs font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
                      >
                        View competition rounds
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Scroll-linked clip-path photo wipes (always mounted for scrollcraft) */}
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          <figure
            data-sc-reveal="up"
            data-sc-reveal-at="0.06 0.42"
            className="overflow-hidden rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]"
          >
            <SafeImage
              src="https://eira.erovoutika.ph/hero/erovoutika-booth.jpg"
              alt="Erovoutika hands-on robotics learning lab"
              fallbackLabel="Hands-on robotics lab"
              className="h-52 w-full object-cover sm:h-60"
            />
            <figcaption className="flex items-center justify-between border-t border-[var(--sc-hairline)] px-4 py-3 text-xs text-[var(--sc-ink-soft)]">
              <span>Hardware &amp; embedded AI benchwork</span>
              <span className="font-mono text-[var(--sc-ink-muted)]">Stage 01</span>
            </figcaption>
          </figure>

          <figure
            data-sc-reveal="iris"
            data-sc-reveal-at="0.1 0.48"
            className="overflow-hidden rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)]"
          >
            <SafeImage
              src="https://eira.erovoutika.ph/hero/sumo-arena.jpg"
              alt="Autonomous sumo robotics arena"
              fallbackLabel="Autonomous robotics arena"
              className="h-52 w-full object-cover sm:h-60"
            />
            <figcaption className="flex items-center justify-between border-t border-[var(--sc-hairline)] px-4 py-3 text-xs text-[var(--sc-ink-soft)]">
              <span>ERamps, CRABS &amp; eROBOLUTION arenas</span>
              <span className="font-mono text-[var(--sc-ink-muted)]">Stage 04</span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
