// Group conflicts: where the votes on a decision disagree, said in plain words.
// Pure. Only reads votes and companion names the group already entered; it
// never decides anything, it just names the disagreement so the group can talk.

import { effectiveVotes, talliesFor } from './votes';
import type { Vote } from './types';

export interface ConflictOption {
  subjectId: string;
  label: string;
}

export interface Conflict {
  kind: 'split' | 'tie';
  /** One plain sentence. */
  text: string;
}

function names(ids: readonly string[], nameOf: (id: string) => string): string {
  const list = ids.map(nameOf);
  if (list.length <= 1) return list[0] ?? '';
  return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
}

/**
 * The disagreements inside one decision. A split is an option some companions
 * like and others do not; a tie is two or more options sharing the top number
 * of up votes. A decision everyone agrees on gives nothing.
 */
export function conflictsFor(
  votes: readonly Vote[],
  options: readonly ConflictOption[],
  nameOf: (companionId: string) => string,
): Conflict[] {
  const out: Conflict[] = [];
  const effective = effectiveVotes(votes);
  const tallies = talliesFor(effective, options.map((o) => o.subjectId));
  for (const o of options) {
    const t = tallies.get(o.subjectId);
    if (!t || t.up === 0 || t.down === 0) continue;
    out.push({
      kind: 'split',
      text: names(t.upBy, nameOf) + (t.upBy.length === 1 ? ' likes ' : ' like ') + o.label + ', but ' + names(t.downBy, nameOf) + (t.downBy.length === 1 ? ' does not.' : ' do not.'),
    });
  }
  const ups = options.map((o) => ({ o, up: tallies.get(o.subjectId)?.up ?? 0 }));
  const top = Math.max(0, ...ups.map((u) => u.up));
  const leaders = ups.filter((u) => u.up === top && top > 0);
  if (leaders.length > 1) {
    out.push({ kind: 'tie', text: leaders.map((l) => l.o.label).join(' and ') + ' are tied at ' + top + (top === 1 ? ' vote.' : ' votes each.') });
  }
  return out;
}
