// Packing advice from the trip itself. Pure. Two things the plan knows: how long you are away, and
// roughly how warm it will be. Laundry math says how little clothing a long trip needs (wash every
// few days and pack for a week); a coarse climate estimate from latitude and month says whether to add
// layers or sun gear. The climate estimate is rough on purpose (it knows nothing of altitude, coast
// or monsoon), so every suggestion says why and is only ever an offer to add to the list.

export type ClimateBand = 'hot' | 'warm' | 'mild' | 'cool' | 'cold';

/** Average monthly temperature in Celsius from latitude, a smooth rough model. month is 0 to 11. */
export function estimateTempC(lat: number, month: number): number {
  const a = Math.abs(lat);
  const mean = 27.5 - 0.0058 * a * a;
  const amp = 0.16 * a;
  // The warmest month is July in the north and January in the south.
  const peak = lat >= 0 ? 6 : 0;
  return mean + amp * Math.cos((2 * Math.PI * (month - peak)) / 12);
}

export function climateBand(tempC: number): ClimateBand {
  return tempC >= 27 ? 'hot' : tempC >= 20 ? 'warm' : tempC >= 12 ? 'mild' : tempC >= 4 ? 'cool' : 'cold';
}

export interface PackingSuggestion {
  label: string;
  why: string;
}

/** How many of each clothing item to pack for a trip of this length when washing every `washEvery` days. */
export function clothingCounts(nights: number, washEvery = 5): { days: number; tops: number; bottoms: number; underwear: number; washes: boolean } {
  const n = Math.max(1, Math.round(nights));
  const washes = n > washEvery + 2;
  const days = washes ? washEvery + 1 : n;
  return { days, tops: Math.min(days, 7), bottoms: Math.max(2, Math.ceil(days / 3)), underwear: days + 1, washes };
}

export function packingAdvice(input: { nights: number; lat: number | null; month: number }): PackingSuggestion[] {
  const out: PackingSuggestion[] = [];
  const c = clothingCounts(input.nights);
  out.push({ label: c.tops + ' tops and ' + c.bottoms + ' bottoms', why: c.washes ? 'You are away ' + input.nights + ' nights. Wash every few days and pack for about ' + c.days + '.' : 'For ' + input.nights + ' nights, one fresh top a day is plenty.' });
  out.push({ label: c.underwear + ' pairs of underwear and socks', why: c.washes ? 'Enough for ' + c.days + ' days between washes.' : 'One per day plus a spare.' });
  if (c.washes) out.push({ label: 'Travel wash soap or laundry sheets', why: 'So you can wash instead of packing more.' });
  if (input.lat !== null && Number.isFinite(input.lat)) {
    const band = climateBand(estimateTempC(input.lat, input.month));
    const rough = ' A rough estimate for the time of year, so check the forecast closer to the day.';
    if (band === 'hot') {
      out.push({ label: 'Hat and light, breathable clothes', why: 'It is usually hot there then.' + rough });
      out.push({ label: 'Reusable water bottle', why: 'Heat dries you out fast.' });
    } else if (band === 'warm') {
      out.push({ label: 'Light layer for evenings', why: 'Warm days, cooler nights are common.' + rough });
    } else if (band === 'mild') {
      out.push({ label: 'Packable rain jacket', why: 'Mild weather often means some rain.' + rough });
      out.push({ label: 'Light sweater', why: 'Mornings and evenings can be cool.' });
    } else if (band === 'cool') {
      out.push({ label: 'Warm jacket', why: 'It is usually cool there then.' + rough });
      out.push({ label: 'Hat and gloves', why: 'Easy to leave out, and miserable to be without.' });
    } else {
      out.push({ label: 'Insulated coat, hat, gloves and warm socks', why: 'It is usually cold there then.' + rough });
      out.push({ label: 'Thermal base layer', why: 'The easiest way to stay warm for a day outside.' });
    }
  }
  return out;
}
