# F15. Shared trip space backend (D6)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Build.** A presence channel per trip over Supabase Realtime (the free tier allows it): `presence` carries `{ memberId, name, color, lastStopId?, lat?, lon? }`, with `lat` and `lon` only present when that member has switched on location sharing for this trip. Reactions and nudges are rows in an existing collaboration table or one new table `daybench.trip_reactions (trip_id, item_id, member_id, kind, created_at)`; migration is a SQL file Orion applies on his own say. Conflict free merging: last writer wins per field with the field confirmations already in `relational-sync.ts`; do not add a CRDT library.

**Throttle (from the free tier cost review).** Supabase Free allows 200 concurrent Realtime connections and 2 million messages a month. So: presence and cursor updates are sent at most once per 2 to 5 seconds (default 3), only while the shared screen is open, as ephemeral broadcast, never written as rows. Unsubscribe from the channel when the screen closes or the app backgrounds. Reactions and nudges are rare, durable events and may be rows. Add a test that a burst of 100 local movements produces at most one broadcast per throttle window.

**Must not.** Broadcast location by default. Keep presence after the last member leaves for more than 60 seconds.

**Cost.** One realtime channel per open trip; stay inside the free tier's concurrent connection limit and say how many travelers that supports in `docs/cost-review.md`.

---

