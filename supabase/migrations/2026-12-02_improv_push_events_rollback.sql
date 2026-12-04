-- Rollback for 2026-12-02_improv_push_events.sql: the producer was
-- the only object that migration created.
drop function if exists daybench.enqueue_push_event(
  uuid, text, text, text, jsonb, text, integer, text, text, uuid
);
