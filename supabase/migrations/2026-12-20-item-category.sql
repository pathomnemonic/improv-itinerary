-- Additive. APPLIED to the live project on Dec 20, 2026 and verified (leg 15 settlement). The client keeps reading the payload first.
-- Items gain an optional category (transit, food, sight, activity, stay, shopping, rest, other),
-- written when the traveler's AI labels a stop in the import. Old rows and old clients are unaffected.
alter table daybench.items add column if not exists category text;

update daybench.items
set category = payload ->> 'category'
where category is null and payload ->> 'category' is not null;
