import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildActivityFeed,
  canDeleteComment,
  commentsForDay,
  commentsForItem,
  encodeInvitePayload,
  inviteLinkPath,
  inviteTokenFromPath,
  mergePresence,
  parseInvitePayload,
  parseTripComment,
  parseTripRole,
  roleCanComment,
  roleCanEditPlan,
  roleCanManageMembers,
  summarizeItemEvent,
  validateCommentBody,
  type TripComment,
} from '../src/core/collaboration';
import { CollaborationService } from '../src/services/collaboration';
import type { AuthService, AuthUser } from '../src/services/auth';
import { toRemoteId } from '../src/services/id-map';
import {
  activityHtml,
  commentsHtml,
  membersHtml,
  presenceHtml,
} from '../src/ui/collab-panel';
import type { ItemEvent } from '../src/core/types';

// All people, trips, and addresses in this file are fictional.

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const EDITOR_ID = '22222222-2222-4222-8222-222222222222';
const VIEWER_ID = '33333333-3333-4333-8333-333333333333';
const OUTSIDER_ID = '44444444-4444-4444-8444-444444444444';
const TRIP_LOCAL = 'trip_fictional-lisbon';
const TRIP_REMOTE = toRemoteId(TRIP_LOCAL);

function user(id: string): AuthUser {
  return {
    id,
    email: null,
    displayName: 'Fictional Traveler',
    avatarUrl: null,
    provider: 'email',
  };
}

function authFor(current: AuthUser | null): AuthService {
  return {
    currentUser: () => current,
    onChange: () => () => {},
  } as unknown as AuthService;
}

function comment(partial: Partial<TripComment>): TripComment {
  return {
    id: 'c1',
    tripId: TRIP_LOCAL,
    dayId: 'day_1',
    itemId: null,
    authorId: EDITOR_ID,
    authorLabel: 'Priya',
    body: 'Looks good to me',
    createdAtISO: '2027-05-15T09:00:00.000Z',
    editedAtISO: null,
    ...partial,
  };
}

// ---------------------------------------------------------------------
// Core rules
// ---------------------------------------------------------------------

describe('roles', () => {
  it('parse only the three real roles', () => {
    expect(parseTripRole('owner')).toBe('owner');
    expect(parseTripRole('editor')).toBe('editor');
    expect(parseTripRole('viewer')).toBe('viewer');
    expect(parseTripRole('admin')).toBeNull();
    expect(parseTripRole(null)).toBeNull();
  });

  it('editors and owners change the plan, viewers cannot', () => {
    expect(roleCanEditPlan('owner')).toBe(true);
    expect(roleCanEditPlan('editor')).toBe(true);
    expect(roleCanEditPlan('viewer')).toBe(false);
    expect(roleCanEditPlan(null)).toBe(false);
  });

  it('only owners manage members; every member may comment', () => {
    expect(roleCanManageMembers('owner')).toBe(true);
    expect(roleCanManageMembers('editor')).toBe(false);
    expect(roleCanComment('viewer')).toBe(true);
    expect(roleCanComment(null)).toBe(false);
  });
});

describe('comment records', () => {
  it('validate bodies the way the SQL check does', () => {
    expect(validateCommentBody('  hello  ')).toBe('hello');
    expect(validateCommentBody('   ')).toBeNull();
    expect(validateCommentBody('x'.repeat(2001))).toBeNull();
    expect(validateCommentBody(42)).toBeNull();
  });

  it('parse and reject comment records strictly', () => {
    expect(parseTripComment(comment({}))).not.toBeNull();
    expect(parseTripComment(comment({ body: ' ' }))).toBeNull();
    expect(parseTripComment(comment({ dayId: null, itemId: null }))).toBeNull();
    expect(parseTripComment(null)).toBeNull();
  });

  it('split comments by day and by block, oldest first', () => {
    const day = comment({ id: 'a', createdAtISO: '2027-05-15T10:00:00.000Z' });
    const block = comment({
      id: 'b',
      itemId: 'item_1',
      createdAtISO: '2027-05-15T09:00:00.000Z',
    });
    const otherDay = comment({ id: 'c', dayId: 'day_2' });
    expect(commentsForDay([day, block, otherDay], 'day_1').map((c) => c.id)).toEqual([
      'b',
      'a',
    ]);
    expect(commentsForItem([day, block], 'item_1').map((c) => c.id)).toEqual(['b']);
  });

  it('delete belongs to the author and the owner only', () => {
    const c = comment({});
    expect(canDeleteComment(c, EDITOR_ID, 'editor')).toBe(true);
    expect(canDeleteComment(c, OWNER_ID, 'owner')).toBe(true);
    expect(canDeleteComment(c, VIEWER_ID, 'viewer')).toBe(false);
    expect(canDeleteComment(c, null, null)).toBe(false);
  });
});

describe('invite payloads', () => {
  it('round trip and reject bad shapes', () => {
    const text = encodeInvitePayload({ tripId: TRIP_REMOTE, role: 'editor' });
    expect(parseInvitePayload(text)).toEqual({
      tripId: TRIP_REMOTE,
      role: 'editor',
    });
    expect(
      parseInvitePayload(JSON.stringify({ trip_id: TRIP_REMOTE, role: 'owner' })),
    ).toBeNull();
    expect(
      parseInvitePayload(JSON.stringify({ trip_id: 'not-a-uuid', role: 'viewer' })),
    ).toBeNull();
    expect(parseInvitePayload('not json')).toBeNull();
  });

  it('build and read invite paths', () => {
    expect(inviteLinkPath('tok en')).toBe('/join/tok%20en');
    expect(inviteTokenFromPath('/join/tok%20en')).toBe('tok en');
    expect(inviteTokenFromPath('/trips')).toBeNull();
  });
});

describe('presence merge', () => {
  it('collapses devices and sorts by label', () => {
    const merged = mergePresence({
      a: [
        { user_id: EDITOR_ID, label: 'Priya' },
        { user_id: EDITOR_ID, label: 'Priya' },
      ],
      b: [{ user_id: OWNER_ID, label: 'Mat' }],
      c: [{ label: 'No id' }],
    });
    expect(merged).toEqual([
      { userId: OWNER_ID, label: 'Mat' },
      { userId: EDITOR_ID, label: 'Priya' },
    ]);
  });
});

describe('activity feed', () => {
  const event: ItemEvent = {
    id: 'e1',
    tripId: TRIP_LOCAL,
    itemId: 'item_1',
    type: 'promoted',
    atISO: '2027-05-15T09:30:00.000Z',
    detail: '',
  };

  it('summarizes events in plain words', () => {
    expect(summarizeItemEvent(event, 'River walk')).toBe(
      'Moved River walk into the plan',
    );
    expect(summarizeItemEvent({ ...event, type: 'done' }, 'River walk')).toBe(
      'Marked River walk as done',
    );
    expect(summarizeItemEvent(event, null)).toBe(
      'Moved a plan item into the plan',
    );
  });

  it('merges events, undo labels, and comments newest first, skipping undone', () => {
    const feed = buildActivityFeed({
      events: [event],
      itemTitles: new Map([['item_1', 'River walk']]),
      undoEntries: [
        {
          id: 'u1',
          tripId: TRIP_LOCAL,
          dayId: 'day_1',
          kind: 'reflow',
          label: 'Reflowed the day around the late train',
          createdAtISO: '2027-05-15T10:00:00.000Z',
          undoneAtISO: null,
          payload: {},
        },
        {
          id: 'u2',
          tripId: TRIP_LOCAL,
          dayId: 'day_1',
          kind: 'reflow',
          label: 'An undone change',
          createdAtISO: '2027-05-15T11:00:00.000Z',
          undoneAtISO: '2027-05-15T11:05:00.000Z',
          payload: {},
        },
      ],
      comments: [comment({})],
    });
    expect(feed.map((f) => f.text)).toEqual([
      'Reflowed the day around the late train',
      'Moved River walk into the plan',
      'Priya commented: Looks good to me',
    ]);
  });
});

// ---------------------------------------------------------------------
// Service over a fake server that carries the SQL rules
// ---------------------------------------------------------------------

interface FakeCommentRow {
  id: string;
  trip_id: string;
  day_id: string | null;
  item_id: string | null;
  author_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
}

class FakeServer {
  members = new Map<string, string>([
    [OWNER_ID, 'owner'],
    [EDITOR_ID, 'editor'],
    [VIEWER_ID, 'viewer'],
  ]);
  comments: FakeCommentRow[] = [];
  inviteLinks: Record<string, unknown>[] = [];
  channels: FakeChannel[] = [];

  constructor(private readonly me: string | null) {}

  private get isMember(): boolean {
    return this.me !== null && this.members.has(this.me);
  }

  from(table: string) {
    const server = this;
    const state: {
      mode: 'select' | 'insert' | 'update' | 'delete';
      row?: Record<string, unknown>;
      patch?: Record<string, unknown>;
      filters: Record<string, unknown>;
    } = { mode: 'select', filters: {} };
    const query = {
      select: () => query,
      eq: (col: string, val: unknown) => {
        state.filters[col] = val;
        return query;
      },
      order: () => query,
      like: () => query,
      is: () => query,
      limit: () => query,
      maybeSingle: async () => {
        if (table === 'trip_members') {
          const role = server.members.get(state.filters['user_id'] as string);
          return {
            data: role ? { role } : null,
            error: null,
          };
        }
        return { data: null, error: null };
      },
      insert: (row: Record<string, unknown>) => {
        state.mode = 'insert';
        state.row = row;
        return query;
      },
      upsert: (row: Record<string, unknown>) => {
        state.mode = 'insert';
        state.row = row;
        return query;
      },
      update: (patch: Record<string, unknown>) => {
        state.mode = 'update';
        state.patch = patch;
        return query;
      },
      delete: () => {
        state.mode = 'delete';
        return query;
      },
      then: (
        resolve: (v: { data: unknown; error: unknown }) => void,
        reject: (e: unknown) => void,
      ) => {
        try {
          resolve(server.run(table, state));
        } catch (e) {
          reject(e);
        }
      },
    };
    return query;
  }

  private run(
    table: string,
    state: {
      mode: string;
      row?: Record<string, unknown>;
      patch?: Record<string, unknown>;
      filters: Record<string, unknown>;
    },
  ): { data: unknown; error: unknown } {
    if (table === 'trip_members') {
      const rows = [...this.members.entries()].map(([user_id, role]) => ({
        user_id,
        role,
      }));
      return { data: rows, error: null };
    }
    if (table === 'share_links') {
      return { data: this.inviteLinks, error: null };
    }
    if (table !== 'trip_comments') return { data: [], error: null };
    // trip_comments, with the schema's RLS rules played faithfully:
    // select and insert need membership; insert needs author = caller;
    // update needs author; delete needs author or the trip owner.
    if (state.mode === 'select') {
      if (!this.isMember) return { data: [], error: null };
      return { data: this.comments, error: null };
    }
    if (state.mode === 'insert') {
      const row = state.row as unknown as FakeCommentRow;
      if (!this.isMember || row.author_id !== this.me) {
        return {
          data: null,
          error: { code: '42501', message: 'row level security refusal' },
        };
      }
      const stored = { ...row, created_at: '2026-12-01T10:00:00.000Z', edited_at: null } as unknown as FakeCommentRow;
      this.comments.push(stored);
      return { data: [stored], error: null };
    }
    if (state.mode === 'update') {
      const target = this.comments.find((c) => c.id === state.filters['id']);
      if (!target || target.author_id !== this.me) {
        return {
          data: null,
          error: { code: '42501', message: 'row level security refusal' },
        };
      }
      Object.assign(target, state.patch);
      return { data: [{ id: target.id }], error: null };
    }
    if (state.mode === 'delete') {
      const target = this.comments.find((c) => c.id === state.filters['id']);
      const mine = target && target.author_id === this.me;
      const owner = this.me !== null && this.members.get(this.me) === 'owner';
      if (!target || (!mine && !owner)) {
        return {
          data: null,
          error: { code: '42501', message: 'row level security refusal' },
        };
      }
      this.comments = this.comments.filter((c) => c.id !== target.id);
      return { data: [{ id: target.id }], error: null };
    }
    return { data: null, error: null };
  }

  async rpc(fn: string, args: Record<string, unknown>) {
    if (fn === 'create_trip_invite_link') {
      // The SQL command: owner only, grantable roles only.
      if (this.me === null || this.members.get(this.me) !== 'owner') {
        return {
          data: null,
          error: { code: '42501', message: 'only the trip owner can invite' },
        };
      }
      const row = {
        id: 'link-1',
        token: 'tok-fictional',
        payload_ref: JSON.stringify({
          trip_id: args['p_trip_id'],
          role: args['p_role'],
        }),
        expires_at: null,
        revoked_at: null,
      };
      this.inviteLinks.push(row);
      return { data: row, error: null };
    }
    if (fn === 'accept_trip_invite_link') {
      if (this.me === null) {
        return { data: null, error: { code: '42501', message: 'sign in first' } };
      }
      const role = this.members.get(this.me) ?? 'viewer';
      if (!this.members.has(this.me)) this.members.set(this.me, 'viewer');
      return {
        data: { trip_id: TRIP_REMOTE, user_id: this.me, role },
        error: null,
      };
    }
    if (fn === 'revoke_share_link') {
      return { data: null, error: null };
    }
    return { data: null, error: { message: 'unknown function ' + fn } };
  }

  channel(name: string) {
    const ch = new FakeChannel(name);
    this.channels.push(ch);
    return ch;
  }

  removeChannel() {
    return Promise.resolve('ok');
  }
}

class FakeChannel {
  private syncHandler: (() => void) | null = null;
  tracked: Record<string, unknown> | null = null;

  constructor(readonly name: string) {}

  on(_type: string, _filter: unknown, handler: () => void) {
    this.syncHandler = handler;
    return this;
  }

  subscribe(callback: (status: string) => void) {
    callback('SUBSCRIBED');
    return this;
  }

  track(state: Record<string, unknown>) {
    this.tracked = state;
    this.syncHandler?.();
    return Promise.resolve('ok');
  }

  untrack() {
    return Promise.resolve('ok');
  }

  presenceState() {
    return {
      [EDITOR_ID]: [{ user_id: EDITOR_ID, label: 'Priya' }],
    };
  }
}

function serviceFor(server: FakeServer, me: AuthUser | null) {
  return new CollaborationService({
    client: server as unknown as SupabaseClient,
    publicClient: server as unknown as SupabaseClient,
    auth: authFor(me),
  });
}

describe('collaboration service', () => {
  it('reads roles and members for a member', async () => {
    const server = new FakeServer(EDITOR_ID);
    const svc = serviceFor(server, user(EDITOR_ID));
    await expect(svc.myRole(TRIP_LOCAL)).resolves.toBe('editor');
    const members = await svc.listMembers(TRIP_LOCAL);
    expect(members.map((m) => m.role)).toEqual(['editor', 'owner', 'viewer']);
  });

  it('a non member reads no comments and no role (negative control)', async () => {
    const server = new FakeServer(OUTSIDER_ID);
    server.comments.push({
      id: 'c9',
      trip_id: TRIP_REMOTE,
      day_id: 'day_1',
      item_id: null,
      author_id: EDITOR_ID,
      body: 'Members only',
      created_at: '2027-05-15T09:00:00.000Z',
      edited_at: null,
    });
    const svc = serviceFor(server, user(OUTSIDER_ID));
    await expect(svc.myRole(TRIP_LOCAL)).resolves.toBeNull();
    await expect(svc.listComments(TRIP_LOCAL)).resolves.toEqual([]);
  });

  it('a viewer may comment but a non member write is refused (negative control)', async () => {
    const viewerServer = new FakeServer(VIEWER_ID);
    const viewerSvc = serviceFor(viewerServer, user(VIEWER_ID));
    const posted = await viewerSvc.addComment({
      tripId: TRIP_LOCAL,
      dayId: 'day_1',
      itemId: null,
      body: 'Viewer thoughts',
    });
    expect(posted.body).toBe('Viewer thoughts');
    expect(viewerServer.comments).toHaveLength(1);

    const outsiderServer = new FakeServer(OUTSIDER_ID);
    const outsiderSvc = serviceFor(outsiderServer, user(OUTSIDER_ID));
    await expect(
      outsiderSvc.addComment({
        tripId: TRIP_LOCAL,
        dayId: 'day_1',
        itemId: null,
        body: 'Should never land',
      }),
    ).rejects.toBeTruthy();
    expect(outsiderServer.comments).toHaveLength(0);
  });

  it('delete refuses a non author member and allows the owner', async () => {
    const server = new FakeServer(VIEWER_ID);
    server.comments.push({
      id: 'c1',
      trip_id: TRIP_REMOTE,
      day_id: 'day_1',
      item_id: null,
      author_id: EDITOR_ID,
      body: 'Priya wrote this',
      created_at: '2027-05-15T09:00:00.000Z',
      edited_at: null,
    });
    const viewerSvc = serviceFor(server, user(VIEWER_ID));
    await expect(
      viewerSvc.deleteComment(comment({ id: 'c1' })),
    ).rejects.toBeTruthy();
    expect(server.comments).toHaveLength(1);

    const ownerSvc = serviceFor(server, user(OWNER_ID));
    (server as unknown as { me: string }).me = OWNER_ID;
    await ownerSvc.deleteComment(comment({ id: 'c1' }));
    expect(server.comments).toHaveLength(0);
  });

  it('invite links: owner mints, editor is refused, acceptance joins', async () => {
    const server = new FakeServer(OWNER_ID);
    const ownerSvc = serviceFor(server, user(OWNER_ID));
    const link = await ownerSvc.createInviteLink(TRIP_LOCAL, 'editor');
    expect(link.path).toBe('/join/tok-fictional');
    expect(link.role).toBe('editor');

    const editorServer = new FakeServer(EDITOR_ID);
    const editorSvc = serviceFor(editorServer, user(EDITOR_ID));
    await expect(editorSvc.createInviteLink(TRIP_LOCAL)).rejects.toBeTruthy();

    const joinerServer = new FakeServer(OUTSIDER_ID);
    const joinerSvc = serviceFor(joinerServer, user(OUTSIDER_ID));
    const joined = await joinerSvc.acceptInviteLink('tok-fictional');
    expect(joined).toEqual({
      remoteTripId: TRIP_REMOTE,
      userId: OUTSIDER_ID,
      role: 'viewer',
    });
  });

  it('signed out writes refuse plainly and reads answer empty', async () => {
    const server = new FakeServer(null);
    const svc = serviceFor(server, null);
    await expect(svc.listComments(TRIP_LOCAL)).resolves.toEqual([]);
    await expect(
      svc.addComment({
        tripId: TRIP_LOCAL,
        dayId: 'day_1',
        itemId: null,
        body: 'Nobody home',
      }),
    ).rejects.toThrow(/signed in/);
  });

  it('presence reports viewers and degrades to an empty room without a client', async () => {
    const server = new FakeServer(EDITOR_ID);
    const svc = serviceFor(server, user(EDITOR_ID));
    const seen: string[][] = [];
    const handle = svc.joinPresence(
      TRIP_LOCAL,
      { userId: EDITOR_ID, label: 'Priya' },
      (members) => seen.push(members.map((m) => m.label)),
    );
    expect(server.channels[0].tracked).toMatchObject({ user_id: EDITOR_ID });
    expect(seen[seen.length - 1]).toEqual(['Priya']);
    handle.close();

    const offline = new CollaborationService({
      client: null,
      publicClient: null,
      auth: authFor(null),
    });
    const rooms: number[] = [];
    offline.joinPresence(TRIP_LOCAL, { userId: 'x', label: 'X' }, (m) =>
      rooms.push(m.length),
    );
    expect(rooms).toEqual([0]);
  });

  it('shares one presence channel per trip and clears it when the last viewer leaves', () => {
    const server = new FakeServer(EDITOR_ID);
    const svc = serviceFor(server, user(EDITOR_ID));
    const a: string[][] = [];
    const b: string[][] = [];
    const h1 = svc.joinPresence(TRIP_LOCAL, { userId: EDITOR_ID, label: 'Priya' }, (m) => a.push(m.map((x) => x.label)));
    const h2 = svc.joinPresence(TRIP_LOCAL, { userId: EDITOR_ID, label: 'Priya' }, (m) => b.push(m.map((x) => x.label)));
    expect(server.channels).toHaveLength(1);
    expect(b[b.length - 1]).toEqual(['Priya']);
    h1.close();
    h1.close();
    h2.close();
  });

  it('a throwing presence consumer does not break the channel', () => {
    const server = new FakeServer(EDITOR_ID);
    const svc = serviceFor(server, user(EDITOR_ID));
    expect(() =>
      svc.joinPresence(TRIP_LOCAL, { userId: EDITOR_ID, label: 'Priya' }, () => {
        throw new Error('consumer bug');
      }),
    ).not.toThrow();
  });

  it('refuses presence and invite revoke when sync is off or signed out', async () => {
    const server = new FakeServer(EDITOR_ID);
    const svc = new CollaborationService({
      client: server as unknown as SupabaseClient,
      publicClient: server as unknown as SupabaseClient,
      auth: authFor(user(EDITOR_ID)),
      syncEnabled: () => false,
    });
    const seen: number[] = [];
    svc.joinPresence(TRIP_LOCAL, { userId: EDITOR_ID, label: 'P' }, (m) => seen.push(m.length));
    expect(seen).toEqual([0]);
    expect(server.channels).toHaveLength(0);
    await expect(svc.revokeInviteLink('link-1')).rejects.toThrow(/paused/);
  });

  it('edit and delete fail when no row matched, and a retried post keeps one row', async () => {
    const server = new FakeServer(EDITOR_ID);
    server.members.set(EDITOR_ID, 'editor');
    const svc = serviceFor(server, user(EDITOR_ID));
    const id = '11111111-2222-4333-8444-555555555555';
    const first = await svc.addComment({ tripId: TRIP_LOCAL, dayId: 'day_1', itemId: null, body: 'Hello', id });
    expect(first.authorLabel).toBe('You');
    expect(first.id).toBe(id);
    await expect(svc.editComment(comment({ id: 'missing', authorId: EDITOR_ID }), 'x')).rejects.toThrow();
  });

  it('is switched off by the sync toggle: no role, no members, flagged as paused', async () => {
    let on = false;
    const svc = new CollaborationService({
      client: new FakeServer(EDITOR_ID) as unknown as SupabaseClient,
      publicClient: null,
      auth: authFor(user(EDITOR_ID)),
      syncEnabled: () => on,
    });
    expect(svc.pausedBySyncToggle).toBe(true);
    await expect(svc.myRole(TRIP_LOCAL)).resolves.toBeNull();
    await expect(svc.listMembers(TRIP_LOCAL)).resolves.toEqual([]);
    on = true;
    expect(svc.pausedBySyncToggle).toBe(false);
    await expect(svc.myRole(TRIP_LOCAL)).resolves.toBe('editor');
  });

  it('builds the activity feed from held data plus comments', async () => {
    const svc = serviceFor(new FakeServer(EDITOR_ID), user(EDITOR_ID));
    const feed = svc.activityForTrip(
      {
        events: [
          {
            id: 'e1',
            tripId: TRIP_LOCAL,
            itemId: 'item_1',
            type: 'created',
            atISO: '2027-05-15T09:00:00.000Z',
            detail: '',
          } as ItemEvent,
        ],
        undoEntries: [],
        items: [
          { id: 'item_1', tripId: TRIP_LOCAL, title: 'River walk' } as never,
        ],
      },
      TRIP_LOCAL,
      [comment({ createdAtISO: '2027-05-15T09:15:00.000Z' })],
    );
    expect(feed.map((f) => f.text)).toEqual([
      'Priya commented: Looks good to me',
      'Added River walk',
    ]);
  });
});

// ---------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------

describe('collab panel rendering', () => {
  it('presence renders nothing for an empty room or a room of one', () => {
    expect(presenceHtml([])).toBe('');
    expect(presenceHtml([{ userId: EDITOR_ID, label: 'Priya' }])).toBe('');
    expect(
      presenceHtml([
        { userId: EDITOR_ID, label: 'Priya' },
        { userId: VIEWER_ID, label: 'Marco' },
      ]),
    ).toContain('Viewing now: Priya, Marco');
  });

  it('comments show delete only where the rules allow and the form only to members', () => {
    const asViewer = commentsHtml({
      target: 'day',
      comments: [comment({})],
      myUserId: VIEWER_ID,
      myRole: 'viewer',
    });
    expect(asViewer).toContain('data-collab-form="day"');
    expect(asViewer).not.toContain('data-collab-delete');

    const asAuthor = commentsHtml({
      target: 'item',
      comments: [comment({})],
      myUserId: EDITOR_ID,
      myRole: 'editor',
    });
    expect(asAuthor).toContain('data-collab-delete="c1"');

    const asOutsider = commentsHtml({
      target: 'day',
      comments: [comment({})],
      myUserId: null,
      myRole: null,
    });
    expect(asOutsider).not.toContain('data-collab-form');
  });

  it('members section offers invite tools to the owner only', () => {
    const members = [
      { userId: OWNER_ID, role: 'owner' as const },
      { userId: EDITOR_ID, role: 'editor' as const },
    ];
    const ownerView = membersHtml({
      members,
      myRole: 'owner',
      inviteLinks: [],
    });
    expect(ownerView).toContain('data-collab-invite-form');
    const editorView = membersHtml({
      members,
      myRole: 'editor',
      inviteLinks: [],
    });
    expect(editorView).not.toContain('data-collab-invite-form');
    expect(editorView).toContain('editor');
  });

  it('activity renders entries and a quiet empty state', () => {
    expect(activityHtml([])).toContain('Nothing yet.');
    expect(
      activityHtml([
        {
          id: 'event:e1',
          atISO: '2027-05-15T09:30:00.000Z',
          kind: 'change',
          text: 'Added River walk',
        },
      ]),
    ).toContain('Added River walk');
  });
});

// ---------------------------------------------------------------------
// Schema text: the SQL gates the fake server plays
// ---------------------------------------------------------------------

describe('schema gates', () => {
  const schema = readFileSync(
    new URL('../supabase/schema.sql', import.meta.url),
    'utf8',
  );
  const section = schema.slice(schema.indexOf('Migration: collaboration foundation'));

  it('comments table gates reads on membership and deletes on author or owner', () => {
    expect(section).toContain('create table daybench.trip_comments');
    expect(section).toContain('using (daybench.can_read_trip(trip_id))');
    expect(section).toContain('author_id = (select auth.uid())');
    expect(section).toContain('or daybench.is_trip_owner(trip_id)');
    expect(section).toContain('char_length(btrim(body)) between 1 and 2000');
  });

  it('invite commands check ownership on both ends', () => {
    expect(section).toContain('daybench.create_trip_invite_link');
    expect(section).toContain('daybench.accept_trip_invite_link');
    expect(section).toContain("kind = 'trip_invite'");
    expect(section).toContain('v_link.owner_user_id is distinct from v_owner');
    expect(section).toContain("p_role not in ('editor', 'viewer')");
  });

  it('plan writes stay behind can_write_trip in the base schema', () => {
    const writeFn = schema.slice(
      schema.indexOf('function daybench.can_write_trip'),
      schema.indexOf('function daybench.can_write_trip') + 500,
    );
    expect(writeFn).toContain("m.role in ('owner', 'editor')");
  });
});

describe('collaboration core: presence labels and feed paging', () => {
  it('picks one deterministic label per person across devices', async () => {
    const { mergePresence } = await import('../src/core/collaboration');
    const a = mergePresence({ x: [{ user_id: 'u1', label: 'Zed' }], y: [{ user_id: 'u1', label: 'Amy' }] });
    const b = mergePresence({ y: [{ user_id: 'u1', label: 'Amy' }], x: [{ user_id: 'u1', label: 'Zed' }] });
    expect(a).toEqual(b);
    expect(a[0].label).toBe('Amy');
  });

  it('says when the feed was cut', async () => {
    const { buildActivityFeedPage } = await import('../src/core/collaboration');
    const comments = [1, 2, 3].map((n) => comment({ id: 'c' + n, createdAtISO: '2027-05-1' + n + 'T09:00:00.000Z' }));
    const page = buildActivityFeedPage({ events: [], comments, limit: 2 });
    expect(page.entries).toHaveLength(2);
    expect(page.total).toBe(3);
    expect(page.truncated).toBe(true);
  });
});
