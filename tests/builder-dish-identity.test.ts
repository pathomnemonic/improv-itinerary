import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { DISH_SEEDS } from '../src/data/places';
import { DISH_RECORDS } from '../src/data/dishes';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Regression tests for fix/builder-dish-identity (code pass 02,
// slice 39, GPT 10, the headline finding).
//
// The builder's dish universe is built by addDish under a
// country|city|dish key, seeds first, so a panel record whose
// country, city, and dish match a seed never enters the universe:
// the seed object is the universe entry. dishesFor used to merge
// the dishesForCity records ahead of the universe entries under a
// wider country|dish dedup, so the rendered dish could be the
// record object, which is not in the universe at all: its checkbox
// value, dishUniverse.indexOf(d), was -1, and the submit filter
// (dishUniverse.filter by chosen indices) could never select it.
// Four dishes rendered at -1: Lisbon Pork sandwich and Grilled
// sardines, Bangkok Mango sticky rice, Rome Gelato.
//
// dishesFor now maps every rendered dish to its canonical universe
// entry by the universe key and returns { dish, index } pairs; the
// checkbox carries entry.index. These tests render the builder and
// pin that every dish checkbox value is a valid index into an
// independently rebuilt universe, pointing at the entry it labels.

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

// The universe as its own construction rule states it (app.ts: the
// curated seeds plus the merged panel records, one entry per
// country, city, and dish, first entry under a key wins).
function buildUniverse(): { country: string; city: string; dish: string }[] {
  const universe: { country: string; city: string; dish: string }[] = [];
  const seen = new Set<string>();
  for (const d of [...DISH_SEEDS, ...DISH_RECORDS]) {
    const key = (d.country + '|' + d.city + '|' + d.dish).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    universe.push(d);
  }
  return universe;
}

// The dish checkboxes of one city's pick section, as
// { value, name } pairs in render order.
function dishBoxes(html: string, city: string): { value: number; name: string }[] {
  const marker = 'data-city-picks="' + city + '"';
  const start = html.indexOf(marker);
  expect(start, 'pick section for ' + city).toBeGreaterThanOrEqual(0);
  const rest = html.slice(start);
  const end = rest.indexOf('</fieldset>');
  const section = end >= 0 ? rest.slice(0, end) : rest;
  const boxes: { value: number; name: string }[] = [];
  const re = /name="dish" value="(-?\d+)" \/> ([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(section)) !== null) {
    boxes.push({ value: Number(m[1]), name: m[2].trim() });
  }
  return boxes;
}

let root: StubRoot;

beforeEach(async () => {
  (globalThis as { location?: unknown }).location = { hash: '#/build' };
  (globalThis as { window?: unknown }).window = {
    scrollTo: () => undefined,
    addEventListener: () => undefined,
  };
  const store = new MemoryStore();
  await store.init();
  root = new StubRoot();
  const app = new App(
    root as unknown as HTMLElement,
    new Repo(store),
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    { notify: async () => undefined } as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  await app.render();
});

afterEach(() => {
  delete (globalThis as { location?: unknown }).location;
  delete (globalThis as { window?: unknown }).window;
});

describe('builder dish identity', () => {
  it('renders dish checkboxes whose values are all valid universe indices', () => {
    const universe = buildUniverse();
    const all = /name="dish" value="(-?\d+)"/g;
    const values = [...root.innerHTML.matchAll(all)].map((m) => Number(m[1]));
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(universe.length);
    }
  });

  it('points every rendered dish checkbox at the universe entry it labels', () => {
    const universe = buildUniverse();
    const cities = new Set([...DISH_SEEDS, ...DISH_RECORDS].map((d) => d.city));
    for (const city of cities) {
      if (!root.innerHTML.includes('data-city-picks="' + city + '"')) continue;
      for (const box of dishBoxes(root.innerHTML, city)) {
        const entry = universe[box.value];
        expect(entry, city + ' / ' + box.name).toBeDefined();
        expect(entry.city).toBe(city);
        expect(entry.dish).toBe(box.name);
      }
    }
  });

  it('renders the four shadowed dishes with selectable values', () => {
    const universe = buildUniverse();
    const cases: { city: string; dish: string }[] = [
      { city: 'Lisbon', dish: 'Pork sandwich' },
      { city: 'Lisbon', dish: 'Grilled sardines' },
      { city: 'Bangkok', dish: 'Mango sticky rice' },
      { city: 'Rome', dish: 'Gelato' },
    ];
    for (const c of cases) {
      const box = dishBoxes(root.innerHTML, c.city).find((b) => b.name === c.dish);
      expect(box, c.city + ' / ' + c.dish + ' is rendered').toBeDefined();
      // The submit path selects dishUniverse entries by the chosen
      // checkbox indices; the picked value must land on the
      // canonical entry for this country, city, and dish.
      const picked = universe.filter((_, i) => i === box!.value);
      expect(picked).toHaveLength(1);
      expect(picked[0].city).toBe(c.city);
      expect(picked[0].dish).toBe(c.dish);
    }
  });
});
