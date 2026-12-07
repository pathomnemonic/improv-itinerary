# 0003: AI replan as a server side function (decided Dec 7, 2026)

Decided jointly by Orion and the build session. Extends 0002: this is the way around the no built in model boundary while the traveler never leaves the app.

## Shape

Propose, validate, repair is mandatory; never a single call. `src/core/replan-engine.ts` (copied byte for byte to `supabase/functions/replan/engine.ts`, a test keeps them equal) strips the payload, asks a route for a proposal, checks hard rules (bookings locked and unmoved, no overlaps, durations kept, nothing before now or after 1 AM, every block kept or dropped), and sends violations back as a repair request, up to two rounds, with a parse failure counted as one.

Route order: Gemini 3.5 Flash (thinking budget set in the request), Gemini 3.5 Flash Lite, Groq gpt-oss-120b, Qwen on Groq, then client routes the response names in `next`: the on device model, the traveler's own AI window, the send out handoff. Not Gemini 2.5 Flash (closed to new users).

Keys are server side only (`GEMINI_API_KEY`, `GROQ_API_KEY`). Orion sets them and applies `supabase/migrations/2026-12-07-replan-budget-queue.sql`.

## Never a dead end

429s back off (the server's retry-after, else 500 ms doubling), then the next route is tried. Per run call cap and per route daily token ceilings (`REPLAN_DAILY_TOKENS`) apply. When every route is spent the request is queued, never dropped, and the reply carries quick tap options (`shift-later`, `drop-optional`, `keep-bookings-only`) for the traveler to use meanwhile. The app polls the queue entry.

## Privacy

Names, emails, phones, links and booking references are removed before anything leaves the server; bookings go out as "Booked item" with times only; ids are positional. The payload is treated as publishable because the Gemini free tier may use prompts to improve Google products. The queue stores only the stripped payload.

## Evidence (Orion's test, improv-free-model-replan-test-2026-12-07)

Flash 4 of 6 finals, about 6,613 tokens per success, about 400 replans a day. Flash Lite 3 of 6, about 3,401 tokens, about 265 a day. Groq gpt-oss-120b about 19 a day. Every parseable final passed the hard rules. Those token figures seed the engine's per route budgets.

## Rules that do not change

Nothing a model returns is applied directly: a valid proposal lands in the review queue. Bookings never move.
