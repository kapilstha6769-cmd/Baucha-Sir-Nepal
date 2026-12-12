import type { BannedAccount, MerchantQrConfig } from '../types/domain.ts';

export interface EsewaQrInput {
  merchantId?: string;
  merchantName?: string;
  rawQrPayload?: string;
  amountNpr?: number;
  note?: string;
}

export function normalizeMerchantId(raw: string): string {
  return raw.trim().replace(/\s+/g, '').slice(0, 64);
}

/**
 * Returns true only when the store owner has explicitly uploaded or pasted
 * their own eSewa QR image. Auto-generated QRs are intentionally disabled.
 */
export function isMerchantQrConfigured(
  qr?: Partial<Pick<MerchantQrConfig, 'qrImageUrl'>> | null
): boolean {
  if (!qr) return false;
  const img = (qr.qrImageUrl || '').trim();
  return img.length > 0;
}

/**
 * Builds a deterministic, scannable payload string from ONLY owner-provided QR data.
 * Never invents or falls back to a random/hardcoded eSewa merchant ID.
 */
export function buildEsewaQrPayload(input: EsewaQrInput): string {
  const customRaw = (input.rawQrPayload || '').trim().slice(0, 600);
  if (customRaw.length >= 6) {
    return customRaw;
  }

  const merchantId = normalizeMerchantId(input.merchantId || '');
  if (!merchantId) {
    return '';
  }

  const merchantName = (input.merchantName || '').trim().slice(0, 60) || 'Store Owner';
  const payloadObj: Record<string, string | number> = {
    eSewa_id: merchantId,
    name: merchantName,
  };
  if (typeof input.amountNpr === 'number' && Number.isFinite(input.amountNpr) && input.amountNpr > 0) {
    payloadObj.amount = Math.round(input.amountNpr);
  }
  if (input.note && input.note.trim()) {
    payloadObj.note = input.note.trim().slice(0, 48);
  }
  return JSON.stringify(payloadObj);
}

const FAKE_TXN_PATTERNS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '000000',
  '111111',
  '999999',
  'abcdef',
  'asdfgh',
  'qwerty',
  'testing',
  'test123',
  'fake123',
  'sample',
  'esewa123',
]);

export function validateEsewaRef(rawRef: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = rawRef.trim().replace(/\s+/g, '').toUpperCase().slice(0, 64);
  if (normalized.length < 6) {
    return {
      valid: false,
      normalized,
      error: 'Enter your real eSewa Transaction Code (at least 6 characters).',
    };
  }
  if (!/^[A-Z0-9_-]{6,64}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'eSewa Transaction Code can only contain letters, numbers, dashes, or underscores.',
    };
  }
  const lower = normalized.toLowerCase();
  if (
    FAKE_TXN_PATTERNS.has(lower) ||
    /^(.)\1+$/.test(lower) ||
    /^(test|fake|dummy|sample|none|null)/i.test(lower)
  ) {
    return {
      valid: false,
      normalized,
      error: 'Dummy or test transaction codes are rejected. Submitting fake payments triggers a permanent ban.',
    };
  }
  return { valid: true, normalized };
}

const DUMMY_PHONES = new Set([
  '9800000000',
  '9811111111',
  '9812345678',
  '9876543210',
  '9801234567',
  '9700000000',
  '9899999999',
]);

export function normalizeNepalPhone(rawPhone: string): string {
  let digits = rawPhone.replace(/\D+/g, '');
  if (digits.startsWith('977') && digits.length === 13) {
    digits = digits.slice(3);
  }
  return digits.slice(0, 15);
}

/**
 * Validates customer's Nepal eSewa wallet phone number (10 digits starting with 96, 97, or 98).
 * Blocks sequential/repeating dummy numbers.
 */
export function validateEsewaPhone(rawPhone: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeNepalPhone(rawPhone);
  if (!/^9[678]\d{8}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Enter a real 10-digit Nepal eSewa mobile number (e.g. 98XXXXXXXX).',
    };
  }
  if (DUMMY_PHONES.has(normalized) || /^9[678](\d)\1{7}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Dummy or repeating phone numbers are rejected. Use the real eSewa number you paid from.',
    };
  }
  return { valid: true, normalized };
}

/**
 * Validates payment date (YYYY-MM-DD) against current date.
 * Rejects future dates (> +1 day for UTC/NPT timezone diff) and stale dates (> 2 days old)
 * to block reused old screenshots.
 */
export function validatePaymentDate(
  rawDate: string,
  now: Date = new Date()
): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = rawDate.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if (!match) {
    return {
      valid: false,
      normalized,
      error: 'Select the exact payment date shown on your eSewa receipt (YYYY-MM-DD).',
    };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsedMs = Date.UTC(year, month - 1, day);
  const parsed = new Date(parsedMs);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return {
      valid: false,
      normalized,
      error: 'Invalid payment date.',
    };
  }

  // Convert server/now to Nepal Standard Time (+05:45) day boundary for fair day comparison
  const nptOffsetMs = (5 * 60 + 45) * 60_000;
  const nptNow = new Date(now.getTime() + nptOffsetMs);
  const todayUtcMs = Date.UTC(
    nptNow.getUTCFullYear(),
    nptNow.getUTCMonth(),
    nptNow.getUTCDate()
  );

  const diffDays = (todayUtcMs - parsedMs) / 86_400_000;
  if (diffDays < -1) {
    return {
      valid: false,
      normalized,
      error: 'Payment date cannot be in the future. Check your eSewa receipt date.',
    };
  }
  if (diffDays > 2) {
    return {
      valid: false,
      normalized,
      error: 'Old payment dates (> 2 days old) are rejected. Only recent real payments are accepted.',
    };
  }

  return { valid: true, normalized };
}

export function getTodayIsoDateNpt(now: Date = new Date()): string {
  const nptOffsetMs = (5 * 60 + 45) * 60_000;
  const nptNow = new Date(now.getTime() + nptOffsetMs);
  const y = nptNow.getUTCFullYear();
  const m = String(nptNow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nptNow.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function validatePaidAmountNpr(
  paidAmountNpr: unknown,
  expectedAmountNpr: number
): {
  valid: boolean;
  paidNpr: number;
  error?: string;
} {
  const paid = Math.round(Number(paidAmountNpr));
  const expected = Math.round(expectedAmountNpr);
  if (!Number.isFinite(paid) || paid <= 0) {
    return {
      valid: false,
      paidNpr: 0,
      error: `Enter the exact paid NPR amount (Rs. ${expected.toLocaleString()}).`,
    };
  }
  if (Math.abs(paid - expected) > 2) {
    return {
      valid: false,
      paidNpr: paid,
      error: `Paid amount (Rs. ${paid.toLocaleString()}) does not match required Rs. ${expected.toLocaleString()}. Partial or mismatched payments are rejected.`,
    };
  }
  return { valid: true, paidNpr: paid };
}

export function isAccountBanned(
  bannedList: BannedAccount[],
  uid?: string | null,
  email?: string | null
): BannedAccount | null {
  const cleanUid = (uid || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanUid && !cleanEmail) return null;

  for (const ban of bannedList) {
    if (cleanUid && ban.uid && ban.uid === cleanUid) return ban;
    if (cleanEmail && ban.email && ban.email.toLowerCase() === cleanEmail) return ban;
  }
  return null;
}

export function maskIdentifierForPublic(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '***';
  if (clean.includes('@')) {
    const [local, domain] = clean.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
}
