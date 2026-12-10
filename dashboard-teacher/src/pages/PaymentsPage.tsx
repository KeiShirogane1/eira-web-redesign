import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Mail, Receipt, RefreshCw, XCircle } from 'lucide-react';
import { formatPHP } from '../services/teacherApi';
import { useTeacher } from '../context/TeacherContext';

const SHARED_PAYMENTS_KEY = 'eira_shared_payment_orders_v1';

interface SharedPaymentOrder {
  id: string;
  referenceCode: string;
  courseId: string;
  courseTitle: string;
  amount: number;
  method: string;
  channelUsed: 'qr_gateway' | 'manual_fallback';
  senderName: string;
  transactionRef: string;
  receiptDataUrl: string;
  receiptFileName: string;
  studentName: string;
  studentEmail: string;
  status: 'pending_verification' | 'confirmed' | 'rejected';
  submittedAt: string;
  confirmedAt?: string;
}

const SAMPLE_RECEIPT_SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220" viewBox="0 0 420 220">
    <rect width="420" height="220" rx="12" fill="#f7faff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="0" y="0" width="420" height="44" rx="12" fill="#0d1f3c"/>
    <text x="20" y="28" fill="#ffffff" font-family="sans-serif" font-size="14" font-weight="bold">BDO / MANUAL TRANSFER RECEIPT</text>
    <text x="20" y="82" fill="#0d1f3c" font-family="monospace" font-size="15" font-weight="bold">Amount: PHP 2,000.00</text>
    <text x="20" y="114" fill="#3b5274" font-family="monospace" font-size="13">Ref No: BDO-774129805</text>
    <text x="20" y="142" fill="#3b5274" font-family="sans-serif" font-size="12">To: Erovoutika Robotics &amp; Automation Solutions</text>
    <text x="20" y="178" fill="#0f766e" font-family="sans-serif" font-size="12" font-weight="bold">SENT TO: erovoutika@gmail.com</text>
  </svg>`
)}`;

const SEEDED_SAMPLE_ORDER: SharedPaymentOrder = {
  id: 'pay-sample-74210',
  referenceCode: 'EIRA-PAY-74210',
  courseId: 'cat-ai-robotics-entry',
  courseTitle: 'AI Robotics Entry Level',
  amount: 2000,
  method: 'manual_transfer',
  channelUsed: 'manual_fallback',
  senderName: 'Clara Reyes',
  transactionRef: 'BDO-774129805',
  receiptDataUrl: SAMPLE_RECEIPT_SVG,
  receiptFileName: 'bdo-transfer-receipt.svg',
  studentName: 'Clara Reyes',
  studentEmail: 'clara.student@eira.local',
  status: 'pending_verification',
  submittedAt: new Date().toISOString(),
};

function loadSharedOrders(): SharedPaymentOrder[] {
  try {
    const raw = localStorage.getItem(SHARED_PAYMENTS_KEY);
    if (!raw) return [SEEDED_SAMPLE_ORDER];
    const parsed = JSON.parse(raw) as SharedPaymentOrder[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [SEEDED_SAMPLE_ORDER];
  } catch {
    return [SEEDED_SAMPLE_ORDER];
  }
}

export function PaymentsPage() {
  const { showToast } = useTeacher();
  const [orders, setOrders] = useState<SharedPaymentOrder[]>(loadSharedOrders);
  const [filter, setFilter] = useState<'all' | 'pending_verification' | 'confirmed' | 'rejected'>('all');

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SHARED_PAYMENTS_KEY) {
        setOrders(loadSharedOrders());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const persistOrders = (next: SharedPaymentOrder[]) => {
    setOrders(next);
    try {
      localStorage.setItem(SHARED_PAYMENTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const updateOrderStatus = (id: string, status: 'confirmed' | 'rejected') => {
    const next = orders.map((o) =>
      o.id === id
        ? { ...o, status, confirmedAt: status === 'confirmed' ? new Date().toISOString() : undefined }
        : o
    );
    persistOrders(next);
    const target = orders.find((o) => o.id === id);
    if (status === 'confirmed') {
      showToast(`Confirmed ${target?.referenceCode ?? id} — student course unlocked`);
    } else {
      showToast(`Marked ${target?.referenceCode ?? id} as rejected`);
    }
  };

  const pendingCount = orders.filter((o) => o.status === 'pending_verification').length;
  const confirmedCount = orders.filter((o) => o.status === 'confirmed').length;
  const verifiedTotal = orders
    .filter((o) => o.status === 'confirmed')
    .reduce((sum, o) => sum + o.amount, 0);

  const filtered = useMemo(
    () => orders.filter((o) => filter === 'all' || o.status === filter),
    [orders, filter]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--eira-ink)]">Payment verification</h1>
          <p className="mt-1 text-sm text-[var(--eira-ink-muted)]">
            Manually verify student QR and fallback bank/e-wallet receipts sent to Erovoutika email. Confirming unlocks enrollment on the student portal.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setOrders(loadSharedOrders());
            showToast('Payment queue refreshed');
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] bg-[var(--eira-surface)] px-3 py-2 text-xs font-medium text-[var(--eira-ink)] hover:bg-[var(--eira-raised)]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh queue
        </button>
      </div>

      {/* Unified 3-KPI Strip (2-col + full-width total on mobile so PHP amounts never clip) */}
      <section className="grid grid-cols-2 divide-y divide-[var(--eira-hairline)] overflow-hidden rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="border-r border-[var(--eira-hairline)] px-4 py-3.5 sm:border-r-0 sm:px-5">
          <p className="text-xs text-[var(--eira-ink-muted)]">Pending verification</p>
          <p className="tabular-nums mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)]">
            {pendingCount}
          </p>
        </div>
        <div className="px-4 py-3.5 sm:px-5">
          <p className="text-xs text-[var(--eira-ink-muted)]">Confirmed receipts</p>
          <p className="tabular-nums mt-1 font-display text-2xl font-semibold text-[var(--eira-ink)]">
            {confirmedCount}
          </p>
        </div>
        <div className="col-span-2 px-4 py-3.5 sm:col-span-1 sm:px-5">
          <p className="text-xs text-[var(--eira-ink-muted)]">Verified total</p>
          <p className="tabular-nums mt-1 font-mono text-xl font-semibold text-[var(--eira-ink)]">
            {verifiedTotal === 0 ? '₱0.00' : formatPHP(verifiedTotal)}
          </p>
        </div>
      </section>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'all', label: `All (${orders.length})` },
            { id: 'pending_verification', label: `Pending (${pendingCount})` },
            { id: 'confirmed', label: `Confirmed (${confirmedCount})` },
            { id: 'rejected', label: 'Rejected' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === tab.id
                ? 'bg-[var(--eira-ink)] text-white dark:bg-[var(--eira-blue)] dark:text-[#071021]'
                : 'border border-[var(--eira-hairline)] bg-[var(--eira-surface)] text-[var(--eira-ink-soft)] hover:bg-[var(--eira-raised)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Verification Cards */}
      {filtered.length === 0 ? (
        <section className="flex flex-col items-center rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] px-6 py-12 text-center">
          <Receipt className="h-6 w-6 text-[var(--eira-ink-muted)]" />
          <p className="mt-3 text-sm font-semibold text-[var(--eira-ink)]">No payment receipts in this view</p>
        </section>
      ) : (
        <div className="space-y-4">
          {filtered.map((ord) => (
            <article
              key={ord.id}
              className="grid gap-4 rounded-xl border border-[var(--eira-hairline)] bg-[var(--eira-surface)] p-5 lg:grid-cols-12"
            >
              <div className="space-y-2 lg:col-span-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[var(--eira-ink)]">{ord.referenceCode}</span>
                  {ord.status === 'pending_verification' && (
                    <span className="inline-flex items-center gap-1 rounded bg-[var(--eira-warn-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-warn)]">
                      <Clock className="h-3 w-3" />
                      Pending verification
                    </span>
                  )}
                  {ord.status === 'confirmed' && (
                    <span className="inline-flex items-center gap-1 rounded bg-[var(--eira-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--eira-success)]">
                      <CheckCircle2 className="h-3 w-3" />
                      Confirmed
                    </span>
                  )}
                  {ord.status === 'rejected' && (
                    <span className="inline-flex items-center gap-1 rounded bg-[var(--eira-danger)]/10 px-2 py-0.5 text-[11px] font-medium text-[var(--eira-danger)]">
                      <XCircle className="h-3 w-3" />
                      Rejected
                    </span>
                  )}
                  {ord.channelUsed === 'manual_fallback' && (
                    <span className="rounded bg-[var(--eira-raised)] px-2 py-0.5 text-[11px] text-[var(--eira-ink-soft)]">
                      Manual 2nd option
                    </span>
                  )}
                </div>

                <h2 className="font-display text-base font-semibold text-[var(--eira-ink)]">{ord.courseTitle}</h2>
                <p className="tabular-nums font-mono text-sm font-semibold text-[var(--eira-ink)]">
                  {formatPHP(ord.amount)}
                </p>

                <dl className="space-y-1 pt-1 text-xs text-[var(--eira-ink-soft)]">
                  <div>
                    Student: <strong className="text-[var(--eira-ink)]">{ord.studentName}</strong> ({ord.studentEmail})
                  </div>
                  <div>
                    Sender / Ref #: <strong className="text-[var(--eira-ink)]">{ord.senderName}</strong> ·{' '}
                    <code className="font-mono">{ord.transactionRef}</code>
                  </div>
                  <div className="inline-flex items-center gap-1 text-[11px] text-[var(--eira-ink-muted)]">
                    <Mail className="h-3 w-3" />
                    Logged via Erovoutika billing verification
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-4">
                <div className="overflow-hidden rounded-lg border border-[var(--eira-hairline)] bg-[var(--eira-canvas)]/60 p-2">
                  <p className="mb-1 truncate text-[11px] text-[var(--eira-ink-muted)]">
                    Receipt: {ord.receiptFileName}
                  </p>
                  <img
                    src={ord.receiptDataUrl}
                    alt={`Payment receipt for ${ord.referenceCode}`}
                    className="h-32 w-full rounded object-cover"
                  />
                </div>
              </div>

              <div className="flex flex-col justify-between gap-2 lg:col-span-3 lg:items-end">
                <span className="tabular-nums font-mono text-[11px] text-[var(--eira-ink-muted)]">
                  {new Date(ord.submittedAt).toLocaleString()}
                </span>

                {ord.status === 'pending_verification' ? (
                  <div className="flex flex-wrap gap-2 lg:flex-col lg:w-full">
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(ord.id, 'confirmed')}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[var(--eira-success)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirm payment
                    </button>
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(ord.id, 'rejected')}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--eira-hairline-strong)] px-3.5 py-2 text-xs font-medium text-[var(--eira-danger)] hover:bg-[var(--eira-raised)]"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-[var(--eira-ink-muted)]">
                    {ord.status === 'confirmed' ? 'Student enrollment unlocked' : 'Marked rejected'}
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
