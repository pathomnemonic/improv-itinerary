// The builder's "Where to sleep" step, one block per picked city:
// the catalog's suggested area with its why line, a home base field
// prefilled with that area (the traveler's chosen area, which the
// builder lands as the home base anchor), and a link out to browse
// stays there. Booking stays a link out by design: the traveler books
// wherever they like and adds the reservation to the trip afterwards.

import { browseStaysUrl, lodgingAreaForCity } from '../data/lodging-areas';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function lodgingBlockHtml(city: string, country: string): string {
  const suggestion = lodgingAreaForCity(city);
  const areaName = suggestion?.areaName ?? city;
  const guide = suggestion
    ? '<p class="builder-lodging__area"><strong>Best area to stay: ' +
      esc(suggestion.areaName) +
      '</strong></p>' +
      '<p class="muted">' +
      esc(suggestion.why) +
      '</p>' +
      '<p class="muted">Near: ' +
      esc(suggestion.near) +
      '</p>'
    : '<p class="muted">No area guide for this city yet. Name the area you are staying in, if you know it.</p>';
  return (
    '<fieldset class="builder-lodging" data-city-lodging="' +
    esc(city) +
    '" hidden><legend>' +
    esc(city) +
    ': where to stay</legend>' +
    guide +
    '<p><label>Your home base area ' +
    '<input type="text" name="homebase-' +
    esc(city) +
    '" data-homebase-input="' +
    esc(city) +
    '" autocomplete="off" value="' +
    esc(suggestion ? suggestion.areaName : '') +
    '" /></label></p>' +
    '<p><a class="builder-lodging__browse" href="' +
    esc(browseStaysUrl(areaName, city)) +
    '" target="_blank" rel="noopener" data-browse-link="' +
    esc(city) +
    '">Browse stays in ' +
    esc(areaName) +
    '</a></p>' +
    '<p class="muted">Book anywhere you like, then come back and add the reservation here. ' +
    'Clear the area if you have not decided yet.</p>' +
    '</fieldset>'
  );
}
