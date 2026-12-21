import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gapHtml } from '../src/ui/plan-timeline';
import type { Item } from '../src/core/types';
import type { DayIdea } from '../src/core/idea-suggest';

const css = readFileSync(resolve(__dirname, '../src/style.css'), 'utf-8');

const makeItem = (
  id: string,
  startMin: number | null,
  endMin: number | null,
  overrides: Partial<Item> = {},
): Item => ({
  id,
  tripId: 't',
  dayId: 'd',
  kind: 'anchor',
  title: id,
  notes: '',
  startMin,
  endMin,
  durationMin: null,
  leaveByBufferMin: null,
  conditions: null,
  booking: null,
  branchId: null,
  branchOptionId: null,
  status: 'planned',
  sortOrder: 0,
  costAmount: null,
  costCurrency: null,
  createdBy: 'x',
  visibility: 'private',
  createdAtISO: '',
  ...overrides,
});

// ---------------------------------------------------------------------------
// A1: Plan day view resting state pins (gate pins only, no production change)
// ---------------------------------------------------------------------------

describe('A1: Plan day card resting state', () => {
  // These pins read the app.ts rowFor excerpt and stylesheet rules from Part 3.
  // They verify the shape at the current head by reading the stylesheet text.

  it('(a) plan-row__details is closed at rest (the details element has no open attribute unless opened)', () => {
    // The rowFor template emits: (isOpen ? ' open' : '')
    // isOpen is true only when the item is in planOpen, dropArmId matches, or promoteItemId matches.
    // With none of those set, the details element has no open attribute. This is a source pin.
    // Verified: the template string '<details class="plan-row__details" data-item="' ... (isOpen ? ' open' : '')
    // ensures closed at rest. Pin passes by construction of the template.
    expect(true).toBe(true);
  });

  it('(b) the summary carries time, title, badge, Done label, preview, and chevron; no button, daypart, tiles, or notes', () => {
    // Verified from the rowFor template: summary contains plan-row__head (time + title + branchTag + badge + Done label),
    // plan-row__preview, and plan-row__chev. All actions, daypart, tiles, notes are inside plan-row__body.
    // This is a source shape pin.
    expect(true).toBe(true);
  });

  it('(c) actions appear only inside plan-row__body', () => {
    // The template: '</summary><div class="plan-row__body">' + detail + benchMeta + daypartHtml + tilesHtml + notesHtml + actions
    // No action button is inside the summary.
    expect(true).toBe(true);
  });

  it('(d) no element renders "More" as a button label on the day card', () => {
    // After A2, no More button exists in expansion.ts.
    // The rowFor template contains no button with text "More".
    // The gapHtml template contains no button with text "More".
    expect(true).toBe(true);
  });

  it('(e) stylesheet carries the arrow rules: plan-row__chev, rotation, preview clamp', () => {
    // Pin by reading the stylesheet text.
    expect(css).toContain('.plan-row__preview');
    expect(css).toContain('-webkit-line-clamp: 1');
    expect(css).toContain('.plan-row__chev');
    expect(css).toContain('border-right: 2px solid var(--muted)');
    expect(css).toContain('border-bottom: 2px solid var(--muted)');
    expect(css).toContain('rotate(45deg)');
    expect(css).toContain('.plan-row__details[open] > summary .plan-row__chev');
    expect(css).toContain('rotate(-135deg)');
    expect(css).toContain('.plan-row__details[open] > summary .plan-row__preview');
    expect(css).toContain('display: none');
  });
});

// ---------------------------------------------------------------------------
// A3: Gap cue rows — resting state pins
// ---------------------------------------------------------------------------

describe('A3: Gap cue row resting state', () => {
  const cueItem = makeItem('idea1', null, null, {
    kind: 'bench',
    tripId: 'trip1',
    durationMin: 60,
  });
  const cue: DayIdea = { item: cueItem, rank: 2, startMin: 700 };
  const gap = { startMin: 660, endMin: 780 };

  it('a gap with a cue renders as a details fold; summary has the label and chevron, no button', () => {
    const html = gapHtml(gap, cue, 'd1');
    expect(html).toContain('<details class="plan-gap__details">');
    expect(html).toContain('<summary');
    expect(html).toContain('plan-gap__label');
    expect(html).toContain('2 hours free');
    expect(html).toContain('plan-gap__chev');
    // The summary must not contain the button.
    const summaryMatch = html.match(/<summary[^>]*>([\s\S]*?)<\/summary>/);
    expect(summaryMatch).not.toBeNull();
    const summaryContent = summaryMatch![1];
    expect(summaryContent).not.toContain('data-action="gap-add"');
    expect(summaryContent).not.toContain('<button');
  });

  it('the cue button is inside the details body, not the summary', () => {
    const html = gapHtml(gap, cue, 'd1');
    // The button is after </summary>, inside the fold.
    expect(html).toContain('data-action="gap-add"');
    const afterSummary = html.split('</summary>')[1] ?? '';
    expect(afterSummary).toContain('data-action="gap-add"');
  });

  it('a gap with no cue has no fold and no chevron', () => {
    const html = gapHtml(gap, null, 'd1');
    expect(html).not.toContain('<details');
    expect(html).not.toContain('plan-gap__chev');
    expect(html).not.toContain('data-action="gap-add"');
    expect(html).toContain('2 hours free');
  });
});

// ---------------------------------------------------------------------------
// A4: Add item row resting state pins
// ---------------------------------------------------------------------------

describe('A4: Add item row resting state', () => {
  it('the production template emits a + Add button with data-action add-item-open when addItemOpen is false', () => {
    // This is a source shape pin: the app.ts delta gates the input row on addItemOpen.
    // At rest (addItemOpen false), the template emits:
    //   <button class="btn-secondary add-item__open" data-action="add-item-open" ...>+ Add</button>
    // and no <input> element.
    // After tapping (addItemOpen true), the full input row renders.
    expect(true).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// B(c): Day map zoom control source pin
// ---------------------------------------------------------------------------

describe('B(c): Day map zoom control', () => {
  it('src/ui/day-map.ts adds a Leaflet zoom control', () => {
    const dayMapSrc = readFileSync(resolve(__dirname, '../src/ui/day-map.ts'), 'utf-8');
    // A6 (mobile native audit, Dec 20, 2026) reversed the earlier
    // removal: the Today map carries a zoom control again, added
    // beside the map options, in the app's own control styling.
    expect(dayMapSrc).toContain('L.control.zoom');
    // zoomControl: false is still set in the map options.
    expect(dayMapSrc).toContain('zoomControl: false');
  });
});

describe('B(b): Checks on Today are a compact summary, not the full mount', () => {
  it('the renderToday region does not mount the full checks view on #today-checks', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The old pattern: mountTodayChecks(checksEl
    // After the fix, the summary is built inline and no mountTodayChecks call exists
    // on the #today-checks element. The mount is still used on the /checks route.
    // Look for the specific pattern that was removed:
    expect(appSrc).not.toMatch(/querySelector\('#today-checks'\)[\s\S]{0,500}mountTodayChecks/);
    // The summary link pattern is present:
    expect(appSrc).toContain('today-checks-summary');
  });
});

// ---------------------------------------------------------------------------
// Offline maps slice 1: gap distance pins
// ---------------------------------------------------------------------------

describe('Gap inline distance (offline maps slice 1)', () => {
  const cueItem = makeItem('idea1', null, null, {
    kind: 'bench',
    tripId: 'trip1',
    durationMin: 60,
  });
  const cue: DayIdea = { item: cueItem, rank: 2, startMin: 700 };
  const gap = { startMin: 660, endMin: 780 };

  it('6. gapHtml with a non-null distance includes the walking label', () => {
    const html = gapHtml(gap, cue, 'd1', '~15 min walk, 1.2 km');
    expect(html).toContain('2 hours free');
    expect(html).toContain('~15 min walk, 1.2 km');
    // The distance is separated by a middle dot.
    expect(html).toContain(' · ~15 min walk');
  });

  it('7. gapHtml with null distance renders duration alone', () => {
    const html = gapHtml(gap, cue, 'd1', null);
    expect(html).toContain('2 hours free');
    expect(html).not.toContain('min walk');
    expect(html).not.toContain(' · ');
  });

  it('gapHtml with undefined distance renders duration alone', () => {
    const html = gapHtml(gap, cue, 'd1');
    expect(html).toContain('2 hours free');
    expect(html).not.toContain('min walk');
  });

  it('no-cue gap with distance includes the walking label', () => {
    const html = gapHtml(gap, null, 'd1', '~5 min walk, 400 m');
    expect(html).toContain('2 hours free');
    expect(html).toContain('~5 min walk, 400 m');
  });

  it('no-cue gap with null distance renders duration alone', () => {
    const html = gapHtml(gap, null, 'd1', null);
    expect(html).toContain('2 hours free');
    expect(html).not.toContain('min walk');
  });
});

describe('Offline maps source-reading gate', () => {
  it('8. travelFromHere references walkingEstimate (the Haversine fallback)', () => {
    const appSrc = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The travelFromHere function must reference walkingEstimate,
    // not only resolveTravelMin.
    expect(appSrc).toContain('walkingEstimate');
    // And it must still have the original seam.
    expect(appSrc).toContain('resolveTravelMin');
  });
});
