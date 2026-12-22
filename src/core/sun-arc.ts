// Sunrise and sunset from a latitude, longitude and date: the standard
// sunrise equation, pure, no network and no table. Used by the glance card's
// sun arc. Returns instants (epoch ms) so the caller reads them in whatever
// zone the day is in. Null in polar day or night, where there is no honest
// rise or set to draw.
export interface SunTimes {
  riseMs: number;
  setMs: number;
}

const RAD = Math.PI / 180;

export function sunTimes(lat: number, lng: number, dateISO: string): SunTimes | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO);
  if (!m) return null;
  const noonMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  const jd = noonMs / 86400000 + 2440587.5;
  const n = Math.ceil(jd - 2451545.0 + 0.0008);
  const jStar = n - lng / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const transit = 2451545.0 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec);
  if (cosH < -1 || cosH > 1) return null;
  const H = Math.acos(cosH) / RAD;
  const toMs = (j: number): number => (j - 2440587.5) * 86400000;
  return { riseMs: toMs(transit - H / 360), setMs: toMs(transit + H / 360) };
}
