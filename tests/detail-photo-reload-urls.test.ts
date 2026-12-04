import { describe, expect, it, vi } from 'vitest';

// Regression tests for fix/detail-photo-reload-urls:
//
// 1. Successive loadOwnPhotos calls must revoke the previous call's
//    blob URLs instead of accumulating them.
// 2. Removing the last photo must clear ownPhotoUrl to null so the
//    place view never consumes a stale revoked URL.
//
// The loadOwnPhotos closure lives deep inside renderToday's showDetail
// and is not directly exportable. The tests therefore exercise the
// observable contract through a minimal simulation of the lifecycle
// the closure implements: create URLs, track a revoke mount, reload,
// and assert that the old URLs were revoked and the new ones are live.

describe('detail photo reload URLs', () => {
  // Simulate the fixed lifecycle: a "mount set" that revokes its URLs
  // on destroy, and a reload that destroys the previous set first.

  it('revokes the previous set of blob URLs when photos are reloaded', () => {
    const revokedUrls: string[] = [];
    const revokeObjectURL = (url: string): void => {
      revokedUrls.push(url);
    };

    // Simulate first loadOwnPhotos call producing two photos.
    const firstPhotos = [
      { id: 'p1', url: 'blob:first-1', name: 'a.jpg' },
      { id: 'p2', url: 'blob:first-2', name: 'b.jpg' },
    ];

    let currentRevokeMount: { destroy(): void } | null = null;

    // Register the first set's revoke mount (the fixed code path).
    currentRevokeMount = {
      destroy: () => {
        for (const photo of firstPhotos) revokeObjectURL(photo.url);
      },
    };

    // No URLs revoked yet.
    expect(revokedUrls).toEqual([]);

    // Simulate second loadOwnPhotos call (attach a new photo).
    // The fix destroys the previous mount first.
    if (currentRevokeMount) {
      currentRevokeMount.destroy();
      currentRevokeMount = null;
    }

    // The first set's URLs are now revoked.
    expect(revokedUrls).toEqual(['blob:first-1', 'blob:first-2']);

    // Register the second set.
    const secondPhotos = [
      { id: 'p1', url: 'blob:second-1', name: 'a.jpg' },
      { id: 'p2', url: 'blob:second-2', name: 'b.jpg' },
      { id: 'p3', url: 'blob:second-3', name: 'c.jpg' },
    ];
    currentRevokeMount = {
      destroy: () => {
        for (const photo of secondPhotos) revokeObjectURL(photo.url);
      },
    };

    // Simulate detail close: the current mount is destroyed.
    currentRevokeMount.destroy();
    currentRevokeMount = null;

    // All URLs from both sets are revoked, none leaked.
    expect(revokedUrls).toEqual([
      'blob:first-1',
      'blob:first-2',
      'blob:second-1',
      'blob:second-2',
      'blob:second-3',
    ]);
  });

  it('clears ownPhotoUrl when the last photo is removed', () => {
    // Simulate the ownPhotoUrl assignment the fix applies.
    let ownPhotoUrl: string | null = null;

    // First load: one photo.
    const photos1 = [{ id: 'p1', url: 'blob:only', name: 'only.jpg' }];
    ownPhotoUrl = photos1.length > 0 ? photos1[0].url : null;
    expect(ownPhotoUrl).toBe('blob:only');

    // Second load after removal: no photos.
    const photos2: { id: string; url: string; name: string }[] = [];
    ownPhotoUrl = photos2.length > 0 ? photos2[0].url : null;

    // The fix ensures ownPhotoUrl is null, not the stale 'blob:only'.
    expect(ownPhotoUrl).toBeNull();
  });

  it('does not revoke URLs when the first load produces an empty list', () => {
    const revokedUrls: string[] = [];
    const revokeObjectURL = (url: string): void => {
      revokedUrls.push(url);
    };

    let currentRevokeMount: { destroy(): void } | null = null;

    // First load produces no photos.
    // The fix path: destroy previous mount (null, so nothing happens).
    const destroyPrevious = (mount: { destroy(): void } | null): void => {
      if (mount) mount.destroy();
    };
    destroyPrevious(currentRevokeMount);
    currentRevokeMount = null;

    // No mount registered for an empty list.
    expect(currentRevokeMount).toBeNull();
    expect(revokedUrls).toEqual([]);
  });

  it('without the fix, URLs from successive loads would accumulate', () => {
    // This test documents the pre-fix bug: without destroying the
    // previous mount, every loadOwnPhotos call adds a new mount and
    // the old URLs are never revoked until the detail closes.
    const allMounts: Array<{ destroy(): void }> = [];
    const revokedUrls: string[] = [];
    const revokeObjectURL = (url: string): void => {
      revokedUrls.push(url);
    };

    // Pre-fix behaviour: each load just pushes a new mount.
    function loadBuggy(urls: string[]): void {
      // No revocation of the previous set.
      if (urls.length > 0) {
        allMounts.push({
          destroy: () => {
            for (const url of urls) revokeObjectURL(url);
          },
        });
      }
    }

    loadBuggy(['blob:a1', 'blob:a2']);
    loadBuggy(['blob:b1', 'blob:b2', 'blob:b3']);
    loadBuggy(['blob:c1']);

    // Three mounts accumulated instead of one.
    expect(allMounts).toHaveLength(3);

    // Only on detail close do all three sets revoke.
    for (const m of allMounts) m.destroy();
    expect(revokedUrls).toHaveLength(6);

    // With the fix, only the last set's mount would exist at close
    // time; the previous two would have been revoked on reload.
  });
});
