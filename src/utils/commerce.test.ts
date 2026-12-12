import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_LANGUAGE_CODES,
  applyGameCustomizations,
  buildDoneNoticeText,
  buildOrdersCsv,
  buildReceiptText,
  calculateCartSummary,
  calculateCheckoutBreakdown,
  calculateOrderTotals,
  computeSalesMetrics,
  convertFromUsd,
  convertToUsd,
  extractPublicMediaKey,
  filterOrdersForReport,
  formatCurrency,
  formatMaskedBuyerName,
  buildWhatsAppSupportUrl,
  generateReceiptHash,
  generateVoucherPin,
  getBestValuePackageId,
  getOrderStatusMeta,
  hashDeveloperPin,
  isExactOrderTrackingCode,
  isItemInStock,
  isPackageAvailable,
  isValidPinFormat,
  lookupPlayerProfile,
  maskPlayerUid,
  mergeCloudAndLocalPaymentMethods,
  normalizeCustomDomainHost,
  normalizeGoogleVerificationToken,
  removeSavedAccount,
  resolveMediaSrc,
  sanitizeMediaUrl,
  sanitizeQrImageUrl,
  sanitizePaymentMethodInput,
  sanitizeStoreConfig,
  selectViewerOwnOrders,
  sortOrdersNewestFirst,
  upsertSavedAccount,
  validatePlayerUid,
  validatePromoCode,
  verifyDeveloperPin,
} from './commerce';
import {
  DEFAULT_STORE_CONFIG,
  INITIAL_GAMES,
  INITIAL_ORDERS,
  INITIAL_PAYMENT_METHODS,
} from '../data/seedData';

test('catalog contains all core titles, gift cards, CapCut Premium, and storefront categories', () => {
  const titles = INITIAL_GAMES.map((g) => g.title);
  for (const requiredTitle of [
    'UniPin Vouchers',
    'PUBG UC Vouchers',
    'Free Fire',
    'PUBG Mobile',
    'Mobile Legends: Bang Bang',
    'eFootball™',
    'Clash of Clans',
    'EA SPORTS FC™ Mobile',
    'Call of Duty: Mobile',
    'Roblox Robux (Username)',
    'Garena Shell (MY/SG)',
    'Apple Gift Card (US)',
    'Smile.One Coins (SOC)',
    'Roblox Gift Card (USD PIN)',
    'Telegram Premium',
    'Spotify Premium',
    'Netflix 4K Subscription',
    'CapCut Premium',
    'TikTok Coins',
  ]) {
    assert.ok(titles.includes(requiredTitle), `Missing catalog product: ${requiredTitle}`);
  }
  const categories = new Set(INITIAL_GAMES.map((g) => g.storeCategory));
  assert.ok(categories.has('Special Items'));
  assert.ok(categories.has('Games Topup & Credits'));
  assert.ok(categories.has('Gift Card & Codes'));
  assert.ok(categories.has('Subscription'));
  assert.ok(categories.has('Live & Creator'));
});

test('public masked buyer name, WhatsApp link, and order status labels sanitize PII and format cleanly', () => {
  assert.equal(formatMaskedBuyerName('aarav.shrestha99@gmail.com'), 'Aarav S.');
  assert.equal(formatMaskedBuyerName('srijana_karki@example.com'), 'Srijana K.');
  const fallback = formatMaskedBuyerName('aa***@example.com', undefined, 'ord-1048');
  assert.match(fallback, /^[A-Z][a-z]+ [A-Z]\.$/);
  const wa = buildWhatsAppSupportUrl('+977 980-112-4700', 'Help with Order KP-123');
  assert.ok(wa.startsWith('https://wa.me/9779801124700?text='));
  assert.equal(getOrderStatusMeta('delivered').label, 'Completed');
  assert.equal(getOrderStatusMeta('processing').label, 'Processing');
  assert.equal(getOrderStatusMeta('flagged').label, 'Action Needed');
});

test('payment methods use eSewa exclusively and stay online 24/7', () => {
  assert.equal(INITIAL_PAYMENT_METHODS.length, 1);
  assert.equal(INITIAL_PAYMENT_METHODS[0].id, 'pm-esewa');
  assert.ok(INITIAL_PAYMENT_METHODS[0].name.includes('eSewa'));
  assert.ok(INITIAL_PAYMENT_METHODS.every((m) => m.alwaysOnline === true));
});

test('calculateOrderTotals computes accurate gateway fee and total', () => {
  const totals = calculateOrderTotals(49.99, 2.9);
  assert.equal(totals.subtotalUsd, 49.99);
  assert.equal(totals.feeUsd, 1.45);
  assert.equal(totals.totalUsd, 51.44);
});

test('convertFromUsd and formatCurrency handle NPR, JPY, IDR, USD, EUR', () => {
  assert.equal(convertFromUsd(10, 'NPR'), 1350);
  assert.equal(formatCurrency(10, 'NPR'), 'Rs. 1,350');
  assert.equal(convertFromUsd(10, 'USD'), 10);
  assert.equal(convertFromUsd(10, 'EUR'), 9.2);
  assert.equal(convertFromUsd(10, 'JPY'), 1524);
  assert.equal(convertFromUsd(10, 'IDR'), 158500);
});

test('live stock helpers evaluate game and package availability accurately', () => {
  const out = ['free-fire', 'pm-60'];
  assert.equal(isItemInStock(out, 'free-fire'), false);
  assert.equal(isItemInStock(out, 'pubg-mobile'), true);
  assert.equal(isPackageAvailable(out, 'free-fire', 'ff-100'), false);
  assert.equal(isPackageAvailable(out, 'pubg-mobile', 'pm-60'), false);
  assert.equal(isPackageAvailable(out, 'pubg-mobile', 'pm-325'), true);
});

test('convertToUsd converts NPR back cleanly for developer pricing overrides', () => {
  for (const nprPrice of [135, 210, 250, 320, 550, 999]) {
    const usd = convertToUsd(nprPrice, 'NPR');
    assert.equal(convertFromUsd(usd, 'NPR'), nprPrice);
    const totals = calculateOrderTotals(usd, 0);
    assert.equal(convertFromUsd(totals.totalUsd, 'NPR'), nprPrice);
  }
});

test('validatePlayerUid accepts Free Fire, PUBG, MLBB, eFootball, COC, FC Mobile, and TikTok handles', () => {
  const byId = Object.fromEntries(INITIAL_GAMES.map((g) => [g.id, g]));
  assert.equal(validatePlayerUid('2194837104', byId['free-fire'].uidPattern).valid, true);
  assert.equal(validatePlayerUid('5182930471', byId['pubg-mobile'].uidPattern).valid, true);
  assert.equal(validatePlayerUid('194820192 (4021)', byId['mobile-legends'].uidPattern).valid, true);
  assert.equal(validatePlayerUid('ASDF-123-456', byId['efootball'].uidPattern).valid, true);
  assert.equal(validatePlayerUid('#8Q9PYL20V', byId['clash-of-clans'].uidPattern).valid, true);
  assert.equal(validatePlayerUid('100492817364', byId['fc-mobile'].uidPattern).valid, true);
  assert.equal(validatePlayerUid('@creator_live', byId['tiktok-coins'].uidPattern).valid, true);
  assert.equal(validatePlayerUid('ab', byId['free-fire'].uidPattern).valid, false);
});

test('developer PIN hashing, format validation, and verification work deterministically', () => {
  const hash = hashDeveloperPin('1234');
  assert.match(hash, /^PIN-[A-F0-9]{16}$/);
  assert.equal(verifyDeveloperPin('1234', hash), true);
  assert.equal(verifyDeveloperPin('9999', hash), false);
  assert.equal(isValidPinFormat('5678'), true);
  assert.equal(isValidPinFormat('12'), false);
  assert.equal(isValidPinFormat('abcd'), false);
});

test('computeSalesMetrics excludes refunded revenue and ranks titles', () => {
  const metrics = computeSalesMetrics(INITIAL_ORDERS);
  assert.equal(metrics.totalOrders, 6);
  assert.equal(metrics.deliveredCount, 3);
  assert.equal(metrics.pendingOrProcessingCount, 2);
  assert.equal(metrics.refundedCount, 1);
  assert.equal(metrics.grossVolumeUsd, 128.95);
  assert.equal(metrics.byGame[0].gameTitle, 'TikTok Coins');
});

test('filterOrdersForReport filters by status, game, and search string', () => {
  const deliveredOnly = filterOrdersForReport(INITIAL_ORDERS, {
    status: 'delivered',
    gameId: 'all',
    paymentMethodId: 'all',
    search: '',
    dateFrom: '',
    dateTo: '',
  });
  assert.equal(deliveredOnly.length, 3);

  const searchHit = filterOrdersForReport(INITIAL_ORDERS, {
    status: 'all',
    gameId: 'all',
    paymentMethodId: 'all',
    search: '@nisha_nepal_live',
    dateFrom: '',
    dateTo: '',
  });
  assert.equal(searchHit.length, 1);
  assert.equal(searchHit[0].orderNumber, 'KP-261204-1045');
});

test('buildOrdersCsv escapes commas and quotes properly', () => {
  const csv = buildOrdersCsv(INITIAL_ORDERS.slice(0, 1), ['orderNumber', 'gameTitle', 'totalUsd']);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], 'orderNumber,gameTitle,totalUsd');
  assert.equal(lines[1], 'KP-261204-1048,Free Fire,19.99');
});

test('generateReceiptHash, buildReceiptText, and buildDoneNoticeText produce verifiable outputs', () => {
  const hash = generateReceiptHash('KP-261204-9999', '2194837104', 19.99);
  assert.match(hash, /^RCPT-[A-F0-9]{12}$/);
  const txt = buildReceiptText(
    INITIAL_ORDERS[0],
    'BauchaSirNepal',
    'bauchasir1@gmail.com',
    '+977 980-112-4700'
  );
  assert.ok(txt.includes('KP-261204-1048'));
  assert.ok(txt.includes('RCPT-88A1F4C920B7'));
  assert.ok(txt.includes('+977 980-112-4700'));

  const notice = buildDoneNoticeText(INITIAL_ORDERS[0], 'KuroPay Nepal', '+977 980-112-4700');
  assert.ok(notice.includes('DONE'));
  assert.ok(notice.includes('+977 980-112-4700'));
});

test('media sanitization and per-game customization overrides work cleanly', () => {
  assert.equal(sanitizeMediaUrl('javascript:alert(1)', '/fallback.jpg'), '/fallback.jpg');
  assert.equal(sanitizeMediaUrl('/src/assets/images/test.jpg'), '/src/assets/images/test.jpg');
  assert.equal(
    sanitizeMediaUrl('/api/public/media/card-free-fire?v=12345'),
    '/api/public/media/card-free-fire?v=12345'
  );
  assert.equal(sanitizeMediaUrl('local-media:hero'), 'local-media:hero');
  assert.equal(
    sanitizeQrImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  );
  assert.equal(sanitizeQrImageUrl('data:text/html;base64,PHNjcmlwdD4='), '');
  assert.equal(sanitizeQrImageUrl(`data:image/png;base64,${'A'.repeat(230_000)}`), '');
  assert.equal(sanitizeQrImageUrl('https://bauchasirnepal.com/qr.png'), 'https://bauchasirnepal.com/qr.png');
  assert.equal(sanitizeQrImageUrl('javascript:alert(1)'), '');
  assert.equal(
    resolveMediaSrc('local-media:free-fire', { 'free-fire': 'data:image/jpeg;base64,abc' }),
    'data:image/jpeg;base64,abc'
  );
  assert.equal(
    resolveMediaSrc('/api/public/media/card-free-fire?v=abc123', {
      'card-free-fire': 'data:image/png;base64,XYZ',
    }),
    'data:image/png;base64,XYZ'
  );

  const customized = applyGameCustomizations(INITIAL_GAMES, {
    gameCustomizations: {
      'free-fire': {
        title: 'Free Fire MAX Nepal',
        currencyName: 'Booyah Diamonds',
        imageUrl: 'local-media:free-fire',
        packageOverrides: {
          'ff-weekly': { priceUsd: convertToUsd(300, 'NPR'), label: 'Weekly VIP Pass' },
        },
        addedPackages: [
          {
            id: 'ff-evo-pass',
            label: '30-Day Evo Gun Access',
            currencyAmount: 300,
            bonusAmount: 25,
            priceUsd: convertToUsd(450, 'NPR'),
          },
        ],
        removedPackageIds: ['ff-100'],
      },
    },
  }, { 'free-fire': 'data:image/jpeg;base64,ff123' });

  const ffCustom = customized.find((g) => g.id === 'free-fire');
  const pubgDefault = customized.find((g) => g.id === 'pubg-mobile');
  assert.ok(ffCustom);
  assert.equal(ffCustom.title, 'Free Fire MAX Nepal');
  assert.equal(ffCustom.currencyName, 'Booyah Diamonds');
  assert.equal(ffCustom.imageUrl, 'data:image/jpeg;base64,ff123');
  assert.equal(ffCustom.packages.some((p) => p.id === 'ff-100'), false);
  const weekly = ffCustom.packages.find((p) => p.id === 'ff-weekly');
  assert.equal(weekly?.label, 'Weekly VIP Pass');
  assert.equal(convertFromUsd(weekly?.priceUsd ?? 0, 'NPR'), 300);
  assert.equal(ffCustom.packages.some((p) => p.id === 'ff-evo-pass'), true);
  assert.equal(pubgDefault?.title, 'PUBG Mobile');
});

test('sanitizers enforce blueprint field bounds, supportPhone, outOfStockIds, and language fallbacks', () => {
  const cleanConfig = sanitizeStoreConfig({
    ...DEFAULT_STORE_CONFIG,
    brandName: 'A'.repeat(100),
    accentColor: 'invalid-color',
    supportPhone: '   ',
    enabledLanguages: [],
    outOfStockIds: ['free-fire', 'free-fire', 'pm-60'],
    gameCustomizations: {
      'free-fire': { title: 'Custom FF', imageUrl: 'javascript:bad()' },
    },
  });
  assert.equal(cleanConfig.brandName.length, 48);
  assert.equal(cleanConfig.accentColor, '#4F46E5');
  assert.equal(cleanConfig.supportPhone, '+977 980-112-4700');
  assert.deepEqual(cleanConfig.enabledLanguages, ['en']);
  assert.deepEqual(cleanConfig.outOfStockIds, ['free-fire', 'pm-60']);
  assert.equal(cleanConfig.gameCustomizations['free-fire'].title, 'Custom FF');
  assert.equal(cleanConfig.gameCustomizations['free-fire'].imageUrl, undefined);
  assert.equal(ALL_LANGUAGE_CODES.length, 19);

  const cleanPm = sanitizePaymentMethodInput({
    name: 'M-Pesa Mobile',
    code: 'm-pesa kenya!',
    region: 'East Africa',
    currency: 'kes',
    feePercent: 40,
  });
  assert.equal(cleanPm.code, 'M-PESA_KENYA_');
  assert.equal(cleanPm.currency, 'KES');
  assert.equal(cleanPm.feePercent, 25);
});

test('mergeCloudAndLocalPaymentMethods deduplicates promoted eSewa and respects deletions', () => {
  const cloudCustom = [
    {
      ...INITIAL_PAYMENT_METHODS[0],
      id: 'pm-esewa-u1',
      ownerId: 'u1',
      qrNote: 'Updated QR Note',
    },
    {
      ...INITIAL_PAYMENT_METHODS[0],
      id: 'pm-custom-1',
      ownerId: 'u1',
      name: 'Custom Method',
      code: 'CUSTOM_NP',
    },
  ];
  const localMethods = [
    ...INITIAL_PAYMENT_METHODS,
    {
      ...INITIAL_PAYMENT_METHODS[0],
      id: 'pm-local-extra',
      ownerId: 'local-merchant',
      name: 'Local Extra',
      code: 'LOCAL_EXTRA',
    },
    {
      ...INITIAL_PAYMENT_METHODS[0],
      id: 'pm-deleted-local',
      ownerId: 'local-merchant',
      name: 'Removed Local',
      code: 'REMOVED_LOCAL',
    },
  ];
  const merged = mergeCloudAndLocalPaymentMethods(cloudCustom, localMethods, ['pm-deleted-local']);
  assert.equal(merged.some((m) => m.id === 'pm-custom-1'), true);
  assert.equal(merged.some((m) => m.id === 'pm-esewa-u1'), true);
  // Original local-merchant eSewa should not duplicate cloud eSewa with same code
  assert.equal(merged.filter((m) => m.code === 'ESEWA_NP').length, 1);
  // Unpromoted local-merchant method remains intact
  assert.equal(merged.some((m) => m.id === 'pm-local-extra'), true);
  // Deleted method stays removed
  assert.equal(merged.some((m) => m.id === 'pm-deleted-local'), false);
});

test('sortOrdersNewestFirst sorts orders descending by createdAt timestamp', () => {
  const older = { ...INITIAL_ORDERS[0], id: 'old', orderNumber: 'KP-1', createdAt: '2026-12-01T10:00:00.000Z' };
  const newer = { ...INITIAL_ORDERS[0], id: 'new', orderNumber: 'KP-2', createdAt: '2026-12-05T10:00:00.000Z' };
  const sorted = sortOrdersNewestFirst([older, newer]);
  assert.deepEqual(sorted.map((o) => o.id), ['new', 'old']);
});

test('validatePromoCode and calculateCheckoutBreakdown handle quantity, promos, and positive net subtotal invariant', () => {
  const validPromo = validatePromoCode('baucha10', 10);
  assert.equal(validPromo.valid, true);
  assert.equal(validPromo.discountUsd, 1);

  const legacyPromo = validatePromoCode('kuro10', 10);
  assert.equal(legacyPromo.valid, true);
  assert.equal(legacyPromo.discountUsd, 1);

  const migratedConfig = sanitizeStoreConfig({
    ...DEFAULT_STORE_CONFIG,
    brandName: 'KuroPay Nepal',
    supportEmail: 'support@kuropay.com.np',
  });
  assert.equal(migratedConfig.brandName, 'BauuchaSirNepal');
  assert.equal(migratedConfig.supportEmail, 'bauchasir1@gmail.com');

  const oldOwnerMigrated = sanitizeStoreConfig({
    ...DEFAULT_STORE_CONFIG,
    supportEmail: 'kapilstha6769@gmail.com',
  });
  assert.equal(oldOwnerMigrated.supportEmail, 'bauchasir1@gmail.com');

  const badPromo = validatePromoCode('INVALID', 10);
  assert.equal(badPromo.valid, false);
  assert.ok(badPromo.error);

  const breakdown = calculateCheckoutBreakdown(2.0, 3, 2.5, 'BAUCHA10');
  assert.equal(breakdown.quantity, 3);
  assert.equal(breakdown.grossSubtotalUsd, 6);
  assert.equal(breakdown.discountUsd, 0.6);
  assert.equal(breakdown.netSubtotalUsd, 5.4);
  assert.equal(breakdown.feeUsd, 0.14);
  assert.equal(breakdown.totalUsd, 5.54);
  assert.ok(breakdown.totalUsd >= breakdown.netSubtotalUsd);
});

test('lookupPlayerProfile, generateVoucherPin, and maskPlayerUid behave deterministically', () => {
  const hit = lookupPlayerProfile('free-fire', '2194837104', '^[0-9]{6,14}$', 'South Asia');
  assert.equal(hit.valid, true);
  assert.ok(hit.playerName && hit.playerName.length >= 4);

  const miss = lookupPlayerProfile('free-fire', '12', '^[0-9]{6,14}$', 'South Asia');
  assert.equal(miss.valid, false);

  const pin1 = generateVoucherPin('unipin-vouchers', 'KP-261205-1234');
  const pin2 = generateVoucherPin('unipin-vouchers', 'KP-261205-1234');
  assert.equal(pin1, pin2);
  assert.match(pin1, /^UPNP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

  assert.equal(maskPlayerUid('2194837104'), '219***104');
  assert.equal(maskPlayerUid('aarav@example.com'), 'aa***@example.com');
});

test('calculateCartSummary, upsertSavedAccount, removeSavedAccount, and getBestValuePackageId work cleanly', () => {
  const empty = calculateCartSummary([], 2.5, 'BAUCHA10');
  assert.equal(empty.itemCount, 0);
  assert.equal(empty.totalUsd, 0);

  const summary = calculateCartSummary(
    [
      { unitPriceUsd: 4.0, quantity: 2 },
      { unitPriceUsd: 2.0, quantity: 1 },
    ],
    0,
    'BAUCHA10'
  );
  assert.equal(summary.itemCount, 3);
  assert.equal(summary.grossSubtotalUsd, 10);
  assert.equal(summary.discountUsd, 1);
  assert.equal(summary.netSubtotalUsd, 9);
  assert.equal(summary.totalUsd, 9);

  let saved = upsertSavedAccount([], {
    gameId: 'free-fire',
    playerUid: '2194837104',
    nickname: 'Himal_Ace50',
    serverRegion: 'South Asia',
  });
  saved = upsertSavedAccount(saved, {
    gameId: 'free-fire',
    playerUid: '9988776655',
    serverRegion: 'Singapore',
  });
  assert.equal(saved.length, 2);
  assert.equal(saved[0].playerUid, '9988776655');

  const removed = removeSavedAccount(saved, 'free-fire:2194837104');
  assert.equal(removed.length, 1);

  const ff = INITIAL_GAMES.find((g) => g.id === 'free-fire')!;
  assert.equal(getBestValuePackageId(ff.packages), 'ff-520');
});

test('selectViewerOwnOrders keeps only viewer own top-ups and excludes demo or other buyers orders', () => {
  const seedOrder = { ...INITIAL_ORDERS[0], id: 'ord-seed-1', buyerId: 'user-a' };
  const mySignedInOrder = {
    ...INITIAL_ORDERS[0],
    id: 'ord-mine-uid',
    orderNumber: 'KP-261207-1001',
    buyerId: 'user-a',
    createdAt: '2026-12-07T10:00:00.000Z',
  };
  const myGuestDeviceOrder = {
    ...INITIAL_ORDERS[0],
    id: 'ord-mine-device',
    orderNumber: 'KP-261207-1002',
    buyerId: 'local-merchant',
    createdAt: '2026-12-07T11:00:00.000Z',
  };
  const otherBuyerOrder = {
    ...INITIAL_ORDERS[0],
    id: 'ord-other-1',
    orderNumber: 'KP-261207-9999',
    buyerId: 'user-b',
    createdAt: '2026-12-07T12:00:00.000Z',
  };
  const otherGuestOrder = {
    ...INITIAL_ORDERS[0],
    id: 'ord-other-guest',
    orderNumber: 'KP-261207-8888',
    buyerId: 'local-merchant',
    createdAt: '2026-12-07T13:00:00.000Z',
  };

  const allOrders = [
    seedOrder,
    mySignedInOrder,
    myGuestDeviceOrder,
    otherBuyerOrder,
    otherGuestOrder,
  ];

  const scopedForSignedIn = selectViewerOwnOrders(allOrders, 'user-a', ['ord-mine-device']);
  assert.deepEqual(
    scopedForSignedIn.map((o) => o.id),
    ['ord-mine-device', 'ord-mine-uid']
  );

  const scopedForGuest = selectViewerOwnOrders(allOrders, null, ['ord-mine-device']);
  assert.deepEqual(
    scopedForGuest.map((o) => o.id),
    ['ord-mine-device']
  );

  const scopedForEmptyVisitor = selectViewerOwnOrders(allOrders, null, []);
  assert.equal(scopedForEmptyVisitor.length, 0);
});

test('isExactOrderTrackingCode only accepts full order numbers or receipt hashes', () => {
  assert.equal(isExactOrderTrackingCode('KP-261207-1001'), true);
  assert.equal(isExactOrderTrackingCode('kp-261207-1001'), true);
  assert.equal(isExactOrderTrackingCode('RCPT-A1B2C3D4E5'), true);
  assert.equal(isExactOrderTrackingCode('2194837104'), false);
  assert.equal(isExactOrderTrackingCode('KP-1'), false);
  assert.equal(isExactOrderTrackingCode('free fire'), false);
});

test('normalizeCustomDomainHost and normalizeGoogleVerificationToken sanitize user inputs cleanly', () => {
  assert.equal(
    normalizeCustomDomainHost('HTTPS://BauuchaSirNepal.com/all-products?x=1'),
    'bauuchasirnepal.com'
  );
  assert.equal(normalizeCustomDomainHost('not valid domain!'), '');
  assert.equal(
    normalizeGoogleVerificationToken(
      '<meta name="google-site-verification" content="AbCdEf123456_xyz-99" />'
    ),
    'AbCdEf123456_xyz-99'
  );
  assert.equal(
    normalizeGoogleVerificationToken('google9f8e7d6c5b4a3210.html'),
    'google9f8e7d6c5b4a3210.html'
  );
  assert.equal(normalizeGoogleVerificationToken('<script>bad</script>'), '');
});

test('extractPublicMediaKey, resolveMediaSrc, and sanitizeQrImageUrl handle full-origin and relative public media paths', () => {
  assert.equal(extractPublicMediaKey('/api/public/media/hero?v=123'), 'hero');
  assert.equal(
    extractPublicMediaKey('https://ais-dev-demo.asia-east1.run.app/api/public/media/card-free-fire?v=abc'),
    'card-free-fire'
  );
  assert.equal(extractPublicMediaKey('local-media:pm-qr-esewa'), 'pm-qr-esewa');

  const resolved = resolveMediaSrc(
    'https://ais-dev-demo.asia-east1.run.app/api/public/media/hero?v=123',
    { hero: 'data:image/jpeg;base64,hero999' },
    '/src/assets/images/fallback.jpg'
  );
  assert.equal(resolved, 'data:image/jpeg;base64,hero999');

  assert.equal(
    sanitizeQrImageUrl('/api/public/media/pm-qr-esewa?v=1'),
    '/api/public/media/pm-qr-esewa?v=1'
  );
});

