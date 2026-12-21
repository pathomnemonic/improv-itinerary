// The Live Activity and Android ongoing notification bridge
// (product layer, item 2): the app tells the native side when a
// leave window opens, updates, or closes, and the native side
// renders a countdown. Modeled on widget-bridge.ts and
// watch-bridge.ts.
//
// - On iOS the native half starts and updates a Live Activity
//   (ActivityKit) with a countdown timer to targetUtc. The
//   activity shows in the Dynamic Island and on the lock screen.
// - On Android the native half posts an ongoing notification
//   with a Chronometer counting down to targetUtc.
// - On the web the plugin is a stub that reports not running.
//
// The trigger: a Live Activity starts when a watch frame has
// targetKind 'leave' and its targetUtc is within 60 minutes of
// now. The payload is title (max 40 characters, already trimmed
// by the core), targetUtc, and targetKind. Nothing else crosses.
//
// One activity at a time. A new qualifying frame updates the
// running one. A frame that stops qualifying ends it. Sign out
// ends it too (section 8).
//
// Every call is best effort: a Live Activity failure must never
// break a render.

import { registerPlugin, WebPlugin } from '@capacitor/core';
import type { WatchFrame } from '../core/watch';

export interface LiveActivityState {
  title: string;
  targetUtc: string;
  targetKind: 'leave' | 'start' | 'end';
}

export interface LiveActivityResult {
  running: boolean;
  error?: string;
}

interface LiveActivityBridgePlugin {
  start(options: { title: string; targetUtc: string; targetKind: string }): Promise<{ running: boolean }>;
  update(options: { title: string; targetUtc: string; targetKind: string }): Promise<{ running: boolean }>;
  end(): Promise<void>;
}

class LiveActivityBridgeWeb extends WebPlugin implements LiveActivityBridgePlugin {
  start(): Promise<{ running: boolean }> {
    return Promise.resolve({ running: false });
  }
  update(): Promise<{ running: boolean }> {
    return Promise.resolve({ running: false });
  }
  end(): Promise<void> {
    return Promise.resolve();
  }
}

const LiveActivityBridge = registerPlugin<LiveActivityBridgePlugin>('LiveActivityBridge', {
  web: () => new LiveActivityBridgeWeb(),
});

/** The qualifying check: a frame qualifies for a Live Activity only
 *  when it has targetKind 'leave' and targetUtc is within 60 minutes. */
export function frameQualifies(frame: WatchFrame | null, nowMs: number): boolean {
  if (!frame) return false;
  if (frame.targetKind !== 'leave') return false;
  if (!frame.targetUtc) return false;
  const target = Date.parse(frame.targetUtc);
  if (!Number.isFinite(target)) return false;
  const diffMs = target - nowMs;
  return diffMs > 0 && diffMs <= 60 * 60 * 1000;
}

/** Extract the three fields that cross the seam, and nothing else. */
export function activityStateFromFrame(frame: WatchFrame): LiveActivityState | null {
  if (frame.targetKind !== 'leave') return null;
  if (!frame.targetUtc) return null;
  const title = frame.next?.title ?? frame.current?.title ?? '';
  if (!title) return null;
  return {
    title,
    targetUtc: frame.targetUtc,
    targetKind: frame.targetKind,
  };
}

// The seam tracks whether an activity is running so it can
// decide between start and update.
let activityRunning = false;

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Tell the native side about the current frame. Best effort. */
export async function syncLiveActivity(
  frame: WatchFrame | null,
  nowMs: number = Date.now(),
): Promise<LiveActivityResult> {
  const qualifies = frameQualifies(frame, nowMs);
  if (!qualifies) {
    if (activityRunning) {
      try {
        await LiveActivityBridge.end();
      } catch {
        // Best effort.
      }
      activityRunning = false;
    }
    return { running: false };
  }
  const state = frame ? activityStateFromFrame(frame) : null;
  if (!state) {
    if (activityRunning) {
      try {
        await LiveActivityBridge.end();
      } catch {
        // Best effort.
      }
      activityRunning = false;
    }
    return { running: false };
  }
  try {
    const payload = { title: state.title, targetUtc: state.targetUtc, targetKind: state.targetKind };
    if (activityRunning) {
      const result = await LiveActivityBridge.update(payload);
      activityRunning = result.running;
      return { running: result.running };
    } else {
      const result = await LiveActivityBridge.start(payload);
      activityRunning = result.running;
      return { running: result.running };
    }
  } catch (e) {
    return { running: activityRunning, error: describe(e) };
  }
}

/** End the activity unconditionally. Called on sign out and when
 *  the plan is cleared. Best effort, never throws. */
export async function endLiveActivity(): Promise<void> {
  if (!activityRunning) return;
  try {
    await LiveActivityBridge.end();
  } catch {
    // Best effort.
  }
  activityRunning = false;
}

/** Whether the seam believes an activity is running (for tests). */
export function isLiveActivityRunning(): boolean {
  return activityRunning;
}

/** Reset the running state (for tests only). */
export function _resetForTests(): void {
  activityRunning = false;
}
