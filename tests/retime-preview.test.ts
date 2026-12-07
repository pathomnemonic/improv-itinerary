import { describe, expect, it } from 'vitest';
import { retimePreview, snapMinutes } from '../src/core/retime-preview';
import type { Item } from '../src/core/types';

let n = 0;
function it_(p: Partial<Item>): Item {
  n++;
  return { id: 'i' + n, tripId: 't', dayId: 'd', kind: 'anchor', title: 'T' + n, notes: '', startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n, costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', ...p } as Item;
}

describe('retime preview', () => {
  const a = it_({ id: 'a', title: 'Market', startMin: 540, endMin: 600 });
  const b = it_({ id: 'b', title: 'Museum', startMin: 660, endMin: 720 });
  const c = it_({ id: 'c', title: 'Dinner', startMin: 1140, endMin: 1200, kind: 'booking' });
  const mover = it_({ id: 'm', title: 'Walk', startMin: 780, endMin: 840 });
  const all = [a, b, c, mover];

  it('snaps to five minutes', () => {
    expect(snapMinutes(782)).toBe(780);
    expect(snapMinutes(783)).toBe(785);
  });
  it('keeps the duration and names both neighbours', () => {
    const r = retimePreview(all, 'm', 800)!;
    expect(r.startMin).toBe(800);
    expect(r.endMin).toBe(860);
    expect(r.before?.title).toBe('Museum');
    expect(r.after?.title).toBe('Dinner');
    expect(r.ok).toBe(true);
  });
  it('says so when it is too tight', () => {
    const r = retimePreview(all, 'm', 725)!;
    expect(r.before?.tooTight).toBe(true);
    expect(r.words).toContain('only 5 min');
  });
  it('refuses a landing on a booking, naming it', () => {
    const r = retimePreview(all, 'm', 1150)!;
    expect(r.ok).toBe(false);
    expect(r.words).toContain('Dinner');
  });
  it('never previews moving a booking', () => {
    expect(retimePreview(all, 'c', 1000)).toBeNull();
  });
  it('refuses a move outside the day', () => {
    expect(retimePreview(all, 'm', 1410)!.ok).toBe(false);
  });
});
