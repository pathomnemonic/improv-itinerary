import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  fieldConfirmationValue,
  makeFieldConfirmation,
  type FieldConfirmation,
} from '../src/core/field-confirmations';
import type { BookingDetails, Item } from '../src/core/types';
import { mount, type ExpansionHandle, type ExpansionOptions, type OwnPhoto } from '../src/ui/expansion';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// Regression tests for fix/detail-expansion-update-merge (GPT 9):
//
// showDetail in src/ui/app.ts used to call
//   expansionHandle.update({ ...expansionOptions, fieldConfirmations: confs })
// when the confirmations load finished, and
//   expansionHandle.update({ ...expansionOptions, ownPhotos })
// when the photos load finished. expansionOptions is captured once,
// with neither field, and expansion's update replaces state
// wholesale, so whichever load finished second erased the field the
// first one had delivered: photos made a traveler's field
// confirmations vanish from the needs check block, and a
// confirmations refresh made the traveler's own photos vanish.
//
// The fix keeps one current options object in showDetail: each load
// merges its field into it and updates from it.
//
// The showDetail closure lives deep inside renderToday and is not
// reachable in this suite (no DOM pattern for a full Today render),
// so the wiring is pinned at the source segment (the
// app-shell-defects precedent), and the observable contract is
// exercised through the real expansion mount driven the way the
// fixed caller drives it, in both completion orders, with the pre
// fix call pattern shown to lose the first field. All data
// fictional.

const DAY_DATE = '2027-03-12';
const AT = '2027-01-01T00:00:00.000Z';

function makeItem(booking: Partial<BookingDetails>): Item {
  return {
    id: 'item_merge',
    tripId: 'trip_merge',
    dayId: 'day_merge',
    kind: 'booking',
    title: 'Fictional flight',
    notes: '',
    startMin: 600,
    endMin: 700,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: {
      subtype: 'flight',
      provider: 'ZZ Airways',
      reference: 'MERGE1',
      address: '',
      cutoffs: [],
      ...booking,
    },
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 10,
    costAmount: null,
    costCurrency: null,
    createdBy: 'tester',
    visibility: 'private',
    createdAtISO: AT,
  };
}

// A bare flight: time unverified, terminal missing, deadline missing,
// so the needs check block flags all three fields.
const bare = makeItem({ subtype: 'flight' });

function confirmation(field: 'terminal-or-station' | 'time'): FieldConfirmation {
  return makeFieldConfirmation({
    tripId: bare.tripId,
    itemId: bare.id,
    field,
    confirmedBy: 'tester',
    confirmedAtISO: AT,
    value: fieldConfirmationValue(bare, field),
  });
}

const PHOTOS: OwnPhoto[] = [{ id: 'photo_1', url: 'blob:own-1', name: 'mine.jpg' }];

function installDom(): void {
  installFakeDocument();
  const g = globalThis as { HTMLButtonElement?: unknown; HTMLAnchorElement?: unknown };
  g.HTMLButtonElement = FakeElement;
  g.HTMLAnchorElement = FakeElement;
}

function flaggedFields(container: FakeElement): string[] {
  return findAll(container, 'button')
    .filter((b) => b.dataset.action === 'confirm-field')
    .map((b) => b.dataset.field)
    .sort();
}

function photoSrcs(container: FakeElement): string[] {
  return findAll(container, 'img').map((i) => i.src);
}

// The fixed caller, mirroring showDetail after the fix: one current
// options object, each async load merges its own field into it and
// updates the handle from it.
function fixedCaller(handle: ExpansionHandle, base: ExpansionOptions) {
  let currentOptions: ExpansionOptions = { ...base };
  return {
    confirmationsLoaded(confs: FieldConfirmation[]): void {
      currentOptions = { ...currentOptions, fieldConfirmations: confs };
      handle.update(currentOptions);
    },
    photosLoaded(ownPhotos: OwnPhoto[]): void {
      currentOptions = { ...currentOptions, ownPhotos };
      handle.update(currentOptions);
    },
  };
}

function mountBare(): { container: FakeElement; handle: ExpansionHandle; base: ExpansionOptions } {
  installDom();
  const container = new FakeElement('div');
  const base: ExpansionOptions = {
    item: bare,
    dayDate: DAY_DATE,
    onConfirmField: () => undefined,
  };
  const handle = mount(container as unknown as HTMLElement, base);
  return { container, handle, base };
}

describe('detail expansion update merge (behavioral contract)', () => {
  it('confirmations then photos: the photos load keeps the confirmations', () => {
    const { container, handle, base } = mountBare();
    const caller = fixedCaller(handle, base);
    expect(flaggedFields(container)).toEqual(['cancellation-deadline', 'terminal-or-station', 'time']);

    caller.confirmationsLoaded([confirmation('terminal-or-station')]);
    expect(flaggedFields(container)).toEqual(['cancellation-deadline', 'time']);
    expect(photoSrcs(container)).toEqual([]);

    caller.photosLoaded(PHOTOS);
    // Both loads are visible at once: the photo renders and the
    // confirmed field stays out of the needs check list.
    expect(photoSrcs(container)).toEqual(['blob:own-1']);
    expect(flaggedFields(container)).toEqual(['cancellation-deadline', 'time']);
    handle.destroy();
  });

  it('photos then confirmations: the confirmations load keeps the photos', () => {
    const { container, handle, base } = mountBare();
    const caller = fixedCaller(handle, base);

    caller.photosLoaded(PHOTOS);
    expect(photoSrcs(container)).toEqual(['blob:own-1']);
    expect(flaggedFields(container)).toEqual(['cancellation-deadline', 'terminal-or-station', 'time']);

    caller.confirmationsLoaded([confirmation('terminal-or-station')]);
    expect(flaggedFields(container)).toEqual(['cancellation-deadline', 'time']);
    expect(photoSrcs(container)).toEqual(['blob:own-1']);
    handle.destroy();
  });

  it('a later confirmations refresh (the Mark as checked path) still keeps the photos', () => {
    const { container, handle, base } = mountBare();
    const caller = fixedCaller(handle, base);

    caller.confirmationsLoaded([confirmation('terminal-or-station')]);
    caller.photosLoaded(PHOTOS);
    // The traveler marks another field as checked; the confirm path
    // reloads the confirmations and updates again.
    caller.confirmationsLoaded([confirmation('terminal-or-station'), confirmation('time')]);
    expect(flaggedFields(container)).toEqual(['cancellation-deadline']);
    expect(photoSrcs(container)).toEqual(['blob:own-1']);
    handle.destroy();
  });

  it('the pre fix call pattern loses whichever field loaded first', () => {
    // Documents the defect: spreading the captured base options on
    // every update means the second completion's update carries only
    // its own field, and the expansion replaces state wholesale.
    const { container, handle, base } = mountBare();

    handle.update({ ...base, fieldConfirmations: [confirmation('terminal-or-station')] });
    expect(flaggedFields(container)).toEqual(['cancellation-deadline', 'time']);

    handle.update({ ...base, ownPhotos: PHOTOS });
    expect(photoSrcs(container)).toEqual(['blob:own-1']);
    // The confirmation the first load delivered is gone.
    expect(flaggedFields(container)).toEqual(['cancellation-deadline', 'terminal-or-station', 'time']);
    handle.destroy();
  });
});

describe('detail expansion update merge (showDetail wiring, pinned at the source)', () => {
  const appSource = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
  const start = appSource.indexOf('const expansionOptions: ExpansionOptions = {');
  const end = appSource.indexOf('void loadOwnPhotos();', start);
  const region = appSource.slice(start, end);

  it('finds the showDetail expansion region', () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(region).toContain('mountExpansion(detailEl, expansionOptions)');
  });

  it('keeps one current options object seeded from the mount options', () => {
    expect(region).toContain('let currentOptions: ExpansionOptions = { ...expansionOptions };');
  });

  it('no update spreads the captured mount options anymore', () => {
    expect(region).not.toContain('expansionHandle.update({ ...expansionOptions');
  });

  it('both confirmations loads merge into the current options before updating', () => {
    const merges = region.match(
      /currentOptions = \{ \.\.\.currentOptions, fieldConfirmations: confs \};/g,
    );
    expect(merges).toHaveLength(2);
  });

  it('the photos load merges into the current options before updating', () => {
    expect(region).toContain('currentOptions = { ...currentOptions, ownPhotos };');
  });

  it('every update in the region goes through the current options object', () => {
    const updates = region.match(/expansionHandle\.update\(currentOptions\);/g);
    expect(updates).toHaveLength(3);
  });
});
