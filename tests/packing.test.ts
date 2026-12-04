import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PACKING_LABELS,
  PACKING_BUDGET_KG,
  buildDefaultPackingItems,
  buildPackingItem,
  packingProgress,
} from '../src/core/packing';
import type { PackingItem } from '../src/core/types';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';
import { mount } from '../src/ui/packing';
import { FakeElement, installFakeDocument } from './fake-dom';

// Packing: the trip level checklist in its own collection, separate
// from checks. Seeding happens on the first open only; every seeded
// item is an ordinary record the traveler can check off and remove.

describe('packing core', () => {
  it('builds the standard light list for the 7 kg budget', () => {
    let n = 0;
    const items = buildDefaultPackingItems('trip_1', 'user_1', {
      makeId: (p) => p + '_' + ++n,
      atISO: '2026-11-01T00:00:00.000Z',
    });
    expect(PACKING_BUDGET_KG).toBe(7);
    expect(items.map((i) => i.label)).toEqual([...DEFAULT_PACKING_LABELS]);
    expect(items.every((i) => i.tripId === 'trip_1' && i.done === false)).toBe(true);
    const orders = items.map((i) => i.sortOrder);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it('reports progress honestly, including the empty list', () => {
    expect(packingProgress([])).toEqual({ total: 0, packed: 0, remaining: 0, allPacked: false });
    const items = buildDefaultPackingItems('trip_1', 'user_1');
    const done = items.map((i, idx) => (idx < 3 ? { ...i, done: true } : i));
    expect(packingProgress(done)).toEqual({
      total: items.length,
      packed: 3,
      remaining: items.length - 3,
      allPacked: false,
    });
    expect(packingProgress(items.map((i) => ({ ...i, done: true }))).allPacked).toBe(true);
  });

  it('appends a traveler item after the existing list, label trimmed', () => {
    const existing = buildDefaultPackingItems('trip_1', 'user_1');
    const added = buildPackingItem('trip_1', '  Rain cover  ', 'user_1', existing, {
      makeId: (p) => p + '_new',
    });
    expect(added.label).toBe('Rain cover');
    expect(added.done).toBe(false);
    expect(added.sortOrder).toBeGreaterThan(Math.max(...existing.map((i) => i.sortOrder)));
  });
});

describe('packing repo', () => {
  let store: MemoryStore;
  let repo: Repo;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
  });

  it('seeds on the first open and never duplicates on later opens', async () => {
    const first = await repo.ensurePackingList('trip_1', 'user_1');
    expect(first.map((i) => i.label)).toEqual([...DEFAULT_PACKING_LABELS]);
    const second = await repo.ensurePackingList('trip_1', 'user_1');
    expect(second.map((i) => i.id)).toEqual(first.map((i) => i.id));
  });

  it('does not resurrect seeded items the traveler removed', async () => {
    const seeded = await repo.ensurePackingList('trip_1', 'user_1');
    for (const item of seeded) await repo.removePackingItem(item.id);
    expect(await repo.listPackingItems('trip_1')).toEqual([]);
    // The list is empty because the traveler emptied it, not because
    // it was never seeded: reopening must not seed it again.
    expect(await repo.ensurePackingList('trip_1', 'user_1')).toEqual([]);
  });

  it('adds, checks off, and removes the traveler own items', async () => {
    const seeded = await repo.ensurePackingList('trip_1', 'user_1');
    const added: PackingItem = {
      id: 'pack_mine',
      tripId: 'trip_1',
      label: 'Notebook',
      done: false,
      sortOrder: 999,
      createdBy: 'user_1',
      createdAtISO: '2026-11-01T00:00:00.000Z',
    };
    await repo.savePackingItem(added);
    await repo.savePackingItem({ ...added, done: true });
    const listed = await repo.listPackingItems('trip_1');
    expect(listed[listed.length - 1]).toMatchObject({ id: 'pack_mine', done: true });
    await repo.removePackingItem('pack_mine');
    expect((await repo.listPackingItems('trip_1')).map((i) => i.id)).toEqual(
      seeded.map((i) => i.id),
    );
  });

  it('keeps packing out of the checks collection entirely', async () => {
    await repo.ensurePackingList('trip_1', 'user_1');
    const listed = await repo.listPackingItems('trip_1');
    await repo.savePackingItem({ ...listed[0], done: true });
    expect(await repo.listChecks('trip_1')).toEqual([]);
    expect(await store.all('checks')).toEqual([]);
    expect((await store.all('packingItems')).length).toBe(listed.length);
  });

  it('seeds a new trip from the edited template, all unpacked', async () => {
    expect(await repo.getPackingTemplate()).toBeNull();
    const seededA = await repo.ensurePackingList('trip_a', 'user_1');
    // Edit trip A: add one, remove one seeded item, rename one, and
    // check some off. The edits redefine the personal template.
    const added = buildPackingItem('trip_a', 'Rain cover', 'user_1', seededA, {
      makeId: (p) => p + '_rain',
    });
    await repo.savePackingItem(added);
    await repo.removePackingItem(seededA[0].id);
    await repo.savePackingItem({ ...seededA[1], label: 'Phone and fast charger' });
    const editedA = await repo.listPackingItems('trip_a');
    for (const item of editedA.slice(0, 3)) {
      await repo.savePackingItem({ ...item, done: true });
    }
    const expectedLabels = (await repo.listPackingItems('trip_a')).map((i) => i.label);
    expect(expectedLabels).toContain('Rain cover');
    expect(expectedLabels).toContain('Phone and fast charger');
    expect(expectedLabels).not.toContain(seededA[0].label);
    expect(await repo.getPackingTemplate()).toEqual(expectedLabels);

    const seededB = await repo.ensurePackingList('trip_b', 'user_1');
    expect(seededB.map((i) => i.label)).toEqual(expectedLabels);
    expect(seededB.every((i) => i.tripId === 'trip_b' && i.done === false)).toBe(true);
    expect(seededB.map((i) => i.id)).not.toContain(added.id);
  });

  it('an emptied list is a real template: the next trip starts empty too', async () => {
    const seeded = await repo.ensurePackingList('trip_a', 'user_1');
    for (const item of seeded) await repo.removePackingItem(item.id);
    expect(await repo.getPackingTemplate()).toEqual([]);
    expect(await repo.ensurePackingList('trip_b', 'user_1')).toEqual([]);
  });

  it('scopes lists per trip', async () => {
    await repo.ensurePackingList('trip_1', 'user_1');
    expect(await repo.listPackingItems('trip_2')).toEqual([]);
    const other = await repo.ensurePackingList('trip_2', 'user_1');
    expect(other.every((i) => i.tripId === 'trip_2')).toBe(true);
    expect((await repo.listPackingItems('trip_1')).length).toBe(DEFAULT_PACKING_LABELS.length);
  });
});

describe('packing view: add input draft, failure, and Enter', () => {
  beforeAll(() => {
    installFakeDocument();
  });

  function byClass(root: FakeElement, className: string): FakeElement[] {
    const found: FakeElement[] = [];
    const walk = (el: FakeElement): void => {
      if ((el.className ?? '').split(' ').includes(className)) found.push(el);
      for (const child of el.children) walk(child);
    };
    walk(root);
    return found;
  }

  function inputOf(container: FakeElement): FakeElement {
    return byClass(container, 'packing__input')[0];
  }

  function addButtonOf(container: FakeElement): FakeElement {
    return byClass(container, 'packing__add-button')[0];
  }

  function type(container: FakeElement, text: string): void {
    const input = inputOf(container);
    input.value = text;
    input.dispatch('input', {});
  }

  it('preserves the unsaved add draft across an update() re-render', () => {
    const container = new FakeElement('div');
    const opts = { items: [], onAdd: () => {} };
    const handle = mount(container as unknown as HTMLElement, opts);
    type(container, 'Rain cover');
    handle.update(opts);
    expect(inputOf(container).value).toBe('Rain cover');
    handle.destroy();
  });

  it('a failed onAdd leaves the button enabled and the text intact, and a retry works', () => {
    const calls: string[] = [];
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      items: [],
      onAdd: (label: string) => {
        calls.push(label);
        throw new Error('host failed');
      },
    });
    type(container, 'Rain cover');
    addButtonOf(container).dispatch('click', {});
    expect(calls).toEqual(['Rain cover']);
    expect(addButtonOf(container).disabled).toBe(false);
    expect(inputOf(container).value).toBe('Rain cover');
    // The restored draft is a live draft: submitting again retries.
    addButtonOf(container).dispatch('click', {});
    expect(calls).toEqual(['Rain cover', 'Rain cover']);
    expect(addButtonOf(container).disabled).toBe(false);
    expect(inputOf(container).value).toBe('Rain cover');
  });

  it('Enter in the add input submits through the same add path, other keys do not', () => {
    const calls: string[] = [];
    const container = new FakeElement('div');
    mount(container as unknown as HTMLElement, {
      items: [],
      onAdd: (label: string) => calls.push(label),
    });
    type(container, '  Rain cover  ');
    inputOf(container).dispatch('keydown', { key: 'a' });
    expect(calls).toEqual([]);
    inputOf(container).dispatch('keydown', { key: 'Enter', preventDefault: () => {} });
    expect(calls).toEqual(['Rain cover']);
    expect(inputOf(container).value).toBe('');
  });

  it('a successful add still clears the input and cannot double-submit on a fast second tap', () => {
    const calls: string[] = [];
    const container = new FakeElement('div');
    const opts = { items: [], onAdd: (label: string) => calls.push(label) };
    const handle = mount(container as unknown as HTMLElement, opts);
    type(container, 'Rain cover');
    const add = addButtonOf(container);
    add.dispatch('click', {});
    expect(calls).toEqual(['Rain cover']);
    expect(inputOf(container).value).toBe('');
    expect(add.disabled).toBe(true);
    // Fast second tap (and an Enter) before the host re-renders:
    // neither may submit the same label again.
    add.dispatch('click', {});
    inputOf(container).dispatch('keydown', { key: 'Enter', preventDefault: () => {} });
    expect(calls).toEqual(['Rain cover']);
    // The draft was cleared on success, so a re-render stays empty.
    handle.update(opts);
    expect(inputOf(container).value).toBe('');
    handle.destroy();
  });
});
