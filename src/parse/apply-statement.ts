// Applies a confirmed statement import to a trip. Parsing and planning
// (src/core/statement.ts) save nothing: only the traveler's confirm on
// the Money view's review step reaches this function. Each planned row
// becomes one spend item on its date's day, written through the repo
// like every other import, with its cost in the file's chosen currency
// and its source marked in the notes so statement spends can be told
// apart from parsed receipts and manual cash. The dedupe is rechecked
// here against what is actually stored, so a double confirm or a stale
// review adds nothing twice.

import type { Repo } from '../services/repo';
import type { Item, Trip } from '../core/types';
import { newId } from '../core/types';
import {
  statementKeyOf,
  statementNote,
  type StatementImportPlan,
  type StatementSpendRow,
} from '../core/statement';
import { dayForDate } from './apply';

export interface ApplyStatementResult {
  items: Item[];
  // Planned rows skipped because their dedupe key is already stored:
  // the same file confirmed twice, or a review planned before another
  // import of the same file landed.
  skippedDuplicates: StatementSpendRow[];
  // Planned rows skipped because their date falls outside the trip's
  // current dates: a review planned against an earlier, wider trip
  // must not create days outside the trip as it now stands.
  skippedOutOfRange: StatementSpendRow[];
}

export async function applyStatementImport(
  repo: Repo,
  trip: Trip,
  plan: StatementImportPlan,
  createdBy: string,
): Promise<ApplyStatementResult> {
  const items: Item[] = [];
  const skippedDuplicates: StatementSpendRow[] = [];
  const skippedOutOfRange: StatementSpendRow[] = [];
  const now = new Date().toISOString();

  const existing: Item[] = await repo.listTripItems(trip.id);
  const seen = new Set<string>();
  for (const item of existing) {
    // Dropped statement items count as seen: reimporting must not
    // resurrect a spend the traveler deliberately dropped.
    const key = statementKeyOf(item);
    if (key !== null) seen.add(key);
  }

  let sortOrder = 60;
  for (const row of plan.toImport) {
    if (row.date < trip.startDate || row.date > trip.endDate) {
      skippedOutOfRange.push(row);
      continue;
    }
    if (seen.has(row.dedupeKey)) {
      skippedDuplicates.push(row);
      continue;
    }
    seen.add(row.dedupeKey);
    const day = await dayForDate(repo, trip, row.date);
    const item: Item = {
      id: newId('item'),
      tripId: trip.id,
      dayId: day.id,
      kind: 'bench',
      title: row.description,
      notes: statementNote(row.dedupeKey),
      startMin: null,
      endMin: null,
      durationMin: null,
      leaveByBufferMin: null,
      conditions: null,
      booking: null,
      branchId: null,
      branchOptionId: null,
      status: 'planned',
      sortOrder,
      // The model's major unit convention, from exact integer cents.
      costAmount: row.amountCents / 100,
      costCurrency: plan.currency,
      createdBy,
      visibility: 'private',
      createdAtISO: now,
    };
    sortOrder += 1;
    await repo.saveItem(item);
    await repo.logEvent(trip.id, item.id, 'created', 'Imported from a bank statement');
    items.push(item);
  }
  return { items, skippedDuplicates, skippedOutOfRange };
}
