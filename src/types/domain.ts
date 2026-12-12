export type LanguageCode =
  | 'en'
  | 'es'
  | 'pt'
  | 'fr'
  | 'de'
  | 'ru'
  | 'ar'
  | 'hi'
  | 'ne'
  | 'bn'
  | 'id'
  | 'ms'
  | 'th'
  | 'vi'
  | 'tl'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'tr';

export type CurrencyCode = 'NPR' | 'USD' | 'EUR' | 'JPY' | 'IDR' | 'GBP';

export type ThemeMode = 'light' | 'dark';

export type CardRadius = 'sharp' | 'balanced' | 'soft';

export type FontPairing = 'outfit' | 'jakarta' | 'bricolage' | 'archivo' | 'editorial';

export type CardAspect = '4/3' | '16/9';

export type SurfaceStyle = 'obsidian' | 'editorial' | 'clean';

export interface PackageOverride {
  label?: string;
  currencyAmount?: number;
  bonusAmount?: number;
  priceUsd?: number;
  popular?: boolean;
}

export interface GameCustomization {
  imageUrl?: string;
  title?: string;
  publisher?: string;
  currencyName?: string;
  deliverySpeed?: string;
  accentHex?: string;
  packageOverrides?: Record<string, PackageOverride>;
  addedPackages?: TopUpPackage[];
  removedPackageIds?: string[];
}

export type OrderStatus =
  | 'pending'
  | 'processing'
  | 'delivered'
  | 'refunded'
  | 'flagged';

export type PaymentCategory = 'card' | 'ewallet' | 'bank' | 'crypto';

export type SettlementType = 'instant' | 'bank_rail' | 'crypto_rail' | 'wallet';

export type AppView = 'storefront' | 'tracker' | 'admin' | 'developer';

export interface StoreConfig {
  id: string;
  ownerId: string;
  brandName: string;
  heroBadge: string;
  heroHeadline: string;
  heroSubheadline: string;
  heroImageUrl: string;
  heroCaption: string;
  promoNotice: string;
  accentColor: string;
  themeMode: ThemeMode;
  cardRadius: CardRadius;
  fontPairing: FontPairing;
  cardAspect: CardAspect;
  surfaceStyle: SurfaceStyle;
  defaultCurrency: CurrencyCode;
  supportEmail: string;
  supportPhone: string;
  showBonusRates: boolean;
  requireDevPin: boolean;
  developerPinHash: string;
  hasCustomDevPin: boolean;
  defaultLanguage: LanguageCode;
  enabledLanguages: LanguageCode[];
  outOfStockIds: string[];
  gameCustomizations: Record<string, GameCustomization>;
  customDomain?: string;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  googleSiteVerification?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentMethod {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  region: string;
  currency: string;
  feePercent: number;
  settlementType: SettlementType;
  category: PaymentCategory;
  enabled: boolean;
  alwaysOnline: boolean;
  qrCodeUrl?: string;
  qrPayload?: string;
  merchantId?: string;
  merchantName?: string;
  qrNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MerchantQrConfig {
  isPublic: boolean;
  merchantId: string;
  merchantName: string;
  qrPayload: string;
  qrImageUrl: string;
  qrNote: string;
  updatedAt: string;
}

export interface TopUpPackage {
  id: string;
  label: string;
  currencyAmount: number;
  bonusAmount: number;
  priceUsd: number;
  popular?: boolean;
}

export type GameGenre =
  | 'Battle Royale'
  | 'MOBA'
  | 'Sports'
  | 'Strategy'
  | 'Live & Creator'
  | 'Vouchers & Gift Cards'
  | 'Subscriptions';

export type StoreCategory =
  | 'Special Items'
  | 'Games Topup & Credits'
  | 'Gift Card & Codes'
  | 'Subscription'
  | 'Live & Creator';

export type DeliveryMode = 'auto' | 'manual';

export type ProductInputType = 'uid' | 'uid_zone' | 'voucher_email' | 'username';

export interface GameTitle {
  id: string;
  title: string;
  publisher: string;
  genre: GameGenre;
  storeCategory?: StoreCategory;
  deliveryMode?: DeliveryMode;
  badgeText?: string;
  inputType?: ProductInputType;
  supportsNameCheck?: boolean;
  description?: string;
  howToSteps?: string[];
  currencyName: string;
  deliverySpeed: string;
  uidLabel: string;
  uidPlaceholder: string;
  uidHint: string;
  uidPattern: string;
  servers: string[];
  imageUrl?: string;
  accentHex: string;
  packages: TopUpPackage[];
}

export interface TopUpOrder {
  id: string;
  buyerId: string;
  buyerEmail: string;
  orderNumber: string;
  gameId: string;
  gameTitle: string;
  packageId: string;
  packageLabel: string;
  currencyAmount: number;
  bonusAmount: number;
  playerUid: string;
  serverRegion: string;
  paymentMethodId: string;
  paymentMethodName: string;
  subtotalUsd: number;
  feeUsd: number;
  totalUsd: number;
  displayCurrency: CurrencyCode;
  status: OrderStatus;
  receiptHash: string;
  fulfillmentNote: string;
  paymentRef?: string;
  quantity?: number;
  promoCode?: string;
  discountUsd?: number;
  voucherPin?: string;
  playerNickname?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BannedAccount {
  id: string;
  uid: string;
  email: string;
  reason: string;
  bannedBy: string;
  createdAt: string;
}

export interface CartItem {
  id: string;
  gameId: string;
  gameTitle: string;
  packageId: string;
  packageLabel: string;
  currencyAmount: number;
  bonusAmount: number;
  unitPriceUsd: number;
  quantity: number;
  playerUid: string;
  playerNickname?: string;
  serverRegion: string;
  buyerEmail: string;
  imageUrl?: string;
  accentHex: string;
}

export interface SavedPlayerAccount {
  id: string;
  gameId: string;
  playerUid: string;
  nickname?: string;
  serverRegion: string;
  lastUsedAt: string;
}

export interface DeveloperNotification {
  id: string;
  orderId: string;
  orderNumber: string;
  buyerId: string;
  buyerEmail: string;
  gameId: string;
  gameTitle: string;
  packageLabel: string;
  playerUid: string;
  playerNickname?: string;
  totalUsd: number;
  displayCurrency: CurrencyCode;
  paymentMethodName: string;
  status: OrderStatus;
  read: boolean;
  createdAt: string;
}

export interface ReportFilter {
  status: OrderStatus | 'all';
  gameId: string;
  paymentMethodId: string;
  search: string;
  dateFrom: string;
  dateTo: string;
}

export interface AutoDeliveryAvailabilityEntry {
  mode: 'vault' | 'webhook';
  stockCount?: number;
}

export type AutoDeliveryAvailabilityMap = Record<string, AutoDeliveryAvailabilityEntry>;

export interface SupplierWebhookPublicConfig {
  enabled: boolean;
  url: string;
  hasAuthToken: boolean;
  skuByKey: Record<string, string>;
}

export interface AuditLogItem {
  id: string;
  timestamp: string;
  category: 'payment' | 'webhook' | 'inventory' | 'auth' | 'migration' | 'backup';
  action: string;
  status: 'ok' | 'warn' | 'error';
  actor: string;
  orderId?: string;
  paymentRef?: string;
  inventoryKey?: string;
  message: string;
}

export interface BackupSummaryItem {
  id: string;
  createdAt: string;
  reason: string;
  actor: string;
  schemaVersion: number;
  orderCount: number;
  stockCodeCount: number;
  sha256: string;
}
