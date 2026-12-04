import { describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { createEditionShareLink, isEditionLink } from '../src/core/edition-links';
import type { BuddyEditionsInput } from '../src/core/editions';
import type { BookingDetails, Day, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Wiring tests for the exports view and the public share page: the
// exports view offers a live link and a Google Docs file per edition,
// and the share page renders the payload an edition link carries.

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

const CONTACTS = ['Emergency contact, +1 520-555-0142'];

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
    costAmount: 675.8,
    costCurrency: 'USD',
    booking: makeBooking({
      subtype: 'flight',
      provider: 'SkyAndes',
      reference: 'TESTREF123',
      carrier: 'SA',
      flightNumber: '835',
      fromCode: 'PTY',
      toCode: 'LIM',
      fromCity: 'Panama City',
      toCity: 'Lima',
      departureUtc: '2026-12-29T08:30:00Z',
      arrivalUtc: '2026-12-29T11:45:00Z',
    }),
  }),
  makeItem({ id: 'anchor', title: 'Santo Domingo Convent visit', startMin: 840, endMin: 960, sortOrder: 2 }),
];

const INPUT: BuddyEditionsInput = {
  trip: TRIP,
  days: [DAY],
  items: ITEMS,
  checks: [],
  emergencyContacts: CONTACTS,
};

type AppViews = {
  renderExports(tripId: string): Promise<void>;
  renderShare(token: string): Promise<void>;
  handleAction(data: Record<string, string>, el: unknown): Promise<void>;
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

describe('exports view: per edition live links and Google Docs files', () => {
  it('offers a create button per edition and a Download for Google Docs per edition', async () => {
    const { root, views } = await setup();
    await views.renderExports(TRIP.id);
    expect(root.innerHTML).toContain('data-action="edition-share-create"');
    expect(root.innerHTML).toContain('data-edition="family"');
    expect(root.innerHTML).toContain('data-edition="buddy"');
    expect(root.innerHTML).toContain('Create the family live link');
    expect(root.innerHTML).toContain('Create the trusted contact live link');
    expect(root.innerHTML.match(/Download for Google Docs/g)).toHaveLength(2);
    expect(root.innerHTML).toContain('download="family-edition.html"');
    expect(root.innerHTML).toContain('download="safety-buddy-edition.html"');
    // Honest label: a file to open in Docs, not a Drive connection.
    expect(root.innerHTML).toContain('A file to open in Google Docs');
    expect(root.innerHTML).toContain('The app does not save it to Drive');
  });

  it('lists a created edition link with its own revoke action, and the other edition still offers create', async () => {
    const { repo, root, views } = await setup();
    const family = createEditionShareLink(INPUT, 'family', identity('link_family'));
    await repo.saveShareLink(family);
    await views.renderExports(TRIP.id);
    expect(root.innerHTML).toContain('#/share/token-link_family');
    expect(root.innerHTML).toContain('data-action="share-revoke"');
    expect(root.innerHTML).toContain('data-link="link_family"');
    expect(root.innerHTML).not.toContain('Create the family live link');
    expect(root.innerHTML).toContain('Create the trusted contact live link');
  });
});

describe('exports view: the edition-share-create action through the app handler', () => {
  it('creates one live link per edition, and firing create twice mints no second link', async () => {
    const { repo, views } = await setup();
    (globalThis as { location?: unknown }).location = {
      hash: '#/trip/' + TRIP.id + '/exports',
    };
    (globalThis as { window?: unknown }).window = {
      scrollTo: () => undefined,
      addEventListener: () => undefined,
    };
    await views.handleAction(
      { action: 'edition-share-create', trip: TRIP.id, edition: 'family' },
      null,
    );
    let links = (await repo.listShareLinks(TRIP.id)).filter((l) => !l.revoked);
    expect(links).toHaveLength(1);
    expect(isEditionLink(links[0], 'family')).toBe(true);
    const firstId = links[0].id;

    // A second fire of the same create action is a no op: the exports
    // view lists one link per edition, so a second live link would be
    // invisible there and unrevocable.
    await views.handleAction(
      { action: 'edition-share-create', trip: TRIP.id, edition: 'family' },
      null,
    );
    links = (await repo.listShareLinks(TRIP.id)).filter((l) => !l.revoked);
    expect(links).toHaveLength(1);
    expect(links[0].id).toBe(firstId);

    // The other edition is independent: its create still mints its link.
    await views.handleAction(
      { action: 'edition-share-create', trip: TRIP.id, edition: 'buddy' },
      null,
    );
    links = (await repo.listShareLinks(TRIP.id)).filter((l) => !l.revoked);
    expect(links).toHaveLength(2);
    expect(links.some((l) => isEditionLink(l, 'buddy'))).toBe(true);
  });

  it('two concurrent create activations mint exactly one link', async () => {
    const { repo, views } = await setup();
    (globalThis as { location?: unknown }).location = {
      hash: '#/trip/' + TRIP.id + '/exports',
    };
    (globalThis as { window?: unknown }).window = {
      scrollTo: () => undefined,
      addEventListener: () => undefined,
    };
    // Hold the stored-links read open so both activations are inside
    // the handler at once: without the in-flight claim, both would
    // pass the alreadyLinked check before either saves its link.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = repo.listShareLinks.bind(repo);
    repo.listShareLinks = async (tripId: string) => {
      await gate;
      return original(tripId);
    };
    const first = views.handleAction(
      { action: 'edition-share-create', trip: TRIP.id, edition: 'family' },
      null,
    );
    const second = views.handleAction(
      { action: 'edition-share-create', trip: TRIP.id, edition: 'family' },
      null,
    );
    release();
    await Promise.all([first, second]);
    repo.listShareLinks = original;
    const links = (await repo.listShareLinks(TRIP.id)).filter((l) => !l.revoked);
    expect(links).toHaveLength(1);
    expect(isEditionLink(links[0], 'family')).toBe(true);

    // The claim is released once the create lands: a later activation
    // reaches the handler and is the usual alreadyLinked no-op.
    await views.handleAction(
      { action: 'edition-share-create', trip: TRIP.id, edition: 'family' },
      null,
    );
    const after = (await repo.listShareLinks(TRIP.id)).filter((l) => !l.revoked);
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(links[0].id);
  });
});

describe('public share page: edition payloads', () => {
  it('renders the family payload without booking secrets', async () => {
    const { repo, root, views } = await setup();
    const family = createEditionShareLink(INPUT, 'family', identity('link_family'));
    await repo.saveShareLink(family);
    await views.renderShare(family.token);
    expect(root.innerHTML).toContain('Share with family');
    expect(root.innerHTML).toContain('Santo Domingo Convent visit');
    expect(root.innerHTML).toContain('Flight to Lima');
    expect(root.innerHTML).not.toContain('TESTREF123');
    expect(root.innerHTML).not.toContain('SkyAndes');
    expect(root.innerHTML).not.toContain('675.8');
  });

  it('renders the buddy payload with contacts, references, and flight detail', async () => {
    const { repo, root, views } = await setup();
    const buddy = createEditionShareLink(INPUT, 'buddy', identity('link_buddy'));
    await repo.saveShareLink(buddy);
    await views.renderShare(buddy.token);
    expect(root.innerHTML).toContain('Share with a trusted contact');
    expect(root.innerHTML).toContain('Emergency contacts');
    expect(root.innerHTML).toContain('Emergency contact, +1 520-555-0142');
    expect(root.innerHTML).toContain('TESTREF123');
    expect(root.innerHTML).not.toContain('675.8');
  });

  it('a revoked edition link renders as not active, while the other edition still renders', async () => {
    const { repo, root, views } = await setup();
    const family = createEditionShareLink(INPUT, 'family', identity('link_family'));
    const buddy = createEditionShareLink(INPUT, 'buddy', identity('link_buddy'));
    await repo.saveShareLink(family);
    await repo.saveShareLink(buddy);
    await repo.saveShareLink({ ...family, revoked: true });
    await views.renderShare(family.token);
    expect(root.innerHTML).toContain('This share link is not active.');
    await views.renderShare(buddy.token);
    expect(root.innerHTML).toContain('Share with a trusted contact');
  });
});
