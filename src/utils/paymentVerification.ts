import {
  normalizeMerchantId,
  normalizeNepalPhone,
  validatePaidAmountNpr,
  validatePaymentDate,
} from './qrGenerator.ts';

export interface PaymentProofPayload {
  methodName?: unknown;
  expectedCurrency?: unknown;
  expectedAmountDisplay?: unknown;
  expectedAmountNpr?: unknown;
  referenceText?: unknown;
  submittedPhone?: unknown;
  submittedDate?: unknown;
  merchantId?: unknown;
  merchantName?: unknown;
  imageDataUrl?: unknown;
}

export interface ParsedPaymentProofRequest {
  methodName: string;
  expectedCurrency: string;
  expectedAmountDisplay: string;
  expectedAmountNpr: number | null;
  referenceText: string;
  submittedPhone: string;
  submittedDate: string;
  merchantId: string;
  merchantName: string;
  imageMimeType: 'image/png' | 'image/jpeg' | 'image/webp' | null;
  imageBase64: string | null;
}

export type ReceiptVerdict = 'real' | 'suspicious' | 'fake';

export interface PaymentVerificationResult {
  verified: boolean;
  verdict: ReceiptVerdict;
  confidence: number;
  detectedProvider: string;
  extractedAmount: string;
  extractedTxnId: string;
  extractedDate: string;
  extractedReceiverId: string;
  extractedSenderPhone: string;
  numbersMatched: boolean;
  qrMerchantMatched: boolean;
  dateValid: boolean;
  tamperSignals: string[];
  summary: string;
  proofToken?: string;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
// ~4 MB base64 payload limit
const MAX_BASE64_LENGTH = 5_600_000;

export function parseImageDataUrl(raw: unknown): {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64: string;
} | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!match) return null;
  const mimeLower = match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeLower)) return null;
  const base64 = match[2];
  if (!base64 || base64.length > MAX_BASE64_LENGTH) return null;
  return {
    mimeType: mimeLower as 'image/png' | 'image/jpeg' | 'image/webp',
    base64,
  };
}

export function validatePaymentProofPayload(
  body: unknown
): { ok: true; data: ParsedPaymentProofRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const payload = body as PaymentProofPayload;
  const methodName = typeof payload.methodName === 'string' ? payload.methodName.trim() : '';
  const expectedCurrency =
    typeof payload.expectedCurrency === 'string' ? payload.expectedCurrency.trim().toUpperCase() : '';
  const expectedAmountDisplay =
    typeof payload.expectedAmountDisplay === 'string' ? payload.expectedAmountDisplay.trim() : '';
  const expectedAmountNprRaw = Number(payload.expectedAmountNpr);
  const expectedAmountNpr =
    Number.isFinite(expectedAmountNprRaw) && expectedAmountNprRaw > 0
      ? Math.round(expectedAmountNprRaw)
      : null;
  const referenceText =
    typeof payload.referenceText === 'string' ? payload.referenceText.trim().slice(0, 200) : '';
  const submittedPhone =
    typeof payload.submittedPhone === 'string'
      ? normalizeNepalPhone(payload.submittedPhone)
      : '';
  const submittedDate =
    typeof payload.submittedDate === 'string' ? payload.submittedDate.trim().slice(0, 10) : '';
  const merchantId =
    typeof payload.merchantId === 'string' ? normalizeMerchantId(payload.merchantId) : '';
  const merchantName =
    typeof payload.merchantName === 'string' ? payload.merchantName.trim().slice(0, 60) : '';

  if (methodName.length < 2 || methodName.length > 60) {
    return { ok: false, error: 'Invalid payment method name.' };
  }
  if (expectedCurrency.length < 3 || expectedCurrency.length > 8) {
    return { ok: false, error: 'Invalid expected currency code.' };
  }
  if (expectedAmountDisplay.length < 1 || expectedAmountDisplay.length > 32) {
    return { ok: false, error: 'Invalid expected order total.' };
  }

  let parsedImage: ReturnType<typeof parseImageDataUrl> = null;
  if (payload.imageDataUrl !== undefined && payload.imageDataUrl !== null && payload.imageDataUrl !== '') {
    parsedImage = parseImageDataUrl(payload.imageDataUrl);
    if (!parsedImage) {
      return {
        ok: false,
        error: 'Payment proof image must be PNG, JPEG, or WebP under 4 MB.',
      };
    }
  }

  if (!parsedImage && referenceText.length < 3) {
    return {
      ok: false,
      error: 'Upload a payment receipt screenshot (PNG/JPEG/WebP) for strict verification.',
    };
  }

  return {
    ok: true,
    data: {
      methodName,
      expectedCurrency,
      expectedAmountDisplay,
      expectedAmountNpr,
      referenceText,
      submittedPhone,
      submittedDate,
      merchantId,
      merchantName,
      imageMimeType: parsedImage?.mimeType ?? null,
      imageBase64: parsedImage?.base64 ?? null,
    },
  };
}

function parseNumericAmount(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '');
  const match = /\d+(?:\.\d+)?/.exec(cleaned);
  if (!match) return null;
  const val = Number(match[0]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function normalizeTxnComparable(raw: string): string {
  return raw.trim().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export interface ReceiptAuditContext {
  expectedTxnRef?: string;
  expectedAmountNpr?: number | null;
  submittedPhone?: string;
  submittedDate?: string;
  merchantId?: string;
  merchantName?: string;
  now?: Date;
}

/**
 * Deterministic cross-check applied after Vision/OCR extraction so spoofed/mismatched
 * transaction numbers, wrong dates, or payments to a different QR/receiver are caught.
 */
export function evaluateReceiptAudit(
  raw: Partial<PaymentVerificationResult>,
  ctx: ReceiptAuditContext
): PaymentVerificationResult {
  const now = ctx.now ?? new Date();
  const tamperSignals: string[] = Array.isArray(raw.tamperSignals)
    ? raw.tamperSignals
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 80))
        .slice(0, 6)
    : [];

  const detectedProvider =
    typeof raw.detectedProvider === 'string' && raw.detectedProvider.trim()
      ? raw.detectedProvider.trim().slice(0, 60)
      : 'Unknown';
  const extractedAmount =
    typeof raw.extractedAmount === 'string' && raw.extractedAmount.trim()
      ? raw.extractedAmount.trim().slice(0, 40)
      : 'Unknown';
  const extractedTxnId =
    typeof raw.extractedTxnId === 'string' ? raw.extractedTxnId.trim().slice(0, 60) : '';
  const extractedDate =
    typeof raw.extractedDate === 'string' ? raw.extractedDate.trim().slice(0, 32) : '';
  const extractedReceiverId =
    typeof raw.extractedReceiverId === 'string'
      ? raw.extractedReceiverId.trim().slice(0, 64)
      : '';
  const extractedSenderPhone =
    typeof raw.extractedSenderPhone === 'string'
      ? raw.extractedSenderPhone.trim().slice(0, 32)
      : '';

  let verdict: ReceiptVerdict =
    raw.verdict === 'real' || raw.verdict === 'suspicious' || raw.verdict === 'fake'
      ? raw.verdict
      : raw.verified
        ? 'real'
        : 'suspicious';

  let numbersMatched = raw.numbersMatched !== false;
  let qrMerchantMatched = raw.qrMerchantMatched !== false;
  let dateValid = raw.dateValid !== false;

  // 1. Cross-check Transaction Code
  const expectedRefNorm = normalizeTxnComparable(ctx.expectedTxnRef || '');
  const extractedRefNorm = normalizeTxnComparable(extractedTxnId);
  if (expectedRefNorm && extractedRefNorm) {
    if (
      extractedRefNorm !== expectedRefNorm &&
      !extractedRefNorm.includes(expectedRefNorm) &&
      !expectedRefNorm.includes(extractedRefNorm)
    ) {
      numbersMatched = false;
      verdict = 'fake';
      tamperSignals.push(`Txn code mismatch (receipt shows ${extractedTxnId})`);
    }
  } else if (!extractedRefNorm) {
    numbersMatched = false;
    if (verdict === 'real') verdict = 'suspicious';
    tamperSignals.push('Transaction code not clearly visible on receipt');
  }

  // 2. Cross-check NPR Amount
  const parsedReceiptAmt = parseNumericAmount(extractedAmount);
  if (ctx.expectedAmountNpr && ctx.expectedAmountNpr > 0) {
    if (parsedReceiptAmt === null) {
      numbersMatched = false;
      if (verdict === 'real') verdict = 'suspicious';
      tamperSignals.push('Paid NPR amount could not be read from screenshot');
    } else {
      const amtCheck = validatePaidAmountNpr(parsedReceiptAmt, ctx.expectedAmountNpr);
      if (!amtCheck.valid) {
        numbersMatched = false;
        verdict = 'fake';
        tamperSignals.push(
          `Amount mismatch (receipt Rs. ${Math.round(parsedReceiptAmt)} vs required Rs. ${Math.round(ctx.expectedAmountNpr)})`
        );
      }
    }
  }

  // 3. Cross-check Payer Phone (if both provided)
  if (ctx.submittedPhone && extractedSenderPhone) {
    const subDigits = normalizeNepalPhone(ctx.submittedPhone);
    const extDigits = normalizeNepalPhone(extractedSenderPhone);
    if (subDigits.length >= 6 && extDigits.length >= 6 && subDigits.slice(-6) !== extDigits.slice(-6)) {
      numbersMatched = false;
      if (verdict === 'real') verdict = 'suspicious';
      tamperSignals.push('Sender phone number does not match receipt');
    }
  }

  // 4. Cross-check Date recency & match
  const isoDateMatch = /\d{4}-\d{2}-\d{2}/.exec(extractedDate);
  if (isoDateMatch) {
    const recency = validatePaymentDate(isoDateMatch[0], now);
    if (!recency.valid) {
      dateValid = false;
      verdict = 'fake';
      tamperSignals.push(`Receipt date invalid/old (${isoDateMatch[0]})`);
    } else if (ctx.submittedDate && ctx.submittedDate !== isoDateMatch[0]) {
      dateValid = false;
      if (verdict === 'real') verdict = 'suspicious';
      tamperSignals.push(`Date mismatch (${ctx.submittedDate} vs ${isoDateMatch[0]})`);
    }
  } else if (ctx.submittedDate) {
    const subRecency = validatePaymentDate(ctx.submittedDate, now);
    if (!subRecency.valid) {
      dateValid = false;
      verdict = 'fake';
      tamperSignals.push('Submitted payment date is stale or invalid');
    } else if (!extractedDate) {
      dateValid = false;
      if (verdict === 'real') verdict = 'suspicious';
      tamperSignals.push('Payment date not readable on screenshot');
    }
  }

  // 5. Cross-check Receiver / Merchant QR match
  const ownerIdNorm = normalizeNepalPhone(ctx.merchantId || '') || normalizeMerchantId(ctx.merchantId || '');
  const ownerNameNorm = (ctx.merchantName || '').trim().toLowerCase();
  const recvNorm = extractedReceiverId.trim().toLowerCase();
  const recvDigits = normalizeNepalPhone(extractedReceiverId);
  if (ownerIdNorm || ownerNameNorm) {
    if (!recvNorm && !recvDigits) {
      qrMerchantMatched = false;
      if (verdict === 'real') verdict = 'suspicious';
      tamperSignals.push('Receiver eSewa ID/name not readable on receipt');
    } else {
      const idMatches =
        Boolean(ownerIdNorm) &&
        ((recvDigits && ownerIdNorm.slice(-6) === recvDigits.slice(-6)) ||
          recvNorm.includes(ownerIdNorm.toLowerCase()));
      const nameMatches =
        Boolean(ownerNameNorm) &&
        (recvNorm.includes(ownerNameNorm) || ownerNameNorm.includes(recvNorm));
      if (!idMatches && !nameMatches) {
        qrMerchantMatched = false;
        verdict = 'fake';
        tamperSignals.push(`Paid to wrong receiver (${extractedReceiverId})`);
      }
    }
  }

  const providerOk =
    /esewa/i.test(detectedProvider) || Boolean(raw.verified && verdict === 'real');
  if (!providerOk && detectedProvider !== 'Unknown') {
    verdict = 'fake';
    tamperSignals.push(`Non-eSewa provider detected (${detectedProvider})`);
  }

  if (raw.verdict === 'fake' || tamperSignals.length >= 2) {
    verdict = 'fake';
  }

  const verified =
    Boolean(raw.verified) &&
    verdict === 'real' &&
    numbersMatched &&
    qrMerchantMatched &&
    dateValid &&
    providerOk;

  const baseConfidence = Math.max(0, Math.min(100, Math.round(Number(raw.confidence) || 0)));
  const confidence =
    verdict === 'fake' ? Math.min(baseConfidence, 25) : verified ? baseConfidence : Math.min(baseConfidence, 65);

  const summary =
    tamperSignals.length > 0
      ? tamperSignals[0].slice(0, 120)
      : typeof raw.summary === 'string' && raw.summary.trim()
        ? raw.summary.trim().slice(0, 120)
        : verified
          ? 'Numbers, QR receiver & date matched.'
          : 'Needs owner manual check.';

  return {
    verified,
    verdict,
    confidence,
    detectedProvider,
    extractedAmount,
    extractedTxnId,
    extractedDate,
    extractedReceiverId,
    extractedSenderPhone,
    numbersMatched,
    qrMerchantMatched,
    dateValid,
    tamperSignals: Array.from(new Set(tamperSignals)),
    summary,
  };
}

export function formatVerifiedOrderNote(
  result: Partial<PaymentVerificationResult>,
  fallbackRef: string = '',
  payerPhone: string = '',
  paymentDate: string = ''
): string {
  const txn = (result.extractedTxnId || fallbackRef).trim().replace(/\s+/g, ' ');
  const prefix =
    result.verdict === 'fake'
      ? 'FLAGGED FAKE'
      : result.verified
        ? 'eSewa Payment Verified'
        : 'eSewa Proof Submitted';
  const parts = [prefix];
  if (txn) parts.push(`Ref:${txn}`);
  if (payerPhone) parts.push(`Ph:${normalizeNepalPhone(payerPhone)}`);
  if (paymentDate) parts.push(`Dt:${paymentDate.trim()}`);
  if (result.extractedAmount && result.extractedAmount !== 'Unknown') {
    parts.push(`Amt:${result.extractedAmount}`);
  } else if (result.summary) {
    parts.push(result.summary.trim());
  }
  return parts.join(' · ').slice(0, 160);
}

export function formatCompactProofSummary(opts: {
  esewaRef: string;
  payerPhone: string;
  paymentDate: string;
  paidAmountNpr: number;
  verdict?: ReceiptVerdict;
  screenshotAttached: boolean;
  summary?: string;
}): string {
  const parts = [
    `Ref:${opts.esewaRef}`,
    `Ph:${opts.payerPhone}`,
    `Dt:${opts.paymentDate}`,
    `Rs.${Math.round(opts.paidAmountNpr)}`,
    opts.screenshotAttached ? 'Shot:Yes' : 'Shot:No',
  ];
  if (opts.verdict) {
    parts.push(`Check:${opts.verdict.toUpperCase()}`);
  }
  if (opts.summary) {
    parts.push(opts.summary.trim());
  }
  return parts.join(' · ').slice(0, 200);
}
