// The Today tab outside the trip itself: before it starts (a countdown and
// what to do next) and after it ends (a summary and the way to its
// memories). While the trip is under way Today is the day view instead.
import { countdownLabel, type PrepCheck, type PrepSummary } from '../core/trip-stage';
import { dateLabel } from '../core/time';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function dueLabel(c: PrepCheck): string {
  if (c.daysLeft < 0) return 'Overdue · was ' + dateLabel(c.deadline);
  if (c.daysLeft === 0) return 'Due today';
  if (c.daysLeft === 1) return 'Due tomorrow';
  return 'Due ' + dateLabel(c.deadline) + ' · in ' + c.daysLeft + ' days';
}

const head = (title: string): string =>
  '<header class="today-stage-head"><a class="back-link" href="#/">‹ All trips</a><h1>' + esc(title) + '</h1></header>';

export interface StageTrip {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  destinations: readonly string[];
}

export function prepHtml(trip: StageTrip, prep: PrepSummary): string {
  const where = trip.destinations.length ? ' · ' + esc(trip.destinations.join(', ')) : '';
  const due = prep.dueChecks.length
    ? '<ul class="stage-due__list">' +
      prep.dueChecks
        .map(
          (c) =>
            '<li class="stage-due__row' + (c.daysLeft < 0 ? ' stage-due__row--late' : '') + '"><a href="#/trip/' + esc(trip.id) + '/checks"><span class="stage-due__title">' +
            esc(c.title) + '</span><span class="stage-due__when muted">' + esc(dueLabel(c)) + '</span></a></li>',
        )
        .join('') +
      '</ul>' +
      (prep.openChecks > prep.dueChecks.length
        ? '<p><a class="btn-tertiary" href="#/trip/' + esc(trip.id) + '/checks">See all ' + prep.openChecks + ' to do</a></p>'
        : '')
    : '<p class="muted">Nothing is due yet. You are on track.</p>';
  const packing = prep.packing.total
    ? '<a class="stage-stat" href="#/trip/' + esc(trip.id) + '/packing"><b>' + prep.packing.done + ' of ' + prep.packing.total + '</b><span class="muted">packed</span></a>'
    : '<a class="stage-stat" href="#/trip/' + esc(trip.id) + '/packing"><b>Packing</b><span class="muted">start a list</span></a>';
  const bookings =
    '<a class="stage-stat" href="#/trip/' + esc(trip.id) + '/wallet"><b>' + prep.bookings + '</b><span class="muted">' + (prep.bookings === 1 ? 'booking' : 'bookings') + '</span></a>';
  const dayOne = prep.dayOne
    ? '<details class="card stage-dayone"><summary><h2 style="display:inline">Day one</h2></summary><p class="muted">' + esc(dateLabel(prep.dayOne.date)) + (prep.dayOne.title ? ' · ' + esc(prep.dayOne.title) : '') + '</p>' +
      (prep.dayOne.titles.length ? '<ul class="plain stage-dayone__list">' + prep.dayOne.titles.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '<p class="muted">Nothing planned yet.</p>') +
      '<p><button type="button" class="btn-secondary" data-action="today-preview" data-trip="' + esc(trip.id) + '">Preview day one</button> ' +
      '<a class="btn-tertiary" href="#/trip/' + esc(trip.id) + '">Open the plan</a></p></details>'
    : '<section class="card stage-dayone"><h2>No days yet</h2><p><a class="btn-primary" href="#/trip/' + esc(trip.id) + '">Open the plan</a></p></section>';
  return (
    head(trip.title) +
    '<main class="today-stage today-stage--before"><section class="stage-hero"><p class="stage-hero__count">' + esc(countdownLabel(prep.daysToGo)) + '</p>' +
    '<p class="muted">' + esc(dateLabel(trip.startDate)) + ' to ' + esc(dateLabel(trip.endDate)) + where + '</p></section>' +
    '<section class="card stage-due"><h2>To do</h2>' + due + '</section>' +
    '<section class="stage-stats">' + packing + bookings + '</section>' +
    dayOne +
    '</main>'
  );
}

export function afterHtml(trip: StageTrip, stats: { tripDays: number; bookings: number }): string {
  const link = (href: string, label: string, note: string): string =>
    '<li><a class="stage-link" href="' + href + '"><b>' + esc(label) + '</b><span class="muted">' + esc(note) + '</span></a></li>';
  const id = esc(trip.id);
  return (
    head(trip.title) +
    '<main class="today-stage today-stage--after"><section class="stage-hero"><p class="stage-hero__count">Trip complete</p>' +
    '<p class="muted">' + esc(dateLabel(trip.startDate)) + ' to ' + esc(dateLabel(trip.endDate)) +
    (trip.destinations.length ? ' · ' + esc(trip.destinations.join(', ')) : '') + '</p>' +
    '<p class="muted">' + stats.tripDays + (stats.tripDays === 1 ? ' day' : ' days') + ' · ' + stats.bookings + (stats.bookings === 1 ? ' booking' : ' bookings') + '</p></section>' +
    '<section class="card"><h2>Your memories</h2><ul class="plain stage-links">' +
    link('#/trip/' + id + '/wrapped', 'Wrapped', 'Your trip in numbers') +
    link('#/trip/' + id + '/album', 'Album', 'Photos from the trip') +
    link('#/trip/' + id + '/trip', 'Trip', 'Photos, companions and sharing') +
    '</ul><p><button type="button" class="btn-secondary" data-action="today-preview" data-trip="' + id + '">Look back at the last day</button></p></section></main>'
  );
}
