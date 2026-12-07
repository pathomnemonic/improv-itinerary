// AI replan edge function (decision 0003). Propose, validate, repair across a
// chain of model routes; the engine in ./engine.ts is a byte copy of
// src/core/replan-engine.ts (a test keeps them identical).
//
// Contract
//   POST { action?: 'replan' | 'poll', request: ReplanRequest, queueId?: string }  (poll resends the request)
//   200 { status: 'ok', route, proposal: { blocks: [{ id, startMin, endMin }], dropped: [id] } }
//   200 { status: 'queued', queueId, retryAtMs, quickTaps, next }   never an error for a rate limit
//   401 without a valid session. 405 for a wrong method.
//
// Secrets (server side only, read with Deno.env.get): GEMINI_API_KEY,
// GROQ_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Optional:
// REPLAN_ALLOWED_ORIGIN, REPLAN_GEMINI_MODEL, REPLAN_GEMINI_LITE_MODEL,
// REPLAN_GROQ_MODEL, REPLAN_GROQ_QWEN_MODEL, REPLAN_DAILY_TOKENS (JSON by route id).
// The request text is never logged. Route order, as decided: Gemini 3.5 Flash,
// Gemini 3.5 Flash Lite, Groq gpt-oss-120b, Qwen on Groq. The on device model,
// the traveler's own AI window and the send out handoff are client routes the
// response names in `next`.

import {
  MemoryBudget,
  RateLimitedError,
  ReplanQueue,
  runReplan,
  stripPayload,
  type ReplanRequest,
  type ReplanRoute,
} from './engine.ts';

const CORS = {
  'Access-Control-Allow-Origin': Deno.env.get('REPLAN_ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function retryAfter(res: Response): number | null {
  const h = res.headers.get('retry-after');
  const s = h ? Number(h) : NaN;
  return Number.isFinite(s) ? Math.round(s * 1000) : null;
}

function gemini(id: string, model: string, tokensPerCall: number): ReplanRoute | null {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return null;
  return {
    id,
    tokensPerCall,
    async call(prompt, { thinkingBudget }) {
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              maxOutputTokens: 4096,
              // Its failures were thinking blowups: cap the thinking.
              thinkingConfig: { thinkingBudget },
            },
          }),
        },
      );
      if (res.status === 429) throw new RateLimitedError(retryAfter(res));
      if (!res.ok) throw new Error('gemini ' + res.status);
      const j = await res.json();
      return String(j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '');
    },
  };
}

function groq(id: string, model: string, tokensPerCall: number): ReplanRoute | null {
  const key = Deno.env.get('GROQ_API_KEY');
  if (!key) return null;
  return {
    id,
    tokensPerCall,
    async call(prompt) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
          max_tokens: 4096,
        }),
      });
      if (res.status === 429) throw new RateLimitedError(retryAfter(res));
      if (!res.ok) throw new Error('groq ' + res.status);
      const j = await res.json();
      return String(j?.choices?.[0]?.message?.content ?? '');
    },
  };
}

function buildRoutes(): ReplanRoute[] {
  const env = (k: string, d: string) => Deno.env.get(k) ?? d;
  return [
    gemini('gemini-flash', env('REPLAN_GEMINI_MODEL', 'gemini-3.5-flash'), 6613),
    gemini('gemini-flash-lite', env('REPLAN_GEMINI_LITE_MODEL', 'gemini-3.5-flash-lite'), 3401),
    groq('groq-gpt-oss', env('REPLAN_GROQ_MODEL', 'openai/gpt-oss-120b'), 6000),
    groq('groq-qwen', env('REPLAN_GROQ_QWEN_MODEL', 'qwen/qwen3-32b'), 6000),
  ].filter((r): r is ReplanRoute => r !== null);
}

// Service role access to the budget and queue tables through PostgREST.
const SB = Deno.env.get('SUPABASE_URL') ?? '';
const SRK = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const sbHeaders = (): Record<string, string> => ({
  apikey: SRK,
  Authorization: 'Bearer ' + SRK,
  'Content-Type': 'application/json',
  'Accept-Profile': 'daybench',
  'Content-Profile': 'daybench',
});

async function userId(req: Request): Promise<string | null> {
  const auth = req.headers.get('authorization');
  if (!auth || !SB) return null;
  const res = await fetch(SB + '/auth/v1/user', { headers: { apikey: SRK, Authorization: auth } });
  if (!res.ok) return null;
  const u = await res.json();
  return typeof u?.id === 'string' ? u.id : null;
}

async function loadBudget(day: string): Promise<MemoryBudget> {
  const b = new MemoryBudget();
  try {
    const res = await fetch(SB + '/rest/v1/replan_usage?day=eq.' + day + '&select=route_id,tokens', { headers: sbHeaders() });
    if (res.ok) for (const r of (await res.json()) as { route_id: string; tokens: number }[]) b.add(r.route_id, Number(r.tokens));
  } catch {
    // No budget row readable: run with an empty one rather than refuse the traveler.
  }
  return b;
}

async function flushBudget(day: string, before: MemoryBudget, after: MemoryBudget, ids: string[]): Promise<void> {
  for (const id of ids) {
    const delta = after.used(id) - before.used(id);
    if (delta <= 0) continue;
    try {
      await fetch(SB + '/rest/v1/rpc/replan_add_usage', {
        method: 'POST',
        headers: sbHeaders(),
        body: JSON.stringify({ p_day: day, p_route: id, p_tokens: delta }),
      });
    } catch {
      // A lost usage write only under counts; it never blocks the answer.
    }
  }
}

function toWire(out: Awaited<ReturnType<typeof runReplan>>) {
  if (out.status !== 'ok') return out;
  return {
    status: 'ok',
    route: out.route,
    attempts: out.attempts,
    proposal: {
      blocks: out.proposal.blocks.map((b) => ({ id: out.refToId.get(b.ref) ?? b.ref, startMin: b.startMin, endMin: b.endMin })),
      dropped: out.proposal.dropped.map((d) => out.refToId.get(d) ?? d),
    },
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const uid = await userId(req);
  if (!uid) return json({ error: 'auth' }, 401);

  let body: { action?: string; request?: ReplanRequest; queueId?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'body' }, 400);
  }

  let request = body.request;
  let queueRowId: string | null = null;
  if (body.action === 'poll' && typeof body.queueId === 'string') {
    // The row holds only the stripped payload; the app resends its own request
    // (it keeps the real ids) and the server checks the row is this user's and open.
    const res = await fetch(SB + '/rest/v1/replan_queue?id=eq.' + encodeURIComponent(body.queueId) + '&user_id=eq.' + uid + '&select=id,done_at', { headers: sbHeaders() });
    const rows = res.ok ? ((await res.json()) as { id: string; done_at: string | null }[]) : [];
    if (!rows.length || rows[0].done_at) return json({ status: 'gone' });
    queueRowId = rows[0].id;
  }
  if (!request || !Array.isArray(request.blocks) || request.blocks.length > 60) return json({ error: 'request' }, 400);

  const day = new Date().toISOString().slice(0, 10);
  const before = await loadBudget(day);
  const budget = await loadBudget(day);
  const routes = buildRoutes();
  let dailyTokens: Record<string, number> = {};
  try {
    dailyTokens = JSON.parse(Deno.env.get('REPLAN_DAILY_TOKENS') ?? '{}');
  } catch {
    dailyTokens = {};
  }
  const queue = new ReplanQueue();
  const out = await runReplan(request, {
    routes,
    budget,
    queue,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    nowMs: () => Date.now(),
    limits: { dailyTokens },
  });
  await flushBudget(day, before, budget, routes.map((r) => r.id));

  if (out.status === 'queued') {
    // Persist the stripped payload so the waiting request is never dropped and
    // nothing identifying is stored.
    if (queueRowId) {
      await fetch(SB + '/rest/v1/replan_queue?id=eq.' + queueRowId, { method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ tries: 1 }) });
      return json({ ...out, queueId: queueRowId });
    }
    const ins = await fetch(SB + '/rest/v1/replan_queue', {
      method: 'POST',
      headers: { ...sbHeaders(), Prefer: 'return=representation' },
      body: JSON.stringify({ user_id: uid, request: stripPayload(request).payload }),
    });
    const rows = ins.ok ? ((await ins.json()) as { id: string }[]) : [];
    return json({ ...out, queueId: rows[0]?.id ?? out.queueId });
  }
  if (queueRowId) {
    await fetch(SB + '/rest/v1/replan_queue?id=eq.' + queueRowId, { method: 'PATCH', headers: sbHeaders(), body: JSON.stringify({ done_at: new Date().toISOString() }) });
  }
  return json(toWire(out));
});
