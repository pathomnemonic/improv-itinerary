// The boot failure surface. main.ts renders this into #app when boot
// itself throws: without it a failed start is an unhandled rejection
// and a silent blank screen. Plain on purpose: no app state exists
// yet, so an honest message and a reload are all there is to offer.
// After the boot resilience fix (Defect 35), the screen also shows
// what step failed and offers a way to share the diagnostics entry
// so the traveler can report the problem without the app.

import { getErrorLog, type ErrorLogEntry } from '../services/error-log';

/** Per step deadline budgets (boot resilience, Item 6 ruling b).
 *  Each named boot step gets its own timeout sized from what it does.
 *  When a step's budget expires it is treated the same as a throw:
 *  the step's Item treatment applies (degrade where it degrades,
 *  fail where it fails), and the timeout record names the step. */
export const STEP_DEADLINE_MS = {
  storeInit: 15_000,
  accountInit: 10_000,
  proInit: 5_000,
  vaultEngine: 10_000,
} as const;

/** Overall backstop: if anything outside the named steps hangs,
 *  boot still does not stall forever. Set higher than the sum of
 *  per step budgets to avoid racing a healthy but slow sequence. */
export const BOOT_DEADLINE_MS = 30_000;

/** Race a promise against a timeout. On expiry the returned promise
 *  rejects with an Error whose message names the step. */
export function withStepDeadline<T>(
  stepName: string,
  work: Promise<T>,
  ms: number,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(stepName + ' did not finish within ' + ms + ' ms'));
    }, ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

export function withBootDeadline<T>(
  work: Promise<T>,
  ms: number = BOOT_DEADLINE_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Boot did not finish within ' + ms + ' ms'));
    }, ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

/** Share text via the system share sheet when available, clipboard
 *  otherwise. Follows the pattern the Settings Diagnostics export
 *  already uses. */
async function shareOrCopy(text: string): Promise<void> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.share &&
      typeof navigator.share === 'function'
    ) {
      await navigator.share({ text });
      return;
    }
  } catch {
    // Share sheet dismissed or unavailable; fall through to clipboard.
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    }
  } catch {
    // Clipboard also unavailable; nothing more to try.
  }
}

export function renderBootFailure(
  root: HTMLElement,
  entry?: ErrorLogEntry,
): void {
  const stepDetail = entry
    ? '<p>' + escapeHtml(entry.message) + '</p>' +
      '<p>' + escapeHtml(entry.context) + '</p>'
    : '';
  const shareButton = entry
    ? '<button type="button" data-boot-share>Share diagnostics</button>'
    : '';
  root.innerHTML =
    '<div class="boot-failure" role="alert">' +
    '<h1>Improv Itinerary could not start</h1>' +
    stepDetail +
    '<p>Something went wrong while the app was opening. Reloading usually fixes it.</p>' +
    shareButton +
    '<button type="button" data-boot-retry>Reload the app</button>' +
    '</div>';
  root.querySelector('[data-boot-retry]')?.addEventListener('click', () => {
    window.location.reload();
  });
  if (entry) {
    root.querySelector('[data-boot-share]')?.addEventListener('click', () => {
      // Hand the whole error log in the same JSON shape
      // ErrorLog.exportText produces, so the recipient gets the
      // full context (the boot entry plus any earlier errors).
      void shareOrCopy(getErrorLog().exportText());
    });
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
