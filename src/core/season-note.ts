// A seasonal touch for the place and the month: one short line of local colour for the greeting.
// Authored, small and conservative: only things that are reliably true of the place in that
// season. A source of flavour, never a forecast, so it is worded as "usually". Pure.

import { canonicalCountry, countryForPlace } from '../data/gazetteer';

interface Note {
  /** Months 1 to 12 this applies to. */
  months: readonly number[];
  text: string;
}

const NOTES: Record<string, readonly Note[]> = {
  Japan: [
    { months: [3, 4], text: 'Cherry blossom season is usually around now.' },
    { months: [11], text: 'Autumn leaves are usually at their best around now.' },
    { months: [6], text: 'The rainy season usually runs through June.' },
  ],
  Netherlands: [{ months: [4], text: 'Tulip fields are usually in bloom around now.' }],
  Norway: [
    { months: [6, 7], text: 'Nights are very short, and in the far north the sun barely sets.' },
    { months: [12, 1], text: 'Days are short. Daylight matters, so plan outdoor stops early.' },
  ],
  Iceland: [
    { months: [6, 7], text: 'Nights are very short around now.' },
    { months: [11, 12, 1, 2], text: 'Short days, and the northern lights are possible on clear nights.' },
  ],
  Portugal: [{ months: [7, 8], text: 'Afternoons are usually hot. Mornings and evenings are kinder.' }],
  Spain: [{ months: [7, 8], text: 'Afternoons are usually hot, and many places rest in the middle of the day.' }],
  Italy: [{ months: [8], text: 'Many local shops close around mid August.' }],
  Greece: [{ months: [7, 8], text: 'Afternoons are usually hot. Plan sights for the morning.' }],
  Thailand: [{ months: [6, 7, 8, 9, 10], text: 'It is the rainy season. Showers usually pass quickly.' }],
  India: [{ months: [6, 7, 8, 9], text: 'It is monsoon season in much of the country.' }],
  Germany: [{ months: [11, 12], text: 'Christmas markets are usually open around now.' }],
  Austria: [{ months: [11, 12], text: 'Christmas markets are usually open around now.' }],
  'United States': [{ months: [11], text: 'Thanksgiving week can mean busy roads and airports.' }],
};

export function seasonNote(place: string | null, dateISO: string): string | null {
  if (!place) return null;
  const country = countryForPlace(place);
  const key = country ? canonicalCountry(country) ?? country : null;
  const notes = key ? NOTES[key] : undefined;
  if (!notes) return null;
  const month = Number(dateISO.slice(5, 7));
  return notes.find((n) => n.months.includes(month))?.text ?? null;
}
