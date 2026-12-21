// One small haptic vocabulary, so a buzz means something before you look.
//   done     one firm press: something finished
//   warning  two sharp presses: look at this
//   arrival  rising tick, tick, press: you have arrived
//   leaveNow three firm presses: go now
// Walking directions are felt with the phone in a pocket (core/turn-haptics.ts):
//   turnLeft   a slow double press: da ... da
//   turnRight  a quick light flutter of three: ta-ta-ta
//   turnAround a rising press, press, heavy: a U turn
// An off route walk reuses warning, and arriving reuses arrival.
// A step is an impact strength and the pause before it, in milliseconds.
export type HapticName = 'tick' | 'done' | 'warning' | 'arrival' | 'leaveNow' | 'turnLeft' | 'turnRight' | 'turnAround';
export type Strength = 'light' | 'medium' | 'heavy';
export interface HapticStep {
  strength: Strength;
  waitMs: number;
}

export const HAPTIC_LANGUAGE: Record<HapticName, HapticStep[]> = {
  tick: [{ strength: 'light', waitMs: 0 }],
  done: [{ strength: 'medium', waitMs: 0 }],
  warning: [{ strength: 'heavy', waitMs: 0 }, { strength: 'heavy', waitMs: 110 }],
  arrival: [{ strength: 'light', waitMs: 0 }, { strength: 'light', waitMs: 90 }, { strength: 'medium', waitMs: 90 }],
  leaveNow: [{ strength: 'heavy', waitMs: 0 }, { strength: 'heavy', waitMs: 140 }, { strength: 'heavy', waitMs: 140 }],
  turnLeft: [{ strength: 'medium', waitMs: 0 }, { strength: 'medium', waitMs: 320 }],
  turnRight: [{ strength: 'light', waitMs: 0 }, { strength: 'light', waitMs: 70 }, { strength: 'light', waitMs: 70 }],
  turnAround: [{ strength: 'light', waitMs: 0 }, { strength: 'medium', waitMs: 100 }, { strength: 'heavy', waitMs: 100 }],
};

const BUZZ_MS: Record<Strength, number> = { light: 8, medium: 16, heavy: 30 };

/** The same pattern as a navigator.vibrate array (buzz, pause, buzz ...) for browsers that have it. */
export function vibratePattern(name: HapticName): number[] {
  const out: number[] = [];
  for (const s of HAPTIC_LANGUAGE[name]) {
    if (out.length) out.push(s.waitMs);
    out.push(BUZZ_MS[s.strength]);
  }
  return out;
}
