import { INITIAL_GAMES } from '../data/seedData.ts';
import type { GameTitle } from '../types/domain.ts';
import {
  calculateCartSummary,
  calculateCheckoutBreakdown,
  convertFromUsd,
} from './commerce.ts';
import type { ReceiptVerdict } from './paymentVerification.ts';
import { isValidEmailAddress, validatePlayerIdentifierLocally } from './playerValidation.ts';
import {
  validateEsewaPhone,
  validateEsewaRef,
  validatePaidAmountNpr,
  validatePaymentDate,
} from './qrGenerator.ts';

export interface ValidateCheckoutItemInput {
  gameId: string;
  packageId: string;
  quantity: number;
  playerUid: string;
  serverRegion: string;
}

export interface ValidateCheckoutBody {
  items: ValidateCheckoutItemInput[];
  buyerEmail: string;
  payMode: 'esewa';
  feePercent?: number;
  promoCode?: string;
  esewaRef?: string;
  payerPhone?: string;
  paymentDate?: string;
  paidAmountNpr?: number;
  merchantConfigured?: boolean;
  proofVerdict?: ReceiptVerdict;
  hasScreenshot?: boolean;
  confirmed?: boolean;
  banPolicyAccepted?: boolean;
  buyerUid?: string;
  customPackages?: Record<string, { priceUsd: number }>;
  nowIso?: string;
}

export interface ValidatedOrderSummary {
  ok: boolean;
  banned?: boolean;
  error?: string;
  grossSubtotalUsd?: number;
  discountUsd?: number;
  promoCodeApplied?: string;
  netSubtotalUsd?: number;
  feeUsd?: number;
  totalUsd?: number;
  expectedAmountNpr?: number;
  normalizedRef?: string;
  normalizedPhone?: string;
  normalizedDate?: string;
  canonicalItems?: Array<{
    gameId: string;
    packageId: string;
    quantity: number;
    unitPriceUsd: number;
    trimmedUid: string;
    serverRegion: string;
  }>;
}

const GAME_INDEX = new Map<string, GameTitle>(INITIAL_GAMES.map((g) => [g.id, g]));

export function validateCheckoutSubmissionServer(
  body: unknown,
  opts: {
    bannedUids: Set<string>;
    bannedEmails: Set<string>;
    usedEsewaRefs: Set<string>;
    games?: GameTitle[];
    now?: Date;
  }
): ValidatedOrderSummary {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid checkout request payload.' };
  }

  const activeCatalogIndex = opts.games
    ? new Map<string, GameTitle>(opts.games.map((g) => [g.id, g]))
    : GAME_INDEX;

  const req = body as Partial<ValidateCheckoutBody>;
  const now =
    opts.now ?? (typeof req.nowIso === 'string' && !Number.isNaN(Date.parse(req.nowIso)) ? new Date(req.nowIso) : new Date());

  const buyerEmail = typeof req.buyerEmail === 'string' ? req.buyerEmail.trim() : '';
  const buyerUid = typeof req.buyerUid === 'string' ? req.buyerUid.trim() : '';

  if (
    (buyerUid && opts.bannedUids.has(buyerUid)) ||
    (buyerEmail && opts.bannedEmails.has(buyerEmail.toLowerCase()))
  ) {
    return {
      ok: false,
      banned: true,
      error: 'Your account is permanently banned due to fake payment activity.',
    };
  }

  if (!isValidEmailAddress(buyerEmail)) {
    return {
      ok: false,
      error: 'Enter a valid email address before confirming your order.',
    };
  }

  if (req.confirmed !== true) {
    return {
      ok: false,
      error: 'You must confirm your order details before submitting.',
    };
  }

  if (req.banPolicyAccepted !== true) {
    return {
      ok: false,
      error: 'Please accept the anti-fraud & permanent ban policy to continue.',
    };
  }

  if (!Array.isArray(req.items) || req.items.length === 0 || req.items.length > 20) {
    return { ok: false, error: 'Your order must include 1 to 20 valid top-up items.' };
  }

  const canonicalItems: NonNullable<ValidatedOrderSummary['canonicalItems']> = [];
  for (const item of req.items) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Malformed item entry.' };
    }
    const game = activeCatalogIndex.get(String(item.gameId || ''));
    if (!game) {
      return { ok: false, error: `Unknown product: ${String(item.gameId || '')}.` };
    }
    const pkg = game.packages.find((p) => p.id === item.packageId);
    const customOverride = req.customPackages?.[`${game.id}:${item.packageId}`];
    const unitPriceUsd = pkg
      ? pkg.priceUsd
      : customOverride && Number.isFinite(customOverride.priceUsd) && customOverride.priceUsd >= 0.01
        ? customOverride.priceUsd
        : null;

    if (unitPriceUsd === null || unitPriceUsd <= 0 || unitPriceUsd > 5000) {
      return { ok: false, error: `Unknown or invalid package selected for ${game.title}.` };
    }

    const qty = Math.round(Number(item.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 20) {
      return { ok: false, error: `Invalid quantity for ${game.title} (1–20 allowed).` };
    }

    const serverRegion =
      typeof item.serverRegion === 'string' && item.serverRegion.trim()
        ? item.serverRegion.trim().slice(0, 48)
        : game.servers[0] || 'Global';

    const idCheck = validatePlayerIdentifierLocally(
      game.id,
      String(item.playerUid || ''),
      serverRegion
    );
    if (!idCheck.valid) {
      return {
        ok: false,
        error: idCheck.error || `Invalid account ID for ${game.title}.`,
      };
    }

    canonicalItems.push({
      gameId: game.id,
      packageId: String(item.packageId),
      quantity: qty,
      unitPriceUsd,
      trimmedUid: idCheck.trimmedUid,
      serverRegion,
    });
  }

  if (req.payMode !== undefined && req.payMode !== 'esewa') {
    return {
      ok: false,
      error: 'Only direct eSewa QR payment is supported.',
    };
  }
  const payMode = 'esewa' as const;
  const feePct = Math.max(0, Math.min(25, Number(req.feePercent) || 0));
  const promoCode = typeof req.promoCode === 'string' ? req.promoCode : '';

  const pricing =
    canonicalItems.length === 1
      ? (() => {
          const single = canonicalItems[0];
          const br = calculateCheckoutBreakdown(single.unitPriceUsd, single.quantity, feePct, promoCode);
          return {
            grossSubtotalUsd: br.grossSubtotalUsd,
            discountUsd: br.discountUsd,
            promoCodeApplied: br.promoCodeApplied,
            netSubtotalUsd: br.netSubtotalUsd,
            feeUsd: br.feeUsd,
            totalUsd: br.totalUsd,
          };
        })()
      : (() => {
          const cartBr = calculateCartSummary(canonicalItems, feePct, promoCode);
          return {
            grossSubtotalUsd: cartBr.grossSubtotalUsd,
            discountUsd: cartBr.discountUsd,
            promoCodeApplied: cartBr.promoCodeApplied,
            netSubtotalUsd: cartBr.netSubtotalUsd,
            feeUsd: cartBr.feeUsd,
            totalUsd: cartBr.totalUsd,
          };
        })();

  const expectedAmountNpr = Math.round(convertFromUsd(pricing.totalUsd, 'NPR'));
  let normalizedRef = '';
  let normalizedPhone = '';
  let normalizedDate = '';

  if (payMode === 'esewa') {
    if (req.merchantConfigured === false) {
      return {
        ok: false,
        error: 'Store owner has not added their eSewa QR yet. Please add your QR in Developer Mode before accepting eSewa payments.',
      };
    }

    if (req.proofVerdict === 'fake') {
      return {
        ok: false,
        error: 'Receipt verification flagged this payment proof as fake or mismatched. Real payment proof is required.',
      };
    }

    const rawRef = typeof req.esewaRef === 'string' ? req.esewaRef : '';
    const refCheck = validateEsewaRef(rawRef);
    if (!refCheck.valid) {
      return { ok: false, error: refCheck.error };
    }
    normalizedRef = refCheck.normalized;
    if (opts.usedEsewaRefs.has(normalizedRef)) {
      return {
        ok: false,
        error: `eSewa Transaction Code ${normalizedRef} has already been submitted on another order or deposit. Reusing codes is not allowed.`,
      };
    }

    const phoneCheck = validateEsewaPhone(typeof req.payerPhone === 'string' ? req.payerPhone : '');
    if (!phoneCheck.valid) {
      return { ok: false, error: phoneCheck.error };
    }
    normalizedPhone = phoneCheck.normalized;

    const dateCheck = validatePaymentDate(
      typeof req.paymentDate === 'string' ? req.paymentDate : '',
      now
    );
    if (!dateCheck.valid) {
      return { ok: false, error: dateCheck.error };
    }
    normalizedDate = dateCheck.normalized;

    if (req.paidAmountNpr !== undefined) {
      const amtCheck = validatePaidAmountNpr(req.paidAmountNpr, expectedAmountNpr);
      if (!amtCheck.valid) {
        return { ok: false, error: amtCheck.error };
      }
    }

    if (req.hasScreenshot !== true) {
      return {
        ok: false,
        error: 'Upload your real eSewa payment receipt screenshot before confirming your order.',
      };
    }
  }

  return {
    ok: true,
    grossSubtotalUsd: pricing.grossSubtotalUsd,
    discountUsd: pricing.discountUsd,
    promoCodeApplied: pricing.promoCodeApplied,
    netSubtotalUsd: pricing.netSubtotalUsd,
    feeUsd: pricing.feeUsd,
    totalUsd: pricing.totalUsd,
    expectedAmountNpr,
    normalizedRef,
    normalizedPhone,
    normalizedDate,
    canonicalItems,
  };
}
