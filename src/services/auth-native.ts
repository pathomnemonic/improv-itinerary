// Native wiring for sign in: the pieces that only exist inside the
// iOS and Android shell. On web everything here is a harmless no op.
//
// Three jobs:
// - Where OAuth and email links return to. On web that is the page
//   itself; in the shell it is the app's own scheme,
//   com.improvitinerary.app://auth, which is on the Supabase redirect
//   allow list. The shell receives the return as a deep link, and
//   services/auth.ts turns it into a session.
// - Opening the provider page. Google refuses sign in inside an
//   embedded web view, so in the shell the provider page opens in the
//   system browser (the Capacitor Browser plugin) and returns through
//   the scheme above. The plugin is registered by name, following the
//   bundled model bridge: nothing is bundled for web, and a shell
//   built without the plugin falls back to the plain redirect.
// - Sign in with Apple. On iOS the system sheet (the community
//   SignInWithApple plugin, installed by the native build) hands over
//   an identity token that services/auth.ts exchanges through
//   Supabase's signInWithIdToken, the same flow Language Dash uses.
//   Apple issues a native login to the app's bundle id, so the
//   project's Apple provider must list com.improvitinerary.app as a
//   client id before the exchange can succeed; that is a project
//   configuration step, not app code.

import { Capacitor, registerPlugin, WebPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

/** The app's bundle id, and the scheme its deep links use. */
export const APP_BUNDLE_ID = 'com.improvitinerary.app';
export const APP_SCHEME = 'com.improvitinerary.app';

/** Where sign in returns to inside the native shell. Allow listed. */
export const NATIVE_AUTH_REDIRECT = APP_SCHEME + '://auth';

/** True inside the installed iOS or Android app, false in a browser. */
export function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Which shell this is: 'ios', 'android', or 'web' for a browser. */
export function nativePlatform(): 'ios' | 'android' | 'web' {
  try {
    const p = Capacitor.getPlatform();
    return p === 'ios' || p === 'android' ? p : 'web';
  } catch {
    return 'web';
  }
}

/**
 * Where magic links, sign up confirmations, and OAuth return to: the
 * app scheme in the shell, the current page on web.
 */
export function authRedirectTo(): string {
  if (isNative()) return NATIVE_AUTH_REDIRECT;
  if (typeof window === 'undefined') return '';
  return window.location.origin + window.location.pathname;
}

export interface AuthLink {
  accessToken: string;
  refreshToken: string;
  type: string;
  code: string;
  error: string;
}

/**
 * Pull the session pieces out of a sign in return link such as
 * com.improvitinerary.app://auth#access_token=...&refresh_token=...
 * (implicit flow) or ...://auth?code=... (PKCE flow), or the error a
 * failed return carries. Links that are not this app's auth return,
 * or carry neither tokens, a code, nor an error, return null.
 */
export function parseAuthLink(url: string): AuthLink | null {
  if (typeof url !== 'string' || !url.startsWith(APP_SCHEME + '://')) return null;
  const rest = url.slice((APP_SCHEME + '://').length);

  // Require the host segment to be exactly 'auth' before reading any parameter.
  const hostEnd = rest.search(/[?#/]/);
  const host = hostEnd < 0 ? rest : rest.slice(0, hostEnd);
  if (host !== 'auth') return null;

  const params: Record<string, string> = {};
  const mark = rest.search(/[?#]/);
  if (mark >= 0) {
    for (const pair of rest.slice(mark + 1).split(/[&#?]/)) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      const key = eq < 0 ? pair : pair.slice(0, eq);
      const value = eq < 0 ? '' : pair.slice(eq + 1);
      try {
        params[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
      } catch {
        params[key] = value;
      }
    }
  }
  const error = params.error_description || params.error || '';
  if (!params.access_token && !params.code && !error) return null;
  return {
    accessToken: params.access_token || '',
    refreshToken: params.refresh_token || '',
    type: params.type || '',
    code: params.code || '',
    error,
  };
}

// --- The App plugin: deep link delivery -------------------------------

interface AppPlugin {
  addListener(
    eventName: 'appUrlOpen',
    listenerFunc: (event: { url: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'appStateChange',
    listenerFunc: (state: { isActive: boolean }) => void,
  ): Promise<PluginListenerHandle>;
  getLaunchUrl(): Promise<{ url: string } | undefined>;
}

class AppWeb extends WebPlugin implements AppPlugin {
  addListener(): Promise<PluginListenerHandle> {
    return Promise.resolve({ remove: () => Promise.resolve() });
  }
  getLaunchUrl(): Promise<{ url: string } | undefined> {
    return Promise.resolve(undefined);
  }
}

const AppNative = registerPlugin<AppPlugin>('App', {
  web: () => new AppWeb(),
});

/**
 * Call `handler` with every URL that opens the app, including the URL
 * the app was launched by (a sign in return that cold started it).
 * Native only; on web this registers nothing. Returns an unsubscribe.
 */
export function registerAuthDeepLinks(handler: (url: string) => void): () => void {
  if (!isNative()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let stopped = false;
  void AppNative.addListener('appUrlOpen', (event) => {
    if (!stopped && event?.url) handler(event.url);
  }).then((h) => {
    if (stopped) void h.remove();
    else handle = h;
  }).catch(() => {});
  void AppNative.getLaunchUrl()
    .then((launch) => {
      if (!stopped && launch?.url) handler(launch.url);
    })
    .catch(() => {});
  return () => {
    stopped = true;
    void handle?.remove();
  };
}

/**
 * Register a callback for app state changes (foreground / background).
 * On native, fires when the app moves between foreground and background.
 * On web, this is a no op (use visibilitychange instead).
 * Returns an unsubscribe function.
 */
export function registerAppStateChange(handler: (isActive: boolean) => void): () => void {
  if (!isNative()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let stopped = false;
  void AppNative.addListener('appStateChange', (state) => {
    if (!stopped) handler(state.isActive);
  }).then((h) => {
    if (stopped) void h.remove();
    else handle = h;
  }).catch(() => {});
  return () => {
    stopped = true;
    void handle?.remove();
  };
}

// --- The Browser plugin: the provider page in the system browser -----

interface BrowserPlugin {
  open(options: { url: string }): Promise<void>;
  close(): Promise<void>;
}

class BrowserWeb extends WebPlugin implements BrowserPlugin {
  open(): Promise<void> {
    return Promise.reject(new Error('Browser is native only'));
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

const BrowserNative = registerPlugin<BrowserPlugin>('Browser', {
  web: () => new BrowserWeb(),
});

/** True when the shell carries the Browser plugin. */
export function systemBrowserAvailable(): boolean {
  return isNative() && Capacitor.isPluginAvailable('Browser');
}

/** Open a provider page in the system browser sheet. */
export async function openInSystemBrowser(url: string): Promise<void> {
  await BrowserNative.open({ url });
}

/** Close the system browser sheet after a sign in return lands. */
export async function closeSystemBrowser(): Promise<void> {
  try {
    await BrowserNative.close();
  } catch {
    /* not open on this platform */
  }
}

// --- Sign in with Apple: the native sheet -----------------------------

interface SignInWithApplePlugin {
  authorize(options: {
    clientId: string;
    redirectURI: string;
    scopes: string;
    nonce: string;
  }): Promise<{
    response?: {
      identityToken?: string;
      authorizationCode?: string;
    };
  }>;
}

class SignInWithAppleWeb extends WebPlugin implements SignInWithApplePlugin {
  authorize(): Promise<never> {
    return Promise.reject(new Error('Sign in with Apple is native only'));
  }
}

const SignInWithAppleNative = registerPlugin<SignInWithApplePlugin>('SignInWithApple', {
  web: () => new SignInWithAppleWeb(),
});

/** Is the native Apple sheet available (the iOS app with the plugin)? */
export function nativeAppleAvailable(): boolean {
  return nativePlatform() === 'ios' && Capacitor.isPluginAvailable('SignInWithApple');
}

/** Did the traveler just close the Apple sheet? iOS reports 1001. */
export function isAppleCancel(error: unknown): boolean {
  const e = (error ?? {}) as { code?: unknown; message?: unknown };
  const text = String(e.code ?? e.message ?? '');
  return /1001|cancel/i.test(text);
}

function randomNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface AppleAuthorization {
  identityToken: string;
  /** The raw nonce; Apple was given its SHA 256 hash. */
  nonce: string;
  authorizationCode: string;
}

/**
 * Show the Apple sheet. Resolves with what Supabase needs: the identity
 * token and the raw nonce. Rejects on cancel (see isAppleCancel) or
 * when the plugin is missing.
 */
export async function authorizeWithApple(): Promise<AppleAuthorization> {
  const raw = randomNonce();
  const hashed = await sha256Hex(raw);
  const res = await SignInWithAppleNative.authorize({
    clientId: APP_BUNDLE_ID,
    redirectURI: '',
    scopes: 'email name',
    nonce: hashed,
  });
  const r = res?.response ?? {};
  if (!r.identityToken) throw new Error('Apple did not return a sign in.');
  return {
    identityToken: r.identityToken,
    nonce: raw,
    authorizationCode: r.authorizationCode ?? '',
  };
}
