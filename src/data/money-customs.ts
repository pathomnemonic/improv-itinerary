// Cash, cards and tips by country: the short, practical answer to "do I tip, and will my card work".
// Written Dec 2026 from widely published travel guidance. It is a source, not a verification:
// customs vary by venue and change. Entries are deliberately plain and modest; where a country has
// no entry the view says so rather than guessing. Keys are the gazetteer's canonical names.

import { canonicalCountry, countryForPlace } from './gazetteer';

export interface MoneyCustoms {
  /** Tipping in one or two sentences. */
  tip: string;
  /** Cash versus cards in one or two sentences. */
  pay: string;
}

export const MONEY_CUSTOMS: Record<string, MoneyCustoms> = {
  'United States': { tip: 'Tipping is expected: about 18 to 20 percent at sit-down restaurants, a dollar or two per drink at a bar, and 15 to 20 percent for rideshares and taxis.', pay: 'Cards and phone payments work almost everywhere. Carry a little cash for tips and small vendors.' },
  Canada: { tip: 'Tipping is expected: about 15 to 20 percent at restaurants and for taxis.', pay: 'Cards and tap to pay work almost everywhere.' },
  Mexico: { tip: 'Tip about 10 to 15 percent at restaurants, and a few pesos for bag handlers and gas station attendants.', pay: 'Cards work in cities and tourist areas. Carry pesos for markets, street food and small towns.' },
  'United Kingdom': { tip: 'Around 10 to 12.5 percent in sit-down restaurants, often added as a service charge (check the bill). Not expected in pubs when you order at the bar.', pay: 'Contactless cards and phones work almost everywhere, including buses and the Tube.' },
  Ireland: { tip: 'About 10 percent in restaurants if service is not included. Not expected at the bar.', pay: 'Cards and tap to pay are widely accepted.' },
  France: { tip: 'Service is included in the price by law. Leaving a few coins for good service is a nicety, not a duty.', pay: 'Cards are widely accepted. A little cash helps at markets and small bakeries.' },
  Spain: { tip: 'Not expected. Rounding up or leaving a euro or two after a good meal is common.', pay: 'Cards are widely accepted. Small bars and markets may prefer cash.' },
  Portugal: { tip: 'Not expected. Rounding up or leaving 5 to 10 percent for good service is appreciated.', pay: 'Card payment is common but not universal; carry some euros for small cafes.' },
  Italy: { tip: 'A cover charge (coperto) is often on the bill. Extra tipping is not expected; rounding up is fine.', pay: 'Cards are common, but some small places prefer cash. Carry some euros.' },
  Germany: { tip: 'Round up or add about 5 to 10 percent, handed over when you pay rather than left on the table.', pay: 'Cash is still widely used. Many smaller places do not take cards, so carry euros.' },
  Netherlands: { tip: 'Not required. Rounding up or leaving up to 10 percent for good service is typical.', pay: 'Cards are everywhere, though some places take only debit cards and not credit cards.' },
  Switzerland: { tip: 'Service is included. Rounding up is appreciated.', pay: 'Cards are widely accepted. Prices are in francs, and even euros are often not taken.' },
  Greece: { tip: 'Rounding up or leaving about 5 to 10 percent for good service is customary.', pay: 'Cards work in towns and tourist areas. Carry cash for small tavernas and islands.' },
  'Türkiye': { tip: 'About 10 percent in restaurants if service is not included; round up for taxis.', pay: 'Cards work in cities. Carry lira for bazaars, small shops and taxis.' },
  Japan: { tip: 'Tipping is not practiced and can cause confusion. Good service is part of the price.', pay: 'Cards are accepted in cities, but cash is still common at small restaurants, shrines and rural areas. Carry yen.' },
  'South Korea': { tip: 'Tipping is not customary.', pay: 'Cards are widely accepted. Keep some won for markets and small stalls.' },
  China: { tip: 'Tipping is not customary.', pay: 'Mobile payment (Alipay and WeChat Pay) dominates, and foreign cards are not always accepted. Set up a mobile wallet before you go and carry some cash.' },
  Thailand: { tip: 'Not required. Leaving small change or about 10 percent at a sit-down restaurant is appreciated.', pay: 'Carry baht: street food, markets and taxis are cash. Cards work at hotels and malls.' },
  Vietnam: { tip: 'Not expected, though small tips are appreciated in restaurants and for guides.', pay: 'Cash (dong) is needed for street food, markets and taxis. Cards work at hotels and larger restaurants.' },
  Indonesia: { tip: 'Often a service charge is added. Small tips for drivers and guides are appreciated.', pay: 'Carry rupiah. Cards work at hotels and larger restaurants, not at warungs and markets.' },
  India: { tip: 'About 10 percent in restaurants if no service charge is on the bill; small tips for drivers and guides.', pay: 'UPI and cash are the norm for most daily payments. Cards work at hotels and larger shops.' },
  Australia: { tip: 'Not expected, as wages are not tip based. Rounding up or about 10 percent for exceptional service is fine.', pay: 'Cards and tap to pay work almost everywhere.' },
  'New Zealand': { tip: 'Not expected. Rounding up for great service is fine.', pay: 'Cards and tap to pay work almost everywhere.' },
  Morocco: { tip: 'Tipping is customary: about 10 percent in restaurants, and small amounts for guides, porters and drivers.', pay: 'Carry dirhams. Cards work at hotels and larger restaurants, not in souks.' },
  Egypt: { tip: 'Tipping (baksheesh) is expected for most services: guides, drivers, porters, and about 10 to 15 percent in restaurants if service is not included.', pay: 'Carry small Egyptian pound notes for tips. Cards work at hotels and larger restaurants.' },
  Brazil: { tip: 'A 10 percent service charge is usually on the bill and is optional but customary to pay.', pay: 'Cards are common in cities. Carry some reais for small places.' },
  Argentina: { tip: 'About 10 percent in restaurants.', pay: 'Cards are widely accepted in cities; carry pesos for small places and cash only spots, and check current guidance on rates before you travel.' },
  Iceland: { tip: 'Tipping is not expected; service is included.', pay: 'Cards are accepted nearly everywhere, even for small purchases. Little cash is needed.' },
  Singapore: { tip: 'Not customary; a 10 percent service charge is usually added at restaurants.', pay: 'Cards and tap to pay work almost everywhere.' },
  'United Arab Emirates': { tip: 'About 10 to 15 percent in restaurants if service is not included on the bill.', pay: 'Cards and phone payments work almost everywhere.' },
};

/** Money customs for one place string (a city, a country or an airport), or null when none are written. */
export function moneyCustomsFor(place: string): { country: string; customs: MoneyCustoms } | null {
  const country = countryForPlace(place) ?? canonicalCountry(place);
  if (!country) return null;
  const customs = MONEY_CUSTOMS[country];
  return customs ? { country, customs } : null;
}

/** The distinct countries a trip's destinations fall in, with their customs where written, in first visit order. */
export function moneyCustomsForDestinations(destinations: readonly string[]): { country: string; customs: MoneyCustoms | null }[] {
  const out: { country: string; customs: MoneyCustoms | null }[] = [];
  const seen = new Set<string>();
  for (const d of destinations) {
    const country = countryForPlace(d) ?? canonicalCountry(d);
    if (!country || seen.has(country)) continue;
    seen.add(country);
    out.push({ country, customs: MONEY_CUSTOMS[country] ?? null });
  }
  return out;
}
