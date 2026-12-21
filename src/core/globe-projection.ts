// Orthographic globe projection for the window seat view: projects a point
// on the globe onto a unit disc as seen from a given centre. Pure: no
// imports from UI, services, or the network.
//
// Axis convention:
//   x: positive toward the east of the centre (longitude increases rightward)
//   y: positive toward the north of the centre (latitude increases upward)
//   The disc has radius 1; (0, 0) is the centre.
//
// Visible means the point is on the near side of the globe from the centre
// (angular distance from centre < 90 degrees, equivalently the dot product
// of the two unit vectors > 0, with a small tolerance for points right at
// the limb).

export interface ProjectedPoint {
  x: number;
  y: number;
  /** True when the point is on the visible (near) side of the globe. */
  visible: boolean;
}

export interface GlobeCenter {
  lat: number;
  lon: number;
}

const DEG = Math.PI / 180;

/**
 * Orthographic projection of (lat, lon) onto a unit disc centred on `center`.
 *
 * Returns {x, y, visible}. For a visible point, x and y lie within the unit
 * disc (x² + y² ≤ 1, up to floating point tolerance). For a point on the far
 * side, visible is false and x, y are the raw projection values (they may lie
 * outside the disc).
 */
export function project(lat: number, lon: number, center: GlobeCenter): ProjectedPoint {
  const lam0 = center.lon * DEG;
  const phi0 = center.lat * DEG;
  const lam = lon * DEG;
  const phi = lat * DEG;

  const dLam = lam - lam0;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosPhi0 = Math.cos(phi0);
  const sinPhi0 = Math.sin(phi0);
  const cosDLam = Math.cos(dLam);

  // cosC is the cosine of the angular distance from centre: the dot product
  // of the two unit vectors. Positive means near side.
  const cosC = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosDLam;

  const x = cosPhi * Math.sin(dLam);
  const y = cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosDLam;

  // Visible when the point is on the near hemisphere. A tiny negative
  // tolerance lets limb points (exactly 90 degrees away) count as visible.
  const visible = cosC > -1e-10;

  return { x, y, visible };
}
