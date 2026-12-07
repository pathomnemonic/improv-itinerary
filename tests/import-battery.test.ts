// Runs the import path against every fixture in the battery and
// compares each result with what the fixture says it should produce.
// A miss is a fix item: it is listed in KNOWN_MISSES until fixed, and
// the test fails both when a fixture misses without being listed and
// when a listed miss starts passing (so the list only ever shrinks).

import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import { emlToText, looksLikeEml } from '../src/parse/eml';
import { parseIcs } from '../src/parse/ics';
import { IMPORT_BATTERY, type BatteryExpect, type BatteryFixture } from './fixtures/import-battery';

const KNOWN_MISSES = new Set<string>(['air-fr', 'air-ja', 'air-pdf-columns', 'hotel-de', 'rail-en', 'rail-de', 'rail-nl', 'ferry-en', 'bus-en', 'event-ticket']);

function run(fixture: BatteryFixture): Array<{ kind: string; row: Record<string, unknown> }> {
  let text = fixture.text;
  if (/^BEGIN:VCALENDAR/m.test(text)) {
    return parseIcs(text).events.map((e) => ({ kind: 'ics', row: e as unknown as Record<string, unknown> }));
  }
  if (looksLikeEml(text)) text = emlToText(text);
  return parseTier1(text).bookings.map((b) => ({ kind: b.kind, row: b as unknown as Record<string, unknown> }));
}

function miss(fixture: BatteryFixture, want: BatteryExpect, got: Array<{ kind: string; row: Record<string, unknown> }>): string | null {
  const ofKind = got.filter((g) => g.kind === want.kind);
  if (ofKind.length !== (want.count ?? 1)) {
    return 'expected ' + (want.count ?? 1) + ' ' + want.kind + ', got ' + ofKind.length;
  }
  const first = ofKind[0].row;
  for (const [key, value] of Object.entries(want.fields)) {
    if (first[key] !== value) return key + ': expected ' + JSON.stringify(value) + ', got ' + JSON.stringify(first[key]);
  }
  return null;
}

describe('import format battery', () => {
  it('has unique ids and covers every format and several languages', () => {
    const ids = IMPORT_BATTERY.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(IMPORT_BATTERY.map((f) => f.language)).size).toBeGreaterThanOrEqual(7);
    for (const format of ['airline email', 'hotel email', 'rail booking', 'ferry booking', 'bus booking', 'event ticket', 'calendar invite', 'saved email', 'PDF ticket text', 'pasted plain text']) {
      expect(IMPORT_BATTERY.some((f) => f.format === format), format).toBe(true);
    }
  });

  const misses: string[] = [];
  for (const fixture of IMPORT_BATTERY) {
    const got = run(fixture);
    const problems = fixture.expect.map((w) => miss(fixture, w, got)).filter((m): m is string => m !== null);
    if (problems.length > 0) misses.push(fixture.id + ' [' + fixture.format + ', ' + fixture.language + ']: ' + problems.join('; '));
  }

  it('every fixture parses as its expected result, except the listed fix items', () => {
    const missedIds = misses.map((m) => m.split(' ')[0]);
    const unlisted = missedIds.filter((id) => !KNOWN_MISSES.has(id));
    const fixed = [...KNOWN_MISSES].filter((id) => !missedIds.includes(id));
    if (process.env.BATTERY_REPORT) console.log('\nBATTERY MISSES\n' + misses.join('\n'));
    expect({ unlisted: misses.filter((m) => unlisted.includes(m.split(' ')[0])), fixed }).toEqual({ unlisted: [], fixed: [] });
  });
});
