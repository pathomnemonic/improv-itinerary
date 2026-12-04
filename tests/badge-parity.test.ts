import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mount as mountDayList } from '../src/ui/day-list';
import { mount as mountJourney } from '../src/ui/journey';
import { FIXED_BADGE_CLASS } from '../src/ui/fixed-badge';
import type { Day, Item } from '../src/core/types';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Badge and note parity between the two day views (iteration 9,
// set J judging): a Fixed item shows the one Fixed badge in the
// plain list and in the Journey view alike, and an item carrying
// an unresolved check note shows that note in both views. The day
// mirrors the sample Lisbon day: a timed bench market with a check
// note, a slim untimed length tram that is Fixed, a monastery
// whose notes lead with a qualifier, and a flight booking.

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

const market = item({
  kind: 'bench',
  title: 'Feira da Ladra flea market',
  startMin: 540,
  endMin: 600,
  notes: 'Confirm the current market days before going.',
  conditions: { weather: 'dry', energy: 'any', dayOfWeek: 'Saturday' },
});
const tram = item({ title: 'Tram or train to Belém', startMin: 630 });
const monastery = item({
  title: 'Jerónimos Monastery',
  startMin: 660,
  endMin: 750,
  notes: 'Timed ticket. Confirm current hours and closure days before the trip.',
});
const flight = item({
  kind: 'booking',
  title: 'ZZ214 London Heathrow to Lisbon',
  startMin: 460,
  endMin: 600,
  booking: {
    subtype: 'flight',
    provider: 'ZZ Air',
    reference: 'SAMPLE-ZZ214',
    address: '',
    cutoffs: [],
    flightNumber: 'ZZ214',
    fromCode: 'LHR',
    toCode: 'LIS',
  },
});
const items = [market, tram, monastery, flight];

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

interface Surface {
  badge: boolean;
  note: boolean;
}

function surfaceOf(el: FakeElement, it: Item): Surface {
  return {
    badge: findByClass(el, FIXED_BADGE_CLASS).length > 0,
    note: it.notes !== '' && el.textContent.includes(it.notes),
  };
}

describe('badge and note parity between the plain list and the Journey view', () => {
  it('every item shows the same badge and note set in both views', () => {
    installFakeDocument();
    const listRoot = new FakeElement('div');
    mountDayList(listRoot as unknown as HTMLElement, { day, items, nowMin: 560 });
    const journeyRoot = new FakeElement('div');
    mountJourney(journeyRoot as unknown as HTMLElement, { day, items, nowMin: 560 });

    const listRows = findByClass(listRoot, 'day-list__row');
    const cards = findAll(journeyRoot, 'article');
    const expected: Record<string, Surface> = {
      [market.id]: { badge: false, note: true },
      [tram.id]: { badge: true, note: false },
      [monastery.id]: { badge: true, note: true },
      [flight.id]: { badge: true, note: false },
    };
    for (const it of items) {
      const row = listRows.find((r) => r.textContent.includes(it.title));
      const card = cards.find((c) => c.textContent.includes(it.title));
      expect(row, 'list row for ' + it.title).toBeDefined();
      expect(card, 'journey card for ' + it.title).toBeDefined();
      const fromList = surfaceOf(row!, it);
      const fromJourney = surfaceOf(card!, it);
      expect(fromList, 'list surface for ' + it.title).toEqual(expected[it.id]);
      expect(fromJourney, 'journey surface for ' + it.title).toEqual(fromList);
    }
  });

  it('the tram transfer row still wears the badge, and the monastery qualifier follows it as plain text', () => {
    installFakeDocument();
    const journeyRoot = new FakeElement('div');
    mountJourney(journeyRoot as unknown as HTMLElement, { day, items, nowMin: 560 });
    const cards = findAll(journeyRoot, 'article');
    const tramCard = cards.find((c) => c.textContent.includes(tram.title))!;
    // The tram is the compact row case the panel caught: drawn span
    // under the slim threshold, where the kind word used to be
    // folded away. Since leg C it renders as a transfer row rather
    // than a slim card; the badge is a different element and stays
    // on either rendering.
    expect(tramCard.className).toContain('journey__stop--transfer');
    expect(findByClass(tramCard, FIXED_BADGE_CLASS).length).toBe(1);
    const monasteryCard = cards.find((c) => c.textContent.includes(monastery.title))!;
    const badge = findByClass(monasteryCard, FIXED_BADGE_CLASS)[0];
    expect(badge.textContent).toBe('Fixed');
    // The qualifier is not part of the badge; it follows as the
    // card's plain notes text.
    expect(badge.textContent).not.toContain('Timed ticket');
    expect(monasteryCard.textContent).toContain('Timed ticket.');
  });

  it('the slim fold in style.css never names the badge or the notes', () => {
    const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
    const start = css.indexOf('.journey--ts .journey__stop--slim .journey__kind,');
    expect(start).toBeGreaterThanOrEqual(0);
    const rule = css.slice(start, css.indexOf('}', start));
    expect(rule).toContain('display: none');
    expect(rule).not.toContain('fixed-badge');
    expect(rule).not.toContain('journey__stop-notes');
  });

  it('the elapsed bar on the current Journey card names itself', () => {
    // Iteration 10, set K judging: the coral fill was aria hidden
    // and labeled nowhere. It now renders as a labeled image
    // stating the minutes passed in the stop, counted against
    // the same target as the card's remaining line. At 9:20 AM
    // the market (9:00 to 10:00 AM) has 20 minutes passed and
    // 40 left.
    installFakeDocument();
    const journeyRoot = new FakeElement('div');
    mountJourney(journeyRoot as unknown as HTMLElement, { day, items, nowMin: 560 });
    const cards = findAll(journeyRoot, 'article');
    const marketCard = cards.find((c) => c.textContent.includes(market.title));
    expect(marketCard).toBeDefined();
    const fill = findByClass(marketCard!, 'journey__fill')[0];
    expect(fill).toBeDefined();
    expect(fill.getAttribute('role')).toBe('img');
    expect(fill.getAttribute('aria-hidden')).toBeNull();
    expect(fill.getAttribute('aria-label')).toBe(
      'Time passed in this stop: about 20 minutes so far',
    );
  });

  it('style.css declares one badge color per ground: leaf strong on cream, leaf on teal', () => {    // Iteration 10, set K judging: the badge wore three colors
    // (leaf strong on Plan, the kind colors inline in the list
    // and in Journey, an orange under the Journey ts theme).
    // The badge's own rule declares the one color with
    // !important, so the inline kind colors the renderers still
    // write are inert. Iteration 12 (set M claim 3) adds the
    // single sanctioned exception: on the dark grounds (the
    // journey's teal connector, the list's own teal surface)
    // leaf strong measures 2.54 to 1, under the floor, so those
    // grounds take the brighter leaf (6.11 and 5.39 to 1). One
    // color per ground, two rules, nothing else recolors the
    // badge. (A font rule under the ts theme still names the
    // badge beside the kind label; it declares no color.)
    const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
    const colorRules: string[] = [];
    let from = 0;
    for (;;) {
      const at = css.indexOf('fixed-badge', from);
      if (at < 0) break;
      const open = css.indexOf('{', at);
      const close = css.indexOf('}', open);
      const body = css.slice(open, close);
      if (/color\s*:/.test(body)) colorRules.push(body);
      from = close;
    }
    expect(colorRules.length).toBe(2);
    expect(colorRules[0]).toContain('color: var(--leaf-strong) !important');
    expect(colorRules[1]).toContain('color: var(--leaf) !important');
  });
});

describe('the change accent and the Journey hero (iteration 11, leg D)', () => {
  const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
  const count = (needle: string): number => css.split(needle).length - 1;
  const tokenValue = (name: string): string => {
    const m = css.match(new RegExp(name + ':\\s*(#[0-9a-fA-F]{6})'));
    expect(m, name).not.toBeNull();
    return m![1].toLowerCase();
  };
  const lastRuleFor = (selector: string): string => {
    const start = css.lastIndexOf(selector + ' {');
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('declares the change accent once, distinct from the Fixed green and the Now amber', () => {
    // One declaration each for the accent and its tint; a second
    // change color cannot be declared unnoticed.
    expect(count('--change-accent:')).toBe(1);
    expect(count('--change-accent-tint:')).toBe(1);
    const accent = tokenValue('--change-accent');
    // Distinct from the Fixed badge's leaf green and from the
    // Now tag's amber, neither of which moves.
    expect(accent).not.toBe(tokenValue('--leaf-strong'));
    expect(accent).not.toBe(tokenValue('--amber-bright'));
    expect(accent).not.toBe(tokenValue('--teal'));
    expect(accent).not.toBe(tokenValue('--danger'));
  });

  it('pins every use of the change accent in the stylesheet', () => {
    // Accent: the receipt's after values and the changed card's
    // outline. Tint: the after value's chip fill and the changed
    // card's wash. Any new surface must update these counts.
    expect(count('var(--change-accent)')).toBe(2);
    expect(count('var(--change-accent-tint)')).toBe(2);
  });

  it('the applied review state line wears teal ink, not the change accent', () => {
    const rule = css.match(
      /\.change-review\[data-state='applied'\] \.change-review__state \{([^}]*)\}/,
    );
    expect(rule).not.toBeNull();
    expect(rule![1]).toContain('color: var(--teal-ink)');
    expect(rule![1]).not.toContain('var(--change-accent)');
  });

  it('the changed card mark is styled in the accent', () => {
    // Leg A marks the changed card with the changed-card class
    // and data-changed="true"; the mark's treatment lives here.
    const rule = css.match(/\.changed-card,\s*\[data-changed='true'\] \{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toContain('outline: 2px solid var(--change-accent)');
    expect(rule![1]).toContain('background-color: var(--change-accent-tint)');
  });

  it('the Now tag and the elapsed strip keep their colors', () => {
    const nowtag = css.match(/\.journey__nowtag \{([^}]*)\}/);
    expect(nowtag).not.toBeNull();
    expect(nowtag![1]).toContain('background: var(--amber-bright)');
    const walkerTag = css.match(/\.journey__walker-tag \{([^}]*)\}/);
    expect(walkerTag).not.toBeNull();
    expect(walkerTag![1]).toContain('background: var(--amber-bright)');
    // The elapsed strip is coral unless the trip tint is set, in which
    // case it takes the tint (trip identity tint); the coral stays as
    // the fallback, so an untinted screen is unchanged.
    expect(lastRuleFor('.journey--ts .journey__fill')).toContain(
      'background: var(--trip-accent, rgba(255, 122, 77, 0.9))',
    );
  });

  it('the Journey heading steps up and the Up Next heading steps down', () => {
    const journeyHead = lastRuleFor('section.today-shell > h3:has(+ #today-journey)');
    expect(journeyHead).toContain('font-size: var(--type-title)');
    expect(journeyHead).toContain('margin-top: var(--space-6)');
    const nextHead = lastRuleFor('section.today-shell > h3:has(+ #today-next-detail)');
    expect(nextHead).toContain('font-size: var(--type-caption)');
    expect(nextHead).toContain('font-weight: 700');
    // Inside the rail, the day's own title takes one grade more.
    expect(lastRuleFor('.today-shell .journey__dayhead-main')).toContain(
      'font-size: var(--type-display)',
    );
  });

  it('Up Next card steps down one grade; the toggle active state steps back up (iteration 12)', () => {
    // The detail card's shadow drops below the rail's stop cards.
    expect(lastRuleFor('.today-shell .expansion')).toContain('0 3px 8px rgba(0, 0, 0, 0.2)');
    // Iteration 11 stepped the toggle's active button down to a
    // quiet tint; set M judging (iteration 12, claims 1 and 2)
    // measured that tint at 1.06 to 1, effectively invisible as
    // a selected state, and reversed it: the active button
    // carries the solid amber fill with near black words again
    // (9.96 to 1, pinned in tests/ui-iter12.test.ts).
    const active = lastRuleFor('.day-view__toggle-btn--active');
    expect(active).toContain('background: var(--amber-bright)');
    expect(active).toContain('color: #241a08');
    expect(active).not.toContain('background: rgba(255, 184, 77, 0.22)');
  });
});
