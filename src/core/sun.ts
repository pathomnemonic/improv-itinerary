// C3: where the sun is over the destination. Pure solar position (NOAA low-precision
// formulae, good to about a degree) so the Today sky can be lit by the sun of the
// place the traveler is in, not the phone's clock zone. No network, no storage.

const RAD = Math.PI / 180;

export interface SunPosition {
  /** Degrees above the horizon, negative below. */
  altitude: number;
  /** Degrees clockwise from north. */
  azimuth: number;
}

function julianDay(ms: number): number {
  return ms / 86400000 + 2440587.5;
}

export function sunPosition(lat: number, lng: number, atMs: number): SunPosition {
  const n = julianDay(atMs) - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (280.46061837 + 360.98564736629 * n) % 360;
  const lst = (gmst + lng) * RAD;
  const ha = lst - ra;
  const phi = lat * RAD;
  const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const az = Math.atan2(-Math.sin(ha) * Math.cos(dec), Math.cos(phi) * Math.sin(dec) - Math.sin(phi) * Math.cos(dec) * Math.cos(ha));
  return { altitude: alt / RAD, azimuth: (((az / RAD) % 360) + 360) % 360 };
}

export type SkyPhase = 'night' | 'twilight' | 'golden' | 'day';

export function skyPhase(altitude: number): SkyPhase {
  if (altitude < -6) return 'night';
  if (altitude < 0) return 'twilight';
  if (altitude < 12) return 'golden';
  return 'day';
}

export interface SkyLook {
  phase: SkyPhase;
  /** Top and horizon colours of the strip, as hsl strings. */
  top: string;
  horizon: string;
  /** 0..1 across the strip where the sun sits, or null when it is down. */
  sunX: number | null;
  sunY: number | null;
}

/** A calm sky, tuned to read behind a skyline silhouette in every palette. */
export function skyLook(pos: SunPosition): SkyLook {
  const phase = skyPhase(pos.altitude);
  const a = pos.altitude;
  const t = Math.max(0, Math.min(1, (a + 6) / 30));
  const top = phase === 'night' ? 'hsl(228 40% 22%)' : phase === 'twilight' ? 'hsl(250 35% 40%)' : phase === 'golden' ? 'hsl(215 55% 66%)' : 'hsl(205 70% 78%)';
  const horizon =
    phase === 'night' ? 'hsl(235 35% 32%)' : phase === 'twilight' ? 'hsl(18 70% 62%)' : phase === 'golden' ? 'hsl(32 90% 72%)' : `hsl(200 ${Math.round(55 + 10 * t)}% 88%)`;
  const up = a > -1;
  return {
    phase,
    top,
    horizon,
    sunX: up ? Math.max(0.05, Math.min(0.95, (pos.azimuth - 90) / 180)) : null,
    sunY: up ? Math.max(0.05, 1 - Math.min(1, a / 70)) : null,
  };
}
