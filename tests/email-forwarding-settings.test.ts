import { describe, expect, it } from 'vitest';
import { emailForwardingSectionHtml, isEmailDomainConfigured, type EmailForwardingState } from '../src/ui/email-forwarding-settings';
import { SIGNED_OUT_PRO, type ProState } from '../src/services/pro';

const PRO_ACTIVE: ProState = { active: true, signedIn: true, until: '2028-01-01', plan: 'annual', source: 'ios' };
const PRO_INACTIVE: ProState = { active: false, signedIn: true, until: null, plan: null, source: null };

/** A configured domain used by all tests that need the feature active. */
const CONFIGURED_DOMAIN = 'trips.example.org';

const NOT_AVAILABLE_TEXT = 'Email forwarding is not available yet';

const ACTION_NAMES = [
  'email-enable',
  'email-copy-address',
  'email-rotate',
  'email-disable',
  'email-disable-delete',
];

describe('email forwarding settings', () => {
  it('shows sign-in prompt when signed out', () => {
    const state: EmailForwardingState = { signedIn: false, token: null, enabled: false, waitingCount: 0, domain: 'example.com', configured: false, pro: SIGNED_OUT_PRO };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Sign in with account sync on to use email forwarding');
    expect(html).not.toContain('data-action="email-enable"');
  });

  it('shows enable button when signed in with no address', () => {
    const state: EmailForwardingState = { signedIn: true, token: null, enabled: false, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('data-action="email-enable"');
    expect(html).toContain('Enable email forwarding');
  });

  it('shows the full address when enabled', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'a'.repeat(32), enabled: true, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('trip-' + 'a'.repeat(32) + '@in.' + CONFIGURED_DOMAIN);
    expect(html).toContain('data-action="email-copy-address"');
    expect(html).toContain('data-action="email-rotate"');
  });

  it('shows waiting count with link to import hub', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'b'.repeat(32), enabled: true, waitingCount: 3, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('3 emails waiting');
    expect(html).toContain('Open the import hub');
  });

  it('shows seven day retention line', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'c'.repeat(32), enabled: true, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('seven days');
  });

  it('says attachments including PDFs are discarded', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'd'.repeat(32), enabled: true, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: null };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Attachments including PDFs and images are discarded');
  });

  it('no key: forwarding works, cloud reading shows as not switched on', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'e'.repeat(32), enabled: true, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: null };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Forwarding is ready');
    expect(html).toContain('The optional Pro cloud reader is not switched on yet');
  });

  it('Pro active: cloud reading is available', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'f'.repeat(32), enabled: true, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_ACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('cloud reading is available');
  });

  it('shows rotate behind confirmation text', () => {
    const state: EmailForwardingState = { signedIn: true, token: '0'.repeat(32), enabled: true, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('The old address stops working at once');
    expect(html).toContain('data-action="email-rotate"');
  });

  it('shows disable and disable-delete actions', () => {
    const state: EmailForwardingState = { signedIn: true, token: '1'.repeat(32), enabled: true, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('data-action="email-disable"');
    expect(html).toContain('data-action="email-disable-delete"');
  });

  it('shows disabled state with re-enable', () => {
    const state: EmailForwardingState = { signedIn: true, token: '2'.repeat(32), enabled: false, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('forwarding is turned off');
    expect(html).toContain('Turn it back on');
  });
});

describe('email forwarding gate: not configured', () => {
  // G1. Not configured (env unset) and no token.
  // Negative control: at head ed4b49e5 this state renders the Enable button.
  it('G1: not configured, no token — no actions, no address, shows not available', () => {
    const state: EmailForwardingState = { signedIn: true, token: null, enabled: false, waitingCount: 0, domain: 'example.com', configured: false, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain(NOT_AVAILABLE_TEXT);
    for (const action of ACTION_NAMES) {
      expect(html).not.toContain(`data-action="${action}"`);
    }
    expect(html).not.toContain('@in.');
  });

  // G2. Not configured and token present with forwarding enabled.
  // Negative control: at head ed4b49e5 this state renders the full address block.
  it('G2: not configured, token present and enabled — no address, no controls, shows not available', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'a'.repeat(32), enabled: true, waitingCount: 5, domain: 'example.com', configured: false, pro: PRO_ACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain(NOT_AVAILABLE_TEXT);
    for (const action of ACTION_NAMES) {
      expect(html).not.toContain(`data-action="${action}"`);
    }
    expect(html).not.toContain('@in.');
    expect(html).not.toContain('trip-');
  });

  it('G2b: not configured, token present and disabled — no re-enable control, shows not available', () => {
    const state: EmailForwardingState = { signedIn: true, token: '3'.repeat(32), enabled: false, waitingCount: 0, domain: 'example.com', configured: false, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain(NOT_AVAILABLE_TEXT);
    for (const action of ACTION_NAMES) {
      expect(html).not.toContain(`data-action="${action}"`);
    }
    expect(html).not.toContain('Turn it back on');
  });
});

describe('email forwarding gate: isEmailDomainConfigured', () => {
  // G3. The configured judgment: pin all four values.
  it('G3: undefined is not configured', () => {
    expect(isEmailDomainConfigured(undefined)).toBe(false);
  });

  it('G3: empty string is not configured', () => {
    expect(isEmailDomainConfigured('')).toBe(false);
  });

  it('G3: example.com is not configured', () => {
    expect(isEmailDomainConfigured('example.com')).toBe(false);
  });

  it('G3: a real domain is configured', () => {
    expect(isEmailDomainConfigured('trips.example.org')).toBe(true);
  });
});

describe('email forwarding gate: configured behavior unchanged', () => {
  // G4. With a real domain set, the section html for the no token, off,
  // and on states matches the behavior pinned by the carried tests at head.
  it('G4: configured, no token — shows enable button', () => {
    const state: EmailForwardingState = { signedIn: true, token: null, enabled: false, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('data-action="email-enable"');
    expect(html).toContain('Enable email forwarding');
  });

  it('G4: configured, off — shows turn it back on', () => {
    const state: EmailForwardingState = { signedIn: true, token: '4'.repeat(32), enabled: false, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Turn it back on');
    expect(html).toContain('data-action="email-enable"');
  });

  it('G4: configured, on — shows full address and all controls', () => {
    const state: EmailForwardingState = { signedIn: true, token: '5'.repeat(32), enabled: true, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('trip-' + '5'.repeat(32) + '@in.' + CONFIGURED_DOMAIN);
    expect(html).toContain('data-action="email-copy-address"');
    expect(html).toContain('data-action="email-rotate"');
    expect(html).toContain('data-action="email-disable"');
    expect(html).toContain('data-action="email-disable-delete"');
  });
});

describe('email forwarding gate: signed out unchanged', () => {
  // G6. The signed out state is unchanged: not signed in renders the sign
  // in line and no availability claim either way.
  it('G6: signed out with configured domain — sign in line, no availability claim', () => {
    const state: EmailForwardingState = { signedIn: false, token: null, enabled: false, waitingCount: 0, domain: CONFIGURED_DOMAIN, configured: true, pro: SIGNED_OUT_PRO };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Sign in with account sync on to use email forwarding');
    expect(html).not.toContain(NOT_AVAILABLE_TEXT);
    for (const action of ACTION_NAMES) {
      expect(html).not.toContain(`data-action="${action}"`);
    }
  });

  it('G6: signed out with unconfigured domain — sign in line, no availability claim', () => {
    const state: EmailForwardingState = { signedIn: false, token: null, enabled: false, waitingCount: 0, domain: 'example.com', configured: false, pro: SIGNED_OUT_PRO };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Sign in with account sync on to use email forwarding');
    expect(html).not.toContain(NOT_AVAILABLE_TEXT);
  });
});
