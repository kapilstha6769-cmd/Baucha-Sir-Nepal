export type PwaDeviceOS = 'android' | 'ios' | 'macos' | 'desktop';

export interface PwaPlatformInfo {
  os: PwaDeviceOS;
  isAndroid: boolean;
  isIOS: boolean;
  isMacOS: boolean;
  isIOSSafari: boolean;
  isMacSafari: boolean;
  isInAppBrowser: boolean;
}

export function detectPwaPlatform(
  userAgent: string,
  maxTouchPoints: number = 0,
  navigatorPlatform: string = ''
): PwaPlatformInfo {
  const ua = (userAgent || '').trim();
  const isAndroid = /android/i.test(ua);
  const isIOS =
    !isAndroid &&
    (/iphone|ipad|ipod/i.test(ua) ||
      ((/macintosh|mac os x/i.test(ua) || navigatorPlatform === 'MacIntel') && maxTouchPoints > 1));
  const isMacOS = !isAndroid && !isIOS && /macintosh|mac os x/i.test(ua);

  const isInAppBrowser =
    /\b(fban|fbav|fb_iab|instagram|tiktok|bytedance|musical_ly|snapchat|micromessenger|line\/)\b/i.test(
      ua
    );
  const isNonSafariWrapper =
    /chrome|crios|fxios|edg|edgios|edga|opr|opios|samsungbrowser|ucbrowser|miui|duckduckgo|firefox|gsa/i.test(
      ua
    );
  const isSafari = /safari/i.test(ua) && !isAndroid && !isNonSafariWrapper && !isInAppBrowser;

  const isIOSSafari = isIOS && isSafari;
  const isMacSafari = isMacOS && isSafari;
  const os: PwaDeviceOS = isAndroid ? 'android' : isIOS ? 'ios' : isMacOS ? 'macos' : 'desktop';

  return {
    os,
    isAndroid,
    isIOS,
    isMacOS,
    isIOSSafari,
    isMacSafari,
    isInAppBrowser,
  };
}

export function buildAndroidChromeIntentUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    const scheme = parsed.protocol.replace(':', '');
    return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(parsed.toString())};end`;
  } catch {
    return '';
  }
}
