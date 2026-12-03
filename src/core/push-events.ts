// Push event model for Improv (push and share build, Dec 2, 2026).
//
// Pure builders for the remote push events the settled plan approves
// (files/push-share-implementation-plan-2026-12-02.md section 2.1).
// This module computes WHAT an event is: its category, its generic
// lock screen text, its data payload, its dedupe key, and its ttl.
// It never talks to a server; services/push-share.ts produces the
// events through the daybench.enqueue_push_event RPC, and the
// foundation send-push dispatcher delivers them.
//
// Lock screen rule (fleet wide, from the plan): title and body stay
// generic. No place names, no times, no booking references, no trip
// titles. Anything specific rides in `data`, which only appears
// inside the app after the traveler opens it.
//
// Categories and their preference defaults (a missing preference row
// means the default; the dispatcher enforces the stored row server
// side, and the producer in services/push-share.ts also honors it
// before enqueueing, so a turned off category produces no event at
// either layer):
//   disruption.owner_alert  default ON   (Settings: Disruptions)
//   collaborator.proposal   default ON   (Settings: Collaborator proposals)
//   trip.reflowed           default ON   (Settings: Collaborator proposals,
//                                          the other side of the same toggle)
//   safety.checkin_missed   default OFF  (Settings: Safety buddy; fires
//   safety.help_requested   default OFF   only where configured per trip)

export const PUSH_APP_ID = 'improv' as const;

export type PushCategory =
  | 'disruption.owner_alert'
  | 'collaborator.proposal'
  | 'trip.reflowed'
  | 'safety.checkin_missed'
  | 'safety.help_requested';

export const PUSH_CATEGORIES: readonly PushCategory[] = [
  'disruption.owner_alert',
  'collaborator.proposal',
  'trip.reflowed',
  'safety.checkin_missed',
  'safety.help_requested',
];

export function isPushCategory(v: unknown): v is PushCategory {
  return typeof v === 'string' && (PUSH_CATEGORIES as readonly string[]).includes(v);
}

/** The default when no preference row exists for the category. */
export function pushCategoryDefault(category: PushCategory): boolean {
  return category === 'disruption.owner_alert' || category === 'collaborator.proposal' || category === 'trip.reflowed';
}

/**
 * Who receives an event, resolved server side from daybench
 * trip_members by the enqueue RPC:
 *   self                 the caller alone (the owner, for disruptions
 *                        detected on the owner's own device)
 *   owner                the trip's owner (a collaborator's proposal
 *                        or applied change landing for review)
 *   members_except_self  every other trip member (a reflow they
 *                        should know about)
 *   named                one named member (the configured safety buddy)
 */
export type PushAudience = 'self' | 'owner' | 'members_except_self' | 'named';

export interface PushEventDraft {
  category: PushCategory;
  audience: PushAudience;
  /** For audience 'named': the recipient's account user id. */
  recipientUserId: string | null;
  title: string;
  body: string;
  /** In app only detail. Never rendered on a lock screen. */
  data: Record<string, string>;
  dedupeKey: string;
  ttlSeconds: number;
  collapseKey: string | null;
}

const GENERIC: Record<PushCategory, { title: string; body: string }> = {
  'disruption.owner_alert': {
    title: 'A change affects your trip',
    body: 'Open the app to review what changed and what you can do about it.',
  },
  'collaborator.proposal': {
    title: 'A change is waiting for your review',
    body: 'Someone on your trip proposed a change. Open the app to look it over.',
  },
  'trip.reflowed': {
    title: 'Your trip was updated',
    body: 'The plan for a shared trip was recalculated. Open the app to see the current version.',
  },
  'safety.checkin_missed': {
    title: 'A check in was missed',
    body: 'A traveler you are the safety buddy for did not check in as planned. Open the app for details.',
  },
  'safety.help_requested': {
    title: 'Your traveler asked for help',
    body: 'Open the app to see the details and respond.',
  },
};

function draft(
  category: PushCategory,
  audience: PushAudience,
  input: {
    tripId: string;
    dedupePart: string;
    ttlSeconds: number;
    recipientUserId?: string | null;
    data?: Record<string, string>;
  },
): PushEventDraft {
  const generic = GENERIC[category];
  return {
    category,
    audience,
    recipientUserId: input.recipientUserId ?? null,
    title: generic.title,
    body: generic.body,
    data: { ...(input.data ?? {}), tripId: input.tripId, route: '/trip/' + input.tripId },
    dedupeKey: 'improv:' + category + ':' + input.tripId + ':' + input.dedupePart,
    ttlSeconds: input.ttlSeconds,
    collapseKey: 'improv:' + category + ':' + input.tripId,
  };
}

export interface DisruptionSignal {
  tripId: string;
  /** Stable id of the thing disrupted (item id, proposal id). */
  sourceId: string;
  /**
   * What kind of material disruption this is. Only these kinds are
   * push worthy under the plan; anything smaller is a minor
   * adjustment and never becomes an event.
   */
  kind: 'transport_cancelled' | 'transport_delay_breaks_connection' | 'activity_cancelled' | 'venue_closed' | 'replan_ready';
}

/**
 * The owner's own trip is materially disrupted, or a replan proposal
 * is ready for review. One event per (trip, source): a re detected
 * disruption with the same source id dedupes away.
 */
export function ownerDisruptionEvent(signal: DisruptionSignal): PushEventDraft {
  return draft('disruption.owner_alert', 'self', {
    tripId: signal.tripId,
    dedupePart: signal.sourceId,
    // A disruption alert is worth delivering for a day, not a week.
    ttlSeconds: 24 * 3600,
    data: { sourceId: signal.sourceId, kind: signal.kind },
  });
}

/**
 * A collaborator's proposal (or a change they applied) is waiting on
 * the owner. Fires to the trip owner, never to the actor.
 */
export function collaboratorProposalEvent(input: {
  tripId: string;
  proposalId: string;
}): PushEventDraft {
  return draft('collaborator.proposal', 'owner', {
    tripId: input.tripId,
    dedupePart: input.proposalId,
    ttlSeconds: 24 * 3600,
    data: { proposalId: input.proposalId },
  });
}

/**
 * A replan was applied and the timeline recalculated: the trip's
 * other members learn the plan moved. One event per applied plan.
 */
export function tripReflowedEvent(input: { tripId: string; planId: string }): PushEventDraft {
  return draft('trip.reflowed', 'members_except_self', {
    tripId: input.tripId,
    dedupePart: input.planId,
    ttlSeconds: 24 * 3600,
    data: { planId: input.planId },
  });
}

// --- Safety buddy check ins -------------------------------------------
//
// The safety configuration is per trip and device local (the traveler
// configures it on their own device; see ui/push-settings.ts). The
// buddy is a trip member with an account: push can only reach
// accounts. Buddies without accounts keep receiving the safety buddy
// edition exactly as before; nothing here replaces it.

export interface SafetyCheckInConfig {
  enabled: boolean;
  /** The buddy's account user id (a trip member). */
  buddyUserId: string | null;
  /** Local times of day the traveler plans to check in, "HH:MM". */
  dueTimes: string[];
  /** Minutes after a due time before it counts as missed. */
  graceMin: number;
}

export const DEFAULT_SAFETY_CONFIG: SafetyCheckInConfig = {
  enabled: false,
  buddyUserId: null,
  dueTimes: [],
  graceMin: 60,
};

export function safetyConfigured(config: SafetyCheckInConfig): boolean {
  return config.enabled && config.buddyUserId !== null && config.dueTimes.length > 0;
}

export interface MissedCheckIn {
  /** The due instant that was missed, ISO. */
  dueISO: string;
  /** Stable per due instant, so a re evaluation dedupes. */
  slotKey: string;
}

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isTimeOfDay(v: unknown): v is string {
  return typeof v === 'string' && TIME_OF_DAY.test(v);
}

/**
 * Which configured check ins are missed as of `nowISO`: a due time on
 * a trip day whose grace window has passed with no check in recorded
 * at or after the due time. Pure and clock injected, so the sweep in
 * services/push-share.ts and its tests share one definition.
 *
 * `tripDates` bounds the schedule to the trip's own days: a due time
 * is owed once per trip day, never before or after the trip.
 */
export function missedCheckIns(input: {
  config: SafetyCheckInConfig;
  tripDates: readonly string[];
  lastCheckInISO: string | null;
  nowISO: string;
}): MissedCheckIn[] {
  const { config } = input;
  if (!safetyConfigured(config)) return [];
  const now = Date.parse(input.nowISO);
  if (Number.isNaN(now)) return [];
  const last = input.lastCheckInISO ? Date.parse(input.lastCheckInISO) : NaN;
  const out: MissedCheckIn[] = [];
  for (const date of input.tripDates) {
    for (const time of config.dueTimes) {
      if (!isTimeOfDay(time)) continue;
      // Due times are wall clock times on the traveler's device,
      // which is on the trip's own time while traveling: build the
      // instant in device local time, never UTC.
      const due = new Date(
        Number(date.slice(0, 4)),
        Number(date.slice(5, 7)) - 1,
        Number(date.slice(8, 10)),
        Number(time.slice(0, 2)),
        Number(time.slice(3, 5)),
      ).getTime();
      if (Number.isNaN(due)) continue;
      const deadline = due + Math.max(0, config.graceMin) * 60_000;
      if (now <= deadline) continue;
      if (!Number.isNaN(last) && last >= due) continue;
      out.push({ dueISO: new Date(due).toISOString(), slotKey: date + 'T' + time });
    }
  }
  return out.sort((a, b) => (a.dueISO < b.dueISO ? -1 : a.dueISO > b.dueISO ? 1 : 0));
}

/** A configured buddy learns a scheduled check in was missed. */
export function safetyCheckInMissedEvent(input: {
  tripId: string;
  buddyUserId: string;
  missed: MissedCheckIn;
}): PushEventDraft {
  return draft('safety.checkin_missed', 'named', {
    tripId: input.tripId,
    recipientUserId: input.buddyUserId,
    dedupePart: input.missed.slotKey,
    ttlSeconds: 12 * 3600,
    data: { dueISO: input.missed.dueISO },
  });
}

/** The traveler asks their configured buddy for help, on purpose. */
export function safetyHelpRequestEvent(input: {
  tripId: string;
  buddyUserId: string;
  requestId: string;
}): PushEventDraft {
  return draft('safety.help_requested', 'named', {
    tripId: input.tripId,
    recipientUserId: input.buddyUserId,
    dedupePart: input.requestId,
    ttlSeconds: 12 * 3600,
    data: { requestId: input.requestId },
  });
}
