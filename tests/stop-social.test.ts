import { describe, expect, it } from 'vitest';
import { summarizeReactions, nudgeAllowed, NUDGE_COOLDOWN_MS, isNudgeTemplate, unreadFor, socialAvailable, NUDGE_TEMPLATES, REACTIONS } from '../src/core/stop-social';

describe('stop social', () => {
  it('counts reactions per kind for one stop and marks mine', () => {
    const rows = [
      { itemId: 'i1', authorId: 'a', kind: 'love' },
      { itemId: 'i1', authorId: 'b', kind: 'love' },
      { itemId: 'i1', authorId: 'a', kind: 'skip' },
      { itemId: 'i2', authorId: 'a', kind: 'like' },
    ];
    const s = summarizeReactions(rows, 'i1', 'a');
    expect(s.map((x) => x.kind)).toEqual(REACTIONS.map((r) => r.kind));
    expect(s.find((x) => x.kind === 'love')).toMatchObject({ count: 2, mine: true });
    expect(s.find((x) => x.kind === 'like')).toMatchObject({ count: 0, mine: false });
    expect(summarizeReactions(rows, 'i1', null).every((x) => !x.mine)).toBe(true);
  });
  it('allows only the fixed sentences', () => {
    for (const t of NUDGE_TEMPLATES) expect(isNudgeTemplate(t)).toBe(true);
    expect(isNudgeTemplate('where are you')).toBe(false);
    expect(NUDGE_TEMPLATES.every((t) => t.length <= 200)).toBe(true);
  });
  it('rate limits per recipient and stop', () => {
    expect(nudgeAllowed(undefined, 1000)).toBe(true);
    expect(nudgeAllowed(1000, 1000 + NUDGE_COOLDOWN_MS - 1)).toBe(false);
    expect(nudgeAllowed(1000, 1000 + NUDGE_COOLDOWN_MS)).toBe(true);
  });
  it('lists only unread nudges to me about this stop', () => {
    const rows = [
      { id: '1', itemId: 'i1', authorId: 'b', recipientId: 'a', note: 'x', readAt: null },
      { id: '2', itemId: 'i1', authorId: 'b', recipientId: 'a', note: 'x', readAt: 'now' },
      { id: '3', itemId: 'i1', authorId: 'a', recipientId: 'b', note: 'x', readAt: null },
      { id: '4', itemId: 'i2', authorId: 'b', recipientId: 'a', note: 'x', readAt: null },
    ];
    expect(unreadFor(rows, 'i1', 'a').map((n) => n.id)).toEqual(['1']);
    expect(unreadFor(rows, 'i1', null)).toEqual([]);
  });
  it('needs another member and sync on', () => {
    expect(socialAvailable(1, false)).toBe(false);
    expect(socialAvailable(2, true)).toBe(false);
    expect(socialAvailable(2, false)).toBe(true);
  });
});
