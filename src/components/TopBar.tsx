import { ShoppingBag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { AppView } from '../types/domain';
import { PWAInstallButton } from './PWAInstallButton';

export function TopBar() {
  const {
    activeView,
    setActiveView,
    setSelectedGame,
    storeConfig,
    cartItems,
    setCartOpen,
    t,
    user,
    signIn,
    signOut,
  } = useStore();

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'storefront', label: 'All Products' },
    { id: 'tracker', label: t.nav.tracker },
  ];

  const handleNavClick = (viewId: AppView) => {
    if (viewId === 'storefront') {
      setSelectedGame(null);
    }
    setActiveView(viewId);
  };

  const shortUserLabel = user
    ? (user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Account').slice(0, 14)
    : '';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#060911]/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
        {/* Brand wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('storefront')}
          className="text-base sm:text-lg font-extrabold tracking-tight font-display text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          {storeConfig.brandName}
        </button>

        {/* Primary desktop navigation (Admin & Developer kept in bottom footer) */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                style={isActive ? { borderColor: storeConfig.accentColor } : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Cart, Get App & Sign In */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="topbar-cart-btn"
            onClick={() => setCartOpen(true)}
            aria-label={`Open Top-Up Cart (${cartCount} items)`}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B101B] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag
              className="w-3.5 h-3.5 shrink-0"
              style={cartCount > 0 ? { color: storeConfig.accentColor } : undefined}
              aria-hidden="true"
            />
            <span className="font-mono tabular-nums">{cartCount}</span>
          </button>

          <PWAInstallButton variant="header" />

          {user ? (
            <button
              type="button"
              data-testid="topbar-signout-btn"
              onClick={() => signOut()}
              title={user.email ?? 'Sign out'}
              className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 mr-1.5">
                {shortUserLabel} ·
              </span>
              <span>{t.nav.signOut}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="topbar-signin-btn"
              onClick={() => signIn()}
              className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-white rounded-lg transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: storeConfig.accentColor }}
            >
              {t.nav.signIn}
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile view navigation (Admin & Developer kept in bottom footer only) */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-around gap-1 px-2.5 py-1.5 border-t border-slate-100 dark:border-slate-800/80 overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex-1 text-center px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? 'text-white font-semibold' : 'text-slate-600 dark:text-slate-300'
              }`}
              style={isActive ? { backgroundColor: storeConfig.accentColor } : undefined}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
