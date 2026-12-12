import crypto from 'node:crypto';
import type {
  AutoDeliveryAvailabilityEntry,
  AutoDeliveryAvailabilityMap,
  SupplierWebhookPublicConfig,
} from '../types/domain.ts';
import { normalizeMerchantId } from './qrGenerator.ts';

export type {
  AutoDeliveryAvailabilityEntry,
  AutoDeliveryAvailabilityMap,
  SupplierWebhookPublicConfig,
};

export interface ServerAutoVaultState {
  pinsByKey: Record<string, string[]>;
  supplierWebhook: {
    enabled: boolean;
    url: string;
    authToken: string;
    skuByKey: Record<string, string>;
  };
  usedEsewaRefs: string[];
}

const VALID_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,64}:[a-zA-Z0-9_-]{1,64}$/;

export function isValidPackageStockKey(key: string): boolean {
  return VALID_KEY_PATTERN.test(key.trim());
}

export function parseStockCodesInput(raw: string): string[] {
  if (typeof raw !== 'string') return [];
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 4 && line.length <= 140);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const code of lines) {
    if (!seen.has(code)) {
      seen.add(code);
      unique.push(code);
      if (unique.length >= 500) break;
    }
  }
  return unique;
}

export function maskCodePreview(code: string): string {
  const clean = code.trim();
  if (clean.length <= 6) return '****';
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

function isDisallowedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function validateWebhookUrlStrict(
  rawUrl: string
): { valid: true; normalizedUrl: string } | { valid: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter an HTTPS supplier fulfillment webhook URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Webhook URL is not a valid web address.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Supplier webhook URL must use HTTPS for secure top-up dispatch.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: 'Webhook URL must not include embedded credentials.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { valid: false, error: 'Webhook URL must include a valid hostname.' };
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return {
      valid: false,
      error: 'Private or local network hostnames are blocked for webhook security.',
    };
  }

  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) && isDisallowedIpv4(host)) {
    return {
      valid: false,
      error: 'Private, loopback, or reserved IPv4 addresses are not allowed.',
    };
  }

  if (
    host.includes(':') &&
    (host === '::1' ||
      host === '::' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:'))
  ) {
    return {
      valid: false,
      error: 'Private or loopback IPv6 addresses are not allowed.',
    };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

export function signVerifiedProofToken(opts: {
  txnRef: string;
  expectedAmountNpr: number;
  merchantId?: string;
  secret: string;
  ttlMs?: number;
  nowMs?: number;
}): string {
  const now = opts.nowMs ?? Date.now();
  const boundedTtl = Math.max(60_000, Math.min(60 * 60_000, Math.round(opts.ttlMs ?? 15 * 60_000)));
  const payloadObj = {
    iss: 'bauchasir-proof',
    typ: 'esewa_proof',
    jti: crypto.randomBytes(10).toString('hex'),
    txnRef: opts.txnRef.trim().replace(/\s+/g, ' ').toUpperCase(),
    expectedAmountNpr: Math.max(1, Math.round(Number(opts.expectedAmountNpr) || 0)),
    merchantId: normalizeMerchantId(opts.merchantId || ''),
    iat: now,
    nbf: now,
    exp: now + boundedTtl,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', opts.secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyProofToken(
  token: unknown,
  expected: {
    txnRef: string;
    expectedAmountNpr: number;
    merchantId?: string;
    secret: string;
    nowMs?: number;
  }
): boolean {
  if (typeof token !== 'string' || !expected.secret) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', expected.secret)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      iss?: unknown;
      typ?: unknown;
      jti?: unknown;
      txnRef?: unknown;
      expectedAmountNpr?: unknown;
      merchantId?: unknown;
      iat?: unknown;
      nbf?: unknown;
      exp?: unknown;
    };
    const now = expected.nowMs ?? Date.now();
    if (
      parsed.iss !== 'bauchasir-proof' ||
      parsed.typ !== 'esewa_proof' ||
      typeof parsed.jti !== 'string' ||
      parsed.jti.length < 8 ||
      typeof parsed.iat !== 'number' ||
      !Number.isFinite(parsed.iat) ||
      typeof parsed.nbf !== 'number' ||
      !Number.isFinite(parsed.nbf) ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp)
    ) {
      return false;
    }
    if (parsed.exp <= parsed.iat || parsed.exp - parsed.iat > 60 * 60_000 + 1000) {
      return false;
    }
    if (now < parsed.nbf - 5000 || now > parsed.exp) return false;

    const cleanExpectedRef = expected.txnRef.trim().replace(/\s+/g, ' ').toUpperCase();
    const cleanTokenRef =
      typeof parsed.txnRef === 'string'
        ? parsed.txnRef.trim().replace(/\s+/g, ' ').toUpperCase()
        : '';
    if (!cleanExpectedRef || cleanTokenRef !== cleanExpectedRef) return false;

    const tokenAmt = Number(parsed.expectedAmountNpr);
    const reqAmt = Math.round(Number(expected.expectedAmountNpr));
    if (!Number.isFinite(tokenAmt) || Math.abs(tokenAmt - reqAmt) > 2) {
      return false;
    }

    const reqMerchant = normalizeMerchantId(expected.merchantId || '');
    const tokenMerchant = normalizeMerchantId(
      typeof parsed.merchantId === 'string' ? parsed.merchantId : ''
    );
    if (reqMerchant && tokenMerchant && reqMerchant !== tokenMerchant) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function popVaultPins(
  pinsByKey: Record<string, string[]>,
  key: string,
  quantity: number
): { popped: string[]; remaining: string[] } | null {
  const safeQty = Math.max(1, Math.min(20, Math.round(quantity)));
  const pool = pinsByKey[key];
  if (!Array.isArray(pool) || pool.length < safeQty) {
    return null;
  }
  return {
    popped: pool.slice(0, safeQty),
    remaining: pool.slice(safeQty),
  };
}

export function restoreVaultPins(
  pinsByKey: Record<string, string[]>,
  key: string,
  pinsToRestore: string[]
): string[] {
  if (!isValidPackageStockKey(key)) return [];
  const existing = Array.isArray(pinsByKey[key]) ? pinsByKey[key] : [];
  const existingSet = new Set(existing);
  const restored: string[] = [];
  for (const pin of pinsToRestore) {
    const clean = typeof pin === 'string' ? pin.trim() : '';
    if (clean.length >= 4 && clean.length <= 140 && !existingSet.has(clean)) {
      restored.push(clean);
      existingSet.add(clean);
    }
  }
  const merged = [...restored, ...existing].slice(0, 500);
  if (merged.length > 0) {
    pinsByKey[key] = merged;
  } else {
    delete pinsByKey[key];
  }
  return restored;
}

export function buildAutoDeliveryMap(
  pinsByKey: Record<string, string[]>,
  supplierWebhook: { enabled: boolean; url: string; skuByKey: Record<string, string> }
): AutoDeliveryAvailabilityMap {
  const out: AutoDeliveryAvailabilityMap = {};

  for (const [key, list] of Object.entries(pinsByKey)) {
    if (!isValidPackageStockKey(key) || !Array.isArray(list) || list.length === 0) continue;
    out[key] = {
      mode: 'vault',
      stockCount: list.length,
    };
  }

  if (supplierWebhook.enabled && supplierWebhook.url) {
    for (const [key, sku] of Object.entries(supplierWebhook.skuByKey || {})) {
      if (!isValidPackageStockKey(key) || !sku.trim()) continue;
      if (!out[key]) {
        out[key] = { mode: 'webhook' };
      }
    }
  }

  return out;
}
