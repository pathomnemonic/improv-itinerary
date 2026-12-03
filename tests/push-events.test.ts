// Push event builders and the missed check in evaluator
// (core/push-events.ts). The builders are the contract the producer
// and the SQL RPC share: category, audience, generic lock screen
// text, dedupe key, ttl.
import { describe, expect, it } from 'vitest';
import {
  collaboratorProposalEvent,
  missedCheckIns,
  ownerDisruptionEvent,
  pushCategoryDefault,
  safetyCheckInMissedEvent,
  safetyHelpRequestEvent,
  tripReflowedEvent,
  type SafetyCheckInConfig,
} from '../src/core/push-events';

const TRIP_ID = '00000000-0000-0000-0000-0000000000c1';

describe('event builders', () => {
  it('owner disruption: self audience, exact category and dedupe key', () => {
    const e = ownerDisruptionEvent({ tripId: TRIP_ID, sourceId: 'prop-1', kind: 'replan_ready' });
    expect(e.category).toBe('disruption.owner_alert');
    expect(e.audience).toBe('self');
    expect(e.dedupeKey).toBe('improv:disruption.owner_alert:' + TRIP_ID + ':prop-1');
    expect(e.ttlSeconds).toBe(24 * 3600);
    expect(e.data.kind).toBe('replan_ready');
    expect(e.data.route).toBe('/trip/' + TRIP_ID);
  });

  it('lock screen text is generic: no trip id, no source id, no times', () => {
    const e = ownerDisruptionEvent({
      tripId: TRIP_ID,
      sourceId: 'flight-UA1234',
      kind: 'transport_cancelled',
    });
    expect(e.title + ' ' + e.body).not.toContain(TRIP_ID);
    expect(e.title + ' ' + e.body).not.toContain('UA1234');
    expect(e.title).toBe('A change affects your trip');
  });

  it('collaborator proposal goes to the owner audience', () => {
    const e = collaboratorProposalEvent({ tripId: TRIP_ID, proposalId: 'plan-9' });
    expect(e.category).toBe('collaborator.proposal');
    expect(e.audience).toBe('owner');
    expect(e.dedupeKey).toBe('improv:collaborator.proposal:' + TRIP_ID + ':plan-9');
  });

  it('reflow goes to the other members', () => {
    const e = tripReflowedEvent({ tripId: TRIP_ID, planId: 'plan-9' });
    expect(e.category).toBe('trip.reflowed');
    expect(e.audience).toBe('members_except_self');
  });

  it('safety events are named to the configured buddy', () => {
    const missed = safetyCheckInMissedEvent({
      tripId: TRIP_ID,
      buddyUserId: 'user-buddy',
      missed: { dueISO: '2027-05-15T21:00:00.000Z', slotKey: '2027-05-15T21:00' },
    });
    expect(missed.category).toBe('safety.checkin_missed');
    expect(missed.audience).toBe('named');
    expect(missed.recipientUserId).toBe('user-buddy');
    const help = safetyHelpRequestEvent({ tripId: TRIP_ID, buddyUserId: 'user-buddy', requestId: 'r1' });
    expect(help.category).toBe('safety.help_requested');
    expect(help.audience).toBe('named');
  });

  it('category defaults: disruptions and collaboration on, safety off', () => {
    expect(pushCategoryDefault('disruption.owner_alert')).toBe(true);
    expect(pushCategoryDefault('collaborator.proposal')).toBe(true);
    expect(pushCategoryDefault('trip.reflowed')).toBe(true);
    expect(pushCategoryDefault('safety.checkin_missed')).toBe(false);
    expect(pushCategoryDefault('safety.help_requested')).toBe(false);
  });
});

describe('missedCheckIns', () => {
  const config: SafetyCheckInConfig = {
    enabled: true,
    buddyUserId: 'user-buddy',
    dueTimes: ['21:00'],
    graceMin: 60,
  };
  // Local wall clock on the traveler's device: build instants the
  // same way the evaluator does.
  const localISO = (date: string, hh: number, mm: number): string =>
    new Date(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)) - 1,
      Number(date.slice(8, 10)),
      hh,
      mm,
    ).toISOString();

  it('a due time past its grace window with no check in is missed', () => {
    const missed = missedCheckIns({
      config,
      tripDates: ['2027-05-15'],
      lastCheckInISO: null,
      nowISO: localISO('2027-05-15', 22, 30),
    });
    expect(missed).toHaveLength(1);
    expect(missed[0].slotKey).toBe('2027-05-15T21:00');
  });

  it('inside the grace window is not missed yet', () => {
    const missed = missedCheckIns({
      config,
      tripDates: ['2027-05-15'],
      lastCheckInISO: null,
      nowISO: localISO('2027-05-15', 21, 30),
    });
    expect(missed).toHaveLength(0);
  });

  it('a check in at or after the due time covers the slot', () => {
    const missed = missedCheckIns({
      config,
      tripDates: ['2027-05-15'],
      lastCheckInISO: localISO('2027-05-15', 21, 15),
      nowISO: localISO('2027-05-15', 23, 0),
    });
    expect(missed).toHaveLength(0);
  });

  it('an unconfigured or disabled setup never reports a miss', () => {
    expect(
      missedCheckIns({
        config: { ...config, enabled: false },
        tripDates: ['2027-05-15'],
        lastCheckInISO: null,
        nowISO: localISO('2027-05-15', 23, 0),
      }),
    ).toHaveLength(0);
    expect(
      missedCheckIns({
        config: { ...config, buddyUserId: null },
        tripDates: ['2027-05-15'],
        lastCheckInISO: null,
        nowISO: localISO('2027-05-15', 23, 0),
      }),
    ).toHaveLength(0);
  });

  it('only trip days are owed, one slot per day', () => {
    const missed = missedCheckIns({
      config,
      tripDates: ['2027-05-15', '2027-05-16'],
      lastCheckInISO: null,
      nowISO: localISO('2027-05-16', 23, 0),
    });
    expect(missed.map((m) => m.slotKey)).toEqual(['2027-05-15T21:00', '2027-05-16T21:00']);
  });
});
