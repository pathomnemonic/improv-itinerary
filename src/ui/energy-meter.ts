// The energy budget, shown plainly: one line and a thin bar. It sits under
// the Adjust my day button on Today, beside the day's other numbers. When the
// day is full or heavy it says why in words and offers the one way out.
import { LEVEL_HELP, LEVEL_LABEL, type DayLoad } from '../core/energy';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function energyMeterHtml(load: DayLoad, tripId: string, dayId: string): string {
  if (load.stops === 0) return '';
  const pct = Math.min(100, Math.round(load.ratio * 100));
  const hot = load.level === 'over' || load.level === 'full';
  const why = hot ? load.factors.slice(0, 2).map((f) => f.text).join(' ') : '';
  return (
    '<section class="energy energy--' + load.level + '" aria-label="Energy for the day">' +
    '<p class="energy__line"><span class="energy__label">Energy</span>' +
    '<button type="button" class="energy__help" data-action="energy-help" data-day="' + esc(dayId) + '" aria-label="What is Energy? Explain and calibrate">?</button> ' +
    '<b class="energy__num">' + load.score + ' of ' + load.budget + '</b> ' +
    '<span class="energy__level">' + esc(LEVEL_LABEL[load.level]) + '</span></p>' +
    '<div class="energy__bar" role="img" aria-label="' + pct + ' percent of the energy budget"><span style="width:' + pct + '%"></span></div>' +
    (hot
      ? '<p class="energy__why muted">' + esc(LEVEL_HELP[load.level] + (why ? ' ' + why : '')) + '</p>' +
        (load.level === 'over'
          ? '<p class="energy__act"><button type="button" class="btn-secondary" data-action="energy-lighten" data-trip="' + esc(tripId) + '" data-day="' + esc(dayId) + '">Make this day lighter</button></p>'
          : '')
      : '') +
    '</section>'
  );
}
