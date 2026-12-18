// The facts buried in an item's notes (an address, a ticket link, a price, a
// website) pulled out as tiles that do something: directions, buy tickets,
// open the site. The ticket tile reads as done once a ticket for the item is
// in the wallet. Pure: markup is built from escaped strings, no DOM needed.
import type { Item } from '../core/types';
import { itemCoords } from '../core/item-coords';
import { withoutPhotoLines } from '../core/photo-lines';
import { linkifySegments } from './expansion';
import { linkLabel } from './linked-text';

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
  const address = isFlight ? '' : item.booking?.address?.trim() || whereLine(item.notes ?? '') || (item as unknown as Record<string, unknown>).place as string || '';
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

// --- Labeled segment rendering for the Plan row body ------------------------
// The format's labels (Suggested, Why, Verify, and any other "Label: value"
// pattern) render as labeled entries, not as sentences run together.
// Unlabeled prose keeps its bullet treatment. Links left in the rest text
// are linkified with readable labels (the linked-text.ts pattern).

/** A single labeled or unlabeled segment parsed from the rest text. */
export interface NoteSegment {
  label: string | null;
  value: string;
}

/** Parse rest text into labeled and unlabeled segments. Uses the same
 *  line then sentence segmentation as expansion.ts noteSegments. */
export function parseNoteSegments(rest: string): NoteSegment[] {
  if (!rest.trim()) return [];
  const segments: NoteSegment[] = [];
  const lines = rest.split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    // A line longer than 90 chars that does not start with a bullet
    // splits on sentence boundaries, mirroring noteBullets' logic.
    const pieces = line.length > 90 && !raw.trim().startsWith('-')
      ? line.split(/(?<=[.!?])\s+(?=[A-Z])/).filter((s) => s.trim())
      : [line.replace(/^\s*[-*•]\s*/, '')];
    for (const piece of pieces) {
      const m = piece.match(/^\s*([^:]{1,40}):\s*(.+)$/);
      // Same guard as expansion.ts splitNotesIntoRows: a value
      // starting '//' means the colon matched was a URL scheme colon,
      // not a label colon, and the piece is prose.
      if (m && !m[2].trim().startsWith('//')) {
        const value = m[2].trim();
        if (value) {
          segments.push({ label: m[1].trim(), value });
          continue;
        }
      }
      segments.push({ label: null, value: piece.trim() });
    }
  }
  return segments;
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

/** Linkify a single text value as safe HTML: text escaped, https links
 *  rendered as anchors with readable labels (the linked-text.ts pattern). */
function linkifyValueHtml(text: string): string {
  const segs = linkifySegments(text);
  if (!segs.some((s) => s.kind === 'link')) return esc(text);
  return segs
    .map((seg) =>
      seg.kind === 'link'
        ? '<a class="plan-row__link" href="' + esc(seg.url) + '" target="_blank" rel="noopener noreferrer">' + esc(linkLabel(seg.url)) + '</a>'
        : esc(seg.text),
    )
    .join('');
}

/** Render the rest text as labeled entries (dl) for labeled segments and
 *  plain bullets or a paragraph for unlabeled prose. Links in the text
 *  are linkified with readable labels. */
export function notesHtml(rest: string): string {
  const segments = parseNoteSegments(rest);
  if (segments.length === 0) return '';

  const labeled = segments.filter((s) => s.label !== null);
  const unlabeled = segments.filter((s) => s.label === null);

  let out = '';

  if (labeled.length > 0) {
    out +=
      '<dl class="plan-row__labeled-notes">' +
      labeled
        .map(
          (s) =>
            '<dt class="plan-row__note-label">' +
            esc(s.label!) +
            '</dt><dd class="plan-row__note-value">' +
            linkifyValueHtml(s.value) +
            '</dd>',
        )
        .join('') +
      '</dl>';
  }

  if (unlabeled.length > 0) {
    if (unlabeled.length === 1) {
      out +=
        '<p class="plan-row__note">' + linkifyValueHtml(unlabeled[0].value) + '</p>';
    } else {
      out +=
        '<ul class="plan-row__bullets">' +
        unlabeled.map((s) => '<li>' + linkifyValueHtml(s.value) + '</li>').join('') +
        '</ul>';
    }
  }

  return out;
}
