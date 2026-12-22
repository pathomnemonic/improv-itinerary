// The trip-proof drill: one honest answer to "will this trip work with no signal?". Pure: the caller
// hands in what the device reports. A check the device cannot answer says so (unknown) instead of
// passing. Nothing here changes the plan.
import type { CityReadiness } from './city-readiness';

export type ProofStatus = 'ok' | 'gap' | 'unknown';

export interface ProofCheck {
  id: 'shell' | 'guides' | 'maps' | 'tickets' | 'copy' | 'weather';
  label: string;
  status: ProofStatus;
  detail: string;
  /** Where the traveler goes to fix a gap. */
  fixRoute?: 'wallet' | 'trip';
}

export interface ProofInput {
  /** The app opens with no signal (an installed shell or a native build). null = cannot tell here. */
  offlineShell: boolean | null;
  cities: readonly CityReadiness[];
  /** Titles of live bookings with no confirmation number saved. */
  bookingsWithoutReference: readonly string[];
  bookingsTotal: number;
  /** When the app's own safety copy was last written. undefined = this device does not make one (web). */
  safetyCopyISO: string | null | undefined;
  /** Newest saved forecast, ms since epoch, or null when none is saved. */
  forecastFetchedAtMs: number | null;
  nowMs: number;
}

export interface ProofResult {
  checks: ProofCheck[];
  gapCount: number;
  unknownCount: number;
  /** 'proof' only when nothing is a gap; unknown checks are listed but never counted as passing. */
  verdict: 'proof' | 'gaps';
}

const DAY = 86_400_000;

export function tripProof(i: ProofInput): ProofResult {
  const checks: ProofCheck[] = [];

  checks.push(
    i.offlineShell === null
      ? { id: 'shell', label: 'The app opens with no signal', status: 'unknown', detail: 'This browser cannot say. Try airplane mode and open it.' }
      : i.offlineShell
        ? { id: 'shell', label: 'The app opens with no signal', status: 'ok', detail: 'Saved on this device.' }
        : { id: 'shell', label: 'The app opens with no signal', status: 'gap', detail: 'Open the app once with signal, then add it to your home screen.' },
  );

  const noGuide = i.cities.filter((c) => !c.essentials || (c.phrasesNeeded && !c.phrases));
  checks.push(
    i.cities.length === 0
      ? { id: 'guides', label: 'Safety guide and phrases for each city', status: 'unknown', detail: 'No cities to check yet.' }
      : noGuide.length === 0
        ? { id: 'guides', label: 'Safety guide and phrases for each city', status: 'ok', detail: 'Every city has its safety guide and phrases on this device.' }
        : { id: 'guides', label: 'Safety guide and phrases for each city', status: 'gap', detail: 'Missing for ' + list(noGuide.map((c) => c.city)) + '.', fixRoute: 'wallet' },
  );

  const noMap = i.cities.filter((c) => c.map !== true);
  checks.push(
    i.cities.length === 0
      ? { id: 'maps', label: 'Offline map for each city', status: 'unknown', detail: 'No cities to check yet.' }
      : noMap.length === 0
        ? { id: 'maps', label: 'Offline map for each city', status: 'ok', detail: 'Maps are downloaded for every city.' }
        : { id: 'maps', label: 'Offline map for each city', status: 'gap', detail: 'Not downloaded for ' + list(noMap.map((c) => c.city)) + '.', fixRoute: 'wallet' },
  );

  checks.push(
    i.bookingsTotal === 0
      ? { id: 'tickets', label: 'Confirmation numbers saved', status: 'unknown', detail: 'No bookings yet.' }
      : i.bookingsWithoutReference.length === 0
        ? { id: 'tickets', label: 'Confirmation numbers saved', status: 'ok', detail: 'Every booking has its number on this device.' }
        : { id: 'tickets', label: 'Confirmation numbers saved', status: 'gap', detail: 'No number saved for ' + list(i.bookingsWithoutReference) + '.', fixRoute: 'trip' },
  );

  if (i.safetyCopyISO === undefined) {
    checks.push({ id: 'copy', label: 'A safety copy of your trips', status: 'unknown', detail: 'This device does not keep one. Save a file from Your data.' });
  } else if (i.safetyCopyISO === null) {
    checks.push({ id: 'copy', label: 'A safety copy of your trips', status: 'gap', detail: 'None yet. The app writes one after you change a trip.' });
  } else {
    checks.push({ id: 'copy', label: 'A safety copy of your trips', status: 'ok', detail: 'Saved ' + ago(i.nowMs, Date.parse(i.safetyCopyISO)) + '.' });
  }

  if (i.forecastFetchedAtMs === null) {
    checks.push({ id: 'weather', label: 'A saved forecast', status: 'gap', detail: 'None saved. Open Today once with signal.' });
  } else if (i.nowMs - i.forecastFetchedAtMs > 3 * DAY) {
    checks.push({ id: 'weather', label: 'A saved forecast', status: 'gap', detail: 'The saved forecast is ' + ago(i.nowMs, i.forecastFetchedAtMs) + '. Open Today with signal to refresh it.' });
  } else {
    checks.push({ id: 'weather', label: 'A saved forecast', status: 'ok', detail: 'Saved ' + ago(i.nowMs, i.forecastFetchedAtMs) + '.' });
  }

  const gapCount = checks.filter((c) => c.status === 'gap').length;
  return { checks, gapCount, unknownCount: checks.filter((c) => c.status === 'unknown').length, verdict: gapCount === 0 ? 'proof' : 'gaps' };
}

function list(names: readonly string[]): string {
  const n = [...names];
  if (n.length <= 3) return n.join(', ').replace(/, ([^,]*)$/, n.length > 1 ? ' and $1' : ', $1');
  return n.slice(0, 2).join(', ') + ' and ' + (n.length - 2) + ' more';
}

function ago(nowMs: number, thenMs: number): string {
  const d = Math.max(0, nowMs - thenMs);
  if (d < 3_600_000) return 'a few minutes ago';
  if (d < DAY) return Math.round(d / 3_600_000) + ' hours ago';
  const days = Math.round(d / DAY);
  return days === 1 ? 'yesterday' : days + ' days ago';
}
