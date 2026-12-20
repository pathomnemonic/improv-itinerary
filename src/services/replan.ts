// Client side of AI replan (decisions 0002 and 0003). Order: the cloud
// function (server routes), the on device model through the same
// propose, validate, repair engine, then the traveler's own AI by handoff.
// A rate limit is never a dead end: a queued reply carries quick tap
// options, and the request is kept and polled. Nothing is applied here.

import {
  MemoryBudget,
  ReplanQueue,
  RateLimitedError,
  buildPrompt,
  parseProposal,
  quickTapsFor,
  runReplan,
  stripPayload,
  validateProposal,
  type QuickTap,
  type ReplanRequest,
  type ReplanRoute,
} from '../core/replan-engine';
import { wireFromProposal, type WireProposal } from '../core/replan-apply';

export interface ReplanTransport {
  invoke(name: string, options: { body: unknown }): Promise<{ data: unknown; error: unknown }>;
}

/** The on device model, behind the Tier 2 seam. Orion's native bridges implement `generate`. */
export interface OnDeviceReplanner {
  available(): Promise<boolean>;
  generate(prompt: string): Promise<string>;
}

export type ReplanResult =
  | { kind: 'proposal'; source: 'cloud' | 'on-device'; route: string; proposal: WireProposal }
  | { kind: 'waiting'; queueId: string | null; quickTaps: QuickTap[]; handoff: HandoffPackage }
  | { kind: 'handoff'; quickTaps: QuickTap[]; handoff: HandoffPackage };

export interface ReplanServiceDeps {
  /** Null disables the cloud route (signed out, sync off, not configured). */
  transport: ReplanTransport | null;
  onDevice?: OnDeviceReplanner | null;
  isOnline?: () => boolean;
}

export interface HandoffPackage {
  /** The prompt to copy or prefill; already stripped, same as the server's. */
  prompt: string;
  links: HandoffLink[];
}

export interface HandoffLink {
  provider: string;
  url: string;
}

// A prefilled link is offered only for a provider whose query parameter has
// been checked; decision 0002 says to verify each before shipping one.
// Verified 2026-12-07 (landing pass 7, Orion): ChatGPT fills the composer
// from ?q= on chatgpt.com (observed in provider tests run 2026-11-11 to
// 2026-11-17 and in OpenAI's developer community; when signed out on web it
// can send at once, so the prompt must be safe to send as written). Claude
// fills the composer from ?q= on claude.ai/new and does not auto send
// (observed on web, iOS and Android in the same tests; Anthropic documents
// the equivalent claude:// scheme). Gemini is deliberately absent:
// gemini.google.com ignores the q parameter, so no prefilled link is
// offered for it and the app falls back to copy and open there.
const VERIFIED_PREFILL: { provider: string; base: string }[] = [
  { provider: 'ChatGPT', base: 'https://chatgpt.com/?q=' },
  { provider: 'Claude', base: 'https://claude.ai/new?q=' },
];

export function buildHandoff(request: ReplanRequest, readinessContext?: string[]): HandoffPackage {
  const { payload } = stripPayload(request);
  let prompt = buildPrompt(payload);
  if (readinessContext && readinessContext.length > 0) {
    prompt +=
      '\n\nTrip readiness (open items that may change if countries change):\n' +
      readinessContext.join('\n');
  }
  const links = VERIFIED_PREFILL.map((p) => ({ provider: p.provider, url: p.base + encodeURIComponent(prompt) }));
  return { prompt, links };
}

function isRec(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function readWire(data: unknown): WireProposal | null {
  if (!isRec(data) || !isRec(data.proposal)) return null;
  const p = data.proposal;
  if (!Array.isArray(p.blocks) || !Array.isArray(p.dropped)) return null;
  const blocks: WireProposal['blocks'] = [];
  for (const b of p.blocks) {
    if (!isRec(b) || typeof b.id !== 'string' || typeof b.startMin !== 'number' || typeof b.endMin !== 'number') return null;
    blocks.push({ id: b.id, startMin: b.startMin, endMin: b.endMin });
  }
  return { blocks, dropped: p.dropped.filter((d): d is string => typeof d === 'string') };
}

/** The wire proposal checked again on the device against the real request. */
export function revalidate(request: ReplanRequest, wire: WireProposal): boolean {
  const { payload, refToId } = stripPayload(request);
  const idToRef = new Map([...refToId].map(([r, id]) => [id, r] as const));
  const blocks = [];
  for (const b of wire.blocks) {
    const ref = idToRef.get(b.id);
    if (!ref) return false;
    blocks.push({ ref, startMin: b.startMin, endMin: b.endMin });
  }
  const dropped = [];
  for (const d of wire.dropped) {
    const ref = idToRef.get(d);
    if (!ref) return false;
    dropped.push(ref);
  }
  return validateProposal(payload, { blocks, dropped }).length === 0;
}

export class ReplanService {
  constructor(private deps: ReplanServiceDeps) {}

  async replan(request: ReplanRequest, readinessContext?: string[]): Promise<ReplanResult> {
    const taps = quickTapsFor(request);
    const handoff = buildHandoff(request, readinessContext);
    const online = this.deps.isOnline ? this.deps.isOnline() : true;
    let queueId: string | null = null;
    if (online && this.deps.transport) {
      try {
        const res = await this.deps.transport.invoke('replan', { body: { action: 'replan', request } });
        const data = res.error ? null : res.data;
        if (isRec(data) && data.status === 'ok') {
          const wire = readWire(data);
          if (wire && revalidate(request, wire)) {
            return { kind: 'proposal', source: 'cloud', route: String(data.route ?? 'cloud'), proposal: wire };
          }
        } else if (isRec(data) && data.status === 'queued' && typeof data.queueId === 'string') {
          queueId = data.queueId;
        }
      } catch {
        // Fall through to the next route.
      }
    }
    const local = await this.tryOnDevice(request);
    if (local) return local;
    return queueId !== null || (online && this.deps.transport)
      ? { kind: 'waiting', queueId, quickTaps: taps, handoff }
      : { kind: 'handoff', quickTaps: taps, handoff };
  }

  /** Poll a queued request; the request is resent because only the app holds the real ids. */
  async poll(queueId: string, request: ReplanRequest): Promise<ReplanResult | null> {
    if (!this.deps.transport) return null;
    try {
      const res = await this.deps.transport.invoke('replan', { body: { action: 'poll', queueId, request } });
      const data = res.error ? null : res.data;
      if (isRec(data) && data.status === 'ok') {
        const wire = readWire(data);
        if (wire && revalidate(request, wire)) {
          return { kind: 'proposal', source: 'cloud', route: String(data.route ?? 'cloud'), proposal: wire };
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  private async tryOnDevice(request: ReplanRequest): Promise<ReplanResult | null> {
    const dev = this.deps.onDevice;
    if (!dev) return null;
    try {
      if (!(await dev.available())) return null;
      const route: ReplanRoute = {
        id: 'on-device',
        tokensPerCall: 0,
        async call(prompt) {
          try {
            return await dev.generate(prompt);
          } catch (e) {
            if (e instanceof RateLimitedError) throw e;
            throw new Error('on-device failed');
          }
        },
      };
      const out = await runReplan(request, {
        routes: [route],
        budget: new MemoryBudget(),
        queue: new ReplanQueue(),
        sleep: async () => undefined,
        nowMs: () => Date.now(),
        limits: { maxCallsPerRun: 3, maxRepairs: 1 },
      });
      if (out.status !== 'ok') return null;
      return { kind: 'proposal', source: 'on-device', route: 'on-device', proposal: wireFromProposal(out.proposal, out.refToId) };
    } catch {
      return null;
    }
  }
}

/**
 * Return from the traveler's own AI: the clipboard holds its answer in the
 * documented JSON format. Offered for review only when it parses and passes
 * the same hard rules against the real day.
 */
export function detectReplanAnswer(clipboardText: string, request: ReplanRequest): WireProposal | null {
  const proposal = parseProposal(clipboardText);
  if (!proposal) return null;
  const { payload, refToId } = stripPayload(request);
  if (validateProposal(payload, proposal).length > 0) return null;
  return wireFromProposal(proposal, refToId);
}
