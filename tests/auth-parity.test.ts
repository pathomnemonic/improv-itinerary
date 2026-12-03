import { describe, expect, it } from 'vitest';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { LocalAuthService, SupabaseAuthService } from '../src/services/auth';
import type { AuthService } from '../src/services/auth';
import { parseAuthLink } from '../src/services/auth-native';
import { AccountSyncController } from '../src/services/account-sync';

// ---------------------------------------------------------------------
// Fleet parity sign in (Nov 30 directive): email and password, Google
// wired through the controller with a native return path, and Apple
// (native id token on iOS, OAuth elsewhere). The Supabase client is a
// recording fake; the platform seams of SupabaseAuthService are
// injected so no Capacitor runtime is needed.
// ---------------------------------------------------------------------

const USER = {
  id: 'user-1',
  email: 'traveler@example.com',
  user_metadata: {},
  app_metadata: { provider: 'email' },
} as unknown as User;

interface AuthCalls {
  signInWithPassword: Array<Record<string, unknown>>;
  signUp: Array<Record<string, unknown>>;
  signInWithOAuth: Array<Record<string, unknown>>;
  signInWithIdToken: Array<Record<string, unknown>>;
  setSession: Array<Record<string, unknown>>;
  exchangeCodeForSession: string[];
}

function fakeClient(): { client: SupabaseClient; calls: AuthCalls } {
  const calls: AuthCalls = {
    signInWithPassword: [],
    signUp: [],
    signInWithOAuth: [],
    signInWithIdToken: [],
    setSession: [],
    exchangeCodeForSession: [],
  };
  const ok = { data: {}, error: null };
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithOtp: async () => ok,
      signInWithPassword: async (args: Record<string, unknown>) => {
        calls.signInWithPassword.push(args);
        return ok;
      },
      signUp: async (args: Record<string, unknown>) => {
        calls.signUp.push(args);
        return ok;
      },
      signInWithOAuth: async (args: Record<string, unknown>) => {
        calls.signInWithOAuth.push(args);
        return { data: { url: 'https://provider.example/auth' }, error: null };
      },
      signInWithIdToken: async (args: Record<string, unknown>) => {
        calls.signInWithIdToken.push(args);
        return ok;
      },
      setSession: async (args: Record<string, unknown>) => {
        calls.setSession.push(args);
        return { data: { session: { user: USER } }, error: null };
      },
      exchangeCodeForSession: async (code: string) => {
        calls.exchangeCodeForSession.push(code);
        return { data: { session: { user: USER } }, error: null };
      },
      signOut: async () => ({ error: null }),
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

const webSeams = {
  isNative: () => false,
  systemBrowserAvailable: () => false,
  registerDeepLinks: () => () => {},
};

describe('email and password', () => {
  it('signs in with the trimmed email and the password as typed', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({ client, redirectTo: 'https://app.example/', ...webSeams });
    await auth.signInWithPassword('  traveler@example.com ', 'hunter2');
    expect(calls.signInWithPassword).toEqual([{ email: 'traveler@example.com', password: 'hunter2' }]);
  });

  it('signs up with the platform redirect for the confirmation return', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({ client, redirectTo: 'com.improvitinerary.app://auth', ...webSeams });
    await auth.signUpWithPassword('traveler@example.com', 'hunter2');
    expect(calls.signUp).toEqual([
      {
        email: 'traveler@example.com',
        password: 'hunter2',
        options: { emailRedirectTo: 'com.improvitinerary.app://auth' },
      },
    ]);
  });

  it('rejects an empty email or password before any call', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({ client, ...webSeams });
    await expect(auth.signInWithPassword(' ', 'hunter2')).rejects.toThrow('Email is required');
    await expect(auth.signUpWithPassword('a@b.example', '')).rejects.toThrow('Password is required');
    expect(calls.signInWithPassword).toHaveLength(0);
    expect(calls.signUp).toHaveLength(0);
  });
});

describe('Google', () => {
  it('on web starts the OAuth redirect with the offline consent params', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({ client, redirectTo: 'https://app.example/', ...webSeams });
    await auth.signInWithGoogle();
    expect(calls.signInWithOAuth).toEqual([
      {
        provider: 'google',
        options: {
          redirectTo: 'https://app.example/',
          queryParams: { access_type: 'offline', prompt: 'consent' },
        },
      },
    ]);
  });

  it('in the shell asks for the provider URL and opens it in the system browser', async () => {
    const { client, calls } = fakeClient();
    const opened: string[] = [];
    const auth = new SupabaseAuthService({
      client,
      redirectTo: 'com.improvitinerary.app://auth',
      isNative: () => true,
      systemBrowserAvailable: () => true,
      openExternal: async (url) => {
        opened.push(url);
      },
      registerDeepLinks: () => () => {},
    });
    await auth.signInWithGoogle();
    expect(calls.signInWithOAuth[0]).toMatchObject({
      provider: 'google',
      options: { redirectTo: 'com.improvitinerary.app://auth', skipBrowserRedirect: true },
    });
    expect(opened).toEqual(['https://provider.example/auth']);
  });
});

describe('the native return path', () => {
  it('parses implicit, PKCE, and error returns, and ignores other links', () => {
    expect(parseAuthLink('com.improvitinerary.app://auth#access_token=a&refresh_token=r&type=magiclink')).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      type: 'magiclink',
      code: '',
      error: '',
    });
    expect(parseAuthLink('com.improvitinerary.app://auth?code=abc')?.code).toBe('abc');
    expect(parseAuthLink('com.improvitinerary.app://auth#error=access_denied&error_description=Nope')?.error).toBe('Nope');
    expect(parseAuthLink('https://example.com/auth#access_token=a')).toBeNull();
    expect(parseAuthLink('com.improvitinerary.app://trip/123')).toBeNull();
  });

  it('rejects a non-auth host even when the link carries valid tokens', () => {
    // The fix: a crafted link with the right scheme but wrong host must be rejected.
    expect(parseAuthLink('com.improvitinerary.app://anything#access_token=a&refresh_token=r')).toBeNull();
    expect(parseAuthLink('com.improvitinerary.app://evil#access_token=tok&refresh_token=ref')).toBeNull();
    expect(parseAuthLink('com.improvitinerary.app://callback?code=abc')).toBeNull();
    expect(parseAuthLink('com.improvitinerary.app://AUTH#access_token=a')).toBeNull();
    expect(parseAuthLink('com.improvitinerary.app://auth/extra#access_token=a')).toEqual({
      accessToken: 'a',
      refreshToken: '',
      type: '',
      code: '',
      error: '',
    });
  });

  it('establishes the session from the tokens in the return link', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({ client, ...webSeams });
    const handled = await auth.handleAuthRedirect(
      'com.improvitinerary.app://auth#access_token=tok&refresh_token=ref',
    );
    expect(handled).toBe(true);
    expect(calls.setSession).toEqual([{ access_token: 'tok', refresh_token: 'ref' }]);
  });

  it('exchanges a PKCE code from the return link', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({ client, ...webSeams });
    expect(await auth.handleAuthRedirect('com.improvitinerary.app://auth?code=xyz')).toBe(true);
    expect(calls.exchangeCodeForSession).toEqual(['xyz']);
  });

  it('surfaces an error return and leaves foreign links alone', async () => {
    const { client } = fakeClient();
    const auth = new SupabaseAuthService({ client, ...webSeams });
    await expect(
      auth.handleAuthRedirect('com.improvitinerary.app://auth#error_description=Link%20expired'),
    ).rejects.toThrow('Link expired');
    expect(await auth.handleAuthRedirect('https://example.com/')).toBe(false);
  });

  it('init registers the deep link handler with the platform seam', async () => {
    const { client } = fakeClient();
    let handler: ((url: string) => void) | null = null;
    const auth = new SupabaseAuthService({
      client,
      ...webSeams,
      registerDeepLinks: (h) => {
        handler = h;
        return () => {};
      },
    });
    await auth.init();
    expect(handler).not.toBeNull();
  });
});

describe('Apple', () => {
  it('on iOS exchanges the native identity token with its nonce', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({
      client,
      ...webSeams,
      nativeAppleAvailable: () => true,
      authorizeWithApple: async () => ({ identityToken: 'id-token', nonce: 'raw-nonce' }),
    });
    await auth.signInWithApple();
    expect(calls.signInWithIdToken).toEqual([{ provider: 'apple', token: 'id-token', nonce: 'raw-nonce' }]);
    expect(calls.signInWithOAuth).toHaveLength(0);
  });

  it('treats closing the Apple sheet as a quiet no op', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({
      client,
      ...webSeams,
      nativeAppleAvailable: () => true,
      authorizeWithApple: async () => {
        throw new Error('1001 canceled');
      },
      isAppleCancel: () => true,
    });
    await expect(auth.signInWithApple()).resolves.toBeUndefined();
    expect(calls.signInWithIdToken).toHaveLength(0);
  });

  it('off iOS runs the Apple OAuth flow like the other apps', async () => {
    const { client, calls } = fakeClient();
    const auth = new SupabaseAuthService({
      client,
      redirectTo: 'https://app.example/',
      ...webSeams,
      nativeAppleAvailable: () => false,
    });
    await auth.signInWithApple();
    expect(calls.signInWithOAuth).toEqual([
      { provider: 'apple', options: { redirectTo: 'https://app.example/', queryParams: undefined } },
    ]);
  });
});

describe('the controller and the local stand in', () => {
  it('forwards every method to the auth service', async () => {
    const seen: string[] = [];
    const stub = {
      init: async () => {},
      currentUser: () => null,
      signInWithMagicLink: async () => void seen.push('magic'),
      signInWithPassword: async () => void seen.push('password'),
      signUpWithPassword: async () => void seen.push('signup'),
      signInWithGoogle: async () => void seen.push('google'),
      signInWithApple: async () => void seen.push('apple'),
      handleAuthRedirect: async () => {
        seen.push('redirect');
        return true;
      },
      signOut: async () => {},
      onAuthStateChange: () => () => {},
    };
    const controller = new AccountSyncController({
      local: {} as never,
      gate: {} as never,
      remote: {} as never,
      auth: stub as never,
    });
    await controller.signInWithPassword('a@b.example', 'pw');
    await controller.signUpWithPassword('a@b.example', 'pw');
    await controller.signInWithGoogle();
    await controller.signInWithApple();
    expect(await controller.handleAuthRedirect('com.improvitinerary.app://auth?code=x')).toBe(true);
    expect(seen).toEqual(['password', 'signup', 'google', 'apple', 'redirect']);
  });

  it('the local stand in refuses every sign in and consumes no links', async () => {
    const local: AuthService = new LocalAuthService();
    await expect(local.signInWithPassword('a@b.example', 'pw')).rejects.toThrow(
      'Accounts are not configured for this build',
    );
    await expect(local.signInWithApple()).rejects.toThrow('Accounts are not configured for this build');
    expect(await local.handleAuthRedirect('com.improvitinerary.app://auth?code=x')).toBe(false);
  });
});
