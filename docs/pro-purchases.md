# Pro purchases

Decided Dec 11, 2026 (the owner): Pro is visible and buyable in the app, with a full in app purchase flow. Nothing about Pro ships half built.

## What Pro is
One feature: cloud reading of a pasted confirmation (`parse-document`, tier 3). Everything else stays free. The paywall (`core/pro-offer.ts` `PRO_BENEFITS`) lists exactly that. Adding a Pro feature means adding it there, building it, and gating it on the server.

## The flow
1. Settings, Pro card (`ui/pro-settings.ts`): the benefit, a button per plan with the STORE's own price, Restore purchases, the renewal terms and links to Terms and Privacy. Visible always; on the web it says Pro is bought in the iPhone or Android app.
2. Buy (`services/pro-purchases.ts`): the store sheet opens through `services/purchases.ts` (the `@capgo/native-purchases` plugin, registered by name behind `PurchaseService`). The purchase is tagged with the signed in user's id (Apple appAccountToken, Google obfuscated account id).
3. The app sends only a transaction id or purchase token to the `verify-purchase` edge function. The function asks Apple (App Store Server API) or Google (Play Developer API) directly, checks the bundle or package, that the product is one of the two Pro products, and that the account tag equals the signed in user, then calls `daybench.pro_record_purchase`, which writes `daybench.pro_entitlements`.
4. Pro is on only when `get_my_pro()` says so. The app never turns Pro on from the store alone.
5. Restore purchases: store sync, then the same confirmation. Re-check: on launch, sign in, coming back to the app, and store updates, the app sends what the store holds, or `{refresh: true}` so the server re-asks the store about the recorded purchase (renewals, expiry, refunds).
6. Server side enforcement: `parse-document` checks `get_my_pro()` with the caller's own token (`pro-check.ts`) and answers `pro_required` otherwise. The app gate is only a courtesy.
7. A subscription belongs to the account that bought it. A purchase tagged for another account is refused (`other-account`). One subscription follows one account at a time.
8. Account deletion: the entitlement row is deleted by `delete_my_app_data`; a trigger deletes the purchase rows with it. Deleting an account does not cancel the subscription, and the delete confirmation says so.

## For Orion (App Store Connect, Play Console, project)
**Apple (App Store Connect)**
- Agreements, Tax and Banking: the Paid Apps agreement must be active.
- Subscription group "Improv Pro" with two auto renewable subscriptions, product ids EXACTLY `com.improvitinerary.app.pro.monthly` (1 month) and `com.improvitinerary.app.pro.yearly` (1 year). Same group, yearly ranked above monthly. No introductory offers or promotional offers for now (the paywall would have to disclose them).
- Prices are the owner's call. Set them in App Store Connect; the app shows whatever is set. Localized display name and description for each (for example "Pro, monthly": "Cloud reading of pasted confirmations").
- Review screenshot for each subscription (the Settings Pro card) and the review note: Pro is bought in Settings, Pro card; cloud reading is the feature.
- App ID: enable the In-App Purchase capability (the Codemagic signing profile must include it).
- Users and Access, Integrations, In-App Purchase: create a key. Set the function secrets `APPSTORE_ISSUER_ID`, `APPSTORE_KEY_ID`, `APPSTORE_PRIVATE_KEY` (the .p8 text; `\n` escapes are accepted). Optional `APPSTORE_BUNDLE_ID`.
- App Review: sandbox purchases hit the production function; it asks Apple's production host first and the sandbox host on not found, so the review build works. Give the reviewer a demo account with the sign in described in the review notes; the subscription is bought in the sandbox, no demo subscription is needed.
- Reply to the open 3.1.1 rejection: Pro is now sold with Apple in app purchase and nothing sends users to a website to buy.

**Google (Play Console)**
- Subscription `com.improvitinerary.app.pro.monthly` with one base plan (monthly, auto renewing) and `com.improvitinerary.app.pro.yearly` with one base plan (yearly). Same ids as Apple. No offers.
- Create a service account, link it under Setup, API access, grant it View financial data and Manage orders and subscriptions. Set secrets `GOOGLE_PLAY_CLIENT_EMAIL` and `GOOGLE_PLAY_PRIVATE_KEY`. Optional `GOOGLE_PLAY_PACKAGE`.
- Add license testers for the closed test.

**Project**
- Apply `supabase/migrations/2026-12-11-pro-purchases.sql` (tables, `pro_record_purchase`, cleanup trigger). Review first.
- Then apply `supabase/migrations/2026-12-13-pro-record-purchase-max-until.sql` (replaces `pro_record_purchase` only). It fixes a bug where re-checking an older, lapsed purchase could shorten a current paid entitlement: the account's access is now the latest end date across all its purchases (a later manual grant still wins), and when a purchase moves between accounts the old account is recomputed. This SQL has not been run against a database from the repo; apply it in a staging project first and test: buy, let lapse, restore, refund.
- Deploy `store-notify` with verify_jwt OFF (the stores cannot send a Supabase token) and set `STORE_NOTIFY_SECRET` (long random string). It keeps Pro right when the app is closed: renewals, expiry, refunds, billing recovery.
  - Apple: App Store Connect, App Information, App Store Server Notifications, Version 2, set production and sandbox URLs to `https://<project>.supabase.co/functions/v1/store-notify?store=apple&key=<STORE_NOTIFY_SECRET>`.
  - Google: Play Console, Monetize, Monetization setup, Real-time developer notifications; create a Pub/Sub topic and a push subscription to `https://<project>.supabase.co/functions/v1/store-notify?store=google&key=<STORE_NOTIFY_SECRET>`.
  - Design: a notification is only a hint. The function never trusts its body for access; it asks the store directly (same lookup as `verify-purchase`) and records what the store reports, for the account the purchase was tagged with at purchase time. A forged payload changes nothing. Unknown or untagged purchases are ignored (200). A store or config error returns 503 so the store retries. Wrong key returns 401.
- Google purchases are acknowledged automatically by the purchase plugin (`autoAcknowledgePurchases`); Google refunds unacknowledged purchases after 3 days, so keep that on.
- There is no Stripe code and no second Pro tier in this repo. Pro is one product sold through Apple and Google. `stripe` is only an allowed source label for manual grants.
- Deploy `verify-purchase` with verify_jwt ON. Redeploy `parse-document` (now checks Pro) and set `ANTHROPIC_API_KEY`. **Pro must not go on sale until `parse-document` is deployed with its key: the one Pro feature has to run.**
- `npm ci`, then `npx cap sync` (the Codemagic workflow already does) so `@capgo/native-purchases` is added to the iOS and Android projects.

## Test checklist (device only)
Sandbox Apple ID or Play license tester, signed in:
1. Buy monthly: store sheet, Pro card shows "Pro is on until …"; `daybench.pro_entitlements` has the row (source apple or google); paste text no rule can read: cloud reading runs.
2. Cancel the sheet: "No charge was made", nothing recorded.
3. Delete and reinstall, sign in, Restore purchases: Pro returns.
4. Sign in with a different account on the same store account, Restore: "belongs to a different account".
5. Airplane mode during a purchase: after reconnecting, reopen the app: Pro confirmed (the sync on launch), or Restore.
6. Let the sandbox subscription lapse or refund it: reopen the app, Pro turns off.
7. `curl` parse-document without a token or without Pro: `pro_required`.
8. Delete my account with an active subscription: the warning mentions cancelling it.
