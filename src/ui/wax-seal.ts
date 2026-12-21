// A wax seal for a trip that has a live share link: a scalloped disc of red wax
// pressed with a small compass star. Decoration only; the link row carries the
// words ("Shared"), so the seal is hidden from screen readers.
export function waxSealHtml(): string {
  const petals = Array.from({ length: 12 }, (_, i) => {
    const a = (i * 30 * Math.PI) / 180;
    return '<circle cx="' + (50 + 38 * Math.cos(a)).toFixed(1) + '" cy="' + (50 + 38 * Math.sin(a)).toFixed(1) + '" r="10"/>';
  }).join('');
  return (
    '<svg class="wax-seal" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
    '<g class="wax-seal__wax">' + petals + '<circle cx="50" cy="50" r="38"/></g>' +
    '<circle class="wax-seal__rim" cx="50" cy="50" r="27"/>' +
    '<path class="wax-seal__star" d="M50 27 L55 45 L73 50 L55 55 L50 73 L45 55 L27 50 L45 45 Z"/>' +
    '</svg>'
  );
}
