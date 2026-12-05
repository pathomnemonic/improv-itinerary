// A drafted journal line for the day, from what was actually done. The
// traveler can edit or discard it; nothing is saved until they save it.

export function draftJournalLine(doneTitles: readonly string[]): string | null {
  const titles = doneTitles.map((t) => t.trim()).filter((t) => t.length > 0);
  if (titles.length === 0) return null;
  if (titles.length === 1) return 'Today: ' + titles[0] + '.';
  if (titles.length === 2) return 'Today: ' + titles[0] + ' and ' + titles[1] + '.';
  const more = titles.length - 2;
  return 'Today: ' + titles[0] + ', ' + titles[1] + ' and ' + more + ' more.';
}
