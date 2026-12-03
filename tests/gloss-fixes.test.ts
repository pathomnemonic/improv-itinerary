import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BookingDetails, Check, Item } from '../src/core/types';
import { candidateForTitle } from '../src/data/places';
import {
  EXPANSION_STRINGS,
  expansionKind,
  mount,
  phoneInText,
  urlInText,
} from '../src/ui/expansion';
import { PLACE_VIEW_STRINGS, buildPlaceViewData } from '../src/ui/place-view';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Regression tests for the cross review of the gloss, expansions,
// and place view work (findings F1 to F10). All sample data here is
// fictional except the catalog's own reference entries.

const S = EXPANSION_STRINGS;

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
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
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

function makeCheck(overrides: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'check_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    itemId: null,
    title: 'A setup step',
    deadline: '2027-03-01',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2027-02-01T00:00:00Z',
    ...overrides,
  };
}

function rowsOf(container: FakeElement): Array<[string, string]> {
  const dts = findAll(container, 'dt');
  const dds = findAll(container, 'dd');
  return dts.map((dt, i) => [dt.textContent, dds[i]?.textContent ?? '']);
}

function rowValue(container: FakeElement, label: string): string | undefined {
  return rowsOf(container).find(([l]) => l === label)?.[1];
}

describe('F1: candidateForTitle city scoping, boundaries, best match', () => {
  it('resolves the Wat Pho massage school, not the Wat Pho temple', () => {
    expect(candidateForTitle('Thai massage at the Wat Pho school', 'Bangkok')?.name).toBe(
      'Thai massage at the Wat Pho school',
    );
  });

  it('does not resolve beach rocks to Sydney’s The Rocks', () => {
    expect(candidateForTitle('Climbing the rocks at the beach', 'Sydney')).toBeNull();
    expect(candidateForTitle('Climbing the rocks at the beach')).toBeNull();
  });

  it('does not resolve a National Gallery title across cities', () => {
    expect(candidateForTitle('National Gallery', 'Tokyo')).toBeNull();
    expect(candidateForTitle('National Gallery Singapore', 'London')).toBeNull();
    expect(candidateForTitle('National Gallery', 'London')?.name).toBe('National Gallery');
  });

  it('does not resolve a pasteis tasting anywhere to Pastéis de Belém', () => {
    expect(candidateForTitle('Pasteis tasting at a fictional bakery', 'Lisbon')).toBeNull();
    expect(candidateForTitle('Pasteis tasting at a fictional bakery')).toBeNull();
    // The distinctive multi word needle still resolves in Lisbon.
    expect(candidateForTitle('Pastel de nata stop in Belém', 'Lisbon')?.name).toBe(
      'Pastéis de Belém bakery',
    );
  });

  it('requires word boundaries, so a needle inside a longer word misses', () => {
    expect(candidateForTitle('Wat Photonics exhibition', 'Bangkok')).toBeNull();
  });
});

describe('F2: no reverse fragment matching', () => {
  it('resolves truncated fragments longer than 10 chars to nothing', () => {
    expect(candidateForTitle('Jerónimos Monas', 'Lisbon')).toBeNull();
    expect(candidateForTitle('National Gall', 'London')).toBeNull();
    expect(candidateForTitle('Belém Tow', 'Lisbon')).toBeNull();
  });
});

describe('F3: phoneInText only from labeled segments', () => {
  it('rejects dates, references, and prices in unlabeled notes', () => {
    expect(phoneInText('Date: 2026-12-29')).toBeNull();
    expect(phoneInText('Your reference is 12345678, keep it safe')).toBeNull();
    expect(phoneInText('Total paid 12345678 USD at the desk')).toBeNull();
    expect(phoneInText('Gate 12, pier 3, seat 4567890')).toBeNull();
  });

  it('rejects an ISO date shape even under a contact label', () => {
    expect(phoneInText('Contact: 2026-12-29')).toBeNull();
  });

  it('extracts a number from a labeled segment', () => {
    expect(phoneInText('Tel: +44 20 7946 0958')).toBe('+44 20 7946 0958');
    expect(phoneInText('Driver: +855 12 345 678, call on arrival')).toBe('+855 12 345 678');
  });

  it('a transport expansion shows no contact row for dates or references', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      kind: 'booking',
      title: 'Fictional ferry crossing',
      notes: 'Reference 12345678. Sails 2026-12-29.',
      booking: makeBooking({ subtype: 'transport', provider: 'Fictional Ferries' }),
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(rowsOf(container).map(([l]) => l)).not.toContain(S.contact);
    handle.destroy();
  });
});

describe('F4: urlInText only for join labeled segments', () => {
  it('rejects an unrelated information URL', () => {
    expect(urlInText('Info: https://example.test/visitor-info')).toBeNull();
    expect(urlInText('Museum site https://example.test/visit for tickets')).toBeNull();
  });

  it('accepts join labeled URLs and segments that say join', () => {
    expect(urlInText('Join link: https://meet.example.test/fictional-room')).toBe(
      'https://meet.example.test/fictional-room',
    );
    expect(urlInText('Meeting link: https://meet.example.test/fictional-room')).toBe(
      'https://meet.example.test/fictional-room',
    );
    expect(urlInText('Link: https://meet.example.test/fictional-room')).toBe(
      'https://meet.example.test/fictional-room',
    );
    expect(urlInText('Join at https://meet.example.test/fictional-room. Be early.')).toBe(
      'https://meet.example.test/fictional-room',
    );
  });

  it('an appointment with only an unrelated URL gets no Join action', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Interview with Fictional Program',
      notes: 'Platform: Fictional Meet. Info: https://example.test/visitor-info',
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(findAll(container, 'a').some((a) => a.className === 'expansion__join btn-primary')).toBe(false);
    expect(findAll(container, 'button').some((b) => b.dataset.action === 'join')).toBe(false);
    handle.destroy();
  });
});

describe('F5: kind detection corroboration and word boundaries', () => {
  it('a lone numeric Platform line never classifies an anchor as an appointment', () => {
    const item = makeItem({ title: 'Train to the fictional coast', notes: 'Platform: 9' });
    expect(expansionKind(item)).toBe('anchor');
  });

  it('a Meeting point title is not an appointment', () => {
    expect(expansionKind(makeItem({ title: 'Meeting point at the fictional station' }))).toBe(
      'anchor',
    );
  });

  it('an appointment title word alone, without corroboration, is not an appointment', () => {
    expect(expansionKind(makeItem({ title: 'Interview with Fictional Program' }))).toBe('anchor');
    expect(
      expansionKind(
        makeItem({ title: 'Interview with Fictional Program', notes: 'Platform: 9' }),
      ),
    ).toBe('anchor');
  });

  it('a non numeric Platform label corroborates an appointment', () => {
    expect(
      expansionKind(
        makeItem({ title: 'Interview with Fictional Program', notes: 'Platform: Fictional Meet' }),
      ),
    ).toBe('appointment');
  });

  it('title words match at word boundaries only', () => {
    // "dinner" inside "dinnerware" must not make a restaurant.
    expect(expansionKind(makeItem({ title: 'Dinnerware shopping at the market' }))).toBe('anchor');
  });
});

describe('F6: row labels carry only the semantics the data has', () => {
  it('a restaurant start time is a generic Time without a reservation', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Dinner at Fictional Table',
      notes: 'Cuisine: Fictional Fusion.',
      startMin: 1140,
      endMin: 1260,
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(rowValue(container, S.time)).toBe('7:00 PM to 9:00 PM');
    expect(rowsOf(container).map(([l]) => l)).not.toContain(S.reservationTime);
    handle.destroy();
  });

  it('a restaurant with a booking keeps the Reservation time label', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Dinner at Fictional Table',
      notes: 'Cuisine: Fictional Fusion.',
      startMin: 1140,
      booking: makeBooking({ subtype: 'other' }),
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(rowValue(container, S.reservationTime)).toBe('7:00 PM');
    handle.destroy();
  });

  it('a transport booking address is an Address, not a Pickup point, without a Pickup line', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      kind: 'booking',
      title: 'Van to the fictional coast',
      booking: makeBooking({
        subtype: 'transport',
        provider: 'Fictional Vans Co',
        address: 'Fictional Hotel lobby, 1 Made Up Street',
        toCity: 'Fictional Bay',
      }),
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(rowValue(container, S.address)).toBe('Fictional Hotel lobby, 1 Made Up Street');
    const labels = rowsOf(container).map(([l]) => l);
    expect(labels).not.toContain(S.pickup);
    // The destination city fallback is not a drop off point either.
    expect(labels).not.toContain(S.dropPoint);
    handle.destroy();
  });

  it('an appointment provider is not relabeled as a Platform', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Interview with Fictional Program',
      notes: 'Join at https://meet.example.test/fictional-room.',
      booking: makeBooking({ subtype: 'other', provider: 'Fictional Provider Co' }),
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(expansionKind(item)).toBe('appointment');
    expect(rowsOf(container).map(([l]) => l)).not.toContain(S.platform);
    handle.destroy();
  });
});

describe('F7: gloss precedence and duplication', () => {
  it('the place view prefers the item gloss over the catalog gloss', () => {
    const data = buildPlaceViewData({
      name: 'Morning at Belem Tower viewpoint',
      address: 'Av. Brasília, Lisbon',
      gloss: 'My own gloss about the tower.',
      city: 'Lisbon',
    });
    expect(data.gloss).toBe('My own gloss about the tower.');
    // A non exact match with its own gloss carries no popularity.
    expect(data.popularity).toBeNull();
  });

  it('an exact match keeps popularity even with the item gloss', () => {
    const data = buildPlaceViewData({
      name: 'Belém Tower',
      address: 'Av. Brasília, Lisbon',
      gloss: 'My own gloss about the tower.',
      city: 'Lisbon',
    });
    expect(data.gloss).toBe('My own gloss about the tower.');
    expect(data.popularity).toBe(5);
  });

  it('without an item gloss the catalog gloss and popularity carry', () => {
    const data = buildPlaceViewData({
      name: 'Morning at Belem Tower viewpoint',
      address: 'Av. Brasília, Lisbon',
      city: 'Lisbon',
    });
    expect(data.gloss).toContain('stone fortress');
    expect(data.popularity).toBe(5);
  });

  it('a seeded item (notes equal to gloss) renders the text once, with no Notes row', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      gloss: 'A fictional gloss line about a fictional place.',
      notes: 'A fictional gloss line about a fictional place.',
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss?.textContent).toBe('A fictional gloss line about a fictional place.');
    expect(findAll(container, 'dd').map((d) => d.textContent)).not.toContain(
      'A fictional gloss line about a fictional place.',
    );
    handle.destroy();
  });

  it('a stored gloss equal to the first notes sentence does not shadow notes edits', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      gloss: 'First sentence as seeded.',
      notes: 'First sentence as seeded. New edited detail sentence.',
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss?.textContent).toBe('First sentence as seeded.');
    // Only the remainder renders as Notes: no duplication, and the
    // edited detail shows through.
    expect(findAll(container, 'dd').map((d) => d.textContent)).toContain(
      'New edited detail sentence.',
    );
    expect(findAll(container, 'dd').map((d) => d.textContent)).not.toContain(
      'First sentence as seeded. New edited detail sentence.',
    );
    handle.destroy();
  });
});

describe('F8: place view photo wiring in app.ts', () => {
  it('onOpenPlace passes only the own photo or the place photo, never the city hero', () => {
    const source = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
    const start = source.indexOf('onOpenPlace: (it: Item)');
    expect(start).toBeGreaterThan(0);
    const block = source.slice(start, start + 1400);
    expect(block).toContain('ownPhotoUrl ?? placePhotoFor(it)?.imageRef');
    expect(block).not.toContain('detailPhotoUrl');
    expect(block).toContain('city: cityForDay(day, items)?.city ?? null');
  });
});

describe('F9: popularity note wording', () => {
  it('states plainly that popularity is not a rating', () => {
    expect(PLACE_VIEW_STRINGS.popularityNote).toContain('not a rating');
  });
});

describe('F10: setup block filters checks to the item', () => {
  const appointment = (): Item =>
    makeItem({
      title: 'Interview with Fictional Program',
      notes: 'Platform: Fictional Meet.',
      startMin: 900,
    });

  it('hands mount an unfiltered list and renders only this item’s checks', () => {
    installDom();
    const container = new FakeElement('div');
    const item = appointment();
    const checks = [
      makeCheck({ itemId: item.id, title: 'Test the connection', done: true }),
      makeCheck({ itemId: 'item_other', title: 'Someone else’s step', done: false }),
      makeCheck({ itemId: null, title: 'Unlinked step', done: false }),
    ];
    const handle = mount(container as unknown as HTMLElement, { item, checks });
    const block = findAll(container, 'div').find((d) => d.className === 'expansion__setup');
    expect(block?.textContent).toContain('Test the connection');
    expect(block?.textContent).not.toContain('Someone else’s step');
    expect(block?.textContent).not.toContain('Unlinked step');
    handle.destroy();
  });

  it('renders no setup block when the unfiltered list holds only other items’ checks', () => {
    installDom();
    const container = new FakeElement('div');
    const item = appointment();
    const checks = [makeCheck({ itemId: 'item_other', title: 'Someone else’s step' })];
    const handle = mount(container as unknown as HTMLElement, { item, checks });
    expect(findAll(container, 'div').some((d) => d.className === 'expansion__setup')).toBe(false);
    handle.destroy();
  });
});
