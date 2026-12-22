import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { utcToLocalInZone } from '../src/core/tz';

// Regression tests for fix/today-repick-zone-date (code pass 2,
// slice 40, GPT finding 7, confirmed): renderToday re read the date
// and the minutes in different zones. The block's own comment
// promises the day, the date, and the minute are all re read in the
// place zone, but the date was computed in the PROVISIONAL day's
// zone while the minutes were taken from the FINAL day's zone after
// the repick. When the repick crosses to a day in a different zone
// near midnight, day.date === today (which gates the behind card,
// the alert dispatch, and the header state) compared a date from
// the wrong frame.
//
// The fix recomputes the date in the final day's zone after the
// repick, before deriving the minutes. The full renderToday mount
// is not reachable in this suite (no DOM pattern for a full Today
// render, the same limit app-wiring and app-shell-defects record),
// so the wiring is pinned at the source segment, and the zone math
// the fix relies on is exercised through the real core/tz helper
// with an instant where the two frames genuinely disagree.

const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');

// The renderToday segment from its signature to the first read that
// consumes the picked day's branches.
const renderTodayAt = appSource.indexOf('private async renderToday');
const todaySegment = appSource.slice(
  renderTodayAt,
  appSource.indexOf('const branches = await this.repo.listBranches(day.id);', renderTodayAt),
);

describe('renderToday date and minutes share one zone frame after the repick', () => {
  it('declares the provisional date with let, so the repick can correct it', () => {
    expect(todaySegment).toContain(
      'let today = provisionalLocal ? provisionalLocal.dateIso : todayIso();',
    );
    expect(todaySegment).not.toContain(
      'const today = provisionalLocal ? provisionalLocal.dateIso : todayIso();',
    );
  });

  it('recomputes the date in the final day zone after the repick, before the minutes', () => {
    const repickAt = todaySegment.indexOf('const repicked = pickDay(today);');
    const placeLocalAt = todaySegment.indexOf(
      'const placeLocal = dayZone ? utcToLocalInZone(dayZone, instant) : null;',
    );
    const recomputeAt = todaySegment.indexOf(
      'today = placeLocal ? placeLocal.dateIso : todayIso();',
    );
    const nowAt = todaySegment.indexOf(
      'const now = placeLocal ? placeLocal.minutes : nowMinutes();',
    );
    expect(repickAt).toBeGreaterThanOrEqual(0);
    expect(placeLocalAt).toBeGreaterThan(repickAt);
    // The recompute reads the FINAL day's placeLocal, so it must sit
    // after placeLocal is derived and before now is taken from it.
    expect(recomputeAt).toBeGreaterThan(placeLocalAt);
    expect(nowAt).toBeGreaterThan(recomputeAt);
    // Exactly one recompute: a second one could reintroduce a
    // different frame downstream.
    expect(todaySegment.split('today = placeLocal ? placeLocal.dateIso : todayIso();'))
      .toHaveLength(2);
  });
});

describe('the zone frames the defect needs genuinely disagree near midnight', () => {
  // 03:30 UTC on Jun 15 2027: still Jun 14 late evening in New York,
  // already Jun 15 afternoon in Auckland. A trip whose provisional
  // day sits in the New York frame and whose repicked day sits in
  // the Auckland frame is exactly the boundary case.
  const instant = new Date('2027-06-15T03:30:00Z');

  it('the provisional and final zones give different dates for one instant', () => {
    const provisional = utcToLocalInZone('America/New_York', instant);
    const final = utcToLocalInZone('Pacific/Auckland', instant);
    expect(provisional).not.toBeNull();
    expect(final).not.toBeNull();
    expect(provisional!.dateIso).toBe('2027-06-14');
    expect(provisional!.minutes).toBe(23 * 60 + 30);
    expect(final!.dateIso).toBe('2027-06-15');
    expect(final!.minutes).toBe(15 * 60 + 30);
    expect(provisional!.dateIso).not.toBe(final!.dateIso);
  });

  it('the fixed derivation takes the date and the minutes from the final frame together', () => {
    // The sequence renderToday now runs, on the real helper: the
    // provisional frame names a first date, the repick moves to the
    // final day, and the date is recomputed from the SAME
    // placeLocal the minutes come from, so the pair can never split
    // across frames the way the defect split them.
    const provisionalLocal = utcToLocalInZone('America/New_York', instant);
    const provisionalToday = provisionalLocal!.dateIso;
    const placeLocal = utcToLocalInZone('Pacific/Auckland', instant);
    const today = placeLocal!.dateIso;
    const now = placeLocal!.minutes;
    expect(provisionalToday).toBe('2027-06-14');
    // The final day's own date is the Auckland date; the corrected
    // today matches it, so day.date === today holds for the day
    // actually rendered.
    expect(today).toBe('2027-06-15');
    expect(now).toBe(15 * 60 + 30);
  });

  it('an unresolvable final zone yields no local reading, so the device frame fallback stands', () => {
    // The recompute line's other branch: placeLocal null falls back
    // to todayIso(), the same fallback the provisional read uses.
    expect(utcToLocalInZone('Not/AZone', instant)).toBeNull();
  });
});

// M10 (debug pass Dec 20): two adjacent days about 22 hours apart in zone
// give no day whose own place clock reads that day's date. There is no
// loop, because the pick runs once and then reads the final zone; the rule
// is that the day stays and the header reads "not today" for it, which is
// true in its own place.
describe('M10: zones about 22 hours apart settle without a loop', () => {
  it('the instant reads Jun 15 in Auckland and Jun 14 in Honolulu, so neither day is today', () => {
    const instant = '2027-06-15T03:30:00Z';
    expect(utcToLocalInZone('Pacific/Auckland', instant)?.dateIso).toBe('2027-06-15');
    expect(utcToLocalInZone('Pacific/Honolulu', instant)?.dateIso).toBe('2027-06-14');
  });

  it('renderToday repicks once and never loops', () => {
    expect(todaySegment.match(/pickDay\(today\)/g)?.length).toBe(1);
    expect(todaySegment).not.toMatch(/while\s*\(/);
  });
});
