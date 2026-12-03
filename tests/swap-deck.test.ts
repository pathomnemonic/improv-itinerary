import { describe, expect, it, vi } from 'vitest';
import {
  branchAfterPlacement,
  branchDeckInput,
  branchDeckTallies,
  branchVoteSubjectId,
  candidateFitLine,
  candidateFitLineIsFallback,
  candidateFitNote,
  fittingCandidates,
  mount,
  orderCandidates,
  SWAP_DECK_STRINGS,
  SWAP_DECK_SWIPE_THRESHOLD_PX,
  swipeFlipDirection,
} from '../src/ui/swap-deck';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';
import type { Branch, Item, Vote } from '../src/core/types';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { MemoryStore } from '../src/services/store';
import { Repo } from '../src/services/repo';

let seq = 0;
function bench(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'bench',
    title: 'Idea ' + seq,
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
    sortOrder: seq * 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-11-28T00:00:00.000Z',
    ...patch,
  };
}

function titles(items: Item[]): string[] {
  return items.map((i) => i.title);
}

describe('orderCandidates', () => {
  it('puts ideas that fit the gap before ideas that do not', () => {
    const tooLong = bench({ title: 'Long hike', durationMin: 240 });
    const fits = bench({ title: 'Short stroll', durationMin: 45 });
    const alsoFits = bench({ title: 'Museum', durationMin: 110 });
    const ordered = orderCandidates([tooLong, fits, alsoFits], 120);
    expect(titles(ordered)).toEqual(['Museum', 'Short stroll', 'Long hike']);
  });

  it('ranks by duration closest to the gap within the fitting group', () => {
    const ordered = orderCandidates(
      [
        bench({ title: 'Half hour', durationMin: 30 }),
        bench({ title: 'Nearly full', durationMin: 110 }),
        bench({ title: 'One hour', durationMin: 60 }),
      ],
      120,
    );
    expect(titles(ordered)).toEqual(['Nearly full', 'One hour', 'Half hour']);
  });

  it('ranks by duration closest to the gap within the non fitting group', () => {
    const ordered = orderCandidates(
      [
        bench({ title: 'Way over', durationMin: 300 }),
        bench({ title: 'Just over', durationMin: 130 }),
      ],
      120,
    );
    expect(titles(ordered)).toEqual(['Just over', 'Way over']);
  });

  it('breaks exact ties by title', () => {
    const ordered = orderCandidates(
      [
        bench({ title: 'Zebra cafe', durationMin: 60 }),
        bench({ title: 'Apple orchard', durationMin: 60 }),
        bench({ title: 'Mango stand', durationMin: 60 }),
      ],
      90,
    );
    expect(titles(ordered)).toEqual(['Apple orchard', 'Mango stand', 'Zebra cafe']);
  });

  it('treats an idea with no duration as one hour, like benchFitsGap', () => {
    const noDuration = bench({ title: 'Flexible idea', durationMin: null });
    const ninety = bench({ title: 'Ninety minutes', durationMin: 90 });
    // A 60 minute gap: the no duration idea counts as 60 and fits exactly,
    // the 90 minute idea does not fit at all.
    expect(titles(orderCandidates([ninety, noDuration], 60))).toEqual([
      'Flexible idea',
      'Ninety minutes',
    ]);
    // A 90 minute gap: both fit, and the exact 90 wins on closeness.
    expect(titles(orderCandidates([noDuration, ninety], 90))).toEqual([
      'Ninety minutes',
      'Flexible idea',
    ]);
  });

  it('does not count dropped or done ideas as fitting', () => {
    const dropped = bench({ title: 'Dropped fit', durationMin: 60, status: 'dropped' });
    const planned = bench({ title: 'Planned but long', durationMin: 300 });
    const ordered = orderCandidates([dropped, planned], 120);
    // Neither fits per benchFitsGap, so closeness decides: 60 is nearer 120.
    expect(titles(ordered)).toEqual(['Dropped fit', 'Planned but long']);
  });

  it('does not mutate the input array', () => {
    const input = [
      bench({ title: 'Bravo', durationMin: 30 }),
      bench({ title: 'Alpha', durationMin: 30 }),
    ];
    const before = titles(input);
    orderCandidates(input, 60);
    expect(titles(input)).toEqual(before);
  });

  it('returns an empty array for no candidates', () => {
    expect(orderCandidates([], 120)).toEqual([]);
  });
});

describe('fittingCandidates', () => {
  it('keeps candidates that fit the gap', () => {
    const fits = bench({ title: 'Short stroll', durationMin: 45 });
    const exact = bench({ title: 'Exact fit', durationMin: 120 });
    const noDuration = bench({ title: 'Flexible idea', durationMin: null });
    const fitting = fittingCandidates([fits, exact, noDuration], 120);
    expect(titles(fitting)).toEqual(['Short stroll', 'Exact fit', 'Flexible idea']);
  });

  it('drops candidates that do not fit the gap', () => {
    const tooLong = bench({ title: 'Long hike', durationMin: 240 });
    const justOver = bench({ title: 'Just over', durationMin: 121 });
    const dropped = bench({ title: 'Dropped fit', durationMin: 60, status: 'dropped' });
    const fits = bench({ title: 'Short stroll', durationMin: 45 });
    const fitting = fittingCandidates([tooLong, justOver, dropped, fits], 120);
    expect(titles(fitting)).toEqual(['Short stroll']);
  });

  it('returns an empty array when nothing fits', () => {
    const tooLong = bench({ title: 'Long hike', durationMin: 240 });
    expect(fittingCandidates([tooLong], 120)).toEqual([]);
  });

  it('returns an empty array for no candidates', () => {
    expect(fittingCandidates([], 120)).toEqual([]);
  });

  it('does not mutate the input array', () => {
    const input = [
      bench({ title: 'Bravo', durationMin: 30 }),
      bench({ title: 'Alpha', durationMin: 300 }),
    ];
    const before = titles(input);
    fittingCandidates(input, 60);
    expect(titles(input)).toEqual(before);
  });
});

// Branch slot decks: the deck for a branch is the branch itself. These
// tests run on the sample Lisbon trip's day 2, whose afternoon is the
// "Belém afternoon, by weather" branch (riverside walk if dry, MAAT
// museum if wet) on a day that also carries unplaced bench Ideas.
describe('branchDeckInput', () => {
  const fixture = buildSampleLisbonPorto();
  const branch = fixture.branches[0];
  const day2Items = fixture.items.filter((i) => i.dayId === branch.dayId);

  it('lists exactly the branch options, not the day unplaced bench Ideas', () => {
    const deck = branchDeckInput(day2Items, branch);
    expect(titles(deck.candidates)).toEqual([
      'Riverside walk to Belém Tower and the Padrão dos Descobrimentos',
      'MAAT museum',
    ]);
    // The unplaced bench Ideas the deck used to offer on this slot.
    expect(titles(deck.candidates)).not.toContain('Feira da Ladra flea market');
    expect(titles(deck.candidates)).not.toContain('Pastel de nata stop in Belém');
  });

  it('gives the deck the slot own span, so both options fit their own deck', () => {
    const deck = branchDeckInput(day2Items, branch);
    expect(deck.gapMinutes).toBe(120);
    expect(titles(fittingCandidates(deck.candidates, deck.gapMinutes))).toEqual(
      titles(deck.candidates),
    );
  });

  it('marks nothing placed while the branch has no selection', () => {
    expect(branch.selectedOptionId).toBeNull();
    expect(branchDeckInput(day2Items, branch).placed).toBeNull();
  });

  it('marks the selected option item as placed', () => {
    const selected: Branch = { ...branch, selectedOptionId: 'museum' };
    const deck = branchDeckInput(day2Items, selected);
    expect(deck.placed?.title).toBe('MAAT museum');
    expect(deck.placed?.branchOptionId).toBe('museum');
    expect(titles(deck.candidates)).toHaveLength(2);
  });

  it('excludes members of other branches and branchless items', () => {
    const other: Branch = { ...branch, id: 'branch-other', selectedOptionId: null };
    const foreign = bench({ title: 'Foreign option', branchId: other.id, branchOptionId: 'x' });
    const deck = branchDeckInput([...day2Items, foreign], branch);
    expect(titles(deck.candidates)).not.toContain('Foreign option');
    expect(deck.candidates.every((i) => i.branchId === branch.id)).toBe(true);
  });

  it('is empty for a branch with no member items', () => {
    const lonely: Branch = { ...branch, id: 'branch-lonely', selectedOptionId: null };
    const deck = branchDeckInput(day2Items, lonely);
    expect(deck.candidates).toEqual([]);
    expect(deck.placed).toBeNull();
  });

  it('leaves the generic bench path untouched: unplaced Ideas still rank for an open slot', () => {
    const unplaced = day2Items.filter((i) => i.kind === 'bench' && !i.branchId);
    // The Miradouro joined the expected list on Nov 29, 2026: the
    // sample bench gained three real catalog places (parity round 2),
    // and its 45 minutes fit a 60 minute slot. The generic path's
    // behavior is unchanged; the fixture's contents grew.
    expect(titles(fittingCandidates(unplaced, 60))).toEqual([
      'Feira da Ladra flea market',
      'Pastel de nata stop in Belém',
      'Miradouro da Senhora do Monte',
    ]);
  });
});

describe('branchAfterPlacement', () => {
  const fixture = buildSampleLisbonPorto();
  const branch = fixture.branches[0];
  const day2Items = fixture.items.filter((i) => i.dayId === branch.dayId);
  const museum = day2Items.find((i) => i.branchOptionId === 'museum')!;

  it('selects the placed candidate option and changes nothing else', () => {
    const next = branchAfterPlacement(branch, museum);
    expect(next?.selectedOptionId).toBe('museum');
    expect(next?.options).toEqual(branch.options);
    expect(next?.id).toBe(branch.id);
  });

  it('refuses a bench Idea that is not a branch member', () => {
    const feira = day2Items.find((i) => i.title === 'Feira da Ladra flea market')!;
    expect(branchAfterPlacement(branch, feira)).toBeNull();
  });

  it('placing through the repo changes the stored branch selection', async () => {
    const store = new MemoryStore();
    await store.init();
    const repo = new Repo(store);
    await repo.saveBranch(branch);
    // The exact seam renderToday's onPlace uses: candidate id from the
    // deck, branchAfterPlacement, saveBranch, logEvent.
    const deck = branchDeckInput(day2Items, branch);
    const candidate = deck.candidates.find((i) => i.title === 'MAAT museum')!;
    const next = branchAfterPlacement(branch, candidate);
    expect(next).not.toBeNull();
    await repo.saveBranch(next!);
    await repo.logEvent(fixture.trip.id, candidate.id, 'promoted', 'Placed from the swap deck');
    const stored = (await repo.listBranches(branch.dayId)).find((b) => b.id === branch.id);
    expect(stored?.selectedOptionId).toBe('museum');
    const events = await repo.listEvents(fixture.trip.id);
    expect(events.map((e) => e.type)).toContain('promoted');
  });
});

describe('branch deck votes', () => {
  const fixture = buildSampleLisbonPorto();
  const branch = fixture.branches[0];
  const day2Items = fixture.items.filter((i) => i.dayId === branch.dayId);
  const members = branchDeckInput(day2Items, branch).candidates;
  const museum = members.find((i) => i.branchOptionId === 'museum')!;
  const river = members.find((i) => i.branchOptionId === 'river')!;

  function vote(patch: Partial<Vote>): Vote {
    return {
      id: 'vote-' + Math.random().toString(36).slice(2),
      tripId: fixture.trip.id,
      subjectKind: 'branchOption',
      subjectId: branch.id + ':museum',
      companionId: 'companion-1',
      choice: 'up',
      atISO: '2027-05-01T00:00:00.000Z',
      ...patch,
    };
  }

  it('keys branch option tallies by member item id, as the deck looks them up', () => {
    const votes: Vote[] = [
      vote({}),
      vote({ companionId: 'companion-2' }),
      vote({ companionId: 'companion-3', choice: 'down' }),
      vote({ subjectId: branch.id + ':river', companionId: 'companion-2' }),
    ];
    const tallies = branchDeckTallies(votes, branch, members);
    expect(tallies.get(museum.id)?.up).toBe(2);
    expect(tallies.get(museum.id)?.down).toBe(1);
    expect(tallies.get(river.id)?.up).toBe(1);
  });

  it('does not mix item votes on a member into its branch tally', () => {
    const votes: Vote[] = [
      vote({ subjectKind: 'item', subjectId: museum.id, companionId: 'companion-9' }),
    ];
    const tallies = branchDeckTallies(votes, branch, members);
    expect(tallies.get(museum.id)?.up ?? 0).toBe(0);
  });

  it('names the branch option subject for a deck vote on a member', () => {
    expect(branchVoteSubjectId(branch, museum)).toBe(branch.id + ':museum');
    const feira = day2Items.find((i) => i.title === 'Feira da Ladra flea market')!;
    expect(branchVoteSubjectId(branch, feira)).toBeNull();
  });
});

describe('swipeFlipDirection', () => {
  it('flips next on a leftward swipe and prev on a rightward swipe at the threshold', () => {
    expect(swipeFlipDirection(-SWAP_DECK_SWIPE_THRESHOLD_PX, 0)).toBe('next');
    expect(swipeFlipDirection(SWAP_DECK_SWIPE_THRESHOLD_PX, 0)).toBe('prev');
  });

  it('ignores swipes below the threshold', () => {
    expect(swipeFlipDirection(-(SWAP_DECK_SWIPE_THRESHOLD_PX - 1), 0)).toBeNull();
    expect(swipeFlipDirection(SWAP_DECK_SWIPE_THRESHOLD_PX - 1, 0)).toBeNull();
    expect(swipeFlipDirection(0, 0)).toBeNull();
  });

  it('ignores mostly vertical gestures, including exactly diagonal ones', () => {
    expect(swipeFlipDirection(-80, 120)).toBeNull();
    expect(swipeFlipDirection(0, 160)).toBeNull();
    expect(swipeFlipDirection(-80, 80)).toBeNull();
    expect(swipeFlipDirection(-80, 79)).toBe('next');
  });
});

// Mount tests for touch swipes on the deck: a horizontal swipe flips
// the deck exactly like the Next and Prev buttons do (same top card,
// same position indicator, no placement), and non swipes flip nothing.
describe('swap deck swipe gestures', () => {
  function installSwapDom(): void {
    installFakeDocument();
    const g = globalThis as {
      Element?: unknown;
      HTMLButtonElement?: unknown;
      HTMLAnchorElement?: unknown;
    };
    g.Element = FakeElement;
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;
  }

  function mountDeck(onPlace: (candidateId: string) => void = () => undefined) {
    installSwapDom();
    const candidates = [
      bench({ title: 'Alpha walk', durationMin: 60 }),
      bench({ title: 'Bravo market', durationMin: 60 }),
      bench({ title: 'Charlie garden', durationMin: 60 }),
    ];
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: null,
      candidates,
      gapMinutes: 120,
      onPlace,
    });
    // The section root's second child is the deck body the delegated
    // click and touch listeners live on; it survives re-renders.
    const body = container.children[0].children[1];
    return { candidates, container, handle, body };
  }

  function byClass(root: FakeElement, cls: string): FakeElement | undefined {
    if (root.className.split(' ').includes(cls)) return root;
    for (const child of root.children) {
      const found = byClass(child, cls);
      if (found) return found;
    }
    return undefined;
  }

  function topTitle(container: FakeElement): string | undefined {
    return byClass(container, 'swap-deck__title')?.textContent;
  }

  function position(container: FakeElement): string | undefined {
    return byClass(container, 'swap-deck__position')?.textContent;
  }

  function swipe(body: FakeElement, fromX: number, fromY: number, toX: number, toY: number): void {
    body.dispatch('touchstart', {
      touches: [{ clientX: fromX, clientY: fromY }],
      changedTouches: [{ clientX: fromX, clientY: fromY }],
    });
    body.dispatch('touchend', {
      touches: [],
      changedTouches: [{ clientX: toX, clientY: toY }],
    });
  }

  function swipeLeft(body: FakeElement): void {
    swipe(body, 200, 100, 200 - SWAP_DECK_SWIPE_THRESHOLD_PX - 40, 100);
  }

  function swipeRight(body: FakeElement): void {
    swipe(body, 100, 100, 100 + SWAP_DECK_SWIPE_THRESHOLD_PX + 40, 100);
  }

  function clickAction(container: FakeElement, body: FakeElement, action: string): void {
    const button = findAll(container, 'button').find((b) => b.dataset.action === action);
    expect(button).toBeDefined();
    body.dispatch('click', { target: button });
  }

  it('action system: Place carries the primary class, the deck controls are secondary', () => {
    const deck = mountDeck();
    const byAction = (action: string) =>
      findAll(deck.container, 'button').find((b) => b.dataset.action === action);
    expect(byAction('place')?.className).toContain('btn-primary');
    expect(byAction('place')?.className).not.toContain('btn-secondary');
    for (const action of ['prev', 'next', 'see-all']) {
      expect(byAction(action)?.className).toContain('btn-secondary');
      expect(byAction(action)?.className).not.toContain('btn-primary');
    }
    deck.handle.destroy();
  });

  it('swiping left flips to the next candidate, exactly like the Next button', () => {
    const onPlace = vi.fn();
    const swiped = mountDeck(onPlace);
    expect(topTitle(swiped.container)).toBe('Alpha walk');
    expect(position(swiped.container)).toBe('1 of 3');
    swipeLeft(swiped.body);
    expect(topTitle(swiped.container)).toBe('Bravo market');
    expect(position(swiped.container)).toBe('2 of 3');
    // A flip commits nothing: the placement callback never fires.
    expect(onPlace).not.toHaveBeenCalled();
    swiped.handle.destroy();

    const clicked = mountDeck();
    clickAction(clicked.container, clicked.body, 'next');
    expect(topTitle(clicked.container)).toBe('Bravo market');
    expect(position(clicked.container)).toBe('2 of 3');
    clicked.handle.destroy();
  });

  it('swiping right flips back to the previous candidate, exactly like the Prev button', () => {
    const swiped = mountDeck();
    swipeLeft(swiped.body);
    swipeLeft(swiped.body);
    expect(topTitle(swiped.container)).toBe('Charlie garden');
    expect(position(swiped.container)).toBe('3 of 3');
    swipeRight(swiped.body);
    expect(topTitle(swiped.container)).toBe('Bravo market');
    expect(position(swiped.container)).toBe('2 of 3');
    swiped.handle.destroy();

    const clicked = mountDeck();
    clickAction(clicked.container, clicked.body, 'next');
    clickAction(clicked.container, clicked.body, 'next');
    clickAction(clicked.container, clicked.body, 'prev');
    expect(topTitle(clicked.container)).toBe('Bravo market');
    expect(position(clicked.container)).toBe('2 of 3');
    clicked.handle.destroy();
  });

  it('swiping past either end of the deck changes nothing, like the buttons at the ends', () => {
    const deck = mountDeck();
    swipeRight(deck.body);
    expect(topTitle(deck.container)).toBe('Alpha walk');
    expect(position(deck.container)).toBe('1 of 3');
    swipeLeft(deck.body);
    swipeLeft(deck.body);
    swipeLeft(deck.body);
    expect(topTitle(deck.container)).toBe('Charlie garden');
    expect(position(deck.container)).toBe('3 of 3');
    deck.handle.destroy();
  });

  it('a below threshold swipe changes nothing', () => {
    const deck = mountDeck();
    swipe(deck.body, 200, 100, 200 - (SWAP_DECK_SWIPE_THRESHOLD_PX - 1), 100);
    expect(topTitle(deck.container)).toBe('Alpha walk');
    expect(position(deck.container)).toBe('1 of 3');
    deck.handle.destroy();
  });

  it('a mostly vertical swipe changes nothing, so page scrolling is not hijacked', () => {
    const deck = mountDeck();
    // Long and mostly vertical, with enough horizontal drift to clear
    // the threshold on the horizontal axis alone.
    swipe(deck.body, 200, 40, 120, 220);
    expect(topTitle(deck.container)).toBe('Alpha walk');
    expect(position(deck.container)).toBe('1 of 3');
    swipe(deck.body, 200, 40, 200, 220);
    expect(topTitle(deck.container)).toBe('Alpha walk');
    expect(position(deck.container)).toBe('1 of 3');
    deck.handle.destroy();
  });

  it('a cancelled touch flips nothing, even if a touchend follows', () => {
    const deck = mountDeck();
    deck.body.dispatch('touchstart', {
      touches: [{ clientX: 200, clientY: 100 }],
      changedTouches: [{ clientX: 200, clientY: 100 }],
    });
    deck.body.dispatch('touchcancel', { touches: [], changedTouches: [] });
    deck.body.dispatch('touchend', {
      touches: [],
      changedTouches: [{ clientX: 60, clientY: 100 }],
    });
    expect(topTitle(deck.container)).toBe('Alpha walk');
    expect(position(deck.container)).toBe('1 of 3');
    deck.handle.destroy();
  });

  it('placing after a swipe places the swiped to candidate through the same onPlace path', () => {
    const onPlace = vi.fn();
    const deck = mountDeck(onPlace);
    swipeLeft(deck.body);
    clickAction(deck.container, deck.body, 'place');
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace).toHaveBeenCalledWith(deck.candidates[1].id);
    expect(topTitle(deck.container)).toBe('Bravo market');
    expect(position(deck.container)).toBe('1 of 3');
    deck.handle.destroy();
  });

  it('the buttons still flip the deck after swipes, and swipes still flip after button flips', () => {
    const deck = mountDeck();
    swipeLeft(deck.body);
    clickAction(deck.container, deck.body, 'next');
    expect(topTitle(deck.container)).toBe('Charlie garden');
    expect(position(deck.container)).toBe('3 of 3');
    swipeRight(deck.body);
    expect(topTitle(deck.container)).toBe('Bravo market');
    expect(position(deck.container)).toBe('2 of 3');
    deck.handle.destroy();
  });
});


describe('swap deck fit chips', () => {
  function installDom(): void {
    installFakeDocument();
    const g = globalThis as {
      Element?: unknown;
      HTMLButtonElement?: unknown;
      HTMLAnchorElement?: unknown;
    };
    g.Element = FakeElement;
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;
  }

  function chipTexts(container: FakeElement): string[] {
    const chips = findAll(container, 'li').filter((li) =>
      li.className.split(' ').includes('swap-deck__chip'),
    );
    return chips.map((chip) => chip.textContent);
  }

  it('uses available-time wording for a candidate that fits', () => {
    installDom();
    const fitting = bench({ title: 'Short stroll', durationMin: 45 });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: null,
      candidates: [fitting],
      gapMinutes: 120,
      onPlace: () => undefined,
    });
    expect(SWAP_DECK_STRINGS.fitsGap).toBe('Fits the available time');
    expect(chipTexts(container)).toContain('Fits the available time');
    handle.destroy();
  });

  it('uses available-time wording for a candidate longer than the slot', () => {
    installDom();
    const placed = bench({ title: 'Long hike', durationMin: 240 });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed,
      candidates: [placed],
      gapMinutes: 120,
      onPlace: () => undefined,
    });
    expect(SWAP_DECK_STRINGS.tooLong).toBe('Longer than the available time');
    expect(chipTexts(container)).toContain('Longer than the available time');
    handle.destroy();
  });
});

describe('candidateFitLine', () => {
  it('explains the fit from the candidate own stated data', () => {
    const rich = bench({
      title: 'Rainy day museum',
      durationMin: 120,
      conditions: { weather: 'rain', energy: 'low' },
    });
    expect(candidateFitLine(rich, 120)).toBe(
      'Fits this slot: same duration as the slot, fine in rain, low energy friendly.',
    );
  });

  it('uses a stated daypart preference as a fit reason', () => {
    const evening = bench({ title: 'Evening stroll', durationMin: 45, daypart: 'evening' });
    expect(candidateFitLine(evening, 120)).toBe('Fits this slot: prefers the evening.');
  });

  it('falls back to kind and duration when the candidate carries nothing usable', () => {
    const bare = bench({ title: 'Plain idea', durationMin: 45 });
    expect(candidateFitLine(bare, 120)).toBe('Idea · 45 minutes');
    const flexible = bench({ title: 'Open idea', durationMin: null });
    expect(candidateFitLine(flexible, 120)).toBe('Idea · Flexible length');
  });

  it('invents no reason for a bare candidate', () => {
    const bare = bench({ title: 'Plain idea', durationMin: 45, notes: 'Near the river, indoor, quiet.' });
    const line = candidateFitLine(bare, 120);
    expect(line).toBe('Idea · 45 minutes');
    expect(line).not.toContain('river');
    expect(line).not.toContain('indoor');
    expect(line).not.toContain('same duration');
  });
});

describe('candidateFitNote', () => {
  it('keeps only what the chips do not say: a stated daypart preference', () => {
    const evening = bench({ title: 'Evening stroll', durationMin: 45, daypart: 'evening' });
    expect(candidateFitNote(evening)).toBe('Prefers the evening.');
  });

  it('is empty when the candidate carries nothing beyond its chips', () => {
    // Fit, duration, weather, and energy all ride the chips; the
    // card adds no prose restating them (iteration 10).
    const rich = bench({
      title: 'Rainy day museum',
      durationMin: 120,
      conditions: { weather: 'rain', energy: 'low' },
    });
    expect(candidateFitNote(rich)).toBe('');
    const bare = bench({ title: 'Plain idea', durationMin: 45 });
    expect(candidateFitNote(bare)).toBe('');
  });
});

// Count placement and card note rendering: the count belongs to
// the slot heading, and the top card carries a note only for what
// its chips do not say (iteration 10: the old fit line restated
// the chips in prose beneath them).
describe('swap deck heading count and fit line', () => {
  function installDom(): void {
    installFakeDocument();
    const g = globalThis as {
      Element?: unknown;
      HTMLButtonElement?: unknown;
      HTMLAnchorElement?: unknown;
    };
    g.Element = FakeElement;
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;
  }

  function byClass(root: FakeElement, cls: string): FakeElement | undefined {
    if (root.className.split(' ').includes(cls)) return root;
    for (const child of root.children) {
      const found = byClass(child, cls);
      if (found) return found;
    }
    return undefined;
  }

  it('puts the candidate count with the slot heading, not in the card controls', () => {
    installDom();
    const rich = bench({
      title: 'Rainy day museum',
      durationMin: 120,
      conditions: { weather: 'rain', energy: 'low' },
    });
    const bare = bench({ title: 'Plain idea', durationMin: 45 });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: null,
      candidates: [rich, bare],
      gapMinutes: 120,
      onPlace: () => undefined,
    });
    const heading = byClass(container, 'swap-deck__heading');
    expect(heading).toBeDefined();
    expect(heading!.textContent).toContain('Afternoon slot');
    expect(heading!.textContent).toContain('1 of 2');
    const count = byClass(container, 'swap-deck__position');
    expect(count).toBeDefined();
    expect(count!.parent).toBe(heading);
    const controls = byClass(container, 'swap-deck__controls');
    expect(controls).toBeDefined();
    expect(controls!.textContent).not.toContain('of 2');
    // The top card carries no fit note: the rich candidate's fit,
    // duration, weather, and energy all ride its chips, and the
    // card no longer restates them in prose (iteration 10).
    expect(byClass(container, 'swap-deck__fit')).toBeUndefined();
    // Flip to the bare candidate: the heading count follows, and
    // its card likewise carries no note.
    const body = container.children[0].children[1];
    const next = findAll(container, 'button').find((b) => b.dataset.action === 'next');
    body.dispatch('click', { target: next });
    expect(heading!.textContent).toContain('2 of 2');
    expect(byClass(container, 'swap-deck__fit')).toBeUndefined();
    handle.destroy();
  });

  it('shows the daypart note on a card whose candidate states a preference', () => {
    installDom();
    const evening = bench({ title: 'Evening stroll', durationMin: 45, daypart: 'evening' });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: null,
      candidates: [evening],
      gapMinutes: 120,
      onPlace: () => undefined,
    });
    expect(byClass(container, 'swap-deck__fit')?.textContent).toBe('Prefers the evening.');
    handle.destroy();
  });
});

describe('candidateFitLineIsFallback', () => {
  it('returns true for a bare candidate with no fit reasons', () => {
    const bare = bench({ title: 'Plain idea', durationMin: 45 });
    expect(candidateFitLineIsFallback(bare, 120)).toBe(true);
  });

  it('returns true for a flexible-duration candidate with no fit reasons', () => {
    const flexible = bench({ title: 'Open idea', durationMin: null });
    expect(candidateFitLineIsFallback(flexible, 120)).toBe(true);
  });

  it('returns false when the candidate has an exact duration match', () => {
    const exact = bench({ title: 'Exact fit', durationMin: 120 });
    expect(candidateFitLineIsFallback(exact, 120)).toBe(false);
  });

  it('returns false when the candidate has weather conditions', () => {
    const rainy = bench({ title: 'Rainy', durationMin: 60, conditions: { weather: 'rain' } });
    expect(candidateFitLineIsFallback(rainy, 120)).toBe(false);
  });

  it('returns false when the candidate has energy conditions', () => {
    const low = bench({ title: 'Chill', durationMin: 60, conditions: { energy: 'low' } });
    expect(candidateFitLineIsFallback(low, 120)).toBe(false);
  });

  it('returns false when the candidate has a daypart preference', () => {
    const evening = bench({ title: 'Evening stroll', durationMin: 45, daypart: 'evening' });
    expect(candidateFitLineIsFallback(evening, 120)).toBe(false);
  });
});

describe('See all list duration deduplication', () => {
  function installDom(): void {
    installFakeDocument();
    const g = globalThis as {
      Element?: unknown;
      HTMLButtonElement?: unknown;
      HTMLAnchorElement?: unknown;
    };
    g.Element = FakeElement;
    g.HTMLButtonElement = FakeElement;
    g.HTMLAnchorElement = FakeElement;
  }

  function jumpTexts(container: FakeElement): string[] {
    return findAll(container, 'button')
      .filter((b) => b.dataset.action === 'jump')
      .map((b) => b.textContent);
  }

  it('does not duplicate the duration for a bare candidate in the See all list', () => {
    installDom();
    // A bare candidate: no conditions, no daypart, duration != gap.
    // candidateFitLine falls back to "Idea · 2 hours".
    // The row should NOT read "Museum · 2 hours · Idea · 2 hours".
    const museum = bench({ title: 'Museum', durationMin: 120 });
    const container = new FakeElement('div');
    const body = container;
    const handle = mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: null,
      candidates: [museum],
      gapMinutes: 180,
      onPlace: () => undefined,
    });
    // Open the See all list.
    const seeAll = findAll(container, 'button').find((b) => b.dataset.action === 'see-all');
    const deckBody = container.children[0].children[1];
    deckBody.dispatch('click', { target: seeAll });
    const texts = jumpTexts(container);
    expect(texts).toHaveLength(1);
    // The duration "2 hours" should appear exactly once, not twice.
    const durationMatches = texts[0].split('2 hours');
    expect(durationMatches.length - 1).toBe(1);
    // The row should read "Museum · Idea · 2 hours" (no leading duration).
    expect(texts[0]).toBe('Museum · Idea · 2 hours');
    handle.destroy();
  });

  it('keeps the duration prefix for a candidate with fit reasons', () => {
    installDom();
    // A candidate with fit reasons: candidateFitLine produces a reasons
    // line that does NOT carry the duration, so the prefix is needed.
    const rainy = bench({
      title: 'Rainy day museum',
      durationMin: 120,
      conditions: { weather: 'rain', energy: 'low' },
    });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: null,
      candidates: [rainy],
      gapMinutes: 120,
      onPlace: () => undefined,
    });
    const seeAll = findAll(container, 'button').find((b) => b.dataset.action === 'see-all');
    const deckBody = container.children[0].children[1];
    deckBody.dispatch('click', { target: seeAll });
    const texts = jumpTexts(container);
    expect(texts).toHaveLength(1);
    // The row should contain the duration prefix AND the fit line.
    expect(texts[0]).toContain('2 hours');
    expect(texts[0]).toContain('Fits this slot:');
    expect(texts[0]).toBe(
      'Rainy day museum · 2 hours · Fits this slot: same duration as the slot, fine in rain, low energy friendly.',
    );
    handle.destroy();
  });

  it('does not duplicate for a flexible-duration bare candidate', () => {
    installDom();
    const flex = bench({ title: 'Open idea', durationMin: null });
    const container = new FakeElement('div');
    const handle = mount(container as unknown as HTMLElement, {
      slotLabel: 'Afternoon slot',
      placed: null,
      candidates: [flex],
      gapMinutes: 120,
      onPlace: () => undefined,
    });
    const seeAll = findAll(container, 'button').find((b) => b.dataset.action === 'see-all');
    const deckBody = container.children[0].children[1];
    deckBody.dispatch('click', { target: seeAll });
    const texts = jumpTexts(container);
    expect(texts).toHaveLength(1);
    // "Flexible length" should appear exactly once.
    const flexMatches = texts[0].split('Flexible length');
    expect(flexMatches.length - 1).toBe(1);
    expect(texts[0]).toBe('Open idea · Idea · Flexible length');
    handle.destroy();
  });
});
