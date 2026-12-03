// Show this mode for the offline survival phrase packs (ideal form
// round 1, proposal 33). Pure resolution: given a bundled pack and the
// phrase the traveler tapped, produce everything the full screen show
// view renders: the local phrase as the dominant text, its translation
// under it, and a reply strip of "point to your answer" targets the
// other person can tap: Yes, No, and the pack's number phrases.
//
// Honesty rule: every string here comes from the pack data itself.
// A pack with no Yes or No entry simply omits that target from the
// strip; a translation is never invented to fill the gap. (Every
// bundled pack now carries a bare Yes and a bare No entry, so on real
// data the strip is Yes, No, and the number phrases.)

import {
  PHRASE_CATEGORIES,
  type CountryPhrases,
  type Phrase,
  type PhraseCategory,
} from '../data/phrases';

export type PhraseShowReplyKind = 'yes' | 'no' | 'number';

export interface PhraseShowReply {
  kind: PhraseShowReplyKind;
  /** The phrase the other person points at; tapping opens it in the show view. */
  phrase: Phrase;
  /** The category the reply phrase was resolved from in the pack. */
  category: PhraseCategory;
}

export interface PhraseShowData {
  country: string;
  language: string;
  /** The phrase being shown, exactly as it appears in the pack. */
  phrase: Phrase;
  /** The local language rendering: the dominant text of the show view. */
  local: string;
  /** The traveler's own language line, shown smaller beneath the local text. */
  translation: string;
  romanized?: string;
  /** Point to your answer targets, resolved only from phrases in this pack. */
  replies: PhraseShowReply[];
}

/** Normalize an English gloss for a bare Yes or No match: case and
 *  trailing punctuation do not matter, but the gloss must be exactly
 *  "yes" or "no" once normalized. "No, thank you" and "No problem"
 *  are polite phrases, not a bare No answer, and never match. */
function bareAnswer(phrase: Phrase): 'yes' | 'no' | null {
  const normalized = phrase.en.trim().toLowerCase().replace(/[.!?]+$/, '');
  if (normalized === 'yes') return 'yes';
  if (normalized === 'no') return 'no';
  return null;
}

function samePhrase(a: Phrase, b: Phrase): boolean {
  return a === b || (a.en === b.en && a.local === b.local);
}

/**
 * Resolve the reply strip for a pack: the pack's own Yes and No
 * entries (searched across every category, in category order) followed
 * by every entry of its numbers category. Missing entries are omitted,
 * never fabricated. The phrase currently being shown is excluded so
 * the strip never points at itself.
 */
export function resolvePhraseShowReplies(
  pack: CountryPhrases,
  shown?: Phrase,
): PhraseShowReply[] {
  const replies: PhraseShowReply[] = [];
  const found: Record<'yes' | 'no', boolean> = { yes: false, no: false };
  for (const category of PHRASE_CATEGORIES) {
    for (const phrase of pack.categories[category] ?? []) {
      const kind = bareAnswer(phrase);
      if (!kind || found[kind]) continue;
      if (shown && samePhrase(phrase, shown)) continue;
      found[kind] = true;
      replies.push({ kind, phrase, category });
    }
  }
  for (const phrase of pack.categories.numbers ?? []) {
    if (shown && samePhrase(phrase, shown)) continue;
    // A bare Yes or No living in the numbers category was already
    // added by the scan above; never add the same phrase twice.
    if (replies.some((reply) => samePhrase(reply.phrase, phrase))) continue;
    replies.push({ kind: 'number', phrase, category: 'numbers' });
  }
  return replies;
}

/** The English gloss of the reservation phrase, exactly as it
 *  appears in every pack's help category (pack convention: no
 *  trailing period). The recovery sequence's reservation phrase
 *  seam resolves its phrase by this string, so data and lookup
 *  share this one constant. */
export const RESERVATION_PHRASE_EN = 'I have a reservation under this name';

/**
 * Resolve a pack's reservation phrase: the entry whose English
 * gloss exactly equals RESERVATION_PHRASE_EN, searched across
 * every category in category order. Returns null when the pack
 * carries no such entry, so a renderer at the seam stays silent
 * rather than showing a substitute phrase.
 */
export function resolveReservationPhrase(pack: CountryPhrases): Phrase | null {
  for (const category of PHRASE_CATEGORIES) {
    for (const phrase of pack.categories[category] ?? []) {
      if (phrase.en === RESERVATION_PHRASE_EN) return phrase;
    }
  }
  return null;
}

/**
 * Resolve the full show view data for one selected phrase in a pack.
 * The selected phrase is passed through untouched: local text,
 * translation, and romanization are the pack's own strings.
 */
export function resolvePhraseShow(
  pack: CountryPhrases,
  selected: Phrase,
): PhraseShowData {
  const data: PhraseShowData = {
    country: pack.country,
    language: pack.language,
    phrase: selected,
    local: selected.local,
    translation: selected.en,
    replies: resolvePhraseShowReplies(pack, selected),
  };
  if (selected.romanized !== undefined) data.romanized = selected.romanized;
  return data;
}
