# Device checklist

Things only a real phone can prove. Run on one iPhone (the oldest iOS you support) and one Android phone,
on a build from the release branch, signed out and signed in. Mark each pass or fail with a note.

## Before you start
- Install the build over an older one, not onto a clean phone, so the data migration path is exercised.
- Have a fictional trip loaded (the sample trips are fine). Never use real documents in a test build.

## 1. First run and basics
- [ ] First run: tour, pick a traveler, Continue is visible without scrolling, create or import a trip.
- [ ] Rotate the phone on Today and the Itinerary. Nothing is cut off.
- [ ] Set the system text size to the largest. Today, Itinerary, Wallet and Settings stay usable.
- [ ] Switch the system to dark mode while the app is open. It follows.
- [ ] Kill the app mid-edit and reopen. You land where you were; nothing is lost.

## 2. Navigation
- [ ] Android back button and back gesture: closes a sheet, then goes up one level, never exits unexpectedly. Check the Add to this trip steps, Settings groups and a day.
- [ ] iOS swipe back works on pushed screens and does not fight swipes on rows.
- [ ] Keyboard opens on every form without covering the field being typed in.
- [ ] Pull down on Today opens Adjust my day and does not trigger a browser refresh.

## 3. Permissions (deny, then allow, then change later in Settings)
- [ ] Camera: Photo of a paper itinerary, and Scan a code. Denied leaves the screen usable.
- [ ] Location: allow "approximate" only. Today and arrival still behave. Deny. Nothing loops.
- [ ] Photos: limited access still scans.
- [ ] Notifications: allow, deny, allow later from system settings.

## 4. Reminders (the quiet failure)
- [ ] Schedule a leave-by alert 10 minutes ahead. Lock the phone and leave it. It fires on time.
- [ ] Repeat with the phone unplugged on battery saver, after an hour of the app being closed.
- [ ] On Android, open the battery settings for the app and set it to unrestricted. Note whether OEM extras (auto-start, sleeping apps) are needed, and add what you find to the in-app help.
- [ ] Fly to another time zone setting (change the phone's zone). A 9:00 reminder fires at 9:00 local.

## 5. Offline (airplane mode from a cold start)
- [ ] Today, Itinerary, the ticket wallet, Essentials and documents open.
- [ ] A downloaded map pack shows tiles; a city with no pack says so plainly.
- [ ] Nothing spins forever. Every screen that needs a connection says so and offers a way on.
- [ ] Weather shows the last forecast with its age, or a plain "no forecast".

## 6. Documents and wallet
- [ ] Biometric unlock works, and falls back to the passcode. Changing biometrics requires re-auth.
- [ ] The app switcher shows no document content.
- [ ] Save a documents backup with a passphrase, delete a document, restore. It returns once, link intact.
- [ ] Open a boarding pass full screen: brightness rises, restores on leaving.

## 7. Files and sharing
- [ ] Save a trip backup file; it lands somewhere you can find it.
- [ ] Open an .ics, a .pkpass and a .json from the Files app or email. The app offers itself and imports.
- [ ] Share into the app from another app (text and a photo).
- [ ] Share a trip link; open it on a phone without the app. It lands on something sensible.
- [ ] Magic link sign-in from the email app returns to the app.

## 8. Purchases
- [ ] Sandbox purchase, cancel mid-flow, restore, refund state, and a second device.
- [ ] The Pro screen shows the store's own price. Terms and privacy links work.

## 9. Performance
- [ ] Cold start to Today in under about 3 seconds on the older phone.
- [ ] The 21-day, five-city sample scrolls without stalls; the map pans smoothly.
- [ ] Ten minutes on Today with the screen on: the phone does not get warm.

## 9b. Permissions, ask in context (C10)
- [ ] Value first, then the system prompt, for each: Notifications (turn a reminder switch on), Photos (gallery scan), Motion (wallet tilt offer, Compass). Nothing asks at launch.
- [ ] iPhone: after tapping Allow on the value sheet, the system motion prompt still appears (the sheet sits between the tap and the system call). If it does not, the sheet must hand off inside the same tap.
- [ ] iPhone: allow motion in the wallet offer, then shake after a change: Undo fires. Before allowing, a shake does nothing.
- [ ] Say Not now on each: the feature explains what still works, and the same ask stays quiet for 14 days.
- [ ] Deny in system Settings, return to the app: the row reads Off, the feature says it is turned off, and Settings, What the app can use leads to the right system page.
- [ ] Turn off from the permissions center on each granted row: the app opens the system page and, on return, the row reads Off.

## 10. Report
Record the phone model, OS version, build number and every failure with a screenshot. Send it to the
panel; each failure becomes a fix item.
