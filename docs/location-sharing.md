# Location sharing

For a traveler who wants someone to know where they are. Opt in, per share,
time boxed, always stoppable.

## What works today (no backend)

- Today's **Share status** button opens one sheet. When the plan suggests a
  moment (a stop 20 minutes past its start, the next stop within 30 minutes,
  back at the stay in the evening) the button is named for it ("Tell Sam I am
  late") and the message starts with that line.
- **Send my location** takes a fix on the tap, builds a message and a snapshot
  link (`#/l/<payload>`), and hands both to the share sheet (or a text to the
  chosen number, or the clipboard). The payload rides in the URL fragment, so
  a server never receives it. It carries the point, the stop the plan has the
  traveler at, the next stop, a walking estimate, an expiry and nothing else.
- The page it opens says how old the fix is, turns "may be out of date" after
  15 minutes, and goes to "expired" or "stopped sharing" with the pin removed.
- Privacy: nearby (rounded to about 1 km) is the default, exact is a choice;
  every share ends (until arrival, one hour, rest of today; 24 h cap); labels
  that look like a price, reference, phone or address are dropped; the link
  never holds bookings, notes, contacts or references. While a share is on,
  the button reads "Sharing location". While the app is open it stops on
  arrival (within 120 m of the next stop's pin) or on time.
- A snapshot cannot update itself. "Send an update" on the sheet builds a new
  one in a tap.

Code: `src/core/location-share.ts` (rules), `src/services/location-share.ts`
(session store, `LinkRelay`), `src/ui/location-share.ts` (sheet and page),
`src/ui/location-share-context.ts` (plan facts).

## For Orion: live sharing (not built, not applied)

`LocationRelay` in `core/location-share.ts` is the seam. A hosted relay would
implement `publish` by upserting the latest position and returning a stable
viewer URL, and `stop` by deleting it. Suggested shape, for review before any
change to the live project:

- Table `daybench.location_shares(id uuid pk, owner uuid, token_hash text,
  payload jsonb, updated_at timestamptz, expires_at timestamptz)`. Row level
  security: owner writes and deletes their own rows; no direct reads by anyone
  else.
- Viewers read through an edge function that takes the share id and the token,
  checks `expires_at`, returns the same `LocationPayload` the link carries, and
  rate limits. The token is in the link fragment, only its hash is stored.
- A scheduled job deletes rows past `expires_at`. Stopping deletes at once.
- The viewer page polls the function every 30 seconds; the payload and the
  `describeLocation` rules do not change.
- Background updates need a native plugin (background geolocation) behind a new
  owned interface; the web build can update only while the page is open.
- Add a line to the privacy page and to Settings, Your data (delete my synced
  data must remove these rows).
