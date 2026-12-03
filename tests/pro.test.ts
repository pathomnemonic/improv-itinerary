import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  LocalProService,
  SIGNED_OUT_PRO,
  SupabaseProService,
  proStateFromRpc,
  type ProRpcTransport,
  type ProState,
} from '../src/services/pro';
import { AccountSyncController } from '../src/services/account-sync';
import { TieredParseService, type ParseFunctionTransport } from '../src/services/parse';
import { cloudParseSectionHtml } from '../src/ui/pro-settings';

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
    return new AccountSyncController({
      local: {} as never,
      gate: {} as never,
      remote: {} as never,
      auth: {} as never,
      ...(pro ? { pro } : {}),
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
    expect(html).toContain('not switched on in this build yet');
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
    expect(html).toContain('not switched on in this build yet');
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
    expect(mainSource).toContain('createProService(client)');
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
