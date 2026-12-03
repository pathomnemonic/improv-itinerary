import { describe, expect, it } from 'vitest';
import type { Check, Item } from '../src/core/types';
import {
  entryCardFor,
  entryWindowState,
  linkedCheckFor,
  mount as mountEntryCards,
  windowOpensOn,
  type EntryRule,
} from '../src/ui/entry-cards';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

const tdac: EntryRule = {
  id: 'entry-th-tdac',
  country: 'Peru',
  formName: 'digital arrival card',
  windowDays: 3,
  deadlineBasis: 'arrival',
  appliesWhen: 'any',
  sourceUrl: 'https://tdac.immigration.go.th',
  verifiedAt: '2026-11-28',
  notes: '',
};

const eArrival: EntryRule = {
  id: 'entry-kh-earrival',
  country: 'Peru',
  formName: 'Peru e-Arrival',
  windowDays: 7,
  deadlineBasis: 'arrival',
  appliesWhen: 'any',
  sourceUrl: 'https://www.arrival.gov.kh',
  verifiedAt: '2026-11-28',
  notes: '',
};

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'booking',
    title: 'Flight to Lima',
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
    createdAtISO: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function makeCheck(overrides: Partial<Check> = {}): Check {
  seq += 1;
  return {
    id: 'check_' + seq,
    tripId: 'trip_1',
    dayId: null,
    itemId: null,
    title: 'File the digital arrival card',
    deadline: '2027-01-10',
    done: false,
    createdBy: 'user_1',
    createdAtISO: '2026-11-01T00:00:00Z',
    generated: true,
    sourceRef: tdac.id,
    country: 'Peru',
    ...overrides,
  };
}

describe('windowOpensOn', () => {
  it('is arrival minus windowDays', () => {
    expect(windowOpensOn(tdac, '2027-01-10')).toBe('2027-01-07');
    expect(windowOpensOn(eArrival, '2027-01-08')).toBe('2027-01-01');
  });
});

describe('entryWindowState at boundary dates', () => {
  const arrival = '2027-01-10'; // TDAC window opens 2027-01-07

  it('is closed the day before the window opens', () => {
    expect(entryWindowState(tdac, arrival, '2027-01-06')).toBe('closed');
  });

  it('is open on the day the window opens', () => {
    expect(entryWindowState(tdac, arrival, '2027-01-07')).toBe('open');
  });

  it('is still open on the arrival day itself', () => {
    expect(entryWindowState(tdac, arrival, '2027-01-10')).toBe('open');
  });

  it('is overdue the day after arrival', () => {
    expect(entryWindowState(tdac, arrival, '2027-01-11')).toBe('overdue');
  });

  it('handles a seven day window across a month boundary', () => {
    expect(entryWindowState(eArrival, '2027-01-08', '2026-12-31')).toBe('closed');
    expect(entryWindowState(eArrival, '2027-01-08', '2027-01-01')).toBe('open');
  });
});

describe('entryCardFor', () => {
  it('names the opening date while closed', () => {
    const card = entryCardFor({ rule: tdac, arrivalDate: '2027-01-10', today: '2027-01-06' });
    expect(card.windowState).toBe('closed');
    expect(card.opensOn).toBe('2027-01-07');
    expect(card.windowLine).toContain('Jan 7');
    expect(card.checkState).toBeNull();
    expect(card.checkLine).toBeNull();
  });

  it('says why: the booking that triggers the entry', () => {
    const flight = makeItem({ title: 'SA205 to Lima' });
    const card = entryCardFor({
      rule: tdac,
      arrivalDate: '2027-01-10',
      today: '2027-01-08',
      triggerItem: flight,
    });
    expect(card.why).toContain('SA205 to Lima');
  });

  it('falls back to the arrival when no trigger booking is known', () => {
    const card = entryCardFor({ rule: tdac, arrivalDate: '2027-01-10', today: '2027-01-08' });
    expect(card.why).toContain('Peru');
    expect(card.why).toContain('Jan 10');
  });

  it('shows the linked generated check state', () => {
    const pending = entryCardFor({
      rule: tdac,
      arrivalDate: '2027-01-10',
      today: '2027-01-08',
      check: makeCheck({ done: false, deadline: '2027-01-10' }),
    });
    expect(pending.checkState).toBe('pending');
    expect(pending.checkLine).toContain('Jan 10');

    const done = entryCardFor({
      rule: tdac,
      arrivalDate: '2027-01-10',
      today: '2027-01-08',
      check: makeCheck({ done: true }),
    });
    expect(done.checkState).toBe('done');
  });
});

describe('entryCardFor: done check after the window (slice 12, claim 5)', () => {
  it('never reads Overdue beside a done check, though the date state stays overdue', () => {
    const done = entryCardFor({
      rule: tdac,
      arrivalDate: '2027-01-10',
      today: '2027-01-11',
      check: makeCheck({ done: true }),
    });
    expect(done.windowState).toBe('overdue');
    expect(done.checkState).toBe('done');
    expect(done.windowLine).toBe('Task done');
    expect(done.windowLine).not.toContain('Overdue');
  });

  it('keeps the Overdue line for an undone check after arrival', () => {
    const pending = entryCardFor({
      rule: tdac,
      arrivalDate: '2027-01-10',
      today: '2027-01-11',
      check: makeCheck({ done: false }),
    });
    expect(pending.windowLine).toContain('Overdue');
  });

  it('keeps the Overdue line when no check is linked', () => {
    const card = entryCardFor({ rule: tdac, arrivalDate: '2027-01-10', today: '2027-01-11' });
    expect(card.windowLine).toContain('Overdue');
  });

  it('mounts a done card without the overdue styling class', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountEntryCards(container as unknown as HTMLElement, {
      entries: [
        {
          rule: tdac,
          arrivalDate: '2027-01-10',
          today: '2027-01-11',
          check: makeCheck({ done: true }),
        },
      ],
    });
    const cards = findAll(container, 'article');
    expect(cards).toHaveLength(1);
    expect(cards[0].className).not.toContain('entry-card--overdue');
    expect(cards[0].textContent).toContain('Task done');
    expect(cards[0].textContent).not.toContain('Overdue');
  });
});

describe('linkedCheckFor', () => {
  it('finds the generated check by sourceRef and arrival date, ignores hand written ones', () => {
    const generated = makeCheck({ deadline: '2027-01-10' });
    const handWritten = makeCheck({ generated: false, deadline: '2027-01-10' });
    expect(linkedCheckFor(tdac, [handWritten, generated], '2027-01-10')?.id).toBe(generated.id);
    expect(linkedCheckFor(tdac, [handWritten], '2027-01-10')).toBeNull();
    expect(linkedCheckFor(eArrival, [generated], '2027-01-10')).toBeNull();
  });

  it('prefers an open check over a done one for the same rule and arrival', () => {
    const done = makeCheck({ done: true, deadline: '2027-01-10' });
    const open = makeCheck({ done: false, deadline: '2027-01-10' });
    expect(linkedCheckFor(tdac, [done, open], '2027-01-10')?.id).toBe(open.id);
  });

  it('does not match a check whose deadline belongs to a different arrival', () => {
    const firstEntry = makeCheck({ done: true, deadline: '2027-01-10' });
    const secondEntry = makeCheck({ done: false, deadline: '2027-01-20' });
    // Card for the first arrival (Jan 10) must not see the second entry's check
    expect(linkedCheckFor(tdac, [firstEntry, secondEntry], '2027-01-10')?.id).toBe(firstEntry.id);
    // Card for the second arrival (Jan 20) must not see the first entry's check
    expect(linkedCheckFor(tdac, [firstEntry, secondEntry], '2027-01-20')?.id).toBe(secondEntry.id);
    // A date with no check at all returns null
    expect(linkedCheckFor(tdac, [firstEntry, secondEntry], '2027-02-01')).toBeNull();
  });
});
