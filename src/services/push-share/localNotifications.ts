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

const BATCH = 50;

/** Why a reminder cannot be scheduled, or null when it can. */
export function reminderProblem(reminder: LocalReminder, now: Date = new Date()): string | null {
  if (!Number.isInteger(reminder.id) || reminder.id < 0) return "A reminder needs a whole number id.";
  if (reminder.at !== undefined) {
    if (!(reminder.at instanceof Date) || Number.isNaN(reminder.at.getTime())) return "That reminder time is not a real time.";
    if (reminder.at.getTime() <= now.getTime()) return "That reminder time has already passed.";
  }
  return null;
}

/** Schedules reminders, refusing bad ones and a denied permission with a
 *  plain reason instead of scheduling into the void. Resolves with how
 *  many were scheduled. */
export async function scheduleLocal(reminder: LocalReminder): Promise<void> {
  const n = await scheduleLocalMany([reminder]);
  if (n === 0) throw new Error(reminderProblem(reminder) ?? "Notifications are turned off for this app.");
}

export async function scheduleLocalMany(
  reminders: LocalReminder[],
): Promise<number> {
  const valid = reminders.filter((r) => reminderProblem(r) === null);
  if (valid.length === 0) return 0;
  if (!(await ensureLocalNotificationPermission())) return 0;
  for (let i = 0; i < valid.length; i += BATCH) {
    await LocalNotifications.schedule({
      notifications: valid.slice(i, i + BATCH).map((reminder) => ({
        id: reminder.id,
        title: reminder.title,
        body: reminder.body,
        schedule: reminder.at ? { at: reminder.at } : undefined,
        extra: reminder.data ?? null,
        channelId: reminder.channelId,
      })),
    });
  }
  return valid.length;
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
