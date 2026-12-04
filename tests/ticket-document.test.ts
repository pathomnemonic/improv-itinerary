import { beforeAll, describe, expect, it } from 'vitest';
import type { BookingDetails, Item } from '../src/core/types';
import { TICKET_STRINGS, mount } from '../src/ui/ticket';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

beforeAll(() => {
  installFakeDocument();
});

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'TA100 to Hanoi',
    notes: '',
    startMin: 660,
    endMin: 810,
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
    visibility: 'private',
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function findByClass(root: FakeElement, className: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(className)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

function flightBooking(): BookingDetails {
  return {
    subtype: 'flight',
    provider: 'Test Air',
    reference: 'TESTF1',
    address: '',
    cutoffs: [],
    carrierName: 'Test Air',
    flightNumber: 'TA100',
    fromCode: 'BKK',
    toCode: 'HAN',
    departureUtc: '2027-01-10T04:00:00Z',
    arrivalUtc: '2027-01-10T06:30:00Z',
  };
}

describe('ticket document rendering', () => {
  it('renders an image element with the supplied document url', () => {
    const container = new FakeElement('div');
    const item = makeItem({ booking: flightBooking() });
    const handle = mount(container as unknown as HTMLElement, {
      item,
      documentUrl: 'blob:fake-pass-1',
      documentName: 'Boarding pass.pdf',
    });

    const images = findAll(container, 'img');
    expect(images).toHaveLength(1);
    expect(images[0].src).toBe('blob:fake-pass-1');
    expect(images[0].alt).toBe(TICKET_STRINGS.documentAlt);
    // The caption honestly names the document itself.
    const captions = findAll(container, 'figcaption');
    expect(captions).toHaveLength(1);
    expect(captions[0].textContent).toBe('Boarding pass.pdf');
    // And the no-document placeholder is gone.
    expect(container.textContent).not.toContain(TICKET_STRINGS.noDocument);
    handle.destroy();
  });

  it('labels the pass head with its kind for flight, stay, and generic bookings', () => {
    const flightContainer = new FakeElement('div');
    const flightHandle = mount(flightContainer as unknown as HTMLElement, {
      item: makeItem({ booking: flightBooking() }),
    });
    expect(findByClass(flightContainer, 'ticket-pass__kind')[0].textContent).toBe(
      TICKET_STRINGS.kindLabels.flight,
    );
    flightHandle.destroy();

    const stayContainer = new FakeElement('div');
    const stayHandle = mount(stayContainer as unknown as HTMLElement, {
      item: makeItem({
        title: 'Fictional Guesthouse',
        booking: {
          subtype: 'hotel',
          provider: 'Fictional Stays',
          reference: 'FAKE99',
          address: '',
          cutoffs: [],
        },
      }),
    });
    expect(findByClass(stayContainer, 'ticket-pass__kind')[0].textContent).toBe(
      TICKET_STRINGS.kindLabels.stay,
    );
    stayHandle.destroy();

    const genericContainer = new FakeElement('div');
    const genericHandle = mount(genericContainer as unknown as HTMLElement, {
      item: makeItem({
        title: 'Fictional City Tour',
        booking: {
          subtype: 'tour',
          provider: 'Fictional Tours',
          reference: 'FAKE98',
          address: '',
          cutoffs: [],
        },
      }),
    });
    expect(findByClass(genericContainer, 'ticket-pass__kind')[0].textContent).toBe(
      TICKET_STRINGS.kindLabels.generic,
    );
    genericHandle.destroy();
  });

  it('renders flight times as airport local times, never raw ISO', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ booking: flightBooking() }),
    });
    // 04:00Z is 11:00 AM in Bangkok; 06:30Z is 1:30 PM in Hanoi.
    expect(container.textContent).toContain('Sun, Jan 10 · 11:00 AM');
    expect(container.textContent).toContain('Sun, Jan 10 · 1:30 PM');
    expect(container.textContent).not.toContain('2027-01-10T04:00:00Z');
    expect(container.textContent).not.toContain('2027-01-10T06:30:00Z');
    handle.destroy();
  });

  it('renders the generic document label when no name is supplied', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ booking: flightBooking() }),
      documentUrl: 'blob:fake-pass-2',
    });
    const captions = findAll(container, 'figcaption');
    expect(captions[0].textContent).toBe(TICKET_STRINGS.documentLabel);
    handle.destroy();
  });

  it('renders no image and says so when no document is supplied', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ booking: flightBooking() }),
    });
    expect(findAll(container, 'img')).toHaveLength(0);
    expect(container.textContent).toContain(TICKET_STRINGS.noDocument);
    handle.destroy();
  });

  it('shows the booking reference prominently when no document is attached', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ booking: flightBooking() }),
    });
    const blocks = findByClass(container, 'ticket-pass__reference-block');
    expect(blocks).toHaveLength(1);
    const labels = findByClass(container, 'ticket-pass__reference-label');
    expect(labels[0].textContent).toBe(TICKET_STRINGS.referenceBlockLabel);
    const values = findByClass(container, 'ticket-pass__reference-value');
    expect(values).toHaveLength(1);
    expect(values[0].textContent).toBe('TESTF1');
    handle.destroy();
  });

  it('shows no reference block when a document is attached', () => {
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ booking: flightBooking() }),
      documentUrl: 'blob:fake-pass-4',
    });
    expect(findByClass(container, 'ticket-pass__reference-block')).toHaveLength(0);
    handle.destroy();
  });

  it('shows no reference block when the booking has no reference', () => {
    const container = new FakeElement('div');
    const booking = flightBooking();
    booking.reference = '';
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ booking }),
    });
    expect(findByClass(container, 'ticket-pass__reference-block')).toHaveLength(0);
    expect(container.textContent).toContain(TICKET_STRINGS.noDocument);
    handle.destroy();
  });

  it('update swaps the rendered document', () => {
    const container = new FakeElement('div');
    const item = makeItem({ booking: flightBooking() });
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(findAll(container, 'img')).toHaveLength(0);
    handle.update({ item, documentUrl: 'blob:fake-pass-3' });
    const images = findAll(container, 'img');
    expect(images).toHaveLength(1);
    expect(images[0].src).toBe('blob:fake-pass-3');
    handle.destroy();
    expect(container.children).toHaveLength(0);
  });
  it('falls back to no-document state when the document image fails to load', () => {
    const container = new FakeElement('div');
    const item = makeItem({ booking: flightBooking() });
    const handle = mount(container as unknown as HTMLElement, {
      item,
      documentUrl: 'blob:fake-broken-url',
      documentName: 'Broken doc.pdf',
    });

    // Before error: image is present, no-document placeholder is absent.
    const imagesBefore = findAll(container, 'img');
    expect(imagesBefore).toHaveLength(1);
    expect(container.textContent).not.toContain(TICKET_STRINGS.noDocument);
    expect(findByClass(container, 'ticket-pass__reference-block')).toHaveLength(0);

    // Simulate the image failing to load by firing its error listener.
    const img = imagesBefore[0];
    img.dispatch('error', {});

    // After error: image and figure are gone, replaced by the
    // no-document placeholder and the prominent reference block.
    expect(findAll(container, 'img')).toHaveLength(0);
    expect(findAll(container, 'figure')).toHaveLength(0);
    expect(container.textContent).toContain(TICKET_STRINGS.noDocument);

    const blocks = findByClass(container, 'ticket-pass__reference-block');
    expect(blocks).toHaveLength(1);
    const values = findByClass(container, 'ticket-pass__reference-value');
    expect(values).toHaveLength(1);
    expect(values[0].textContent).toBe('TESTF1');

    handle.destroy();
  });

  it('falls back without a reference block when the booking has no reference and the image fails', () => {
    const container = new FakeElement('div');
    const booking = flightBooking();
    booking.reference = '';
    const item = makeItem({ booking });
    const handle = mount(container as unknown as HTMLElement, {
      item,
      documentUrl: 'blob:fake-broken-url',
    });

    // Fire the error handler on the image.
    const img = findAll(container, 'img')[0];
    img.dispatch('error', {});

    // No-document placeholder appears, but no reference block (no reference).
    expect(findAll(container, 'img')).toHaveLength(0);
    expect(container.textContent).toContain(TICKET_STRINGS.noDocument);
    expect(findByClass(container, 'ticket-pass__reference-block')).toHaveLength(0);

    handle.destroy();
  });
});
