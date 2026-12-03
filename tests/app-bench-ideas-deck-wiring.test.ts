import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Wiring pins for fix/bench-ideas-deck-placement.
 *
 * The defect: the journey's gap clouds advertise the day's unplaced
 * bench ideas and their Ideas action scrolls to #today-decks, but the
 * only decks mounted there were the per branch decks, whose
 * candidates are the branch's own options. The advertised ideas could
 * never be placed from the surface the action points at.
 *
 * The full renderToday mount is not reachable in the node test suite
 * (no DOM), so the mount itself is pinned here at the source seam,
 * in the style of tests/a11y-blockers.test.ts. The behavior the mount
 * relies on (the bench filter, the largest gap, fitting candidates,
 * the promotion shape) is covered by
 * tests/app-bench-ideas-deck.test.ts. Every pin in this file fails
 * on master without the fix.
 */

const app = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');

// The decks mount: from the #today-decks lookup to the end of its
// block (the Tomorrow's pack comment that follows it).
const decksStart = app.indexOf("const decksEl = this.root.querySelector('#today-decks');");
const decksEnd = app.indexOf("// Tomorrow's pack", decksStart);
const decks = app.slice(decksStart, decksEnd);

describe('bench ideas deck wiring in renderToday', () => {
  it('the decks block exists and is sliced whole', () => {
    expect(decksStart).toBeGreaterThan(-1);
    expect(decksEnd).toBeGreaterThan(decksStart);
    expect(decks).toContain('branchDeckInput(items, branch)');
  });

  it('a bench ideas deck is mounted in #today-decks, after the branch decks', () => {
    const benchDeckAt = decks.indexOf("slotLabel: 'Ideas for open time'");
    expect(benchDeckAt).toBeGreaterThan(-1);
    expect(benchDeckAt).toBeGreaterThan(decks.indexOf('branchDeckInput(items, branch)'));
    expect(decks).toContain('mountSwapDeck(benchSlot, {');
  });

  it('the deck candidates are the bench ideas list, with the synthetic home base candidate filtered out', () => {
    expect(decks).toContain(
      "const deckBenchIdeas = benchIdeas.filter((i) => !i.id.endsWith('#home-base'));",
    );
    expect(decks).toContain('candidates: deckBenchIdeas');
    expect(decks).toContain('if (deckBenchIdeas.length > 0) {');
  });

  it('the deck gap is the day largest gap, with the 60 minute fallback', () => {
    expect(decks).toContain('const bestGap = benchRankingGap(gaps);');
    expect(decks).toContain('const benchGapMinutes = bestGap ? bestGap.minutes : 60;');
    expect(decks).toContain('gapMinutes: benchGapMinutes');
  });

  it('placing from the deck promotes the idea to an anchor and logs it', () => {
    expect(decks).toContain("kind: 'anchor',");
    expect(decks).toContain('await this.repo.saveItem(placed);');
    expect(decks).toContain("'Placed from the bench ideas deck'");
    expect(decks).toContain('candidate.durationMin ?? DEFAULT_BENCH_DURATION_MIN');
  });

  it('the journey gapIdeas and the deck read the same benchIdeas list', () => {
    // benchIdeas is declared before the journey mount, assigned
    // inside it, and still in scope when the decks mount reads it.
    const declaredAt = app.indexOf('let benchIdeas: Item[] = [];');
    const journeyAt = app.indexOf("const journeyEl = this.root.querySelector('#today-journey');");
    expect(declaredAt).toBeGreaterThan(-1);
    expect(declaredAt).toBeLessThan(journeyAt);
    expect(journeyAt).toBeLessThan(decksStart);
    expect(app).toContain('gapIdeas: benchIdeas');
  });

  it('DEFAULT_BENCH_DURATION_MIN is imported from core/bench', () => {
    expect(app).toContain(
      "import { benchRankingGap, DEFAULT_BENCH_DURATION_MIN, rankBench, stayForDay, type BenchContext } from '../core/bench';",
    );
  });
});
