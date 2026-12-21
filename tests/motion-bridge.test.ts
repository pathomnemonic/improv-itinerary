import { describe, it, expect, vi } from 'vitest';
import {
  FakeMotionPort,
  WebMotionPort,
  NativeMotionPort,
  isFaceDown,
  FACE_DOWN_BETA_MIN,
  type MotionPermissionSeam,
} from '../src/services/motion-bridge';
import type { OrientationReading, MotionPort } from '../src/services/capabilities';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function grantingSeam(): MotionPermissionSeam & { calls: number } {
  const seam = {
    calls: 0,
    async request() {
      seam.calls++;
      return 'granted' as const;
    },
  };
  return seam;
}

function denyingSeam(): MotionPermissionSeam {
  return { async request() { return 'denied' as const; } };
}

function flatReading(): OrientationReading {
  return { alpha: 0, beta: 0, gamma: 0, absolute: true };
}

function faceDownReading(): OrientationReading {
  return { alpha: 0, beta: 170, gamma: 0, absolute: true };
}

// ---------------------------------------------------------------------------
// G1. Interface compile time check (the fact that these assignments
// compile IS the gate; at this head the names do not exist).
// ---------------------------------------------------------------------------
describe('G1: MotionPort interface', () => {
  it('FakeMotionPort satisfies MotionPort', () => {
    const port: MotionPort = new FakeMotionPort();
    expect(port).toBeDefined();
  });

  it('WebMotionPort satisfies MotionPort', () => {
    const port: MotionPort = new WebMotionPort(grantingSeam());
    expect(port).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// G2. MotionPort steps
// ---------------------------------------------------------------------------
describe('G2: MotionPort steps', () => {
  it('fake returns its scripted count', async () => {
    const fake = new FakeMotionPort();
    fake.scriptedSteps = 4321;
    expect(await fake.stepsToday()).toBe(4321);
  });

  it('fake returns null when no steps scripted', async () => {
    const fake = new FakeMotionPort();
    expect(await fake.stepsToday()).toBeNull();
  });

  it('web implementation resolves null', async () => {
    const web = new WebMotionPort(grantingSeam());
    expect(await web.stepsToday()).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// G3. MotionPort orientation and faceDown
// ---------------------------------------------------------------------------
describe('G3: MotionPort orientation and faceDown', () => {
  it('orientation delivers events until unsubscribe', () => {
    const fake = new FakeMotionPort();
    const received: OrientationReading[] = [];
    const unsub = fake.orientation((r) => received.push(r));

    fake.emitOrientation(flatReading());
    fake.emitOrientation(faceDownReading());
    expect(received).toHaveLength(2);

    unsub();
    fake.emitOrientation(flatReading());
    expect(received).toHaveLength(2); // no more after unsub
  });

  it('faceDown fires true only while screen faces down, false when it leaves', () => {
    const fake = new FakeMotionPort();
    const states: boolean[] = [];
    const unsub = fake.faceDown((down) => states.push(down));

    fake.emitOrientation(flatReading());       // beta=0 -> not face down
    fake.emitOrientation(faceDownReading());   // beta=170 -> face down
    fake.emitOrientation(flatReading());       // beta=0 -> not face down

    expect(states).toEqual([false, true, false]);
    unsub();
  });

  it('with no event source, subscribing never throws and never fires', () => {
    // WebMotionPort with no window/DeviceOrientationEvent available
    const web = new WebMotionPort(grantingSeam());
    const received: OrientationReading[] = [];
    const unsub = web.orientation((r) => received.push(r));
    expect(received).toHaveLength(0);
    unsub(); // safe to call
  });
});

// ---------------------------------------------------------------------------
// G4. Motion permission asked exactly once
// ---------------------------------------------------------------------------
describe('G4: motion permission seam', () => {
  it('is asked exactly once across repeated orientation and faceDown subscriptions', async () => {
    const seam = grantingSeam();
    const web = new WebMotionPort(seam);

    const unsub1 = web.orientation(() => {});
    // Allow microtask for ensurePermission
    await new Promise((r) => setTimeout(r, 10));
    expect(seam.calls).toBe(1);

    const unsub2 = web.faceDown(() => {});
    await new Promise((r) => setTimeout(r, 10));
    expect(seam.calls).toBe(1); // still 1

    const unsub3 = web.orientation(() => {});
    await new Promise((r) => setTimeout(r, 10));
    expect(seam.calls).toBe(1); // still 1

    unsub1();
    unsub2();
    unsub3();
  });

  it('stepsToday never asks the permission seam', async () => {
    const seam = grantingSeam();
    const web = new WebMotionPort(seam);
    await web.stepsToday();
    expect(seam.calls).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// isFaceDown threshold
// ---------------------------------------------------------------------------
describe('isFaceDown', () => {
  it('returns true at the threshold', () => {
    expect(isFaceDown({ alpha: 0, beta: FACE_DOWN_BETA_MIN, gamma: 0, absolute: true })).toBe(true);
    expect(isFaceDown({ alpha: 0, beta: -FACE_DOWN_BETA_MIN, gamma: 0, absolute: true })).toBe(true);
  });
  it('returns false below the threshold', () => {
    expect(isFaceDown({ alpha: 0, beta: 90, gamma: 0, absolute: true })).toBe(false);
  });
  it('returns false when beta is null', () => {
    expect(isFaceDown({ alpha: 0, beta: null, gamma: 0, absolute: true })).toBe(false);
  });
});
