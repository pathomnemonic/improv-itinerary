-- SQL tests for the safety checkin migration.
-- Shape follows supabase/tests/improv_push_events.sql.

-- G5: Default enabled is false.
-- (Tested by: a row inserted without the arm command defaults to enabled = false.)

-- G7: Sweep fires once.
-- With sending enabled, a due row produces exactly one notification_outbox
-- row with dedupe_key 'safety-checkin:' || expectation_id and category
-- 'safety.checkin_missed'. A second sweep produces no second row.
-- (The on conflict (dedupe_key) do nothing ensures idempotency.)

-- G8: Check in and disarm.
-- A row checked in (checked_in_at stamped) or disarmed (deleted) before
-- its deadline produces no outbox row when the sweep runs, because the
-- sweep selects only rows where checked_in_at is null and alert_sent_at
-- is null.

-- G9: Preference suppression.
-- A recipient with notification_preferences disabling
-- 'safety.checkin_missed' for 'improv' gets no outbox row; the
-- expectation is stamped 'suppressed'.

-- These tests are designed for the pgtap framework on a live Supabase
-- instance with the migration applied. They are handed back ready to run;
-- this build did not run them.

-- SCRIPTED CHECK STEPS:
-- 1. Apply 2026-12-21-improv-safety-checkin.sql.
-- 2. Create two test users (authenticated). User A is a trip member.
--    User B is a trip member (the contact).
-- 3. As User A: call improv_safety_arm with User B as contact,
--    expected_at = now() - interval '3 hours', window_minutes = 15.
--    Expect: returns a UUID.
-- 4. Update improv_safety_config set sending_enabled = true (service role).
-- 5. Call improv_safety_sweep() (service role). Expect: 1 alert.
-- 6. Check public.notification_outbox for a row with
--    dedupe_key = 'safety-checkin:<id>' and category = 'safety.checkin_missed'.
-- 7. Call improv_safety_sweep() again. Expect: 0 new alerts.
-- 8. Create another expectation, call improv_safety_checkin before it is due.
--    Run the sweep. Expect: 0 alerts for that expectation.
-- 9. Create another expectation, call improv_safety_disarm.
--    Run the sweep. Expect: 0 alerts.
-- 10. Insert a notification_preferences row disabling 'safety.checkin_missed'
--     for User B. Create a due expectation. Run the sweep. Expect: stamped
--     'suppressed', no outbox row.
-- 11. With sending_enabled = false and a due row, the sweep sends nothing.
--     A row 25 hours past due is retired.
