// The app generates readiness checks ("Thailand TDAC: window opens Dec 24")
// and the traveler's own AI often writes the same task ("File the Thailand
// Digital Arrival Card (TDAC)"). Showing both is the same job twice. When a
// traveler written check names the same acronym as a generated one, the
// generated one is hidden: the traveler's own wording wins.

import type { Check } from './types';

function acronyms(title: string): string[] {
  return title.match(/\b[A-Z]{3,6}\b/g) ?? [];
}

export function dedupeChecks(checks: readonly Check[]): Check[] {
  const own = checks.filter((c) => !c.generated);
  const ownTokens = new Set(own.flatMap((c) => acronyms(c.title)));
  return checks.filter((c) => {
    if (!c.generated) return true;
    const tokens = acronyms(c.title);
    return !(tokens.length > 0 && tokens.some((t) => ownTokens.has(t)));
  });
}
