// The unified import format: "Improv Itinerary import v1", a single JSON
// document that carries a whole trip (days, timed entries, bookings,
// the bench of ideas, and decision points). It is what the traveler's
// own AI is asked to produce (itineraryPromptText), and it is what the
// app can read with no guessing, so an AI plan, a converted Google Doc
// and a Muse artifact all arrive in one shape.
//
// Reading is lenient about the wrapper and strict about the content:
// the reply may carry prose, a code fence, smart quotes, comments or
// trailing commas (extractJsonText repairs those), but a date or time
// the document states badly is never guessed. A bad field becomes a
// warning the review screen shows, and the entry is kept with the
// field left empty, so nothing the AI wrote is lost. Only a missing
// trip date range (and no dated days to derive one from) stops the
// import, with a ready made correction request the traveler can paste
// back into their AI.

import { addDays, labelToMinutes, monthNumber, validCalendarDate } from '../core/time';
import type { GuideSection } from '../core/types';
import { isGuideSection } from '../core/guide';

export const IMPORT_FORMAT = 'improv-itinerary';
export const IMPORT_VERSION = 1;

export type PlanItemType = 'anchor' | 'booking' | 'idea';
export type PlanBookingSubtype = 'flight' | 'hotel' | 'tour' | 'transport' | 'other';

export interface PlanBooking {
  subtype: PlanBookingSubtype;
  provider: string;
  reference: string;
  address: string;
  url: string;
  flightNumber: string;
  fromCode: string;
  toCode: string;
  ticketNumber: string;
  paidWith: string;
}

export interface PlanItem {
  type: PlanItemType;
  title: string;
  startMin: number | null;
  endMin: number | null;
  durationMin: number | null;
  daypart: 'morning' | 'afternoon' | 'evening' | null;
  place: string;
  notes: string;
  costAmount: number | null;
  costMaxAmount: number | null;
  costCurrency: string | null;
  // 'dropped' puts the entry on the backup plans list instead of the day.
  dropped: boolean;
  booking: PlanBooking | null;
  weather: 'rain' | 'dry' | 'any' | null;
  energy: 'low' | 'high' | 'any' | null;
}

export interface PlanChoice {
  label: string;
  scope: 'day' | 'evening' | 'block';
  options: PlanItem[];
}

export type PlanEntry = { item: PlanItem } | { choice: PlanChoice };

export interface PlanDay {
  date: string;
  title: string;
  note: string;
  entries: PlanEntry[];
}

export interface PlanCheck {
  title: string;
  deadline: string;
  date: string | null;
}

export interface PlanGuideNote {
  section: GuideSection;
  title: string;
  body: string;
  place: string;
  // 'traveler' when the note came from the traveler's own material,
  // 'ai' (the default) when the AI wrote it from general knowledge.
  origin: 'ai' | 'traveler';
}

export interface PlanContact {
  name: string;
  relationship: string;
  phone: string;
  email: string;
}

export interface ImportPlan {
  title: string;
  startDate: string;
  endDate: string;
  destinations: string[];
  days: PlanDay[];
  ideas: PlanItem[];
  checks: PlanCheck[];
  packing: string[];
  guide: PlanGuideNote[];
  contacts: PlanContact[];
  warnings: string[];
}

export type ParseJsonResult =
  | { ok: true; plan: ImportPlan }
  | { ok: false; error: string; fixRequest: string };

// ---------- Finding the JSON in a messy reply ----------

function straighten(text: string): string {
  return text
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/ /g, ' ');
}

// First balanced {...} that is not inside a string.
function firstBalancedObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function stripCommentsAndCommas(json: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === '/' && json[i + 1] === '/') {
      while (i < json.length && json[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && json[i + 1] === '*') {
      i += 2;
      while (i < json.length && !(json[i] === '*' && json[i + 1] === '/')) i++;
      i += 1;
    } else {
      out += c;
    }
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

// Pulls the JSON text out of a reply: prefers a fenced block that
// parses to an object, else the first balanced object.
export function extractJsonText(raw: string): string | null {
  const text = straighten(raw);
  const candidates: string[] = [];
  for (const m of text.matchAll(/```(?:json|JSON)?\s*\n?([\s\S]*?)```/g)) {
    const obj = firstBalancedObject(m[1]);
    if (obj) candidates.push(obj);
  }
  const loose = firstBalancedObject(text);
  if (loose) candidates.push(loose);
  if (candidates.length === 0) return null;
  // A reply can hold an example or a note beside the real itinerary:
  // prefer the block that looks like one (the format marker, then a days
  // list), and among equals the longest.
  const score = (c: string): number =>
    (/"format"\s*:\s*"improv-itinerary"/.test(c) ? 4 : 0) + (/"days"\s*:\s*\[/.test(c) ? 2 : 0) + (/"startDate"/.test(c) ? 1 : 0);
  let best = candidates[0];
  for (const c of candidates) {
    if (score(c) > score(best) || (score(c) === score(best) && c.length > best.length)) best = c;
  }
  return stripCommentsAndCommas(best);
}

// ---------- Field readers ----------

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function pick(o: Obj, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k];
  return undefined;
}

export function normalizeDate(value: unknown): string | null {
  const s = str(value);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validCalendarDate(y, mo, d) ? iso(y, mo, d) : null;
  }
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/);
  if (m) {
    const mo = monthNumber(m[2]);
    if (mo && validCalendarDate(Number(m[3]), mo, Number(m[1]))) return iso(Number(m[3]), mo, Number(m[1]));
  }
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
  if (m) {
    const mo = monthNumber(m[1]);
    if (mo && validCalendarDate(Number(m[3]), mo, Number(m[2]))) return iso(Number(m[3]), mo, Number(m[2]));
  }
  return null;
}

function iso(y: number, m: number, d: number): string {
  return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

export function normalizeTime(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 1440) return Math.round(value);
  const s = str(value).replace(/\./g, '').replace(/\s+/g, ' ');
  if (!s) return null;
  const direct = labelToMinutes(s.replace(/^(\d{1,2})\s*(am|pm)$/i, '$1:00 $2').replace(/(\d)(am|pm)$/i, '$1 $2'));
  if (direct !== null) return direct;
  const bare = s.match(/^(\d{1,2})h(\d{2})?$/i);
  if (bare) return labelToMinutes(bare[1] + ':' + (bare[2] ?? '00'));
  return null;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  const s = str(v).toLowerCase();
  return (allowed as readonly string[]).includes(s) ? (s as T) : null;
}

const SUBTYPES: readonly PlanBookingSubtype[] = ['flight', 'hotel', 'tour', 'transport', 'other'];

function subtypeOf(v: unknown): PlanBookingSubtype {
  const s = str(v).toLowerCase();
  if (SUBTYPES.includes(s as PlanBookingSubtype)) return s as PlanBookingSubtype;
  if (/(stay|lodg|accommod|hostel|apartment|bnb)/.test(s)) return 'hotel';
  if (/(train|bus|ferry|transfer|taxi|rail|metro|car)/.test(s)) return 'transport';
  if (/(event|ticket|activity|show|class|museum)/.test(s)) return 'tour';
  return 'other';
}

function readItem(raw: unknown, where: string, warnings: string[], forceType?: PlanItemType): PlanItem | null {
  if (!isObj(raw)) {
    warnings.push(where + ': an entry was not an object and was skipped.');
    return null;
  }
  const title = str(pick(raw, 'title', 'name', 'what'));
  if (!title) {
    warnings.push(where + ': an entry had no title and was skipped.');
    return null;
  }
  const typeRaw = str(pick(raw, 'type', 'kind')).toLowerCase();
  let type: PlanItemType =
    forceType ?? (typeRaw === 'booking' || typeRaw === 'idea' || typeRaw === 'anchor' ? typeRaw : 'anchor');
  if (!forceType && (typeRaw === 'bench' || typeRaw === 'optional' || typeRaw === 'suggestion')) type = 'idea';
  const bookingObj = isObj(raw.booking) ? raw.booking : null;
  if (!forceType && bookingObj && type === 'anchor') type = 'booking';

  const startRaw = pick(raw, 'start', 'startTime', 'time', 'from');
  const endRaw = pick(raw, 'end', 'endTime', 'until', 'to');
  const startMin = startRaw === undefined ? null : normalizeTime(startRaw);
  const endMin = endRaw === undefined ? null : normalizeTime(endRaw);
  if (startRaw !== undefined && startMin === null) warnings.push(where + ': "' + title + '" has a start time that could not be read ("' + str(startRaw) + '"), so it has no time.');
  if (endRaw !== undefined && endMin === null) warnings.push(where + ': "' + title + '" has an end time that could not be read ("' + str(endRaw) + '").');
  const durRaw = pick(raw, 'durationMin', 'duration', 'minutes');
  const dur = typeof durRaw === 'number' && durRaw > 0 && durRaw < 1440 ? Math.round(durRaw) : null;

  const costObj = isObj(raw.cost) ? raw.cost : null;
  const amountRaw = costObj ? costObj.amount : pick(raw, 'costAmount', 'price');
  const amount = typeof amountRaw === 'number' && Number.isFinite(amountRaw) && amountRaw >= 0 ? amountRaw : null;
  const maxRaw = costObj ? pick(costObj, 'max', 'to') : pick(raw, 'costMaxAmount');
  const amountMax = typeof maxRaw === 'number' && Number.isFinite(maxRaw) && amount !== null && maxRaw > amount ? maxRaw : null;
  const currencyRaw = costObj ? costObj.currency : pick(raw, 'costCurrency', 'currency');
  const currency = /^[A-Za-z]{3}$/.test(str(currencyRaw)) ? str(currencyRaw).toUpperCase() : null;

  const place = str(pick(raw, 'place', 'location', 'where', 'venue'));
  let notes = str(pick(raw, 'notes', 'note', 'description', 'why'));
  const url = bookingObj ? str(bookingObj.url) : str(pick(raw, 'url', 'link'));
  if (url && !notes.includes(url)) notes = notes ? notes + ' ' + url : url;

  let booking: PlanBooking | null = null;
  if (type === 'booking') {
    const b = bookingObj ?? {};
    booking = {
      subtype: subtypeOf(pick(b, 'kind', 'subtype', 'type') ?? raw.subtype),
      provider: str(pick(b, 'provider', 'company', 'carrier')),
      reference: str(pick(b, 'reference', 'confirmation', 'ref')),
      address: str(pick(b, 'address')) || place,
      url,
      flightNumber: str(pick(b, 'flightNumber', 'flight')),
      fromCode: str(pick(b, 'fromCode', 'from')).toUpperCase().slice(0, 4),
      toCode: str(pick(b, 'toCode', 'to')).toUpperCase().slice(0, 4),
      ticketNumber: str(pick(b, 'ticketNumber', 'ticket')),
      paidWith: str(pick(b, 'paidWith', 'card', 'payment')),
    };
  }
  const idea = isObj(raw.idea) ? raw.idea : raw;
  return {
    type,
    title,
    startMin,
    endMin,
    durationMin: dur,
    daypart: oneOf(pick(idea, 'daypart', 'part'), ['morning', 'afternoon', 'evening'] as const),
    place,
    notes,
    costAmount: amount,
    costMaxAmount: amountMax,
    costCurrency: amount !== null ? currency : null,
    dropped: ['dropped', 'backup'].includes(str(pick(raw, 'status')).toLowerCase()),
    booking,
    weather: type === 'idea' ? oneOf(idea.weather, ['rain', 'dry', 'any'] as const) : null,
    energy: type === 'idea' ? oneOf(idea.energy, ['low', 'high', 'any'] as const) : null,
  };
}

// ---------- The reader ----------

function fixRequestFor(problem: string): string {
  return (
    'The itinerary you gave me could not be imported: ' +
    problem +
    ' Please send the whole itinerary again as ONE JSON object in a single code block, following the format I gave you, with every date as YYYY-MM-DD and every time as 24 hour HH:MM. No text outside the code block.'
  );
}

export function parseItineraryJson(raw: string): ParseJsonResult {
  const jsonText = extractJsonText(raw);
  if (!jsonText) {
    const error = 'No JSON object was found in what was pasted.';
    return { ok: false, error, fixRequest: fixRequestFor(error) };
  }
  let doc: unknown;
  try {
    doc = JSON.parse(jsonText);
  } catch (e) {
    const error = 'The JSON could not be read (' + (e instanceof Error ? e.message : 'syntax error') + ').';
    return { ok: false, error, fixRequest: fixRequestFor(error) };
  }
  if (!isObj(doc)) {
    const error = 'The JSON was not an object.';
    return { ok: false, error, fixRequest: fixRequestFor(error) };
  }
  // Some AIs nest the plan one level down ({"itinerary": {...}}).
  const root: Obj = isObj(doc.itinerary) ? doc.itinerary : isObj(doc.trip) && Array.isArray(doc.days) ? doc : doc;
  const tripObj: Obj = isObj(root.trip) ? root.trip : root;
  const warnings: string[] = [];

  if (root.version !== undefined && root.version !== IMPORT_VERSION) {
    warnings.push('The file says version ' + str(root.version) + '; this app reads version ' + IMPORT_VERSION + '. It was read as best it could be.');
  }

  const days: PlanDay[] = [];
  const dayList = Array.isArray(root.days) ? root.days : [];
  dayList.forEach((rawDay, i) => {
    const where = 'Day ' + (i + 1);
    if (!isObj(rawDay)) {
      warnings.push(where + ' was not an object and was skipped.');
      return;
    }
    const date = normalizeDate(rawDay.date);
    if (!date) {
      warnings.push(where + ' has no readable date ("' + str(rawDay.date) + '"), so it was skipped.');
      return;
    }
    const entries: PlanEntry[] = [];
    const list = Array.isArray(rawDay.items) ? rawDay.items : Array.isArray(rawDay.entries) ? rawDay.entries : [];
    for (const e of list) {
      if (isObj(e) && (Array.isArray(e.options) || str(e.type).toLowerCase() === 'choice')) {
        const options = (Array.isArray(e.options) ? e.options : [])
          .map((o: unknown) => readItem(o, where, warnings, 'anchor'))
          .filter((x: PlanItem | null): x is PlanItem => x !== null);
        if (options.length < 2) {
          // A decision needs two sides. One option is just an entry.
          if (options.length === 1) entries.push({ item: options[0] });
          else warnings.push(where + ': a choice with no options was skipped.');
          continue;
        }
        const scope = oneOf(e.scope, ['day', 'evening', 'block'] as const) ?? 'block';
        entries.push({ choice: { label: str(pick(e, 'label', 'title')) || 'Choose one', scope, options } });
        continue;
      }
      const item = readItem(e, where, warnings);
      if (item) entries.push({ item });
    }
    days.push({ date, title: str(rawDay.title), note: str(pick(rawDay, 'note', 'notes', 'summary')), entries });
  });

  const ideas: PlanItem[] = [];
  const ideaList = Array.isArray(root.ideas) ? root.ideas : Array.isArray(root.bench) ? root.bench : [];
  for (const e of ideaList) {
    const item = readItem(e, 'Ideas', warnings, 'idea');
    if (item) ideas.push(item);
  }

  const checks: PlanCheck[] = [];
  for (const raw of Array.isArray(root.checks) ? root.checks : Array.isArray(root.tasks) ? root.tasks : []) {
    if (!isObj(raw)) continue;
    const title = str(pick(raw, 'title', 'name'));
    const deadline = normalizeDate(pick(raw, 'deadline', 'due', 'date'));
    if (!title) continue;
    if (!deadline) {
      warnings.push('A task ("' + title + '") has no readable deadline and was skipped.');
      continue;
    }
    checks.push({ title, deadline, date: normalizeDate(raw.day) });
  }
  const packing: string[] = [];
  for (const raw of Array.isArray(root.packing) ? root.packing : []) {
    const label = isObj(raw) ? str(pick(raw, 'label', 'title', 'name')) : str(raw);
    if (label) packing.push(label);
  }
  const guide: PlanGuideNote[] = [];
  for (const raw of Array.isArray(root.guide) ? root.guide : []) {
    if (!isObj(raw)) continue;
    const title = str(pick(raw, 'title', 'name'));
    if (!title) {
      warnings.push('A guide note had no title and was skipped.');
      continue;
    }
    const sec = str(raw.section).toLowerCase().replace(/\s+/g, '-');
    const section: GuideSection = isGuideSection(sec) ? sec : 'other';
    if (!isGuideSection(sec)) warnings.push('The guide note "' + title + '" has an unknown section ("' + str(raw.section) + '"), so it went under Other notes.');
    guide.push({ section, title, body: str(pick(raw, 'body', 'notes', 'text')), place: str(raw.place), origin: str(raw.origin).toLowerCase() === 'traveler' ? 'traveler' : 'ai' });
  }
  // Anything the AI could not place anywhere else: kept, never dropped.
  for (const raw of Array.isArray(root.leftovers) ? root.leftovers : Array.isArray(root.unplaced) ? root.unplaced : []) {
    const text = isObj(raw) ? str(pick(raw, 'text', 'body', 'note')) : str(raw);
    if (!text) continue;
    const about = isObj(raw) ? str(pick(raw, 'about', 'title', 'place')) : '';
    guide.push({ section: 'other', title: about || 'From your original itinerary', body: text, place: '', origin: 'traveler' });
  }
  const contacts: PlanContact[] = [];
  for (const raw of Array.isArray(root.contacts) ? root.contacts : Array.isArray(root.emergencyContacts) ? root.emergencyContacts : []) {
    if (!isObj(raw)) continue;
    const name = str(raw.name);
    const phone = str(raw.phone);
    if (!name || !phone) {
      warnings.push('An emergency contact needs a name and a phone number, so one was skipped.');
      continue;
    }
    contacts.push({ name, phone, relationship: str(raw.relationship), email: str(raw.email) });
  }

  days.sort((a, b) => a.date.localeCompare(b.date));
  // Two entries for one date merge, keeping order.
  const merged: PlanDay[] = [];
  for (const d of days) {
    const last = merged[merged.length - 1];
    if (last && last.date === d.date) {
      last.entries.push(...d.entries);
      last.title = last.title || d.title;
      last.note = [last.note, d.note].filter(Boolean).join('\n');
    } else merged.push(d);
  }

  let startDate = normalizeDate(pick(tripObj, 'startDate', 'start', 'from'));
  let endDate = normalizeDate(pick(tripObj, 'endDate', 'end', 'to'));
  if ((!startDate || !endDate) && merged.length > 0) {
    if (!startDate) startDate = merged[0].date;
    if (!endDate) endDate = merged[merged.length - 1].date;
    warnings.push('The trip dates were taken from the first and last dated day.');
  }
  if (!startDate || !endDate) {
    const error = 'The trip has no start and end date and no dated days.';
    return { ok: false, error, fixRequest: fixRequestFor(error) };
  }
  if (endDate < startDate) {
    warnings.push('The end date was before the start date, so the two were swapped.');
    [startDate, endDate] = [endDate, startDate];
  }
  // A day outside the range widens it rather than dropping the day.
  if (merged.length > 0) {
    if (merged[0].date < startDate) {
      startDate = merged[0].date;
      warnings.push('The trip start moved earlier to include the first listed day.');
    }
    if (merged[merged.length - 1].date > endDate) {
      endDate = merged[merged.length - 1].date;
      warnings.push('The trip end moved later to include the last listed day.');
    }
  }
  if (addDays(startDate, 400) < endDate) {
    const error = 'The trip is longer than 400 days, which looks like a date typo.';
    return { ok: false, error, fixRequest: fixRequestFor(error) };
  }

  const destRaw = pick(tripObj, 'destinations', 'cities', 'places');
  const destinations = (Array.isArray(destRaw) ? destRaw : typeof destRaw === 'string' ? destRaw.split(',') : [])
    .map(str)
    .filter(Boolean);
  const title = str(pick(tripObj, 'title', 'name')) || (destinations[0] ? 'Trip to ' + destinations[0] : 'Imported trip');
  if (merged.length === 0 && ideas.length === 0 && guide.length === 0) warnings.push('The file lists no days and no ideas, so the trip will be empty.');

  return { ok: true, plan: { title, startDate, endDate, destinations, days: merged, ideas, checks, packing, guide, contacts, warnings } };
}

// Does the text look like this format, before a full read? Used by
// the import hub to route a paste.
export function looksLikeItineraryJson(raw: string): boolean {
  const t = extractJsonText(raw);
  if (!t) return false;
  return /"days"\s*:/.test(t) || /"format"\s*:\s*"improv-itinerary"/.test(t);
}

// ---------- The prompt the traveler gives their AI ----------

export type PromptMode = 'plan' | 'convert';

export const ITINERARY_JSON_EXAMPLE = `{
  "format": "improv-itinerary",
  "version": 1,
  "trip": {
    "title": "Lisbon long weekend",
    "startDate": "2027-05-14",
    "endDate": "2027-05-17",
    "destinations": ["Lisbon"]
  },
  "days": [
    {
      "date": "2027-05-14",
      "title": "Arrival and Alfama",
      "note": "Easy first day. Jet lag is the real schedule.",
      "items": [
        {
          "type": "booking",
          "title": "Flight ZZ 204 to Lisbon",
          "start": "08:40",
          "end": "12:05",
          "booking": { "kind": "flight", "provider": "Sample Air", "reference": "", "ticketNumber": "", "paidWith": "Travel debit card", "flightNumber": "ZZ 204", "from": "KEF", "to": "LIS" },
          "cost": { "amount": 210, "currency": "EUR" },
          "notes": "Chosen so the first afternoon stays free."
        },
        {
          "type": "anchor",
          "title": "Check in at Sample Guesthouse",
          "start": "15:00",
          "place": "Rua de Exemplo 12, Alfama",
          "cost": { "amount": 340, "currency": "EUR" }
        },
        {
          "type": "anchor",
          "title": "Airport to Alfama by metro and tram",
          "start": "13:00",
          "durationMin": 60,
          "cost": { "amount": 2, "max": 4, "currency": "EUR" },
          "notes": "Metro to Baixa, then tram 28 or a short walk. A taxi is about 15 to 20 EUR."
        },
        {
          "type": "anchor",
          "title": "Day trip to Sintra",
          "status": "dropped",
          "notes": "Dropped to keep the first days light. Put it back if the weather is great."
        },
        {
          "type": "idea",
          "title": "Sunset at Miradouro da Senhora do Monte",
          "daypart": "evening",
          "durationMin": 60,
          "idea": { "weather": "dry", "energy": "low" },
          "notes": "Skip if it rains. Free."
        },
        {
          "type": "choice",
          "label": "Dinner",
          "scope": "evening",
          "options": [
            { "title": "Fado dinner in Alfama", "start": "20:30", "cost": { "amount": 45, "currency": "EUR" } },
            { "title": "Seafood at the riverside market", "start": "20:00" }
          ]
        }
      ]
    }
  ],
  "ideas": [
    { "title": "Tile museum", "durationMin": 90, "idea": { "weather": "rain", "energy": "low" }, "notes": "Good rainy day backup." }
  ],
  "checks": [
    { "title": "Check passport is valid for 6 months after the trip", "deadline": "2027-04-30" },
    { "title": "Online check in for ZZ 204", "deadline": "2027-05-13", "day": "2027-05-14" }
  ],
  "packing": ["Passport", "Plug adapter", "Light rain jacket"],
  "guide": [
    { "section": "money", "title": "Cards and cash", "place": "Portugal", "body": "Cards work almost everywhere. Withdraw cash from bank ATMs only." },
    { "section": "connectivity", "title": "eSIM", "body": "Install an EU data eSIM before the flight." },
    { "section": "health", "title": "Travel insurance", "body": "Policy details and the claims phone number go here." },
    { "section": "getting-around", "title": "Trams and metro", "place": "Lisbon", "body": "Buy a rechargeable card at any metro station." },
    { "section": "emergency", "title": "Emergency numbers", "place": "Portugal", "body": "112 for police, ambulance and fire (English spoken). Tourist police: Lisbon has a desk at Praca dos Restauradores." },
    { "section": "safety", "title": "Pickpockets on trams and in Alfama", "place": "Lisbon", "body": "Pickpocketing on the busy 28 tram and at viewpoints is the usual risk. Carry your phone in a front pocket. Drug sellers in Baixa are a nuisance, not a danger: say no and keep walking." },
    { "section": "health", "title": "Health basics", "place": "Portugal", "body": "Tap water is safe. EU health card covers EU citizens; others need insurance. Pharmacies (farmacia, green cross) give first advice." },
    { "section": "customs", "title": "Tipping and dining", "place": "Portugal", "body": "Tipping is small: round up or leave 5 to 10 percent. Bread and olives on the table are charged if you eat them." },
    { "section": "practical", "title": "Plugs and holidays", "place": "Portugal", "body": "Type F plug, 230 V. Public holidays in this window: 25 April (before the trip), 1 May." },
    { "section": "arrival", "title": "Entry", "place": "Portugal", "body": "Check the entry rule for your passport before you fly; many passports get 90 days visa free in the Schengen area." },
    { "section": "people", "origin": "traveler", "title": "Ines (host in Alfama)", "place": "Lisbon", "body": "Meets us at the door at 15:00. Speaks English and Spanish. Allergic to cats." }
  ],
  "leftovers": [
    { "about": "Parking", "text": "Original note: the rental car must be back by 18:00 on the last day." }
  ],
  "contacts": [
    { "name": "Sample Contact", "relationship": "Sibling", "phone": "+351 210 000 000" }
  ]
}`;

const RULES = [
  'Reply with ONE JSON object inside a single code block marked json. No text before or after it.',
  'Dates are YYYY-MM-DD. Times are 24 hour HH:MM in the local time of the place. Leave a time out if it is not known; never guess one.',
  '"type" is one of: "booking" (something already paid or reserved: flights, stays, tours, trains), "anchor" (a fixed plan with a time that is not a booking), "idea" (optional, nice to have, not committed), or "choice" (a decision between 2 or more options for the same slot).',
  'Put each idea the traveler has not committed to under "idea" items on a day, or in the top level "ideas" list if it belongs to no particular day.',
  'Never invent booking references, confirmation numbers, prices or links. Use "" for a reference you do not have. Only put a cost when it was stated.',
  'Use "notes" for the reason behind a choice, tips and alternatives you weighed. Keep each note under 300 characters.',
  'Every day between startDate and endDate that has anything planned gets a "days" entry. Order items by time.',
  'Prices: "cost": {"amount": 8, "max": 12, "currency": "EUR"} when the price is a range (amount is the low end). A booking may carry "ticketNumber" and "paidWith" (a label like "Amex ending 1234", never a full card number).',
  'An item that was considered and dropped keeps its place with "status": "dropped" (it goes to the backup plans list). Never delete anything.',
  '"checks" are tasks with a deadline (visas, check ins, printouts). "packing" is a list of strings. "contacts" are emergency contacts with a phone number.',
  '"guide" notes hold practical knowledge that is not a plan item. "section" is one of: emergency, safety, health, money, connectivity, getting-around, arrival, customs, practical, stay, people, other. If something has no field, put it in a guide note instead of leaving it out.',
  'DESTINATION KNOWLEDGE: for EVERY country in the trip (and for each city where it differs), add guide notes from your own general knowledge even if the traveler never mentioned them, with "place" set to the country or city. Cover: "emergency" (the police, ambulance and fire numbers, the general emergency number, whether English is spoken, tourist police if any); "safety" (the crimes and scams that actually target visitors there, which areas or times need care, and what to do); "health" (water safety, recommended vaccines or health risks, pharmacies, what insurance to carry); "money" (currency, cards versus cash, ATM tips, tipping norms); "connectivity" (SIM or eSIM options, roaming); "getting-around" (the local transport apps and cards, taxi and ride apps, airport transfers); "customs" (etiquette, dress, laws visitors break by accident); "practical" (plug type and voltage, opening hours, public holidays that fall during the trip); "arrival" (entry rule for the traveler\'s passport if known, arrival forms). One note per topic, each under 400 characters, plain sentences, no markdown.',
  'NOTHING GETS LOST. Everything the traveler gave you must end up somewhere in this file. A note about a place goes in that item\'s or day\'s "notes", or in a guide note with "place" set. A note about a person (a host, guide, friend, driver) goes in a "people" guide note titled with their name, with their details in the body. Preferences, reasons, warnings, links, phone numbers, opening hours, prices, packing thoughts: put them with the thing they belong to. Mark any guide note that comes from the traveler\'s own material with "origin": "traveler". Anything you truly cannot place goes in the top level "leftovers" list as {"about": "short label", "text": "the original words"}. Do not summarise away detail: copy it.',
  'Before you reply, check your work: go through the traveler\'s material line by line and confirm each name, time, number, note and link appears somewhere in your JSON. Add what is missing, then reply.',
  'Be honest about what you know. Only state numbers, prices and rules you are confident of. Never invent a phone number, address or price. If a rule or price changes often, say so in the note ("verify before you go"). If you are not sure of something, leave it out rather than guess. The app labels these notes as AI written so the traveler checks them.',
];

export function itineraryPromptText(mode: PromptMode = 'plan'): string {
  const intro =
    mode === 'plan'
      ? "I'm planning a trip and I'll use an app called Improv Itinerary to carry it. First ask me up to five short questions (where, dates, who is going, which passport I hold, pace, what I already booked), then build the itinerary. When you have what you need, reply in the exact format below."
      : "Below this message I'll paste an itinerary I already have (a document, notes, or another AI's answer). Convert it into the exact format below. Keep everything in it: do not add, drop or reorder plans, and put anything you cannot place in a day's \"note\". If dates are missing, ask me.";
  return [
    intro,
    '',
    'FORMAT RULES',
    ...RULES.map((r, i) => i + 1 + '. ' + r),
    '',
    'EXAMPLE OF THE FORMAT (invented trip):',
    '```json',
    ITINERARY_JSON_EXAMPLE,
    '```',
  ].join('\n');
}
