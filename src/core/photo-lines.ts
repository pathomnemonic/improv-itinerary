// The "Photo: https://commons.wikimedia.org/wiki/File:..." line the
// traveler's AI puts in a note is an instruction to the app, not text for
// the traveler to read. It stays in the stored note (the app finds the
// photo from it) and is left out of every place a note is displayed.

const PHOTO_LINE_RE = /^[ \t]*Photo:[ \t]*https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+[ \t]*$/gim;

export function withoutPhotoLines(notes: string): string {
  if (!notes.includes('commons.wikimedia.org')) return notes;
  return notes.replace(PHOTO_LINE_RE, '').replace(/\n{2,}/g, '\n').trim();
}
