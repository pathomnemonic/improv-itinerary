import { beforeAll, describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import {
  ESSENTIALS_CONTENT,
  ESSENTIALS_CONTENT_SOURCE_NOTE,
  essentialsForTrip,
  essentialsSourceNote,
} from '../src/data/essentials-content';
import { US_EMBASSIES } from '../src/data/embassies';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import {
  composeWhereAmIMessage,
  whereAmIAnchorForItem,
  whereAmISmsUrl,
} from '../src/core/where-am-i';
import { mount as mountEssentialsSafety } from '../src/ui/essentials-safety';
import { mount as mountWhereAmI } from '../src/ui/where-am-i';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Essentials trust (ideal form round 1, proposals 17, 18, 19, 24):
// safety data carries only the provenance the project actually
// earned, the no signal line stands once on the Essentials screen,
// text my coordinates composes only from a real fix, and the
// sharing surfaces say the two honest things out loud.

beforeAll(() => {
  installFakeDocument();
});

function tripWith(destinations: string[]): Trip {
  return {
    id: 'trip_x',
    title: 'Fictional trip',
    startDate: '2027-06-01',
    endDate: '2027-06-08',
    destinations,
    createdBy: 'user_1',
    createdAtISO: '2027-05-01T00:00:00Z',
  };
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe('provenance: embassy phones', () => {
  it('every phone entry carries the Nov 29, 2026 switchboard check, and no other entry claims one', () => {
    let withPhone = 0;
    for (const entry of US_EMBASSIES) {
      if (entry.phone) {
        withPhone++;
        expect(entry.phoneCheckedOn, entry.name).toBe('2026-11-29');
        expect(entry.phoneSourceNote, entry.name).toContain("mission's main switchboard");
      } else {
        // Nothing was checked for a mission with no listed phone,
        // so nothing is stamped.
        expect(entry.phoneCheckedOn, entry.name).toBeUndefined();
        expect(entry.phoneSourceNote, entry.name).toBeUndefined();
      }
    }
    // The spec drive verified 18 of 18 published numbers.
    expect(withPhone).toBe(18);
  });
});

describe('provenance: essentials content', () => {
  it('every entry states its provenance in plain words, never as a verification', () => {
    for (const content of Object.values(ESSENTIALS_CONTENT)) {
      expect(content.sourceNote, content.country).toBe(essentialsSourceNote(content.country));
      expect(content.sourceNote, content.country).toContain(content.country + ': written for this app on 28 November 2026');
      expect(content.sourceNote, content.country).toContain('UK foreign travel advice for ' + content.country);
      expect(content.sourceNote, content.country).toContain('not when it was verified');
      expect(content.sourceNote, content.country).toContain('general travel guidance');
      expect(content.sourceNote, content.country).not.toContain('docs/');
      expect(content.sourceNote, content.country).toContain('not as a verification');
    }
  });
});

describe('essentials safety view: provenance and the standing line', () => {
  it('shows the standing no signal line exactly once, however many countries the trip visits', () => {
    const container = new FakeElement('div');
    const handle = mountEssentialsSafety(container as unknown as HTMLElement, {
      sections: essentialsForTrip(tripWith(['Lisbon', 'Bangkok'])),
    });
    expect(countOccurrences(container.textContent, 'any available mobile network')).toBe(1);
    expect(container.textContent).toContain(
      'call the emergency number even when your own carrier shows no signal',
    );
    handle.destroy();
  });

  it('shows the phones checked line on the Lisbon embassy section', () => {
    const { trip } = buildSampleLisbonPorto();
    const container = new FakeElement('div');
    const handle = mountEssentialsSafety(container as unknown as HTMLElement, {
      sections: essentialsForTrip(trip),
    });
    expect(container.textContent).toContain('Phones checked Nov 29, 2026');
    expect(container.textContent).toContain("missions' main switchboards");
    handle.destroy();
  });

  it('shows no phones checked line where no listed mission carries a checked phone', () => {
    const container = new FakeElement('div');
    const handle = mountEssentialsSafety(container as unknown as HTMLElement, {
      sections: essentialsForTrip(tripWith(['Barcelona'])),
    });
    // The Barcelona consulate entry carries no phone, so no check
    // is claimed for this section.
    expect(container.textContent).toContain('U.S. Consulate General Barcelona');
    expect(container.textContent).not.toContain('Phones checked');
    handle.destroy();
  });

  it('shows the content source line, labeled as a source', () => {
    const { trip } = buildSampleLisbonPorto();
    const container = new FakeElement('div');
    const handle = mountEssentialsSafety(container as unknown as HTMLElement, {
      sections: essentialsForTrip(trip),
    });
    expect(container.textContent).toContain('general travel guidance');
    expect(container.textContent).toContain('not as a verification');
    handle.destroy();
  });
});

const FIX = { lat: 13.7563, lng: 100.5018 };

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_x',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Untitled',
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
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2027-05-01T00:00:00Z',
    ...overrides,
  };
}

describe('where am i composition', () => {
  it('composes the fix and the anchor with its stored address', () => {
    const item = makeItem({
      kind: 'booking',
      title: 'Fictional River Hotel',
      booking: {
        subtype: 'hotel',
        provider: '',
        reference: '',
        address: '12 Fictional Road, Bangkok',
        cutoffs: [],
      },
    });
    const anchor = whereAmIAnchorForItem(item);
    expect(anchor).toEqual({
      name: 'Fictional River Hotel',
      address: '12 Fictional Road, Bangkok',
    });
    expect(composeWhereAmIMessage(FIX, anchor)).toBe(
      'My location: 13.7563, 100.5018. Anchor: Fictional River Hotel, 12 Fictional Road, Bangkok.',
    );
  });

  it('composes the fix and an anchor that carries no address', () => {
    const anchor = whereAmIAnchorForItem(makeItem({ title: 'Fictional Night Market' }));
    expect(anchor).toEqual({ name: 'Fictional Night Market', address: null });
    expect(composeWhereAmIMessage(FIX, anchor)).toBe(
      'My location: 13.7563, 100.5018. Anchor: Fictional Night Market.',
    );
  });

  it('composes the fix alone when there is no anchor', () => {
    expect(whereAmIAnchorForItem(null)).toBeNull();
    expect(composeWhereAmIMessage(FIX, null)).toBe('My location: 13.7563, 100.5018.');
  });

  it('composes nothing without a fix, and nothing from an invalid fix', () => {
    const anchor = whereAmIAnchorForItem(makeItem({ title: 'Fictional Night Market' }));
    expect(composeWhereAmIMessage(null, anchor)).toBeNull();
    expect(composeWhereAmIMessage(undefined, anchor)).toBeNull();
    expect(composeWhereAmIMessage({ lat: 999, lng: 0 }, anchor)).toBeNull();
    expect(composeWhereAmIMessage({ lat: Number.NaN, lng: 0 }, anchor)).toBeNull();
  });

  it('builds an sms: link carrying the composed body', () => {
    const message = composeWhereAmIMessage(FIX, null) as string;
    const url = whereAmISmsUrl(message);
    expect(url.startsWith('sms:?&body=')).toBe(true);
    expect(decodeURIComponent(url.slice('sms:?&body='.length))).toBe(message);
  });
});

describe('where am i view', () => {
  async function flush(): Promise<void> {
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
  }

  it('renders the sms: action when a fix is available', async () => {
    const container = new FakeElement('div');
    const handle = mountWhereAmI(container as unknown as HTMLElement, {
      getFix: async () => FIX,
      anchor: { name: 'Fictional River Hotel', address: '12 Fictional Road, Bangkok' },
    });
    await flush();
    const links = findAll(container, 'a');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe('Text my coordinates');
    const href = links[0].getAttribute('href') as string;
    expect(href.startsWith('sms:?&body=')).toBe(true);
    expect(decodeURIComponent(href.slice('sms:?&body='.length))).toContain('13.7563, 100.5018');
    expect(decodeURIComponent(href.slice('sms:?&body='.length))).toContain(
      'Fictional River Hotel',
    );
    handle.destroy();
  });

  it('shows the honest no fix state, and no sms: link, when the locate interface reports none', async () => {
    const container = new FakeElement('div');
    const handle = mountWhereAmI(container as unknown as HTMLElement, {
      getFix: async () => null,
      anchor: { name: 'Fictional River Hotel', address: null },
    });
    await flush();
    expect(container.textContent).toContain('No location fix yet');
    expect(findAll(container, 'a')).toHaveLength(0);
    handle.destroy();
  });
});

// Sharing honesty copy, following the edition links wiring pattern:
// the exports view is where share links and editions are created.

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

const SHARE_TRIP: Trip = {
  id: 'trip_test',
  title: 'Fictional trip',
  startDate: '2027-06-01',
  endDate: '2027-06-03',
  destinations: ['Bangkok'],
  createdBy: 'user_1',
  createdAtISO: '2027-05-01T00:00:00Z',
};

const SHARE_DAY: Day = {
  id: 'day_1',
  tripId: SHARE_TRIP.id,
  date: '2027-06-01',
  title: 'Arrival',
  note: '',
};

type AppViews = {
  renderExports(tripId: string): Promise<void>;
  renderEssentials(tripId: string): Promise<void>;
};

async function setupApp(): Promise<{ root: StubRoot; views: AppViews }> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(SHARE_TRIP);
  await repo.saveDay(SHARE_DAY);
  const root = new StubRoot();
  const app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  return { root, views: app as unknown as AppViews };
}

describe('sharing honesty copy', () => {
  it('the exports view says a downloaded or sent copy cannot be revoked, only the link can', async () => {
    const { root, views } = await setupApp();
    await views.renderExports(SHARE_TRIP.id);
    expect(root.innerHTML).toContain(
      'A copy you download or send cannot be revoked. Only the link can.',
    );
  });

  it("the safety buddy edition's creation surface says sharing is not monitoring", async () => {
    const { root, views } = await setupApp();
    await views.renderExports(SHARE_TRIP.id);
    expect(root.innerHTML).toContain(
      'Sharing your itinerary does not mean anyone is watching it or will respond in an emergency.',
    );
    // The line sits on the buddy card, beside its link creation.
    const buddyCardAt = root.innerHTML.indexOf('Share with a trusted contact');
    const lineAt = root.innerHTML.indexOf('does not mean anyone is watching it');
    const createAt = root.innerHTML.indexOf('Create the trusted contact live link');
    expect(buddyCardAt).toBeGreaterThanOrEqual(0);
    expect(lineAt).toBeGreaterThan(buddyCardAt);
    expect(createAt).toBeGreaterThan(lineAt);
  });

  it('the Essentials view carries the text my coordinates mount', async () => {
    const { root, views } = await setupApp();
    await views.renderEssentials(SHARE_TRIP.id);
    expect(root.innerHTML).toContain('id="where-am-i-mount"');
  });
});
