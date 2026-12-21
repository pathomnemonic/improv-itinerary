# Shared Trip Space: Backend Design Note

## How the pieces fit together

### Presence and live cursors
Presence rides a Supabase Realtime presence channel per trip (`trip-presence:<trip_id>`), implemented in `src/services/collaboration.ts`. Each participant tracks their `user_id`, label, and `online_at` timestamp. The channel is best effort: failure means an empty room, never an error surface.

Live cursors are presence payloads. Nothing durable stores them. A member who joins late sees reactions and nudges but no cursor history. **Do not build a cursor store.**

### Reactions (`daybench.trip_reactions`)
Append or toggle rows keyed by their own UUIDs. Two partial unique indexes enforce the toggle: one on `(trip_id, item_id, author_id, kind)` where `item_id is not null`, one on `(trip_id, day_id, author_id, kind)` where `day_id is not null and item_id is null`. Adding the same reaction twice leaves one row; removing it leaves none. Two members reacting at the same time cannot produce a merge conflict by construction.

### Nudges (`daybench.trip_nudges`)
Point to point rows between two trip members. Inserted through the `improv_nudge_send` command (which validates membership and prevents self nudging). Read status is stamped through `improv_nudge_read` (recipient only). A push notification is sent with category `collaborator.nudge` after a successful send.

### Plan merging
The plan itself keeps merging through the envelope engine: hybrid last write wins stamps, tombstones, and the envelope guard in `supabase/schema.sql`. Reactions and nudges are independent rows that do not interact with the plan's merge logic.

### Limits the design side must know
- Live cursors are presence payloads only. A member who joins late sees no cursor history.
- Reactions and nudges are durable, but presence and cursors are not.
- Opt in location sharing (`src/services/location-share.ts`) is a separate system and is not touched by this build.
