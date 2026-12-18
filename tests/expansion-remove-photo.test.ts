// tests/expansion-remove-photo.test.ts
// Gates for Defect 37 rider (fix round 2026-12-18):
//   Gate 1: each rendered remove-photo button's visible text includes
//           "Remove photo" and is not only "×"; its aria label still
//           equals EXPANSION_STRINGS.removePhotoAria for that photo's
//           name; and its data-photo still equals that photo's id.
//           On the unfixed code the visible text is "×" and nothing
//           else: the gate fails there.
//   Gate 2 (positive pin): no remove-photo button renders without an
//           onRemovePhoto handler, and removePhotoAria keeps its form.

import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { EXPANSION_STRINGS, mount } from '../src/ui/expansion';
import { FakeElement, findAll } from './fake-dom';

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

// ---------------------------------------------------------------------------
// Gate 1: words on the button. Each rendered remove-photo button's
// visible text includes "Remove photo" and is not only "×", with the
// aria label and data-photo pins holding, through the expansion's
// real mount. On the unfixed code the visible text is "×" and
// nothing else: the gate fails there.
// ---------------------------------------------------------------------------
describe('Gate 1: words on the photo remove button (Defect 37 rider)', () => {
  it('each remove-photo button shows "Remove photo" in its visible text, not just "×"', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      ownPhotos: [
        { id: 'photo_a', url: 'blob:own-a', name: 'sunrise.jpg' },
        { id: 'photo_b', url: 'blob:own-b', name: 'temple.jpg' },
      ],
      onRemovePhoto: () => undefined,
    });
    const buttons = findAll(container, 'button').filter(
      (b) => b.dataset.action === 'remove-photo',
    );
    expect(buttons).toHaveLength(2);

    // Photo A
    expect(buttons[0].textContent).toContain('Remove photo');
    expect(buttons[0].textContent).not.toBe('×');
    expect(buttons[0].getAttribute('aria-label')).toBe(
      EXPANSION_STRINGS.removePhotoAria('sunrise.jpg'),
    );
    expect(buttons[0].dataset.photo).toBe('photo_a');

    // Photo B
    expect(buttons[1].textContent).toContain('Remove photo');
    expect(buttons[1].textContent).not.toBe('×');
    expect(buttons[1].getAttribute('aria-label')).toBe(
      EXPANSION_STRINGS.removePhotoAria('temple.jpg'),
    );
    expect(buttons[1].dataset.photo).toBe('photo_b');

    handle.destroy();
  });
});

// ---------------------------------------------------------------------------
// Gate 2 (positive pin): no remove-photo button renders without the
// handler, and removePhotoAria keeps its form. On the unfixed code
// both parts already hold: this is a positive pin.
// ---------------------------------------------------------------------------
describe('Gate 2: nothing else moved (positive pin, Defect 37 rider)', () => {
  it('positive pin: no remove-photo button renders without an onRemovePhoto handler', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      ownPhotos: [
        { id: 'photo_a', url: 'blob:own-a', name: 'sunrise.jpg' },
        { id: 'photo_b', url: 'blob:own-b', name: 'temple.jpg' },
      ],
      // No onRemovePhoto handler
    });
    const buttons = findAll(container, 'button').filter(
      (b) => b.dataset.action === 'remove-photo',
    );
    expect(buttons).toHaveLength(0);
    handle.destroy();
  });

  it('positive pin: removePhotoAria keeps its form ("Remove photo " plus the name)', () => {
    expect(EXPANSION_STRINGS.removePhotoAria('sunset.jpg')).toBe('Remove photo sunset.jpg');
    expect(EXPANSION_STRINGS.removePhotoAria('')).toBe('Remove photo ');
  });
});
