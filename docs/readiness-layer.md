# Practical readiness layer

Built Dec 12, 2026 from the owner's brief: vaccinations, paperwork windows, eSIM, insurance, cash and packing, computed from the itinerary and passed to the traveler's AI so plans come out trip ready.

## Shape

- `src/data/readiness-rules.ts`: the country rules table, data only, shipped in the app. No paid API, no continuous checking. Health (vaccines per country, malaria posture), visa routes, money posture, eSIM regions, plug types. Every entry has `sourceUrl` and `writtenAt` and ages on the entry rule policy (stale after 90 days, expired after 180; an expired entry raises a generic "check the official page" item with no quoted figures).
- `src/core/readiness-items.ts`: pure `computeReadinessItems(trip, days, items, todayISO, {home})`. Countries, entry dates and stay lengths come from `entryEvents`. Each item carries its own due date (`offsetDays` before the trip's first day).
- `src/core/readiness-layer.ts`: puts each item on the timeline as a generated Check (`sourceRef` `rl:<id>`, trip start anchor so it follows the trip's dates). Same create, keep, retire contract as `readiness-gen.ts`; a done check is never resurrected. Wired in `ensureReadiness` in `ui/app.ts`; the entry form reconciler ignores `rl:` checks.
- AI context: `readinessPromptBlock(items)` goes into `aiPromptText(trip, block)`, the whole trip prompt on the Plan tab. It holds only countries, dates and general rules: no names, bookings, references or the trip title (a test pins that).

## What it raises

- Health: hepatitis A, typhoid, Japanese encephalitis (from a 28 day stay), rabies before exposure (30 days, or a trek, monkey, jungle or cave stop in the plan). Lead time math: course span plus days to take effect, plus 14 days to book a clinic. `tight` still fits; `no-fit` says plainly the full course no longer fits and to ask a clinic today. Malaria is per country and always "a clinician's call". The app names no drug and no dose.
- Paperwork: passport validity past the return date (6 months unless the country list says 3), visa check per country with a planning buffer, never the official processing time, always "depends on your passport". Entry forms with windows (TDAC) stay with `readiness-gen.ts`.
- Connectivity: one regional eSIM for a route inside one region, a local SIM for a stay of about three weeks or more in one country, a compare prompt otherwise. No brands or prices.
- Money: cash posture per country, ATM in local currency and decline conversion, small bills where they matter, backup card kept apart.
- Insurance: cover spanning the whole trip dates, and a prompt to check whether a program, rotation, employer or card already attaches cover.
- Packing: hostel raises padlock and towel; boat, waterfall, snorkel, kayak raises a dry bag; adapter when the home plug types share nothing with a destination (asks for a home country when unknown).

## Not done, and why

- The day level replan prompt (`replan-engine.ts`, mirrored to the edge function) is unchanged on purpose: it returns block times only, so readiness lines would be noise there and would break the byte mirror. The whole trip prompt is where an AI fills in or adjusts a plan.
- The import hub's brand new trip prompt has no dates yet, so it carries no computed items.
- Entry form checks (TDAC and the other five) still have their deadline on the arrival date and name the window opening date in the title. Moving them to the window date is a separate change to `readiness-gen.ts` identity.

## Checked Dec 12 against official pages

CDC Travelers' Health destination pages (all 10 countries) were read: hepatitis A and typhoid recommendations, Japanese encephalitis (a month or more, or shorter with rural or outdoor exposure), rabies (a provider's call, weighing animal exposure and access to care) and the malaria areas match, and the malaria notes were tightened to CDC's wording. Not confirmed: dose counts and spacing (the CDC disease pages have moved), the Indonesia and Nepal visa pages and the Thai TDAC page (blocked or script rendered), the IEC plug list (blocked). The India e-Arrival 72 hour window and the Lao eVisa and Philippine eTravel sites match. Plug types and cash notes are still from general knowledge.

## Needs the owner or Orion

The rules table was written from general knowledge, on Dec 12, with official source pages named, and not checked against those pages. Treat every figure (vaccine lead times, malaria areas, visa routes, cash notes, plug types) as a starting point to verify before launch. A wrong entry is fixed in `readiness-rules.ts` only. Health wording was kept to "ask a travel clinic"; a clinician or the owner should read it once.
