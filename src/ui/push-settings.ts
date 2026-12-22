// Device local storage for the safety check in configuration (push
// and share build, Dec 2, 2026).
//
// The configuration is the traveler's own, on their own device: which
// trip member is their safety buddy for push, when they plan to check
// in, and when they last did. It never syncs and never enters a share
// or edition payload, exactly like the pacing setting. The push
// preferences themselves (which categories are on) are NOT stored
// here: they live in public.notification_preferences through
// services/push-share.ts, because the dispatcher must read them
// server side.
//
// Storage follows the pacing pattern: one localStorage record,
// try/catch throughout, and a device that refuses storage simply
// keeps the defaults (safety push off, nothing configured).

import {
  DEFAULT_SAFETY_CONFIG,
  isTimeOfDay,
  type PushCategory,
  type SafetyCheckInConfig,
} from '../core/push-events';
import { URGENT_PUSH_CATEGORIES } from '../core/notification-customization';

/**
 * The Settings card's three toggles and the categories each one
 * governs. Collaborator proposals and trip reflowed are the two sides
 * of collaborating on a trip, so they share a toggle; the safety
 * categories share one because both only exist inside a configured
 * safety setup. The dispatcher reads the per category rows; this
 * grouping is only how the traveler meets them.
 */
export interface NotificationToggleGroup {
  id: string;
  label: string;
  note: string;
  categories: readonly PushCategory[];
}

export const NOTIFICATION_TOGGLE_GROUPS: readonly NotificationToggleGroup[] = [
  {
    id: 'disruptions',
    label: 'Disruptions',
    note: 'A booking on your trip is disrupted, or a replan is ready for your review.',
    categories: ['disruption.owner_alert'],
  },
  {
    id: 'collaborators',
    label: 'Collaborator proposals',
    note: 'Someone on a shared trip proposes a change, or the plan is recalculated.',
    categories: ['collaborator.proposal', 'trip.reflowed'],
  },
  {
    id: 'safety',
    label: 'Safety buddy',
    note: 'Missed check ins and help requests between you and a configured safety buddy.',
    categories: [...URGENT_PUSH_CATEGORIES],
  },
];

export const SAFETY_SETTINGS_KEY = 'improv-itinerary.safety-checkins';

export interface SafetyTripState {
  config: SafetyCheckInConfig;
  lastCheckInISO: string | null;
}

const DEFAULT_STATE: SafetyTripState = {
  config: DEFAULT_SAFETY_CONFIG,
  lastCheckInISO: null,
};

interface SafetyStoreShape {
  trips?: Record<string, Partial<SafetyTripState> & { config?: Partial<SafetyCheckInConfig> }>;
}

function cleanConfig(raw: Partial<SafetyCheckInConfig> | undefined): SafetyCheckInConfig {
  if (!raw) return DEFAULT_SAFETY_CONFIG;
  const dueTimes = Array.isArray(raw.dueTimes)
    ? raw.dueTimes.filter((t): t is string => isTimeOfDay(t)).slice(0, 4)
    : [];
  return {
    enabled: raw.enabled === true,
    buddyUserId: typeof raw.buddyUserId === 'string' && raw.buddyUserId.length > 0 ? raw.buddyUserId : null,
    dueTimes,
    graceMin:
      typeof raw.graceMin === 'number' && Number.isFinite(raw.graceMin)
        ? Math.min(720, Math.max(5, Math.round(raw.graceMin)))
        : DEFAULT_SAFETY_CONFIG.graceMin,
  };
}

function readStore(): SafetyStoreShape {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return {};
    const raw = store.getItem(SAFETY_SETTINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SafetyStoreShape;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(shape: SafetyStoreShape): void {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (!store) return;
    store.setItem(SAFETY_SETTINGS_KEY, JSON.stringify(shape));
  } catch {
    // A device that refuses storage simply keeps the defaults.
  }
}

export function readSafetyState(tripId: string): SafetyTripState {
  const entry = readStore().trips?.[tripId];
  if (!entry) return DEFAULT_STATE;
  return {
    config: cleanConfig(entry.config),
    lastCheckInISO: typeof entry.lastCheckInISO === 'string' ? entry.lastCheckInISO : null,
  };
}

export function writeSafetyConfig(tripId: string, config: SafetyCheckInConfig): void {
  const shape = readStore();
  const trips = { ...(shape.trips ?? {}) };
  trips[tripId] = { ...trips[tripId], config: cleanConfig(config) };
  writeStore({ trips });
}

export function recordSafetyCheckIn(tripId: string, atISO: string): void {
  const shape = readStore();
  const trips = { ...(shape.trips ?? {}) };
  trips[tripId] = { ...trips[tripId], lastCheckInISO: atISO };
  writeStore({ trips });
}

/** Drop a trip's safety check in state whole. Called by the trip
 *  deletion commit in app.ts: the state lives in this record,
 *  outside the store the deletion clears, so without this the
 *  deleted trip's buddy and check in schedule would outlive it. */
export function clearSafetyStateForTrip(tripId: string): void {
  const shape = readStore();
  if (!shape.trips || !(tripId in shape.trips)) return;
  const trips = { ...shape.trips };
  delete trips[tripId];
  writeStore({ trips });
}
