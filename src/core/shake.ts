// Shake detection from accelerometer samples. A shake is several sharp swings
// in a short window; a bump on the table or a walking step is not.
export interface Sample {
  t: number; // ms
  x: number;
  y: number;
  z: number;
}

export interface ShakeOptions {
  /** Acceleration change (m/s^2) that counts as one swing. */
  swing?: number;
  /** Swings needed. */
  swings?: number;
  /** Window for those swings, ms. */
  windowMs?: number;
  /** Quiet time after a detected shake, ms. */
  cooldownMs?: number;
}

export function makeShakeDetector(opts: ShakeOptions = {}): (s: Sample) => boolean {
  const swing = opts.swing ?? 18;
  const swings = opts.swings ?? 4;
  const windowMs = opts.windowMs ?? 900;
  const cooldownMs = opts.cooldownMs ?? 1500;
  let last: Sample | null = null;
  let hits: number[] = [];
  let quietUntil = -Infinity;
  return (s) => {
    const prev = last;
    last = s;
    if (!prev || !Number.isFinite(s.x + s.y + s.z) || s.t < quietUntil) return false;
    const d = Math.abs(s.x - prev.x) + Math.abs(s.y - prev.y) + Math.abs(s.z - prev.z);
    if (d >= swing) hits.push(s.t);
    hits = hits.filter((t) => s.t - t <= windowMs);
    if (hits.length >= swings) {
      hits = [];
      quietUntil = s.t + cooldownMs;
      return true;
    }
    return false;
  };
}
