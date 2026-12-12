import { useEffect, useState } from 'react';
import { Ban, X } from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CartDrawer } from './components/CartDrawer';
import { CustomerSupportDialog } from './components/CustomerSupportDialog';
import { DeveloperModeView } from './components/DeveloperModeView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrderTrackerView } from './components/OrderTrackerView';
import { MobileAppInstallBar, OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ReceiptDialog } from './components/ReceiptDialog';
import { StorefrontView } from './components/StorefrontView';
import { TopBar } from './components/TopBar';
import { TopUpProductView } from './components/TopUpProductView';
import { StoreProvider, useStore } from './context/StoreContext';

function AppShell() {
  const {
    activeView,
    setActiveView,
    selectedGame,
    setSelectedGame,
    setSupportOpen,
    storeConfig,
    t,
    authError,
    activeBan,
  } = useStore();
  const [promoDismissed, setPromoDismissed] = useState(false);

  useEffect(() => {
    if (
      activeView === 'storefront' &&
      !selectedGame &&
      typeof window !== 'undefined' &&
      window.location.pathname.startsWith('/rules')
    ) {
      const timer = window.setTimeout(() => {
        document.getElementById('policies')?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    return undefined;
  }, [activeView, selectedGame]);

  useEffect(() => {
    const titleBrand = (storeConfig.brandName || 'BauuchaSirNepal').trim() || 'BauuchaSirNepal';
    const customDomain = (storeConfig.customDomain || '').trim();
    const activeOrigin = customDomain
      ? `https://${customDomain}`
      : typeof window !== 'undefined'
        ? window.location.origin
        : 'https://bauuchasirnepal.com';
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    const canonicalHref = `${activeOrigin}${pathname === '/' ? '' : pathname}`;

    let nextTitle =
      (storeConfig.seoTitle || '').trim() ||
      `${titleBrand} — Instant Nepal Game Top-Ups & Gift Cards (NPR)`;
    let nextDescription =
      (storeConfig.seoDescription || '').trim() ||
      `${titleBrand}: Instant Nepal eSewa game top-ups for Free Fire Diamonds, PUBG UC, MLBB, Roblox, Apple Gift Cards & UniPin Vouchers in NPR.`;

    if (selectedGame && activeView === 'storefront') {
      nextTitle = `${selectedGame.title} Top-Up (NPR) — ${titleBrand}`;
      nextDescription = `Buy ${selectedGame.title} (${selectedGame.currencyName}) in NPR on ${titleBrand} with eSewa QR and instant delivery.`;
    } else if (activeView === 'tracker') {
      nextTitle = `Track Order Status — ${titleBrand}`;
      nextDescription = `Check live processing and completion status of your ${titleBrand} game top-up or gift card order.`;
    } else if (activeView === 'developer') {
      nextTitle = `Developer Desk — ${titleBrand}`;
    } else if (activeView === 'admin') {
      nextTitle = `Admin Desk — ${titleBrand}`;
    }

    document.title = nextTitle;

    const upsertMeta = (attr: 'name' | 'property', key: string, value: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!value) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };

    upsertMeta('name', 'description', nextDescription);
    upsertMeta('name', 'keywords', (storeConfig.seoKeywords || '').trim());
    upsertMeta('name', 'apple-mobile-web-app-title', titleBrand);
    upsertMeta('property', 'og:site_name', titleBrand);
    upsertMeta('property', 'og:title', nextTitle);
    upsertMeta('property', 'og:description', nextDescription);
    upsertMeta('property', 'og:url', canonicalHref);
    upsertMeta('name', 'twitter:title', nextTitle);
    upsertMeta('name', 'twitter:description', nextDescription);
    upsertMeta(
      'name',
      'google-site-verification',
      (storeConfig.googleSiteVerification || '').trim()
    );

    let canonicalEl = document.querySelector('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalHref);
  }, [
    storeConfig.brandName,
    storeConfig.seoTitle,
    storeConfig.seoDescription,
    storeConfig.seoKeywords,
    storeConfig.customDomain,
    storeConfig.googleSiteVerification,
    selectedGame,
    activeView,
  ]);

  useEffect(() => {
    setPromoDismissed(false);
  }, [storeConfig.promoNotice]);

  return (
    <div className="min-h-screen flex flex-col kp-app-shell text-slate-900 dark:text-slate-100 transition-colors">
      {storeConfig.promoNotice && !promoDismissed ? (
        <div
          className="h-9 px-9 flex items-center justify-center relative text-xs font-medium text-white no-print"
          style={{ backgroundColor: storeConfig.accentColor }}
        >
          <span className="truncate max-w-4xl text-center">{storeConfig.promoNotice}</span>
          <button
            type="button"
            onClick={() => setPromoDismissed(true)}
            aria-label="Dismiss announcement"
            className="absolute right-2 p-1 rounded hover:bg-black/15 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <TopBar />

      {activeBan ? (
        <div
          role="alert"
          data-testid="global-banned-alert"
          className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4"
        >
          <div className="flex items-start gap-2.5 border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/70 text-rose-900 dark:text-rose-100 px-4 py-3 rounded-lg text-xs">
            <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-bold">Account Permanently Banned:</span> {activeBan.reason.replace(/\.+$/, '')}. Checkout is disabled for this account.
            </div>
          </div>
        </div>
      ) : null}

      {authError ? (
        <div
          role="alert"
          className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4"
        >
          <div className="border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 px-4 py-2.5 rounded-lg text-xs">
            {authError}
          </div>
        </div>
      ) : null}

      <main className="flex-1">
        {activeView === 'storefront' && (selectedGame ? <TopUpProductView /> : <StorefrontView />)}
        {activeView === 'tracker' && <OrderTrackerView />}
        {activeView === 'admin' && <AdminDashboardView />}
        {activeView === 'developer' && <DeveloperModeView />}
      </main>

      <CartDrawer />
      <ReceiptDialog />
      <CustomerSupportDialog />
      <OfflineIndicator />
      <MobileAppInstallBar />

      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0A0F1A] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div>
            © {new Date().getFullYear()} {storeConfig.brandName}{' '}
            {storeConfig.customDomain ? `(${storeConfig.customDomain})` : ''} ·{' '}
            {storeConfig.supportPhone} · {storeConfig.supportEmail}
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => {
                setSelectedGame(null);
                setActiveView('storefront');
              }}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {t.nav.storefront}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('tracker')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {t.nav.tracker}
            </button>
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {t.support.buttonLabel}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedGame(null);
                setActiveView('storefront');
                window.setTimeout(() => {
                  document.getElementById('policies')?.scrollIntoView({ behavior: 'smooth' });
                }, 60);
              }}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Terms &amp; Rules
            </button>
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {t.nav.admin}
            </button>
            <PWAInstallButton variant="footer" label="Download App" />
            <button
              type="button"
              onClick={() => setActiveView('developer')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {t.nav.developer}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <AppShell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
