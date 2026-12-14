// Generates the additive column migration from COLUMN_MAP, so the SQL and the codec cannot drift
// (tests/sync-columns.test.ts compares the committed file with this output).
import { COLUMN_MAP, type ColKind, type SyncedCollection } from './sync-columns';

export const TABLE: Record<SyncedCollection, string> = {
  trips: 'trips', days: 'days', branches: 'branches', items: 'items', checks: 'checks',
  events: 'item_events', companions: 'companions', votes: 'votes', costSplits: 'cost_splits',
};
// Parents first, so reference backfill can resolve against client_id.
const ORDER: SyncedCollection[] = ['trips', 'days', 'branches', 'items', 'checks', 'events', 'companions', 'votes', 'costSplits'];

const SQL_TYPE: Record<ColKind, string> = { text: 'text', int: 'integer', num: 'numeric', bool: 'boolean', date: 'date', ts: 'timestamptz', json: 'jsonb', ref: 'uuid', refs: 'uuid[]', texts: 'text[]' };

/** The referenced table of each ref column, by record key. */
const REF_TARGET: Record<string, SyncedCollection> = {
  dayId: 'days', itemId: 'items', forCheckId: 'checks', reservedItemId: 'items', recurrenceOf: 'checks',
  branchId: 'branches', companionId: 'companions', companionIds: 'companions', settledCompanionIds: 'companions',
};

function scalar(kind: ColKind, key: string): string {
  const p = `payload -> '${key}'`;
  const s = `payload ->> '${key}'`;
  switch (kind) {
    case 'text': return `case when jsonb_typeof(${p}) = 'string' then ${s} end`;
    case 'int': return `daybench._bf_int(${s})`;
    case 'num': return `daybench._bf_num(${s})`;
    case 'bool': return `case when jsonb_typeof(${p}) = 'boolean' then (${s})::boolean end`;
    case 'date': return `daybench._bf_date(${s})`;
    case 'ts': return `daybench._bf_ts(${s})`;
    case 'json': return `nullif(${p}, 'null'::jsonb)`;
    case 'texts': return `case when jsonb_typeof(${p}) = 'array' then array(select jsonb_array_elements_text(${p})) end`;
    default: return 'null';
  }
}

export function generateSyncColumnsSql(): string {
  const out: string[] = [];
  out.push(`-- Synced records get real columns (decision 0004, column map in docs/sync-columns-map.md).
-- GENERATED from src/services/sync-columns.ts by src/services/sync-columns-sql.ts; do not edit by hand
-- (tests/sync-columns.test.ts fails if this file drifts). Regenerate: UPDATE_SQL=1 npx vitest run tests/sync-columns.test.ts
--
-- DRAFT, NOT APPLIED. Phase B of docs/sync-columns-plan.md: additive only. Nothing is dropped or
-- constrained, payload stays and is still written by every client, old clients keep working.
-- Safe to re-run. Apply to a staging project first, after the two Pro migrations.
--
-- What it does, per table: adds nullable typed columns plus client_id and extras; backfills them from
-- payload with the table's envelope trigger disabled (so synced_at, the pull cursor, is not bumped and
-- no client re-pulls everything); then resolves reference columns through the parents' client_id.
-- Tombstone rows (payload is only an id marker) keep null columns. A value that does not parse stays
-- null and its original is still in payload; the report at the end counts them.
begin;

create or replace function daybench._bf_int(v text) returns integer language plpgsql immutable as $$
begin return round(v::numeric)::integer; exception when others then return null; end $$;
create or replace function daybench._bf_num(v text) returns numeric language plpgsql immutable as $$
begin return v::numeric; exception when others then return null; end $$;
create or replace function daybench._bf_date(v text) returns date language plpgsql immutable as $$
begin return v::date; exception when others then return null; end $$;
create or replace function daybench._bf_ts(v text) returns timestamptz language plpgsql immutable as $$
begin return v::timestamptz; exception when others then return null; end $$;
`);
  for (const c of ORDER) {
    const t = TABLE[c];
    out.push(`-- ${t}`);
    out.push(`alter table daybench.${t} add column if not exists client_id text;`);
    out.push(`alter table daybench.${t} add column if not exists extras jsonb not null default '{}'::jsonb;`);
    for (const s of COLUMN_MAP[c]) out.push(`alter table daybench.${t} add column if not exists ${s.col} ${SQL_TYPE[s.kind]};`);
    out.push(`create index if not exists ${t}_client_id_idx on daybench.${t} (trip_id, client_id);`);
    out.push('');
  }
  out.push(`-- Backfill. Triggers off for the duration: the envelope guard would otherwise restamp synced_at.`);
  for (const c of ORDER) out.push(`alter table daybench.${TABLE[c]} disable trigger ${TABLE[c]}_envelope;`);
  out.push('');
  for (const c of ORDER) {
    const t = TABLE[c];
    const specs = COLUMN_MAP[c];
    const keys = ['id', 'tripId', ...specs.map((s) => s.key)];
    const nullKeys = specs.filter((s) => s.optional)
      .map((s) => `case when payload -> '${s.key}' = 'null'::jsonb then '${s.key}' end`);
    const sets: string[] = [`client_id = payload ->> 'id'`];
    for (const s of specs) if (s.kind !== 'ref' && s.kind !== 'refs') sets.push(`${s.col} = ${scalar(s.kind, s.key)}`);
    const nk = nullKeys.length ? `array_remove(array[${nullKeys.join(', ')}], null)` : `'{}'::text[]`;
    sets.push(`extras = (payload - array[${keys.map((k) => `'${k}'`).join(', ')}])
      || case when cardinality(${nk}) > 0 then jsonb_build_object('__nullKeys', to_jsonb(${nk})) else '{}'::jsonb end`);
    out.push(`update daybench.${t} set\n  ${sets.join(',\n  ')}\nwhere client_id is null and jsonb_typeof(payload) = 'object' and payload ? 'id' and not (payload - 'id' = '{}'::jsonb);`);
    out.push('');
  }
  out.push(`-- Reference columns, resolved through the parents' client_id (the uuid is a one way hash).`);
  for (const c of ORDER) {
    const t = TABLE[c];
    for (const s of COLUMN_MAP[c]) {
      if (s.kind === 'ref') {
        const target = TABLE[REF_TARGET[s.key]];
        out.push(`update daybench.${t} x set ${s.col} = p.id from daybench.${target} p
where x.${s.col} is null and p.trip_id = x.trip_id and p.client_id = x.payload ->> '${s.key}' and x.client_id is not null;`);
      } else if (s.kind === 'refs') {
        const target = TABLE[REF_TARGET[s.key]];
        out.push(`update daybench.${t} x set ${s.col} = s.arr from (
  select x2.id, array_agg(p.id order by e.n) as arr, count(*) as c
  from daybench.${t} x2
  cross join lateral jsonb_array_elements_text(x2.payload -> '${s.key}') with ordinality e(v, n)
  join daybench.${target} p on p.trip_id = x2.trip_id and p.client_id = e.v
  where x2.${s.col} is null and x2.client_id is not null and jsonb_typeof(x2.payload -> '${s.key}') = 'array'
  group by x2.id) s
where s.id = x.id and s.c = jsonb_array_length(x.payload -> '${s.key}'); -- all or nothing: a partly resolved list stays null`);
      }
    }
  }
  out.push('');
  for (const c of ORDER) out.push(`alter table daybench.${TABLE[c]} enable trigger ${TABLE[c]}_envelope;`);
  const refsReport = ORDER.flatMap((c) => COLUMN_MAP[c].filter((x) => x.kind === 'ref' || x.kind === 'refs').map((x) =>
    `  select '${TABLE[c]}' as t, '${x.col}' as col, count(*) as n from daybench.${TABLE[c]} where ${x.col} is null and client_id is not null and jsonb_typeof(payload -> '${x.key}') in ('string', 'array')`)).join('\n  union all\n');
  out.push(`
drop function daybench._bf_int(text);
drop function daybench._bf_num(text);
drop function daybench._bf_date(text);
drop function daybench._bf_ts(text);

-- Report: rows that still lack client_id (tombstones, malformed payloads) and refs left unresolved.
-- Review these numbers before phase C; nothing here changes them.
select 'rows without client_id' as what, t, n from (
${ORDER.map((c) => `  select '${TABLE[c]}' as t, count(*) filter (where client_id is null and not deleted) as n from daybench.${TABLE[c]}`).join('\n  union all\n')}
) r;

-- Reference columns left null although the payload names a target (a missing parent, or a value that
-- is not a string). The payload still holds the original, so nothing is lost.
select 'unresolved reference' as what, t || '.' || col as t, n from (
${refsReport}
) r where n > 0;

commit;
`);
  return out.join('\n');
}
