// Reactions and nudges on an opened stop, for a trip with other members. Mounts lazily into the
// `.stop-social` slot of a stop when it opens; nothing is drawn on a solo trip, offline, with sync
// off or signed out. Reactions are a fixed set that toggles; a nudge is one of four fixed sentences to
// one member, at most once per ten minutes per person and stop. Every control is a plain button.
import type { SharedSpaceService, TripNudge, TripReaction } from '../services/shared-space';
import {
  NUDGE_TEMPLATES, nudgeAllowed, nudgeKey, socialAvailable, summarizeReactions, unreadFor,
} from '../core/stop-social';

export interface StopSocialDeps {
  space: SharedSpaceService;
  /** The trip this stop belongs to. */
  tripIdOf: (itemId: string) => Promise<string | null>;
  members: (tripId: string) => Promise<Array<{ userId: string; label: string }>>;
  myId: () => string | null;
  syncPaused: () => boolean;
  now?: () => number;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

export function attachStopSocial(root: HTMLElement, deps: StopSocialDeps): () => void {
  const lastSent = new Map<string, number>();
  const now = deps.now ?? Date.now;

  const draw = async (slot: HTMLElement, itemId: string): Promise<void> => {
    const myId = deps.myId();
    const tripId = await deps.tripIdOf(itemId);
    if (!myId || !tripId) return;
    const members = await deps.members(tripId);
    if (!slot.isConnected || !socialAvailable(members.length, deps.syncPaused())) {
      slot.replaceChildren();
      return;
    }
    let reactions: TripReaction[] = [];
    let nudges: TripNudge[] = [];
    try {
      [reactions, nudges] = await Promise.all([deps.space.listReactions(tripId), deps.space.listNudges(tripId)]);
    } catch {
      return;
    }
    const others = members.filter((m) => m.userId !== myId);
    const sums = summarizeReactions(reactions, itemId, myId);
    const unread = unreadFor(nudges, itemId, myId);
    const nameOf = (id: string): string => members.find((m) => m.userId === id)?.label ?? 'A trip member';
    slot.innerHTML =
      '<div class="stop-social__reactions" role="group" aria-label="Reactions to this stop">' +
      sums.map((s) =>
        '<button type="button" class="stop-social__react" data-react="' + s.kind + '" aria-pressed="' + s.mine + '" aria-label="' + esc(s.label) + ', ' + s.count + '">' +
        '<span aria-hidden="true">' + s.glyph + '</span> ' + (s.count > 0 ? '<span class="stop-social__count">' + s.count + '</span>' : '<span class="sr-only">' + esc(s.label) + '</span>') + '</button>').join('') +
      '</div>' +
      unread.map((n) =>
        '<p class="stop-social__nudge" role="status">' + esc(nameOf(n.authorId)) + ': ' + esc(n.note) +
        ' <button type="button" class="btn-secondary stop-social__got" data-nudge-read="' + n.id + '">Got it</button></p>').join('') +
      '<details class="stop-social__send"><summary>Nudge someone</summary>' +
      '<label>To <select class="stop-social__who">' + others.map((m) => '<option value="' + esc(m.userId) + '">' + esc(m.label) + '</option>').join('') + '</select></label>' +
      '<div class="stop-social__notes">' + NUDGE_TEMPLATES.map((t, i) => '<button type="button" class="btn-secondary" data-nudge-note="' + i + '">' + esc(t) + '</button>').join('') + '</div>' +
      '<p class="muted stop-social__status" role="status"></p></details>';

    slot.querySelectorAll<HTMLElement>('[data-react]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await deps.space.toggleReaction(tripId, { itemId }, b.dataset.react as string);
        } catch {
          /* the list below shows the truth */
        }
        void draw(slot, itemId);
      }),
    );
    slot.querySelectorAll<HTMLElement>('[data-nudge-read]').forEach((b) =>
      b.addEventListener('click', async () => {
        try {
          await deps.space.markNudgeRead(b.dataset.nudgeRead as string);
        } catch {
          /* stays unread */
        }
        void draw(slot, itemId);
      }),
    );
    const status = slot.querySelector('.stop-social__status') as HTMLElement;
    slot.querySelectorAll<HTMLElement>('[data-nudge-note]').forEach((b) =>
      b.addEventListener('click', async () => {
        const who = (slot.querySelector('.stop-social__who') as HTMLSelectElement).value;
        const key = nudgeKey(who, itemId);
        if (!nudgeAllowed(lastSent.get(key), now())) {
          status.textContent = 'You nudged them a moment ago. Give it a few minutes.';
          return;
        }
        try {
          await deps.space.sendNudge(tripId, { itemId }, who, NUDGE_TEMPLATES[Number(b.dataset.nudgeNote)]);
          lastSent.set(key, now());
          status.textContent = 'Nudge sent to ' + nameOf(who) + '.';
        } catch {
          status.textContent = 'Could not send that. Check your connection and try again.';
        }
      }),
    );
  };

  const onToggle = (e: Event): void => {
    const d = e.target as HTMLElement | null;
    if (!d || !d.matches?.('details.plan-row__details') || !(d as HTMLDetailsElement).open) return;
    const slot = d.querySelector<HTMLElement>('.stop-social');
    const id = d.getAttribute('data-item');
    if (slot && id) void draw(slot, id);
  };
  root.addEventListener('toggle', onToggle, true);
  return () => root.removeEventListener('toggle', onToggle, true);
}
