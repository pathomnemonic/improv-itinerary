// "Share my status": one tap puts a plain message in the phone's share
// sheet, like "On my way to Jeronimos Monastery. Arriving around 11:00 AM."
// It is built only from the next stop's title and its planned start, and it
// is handed to the person to send; the app never sends anything itself.

import { minutesToLabel } from './time';

export interface StatusFacts {
  title: string;
  /** Planned start, minutes after local midnight, or null if untimed. */
  startMin: number | null;
  /** True once the stop's start has passed: the person is there or late. */
  started: boolean;
}

/** The message, or null when there is nothing honest to say. */
export function buildStatusMessage(facts: StatusFacts): string | null {
  const title = facts.title.trim();
  if (!title) return null;
  if (facts.started) return 'At ' + title + '.';
  if (facts.startMin === null) return 'On my way to ' + title + '.';
  return 'On my way to ' + title + '. Arriving around ' + minutesToLabel(facts.startMin) + '.';
}
