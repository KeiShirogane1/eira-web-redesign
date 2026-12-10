import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  Smartphone,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { formatPHP } from '../services/eiraApi';
import type { PaymentMethod, PaymentOrder } from '../types/eira';

const EROVOUTIKA_EMAIL = 'erovoutika@gmail.com';

type PrimaryRail = 'ewallet_app' | 'card' | 'online_bank';
type ManualChannel = 'instapay_qr_manual' | 'gcash_qr_manual' | 'maya_qr_manual' | 'bank_manual';

const MANUAL_QR_OPTIONS: {
  id: ManualChannel;
  name: string;
  accountName: string;
  accountNo: string;
  note: string;
}[] = [
  {
    id: 'instapay_qr_manual',
    name: 'InstaPay / QRPh',
    accountName: 'Erovoutika Robotics & Automation Solutions',
    accountNo: 'QRPh · Works with BPI, BDO, UnionBank, GCash, Maya',
    note: 'Scan with any Philippine bank or e-wallet app',
  },
  {
    id: 'gcash_qr_manual',
    name: 'GCash Manual QR',
    accountName: 'Erovoutika Robotics & Automation Solutions',
    accountNo: '0917-842-EIRA (GCash Direct)',
    note: 'Send directly when GCash express checkout is down',
  },
  {
    id: 'maya_qr_manual',
    name: 'Maya Manual QR',
    accountName: 'Erovoutika International Academy',
    accountNo: '0918-514-EIRA (Maya Direct)',
    note: 'Send directly via Maya QR or mobile number',
  },
  {
    id: 'bank_manual',
    name: 'BDO / BPI Over-the-Counter',
    accountName: 'Erovoutika Robotics & Automation Solutions',
    accountNo: 'BDO 0078-4410-29 · BPI 0041-2948-11',
    note: 'Bank deposit or direct fund transfer',
  },
];

/** Pure inline SVG QR code for Option 2 Manual QR fallback (0 external requests) */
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
    <div className="flex flex-col items-center rounded-xl border border-[var(--eira-hairline-strong)] bg-white p-3 text-[#0d1f3c]">
      <svg viewBox="0 0 190 190" className="h-32 w-32" role="img" aria-label={`Manual QR code for ${label}`}>
        {cells.map((bit, i) => {
          if (!bit) return null;
          return <rect key={i} x={(i % size) * 10} y={Math.floor(i / size) * 10} width="9" height="9" rx="1.2" fill="#0d1f3c" />;
        })}
      </svg>
      <span className="mt-1.5 font-mono text-[10px] font-semibold tracking-wide text-[#0d1f3c]">{label}</span>
    </div>
  );
}

function createSampleReceiptDataUrl(refText: string, amountText: string, channelLabel: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220" viewBox="0 0 420 220">
    <rect width="420" height="220" rx="12" fill="#f7faff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="0" y="0" width="420" height="44" rx="12" fill="#0d1f3c"/>
    <text x="20" y="28" fill="#ffffff" font-family="sans-serif" font-size="13" font-weight="bold">MANUAL QR RECEIPT — ${channelLabel}</text>
    <text x="20" y="82" fill="#0d1f3c" font-family="monospace" font-size="15" font-weight="bold">Amount Paid: ${amountText}</text>
    <text x="20" y="112" fill="#3b5274" font-family="monospace" font-size="13">Ref No: ${refText}</text>
    <text x="20" y="140" fill="#3b5274" font-family="sans-serif" font-size="12">Recipient: Erovoutika Robotics &amp; Automation Solutions</text>
    <text x="20" y="178" fill="#0f766e" font-family="sans-serif" font-size="12" font-weight="bold">UPLOADED FOR MANUAL VERIFICATION</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function PaymentCheckoutModal() {
  const {
    state,
    checkoutTarget,
    closeCheckout,
    submitPaymentReceipt,
    completeInstantPayment,
    confirmPaymentOrder,
  } = usePortal();

  useBodyScrollLock(Boolean(checkoutTarget));

  const panelRef = useRef<HTMLDivElement | null>(null);
  const [gatewayDown, setGatewayDown] = useState(false);
  const [optionMode, setOptionMode] = useState<'online' | 'manual_qr'>('online');

  // Option 1: Direct Online Checkout state
  const [primaryRail, setPrimaryRail] = useState<PrimaryRail>('ewallet_app');
  const [walletApp, setWalletApp] = useState<'gcash_app' | 'maya_app'>('gcash_app');
  const [bankApp, setBankApp] = useState<'BPI Online' | 'UnionBank' | 'BDO Online'>('BPI Online');
  const [cardHolder, setCardHolder] = useState(state.profile.fullName);
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [redirectHandoff, setRedirectHandoff] = useState<string | null>(null);

  // Option 2: Manual QR & Receipt Upload state
  const [manualChannel, setManualChannel] = useState<ManualChannel>('instapay_qr_manual');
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
      setRedirectHandoff(null);
      setTransactionRef('');
      setReceiptDataUrl('');
      setReceiptFileName('');
      return;
    }

    setSenderName(state.profile.fullName);
    setCardHolder(state.profile.fullName);
    const existing = state.paymentOrders.find(
      (o) => o.courseId === checkoutTarget.courseId && o.status !== 'rejected'
    );
    if (existing) setActiveOrderId(existing.id);

    // Focus modal container on open
    panelRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCheckout();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [checkoutTarget, state.profile.fullName]);

  // Auto-switch to Option 2 (Manual QR) when online gateways are simulated as Down
  useEffect(() => {
    if (gatewayDown) {
      setOptionMode('manual_qr');
      setRedirectHandoff(null);
    }
  }, [gatewayDown]);

  if (!checkoutTarget) return null;

  const liveOrder: PaymentOrder | undefined = activeOrderId
    ? state.paymentOrders.find((o) => o.id === activeOrderId)
    : undefined;

  const selectedManual =
    MANUAL_QR_OPTIONS.find((m) => m.id === manualChannel) ?? MANUAL_QR_OPTIONS[0];

  const cardBrand = cardNumber.startsWith('4')
    ? 'Visa'
    : cardNumber.startsWith('5')
      ? 'Mastercard'
      : 'Card';

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Upload a PNG, JPG, or WebP screenshot of your receipt.');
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
    const sampleRef = transactionRef.trim() || `IP-${Math.floor(100000000 + Math.random() * 900000000)}`;
    setTransactionRef(sampleRef);
    setReceiptDataUrl(
      createSampleReceiptDataUrl(sampleRef, formatPHP(checkoutTarget.amount), selectedManual.name)
    );
    setReceiptFileName(`receipt-${sampleRef}.svg`);
    setError(null);
  };

  const handleOnlinePay = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (primaryRail === 'card') {
      const digits = cardNumber.replace(/\D/g, '');
      if (!cardHolder.trim() || digits.length < 16 || cardExpiry.length < 5 || cardCvc.length < 3) {
        setError('Complete cardholder name, 16-digit mock card number, MM/YY, and CVC (or click "Fill test card").');
        return;
      }
      const created = completeInstantPayment({
        courseId: checkoutTarget.catalogCourseId ?? checkoutTarget.courseId,
        courseTitle: checkoutTarget.courseTitle,
        amount: checkoutTarget.amount,
        method: 'credit_card',
        payerLabel: `${cardHolder.trim()} (${cardBrand} •••• ${digits.slice(-4)})`,
      });
      setActiveOrderId(created.id);
      return;
    }

    if (primaryRail === 'ewallet_app') {
      const appLabel = walletApp === 'gcash_app' ? 'GCash' : 'Maya';
      setRedirectHandoff(appLabel);
      return;
    }

    setRedirectHandoff(bankApp);
  };

  const handleFinishAppHandoff = () => {
    const methodUsed: PaymentMethod =
      primaryRail === 'ewallet_app' ? walletApp : 'online_banking';
    const created = completeInstantPayment({
      courseId: checkoutTarget.catalogCourseId ?? checkoutTarget.courseId,
      courseTitle: checkoutTarget.courseTitle,
      amount: checkoutTarget.amount,
      method: methodUsed,
      payerLabel: `${state.profile.fullName} (${redirectHandoff ?? 'Online App'})`,
    });
    setRedirectHandoff(null);
    setActiveOrderId(created.id);
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!senderName.trim()) {
      setError('Enter the sender name shown on your receipt.');
      return;
    }
    if (!transactionRef.trim()) {
      setError('Enter the transaction or reference number.');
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
      method: manualChannel,
      channelUsed: 'manual_fallback',
      senderName,
      transactionRef,
      receiptDataUrl,
      receiptFileName,
    });
    setActiveOrderId(created.id);
  };

  const buildMailtoHref = (ord: PaymentOrder) => {
    const subject = encodeURIComponent(
      `[EIRA Manual Payment Verification] ${ord.referenceCode} — ${ord.courseTitle}`
    );
    const body = encodeURIComponent(
      `Hello Erovoutika Billing Team,\n\nI submitted a manual QR/transfer payment for verification:\n\n` +
        `- Order Reference: ${ord.referenceCode}\n` +
        `- Course: ${ord.courseTitle}\n` +
        `- Amount: ${formatPHP(ord.amount)}\n` +
        `- Channel: ${ord.method.replace(/_/g, ' ').toUpperCase()}\n` +
        `- Sender Name: ${ord.senderName}\n` +
        `- Transaction Ref #: ${ord.transactionRef}\n` +
        `- Student Account: ${ord.studentName} (${ord.studentEmail})\n` +
        `- Receipt File: ${ord.receiptFileName} (please attach screenshot before sending)\n\nThank you!`
    );
    return `mailto:${EROVOUTIKA_EMAIL}?subject=${subject}&body=${body}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center touch-none overscroll-none bg-[#071021]/75 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      {/* Modal Sheet — mobile bottom sheet, desktop centered dialog; only X / Escape closes */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className="flex max-h-[92svh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] shadow-2xl focus:outline-none sm:max-h-[88vh] sm:rounded-2xl"
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--eira-hairline)] bg-[var(--eira-surface)] px-5 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[var(--eira-blue)]">EIRA Secure Checkout</p>
            <h2 id="checkout-modal-title" className="truncate font-display text-base font-semibold text-[var(--eira-ink)] sm:text-lg">
              {checkoutTarget.courseTitle}
            </h2>
            <p className="tabular-nums mt-0.5 font-mono text-xs text-[var(--eira-ink-muted)]">
              Total due: <strong className="text-[var(--eira-ink)]">{formatPHP(checkoutTarget.amount)}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={closeCheckout}
            aria-label="Close payment modal"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--eira-hairline)] text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)] hover:text-[var(--eira-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Interior (strictly isolated from background page) */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {/* STAGE 3: Order Confirmed or Waiting for Erovoutika Verification */}
          {liveOrder ? (
            <div className="space-y-4">
              {liveOrder.status === 'confirmed' ? (
                <div className="rounded-xl border border-[var(--eira-success)]/35 bg-[var(--eira-success-soft)] p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--eira-success)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Payment confirmed — course unlocked
                  </div>
                  <p className="mt-1 text-xs text-[var(--eira-ink-soft)]">
                    Reference <code className="font-mono font-semibold">{liveOrder.referenceCode}</code> is verified.{' '}
                    <strong>{liveOrder.courseTitle}</strong> is now active in your Classrooms workspace.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--eira-warn)]/35 bg-[var(--eira-warn-soft)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--eira-warn)]">
                      <Clock className="h-4 w-4 shrink-0" />
                      Waiting for Erovoutika confirmation
                    </span>
                    <span className="font-mono text-xs font-semibold text-[var(--eira-warn)]">
                      {liveOrder.referenceCode}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--eira-ink-soft)]">
                    Your manual QR receipt has been logged. Send a copy to{' '}
                    <code className="font-mono font-semibold">{EROVOUTIKA_EMAIL}</code> — once confirmed on the
                    Erovoutika verifier side, your enrollment unlocks automatically.
                  </p>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-12">
                <dl className="space-y-2 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/60 p-4 text-xs sm:col-span-7">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--eira-ink-muted)]">Channel</dt>
                    <dd className="text-right font-medium text-[var(--eira-ink)]">
                      {liveOrder.method.replace(/_/g, ' ').toUpperCase()}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--eira-ink-muted)]">Payer</dt>
                    <dd className="text-right font-medium text-[var(--eira-ink)]">{liveOrder.senderName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--eira-ink-muted)]">Ref #</dt>
                    <dd className="font-mono text-[var(--eira-ink)]">{liveOrder.transactionRef}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--eira-ink-muted)]">Amount</dt>
                    <dd className="tabular-nums font-mono font-semibold text-[var(--eira-ink)]">
                      {formatPHP(liveOrder.amount)}
                    </dd>
                  </div>
                </dl>

                {liveOrder.receiptDataUrl && (
                  <div className="overflow-hidden rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/60 p-2 sm:col-span-5">
                    <p className="mb-1.5 truncate text-[11px] text-[var(--eira-ink-muted)]">
                      Receipt: {liveOrder.receiptFileName}
                    </p>
                    <img
                      src={liveOrder.receiptDataUrl}
                      alt="Uploaded payment receipt preview"
                      className="h-28 w-full rounded object-cover"
                    />
                  </div>
                )}
              </div>

              {liveOrder.status === 'pending_verification' ? (
                <div className="flex flex-col gap-2 border-t border-[var(--eira-hairline)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <a
                    href={buildMailtoHref(liveOrder)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Send receipt to {EROVOUTIKA_EMAIL}
                  </a>
                  <button
                    type="button"
                    onClick={() => confirmPaymentOrder(liveOrder.id)}
                    className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[var(--eira-success)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Simulate Erovoutika confirmation
                  </button>
                </div>
              ) : (
                <div className="flex justify-end border-t border-[var(--eira-hairline)] pt-4">
                  <button
                    type="button"
                    onClick={closeCheckout}
                    className="min-h-[42px] w-full cursor-pointer rounded-lg bg-[var(--eira-accent)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)] sm:w-auto"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          ) : redirectHandoff ? (
            /* DIRECT MOBILE APP / ONLINE BANK REDIRECT HANDOFF SCREEN */
            <div className="space-y-4 py-2">
              <div className="rounded-xl border border-[var(--eira-blue)]/35 bg-[var(--eira-blue-soft)]/50 p-5 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--eira-surface)] text-[var(--eira-blue)] shadow-xs">
                  <ExternalLink className="h-5 w-5" />
                </div>
                <h3 className="mt-3 font-display text-base font-semibold text-[var(--eira-ink)]">
                  Continue in {redirectHandoff}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-[var(--eira-ink-soft)]">
                  On a phone, this opens the <strong>{redirectHandoff}</strong> app directly via secure checkout link for{' '}
                  <strong className="font-mono">{formatPHP(checkoutTarget.amount)}</strong> — no QR scanning needed.
                </p>

                <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleFinishAppHandoff}
                    className="min-h-[44px] cursor-pointer rounded-lg bg-[var(--eira-accent)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--eira-accent-hover)]"
                  >
                    Authorize &amp; complete {redirectHandoff} payment
                  </button>
                  <button
                    type="button"
                    onClick={() => setRedirectHandoff(null)}
                    className="min-h-[44px] cursor-pointer rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-4 py-2.5 text-xs font-medium text-[var(--eira-ink-soft)]"
                  >
                    Back to payment options
                  </button>
                </div>
              </div>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setRedirectHandoff(null);
                    setOptionMode('manual_qr');
                  }}
                  className="cursor-pointer text-xs font-medium text-[var(--eira-blue)] hover:underline"
                >
                  {redirectHandoff} app not opening? Switch to 2nd Option (Manual QR &amp; Receipt)
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top 2-Mode Switcher: Option 1 Online Direct vs Option 2 Manual QR */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-canvas)] p-1">
                <button
                  type="button"
                  disabled={gatewayDown}
                  onClick={() => {
                    setOptionMode('online');
                    setError(null);
                  }}
                  className={`min-h-[40px] cursor-pointer rounded-lg px-2 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                    optionMode === 'online'
                      ? 'bg-[var(--eira-surface)] text-[var(--eira-ink)] shadow-xs'
                      : 'text-[var(--eira-ink-muted)] hover:text-[var(--eira-ink)]'
                  }`}
                >
                  1. Instant Online Pay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOptionMode('manual_qr');
                    setError(null);
                  }}
                  className={`min-h-[40px] cursor-pointer rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                    optionMode === 'manual_qr'
                      ? 'bg-[var(--eira-surface)] text-[var(--eira-ink)] shadow-xs'
                      : 'text-[var(--eira-ink-muted)] hover:text-[var(--eira-ink)]'
                  }`}
                >
                  2. Manual QR &amp; Receipt
                </button>
              </div>

              {/* Gateway Outage Test Switch */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/65 px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 text-[var(--eira-ink-soft)]">
                  <WifiOff className="h-3.5 w-3.5 text-[var(--eira-ink-muted)]" />
                  <span>Test outage: GCash / Maya / Card gateway down</span>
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
                  {gatewayDown ? 'Online Down → 2nd Option' : 'Online Active'}
                </button>
              </div>

              {gatewayDown && (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--eira-warn)]/40 bg-[var(--eira-warn-soft)] px-3.5 py-2.5 text-xs text-[var(--eira-warn)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    <strong>Online payment gateways are temporarily unavailable.</strong> Use{' '}
                    <strong>Option 2 (Manual QR &amp; Receipt)</strong> below so Erovoutika can confirm manually.
                  </p>
                </div>
              )}

              {/* OPTION 1: INSTANT ONLINE CHECKOUT (Direct App Link, Credit/Debit Card, Online Bank — NO QR) */}
              {optionMode === 'online' && !gatewayDown && (
                <form onSubmit={handleOnlinePay} className="space-y-4">
                  {/* Rail Selector */}
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'ewallet_app', label: 'E-Wallet App', icon: Smartphone },
                        { id: 'card', label: 'Credit / Debit', icon: CreditCard },
                        { id: 'online_bank', label: 'Online Bank', icon: Building2 },
                      ] as const
                    ).map((rail) => {
                      const Icon = rail.icon;
                      const active = primaryRail === rail.id;
                      return (
                        <button
                          key={rail.id}
                          type="button"
                          onClick={() => {
                            setPrimaryRail(rail.id);
                            setError(null);
                          }}
                          className={`flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[var(--eira-blue)] bg-[var(--eira-blue-soft)]/60 text-[var(--eira-ink)]'
                              : 'border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 text-[var(--eira-ink-soft)] hover:border-[var(--eira-hairline-strong)]'
                          }`}
                        >
                          <Icon className={`h-4 w-4 ${active ? 'text-[var(--eira-blue)]' : 'text-[var(--eira-ink-muted)]'}`} />
                          <span>{rail.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Rail A: Direct E-Wallet App Link */}
                  {primaryRail === 'ewallet_app' && (
                    <div className="space-y-3 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 p-4">
                      <p className="text-xs font-medium text-[var(--eira-ink)]">
                        Opens directly in your e-wallet app via secure checkout link
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {(
                          [
                            { id: 'gcash_app', name: 'GCash', note: 'Direct app link' },
                            { id: 'maya_app', name: 'Maya', note: 'Direct app link' },
                          ] as const
                        ).map((w) => (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => setWalletApp(w.id)}
                            className={`flex min-h-[56px] cursor-pointer flex-col items-start justify-center rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                              walletApp === w.id
                                ? 'border-[var(--eira-blue)] bg-[var(--eira-surface)] shadow-xs'
                                : 'border-[var(--eira-hairline)] bg-[var(--eira-surface)]/50'
                            }`}
                          >
                            <span className="text-sm font-semibold text-[var(--eira-ink)]">{w.name}</span>
                            <span className="text-[11px] text-[var(--eira-ink-muted)]">{w.note}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Rail B: Credit / Debit Card */}
                  {primaryRail === 'card' && (
                    <div className="space-y-3 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--eira-ink)]">
                          <Lock className="h-3.5 w-3.5 text-[var(--eira-success)]" />
                          Visa / Mastercard / JCB (Mock prototype)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCardHolder(state.profile.fullName);
                            setCardNumber('4242 4242 4242 4242');
                            setCardExpiry('08/29');
                            setCardCvc('424');
                            setError(null);
                          }}
                          className="cursor-pointer text-[11px] font-semibold text-[var(--eira-blue)] hover:underline"
                        >
                          Fill test card
                        </button>
                      </div>

                      <div>
                        <label htmlFor="card-holder" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                          Cardholder name
                        </label>
                        <input
                          id="card-holder"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value)}
                          placeholder="Name on card"
                          className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2.5 text-xs text-[var(--eira-ink)]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <label htmlFor="card-num" className="text-xs font-medium text-[var(--eira-ink-soft)]">
                            Card number
                          </label>
                          <span className="font-mono text-[11px] text-[var(--eira-ink-muted)]">{cardBrand}</span>
                        </div>
                        <input
                          id="card-num"
                          inputMode="numeric"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                          placeholder="4242 4242 4242 4242"
                          className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2.5 font-mono text-xs text-[var(--eira-ink)]"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="card-exp" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                            Expiry (MM/YY)
                          </label>
                          <input
                            id="card-exp"
                            inputMode="numeric"
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                            placeholder="08/29"
                            className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2.5 font-mono text-xs text-[var(--eira-ink)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="card-cvc" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                            CVC
                          </label>
                          <input
                            id="card-cvc"
                            inputMode="numeric"
                            maxLength={4}
                            value={cardCvc}
                            onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="424"
                            className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2.5 font-mono text-xs text-[var(--eira-ink)]"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-[var(--eira-ink-muted)]">
                        Prototype form only — never enter real credit or debit card details.
                      </p>
                    </div>
                  )}

                  {/* Rail C: Online Banking Direct */}
                  {primaryRail === 'online_bank' && (
                    <div className="space-y-3 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 p-4">
                      <p className="text-xs font-medium text-[var(--eira-ink)]">
                        Direct online banking login (no QR screenshot needed)
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(['BPI Online', 'UnionBank', 'BDO Online'] as const).map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setBankApp(b)}
                            className={`min-h-[48px] cursor-pointer rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                              bankApp === b
                                ? 'border-[var(--eira-blue)] bg-[var(--eira-surface)] text-[var(--eira-ink)]'
                                : 'border-[var(--eira-hairline)] bg-[var(--eira-surface)]/50 text-[var(--eira-ink-soft)]'
                            }`}
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {error && <p className="text-xs text-[var(--eira-danger)]">{error}</p>}

                  <button
                    type="submit"
                    className="min-h-[46px] w-full cursor-pointer rounded-xl bg-[var(--eira-accent)] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)]"
                  >
                    {primaryRail === 'card'
                      ? `Pay ${formatPHP(checkoutTarget.amount)} by Card`
                      : primaryRail === 'ewallet_app'
                        ? `Open ${walletApp === 'gcash_app' ? 'GCash' : 'Maya'} & pay ${formatPHP(checkoutTarget.amount)}`
                        : `Continue to ${bankApp} (${formatPHP(checkoutTarget.amount)})`}
                  </button>
                </form>
              )}

              {/* OPTION 2: MANUAL QR & RECEIPT VERIFICATION (2ND OPTION ONLY) */}
              {optionMode === 'manual_qr' && (
                <form onSubmit={handleManualSubmit} className="space-y-4">
                  <div>
                    <p className="text-xs font-semibold text-[var(--eira-ink)]">
                      Select manual QR / transfer channel (2nd option)
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {MANUAL_QR_OPTIONS.map((opt) => {
                        const active = manualChannel === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setManualChannel(opt.id)}
                            className={`flex min-h-[54px] cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                              active
                                ? 'border-[var(--eira-blue)] bg-[var(--eira-blue-soft)]/55'
                                : 'border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/50 hover:border-[var(--eira-hairline-strong)]'
                            }`}
                          >
                            <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[var(--eira-blue)]" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[var(--eira-ink)]">{opt.name}</p>
                              <p className="mt-0.5 text-[11px] text-[var(--eira-ink-muted)]">{opt.note}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* QR Code + Account Box */}
                  <div className="flex flex-col items-center gap-4 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/60 p-4 sm:flex-row sm:items-start">
                    <InlinePaymentQr label={selectedManual.name.toUpperCase()} />
                    <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                      <p className="font-semibold text-[var(--eira-ink)]">{selectedManual.name}</p>
                      <p className="text-[var(--eira-ink-soft)]">
                        Account: <strong className="text-[var(--eira-ink)]">{selectedManual.accountName}</strong>
                      </p>
                      <p className="font-mono text-[var(--eira-ink)]">{selectedManual.accountNo}</p>
                      <p className="tabular-nums font-mono text-[var(--eira-ink-soft)]">
                        Exact amount:{' '}
                        <strong className="text-[var(--eira-ink)]">{formatPHP(checkoutTarget.amount)}</strong>
                      </p>
                      <p className="pt-1 text-[11px] text-[var(--eira-ink-muted)]">
                        After paying, upload your screenshot receipt below. Erovoutika verifies manually via{' '}
                        <code className="font-mono">{EROVOUTIKA_EMAIL}</code> and unlocks your course.
                      </p>
                    </div>
                  </div>

                  {/* Receipt Inputs */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="m-sender" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                        Sender name
                      </label>
                      <input
                        id="m-sender"
                        required
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2.5 text-xs text-[var(--eira-ink)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="m-ref" className="block text-xs font-medium text-[var(--eira-ink-soft)]">
                        Reference / Transaction #
                      </label>
                      <input
                        id="m-ref"
                        required
                        value={transactionRef}
                        onChange={(e) => setTransactionRef(e.target.value)}
                        placeholder="e.g. IP-904821734"
                        className="mt-1 w-full rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/70 px-3 py-2.5 font-mono text-xs text-[var(--eira-ink)]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="m-file" className="text-xs font-medium text-[var(--eira-ink-soft)]">
                        Screenshot receipt (PNG / JPG)
                      </label>
                      <button
                        type="button"
                        onClick={handleAttachSample}
                        className="cursor-pointer text-[11px] font-semibold text-[var(--eira-blue)] hover:underline"
                      >
                        Attach sample receipt (demo)
                      </button>
                    </div>
                    <div className="mt-1.5 flex flex-col gap-3 rounded-lg border border-dashed border-[var(--eira-hairline-strong)] bg-[var(--eira-canvas)]/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <label htmlFor="m-file" className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-medium text-[var(--eira-ink)]">
                        <Upload className="h-4 w-4 text-[var(--eira-blue)]" />
                        <span>{receiptFileName || 'Choose screenshot image...'}</span>
                        <input
                          id="m-file"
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

                  {error && <p className="text-xs text-[var(--eira-danger)]">{error}</p>}

                  <button
                    type="submit"
                    className="min-h-[46px] w-full cursor-pointer rounded-xl bg-[var(--eira-accent)] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--eira-accent-hover)]"
                  >
                    Submit manual QR receipt for verification
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
