export interface PwaHandlers {
  onInstallAvailable: (triggerInstall: () => Promise<void>) => void;
  onUpdateAvailable: (applyUpdate: () => void) => void;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function registerPwa(handlers: PwaHandlers): void {
  if (typeof window === 'undefined') return;

  // Capture install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    const promptEvent = e as BeforeInstallPromptEvent;
    handlers.onInstallAvailable(async () => {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    });
  });

  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');

      if (reg.waiting) {
        handlers.onUpdateAvailable(() => {
          reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
        });
      }

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            handlers.onUpdateAvailable(() => {
              newWorker.postMessage({ type: 'SKIP_WAITING' });
            });
          }
        });
      });

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    } catch {
      // Service worker registration skipped (e.g. unsupported protocol)
    }
  });
}
