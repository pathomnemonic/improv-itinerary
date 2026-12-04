# ShareExtension

The iOS share extension: how files and images shared from other apps
(a booking email saved from Mail, a photo, a PDF pass) reach Improv
Itinerary. The Web Share Target carries text and links only, so the
extension is the file route.

How it works:

- The extension (ShareViewController.swift) copies what it was handed
  into the App Group container (`group.com.improvitinerary.app`) under
  `shared-inbox/`, writes a manifest (`shared-inbox/inbox.json`, the
  shape documented in the controller), and opens the app on
  `com.improvitinerary.app://x/share-target`.
- The app's ShareInbox plugin (ios/App/App/ShareInboxPlugin.swift)
  drains the inbox once into the share view, where text and text
  bearing files run through the same parser as a paste and other
  files are named. The web side is src/services/share-inbox.ts.
- The Android side mirrors this: MainActivity deposits SEND intents
  through ShareInboxStore, and ShareInboxPlugin.kt drains the same
  manifest shape.

The target is not committed in the Xcode project (Capacitor sync owns
it): `scripts/ios/add_share_extension.rb` adds it at build time,
after `npx cap sync ios`, the same pattern as the GlanceWidget. Its
bundle identifier is `com.improvitinerary.app.ShareExtension`, its
own App ID with its own profile, fetched in codemagic.yaml beside the
widget's.
