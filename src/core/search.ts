// Offline, read-only trip search for Improv Itinerary.
import type { Day, Item, Check } from './types';
import type { ItemKind, ItemStatus } from './types';

export type SearchField =
  | 'title'
  | 'notes'
  | 'conditions'
  | 'place'
  | 'address'
  | 'provider'
  | 'reference'
  | 'carrier'
  | 'flightNumber';

export interface SearchMatch {
  field: SearchField;
  text: string;
}

export type SearchResultKind = ItemKind | 'check';

export interface SearchResult {
  kind: SearchResultKind;
  id: string;
  dayId: string | null;
  itemId: string | null;
  title: string;
  status: ItemStatus;
  deadline: string | null;
  matches: readonly SearchMatch[];
}

export interface SearchGroup {
  dayId: string | null;
  date: string | null;
  dayTitle: string | null;
  results: readonly SearchResult[];
}

export interface SearchFilters {
  dayId?: string | null;
  kinds?: readonly SearchResultKind[];
  statuses?: readonly ItemStatus[];
}

export interface SearchIndex {
  readonly days: readonly Day[];
  readonly entries: readonly IndexEntry[];
}

interface IndexEntry {
  kind: SearchResultKind;
  id: string;
  dayId: string | null;
  itemId: string | null;
  title: string;
  status: ItemStatus;
  deadline: string | null;
  fields: readonly IndexedField[];
}

interface IndexedField {
  field: SearchField;
  text: string;
}

function tokenize(value: string): string[] {
  // Unicode aware: letters and numbers in any script are word
  // characters, so accented Latin stays inside its word ("café",
  // "Zürich", "São") and non Latin titles and queries (Japanese,
  // Chinese, Arabic, Cyrillic) tokenize at all. The same tokenizer
  // runs on indexed field text and on the query, so both sides agree.
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 0);
}

function stringifyConditions(value: Item['conditions']): string {
  if (value === null || value === undefined) return '';
  return Object.values(value)
    .map((entry) => String(entry))
    .join(' ');
}

function normalizeQuery(query: string): string[] {
  return tokenize(query);
}

function matchesPrefix(token: string, fieldText: string): boolean {
  return tokenize(fieldText).some((word) => word.startsWith(token));
}

function matchField(token: string, fieldText: string): boolean {
  return fieldText.length > 0 && matchesPrefix(token, fieldText);
}

interface DayInfo {
  readonly date: string;
  readonly title: string;
}

function addField(fields: IndexedField[], field: SearchField, value: string | null | undefined): void {
  if (value === null || value === undefined) return;
  const text = value.trim();
  if (text.length === 0) return;
  fields.push(Object.freeze({ field, text }));
}

function itemFields(item: Item): readonly IndexedField[] {
  const fields: IndexedField[] = [];
  addField(fields, 'title', item.title);
  addField(fields, 'notes', item.notes);
  addField(fields, 'conditions', stringifyConditions(item.conditions));
  if (item.booking) {
    addField(fields, 'address', item.booking.address);
    addField(fields, 'provider', item.booking.provider);
    // The booking subtype is searchable too, so 'hotel' or 'flight' finds it.
    addField(fields, 'provider', item.booking.subtype);
    addField(fields, 'reference', item.booking.reference);
    addField(fields, 'place', item.booking.fromCity);
    addField(fields, 'place', item.booking.toCity);
    addField(fields, 'place', item.booking.fromCode);
    addField(fields, 'place', item.booking.toCode);
    if (item.booking.subtype === 'flight') {
      addField(fields, 'carrier', item.booking.carrier);
      addField(fields, 'carrier', item.booking.carrierName);
      addField(fields, 'flightNumber', item.booking.flightNumber);
      if (item.booking.carrier && item.booking.flightNumber) {
        addField(fields, 'flightNumber', `${item.booking.carrier}${item.booking.flightNumber}`);
        addField(fields, 'flightNumber', `${item.booking.carrier} ${item.booking.flightNumber}`);
      }
    }
  }
  return Object.freeze(fields);
}

// ---------- index ----------

interface SortKey {
  groupRank: number; // 0 known day, 1 unknown day id, 2 no day
  date: string;
  dayId: string;
  typeRank: number; // 0 item, 1 check
  startMin: number;
  sortOrder: number;
  text: string;
}

function compareKeys(a: SortKey, b: SortKey): number {
  return (
    a.groupRank - b.groupRank ||
    a.date.localeCompare(b.date) ||
    a.dayId.localeCompare(b.dayId) ||
    a.typeRank - b.typeRank ||
    a.startMin - b.startMin ||
    a.sortOrder - b.sortOrder ||
    a.text.localeCompare(b.text)
  );
}

export function buildSearchIndex(
  days: readonly Day[],
  items: readonly Item[],
  checks: readonly Check[],
): SearchIndex {
  const dayInfo = new Map<string, DayInfo>();
  for (const d of days) dayInfo.set(d.id, Object.freeze({ date: d.date, title: d.title }));
  const itemDay = new Map<string, string>();
  for (const i of items) itemDay.set(i.id, i.dayId);
  const groupPart = (dayId: string | null): Pick<SortKey, 'groupRank' | 'date' | 'dayId'> => {
    if (dayId === null) return { groupRank: 2, date: '', dayId: '' };
    const info = dayInfo.get(dayId);
    return info ? { groupRank: 0, date: info.date, dayId } : { groupRank: 1, date: '', dayId };
  };
  const keyed: { key: SortKey; entry: IndexEntry }[] = [];
  for (const item of items) {
    keyed.push({
      key: {
        ...groupPart(item.dayId),
        typeRank: 0,
        startMin: item.startMin ?? Number.MAX_SAFE_INTEGER,
        sortOrder: item.sortOrder,
        text: item.title,
      },
      entry: Object.freeze({
        kind: item.kind,
        id: item.id,
        dayId: item.dayId,
        itemId: item.id,
        title: item.title,
        status: item.status,
        deadline: null,
        fields: Object.freeze(itemFields(item)),
      }),
    });
  }
  for (const check of checks) {
    const dayId = check.dayId ?? (check.itemId ? itemDay.get(check.itemId) ?? null : null);
    const fields: IndexedField[] = [];
    addField(fields, 'title', check.title);
    keyed.push({
      key: {
        ...groupPart(dayId),
        typeRank: 1,
        startMin: 0,
        sortOrder: 0,
        text: `${check.deadline}\u0000${check.title}`,
      },
      entry: Object.freeze({
        kind: 'check' as const,
        id: check.id,
        dayId,
        itemId: check.itemId,
        title: check.title,
        status: (check.done ? 'done' : 'planned') as ItemStatus,
        deadline: check.deadline,
        fields: Object.freeze(fields),
      }),
    });
  }
  keyed.sort((a, b) => compareKeys(a.key, b.key));
  return Object.freeze({
    days: Object.freeze([...days]),
    entries: Object.freeze(keyed.map((entry) => entry.entry)),
  });
}

export function searchTrip(
  index: SearchIndex,
  query: string,
  filters: SearchFilters = {},
): SearchGroup[] {
  const tokens = normalizeQuery(query);
  if (tokens.length === 0) return [];
  const found = new Map<string, { dayId: string | null; date: string | null; dayTitle: string | null; results: SearchResult[] }>();
  const matchedEntries = index.entries.filter((entry) => {
    if (filters.dayId !== undefined && filters.dayId !== null && entry.dayId !== filters.dayId) {
      return false;
    }
    if (filters.kinds !== undefined && filters.kinds.length > 0 && !filters.kinds.includes(entry.kind)) {
      return false;
    }
    if (filters.statuses !== undefined && filters.statuses.length > 0 && !filters.statuses.includes(entry.status)) {
      return false;
    }
    return tokens.every((token) =>
      entry.fields.some((entryField) => matchField(token, entryField.text)),
    );
  });
  for (const entry of matchedEntries) {
    const day = entry.dayId === null ? null : index.days.find((d) => d.id === entry.dayId);
    const key = entry.dayId ?? '';
    const group = found.get(key) ?? {
      dayId: entry.dayId,
      date: day?.date ?? null,
      dayTitle: day?.title ?? null,
      results: [] as SearchResult[],
    };
    const matches: SearchMatch[] = entry.fields
      .filter((entryField) => tokens.some((token) => matchField(token, entryField.text)))
      .map((entryField) => Object.freeze({ field: entryField.field, text: entryField.text }));
    group.results.push(
      Object.freeze({
        kind: entry.kind,
        id: entry.id,
        dayId: entry.dayId,
        itemId: entry.itemId,
        title: entry.title,
        status: entry.status,
        deadline: entry.deadline,
        matches: Object.freeze(matches),
      }),
    );
    found.set(key, group);
  }
  return [...found.values()].map((group) =>
    Object.freeze({
      ...group,
      results: Object.freeze(group.results),
    }),
  );
}
