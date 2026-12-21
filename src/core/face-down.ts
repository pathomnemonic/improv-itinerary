// Face-down detection from accelerometer samples. A phone laid screen down on a
// table reads gravity pushing the screen side (z strongly negative) and little
// sideways tilt. Held that long enough, the screen goes quiet for now; turning
// it back over brings everything back. Nothing is stored.
import type { Sample } from './shake';

export interface FaceDownOptions {
  /** z at or below this (m/s^2) counts as screen down. */
  zBelow?: number;
  /** Largest sideways reading (m/s^2) that still counts as flat. */
  flatWithin?: number;
  /** How long it must hold, ms. */
  holdMs?: number;
}

export type FaceState = 'down' | 'up';

/** Feeds samples; returns the new state only when it changes, otherwise null. */
export function makeFaceDownDetector(opts: FaceDownOptions = {}): (s: Sample) => FaceState | null {
  const zBelow = opts.zBelow ?? -8;
  const flatWithin = opts.flatWithin ?? 3;
  const holdMs = opts.holdMs ?? 1500;
  let since: number | null = null;
  let down = false;
  return (s) => {
    const flatDown = s.z <= zBelow && Math.abs(s.x) <= flatWithin && Math.abs(s.y) <= flatWithin;
    if (flatDown) {
      if (since === null) since = s.t;
      if (!down && s.t - since >= holdMs) {
        down = true;
        return 'down';
      }
      return null;
    }
    since = null;
    if (down && s.z > zBelow + 3) {
      down = false;
      return 'up';
    }
    return null;
  };
}
