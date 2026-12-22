import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  KIND_COLORS,
  JOURNEY_STRINGS,
  KIND_TEXT_COLORS,
  announcementFor,
  contrastRatio,
  fillTargetFor,
  gaitFor,
  journeyTreatmentFor,
  layoutTrack,
  leaveByTargetFor,
  mount as mountJourney,
  nowPlacementFor,
  placePhotoFor,
  progressFor,
  timeTextFor,
  transferModeFor,
  transferModeWordFor,
} from '../src/ui/journey';
import type { BookingSubtype, Branch, Day, Item, ItemKind } from '../src/core/types';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import { DEMO_COPY } from '../src/ui/empty-demos';

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

function isDescendant(el: FakeElement, ancestor: FakeElement): boolean {
  let cur: FakeElement | null = el.parent;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'anchor',
    title: 'Item ' + seq,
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
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-11-28T00:00:00Z',
    ...patch,
  };
}

describe('progressFor', () => {
  it('is future with fraction 0 before the stop starts', () => {
    const stop = item({ startMin: 600, endMin: 660 });
    expect(progressFor(stop, 540)).toEqual({ state: 'future', fraction: 0 });
  });

  it('is now with fraction 0 exactly at the start', () => {
    const stop = item({ startMin: 600, endMin: 660 });
    expect(progressFor(stop, 600)).toEqual({ state: 'now', fraction: 0 });
  });

  it('fills in proportion to elapsed time mid stop', () => {
    const stop = item({ startMin: 600, endMin: 660 });
    expect(progressFor(stop, 630)).toEqual({ state: 'now', fraction: 0.5 });
    expect(progressFor(stop, 615).fraction).toBeCloseTo(0.25);
  });

  it('is past with fraction 1 at and after the end', () => {
    const stop = item({ startMin: 600, endMin: 660 });
    expect(progressFor(stop, 660)).toEqual({ state: 'past', fraction: 1 });
    expect(progressFor(stop, 720)).toEqual({ state: 'past', fraction: 1 });
  });

  it('fills toward the leave by time when the stop has no end time', () => {
    const stop = item({ startMin: 600, endMin: null });
    expect(progressFor(stop, 540, 720)).toEqual({ state: 'future', fraction: 0 });
    expect(progressFor(stop, 660, 720)).toEqual({ state: 'now', fraction: 0.5 });
    expect(progressFor(stop, 720, 720)).toEqual({ state: 'past', fraction: 1 });
  });

  it('falls back to the duration when there is no end or leave by', () => {
    const stop = item({ startMin: 600, endMin: null, durationMin: 60 });
    expect(progressFor(stop, 630)).toEqual({ state: 'now', fraction: 0.5 });
  });

  it('reports a started stop with no end, leave by, or duration as now with fraction 0', () => {
    // Its length is unknown, so no fill is claimed however long it runs.
    const stop = item({ startMin: 600, endMin: null });
    expect(progressFor(stop, 600)).toEqual({ state: 'now', fraction: 0 });
    expect(progressFor(stop, 630)).toEqual({ state: 'now', fraction: 0 });
    expect(progressFor(stop, 1200)).toEqual({ state: 'now', fraction: 0 });
  });

  it('is full for a done stop whatever the clock says', () => {
    const stop = item({ startMin: 600, endMin: 660, status: 'done' });
    expect(progressFor(stop, 630)).toEqual({ state: 'past', fraction: 1 });
    expect(progressFor(stop, 540)).toEqual({ state: 'past', fraction: 1 });
  });

  it('is future with fraction 0 for an untimed stop', () => {
    const stop = item({ kind: 'bench', startMin: null, durationMin: 90 });
    expect(progressFor(stop, 630)).toEqual({ state: 'future', fraction: 0 });
  });
});

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for a color against itself', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrastRatio('#7c5cff', '#7c5cff')).toBeCloseTo(1);
  });

  it('confirms the bright kind colors fail as small text on white', () => {
    // The audit's numbers, pinned so the text variants below stay necessary.
    expect(contrastRatio(KIND_COLORS.anchor, '#ffffff')).toBeLessThan(4.5);
    expect(contrastRatio(KIND_COLORS.bench, '#ffffff')).toBeLessThan(4.5);
    expect(contrastRatio(KIND_COLORS.booking, '#ffffff')).toBeLessThan(4.5);
  });

  it('gives every kind a text variant passing 4.5 to 1 on white, both ways', () => {
    const kinds: ItemKind[] = ['booking', 'anchor', 'bench'];
    for (const kind of kinds) {
      // Kind label: dark variant text on the light card.
      expect(contrastRatio(KIND_TEXT_COLORS[kind], '#ffffff')).toBeGreaterThanOrEqual(4.5);
      // Time pill: white text on the dark variant background.
      expect(contrastRatio('#ffffff', KIND_TEXT_COLORS[kind])).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('timeTextFor', () => {
  it('says the range, the start, the duration, or no set time', () => {
    expect(timeTextFor(item({ startMin: 540, endMin: 600 }))).toBe('9:00 AM to 10:00 AM');
    expect(timeTextFor(item({ startMin: 540, endMin: null }))).toBe('9:00 AM');
    expect(timeTextFor(item({ startMin: null, durationMin: 90 }))).toBe('1 hour 30 minutes');
    expect(timeTextFor(item({ startMin: null, durationMin: null }))).toBe('No set time');
  });
});

describe('announcementFor', () => {
  it('announces title, time, state, and kind in that order', () => {
    const stop = item({ title: 'Wat Pho', startMin: 540, endMin: 600 });
    expect(announcementFor(stop, { state: 'future', fraction: 0 }, null)).toBe(
      'Wat Pho. 9:00 AM to 10:00 AM. Upcoming. Fixed.',
    );
  });

  it('says Done only for the traveler marked stop, Scheduled time ended for elapsed', () => {
    const done = item({ title: 'A', startMin: 540, endMin: 600, status: 'done' });
    expect(announcementFor(done, { state: 'past', fraction: 1 }, null)).toContain('. Done.');
    const elapsed = item({ title: 'B', startMin: 540, endMin: 600 });
    const text = announcementFor(elapsed, { state: 'past', fraction: 1 }, null);
    expect(text).toContain('. Scheduled time ended.');
    expect(text).not.toContain('Done');
  });

  it('says the remaining time for a stop in progress', () => {
    // Iteration 6: the remainder is anchored to the planned end it
    // counts against, never the bare "per the plan" phrasing.
    const stop = item({ title: 'C', startMin: 540, endMin: 600 });
    expect(
      announcementFor(stop, { state: 'now', fraction: 0.5 }, { targetMin: 600, min: 20 }),
    ).toContain('Planned until 10:00 AM · about 20 minutes left');
    expect(announcementFor(stop, { state: 'now', fraction: 0 }, null)).toContain(
      'In progress, per the plan',
    );
  });

  it('names an untimed stop as having no set time', () => {
    const stop = item({ kind: 'bench', title: 'D', startMin: null, durationMin: null });
    expect(announcementFor(stop, { state: 'future', fraction: 0 }, null)).toBe(
      'D. No set time. No set time. Idea.',
    );
  });
});

describe('leaveByTargetFor', () => {
  it('uses the immediate next timed stop leave by when one is recorded', () => {
    const a = item({ startMin: 600 });
    const b = item({ startMin: 700 });
    const map = { [a.id]: 650, [b.id]: 690 };
    expect(leaveByTargetFor([a, b], 0, map)).toBe(690);
  });

  it('does not borrow a later stop leave by when the immediate next has none', () => {
    const a = item({ startMin: 600 });
    const b = item({ startMin: 700 });
    const c = item({ startMin: 800 });
    const map = { [a.id]: 650, [c.id]: 790 };
    expect(leaveByTargetFor([a, b, c], 0, map)).toBe(650);
  });

  it('falls back to the stop own leave by when there is no next timed stop', () => {
    const a = item({ startMin: 600 });
    const b = item({ startMin: 700 });
    const map = { [b.id]: 690 };
    expect(leaveByTargetFor([a, b], 1, map)).toBe(690);
  });

  it('returns undefined when neither the next timed stop nor the stop itself has one', () => {
    const a = item({ startMin: 600 });
    const b = item({ startMin: 700 });
    const c = item({ startMin: 800 });
    const map = { [c.id]: 790 };
    expect(leaveByTargetFor([a, b, c], 0, map)).toBeUndefined();
    expect(leaveByTargetFor([a, b], 0, undefined)).toBeUndefined();
  });

  it('skips untimed stops when finding the next timed stop', () => {
    const a = item({ startMin: 600 });
    const bench = item({ kind: 'bench', startMin: null });
    const b = item({ startMin: 700 });
    const map = { [b.id]: 690 };
    expect(leaveByTargetFor([a, bench, b], 0, map)).toBe(690);
  });
});

describe('fillTargetFor (panel 19)', () => {
  it('rejects a leave by at or before the start and falls back to duration', () => {
    const s = item({ startMin: 600, endMin: null, durationMin: 90 });
    expect(fillTargetFor(s, 570)).toBe(690);
    expect(fillTargetFor(s, 600)).toBe(690);
    expect(progressFor(s, 630, 570)).toEqual({ state: 'now', fraction: 30 / 90 });
  });

  it('still honors a leave by after the start, and an end time above all', () => {
    const s = item({ startMin: 600, endMin: null, durationMin: 90 });
    expect(fillTargetFor(s, 660)).toBe(660);
    expect(progressFor(s, 630, 660)).toEqual({ state: 'now', fraction: 0.5 });
    expect(fillTargetFor(item({ startMin: 600, endMin: 700 }), 660)).toBe(700);
  });

  it('keeps a zero length anchor at its start', () => {
    expect(fillTargetFor(item({ startMin: 600, endMin: 600 }))).toBe(600);
    expect(progressFor(item({ startMin: 600, endMin: 600 }), 600)).toEqual({
      state: 'past',
      fraction: 1,
    });
  });

  it('is null when nothing measures the stop length', () => {
    expect(fillTargetFor(item({ startMin: 600, endMin: null }))).toBeNull();
    expect(fillTargetFor(item({ startMin: null }))).toBeNull();
  });
});

describe('hero gradient contrast (panel 19)', () => {
  it('passes 4.5 to 1 for white text at every stop of the darkened gradient', () => {
    for (const stop of ['#c2410c', '#be123c', '#6d28d9']) {
      expect(contrastRatio('#ffffff', stop)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('journey mount semantics (panel 19)', () => {
  const day: Day = { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' };

  it('keeps the title a heading when the stop is selectable, with a name for empty titles', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const stop = item({ title: '', startMin: 600, endMin: 660 });
    mountJourney(container as unknown as HTMLElement, { day, items: [stop], nowMin: 500, onSelect: () => {} });
    const buttons = findAll(container, 'button').filter((b) => !String(b.className).includes('row-more'));
    expect(buttons.length).toBe(1);
    expect(buttons[0].textContent).toBe('Untitled stop');
    expect(buttons[0].parent?.tagName).toBe('H3');
    const cards = findAll(container, 'article');
    expect(cards[0].getAttribute('aria-label')).toContain('Untitled stop');
  });
});

describe('journey branch grouping (launch frame 2)', () => {
  function mountDay2(selectedOptionId: string | null) {
    installFakeDocument();
    const fixture = buildSampleLisbonPorto();
    const day = fixture.days[1];
    const items = fixture.items.filter((i) => i.dayId === day.id);
    const branches: Branch[] = fixture.branches.map((b) => ({
      ...b,
      selectedOptionId,
    }));
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day,
      items,
      branches,
      destinations: fixture.trip.destinations,
      nowMin: 500,
    });
    return container;
  }

  it('draws the branch as one grouped choice, not two sequential stops', () => {
    const container = mountDay2(null);
    const groups = findByClass(container, 'journey__branch');
    expect(groups.length).toBe(1);
    const group = groups[0];
    expect(group.textContent).toContain('Belém afternoon, by weather');
    expect(group.textContent).toContain('Pick one on the day');
    // Both options are cards inside the group, labeled with their
    // option names, so neither reads as an ordinary sequential stop.
    const cards = findAll(container, 'article');
    const riverside = cards.find((c) => c.textContent.includes('Riverside walk'));
    const maat = cards.find((c) => c.textContent.includes('MAAT museum'));
    expect(riverside).toBeDefined();
    expect(maat).toBeDefined();
    expect(isDescendant(riverside!, group)).toBe(true);
    expect(isDescendant(maat!, group)).toBe(true);
    expect(riverside!.textContent).toContain('Riverside walk (if dry)');
    expect(maat!.textContent).toContain('MAAT museum (if wet)');
    // An ordinary stop stays outside the group.
    const jeronimos = cards.find((c) => c.textContent.includes('Jerónimos Monastery'));
    expect(jeronimos).toBeDefined();
    expect(isDescendant(jeronimos!, group)).toBe(false);
  });

  it('draws the selected option as the path stop and the other as its alternative', () => {
    const container = mountDay2('museum');
    const group = findByClass(container, 'journey__branch')[0];
    expect(group.textContent).toContain('Going with: MAAT museum (if wet)');
    const cards = findAll(container, 'article');
    const riverside = cards.find((c) => c.textContent.includes('Riverside walk'))!;
    const maat = cards.find((c) => c.textContent.includes('MAAT museum'))!;
    expect(maat.className).toContain('journey__stop--branch-selected');
    expect(maat.textContent).toContain('Your pick');
    expect(riverside.className).toContain('journey__stop--branch-alternative');
    expect(riverside.textContent).toContain('Alternative');
  });

  // Updated deliberately (Nov 28, 2026): the big photo hero is out of
  // the settled design. The same facts it carried (the place, the
  // ledger photo, the span of the day as drawn, the credit) are now
  // asserted where the time scaled view carries them: the slim day
  // header, the per stop photo bands, and the credit line.
  it('slim header names the place and the span of the day as drawn; the ledger photo rides the stop cards', () => {
    const container = mountDay2(null);
    expect(findByClass(container, 'journey__hero-photo').length).toBe(0);
    expect(findByClass(container, 'journey__hero').length).toBe(0);
    const headMain = findByClass(container, 'journey__dayhead-main');
    expect(headMain.length).toBe(1);
    // Line 1 of the new header carries the day title when the day
    // has one (this day: Belém and the riverside), not the place.
    expect(headMain[0].textContent).toContain('Belém and the riverside');
    // The day's first stop is the 9:00 AM bench stop: the span starts
    // there, not at the 10:30 AM anchor (launch frame 2).
    const headSpan = findByClass(container, 'journey__dayhead-span');
    expect(headSpan[0].textContent).toBe('9:00 AM to 10:30 PM · Lisbon time');
    const bands = findByClass(container, 'journey__photo-img');
    expect(bands.length).toBeGreaterThan(0);
    // Updated deliberately (Nov 29, 2026, parity round 2): cards no
    // longer all carry the day city's photo. The first band is the
    // first stop's own place photo (Feira da Ladra), and the credit
    // line names every photographer whose photo the day shows.
    expect(bands[0].src).toContain('Feira_da_Ladra');
    const credits = findByClass(container, 'journey__credit');
    expect(credits[0].textContent).toContain('JnpoJuwan');
    expect(credits[0].textContent).toContain('Jorge Franganillo');
  });

  it('gives each stop its own place photo, and the fork options two different ones', () => {
    const container = mountDay2(null);
    const cards = findAll(container, 'article');
    const bandOf = (title: string): string => {
      const card = cards.find((c) => c.textContent.includes(title))!;
      const img = findByClass(card, 'journey__photo-img')[0];
      return img ? img.src : '';
    };
    expect(bandOf('Feira da Ladra')).toContain('Feira_da_Ladra');
    expect(bandOf('Jerónimos Monastery')).toContain('Mosteiro_dos_Jer');
    const riverside = bandOf('Riverside walk');
    const maat = bandOf('MAAT museum');
    expect(riverside).toContain('Torre_de_Bel');
    expect(maat).toContain('Museum_of_Art');
    expect(riverside).not.toBe(maat);
    const credits = findByClass(container, 'journey__credit');
    expect(credits[0].textContent).toContain('Pedro Ribeiro Simões');
    expect(credits[0].textContent).toContain('Norbert Nagel');
    expect(credits[0].textContent).toContain('Jakub Hałun');
  });

  it('renders the fork with its two option cards and a drawn ribbon split', () => {
    installFakeDocument();
    const fixture = buildSampleLisbonPorto();
    const day = fixture.days[1];
    const items = fixture.items.filter((i) => i.dayId === day.id);
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day,
      items,
      branches: fixture.branches,
      destinations: fixture.trip.destinations,
      nowMin: 500,
      onSelect: () => {},
    });
    const forks = findByClass(container, 'journey__fork');
    expect(forks.length).toBe(1);
    // No inline height: time-scaled via --span-min and CSS.
    expect(forks[0].style.height ?? '').toBe('');
    // The fork now has a drawn SVG with paths for the ribbon split (D7 fix).
    // The fake DOM sets class via setAttribute, so read it back the same way.
    const svgs = findAll(forks[0], 'svg').filter(
      (el) => el.getAttribute('class') === 'journey__fork-svg',
    );
    expect(svgs.length).toBe(1);
    // Two paths: one per option.
    const paths = findAll(svgs[0], 'path');
    expect(paths.length).toBe(2);
    const cards = findAll(forks[0], 'article');
    expect(cards.length).toBe(2);
    for (const card of cards) {
      expect(card.className).toContain('journey__stop--compact');
      const select = findByClass(card, 'journey__stop-select')[0];
      expect(select.style.webkitLineClamp ?? '').toBe('');
    }
  });

  it('renders the day note inside the fork kick area when the day has a fork', () => {
    installFakeDocument();
    const fixture = buildSampleLisbonPorto();
    const day = { ...fixture.days[1], note: 'Rain decides the afternoon.' };
    const items = fixture.items.filter((i) => i.dayId === day.id);
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day,
      items,
      branches: fixture.branches,
      destinations: fixture.trip.destinations,
      nowMin: 500,
    });
    const notes = findByClass(container, 'journey__branch-note');
    expect(notes.length).toBe(1);
    expect(notes[0].textContent).toBe('Rain decides the afternoon.');
    const kick = findByClass(container, 'journey__fork-kick')[0];
    expect(isDescendant(notes[0], kick)).toBe(true);
    expect(findByClass(container, 'journey__day-note').length).toBe(0);
  });
});

describe('photo credit closes the day view (sequence model)', () => {
  function trailingForkItems(): { items: Item[]; branch: Branch } {
    const branch: Branch = {
      id: 'b1',
      tripId: 't',
      dayId: 'd',
      label: 'Evening choice',
      scope: 'evening',
      options: [
        { id: 'o1', label: 'Tower' },
        { id: 'o2', label: 'Market' },
      ],
      selectedOptionId: null,
      createdBy: 'tester',
    };
    const items = [
      item({ title: 'Jerónimos Monastery', startMin: 660, endMin: 750, sortOrder: 1 }),
      item({
        title: 'Belém Tower',
        startMin: 1020,
        endMin: 1140,
        branchId: 'b1',
        branchOptionId: 'o1',
        sortOrder: 2,
      }),
      item({
        title: 'Time Out Market',
        startMin: 1020,
        endMin: 1140,
        branchId: 'b1',
        branchOptionId: 'o2',
        sortOrder: 3,
      }),
    ];
    return { items, branch };
  }

  it('renders the credit disclosure after the No set time section, closed, with its summary first', () => {
    installFakeDocument();
    const day: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: '', note: '' };
    const { items, branch } = trailingForkItems();
    const bench = item({ kind: 'bench', title: 'São Jorge Castle', startMin: null, sortOrder: 9 });
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day,
      items: [...items, bench],
      branches: [branch],
      destinations: ['Lisbon'],
      nowMin: 500,
    });
    const credits = findByClass(container, 'journey__credit');
    expect(credits).toHaveLength(1);
    // Iteration 8: one quiet disclosure everywhere. The pooled
    // paragraph is gone; a closed details element carries a summary
    // (info mark plus the words Photo credits) and one list line per
    // photo, so the full attribution is one tap away, never a wall
    // of muted text on the day.
    expect(credits[0].tagName).toBe('DETAILS');
    expect((credits[0] as unknown as { open?: boolean }).open).toBeFalsy();
    const summary = credits[0].children[0];
    expect(summary.className).toContain('journey__credit-summary');
    expect(summary.textContent).toContain('Photo credits');
    const mark = findByClass(credits[0], 'journey__credit-mark');
    expect(mark).toHaveLength(1);
    expect(mark[0].textContent).toBe('ⓘ');
    expect(mark[0].getAttribute('aria-hidden')).toBe('true');
    const list = findByClass(credits[0], 'journey__credit-list');
    expect(list).toHaveLength(1);
    expect(list[0].children.length).toBeGreaterThan(0);
    expect(list[0].textContent).toContain('Jorge Franganillo');
    // The credit is the last element of the render: after the track
    // and after the No set time section.
    const section = container.children[0];
    expect(section.children[section.children.length - 1]).toBe(credits[0]);
    const anytimeHead = findByClass(container, 'journey__anytime-head')[0];
    expect(section.children.indexOf(credits[0])).toBeGreaterThan(
      section.children.indexOf(anytimeHead),
    );
    const track = findByClass(container, 'journey__track')[0];
    expect(section.children.indexOf(credits[0])).toBeGreaterThan(
      section.children.indexOf(track),
    );
  });

  it('renders the credit at the end on a plain day too, after the track', () => {
    installFakeDocument();
    const day: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: '', note: '' };
    const items = [
      item({ title: 'Jerónimos Monastery', startMin: 660, endMin: 750, sortOrder: 1 }),
    ];
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day,
      items,
      branches: [],
      destinations: ['Lisbon'],
      nowMin: 500,
    });
    const credits = findByClass(container, 'journey__credit');
    expect(credits).toHaveLength(1);
    const section = container.children[0];
    expect(section.children[section.children.length - 1]).toBe(credits[0]);
    expect(findByClass(container, 'journey__track')[0].style.height ?? '').toBe('');
  });
});

describe('placePhotoFor', () => {
  it('matches the sample day stops to their own place photos', () => {
    const fixture = buildSampleLisbonPorto();
    const day2 = fixture.items.filter((i) => i.dayId === fixture.days[1].id);
    const byTitle = (title: string) => day2.find((i) => i.title === title)!;
    expect(placePhotoFor(byTitle('Feira da Ladra flea market'))?.place).toBe('Feira da Ladra');
    // After the tram needle fix, 'Tram or train to Belém' no longer
    // matches the Belém tram entry (whose needles are now the place
    // specific 'belém tram' and 'belem tram'), so it correctly
    // returns null: a generic tram leg is not the Belém tram.
    expect(placePhotoFor(byTitle('Tram or train to Belém'))).toBeNull();
    expect(placePhotoFor(byTitle('Jerónimos Monastery'))?.place).toBe('Jerónimos Monastery');
    expect(
      placePhotoFor(byTitle('Riverside walk to Belém Tower and the Padrão dos Descobrimentos'))
        ?.place,
    ).toBe('Belém Tower');
    expect(placePhotoFor(byTitle('MAAT museum'))?.place).toBe('MAAT');
  });

  it('matches the Belém tram photo only for place specific titles', () => {
    // A title naming the Belém tram specifically still matches.
    expect(placePhotoFor(item({ title: 'Belém tram ride' }))?.place).toBe('Belém tram');
    expect(placePhotoFor(item({ title: 'Belem tram to the tower' }))?.place).toBe('Belém tram');
    // A tram in another city no longer inherits the Lisbon photo.
    expect(placePhotoFor(item({ title: 'Tram to Beyoğlu' }))).toBeNull();
    expect(placePhotoFor(item({ title: 'Tram 28 in Lisbon' }))).toBeNull();
  });

  it('returns null for a stop the place ledger does not cover', () => {
    const stop = item({ title: 'Fado dinner in Alfama' });
    expect(placePhotoFor(stop)).toBeNull();
  });
});

describe('untimed cards and place photos', () => {
  // Thin input fix (Nov 29, 2026): the Anytime cards rendered with
  // photo: null unconditionally, so a benched Belém Tower showed a
  // motif while PLACE_PHOTO_LEDGER held its photo. An untimed card
  // whose place has a ledger photo carries the band now; a place
  // without one keeps the motif, and the photo is credited on the
  // day even when the day has no timed track for the credit to close.
  it('bands the ledger photo on an untimed card, keeps the motif where the ledger has none', () => {
    installFakeDocument();
    const day: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: '', note: '' };
    const items = [
      item({ kind: 'bench', title: 'Belém Tower', startMin: null }),
      item({ kind: 'bench', title: 'São Jorge Castle', startMin: null }),
    ];
    const container = new FakeElement('div');
    mountJourney(container as unknown as HTMLElement, {
      day,
      items,
      branches: [],
      destinations: ['Lisbon'],
      nowMin: 560,
    });
    const cards = findAll(container, 'article');
    const belem = cards.find((c) => c.textContent.includes('Belém Tower'))!;
    const castle = cards.find((c) => c.textContent.includes('São Jorge Castle'))!;
    const belemImg = findByClass(belem, 'journey__photo-img');
    expect(belemImg).toHaveLength(1);
    expect(belemImg[0].src).toContain('Torre_de_Bel');
    expect(findByClass(belem, 'journey__motif')).toHaveLength(0);
    expect(findByClass(castle, 'journey__photo-img')).toHaveLength(0);
    expect(findByClass(castle, 'journey__motif')).toHaveLength(1);
    const credits = findByClass(container, 'journey__credit');
    expect(credits).toHaveLength(1);
    expect(credits[0].textContent).toContain('Norbert Nagel');
  });
});

describe('sequence track layout', () => {
  const day = { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' } as Day;

  it('returns segments in time order with correct types and spans, and no pixel geometry', () => {
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 840, endMin: 870 });
    const layout = layoutTrack({ stops: [a, b] });
    expect(layout.segments.map((s) => s.type)).toEqual(['stop', 'gap', 'stop']);
    expect(layout.segments.map((s) => [s.startMin, s.endMin])).toEqual([
      [540, 600],
      [600, 840],
      [840, 870],
    ]);
    expect(layout.startMin).toBe(540);
    expect(layout.endMin).toBe(870);
    for (const seg of layout.segments) {
      expect(seg).not.toHaveProperty('heightPx');
      expect(seg).not.toHaveProperty('topPx');
    }
    expect(layout).not.toHaveProperty('totalPx');
    expect(layout).not.toHaveProperty('drawingBottomPx');
    expect(day).toBeDefined();
  });

  it('keeps protected spans as their own segment, never a gap', () => {
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 840, endMin: 870 });
    const layout = layoutTrack({
      stops: [a, b],
      protectedSpans: [{ startMin: 660, endMin: 780, label: 'Nap block' }],
    });
    const kinds = layout.segments.map((s) => s.type);
    expect(kinds).toEqual(['stop', 'gap', 'protected', 'gap', 'stop']);
    const prot = layout.segments[2];
    expect(prot.type === 'protected' && prot.label).toBe('Nap block');
  });

  it('renders rows in DOM order matching the sequence, with no inline heights', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'Alpha stop', startMin: 540, endMin: 600 });
    const b = item({ title: 'Beta stop', startMin: 840, endMin: 870 });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [a, b],
      nowMin: 500,
    });
    const track = findByClass(container, 'journey__track')[0];
    expect(track.style.height ?? '').toBe('');
    const segs = findByClass(container, 'journey__seg');
    // The before day now marker leads, then stop, gap, stop in order.
    expect(segs.map((el) => el.className)).toEqual([
      'journey__seg journey__seg--now',
      'journey__seg journey__seg--stop',
      'journey__seg journey__seg--gap',
      'journey__seg journey__seg--stop',
    ]);
    for (const li of segs) expect(li.style.height ?? '').toBe('');
    expect(segs[1].textContent).toContain('Alpha stop');
    expect(segs[3].textContent).toContain('Beta stop');
    // Stop rows open with their node span, kind named, past marked.
    const nodes = findByClass(segs[1], 'journey__node');
    expect(nodes.length).toBe(1);
    expect(nodes[0].className).toContain('journey__node--anchor');
    expect(segs[1].children[0]).toBe(nodes[0]);
  });

  it('stamps a stop the traveler marked done', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const done = item({ title: 'Done stop', startMin: 540, endMin: 600, status: 'done' });
    const later = item({ title: 'Later', startMin: 660, endMin: 720 });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [done, later],
      nowMin: 500,
    });
    const stamps = findByClass(container, 'journey__stamp');
    expect(stamps.length).toBe(1);
    expect(stamps[0].textContent).toContain('DONE');
    expect(stamps[0].textContent).toContain('MAR 13');
    const nodes = findByClass(container, 'journey__node');
    expect(nodes[0].className).toContain('journey__node--past');
  });

  it('forms thought clouds only in real open gaps, one idea never repeated', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 630, endMin: 660 });
    const c = item({ title: 'C', startMin: 960, endMin: 1020 });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [a, b, c],
      nowMin: 500,
      gapIdeas: [{ title: 'Pastel de nata stop', durationMin: 30 }],
    });
    const clouds = findByClass(container, 'journey__cloud-text');
    expect(clouds.length).toBe(1);
    expect(clouds[0].textContent).toBe('Pastel de nata stop · 30 minutes');
  });

  it('renders clouds in a flow wrapper with no inline top and no hidden budgeting', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 660, endMin: 720 });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [a, b],
      nowMin: 500,
      gapIdeas: [{ title: 'Pastel de nata stop', durationMin: 30 }],
      onIdeas: () => {},
    });
    const wrappers = findByClass(container, 'journey__clouds');
    expect(wrappers.length).toBe(1);
    const clouds = findByClass(wrappers[0], 'journey__cloud');
    expect(clouds.length).toBe(1);
    expect(clouds[0].style.top ?? '').toBe('');
    expect(clouds[0].style.display ?? '').toBe('');
  });

  it('deals at most three clouds per gap, all in the flow wrapper', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 900, endMin: 960 });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [a, b],
      nowMin: 500,
      onIdeas: () => {},
      gapIdeas: [
        { title: 'Pastel de nata stop', durationMin: 30 },
        { title: 'LX Factory', durationMin: 90 },
        { title: 'Sao Jorge Castle', durationMin: 120 },
        { title: 'Extra idea', durationMin: 15 },
      ],
    });
    const wrappers = findByClass(container, 'journey__clouds');
    expect(wrappers.length).toBe(1);
    const clouds = findByClass(wrappers[0], 'journey__cloud');
    expect(clouds.length).toBe(3);
    for (const cloud of clouds) {
      expect(cloud.style.top ?? '').toBe('');
      expect(cloud.style.display ?? '').toBe('');
    }
  });

  it('speaks the catalog short name on the cloud, never the full title', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 630, endMin: 660 });
    const c = item({ title: 'C', startMin: 960, endMin: 1020 });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [a, b, c],
      nowMin: 500,
      gapIdeas: [
        {
          title: 'Miradouro da Senhora do Monte',
          cloudTitle: 'Senhora do Monte',
          durationMin: 45,
        },
      ],
    });
    const clouds = findByClass(container, 'journey__cloud-text');
    expect(clouds.length).toBe(1);
    expect(clouds[0].textContent).toBe('Senhora do Monte · 45 minutes');
  });

  it('derives gait from the plan: rest in a long gap, jog inside 15, brisk inside 45, amble otherwise, idle inside a stop', () => {
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 840, endMin: 870 });
    const stops = [a, b];
    const layout = layoutTrack({ stops });
    const progressesAt = (nowMin: number) =>
      stops.map((s2) => progressFor(s2, nowMin));
    expect(gaitFor(560, stops, progressesAt(560), layout)).toBe('idle');
    expect(gaitFor(700, stops, progressesAt(700), layout)).toBe('rest');
    expect(gaitFor(830, stops, progressesAt(830), layout)).toBe('jog');
    expect(gaitFor(810, stops, progressesAt(810), layout)).toBe('brisk');
    expect(gaitFor(400, stops, progressesAt(400), layout)).toBe('amble');
  });

  it('does not stand idle in a gap behind an open ended transit stop', () => {
    const tram = item({ title: 'Tram', startMin: 630, endMin: null, durationMin: null });
    const next = item({ title: 'Next', startMin: 810, endMin: 900 });
    const stops = [tram, next];
    const layout = layoutTrack({ stops });
    const progresses = stops.map((s2) => progressFor(s2, 790));
    expect(progresses[0].state).toBe('now');
    expect(gaitFor(790, stops, progresses, layout)).toBe('brisk');
  });

  it('idles to the leave by minute in a stop measured by the next stop\u2019s leave by', () => {
    // The current stop has no end and no duration of its own; the
    // only measure of its span is the leave by recorded for the next
    // stop (630). Progress fills toward 630, and the gait must idle
    // on that same resolved span, not on the drawn fallback of
    // start plus 30 (570).
    const current = item({ title: 'Museum', startMin: 540, endMin: null, durationMin: null });
    const next = item({ title: 'Train', startMin: 660, endMin: 720 });
    const stops = [current, next];
    const leaveByByItemId = { [next.id]: 630 };
    const layout = layoutTrack({ stops, leaveByByItemId });
    const progressesAt = (nowMin: number) =>
      stops.map((s2, i) => progressFor(s2, nowMin, leaveByTargetFor(stops, i, leaveByByItemId)));
    expect(progressesAt(600)[0].state).toBe('now');
    expect(gaitFor(600, stops, progressesAt(600), layout, leaveByByItemId)).toBe('idle');
    expect(gaitFor(629, stops, progressesAt(629), layout, leaveByByItemId)).toBe('idle');
    // Without the leave by map the same minute is past the drawn
    // span, so the walker is not idle: the map is what extends it.
    expect(gaitFor(600, stops, progressesAt(600), layout)).not.toBe('idle');
  });
  // Mixed branches (code pass round 2, slice 1, claim 14): a branch
  // holding both timed stops and an untimed daypart pick is ONE
  // choice. The layout seats it as one fork carrying every member;
  // it never splits into a track fork plus a separate loose unit.
  const mixedBranch: Branch = {
    id: 'bm',
    tripId: 't',
    dayId: 'd',
    label: 'Afternoon choice',
    scope: 'block',
    options: [
      { id: 'om1', label: 'Museum' },
      { id: 'om2', label: 'Market' },
      { id: 'om3', label: 'Riverside' },
    ],
    selectedOptionId: null,
    createdBy: 'tester',
  };

  it('seats a branch of two timed members and one untimed pick as one fork with every member', () => {
    const a = item({
      title: 'Timed museum',
      startMin: 840,
      endMin: 960,
      branchId: 'bm',
      branchOptionId: 'om1',
    });
    const b = item({
      title: 'Timed market',
      startMin: 840,
      endMin: 1020,
      branchId: 'bm',
      branchOptionId: 'om2',
    });
    const pick = item({
      kind: 'bench',
      title: 'Riverside pick',
      daypart: 'afternoon',
      durationMin: 90,
      branchId: 'bm',
      branchOptionId: 'om3',
    });
    const layout = layoutTrack({ stops: [a, b, pick], branches: [mixedBranch] });
    const forks = layout.segments.filter((s) => s.type === 'fork');
    expect(forks).toHaveLength(1);
    const fork = forks[0];
    expect(fork.type === 'fork' && fork.memberIndexes.slice().sort()).toEqual([0, 1, 2]);
    // The fork's span comes from its timed members alone.
    expect([fork.startMin, fork.endMin]).toEqual([840, 1020]);
    // The untimed member is not seated a second time as a loose band.
    expect(layout.segments.some((s) => s.type === 'loose')).toBe(false);
    expect(layout.segments.some((s) => s.type === 'stop')).toBe(false);
  });

  it('forms a fork from one timed member and one untimed pick on one branch', () => {
    const a = item({
      title: 'Timed museum',
      startMin: 840,
      endMin: 960,
      branchId: 'bm',
      branchOptionId: 'om1',
    });
    const pick = item({
      kind: 'bench',
      title: 'Riverside pick',
      daypart: 'afternoon',
      durationMin: 90,
      branchId: 'bm',
      branchOptionId: 'om3',
    });
    const layout = layoutTrack({ stops: [a, pick], branches: [mixedBranch] });
    const forks = layout.segments.filter((s) => s.type === 'fork');
    expect(forks).toHaveLength(1);
    const fork = forks[0];
    expect(fork.type === 'fork' && fork.memberIndexes.slice().sort()).toEqual([0, 1]);
    expect([fork.startMin, fork.endMin]).toEqual([840, 960]);
    // The lone timed member does not also stand as its own stop.
    expect(layout.segments.some((s) => s.type === 'stop')).toBe(false);
    expect(layout.segments.some((s) => s.type === 'loose')).toBe(false);
  });

  it('still seats an unrelated loose pick beside a mixed branch fork', () => {
    const a = item({
      title: 'Timed museum',
      startMin: 840,
      endMin: 960,
      branchId: 'bm',
      branchOptionId: 'om1',
    });
    const pick = item({
      kind: 'bench',
      title: 'Riverside pick',
      daypart: 'afternoon',
      durationMin: 90,
      branchId: 'bm',
      branchOptionId: 'om3',
    });
    const solo = item({ kind: 'bench', title: 'Morning stroll', daypart: 'morning', durationMin: 60 });
    const layout = layoutTrack({ stops: [a, pick, solo], branches: [mixedBranch] });
    expect(layout.segments.filter((s) => s.type === 'fork')).toHaveLength(1);
    const loose = layout.segments.filter((s) => s.type === 'loose');
    expect(loose).toHaveLength(1);
    expect(loose[0].type === 'loose' && loose[0].stopIndex).toBe(2);
  });

  it('renders a mixed branch as one fork with a card per member, the pick nowhere else', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({
      title: 'Timed museum',
      startMin: 840,
      endMin: 960,
      branchId: 'bm',
      branchOptionId: 'om1',
    });
    const b = item({
      title: 'Timed market',
      startMin: 840,
      endMin: 1020,
      branchId: 'bm',
      branchOptionId: 'om2',
    });
    const pick = item({
      kind: 'bench',
      title: 'Riverside pick',
      daypart: 'afternoon',
      durationMin: 90,
      branchId: 'bm',
      branchOptionId: 'om3',
    });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [a, b, pick],
      branches: [mixedBranch],
      nowMin: 500,
    });
    const forks = findByClass(container, 'journey__fork');
    expect(forks).toHaveLength(1);
    expect(findAll(forks[0], 'article')).toHaveLength(3);
    // The untimed member shows once, inside the fork: no loose band
    // on the track and no copy in the No set time section.
    const mentions = (container.textContent.match(/Riverside pick/g) ?? []).length;
    expect(mentions).toBe(1);
    expect(findByClass(container, 'journey__anytime').length).toBe(0);
  });
});

describe('journey now marker (sequence model)', () => {
  const baseDay: Day = { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' };

  it('before the day, the first marker row reads the starts at line and carries no time tag', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const stop = item({ title: 'Market', startMin: 540, endMin: 600 });
    mountJourney(container as unknown as HTMLElement, { day: baseDay, items: [stop], nowMin: 480 });
    const segs = findByClass(container, 'journey__seg');
    expect(segs[0].className).toContain('journey__seg--now');
    const lines = findByClass(segs[0], 'journey__now-line');
    expect(lines.length).toBe(1);
    expect(lines[0].textContent).toBe('Day starts at 9:00 AM');
    expect(findByClass(container, 'journey__walker-tag').length).toBe(0);
    const walkers = findByClass(segs[0], 'journey__walker');
    expect(walkers.length).toBe(1);
    expect(walkers[0].className).toContain('journey__walker--amble');
    expect(segs[0].children[0]).toBe(walkers[0]);
  });

  it('after the day, the last marker row reads the finished line and no real clock label appears', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const stop = item({ title: 'Market', startMin: 540, endMin: 600 });
    // 5:06 PM, well past the day's end at 10:00 AM.
    mountJourney(container as unknown as HTMLElement, { day: baseDay, items: [stop], nowMin: 1026 });
    const segs = findByClass(container, 'journey__seg');
    const last = segs[segs.length - 1];
    expect(last.className).toContain('journey__seg--now');
    expect(findByClass(last, 'journey__now-line')[0].textContent).toBe(
      'No more scheduled plans today',
    );
    expect(findByClass(last, 'journey__walker')[0].className).toContain('journey__walker--rest');
    expect(container.textContent).not.toContain('5:06 PM');
    expect(findByClass(container, 'journey__walker-tag').length).toBe(0);
  });

  it('inside the day, the marker stands inside the current stop at the elapsed fraction of its span', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    // A stop with no ledger photo anywhere: its card is not compact,
    // so the in card walker note stays, as on a non compact card today.
    const stop = item({ title: 'Morning errand run', startMin: 540, endMin: 600 });
    mountJourney(container as unknown as HTMLElement, {
      day: { ...baseDay, title: '' },
      items: [stop],
      nowMin: 560,
    });
    const notes = findByClass(container, 'journey__walker-note');
    expect(notes.length).toBe(1);
    expect(notes[0].textContent).toBe('You are here, per the plan');
    expect(findAll(notes[0], 'svg').length).toBe(0);
    // 9:20 AM inside a 9:00 to 10:00 AM stop: the marker is no
    // longer a row of its own pinned ahead of the stop (the set J
    // defect). It stands inside the stop's row, a third of the way
    // through the stop's span, and the top level sequence gains no
    // row for it.
    const list = findByClass(container, 'journey__segments')[0];
    expect(list.children.map((el) => el.className)).toEqual([
      'journey__seg journey__seg--stop',
    ]);
    const stopLi = list.children[0];
    const marker = findByClass(container, 'journey__seg--now')[0];
    expect(marker.className).toContain('journey__seg--now-inspan');
    expect(isDescendant(marker, stopLi)).toBe(true);
    expect(marker.style.top).toBe('33.3%');
    const walkers = findByClass(marker, 'journey__walker');
    expect(walkers.length).toBe(1);
    expect(walkers[0].className).toContain('journey__walker--idle');
    expect(marker.children[0]).toBe(walkers[0]);
    const tags = findByClass(marker, 'journey__walker-tag');
    expect(tags.length).toBe(1);
    expect(tags[0].textContent).toBe('Now · 9:20 AM · per the plan');
    const card = findAll(container, 'article')[0];
    expect(isDescendant(walkers[0], card)).toBe(false);
  });

  it('inside a gap, the marker stands inside the gap row at the elapsed fraction of the gap', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 840, endMin: 870 });
    mountJourney(container as unknown as HTMLElement, { day: baseDay, items: [a, b], nowMin: 700 });
    const gapLi = findByClass(container, 'journey__seg--gap')[0];
    const markers = findByClass(gapLi, 'journey__seg--now');
    expect(markers.length).toBe(1);
    expect(isDescendant(markers[0], gapLi)).toBe(true);
    // 11:40 AM inside the 10:00 AM to 2:00 PM gap: 100 of its 240
    // minutes have elapsed, so the marker stands at 41.7 percent of
    // the gap's span, not at its head.
    expect(markers[0].className).toContain('journey__seg--now-inspan');
    expect(markers[0].style.top).toBe('41.7%');
    expect(findByClass(markers[0], 'journey__walker-tag')[0].textContent).toBe(
      'Now · 11:40 AM · per the plan',
    );
    // The top level sequence stays stop, gap, stop: the marker adds no row there.
    const list = findByClass(container, 'journey__segments')[0];
    expect(list.children.map((el) => el.className)).toEqual([
      'journey__seg journey__seg--stop',
      'journey__seg journey__seg--gap',
      'journey__seg journey__seg--stop',
    ]);
  });

  it('renders no marker at all when nothing is timed', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const idea = item({ kind: 'bench', title: 'Idea', startMin: null });
    mountJourney(container as unknown as HTMLElement, { day: baseDay, items: [idea], nowMin: 560 });
    expect(findByClass(container, 'journey__seg--now').length).toBe(0);
    expect(findByClass(container, 'journey__walker').length).toBe(0);
  });
});

describe('short cards guarantee their title (sequence model)', () => {
  const day: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: 'Lisbon', note: '' };

  it('renders the tram as a transfer row: full title, its mode, its time, no photo band', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const tram = item({ title: 'Tram or train to Belém', startMin: 630, endMin: null });
    const next = item({ title: 'Jerónimos Monastery', startMin: 660, endMin: 750 });
    mountJourney(container as unknown as HTMLElement, {
      day,
      items: [tram, next],
      nowMin: 500,
      onSelect: () => {},
    });
    const cards = findAll(container, 'article');
    const tramCard = cards.find((c) => c.textContent.includes('Tram or train'))!;
    // The leg between places is a connector now (iteration 9,
    // leg C made it a compact row; iteration 10, leg B seats it
    // on the rail itself): no card furniture, and no node in its
    // segment, because its mode mark stands on the line instead.
    expect(tramCard.className).toContain('journey__stop--transfer');
    expect(tramCard.className).toContain('journey__connector');
    expect(tramCard.className).not.toContain('journey__stop--slim');
    expect(findByClass(tramCard, 'journey__photo-band').length).toBe(0);
    expect(findByClass(tramCard, 'journey__stop-notes').length).toBe(0);
    const segs = findByClass(container, 'journey__seg');
    const tramSeg = segs.find((el) => el.textContent.includes('Tram or train'))!;
    expect(findByClass(tramSeg, 'journey__node').length).toBe(0);
    const monasterySeg = segs.find((el) => el.textContent.includes('Jerónimos'))!;
    expect(findByClass(monasterySeg, 'journey__node').length).toBe(1);
    const mode = findByClass(tramCard, 'journey__transfer-mode')[0];
    expect(mode.textContent).toBe('Tram');
    const select = findByClass(tramCard, 'journey__stop-select')[0];
    expect(select.textContent).toBe('Tram or train to Belém');
    expect(select.style.webkitLineClamp ?? '').toBe('');
    const title = findByClass(tramCard, 'journey__stop-title')[0];
    expect(title.style.webkitLineClamp ?? '').toBe('');
    const pill = findByClass(tramCard, 'journey__pill')[0];
    expect(pill.textContent).toBe('10:30 AM');
    // The announcement lands on the mode, not the plan standing.
    expect(tramCard.getAttribute('aria-label')).toBe(
      'Tram or train to Belém. 10:30 AM. Upcoming. Tram.',
    );
    // The monastery across the gap keeps the destination treatment.
    const monastery = cards.find((c) => c.textContent.includes('Jerónimos'))!;
    expect(monastery.className).not.toContain('journey__stop--transfer');
  });

  it('a finished transfer row says its ended state visibly and carries its notes line (round 2, claim 12)', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const leg = item({
      title: 'Métro to the hotel',
      startMin: 540,
      endMin: 570,
      notes: 'Board at the  far end.\nLine 1 is unconfirmed.',
    });
    const later = item({
      title: 'Tram to dinner',
      startMin: 700,
      endMin: 730,
      notes: '   ',
    });
    const hotel = item({ title: 'Hotel', startMin: 600, endMin: 660 });
    mountJourney(container as unknown as HTMLElement, {
      day,
      items: [leg, hotel, later],
      nowMin: 620,
      onSelect: () => {},
    });
    const cards = findAll(container, 'article');
    const row = cards.find((c) => c.textContent.includes('Métro to the hotel'))!;
    expect(row.className).toContain('journey__stop--transfer');
    // The ended state is visible words on the row, not aria alone.
    const ended = findByClass(row, 'journey__ended');
    expect(ended.length).toBe(1);
    expect(ended[0].textContent).toBe('Scheduled time ended');
    // The notes ride as one flattened line, as the plain list shows.
    const notes = findByClass(row, 'journey__stop-notes');
    expect(notes.length).toBe(1);
    expect(notes[0].textContent).toBe('Board at the far end. Line 1 is unconfirmed.');
    // Notes that flatten to nothing render no line at all.
    const laterRow = cards.find((c) => c.textContent.includes('Tram to dinner'))!;
    expect(findByClass(laterRow, 'journey__stop-notes').length).toBe(0);
    expect(findByClass(laterRow, 'journey__ended').length).toBe(0);
  });

  it('decides slim by drawn span: a 30 minute stop is slim, a 60 minute stop is not', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const short = item({ title: 'Short stop', startMin: 540, endMin: 570 });
    const long = item({ title: 'Long stop', startMin: 600, endMin: 660 });
    mountJourney(container as unknown as HTMLElement, { day, items: [short, long], nowMin: 500 });
    const cards = findAll(container, 'article');
    expect(cards.find((c) => c.textContent.includes('Short stop'))!.className).toContain(
      'journey__stop--slim',
    );
    expect(cards.find((c) => c.textContent.includes('Long stop'))!.className).not.toContain(
      'journey__stop--slim',
    );
  });

  it('a title too long for a slim row still carries its full text and no clamp', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const longTitle =
      'Fictional grand circular tram tour of every hill and viewpoint in the old town';
    const stop = item({ title: longTitle, startMin: 630, endMin: null });
    mountJourney(container as unknown as HTMLElement, { day, items: [stop], nowMin: 500 });
    const card = findAll(container, 'article')[0];
    const title = findByClass(card, 'journey__stop-title')[0];
    expect(title.textContent).toBe(longTitle);
    expect(title.style.webkitLineClamp ?? '').toBe('');
    expect(card.getAttribute('aria-label')).toContain(longTitle);
  });

  it('does not clamp the title of a full size card', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const stop = item({ title: 'A long morning at the fictional market', startMin: 540, endMin: 660 });
    mountJourney(container as unknown as HTMLElement, { day, items: [stop], nowMin: 500 });
    const card = findAll(container, 'article')[0];
    expect(card.className).not.toContain('journey__stop--slim');
    const title = findByClass(card, 'journey__stop-title')[0];
    expect(title.style.webkitLineClamp ?? '').toBe('');
  });
});

describe('iteration 6 polish: remaining line, rail pill, card tightening', () => {
  const day: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: 'Lisbon', note: '' };

  it('the in progress card says the planned end and the minutes left against it', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const stop = item({ title: 'Feira da Ladra flea market', startMin: 540, endMin: 600 });
    mountJourney(container as unknown as HTMLElement, { day, items: [stop], nowMin: 560 });
    const remaining = findByClass(container, 'journey__remaining')[0];
    expect(remaining.textContent).toBe('Planned until 10:00 AM · about 40 minutes left');
    const card = findAll(container, 'article')[0];
    expect(card.getAttribute('aria-label')).toContain(
      'Planned until 10:00 AM · about 40 minutes left',
    );
    expect(container.textContent).not.toContain('min left, per the plan');
  });

  it('the now marker carries Now and its real time as its accessible name', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const stop = item({ title: 'Market', startMin: 540, endMin: 600 });
    mountJourney(container as unknown as HTMLElement, { day, items: [stop], nowMin: 560 });
    const marker = findByClass(container, 'journey__seg--now')[0];
    expect(marker.getAttribute('aria-label')).toBe('Now, 9:20 AM');
  });
});

describe('iteration 6 polish CSS: pill on the rail, tightened cards, mascot air', () => {
  const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
  const ruleLastFor = (selector: string): string => {
    const start = css.lastIndexOf(selector + ' {');
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('centers the free time pill on the rail line', () => {
    // The rail's center sits 29px left of the gap box's left edge
    // (rail at left 30px, 2px wide; segments padded 60px left).
    // Iteration 16 (set Q finding 8): the shift back is floored
    // at -51px so a wide pill never runs past the viewport's
    // left edge; narrower pills still center exactly (their
    // -50% shift is the larger value). The clamp itself is
    // pinned in tests/ui-iter16.test.ts.
    const line = ruleLastFor('.journey__gap-line');
    expect(line).toContain('align-self: flex-start');
    expect(line).toContain('margin-left: -29px');
    expect(line).toContain('transform: translateX(max(-50%, -51px))');
    // The pill itself stays opaque, so the rail reads as
    // interrupted where the pill covers it.
    expect(ruleLastFor('.journey__gap-pill')).toContain('background: #274b4d');
  });

  it('stop heads carry no band padding and title words center in the tap floor box', () => {
    expect(ruleLastFor('.journey--ts .journey__stop-head')).toContain('padding: 0');
    const selectGroup = css.slice(css.lastIndexOf('.journey--ts .journey__stop-select,'));
    const selectRule = selectGroup.slice(0, selectGroup.indexOf('}'));
    expect(selectRule).toContain('display: flex');
    expect(selectRule).toContain('align-items: center');
    // The floor itself stands.
    expect(css).toContain('min-height: 44px');
  });

  it('the mascot disc gives the figure a padding ring instead of filling it', () => {
    expect(ruleLastFor('.journey--ts .journey__walker')).toContain('padding: 7px');
    expect(ruleLastFor('.journey--ts .journey__walker')).toContain('width: 50px');
    expect(ruleLastFor('.journey--ts .journey__walker svg')).toContain('width: 32px');
  });
});

describe('chrome CSS: slim titles, quickbar clearance (UI phase 2)', () => {
  const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
  const ruleFor = (selector: string): string => {
    const start = css.indexOf(selector + ' {');
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('titles are unclamped in the sequence CSS, and the track contract classes exist', () => {
    // Pass 3 sequence layer: titles take their full text at any card
    // size, the rail is the track pseudo element, the now marker is
    // a flow row, photo bands are fixed rungs, credits are a section.
    const titleGroup = css.slice(css.indexOf('.journey--ts .journey__stop-title,'));
    const titleRule = titleGroup.slice(0, titleGroup.indexOf('}'));
    expect(titleRule).toContain('-webkit-line-clamp: none');
    expect(titleRule).toContain('.journey__stop--slim .journey__stop-title');
    // The pass 3 layer is the last word on these selectors, so read
    // the last rule for each, not the first.
    const ruleLastFor = (selector: string): string => {
      const start = css.lastIndexOf(selector + ' {');
      expect(start, selector).toBeGreaterThanOrEqual(0);
      return css.slice(start, css.indexOf('}', start));
    };
    expect(ruleLastFor('.journey__track::before')).toContain('width: 2px');
    expect(ruleLastFor('.journey__segments')).toContain('padding: 0 0 0 60px');
    expect(ruleLastFor('.journey__seg--now .journey__walker')).toContain('margin-left: -55px');
    expect(ruleLastFor('.journey--ts .journey__photo-band')).toContain('height: 96px');
    expect(
      ruleLastFor('.journey--ts .journey__stop--compact .journey__photo-band'),
    ).toContain('height: 56px');
    expect(css).toContain('.journey__clouds {');
    expect(css).toContain('.journey__credit-mark {');
  });

  it('scrolled content clears the sticky quickbar by scroll padding and scroll margin', () => {
    // The bar is 60px tall; clearance is 74px (bar plus breathing
    // room), held in the single --quickbar-clearance variable that
    // the scroll padding and every scroll margin draw from (see
    // tests/quickbar-clearance.test.ts for the full contract). The
    // journey header date line and the evening recap headline are
    // the two captures that were found covered.
    expect(ruleFor('html')).toContain('scroll-padding-top: var(--quickbar-clearance)');
    const groupStart = css.indexOf('.today-shell,');
    expect(groupStart).toBeGreaterThanOrEqual(0);
    const group = css.slice(groupStart, css.indexOf('}', groupStart));
    expect(group).toContain('scroll-margin-top: var(--quickbar-clearance)');
    expect(group).toContain('.journey__dayhead');
    expect(group).toContain('.evening-recap');
    // The bar itself stays sticky at the top.
    expect(ruleFor('.today-quickbar')).toContain('position: sticky');
    expect(ruleFor('.today-quickbar')).toContain('top: 0');
  });
});

describe('gap cloud and stuck header CSS (Dec 3, 2026 fix)', () => {
  const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
  const ruleFor = (selector: string): string => {
    const start = css.indexOf(selector + ' {');
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('the cloud box sizes to its words instead of a fixed frame', () => {
    // The Dec 3, 2026 capture: a three line cloud title's last line
    // fell off the fixed 132 by 62 frame's flat base and the outline
    // cut through it. The box now wraps the label with padding and
    // the scalloped SVG stretches over it, so no line can land on
    // the outline. jsdom cannot measure layout, so the contract is
    // pinned on the stylesheet itself, as the chrome CSS tests do.
    const cloud = ruleFor('.journey__cloud');
    // Dec 4, 2026: the words moved from micro to caption scale, so
    // the box grew with them (padding and max width up) and the
    // outline still wraps every line.
    expect(cloud).toContain('max-width: 236px');
    expect(cloud).toContain('padding: 26px 38px 22px');
    expect(cloud).not.toContain('width: 132px');
    expect(cloud).not.toContain('height:');
    const text = ruleFor('.journey__cloud-text');
    expect(text).toContain('position: relative');
    expect(text).toContain('overflow-wrap: break-word');
    expect(text).not.toContain('height: 40px');
  });

  it('a formed cloud never dissolves: no fade cycle touches its opacity', () => {
    // The same capture caught a cloud mid dissolve: the old cycle
    // faded the whole cloud, words and all, so it read as a dark
    // ghost with barely legible text. The entrance forms the cloud
    // once and the bob that follows moves it without opacity.
    expect(css).not.toContain('@keyframes ts-cloud {');
    expect(css).not.toContain('@keyframes ts-cloud-snug');
    expect(css).toContain('@keyframes ts-cloud-in');
    const bobStart = css.indexOf('@keyframes ts-cloud-bob');
    expect(bobStart).toBeGreaterThanOrEqual(0);
    const bob = css.slice(bobStart, css.indexOf('\n}', bobStart));
    expect(bob).not.toContain('opacity');
    // The base state is the formed state, so the cloud also stands
    // when animations are stripped (reduced motion).
    expect(ruleFor('.journey__cloud')).toContain('opacity: 0.96');
  });

  it('the stuck day header collapses past the title step up', () => {
    // The step up (.today-shell .journey__dayhead-main, display
    // size) tied the compact rule on specificity and stood later,
    // so the stuck header kept a display sized title and buried
    // the first stop card under it, only a clipped sliver of its
    // last line showing. The collapse must outrank the step up.
    const compact = ruleFor(
      '.today-shell .journey__dayhead.dayhead--compact .journey__dayhead-main',
    );
    expect(compact).toContain('font-size: var(--type-caption)');
  });
});

describe('journey stop treatments (iteration 9, leg C)', () => {
  const bookingOf = (subtype: BookingSubtype): Item['booking'] => ({
    subtype,
    provider: 'Sample',
    reference: 'SAMPLE-1',
    address: '',
    cutoffs: [],
  });

  it('reads the mode from the first words of a title, and only there', () => {
    expect(transferModeWordFor('Tram or train to Belém')).toBe('Tram');
    expect(transferModeWordFor('Metro from the airport toward Alfama')).toBe('Metro');
    expect(transferModeWordFor('Night train to Porto')).toBe('Train');
    expect(transferModeWordFor('The 28 tram to Graça')).toBe('Tram');
    expect(transferModeWordFor('Walk to the old town')).toBe('Walk');
    expect(transferModeWordFor('Jerónimos Monastery')).toBeNull();
    // A vehicle named deep in a place's title does not make it a leg.
    expect(
      transferModeWordFor('Fictional grand circular tram tour of every hill'),
    ).toBeNull();
    expect(transferModeWordFor('')).toBeNull();
  });

  it('reads accented mode words: the split keeps Unicode letters (round 2, claim 17)', () => {
    expect(transferModeWordFor('Métro from the airport')).toBe('Metro');
    expect(transferModeWordFor('Straßenbahn to the old town')).toBe('Tram');
    expect(transferModeWordFor('Vélo to the market')).toBe('Bike');
    // Accents carried as combining marks compose to the same words.
    expect(transferModeWordFor('Métro from the airport')).toBe('Metro');
    // An accented place name still names no mode.
    expect(transferModeWordFor('São Paulo cathedral visit')).toBeNull();
    expect(
      journeyTreatmentFor(item({ title: 'Métro to the hotel', startMin: 540 })),
    ).toBe('transfer');
  });

  it('classifies by what the stop is, bench first, bookings by subtype', () => {
    expect(
      journeyTreatmentFor(item({ title: 'Tram or train to Belém', startMin: 630 })),
    ).toBe('transfer');
    expect(
      journeyTreatmentFor(
        item({ title: 'Metro from the airport toward Alfama', startMin: 720 }),
      ),
    ).toBe('transfer');
    expect(
      journeyTreatmentFor(
        item({ title: 'Jerónimos Monastery', startMin: 660, endMin: 750 }),
      ),
    ).toBe('destination');
    expect(
      journeyTreatmentFor(item({ title: 'Check in and drop bags', startMin: 780 })),
    ).toBe('destination');
    // A bench idea is an idea even when its name sounds like a leg:
    // the riverside walk is somewhere to be, not a way to get there.
    expect(
      journeyTreatmentFor(
        item({ kind: 'bench', title: 'Riverside walk to Belém Tower', durationMin: 120 }),
      ),
    ).toBe('idea');
    expect(
      journeyTreatmentFor(
        item({ kind: 'bench', title: 'Tram museum visit', durationMin: 60 }),
      ),
    ).toBe('idea');
    // A ground transport booking is a leg by what it is...
    expect(
      journeyTreatmentFor(
        item({ kind: 'booking', title: 'CP 441 to Porto', booking: bookingOf('transport') }),
      ),
    ).toBe('transfer');
    // ...but a flight, a stay, and a tour keep the rich treatment.
    expect(
      journeyTreatmentFor(
        item({ kind: 'booking', title: 'ZZ214 to Lisbon', booking: bookingOf('flight') }),
      ),
    ).toBe('destination');
    expect(
      journeyTreatmentFor(
        item({
          kind: 'booking',
          title: 'Sample Guesthouse, Alfama',
          booking: bookingOf('hotel'),
        }),
      ),
    ).toBe('destination');
    expect(
      journeyTreatmentFor(
        item({
          kind: 'booking',
          title: 'Bus tour of the old town',
          booking: bookingOf('tour'),
        }),
      ),
    ).toBe('destination');
  });

  it('names the mode a transfer row will say', () => {
    expect(transferModeFor(item({ title: 'Tram or train to Belém' }))).toBe('Tram');
    expect(
      transferModeFor(
        item({
          kind: 'booking',
          title: 'Night train to Porto',
          booking: bookingOf('transport'),
        }),
      ),
    ).toBe('Train');
    // A transport booking whose title names no mode falls back to
    // the plain word.
    expect(
      transferModeFor(
        item({ kind: 'booking', title: 'CP 441 to Porto', booking: bookingOf('transport') }),
      ),
    ).toBe('Transport');
    expect(transferModeFor(item({ title: 'Jerónimos Monastery' }))).toBeNull();
  });

  it('classifies the sample Lisbon days the way the panel read them', () => {
    const fixture = buildSampleLisbonPorto();
    const day2 = fixture.days.find((d) => d.date === '2027-05-15')!;
    const day2Items = fixture.items.filter(
      (i) => i.dayId === day2.id && i.status !== 'dropped',
    );
    const byTitle2 = (title: string) => day2Items.find((i) => i.title === title)!;
    expect(journeyTreatmentFor(byTitle2('Tram or train to Belém'))).toBe('transfer');
    expect(journeyTreatmentFor(byTitle2('Jerónimos Monastery'))).toBe('destination');
    expect(journeyTreatmentFor(byTitle2('Feira da Ladra flea market'))).toBe('idea');
    const day1 = fixture.days.find((d) => d.date === '2027-05-14')!;
    const day1Items = fixture.items.filter(
      (i) => i.dayId === day1.id && i.status !== 'dropped',
    );
    const byTitle1 = (title: string) => day1Items.find((i) => i.title === title)!;
    expect(
      journeyTreatmentFor(byTitle1('Metro from the airport toward Alfama')),
    ).toBe('transfer');
    // The flight and the guesthouse are the day's headline bookings.
    expect(
      journeyTreatmentFor(day1Items.find((i) => i.booking?.subtype === 'flight')!),
    ).toBe('destination');
    expect(
      journeyTreatmentFor(day1Items.find((i) => i.booking?.subtype === 'hotel')!),
    ).toBe('destination');
  });

  it('renders a ground transport booking as a transfer row with the fallback mode', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const train = item({
      kind: 'booking',
      title: 'CP 441 to Porto',
      startMin: 600,
      endMin: 690,
      booking: bookingOf('transport'),
    });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [train],
      nowMin: 500,
    });
    const card = findAll(container, 'article')[0];
    expect(card.className).toContain('journey__stop--transfer');
    expect(findByClass(card, 'journey__transfer-mode')[0].textContent).toBe('Transport');
    expect(findByClass(card, 'journey__pill')[0].textContent).toBe(
      '10:00 AM to 11:30 AM',
    );
  });

  it('a transfer in progress says its remaining words on the row', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const train = item({
      kind: 'booking',
      title: 'Night train to Porto',
      startMin: 600,
      endMin: 690,
      booking: bookingOf('transport'),
    });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [train],
      nowMin: 630,
    });
    const card = findAll(container, 'article')[0];
    expect(card.className).toContain('journey__stop--transfer');
    expect(findByClass(card, 'journey__transfer-mode')[0].textContent).toBe('Train');
    const state = findByClass(card, 'journey__remaining')[0];
    expect(state.textContent).toBe('Planned until 11:30 AM · about 1 hour left');
    expect(card.getAttribute('aria-label')).toContain(
      'Planned until 11:30 AM · about 1 hour left',
    );
    expect(card.getAttribute('aria-label')).toContain('. Train.');
  });

  // Iteration 15 (scope item 1): gap labels use the unscheduled
  // vocabulary. The old "Open time" and "open" do not survive as
  // gap labels on the Journey surface.
  it('unscheduled time renders as a restrained interval labeled with its length in the unscheduled vocabulary', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 660, endMin: 720 });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [a, b],
      nowMin: 500,
    });
    const gapLi = findByClass(container, 'journey__seg--gap')[0];
    // No card lives in unscheduled time: the interval is empty space with
    // one pill spelling its length in the settled wording.
    expect(findAll(gapLi, 'article').length).toBe(0);
    const box = findByClass(gapLi, 'journey__gap')[0];
    expect(box.getAttribute('aria-label')).toBe('Unscheduled time, 1 hour');
    expect(findByClass(gapLi, 'journey__gap-pill')[0].textContent).toBe('1 hour unscheduled');
  });

  // Iteration 15 (scope item 1): no "open" or "Open time" gap label
  // survives on the Journey surface.
  it('no gap label on the Journey surface says "open" or "Open time"', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 660, endMin: 720 });
    const c = item({ title: 'C', startMin: 960, endMin: 1020 });
    mountJourney(container as unknown as HTMLElement, {
      day: { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' },
      items: [a, b, c],
      nowMin: 500,
    });
    const gaps = findByClass(container, 'journey__gap');
    expect(gaps.length).toBeGreaterThan(0);
    for (const gap of gaps) {
      const label = gap.getAttribute('aria-label') ?? '';
      const pill = findByClass(gap, 'journey__gap-pill')[0]?.textContent ?? '';
      expect(label).not.toContain('Open time');
      expect(pill).not.toMatch(/\bopen\b/i);
      // Positive: they use the unscheduled vocabulary
      expect(label).toContain('Unscheduled time');
      expect(pill).toContain('unscheduled');
    }
  });
});

describe('nowPlacementFor (iteration 9, leg C)', () => {
  const a = item({ title: 'A', startMin: 540, endMin: 600 });
  const b = item({ title: 'B', startMin: 840, endMin: 870 });
  const layout = layoutTrack({ stops: [a, b] });
  // Segments: stop 540 to 600, gap 600 to 840, stop 840 to 870.

  it('waits before the day and closes after it', () => {
    expect(nowPlacementFor(layout, 480)).toEqual({ type: 'before' });
    expect(nowPlacementFor(layout, 539)).toEqual({ type: 'before' });
    expect(nowPlacementFor(layout, 870)).toEqual({ type: 'after' });
    expect(nowPlacementFor(layout, 1026)).toEqual({ type: 'after' });
  });

  it('stands at the elapsed fraction inside a stop', () => {
    // The set J case: 9:20 AM inside a 9:00 to 10:00 AM stop is a
    // third of the way through its span, not its top.
    expect(nowPlacementFor(layout, 560)).toEqual({
      type: 'segment',
      index: 0,
      fraction: 20 / 60,
    });
    expect(nowPlacementFor(layout, 590)).toEqual({
      type: 'segment',
      index: 0,
      fraction: 50 / 60,
    });
    expect(nowPlacementFor(layout, 855)).toEqual({
      type: 'segment',
      index: 2,
      fraction: 0.5,
    });
  });

  it('stands at the elapsed fraction inside open time', () => {
    expect(nowPlacementFor(layout, 700)).toEqual({
      type: 'segment',
      index: 1,
      fraction: 100 / 240,
    });
  });

  it('gives a segment boundary to the segment that starts there', () => {
    expect(nowPlacementFor(layout, 540)).toEqual({
      type: 'segment',
      index: 0,
      fraction: 0,
    });
    expect(nowPlacementFor(layout, 600)).toEqual({
      type: 'segment',
      index: 1,
      fraction: 0,
    });
    expect(nowPlacementFor(layout, 840)).toEqual({
      type: 'segment',
      index: 2,
      fraction: 0,
    });
  });

  it('reads an empty track as before the day', () => {
    expect(nowPlacementFor(layoutTrack({ stops: [] }), 600)).toEqual({ type: 'before' });
  });

  // Code pass round 2, slice 1 (GPT 4, 18): a gap under
  // MIN_GAP_MIN is drawn as no segment at all, and the placement
  // used to fall into the next stop anyway, fraction clamped to 0.
  it('calls a minute in a short undrawn gap between, not inside the next stop', () => {
    const a2 = item({ title: 'A2', startMin: 540, endMin: 600 });
    const b2 = item({ title: 'B2', startMin: 610, endMin: 670 });
    const shortGap = layoutTrack({ stops: [a2, b2] });
    // The 10 minute gap is absorbed: only the two stop segments.
    expect(shortGap.segments.map((s) => s.type)).toEqual(['stop', 'stop']);
    // 10:05, five minutes before B2 starts: between, naming B2.
    expect(nowPlacementFor(shortGap, 605)).toEqual({ type: 'between', index: 1 });
    // The minute A2 ends is already between; B2's start is B2's.
    expect(nowPlacementFor(shortGap, 600)).toEqual({ type: 'between', index: 1 });
    expect(nowPlacementFor(shortGap, 610)).toEqual({
      type: 'segment',
      index: 1,
      fraction: 0,
    });
    expect(nowPlacementFor(shortGap, 640)).toEqual({
      type: 'segment',
      index: 1,
      fraction: 0.5,
    });
  });

  // Code pass round 2, slice 1 (GPT 17): segments stand in start
  // order, so the last segment's end is not the day's end when a
  // long stop overlaps a shorter one nested inside it.
  it('keeps the day open while an overlapping long stop still runs', () => {
    const long = item({ title: 'Long', startMin: 540, endMin: 720 });
    const nested = item({ title: 'Nested', startMin: 600, endMin: 630 });
    const overlap = layoutTrack({ stops: [long, nested] });
    expect(overlap.endMin).toBe(720);
    // 10:45: the nested stop ended at 10:30, the long one runs to
    // noon, so the placement is inside the long stop, not after.
    expect(nowPlacementFor(overlap, 645)).toEqual({
      type: 'segment',
      index: 0,
      fraction: 105 / 180,
    });
    expect(nowPlacementFor(overlap, 719)).toEqual({
      type: 'segment',
      index: 0,
      fraction: 179 / 180,
    });
    expect(nowPlacementFor(overlap, 720)).toEqual({ type: 'after' });
  });
});

describe('iteration 9 leg C CSS, as iteration 10 leg B leaves it: the connector', () => {
  const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
  const ruleLastFor = (selector: string): string => {
    const start = css.lastIndexOf(selector + ' {');
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('the connector carries no border box, no card background, and no shadow', () => {
    const rule = ruleLastFor('.journey--ts .journey__stop--transfer');
    expect(rule).toContain('flex-direction: row');
    expect(rule).toContain('border: none');
    expect(rule).toContain('background: transparent');
    expect(rule).toContain('box-shadow: none');
    expect(rule).toContain('overflow: visible');
  });

  it('the mode mark sits centered on the rail, 29px left of the connector edge', () => {
    const rule = ruleLastFor(
      '.journey--ts .journey__stop--transfer .journey__transfer-mode',
    );
    expect(rule).toContain('position: absolute');
    expect(rule).toContain('left: -29px');
    expect(rule).toContain('transform: translate(-50%, -50%)');
  });

  it('the mode word takes the governed label size', () => {
    expect(ruleLastFor('.journey__transfer-mode')).toContain(
      'font-size: var(--type-label)',
    );
  });

  it('the in span marker is an overlay centered on its fraction, taking no taps', () => {
    const rule = ruleLastFor('.journey__seg.journey__seg--now-inspan');
    expect(rule).toContain('position: absolute');
    expect(rule).toContain('transform: translateY(-50%)');
    expect(rule).toContain('pointer-events: none');
  });
});

// ---------------------------------------------------------------------------
// Gates W2 and W6, journey (leg 40: teaching empty state demos,
// renderer wiring). The empty day demo is mounted by the journey's own
// production render path. Negative control: at head 8afda049 the empty
// branch rendered no .empty-state--empty-day element and no .empty-demo,
// so these gates fail there.
// ---------------------------------------------------------------------------

function stubMatchMediaGate(reduced: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

const gateDay: Day = { id: 'd', tripId: 't', date: '2027-06-11', title: 'Lisbon', note: '' };

function mountEmptyJourneyGate(): FakeElement {
  installFakeDocument();
  const container = new FakeElement('div');
  mountJourney(container as unknown as HTMLElement, { day: gateDay, items: [], nowMin: 600 });
  return container;
}

describe('W2: journey empty day demo mounts (leg 40)', () => {
  it('renders the wrapper, the body sentence, and the demo', () => {
    const container = mountEmptyJourneyGate();
    expect(findByClass(container, 'journey__empty')).toHaveLength(1);
    const wrapper = findByClass(container, 'empty-state--empty-day')[0];
    expect(wrapper).toBeDefined();
    expect(wrapper.className.split(/\s+/)).toContain('empty-state');
    const body = findByClass(wrapper, 'empty-state__body')[0];
    expect(body).toBeDefined();
    expect(body.textContent).toBe(JOURNEY_STRINGS.empty);
    expect(findByClass(wrapper, 'empty-demo').length).toBeGreaterThan(0);
  });

  it('playing the demo ends with the final sentence', () => {
    const container = mountEmptyJourneyGate();
    const ghost = findByClass(container, 'empty-demo-day__ghost')[0];
    expect(ghost).toBeDefined();
    ghost.click();
    const body = findByClass(container, 'empty-state__body')[0];
    expect(body.textContent).toBe(DEMO_COPY.emptyDayDone);
    expect(body.textContent).toBe("That's all it takes.");
  });
});

describe('W6: journey reduced motion (leg 40)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the final frame at once and no Show me control', () => {
    stubMatchMediaGate(true);
    const container = mountEmptyJourneyGate();
    expect(findByClass(container, 'empty-demo').length).toBeGreaterThan(0);
    expect(findByClass(container, 'empty-demo__show-me')).toHaveLength(0);
    const body = findByClass(container, 'empty-state__body')[0];
    expect(body.textContent).toBe(DEMO_COPY.emptyDayDone);
  });

  it('negative control: with reduced motion off, a Show me control renders', () => {
    stubMatchMediaGate(false);
    const container = mountEmptyJourneyGate();
    expect(findByClass(container, 'empty-demo__show-me').length).toBeGreaterThan(0);
  });
});
