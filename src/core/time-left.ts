// The time left in a stop, split for display at numeral scale: a big part ("40", "1h 20") and a small
// unit ("min left"). Pure. The plain sentence ("40 minutes left") stays in the page for screen readers
// and copy; this only decides what is drawn large.

export interface TimeLeftDisplay {
  big: string;
  unit: string;
}

/** Minutes left (whole, 0 or more) as numeral and unit. Null, negative or non-finite is nothing to draw. */
export function timeLeftDisplay(min: number | null | undefined): TimeLeftDisplay | null {
  if (min === null || min === undefined || !Number.isFinite(min) || min < 0) return null;
  const m = Math.round(min);
  if (m < 1) return { big: '<1', unit: 'min left' };
  if (m < 60) return { big: String(m), unit: m === 1 ? 'min left' : 'min left' };
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (r === 0) return { big: h + 'h', unit: 'left' };
  return { big: h + 'h ' + String(r).padStart(2, '0'), unit: 'min left' };
}
