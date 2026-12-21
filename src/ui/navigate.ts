// The walking guide page: pure HTML for the instruction card and the step
// list. The page itself (loading the cached leg, polling the position) lives
// in app.ts; everything it shows is built here so it can be tested. All text
// from the router (street names) is escaped.

import { distanceWords, instruction, walkMinutes, type Follow } from '../core/navigation';
import type { RouteStep } from '../services/day-route';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function stepsHtml(steps: readonly RouteStep[], current: number | null): string {
  return (
    '<ol class="nav-steps">' +
    steps
      .map(
        (s, i) =>
          '<li class="nav-steps__row' + (i === current ? ' is-current' : '') + '"' + (i === current ? ' aria-current="step"' : '') + '>' +
          '<span class="nav-steps__text">' + esc(instruction(s)) + '</span>' +
          (s.maneuver !== 'arrive' ? '<span class="nav-steps__dist muted">' + esc(distanceWords(s.distanceM)) + '</span>' : '') +
          '</li>',
      )
      .join('') +
    '</ol>'
  );
}

export interface LiveCard {
  steps: readonly RouteStep[];
  state: Follow | null;
  /** Position accuracy in metres, when the device states it. */
  accuracyM?: number;
  offRoute: boolean;
  /** True once at least one position has been read. */
  following: boolean;
  /** Plain words for the way back onto the route; works with no signal. */
  returnLine?: string;
}

/** The big card: what to do next, how far, and how long is left. */
export function liveCardHtml(c: LiveCard, totalM: number): string {
  if (!c.following || !c.state) {
    return (
      '<p class="nav-card__next">' + esc(c.steps[0] ? instruction(c.steps[0]) : 'Follow the route') + '</p>' +
      '<p class="muted">About ' + esc(distanceWords(totalM)) + ', ' + walkMinutes(totalM) + ' min on foot. Tap Follow me to get the next turn as you walk.</p>'
    );
  }
  if (c.state.arrived) {
    return '<p class="nav-card__next">You have arrived.</p>';
  }
  if (c.offRoute) {
    return (
      '<p class="nav-card__next">You look off the route.</p>' +
      '<p class="muted">About ' + esc(distanceWords(c.state.offRouteM)) + ' from it. ' + (c.returnLine ? esc(c.returnLine) + ' ' : 'Walk back toward the line on the map. ') + 'Or recalculate when you have a connection.</p>' +
      '<p><button type="button" class="btn-secondary" data-nav-reroute>Recalculate from here</button></p>'
    );
  }
  const step = c.steps[c.state.stepIndex];
  return (
    '<p class="nav-card__dist">' + esc(distanceWords(c.state.toStepM)) + '</p>' +
    '<p class="nav-card__next">' + esc(step ? instruction(step) : 'Continue') + '</p>' +
    '<p class="muted">' + esc(distanceWords(c.state.remainingM)) + ' to go, about ' + walkMinutes(c.state.remainingM) + ' min.' +
    (c.accuracyM !== undefined && c.accuracyM > 60 ? ' Position is rough (about ' + Math.round(c.accuracyM) + ' m).' : '') + '</p>'
  );
}
