import { describe, expect, it } from 'vitest';
import type { Trip } from '../src/core/types';
import {
  markOnboardingSeen,
  ONBOARDING_KEY,
  shouldShowOnboarding,
} from '../src/ui/onboarding';
import { isQaFixtureTrip, visibleTripsForHome } from '../src/ui/trip-visibility';

// Pass 3 slice 14, findings 5 and 14. All sample data fictional.
//
// Finding 5: shouldShowOnboarding caught storage refusal and JSON
// corruption in one catch and returned false ("seen") for both. A
// corrupt record therefore hid the first run walkthrough forever,
// with no recovery path. Corruption now shows the walkthrough (and
// finishing it rewrites the record); refusal still reads as seen,
// per the module's documented design.
//
// Finding 14: the QA title gate matched the standalone word
// "fixture" anywhere in a title, silently hiding a traveler's own
// trips with ordinary titles ("Light fixture tour") from Home. The
// word is now gated only in scaffold positions, while every
// scaffold title the gate previously caught stays caught.

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('onboarding storage corruption (pass 3 slice 14)', () => {
  it('shows the walkthrough when the stored record does not parse', () => {
    const storage = new MemoryStorage();
    storage.setItem(ONBOARDING_KEY, 'not json{{{');
    expect(shouldShowOnboarding(storage)).toBe(true);
  });

  it('shows the walkthrough when the stored record parses to a non record', () => {
    const storage = new MemoryStorage();
    storage.setItem(ONBOARDING_KEY, 'null');
    expect(shouldShowOnboarding(storage)).toBe(true);
    storage.setItem(ONBOARDING_KEY, '5');
    expect(shouldShowOnboarding(storage)).toBe(true);
  });

  it('recovers: marking seen after corruption restores the seen state', () => {
    const storage = new MemoryStorage();
    storage.setItem(ONBOARDING_KEY, 'not json{{{');
    expect(shouldShowOnboarding(storage)).toBe(true);
    markOnboardingSeen(storage);
    expect(shouldShowOnboarding(storage)).toBe(false);
  });

  it('a device that refuses storage still reads as seen', () => {
    const refusing = {
      getItem(): string | null {
        throw new Error('storage refused');
      },
      setItem(): void {
        throw new Error('storage refused');
      },
    };
    expect(shouldShowOnboarding(refusing)).toBe(false);
    expect(shouldShowOnboarding(null)).toBe(false);
  });

  it('a stored record for another version still shows', () => {
    const storage = new MemoryStorage();
    storage.setItem(ONBOARDING_KEY, JSON.stringify({ version: 99 }));
    expect(shouldShowOnboarding(storage)).toBe(true);
  });
});

function trip(id: string, title: string): Trip {
  return {
    id,
    title,
    startDate: '2027-05-14',
    endDate: '2027-05-18',
    destinations: ['Lisbon'],
    createdBy: 'tester',
    createdAtISO: '2026-11-30T00:00:00Z',
  };
}

describe('fixture word in ordinary trip titles (pass 3 slice 14)', () => {
  it('keeps traveler trips whose titles use "fixture" in ordinary English', () => {
    expect(isQaFixtureTrip(trip('trip-a', 'Light fixture tour'))).toBe(false);
    expect(isQaFixtureTrip(trip('trip-b', 'Kitchen fixture shopping trip'))).toBe(false);
    expect(isQaFixtureTrip(trip('trip-c', 'Hunting for fixtures in the old town'))).toBe(false);
  });

  it('keeps them in the home list, in order', () => {
    const trips = [
      trip('trip-1', 'Empty proof trip'),
      trip('trip-a', 'Light fixture tour'),
      trip('trip-b', 'Kitchen fixture shopping trip'),
      trip('trip-4', 'QA sandbox'),
    ];
    expect(visibleTripsForHome(trips).map((t) => t.id)).toEqual(['trip-a', 'trip-b']);
  });

  it('still hides scaffold titles that use the word as a marker', () => {
    expect(isQaFixtureTrip(trip('trip-22', 'Fixture reset run'))).toBe(true);
    expect(isQaFixtureTrip(trip('trip-23', 'Spring fixture seed'))).toBe(true);
    expect(isQaFixtureTrip(trip('trip-24', 'The test fixture'))).toBe(true);
    expect(isQaFixtureTrip(trip('trip-25', 'fixture data load'))).toBe(true);
  });
});
