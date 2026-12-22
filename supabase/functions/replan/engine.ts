// Replan engine: propose, validate, repair, across a chain of model
// routes (decision 0003). Pure and self contained on purpose: no imports,
// so the same file runs in the app tests and, copied byte for byte, in
// the `replan` edge function (a test keeps the two identical).
//
// What it guarantees
//   - One call is never trusted. A model proposes, the hard rules check
//     the proposal, and a failed check goes back to the model as a repair
//     request, up to a cap. Only a proposal that passes is returned.
//   - What leaves the server is only times, durations and scrubbed
//     labels. Names, emails, phones, links and booking references are
//     removed first, and the payload is treated as publishable.
//   - A rate limit is never a dead end. 429s back off, then the next
//     route is tried; when every route is spent the request is queued
//     (never dropped) and the caller gets quick tap options to use now.
//   - Bookings are locked: a proposal that moves, drops or overlaps one
//     is invalid, whatever the model said.

export type ReplanReason = 'running-late' | 'closed-stop' | 'bad-weather' | 'free-form';

export interface ReplanBlockInput {
  id: string;
  kind: 'booking' | 'anchor' | 'bench' | 'meal';
  title: string;
  startMin: number | null;
  endMin: number | null;
  durationMin: number | null;
  /** Venue or area, when the plan states one. Scrubbed like a title. */
  place?: string | null;
  /** Bookings are always locked; anchors may be. */
  locked?: boolean;
}

export interface ReplanRequest {
  reason: ReplanReason;
  /** Minutes after local midnight the traveler is at now. */
  nowMin: number;
  /** For running late: how late, in minutes. */
  delayMin?: number;
  blocks: ReplanBlockInput[];
}

export interface PayloadBlock {
  ref: string;
  kind: ReplanBlockInput['kind'];
  label: string;
  startMin: number | null;
  endMin: number | null;
  durationMin: number | null;
  place: string | null;
  locked: boolean;
}

export interface ReplanPayload {
  reason: ReplanReason;
  nowMin: number;
  delayMin: number;
  blocks: PayloadBlock[];
}

export const DAY_END_MIN = 1560; // 1:00 AM next day, the model's hard ceiling

// ---------------------------------------------------------------- privacy

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const PHONE_RE = /\+?\d[\d\s().-]{7,}\d/g;
// A booking reference: six or more upper case letters or digits holding a digit.
const REF_RE = /\b(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{5,}\b/g;
// "with Sam", "for Alex Doe", "Sam's": a name after a person word is removed.
const PERSON_RE = /\b(with|for|from|meet|meeting|to|and)\s+(?:[A-Z][a-z]+)(?:\s+[A-Z][a-z]+)?\b/g;
const POSSESSIVE_RE = /\b[A-Z][a-z]+['’]s\b/g;

export function scrubLabel(text: string): string {
  const out = String(text ?? '')
    .replace(EMAIL_RE, '')
    .replace(URL_RE, '')
    .replace(PHONE_RE, '')
    .replace(REF_RE, '')
    .replace(PERSON_RE, '$1 someone')
    .replace(POSSESSIVE_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const sliced = out.slice(0, 60);
  // A cut that falls inside a word backs off to the last space, so a
  // replaced name ("someone") is never sliced in half.
  if (
    sliced.length < out.length &&
    sliced.charAt(sliced.length - 1) !== ' ' &&
    out.charAt(sliced.length) !== ' '
  ) {
    const cut = sliced.lastIndexOf(' ');
    if (cut > 0) return sliced.slice(0, cut).trim();
  }
  return sliced;
}

const BOOKING_LABEL = 'Booked item';

/**
 * Strip a request to what the model needs. Refs are positional ("b1"), so
 * no client id leaves the server; the map back is `refToId`, kept local.
 */
export function stripPayload(req: ReplanRequest): { payload: ReplanPayload; refToId: Map<string, string> } {
  const refToId = new Map<string, string>();
  const blocks: PayloadBlock[] = [];
  const finite = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null);
  for (const b of req.blocks) {
    const ref = 'b' + (blocks.length + 1);
    refToId.set(ref, b.id);
    const locked = b.kind === 'booking' || b.locked === true;
    blocks.push({
      ref,
      kind: b.kind,
      label: b.kind === 'booking' ? BOOKING_LABEL : scrubLabel(b.title),
      startMin: finite(b.startMin),
      endMin: finite(b.endMin),
      durationMin: finite(b.durationMin),
      place: b.kind === 'booking' ? null : b.place ? scrubLabel(b.place) || null : null,
      locked,
    });
  }
  return {
    payload: {
      reason: req.reason,
      nowMin: finite(req.nowMin) ?? 0,
      delayMin: finite(req.delayMin) ?? 0,
      blocks,
    },
    refToId,
  };
}

// ------------------------------------------------------------- the prompt

export function buildPrompt(payload: ReplanPayload, repair?: string[]): string {
  const lines = [
    'You replan one day of a trip. Return ONLY JSON: {"blocks":[{"ref":"b1","startMin":0,"endMin":0}],"dropped":["b2"]}.',
    'Times are minutes after midnight. Locked blocks must keep their exact times. Do not overlap blocks.',
    'Keep every kept block\'s duration. Nothing may start before nowMin or end after ' + DAY_END_MIN + '.',
    'Drop only blocks that are not locked, and only when they cannot fit.',
    'Reason: ' + payload.reason + (payload.delayMin ? ' (' + payload.delayMin + ' min late)' : '') + '. Now: ' + payload.nowMin + '.',
    'Day: ' + JSON.stringify(payload.blocks),
  ];
  if (repair && repair.length) {
    lines.push('Your last answer broke these rules, fix them and answer again: ' + repair.join('; '));
  }
  return lines.join('\n');
}

// ----------------------------------------------------- parse and validate

export interface ProposedBlock {
  ref: string;
  startMin: number;
  endMin: number;
}
export interface Proposal {
  blocks: ProposedBlock[];
  dropped: string[];
}

/** Read the model's JSON, tolerating a code fence or chatter around it. */
export function parseProposal(reply: string): Proposal | null {
  if (typeof reply !== 'string') return null;
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as { blocks?: unknown; dropped?: unknown };
  if (!Array.isArray(o.blocks)) return null;
  const blocks: ProposedBlock[] = [];
  for (const b of o.blocks) {
    if (typeof b !== 'object' || b === null) return null;
    const x = b as { ref?: unknown; startMin?: unknown; endMin?: unknown };
    if (typeof x.ref !== 'string' || typeof x.startMin !== 'number' || typeof x.endMin !== 'number') return null;
    if (!Number.isFinite(x.startMin) || !Number.isFinite(x.endMin)) return null;
    blocks.push({ ref: x.ref, startMin: Math.round(x.startMin), endMin: Math.round(x.endMin) });
  }
  const dropped = Array.isArray(o.dropped) ? o.dropped.filter((d): d is string => typeof d === 'string') : [];
  return { blocks, dropped };
}

function spanOf(b: PayloadBlock): number | null {
  if (b.startMin !== null && b.endMin !== null) return Math.max(0, b.endMin - b.startMin);
  return b.durationMin;
}

/** The hard rules. Empty list means the proposal is safe to offer. */
export function validateProposal(payload: ReplanPayload, p: Proposal): string[] {
  const v: string[] = [];
  const byRef = new Map(payload.blocks.map((b) => [b.ref, b]));
  const seen = new Set<string>();
  for (const pb of p.blocks) {
    const src = byRef.get(pb.ref);
    if (!src) {
      v.push('unknown block ' + pb.ref);
      continue;
    }
    if (seen.has(pb.ref)) v.push(pb.ref + ' appears twice');
    seen.add(pb.ref);
    if (pb.endMin <= pb.startMin) v.push(pb.ref + ' ends before it starts');
    if (pb.endMin > DAY_END_MIN || pb.startMin < 0) v.push(pb.ref + ' is outside the day');
    if (src.locked) {
      if (pb.startMin !== src.startMin || pb.endMin !== src.endMin) v.push(pb.ref + ' is locked and moved');
    } else {
      if (pb.startMin < payload.nowMin && src.startMin !== pb.startMin) v.push(pb.ref + ' starts before now');
      const span = spanOf(src);
      if (span !== null && pb.endMin - pb.startMin < span) v.push(pb.ref + ' lost duration');
      if (span !== null && pb.endMin - pb.startMin > span) v.push(pb.ref + ' was stretched');
    }
  }
  for (const d of p.dropped) {
    const src = byRef.get(d);
    if (!src) v.push('dropped unknown block ' + d);
    else if (src.locked) v.push(d + ' is locked and was dropped');
    if (seen.has(d)) v.push(d + ' is both kept and dropped');
  }
  for (const b of payload.blocks) {
    if (!seen.has(b.ref) && !p.dropped.includes(b.ref)) {
      v.push(b.ref + (b.locked ? ' is locked and missing' : ' is neither kept nor dropped'));
    }
  }
  const sorted = [...p.blocks].sort((a, b) => a.startMin - b.startMin);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startMin < sorted[i - 1].endMin) v.push(sorted[i - 1].ref + ' overlaps ' + sorted[i].ref);
  }
  return v;
}

// ------------------------------------------------------------ the routes

export class RateLimitedError extends Error {
  constructor(public retryAfterMs: number | null = null) {
    super('rate limited');
  }
}

export interface ReplanRoute {
  id: string;
  /** Returns the model's raw reply. Throws RateLimitedError on a 429. */
  call(prompt: string, opts: { thinkingBudget: number }): Promise<string>;
  /** Tokens a typical success costs, for the daily budget. */
  tokensPerCall: number;
}

export interface BudgetStore {
  /** Tokens used today on a route. */
  used(routeId: string): number;
  add(routeId: string, tokens: number): void;
}

export class MemoryBudget implements BudgetStore {
  private m = new Map<string, number>();
  used(id: string): number {
    return this.m.get(id) ?? 0;
  }
  add(id: string, tokens: number): void {
    this.m.set(id, this.used(id) + tokens);
  }
}

export interface ReplanLimits {
  /** Model calls one run may spend across every route. */
  maxCallsPerRun: number;
  /** Repair rounds per route after the first proposal. */
  maxRepairs: number;
  /** 429 retries on one route before moving on. */
  maxBackoffRetries: number;
  baseBackoffMs: number;
  thinkingBudget: number;
  /** Daily token ceiling per route id. A missing id is unlimited. */
  dailyTokens: Record<string, number>;
}

export const DEFAULT_LIMITS: ReplanLimits = {
  maxCallsPerRun: 8,
  maxRepairs: 2,
  maxBackoffRetries: 2,
  baseBackoffMs: 500,
  thinkingBudget: 1024,
  dailyTokens: {},
};

/** Quick tap options the traveler can use while a replan waits. */
export type QuickTap = 'shift-later' | 'drop-optional' | 'keep-bookings-only';

export type ReplanOutcome =
  | { status: 'ok'; route: string; proposal: Proposal; attempts: number; refToId: Map<string, string> }
  | {
      status: 'queued';
      queueId: string;
      retryAtMs: number;
      quickTaps: QuickTap[];
      /** Client side routes to try meanwhile, in order. */
      next: ('on-device' | 'ask-my-ai' | 'handoff')[];
    };

export interface QueueEntry {
  id: string;
  request: ReplanRequest;
  enqueuedAtMs: number;
  tries: number;
}

/** A queue that never drops: enqueue always succeeds, drain only removes on success. */
export class ReplanQueue {
  private entries: QueueEntry[] = [];
  private seq = 0;
  enqueue(request: ReplanRequest, nowMs: number): QueueEntry {
    const e: QueueEntry = { id: 'rq' + ++this.seq, request, enqueuedAtMs: nowMs, tries: 0 };
    this.entries.push(e);
    return e;
  }
  pending(): QueueEntry[] {
    return [...this.entries];
  }
  complete(id: string): void {
    this.entries = this.entries.filter((e) => e.id !== id);
  }
  touch(id: string): void {
    const e = this.entries.find((x) => x.id === id);
    if (e) e.tries++;
  }
}

export interface RunDeps {
  routes: ReplanRoute[];
  budget: BudgetStore;
  queue: ReplanQueue;
  sleep(ms: number): Promise<void>;
  nowMs(): number;
  limits?: Partial<ReplanLimits>;
}

const RETRY_WAIT_MS = 60_000;

export function quickTapsFor(req: ReplanRequest): QuickTap[] {
  const taps: QuickTap[] = [];
  if (req.reason === 'running-late' || req.delayMin) taps.push('shift-later');
  if (req.blocks.some((b) => b.kind === 'bench' || b.kind === 'meal')) taps.push('drop-optional');
  taps.push('keep-bookings-only');
  return taps;
}

/**
 * Run one replan: try each route in order, propose then validate then
 * repair, back off on 429, honor budgets. Falls to the queue, never to an error.
 */
export async function runReplan(req: ReplanRequest, deps: RunDeps, existingQueueId?: string): Promise<ReplanOutcome> {
  const lim: ReplanLimits = { ...DEFAULT_LIMITS, ...(deps.limits ?? {}) };
  const { payload, refToId } = stripPayload(req);
  let calls = 0;
  for (const route of deps.routes) {
    const cap = lim.dailyTokens[route.id];
    if (cap !== undefined && deps.budget.used(route.id) + route.tokensPerCall > cap) continue;
    let repair: string[] | undefined;
    let rounds = 0;
    let routeDone = false;
    while (!routeDone && calls < lim.maxCallsPerRun) {
      let reply: string | null = null;
      let backoffs = 0;
      while (reply === null && calls < lim.maxCallsPerRun) {
        calls++;
        try {
          reply = await route.call(buildPrompt(payload, repair), { thinkingBudget: lim.thinkingBudget });
          deps.budget.add(route.id, route.tokensPerCall);
        } catch (e) {
          if (e instanceof RateLimitedError && backoffs < lim.maxBackoffRetries) {
            const wait = e.retryAfterMs ?? lim.baseBackoffMs * 2 ** backoffs;
            backoffs++;
            await deps.sleep(Math.min(wait, 10_000));
            continue;
          }
          routeDone = true; // exhausted or failed: next route
          break;
        }
      }
      if (reply === null) break;
      const proposal = parseProposal(reply);
      if (!proposal) {
        repair = ['the reply was not the JSON format asked for'];
      } else {
        const violations = validateProposal(payload, proposal);
        if (violations.length === 0) {
          if (existingQueueId) deps.queue.complete(existingQueueId);
          return { status: 'ok', route: route.id, proposal, attempts: calls, refToId };
        }
        repair = violations.slice(0, 6);
      }
      rounds++;
      if (rounds > lim.maxRepairs) routeDone = true;
    }
  }
  const entry = existingQueueId
    ? deps.queue.pending().find((e) => e.id === existingQueueId) ?? deps.queue.enqueue(req, deps.nowMs())
    : deps.queue.enqueue(req, deps.nowMs());
  deps.queue.touch(entry.id);
  return {
    status: 'queued',
    queueId: entry.id,
    retryAtMs: deps.nowMs() + RETRY_WAIT_MS,
    quickTaps: quickTapsFor(req),
    next: ['on-device', 'ask-my-ai', 'handoff'],
  };
}

/** Drain the queue: retry each waiting request; successes leave the queue. */
export async function drainQueue(deps: RunDeps): Promise<ReplanOutcome[]> {
  const out: ReplanOutcome[] = [];
  for (const e of deps.queue.pending()) out.push(await runReplan(e.request, deps, e.id));
  return out;
}
