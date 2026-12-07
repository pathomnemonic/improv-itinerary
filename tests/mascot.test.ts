// Mascot first slice (iteration 5): the five poses, the pose
// choice from plan state, the anchor discipline (hat plus the
// settled icon's daypack in every pose), and the Journey time
// marker wiring. The glyph is always aria-hidden; the words
// beside it carry the facts, and these tests pin both halves.

import { describe, expect, it } from 'vitest';
import { MASCOT_POSES, mascotFigure, mascotGlyph, mascotPoseFor } from '../src/ui/mascot';
import { mount as mountJourney } from '../src/ui/journey';
import type { Day, Item } from '../src/core/types';
import { FakeElement, installFakeDocument } from './fake-dom';

function fillsOf(root: FakeElement): string[] {
  const fills: string[] = [];
  const walk = (el: FakeElement): void => {
    const fill = el.getAttribute('fill');
    if (fill) fills.push(fill);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return fills;
}

function classesOf(root: FakeElement): string[] {
  const classes: string[] = [];
  const walk = (el: FakeElement): void => {
    const cls = el.getAttribute('class');
    if (cls) classes.push(cls);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return classes;
}

function dump(root: FakeElement): string {
  const parts: string[] = [];
  const walk = (el: FakeElement): void => {
    parts.push(
      el.tagName +
        '|' +
        (el.getAttribute('class') ?? '') +
        '|' +
        (el.getAttribute('d') ?? '') +
        '|' +
        (el.getAttribute('fill') ?? ''),
    );
    for (const child of el.children) walk(child);
  };
  walk(root);
  return parts.join('\n');
}

describe('mascotPoseFor', () => {
  it('puts a plan change first, ahead of every day state', () => {
    expect(mascotPoseFor({ dayPhase: 'after', planChanging: true })).toBe('pivot');
    expect(mascotPoseFor({ dayPhase: 'inside', gait: 'jog', planChanging: true })).toBe('pivot');
    expect(mascotPoseFor({ dayPhase: 'before', planChanging: true })).toBe('pivot');
  });

  it('finishes the day after its last drawn minute', () => {
    expect(mascotPoseFor({ dayPhase: 'after' })).toBe('finished');
    expect(mascotPoseFor({ dayPhase: 'after', gait: 'amble' })).toBe('finished');
  });

  it('walks on every moving gait', () => {
    for (const gait of ['amble', 'brisk', 'jog'] as const) {
      expect(mascotPoseFor({ dayPhase: 'inside', gait })).toBe('walking');
    }
  });

  it('waits in a long open gap and stands ready otherwise', () => {
    expect(mascotPoseFor({ dayPhase: 'inside', gait: 'rest' })).toBe('waiting');
    expect(mascotPoseFor({ dayPhase: 'inside', gait: 'idle' })).toBe('ready');
    expect(mascotPoseFor({ dayPhase: 'inside' })).toBe('ready');
    expect(mascotPoseFor({ dayPhase: 'before' })).toBe('ready');
  });
});

describe('mascotGlyph', () => {
  it('draws exactly the seven poses', () => {
    expect(MASCOT_POSES).toEqual(['ready', 'walking', 'waiting', 'pivot', 'finished', 'cheer', 'tired']);
  });

  it('keeps the hat and the daypack anchors in every pose', () => {
    installFakeDocument();
    for (const pose of MASCOT_POSES) {
      const glyph = mascotGlyph(pose) as unknown as FakeElement;
      const fills = fillsOf(glyph);
      // The daypack orange and its cream roll, from the settled icon.
      expect(fills, pose).toContain('#f97f10');
      expect(fills, pose).toContain('#f7e3b2');
      // The soft travel hat's sand.
      expect(fills, pose).toContain('#e8c87a');
      expect(glyph.dataset.pose).toBe(pose);
      expect(glyph.getAttribute('aria-hidden')).toBe('true');
      expect(glyph.getAttribute('viewBox')).toBe('0 0 40 44');
    }
  });

  it('gives every pose its own drawing', () => {
    installFakeDocument();
    const dumps = MASCOT_POSES.map((pose) => dump(mascotGlyph(pose) as unknown as FakeElement));
    expect(new Set(dumps).size).toBe(MASCOT_POSES.length);
  });

  it('carries the swing classes on the walking limbs, so the gait animation and its reduced motion block drive him', () => {
    installFakeDocument();
    const glyph = mascotGlyph('walking') as unknown as FakeElement;
    const classes = classesOf(glyph);
    for (const cls of ['wbob', 'legF', 'legB', 'armF', 'armB']) {
      expect(classes, cls).toContain(cls);
    }
  });

  it('wraps the glyph in an aria-hidden figure', () => {
    installFakeDocument();
    const figure = mascotFigure('pivot') as unknown as FakeElement;
    expect(figure.className).toContain('mascot--pivot');
    expect(figure.getAttribute('aria-hidden')).toBe('true');
    expect(figure.children).toHaveLength(1);
    expect(figure.children[0].dataset.pose).toBe('pivot');
  });
});

let seq = 0;
function item(patch: Partial<Item>): Item {
  seq += 1;
  return {
    id: 'i' + seq,
    tripId: 't',
    dayId: 'd',
    kind: 'anchor',
    title: 'Item ' + seq,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: '2026-11-28T00:00:00Z',
    ...patch,
  };
}

const baseDay: Day = { id: 'd', tripId: 't', date: '2027-03-13', title: 'Lisbon', note: '' };

function walkerPose(container: FakeElement): string | undefined {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes('journey__walker')) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(container);
  expect(found).toHaveLength(1);
  return found[0].dataset.pose;
}

describe('the Journey time marker wears the pose', () => {
  it('stands ready before the day and inside a stop', () => {
    installFakeDocument();
    const stop = item({ title: 'Market', startMin: 540, endMin: 600 });
    const before = new FakeElement('div');
    mountJourney(before as unknown as HTMLElement, { day: baseDay, items: [stop], nowMin: 480 });
    expect(walkerPose(before)).toBe('ready');

    const inside = new FakeElement('div');
    mountJourney(inside as unknown as HTMLElement, { day: baseDay, items: [stop], nowMin: 560 });
    expect(walkerPose(inside)).toBe('ready');
  });

  it('walks between stops and waits in a long open gap', () => {
    installFakeDocument();
    const a = item({ title: 'A', startMin: 540, endMin: 600 });
    const b = item({ title: 'B', startMin: 840, endMin: 870 });
    const walking = new FakeElement('div');
    mountJourney(walking as unknown as HTMLElement, { day: baseDay, items: [a, b], nowMin: 810 });
    expect(walkerPose(walking)).toBe('walking');

    const waiting = new FakeElement('div');
    mountJourney(waiting as unknown as HTMLElement, { day: baseDay, items: [a, b], nowMin: 700 });
    expect(walkerPose(waiting)).toBe('waiting');
  });

  it('sits finished after the day, beside the finished line in words', () => {
    installFakeDocument();
    const stop = item({ title: 'Market', startMin: 540, endMin: 600 });
    const after = new FakeElement('div');
    mountJourney(after as unknown as HTMLElement, { day: baseDay, items: [stop], nowMin: 1026 });
    expect(walkerPose(after)).toBe('finished');
    expect(after.textContent).toContain('No more scheduled plans today');
  });
});

describe('every look keeps every pose and its actions', () => {
  it('draws all seven poses for every look, with the hat and the pack in each', async () => {
    const { AVATARS } = await import('../src/ui/avatar');
    installFakeDocument();
    for (const a of AVATARS) {
      for (const pose of MASCOT_POSES) {
        const glyph = mascotGlyph(pose, { avatar: a.id, skin: 'warm' }) as unknown as FakeElement;
        const fills = fillsOf(glyph);
        expect(fills, a.id + ' ' + pose).toContain(a.pack);
        expect(fills, a.id + ' ' + pose).toContain(a.hatColor);
        expect(glyph.dataset.pose).toBe(pose);
        expect(glyph.getAttribute('aria-hidden')).toBe('true');
      }
    }
  });

  it('keeps the walking swing classes on every look', async () => {
    const { AVATARS } = await import('../src/ui/avatar');
    installFakeDocument();
    for (const a of AVATARS) {
      const classes = classesOf(mascotGlyph('walking', { avatar: a.id, skin: 'warm' }) as unknown as FakeElement);
      for (const cls of ['wbob', 'legF', 'legB', 'armF', 'armB']) expect(classes, a.id + ' ' + cls).toContain(cls);
    }
  });

  it('gives a critter its own fur instead of the chosen skin tone', async () => {
    installFakeDocument();
    const fox = fillsOf(mascotGlyph('ready', { avatar: 'fox', skin: 'deep' }) as unknown as FakeElement);
    expect(fox).toContain('#e07b39');
    expect(fox).not.toContain('#6f4630');
  });
});
