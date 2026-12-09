import { useEffect, useState, type FormEvent } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, Mail, MapPin, Phone, Send } from 'lucide-react';
import { CONTACT_TOPICS, type LegalDocKey, type ProgramTab } from '../data/eiraData';
import { ScrollReveal } from './ScrollReveal';

export interface JoinContactFooterProps {
  selectedTopic: string;
  onTopicChange: (topic: string) => void;
  onShowToast: (msg: string) => void;
  onNavigateProgram: (tab: ProgramTab, query?: string) => void;
  onScrollTo: (id: string) => void;
  onOpenLegal: (doc: LegalDocKey) => void;
  onStartTrial: () => void;
  darkMode: boolean;
}

export function JoinContactFooter({
  selectedTopic,
  onTopicChange,
  onShowToast,
  onNavigateProgram,
  onScrollTo,
  onOpenLegal,
  onStartTrial,
  darkMode,
}: JoinContactFooterProps) {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');

  useEffect(() => {
    setSubmittedRef(null);
  }, [selectedTopic]);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText('erovoutika@gmail.com');
      setCopiedEmail(true);
      onShowToast('Copied erovoutika@gmail.com to clipboard');
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      onShowToast('Email: erovoutika@gmail.com');
    }
  };

  const handleContactSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !email.trim() || !message.trim()) {
      onShowToast('Please fill in your name, email, and message.');
      return;
    }
    const refCode = `EIRA-${Math.floor(10000 + Math.random() * 90000)}`;
    setSubmittedRef(refCode);
    onShowToast(`Inquiry recorded (${refCode})`);
  };

  const handleOpenMailApp = () => {
    const subject = encodeURIComponent(`[EIRA] ${selectedTopic}`);
    const body = encodeURIComponent(
      `Name: ${firstName} ${lastName}\nEmail: ${email}\n\n${message}`,
    );
    window.location.href = `mailto:erovoutika@gmail.com?subject=${subject}&body=${body}`;
  };

  const handleNewsletter = (e: FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim() || !newsletterEmail.includes('@')) {
      onShowToast('Please enter a valid email address.');
      return;
    }
    onShowToast(`Subscribed ${newsletterEmail} to EIRA updates`);
    setNewsletterEmail('');
  };

  return (
    <>
      {/* Closing Spotlight + Magnetic Commitment Band (3-Color Orange · White · Cobalt Blue) */}
      <section
        data-sc-spotlight
        className="overflow-hidden border-b border-[var(--sc-hairline)] bg-transparent py-12 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div
            data-sc-in
            data-sc-stagger="60"
            className="relative isolate overflow-hidden rounded-[24px] border border-[#2563eb]/30 bg-[linear-gradient(125deg,#0b1d42_0%,#12316b_52%,#0d224a_100%)] px-6 py-12 shadow-[0_24px_60px_-24px_rgba(11,29,66,0.45)] sm:px-10 sm:py-16 lg:px-14"
          >
            {/* Top 3-color specular hairline (cobalt blue -> crisp white -> EIRA orange) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[linear-gradient(90deg,#2563eb_0%,#60a5fa_28%,#ffffff_55%,#f97316_82%,#ea580c_100%)] opacity-90"
            />

            {/* Balanced 3-color architectural lighting: soft blue wash + warm orange floor glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(62% 95% at 14% 12%, rgba(59,130,246,0.32) 0%, transparent 65%), radial-gradient(48% 85% at 88% 92%, rgba(240,90,26,0.30) 0%, transparent 64%), radial-gradient(35% 55% at 54% 0%, rgba(255,255,255,0.10) 0%, transparent 70%)',
              }}
            />

            {/* Precision competition-floor blueprint grid + track geometry (white, sky blue, orange) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1200 360"
              preserveAspectRatio="xMidYMid slice"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <defs>
                <pattern
                  id="eira-join-grid"
                  width="48"
                  height="48"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 48 0 L 0 0 0 48"
                    fill="none"
                    stroke="rgba(255,255,255,0.065)"
                    strokeWidth="1"
                  />
                </pattern>
                <linearGradient id="eira-track-blue" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.45" />
                  <stop offset="55%" stopColor="#ffffff" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#f97316" stopOpacity="0.55" />
                </linearGradient>
                <linearGradient id="eira-track-orange" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#f05a1a" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.12" />
                </linearGradient>
              </defs>

              <rect width="1200" height="360" fill="url(#eira-join-grid)" />

              {/* Competition floor concentric arena arcs on right flank */}
              <circle
                cx="980"
                cy="185"
                r="230"
                fill="none"
                stroke="url(#eira-track-blue)"
                strokeWidth="1.5"
              />
              <circle
                cx="980"
                cy="185"
                r="168"
                fill="none"
                stroke="rgba(255,255,255,0.13)"
                strokeWidth="1"
                strokeDasharray="6 8"
              />
              <circle
                cx="980"
                cy="185"
                r="108"
                fill="none"
                stroke="url(#eira-track-orange)"
                strokeWidth="1.25"
              />

              {/* Diagonal autonomous track lanes + calibration nodes */}
              <path
                d="M 640 360 L 820 180 L 1200 180"
                fill="none"
                stroke="url(#eira-track-blue)"
                strokeWidth="1.5"
              />
              <path
                d="M 700 360 L 860 200 L 1200 200"
                fill="none"
                stroke="rgba(249,115,22,0.38)"
                strokeWidth="1.25"
              />
              <circle cx="820" cy="180" r="4" fill="#ffffff" fillOpacity="0.85" />
              <circle cx="860" cy="200" r="3.5" fill="#f97316" fillOpacity="0.9" />

              {/* Subtle corner registration marks */}
              <path
                d="M 28 42 L 28 24 L 46 24 M 1172 318 L 1172 336 L 1154 336"
                fill="none"
                stroke="rgba(147,197,253,0.45)"
                strokeWidth="1.5"
              />
            </svg>

            {/* Foreground Content */}
            <ScrollReveal y={18} className="relative z-10 flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#60a5fa]/35 bg-[#1d4ed8]/25 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[#dbeafe] tabular-nums">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#f97316]" />
                  Join Erovoutika International Academy
                </span>
                <h2 className="mt-4 font-display text-3xl font-medium tracking-tight text-white sm:text-4xl">
                  Ready to step onto the competition floor with us?
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#cbd8ee]">
                  Create your free account today to begin AI Robotics &amp; Electronics Level II,
                  explore hands-on labs, or register your team for the next eROBOLUTION qualifying
                  round.
                </p>
              </div>

              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
                <button
                  type="button"
                  data-sc-magnet="0.22"
                  onClick={onStartTrial}
                  className="inline-flex h-11 min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[10px] bg-[#ea580c] px-6 text-sm font-medium text-white shadow-[0_10px_24px_-8px_rgba(234,88,12,0.65)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#f97316] active:translate-y-0 sm:w-auto"
                >
                  Join Free Trial
                </button>
                <button
                  type="button"
                  onClick={() => onScrollTo('contact')}
                  className="inline-flex h-11 min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[10px] border border-white/80 bg-white px-5 text-sm font-medium text-[#0c1e42] shadow-[0_10px_24px_-12px_rgba(11,29,66,0.45)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#eff6ff] active:translate-y-0 sm:w-auto"
                >
                  Contact Our Team
                </button>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Validated Contact Section */}
      <section
        id="contact"
        data-sc-act="flow"
        className="border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)]/50 py-14 sm:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div
            data-sc-in
            data-sc-stagger="60"
            className="grid grid-cols-1 gap-8 lg:grid-cols-12"
          >
            {/* Left Office & Direct Contact Card */}
            <ScrollReveal y={18} className="flex flex-col justify-between rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-6 sm:p-8 lg:col-span-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--sc-accent)]">
                  13 / Connect With Us
                </p>
                <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)]">
                  We&apos;d love to hear from you
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                  Reach our Makati engineering and academic team for course guidance, school
                  partnerships, or robotics competition inquiries. We&apos;re here to help you get
                  started.
                </p>

                <div className="mt-8 space-y-5 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Mail
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sc-ink-muted)]"
                        strokeWidth={1.5}
                      />
                      <div>
                        <div className="text-xs text-[var(--sc-ink-muted)]">Email</div>
                        <a
                          href="mailto:erovoutika@gmail.com"
                          className="inline-flex min-h-[44px] items-center font-medium text-[var(--sc-ink)] hover:underline sm:min-h-0"
                        >
                          erovoutika@gmail.com
                        </a>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyEmail}
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3 text-xs font-medium text-[var(--sc-ink-soft)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)] hover:text-[var(--sc-ink)] sm:min-h-0 sm:h-9"
                    >
                      {copiedEmail ? (
                        <Check className="h-3.5 w-3.5 text-[#3fa876]" strokeWidth={1.5} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      )}
                      {copiedEmail ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div className="flex items-start gap-3">
                    <Phone
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sc-ink-muted)]"
                      strokeWidth={1.5}
                    />
                    <div>
                      <div className="text-xs text-[var(--sc-ink-muted)]">Phone</div>
                      <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-2 font-mono text-xs text-[var(--sc-ink)] tabular-nums">
                        <a
                          href="tel:09061497307"
                          className="inline-flex min-h-[44px] items-center hover:underline sm:min-h-0"
                        >
                          09061497307
                        </a>
                        <a
                          href="tel:09653546415"
                          className="inline-flex min-h-[44px] items-center hover:underline sm:min-h-0"
                        >
                          09653546415
                        </a>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sc-ink-muted)]"
                      strokeWidth={1.5}
                    />
                    <div>
                      <div className="text-xs text-[var(--sc-ink-muted)]">Office</div>
                      <p className="mt-0.5 text-sm text-[var(--sc-ink-soft)]">
                        Parc House Building II, Guadalupe Nuevo, Makati City, Philippines
                      </p>
                      <a
                        href="https://maps.google.com/?q=Parc+House+Building+II+Guadalupe+Nuevo+Makati+City"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex min-h-[44px] items-center gap-1 text-xs font-medium text-[var(--sc-accent)] hover:underline sm:mt-1.5 sm:min-h-0"
                      >
                        Open in Google Maps
                        <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex items-center gap-2 border-t border-[var(--sc-hairline)] pt-5 text-xs text-[var(--sc-ink-muted)]">
                <span className="h-2 w-2 rounded-full bg-[#3fa876]" />
                Available Monday to Saturday during business hours
              </div>
            </ScrollReveal>

            {/* Right Contact Form */}
            <ScrollReveal delay={0.1} y={18} className="rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-6 sm:p-8 lg:col-span-7">
              <h3 className="font-display text-xl font-medium text-[var(--sc-ink)]">
                Send a message
              </h3>

              {submittedRef ? (
                <div className="mt-6 rounded-[12px] border border-[#3fa876]/40 bg-[#3fa876]/10 p-6">
                  <div className="font-mono text-xs text-[#3fa876]">Reference {submittedRef}</div>
                  <h4 className="mt-1 font-display text-lg font-medium text-[var(--sc-ink)]">
                    Message prepared for our team
                  </h4>
                  <p className="mt-2 text-sm text-[var(--sc-ink-soft)]">
                    Thank you, {firstName}. Your inquiry about{' '}
                    <span className="font-medium text-[var(--sc-ink)]">{selectedTopic}</span> is
                    ready. You can also send it directly from your email client below.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleOpenMailApp}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] bg-[var(--sc-accent)] px-4 text-xs font-medium text-[var(--sc-accent-ink)] sm:h-9 sm:min-h-0"
                    >
                      Open in email app
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedRef(null);
                        setMessage('');
                      }}
                      className="min-h-[44px] rounded-[8px] border border-[var(--sc-hairline-strong)] px-4 text-xs font-medium text-[var(--sc-ink)] sm:h-9 sm:min-h-0"
                    >
                      Send another message
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} className="mt-6 space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="contact-first"
                        className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
                      >
                        First name *
                      </label>
                      <input
                        id="contact-first"
                        type="text"
                        autoComplete="given-name"
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="Juan"
                        className="h-11 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 text-base text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="contact-last"
                        className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
                      >
                        Last name
                      </label>
                      <input
                        id="contact-last"
                        type="text"
                        autoComplete="family-name"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Dela Cruz"
                        className="h-11 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 text-base text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="contact-email"
                        className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
                      >
                        Email *
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@school.edu.ph"
                        className="h-11 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 text-base text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="contact-topic"
                        className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
                      >
                        Topic
                      </label>
                      <div className="relative">
                        <select
                          id="contact-topic"
                          value={selectedTopic}
                          onChange={(e) => onTopicChange(e.target.value)}
                          className="h-11 w-full appearance-none rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] pl-3.5 pr-10 text-base leading-tight text-[var(--sc-ink)] focus:border-[var(--sc-accent)] focus:outline-none sm:text-sm"
                        >
                          {CONTACT_TOPICS.map((topic) => (
                            <option key={topic} value={topic}>
                              {topic}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sc-ink-muted)]"
                          strokeWidth={1.75}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="contact-msg"
                      className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
                    >
                      Message *
                    </label>
                    <textarea
                      id="contact-msg"
                      rows={4}
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Share your learning goals, school cohort, or question"
                      className="w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 py-2.5 text-base text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex h-11 min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--sc-accent)] px-6 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] sm:w-auto"
                  >
                    <Send className="h-4 w-4" strokeWidth={1.5} />
                    Send message
                  </button>
                </form>
              )}
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Compact Footer */}
      <footer className="bg-[var(--sc-canvas)]/75 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-14 text-[var(--sc-ink-soft)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
            <div className="md:col-span-4">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-3 shadow-xs">
                  <img
                    src={
                      darkMode
                        ? 'https://eira.erovoutika.ph/eiraLogoWhite.png'
                        : 'https://eira.erovoutika.ph/eiralogo.png'
                    }
                    alt="EIRA — Erovoutika International Robotics Academy"
                    className="h-7 w-auto object-contain"
                  />
                </span>
                <div className="flex flex-col leading-tight">
                  <span className="font-display text-sm font-semibold tracking-tight text-[var(--sc-ink)]">
                    Erovoutika International Academy
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--sc-accent)]">
                    Erovoutika Robotics &amp; Automation
                  </span>
                </div>
              </div>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-[var(--sc-ink-muted)]">
                Empowering Filipino learners, educators, and schools through accredited
                microcredentials, hands-on robotics labs, and national STEM competitions.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="rounded-md border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-2.5 py-1 font-mono text-[10px] text-[var(--sc-ink-soft)]">
                  CompTIA Authorized Partner
                </span>
                <span className="rounded-md border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-2.5 py-1 font-mono text-[10px] text-[var(--sc-ink-soft)]">
                  PRC CPD ECE-2022-014
                </span>
              </div>
            </div>

            <div className="md:col-span-2">
              <h4 className="font-display text-sm font-medium text-[var(--sc-ink)]">Explore</h4>
              <ul className="mt-3 space-y-0 text-sm sm:space-y-2">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('certifications')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    Certifications
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('training')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    Training Courses
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('review')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    Online Review
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('competitions')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    Competitions
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onScrollTo('how-it-works')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    How It Works
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3">
              <h4 className="font-display text-sm font-medium text-[var(--sc-ink)]">
                Top Categories
              </h4>
              <ul className="mt-3 space-y-0 text-sm sm:space-y-2">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('certifications', 'Robotics')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    Robotics &amp; Automation
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('certifications', 'AI')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    AI &amp; Machine Learning
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('review', 'Electronics')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    Electronics &amp; ECT Review
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('competitions')}
                    className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
                  >
                    eROBOLUTION STEM
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3">
              <h4 className="font-display text-sm font-medium text-[var(--sc-ink)]">Newsletter</h4>
              <p className="mt-3 text-xs text-[var(--sc-ink-muted)]">
                Exam schedules, competition openings, and new robotics tracks.
              </p>
              <form onSubmit={handleNewsletter} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  type="email"
                  autoComplete="email"
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="Email address"
                  aria-label="Newsletter email address"
                  className="h-11 min-h-[44px] w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3 text-base text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none sm:h-10 sm:min-h-0 sm:text-xs"
                />
                <button
                  type="submit"
                  className="h-11 min-h-[44px] shrink-0 rounded-[8px] bg-[var(--sc-accent)] px-4 text-xs font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] sm:h-10 sm:min-h-0"
                >
                  Subscribe
                </button>
              </form>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-[var(--sc-hairline)] pt-6 text-xs text-[var(--sc-ink-muted)] sm:flex-row sm:items-center">
            <p>
              © 2026 Erovoutika International Robotics Academy (EIRA) · Powered by Erovoutika
              Robotics &amp; Automation Solutions. All rights reserved.
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('terms')}
                className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
              >
                Terms of Service
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('cookies')}
                className="inline-flex min-h-[44px] items-center transition-colors duration-150 hover:text-[var(--sc-ink)] sm:min-h-0"
              >
                Cookie Policy
              </button>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
