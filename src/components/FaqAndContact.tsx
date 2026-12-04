import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  RotateCcw,
  Send,
} from 'lucide-react';
import {
  CONTACT_TOPICS,
  FAQ_ITEMS,
  type LegalDocKey,
  type ProgramTab,
} from '../data/eiraData';

interface FaqAndContactProps {
  selectedTopic: string;
  onTopicChange: (topic: string) => void;
  onShowToast: (msg: string) => void;
  onNavigateProgram: (tab: ProgramTab, query?: string) => void;
  onScrollTo: (id: string) => void;
  onOpenLegal: (doc: LegalDocKey) => void;
  onStartTrial: () => void;
  darkMode: boolean;
}

export function FaqAndContact({
  selectedTopic,
  onTopicChange,
  onShowToast,
  onNavigateProgram,
  onScrollTo,
  onOpenLegal,
  onStartTrial,
  darkMode,
}: FaqAndContactProps) {
  const [activeFaqId, setActiveFaqId] = useState(FAQ_ITEMS[0].id);
  const activeFaq = FAQ_ITEMS.find((f) => f.id === activeFaqId) ?? FAQ_ITEMS[0];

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
      {/* FAQ */}
      <section
        data-sc-act="flow"
        className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] py-20 sm:py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div
            data-sc-in
            data-sc-stagger="60"
            className="grid grid-cols-1 gap-10 lg:grid-cols-12"
          >
            <div className="lg:col-span-5">
              <h2 className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-4xl">
                Frequently asked questions
              </h2>
              <p className="mt-3 text-base text-[var(--sc-ink-soft)]">
                Select a question for answers on enrollment, GCash or Maya payments, proctoring, and
                school partnerships.
              </p>

              <div className="mt-6 flex flex-wrap gap-2">
                {FAQ_ITEMS.map((item) => {
                  const active = item.id === activeFaq.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveFaqId(item.id)}
                      className={`rounded-[8px] border px-3.5 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                        active
                          ? 'border-[var(--sc-accent)] bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]'
                          : 'border-[var(--sc-hairline)] bg-[var(--sc-canvas)] text-[var(--sc-ink-soft)] hover:border-[var(--sc-hairline-strong)] hover:text-[var(--sc-ink)]'
                      }`}
                    >
                      {item.question}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="flex h-full flex-col justify-between rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-6 sm:p-8">
                <div>
                  <div className="flex items-center justify-between border-b border-[var(--sc-hairline)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="h-2 w-2 rounded-full bg-[#4cc38a]" />
                      <span className="text-xs font-medium text-[var(--sc-ink)]">
                        EIRA Support
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveFaqId(FAQ_ITEMS[0].id)}
                      className="inline-flex items-center gap-1.5 text-xs text-[var(--sc-ink-muted)] transition-colors duration-150 hover:text-[var(--sc-ink)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Reset
                    </button>
                  </div>

                  <div className="mt-6 space-y-4">
                    <div className="ml-auto max-w-md rounded-[12px] bg-[var(--sc-raised)] px-4 py-3 text-sm font-medium text-[var(--sc-ink)]">
                      {activeFaq.question}
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--sc-accent)] text-[var(--sc-accent-ink)]">
                        <MessageSquare className="h-4 w-4" strokeWidth={1.5} />
                      </div>
                      <div className="rounded-[12px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-4 py-3.5 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                        {activeFaq.answer}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-8 flex items-center justify-between border-t border-[var(--sc-hairline)] pt-4 text-xs text-[var(--sc-ink-muted)]">
                  <span>Need help with your cohort or track?</span>
                  <button
                    type="button"
                    onClick={() => onScrollTo('contact')}
                    className="font-medium text-[var(--sc-accent)] hover:underline"
                  >
                    Message our team
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Beat 7: Spotlight + Magnetic Commitment Band */}
      <section
        data-sc-spotlight
        className="overflow-hidden border-b border-[var(--sc-hairline)] bg-[var(--sc-canvas)] py-20 sm:py-28"
      >
        <div
          data-sc-in
          data-sc-stagger="60"
          className="relative z-10 mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-4 sm:px-6 lg:flex-row lg:items-center lg:px-8"
        >
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)] sm:text-4xl">
              Ready to step onto the competition floor
            </h2>
            <p className="mt-3 text-base text-[var(--sc-ink-soft)]">
              Create your account to start with AI Robotics &amp; Electronics Level II or register
              for the next eROBOLUTION qualifying round.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-sc-magnet="0.24"
              onClick={onStartTrial}
              className="h-12 rounded-[10px] bg-[var(--sc-accent)] px-6 text-sm font-medium text-[var(--sc-accent-ink)] shadow-[var(--sc-e2)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
            >
              Start free trial
            </button>
            <button
              type="button"
              onClick={() => onScrollTo('contact')}
              className="h-12 rounded-[10px] border border-[var(--sc-hairline-strong)] bg-[var(--sc-surface)] px-5 text-sm font-medium text-[var(--sc-ink)] transition-colors duration-150 hover:bg-[var(--sc-raised)]"
            >
              Contact our team
            </button>
          </div>
        </div>
      </section>

      {/* Slide 09: Contact Section */}
      <section
        id="contact"
        data-sc-act="flow"
        className="cinematic-slide border-b border-[var(--sc-hairline)] bg-[var(--sc-surface)] py-20 sm:py-24 lg:flex lg:min-h-[100svh] lg:flex-col lg:justify-center"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div
            data-sc-in
            data-sc-stagger="60"
            className="grid grid-cols-1 gap-8 lg:grid-cols-12"
          >
            {/* Left Info Card */}
            <div className="flex flex-col justify-between rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-6 sm:p-8 lg:col-span-5">
              <div>
                <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--sc-ink-muted)] tabular-nums">
                  09 / Finish
                </span>
                <h2 className="font-display text-3xl font-medium tracking-tight text-[var(--sc-ink)]">
                  Talk with the EIRA team
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--sc-ink-soft)]">
                  Reach our Makati engineering and academic team for course guidance, school
                  partnerships, or competition inquiries.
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
                          className="font-medium text-[var(--sc-ink)] hover:underline"
                        >
                          erovoutika@gmail.com
                        </a>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyEmail}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-2.5 text-xs font-medium text-[var(--sc-ink-soft)] transition-colors duration-150 hover:border-[var(--sc-hairline-strong)] hover:text-[var(--sc-ink)]"
                    >
                      {copiedEmail ? (
                        <Check className="h-3.5 w-3.5 text-[#4cc38a]" strokeWidth={1.5} />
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
                      <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-[var(--sc-ink)] tabular-nums">
                        <a href="tel:09061497307" className="hover:underline">
                          09061497307
                        </a>
                        <a href="tel:09653546415" className="hover:underline">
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
                        className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--sc-accent)] hover:underline"
                      >
                        Open in Google Maps
                        <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex items-center gap-2 border-t border-[var(--sc-hairline)] pt-5 text-xs text-[var(--sc-ink-muted)]">
                <span className="h-2 w-2 rounded-full bg-[#4cc38a]" />
                Available Monday to Saturday during business hours
              </div>
            </div>

            {/* Right Form */}
            <div className="rounded-[16px] border border-[var(--sc-hairline)] bg-[var(--sc-canvas)] p-6 sm:p-8 lg:col-span-7">
              <h3 className="font-display text-xl font-medium text-[var(--sc-ink)]">
                Send a message
              </h3>

              {submittedRef ? (
                <div className="mt-6 rounded-[12px] border border-[#4cc38a]/40 bg-[#4cc38a]/10 p-6">
                  <div className="font-mono text-xs text-[#4cc38a]">Reference {submittedRef}</div>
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
                      className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--sc-accent)] px-4 text-xs font-medium text-[var(--sc-accent-ink)]"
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
                      className="h-9 rounded-[8px] border border-[var(--sc-hairline-strong)] px-4 text-xs font-medium text-[var(--sc-ink)]"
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
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="Juan"
                        className="h-10 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 text-sm text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none"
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
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Dela Cruz"
                        className="h-10 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 text-sm text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none"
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
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@school.edu.ph"
                        className="h-10 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 text-sm text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="contact-topic"
                        className="mb-1.5 block text-xs font-medium text-[var(--sc-ink-soft)]"
                      >
                        Topic
                      </label>
                      <select
                        id="contact-topic"
                        value={selectedTopic}
                        onChange={(e) => onTopicChange(e.target.value)}
                        className="h-10 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 text-sm text-[var(--sc-ink)] focus:border-[var(--sc-accent)] focus:outline-none"
                      >
                        {CONTACT_TOPICS.map((topic) => (
                          <option key={topic} value={topic}>
                            {topic}
                          </option>
                        ))}
                      </select>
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
                      className="w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3.5 py-2.5 text-sm text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-[var(--sc-accent)] px-6 text-sm font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)] active:scale-[0.98]"
                  >
                    <Send className="h-4 w-4" strokeWidth={1.5} />
                    Send message
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[var(--sc-canvas)] py-14 text-[var(--sc-ink-soft)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
            <div className="md:col-span-4">
              <img
                src={
                  darkMode
                    ? 'https://eira.erovoutika.ph/eiraLogoWhite.png'
                    : 'https://eira.erovoutika.ph/eiralogo.png'
                }
                alt="EIRA Academy"
                className="h-7 w-auto object-contain"
              />
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-[var(--sc-ink-muted)]">
                Erovoutika International Academy: microcredentials, hands-on robotics labs, and
                national STEM competitions.
              </p>
              <p className="mt-3 text-xs text-[var(--sc-ink-soft)]">
                CompTIA Authorized Training Center
              </p>
            </div>

            <div className="md:col-span-2">
              <h4 className="font-display text-sm font-medium text-[var(--sc-ink)]">Explore</h4>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('certifications')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    Certifications
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('training')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    Training Courses
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('review')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    Online Review
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('competitions')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    Competitions
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onScrollTo('about')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    About Us
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3">
              <h4 className="font-display text-sm font-medium text-[var(--sc-ink)]">
                Top Categories
              </h4>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('certifications', 'Robotics')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    Robotics &amp; Automation
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('certifications', 'AI')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    AI &amp; Machine Learning
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('review', 'Electronics')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    Electronics &amp; ECT Review
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('certifications', 'AI')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
                  >
                    Cybersecurity
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateProgram('competitions')}
                    className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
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
              <form onSubmit={handleNewsletter} className="mt-3 flex gap-2">
                <input
                  type="email"
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="Email address"
                  aria-label="Newsletter email address"
                  className="h-9 w-full rounded-[8px] border border-[var(--sc-hairline)] bg-[var(--sc-surface)] px-3 text-xs text-[var(--sc-ink)] placeholder:text-[var(--sc-ink-muted)] focus:border-[var(--sc-accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-9 shrink-0 rounded-[8px] bg-[var(--sc-accent)] px-3.5 text-xs font-medium text-[var(--sc-accent-ink)] transition-colors duration-150 hover:bg-[var(--sc-accent-hover)]"
                >
                  Subscribe
                </button>
              </form>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-[var(--sc-hairline)] pt-6 text-xs text-[var(--sc-ink-muted)] sm:flex-row sm:items-center">
            <p>© 2026 Erovoutika International Academy. All rights reserved.</p>
            <div className="flex flex-wrap gap-5">
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('terms')}
                className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
              >
                Terms of Service
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('cookies')}
                className="transition-colors duration-150 hover:text-[var(--sc-ink)]"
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
