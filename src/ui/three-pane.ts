// Three-pane planner: the wide-screen Plan view (launch list A5).
// Trip card left, day timeline middle, route map right.
// Mounts only at ≥1100 px (the existing wide breakpoint).
// Framework free. All user text via textContent, never innerHTML.

import type { Trip, Day, Item, BookingDetails } from '../core/types';
import type { ForecastProvider } from '../services/weather';
import type { DayRoute } from '../services/day-route';
import type { DayStop, LatLng } from '../core/day-map';
import { dateLabel, durationWords, minutesToLabel } from '../core/time';
import {
  heroPlaceFor,
  heroPhotoFor,
  placePhotoFor,
  tripCoverPhotoFor,
  timeTextFor,
  heroAccentIndex,
} from './journey';
import { forecastChipText, coordinatesForPlace, type DailyForecast } from '../core/forecast';
import { formatTemp } from '../core/prefs';
import { sizedPhotoRef } from '../data/license-ledger';
import { buildDayStops } from '../core/day-map';
import { buildDayMapModel, mountDayMap, type DayMapHandle } from './day-map';
import { defaultDayMapAdapterFactory } from './day-map-maplibre';
import { mountPlanDetail, type PlanDetailPane } from './plan-detail';
import { cityForDay } from '../core/jit';

// ---- Helpers ----------------------------------------------------------------

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function preferredScrollBehavior(): ScrollBehavior {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return 'instant' as ScrollBehavior;
  }
  return 'smooth';
}

/** Day letter for the weather strip: M, T, W, T, F, S, S */
function dayLetter(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00');
  return ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()] ?? '?';
}

// ---- Route stops derivation -------------------------------------------------

export interface RouteStop {
  place: string;
  nights: number;
  days: number;
  firstDayId: string;
  photoRef: string | null;
  photoCredit: string | null;
}

/**
 * Derive the trip's route stops from its days and items: one entry per
 * distinct place (by heroPlaceFor), in day order, with the number of
 * nights counted from the stay items' own night/nights fields (the same
 * stayPresence shape the journey already carries) and the number of days
 * counted from the days themselves.
 */
export function routeStopsFor(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
): RouteStop[] {
  const stops: RouteStop[] = [];
  let current: RouteStop | null = null;
  for (const day of days) {
    const dayItems = items.filter((i) => i.dayId === day.id && i.status !== 'dropped');
    const place = heroPlaceFor(day, dayItems, trip.destinations) ?? '';
    if (place === '') {
      if (current) current.days += 1;
      continue;
    }
    if (current && current.place === place) {
      current.days += 1;
    } else {
      const photo = heroPhotoFor(place);
      current = {
        place,
        nights: 0,
        days: 1,
        firstDayId: day.id,
        photoRef: photo ? sizedPhotoRef(photo.imageRef, 960) : null,
        photoCredit: photo ? photo.credit + ' · ' + photo.license : null,
      };
      stops.push(current);
    }
    // Count nights from stay items on this day
    for (const item of dayItems) {
      if (
        item.kind === 'booking' &&
        item.booking?.subtype === 'hotel' &&
        item.booking.nights != null &&
        item.booking.nights > 0
      ) {
        current.nights += item.booking.nights;
      }
    }
  }
  return stops;
}

// ---- Status tag derivation --------------------------------------------------

/**
 * The status tag for a timeline row, from the item's own fields only.
 * Returns null when no status can be honestly stated.
 */
export function statusTagFor(item: Item): string | null {
  if (item.status === 'done') return 'Done';
  if (item.booking) {
    const b = item.booking;
    if (b.partySize != null && b.partySize > 0) {
      return b.partySize + (b.partySize === 1 ? ' ticket' : ' tickets');
    }
    if (b.reference && b.reference.trim() !== '') return 'Booked';
  }
  if (item.costAmount != null && item.costAmount > 0) {
    const currency = item.costCurrency ?? '';
    return currency + ' ' + item.costAmount.toFixed(item.costAmount % 1 === 0 ? 0 : 2);
  }
  if (item.costAmount === 0 || (item.costAmount == null && item.kind === 'bench')) {
    // Only say Free when the item explicitly carries zero cost
    if (item.costAmount === 0) return 'Free';
  }
  return null;
}

// ---- The first flight -------------------------------------------------------

export function firstFlightItem(items: readonly Item[]): Item | null {
  return (
    items.find(
      (i) =>
        i.status !== 'dropped' &&
        i.kind === 'booking' &&
        i.booking?.subtype === 'flight' &&
        i.booking.fromCode &&
        i.booking.toCode,
    ) ?? null
  );
}

// ---- Mount options ----------------------------------------------------------

export interface ThreePaneOptions {
  trip: Trip;
  days: Day[];
  allItems: Item[];
  forecast: ForecastProvider;
  resolveCoords: (item: Item) => LatLng | null;
  loadRoute: (stops: readonly DayStop[]) => Promise<DayRoute | null>;
  onEdit: (itemId: string) => void;
  onSelect: (item: Item) => void;
  /** Extra summary rows (planned costs, spent, budget, saved ideas), computed by the caller from real figures. */
  summaryRows?: readonly { label: string; value: string }[];
}

export interface ThreePaneHandle {
  destroy: () => void;
}

// ---- Mount ------------------------------------------------------------------

export function mountThreePane(
  container: HTMLElement,
  options: ThreePaneOptions,
): ThreePaneHandle {
  const { trip, days, allItems, forecast } = options;
  let destroyed = false;
  let selectedDayId = days[0]?.id ?? '';
  let mapHandle: DayMapHandle | null = null;
  let mapSeq = 0;
  let mappedDayId = '';
  let detail: PlanDetailPane | null = null;

  const root = document.createElement('div');
  root.className = 'three-pane';
  container.appendChild(root);

  // ---- LEFT PANE: Trip card ----
  const leftPane = document.createElement('aside');
  leftPane.className = 'three-pane__left';
  leftPane.setAttribute('aria-label', 'Trip summary');

  // Cover
  const cover = tripCoverPhotoFor(trip, allItems);
  const coverEl = document.createElement('div');
  coverEl.className = 'three-pane__cover';
  if (cover) {
    const img = document.createElement('img');
    img.className = 'three-pane__cover-img';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.src = sizedPhotoRef(cover.imageRef, 960);
    img.addEventListener('error', () => img.remove());
    coverEl.appendChild(img);
  }
  const titleEl = document.createElement('h2');
  titleEl.className = 'three-pane__trip-title';
  titleEl.textContent = trip.title;
  coverEl.appendChild(titleEl);
  const dateRange = document.createElement('p');
  dateRange.className = 'three-pane__trip-dates muted';
  dateRange.textContent = dateLabel(trip.startDate) + ' to ' + dateLabel(trip.endDate);
  coverEl.appendChild(dateRange);
  leftPane.appendChild(coverEl);

  // Summary rows
  const summaryList = document.createElement('ul');
  summaryList.className = 'three-pane__summary plain';
  const addSummaryRow = (label: string, count: number | string): void => {
    const li = document.createElement('li');
    li.className = 'three-pane__summary-row';
    const labelEl = document.createElement('span');
    labelEl.textContent = label;
    const countEl = document.createElement('span');
    countEl.className = 'muted';
    countEl.textContent = String(count);
    li.append(labelEl, countEl);
    summaryList.appendChild(li);
  };
  addSummaryRow('Itinerary', days.length + (days.length === 1 ? ' day' : ' days'));
  const plannedItems = allItems.filter((i) => i.status !== 'dropped');
  addSummaryRow('Items', plannedItems.length);
  for (const r of options.summaryRows ?? []) addSummaryRow(r.label, r.value);
  leftPane.appendChild(summaryList);

  // Route stops
  const routeStops = routeStopsFor(trip, days, allItems);
  if (routeStops.length > 0) {
    const routeHeading = document.createElement('h3');
    routeHeading.className = 'three-pane__route-heading';
    routeHeading.textContent = 'The route';
    leftPane.appendChild(routeHeading);

    const routeGrid = document.createElement('div');
    routeGrid.className = 'three-pane__route-grid';
    for (const stop of routeStops) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'three-pane__route-stop';
      btn.setAttribute(
        'aria-label',
        stop.place +
          ', ' +
          (stop.nights > 0
            ? stop.nights + (stop.nights === 1 ? ' night' : ' nights')
            : stop.days + (stop.days === 1 ? ' day' : ' days')),
      );
      if (stop.photoRef) {
        const thumb = document.createElement('img');
        thumb.className = 'three-pane__route-thumb';
        thumb.alt = '';
        thumb.src = stop.photoRef;
        thumb.addEventListener('error', () => thumb.remove());
        btn.appendChild(thumb);
      }
      const name = document.createElement('span');
      name.className = 'three-pane__route-name';
      name.textContent = stop.place;
      const nights = document.createElement('span');
      nights.className = 'three-pane__route-nights muted';
      nights.textContent =
        stop.nights > 0
          ? stop.nights + (stop.nights === 1 ? ' night' : ' nights')
          : stop.days + (stop.days === 1 ? ' day' : ' days');
      btn.append(name, nights);
      btn.addEventListener('click', () => selectDay(stop.firstDayId));
      routeGrid.appendChild(btn);
    }
    leftPane.appendChild(routeGrid);
  }

  // Weather strip
  const weatherStrip = document.createElement('div');
  weatherStrip.className = 'three-pane__weather';
  weatherStrip.hidden = true;
  leftPane.appendChild(weatherStrip);

  // Load weather asynchronously
  const weatherDays = days.slice(0, 7);
  let weatherLoaded = 0;
  const weatherCells: (DailyForecast | null)[] = new Array(weatherDays.length).fill(null);
  for (const [idx, day] of weatherDays.entries()) {
    const dayItems = allItems.filter((i) => i.dayId === day.id);
    const place = cityForDay(day, dayItems)?.city ?? null;
    if (!place) {
      weatherLoaded++;
      continue;
    }
    void Promise.resolve()
      .then(() => forecast.forecastFor(place, day.date))
      .then((f) => {
        if (destroyed) return;
        weatherCells[idx] = f;
        weatherLoaded++;
        if (weatherLoaded >= weatherDays.length) renderWeather();
      })
      .catch(() => {
        weatherLoaded++;
        if (weatherLoaded >= weatherDays.length) renderWeather();
      });
  }

  function renderWeather(): void {
    const valid = weatherCells.filter((c) => c !== null);
    if (valid.length === 0) return;
    weatherStrip.hidden = false;
    weatherStrip.replaceChildren();
    const heading = document.createElement('p');
    heading.className = 'three-pane__weather-heading muted';
    heading.textContent = 'First week';
    weatherStrip.appendChild(heading);
    const cells = document.createElement('div');
    cells.className = 'three-pane__weather-cells';
    for (const [idx, f] of weatherCells.entries()) {
      if (!f) continue;
      const cell = document.createElement('div');
      cell.className = 'three-pane__weather-cell';
      const letter = document.createElement('span');
      letter.className = 'three-pane__weather-day';
      letter.textContent = dayLetter(weatherDays[idx].date);
      const label = document.createElement('span');
      label.className = 'three-pane__weather-label';
      label.textContent = f.label;
      const temps = document.createElement('span');
      temps.className = 'three-pane__weather-temps';
      temps.textContent = formatTemp(f.highC) + ' / ' + formatTemp(f.lowC);
      cell.append(letter, label, temps);
      cells.appendChild(cell);
    }
    weatherStrip.appendChild(cells);
  }

  // Flight card
  const flight = firstFlightItem(allItems);
  if (flight && flight.booking) {
    const b = flight.booking;
    const flightCard = document.createElement('div');
    flightCard.className = 'three-pane__flight';
    const codes = document.createElement('p');
    codes.className = 'three-pane__flight-codes';
    codes.textContent = (b.fromCode ?? '') + '  →  ' + (b.toCode ?? '');
    flightCard.appendChild(codes);
    if (b.departureUtc || b.arrivalUtc) {
      const times = document.createElement('p');
      times.className = 'three-pane__flight-times muted';
      const parts: string[] = [];
      if (b.departureUtc) {
        const d = new Date(b.departureUtc);
        parts.push(minutesToLabel(d.getHours() * 60 + d.getMinutes()));
      }
      if (b.arrivalUtc) {
        const d = new Date(b.arrivalUtc);
        parts.push(minutesToLabel(d.getHours() * 60 + d.getMinutes()));
      }
      times.textContent = parts.join(' to ');
      flightCard.appendChild(times);
    }
    const details: string[] = [];
    if (b.flightNumber) details.push(b.flightNumber);
    if (b.gate) details.push('Gate ' + b.gate);
    if (b.seat) details.push('Seat ' + b.seat);
    if (details.length > 0) {
      const meta = document.createElement('p');
      meta.className = 'three-pane__flight-meta muted';
      meta.textContent = details.join(' · ');
      flightCard.appendChild(meta);
    }
    leftPane.appendChild(flightCard);
  }

  // ---- MIDDLE PANE: Day timeline ----
  const middlePane = document.createElement('section');
  middlePane.className = 'three-pane__middle';
  middlePane.setAttribute('aria-label', 'Day timeline');

  // Day header
  const dayHeader = document.createElement('header');
  dayHeader.className = 'three-pane__day-header';
  const dayHeaderDate = document.createElement('h2');
  dayHeaderDate.className = 'three-pane__day-date';
  const dayHeaderRoute = document.createElement('p');
  dayHeaderRoute.className = 'three-pane__day-route muted';
  dayHeader.append(dayHeaderDate, dayHeaderRoute);
  middlePane.appendChild(dayHeader);

  // Week strip
  const weekStrip = document.createElement('nav');
  weekStrip.className = 'three-pane__week-strip';
  weekStrip.setAttribute('aria-label', 'Days of the trip');
  const todayIso = new Date().toISOString().slice(0, 10);
  for (const day of days) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'three-pane__week-day';
    if (day.date === todayIso) btn.classList.add('three-pane__week-day--today');
    btn.dataset.day = day.id;
    const parts = day.date.split('-');
    btn.textContent = (parts[2] ?? '').replace(/^0/, '');
    btn.setAttribute('aria-label', dateLabel(day.date));
    btn.addEventListener('click', () => selectDay(day.id));
    weekStrip.appendChild(btn);
  }
  weekStrip.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    const btns = Array.from(weekStrip.querySelectorAll<HTMLButtonElement>('button'));
    const idx = btns.findIndex((b) => b.dataset.day === selectedDayId);
    const next = ev.key === 'ArrowRight' ? idx + 1 : idx - 1;
    if (next >= 0 && next < btns.length) {
      btns[next].focus();
      btns[next].click();
    }
  });
  middlePane.appendChild(weekStrip);

  // Timeline content
  const timelineEl = document.createElement('div');
  timelineEl.className = 'three-pane__timeline';
  middlePane.appendChild(timelineEl);

  // ---- RIGHT PANE: Route map ----
  const rightPane = document.createElement('aside');
  rightPane.className = 'three-pane__right';
  rightPane.setAttribute('aria-label', 'Trip route map');

  const mapHost = document.createElement('div');
  mapHost.className = 'three-pane__map-host';
  rightPane.appendChild(mapHost);

  const detailHost = document.createElement('div');
  detailHost.className = 'three-pane__detail-host';
  rightPane.appendChild(detailHost);

  detail = mountPlanDetail(detailHost, options.onEdit);

  // ---- Assembly ----
  root.append(leftPane, middlePane, rightPane);

  // ---- Day selection ----
  function selectDay(dayId: string): void {
    if (destroyed) return;
    selectedDayId = dayId;
    renderDayHeader();
    renderTimeline();
    renderMap();
    // Update week strip
    for (const btn of Array.from(
      weekStrip.querySelectorAll<HTMLButtonElement>('button'),
    )) {
      const on = btn.dataset.day === dayId;
      btn.classList.toggle('three-pane__week-day--selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    }
    // Update route stop highlights
    for (const btn of Array.from(
      root.querySelectorAll<HTMLButtonElement>('.three-pane__route-stop'),
    )) {
      btn.classList.remove('three-pane__route-stop--active');
    }
    const stop = routeStops.find((s) => s.firstDayId === dayId);
    if (stop) {
      const idx = routeStops.indexOf(stop);
      const btns = root.querySelectorAll<HTMLButtonElement>('.three-pane__route-stop');
      if (btns[idx]) btns[idx].classList.add('three-pane__route-stop--active');
    }
  }

  function renderDayHeader(): void {
    const day = days.find((d) => d.id === selectedDayId);
    if (!day) return;
    dayHeaderDate.textContent = dateLabel(day.date);
    const dayItems = allItems.filter(
      (i) => i.dayId === day.id && i.status !== 'dropped',
    );
    const place = heroPlaceFor(day, dayItems, trip.destinations);
    dayHeaderRoute.textContent = day.title || place || '';
  }

  function renderTimeline(): void {
    const day = days.find((d) => d.id === selectedDayId);
    if (!day) return;
    timelineEl.replaceChildren();
    const dayItems = allItems
      .filter((i) => i.dayId === day.id && i.status !== 'dropped')
      .sort((a, b) => {
        const aMin = a.startMin ?? 9999;
        const bMin = b.startMin ?? 9999;
        return aMin - bMin || a.sortOrder - b.sortOrder;
      });

    if (dayItems.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'Nothing planned for this day yet.';
      timelineEl.appendChild(empty);
      return;
    }

    const list = document.createElement('ul');
    list.className = 'three-pane__items plain';
    for (const item of dayItems) {
      const row = document.createElement('li');
      row.className = 'three-pane__item';
      row.dataset.itemId = item.id;

      // Time
      const time = document.createElement('span');
      time.className = 'three-pane__item-time';
      time.textContent = timeTextFor(item);
      row.appendChild(time);

      // Thumbnail
      const photo = placePhotoFor(item);
      if (photo) {
        const thumb = document.createElement('img');
        thumb.className = 'three-pane__item-thumb';
        thumb.alt = '';
        thumb.src = sizedPhotoRef(photo.imageRef, 960);
        thumb.addEventListener('error', () => thumb.remove());
        row.appendChild(thumb);
      }

      // Title and sub
      const body = document.createElement('div');
      body.className = 'three-pane__item-body';
      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'three-pane__item-title';
      titleBtn.textContent = item.title || 'Untitled stop';
      titleBtn.addEventListener('click', () => {
        detail?.show(item);
        options.onSelect(item);
      });
      body.appendChild(titleBtn);

      // Sub note: gloss or duration
      const sub = item.gloss
        ?? (item.durationMin != null ? durationWords(item.durationMin) : null);
      if (sub && sub !== time.textContent) {
        const subEl = document.createElement('p');
        subEl.className = 'three-pane__item-sub muted';
        subEl.textContent = sub;
        body.appendChild(subEl);
      }
      row.appendChild(body);

      // Status tag
      const tag = statusTagFor(item);
      if (tag) {
        const tagEl = document.createElement('span');
        tagEl.className = 'three-pane__item-tag muted';
        tagEl.textContent = tag;
        row.appendChild(tagEl);
      }

      list.appendChild(row);
    }
    timelineEl.appendChild(list);
  }

  function renderMap(): void {
    const day = days.find((d) => d.id === selectedDayId);
    if (!day) return;

    // The map follows the selected day: its stops are numbered 1..n and routed in order, so the day
    // you are reading is the only one drawn (numbers never repeat, and no route hops between days).
    const dayItems = allItems.filter(
      (i) => i.dayId === day.id && i.status !== 'dropped',
    );
    const allDayStops: DayStop[] = buildDayStops(dayItems, options.resolveCoords);

    if (allDayStops.length === 0) {
      mapHost.replaceChildren();
      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent = 'No stop on this day carries a known place yet.';
      mapHost.appendChild(note);
      return;
    }

    const mapOptions = {
      stops: allDayStops,
      route: null as DayRoute | null,
      corridor: [] as never[],
      selectedItemId: null as string | null,
      onSelect: (item: Item) => {
        // Find which day this item belongs to
        const itemDay = days.find((d) => d.id === item.dayId);
        if (itemDay && itemDay.id !== selectedDayId) {
          selectDay(itemDay.id);
        }
        detail?.show(item);
        options.onSelect(item);
      },
    };

    // A new day is a new set of places, often a different city: mount a fresh map so it frames the
    // day's stops from scratch (an update on the old view left the pins out of sight), and tell it there
    // is no bottom sheet to leave room for.
    if (mapHandle && mappedDayId !== day.id) {
      mapHandle.destroy();
      mapHandle = null;
      mapHost.replaceChildren();
    }
    mappedDayId = day.id;
    if (!mapHandle) {
      mapHandle = mountDayMap(mapHost, mapOptions, defaultDayMapAdapterFactory);
      mapHandle.setBottomInset(0);
    } else {
      mapHandle.update(mapOptions);
    }

    // Load route
    const seq = ++mapSeq;
    void options.loadRoute(allDayStops).then((route) => {
      if (destroyed || seq !== mapSeq || !mapHandle) return;
      mapHandle.update({ ...mapOptions, route });
    }).catch(() => undefined);
  }

  // ---- Initial render ----
  selectDay(selectedDayId);

  return {
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      mapSeq++;
      mapHandle?.destroy();
      mapHandle = null;
      root.remove();
    },
  };
}
