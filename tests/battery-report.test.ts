// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
  computeBatteryReport,
  batteryReportExportText,
  renderBatteryReport,
  type RecordingStateRecord,
} from '../src/ui/battery-report';

const fixtureCounters = {
  fixesTaken: 1842,
  fixesDropped: 23,
  sleepWakeTransitions: 47,
  recordingMinutesByMode: { balanced: 480, power_save: 120, high_accuracy: 60 },
};

const fixtureUnder5: RecordingStateRecord = {
  tripId: 'trip-fictional-tokyo',
  counters: fixtureCounters,
  batteryAtStart: 95,
  batteryAtEnd: 92,
  recordedHours: 12,
};

const fixtureOver5: RecordingStateRecord = {
  tripId: 'trip-fictional-paris',
  counters: fixtureCounters,
  batteryAtStart: 90,
  batteryAtEnd: 78,
  recordedHours: 12,
};

const fixtureShort: RecordingStateRecord = {
  tripId: 'trip-fictional-rome',
  counters: fixtureCounters,
  batteryAtStart: 80,
  batteryAtEnd: 79,
  recordedHours: 1.5,
};

describe('G11: battery report computation', () => {
  it('shows inside the ceiling for a fixture under 5 points', () => {
    const result = computeBatteryReport(fixtureUnder5);
    expect(result.available).toBe(true);
    expect(result.counters).toBeDefined();
    expect(result.counters!.fixesTaken).toBe(1842);
    expect(result.counters!.fixesDropped).toBe(23);
    expect(result.counters!.sleepWakeTransitions).toBe(47);
    expect(result.counters!.recordingMinutesByMode.balanced).toBe(480);
    expect(result.pointsUsed).toBe(3);
    expect(result.pointsPer12Hours).toBe(3);
    expect(result.verdict).toContain('Inside the 5 point ceiling');
  });

  it('shows over the ceiling for a fixture over 5 points', () => {
    const result = computeBatteryReport(fixtureOver5);
    expect(result.available).toBe(true);
    expect(result.pointsUsed).toBe(12);
    expect(result.pointsPer12Hours).toBe(12);
    expect(result.verdict).toContain('Over the 5 point ceiling');
  });

  it('shows not enough time for under 2 recorded hours', () => {
    const result = computeBatteryReport(fixtureShort);
    expect(result.available).toBe(true);
    expect(result.pointsUsed).toBeNull();
    expect(result.pointsPer12Hours).toBeNull();
    expect(result.verdict).toContain('Not enough recorded time to judge');
  });

  it('shows not available line and no numbers when no record exists', () => {
    const result = computeBatteryReport(null);
    expect(result.available).toBe(false);
    expect(result.counters).toBeNull();
    expect(result.batteryAtStart).toBeNull();
    expect(result.batteryAtEnd).toBeNull();
    expect(result.pointsUsed).toBeNull();
    expect(result.pointsPer12Hours).toBeNull();
    expect(result.verdict).toContain('battery check appears after background recording');
  });

  it('counters and minutes are shown as counts', () => {
    const result = computeBatteryReport(fixtureUnder5);
    // The module exposes raw counts, not percentages or levels
    expect(result.counters!.fixesTaken).toBe(1842);
    expect(result.counters!.recordingMinutesByMode.balanced).toBe(480);
    // The verdict uses "points" (a count), not "percent"
    expect(result.verdict).toContain('battery points');
  });
});

describe('G11: battery report rendering', () => {
  it('renders counters and verdict for a valid record', () => {
    const container = document.createElement('div');
    renderBatteryReport(container, fixtureUnder5, 5, () => {});
    const text = container.textContent || '';
    expect(text).toContain('1842');
    expect(text).toContain('23');
    expect(text).toContain('47');
    expect(text).toContain('480');
    expect(text).toContain('Inside the 5 point ceiling');
    expect(text).toContain('Share battery report');
  });

  it('renders the not available line for no record', () => {
    const container = document.createElement('div');
    renderBatteryReport(container, null, 0, () => {});
    const text = container.textContent || '';
    expect(text).toContain('battery check appears after background recording');
    // No numbers shown
    expect(text).not.toContain('Fixes taken');
    expect(text).not.toContain('Share battery report');
  });
});

describe('G12: battery report export text', () => {
  it('contains counters, levels, hours, and verdict', () => {
    const report = computeBatteryReport(fixtureUnder5);
    const text = batteryReportExportText(report, 5);
    expect(text).toContain('Fixes taken: 1842');
    expect(text).toContain('Fixes dropped: 23');
    expect(text).toContain('Sleep and wake transitions: 47');
    expect(text).toContain('balanced: 480 minutes');
    expect(text).toContain('Battery level at start: 95');
    expect(text).toContain('Battery level at end: 92');
    expect(text).toContain('Recorded hours: 12');
    expect(text).toContain('Inside the 5 point ceiling');
    expect(text).toContain('Trip day count: 5');
  });

  it('contains no coordinate pair, no fix timestamp, and no place name', () => {
    const report = computeBatteryReport(fixtureUnder5);
    const text = batteryReportExportText(report, 5);
    // No coordinates (latitude, longitude patterns)
    expect(text).not.toMatch(/-?\d{1,3}\.\d{4,}/);
    // No ISO timestamp with T
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
    // No place names from the fixture (the fixture has fictional trip ids, not place names)
    expect(text).not.toContain('Tokyo');
    expect(text).not.toContain('Lisbon');
    expect(text).not.toContain('Paris');
  });
});
