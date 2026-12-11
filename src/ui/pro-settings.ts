// The Pro card in Settings: what Pro is, what it costs (the store's own price), how to buy it, restore
// it, manage it and cancel it. Always visible, never a nag: it is one quiet card the traveler can
// ignore. Every sentence that matters before paying (what it does, the price and cadence, that it
// renews, how to cancel) is on the card, next to the buy buttons, as Apple and Google require.
//
// Honesty rules: the card promises only what the build does (see core/pro-offer.ts PRO_BENEFITS);
// prices come from the store, never from this file; Pro reads as on only when the server says so.

import {
  PRO_BENEFITS,
  PRO_FREE_NOTE,
  renewalNote,
  storeName,
  type Platform,
  type PlanOption,
} from '../core/pro-offer';
import type { ProState } from '../services/pro';
import type { BuyResult, RestoreResult } from '../services/pro-purchases';

export interface ProCardModel {
  /** The server's answer; null while it is being read. */
  pro: ProState | null;
  platform: Platform;
  /** The store can sell Pro here (the installed iPhone or Android app). */
  canBuy: boolean;
  signedIn: boolean;
  /** Store prices; null when not loaded. */
  plans: PlanOption[] | null;
  plansFailed: boolean;
  /** The result of the last tap, in words; empty when none. */
  message: string;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function until(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

const LEGAL =
  '<p class="muted pro-legal"><a href="terms.html">Terms of use</a> · <a href="privacy.html">Privacy policy</a></p>';

function head(): string {
  return (
    '<h2>Improv Pro</h2><ul class="pro-benefits">' +
    PRO_BENEFITS.map((b) => '<li>' + esc(b) + '</li>').join('') +
    '</ul><p class="muted">' + esc(PRO_FREE_NOTE) + '</p>'
  );
}

function note(m: ProCardModel): string {
  return m.message ? '<p class="pro-message" role="status">' + esc(m.message) + '</p>' : '';
}

export function proCardHtml(m: ProCardModel): string {
  if (m.pro === null) return head() + '<p class="muted">Checking your Pro state…</p>';

  if (m.pro.active) {
    const store = storeName(m.pro.source, m.platform);
    const date = until(m.pro.until);
    let manage = '';
    if (m.canBuy && store !== null && ((m.pro.source === 'apple' && m.platform === 'ios') || (m.pro.source === 'google' && m.platform === 'android'))) {
      manage = '<button type="button" class="btn-secondary" data-action="pro-manage">Manage subscription</button> ';
    } else if (store !== null) {
      manage = '<p class="muted">You subscribed through the ' + esc(store) + '. Manage or cancel it there.</p>';
    }
    return (
      head() +
      '<p class="pro-status"><strong>Pro is on</strong>' + (date ? ' until ' + esc(date) : '') + '. Cloud reading is included.</p>' +
      '<p class="settings-actions">' + manage +
      (m.canBuy ? '<button type="button" class="btn-tertiary" data-action="pro-restore">Restore purchases</button>' : '') +
      '</p>' + note(m) + (m.canBuy ? LEGAL : '')
    );
  }

  if (!m.canBuy) {
    return (
      head() +
      '<p>Pro is bought in the Improv Itinerary app on iPhone or Android. Sign in here with the same account and Pro is on here too.</p>' +
      note(m)
    );
  }

  if (m.plansFailed || m.plans === null || m.plans.length === 0) {
    return (
      head() +
      '<p class="warn">The store could not be reached, so the prices cannot be shown. Check your connection and try again.</p>' +
      '<p class="settings-actions"><button type="button" class="btn-secondary" data-action="pro-reload">Try again</button> ' +
      '<button type="button" class="btn-tertiary" data-action="pro-restore">Restore purchases</button></p>' + note(m) + LEGAL
    );
  }

  const plans = m.plans
    .map((p, i) => {
      const detail = [p.perMonth, p.saving].filter((x): x is string => !!x).join(' · ');
      return (
        '<button type="button" class="' + (i === m.plans!.length - 1 ? 'btn-primary' : 'btn-secondary') + ' pro-plan" data-action="pro-buy" data-product="' + esc(p.id) + '">' +
        '<span class="pro-plan__name">' + esc(p.name) + '</span> ' +
        '<span class="pro-plan__price">' + esc(p.priceString) + ' per ' + p.cadence + '</span>' +
        (detail ? '<span class="pro-plan__detail muted"> ' + esc(detail) + '</span>' : '') +
        '</button>'
      );
    })
    .join(' ');
  return (
    head() +
    (m.signedIn ? '' : '<p class="muted">Pro belongs to your account, so it follows you to every device. Sign in first (Account, above), then choose a plan.</p>') +
    '<div class="pro-plans">' + plans + '</div>' +
    '<p class="settings-actions"><button type="button" class="btn-tertiary" data-action="pro-restore">Restore purchases</button></p>' +
    note(m) +
    '<p class="muted pro-renewal">' + esc(renewalNote(null, m.platform)) + '</p>' +
    LEGAL
  );
}

/** The whole Settings card. */
export function proCardSectionHtml(m: ProCardModel): string {
  return '<section class="card settings-card settings-card--pro" id="pro-card">' + proCardHtml(m) + '</section>';
}

const ACCOUNT_FIRST =
  'Sign in first (Account, above). Pro belongs to your account, so it follows you to every device.';
const UNCONFIRMED =
  'Your purchase went through, but we could not confirm it with our server yet. Nothing is lost: open Settings again in a moment, or tap Restore purchases.';
const OTHER_ACCOUNT =
  'That subscription belongs to a different account. Sign in with the account you subscribed with.';

/** The words for the result of a buy tap. */
export function buyMessage(r: BuyResult): string {
  switch (r.kind) {
    case 'active':
      return 'Pro is on. Thank you.';
    case 'needs-account':
      return ACCOUNT_FIRST;
    case 'cancelled':
      return 'No charge was made.';
    case 'pending':
      return 'Your purchase is waiting for approval. Pro turns on when it is approved.';
    case 'paid-unconfirmed':
      return UNCONFIRMED;
    case 'other-account':
      return OTHER_ACCOUNT;
    case 'failed':
      return r.message;
  }
}

/** The words for the result of a restore tap. */
export function restoreMessage(r: RestoreResult, platform: Platform): string {
  switch (r.kind) {
    case 'active':
      return 'Pro is back on for this account.';
    case 'needs-account':
      return ACCOUNT_FIRST;
    case 'nothing':
      return 'No Pro subscription was found for this ' + (platform === 'android' ? 'Google account' : 'Apple ID') + '.';
    case 'other-account':
      return OTHER_ACCOUNT;
    case 'unconfirmed':
      return UNCONFIRMED;
    case 'failed':
      return r.message;
  }
}
