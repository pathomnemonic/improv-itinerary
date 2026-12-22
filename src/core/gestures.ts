// The gestures the app understands, each with its mouse and keyboard
// equivalent, in plain words. One list feeds the Settings help card and the
// show-once hints, so they cannot drift apart.
export interface GestureInfo {
  id: string;
  where: string;
  touch: string;
  mouse: string;
  keyboard: string;
  hint: string;
}

export const GESTURES: readonly GestureInfo[] = [
  { id: 'peek', where: 'A stop on the Itinerary', touch: 'Press and hold', mouse: 'Right-click', keyboard: 'The More button on the stop, or the Menu key, or Shift and F10', hint: 'Press and hold a stop for quick actions.' },
  { id: 'scrub', where: 'The slider on Today', touch: 'Slide a finger', mouse: 'Drag the slider', keyboard: 'Arrow keys', hint: 'Slide to see where you will be at any time.' },
  { id: 'swipe', where: 'A to-do or idea row', touch: 'Swipe right to finish, left to remove', mouse: 'Use the buttons on the row', keyboard: 'Tab to the row buttons', hint: 'Swipe a row to finish or remove it.' },
  { id: 'day', where: 'A day', touch: 'Swipe sideways to change day', mouse: 'Day chips or Tomorrow', keyboard: 'Tab to the day chips', hint: 'Swipe sideways to change day.' },
  { id: 'pull', where: 'The top of Today', touch: 'Pull down', mouse: 'The Adjust my day button', keyboard: 'The Adjust my day button', hint: 'Pull down to adjust your day.' },
  { id: 'zoom', where: 'The Itinerary', touch: 'Pinch in for the overview, spread for detail', mouse: 'Hold Ctrl and scroll', keyboard: 'Open or close stops with Enter', hint: 'Pinch to zoom the day.' },
  { id: 'daydrop', where: 'A stop on the Itinerary', touch: 'Press and hold, then Move to another day', mouse: 'Drag the stop onto a day at the top', keyboard: 'The More button, then Move to another day', hint: 'Drag a stop onto a day to move it there.' },
  // Named exception (R69-1): freehand ink has no keyboard route. Its keyboard alternative is placing a
  // sticker, stamp or text note. The carry strip that appears on a long press is a touch only shortcut
  // (R71-1); Move to another day in the More menu does the same job from a keyboard or mouse.
  { id: 'ink', where: 'Marks on a stop, ticket or map', touch: 'Draw with a finger', mouse: 'Draw with the mouse', keyboard: 'No freehand route: place a sticker, stamp or text note instead', hint: 'Draw on a stop with a finger.' },
  { id: 'mute', where: 'An optional card on Today', touch: 'Press and hold to hide it', mouse: 'Right-click to hide it', keyboard: 'Settings, Things you have hidden', hint: 'Press and hold a card to hide it.' },
  { id: 'fold', where: 'A day on the Itinerary', touch: 'Swipe up on its title to fold it, down to open', mouse: 'The arrow beside the title', keyboard: 'The arrow beside the title', hint: 'Swipe up on a day title to fold it.' },
  { id: 'ladder', where: 'A stop on the Itinerary', touch: 'Tap to open, tap again to close', mouse: 'Click to open or close', keyboard: 'Up and down between stops, right to open, left or Escape to close', hint: 'Tap a stop to open it.' },
  { id: 'retime', where: 'A stop on a wide screen', touch: 'Edit the stop', mouse: 'Drag the grip on the stop', keyboard: 'Edit the stop', hint: 'Drag a stop to change its time.' },
  { id: 'hold', where: 'Erasing everything', touch: 'Press and hold the button', mouse: 'Press and hold the button', keyboard: 'Enter', hint: 'Press and hold to confirm.' },
  { id: 'shake', where: 'After a change', touch: 'Shake the phone to undo', mouse: 'Undo button', keyboard: 'Undo button', hint: 'Shake to undo the last change.' },
];

const KEY = 'improv-itinerary.hints-seen';

function read(): string[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function hintSeen(id: string): boolean {
  return read().includes(id);
}

export function markHintSeen(id: string): void {
  try {
    const seen = read();
    if (!seen.includes(id)) globalThis.localStorage?.setItem(KEY, JSON.stringify([...seen, id]));
  } catch {
    // Storage may be blocked; the hint then simply shows again.
  }
}

export function resetHints(): void {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // Nothing to reset.
  }
}

export function gestureHint(id: string): string | null {
  return GESTURES.find((g) => g.id === id)?.hint ?? null;
}
