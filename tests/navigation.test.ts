import { describe, expect, it } from 'vitest';
import { distanceWords, follow, instruction, offRouteVerdict, sliceLeg, walkMinutes } from '../src/core/navigation';
import { cleanSteps, parseDayRoute } from '../src/services/day-route';
import type { RouteStep } from '../src/services/day-route';

// A straight street running east, then a turn north: about 400 m, then 200 m.
const P = (lat: number, lng: number) => ({ lat, lng });
const line = [P(38.7, -9.15), P(38.7, -9.1475), P(38.7, -9.145), P(38.7009, -9.145), P(38.7018, -9.145)];
const steps: RouteStep[] = [
  { maneuver: 'depart', modifier: null, name: 'Rua A', distanceM: 440, durationSec: 330, at: line[0] },
  { maneuver: 'turn', modifier: 'left', name: 'Rua B', distanceM: 200, durationSec: 150, at: line[2] },
  { maneuver: 'arrive', modifier: 'right', name: '', distanceM: 0, durationSec: 0, at: line[4] },
];

describe('navigation', () => {
  it('words the steps plainly', () => {
    expect(instruction(steps[0])).toBe('Start walking on Rua A');
    expect(instruction(steps[1])).toBe('Turn left onto Rua B');
    expect(instruction(steps[2])).toBe('Your destination is on the right');
    expect(instruction({ ...steps[1], modifier: 'straight' })).toBe('Continue straight on Rua B');
  });
  it('says distances the way a person does', () => {
    expect(distanceWords(8)).toBe('now');
    expect(distanceWords(64)).toBe('60 m');
    expect(distanceWords(420)).toBe('400 m');
    expect(distanceWords(1340)).toBe('1.3 km');
    expect(walkMinutes(400)).toBe(6);
  });
  it('follows a position along the leg', () => {
    const start = follow(P(38.7, -9.1499), line, steps);
    expect(start?.stepIndex).toBe(1);
    expect(start && start.toStepM).toBeGreaterThan(300);
    expect(start?.arrived).toBe(false);
    const past = follow(P(38.7004, -9.145), line, steps);
    expect(past?.stepIndex).toBe(2);
    expect(past && past.remainingM).toBeLessThan(210);
    const end = follow(P(38.7018, -9.145), line, steps);
    expect(end?.arrived).toBe(true);
  });
  it('measures how far off the route a position is', () => {
    const off = follow(P(38.7045, -9.1475), line, steps);
    expect(off && off.offRouteM).toBeGreaterThan(300);
    expect(follow(P(38.7, -9.1), [], steps)).toBeNull();
  });
  it('raises off route only after two bad fixes in a row, widened by accuracy', () => {
    expect(offRouteVerdict([10, 90], 10)).toBe(false);
    expect(offRouteVerdict([90, 95], 10)).toBe(true);
    expect(offRouteVerdict([90, 95], 80)).toBe(false);
    expect(offRouteVerdict([95], 5)).toBe(false);
  });
  it('slices the day line to one leg', () => {
    const day = [...line, P(38.703, -9.14)];
    const leg = sliceLeg(day, line[1], line[3]);
    expect(leg[0]).toEqual(line[1]);
    expect(leg[leg.length - 1]).toEqual(line[3]);
  });
});

describe('route steps from the router', () => {
  const body = {
    code: 'Ok',
    routes: [
      {
        geometry: { coordinates: [[-9.15, 38.7], [-9.14, 38.7]] },
        distance: 800,
        duration: 600,
        legs: [
          {
            distance: 800,
            duration: 600,
            steps: [
              { maneuver: { type: 'depart', modifier: 'east', location: [-9.15, 38.7] }, name: 'Rua A', distance: 800, duration: 600 },
              { maneuver: { type: 'arrive', location: [-9.14, 38.7] }, name: '', distance: 0, duration: 0 },
              { maneuver: { type: 'turn' }, name: 'bad', distance: 1, duration: 1 },
            ],
          },
        ],
      },
    ],
  };
  it('keeps the usable steps and drops damaged ones', () => {
    const r = parseDayRoute(body, 2);
    expect(r?.legs[0].steps?.map((s) => s.maneuver)).toEqual(['depart', 'arrive']);
    expect(r?.legs[0].steps?.[0].at).toEqual({ lat: 38.7, lng: -9.15 });
  });
  it('a leg with no steps still routes', () => {
    const noSteps = JSON.parse(JSON.stringify(body));
    delete noSteps.routes[0].legs[0].steps;
    expect(parseDayRoute(noSteps, 2)?.legs[0].steps).toBeUndefined();
    expect(cleanSteps('nope')).toBeUndefined();
  });
});
