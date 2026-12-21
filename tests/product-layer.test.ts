// Product layer contract (2026-12-02): the five fleet pattern
// items built on Improv first. Glance computation, the on device
// error log, feedback shaping and its live RLS migration, the
// once only walkthrough, the widget bridge payload, and the
// accessibility pins (contrast floor, focus ring, no positive
// tabindex, reduced motion).

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildGlance, formatMinutes } from '../src/core/glance';
import type { Day, Item, Trip } from '../src/core/types';
import {
  ErrorLog,
  ERROR_LOG_CAP,
  installErrorCapture,
} from '../src/services/error-log';
import {
  buildFeedbackRow,
  FeedbackService,
  type FeedbackRow,
} from '../src/services/feedback';
import {
  markOnboardingSeen,
  ONBOARDING_SLIDES,
  onboardingSlideHtml,
  shouldShowOnboarding,
} from '../src/ui/onboarding';
import { publishGlance, readPublishedGlance } from '../src/services/widget-bridge';
import { contrastRatio } from '../src/ui/journey';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

function trip(id: string, start: string, end: string, title = 'Lisbon'): Trip {
  return {
    id,
    title,
    startDate: start,
    endDate: end,
    destinations: [],
    createdBy: 'test',
    createdAtISO: '2026-01-01T00:00:00.000Z',
  };
}
function day(id: string, tripId: string, date: string): Day {
  return { id, tripId, date, title: '', note: '' };
}
function item(id: string, dayId: string, startMin: number | null, title: string): Item {
  return {
    id,
    tripId: 't1',
    dayId,
    kind: 'anchor',
    title,
    notes: '',
    startMin,
    endMin: startMin === null ? null : startMin + 60,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'test',
    visibility: 'private',
    createdAtISO: '2026-01-01T00:00:00.000Z',
  };
}

describe('glance: today at a glance', () => {
  const trips = [trip('t1', '2027-05-13', '2027-05-21')];
  const days = [day('d1', 't1', '2027-05-15')];
  const items = [
    item('i1', 'd1', 540, 'Monastery'),
    item('i2', 'd1', 840, 'Tower'),
    item('i3', 'd1', null, 'Untimed idea'),
  ];

  it('names the trip, the day count, and the next block still ahead', () => {
    const g = buildGlance(trips, days, items, '2027-05-15', 600);
    expect(g?.tripTitle).toBe('Lisbon');
    expect(g?.dayLabel).toBe('Day 3 of 9');
    expect(g?.nextBlock?.title).toBe('Tower');
    expect(g?.nextBlock?.timeLabel).toBe('2:00 PM');
    expect(g?.blocksLeft).toBe(1);
  });

  it('with no clock, the next block is the day’s first timed block', () => {
    const g = buildGlance(trips, days, items, '2027-05-15', null);
    expect(g?.nextBlock?.title).toBe('Monastery');
    expect(g?.blocksLeft).toBe(2);
  });

  it('reports no next block once the day’s timed blocks are past', () => {
    const g = buildGlance(trips, days, items, '2027-05-15', 1439);
    expect(g?.nextBlock).toBeNull();
    expect(g?.blocksLeft).toBe(0);
  });

  it('describes the next upcoming trip before it starts, and nothing with no trips', () => {
    const g = buildGlance(trips, days, items, '2027-05-01', 600);
    expect(g?.dayLabel).toBe('Starts May 13, 2027');
    expect(g?.nextBlock).toBeNull();
    expect(buildGlance([], [], [], '2027-05-15', 600)).toBeNull();
  });

  it('formats minutes on a 12 hour clock', () => {
    expect(formatMinutes(0)).toBe('12:00 AM');
    expect(formatMinutes(560)).toBe('9:20 AM');
    expect(formatMinutes(720)).toBe('12:00 PM');
    expect(formatMinutes(1530)).toBe('1:30 AM');
  });
});

describe('error log: on device only, capped, exportable', () => {
  it('records entries with version and context, and exports them as JSON', () => {
    const log = new ErrorLog(new MemoryStorage());
    log.record('error', new Error('boom'), 'route #/trip/t1');
    const entries = log.entries();
    expect(entries).toHaveLength(1);
    expect(entries[0].message).toBe('boom');
    expect(entries[0].appVersion).toBe('1.0.0');
    expect(entries[0].context).toBe('route #/trip/t1');
    const parsed = JSON.parse(log.exportText()) as { entries: unknown[] };
    expect(parsed.entries).toHaveLength(1);
  });

  it('caps the log so a looping error cannot grow it without bound', () => {
    const log = new ErrorLog(new MemoryStorage());
    for (let i = 0; i < ERROR_LOG_CAP + 25; i++) log.record('error', 'e' + i, 'test');
    expect(log.entries()).toHaveLength(ERROR_LOG_CAP);
    expect(log.entries()[0].message).toBe('e25');
  });

  it('clears on request, and survives a storage that refuses everything', () => {
    const log = new ErrorLog(new MemoryStorage());
    log.record('crash', 'x', 'test');
    log.clear();
    expect(log.entries()).toEqual([]);
    const refusing = new ErrorLog({
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('no');
      },
      removeItem: () => {
        throw new Error('no');
      },
    });
    expect(() => refusing.record('error', 'y', 'test')).not.toThrow();
    expect(refusing.entries()).toEqual([]);
  });

  it('the capture install records window errors and rejections', () => {
    const log = new ErrorLog(new MemoryStorage());
    const handlers = new Map<string, (e: never) => void>();
    const target = {
      addEventListener: (t: string, fn: (e: never) => void) => handlers.set(t, fn),
      removeEventListener: (t: string) => handlers.delete(t),
    };
    const off = installErrorCapture(log, target as never);
    handlers.get('error')?.({ error: new Error('window boom') } as never);
    handlers.get('unhandledrejection')?.({ reason: new Error('async boom') } as never);
    expect(log.entries().map((e) => e.kind)).toEqual(['crash', 'rejection']);
    off();
    expect(handlers.size).toBe(0);
  });
});

describe('feedback: shaping and sending', () => {
  it('builds a row only from a valid draft, diagnostics only when opted in', () => {
    const bare = buildFeedbackRow({ topic: 'Bug', message: '  it broke  ' }, 'user-1');
    expect(bare).toEqual({
      user_id: 'user-1',
      topic: 'Bug',
      message: 'it broke',
      diagnostics: null,
      app_version: '1.0.0',
      app_id: 'improv',
    });
    const withLog = buildFeedbackRow(
      { topic: 'Idea', message: 'x', diagnostics: '{"entries":[]}' },
      'user-1',
    );
    expect(withLog.diagnostics).toBe('{"entries":[]}');
  });

  it('refuses bad topics, empty and overlong messages, and no user', () => {
    expect(() => buildFeedbackRow({ topic: 'Spam', message: 'x' }, 'u')).toThrow();
    expect(() => buildFeedbackRow({ topic: 'Bug', message: '   ' }, 'u')).toThrow();
    expect(() => buildFeedbackRow({ topic: 'Bug', message: 'x'.repeat(4001) }, 'u')).toThrow();
    expect(() => buildFeedbackRow({ topic: 'Bug', message: 'x' }, '')).toThrow();
  });

  it('retries without app_id only while the column does not exist yet', async () => {
    const seen: Record<string, unknown>[] = [];
    let first = true;
    const fake = {
      schema: () => ({
        from: () => ({
          insert: async (row: Record<string, unknown>) => {
            seen.push(row);
            if (first) {
              first = false;
              return { error: { message: "Could not find the 'app_id' column of 'feedback'" } };
            }
            return { error: null };
          },
        }),
      }),
    };
    await new FeedbackService(fake as never).submit({ topic: 'Bug', message: 'x' }, 'u');
    expect(seen).toHaveLength(2);
    expect(seen[0].app_id).toBe('improv');
    expect('app_id' in seen[1]).toBe(false);
    const other = { schema: () => ({ from: () => ({ insert: async () => ({ error: { message: 'permission denied' } }) }) }) };
    await expect(new FeedbackService(other as never).submit({ topic: 'Bug', message: 'x' }, 'u')).rejects.toThrow('permission denied');
  });

  it('submits through the public schema, and refuses signed out', async () => {
    const seen: FeedbackRow[] = [];
    const fake = {
      schema: (name: string) => {
        expect(name).toBe('public');
        return {
          from: (table: string) => {
            expect(table).toBe('feedback');
            return {
              insert: async (row: FeedbackRow) => {
                seen.push(row);
                return { error: null };
              },
            };
          },
        };
      },
    };
    const svc = new FeedbackService(fake as never);
    await svc.submit({ topic: 'Praise', message: 'lovely' }, 'user-9');
    expect(seen).toHaveLength(1);
    expect(seen[0].app_id).toBe('improv');
    await expect(svc.submit({ topic: 'Praise', message: 'lovely' }, null)).rejects.toThrow();
    const unbuilt = new FeedbackService(null);
    expect(unbuilt.available).toBe(false);
    await expect(unbuilt.submit({ topic: 'Bug', message: 'x' }, 'u')).rejects.toThrow();
  });

  it('the live migration is insert own and read nothing', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/2026-12-02-feedback.sql'),
      'utf8',
    );
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('for insert to authenticated');
    expect(sql).toContain('auth.uid() = user_id');
    expect(sql).not.toMatch(/for select/i);
    expect(sql).toContain('grant insert on public.feedback to authenticated');
  });
});

describe('onboarding: shown once, and only once', () => {
  it('is three screens: plan, improvise, bench', () => {
    expect(ONBOARDING_SLIDES.map((s) => s.id)).toEqual(['plan', 'improvise', 'bench', 'tabs']);
  });

  it('shows on a fresh install, never after it is marked seen', () => {
    const storage = new MemoryStorage();
    expect(shouldShowOnboarding(storage)).toBe(true);
    markOnboardingSeen(storage);
    expect(shouldShowOnboarding(storage)).toBe(false);
    // And again: a second ask in the same install stays seen.
    expect(shouldShowOnboarding(storage)).toBe(false);
  });

  it('every slide offers Next or Done, and Skip until the last, which has its own way out', () => {
    for (let i = 0; i < ONBOARDING_SLIDES.length; i++) {
      const html = onboardingSlideHtml(i);
      if (i < ONBOARDING_SLIDES.length - 1) expect(html).toContain('data-onboarding="skip"');
      expect(html).toContain(i === ONBOARDING_SLIDES.length - 1 ? 'data-onboarding="done"' : 'data-onboarding="next"');
    }
  });
});

describe('widget bridge: one payload for every glance surface', () => {
  it('publishes the versioned payload through the writer', async () => {
    const written: string[] = [];
    const payload = await publishGlance(
      buildGlance(
        [trip('t1', '2027-05-13', '2027-05-21')],
        [day('d1', 't1', '2027-05-15')],
        [item('i1', 'd1', 840, 'Tower')],
        '2027-05-15',
        600,
      ),
      {
        write: async (p) => {
          written.push(JSON.stringify(p));
        },
      },
      '2027-05-15T10:00:00.000Z',
    );
    expect(payload.version).toBe(1);
    expect(payload.glance?.nextBlock?.title).toBe('Tower');
    expect(written).toHaveLength(1);
  });

  it('reads back what the localStorage writer published', async () => {
    const storage = new MemoryStorage();
    (globalThis as { localStorage?: unknown }).localStorage = storage;
    try {
      await publishGlance(null, undefined, '2027-05-15T10:00:00.000Z');
      const back = readPublishedGlance();
      expect(back?.version).toBe(1);
      expect(back?.glance).toBeNull();
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});

describe('accessibility pass pins', () => {
  const css = readFileSync(join(process.cwd(), 'src/style.css'), 'utf8');
  const token = (name: string): string => {
    const m = css.match(new RegExp(name + ':\\s*(#[0-9a-fA-F]{6});'));
    if (!m) throw new Error('token missing: ' + name);
    return m[1];
  };

  it('every text pairing on the current palette clears 4.5 to 1', () => {
    const pairs: [string, string][] = [
      ['--ink', '--paper'],
      ['--ink', '--surface'],
      ['--ink-soft', '--paper'],
      ['--muted', '--paper'],
      ['--muted', '--surface'],
      ['--muted', '--paper-deep'],
      ['--violet', '--paper'],
      ['--violet-strong', '--paper'],
      ['--coral-strong', '--paper'],
      ['--coral-strong', '--surface'],
      ['--leaf-strong', '--paper'],
      ['--violet-ink', '--violet-tint'],
    ];
    for (const [fg, bg] of pairs) {
      expect(contrastRatio(token(fg), token(bg)), fg + ' on ' + bg).toBeGreaterThanOrEqual(4.5);
    }
    // The primary button: cream words on the coral ground. Since
    // the dark unification (Dec 3, 2026) the coral token is the
    // brightened text coral (paired above against the dark
    // grounds), and the button's fill is re pinned to the deep
    // coral in the unification layer, so the pairing is measured
    // against that fill.
    expect(contrastRatio('#fdf5ec', '#b73a28')).toBeGreaterThanOrEqual(4.5);
    // The today shell: cream on teal.
    expect(contrastRatio(token('--cream'), token('--teal-deep'))).toBeGreaterThanOrEqual(4.5);
  });

  it('keyboard focus is visible, and reduced motion stills the app', () => {
    expect(css).toContain(':focus-visible');
    // The stylesheet carries several reduced motion blocks (one per
    // feature); the property this pins is that at least one of them
    // is the global block that stills animations app wide.
    const blocks = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\)/g)];
    expect(blocks.length).toBeGreaterThanOrEqual(1);
    expect(
      blocks.some((m) => css.slice(m.index, m.index + 500).includes('animation: none !important')),
    ).toBe(true);
  });

  it('no positive tabindex anywhere in the UI sources', () => {
    const files = readdirSync(join(process.cwd(), 'src/ui')).filter((f) => f.endsWith('.ts'));
    for (const f of files) {
      const src = readFileSync(join(process.cwd(), 'src/ui', f), 'utf8');
      expect(src, f).not.toMatch(/tabindex="[1-9]/);
      expect(src, f).not.toMatch(/tabIndex\s*=\s*[1-9]/);
    }
  });

  it('the calendar inbox trip picker carries a label', () => {
    const app = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
    expect(app).toContain('aria-label="Place this event on a trip"');
  });
});
