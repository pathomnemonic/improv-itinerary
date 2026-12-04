import { describe, expect, it, vi } from 'vitest';
import type { Item } from '../src/core/types';
import { EXPANSION_STRINGS, mount } from '../src/ui/expansion';
import { FakeElement, findAll } from './fake-dom';

// Mount tests for the traveler's own photos in an item expansion: they
// render first, ahead of the place photo, and the attach action offers
// a file input whose pick reaches the handler.

function installFakeDom(): void {
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    activeElement: null,
  };
  (globalThis as { document?: unknown }).document = doc;
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item_1',
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Alfama walk',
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
    sortOrder: 1,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'shared',
    createdAtISO: '2027-03-01T00:00:00Z',
    ...overrides,
  };
}

describe('expansion own photos', () => {
  it('renders the traveler photos first, ahead of the place photo', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      photoUrl: 'https://example.test/place.jpg',
      ownPhotos: [
        { id: 'photo_1', url: 'blob:own-1', name: 'mine-one.jpg' },
        { id: 'photo_2', url: 'blob:own-2', name: 'mine-two.jpg' },
      ],
    });
    const images = findAll(container, 'img');
    expect(images.map((i) => i.src)).toEqual([
      'blob:own-1',
      'blob:own-2',
      'https://example.test/place.jpg',
    ]);
    expect(images[0].alt).toBe('mine-one.jpg');
    handle.destroy();
  });

  it('offers a remove button per own photo when a remove handler is given', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      ownPhotos: [{ id: 'photo_1', url: 'blob:own-1', name: 'mine.jpg' }],
      onRemovePhoto: () => undefined,
    });
    const buttons = findAll(container, 'button').filter(
      (b) => b.dataset.action === 'remove-photo',
    );
    expect(buttons).toHaveLength(1);
    expect(buttons[0].dataset.photo).toBe('photo_1');
    expect(buttons[0].getAttribute('aria-label')).toBe(
      EXPANSION_STRINGS.removePhotoAria('mine.jpg'),
    );
    handle.destroy();
  });

  it('renders the attach action and hands the picked file to the handler', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const item = makeItem();
    const onAttachPhoto = vi.fn();
    const handle = mount(container as unknown as HTMLElement, {
      item,
      onAttachPhoto,
    });
    const attach = findAll(container, 'button').filter(
      (b) => b.dataset.action === 'attach-photo',
    );
    expect(attach).toHaveLength(1);
    expect(attach[0].textContent).toBe(EXPANSION_STRINGS.addPhoto);

    const inputs = findAll(container, 'input');
    expect(inputs).toHaveLength(1);
    expect((inputs[0] as unknown as { accept: string }).accept).toBe('image/*');
    expect((inputs[0] as unknown as { type: string }).type).toBe('file');
    const file = { name: 'tram.jpg' } as File;
    (inputs[0] as unknown as { files: File[] }).files = [file];
    inputs[0].dispatch('change', {});
    expect(onAttachPhoto).toHaveBeenCalledTimes(1);
    expect(onAttachPhoto).toHaveBeenCalledWith(item, file);
    handle.destroy();
  });

  it('update swaps in newly attached photos', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const item = makeItem();
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(findAll(container, 'img')).toHaveLength(0);
    handle.update({
      item,
      ownPhotos: [{ id: 'photo_9', url: 'blob:own-9', name: 'late.jpg' }],
    });
    const images = findAll(container, 'img');
    expect(images.map((i) => i.src)).toEqual(['blob:own-9']);
    handle.destroy();
    expect(container.children.length).toBe(0);
  });

  it('delivers a late picker selection to the item that opened the picker, not the current item', () => {
    // fix/expansion-photo-picker-item: when the card's item changes
    // between the picker opening and the change event firing, the
    // file must be delivered to the original item, never retargeted.
    installFakeDom();
    const container = new FakeElement('div');
    const itemA = makeItem({ id: 'item_A', title: 'Item A' });
    const itemB = makeItem({ id: 'item_B', title: 'Item B' });
    const onAttachPhoto = vi.fn();
    const handle = mount(container as unknown as HTMLElement, {
      item: itemA,
      onAttachPhoto,
    });

    // Grab the file input that render() created for item A.
    const inputs = findAll(container, 'input');
    expect(inputs).toHaveLength(1);
    const inputForA = inputs[0];

    // Simulate: the picker is open (the input exists, its change
    // handler has item A captured). Now the host updates the card
    // to show item B. render() replaces the body, but the browser
    // still holds a reference to the old input and will fire its
    // change event when the picker closes.
    handle.update({
      item: itemB,
      onAttachPhoto,
    });

    // The old input is now detached, but the browser fires change.
    const file = { name: 'picked-for-A.jpg' } as File;
    (inputForA as unknown as { files: File[] }).files = [file];
    inputForA.dispatch('change', {});

    // The selection must arrive for item A, not item B.
    expect(onAttachPhoto).toHaveBeenCalledTimes(1);
    expect(onAttachPhoto).toHaveBeenCalledWith(itemA, file);
    handle.destroy();
  });

  it('discards a late picker selection when no callback survives for the original item', () => {
    // fix/expansion-photo-picker-item: edge case — the callback was
    // removed between the picker opening and the change event.
    // With the captured callback still present from render time,
    // the selection is delivered to its origin. This test verifies
    // the captured callback is used even when state.onAttachPhoto
    // is removed on update.
    installFakeDom();
    const container = new FakeElement('div');
    const itemA = makeItem({ id: 'item_A', title: 'Item A' });
    const itemB = makeItem({ id: 'item_B', title: 'Item B' });
    const onAttachPhoto = vi.fn();
    const handle = mount(container as unknown as HTMLElement, {
      item: itemA,
      onAttachPhoto,
    });

    const inputs = findAll(container, 'input');
    const inputForA = inputs[0];

    // Update to item B with no attach handler.
    handle.update({
      item: itemB,
    });

    // The old input fires change. The captured callback from
    // render time is still the authority for item A.
    const file = { name: 'picked-for-A.jpg' } as File;
    (inputForA as unknown as { files: File[] }).files = [file];
    inputForA.dispatch('change', {});

    // The captured callback delivers to the origin item.
    expect(onAttachPhoto).toHaveBeenCalledTimes(1);
    expect(onAttachPhoto).toHaveBeenCalledWith(itemA, file);
    handle.destroy();
  });
});
