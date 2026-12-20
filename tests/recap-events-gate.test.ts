import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Source-reading gate for FV-08: the Today recap call in src/ui/app.ts
// must pass events: [] to buildDayRecap. The B(a) fix prevents raw
// event log lines from reaching the evening recap card. This gate pins
// the fix so that a future edit cannot silently revert it.
//
// The Album buildDayRecap call (in the album build block, not the
// #today-recap block) legitimately passes the real fetched events.
// That call is exempt because buildDayRecap reads its events input
// only to derive two numeric counts (swaps and benchPromotions via
// countSwaps and countBenchPromotions in core/heuristics.ts). No
// field of the returned DayRecap carries event text, an event message,
// or a log line, so the Album call cannot leak raw event content into
// rendered output. The gate below is scoped to the #today-recap block
// so the Album call does not trip it.

describe('FV-08: Today recap call passes events: [] to buildDayRecap', () => {
  const src = readFileSync(join(__dirname, '..', 'src', 'ui', 'app.ts'), 'utf8');

  it('the #today-recap block contains a buildDayRecap call with events: []', () => {
    // Locate the #today-recap block by its unique selector string.
    const marker = `querySelector('#today-recap')`;
    const markerIndex = src.indexOf(marker);
    expect(markerIndex).toBeGreaterThan(-1);

    // Extract a window from the marker forward that covers the
    // buildDayRecap call (the call is within ~400 characters of the
    // marker in the current source; 800 gives comfortable margin).
    const window = src.slice(markerIndex, markerIndex + 800);

    // The buildDayRecap call in this block must pass events: [].
    expect(window).toContain('buildDayRecap(');
    expect(window).toContain('events: [],');
  });

  it('the events: [] literal appears between the querySelector and the recap photo block', () => {
    // Tighter structural pin: the events: [] must appear after the
    // #today-recap selector and before the recapPhotoUrls declaration
    // that immediately follows the buildDayRecap call in this block.
    const markerIndex = src.indexOf(`querySelector('#today-recap')`);
    const photoUrlsIndex = src.indexOf('const recapPhotoUrls', markerIndex);
    expect(photoUrlsIndex).toBeGreaterThan(markerIndex);

    const block = src.slice(markerIndex, photoUrlsIndex);
    expect(block).toContain('events: [],');
  });

  it('negative control: the block does not pass events without the empty literal', () => {
    // Inside the #today-recap block window, every "events" key in a
    // buildDayRecap call must be followed by ": []". If someone
    // changes it to pass the fetched events variable, this fails.
    const markerIndex = src.indexOf(`querySelector('#today-recap')`);
    const photoUrlsIndex = src.indexOf('const recapPhotoUrls', markerIndex);
    const block = src.slice(markerIndex, photoUrlsIndex);

    // Find the buildDayRecap call and extract its argument object.
    const callStart = block.indexOf('buildDayRecap(');
    expect(callStart).toBeGreaterThan(-1);
    const argBlock = block.slice(callStart, block.indexOf('});', callStart) + 2);

    // The events property in that call must be exactly "events: []".
    const eventsMatch = argBlock.match(/events:\s*([^\s,]+)/);
    expect(eventsMatch).not.toBeNull();
    expect(eventsMatch![1]).toBe('[]');
  });
});

describe('FV-08: recap.ts events input is used only for derived counts', () => {
  const src = readFileSync(join(__dirname, '..', 'src', 'core', 'recap.ts'), 'utf8');

  it('buildDayRecap destructures events and uses it only in the dayEvents filter', () => {
    // The events parameter must appear in exactly these usages inside
    // buildDayRecap: the destructure, and the dayEvents filter. No
    // other reference to `events` should appear between the function
    // signature and the return statement.
    const fnStart = src.indexOf('export function buildDayRecap(');
    expect(fnStart).toBeGreaterThan(-1);
    const fnBody = src.slice(fnStart, src.indexOf('\nexport ', fnStart + 1));

    // Count occurrences of the word "events" as a standalone token.
    const matches = fnBody.match(/\bevents\b/g) ?? [];
    // Expected: (1) the destructure "events" from input, (2) the
    // events.filter call for dayEvents. That is 2 occurrences. (The
    // signature takes input: DayRecapInput and carries no "events"
    // token of its own.)
    // If a new use appears, this count changes and the test fails.
    expect(matches.length).toBe(2);
  });
});
