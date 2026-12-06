import { describe, expect, it } from 'vitest';
import { infoTiles, noteBullets, tilesHtml } from '../src/ui/info-tiles';
import type { Item } from '../src/core/types';

const item = (patch: Partial<Item>): Item => ({
  id: 'i', tripId: 't', dayId: 'd', kind: 'anchor', title: 'Grand Palace', notes: '',
  startMin: 540, endMin: 660, durationMin: null, leaveByBufferMin: null, conditions: null,
  booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0,
  costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '', ...patch,
});
const opts = { directionsUrl: (q: string) => 'https://maps.example/?q=' + encodeURIComponent(q), inWallet: false };

describe('info tiles', () => {
  it('turns address, ticket link and price into tiles and leaves the rest as notes', () => {
    const r = infoTiles(
      item({
        notes: 'Where: Na Phra Lan Rd, Bangkok\nDress code applies. Tickets: https://tickets.example.com/palace\nMap: https://www.google.com/maps/search/?api=1&query=Grand+Palace+Bangkok',
        costAmount: 500, costMaxAmount: 600, costCurrency: 'THB',
      }),
      opts,
    );
    expect(r.tiles.map((t) => t.kind)).toEqual(['address', 'tickets', 'price']);
    expect(r.tiles[0].href).toContain('google.com/maps');
    expect(r.tiles[0].value).toBe('Na Phra Lan Rd, Bangkok');
    expect(r.tiles[1]).toMatchObject({ label: 'Get tickets', value: 'tickets.example.com', done: false });
    expect(r.tiles[2].value).toBe('500 to 600 THB');
    expect(r.rest).toBe('Dress code applies.');
  });
  it('the ticket tile is crossed off once the ticket is in the wallet', () => {
    const r = infoTiles(item({ notes: 'Book: https://shop.example.com/x' }), { ...opts, inWallet: true });
    expect(r.tiles[0]).toMatchObject({ kind: 'tickets', done: true, label: 'Ticket in your wallet' });
    expect(tilesHtml(r.tiles)).toContain('info-tile--done');
  });
  it('no facts means no tiles; photo lines never show', () => {
    const r = infoTiles(item({ notes: 'Quiet morning.\nPhoto: https://commons.wikimedia.org/wiki/File:X.jpg' }), opts);
    expect(r.tiles).toEqual([]);
    expect(r.rest).toBe('Quiet morning.');
  });
  it('splits long prose into short bullets', () => {
    expect(noteBullets('- one\n- two')).toEqual(['one', 'two']);
    expect(noteBullets('Arrive before the crowds build up in the late morning. Dress modestly with covered shoulders and knees.').length).toBe(2);
  });
});

import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import { applyImportPlan } from '../src/parse/apply-plan';
import { parseItineraryJson } from '../src/parse/itinerary-json';
import { ticketUrlIn } from '../src/core/ticket-link';

describe('ticket to-dos on import', () => {
  it('finds ticket links and ignores map links', () => {
    expect(ticketUrlIn('Tickets: https://tix.example.com/a.')).toBe('https://tix.example.com/a');
    expect(ticketUrlIn('Map: https://www.google.com/maps/search/?api=1&query=x')).toBeNull();
    expect(ticketUrlIn('Quiet morning')).toBeNull();
  });
  it('a fixed plan with a ticket link gets a linked to-do; a plain one does not', async () => {
    const r = parseItineraryJson(JSON.stringify({
      title: 'T', startDate: '2027-03-01', endDate: '2027-03-01',
      days: [{ date: '2027-03-01', entries: [
        { type: 'anchor', title: 'Grand Palace', start: '09:00', end: '11:00', notes: 'Buy tickets: https://tix.example.com/palace' },
        { type: 'anchor', title: 'Walk by the river', start: '12:00' },
      ] }],
    }));
    if (!r.ok) throw new Error('parse');
    const repo = new Repo(new MemoryStore());
    const res = await applyImportPlan(repo, r.plan, 'me');
    const checks = await repo.listChecks(res.trip.id);
    expect(checks.map((c) => c.title)).toEqual(['Buy tickets: Grand Palace']);
    expect(checks[0].itemId).not.toBeNull();
    expect(checks[0].deadline).toBe('2027-03-01');
  });
});
