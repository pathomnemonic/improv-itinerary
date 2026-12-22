// Settings section for email forwarding: enable, copy the address,
// rotate, disable, and show the waiting count. Follows
// pro-settings.ts for tone and structure.
//
// Honesty rules for this copy: forwarding works without Pro.
// Basic email reading runs on the device. Cloud reading of an
// email is the existing Pro feature, invoked only by the
// traveler's tap.

import type { ProState } from '../services/pro';
import { createSupabaseClient } from '../services/supabase-client';

export interface EmailForwardingState {
  signedIn: boolean;
  token: string | null;
  enabled: boolean;
  waitingCount: number;
  domain: string;
  configured: boolean;
  pro: ProState | null;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const LOCK = '<span class="pro-lock" role="img" aria-label="Pro" title="Pro">\uD83D\uDD12</span> ';

/**
 * A domain counts as configured when it is set to a real value:
 * not undefined, not the empty string, and not the placeholder
 * example.com. Any other value is accepted without further
 * validation.
 */
export function isEmailDomainConfigured(domain: string | undefined): boolean {
  if (!domain) return false;
  if (domain === 'example.com') return false;
  return true;
}

export function emailForwardingSectionHtml(state: EmailForwardingState): string {
  const head =
    '<h2>Email forwarding</h2>' +
    '<p class="muted">Forward a booking confirmation to your private address and it shows up in the import hub, ready to review. Only the email body is read. Attachments including PDFs and images are discarded.</p>';

  if (!state.signedIn) {
    return head + '<p class="muted">Sign in with account sync on to use email forwarding.</p>';
  }

  if (!state.configured) {
    return head + '<p class="muted">Email forwarding is not available yet.</p>';
  }

  if (!state.token) {
    return (
      head +
      '<p><button type="button" class="btn-primary" data-action="email-enable">Enable email forwarding</button></p>' +
      '<p id="email-settings-status" class="muted" role="status"></p>'
    );
  }

  if (!state.enabled) {
    return (
      head +
      '<p class="muted">Email forwarding is turned off. Your address is no longer receiving mail.</p>' +
      '<p><button type="button" class="btn-primary" data-action="email-enable">Turn it back on</button></p>' +
      '<p id="email-settings-status" class="muted" role="status"></p>'
    );
  }

  const address = 'trip-' + state.token + '@in.' + state.domain;
  let body =
    head +
    '<p>Your forwarding address:</p>' +
    '<p><code id="email-address-display">' + esc(address) + '</code> ' +
    '<button type="button" class="btn-secondary btn-sm" data-action="email-copy-address">Copy</button></p>' +
    '<p id="email-settings-status" class="muted" role="status"></p>';

  if (state.waitingCount > 0) {
    body +=
      '<p>' + state.waitingCount + ' email' + (state.waitingCount === 1 ? '' : 's') + ' waiting. ' +
      '<a href="#/">Open the import hub</a> to review ' + (state.waitingCount === 1 ? 'it' : 'them') + '.</p>';
  }

  body +=
    '<p class="muted">Waiting emails are kept for seven days, then deleted.</p>';

  // Cloud reading state. A null Pro state means the account state
  // could not be read, which is the client side shape of the cloud
  // reader not being switched on; the parse service itself reports
  // not_configured at attempt time when the server key is absent.
  if (state.pro === null) {
    body += '<p class="muted">Forwarding is ready. Basic email reading runs on your device. The optional Pro cloud reader is not switched on yet.</p>';
  } else if (state.pro.active) {
    body += '<p class="muted">Pro is on, so cloud reading is available when the on device reader cannot find a booking.</p>';
  } else if (state.pro.signedIn) {
    body += '<p class="muted">' + LOCK + 'Cloud reading of forwarded emails is part of Pro. Without Pro, emails are read on this device only.</p>';
  }

  body +=
    '<details><summary>Address and account</summary>' +
    '<p><button type="button" class="btn-secondary" data-action="email-rotate">New address</button> ' +
    '<span class="muted">The old address stops working at once.</span></p>' +
    '<p><button type="button" class="btn-tertiary" data-action="email-disable">Disable forwarding</button> ' +
    '<button type="button" class="btn-tertiary" data-action="email-disable-delete">Disable and delete waiting emails</button></p>' +
    '</details>';

  return body;
}

export async function wireEmailForwardingSettings(root: HTMLElement, renderSettings: () => void): Promise<void> {
  const client = createSupabaseClient();
  if (!client) return;

  const status = root.querySelector('#email-settings-status') as HTMLElement | null;
  const setStatus = (msg: string): void => { if (status) status.textContent = msg; };

  // One in flight guard across the four RPC handlers: a second tap
  // while a call is running is ignored, so it cannot fire a second
  // call or a second re render.
  let inFlight = false;

  root.querySelector('[data-action="email-enable"]')?.addEventListener('click', () => {
    if (inFlight) return;
    inFlight = true;
    void (async () => {
      try {
        const { data, error } = await client.rpc('improv_email_enable');
        if (error) throw error;
        renderSettings();
      } catch (e) {
        setStatus('Could not enable forwarding. Try again.');
      } finally {
        inFlight = false;
      }
    })();
  });

  root.querySelector('[data-action="email-copy-address"]')?.addEventListener('click', () => {
    const display = root.querySelector('#email-address-display');
    if (!display) return;
    const addr = display.textContent ?? '';
    void navigator.clipboard.writeText(addr).then(
      () => setStatus('Copied.'),
      () => setStatus('Could not copy. Select the address and copy it by hand.'),
    );
  });

  root.querySelector('[data-action="email-rotate"]')?.addEventListener('click', () => {
    if (inFlight) return;
    if (!confirm('Get a new forwarding address? The old one stops working right away. Emails already waiting are not affected.')) return;
    inFlight = true;
    void (async () => {
      try {
        const { data, error } = await client.rpc('improv_email_rotate');
        if (error) throw error;
        renderSettings();
      } catch {
        setStatus('Could not create a new address. Try again.');
      } finally {
        inFlight = false;
      }
    })();
  });

  root.querySelector('[data-action="email-disable"]')?.addEventListener('click', () => {
    if (inFlight) return;
    inFlight = true;
    void (async () => {
      try {
        const { error } = await client.rpc('improv_email_disable', { p_delete_waiting: false });
        if (error) throw error;
        renderSettings();
      } catch {
        setStatus('Could not disable forwarding. Try again.');
      } finally {
        inFlight = false;
      }
    })();
  });

  root.querySelector('[data-action="email-disable-delete"]')?.addEventListener('click', () => {
    if (inFlight) return;
    if (!confirm('Disable forwarding and delete all waiting emails? This cannot be undone.')) return;
    inFlight = true;
    void (async () => {
      try {
        const { error } = await client.rpc('improv_email_disable', { p_delete_waiting: true });
        if (error) throw error;
        renderSettings();
      } catch {
        setStatus('Could not disable forwarding. Try again.');
      } finally {
        inFlight = false;
      }
    })();
  });
}

/**
 * Fetch the current forwarding state for the settings card.
 */
export async function getEmailForwardingState(pro: ProState | null): Promise<EmailForwardingState> {
  const client = createSupabaseClient();
  if (!client) {
    return { signedIn: false, token: null, enabled: false, waitingCount: 0, domain: '', configured: false, pro };
  }

  const { data: userData } = await client.auth.getUser();
  if (!userData?.user) {
    return { signedIn: false, token: null, enabled: false, waitingCount: 0, domain: '', configured: false, pro };
  }

  // Read the address row.
  const { data: addrRow } = await client
    .from('improv_email_addresses')
    .select('token, enabled')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  // Count waiting emails.
  let waitingCount = 0;
  if (addrRow?.token) {
    const { count } = await client
      .from('improv_email_inbox')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userData.user.id)
      .gt('expires_at', new Date().toISOString());
    waitingCount = count ?? 0;
  }

  // Domain from env.
  const env = import.meta.env;
  const domain = env.VITE_EMAIL_DOMAIN ?? 'example.com';
  const configured = isEmailDomainConfigured(env.VITE_EMAIL_DOMAIN as string | undefined);

  return {
    signedIn: true,
    token: addrRow?.token ?? null,
    enabled: addrRow?.enabled ?? false,
    waitingCount,
    domain,
    configured,
    pro,
  };
}
