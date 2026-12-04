# Launch readiness (Dec 5, 2026)

Shared status between the review agent (Claude) and Orion. Update the table
and the log below when something changes, so both sides read the same state.
Owner: the owner. Branch: `claude/amazing-brown-tkzqui`.

## Corrections to the first assessment

The first readiness answer (Dec 4) said these were missing. They exist; the
real gap is stated instead.

| Claimed missing | What exists | Real remaining gap |
|---|---|---|
| Vault encryption | AES-GCM at rest, non extractable key, biometric session gate (`services/vault-crypto.ts`, `vault-lock.ts`) | Metadata (names, sizes) is plaintext by design; needs a real device pass |
| Crash and error monitoring | On device error log, export, opt in attach to feedback (`services/error-log.ts`, `feedback.ts`) | Deliberately no remote crash reporting. Owner decision whether to add one (would need a privacy policy line) |
| Onboarding | Three slide first run, replayable (`ui/onboarding.ts`) | None that blocks launch; first trip is created by import or builder, not by onboarding |
| Thin destination content | Safety, emergency and health content for about 28 countries (`data/essentials-content.ts`), phrase packs for 4 | Content is authored, not verified (see its source note). Verify before launch |
| Privacy policy | `public/privacy.html` existed | It was WRONG on two points (see below); fixed in this pass, needs owner review |

Privacy policy errors found and fixed: it said the app makes no network
calls while sync is off (false: tiles, routes, weather, holidays, exchange
rates and place details are fetched on use) and that sign in is email link
only (false: password, Google and Apple exist). A store review or a user
would have caught this. Re-read it before publishing.

## Done in this pass (Claude)

- In app data deletion: Settings, Your data. Erase everything on this device
  (`services/wipe-device.ts`, tested) and, when signed in, delete the account
  data this app keeps (`AuthService.deleteMyAppData`, calls the RPC below).
- `supabase/migrations/2026-12-05-delete-my-app-data.sql`: DRAFT, NOT APPLIED.
- Privacy policy corrected; `public/terms.html` drafted; Terms link in Settings.
- Provider configuration by build variable: `VITE_TILE_URL`,
  `VITE_TILE_ATTRIBUTION`, `VITE_OSRM_URL` (see `.env.example`). Defaults are
  unchanged, so nothing breaks until Orion sets production values.
- Importer hardening: a reply with an example block before the real itinerary
  now picks the right one; `tests/itinerary-json-messy.test.ts` pins 13 messy
  reply shapes (fences, chatter, smart quotes, comments, BOM, truncation).
- Store copy and privacy label answers: `docs/store-listing.md`.

## For Orion (needs accounts, devices or the live project)

Ordered. Each item says what done looks like.

1. **Repo recreation.** Create the new private repo as Improv Itinerary from
   the scrubbed tree, then run `scripts/scan-personal.sh` and `--history` on
   it. Done: both pass, or every remaining hit is confirmed fictional and
   added to the scanner's allow list with a reason. Current tree hits: dev
   email samples in `src/dev/ondevice-cases.ts` and `TEST…` references in
   fixtures (all fictional).
2. **Apply the backend.** Review `supabase/schema.sql` (leg 1 hardened
   schema) and the migrations in `supabase/migrations/`, apply to a STAGING
   project first, run `supabase/tests`, then production. Wire
   `supabase-store.ts` (leg 2 sync) behind the existing toggle. Done: two
   devices converge in the sync conflict drill (`docs/sync-conflict-drill.md`).
3. **Decide account deletion scope** (open question 1). The Supabase project is
   shared across apps. `delete_my_app_data` deletes only this app's data and
   leaves the shared `auth.users` row. Apple's rule is about deleting the
   account; if sign in is shared, either (a) add an edge function that deletes
   the auth user, accepting that it removes their other apps' sign in, or
   (b) give this app its own auth project. Owner call; record it here.
4. **Production map services.** Choose a tile provider and a routing
   host. The public OSM tile server and the public OSRM demo are development
   only (usage policies forbid app scale traffic, and OSRM receives exact stop
   coordinates). Set the three `VITE_` variables in Codemagic. Done: the
   attribution matches the provider's terms; no request to
   `tile.openstreetmap.org` or `router.project-osrm.org` in a production
   build.
5. **Signed builds on real devices.** Codemagic iOS and Android builds,
   TestFlight and Play internal. Test list: notifications (scheduled and
   push), location, screen wake lock in the wallet, PDF open, safe areas,
   View Transitions fallback on iOS 17 and older, backdrop-filter cost, sql.js
   memory on a low end phone, offline start, vault biometric unlock, deep
   link sign in return. Anything that breaks goes back to Claude as a
   concrete repro.
6. **Store submission.** Use `docs/store-listing.md`. Needs: developer
   accounts, screenshots from a real device (Lagoon and Sand), age rating,
   support URL, privacy URL (`privacy.html` hosted), terms URL.
7. **Real AI imports.** Run the import prompt (Settings or Home, Import) in
   ChatGPT, Claude and Gemini on three real trips each, paste the replies,
   and send Claude any reply the importer rejected or mangled.
8. **Content verification.** Cross check emergency numbers and entry rules in
   `data/essentials-content.ts` against official sources for the countries
   you will feature at launch.
9. **Optional.** Remote crash reporting (owner decision; needs a policy
   line), a hosted tile style that is lighter than OSM, flight status provider
   (`departureUtc` fields are ready).

## Not mine to decide (owner)

- Pricing and the Pro tier boundaries (`services/pro.ts` exists).
- Whether to keep the personal contact email in the policy and terms
  (`patho.mnemonic1@gmail.com`); `patho.mnemonic1@gmail.com` is the app's
  public address.
- Legal review of the policy and terms drafts.

## Log

- Dec 5: first version. Claude finished the in repo items above.
