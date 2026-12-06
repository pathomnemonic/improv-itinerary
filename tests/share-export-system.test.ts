import { describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { createEditionShareLink } from '../src/core/edition-links';
import { buildInfographicEdition } from '../src/core/editions';
import { renderInfographicSvg } from '../src/core/infographic';
import type { BuddyEditionsInput } from '../src/core/editions';
import type { BookingDetails, Day, Item, ShareLink, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// System pass wiring for the share and export surfaces (UI phase 3,
// share and export leg): actions keep their data attributes, and the
// buttons and states around them take the tokenized roles (primary,
// secondary, danger) and the named surface classes the appended CSS
// layer governs. The inactive share state is a card, not bare text.

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

const TRIP: Trip = {
  id: 'trip_test',
  title: 'Andes and Altiplano',
  startDate: '2026-12-29',
  endDate: '2027-01-02',
  destinations: ['Lima'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY: Day = { id: 'day_1', tripId: TRIP.id, date: '2026-12-29', title: 'Lima arrival', note: '' };

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: TRIP.id,
    dayId: DAY.id,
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
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

const ITEMS: Item[] = [
  makeItem({
    id: 'flight',
    kind: 'booking',
    title: 'Flight to Lima',
    startMin: 990,
    endMin: 1125,
    booking: makeBooking({
      subtype: 'flight',
      provider: 'SkyAndes',
      reference: 'TESTREF123',
      fromCity: 'Panama City',
      toCity: 'Lima',
    }),
  }),
  makeItem({ id: 'anchor', title: 'Santo Domingo Convent visit', startMin: 840, endMin: 960, sortOrder: 2 }),
];

const INPUT: BuddyEditionsInput = {
  trip: TRIP,
  days: [DAY],
  items: ITEMS,
  checks: [],
  emergencyContacts: [],
};

type AppViews = {
  renderExports(tripId: string): Promise<void>;
  renderShare(token: string): Promise<void>;
  renderTripHub(tripId: string): Promise<void>;
};

async function setup(): Promise<{ repo: Repo; root: StubRoot; views: AppViews }> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(TRIP);
  await repo.saveDay(DAY);
  for (const item of ITEMS) await repo.saveItem(item);
  const root = new StubRoot();
  const app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  return { repo, root, views: app as unknown as AppViews };
}

function identity(id: string): { id: string; token: string; createdAtISO: string; createdBy: string } {
  return { id, token: 'token-' + id, createdAtISO: '2026-11-28T00:00:00Z', createdBy: 'user_1' };
}

function fullShareLink(): ShareLink {
  return {
    id: 'link_full',
    tripId: TRIP.id,
    token: 'token-link_full',
    createdAtISO: '2026-11-28T00:00:00Z',
    revoked: false,
    createdBy: 'user_1',
  };
}

describe('exports view: tokenized roles on the share surfaces', () => {
  it('edition create buttons are secondary, the copy button is secondary, and the summary and snapshot carry their classes', async () => {
    const { root, views } = await setup();
    await views.renderExports(TRIP.id);
    expect(root.innerHTML).toContain('class="btn-secondary" data-action="edition-share-create"');
    expect(root.innerHTML).toContain('class="share-copy-button btn-secondary"');
    expect(root.innerHTML).toContain('exports-summary__line');
    expect(root.innerHTML).toContain('export-snapshot__line');
    expect(root.innerHTML).toContain('share-preview');
    expect(root.innerHTML).toContain('<h2>Share with family</h2>');
    expect(root.innerHTML).toContain('<h2>Share with a trusted contact</h2>');
    expect(root.innerHTML).toContain('What the recipient sees');
    expect(root.innerHTML).toContain('Share with family (simple)');
  });

  it('a listed edition link revokes under the danger role', async () => {
    const { repo, root, views } = await setup();
    await repo.saveShareLink(createEditionShareLink(INPUT, 'family', identity('link_family')));
    await views.renderExports(TRIP.id);
    expect(root.innerHTML).toContain('class="btn-danger share-revoke" data-action="share-revoke"');
    expect(root.innerHTML).toContain('class="edition-link"');
  });
});

describe('trip hub share card: tokenized roles', () => {
  it('create is primary and a listed link revokes under the danger role', async () => {
    const { repo, root, views } = await setup();
    await repo.saveShareLink(fullShareLink());
    await views.renderTripHub(TRIP.id);
    expect(root.innerHTML).toContain('class="btn-primary" data-action="share-create"');
    expect(root.innerHTML).toContain('class="btn-danger share-revoke" data-action="share-revoke"');
    expect(root.innerHTML).toContain('class="plain share-links"');
    expect(root.innerHTML).toContain('id="share-out" class="share-out"');
  });

  // Without an account the Safety check ins card cannot offer the
  // alert form; it must still give a working way to the safety buddy
  // edition instead of naming the exports page in plain text only.
  it('the safety card links to the safety buddy edition when alerts need an account', async () => {
    const { root, views } = await setup();
    await views.renderTripHub(TRIP.id);
    expect(root.innerHTML).toContain('<h2>Safety check ins</h2>');
    expect(root.innerHTML).toContain(
      '<a class="button" href="#/trip/' + TRIP.id + '/exports">Open the safety buddy edition</a>',
    );
  });
});

describe('share receive pages: governed day cards and the inactive card', () => {
  it('the ordinary link renders share day cards with share rows', async () => {
    const { repo, root, views } = await setup();
    await repo.saveShareLink(fullShareLink());
    await views.renderShare('token-link_full');
    expect(root.innerHTML).toContain('class="share-receive__title">Shared itinerary');
    expect(root.innerHTML).toContain('class="card share-day"');
    expect(root.innerHTML).toContain('class="share-row"');
  });

  it('an edition link renders share day cards, and an unknown token renders the inactive card', async () => {
    const { repo, root, views } = await setup();
    await repo.saveShareLink(createEditionShareLink(INPUT, 'family', identity('link_family')));
    await views.renderShare('token-link_family');
    expect(root.innerHTML).toContain('class="card share-day"');
    expect(root.innerHTML).toContain('class="share-row"');
    expect(root.innerHTML).toContain('Share with family');
    await views.renderShare('token-missing');
    expect(root.innerHTML).toContain('class="card share-inactive"');
    expect(root.innerHTML).toContain('class="share-inactive__title">This share link is not active.');
    expect(root.innerHTML).toContain('Ask the traveler for a fresh link.');
  });
});

describe('infographic rendering: the title takes the display face', () => {
  it('the trip title text uses the serif stack and body lines stay on the sans stack', () => {
    const svg = renderInfographicSvg(buildInfographicEdition(TRIP, [DAY], ITEMS));
    const titleLine = svg.split('\n').find((l) => l.includes('Andes and Altiplano'));
    expect(titleLine).toContain('Palatino');
    expect(titleLine).toContain('font-weight="800"');
    const bodyLine = svg.split('\n').find((l) => l.includes('Santo Domingo Convent visit'));
    expect(bodyLine).toContain('font-family="sans-serif"');
  });
});
