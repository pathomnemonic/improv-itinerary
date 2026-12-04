import { describe, expect, it } from 'vitest';
import type { Day, Item } from '../src/core/types';
import {
  buildWallet,
  docPositionLabel,
  isUpcoming,
  isWalletDocument,
  passForItem,
  passMedia,
  passWhenLabel,
  walletItemIds,
  walletNowFrom,
  type WalletDocument,
} from '../src/core/wallet';

// The wallet core: which bookings qualify, their order, and their wording.
// All data is fictional.

const day = (id: string, date: string): Day => ({
  id,
  tripId: 't1',
  date,
  title: '',
  note: '',
});

const DAYS = [day('d1', '2027-05-14'), day('d2', '2027-05-15'), day('d3', '2027-05-17')];

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 't1',
    dayId: 'd1',
    kind: 'booking',
    title: 'Sample booking',
    notes: '',
    startMin: 600,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'flight',
      provider: 'Sample Air',
      reference: 'ZZ9ABC',
      address: '',
      cutoffs: [],
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'u',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...over,
  };
}

function doc(id: string, itemId: string | null, over: Partial<WalletDocument> = {}): WalletDocument {
  return {
    id,
    name: 'Boarding pass.png',
    mimeType: 'image/png',
    itemId,
    linkedItemId: itemId,
    createdAtISO: '2027-01-02T00:00:00Z',
    ...over,
  };
}

const NOW = { date: '2027-05-14', minutes: 480 }; // Fri 08:00

describe('isUpcoming', () => {
  const d1 = DAYS[0];
  it('keeps a booking that starts later today', () => {
    expect(isUpcoming(item({ id: 'a', startMin: 600 }), d1, NOW)).toBe(true);
  });
  it('keeps a booking within the grace window after its start', () => {
    expect(isUpcoming(item({ id: 'a', startMin: 400 }), d1, NOW)).toBe(true);
  });
  it('drops a booking whose grace has passed', () => {
    expect(isUpcoming(item({ id: 'a', startMin: 300 }), d1, NOW)).toBe(false);
  });
  it('uses the end time when there is one', () => {
    expect(isUpcoming(item({ id: 'a', startMin: 300, endMin: 500 }), d1, NOW)).toBe(true);
  });
  it('keeps an untimed booking all of its day', () => {
    expect(isUpcoming(item({ id: 'a', startMin: null }), d1, { ...NOW, minutes: 1300 })).toBe(true);
  });
  it('drops yesterday, keeps tomorrow', () => {
    expect(isUpcoming(item({ id: 'a' }), DAYS[0], { date: '2027-05-15', minutes: 0 })).toBe(false);
    expect(isUpcoming(item({ id: 'a' }), DAYS[1], NOW)).toBe(true);
  });
  it('drops done and dropped bookings', () => {
    expect(isUpcoming(item({ id: 'a', status: 'done' }), d1, NOW)).toBe(false);
    expect(isUpcoming(item({ id: 'a', status: 'dropped' }), d1, NOW)).toBe(false);
  });
});

describe('buildWallet', () => {
  it('lists bookings that have ticket documents, soonest first', () => {
    const items = [
      item({ id: 'late', dayId: 'd2', startMin: 600, title: 'Late' }),
      item({ id: 'early', dayId: 'd1', startMin: 900, title: 'Early' }),
      item({ id: 'mid', dayId: 'd1', startMin: 1000, title: 'Mid' }),
    ];
    const docs = [doc('x1', 'late'), doc('x2', 'mid'), doc('x3', 'early')];
    const passes = buildWallet(docs, items, DAYS, NOW);
    expect(passes.map((p) => p.item.id)).toEqual(['early', 'mid', 'late']);
  });

  it('excludes bookings with no document, past bookings, and non bookings', () => {
    const items = [
      item({ id: 'has' }),
      item({ id: 'nodoc' }),
      item({ id: 'past', startMin: 100 }),
      item({ id: 'anchor', kind: 'anchor', booking: null }),
    ];
    const docs = [doc('x1', 'has'), doc('x2', 'past'), doc('x3', 'anchor')];
    expect(buildWallet(docs, items, DAYS, NOW).map((p) => p.item.id)).toEqual(['has']);
  });

  it('ignores passport, insurance and receipt documents', () => {
    const items = [item({ id: 'a' })];
    const docs = [doc('p', 'a', { name: 'Passport scan.jpg' }), doc('r', 'a', { name: 'Receipt.pdf' })];
    expect(buildWallet(docs, items, DAYS, NOW)).toEqual([]);
    expect(isWalletDocument(doc('i', 'a', { name: 'Insurance policy.pdf' }))).toBe(false);
  });

  it('groups several documents on one booking into one pass, oldest first', () => {
    const items = [item({ id: 'a' })];
    const docs = [
      doc('new', 'a', { createdAtISO: '2027-02-01T00:00:00Z' }),
      doc('old', 'a', { createdAtISO: '2027-01-01T00:00:00Z' }),
    ];
    const [pass] = buildWallet(docs, items, DAYS, NOW);
    expect(pass.docs.map((d) => d.id)).toEqual(['old', 'new']);
  });

  it('falls back to itemId when linkedItemId is absent', () => {
    const items = [item({ id: 'a' })];
    const legacy: WalletDocument = {
      id: 'x',
      name: 'Ticket.png',
      mimeType: 'image/png',
      itemId: 'a',
      createdAtISO: '2027-01-01T00:00:00Z',
    };
    expect(buildWallet([legacy], items, DAYS, NOW)).toHaveLength(1);
  });

  it('carries type, title, time and reference; reference is null when blank', () => {
    const items = [
      item({ id: 'f', startMin: 645, title: 'Flight to Porto' }),
      item({
        id: 'h',
        dayId: 'd2',
        startMin: null,
        title: 'Harbour hotel',
        booking: { subtype: 'hotel', provider: 'P', reference: '  ', address: '', cutoffs: [] },
      }),
    ];
    const passes = buildWallet([doc('a', 'f'), doc('b', 'h')], items, DAYS, NOW);
    expect(passes[0]).toMatchObject({
      kindLabel: 'Flight',
      title: 'Flight to Porto',
      whenLabel: 'Today, 10:45 AM',
      reference: 'ZZ9ABC',
    });
    expect(passes[1]).toMatchObject({ kindLabel: 'Stay', whenLabel: 'Tomorrow', reference: null });
  });

  it('breaks ties by sortOrder then id so the order is stable', () => {
    const items = [
      item({ id: 'b', sortOrder: 2 }),
      item({ id: 'a', sortOrder: 2 }),
      item({ id: 'c', sortOrder: 1 }),
    ];
    const docs = items.map((i) => doc('d-' + i.id, i.id));
    expect(buildWallet(docs, items, DAYS, NOW).map((p) => p.item.id)).toEqual(['c', 'a', 'b']);
  });

  it('walletItemIds and passForItem agree with the stack', () => {
    const items = [item({ id: 'a' }), item({ id: 'b' })];
    const docs = [doc('x', 'a')];
    expect([...walletItemIds(docs, items, DAYS, NOW)]).toEqual(['a']);
    const passes = buildWallet(docs, items, DAYS, NOW);
    expect(passForItem(passes, 'a')?.item.id).toBe('a');
    expect(passForItem(passes, 'b')).toBeNull();
  });
});

describe('formatting helpers', () => {
  it('words the day: today, tomorrow, then a dated label', () => {
    const it = item({ id: 'a', startMin: 1085 });
    expect(passWhenLabel(it, DAYS[0], NOW)).toBe('Today, 6:05 PM');
    expect(passWhenLabel(it, DAYS[1], NOW)).toBe('Tomorrow, 6:05 PM');
    expect(passWhenLabel(it, DAYS[2], NOW)).toBe('Mon, May 17, 6:05 PM');
  });

  it('sorts media: images and pdfs are shown, svg and the rest are not', () => {
    expect(passMedia('image/png')).toBe('image');
    expect(passMedia('IMAGE/JPEG')).toBe('image');
    expect(passMedia('image/svg+xml')).toBe('other');
    expect(passMedia('application/pdf')).toBe('pdf');
    expect(passMedia('application/vnd.apple.pkpass')).toBe('other');
  });

  it('labels the document position and reads the local clock', () => {
    expect(docPositionLabel(0, 2)).toBe('Ticket 1 of 2');
    expect(walletNowFrom(new Date(2027, 4, 5, 7, 9))).toEqual({ date: '2027-05-05', minutes: 429 });
  });
});

describe('privacy boundary', () => {
  it('no share or export module imports the wallet', async () => {
    const { readFileSync } = await import('node:fs');
    for (const file of ['share.ts', 'editions.ts', 'edition-links.ts', 'google-doc.ts', 'infographic.ts']) {
      const text = readFileSync(new URL('../src/core/' + file, import.meta.url), 'utf8');
      expect(text, file).not.toMatch(/from '\.\/wallet'|wallet-deck/);
    }
  });
});
