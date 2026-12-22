// One spring system. Every springy thing in the app picks one of three weights, so a light
// chip and a heavy sheet feel like the same physics at different mass, and each weight has a
// haptic strength to match (what you feel lands with what you see). The curves are real damped
// springs sampled into CSS linear() easing, with a cubic-bezier fallback in the stylesheet.

export type SpringWeight = 'light' | 'medium' | 'heavy';

export interface SpringSpec {
  /** Stiffness (k), damping ratio (zeta). Mass is 1; time is in seconds. */
  stiffness: number;
  damping: number;
}

export const SPRINGS: Record<SpringWeight, SpringSpec> = {
  light: { stiffness: 1400, damping: 0.58 },
  medium: { stiffness: 700, damping: 0.7 },
  heavy: { stiffness: 300, damping: 0.85 },
};

/** The haptic strength that goes with each weight (see core/haptic-language Strength). */
export const SPRING_HAPTIC: Record<SpringWeight, 'light' | 'medium' | 'heavy'> = {
  light: 'light',
  medium: 'medium',
  heavy: 'heavy',
};

/** Position of an underdamped spring released from 0 toward 1, at time t seconds. */
export function springAt(spec: SpringSpec, t: number): number {
  const w0 = Math.sqrt(spec.stiffness);
  const z = spec.damping;
  if (z > 1) {
    // The true overdamped step response, from the two real roots.
    const s = Math.sqrt(z * z - 1);
    const r1 = -w0 * (z - s);
    const r2 = -w0 * (z + s);
    return 1 - ((r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1));
  }
  if (z >= 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const wd = w0 * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
}

/** Seconds until the spring stays within 0.2% of rest. */
export function settleSeconds(spec: SpringSpec): number {
  let last = 0;
  for (let t = 0; t < 4; t += 0.005) if (Math.abs(1 - springAt(spec, t)) > 0.002) last = t;
  return last + 0.005;
}

/** The spring as a CSS linear() easing, normalised over its own settle time. */
export function springEasing(spec: SpringSpec, steps = 28): string {
  const T = settleSeconds(spec);
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const v = i === steps ? 1 : springAt(spec, (T * i) / steps);
    pts.push((Math.round(v * 1000) / 1000).toString());
  }
  return 'linear(' + pts.join(', ') + ')';
}

export function springDurationMs(weight: SpringWeight): number {
  return Math.round(settleSeconds(SPRINGS[weight]) * 1000);
}

/** How far the spring overshoots, as a fraction of the move: a measure of "stretch". */
export function overshoot(spec: SpringSpec): number {
  let m = 0;
  for (let t = 0; t < 2; t += 0.002) m = Math.max(m, springAt(spec, t) - 1);
  return m;
}

/** The stylesheet block this module is the source of; tests pin src/style.css to it. */
export function springTokensCss(): string {
  const lines: string[] = [];
  for (const w of ['light', 'medium', 'heavy'] as const) {
    lines.push(`  --spring-${w}: ${springEasing(SPRINGS[w])};`);
    lines.push(`  --spring-${w}-dur: ${springDurationMs(w)}ms;`);
  }
  return lines.join('\n');
}
