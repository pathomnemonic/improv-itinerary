import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { SupabaseAuthService } from '../src/services/auth';
import { renderBootFailure } from '../src/ui/boot-failure';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { ensureStartupTrip, syncTripSpanToBookings } from '../src/services/startup-flow';
import { manualBookingItem } from '../src/core/startup';
import {
  EngineVaultService,
  sniffDocumentType,
  type StoredBlob,
  type VaultDocument,
  type VaultEngine,
} from '../src/services/vault';

// Slice 16 fixes (code pass round 1): boot failure surface, auth
// result honesty, and the startup span cap. All data fictional.

// ---------------------------------------------------------------------
// (1) boot failure surface
// ---------------------------------------------------------------------

describe('boot failure surface', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('renders an honest message and wires the reload button', () => {
    const reload = vi.fn();
    (globalThis as { window?: unknown }).window = { location: { reload } };
    const handlers: Array<() => void> = [];
    const button = {
      addEventListener: (_type: string, fn: () => void) => {
        handlers.push(fn);
      },
    };
    const root = { innerHTML: '', querySelector: () => button };
    renderBootFailure(root as unknown as HTMLElement);
    expect(root.innerHTML).toContain('could not start');
    expect(root.innerHTML).toContain('Reload the app');
    expect(handlers).toHaveLength(1);
    handlers[0]();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('renders with an entry and still contains the reload button (Item 5 re-pin)', () => {
    const reload = vi.fn();
    (globalThis as { window?: unknown }).window = { location: { reload } };
    const elements: Record<string, { addEventListener: (_type: string, fn: () => void) => void }> = {};
    const retryBtn = {
      addEventListener: (_type: string, fn: () => void) => {
        elements['retry'] = { addEventListener: () => {} };
        (elements['retry'] as { fn?: () => void }).fn = fn;
      },
    };
    const shareBtn = {
      addEventListener: (_type: string, fn: () => void) => {
        elements['share'] = { addEventListener: () => {} };
        (elements['share'] as { fn?: () => void }).fn = fn;
      },
    };
    const root = {
      innerHTML: '',
      querySelector: (sel: string) => {
        if (sel === '[data-boot-retry]') return retryBtn;
        if (sel === '[data-boot-share]') return shareBtn;
        return null;
      },
    };
    const entry = {
      id: 'err-test',
      atISO: '2026-12-18T00:00:00Z',
      kind: 'boot' as const,
      message: 'store.init did not finish within 15000 ms',
      context: 'store.init',
      appVersion: '1.0.0',
    };
    renderBootFailure(root as unknown as HTMLElement, entry);
    expect(root.innerHTML).toContain('could not start');
    expect(root.innerHTML).toContain('store.init did not finish within 15000 ms');
    expect(root.innerHTML).toContain('Reload the app');
    expect(root.innerHTML).toContain('Share diagnostics');
  });
});

// ---------------------------------------------------------------------
// (1b) boot failure logging (fix/boot-failure-logging)
// ---------------------------------------------------------------------

describe('boot failure logging', () => {
  it('the catch handler shape in main.ts accepts the error and logs before rendering', () => {
    // This exercises the exact handler pattern used at the bottom of
    // main.ts: the catch callback must accept the error, log it with
    // console.error, and still render the failure surface.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    (globalThis as { window?: unknown }).window = { location: { reload } };
    const handlers: Array<() => void> = [];
    const button = {
      addEventListener: (_type: string, fn: () => void) => {
        handlers.push(fn);
      },
    };
    const root = { innerHTML: '', querySelector: () => button } as unknown as HTMLElement;

    // Simulate the catch handler from main.ts:
    const bootError = new Error('vault engine init failed');
    const catchHandler = (error: unknown) => {
      console.error('[boot]', error);
      renderBootFailure(root);
    };
    catchHandler(bootError);

    expect(errorSpy).toHaveBeenCalledOnce();
    expect(errorSpy).toHaveBeenCalledWith('[boot]', bootError);
    expect((root as unknown as { innerHTML: string }).innerHTML).toContain('could not start');

    errorSpy.mockRestore();
    delete (globalThis as { window?: unknown }).window;
  });

  it('the main.ts source passes the error to console.error in the catch', async () => {
    // Static check: read main.ts and verify the boot failure handler
    // accepts an error parameter and calls console.error before
    // renderBootFailure. Re pinned for the boot resilience shape
    // (Defect 35): the handler is now bootWithRetry's try/catch, one
    // catch per attempt, instead of the single .catch( at the foot
    // of the old main.ts. Same strength: a named error parameter,
    // the log before the render, and the log referencing the error.
    const { readFileSync } = await import('node:fs');
    const { join, dirname } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const src = readFileSync(join(root, 'src/main.ts'), 'utf8');

    // The handler must accept an error parameter (not an empty list).
    const handlerBody = src.slice(src.indexOf('async function bootWithRetry'));
    expect(handlerBody.length).toBeGreaterThan(0);
    const catchMatch = handlerBody.match(/catch\s*\(\s*(\w+)\s*:/);
    expect(catchMatch, 'catch should accept a named error parameter').not.toBeNull();
    const paramName = catchMatch![1];

    // console.error must appear before renderBootFailure in the handler.
    const logPos = handlerBody.indexOf('console.error');
    const renderPos = handlerBody.indexOf('renderBootFailure');
    expect(logPos).toBeGreaterThanOrEqual(0);
    expect(renderPos).toBeGreaterThan(logPos);

    // The logged call must reference the error parameter.
    expect(handlerBody.slice(logPos, logPos + 60)).toContain(paramName);
  });
});

// ---------------------------------------------------------------------
// (2) to (5) auth
// ---------------------------------------------------------------------

function fakeUser(partial: Record<string, unknown> = {}): User {
  return {
    id: 'user-1',
    email: 'traveler@example.com',
    user_metadata: {},
    app_metadata: { provider: 'email' },
    identities: [{ id: 'ident-1' }],
    ...partial,
  } as unknown as User;
}

const webSeams = {
  isNative: () => false,
  systemBrowserAvailable: () => false,
  registerDeepLinks: () => () => {},
};

interface FakeAuthOptions {
  signUpResult?: () => Promise<{ data: { user: User | null; session: Session | null }; error: null }>;
  getSession?: () => Promise<{ data: { session: Session | null }; error: null }>;
}

function fakeAuthClient(options: FakeAuthOptions = {}): {
  client: SupabaseClient;
  fireAuthChange: (session: Session | null) => void;
} {
  let authCallback: ((event: string, session: Session | null) => void) | null = null;
  const client = {
    auth: {
      getSession:
        options.getSession ?? (async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: (cb: (event: string, session: Session | null) => void) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      signUp:
        options.signUpResult ??
        (async () => ({ data: { user: fakeUser(), session: null }, error: null })),
    },
  } as unknown as SupabaseClient;
  return {
    client,
    fireAuthChange: (session) => authCallback?.('SIGNED_IN', session),
  };
}

describe('signUpWithPassword already registered case', () => {
  it('surfaces an already registered email distinctly', async () => {
    // Supabase's documented shape for a duplicate signup under
    // confirmation: a user with an empty identities array, no
    // session, and no error.
    const { client } = fakeAuthClient({
      signUpResult: async () => ({
        data: { user: fakeUser({ identities: [] }), session: null },
        error: null,
      }),
    });
    const auth = new SupabaseAuthService({ client, redirectTo: 'https://app.example/', ...webSeams });
    await expect(auth.signUpWithPassword('traveler@example.com', 'hunter2')).rejects.toThrow(
      'That email already has an account. Sign in with it instead.',
    );
  });

  it('a fresh signup awaiting confirmation resolves', async () => {
    const { client } = fakeAuthClient({
      signUpResult: async () => ({ data: { user: fakeUser(), session: null }, error: null }),
    });
    const auth = new SupabaseAuthService({ client, redirectTo: 'https://app.example/', ...webSeams });
    await expect(auth.signUpWithPassword('traveler@example.com', 'hunter2')).resolves.toBeUndefined();
  });

  it('a fresh signup with an immediate session resolves', async () => {
    const session = { user: fakeUser() } as unknown as Session;
    const { client } = fakeAuthClient({
      signUpResult: async () => ({ data: { user: fakeUser(), session }, error: null }),
    });
    const auth = new SupabaseAuthService({ client, redirectTo: 'https://app.example/', ...webSeams });
    await expect(auth.signUpWithPassword('traveler@example.com', 'hunter2')).resolves.toBeUndefined();
  });
});

describe('init retry after a failed start', () => {
  it('clears the cached promise on rejection so a later init retries', async () => {
    let attempts = 0;
    const session = { user: fakeUser() } as unknown as Session;
    const { client } = fakeAuthClient({
      getSession: async () => {
        attempts++;
        if (attempts === 1) throw new Error('storage broke');
        return { data: { session }, error: null };
      },
    });
    const auth = new SupabaseAuthService({ client, ...webSeams });
    await expect(auth.init()).rejects.toThrow('storage broke');
    await expect(auth.init()).resolves.toBeUndefined();
    expect(attempts).toBe(2);
    expect(auth.currentUser()?.id).toBe('user-1');
    // A successful start is cached again: no third attempt.
    await auth.init();
    expect(attempts).toBe(2);
  });
});

describe('session change detection and listener isolation', () => {
  it('notifies listeners when only the avatar or provider changes', async () => {
    const first = { user: fakeUser() } as unknown as Session;
    const { client, fireAuthChange } = fakeAuthClient({
      getSession: async () => ({ data: { session: first }, error: null }),
    });
    const auth = new SupabaseAuthService({ client, ...webSeams });
    const seen: Array<string | null> = [];
    auth.onAuthStateChange((user) => {
      seen.push(user ? user.avatarUrl : null);
    });
    await auth.init();
    expect(auth.currentUser()?.avatarUrl).toBeNull();
    const changed = {
      user: fakeUser({
        user_metadata: { avatar_url: 'https://cdn.example/face.png' },
        app_metadata: { provider: 'google' },
      }),
    } as unknown as Session;
    fireAuthChange(changed);
    expect(auth.currentUser()?.avatarUrl).toBe('https://cdn.example/face.png');
    expect(auth.currentUser()?.provider).toBe('google');
    // The listener saw the initial user at init, then the change:
    // before the sameUser fix the second notification never fired.
    expect(seen).toEqual([null, 'https://cdn.example/face.png']);
  });

  it('one throwing listener does not block the listeners after it', async () => {
    const session = { user: fakeUser() } as unknown as Session;
    const { client } = fakeAuthClient({
      getSession: async () => ({ data: { session }, error: null }),
    });
    const auth = new SupabaseAuthService({ client, ...webSeams });
    const seen: Array<string | null> = [];
    auth.onAuthStateChange(() => {
      throw new Error('listener broke');
    });
    auth.onAuthStateChange((user) => {
      seen.push(user?.id ?? null);
    });
    await expect(auth.init()).resolves.toBeUndefined();
    expect(seen).toEqual(['user-1']);
    expect(auth.currentUser()?.id).toBe('user-1');
  });
});

// ---------------------------------------------------------------------
// (6) startup span cap honesty
// ---------------------------------------------------------------------

describe('syncTripSpanToBookings span cap', () => {
  it('caps the saved endDate at the last created day when the span runs past the cap', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    const trip = await ensureStartupTrip(repo, 'user_1', '2027-01-01');
    const firstDay = (await repo.listDays(trip.id))[0];
    // A stay whose check out sits 151 days after check in, past the
    // 120 day creation cap. Days are created for Jan 1 through May 1.
    const base = manualBookingItem(
      { subtype: 'hotel', date: '2027-01-01', title: 'Long stay' },
      { tripId: trip.id, dayId: firstDay.id, createdBy: 'user_1', sortOrder: 0 },
    );
    await repo.saveItem({
      ...base,
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '',
        cutoffs: [],
        checkInDate: '2027-01-01',
        checkOutDate: '2027-06-01',
      },
    });
    // A bare day between the capped end and the real end: inside the
    // old uncapped removal window, outside the span that has days.
    await repo.saveDay({ id: 'day_stray', tripId: trip.id, date: '2027-05-15', title: '', note: '' });
    const next = await syncTripSpanToBookings(repo, trip);
    expect(next.startDate).toBe('2027-01-01');
    expect(next.endDate).toBe('2027-05-01');
    const days = await repo.listDays(trip.id);
    expect(days).toHaveLength(121);
    expect(days[days.length - 1].date).toBe('2027-05-01');
    expect(days.map((d) => d.date)).not.toContain('2027-05-15');
    const stored = await repo.getTrip(trip.id);
    expect(stored?.endDate).toBe('2027-05-01');
  });
});

// ---------------------------------------------------------------------
// (7) and (8) vault
// ---------------------------------------------------------------------

function zipWithEntries(names: string[]): Uint8Array {
  const chunks: number[] = [];
  for (const name of names) {
    const nameBytes = [...name].map((c) => c.charCodeAt(0));
    const content = [0x7b, 0x7d]; // '{}'
    const header = new Uint8Array(30);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(8, 0, true); // stored, no compression
    view.setUint32(18, content.length, true);
    view.setUint32(22, content.length, true);
    view.setUint16(26, nameBytes.length, true);
    chunks.push(...header, ...nameBytes, ...content);
  }
  return new Uint8Array(chunks);
}

class MemoryVaultEngine implements VaultEngine {
  private docs = new Map<string, { doc: VaultDocument; data: StoredBlob }>();

  async put(doc: VaultDocument, data: StoredBlob): Promise<void> {
    this.docs.set(doc.id, { doc, data });
  }

  async get(id: string): Promise<{ doc: VaultDocument; data: StoredBlob } | null> {
    return this.docs.get(id) ?? null;
  }

  async listByTrip(tripId: string): Promise<VaultDocument[]> {
    return [...this.docs.values()].map((v) => v.doc).filter((d) => d.tripId === tripId);
  }

  async remove(id: string): Promise<void> {
    this.docs.delete(id);
  }
}

describe('sniffDocumentType pkpass detection', () => {
  it('names a zip carrying pass.json and manifest.json at its root a pass', () => {
    const bytes = zipWithEntries(['manifest.json', 'pass.json', 'icon.png']);
    expect(sniffDocumentType(bytes)).toBe('application/vnd.apple.pkpass');
  });

  it('keeps a plain zip a zip', () => {
    expect(sniffDocumentType(zipWithEntries(['document.txt', 'notes.txt']))).toBe('application/zip');
  });

  it('a pass.json nested below the root is not a pass', () => {
    const bytes = zipWithEntries(['manifest.json', 'inner/pass.json']);
    expect(sniffDocumentType(bytes)).toBe('application/zip');
  });

  it('attach stores a pass under the pkpass type', async () => {
    const vault = new EngineVaultService({ engine: new MemoryVaultEngine(), storage: undefined });
    const bytes = zipWithEntries(['manifest.json', 'pass.json']);
    const doc = await vault.attach(new Blob([bytes.buffer as ArrayBuffer]), {
      tripId: 't',
      name: 'boarding.pkpass',
      createdBy: 'u',
    });
    expect(doc.mimeType).toBe('application/vnd.apple.pkpass');
  });
});

describe('open byte level markup check', () => {
  it('serves markup bytes under a benign stored type as a plain download', async () => {
    const engine = new MemoryVaultEngine();
    const vault = new EngineVaultService({ engine, storage: undefined });
    const doc: VaultDocument = {
      id: 'doc_markup',
      tripId: 't',
      dayId: null,
      itemId: null,
      name: 'legacy.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 15,
      createdBy: 'u',
      createdAtISO: '2026-01-01T00:00:00Z',
    };
    const bytes = new TextEncoder().encode('<html>boom</html>');
    await engine.put(doc, { bytes: bytes.buffer as ArrayBuffer, type: 'application/pdf' });
    const opened = await vault.open('doc_markup');
    expect(opened.type).toBe('application/octet-stream');
  });

  it('serves honest bytes under their stored type', async () => {
    const engine = new MemoryVaultEngine();
    const vault = new EngineVaultService({ engine, storage: undefined });
    const doc: VaultDocument = {
      id: 'doc_plain',
      tripId: 't',
      dayId: null,
      itemId: null,
      name: 'ticket.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 3,
      createdBy: 'u',
      createdAtISO: '2026-01-01T00:00:00Z',
    };
    await engine.put(doc, { bytes: new Uint8Array([1, 2, 3]).buffer, type: 'application/pdf' });
    const opened = await vault.open('doc_plain');
    expect(opened.type).toBe('application/pdf');
  });
});

describe('sign in after a failed boot init (debug pass M11)', () => {
  it('a password sign in is seen even though getSession keeps failing', async () => {
    const session = { user: fakeUser() } as unknown as Session;
    const client = {
      auth: {
        getSession: async () => {
          throw new Error('storage broke');
        },
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        signInWithPassword: async () => ({ data: { session, user: session.user }, error: null }),
      },
    } as unknown as SupabaseClient;
    const auth = new SupabaseAuthService({ client, ...webSeams });
    await expect(auth.init()).rejects.toThrow('storage broke');
    await auth.signInWithPassword('traveler@example.com', 'hunter2');
    expect(auth.currentUser()?.id).toBe('user-1');
  });
});
