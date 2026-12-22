// Pins for audit spot fixes batch 14 (slice 69: S69-2 to S69-7).
// S69-1 landed later (ruling R69-3): the .place segment is gone and the Defect 31 fixture carries its place as a Where line. It was NOT in this batch: its removal of the .place
// segment from info-tiles.ts's address chain breaks the
// deliberate Defect 31 gate at tests/item-detail-rendering.test.ts
// (b), which pins the place text as the Directions tile value
// for the screenshot shaped item; the conflict is recorded in
// the landing record for the design side to settle. Each
// discriminating pin below fails on the pre fix tree (negative
// controls run at settlement, one file at a time) and passes
// with its fix in place; preservation pins pass on both trees.
//
// S69-2, S69-3 and S69-4 are behavioral on the pure functions.
// S69-5 is two source pins (the interface declaration and the
// cast free call) plus one behavioral pin on the chip's stale
// path, whose behavior the cast already reached on the pre fix
// tree and tests/forecast-last-good.test.ts also covers: the
// defect was the seam's declared shape, which only the source
// pins and tsc can see. S69-6 and S69-7 are behavioral against
// wireImportHub on a stub root: the hub's wiring runs against a
// live DOM root, and the stub supplies only the elements each
// pin exercises, in the pattern of the fake DOM tests.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import type { DailyForecast } from '../src/core/forecast';
import type { ForecastProvider } from '../src/services/weather';
import type { EmailInboxService, HeldEmailSummary } from '../src/services/email-inbox';
import type { Repo } from '../src/services/repo';
import { buildShareContext } from '../src/ui/location-share-context';
import { glanceStripFor } from '../src/ui/glance-strip';
import { layoutTrack } from '../src/ui/journey';
import { mount as mountForecastChip } from '../src/ui/forecast-chip';
import { wireImportHub, type ImportHubDeps } from '../src/ui/import-hub';
import { FakeElement, installFakeDocument } from './fake-dom';

const SRC = (p: string): string => readFileSync(join(__dirname, '..', p), 'utf8');

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'anchor',
    title: 'Item ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'x',
    visibility: 'private',
    createdAtISO: '',
    ...patch,
  };
}

const flush = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
};

// ----------------------------------------------------------------
// S69-2: buildShareContext's current test falls back to the
// item's own durationMin when endMin is null, before the 60
// minute convention.

describe('S69-2: the share context honours durationMin', () => {
  const ctx = (items: Item[], nowMin: number) =>
    buildShareContext({
      tripId: 't',
      items,
      nowMin,
      dayEndMs: null,
      tzOffsetMin: null,
      from: null,
      contacts: [],
      recipient: null,
    });

  it('a long stop that stated its length is still current past the first hour', () => {
    const stop = item({ title: 'Long museum', startMin: 600, endMin: null, durationMin: 180 });
    const c = ctx([stop], 700);
    expect(c.place).toBe('Long museum');
    expect(c.statusText).not.toBeNull();
  });

  it('the same stop is no longer current once its stated length has run (preservation)', () => {
    const stop = item({ title: 'Long museum', startMin: 600, endMin: null, durationMin: 180 });
    expect(ctx([stop], 800).place).toBeNull();
  });

  it('an item stating no length keeps the 60 minute convention (preservation)', () => {
    const stop = item({ title: 'Quick stop', startMin: 600, endMin: null, durationMin: null });
    expect(ctx([stop], 630).place).toBe('Quick stop');
    expect(ctx([stop], 700).place).toBeNull();
  });
});

// ----------------------------------------------------------------
// S69-3: a sunset after local midnight draws its sun arc to the
// day's edge instead of dropping it.

describe('S69-3: the glance strip keeps a post midnight sunset', () => {
  it('Reykjavik on Jun 21, 2026 draws the arc, labelled with the after midnight set', () => {
    const stop = item({ startMin: 600, endMin: 660, coords: { lat: 64.1466, lng: -21.9426 } });
    const html = glanceStripFor({ dateISO: '2026-06-21', items: [stop], zone: 'Atlantic/Reykjavik' }, 720);
    expect(html).toContain('dstrip__arc');
    expect(html).toContain('sunset 12:04 AM');
  });

  it('an ordinary sunset still draws (preservation)', () => {
    const stop = item({ startMin: 600, endMin: 660, coords: { lat: 35.6762, lng: 139.6503 } });
    const html = glanceStripFor({ dateISO: '2026-06-21', items: [stop], zone: 'Asia/Tokyo' }, 720);
    expect(html).toContain('dstrip__arc');
  });
});

// ----------------------------------------------------------------
// S69-4: a loose pick whose durationMin is 0 seats the visible
// minimum band, not a zero length one.

describe('S69-4: the loose band minimum', () => {
  it('a durationMin of 0 seats a 30 minute band', () => {
    const pick = item({ kind: 'bench', title: 'Zero length pick', daypart: 'morning', durationMin: 0 });
    const layout = layoutTrack({ stops: [pick] });
    const loose = layout.segments.filter((s) => s.type === 'loose');
    expect(loose).toHaveLength(1);
    expect(loose[0].endMin - loose[0].startMin).toBe(30);
  });

  it('a stated 90 minutes still seats 90 (preservation)', () => {
    const pick = item({ kind: 'bench', title: 'Long pick', daypart: 'morning', durationMin: 90 });
    const layout = layoutTrack({ stops: [pick] });
    const loose = layout.segments.filter((s) => s.type === 'loose');
    expect(loose).toHaveLength(1);
    expect(loose[0].endMin - loose[0].startMin).toBe(90);
  });
});

// ----------------------------------------------------------------
// S69-5: lastGoodFor is declared on the ForecastProvider
// interface and the chip calls it without a cast.

describe('S69-5: lastGoodFor on the declared seam', () => {
  it('the interface declares lastGoodFor', () => {
    expect(SRC('src/services/weather.ts')).toContain(
      'lastGoodFor?(place: string, dateISO: string): StoredForecast | null;',
    );
  });

  it('the chip calls it on the provider with no cast', () => {
    const src = SRC('src/ui/forecast-chip.ts');
    expect(src).toContain('options.provider.lastGoodFor?.(place, options.dateISO)');
    expect(src).not.toContain('as { lastGoodFor?');
  });

  it('a provider carrying lastGoodFor still shows the stale chip (preservation)', async () => {
    installFakeDocument();
    const forecast: DailyForecast = {
      date: '2027-03-10',
      place: 'Bangkok',
      highC: 31.4,
      lowC: 24.6,
      weatherCode: 0,
      label: 'Clear',
    } as DailyForecast;
    const provider: ForecastProvider = {
      id: 'fake',
      forecastFor: async () => null,
      lastGoodFor: () => ({ forecast, fetchedAtMs: Date.now() }),
    };
    const container = new FakeElement('div');
    mountForecastChip(container as unknown as HTMLElement, {
      provider,
      place: 'Bangkok',
      dateISO: '2027-03-10',
    });
    await flush();
    const chip = container.children[0];
    expect(chip.hidden).toBe(false);
    expect(chip.className).toContain('forecast-chip--stale');
    expect(chip.textContent).toContain('Clear');
  });
});

// ----------------------------------------------------------------
// S69-6 and S69-7: wireImportHub on a stub root.

function hubRoot(map: Record<string, FakeElement | null>): HTMLElement {
  return {
    isConnected: true,
    querySelector: (sel: string) => map[sel] ?? null,
    querySelectorAll: () => [],
  } as unknown as HTMLElement;
}

function hubDeps(emailInboxService: EmailInboxService | null): ImportHubDeps {
  return {
    repo: {} as unknown as Repo,
    author: 'traveler',
    onOtherText: () => undefined,
    onImported: () => undefined,
    emailInboxService,
  };
}

const htmlOf = (el: FakeElement): string =>
  (el as unknown as { innerHTML?: string }).innerHTML ?? '';

// wireImportHub's review back helper registers a popstate listener
// on window at wiring time; the node test environment has none.
function stubWindow(): void {
  Object.defineProperty(globalThis, 'window', {
    value: { addEventListener: () => undefined, removeEventListener: () => undefined },
    configurable: true,
  });
}

describe('S69-6: the held summaries cache is scoped to the mount', () => {
  const summary: HeldEmailSummary = {
    id: 'e1',
    receivedAt: '2026-12-20T00:00:00Z',
    expiresAt: '2027-01-01T00:00:00Z',
    senderDisplay: 'Ferry Co',
    subject: 'Ferry booking held',
    attachmentsDiscarded: false,
    bodyAvailable: true,
  };
  const svc = (refresh: () => Promise<HeldEmailSummary[]>): EmailInboxService => ({
    refresh,
    pickup: async () => {
      throw new Error('unused');
    },
    dismissRemote: async () => undefined,
    dismissDraft: async () => undefined,
    markImported: async () => undefined,
    flushAcknowledgements: async () => undefined,
    drafts: async () => [],
  });

  it('a remount whose first refresh fails shows no earlier mount summaries', async () => {
    stubWindow();
    const mount1 = new FakeElement('div');
    await wireImportHub(hubRoot({ '#import-hub-emails': mount1 }), hubDeps(svc(async () => [summary])));
    await flush();
    expect(htmlOf(mount1)).toContain('Ferry booking held');

    const mount2 = new FakeElement('div');
    await wireImportHub(
      hubRoot({ '#import-hub-emails': mount2 }),
      hubDeps(
        svc(async () => {
          throw new Error('offline');
        }),
      ),
    );
    await flush();
    expect(htmlOf(mount2)).not.toContain('Ferry booking held');
    expect(htmlOf(mount2)).toContain('You are offline');
  });
});

describe('S69-7: the Paste button retries the clipboard read on first focus', () => {
  const BOOKING_TEXT =
    'Booking confirmation: your flight departs at 10:30 on Mar 5, 2027, from Terminal 2, gate 14. Thank you for booking with us.';
  const realNavigator = (globalThis as { navigator?: unknown }).navigator;

  function stubClipboard(readText: () => Promise<string>): void {
    Object.defineProperty(globalThis, 'navigator', {
      value: { clipboard: { readText } },
      configurable: true,
    });
  }

  afterAll(() => {
    Object.defineProperty(globalThis, 'navigator', { value: realNavigator, configurable: true });
  });

  it('a refused wiring time read is retried once on the textarea first focus', async () => {
    stubWindow();
    let calls = 0;
    stubClipboard(async () => {
      calls += 1;
      if (calls === 1) throw new Error('refused');
      return BOOKING_TEXT;
    });
    const text = new FakeElement('textarea');
    const btn = new FakeElement('button');
    btn.hidden = true;
    await wireImportHub(
      hubRoot({ '#doc-import-text': text, '#import-paste-btn': btn }),
      hubDeps(null),
    );
    await flush();
    expect(calls).toBe(1);
    expect(btn.hidden).toBe(true);

    text.dispatch('focus', {});
    await flush();
    expect(calls).toBe(2);
    expect(btn.hidden).toBe(false);

    text.dispatch('focus', {});
    await flush();
    expect(calls).toBe(2);
  });

  it('a wiring time success needs no retry (preservation)', async () => {
    stubWindow();
    let calls = 0;
    stubClipboard(async () => {
      calls += 1;
      return BOOKING_TEXT;
    });
    const text = new FakeElement('textarea');
    const btn = new FakeElement('button');
    btn.hidden = true;
    await wireImportHub(
      hubRoot({ '#doc-import-text': text, '#import-paste-btn': btn }),
      hubDeps(null),
    );
    await flush();
    expect(calls).toBe(1);
    expect(btn.hidden).toBe(false);

    text.dispatch('focus', {});
    await flush();
    expect(calls).toBe(1);
  });
});
