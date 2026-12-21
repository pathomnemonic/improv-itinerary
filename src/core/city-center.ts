// A rough centre for a city, from the places the app already ships coordinates for.
// Only used where a sun angle is needed and no stop has a position (C3 sky).
import { candidatesForCity } from '../data/places';

export function cityCenter(city: string | null | undefined): { lat: number; lng: number } | null {
  if (!city) return null;
  const pts = candidatesForCity(city).filter((c) => c.lat !== null && c.lng !== null) as Array<{ lat: number; lng: number }>;
  if (pts.length === 0) return null;
  const lat = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
  const lng = pts.reduce((a, p) => a + p.lng, 0) / pts.length;
  return { lat, lng };
}
