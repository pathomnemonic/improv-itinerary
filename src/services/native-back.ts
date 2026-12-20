// The Android back button and back gesture. Without a handler the system either walks the
// WebView history or closes the app, and never closes an open sheet first. The order here is
// the one people expect: close what is open, then go back a screen, and only then leave.
// Pure decision, so it is tested without a phone; the Capacitor listener is a thin shell.

export interface BackDeps {
  /** Close the topmost sheet or overlay. True when one was open. */
  closeTopOverlay: () => boolean;
  /** True when the WebView has an earlier screen to return to. */
  canGoBack: boolean;
  goBack: () => void;
  exit: () => void;
}

export type BackOutcome = 'closed-overlay' | 'went-back' | 'exited';

export function handleBack(d: BackDeps): BackOutcome {
  if (d.closeTopOverlay()) return 'closed-overlay';
  if (d.canGoBack) {
    d.goBack();
    return 'went-back';
  }
  d.exit();
  return 'exited';
}

/** Wire the hardware back button on a native platform. A no-op on the web. */
export async function installBackButton(): Promise<void> {
  const { Capacitor } = await import('@capacitor/core');
  if (!Capacitor.isNativePlatform()) return;
  const { App } = await import('@capacitor/app');
  const { closeTopOverlay } = await import('../ui/modal');
  await App.addListener('backButton', ({ canGoBack }) => {
    handleBack({ closeTopOverlay, canGoBack, goBack: () => history.back(), exit: () => void App.exitApp() });
  });
}
