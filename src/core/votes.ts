// Group trip votes. Pure functions, no I/O. Companions (and the trip
// owner) vote up or down on two kinds of subject: a branch option inside
// a swap slot, and a single item (the swap deck's candidate cards).
// Tallies feed the swap deck and the Plan view's branch rows, and
// suggestWinner gives the group's pick without ever applying it: a
// suggestion is shown, the traveler still taps the option themselves.
//
// One effective vote per companion per subject: if a companion votes
// twice on the same subject, only the latest vote counts. Latest is by
// atISO; an exact timestamp tie is won by the vote later in the input
// array (append order), which is the order Repo.listVotes returns.
//
// Subject ids are namespaced by construction, so a tally by subjectId
// alone never mixes kinds: branch option subjects always contain the
// ':' separator from branchOptionSubjectId, and item ids never do.

import type { Vote } from './types';

/**
 * The companion id votes are recorded under for the trip owner, who has
 * no Companion record of their own. UI copy renders it as "You".
 */
export const OWNER_COMPANION_ID = 'owner';

/** The subjectId for a branch option: the option named inside its branch. */
export function branchOptionSubjectId(branchId: string, optionId: string): string {
  return branchId + ':' + optionId;
}

export interface VoteTally {
  subjectId: string;
  up: number;
  down: number;
  net: number;
  // Companion ids, in the order their effective votes were cast.
  upBy: string[];
  downBy: string[];
  // atISO of the earliest effective up vote, null when there is none.
  // This is the tie breaker suggestWinner uses.
  firstUpAtISO: string | null;
}

function subjectKey(vote: Vote): string {
  return vote.subjectKind + '|' + vote.subjectId + '|' + vote.companionId;
}

/**
 * The effective votes from a raw vote list: one per companion per
 * subject, the latest cast. Input order is preserved for the winners.
 */
export function effectiveVotes(votes: readonly Vote[]): Vote[] {
  const byKey = new Map<string, { vote: Vote; index: number }>();
  votes.forEach((vote, index) => {
    const key = subjectKey(vote);
    const held = byKey.get(key);
    if (!held || vote.atISO >= held.vote.atISO) {
      byKey.set(key, { vote, index });
    }
  });
  return Array.from(byKey.values())
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.vote);
}

function tallyFromEffective(effective: readonly Vote[], subjectId: string): VoteTally {
  const mine = effective
    .filter((v) => v.subjectId === subjectId)
    .sort((a, b) => (a.atISO < b.atISO ? -1 : a.atISO > b.atISO ? 1 : 0));
  const upBy: string[] = [];
  const downBy: string[] = [];
  let firstUpAtISO: string | null = null;
  for (const vote of mine) {
    if (vote.choice === 'up') {
      upBy.push(vote.companionId);
      if (firstUpAtISO === null) firstUpAtISO = vote.atISO;
    } else {
      downBy.push(vote.companionId);
    }
  }
  return {
    subjectId,
    up: upBy.length,
    down: downBy.length,
    net: upBy.length - downBy.length,
    upBy,
    downBy,
    firstUpAtISO,
  };
}

/** The tally for one subject. Votes on other subjects are ignored. */
export function tallyFor(votes: readonly Vote[], subjectId: string): VoteTally {
  return tallyFromEffective(effectiveVotes(votes), subjectId);
}

/** Tallies for several subjects at once, keyed by subjectId. */
export function talliesFor(
  votes: readonly Vote[],
  subjectIds: readonly string[],
): Map<string, VoteTally> {
  const effective = effectiveVotes(votes);
  const out = new Map<string, VoteTally>();
  for (const subjectId of subjectIds) {
    out.set(subjectId, tallyFromEffective(effective, subjectId));
  }
  return out;
}

/**
 * The group's suggested winner among the given subjects: the most up
 * votes wins; ties break by the earliest first up vote; a further tie
 * falls back to the order subjects were given in, so the result is
 * deterministic. Subjects with no up votes can never win, and with no
 * up votes anywhere the result is null (no suggestion).
 */
export function suggestWinner(
  votes: readonly Vote[],
  subjectIds: readonly string[],
): string | null {
  const tallies = talliesFor(votes, subjectIds);
  let winner: string | null = null;
  let winnerTally: VoteTally | null = null;
  for (const subjectId of subjectIds) {
    const tally = tallies.get(subjectId);
    if (!tally || tally.up === 0) continue;
    if (
      winnerTally === null ||
      tally.up > winnerTally.up ||
      (tally.up === winnerTally.up &&
        tally.firstUpAtISO !== null &&
        winnerTally.firstUpAtISO !== null &&
        tally.firstUpAtISO < winnerTally.firstUpAtISO)
    ) {
      winner = subjectId;
      winnerTally = tally;
    }
  }
  return winner;
}
