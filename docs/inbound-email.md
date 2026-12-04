# Forwarded booking emails (design, for Orion)

Done in the app: open a saved `.eml` in the import hub (`src/parse/eml.ts`, `emlToText`); it becomes plain text and goes through the normal tier 1 parser and review screen. Nothing is added to a trip without the traveler reviewing it.

Not built, needs backend: a private forwarding address per traveler, e.g. `trip-<token>@in.<domain>`.

Proposed shape:
1. Inbound mail provider (Postmark, Cloudflare Email Routing or SES) posts the raw message to an edge function `inbound-email`.
2. The function looks up the token, stores the raw text in an `inbox` table (`user_id`, `received_at`, `from`, `subject`, `text`, `status`), keeps no attachments, and drops the row after 30 days or on import.
3. The app lists the inbox on the import hub ("2 emails waiting"), runs each through `emlToText`/the parser and the review screen, then marks it imported.
4. Privacy page: names the provider and the 30 day retention. The address is a secret; a "new address" button rotates the token.

Why a review screen stays: confirmation emails are untrusted text; the parser's output is a proposal.
