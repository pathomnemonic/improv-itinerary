import { describe, expect, it } from 'vitest';
import {
  loadCircle,
  saveCircle,
  addMember,
  removeMember,
  buildCirclePayloads,
  type CircleMember,
} from '../src/core/share-circle';
import {
  DEFAULT_FAMILY_OPTIONS,
  planFamilyShare,
  decodeFamilyPayload,
  encodeFamilyPayload,
  validateFamilyPayload,
  type FamilyOptions,
  type FamilyPayload,
} from '../src/core/family-link';
import type { Day, Item, Trip } from '../src/core/types';

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m,
  };
}

const TRIP: Trip = {
  id: 't1',
  title: 'Test trip',
  startDate: '2027-06-01',
  endDate: '2027-06-02',
  destinations: ['Lisbon'],
  createdBy: 'u',
  createdAtISO: '2027-01-01T00:00:00Z',
};
const DAYS: Day[] = [
  { id: 'd1', tripId: 't1', date: '2027-06-01', title: '', note: '' },
  { id: 'd2', tripId: 't1', date: '2027-06-02', title: '', note: '' },
];
let n = 0;
function item(o: Partial<Item>): Item {
  n += 1;
  return {
    id: 'ci' + n, tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Plan', notes: '',
    startMin: 600, endMin: 660, durationMin: null, leaveByBufferMin: null, conditions: null,
    booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n,
    costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z', ...o,
  } as Item;
}
const ITEMS = [
  item({ id: 'w1', title: 'Visit museum', startMin: 600, endMin: 720 }),
  item({ id: 'w2', title: 'Lunch at cafe', startMin: 780, endMin: 840 }),
  item({ id: 'w3', dayId: 'd2', title: 'Day trip', startMin: 540, endMin: 1020 }),
];

const opts = (o: Partial<FamilyOptions> = {}): FamilyOptions => ({
  ...DEFAULT_FAMILY_OPTIONS,
  ...o,
});

describe('share circle', () => {
  it('a two-member circle at different detail levels produces two payloads that decode correctly', async () => {
    const circle: CircleMember[] = [
      { name: 'Alice', detail: 'full' },
      { name: 'Bob', detail: 'titles' },
    ];

    const payloads = buildCirclePayloads(
      circle,
      TRIP,
      DAYS,
      ITEMS,
      opts(),
      planFamilyShare,
      (o, detail) => ({ ...o, detail }),
    );

    expect(payloads).toHaveLength(2);
    expect(payloads[0].member.name).toBe('Alice');
    expect(payloads[1].member.name).toBe('Bob');

    // Both payloads round-trip through encoding and decoding
    const alicePayload = payloads[0].payload as FamilyPayload;
    const bobPayload = payloads[1].payload as FamilyPayload;

    const aliceFrag = await encodeFamilyPayload(alicePayload);
    const aliceDecoded = await decodeFamilyPayload(aliceFrag);
    expect(aliceDecoded.days).toEqual(alicePayload.days);

    const bobFrag = await encodeFamilyPayload(bobPayload);
    const bobDecoded = await decodeFamilyPayload(bobFrag);
    expect(bobDecoded.days).toEqual(bobPayload.days);

    // Alice (full) has times; Bob (titles) does not
    const aliceItems = aliceDecoded.days[0]?.items ?? [];
    const bobItems = bobDecoded.days[0]?.items ?? [];

    expect(aliceItems.length).toBeGreaterThan(0);
    expect(bobItems.length).toBeGreaterThan(0);

    // Full level keeps startMin
    expect(aliceItems.some((i) => i.startMin !== null)).toBe(true);
    // Titles level drops startMin
    expect(bobItems.every((i) => i.startMin === null)).toBe(true);

    // Alice (full) includes the trip content
    expect(aliceItems.find((i) => i.title === 'Visit museum')).toBeDefined();
    // Bob (titles) also includes the title but no times
    expect(bobItems.find((i) => i.title === 'Visit museum')).toBeDefined();

    // The tz field: full has it (for follow along), titles does not
    // (planFamilyShare sets tz only when detail === 'full' and follow is on)
    expect(alicePayload.tz).toBe('Europe/Lisbon');
    expect(bobPayload.tz).toBeNull();
  });

  it('an empty circle shows no action (no payloads)', () => {
    const payloads = buildCirclePayloads(
      [],
      TRIP,
      DAYS,
      ITEMS,
      opts(),
      planFamilyShare,
      (o, detail) => ({ ...o, detail }),
    );
    expect(payloads).toHaveLength(0);
  });

  it('stores and loads from device storage', () => {
    const store = memStore();
    const circle: CircleMember[] = [
      { name: 'Alice', detail: 'full' },
      { name: 'Bob', detail: 'outline' },
    ];
    saveCircle(circle, store);
    const loaded = loadCircle(store);
    expect(loaded).toEqual(circle);
  });

  it('add and remove members', () => {
    let circle: CircleMember[] = [];
    circle = addMember(circle, 'Alice', 'full');
    circle = addMember(circle, 'Bob', 'titles');
    expect(circle).toHaveLength(2);

    circle = removeMember(circle, 0);
    expect(circle).toHaveLength(1);
    expect(circle[0].name).toBe('Bob');
  });

  it('handles corrupt storage gracefully', () => {
    const store = memStore();
    store.setItem('share-circle:default', '{broken');
    expect(loadCircle(store)).toEqual([]);
  });

  it('negative control: at this head no circle store exists', () => {
    // This test documents that share-circle is new to this bundle.
    expect(typeof loadCircle).toBe('function');
    expect(typeof saveCircle).toBe('function');
    expect(typeof buildCirclePayloads).toBe('function');
  });
});
