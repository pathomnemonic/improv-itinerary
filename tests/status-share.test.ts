import { describe, expect, it } from 'vitest';
import { buildStatusMessage } from '../src/core/status-share';

describe('buildStatusMessage', () => {
  it('says where and when', () => {
    expect(buildStatusMessage({ title: 'Jeronimos Monastery', startMin: 660, started: false })).toBe(
      'On my way to Jeronimos Monastery. Arriving around 11:00 AM.',
    );
  });
  it('drops the time when untimed, and flips once started', () => {
    expect(buildStatusMessage({ title: 'Dinner', startMin: null, started: false })).toBe('On my way to Dinner.');
    expect(buildStatusMessage({ title: 'Dinner', startMin: 1080, started: true })).toBe('At Dinner.');
  });
  it('says nothing without a title', () => {
    expect(buildStatusMessage({ title: '  ', startMin: 600, started: false })).toBeNull();
  });
});
