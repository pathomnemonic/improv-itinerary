import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import {
  authRedirectTo,
  authorizeWithApple,
  closeSystemBrowser,
  isAppleCancel,
  isNative,
  nativeAppleAvailable,
  openInSystemBrowser,
  parseAuthLink,
  registerAuthDeepLinks,
  systemBrowserAvailable,
} from './auth-native';

// The sign in capability behind one owned interface. The UI and the sync
// layer only ever see this interface, so the provider is replaceable.
export interface AuthUser {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  provider: string | null;
}

/**
 * What "Delete my account" ended with. Account deletion is siloed per app: 'deleted' means the shared sign in
 * went too (no other app used it); 'kept-shared' means another app still uses it, so only this app's data and
 * membership were removed; 'kept-needs-apple' means Apple's link could not be revoked, so the sign in was kept.
 */
export type AccountDeletionOutcome = 'deleted' | 'kept-shared' | 'kept-needs-apple';

export type AuthListener = (user: AuthUser | null) => void;

export interface AuthService {
  init(): Promise<void>;
  currentUser(): AuthUser | null;
  signInWithMagicLink(email: string): Promise<void>;
  signInWithPassword(email: string, password: string): Promise<void>;
  signUpWithPassword(email: string, password: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  signInWithApple(): Promise<void>;
  /**
   * Finish a sign in from a return link that opened the app (the
   * native shell's deep link). Resolves true when the URL was an auth
   * return and has been consumed, false when it was not ours.
   */
  handleAuthRedirect(url: string): Promise<boolean>;
  signOut(): Promise<void>;
  /** Delete this app's server side data for the signed in user (the
   *  daybench.delete_my_app_data function), then sign out. Optional so
   *  builds without accounts stay valid. */
  /** Delete this app's data and membership; the shared sign in too when no other app uses it. */
  deleteMyAppData?(): Promise<AccountDeletionOutcome>;
  onAuthStateChange(listener: AuthListener): () => void;
}

// How created_by is filled in. Callers do not read a fixed local id and do
// not read the auth service directly; they ask for the current user id.
export interface CreatedByProvider {
  createdBy(): string;
}

// Matches the AUTHOR constant the local app already stamps on records
// before accounts existed.
export const LOCAL_AUTHOR = 'local';

export class AuthCreatedByProvider implements CreatedByProvider {
  constructor(private readonly auth: AuthService) {}

  createdBy(): string {
    return this.auth.currentUser()?.id ?? LOCAL_AUTHOR;
  }
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function toAuthUser(user: User): AuthUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const app = (user.app_metadata ?? {}) as Record<string, unknown>;
  return {
    id: user.id,
    email: user.email ?? null,
    displayName: str(meta.full_name) ?? str(meta.name),
    avatarUrl: str(meta.avatar_url),
    provider: str(app.provider),
  };
}

function sameUser(a: AuthUser | null, b: AuthUser | null): boolean {
  return (
    a?.id === b?.id &&
    a?.email === b?.email &&
    a?.displayName === b?.displayName &&
    a?.avatarUrl === b?.avatarUrl &&
    a?.provider === b?.provider
  );
}

export interface SupabaseAuthOptions {
  client: SupabaseClient;
  // Where magic links, confirmations, and OAuth return to. Defaults to
  // the platform return: the app scheme in the native shell, the
  // current page on web (services/auth-native).
  redirectTo?: string;
  // Platform seams, injectable for tests. Default to services/auth-native.
  isNative?: () => boolean;
  systemBrowserAvailable?: () => boolean;
  openExternal?: (url: string) => Promise<void>;
  closeExternal?: () => Promise<void>;
  nativeAppleAvailable?: () => boolean;
  authorizeWithApple?: () => Promise<{ identityToken: string; nonce: string; authorizationCode?: string }>;
  isAppleCancel?: (error: unknown) => boolean;
  registerDeepLinks?: (handler: (url: string) => void) => () => void;
}

export class SupabaseAuthService implements AuthService {
  private client: SupabaseClient;
  private redirectTo: string;
  private readonly native: Required<
    Pick<
      SupabaseAuthOptions,
      | 'isNative'
      | 'systemBrowserAvailable'
      | 'openExternal'
      | 'closeExternal'
      | 'nativeAppleAvailable'
      | 'authorizeWithApple'
      | 'isAppleCancel'
      | 'registerDeepLinks'
    >
  >;
  private user: AuthUser | null = null;
  private listeners = new Set<AuthListener>();
  private unsubscribe: (() => void) | null = null;
  private unregisterDeepLinks: (() => void) | null = null;
  private ready: Promise<void> | null = null;

  constructor(options: SupabaseAuthOptions) {
    this.client = options.client;
    this.redirectTo = options.redirectTo ?? authRedirectTo();
    this.native = {
      isNative: options.isNative ?? isNative,
      systemBrowserAvailable: options.systemBrowserAvailable ?? systemBrowserAvailable,
      openExternal: options.openExternal ?? openInSystemBrowser,
      closeExternal: options.closeExternal ?? closeSystemBrowser,
      nativeAppleAvailable: options.nativeAppleAvailable ?? nativeAppleAvailable,
      authorizeWithApple: options.authorizeWithApple ?? authorizeWithApple,
      isAppleCancel: options.isAppleCancel ?? isAppleCancel,
      registerDeepLinks: options.registerDeepLinks ?? registerAuthDeepLinks,
    };
  }

  init(): Promise<void> {
    if (!this.ready) {
      this.ready = this.start();
      // A failed start must not poison the service for the session
      // (the KeyVault pattern in vault-crypto.ts): clear the cached
      // promise on rejection so a later init can retry.
      this.ready.catch(() => {
        this.ready = null;
      });
    }
    return this.ready;
  }

  private async start(): Promise<void> {
    // A retry after a failed start must not stack a second auth
    // state subscription on top of the one the failed attempt
    // registered before it threw (pass 3 slice 19): init() clears
    // the cached promise so start() runs again, and without this
    // cleanup the first subscription leaks, firing applySession
    // twice for every auth event for the rest of the session.
    // Release any leftovers first, and if this attempt fails
    // partway, release what it registered before the rejection
    // reaches init(). Listeners are not touched: they belong to
    // the service's consumers, not to an attempt.
    this.releaseStartRegistrations();
    try {
      const { data, error } = await this.client.auth.getSession();
      this.applySession(error ? null : data.session);
      this.unsubscribe = this.client.auth
        .onAuthStateChange((_event, session) => {
          this.applySession(session);
        })
        .data.subscription.unsubscribe;
      // Sign in returns that open the app (the native scheme) land here;
      // on web the client reads the return from the page URL itself.
      this.unregisterDeepLinks = this.native.registerDeepLinks((url) => {
        void this.handleAuthRedirect(url).catch(() => {
          // A failed return leaves the traveler signed out on the
          // Settings screen, where every method can simply be retried.
        });
      });
    } catch (err) {
      this.releaseStartRegistrations();
      throw err;
    }
  }

  private releaseStartRegistrations(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.unregisterDeepLinks?.();
    this.unregisterDeepLinks = null;
  }

  currentUser(): AuthUser | null {
    return this.user;
  }

  async signInWithMagicLink(email: string): Promise<void> {
    const trimmed = email.trim();
    if (!trimmed) throw new Error('Email is required');
    const { error } = await this.client.auth.signInWithOtp({
      email: trimmed,
      options: { emailRedirectTo: this.redirectTo, shouldCreateUser: true },
    });
    if (error) throw error;
  }

  async signInWithPassword(email: string, password: string): Promise<void> {
    const trimmed = email.trim();
    if (!trimmed) throw new Error('Email is required');
    if (!password) throw new Error('Password is required');
    // Give a failed boot init one more chance to register the auth listener.
    await this.init().catch(() => undefined);
    const { data, error } = await this.client.auth.signInWithPassword({
      email: trimmed,
      password,
    });
    if (error) throw error;
    // Apply the returned session directly, so a sign in is seen even when
    // no auth subscription exists (debug pass M11).
    if (data?.session) this.applySession(data.session);
  }

  async signUpWithPassword(email: string, password: string): Promise<void> {
    const trimmed = email.trim();
    if (!trimmed) throw new Error('Email is required');
    if (!password) throw new Error('Password is required');
    const { data, error } = await this.client.auth.signUp({
      email: trimmed,
      password,
      options: { emailRedirectTo: this.redirectTo },
    });
    if (error) throw error;
    // Supabase answers an already registered email, when confirmation
    // is required, with a user whose identities array is empty and no
    // session, and no error: deliberately indistinguishable at the
    // error level from a fresh signup, for which no confirmation mail
    // is ever sent. Surface it distinctly so the traveler is not told
    // to check an inbox that stays empty.
    if (
      data.user &&
      !data.session &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      throw new Error('That email already has an account. Sign in with it instead.');
    }
  }

  async signInWithGoogle(): Promise<void> {
    await this.signInWithOAuth('google', {
      queryParams: { access_type: 'offline', prompt: 'consent' },
    });
  }

  async signInWithApple(): Promise<void> {
    // On iOS the system sheet signs in natively and Supabase exchanges
    // the identity token; everywhere else Apple runs as a web OAuth
    // flow like Google's. The native exchange needs the app's bundle
    // id in the project's Apple client id list (project configuration,
    // services/auth-native); until then the server refuses the token
    // and the error surfaces in Settings like any other.
    if (this.native.nativeAppleAvailable()) {
      let granted: { identityToken: string; nonce: string };
      try {
        granted = await this.native.authorizeWithApple();
      } catch (e) {
        if (this.native.isAppleCancel(e)) return;
        throw e;
      }
      const { error } = await this.client.auth.signInWithIdToken({
        provider: 'apple',
        token: granted.identityToken,
        nonce: granted.nonce,
      });
      if (error) throw error;
      return;
    }
    await this.signInWithOAuth('apple');
  }

  /**
   * One OAuth flow for Google and Apple. On web the client redirects
   * the page. In the native shell the provider page must open in the
   * system browser (Google refuses embedded web views), so the call
   * asks Supabase for the provider URL and opens it there; the return
   * comes back through the app scheme and handleAuthRedirect.
   */
  private async signInWithOAuth(
    provider: 'google' | 'apple',
    extra?: { queryParams?: Record<string, string> },
  ): Promise<void> {
    if (this.native.isNative() && this.native.systemBrowserAvailable()) {
      const { data, error } = await this.client.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: this.redirectTo,
          queryParams: extra?.queryParams,
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;
      if (!data?.url) throw new Error('Sign in could not be started');
      await this.native.openExternal(data.url);
      return;
    }
    const { error } = await this.client.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: this.redirectTo,
        queryParams: extra?.queryParams,
      },
    });
    if (error) throw error;
  }

  async handleAuthRedirect(url: string): Promise<boolean> {
    const link = parseAuthLink(url);
    if (!link) return false;
    try {
      if (link.error) throw new Error(link.error);
      if (link.code) {
        const { error } = await this.client.auth.exchangeCodeForSession(link.code);
        if (error) throw error;
      } else {
        const { error } = await this.client.auth.setSession({
          access_token: link.accessToken,
          refresh_token: link.refreshToken,
        });
        if (error) throw error;
      }
    } finally {
      // The return has landed either way; the browser sheet's job is done.
      // A dismiss failure must not mask a successful exchange for any
      // caller that trusts the boolean this returns (slice 06, Bug 9).
      if (this.native.isNative()) {
        try {
          await this.native.closeExternal();
        } catch {
          // Swallowed: the auth outcome above is the result.
        }
      }
    }
    return true;
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    // Check the server error before applying the local session: a failed
    // sign out must not flip the app to signed out while the server
    // session is still alive (slice 06, Bug 1).
    if (error) throw error;
    this.applySession(null);
  }

  async deleteMyAppData(): Promise<AccountDeletionOutcome> {
    // Apple users re-confirm first: a fresh authorization code is the only thing Apple will let the server
    // revoke with, and a cancel here stops everything before anything is deleted.
    let appleAuthorizationCode = '';
    const { data: who } = await this.client.auth.getUser();
    const hasApple = (who.user?.identities ?? []).some((i) => i.provider === 'apple');
    if (hasApple && this.native.nativeAppleAvailable()) {
      try {
        appleAuthorizationCode = (await this.native.authorizeWithApple()).authorizationCode ?? '';
      } catch (e) {
        if (this.native.isAppleCancel(e)) throw new Error('Deleting your account was cancelled. Nothing was changed.');
        throw e;
      }
    }
    const { error } = await this.client.rpc('delete_my_app_data');
    if (error) throw error;
    const { data, error: fnError } = await this.client.functions.invoke('delete-account', {
      body: { appleAuthorizationCode },
    });
    if (fnError) throw fnError;
    const outcome = (data as { outcome?: unknown } | null)?.outcome;
    if (outcome !== 'deleted' && outcome !== 'kept-shared' && outcome !== 'kept-needs-apple') {
      throw new Error('Account deletion did not complete');
    }
    // The server may have removed the user: a local sign out cannot fail on a dead session.
    await this.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    this.applySession(null);
    return outcome;
  }

  onAuthStateChange(listener: AuthListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private applySession(session: Session | null): void {
    const next = session?.user ? toAuthUser(session.user) : null;
    if (!sameUser(this.user, next)) {
      this.user = next;
      for (const listener of this.listeners) {
        try {
          listener(next);
        } catch {
          // One throwing listener must not starve the listeners after
          // it or throw into Supabase's dispatch. The service's own
          // state is already updated above.
        }
      }
    }
  }

  dispose(): void {
    this.releaseStartRegistrations();
    this.listeners.clear();
  }
}

// Used when Supabase is not configured: always signed out, local only.
export class LocalAuthService implements AuthService {
  async init(): Promise<void> {}

  currentUser(): AuthUser | null {
    return null;
  }

  async signInWithMagicLink(): Promise<void> {
    throw new Error('Accounts are not configured for this build');
  }

  async signInWithPassword(): Promise<void> {
    throw new Error('Accounts are not configured for this build');
  }

  async signUpWithPassword(): Promise<void> {
    throw new Error('Accounts are not configured for this build');
  }

  async signInWithGoogle(): Promise<void> {
    throw new Error('Accounts are not configured for this build');
  }

  async signInWithApple(): Promise<void> {
    throw new Error('Accounts are not configured for this build');
  }

  async handleAuthRedirect(): Promise<boolean> {
    return false;
  }

  async signOut(): Promise<void> {}

  onAuthStateChange(): () => void {
    return () => {};
  }
}

export function createAuthService(client: SupabaseClient | null): AuthService {
  return client ? new SupabaseAuthService({ client }) : new LocalAuthService();
}
