import { QrCode, ShieldAlert, ShieldCheck } from 'lucide-react';
import { resolveMediaSrc } from '../utils/commerce';
import { isMerchantQrConfigured } from '../utils/qrGenerator';

interface QrCodeDisplayProps {
  merchantId?: string;
  merchantName?: string;
  qrPayload?: string;
  qrImageUrl?: string;
  qrNote?: string;
  amountNpr?: number;
  amountLabel?: string;
  localMedia?: Record<string, string>;
  compact?: boolean;
}

export function QrCodeDisplay({
  merchantId,
  merchantName,
  qrImageUrl,
  qrNote,
  amountNpr,
  amountLabel,
  localMedia = {},
  compact = false,
}: QrCodeDisplayProps) {
  const uploadedSrc = qrImageUrl ? resolveMediaSrc(qrImageUrl, localMedia) : '';
  const configured = isMerchantQrConfigured({ qrImageUrl }) && Boolean(uploadedSrc);

  if (!configured) {
    return (
      <div
        data-testid="qr-unconfigured-alert"
        className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200"
      >
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <div className="space-y-1">
          <div className="font-bold">Owner has not added their eSewa QR yet</div>
          <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300/90">
            BauchaSirNepal never uses auto-generated or random QR codes. Payments stay paused until the store owner uploads their real eSewa QR image in Developer Mode.
          </p>
        </div>
      </div>
    );
  }

  const displayName = (merchantName || '').trim() || 'BauchaSirNepal eSewa QR';
  const displayId = (merchantId || '').trim();

  return (
    <div
      data-testid="generated-qr-card"
      className={`rounded-xl border border-emerald-500/25 bg-white dark:bg-[#060911] ${
        compact ? 'p-3 flex items-center gap-3' : 'p-4 flex flex-col sm:flex-row items-center gap-4'
      }`}
    >
      <div
        className={`rounded-lg bg-white p-1.5 border border-slate-200 shrink-0 flex items-center justify-center overflow-hidden ${
          compact ? 'w-20 h-20' : 'w-36 h-36'
        }`}
      >
        {uploadedSrc ? (
          <img
            src={uploadedSrc}
            alt={`Owner eSewa QR for ${displayName}`}
            data-testid="generated-qr-code"
            className="w-full h-full object-contain"
          />
        ) : (
          <QrCode className="w-8 h-8 text-emerald-600" aria-hidden="true" />
        )}
      </div>

      <div className="flex-1 min-w-0 space-y-1.5 text-xs text-center sm:text-left">
        <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Verified Owner eSewa QR</span>
        </div>

        <div className="font-bold text-slate-900 dark:text-white text-sm truncate">
          {displayName}
        </div>

        {displayId ? (
          <div className="font-mono text-slate-700 dark:text-slate-300">
            eSewa ID: <span className="font-bold">{displayId}</span>
          </div>
        ) : null}

        {typeof amountNpr === 'number' && amountNpr > 0 ? (() => {
          const nprFormatted = `Rs. ${Math.round(amountNpr).toLocaleString()}`;
          const showExtraLabel = Boolean(amountLabel && amountLabel.trim() !== nprFormatted);
          return (
            <div className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
              Amount to Pay: {nprFormatted}
              {showExtraLabel ? ` (${amountLabel})` : ''}
            </div>
          );
        })() : null}

        {qrNote ? (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            {qrNote}
          </p>
        ) : null}
      </div>
    </div>
  );
}
