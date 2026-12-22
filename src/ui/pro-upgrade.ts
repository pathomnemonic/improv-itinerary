// Pro upgrade card: the purchase surface for Improv Pro.
//
// Reachable from: settings (the show-upgrade action), and
// contextually at any Pro-gated feature boundary.
//
// Design: no banner, no nag. The traveler sees what Pro includes,
// the price, and can act or dismiss. The restore-purchases button
// is always visible (App Review requirement).
//
// The Stripe web checkout route is out of scope for this package
// (native first). On web the card says subscriptions are on the
// iOS app.

import type { ProController } from '../services/pro-controller';
import type { PurchaseProduct } from '../services/pro';
import { Capacitor } from '@capacitor/core';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function periodLabel(period: string): string {
  if (period.includes('Y') || period.includes('12M')) return 'year';
  return 'month';
}

function productCardHtml(product: PurchaseProduct): string {
  return (
    '<button class="pro-product-card" data-action="pro-purchase" data-product="' + esc(product.identifier) + '">' +
    '<span class="pro-product-title">' + esc(product.priceString) + ' / ' + periodLabel(product.period) + '</span>' +
    (product.trialDays > 0 ? '<span class="pro-product-trial">' + product.trialDays + ' day free trial</span>' : '') +
    '</button>'
  );
}

export function proUpgradeHtml(controller: ProController): string {
  const html = proUpgradeBody(controller);
  const notice = controller.notice;
  if (!notice || controller.state.active) return html;
  return html.replace('</section>', '<p class="pro-notice warn" role="alert">' + esc(notice) + '</p></section>');
}

function proUpgradeBody(controller: ProController): string {
  const state = controller.state;
  const status = controller.status;
  const products = controller.products;

  if (state.active) {
    const until = state.until
      ? '<p class="muted">Active until ' + new Date(state.until).toLocaleDateString() + '</p>'
      : '';
    return (
      '<section class="pro-upgrade"><h2>Improv Pro</h2>' +
      '<p>Pro is active on your account. Cloud reading is included.</p>' +
      until + '</section>'
    );
  }

  if (status === 'loading' || status === 'purchasing' || status === 'restoring') {
    const label =
      status === 'purchasing' ? 'Completing purchase…'
      : status === 'restoring' ? 'Restoring purchases…'
      : 'Loading…';
    return '<section class="pro-upgrade"><h2>Improv Pro</h2><p class="muted">' + label + '</p></section>';
  }

  if (!state.signedIn) {
    return (
      '<section class="pro-upgrade"><h2>Improv Pro</h2>' +
      '<p>Sign in to subscribe to Pro and unlock cloud reading.</p>' +
      '<p><button class="pro-restore-btn" data-action="pro-restore">Restore purchases</button></p></section>'
    );
  }

  // Signed in, not Pro: show products.
  // Only the iOS app sells Pro for now (see getIap); Android shows the same
  // plain note as the web instead of a plan list that never loads.
  const isNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  const isAndroidNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  if (!isNative) {
    return (
      '<section class="pro-upgrade"><h2>Improv Pro</h2>' +
      '<p>Unlock cloud reading: when neither the built-in rules nor an on-device model ' +
      'can read a pasted confirmation, cloud reading sends just that text to a cloud model to try again.</p>' +
      (isAndroidNative
        ? '<p class="muted">Subscriptions are not yet available on Android.</p>'
        : '<p class="muted">Subscriptions are available on the iOS app.</p>') +
      '<p><button class="pro-restore-btn" data-action="pro-restore">Restore purchases</button></p></section>'
    );
  }

  const productCards = products.length > 0
    ? products.map(productCardHtml).join('')
    : '<p class="muted">Loading plans…</p>';

  return (
    '<section class="pro-upgrade"><h2>Improv Pro</h2>' +
    '<p>Unlock cloud reading: when neither the built-in rules nor an on-device model ' +
    'can read a pasted confirmation, cloud reading sends just that text to a cloud model to try again.</p>' +
    '<div class="pro-products">' + productCards + '</div>' +
    '<p><button class="pro-restore-btn" data-action="pro-restore">Restore purchases</button></p>' +
    '<p class="muted pro-legal">Payment is charged to your Apple ID account at ' +
    'confirmation of purchase. Subscription automatically renews unless cancelled ' +
    'at least 24 hours before the end of the current period. Manage subscriptions ' +
    'in your device Settings, Apple ID, Subscriptions.</p></section>'
  );
}
