import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { spineFor } from '../src/core/trip-spine';
import { updateSpine } from '../src/ui/trip-spine';
import type { Trip } from '../src/core/types';

const t = { startDate: '2027-05-14', endDate: '2027-05-16', destinations: [] as string[] };
describe('trip spine', () => {
  it('during, before, after', () => {
    expect(spineFor(t, '2027-05-15T10:00:00Z')).toEqual({ fraction: 1.5 / 3, label: 'Day 2 of 3' });
    expect(spineFor(t, '2027-05-10T10:00:00Z').label).toBe('Starts in 4 days');
    expect(spineFor(t, '2027-05-13T10:00:00Z').label).toBe('Starts tomorrow');
    expect(spineFor(t, '2027-06-01T10:00:00Z')).toEqual({ fraction: 1, label: 'Trip finished' });
  });
  it('junk dates do not throw', () => {
    expect(() => spineFor({ startDate: 'x', endDate: 'y', destinations: [] }, 'z')).not.toThrow();
  });
});

// A minimal trip shape, enough for spineFor to compute a fraction.
const sampleTrip: Trip = {
  id: 'trip-1',
  title: 'Test trip',
  startDate: '2027-01-01',
  endDate: '2027-01-10',
  destinations: [],
  createdBy: 'x',
  createdAtISO: '2027-01-01T00:00:00Z',
};

describe('updateSpine', () => {
  let savedDocument: typeof globalThis.document | undefined;

  beforeEach(() => {
    savedDocument = globalThis.document;
  });

  afterEach(() => {
    if (savedDocument !== undefined) {
      (globalThis as unknown as Record<string, unknown>).document = savedDocument;
    } else {
      delete (globalThis as unknown as Record<string, unknown>).document;
    }
  });

  it('returns without throwing when document exists but has no body (the navigation-homes fake document shape)', () => {
    // Install a fake document with no body property, matching the
    // shape tests/navigation-homes.test.ts installs: createElement,
    // querySelector, etc., but no body.
    const elements: Record<string, unknown>[] = [];
    (globalThis as unknown as Record<string, unknown>).document = {
      createElement: (tag: string) => {
        const el = {
          tagName: tag.toUpperCase(),
          className: '',
          style: {} as Record<string, string>,
          children: [] as unknown[],
          setAttribute: () => {},
          appendChild: (child: unknown) => { (el.children as unknown[]).push(child); return child; },
          remove: () => {},
          isConnected: false,
          firstElementChild: null as unknown,
          title: '',
        };
        el.firstElementChild = el;
        elements.push(el);
        return el;
      },
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      activeElement: null,
      addEventListener: () => {},
      // Deliberately no `body` property.
    };

    // With a trip: must not throw, must not create the spine element
    // on a body-less document.
    expect(() => updateSpine(sampleTrip)).not.toThrow();

    // With null (the remove path): must not throw either.
    expect(() => updateSpine(null)).not.toThrow();
  });

  it('returns without throwing when document.body is explicitly null', () => {
    (globalThis as unknown as Record<string, unknown>).document = {
      body: null,
      createElement: () => ({
        tagName: 'DIV',
        className: '',
        style: {},
        children: [],
        setAttribute: () => {},
        appendChild: () => {},
        remove: () => {},
        isConnected: false,
        firstElementChild: null,
        title: '',
      }),
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      activeElement: null,
      addEventListener: () => {},
    };

    expect(() => updateSpine(sampleTrip)).not.toThrow();
    expect(() => updateSpine(null)).not.toThrow();
  });

  it('returns without throwing when document.body exists but elements lack firstElementChild and style (the dedupe-wiring fake document shape)', () => {
    // Install a fake document whose body exists but whose elements
    // have no firstElementChild and no style, matching the shape
    // tests/dedupe-wiring.test.ts installs.
    const fakeBody = {
      tagName: 'BODY',
      appendChild: () => {},
      removeChild: () => {},
    };
    (globalThis as unknown as Record<string, unknown>).document = {
      body: fakeBody,
      createElement: (tag: string) => ({
        tagName: tag.toUpperCase(),
        className: '',
        setAttribute: () => {},
        appendChild: () => {},
        remove: () => {},
        isConnected: false,
        title: '',
        // Deliberately no firstElementChild, no style.
      }),
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      activeElement: null,
      addEventListener: () => {},
    };

    // With a trip: must not throw despite firstElementChild being undefined.
    expect(() => updateSpine(sampleTrip)).not.toThrow();

    // With null (the remove path): must not throw either.
    expect(() => updateSpine(null)).not.toThrow();
  });
});
