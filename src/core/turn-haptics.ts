// Haptic maps: walking directions you can feel with the phone in a pocket. Given the same
// follow state the voice guide reads, decides which word of the haptic language to play, once
// per moment. Never touches the platform; the caller plays the word.
//   approach (about 40 m out): a single tick, "a turn is coming"
//   at the turn (about 15 m out): turnLeft, turnRight or turnAround
//   off route: warning, once per episode
//   arrived: arrival, once
// Straight-on steps stay silent: the point is that a buzz always means act.

import type { Follow } from './navigation';
import type { HapticName } from './haptic-language';
import type { RouteStep } from '../services/day-route';

export const HAPTIC_APPROACH_M = 40;
export const HAPTIC_TURN_M = 15;

export interface TurnHapticState {
  approachedStep: number;
  actedStep: number;
  arrived: boolean;
  offSpoken: boolean;
}

export function initialTurnHapticState(): TurnHapticState {
  return { approachedStep: -1, actedStep: -1, arrived: false, offSpoken: false };
}

/** Which turn word a manoeuvre earns, or null when it needs no action. */
export function turnWordFor(step: RouteStep): HapticName | null {
  const m = (step.modifier ?? '').toLowerCase();
  if (m === 'uturn') return 'turnAround';
  if (m.includes('left')) return 'turnLeft';
  if (m.includes('right')) return 'turnRight';
  return null;
}

export function turnHaptic(
  follow: Follow | null,
  steps: readonly RouteStep[],
  offRoute: boolean,
  prev: TurnHapticState,
): { name: HapticName | null; state: TurnHapticState } {
  const next = { ...prev };
  if (!follow) return { name: null, state: next };
  if (!offRoute) next.offSpoken = false;
  if (follow.arrived && !prev.arrived) {
    next.arrived = true;
    return { name: 'arrival', state: next };
  }
  if (follow.arrived) return { name: null, state: next };
  if (offRoute) {
    if (next.offSpoken) return { name: null, state: next };
    next.offSpoken = true;
    return { name: 'warning', state: next };
  }
  const i = follow.stepIndex;
  const word = steps[i] ? turnWordFor(steps[i]) : null;
  if (!word) return { name: null, state: next };
  if (follow.toStepM <= HAPTIC_TURN_M && prev.actedStep < i) {
    next.actedStep = i;
    next.approachedStep = Math.max(next.approachedStep, i);
    return { name: word, state: next };
  }
  if (follow.toStepM <= HAPTIC_APPROACH_M && follow.toStepM > HAPTIC_TURN_M && prev.approachedStep < i) {
    next.approachedStep = i;
    return { name: 'tick', state: next };
  }
  return { name: null, state: next };
}
