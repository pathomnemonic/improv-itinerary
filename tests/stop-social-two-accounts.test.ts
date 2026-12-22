// @vitest-environment jsdom
// Two accounts over one shared in-memory backend that mimics the live rules (reactions toggle per author and kind,
// nudges visible only to author and recipient, read stamped by recipient only). This checks the UI against the
// rules; it is not a test against the live project.
import { expect, it } from 'vitest';
import { attachStopSocial } from '../src/ui/stop-social';
import type { SharedSpaceService, TripNudge, TripReaction } from '../src/services/shared-space';

function backend() {
  const reactions: TripReaction[] = [];
  const nudges: TripNudge[] = [];
  let n = 0;
  const as = (me: string): SharedSpaceService => ({
    listReactions: async () => [...reactions],
    toggleReaction: async (tripId, t, kind) => {
      const i = reactions.findIndex((r) => r.authorId === me && r.itemId === (t.itemId ?? null) && r.kind === kind);
      if (i >= 0) reactions.splice(i, 1);
      else reactions.push({ id: 'r' + ++n, tripId, dayId: null, itemId: t.itemId ?? null, authorId: me, kind, createdAt: '' });
    },
    sendNudge: async (tripId, t, to, note) => {
      if (to === me) throw new Error('self');
      nudges.push({ id: 'n' + ++n, tripId, dayId: null, itemId: t.itemId ?? null, authorId: me, recipientId: to, note: note ?? '', createdAt: '', readAt: null });
      return 'n' + n;
    },
    listNudges: async () => nudges.filter((x) => x.authorId === me || x.recipientId === me),
    markNudgeRead: async (id) => {
      const x = nudges.find((q) => q.id === id && q.recipientId === me);
      if (x) x.readAt = 'now';
    },
  });
  return { as };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

function device(id: string, svc: SharedSpaceService) {
  const host = document.createElement('div');
  host.innerHTML = '<details class="plan-row__details" data-item="i1"><summary>x</summary><div class="stop-social"></div></details>';
  document.body.appendChild(host);
  attachStopSocial(host, {
    space: svc,
    tripIdOf: async () => 't',
    members: async () => [{ userId: 'a', label: id === 'a' ? 'You' : 'Alex' }, { userId: 'b', label: id === 'b' ? 'You' : 'Sam' }],
    myId: () => id,
    syncPaused: () => false,
  });
  const d = host.querySelector('details') as HTMLDetailsElement;
  const open = async () => { d.open = true; d.dispatchEvent(new Event('toggle')); await tick(); await tick(); };
  return { host, open };
}

it('a reaction and a nudge from one account reach the other, and only the recipient sees the nudge', async () => {
  const be = backend();
  const a = device('a', be.as('a'));
  const b = device('b', be.as('b'));
  await a.open();
  (a.host.querySelector('[data-react="love"]') as HTMLElement).click();
  await tick(); await tick();
  (a.host.querySelector('[data-nudge-note="3"]') as HTMLElement).click();
  await tick();
  await b.open();
  expect(b.host.querySelector('[data-react="love"]')!.getAttribute('aria-label')).toBe('Love it, 1');
  expect(b.host.querySelector('[data-react="love"]')!.getAttribute('aria-pressed')).toBe('false');
  expect(b.host.querySelector('.stop-social__nudge')!.textContent).toContain('Alex: Save me a seat.');
  // The sender sees no unread nudge of their own.
  expect(a.host.querySelector('.stop-social__nudge')).toBeNull();
  (b.host.querySelector('[data-nudge-read]') as HTMLElement).click();
  await tick(); await tick();
  expect(b.host.querySelector('.stop-social__nudge')).toBeNull();
  // Toggling off removes it for both.
  (a.host.querySelector('[data-react="love"]') as HTMLElement).click();
  await tick(); await tick();
  await b.open();
  expect(b.host.querySelector('[data-react="love"]')!.getAttribute('aria-label')).toBe('Love it, 0');
});
