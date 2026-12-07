-- Sync of undo entries and field confirmations, plus trip member faces.
-- Apply once. Safe to re-run.

-- 1. Undo entries: admit the 'edit' kind and record who wrote each entry.
alter table daybench.undo_entries drop constraint if exists undo_entries_kind_check;
alter table daybench.undo_entries
  add constraint undo_entries_kind_check
  check (kind in ('reflow', 'disruption', 'branch', 'generic', 'edit'));
alter table daybench.undo_entries
  add column if not exists created_by uuid default auth.uid();

-- 2. Field confirmations: who confirmed, and the value that was confirmed.
alter table daybench.field_confirmations
  add column if not exists created_by uuid default auth.uid();
alter table daybench.field_confirmations
  add column if not exists value text;

-- 3. Members see each other's name and traveler look (never passport, currency or pacing).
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
