// Live flight status for Improv Itinerary: a small proxy behind a Supabase
// edge function, so no provider key ever ships in the app. The app's
// provider (src/services/flight-status.ts) asks one question with a GET:
//
//   GET ?carrier=CI&flight=35&date=2026-12-27
//     -> { "state": "on-time" | "delayed" | "cancelled" | "unknown",
//          "delayMin": 0, "gate": "3", "departureUtc": "..." }
//
// Only a flight number and a date ever reach this function; the app sends
// nothing else. An answer of "unknown" is this function's way of saying it
// cannot tell: the app shows nothing for unknown, so every failure mode
// below (not configured, upstream down, flight not found) lands there
// rather than on a guessed state.
//
// Secrets: AEROAPI_API_KEY (FlightAware AeroAPI), read with Deno.env.get
// on the server only. FLIGHTAWARE_API_KEY is accepted as a fallback name.
// Without it the function answers { state: "unknown" } to everything and
// logs that it is not configured. Optional env: FLIGHT_STATUS_ALLOWED_ORIGIN.
//
// verify_jwt is off for this function (see deploy_fn.py): the app's
// provider fetches with no auth headers, and the function holds no user
// data, takes no writes, and answers only public flight facts.

interface FlightQuery {
  carrier: string;
  flightNumber: string;
  /** Departure date, YYYY-MM-DD, UTC. */
  date: string;
}

interface FlightStatusAnswer {
  state: 'on-time' | 'delayed' | 'cancelled' | 'unknown';
  delayMin: number;
  gate?: string;
  departureUtc?: string;
}

const UNKNOWN: FlightStatusAnswer = { state: 'unknown', delayMin: 0 };

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': Deno.env.get('FLIGHT_STATUS_ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function reply(body: FlightStatusAnswer, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

// ---------------------------------------------------------------------------
// The upstream call, isolated. This is the only function in the file that
// knows the provider's wire shape; going live, or changing provider, is a
// change here and nowhere else.
// ---------------------------------------------------------------------------

interface AeroApiFlight {
  cancelled?: boolean;
  diverted?: boolean;
  scheduled_out?: string | null;
  estimated_out?: string | null;
  actual_out?: string | null;
  gate_origin?: string | null;
}

const AEROAPI_BASE = 'https://aeroapi.flightaware.com/aeroapi';
const UPSTREAM_TIMEOUT_MS = 15_000;

async function aeroApiLookup(q: FlightQuery, apiKey: string): Promise<FlightStatusAnswer> {
  const ident = (q.carrier + q.flightNumber).toUpperCase().replace(/\s+/g, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(`${AEROAPI_BASE}/flights/${encodeURIComponent(ident)}`, {
      signal: controller.signal,
      headers: { 'x-apikey': apiKey, Accept: 'application/json' },
    });
    if (!res.ok) {
      console.warn(`flight-status upstream: HTTP ${res.status}`);
      return UNKNOWN;
    }
    const data = (await res.json()) as { flights?: AeroApiFlight[] };
    const flights = Array.isArray(data.flights) ? data.flights : [];
    // The instance for the asked date: its scheduled departure (UTC) falls
    // on that calendar day. AeroAPI answers recent and upcoming instances
    // of the ident; the date is what chooses between them.
    const flight = flights.find(
      (f) => typeof f.scheduled_out === 'string' && f.scheduled_out.slice(0, 10) === q.date,
    );
    if (!flight || !flight.scheduled_out) return UNKNOWN;
    if (flight.cancelled) return { state: 'cancelled', delayMin: 0 };

    const scheduled = Date.parse(flight.scheduled_out);
    const best = flight.actual_out ?? flight.estimated_out ?? null;
    const bestMs = best ? Date.parse(best) : NaN;
    const delayMin =
      Number.isFinite(bestMs) && Number.isFinite(scheduled)
        ? Math.max(0, Math.round((bestMs - scheduled) / 60_000))
        : 0;
    const answer: FlightStatusAnswer = {
      state: delayMin > 0 || flight.diverted ? 'delayed' : 'on-time',
      delayMin,
    };
    if (typeof flight.gate_origin === 'string' && flight.gate_origin) answer.gate = flight.gate_origin;
    if (best) answer.departureUtc = best;
    return answer;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      console.warn('flight-status upstream: timeout');
    } else {
      console.warn('flight-status upstream: unreachable');
    }
    return UNKNOWN;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function readQuery(params: URLSearchParams): FlightQuery | null {
  const carrier = (params.get('carrier') ?? '').trim().toUpperCase();
  const flightNumber = (params.get('flight') ?? '').trim().toUpperCase().replace(/^[A-Z0-9]{2}/, (m) =>
    // The app strips the carrier prefix already; if a full ident arrives
    // anyway (CI35 with carrier CI), drop the duplicate prefix.
    m === carrier ? '' : m,
  );
  const date = (params.get('date') ?? '').trim();
  if (!/^[A-Z0-9]{2}$/.test(carrier)) return null;
  if (!/^\d{1,4}$/.test(flightNumber)) return null;
  if (!isIsoDate(date)) return null;
  return { carrier, flightNumber, date };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  let query: FlightQuery | null = null;
  if (req.method === 'GET') {
    query = readQuery(new URL(req.url).searchParams);
  } else if (req.method === 'POST') {
    try {
      const body = (await req.json()) as Record<string, unknown>;
      const params = new URLSearchParams();
      if (typeof body.carrier === 'string') params.set('carrier', body.carrier);
      if (typeof body.flightNumber === 'string') params.set('flight', body.flightNumber);
      if (typeof body.flight === 'string') params.set('flight', body.flight);
      if (typeof body.date === 'string') params.set('date', body.date);
      query = readQuery(params);
    } catch {
      query = null;
    }
  } else {
    return reply(UNKNOWN, 405);
  }
  if (!query) return reply(UNKNOWN, 400);

  const apiKey = Deno.env.get('AEROAPI_API_KEY') ?? Deno.env.get('FLIGHTAWARE_API_KEY');
  if (!apiKey) {
    // Not configured is a deployment state, not an error: the app treats
    // unknown as "nothing to show", which is the truth until a key exists.
    console.warn('flight-status: no AeroAPI key configured');
    return reply(UNKNOWN);
  }
  return reply(await aeroApiLookup(query, apiKey));
});
