import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import {
  mountTransferDetail,
  transferStateText,
  transferTimeText,
} from '../src/ui/expansion';
import { FIXED_BADGE_CLASS } from '../src/ui/fixed-badge';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// The next item detail's movement form (iteration 10, leg B):
// when Today's next item is a transfer, the detail it mounts is
// the leg's mode, name, time, the one Fixed badge, and its state,
// with no photo band and no Directions at primary weight. The
// classification is the Journey's; these tests pin the form the
// host mounts for an item already classified as a transfer.

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'anchor',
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
    createdAtISO: '2027-01-01T00:00:00Z',
    ...patch,
  };
}

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

const tram = (): Item =>
  item({ title: 'Tram or train to Belém', startMin: 630, endMin: null });

describe('transferTimeText', () => {
  it('states a start alone, a range where an end is recorded, a length, and no set time', () => {
    expect(transferTimeText(tram())).toBe('10:30 AM');
    expect(
      transferTimeText(item({ startMin: 630, endMin: 660 })),
    ).toBe('10:30 AM to 11:00 AM');
    expect(transferTimeText(item({ durationMin: 30 }))).toBe('30 minutes');
    expect(transferTimeText(item({}))).toBe('No set time');
  });
});

describe('transferStateText', () => {
  it('says Done, the remaining words while a leg runs, and nothing for what is upcoming or over', () => {
    expect(transferStateText(item({ status: 'done', startMin: 630 }), 500)).toBe(
      '✓ Done',
    );
    expect(
      transferStateText(item({ startMin: 600, endMin: 660 }), 630),
    ).toBe('Planned until 11:00 AM · about 30 minutes left');
    expect(
      transferStateText(item({ startMin: 600, durationMin: 45 }), 630),
    ).toBe('Planned until 10:45 AM · about 15 minutes left');
    expect(transferStateText(item({ startMin: 600 }), 630)).toBe(
      'In progress, per the plan',
    );
    expect(transferStateText(tram(), 500)).toBeNull();
    expect(transferStateText(item({ startMin: 600, endMin: 660 }), 700)).toBeNull();
  });
});

describe('mountTransferDetail', () => {
  it('renders the movement form for the tram: mode, badge, name, time, and no destination furniture', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    const handle = mountTransferDetail(container as unknown as HTMLElement, {
      item: tram(),
      mode: 'Tram',
      nowMin: 500,
    });
    const root = findAll(container, 'section')[0];
    expect(root.className).toContain('expansion--transfer');
    expect(findByClass(root, 'journey__transfer-mode')[0].textContent).toBe('Tram');
    expect(findByClass(root, FIXED_BADGE_CLASS).length).toBe(1);
    expect(findByClass(root, 'expansion-transfer__title')[0].textContent).toBe(
      'Tram or train to Belém',
    );
    expect(findByClass(root, 'expansion-transfer__time')[0].textContent).toBe(
      '10:30 AM',
    );
    // No photo band, no Directions: a leg is not presented as a place.
    expect(findByClass(root, 'expansion__photo').length).toBe(0);
    expect(findByClass(root, 'expansion__art').length).toBe(0);
    expect(root.textContent).not.toContain('Directions');
    // An upcoming leg carries no state element; its time is its
    // state, and the announcement says the rest.
    expect(findByClass(root, 'expansion-transfer__state').length).toBe(0);
    expect(root.getAttribute('aria-label')).toBe(
      'Tram or train to Belém. 10:30 AM. Upcoming. Tram.',
    );
    // The handle answers the expansion contract: updates are
    // accepted, and destroy removes the form.
    handle.update({ item: tram() });
    handle.destroy();
    expect(findAll(container, 'section').length).toBe(0);
  });

  it('a leg under way states its remaining words on the form', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountTransferDetail(container as unknown as HTMLElement, {
      item: item({ title: 'Night train to Porto', startMin: 600, endMin: 660 }),
      mode: 'Train',
      nowMin: 630,
    });
    const root = findAll(container, 'section')[0];
    expect(findByClass(root, 'expansion-transfer__state')[0].textContent).toBe(
      'Planned until 11:00 AM · about 30 minutes left',
    );
    expect(root.getAttribute('aria-label')).toBe(
      'Night train to Porto. 10:00 AM to 11:00 AM. Planned until 11:00 AM · about 30 minutes left. Train.',
    );
  });

  it('a done leg wears its done mark, and an untimed leg its fallback mode and no set time', () => {
    installFakeDocument();
    const container = new FakeElement('div');
    mountTransferDetail(container as unknown as HTMLElement, {
      item: item({
        kind: 'booking',
        title: 'CP 123 to Porto',
        status: 'done',
        startMin: 600,
        booking: {
          subtype: 'transport',
          provider: 'CP',
          reference: '',
          address: '',
          cutoffs: [],
        },
      }),
      mode: 'Transport',
      nowMin: 700,
    });
    const root = findAll(container, 'section')[0];
    expect(findByClass(root, 'expansion-transfer__state')[0].textContent).toBe(
      '✓ Done',
    );
    expect(findByClass(root, FIXED_BADGE_CLASS).length).toBe(1);

    const container2 = new FakeElement('div');
    mountTransferDetail(container2 as unknown as HTMLElement, {
      item: item({ title: 'Shuttle to the airport' }),
      mode: 'Shuttle',
      nowMin: 500,
    });
    const root2 = findAll(container2, 'section')[0];
    expect(findByClass(root2, 'expansion-transfer__time')[0].textContent).toBe(
      'No set time',
    );
    expect(root2.getAttribute('aria-label')).toBe(
      'Shuttle to the airport. No set time. No set time. Shuttle.',
    );
  });
});
