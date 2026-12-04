// Code review pass 3, slice 15 (UI content discovery): regression
// tests for the two verified major findings.
//   Finding 4: discover's add buttons silently swallowed taps when
//     the trip had destinations but no days (dayId null). They now
//     render disabled in that state.
//   Finding 9: where-am-i ran the locate seam once and left the no
//     fix state standing with no way to retry. The no fix state now
//     carries a retry button that runs the seam again.

import { describe, expect, it, vi } from 'vitest';
import { mount as mountDiscover } from '../src/ui/discover';
import { mount as mountWhereAmI } from '../src/ui/where-am-i';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { Trip } from '../src/core/types';

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function click(el: FakeElement): void {
  const listeners = (el as unknown as { listeners: Map<string, Set<(e: unknown) => void>> }).listeners;
  for (const fn of listeners.get('click') ?? []) fn({});
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const tripNoDays: Trip = {
  id: 'trip-1',
  title: 'Lisbon long weekend',
  startDate: '2027-05-15',
  endDate: '2027-05-16',
  destinations: ['Lisbon'],
  createdBy: 'local',
  createdAtISO: '2027-01-01T00:00:00Z',
};

describe('pass 3 slice 15, finding 4: discover add buttons with no days', () => {
  it('renders the add buttons disabled when the trip has no days', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mountDiscover(container as unknown as HTMLElement, {
      trip: tripNoDays,
      days: [],
      items: [],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    const cards = findAll(container, 'article').filter((a) => a.className === 'discover__card');
    expect(cards.length).toBeGreaterThan(0);
    const addButtons = cards.flatMap((card) =>
      findAll(card, 'button').filter(
        (b) => b.className.includes('discover__add-day') || b.className.includes('discover__add-bench'),
      ),
    );
    expect(addButtons.length).toBeGreaterThan(0);
    for (const button of addButtons) {
      expect(button.disabled).toBe(true);
    }
    handle.destroy();
  });

  it('keeps the add buttons enabled when a day exists', () => {
    installDom();
    const container = new FakeElement('div');
    const handle = mountDiscover(container as unknown as HTMLElement, {
      trip: tripNoDays,
      days: [{ id: 'day-1', tripId: 'trip-1', date: '2027-05-15', title: '', note: '' }],
      items: [],
      onAddToDay: vi.fn(),
      onAddToBench: vi.fn(),
    });
    const addDay = findAll(container, 'button').find((b) => b.className.includes('discover__add-day'));
    expect(addDay).toBeDefined();
    expect(addDay!.disabled).toBe(false);
    handle.destroy();
  });
});

describe('pass 3 slice 15, finding 9: where-am-i retry after a failed fix', () => {
  it('offers a retry in the no fix state and shows the link when the retry succeeds', async () => {
    installDom();
    const container = new FakeElement('div');
    const getFix = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ lat: 38.7223, lng: -9.1393 });
    const handle = mountWhereAmI(container as unknown as HTMLElement, {
      getFix,
      anchor: null,
    });
    await tick();
    expect(getFix).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('No location fix yet');
    const retry = findAll(container, 'button').find((b) => b.className.includes('where-am-i__retry'));
    expect(retry).toBeDefined();
    click(retry!);
    await tick();
    expect(getFix).toHaveBeenCalledTimes(2);
    const link = findAll(container, 'a').find((a) => a.className.includes('where-am-i__action'));
    expect(link).toBeDefined();
    expect(link!.getAttribute('href')).toContain('sms:?&body=');
    handle.destroy();
  });
});
