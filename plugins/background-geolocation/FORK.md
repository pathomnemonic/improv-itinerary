# Vendored Fork: @capacitor-community/background-geolocation

## Upstream

- Repository: https://github.com/capacitor-community/background-geolocation
- Tag: v1.3.2
- Commit: a593192727b1b7191220ef7ad81b17d5fad1c393
- License: MIT (see LICENSE; Copyright 2021 James Diacono)
- Pin verified: tag to commit resolved through the GitHub API, Dec 21, 2026.

## Why v1.3.2

The app is on Capacitor 8.6.3. v1.3.2 is the Capacitor 8 line
(devDependencies pin @capacitor/core at ^8.0.0). v2.0.1 requires
Capacitor 9 and cannot be used without an upgrade outside this
build's scope. v1.3.2 carries real fixes over v1.2.26 in the
Android service (insertion ordered watcher set, notification
promotion recovery after permissions are granted; upstream
issues 86, 120, 153). definitions.d.ts is byte identical between
v1.2.26 and v1.3.2.

## Changes from upstream (file by file)

### BackgroundGeolocationService.java (changed)

In the watcher's LocationCallback.onLocationResult, when the
location is not null, the fix is appended to LocationQueue BEFORE
the broadcast is built and sent. Nothing else in the service
changes.

### LocationQueue.java (new, same package)

A static native fix queue store. Appends one JSON object per line
to background-geolocation-queue.jsonl in the app's files directory.
Each line carries latitude, longitude, accuracy (or null), and time
from Location.getTime(). Appends are synchronized on the class.
drain() reads every line, deletes the file, and returns the list.
Unparseable lines are skipped. An empty or missing file returns an
empty list.

### BackgroundGeolocation.java (changed)

Three additions:

1. A second permission alias in the @CapacitorPlugin annotation:
   @Permission(strings = {ACCESS_BACKGROUND_LOCATION},
   alias = "backgroundLocation").

2. @PluginMethod drainQueuedLocations: drains LocationQueue and
   resolves with {fixes: [{latitude, longitude, accuracy, time}]}.

3. @PluginMethods checkBackgroundPermission and
   requestBackgroundPermission: check and request the
   backgroundLocation alias, resolving {granted: boolean}.

### definitions.d.ts (changed)

The BackgroundGeolocationPlugin interface gains the three methods
above with their types. WatcherOptions and Location are unchanged.

### FORK.md (this file, new)

No other file in the vendored tree differs from upstream.
