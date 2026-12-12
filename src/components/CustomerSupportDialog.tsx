import { useEffect, useState } from 'react';
import { Check, Copy, Mail, MessageSquare, Phone, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { buildWhatsAppSupportUrl } from '../utils/commerce';

export function CustomerSupportDialog() {
  const { supportOpen, setSupportOpen, storeConfig, t, setActiveView } = useStore();
  const [copiedPhone, setCopiedPhone] = useState(false);

  useEffect(() => {
    if (!supportOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSupportOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [supportOpen, setSupportOpen]);

  if (!supportOpen) return null;

  const cleanTel = storeConfig.supportPhone.replace(/[^+\d]/g, '');
  const whatsAppUrl = buildWhatsAppSupportUrl(
    storeConfig.supportPhone,
    `Hi ${storeConfig.brandName}! I need quick help with a top-up or order on BauchaSirNepal.com.`
  );

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(storeConfig.supportPhone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {}
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setSupportOpen(false);
        }
      }}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2
              id="support-dialog-title"
              className="text-lg font-bold font-display text-slate-900 dark:text-white"
            >
              {t.support.dialogTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {storeConfig.brandName} · {t.support.hoursLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSupportOpen(false)}
            aria-label="Close customer support"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.support.dialogSubtitle}
          </p>

          <div className="space-y-3">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-200">
                  <Phone className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.support.phoneLabel}
                  </p>
                  <a
                    href={`tel:${cleanTel}`}
                    data-testid="support-dialog-phone"
                    className="text-sm font-mono font-bold text-slate-900 dark:text-white hover:underline block truncate"
                  >
                    {storeConfig.supportPhone}
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                >
                  {copiedPhone ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedPhone ? 'Copied' : 'Copy'}</span>
                </button>
                <a
                  href={`tel:${cleanTel}`}
                  className="px-3 py-1.5 text-xs font-semibold text-white rounded-md"
                  style={{ backgroundColor: storeConfig.accentColor }}
                >
                  {t.support.callNow}
                </a>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-200">
                  <Mail className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.support.emailLabel}
                  </p>
                  <a
                    href={`mailto:${storeConfig.supportEmail}`}
                    className="text-sm font-medium text-slate-900 dark:text-white hover:underline block truncate"
                  >
                    {storeConfig.supportEmail}
                  </a>
                </div>
              </div>

              <a
                href={`mailto:${storeConfig.supportEmail}`}
                className="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 shrink-0"
              >
                Email
              </a>
            </div>
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="support-dialog-whatsapp"
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Chat on WhatsApp ({storeConfig.supportPhone})</span>
            </a>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-xs text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
            <p className="font-semibold text-slate-900 dark:text-white">
              Refund, Wrong-UID &amp; Account Safety Policy
            </p>
            <p>
              Orders that cannot be delivered are eligible for a full refund back to your eSewa
              account. Always verify your Player UID before paying — once diamonds, UC, or PINs are
              credited to a submitted ID, delivery is final. Never share game passwords.
            </p>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>eSewa Accepted · 24/7 Support</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setSupportOpen(false);
                setActiveView('tracker');
              }}
              className="font-semibold hover:underline cursor-pointer"
              style={{ color: storeConfig.accentColor }}
            >
              {t.nav.tracker} →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
