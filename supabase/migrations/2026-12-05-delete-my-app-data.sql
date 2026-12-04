-- APPLIED to the live project on Dec 4, 2026 (Supabase
-- replaqmcwynrxclunkck) and verified with a two user round trip:
-- the caller's owned trips and all cascaded children were removed,
-- their membership on another user's trip was removed while that
-- trip and its owner's data stayed intact, the auth.users row was
-- untouched (sign in still worked), and a bare anon call was refused
-- (42501). Full record:
-- goals/all-apps-on-one-supabase-then-the-app-stores/hidden_files/improv-delete-migration-2026-12-04.md
-- Store requirement: an in app way to delete the
-- traveler's data (Apple guideline 5.1.1(v), Google Play account deletion).
--
-- daybench.delete_my_app_data() removes everything this app holds for the
-- signed in user on the shared project: the trips they own (the child
-- tables cascade from daybench.trips), their membership rows on other
-- people's trips, their feedback rows, and their entitlement row. It does
-- NOT delete the auth.users row: that account is shared with the other
-- apps on the project, so deleting it here would delete their sign in to
-- those apps too. Whether to also offer full account deletion is an
-- owner decision recorded in docs/launch-readiness.md (open question 1).
--
-- Review before applying: confirm every child table of daybench.trips
-- cascades (schema.sql), and that share_links / undo_entries /
-- field_confirmations / trip_comments / item_events cascade from trips or
-- are cleared explicitly below. daybench.trip_members_guard may refuse to
-- delete a membership row directly: if it does, delete through
-- daybench.leave_trip for each membership instead of the plain delete.

create or replace function daybench.delete_my_app_data()
returns void
language plpgsql
security definer
set search_path = daybench, public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  -- Trips the user owns: children cascade.
  delete from daybench.trips where owner_id = uid;
  -- Membership on trips owned by others.
  delete from daybench.trip_members where user_id = uid;
  delete from daybench.pro_entitlements where user_id = uid;
  delete from public.feedback where user_id = uid;
end;
$$;

revoke all on function daybench.delete_my_app_data() from public, anon;
grant execute on function daybench.delete_my_app_data() to authenticated;
