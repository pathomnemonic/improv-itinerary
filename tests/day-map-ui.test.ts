import { describe, expect, it } from 'vitest';
import {
  buildDayMapModel,
  formatDistanceM,
  mountDayMap,
  type DayMapAdapterFactory,
  type DayMapModel,
} from '../src/ui/day-map';
import { mountDayView } from '../src/ui/day-list';
import { buildDayStops, type LatLng } from '../src/core/day-map';
import type { DayRoute } from '../src/services/day-route';
import type { Day, Item } from '../src/core/types';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

function textOf(el: FakeElement): string {
  // FakeElement's textContent already aggregates descendants.
  return el.textContent;
}

async function settle(predicate: () => boolean, tries = 60): Promise<void> {
  for (let i = 0; i < tries; i++) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  if (!predicate()) throw new Error('condition never settled');
}

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'bench',
    title: 'Item ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-01-01T00:00:00Z',
    ...patch,
  };
}

const day: Day = { id: 'd', tripId: 't', date: '2027-05-15', title: 'Day', note: '' };

const A: LatLng = { lat: 38.6916, lng: -9.2159 };
const B: LatLng = { lat: 38.7139, lng: -9.1335 };
const C: LatLng = { lat: 38.7071, lng: -9.1459 };

function threeStops() {
  const tower = item({ title: 'Tower', startMin: 540, endMin: 600 });
  const castle = item({ kind: 'booking', title: 'Castle booking', startMin: 630, endMin: 690 });
  const market = item({ title: 'Market', startMin: 720, endMin: 780 });
  const coords = new Map([
    [tower.id, A],
    [castle.id, B],
    [market.id, C],
  ]);
  const items = [tower, castle, market];
  const stops = buildDayStops(items, (i) => coords.get(i.id) ?? null);
  return { tower, castle, market, items, stops, coords };
}

const ROUTE: DayRoute = {
  geometry: [A, { lat: 38.7, lng: -9.18 }, B, C],
  legs: [
    { distanceM: 7600, durationSec: 900 },
    { distanceM: 1500, durationSec: 600 },
  ],
  totalDistanceM: 9100,
  totalDurationSec: 1500,
};

describe('buildDayMapModel', () => {
  it('numbers pins in day order and labels legs from the routed line', () => {
    const { stops, castle } = threeStops();
    const model = buildDayMapModel(stops, ROUTE, castle.id);
    expect(model.degraded).toBe(false);
    expect(model.pins.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(model.pins[1].fixed).toBe(true);
    expect(model.pins[1].selected).toBe(true);
    expect(model.linePoints).toEqual(ROUTE.geometry);
    expect(model.legs[0].label).toBe('7.6 km \u00B7 15 minutes');
    expect(model.legs[1].label).toBe('1.5 km \u00B7 10 minutes');
    expect(model.summary).toContain('9.1 km');
  });

  it('OFFLINE PATH: no route means straight lines and no numbers anywhere', () => {
    const { stops } = threeStops();
    const model = buildDayMapModel(stops, null, null);
    expect(model.degraded).toBe(true);
    expect(model.linePoints).toEqual([A, B, C]);
    expect(model.legs.every((l) => l.label === null)).toBe(true);
    expect(model.summary).toContain('straight lines');
    expect(model.summary).not.toMatch(/\d+\s*(km|minutes)/);
  });

  it('formats distances the map way', () => {
    expect(formatDistanceM(850)).toBe('850 m');
    expect(formatDistanceM(7600)).toBe('7.6 km');
  });
});

describe('mountDayMap', () => {
  it('hands pins to the adapter, renders corridor candidates, and routes pin taps to onSelect', async () => {
    installFakeDocument();
    const { stops, tower } = threeStops();
    const models: DayMapModel[] = [];
    let pinClick: ((itemId: string) => void) | null = null;
    const adapter: DayMapAdapterFactory = async (_canvas, model, callbacks) => {
      models.push(model);
      pinClick = callbacks.onPinClick;
      return {
        update: (m) => {
          models.push(m);
        },
        destroy: () => undefined,
      };
    };
    const selected: Item[] = [];
    let optimizeClicks = 0;
    const container = new FakeElement('div');
    const handle = mountDayMap(
      container as unknown as HTMLElement,
      {
        stops,
        route: ROUTE,
        corridor: [
          { candidateId: 'x', name: 'Pastéis de Belém bakery', coords: C, distanceM: 320 },
        ],
        selectedItemId: null,
        onSelect: (i) => selected.push(i),
        onOptimize: () => {
          optimizeClicks += 1;
        },
      },
      adapter,
    );
    await settle(() => models.length >= 1);
    expect(models[0].pins.map((p) => p.title)).toEqual(['Tower', 'Castle booking', 'Market']);
    expect(textOf(container)).toContain('Pastéis de Belém bakery');
    expect(textOf(container)).toContain('Ideas near this route');
    pinClick!(tower.id);
    expect(selected.map((i) => i.title)).toEqual(['Tower']);
    const optimizeBtn = findByClass(container, 'day-map__optimize')[0];
    expect(optimizeBtn.hidden).toBe(false);
    optimizeBtn.dispatch('click', {});
    expect(optimizeClicks).toBe(1);
    handle.setSelected(tower.id);
    const last = models[models.length - 1];
    expect(last.pins.find((p) => p.itemId === tower.id)?.selected).toBe(true);
    handle.destroy();
  });

  it('FALLBACK: an adapter that rejects, or throws on update, still leaves the numbered list', async () => {
    installFakeDocument();
    const { stops } = threeStops();
    const rejecting: DayMapAdapterFactory = async () => {
      throw new Error('boom');
    };
    const c1 = new FakeElement('div');
    mountDayMap(c1 as unknown as HTMLElement, { stops, route: null, corridor: [], selectedItemId: null }, rejecting);
    await settle(() => findByClass(c1, 'day-map__fallback-row').length === 3);

    let calls = 0;
    const throwing: DayMapAdapterFactory = async () => ({
      update: () => {
        calls += 1;
        if (calls > 1) throw new Error('bad update');
      },
      destroy: () => undefined,
    });
    const c2 = new FakeElement('div');
    const h2 = mountDayMap(c2 as unknown as HTMLElement, { stops, route: null, corridor: [], selectedItemId: null }, throwing);
    await settle(() => calls >= 1);
    h2.setSelected(stops[0].item.id);
    expect(findByClass(c2, 'day-map__fallback-row').length).toBe(3);
  });

  it('never states a blank leg or total when the numbers are unusable', () => {
    const { stops } = threeStops();
    const route: DayRoute = {
      geometry: stops.map((s) => s.coords),
      legs: [
        { distanceM: Number.NaN, durationSec: Number.NaN },
        { distanceM: 400, durationSec: 300 },
      ],
      totalDistanceM: Number.NaN,
      totalDurationSec: Number.NaN,
    } as unknown as DayRoute;
    const model = buildDayMapModel(stops, route, null);
    expect(model.legs[0].label).toBeNull();
    expect(model.legs[1].label).not.toContain('undefined');
    expect(model.summary).not.toMatch(/\u00B7\s*$/);
  });

  it('FALLBACK: when the map library cannot load, a numbered list carries the day, with no leg numbers', async () => {
    installFakeDocument();
    const { stops, market } = threeStops();
    const failingAdapter: DayMapAdapterFactory = async () => null;
    const selected: Item[] = [];
    const container = new FakeElement('div');
    const handle = mountDayMap(
      container as unknown as HTMLElement,
      {
        stops,
        route: null,
        corridor: [],
        selectedItemId: null,
        onSelect: (i) => selected.push(i),
      },
      failingAdapter,
    );
    await settle(() => findByClass(container, 'day-map__fallback-row').length === 3);
    const rows = findByClass(container, 'day-map__fallback-row');
    expect(textOf(rows[0])).toContain('1. Tower');
    expect(textOf(rows[1])).toContain('2. Castle booking (Fixed)');
    const legRows = findByClass(container, 'day-map__leg');
    expect(textOf(legRows[0])).toBe('Stop 1 to stop 2');
    const buttons = findAll(rows[2], 'button');
    buttons[0].dispatch('click', {});
    expect(selected.map((i) => i.id)).toEqual([market.id]);
    handle.destroy();
  });
});

describe('mountDayView map integration', () => {
  function installStorage(): Map<string, string> {
    const backing = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      },
    };
    return backing;
  }

  it('shows no Map toggle without map options, exactly as before', () => {
    installFakeDocument();
    installStorage();
    const { items } = threeStops();
    const container = new FakeElement('div');
    const handle = mountDayView(container as unknown as HTMLElement, {
      day,
      items,
      nowMin: 480,
    });
    expect(findAll(container, 'button').filter((b) => b.dataset.mapToggle)).toHaveLength(0);
    handle.destroy();
  });

  it('splits the stage when the map is on, syncs pin selection to the host, and runs the optimize review', async () => {
    installFakeDocument();
    installStorage();
    const { items, coords, market } = threeStops();
    const selected: Item[] = [];
    let applied = 0;
    const container = new FakeElement('div');
    const handle = mountDayView(container as unknown as HTMLElement, {
      day,
      items,
      nowMin: 480,
      initialMode: 'list',
      onSelect: (i) => selected.push(i),
      map: {
        resolveCoords: (i) => coords.get(i.id) ?? null,
        corridorPlaces: [
          { id: 'x', name: 'Pastéis de Belém bakery', lat: 38.7075, lng: -9.1465 },
        ],
        loadRoute: async () => ROUTE,
        initialMapOn: true,
        buildOptimizeProposal: async () => ({
          review: {
            kind: 'route-optimization' as const,
            proposedStateLine: 'Proposal only: nothing has changed yet.',
            appliedStateLine: 'Applied.',
            summaryLine: 'Route order: 2 stops change places.',
            moves: [],
            removals: [],
            staysPut: [],
            notes: [],
          },
          apply: async () => {
            applied += 1;
          },
        }),
      },
    });
    const mapBtn = findAll(container, 'button').find((b) => b.dataset.mapToggle);
    expect(mapBtn).toBeDefined();
    expect(mapBtn!.getAttribute('aria-pressed')).toBe('true');
    expect(findByClass(container, 'day-view--map-on').length).toBe(1);
    // The routed totals arrive once the route loads.
    await settle(() => textOf(container).includes('9.1 km'));
    // Corridor candidate near the routed line is surfaced.
    expect(textOf(container)).toContain('Pastéis de Belém bakery');
    // A pin tap (the fallback list stands in for the map library
    // in this environment) selects through the host's onSelect.
    await settle(() => findByClass(container, 'day-map__fallback-row').length === 3);
    const rows = findByClass(container, 'day-map__fallback-row');
    findAll(rows[2], 'button')[0].dispatch('click', {});
    expect(selected.map((i) => i.id)).toEqual([market.id]);
    // The optimize action presents the change review; Apply lands it.
    const optimizeBtn = findByClass(container, 'day-map__optimize')[0];
    optimizeBtn.dispatch('click', {});
    await settle(() => findByClass(container, 'change-review__apply').length === 1);
    expect(textOf(container)).toContain('2 stops change places');
    findByClass(container, 'change-review__apply')[0].dispatch('click', {});
    await settle(() => applied === 1);
    handle.destroy();
  });

  it('keeps the map off until toggled, and remembers the choice on the device', async () => {
    installFakeDocument();
    const backing = installStorage();
    const { items, coords } = threeStops();
    const container = new FakeElement('div');
    const handle = mountDayView(container as unknown as HTMLElement, {
      day,
      items,
      nowMin: 480,
      map: {
        resolveCoords: (i) => coords.get(i.id) ?? null,
        corridorPlaces: [],
        loadRoute: async () => null,
      },
    });
    const mapBtn = findAll(container, 'button').find((b) => b.dataset.mapToggle)!;
    expect(mapBtn.getAttribute('aria-pressed')).toBe('false');
    expect(findByClass(container, 'day-map').length).toBe(0);
    mapBtn.dispatch('click', {});
    expect(mapBtn.getAttribute('aria-pressed')).toBe('true');
    expect(backing.get('improv-itinerary.day-map')).toBe('on');
    await settle(() => findByClass(container, 'day-map').length === 1);
    handle.destroy();
  });
});

// G-A6: The Today map carries a zoom control in the app's styling
// and touch pinch is not disabled in the map options.
describe('G-A6: Today map zoom control', () => {
  it('the leaflet adapter factory restores L.control.zoom', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const mapSrc = readFileSync(join(__dirname, '..', 'src', 'ui', 'day-map.ts'), 'utf8');
    // The zoom control must be added to the map
    expect(mapSrc).toContain('L.control.zoom(');
    expect(mapSrc).toContain('.addTo(map)');
  });

  it('touch pinch is not disabled in the map options', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const mapSrc = readFileSync(join(__dirname, '..', 'src', 'ui', 'day-map.ts'), 'utf8');
    // The map options must not disable touch zoom
    expect(mapSrc).not.toContain('touchZoom: false');
    expect(mapSrc).not.toContain('dragging: false');
  });

  it('the app styling for map controls exists at the expected selectors', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const cssSrc = readFileSync(join(__dirname, '..', 'src', 'style.css'), 'utf8');
    expect(cssSrc).toContain('.day-view--map-on .day-map .leaflet-bar a');
    expect(cssSrc).toContain('border-radius: 50%');
    expect(cssSrc).toContain('width: 44px');
  });
});
