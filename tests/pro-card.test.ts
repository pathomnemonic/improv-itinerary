import { describe, expect, it } from 'vitest';
import { planOptions, PRO_BENEFITS, PRO_MONTHLY_ID, PRO_YEARLY_ID, type StoreProduct } from '../src/core/pro-offer';
import { buyMessage, proCardHtml, proCardSectionHtml, restoreMessage, type ProCardModel } from '../src/ui/pro-settings';
import type { ProState } from '../src/services/pro';

const monthly: StoreProduct = { id: PRO_MONTHLY_ID, title: 'm', price: 3.99, priceString: '$3.99', currencyCode: 'USD' };
const yearly: StoreProduct = { id: PRO_YEARLY_ID, title: 'y', price: 29.99, priceString: '$29.99', currencyCode: 'USD' };
const OFF: ProState = { active: false, signedIn: true, until: null, plan: null, source: null };
const ON: ProState = { active: true, signedIn: true, until: '2027-01-15T00:00:00Z', plan: 'pro', source: 'apple' };

const model = (over: Partial<ProCardModel> = {}): ProCardModel => ({
  pro: OFF,
  platform: 'ios',
  canBuy: true,
  signedIn: true,
  plans: planOptions([monthly, yearly]),
  plansFailed: false,
  message: '',
  ...over,
});

describe('Pro card', () => {
  it('is visible and buyable: a buy button per plan with the store price and cadence', () => {
    const html = proCardHtml(model());
    expect(html).toContain('Improv Pro');
    expect(html).toContain('data-action="pro-buy" data-product="' + PRO_MONTHLY_ID + '"');
    expect(html).toContain('data-action="pro-buy" data-product="' + PRO_YEARLY_ID + '"');
    expect(html).toContain('$3.99 per month');
    expect(html).toContain('$29.99 per year');
    expect(html).toContain('Save 37%');
  });

  it('carries everything required before paying: what it does, renewal, cancel, restore, terms, privacy', () => {
    const html = proCardHtml(model());
    expect(html).toContain('Cloud reading');
    expect(html).toContain('renews automatically');
    expect(html).toContain('Cancel any time');
    expect(html).toContain('data-action="pro-restore"');
    expect(html).toContain('href="terms.html"');
    expect(html).toContain('href="privacy.html"');
  });

  it('promises only what the build does: the benefit list is the product list', () => {
    expect(PRO_BENEFITS).toHaveLength(1);
    expect(PRO_BENEFITS[0]).toContain('Cloud reading');
    expect(proCardHtml(model())).toContain('Everything else stays free');
  });

  it('asks to sign in first when signed out, but still shows the plans', () => {
    const html = proCardHtml(model({ signedIn: false, pro: { ...OFF, signedIn: false } }));
    expect(html).toContain('Sign in first');
    expect(html).toContain('data-action="pro-buy"');
  });

  it('shows Pro on with the date, manage for the store it was bought in, and restore', () => {
    const html = proCardHtml(model({ pro: ON }));
    expect(html).toContain('Pro is on');
    expect(html).toContain('2027');
    expect(html).toContain('data-action="pro-manage"');
    expect(html).toContain('data-action="pro-restore"');
    expect(html).not.toContain('data-action="pro-buy"');
  });

  it('points a subscriber from the other store to that store, without a manage button', () => {
    const html = proCardHtml(model({ pro: { ...ON, source: 'google' } }));
    expect(html).toContain('Google Play');
    expect(html).not.toContain('data-action="pro-manage"');
  });

  it('on the web explains where Pro is bought and shows no buy button', () => {
    const html = proCardHtml(model({ canBuy: false, platform: 'web' }));
    expect(html).toContain('iPhone or Android');
    expect(html).not.toContain('data-action="pro-buy"');
  });

  it('shows Pro on, on the web, with no store buttons', () => {
    const html = proCardHtml(model({ canBuy: false, platform: 'web', pro: ON }));
    expect(html).toContain('Pro is on');
    expect(html).not.toContain('pro-restore');
  });

  it('says plainly when the store cannot be reached, with a retry and restore', () => {
    const html = proCardHtml(model({ plans: null, plansFailed: true }));
    expect(html).toContain('could not be reached');
    expect(html).toContain('data-action="pro-reload"');
    expect(html).toContain('data-action="pro-restore"');
    expect(html).not.toContain('data-action="pro-buy"');
  });

  it('shows a checking state while the server read is out, never a false Pro', () => {
    const html = proCardHtml(model({ pro: null }));
    expect(html).toContain('Checking your Pro state');
    expect(html).not.toContain('Pro is on');
  });

  it('escapes the message and the store text', () => {
    const html = proCardHtml(model({ message: '<b>x</b>', plans: planOptions([{ ...monthly, priceString: '<i>$3</i>' }]) }));
    expect(html).not.toContain('<b>x</b>');
    expect(html).not.toContain('<i>$3</i>');
  });

  it('wraps the card in a Settings section with a stable id for its handlers', () => {
    expect(proCardSectionHtml(model())).toContain('id="pro-card"');
  });
});

describe('Pro card messages', () => {
  it('has words for every buy result', () => {
    expect(buyMessage({ kind: 'active', state: ON })).toContain('Pro is on');
    expect(buyMessage({ kind: 'needs-account' })).toContain('Sign in first');
    expect(buyMessage({ kind: 'cancelled' })).toContain('No charge');
    expect(buyMessage({ kind: 'pending' })).toContain('approval');
    expect(buyMessage({ kind: 'paid-unconfirmed', error: 'network' })).toContain('Restore purchases');
    expect(buyMessage({ kind: 'other-account' })).toContain('different account');
    expect(buyMessage({ kind: 'failed', message: 'Nope' })).toBe('Nope');
  });

  it('has words for every restore result, naming the right store account', () => {
    expect(restoreMessage({ kind: 'nothing' }, 'ios')).toContain('Apple ID');
    expect(restoreMessage({ kind: 'nothing' }, 'android')).toContain('Google account');
    expect(restoreMessage({ kind: 'active', state: ON }, 'ios')).toContain('back on');
    expect(restoreMessage({ kind: 'unconfirmed', error: 'network' }, 'ios')).toContain('Restore purchases');
    expect(restoreMessage({ kind: 'other-account' }, 'ios')).toContain('different account');
    expect(restoreMessage({ kind: 'needs-account' }, 'ios')).toContain('Sign in first');
    expect(restoreMessage({ kind: 'failed', message: 'x' }, 'ios')).toBe('x');
  });
});
