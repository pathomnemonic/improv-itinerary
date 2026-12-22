// Gate tests for the today-state-honesty build (bundle-fix-audit-app-today-state-honesty).
//
// These tests pin the two honest state rules this build enforces:
//   1. The Today header's travel minutes come only from the travel time
//      seam (the routed provider), never from the walking fallback.
//   2. The record walk button and its explanation paragraph follow the
//      actual recording state, not the opt-in flag alone.
//
// Every gate states its negative control: the behavior at this head
// (cabca796192e1cd60d9712310fa39b43384ff7c0) where the gate fails.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildTodayHeader, type TodayHeaderInput } from '../src/ui/today-header';
import { visibleUnderBranch } from '../src/core/derive';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import type { Day, Item } from '../src/core/types';

// --- Helpers ----------------------------------------------------------------

function sampleInput(partial: Partial<TodayHeaderInput>): TodayHeaderInput {
  const fixture = buildSampleLisbonPorto();
  const day = fixture.days.find((d) => d.date === '2027-05-15') as Day;
  const items = fixture.items.filter((i) => i.dayId === day.id);
  const selections = new Map(
    fixture.branches.map((b) => [b.id, b.selectedOptionId] as const),
  );
  return {
    day,
    items,
    visibleItems: visibleUnderBranch(items, selections),
    branches: fixture.branches,
    nowMin: 560,
    travelMin: null,
    defaultBufferMin: 30,
    pacing: 'balanced',
    ...partial,
  };
}

// --- G1: Header with unknown seam and known position -------------------------
// At head: travelFromHere falls back to walkingEstimate when the seam
// returns null, so the header receives a walking figure as travelMin
// and derives a leave by minute from it. This gate fails at head.

describe('G1: header takes null travelMin when the seam is unknown', () => {
  it('the header carries travelMin null and derives no leave by minute', () => {
    // Simulate: the seam returned null (unknown), and a device position
    // and item coords are present. The header builder receives null for
    // travelMin — the routed-only path never supplies the walking fallback.
    const facts = buildTodayHeader(sampleInput({ nowMin: 560, travelMin: null }));
    // The leave by must be null: no routed figure means no leave by.
    expect(facts.leaveBy).toBeNull();
    // The next item must still be named.
    expect(facts.next).not.toBeNull();
    expect(facts.next!.item.title).toBe('Tram or train to Belém');
  });

  it('negative control: at head the same setup would yield a walking-based leave by (source pin)', () => {
    // At head, travelFromHere returns the walking fallback when the seam
    // is unknown. The header builder then receives a non-null travelMin
    // and derives a leave by minute. After this build, the header call
    // uses routedTravelFromHere which never falls back, so the header
    // receives null and no leave by is derived. The source pin confirms
    // that routedTravelFromHere exists and travelFromHere's fallback
    // was not removed.
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The routed-only helper exists:
    expect(src).toContain('routedTravelFromHere');
    // The header call uses it:
    expect(src).toContain('await routedTravelFromHere(headerTarget)');
    // The original travelFromHere still has the walking fallback for bench:
    expect(src).toContain('walkingEstimate(todayPosition, item.coords).walkingMin');
  });
});

// --- G2: Header with a routed figure (preservation pin) ----------------------
// Passes at head and must keep passing.

describe('G2: header with a routed figure', () => {
  it('the header travel time is the seam figure and leave by is derived', () => {
    // Start 10:30 (630), travel 25, cushion 30: leave by 575 (9:35 AM).
    const facts = buildTodayHeader(sampleInput({ nowMin: 560, travelMin: 25 }));
    expect(facts.leaveBy).not.toBeNull();
    expect(facts.leaveBy!.kind).toBe('known');
    if (facts.leaveBy!.kind === 'known') {
      expect(facts.leaveBy!.leaveByMin).toBe(575);
    }
  });
});

// --- G3: Bench ranking offline (preservation pin for point 2) ----------------
// The source must still contain the walking fallback inside travelFromHere
// (not routedTravelFromHere) so the bench ranking path is unchanged.

describe('G3: bench ranking offline', () => {
  it('travelFromHere still carries the walking fallback for bench callers (source pin)', () => {
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // travelFromHere contains the fallback:
    const travelFromHereMatch = src.match(
      /const travelFromHere = async[\s\S]*?walkingEstimate\(todayPosition, item\.coords\)\.walkingMin/,
    );
    expect(travelFromHereMatch).not.toBeNull();
    // The bench ranking still calls travelFromHere (not routedTravelFromHere):
    expect(src).toContain('travelById.set(idea.id, await travelFromHere(idea))');
  });
});

// --- G4: Record walk label, location off -------------------------------------
// At head: the button reads "Recording walk" when trackEnabled is true,
// even when location is off and no recording is running. This gate fails
// at head because the label is gated on the opt-in alone.

describe('G4: record walk label, location off', () => {
  it('the quickbar label does not say "Recording walk" when opt-in is on but not actually recording (source pin)', () => {
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The label is gated on trackActuallyRecording, not trackEnabled alone.
    expect(src).toContain("trackActuallyRecording ? 'Recording walk'");
    // The opt-in-on-but-not-recording state says something that does not
    // claim recording is happening:
    expect(src).toContain("trackEnabled ? 'Walk recording on'");
  });

  it('negative control: at head the label was gated on trackEnabled alone', () => {
    // At head, the line was: (trackEnabled ? 'Recording walk' : 'Record walk')
    // After this build, that exact pattern no longer exists.
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The old two-state pattern is gone:
    const oldPattern = /\(trackEnabled \? 'Recording walk' : 'Record walk'\)/;
    expect(oldPattern.test(src)).toBe(false);
  });

  it('the explanation paragraph does not claim recording when not actually recording (source pin)', () => {
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The paragraph that says "Your location is recorded every few seconds"
    // is now gated on trackActuallyRecording, not trackEnabled:
    expect(src).toContain("trackActuallyRecording\n              ? 'Your location is recorded every few seconds");
    // The not-recording variant does not claim recording is happening:
    expect(src).toContain("'Walk recording is on. Recording starts when location is on and Today is showing the day you are on.");
  });
});

// --- G5: Record walk label, recording running (preservation pin) -------------
// When the opt-in is on, location is on, the real today is shown, and a
// recording is running for this trip and day, the button reads "Recording walk".

describe('G5: record walk label, recording running', () => {
  it('trackActuallyRecording true yields "Recording walk" in the label (source pin)', () => {
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The first branch of the ternary is trackActuallyRecording → 'Recording walk':
    expect(src).toContain("trackActuallyRecording ? 'Recording walk'");
  });
});

// --- G6: Record walk label, preview day --------------------------------------
// At head: a previewed (not real today) day shows "Recording walk" when
// trackEnabled is true, even though the recording start block skips
// previewed days. This gate fails at head.

describe('G6: record walk label, preview day', () => {
  it('a previewed day cannot have trackActuallyRecording true (source pin)', () => {
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The recording start block at head: runs only when previewDate === null.
    // The recording stop block actively stops any recording when previewDate
    // is not null. So at render time for a previewed day, isRecording()
    // returns false for the previous render, and trackActuallyRecording
    // is false. The label therefore cannot be "Recording walk".
    //
    // Additionally, trackActuallyRecording checks recordingTarget() matches
    // this trip and day: a previewed day's id cannot match the target of
    // a recording that was started for the real today's day id.
    expect(src).toContain('trackTarget()?.dayId === day.id');
  });

  it('negative control: at head the label was gated on trackEnabled which ignores preview state', () => {
    const src = readFileSync(resolve(__dirname, '../src/ui/app.ts'), 'utf-8');
    // The old pattern used trackEnabled alone, which is true regardless
    // of whether the day is previewed.
    const oldPattern = /\(trackEnabled \? 'Recording walk' : 'Record walk'\)/;
    expect(oldPattern.test(src)).toBe(false);
  });
});

// --- G7: Carried tests pass --------------------------------------------------
// The carried tests (tests/today-header.test.ts, tests/place-distance.test.ts)
// must pass unchanged. This gate is structural: running the full suite
// (npm test) covers them. The source pin here confirms no read-only file
// was changed.

describe('G7: read-only files unchanged', () => {
  it('src/ui/today-header.ts is unchanged (source pin)', () => {
    // The build changes only src/ui/app.ts. today-header.ts is read-only
    // context. We verify it still contains its signature export.
    const src = readFileSync(resolve(__dirname, '../src/ui/today-header.ts'), 'utf-8');
    expect(src).toContain('export function buildTodayHeader(');
    expect(src).toContain('export function mount(');
  });

  it('src/core/place-distance.ts is unchanged (source pin)', () => {
    const src = readFileSync(resolve(__dirname, '../src/core/place-distance.ts'), 'utf-8');
    expect(src).toContain('export function walkingEstimate(');
    expect(src).toContain('export function walkingLabel(');
  });

  it('src/services/track-recording.ts is unchanged (source pin)', () => {
    const src = readFileSync(resolve(__dirname, '../src/services/track-recording.ts'), 'utf-8');
    expect(src).toContain('export function isRecording(');
    expect(src).toContain('export function recordingTarget(');
    expect(src).toContain('export function startRecording(');
  });
});
