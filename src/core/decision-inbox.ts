// The group's open decisions in one list. A decision is a branch with two or
// more options that nobody has settled. Waiting means no votes yet; split
// means some like an option and others do not; tied means the top options
// share the lead. A unanimous or already chosen branch is not listed.
import { conflictsFor } from './group-conflicts';
import { branchOptionSubjectId, effectiveVotes } from './votes';
import type { Branch, Vote } from './types';

export interface OpenDecision {
  id: string;
  title: string;
  state: 'waiting' | 'split' | 'tied';
  /** Companion ids who have weighed in. */
  who: string[];
}

export function openDecisions(branches: readonly Branch[], votes: readonly Vote[], nameOf: (id: string) => string = (id) => id): OpenDecision[] {
  const eff = effectiveVotes(votes);
  const out: OpenDecision[] = [];
  for (const b of branches) {
    if (b.options.length < 2 || b.selectedOptionId) continue;
    const subjects = b.options.map((o) => branchOptionSubjectId(b.id, o.id));
    const mine = eff.filter((v) => subjects.includes(v.subjectId));
    const who = [...new Set(mine.map((v) => v.companionId))];
    if (mine.length === 0) {
      out.push({ id: b.id, title: b.label, state: 'waiting', who });
      continue;
    }
    const conflicts = conflictsFor(
      votes,
      b.options.map((o) => ({ subjectId: branchOptionSubjectId(b.id, o.id), label: o.label })),
      nameOf,
    );
    if (conflicts.some((c) => c.kind === 'tie')) out.push({ id: b.id, title: b.label, state: 'tied', who });
    else if (conflicts.length) out.push({ id: b.id, title: b.label, state: 'split', who });
  }
  return out;
}

export function inboxLine(list: readonly OpenDecision[]): string {
  if (list.length === 0) return 'No open decisions.';
  const waiting = list.filter((d) => d.state === 'waiting').length;
  const stuck = list.length - waiting;
  const parts: string[] = [];
  if (stuck) parts.push(stuck + (stuck === 1 ? ' needs a talk' : ' need a talk'));
  if (waiting) parts.push(waiting + (waiting === 1 ? ' is waiting for votes' : ' are waiting for votes'));
  return parts.join(', ') + '.';
}
