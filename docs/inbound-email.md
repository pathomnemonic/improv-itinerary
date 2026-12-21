# Forwarded booking emails

## What it does

A signed-in traveler enables email forwarding in Settings and gets a private address: `trip-<token>@in.<domain>`. Forwarding a booking confirmation to it holds the email's text on the server for at most seven days. The import hub shows an "Emails waiting" section. One tap downloads the email, saves it on the device, deletes the server copy, and runs the text through the existing parse and review path. Nothing is added to a trip without the traveler's review.

## Provider chain

Sender's mail server → MX of `in.<domain>` → Cloudflare Email Routing catch-all → Email Worker `improv-email-router` → Edge Function `improv-inbound-email` → `daybench.improv_email_receive(...)` → `daybench.improv_email_inbox` row.

Mail to a malformed, unknown, revoked, or disabled address is rejected with "Recipient unavailable" and stores nothing.

## Database tables (daybench schema)

- `improv_email_addresses`: one row per user, holds the token and enabled state.
- `improv_email_inbox`: held messages. Expires at `received_at + 7 days`.
- `improv_email_receipts`: delivery keys that survive content deletion, so a retry cannot resurrect a picked-up message.
- `improv_email_usage`: hourly counters for per-user and project-wide rate limiting.
- `improv_email_global_daily`: project-wide daily accepted counter.

## Retention

- Inbox rows expire 7 days after receipt.
- Receipts expire 7 days after acceptance.
- Usage buckets expire after 48 hours.
- A `pg_cron` job (`improv-inbound-email-cleanup`) runs every 15 minutes and calls `daybench.improv_email_purge()` to delete expired rows in bounded batches.
- Opening (picking up) an email does not extend its expiry.

## Attachment handling

The Worker discards every attachment part and every inline image. Only the email body (plain text, or HTML converted to text) is passed through. The app shows a clear notice wherever attachments were discarded: "Attachments were not read."

## Pickup flow

1. The import hub lists held summaries (never the body text in a list call).
2. One tap calls `pickup(id)`: downloads the full email, saves it durably on the device as a local draft, then acknowledges (deletes) the server row.
3. If acknowledgment fails, it stays pending and retries on the next refresh.
4. The body text runs through `emlToText` for consistency with the saved `.eml` path, then through the existing tier 1/2/3 parse and review.
5. `markImported` is called only after the trip writes succeed. A canceled review never marks imported.

## No receive-time parsing

The Edge Function (`improv-inbound-email`) never calls `parse-document` and never calls any AI. All parsing happens on the device after pickup.

## Edge Function

`supabase/functions/improv-inbound-email/index.ts`. Two secrets gate access:
- `IMPROV_EMAIL_RECEIVER_SECRET` for `preflight` and `receive` actions.
- `IMPROV_EMAIL_MAINTENANCE_SECRET` for the `purge` action.

A receiver credential cannot purge; a maintenance credential cannot receive.

## Privacy

The email forwarding paragraph in `public/privacy.html` names Cloudflare Email Routing, describes attachment discarding, the 7-day retention, pickup deleting the server copy, and the optional Pro cloud reader.
