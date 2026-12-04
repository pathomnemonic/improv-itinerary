// push.ts: shared push registration and tap routing for the fleet.
// Uses @capacitor/push-notifications, the native plugin, on both
// platforms:
// - iOS: registration yields a native APNs token, stored with
//   provider 'apns'. The send-push dispatcher sends to APNs directly
//   from Supabase. No Firebase SDK and no GoogleService-Info.plist
//   exist anywhere on the iOS path.
// - Android: the native plugin yields an FCM token (it talks to FCM
//   under the hood), stored with provider 'fcm'. FCM is Google's only
//   route to Android system push, so the app build still needs a
//   Google project with FCM enabled and its google-services.json;
//   without one, Android registration simply fails and the app runs
//   without remote push. There is no way around that and this package
//   does not pretend otherwise.
// Tokens land in public.device_tokens with their provider; the
// send-push dispatcher is the only thing that ever sends, and it
// routes strictly by provider.

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import {
  type CategoryChannelSpec,
  ensureCategoryChannels,
} from "./notificationChannels";

export type AppId = "improv" | "roundsy" | "dxdash" | "languagedash";
export type Provider = "apns" | "fcm";

export interface DeviceTokenUpsert {
  user_id: string;
  app_id: AppId;
  platform: "ios" | "android";
  provider: Provider;
  /** The raw provider token string (column name predates providers). */
  fcm_token: string;
  app_version: string | null;
  updated_at: string;
  last_seen_at: string;
  revoked_at: null;
}

/**
 * The one write the client package needs from Supabase. The structural
 * type matches the supabase-js call shape without taking a dependency
 * on the client library, so each app can pass its own client.
 */
export interface DeviceTokenTable {
  upsert(
    row: Record<string, unknown>,
    options?: Record<string, unknown>,
  ): Promise<{ error: { message: string } | null }>;
}

export interface SupabaseLike {
  from(table: string): DeviceTokenTable;
}

export function supabaseDeviceTokenWriter(client: SupabaseLike) {
  return async (row: DeviceTokenUpsert): Promise<void> => {
    const { error } = await client
      .from("device_tokens")
      .upsert(row as unknown as Record<string, unknown>, {
        onConflict: "user_id,app_id,fcm_token",
      });
    if (error) throw new Error(`device token upsert failed: ${error.message}`);
  };
}

export type DeviceTokenWriter = (row: DeviceTokenUpsert) => Promise<void>;

export interface RegisterPushOptions {
  /** The signed in user's id; tokens are meaningless without it. */
  getUserId: () => Promise<string | null>;
  writeToken: DeviceTokenWriter;
  appVersion?: string | null;
  /** Set false to check silently without prompting (default true). */
  requestPermission?: boolean;
  onToken?: (token: string) => void;
  /**
   * The app's push categories, for Android channel creation: one
   * channel per category is created on registration so the system's
   * per channel sound and importance controls work per category.
   */
  channels?: readonly CategoryChannelSpec[];
}

export interface RegisterPushResult {
  token: string;
  platform: "ios" | "android";
  provider: Provider;
}

function currentPlatform(): "ios" | "android" | null {
  const platform = Capacitor.getPlatform();
  return platform === "ios" || platform === "android" ? platform : null;
}

function providerFor(platform: "ios" | "android"): Provider {
  return platform === "ios" ? "apns" : "fcm";
}

async function upsertToken(
  appId: AppId,
  options: RegisterPushOptions,
  platform: "ios" | "android",
  token: string,
): Promise<void> {
  const userId = await options.getUserId();
  if (!userId || !token) return;
  const now = new Date().toISOString();
  await options.writeToken({
    user_id: userId,
    app_id: appId,
    platform,
    provider: providerFor(platform),
    fcm_token: token,
    app_version: options.appVersion ?? null,
    updated_at: now,
    last_seen_at: now,
    revoked_at: null,
  });
  options.onToken?.(token);
}

/**
 * Request permission in context (never at cold start), register with
 * the native plugin, upsert the token with its provider, and keep it
 * fresh: the plugin's registration event fires again whenever the
 * token rotates. Returns null when permission is denied, the platform
 * is web, registration errors (for example an Android build with no
 * FCM project behind it), the plugin reports neither event within
 * REGISTRATION_TIMEOUT_MS, or nobody is signed in: in every one of
 * those cases the app simply has no remote push, and nothing here
 * nags about it.
 */
export async function registerPush(
  appId: AppId,
  options: RegisterPushOptions,
): Promise<RegisterPushResult | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const platform = currentPlatform();
  if (!platform) return null;
  let permission = await PushNotifications.checkPermissions();
  if (permission.receive !== "granted" && options.requestPermission !== false) {
    permission = await PushNotifications.requestPermissions();
  }
  if (permission.receive !== "granted") return null;

  // Android channels exist before the first push can arrive, so the
  // dispatcher's per category channel id always names a real channel.
  if (platform === "android" && options.channels) {
    await ensureCategoryChannels(appId, options.channels);
  }

  const firstToken = new Promise<string | null>((resolve) => {
    // Neither event is guaranteed to fire: some Android builds
    // swallow registration silently, and an unbounded await would
    // hang the caller forever. The timeout resolves null, the same
    // "no remote push" answer every other failure path gives. The
    // listeners stay registered after the wait settles: the
    // registration listener is also the token rotation path,
    // upserting whenever the plugin reports a fresh token.
    const timer = setTimeout(() => resolve(null), REGISTRATION_TIMEOUT_MS);
    const settle = (value: string | null) => {
      clearTimeout(timer);
      resolve(value);
    };
    void PushNotifications.addListener("registration", (token) => {
      settle(token.value || null);
      void upsertToken(appId, options, platform, token.value).catch(() => {
        // A failed upsert leaves any previous token in place; the
        // next app open retries. Nothing user visible depends on it.
      });
    });
    void PushNotifications.addListener("registrationError", () => {
      settle(null);
    });
  });
  await PushNotifications.register();
  const token = await firstToken;
  if (!token) return null;
  return { token, platform, provider: providerFor(platform) };
}

/** Route table: path prefix to handler, longest match wins. */
/** How long registerPush waits for the plugin's registration (or
 *  registrationError) event before concluding this build will not
 *  report one and answering null. Generous on purpose: the wait
 *  only bounds a hang, it never cuts off a slow but healthy
 *  registration, because the listener keeps upserting rotations
 *  after the wait gives up. */
export const REGISTRATION_TIMEOUT_MS = 30_000;

export type RouteTable = Record<string, (path: string) => void>;

function dispatchRoute(routes: RouteTable, path: string): boolean {
  const prefixes = Object.keys(routes).sort((a, b) => b.length - a.length);
  for (const prefix of prefixes) {
    if (path.startsWith(prefix)) {
      routes[prefix](path);
      return true;
    }
  }
  return false;
}

/**
 * Push taps carry a `route` in the data payload (for example
 * "/r/AB12CD" or "/d/<token>"); personal detail never rides in the
 * visible title or body, only in data like this.
 */
export async function onNotificationRoute(
  routes: RouteTable,
): Promise<{ remove: () => Promise<void> }> {
  return PushNotifications.addListener(
    "pushNotificationActionPerformed",
    (event) => {
      const data = (event.notification?.data ?? {}) as Record<
        string,
        unknown
      >;
      const route = data["route"];
      if (typeof route === "string") dispatchRoute(routes, route);
    },
  );
}

/** Universal Links and App Links land here as appUrlOpen events. */
export async function onAppUrlOpen(
  routes: RouteTable,
): Promise<{ remove: () => Promise<void> }> {
  return App.addListener("appUrlOpen", ({ url }) => {
    try {
      dispatchRoute(routes, new URL(url).pathname);
    } catch {
      // A malformed URL from another app is not ours to route.
    }
  });
}
