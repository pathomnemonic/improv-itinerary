// The traveler: the app's mascot character, first slice
// (iteration 5, per files/ui-mascot-character-system-2026-11-30.md,
// the GenAI panel system both models converged on).
//
// Five poses only: ready, walking, waiting, plans changing
// (pivot), and day finished. The full pose library is a later
// iteration. The rules the panel set, and this module keeps:
//
//   - Identity anchors never change: the oversized soft travel
//     hat and the rounded orange daypack from the settled app
//     icon (public/icon.svg: pack #f97f10, deep orange pocket
//     #e85d04, cream roll #f7e3b2). At least the hat and the
//     pack read in every pose; in the finished pose the pack is
//     down beside him, still in frame.
//   - Poses carry tone, labels carry facts. The glyph is always
//     aria-hidden; every surface that shows it also prints the
//     state in words beside it. No fact is ever pose only.
//   - A changed plan is not a failure: the pivot pose is calm,
//     one hand on the hat, the other palm up, with the lopsided
//     wry mouth from the panel's mouth sheet. No panic, no slump.
//   - Expression is the mouth alone (plus content closed eyes
//     when the day is finished): two dot eyes, no nose, no
//     eyebrows. Palette never changes by state.
//   - Motion is the stylesheet's business: the walking pose's
//     limbs carry the same swing classes the Journey walker has
//     always used, and the global reduced motion block stills
//     them. No pose animates on its own.
//
// The canvas matches the Journey walker's (40 by 44), so the
// glyph drops into the existing time marker disc unchanged.

import { avatarDef, readLook, skinColor, type AvatarLook, type HairStyle, type Species } from './avatar';
import { profileService } from './profile';

export type MascotPose = 'ready' | 'walking' | 'waiting' | 'pivot' | 'finished' | 'cheer' | 'tired';

/** The five poses of the first slice, in build order. */
export const MASCOT_POSES: readonly MascotPose[] = [
  'ready',
  'walking',
  'waiting',
  'pivot',
  'finished',
  'cheer',
  'tired',
];

export interface MascotStateInput {
  /** The Journey gait for the current minute, when inside the day. */
  gait?: 'amble' | 'brisk' | 'jog' | 'rest' | 'idle';
  /** Where now sits against the day's drawn span. */
  dayPhase: 'before' | 'inside' | 'after';
  /** A plan change is being shown or reviewed right now. */
  planChanging?: boolean;
}

/**
 * Which pose the traveler holds, from explicit plan state only,
 * never from a guess about the user. Priority follows the panel:
 * disruption first, then the day's end, then movement, then
 * waiting, then ready.
 */
export function mascotPoseFor(input: MascotStateInput): MascotPose {
  if (input.planChanging) return 'pivot';
  if (input.dayPhase === 'after') return 'finished';
  switch (input.gait) {
    case 'amble':
    case 'brisk':
    case 'jog':
      return 'walking';
    case 'rest':
      return 'waiting';
    default:
      return 'ready';
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag: string, attrs: Record<string, string>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

let INK = '#4a3f3a';
let SKIN = '#f2b183';
let PACK = '#f97f10';
let PACK_DEEP = '#e85d04';
let ROLL = '#f7e3b2';
let HAT = '#e8c87a';
let HAT_BAND = '#b3541e';
let SHIRT = '#0f5e63';
let SHIRT_DARK = '#0b4a4e';
let TROUSERS = '#37424a';
let HAT_STYLE: string = 'soft';
let SPECIES: Species = 'person';
let HAIR: HairStyle = 'none';
let HAIR_COLOR = '#4a3a2a';
let FUR_LIGHT = '#ffffff';

/** The look the profile service holds, with the device copy as the
 *  fallback for any field the account has not set. */
function serviceLook(): AvatarLook {
  const p = profileService().get();
  const device = readLook();
  return { avatar: p.avatar || device.avatar, skin: p.skin || device.skin } as AvatarLook;
}

/** Load the traveler's chosen look into the drawing colours. */
function applyLook(look: AvatarLook): void {
  const d = avatarDef(look.avatar);
  SPECIES = d.species;
  HAIR = d.hair;
  HAIR_COLOR = d.hairColor;
  FUR_LIGHT = d.furLight;
  // Critters wear their own fur; people wear the chosen skin tone.
  SKIN = d.species === 'person' ? skinColor(look.skin) : d.fur;
  PACK = d.pack;
  PACK_DEEP = d.packDeep;
  ROLL = d.roll;
  HAT = d.hatColor;
  HAT_BAND = d.hatBand;
  SHIRT = d.shirt;
  SHIRT_DARK = d.shirtDark;
  TROUSERS = d.trousers;
  HAT_STYLE = d.hat;
}

/** The daypack on his back, the settled icon's pack: orange body,
 *  cream bedroll on top, deep orange front pocket. */
function packParts(): SVGElement[] {
  return [
    svgEl('rect', { x: '11', y: '16', width: '8', height: '12', rx: '3.2', fill: PACK }),
    svgEl('rect', { x: '11.4', y: '14.2', width: '7.2', height: '3.6', rx: '1.8', fill: ROLL }),
    svgEl('rect', { x: '12', y: '21', width: '4.4', height: '4.4', rx: '1.4', fill: PACK_DEEP }),
  ];
}

/** Hair behind the head. Reads as a hairstyle, never as a gender: every
 *  style sits under the same hat anchor. */
function hairBack(): SVGElement[] {
  if (SPECIES !== 'person') return [];
  switch (HAIR) {
    // Side curtains only, never under the chin, so it reads as hair and not a beard.
    case 'long':
      return [
        svgEl('path', { d: 'M18.2 8.4 Q16.8 14 17.6 19.6 L19.8 19.4 Q19.4 14 19.6 9 Z', fill: HAIR_COLOR }),
        svgEl('path', { d: 'M27.8 8.4 Q29.2 14 28.4 19.6 L26.2 19.4 Q26.6 14 26.4 9 Z', fill: HAIR_COLOR }),
      ];
    case 'bob':
      return [
        svgEl('path', { d: 'M18.2 8.4 Q17 11.8 18 13.8 L19.9 13.4 Q19.4 11.6 19.6 9 Z', fill: HAIR_COLOR }),
        svgEl('path', { d: 'M27.8 8.4 Q29 11.8 28 13.8 L26.1 13.4 Q26.6 11.6 26.4 9 Z', fill: HAIR_COLOR }),
      ];
    case 'ponytail':
      return [svgEl('path', { d: 'M18.8 8.6 Q13.6 9.4 14.8 16.4', stroke: HAIR_COLOR, 'stroke-width': '2.6', 'stroke-linecap': 'round', fill: 'none' })];
    case 'curly':
      return [
        svgEl('circle', { cx: '18.3', cy: '10.4', r: '2.1', fill: HAIR_COLOR }),
        svgEl('circle', { cx: '27.7', cy: '10.4', r: '2.1', fill: HAIR_COLOR }),
        svgEl('circle', { cx: '19.2', cy: '13', r: '1.7', fill: HAIR_COLOR }),
        svgEl('circle', { cx: '26.8', cy: '13', r: '1.7', fill: HAIR_COLOR }),
      ];
    default:
      return [];
  }
}

/** Hair in front: a fringe under the hat brim and short tufts at the sides. */
function hairFront(): SVGElement[] {
  if (SPECIES !== 'person') return [];
  switch (HAIR) {
    case 'short':
      return [
        svgEl('path', { d: 'M18.5 9.2 Q18.4 6.8 20.2 6.6 Q19.4 8.4 20.2 9.6 Z', fill: HAIR_COLOR }),
        svgEl('path', { d: 'M27.5 9.2 Q27.6 6.8 25.8 6.6 Q26.6 8.4 25.8 9.6 Z', fill: HAIR_COLOR }),
      ];
    case 'bob':
    case 'long':
      return [svgEl('path', { d: 'M18.5 9.6 Q18.6 6.6 21 6.5 Q19.6 8.4 20 10.4 Z M27.5 9.6 Q27.4 6.6 25 6.5 Q26.4 8.4 26 10.4 Z', fill: HAIR_COLOR })];
    case 'ponytail':
      return [svgEl('path', { d: 'M18.6 9.2 Q18.6 6.8 20.6 6.6 Q19.6 8.4 20.2 9.8 Z', fill: HAIR_COLOR })];
    default:
      return [];
  }
}

/** Critter ears, drawn before the hat so the crown overlaps their bases. */
function earParts(): SVGElement[] {
  const inner = FUR_LIGHT;
  switch (SPECIES) {
    case 'fox':
    case 'cat':
      return [
        svgEl('path', { d: 'M17.8 8 L18 1.6 L22 5.2 Z', fill: SKIN }),
        svgEl('path', { d: 'M18.6 6.6 L18.8 3.6 L20.6 5.4 Z', fill: inner }),
        svgEl('path', { d: 'M28.2 8 L28 1.6 L24 5.2 Z', fill: SKIN }),
        svgEl('path', { d: 'M27.4 6.6 L27.2 3.6 L25.4 5.4 Z', fill: inner }),
      ];
    case 'bear':
      return [
        svgEl('circle', { cx: '18.4', cy: '4.4', r: '2.3', fill: SKIN }),
        svgEl('circle', { cx: '18.4', cy: '4.4', r: '1.1', fill: inner }),
        svgEl('circle', { cx: '27.6', cy: '4.4', r: '2.3', fill: SKIN }),
        svgEl('circle', { cx: '27.6', cy: '4.4', r: '1.1', fill: inner }),
      ];
    case 'bunny':
      return [
        svgEl('ellipse', { cx: '18', cy: '4.6', rx: '1.5', ry: '3.8', fill: SKIN, transform: 'rotate(-24 18 4.6)' }),
        svgEl('ellipse', { cx: '18', cy: '4.8', rx: '0.7', ry: '2.6', fill: inner, transform: 'rotate(-24 18 4.8)' }),
        svgEl('ellipse', { cx: '28', cy: '4.6', rx: '1.5', ry: '3.8', fill: SKIN, transform: 'rotate(24 28 4.6)' }),
        svgEl('ellipse', { cx: '28', cy: '4.8', rx: '0.7', ry: '2.6', fill: inner, transform: 'rotate(24 28 4.8)' }),
      ];
    default:
      return [];
  }
}

/** A tail beside the pack for the upright poses; people have none. */
function tailParts(): SVGElement[] {
  switch (SPECIES) {
    case 'fox':
      return [limb('M12 28 Q6 29 6.4 22', SKIN, '3.6'), svgEl('circle', { cx: '6.4', cy: '21.4', r: '1.9', fill: FUR_LIGHT })];
    case 'cat':
      return [limb('M12 28 Q6.4 28.6 7.4 21.6', SKIN, '2.4')];
    case 'bear':
      return [svgEl('circle', { cx: '10.4', cy: '27', r: '2.1', fill: SKIN })];
    case 'bunny':
      return [svgEl('circle', { cx: '10.4', cy: '27', r: '2.3', fill: FUR_LIGHT })];
    default:
      return [];
  }
}

/** Head with the hat anchor: a wide soft brim and a low crown in
 *  warm sand with a rust band, over two dot eyes and the pose's
 *  mouth. The finished pose closes the eyes in contentment. */
function headParts(pose: MascotPose, dx = -2.5): SVGElement[] {
  const parts: SVGElement[] = [...hairBack(), svgEl('circle', { cx: '23', cy: '9.2', r: '4.7', fill: SKIN })];
  if (SPECIES !== 'person') {
    // Muzzle and nose; the pose's mouth is drawn over it below.
    parts.push(
      svgEl('ellipse', { cx: '23.3', cy: '11.9', rx: '2.9', ry: '2.1', fill: FUR_LIGHT }),
      svgEl('ellipse', { cx: '23.3', cy: '10.6', rx: '0.9', ry: '0.65', fill: INK }),
    );
  }
  if (pose === 'finished' || pose === 'tired') {
    parts.push(
      svgEl('path', { d: 'M19.6 9.6 Q20.9 8.6 22.2 9.6', stroke: INK, 'stroke-width': '1.1', 'stroke-linecap': 'round', fill: 'none' }),
      svgEl('path', { d: 'M24.4 9.6 Q25.7 8.6 27 9.6', stroke: INK, 'stroke-width': '1.1', 'stroke-linecap': 'round', fill: 'none' }),
    );
  } else {
    parts.push(
      svgEl('circle', { cx: '20.9', cy: '9.4', r: '0.95', fill: INK }),
      svgEl('circle', { cx: '25.7', cy: '9.4', r: '0.95', fill: INK }),
    );
  }
  const mouths: Record<MascotPose, SVGElement> = {
    // Neutral smile.
    ready: svgEl('path', { d: 'M21.4 12.2 Q23.3 13.7 25.2 12.2', stroke: INK, 'stroke-width': '1.1', 'stroke-linecap': 'round', fill: 'none' }),
    // Open smile.
    walking: svgEl('path', { d: 'M21.6 11.9 Q23.3 14.6 25 11.9 Q23.3 13 21.6 11.9 Z', fill: INK }),
    // Thinking flat.
    waiting: svgEl('path', { d: 'M21.7 12.7 L24.9 12.7', stroke: INK, 'stroke-width': '1.1', 'stroke-linecap': 'round', fill: 'none' }),
    // Lopsided wry: rises on the side of the raised palm.
    pivot: svgEl('path', { d: 'M21.4 12.5 Q23.2 13.9 25.4 11.9', stroke: INK, 'stroke-width': '1.1', 'stroke-linecap': 'round', fill: 'none' }),
    // Content closed smile.
    finished: svgEl('path', { d: 'M21.6 12.1 Q23.3 13.5 25 12.1', stroke: INK, 'stroke-width': '1.1', 'stroke-linecap': 'round', fill: 'none' }),
    // Big open grin, arms up.
    cheer: svgEl('path', { d: 'M20.9 11.6 Q23.3 15.6 25.7 11.6 Q23.3 12.8 20.9 11.6 Z', fill: INK }),
    // Soft tired mouth, a little off to one side.
    tired: svgEl('path', { d: 'M21.8 12.8 Q23.6 12.2 25.2 12.9', stroke: INK, 'stroke-width': '1.1', 'stroke-linecap': 'round', fill: 'none' }),
  };
  parts.push(mouths[pose]);
  // The hat: crown first, then the brim across the brow. Five styles, one
  // anchor: a hat that always reads in every pose.
  const hatParts: SVGElement[] = [];
  if (HAT_STYLE === 'cap') {
    hatParts.push(
      svgEl('path', { d: 'M18.6 7.6 A4.6 4.6 0 0 1 27.4 7.6 Z', fill: HAT }),
      svgEl('path', { d: 'M22 7.2 L30.4 8.4 L22 9 Z', fill: HAT_BAND }),
    );
  } else if (HAT_STYLE === 'bucket') {
    hatParts.push(
      svgEl('path', { d: 'M19.2 7.4 A3.8 4.2 0 0 1 26.8 7.4 Z', fill: HAT }),
      svgEl('path', { d: 'M19.2 7.4 A3.8 4.2 0 0 1 26.8 7.4 L26.8 8.2 L19.2 8.2 Z', fill: HAT_BAND }),
      svgEl('ellipse', { cx: '23', cy: '8.3', rx: '6.8', ry: '1.5', fill: HAT }),
    );
  } else if (HAT_STYLE === 'sun') {
    hatParts.push(
      svgEl('path', { d: 'M19.6 7.4 A3.6 3.2 0 0 1 26.4 7.4 Z', fill: HAT }),
      svgEl('path', { d: 'M19.6 7.4 A3.6 3.2 0 0 1 26.4 7.4 L26.4 8.2 L19.6 8.2 Z', fill: HAT_BAND }),
      svgEl('ellipse', { cx: '23', cy: '8.2', rx: '10.6', ry: '2', fill: HAT }),
    );
  } else if (HAT_STYLE === 'beanie') {
    hatParts.push(
      svgEl('path', { d: 'M18.4 8 A4.6 5.4 0 0 1 27.6 8 Z', fill: HAT }),
      svgEl('rect', { x: '18.2', y: '7', width: '9.6', height: '2', rx: '1', fill: HAT_BAND }),
      svgEl('circle', { cx: '23', cy: '2.4', r: '1.4', fill: HAT_BAND }),
    );
  } else {
    hatParts.push(
      svgEl('path', { d: 'M18.6 7.2 A4.6 4.2 0 0 1 27.4 7.2 Z', fill: HAT }),
      svgEl('path', { d: 'M18.6 7.2 A4.6 4.2 0 0 1 27.4 7.2 L27.4 8.1 L18.6 8.1 Z', fill: HAT_BAND }),
      svgEl('ellipse', { cx: '23', cy: '8.2', rx: '8.6', ry: '1.9', fill: HAT }),
    );
  }
  // Ears peek out beside the hat; hair that frames the face sits under its brim.
  parts.push(...earParts());
  const hatG = document.createElementNS(SVG_NS, 'g');
  // Lifted so the brim clears the eyes.
  hatG.setAttribute('transform', 'translate(0 ' + (HAT_STYLE === 'sun' ? -2.6 : HAT_STYLE === 'bucket' ? -2.1 : -1.6) + ')');
  hatG.append(...hatParts);
  parts.push(hatG as unknown as SVGElement);
  parts.push(...hairFront());
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('transform', 'translate(' + dx + ' -0.8)');
  g.append(...parts);
  return [g as unknown as SVGElement];
}

function limb(d: string, stroke: string, width: string, cls?: string): SVGElement {
  const el = svgEl('path', {
    d,
    stroke,
    'stroke-width': width,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    fill: 'none',
  });
  if (cls) el.setAttribute('class', cls);
  return el;
}

/** Weather gear, always drawn and shown by the stylesheet from the root's
 *  data-wx-gear, so no surface has to pass the weather in. Positions follow
 *  the pose: the seated figure sits further right. */
function weatherGear(pose: MascotPose): SVGElement[] {
  const x = pose === 'finished' || pose === 'tired' ? 24.5 : 20.5;
  const g = (cls: string, ...kids: SVGElement[]): SVGElement => {
    const el = document.createElementNS(SVG_NS, 'g') as unknown as SVGElement;
    el.setAttribute('class', 'wx-gear wx-gear--' + cls);
    el.append(...kids);
    return el;
  };
  return [
    g(
      'jacket',
      limb('M' + x + ' 15 L' + x + ' 27', '#c4543c', '7.6'),
      limb('M' + (x - 0.4) + ' 15.4 L' + (x - 0.4) + ' 26.6', '#a9402b', '0.8'),
      limb('M' + (x - 3.4) + ' 14.4 Q' + x + ' 16.8 ' + (x + 3.4) + ' 14.4', '#e8c87a', '2.4'),
    ),
    g(
      'umbrella',
      limb('M' + (x + 9) + ' 5 L' + (x + 9) + ' 21', INK, '0.9'),
      svgEl('path', { d: 'M' + (x + 0.5) + ' 6 Q' + (x + 9) + ' -4.5 ' + (x + 17.5) + ' 6 Q' + (x + 13) + ' 4.4 ' + (x + 9) + ' 6 Q' + (x + 5) + ' 4.4 ' + (x + 0.5) + ' 6 Z', fill: '#2f7f86' }),
    ),
    g(
      'sweat',
      svgEl('path', { d: 'M' + (x + 5.4) + ' 4.6 q1.1 1.7 0 2.6 q-1.1 -0.9 0 -2.6 Z', fill: '#8fd3f0', class: 'wx-drop wx-drop--a' }),
      svgEl('path', { d: 'M' + (x - 6.4) + ' 7.2 q1.1 1.7 0 2.6 q-1.1 -0.9 0 -2.6 Z', fill: '#8fd3f0', class: 'wx-drop wx-drop--b' }),
    ),
  ];
}

/** The traveler's inline SVG for one pose. Decorative by
 *  contract: aria-hidden, with the state always printed in words
 *  by the surface that places him. */
export function mascotGlyph(pose: MascotPose, look?: AvatarLook): SVGSVGElement {
  applyLook(look ?? serviceLook());
  const svg = document.createElementNS(SVG_NS, 'svg') as unknown as SVGSVGElement;
  svg.setAttribute('viewBox', '0 0 40 44');
  svg.setAttribute('width', '36');
  svg.setAttribute('height', '40');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'mascot-glyph mascot-glyph--' + pose);
  svg.dataset.pose = pose;

  if (pose === 'finished') {
    // Seated at the day's end: pack down beside him, legs folded,
    // content closed eyes. The pack stays in frame, off his back.
    svg.append(
      svgEl('rect', { x: '2.8', y: '23.5', width: '10.5', height: '4.4', rx: '2.2', fill: ROLL }),
      svgEl('rect', { x: '3.4', y: '27.5', width: '11', height: '11', rx: '3.4', fill: PACK }),
      svgEl('rect', { x: '5.6', y: '31.5', width: '6.4', height: '5.2', rx: '1.7', fill: PACK_DEEP }),
      limb('M24.2 28 L18.8 33 L25.5 36.8', TROUSERS, '4.2'),
      limb('M23.2 17.5 L18.5 24.5', SHIRT_DARK, '3.6'),
      limb('M24.5 15 L24.5 27', SHIRT, '6.2'),
      limb('M24.8 27 L31 31.8 L23.8 35.8', TROUSERS, '4.2'),
      limb('M24.2 17.5 L29.8 24.8', SHIRT, '3.8'),
      ...headParts(pose, 1.5),
      ...weatherGear(pose),
    );
    return svg;
  }

  if (pose === 'tired') {
    // Slumped at the day's end: sitting low, shoulders down, head tipped, pack beside him, a few Zs.
    svg.append(
      svgEl('rect', { x: '2.8', y: '23.5', width: '10.5', height: '4.4', rx: '2.2', fill: ROLL }),
      svgEl('rect', { x: '3.4', y: '27.5', width: '11', height: '11', rx: '3.4', fill: PACK }),
      svgEl('rect', { x: '5.6', y: '31.5', width: '6.4', height: '5.2', rx: '1.7', fill: PACK_DEEP }),
      limb('M24.2 29 L19.5 34 L26 37.5', TROUSERS, '4.2'),
      limb('M23.4 19 L20 27', SHIRT_DARK, '3.6'),
      limb('M24.6 17.5 L24.6 28', SHIRT, '6.4'),
      limb('M25 28 L31 32 L24 36', TROUSERS, '4.2'),
      limb('M25.4 20 L29 28', SHIRT, '3.8'),
      ...headParts(pose, 1.5),
      svgEl('path', { d: 'M31 4 h3.4 l-3.4 3.6 h3.4', stroke: INK, 'stroke-width': '0.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', opacity: '0.7' }),
      svgEl('path', { d: 'M35 0.6 h2.4 l-2.4 2.6 h2.4', stroke: INK, 'stroke-width': '0.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', opacity: '0.5' }),
      ...weatherGear(pose),
    );
    return svg;
  }

  const bob = document.createElementNS(SVG_NS, 'g');
  bob.setAttribute('class', 'wbob');
  bob.append(...tailParts());

  if (pose === 'walking') {
    // Mid stride: the limbs carry the walker's swing classes, so
    // the stylesheet's gait animation (and its reduced motion
    // block) drives him exactly as it always has.
    bob.append(
      limb('M19.8 27 L15.5 36.5', TROUSERS, '4', 'legB'),
      limb('M20.5 17.5 L15 24', SHIRT_DARK, '3.4', 'armB'),
      ...packParts(),
      limb('M20.5 15 L20.5 27', SHIRT, '6'),
      limb('M20.5 17.5 L26.5 24', SHIRT, '3.4', 'armF'),
      limb('M21.4 27 L27.5 36.5', TROUSERS, '4', 'legF'),
      ...headParts(pose),
    );
  } else if (pose === 'ready') {
    // Standing ready: feet planted, arms easy at his sides, the
    // neutral smile. The before the day and at a stop pose.
    bob.append(
      limb('M19.8 27 L19 37', TROUSERS, '4'),
      limb('M21.4 27 L24 37', TROUSERS, '4'),
      ...packParts(),
      limb('M20.5 15 L20.5 27', SHIRT, '6'),
      limb('M18.6 17 L16.4 25', SHIRT_DARK, '3.4'),
      limb('M22.4 17 L24.6 25', SHIRT, '3.4'),
      ...headParts(pose),
    );
  } else if (pose === 'cheer') {
    // Both arms up in a V, feet apart, the big grin: a day that went the way it was planned.
    bob.append(
      limb('M19.4 27 L17.2 37', TROUSERS, '4'),
      limb('M21.6 27 L24.6 37', TROUSERS, '4'),
      ...packParts(),
      limb('M20.5 15 L20.5 27', SHIRT, '6'),
      limb('M19 16.6 L14.6 8.4 L13.4 4.6', SHIRT_DARK, '3.4'),
      limb('M22 16.6 L26.4 8.4 L28 5', SHIRT, '3.4'),
      svgEl('circle', { cx: '13.2', cy: '4', r: '1.5', fill: SKIN }),
      svgEl('circle', { cx: '28.2', cy: '4.4', r: '1.5', fill: SKIN }),
      ...headParts(pose),
    );
  } else if (pose === 'waiting') {
    // Waiting, not resting: standing, arms folded, one toe
    // tapping, the flat thinking mouth. The pack stays on.
    bob.append(
      limb('M19.8 27 L19.2 37', TROUSERS, '4'),
      limb('M21.4 27 L24.5 34.5 L27.5 35.5', TROUSERS, '4'),
      ...packParts(),
      limb('M20.5 15 L20.5 27', SHIRT, '6'),
      limb('M20.5 17.5 L26 20.5', SHIRT_DARK, '3.4'),
      limb('M20.8 20.5 L26.2 17.8', SHIRT, '3.4'),
      ...headParts(pose),
    );
  } else {
    // Pivot: one hand up on the hat, the other out palm up, a
    // half step turned toward the new plan. Calm, never alarmed.
    bob.append(
      limb('M19.8 27 L18.5 36.5', TROUSERS, '4'),
      limb('M21.4 27 L26 36', TROUSERS, '4'),
      ...packParts(),
      limb('M20.5 15 L20.5 27', SHIRT, '6'),
      limb('M20.5 17 L24.5 10.8 L27.5 8.6', SHIRT_DARK, '3.4'),
      limb('M20.8 17.5 L28.5 21.5', SHIRT, '3.4'),
      svgEl('circle', { cx: '29.6', cy: '21.2', r: '1.6', fill: SKIN }),
      ...headParts(pose),
    );
  }
  bob.append(...weatherGear(pose));
  svg.appendChild(bob);
  return svg;
}

/** The glyph in a figure span a surface can drop into a layout.
 *  Aria-hidden as a whole: the surface prints the state in words. */
export function mascotFigure(pose: MascotPose): HTMLElement {
  const figure = document.createElement('span');
  figure.className = 'mascot mascot--' + pose;
  figure.setAttribute('aria-hidden', 'true');
  figure.appendChild(mascotGlyph(pose));
  return figure;
}

/**
 * The mascot as the app's one voice: a note that speaks with a small pose beside its words.
 * `voiceNoteHtml` returns the markup (a placeholder the page fills in) and `hydrateVoices` swaps each
 * placeholder for the drawn figure after a render. The words still carry the whole message.
 */
export function voiceNoteHtml(pose: MascotPose, innerHtml: string, extraClass = ''): string {
  return '<section class="voice-note' + (extraClass ? ' ' + extraClass : '') + '" role="status"><span class="voice-note__art" data-voice-pose="' + pose + '" aria-hidden="true"></span><div class="voice-note__words">' + innerHtml + '</div></section>';
}

export function hydrateVoices(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-voice-pose]').forEach((el) => {
    if (el.firstChild) return;
    const pose = el.dataset.voicePose as MascotPose;
    el.appendChild(mascotGlyph(MASCOT_POSES.includes(pose) ? pose : 'ready'));
  });
}
