# Account profile

The profile lives in `daybench.profiles` (one row per user, owner only). The device keeps a copy
only as the offline cache and, signed out, as the whole profile. Code: `src/core/profile.ts`
(shape, column map `PROFILE_COLUMNS`, merge rule), `src/services/profile-service.ts`
(sync, member faces), `src/ui/profile.ts` (card, status line).

Fields on the account: name, passport country, home currency, traveler look (avatar, skin),
travel pacing. Device settings (appearance, calm mode, which hand) stay on the device.

Rules: last edit wins by `updated_at`; an edit that cannot be saved stays marked unsent and is
retried (the card says so); a first sign in uploads an existing device profile instead of
losing it; an account copy that replaces the device one also updates the device look, pacing
and home currency (money defaults).

## What the client needs from the database

Columns read and written (change `PROFILE_COLUMNS` if the live names differ):
`user_id, display_name, passport_country, home_currency, traveler_look, pacing, updated_at` (live shape, Dec 7).
`traveler_look` is the look as the app serializes it, `{"avatar":"..","skin":".."}`. `updated_at` restamps itself on the
server, so the client does not send it. Clearing the home currency sends `null` for
`home_currency`, and clearing the traveler (resetting to default) sends `null` for
`traveler_look`, so the server column is set to null and other devices see the cleared state.

Trip members see each other's name and traveler look through a server function. The roster
shows "A trip member" only when the function returns no row for that user.

```sql
-- Live since Dec 7, 2026 (2026-12-07-sync-edit-created-by.sql).
create or replace function daybench.trip_member_faces(p_trip_id uuid)
returns table (user_id uuid, display_name text, traveler_look text)
language sql security definer set search_path = daybench, public stable as $$
  select p.user_id, p.display_name, p.traveler_look
    from daybench.trip_members m
    join daybench.profiles p on p.user_id = m.user_id
   where m.trip_id = p_trip_id
     and exists (select 1 from daybench.trip_members me where me.trip_id = p_trip_id and me.user_id = auth.uid());
$$;
revoke all on function daybench.trip_member_faces(uuid) from public, anon;
grant execute on function daybench.trip_member_faces(uuid) to authenticated;
```
