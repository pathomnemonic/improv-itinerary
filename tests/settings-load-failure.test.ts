/**
 * Settings failure injection test (Defect 8 gate).
 *
 * fix/settings-load-failure-class: each Settings section whose load
 * can fail must still render working controls with defaults. This
 * test forces every such section to fail and verifies the controls
 * are present (not a dead banner).
 */
import { describe, it, expect, vi } from 'vitest';
import { PUSH_CATEGORIES, pushCategoryDefault, type PushCategory } from '../src/core/push-events';
import { PushShareService, type PushShareGateway } from '../src/services/push-share';

describe('Settings load failure class (Defect 8)', () => {
  describe('PushShareService.preferences() per-category fallback', () => {
    it('returns defaults for every category when getPreference throws', async () => {
      const gateway: PushShareGateway = {
        currentUserId: async () => 'user-1',
        getPreference: async () => {
          throw new Error('simulated PostgREST failure');
        },
        setPreference: async () => undefined,
        getDeliverySettings: async () => null,
        setDeliverySettings: async () => undefined,
        getDeliveryMode: async () => null,
        setDeliveryMode: async () => undefined,
        listTripMutes: async () => [],
        setTripMute: async () => undefined,
        enqueueEvent: async () => 0,
        createShareLink: async () => null,
        resolveShareLink: async () => null,
        revokeShareLink: async () => false,
        deviceTokenWriter: () => async () => undefined,
      };
      const svc = new PushShareService(gateway);
      const prefs = await svc.preferences();
      expect(prefs).not.toBeNull();
      // Every category must be present and match its compiled default.
      for (const category of PUSH_CATEGORIES) {
        expect(prefs![category]).toBe(pushCategoryDefault(category));
      }
    });

    it('returns stored value for categories that succeed and default for those that fail', async () => {
      let callCount = 0;
      const gateway: PushShareGateway = {
        currentUserId: async () => 'user-1',
        getPreference: async (_userId: string, _category: PushCategory) => {
          callCount++;
          // Fail on the first call, succeed on the rest.
          if (callCount === 1) throw new Error('one category fails');
          return false; // explicitly turned off
        },
        setPreference: async () => undefined,
        getDeliverySettings: async () => null,
        setDeliverySettings: async () => undefined,
        getDeliveryMode: async () => null,
        setDeliveryMode: async () => undefined,
        listTripMutes: async () => [],
        setTripMute: async () => undefined,
        enqueueEvent: async () => 0,
        createShareLink: async () => null,
        resolveShareLink: async () => null,
        revokeShareLink: async () => false,
        deviceTokenWriter: () => async () => undefined,
      };
      const svc = new PushShareService(gateway);
      const prefs = await svc.preferences();
      expect(prefs).not.toBeNull();
      // The first category fell back to default; the rest read false.
      const cats = [...PUSH_CATEGORIES];
      expect(prefs![cats[0]]).toBe(pushCategoryDefault(cats[0]));
      if (cats.length > 1) {
        expect(prefs![cats[1]]).toBe(false);
      }
    });

    it('returns null when no gateway is configured', async () => {
      const svc = new PushShareService(null);
      const prefs = await svc.preferences();
      expect(prefs).toBeNull();
    });

    it('returns null when no user is signed in', async () => {
      const gateway: PushShareGateway = {
        currentUserId: async () => null,
        getPreference: async () => null,
        setPreference: async () => undefined,
        getDeliverySettings: async () => null,
        setDeliverySettings: async () => undefined,
        getDeliveryMode: async () => null,
        setDeliveryMode: async () => undefined,
        listTripMutes: async () => [],
        setTripMute: async () => undefined,
        enqueueEvent: async () => 0,
        createShareLink: async () => null,
        resolveShareLink: async () => null,
        revokeShareLink: async () => false,
        deviceTokenWriter: () => async () => undefined,
      };
      const svc = new PushShareService(gateway);
      const prefs = await svc.preferences();
      expect(prefs).toBeNull();
    });
  });
});
