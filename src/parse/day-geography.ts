// Impossible days, caught at import. An AI that builds a plan sometimes puts stops on
// a day they cannot happen: a flying day carrying sightseeing in a country the traveler
// has not reached yet, or one ordinary day spread over two countries with no way
// between them. This reads only what the file says (a stop's place, a flight's airport
// codes) and returns plain warnings. It never moves anything: the traveler or their AI
// decides which day is wrong, so the warning names the day, the stop and why.

import { countryForPlace } from '../data/gazetteer';
import type { ImportPlan, PlanItem } from './itinerary-json';

const TRAVEL = new Set(['flight', 'transport']);

function itemsOf(day: ImportPlan['days'][number]): PlanItem[] {
  const out: PlanItem[] = [];
  for (const e of day.entries) {
    if ('item' in e) out.push(e.item);
    else out.push(...e.choice.options);
  }
  return out.filter((i) => !i.dropped);
}

function countryOf(i: PlanItem): string | null {
  return i.place ? countryForPlace(i.place) : null;
}

export function dayGeographyWarnings(plan: Pick<ImportPlan, 'days'>): string[] {
  const out: string[] = [];
  for (const day of plan.days) {
    const items = itemsOf(day);
    const legs = items.filter((i) => i.booking && TRAVEL.has(i.booking.subtype));
    const stops = items.filter((i) => !i.booking && i.type !== 'booking');
    const stopCountries = new Map<string, PlanItem[]>();
    for (const s of stops) {
      const c = countryOf(s);
      if (c) stopCountries.set(c, [...(stopCountries.get(c) ?? []), s]);
    }
    if (stopCountries.size === 0) continue;
    const reach = new Set<string>();
    for (const l of legs) {
      for (const code of [l.booking?.fromCode, l.booking?.toCode, l.place]) {
        const c = code ? countryForPlace(code) : null;
        if (c) reach.add(c);
      }
    }
    for (const i of items) {
      if (i.booking && !TRAVEL.has(i.booking.subtype)) {
        const c = countryOf(i);
        if (c) reach.add(c);
      }
    }
    const when = 'On ' + day.date;
    if (legs.length > 0) {
      for (const [country, list] of stopCountries) {
        if (reach.has(country)) continue;
        out.push(
          when + ', ' + list.map((s) => '"' + s.title + '"').slice(0, 3).join(', ') + (list.length > 3 ? ' and ' + (list.length - 3) + ' more' : '') +
            ' ' + (list.length === 1 ? 'is' : 'are') + ' in ' + country + ', but the travel that day only reaches ' + ([...reach].join(' and ') || 'somewhere else') +
            '. They may belong to another day. Check the date in your file or ask your AI to recheck the days.',
        );
      }
    } else if (stopCountries.size > 1) {
      out.push(
        when + ' has stops in ' + [...stopCountries.keys()].join(' and ') + ' with no flight or train between them. One of those probably belongs to another day.',
      );
    }
  }
  return out;
}
