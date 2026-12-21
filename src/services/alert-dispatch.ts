// Alert dispatch. The one delivery path for planned alerts
// (core/alerts.ts): each candidate goes out through the existing
// NotifyService (services/capabilities.ts) and is recorded as sent in
// the repo only after its notify call succeeds, so a candidate is
// never marked sent without having been sent, and a failure on one
// candidate never loses the others. Candidates whose dedupeKey the
// repo already holds are skipped without a notify call.

import type { AlertCandidate } from '../core/alerts';
import { ACTION_TYPE_ALERT, type NotifyService } from './capabilities';
import type { Repo } from './repo';

/**
 * Send every not yet sent candidate, in order, and return the ones
 * actually sent. A candidate whose notify call throws is left unmarked
 * (a later dispatch can retry it) and does not block the rest.
 *
 * Repo failures never reject this dispatch (the Today caller fires it
 * with `void`, so a rejection would surface as an unhandled rejection):
 * if the sent record cannot be read, the dispatch aborts sending
 * nothing, since without the record a send could duplicate an alert
 * already sent; if recording one candidate fails, that candidate was
 * still notified, so it counts as sent for this call, is deduped
 * locally for the rest of the call, and does not block the rest (a
 * later dispatch may duplicate it if the record is still unwritable,
 * which is the honest cost of a broken store).
 */
export async function dispatchAlerts(
  notify: NotifyService,
  repo: Repo,
  tripId: string,
  candidates: AlertCandidate[],
): Promise<AlertCandidate[]> {
  let alreadySent: Set<string>;
  try {
    alreadySent = new Set<string>(await repo.listAlertSent(tripId));
  } catch {
    return [];
  }
  const sent: AlertCandidate[] = [];
  for (const candidate of candidates) {
    if (alreadySent.has(candidate.dedupeKey)) continue;
    try {
      await notify.notify({
        title: candidate.title,
        body: candidate.body,
        ...(candidate.atISO ? { atISO: candidate.atISO } : {}),
        // Tapping the alert, or its Open today button, lands on today's plan.
        route: '#/trip/' + tripId + '/today',
        actionTypeId: ACTION_TYPE_ALERT,
      });
    } catch {
      continue;
    }
    try {
      await repo.markAlertSent(tripId, candidate.dedupeKey);
    } catch {
      // Notified but not recorded; see the header note.
    }
    alreadySent.add(candidate.dedupeKey);
    sent.push(candidate);
  }
  return sent;
}
