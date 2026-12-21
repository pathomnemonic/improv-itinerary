// G17: absence test. With every native bridge unimplemented (the web
// build), each seam reports unavailable, nothing throws.

import { describe, expect, it } from 'vitest';
import { syncLiveActivity, endLiveActivity, _resetForTests } from '../src/services/live-activity-bridge';
import { publishWatchPlan, clearWatchPlan, publishFollow, clearFollow, isWatchReachable } from '../src/services/watch-bridge';
import { playHaptic } from '../src/services/haptics-capacitor';
import type { WatchFrame } from '../src/core/watch';

const frame: WatchFrame = {
  fromUtc: '2027-05-15T09:00:00Z',
  untilUtc: '2027-05-15T09:30:00Z',
  phase: 'leave',
  current: null,
  next: { title: 'Museum', kind: 'fixed', timeLabel: '10:00 AM', startUtc: '2027-05-15T10:00:00Z', endUtc: '2027-05-15T11:00:00Z' },
  targetUtc: '2027-05-15T10:00:00Z',
  targetKind: 'leave',
  blocksLeft: 1,
};

describe('G17: absence', () => {
  it('Live Activity seam does not throw on the web build', async () => {
    _resetForTests();
    const result = await syncLiveActivity(frame, Date.parse('2027-05-15T09:15:00Z'));
    expect(result.running).toBe(false); // web stub reports not running
    await endLiveActivity(); // no throw
  });

  it('watch bridge does not throw on the web build', async () => {
    // The web stub resolves { written: false }
    const r = await publishWatchPlan(null);
    expect(r.written).toBe(false);
    await clearWatchPlan(); // no throw
    await publishFollow({ stepIndex: 0, toStepM: 0, remainingM: 0, offRouteM: 0, arrived: false }); // no throw
    await clearFollow(); // no throw
  });

  it('isWatchReachable returns false on the web build', async () => {
    expect(await isWatchReachable()).toBe(false);
  });

  it('playHaptic does not throw on the web build', async () => {
    // On web, it uses navigator.vibrate or is a no-op
    await playHaptic('done'); // no throw
  });
});
