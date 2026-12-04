import { describe, expect, it, vi } from 'vitest';
import type { BookingDetails, Check, Item } from '../src/core/types';
import {
  EXPANSION_STRINGS,
  expansionKind,
  labeledNoteValue,
  mount,
  phoneInText,
  urlInText,
} from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Type aware expansions for the three kinds the spec lists that had
// no expansion of their own (UI-SPEC.md, "Expansion: tap any block"):
// Restaurant, Transport, Appointment. Every field is derived only
// from data the model carries (BookingDetails, the item's cost and
// times, labeled notes lines, linked checks); absent data renders as
// absent, never fabricated. All sample data here is fictional.

const S = EXPANSION_STRINGS;

function installDom(): void {
  installFakeDocument();
  const g = globalThis as {
    HTMLButtonElement?: unknown;
    HTMLAnchorElement?: unknown;
    Element?: unknown;
  };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
  g.Element = FakeElement;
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

function hrefOf(el: FakeElement | undefined): string | undefined {
  return (el as unknown as { href?: string } | undefined)?.href;
}

function rowsOf(container: FakeElement): Array<[string, string]> {
  const dts = findAll(container, 'dt');
  const dds = findAll(container, 'dd');
  return dts.map((dt, i) => [dt.textContent, dds[i]?.textContent ?? '']);
}

function rowValue(container: FakeElement, label: string): string | undefined {
  return rowsOf(container).find(([l]) => l === label)?.[1];
}

describe('notes parsing helpers', () => {
  it('reads labeled lines and labeled sentences, case insensitively', () => {
    expect(labeledNoteValue('Cuisine: Khmer\nOther: x', ['Cuisine'])).toBe('Khmer');
    expect(labeledNoteValue('Dish: Soup. Order: The soup. Local test: Hot.', ['Order'])).toBe(
      'The soup',
    );
    expect(labeledNoteValue('platform: Fictional Meet', ['Platform'])).toBe('Fictional Meet');
  });

  it('returns null when the label is absent', () => {
    expect(labeledNoteValue('Just prose about food.', ['Cuisine'])).toBeNull();
    expect(labeledNoteValue('', ['Cuisine'])).toBeNull();
  });

  it('finds a phone number and rejects short digit runs', () => {
    expect(phoneInText('Driver: +855 12 345 678, call on arrival')).toBe('+855 12 345 678');
    expect(phoneInText('Gate 12, pier 3')).toBeNull();
    expect(phoneInText('No digits at all')).toBeNull();
  });

  it('finds a join URL without its trailing sentence period', () => {
    expect(urlInText('Join at https://meet.example.test/fictional-room. Be early.')).toBe(
      'https://meet.example.test/fictional-room',
    );
    expect(urlInText('No link here')).toBeNull();
  });

  // fix/labeled-note-abbreviation-split: abbreviations inside a
  // labeled value must not truncate it at the abbreviation's period.
  it('does not truncate a labeled value at an abbreviation (Mr., Dr., St., etc.)', () => {
    expect(labeledNoteValue('Reservation name: Mr. Alvarez', ['Reservation name'])).toBe(
      'Mr. Alvarez',
    );
    expect(labeledNoteValue('Order: Dr. Pepper and fries', ['Order'])).toBe(
      'Dr. Pepper and fries',
    );
    expect(labeledNoteValue('Reservation name: Mrs. Smith', ['Reservation name'])).toBe(
      'Mrs. Smith',
    );
    expect(labeledNoteValue('Reservation name: Ms. Jones', ['Reservation name'])).toBe(
      'Ms. Jones',
    );
    expect(labeledNoteValue('Address: St. James Street', ['Address'])).toBe(
      'St. James Street',
    );
    expect(labeledNoteValue('With: Prof. Anderson', ['With'])).toBe(
      'Prof. Anderson',
    );
  });

  it('still splits at a real sentence end after a non-abbreviation word', () => {
    // "Dish: Soup. Order: The soup." — two labeled sentences that
    // must still parse as separate segments.
    expect(labeledNoteValue('Dish: Soup. Order: The soup.', ['Dish'])).toBe('Soup');
    expect(labeledNoteValue('Dish: Soup. Order: The soup.', ['Order'])).toBe('The soup');
  });

  it('handles abbreviations inside multi-label sentence notes', () => {
    // The builder's pattern: multiple labels in one paragraph,
    // separated by sentence-ending periods. An abbreviation inside
    // one value must not bleed into the next label's segment.
    expect(
      labeledNoteValue(
        'Reservation name: Mr. Alvarez. Order: The tasting menu. Cuisine: Thai.',
        ['Reservation name'],
      ),
    ).toBe('Mr. Alvarez');
    expect(
      labeledNoteValue(
        'Reservation name: Mr. Alvarez. Order: The tasting menu. Cuisine: Thai.',
        ['Order'],
      ),
    ).toBe('The tasting menu');
    expect(
      labeledNoteValue(
        'Reservation name: Mr. Alvarez. Order: The tasting menu. Cuisine: Thai.',
        ['Cuisine'],
      ),
    ).toBe('Thai');
  });

  it('does not break urlInText when notes contain abbreviations', () => {
    // A join URL in notes that also contain an abbreviation: the
    // URL must still be found, and the abbreviation must not cause
    // the segment containing the URL to be split away from its
    // "join" keyword.
    expect(
      urlInText('With: Dr. Smith. Join at https://meet.example.test/room. Be early.'),
    ).toBe('https://meet.example.test/room');
  });
});

describe('transport expansion', () => {
  const transport = (): Item =>
    makeItem({
      kind: 'booking',
      title: 'Van to the fictional coast',
      notes:
        'Driver: +855 12 345 678. Pickup: Fictional Hotel lobby, 1 Made Up Street. Drop off: Fictional Bay pier.',
      startMin: 540,
      endMin: 660,
      costAmount: 25,
      costCurrency: 'USD',
      booking: makeBooking({
        subtype: 'transport',
        provider: 'Fictional Vans Co',
        reference: 'SAMPLE-VAN-1',
        address: 'Fictional Hotel lobby, 1 Made Up Street',
      }),
    });

  it('is its own expansion kind', () => {
    expect(expansionKind(transport())).toBe('transport');
  });

  it('shows pickup, provider, tappable contact, price, duration, and drop point', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: transport(),
      mapsUrl: () => 'https://maps.example.test/?q=pickup',
    });
    expect(rowValue(container, S.provider)).toBe('Fictional Vans Co');
    expect(rowValue(container, S.pickup)).toBe('Fictional Hotel lobby, 1 Made Up Street');
    // The figure is the item's recorded cost; nothing in the data
    // establishes it was agreed with the provider, so the row
    // carries the generic price label, never "Agreed price".
    expect(rowValue(container, S.price)).toBe('25.00 USD');
    expect(rowsOf(container).map(([l]) => l)).not.toContain(S.agreedPrice);
    expect(rowValue(container, S.duration)).toBe('2 hours');
    expect(rowValue(container, S.dropPoint)).toBe('Fictional Bay pier');
    const contact = findAll(container, 'a').find((a) => a.className === 'expansion__contact');
    expect(contact?.textContent).toBe('+855 12 345 678');
    expect(hrefOf(contact)).toBe('tel:+85512345678');
    handle.destroy();
  });

  it('renders absent data as absent: no contact, price, or drop rows without a source', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      kind: 'booking',
      title: 'Fictional ferry',
      booking: makeBooking({ subtype: 'transport', provider: 'Fictional Ferries' }),
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    const labels = rowsOf(container).map(([l]) => l);
    expect(labels).toContain(S.provider);
    expect(labels).not.toContain(S.contact);
    expect(labels).not.toContain(S.price);
    expect(labels).not.toContain(S.dropPoint);
    expect(labels).not.toContain(S.pickup);
    handle.destroy();
  });
});

describe('restaurant expansion', () => {
  const restaurant = (): Item =>
    makeItem({
      title: 'Dinner at Fictional Table',
      notes:
        'Cuisine: Fictional Fusion. Reservation name: Alex Traveler. Order: The fictional tasting menu.',
      startMin: 1140,
      endMin: 1260,
      costAmount: 40,
      costCurrency: 'EUR',
    });

  it('is recognized from the title and the labeled notes', () => {
    expect(expansionKind(restaurant())).toBe('restaurant');
    expect(
      expansionKind(makeItem({ title: 'Quiet afternoon walk', notes: 'Cuisine: Khmer' })),
    ).toBe('restaurant');
  });

  it('shows cuisine, price sense, reservation name and time, and what to order', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: restaurant() });
    expect(rowValue(container, S.cuisine)).toBe('Fictional Fusion');
    expect(rowValue(container, S.price)).toBe('40.00 EUR');
    expect(rowValue(container, S.reservationName)).toBe('Alex Traveler');
    expect(rowValue(container, S.reservationTime)).toBe('7:00 PM to 9:00 PM');
    expect(rowValue(container, S.whatToOrder)).toBe('The fictional tasting menu');
    handle.destroy();
  });

  it('shows the address with its place link when the item carries one', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Lunch at Fictional Counter',
      booking: makeBooking({ subtype: 'other', address: '9 Invented Lane' }),
    });
    const handle = mount(container as unknown as HTMLElement, {
      item,
      mapsUrl: () => 'https://maps.example.test/?q=lunch',
    });
    expect(rowValue(container, S.address)).toBe('9 Invented Lane');
    const link = findAll(container, 'a').find((a) => a.className === 'expansion__address');
    expect(hrefOf(link)).toBe('https://maps.example.test/?q=lunch');
    handle.destroy();
  });

  it('fabricates nothing: a bare meal title gets no cuisine, price, or order rows', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ title: 'Dinner somewhere fictional' }),
    });
    const labels = rowsOf(container).map(([l]) => l);
    expect(labels).not.toContain(S.cuisine);
    expect(labels).not.toContain(S.price);
    expect(labels).not.toContain(S.reservationName);
    expect(labels).not.toContain(S.whatToOrder);
    handle.destroy();
  });

  // fix/labeled-note-abbreviation-split: a reservation name that
  // contains an abbreviation (Mr., Mrs., Dr.) must render in full.
  it('renders a reservation name containing an abbreviation in full', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Dinner at Fictional Table',
      notes: 'Cuisine: Thai. Reservation name: Mr. Alvarez. Order: The green curry.',
      startMin: 1140,
      endMin: 1260,
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(rowValue(container, S.reservationName)).toBe('Mr. Alvarez');
    expect(rowValue(container, S.cuisine)).toBe('Thai');
    expect(rowValue(container, S.whatToOrder)).toBe('The green curry');
    handle.destroy();
  });

  it('renders a "what to order" value containing an abbreviation in full', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Lunch at Fictional Diner',
      notes: 'Order: Dr. Pepper and fries.',
      startMin: 720,
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(rowValue(container, S.whatToOrder)).toBe('Dr. Pepper and fries');
    handle.destroy();
  });
});

describe('appointment expansion', () => {
  const appointment = (): Item =>
    makeItem({
      title: 'Interview with Fictional Program',
      notes:
        'Platform: Fictional Meet. With: Dr Fictional. Join at https://meet.example.test/fictional-room.',
      startMin: 900,
      endMin: 960,
    });

  it('is recognized from the title', () => {
    expect(expansionKind(appointment())).toBe('appointment');
  });

  it('shows platform and who it is with', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: appointment() });
    expect(rowValue(container, S.platform)).toBe('Fictional Meet');
    expect(rowValue(container, S.withWhom)).toBe('Dr Fictional');
    handle.destroy();
  });

  it('draws the setup state from its linked checks', () => {
    installDom();
    const container = new FakeElement('div');
    const item = appointment();
    const checks = [
      makeCheck({ itemId: item.id, title: 'Test the connection', done: true }),
      makeCheck({ itemId: item.id, title: 'Book a quiet room', done: false }),
    ];
    const handle = mount(container as unknown as HTMLElement, { item, checks });
    const block = findAll(container, 'div').find((d) => d.className === 'expansion__setup');
    expect(block?.textContent).toContain('✓ Test the connection');
    expect(block?.textContent).toContain('○ Book a quiet room');
    handle.destroy();
  });

  it('renders no setup block when no checks are linked', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: appointment() });
    expect(findAll(container, 'div').some((d) => d.className === 'expansion__setup')).toBe(false);
    handle.destroy();
  });

  it('the join action hands the notes URL to the host, exactly once per click', () => {
    installDom();
    const container = new FakeElement('div');
    const item = appointment();
    const onJoin = vi.fn();
    const handle = mount(container as unknown as HTMLElement, { item, onJoin });
    const join = findAll(container, 'button').find((b) => b.dataset.action === 'join');
    expect(join?.textContent).toBe(S.join);
    // A real click fires the button's own listeners and then bubbles
    // to the expansion body's delegated handler. The fake DOM has no
    // bubbling, so both deliveries are dispatched by hand; the host
    // must still hear about the tap exactly once (the button used to
    // carry its own listener on top of the delegated one, so one
    // tap opened the meeting twice).
    join?.dispatch('click', { target: join });
    const body = container.children[0].children[0];
    body.dispatch('click', { target: join });
    expect(onJoin).toHaveBeenCalledTimes(1);
    expect(onJoin).toHaveBeenCalledWith(item, 'https://meet.example.test/fictional-room');
    handle.destroy();
  });

  it('without a host handler the join action is a plain link, and without a link there is none', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: appointment() });
    const link = findAll(container, 'a').find((a) => a.className === 'expansion__join btn-primary');
    expect(hrefOf(link)).toBe('https://meet.example.test/fictional-room');
    handle.destroy();

    const bare = new FakeElement('div');
    const handle2 = mount(bare as unknown as HTMLElement, {
      item: makeItem({ title: 'Phone call with Fictional Office', notes: 'Platform: Phone' }),
    });
    expect(findAll(bare, 'a').some((a) => a.className === 'expansion__join btn-primary')).toBe(false);
    expect(findAll(bare, 'button').some((b) => b.dataset.action === 'join')).toBe(false);
    handle2.destroy();
  });

  // fix/labeled-note-abbreviation-split: an appointment whose "With"
  // value contains an abbreviation (Dr., Prof.) keeps the full value.
  it('shows a "With" value containing an abbreviation in full', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      title: 'Interview with Fictional Firm',
      notes:
        'Platform: Fictional Meet. With: Dr. Smith. Join at https://meet.example.test/room.',
      startMin: 900,
      endMin: 960,
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(rowValue(container, S.withWhom)).toBe('Dr. Smith');
    expect(rowValue(container, S.platform)).toBe('Fictional Meet');
    handle.destroy();
  });
});
