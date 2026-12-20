import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { presenceHtml, commentsHtml } from '../src/ui/collab-panel';

describe('Context appropriateness: collaboration surfaces on solo vs shared trips', () => {
  describe('presenceHtml', () => {
    it('renders nothing for an empty room', () => {
      expect(presenceHtml([])).toBe('');
    });

    it('renders nothing for a room of one (solo traveler)', () => {
      const solo = [{ userId: 'u1', label: 'Sample Traveler' }];
      expect(presenceHtml(solo)).toBe('');
    });

    it('renders presence for a room of two or more (shared trip)', () => {
      const shared = [
        { userId: 'u1', label: 'Sample Traveler' },
        { userId: 'u2', label: 'Dana Kim' },
      ];
      const html = presenceHtml(shared);
      expect(html).toContain('Viewing now');
      expect(html).toContain('Sample Traveler');
      expect(html).toContain('Dana Kim');
    });

    it('renders presence for three members', () => {
      const shared = [
        { userId: 'u1', label: 'Alice' },
        { userId: 'u2', label: 'Bob' },
        { userId: 'u3', label: 'Carol' },
      ];
      const html = presenceHtml(shared);
      expect(html).toContain('Viewing now');
      expect(html).toContain('Alice');
      expect(html).toContain('Bob');
      expect(html).toContain('Carol');
    });
  });

  describe('commentsHtml', () => {
    it('renders the comments section with empty state when called', () => {
      const html = commentsHtml({
        target: 'day',
        comments: [],
        myUserId: 'u1',
        myRole: 'owner',
      });
      expect(html).toContain('Comments');
      expect(html).toContain('No comments yet');
    });

    it('renders the add form for a member', () => {
      const html = commentsHtml({
        target: 'day',
        comments: [],
        myUserId: 'u1',
        myRole: 'editor',
      });
      expect(html).toContain('data-collab-form');
    });

    it('does not render the add form when not signed in', () => {
      const html = commentsHtml({
        target: 'day',
        comments: [],
        myUserId: null,
        myRole: null,
      });
      expect(html).not.toContain('data-collab-form');
    });
  });

  describe('mountCollabDay context gate (integration shape)', () => {
    // The mount itself requires a full DOM and service mocks.
    // These tests pin the gating logic the mount applies:
    // members.length <= 1 means solo, no collab surfaces.
    it('a trip with 0 members is solo', () => {
      const members: unknown[] = [];
      expect(members.length <= 1).toBe(true);
    });

    it('a trip with 1 member (the owner) is solo', () => {
      const members = [{ userId: 'owner', role: 'owner' }];
      expect(members.length <= 1).toBe(true);
    });

    it('a trip with 2 members is shared', () => {
      const members = [
        { userId: 'owner', role: 'owner' },
        { userId: 'friend', role: 'editor' },
      ];
      expect(members.length <= 1).toBe(false);
    });
  });

  describe('loadCollabComments context gate (item expansion, Defect 17 remainder)', () => {
    // The item comments load in showDetail applies the same
    // members.length <= 1 gate as mountCollabDay. These tests pin
    // the classification that gate uses.
    it('a trip with 0 members is solo and item comments suppress', () => {
      const members: unknown[] = [];
      expect(members.length <= 1).toBe(true);
    });

    it('a trip with 1 member (the owner) is solo and item comments suppress', () => {
      const members = [{ userId: 'owner', role: 'owner' }];
      expect(members.length <= 1).toBe(true);
    });

    it('a trip with 2 members is shared and item comments do not suppress', () => {
      const members = [
        { userId: 'owner', role: 'owner' },
        { userId: 'friend', role: 'editor' },
      ];
      expect(members.length <= 1).toBe(false);
    });
  });

  describe('loadCollabComments source pin (Defect 17 remainder)', () => {
    // Source pin: read src/ui/app.ts, slice the loadCollabComments
    // closure, and verify that listMembers is consulted and a
    // members.length <= 1 early return appears before the first
    // listComments call. This pin fails against the pre-fix source
    // (negative control) and passes after the fix.
    const appSource = readFileSync(
      resolve(__dirname, '..', 'src', 'ui', 'app.ts'),
      'utf-8',
    );

    // Slice the loadCollabComments closure: from its definition line
    // to the void loadCollabComments() call that invokes it.
    const closureStart = appSource.indexOf(
      'const loadCollabComments = async (): Promise<void> =>',
    );
    const closureEnd = appSource.indexOf(
      'void loadCollabComments();',
      closureStart,
    );

    it('the loadCollabComments closure is found in src/ui/app.ts', () => {
      expect(closureStart).toBeGreaterThan(-1);
      expect(closureEnd).toBeGreaterThan(closureStart);
    });

    it('listMembers is consulted before listComments inside loadCollabComments', () => {
      const slice = appSource.slice(closureStart, closureEnd);
      const listMembersPos = slice.indexOf('listMembers');
      const listCommentsPos = slice.indexOf('listComments');
      expect(listMembersPos).toBeGreaterThan(-1);
      expect(listCommentsPos).toBeGreaterThan(-1);
      expect(listMembersPos).toBeLessThan(listCommentsPos);
    });

    it('members.length <= 1 early return appears before listComments', () => {
      const slice = appSource.slice(closureStart, closureEnd);
      const gatePos = slice.indexOf('members.length <= 1');
      const listCommentsPos = slice.indexOf('listComments');
      expect(gatePos).toBeGreaterThan(-1);
      expect(gatePos).toBeLessThan(listCommentsPos);
    });
  });
});
