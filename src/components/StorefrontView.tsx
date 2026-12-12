import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Globe,
  MessageSquare,
  Moon,
  Phone,
  ReceiptText,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useStore } from '../context/StoreContext';
import { HERO_SHOWCASE_IMAGE, INITIAL_GAMES } from '../data/seedData';
import { PWAInstallButton } from './PWAInstallButton';
import { LANGUAGE_CATALOG } from '../i18n/translations';
import type { CurrencyCode, GameTitle, LanguageCode, StoreCategory } from '../types/domain';
import {
  buildWhatsAppSupportUrl,
  formatCurrency,
  getDeliverySummaryLabel,
  isItemInStock,
  isPackageAvailable,
  maskPlayerUid,
} from '../utils/commerce';
import { NEPAL_TOPUP_GUIDES } from '../utils/seoRenderer';

const CURRENCIES: CurrencyCode[] = ['NPR', 'USD', 'EUR', 'JPY', 'IDR', 'GBP'];

const STORE_CATEGORY_ORDER: StoreCategory[] = [
  'Special Items',
  'Games Topup & Credits',
  'Gift Card & Codes',
  'Subscription',
  'Live & Creator',
];

const CATEGORY_DISPLAY_LABELS: Record<StoreCategory, string> = {
  'Special Items': 'Special & Auto Vouchers',
  'Games Topup & Credits': 'Games Top-Up & Passes',
  'Gift Card & Codes': 'Gift Cards & Codes',
  Subscription: 'Subscriptions & Accounts',
  'Live & Creator': 'Live & Creator Coins',
};

const CATEGORY_SUBTITLES: Record<StoreCategory, string> = {
  'Special Items': 'Instant digital redeem pins for UniPin & PUBG UC.',
  'Games Topup & Credits': 'Direct UID / Zone ID recharge for Free Fire, PUBG/BGMI UC, MLBB, CODM, Clash & Roblox.',
  'Gift Card & Codes': 'Apple US, Garena Shell, Smile.One Coins & Roblox Gift Cards.',
  Subscription: 'Premium entertainment, study VIP & creator memberships.',
  'Live & Creator': 'Creator coins and live gift balances delivered direct.',
};

const SEED_GAME_IMAGES: Record<string, string> = Object.fromEntries(
  INITIAL_GAMES.map((g) => [g.id, g.imageUrl || ''])
);

function GameCardArtwork({ game }: { game: GameTitle }) {
  const seedUrl = SEED_GAME_IMAGES[game.id] || '';
  const [fallbackStage, setFallbackStage] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setFallbackStage(0);
  }, [game.imageUrl]);

  const activeSrc =
    fallbackStage === 0
      ? game.imageUrl || seedUrl
      : fallbackStage === 1 && seedUrl && seedUrl !== game.imageUrl
        ? seedUrl
        : '';

  if (activeSrc && fallbackStage < 2) {
    return (
      <img
        src={activeSrc}
        alt={`${game.title} top-up art`}
        referrerPolicy="no-referrer"
        onError={() =>
          setFallbackStage((prev) =>
            prev === 0 && seedUrl && seedUrl !== activeSrc ? 1 : 2
          )
        }
        className="w-full h-full object-cover kp-card-media transition-transform duration-300 ease-out group-hover:scale-[1.04]"
      />
    );
  }

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center p-6 relative overflow-hidden"
      style={{
        background: `linear-gradient(135deg, #090D16 0%, ${game.accentHex}33 55%, #161E2E 100%)`,
      }}
    >
      <span className="text-sm font-semibold text-white">{game.title}</span>
      <span className="mt-1 text-xs text-slate-300">{game.currencyName}</span>
    </div>
  );
}

export function StorefrontView() {
  const {
    games,
    autoDeliveryMap,
    recentPublicOrders,
    initialCategoryFilter,
    setInitialCategoryFilter,
    myOrders,
    storeConfig,
    updateStoreConfig,
    heroImageSrc,
    language,
    setLanguage,
    t,
    setSelectedGame,
    setActiveView,
    setActiveReceiptOrder,
    setSupportOpen,
    paymentMethods,
  } = useStore();

  const [selectedCategory, setSelectedCategory] = useState<'all' | StoreCategory>(
    initialCategoryFilter
  );
  const [autoOnly, setAutoOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'packs-desc' | 'alpha'>('featured');
  const [heroStage, setHeroStage] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setSelectedCategory(initialCategoryFilter);
  }, [initialCategoryFilter]);

  useEffect(() => {
    setHeroStage(0);
  }, [heroImageSrc]);

  const visibleLanguages = useMemo(() => {
    const enabledSet = new Set(storeConfig.enabledLanguages);
    const list = LANGUAGE_CATALOG.filter((l) => enabledSet.has(l.code));
    return list.length > 0 ? list : LANGUAGE_CATALOG;
  }, [storeConfig.enabledLanguages]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = games.filter((g) => {
      const cat = g.storeCategory ?? 'Games Topup & Credits';
      if (selectedCategory !== 'all' && cat !== selectedCategory) return false;
      const hasLiveAuto = g.packages.some((p) => Boolean(autoDeliveryMap[`${g.id}:${p.id}`]));
      if (autoOnly && !hasLiveAuto && (g.deliveryMode ?? 'auto') !== 'auto') return false;
      if (q) {
        const match =
          g.title.toLowerCase().includes(q) ||
          g.currencyName.toLowerCase().includes(q) ||
          g.publisher.toLowerCase().includes(q) ||
          cat.toLowerCase().includes(q) ||
          (g.description ?? '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    if (sortBy === 'price-asc') {
      return [...matched].sort((a, b) => {
        const minA = a.packages.length > 0 ? Math.min(...a.packages.map((p) => p.priceUsd)) : 999;
        const minB = b.packages.length > 0 ? Math.min(...b.packages.map((p) => p.priceUsd)) : 999;
        return minA - minB;
      });
    }
    if (sortBy === 'packs-desc') {
      return [...matched].sort((a, b) => b.packages.length - a.packages.length);
    }
    if (sortBy === 'alpha') {
      return [...matched].sort((a, b) => a.title.localeCompare(b.title));
    }
    return matched;
  }, [games, autoDeliveryMap, selectedCategory, autoOnly, searchQuery, sortBy]);

  const showGroupedSections =
    selectedCategory === 'all' && !autoOnly && searchQuery.trim().length === 0 && sortBy === 'featured';

  const groupedSections = useMemo(() => {
    return STORE_CATEGORY_ORDER.map((category) => ({
      category,
      subtitle: CATEGORY_SUBTITLES[category],
      items: filteredGames.filter((g) => (g.storeCategory ?? 'Games Topup & Credits') === category),
    })).filter((group) => group.items.length > 0);
  }, [filteredGames]);

  const activeMethods = paymentMethods.filter((m) => m.enabled);
  const isObsidian = storeConfig.surfaceStyle === 'obsidian';
  const siteDisplayName = storeConfig.customDomain || storeConfig.brandName || 'BauuchaSirNepal';

  const renderProductCard = (game: GameTitle) => {
    const availablePackages = game.packages.filter((p) =>
      isPackageAvailable(storeConfig.outOfStockIds, game.id, p.id)
    );
    const titleInStock =
      isItemInStock(storeConfig.outOfStockIds, game.id) && availablePackages.length > 0;
    const liveAutoEntries = availablePackages
      .map((p) => autoDeliveryMap[`${game.id}:${p.id}`])
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    const liveAutoCount = liveAutoEntries.reduce(
      (sum, entry) => sum + (entry.mode === 'vault' ? (entry.stockCount ?? 0) : 0),
      0
    );
    const hasLiveWebhook = liveAutoEntries.some((entry) => entry.mode === 'webhook');
    const deliverySummary = getDeliverySummaryLabel(
      game.deliveryMode,
      game.deliverySpeed,
      liveAutoCount,
      hasLiveWebhook
    );
    const activePacks = availablePackages.length > 0 ? availablePackages : game.packages;
    const lowestPrice =
      activePacks.length > 0 ? Math.min(...activePacks.map((p) => p.priceUsd)) : 0.99;

    return (
      <button
        key={game.id}
        type="button"
        disabled={!titleInStock}
        data-testid={`game-card-${game.id}`}
        onClick={() => setSelectedGame(game)}
        aria-label={`${t.storefront.topUpNow} ${game.title}`}
        className="text-left group border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0B101B] overflow-hidden flex flex-col transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        style={{ borderRadius: 'var(--brand-radius)' }}
      >
        <div
          className={`${
            storeConfig.cardAspect === '16/9' ? 'aspect-video' : 'aspect-[4/3]'
          } w-full bg-[#090D16] overflow-hidden relative`}
        >
          <GameCardArtwork game={game} />
        </div>

        <div className="p-3.5 sm:p-4 flex-1 w-full flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <span
              data-testid={`stock-status-${game.id}`}
              className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                !titleInStock
                  ? 'text-rose-700 dark:text-rose-400'
                  : deliverySummary.modeLabel === 'Auto Delivery'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {!titleInStock ? (
                t.stock.outOfStock
              ) : deliverySummary.modeLabel === 'Auto Delivery' ? (
                <>
                  <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Auto Delivery · Instant</span>
                </>
              ) : (
                <>
                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Manual · {deliverySummary.etaLabel}</span>
                </>
              )}
            </span>

            <h3 className="text-base font-bold font-display text-slate-900 dark:text-white leading-snug">
              {game.title}
            </h3>
          </div>

          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 w-full">
            <span className="text-sm font-mono tabular-nums text-slate-900 dark:text-white font-bold">
              From {formatCurrency(lowestPrice, storeConfig.defaultCurrency)}
            </span>

            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white rounded-md shrink-0"
              style={{
                backgroundColor: titleInStock
                  ? game.accentHex || storeConfig.accentColor
                  : '#64748B',
              }}
            >
              <span>{titleInStock ? 'Buy' : t.stock.outOfStock}</span>
              {titleInStock ? (
                <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : null}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-7 pb-14">
      {/* Compact Storefront Bar */}
      <div className="border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-[#0A0F1A]/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {activeMethods[0]?.name || 'eSewa'} Instant
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-100 hover:underline cursor-pointer"
            >
              <Phone className="w-3 h-3" aria-hidden="true" />
              <span>{storeConfig.supportPhone}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="theme-mode-toggle"
              aria-label={`Switch to ${storeConfig.themeMode === 'dark' ? 'light' : 'dark'} theme`}
              onClick={() => {
                void updateStoreConfig({
                  themeMode: storeConfig.themeMode === 'dark' ? 'light' : 'dark',
                }).catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B101B] text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {storeConfig.themeMode === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                  <span>Dark</span>
                </>
              )}
            </button>

            <label className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
              <Globe className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span className="sr-only">Language</span>
              <select
                aria-label="Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="bg-transparent border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-500"
              >
                {visibleLanguages.map((l) => (
                  <option key={l.code} value={l.code} className="bg-white dark:bg-slate-900">
                    {l.nativeName}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
              <span className="sr-only">Display Currency</span>
              <select
                aria-label="Display Currency"
                value={storeConfig.defaultCurrency}
                onChange={(e) => {
                  void updateStoreConfig({
                    defaultCurrency: e.target.value as CurrencyCode,
                  }).catch((err) => console.warn('Currency sync skipped:', err));
                }}
                className="bg-transparent border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-500"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c} className="bg-white dark:bg-slate-900">
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* Section 1: Clean Compact Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className={`grid grid-cols-1 lg:grid-cols-12 items-stretch overflow-hidden border relative ${
            isObsidian
              ? 'bg-[#090D16] border-slate-800 text-white'
              : 'bg-white dark:bg-[#0B101B] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white'
          }`}
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-center gap-4 relative z-10">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{storeConfig.heroBadge}</span>
              </div>

              <h1
                className={`font-display font-extrabold tracking-tight leading-[1.08] ${
                  isObsidian ? 'text-white' : 'text-slate-900 dark:text-white'
                }`}
                style={{
                  fontSize: 'clamp(1.65rem, 2.8vw, 2.35rem)',
                  textWrap: 'balance',
                }}
              >
                {storeConfig.heroHeadline}
              </h1>

              <p
                className={`text-sm leading-relaxed max-w-lg ${
                  isObsidian ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {storeConfig.heroSubheadline}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-lg transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap shrink-0"
                style={{ backgroundColor: storeConfig.accentColor }}
              >
                <span>{t.storefront.browseCatalog}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>

              <PWAInstallButton variant="hero" label="Download App" />

              <button
                type="button"
                onClick={() => setActiveView('tracker')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Track Order</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[180px] lg:min-h-[240px] bg-[#060911] overflow-hidden">
            {(() => {
              const activeHeroSrc =
                heroStage === 0
                  ? heroImageSrc || HERO_SHOWCASE_IMAGE
                  : heroStage === 1 && HERO_SHOWCASE_IMAGE !== heroImageSrc
                    ? HERO_SHOWCASE_IMAGE
                    : '';
              return activeHeroSrc && heroStage < 2 ? (
                <img
                  src={activeHeroSrc}
                  alt={`${storeConfig.brandName} instant top-ups showcase`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setHeroStage((prev) =>
                      prev === 0 && HERO_SHOWCASE_IMAGE !== activeHeroSrc ? 1 : 2
                    )
                  }
                  className="w-full h-full object-cover lg:absolute lg:inset-0"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-[#090D16] text-slate-300 p-8">
                  <span className="font-display text-lg font-semibold">
                    {storeConfig.brandName}
                  </span>
                </div>
              );
            })()}
          </div>
        </motion.div>
      </section>

      {/* Section 2: All Products Catalog */}
      <section id="catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h2 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            All Products
          </h2>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="catalog-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.storefront.searchPlaceholder}
                aria-label={t.storefront.searchPlaceholder}
                className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-900 dark:text-slate-100 w-full sm:w-52 focus-visible:outline-2 focus-visible:outline-indigo-500"
              />
            </div>

            <select
              aria-label="Sort products"
              data-testid="catalog-sort-select"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'featured' | 'price-asc' | 'packs-desc' | 'alpha')
              }
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-800 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-500"
            >
              <option value="featured">Sort: Featured</option>
              <option value="alpha">Sort: Title A–Z</option>
              <option value="price-asc">Sort: Lowest Price</option>
              <option value="packs-desc">Sort: Most Packs</option>
            </select>

            <button
              type="button"
              data-testid="auto-delivery-toggle"
              aria-pressed={autoOnly}
              onClick={() => setAutoOnly((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoOnly
                  ? 'text-white border-transparent'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B101B] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              style={autoOnly ? { backgroundColor: storeConfig.accentColor } : undefined}
            >
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Auto Delivery Only</span>
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter products by store category"
          className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 rounded-lg w-fit max-w-full overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'all'}
            onClick={() => {
              setSelectedCategory('all');
              setInitialCategoryFilter('all');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All ({games.length})
          </button>
          {STORE_CATEGORY_ORDER.map((category) => {
            const active = selectedCategory === category;
            const count = games.filter(
              (g) => (g.storeCategory ?? 'Games Topup & Credits') === category
            ).length;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                data-testid={`category-tab-${category}`}
                aria-selected={active}
                onClick={() => {
                  setSelectedCategory(category);
                  setInitialCategoryFilter(category);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {CATEGORY_DISPLAY_LABELS[category]} ({count})
              </button>
            );
          })}
        </div>

        {/* Grouped Catalog Sections or Filtered Results */}
        {filteredGames.length === 0 ? (
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] rounded-xl p-10 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No products match your active filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
                setInitialCategoryFilter('all');
                setAutoOnly(false);
                setSortBy('featured');
              }}
              className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer"
              style={{ backgroundColor: storeConfig.accentColor }}
            >
              Reset Filters
            </button>
          </div>
        ) : showGroupedSections ? (
          <div className="space-y-8">
            {groupedSections.map((group) => (
              <div
                key={group.category}
                data-testid={`category-section-${group.category}`}
                className="space-y-3"
              >
                <div className="flex items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-2">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold font-display text-slate-900 dark:text-white">
                      {CATEGORY_DISPLAY_LABELS[group.category]}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{group.subtitle}</p>
                  </div>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {group.items.length}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {group.items.map(renderProductCard)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredGames.map(renderProductCard)}
          </div>
        )}
      </section>

      {/* Recent Orders · Live */}
      {recentPublicOrders.length > 0 ? (
        <section
          data-testid="public-recent-orders-ticker"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                Recent Orders · Live
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Latest {Math.min(5, recentPublicOrders.length)}
            </span>
          </div>

          <div
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            {recentPublicOrders.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {item.buyerDisplayName}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-700 dark:text-slate-300 truncate">
                    {item.gameTitle} ({item.packageLabel})
                  </span>
                </div>

                <div className="flex items-center gap-3 shrink-0 ml-auto">
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {formatCurrency(item.totalUsd, storeConfig.defaultCurrency)}
                  </span>
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      item.statusLabel === 'Completed'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : item.statusLabel === 'Processing'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {item.statusLabel}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Your Recent Top-Ups */}
      {myOrders.length > 0 ? (
        <section
          data-testid="recent-orders-feed"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
              Your Recent Top-Ups
            </h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {Math.min(5, myOrders.length)} recent
            </span>
          </div>

          <div
            className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] overflow-hidden"
            style={{ borderRadius: 'var(--brand-radius)' }}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#060911] text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-semibold">Order</th>
                    <th className="py-2.5 px-4 font-semibold">Product</th>
                    <th className="py-2.5 px-4 font-semibold">Account</th>
                    <th className="py-2.5 px-4 font-semibold">Amount</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {myOrders.slice(0, 5).map((order) => (
                    <tr
                      key={order.id}
                      onClick={() => setActiveReceiptOrder(order)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {order.orderNumber}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {order.gameTitle}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {order.packageLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {maskPlayerUid(order.playerUid)}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatCurrency(order.totalUsd, storeConfig.defaultCurrency)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            order.status === 'delivered'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : order.status === 'refunded'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {order.status === 'delivered' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : null}
                          <span>
                            {order.status === 'delivered'
                              ? 'Completed'
                              : order.status === 'refunded'
                                ? 'Refunded'
                                : 'Processing'}
                          </span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      {/* Useful Nepal Top-Up Guides (SEO & User Help) */}
      <section
        id="guides"
        data-testid="topup-guides-section"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
            <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
              Quick Top-Up Guides (Nepal)
            </h2>
          </div>
          <a
            href="/all-products"
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Full Catalog
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {NEPAL_TOPUP_GUIDES.map((guide) => (
            <article
              key={guide.id}
              className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-4 sm:p-5 space-y-1.5"
              style={{ borderRadius: 'var(--brand-radius)' }}
            >
              <h3 className="text-sm font-bold font-display text-slate-900 dark:text-white">
                {guide.title}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {guide.summary}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Simple Support, Rules & App Download Section */}
      <section id="policies" data-testid="terms-policies-section" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div
          className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] p-6 sm:p-7 space-y-5"
          style={{ borderRadius: 'var(--brand-radius)' }}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-bold font-display text-slate-900 dark:text-white">
                {t.storefront.trustTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {t.storefront.trustSubtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={buildWhatsAppSupportUrl(
                  storeConfig.supportPhone,
                  `Hi ${storeConfig.brandName}! I have a question before placing a top-up order on ${siteDisplayName}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="storefront-whatsapp-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap shrink-0 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>WhatsApp Support</span>
              </a>
              <button
                type="button"
                onClick={() => setSupportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                style={{ backgroundColor: storeConfig.accentColor }}
              >
                <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.support.buttonLabel}</span>
              </button>
              <PWAInstallButton variant="banner" label="Download App" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs sm:text-sm">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>No Password Required</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                UID top-ups never require your game or Apple password. Never share passwords or OTPs.
              </p>
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <ReceiptText className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" aria-hidden="true" />
                <span>Wrong-UID &amp; Refund Policy</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Check your Player ID before paying. Undeliverable orders refund 100%; credits sent to a valid entered ID are final.
              </p>
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <Zap className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" aria-hidden="true" />
                <span>Auto &amp; Manual ETA</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Auto Delivery codes send instantly after eSewa check. Manual orders finish in 5–15 mins.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
