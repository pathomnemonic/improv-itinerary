// Compass maths for "point me to my stay": bearing between two points, the
// arrow to draw given which way the phone faces, and a plain distance.
import { distanceWords } from './navigation';

export interface Point {
  lat: number;
  lng: number;
}

const rad = (d: number): number => (d * Math.PI) / 180;
const norm = (d: number): number => ((d % 360) + 360) % 360;

/** Initial bearing from one point to another, degrees clockwise from north, 0 to 359.99. */
export function bearingDeg(from: Point, to: Point): number {
  const dLng = rad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(rad(to.lat));
  const x = Math.cos(rad(from.lat)) * Math.sin(rad(to.lat)) - Math.sin(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.cos(dLng);
  if (x === 0 && y === 0) return 0;
  return norm((Math.atan2(y, x) * 180) / Math.PI);
}

/** Degrees to rotate an up arrow so it points at the target: bearing minus the way the phone faces. */
export function relativeArrow(bearing: number, heading: number): number {
  return norm(bearing - heading);
}

/** Great circle metres between two points. */
export function metresBetween(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const POINTS = ['north', 'north east', 'east', 'south east', 'south', 'south west', 'west', 'north west'];
export function compassWord(bearing: number): string {
  return POINTS[Math.round(norm(bearing) / 45) % 8];
}

export function pointHomeLine(from: Point, to: Point, name: string): string {
  const m = metresBetween(from, to);
  if (m < 30) return 'You are at ' + name + '.';
  return name + ' is ' + distanceWords(m) + ' to the ' + compassWord(bearingDeg(from, to)) + '.';
}
