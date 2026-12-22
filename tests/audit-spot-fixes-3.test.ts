// Audit spot fixes 3: the fix on the spot items from the whole tree
// audit settlement for slice 54 (core-6): S54-1 to S54-4. Each
// behavior pin fails on the pre fix tree (negative controls run at
// settlement, one source file restored at a time). All data
// fictional.
import { describe, expect, it } from 'vitest';
import type { BookingDetails, Day, Item } from '../src/core/types';
import { buildPlanB, type PlanB } from '../src/core/plan-b';
import { assembleRecovery } from '../src/core/recovery';
import { buildRecoverySequence } from '../src/core/recovery-sequence';
import { springAt, type SpringSpec } from '../src/core/spring';
import { scrubLabel } from '../src/core/replan-engine';
import { wipeDevice } from '../src/services/wipe-device';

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
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<BookingDetails> = {}): BookingDetails {
  return { subtype: 'other', provider: '', reference: '', address: '', cutoffs: [], ...overrides };
}

const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-03-13', title: 'Lisbon', note: '' };
const days: Day[] = [day];

function planFor(booking: Item, items: Item[]): PlanB {
  const plan = buildPlanB({ booking, days, items, checks: [] });
  if (!plan) throw new Error('expected a Plan B');
  return plan;
}

function makeStay(): Item {
  return makeItem({
    id: 'stay_1',
    kind: 'booking',
    title: 'Harbor Lights Hotel',
    startMin: 900,
    endMin: 960,
    booking: makeBooking({
      subtype: 'hotel',
      provider: 'Harbor Lights',
      checkInDate: '2027-03-13',
      checkOutDate: '2027-03-15',
      nights: 2,
    }),
  });
}

function fakeLocalStorage(entries: Record<string, string>) {
  const m = new Map(Object.entries(entries));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    keys: () => [...m.keys()],
  };
}

describe('S54-1: the device erase removes the share circle keys', () => {
  it('a share-circle: key is wiped while an unrelated key survives', async () => {
    const ls = fakeLocalStorage({
      'share-circle:default': '{"members":[]}',
      'improv-itinerary.theme': 'x',
      'other-app.x': 'keep',
    });
    const res = await wipeDevice({ localStorage: ls, indexedDB: null, caches: null });
    expect(ls.keys()).toEqual(['other-app.x']);
    expect(res.keysRemoved).toBe(2);
  });
});

describe('S54-2: a stored booking missing a required scalar degrades instead of throwing', () => {
  it('assembleRecovery completes with a null reference and address', () => {
    const stay = makeStay();
    const planB = planFor(stay, [stay]);
    // The corrupt record shape: a stored booking whose details omit
    // the required reference and address scalars (built by cast, as
    // stored data could).
    const corrupt: Item = {
      ...stay,
      booking: { ...stay.booking, reference: undefined, address: undefined } as unknown as BookingDetails,
    };
    const view = assembleRecovery({ booking: corrupt, day, dayItems: [corrupt], checks: [], planB });
    expect(view).not.toBeNull();
    expect(view?.reference).toBeNull();
    expect(view?.address).toBeNull();
  });

  it('a backing booking with a missing reference confirms with no reference', () => {
    const stay = makeStay();
    const planB = planFor(stay, [stay]);
    const backing = makeItem({
      id: 'backing_1',
      kind: 'booking',
      title: 'Backing Rooms',
      startMin: 900,
      endMin: 960,
      booking: { ...makeBooking({ subtype: 'hotel', provider: 'Backing Stays' }), reference: undefined } as unknown as BookingDetails,
    });
    const sequence = buildRecoverySequence({
      booking: stay,
      planB,
      recovery: null,
      entry: 'no-reservation',
      items: [stay, backing],
      confirmedReplacement: { title: 'Backing Rooms' },
    });
    expect(sequence).not.toBeNull();
    expect(sequence?.state).toBe('replacement-confirmed');
    expect(sequence?.confirmedReplacement).toEqual({ title: 'Backing Rooms' });
  });
});

/** RK4 integration of the spring equation, x'' = -k (x - 1) - c x'
 *  with c = 2 * damping * sqrt(k) (mass 1), released from rest at 0. */
function integrateSpring(spec: SpringSpec, t: number): number {
  const w0 = Math.sqrt(spec.stiffness);
  const c = 2 * spec.damping * w0;
  const k = spec.stiffness;
  let x = 0;
  let v = 0;
  let elapsed = 0;
  const dt = 0.0002;
  while (elapsed < t - 1e-12) {
    const h = Math.min(dt, t - elapsed);
    const a1 = v;
    const b1 = -k * (x - 1) - c * v;
    const a2 = v + (h / 2) * b1;
    const b2 = -k * (x + (h / 2) * a1 - 1) - c * (v + (h / 2) * b1);
    const a3 = v + (h / 2) * b2;
    const b3 = -k * (x + (h / 2) * a2 - 1) - c * (v + (h / 2) * b2);
    const a4 = v + h * b3;
    const b4 = -k * (x + h * a3 - 1) - c * (v + h * b3);
    x += (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
    v += (h / 6) * (b1 + 2 * b2 + 2 * b3 + b4);
    elapsed += h;
  }
  return x;
}

describe('S54-3: springAt uses the true overdamped response for z > 1', () => {
  it('an overdamped spec matches a numeric integration of the spring equation', () => {
    const spec: SpringSpec = { stiffness: 300, damping: 1.5 };
    for (const t of [0.05, 0.1, 0.2, 0.35, 0.5]) {
      expect(Math.abs(springAt(spec, t) - integrateSpring(spec, t))).toBeLessThan(0.002);
    }
  });

  it('the critically damped boundary keeps its closed form', () => {
    const spec: SpringSpec = { stiffness: 300, damping: 1 };
    const w0 = Math.sqrt(spec.stiffness);
    for (const t of [0.05, 0.2, 0.5]) {
      expect(springAt(spec, t)).toBeCloseTo(1 - Math.exp(-w0 * t) * (1 + w0 * t), 10);
    }
  });
});

describe('S54-4: scrubLabel never slices a replaced name in half', () => {
  it('a "someone" straddling the 60 character cut backs off to the last space', () => {
    // After replacement the text runs "...riverside with someone":
    // "someone" starts at character 58, so the plain 60 character
    // slice ends at "...with so", a fragment of the replaced name.
    const label = 'Evening canal walk and old town stroll and riverside with Sam Example';
    expect(scrubLabel(label)).toBe('Evening canal walk and old town stroll and riverside with');
  });

  it('a short label is untouched by the back off', () => {
    expect(scrubLabel('Dinner with Sam')).toBe('Dinner with someone');
  });
});
