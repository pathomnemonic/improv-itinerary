// Framework-free search view. Renders a search input and day-grouped results.
import type { ItemStatus } from '../core/types';
import { validCalendarDate } from '../core/time';
import type {
  SearchField,
  SearchFilters,
  SearchGroup,
  SearchIndex,
  SearchResult,
  SearchResultKind,
} from '../core/search';
import { searchTrip } from '../core/search';

export const SEARCH_STRINGS = {
  label: 'Search trip',
  placeholder: 'Search plans and tasks',
  noResults: 'No results found.',
  emptyQuery: 'Type to search your trip.',
  noDay: 'No day',
  unknownDay: 'Unknown day',
  matchedPrefix: 'Matched: ',
  separator: ' · ',
  deadline: (date: string): string => `Due ${date}`,
  kinds: {
    anchor: 'Fixed',
    bench: 'Ideas',
    booking: 'Booking',
    check: 'Tasks',
  } satisfies Record<SearchResultKind, string>,
  statuses: {
    planned: 'Planned',
    done: 'Done',
    // The status value stays "dropped" in the data; its rendered
    // name follows the action that sets it (iteration 8: "Remove
    // from itinerary", so the state reads "Removed").
    dropped: 'Removed',
  } satisfies Record<ItemStatus, string>,
  fields: {
    title: 'Title',
    notes: 'Notes',
    conditions: 'Conditions',
    place: 'Route',
    address: 'Address',
    provider: 'Provider',
    reference: 'Booking reference',
    carrier: 'Carrier',
    flightNumber: 'Flight number',
  } satisfies Record<SearchField, string>,
} as const;

export interface SearchViewOptions {
  index: SearchIndex;
  onSelect: (dayId: string | null, itemId: string | null) => void;
  filters?: SearchFilters;
  initialQuery?: string;
  /** Plain question answerer (core/ask.ts); null falls back to search. */
  ask?: (query: string) => { title: string; lines: readonly string[]; dayId: string | null } | null;
}

export interface SearchViewHandle {
  setIndex(index: SearchIndex): void;
  setFilters(filters: SearchFilters): void;
  focus(): void;
  destroy(): void;
}

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});

export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  // The numeric Date constructor normalizes impossible components
  // instead of failing (February 31 becomes March), so an invalid
  // stored date would render as a different, plausible date. Validate
  // the components as a real calendar date and fall back to the raw
  // string, visibly unformatted, when they are not one.
  if (!validCalendarDate(year, month, day)) return iso;
  // Build on a leap year so every valid month and day exists, then
  // pin the literal year: the constructor maps year arguments 0 to
  // 99 onto 1900 to 1999, which would print the wrong weekday.
  const d = new Date(2000, month - 1, day);
  d.setFullYear(year);
  return DATE_FORMAT.format(d);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function groupHeading(group: SearchGroup): string {
  const s = SEARCH_STRINGS;
  if (group.dayId === null) return s.noDay;
  if (group.date === null) return s.unknownDay;
  const date = formatDate(group.date);
  return group.dayTitle ? `${date}${s.separator}${group.dayTitle}` : date;
}

function renderResult(result: SearchResult, onSelect: SearchViewOptions['onSelect']): HTMLLIElement {
  const s = SEARCH_STRINGS;
  const li = el('li', 'search__result');
  const button = el('button', `search__result-button search__result--${result.kind}`);
  button.type = 'button';
  button.append(el('span', 'search__result-title', result.title));
  const meta = [s.kinds[result.kind], s.statuses[result.status]];
  if (result.deadline) meta.push(s.deadline(formatDate(result.deadline)));
  button.append(el('span', 'search__result-meta', meta.join(s.separator)));
  const matched = result.matches
    .map((m) => `${s.fields[m.field]}:${m.text}`)
    .join(s.separator);
  button.append(el('span', 'search__result-matches', s.matchedPrefix + matched));
  button.addEventListener('click', () => onSelect(result.dayId, result.itemId));
  li.append(button);
  return li;
}

export function mountSearchView(
  root: HTMLElement,
  options: SearchViewOptions,
): SearchViewHandle {
  const s = SEARCH_STRINGS;
  let index = options.index;
  let filters = options.filters ?? {};
  let query = options.initialQuery ?? '';

  root.classList.add('search');
  root.textContent = '';

  const label = el('label', 'search__label', s.label);
  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'search__input';
  input.placeholder = s.placeholder;
  input.setAttribute('aria-label', s.label);
  input.setAttribute('autocomplete', 'off');
  input.value = query;
  label.append(input);

  const list = el('section', 'search__results');
  const empty = el('p', 'search__empty', s.emptyQuery);
  list.append(empty);
  root.append(label, list);

  function render(): void {
    const groups = searchTrip(index, query, filters);
    list.textContent = '';
    if (query.trim().length === 0) {
      list.append(el('p', 'search__empty', s.emptyQuery));
      return;
    }
    if (groups.length === 0 && !options.ask?.(query)) {
      list.append(el('p', 'search__empty search__empty--no-results', s.noResults));
      return;
    }
    const answer = options.ask?.(query) ?? null;
    if (answer) {
      const card = el('section', 'search__answer');
      card.append(el('h2', 'search__answer-title', answer.title));
      for (const line of answer.lines) card.append(el('p', 'search__answer-line', line));
      if (answer.dayId) {
        const go = el('button', 'btn-tertiary search__answer-go', 'Show it in the plan');
        go.setAttribute('type', 'button');
        go.addEventListener('click', () => options.onSelect(answer.dayId, null));
        card.append(go);
      }
      list.append(card);
    }
    if (groups.length === 0 && answer) return;
    for (const group of groups) {
      const section = el('section', 'search__group');
      section.append(el('h2', 'search__group-heading', groupHeading(group)));
      const items = el('ul', 'search__group-items');
      for (const result of group.results) {
        items.append(renderResult(result, options.onSelect));
      }
      section.append(items);
      list.append(section);
    }
  }

  input.addEventListener('input', () => {
    query = input.value;
    render();
  });

  render();

  return Object.freeze({
    setIndex(next: SearchIndex): void {
      index = next;
      render();
    },
    setFilters(next: SearchFilters): void {
      filters = next;
      render();
    },
    focus(): void {
      input.focus();
    },
    destroy(): void {
      root.textContent = '';
      root.classList.remove('search');
    },
  });
}
