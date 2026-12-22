// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { DISH_SEEDS } from '../src/data/places';
import { DISH_RECORDS } from '../src/data/dishes';
import { mountApp, type MountedApp } from './helpers/app-harness';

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
//
// Since S75-3 the suite runs on the jsdom app harness
// (tests/helpers/app-harness.ts, per CLAUDE.md): the App renders
// into a real DOM, and the checkboxes are read back out of that DOM
// (the city's fieldset, its input[name="dish"] elements, and each
// input's label text), so the pin covers the rendered document, not
// only the HTML string the App emitted. It replaces a StubRoot
// whose querySelector always answered null and whose innerHTML the
// suite regex parsed.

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
// { value, name } pairs in render order, read from the real DOM:
// the name is the label's own text beside the input (the muted
// span after it carries the venue archetype, not the name).
function dishBoxes(rootEl: HTMLElement, city: string): { value: number; name: string }[] {
  const section = rootEl.querySelector('fieldset[data-city-picks="' + city + '"]');
  expect(section, 'pick section for ' + city).not.toBeNull();
  const boxes: { value: number; name: string }[] = [];
  for (const input of section!.querySelectorAll('input[name="dish"]')) {
    const label = input.closest('label');
    let name = '';
    for (const node of label!.childNodes) {
      if (node.nodeType === 3) name += node.textContent ?? '';
    }
    boxes.push({ value: Number((input as HTMLInputElement).value), name: name.trim() });
  }
  return boxes;
}

let mounted: MountedApp;
let root: HTMLElement;

beforeEach(async () => {
  mounted = await mountApp();
  await mounted.go('#/build');
  expect(mounted.errors).toEqual([]);
  root = mounted.root;
});

describe('builder dish identity', () => {
  it('renders dish checkboxes whose values are all valid universe indices', () => {
    const universe = buildUniverse();
    const inputs = root.querySelectorAll('input[name="dish"]');
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      const v = Number((input as HTMLInputElement).value);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(universe.length);
    }
  });

  it('points every rendered dish checkbox at the universe entry it labels', () => {
    const universe = buildUniverse();
    const cities = new Set([...DISH_SEEDS, ...DISH_RECORDS].map((d) => d.city));
    for (const city of cities) {
      if (!root.querySelector('fieldset[data-city-picks="' + city + '"]')) continue;
      const boxes = dishBoxes(root, city);
      // A rendered pick section with no dish inputs in the real DOM
      // is a failure, not a pass: the loop below must not run zero
      // times for a city the builder rendered.
      expect(boxes.length, 'dish boxes for ' + city).toBeGreaterThan(0);
      for (const box of boxes) {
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
      const box = dishBoxes(root, c.city).find((b) => b.name === c.dish);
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
