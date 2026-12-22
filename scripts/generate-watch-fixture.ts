// Generates the watch fixture for the Kotlin tests from the same
// fictional Lisbon trip the carried tests/watch.test.ts uses.
// Run with: npx tsx scripts/generate-watch-fixture.ts
// Precedent: scripts/generate-pdf-fixtures.ts

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'node:url';
import { buildWatchPlan, watchFaceAt, type WatchPlan, type WatchFrame } from '../src/core/watch';
import type { Day, Item, Trip } from '../src/core/types';

const ZONE = 'Europe/Lisbon';

const T = (id: string, start: string, end: string): Trip => ({
  id, title: 'Lisbon and Porto', startDate: start, endDate: end, destinations: [],
  createdBy: 'test', createdAtISO: '2026-01-01T00:00:00.000Z',
});
const D = (id: string, tripId: string, date: string): Day => ({
  id, tripId, date, title: '', note: '',
});
function I(id: string, startMin: number | null, title: string, over: Partial<Item> = {}): Item {
  return {
    id, tripId: 't1', dayId: 'd1', kind: 'anchor', title, notes: 'PRIVATE NOTE',
    startMin, endMin: startMin === null ? null : startMin + 60, durationMin: null,
    leaveByBufferMin: null, conditions: null, booking: null, branchId: null,
    branchOptionId: null, status: 'planned', sortOrder: 0, costAmount: 123456,
    costCurrency: 'EUR', createdBy: 'test', visibility: 'private',
    createdAtISO: '2026-01-01T00:00:00.000Z', ...over,
  };
}

interface FixtureInstant {
  label: string;
  nowMs: number;
  expectedPhase: string | null;
  expectedTargetUtc: string | null;
  expectedTargetKind: string | null;
  expectedCurrentTitle: string | null;
  expectedNextTitle: string | null;
}

interface FixtureEntry {
  plan: WatchPlan;
  instants: FixtureInstant[];
}

interface Fixture {
  description: string;
  entries: FixtureEntry[];
}

function frameExpectation(frame: WatchFrame | null): Omit<FixtureInstant, 'label' | 'nowMs'> {
  if (!frame) {
    return {
      expectedPhase: null,
      expectedTargetUtc: null,
      expectedTargetKind: null,
      expectedCurrentTitle: null,
      expectedNextTitle: null,
    };
  }
  return {
    expectedPhase: frame.phase,
    expectedTargetUtc: frame.targetUtc,
    expectedTargetKind: frame.targetKind,
    expectedCurrentTitle: frame.current?.title ?? null,
    expectedNextTitle: frame.next?.title ?? null,
  };
}

// --- Main day fixture (same as tests/watch.test.ts) ---
const trips = [T('t1', '2027-05-13', '2027-05-21')];
const days = [D('d1', 't1', '2027-05-15')];
const items = [I('a', 540, 'Monastery'), I('b', 840, 'Tower', { endMin: 900 })];

// Lisbon is UTC+1 in May, so local 09:00 is 08:00Z.
const at = (hh: number, mm = 0) =>
  Date.parse(`2027-05-15T${String(hh - 1).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`);

const mainPlan = buildWatchPlan(
  trips, days, items, '2027-05-15', '2027-05-15T07:00:00Z', {
    zone: ZONE,
    leaveByMin: (i: Item) => (i.id === 'b' ? 800 : null),
  },
)!;

const mainInstants: FixtureInstant[] = [
  { label: 'before', nowMs: at(8), ...frameExpectation(watchFaceAt(mainPlan, at(8))) },
  { label: 'now (first block)', nowMs: at(9, 30), ...frameExpectation(watchFaceAt(mainPlan, at(9, 30))) },
  { label: 'between', nowMs: at(11), ...frameExpectation(watchFaceAt(mainPlan, at(11))) },
  { label: 'leave', nowMs: at(13, 25), ...frameExpectation(watchFaceAt(mainPlan, at(13, 25))) },
  { label: 'now (second block)', nowMs: at(14, 10), ...frameExpectation(watchFaceAt(mainPlan, at(14, 10))) },
  { label: 'done', nowMs: at(16), ...frameExpectation(watchFaceAt(mainPlan, at(16))) },
  { label: 'outside window (before day)', nowMs: Date.parse('2027-05-14T22:59:00Z'), ...frameExpectation(null) },
  { label: 'outside window (after day)', nowMs: Date.parse('2027-05-15T23:00:00Z'), ...frameExpectation(null) },
];

// --- Spring forward day ---
const springTrips = [T('t1', '2027-03-27', '2027-03-30')];
const springDays = [D('d1', 't1', '2027-03-28')];
const springItems = [I('a', 540, 'Walk')];

const springPlan = buildWatchPlan(
  springTrips, springDays, springItems, '2027-03-28', '2027-03-28T00:00:00Z', { zone: ZONE },
)!;

const springAt = (hh: number, mm = 0) =>
  Date.parse(`2027-03-28T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`);

const springInstants: FixtureInstant[] = [
  { label: 'spring forward before', nowMs: springAt(7), ...frameExpectation(watchFaceAt(springPlan, springAt(7))) },
];

const fixture: Fixture = {
  description: 'Watch fixture generated from the fictional Lisbon trip in tests/watch.test.ts. All data is fictional.',
  entries: [
    { plan: mainPlan, instants: mainInstants },
    { plan: springPlan, instants: springInstants },
  ],
};

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(scriptDir, '..', 'android', 'wear', 'src', 'test', 'resources', 'watch-fixture.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(fixture, null, 2) + '\n');
console.log('Wrote', outPath);
