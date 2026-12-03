// localNotifications.ts: thin scheduling helpers over
// @capacitor/local-notifications for the opt in, on device reminders:
// Improv departure readiness, Dx and Language Dash study cues, and
// Cathology's reading, feast, and prayer reminders. Everything here is
// local only; nothing in this module talks to a server.

import { LocalNotifications } from "@capacitor/local-notifications";

export async function ensureLocalNotificationPermission(): Promise<boolean> {
  let status = await LocalNotifications.checkPermissions();
  if (status.display !== "granted") {
    status = await LocalNotifications.requestPermissions();
  }
  return status.display === "granted";
}

export interface LocalReminder {
  /** Stable numeric id: reusing an id replaces that reminder. */
  id: number;
  title: string;
  body: string;
  /** When it fires. Omit for an immediate notification. */
  at?: Date;
  /** In app routing data, read back on tap. */
  data?: Record<string, string>;
  /**
   * Android channel id (one per category; see
   * notificationChannels.ts). Omit for the plugin's default channel.
   */
  channelId?: string;
}

export async function scheduleLocal(reminder: LocalReminder): Promise<void> {
  await LocalNotifications.schedule({
    notifications: [
      {
        id: reminder.id,
        title: reminder.title,
        body: reminder.body,
        schedule: reminder.at ? { at: reminder.at } : undefined,
        extra: reminder.data ?? null,
        channelId: reminder.channelId,
      },
    ],
  });
}

export async function scheduleLocalMany(
  reminders: LocalReminder[],
): Promise<void> {
  if (reminders.length === 0) return;
  await LocalNotifications.schedule({
    notifications: reminders.map((reminder) => ({
      id: reminder.id,
      title: reminder.title,
      body: reminder.body,
      schedule: reminder.at ? { at: reminder.at } : undefined,
      extra: reminder.data ?? null,
      channelId: reminder.channelId,
    })),
  });
}

export async function cancelLocal(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await LocalNotifications.cancel({
    notifications: ids.map((id) => ({ id })),
  });
}

export async function onLocalNotificationTap(
  handler: (data: Record<string, unknown> | null) => void,
): Promise<{ remove: () => Promise<void> }> {
  return LocalNotifications.addListener(
    "localNotificationActionPerformed",
    (event) => {
      handler(
        (event.notification?.extra as Record<string, unknown> | null) ??
          null,
      );
    },
  );
}
