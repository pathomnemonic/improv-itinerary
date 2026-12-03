// Notification customization layer (Dec 3, 2026): the pure model
// behind the Settings card's quiet hours, per trip mutes, delivery
// modes, and Android channels.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DELIVERY_SETTINGS,
  IMPROV_CATEGORY_CHANNELS,
  cleanDeliverySettings,
  isUrgentPushCategory,
  tripMuted,
} from '../src/core/notification-customization';
import { PUSH_CATEGORIES } from '../src/core/push-events';
import { androidChannelId } from '../src/services/push-share/notificationChannels';

describe('delivery settings defaults and cleaning', () => {
  it('defaults preserve pre customization behavior', () => {
    expect(DEFAULT_DELIVERY_SETTINGS.quietHoursEnabled).toBe(false);
    expect(DEFAULT_DELIVERY_SETTINGS.digestTime).toBe('08:00');
    expect(cleanDeliverySettings(null)).toEqual(DEFAULT_DELIVERY_SETTINGS);
    expect(cleanDeliverySettings(undefined)).toEqual(DEFAULT_DELIVERY_SETTINGS);
  });

  it('keeps valid values and repairs invalid ones', () => {
    const cleaned = cleanDeliverySettings({
      quietHoursEnabled: true,
      quietStart: '23:15',
      quietEnd: 'bogus',
      timezone: 'America/Phoenix',
      digestTime: '25:00',
    });
    expect(cleaned.quietHoursEnabled).toBe(true);
    expect(cleaned.quietStart).toBe('23:15');
    expect(cleaned.quietEnd).toBe(DEFAULT_DELIVERY_SETTINGS.quietEnd);
    expect(cleaned.timezone).toBe('America/Phoenix');
    expect(cleaned.digestTime).toBe(DEFAULT_DELIVERY_SETTINGS.digestTime);
  });
});

describe('urgency', () => {
  it('only the safety family is urgent', () => {
    expect(isUrgentPushCategory('safety.checkin_missed')).toBe(true);
    expect(isUrgentPushCategory('safety.help_requested')).toBe(true);
    expect(isUrgentPushCategory('disruption.owner_alert')).toBe(false);
    expect(isUrgentPushCategory('collaborator.proposal')).toBe(false);
    expect(isUrgentPushCategory('trip.reflowed')).toBe(false);
  });
});

describe('trip mutes', () => {
  const mutes = [
    { tripId: 'trip-1', category: 'all' },
    { tripId: 'trip-2', category: 'trip.reflowed' },
  ];
  it("'all' mutes every category for the trip", () => {
    expect(tripMuted(mutes, 'trip-1', 'disruption.owner_alert')).toBe(true);
    expect(tripMuted(mutes, 'trip-1', 'safety.help_requested')).toBe(true);
  });
  it('a category mute is narrow', () => {
    expect(tripMuted(mutes, 'trip-2', 'trip.reflowed')).toBe(true);
    expect(tripMuted(mutes, 'trip-2', 'disruption.owner_alert')).toBe(false);
  });
  it('other trips are untouched', () => {
    expect(tripMuted(mutes, 'trip-3', 'trip.reflowed')).toBe(false);
  });
});

describe('android channels', () => {
  it('every push category has exactly one channel spec', () => {
    expect(IMPROV_CATEGORY_CHANNELS.map((c) => c.category).sort()).toEqual(
      [...PUSH_CATEGORIES].sort(),
    );
  });

  it('channel ids follow the shared dispatcher rule', () => {
    // The send-push dispatcher computes the same ids in
    // dispatch.ts (androidChannelId); the foundation test suite pins
    // the two implementations to the same strings.
    expect(androidChannelId('improv', 'disruption.owner_alert')).toBe(
      'improv_disruption_owner_alert',
    );
    expect(androidChannelId('improv', 'safety.help_requested')).toBe(
      'improv_safety_help_requested',
    );
  });

  it('safety channels start at high importance, the rest at default or high', () => {
    for (const spec of IMPROV_CATEGORY_CHANNELS) {
      if (spec.category.startsWith('safety.')) {
        expect(spec.importance).toBe(4);
      } else {
        expect(spec.importance).toBeGreaterThanOrEqual(3);
      }
      expect(spec.name.length).toBeGreaterThan(0);
    }
  });
});
