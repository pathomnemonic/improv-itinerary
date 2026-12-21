// "A newer version is ready": the build stamps an id into the app and
// into version.json beside it. On open, on returning to the app and
// hourly, the app reads version.json (never cached). A different id means
// this copy is old, and a quiet banner offers a refresh that clears the
// caches first so the new files really load. Silent when offline, when
// the file is absent (dev server, native bundle) or when ids match.

declare const __BUILD_ID__: string;

export const UPDATE_BANNER_ID = 'update-banner';
const HOUR = 60 * 60 * 1000;

export function currentBuildId(): string {
  return typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : '';
}

/** True when the served id exists and differs from the running one. */
export function isNewerBuild(running: string, served: unknown): boolean {
  return running !== '' && typeof served === 'string' && served !== '' && served !== running;
}

export async function fetchServedBuild(fetcher: typeof fetch = fetch): Promise<string | null> {
  try {
    const url = new URL('version.json', document.baseURI);
    url.searchParams.set('t', String(Date.now()));
    const res = await fetcher(url.toString(), { cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as { build?: unknown };
    return typeof body.build === 'string' ? body.build : null;
  } catch {
    return null;
  }
}

export async function refreshToLatest(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      // Place photos are the traveler's downloads, not app files.
      await Promise.all(keys.filter((k) => !/photo|commons/i.test(k)).map((k) => caches.delete(k)));
    }
  } catch {
    /* reload anyway */
  }
  const url = new URL(location.href);
  url.searchParams.set('v', String(Date.now()));
  location.replace(url.toString());
}

function showBanner(): void {
  if (document.getElementById(UPDATE_BANNER_ID)) return;
  const bar = document.createElement('div');
  bar.id = UPDATE_BANNER_ID;
  bar.className = 'update-banner';
  bar.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = 'A newer version is ready.';
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'update-banner__go';
  go.textContent = 'Refresh';
  go.addEventListener('click', () => void refreshToLatest());
  const later = document.createElement('button');
  later.type = 'button';
  later.className = 'update-banner__later';
  later.setAttribute('aria-label', 'Not now');
  later.textContent = '×';
  later.addEventListener('click', () => bar.remove());
  bar.append(text, go, later);
  document.body.appendChild(bar);
}

let updateChecksStarted = false;

export function startUpdateChecks(): void {
  // A boot retry calls this again; one timer and one listener is enough.
  if (updateChecksStarted) return;
  updateChecksStarted = true;
  const running = currentBuildId();
  if (running === '' || typeof document === 'undefined') return;
  const check = async (): Promise<void> => {
    if (document.getElementById(UPDATE_BANNER_ID)) return;
    if (isNewerBuild(running, await fetchServedBuild())) showBanner();
  };
  void check();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  setInterval(() => void check(), HOUR);
}
