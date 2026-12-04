// A shared place link (Google Maps, Apple Maps, OpenStreetMap, or any link
// with a title) read as an idea for the bench. Pure: it names the place and
// keeps the link; it never adds anything to a trip by itself.
import type { SharedContent } from './share-target';

export interface SharedPlaceIdea {
  name: string;
  url: string;
}

const MAP_HOSTS = /(^|\.)(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl|apple\.com|openstreetmap\.org|waze\.com)$/i;
const URL_RE = /https?:\/\/[^\s<>"')]+/i;

function firstUrl(c: SharedContent): string {
  const direct = c.url.trim();
  if (/^https?:\/\//i.test(direct)) return direct;
  return (c.text.match(URL_RE) ?? c.title.match(URL_RE) ?? [''])[0];
}

function isMapUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (!MAP_HOSTS.test(u.hostname)) return false;
    if (/google\./i.test(u.hostname)) return /^\/maps/i.test(u.pathname) || u.hostname.startsWith('maps.');
    if (/apple\.com$/i.test(u.hostname)) return u.hostname.startsWith('maps.');
    return true;
  } catch {
    return false;
  }
}

function nameFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const place = u.pathname.match(/\/place\/([^/]+)/);
    if (place) return decodeURIComponent(place[1].replace(/\+/g, ' ')).trim();
    const q = u.searchParams.get('q') ?? u.searchParams.get('query');
    if (q && !/^-?\d+(\.\d+)?,\s*-?\d+/.test(q)) return q.trim();
  } catch {
    /* fall through */
  }
  return '';
}

export function placeIdeaFromShare(c: SharedContent): SharedPlaceIdea | null {
  const url = firstUrl(c);
  if (!url || !isMapUrl(url)) return null;
  const textLine = c.text
    .split('\n')
    .map((l) => l.replace(URL_RE, '').trim())
    .find((l) => l.length > 0);
  const name = c.title.trim() || textLine || nameFromUrl(url);
  if (!name) return null;
  return { name: name.slice(0, 120), url };
}
