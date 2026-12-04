import { describe, expect, it } from 'vitest';
import { sanitizeTripForShare } from '../src/core/share';
import {
  buildFamilyEdition,
  buildSafetyBuddyEdition,
  buildPrintEssentials,
  buildShareItinerary,
  sharePresetSelection,
} from '../src/core/editions';
import { LOCAL_ONLY } from '../src/services/supabase-store';
import type { Day, Item, Trip } from '../src/core/types';

// The handbook round added ticketNumber, paidWith, a cost range, and local
// guide notes. None may reach a share link or an edition, and guide notes
// must never sync. All values fictional.

const TRIP: Trip = {
  id: 't1', title: 'Fictional trip', startDate: '2027-06-01', endDate: '2027-06-02',
  destinations: ['Springfield'], createdBy: 'x', createdAtISO: '2027-01-01T00:00:00.000Z',
};
const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-06-01', title: 'Day one', note: '' };
const ITEM: Item = {
  id: 'i1', tripId: 't1', dayId: 'd1', kind: 'booking', title: 'Flight to Springfield', notes: '',
  startMin: 600, endMin: 720, durationMin: null, leaveByBufferMin: null, conditions: null,
  booking: { subtype: 'flight', provider: 'Test Air', reference: 'TESTREF', address: '', cutoffs: [], ticketNumber: '999-1234567890', paidWith: 'Card ending 4242' },
  branchId: null, branchOptionId: null, status: 'planned', sortOrder: 1,
  costAmount: 8, costMaxAmount: 12, costCurrency: 'EUR', createdBy: 'x', visibility: 'shared',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};
const VALUES = ['999-1234567890', 'Card ending 4242'];
const KEYS = ['"ticketNumber"', '"paidWith"', '"costMaxAmount"'];

describe('handbook fields stay private', () => {
  it('share sanitizer and every edition omit them', () => {
    const input = { trip: TRIP, days: [DAY], items: [ITEM], checks: [], emergencyContacts: [] };
    const payloads = [
      JSON.stringify(sanitizeTripForShare(TRIP, [DAY], [ITEM])),
      JSON.stringify(buildFamilyEdition(input)),
      JSON.stringify(buildSafetyBuddyEdition(input)),
      JSON.stringify(buildPrintEssentials(input)),
      JSON.stringify(buildShareItinerary(input, sharePresetSelection('everything'))),
    ];
    for (const p of payloads) {
      for (const v of VALUES) expect(p).not.toContain(v);
      for (const k of KEYS) expect(p).not.toContain(k);
    }
  });
  it('guide notes never sync', () => {
    expect(LOCAL_ONLY.has('guideNotes')).toBe(true);
  });
});
