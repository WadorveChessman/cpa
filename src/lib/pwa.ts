import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const APP_VERSION: string =
  typeof __CPA_APP_VERSION__ !== 'undefined' ? __CPA_APP_VERSION__ : '10.0.0-dev';

let swRegistration: ServiceWorkerRegistration | null = null;
let updateAvailableFlag = false;
const updateListeners = new Set<(available: boolean) => void>();

function notifyUpdateListeners(available: boolean): void {
  updateAvailableFlag = available;
  updateListeners.forEach((listener) => listener(available));
}

export function resolveAppAssetUrl(url: string): string {
  if (!url) return url;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  const rawBase = import.meta.env.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  if (url.startsWith('/')) {
    if (base !== '/' && url.startsWith(base)) return url;
    return `${base}${url.slice(1)}`;
  }
  return `${base}${url}`;
}

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    const rawBase = import.meta.env.BASE_URL || '/';
    const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

    navigator.serviceWorker
      .register(`${base}sw.js`, { updateViaCache: 'none' })
      .then((reg) => {
        swRegistration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) {
          notifyUpdateListeners(true);
        }

        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              notifyUpdateListeners(true);
            }
          });
        });

        const triggerUpdateCheck = () => {
          reg.update().catch(() => undefined);
        };
        window.addEventListener('online', triggerUpdateCheck);
        window.addEventListener('focus', triggerUpdateCheck);
        window.setInterval(triggerUpdateCheck, 5 * 60 * 1000);
      })
      .catch(() => undefined);

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      if (updateAvailableFlag) {
        refreshing = true;
        window.location.reload();
      }
    });
  });
}

export function applyAppUpdate(): void {
  if (typeof window === 'undefined') return;
  if (swRegistration?.waiting) {
    swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    return;
  }
  window.location.reload();
}

export function useAppUpdateStatus() {
  const [updateAvailable, setUpdateAvailable] = useState(updateAvailableFlag);

  useEffect(() => {
    const listener = (available: boolean) => setUpdateAvailable(available);
    updateListeners.add(listener);
    return () => {
      updateListeners.delete(listener);
    };
  }, []);

  return {
    updateAvailable,
    applyAppUpdate,
    appVersion: APP_VERSION,
  };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
