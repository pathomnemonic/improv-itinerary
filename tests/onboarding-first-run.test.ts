// Test: Skip does not remove the sample's later entry point (Defect 15)
import { beforeEach, describe, expect, it } from 'vitest';
import {
  shouldShowOnboarding,
  shouldOfferSample,
  markOnboardingSeen,
  markSampleDeclined,
  isSampleDeclined,
  ONBOARDING_KEY,
  SAMPLE_DECLINED_KEY,
} from '../src/ui/onboarding';

describe('Defect 15: first run audit', () => {
  let storage: Record<string, string>;
  const mockStorage = {
    getItem: (key: string) => storage[key] ?? null,
    setItem: (key: string, value: string) => { storage[key] = value; },
  };

  beforeEach(() => {
    storage = {};
  });

  it('skip the tour does not decline the sample', () => {
    // Fresh install: both should show
    expect(shouldShowOnboarding(mockStorage)).toBe(true);
    expect(shouldOfferSample(mockStorage)).toBe(true);

    // Skip the tour: marks onboarding seen
    markOnboardingSeen(mockStorage);

    // Onboarding is now seen
    expect(shouldShowOnboarding(mockStorage)).toBe(false);
    // But the sample is still offered
    expect(shouldOfferSample(mockStorage)).toBe(true);
    expect(isSampleDeclined(mockStorage)).toBe(false);
  });

  it('Start planning declines the sample', () => {
    expect(shouldOfferSample(mockStorage)).toBe(true);

    markSampleDeclined(mockStorage);
    markOnboardingSeen(mockStorage);

    expect(shouldOfferSample(mockStorage)).toBe(false);
    expect(isSampleDeclined(mockStorage)).toBe(true);
  });

  it('sample declined flag is independent of onboarding seen flag', () => {
    // Decline sample without marking onboarding seen
    markSampleDeclined(mockStorage);
    expect(shouldOfferSample(mockStorage)).toBe(false);
    expect(shouldShowOnboarding(mockStorage)).toBe(true);

    // Mark onboarding seen
    markOnboardingSeen(mockStorage);
    expect(shouldShowOnboarding(mockStorage)).toBe(false);
    // Sample still declined
    expect(shouldOfferSample(mockStorage)).toBe(false);
  });

  it('the two keys are stored independently', () => {
    markOnboardingSeen(mockStorage);
    expect(storage[ONBOARDING_KEY]).toBeDefined();
    expect(storage[SAMPLE_DECLINED_KEY]).toBeUndefined();

    markSampleDeclined(mockStorage);
    expect(storage[SAMPLE_DECLINED_KEY]).toBe('1');
  });
});
