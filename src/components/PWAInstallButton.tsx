import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'hero' | 'footer' | 'banner';
  label?: string;
}

type InstallOsTab = 'android' | 'apple' | 'desktop';

function InstallAppModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    isInstallable,
    isInstalled,
    os,
    isAndroid,
    isIOS,
    isIOSSafari,
    isMacSafari,
    isInAppBrowser,
    androidChromeIntentUrl,
    isInIframe,
    promptInstall,
  } = usePWAInstall();
  const { storeConfig } = useStore();
  const [selectedTab, setSelectedTab] = useState<InstallOsTab>('android');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installNotice, setInstallNotice] = useState<string | null>(null);

  const liveUrl =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://bauchasirnepal.com';

  useEffect(() => {
    if (!open) return;
    if (os === 'android') setSelectedTab('android');
    else if (os === 'ios' || os === 'macos') setSelectedTab('apple');
    else setSelectedTab('desktop');
  }, [open, os]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(liveUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#060911', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, liveUrl, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(liveUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  const handleNativeInstall = async () => {
    setInstalling(true);
    setInstallNotice(null);
    try {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        setInstallNotice(`${storeConfig.brandName} app installed to your device.`);
      } else if (outcome === 'dismissed') {
        setInstallNotice('Install cancelled — tap Install App anytime from Get App or browser menu.');
      } else if (isInIframe) {
        setInstallNotice(
          'Browser app installers are disabled inside preview frames. Tap "Open Standalone Window" first, then install.'
        );
      } else if (isIOS) {
        setInstallNotice(
          isIOSSafari
            ? 'In Safari below, tap Share -> Add to Home Screen -> Add.'
            : 'Copy the link below and open it in Safari, then tap Share -> Add to Home Screen.'
        );
      } else if (isAndroid) {
        setInstallNotice(
          isInAppBrowser
            ? 'Tap "Open in Chrome" above, then tap ⋮ Menu -> Install App.'
            : 'Open Chrome ⋮ Menu (top-right) -> Add to home screen / Install App.'
        );
      } else if (isMacSafari) {
        setInstallNotice('In macOS Safari, click File -> Add to Dock to install on your Mac.');
      } else {
        setInstallNotice(
          'Click the Install icon in the Chrome/Edge address bar or browser menu -> Install App.'
        );
      }
    } finally {
      setInstalling(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-app-modal-title"
      data-testid="download-app-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: storeConfig.accentColor }}
            >
              <Smartphone className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="download-app-modal-title"
                className="text-base font-bold font-display text-slate-900 dark:text-white"
              >
                Download {storeConfig.brandName} App
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Works as a standalone app on Android, iPhone, iPad, Mac &amp; Desktop
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download app modal"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto text-xs">
          {isInstalled ? (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/35 p-3.5 flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{storeConfig.brandName} is already installed and running as a standalone app.</span>
            </div>
          ) : (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-900 dark:text-white text-sm">
                    {isInstallable
                      ? 'One-Tap App Install Ready'
                      : isInIframe
                        ? 'Open Standalone Browser Window First'
                        : isAndroid && isInAppBrowser
                          ? 'Open in Android Chrome to Install App'
                          : isIOS
                            ? isIOSSafari
                              ? 'Add Directly to Your iPhone / iPad'
                              : 'Open in Safari to Add to Home Screen'
                            : isMacSafari
                              ? 'Add to Your Mac Dock'
                              : 'Install to Device Home Screen / Desktop'}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Launches full-screen with app icon, saved accounts, live pricing &amp; offline support.
                  </p>
                </div>

                {isInIframe && !isInstallable ? (
                  <a
                    href={liveUrl}
                    target="_top"
                    rel="noopener noreferrer"
                    data-testid="pwa-open-standalone-link"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-bold text-white shrink-0 cursor-pointer hover:opacity-90"
                    style={{ backgroundColor: storeConfig.accentColor }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open &amp; Install App</span>
                  </a>
                ) : isAndroid && isInAppBrowser && androidChromeIntentUrl && !isInstallable ? (
                  <a
                    href={androidChromeIntentUrl}
                    data-testid="pwa-open-android-chrome-link"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-bold text-white shrink-0 cursor-pointer hover:opacity-90"
                    style={{ backgroundColor: storeConfig.accentColor }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open in Chrome</span>
                  </a>
                ) : isIOS && !isInstallable ? (
                  <button
                    type="button"
                    data-testid="pwa-copy-for-safari-btn"
                    onClick={() => {
                      setSelectedTab('apple');
                      if (!isIOSSafari) {
                        void handleCopy();
                      }
                      setInstallNotice(
                        isIOSSafari
                          ? 'Follow the 3 Apple Safari steps below: Share -> Add to Home Screen -> Add.'
                          : 'Link copied! Paste it into Apple Safari, then tap Share -> Add to Home Screen.'
                      );
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-bold text-white shrink-0 cursor-pointer hover:opacity-90"
                    style={{ backgroundColor: storeConfig.accentColor }}
                  >
                    {isIOSSafari ? (
                      <>
                        <Share className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>iOS Install Steps</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy Link for Safari</span>
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="pwa-trigger-install-btn"
                    disabled={installing}
                    onClick={() => void handleNativeInstall()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-bold text-white shrink-0 cursor-pointer hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: storeConfig.accentColor }}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{installing ? 'Installing...' : 'Install Now'}</span>
                  </button>
                )}
              </div>

              {installNotice ? (
                <p
                  role="status"
                  className="text-[11px] font-medium text-indigo-800 dark:text-indigo-300 bg-white/80 dark:bg-[#0B101B] border border-indigo-200 dark:border-indigo-900 rounded-lg px-3 py-2"
                >
                  {installNotice}
                </p>
              ) : null}
            </div>
          )}

          {/* Device-Specific Interactive Install Tabs (Android, Apple, Desktop) */}
          <div className="space-y-3">
            <div
              role="tablist"
              aria-label="Choose device platform to install"
              className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#060911]"
            >
              {[
                { id: 'android' as const, label: 'Android' },
                { id: 'apple' as const, label: 'iPhone / Apple' },
                { id: 'desktop' as const, label: 'Desktop PC' },
              ].map((tab) => {
                const active = selectedTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-testid={`pwa-platform-tab-${tab.id}`}
                    aria-selected={active}
                    onClick={() => setSelectedTab(tab.id)}
                    className={`py-2 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    style={active ? { backgroundColor: storeConfig.accentColor } : undefined}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {selectedTab === 'android' ? (
              <div
                data-testid="pwa-guide-android"
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] space-y-2.5"
              >
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                  <span>Install App on Android Phone / Tablet</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <li>
                    Open this store in <strong>Google Chrome</strong>, <strong>Samsung Internet</strong>, or <strong>Brave</strong> (if opened inside Messenger/TikTok/Facebook, tap <strong>⋮ → Open in Chrome</strong>).
                  </li>
                  <li>
                    Tap <strong>Install Now</strong> above — or tap the Chrome <strong>⋮ Menu</strong> and select <strong>Install app</strong> (or <strong>Add to home screen</strong>).
                  </li>
                  <li>
                    Tap <strong>Install</strong> to place <strong>BauchaSirNP</strong> in your Android App Drawer with its own app icon.
                  </li>
                </ol>
              </div>
            ) : null}

            {selectedTab === 'apple' ? (
              <div
                data-testid="pwa-guide-apple"
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] space-y-2.5"
              >
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Share className="w-4 h-4 text-sky-500" aria-hidden="true" />
                  <span>Install App on iPhone, iPad &amp; Mac (Apple)</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <li>
                    Open the store link in <strong>Safari</strong> on your iPhone or iPad (if inside WhatsApp, TikTok, or Messenger, tap <strong>Open in Safari</strong>).
                  </li>
                  <li className="flex items-start gap-1">
                    <span className="inline-flex items-center gap-1 flex-wrap">
                      Tap the <strong>Share</strong> icon (<Share className="w-3 h-3 inline" aria-hidden="true" />) at the bottom toolbar of Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-1">
                    <span className="inline-flex items-center gap-1 flex-wrap">
                      Scroll down, tap <strong>Add to Home Screen</strong> (<PlusSquare className="w-3 h-3 inline" aria-hidden="true" />), then tap <strong>Add</strong>.
                    </span>
                  </li>
                </ol>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-800">
                  <strong>Mac Safari:</strong> Click <strong>File → Add to Dock</strong> in the top menu bar to install as a Mac desktop app.
                </p>
              </div>
            ) : null}

            {selectedTab === 'desktop' ? (
              <div
                data-testid="pwa-guide-desktop"
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] space-y-2.5"
              >
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Laptop className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                  <span>Install App on Windows, Linux &amp; Chromebook</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <li>
                    Click <strong>Install Now</strong> above, or click the <strong>Install app icon</strong> on the right side of your Chrome/Edge address bar.
                  </li>
                  <li>
                    Confirm <strong>Install</strong> to run {storeConfig.brandName} in its own taskbar/desktop window with shortcut access.
                  </li>
                </ol>
              </div>
            ) : null}
          </div>

          {/* Mobile QR Code + Working Shareable App URL */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="w-28 h-28 rounded-xl bg-white p-1.5 border border-slate-200 shrink-0 flex items-center justify-center">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code to install ${storeConfig.brandName} on Android or iPhone`}
                  data-testid="download-app-qr"
                  className="w-full h-full object-contain"
                />
              ) : (
                <Smartphone className="w-7 h-7 text-slate-400" aria-hidden="true" />
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2.5 w-full">
              <div>
                <div className="font-bold text-slate-900 dark:text-white text-sm">
                  Scan QR on Android or iPhone
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Scan with your phone camera to open the live app and install right away.
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B]">
                <a
                  href={liveUrl}
                  target="_top"
                  rel="noopener noreferrer"
                  className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate hover:underline inline-flex items-center gap-1 min-w-0"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{liveUrl}</span>
                </a>
                <button
                  type="button"
                  data-testid="copy-live-app-url-btn"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function PWAInstallButton({
  variant = 'header',
  label,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();
  const { storeConfig } = useStore();
  const [modalOpen, setModalOpen] = useState(false);

  const handleTriggerClick = async () => {
    if (!isInstalled && isInstallable) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        return;
      }
    }
    setModalOpen(true);
  };

  const buttonText =
    label ??
    (isInstalled
      ? 'App Active'
      : variant === 'header'
        ? 'Get App'
        : 'Download App');

  const triggerClass =
    variant === 'hero'
      ? 'inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-700/80 dark:border-slate-700 bg-slate-900/60 dark:bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer transition-colors'
      : variant === 'banner'
        ? 'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white rounded-lg transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer shadow-xs'
        : variant === 'footer'
          ? 'inline-flex items-center gap-1.5 font-semibold hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap'
          : 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B101B] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button
        type="button"
        data-testid={`pwa-download-btn-${variant}`}
        onClick={() => void handleTriggerClick()}
        className={triggerClass}
        style={variant === 'banner' ? { backgroundColor: storeConfig.accentColor } : undefined}
      >
        <Download
          className={variant === 'hero' ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'}
          style={variant === 'header' ? { color: storeConfig.accentColor } : undefined}
          aria-hidden="true"
        />
        <span>{buttonText}</span>
      </button>

      <InstallAppModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </>
  );
}

export function MobileAppInstallBar() {
  const { isInstalled, isInstallable, isAndroid, isIOS, promptInstall } = usePWAInstall();
  const { storeConfig } = useStore();
  const [dismissed, setDismissed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  if (isInstalled || dismissed) {
    return <InstallAppModal open={modalOpen} onClose={() => setModalOpen(false)} />;
  }

  const handleInstallAction = async () => {
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') return;
    }
    setModalOpen(true);
  };

  const subtitle = isIOS
    ? 'Tap Install for 2-tap iPhone / iPad Safari Home Screen setup'
    : isAndroid
      ? isInstallable
        ? '1-tap Android app install — no browser bar'
        : 'Add BauchaSirNP icon directly to your Android phone'
      : 'Install standalone app on Android, iPhone, or Desktop';

  return (
    <>
      <aside
        aria-label="Download BauchaSirNepal App"
        data-testid="mobile-install-bar"
        className="md:hidden sticky bottom-3 z-20 mx-3 mb-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B101B]/95 backdrop-blur-md shadow-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 no-print"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: storeConfig.accentColor }}
          >
            <Smartphone className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
              Get {storeConfig.brandName} App
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {subtitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="mobile-install-bar-cta"
            onClick={() => void handleInstallAction()}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold text-white rounded-lg cursor-pointer hover:opacity-90 whitespace-nowrap"
            style={{ backgroundColor: storeConfig.accentColor }}
          >
            <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Install</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss install app bar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </aside>

      <InstallAppModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Offline Mode — Viewing cached store data</span>
    </div>
  );
}
