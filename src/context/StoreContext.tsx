import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  firebaseProjectMeta,
  handleFirestoreError,
  OperationType,
  signInWithGooglePopup,
  signOutFirebase,
  testConnection,
} from '../firebase/client';
import {
  DEFAULT_MERCHANT_QR,
  DEFAULT_STORE_CONFIG,
  FONT_PAIRING_META,
  HERO_SHOWCASE_IMAGE,
  INITIAL_GAMES,
  INITIAL_ORDERS,
  INITIAL_PAYMENT_METHODS,
} from '../data/seedData';
import { LANGUAGE_CATALOG, TRANSLATIONS, type TranslationBundle } from '../i18n/translations';
import type {
  AppView,
  AutoDeliveryAvailabilityMap,
  BannedAccount,
  CartItem,
  DeveloperNotification,
  GameCustomization,
  GameTitle,
  LanguageCode,
  MerchantQrConfig,
  OrderStatus,
  PaymentCategory,
  PaymentMethod,
  SavedPlayerAccount,
  SettlementType,
  StoreCategory,
  StoreConfig,
  TopUpOrder,
  TopUpPackage,
} from '../types/domain';
import {
  buildPublicRecentOrdersFeed,
  type PublicRecentOrderItem,
} from '../utils/seoRenderer';
import {
  applyGameCustomizations,
  calculateCartSummary,
  calculateCheckoutBreakdown,
  calculateOrderTotals,
  generateOrderNumber,
  generateReceiptHash,
  mergeCloudAndLocalPaymentMethods,
  removeSavedAccount,
  resolveMediaSrc,
  sanitizeGameCustomizations,
  sanitizeMediaUrl,
  sanitizePaymentMethodInput,
  sanitizeQrImageUrl,
  sanitizeStoreConfig,
  selectViewerOwnOrders,
  slugifyId,
  sortOrdersNewestFirst,
  upsertSavedAccount,
} from '../utils/commerce';
import {
  formatVerifiedOrderNote,
  type ReceiptVerdict,
} from '../utils/paymentVerification';
import {
  isAccountBanned,
  isMerchantQrConfigured,
  normalizeMerchantId,
} from '../utils/qrGenerator';

const STORAGE_KEYS = {
  config: 'bauchasirnepal_store_config_v4',
  methods: 'bauchasirnepal_payment_methods_v3',
  orders: 'bauchasirnepal_orders_v3',
  myOrderIds: 'bauchasirnepal_my_order_ids_v1',
  lang: 'bauchasirnepal_language_v2',
  localMedia: 'bauchasirnepal_local_media_v1',
  bannedUsers: 'bauchasirnepal_banned_users_v1',
  merchantQr: 'bauchasirnepal_merchant_qr_v1',
  cart: 'bauchasirnepal_cart_v1',
  savedAccounts: 'bauchasirnepal_saved_accounts_v1',
  devNotifications: 'bauchasirnepal_dev_notifications_v1',
  devSound: 'bauchasirnepal_dev_sound_v1',
};

const VALID_ROUTE_CATEGORIES = new Set<StoreCategory>([
  'Special Items',
  'Games Topup & Credits',
  'Gift Card & Codes',
  'Subscription',
  'Live & Creator',
]);

function parseUrlRoute(): {
  view: AppView;
  gameId: string | null;
  category: StoreCategory | 'all';
} {
  if (typeof window === 'undefined') {
    return { view: 'storefront', gameId: null, category: 'all' };
  }
  const pathname = window.location.pathname || '/';
  const params = new URLSearchParams(window.location.search);
  const rawCat = params.get('category') || '';
  const category = VALID_ROUTE_CATEGORIES.has(rawCat as StoreCategory)
    ? (rawCat as StoreCategory)
    : 'all';

  const productMatch = /^\/product\/([a-zA-Z0-9_-]+)\/?$/i.exec(pathname);
  if (productMatch) {
    return { view: 'storefront', gameId: productMatch[1], category: 'all' };
  }
  if (pathname.startsWith('/track')) {
    return { view: 'tracker', gameId: null, category: 'all' };
  }
  if (pathname.startsWith('/rules')) {
    return { view: 'storefront', gameId: null, category: 'all' };
  }
  if (pathname.startsWith('/admin')) {
    return { view: 'admin', gameId: null, category: 'all' };
  }
  if (pathname.startsWith('/developer')) {
    return { view: 'developer', gameId: null, category: 'all' };
  }
  return { view: 'storefront', gameId: null, category };
}

function pushCleanRoute(targetPath: string) {
  if (typeof window === 'undefined') return;
  const current = `${window.location.pathname}${window.location.search}`;
  if (current !== targetPath) {
    try {
      window.history.pushState(null, '', targetPath);
    } catch {
      // Ignore sandboxed history errors
    }
  }
}

const LEGACY_STORAGE_KEYS: Record<keyof typeof STORAGE_KEYS, string> = {
  config: 'kuropay_store_config_v4',
  methods: 'kuropay_payment_methods_v3',
  orders: 'kuropay_orders_v3',
  myOrderIds: 'kuropay_my_order_ids_v1',
  lang: 'kuropay_language_v2',
  localMedia: 'kuropay_local_media_v1',
  bannedUsers: 'kuropay_banned_users_v1',
  merchantQr: 'kuropay_merchant_qr_v1',
  cart: 'kuropay_cart_v1',
  savedAccounts: 'kuropay_saved_accounts_v1',
  devNotifications: 'kuropay_dev_notifications_v1',
  devSound: 'kuropay_dev_sound_v1',
};

const REMOVED_LEGACY_METHOD_PREFIXES = [
  'pm-khalti',
  'pm-fonepay',
  'pm-imepay',
  'pm-connectips',
  'pm-prabhupay',
  'pm-card',
];

function filterLegacyPaymentMethods(methods: PaymentMethod[]): PaymentMethod[] {
  const filtered = methods.filter(
    (m) => !REMOVED_LEGACY_METHOD_PREFIXES.some((prefix) => m.id === prefix || m.id.startsWith(`${prefix}-`))
  );
  return filtered.length > 0 ? filtered : INITIAL_PAYMENT_METHODS;
}

function playPurchaseNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.09, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };
    playTone(587.33, now, 0.14);
    playTone(880, now + 0.11, 0.22);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore audio context autoplay restrictions in headless contexts
  }
}

function compressImageFileToDataUrl(
  file: File,
  maxWidth: number = 960,
  quality: number = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('Empty image data'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or unreadable image file.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          reject(new Error('Could not process this image in browser canvas.'));
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

function recompressDataUrlUnderLimit(
  dataUrl: string,
  maxLength: number = 840_000
): Promise<string> {
  if (
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl) &&
    dataUrl.length <= maxLength
  ) {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => reject(new Error('Invalid image data URL.'));
    img.onload = () => {
      const attempts: Array<{ maxDim: number; quality: number }> = [
        { maxDim: 860, quality: 0.82 },
        { maxDim: 680, quality: 0.72 },
        { maxDim: 500, quality: 0.62 },
        { maxDim: 360, quality: 0.52 },
      ];
      for (const { maxDim, quality } of attempts) {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        try {
          const out = canvas.toDataURL('image/jpeg', quality);
          if (out.length <= maxLength) {
            resolve(out);
            return;
          }
        } catch {
          // Try next dimension/quality
        }
      }
      reject(new Error('Image is still too large after compression. Please pick a smaller image.'));
    };
    img.src = dataUrl;
  });
}

function readLocalJson<T>(key: string, fallback: T, legacyKey?: string): T {
  try {
    const raw =
      window.localStorage.getItem(key) ??
      (legacyKey ? window.localStorage.getItem(legacyKey) : null);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export interface CreateOrderInput {
  game: GameTitle;
  pkg: TopUpPackage;
  playerUid: string;
  serverRegion: string;
  paymentMethod: PaymentMethod;
  buyerEmail: string;
  quantity?: number;
  promoCode?: string;
  overrideDiscountUsd?: number;
  esewaRef?: string;
  payerPhone?: string;
  paymentDate?: string;
  paidAmountNpr?: number;
  proofVerdict?: ReceiptVerdict;
  proofToken?: string;
  hasScreenshot?: boolean;
  confirmed: boolean;
  banPolicyAccepted: boolean;
  skipServerValidation?: boolean;
  playerNickname?: string;
  initialStatus?: 'pending' | 'delivered';
  fulfillmentNote?: string;
}

export interface PendingProductPrefill {
  gameId: string;
  packageId?: string;
  playerUid?: string;
  serverRegion?: string;
}

export interface AddPaymentMethodInput {
  name: string;
  code: string;
  region: string;
  currency: string;
  feePercent: number;
  settlementType: SettlementType;
  category: PaymentCategory;
  alwaysOnline?: boolean;
  qrCodeUrl?: string;
  qrNote?: string;
}

export interface AdminAuthStatus {
  envConfigured: boolean;
  hasPasscode: boolean;
  passcodeLocked?: boolean;
  emailOtpConfigured: boolean;
  ownerEmailMasked: string;
  needsClaim: boolean;
}

interface StoreContextValue {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  adminToken: string | null;
  adminAuthStatus: AdminAuthStatus | null;
  claimFirstAdminPasscode: (passcode: string) => Promise<void>;
  changeAdminPasscode: (newPasscode: string) => Promise<void>;
  requestEmailOtp: () => Promise<string>;
  verifyEmailOtp: (code: string, newPasscode?: string) => Promise<void>;
  loginAdminWithPasscode: (passcode: string) => Promise<void>;
  logoutAdmin: () => void;
  cloudConnected: boolean;
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: TranslationBundle;
  storeConfig: StoreConfig;
  saveStoreConfig: (next: StoreConfig) => Promise<void>;
  updateStoreConfig: (patch: Partial<StoreConfig>) => Promise<void>;
  resetStoreConfig: () => Promise<void>;
  toggleStockItem: (id: string) => Promise<void>;
  heroImageSrc: string;
  localMedia: Record<string, string>;
  uploadCustomImage: (slotKey: string, file: File) => Promise<string>;
  importCustomMediaDataUrl: (slotKey: string, rawDataUrl: string) => Promise<string>;
  updateGameCustomization: (
    gameId: string,
    patchOrUpdater: GameCustomization | ((current: GameCustomization) => GameCustomization)
  ) => Promise<void>;
  resetGameCustomization: (gameId: string) => Promise<void>;
  games: GameTitle[];
  autoDeliveryMap: AutoDeliveryAvailabilityMap;
  recentPublicOrders: PublicRecentOrderItem[];
  initialCategoryFilter: StoreCategory | 'all';
  setInitialCategoryFilter: (cat: StoreCategory | 'all') => void;
  syncServerPublicState: () => Promise<void>;
  paymentMethods: PaymentMethod[];
  merchantQr: MerchantQrConfig;
  saveMerchantQrConfig: (patch: Partial<MerchantQrConfig>) => Promise<void>;
  addPaymentMethod: (input: AddPaymentMethodInput) => Promise<void>;
  togglePaymentMethod: (id: string) => Promise<void>;
  togglePaymentMethod247: (id: string) => Promise<void>;
  updatePaymentMethodQr: (id: string, qrCodeUrl: string, qrNote: string) => Promise<void>;
  deletePaymentMethod: (id: string) => Promise<void>;
  orders: TopUpOrder[];
  myOrders: TopUpOrder[];
  createOrder: (input: CreateOrderInput) => Promise<TopUpOrder>;
  updateOrderStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    fulfillmentNote?: string
  ) => Promise<void>;
  clearSalesHistory: () => Promise<void>;
  bannedAccounts: BannedAccount[];
  activeBan: BannedAccount | null;
  banUserAccount: (input: {
    uid: string;
    email: string;
    reason: string;
    orderId?: string;
  }) => Promise<void>;
  unbanUserAccount: (banId: string) => Promise<void>;
  cartItems: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (item: Omit<CartItem, 'id'>) => void;
  updateCartQuantity: (itemId: string, quantity: number) => void;
  removeFromCart: (itemId: string) => void;
  clearCart: () => void;
  checkoutCart: (opts: {
    paymentMethod: PaymentMethod;
    buyerEmail: string;
    promoCode?: string;
    esewaRef?: string;
    payerPhone?: string;
    paymentDate?: string;
    paidAmountNpr?: number;
    proofVerdict?: ReceiptVerdict;
    proofToken?: string;
    hasScreenshot?: boolean;
    confirmed: boolean;
    banPolicyAccepted: boolean;
    fulfillmentNote?: string;
  }) => Promise<TopUpOrder[]>;
  savedAccounts: SavedPlayerAccount[];
  savePlayerAccount: (entry: Omit<SavedPlayerAccount, 'id' | 'lastUsedAt'>) => void;
  deleteSavedAccount: (accountId: string) => void;
  pendingPrefill: PendingProductPrefill | null;
  clearPendingPrefill: () => void;
  reorderFromOrder: (order: TopUpOrder) => void;
  selectedGame: GameTitle | null;
  setSelectedGame: (game: GameTitle | null) => void;
  activeReceiptOrder: TopUpOrder | null;
  setActiveReceiptOrder: (order: TopUpOrder | null) => void;
  supportOpen: boolean;
  setSupportOpen: (open: boolean) => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  syncSeedToCloud: () => Promise<void>;
  authError: string | null;
  notifications: DeveloperNotification[];
  unreadNotificationCount: number;
  devSoundEnabled: boolean;
  setDevSoundEnabled: (enabled: boolean) => void;
  markNotificationRead: (notifId: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const adminTokenRef = useRef<string | null>(null);
  adminTokenRef.current = adminToken;

  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [initialRoute] = useState(() => parseUrlRoute());
  const [cloudConnected, setCloudConnected] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeViewState, setActiveViewState] = useState<AppView>(initialRoute.view);
  const activeViewRef = useRef<AppView>(initialRoute.view);
  activeViewRef.current = activeViewState;
  const serverVersionRef = useRef<number>(0);
  const initialServerVersionRef = useRef<number | null>(null);
  const initialBootIdRef = useRef<string | null>(null);
  const lastSelfSaveVersionRef = useRef<number>(0);
  const [supportOpen, setSupportOpen] = useState(false);

  const [bannedAccounts, setBannedAccounts] = useState<BannedAccount[]>(() =>
    readLocalJson<BannedAccount[]>(STORAGE_KEYS.bannedUsers, [], LEGACY_STORAGE_KEYS.bannedUsers)
  );
  const bannedAccountsRef = useRef<BannedAccount[]>(bannedAccounts);
  bannedAccountsRef.current = bannedAccounts;
  const [serverBanHit, setServerBanHit] = useState<BannedAccount | null>(null);
  const [autoDeliveryMap, setAutoDeliveryMap] = useState<AutoDeliveryAvailabilityMap>({});
  const [recentPublicOrders, setRecentPublicOrders] = useState<PublicRecentOrderItem[]>(() =>
    buildPublicRecentOrdersFeed([], INITIAL_ORDERS, 10)
  );
  const [initialCategoryFilter, setInitialCategoryFilter] = useState<StoreCategory | 'all'>(
    initialRoute.category
  );

  const [merchantQr, setMerchantQr] = useState<MerchantQrConfig>(() => {
    const saved = readLocalJson<Partial<MerchantQrConfig>>(
      STORAGE_KEYS.merchantQr,
      {},
      LEGACY_STORAGE_KEYS.merchantQr
    );
    return {
      ...DEFAULT_MERCHANT_QR,
      ...saved,
      qrImageUrl: sanitizeQrImageUrl(saved.qrImageUrl, ''),
    };
  });
  const merchantQrRef = useRef<MerchantQrConfig>(merchantQr);
  merchantQrRef.current = merchantQr;

  const [cartItems, setCartItems] = useState<CartItem[]>(() =>
    readLocalJson<CartItem[]>(STORAGE_KEYS.cart, [], LEGACY_STORAGE_KEYS.cart)
  );
  const cartItemsRef = useRef<CartItem[]>(cartItems);
  cartItemsRef.current = cartItems;
  const [cartOpen, setCartOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedPlayerAccount[]>(() =>
    readLocalJson<SavedPlayerAccount[]>(
      STORAGE_KEYS.savedAccounts,
      [],
      LEGACY_STORAGE_KEYS.savedAccounts
    )
  );
  const [pendingPrefill, setPendingPrefill] = useState<PendingProductPrefill | null>(null);

  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const saved = readLocalJson<LanguageCode>(STORAGE_KEYS.lang, 'en', LEGACY_STORAGE_KEYS.lang);
    return saved in TRANSLATIONS ? saved : 'en';
  });
  const languageRef = useRef<LanguageCode>(language);
  languageRef.current = language;

  const [storeConfig, setStoreConfig] = useState<StoreConfig>(() =>
    sanitizeStoreConfig(
      readLocalJson<StoreConfig>(
        STORAGE_KEYS.config,
        DEFAULT_STORE_CONFIG,
        LEGACY_STORAGE_KEYS.config
      )
    )
  );
  const storeConfigRef = useRef<StoreConfig>(storeConfig);
  storeConfigRef.current = storeConfig;
  const storeConfigExistsInCloudRef = useRef<boolean>(false);
  const [localMedia, setLocalMedia] = useState<Record<string, string>>(() =>
    readLocalJson<Record<string, string>>(
      STORAGE_KEYS.localMedia,
      {},
      LEGACY_STORAGE_KEYS.localMedia
    )
  );
  const localMediaRef = useRef<Record<string, string>>(localMedia);
  localMediaRef.current = localMedia;
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(() =>
    filterLegacyPaymentMethods(
      readLocalJson<PaymentMethod[]>(
        STORAGE_KEYS.methods,
        INITIAL_PAYMENT_METHODS,
        LEGACY_STORAGE_KEYS.methods
      ).map((m) => ({
        ...m,
        name: m.id === 'pm-esewa' && m.name === 'eSewa Wallet' ? 'eSewa' : m.name,
        alwaysOnline: m.alwaysOnline ?? true,
        qrCodeUrl: sanitizeQrImageUrl(m.qrCodeUrl, ''),
        qrNote: typeof m.qrNote === 'string' ? m.qrNote : '',
      }))
    )
  );
  const paymentMethodsRef = useRef<PaymentMethod[]>(paymentMethods);
  paymentMethodsRef.current = paymentMethods;
  const deletedMethodIdsRef = useRef<Set<string>>(new Set());
  const [orders, setOrders] = useState<TopUpOrder[]>(() =>
    sortOrdersNewestFirst(
      readLocalJson<TopUpOrder[]>(STORAGE_KEYS.orders, [], LEGACY_STORAGE_KEYS.orders)
        .filter((o) => !o.id.startsWith('ord-seed-'))
        .map((o) => ({
          ...o,
          fulfillmentNote: o.fulfillmentNote ?? '',
        }))
    )
  );
  const [myOrderIds, setMyOrderIds] = useState<string[]>(() =>
    readLocalJson<string[]>(STORAGE_KEYS.myOrderIds, [], LEGACY_STORAGE_KEYS.myOrderIds)
  );
  const ordersRef = useRef<TopUpOrder[]>(orders);
  ordersRef.current = orders;

  const [selectedGameId, setSelectedGameId] = useState<string | null>(initialRoute.gameId);
  const [activeReceiptId, setActiveReceiptId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<DeveloperNotification[]>(() =>
    readLocalJson<DeveloperNotification[]>(
      STORAGE_KEYS.devNotifications,
      [],
      LEGACY_STORAGE_KEYS.devNotifications
    )
  );
  const notificationsRef = useRef<DeveloperNotification[]>(notifications);
  notificationsRef.current = notifications;
  const [devSoundEnabled, setDevSoundEnabled] = useState<boolean>(() =>
    readLocalJson<boolean>(STORAGE_KEYS.devSound, true, LEGACY_STORAGE_KEYS.devSound)
  );
  const devSoundEnabledRef = useRef<boolean>(devSoundEnabled);
  devSoundEnabledRef.current = devSoundEnabled;
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const onPopState = () => {
      const next = parseUrlRoute();
      setActiveViewState(next.view);
      setSelectedGameId(next.gameId);
      setInitialCategoryFilter(next.category);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const setActiveView = useCallback((view: AppView) => {
    setActiveViewState(view);
    if (view !== 'storefront') {
      setSelectedGameId(null);
    }
    const routeByView: Record<AppView, string> = {
      storefront: '/all-products',
      tracker: '/track',
      admin: '/admin',
      developer: '/developer',
    };
    pushCleanRoute(routeByView[view]);
  }, []);

  const isAdmin = Boolean(
    user?.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  // Clean up any stale legacy session unlock key from earlier versions
  useEffect(() => {
    try {
      window.sessionStorage.removeItem('kuropay_dev_unlocked_v1');
    } catch {}
  }, []);

  const publicStorefrontLoadedRef = useRef<boolean>(false);
  const autoPushedOwnerSyncRef = useRef<string | null>(null);

  const applyServerPublicState = useCallback(
    (data: {
      bootId?: string;
      version?: number;
      storeConfig?: Partial<StoreConfig> | null;
      merchantQr?: Partial<MerchantQrConfig> | null;
      paymentMethods?: PaymentMethod[] | null;
      media?: Record<string, string> | null;
      autoDeliveryMap?: AutoDeliveryAvailabilityMap | null;
      recentOrders?: PublicRecentOrderItem[] | null;
    }) => {
      if (typeof data.bootId === 'string' && data.bootId) {
        if (initialBootIdRef.current === null) {
          initialBootIdRef.current = data.bootId;
        } else if (data.bootId !== initialBootIdRef.current) {
          const activeTag = document.activeElement?.tagName;
          const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
          if (!isTyping && activeViewRef.current !== 'developer') {
            window.location.reload();
            return;
          }
          initialBootIdRef.current = data.bootId;
        }
      }
      if (data.media && typeof data.media === 'object' && !Array.isArray(data.media)) {
        const incomingServerMedia: Record<string, string> = {};
        for (const [k, v] of Object.entries(data.media)) {
          if (
            /^[a-zA-Z0-9_-]{1,64}$/.test(k) &&
            typeof v === 'string' &&
            /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(v)
          ) {
            incomingServerMedia[k] = v;
          }
        }
        if (Object.keys(incomingServerMedia).length > 0) {
          setLocalMedia((prev) => {
            const next = { ...prev, ...incomingServerMedia };
            localMediaRef.current = next;
            return next;
          });
        }
      }
      const incomingVersion = typeof data.version === 'number' ? data.version : 0;
      if (typeof data.version === 'number') {
        serverVersionRef.current = Math.max(serverVersionRef.current, data.version);
        if (initialServerVersionRef.current === null) {
          initialServerVersionRef.current = data.version;
        }
      }
      if (data.storeConfig && typeof data.storeConfig === 'object') {
        const currentMs = Date.parse(storeConfigRef.current.updatedAt || '') || 0;
        const incomingMs = Date.parse(String(data.storeConfig.updatedAt || '')) || 0;
        const serverHasEdits = incomingVersion > 1;
        const shouldAcceptServerConfig =
          (serverHasEdits && (!publicStorefrontLoadedRef.current || incomingMs >= currentMs)) ||
          (!publicStorefrontLoadedRef.current && incomingMs > currentMs);

        if (shouldAcceptServerConfig) {
          const nextSanitized = sanitizeStoreConfig({
            ...storeConfigRef.current,
            ...data.storeConfig,
          });
          storeConfigRef.current = nextSanitized;
          setStoreConfig(nextSanitized);
        }
      }
      if (data.merchantQr && typeof data.merchantQr === 'object') {
        const currentQrMs = Date.parse(merchantQrRef.current.updatedAt || '') || 0;
        const incomingQrMs = Date.parse(String(data.merchantQr.updatedAt || '')) || 0;
        if (incomingVersion > 1 || incomingQrMs > currentQrMs) {
          const nextQr: MerchantQrConfig = {
            ...DEFAULT_MERCHANT_QR,
            ...data.merchantQr,
            isPublic: true,
            merchantId: normalizeMerchantId(String(data.merchantQr.merchantId || '')),
            merchantName: String(data.merchantQr.merchantName || '').trim().slice(0, 60),
            qrPayload: String(data.merchantQr.qrPayload || '').slice(0, 600),
            qrImageUrl: sanitizeQrImageUrl(data.merchantQr.qrImageUrl, ''),
            qrNote: String(data.merchantQr.qrNote || '').trim().slice(0, 160),
            updatedAt: String(data.merchantQr.updatedAt || new Date().toISOString()),
          };
          merchantQrRef.current = nextQr;
          setMerchantQr(nextQr);
        }
      }
      if (Array.isArray(data.paymentMethods) && data.paymentMethods.length > 0 && incomingVersion > 1) {
        const nextMethods = filterLegacyPaymentMethods(
          data.paymentMethods.map((m) => ({
            ...m,
            qrCodeUrl: sanitizeQrImageUrl(m.qrCodeUrl, ''),
          }))
        );
        paymentMethodsRef.current = nextMethods;
        setPaymentMethods(nextMethods);
      }
      if (data.autoDeliveryMap && typeof data.autoDeliveryMap === 'object') {
        setAutoDeliveryMap(data.autoDeliveryMap);
      }
      if (Array.isArray(data.recentOrders)) {
        setRecentPublicOrders(data.recentOrders);
      }
    },
    []
  );

  const syncServerPublicState = useCallback(async () => {
    try {
      const res = await fetch('/api/public/store-state', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        bootId?: string;
        version?: number;
        storeConfig?: Partial<StoreConfig> | null;
        merchantQr?: Partial<MerchantQrConfig> | null;
        paymentMethods?: PaymentMethod[] | null;
        media?: Record<string, string> | null;
        autoDeliveryMap?: AutoDeliveryAvailabilityMap | null;
        recentOrders?: PublicRecentOrderItem[] | null;
      };
      applyServerPublicState(data);
    } catch {
      // Ignore network hiccup cleanly
    }
  }, [applyServerPublicState]);

  // Initial server state hydration + SSE live upgrade listener & auto-refresh
  useEffect(() => {
    void syncServerPublicState();

    const onFocus = () => {
      void syncServerPublicState();
    };
    window.addEventListener('focus', onFocus);

    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      es = new EventSource('/api/public/events');
      es.addEventListener('connected', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data || '{}') as {
            bootId?: string;
            version?: number;
          };
          if (typeof payload.bootId === 'string' && payload.bootId) {
            if (initialBootIdRef.current === null) {
              initialBootIdRef.current = payload.bootId;
            } else if (payload.bootId !== initialBootIdRef.current) {
              const activeTag = document.activeElement?.tagName;
              const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
              if (!isTyping && activeViewRef.current !== 'developer') {
                window.location.reload();
                return;
              }
              initialBootIdRef.current = payload.bootId;
            }
          }
          if (typeof payload.version === 'number') {
            if (initialServerVersionRef.current === null) {
              initialServerVersionRef.current = payload.version;
            }
            if (payload.version > serverVersionRef.current) {
              void syncServerPublicState();
            }
          }
        } catch {}
      });
      es.addEventListener('upgrade', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data || '{}') as {
            bootId?: string;
            version?: number;
          };
          const incomingVersion = typeof payload.version === 'number' ? payload.version : 0;
          const bootChanged =
            typeof payload.bootId === 'string' &&
            Boolean(payload.bootId) &&
            initialBootIdRef.current !== null &&
            payload.bootId !== initialBootIdRef.current;

          if (!bootChanged && incomingVersion <= serverVersionRef.current) return;
          void syncServerPublicState();
        } catch {}
      });
    }

    return () => {
      window.removeEventListener('focus', onFocus);
      es?.close();
    };
  }, [syncServerPublicState]);

  // When owner unlocks with adminToken, pull latest cross-device server orders
  useEffect(() => {
    if (!adminToken) return;
    let active = true;
    fetch('/api/admin/orders', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { orders?: TopUpOrder[] } | null) => {
        if (!active || !data?.orders?.length) return;
        setOrders((prev) => {
          const byId = new Map(prev.map((o) => [o.id, o]));
          for (const srvOrd of data.orders!) {
            byId.set(srvOrd.id, srvOrd);
          }
          return sortOrdersNewestFirst(Array.from(byId.values()));
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [adminToken]);

  const refreshAdminAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as AdminAuthStatus;
      setAdminAuthStatus(data);
    } catch {}
  }, []);

  // Load server admin auth status
  useEffect(() => {
    void refreshAdminAuthStatus();
  }, [refreshAdminAuthStatus]);

  // Exchange Firebase owner ID token for short-lived server Bearer token
  useEffect(() => {
    if (!isAdmin || !user) return;
    let active = true;
    user
      .getIdToken()
      .then((idToken) =>
        fetch('/api/admin/firebase-exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        })
      )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; token?: string } | null) => {
        if (active && data?.ok && data.token) {
          adminTokenRef.current = data.token;
          setAdminToken(data.token);
          void refreshAdminAuthStatus();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin, user, refreshAdminAuthStatus]);

  const ensureAdminToken = useCallback(async (): Promise<string | null> => {
    if (adminTokenRef.current) return adminTokenRef.current;
    if (isAdmin && user) {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/admin/firebase-exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        if (res.ok) {
          const data = (await res.json()) as { ok?: boolean; token?: string };
          if (data.ok && data.token) {
            adminTokenRef.current = data.token;
            setAdminToken(data.token);
            return data.token;
          }
        }
      } catch {}
    }
    return null;
  }, [isAdmin, user]);

  // Check ban status with server
  useEffect(() => {
    const checkUid = user?.uid || 'local-merchant';
    const checkEmail = user?.email || '';
    const params = new URLSearchParams();
    if (checkUid) params.set('uid', checkUid);
    if (checkEmail) params.set('email', checkEmail);
    let active = true;
    fetch(`/api/bans/check?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { banned?: boolean; reason?: string } | null) => {
        if (!active || !data) return;
        if (data.banned) {
          setServerBanHit({
            id: `srv-ban-${checkUid}`,
            uid: checkUid,
            email: checkEmail,
            reason: data.reason || 'Account permanently banned for fake payment activity.',
            bannedBy: 'owner',
            createdAt: new Date().toISOString(),
          });
        } else {
          setServerBanHit(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.uid, user?.email, bannedAccounts]);

  const activeBan = useMemo(() => {
    const localMatch = isAccountBanned(
      bannedAccounts,
      user?.uid || 'local-merchant',
      user?.email || null
    );
    return localMatch || serverBanHit;
  }, [bannedAccounts, user?.uid, user?.email, serverBanHit]);

  const claimFirstAdminPasscode = useCallback(
    async (passcode: string) => {
      const idToken = user && isAdmin ? await user.getIdToken() : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminTokenRef.current) {
        headers.Authorization = `Bearer ${adminTokenRef.current}`;
      }
      const res = await fetch('/api/admin/claim', {
        method: 'POST',
        headers,
        body: JSON.stringify({ passcode, idToken }),
      });
      const data = (await res.json()) as { ok?: boolean; token?: string; error?: string };
      if (!res.ok || !data.ok || !data.token) {
        throw new Error(data.error || 'Could not set owner Developer Code.');
      }
      adminTokenRef.current = data.token;
      setAdminToken(data.token);
      setAdminAuthStatus((prev) => ({
        envConfigured: prev?.envConfigured ?? false,
        hasPasscode: true,
        passcodeLocked: false,
        emailOtpConfigured: prev?.emailOtpConfigured ?? false,
        ownerEmailMasked: prev?.ownerEmailMasked || 'ba***@gmail.com',
        needsClaim: false,
      }));
    },
    [user, isAdmin]
  );

  const changeAdminPasscode = useCallback(
    async (newPasscode: string) => {
      const idToken = user && isAdmin ? await user.getIdToken() : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminTokenRef.current) {
        headers.Authorization = `Bearer ${adminTokenRef.current}`;
      }
      const res = await fetch('/api/admin/change-passcode', {
        method: 'POST',
        headers,
        body: JSON.stringify({ newPasscode, idToken }),
      });
      const data = (await res.json()) as { ok?: boolean; token?: string; error?: string };
      if (!res.ok || !data.ok || !data.token) {
        throw new Error(data.error || 'Could not update Developer Code.');
      }
      adminTokenRef.current = data.token;
      setAdminToken(data.token);
      setAdminAuthStatus((prev) => ({
        envConfigured: prev?.envConfigured ?? false,
        hasPasscode: true,
        passcodeLocked: false,
        emailOtpConfigured: prev?.emailOtpConfigured ?? false,
        ownerEmailMasked: prev?.ownerEmailMasked || 'ba***@gmail.com',
        needsClaim: false,
      }));
    },
    [user, isAdmin]
  );

  const requestEmailOtp = useCallback(async (): Promise<string> => {
    const res = await fetch('/api/admin/request-email-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Could not send verification email.');
    }
    return data.message || '6-digit verification code sent to owner email.';
  }, []);

  const verifyEmailOtp = useCallback(async (code: string, newPasscode?: string) => {
    const res = await fetch('/api/admin/verify-email-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, newPasscode }),
    });
    const data = (await res.json()) as { ok?: boolean; token?: string; error?: string };
    if (!res.ok || !data.ok || !data.token) {
      throw new Error(data.error || 'Incorrect verification code.');
    }
    adminTokenRef.current = data.token;
    setAdminToken(data.token);
    setAdminAuthStatus((prev) => ({
      envConfigured: prev?.envConfigured ?? false,
      hasPasscode: newPasscode?.trim() ? true : (prev?.hasPasscode ?? false),
      passcodeLocked: false,
      emailOtpConfigured: prev?.emailOtpConfigured ?? false,
      ownerEmailMasked: prev?.ownerEmailMasked || 'ba***@gmail.com',
      needsClaim: false,
    }));
  }, []);

  const loginAdminWithPasscode = useCallback(async (passcode: string) => {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      token?: string;
      locked?: boolean;
      requiresEmailOtp?: boolean;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.token) {
      if (data.locked || data.requiresEmailOtp) {
        setAdminAuthStatus((prev) =>
          prev
            ? { ...prev, passcodeLocked: true }
            : {
                envConfigured: false,
                hasPasscode: true,
                passcodeLocked: true,
                emailOtpConfigured: false,
                ownerEmailMasked: 'ba***@gmail.com',
                needsClaim: false,
              }
        );
      }
      throw new Error(data.error || 'Incorrect owner Developer Code.');
    }
    adminTokenRef.current = data.token;
    setAdminToken(data.token);
  }, []);

  const logoutAdmin = useCallback(() => {
    adminTokenRef.current = null;
    setAdminToken(null);
  }, []);

  // Apply theme, brand CSS tokens, dynamic font pairing, and language direction
  useEffect(() => {
    const root = document.documentElement;
    if (storeConfig.themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.setProperty('--brand-accent', storeConfig.accentColor);
    const radiusMap = {
      sharp: '0.25rem',
      balanced: '0.75rem',
      soft: '1.25rem',
    };
    root.style.setProperty('--brand-radius', radiusMap[storeConfig.cardRadius]);
    const fonts = FONT_PAIRING_META[storeConfig.fontPairing] ?? FONT_PAIRING_META.outfit;
    root.style.setProperty('--font-display', fonts.displayCss);
    root.style.setProperty('--font-sans', fonts.bodyCss);
    const langMeta = LANGUAGE_CATALOG.find((l) => l.code === language);
    root.lang = language;
    root.dir = langMeta?.dir ?? 'ltr';
  }, [
    storeConfig.themeMode,
    storeConfig.accentColor,
    storeConfig.cardRadius,
    storeConfig.fontPairing,
    language,
  ]);

  // Keep pm-esewa paymentMethod synced with merchantQr
  useEffect(() => {
    setPaymentMethods((prev) =>
      prev.map((m) =>
        m.id === 'pm-esewa' || m.code === 'ESEWA_NP'
          ? {
              ...m,
              merchantId: merchantQr.merchantId,
              merchantName: merchantQr.merchantName,
              qrPayload: merchantQr.qrPayload,
              qrCodeUrl: merchantQr.qrImageUrl || m.qrCodeUrl,
              qrNote: merchantQr.qrNote || m.qrNote,
            }
          : m
      )
    );
  }, [merchantQr]);

  // Cross-tab live synchronization
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('bauchasirnepal_live_sync_v1');
      channelRef.current = ch;
      ch.onmessage = (event) => {
        const msg = event.data as
          | { type: 'config'; payload: StoreConfig }
          | { type: 'methods'; payload: PaymentMethod[] }
          | { type: 'orders'; payload: TopUpOrder[] }
          | { type: 'localMedia'; payload: Record<string, string> }
          | { type: 'notifications'; payload: DeveloperNotification[] }
          | { type: 'merchantQr'; payload: MerchantQrConfig }
          | { type: 'bannedUsers'; payload: BannedAccount[] }
          | undefined;
        if (!msg) return;
        if (msg.type === 'config') setStoreConfig(sanitizeStoreConfig(msg.payload));
        if (msg.type === 'methods') setPaymentMethods(msg.payload);
        if (msg.type === 'orders') setOrders(msg.payload);
        if (msg.type === 'localMedia') setLocalMedia(msg.payload);
        if (msg.type === 'notifications') setNotifications(msg.payload);
        if (msg.type === 'merchantQr') setMerchantQr(msg.payload);
        if (msg.type === 'bannedUsers') setBannedAccounts(msg.payload);
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.config && e.newValue) {
        try {
          setStoreConfig(sanitizeStoreConfig(JSON.parse(e.newValue) as StoreConfig));
        } catch {}
      }
      if (e.key === STORAGE_KEYS.localMedia && e.newValue) {
        try {
          setLocalMedia(JSON.parse(e.newValue) as Record<string, string>);
        } catch {}
      }
      if (e.key === STORAGE_KEYS.methods && e.newValue) {
        try {
          setPaymentMethods(JSON.parse(e.newValue) as PaymentMethod[]);
        } catch {}
      }
      if (e.key === STORAGE_KEYS.orders && e.newValue) {
        try {
          setOrders(JSON.parse(e.newValue) as TopUpOrder[]);
        } catch {}
      }
      if (e.key === STORAGE_KEYS.devNotifications && e.newValue) {
        try {
          setNotifications(JSON.parse(e.newValue) as DeveloperNotification[]);
        } catch {}
      }
      if (e.key === STORAGE_KEYS.merchantQr && e.newValue) {
        try {
          setMerchantQr(JSON.parse(e.newValue) as MerchantQrConfig);
        } catch {}
      }
      if (e.key === STORAGE_KEYS.bannedUsers && e.newValue) {
        try {
          setBannedAccounts(JSON.parse(e.newValue) as BannedAccount[]);
        } catch {}
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, []);

  // Persist local copies safely
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(storeConfig));
    } catch {}
  }, [storeConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.localMedia, JSON.stringify(localMedia));
    } catch {}
  }, [localMedia]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.methods, JSON.stringify(paymentMethods));
    } catch {}
  }, [paymentMethods]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
    } catch {}
  }, [orders]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.myOrderIds, JSON.stringify(myOrderIds));
    } catch {}
  }, [myOrderIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.lang, JSON.stringify(language));
    } catch {}
  }, [language]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.bannedUsers, JSON.stringify(bannedAccounts));
    } catch {}
  }, [bannedAccounts]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.merchantQr, JSON.stringify(merchantQr));
    } catch {}
  }, [merchantQr]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(cartItems));
    } catch {}
  }, [cartItems]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.savedAccounts, JSON.stringify(savedAccounts));
    } catch {}
  }, [savedAccounts]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.devNotifications, JSON.stringify(notifications));
    } catch {}
  }, [notifications]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.devSound, JSON.stringify(devSoundEnabled));
    } catch {}
  }, [devSoundEnabled]);

  // Public listeners for Merchant QR, Storefront Config (prices, branding, SEO), Custom Media, and Payment Gateways
  useEffect(() => {
    const publicQ = query(collection(db, 'publicSettings'), where('isPublic', '==', true), limit(5));
    const unsubPublicQr = onSnapshot(
      publicQ,
      (snapshot) => {
        const esewaDoc = snapshot.docs.find((d) => d.id === 'esewa') ?? snapshot.docs[0];
        if (!esewaDoc) return;
        const data = esewaDoc.data();
        const nextQr: MerchantQrConfig = {
          isPublic: true,
          merchantId: normalizeMerchantId(String(data.merchantId || '')),
          merchantName: String(data.merchantName || '').trim().slice(0, 60),
          qrPayload: String(data.qrPayload || '').slice(0, 600),
          qrImageUrl: sanitizeQrImageUrl(data.qrImageUrl, ''),
          qrNote: String(data.qrNote || '').trim().slice(0, 160),
          updatedAt: timestampToIso(data.updatedAt),
        };
        merchantQrRef.current = nextQr;
        setMerchantQr(nextQr);
      },
      () => {
        // Keep local merchantQr silently if offline
      }
    );

    const publicStoreQ = query(
      collection(db, 'publicStorefront'),
      where('isPublic', '==', true),
      limit(5)
    );
    const unsubPublicStore = onSnapshot(
      publicStoreQ,
      (snapshot) => {
        const liveDoc = snapshot.docs.find((d) => d.id === 'live') ?? snapshot.docs[0];
        if (!liveDoc) return;
        publicStorefrontLoadedRef.current = true;
        const data = liveDoc.data();
        const cloudUpdatedIso = timestampToIso(data.updatedAt);
        const cloudMs = Date.parse(cloudUpdatedIso) || 0;
        const currentMs = Date.parse(storeConfigRef.current.updatedAt || '') || 0;
        const isCurrentDefault =
          storeConfigRef.current.ownerId === 'local-merchant' &&
          storeConfigRef.current.updatedAt === DEFAULT_STORE_CONFIG.updatedAt;

        if (isCurrentDefault || cloudMs >= currentMs || storeConfigRef.current.ownerId !== String(data.ownerId || '')) {
          const nextSanitized = sanitizeStoreConfig({
            id: liveDoc.id,
            ownerId: String(data.ownerId || storeConfigRef.current.ownerId),
            brandName: String(data.brandName || DEFAULT_STORE_CONFIG.brandName),
            heroBadge: String(data.heroBadge || DEFAULT_STORE_CONFIG.heroBadge),
            heroHeadline: String(data.heroHeadline || DEFAULT_STORE_CONFIG.heroHeadline),
            heroSubheadline: String(data.heroSubheadline || DEFAULT_STORE_CONFIG.heroSubheadline),
            heroImageUrl: sanitizeMediaUrl(data.heroImageUrl, DEFAULT_STORE_CONFIG.heroImageUrl),
            heroCaption: String(data.heroCaption || DEFAULT_STORE_CONFIG.heroCaption),
            promoNotice:
              typeof data.promoNotice === 'string'
                ? data.promoNotice
                : DEFAULT_STORE_CONFIG.promoNotice,
            accentColor: String(data.accentColor || DEFAULT_STORE_CONFIG.accentColor),
            themeMode: data.themeMode === 'light' ? 'light' : 'dark',
            cardRadius:
              data.cardRadius === 'sharp' || data.cardRadius === 'soft'
                ? data.cardRadius
                : 'balanced',
            fontPairing: data.fontPairing || DEFAULT_STORE_CONFIG.fontPairing,
            cardAspect: data.cardAspect === '16/9' ? '16/9' : '4/3',
            surfaceStyle: data.surfaceStyle || DEFAULT_STORE_CONFIG.surfaceStyle,
            defaultCurrency: data.defaultCurrency || 'NPR',
            supportEmail: String(data.supportEmail || DEFAULT_STORE_CONFIG.supportEmail),
            supportPhone: String(data.supportPhone || DEFAULT_STORE_CONFIG.supportPhone),
            showBonusRates: Boolean(data.showBonusRates),
            requireDevPin: storeConfigRef.current.requireDevPin,
            developerPinHash: storeConfigRef.current.developerPinHash,
            hasCustomDevPin: storeConfigRef.current.hasCustomDevPin,
            defaultLanguage:
              (data.defaultLanguage as LanguageCode) || DEFAULT_STORE_CONFIG.defaultLanguage,
            enabledLanguages: Array.isArray(data.enabledLanguages)
              ? (data.enabledLanguages as LanguageCode[])
              : DEFAULT_STORE_CONFIG.enabledLanguages,
            outOfStockIds: Array.isArray(data.outOfStockIds)
              ? (data.outOfStockIds as string[])
              : [],
            gameCustomizations: sanitizeGameCustomizations(data.gameCustomizations),
            customDomain:
              typeof data.customDomain === 'string'
                ? data.customDomain
                : DEFAULT_STORE_CONFIG.customDomain,
            seoTitle:
              typeof data.seoTitle === 'string' ? data.seoTitle : DEFAULT_STORE_CONFIG.seoTitle,
            seoDescription:
              typeof data.seoDescription === 'string'
                ? data.seoDescription
                : DEFAULT_STORE_CONFIG.seoDescription,
            seoKeywords:
              typeof data.seoKeywords === 'string'
                ? data.seoKeywords
                : DEFAULT_STORE_CONFIG.seoKeywords,
            googleSiteVerification:
              typeof data.googleSiteVerification === 'string'
                ? data.googleSiteVerification
                : DEFAULT_STORE_CONFIG.googleSiteVerification,
            createdAt: timestampToIso(data.createdAt),
            updatedAt: cloudUpdatedIso,
          });
          storeConfigRef.current = nextSanitized;
          setStoreConfig(nextSanitized);
        }
      },
      () => {}
    );

    const publicMediaQ = query(
      collection(db, 'publicMedia'),
      where('isPublic', '==', true),
      limit(50)
    );
    const unsubPublicMedia = onSnapshot(
      publicMediaQ,
      (snapshot) => {
        if (snapshot.empty) return;
        const incomingMedia: Record<string, string> = {};
        for (const d of snapshot.docs) {
          const data = d.data();
          const key = typeof data.key === 'string' && data.key ? data.key : d.id;
          const dataUrl = typeof data.dataUrl === 'string' ? data.dataUrl : '';
          if (
            /^[a-zA-Z0-9_-]{1,64}$/.test(key) &&
            /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl)
          ) {
            incomingMedia[key] = dataUrl;
          }
        }
        if (Object.keys(incomingMedia).length > 0) {
          setLocalMedia((prev) => {
            const next = { ...prev, ...incomingMedia };
            localMediaRef.current = next;
            return next;
          });
        }
      },
      () => {}
    );

    const publicMethodsQ = query(
      collection(db, 'publicPaymentMethods'),
      where('isPublic', '==', true),
      limit(30)
    );
    const unsubPublicMethods = onSnapshot(
      publicMethodsQ,
      (snapshot) => {
        if (snapshot.empty) return;
        const cloudMethods: PaymentMethod[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || 'local-merchant'),
            name: String(data.name || ''),
            code: String(data.code || ''),
            region: String(data.region || ''),
            currency: String(data.currency || 'NPR'),
            feePercent: Number(data.feePercent ?? 0),
            settlementType: data.settlementType || 'instant',
            category: data.category || 'ewallet',
            enabled: Boolean(data.enabled),
            alwaysOnline: data.alwaysOnline !== false,
            qrCodeUrl: sanitizeMediaUrl(data.qrCodeUrl, ''),
            qrNote: String(data.qrNote || ''),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        });
        setPaymentMethods((prev) =>
          filterLegacyPaymentMethods(
            mergeCloudAndLocalPaymentMethods(cloudMethods, prev, deletedMethodIdsRef.current)
          )
        );
      },
      () => {}
    );

    return () => {
      unsubPublicQr();
      unsubPublicStore();
      unsubPublicMedia();
      unsubPublicMethods();
    };
  }, []);

  // Boot testConnection & auth listener
  useEffect(() => {
    testConnection().then((ok) => setCloudConnected(ok));
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        const currentLang = languageRef.current;
        const userRef = doc(db, 'users', nextUser.uid);
        const privateRef = doc(db, 'users', nextUser.uid, 'private', 'info');
        try {
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) {
            await updateDoc(userRef, {
              displayName: (nextUser.displayName || 'Merchant').slice(0, 80),
              preferredLanguage: currentLang,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || 'Merchant').slice(0, 80),
              preferredLanguage: currentLang,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          const privSnap = await getDoc(privateRef);
          if (privSnap.exists()) {
            await updateDoc(privateRef, {
              email: (nextUser.email || '').slice(0, 200),
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(privateRef, {
              uid: nextUser.uid,
              email: (nextUser.email || '').slice(0, 200),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.warn('User profile sync skipped:', err);
        }
      }
    });
    return unsub;
  }, []);

  // Live Firestore listeners ONLY when authReady && user
  const uid = user?.uid ?? null;
  useEffect(() => {
    storeConfigExistsInCloudRef.current = false;
    if (!authReady || !uid) return;

    const configDocId = `cfg_${uid}`;
    const configRef = doc(db, 'storeConfigs', configDocId);
    const unsubConfig = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          storeConfigExistsInCloudRef.current = true;
          const data = snap.data();
          const cloudUpdatedIso = timestampToIso(data.updatedAt);
          const cloudUpdatedMs = Date.parse(cloudUpdatedIso) || 0;
          const currentUpdatedMs = Date.parse(storeConfigRef.current.updatedAt || '') || 0;
          const isCurrentDefault =
            storeConfigRef.current.ownerId === 'local-merchant' &&
            storeConfigRef.current.updatedAt === DEFAULT_STORE_CONFIG.updatedAt;
          if (!isCurrentDefault && cloudUpdatedMs < currentUpdatedMs) {
            return;
          }
          const nextSanitized = sanitizeStoreConfig({
            id: snap.id,
            ownerId: String(data.ownerId || uid),
            brandName: String(data.brandName || DEFAULT_STORE_CONFIG.brandName),
            heroBadge: String(data.heroBadge || DEFAULT_STORE_CONFIG.heroBadge),
            heroHeadline: String(data.heroHeadline || DEFAULT_STORE_CONFIG.heroHeadline),
            heroSubheadline: String(data.heroSubheadline || DEFAULT_STORE_CONFIG.heroSubheadline),
            heroImageUrl: sanitizeMediaUrl(data.heroImageUrl, DEFAULT_STORE_CONFIG.heroImageUrl),
            heroCaption: String(data.heroCaption || DEFAULT_STORE_CONFIG.heroCaption),
            promoNotice:
              typeof data.promoNotice === 'string'
                ? data.promoNotice
                : DEFAULT_STORE_CONFIG.promoNotice,
            accentColor: String(data.accentColor || DEFAULT_STORE_CONFIG.accentColor),
            themeMode: data.themeMode === 'light' ? 'light' : 'dark',
            cardRadius:
              data.cardRadius === 'sharp' || data.cardRadius === 'soft'
                ? data.cardRadius
                : 'balanced',
            fontPairing: data.fontPairing || DEFAULT_STORE_CONFIG.fontPairing,
            cardAspect: data.cardAspect === '16/9' ? '16/9' : '4/3',
            surfaceStyle: data.surfaceStyle || DEFAULT_STORE_CONFIG.surfaceStyle,
            defaultCurrency: data.defaultCurrency || 'NPR',
            supportEmail: String(data.supportEmail || DEFAULT_STORE_CONFIG.supportEmail),
            supportPhone: String(data.supportPhone || DEFAULT_STORE_CONFIG.supportPhone),
            showBonusRates: Boolean(data.showBonusRates),
            requireDevPin: true,
            developerPinHash: 'UNSET-SERVER-AUTH',
            hasCustomDevPin: false,
            defaultLanguage:
              (data.defaultLanguage as LanguageCode) || DEFAULT_STORE_CONFIG.defaultLanguage,
            enabledLanguages: Array.isArray(data.enabledLanguages)
              ? (data.enabledLanguages as LanguageCode[])
              : DEFAULT_STORE_CONFIG.enabledLanguages,
            outOfStockIds: Array.isArray(data.outOfStockIds)
              ? (data.outOfStockIds as string[])
              : [],
            gameCustomizations: sanitizeGameCustomizations(data.gameCustomizations),
            customDomain: storeConfigRef.current.customDomain,
            seoTitle: storeConfigRef.current.seoTitle,
            seoDescription: storeConfigRef.current.seoDescription,
            seoKeywords: storeConfigRef.current.seoKeywords,
            googleSiteVerification: storeConfigRef.current.googleSiteVerification,
            createdAt: timestampToIso(data.createdAt),
            updatedAt: cloudUpdatedIso,
          });
          storeConfigRef.current = nextSanitized;
          setStoreConfig(nextSanitized);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, `storeConfigs/${configDocId}`);
        } catch {
          setAuthError('Cloud store settings listener could not connect. Local changes remain active.');
        }
      }
    );

    const methodsQuery = isAdmin
      ? query(collection(db, 'paymentMethods'), limit(50))
      : query(collection(db, 'paymentMethods'), where('ownerId', '==', uid), limit(50));

    const unsubMethods = onSnapshot(
      methodsQuery,
      (snapshot) => {
        const cloudMethods: PaymentMethod[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            name: String(data.name || ''),
            code: String(data.code || ''),
            region: String(data.region || ''),
            currency: String(data.currency || 'NPR'),
            feePercent: Number(data.feePercent ?? 0),
            settlementType: data.settlementType || 'instant',
            category: data.category || 'ewallet',
            enabled: Boolean(data.enabled),
            alwaysOnline: data.alwaysOnline !== false,
            qrCodeUrl: sanitizeMediaUrl(data.qrCodeUrl, ''),
            qrNote: String(data.qrNote || ''),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        });
        if (cloudMethods.length > 0) {
          setPaymentMethods((prev) =>
            filterLegacyPaymentMethods(
              mergeCloudAndLocalPaymentMethods(cloudMethods, prev, deletedMethodIdsRef.current)
            )
          );
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'paymentMethods');
        } catch {
          setAuthError('Cloud payment gateways listener encountered a permission or network issue.');
        }
      }
    );

    const ordersQuery = isAdmin
      ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(50))
      : query(collection(db, 'orders'), where('buyerId', '==', uid), limit(50));

    const unsubOrders = onSnapshot(
      ordersQuery,
      (snapshot) => {
        if (!snapshot.empty) {
          const cloudOrders: TopUpOrder[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              buyerId: String(data.buyerId || uid),
              buyerEmail: String(data.buyerEmail || ''),
              orderNumber: String(data.orderNumber || ''),
              gameId: String(data.gameId || ''),
              gameTitle: String(data.gameTitle || ''),
              packageId: String(data.packageId || ''),
              packageLabel: String(data.packageLabel || ''),
              currencyAmount: Number(data.currencyAmount ?? 0),
              bonusAmount: Number(data.bonusAmount ?? 0),
              playerUid: String(data.playerUid || ''),
              serverRegion: String(data.serverRegion || ''),
              paymentMethodId: String(data.paymentMethodId || ''),
              paymentMethodName: String(data.paymentMethodName || ''),
              subtotalUsd: Number(data.subtotalUsd ?? 0),
              feeUsd: Number(data.feeUsd ?? 0),
              totalUsd: Number(data.totalUsd ?? 0),
              displayCurrency: data.displayCurrency || 'NPR',
              status: data.status || 'pending',
              receiptHash: String(data.receiptHash || ''),
              fulfillmentNote: String(data.fulfillmentNote || ''),
              createdAt: timestampToIso(data.createdAt),
              updatedAt: timestampToIso(data.updatedAt),
            };
          });
          setOrders((prev) => {
            const cloudIds = new Set(cloudOrders.map((o) => o.id));
            const localOnly = prev.filter((o) => o.buyerId === 'local-merchant' && !cloudIds.has(o.id));
            return sortOrdersNewestFirst([...cloudOrders, ...localOnly]);
          });
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'orders');
        } catch {
          setAuthError('Cloud orders listener encountered a permission or network issue.');
        }
      }
    );

    const bansQuery = isAdmin
      ? query(collection(db, 'bannedUsers'), limit(100))
      : query(collection(db, 'bannedUsers'), where('uid', '==', uid), limit(10));

    const unsubBans = onSnapshot(
      bansQuery,
      (snapshot) => {
        const cloudBans: BannedAccount[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid || d.id),
            email: String(data.email || ''),
            reason: String(data.reason || 'Fake payment activity'),
            bannedBy: String(data.bannedBy || 'owner'),
            createdAt: timestampToIso(data.createdAt),
          };
        });
        if (cloudBans.length > 0) {
          setBannedAccounts((prev) => {
            const cloudIds = new Set(cloudBans.map((b) => b.id));
            const localOnly = prev.filter((b) => !cloudIds.has(b.id));
            return [...cloudBans, ...localOnly];
          });
        }
      },
      () => {}
    );

    const notifQuery = isAdmin
      ? query(collection(db, 'developerNotifications'), orderBy('createdAt', 'desc'), limit(30))
      : query(collection(db, 'developerNotifications'), where('buyerId', '==', uid), limit(30));

    const unsubNotifications = onSnapshot(
      notifQuery,
      (snapshot) => {
        if (!snapshot.empty) {
          const cloudNotifs: DeveloperNotification[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              orderId: String(data.orderId || ''),
              orderNumber: String(data.orderNumber || ''),
              buyerId: String(data.buyerId || uid),
              buyerEmail: String(data.buyerEmail || ''),
              gameId: String(data.gameId || ''),
              gameTitle: String(data.gameTitle || ''),
              packageLabel: String(data.packageLabel || ''),
              playerUid: String(data.playerUid || ''),
              playerNickname: String(data.playerNickname || '') || undefined,
              totalUsd: Number(data.totalUsd ?? 0),
              displayCurrency: data.displayCurrency || 'NPR',
              paymentMethodName: String(data.paymentMethodName || ''),
              status: data.status || 'pending',
              read: Boolean(data.read),
              createdAt: timestampToIso(data.createdAt),
            };
          });
          setNotifications((prev) => {
            const cloudIds = new Set(cloudNotifs.map((n) => n.id));
            const localOnly = prev.filter(
              (n) => n.buyerId === 'local-merchant' && !cloudIds.has(n.id)
            );
            return [...cloudNotifs, ...localOnly]
              .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
              .slice(0, 50);
          });
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'developerNotifications');
        } catch {}
      }
    );

    return () => {
      unsubConfig();
      unsubMethods();
      unsubOrders();
      unsubBans();
      unsubNotifications();
    };
  }, [authReady, uid, isAdmin]);

  const setLanguage = useCallback(
    (lang: LanguageCode) => {
      setLanguageState(lang);
      if (user?.uid && user.emailVerified) {
        const userRef = doc(db, 'users', user.uid);
        void (async () => {
          try {
            const snap = await getDoc(userRef);
            if (snap.exists()) {
              await updateDoc(userRef, {
                preferredLanguage: lang,
                updatedAt: serverTimestamp(),
              });
            } else {
              await setDoc(userRef, {
                uid: user.uid,
                displayName: (user.displayName || 'Merchant').slice(0, 80),
                preferredLanguage: lang,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          } catch (err) {
            console.warn('Language preference sync skipped:', err);
          }
        })();
      }
    },
    [user]
  );

  const syncPaymentMethodsToServer = useCallback(
    async (nextMethods: PaymentMethod[]) => {
      const token = await ensureAdminToken();
      if (!token) return;
      try {
        const res = await fetch('/api/admin/store-state', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ paymentMethods: nextMethods }),
        });
        if (res.ok) {
          const data = (await res.json()) as { version?: number };
          if (typeof data.version === 'number') {
            lastSelfSaveVersionRef.current = data.version;
            serverVersionRef.current = Math.max(serverVersionRef.current, data.version);
          }
        }
      } catch {}
    },
    [ensureAdminToken]
  );

  const writePublicStorefrontDoc = useCallback(
    async (sanitized: StoreConfig, ownerUid: string) => {
      const publicRef = doc(db, 'publicStorefront', 'live');
      const publicFields = {
        isPublic: true,
        brandName: sanitized.brandName,
        heroBadge: sanitized.heroBadge,
        heroHeadline: sanitized.heroHeadline,
        heroSubheadline: sanitized.heroSubheadline,
        heroImageUrl: sanitized.heroImageUrl,
        heroCaption: sanitized.heroCaption,
        promoNotice: sanitized.promoNotice,
        accentColor: sanitized.accentColor,
        themeMode: sanitized.themeMode,
        cardRadius: sanitized.cardRadius,
        fontPairing: sanitized.fontPairing,
        cardAspect: sanitized.cardAspect,
        surfaceStyle: sanitized.surfaceStyle,
        defaultCurrency: sanitized.defaultCurrency,
        supportEmail: sanitized.supportEmail,
        supportPhone: sanitized.supportPhone,
        showBonusRates: sanitized.showBonusRates,
        defaultLanguage: sanitized.defaultLanguage,
        enabledLanguages: sanitized.enabledLanguages,
        outOfStockIds: sanitized.outOfStockIds,
        gameCustomizations: sanitized.gameCustomizations,
        customDomain: (sanitized.customDomain || '').slice(0, 120),
        seoTitle: (sanitized.seoTitle || '').slice(0, 120),
        seoDescription: (sanitized.seoDescription || '').slice(0, 320),
        seoKeywords: (sanitized.seoKeywords || '').slice(0, 320),
        googleSiteVerification: (sanitized.googleSiteVerification || '').slice(0, 120),
        updatedAt: serverTimestamp(),
      };
      const snap = await getDoc(publicRef);
      if (snap.exists()) {
        await updateDoc(publicRef, publicFields);
      } else {
        await setDoc(publicRef, {
          ownerId: ownerUid,
          ...publicFields,
          createdAt: serverTimestamp(),
        });
      }
      publicStorefrontLoadedRef.current = true;
    },
    []
  );

  const writePublicMediaDoc = useCallback(
    async (rawKey: string, dataUrl: string, ownerUid: string) => {
      const cleanKey = slugifyId(rawKey).slice(0, 64);
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleanKey)) {
        return;
      }
      const safeDataUrl = await recompressDataUrlUnderLimit(dataUrl, 840_000);
      const mediaRef = doc(db, 'publicMedia', cleanKey);
      const snap = await getDoc(mediaRef);
      if (snap.exists()) {
        await updateDoc(mediaRef, {
          isPublic: true,
          dataUrl: safeDataUrl,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(mediaRef, {
          isPublic: true,
          ownerId: ownerUid,
          key: cleanKey,
          dataUrl: safeDataUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    },
    []
  );

  const writePublicPaymentGatewayDoc = useCallback(
    async (method: PaymentMethod, ownerUid: string) => {
      const pubRef = doc(db, 'publicPaymentMethods', method.id);
      const safeUrl = (method.qrCodeUrl ?? '').length <= 500 ? (method.qrCodeUrl ?? '') : '';
      const payload = {
        isPublic: true,
        name: method.name.slice(0, 60),
        region: method.region.slice(0, 60),
        currency: method.currency.slice(0, 8),
        feePercent: method.feePercent,
        settlementType: method.settlementType,
        category: method.category,
        enabled: Boolean(method.enabled),
        alwaysOnline: method.alwaysOnline !== false,
        qrCodeUrl: safeUrl,
        qrNote: (method.qrNote ?? '').slice(0, 160),
        updatedAt: serverTimestamp(),
      };
      const snap = await getDoc(pubRef);
      if (snap.exists()) {
        await updateDoc(pubRef, payload);
      } else {
        await setDoc(pubRef, {
          ownerId: ownerUid,
          code: method.code.slice(0, 32),
          ...payload,
          createdAt: serverTimestamp(),
        });
      }
    },
    []
  );

  const saveStoreConfig = useCallback(
    async (next: StoreConfig) => {
      const sanitized = sanitizeStoreConfig({
        ...next,
        updatedAt: new Date().toISOString(),
      });
      storeConfigRef.current = sanitized;
      setStoreConfig(sanitized);
      channelRef.current?.postMessage({ type: 'config', payload: sanitized });

      let serverSynced = false;
      let serverErrorMsg: string | null = null;
      const token = await ensureAdminToken();
      if (token) {
        try {
          const {
            developerPinHash: _pin,
            requireDevPin: _req,
            hasCustomDevPin: _custom,
            ...publicConfig
          } = sanitized;
          const res = await fetch('/api/admin/store-state', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ storeConfig: publicConfig }),
          });
          if (res.ok) {
            serverSynced = true;
            const data = (await res.json()) as { version?: number };
            if (typeof data.version === 'number') {
              lastSelfSaveVersionRef.current = data.version;
              serverVersionRef.current = Math.max(serverVersionRef.current, data.version);
            }
          } else {
            const errData = (await res.json().catch(() => ({}))) as { error?: string };
            serverErrorMsg = errData.error || 'Could not publish store settings to server.';
          }
        } catch (err) {
          serverErrorMsg = err instanceof Error ? err.message : 'Server sync failed.';
        }
      }

      if (user?.uid && user.emailVerified) {
        const configId = `cfg_${user.uid}`;
        const ref = doc(db, 'storeConfigs', configId);
        const updatableFields = {
          brandName: sanitized.brandName,
          heroBadge: sanitized.heroBadge,
          heroHeadline: sanitized.heroHeadline,
          heroSubheadline: sanitized.heroSubheadline,
          heroImageUrl: sanitized.heroImageUrl,
          heroCaption: sanitized.heroCaption,
          promoNotice: sanitized.promoNotice,
          accentColor: sanitized.accentColor,
          themeMode: sanitized.themeMode,
          cardRadius: sanitized.cardRadius,
          fontPairing: sanitized.fontPairing,
          cardAspect: sanitized.cardAspect,
          surfaceStyle: sanitized.surfaceStyle,
          defaultCurrency: sanitized.defaultCurrency,
          supportEmail: sanitized.supportEmail,
          supportPhone: sanitized.supportPhone,
          showBonusRates: sanitized.showBonusRates,
          requireDevPin: sanitized.requireDevPin,
          developerPinHash: sanitized.developerPinHash,
          hasCustomDevPin: sanitized.hasCustomDevPin,
          defaultLanguage: sanitized.defaultLanguage,
          enabledLanguages: sanitized.enabledLanguages,
          outOfStockIds: sanitized.outOfStockIds,
          gameCustomizations: sanitized.gameCustomizations,
          updatedAt: serverTimestamp(),
        };

        try {
          if (!storeConfigExistsInCloudRef.current) {
            const snap = await getDoc(ref);
            storeConfigExistsInCloudRef.current = snap.exists();
          }

          if (storeConfigExistsInCloudRef.current) {
            await updateDoc(ref, updatableFields);
          } else {
            await setDoc(ref, {
              ownerId: user.uid,
              ...updatableFields,
              createdAt: serverTimestamp(),
            });
            storeConfigExistsInCloudRef.current = true;
          }

          if (isAdmin) {
            await writePublicStorefrontDoc(sanitized, user.uid);
          }
        } catch (error) {
          if (!serverSynced) {
            handleFirestoreError(error, OperationType.WRITE, `storeConfigs/${configId}`);
          } else {
            console.warn('Firestore storeConfig backup write skipped:', error);
          }
        }
      }

      if (!serverSynced && serverErrorMsg && !user?.uid) {
        throw new Error(serverErrorMsg);
      }
    },
    [user, isAdmin, ensureAdminToken, writePublicStorefrontDoc]
  );

  const updateStoreConfig = useCallback(
    async (patch: Partial<StoreConfig>) => {
      const base = storeConfigRef.current;
      await saveStoreConfig({
        ...base,
        ...patch,
      });
    },
    [saveStoreConfig]
  );

  const toggleStockItem = useCallback(
    async (id: string) => {
      const base = storeConfigRef.current;
      const exists = base.outOfStockIds.includes(id);
      const nextOut = exists
        ? base.outOfStockIds.filter((item) => item !== id)
        : [...base.outOfStockIds, id];
      await saveStoreConfig({
        ...base,
        outOfStockIds: nextOut,
      });
    },
    [saveStoreConfig]
  );

  const importCustomMediaDataUrl = useCallback(
    async (slotKey: string, rawDataUrl: string): Promise<string> => {
      const dataUrl = await recompressDataUrlUnderLimit(rawDataUrl, 840_000);
      const cleanKey = slugifyId(slotKey).slice(0, 64);

      const nextMedia = { ...localMediaRef.current, [cleanKey]: dataUrl };
      localMediaRef.current = nextMedia;
      setLocalMedia(nextMedia);
      channelRef.current?.postMessage({ type: 'localMedia', payload: nextMedia });
      try {
        window.localStorage.setItem(STORAGE_KEYS.localMedia, JSON.stringify(nextMedia));
      } catch {
        // Quota fallback: keep in-memory state + cloud upload
      }

      if (user?.uid && user.emailVerified && isAdmin) {
        try {
          await writePublicMediaDoc(cleanKey, dataUrl, user.uid);
        } catch (err) {
          console.warn('Cloud publicMedia upload skipped:', err);
        }
      }

      const token = await ensureAdminToken();
      if (token) {
        try {
          const res = await fetch('/api/admin/media', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ key: cleanKey, dataUrl }),
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              ok?: boolean;
              url?: string;
              version?: number;
            };
            if (payload.ok && payload.url) {
              if (typeof payload.version === 'number') {
                lastSelfSaveVersionRef.current = payload.version;
                serverVersionRef.current = Math.max(serverVersionRef.current, payload.version);
              }
              return payload.url;
            }
          }
        } catch {
          // Keep local-media + Firestore publicMedia intact
        }
      }

      return `local-media:${cleanKey}`;
    },
    [user, isAdmin, ensureAdminToken, writePublicMediaDoc]
  );

  const uploadCustomImage = useCallback(
    async (slotKey: string, file: File): Promise<string> => {
      let dataUrl = await compressImageFileToDataUrl(file, 720, 0.8);
      if (dataUrl.length > 840_000) {
        dataUrl = await compressImageFileToDataUrl(file, 520, 0.66);
      }
      if (dataUrl.length > 840_000) {
        dataUrl = await compressImageFileToDataUrl(file, 380, 0.56);
      }
      return importCustomMediaDataUrl(slotKey, dataUrl);
    },
    [importCustomMediaDataUrl]
  );

  const updateGameCustomization = useCallback(
    async (
      gameId: string,
      patchOrUpdater: GameCustomization | ((current: GameCustomization) => GameCustomization)
    ) => {
      const base = storeConfigRef.current;
      const current = base.gameCustomizations?.[gameId] ?? {};
      const updatedEntry =
        typeof patchOrUpdater === 'function'
          ? patchOrUpdater(current)
          : { ...current, ...patchOrUpdater };
      const nextCustomizations = {
        ...base.gameCustomizations,
        [gameId]: updatedEntry,
      };
      await saveStoreConfig({
        ...base,
        gameCustomizations: nextCustomizations,
      });
    },
    [saveStoreConfig]
  );

  const resetGameCustomization = useCallback(
    async (gameId: string) => {
      const base = storeConfigRef.current;
      const nextCustomizations = { ...base.gameCustomizations };
      delete nextCustomizations[gameId];
      await saveStoreConfig({
        ...base,
        gameCustomizations: nextCustomizations,
      });
    },
    [saveStoreConfig]
  );

  const resetStoreConfig = useCallback(async () => {
    localMediaRef.current = {};
    setLocalMedia({});
    channelRef.current?.postMessage({ type: 'localMedia', payload: {} });
    try {
      window.localStorage.removeItem(STORAGE_KEYS.localMedia);
    } catch {}
    await saveStoreConfig(DEFAULT_STORE_CONFIG);
  }, [saveStoreConfig]);

  const saveMerchantQrConfig = useCallback(
    async (patch: Partial<MerchantQrConfig>) => {
      const base = merchantQrRef.current;
      const nextMerchantId = normalizeMerchantId(
        'merchantId' in patch ? (patch.merchantId ?? '') : base.merchantId
      );
      const nextMerchantName = ('merchantName' in patch ? (patch.merchantName ?? '') : base.merchantName)
        .trim()
        .slice(0, 60);
      const rawPayload = ('qrPayload' in patch ? (patch.qrPayload ?? '') : base.qrPayload)
        .trim()
        .slice(0, 600);
      const nextImageUrl = sanitizeQrImageUrl(
        'qrImageUrl' in patch ? (patch.qrImageUrl ?? '') : base.qrImageUrl,
        ''
      );
      const nextNote = ('qrNote' in patch ? (patch.qrNote ?? '') : base.qrNote)
        .trim()
        .slice(0, 160);
      const nextQr: MerchantQrConfig = {
        isPublic: true,
        merchantId: nextMerchantId,
        merchantName: nextMerchantName,
        qrPayload: rawPayload,
        qrImageUrl: nextImageUrl,
        qrNote: nextNote,
        updatedAt: new Date().toISOString(),
      };

      merchantQrRef.current = nextQr;
      setMerchantQr(nextQr);
      channelRef.current?.postMessage({ type: 'merchantQr', payload: nextQr });

      const token = await ensureAdminToken();
      if (token) {
        const res = await fetch('/api/admin/merchant-qr', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(nextQr),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || 'Could not publish eSewa QR to server.');
        }
        const okData = (await res.json()) as { version?: number };
        if (typeof okData.version === 'number') {
          lastSelfSaveVersionRef.current = okData.version;
          serverVersionRef.current = Math.max(serverVersionRef.current, okData.version);
        }
      }

      if (user?.uid && user.emailVerified && isAdmin) {
        const ref = doc(db, 'publicSettings', 'esewa');
        try {
          const snap = await getDoc(ref);
          const payload = {
            isPublic: true,
            merchantId: nextQr.merchantId,
            merchantName: nextQr.merchantName,
            qrPayload: nextQr.qrPayload,
            qrImageUrl: nextQr.qrImageUrl,
            qrNote: nextQr.qrNote,
            updatedAt: serverTimestamp(),
          };
          if (snap.exists()) {
            await updateDoc(ref, payload);
          } else {
            await setDoc(ref, payload);
          }
        } catch (error) {
          console.warn('Firestore merchant QR backup write skipped:', error);
        }
      }
    },
    [user, isAdmin, ensureAdminToken]
  );

  const addPaymentMethod = useCallback(
    async (input: AddPaymentMethodInput) => {
      const clean = sanitizePaymentMethodInput(input);
      const id = slugifyId(`pm-${clean.code.toLowerCase()}-${Date.now().toString(36)}`);
      const nowIso = new Date().toISOString();
      const cleanQrUrl = sanitizeMediaUrl(input.qrCodeUrl, '');
      const cleanQrNote = (input.qrNote ?? '').trim().slice(0, 160);
      const newMethod: PaymentMethod = {
        id,
        ownerId: user?.uid || 'local-merchant',
        name: clean.name,
        code: clean.code,
        region: clean.region,
        currency: clean.currency,
        feePercent: clean.feePercent,
        settlementType: input.settlementType,
        category: input.category,
        enabled: true,
        alwaysOnline: input.alwaysOnline ?? true,
        qrCodeUrl: cleanQrUrl,
        qrNote: cleanQrNote,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const nextList = [newMethod, ...paymentMethodsRef.current];
      paymentMethodsRef.current = nextList;
      setPaymentMethods(nextList);
      channelRef.current?.postMessage({ type: 'methods', payload: nextList });
      void syncPaymentMethodsToServer(nextList);

      if (user?.uid && user.emailVerified) {
        try {
          await setDoc(doc(db, 'paymentMethods', id), {
            ownerId: user.uid,
            name: newMethod.name,
            code: newMethod.code,
            region: newMethod.region,
            currency: newMethod.currency,
            feePercent: newMethod.feePercent,
            settlementType: newMethod.settlementType,
            category: newMethod.category,
            enabled: newMethod.enabled,
            alwaysOnline: newMethod.alwaysOnline,
            qrCodeUrl: cleanQrUrl,
            qrNote: cleanQrNote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (isAdmin) {
            await writePublicPaymentGatewayDoc(newMethod, user.uid);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `paymentMethods/${id}`);
        }
      }
    },
    [user, isAdmin, syncPaymentMethodsToServer, writePublicPaymentGatewayDoc]
  );

  const persistPaymentMethodFields = useCallback(
    async (
      target: PaymentMethod,
      updates: {
        enabled: boolean;
        alwaysOnline: boolean;
        qrCodeUrl: string;
        qrNote: string;
      }
    ) => {
      if (!user?.uid || !user.emailVerified) return;
      const isSeedPromote = target.ownerId === 'local-merchant' && !isAdmin;
      const cloudId = isSeedPromote
        ? slugifyId(`${target.id}-${user.uid.slice(0, 6)}`)
        : target.id;
      const pmRef = doc(db, 'paymentMethods', cloudId);

      try {
        const safeFirestoreQrUrl = updates.qrCodeUrl.length <= 500 ? updates.qrCodeUrl : '';
        const snap = await getDoc(pmRef);
        if (snap.exists()) {
          await updateDoc(pmRef, {
            enabled: updates.enabled,
            alwaysOnline: updates.alwaysOnline,
            qrCodeUrl: safeFirestoreQrUrl,
            qrNote: updates.qrNote,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(pmRef, {
            ownerId: user.uid,
            name: target.name,
            code: target.code,
            region: target.region,
            currency: target.currency,
            feePercent: target.feePercent,
            settlementType: target.settlementType,
            category: target.category,
            enabled: updates.enabled,
            alwaysOnline: updates.alwaysOnline,
            qrCodeUrl: safeFirestoreQrUrl,
            qrNote: updates.qrNote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (isAdmin) {
          await writePublicPaymentGatewayDoc(
            {
              ...target,
              id: cloudId,
              enabled: updates.enabled,
              alwaysOnline: updates.alwaysOnline,
              qrCodeUrl: safeFirestoreQrUrl,
              qrNote: updates.qrNote,
            },
            user.uid
          );
        }

        if (isSeedPromote && cloudId !== target.id) {
          deletedMethodIdsRef.current.add(target.id);
          setPaymentMethods((prev) => {
            const next = prev.map((m) =>
              m.id === target.id ? { ...m, id: cloudId, ownerId: user.uid } : m
            );
            channelRef.current?.postMessage({ type: 'methods', payload: next });
            return next;
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `paymentMethods/${cloudId}`);
      }
    },
    [user, isAdmin, writePublicPaymentGatewayDoc]
  );

  const togglePaymentMethod = useCallback(
    async (id: string) => {
      const target = paymentMethodsRef.current.find((m) => m.id === id);
      if (!target) return;
      const nextEnabled = !target.enabled;
      const nextList = paymentMethodsRef.current.map((m) =>
        m.id === id ? { ...m, enabled: nextEnabled, updatedAt: new Date().toISOString() } : m
      );
      paymentMethodsRef.current = nextList;
      setPaymentMethods(nextList);
      channelRef.current?.postMessage({ type: 'methods', payload: nextList });
      void syncPaymentMethodsToServer(nextList);

      if (
        user?.uid &&
        user.emailVerified &&
        (target.ownerId === user.uid || target.ownerId === 'local-merchant' || isAdmin)
      ) {
        await persistPaymentMethodFields(target, {
          enabled: nextEnabled,
          alwaysOnline: target.alwaysOnline,
          qrCodeUrl: target.qrCodeUrl ?? '',
          qrNote: target.qrNote ?? '',
        });
      }
    },
    [user, isAdmin, persistPaymentMethodFields, syncPaymentMethodsToServer]
  );

  const togglePaymentMethod247 = useCallback(
    async (id: string) => {
      const target = paymentMethodsRef.current.find((m) => m.id === id);
      if (!target) return;
      const nextAlways = !target.alwaysOnline;
      const nextList = paymentMethodsRef.current.map((m) =>
        m.id === id ? { ...m, alwaysOnline: nextAlways, updatedAt: new Date().toISOString() } : m
      );
      paymentMethodsRef.current = nextList;
      setPaymentMethods(nextList);
      channelRef.current?.postMessage({ type: 'methods', payload: nextList });
      void syncPaymentMethodsToServer(nextList);

      if (
        user?.uid &&
        user.emailVerified &&
        (target.ownerId === user.uid || target.ownerId === 'local-merchant' || isAdmin)
      ) {
        await persistPaymentMethodFields(target, {
          enabled: target.enabled,
          alwaysOnline: nextAlways,
          qrCodeUrl: target.qrCodeUrl ?? '',
          qrNote: target.qrNote ?? '',
        });
      }
    },
    [user, isAdmin, persistPaymentMethodFields, syncPaymentMethodsToServer]
  );

  const updatePaymentMethodQr = useCallback(
    async (id: string, qrCodeUrl: string, qrNote: string) => {
      const target = paymentMethodsRef.current.find((m) => m.id === id);
      if (!target) return;
      const cleanUrl = sanitizeMediaUrl(qrCodeUrl, '');
      const cleanNote = qrNote.trim().slice(0, 160);
      const nextList = paymentMethodsRef.current.map((m) =>
        m.id === id
          ? { ...m, qrCodeUrl: cleanUrl, qrNote: cleanNote, updatedAt: new Date().toISOString() }
          : m
      );
      paymentMethodsRef.current = nextList;
      setPaymentMethods(nextList);
      channelRef.current?.postMessage({ type: 'methods', payload: nextList });
      void syncPaymentMethodsToServer(nextList);

      if (
        user?.uid &&
        user.emailVerified &&
        (target.ownerId === user.uid || target.ownerId === 'local-merchant' || isAdmin)
      ) {
        await persistPaymentMethodFields(target, {
          enabled: target.enabled,
          alwaysOnline: target.alwaysOnline,
          qrCodeUrl: cleanUrl,
          qrNote: cleanNote,
        });
      }
    },
    [user, isAdmin, persistPaymentMethodFields, syncPaymentMethodsToServer]
  );

  const deletePaymentMethod = useCallback(
    async (id: string) => {
      const target = paymentMethodsRef.current.find((m) => m.id === id);
      deletedMethodIdsRef.current.add(id);
      const nextList = paymentMethodsRef.current.filter((m) => m.id !== id);
      paymentMethodsRef.current = nextList;
      setPaymentMethods(nextList);
      channelRef.current?.postMessage({ type: 'methods', payload: nextList });
      void syncPaymentMethodsToServer(nextList);
      if (user?.uid && user.emailVerified && target && (target.ownerId === user.uid || isAdmin)) {
        const pmRef = doc(db, 'paymentMethods', id);
        try {
          const snap = await getDoc(pmRef);
          if (snap.exists()) {
            await deleteDoc(pmRef);
          }
          if (isAdmin) {
            const pubPmRef = doc(db, 'publicPaymentMethods', id);
            const pubSnap = await getDoc(pubPmRef);
            if (pubSnap.exists()) {
              await deleteDoc(pubPmRef);
            }
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `paymentMethods/${id}`);
        }
      }
    },
    [user, isAdmin, syncPaymentMethodsToServer]
  );

  const markNotificationRead = useCallback(
    (notifId: string) => {
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === notifId ? { ...n, read: true } : n));
        channelRef.current?.postMessage({ type: 'notifications', payload: next });
        return next;
      });
      if (user?.uid && user.emailVerified && isAdmin) {
        void (async () => {
          try {
            const ref = doc(db, 'developerNotifications', notifId);
            const snap = await getDoc(ref);
            if (snap.exists()) {
              await updateDoc(ref, { read: true });
            }
          } catch (error) {
            try {
              handleFirestoreError(error, OperationType.UPDATE, `developerNotifications/${notifId}`);
            } catch {}
          }
        })();
      }
    },
    [user, isAdmin]
  );

  const markAllNotificationsRead = useCallback(() => {
    const unreadIds = notificationsRef.current.filter((n) => !n.read).map((n) => n.id);
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      channelRef.current?.postMessage({ type: 'notifications', payload: next });
      return next;
    });
    if (user?.uid && user.emailVerified && isAdmin && unreadIds.length > 0) {
      void Promise.all(
        unreadIds.slice(0, 20).map(async (notifId) => {
          try {
            const ref = doc(db, 'developerNotifications', notifId);
            const snap = await getDoc(ref);
            if (snap.exists()) {
              await updateDoc(ref, { read: true });
            }
          } catch {}
        })
      );
    }
  }, [user, isAdmin]);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
    channelRef.current?.postMessage({ type: 'notifications', payload: [] });
  }, []);

  const updateOrderStatus = useCallback(
    async (orderId: string, nextStatus: OrderStatus, fulfillmentNote?: string) => {
      const nowIso = new Date().toISOString();
      const targetOrder = ordersRef.current.find((o) => o.id === orderId);
      const defaultNote =
        nextStatus === 'processing'
          ? 'Payment checked — sending top-up'
          : nextStatus === 'delivered'
            ? 'Top-up completed & sent by owner'
            : nextStatus === 'refunded'
              ? 'Money refunded to customer'
              : nextStatus === 'flagged'
                ? 'Flagged & banned for fake payment proof'
                : '';
      const cleanNote = (fulfillmentNote ?? defaultNote).trim().slice(0, 160);

      setOrders((prev) => {
        const next = prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: nextStatus,
                fulfillmentNote: cleanNote || o.fulfillmentNote,
                updatedAt: nowIso,
              }
            : o
        );
        channelRef.current?.postMessage({ type: 'orders', payload: next });
        return next;
      });

      setNotifications((prev) => {
        const next = prev.map((n) =>
          n.orderId === orderId ? { ...n, status: nextStatus, read: true } : n
        );
        channelRef.current?.postMessage({ type: 'notifications', payload: next });
        return next;
      });

      if (user?.uid && user.emailVerified && isAdmin) {
        const orderRef = doc(db, 'orders', orderId);
        try {
          const snap = await getDoc(orderRef);
          if (snap.exists()) {
            await updateDoc(orderRef, {
              status: nextStatus,
              fulfillmentNote: cleanNote,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
        }
      }

      if (adminTokenRef.current) {
        try {
          await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminTokenRef.current}`,
            },
            body: JSON.stringify({
              status: nextStatus,
              fulfillmentNote: cleanNote,
            }),
          });
        } catch {}
      }
    },
    [user, isAdmin]
  );

  const clearSalesHistory = useCallback(async () => {
    if (!isAdmin && !adminTokenRef.current) {
      throw new Error('Owner authorization required to clear sales history.');
    }

    setOrders([]);
    setMyOrderIds([]);
    setNotifications([]);
    setActiveReceiptId(null);
    channelRef.current?.postMessage({ type: 'orders', payload: [] });
    channelRef.current?.postMessage({ type: 'notifications', payload: [] });
    try {
      window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify([]));
      window.localStorage.setItem(STORAGE_KEYS.myOrderIds, JSON.stringify([]));
      window.localStorage.setItem(STORAGE_KEYS.devNotifications, JSON.stringify([]));
      window.localStorage.removeItem(LEGACY_STORAGE_KEYS.orders);
    } catch {}

    if (adminTokenRef.current) {
      const res = await fetch('/api/admin/orders/clear', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminTokenRef.current}`,
        },
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Could not clear sales history on server.');
      }
      const data = (await res.json().catch(() => ({}))) as { version?: number };
      if (typeof data.version === 'number') {
        lastSelfSaveVersionRef.current = data.version;
        serverVersionRef.current = Math.max(serverVersionRef.current, data.version);
      }
    }

    if (user?.uid && user.emailVerified && isAdmin) {
      try {
        const ordersSnap = await getDocs(query(collection(db, 'orders'), limit(200)));
        for (const orderDoc of ordersSnap.docs) {
          await deleteDoc(doc(db, 'orders', orderDoc.id));
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, 'orders');
      }

      try {
        const notifsSnap = await getDocs(query(collection(db, 'developerNotifications'), limit(200)));
        for (const notifDoc of notifsSnap.docs) {
          await deleteDoc(doc(db, 'developerNotifications', notifDoc.id));
        }
      } catch {
        // Notification cleanup is secondary
      }
    }
  }, [user, isAdmin]);

  const banUserAccount = useCallback(
    async ({
      uid: targetUid,
      email: targetEmail,
      reason,
      orderId,
    }: {
      uid: string;
      email: string;
      reason: string;
      orderId?: string;
    }) => {
      if (!isAdmin && !adminTokenRef.current) {
        throw new Error('Owner authorization required to ban accounts.');
      }

      const cleanUid = targetUid.trim().slice(0, 128);
      const cleanEmail = targetEmail.trim().toLowerCase().slice(0, 200);
      const cleanReason =
        reason.trim().slice(0, 200) || 'Fake eSewa payment / transaction code abuse.';
      const banId =
        cleanUid && cleanUid !== 'local-merchant'
          ? slugifyId(cleanUid)
          : slugifyId(`ban-${cleanEmail || 'user'}-${Date.now().toString(36)}`);
      const nowIso = new Date().toISOString();

      const entry: BannedAccount = {
        id: banId,
        uid: cleanUid,
        email: cleanEmail,
        reason: cleanReason,
        bannedBy: user?.uid || 'owner',
        createdAt: nowIso,
      };

      setBannedAccounts((prev) => {
        const filtered = prev.filter(
          (b) =>
            b.id !== banId &&
            !(cleanUid && b.uid === cleanUid) &&
            !(cleanEmail && b.email.toLowerCase() === cleanEmail)
        );
        const next = [entry, ...filtered];
        channelRef.current?.postMessage({ type: 'bannedUsers', payload: next });
        return next;
      });

      if (adminTokenRef.current) {
        try {
          await fetch('/api/admin/ban', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminTokenRef.current}`,
            },
            body: JSON.stringify({
              uid: cleanUid,
              email: cleanEmail,
              reason: cleanReason,
            }),
          });
        } catch {}
      }

      if (orderId) {
        await updateOrderStatus(orderId, 'flagged', `Banned: ${cleanReason}`);
      }

      if (user?.uid && user.emailVerified && isAdmin) {
        try {
          await setDoc(doc(db, 'bannedUsers', banId), {
            uid: cleanUid,
            email: cleanEmail,
            reason: cleanReason,
            bannedBy: user.uid,
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `bannedUsers/${banId}`);
        }
      }
    },
    [user, isAdmin, updateOrderStatus]
  );

  const unbanUserAccount = useCallback(
    async (banId: string) => {
      if (!isAdmin && !adminTokenRef.current) {
        throw new Error('Owner authorization required to unban accounts.');
      }
      const target = bannedAccountsRef.current.find((b) => b.id === banId);
      setBannedAccounts((prev) => {
        const next = prev.filter((b) => b.id !== banId);
        channelRef.current?.postMessage({ type: 'bannedUsers', payload: next });
        return next;
      });
      setServerBanHit(null);

      if (target && adminTokenRef.current) {
        try {
          await fetch('/api/admin/unban', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminTokenRef.current}`,
            },
            body: JSON.stringify({
              uid: target.uid,
              email: target.email,
            }),
          });
        } catch {}
      }

      if (user?.uid && user.emailVerified && isAdmin) {
        try {
          await deleteDoc(doc(db, 'bannedUsers', banId));
        } catch {}
      }
    },
    [user, isAdmin]
  );

  const savePlayerAccount = useCallback(
    (entry: Omit<SavedPlayerAccount, 'id' | 'lastUsedAt'>) => {
      setSavedAccounts((prev) => upsertSavedAccount(prev, entry));
    },
    []
  );

  const deleteSavedAccount = useCallback((accountId: string) => {
    setSavedAccounts((prev) => removeSavedAccount(prev, accountId));
  }, []);

  const clearPendingPrefill = useCallback(() => {
    setPendingPrefill(null);
  }, []);

  const addToCart = useCallback((item: Omit<CartItem, 'id'>) => {
    setCartItems((prev) => {
      const existingIdx = prev.findIndex(
        (c) =>
          c.gameId === item.gameId &&
          c.packageId === item.packageId &&
          c.playerUid.trim().toLowerCase() === item.playerUid.trim().toLowerCase() &&
          c.serverRegion === item.serverRegion
      );
      if (existingIdx >= 0) {
        return prev.map((c, idx) =>
          idx === existingIdx
            ? {
                ...c,
                quantity: Math.min(20, c.quantity + Math.max(1, item.quantity)),
                playerNickname: item.playerNickname || c.playerNickname,
                buyerEmail: item.buyerEmail || c.buyerEmail,
              }
            : c
        );
      }
      const nextItem: CartItem = {
        ...item,
        id: `cart-${Date.now().toString(36)}-${Math.floor(100 + Math.random() * 900)}`,
        quantity: Math.max(1, Math.min(20, Math.round(item.quantity || 1))),
      };
      return [...prev, nextItem];
    });
  }, []);

  const updateCartQuantity = useCallback((itemId: string, quantity: number) => {
    const safeQty = Math.round(quantity);
    if (safeQty <= 0) {
      setCartItems((prev) => prev.filter((c) => c.id !== itemId));
      return;
    }
    const clamped = Math.max(1, Math.min(20, safeQty));
    setCartItems((prev) =>
      prev.map((c) => (c.id === itemId ? { ...c, quantity: clamped } : c))
    );
  }, []);

  const removeFromCart = useCallback((itemId: string) => {
    setCartItems((prev) => prev.filter((c) => c.id !== itemId));
  }, []);

  const clearCart = useCallback(() => {
    setCartItems([]);
  }, []);

  const createOrder = useCallback(
    async (input: CreateOrderInput): Promise<TopUpOrder> => {
      if (activeBan) {
        throw new Error(activeBan.reason || 'Your account is permanently banned.');
      }

      if (!input.confirmed || !input.banPolicyAccepted) {
        throw new Error('Please review and confirm your order details before submitting.');
      }

      const qty = Math.max(1, Math.min(20, Math.round(input.quantity ?? 1)));
      const feePct = input.paymentMethod.feePercent;
      const cleanNickname = (input.playerNickname || '').trim().slice(0, 80);

      // Buyer self-checkout routes through server-authoritative /api/orders/checkout for automatic vault/API delivery
      if (!input.skipServerValidation && !(isAdmin && input.initialStatus === 'delivered')) {
        const refSlug = (input.esewaRef || 'noref').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'noref';
        const nonce =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID().slice(0, 12)
            : Math.random().toString(36).slice(2, 14);
        const idempotencyKey = `chk-${refSlug}-${nonce}`;
        const checkoutRes = await fetch('/api/orders/checkout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            items: [
              {
                gameId: input.game.id,
                packageId: input.pkg.id,
                quantity: qty,
                playerUid: input.playerUid,
                serverRegion: input.serverRegion,
              },
            ],
            paymentMethodId: input.paymentMethod.id,
            buyerEmail: input.buyerEmail,
            buyerUid: user?.uid || 'local-merchant',
            payMode: 'esewa',
            feePercent: feePct,
            promoCode: input.promoCode || '',
            esewaRef: input.esewaRef || '',
            payerPhone: input.payerPhone || '',
            paymentDate: input.paymentDate || '',
            paidAmountNpr: input.paidAmountNpr,
            proofVerdict: input.proofVerdict,
            proofToken: input.proofToken,
            hasScreenshot: Boolean(input.hasScreenshot),
            confirmed: input.confirmed,
            banPolicyAccepted: input.banPolicyAccepted,
            displayCurrency: storeConfig.defaultCurrency,
            fulfillmentNote: input.fulfillmentNote || '',
            customPackages: {
              [`${input.game.id}:${input.pkg.id}`]: { priceUsd: input.pkg.priceUsd },
            },
          }),
        });

        const checkoutData = (await checkoutRes.json()) as {
          ok?: boolean;
          error?: string;
          orders?: TopUpOrder[];
        };

        if (!checkoutRes.ok || !checkoutData.ok || !checkoutData.orders?.length) {
          throw new Error(checkoutData.error || 'Order checkout failed. Please check your details.');
        }

        const serverOrder: TopUpOrder = {
          ...checkoutData.orders[0],
          ...(cleanNickname ? { playerNickname: cleanNickname } : {}),
        };

        setSavedAccounts((prev) =>
          upsertSavedAccount(prev, {
            gameId: input.game.id,
            playerUid: serverOrder.playerUid,
            nickname: cleanNickname || serverOrder.playerNickname,
            serverRegion: input.serverRegion,
          })
        );

        setOrders((prev) => {
          const next = [serverOrder, ...prev.filter((o) => o.id !== serverOrder.id)];
          channelRef.current?.postMessage({ type: 'orders', payload: next });
          return next;
        });
        setMyOrderIds((prev) =>
          prev.includes(serverOrder.id) ? prev : [serverOrder.id, ...prev].slice(0, 200)
        );
        setActiveReceiptId(serverOrder.id);

        const notifId = slugifyId(
          `notif-${serverOrder.orderNumber.toLowerCase()}-${Math.floor(100 + Math.random() * 900)}`
        );
        const devNotif: DeveloperNotification = {
          id: notifId,
          orderId: serverOrder.id,
          orderNumber: serverOrder.orderNumber,
          buyerId: serverOrder.buyerId,
          buyerEmail: serverOrder.buyerEmail,
          gameId: serverOrder.gameId,
          gameTitle: serverOrder.gameTitle,
          packageLabel: serverOrder.packageLabel,
          playerUid: serverOrder.playerUid,
          playerNickname: cleanNickname || undefined,
          totalUsd: serverOrder.totalUsd,
          displayCurrency: serverOrder.displayCurrency,
          paymentMethodName: serverOrder.paymentMethodName,
          status: serverOrder.status,
          read: false,
          createdAt: serverOrder.createdAt,
        };
        setNotifications((prev) => {
          const next = [devNotif, ...prev].slice(0, 50);
          channelRef.current?.postMessage({ type: 'notifications', payload: next });
          return next;
        });
        if (devSoundEnabledRef.current) {
          playPurchaseNotificationChime();
        }

        if (user?.uid && user.emailVerified && serverOrder.status === 'pending') {
          try {
            await setDoc(doc(db, 'orders', serverOrder.id), {
              buyerId: user.uid,
              buyerEmail: serverOrder.buyerEmail,
              orderNumber: serverOrder.orderNumber,
              gameId: serverOrder.gameId,
              gameTitle: serverOrder.gameTitle,
              packageId: serverOrder.packageId,
              packageLabel: serverOrder.packageLabel,
              currencyAmount: serverOrder.currencyAmount,
              bonusAmount: serverOrder.bonusAmount,
              playerUid: serverOrder.playerUid,
              serverRegion: serverOrder.serverRegion,
              paymentMethodId: serverOrder.paymentMethodId,
              paymentMethodName: serverOrder.paymentMethodName,
              subtotalUsd: serverOrder.subtotalUsd,
              feeUsd: serverOrder.feeUsd,
              totalUsd: serverOrder.totalUsd,
              displayCurrency: serverOrder.displayCurrency,
              status: 'pending',
              receiptHash: serverOrder.receiptHash,
              fulfillmentNote: serverOrder.fulfillmentNote,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch {}
        }

        void syncServerPublicState();
        return serverOrder;
      }

      // Direct owner/admin dispatch path
      const validatedRef = (input.esewaRef || '').trim().toUpperCase();
      const validatedPlayerUid = input.playerUid.trim();
      const now = new Date();
      const nowIso = now.toISOString();
      const orderNumber = generateOrderNumber(now);

      const breakdown =
        typeof input.overrideDiscountUsd === 'number'
          ? (() => {
              const grossSubtotalUsd = Math.round(input.pkg.priceUsd * qty * 10000) / 10000;
              const discountUsd = Math.min(
                Math.max(0, grossSubtotalUsd - 0.01),
                Math.max(0, Math.round(input.overrideDiscountUsd * 10000) / 10000)
              );
              const netSubtotalUsd = Math.max(
                0.01,
                Math.round((grossSubtotalUsd - discountUsd) * 10000) / 10000
              );
              const totals = calculateOrderTotals(netSubtotalUsd, feePct);
              return {
                unitPriceUsd: input.pkg.priceUsd,
                quantity: qty,
                grossSubtotalUsd,
                discountUsd,
                promoCodeApplied: input.promoCode?.trim().toUpperCase() || '',
                netSubtotalUsd: totals.subtotalUsd,
                feeUsd: totals.feeUsd,
                totalUsd: totals.totalUsd,
              };
            })()
          : calculateCheckoutBreakdown(
              input.pkg.priceUsd,
              qty,
              feePct,
              input.promoCode ?? ''
            );

      const methodId = input.paymentMethod.id;
      const methodName = input.paymentMethod.name;
      const receiptHash = generateReceiptHash(orderNumber, validatedPlayerUid, breakdown.totalUsd);
      const orderId = slugifyId(`ord-${orderNumber.toLowerCase()}-${Math.floor(100 + Math.random() * 900)}`);

      const status: OrderStatus =
        isAdmin && input.initialStatus === 'delivered' ? 'delivered' : 'pending';

      const labelParts = [qty > 1 ? `${qty}x ${input.pkg.label}` : input.pkg.label];
      if (breakdown.promoCodeApplied) {
        labelParts.push(`(${breakdown.promoCodeApplied})`);
      }
      const packageLabel = labelParts.join(' ').slice(0, 100);

      const defaultNote =
        status === 'delivered'
          ? `Top-up sent${cleanNickname ? ` to ${cleanNickname}` : ''} via ${methodName}`
          : validatedRef
            ? formatVerifiedOrderNote(
                {
                  verified: false,
                  verdict: input.proofVerdict,
                  extractedTxnId: validatedRef,
                },
                validatedRef,
                input.payerPhone || '',
                input.paymentDate || ''
              )
            : 'Waiting for owner payment check & top-up';

      const note = (input.fulfillmentNote?.trim() || defaultNote).slice(0, 160);

      setSavedAccounts((prev) =>
        upsertSavedAccount(prev, {
          gameId: input.game.id,
          playerUid: validatedPlayerUid,
          nickname: cleanNickname || undefined,
          serverRegion: input.serverRegion,
        })
      );

      const newOrder: TopUpOrder = {
        id: orderId,
        buyerId: user?.uid || 'local-merchant',
        buyerEmail: input.buyerEmail.trim().slice(0, 200),
        orderNumber,
        gameId: input.game.id,
        gameTitle: input.game.title,
        packageId: input.pkg.id,
        packageLabel,
        currencyAmount: input.pkg.currencyAmount * qty,
        bonusAmount: input.pkg.bonusAmount * qty,
        playerUid: validatedPlayerUid.slice(0, 48),
        serverRegion: input.serverRegion.slice(0, 48),
        paymentMethodId: methodId,
        paymentMethodName: methodName,
        subtotalUsd: breakdown.netSubtotalUsd,
        feeUsd: breakdown.feeUsd,
        totalUsd: breakdown.totalUsd,
        displayCurrency: storeConfig.defaultCurrency,
        status,
        receiptHash,
        fulfillmentNote: note,
        paymentRef: validatedRef || undefined,
        quantity: qty,
        promoCode: breakdown.promoCodeApplied || undefined,
        discountUsd: breakdown.discountUsd || undefined,
        playerNickname: cleanNickname || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setOrders((prev) => {
        const next = [newOrder, ...prev];
        channelRef.current?.postMessage({ type: 'orders', payload: next });
        return next;
      });
      setMyOrderIds((prev) =>
        prev.includes(orderId) ? prev : [orderId, ...prev].slice(0, 200)
      );
      setActiveReceiptId(orderId);

      const notifId = slugifyId(
        `notif-${orderNumber.toLowerCase()}-${Math.floor(100 + Math.random() * 900)}`
      );
      const devNotif: DeveloperNotification = {
        id: notifId,
        orderId,
        orderNumber,
        buyerId: user?.uid || 'local-merchant',
        buyerEmail: newOrder.buyerEmail,
        gameId: newOrder.gameId,
        gameTitle: newOrder.gameTitle,
        packageLabel: newOrder.packageLabel,
        playerUid: newOrder.playerUid,
        playerNickname: cleanNickname || undefined,
        totalUsd: newOrder.totalUsd,
        displayCurrency: newOrder.displayCurrency,
        paymentMethodName: newOrder.paymentMethodName,
        status: newOrder.status,
        read: false,
        createdAt: nowIso,
      };
      setNotifications((prev) => {
        const next = [devNotif, ...prev].slice(0, 50);
        channelRef.current?.postMessage({ type: 'notifications', payload: next });
        return next;
      });
      if (devSoundEnabledRef.current) {
        playPurchaseNotificationChime();
      }

      if (user?.uid && user.emailVerified) {
        try {
          await setDoc(doc(db, 'orders', orderId), {
            buyerId: user.uid,
            buyerEmail: newOrder.buyerEmail,
            orderNumber: newOrder.orderNumber,
            gameId: newOrder.gameId,
            gameTitle: newOrder.gameTitle,
            packageId: newOrder.packageId,
            packageLabel: newOrder.packageLabel,
            currencyAmount: newOrder.currencyAmount,
            bonusAmount: newOrder.bonusAmount,
            playerUid: newOrder.playerUid,
            serverRegion: newOrder.serverRegion,
            paymentMethodId: newOrder.paymentMethodId,
            paymentMethodName: newOrder.paymentMethodName,
            subtotalUsd: newOrder.subtotalUsd,
            feeUsd: newOrder.feeUsd,
            totalUsd: newOrder.totalUsd,
            displayCurrency: newOrder.displayCurrency,
            status,
            receiptHash: newOrder.receiptHash,
            fulfillmentNote: newOrder.fulfillmentNote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {}
      }

      try {
        const bearerToken = (await ensureAdminToken()) || adminTokenRef.current;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (bearerToken) {
          headers.Authorization = `Bearer ${bearerToken}`;
        }
        await fetch('/api/orders', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            order: newOrder,
            ...(input.proofToken ? { proofToken: input.proofToken } : {}),
          }),
        });
      } catch {}

      return newOrder;
    },
    [activeBan, user, isAdmin, ensureAdminToken, storeConfig.defaultCurrency, syncServerPublicState]
  );

  const checkoutCart = useCallback(
    async ({
      paymentMethod,
      buyerEmail,
      promoCode = '',
      esewaRef = '',
      payerPhone = '',
      paymentDate = '',
      paidAmountNpr,
      proofVerdict,
      proofToken,
      hasScreenshot = false,
      confirmed,
      banPolicyAccepted,
      fulfillmentNote,
    }: {
      paymentMethod: PaymentMethod;
      buyerEmail: string;
      promoCode?: string;
      esewaRef?: string;
      payerPhone?: string;
      paymentDate?: string;
      paidAmountNpr?: number;
      proofVerdict?: ReceiptVerdict;
      proofToken?: string;
      hasScreenshot?: boolean;
      confirmed: boolean;
      banPolicyAccepted: boolean;
      fulfillmentNote?: string;
    }): Promise<TopUpOrder[]> => {
      if (activeBan) {
        throw new Error(activeBan.reason || 'Your account is permanently banned.');
      }
      if (!confirmed || !banPolicyAccepted) {
        throw new Error('Please review and confirm your cart order before submitting.');
      }

      const items = cartItemsRef.current;
      if (items.length === 0) return [];

      const customPackages: Record<string, { priceUsd: number }> = {};
      for (const item of items) {
        customPackages[`${item.gameId}:${item.packageId}`] = { priceUsd: item.unitPriceUsd };
      }

      const refSlug = (esewaRef || 'cart').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'cart';
      const nonce =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().slice(0, 12)
          : Math.random().toString(36).slice(2, 14);
      const cartIdempotencyKey = `cart-${refSlug}-${nonce}`;

      const checkoutRes = await fetch('/api/orders/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': cartIdempotencyKey,
        },
        body: JSON.stringify({
          items: items.map((item) => ({
            gameId: item.gameId,
            packageId: item.packageId,
            quantity: item.quantity,
            playerUid: item.playerUid,
            serverRegion: item.serverRegion,
          })),
          paymentMethodId: paymentMethod.id,
          buyerEmail,
          buyerUid: user?.uid || 'local-merchant',
          payMode: 'esewa',
          feePercent: paymentMethod.feePercent,
          promoCode,
          esewaRef,
          payerPhone,
          paymentDate,
          paidAmountNpr,
          proofVerdict,
          proofToken,
          hasScreenshot,
          confirmed: true,
          banPolicyAccepted: true,
          displayCurrency: storeConfig.defaultCurrency,
          fulfillmentNote: fulfillmentNote || '',
          customPackages,
        }),
      });

      const data = (await checkoutRes.json()) as {
        ok?: boolean;
        error?: string;
        orders?: TopUpOrder[];
      };

      if (!checkoutRes.ok || !data.ok || !data.orders?.length) {
        throw new Error(data.error || 'Cart checkout failed.');
      }

      const createdOrders: TopUpOrder[] = data.orders.map((srvOrder, idx) => ({
        ...srvOrder,
        ...(items[idx]?.playerNickname ? { playerNickname: items[idx].playerNickname } : {}),
      }));

      setOrders((prev) => {
        const ids = new Set(createdOrders.map((o) => o.id));
        const next = [...createdOrders, ...prev.filter((o) => !ids.has(o.id))];
        channelRef.current?.postMessage({ type: 'orders', payload: next });
        return next;
      });

      setMyOrderIds((prev) => {
        const addedIds = createdOrders.map((o) => o.id);
        return [...addedIds, ...prev.filter((id) => !addedIds.includes(id))].slice(0, 200);
      });

      setActiveReceiptId(createdOrders[0].id);

      const newNotifs: DeveloperNotification[] = createdOrders.map((o) => ({
        id: slugifyId(`notif-${o.orderNumber.toLowerCase()}-${Math.floor(100 + Math.random() * 900)}`),
        orderId: o.id,
        orderNumber: o.orderNumber,
        buyerId: o.buyerId,
        buyerEmail: o.buyerEmail,
        gameId: o.gameId,
        gameTitle: o.gameTitle,
        packageLabel: o.packageLabel,
        playerUid: o.playerUid,
        playerNickname: o.playerNickname,
        totalUsd: o.totalUsd,
        displayCurrency: o.displayCurrency,
        paymentMethodName: o.paymentMethodName,
        status: o.status,
        read: false,
        createdAt: o.createdAt,
      }));
      setNotifications((prev) => {
        const next = [...newNotifs, ...prev].slice(0, 50);
        channelRef.current?.postMessage({ type: 'notifications', payload: next });
        return next;
      });
      if (devSoundEnabledRef.current) {
        playPurchaseNotificationChime();
      }

      setCartItems([]);
      setCartOpen(false);
      void syncServerPublicState();
      return createdOrders;
    },
    [activeBan, user?.uid, storeConfig.defaultCurrency, syncServerPublicState]
  );

  const reorderFromOrder = useCallback((order: TopUpOrder) => {
    setActiveReceiptId(null);
    setPendingPrefill({
      gameId: order.gameId,
      packageId: order.packageId,
      playerUid: order.playerUid,
      serverRegion: order.serverRegion,
    });
    setActiveViewState('storefront');
    setSelectedGameId(order.gameId);
    pushCleanRoute(`/product/${order.gameId}`);
  }, []);

  const syncSeedToCloud = useCallback(async () => {
    if (!user?.uid || !user.emailVerified) return;

    // 1. Sync all local + server cached custom images into both Firestore publicMedia & active server state
    if (isAdmin) {
      const mergedMedia: Record<string, string> = { ...localMediaRef.current };
      const token = await ensureAdminToken();
      if (token) {
        try {
          const res = await fetch('/api/admin/media-export', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              ok?: boolean;
              media?: Record<string, string>;
            };
            if (payload.ok && payload.media) {
              for (const [k, v] of Object.entries(payload.media)) {
                if (typeof v === 'string' && v.startsWith('data:image/') && !mergedMedia[k]) {
                  mergedMedia[k] = v;
                }
              }
            }
          }
        } catch {}
      }

      if (Object.keys(mergedMedia).length > 0) {
        const compressedMedia: Record<string, string> = {};
        for (const [k, v] of Object.entries(mergedMedia)) {
          try {
            const safeDataUrl = await recompressDataUrlUnderLimit(v, 840_000);
            compressedMedia[k] = safeDataUrl;
            await writePublicMediaDoc(k, safeDataUrl, user.uid);
            if (token) {
              await fetch('/api/admin/media', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ key: k, dataUrl: safeDataUrl }),
              }).catch(() => {});
            }
          } catch (err) {
            console.warn(`Skipped syncing media asset ${k}:`, err);
          }
        }
        if (Object.keys(compressedMedia).length > 0) {
          localMediaRef.current = compressedMedia;
          setLocalMedia(compressedMedia);
        }
      }

      // 2. Ensure merchant eSewa QR settings are synced to publicSettings/esewa & server state
      const currentQr = merchantQrRef.current;
      if (currentQr.merchantId || currentQr.qrImageUrl || currentQr.qrPayload) {
        const qrRef = doc(db, 'publicSettings', 'esewa');
        const qrSnap = await getDoc(qrRef);
        const qrPayload = {
          isPublic: true,
          merchantId: currentQr.merchantId,
          merchantName: currentQr.merchantName,
          qrPayload: currentQr.qrPayload,
          qrImageUrl: currentQr.qrImageUrl,
          qrNote: currentQr.qrNote,
          updatedAt: serverTimestamp(),
        };
        if (qrSnap.exists()) {
          await updateDoc(qrRef, qrPayload);
        } else {
          await setDoc(qrRef, qrPayload);
        }
      }
    }

    // 3. Sync full storefront branding, prices, stock, SEO & custom domain to live cloud & server
    const currentConfig = storeConfigRef.current;
    await saveStoreConfig(currentConfig);

    // 4. Sync active payment gateways to paymentMethods, publicPaymentMethods & server
    const sampleMethods = paymentMethodsRef.current.slice(0, 12);
    void syncPaymentMethodsToServer(paymentMethodsRef.current);
    for (const pm of sampleMethods) {
      const id = isAdmin ? pm.id : slugifyId(`${pm.id}-${user.uid.slice(0, 6)}`);
      const pmRef = doc(db, 'paymentMethods', id);
      try {
        const safeUrl = (pm.qrCodeUrl ?? '').length <= 500 ? (pm.qrCodeUrl ?? '') : '';
        const existingSnap = await getDoc(pmRef);
        if (existingSnap.exists()) {
          await updateDoc(pmRef, {
            name: pm.name,
            region: pm.region,
            currency: pm.currency,
            feePercent: pm.feePercent,
            settlementType: pm.settlementType,
            category: pm.category,
            enabled: pm.enabled,
            alwaysOnline: pm.alwaysOnline,
            qrCodeUrl: safeUrl,
            qrNote: pm.qrNote ?? '',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(pmRef, {
            ownerId: user.uid,
            name: pm.name,
            code: pm.code,
            region: pm.region,
            currency: pm.currency,
            feePercent: pm.feePercent,
            settlementType: pm.settlementType,
            category: pm.category,
            enabled: pm.enabled,
            alwaysOnline: pm.alwaysOnline,
            qrCodeUrl: safeUrl,
            qrNote: pm.qrNote ?? '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (isAdmin) {
          await writePublicPaymentGatewayDoc({ ...pm, id, qrCodeUrl: safeUrl }, user.uid);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `paymentMethods/${id}`);
      }
    }
  }, [user, isAdmin, saveStoreConfig, ensureAdminToken, writePublicMediaDoc, writePublicPaymentGatewayDoc, syncPaymentMethodsToServer]);

  // Auto-push any locally edited prices/images/settings to live cloud once when owner signs in
  useEffect(() => {
    if (!authReady || !user?.uid || !user.emailVerified || !isAdmin) return;
    if (autoPushedOwnerSyncRef.current === user.uid) return;

    const currentConfig = storeConfigRef.current;
    const hasLocalCustomizations =
      Object.keys(currentConfig.gameCustomizations || {}).length > 0 ||
      currentConfig.outOfStockIds.length > 0 ||
      Object.keys(localMediaRef.current).length > 0 ||
      currentConfig.updatedAt !== DEFAULT_STORE_CONFIG.updatedAt;

    if (!hasLocalCustomizations) {
      autoPushedOwnerSyncRef.current = user.uid;
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const pubSnap = await getDoc(doc(db, 'publicStorefront', 'live'));
        if (cancelled) return;
        const pubUpdatedMs = pubSnap.exists()
          ? Date.parse(timestampToIso(pubSnap.data()?.updatedAt)) || 0
          : 0;
        const localUpdatedMs = Date.parse(currentConfig.updatedAt || '') || 0;
        if (!pubSnap.exists() || localUpdatedMs > pubUpdatedMs) {
          await syncSeedToCloud();
        }
        autoPushedOwnerSyncRef.current = user.uid;
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, user?.emailVerified, isAdmin, syncSeedToCloud]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    }
  }, []);

  const signOut = useCallback(async () => {
    setAdminToken(null);
    await signOutFirebase();
  }, []);

  const games = useMemo(
    () => applyGameCustomizations(INITIAL_GAMES, storeConfig, localMedia),
    [storeConfig, localMedia]
  );

  const heroImageSrc = useMemo(
    () => resolveMediaSrc(storeConfig.heroImageUrl, localMedia, HERO_SHOWCASE_IMAGE),
    [storeConfig.heroImageUrl, localMedia]
  );

  const selectedGame = useMemo(() => {
    if (!selectedGameId) return null;
    return games.find((g) => g.id === selectedGameId) ?? null;
  }, [games, selectedGameId]);

  const setSelectedGame = useCallback((game: GameTitle | null) => {
    setSelectedGameId(game ? game.id : null);
    if (activeViewRef.current === 'storefront') {
      pushCleanRoute(game ? `/product/${game.id}` : '/all-products');
    }
  }, []);

  const activeReceiptOrder = useMemo(() => {
    if (!activeReceiptId) return null;
    return orders.find((o) => o.id === activeReceiptId) ?? null;
  }, [activeReceiptId, orders]);

  const setActiveReceiptOrder = useCallback((order: TopUpOrder | null) => {
    setActiveReceiptId(order ? order.id : null);
  }, []);

  const myOrders = useMemo(
    () => selectViewerOwnOrders(orders, user?.uid ?? null, myOrderIds),
    [orders, user?.uid, myOrderIds]
  );

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      authReady,
      user,
      isAdmin,
      adminToken,
      adminAuthStatus,
      claimFirstAdminPasscode,
      changeAdminPasscode,
      requestEmailOtp,
      verifyEmailOtp,
      loginAdminWithPasscode,
      logoutAdmin,
      cloudConnected: cloudConnected && Boolean(firebaseProjectMeta.projectId),
      activeView: activeViewState,
      setActiveView,
      language,
      setLanguage,
      t: TRANSLATIONS[language],
      storeConfig,
      saveStoreConfig,
      updateStoreConfig,
      resetStoreConfig,
      toggleStockItem,
      heroImageSrc,
      localMedia,
      uploadCustomImage,
      importCustomMediaDataUrl,
      updateGameCustomization,
      resetGameCustomization,
      games,
      autoDeliveryMap,
      recentPublicOrders,
      initialCategoryFilter,
      setInitialCategoryFilter,
      syncServerPublicState,
      paymentMethods,
      merchantQr,
      saveMerchantQrConfig,
      addPaymentMethod,
      togglePaymentMethod,
      togglePaymentMethod247,
      updatePaymentMethodQr,
      deletePaymentMethod,
      orders,
      myOrders,
      createOrder,
      updateOrderStatus,
      clearSalesHistory,
      bannedAccounts,
      activeBan,
      banUserAccount,
      unbanUserAccount,
      cartItems,
      cartOpen,
      setCartOpen,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      checkoutCart,
      savedAccounts,
      savePlayerAccount,
      deleteSavedAccount,
      pendingPrefill,
      clearPendingPrefill,
      reorderFromOrder,
      selectedGame,
      setSelectedGame,
      activeReceiptOrder,
      setActiveReceiptOrder,
      supportOpen,
      setSupportOpen,
      signIn,
      signOut,
      syncSeedToCloud,
      authError,
      notifications,
      unreadNotificationCount,
      devSoundEnabled,
      setDevSoundEnabled,
      markNotificationRead,
      markAllNotificationsRead,
      clearNotifications,
    }),
    [
      authReady,
      user,
      isAdmin,
      adminToken,
      adminAuthStatus,
      claimFirstAdminPasscode,
      changeAdminPasscode,
      requestEmailOtp,
      verifyEmailOtp,
      loginAdminWithPasscode,
      logoutAdmin,
      cloudConnected,
      activeViewState,
      setActiveView,
      language,
      setLanguage,
      storeConfig,
      saveStoreConfig,
      updateStoreConfig,
      resetStoreConfig,
      toggleStockItem,
      heroImageSrc,
      localMedia,
      uploadCustomImage,
      importCustomMediaDataUrl,
      updateGameCustomization,
      resetGameCustomization,
      games,
      autoDeliveryMap,
      recentPublicOrders,
      initialCategoryFilter,
      setInitialCategoryFilter,
      syncServerPublicState,
      paymentMethods,
      merchantQr,
      saveMerchantQrConfig,
      addPaymentMethod,
      togglePaymentMethod,
      togglePaymentMethod247,
      updatePaymentMethodQr,
      deletePaymentMethod,
      orders,
      myOrders,
      createOrder,
      updateOrderStatus,
      clearSalesHistory,
      bannedAccounts,
      activeBan,
      banUserAccount,
      unbanUserAccount,
      cartItems,
      cartOpen,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      checkoutCart,
      savedAccounts,
      savePlayerAccount,
      deleteSavedAccount,
      pendingPrefill,
      clearPendingPrefill,
      reorderFromOrder,
      selectedGame,
      setSelectedGame,
      activeReceiptOrder,
      setActiveReceiptOrder,
      supportOpen,
      signIn,
      signOut,
      syncSeedToCloud,
      authError,
      notifications,
      unreadNotificationCount,
      devSoundEnabled,
      markNotificationRead,
      markAllNotificationsRead,
      clearNotifications,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside StoreProvider');
  }
  return ctx;
}
