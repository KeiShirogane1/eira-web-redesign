import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Mail,
  QrCode,
  ShieldCheck,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { formatPHP } from '../services/eiraApi';
import type { PaymentMethod, PaymentOrder } from '../types/eira';

const EROVOUTIKA_EMAIL = 'erovoutika@gmail.com';

const PAYMENT_CHANNELS: {
  id: PaymentMethod;
  name: string;
  accountName: string;
  accountNo: string;
  isEwalletGateway: boolean;
  subtitle: string;
}[] = [
  {
    id: 'gcash_qr',
    name: 'GCash QR',
    accountName: 'Erovoutika Robotics & Automation Solutions',
    accountNo: '0917-842-EIRA (GCash Merchant)',
    isEwalletGateway: true,
    subtitle: 'Scan QR or send via GCash Express',
  },
  {
    id: 'maya_qr',
    name: 'Maya QR',
    accountName: 'Erovoutika International Academy',
    accountNo: '0918-514-EIRA (Maya Business)',
    isEwalletGateway: true,
    subtitle: 'Scan QRPh via Maya app',
  },
  {
    id: 'bank_qr',
    name: 'Bank InstaPay QR',
    accountName: 'Erovoutika Robotics & Automation Solutions',
    accountNo: 'BPI 0041-2948-11 / BDO 0078-4410-29',
    isEwalletGateway: false,
    subtitle: 'Direct InstaPay / PESONet QR',
  },
  {
    id: 'manual_transfer',
    name: 'Manual Payment (2nd Option)',
    accountName: 'Erovoutika Robotics & Automation Solutions',
    accountNo: 'BDO 0078-4410-29 · Over-the-counter / Direct Transfer',
    isEwalletGateway: false,
    subtitle: 'Always available if GCash/Maya gateway is down',
  },
];

/** Pure inline SVG QR placeholder (0 external requests, instant render) */
function InlinePaymentQr({ label }: { label: string }) {
  const cells = [
    1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1,
    1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 1,
    1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1,
    1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1,
    1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1,
    1, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1,
    1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0,
    1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1,
    0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0,
    1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1,
    0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0,
    1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1, 1, 0, 1, 0, 1,
    1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1, 0,
    1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1,
    1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 1,
    1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 1, 0,
    1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1,
    1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1,
  ];
  const size = 19;
  return (
    <div className="flex flex-col items-center rounded-lg border border-[var(--eira-hairline-strong)] bg-white p-3 text-[#0d1f3c]">
      <svg viewBox="0 0 190 190" className="h-32 w-32" role="img" aria-label={`Payment QR code for ${label}`}>
        {cells.map((bit, i) => {
          if (!bit) return null;
          const x = (i % size) * 10;
          const y = Math.floor(i / size) * 10;
          return <rect key={i} x={x} y={y} width="9" height="9" rx="1.2" fill="#0d1f3c" />;
        })}
      </svg>
      <span className="mt-1.5 font-mono text-[10px] font-semibold tracking-wide text-[#0d1f3c]">
        {label}
      </span>
    </div>
  );
}

/** Generates a lightweight inline SVG data URL for quick mock testing without needing a local image file */
function createSampleReceiptDataUrl(refText: string, amountText: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220" viewBox="0 0 420 220">
    <rect width="420" height="220" rx="12" fill="#f7faff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="0" y="0" width="420" height="44" rx="12" fill="#0d1f3c"/>
    <text x="20" y="28" fill="#ffffff" font-family="sans-serif" font-size="14" font-weight="bold">PAYMENT RECEIPT — EROVOUTIKA</text>
    <text x="20" y="80" fill="#0d1f3c" font-family="monospace" font-size="15" font-weight="bold">Amount Paid: ${amountText}</text>
    <text x="20" y="112" fill="#3b5274" font-family="monospace" font-size="13">Ref No: ${refText}</text>
    <text x="20" y="140" fill="#3b5274" font-family="sans-serif" font-size="12">Recipient: Erovoutika Robotics &amp; Automation Solutions</text>
    <text x="20" y="176" fill="#0f766e" font-family="sans-serif" font-size="12" font-weight="bold">STATUS: TRANSFER COMPLETED (MOCK RECEIPT)</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function PaymentCheckoutModal() {
  const {
    state,
    checkoutTarget,
    closeCheckout,
    submitPaymentReceipt,
    confirmPaymentOrder,
  } = usePortal();

  const [gatewayDown, setGatewayDown] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('gcash_qr');
  const [senderName, setSenderName] = useState(state.profile.fullName);
  const [transactionRef, setTransactionRef] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!checkoutTarget) {
      setError(null);
      setActiveOrderId(null);
      setTransactionRef('');
      setReceiptDataUrl('');
      setReceiptFileName('');
      return;
    }
    setSenderName(state.profile.fullName);
    const existing = state.paymentOrders.find(
      (o) => o.courseId === checkoutTarget.courseId && o.status !== 'rejected'
    );
    if (existing) setActiveOrderId(existing.id);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCheckout();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [checkoutTarget, state.profile.fullName]);

  // If user toggles "GCash/Maya gateway down", automatically fall back to Manual Payment
  useEffect(() => {
    if (gatewayDown && (method === 'gcash_qr' || method === 'maya_qr')) {
      setMethod('manual_transfer');
    }
  }, [gatewayDown, method]);

  if (!checkoutTarget) return null;

  const liveOrder: PaymentOrder | undefined = activeOrderId
    ? state.paymentOrders.find((o) => o.id === activeOrderId)
    : undefined;

  const selectedChannel =
    PAYMENT_CHANNELS.find((c) => c.id === method) ?? PAYMENT_CHANNELS[0];

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image screenshot (PNG, JPG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptDataUrl(reader.result);
        setReceiptFileName(file.name);
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAttachSample = () => {
    const sampleRef = transactionRef.trim() || `GC-${Math.floor(100000000 + Math.random() * 900000000)}`;
    setTransactionRef(sampleRef);
    setReceiptDataUrl(createSampleReceiptDataUrl(sampleRef, formatPHP(checkoutTarget.amount)));
    setReceiptFileName(`receipt-${sampleRef}.svg`);
    setError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!senderName.trim()) {
      setError('Enter the account sender name.');
      return;
    }
    if (!transactionRef.trim()) {
      setError('Enter the transaction or reference number from your receipt.');
      return;
    }
    if (!receiptDataUrl) {
      setError('Upload a screenshot of your payment receipt (or click "Attach sample receipt").');
      return;
    }

    const created = submitPaymentReceipt({
      courseId: checkoutTarget.catalogCourseId ?? checkoutTarget.courseId,
      courseTitle: checkoutTarget.courseTitle,
      amount: checkoutTarget.amount,
      method,
      channelUsed: method === 'manual_transfer' || gatewayDown ? 'manual_fallback' : 'qr_gateway',
      senderName,
      transactionRef,
      receiptDataUrl,
      receiptFileName,
    });
    setActiveOrderId(created.id);
  };

  const buildMailtoHref = (ord: PaymentOrder) => {
    const subject = encodeURIComponent(
      `[EIRA Payment Verification] ${ord.referenceCode} — ${ord.courseTitle}`
    );
    const body = encodeURIComponent(
      `Hello Erovoutika Billing Team,\n\nI have submitted my payment for manual verification:\n\n` +
        `- Order Reference: ${ord.referenceCode}\n` +
        `- Course: ${ord.courseTitle}\n` +
        `- Amount: ${formatPHP(ord.amount)}\n` +
        `- Payment Channel: ${ord.method.replace('_', ' ').toUpperCase()} (${ord.channelUsed === 'manual_fallback' ? 'Manual Verification' : 'QR Pay'})\n` +
        `- Sender Name: ${ord.senderName}\n` +
        `- Transaction Ref #: ${ord.transactionRef}\n` +
        `- Student Account: ${ord.studentName} (${ord.studentEmail})\n` +
        `- Receipt File: ${ord.receiptFileName} (please attach screenshot before sending)\n\nThank you!`
    );
    return `mailto:${EROVOUTIKA_EMAIL}?subject=${subject}&body=${body}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#071021]/65 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      onClick={closeCheckout}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--eira-hairline)] pb-4">
          <div>
            <h2 id="checkout-modal-title" className="font-display text-lg font-semibold text-[var(--eira-ink)]">
              Enroll &amp; pay — {checkoutTarget.courseTitle}
            </h2>
            <p className="tabular-nums mt-0.5 font-mono text-xs text-[var(--eira-ink-muted)]">
              Amount due: <strong className="text-[var(--eira-ink)]">{formatPHP(checkoutTarget.amount)}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={closeCheckout}
            aria-label="Close payment modal"
            className="cursor-pointer rounded-md p-1.5 text-[var(--eira-ink-muted)] hover:bg-[var(--eira-raised)] hover:text-[var(--eira-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* STAGE 3: Waiting for Erovoutika Verification OR Confirmed */}
        {liveOrder ? (
          <div className="mt-5 space-y-5">
            {liveOrder.status === 'confirmed' ? (
              <div className="rounded-xl border border-[var(--eira-success)]/35 bg-[var(--eira-success-soft)] p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--eira-success)]">
                  <CheckCircle2 className="h-4 w-4" />
                  Payment confirmed by Erovoutika
                </div>
                <p className="mt-1 text-xs text-[var(--eira-ink-soft)]">
                  Reference <code className="font-mono font-semibold">{liveOrder.referenceCode}</code> has been verified.{' '}
                  <strong>{liveOrder.courseTitle}</strong> is now unlocked in your Classrooms &amp; Continue Learning workspace.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--eira-warn)]/35 bg-[var(--eira-warn-soft)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--eira-warn)]">
                    <Clock className="h-4 w-4" />
                    Waiting for Erovoutika manual verification
                  </span>
                  <span className="font-mono text-xs font-semibold text-[var(--eira-warn)]">
                    {liveOrder.referenceCode}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[var(--eira-ink-soft)]">
                  Your receipt screenshot has been logged. Send a copy to{' '}
                  <code className="font-mono font-semibold">{EROVOUTIKA_EMAIL}</code> — once Erovoutika confirms payment
                  on the verifier side, your course unlocks automatically.
                </p>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-12">
              <dl className="space-y-2 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/60 p-4 text-xs sm:col-span-7">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--eira-ink-muted)]">Channel</dt>
                  <dd className="font-medium text-[var(--eira-ink)]">
                    {liveOrder.method.replace('_', ' ').toUpperCase()}
                    {liveOrder.channelUsed === 'manual_fallback' ? ' (Manual)' : ''}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--eira-ink-muted)]">Sender</dt>
                  <dd className="font-medium text-[var(--eira-ink)]">{liveOrder.senderName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--eira-ink-muted)]">Transaction Ref #</dt>
                  <dd className="font-mono text-[var(--eira-ink)]">{liveOrder.transactionRef}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--eira-ink-muted)]">Amount</dt>
                  <dd className="tabular-nums font-mono font-semibold text-[var(--eira-ink)]">
                    {formatPHP(liveOrder.amount)}
                  </dd>
                </div>
              </dl>

              <div className="overflow-hidden rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/60 p-2 sm:col-span-5">
                <p className="mb-1.5 truncate text-[11px] font-medium text-[var(--eira-ink-muted)]">
                  Receipt: {liveOrder.receiptFileName}
                </p>
                <img
                  src={liveOrder.receiptDataUrl}
                  alt="Uploaded payment receipt preview"
                  className="h-28 w-full rounded object-cover"
                />
              </div>
            </div>

            {liveOrder.status === 'pending_verification' && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--eira-hairline)] pt-4">
                <a
                  href={buildMailtoHref(liveOrder)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Send receipt to {EROVOUTIKA_EMAIL}
                </a>

                <button
                  type="button"
                  onClick={() => confirmPaymentOrder(liveOrder.id)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--eira-success)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Simulate Erovoutika confirmation
                </button>
              </div>
            )}

            {liveOrder.status === 'confirmed' && (
              <div className="flex justify-end border-t border-[var(--eira-hairline)] pt-4">
                <button
                  type="button"
                  onClick={closeCheckout}
                  className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        ) : (
          /* STAGES 1 & 2: Choose Payment + QR / Manual Fallback + Upload Receipt */
          <form onSubmit={handleSubmit} className="mt-4 space-y-5">
            {/* Gateway Outage Demo Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/70 px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-[var(--eira-ink-soft)]">
                <WifiOff className="h-3.5 w-3.5 text-[var(--eira-ink-muted)]" />
                <span>Test fallback: simulate GCash / Maya gateway down</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={gatewayDown}
                onClick={() => setGatewayDown((d) => !d)}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                  gatewayDown
                    ? 'bg-[var(--eira-warn)] text-white'
                    : 'border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)]'
                }`}
              >
                {gatewayDown ? 'Gateway Down (Fallback Active)' : 'Gateway Online'}
              </button>
            </div>

            {gatewayDown && (
              <div className="flex items-start gap-2 rounded-lg border border-[var(--eira-warn)]/40 bg-[var(--eira-warn-soft)] px-3.5 py-2.5 text-xs text-[var(--eira-warn)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  <strong>GCash / Maya gateway is currently unavailable.</strong> Switched automatically to{' '}
                  <strong>Option 2 — Manual Payment Verification</strong>. Pay via bank/direct transfer and upload your
                  screenshot receipt below so Erovoutika can confirm manually.
                </p>
              </div>
            )}

            {/* Step 1: Payment Method Selection */}
            <div>
              <p className="text-xs font-semibold text-[var(--eira-ink)]">1. Choose payment method</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {PAYMENT_CHANNELS.map((ch) => {
                  const unavailable = gatewayDown && ch.isEwalletGateway;
                  const active = method === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      disabled={unavailable}
                      onClick={() => setMethod(ch.id)}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                        active
                          ? 'border-[var(--eira-blue)] bg-[var(--eira-blue-soft)]/60'
                          : 'border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 hover:border-[var(--eira-hairline-strong)]'
                      }`}
                    >
                      {ch.id === 'manual_transfer' ? (
                        <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--eira-accent)]" />
                      ) : (
                        <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[var(--eira-blue)]" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--eira-ink)]">
                          {ch.name}
                          {unavailable && (
                            <span className="ml-1.5 font-normal text-[var(--eira-danger)]">(Down)</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--eira-ink-muted)]">{ch.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Channel QR & Account Details */}
            <div className="flex flex-col items-center gap-4 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/60 p-4 sm:flex-row sm:items-start">
              <InlinePaymentQr label={selectedChannel.name.toUpperCase()} />
              <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                <p className="font-semibold text-[var(--eira-ink)]">{selectedChannel.name} details</p>
                <p className="text-[var(--eira-ink-soft)]">
                  Account name: <strong className="text-[var(--eira-ink)]">{selectedChannel.accountName}</strong>
                </p>
                <p className="font-mono text-[var(--eira-ink)]">{selectedChannel.accountNo}</p>
                <p className="tabular-nums font-mono text-[var(--eira-ink-soft)]">
                  Exact amount: <strong className="text-[var(--eira-ink)]">{formatPHP(checkoutTarget.amount)}</strong>
                </p>
                <p className="pt-1 text-[11px] text-[var(--eira-ink-muted)]">
                  After sending payment, upload your screenshot receipt below. A copy can also be emailed directly to{' '}
                  <code className="font-mono">{EROVOUTIKA_EMAIL}</code> for manual confirmation.
                </p>
              </div>
            </div>

            {/* Step 2: Receipt Upload & Details */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[var(--eira-ink)]">2. Submit screenshot receipt</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="pay-sender" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                    Sender name
                  </label>
                  <input
                    id="pay-sender"
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 text-xs text-[var(--eira-ink)]"
                  />
                </div>
                <div>
                  <label htmlFor="pay-ref" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                    Reference / Transaction #
                  </label>
                  <input
                    id="pay-ref"
                    required
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="e.g. GC-904821734"
                    className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2 font-mono text-xs text-[var(--eira-ink)]"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="pay-receipt-file" className="text-xs font-medium text-[var(--eira-ink-soft)]">
                    Screenshot receipt (PNG / JPG)
                  </label>
                  <button
                    type="button"
                    onClick={handleAttachSample}
                    className="cursor-pointer text-[11px] font-medium text-[var(--eira-blue)] hover:underline"
                  >
                    Attach sample receipt (demo)
                  </button>
                </div>

                <div className="mt-1.5 flex flex-col gap-3 rounded-lg border border-dashed border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <label
                    htmlFor="pay-receipt-file"
                    className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--eira-ink)]"
                  >
                    <Upload className="h-4 w-4 text-[var(--eira-blue)]" />
                    <span>{receiptFileName || 'Choose screenshot image...'}</span>
                    <input
                      id="pay-receipt-file"
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="sr-only"
                    />
                  </label>
                  {receiptDataUrl && (
                    <img
                      src={receiptDataUrl}
                      alt="Receipt thumbnail preview"
                      className="h-12 w-24 rounded border border-[var(--eira-hairline)] object-cover"
                    />
                  )}
                </div>
              </div>
            </div>

            {error && <p className="text-xs text-[var(--eira-danger)]">{error}</p>}

            <div className="flex items-center justify-end gap-2 border-t border-[var(--eira-hairline)] pt-4">
              <button
                type="button"
                onClick={closeCheckout}
                className="cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] px-3.5 py-2 text-xs font-medium text-[var(--eira-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="cursor-pointer rounded-lg bg-[var(--eira-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
              >
                Submit receipt for verification
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
