// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { attachStopSocial } from '../src/ui/stop-social';
import type { SharedSpaceService } from '../src/services/shared-space';

function fake(over: Partial<SharedSpaceService> = {}): SharedSpaceService {
  return {
    listReactions: vi.fn(async () => [{ id: 'r1', tripId: 't', dayId: null, itemId: 'i1', authorId: 'b', kind: 'love', createdAt: '' }]),
    toggleReaction: vi.fn(async () => undefined),
    sendNudge: vi.fn(async () => 'n1'),
    listNudges: vi.fn(async () => [{ id: 'n0', tripId: 't', dayId: null, itemId: 'i1', authorId: 'b', recipientId: 'a', note: 'Save me a seat.', createdAt: '', readAt: null }]),
    markNudgeRead: vi.fn(async () => undefined),
    ...over,
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(memberCount: number, space = fake(), paused = false) {
  document.body.innerHTML = '<div id="r"><details class="plan-row__details" data-item="i1"><summary>x</summary><div class="stop-social" data-item="i1"></div></details></div>';
  const root = document.getElementById('r') as HTMLElement;
  let t = 1_000_000;
  attachStopSocial(root, {
    space,
    tripIdOf: async () => 't',
    members: async () => Array.from({ length: memberCount }, (_, i) => ({ userId: i === 0 ? 'a' : 'b' + i, label: i === 0 ? 'You' : 'Sam' })),
    myId: () => 'a',
    syncPaused: () => paused,
    now: () => t,
  });
  const d = root.querySelector('details') as HTMLDetailsElement;
  d.open = true;
  d.dispatchEvent(new Event('toggle'));
  return { root, advance: (ms: number) => (t += ms) };
}

describe('stop social ui', () => {
  it('draws nothing on a solo trip or with sync paused', async () => {
    const a = setup(1);
    await tick(); await tick();
    expect(a.root.querySelector('.stop-social')!.children.length).toBe(0);
    const b = setup(2, fake(), true);
    await tick(); await tick();
    expect(b.root.querySelector('.stop-social')!.children.length).toBe(0);
  });
  it('shows counts, an unread nudge, and toggles a reaction', async () => {
    const space = fake();
    const { root } = setup(2, space);
    await tick(); await tick();
    expect(root.querySelector('[data-react="love"]')!.getAttribute('aria-label')).toBe('Love it, 1');
    expect(root.querySelector('.stop-social__nudge')!.textContent).toContain('Save me a seat.');
    (root.querySelector('[data-react="like"]') as HTMLElement).click();
    await tick();
    expect(space.toggleReaction).toHaveBeenCalledWith('t', { itemId: 'i1' }, 'like');
    (root.querySelector('[data-nudge-read="n0"]') as HTMLElement).click();
    await tick();
    expect(space.markNudgeRead).toHaveBeenCalledWith('n0');
  });
  it('sends only a fixed sentence and rate limits the second nudge', async () => {
    const space = fake();
    const { root, advance } = setup(2, space);
    await tick(); await tick();
    (root.querySelector('[data-nudge-note="1"]') as HTMLElement).click();
    await tick();
    expect(space.sendNudge).toHaveBeenCalledWith('t', { itemId: 'i1' }, 'b1', 'Can you check this one?');
    (root.querySelector('[data-nudge-note="1"]') as HTMLElement).click();
    await tick();
    expect(space.sendNudge).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.stop-social__status')!.textContent).toContain('a moment ago');
    advance(11 * 60 * 1000);
    (root.querySelector('[data-nudge-note="1"]') as HTMLElement).click();
    await tick();
    expect(space.sendNudge).toHaveBeenCalledTimes(2);
  });
});
