// The replan offer for an applied changed confirmation
// (parse/apply.ts applyChangedConfirmation). When the new reading
// moves a booking later on the same day, the rest of that day may
// need the disruption reflow; this plans it, purely, from the day's
// stored items. Nothing is applied here: the traveler sees the plan
// as a change review first (ui/app.ts), and applying goes through
// services/apply-disruption.ts like every other disruption.
//
// A booking that moved earlier only gains the day time, and a
// booking that changed days is out of scope for this version: both
// get no plan (null).

import type { Repo } from './repo';
import type { Trip } from '../core/types';
import { planDisruption, type DisruptionPlan } from '../core/disruption';
import type { ChangedConfirmationResult } from '../parse/apply';

export async function planReplanForChangedConfirmation(
  repo: Repo,
  trip: Trip,
  result: ChangedConfirmationResult,
): Promise<DisruptionPlan | null> {
  if (result.replanDeltaMin === null || result.replanDeltaMin <= 0) return null;
  const days = await repo.listDays(trip.id);
  const day = days.find((d) => d.id === result.item.dayId);
  if (!day) return null;
  const dayItems = await repo.listItems(day.id);
  if (!dayItems.some((i) => i.id === result.item.id)) return null;
  return planDisruption(day, dayItems, {
    kind: 'delay',
    itemId: result.item.id,
    delayMin: result.replanDeltaMin,
  });
}
