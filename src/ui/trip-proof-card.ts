// The trip-proof drill card on the Trip tab: one button, an honest list. Gathers only what this
// device can report; a check it cannot answer is shown as such, never as a pass.
import { tripProof, type ProofInput, type ProofResult } from '../core/trip-proof';

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const MARK = { ok: '\u2713', gap: '!', unknown: '?' } as const;

export function tripProofHtml(r: ProofResult, offlineNow: boolean): string {
  const head =
    r.verdict === 'proof'
      ? '<p class="trip-proof__verdict trip-proof__verdict--ok" role="status">Nothing is missing.' + (r.unknownCount ? ' ' + r.unknownCount + ' thing' + (r.unknownCount === 1 ? '' : 's') + ' this device cannot check.' : '') + '</p>'
      : '<p class="trip-proof__verdict" role="status">' + r.gapCount + ' thing' + (r.gapCount === 1 ? '' : 's') + ' to fix before you go.</p>';
  const rows = r.checks
    .map(
      (c) =>
        '<li class="trip-proof__row trip-proof__row--' + c.status + '"><span class="trip-proof__mark" aria-hidden="true">' + MARK[c.status] + '</span>' +
        '<span class="trip-proof__text"><span class="trip-proof__label">' + esc(c.label) + '</span>' +
        '<span class="muted trip-proof__detail">' + esc(c.detail) + '</span></span>' +
        (c.status === 'gap' && c.fixRoute ? '<a class="btn-tertiary" href="#/' + (c.fixRoute === 'wallet' ? 'kit' : 'trip') + '">Fix</a>' : '') + '</li>',
    )
    .join('');
  const live = offlineNow
    ? '<p class="trip-proof__live" role="status">You are offline right now and this screen still opened. That is the proof.</p>'
    : '<p class="muted trip-proof__live">For the real test, switch on airplane mode and open this screen again.</p>';
  return head + '<ul class="plain trip-proof__list">' + rows + '</ul>' + live;
}

export function mountTripProof(host: HTMLElement, gather: () => Promise<ProofInput>): void {
  host.innerHTML =
    '<section class="card hub-card trip-proof"><h2>Will it work with no signal?</h2>' +
    '<p class="muted">A quick drill: guides, maps, confirmation numbers, a safety copy and the forecast, checked on this device.</p>' +
    '<p><button type="button" class="btn-secondary" data-trip-proof-run>Run the drill</button></p>' +
    '<div class="trip-proof__out"></div></section>';
  const out = host.querySelector<HTMLElement>('.trip-proof__out')!;
  host.querySelector<HTMLButtonElement>('[data-trip-proof-run]')!.addEventListener('click', () => {
    void gather()
      .then((input) => {
        out.innerHTML = tripProofHtml(tripProof(input), typeof navigator !== 'undefined' && navigator.onLine === false);
      })
      .catch(() => {
        out.innerHTML = '<p class="muted" role="status">Could not read this device just now.</p>';
      });
  });
}
