// Reactions and nudges on a stop, for a shared trip. Pure rules: the fixed reaction set, the fixed
// nudge sentences (no free text, so a nudge is never a message thread), a client side rate limit, and
// the summaries the stop sheet draws. Reactions and nudges never appear in a share view, and a nudge
// never carries a location.
export const REACTIONS = [
  { kind: 'love', label: 'Love it', glyph: '♥' },
  { kind: 'like', label: 'Count me in', glyph: '✓' },
  { kind: 'hmm', label: 'Not sure', glyph: '?' },
  { kind: 'skip', label: 'Skip it', glyph: '✕' },
] as const;

export type ReactionKind = (typeof REACTIONS)[number]['kind'];

export const NUDGE_TEMPLATES = [
  'I am running a little late.',
  'Can you check this one?',
  'Are we still doing this?',
  'Save me a seat.',
] as const;

/** One nudge to the same person about the same stop every ten minutes at most. */
export const NUDGE_COOLDOWN_MS = 10 * 60 * 1000;

export interface ReactionRow {
  itemId: string | null;
  authorId: string;
  kind: string;
}

export interface ReactionSummary {
  kind: ReactionKind;
  label: string;
  glyph: string;
  count: number;
  mine: boolean;
}

export function summarizeReactions(rows: ReactionRow[], itemId: string, myId: string | null): ReactionSummary[] {
  return REACTIONS.map((r) => {
    const hits = rows.filter((x) => x.itemId === itemId && x.kind === r.kind);
    return { kind: r.kind, label: r.label, glyph: r.glyph, count: hits.length, mine: !!myId && hits.some((x) => x.authorId === myId) };
  });
}

export function isNudgeTemplate(s: string): boolean {
  return (NUDGE_TEMPLATES as readonly string[]).includes(s);
}

export function nudgeAllowed(lastSentAt: number | undefined, now: number): boolean {
  return lastSentAt === undefined || now - lastSentAt >= NUDGE_COOLDOWN_MS;
}

export function nudgeKey(recipientId: string, itemId: string): string {
  return recipientId + '|' + itemId;
}

export interface NudgeRow {
  id: string;
  itemId: string | null;
  authorId: string;
  recipientId: string;
  note: string;
  readAt: string | null;
}

/** Unread nudges sent to me about this stop, oldest first. */
export function unreadFor(rows: NudgeRow[], itemId: string, myId: string | null): NudgeRow[] {
  if (!myId) return [];
  return rows.filter((n) => n.itemId === itemId && n.recipientId === myId && n.readAt === null);
}

/** Reactions and nudges only make sense where there is somebody else: a trip with two or more members. */
export function socialAvailable(memberCount: number, syncPaused: boolean): boolean {
  return !syncPaused && memberCount >= 2;
}
