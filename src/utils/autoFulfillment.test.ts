import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoDeliveryMap,
  maskCodePreview,
  parseStockCodesInput,
  popVaultPins,
  signVerifiedProofToken,
  validateWebhookUrlStrict,
  verifyProofToken,
} from './autoFulfillment.ts';

test('parseStockCodesInput deduplicates codes, trims blanks, and rejects too-short junk', () => {
  const parsed = parseStockCodesInput(`
    UPNP-1111-AAAA
    abc
    UPNP-2222-BBBB
    UPNP-1111-AAAA

    FF100-9999-ZZZZ
  `);
  assert.deepEqual(parsed, ['UPNP-1111-AAAA', 'UPNP-2222-BBBB', 'FF100-9999-ZZZZ']);
  assert.equal(maskCodePreview('UPNP-1111-AAAA'), 'UPN****AAA');
});

test('popVaultPins pops requested quantity only when enough stock exists', () => {
  const vault = {
    'free-fire:ff-100': ['CODE-1', 'CODE-2', 'CODE-3'],
  };
  const popped = popVaultPins(vault, 'free-fire:ff-100', 2);
  assert.ok(popped);
  assert.deepEqual(popped.popped, ['CODE-1', 'CODE-2']);
  assert.deepEqual(popped.remaining, ['CODE-3']);

  const insufficient = popVaultPins(vault, 'free-fire:ff-100', 5);
  assert.equal(insufficient, null);
  assert.equal(popVaultPins(vault, 'pubg-mobile:missing', 1), null);
});

test('validateWebhookUrlStrict enforces HTTPS and blocks SSRF local/private targets', () => {
  assert.equal(validateWebhookUrlStrict('https://api.example-reseller.com/topup').valid, true);
  assert.equal(validateWebhookUrlStrict('http://api.example-reseller.com/topup').valid, false);
  assert.equal(validateWebhookUrlStrict('https://localhost:8443/hook').valid, false);
  assert.equal(validateWebhookUrlStrict('https://127.0.0.1/hook').valid, false);
  assert.equal(validateWebhookUrlStrict('https://169.254.169.254/latest').valid, false);
  assert.equal(validateWebhookUrlStrict('https://192.168.1.50/hook').valid, false);
  assert.equal(validateWebhookUrlStrict('https://10.0.0.5/hook').valid, false);
  assert.equal(validateWebhookUrlStrict('https://user:pass@api.example.com/hook').valid, false);
});

test('signVerifiedProofToken & verifyProofToken bind txnRef, NPR amount, merchantId, and expiration strictly', () => {
  const secret = 'test-hmac-secret-1234567890';
  const now = 1_750_000_000_000;
  const token = signVerifiedProofToken({
    txnRef: 'ESW998120',
    expectedAmountNpr: 135,
    merchantId: '9801124700',
    secret,
    ttlMs: 60_000,
    nowMs: now,
  });

  assert.equal(
    verifyProofToken(token, {
      txnRef: 'esw998120',
      expectedAmountNpr: 135,
      merchantId: '9801124700',
      secret,
      nowMs: now + 10_000,
    }),
    true
  );

  // Tampered or wrong amount / wrong txnRef / expired / wrong merchant
  assert.equal(
    verifyProofToken(token, {
      txnRef: 'ESW998120',
      expectedAmountNpr: 1350,
      merchantId: '9801124700',
      secret,
      nowMs: now + 10_000,
    }),
    false
  );
  assert.equal(
    verifyProofToken(token, {
      txnRef: 'OTHERREF1',
      expectedAmountNpr: 135,
      merchantId: '9801124700',
      secret,
      nowMs: now + 10_000,
    }),
    false
  );
  assert.equal(
    verifyProofToken(token, {
      txnRef: 'ESW998120',
      expectedAmountNpr: 135,
      merchantId: '9801124700',
      secret,
      nowMs: now + 120_000,
    }),
    false
  );
  assert.equal(
    verifyProofToken(token, {
      txnRef: 'ESW998120',
      expectedAmountNpr: 135,
      merchantId: '9811111111',
      secret,
      nowMs: now + 10_000,
    }),
    false
  );
  assert.equal(
    verifyProofToken(`${token}tamper`, {
      txnRef: 'ESW998120',
      expectedAmountNpr: 135,
      merchantId: '9801124700',
      secret,
      nowMs: now + 10_000,
    }),
    false
  );
});

test('buildAutoDeliveryMap exposes non-secret vault counts and webhook SKU readiness only', () => {
  const map = buildAutoDeliveryMap(
    {
      'unipin-vouchers:up-120': ['PIN-1', 'PIN-2'],
      'free-fire:ff-100': [],
    },
    {
      enabled: true,
      url: 'https://reseller.example.com/dispatch',
      skuByKey: {
        'free-fire:ff-100': 'FF100',
        'pubg-mobile:pubg-60': '',
      },
    }
  );
  assert.deepEqual(map, {
    'unipin-vouchers:up-120': { mode: 'vault', stockCount: 2 },
    'free-fire:ff-100': { mode: 'webhook' },
  });
});
