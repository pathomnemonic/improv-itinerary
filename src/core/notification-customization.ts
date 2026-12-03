// Notification customization model for Improv (customization layer,
// Dec 3, 2026). The foundation's preference model was a per category
// on/off switch; this module models the finer controls the Settings
// card exposes, all stored server side (public
// .notification_preferences.delivery_mode, public
// .notification_delivery_settings, public.notification_trip_mutes)
// and enforced by the send-push dispatcher at drain time:
//
//   - Quiet hours: a per user window (start, end, timezone) during
//     which non urgent categories are held until the window ends.
//   - Per trip mute: silences remote categories for one trip without
//     touching the global toggles.
//   - Delivery mode per category: instant, or a daily digest held
//     and combined by the dispatcher at the user's digest time.
//
// Defaults preserve the pre customization behavior for anyone who
// touches nothing: no quiet hours, every category instant, nothing
// muted. Urgent categories (the safety family) pierce quiet hours
// and never wait for a digest; that set is explicit here and mirrors
// URGENT_CATEGORIES in the foundation dispatcher.

import { isTimeOfDay, type PushCategory } from './push-events';
import type { CategoryChannelSpec } from '../services/push-share/notificationChannels';

export type DeliveryMode = 'instant' | 'digest';

export interface DeliverySettings {
  quietHoursEnabled: boolean;
  /** "HH:MM" wall clock in `timezone`, or null when unset. */
  quietStart: string | null;
  /** "HH:MM" wall clock in `timezone`, or null when unset. */
  quietEnd: string | null;
  /** IANA timezone name; the device's zone when the user saves. */
  timezone: string | null;
  /** "HH:MM" local time the daily digest goes out. */
  digestTime: string;
}

export const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
  timezone: null,
  digestTime: '08:00',
};

/** Validate an untrusted settings shape (a server row, a form read). */
export function cleanDeliverySettings(
  raw: Partial<DeliverySettings> | null | undefined,
): DeliverySettings {
  if (!raw) return DEFAULT_DELIVERY_SETTINGS;
  return {
    quietHoursEnabled: raw.quietHoursEnabled === true,
    quietStart: isTimeOfDay(raw.quietStart) ? raw.quietStart : DEFAULT_DELIVERY_SETTINGS.quietStart,
    quietEnd: isTimeOfDay(raw.quietEnd) ? raw.quietEnd : DEFAULT_DELIVERY_SETTINGS.quietEnd,
    timezone:
      typeof raw.timezone === 'string' && raw.timezone.length > 0 ? raw.timezone : null,
    digestTime: isTimeOfDay(raw.digestTime) ? raw.digestTime : DEFAULT_DELIVERY_SETTINGS.digestTime,
  };
}

/** The safety family: always instant, always through quiet hours. */
export function isUrgentPushCategory(category: PushCategory): boolean {
  return category === 'safety.checkin_missed' || category === 'safety.help_requested';
}

/** One trip mute row; category 'all' mutes every category. */
export interface TripMute {
  tripId: string;
  category: string;
}

export function tripMuted(
  mutes: readonly TripMute[],
  tripId: string,
  category: PushCategory,
): boolean {
  return mutes.some(
    (m) => m.tripId === tripId && (m.category === 'all' || m.category === category),
  );
}

/**
 * Android channels, one per category, created on device at push
 * registration (services/push-share/notificationChannels.ts). The
 * names are what Android shows in its per app channel list, where
 * the user owns sound and importance per category. Safety starts
 * high: a help request should not arrive silently by default.
 */
export const IMPROV_CATEGORY_CHANNELS: readonly CategoryChannelSpec[] = [
  {
    category: 'disruption.owner_alert',
    name: 'Disruptions',
    description: 'A booking on your trip is disrupted, or a replan is ready.',
    importance: 4,
  },
  {
    category: 'collaborator.proposal',
    name: 'Collaborator proposals',
    description: 'Someone on a shared trip proposes a change.',
    importance: 3,
  },
  {
    category: 'trip.reflowed',
    name: 'Trip updates',
    description: 'The plan for a shared trip was recalculated.',
    importance: 3,
  },
  {
    category: 'safety.checkin_missed',
    name: 'Safety check ins',
    description: 'A traveler you are the safety buddy for missed a check in.',
    importance: 4,
  },
  {
    category: 'safety.help_requested',
    name: 'Safety help requests',
    description: 'Your traveler asked for help.',
    importance: 4,
  },
];
