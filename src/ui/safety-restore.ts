// First-run offer when the trip database is empty but the app's own folder holds a recent copy:
// the plain case is the phone clearing the app's storage. Restoring is additive and one tap.

import type { SafetyCopyInfo } from '../services/safety-copy';

export function safetyRestoreHtml(info: SafetyCopyInfo): string {
  const when = info.createdISO ? new Date(info.createdISO).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : 'recently';
  const trips = info.trips === 1 ? '1 trip' : info.trips + ' trips';
  return (
    '<main class="onboarding safety-restore"><p class="onboarding__brand">Improv Itinerary</p>' +
    '<section class="card onboarding__card"><h1 class="onboarding__title">Your trips are still here</h1>' +
    '<p class="onboarding__body">This phone cleared the app\u2019s storage, but a saved copy from ' + when + ' was kept: ' + trips + '. Bring them back?</p>' +
    '<p class="safety-restore__status muted" role="status"></p>' +
    '<p class="onboarding__actions"><button type="button" class="btn-primary" data-safety="restore">Restore my trips</button> ' +
    '<button type="button" class="btn-tertiary" data-safety="skip">Start fresh instead</button></p></section></main>'
  );
}

export function wireSafetyRestore(
  root: ParentNode,
  deps: { restore: () => Promise<{ ok: true } | { ok: false; reason: string }>; done: () => void; skip: () => void },
): void {
  const status = root.querySelector('.safety-restore__status') as HTMLElement | null;
  const restore = root.querySelector('[data-safety="restore"]') as HTMLButtonElement | null;
  restore?.addEventListener('click', () => {
    restore.disabled = true;
    void (async () => {
      try {
        const r = await deps.restore();
        if (r.ok) return deps.done();
        if (status) status.textContent = r.reason;
      } catch {
        if (status) status.textContent = 'That did not complete. Nothing was changed. You can try again.';
      }
      restore.disabled = false;
    })();
  });
  root.querySelector('[data-safety="skip"]')?.addEventListener('click', deps.skip);
}
