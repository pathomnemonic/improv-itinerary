import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  kindTagForCards,
  mount as mountJourney,
} from '../src/ui/journey';
import { buildDayList, mount as mountDayList } from '../src/ui/day-list';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { strings } from '../src/i18n/en';
import type { Day, Item } from '../src/core/types';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Label flattening (iteration 11, leg C, set L judging themes b
// and c): the Idea kind tag and the "No set time" label repeated
// on every card until they stopped informing. The rules pinned
// here: a RUN is a maximal run of consecutive idea cards in one
// rendered group (the Journey track, one fork's option cards, the
// untimed section, one plain list), where any other rendered
// element (a planned card, a gap, a protected span, a fork, a
// transfer row) ends the run; only a run's first card wears the
// tag. Where two or more untimed cards stand in the Journey's
// untimed section, the section heading is the group's one
// "No set time" line and the cards drop their per card copies; a
// lone untimed card keeps its own label. Counts below are the
// sample Lisbon day (fixture day 2 at 9:20 AM, the set L frame 20
// moment) before and after: Journey Idea tags 7 to 3, Journey
// "No set time" 5 to 1, plain list Idea sub line labels 5 to 2,
// plain list "No set time" 0 to 0.

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

function countPhrase(text: string, phrase: string): number {
  return text.split(phrase).length - 1;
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
    createdAtISO: '2027-01-01T00:00:00Z',
    ...patch,
  };
}

const day: Day = { id: 'd', tripId: 't', date: '2027-05-15', title: 'Belém', note: '' };

function sampleDay2() {
  const fixture = buildSampleLisbonPorto();
  const sampleDay = fixture.days[1];
  const items = fixture.items.filter((i) => i.dayId === sampleDay.id);
  return { fixture, day: sampleDay, items };
}

describe('kindTagForCards: the run rule', () => {
  it('tags only the first card of a run of ideas', () => {
    expect(kindTagForCards(['bench', 'bench', 'bench'])).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('tags every idea where ideas and planned items interleave', () => {
    expect(kindTagForCards(['bench', 'anchor', 'bench', 'booking', 'bench'])).toEqual([
      true,
      false,
      true,
      false,
      true,
    ]);
  });

  it('any other rendered element ends a run', () => {
    // null is a gap, a protected span, a fork, or a transfer row in
    // the rendered sequence: the two ideas are not consecutive
    // cards, so each heads its own run.
    expect(kindTagForCards(['bench', null, 'bench'])).toEqual([true, false, true]);
    expect(kindTagForCards([null, 'bench'])).toEqual([false, true]);
    expect(kindTagForCards([])).toEqual([]);
  });
});

describe('Journey label flattening on the sample day', () => {
  it('wears the Idea tag three times: the track run head, the fork run head, the untimed run head', () => {
    installFakeDocument();
    const { fixture, day: sampleDay, items } = sampleDay2();
    const root = new FakeElement('div');
    mountJourney(root as unknown as HTMLElement, {
      day: sampleDay,
      items,
      branches: fixture.branches,
      destinations: fixture.trip.destinations,
      nowMin: 560,
    });
    const tags = findByClass(root, 'journey__kind').filter(
      (el) => el.textContent === 'Idea',
    );
    expect(tags).toHaveLength(3);
    const cards = findAll(root, 'article');
    const taggedTitles = cards
      .filter((c) => findByClass(c, 'journey__kind').length > 0)
      .map((c) => c.textContent);
    expect(taggedTitles.some((t) => t.includes('Feira da Ladra'))).toBe(true);
    expect(taggedTitles.some((t) => t.includes('Riverside walk'))).toBe(true);
    expect(taggedTitles.some((t) => t.includes('Pastel de nata'))).toBe(true);
    // The second fork option and the later untimed ideas carry no tag.
    const maat = cards.find((c) => c.textContent.includes('MAAT museum'))!;
    expect(findByClass(maat, 'journey__kind')).toHaveLength(0);
    const lx = cards.find((c) => c.textContent.includes('LX Factory'))!;
    expect(findByClass(lx, 'journey__kind')).toHaveLength(0);
  });

  it('says "No set time" once: the untimed section heading is the group line', () => {
    installFakeDocument();
    const { fixture, day: sampleDay, items } = sampleDay2();
    const root = new FakeElement('div');
    mountJourney(root as unknown as HTMLElement, {
      day: sampleDay,
      items,
      branches: fixture.branches,
      destinations: fixture.trip.destinations,
      nowMin: 560,
    });
    expect(countPhrase(root.textContent, 'No set time')).toBe(1);
    const head = findByClass(root, 'journey__anytime-head')[0];
    expect(head.textContent).toBe('No set time');
    const wrap = findByClass(root, 'journey__anytime')[0];
    expect(countPhrase(wrap.textContent, 'No set time')).toBe(0);
    // The timed idea card is untouched: its pill is its clock span
    // and the label never stood on it (set L's standing example).
    const cards = findAll(root, 'article');
    const market = cards.find((c) => c.textContent.includes('Feira da Ladra'))!;
    expect(market.textContent).toContain('9:00 AM to 10:00 AM');
    expect(market.textContent).not.toContain('No set time');
  });
});

describe('Journey untimed group rule', () => {
  it('a lone untimed idea keeps its own label, on its pill and its state word', () => {
    installFakeDocument();
    const root = new FakeElement('div');
    const lone = item({ kind: 'bench', title: 'Wander the alleys' });
    mountJourney(root as unknown as HTMLElement, { day, items: [lone], nowMin: 560 });
    const card = findAll(root, 'article')[0];
    // Pill and future state word both say it, as before this leg.
    expect(countPhrase(card.textContent, 'No set time')).toBe(2);
    expect(findByClass(card, 'journey__kind')).toHaveLength(1);
  });

  it('a group of untimed ideas with no durations carries the label once, in the heading', () => {
    installFakeDocument();
    const root = new FakeElement('div');
    const a = item({ kind: 'bench', title: 'First loose idea' });
    const b = item({ kind: 'bench', title: 'Second loose idea' });
    mountJourney(root as unknown as HTMLElement, { day, items: [a, b], nowMin: 560 });
    expect(countPhrase(root.textContent, 'No set time')).toBe(1);
    const cards = findAll(root, 'article');
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      // No per card copy: no pill saying only the label, and no
      // future state word repeating it.
      expect(findByClass(card, 'journey__pill')).toHaveLength(0);
      expect(findByClass(card, 'journey__upcoming')).toHaveLength(0);
    }
    // The run rule still applies inside the group.
    expect(findByClass(cards[0], 'journey__kind')).toHaveLength(1);
    expect(findByClass(cards[1], 'journey__kind')).toHaveLength(0);
  });

  it('interleaved ideas on the track each wear the tag', () => {
    installFakeDocument();
    const root = new FakeElement('div');
    const items = [
      item({ kind: 'bench', title: 'Morning market idea', startMin: 540, endMin: 600 }),
      item({ title: 'Fixed anchor between', startMin: 660, endMin: 720 }),
      item({ kind: 'bench', title: 'Afternoon garden idea', startMin: 780, endMin: 840 }),
    ];
    mountJourney(root as unknown as HTMLElement, { day, items, nowMin: 480 });
    const cards = findAll(root, 'article');
    const first = cards.find((c) => c.textContent.includes('Morning market idea'))!;
    const second = cards.find((c) => c.textContent.includes('Afternoon garden idea'))!;
    expect(findByClass(first, 'journey__kind')).toHaveLength(1);
    expect(findByClass(second, 'journey__kind')).toHaveLength(1);
  });
});

describe('plain list label flattening', () => {
  it('on the sample day, two rendered sub lines carry the Idea label: the track run head and the Ideas run head', () => {
    installFakeDocument();
    const { fixture, day: sampleDay, items } = sampleDay2();
    const data = buildDayList({
      day: sampleDay,
      items,
      branches: fixture.branches,
      destinations: fixture.trip.destinations,
      nowMin: 560,
    });
    const stopTags = (rows: typeof data.rows): boolean[] =>
      rows.filter((r) => r.type === 'stop').map((r) => (r.type === 'stop' ? r.kindTag : false));
    // Main rows: the market is a run of one before the gap; the
    // fork and the Fixed stops carry no Idea tag.
    expect(stopTags(data.rows)).toEqual([true, false, false, false]);
    // Ideas section: one run of four, first row only.
    expect(stopTags(data.ideas)).toEqual([true, false, false, false]);
    // The kind stays in the data and in every row's text account.
    const ideaRows = [...data.rows, ...data.ideas].filter(
      (r) => r.type === 'stop' && r.item.kind === 'bench',
    );
    for (const row of ideaRows) {
      expect(row.type === 'stop' && row.kindLabel).toBe('Idea');
      expect(row.text).toContain('Idea.');
    }

    const root = new FakeElement('div');
    mountDayList(root as unknown as HTMLElement, {
      day: sampleDay,
      items,
      branches: fixture.branches,
      destinations: fixture.trip.destinations,
      nowMin: 560,
    });
    const subs = findByClass(root, 'day-list__row-sub').filter((s) =>
      /(^|· )Idea($| ·)/.test(s.textContent),
    );
    expect(subs).toHaveLength(2);
    expect(countPhrase(root.textContent, 'No set time')).toBe(0);
  });

  it('an untimed only day: the first Ideas row renders the label, both rows keep it in text', () => {
    const items = [
      item({ title: 'Botanical garden', kind: 'bench', startMin: null, durationMin: 90 }),
      item({ title: 'Bookshop browse', kind: 'bench', startMin: null, durationMin: null }),
    ];
    const data = buildDayList({ day, items, nowMin: 480 });
    expect(data.ideas.map((r) => (r.type === 'stop' ? r.kindTag : false))).toEqual([
      true,
      false,
    ]);
    expect(data.ideas.map((r) => r.text)).toEqual([
      '1 hour 30 minutes. Botanical garden. Idea.',
      'No set length. Bookshop browse. Idea.',
    ]);
  });
});

describe('vocabulary thinning (iteration 11, leg C)', () => {
  it('the swap section heading reads in plain words', () => {
    expect(strings.decksTitle).toBe('Swap ideas');
  });
});

describe('onboarding Fixed badge exception, recorded not restyled', () => {
  // Set L's one excepted surface: frame 06's onboarding flight
  // card (the startup flow's anchor card, "Here is what is
  // fixed"). The one badge color does NOT reach it, and this leg
  // does not restyle onboarding; these pins record the exception's
  // exact mechanism so a future restyle finds it in one step. The
  // anchor card never uses the shared badge: startup.ts builds
  // its own status span (class startup__status) with its own
  // locally drawn lock (lockMarker, class startup__lock) and the
  // word from core's ANCHOR_STATUS_LABEL, and the stylesheet
  // colors that span with the booking role color, not the leaf
  // green of .fixed-badge.
  it('startup.ts builds its own status marker, never the shared badge', () => {
    const src = readFileSync(join(process.cwd(), 'src/ui/startup.ts'), 'utf8');
    expect(src).not.toContain('fixed-badge');
    expect(src).not.toContain('fixedBadge');
    expect(src).toContain("'startup__status'");
    expect(src).toContain('lockMarker');
    expect(src).toContain('ANCHOR_STATUS_LABEL');
  });

  it('the stylesheet colors the startup status with the booking role, not leaf strong', () => {
    const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
    const at = css.indexOf('.startup__status {', css.indexOf('semantic roles'));
    expect(at).toBeGreaterThanOrEqual(0);
    const rule = css.slice(at, css.indexOf('}', at));
    expect(rule).toContain('color: var(--role-booking-strong)');
    expect(rule).not.toContain('leaf-strong');
  });
});
