// Settings section for cloud reading: tier 3 parsing (services/
// parse.ts), the app's one Pro feature. It is presented the way the
// fleet's other apps present a gated feature: the feature is named,
// what it does is stated plainly, and a traveler without Pro gets a
// small lock and one quiet line, never a banner or a nag.
// Dec 11 ruling: until a Pro purchase is confirmed for the person, the
// section is hidden completely (see cloudParseSectionHtml).
//
// Honesty rules for this copy: cloud reading costs real money per
// use, which is why it is the Pro feature; and it is not switched on
// in this build yet (the cloud side has no key configured), which
// the section says out loud rather than implying it already runs.

import type { ProState } from '../services/pro';

/**
 * Pro is not sold in this build, so nothing about it is shown until a Pro
 * purchase is confirmed for this person (`pro.active`). Signed out, signed
 * in without Pro, and still checking all return an empty string: no lock,
 * no "Pro" copy, no sign in nudge.
 */
export function cloudParseSectionHtml(pro: ProState | null): string {
  if (pro === null || !pro.active) return '';
  return (
    '<h2>Cloud reading</h2>' +
    '<p class="muted">When neither the built in rules nor a model on this device can read a pasted ' +
    'confirmation, cloud reading sends just that pasted text to a cloud model to try again. ' +
    'It is the one part of the app that costs money each time it runs, so it is a Pro feature.</p>' +
    '<p>Pro is on for your account, so cloud reading is included whenever it is switched on.</p>' +
    '<p class="muted">Cloud reading is not switched on in this build yet. Nothing you paste is sent anywhere until it is.</p>'
  );
}

/** The whole Settings card, or nothing at all while Pro is not confirmed. */
export function cloudParseCardHtml(pro: ProState | null): string {
  const body = cloudParseSectionHtml(pro);
  return body ? '<section class="card settings-card settings-card--cloud-parse">' + body + '</section>' : '';
}
