// The "is my stuff safe?" line. Travelers worry about one thing at the
// gate: will this work with no signal? This says, in three plain facts,
// where the data lives and whether it needs a connection. Sync is a
// draft today, so it never claims a sync that has not happened.

export interface SafeStatusInput {
  /** Result of navigator.onLine, or true when unknown. */
  online: boolean;
  /** ISO time of the last successful sync, or null when never synced. */
  lastSyncISO: string | null;
  nowISO: string;
}

export function safeStatusLine(input: SafeStatusInput): string {
  const parts = ['Saved on this phone', 'Works offline'];
  if (!input.online) parts.push('You are offline right now');
  else if (input.lastSyncISO) parts.push(syncedAgo(input.lastSyncISO, input.nowISO));
  return parts.join(' · ');
}

function syncedAgo(thenISO: string, nowISO: string): string {
  const mins = Math.max(0, Math.round((Date.parse(nowISO) - Date.parse(thenISO)) / 60000));
  if (!Number.isFinite(mins)) return 'Synced';
  if (mins < 1) return 'Synced just now';
  if (mins < 60) return 'Synced ' + mins + ' min ago';
  const hours = Math.round(mins / 60);
  if (hours < 24) return 'Synced ' + hours + ' h ago';
  return 'Synced ' + Math.round(hours / 24) + ' d ago';
}

export function safeStatusHtml(input: SafeStatusInput): string {
  const text = safeStatusLine(input).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return (
    '<p class="safe-status' +
    (input.online ? '' : ' safe-status--offline') +
    '" role="status"><span class="safe-status__dot" aria-hidden="true"></span>' +
    text +
    '</p>'
  );
}

export function currentOnline(): boolean {
  try {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  } catch {
    return true;
  }
}
