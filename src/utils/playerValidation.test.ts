import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDummyOrFakePattern,
  isValidContactOrEmail,
  parseMlbbUidAndZone,
  validatePlayerIdentifierLocally,
} from './playerValidation.ts';

test('isDummyOrFakePattern rejects sequential, repeated, and banned placeholder inputs', () => {
  assert.equal(isDummyOrFakePattern('00000000'), true);
  assert.equal(isDummyOrFakePattern('111111111'), true);
  assert.equal(isDummyOrFakePattern('123456789'), true);
  assert.equal(isDummyOrFakePattern('987654321'), true);
  assert.equal(isDummyOrFakePattern('test'), true);
  assert.equal(isDummyOrFakePattern('2194837104'), false);
});

test('Free Fire UID verification rejects dummy/leading-zero IDs and accepts valid UIDs', () => {
  const zeroLead = validatePlayerIdentifierLocally('free-fire', '0194837104', 'South Asia');
  assert.equal(zeroLead.valid, false);

  const dummySeq = validatePlayerIdentifierLocally('free-fire', '12345678', 'South Asia');
  assert.equal(dummySeq.valid, false);

  const good = validatePlayerIdentifierLocally('free-fire', '2194837104', 'South Asia');
  assert.equal(good.valid, true);
  assert.equal(good.trimmedUid, '2194837104');
});

test('PUBG Mobile UID enforces real 5/6 prefix and 9-12 digit length', () => {
  assert.equal(validatePlayerIdentifierLocally('pubg-mobile', '1182930471').valid, false);
  assert.equal(validatePlayerIdentifierLocally('pubg-mobile', '5182930471').valid, true);
});

test('Mobile Legends requires both User ID and 4-5 digit Zone ID', () => {
  assert.deepEqual(parseMlbbUidAndZone('194820192 (4021)'), { userId: '194820192', zoneId: '4021' });
  assert.equal(validatePlayerIdentifierLocally('mobile-legends', '194820192').valid, false);
  assert.equal(validatePlayerIdentifierLocally('mobile-legends', '194820192 (0000)').valid, false);
  const ok = validatePlayerIdentifierLocally('mobile-legends', '194820192 (4021)', 'Southeast Asia');
  assert.equal(ok.valid, true);
  assert.equal(ok.trimmedUid, '194820192 (4021)');
});

test('Clash of Clans enforces real Supercell base-14 tag alphabet', () => {
  // 'A', 'B', 'E', 'Z' do not exist in Supercell player tags
  assert.equal(validatePlayerIdentifierLocally('clash-of-clans', '#ABCEFZ123').valid, false);
  const validTag = validatePlayerIdentifierLocally('clash-of-clans', '8q9pyl20v');
  assert.equal(validTag.valid, true);
  assert.equal(validTag.trimmedUid, '#8Q9PYL20V');
});

test('Roblox & Telegram handles verify real naming rules', () => {
  assert.equal(validatePlayerIdentifierLocally('robux-topup', '_badname_').valid, false);
  assert.equal(validatePlayerIdentifierLocally('robux-topup', 'a__b').valid, false);
  assert.equal(validatePlayerIdentifierLocally('robux-topup', 'KuroBuilderNP').valid, true);

  assert.equal(validatePlayerIdentifierLocally('telegram-premium', '@12345').valid, false);
  assert.equal(validatePlayerIdentifierLocally('telegram-premium', 'durov').valid, true);
});

test('Voucher and email products reject junk text and accept real emails or Nepal phones', () => {
  assert.equal(isValidContactOrEmail('asdfg', true), false);
  assert.equal(isValidContactOrEmail('user@test.com', false), false);
  assert.equal(isValidContactOrEmail('bauchasir1@gmail.com', false), true);
  assert.equal(isValidContactOrEmail('9801124700', true), true);
  assert.equal(validatePlayerIdentifierLocally('spotify-premium', '9801124700').valid, false);
  assert.equal(validatePlayerIdentifierLocally('spotify-premium', 'listener@gmail.com').valid, true);
  assert.equal(validatePlayerIdentifierLocally('capcut-premium', 'fake@test.com').valid, false);
  assert.equal(validatePlayerIdentifierLocally('capcut-premium', 'creator.nepal@gmail.com').valid, true);
});
