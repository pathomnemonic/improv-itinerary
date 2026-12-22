// Audit spot fixes 11: the fix on the spot items from the whole tree
// audit settlement for slice 66. The pins here cover S66-1 (the
// National Tile Museum's bare "closed" hours record). The other
// item's gate lives where its settlement names it: S66-2 (the
// family readiness stale suffix naming the seed date as what it
// is, "info last written") is pinned by the moved stale title pin
// in tests/readiness-families-gen.test.ts, and the entry rules
// generator's "; rule last checked " over verifiedAt is untouched.
// S66-1: src/data/place-hours.ts no longer carries the
// lis-tile-museum record, whose openingHours was the bare tag
// "closed" — not a schedule, carrying no date and never aging
// out, yet rendered by the overlay as 'Closed today' on every
// viewed day with the same confidence as an evaluated schedule.
// The candidate now carries no hours and shows no hours line
// anywhere, the file's own stated honest state for a place with
// no usable tag. The generator (tools/enrich-place-hours.mjs,
// and round 2 beside it) now skips bare state only values
// ("closed", "off", "open": a value with no time range in it) so
// a regeneration does not restore one; the tools run main() on
// load and are not importable here, so that half is gated by
// read, and the data half is pinned below. The parser's handling
// of the literal tag is a deliberate tested choice and stays:
// tests/place-hours.test.ts pins placeHoursLabel on a synthetic
// candidate carrying 'closed', not on this record, and is
// untouched. Each pin fails on the pre fix tree (negative
// controls run at settlement).

import { describe, expect, it } from 'vitest';

import { PLACE_HOURS } from '../src/data/place-hours';
import { PLACE_CANDIDATES } from '../src/data/places';

const BARE_STATE_ONLY = new Set(['closed', 'off', 'open']);

describe('audit spot fixes 11 — S66-1: no bare state only hours record', () => {
  it('the National Tile Museum has no hours record', () => {
    expect(PLACE_HOURS['lis-tile-museum']).toBeUndefined();
  });

  it('the National Tile Museum candidate carries no hours and no OSM reference', () => {
    const candidate = PLACE_CANDIDATES.find((c) => c.id === 'lis-tile-museum');
    expect(candidate).toBeDefined();
    expect(candidate!.openingHours).toBeUndefined();
    expect(candidate!.osmRef).toBeUndefined();
  });

  it('no hours record anywhere carries a bare state only value', () => {
    for (const [id, record] of Object.entries(PLACE_HOURS)) {
      expect(
        BARE_STATE_ONLY.has(record.openingHours.trim().toLowerCase()),
        id,
      ).toBe(false);
    }
  });
});
