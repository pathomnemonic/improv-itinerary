import { describe, expect, it } from 'vitest';
import {
  applyConfirmations,
  fieldConfirmationValue,
  makeFieldConfirmation,
  parseFieldConfirmation,
} from '../src/core/field-confirmations';
import { needsCheckForItem } from '../src/core/needs-check';
import { Repo } from '../src/services/repo';
import { MemoryStore, type Store } from '../src/services/store';
import {
  listFieldConfirmations,
  recordFieldConfirmation,
} from '../src/services/field-confirmations';
import { mount } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { BookingDetails, Item } from '../src/core/types';

// Per field confirmation state (owner ruling, Nov 29, 2026): a stored
// confirmation overrides the derived certainty for exactly its own
// (item, field). All data fictional.

const TRIP_ID = 'trip_fc';
const DAY_ID = 'day_fc';
const DAY_DATE = '2027-03-12';
const AT = '2027-01-01T00:00:00.000Z';

function makeItem(booking: Partial<BookingDetails>, extra: Partial<Item> = {}): Item {
  return {
    id: 'item_fc',
    tripId: TRIP_ID,
    dayId: DAY_ID,
    kind: 'booking',
    title: 'Fictional flight',
    notes: '',
    startMin: 600,
    endMin: 700,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'flight',
      provider: 'ZZ Airways',
      reference: 'FLAG01',
      address: '',
      cutoffs: [],
      ...booking,
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: AT,
    ...extra,
  };
}

// A bare flight: time unverified, terminal missing, deadline missing.
const bare = makeItem({ subtype: 'flight' });

function confirmation(itemId: string, field: 'terminal-or-station' | 'time' | 'cancellation-deadline') {
  return makeFieldConfirmation({
    tripId: TRIP_ID,
    itemId,
    field,
    confirmedBy: 'tester',
    confirmedAtISO: AT,
    // Confirmations bind to the field's value at confirmation time.
    value: fieldConfirmationValue(bare, field),
  });
}

const currentValue = (field: 'terminal-or-station' | 'time' | 'cancellation-deadline' | 'date' | 'address') =>
  fieldConfirmationValue(bare, field);

describe('applyConfirmations and needsCheckForItem confirmations', () => {
  it('a confirmed field becomes certain and leaves the needs check list', () => {
    const needs = needsCheckForItem(bare, {
      dayDate: DAY_DATE,
      confirmations: [confirmation(bare.id, 'terminal-or-station')],
    });
    expect(needs.fields.map((f) => f.field)).toEqual(['time', 'cancellation-deadline']);
    const terminal = needs.assessments.find((a) => a.field === 'terminal-or-station');
    expect(terminal?.certainty).toBe('certain');
    expect(terminal?.message).toBe('');
  });

  it('other fields keep their derived certainty untouched', () => {
    const derived = needsCheckForItem(bare, { dayDate: DAY_DATE });
    const applied = applyConfirmations(derived, [confirmation(bare.id, 'time')], bare.id, currentValue);
    const time = applied.assessments.find((a) => a.field === 'time');
    expect(time?.certainty).toBe('certain');
    const deadline = applied.assessments.find((a) => a.field === 'cancellation-deadline');
    expect(deadline?.certainty).toBe('missing');
    expect(deadline?.message).toBe(
      derived.assessments.find((a) => a.field === 'cancellation-deadline')?.message,
    );
    // The derived input is not mutated.
    expect(derived.assessments.find((a) => a.field === 'time')?.certainty).toBe('unverified');
  });

  it('a confirmation for another item does not leak', () => {
    const needs = needsCheckForItem(bare, {
      dayDate: DAY_DATE,
      confirmations: [confirmation('item_other', 'terminal-or-station')],
    });
    expect(needs.fields.map((f) => f.field)).toEqual([
      'time',
      'terminal-or-station',
      'cancellation-deadline',
    ]);
    const direct = applyConfirmations(
      needsCheckForItem(bare, { dayDate: DAY_DATE }),
      [confirmation('item_other', 'time')],
      bare.id,
    );
    expect(direct.hasNeedsCheck).toBe(true);
    expect(direct.fields.map((f) => f.field)).toContain('time');
  });

  it('confirming every flagged field clears the needs check', () => {
    const needs = needsCheckForItem(bare, {
      dayDate: DAY_DATE,
      confirmations: [
        confirmation(bare.id, 'time'),
        confirmation(bare.id, 'terminal-or-station'),
        confirmation(bare.id, 'cancellation-deadline'),
      ],
    });
    expect(needs.hasNeedsCheck).toBe(false);
    expect(needs.fields).toEqual([]);
  });

  it('parseFieldConfirmation is strict', () => {
    const good = confirmation(bare.id, 'time');
    expect(parseFieldConfirmation(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(parseFieldConfirmation({ ...good, field: 'seat' })).toBeNull();
    expect(parseFieldConfirmation({ ...good, certainty: 'guessed' })).toBeNull();
    expect(parseFieldConfirmation({ ...good, confirmedAtISO: 'not a date' })).toBeNull();
    expect(parseFieldConfirmation(null)).toBeNull();
  });
});

describe('field confirmation service through the repo', () => {
  it('records, lists, and replaces one record per (item, field)', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    // The service binds each record to the stored item's current
    // field value, so the item must be in the store, as it always
    // is when the traveler confirms from its expansion.
    await repo.saveItem(bare);
    await repo.recordFieldConfirmation({
      tripId: TRIP_ID,
      itemId: bare.id,
      field: 'terminal-or-station',
      confirmedBy: 'tester',
      confirmedAtISO: AT,
    });
    await repo.recordFieldConfirmation({
      tripId: TRIP_ID,
      itemId: bare.id,
      field: 'time',
      confirmedBy: 'tester',
      confirmedAtISO: AT,
    });
    let listed = await repo.listFieldConfirmations(TRIP_ID, bare.id);
    expect(listed.map((c) => c.field).sort()).toEqual(['terminal-or-station', 'time']);
    // Confirming the same field again replaces, never duplicates.
    await repo.recordFieldConfirmation({
      tripId: TRIP_ID,
      itemId: bare.id,
      field: 'time',
      confirmedBy: 'tester-2',
      confirmedAtISO: '2027-01-02T00:00:00.000Z',
    });
    listed = await repo.listFieldConfirmations(TRIP_ID, bare.id);
    expect(listed).toHaveLength(2);
    expect(listed.find((c) => c.field === 'time')?.confirmedBy).toBe('tester-2');
    // Another item and another trip see nothing.
    expect(await repo.listFieldConfirmations(TRIP_ID, 'item_other')).toEqual([]);
    expect(await repo.listFieldConfirmations('trip_other')).toEqual([]);
    // And the stored records drive the derivation end to end.
    const needs = needsCheckForItem(bare, { dayDate: DAY_DATE, confirmations: listed });
    expect(needs.fields.map((f) => f.field)).toEqual(['cancellation-deadline']);
  });
});

describe('recordFieldConfirmation replace ordering', () => {
  // The replacement is read and built, then written, and only then is
  // the standing record removed: a failure anywhere before the write
  // completes leaves the standing confirmation untouched. Under the
  // old order (remove first) both failures below left zero records.
  function failingStore(inner: MemoryStore, failOn: 'get' | 'put'): Store {
    return {
      init: () => inner.init(),
      all: (collection) => inner.all(collection),
      allByTrip: (collection, tripId) => inner.allByTrip(collection, tripId),
      remove: (collection, id) => inner.remove(collection, id),
      get: async (collection, id) => {
        if (failOn === 'get' && collection === 'items') throw new Error('read broke');
        return inner.get(collection, id);
      },
      put: async (collection, record) => {
        if (failOn === 'put' && collection === 'fieldConfirmations') {
          throw new Error('write broke');
        }
        return inner.put(collection, record);
      },
    };
  }

  async function storeWithStandingConfirmation(): Promise<MemoryStore> {
    const store = new MemoryStore();
    await store.init();
    await store.put('items', bare);
    await recordFieldConfirmation(store, {
      tripId: TRIP_ID,
      itemId: bare.id,
      field: 'time',
      confirmedBy: 'tester',
      confirmedAtISO: AT,
    });
    return store;
  }

  const reconfirm = (store: Store) =>
    recordFieldConfirmation(store, {
      tripId: TRIP_ID,
      itemId: bare.id,
      field: 'time',
      confirmedBy: 'tester-2',
      confirmedAtISO: '2027-01-02T00:00:00.000Z',
    });

  it('a failed write leaves the standing confirmation untouched', async () => {
    const store = await storeWithStandingConfirmation();
    await expect(reconfirm(failingStore(store, 'put'))).rejects.toThrow('write broke');
    const listed = await listFieldConfirmations(store, TRIP_ID, bare.id);
    expect(listed).toHaveLength(1);
    expect(listed[0].confirmedBy).toBe('tester');
  });

  it('a failed item read leaves the standing confirmation untouched', async () => {
    const store = await storeWithStandingConfirmation();
    await expect(reconfirm(failingStore(store, 'get'))).rejects.toThrow('read broke');
    const listed = await listFieldConfirmations(store, TRIP_ID, bare.id);
    expect(listed).toHaveLength(1);
    expect(listed[0].confirmedBy).toBe('tester');
  });
});

describe('expansion confirm affordance', () => {
  it('renders a Mark as checked button per flagged field and reports the tap', () => {
    installFakeDocument();
    const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;
    const container = new FakeElement('div');
    const tapped: string[] = [];
    const handle = mount(container as unknown as HTMLElement, {
      item: bare,
      dayDate: DAY_DATE,
      onConfirmField: (_item, field) => {
        tapped.push(field);
      },
    });
    const buttons = findAll(container, 'button').filter(
      (b) => b.dataset.action === 'confirm-field',
    );
    expect(buttons.map((b) => b.dataset.field).sort()).toEqual([
      'cancellation-deadline',
      'terminal-or-station',
      'time',
    ]);
    expect(buttons[0].textContent).toContain('Mark as checked');
    buttons.find((b) => b.dataset.field === 'terminal-or-station')?.dispatch('click', {});
    expect(tapped).toEqual(['terminal-or-station']);
    handle.destroy();
  });

  it('a confirmed field renders no button and no needs check line', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: bare,
      dayDate: DAY_DATE,
      fieldConfirmations: [confirmation(bare.id, 'terminal-or-station')],
      onConfirmField: () => {},
    });
    const buttons = findAll(container, 'button').filter(
      (b) => b.dataset.action === 'confirm-field',
    );
    expect(buttons.map((b) => b.dataset.field).sort()).toEqual(['cancellation-deadline', 'time']);
    const block = findAll(container, 'div').find((d) => d.className === 'expansion__needs-check');
    expect(block?.textContent).not.toContain('Terminal');
    handle.destroy();
  });
});
