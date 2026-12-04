import { describe, expect, it } from 'vitest';
import { mount as mountJourney } from '../src/ui/journey';
import { buildSampleLisbonPorto } from '../src/data/fixture-samples';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// The journey stop card's photo band had the same defect class the
// expansion photo fix closed (wirePhotoImage in ui/expansion.ts):
// img.src was assigned BEFORE img.onerror was attached. An error
// event cannot interleave a synchronous assignment, so the live
// consequence was narrower than the expansion's blank panel: only
// the already settled case slipped through. A photo that already
// failed before the handler attached (a cached error) reports
// complete with no pixels and fires no error event ever, so the
// fallback never ran and the card kept a dead band. The fix mirrors
// wirePhotoImage's discipline locally (listener before src, the
// settled check after it). UI phase 3 changed the band's fallback
// itself: a failed photo now turns the band into the illustrated
// placeholder (the horizon gradient and kind motif) instead of
// removing the band, so no card ever shows an empty cream box.
// These tests pin each state.

function findByClass(root: FakeElement, cls: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.className.split(/\s+/).includes(cls)) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}

function mountDay2(): FakeElement {
  installFakeDocument();
  const fixture = buildSampleLisbonPorto();
  const day = fixture.days[1];
  const items = fixture.items.filter((i) => i.dayId === day.id);
  const container = new FakeElement('div');
  mountJourney(container as unknown as HTMLElement, {
    day,
    items,
    branches: fixture.branches,
    destinations: fixture.trip.destinations,
    nowMin: 500,
  });
  return container;
}

function bands(root: FakeElement): FakeElement[] {
  return findByClass(root, 'journey__photo-band');
}

function bandImgs(root: FakeElement): FakeElement[] {
  return findByClass(root, 'journey__photo-img');
}

// Run fn with every img the view creates reporting the given settled
// state, the way a cached load or failure leaves it: complete, with
// pixels (loaded) or without (failed), and no event ever firing.
function withSettledImgs(naturalWidth: number, fn: () => void): void {
  const proto = FakeElement.prototype as unknown as Record<string, unknown>;
  proto.complete = true;
  proto.naturalWidth = naturalWidth;
  try {
    fn();
  } finally {
    delete proto.complete;
    delete proto.naturalWidth;
  }
}

describe('journey photo band failure discipline', () => {
  it('a band photo that already failed before the handler could observe an event becomes the illustrated placeholder', () => {
    withSettledImgs(0, () => {
      const container = mountDay2();
      const placeholderBands = findByClass(container, 'journey__photo-band--placeholder');
      expect(placeholderBands.length).toBeGreaterThan(0);
      expect(bands(container)).toHaveLength(placeholderBands.length);
      // The dead img never renders; the motif carries the band.
      expect(bandImgs(container)).toHaveLength(0);
      expect(findByClass(container, 'journey__motif').length).toBeGreaterThan(0);
      // The stops themselves still render.
      expect(findAll(container, 'article').length).toBeGreaterThan(0);
    });
  });

  it('a band photo that already loaded keeps its band', () => {
    withSettledImgs(960, () => {
      const container = mountDay2();
      expect(bands(container).length).toBeGreaterThan(0);
      expect(bandImgs(container)).toHaveLength(bands(container).length);
    });
  });

  it('a band photo that fails after mounting becomes the illustrated placeholder', () => {
    const container = mountDay2();
    const before = bands(container).length;
    expect(before).toBeGreaterThan(0);
    bandImgs(container)[0].dispatch('error', {});
    // The band stays, wearing the placeholder; its img is gone.
    expect(bands(container)).toHaveLength(before);
    expect(findByClass(container, 'journey__photo-band--placeholder')).toHaveLength(1);
    expect(bandImgs(container)).toHaveLength(before - 1);
  });
});
