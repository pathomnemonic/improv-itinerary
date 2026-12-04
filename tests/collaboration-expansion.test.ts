import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { mount } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Block detail comments (collaboration foundation, parity build
// step 1): the expansion renders the thread the host supplies,
// offers delete only where the host marked canDelete, and sends a
// new comment through the host callback. Without the comments
// option (no collaboration session) there is no block at all.
// All data fictional.

function installDom(): void {
  installFakeDocument();
  const g = globalThis as {
    HTMLButtonElement?: unknown;
    HTMLAnchorElement?: unknown;
    Element?: unknown;
  };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
  g.Element = FakeElement;
}

const item: Item = {
  id: 'item_1',
  tripId: 'trip_1',
  dayId: 'day_1',
  kind: 'anchor',
  title: 'River walk',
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
  sortOrder: 1,
  costAmount: null,
  costCurrency: null,
  createdBy: 'user_1',
  visibility: 'shared',
  createdAtISO: '2027-01-01T00:00:00.000Z',
};

describe('expansion comments block', () => {
  it('renders the thread, deletes through the host, and posts through the host', () => {
    installDom();
    const container = new FakeElement('div');
    const deleted: string[] = [];
    const posted: string[] = [];
    const handle = mount(container as unknown as HTMLElement, {
      item,
      comments: [
        {
          id: 'c1',
          authorLabel: 'Priya',
          body: 'Meet at the north gate',
          createdAtISO: '2027-05-15T09:00:00.000Z',
          canDelete: true,
        },
        {
          id: 'c2',
          authorLabel: 'Mat',
          body: 'Bring the tickets',
          createdAtISO: '2027-05-15T09:05:00.000Z',
          canDelete: false,
        },
      ],
      onAddComment: (_it, body) => posted.push(body),
      onDeleteComment: (_it, commentId) => deleted.push(commentId),
    });
    expect(container.textContent).toContain('Meet at the north gate');
    expect(container.textContent).toContain('Bring the tickets');

    const deleteButtons = findAll(container, 'button').filter(
      (b) => b.dataset.action === 'delete-comment',
    );
    expect(deleteButtons).toHaveLength(1);
    expect(deleteButtons[0].dataset.commentId).toBe('c1');
    deleteButtons[0].dispatch('click', {});
    expect(deleted).toEqual(['c1']);

    const areas = findAll(container, 'textarea');
    expect(areas).toHaveLength(1);
    (areas[0] as unknown as { value: string }).value = '  See you there  ';
    const send = findAll(container, 'button').find(
      (b) => b.textContent === 'Comment',
    );
    expect(send).toBeTruthy();
    send?.dispatch('click', {});
    expect(posted).toEqual(['See you there']);
    handle.destroy();
  });

  it('renders no comments block when the host supplies none', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, { item });
    expect(container.textContent).not.toContain('No comments yet.');
    expect(findAll(container, 'textarea')).toHaveLength(0);
    handle.destroy();
  });
});
