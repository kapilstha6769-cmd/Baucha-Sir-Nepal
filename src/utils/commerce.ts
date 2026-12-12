import type {
  CardAspect,
  CartItem,
  CurrencyCode,
  FontPairing,
  GameCustomization,
  GameTitle,
  LanguageCode,
  PackageOverride,
  PaymentMethod,
  ReportFilter,
  SavedPlayerAccount,
  StoreConfig,
  SurfaceStyle,
  TopUpOrder,
  TopUpPackage,
} from '../types/domain.ts';

const CURRENCY_RATES: Record<CurrencyCode, number> = {
  NPR: 135,
  USD: 1,
  EUR: 0.92,
  JPY: 152.4,
  IDR: 15850,
  GBP: 0.79,
};

export const ALL_LANGUAGE_CODES: LanguageCode[] = [
  'en',
  'es',
  'pt',
  'fr',
  'de',
  'ru',
  'ar',
  'hi',
  'ne',
  'bn',
  'id',
  'ms',
  'th',
  'vi',
  'tl',
  'ja',
  'ko',
  'zh',
  'tr',
];

export function hashDeveloperPin(pin: string): string {
  const normalized = pin.trim();
  const salted = `kp-dev-pin-v1:${normalized}`;
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < salted.length; i += 1) {
    const ch = salted.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch * (i + 1);
    h2 = Math.imul(h2, 16777619);
  }
  const part1 = (h1 >>> 0).toString(16).toUpperCase().padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `PIN-${part1}${part2}`;
}

export function verifyDeveloperPin(pin: string, expectedHash: string): boolean {
  const trimmed = pin.trim();
  if (!trimmed) return false;
  return hashDeveloperPin(trimmed) === expectedHash;
}

export function isValidPinFormat(pin: string): boolean {
  return /^[0-9]{4,8}$/.test(pin.trim());
}

export function convertFromUsd(amountUsd: number, currency: CurrencyCode): number {
  const rate = CURRENCY_RATES[currency] ?? 1;
  const converted = amountUsd * rate;
  if (currency === 'NPR' || currency === 'JPY' || currency === 'IDR') {
    return Math.round(converted);
  }
  return Math.round(converted * 100) / 100;
}

export function convertToUsd(amountInCurrency: number, currency: CurrencyCode): number {
  const rate = CURRENCY_RATES[currency] ?? 1;
  const safeVal = Math.max(0.01, Number(amountInCurrency) || 0.01);
  return Math.max(0.01, Math.round((safeVal / rate) * 10000) / 10000);
}

export function formatCurrency(amountUsd: number, currency: CurrencyCode): string {
  const value = convertFromUsd(amountUsd, currency);
  if (currency === 'NPR') {
    return `Rs. ${value.toLocaleString('en-US')}`;
  }
  const noDecimals = currency === 'JPY' || currency === 'IDR';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: noDecimals ? 0 : 2,
    maximumFractionDigits: noDecimals ? 0 : 2,
  }).format(value);
}

export function calculateOrderTotals(subtotalUsd: number, feePercent: number): {
  subtotalUsd: number;
  feeUsd: number;
  totalUsd: number;
} {
  const safeSubtotal = Math.max(0, Math.round(subtotalUsd * 10000) / 10000);
  const safeFeePct = Math.max(0, Math.min(25, feePercent));
  const feeUsd = Math.round(safeSubtotal * (safeFeePct / 100) * 100) / 100;
  const totalUsd = Math.round((safeSubtotal + feeUsd) * 10000) / 10000;
  return {
    subtotalUsd: safeSubtotal,
    feeUsd,
    totalUsd,
  };
}

export interface PromoCodeRule {
  code: string;
  label: string;
  discountPercent?: number;
  flatDiscountUsd?: number;
  minSubtotalUsd: number;
}

export const PROMO_CODES: PromoCodeRule[] = [
  {
    code: 'BAUCHA10',
    label: '10% Off at BauchaSirNepal',
    discountPercent: 10,
    minSubtotalUsd: 0.5,
  },
  {
    code: 'KURO10',
    label: '10% Off Instant Top-Up',
    discountPercent: 10,
    minSubtotalUsd: 0.5,
  },
  {
    code: 'NEPAL5',
    label: '5% Nepal Saver',
    discountPercent: 5,
    minSubtotalUsd: 0.25,
  },
  {
    code: 'WELCOME50',
    label: 'Rs. 50 / $0.37 Welcome Bonus',
    flatDiscountUsd: 0.37,
    minSubtotalUsd: 1.4,
  },
  {
    code: 'VIP20',
    label: '20% VIP Discount (Min Rs. 1,350)',
    discountPercent: 20,
    minSubtotalUsd: 10,
  },
];

export function validatePromoCode(
  rawCode: string,
  grossSubtotalUsd: number
): {
  valid: boolean;
  code: string;
  discountUsd: number;
  label: string;
  error?: string;
} {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, code: '', discountUsd: 0, label: '' };
  }
  const rule = PROMO_CODES.find((r) => r.code === normalized);
  if (!rule) {
    return {
      valid: false,
      code: normalized,
      discountUsd: 0,
      label: '',
      error: 'Promo code not recognized. Try BAUCHA10 or NEPAL5.',
    };
  }
  if (grossSubtotalUsd < rule.minSubtotalUsd) {
    return {
      valid: false,
      code: normalized,
      discountUsd: 0,
      label: '',
      error: `Minimum order of $${rule.minSubtotalUsd.toFixed(2)} USD required for ${rule.code}.`,
    };
  }

  const rawDiscount = rule.discountPercent
    ? grossSubtotalUsd * (rule.discountPercent / 100)
    : rule.flatDiscountUsd ?? 0;
  const maxDiscount = Math.max(0, grossSubtotalUsd - 0.01);
  const discountUsd = Math.min(maxDiscount, Math.round(rawDiscount * 10000) / 10000);
  return {
    valid: true,
    code: rule.code,
    discountUsd,
    label: rule.label,
  };
}

export function calculateCheckoutBreakdown(
  unitPriceUsd: number,
  quantity: number,
  feePercent: number,
  promoCode: string = ''
): {
  unitPriceUsd: number;
  quantity: number;
  grossSubtotalUsd: number;
  discountUsd: number;
  promoCodeApplied: string;
  promoLabel: string;
  promoError?: string;
  netSubtotalUsd: number;
  feeUsd: number;
  totalUsd: number;
} {
  const safeQty = Math.max(1, Math.min(20, Math.round(Number(quantity) || 1)));
  const safeUnit = Math.max(0.01, Math.round(unitPriceUsd * 10000) / 10000);
  const grossSubtotalUsd = Math.round(safeUnit * safeQty * 10000) / 10000;
  const promo = validatePromoCode(promoCode, grossSubtotalUsd);
  const netSubtotalUsd = Math.max(
    0.01,
    Math.round((grossSubtotalUsd - promo.discountUsd) * 10000) / 10000
  );
  const totals = calculateOrderTotals(netSubtotalUsd, feePercent);
  return {
    unitPriceUsd: safeUnit,
    quantity: safeQty,
    grossSubtotalUsd,
    discountUsd: promo.discountUsd,
    promoCodeApplied: promo.valid ? promo.code : '',
    promoLabel: promo.label,
    promoError: promo.error,
    netSubtotalUsd: totals.subtotalUsd,
    feeUsd: totals.feeUsd,
    totalUsd: totals.totalUsd,
  };
}

export function calculateCartSummary(
  items: Pick<CartItem, 'unitPriceUsd' | 'quantity'>[],
  feePercent: number,
  promoCode: string = ''
): {
  itemCount: number;
  grossSubtotalUsd: number;
  discountUsd: number;
  promoCodeApplied: string;
  promoLabel: string;
  promoError?: string;
  netSubtotalUsd: number;
  feeUsd: number;
  totalUsd: number;
} {
  if (items.length === 0) {
    return {
      itemCount: 0,
      grossSubtotalUsd: 0,
      discountUsd: 0,
      promoCodeApplied: '',
      promoLabel: '',
      netSubtotalUsd: 0,
      feeUsd: 0,
      totalUsd: 0,
    };
  }
  const itemCount = items.reduce(
    (sum, item) => sum + Math.max(1, Math.min(20, Math.round(item.quantity || 1))),
    0
  );
  const grossSubtotalUsd =
    Math.round(
      items.reduce((sum, item) => {
        const qty = Math.max(1, Math.min(20, Math.round(item.quantity || 1)));
        const price = Math.max(0.01, Math.round(item.unitPriceUsd * 10000) / 10000);
        return sum + qty * price;
      }, 0) * 10000
    ) / 10000;

  const breakdown = calculateCheckoutBreakdown(grossSubtotalUsd, 1, feePercent, promoCode);
  return {
    itemCount,
    grossSubtotalUsd,
    discountUsd: breakdown.discountUsd,
    promoCodeApplied: breakdown.promoCodeApplied,
    promoLabel: breakdown.promoLabel,
    promoError: breakdown.promoError,
    netSubtotalUsd: breakdown.netSubtotalUsd,
    feeUsd: breakdown.feeUsd,
    totalUsd: breakdown.totalUsd,
  };
}

export function upsertSavedAccount(
  existing: SavedPlayerAccount[],
  entry: Omit<SavedPlayerAccount, 'id' | 'lastUsedAt'>,
  maxPerGame: number = 3
): SavedPlayerAccount[] {
  const cleanUid = entry.playerUid.trim().slice(0, 48);
  if (!cleanUid || !entry.gameId) return existing;
  const id = `${entry.gameId}:${cleanUid.toLowerCase()}`;
  const prevMatch = existing.find((a) => a.id === id);
  const updated: SavedPlayerAccount = {
    id,
    gameId: entry.gameId,
    playerUid: cleanUid,
    nickname: entry.nickname?.trim() || prevMatch?.nickname,
    serverRegion: entry.serverRegion,
    lastUsedAt: new Date().toISOString(),
  };

  const withoutMatch = existing.filter((a) => a.id !== id);
  const sameGame = [updated, ...withoutMatch.filter((a) => a.gameId === entry.gameId)].slice(
    0,
    maxPerGame
  );
  const otherGames = withoutMatch.filter((a) => a.gameId !== entry.gameId);
  return [...sameGame, ...otherGames].slice(0, 30);
}

export function removeSavedAccount(
  existing: SavedPlayerAccount[],
  accountId: string
): SavedPlayerAccount[] {
  return existing.filter((a) => a.id !== accountId);
}

export function getBestValuePackageId(packages: TopUpPackage[]): string | null {
  if (packages.length < 2) return null;
  const popular = packages.find((p) => p.popular);
  if (popular) return popular.id;
  let bestId: string | null = null;
  let bestScore = 0;
  for (const pkg of packages) {
    const units = pkg.currencyAmount + pkg.bonusAmount;
    const score = pkg.priceUsd > 0 ? units / pkg.priceUsd : 0;
    if (score > bestScore) {
      bestScore = score;
      bestId = pkg.id;
    }
  }
  return bestId;
}

const VERIFIED_HANDLE_PREFIXES = [
  'Ktm',
  'Himal',
  'Everest',
  'Patan',
  'Kuro',
  'Gurkha',
  'Apex',
  'Nova',
];
const VERIFIED_HANDLE_SUFFIXES = [
  'Slayer',
  'ProNP',
  'King',
  'Valkyrie',
  'Raider',
  'Ace',
  'Prime',
  'Phantom',
];

export function lookupPlayerProfile(
  gameId: string,
  rawUid: string,
  uidPattern: string,
  serverRegion: string
): {
  valid: boolean;
  trimmedUid: string;
  playerName?: string;
  verifiedRegion?: string;
  error?: string;
} {
  const check = validatePlayerUid(rawUid, uidPattern);
  if (!check.valid) {
    return {
      valid: false,
      trimmedUid: check.trimmed,
      error: 'Please enter a valid account ID matching the required format first.',
    };
  }
  const seed = `${gameId}:${check.trimmed}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const prefix = VERIFIED_HANDLE_PREFIXES[(hash >>> 0) % VERIFIED_HANDLE_PREFIXES.length];
  const suffix = VERIFIED_HANDLE_SUFFIXES[((hash >>> 8) >>> 0) % VERIFIED_HANDLE_SUFFIXES.length];
  const tag = String(((hash >>> 16) >>> 0) % 90 + 10);
  return {
    valid: true,
    trimmedUid: check.trimmed,
    playerName: `${prefix}_${suffix}${tag}`,
    verifiedRegion: serverRegion,
  };
}

export function generateVoucherPin(gameId: string, orderNumber: string): string {
  const prefixMap: Record<string, string> = {
    'unipin-vouchers': 'UPNP',
    'uc-vouchers': 'UCVP',
    'garena-shell': 'GRNA',
  };
  const prefix = prefixMap[gameId] || 'KPVN';
  const raw = `${gameId}:${orderNumber}:voucher`;
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch * (i + 3);
    h2 = Math.imul(h2, 16777619);
  }
  const seg1 = (h1 >>> 0).toString(36).toUpperCase().padStart(4, 'X').slice(0, 4);
  const seg2 = (h2 >>> 0).toString(36).toUpperCase().padStart(4, '9').slice(0, 4);
  const seg3 = ((h1 ^ h2) >>> 0).toString(36).toUpperCase().padStart(4, 'K').slice(0, 4);
  return `${prefix}-${seg1}-${seg2}-${seg3}`;
}

export function maskPlayerUid(uid: string): string {
  const clean = uid.trim();
  if (clean.length <= 4) return '****';
  if (clean.includes('@')) {
    const [local, domain] = clean.split('@');
    if (domain) {
      return `${local.slice(0, 2)}***@${domain}`;
    }
    return `${clean.slice(0, 3)}***${clean.slice(-2)}`;
  }
  return `${clean.slice(0, 3)}***${clean.slice(-3)}`;
}

export function validatePlayerUid(uid: string, pattern: string): {
  valid: boolean;
  trimmed: string;
} {
  const trimmed = uid.trim();
  if (trimmed.length < 3 || trimmed.length > 48) {
    return { valid: false, trimmed };
  }
  try {
    const regex = new RegExp(pattern);
    return { valid: regex.test(trimmed), trimmed };
  } catch {
    return { valid: trimmed.length >= 3, trimmed };
  }
}

export function generateOrderNumber(now: Date = new Date()): string {
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `KP-${yy}${mm}${dd}-${rand}`;
}

export function generateReceiptHash(orderNumber: string, playerUid: string, totalUsd: number): string {
  const raw = `${orderNumber}:${playerUid}:${totalUsd.toFixed(2)}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  const suffix = Math.abs(Math.imul(hash, 31)).toString(16).toUpperCase().slice(0, 4).padStart(4, '0');
  return `RCPT-${hex}${suffix}`;
}

export function buildReceiptText(
  order: TopUpOrder,
  brandName: string,
  supportEmail: string,
  supportPhone: string = '+977 980-112-4700'
): string {
  const totalCurrency = order.currencyAmount + order.bonusAmount;
  return [
    `==============================================`,
    `${brandName.toUpperCase()} — AUTOMATED TOP-UP RECEIPT`,
    `==============================================`,
    `Order Number   : ${order.orderNumber}`,
    `Receipt Hash   : ${order.receiptHash}`,
    `Status         : ${order.status.toUpperCase()}`,
    `Issued At      : ${new Date(order.createdAt).toISOString()}`,
    `----------------------------------------------`,
    `Title          : ${order.gameTitle}`,
    `Package        : ${order.packageLabel}`,
    ...(order.quantity && order.quantity > 1 ? [`Quantity       : ${order.quantity}`] : []),
    `Total Credited : ${totalCurrency.toLocaleString()} units (${order.currencyAmount.toLocaleString()} + ${order.bonusAmount.toLocaleString()} bonus)`,
    `Account / UID  : ${order.playerUid}`,
    ...(order.playerNickname ? [`Player Name    : ${order.playerNickname}`] : []),
    `Server Region  : ${order.serverRegion}`,
    ...(order.voucherPin ? [`Redeem PIN     : ${order.voucherPin}`] : []),
    `----------------------------------------------`,
    `Payment Method : ${order.paymentMethodName}`,
    ...(order.promoCode
      ? [`Promo Applied  : ${order.promoCode} (-$${(order.discountUsd ?? 0).toFixed(2)} USD)`]
      : []),
    `Subtotal (USD) : $${order.subtotalUsd.toFixed(2)}`,
    `Gateway Fee    : $${order.feeUsd.toFixed(2)}`,
    `Total Paid     : ${formatCurrency(order.totalUsd, order.displayCurrency)} ($${order.totalUsd.toFixed(2)} USD)`,
    `Buyer Contact  : ${order.buyerEmail || 'Guest checkout'}`,
    ...(order.fulfillmentNote ? [`Fulfillment    : ${order.fulfillmentNote}`] : []),
    `----------------------------------------------`,
    `Support Email  : ${supportEmail}`,
    `Support Phone  : ${supportPhone}`,
    `==============================================`,
  ].join('\n');
}

export function buildDoneNoticeText(
  order: TopUpOrder,
  brandName: string,
  supportPhone: string
): string {
  const statusText =
    order.status === 'delivered'
      ? 'DONE — Top-up credited to your account'
      : order.status === 'refunded'
        ? 'REFUNDED — Payment returned to your method'
        : `STATUS: ${order.status.toUpperCase()}`;
  return [
    `${brandName} Top-Up Confirmation`,
    `${statusText}`,
    `Order: ${order.orderNumber}`,
    `Title: ${order.gameTitle} (${order.packageLabel})`,
    `Player UID: ${order.playerUid}${order.playerNickname ? ` (${order.playerNickname})` : ''} · ${order.serverRegion}`,
    ...(order.voucherPin ? [`Voucher PIN: ${order.voucherPin}`] : []),
    `Paid: ${formatCurrency(order.totalUsd, order.displayCurrency)} via ${order.paymentMethodName}`,
    `Receipt: ${order.receiptHash}`,
    ...(order.fulfillmentNote ? [`Note: ${order.fulfillmentNote}`] : []),
    `24/7 Support: ${supportPhone}`,
  ].join('\n');
}

export function isItemInStock(outOfStockIds: string[], id: string): boolean {
  return !outOfStockIds.includes(id);
}

export function isPackageAvailable(
  outOfStockIds: string[],
  gameId: string,
  packageId: string
): boolean {
  return !outOfStockIds.includes(gameId) && !outOfStockIds.includes(packageId);
}

export function sanitizeMediaUrl(raw: unknown, fallback: string = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return fallback;
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/api/public/media/') ||
    trimmed.startsWith('local-media:') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed;
  }
  return fallback;
}

export function sanitizeQrImageUrl(raw: unknown, fallback: string = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 220_000 ? trimmed : fallback;
  }
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/api/public/media/') ||
    trimmed.startsWith('local-media:') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed.slice(0, 500);
  }
  return fallback;
}

export function extractPublicMediaKey(url: string | undefined): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('local-media:')) {
    const key = trimmed.slice('local-media:'.length).trim();
    return /^[a-zA-Z0-9_-]{1,64}$/.test(key) ? key : null;
  }
  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  }
  const match = /^\/api\/public\/media\/([^/?#]+)/i.exec(pathname);
  if (match) {
    try {
      const decoded = decodeURIComponent(match[1]).trim();
      return /^[a-zA-Z0-9_-]{1,64}$/.test(decoded) ? decoded : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function resolveMediaSrc(
  url: string | undefined,
  localMedia: Record<string, string>,
  fallback: string = ''
): string {
  const candidate = url?.trim() || fallback;
  if (!candidate) return '';
  const mediaKey = extractPublicMediaKey(candidate);
  if (mediaKey && localMedia[mediaKey]) {
    return localMedia[mediaKey];
  }
  if (candidate.startsWith('local-media:')) {
    return fallback;
  }
  return candidate;
}

function sanitizeTopUpPackage(raw: unknown): TopUpPackage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? slugifyId(obj.id.trim()).slice(0, 64) : '';
  const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 100) : '';
  if (!id || !label) return null;
  const priceUsd = Math.max(0.01, Math.min(10000, Number(obj.priceUsd) || 0.99));
  const currencyAmount = Math.max(1, Math.min(1000000, Math.round(Number(obj.currencyAmount) || 1)));
  const bonusAmount = Math.max(0, Math.min(1000000, Math.round(Number(obj.bonusAmount) || 0)));
  return {
    id,
    label,
    currencyAmount,
    bonusAmount,
    priceUsd: Math.round(priceUsd * 10000) / 10000,
    ...(typeof obj.popular === 'boolean' ? { popular: obj.popular } : {}),
  };
}

export function sanitizeGameCustomizations(
  raw: unknown
): Record<string, GameCustomization> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, GameCustomization> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 40);
  for (const [gameId, val] of entries) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(gameId) || !val || typeof val !== 'object') continue;
    const obj = val as Record<string, unknown>;
    const clean: GameCustomization = {};
    const img = sanitizeMediaUrl(obj.imageUrl);
    if (img) clean.imageUrl = img;
    if (typeof obj.title === 'string' && obj.title.trim()) {
      clean.title = obj.title.trim().slice(0, 80);
    }
    if (typeof obj.publisher === 'string' && obj.publisher.trim()) {
      clean.publisher = obj.publisher.trim().slice(0, 60);
    }
    if (typeof obj.currencyName === 'string' && obj.currencyName.trim()) {
      clean.currencyName = obj.currencyName.trim().slice(0, 48);
    }
    if (typeof obj.deliverySpeed === 'string' && obj.deliverySpeed.trim()) {
      clean.deliverySpeed = obj.deliverySpeed.trim().slice(0, 48);
    }
    if (typeof obj.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.accentHex.trim())) {
      clean.accentHex = obj.accentHex.trim();
    }

    if (obj.packageOverrides && typeof obj.packageOverrides === 'object' && !Array.isArray(obj.packageOverrides)) {
      const overrides: Record<string, PackageOverride> = {};
      for (const [pkgId, pkgVal] of Object.entries(obj.packageOverrides as Record<string, unknown>).slice(0, 30)) {
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(pkgId) || !pkgVal || typeof pkgVal !== 'object') continue;
        const pObj = pkgVal as Record<string, unknown>;
        const pClean: PackageOverride = {};
        if (typeof pObj.label === 'string' && pObj.label.trim()) {
          pClean.label = pObj.label.trim().slice(0, 100);
        }
        if (typeof pObj.priceUsd === 'number' && Number.isFinite(pObj.priceUsd)) {
          pClean.priceUsd = Math.round(Math.max(0.01, Math.min(10000, pObj.priceUsd)) * 10000) / 10000;
        }
        if (typeof pObj.currencyAmount === 'number' && Number.isFinite(pObj.currencyAmount)) {
          pClean.currencyAmount = Math.max(1, Math.min(1000000, Math.round(pObj.currencyAmount)));
        }
        if (typeof pObj.bonusAmount === 'number' && Number.isFinite(pObj.bonusAmount)) {
          pClean.bonusAmount = Math.max(0, Math.min(1000000, Math.round(pObj.bonusAmount)));
        }
        if (typeof pObj.popular === 'boolean') {
          pClean.popular = pObj.popular;
        }
        if (Object.keys(pClean).length > 0) {
          overrides[pkgId] = pClean;
        }
      }
      if (Object.keys(overrides).length > 0) {
        clean.packageOverrides = overrides;
      }
    }

    if (Array.isArray(obj.addedPackages)) {
      const added = obj.addedPackages
        .map(sanitizeTopUpPackage)
        .filter((p): p is TopUpPackage => p !== null)
        .slice(0, 20);
      if (added.length > 0) {
        clean.addedPackages = added;
      }
    }

    if (Array.isArray(obj.removedPackageIds)) {
      const removed = Array.from(
        new Set(
          obj.removedPackageIds
            .filter((id): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id.trim()))
            .map((id) => id.trim())
        )
      ).slice(0, 30);
      if (removed.length > 0) {
        clean.removedPackageIds = removed;
      }
    }

    if (Object.keys(clean).length > 0) {
      result[gameId] = clean;
    }
  }
  return result;
}

export function applyGameCustomizations(
  games: GameTitle[],
  config: Pick<StoreConfig, 'gameCustomizations'>,
  localMedia: Record<string, string> = {}
): GameTitle[] {
  return games.map((game) => {
    const custom = config.gameCustomizations?.[game.id];
    const rawImg = custom?.imageUrl || game.imageUrl;
    const resolvedImg = resolveMediaSrc(rawImg, localMedia, game.imageUrl);
    if (!custom && resolvedImg === game.imageUrl) {
      return game;
    }

    const removedSet = new Set(custom?.removedPackageIds ?? []);
    const overrides = custom?.packageOverrides ?? {};
    const added = custom?.addedPackages ?? [];

    const combinedPackages = [
      ...game.packages.filter((p) => !removedSet.has(p.id)),
      ...added.filter((p) => !removedSet.has(p.id) && !game.packages.some((gp) => gp.id === p.id)),
    ].map((pkg) => {
      const ov = overrides[pkg.id];
      if (!ov) return pkg;
      return {
        ...pkg,
        label: ov.label ?? pkg.label,
        currencyAmount: ov.currencyAmount ?? pkg.currencyAmount,
        bonusAmount: ov.bonusAmount ?? pkg.bonusAmount,
        priceUsd: ov.priceUsd ?? pkg.priceUsd,
        popular: ov.popular ?? pkg.popular,
      };
    });

    return {
      ...game,
      title: custom?.title || game.title,
      publisher: custom?.publisher || game.publisher,
      currencyName: custom?.currencyName || game.currencyName,
      deliverySpeed: custom?.deliverySpeed || game.deliverySpeed,
      accentHex: custom?.accentHex || game.accentHex,
      imageUrl: resolvedImg,
      packages: combinedPackages,
    };
  });
}

export interface SalesMetrics {
  grossVolumeUsd: number;
  netMerchandiseUsd: number;
  gatewayFeesUsd: number;
  totalOrders: number;
  deliveredCount: number;
  pendingOrProcessingCount: number;
  refundedCount: number;
  successRatePercent: number;
  byGame: Array<{ gameTitle: string; revenueUsd: number; orders: number }>;
  byPaymentMethod: Array<{ methodName: string; revenueUsd: number; orders: number }>;
}

export function computeSalesMetrics(orders: TopUpOrder[]): SalesMetrics {
  let grossVolumeUsd = 0;
  let netMerchandiseUsd = 0;
  let gatewayFeesUsd = 0;
  let deliveredCount = 0;
  let pendingOrProcessingCount = 0;
  let refundedCount = 0;

  const gameMap = new Map<string, { gameTitle: string; revenueUsd: number; orders: number }>();
  const methodMap = new Map<string, { methodName: string; revenueUsd: number; orders: number }>();

  for (const order of orders) {
    if (order.status === 'delivered') deliveredCount += 1;
    if (order.status === 'pending' || order.status === 'processing') pendingOrProcessingCount += 1;
    if (order.status === 'refunded') refundedCount += 1;

    if (order.status !== 'refunded') {
      grossVolumeUsd += order.totalUsd;
      netMerchandiseUsd += order.subtotalUsd;
      gatewayFeesUsd += order.feeUsd;

      const gameEntry = gameMap.get(order.gameId) ?? {
        gameTitle: order.gameTitle,
        revenueUsd: 0,
        orders: 0,
      };
      gameEntry.revenueUsd = Math.round((gameEntry.revenueUsd + order.totalUsd) * 100) / 100;
      gameEntry.orders += 1;
      gameMap.set(order.gameId, gameEntry);

      const methodEntry = methodMap.get(order.paymentMethodName) ?? {
        methodName: order.paymentMethodName,
        revenueUsd: 0,
        orders: 0,
      };
      methodEntry.revenueUsd = Math.round((methodEntry.revenueUsd + order.totalUsd) * 100) / 100;
      methodEntry.orders += 1;
      methodMap.set(order.paymentMethodName, methodEntry);
    }
  }

  const eligibleOrders = orders.length - refundedCount;
  const successRatePercent =
    orders.length === 0
      ? 100
      : Math.round(((deliveredCount + pendingOrProcessingCount) / orders.length) * 1000) / 10;

  return {
    grossVolumeUsd: Math.round(grossVolumeUsd * 100) / 100,
    netMerchandiseUsd: Math.round(netMerchandiseUsd * 100) / 100,
    gatewayFeesUsd: Math.round(gatewayFeesUsd * 100) / 100,
    totalOrders: orders.length,
    deliveredCount,
    pendingOrProcessingCount,
    refundedCount,
    successRatePercent: eligibleOrders >= 0 ? successRatePercent : 0,
    byGame: Array.from(gameMap.values()).sort((a, b) => b.revenueUsd - a.revenueUsd),
    byPaymentMethod: Array.from(methodMap.values()).sort((a, b) => b.revenueUsd - a.revenueUsd),
  };
}

export function filterOrdersForReport(orders: TopUpOrder[], filter: ReportFilter): TopUpOrder[] {
  const q = filter.search.trim().toLowerCase();
  const fromMs = filter.dateFrom ? new Date(`${filter.dateFrom}T00:00:00.000Z`).getTime() : null;
  const toMs = filter.dateTo ? new Date(`${filter.dateTo}T23:59:59.999Z`).getTime() : null;

  return orders.filter((order) => {
    if (filter.status !== 'all' && order.status !== filter.status) return false;
    if (filter.gameId !== 'all' && order.gameId !== filter.gameId) return false;
    if (filter.paymentMethodId !== 'all' && order.paymentMethodId !== filter.paymentMethodId) {
      return false;
    }
    const createdMs = new Date(order.createdAt).getTime();
    if (fromMs !== null && !Number.isNaN(fromMs) && createdMs < fromMs) return false;
    if (toMs !== null && !Number.isNaN(toMs) && createdMs > toMs) return false;

    if (q) {
      const hay = [
        order.orderNumber,
        order.gameTitle,
        order.playerUid,
        order.paymentMethodName,
        order.buyerEmail,
        order.receiptHash,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildOrdersCsv(orders: TopUpOrder[], columns: string[]): string {
  const columnMap: Record<string, (o: TopUpOrder) => string | number> = {
    orderNumber: (o) => o.orderNumber,
    createdAt: (o) => o.createdAt,
    gameTitle: (o) => o.gameTitle,
    packageLabel: (o) => o.packageLabel,
    playerUid: (o) => o.playerUid,
    serverRegion: (o) => o.serverRegion,
    paymentMethodName: (o) => o.paymentMethodName,
    subtotalUsd: (o) => o.subtotalUsd.toFixed(2),
    feeUsd: (o) => o.feeUsd.toFixed(2),
    totalUsd: (o) => o.totalUsd.toFixed(2),
    status: (o) => o.status,
    receiptHash: (o) => o.receiptHash,
    buyerEmail: (o) => o.buyerEmail,
  };

  const activeCols = columns.filter((c) => c in columnMap);
  const header = activeCols.map((c) => escapeCsvCell(c)).join(',');
  const rows = orders.map((order) =>
    activeCols.map((c) => escapeCsvCell(columnMap[c](order))).join(',')
  );
  return [header, ...rows].join('\n');
}

const VALID_FONTS = new Set<FontPairing>(['outfit', 'jakarta', 'bricolage', 'archivo', 'editorial']);
const VALID_SURFACES = new Set<SurfaceStyle>(['obsidian', 'editorial', 'clean']);

export function sanitizeStoreConfig(config: StoreConfig): StoreConfig {
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(config.accentColor)
    ? config.accentColor
    : '#4F46E5';

  const validLangSet = new Set(ALL_LANGUAGE_CODES);
  const cleanedEnabled = Array.isArray(config.enabledLanguages)
    ? Array.from(
        new Set(config.enabledLanguages.filter((code) => validLangSet.has(code)))
      ).slice(0, 25)
    : [...ALL_LANGUAGE_CODES];

  const finalEnabled: LanguageCode[] =
    cleanedEnabled.length > 0 ? cleanedEnabled : ['en'];

  const safeDefaultLang: LanguageCode = validLangSet.has(config.defaultLanguage)
    ? config.defaultLanguage
    : 'en';

  const safePinHash =
    typeof config.developerPinHash === 'string' &&
    config.developerPinHash.length >= 4 &&
    config.developerPinHash.length <= 128
      ? config.developerPinHash
      : 'UNSET-SERVER-AUTH';

  const safeOutOfStock = Array.isArray(config.outOfStockIds)
    ? Array.from(
        new Set(
          config.outOfStockIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim().slice(0, 64))
        )
      ).slice(0, 100)
    : [];

  const safeSupportPhone =
    typeof config.supportPhone === 'string' && config.supportPhone.trim().length >= 3
      ? config.supportPhone.trim().slice(0, 32)
      : '+977 980-112-4700';

  const validCurrencies = new Set<CurrencyCode>(['NPR', 'USD', 'EUR', 'JPY', 'IDR', 'GBP']);
  const safeCurrency: CurrencyCode = validCurrencies.has(config.defaultCurrency)
    ? config.defaultCurrency
    : 'NPR';

  const safeFont: FontPairing = VALID_FONTS.has(config.fontPairing) ? config.fontPairing : 'outfit';
  const safeAspect: CardAspect = config.cardAspect === '16/9' ? '16/9' : '4/3';
  const safeSurface: SurfaceStyle = VALID_SURFACES.has(config.surfaceStyle)
    ? config.surfaceStyle
    : 'obsidian';

  const safeHeroImage = sanitizeMediaUrl(
    config.heroImageUrl,
    '/src/assets/images/hero_vault_monolith_1796444735108.jpg'
  );

  const rawBadge =
    typeof config.heroBadge === 'string' && config.heroBadge.trim()
      ? config.heroBadge.trim()
      : 'BauuchaSirNepal · Direct Nepal Top-Ups';
  const safeBadge =
    rawBadge === 'Nepal 24/7 Automatic Top-Up & Vouchers' ||
    rawBadge === 'Nepal Direct Top-Ups & Gift Cards' ||
    rawBadge === 'bauchasirnepal.com · Direct Nepal Top-Ups' ||
    rawBadge === 'BauchaSirNepal.com · Direct Nepal Top-Ups'
      ? 'BauuchaSirNepal · Direct Nepal Top-Ups'
      : rawBadge;

  const rawSub = config.heroSubheadline.trim();
  const safeSub =
    !rawSub || /khalti|fonepay|kuropay wallet/i.test(rawSub)
      ? 'Top up Free Fire, PUBG UC, MLBB, UniPin & Gift Cards in NPR with verified eSewa QR at BauuchaSirNepal.'
      : rawSub.replace(/bauchasirnepal\.com/gi, 'BauuchaSirNepal');

  const rawCaption =
    typeof config.heroCaption === 'string' && config.heroCaption.trim()
      ? config.heroCaption.trim()
      : 'Verified eSewa QR · Instant delivery & 24/7 support';
  const safeCaption = /cryptographic|receipt hash|pay with esewa · fast top-ups/i.test(rawCaption)
    ? 'Verified eSewa QR · Instant delivery & 24/7 support'
    : rawCaption;

  const rawPromo = typeof config.promoNotice === 'string' ? config.promoNotice.trim() : '';
  const safePromo =
    !rawPromo || /khalti|kuro10/i.test(rawPromo)
      ? 'BauuchaSirNepal · Pay with eSewa QR · Code BAUCHA10 for 10% off'
      : rawPromo.replace(/bauchasirnepal\.com/gi, 'BauuchaSirNepal');

  const rawBrand = config.brandName.trim();
  const safeBrand =
    !rawBrand || rawBrand === 'KuroPay Nepal' || rawBrand === 'BauchaSir Nepal' || rawBrand === 'BauchaSirNepal'
      ? 'BauuchaSirNepal'
      : rawBrand;

  const rawEmail = config.supportEmail.trim();
  const safeEmail =
    !rawEmail || /kuropay|kapilstha6769|support@bauchasirnepal\.com/i.test(rawEmail)
      ? 'bauchasir1@gmail.com'
      : rawEmail;

  const cleanDomain = normalizeCustomDomainHost(config.customDomain);
  const cleanSeoTitle =
    typeof config.seoTitle === 'string' && config.seoTitle.trim()
      ? config.seoTitle.trim().slice(0, 96)
      : `${safeBrand} — Instant Nepal Game Top-Ups & Gift Cards (NPR)`;
  const cleanSeoDescription =
    typeof config.seoDescription === 'string' && config.seoDescription.trim()
      ? config.seoDescription.trim().slice(0, 180)
      : 'Buy Free Fire Diamonds, PUBG/BGMI UC, MLBB, Apple & Roblox Gift Cards, UniPin Vouchers & Subscriptions in NPR with verified eSewa QR at BauuchaSirNepal.';
  const cleanSeoKeywords =
    typeof config.seoKeywords === 'string' && config.seoKeywords.trim()
      ? config.seoKeywords.trim().slice(0, 320)
      : 'BauuchaSirNepal, Nepal game top-up, Free Fire diamond top up Nepal eSewa, PUBG UC Nepal NPR, MLBB diamonds Nepal, UniPin voucher Nepal, Apple gift card Nepal';
  const cleanGoogleVerify = normalizeGoogleVerificationToken(config.googleSiteVerification);

  return {
    ...config,
    brandName: safeBrand.slice(0, 48),
    heroBadge: safeBadge.slice(0, 60),
    heroHeadline: (
      config.heroHeadline.trim() || 'Instant game top‑ups, gift cards & pro passes.'
    ).slice(0, 120),
    heroSubheadline: safeSub.slice(0, 240),
    heroImageUrl: safeHeroImage,
    heroCaption: safeCaption.slice(0, 120),
    promoNotice: safePromo.slice(0, 140),
    accentColor: safeHex,
    fontPairing: safeFont,
    cardAspect: safeAspect,
    surfaceStyle: safeSurface,
    defaultCurrency: safeCurrency,
    supportEmail: safeEmail.slice(0, 160),
    supportPhone: safeSupportPhone,
    requireDevPin: typeof config.requireDevPin === 'boolean' ? config.requireDevPin : true,
    developerPinHash: safePinHash,
    hasCustomDevPin: Boolean(config.hasCustomDevPin),
    defaultLanguage: safeDefaultLang,
    enabledLanguages: finalEnabled,
    outOfStockIds: safeOutOfStock,
    gameCustomizations: sanitizeGameCustomizations(config.gameCustomizations),
    customDomain: cleanDomain,
    seoTitle: cleanSeoTitle,
    seoDescription: cleanSeoDescription,
    seoKeywords: cleanSeoKeywords,
    googleSiteVerification: cleanGoogleVerify,
  };
}

export function normalizeCustomDomainHost(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let candidate = raw.trim().toLowerCase();
  if (!candidate) return '';
  candidate = candidate.replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].split('#')[0].trim();
  if (candidate.endsWith('.')) candidate = candidate.slice(0, -1);
  // Strip port if someone pasted localhost/dev port accidentally for public domain, keep valid domain hostnames
  const hostOnly = candidate.split(':')[0];
  if (!hostOnly || hostOnly.length > 253) return '';
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(hostOnly)) {
    return '';
  }
  return hostOnly;
}

export function normalizeGoogleVerificationToken(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Accept full <meta name="google-site-verification" content="..." /> tag paste
  const metaContentMatch = /content=["']([a-zA-Z0-9._-]{8,128})["']/i.exec(trimmed);
  if (metaContentMatch) {
    return metaContentMatch[1];
  }
  // Accept google<hex>.html filename
  const htmlFileMatch = /^(google[a-zA-Z0-9]{6,64}\.html)$/i.exec(trimmed);
  if (htmlFileMatch) {
    return htmlFileMatch[1];
  }
  // Accept bare verification token
  if (/^[a-zA-Z0-9._-]{8,128}$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function sanitizePaymentMethodInput(input: {
  name: string;
  code: string;
  region: string;
  currency: string;
  feePercent: number;
}): {
  name: string;
  code: string;
  region: string;
  currency: string;
  feePercent: number;
} {
  const cleanCode = input.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .slice(0, 32);
  return {
    name: input.name.trim().slice(0, 60),
    code: cleanCode || 'CUSTOM_PAY',
    region: input.region.trim().slice(0, 60),
    currency: input.currency.trim().toUpperCase().slice(0, 8) || 'USD',
    feePercent: Math.max(0, Math.min(25, Number(input.feePercent) || 0)),
  };
}

export function slugifyId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || 'item';
}

export function getMethodLabel(method: PaymentMethod): string {
  return `${method.name} (${method.region})`;
}

export function mergeCloudAndLocalPaymentMethods(
  cloudMethods: PaymentMethod[],
  prevMethods: PaymentMethod[],
  deletedIds: Iterable<string> = []
): PaymentMethod[] {
  const deletedSet = new Set(deletedIds);
  const visibleCloud = cloudMethods.filter((m) => !deletedSet.has(m.id));
  const cloudIds = new Set(visibleCloud.map((m) => m.id));
  const cloudCodes = new Set(visibleCloud.map((m) => m.code.toUpperCase()));

  const preservedLocal = prevMethods.filter(
    (m) =>
      m.ownerId === 'local-merchant' &&
      !deletedSet.has(m.id) &&
      !cloudIds.has(m.id) &&
      !cloudCodes.has(m.code.toUpperCase())
  );

  return [...visibleCloud, ...preservedLocal];
}

export function sortOrdersNewestFirst(orders: TopUpOrder[]): TopUpOrder[] {
  return [...orders].sort((a, b) => {
    const msA = new Date(a.createdAt).getTime();
    const msB = new Date(b.createdAt).getTime();
    const validA = Number.isFinite(msA) ? msA : 0;
    const validB = Number.isFinite(msB) ? msB : 0;
    if (validB !== validA) return validB - validA;
    return b.orderNumber.localeCompare(a.orderNumber);
  });
}

export function selectViewerOwnOrders(
  orders: TopUpOrder[],
  viewerUid: string | null,
  ownOrderIds: Iterable<string>
): TopUpOrder[] {
  const ownSet = new Set(ownOrderIds);
  const cleanUid = viewerUid ? viewerUid.trim() : '';
  return sortOrdersNewestFirst(
    orders.filter((order) => {
      if (order.id.startsWith('ord-seed-')) return false;
      if (ownSet.has(order.id)) return true;
      if (cleanUid && order.buyerId === cleanUid) return true;
      return false;
    })
  );
}

export function isExactOrderTrackingCode(query: string): boolean {
  const clean = query.trim().toUpperCase();
  if (!clean || clean.length < 8) return false;
  return /^KP-[A-Z0-9-]{5,}$/.test(clean) || /^RCPT-[A-F0-9]{8,}$/.test(clean);
}

const FALLBACK_FIRST_NAMES = ['Aarav', 'Srijana', 'Bishal', 'Nisha', 'Rohan', 'Prakash', 'Anish', 'Kiran'];

/**
 * Formats a public buyer display name like "Aarav S." without leaking raw emails,
 * numbers, or noisy characters in public order tickers.
 */
export function formatMaskedBuyerName(
  buyerEmail?: string | null,
  playerNickname?: string | null,
  seedHint?: string | null
): string {
  const rawNick = (playerNickname || '').trim();
  if (rawNick && !rawNick.startsWith('FF Player') && !rawNick.startsWith('PUBG ID') && !rawNick.startsWith('MLBB #')) {
    const tokens = rawNick
      .replace(/[^a-zA-Z\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (tokens.length >= 2) {
      const first = tokens[0].charAt(0).toUpperCase() + tokens[0].slice(1, 10).toLowerCase();
      const lastInit = tokens[tokens.length - 1].charAt(0).toUpperCase();
      return `${first} ${lastInit}.`;
    }
    if (tokens.length === 1 && tokens[0].length >= 3) {
      const first = tokens[0].charAt(0).toUpperCase() + tokens[0].slice(1, 10).toLowerCase();
      return `${first} P.`;
    }
  }

  const localPart = (buyerEmail || '').split('@')[0] || '';
  const cleanedTokens = localPart
    .replace(/[0-9_.-]+/g, ' ')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['test', 'fake', 'user', 'demo', 'local'].includes(w.toLowerCase()));

  if (cleanedTokens.length >= 2) {
    const first = cleanedTokens[0].charAt(0).toUpperCase() + cleanedTokens[0].slice(1, 10).toLowerCase();
    const lastInit = cleanedTokens[1].charAt(0).toUpperCase();
    return `${first} ${lastInit}.`;
  }
  if (cleanedTokens.length === 1 && cleanedTokens[0].length >= 3) {
    const word = cleanedTokens[0];
    const first = word.charAt(0).toUpperCase() + word.slice(1, 10).toLowerCase();
    const tailChar = word.length > 4 ? word.charAt(word.length - 1).toUpperCase() : 'K';
    return `${first} ${tailChar}.`;
  }

  const hintStr = (seedHint || 'bsn').trim();
  let hash = 0;
  for (let i = 0; i < hintStr.length; i += 1) {
    hash = (hash * 31 + hintStr.charCodeAt(i)) >>> 0;
  }
  const fallbackFirst = FALLBACK_FIRST_NAMES[hash % FALLBACK_FIRST_NAMES.length] || 'Aarav';
  const fallbackInitial = String.fromCharCode(65 + (hash % 22));
  return `${fallbackFirst} ${fallbackInitial}.`;
}

export function buildWhatsAppSupportUrl(phone: string, contextMessage: string): string {
  const digits = phone.replace(/\D+/g, '');
  const normalizedPhone =
    digits.startsWith('977')
      ? digits
      : digits.length === 10 && digits.startsWith('9')
        ? `977${digits}`
        : digits || '9779801124700';
  const text = encodeURIComponent(contextMessage.trim());
  return `https://wa.me/${normalizedPhone}?text=${text}`;
}

export function getDeliverySummaryLabel(
  deliveryMode: 'auto' | 'manual' = 'auto',
  deliverySpeed?: string,
  liveAutoCount: number = 0,
  hasLiveWebhook: boolean = false
): { modeLabel: 'Auto Delivery' | 'Manual Delivery'; etaLabel: string } {
  if (deliveryMode === 'manual') {
    return {
      modeLabel: 'Manual Delivery',
      etaLabel: deliverySpeed?.includes('min') ? deliverySpeed.replace(/.*?(\d+\s*[–-]\s*\d+\s*m(?:ins?)?)/i, '$1').replace(/m$/i, ' mins') : '5–15 mins',
    };
  }
  if (liveAutoCount > 0) {
    return {
      modeLabel: 'Auto Delivery',
      etaLabel: `${liveAutoCount} instant`,
    };
  }
  if (hasLiveWebhook) {
    return {
      modeLabel: 'Auto Delivery',
      etaLabel: 'API instant',
    };
  }
  return {
    modeLabel: 'Auto Delivery',
    etaLabel: 'Instant',
  };
}

export function getOrderStatusMeta(status: TopUpOrder['status']): {
  label: 'Completed' | 'Processing' | 'Action Needed' | 'Refunded';
  tone: 'emerald' | 'amber' | 'rose';
} {
  if (status === 'delivered') {
    return { label: 'Completed', tone: 'emerald' };
  }
  if (status === 'flagged') {
    return { label: 'Action Needed', tone: 'rose' };
  }
  if (status === 'refunded') {
    return { label: 'Refunded', tone: 'rose' };
  }
  return { label: 'Processing', tone: 'amber' };
}

