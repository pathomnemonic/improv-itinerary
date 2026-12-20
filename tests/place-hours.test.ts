import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { coversWholeDay, PLACE_HOURS_ATTRIBUTION, placeHoursLabel } from '../src/core/place-hours';
import { PLACE_CANDIDATES, type PlaceCandidate } from '../src/data/places';
import { PLACE_HOURS } from '../src/data/place-hours';
import { mount as mountExpansion } from '../src/ui/expansion';
import { buildPlaceViewData, mount as mountPlaceView } from '../src/ui/place-view';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Place hours (owner ruling, Nov 30, 2026): additive only. Where a
// catalog place carries OpenStreetMap hours, today's line appears
// naturally; where it does not, every surface is exactly as it was
// before the feature existed. All candidates built here are
// fictional; the catalog integrity block reads the real enriched
// catalog, which is the point of it.

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function candidate(overrides: Partial<PlaceCandidate> = {}): PlaceCandidate {
  return {
    id: 'fic-test-place',
    city: 'Fictional City',
    country: 'Germany',
    name: 'Fictional Museum',
    gloss: 'A fictional gloss.',
    estimatedDurationMin: 60,
    idealTimeOfDay: 'any',
    popularity: 3,
    tags: ['history'],
    indoor: true,
    lat: 52.5,
    lng: 13.4,
    ...overrides,
  };
}

// Wednesday Dec 2, 2026, 11:00 local: a plain midweek morning.
const WED_11 = new Date(2026, 11, 2, 11, 0);
const WED_ISO = '2026-12-02';

describe('placeHoursLabel evaluation', () => {
  it('regular week: open mid morning, with the closing time', () => {
    const label = placeHoursLabel(
      candidate({ openingHours: 'Mo-Fr 09:00-17:00' }),
      WED_ISO,
      WED_11,
    );
    expect(label).toBe('9:00 AM – 5:00 PM · Open now, closes 5:00 PM');
  });

  it('regular week: closed before opening, with the opening time', () => {
    const label = placeHoursLabel(
      candidate({ openingHours: 'Mo-Fr 09:00-17:00' }),
      WED_ISO,
      new Date(2026, 11, 2, 7, 30),
    );
    expect(label).toBe('9:00 AM – 5:00 PM · Closed, opens 9:00 AM');
  });

  it('overnight span: open late, closing after midnight', () => {
    const label = placeHoursLabel(
      candidate({ openingHours: 'Mo-Su 18:00-01:00' }),
      '2026-11-30',
      new Date(2026, 10, 30, 23, 0),
    );
    expect(label).toContain('Open now, closes 1:00 AM');
  });

  it('closed day: a Monday for a Tuesday to Sunday place', () => {
    const label = placeHoursLabel(
      candidate({ openingHours: 'Tu-Su 10:00-17:30' }),
      '2026-11-30',
      new Date(2026, 10, 30, 11, 0),
    );
    expect(label).toBe('Closed today');
  });

  it('the literal closed tag evaluates cleanly and stays closed today', () => {
    const label = placeHoursLabel(candidate({ openingHours: 'closed' }), WED_ISO, WED_11);
    expect(label).toBe('Closed today');
  });

  it('a value the parser flags as partly unusable, closed on its usable part: nothing', () => {
    // The trailing separator leaves a fragment with nothing useful
    // in it, which the parser warns about. Part of this value could
    // not be evaluated, so the empty Saturday does not prove a
    // closed day: nothing renders, per the design rule.
    const label = placeHoursLabel(
      candidate({ openingHours: 'Mo-Fr 09:00-17:00;' }),
      '2026-12-05',
      new Date(2026, 11, 5, 11, 0),
    );
    expect(label).toBeNull();
  });

  it('the same flagged value on a day it covers still renders its spans', () => {
    const label = placeHoursLabel(
      candidate({ openingHours: 'Mo-Fr 09:00-17:00;' }),
      WED_ISO,
      WED_11,
    );
    expect(label).toBe('9:00 AM – 5:00 PM · Open now, closes 5:00 PM');
  });

  it('seasonal syntax: the winter span of a two season value', () => {
    const label = placeHoursLabel(
      candidate({
        openingHours: 'Oct-Apr: Tu-Su 10:00-17:30; May-Sep: Tu-Su 10:00-18:30',
        country: 'Portugal',
      }),
      '2026-12-01',
      new Date(2026, 11, 1, 11, 0),
    );
    expect(label).toBe('10:00 AM – 5:30 PM · Open now, closes 5:30 PM');
  });

  it('holiday syntax: PH off closes the place on the holiday itself', () => {
    const christmas = placeHoursLabel(
      candidate({ openingHours: 'Mo-Su 09:00-17:00; PH off' }),
      '2026-12-25',
      new Date(2026, 11, 25, 11, 0),
    );
    expect(christmas).toBe('Closed today');
    const christmasEve = placeHoursLabel(
      candidate({ openingHours: 'Mo-Su 09:00-17:00; PH off' }),
      '2026-12-24',
      new Date(2026, 11, 24, 11, 0),
    );
    expect(christmasEve).toBe('9:00 AM – 5:00 PM · Open now, closes 5:00 PM');
  });

  it('missing PH dataset: the Bangkok National Museum renders its weekly hours', () => {
    // The real catalog candidate: Thailand has no PH dataset in
    // the bundled parser, so its 'We-Su 09:00-16:00; PH off' value
    // used to fail evaluation outright and render nothing on any
    // day. The weekly span now renders, with no holiday claim.
    const museum = PLACE_CANDIDATES.find((c) => c.id === 'bkk-national-museum');
    expect(museum).toBeDefined();
    expect(placeHoursLabel(museum!, WED_ISO, WED_11)).toBe(
      '9:00 AM – 4:00 PM · Open now, closes 4:00 PM',
    );
    // A Monday, outside the Wednesday to Sunday span, is a clean
    // closed day under the weekly rules alone.
    expect(placeHoursLabel(museum!, '2026-12-07', new Date(2026, 11, 7, 11, 0))).toBe(
      'Closed today',
    );
  });

  it('missing PH dataset: the Ben Youssef Madrasa renders its daily hours', () => {
    // The real catalog candidate: Morocco has no PH dataset
    // either, and its value's second rule ('PH closed ...') is a
    // holiday only rule. It is dropped, not broadened, and the
    // plain daily span renders.
    const madrasa = PLACE_CANDIDATES.find((c) => c.id === 'mar-ben-youssef-madrasa');
    expect(madrasa).toBeDefined();
    expect(placeHoursLabel(madrasa!, WED_ISO, WED_11)).toBe(
      '9:00 AM – 6:00 PM · Open now, closes 6:00 PM',
    );
  });

  it('missing PH dataset: a PH token beside ordinary days keeps the ordinary days', () => {
    const label = placeHoursLabel(
      candidate({ country: 'Thailand', openingHours: 'Mo-Su,PH 10:00-17:00' }),
      WED_ISO,
      WED_11,
    );
    expect(label).toBe('10:00 AM – 5:00 PM · Open now, closes 5:00 PM');
  });

  it('missing PH dataset: a value of holiday rules alone still renders nothing', () => {
    expect(
      placeHoursLabel(candidate({ country: 'Thailand', openingHours: 'PH off' }), WED_ISO, WED_11),
    ).toBeNull();
  });

  it('missing PH dataset: a genuinely malformed value still renders nothing', () => {
    // The PH retry never rescues a value whose remaining rules do
    // not parse: neutralising PH leaves the broken rule in place,
    // the retry fails too, and the result is null as before.
    expect(
      placeHoursLabel(
        candidate({
          country: 'Thailand',
          openingHours: 'We-Su 09:00-16:00; PH off; when the moon is full',
        }),
        WED_ISO,
        WED_11,
      ),
    ).toBeNull();
  });

  it('covered country: PH rules keep their full effect and never reach the retry', () => {
    // The Netherlands has a PH dataset, so the mixed selector
    // evaluates as written, PH included.
    const label = placeHoursLabel(
      candidate({ country: 'Netherlands', openingHours: 'Mo-Su,PH 09:00-22:00' }),
      WED_ISO,
      WED_11,
    );
    expect(label).toBe('9:00 AM – 10:00 PM · Open now, closes 10:00 PM');
  });

  it('around the clock: 24/7 reads as open 24 hours', () => {
    const label = placeHoursLabel(candidate({ openingHours: '24/7' }), WED_ISO, WED_11);
    expect(label).toBe('Open 24 hours');
  });

  it('around the clock in two commented pieces: open 24 hours', () => {
    // The parser returns continuous all day hours as two adjacent
    // intervals when each piece carries its own comment. No single
    // piece covers the day; merged, they do.
    const label = placeHoursLabel(
      candidate({
        openingHours: '00:00-12:00 open "Morning entry", 12:00-24:00 open "Afternoon entry"',
      }),
      WED_ISO,
      WED_11,
    );
    expect(label).toBe('Open 24 hours');
  });

  it('no hours on the candidate: nothing', () => {
    expect(placeHoursLabel(candidate(), WED_ISO, WED_11)).toBeNull();
  });

  it('a future day: that weekday\'s spans, no open-now claim', () => {
    // WED_ISO is a Wednesday; 2026-12-06 is a Sunday, 2026-12-03 is Thursday.
    const c = candidate({ openingHours: 'Mo-Sa 09:00-17:00' });
    expect(placeHoursLabel(c, '2026-12-03', WED_11)).toBe('9:00 AM – 5:00 PM');
    expect(placeHoursLabel(c, '2026-12-06', WED_11)).toBe('Closed this day');
    expect(placeHoursLabel(candidate({ openingHours: '24/7' }), '2026-12-03', WED_11)).toBe(
      'Open 24 hours',
    );
  });

  it('a past day or a malformed date: nothing', () => {
    const c = candidate({ openingHours: 'Mo-Su 09:00-17:00' });
    expect(placeHoursLabel(c, '2026-11-01', WED_11)).toBeNull();
    expect(placeHoursLabel(c, 'tomorrow', WED_11)).toBeNull();
  });

  it('an unevaluatable value: nothing, never the raw tag text', () => {
    expect(
      placeHoursLabel(candidate({ openingHours: 'when the moon is full' }), WED_ISO, WED_11),
    ).toBeNull();
  });
});

describe('catalog enrichment integrity', () => {
  it('every place with hours has its OSM source recorded beside them', () => {
    const withHours = PLACE_CANDIDATES.filter((c) => c.openingHours !== undefined);
    expect(withHours.length).toBeGreaterThan(0);
    for (const c of withHours) {
      expect(c.osmRef).toMatch(/^(node|way|relation)\/\d+$/);
      const record = PLACE_HOURS[c.id];
      expect(record).toBeDefined();
      expect(record.openingHours).toBe(c.openingHours);
      expect(record.osm).toBe(c.osmRef);
    }
  });

  it('every hours record belongs to a real candidate, and fields come in pairs', () => {
    const ids = new Set(PLACE_CANDIDATES.map((c) => c.id));
    for (const id of Object.keys(PLACE_HOURS)) expect(ids.has(id)).toBe(true);
    for (const c of PLACE_CANDIDATES) {
      expect(c.openingHours === undefined).toBe(c.osmRef === undefined);
    }
  });
});

describe('place view hours rendering', () => {
  it('present case: the Hours row and the attribution render', () => {
    installDom();
    const container = new FakeElement('div');
    const data = buildPlaceViewData({
      name: 'Fictional Museum',
      address: '1 Invented Road',
      candidate: candidate({ openingHours: 'Mo-Su 09:00-17:00' }),
      dateIso: WED_ISO,
      now: WED_11,
    });
    expect(data.hours).toBe('9:00 AM – 5:00 PM · Open now, closes 5:00 PM');
    const handle = mountPlaceView(container as unknown as HTMLElement, { data });
    const dts = findAll(container, 'dt').map((d) => d.textContent);
    const dds = findAll(container, 'dd').map((d) => d.textContent);
    expect(dts).toContain('Hours');
    expect(dds).toContain('9:00 AM – 5:00 PM · Open now, closes 5:00 PM');
    const note = findAll(container, 'p').find((p) => p.className === 'place-view__hours-note');
    expect(note?.textContent).toBe(PLACE_HOURS_ATTRIBUTION);
    handle.destroy();
  });

  it('absent case: no Hours row, no note, no placeholder text anywhere', () => {
    installDom();
    const container = new FakeElement('div');
    const data = buildPlaceViewData({
      name: 'Fictional Museum',
      address: '1 Invented Road',
      candidate: candidate(),
      dateIso: WED_ISO,
      now: WED_11,
    });
    expect(data.hours).toBeNull();
    const handle = mountPlaceView(container as unknown as HTMLElement, { data });
    const dts = findAll(container, 'dt').map((d) => d.textContent);
    expect(dts).not.toContain('Hours');
    expect(
      findAll(container, 'p').some((p) => p.className === 'place-view__hours-note'),
    ).toBe(false);
    const text = container.textContent;
    expect(text.toLowerCase()).not.toContain('hours');
    expect(text.toLowerCase()).not.toContain('unavailable');
    // The whole rendered text is exactly the pre hours feature
    // content: title, gloss, popularity with its note, address.
    expect(text).toBe(
      'Fictional Museum' +
        'A fictional gloss.' +
        'Popularity' +
        '3 of 5' +
        'Address' +
        '1 Invented Road' +
        'Catalog popularity signal, not a rating.',
    );
    handle.destroy();
  });
});

describe('expansion hours rendering', () => {
  let seq = 0;
  function makeItem(overrides: Partial<Item> = {}): Item {
    seq += 1;
    return {
      id: 'item_' + seq,
      tripId: 'trip_1',
      dayId: 'day_1',
      kind: 'anchor',
      title: 'Fictional Museum',
      notes: '',
      startMin: 600,
      endMin: 660,
      durationMin: 60,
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
      createdAtISO: '2026-12-01T00:00:00Z',
      ...overrides,
    };
  }

  it('present case: an Hours row beside the address, with attribution', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem();
    const handle = mountExpansion(container as unknown as HTMLElement, {
      item,
      address: '1 Invented Road',
      placeHours: '9:00 AM – 5:00 PM · Open now, closes 5:00 PM',
    });
    const dts = findAll(container, 'dt').map((d) => d.textContent);
    const dds = findAll(container, 'dd').map((d) => d.textContent);
    const hoursIndex = dts.indexOf('Hours');
    expect(hoursIndex).toBeGreaterThanOrEqual(0);
    expect(dds[hoursIndex]).toBe('9:00 AM – 5:00 PM · Open now, closes 5:00 PM');
    const note = findAll(container, 'p').find((p) => p.className === 'expansion__hours-note');
    expect(note?.textContent).toBe(PLACE_HOURS_ATTRIBUTION);
    handle.destroy();
  });

  it('absent case: rendering without placeHours is byte identical to null', () => {
    installDom();
    const item = makeItem();
    const a = new FakeElement('div');
    const handleA = mountExpansion(a as unknown as HTMLElement, { item });
    const b = new FakeElement('div');
    const handleB = mountExpansion(b as unknown as HTMLElement, { item, placeHours: null });
    expect(b.textContent).toBe(a.textContent);
    expect(findAll(b, 'dt').map((d) => d.textContent)).not.toContain('Hours');
    expect(findAll(b, 'p').some((p) => p.className === 'expansion__hours-note')).toBe(false);
    handleA.destroy();
    handleB.destroy();
  });
});

describe('coversWholeDay interval order (pass 3, slice 09)', () => {
  const dayStart = new Date(2025, 5, 2, 0, 0);
  const dayEnd = new Date(2025, 5, 3, 0, 0);
  const iv = (h1: number, h2: number): [Date, Date, boolean, string | undefined] => [
    new Date(2025, 5, 2, h1, 0),
    new Date(2025, 5, 2 + (h2 === 24 ? 1 : 0), h2 === 24 ? 0 : h2, 0),
    false,
    undefined,
  ];

  it('covers the day when adjacent intervals arrive out of start order', () => {
    // The second half listed first: a merge that trusts arrival
    // order loses the first half and reports no coverage.
    expect(coversWholeDay([iv(12, 24), iv(0, 12)], dayStart, dayEnd)).toBe(true);
  });

  it('still reports no coverage when a real gap exists, in any order', () => {
    expect(coversWholeDay([iv(13, 24), iv(0, 12)], dayStart, dayEnd)).toBe(false);
    expect(coversWholeDay([iv(0, 12), iv(13, 24)], dayStart, dayEnd)).toBe(false);
  });
});
