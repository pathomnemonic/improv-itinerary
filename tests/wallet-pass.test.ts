import { describe, it, expect } from 'vitest';
import { walletPassFields, type WalletPassFields } from '../src/core/wallet-pass';
import type { WalletPass } from '../src/core/wallet';
import type { Day, Item } from '../src/core/types';

// ---------------------------------------------------------------------------
// G5: wallet-pass.ts mapping pins exactly three fields and no others.
// ---------------------------------------------------------------------------

function fakeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    dayId: 'day-1',
    tripId: 'trip-1',
    title: 'Flight to Kyoto',
    kind: 'booking',
    status: 'planned',
    sortOrder: 1,
    startMin: 640,
    endMin: 760,
    branchId: null,
    booking: {
      subtype: 'flight',
      reference: 'ABC123',
    },
    ...overrides,
  } as Item;
}

function fakeDay(): Day {
  return {
    id: 'day-1',
    tripId: 'trip-1',
    date: '2026-07-15',
  } as Day;
}

function fakeWalletPass(overrides: Partial<WalletPass> = {}): WalletPass {
  return {
    item: fakeItem(),
    day: fakeDay(),
    docs: [],
    kindLabel: 'Flight',
    title: 'Flight to Kyoto',
    whenLabel: 'Today, 10:40 AM',
    reference: 'ABC123',
    sortKey: '2026-07-15T00640',
    ...overrides,
  };
}

describe('G5: walletPassFields', () => {
  it('returns exactly three fields: title, when, code', () => {
    const result = walletPassFields(fakeWalletPass());
    expect(result).toEqual({
      title: 'Flight to Kyoto',
      when: 'Today, 10:40 AM',
      code: 'ABC123',
    });
  });

  it('returns exactly three keys and no others', () => {
    const result = walletPassFields(fakeWalletPass());
    const keys = Object.keys(result);
    expect(keys).toHaveLength(3);
    expect(keys.sort()).toEqual(['code', 'title', 'when']);
  });

  it('code is null when the booking has no reference', () => {
    const result = walletPassFields(fakeWalletPass({ reference: null }));
    expect(result.code).toBeNull();
  });

  it('does not leak item, day, docs, kindLabel, sortKey, or any other field', () => {
    const result = walletPassFields(fakeWalletPass()) as unknown as Record<string, unknown>;
    expect(result['item']).toBeUndefined();
    expect(result['day']).toBeUndefined();
    expect(result['docs']).toBeUndefined();
    expect(result['kindLabel']).toBeUndefined();
    expect(result['sortKey']).toBeUndefined();
    expect(result['reference']).toBeUndefined(); // mapped as 'code'
  });
});
