// The living strip under the glance card: the day drawn as one line from
// morning to night, a dot for each timed stop, the sun's arc over it when the
// day has a known place, and a marker for now. Pure: the caller supplies the
// stops, the clock and (optionally) the sun's rise and set as minutes in the
// day's own zone. Nothing is guessed: no coordinates means no sun arc.
export interface DayStripInput {
  /** Timed stops: minutes after local midnight, with the title for a screen reader. */
  stops: { startMin: number; title: string }[];
  nowMin: number;
  /** Sunrise and sunset as minutes after local midnight in the day's zone, or null. */
  sun: { riseMin: number; setMin: number } | null;
}

export interface DayStrip {
  /** The window drawn, in minutes: whole hours around the stops and the sun. */
  fromMin: number;
  toMin: number;
  /** Stop dots as 0..1 positions, and whether each is already behind us. */
  dots: { x: number; past: boolean }[];
  /** Now as a 0..1 position, or null when now is outside the window. */
  nowX: number | null;
  /** The sun's rise and set as 0..1 positions (may sit outside 0..1 when clipped), or null. */
  sun: { riseX: number; setX: number; sunUp: boolean } | null;
  /** One sentence for a screen reader. */
  label: string;
}

function hm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return (h % 12 === 0 ? 12 : h % 12) + ':' + String(mm).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM');
}

export function dayStripFor(input: DayStripInput): DayStrip | null {
  const { stops, nowMin, sun } = input;
  if (stops.length === 0 && !sun) return null;
  const marks = stops.map((s) => s.startMin);
  if (sun) marks.push(sun.riseMin, sun.setMin);
  let from = Math.floor(Math.min(...marks, nowMin) / 60) * 60;
  let to = Math.ceil(Math.max(...marks, nowMin) / 60) * 60;
  // Keep the window readable: at least eight hours, clamped to the day.
  if (to - from < 480) {
    const mid = (from + to) / 2;
    from = Math.floor((mid - 240) / 60) * 60;
    to = from + 480;
  }
  from = Math.max(0, from);
  to = Math.min(1440, Math.max(to, from + 60));
  const span = to - from;
  const pos = (m: number): number => (m - from) / span;
  const dots = stops.map((s) => ({ x: pos(s.startMin), past: s.startMin < nowMin }));
  const nowX = nowMin >= from && nowMin <= to ? pos(nowMin) : null;
  const sunOut = sun
    ? { riseX: pos(sun.riseMin), setX: pos(sun.setMin), sunUp: nowMin >= sun.riseMin && nowMin <= sun.setMin }
    : null;
  const parts: string[] = [];
  parts.push(stops.length + (stops.length === 1 ? ' timed stop' : ' timed stops') + ' today');
  if (sun) parts.push('sunrise ' + hm(sun.riseMin) + ', sunset ' + hm(sun.setMin));
  return { fromMin: from, toMin: to, dots, nowX, sun: sunOut, label: parts.join('; ') };
}
