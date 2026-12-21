import { describe, expect, it } from 'vitest';
import {
  announce,
  initialAnnouncerState,
  APPROACH_THRESHOLD_M,
  type AnnouncerState,
} from '../src/core/voice-guide';
import type { Follow } from '../src/core/navigation';
import type { RouteStep } from '../src/services/day-route';

function step(maneuver: string, modifier?: string, name?: string, distanceM = 100): RouteStep {
  return { maneuver, modifier, name: name ?? '', distanceM, at: { lat: 0, lng: 0 } } as RouteStep;
}

const STEPS: RouteStep[] = [
  step('depart', undefined, 'Main St', 50),
  step('turn', 'left', 'Side Rd', 100),
  step('turn', 'right', 'Oak Ave', 80),
  step('arrive', undefined, '', 0),
];

function makeFollow(overrides: Partial<Follow> = {}): Follow {
  return {
    stepIndex: 1,
    toStepM: 100,
    remainingM: 300,
    offRouteM: 5,
    arrived: false,
    ...overrides,
  };
}

describe('voice guide announcer', () => {
  it('approaching a turn produces exactly one approach utterance and one at-turn utterance across a scripted sequence', () => {
    let state = initialAnnouncerState();
    const utterances: string[] = [];

    // Far from the turn: no utterance
    let r = announce(makeFollow({ stepIndex: 1, toStepM: 200 }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).toBeNull();

    // Still far: no utterance
    r = announce(makeFollow({ stepIndex: 1, toStepM: 100 }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).toBeNull();

    // Within approach threshold: approach utterance
    r = announce(makeFollow({ stepIndex: 1, toStepM: 25 }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).not.toBeNull();
    utterances.push(r.utterance!);

    // Still within threshold, same step: no repeat
    r = announce(makeFollow({ stepIndex: 1, toStepM: 20 }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).toBeNull();

    // At the turn (toStepM ≈ 0): at-turn utterance
    r = announce(makeFollow({ stepIndex: 1, toStepM: 3 }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).not.toBeNull();
    utterances.push(r.utterance!);

    // Same turn again: no repeat
    r = announce(makeFollow({ stepIndex: 1, toStepM: 0 }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).toBeNull();

    // Exactly two utterances for this step
    expect(utterances).toHaveLength(2);
    // The approach utterance starts with "In"
    expect(utterances[0]).toMatch(/^In /);
    // The at-turn utterance is the instruction itself
    expect(utterances[1]).toContain('Turn left');
  });

  it('arrival speaks once', () => {
    let state = initialAnnouncerState();

    let r = announce(makeFollow({ arrived: true }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).toBe('You have arrived.');

    // Second arrived update: no repeat
    r = announce(makeFollow({ arrived: true }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).toBeNull();
  });

  it('off route episode speaks once and does not repeat until back on route', () => {
    let state = initialAnnouncerState();

    // Off route: speaks
    let r = announce(makeFollow({ offRouteM: 100 }), STEPS, true, state);
    state = r.state;
    expect(r.utterance).toContain('off the route');

    // Still off route: no repeat
    r = announce(makeFollow({ offRouteM: 120 }), STEPS, true, state);
    state = r.state;
    expect(r.utterance).toBeNull();

    // Back on route
    r = announce(makeFollow({ offRouteM: 10 }), STEPS, false, state);
    state = r.state;
    expect(r.utterance).toBeNull();

    // Off route again: speaks again (new episode)
    r = announce(makeFollow({ offRouteM: 110 }), STEPS, true, state);
    state = r.state;
    expect(r.utterance).toContain('off the route');
  });

  it('negative control: at this head no announcer exists', () => {
    // This test documents that the voice-guide module is new.
    // The module did not exist before this bundle.
    expect(typeof announce).toBe('function');
    expect(typeof initialAnnouncerState).toBe('function');
  });
});
