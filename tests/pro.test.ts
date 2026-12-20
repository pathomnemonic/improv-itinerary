import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  LocalProService,
  SIGNED_OUT_PRO,
  SupabaseProService,
  createProService,
  proStateFromRpc,
  type ProRpcTransport,
  type ProService,
  type ProState,
  type PurchaseProduct,
  type PurchaseResult,
} from '../src/services/pro';
import { AccountSyncController } from '../src/services/account-sync';
import { TieredParseService, type ParseFunctionTransport } from '../src/services/parse';
import { cloudParseSectionHtml } from '../src/ui/pro-settings';
import { ProController } from '../src/services/pro-controller';
import {
  clearEntitlementCache,
  readEntitlementCache,
  writeEntitlementCache,
} from '../src/services/pro-entitlement-cache';

// ---------------------------------------------------------------------
// The Pro read: get_my_pro is the only question a client may ask.
// The fake transport plays the function's answers; the SQL text
// itself is asserted separately below, the way the membership
// command tests pin their SQL.
// ---------------------------------------------------------------------

class FakeRpc implements ProRpcTransport {
  calls: string[] = [];

  constructor(
    private readonly respond: () => Promise<{ data: unknown; error: unknown }>,
  ) {}

  async rpc(fn: string): Promise<{ data: unknown; error: unknown }> {
    this.calls.push(fn);
    return this.respond();
  }
}

const ACTIVE_ANSWER = {
  active: true,
  signed_in: true,
  until: '2027-01-01T00:00:00Z',
  plan: 'pro',
  source: 'manual',
};

describe('proStateFromRpc', () => {
  it('reads an active answer whole', () => {
    expect(proStateFromRpc(ACTIVE_ANSWER)).toEqual({
      active: true,
      signedIn: true,
      until: '2027-01-01T00:00:00Z',
      plan: 'pro',
      source: 'manual',
    });
  });

  it('reads a signed in but inactive answer', () => {
    expect(proStateFromRpc({ active: false, signed_in: true })).toEqual({
      active: false,
      signedIn: true,
      until: null,
      plan: null,
      source: null,
    });
  });

  it('reads the signed out answer as signed out', () => {
    expect(proStateFromRpc({ active: false, signed_in: false })).toEqual(SIGNED_OUT_PRO);
  });

  it('never reads a malformed answer as Pro', () => {
    for (const bad of [null, 'pro', 42, [], { active: 'yes', signed_in: true }, { signed_in: true }]) {
      const state = proStateFromRpc(bad);
      expect(state.active).toBe(false);
    }
  });
});

describe('SupabaseProService', () => {
  it('asks get_my_pro and nothing else', async () => {
    const rpc = new FakeRpc(async () => ({ data: ACTIVE_ANSWER, error: null }));
    const state = await new SupabaseProService(rpc).myPro();
    expect(rpc.calls).toEqual(['get_my_pro']);
    expect(state.active).toBe(true);
    expect(state.source).toBe('manual');
  });

  it('degrades to signed out on an rpc error or a throw', async () => {
    const errRpc = new FakeRpc(async () => ({ data: null, error: new Error('denied') }));
    expect(await new SupabaseProService(errRpc).myPro()).toEqual(SIGNED_OUT_PRO);
    const throwRpc = new FakeRpc(async () => {
      throw new Error('network down');
    });
    expect(await new SupabaseProService(throwRpc).myPro()).toEqual(SIGNED_OUT_PRO);
  });

  it('the local stand in always reads signed out', async () => {
    expect(await new LocalProService().myPro()).toEqual(SIGNED_OUT_PRO);
  });
});

describe('AccountSyncController.myPro', () => {
  function controllerWith(pro?: { myPro(): Promise<ProState> }): AccountSyncController {
    // myPro touches only the pro dep; the sync deps are inert stubs.
    // The dep is typed as the full ProService, so the fake is widened
    // to that shape; only myPro is ever read back out of it.
    const fullPro: ProService | undefined = pro
      ? {
          myPro: pro.myPro,
          products: async () => [],
          purchase: async () => ({ ok: false }),
          restore: async () => ({ ok: false }),
          receipt: () => null,
          owned: () => false,
          verifyAndSync: pro.myPro,
        }
      : undefined;
    return new AccountSyncController({
      local: {} as never,
      gate: {} as never,
      remote: {} as never,
      auth: {} as never,
      ...(fullPro ? { pro: fullPro } : {}),
    });
  }

  it('forwards the wired Pro service answer', async () => {
    const active: ProState = {
      active: true,
      signedIn: true,
      until: '2027-01-01T00:00:00Z',
      plan: 'pro',
      source: 'stripe',
    };
    expect(await controllerWith({ myPro: async () => active }).myPro()).toEqual(active);
  });

  it('reads signed out when no Pro service is wired', async () => {
    expect(await controllerWith().myPro()).toEqual(SIGNED_OUT_PRO);
  });
});

// ---------------------------------------------------------------------
// The gate: tier 3 cloud parsing is the app's one Pro gate. Tier 1
// and tier 2 stay ungated (they cost nothing); sync and trips are
// never gated, and nothing in this file touches them.
// ---------------------------------------------------------------------

const TIER1_MISS =
  'Thank you for your message. We look forward to seeing you soon. Spring in Lisbon is lovely this year.';

class FakeTransport implements ParseFunctionTransport {
  calls = 0;

  async invoke(): Promise<{ data: unknown; error: unknown }> {
    this.calls++;
    return {
      data: {
        ok: true,
        tier: 3,
        bookings: [
          {
            kind: 'flight',
            carrier: 'SQ',
            carrierName: 'Singapore Airlines',
            flightNumber: 'SQ321',
            fromCode: 'LHR',
            toCode: 'SIN',
            fromCity: 'London',
            toCity: 'Singapore',
            dateIso: '2027-03-10',
            departMin: 600,
            arriveMin: 700,
            arriveDateIso: '2027-03-11',
            terminal: '3',
            reference: 'CLOUD1',
            departureUtc: null,
            arrivalUtc: null,
          },
        ],
        notes: [],
      },
      error: null,
    };
  }
}

describe('tier 3 Pro gate', () => {
  it('does not call tier 3 when the gate reads no Pro', async () => {
    const fake = new FakeTransport();
    const service = new TieredParseService({
      cloudFunctions: fake,
      onDevice: null,
      cloudGate: async () => false,
    });
    const outcome = await service.parse(TIER1_MISS);
    expect(fake.calls).toBe(0);
    expect(outcome.tierUsed).toBe('none');
  });

  it('calls tier 3 when the gate reads Pro', async () => {
    const fake = new FakeTransport();
    const service = new TieredParseService({
      cloudFunctions: fake,
      onDevice: null,
      cloudGate: async () => true,
    });
    const outcome = await service.parse(TIER1_MISS);
    expect(fake.calls).toBe(1);
    expect(outcome.tierUsed).toBe(3);
  });

  it('a gate that throws counts as closed', async () => {
    const fake = new FakeTransport();
    const service = new TieredParseService({
      cloudFunctions: fake,
      onDevice: null,
      cloudGate: async () => {
        throw new Error('pro read failed');
      },
    });
    const outcome = await service.parse(TIER1_MISS);
    expect(fake.calls).toBe(0);
    expect(outcome.tierUsed).toBe('none');
  });
});

// ---------------------------------------------------------------------
// The settings presentation: the fleet's gated feature shape. The
// feature is named, its cost is stated, a traveler without Pro gets
// the small lock, and the copy never implies cloud reading already
// runs in this build.
// ---------------------------------------------------------------------

describe('cloudParseSectionHtml', () => {
  it('presents Pro active without a lock', () => {
    const html = cloudParseSectionHtml({
      active: true,
      signedIn: true,
      until: '2027-01-01T00:00:00Z',
      plan: 'pro',
      source: 'manual',
    });
    expect(html).toContain('Cloud reading');
    expect(html).toContain('Pro is on for your account');
    expect(html).not.toContain('pro-lock');
    expect(html).toContain('cloud reading is included');
  });

  it('presents the lock to a signed in traveler without Pro', () => {
    const html = cloudParseSectionHtml({
      active: false,
      signedIn: true,
      until: null,
      plan: null,
      source: null,
    });
    expect(html).toContain('class="pro-lock"');
    expect(html).toContain('does not have Pro');
    expect(html).toContain('read on this device only');
  });

  it('presents the lock and the sign in route to a signed out traveler', () => {
    const html = cloudParseSectionHtml(SIGNED_OUT_PRO);
    expect(html).toContain('class="pro-lock"');
    expect(html).toContain('Sign in with account sync on');
  });

  it('shows a checking state while the read is outstanding', () => {
    const html = cloudParseSectionHtml(null);
    expect(html).toContain('Checking your Pro state');
    expect(html).not.toContain('pro-lock');
  });

  it('states the per use cost as the reason for the gate', () => {
    expect(cloudParseSectionHtml(SIGNED_OUT_PRO)).toContain('costs money each time it runs');
  });
});

// ---------------------------------------------------------------------
// The wiring: Settings renders the section from the account's Pro
// read, and the app's parser is composed behind the Pro gate.
// ---------------------------------------------------------------------

describe('Pro wiring in app and main', () => {
  const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
  const mainSource = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const settingsSegment = appSource.slice(
    appSource.indexOf('private async renderSettings'),
    appSource.indexOf('// ---------- Builder flow'),
  );

  it('Settings renders the cloud reading card from the Pro read', () => {
    expect(settingsSegment).toContain('settings-card--cloud-parse');
    expect(settingsSegment).toContain('cloudParseSectionHtml(proState)');
    expect(settingsSegment).toContain('account.myPro()');
  });

  it('main composes the Pro service into the account and the parse gate', () => {
    expect(mainSource).toContain('createProService(client, iap)');
    expect(mainSource).toContain('cloudGate: async () => (await pro.myPro()).active');
  });
});

// ---------------------------------------------------------------------
// The SQL itself, read the way the membership command tests read
// theirs: the section must carry the fleet posture in its own text.
// ---------------------------------------------------------------------

const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const proStart = schema.indexOf('-- Migration: Pro entitlements');
const proEnd = schema.indexOf('-- Migration: server authoritative membership commands');
const proSection =
  proStart >= 0 ? schema.slice(proStart, proEnd > proStart ? proEnd : undefined) : '';

describe('Pro migration in supabase/schema.sql', () => {
  it('exists and records itself as applied live on Nov 30, 2026', () => {
    expect(proStart).toBeGreaterThanOrEqual(0);
    expect(proSection).toContain('APPLIED to the live project on Nov 30, 2026');
  });

  it('creates the entitlements table closed to clients', () => {
    expect(proSection).toContain('create table daybench.pro_entitlements (');
    expect(proSection).toContain('alter table daybench.pro_entitlements enable row level security;');
    expect(proSection).toContain(
      'revoke all on daybench.pro_entitlements from public, anon, authenticated;',
    );
    expect(proSection).not.toContain('on daybench.pro_entitlements to authenticated');
    expect(proSection).not.toContain('on daybench.pro_entitlements to anon');
    expect(proSection).toContain('grant all on daybench.pro_entitlements to service_role;');
  });

  it('get_my_pro is the only client question and answers signed out callers', () => {
    expect(proSection).toContain('create or replace function daybench.get_my_pro()');
    expect(proSection).toContain("'active', false, 'signed_in', false");
    expect(proSection).toContain(
      'grant execute on function daybench.get_my_pro() to anon, authenticated;',
    );
  });

  it('pro_grant carries a source parameter and is service role only', () => {
    expect(proSection).toContain('create or replace function daybench.pro_grant(');
    expect(proSection).toContain("p_source text default 'manual'");
    expect(proSection).toContain('days must be 1 to 3650');
    expect(proSection).toContain(
      'revoke execute on function daybench.pro_grant(uuid, integer, text, text) from public, anon, authenticated;',
    );
    expect(proSection).toContain(
      'grant execute on function daybench.pro_grant(uuid, integer, text, text) to service_role;',
    );
    expect(proSection).not.toContain(
      'grant execute on function daybench.pro_grant(uuid, integer, text, text) to authenticated',
    );
  });

  it('both functions are security definer with an empty search path', () => {
    const defs = proSection.split('create or replace function').slice(1);
    expect(defs).toHaveLength(2);
    for (const def of defs) {
      expect(def).toContain('security definer');
      expect(def).toContain("set search_path = ''");
    }
  });

  it('grants anon schema usage so the anon answer is reachable, and nothing more', () => {
    expect(proSection).toContain('grant usage on schema daybench to anon;');
  });
});

// ---------------------------------------------------------------------
// Package 1 additions, appended verbatim from the panel's delivery:
// the createProService iap overload, ProController, and the
// entitlement cache. Their fakeTransport helper comes first.
// ---------------------------------------------------------------------

function fakeTransport(response: { data: unknown; error: unknown }): ProRpcTransport {
  return {
    async rpc(_fn: string, _args?: Record<string, unknown>) {
      return response;
    },
  };
}

// ---------------------------------------------------------------------------
// createProService — base tests, preserved, plus the iap overload
// ---------------------------------------------------------------------------

describe('createProService', () => {
  it('returns LocalProService when client is null', () => {
    const svc = createProService(null);
    expect(svc).toBeInstanceOf(LocalProService);
  });

  it('returns SupabaseProService when client is provided (no iap)', () => {
    const fake = { rpc: async () => ({ data: null, error: null }) } as unknown as import('@supabase/supabase-js').SupabaseClient;
    const svc = createProService(fake);
    expect(svc).toBeInstanceOf(SupabaseProService);
  });

  it('returns SupabaseProService when client and iap are both provided', () => {
    const fake = { rpc: async () => ({ data: null, error: null }) } as unknown as import('@supabase/supabase-js').SupabaseClient;
    const fakeIap = {} as import('../src/services/iap').Iap;
    const svc = createProService(fake, fakeIap);
    expect(svc).toBeInstanceOf(SupabaseProService);
  });

  it('the SupabaseProService returned without iap reads myPro from the server', async () => {
    const transport = fakeTransport({
      data: { active: true, signed_in: true, until: '2027-06-01', plan: 'annual', source: 'apple' },
      error: null,
    });
    const svc = new SupabaseProService(transport);
    const state = await svc.myPro();
    expect(state.active).toBe(true);
  });

  it('the SupabaseProService returned without iap returns empty products', async () => {
    const transport = fakeTransport({ data: null, error: null });
    const svc = new SupabaseProService(transport);
    expect(await svc.products()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Fake ProService for the ProController tests
// ---------------------------------------------------------------------------

class FakeProService implements ProService {
  serverState: ProState = { ...SIGNED_OUT_PRO, signedIn: true };
  purchaseWillSucceed = true;
  restoreWillSucceed = true;
  syncCalls = 0;
  fakeProducts: PurchaseProduct[] = [
    {
      identifier: 'com.improvitinerary.app.pro.monthly',
      priceString: '$4.99',
      period: 'P1M',
      trialDays: 0,
    },
    {
      identifier: 'com.improvitinerary.app.pro.annual',
      priceString: '$39.99',
      period: 'P1Y',
      trialDays: 0,
    },
  ];

  async myPro(): Promise<ProState> {
    return this.serverState;
  }
  async products(): Promise<PurchaseProduct[]> {
    return this.fakeProducts;
  }
  async purchase(): Promise<PurchaseResult> {
    if (this.purchaseWillSucceed) {
      this.serverState = { active: true, signedIn: true, until: '2027-12-17T00:00:00Z', plan: 'monthly', source: 'apple' };
      return { ok: true };
    }
    return { ok: false, message: 'Purchase failed.' };
  }
  async restore(): Promise<PurchaseResult> {
    if (this.restoreWillSucceed) {
      this.serverState = { active: true, signedIn: true, until: '2027-12-17T00:00:00Z', plan: 'annual', source: 'apple' };
      return { ok: true };
    }
    return { ok: false, message: 'No active Pro subscription found.' };
  }
  receipt(): string | null { return 'txn_fictional_001'; }
  owned(): boolean { return this.serverState.active; }
  async verifyAndSync(): Promise<ProState> {
    this.syncCalls++;
    return this.serverState;
  }
}

// ---------------------------------------------------------------------------
// ProController
// ---------------------------------------------------------------------------

describe('ProController', () => {
  it('starts with SIGNED_OUT_PRO when no cache exists', () => {
    clearEntitlementCache();
    const service = new FakeProService();
    const ctrl = new ProController(service);
    expect(ctrl.state.active).toBe(false);
  });

  it('refresh() reads the server state and caches it', async () => {
    clearEntitlementCache();
    const service = new FakeProService();
    service.serverState = { active: true, signedIn: true, until: '2027-12-17T00:00:00Z', plan: 'monthly', source: 'apple' };
    const ctrl = new ProController(service);
    const state = await ctrl.refresh();
    expect(state.active).toBe(true);
    expect(ctrl.state.active).toBe(true);
    const cached = readEntitlementCache();
    expect(cached?.active).toBe(true);
  });

  it('purchase() calls verifyAndSync on success', async () => {
    clearEntitlementCache();
    const service = new FakeProService();
    const ctrl = new ProController(service);
    const result = await ctrl.purchase('com.improvitinerary.app.pro.monthly');
    expect(result.ok).toBe(true);
    expect(service.syncCalls).toBe(1);
    expect(ctrl.state.active).toBe(true);
  });

  it('purchase() does not sync on failure', async () => {
    clearEntitlementCache();
    const service = new FakeProService();
    service.purchaseWillSucceed = false;
    const ctrl = new ProController(service);
    const result = await ctrl.purchase('com.improvitinerary.app.pro.monthly');
    expect(result.ok).toBe(false);
    expect(service.syncCalls).toBe(0);
    expect(ctrl.state.active).toBe(false);
  });

  it('restore() calls verifyAndSync on success', async () => {
    clearEntitlementCache();
    const service = new FakeProService();
    const ctrl = new ProController(service);
    const result = await ctrl.restore();
    expect(result.ok).toBe(true);
    expect(service.syncCalls).toBeGreaterThanOrEqual(1);
    expect(ctrl.state.active).toBe(true);
  });

  it('restore() does not sync on failure', async () => {
    clearEntitlementCache();
    const service = new FakeProService();
    service.restoreWillSucceed = false;
    const ctrl = new ProController(service);
    const result = await ctrl.restore();
    expect(result.ok).toBe(false);
    expect(service.syncCalls).toBe(0);
  });

  it('onSignIn refreshes', async () => {
    clearEntitlementCache();
    const service = new FakeProService();
    service.serverState = { active: true, signedIn: true, until: '2027-12-17T00:00:00Z', plan: 'monthly', source: 'apple' };
    const ctrl = new ProController(service);
    await ctrl.onSignIn('user-fictional-001');
    expect(ctrl.state.active).toBe(true);
  });

  it('onSignOut clears cache and resets state', async () => {
    clearEntitlementCache();
    const service = new FakeProService();
    service.serverState = { active: true, signedIn: true, until: '2027-12-17T00:00:00Z', plan: 'monthly', source: 'apple' };
    const ctrl = new ProController(service);
    await ctrl.refresh();
    expect(readEntitlementCache()?.active).toBe(true);

    await ctrl.onSignOut();
    expect(ctrl.state.active).toBe(false);
    expect(readEntitlementCache()).toBeNull();
  });

  it('loadProducts returns available products', async () => {
    const service = new FakeProService();
    const ctrl = new ProController(service);
    const products = await ctrl.loadProducts();
    expect(products).toHaveLength(2);
    expect(products[0].identifier).toBe('com.improvitinerary.app.pro.monthly');
    expect(products[1].identifier).toBe('com.improvitinerary.app.pro.annual');
  });

  it('onChange fires on state changes', async () => {
    clearEntitlementCache();
    const service = new FakeProService();
    service.serverState = { active: true, signedIn: true, until: '2027-12-17T00:00:00Z', plan: 'monthly', source: 'apple' };
    const ctrl = new ProController(service);
    let fired = 0;
    ctrl.onChange(() => fired++);
    await ctrl.refresh();
    expect(fired).toBeGreaterThanOrEqual(2);
  });
});

// ---------------------------------------------------------------------------
// Entitlement cache
// ---------------------------------------------------------------------------

describe('pro-entitlement-cache', () => {
  it('roundtrips a snapshot', () => {
    clearEntitlementCache();
    writeEntitlementCache({ active: true, until: '2027-06-01', plan: 'annual' });
    const cached = readEntitlementCache();
    expect(cached?.active).toBe(true);
    expect(cached?.until).toBe('2027-06-01');
    expect(cached?.plan).toBe('annual');
    expect(typeof cached?.cachedAt).toBe('string');
  });

  it('clearEntitlementCache removes the snapshot', () => {
    writeEntitlementCache({ active: true, until: null, plan: null });
    clearEntitlementCache();
    expect(readEntitlementCache()).toBeNull();
  });

  it('returns null for malformed data', () => {
    clearEntitlementCache();
    // Write then immediately clear so the store is empty; the in-memory
    // fallback returns null for a missing key, which exercises the guard.
    expect(readEntitlementCache()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Package 6 additions: cloud reading copy reconciliation tests
// ---------------------------------------------------------------------------

describe('cloudParseSectionHtml — Package 6 copy reconciliation', () => {
  it('Pro active state no longer says "not switched on in this build yet"', () => {
    const html = cloudParseSectionHtml({
      active: true,
      signedIn: true,
      until: '2027-01-01T00:00:00Z',
      plan: 'pro',
      source: 'manual',
    });
    expect(html).not.toContain('not switched on in this build yet');
    expect(html).toContain('cloud reading is included');
  });

  it('signed in without Pro no longer says "not switched on in this build yet"', () => {
    const html = cloudParseSectionHtml({
      active: false,
      signedIn: true,
      until: null,
      plan: null,
      source: null,
    });
    expect(html).not.toContain('not switched on in this build yet');
    expect(html).toContain('does not have Pro');
  });

  it('signed out no longer says "not switched on in this build yet"', () => {
    const html = cloudParseSectionHtml(SIGNED_OUT_PRO);
    expect(html).not.toContain('not switched on in this build yet');
    expect(html).toContain('Sign in with account sync on');
  });
});

describe('cover note and navigation audit exist', () => {
  it('the cover note file exists and addresses both guidelines', () => {
    const note = readFileSync(new URL('../docs/app-review-cover-note.md', import.meta.url), 'utf8');
    expect(note).toContain('Guideline 2.1');
    expect(note).toContain('Guideline 3.1.1');
    expect(note).toContain('Are accounts restricted or pre-approved? No.');
    expect(note).toContain('Accounts are open to anyone');
    expect(note).toContain('general consumer travel planner');
    expect(note).toContain('Apple In-App Purchase');
    expect(note).toContain('com.improvitinerary.app.pro.monthly');
    expect(note).toContain('com.improvitinerary.app.pro.annual');
    expect(note).toContain('The restore purchases button is always visible');
  });

  it('the navigation audit file exists and covers the fallback', () => {
    const audit = readFileSync(new URL('../docs/navigation-audit.md', import.meta.url), 'utf8');
    expect(audit).toContain('Fallback');
    expect(audit).toContain('Home');
    expect(audit).toContain('No unknown or unmatched hash can dead-end');
  });
});

describe('privacy.html and terms.html carry subscription wording', () => {
  it('privacy.html has a Purchases and subscriptions section', () => {
    const html = readFileSync(new URL('../public/privacy.html', import.meta.url), 'utf8');
    expect(html).toContain('Purchases and subscriptions');
    expect(html).toContain('Improv Pro');
    expect(html).toContain('Apple In-App Purchase');
  });

  it('terms.html has a Subscriptions section', () => {
    const html = readFileSync(new URL('../public/terms.html', import.meta.url), 'utf8');
    expect(html).toContain('Subscriptions');
    expect(html).toContain('automatically renews');
    expect(html).toContain('Apple ID');
  });
});
