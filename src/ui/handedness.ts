// Left-handed mode: a device-local setting that mirrors swipe rows so the
// "done" swipe goes toward the thumb of the hand holding the phone.
// Right-handed (default): swipe right to complete, left to remove.
// Left-handed: swipe left to complete, right to remove.

export type Hand = 'right' | 'left';
export const HAND_KEY = 'improv-itinerary.hand';

export function isHand(value: unknown): value is Hand {
  return value === 'right' || value === 'left';
}

export function readHand(): Hand {
  try {
    const raw = (globalThis as { localStorage?: Storage }).localStorage?.getItem(HAND_KEY);
    if (!raw) return 'right';
    const parsed = JSON.parse(raw) as { hand?: unknown };
    return isHand(parsed.hand) ? parsed.hand : 'right';
  } catch {
    return 'right';
  }
}

export function setHand(hand: Hand): void {
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(HAND_KEY, JSON.stringify({ hand }));
  } catch {
    // A device that refuses storage keeps right-handed.
  }
}

export function handPickerHtml(current: Hand): string {
  const opt = (h: Hand, title: string, blurb: string): string =>
    '<label class="calm-option"><input type="radio" name="hand" value="' +
    h +
    '"' +
    (h === current ? ' checked' : '') +
    ' /><span class="calm-option__text"><b>' +
    title +
    '</b><small>' +
    blurb +
    '</small></span></label>';
  return (
    opt('right', 'Right-handed', 'Swipe a row right to finish it, left to remove it') +
    opt('left', 'Left-handed', 'Swipe a row left to finish it, right to remove it')
  );
}
