import crypto from 'node:crypto';
import {
  isValidPackageStockKey,
  popVaultPins,
  restoreVaultPins,
} from './autoFulfillment.ts';

export type AuditLogCategory =
  | 'payment'
  | 'webhook'
  | 'inventory'
  | 'auth'
  | 'migration'
  | 'backup';

export type AuditLogStatus = 'ok' | 'warn' | 'error';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  category: AuditLogCategory;
  action: string;
  status: AuditLogStatus;
  actor: string;
  orderId?: string;
  paymentRef?: string;
  inventoryKey?: string;
  message: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface IdempotencyRecord {
  key: string;
  scope: string;
  requestHash: string;
  statusCode: number;
  responseBody: unknown;
  createdAt: string;
  expiresAt: number;
}

export interface ServerLedgerState {
  schemaVersion: number;
  idempotency: IdempotencyRecord[];
  auditLogs: AuditLogEntry[];
}

export type WebhookEventType =
  | 'payment.completed'
  | 'order.fulfilled'
  | 'payment.failed'
  | 'order.refunded'
  | 'inventory.restock';

export interface NormalizedWebhookEvent {
  eventId: string;
  eventType: WebhookEventType;
  orderId: string;
  orderNumber: string;
  paymentRef: string;
  amountNpr?: number;
  pin?: string;
  note?: string;
  inventoryKey?: string;
  codes?: string[];
}

const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9_.:-]{8,128}$/;
const DEFAULT_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export function normalizeIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!IDEMPOTENCY_KEY_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function canonicalStableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalStableStringify(v)).join(',')}]`;
  }
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys
    .filter((k) => rec[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalStableStringify(rec[k])}`)
    .join(',')}}`;
}

export function hashIdempotentRequest(scope: string, payload: unknown): string {
  return crypto
    .createHash('sha256')
    .update(`${scope}:${canonicalStableStringify(payload)}`)
    .digest('hex');
}

export function pruneExpiredIdempotency(
  records: IdempotencyRecord[],
  nowMs: number = Date.now(),
  maxEntries: number = 500
): IdempotencyRecord[] {
  const active = records.filter(
    (r) =>
      r &&
      typeof r.key === 'string' &&
      typeof r.scope === 'string' &&
      typeof r.requestHash === 'string' &&
      typeof r.expiresAt === 'number' &&
      r.expiresAt > nowMs
  );
  if (active.length <= maxEntries) return active;
  return active.slice(active.length - maxEntries);
}

export function lookupIdempotencyRecord(
  records: IdempotencyRecord[],
  scope: string,
  key: string,
  requestHash: string,
  nowMs: number = Date.now()
):
  | { status: 'miss' }
  | { status: 'replay'; record: IdempotencyRecord }
  | { status: 'conflict' } {
  const matched = records.find(
    (r) => r.scope === scope && r.key === key && r.expiresAt > nowMs
  );
  if (!matched) return { status: 'miss' };
  const a = Buffer.from(matched.requestHash, 'utf8');
  const b = Buffer.from(requestHash, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { status: 'conflict' };
  }
  return { status: 'replay', record: matched };
}

export function storeIdempotencyRecord(
  records: IdempotencyRecord[],
  input: {
    key: string;
    scope: string;
    requestHash: string;
    statusCode: number;
    responseBody: unknown;
    ttlMs?: number;
    nowMs?: number;
  },
  maxEntries: number = 500
): IdempotencyRecord[] {
  const now = input.nowMs ?? Date.now();
  const ttl = Math.max(60_000, input.ttlMs ?? DEFAULT_IDEMPOTENCY_TTL_MS);
  const cleaned = pruneExpiredIdempotency(
    records.filter((r) => !(r.scope === input.scope && r.key === input.key)),
    now,
    maxEntries - 1
  );
  cleaned.push({
    key: input.key,
    scope: input.scope,
    requestHash: input.requestHash,
    statusCode: input.statusCode,
    responseBody: input.responseBody,
    createdAt: new Date(now).toISOString(),
    expiresAt: now + ttl,
  });
  return cleaned;
}

export function appendAuditLog(
  logs: AuditLogEntry[],
  input: Omit<AuditLogEntry, 'id' | 'timestamp'> & { timestamp?: string },
  maxEntries: number = 400
): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: `log-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: input.timestamp || new Date().toISOString(),
    category: input.category,
    action: input.action.slice(0, 64),
    status: input.status,
    actor: input.actor.slice(0, 80),
    ...(input.orderId ? { orderId: input.orderId.slice(0, 80) } : {}),
    ...(input.paymentRef ? { paymentRef: input.paymentRef.slice(0, 64) } : {}),
    ...(input.inventoryKey ? { inventoryKey: input.inventoryKey.slice(0, 130) } : {}),
    message: input.message.slice(0, 240),
    ...(input.metadata ? { metadata: input.metadata } : {}),
  };
  return [entry, ...logs].slice(0, Math.max(10, maxEntries));
}

export interface InventoryTransaction {
  txId: string;
  originals: Map<string, string[] | undefined>;
  poppedByKey: Map<string, string[]>;
  addedRef: string | null;
  committed: boolean;
  rolledBack: boolean;
}

export function beginInventoryTransaction(
  pinsByKey: Record<string, string[]>,
  usedRefs: Set<string>,
  candidateRef?: string
): InventoryTransaction {
  const normalizedRef = candidateRef ? candidateRef.trim().toUpperCase() : '';
  let addedRef: string | null = null;
  if (normalizedRef && !usedRefs.has(normalizedRef)) {
    usedRefs.add(normalizedRef);
    addedRef = normalizedRef;
  }
  return {
    txId: `tx-${crypto.randomBytes(6).toString('hex')}`,
    originals: new Map(),
    poppedByKey: new Map(),
    addedRef,
    committed: false,
    rolledBack: false,
  };
}

export function reserveInventoryPinsInTx(
  tx: InventoryTransaction,
  pinsByKey: Record<string, string[]>,
  key: string,
  quantity: number
): string[] | null {
  if (tx.committed || tx.rolledBack || !isValidPackageStockKey(key)) return null;
  if (!tx.originals.has(key)) {
    tx.originals.set(
      key,
      Array.isArray(pinsByKey[key]) ? [...pinsByKey[key]] : undefined
    );
  }
  const popped = popVaultPins(pinsByKey, key, quantity);
  if (!popped) return null;
  if (popped.remaining.length === 0) {
    delete pinsByKey[key];
  } else {
    pinsByKey[key] = popped.remaining;
  }
  const prevPopped = tx.poppedByKey.get(key) ?? [];
  tx.poppedByKey.set(key, [...prevPopped, ...popped.popped]);
  return popped.popped;
}

export function commitInventoryTransaction(tx: InventoryTransaction): {
  committedKeys: string[];
  poppedCount: number;
} {
  if (tx.rolledBack) {
    throw new Error('Cannot commit an already rolled-back inventory transaction.');
  }
  tx.committed = true;
  let poppedCount = 0;
  for (const list of tx.poppedByKey.values()) {
    poppedCount += list.length;
  }
  return {
    committedKeys: Array.from(tx.poppedByKey.keys()),
    poppedCount,
  };
}

export function rollbackInventoryTransaction(
  tx: InventoryTransaction,
  pinsByKey: Record<string, string[]>,
  usedRefs: Set<string>
): { restoredKeys: string[]; releasedRef: string | null } {
  if (tx.committed || tx.rolledBack) {
    return { restoredKeys: [], releasedRef: null };
  }
  tx.rolledBack = true;
  const restoredKeys: string[] = [];
  for (const [key, originalList] of tx.originals.entries()) {
    if (originalList === undefined) {
      delete pinsByKey[key];
    } else {
      pinsByKey[key] = [...originalList];
    }
    restoredKeys.push(key);
  }
  let releasedRef: string | null = null;
  if (tx.addedRef) {
    usedRefs.delete(tx.addedRef);
    releasedRef = tx.addedRef;
  }
  return { restoredKeys, releasedRef };
}

export function restoreOrderPinsToVault(
  pinsByKey: Record<string, string[]>,
  key: string,
  voucherPinString: string | undefined
): string[] {
  if (!voucherPinString || !isValidPackageStockKey(key)) return [];
  const parts = voucherPinString
    .split('|')
    .map((p) => p.trim())
    .filter((p) => p.length >= 4 && p.length <= 140);
  if (parts.length === 0) return [];
  return restoreVaultPins(pinsByKey, key, parts);
}

export function signWebhookPayload(opts: {
  secret: string;
  payloadJson: string;
  timestampSec?: number;
  deliveryId?: string;
}): { timestamp: string; deliveryId: string; signature: string } {
  const ts = String(opts.timestampSec ?? Math.floor(Date.now() / 1000));
  const deliveryId = opts.deliveryId || `wh-${crypto.randomBytes(8).toString('hex')}`;
  const mac = crypto
    .createHmac('sha256', opts.secret)
    .update(`${ts}.${opts.payloadJson}`)
    .digest('hex');
  return {
    timestamp: ts,
    deliveryId,
    signature: `sha256=${mac}`,
  };
}

export function verifyWebhookRequestSignature(opts: {
  secret: string;
  rawBody: string;
  signatureHeader?: string;
  timestampHeader?: string;
  nowSec?: number;
  maxSkewSec?: number;
}): { valid: true } | { valid: false; reason: string } {
  if (!opts.secret || opts.secret.length < 16) {
    return { valid: false, reason: 'Webhook signing secret is not configured.' };
  }
  const tsRaw = (opts.timestampHeader || '').trim();
  const sigRaw = (opts.signatureHeader || '').trim();
  if (!tsRaw || !sigRaw) {
    return { valid: false, reason: 'Missing X-Baucha-Timestamp or X-Baucha-Signature header.' };
  }
  const tsNum = Number(tsRaw);
  if (!Number.isInteger(tsNum) || tsNum <= 0) {
    return { valid: false, reason: 'Invalid webhook timestamp header.' };
  }
  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const maxSkew = opts.maxSkewSec ?? 300;
  if (Math.abs(nowSec - tsNum) > maxSkew) {
    return { valid: false, reason: 'Webhook timestamp expired or outside replay window.' };
  }
  const expected = signWebhookPayload({
    secret: opts.secret,
    payloadJson: opts.rawBody,
    timestampSec: tsNum,
  }).signature;
  const providedBuf = Buffer.from(sigRaw.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: 'Invalid webhook HMAC signature.' };
  }
  return { valid: true };
}

export function parseInboundWebhookEvent(
  body: unknown
): { ok: true; event: NormalizedWebhookEvent } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Webhook JSON object required.' };
  }
  const rec = body as Record<string, unknown>;
  const rawType = typeof rec.eventType === 'string' ? rec.eventType.trim() : '';
  const allowedTypes = new Set<WebhookEventType>([
    'payment.completed',
    'order.fulfilled',
    'payment.failed',
    'order.refunded',
    'inventory.restock',
  ]);
  if (!allowedTypes.has(rawType as WebhookEventType)) {
    return { ok: false, error: 'Unsupported webhook eventType.' };
  }
  const eventType = rawType as WebhookEventType;
  const rawEventId = typeof rec.eventId === 'string' ? rec.eventId.trim() : '';
  const eventId = IDEMPOTENCY_KEY_PATTERN.test(rawEventId)
    ? rawEventId
    : `evt-${crypto.createHash('sha256').update(canonicalStableStringify(rec)).digest('hex').slice(0, 24)}`;

  const orderId = typeof rec.orderId === 'string' ? rec.orderId.trim().slice(0, 80) : '';
  const orderNumber =
    typeof rec.orderNumber === 'string' ? rec.orderNumber.trim().toUpperCase().slice(0, 32) : '';
  const paymentRef =
    typeof rec.paymentRef === 'string' ? rec.paymentRef.trim().toUpperCase().slice(0, 64) : '';
  const pin = typeof rec.pin === 'string' ? rec.pin.trim().slice(0, 240) : undefined;
  const note = typeof rec.note === 'string' ? rec.note.trim().slice(0, 160) : undefined;
  const amountNpr =
    typeof rec.amountNpr === 'number' && Number.isFinite(rec.amountNpr) && rec.amountNpr > 0
      ? Math.round(rec.amountNpr)
      : undefined;

  if (eventType === 'inventory.restock') {
    const inventoryKey = typeof rec.inventoryKey === 'string' ? rec.inventoryKey.trim() : '';
    const codes = Array.isArray(rec.codes)
      ? rec.codes
          .filter((c): c is string => typeof c === 'string' && c.trim().length >= 4 && c.trim().length <= 140)
          .map((c) => c.trim())
          .slice(0, 200)
      : [];
    if (!isValidPackageStockKey(inventoryKey) || codes.length === 0) {
      return { ok: false, error: 'inventory.restock requires valid inventoryKey and codes[].' };
    }
    return {
      ok: true,
      event: {
        eventId,
        eventType,
        orderId,
        orderNumber,
        paymentRef,
        note,
        inventoryKey,
        codes,
      },
    };
  }

  if (!orderId && !orderNumber && !paymentRef) {
    return { ok: false, error: 'Provide orderId, orderNumber, or paymentRef.' };
  }

  return {
    ok: true,
    event: {
      eventId,
      eventType,
      orderId,
      orderNumber,
      paymentRef,
      amountNpr,
      pin,
      note,
    },
  };
}
