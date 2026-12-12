import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CURRENT_SCHEMA_VERSION,
  appendBackupSnapshot,
  createBackupSnapshot,
  migrateServerData,
  restoreFromBackupSnapshot,
  verifyBackupSnapshot,
  type ServerPublicStateShape,
} from './migrationBackup.ts';

test('migrateServerData upgrades legacy v1 state and vault cleanly to v3', () => {
  const legacyState: Partial<ServerPublicStateShape> = {
    schemaVersion: 1,
    version: 4,
    storeConfig: {
      storeName: 'BauchaSir',
      supportEmail: 'support@kuropay.store',
      developerPinHash: 'legacy-hash-should-strip',
      requireDevPin: true,
    },
    orders: [
      {
        id: 'ord-1',
        orderNumber: 'BS-1001',
        buyerEmail: 'kapilstha6769@gmail.com',
        status: 'delivered',
      },
    ],
  };

  const legacyVault = {
    pinsByKey: {
      'free-fire:ff-115': [' CODE-1 ', 'CODE-1', 'x'], // deduplicates & drops <4 char invalid code
      'invalid key': ['BAD-1234'],
    },
    supplierWebhook: {
      enabled: true,
      url: 'http://127.0.0.1:8080/hook', // insecure / local IP SSRF should be stripped
      authToken: 'secret',
      skuByKey: { 'free-fire:ff-115': 'FF_115' },
    },
    usedEsewaRefs: ['ref1234', 'REF1234'],
  };

  const result = migrateServerData(legacyState, legacyVault);
  assert.equal(result.fromVersion, 1);
  assert.equal(result.toVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(result.migrated, true);
  assert.equal(result.state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(result.state.storeConfig?.supportEmail, 'bauchasir1@gmail.com');
  assert.equal(result.state.storeConfig?.defaultCurrency, 'NPR');
  assert.equal('developerPinHash' in (result.state.storeConfig ?? {}), false);
  assert.equal(result.state.orders[0].buyerEmail, 'bauchasir1@gmail.com');

  assert.deepEqual(result.autoVault.pinsByKey, { 'free-fire:ff-115': ['CODE-1'] });
  assert.equal(result.autoVault.supplierWebhook.enabled, false);
  assert.equal(result.autoVault.supplierWebhook.url, '');
  assert.deepEqual(result.autoVault.usedEsewaRefs, ['REF1234']);
  assert.equal(result.state.migrationHistory?.length, 1);
});

test('backup snapshots verify SHA-256 checksum, reject tampered backups, and restore state cleanly', () => {
  const initialState: ServerPublicStateShape = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: 7,
    updatedAt: '2026-12-09T00:00:00.000Z',
    storeConfig: { storeName: 'BauchaSir', defaultCurrency: 'NPR' },
    merchantQr: null,
    paymentMethods: [],
    media: {},
    orders: [{ id: 'ord-a', orderNumber: 'BS-A1', status: 'delivered' }],
  };
  const initialVault = {
    pinsByKey: { 'free-fire:ff-115': ['FF-CODE-1111', 'FF-CODE-2222'] },
    supplierWebhook: { enabled: false, url: '', authToken: '', skuByKey: {} },
    usedEsewaRefs: ['REF-A1'],
  };

  const snap = createBackupSnapshot({
    reason: 'Before pricing update',
    actor: 'owner_admin',
    state: initialState,
    autoVault: initialVault,
  });

  assert.equal(snap.orderCount, 1);
  assert.equal(snap.stockCodeCount, 2);
  assert.equal(verifyBackupSnapshot(snap).valid, true);

  // Tamper order status without updating sha256
  const tampered = {
    ...snap,
    payload: {
      ...snap.payload,
      orders: [{ id: 'ord-a', orderNumber: 'BS-A1', status: 'hacked' }],
    },
  };
  assert.equal(verifyBackupSnapshot(tampered).valid, false);
  assert.equal(restoreFromBackupSnapshot(tampered).ok, false);

  // Valid restore succeeds and produces isolated cloned state
  const restored = restoreFromBackupSnapshot(snap);
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.state.orders.length, 1);
    assert.deepEqual(restored.autoVault.pinsByKey['free-fire:ff-115'], [
      'FF-CODE-1111',
      'FF-CODE-2222',
    ]);
  }

  const list = appendBackupSnapshot([], snap, 2);
  assert.equal(list.length, 1);
});
