import { describe, expect, it } from 'vitest';
import type { Item } from '../src/core/types';
import { balanceUrlClosers, linkifySegments, mount } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Notes and links in the expansion: the item's complete notes render
// with nothing cut, and a URL inside note text becomes a tappable
// anchor that opens externally, while markup in a note stays inert
// text. The splitting helper is pure, so it is pinned directly; the
// rendered tree is pinned through the fake DOM mount.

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

function mountItem(item: Item): FakeElement {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
  const container = new FakeElement('div');
  mount(container as unknown as HTMLElement, { item });
  return container;
}

function noteLinks(root: FakeElement): FakeElement[] {
  return findAll(root, 'a').filter((a) => a.className === 'expansion__note-link');
}

describe('balanceUrlClosers', () => {
  it('keeps balanced parentheses inside a URL', () => {
    expect(balanceUrlClosers('https://example.test/room/team(alpha)')).toBe(
      'https://example.test/room/team(alpha)',
    );
  });

  it('strips an unmatched trailing paren (the surrounding prose case)', () => {
    expect(balanceUrlClosers('https://example.test/page)')).toBe(
      'https://example.test/page',
    );
  });

  it('keeps nested balanced parentheses', () => {
    expect(balanceUrlClosers('https://en.wikipedia.org/wiki/Foo_(bar_(baz))')).toBe(
      'https://en.wikipedia.org/wiki/Foo_(bar_(baz))',
    );
  });

  it('strips only the excess trailing parens', () => {
    // URL has one ( but two ) at the end: the second ) is unmatched
    expect(balanceUrlClosers('https://example.test/f(x))')).toBe(
      'https://example.test/f(x)',
    );
  });

  it('keeps balanced brackets inside a URL', () => {
    expect(balanceUrlClosers('https://example.test/api?q=[test]')).toBe(
      'https://example.test/api?q=[test]',
    );
  });

  it('strips an unmatched trailing bracket', () => {
    expect(balanceUrlClosers('https://example.test/page]')).toBe(
      'https://example.test/page',
    );
  });

  it('strips trailing sentence punctuation after balancing', () => {
    expect(balanceUrlClosers('https://example.test/tour.')).toBe(
      'https://example.test/tour',
    );
  });

  it('strips trailing punctuation after balanced parens', () => {
    expect(balanceUrlClosers('https://example.test/f(x).')).toBe(
      'https://example.test/f(x)',
    );
  });

  it('handles a URL with no trailing closers or punctuation', () => {
    expect(balanceUrlClosers('https://example.test/path')).toBe(
      'https://example.test/path',
    );
  });
});

describe('linkifySegments', () => {
  it('splits text around an https URL', () => {
    expect(linkifySegments('Book at https://example.test/tour for the group')).toEqual([
      { kind: 'text', text: 'Book at ' },
      { kind: 'link', url: 'https://example.test/tour' },
      { kind: 'text', text: ' for the group' },
    ]);
  });

  it('keeps trailing sentence punctuation out of the link', () => {
    expect(linkifySegments('See https://example.test/tour. Meet outside.')).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'link', url: 'https://example.test/tour' },
      { kind: 'text', text: '. Meet outside.' },
    ]);
  });

  it('linkifies http as well as https, and every URL in the text', () => {
    const segments = linkifySegments('One http://example.test/a and two https://example.test/b');
    expect(segments.filter((s) => s.kind === 'link')).toEqual([
      { kind: 'link', url: 'http://example.test/a' },
      { kind: 'link', url: 'https://example.test/b' },
    ]);
  });

  it('leaves non http text alone: bare domains, emails, other schemes', () => {
    const text = 'Visit example.test or mail host@example.test or try javascript:alert(1) today';
    expect(linkifySegments(text)).toEqual([{ kind: 'text', text }]);
  });

  it('returns plain text untouched when there is no URL', () => {
    expect(linkifySegments('No links here.')).toEqual([{ kind: 'text', text: 'No links here.' }]);
    expect(linkifySegments('')).toEqual([]);
  });

  it('keeps balanced parentheses inside a URL', () => {
    expect(
      linkifySegments('Join: https://example.test/room/team(alpha) now'),
    ).toEqual([
      { kind: 'text', text: 'Join: ' },
      { kind: 'link', url: 'https://example.test/room/team(alpha)' },
      { kind: 'text', text: ' now' },
    ]);
  });

  it('strips only unmatched trailing parens from a URL in prose', () => {
    // The URL has no internal ( so the ) is unmatched prose
    expect(
      linkifySegments('(see https://example.test/page)'),
    ).toEqual([
      { kind: 'text', text: '(see ' },
      { kind: 'link', url: 'https://example.test/page' },
      { kind: 'text', text: ')' },
    ]);
  });

  it('keeps balanced brackets inside a URL', () => {
    expect(
      linkifySegments('API: https://example.test/api?q=[test] done'),
    ).toEqual([
      { kind: 'text', text: 'API: ' },
      { kind: 'link', url: 'https://example.test/api?q=[test]' },
      { kind: 'text', text: ' done' },
    ]);
  });

  it('keeps nested balanced parentheses in a Wikipedia style URL', () => {
    expect(
      linkifySegments('See https://en.wikipedia.org/wiki/Foo_(bar_(baz)) for details'),
    ).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'link', url: 'https://en.wikipedia.org/wiki/Foo_(bar_(baz))' },
      { kind: 'text', text: ' for details' },
    ]);
  });
});

describe('expansion notes rendering', () => {
  it('renders a long note in full in the Notes row', () => {
    const longNote =
      'The guide meets the group by the side gate and checks names against the booking list. ' +
      'Bring the printed voucher and a photo ID for every traveler, including the children. ' +
      'If the train runs late, call the local office and they will hold the start for thirty minutes. ' +
      'Lunch is not included, but the guide stops at a bakery the group used last season and liked. ' +
      'The walk ends at the overlook above the river, about fifteen minutes from the hotel on foot.';
    const container = mountItem(makeItem({ notes: longNote, gloss: 'A guided walk.' }));
    const dds = findAll(container, 'dd');
    expect(dds.map((d) => d.textContent)).toContain(longNote);
  });

  it('shows the whole note across the gloss and the Notes row when the gloss comes from the notes', () => {
    const notes = 'First sentence here. Second sentence follows. Third sentence ends it.';
    const container = mountItem(makeItem({ notes }));
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss?.textContent).toBe('First sentence here.');
    const dds = findAll(container, 'dd');
    expect(dds.map((d) => d.textContent)).toContain('Second sentence follows. Third sentence ends it.');
  });

  it('renders an https URL in the notes as a tappable external link', () => {
    const notes = 'Book at https://example.test/tour for the group rate.';
    const container = mountItem(makeItem({ notes, gloss: 'A guided walk.' }));
    const links = noteLinks(container);
    expect(links).toHaveLength(1);
    const anchor = links[0] as unknown as { href: string; target: string; rel: string };
    expect(anchor.href).toBe('https://example.test/tour');
    expect(anchor.target).toBe('_blank');
    expect(anchor.rel).toContain('noopener');
    expect(links[0].textContent).toBe('example.test');
    const dds = findAll(container, 'dd');
    expect(dds.map((d) => d.textContent)).toContain('Book at example.test for the group rate.');
  });

  it('linkifies a URL in the gloss paragraph too', () => {
    const notes = 'Details at https://example.test/info. More text follows here.';
    const container = mountItem(makeItem({ notes }));
    const gloss = findAll(container, 'p').find((p) => p.className === 'expansion__gloss');
    expect(gloss).toBeDefined();
    const links = noteLinks(gloss as FakeElement);
    expect(links).toHaveLength(1);
    expect((links[0] as unknown as { href: string }).href).toBe('https://example.test/info');
    expect(gloss?.textContent).toBe('Details at example.test.');
  });

  it('renders markup in a note as inert text, never as elements', () => {
    const notes = 'Look <b>here</b> and <script>alert(1)</script> before you go.';
    const container = mountItem(makeItem({ notes, gloss: 'A guided walk.' }));
    expect(findAll(container, 'b')).toHaveLength(0);
    expect(findAll(container, 'script')).toHaveLength(0);
    const dds = findAll(container, 'dd');
    expect(dds.map((d) => d.textContent)).toContain(notes);
  });

  it('renders a URL with balanced parentheses as a single tappable link', () => {
    const notes = 'Join: https://example.test/room/team(alpha) for the meeting.';
    const container = mountItem(makeItem({ notes, gloss: 'A guided walk.' }));
    const links = noteLinks(container);
    expect(links).toHaveLength(1);
    expect((links[0] as unknown as { href: string }).href).toBe(
      'https://example.test/room/team(alpha)',
    );
  });
});
