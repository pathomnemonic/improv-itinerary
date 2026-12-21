// Voice guidance announcer: given the follow state and what was last
// announced, decides the next utterance as plain data. Never speaks;
// never touches the platform. Testable without a device.

import { instruction, distanceWords, type Follow } from './navigation';
import type { RouteStep } from '../services/day-route';

/** The distance in metres at which the approach announcement fires. */
export const APPROACH_THRESHOLD_M = 30;

// 30 metres is one short city block: close enough that the traveler
// is about to act, far enough that they have time to look up from the
// phone. It is the same order as the ARRIVE_M (25 m) threshold, so
// the approach fires before arrival, and it matches the kind of
// distance a walking traveler covers in about 20 seconds at a normal
// pace (1.4 m/s × 20 s ≈ 28 m).

export interface AnnouncerState {
  /** The step index whose approach utterance was last spoken, or -1. */
  approachedStep: number;
  /** The step index whose at-turn utterance was last spoken, or -1. */
  atStep: number;
  /** Whether the arrival utterance has been spoken. */
  arrivedSpoken: boolean;
  /** Whether the current off-route episode has been announced.
   *  Resets to false when the traveler returns on route. */
  offRouteSpoken: boolean;
  /** Whether the traveler was off route on the previous update. */
  wasOffRoute: boolean;
}

export function initialAnnouncerState(): AnnouncerState {
  return {
    approachedStep: -1,
    atStep: -1,
    arrivedSpoken: false,
    offRouteSpoken: false,
    wasOffRoute: false,
  };
}

export interface AnnouncerResult {
  utterance: string | null;
  state: AnnouncerState;
}

/**
 * Given the current follow state, the route steps, the off-route
 * verdict, and what was last announced, returns the next utterance
 * (or null) and the updated announcer state.
 *
 * Rules, in priority order:
 * 1. Arrival: spoken once.
 * 2. Off route: spoken once per episode (resets when back on route).
 * 3. Approach: when toStepM <= APPROACH_THRESHOLD_M for a step not
 *    yet approach-announced.
 * 4. At turn: when toStepM reaches 0 (or the step index advances
 *    past a step) for a step not yet at-turn-announced.
 *
 * Repeated follow updates inside the same state produce no utterance.
 */
export function announce(
  follow: Follow | null,
  steps: readonly RouteStep[],
  offRoute: boolean,
  prev: AnnouncerState,
): AnnouncerResult {
  const next: AnnouncerState = { ...prev };

  if (!follow) return { utterance: null, state: next };

  // Track off-route episode reset.
  if (!offRoute && prev.wasOffRoute) {
    // Traveler is back on route: reset for the next episode.
    next.offRouteSpoken = false;
  }
  next.wasOffRoute = offRoute;

  // 1. Arrival
  if (follow.arrived && !prev.arrivedSpoken) {
    next.arrivedSpoken = true;
    return { utterance: 'You have arrived.', state: next };
  }

  // 2. Off route (once per episode)
  if (offRoute && !next.offRouteSpoken) {
    next.offRouteSpoken = true;
    return { utterance: 'You look off the route. Walk back toward the line on the map.', state: next };
  }

  // 3 & 4. Turn announcements
  const idx = follow.stepIndex;
  const step = steps[idx];
  if (!step) return { utterance: null, state: next };

  const text = instruction(step);

  // At turn: toStepM effectively zero (within 5 m to avoid float issues)
  if (follow.toStepM <= 5 && prev.atStep !== idx) {
    next.atStep = idx;
    next.approachedStep = idx; // also counts as approached
    return { utterance: text, state: next };
  }

  // Approach
  if (follow.toStepM <= APPROACH_THRESHOLD_M && prev.approachedStep !== idx) {
    next.approachedStep = idx;
    return { utterance: 'In ' + distanceWords(follow.toStepM) + ', ' + text.charAt(0).toLowerCase() + text.slice(1), state: next };
  }

  return { utterance: null, state: next };
}
