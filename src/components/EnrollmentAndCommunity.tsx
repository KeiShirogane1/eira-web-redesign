import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, CheckCircle2, CreditCard } from 'lucide-react';
import { ENROLLMENT_STEPS, TESTIMONIALS } from '../data/eiraData';
import { SafeImage } from './SafeImage';

interface EnrollmentAndCommunityProps {
  onStartLearning: () => void;
  onEducatorInquiry: () => void;
}

export function EnrollmentAndCommunity({
  onStartLearning,
  onEducatorInquiry,
}: EnrollmentAndCommunityProps) {
  const [activeStep, setActiveStep] = useState(0);
  const [testimonialIdx, setTestimonialIdx] = useState(0);

  const currentTestimonial = TESTIMONIALS[testimonialIdx];

  const handlePrevTestimonial = () => {
    setTestimonialIdx((prev) => (prev === 0 ? TESTIMONIALS.length - 1 : prev - 1));
  };

  const handleNextTestimonial = () => {
    setTestimonialIdx((prev) => (prev === TESTIMONIALS.length - 1 ? 0 : prev + 1));
  };

  return (
    <>
      {/* Slide 08: 4-Step Enrollment */}
      <section
        id="enroll"
        data-sc-act="flow"
        className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] py-20 sm:py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div data-sc-in className="max-w-2xl">
            <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-ink-muted)] tabular-nums">
              08 / Enroll
            </span>
            <h2 className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-4xl">
              Get started in 4 steps
            </h2>
            <p className="mt-3 text-base text-[var(--sc-ink-soft)]">
              Create your account, select a track, pay via GCash or Maya if needed, and start inside
              the LMS.
            </p>
          </div>

          <div
            data-sc-in
            data-sc-stagger="60"
            className="mt-10 grid grid-cols-1 items-center gap-10 lg:grid-cols-12"
          >
            {/* Step List */}
            <div className="divide-y divide-[var(--sc-hairline)] border-y border-[var(--sc-hairline)] lg:col-span-6">
              {ENROLLMENT_STEPS.map((item, idx) => {
                const active = activeStep === idx;
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    className={`flex w-full items-start gap-4 px-4 py-4 text-left transition-colors duration-150 ${
                      active ? 'bg-[var(--sc-raised)]' : 'hover:bg-[var(--sc-raised)]/50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 font-mono text-xs tabular-nums ${
                        active ? 'text-[var(--sc-accent)]' : 'text-[var(--sc-ink-muted)]'
                      }`}
                    >
                      {item.step}
                    </span>
                    <div>
                      <h3 className="font-display text-base font-medium text-[var(--sc-ink)]">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-sm text-[var(--sc-ink-soft)]">{item.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Interactive Phone Preview */}
            <div className="flex justify-center lg:col-span-6">
              <div className="w-full max-w-sm rounded-[24px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-canvas)] p-5">
                <div className="mx-auto mb-5 h-1 w-14 rounded-full bg-[var(--sc-hairline-strong)]" />

                <AnimatePresence mode="wait">
                  {activeStep === 0 && (
                    <motion.div
                      key="enroll-0"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-4"
                    >
                      <p className="text-xs text-[var(--sc-ink-muted)]">Step 1: Create account</p>
                      <h4 className="font-display text-lg font-medium text-[var(--sc-ink)]">
                        EIRA registration
                      </h4>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-[8px] border border-[var(--sc-accent)] bg-[var(--sc-accent)]/10 p-2.5 text-center text-xs font-medium text-[var(--sc-ink)]">
                          Student
                        </div>
                        <div className="rounded-[8px] border border-[var(--sc-hairline)] p-2.5 text-center text-xs text-[var(--sc-ink-soft)]">
                          Instructor
                        </div>
                      </div>
                      <div className="space-y-2 text-xs">
                        <div className="rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3 py-2.5 text-[var(--sc-ink)]">
                          juan.delacruz@dlsu.edu.ph
                        </div>
                        <div className="rounded-[8px] bg-[var(--sc-accent)] py-2.5 text-center font-medium text-[var(--sc-accent-ink)]">
                          Continue to LMS
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeStep === 1 && (
                    <motion.div
                      key="enroll-1"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-4"
                    >
                      <p className="text-xs text-[var(--sc-ink-muted)]">Step 2: Learner dashboard</p>
                      <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                        <div className="rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-2.5">
                          <div className="font-mono text-base font-medium text-[var(--sc-ink)]">
                            2
                          </div>
                          <div className="text-[11px] text-[var(--sc-ink-muted)]">Programs</div>
                        </div>
                        <div className="rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-2.5">
                          <div className="font-mono text-base font-medium text-[var(--sc-accent)]">
                            64%
                          </div>
                          <div className="text-[11px] text-[var(--sc-ink-muted)]">Progress</div>
                        </div>
                        <div className="rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-2.5">
                          <div className="font-mono text-base font-medium text-[#4cc38a]">1</div>
                          <div className="text-[11px] text-[var(--sc-ink-muted)]">Cert</div>
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-3 text-xs">
                        <div className="font-medium text-[var(--sc-ink)]">
                          AI Robotics Entry Level
                        </div>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--sc-raised)]">
                          <div className="h-1.5 w-2/3 rounded-full bg-[var(--sc-accent)]" />
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeStep === 2 && (
                    <motion.div
                      key="enroll-2"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-4"
                    >
                      <p className="text-xs text-[var(--sc-ink-muted)]">Step 3: E-wallet checkout</p>
                      <div className="rounded-[10px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--sc-ink)]">
                            AI Robotics Entry Level
                          </span>
                          <span className="font-mono font-medium text-[var(--sc-accent)] tabular-nums">
                            PHP 1,000
                          </span>
                        </div>
                      </div>
                      <div className="space-y-2 text-xs font-medium">
                        <div className="flex items-center justify-between rounded-[8px] border border-[var(--sc-accent)] bg-[var(--sc-accent)]/10 px-3 py-2.5 text-[var(--sc-ink)]">
                          <span>GCash instant pay</span>
                          <CreditCard className="h-4 w-4 text-[var(--sc-accent)]" strokeWidth={1.5} />
                        </div>
                        <div className="flex items-center justify-between rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3 py-2.5 text-[var(--sc-ink-soft)]">
                          <span>Maya wallet or bank transfer</span>
                          <img
                            src="https://eira.erovoutika.ph/maya.png"
                            alt="Maya"
                            className="h-4 w-auto rounded bg-white px-1 object-contain"
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeStep === 3 && (
                    <motion.div
                      key="enroll-3"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-3"
                    >
                      <p className="text-xs text-[var(--sc-ink-muted)]">Step 4: LMS module access</p>
                      <div className="text-xs font-medium text-[var(--sc-ink)]">
                        Module 2 of 6: Sensor calibration
                      </div>
                      {[
                        'IR array threshold tuning',
                        'Ultrasonic echo filtering',
                        'Proctored practice quiz',
                      ].map((lesson, i) => (
                        <div
                          key={lesson}
                          className="flex items-center gap-2.5 rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3 py-2.5 text-xs text-[var(--sc-ink)]"
                        >
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${
                              i < 2 ? 'text-[#4cc38a]' : 'text-[var(--sc-ink-muted)]'
                            }`}
                            strokeWidth={1.5}
                          />
                          <span>{lesson}</span>
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Clearly Labelled Sample Stories & Dual Audience */}
      <section
        data-sc-act="flow"
        className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)] py-20 sm:py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div
            data-sc-in
            className="rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] p-6 sm:p-10"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs text-[var(--sc-ink-muted)]">
                Sample learner stories (placeholder quotes)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrevTestimonial}
                  aria-label="Previous sample story"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--sc-hairline)] text-[var(--sc-ink-soft)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)] hover:text-[var(--sc-ink)]"
                >
                  <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={handleNextTestimonial}
                  aria-label="Next sample story"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--sc-hairline)] text-[var(--sc-ink-soft)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)] hover:text-[var(--sc-ink)]"
                >
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={currentTestimonial.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="mt-6"
              >
                <blockquote className="max-w-3xl font-display text-xl font-normal leading-relaxed text-[var(--sc-ink)] sm:text-2xl">
                  “{currentTestimonial.quote}”
                </blockquote>
                <div className="mt-6 flex items-center gap-3.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] font-mono text-xs font-medium text-[var(--sc-ink)]">
                    {currentTestimonial.initials}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-[var(--sc-ink)]">
                      {currentTestimonial.author}
                    </div>
                    <div className="text-xs text-[var(--sc-ink-soft)]">
                      {currentTestimonial.role}, {currentTestimonial.institution} (
                      {currentTestimonial.track})
                    </div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Dual Audience Split */}
          <div
            data-sc-in
            data-sc-stagger="60"
            className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            <div className="overflow-hidden rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] lg:col-span-7">
              <div className="grid h-full grid-cols-1 sm:grid-cols-12">
                <div className="flex flex-col justify-between p-6 sm:col-span-7 sm:p-8">
                  <div>
                    <span className="text-xs text-[var(--sc-accent)]">For learners</span>
                    <h3 className="mt-2 font-display text-2xl font-medium text-[var(--sc-ink)]">
                      Learn with EIRA
                    </h3>
                    <ul className="mt-4 space-y-2 text-sm text-[var(--sc-ink-soft)]">
                      <li>Self-paced robotics, electronics, and AI labs</li>
                      <li>Proctored practice exams with instant feedback</li>
                      <li>QR-verifiable certificates for your portfolio</li>
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={onStartLearning}
                    className="mt-6 h-10 w-fit rounded-[10px] bg-[var(--sc-accent)] px-5 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
                  >
                    Start learning
                  </button>
                </div>
                <div
                  data-sc-reveal="up"
                  data-sc-reveal-at="0.1 0.46"
                  className="sm:col-span-5"
                >
                  <SafeImage
                    src="https://eira.erovoutika.ph/community/learn.jpg"
                    alt="Students learning robotics with EIRA"
                    fallbackLabel="Learn with EIRA"
                    className="h-56 w-full object-cover sm:h-full"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] lg:col-span-5">
              <div className="flex h-full flex-col justify-between p-6 sm:p-8">
                <div>
                  <span className="text-xs text-[var(--sc-ink-muted)]">
                    For educators and schools
                  </span>
                  <h3 className="mt-2 font-display text-2xl font-medium text-[var(--sc-ink)]">
                    Teach with EIRA
                  </h3>
                  <ul className="mt-4 space-y-2 text-sm text-[var(--sc-ink-soft)]">
                    <li>Ready-to-deploy robotics and AI lab syllabi</li>
                    <li>Cohort progress tracking and exam proctoring</li>
                    <li>Direct pathway to ERamps and Robolutions</li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onEducatorInquiry}
                  className="mt-6 h-10 w-fit rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-raised)] px-5 text-sm font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:border-[var(--sc-accent)] hover:text-[var(--sc-accent)]"
                >
                  Partner with us
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
