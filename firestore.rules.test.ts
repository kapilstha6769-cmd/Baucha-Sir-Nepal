import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
);
const rulesContent = fs.readFileSync(
  path.resolve(process.cwd(), 'firestore.rules'),
  'utf8'
);

test('firestore.rules includes default deny global safety net and rules_version 2', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2'/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('every collection in firebase-blueprint.json has a dedicated match block and validation helper', () => {
  const expectedCollections = [
    { path: 'admins/{userId}', validator: 'isValidAdmin' },
    { path: 'users/{userId}', validator: 'isValidUserProfile' },
    { path: 'private/{docId}', validator: 'isValidUserPrivateInfo' },
    { path: 'wallet/{docId}', validator: 'isValidWalletSummary' },
    { path: 'storeConfigs/{configId}', validator: 'isValidStoreConfig' },
    { path: 'paymentMethods/{methodId}', validator: 'isValidPaymentMethod' },
    { path: 'orders/{orderId}', validator: 'isValidTopUpOrder' },
    { path: 'walletRequests/{requestId}', validator: 'isValidWalletLoadRequest' },
    { path: 'bannedUsers/{banId}', validator: 'isValidBannedUser' },
    { path: 'publicSettings/{settingId}', validator: 'isValidPublicStoreSettings' },
    { path: 'publicStorefront/{docId}', validator: 'isValidPublicStorefront' },
    { path: 'publicMedia/{mediaId}', validator: 'isValidPublicMediaAsset' },
    { path: 'publicPaymentMethods/{methodId}', validator: 'isValidPublicPaymentGateway' },
    { path: 'developerNotifications/{notifId}', validator: 'isValidDevNotification' },
  ];

  for (const col of expectedCollections) {
    assert.ok(rulesContent.includes(col.path), `Missing match block for ${col.path}`);
    assert.ok(rulesContent.includes(col.validator), `Missing validator ${col.validator}`);
  }
  assert.equal(Object.keys(blueprint.firestore).length, 14);
});

test('anti-hack and ban enforcement invariants are strictly enforced in firestore.rules', () => {
  // Email verification & admin check
  assert.match(rulesContent, /request\.auth\.token\.email_verified\s*==\s*true/);
  // Ban gate
  assert.match(rulesContent, /function isBanned\(\)/);
  assert.match(rulesContent, /!isBanned\(\)/);
  // Strict keys check (anti-shadow field)
  assert.match(rulesContent, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly\(/);
  // Path variable hardening
  assert.match(rulesContent, /isValidId\(/);
  // Temporal integrity
  assert.match(rulesContent, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  // Wallet zero-create & decrement-only for buyers (no self-crediting!)
  assert.match(rulesContent, /incoming\(\)\.balanceUsd\s*==\s*0/);
  assert.match(rulesContent, /incoming\(\)\.balanceUsd\s*<=\s*existing\(\)\.balanceUsd/);
  // Orders: buyers can only create pending, and ONLY admins can update status
  assert.match(rulesContent, /incoming\(\)\.status\s*==\s*'pending'/);
  assert.match(rulesContent, /allow update: if isVerifiedUser\(\) && isValidId\(orderId\) && isAdmin\(\)/);
  assert.match(rulesContent, /!\(existing\(\)\.status in \['delivered', 'refunded', 'flagged'\]\)/);
  assert.match(rulesContent, /incoming\(\)\.totalUsd\s*==\s*existing\(\)\.totalUsd/);
  // Wallet load requests require banPolicyAccepted and start pending, update only by admin
  assert.match(rulesContent, /incoming\(\)\.banPolicyAccepted\s*==\s*true/);
  assert.match(rulesContent, /allow update: if isVerifiedUser\(\) && isValidId\(requestId\) && isAdmin\(\)/);
  // No blanket list queries
  assert.doesNotMatch(rulesContent, /allow list:\s*if\s*isSignedIn\(\)\s*;/);
  // PII isolation on private subcollection
  assert.match(rulesContent, /match \/private\/\{docId\}[\s\S]*allow get:\s*if\s*isValidId\(userId\)\s*&&\s*isValidId\(docId\)\s*&&\s*\(isOwner\(userId\)\s*\|\|\s*isAdmin\(\)\)/);
});
