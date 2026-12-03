import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import type { Item } from '../src/core/types';
import { buildItinerary, type BuilderInput } from '../src/core/builder';
import { benchItemForCandidate } from '../src/core/startup';
import { candidateForTitle, candidatesForCity } from '../src/data/places';
import { MemoryStore, SqliteStore } from '../src/services/store';
import { mount } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// The gloss field (UI-SPEC.md, "Expansion: tap any block"): a model
// written, human editable line on the item itself. It seeds from the
// catalog candidate behind the item where one matches, round trips
// through the store, and renders in the expansion ahead of the notes
// fallback. All sample data here is fictional.

let seq = 0;
function counterIds(): (prefix: string) => string {
  return (prefix: string) => prefix + '_' + (seq += 1);
}

function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Fictional Falls viewpoint',
    notes: '',
    startMin: 600,
    endMin: 660,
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
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

describe('candidateForTitle', () => {
  it('matches a title that names the catalog place exactly', () => {
    const found = candidateForTitle('Belém Tower');
    expect(found?.name).toBe('Belém Tower');
    expect(found?.gloss.length).toBeGreaterThan(0);
  });

  it('matches a title that contains the place name, accents folded', () => {
    expect(candidateForTitle('Morning at Belem Tower viewpoint')?.name).toBe('Belém Tower');
  });

  it('resolves a fragment or an unknown place to nothing', () => {
    expect(candidateForTitle('Belém')).toBeNull();
    expect(candidateForTitle('Fictional Falls viewpoint')).toBeNull();
    expect(candidateForTitle('')).toBeNull();
  });
});

describe('gloss seeding from the catalog', () => {
  it('builder sights carry the candidate gloss on the gloss field', () => {
    const input: BuilderInput = {
      title: 'Fictional trip',
      createdBy: 'tester',
      createdAtISO: '2027-01-01T00:00:00.000Z',
      startDate: '2027-03-12',
      cities: [{ city: 'Lisbon', country: 'Portugal', nights: 1 }],
      picks: [
        {
          id: 'pick-fictional',
          city: 'Lisbon',
          country: 'Portugal',
          name: 'Fictional Clock Tower',
          gloss: 'A fictional tower with a very loud bell.',
          estimatedDurationMin: 60,
          idealTimeOfDay: 'morning',
          popularity: 3,
          tags: ['history'],
          indoor: false,
          lat: null,
          lng: null,
        },
      ],
      dishes: [],
      makeId: counterIds(),
    };
    const result = buildItinerary(input);
    const sight = result.items.find((i) => i.title === 'Fictional Clock Tower');
    expect(sight?.gloss).toBe('A fictional tower with a very loud bell.');
    // Non catalog items (none here besides the sight) stay glossless.
    expect(result.items.filter((i) => i.id !== sight?.id).every((i) => !('gloss' in i))).toBe(true);
  });

  it('startup bench items carry the candidate gloss', () => {
    const candidate = candidatesForCity('Lisbon')[0];
    const item = benchItemForCandidate(candidate, {
      tripId: 'trip_1',
      dayId: 'd1',
      createdBy: 'user_1',
      sortOrder: 3,
    });
    expect(item.gloss).toBe(candidate.gloss);
  });
});

describe('gloss round trip through the store', () => {
  it('survives the memory store verbatim', async () => {
    const store = new MemoryStore();
    await store.init();
    const item = makeItem({ gloss: 'A fictional line about a fictional place.' });
    await store.put('items', item);
    expect(await store.get<Item>('items', item.id)).toEqual(item);
  });

  it('survives the SQLite store verbatim', async () => {
    const store = new SqliteStore({
      persist: false,
      locateWasm: (file: string) => join(process.cwd(), 'node_modules', 'sql.js', 'dist', file),
    });
    await store.init();
    const item = makeItem({ gloss: 'A fictional line about a fictional place.' });
    await store.put('items', item);
    expect(await store.get<Item>('items', item.id)).toEqual(item);
  });

  it('an item without a gloss stays without one', async () => {
    const store = new MemoryStore();
    await store.init();
    const item = makeItem();
    await store.put('items', item);
    const back = await store.get<Item>('items', item.id);
    expect(back?.gloss).toBeUndefined();
  });
});

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

describe('gloss in the expansion', () => {
  it('renders item.gloss ahead of the notes, and the notes row keeps the full notes', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({
      gloss: 'The stored gloss line.',
      notes: 'First notes sentence. Second notes sentence.',
    });
    const handle = mount(container as unknown as HTMLElement, { item });
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss?.textContent).toBe('The stored gloss line.');
    const dds = findAll(container, 'dd');
    expect(dds.map((d) => d.textContent)).toContain('First notes sentence. Second notes sentence.');
    handle.destroy();
  });

  it('a caller supplied gloss wins over the item field', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({ gloss: 'The stored gloss line.', notes: 'Notes sentence.' });
    const handle = mount(container as unknown as HTMLElement, {
      item,
      gloss: 'The caller gloss line.',
    });
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss?.textContent).toBe('The caller gloss line.');
    handle.destroy();
  });

  it('without any gloss the first notes sentence is the fallback, as before', () => {
    installDom();
    const container = new FakeElement('div');
    const item = makeItem({ notes: 'First notes sentence. Second notes sentence.' });
    const handle = mount(container as unknown as HTMLElement, { item });
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss?.textContent).toBe('First notes sentence.');
    const dds = findAll(container, 'dd');
    expect(dds.map((d) => d.textContent)).toContain('Second notes sentence.');
    handle.destroy();
  });
});
