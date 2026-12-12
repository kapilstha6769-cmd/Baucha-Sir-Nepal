import assert from 'node:assert/strict';
import test from 'node:test';
import { signAdminToken, verifyAdminToken } from './adminAuth.ts';
import { signVerifiedProofToken, verifyProofToken } from './autoFulfillment.ts';
import {
  appendAuditLog,
  beginInventoryTransaction,
  commitInventoryTransaction,
  hashIdempotentRequest,
  lookupIdempotencyRecord,
  normalizeIdempotencyKey,
  parseInboundWebhookEvent,
  reserveInventoryPinsInTx,
  restoreOrderPinsToVault,
  rollbackInventoryTransaction,
  signWebhookPayload,
  storeIdempotencyRecord,
  verifyWebhookRequestSignature,
} from './paymentLedger.ts';

const SECRET = 'test-hmac-secret-at-least-32-chars-long-999';

test('admin session token verifies valid claims and rejects tampered or malformed tokens', () => {
  const token = signAdminToken(SECRET, 60_000);
  const payload = verifyAdminToken(token, SECRET);
  assert.ok(payload);
  assert.equal(payload.role, 'owner_admin');
  assert.equal(payload.iss, 'bauchasir-auth');
  assert.equal(payload.typ, 'admin_session');
  assert.equal(verifyAdminToken(signAdminToken(SECRET, -500), SECRET), null);
  assert.equal(verifyAdminToken(signAdminToken(SECRET, 60_000, Date.now() - 120_000), SECRET), null);

  // Tamper signature
  const [body, sig] = token.split('.');
  const badSig = `${sig.slice(0, -1)}${sig.endsWith('a') ? 'b' : 'a'}`;
  assert.equal(verifyAdminToken(`${body}.${badSig}`, SECRET), null);
  assert.equal(verifyAdminToken(token, 'wrong-secret'), null);

  // Crafted token with wrong iss/typ
  const forgedBody = Buffer.from(
    JSON.stringify({
      role: 'owner',
      iss: 'other-issuer',
      typ: 'admin_session',
      iat: Date.now(),
      nbf: Date.now(),
      exp: Date.now() + 60_000,
    }),
    'utf8'
  ).toString('base64url');
  assert.equal(verifyAdminToken(`${forgedBody}.${sig}`, SECRET), null);
});

test('proof token enforces issuer, type, amount, ref, and secret', () => {
  const token = signVerifiedProofToken({
    txnRef: '0ABC1234',
    expectedAmountNpr: 150,
    merchantId: '9800000001',
    secret: SECRET,
  });
  assert.equal(
    verifyProofToken(token, {
      txnRef: '0ABC1234',
      expectedAmountNpr: 150,
      merchantId: '9800000001',
      secret: SECRET,
    }),
    true
  );
  assert.equal(
    verifyProofToken(token, {
      txnRef: '0ABC1234',
      expectedAmountNpr: 999,
      merchantId: '9800000001',
      secret: SECRET,
    }),
    false
  );
  assert.equal(
    verifyProofToken(token, {
      txnRef: '0ABC1234',
      expectedAmountNpr: 150,
      merchantId: '9800000001',
      secret: 'different-secret',
    }),
    false
  );
});

test('idempotency ledger replays matching requests, rejects mismatched payloads, and expires stale entries', () => {
  assert.equal(normalizeIdempotencyKey('bad key!'), null);
  const key = normalizeIdempotencyKey('chk-ref001-abcdef12');
  assert.equal(key, 'chk-ref001-abcdef12');

  const h1 = hashIdempotentRequest('checkout', { a: 1, b: 'two' });
  const h1DiffKeyOrder = hashIdempotentRequest('checkout', { b: 'two', a: 1 });
  assert.equal(h1, h1DiffKeyOrder);

  const h2 = hashIdempotentRequest('checkout', { a: 2, b: 'two' });
  const now = 1_700_000_000_000;
  let records = storeIdempotencyRecord([], {
    key: key!,
    scope: 'checkout',
    requestHash: h1,
    statusCode: 200,
    responseBody: { ok: true, id: 'ord-1' },
    ttlMs: 120_000,
    nowMs: now,
  });

  const replay = lookupIdempotencyRecord(records, 'checkout', key!, h1, now + 1_000);
  assert.equal(replay.status, 'replay');
  if (replay.status === 'replay') {
    assert.deepEqual(replay.record.responseBody, { ok: true, id: 'ord-1' });
  }

  const conflict = lookupIdempotencyRecord(records, 'checkout', key!, h2, now + 1_000);
  assert.equal(conflict.status, 'conflict');

  const expired = lookupIdempotencyRecord(records, 'checkout', key!, h1, now + 200_000);
  assert.equal(expired.status, 'miss');
});

test('inventory transaction reserves codes atomically and rolls back exact order on failure', () => {
  const pinsByKey: Record<string, string[]> = {
    'free-fire:ff-115': ['PIN-0001', 'PIN-0002', 'PIN-0003'],
  };
  const usedRefs = new Set<string>(['EXISTING1']);

  const tx = beginInventoryTransaction(pinsByKey, usedRefs, 'NEWREF99');
  assert.equal(usedRefs.has('NEWREF99'), true);

  const popped = reserveInventoryPinsInTx(tx, pinsByKey, 'free-fire:ff-115', 2);
  assert.deepEqual(popped, ['PIN-0001', 'PIN-0002']);
  assert.deepEqual(pinsByKey['free-fire:ff-115'], ['PIN-0003']);

  const rolled = rollbackInventoryTransaction(tx, pinsByKey, usedRefs);
  assert.deepEqual(rolled.restoredKeys, ['free-fire:ff-115']);
  assert.equal(rolled.releasedRef, 'NEWREF99');
  assert.deepEqual(pinsByKey['free-fire:ff-115'], ['PIN-0001', 'PIN-0002', 'PIN-0003']);
  assert.equal(usedRefs.has('NEWREF99'), false);

  // Commit flow & refund restoration
  const tx2 = beginInventoryTransaction(pinsByKey, usedRefs, 'COMMITREF1');
  const popped2 = reserveInventoryPinsInTx(tx2, pinsByKey, 'free-fire:ff-115', 2);
  assert.deepEqual(popped2, ['PIN-0001', 'PIN-0002']);
  commitInventoryTransaction(tx2);
  assert.deepEqual(pinsByKey['free-fire:ff-115'], ['PIN-0003']);

  const restored = restoreOrderPinsToVault(
    pinsByKey,
    'free-fire:ff-115',
    popped2!.join(' | ')
  );
  assert.deepEqual(restored, ['PIN-0001', 'PIN-0002']);
  assert.deepEqual(pinsByKey['free-fire:ff-115'], ['PIN-0001', 'PIN-0002', 'PIN-0003']);
});

test('signed webhook verification validates HMAC-SHA256, rejects expired/tampered payloads, and parses events', () => {
  const payloadObj = {
    eventId: 'evt-test-001',
    eventType: 'payment.completed',
    orderNumber: 'BS-1001',
    pin: 'FF-DIAMOND-CODE-99',
  };
  const rawBody = JSON.stringify(payloadObj);
  const nowSec = 1_750_000_000;
  const sig = signWebhookPayload({
    secret: SECRET,
    payloadJson: rawBody,
    timestampSec: nowSec,
  });

  const validCheck = verifyWebhookRequestSignature({
    secret: SECRET,
    rawBody,
    signatureHeader: sig.signature,
    timestampHeader: sig.timestamp,
    nowSec: nowSec + 30,
  });
  assert.equal(validCheck.valid, true);

  const tamperedCheck = verifyWebhookRequestSignature({
    secret: SECRET,
    rawBody: rawBody.replace('BS-1001', 'BS-9999'),
    signatureHeader: sig.signature,
    timestampHeader: sig.timestamp,
    nowSec: nowSec + 30,
  });
  assert.equal(tamperedCheck.valid, false);

  const expiredCheck = verifyWebhookRequestSignature({
    secret: SECRET,
    rawBody,
    signatureHeader: sig.signature,
    timestampHeader: sig.timestamp,
    nowSec: nowSec + 900,
  });
  assert.equal(expiredCheck.valid, false);

  const parsed = parseInboundWebhookEvent(payloadObj);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.event.eventType, 'payment.completed');
    assert.equal(parsed.event.orderNumber, 'BS-1001');
  }

  const logs = appendAuditLog([], {
    category: 'webhook',
    action: 'webhook_inbound',
    status: 'ok',
    actor: 'test',
    message: 'Verified webhook.',
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].category, 'webhook');
});
