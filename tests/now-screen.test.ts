import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import { buildNowView } from '../src/core/now-mode';
import {
  isLowPowerEnabled,
  modeOverrideFor,
  mount as mountNowScreen,
  NOW_SETTINGS_KEY,
  setLowPowerEnabled,
  setModeOverride,
} from '../src/ui/now-screen';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

const trip: Trip = {
  id: 'trip_1',
  title: 'Fictional Iberia trip',
  startDate: '2027-04-10',
  endDate: '2027-04-10',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2027-01-01T00:00:00Z',
};
const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-04-10', title: 'Lisbon', note: '' };

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + over.id,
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
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...over,
  };
}

const train = item({
  id: 'item_train',
  kind: 'booking',
  title: 'Train to Porto',
  startMin: 660,
  endMin: 780,
  booking: {
    subtype: 'transport',
    provider: 'Fictional Rail',
    reference: 'FR-TEST-123',
    address: 'Praça Fictícia 1, Lisboa',
    cutoffs: [],
  },
});

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    length: 0,
  } as Storage;
}

function viewAt(hour: number) {
  return buildNowView({
    trip,
    days: [day],
    items: [train],
    now: new Date(2027, 3, 10, hour, 0),
    leaveByMin: 600,
  });
}

function buttons(root: FakeElement): FakeElement[] {
  return findAll(root, 'BUTTON');
}

function buttonByText(root: FakeElement, text: string): FakeElement {
  const found = buttons(root).find((b) => b.textContent === text);
  if (!found) throw new Error('no button with text ' + text);
  return found;
}

beforeEach(() => {
  (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  installFakeDocument();
});

describe('device local Now settings', () => {
  it('defaults to low power off and no overrides, and persists both', () => {
    expect(isLowPowerEnabled()).toBe(false);
    expect(modeOverrideFor('trip_1', 'day_1')).toBeNull();
    setLowPowerEnabled(true);
    expect(isLowPowerEnabled()).toBe(true);
    setModeOverride('trip_1', 'day_1', 'rest');
    expect(modeOverrideFor('trip_1', 'day_1')).toBe('rest');
    const raw = (globalThis as { localStorage: Storage }).localStorage.getItem(NOW_SETTINGS_KEY);
    expect(raw).toContain('"lowPower":true');
    setModeOverride('trip_1', 'day_1', null);
    expect(modeOverrideFor('trip_1', 'day_1')).toBeNull();
  });

  it('keys mode overrides by trip id plus day id, so trips never collide (finding 6)', () => {
    // Two trips can carry a day with the same id; an override set on
    // one trip's day must not leak onto the other trip's same id day.
    setModeOverride('trip_1', 'day_1', 'rest');
    expect(modeOverrideFor('trip_2', 'day_1')).toBeNull();
    setModeOverride('trip_2', 'day_1', 'go');
    expect(modeOverrideFor('trip_1', 'day_1')).toBe('rest');
    expect(modeOverrideFor('trip_2', 'day_1')).toBe('go');
    const raw = (globalThis as { localStorage: Storage }).localStorage.getItem(NOW_SETTINGS_KEY);
    expect(raw).toContain('"trip_1:day_1":"rest"');
    expect(raw).toContain('"trip_2:day_1":"go"');
  });

  it('abandons overrides stored under the old bare day id keys (finding 6)', () => {
    const store = (globalThis as { localStorage: Storage }).localStorage;
    store.setItem(
      NOW_SETTINGS_KEY,
      JSON.stringify({ lowPower: false, modeOverrides: { day_1: 'rest' } }),
    );
    expect(modeOverrideFor('trip_1', 'day_1')).toBeNull();
  });
});

describe('Now screen', () => {
  it('renders one card: name, leave by countdown, and the reference as the largest type', () => {
    const container = new FakeElement('div');
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });
    expect(container.textContent).toContain('Train to Porto');
    expect(container.textContent).toContain('Leave in 1 hour');
    expect(container.textContent).toContain('Praça Fictícia 1, Lisboa');
    const reference = findAll(container, 'P').find((p) => p.className === 'now-screen__reference');
    expect(reference?.textContent).toBe('FR-TEST-123');
    expect(reference?.style.fontSize).toBe('2.75rem');
    handle.destroy();
    expect(container.children).toHaveLength(0);
  });

  it('show to driver renders the pure driver card, high contrast, and back restores the card', () => {
    // Round 2 purity: the card carries the destination name and the
    // address (and the stay phone when the data has one), and
    // nothing else: no reference, no other UI content.
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });
    buttonByText(container, 'Show to driver').dispatch('click', {});
    const driver = findAll(container, 'DIV').find((d) => d.className === 'now-screen__driver');
    expect(driver?.style.background).toBe('#000000');
    expect(driver?.style.color).toBe('#ffffff');
    expect(container.textContent).toContain('Praça Fictícia 1, Lisboa');
    expect(container.textContent).toContain('Train to Porto');
    expect(container.textContent).not.toContain('FR-TEST-123');
    buttonByText(container, 'Back').dispatch('click', {});
    expect(container.textContent).toContain('Train to Porto');
  });

  it('action system: Show to driver is the primary, the other actions are secondary', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });
    const driver = buttonByText(container, 'Show to driver');
    expect(driver.className).toContain('btn-primary');
    expect(driver.className).not.toContain('btn-secondary');
    for (const label of ['This went wrong', 'Keep it simple: Off']) {
      const b = buttonByText(container, label);
      expect(b.className).toContain('btn-secondary');
      expect(b.className).not.toContain('btn-primary');
    }
    // The mode switcher is a control group, not an action row: its
    // buttons carry neither treatment.
    for (const b of buttons(container).filter((x) => x.dataset.mode)) {
      expect(b.className).not.toContain('btn-primary');
      expect(b.className).not.toContain('btn-secondary');
    }
  });

  it('show to driver keeps a right to left address byte identical with dir auto', () => {
    // Regression (cross review): the stored bytes pass through
    // verbatim, and the paragraph direction comes from the address
    // itself so a browser cannot reorder its numbers and punctuation
    // against an LTR paragraph.
    const rtlTrain = item({
      id: 'item_rtl',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 660,
      endMin: 780,
      booking: {
        subtype: 'transport',
        provider: 'Fictional Rail',
        reference: 'FR-TEST-RTL',
        address: 'شارع الملك فهد ١٢، الرياض',
        cutoffs: [],
      },
    });
    const view = buildNowView({
      trip,
      days: [day],
      items: [rtlTrain],
      now: new Date(2027, 3, 10, 9, 0),
    });
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view });
    buttonByText(container, 'Show to driver').dispatch('click', {});
    const address = findAll(container, 'P').find((p) => p.className === 'now-screen__driver-address');
    expect(address?.textContent).toBe('شارع الملك فهد ١٢، الرياض');
    expect(address?.getAttribute('dir')).toBe('auto');
  });

  it('the mode switcher corrects the suggested mode and persists the override for the day', () => {
    const container = new FakeElement('div');
    const seen: string[] = [];
    mountNowScreen(container as unknown as HTMLElement, {
      view: viewAt(9), // suggested: prepare
      onModeChange: (mode) => seen.push(mode),
    });
    const rest = buttons(container).find((b) => b.dataset.mode === 'rest');
    expect(rest).toBeDefined();
    rest?.dispatch('click', {});
    expect(seen).toEqual(['rest']);
    expect(modeOverrideFor('trip_1', 'day_1')).toBe('rest');
    const active = buttons(container).find((b) => b.dataset.mode === 'rest');
    expect(active?.getAttribute('aria-pressed')).toBe('true');
    // A fresh mount reads the stored override over the suggestion.
    const again = new FakeElement('div');
    mountNowScreen(again as unknown as HTMLElement, { view: viewAt(9) });
    const section = findAll(again, 'SECTION')[0];
    expect(section.dataset.mode).toBe('rest');
  });

  it('a mode override on one trip does not leak onto another trip with the same day id (finding 6)', () => {
    const first = new FakeElement('div');
    mountNowScreen(first as unknown as HTMLElement, { view: viewAt(9) });
    buttons(first).find((b) => b.dataset.mode === 'rest')?.dispatch('click', {});
    expect(modeOverrideFor('trip_1', 'day_1')).toBe('rest');

    // A second trip whose day carries the same id: its Now screen
    // must open on its own suggested mode, not trip_1's override.
    const trip2: Trip = { ...trip, id: 'trip_2', title: 'Fictional Alentejo trip' };
    const day2: Day = { ...day, tripId: 'trip_2' };
    const train2 = { ...train, tripId: 'trip_2' };
    const view2 = buildNowView({
      trip: trip2,
      days: [day2],
      items: [train2],
      now: new Date(2027, 3, 10, 9, 0),
      leaveByMin: 600,
    });
    const second = new FakeElement('div');
    mountNowScreen(second as unknown as HTMLElement, { view: view2 });
    const section = findAll(second, 'SECTION')[0];
    expect(section.dataset.mode).toBe('prepare');
  });

  it('this went wrong hands the anchor item to the host handler', () => {
    const container = new FakeElement('div');
    const seen: Item[] = [];
    mountNowScreen(container as unknown as HTMLElement, {
      view: viewAt(9),
      onWentWrong: (it) => seen.push(it),
    });
    const wrong = buttonByText(container, 'This went wrong');
    expect(wrong.style.fontSize).toBe('1.5rem');
    wrong.dispatch('click', {});
    expect(seen.map((i) => i.id)).toEqual(['item_train']);
  });

  it('the Keep it simple toggle persists the setting and notifies the host', () => {
    // The toggle is the round 1 low power switch under its grown
    // name (round 2, item 6): same persisted flag, new label.
    const container = new FakeElement('div');
    const seen: boolean[] = [];
    mountNowScreen(container as unknown as HTMLElement, {
      view: viewAt(9),
      lowPowerEnabled: true,
      onToggleLowPower: (enabled) => seen.push(enabled),
    });
    expect(container.textContent).toContain('Keep it simple: On');
    buttonByText(container, 'Keep it simple: On').dispatch('click', {});
    expect(seen).toEqual([false]);
    expect(isLowPowerEnabled()).toBe(false);
    expect(container.textContent).toContain('Keep it simple: Off');
  });

  it('renders the rest state when no anchor is left today', () => {
    const container = new FakeElement('div');
    const view = buildNowView({ trip, days: [day], items: [train], now: new Date(2027, 3, 10, 15, 0) });
    mountNowScreen(container as unknown as HTMLElement, { view });
    expect(container.textContent).toContain('Nothing left today');
    expect(buttons(container).some((b) => b.textContent === 'This went wrong')).toBe(false);
  });

  it('builds its view from raw input, the app shell seam', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, {
      input: {
        trip,
        days: [day],
        items: [train],
        now: new Date(2027, 3, 10, 10, 30),
        leaveByMin: 600,
      },
    });
    expect(container.textContent).toContain('Train to Porto');
    expect(container.textContent).toContain('Leave by was 30 minutes ago');
  });

  it('mount throws when neither view nor input is given', () => {
    const container = new FakeElement('div');
    expect(() => {
      // Cast to any to bypass the compile-time union check and test
      // the runtime boundary validation.
      mountNowScreen(container as unknown as HTMLElement, {} as any);
    }).toThrow('NowScreenOptions requires either view or input.');
  });

  it('update throws when neither view nor input is given', () => {
    const container = new FakeElement('div');
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });
    expect(() => {
      handle.update({} as any);
    }).toThrow('NowScreenOptions requires either view or input.');
  });
});

describe('Now screen: the three question contract (UI phase 2)', () => {
  function byClass(root: FakeElement, cls: string): FakeElement[] {
    return findAll(root, 'SECTION')
      .concat(findAll(root, 'P'), findAll(root, 'DIV'), findAll(root, 'SPAN'))
      .filter((el) => el.className.split(/\s+/).includes(cls));
  }

  function questionBlocks(root: FakeElement): FakeElement[] {
    return findAll(root, 'SECTION').filter((s) => s.dataset.question !== undefined);
  }

  function questionBlock(root: FakeElement, question: string): FakeElement {
    const found = questionBlocks(root).find((s) => s.dataset.question === question);
    if (!found) throw new Error('no question block ' + question);
    return found;
  }

  function stateBanner(root: FakeElement): FakeElement {
    const found = byClass(root, 'now-screen__state')[0];
    if (!found) throw new Error('no state banner');
    return found;
  }

  function insideMore(el: FakeElement): boolean {
    let node: FakeElement | null = el;
    while (node) {
      if (node.tagName === 'DETAILS') return true;
      node = node.parent;
    }
    return false;
  }

  function goView() {
    // 10:30, leave by 10:00, the train starts 11:00: inside the
    // travel window, so the suggested mode is go.
    return buildNowView({
      trip,
      days: [day],
      items: [train],
      now: new Date(2027, 3, 10, 10, 30),
      leaveByMin: 600,
    });
  }

  it('answers where, when, press in that order in the Go state, with one primary action', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: goView() });

    // The three blocks exist and appear in the contract's order.
    expect(questionBlocks(container).map((s) => s.dataset.question)).toEqual([
      'where',
      'when',
      'press',
    ]);
    expect(questionBlock(container, 'where').textContent).toContain('Where am I going?');
    expect(questionBlock(container, 'when').textContent).toContain('When must I leave?');
    expect(questionBlock(container, 'press').textContent).toContain('What do I press?');

    // Where: the destination, its address, and its reference.
    const where = questionBlock(container, 'where');
    expect(where.textContent).toContain('Train to Porto');
    expect(where.textContent).toContain('Praça Fictícia 1, Lisboa');
    expect(where.textContent).toContain('FR-TEST-123');

    // When: the countdown and the leave by clock time.
    const when = questionBlock(container, 'when');
    expect(when.textContent).toContain('Leave by was 30 minutes ago');
    expect(when.textContent).toContain('Leave by 10:00 AM');

    // Press: exactly one primary action on the whole screen, the
    // Show to driver button, and it lives in the press block.
    const primaries = findAll(container, 'BUTTON').filter((b) => b.dataset.primary === 'true');
    expect(primaries).toHaveLength(1);
    expect(primaries[0].textContent).toBe('Show to driver');
    expect(primaries[0].className).toContain('now-screen__primary-action');
    expect(questionBlock(container, 'press').textContent).toContain('Show to driver');
  });

  it('marks the selected state unmistakably: banner fill per mode plus a marked switcher button', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: goView() });
    const banner = stateBanner(container);
    expect(banner.dataset.mode).toBe('go');
    expect(banner.textContent).toContain('Go mode');
    expect(banner.style.background).toBe('#ffb84d');

    const active = buttons(container).find((b) => b.dataset.mode === 'go');
    expect(active?.dataset.selected).toBe('true');
    expect(active?.getAttribute('aria-pressed')).toBe('true');
    expect(active?.style.background).toBe('#ffb84d');
    expect(active?.style.border).toContain('3px');
    expect(
      findAll(active as FakeElement, 'SPAN').some((s) =>
        s.className.includes('now-screen__mode-marker'),
      ),
    ).toBe(true);
    expect(active?.textContent).toContain('selected');
    for (const other of buttons(container).filter((b) => b.dataset.mode && b.dataset.mode !== 'go')) {
      expect(other.dataset.selected).toBeUndefined();
      expect(other.getAttribute('aria-pressed')).toBe('false');
    }

    // Correcting the mode moves every marker at once.
    buttons(container).find((b) => b.dataset.mode === 'rest')?.dispatch('click', {});
    const restBanner = stateBanner(container);
    expect(restBanner.dataset.mode).toBe('rest');
    expect(restBanner.textContent).toContain('Rest mode');
    expect(restBanner.style.background).toBe('#0e323d');
    expect(restBanner.style.color).toBe('#f7efdb');
    const restActive = buttons(container).find((b) => b.dataset.mode === 'rest');
    expect(restActive?.dataset.selected).toBe('true');
    expect(buttons(container).find((b) => b.dataset.mode === 'go')?.dataset.selected).toBeUndefined();
  });

  it('manual Rest on an anchored view: no primary, Rest press statement, driver behind More', () => {
    // Regression (reviewer fix round): selecting Rest by tapping
    // the switcher while an anchor with a driver card remains must
    // honor the Rest contract. The banner says Rest, so Press must
    // not still offer the big primary Show to driver action.
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });
    // Sanity: before the tap, the driver action is the primary.
    expect(findAll(container, 'BUTTON').filter((b) => b.dataset.primary === 'true')).toHaveLength(1);

    buttons(container).find((b) => b.dataset.mode === 'rest')?.dispatch('click', {});

    const banner = stateBanner(container);
    expect(banner.dataset.mode).toBe('rest');
    expect(banner.textContent).toContain('You are in Rest mode');

    const press = questionBlock(container, 'press');
    expect(press.textContent).toContain('Nothing to press. Rest.');
    const everyElement = ['BUTTON', 'SECTION', 'DIV', 'P', 'SPAN', 'DETAILS', 'SUMMARY', 'H2', 'H3', 'UL', 'LI']
      .flatMap((tag) => findAll(container, tag));
    expect(everyElement.filter((el) => el.dataset.primary !== undefined)).toHaveLength(0);

    // The driver action is not gone: it lives behind More, without
    // the primary mark, and it still opens the driver card.
    const driver = buttonByText(container, 'Show to driver');
    expect(driver.dataset.primary).toBeUndefined();
    expect(insideMore(driver)).toBe(true);
    driver.dispatch('click', {});
    expect(container.textContent).toContain('Praça Fictícia 1, Lisboa');
  });

  it('states the Prepare state and its leave time in the same contract', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });
    const banner = stateBanner(container);
    expect(banner.dataset.mode).toBe('prepare');
    expect(banner.textContent).toContain('Prepare mode');
    expect(banner.style.background).toBe('#ffd9a0');
    const when = questionBlock(container, 'when');
    expect(when.textContent).toContain('Leave in 1 hour');
    expect(when.textContent).toContain('Leave by 10:00 AM');
    const primaries = findAll(container, 'BUTTON').filter((b) => b.dataset.primary === 'true');
    expect(primaries).toHaveLength(1);
    expect(primaries[0].dataset.action).toBe('show-to-driver');
  });

  it('answers the same three questions in the Rest state, with nothing to press', () => {
    const container = new FakeElement('div');
    const view = buildNowView({
      trip,
      days: [day],
      items: [train],
      now: new Date(2027, 3, 10, 15, 0),
    });
    mountNowScreen(container as unknown as HTMLElement, { view });
    expect(questionBlocks(container).map((s) => s.dataset.question)).toEqual([
      'where',
      'when',
      'press',
    ]);
    expect(questionBlock(container, 'where').textContent).toContain('Nothing left today');
    expect(questionBlock(container, 'when').textContent).toContain('No leave time');
    expect(questionBlock(container, 'press').textContent).toContain('Nothing to press');
    expect(findAll(container, 'BUTTON').filter((b) => b.dataset.primary === 'true')).toHaveLength(0);
    const banner = stateBanner(container);
    expect(banner.dataset.mode).toBe('rest');
    expect(banner.style.background).toBe('#0e323d');
  });

  it('states plainly when there is nothing to press in the Go state', () => {
    // A plain anchor (no booking, no driver card, no document):
    // the press block answers with words, not a dead button.
    const anchorItem = item({
      id: 'item_anchor_walk',
      kind: 'anchor',
      title: 'Walk to the miradouro',
      startMin: 600,
      endMin: 720,
    });
    const view = buildNowView({
      trip,
      days: [day],
      items: [anchorItem],
      now: new Date(2027, 3, 10, 10, 30),
    });
    expect(view.suggestedMode).toBe('go');
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view });
    expect(questionBlock(container, 'press').textContent).toContain('Nothing to press. Just go.');
    expect(findAll(container, 'BUTTON').filter((b) => b.dataset.primary === 'true')).toHaveLength(0);
    // No leave by was supplied, and the when block says so.
    expect(questionBlock(container, 'when').textContent).toContain('No leave time is set');
  });

  it('keeps secondary explanation behind the More disclosure, off the main surface', () => {
    const noted = item({
      id: 'item_train_noted',
      kind: 'booking',
      title: 'Train to Porto',
      startMin: 660,
      endMin: 780,
      notes: 'Board at gate 4.',
      booking: {
        subtype: 'transport',
        provider: 'Fictional Rail',
        reference: 'FR-TEST-9',
        address: 'Praça Fictícia 1, Lisboa',
        cutoffs: [],
      },
    });
    const view = buildNowView({
      trip,
      days: [day],
      items: [noted],
      now: new Date(2027, 3, 10, 9, 0),
      leaveByMin: 600,
    });
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view, lowPowerEnabled: true });

    // The disclosure exists and is labeled More.
    const more = findAll(container, 'DETAILS')[0];
    expect(more).toBeDefined();
    expect(more.className).toContain('now-screen__more');
    expect(findAll(more, 'SUMMARY')[0]?.textContent).toBe('More');

    // The hint and This went wrong live inside it, not in the
    // three question contract.
    const hint = byClass(container, 'now-screen__hint')[0];
    expect(hint?.textContent).toBe('Board at gate 4.');
    expect(insideMore(hint)).toBe(true);
    const wrong = buttonByText(container, 'This went wrong');
    expect(insideMore(wrong)).toBe(true);
    const contract = byClass(container, 'now-screen__contract')[0];
    expect(contract.textContent).not.toContain('Board at gate 4.');
    expect(contract.textContent).not.toContain('This went wrong');

    // The paused list and the Keep it simple toggle are behind
    // More too, while the primary action stays on the surface.
    const paused = byClass(container, 'now-screen__paused')[0];
    expect(insideMore(paused)).toBe(true);
    expect(insideMore(buttonByText(container, 'Keep it simple: On'))).toBe(true);
    const primary = findAll(container, 'BUTTON').find((b) => b.dataset.primary === 'true');
    expect(primary).toBeDefined();
    expect(insideMore(primary as FakeElement)).toBe(false);
  });
});

describe('Now screen: More disclosure state preservation (GPT 8)', () => {
  function byClass(root: FakeElement, cls: string): FakeElement[] {
    return findAll(root, 'SECTION')
      .concat(findAll(root, 'P'), findAll(root, 'DIV'), findAll(root, 'SPAN'))
      .filter((el) => el.className.split(/\s+/).includes(cls));
  }

  function questionBlocks(root: FakeElement): FakeElement[] {
    return findAll(root, 'SECTION').filter((s) => s.dataset.question !== undefined);
  }

  function insideMore(el: FakeElement): boolean {
    let node: FakeElement | null = el;
    while (node) {
      if (node.tagName === 'DETAILS') return true;
      node = node.parent;
    }
    return false;
  }

  it('preserves the More disclosure open state when the Keep it simple toggle re-renders', () => {
    // The defect (GPT 8): toggling Keep it simple from inside More
    // triggers render(), which rebuilds the details element closed,
    // so the traveler must reopen More to see the effect. After the
    // fix, the disclosure stays open.
    const container = new FakeElement('div');
    const seen: boolean[] = [];
    mountNowScreen(container as unknown as HTMLElement, {
      view: viewAt(9),
      lowPowerEnabled: false,
      onToggleLowPower: (enabled) => seen.push(enabled),
    });

    // Find the More disclosure and open it (simulating the user).
    const moreBeforeToggle = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    expect(moreBeforeToggle).toBeDefined();

    // Simulate the user opening the disclosure: set the open
    // attribute and fire the toggle event, as a browser would.
    moreBeforeToggle!.setAttribute('open', '');
    moreBeforeToggle!.dispatch('toggle', {});

    // Now toggle Keep it simple from inside More. This calls
    // render(), which used to rebuild the details element closed.
    buttonByText(container, 'Keep it simple: Off').dispatch('click', {});
    expect(seen).toEqual([true]);

    // After the re-render the More disclosure must still be open.
    const moreAfterToggle = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    expect(moreAfterToggle).toBeDefined();
    expect(moreAfterToggle!.getAttribute('open')).not.toBeNull();

    // The paused list should now be visible inside the still-open More.
    const paused = byClass(container, 'now-screen__paused')[0];
    expect(paused).toBeDefined();
    expect(insideMore(paused)).toBe(true);

    // The toggle's label should have flipped.
    expect(container.textContent).toContain('Keep it simple: On');
  });

  it('starts the More disclosure closed on a fresh mount', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });
    const more = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    expect(more).toBeDefined();
    // A fresh mount: More must be closed (no open attribute).
    expect(more!.getAttribute('open')).toBeNull();
  });

  it('preserves the More disclosure open state across a mode switch re-render', () => {
    // The mode switcher also triggers render(); the disclosure must
    // survive that too when the traveler had it open.
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });

    // Open More.
    const moreBefore = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    moreBefore!.setAttribute('open', '');
    moreBefore!.dispatch('toggle', {});

    // Switch mode to Rest.
    buttons(container).find((b) => b.dataset.mode === 'rest')?.dispatch('click', {});

    // More must still be open after the re-render.
    const moreAfter = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    expect(moreAfter).toBeDefined();
    expect(moreAfter!.getAttribute('open')).not.toBeNull();
  });

  it('respects a user closing More: the next render keeps it closed', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, {
      view: viewAt(9),
      lowPowerEnabled: true,
    });

    // Open More.
    const more1 = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    more1!.setAttribute('open', '');
    more1!.dispatch('toggle', {});

    // Close it again.
    more1!.removeAttribute('open');
    more1!.dispatch('toggle', {});

    // Toggle Keep it simple, which triggers a re-render.
    buttonByText(container, 'Keep it simple: On').dispatch('click', {});

    // More must remain closed because the user closed it.
    const more2 = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    expect(more2).toBeDefined();
    expect(more2!.getAttribute('open')).toBeNull();
  });

  it('preserves More open state across an external update() call', () => {
    const container = new FakeElement('div');
    const handle = mountNowScreen(container as unknown as HTMLElement, { view: viewAt(9) });

    // Open More.
    const moreBefore = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    moreBefore!.setAttribute('open', '');
    moreBefore!.dispatch('toggle', {});

    // An external update (e.g. the host re-derives view data).
    handle.update({ view: viewAt(9) });

    // More must still be open.
    const moreAfter = findAll(container, 'DETAILS').find((d) =>
      d.className.includes('now-screen__more'),
    );
    expect(moreAfter).toBeDefined();
    expect(moreAfter!.getAttribute('open')).not.toBeNull();
  });
});
