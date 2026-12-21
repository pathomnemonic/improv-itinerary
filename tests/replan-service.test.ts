import { describe, expect, it } from 'vitest';
import { applyReplan, buildReplanRequest, changesFor } from '../src/core/replan-apply';
import { undoReflow } from '../src/core/reflow';
import { ReplanService, buildHandoff, detectReplanAnswer, revalidate, type ReplanTransport } from '../src/services/replan';
import type { Day, Item } from '../src/core/types';

const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-05-15', title: '', note: '' };
let n = 0;
function item(o: Partial<Item>): Item {
  n += 1;
  return {
    id: 'i' + n, tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'Item ' + n, notes: '',
    startMin: null, endMin: null, durationMin: null, leaveByBufferMin: null, conditions: null,
    booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n,
    costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z', ...o,
  };
}

const flight = item({ id: 'fl', kind: 'booking', title: 'Flight LH400', startMin: 900, endMin: 1000 });
const lunch = item({ id: 'lu', title: 'Lunch at the market', startMin: 720, endMin: 780 });
const museum = item({ id: 'mu', kind: 'bench', title: 'Museum', startMin: 800, endMin: 890, durationMin: 90 });
const items = [flight, lunch, museum];
const req = () => buildReplanRequest({ day: DAY, items, nowMin: 600, reason: 'running-late', delayMin: 45 });

const GOOD = { blocks: [{ id: 'fl', startMin: 900, endMin: 1000 }, { id: 'lu', startMin: 765, endMin: 825 }], dropped: ['mu'] };

describe('request and apply', () => {
  it('builds blocks, locking bookings', () => {
    const r = req();
    expect(r.blocks.map((b) => [b.id, b.kind, b.locked])).toEqual([['fl', 'booking', true], ['lu', 'anchor', false], ['mu', 'bench', false]]);
  });
  it('skips dropped, done and untimed items', () => {
    const r = buildReplanRequest({ day: DAY, items: [item({ status: 'dropped', startMin: 1, endMin: 2 }), item({ kind: 'bench' })], nowMin: 0, reason: 'free-form' });
    expect(r.blocks).toEqual([]);
  });
  it('leaves an untimed locked block out of the request (debug pass M8)', () => {
    const stay = item({ id: 'stay', kind: 'booking', title: 'Hotel', durationMin: 60 });
    const r = buildReplanRequest({ day: DAY, items: [stay, lunch], nowMin: 0, reason: 'free-form' });
    expect(r.blocks.map((b) => b.id)).toEqual(['lu']);
  });
  it('changes never include a booking, even when named', () => {
    const c = changesFor(items, { blocks: [{ id: 'fl', startMin: 1, endMin: 2 }], dropped: ['fl'] });
    expect(c).toEqual([]);
  });
  it('applies moves and drops with an undo that restores', () => {
    const a = applyReplan(DAY, items, GOOD, '2027-05-15T10:00:00Z');
    const by = new Map(a.items.map((i) => [i.id, i]));
    expect(by.get('lu')!.startMin).toBe(765);
    expect(by.get('mu')!.status).toBe('dropped');
    expect(by.get('fl')).toBe(flight);
    expect(a.events.map((e) => e.type).sort()).toEqual(['dropped', 'moved']);
    const back = undoReflow(a.items, a.undo);
    expect(back.items.find((i) => i.id === 'lu')!.startMin).toBe(720);
    expect(back.items.find((i) => i.id === 'mu')!.status).toBe('planned');
  });
});

describe('ReplanService', () => {
  const transport = (data: unknown, error: unknown = null): ReplanTransport & { calls: unknown[] } => {
    const t = { calls: [] as unknown[], async invoke(_n: string, o: { body: unknown }) { t.calls.push(o.body); return { data, error }; } };
    return t;
  };
  it('takes a valid cloud proposal', async () => {
    const t = transport({ status: 'ok', route: 'gemini-flash', proposal: GOOD });
    const out = await new ReplanService({ transport: t }).replan(req());
    expect(out).toMatchObject({ kind: 'proposal', source: 'cloud', route: 'gemini-flash' });
  });
  it('rejects a cloud proposal that moves a booking, whatever the server said', async () => {
    const bad = { blocks: [{ id: 'fl', startMin: 950, endMin: 1050 }, { id: 'lu', startMin: 765, endMin: 825 }], dropped: ['mu'] };
    expect(revalidate(req(), bad)).toBe(false);
    const out = await new ReplanService({ transport: transport({ status: 'ok', route: 'x', proposal: bad }) }).replan(req());
    expect(out.kind).toBe('waiting');
  });
  it('queued reply gives quick taps and a handoff, never an error', async () => {
    const out = await new ReplanService({ transport: transport({ status: 'queued', queueId: 'q1' }) }).replan(req());
    expect(out).toMatchObject({ kind: 'waiting', queueId: 'q1' });
    if (out.kind === 'waiting') {
      expect(out.quickTaps).toContain('keep-bookings-only');
      expect(out.handoff.prompt).not.toMatch(/LH400|"i\d|fl"/);
    }
  });
  it('a transport that throws still ends in a usable result', async () => {
    const t: ReplanTransport = { invoke: async () => { throw new Error('net'); } };
    const out = await new ReplanService({ transport: t }).replan(req());
    expect(['waiting', 'handoff']).toContain(out.kind);
  });
  it('offline with no transport goes straight to the handoff', async () => {
    const out = await new ReplanService({ transport: null, isOnline: () => false }).replan(req());
    expect(out.kind).toBe('handoff');
  });
  it('uses the on device model through the same repair loop', async () => {
    const answers = ['not json', JSON.stringify({ blocks: [{ ref: 'b1', startMin: 900, endMin: 1000 }, { ref: 'b2', startMin: 765, endMin: 825 }], dropped: ['b3'] })];
    let i = 0;
    const out = await new ReplanService({ transport: null, onDevice: { available: async () => true, generate: async () => answers[Math.min(i++, 1)] } }).replan(req());
    expect(out).toMatchObject({ kind: 'proposal', source: 'on-device' });
    if (out.kind === 'proposal') expect(out.proposal.dropped).toEqual(['mu']);
  });
  it('an unavailable on device model is skipped', async () => {
    const out = await new ReplanService({ transport: null, onDevice: { available: async () => false, generate: async () => '' } }).replan(req());
    expect(out.kind).toBe('handoff');
  });
  it('poll resends the request and returns a proposal', async () => {
    const t = transport({ status: 'ok', route: 'groq-gpt-oss', proposal: GOOD });
    const out = await new ReplanService({ transport: t }).poll('q1', req());
    expect(out).toMatchObject({ kind: 'proposal' });
    expect(t.calls[0]).toMatchObject({ action: 'poll', queueId: 'q1' });
  });
});

describe('handoff and clipboard return', () => {
  it('the handoff prompt is the stripped one and ships only verified prefill links', () => {
    const h = buildHandoff(req());
    expect(h.prompt).toMatch(/replan one day/);
    expect(h.links.map((l) => l.provider)).toEqual(['ChatGPT', 'Claude']);
    expect(h.links[0].url).toBe('https://chatgpt.com/?q=' + encodeURIComponent(h.prompt));
    expect(h.links[1].url).toBe('https://claude.ai/new?q=' + encodeURIComponent(h.prompt));
    expect(h.links.some((l) => /gemini/i.test(l.provider + l.url))).toBe(false);
  });
  it('a valid pasted answer maps back to item ids; an invalid one is ignored', () => {
    const answer = '```json\n' + JSON.stringify({ blocks: [{ ref: 'b1', startMin: 900, endMin: 1000 }, { ref: 'b2', startMin: 765, endMin: 825 }], dropped: ['b3'] }) + '\n```';
    expect(detectReplanAnswer(answer, req())).toEqual(GOOD);
    expect(detectReplanAnswer('Here is your plan: lunch at noon', req())).toBeNull();
    expect(detectReplanAnswer(JSON.stringify({ blocks: [{ ref: 'b1', startMin: 1, endMin: 2 }], dropped: [] }), req())).toBeNull();
  });
});

describe('the setting governs the cloud route', () => {
  it('never calls the transport when the setting turns the cloud off', async () => {
    let called = 0;
    const t: ReplanTransport = { invoke: async () => { called++; return { data: null, error: null }; } };
    const out = await new ReplanService({ transport: t, isOnline: () => false }).replan(req());
    expect(called).toBe(0);
    expect(out.kind).toBe('handoff');
  });
});
