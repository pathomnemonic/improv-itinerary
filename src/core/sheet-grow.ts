// B6: a detail sheet grows out of the card that opened it. Pure math for the
// first frame: where the sheet starts so that it sits exactly on its opener,
// then eases to rest. The opener stays put; the sheet never claims a place it
// does not end at, so nothing here changes what is shown, only how it arrives.

export interface Box { left: number; top: number; width: number; height: number }

export interface GrowFrom {
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
}

/** Transform that places `panel` over `opener` (centre to centre, scaled to its size). */
export function growFrom(opener: Box, panel: Box): GrowFrom | null {
  if (panel.width <= 0 || panel.height <= 0 || opener.width <= 0 || opener.height <= 0) return null;
  const ox = opener.left + opener.width / 2;
  const oy = opener.top + opener.height / 2;
  const px = panel.left + panel.width / 2;
  const py = panel.top + panel.height / 2;
  return {
    translateX: ox - px,
    translateY: oy - py,
    scaleX: Math.min(1, opener.width / panel.width),
    scaleY: Math.min(1, opener.height / panel.height),
  };
}

/** Whether to bother: an opener that is off screen or already panel sized reads as a plain rise. */
export function worthGrowing(opener: Box, viewportH: number): boolean {
  if (opener.width <= 0 || opener.height <= 0) return false;
  if (opener.top + opener.height < 0 || opener.top > viewportH) return false;
  return true;
}

export function growKeyframes(g: GrowFrom): [Keyframe, Keyframe] {
  return [
    {
      transform: `translate(${g.translateX}px, ${g.translateY}px) scale(${g.scaleX}, ${g.scaleY})`,
      opacity: 0.4,
    },
    { transform: 'none', opacity: 1 },
  ];
}
