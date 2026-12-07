// One short phrase a day for the place you are in, picked from the phrase
// pack the app already carries, the same one all day and a different one
// tomorrow. Nothing is stored. No pack for the place, no phrase.
import { phrasesForPlace, type Phrase, type PhraseCategory } from '../data/phrases';

const CATEGORIES: PhraseCategory[] = ['greetings', 'thanks', 'food', 'help'];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface DayPhrase {
  language: string;
  phrase: Phrase;
}

export function phraseOfDay(place: string | null, dateISO: string): DayPhrase | null {
  if (!place) return null;
  const pack = phrasesForPlace(place);
  if (!pack) return null;
  const all = CATEGORIES.flatMap((c) => pack.categories[c] ?? []).filter((p) => p.local && p.en);
  if (all.length === 0) return null;
  return { language: pack.language, phrase: all[hash(pack.country + dateISO) % all.length] };
}

export function phraseLine(p: DayPhrase): string {
  const say = p.phrase.romanized ? p.phrase.local + ' (' + p.phrase.romanized + ')' : p.phrase.local;
  return 'Phrase of the day in ' + p.language + ': ' + say + ', for "' + p.phrase.en + '".';
}
