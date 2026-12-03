// The boot failure surface. main.ts renders this into #app when boot
// itself throws: without it a failed start is an unhandled rejection
// and a silent blank screen. Plain on purpose: no app state exists
// yet, so an honest message and a reload are all there is to offer.

/** How long boot may take before the failure surface replaces the
 * blank screen (pass 3 slice 19). A throw reaches main.ts's catch,
 * but a hang never does: a stalled WASM load or a wedged store init
 * leaves the traveler staring at nothing forever. The deadline
 * turns a hang into the same failure surface a throw produces. If
 * boot does finish after the deadline, its completion still stands:
 * the app renders over the failure surface, which is the honest
 * outcome for a slow but successful start. */
export const BOOT_DEADLINE_MS = 20_000;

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

export function renderBootFailure(root: HTMLElement): void {
  root.innerHTML =
    '<div class="boot-failure" role="alert">' +
    '<h1>Improv Itinerary could not start</h1>' +
    '<p>Something went wrong while the app was opening. Reloading usually fixes it.</p>' +
    '<button type="button" data-boot-retry>Reload the app</button>' +
    '</div>';
  root.querySelector('[data-boot-retry]')?.addEventListener('click', () => {
    window.location.reload();
  });
}
