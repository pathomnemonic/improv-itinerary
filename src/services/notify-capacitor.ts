// NotifyService over @capacitor/local-notifications.
// On a native platform, the message is scheduled as a local notification:
// at atISO when that is a valid future time, otherwise immediately.
// Off native, it delegates unchanged to the existing browser behavior
// (LocalNotifyService), so the web build behaves exactly as before.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { LocalNotifyService } from './capabilities';
import type { NotifyMessage, NotifyService } from './capabilities';

// Android notification ids must fit in a 32-bit signed int.
const MAX_ID = 2_000_000_000;

// Notification artwork: must match the drawable name in capacitor.config.ts
// and the resource file at android/app/src/main/res/drawable/ic_notification.xml.
// Set per notification so the icon is explicit even if a future Capacitor
// version changes the config default or the schedule call runs before the
// plugin reads the config block.
const NOTIFICATION_SMALL_ICON = 'ic_notification';
/** iOS drops local notifications past 64; stay a few under so a late addition never pushes one out. */
export const IOS_PENDING_LIMIT = 60;
const NOTIFICATION_ICON_COLOR = '#0E5566';

export class CapacitorNotifyService implements NotifyService {
  sent: NotifyMessage[] = [];
  private readonly fallback: NotifyService;
  private readonly isNative: () => boolean;
  private idCounter: number;

  constructor(
    fallback: NotifyService = new LocalNotifyService(),
    isNative: () => boolean = () => Capacitor.isNativePlatform(),
  ) {
    this.fallback = fallback;
    this.isNative = isNative;
    this.idCounter = Date.now() % MAX_ID;
    // A tapped notification opens the screen it names.
    if (isNative()) {
      void LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
        const route = (e.notification.extra as { route?: unknown } | undefined)?.route;
        if (typeof route === 'string' && route.startsWith('#/')) location.hash = route;
      }).catch(() => undefined);
    }
  }

  async notify(message: NotifyMessage): Promise<void> {
    this.sent.push(message);
    if (!this.isNative()) {
      await this.fallback.notify(message);
      return;
    }
    if (!(await this.ensurePermission())) return;
    const at = futureDate(message.atISO);
    // iOS keeps only 64 pending local notifications and silently drops the rest. Refuse a timed
    // one past the cap so the caller does not record it as sent and tries again later.
    if (at && (await this.pendingCount()) >= IOS_PENDING_LIMIT) throw new Error('Too many reminders are waiting.');
    await LocalNotifications.schedule({
      notifications: [
        {
          id: this.nextId(),
          title: message.title,
          body: message.body,
          smallIcon: NOTIFICATION_SMALL_ICON,
          iconColor: NOTIFICATION_ICON_COLOR,
          ...(message.route ? { extra: { route: message.route } } : {}),
          // allowWhileIdle: Android defers ordinary alarms in Doze, which is exactly when a phone is in a pocket.
          ...(at ? { schedule: { at, allowWhileIdle: true } } : {}),
        },
      ],
    });
  }

  // Checked on every call (cheap), so enabling notifications later in
  // system settings takes effect without restarting the app.
  private async ensurePermission(): Promise<boolean> {
    try {
      let status = await LocalNotifications.checkPermissions();
      if (status.display === 'prompt' || status.display === 'prompt-with-rationale') {
        status = await LocalNotifications.requestPermissions();
      }
      return status.display === 'granted';
    } catch {
      return false;
    }
  }

  private async pendingCount(): Promise<number> {
    if (Capacitor.getPlatform() !== 'ios') return 0;
    try {
      return (await LocalNotifications.getPending()).notifications.length;
    } catch {
      return 0;
    }
  }

  private nextId(): number {
    this.idCounter = (this.idCounter % MAX_ID) + 1;
    return this.idCounter;
  }
}

function futureDate(atISO: string | undefined): Date | null {
  if (!atISO) return null;
  const at = new Date(atISO);
  if (Number.isNaN(at.getTime())) return null;
  return at.getTime() > Date.now() + 1000 ? at : null;
}
