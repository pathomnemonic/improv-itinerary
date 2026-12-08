# Account deletion

Settings, Your data, "Delete my account". Decided Dec 8, 2026: deletion is siloed per app on the shared sign in.

## Flow
1. Client: Apple identities re-authorize on device (cancel changes nothing) to get a fresh authorization code.
2. Client calls `daybench.delete_my_app_data()` (applied): removes app data, transfers shared trips to a companion, deletes solo trips, removes trip_members, pro_entitlements, feedback.
3. Client invokes edge function `delete-account` (verify_jwt on). It checks app rows are gone, calls `public.close_app_membership(p_user, 'improv')`, and:
   - other apps still hold memberships: keep the auth user (`kept-shared`);
   - none remain: revoke the Apple token, then delete the auth user (`deleted`);
   - Apple identity but no code or no Apple config: keep the account (`kept-needs-apple`).
4. Client signs out locally and shows the message for the outcome.

Fails closed: registry unreadable gives 503 and changes nothing.

## Needs the backend owner
- `public.close_app_membership(p_user uuid, p_app text) returns integer`: security definer, service_role only, idempotent. Closes this app's membership row and returns how many memberships the user has in OTHER apps. Not in this repo.
- Function secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (.p8 text), optional `APPLE_CLIENT_ID` (default com.improvitinerary.app).
- Deploy `supabase/functions/delete-account` with verify_jwt on, then test with a real Apple account on a device. Apple revocation cannot be exercised without credentials.
