import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAndroidChromeIntentUrl, detectPwaPlatform } from './pwaPlatform';

test('detectPwaPlatform accurately classifies Android Chrome, Android in-app WebView, iPhone Safari, iPadOS, macOS Safari, and Desktop Chrome', () => {
  const androidChrome = detectPwaPlatform(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
  );
  assert.equal(androidChrome.os, 'android');
  assert.equal(androidChrome.isAndroid, true);
  assert.equal(androidChrome.isIOS, false);
  assert.equal(androidChrome.isInAppBrowser, false);

  const androidMessenger = detectPwaPlatform(
    'Mozilla/5.0 (Linux; Android 13; SM-A546E) AppleWebKit/537.36 [FBAN/MessengerForAndroid;FBAV/440.0]'
  );
  assert.equal(androidMessenger.isAndroid, true);
  assert.equal(androidMessenger.isInAppBrowser, true);

  const iphoneSafari = detectPwaPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    5
  );
  assert.equal(iphoneSafari.os, 'ios');
  assert.equal(iphoneSafari.isIOS, true);
  assert.equal(iphoneSafari.isIOSSafari, true);

  const ipadDesktopMode = detectPwaPlatform(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    5,
    'MacIntel'
  );
  assert.equal(ipadDesktopMode.os, 'ios');
  assert.equal(ipadDesktopMode.isIOS, true);
  assert.equal(ipadDesktopMode.isIOSSafari, true);

  const macSafari = detectPwaPlatform(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    0,
    'MacIntel'
  );
  assert.equal(macSafari.os, 'macos');
  assert.equal(macSafari.isMacSafari, true);
  assert.equal(macSafari.isIOS, false);

  const windowsChrome = detectPwaPlatform(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
  );
  assert.equal(windowsChrome.os, 'desktop');
  assert.equal(windowsChrome.isMacSafari, false);
});

test('buildAndroidChromeIntentUrl constructs valid https Android intent deep link with fallback', () => {
  const intentUrl = buildAndroidChromeIntentUrl('https://ais-pre-example.run.app/all-products?category=Games');
  assert.ok(intentUrl.startsWith('intent://ais-pre-example.run.app/all-products?category=Games#Intent;scheme=https;package=com.android.chrome;'));
  assert.ok(intentUrl.includes('S.browser_fallback_url=https%3A%2F%2F'));
  assert.equal(buildAndroidChromeIntentUrl('javascript:alert(1)'), '');
});
