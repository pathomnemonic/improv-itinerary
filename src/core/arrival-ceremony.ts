// B3: arriving in a city, its skyline rises into place once. Pure rule for
// whether this arrival gets the ceremony; the seen list is the caller's to keep
// (device local), so reopening the app on the same arrival is calm.

export function arrivalKey(tripId: string, city: string): string {
  return tripId + '|' + city.trim().toLowerCase();
}

export function shouldRise(opts: { arrivalActive: boolean; key: string; seen: readonly string[] }): boolean {
  return opts.arrivalActive && !opts.seen.includes(opts.key);
}

export function markSeen(seen: readonly string[], key: string, cap = 40): string[] {
  const next = seen.includes(key) ? [...seen] : [...seen, key];
  return next.slice(-cap);
}
