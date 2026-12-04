import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import { applyParsedBookings } from '../src/parse/apply';
import { verifyDisruptionChange } from '../src/parse/model-grounding';
import { extractVerifiedDisruption } from '../src/services/parse';
import {
  confirmDisruptionCancellation,
  confirmDisruptionReview,
  prepareDisruptionReview,
} from '../src/services/disruption-review';
import type { OnDeviceAvailability, OnDeviceModel } from '../src/services/ondevice-ai';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import type { Trip } from '../src/core/types';

// All samples fictional. The on device disruption tier: an airline
// delay, gate change, or cancellation message is extracted by the
// model, grounded against the message text, matched to the stored
// flight, and lands in the change review. Nothing applies without the
// traveler's confirmation (the confirm calls below), and with the
// model unavailable the extraction is null, which is today's behavior.

const TRIP: Trip = {
  id: 'trip_disruption_ondevice',
  title: 'Lisbon long weekend',
  startDate: '2027-06-01',
  endDate: '2027-06-30',
  destinations: ['Lisbon'],
  createdBy: 'tester',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

const FLIGHT_CONFIRMATION = [
  'ZZ Airways booking confirmation',
  'Booking reference: FLAG01',
  'ZZ100 Lisbon (LIS) to London Heathrow (LHR)',
  'Friday 11 June 2027 10:35 AM - 1:05 PM, Terminal 3',
  'Total paid: USD 240.00',
].join('\n');

// 10:35 AM is minute 635; 1:05 PM is 785. The delay message moves the
// departure to 12:20 PM (740) and the arrival to 2:50 PM (890), gate B7.
const DELAY_MESSAGE = [
  'ZZ Airways flight update',
  'Flight ZZ100 on Friday 11 June 2027 is delayed.',
  'New departure time 12:20 PM, new arrival time 2:50 PM.',
  'Your gate is now B7.',
].join('\n');

const DELAY_CANDIDATE = {
  flightNumber: 'ZZ100',
  dateIso: '2027-06-11',
  newDepartMin: 740,
  newArriveMin: 890,
  newGate: 'B7',
  cancelled: false,
};

const CANCEL_MESSAGE = [
  'ZZ Airways flight update',
  'We are sorry: flight ZZ100 on Friday 11 June 2027 has been cancelled.',
  'Rebooking options are in the app.',
].join('\n');

const CANCEL_CANDIDATE = {
  flightNumber: 'ZZ100',
  dateIso: '2027-06-11',
  newDepartMin: null,
  newArriveMin: null,
  newGate: '',
  cancelled: true,
};

const OTHER_FLIGHT_MESSAGE = [
  'ZZ Airways flight update',
  'Flight ZZ999 on Friday 11 June 2027 is delayed.',
  'New departure time 12:20 PM.',
].join('\n');

class FakeModel implements OnDeviceModel {
  constructor(
    private readonly status: OnDeviceAvailability,
    private readonly disruptionCandidates: unknown[] = [],
    private readonly fail: boolean = false,
  ) {}

  async availability(): Promise<OnDeviceAvailability> {
    return this.status;
  }

  async prepareDownload(): Promise<OnDeviceAvailability> {
    return this.status;
  }

  async extractCandidates(): Promise<unknown[]> {
    return [];
  }

  async extractDisruptionCandidates(): Promise<unknown[]> {
    if (this.fail) throw new Error('model exploded');
    return this.disruptionCandidates;
  }
}

async function setupWithFlight() {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  const applied = await applyParsedBookings(
    repo,
    TRIP,
    parseTier1(FLIGHT_CONFIRMATION).bookings,
    'tester',
  );
  expect(applied.items).toHaveLength(1);
  return { repo, flightItem: applied.items[0]! };
}

describe('on device disruption extraction: grounding', () => {
  it('a delay candidate with every field printed verifies', () => {
    const change = verifyDisruptionChange([DELAY_CANDIDATE], DELAY_MESSAGE);
    expect(change).toEqual({
      flightNumber: 'ZZ100',
      dateIso: '2027-06-11',
      newDepartMin: 740,
      newArriveMin: 890,
      newGate: 'B7',
      cancelled: false,
    });
  });

  it('a new time that is not printed is rejected', () => {
    const invented = { ...DELAY_CANDIDATE, newDepartMin: 745 };
    expect(verifyDisruptionChange([invented], DELAY_MESSAGE)).toBeNull();
  });

  it('a gate that is not stated as a gate is rejected', () => {
    const invented = { ...DELAY_CANDIDATE, newGate: 'C9' };
    expect(verifyDisruptionChange([invented], DELAY_MESSAGE)).toBeNull();
  });

  it('a cancellation without the word in the message is rejected', () => {
    expect(verifyDisruptionChange([CANCEL_CANDIDATE], DELAY_MESSAGE)).toBeNull();
  });

  it('a message that only mentions the flight verifies as no change', () => {
    const mention = {
      flightNumber: 'ZZ100',
      dateIso: '2027-06-11',
      newDepartMin: null,
      newArriveMin: null,
      newGate: '',
      cancelled: false,
    };
    expect(verifyDisruptionChange([mention], DELAY_MESSAGE)).toBeNull();
  });

  it('an extra key on the candidate is rejected', () => {
    const extra = { ...DELAY_CANDIDATE, terminal: 'B7' };
    expect(verifyDisruptionChange([extra], DELAY_MESSAGE)).toBeNull();
  });

  // fix/disruption-cancel-negation: negated cancellation language is refused
  it('a negated cancellation ("is not cancelled") is rejected', () => {
    const negatedMessage = [
      'ZZ Airways flight update',
      'Flight ZZ100 on Friday 11 June 2027 is not cancelled.',
      'Please proceed to the gate.',
    ].join('\n');
    expect(verifyDisruptionChange([CANCEL_CANDIDATE], negatedMessage)).toBeNull();
  });

  it('a negation with contraction ("hasn\'t been cancelled") is rejected', () => {
    const negatedMessage = [
      'ZZ Airways flight update',
      "Flight ZZ100 on Friday 11 June 2027 hasn't been cancelled.",
      'Your flight is on time.',
    ].join('\n');
    expect(verifyDisruptionChange([CANCEL_CANDIDATE], negatedMessage)).toBeNull();
  });

  // fix/disruption-cancel-negation: policy-only mentions are refused
  it('a cancellation policy mention is rejected', () => {
    const policyMessage = [
      'ZZ Airways flight update',
      'Flight ZZ100 on Friday 11 June 2027 departs on time.',
      'See our cancellation policy for details.',
    ].join('\n');
    expect(verifyDisruptionChange([CANCEL_CANDIDATE], policyMessage)).toBeNull();
  });

  it('a cancellation fee mention is rejected', () => {
    const feeMessage = [
      'ZZ Airways flight update',
      'Flight ZZ100 on Friday 11 June 2027 is confirmed.',
      'A cancellation fee of $50 may apply.',
    ].join('\n');
    expect(verifyDisruptionChange([CANCEL_CANDIDATE], feeMessage)).toBeNull();
  });

  // fix/disruption-cancel-negation: affirmative cancellation still accepted
  it('an affirmative cancellation statement still verifies', () => {
    const change = verifyDisruptionChange([CANCEL_CANDIDATE], CANCEL_MESSAGE);
    expect(change).not.toBeNull();
    expect(change!.cancelled).toBe(true);
    expect(change!.flightNumber).toBe('ZZ100');
  });

  it('an affirmative cancellation with "has been cancelled" verifies', () => {
    const affirmMessage = [
      'ZZ Airways notice',
      'Flight ZZ100 on Friday 11 June 2027 has been cancelled due to weather.',
    ].join('\n');
    expect(verifyDisruptionChange([CANCEL_CANDIDATE], affirmMessage)).not.toBeNull();
  });

  it('"not cancelled" with a later affirmative cancellation of a different shape still rejects when no affirmative cancel word survives', () => {
    // Every "cancel" occurrence in the text is negated or a policy mention:
    // no affirmative cancellation survives.
    const mixedMessage = [
      'ZZ Airways flight update',
      'Flight ZZ100 on Friday 11 June 2027 is not cancelled.',
      'Review our cancellation policy for rebooking.',
    ].join('\n');
    expect(verifyDisruptionChange([CANCEL_CANDIDATE], mixedMessage)).toBeNull();
  });
});

describe('on device disruption extraction: the review flow', () => {
  it('a delay message produces a review ready change, applied only on confirm', async () => {
    const { repo, flightItem } = await setupWithFlight();
    const model = new FakeModel('available', [DELAY_CANDIDATE]);
    const change = await extractVerifiedDisruption(DELAY_MESSAGE, model);
    expect(change).not.toBeNull();

    const review = await prepareDisruptionReview(repo, TRIP, change!);
    expect(review).not.toBeNull();
    expect(review!.cancelled).toBe(false);
    expect(review!.lines.join(' ')).toContain('12:20 PM');
    expect(review!.lines.join(' ')).toContain('B7');

    // Prepare wrote nothing: the stored flight is untouched.
    const before = (await repo.listTripItems(TRIP.id))[0]!;
    expect(before.startMin).toBe(635);
    expect(before.booking?.terminal).toBe('3');

    const result = await confirmDisruptionReview(repo, TRIP, review!);
    expect(result).not.toBeNull();
    expect(result!.item.id).toBe(flightItem.id);
    expect(result!.item.startMin).toBe(740);
    expect(result!.item.endMin).toBe(890);
    // The gate lands in its own field: the terminal (3, from the
    // confirmation) is untouched. Stored data with no gate reads as
    // empty, so the review line names no old gate.
    expect(review!.lines.join(' ')).toContain('The gate is now B7.');
    expect(review!.lines.join(' ')).not.toContain('instead of 3');
    expect(result!.item.booking?.gate).toBe('B7');
    expect(result!.item.booking?.terminal).toBe('3');
    // A later departure offers the day replan through the existing planner.
    expect(result!.replan).not.toBeNull();

    const after = (await repo.listTripItems(TRIP.id))[0]!;
    expect(after.startMin).toBe(740);
  });

  it('a stored gate is named as the old gate, separate from the terminal', async () => {
    const { repo } = await setupWithFlight();
    // The flight already has a gate of its own, distinct from its
    // terminal: prepare must phrase the change against the gate.
    const stored = (await repo.listTripItems(TRIP.id))[0]!;
    await repo.saveItem({
      ...stored,
      booking: stored.booking ? { ...stored.booking, gate: 'A4' } : stored.booking,
    });
    const model = new FakeModel('available', [DELAY_CANDIDATE]);
    const change = await extractVerifiedDisruption(DELAY_MESSAGE, model);
    const review = await prepareDisruptionReview(repo, TRIP, change!);
    expect(review).not.toBeNull();
    expect(review!.lines.join(' ')).toContain('The gate is now B7 instead of A4.');
    const result = await confirmDisruptionReview(repo, TRIP, review!);
    expect(result).not.toBeNull();
    expect(result!.item.booking?.gate).toBe('B7');
    expect(result!.item.booking?.terminal).toBe('3');
  });

  it('a confirm against a flight retimed since prepare refuses and writes nothing', async () => {
    const { repo, flightItem } = await setupWithFlight();
    const model = new FakeModel('available', [DELAY_CANDIDATE]);
    const change = await extractVerifiedDisruption(DELAY_MESSAGE, model);
    const review = await prepareDisruptionReview(repo, TRIP, change!);
    expect(review).not.toBeNull();

    // Another path retimes the stored flight after the review was prepared.
    const stored = (await repo.listTripItems(TRIP.id))[0]!;
    await repo.saveItem({ ...stored, startMin: 700, endMin: 850 });

    const result = await confirmDisruptionReview(repo, TRIP, review!);
    expect(result).toBeNull();
    const after = (await repo.listTripItems(TRIP.id))[0]!;
    expect(after.id).toBe(flightItem.id);
    expect(after.startMin).toBe(700);
    expect(after.endMin).toBe(850);
    expect(after.booking?.terminal).toBe('3');
    const events = await repo.listEvents(TRIP.id);
    expect(events.some((e) => e.detail.includes('Disruption message applied'))).toBe(false);
  });

  it('a cancellation produces a cancel review, applied only on confirm', async () => {
    const { repo } = await setupWithFlight();
    const model = new FakeModel('available', [CANCEL_CANDIDATE]);
    const change = await extractVerifiedDisruption(CANCEL_MESSAGE, model);
    expect(change).not.toBeNull();
    expect(change!.cancelled).toBe(true);

    const review = await prepareDisruptionReview(repo, TRIP, change!);
    expect(review).not.toBeNull();
    expect(review!.cancelled).toBe(true);

    const before = (await repo.listTripItems(TRIP.id))[0]!;
    expect(before.status).not.toBe('dropped');

    const result = await confirmDisruptionCancellation(repo, TRIP, review!);
    expect(result).not.toBeNull();
    expect(result!.plan.kind).toBe('cancel');
    const after = (await repo.listTripItems(TRIP.id))[0]!;
    expect(after.status).toBe('dropped');
  });

  it('a message about a flight not in the trip produces no change', async () => {
    const { repo } = await setupWithFlight();
    const candidate = {
      flightNumber: 'ZZ999',
      dateIso: '2027-06-11',
      newDepartMin: 740,
      newArriveMin: null,
      newGate: '',
      cancelled: false,
    };
    const model = new FakeModel('available', [candidate]);
    const change = await extractVerifiedDisruption(OTHER_FLIGHT_MESSAGE, model);
    // The candidate is grounded in its own message, but the trip holds
    // no ZZ999, so no review exists and nothing can apply.
    expect(change).not.toBeNull();
    expect(await prepareDisruptionReview(repo, TRIP, change!)).toBeNull();
    const items = await repo.listTripItems(TRIP.id);
    expect(items).toHaveLength(1);
    expect(items[0]!.startMin).toBe(635);
  });

  it('a garbled message produces no change and no error', async () => {
    const { repo } = await setupWithFlight();
    const garbled = 'asdf qwer zzzz !!! 12345';
    const junk = new FakeModel('available', [
      { nonsense: true },
      'not an object',
      { flightNumber: 'ZZ100', dateIso: '2027-06-11', newDepartMin: 100, newArriveMin: null, newGate: '', cancelled: false },
    ]);
    await expect(extractVerifiedDisruption(garbled, junk)).resolves.toBeNull();
    const items = await repo.listTripItems(TRIP.id);
    expect(items[0]!.startMin).toBe(635);
  });

  it('with the model unavailable, extraction is null (today\'s behavior)', async () => {
    const unavailable = new FakeModel('unavailable', [DELAY_CANDIDATE]);
    await expect(extractVerifiedDisruption(DELAY_MESSAGE, unavailable)).resolves.toBeNull();
    const downloadable = new FakeModel('downloadable', [DELAY_CANDIDATE]);
    await expect(extractVerifiedDisruption(DELAY_MESSAGE, downloadable)).resolves.toBeNull();
    const failing = new FakeModel('available', [DELAY_CANDIDATE], true);
    await expect(extractVerifiedDisruption(DELAY_MESSAGE, failing)).resolves.toBeNull();
    const disabled = await extractVerifiedDisruption(DELAY_MESSAGE, null);
    expect(disabled).toBeNull();
  });
});
