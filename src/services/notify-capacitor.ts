// NotifyService over @capacitor/local-notifications.
// On a native platform, the message is scheduled as a local notification:
// at atISO when that is a valid future time, otherwise immediately.
// Off native, it delegates unchanged to the existing browser behavior
// (LocalNotifyService), so the web build behaves exactly as before.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ACTION_ALERT_OPEN_TODAY, ACTION_TYPE_ALERT, LocalNotifyService } from './capabilities';
import { getErrorLog } from './error-log';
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

/** Action type ids registered at init and routed in the tap listener. */
export { ACTION_TYPE_ALERT, ACTION_ALERT_OPEN_TODAY };
export const ACTION_TYPE_CHECK = 'check-actions';
export const ACTION_TYPE_LEAVEBY = 'leaveby-actions';
export const ACTION_TYPE_DISRUPTION = 'disruption-actions';

export const ACTION_CHECK_DONE = 'check-done';
export const ACTION_CHECK_LATER = 'check-later';
export const ACTION_LEAVEBY_SHOW_TICKET = 'leaveby-show-ticket';
export const ACTION_DISRUPTION_OPEN_PLAN = 'disruption-open-plan';

/** The leave-by notification's three actions (spec section 3). */
export const ACTION_TYPE_LEAVEBY_ALERT = 'leaveby-alert-actions';
export const ACTION_LEAVEBY_RUNNING_LATE = 'leaveby-running-late';
export const ACTION_LEAVEBY_SNOOZE = 'leaveby-snooze';
export const ACTION_LEAVEBY_DONE = 'leaveby-done';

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
    if (isNative()) {
      // Register action types so notifications can offer buttons.
      void LocalNotifications.registerActionTypes({
        types: [
          {
            id: ACTION_TYPE_CHECK,
            actions: [
              { id: ACTION_CHECK_DONE, title: 'Done' },
              { id: ACTION_CHECK_LATER, title: 'Later' },
            ],
          },
          {
            id: ACTION_TYPE_LEAVEBY,
            actions: [
              { id: ACTION_LEAVEBY_SHOW_TICKET, title: 'Show ticket' },
            ],
          },
          {
            id: ACTION_TYPE_ALERT,
            actions: [
              { id: ACTION_ALERT_OPEN_TODAY, title: 'Open today' },
            ],
          },
          {
            id: ACTION_TYPE_DISRUPTION,
            actions: [
              { id: ACTION_DISRUPTION_OPEN_PLAN, title: 'Open plan' },
            ],
          },
          {
            id: ACTION_TYPE_LEAVEBY_ALERT,
            actions: [
              { id: ACTION_LEAVEBY_RUNNING_LATE, title: 'Running late' },
              { id: ACTION_LEAVEBY_SNOOZE, title: 'Snooze 10' },
              { id: ACTION_LEAVEBY_DONE, title: 'Open today' },
            ],
          },
        ],
      }).catch((err) => {
        // Registration failing silently would kill every notification
        // action button for the session; keep the reason in the log.
        getErrorLog().record('error', err, 'notify register action types');
      });
      // A tapped notification or action button opens the screen it names.
      void LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
        const extra = e.notification.extra as {
          route?: unknown;
          checkId?: unknown;
          dayRoute?: unknown;
          tripId?: unknown;
          lateRoute?: unknown;
          itemId?: unknown;
          snoozeTitle?: unknown;
          snoozeBody?: unknown;
          snoozeActionTypeId?: unknown;
        } | undefined;
        const actionId = e.actionId;
        const route = typeof extra?.route === 'string' ? extra.route : null;

        if (actionId === ACTION_LEAVEBY_RUNNING_LATE) {
          // Running late: open the app at #/trip/<tripId>/today?late=1
          const lateRoute = typeof extra?.lateRoute === 'string' ? extra.lateRoute : null;
          if (lateRoute && lateRoute.startsWith('#/')) {
            location.hash = lateRoute;
          } else if (route && route.startsWith('#/')) {
            location.hash = route;
          }
        } else if (actionId === ACTION_LEAVEBY_SNOOZE) {
          // Snooze 10: reschedule the same notification 10 minutes later.
          const snoozeAt = new Date(Date.now() + 10 * 60 * 1000);
          const snoozeTitle = typeof extra?.snoozeTitle === 'string' ? extra.snoozeTitle : e.notification.title ?? '';
          const snoozeBody = typeof extra?.snoozeBody === 'string' ? extra.snoozeBody : e.notification.body ?? '';
          const snoozeActionTypeId = typeof extra?.snoozeActionTypeId === 'string' ? extra.snoozeActionTypeId : ACTION_TYPE_LEAVEBY_ALERT;
          void LocalNotifications.schedule({
            notifications: [
              {
                id: (Date.now() % MAX_ID) + 1,
                title: snoozeTitle,
                body: snoozeBody,
                smallIcon: NOTIFICATION_SMALL_ICON,
                iconColor: NOTIFICATION_ICON_COLOR,
                actionTypeId: snoozeActionTypeId,
                extra: extra ?? {},
                schedule: { at: snoozeAt, allowWhileIdle: true },
              },
            ],
          }).catch((err) => {
            getErrorLog().record('error', err, 'notify snooze reschedule');
          });
          // No app launch from the user's perspective (the handler
          // runs but nothing surfaces in the UI).
        } else if (actionId === ACTION_LEAVEBY_DONE) {
          // The button reads "Open today" because that is all it does: a leave-by alert fires before the
          // traveler has arrived, so completing the stop from here would be wrong, and the extra carries
          // no item identity. The action id keeps its old value so alerts already scheduled still work.
          if (route && route.startsWith('#/')) {
            location.hash = route;
          }
        } else if (actionId === ACTION_CHECK_DONE && typeof extra?.checkId === 'string') {
          // Route to the checks screen; the app completes the check.
          if (route && route.startsWith('#/')) location.hash = route;
        } else if (actionId === ACTION_CHECK_LATER && route && route.startsWith('#/')) {
          location.hash = route;
        } else if (actionId === ACTION_LEAVEBY_SHOW_TICKET && route && route.startsWith('#/')) {
          location.hash = route;
        } else if (actionId === ACTION_DISRUPTION_OPEN_PLAN && typeof extra?.dayRoute === 'string' && extra.dayRoute.startsWith('#/')) {
          location.hash = extra.dayRoute;
        } else if (route && route.startsWith('#/')) {
          location.hash = route;
        }
      }).catch((err) => {
        getErrorLog().record('error', err, 'notify action listener');
      });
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
          ...(message.route ? { extra: { route: message.route, ...(message.extra ?? {}) } } : (message.extra ? { extra: message.extra } : {})),
          ...(message.actionTypeId ? { actionTypeId: message.actionTypeId } : {}),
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
