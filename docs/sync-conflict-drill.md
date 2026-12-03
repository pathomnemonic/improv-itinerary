# Sync conflict drill: findings

Date: Dec 1, 2026. Branch `test/sync-conflict-drill` (not merged, not pushed).
Suite: `tests/sync-conflict-drill.test.ts`, 15 tests, all passing.
Method: two independent devices (separate local stores, sync state, and
auth services) sharing one fake server and one account, editing the same
fictional trip (Akureyri, travellers Ana and Bo) while offline, then
syncing in a stated order. A controllable clock drives the hybrid stamp,
which is `Date.now` based (`SupabaseStore.nextStamp`).

This is evidence for the open schema ruling in decision 0001
(`docs/decisions/0001-schema-shape.md`), which already specifies hybrid
last write wins per whole record. The drill confirms the implementation
does exactly that, and prices what it costs.

## Behavior per scenario

| # | Scenario | Result |
|---|----------|--------|
| 1 | Same item, same field, both edit offline; earlier editor syncs first | Later stamp wins on both devices and the server |
| 2 | Same, later editor syncs first | Same winner. Sync order is irrelevant; only the stamp decides. The earlier edit is retired at push time and overwritten by the pull in the same sync run |
| 3 | Same item, disjoint fields (one renames, one edits notes) | NO merge. The later whole record wins; the rename is gone from both devices and the server payload. The edits could have been merged field by field and were not |
| 4 | Same item, editor's clock 4 minutes fast, other edits later in real time | The fast clock wins. "Last write" means last by device clock, not last in real time |
| 5 | Same item, exact stamp tie, different payloads | Deterministic tie break: the lexicographically larger serialized payload wins on every replica, after extra sync rounds (the winner re stamps and re pushes). Replica convergence is eventual, not immediate |
| 6 | Losing device edits the winning record afterwards | Syncs normally. A loss does not wedge the record or the outbox |
| 7 | Different items edited concurrently | Both edits survive on both devices |
| 8 | Different items created offline on each device | Both survive on both devices |
| 9 | Trip title edited concurrently | Same per record last write wins as items |
| 10 | Item events appended on both devices | Both survive everywhere. The append only log is the one surface that loses nothing |
| 11 | Edit, then a later delete on the other device | Item gone everywhere; the edit is gone with it. Server holds a tombstone |
| 12 | Delete, then a later edit on the other device; deleter syncs last | The edit wins. The deleting device gets the item BACK on its next sync: its delete is silently undone |
| 13 | Delete and edit at the exact same stamp, either sync order | Delete wins both ways (decision 0001's tie rule) |
| 14 | Day deleted on one device, an item in that day edited on the other | No cascade. The item survives on both devices, still pointing at the deleted day id: an orphan record |

## Cross cutting answers

- Which edits win: the one with the highest client `updated_at` stamp,
  per whole record. Never per field, never by sync order, never by
  server arrival order at the client layer.
- Is any edit silently lost: yes, by design, in scenarios 2, 3, 4, 11,
  and 12. In every loss the losing value ends up NOWHERE: not on either
  device, not in the server payload, not in the event log (no event is
  written for a sync overwrite), not in undo history (sync applies
  through the local store, below the repo's undo seam).
- Do conflicts surface to the user: no. There is no conflict state,
  list, flag, or message anywhere in the sync layer. After every
  resolution in the drill, both devices report sync status `idle`,
  outbox empty, quarantine empty: indistinguishable from a clean sync
  in which nothing conflicted. (The one conflict the app does show, the
  changed reimport flag, is an import seam, not sync: see
  tests/tired-traveler.test.ts scenario 4.)
- Concurrent edits to different items are safe; to the same item they
  are a coin weighted by device clocks.

## Confirmed defects vs documented behavior

Documented behavior (decision 0001, working as specified, listed here
because the user visible effect is data loss): scenarios 2, 3, 11, 12,
13. No fix attempted: any fix (field merge, conflict copies, surfacing)
is a sync redesign and a schema ruling, not a local patch.

Findings recorded, no fix attempted:

1. Clock skew decides conflicts (scenario 4). A device minutes fast
   beats genuinely later edits from correct clocks. Production
   mitigation exists but is partial: the `envelope_guard` trigger in
   supabase/schema.sql clamps stamps more than 5 minutes ahead to
   server time. Skew inside 5 minutes still wins, and the drill's fake
   server does not model the clamp. Owner decision: accept, or move
   ordering toward the recorded alternative in decision 0001 (server
   acceptance order, GPT's position).
2. Orphaned children after a parent delete (scenario 14). Deleting a
   day tombstones only the day; items under it keep syncing and
   survive, referencing a day that no longer exists on any device.
   Nothing in the sync layer cascades, blocks, or repairs this. Owner
   decision: cascade, detach, or leave to read time derivation (the
   branch precedent in decision 0001 point 6 leaves branch orphans to
   derivation; days have no equivalent ruling).
3. Tombstone race at the server guard (code read, not drill executed).
   The client retires a tombstone that is older than the live record
   (the fresh preflight in `pushEntry`), but the production
   `envelope_guard` accepts a tombstone unconditionally, however old.
   A tombstone that passes the client preflight and is then overtaken
   by a newer edit before the upsert lands will delete that newer edit
   on the server. The source comment in `pushEntry` already names this
   gap ("closing it fully needs the server guard to order tombstones
   by stamp too"). Owner decision: order tombstones by stamp in the
   guard, accepting that delete then no longer wins unconditionally
   server side.
4. Tie resolution is payload lexicography (scenario 5). Correct and
   deterministic, but arbitrary: with equal stamps the winner is
   whichever record happens to serialize larger, and convergence needs
   extra sync rounds. Exact ties need identical millisecond stamps, so
   this is a corner case, recorded for completeness.

## What the drill did not cover

- The production server guard's stale write rejection and 5 minute
  clamp (the fake server accepts upserts unconditionally, like the
  existing account sync suite). Production outcomes above are reasoned
  from supabase/schema.sql, not executed.
- Two different accounts sharing one trip (trip_members). The drill is
  one account on two devices; cross account conflicts ride the same
  per record rule, but membership loss mid conflict is untested.
- Local only collections (photos, companions, votes, cost splits,
  recaps, undo, field confirmations) never sync, so they cannot
  conflict; they can, however, silently diverge between devices.
