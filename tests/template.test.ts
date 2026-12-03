import { describe, expect, it } from 'vitest';
import {
  dayToTemplate,
  templateToDay,
  templateToTrip,
  tripToTemplate,
  type IdFactory,
} from '../src/core/template';
import type { Branch, Day, Item, Trip } from '../src/core/types';

const SOURCE_TRIP_ID = 'trip_SOURCE_7f3a';
const NOW = '2025-01-01T00:00:00.000Z';
const TARGET = { tripId: 'trip_target', createdBy: 'user_target', nowISO: NOW };
const SECRETS = {
  reference: 'REF-ABC123',
  address: '901 Secret Street',
  provider: 'SecretProvider',
  cost: '987.65',
  currency: 'JPY',
  bookingTitle: 'Hotel Granvia',
  itemNote: 'private item note',
  dayNote: 'door code 4411',
};

const ITEM_KEYS: (keyof Item)[] = [
  'id',
  'tripId',
  'dayId',
  'kind',
  'title',
  'notes',
  'startMin',
  'endMin',
  'durationMin',
  'leaveByBufferMin',
  'conditions',
  'booking',
  'branchId',
  'branchOptionId',
  'status',
  'sortOrder',
  'costAmount',
  'costCurrency',
  'createdBy',
  'visibility',
  'createdAtISO',
];

function counterIds(): IdFactory {
  let n = 0;
  return (prefix) => prefix + '_new' + ++n;
}

function item(over: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>): Item {
  return {
    tripId: SOURCE_TRIP_ID,
    dayId: 'day_src_1',
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'done',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_src',
    visibility: 'shared',
    createdAtISO: '2024-06-01T00:00:00.000Z',
    ...over,
  };
}

function fixture() {
  const trip: Trip = {
    id: SOURCE_TRIP_ID,
    title: 'Kyoto',
    startDate: '2024-06-10',
    endDate: '2024-06-11',
    destinations: ['Kyoto'],
    createdBy: 'user_src',
    createdAtISO: '2024-06-01T00:00:00.000Z',
  };
  const days: Day[] = [
    { id: 'day_src_1', tripId: SOURCE_TRIP_ID, date: '2024-06-10', title: 'Temples', note: SECRETS.dayNote },
    { id: 'day_src_2', tripId: SOURCE_TRIP_ID, date: '2024-06-11', title: 'Markets', note: '' },
  ];
  const branches: Branch[] = [
    {
      id: 'branch_src_1',
      tripId: SOURCE_TRIP_ID,
      dayId: 'day_src_1',
      label: 'Dinner',
      scope: 'evening',
      options: [
        { id: 'opt_src_1', label: 'Izakaya' },
        { id: 'opt_src_2', label: 'Rest' },
      ],
      selectedOptionId: 'opt_src_1',
      createdBy: 'user_src',
    },
  ];
  const items: Item[] = [
    item({
      id: 'item_src_1',
      kind: 'anchor',
      title: 'Dinner',
      startMin: 1140,
      endMin: 1260,
      leaveByBufferMin: 20,
      branchId: 'branch_src_1',
      branchOptionId: 'opt_src_1',
      sortOrder: 0,
      notes: SECRETS.itemNote,
      status: 'done',
    }),
    item({
      id: 'item_src_2',
      kind: 'bench',
      title: 'Tea',
      startMin: null,
      endMin: null,
      durationMin: 30,
      conditions: { weather: 'rain', energy: 'low' },
      sortOrder: 1,
    }),
    item({
      id: 'item_src_3',
      kind: 'booking',
      title: SECRETS.bookingTitle,
      startMin: 540,
      endMin: 600,
      sortOrder: 2,
      notes: SECRETS.itemNote,
      costAmount: 55,
      costCurrency: 'JPY',
      booking: {
        subtype: 'hotel',
        provider: SECRETS.provider,
        reference: SECRETS.reference,
        address: SECRETS.address,
        cutoffs: [{ label: 'Cancel by', atISO: '2024-06-01T00:00:00.000Z' }],
        checkInDate: '2024-06-10',
        checkOutDate: '2024-06-11',
      },
    }),
  ];
  return { trip, days, items, branches };
}

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string' || typeof value === 'number') out.push(String(value));
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

function build() {
  const f = fixture();
  const dayT = dayToTemplate(f.days[0], f.items, f.branches);
  const tripT = tripToTemplate(f.trip, f.days, f.items, f.branches);
  const dayOut = templateToDay(dayT, '2025-03-03', counterIds(), TARGET);
  const tripOut = templateToTrip(tripT, '2025-03-03', counterIds(), { createdBy: 'user_target', nowISO: NOW });
  return { ...f, dayT, tripT, dayOut, tripOut };
}

describe('templates exclude bookings', () => {
  it('drops booking items from day and trip templates', () => {
    const { dayT, tripT } = build();
    for (const t of [dayT, ...tripT.days]) {
      expect(t.items.some((i) => (i.kind as string) === 'booking')).toBe(false);
      expect(t.items.some((i) => i.title === SECRETS.bookingTitle)).toBe(false);
    }
    expect(dayT.items.map((i) => i.kind)).toEqual(['anchor', 'bench']);
  });

  it('keeps no reference, address, provider, cost, or note anywhere in the serialized template', () => {
    const { dayT, tripT } = build();
    const json = JSON.stringify([dayT, tripT]);
    for (const secret of Object.values(SECRETS)) expect(json).not.toContain(secret);
    expect(json).not.toContain('"55"');
    expect(json).not.toMatch(/"(notes|note|booking|costAmount|costCurrency|status|visibility|createdBy|createdAtISO|id|tripId|dayId)":/);
  });

  it('keeps no booking secret anywhere in the instantiated output', () => {
    const { dayOut, tripOut } = build();
    const values = collectStrings([dayOut, tripOut]);
    for (const secret of Object.values(SECRETS)) {
      for (const v of values) expect(v).not.toContain(secret);
    }
    for (const i of [...dayOut.items, ...tripOut.items]) {
      expect(i.booking).toBeNull();
      expect(i.costAmount).toBeNull();
      expect(i.costCurrency).toBeNull();
      expect(i.notes).toBe('');
    }
    expect(dayOut.day.note).toBe('');
  });
});

describe('round trip', () => {
  it('preserves bench conditions as a deep copy', () => {
    const { dayT, dayOut, items } = build();
    const bench = dayOut.items.find((i) => i.title === 'Tea')!;
    expect(bench.conditions).toEqual({ weather: 'rain', energy: 'low' });
    expect(bench.conditions).not.toBe(dayT.items[1].conditions);
    const sourceBench = items.find((i) => i.title === 'Tea')!;
    expect(sourceBench.conditions).toEqual({ weather: 'rain', energy: 'low' });
    expect(bench.conditions).not.toBe(sourceBench.conditions);
  });

  it('keeps branch structure without a selection', () => {
    const { dayOut } = build();
    const b = dayOut.branches[0];
    expect(dayOut.branches).toHaveLength(1);
    expect(b.options.map((o) => o.label)).toEqual(['Izakaya', 'Rest']);
    expect(b.selectedOptionId).toBeNull();
    const member = dayOut.items.find((i) => i.title === 'Dinner')!;
    expect(member.branchId).toBe(b.id);
    expect(member.branchOptionId).toBe(b.options[0].id);
  });

  it('produces complete Item objects', () => {
    const { dayOut, tripOut } = build();
    for (const i of [...dayOut.items, ...tripOut.items]) {
      expect(Object.keys(i).sort()).toEqual([...ITEM_KEYS].sort());
      for (const k of ITEM_KEYS) expect(i[k]).not.toBeUndefined();
      expect(i.status).toBe('planned');
      expect(i.visibility).toBe('private');
      expect(i.createdBy).toBe('user_target');
      expect(i.createdAtISO).toBe(NOW);
    }
    const anchor = dayOut.items.find((i) => i.title === 'Dinner')!;
    expect(anchor).toMatchObject({ startMin: 1140, endMin: 1260, leaveByBufferMin: 20, conditions: null });
    expect(dayOut.day).toEqual({
      id: dayOut.day.id,
      tripId: TARGET.tripId,
      date: '2025-03-03',
      title: 'Temples',
      note: '',
    });
  });

  it('builds a full trip with dates from the target start', () => {
    const { tripT, tripOut } = build();
    expect(tripT.lengthDays).toBe(2);
    expect(tripT.days.map((d) => d.offset)).toEqual([0, 1]);
    expect(tripOut.trip).toMatchObject({
      title: 'Kyoto',
      startDate: '2025-03-03',
      endDate: '2025-03-04',
      destinations: ['Kyoto'],
      createdBy: 'user_target',
      createdAtISO: NOW,
    });
    expect(tripOut.days.map((d) => d.date)).toEqual(['2025-03-03', '2025-03-04']);
    for (const d of tripOut.days) expect(d.tripId).toBe(tripOut.trip.id);
    for (const i of tripOut.items) expect(i.tripId).toBe(tripOut.trip.id);
  });
});

describe('ids', () => {
  it('gives every instantiated record a fresh, unique id', () => {
    const { trip, days, items, branches, tripOut } = build();
    const sourceIds = new Set<string>([
      trip.id,
      ...days.map((d) => d.id),
      ...items.map((i) => i.id),
      ...branches.flatMap((b) => [b.id, ...b.options.map((o) => o.id)]),
    ]);
    const ids = [
      tripOut.trip.id,
      ...tripOut.days.map((d) => d.id),
      ...tripOut.items.map((i) => i.id),
      ...tripOut.branches.flatMap((b) => [b.id, ...b.options.map((o) => o.id)]),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(sourceIds.has(id)).toBe(false);
  });

  it('rejects an id factory that repeats ids', () => {
    const { dayT } = build();
    expect(() => templateToDay(dayT, '2025-03-03', () => 'same', TARGET)).toThrow(/duplicate/);
  });

  it('never carries the source trip id or source day ids in any field', () => {
    const { days, dayT, tripT, dayOut, tripOut } = build();
    for (const s of collectStrings([dayT, tripT, dayOut, tripOut])) {
      expect(s).not.toContain(SOURCE_TRIP_ID);
      for (const d of days) expect(s).not.toContain(d.id);
    }
  });
});
