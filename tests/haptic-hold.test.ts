// G10: the haptic hold. A word sent to a reachable watch is not
// also played on the phone.

import { describe, expect, it, vi, beforeEach } from 'vitest';

// Mock the watch bridge reachability and haptic sending
let mockReachable = false;
let sentToWatch: string[] = [];
vi.mock('../src/services/watch-bridge', () => ({
  isWatchReachable: async () => mockReachable,
  sendWatchHaptic: async (name: string) => { sentToWatch.push(name); },
}));

// Mock Capacitor
let impactCalls: string[] = [];
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
}));
vi.mock('@capacitor/haptics', () => ({
  Haptics: {
    impact: async (opts: { style: string }) => { impactCalls.push(opts.style); },
    selectionChanged: async () => {},
  },
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM', Heavy: 'HEAVY' },
}));

import { playHaptic } from '../src/services/haptics-capacitor';

beforeEach(() => {
  mockReachable = false;
  sentToWatch = [];
  impactCalls = [];
});

describe('G10: haptic hold', () => {
  it('plays on the phone when no watch is reachable', async () => {
    mockReachable = false;
    await playHaptic('done');
    expect(impactCalls.length).toBeGreaterThan(0);
    expect(sentToWatch).toEqual([]);
  });

  it('sends to the watch and suppresses phone when watch is reachable', async () => {
    mockReachable = true;
    await playHaptic('leaveNow');
    expect(sentToWatch).toEqual(['leaveNow']);
    expect(impactCalls).toEqual([]);
  });
});
