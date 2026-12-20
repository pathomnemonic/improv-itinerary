# Platform compatibility

What the app promises to run on, what it relies on, and what guards that. The web layer is shared; each
OS supplies its own WebView, so the floor is set by the oldest WebView we accept.

## The floor

| Platform | Minimum | Why |
| --- | --- | --- |
| iOS | 16.4 | `color-mix()` needs 16.2, `:has()` 15.4, dynamic viewport units 15.4. The build targets Safari 16. 16.4 also gives `wakeLock` for the keep-awake ticket view. Declared in `ios/App/App.xcodeproj` and pinned by `tests/platform-compat.test.ts`. |
| Android | 8.0 (API 26) | `minSdkVersion` in `android/variables.gradle`. The System WebView is a Chromium updated through Play; the CSS needs Chromium 111 or later for `color-mix()`. A phone that cannot update its WebView is outside the promise. |
| Web | Current Safari, Chrome, Firefox, Edge | The web build is a product too. |

## Features that differ by engine, and what happens without them

| Feature | Where | Without it |
| --- | --- | --- |
| View Transitions | `ui/app.ts` render | Feature checked, and skipped under reduced motion. The screen changes with no animation. |
| `AbortSignal.timeout`, `AbortSignal.any` | `services/supabase-client.ts` | `timeoutAfter` uses a timer; `any` falls back to the timeout signal alone. |
| `structuredClone` | not used (replaced by a JSON copy) | n/a |
| Web Speech recognition | `ui/capture-extras.ts` | The Speak button is hidden. WKWebView and most Android WebViews do not provide it. |
| `BarcodeDetector`, `TextDetector` | `ui/capture-extras.ts`, `services/photo-text.ts` | Scan and photo reading are hidden or fall back to the phone's own copy-text. |
| Contacts picker | `ui/` companion add | Hidden. Typing a name always works. |
| Vibration | `core/haptic-language.ts` | On native, the Capacitor haptics plugin; on the web, `navigator.vibrate` where present. Silent otherwise. |
| Screen wake lock | ticket view | The ticket shows at full brightness but the screen may time out. |
| `text-wrap: balance` | `style.css` | Ignored. Lines wrap normally. |

New web APIs newer than the floor must have a `typeof` guard and a fallback. `tests/platform-compat.test.ts`
fails on the known too-new ones (`Promise.withResolvers`, `Object.groupBy`, `toSorted`, `@starting-style`,
and others), so extend that list when the floor changes.

## Permissions and what each store needs to see

| Capability | iOS string | Android | Notes |
| --- | --- | --- | --- |
| Camera (photo of a paper itinerary, scan a code) | `NSCameraUsageDescription` | `CAMERA` | Opened by `<input capture>`. Without the string iOS ends the app on tap. |
| Photos | `NSPhotoLibraryUsageDescription` | `READ_MEDIA_IMAGES` (`READ_EXTERNAL_STORAGE` up to API 32) | Trip-date scan only. |
| Location while using | `NSLocationWhenInUseUsageDescription` | `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION` | Foreground only. No always-on location on either platform (tested). The app works with approximate location. |
| Face ID / biometrics | `NSFaceIDUsageDescription` | via plugin | Vault unlock, with a passcode fallback. |
| Notifications | runtime prompt | `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED` (merged from the plugin) | iOS keeps 64 pending; the app stops at 60 and retries later (`services/notify-capacitor.ts`). Android alerts allow firing in Doze. |
| Wallpaper | n/a | `SET_WALLPAPER` | Android only. |

`tests/ios-info-plist.test.ts` and `tests/android-manifest.test.ts` hold these.

## What stays Orion's

The privacy manifest and App Privacy and Data safety answers, signing, target API level bumps, store review
notes, and everything that needs a device. The device checklist is `docs/device-checklist.md`.

## Safety copy (native)

The trip database is one blob in WebView storage, which an operating system can clear under storage pressure. The app asks for persistent storage and, on the phone, keeps a rolling copy in its own folder (`safety/safety-copy-latest.json`, plus yesterday's as `-previous`), written 20 seconds after start and whenever the app goes to the background. If the database ever starts empty and a copy exists, the first screen offers to bring the trips back. It is additive and never overwrites. Device check: clear the app's storage in system settings, reopen, confirm the offer appears and restores.
