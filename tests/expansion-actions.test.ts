import { describe, expect, it, vi } from 'vitest';
import type { Item } from '../src/core/types';
import { EXPANSION_STRINGS, mount } from '../src/ui/expansion';
import { FakeElement, findAll } from './fake-dom';

// Mount tests for the detail card's closing Done and Drop pair
// (parity round 2, Nov 29, 2026): the mockup's expanded card closes
// with the pair, the Plan rows are the behavioral reference. Done
// applies at once; Drop is destructive, so its first tap only arms
// (the shared btn-drop treatment) and the armed Confirm drop's tap
// is the one that reaches the host's status path.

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

function buttonsByAction(container: FakeElement, action: string): FakeElement[] {
  return findAll(container, 'button').filter((b) => b.dataset.action === action);
}

describe('expansion done and drop pair', () => {
  it('closes the card with Done and Drop for a planned item', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      onDone: () => undefined,
      onDrop: () => undefined,
    });
    const done = buttonsByAction(container, 'done');
    expect(done).toHaveLength(1);
    expect(done[0].textContent).toBe(EXPANSION_STRINGS.done);
    expect(done[0].className).toContain('expansion__done');
    const drop = buttonsByAction(container, 'drop');
    expect(drop).toHaveLength(1);
    expect(drop[0].textContent).toBe(EXPANSION_STRINGS.drop);
    expect(drop[0].className).toContain('btn-drop');
    expect(drop[0].className).not.toContain('btn-drop--armed');
    // The pair is the card's foot: the actions row is the last
    // element inside the expansion body.
    const section = container.children[0];
    const body = section.children[0];
    const last = body.children[body.children.length - 1];
    expect(last.className).toContain('expansion__actions');
    handle.destroy();
  });

  it('renders no pair for an item that is not planned', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ status: 'done' }),
      onDone: () => undefined,
      onDrop: () => undefined,
    });
    expect(buttonsByAction(container, 'done')).toHaveLength(0);
    expect(buttonsByAction(container, 'drop')).toHaveLength(0);
    handle.destroy();
  });

  it('renders no pair when the host wires no status path', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item: makeItem() });
    expect(buttonsByAction(container, 'done')).toHaveLength(0);
    expect(buttonsByAction(container, 'drop')).toHaveLength(0);
    handle.destroy();
  });

  it('flashes the completion, then hands Done to the host', () => {
    // Iteration 4, item 11: the tap first flashes the card and
    // fades the check in; the host hears about it once the flash
    // has played (480ms), never twice for a double tap.
    vi.useFakeTimers();
    try {
      installFakeDom();
      const container = new FakeElement('div');
      const item = makeItem();
      const onDone = vi.fn();
      const handle = mount(container as unknown as HTMLElement, { item, onDone });
      const doneButton = buttonsByAction(container, 'done')[0];
      doneButton.dispatch('click', {});
      expect(onDone).toHaveBeenCalledTimes(0);
      doneButton.dispatch('click', {});
      vi.advanceTimersByTime(480);
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(onDone).toHaveBeenCalledWith(item);
      handle.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('an update with a different item inside the flash window cancels the pending completion', () => {
    // The delayed Done used to read the current item when the timer
    // fired, so an update landing inside the 480ms completed the
    // NEW item instead of the tapped one. An update that supersedes
    // the tapped item (a different item) cancels the pending
    // completion outright: nothing completes, and the new item's
    // own Done tap works normally afterwards.
    vi.useFakeTimers();
    try {
      installFakeDom();
      const container = new FakeElement('div');
      const first = makeItem({ id: 'item_first', title: 'First stop' });
      const second = makeItem({ id: 'item_second', title: 'Second stop' });
      const onDone = vi.fn();
      const handle = mount(container as unknown as HTMLElement, { item: first, onDone });
      buttonsByAction(container, 'done')[0].dispatch('click', {});
      handle.update({ item: second, onDone });
      vi.advanceTimersByTime(1000);
      expect(onDone).toHaveBeenCalledTimes(0);
      buttonsByAction(container, 'done')[0].dispatch('click', {});
      vi.advanceTimersByTime(480);
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(onDone).toHaveBeenCalledWith(second);
      handle.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('an update with the same item no longer planned cancels the pending completion', () => {
    // fix/expansion-done-update-cancel: the same item arriving with
    // a status other than 'planned' supersedes the tapped completion
    // just as a different item does.
    vi.useFakeTimers();
    try {
      installFakeDom();
      const container = new FakeElement('div');
      const item = makeItem({ id: 'item_x', title: 'Museum visit' });
      const onDone = vi.fn();
      const handle = mount(container as unknown as HTMLElement, { item, onDone });
      buttonsByAction(container, 'done')[0].dispatch('click', {});
      // The same item arrives but already marked done by another path.
      handle.update({ item: { ...item, status: 'done' }, onDone });
      vi.advanceTimersByTime(1000);
      expect(onDone).toHaveBeenCalledTimes(0);
      handle.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('an update with the same item still planned lets the pending completion run', () => {
    // fix/expansion-done-update-cancel: a display refresh (a photo
    // arriving, a field confirmation landing) carrying the same item
    // still planned must NOT cancel the traveler's tapped Done.
    vi.useFakeTimers();
    try {
      installFakeDom();
      const container = new FakeElement('div');
      const item = makeItem({ id: 'item_same', title: 'Alfama walk' });
      const onDone = vi.fn();
      const handle = mount(container as unknown as HTMLElement, { item, onDone });
      buttonsByAction(container, 'done')[0].dispatch('click', {});
      // A display-only update: same item, still planned, just a
      // new photo URL arriving.
      handle.update({ item, onDone, photoUrl: 'https://photos.example/alfama.jpg' });
      vi.advanceTimersByTime(480);
      // The pending completion must have fired for the tapped item.
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(onDone).toHaveBeenCalledWith(item);
      handle.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('destroy inside the flash window cancels the pending completion', () => {
    vi.useFakeTimers();
    try {
      installFakeDom();
      const container = new FakeElement('div');
      const onDone = vi.fn();
      const handle = mount(container as unknown as HTMLElement, { item: makeItem(), onDone });
      buttonsByAction(container, 'done')[0].dispatch('click', {});
      handle.destroy();
      vi.advanceTimersByTime(1000);
      expect(onDone).toHaveBeenCalledTimes(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reduced motion applies Done at once and blocks a double tap', () => {
    // fix/expansion-done-reduced-motion-guard: with reduced motion
    // on, the first tap calls onDone immediately and a second tap
    // is guarded by the completing flag, so the host is called
    // exactly once.
    installFakeDom();
    const w = globalThis as { matchMedia?: unknown };
    const original = w.matchMedia;
    w.matchMedia = (q: string) => ({
      matches: q === '(prefers-reduced-motion: reduce)',
    });
    try {
      const container = new FakeElement('div');
      const item = makeItem();
      const onDone = vi.fn();
      const handle = mount(container as unknown as HTMLElement, { item, onDone });
      const doneButton = buttonsByAction(container, 'done')[0];
      // First tap: onDone called immediately (no timer).
      doneButton.dispatch('click', {});
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(onDone).toHaveBeenCalledWith(item);
      // The button is disabled after the first tap.
      expect(doneButton.disabled).toBe(true);
      // Second tap: the guard blocks it, onDone stays at 1.
      doneButton.dispatch('click', {});
      expect(onDone).toHaveBeenCalledTimes(1);
      handle.destroy();
    } finally {
      w.matchMedia = original;
    }
  });

  it('stamps a done item with the day date, and nothing else', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem({ status: 'done' }),
      dayDate: '2027-05-15',
    });
    const stamps = findAll(container, 'div').filter((d) => d.className === 'expansion__stamp');
    expect(stamps).toHaveLength(1);
    expect(stamps[0].textContent).toContain('DONE');
    expect(stamps[0].textContent).toContain('MAY 15');
    handle.destroy();

    const planned = new FakeElement('div');
    const handle2 = mount(planned as unknown as HTMLElement, {
      item: makeItem({ status: 'planned' }),
      dayDate: '2027-05-15',
    });
    expect(findAll(planned, 'div').filter((d) => d.className === 'expansion__stamp')).toHaveLength(0);
    handle2.destroy();

    const noDate = new FakeElement('div');
    const handle3 = mount(noDate as unknown as HTMLElement, {
      item: makeItem({ status: 'done' }),
    });
    expect(findAll(noDate, 'div').filter((d) => d.className === 'expansion__stamp')).toHaveLength(0);
    handle3.destroy();
  });

  it('nextAction mode shows Directions, meta, More overflow, and no generic Time row', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      nextAction: true,
      directionsUrl: 'https://maps.example/dir?to=Alfama',
      onDone: () => undefined,
      onDrop: () => undefined,
      onAttachPhoto: () => undefined,
    });
    const section = container.children[0];
    expect(section.className).toContain('expansion--next-action');
    const links = findAll(container, 'a').filter((a) =>
      a.className.includes('expansion__directions'),
    );
    expect(links).toHaveLength(1);
    expect((links[0] as unknown as { href: string }).href).toBe('https://maps.example/dir?to=Alfama');
    expect(links[0].textContent).toBe(EXPANSION_STRINGS.directions);
    const metas = findAll(container, 'p').filter((p) => p.className === 'expansion__meta');
    expect(metas).toHaveLength(1);
    expect(metas[0].textContent).toBe('10:00 AM to 11:00 AM');
    // Generic Time row is absent: no dt with exactly Time.
    const dts = findAll(container, 'dt');
    expect(dts.map((d) => d.textContent)).not.toContain(EXPANSION_STRINGS.time);
    const more = buttonsByAction(container, 'more');
    expect(more).toHaveLength(1);
    expect(more[0].textContent).toBe(EXPANSION_STRINGS.more);
    expect(more[0].getAttribute('aria-expanded')).toBe('false');
    const overflows = findAll(container, 'div').filter((d) =>
      d.className.split(' ').includes('expansion__overflow'),
    );
    expect(overflows).toHaveLength(1);
    expect(overflows[0].className).not.toContain('expansion__overflow--open');
    const drop = buttonsByAction(container, 'drop');
    expect(drop).toHaveLength(1);
    expect(overflows[0].children.includes(drop[0])).toBe(true);
    const attach = buttonsByAction(container, 'attach-photo');
    expect(attach).toHaveLength(1);
    expect(overflows[0].children.includes(attach[0])).toBe(true);
    // Done stays in the actions row, outside the overflow.
    const done = buttonsByAction(container, 'done');
    expect(done).toHaveLength(1);
    expect(overflows[0].children.includes(done[0])).toBe(false);
    // More opens the overflow.
    more[0].dispatch('click', {});
    const opened = findAll(container, 'div').filter((d) =>
      d.className.split(' ').includes('expansion__overflow'),
    );
    expect(opened[0].className).toContain('expansion__overflow--open');
    const moreAfter = buttonsByAction(container, 'more');
    expect(moreAfter[0].getAttribute('aria-expanded')).toBe('true');
    handle.destroy();
  });

  it('without nextAction the card renders as before', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      item: makeItem(),
      onDone: () => undefined,
      onDrop: () => undefined,
      onAttachPhoto: () => undefined,
    });
    expect(container.children[0].className).not.toContain('expansion--next-action');
    expect(buttonsByAction(container, 'more')).toHaveLength(0);
    expect(
      findAll(container, 'div').filter((d) => d.className.includes('expansion__overflow')),
    ).toHaveLength(0);
    expect(findAll(container, 'p').filter((p) => p.className === 'expansion__meta')).toHaveLength(0);
    const dts = findAll(container, 'dt');
    expect(dts.map((d) => d.textContent)).toContain(EXPANSION_STRINGS.time);
    // Drop and attach are not inside any overflow; attach is a direct body child path.
    expect(buttonsByAction(container, 'drop')).toHaveLength(1);
    expect(buttonsByAction(container, 'attach-photo')).toHaveLength(1);
    handle.destroy();
  });

  it('arms Drop on the first tap and drops only on the confirming tap', () => {
    installFakeDom();
    const container = new FakeElement('div');
    const item = makeItem();
    const onDrop = vi.fn();
    const handle = mount(container as unknown as HTMLElement, { item, onDrop });
    const drop = buttonsByAction(container, 'drop')[0];
    drop.dispatch('click', {});
    expect(onDrop).not.toHaveBeenCalled();
    expect(drop.className).toContain('btn-drop--armed');
    expect(drop.textContent).toBe(EXPANSION_STRINGS.dropConfirm);
    expect(drop.dataset.action).toBe('drop-confirm');
    drop.dispatch('click', {});
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop).toHaveBeenCalledWith(item);
    handle.destroy();
  });
});

// fix/expansion-focus-control-identity: the focus mark records the
// control's distinguishing data alongside its action (the photo id
// for remove-photo, the field kind for confirm-field), and
// restoration matches on action plus identity, with a stated
// fallback when that control no longer exists, so focus never lands
// on a sibling control that merely shares the action.
// (Local repair of the model's file: the repo's FakeElement records
// focus through document.activeElement, not a _focused flag, so the
// helper's document carries a setter that stores the focused element
// into activeRef, and the focus assertions read activeRef. Cases and
// assertion intent are the model's, unchanged.)
describe('expansion focus control identity', () => {
  // Helper: install a fake DOM where document.activeElement can be
  // set to a specific FakeElement inside the expansion body, and
  // the instanceof check and body.contains both pass.
  function installFocusDom(activeRef: { current: FakeElement | null }): void {
    const doc = {
      createElement: (tag: string) => new FakeElement(tag),
      createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
      createTextNode: (text: string) => {
        const node = new FakeElement('#text');
        node.textContent = text;
        return node;
      },
      get activeElement() {
        return activeRef.current;
      },
      set activeElement(el: FakeElement | null) {
        activeRef.current = el;
      },
    };
    (globalThis as { document?: unknown }).document = doc;
    const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;
  }

  it('records data-photo on the focus mark and restores to the correct remove-photo button', () => {
    const activeRef: { current: FakeElement | null } = { current: null };
    installFocusDom(activeRef);
    const container = new FakeElement('div');
    const photos = [
      { id: 'photo_A', url: 'blob:A', name: 'Photo A' },
      { id: 'photo_B', url: 'blob:B', name: 'Photo B' },
    ];
    const onRemovePhoto = vi.fn();
    const item = makeItem();
    const handle = mount(container as unknown as HTMLElement, {
      item,
      ownPhotos: photos,
      onRemovePhoto,
    });

    // Both remove-photo buttons exist, distinguished by data-photo.
    const removes = buttonsByAction(container, 'remove-photo');
    expect(removes).toHaveLength(2);
    expect(removes[0].dataset.photo).toBe('photo_A');
    expect(removes[1].dataset.photo).toBe('photo_B');

    // Simulate focus on the second photo's Remove.
    activeRef.current = removes[1];

    // Update triggers a re-render; focus should restore to photo_B's button.
    handle.update({
      item,
      ownPhotos: photos,
      onRemovePhoto,
    });

    const removesAfter = buttonsByAction(container, 'remove-photo');
    expect(removesAfter).toHaveLength(2);
    // The second button (photo_B) should have received focus, and
    // the first button (photo_A) should NOT have received focus.
    expect(activeRef.current).toBe(removesAfter[1]);
    expect(activeRef.current?.dataset.photo).toBe('photo_B');

    handle.destroy();
  });

  it('falls back to the first remove-photo button when the focused photo is gone', () => {
    const activeRef: { current: FakeElement | null } = { current: null };
    installFocusDom(activeRef);
    const container = new FakeElement('div');
    const item = makeItem();
    const onRemovePhoto = vi.fn();
    const handle = mount(container as unknown as HTMLElement, {
      item,
      ownPhotos: [
        { id: 'photo_A', url: 'blob:A', name: 'Photo A' },
        { id: 'photo_B', url: 'blob:B', name: 'Photo B' },
      ],
      onRemovePhoto,
    });

    // Focus on photo_B's Remove.
    const removes = buttonsByAction(container, 'remove-photo');
    activeRef.current = removes[1];

    // Re-render with photo_B removed: only photo_A remains.
    handle.update({
      item,
      ownPhotos: [{ id: 'photo_A', url: 'blob:A', name: 'Photo A' }],
      onRemovePhoto,
    });

    const removesAfter = buttonsByAction(container, 'remove-photo');
    expect(removesAfter).toHaveLength(1);
    expect(removesAfter[0].dataset.photo).toBe('photo_A');
    // Fallback: focus lands on the remaining button.
    expect(activeRef.current).toBe(removesAfter[0]);

    handle.destroy();
  });

  it('records data-field on the focus mark and restores to the correct confirm-field button', () => {
    const activeRef: { current: FakeElement | null } = { current: null };
    installFocusDom(activeRef);
    const container = new FakeElement('div');
    const item = makeItem({
      kind: 'booking',
      booking: {
        subtype: 'flight',
        provider: '',
        reference: 'ABC123',
        address: '',
        cutoffs: [],
        carrier: 'XY',
        flightNumber: '100',
        fromCode: 'LAX',
        toCode: 'JFK',
      } as any,
    });
    const onConfirmField = vi.fn();
    const handle = mount(container as unknown as HTMLElement, {
      item,
      onConfirmField,
    });

    // Find all confirm-field buttons in the card.
    const confirms = buttonsByAction(container, 'confirm-field');
    if (confirms.length >= 2) {
      const firstField = confirms[0].dataset.field;
      const secondField = confirms[1].dataset.field;
      expect(firstField).not.toBe(secondField);

      // Simulate focus on the second confirm-field button.
      activeRef.current = confirms[1];

      // Re-render.
      handle.update({ item, onConfirmField });

      // The button with the second field's identity should be
      // focused; the first field's button should NOT be focused.
      expect(activeRef.current?.dataset.field).toBe(secondField);
      expect(activeRef.current?.dataset.field).not.toBe(firstField);
    }

    handle.destroy();
  });

  it('restores focus to a plain action button that has no identity datum', () => {
    const activeRef: { current: FakeElement | null } = { current: null };
    installFocusDom(activeRef);
    const container = new FakeElement('div');
    const item = makeItem({
      kind: 'booking',
      booking: {
        subtype: 'flight',
        provider: '',
        reference: 'ABC123',
        address: '',
        cutoffs: [],
        carrier: 'XY',
        flightNumber: '100',
      } as any,
    });
    const onShowTicket = vi.fn();
    const handle = mount(container as unknown as HTMLElement, {
      item,
      onShowTicket,
    });

    const tickets = buttonsByAction(container, 'ticket');
    expect(tickets).toHaveLength(1);

    // Simulate focus on the ticket button.
    activeRef.current = tickets[0];

    // Re-render.
    handle.update({ item, onShowTicket });

    const ticketsAfter = buttonsByAction(container, 'ticket');
    expect(ticketsAfter).toHaveLength(1);
    expect(activeRef.current).toBe(ticketsAfter[0]);

    handle.destroy();
  });
});
