// The facts buried in an item's notes (an address, a ticket link, a price, a
// website) pulled out as tiles that do something: directions, buy tickets,
// open the site. The ticket tile reads as done once a ticket for the item is
// in the wallet. Pure: markup is built from escaped strings, no DOM needed.
import type { Item } from '../core/types';
import { itemCoords } from '../core/item-coords';
import { withoutPhotoLines } from '../core/photo-lines';
import { linkifySegments } from './expansion';

export type TileKind = 'address' | 'tickets' | 'price' | 'link';

export interface InfoTile {
  kind: TileKind;
  label: string;
  /** The line under the label: the address, the price, the host. */
  value: string;
  href: string | null;
  /** A tickets tile whose ticket is already in the wallet. */
  done: boolean;
}

export interface TileOptions {
  directionsUrl: (query: string) => string;
  /** True when a ticket document for this item is in the wallet. */
  inWallet: boolean;
}

const TICKET_RE = /\b(tickets?|book(?:ing)?|buy|reserve|reservations?|admission|entry)\b/i;
const MAP_RE = /google\.[a-z.]+\/maps|maps\.apple\.com|goo\.gl\/maps|openstreetmap\.org/i;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function whereLine(notes: string): string {
  const m = /^Where:\s*(.+)$/im.exec(notes);
  return m ? m[1].trim() : '';
}

export function priceLabel(item: Item): string | null {
  if (item.costAmount === null) return null;
  const cur = item.costCurrency ?? '';
  const max = item.costMaxAmount;
  const amt = max != null && max > item.costAmount ? item.costAmount + ' to ' + max : String(item.costAmount);
  return (amt + ' ' + cur).trim();
}

/** The tiles for an item, plus the notes that are left once the facts that
 *  became tiles (the Where: line, bare links, photo lines) are taken out. */
export function infoTiles(item: Item, opts: TileOptions): { tiles: InfoTile[]; rest: string } {
  const tiles: InfoTile[] = [];
  const notes = withoutPhotoLines(item.notes ?? '');
  const lines = notes.split('\n');
  const restLines: string[] = [];
  const seen = new Set<string>();
  let mapUrl: string | null = null;
  const links: { url: string; context: string }[] = [];

  for (const raw of lines) {
    if (/^Where:/i.test(raw.trim())) continue;
    const segs = linkifySegments(raw);
    if (!segs.some((s) => s.kind === 'link')) {
      restLines.push(raw);
      continue;
    }
    let text = '';
    for (const seg of segs) {
      if (seg.kind === 'text') {
        text += seg.text;
        continue;
      }
      if (seen.has(seg.url)) continue;
      seen.add(seg.url);
      if (MAP_RE.test(seg.url)) mapUrl = seg.url;
      else links.push({ url: seg.url, context: raw });
    }
    // Keep the sentence minus the link and its "Map:" or "Tickets:" lead-in.
    const left = text.replace(/\b(map|tickets?|booking page|book|website|site|link|manage the booking at|photo)\s*:?\s*$/i, '').replace(/[\s:,-]+$/, '').trim();
    if (left) restLines.push(left);
  }

  // A flight's address is its departure airport: not somewhere to navigate to.
  const isFlight = item.booking?.subtype === 'flight';
  const address = isFlight ? '' : item.booking?.address?.trim() || whereLine(item.notes ?? '');
  if (!isFlight && (address || mapUrl || itemCoords(item))) {
    tiles.push({
      kind: 'address',
      label: 'Directions',
      value: address || 'Open in Maps',
      href: mapUrl ?? opts.directionsUrl(address || item.title),
      done: false,
    });
  }
  for (const l of links) {
    const isTicket = TICKET_RE.test(l.context) || TICKET_RE.test(l.url);
    if (isTicket && item.kind !== 'bench' && !tiles.some((t) => t.kind === 'tickets')) {
      tiles.push({
        kind: 'tickets',
        label: opts.inWallet ? 'Ticket in your wallet' : 'Get tickets',
        value: hostOf(l.url),
        href: l.url,
        done: opts.inWallet,
      });
    } else if (isTicket && !tiles.some((t) => t.kind === 'tickets')) {
      tiles.push({ kind: 'tickets', label: 'Tickets', value: hostOf(l.url), href: l.url, done: opts.inWallet });
    } else {
      tiles.push({ kind: 'link', label: 'Website', value: hostOf(l.url), href: l.url, done: false });
    }
  }
  const price = priceLabel(item);
  if (price) tiles.push({ kind: 'price', label: 'Price', value: price, href: null, done: false });
  return { tiles, rest: restLines.join('\n').trim() };
}

/** Notes as short bullet lines: each line is a point; long prose splits on
 *  sentences. A line already starting "- " keeps its own bullet. */
export function noteBullets(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim();
    if (!line) continue;
    if (line.length > 90 && !raw.trim().startsWith('-')) {
      for (const s of line.split(/(?<=[.!?])\s+(?=[A-Z])/)) if (s.trim()) out.push(s.trim());
    } else out.push(line);
  }
  return out;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const ICON: Record<TileKind, string> = { address: '⌖', tickets: '✦', price: '¤', link: '↗' };

export function tilesHtml(tiles: readonly InfoTile[]): string {
  if (tiles.length === 0) return '';
  return (
    '<div class="info-tiles">' +
    tiles
      .map((t) => {
        const inner =
          '<span class="info-tile__icon" aria-hidden="true">' + (t.done ? '✓' : ICON[t.kind]) + '</span>' +
          '<span class="info-tile__text"><b>' + esc(t.label) + '</b><small>' + esc(t.value) + '</small></span>';
        const cls = 'info-tile info-tile--' + t.kind + (t.done ? ' info-tile--done' : '');
        return t.href
          ? '<a class="' + cls + '" href="' + esc(t.href) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>'
          : '<span class="' + cls + '">' + inner + '</span>';
      })
      .join('') +
    '</div>'
  );
}

export function notesHtml(rest: string): string {
  const bullets = noteBullets(rest);
  if (bullets.length === 0) return '';
  if (bullets.length === 1) return '<p class="plan-row__note">' + esc(bullets[0]) + '</p>';
  return '<ul class="plan-row__bullets">' + bullets.map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul>';
}
