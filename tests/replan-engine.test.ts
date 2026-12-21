import { describe, it, expect } from 'vitest';
import {
  MemoryBudget,
  RateLimitedError,
  ReplanQueue,
  drainQueue,
  parseProposal,
  quickTapsFor,
  runReplan,
  scrubLabel,
  stripPayload,
  validateProposal,
  type ReplanRequest,
  type ReplanRoute,
  type RunDeps,
} from '../src/core/replan-engine';

const REQ: ReplanRequest = {
  reason: 'running-late',
  nowMin: 600,
  delayMin: 45,
  blocks: [
    { id: 'real-id-1', kind: 'booking', title: 'Flight LH400 ref ABC123XY for Sam Example', startMin: 900, endMin: 1000, durationMin: null },
    { id: 'real-id-2', kind: 'anchor', title: 'Lunch with Alex at the market', startMin: 720, endMin: 780, durationMin: null, place: 'Old Market' },
    { id: 'real-id-3', kind: 'bench', title: 'Museum visit', startMin: null, endMin: null, durationMin: 90 },
  ],
};

const GOOD = JSON.stringify({
  blocks: [
    { ref: 'b1', startMin: 900, endMin: 1000 },
    { ref: 'b2', startMin: 765, endMin: 825 },
    { ref: 'b3', startMin: 1000, endMin: 1090 },
  ],
  dropped: [],
});
// b3 overlaps b1 (locked 900..1000)
const OVERLAP = JSON.stringify({
  blocks: [
    { ref: 'b1', startMin: 900, endMin: 1000 },
    { ref: 'b2', startMin: 765, endMin: 825 },
    { ref: 'b3', startMin: 850, endMin: 940 },
  ],
  dropped: [],
});

function route(id: string, replies: (string | Error)[], tokens = 1000): ReplanRoute & { calls: number; prompts: string[] } {
  const r = {
    id,
    tokensPerCall: tokens,
    calls: 0,
    prompts: [] as string[],
    async call(prompt: string) {
      r.prompts.push(prompt);
      const next = replies[Math.min(r.calls, replies.length - 1)];
      r.calls++;
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return r;
}

function deps(routes: ReplanRoute[], extra: Partial<RunDeps> = {}): RunDeps & { slept: number[] } {
  const slept: number[] = [];
  return {
    routes,
    budget: new MemoryBudget(),
    queue: new ReplanQueue(),
    sleep: async (ms) => void slept.push(ms),
    nowMs: () => 1_000,
    slept,
    ...extra,
  };
}

describe('privacy strip', () => {
  it('removes names, references, emails, phones and links', () => {
    expect(scrubLabel('Dinner with Sam Example, sam@example.com +1 555 123 4567 ABC123XY https://x.test/y')).toBe('Dinner with someone,');
  });
  it('sends nothing identifying from a request', () => {
    const { payload, refToId } = stripPayload(REQ);
    const wire = JSON.stringify(payload);
    for (const secret of ['Sam', 'Example', 'ABC123XY', 'LH400', 'Alex', 'real-id']) expect(wire).not.toContain(secret);
    expect(payload.blocks.map((b) => b.ref)).toEqual(['b1', 'b2', 'b3']);
    expect(refToId.get('b2')).toBe('real-id-2');
    expect(payload.blocks[0].locked).toBe(true);
    expect(payload.blocks[1].place).toBe('Old Market');
  });
});

describe('proposal parsing and rules', () => {
  const { payload } = stripPayload(REQ);
  it('reads fenced JSON and rejects junk', () => {
    expect(parseProposal('```json\n' + GOOD + '\n```')?.blocks).toHaveLength(3);
    expect(parseProposal('no json here')).toBeNull();
    expect(parseProposal('{"blocks":[{"ref":"b1"}]}')).toBeNull();
  });
  it('accepts a good proposal', () => {
    expect(validateProposal(payload, parseProposal(GOOD)!)).toEqual([]);
  });
  it('rejects overlap, moved bookings, dropped bookings, unknown refs and short blocks', () => {
    expect(validateProposal(payload, parseProposal(OVERLAP)!).join()).toMatch(/overlaps/);
    const moved = { blocks: [{ ref: 'b1', startMin: 950, endMin: 1050 }, { ref: 'b2', startMin: 765, endMin: 825 }, { ref: 'b3', startMin: 1100, endMin: 1190 }], dropped: [] };
    expect(validateProposal(payload, moved).join()).toMatch(/b1 is locked and moved/);
    const dropBooking = { blocks: [{ ref: 'b2', startMin: 765, endMin: 825 }, { ref: 'b3', startMin: 1000, endMin: 1090 }], dropped: ['b1'] };
    expect(validateProposal(payload, dropBooking).join()).toMatch(/b1 is locked and was dropped/);
    expect(validateProposal(payload, { blocks: [{ ref: 'zz', startMin: 1, endMin: 2 }], dropped: [] }).join()).toMatch(/unknown block zz/);
    const short = { blocks: [{ ref: 'b1', startMin: 900, endMin: 1000 }, { ref: 'b2', startMin: 765, endMin: 825 }, { ref: 'b3', startMin: 830, endMin: 850 }], dropped: [] };
    expect(validateProposal(payload, short).join()).toMatch(/b3 lost duration/);
  });
  it('rejects a kept block stretched past its span (debug pass M9)', () => {
    const stretched = { blocks: [{ ref: 'b1', startMin: 900, endMin: 1000 }, { ref: 'b2', startMin: 765, endMin: 825 }, { ref: 'b3', startMin: 1000, endMin: 1300 }], dropped: [] };
    expect(validateProposal(payload, stretched).join()).toMatch(/b3 was stretched/);
  });
  it('lets a non locked block be dropped and rejects a start before now', () => {
    const ok = { blocks: [{ ref: 'b1', startMin: 900, endMin: 1000 }, { ref: 'b2', startMin: 765, endMin: 825 }], dropped: ['b3'] };
    expect(validateProposal(payload, ok)).toEqual([]);
    const early = { blocks: [{ ref: 'b1', startMin: 900, endMin: 1000 }, { ref: 'b2', startMin: 765, endMin: 825 }, { ref: 'b3', startMin: 500, endMin: 590 }], dropped: [] };
    expect(validateProposal(payload, early).join()).toMatch(/starts before now/);
  });
});

describe('runReplan', () => {
  it('returns a proposal that passes on the first route', async () => {
    const a = route('flash', [GOOD]);
    const out = await runReplan(REQ, deps([a]));
    expect(out.status).toBe('ok');
    if (out.status === 'ok') expect(out.route).toBe('flash');
  });
  it('repairs: feeds violations back and accepts the fixed answer', async () => {
    const a = route('flash', [OVERLAP, GOOD]);
    const out = await runReplan(REQ, deps([a]));
    expect(out.status).toBe('ok');
    expect(a.calls).toBe(2);
    expect(a.prompts[1]).toMatch(/broke these rules/);
    expect(a.prompts[1]).toMatch(/overlaps/);
  });
  it('retries a parse failure once as a repair', async () => {
    const a = route('flash', ['sorry, thinking too long', GOOD]);
    const out = await runReplan(REQ, deps([a]));
    expect(out.status).toBe('ok');
    expect(a.prompts[1]).toMatch(/not the JSON/);
  });
  it('backs off on 429 then succeeds on the same route', async () => {
    const a = route('flash', [new RateLimitedError(), new RateLimitedError(), GOOD]);
    const d = deps([a]);
    const out = await runReplan(REQ, d);
    expect(out.status).toBe('ok');
    expect(d.slept).toEqual([500, 1000]);
  });
  it('falls to the next route after repeated 429s and after repair rounds run out', async () => {
    const a = route('flash', [new RateLimitedError(), new RateLimitedError(), new RateLimitedError()]);
    const b = route('lite', [OVERLAP, OVERLAP, OVERLAP, OVERLAP]);
    const c = route('groq', [GOOD]);
    const out = await runReplan(REQ, deps([a, b, c]));
    expect(out.status).toBe('ok');
    if (out.status === 'ok') expect(out.route).toBe('groq');
  });
  it('skips a route whose daily budget is spent', async () => {
    const a = route('flash', [GOOD], 1000);
    const b = route('lite', [GOOD], 500);
    const d = deps([a, b], { limits: { dailyTokens: { flash: 1500 } } });
    d.budget.add('flash', 1000);
    const out = await runReplan(REQ, d);
    expect(a.calls).toBe(0);
    expect(out.status === 'ok' && out.route).toBe('lite');
  });
  it('honors the per run call cap', async () => {
    const a = route('flash', [OVERLAP]);
    const b = route('lite', [OVERLAP]);
    const d = deps([a, b], { limits: { maxCallsPerRun: 3 } });
    const out = await runReplan(REQ, d);
    expect(a.calls + b.calls).toBe(3);
    expect(out.status).toBe('queued');
  });
  it('queues, never errors, when every route is exhausted, with quick taps', async () => {
    const a = route('flash', [new RateLimitedError()]);
    const d = deps([a]);
    const out = await runReplan(REQ, d);
    expect(out.status).toBe('queued');
    if (out.status === 'queued') {
      expect(out.quickTaps).toEqual(['shift-later', 'drop-optional', 'keep-bookings-only']);
      expect(out.next).toEqual(['on-device', 'ask-my-ai', 'handoff']);
    }
    expect(d.queue.pending()).toHaveLength(1);
  });
  it('queues when a route throws a plain error and when there are no routes', async () => {
    const out = await runReplan(REQ, deps([route('x', [new Error('boom')])]));
    expect(out.status).toBe('queued');
    expect((await runReplan(REQ, deps([]))).status).toBe('queued');
  });
  it('drain retries queued requests and removes only successes', async () => {
    const flaky = route('flash', [new RateLimitedError(), GOOD]);
    const d = deps([flaky], { limits: { maxBackoffRetries: 0 } });
    expect((await runReplan(REQ, d)).status).toBe('queued');
    expect(d.queue.pending()).toHaveLength(1);
    const first = await drainQueue(d);
    expect(first[0].status).toBe('ok');
    expect(d.queue.pending()).toHaveLength(0);
  });
  it('a drain that fails keeps the request and does not duplicate it', async () => {
    const dead = route('flash', [new RateLimitedError()]);
    const d = deps([dead], { limits: { maxBackoffRetries: 0 } });
    await runReplan(REQ, d);
    await drainQueue(d);
    await drainQueue(d);
    expect(d.queue.pending()).toHaveLength(1);
    expect(d.queue.pending()[0].tries).toBe(3);
  });
  it('quick taps only offer what the day has', () => {
    expect(quickTapsFor({ reason: 'bad-weather', nowMin: 0, blocks: [{ id: 'a', kind: 'booking', title: 'x', startMin: 1, endMin: 2, durationMin: null }] })).toEqual(['keep-bookings-only']);
  });
});

import { readFileSync } from 'node:fs';
describe('edge function copy', () => {
  it('keeps the function engine identical to the core engine', () => {
    expect(readFileSync('supabase/functions/replan/engine.ts', 'utf8')).toBe(readFileSync('src/core/replan-engine.ts', 'utf8'));
  });
  it('keeps keys server side and logs no request text', () => {
    const fn = readFileSync('supabase/functions/replan/index.ts', 'utf8');
    expect(fn).toMatch(/Deno\.env\.get\('GEMINI_API_KEY'\)/);
    expect(fn).not.toMatch(/console\.(log|error|warn)/);
    expect(readFileSync('src/core/replan-engine.ts', 'utf8')).not.toMatch(/GEMINI_API_KEY|GROQ_API_KEY/);
  });
});
