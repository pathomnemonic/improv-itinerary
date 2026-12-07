// notificationChannels.ts: one Android notification channel per push
// category, so the operating system itself gives the user per
// category sound, vibration, and importance controls (the deep
// customization layer, Dec 3, 2026). iOS has no channels; this module
// is a no-op there and on web.
//
// The channel id rule is shared with the send-push dispatcher
// (supabase/functions/send-push/dispatch.ts, androidChannelId): the
// dispatcher addresses a category's channel on every FCM send, and
// the channel only exists if the device created it, which happens
// here at push registration. The two implementations must never
// drift; tests on both sides pin the same expected ids.

import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import type { AppId } from "./push";

/** The channel id for one (app, category). Mirrors dispatch.ts. */
export function androidChannelId(appId: AppId, category: string): string {
  return `${appId}_${category.replace(/[^a-zA-Z0-9]+/g, "_")}`;
}

export interface CategoryChannelSpec {
  category: string;
  /** The name Android shows in the system's per app channel list. */
  name: string;
  description?: string;
  /**
   * Initial importance (1 min, 2 low, 3 default, 4 high, 5 max).
   * Only the starting point: the user owns it in system settings
   * from the moment the channel exists.
   */
  importance?: 1 | 2 | 3 | 4 | 5;
  /** Lock screen visibility: -1 secret, 0 private (default), 1 public. */
  visibility?: -1 | 0 | 1;
}

export interface CategoryChannel extends CategoryChannelSpec {
  id: string;
}

export function categoryChannel(
  appId: AppId,
  spec: CategoryChannelSpec,
): CategoryChannel {
  return { ...spec, id: androidChannelId(appId, spec.category) };
}

/**
 * Create the app's category channels on this device. Android and
 * native only; safe to call on every registration (creating an
 * existing channel is a no-op on Android, and a user's changes to a
 * channel's sound or importance are never reset by re-creating it).
 * Failures never break registration: the result names the categories
 * whose channel failed to create.
 */
export async function ensureCategoryChannels(
  appId: AppId,
  specs: readonly CategoryChannelSpec[],
): Promise<{ failed: string[] }> {
  const failed: string[] = [];
  if (!Capacitor.isNativePlatform()) return { failed };
  if (Capacitor.getPlatform() !== "android") return { failed };
  await Promise.all(
    specs.map(async (spec) => {
      try {
        await PushNotifications.createChannel({
          id: androidChannelId(appId, spec.category),
          name: spec.name,
          ...(spec.description ? { description: spec.description } : {}),
          importance: spec.importance ?? 3,
          // Private by default: no content on a locked lock screen.
          visibility: spec.visibility ?? 0,
        });
      } catch {
        // A channel that fails to create degrades that category to the
        // default channel, never the app; the caller can see which.
        failed.push(spec.category);
      }
    }),
  );
  return { failed };
}
