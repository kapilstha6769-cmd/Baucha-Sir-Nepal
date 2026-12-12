import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  buildWhatsAppSupportUrl,
  formatCurrency,
  getOrderStatusMeta,
} from '../utils/commerce';

export function ReceiptDialog() {
  const {
    activeReceiptOrder,
    setActiveReceiptOrder,
    setActiveView,
    reorderFromOrder,
    storeConfig,
    t,
  } = useStore();
  const [copiedPin, setCopiedPin] = useState(false);

  useEffect(() => {
    if (!activeReceiptOrder) return;
    setCopiedPin(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveReceiptOrder(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeReceiptOrder, setActiveReceiptOrder]);

  if (!activeReceiptOrder) return null;

  const order = activeReceiptOrder;

  const handleCopyPin = async () => {
    if (!order.voucherPin) return;
    try {
      await navigator.clipboard.writeText(order.voucherPin);
      setCopiedPin(true);
      window.setTimeout(() => setCopiedPin(false), 2000);
    } catch {}
  };

  const statusMeta = getOrderStatusMeta(order.status);
  const statusLabel = statusMeta.label;
  const orderWhatsAppUrl = buildWhatsAppSupportUrl(
    storeConfig.supportPhone,
    `Hi ${storeConfig.brandName}! Checking Order ${order.orderNumber} (${order.gameTitle} - ${order.packageLabel}).`
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-dialog-title"
      data-testid="receipt-dialog"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setActiveReceiptOrder(null);
        }
      }}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {order.status === 'delivered' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
            ) : order.status === 'flagged' ? (
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" aria-hidden="true" />
            ) : order.status === 'refunded' ? (
              <RotateCcw className="w-5 h-5 text-rose-600 shrink-0" aria-hidden="true" />
            ) : (
              <Clock className="w-5 h-5 text-amber-500 shrink-0" aria-hidden="true" />
            )}
            <div>
              <h2
                id="receipt-dialog-title"
                className="text-base font-bold font-display text-slate-900 dark:text-white"
              >
                {t.receipt.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.receipt.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveReceiptOrder(null)}
            aria-label="Close order details"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Voucher Redeem PIN when order includes a voucher */}
          {order.voucherPin ? (
            <div
              data-testid="receipt-voucher-pin"
              className="p-4 rounded-xl border border-emerald-500/50 bg-emerald-50/80 dark:bg-emerald-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Redeem Code</span>
                </div>
                <div className="font-mono text-base font-extrabold tracking-wider text-slate-900 dark:text-white">
                  {order.voucherPin}
                </div>
              </div>
              <button
                type="button"
                data-testid="copy-voucher-pin-btn"
                onClick={handleCopyPin}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer shrink-0"
              >
                {copiedPin ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedPin ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>
          ) : null}

          {/* Core Order Summary */}
          <dl className="grid grid-cols-2 gap-4 text-sm border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Order No.</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {order.orderNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Status</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">{statusLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Item</dt>
              <dd className="text-slate-900 dark:text-white font-medium">
                {order.gameTitle}
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {order.packageLabel}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Account</dt>
              <dd className="font-mono text-slate-900 dark:text-white font-medium break-all">
                {order.playerUid}
                {order.playerNickname ? (
                  <span className="block font-sans text-xs text-emerald-700 dark:text-emerald-400">
                    {order.playerNickname}
                  </span>
                ) : null}
              </dd>
            </div>
          </dl>

          {/* Price Breakdown */}
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Paid via</span>
              <span className="font-medium text-slate-900 dark:text-white">
                {order.paymentMethodName}
              </span>
            </div>
            {order.promoCode && order.discountUsd ? (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                <span>Promo ({order.promoCode})</span>
                <span className="font-mono tabular-nums">
                  -{formatCurrency(order.discountUsd, order.displayCurrency)}
                </span>
              </div>
            ) : null}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between font-bold text-base text-slate-900 dark:text-white">
              <span>Total Paid</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(order.totalUsd, order.displayCurrency)}
              </span>
            </div>
            {order.fulfillmentNote ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                {order.fulfillmentNote}
              </p>
            ) : null}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Need help? Call {storeConfig.supportPhone}
            </p>
          </div>

          {/* Simple Human Actions */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-2.5">
            <a
              href={orderWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>WhatsApp Help</span>
            </a>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="receipt-track-order-btn"
                onClick={() => {
                  setActiveReceiptOrder(null);
                  setActiveView('tracker');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Track Order</span>
              </button>
              <button
                type="button"
                data-testid="receipt-buy-again-btn"
                onClick={() => reorderFromOrder(order)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Buy Again</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveReceiptOrder(null)}
                className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
                style={{ backgroundColor: storeConfig.accentColor }}
              >
                {t.receipt.newTopUp}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
