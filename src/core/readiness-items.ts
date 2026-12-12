// Practical readiness items: vaccinations, paperwork, connectivity, money, insurance, packing.
// Pure and deterministic: the same trip, itinerary and todayISO give the same items. No network, no
// model, no clock beyond the explicit todayISO. Rules are the data in data/readiness-rules.ts; every
// item that leans on a rule says where to confirm it.
//
// Nothing here books, buys or submits. An item raises the thing, says when to do it, and names the
// official page. Health items are a prompt to talk to a travel clinic, never advice: the app does not
// name a drug or a dose, and malaria is always "a clinician's call".
//
// Timing: every item carries `offsetDays`, its date as a number of days before the trip's first day,
// so it can ride a Check's trip-start anchor and follow the trip when its dates move.

import { canonicalCountry } from '../data/gazetteer';
import {
  ESIM_REGIONS,
  PLUGS_SOURCE,
  PLUG_TYPES,
  VACCINES,
  entryStaleness,
  healthRuleFor,
  moneyRuleFor,
  visaRuleFor,
  type Sourced,
  type VaccineWhen,
} from '../data/readiness-rules';
import { VALIDITY_MONTHS } from './passport-watch';
import { entryEvents } from './readiness-gen';
import { getHomeCountry } from './home';
import { addDays, daysBetween } from './time';
import type { Day, Item, Trip } from './types';

export type ReadinessCategory = 'health' | 'paperwork' | 'connectivity' | 'money' | 'insurance' | 'packing';

/** ok: plenty of time. tight: still fits but book now. no-fit: the full course no longer fits. info: no timing pressure. */
export type ReadinessTiming = 'ok' | 'tight' | 'no-fit' | 'info';

export interface ReadinessItem {
  /** Stable id: the same obligation keeps the same id across runs. */
  id: string;
  category: ReadinessCategory;
  /** The one country this is about, or null for the whole trip. */
  country: string | null;
  title: string;
  notes: string;
  /** Days before the trip's first day this should be done by (positive). */
  offsetDays: number;
  /** The date that falls on. */
  dueISO: string;
  timing: ReadinessTiming;
  /** Where to confirm it. */
  sourceUrl: string | null;
  /** True when the rule behind it is past the stale mark (its figures are softened or left out). */
  stale: boolean;
}

/** Lead time to book a clinic visit before the earliest a course must start. Clinics fill up. */
export const CLINIC_BOOKING_BUFFER_DAYS = 14;
const MALARIA_ASK_DAYS = 42;
const PASSPORT_CHECK_DAYS = 56;
const INSURANCE_DAYS = 14;
const CONNECT_DAYS = 7;
const MONEY_DAYS = 7;
const PACK_DAYS = 3;
const GENERIC_VALIDITY_MONTHS = 6;

export interface ReadinessOptions {
  /** The traveler's home country, if known. Defaults to the device setting. */
  home?: string | null;
}

// ---------------------------------------------------------------- helpers

function itemText(item: Item): string {
  return [item.title, item.notes, item.booking?.provider ?? ''].join(' ').toLowerCase();
}

const ANIMAL_WORDS = /\b(monkey|monkeys|temple monkeys|sanctuary|elephant|elephants|trek|trekking|jungle|rainforest|village stay|homestay|cave|caves|caving)\b/;
const WATER_WORDS = /\b(boat|snorkel|snorkelling|snorkeling|kayak|kayaking|waterfall|waterfalls|rafting|island hopping|canyoning|tubing|diving|longtail)\b/;
const HOSTEL_WORDS = /\b(hostel|hostels|dorm|dormitory|capsule)\b/;

function validIso(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T12:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function plan(items: readonly Item[]): Item[] {
  return items.filter((i) => i.status !== 'dropped' && i.kind !== 'bench');
}

function monD(iso: string): string {
  const d = new Date(iso + 'T12:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function listAnd(xs: readonly string[]): string {
  if (xs.length <= 1) return xs.join('');
  return xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
}

interface Stay {
  country: string;
  days: number;
}

/** Days in each foreign country, from its entry to the next entry (or the trip's last day). */
function stays(trip: Trip, days: readonly Day[], items: readonly Item[], home: string | null): Stay[] {
  const events = entryEvents(days, items);
  const byCountry = new Map<string, number>();
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const end = i + 1 < events.length ? events[i + 1].entryDate : addDays(trip.endDate, 1);
    const n = Math.max(1, daysBetween(e.entryDate, end));
    byCountry.set(e.country, (byCountry.get(e.country) ?? 0) + n);
  }
  return [...byCountry.entries()].filter(([c]) => home === null || c !== home).map(([country, d]) => ({ country, days: d }));
}

function make(
  trip: Trip,
  p: Omit<ReadinessItem, 'dueISO' | 'stale'> & { stale?: boolean },
): ReadinessItem {
  return { ...p, stale: p.stale ?? false, dueISO: addDays(trip.startDate, -p.offsetDays) };
}

// ------------------------------------------------------------------ health

function appliesNow(w: VaccineWhen, stay: number, animalPlan: boolean): boolean {
  if (w.when === 'always') return true;
  if (w.when === 'stay') return stay >= (w.minStayDays ?? 0);
  return stay >= (w.minStayDays ?? 0) || animalPlan;
}

function healthItems(
  trip: Trip,
  stayList: readonly Stay[],
  planItems: readonly Item[],
  todayISO: string,
): ReadinessItem[] {
  const animalPlan = planItems.some((i) => ANIMAL_WORDS.test(itemText(i)));
  const daysLeft = daysBetween(todayISO, trip.startDate);
  // vaccine id -> countries it was raised for, and the freshness of the rules behind it
  const raised = new Map<string, { countries: string[]; src: Sourced; stale: boolean; expired: boolean }>();
  const malaria: { country: string; note: string; src: Sourced; stale: boolean; expired: boolean }[] = [];
  for (const s of stayList) {
    const rule = healthRuleFor(s.country);
    if (!rule) continue;
    const fresh = entryStaleness(rule, todayISO);
    for (const w of rule.vaccines) {
      if (!appliesNow(w, s.days, animalPlan)) continue;
      const cur = raised.get(w.vaccine) ?? { countries: [], src: rule, stale: false, expired: false };
      if (!cur.countries.includes(s.country)) cur.countries.push(s.country);
      cur.stale = cur.stale || fresh !== 'fresh';
      cur.expired = cur.expired || fresh === 'expired';
      raised.set(w.vaccine, cur);
    }
    if (rule.malaria === 'some-regions') {
      malaria.push({ country: s.country, note: rule.malariaNote ?? '', src: rule, stale: fresh !== 'fresh', expired: fresh === 'expired' });
    }
  }

  const out: ReadinessItem[] = [];
  for (const [id, r] of raised) {
    const v = VACCINES[id as keyof typeof VACCINES];
    const where = listAnd(r.countries);
    const need = v.spanDays + v.leadDays;
    const offset = need + CLINIC_BOOKING_BUFFER_DAYS;
    let timing: ReadinessTiming = 'ok';
    if (daysLeft < need) timing = 'no-fit';
    else if (daysLeft < offset) timing = 'tight';
    const course =
      v.doses > 1
        ? 'a ' + v.doses + ' dose course' + (v.spanDays ? ', ' + v.spanDays + ' days from first to last' : '')
        : 'one dose';
    let title: string;
    let notes: string;
    if (r.expired) {
      title = 'Ask a travel clinic about ' + v.name + ' for ' + where;
      notes = 'Our notes on ' + where + ' are out of date, so check the current advice at the official page below, then book a travel clinic visit.';
    } else if (timing === 'no-fit') {
      title = v.name + ': the full course no longer fits before you leave';
      notes =
        'A full course (' + course + ', then about ' + v.leadDays + ' days to take effect) usually needs about ' + need + ' days, and you leave in ' + Math.max(0, daysLeft) +
        '. Ask a travel clinic today what is still possible, such as a faster schedule or partial cover. ' + v.name + ' comes up for ' + where + ' (' + v.why + ').';
    } else {
      title = 'Book a travel clinic visit: ' + v.name;
      notes =
        v.name + ' comes up for ' + where + ' (' + v.why + '). A full course is ' + course + ', and it works best finished about ' + v.leadDays + ' days before you leave, so start by ' +
        monD(addDays(trip.startDate, -need)) + '. Clinics often book weeks ahead, so book by ' + monD(addDays(trip.startDate, -offset)) + '. Whether you need it is the clinic\'s call.' +
        (timing === 'tight' ? ' It still fits, but book now.' : '');
    }
    out.push(
      make(trip, {
        id: 'health-' + id,
        category: 'health',
        country: null,
        title,
        notes: notes + (r.stale && !r.expired ? ' Our notes were last written ' + r.src.writtenAt + '.' : ''),
        offsetDays: timing === 'no-fit' ? Math.max(0, daysLeft) : offset,
        timing,
        sourceUrl: r.src.sourceUrl,
        stale: r.stale,
      }),
    );
  }

  for (const m of malaria) {
    out.push(
      make(trip, {
        id: 'health-malaria-' + m.country.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        category: 'health',
        country: m.country,
        title: 'Ask a clinician about malaria prevention for ' + m.country,
        notes:
          m.expired
            ? 'Check the official page below for where malaria is a risk, then ask a clinician.'
            : 'Malaria risk in ' + m.country + ' is in some regions' + (m.note ? ': ' + m.note : '') + '. Whether you need anything, and what, is a clinician\'s call, and some preventive courses start before you leave. Bring your route to the visit.',
        offsetDays: MALARIA_ASK_DAYS,
        timing: 'info',
        sourceUrl: m.src.sourceUrl,
        stale: m.stale,
      }),
    );
  }
  return out;
}

// --------------------------------------------------------------- paperwork

function paperworkItems(trip: Trip, stayList: readonly Stay[], todayISO: string): ReadinessItem[] {
  const out: ReadinessItem[] = [];
  if (stayList.length === 0) return out;
  let months = 0;
  const named: string[] = [];
  for (const s of stayList) {
    const m = VALIDITY_MONTHS[s.country];
    if (m && m > months) months = m;
    if (m) named.push(s.country);
  }
  const need = months || GENERIC_VALIDITY_MONTHS;
  const d = new Date(trip.endDate + 'T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + need);
  const until = d.toISOString().slice(0, 10);
  out.push(
    make(trip, {
      id: 'paper-passport',
      category: 'paperwork',
      country: null,
      title: 'Check your passport is valid to ' + monD(until) + ', ' + until.slice(0, 4),
      notes:
        'Many countries want about ' + need + ' months of passport validity left after you leave' +
        (named.length ? ' (' + listAnd(named) + ' usually do)' : '') +
        '. Your trip ends ' + trip.endDate + ', so yours should run past ' + until + ', and it needs blank pages. Renewing can take weeks. The Trip tab can watch your expiry date.',
      offsetDays: PASSPORT_CHECK_DAYS,
      timing: 'info',
      sourceUrl: null,
    }),
  );
  for (const s of stayList) {
    const v = visaRuleFor(s.country);
    if (!v) continue;
    const fresh = entryStaleness(v, todayISO);
    out.push(
      make(trip, {
        id: 'paper-visa-' + s.country.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        category: 'paperwork',
        country: s.country,
        title: 'Check whether you need a visa for ' + s.country,
        notes:
          fresh === 'expired'
            ? 'Visa rules depend on your passport. Check the official page below.'
            : 'Visa rules depend on your passport. Visitors commonly use ' + v.routes + ', but check for yours on the official page. Start about ' + v.bufferDays + ' days before you leave. This is a planning buffer, not the official processing time. The app never applies for you.',
        offsetDays: Math.max(v.bufferDays, 14) + 14,
        timing: 'info',
        sourceUrl: v.applyUrl,
        stale: fresh !== 'fresh',
      }),
    );
  }
  return out;
}

// ------------------------------------------------------------ connectivity

function regionFor(countries: readonly string[]): string | null {
  if (countries.length < 2) return null;
  for (const [name, list] of Object.entries(ESIM_REGIONS)) {
    if (countries.every((c) => list.includes(c))) return name;
  }
  return null;
}

function connectivityItems(trip: Trip, stayList: readonly Stay[]): ReadinessItem[] {
  if (stayList.length === 0) return [];
  const countries = stayList.map((s) => s.country);
  const total = daysBetween(trip.startDate, trip.endDate) + 1;
  const region = regionFor(countries);
  const where = listAnd(countries);
  let body: string;
  if (region) {
    body =
      'You cross ' + countries.length + ' countries in the ' + region + ' region over about ' + total + ' days. One regional eSIM plan is usually simpler than a SIM in each country' +
      (total >= 28 ? ', though over a month a local SIM in the country where you stay longest is often cheaper' : '') + '.';
  } else if (countries.length === 1) {
    body =
      total >= 21
        ? 'A longer stay in ' + where + ' (about ' + total + ' days): a local SIM, bought on arrival with your passport, is often cheaper than a travel eSIM.'
        : 'A short stay in ' + where + ' (about ' + total + ' days): a country eSIM bought before you fly means data the moment you land.';
  } else {
    body =
      countries.length + ' countries (' + where + ') do not share one regional plan that we know of. Compare a global eSIM against a local SIM in each country, weighing the days you spend in each.';
  }
  return [
    make(trip, {
      id: 'connect-data',
      category: 'connectivity',
      country: null,
      title: 'Sort mobile data for ' + where,
      notes:
        body + ' As a rough start, maps and messages use 1 to 2 GB a week; more with video or hotspot. Check that your phone is unlocked and supports eSIM, and that a plan covers every country you list. Install an eSIM before you leave, while you have wifi.',
      offsetDays: CONNECT_DAYS,
      timing: 'info',
      sourceUrl: null,
    }),
  ];
}

// ------------------------------------------------------------------- money

function moneyItems(trip: Trip, stayList: readonly Stay[], todayISO: string): ReadinessItem[] {
  if (stayList.length === 0) return [];
  const lines: string[] = [];
  let anySmall = false;
  let stale = false;
  for (const s of stayList) {
    const r = moneyRuleFor(s.country);
    if (!r) continue;
    const fresh = entryStaleness(r, todayISO);
    if (fresh !== 'fresh') stale = true;
    if (fresh === 'expired') continue;
    const label = r.posture === 'cash-heavy' ? 'mostly cash' : r.posture === 'mixed' ? 'cards and cash' : 'mostly cards';
    lines.push(s.country + ': ' + label + (r.note ? ', ' + r.note : ''));
    if (r.smallBills) anySmall = true;
  }
  const rules =
    'Take cash out of ATMs in the local currency, and decline the machine\'s offer to convert it to your own currency. Keep a backup card in a different bag from your main one.' +
    (anySmall ? ' Carry small bills: change is hard to get for big ones.' : '');
  return [
    make(trip, {
      id: 'money-cash',
      category: 'money',
      country: null,
      title: 'Plan cash and cards for ' + listAnd(stayList.map((s) => s.country)),
      notes: (lines.length ? lines.join('. ') + '. ' : '') + rules + ' Tell your bank you are travelling if it asks.',
      offsetDays: MONEY_DAYS,
      timing: 'info',
      sourceUrl: null,
      stale,
    }),
  ];
}

// --------------------------------------------------------------- insurance

function insuranceItems(trip: Trip): ReadinessItem[] {
  return [
    make(trip, {
      id: 'insurance',
      category: 'insurance',
      country: null,
      title: 'Get travel insurance for ' + monD(trip.startDate) + ' to ' + monD(trip.endDate),
      notes:
        'Cover should span the whole trip, from ' + trip.startDate + ' to ' + trip.endDate + ', with a day or two of margin each side for delays. Check medical cover and evacuation, and any activities you plan (diving, riding a scooter). Before buying, check whether a program, rotation, employer, school or credit card already attaches cover, so you do not pay twice. Some cover only applies if you buy soon after booking, so check the terms.',
      offsetDays: INSURANCE_DAYS,
      timing: 'info',
      sourceUrl: null,
    }),
  ];
}

// ----------------------------------------------------------------- packing

function packingItems(
  trip: Trip,
  stayList: readonly Stay[],
  planItems: readonly Item[],
  home: string | null,
): ReadinessItem[] {
  const out: ReadinessItem[] = [];
  const hostel = planItems.filter((i) => HOSTEL_WORDS.test(itemText(i)));
  if (hostel.length > 0) {
    out.push(
      make(trip, {
        id: 'pack-hostel',
        category: 'packing',
        country: null,
        title: 'Pack a padlock and a quick dry towel',
        notes: 'You have ' + (hostel.length === 1 ? 'a hostel stay' : hostel.length + ' hostel stays') + ' in the plan. Hostel lockers rarely come with a lock, and towels are often extra.',
        offsetDays: PACK_DAYS,
        timing: 'info',
        sourceUrl: null,
      }),
    );
  }
  const water = planItems.filter((i) => WATER_WORDS.test(itemText(i)));
  if (water.length > 0) {
    out.push(
      make(trip, {
        id: 'pack-drybag',
        category: 'packing',
        country: null,
        title: 'Pack a dry bag',
        notes: 'Boat, water or waterfall days are in the plan. A dry bag keeps your phone, passport and cash safe.',
        offsetDays: PACK_DAYS,
        timing: 'info',
        sourceUrl: null,
      }),
    );
  }
  // Sockets: an adapter is likely when no plug type at home matches a type used at a destination.
  const homePlugs = home ? PLUG_TYPES[home] : undefined;
  const needing: string[] = [];
  const unknown: string[] = [];
  for (const s of stayList) {
    const there = PLUG_TYPES[s.country];
    if (!there) {
      unknown.push(s.country);
      continue;
    }
    if (homePlugs && !there.some((t) => homePlugs.includes(t))) needing.push(s.country);
  }
  if (homePlugs ? needing.length > 0 : stayList.length > 0) {
    const names = homePlugs ? needing : stayList.map((s) => s.country);
    out.push(
      make(trip, {
        id: 'pack-adapter',
        category: 'packing',
        country: null,
        title: 'Pack a plug adapter for ' + listAnd(names),
        notes: homePlugs
          ? 'The sockets in ' + listAnd(needing) + ' are probably not the ones you use at home (' + home + ': ' + homePlugs.join(', ') + '). A universal adapter covers every country on this trip. Check that your chargers take the local voltage.'
          : 'Sockets differ from country to country. Set your home country in Settings and this tells you which countries need an adapter; a universal adapter covers every country on this trip.',
        offsetDays: PACK_DAYS,
        timing: 'info',
        sourceUrl: PLUGS_SOURCE.sourceUrl,
      }),
    );
  }
  return out;
}

// -------------------------------------------------------------------- main

/**
 * Every practical readiness item for a trip, soonest due first. A domestic trip (every destination at
 * home) gets none, and countries at home never raise one. A trip already under way or over gets none.
 */
export function computeReadinessItems(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
  todayISO: string,
  options: ReadinessOptions = {},
): ReadinessItem[] {
  // A damaged date (an import gone wrong, a hand edited record) must never take the screen down.
  if (![todayISO, trip.startDate, trip.endDate].every(validIso)) return [];
  if (daysBetween(todayISO, trip.endDate) < 0) return [];
  const tripDays = days.filter((d) => d.tripId === trip.id);
  const tripItems = plan(items.filter((i) => i.tripId === trip.id));
  const home = options.home !== undefined ? (options.home ? (canonicalCountry(options.home) ?? null) : null) : getHomeCountry();
  const stayList = stays(trip, tripDays, tripItems, home);
  if (stayList.length === 0) return [];
  const started = daysBetween(todayISO, trip.startDate) < 0;
  const out: ReadinessItem[] = [
    // Health needs lead time before departure: nothing to raise once the trip has started.
    ...(started ? [] : healthItems(trip, stayList, tripItems, todayISO)),
    ...paperworkItems(trip, stayList, todayISO),
    ...connectivityItems(trip, stayList),
    ...moneyItems(trip, stayList, todayISO),
    ...insuranceItems(trip),
    ...packingItems(trip, stayList, tripItems, home),
  ];
  return out.sort((a, b) => (a.dueISO < b.dueISO ? -1 : a.dueISO > b.dueISO ? 1 : a.id < b.id ? -1 : 1));
}

// ------------------------------------------------------------- AI context

/**
 * The readiness items as plain lines for an AI prompt, so a plan it fills in comes out trip ready.
 * Carries only what is already in the trip prompt (countries, dates, activities) and the general
 * rules: no names, passport details, bookings or references. Nothing is a claim of fact: each line
 * says to confirm with the official page or a clinician.
 */
export function readinessPromptLines(items: readonly ReadinessItem[]): string[] {
  const lines: string[] = [];
  for (const i of items) {
    const when = i.timing === 'no-fit' ? 'no longer fits before departure' : 'by ' + i.dueISO;
    lines.push('- ' + i.title + ' (' + when + '). ' + i.notes.replace(/\s+/g, ' '));
  }
  return lines;
}

export const READINESS_PROMPT_HEADER =
  'TRIP READINESS. The app has computed these from my itinerary. Put each on the day it falls due as a check with that deadline (the "checks" list), keep the date on the date given, and do not turn any of them into something I have booked. Health lines are for me to raise with a travel clinic, not advice. Rules change, so each is a prompt to confirm on the official page, not a fact you should restate with more certainty than it has.';

export function readinessPromptBlock(items: readonly ReadinessItem[]): string {
  const lines = readinessPromptLines(items);
  return lines.length ? READINESS_PROMPT_HEADER + '\n' + lines.join('\n') : '';
}

