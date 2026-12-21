// Great circle maths for the window seat view: arc points by spherical linear
// interpolation (slerp), bearing along the arc, and schedule based progress.
// Pure: no imports from UI, services, or the network.

/** A point on the globe in degrees. */
export interface GeoPoint {
  lat: number;
  lon: number;
}

const DEG = Math.PI / 180;
const INV_DEG = 180 / Math.PI;

function toRad(d: number): number {
  return d * DEG;
}

function toVec(p: GeoPoint): [number, number, number] {
  const la = toRad(p.lat);
  const lo = toRad(p.lon);
  const cl = Math.cos(la);
  return [cl * Math.cos(lo), cl * Math.sin(lo), Math.sin(la)];
}

function fromVec(v: [number, number, number]): GeoPoint {
  const lat = Math.atan2(v[2], Math.sqrt(v[0] * v[0] + v[1] * v[1])) * INV_DEG;
  const lon = Math.atan2(v[1], v[0]) * INV_DEG;
  return { lat, lon };
}

function dot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm(v: [number, number, number]): number {
  return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
}

function scale(v: [number, number, number], s: number): [number, number, number] {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function add(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** True when two points are (nearly) antipodal. */
function isAntipodal(a: GeoPoint, b: GeoPoint): boolean {
  const va = toVec(a);
  const vb = toVec(b);
  const d = dot(va, vb);
  return d < -1 + 1e-10;
}

/** True when two points are (nearly) identical. */
function isIdentical(a: GeoPoint, b: GeoPoint): boolean {
  const va = toVec(a);
  const vb = toVec(b);
  const d = dot(va, vb);
  return d > 1 - 1e-10;
}

/**
 * Spherical linear interpolation at fraction t between two unit vectors.
 * Returns a unit length 3-vector on the great circle from va to vb.
 */
function slerp(
  va: [number, number, number],
  vb: [number, number, number],
  omega: number,
  t: number,
): [number, number, number] {
  const sinOmega = Math.sin(omega);
  const sa = Math.sin((1 - t) * omega) / sinOmega;
  const sb = Math.sin(t * omega) / sinOmega;
  return add(scale(va, sa), scale(vb, sb));
}

/**
 * Return n+1 points along the great circle from a to b (inclusive of both endpoints).
 *
 * Special cases:
 * - Identical points (a ≈ b): returns a single point regardless of n.
 * - Antipodal points: returns a straight meridian through the north pole
 *   (all points share a's longitude, latitude steps from a.lat toward 90
 *   and then down to b.lat). Every returned point sits on a single meridian
 *   (a.lon), except the final point which is at b.lon (which differs by 180).
 */
export function arcPoints(a: GeoPoint, b: GeoPoint, n: number): GeoPoint[] {
  if (n < 0) n = 0;
  if (isIdentical(a, b)) return [{ lat: a.lat, lon: a.lon }];

  if (isAntipodal(a, b)) {
    // Straight meridian through the north pole.
    const count = Math.max(n + 1, 2);
    const pts: GeoPoint[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      // Go from a.lat up to 90 and then down to b.lat on a's meridian,
      // switching lon by 180 at the pole crossing.
      if (t <= 0.5) {
        const lat = a.lat + (90 - a.lat) * (t * 2);
        pts.push({ lat, lon: a.lon });
      } else {
        const lat = 90 - (90 - b.lat) * ((t - 0.5) * 2);
        pts.push({ lat, lon: b.lon });
      }
    }
    return pts;
  }

  const va = toVec(a);
  const vb = toVec(b);
  const omega = Math.acos(Math.max(-1, Math.min(1, dot(va, vb))));
  const pts: GeoPoint[] = [];
  for (let i = 0; i <= n; i++) {
    const t = n === 0 ? 0 : i / n;
    pts.push(fromVec(slerp(va, vb, omega, t)));
  }
  return pts;
}

/**
 * Bearing at fraction t along the great circle from a to b, in degrees
 * clockwise from north (0 to 360), matching the convention of bearingDeg
 * in src/core/bearing.ts (initial bearing from that point forward along
 * the arc).
 *
 * At t = 0 this is the initial bearing at a toward b.
 * At t = 1 this is the bearing at b continuing past b on the same great circle.
 */
export function bearingAt(a: GeoPoint, b: GeoPoint, t: number): number {
  if (isIdentical(a, b)) return 0;

  // The point at t and a point a tiny step ahead.
  const va = toVec(a);
  const vb = toVec(b);

  if (isAntipodal(a, b)) {
    // The meridian path: heading north from a's hemisphere, south from b's.
    return a.lat >= 0 ? 0 : 180;
  }

  const omega = Math.acos(Math.max(-1, Math.min(1, dot(va, vb))));
  const dt = 1e-7;
  const p0 = slerp(va, vb, omega, Math.max(0, Math.min(1, t)));
  const p1 = slerp(va, vb, omega, Math.max(0, Math.min(1, t + dt)));
  const g0 = fromVec(p0);
  const g1 = fromVec(p1);

  // Initial bearing from g0 to g1.
  const dLon = toRad(g1.lon - g0.lon);
  const lat0 = toRad(g0.lat);
  const lat1 = toRad(g1.lat);
  const y = Math.sin(dLon) * Math.cos(lat1);
  const x =
    Math.cos(lat0) * Math.sin(lat1) -
    Math.sin(lat0) * Math.cos(lat1) * Math.cos(dLon);
  if (x === 0 && y === 0) return 0;
  return ((Math.atan2(y, x) * INV_DEG) % 360 + 360) % 360;
}

/**
 * Schedule progress: a fraction from 0 to 1 showing how far through the
 * flight the given instant is, by the schedule only.
 *
 * - Before departure: 0.
 * - After arrival: 1.
 * - Between: linear interpolation.
 * - If arriveISO is at or before departISO (a zero or negative duration),
 *   progress is 0 before departISO and 1 at or after departISO. This
 *   avoids division by zero and never returns NaN.
 */
export function progress(departISO: string, arriveISO: string, nowISO: string): number {
  const dep = new Date(departISO).getTime();
  const arr = new Date(arriveISO).getTime();
  const now = new Date(nowISO).getTime();
  if (isNaN(dep) || isNaN(arr) || isNaN(now)) return 0;
  const span = arr - dep;
  if (span <= 0) {
    // Zero or negative duration: 0 before depart, 1 at or after.
    return now < dep ? 0 : 1;
  }
  const elapsed = now - dep;
  if (elapsed <= 0) return 0;
  if (elapsed >= span) return 1;
  return elapsed / span;
}
