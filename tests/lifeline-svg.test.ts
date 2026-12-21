import { describe, it, expect } from 'vitest';
import { renderLifelineSvg } from '../src/core/lifeline-svg';
import { buildLifeline, LIFELINE_WIDTH, LIFELINE_HEIGHT } from '../src/core/lifeline';
import type { Day, Item, Trip } from '../src/core/types';

const trip: Trip = {
  id: 'trip1',
  title: 'Lisbon weekend',
  startDate: '2027-05-14',
  endDate: '2027-05-17',
  destinations: ['Lisbon'],
  createdBy: 'test',
  createdAtISO: '2027-01-01T00:00:00Z',
};

const day: Day = {
  id: 'day1',
  tripId: 'trip1',
  date: '2027-05-14',
  title: 'Arrival and Alfama',
  note: '',
};

const items: Item[] = [
  {
    id: 'item1',
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'booking',
    title: 'Flight ZZ 204 to Lisbon',
    notes: '',
    startMin: 520,
    endMin: 725,
    durationMin: 205,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'flight',
      provider: 'Sample Air',
      reference: '',
      address: '',
      cutoffs: [],
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'test',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
  } as Item,
  {
    id: 'item2',
    tripId: 'trip1',
    dayId: 'day1',
    kind: 'anchor',
    title: 'Check in at Sample Guesthouse',
    notes: '',
    startMin: 900,
    endMin: null,
    durationMin: 30,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 20,
    costAmount: null,
    costCurrency: null,
    createdBy: 'test',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
  } as Item,
];

function buildTestLifeline() {
  return buildLifeline({ trip, day, days: [day], items });
}

describe('lifeline-svg', () => {
  it('1. valid SVG: output starts with <svg and contains xmlns', () => {
    const lifeline = buildTestLifeline();
    const svg = renderLifelineSvg(lifeline, { width: 1080, height: 1920 });
    expect(svg).toMatch(/^<svg/);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it('2. trip content: the SVG contains the day title', () => {
    const lifeline = buildTestLifeline();
    const svg = renderLifelineSvg(lifeline, { width: 1080, height: 1920 });
    expect(svg).toContain('Arrival and Alfama');
  });

  it('3. stop sequence: the SVG contains each stop title', () => {
    const lifeline = buildTestLifeline();
    const svg = renderLifelineSvg(lifeline, { width: 1080, height: 1920 });
    expect(svg).toContain('Flight ZZ 204 to Lisbon');
    expect(svg).toContain('Check in at Sample Guesthouse');
  });

  it('4. emergency block: when present, the SVG contains emergency numbers', () => {
    // The essentials content for Lisbon/Portugal should provide
    // emergency numbers. If the fixture's country is not in the
    // essentials data, this test verifies the SVG still renders
    // without them (the design says "a piece that does not exist
    // is omitted rather than invented").
    const lifeline = buildTestLifeline();
    const svg = renderLifelineSvg(lifeline, { width: 1080, height: 1920 });
    if (lifeline.emergency) {
      for (const n of lifeline.emergency.numbers) {
        expect(svg).toContain(n.number);
      }
    }
    // Always a valid SVG regardless
    expect(svg).toContain('</svg>');
  });

  it('5. dimensions: the SVG width and height match the requested dimensions × dpr', () => {
    const lifeline = buildTestLifeline();
    const svg = renderLifelineSvg(lifeline, { width: 1080, height: 1920, dpr: 2 });
    expect(svg).toContain('width="2160"');
    expect(svg).toContain('height="3840"');
    // The viewBox stays at the canonical Lifeline dimensions
    expect(svg).toContain('viewBox="0 0 ' + LIFELINE_WIDTH + ' ' + LIFELINE_HEIGHT + '"');
  });

  it('default dpr is 1, matching the wallpaper bridge', () => {
    const lifeline = buildTestLifeline();
    const svg = renderLifelineSvg(lifeline, { width: 540, height: 960 });
    expect(svg).toContain('width="540"');
    expect(svg).toContain('height="960"');
    const two = renderLifelineSvg(lifeline, { width: 540, height: 960, dpr: 2 });
    expect(two).toContain('width="1080"');
  });
});
