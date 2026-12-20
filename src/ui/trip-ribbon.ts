// Draws the trip ribbon (core/trip-ribbon.ts): one band per city, one dot per
// day. A dot is a tick; the band is the button that jumps to its first day, so the ribbon is also
// the way around a long trip with a thumb, a mouse or the keyboard.

import type { TripRibbon } from '../core/trip-ribbon';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function dayWord(n: number): string {
  return n === 1 ? '1 day' : n + ' days';
}

/** Nothing for a trip with no days, or one band of two days or fewer: the list says it all. */
export function tripRibbonHtml(ribbon: TripRibbon): string {
  if (ribbon.totalDays < 3) return '';
  return (
    '<nav class="trip-ribbon" aria-label="The trip by city">' +
    ribbon.bands
      .map(
        (band, i) =>
          '<button type="button" class="trip-ribbon__band" data-action="plan-jump" data-day="' +
          esc(band.days[0].dayId) +
          '" data-tone="' +
          (i % 5) +
          '" style="flex-grow:' +
          band.days.length +
          '"><span class="trip-ribbon__city">' +
          esc(band.city) +
          '</span><span class="trip-ribbon__count">' +
          dayWord(band.days.length) +
          '</span><span class="trip-ribbon__dots" aria-hidden="true">' +
          band.days
            .map(
              (d) =>
                '<span class="trip-ribbon__dot trip-ribbon__dot--' +
                d.when +
                (d.hasFlight ? ' trip-ribbon__dot--flight' : '') +
                '"></span>',
            )
            .join('') +
          '</span></button>',
      )
      .join('') +
    '</nav>'
  );
}
