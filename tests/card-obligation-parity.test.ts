import { describe, expect, it } from 'vitest';
import { mount as mountJourney, placePhotoFor } from '../src/ui/journey';
import type { Day, Item } from '../src/core/types';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Code pass round 2, slice 1, claim 13 (GPT 22): a timed hotel card
// that carried any photo, its own place photo or the fallback day
// city photo, rendered compact, and the compact gate suppressed the
// "Balance due at property" line. Decorative media decided whether
// a payment obligation showed. The balance line now renders on every
// card treatment; these tests pin the photo card, the fallback photo
// card, and the slim card, plus the unchanged silence when no
// balance is recorded.

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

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
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-11-28T00:00:00Z',
    ...patch,
  };
}

function hotel(patch: Partial<Item>): Item {
  return item({
    kind: 'booking',
    booking: {
      subtype: 'hotel',
      provider: 'Sample Stays',
      reference: 'TEST-H001',
      address: '',
      cutoffs: [],
      balanceDueAmount: 42,
      balanceDueCurrency: 'EUR',
    },
    ...patch,
  });
}

const lisbonDay: Day = { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' };

function mount(items: Item[], day: Day, destinations?: readonly string[]): FakeElement {
  installFakeDocument();
  const container = new FakeElement('div');
  mountJourney(container as unknown as HTMLElement, {
    day,
    items,
    destinations,
    nowMin: 500,
  });
  return container;
}

function cardFor(container: FakeElement, title: string): FakeElement {
  const card = findAll(container, 'article').find((c) => c.textContent.includes(title));
  expect(card).toBeDefined();
  return card!;
}

describe('hotel balance line survives every card treatment', () => {
  it("shows on a card carrying the stop's own place photo", () => {
    const stay = hotel({ title: 'Belém Tower Hotel', startMin: 900, endMin: 1080 });
    expect(placePhotoFor(stay)).not.toBeNull();
    const container = mount([stay], lisbonDay, ['Lisbon']);
    const card = cardFor(container, 'Belém Tower Hotel');
    // The photo really is on the card, and the card really is compact.
    expect(findByClass(card, 'journey__photo-img').length).toBe(1);
    expect(card.className).toContain('journey__stop--compact');
    const lines = findByClass(card, 'journey__balance-due');
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toBe('Balance due at property: 42.00 EUR');
  });

  it('shows on a card carrying only the fallback day city photo', () => {
    const stay = hotel({ title: 'Quiet Corner Guesthouse', startMin: 900, endMin: 1080 });
    expect(placePhotoFor(stay)).toBeNull();
    const container = mount([stay], lisbonDay, ['Lisbon']);
    const card = cardFor(container, 'Quiet Corner Guesthouse');
    // No photo of its own: the band is the day city's fallback photo,
    // which is what made the card compact before the fix.
    expect(findByClass(card, 'journey__photo-img').length).toBe(1);
    expect(card.className).toContain('journey__stop--compact');
    const lines = findByClass(card, 'journey__balance-due');
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toBe('Balance due at property: 42.00 EUR');
  });

  it('shows on a slim card (a stay drawn at 40 minutes or less)', () => {
    const stay = hotel({ title: 'Quiet Corner Guesthouse', startMin: 900, endMin: 930 });
    const bareDay: Day = { id: 'd', tripId: 't', date: '2027-03-13', title: '', note: '' };
    const container = mount([stay], bareDay);
    const card = cardFor(container, 'Quiet Corner Guesthouse');
    expect(card.className).toContain('journey__stop--slim');
    expect(findByClass(card, 'journey__photo-img').length).toBe(0);
    const lines = findByClass(card, 'journey__balance-due');
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toBe('Balance due at property: 42.00 EUR');
  });

  it('stays silent on a photo card when no balance is recorded', () => {
    const stay = hotel({ title: 'Belém Tower Hotel', startMin: 900, endMin: 1080 });
    stay.booking = { ...stay.booking!, balanceDueAmount: undefined, balanceDueCurrency: undefined };
    const container = mount([stay], lisbonDay, ['Lisbon']);
    const card = cardFor(container, 'Belém Tower Hotel');
    expect(findByClass(card, 'journey__photo-img').length).toBe(1);
    expect(findByClass(card, 'journey__balance-due')).toHaveLength(0);
  });
});
