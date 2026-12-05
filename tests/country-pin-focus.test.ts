import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { ENTRY_RULES } from '../src/data/entry-rules';
import {
  ESSENTIALS_CONTENT_SOURCE_NOTE,
  type EssentialsSection,
} from '../src/data/essentials-content';
import { mount as mountEssentialsSafety } from '../src/ui/essentials-safety';
import { mount as mountEntryCards } from '../src/ui/entry-cards';
import type { EntryEvent } from '../src/core/readiness-gen';
import type { Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import { FakeElement, installFakeDocument } from './fake-dom';

// Regression tests for the report: tapping "Review Vietnam info" on
// the Plan view opened the generic Essentials page from the top
// instead of the Vietnam content. The pin now names its country in
// the Essentials route, the country's own blocks on that page carry
// the country as a data attribute, and the shell scrolls the named
// country's block into view after the render (the scrollToDay
// pattern: it must run after render()'s own scroll to top reset,
// which is why the scroll application is pinned at the source
// segment, as other shell wiring is in this suite).

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

type AppPins = {
  countryPin(trip: Trip, event: EntryEvent, ready: number, total: number): string;
};

const TRIP: Trip = {
  id: 'trip_1',
  title: 'Southeast Asia',
  startDate: '2027-01-02',
  endDate: '2027-01-16',
  destinations: ['Bangkok', 'Hanoi'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-30T00:00:00Z',
};

function entryEvent(country: string): EntryEvent {
  return { country, entryDate: '2027-01-10', dayId: 'day_9', entryItem: null, kind: 'flight-in' };
}

let pins: AppPins;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = { hash: '#/' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  const app = new App(
    new StubRoot() as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  pins = app as unknown as AppPins;
});

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
});

describe('the country pin names its country in the Essentials route', () => {
  it('links Vietnam to the Vietnam segment of Essentials', () => {
    const html = pins.countryPin(TRIP, entryEvent('Vietnam'), 0, 1);
    expect(html).toContain('Review Vietnam info');
    expect(html).toContain('href="#/trip/trip_1/essentials/Vietnam"');
  });

  it('encodes a country name with a space', () => {
    const html = pins.countryPin(TRIP, entryEvent('United States'), 0, 0);
    expect(html).toContain('href="#/trip/trip_1/essentials/United%20States"');
  });
});

describe('the Essentials blocks carry their country for the focus scroll', () => {
  beforeAll(() => {
    installFakeDocument();
  });

  function section(country: string): EssentialsSection {
    return {
      content: {
        country,
        sourceNote: ESSENTIALS_CONTENT_SOURCE_NOTE,
        emergency: [{ label: 'All emergencies', number: '112' }],
        safetyNotes: ['A safety note.'],
        healthNotes: ['A health note.'],
        cityNotes: {},
      },
      cities: [],
    };
  }

  it('each safety country block carries data-country', () => {
    const container = new FakeElement('div');
    mountEssentialsSafety(container as unknown as HTMLElement, {
      sections: [section('Thailand'), section('Portugal')],
    });
    const blocks: FakeElement[] = [];
    const walk = (el: FakeElement): void => {
      if (el.className.split(' ').includes('essentials-safety__country')) blocks.push(el);
      for (const child of el.children) walk(child);
    };
    walk(container);
    expect(blocks.map((b) => b.dataset.country)).toEqual(['Thailand', 'Portugal']);
  });

  it('the Vietnam entry card carries data-country (Vietnam has no safety section)', () => {
    const rule = ENTRY_RULES.find((r) => r.id === 'vn-evisa');
    expect(rule).toBeDefined();
    const container = new FakeElement('div');
    mountEntryCards(container as unknown as HTMLElement, {
      entries: [
        { rule: rule!, arrivalDate: '2027-01-10', today: '2026-12-05', triggerItem: null, check: null },
      ],
    });
    const cards: FakeElement[] = [];
    const walk = (el: FakeElement): void => {
      if (el.className.split(' ').includes('entry-card')) cards.push(el);
      for (const child of el.children) walk(child);
    };
    walk(container);
    expect(cards).toHaveLength(1);
    expect(cards[0].dataset.country).toBe('Vietnam');
  });
});

describe('the shell wiring for the country focus', () => {
  const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

  it('routes the essentials country segment into renderEssentials', () => {
    expect(appSource).toContain(
      "await this.renderEssentials(parts[1], parts[3] ?? null);",
    );
  });

  it('applies the country focus after the scroll to top reset, beside scrollToDay', () => {
    const resetAt = appSource.indexOf('window.scrollTo(0, 0)');
    const focusAt = appSource.indexOf('this.scrollToCountry');
    expect(resetAt).toBeGreaterThan(-1);
    expect(focusAt).toBeGreaterThan(resetAt);
  });
});
