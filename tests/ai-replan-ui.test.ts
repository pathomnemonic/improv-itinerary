import { describe, expect, it } from 'vitest';
import { AiReplanController, aiReplanButtonHtml, aiReplanHtml, type AiReplanHost } from '../src/ui/ai-replan';
import { ReplanService, type ReplanTransport } from '../src/services/replan';
import type { Day, Item } from '../src/core/types';

const DAY: Day = { id: 'd1', tripId: 't1', date: '2027-05-15', title: '', note: '' };
function it_(o: Partial<Item>): Item {
  return {
    id: 'x', tripId: 't1', dayId: 'd1', kind: 'anchor', title: 'T', notes: '', startMin: null, endMin: null, durationMin: null,
    leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: 1,
    costAmount: null, costCurrency: null, createdBy: 'u', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z', ...o,
  };
}
const ITEMS = [
  it_({ id: 'fl', kind: 'booking', title: 'Flight', startMin: 900, endMin: 1000 }),
  it_({ id: 'lu', title: 'Lunch', startMin: 720, endMin: 780 }),
];
const GOOD = { blocks: [{ id: 'fl', startMin: 900, endMin: 1000 }, { id: 'lu', startMin: 765, endMin: 825 }], dropped: [] };

function host(data: unknown, clip: string | null = null) {
  let store = ITEMS.map((i) => ({ ...i }));
  const notices: string[] = [];
  const transport: ReplanTransport = { invoke: async () => ({ data, error: null }) };
  const h: AiReplanHost & { store: Item[]; notices: string[]; renders: number } = {
    service: new ReplanService({ transport }),
    listItems: async () => store.map((i) => ({ ...i })),
    listChecks: async () => [],
    saveItems: async (its) => { store = store.map((i) => its.find((x) => x.id === i.id) ?? i); h.store = store; },
    copy: async () => true,
    readClipboard: async () => clip,
    rerender: async () => { h.renders++; },
    notice: (t) => notices.push(t),
    store, notices, renders: 0,
  };
  return h;
}

describe('AI replan card', () => {
  it('reviews a valid proposal, applies it, and undoes it', async () => {
    const h = host({ status: 'ok', route: 'gemini-flash', proposal: GOOD });
    const c = new AiReplanController(h);
    await c.start(DAY, 600);
    expect(c.state?.phase).toBe('review');
    const html = aiReplanHtml(c.state!, ITEMS);
    expect(html).toContain('Lunch');
    expect(html).toContain('Bookings stay exactly where they are');
    expect(await c.handle('ai-replan-apply')).toBe(true);
    expect(h.store.find((i) => i.id === 'lu')!.startMin).toBe(765);
    expect(h.store.find((i) => i.id === 'fl')!.startMin).toBe(900);
    expect(c.state?.phase).toBe('applied');
    await c.handle('ai-replan-undo');
    expect(h.store.find((i) => i.id === 'lu')!.startMin).toBe(720);
    expect(c.state).toBeNull();
  });
  it('a queued reply shows quick options and keeps the traveler moving', async () => {
    const h = host({ status: 'queued', queueId: 'q1' });
    const c = new AiReplanController(h);
    await c.start(DAY, 600);
    expect(c.state?.phase).toBe('waiting');
    const html = aiReplanHtml(c.state!, ITEMS);
    expect(html).toContain('Keep only what is booked');
    expect(html).toContain('Copy for my own AI');
    expect(html).not.toMatch(/error|failed|limit/i);
  });
  it('reads the traveler\'s own AI answer from the clipboard, and refuses a bad one', async () => {
    const answer = JSON.stringify({ blocks: [{ ref: 'b1', startMin: 900, endMin: 1000 }, { ref: 'b2', startMin: 765, endMin: 825 }], dropped: [] });
    const good = new AiReplanController(host({ status: 'queued', queueId: 'q1' }, answer));
    await good.start(DAY, 600);
    await good.handle('ai-replan-paste');
    expect(good.state?.phase).toBe('review');
    const bh = host({ status: 'queued', queueId: 'q1' }, 'sure! lunch at noon');
    const bad = new AiReplanController(bh);
    await bad.start(DAY, 600);
    await bad.handle('ai-replan-paste');
    expect(bad.state?.phase).toBe('waiting');
    expect(bh.notices.length).toBe(1);
  });
  it('a waiting request that later succeeds moves to review', async () => {
    let data: unknown = { status: 'queued', queueId: 'q1' };
    const h = host(null);
    h.service = new ReplanService({ transport: { invoke: async () => ({ data, error: null }) } });
    const c = new AiReplanController(h);
    await c.start(DAY, 600);
    data = { status: 'ok', route: 'groq-gpt-oss', proposal: GOOD };
    await c.retryWaiting();
    expect(c.state?.phase).toBe('review');
  });
  it('close clears the card; the button names the day', async () => {
    const c = new AiReplanController(host({ status: 'ok', route: 'r', proposal: GOOD }));
    await c.start(DAY, 600);
    await c.handle('ai-replan-close');
    expect(c.state).toBeNull();
    expect(aiReplanButtonHtml('d1')).toContain('data-day="d1"');
  });
});
