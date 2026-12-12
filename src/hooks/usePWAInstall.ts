import { useEffect, useState } from 'react';
import {
  buildAndroidChromeIntentUrl,
  detectPwaPlatform,
  type PwaPlatformInfo,
} from '../utils/pwaPlatform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let sharedIsInstalled = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

if (typeof window !== 'undefined') {
  sharedIsInstalled =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    sharedIsInstalled = true;
    sharedDeferredPrompt = null;
    notifyListeners();
  });
}

const DEFAULT_PLATFORM: PwaPlatformInfo = {
  os: 'desktop',
  isAndroid: false,
  isIOS: false,
  isMacOS: false,
  isIOSSafari: false,
  isMacSafari: false,
  isInAppBrowser: false,
};

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    sharedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(sharedIsInstalled);
  const [platformInfo, setPlatformInfo] = useState<PwaPlatformInfo>(DEFAULT_PLATFORM);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const sync = () => {
      setDeferredPrompt(sharedDeferredPrompt);
      setIsInstalled(
        sharedIsInstalled ||
          window.matchMedia('(display-mode: standalone)').matches ||
          (window.navigator as unknown as { standalone?: boolean }).standalone === true
      );
    };

    sync();
    listeners.add(sync);

    setPlatformInfo(
      detectPwaPlatform(
        window.navigator.userAgent || '',
        window.navigator.maxTouchPoints || 0,
        window.navigator.platform || ''
      )
    );

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    return () => {
      listeners.delete(sync);
    };
  }, []);

  const promptInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const activePrompt = sharedDeferredPrompt ?? deferredPrompt;
    if (!activePrompt) return 'unavailable';
    await activePrompt.prompt();
    const { outcome } = await activePrompt.userChoice;
    sharedDeferredPrompt = null;
    if (outcome === 'accepted') {
      sharedIsInstalled = true;
    }
    notifyListeners();
    return outcome === 'accepted' ? 'accepted' : 'dismissed';
  };

  const install = async () => {
    const outcome = await promptInstall();
    return outcome === 'accepted';
  };

  const liveUrl =
    typeof window !== 'undefined' && window.location.href
      ? window.location.href
      : '';

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    os: platformInfo.os,
    isAndroid: platformInfo.isAndroid,
    isIOS: platformInfo.isIOS,
    isMacOS: platformInfo.isMacOS,
    isIOSSafari: platformInfo.isIOSSafari,
    isMacSafari: platformInfo.isMacSafari,
    isInAppBrowser: platformInfo.isInAppBrowser,
    androidChromeIntentUrl: buildAndroidChromeIntentUrl(liveUrl),
    isInIframe,
    install,
    promptInstall,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
