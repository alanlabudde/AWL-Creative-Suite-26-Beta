export async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  // In development, service workers intercept Vite's module requests and
  // serve stale cached versions, causing "Importing a module script failed".
  // Completely skip registration in dev mode; only run in production builds.
  if (import.meta.env.DEV) {
    // Unregister any lingering workers from a previous production session.
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r => r.unregister()));
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.map(n => caches.delete(n)));
    return;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });

    if (registration.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          installing.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    });

    console.log('Service Worker registered:', registration);
  } catch (error) {
    console.error('Service Worker registration failed:', error);
  }
}

export function deferredPromptAvailable(): boolean {
  return !!(window as any).deferredPrompt;
}

export async function installApp(): Promise<boolean> {
  const deferredPrompt = (window as any).deferredPrompt;
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  (window as any).deferredPrompt = null;
  return outcome === 'accepted';
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
  }
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
