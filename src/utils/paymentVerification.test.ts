import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatVerifiedOrderNote,
  parseImageDataUrl,
  validatePaymentProofPayload,
} from './paymentVerification.ts';

test('parseImageDataUrl accepts valid PNG/JPEG/WebP data URLs and rejects invalid ones', () => {
  const valid = parseImageDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB');
  assert.ok(valid);
  assert.equal(valid.mimeType, 'image/png');
  assert.equal(valid.base64, 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB');

  assert.equal(parseImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(parseImageDataUrl('https://example.com/qr.png'), null);
  assert.equal(parseImageDataUrl('javascript:alert(1)'), null);
});

test('validatePaymentProofPayload enforces required fields and allows screenshot or txn ref', () => {
  const withRef = validatePaymentProofPayload({
    methodName: 'eSewa Wallet',
    expectedCurrency: 'npr',
    expectedAmountDisplay: 'Rs. 674',
    referenceText: 'ESW-99284712',
  });
  assert.equal(withRef.ok, true);
  if (withRef.ok) {
    assert.equal(withRef.data.expectedCurrency, 'NPR');
    assert.equal(withRef.data.referenceText, 'ESW-99284712');
    assert.equal(withRef.data.imageBase64, null);
  }

  const missingBoth = validatePaymentProofPayload({
    methodName: 'eSewa Wallet',
    expectedCurrency: 'NPR',
    expectedAmountDisplay: 'Rs. 674',
    referenceText: 'a',
  });
  assert.equal(missingBoth.ok, false);

  const badMime = validatePaymentProofPayload({
    methodName: 'eSewa',
    expectedCurrency: 'NPR',
    expectedAmountDisplay: 'Rs. 225',
    imageDataUrl: 'data:text/html;base64,PGgxPkZha2U8L2gxPg==',
  });
  assert.equal(badMime.ok, false);
});

test('formatVerifiedOrderNote produces firestore-safe fulfillmentNote <= 160 chars', () => {
  const note = formatVerifiedOrderNote({
    verified: true,
    confidence: 96,
    detectedProvider: 'eSewa',
    extractedAmount: 'Rs. 674',
    extractedTxnId: 'ESW123456',
    summary: 'Exact NPR transfer confirmed against merchant QR instructions '.repeat(4),
  });
  assert.equal(note.startsWith('eSewa Payment Verified · Ref:ESW123456 · Amt:Rs. 674'), true);
  assert.equal(note.length <= 160, true);
});
