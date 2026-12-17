// Settings section for cloud reading: tier 3 parsing (services/
// parse.ts), the app's one Pro feature. It is presented the way the
// fleet's other apps present a gated feature: the feature is named,
// what it does is stated plainly, and a traveler without Pro gets a
// small lock and one quiet line, never a banner or a nag.
//
// Honesty rules for this copy: cloud reading costs real money per
// use, which is why it is the Pro feature; and it is not switched on
// in this build yet (the cloud side has no key configured), which
// the section says out loud rather than implying it already runs.

import type { ProState } from '../services/pro';

const LOCK = '<span class="pro-lock" role="img" aria-label="Pro" title="Pro">🔒</span> ';

export function cloudParseSectionHtml(pro: ProState | null): string {
  const head =
    '<h2>Cloud reading</h2>' +
    '<p class="muted">When neither the built in rules nor a model on this device can read a pasted ' +
    'confirmation, cloud reading sends just that pasted text to a cloud model to try again. ' +
    'It is the one part of the app that costs money each time it runs, so it is a Pro feature.</p>';
  if (pro === null) {
    return head + '<p class="muted">Checking your Pro state…</p>';
  }
  if (pro.active) {
    return (
      head +
      '<p>Pro is on for your account, so cloud reading is included whenever it is switched on.</p>' +
      '<p class="muted">Cloud reading is not switched on in this build yet. Nothing you paste is sent anywhere until it is.</p>'
    );
  }
  if (pro.signedIn) {
    return (
      head +
      '<p>' +
      LOCK +
      'Cloud reading is part of Pro. Your account does not have Pro, so pasted text is read on this device only.</p>' +
      '<p class="muted">Cloud reading is not switched on in this build yet, for anyone. Nothing you paste is sent anywhere.</p>' +
      '<p><button class="pro-inline-upgrade-btn" data-action="show-upgrade">See Pro plans</button></p>'
    );
  }
  return (
    head +
    '<p>' +
    LOCK +
    'Cloud reading is part of Pro. Sign in with account sync on to use it.</p>' +
    '<p class="muted">Cloud reading is not switched on in this build yet, for anyone. Nothing you paste is sent anywhere.</p>'
  );
}
