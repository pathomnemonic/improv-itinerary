import { describe, expect, it } from 'vitest';
import { emailForwardingSectionHtml, type EmailForwardingState } from '../src/ui/email-forwarding-settings';
import { SIGNED_OUT_PRO, type ProState } from '../src/services/pro';

const PRO_ACTIVE: ProState = { active: true, signedIn: true, until: '2028-01-01', plan: 'annual', source: 'ios' };
const PRO_INACTIVE: ProState = { active: false, signedIn: true, until: null, plan: null, source: null };

describe('email forwarding settings', () => {
  it('shows sign-in prompt when signed out', () => {
    const state: EmailForwardingState = { signedIn: false, token: null, enabled: false, waitingCount: 0, domain: 'example.com', pro: SIGNED_OUT_PRO };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Sign in with account sync on to use email forwarding');
    expect(html).not.toContain('data-action="email-enable"');
  });

  it('shows enable button when signed in with no address', () => {
    const state: EmailForwardingState = { signedIn: true, token: null, enabled: false, waitingCount: 0, domain: 'example.com', pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('data-action="email-enable"');
    expect(html).toContain('Enable email forwarding');
  });

  it('shows the full address when enabled', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'a'.repeat(32), enabled: true, waitingCount: 0, domain: 'example.com', pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('trip-' + 'a'.repeat(32) + '@in.example.com');
    expect(html).toContain('data-action="email-copy-address"');
    expect(html).toContain('data-action="email-rotate"');
  });

  it('shows waiting count with link to import hub', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'b'.repeat(32), enabled: true, waitingCount: 3, domain: 'example.com', pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('3 emails waiting');
    expect(html).toContain('Open the import hub');
  });

  it('shows seven day retention line', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'c'.repeat(32), enabled: true, waitingCount: 0, domain: 'example.com', pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('seven days');
  });

  it('says attachments including PDFs are discarded', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'd'.repeat(32), enabled: true, waitingCount: 0, domain: 'example.com', pro: null };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Attachments including PDFs and images are discarded');
  });

  it('no key: forwarding works, cloud reading shows as not switched on', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'e'.repeat(32), enabled: true, waitingCount: 0, domain: 'example.com', pro: null };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('Forwarding is ready');
    expect(html).toContain('The optional Pro cloud reader is not switched on yet');
  });

  it('Pro active: cloud reading is available', () => {
    const state: EmailForwardingState = { signedIn: true, token: 'f'.repeat(32), enabled: true, waitingCount: 0, domain: 'example.com', pro: PRO_ACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('cloud reading is available');
  });

  it('shows rotate behind confirmation text', () => {
    const state: EmailForwardingState = { signedIn: true, token: '0'.repeat(32), enabled: true, waitingCount: 0, domain: 'example.com', pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('The old address stops working at once');
    expect(html).toContain('data-action="email-rotate"');
  });

  it('shows disable and disable-delete actions', () => {
    const state: EmailForwardingState = { signedIn: true, token: '1'.repeat(32), enabled: true, waitingCount: 0, domain: 'example.com', pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('data-action="email-disable"');
    expect(html).toContain('data-action="email-disable-delete"');
  });

  it('shows disabled state with re-enable', () => {
    const state: EmailForwardingState = { signedIn: true, token: '2'.repeat(32), enabled: false, waitingCount: 0, domain: 'example.com', pro: PRO_INACTIVE };
    const html = emailForwardingSectionHtml(state);
    expect(html).toContain('forwarding is turned off');
    expect(html).toContain('Turn it back on');
  });
});
