-- AI replan: per day route budgets and a queue that never drops a request (decision 0003).
-- Written and read only by the `replan` edge function with the service role. Apply once; safe to re-run.
create table if not exists daybench.replan_usage (
  day date not null,
  route_id text not null,
  tokens bigint not null default 0,
  primary key (day, route_id)
);
create table if not exists daybench.replan_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  -- The stripped payload: times, durations and scrubbed labels only. No names or references.
  request jsonb not null,
  enqueued_at timestamptz not null default now(),
  tries integer not null default 0,
  result jsonb,
  done_at timestamptz
);
create index if not exists replan_queue_user_idx on daybench.replan_queue (user_id, enqueued_at);
alter table daybench.replan_usage enable row level security;
alter table daybench.replan_queue enable row level security;
revoke all on daybench.replan_usage, daybench.replan_queue from public, anon, authenticated;
create or replace function daybench.replan_add_usage(p_day date, p_route text, p_tokens bigint) returns void
language sql security definer set search_path = daybench as $$
  insert into daybench.replan_usage (day, route_id, tokens) values (p_day, p_route, p_tokens)
  on conflict (day, route_id) do update set tokens = daybench.replan_usage.tokens + excluded.tokens
$$;
revoke all on function daybench.replan_add_usage(date, text, bigint) from public, anon, authenticated;
