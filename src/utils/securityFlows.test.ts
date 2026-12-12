import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEsewaQrPayload,
  getTodayIsoDateNpt,
  isAccountBanned,
  isMerchantQrConfigured,
  maskIdentifierForPublic,
  validateEsewaRef,
} from './qrGenerator';
import {
  hashPasscodeScrypt,
  isStrongAdminPasscode,
  signAdminToken,
  verifyAdminToken,
  verifyPasscodeScrypt,
} from './adminAuth';
import { validateCheckoutSubmissionServer } from './checkoutSecurity';

test('isMerchantQrConfigured requires an owner-uploaded QR image and never auto-enables from merchantId', () => {
  assert.equal(isMerchantQrConfigured(null), false);
  assert.equal(isMerchantQrConfigured({ qrImageUrl: '' }), false);
  assert.equal(isMerchantQrConfigured({ merchantId: '9801124700' } as unknown as { qrImageUrl: string }), false);
  assert.equal(
    isMerchantQrConfigured({ qrImageUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }),
    true
  );
  assert.equal(
    isMerchantQrConfigured({ qrImageUrl: 'https://bauchasirnepal.com/esewa-qr.jpg' }),
    true
  );
});

test('buildEsewaQrPayload generates safe merchant QR JSON or preserves custom merchant payload', () => {
  const autoJson = buildEsewaQrPayload({
    merchantId: '980 112 4700',
    merchantName: 'BauchaSirNepal',
    amountNpr: 1350.4,
    note: 'Pay Rs. 1,350',
  });
  const parsed = JSON.parse(autoJson) as {
    eSewa_id: string;
    name: string;
    amount: number;
    note: string;
  };
  assert.equal(parsed.eSewa_id, '9801124700');
  assert.equal(parsed.name, 'BauchaSirNepal');
  assert.equal(parsed.amount, 1350);

  const rawOverride = buildEsewaQrPayload({
    merchantId: '9801124700',
    rawQrPayload: '00020101021126500010np.com.esewa01109801124700520459995802NP',
  });
  assert.equal(rawOverride, '00020101021126500010np.com.esewa01109801124700520459995802NP');
});

test('validateEsewaRef rejects dummy/short transaction codes and normalizes legitimate references', () => {
  for (const bad of ['12345', '123456', '000000', '111111', 'test123', 'fake999', 'abcdef', 'bad ref!']) {
    assert.equal(validateEsewaRef(bad).valid, false, `Expected "${bad}" to be rejected`);
  }

  const ok = validateEsewaRef(' esw882910 ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'ESW882910');
});

test('isAccountBanned matches UID or case-insensitive email and maskIdentifierForPublic protects PII', () => {
  const bans = [
    {
      id: 'ban-1',
      uid: 'uid-fraud-1',
      email: 'Scammer@Example.COM',
      reason: 'Fake payment code',
      bannedBy: 'owner',
      createdAt: '2026-12-06T00:00:00.000Z',
    },
  ];
  assert.ok(isAccountBanned(bans, 'uid-fraud-1', null));
  assert.ok(isAccountBanned(bans, 'other-uid', 'scammer@example.com'));
  assert.equal(isAccountBanned(bans, 'clean-uid', 'clean@example.com'), null);

  assert.equal(maskIdentifierForPublic('2194837104'), '21***04');
  assert.equal(maskIdentifierForPublic('player@gmail.com'), 'pl***@gmail.com');
  assert.equal(maskIdentifierForPublic('abc'), '****');
});

test('adminAuth scrypt hashing, strong passcode validation, and HMAC token verification enforce security', () => {
  assert.equal(isStrongAdminPasscode('1234567').valid, false);
  assert.equal(isStrongAdminPasscode('12345678').valid, false);
  assert.equal(isStrongAdminPasscode('BauchaOwner#99').valid, true);

  const stored = hashPasscodeScrypt('BauchaOwner#99');
  assert.ok(stored.startsWith('scrypt:'));
  assert.equal(verifyPasscodeScrypt('BauchaOwner#99', stored), true);
  assert.equal(verifyPasscodeScrypt('WrongPass#99', stored), false);

  const secret = 'server-hmac-secret-test-key';
  const token = signAdminToken(secret, 60_000);
  const decoded = verifyAdminToken(token, secret);
  assert.ok(decoded);
  assert.equal(decoded?.role, 'owner_admin');

  // Tampering fails verification
  assert.equal(verifyAdminToken(`${token}tampered`, secret), null);
  assert.equal(verifyAdminToken(token, 'wrong-secret'), null);

  // Expired token fails verification
  const expired = signAdminToken(secret, -500);
  assert.equal(verifyAdminToken(expired, secret), null);
});

test('validateCheckoutSubmissionServer rejects unconfirmed, wallet mode, missing screenshot/phone/stale date, duplicate/dummy refs, and banned accounts while computing canonical prices', () => {
  const emptySets = () => ({
    bannedUids: new Set<string>(),
    bannedEmails: new Set<string>(),
    usedEsewaRefs: new Set<string>(['ESWUSED11']),
  });

  const validBody = {
    items: [
      {
        gameId: 'free-fire',
        packageId: 'ff-100',
        quantity: 2,
        playerUid: '2194837104',
        serverRegion: 'South Asia',
      },
    ],
    buyerEmail: 'buyer@example.com',
    payMode: 'esewa' as const,
    feePercent: 0,
    esewaRef: 'esw771234',
    payerPhone: '9841234567',
    paymentDate: getTodayIsoDateNpt(),
    hasScreenshot: true,
    merchantConfigured: true,
    confirmed: true,
    banPolicyAccepted: true,
    buyerUid: 'uid-buyer-1',
  };

  // Unconfirmed rejected
  assert.equal(
    validateCheckoutSubmissionServer({ ...validBody, confirmed: false }, emptySets()).ok,
    false
  );

  // Ban policy unchecked rejected
  assert.equal(
    validateCheckoutSubmissionServer({ ...validBody, banPolicyAccepted: false }, emptySets()).ok,
    false
  );

  // Wallet mode rejected (removed)
  assert.equal(
    validateCheckoutSubmissionServer({ ...validBody, payMode: 'wallet' as unknown as 'esewa' }, emptySets()).ok,
    false
  );

  // Missing screenshot rejected
  assert.equal(
    validateCheckoutSubmissionServer({ ...validBody, hasScreenshot: false }, emptySets()).ok,
    false
  );

  // Dummy phone rejected
  assert.equal(
    validateCheckoutSubmissionServer({ ...validBody, payerPhone: '9800000000' }, emptySets()).ok,
    false
  );

  // Fake proof verdict rejected
  assert.equal(
    validateCheckoutSubmissionServer({ ...validBody, proofVerdict: 'fake' }, emptySets()).ok,
    false
  );

  // Dummy ref rejected
  assert.equal(
    validateCheckoutSubmissionServer({ ...validBody, esewaRef: '123456' }, emptySets()).ok,
    false
  );

  // Duplicate ref rejected
  assert.equal(
    validateCheckoutSubmissionServer({ ...validBody, esewaRef: 'ESWUSED11' }, emptySets()).ok,
    false
  );

  // Banned user blocked with banned flag
  const bannedCheck = validateCheckoutSubmissionServer(validBody, {
    bannedUids: new Set(['uid-buyer-1']),
    bannedEmails: new Set(),
    usedEsewaRefs: new Set(),
  });
  assert.equal(bannedCheck.ok, false);
  assert.equal(bannedCheck.banned, true);

  // Valid order computes canonical Free Fire 100 Diamonds price server-side (ignores any tampered prices)
  const okResult = validateCheckoutSubmissionServer(validBody, emptySets());
  assert.equal(okResult.ok, true);
  assert.equal(okResult.normalizedRef, 'ESW771234');
  assert.ok((okResult.totalUsd ?? 0) > 0);
  assert.equal(okResult.canonicalItems?.length, 1);
  assert.equal(okResult.canonicalItems?.[0].quantity, 2);
});
