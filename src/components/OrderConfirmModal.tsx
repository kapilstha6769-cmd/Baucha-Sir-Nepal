import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, X } from 'lucide-react';
import type { CurrencyCode, MerchantQrConfig } from '../types/domain';
import { convertFromUsd, formatCurrency } from '../utils/commerce';
import type { ReceiptVerdict } from '../utils/paymentVerification';
import { QrCodeDisplay } from './QrCodeDisplay';

interface OrderConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  submitting: boolean;
  error: string | null;
  accentColor: string;
  itemLines: Array<{
    title: string;
    subtitle: string;
    playerInfo: string;
    amountUsd: number;
  }>;
  buyerEmail: string;
  paymentMethodName: string;
  esewaRef?: string;
  payerPhone?: string;
  paymentDate?: string;
  paidAmountNpr?: number;
  hasScreenshot?: boolean;
  proofVerdict?: ReceiptVerdict;
  totalUsd: number;
  displayCurrency: CurrencyCode;
  merchantQr: MerchantQrConfig;
  localMedia: Record<string, string>;
  autoDeliveryReady?: boolean;
}

export function OrderConfirmModal({
  open,
  onClose,
  onConfirm,
  submitting,
  error,
  accentColor,
  itemLines,
  buyerEmail,
  paymentMethodName,
  esewaRef,
  payerPhone,
  paymentDate,
  paidAmountNpr,
  hasScreenshot,
  proofVerdict,
  totalUsd,
  displayCurrency,
  merchantQr,
  localMedia,
  autoDeliveryReady = false,
}: OrderConfirmModalProps) {
  const [policyAccepted, setPolicyAccepted] = useState(false);

  useEffect(() => {
    if (open) {
      setPolicyAccepted(false);
    }
  }, [open]);

  if (!open) return null;

  const amountNpr = convertFromUsd(totalUsd, 'NPR');
  const displayTotal = formatCurrency(totalUsd, displayCurrency);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-confirm-title"
      data-testid="order-confirm-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" aria-hidden="true" />
            <div>
              <h2
                id="order-confirm-title"
                className="text-base font-bold font-display text-slate-900 dark:text-white"
              >
                Confirm & Submit Order
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review every detail carefully — top-ups are sent after payment is checked.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close order confirmation"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[82vh] overflow-y-auto text-xs">
          {/* Items Summary */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-4 space-y-3">
            {itemLines.map((line, idx) => (
              <div
                key={idx}
                className={`flex items-start justify-between gap-3 ${
                  idx > 0 ? 'pt-2.5 border-t border-slate-200 dark:border-slate-800' : ''
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-bold text-slate-900 dark:text-white">
                    {line.title} · {line.subtitle}
                  </div>
                  <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all">
                    Account: {line.playerInfo}
                  </div>
                </div>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                  {formatCurrency(line.amountUsd, displayCurrency)}
                </span>
              </div>
            ))}

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                <span>Contact Email</span>
                <span className="font-mono text-slate-900 dark:text-white truncate">
                  {buyerEmail}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                <span>Payment Method</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {paymentMethodName}
                </span>
              </div>
              {esewaRef ? (
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                  <span>eSewa Transaction Code</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {esewaRef}
                  </span>
                </div>
              ) : null}
              {payerPhone ? (
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                  <span>Payer eSewa Phone</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {payerPhone}
                  </span>
                </div>
              ) : null}
              {paymentDate ? (
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                  <span>Payment Date</span>
                  <span className="font-mono text-slate-900 dark:text-white">
                    {paymentDate}
                  </span>
                </div>
              ) : null}
              {typeof paidAmountNpr === 'number' && paidAmountNpr > 0 ? (
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                  <span>Paid Amount (NPR)</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    Rs. {Math.round(paidAmountNpr).toLocaleString()}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                <span>Receipt Screenshot</span>
                <span
                  className={`font-semibold ${
                    hasScreenshot
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {hasScreenshot
                    ? proofVerdict === 'real'
                      ? 'Attached · Receipt Verified'
                      : 'Attached · Pending Owner Check'
                    : 'Missing'}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm font-extrabold text-slate-900 dark:text-white">
                <span>Total Payable</span>
                <span className="font-mono tabular-nums">{displayTotal}</span>
              </div>
            </div>
          </div>

          {/* QR Check for eSewa */}
          <QrCodeDisplay
            compact
            merchantId={merchantQr.merchantId}
            merchantName={merchantQr.merchantName}
            qrPayload={merchantQr.qrPayload}
            qrImageUrl={merchantQr.qrImageUrl}
            qrNote={merchantQr.qrNote}
            amountNpr={amountNpr}
            amountLabel={displayTotal}
            localMedia={localMedia}
          />

          {/* Strict Anti-Fraud & Permanent Ban Warning */}
          <div className="rounded-xl border border-amber-300/70 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2 text-amber-900 dark:text-amber-300 font-semibold">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Strict Payment & Anti-Ban Rule</span>
            </div>
            <p className="text-[11px] text-amber-800 dark:text-amber-200/90 leading-relaxed">
              {autoDeliveryReady ? (
                <>
                  This pack supports <strong>Auto Delivery</strong>: once your uploaded eSewa receipt passes verification, your diamond/voucher code or reseller credit dispatches automatically. Unverified receipts stay <strong>Pending</strong> for owner check.
                </>
              ) : (
                <>
                  Manual packs stay <strong>Pending</strong> until our owner confirms your payment and sends the top-up (typically 5–15 mins). Submitting fake or reused eSewa transaction codes results in an immediate permanent ban.
                </>
              )}{' '}
              We never ask for your game password.
            </p>

            <label className="flex items-start gap-2.5 pt-1 cursor-pointer text-slate-900 dark:text-slate-100">
              <input
                type="checkbox"
                data-testid="confirm-ban-policy-checkbox"
                checked={policyAccepted}
                onChange={(e) => setPolicyAccepted(e.target.checked)}
                className="mt-0.5 rounded border-slate-400 dark:border-slate-600"
              />
              <span className="text-[11px] font-medium leading-snug">
                I confirm all account details are correct, I completed real payment, and I accept a permanent ban if this payment is fake or duplicated.
              </span>
            </label>
          </div>

          {error ? (
            <div
              role="alert"
              data-testid="confirm-modal-error"
              className="flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-3 py-2.5 text-rose-700 dark:text-rose-300 font-medium"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="py-2.5 px-4 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              Go Back & Edit
            </button>

            <button
              type="button"
              data-testid="confirm-order-btn"
              disabled={!policyAccepted || submitting}
              onClick={() => void onConfirm()}
              className="py-2.5 px-4 text-xs font-bold text-white rounded-xl transition-opacity hover:opacity-90 disabled:opacity-45 cursor-pointer flex items-center justify-center gap-2"
              style={{ backgroundColor: accentColor }}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Submitting...</span>
                </>
              ) : (
                <span>Confirm Order</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
