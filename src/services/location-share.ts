// The location sharing service: one active session on this device, stored
// locally, plus the link relay that needs no backend. A hosted relay can
// replace LinkRelay without the UI changing (see core/location-share.ts).
import { encodeJsonFragment } from '../core/family-link';
import {
  buildLocationPayload,
  buildLocationText,
  isValidFix,
  sessionFromRecord,
  sessionStop,
  startSession,
  type Fix,
  type LocationPayload,
  type LocationRelay,
  type RelayResult,
  type SessionStop,
  type ShareSession,
  type SnapshotFacts,
} from '../core/location-share';

export const LOCATION_SHARE_KEY = 'improv-itinerary.location-share';

export interface KeyValue {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** Snapshot links: the position rides in the link fragment, nothing is uploaded. */
export class LinkRelay implements LocationRelay {
  readonly live = false;
  constructor(private readonly baseUrl: string) {}

  async publish(_session: ShareSession, payload: LocationPayload): Promise<RelayResult> {
    const frag = await encodeJsonFragment(payload);
    const base = this.baseUrl.split('#')[0];
    return { ok: true, url: base + '#/l/' + frag };
  }

  async stop(): Promise<void> {
    // A snapshot link cannot be recalled; it expires on its own.
  }
}

export interface SendResult {
  payload: LocationPayload;
  text: string;
  url: string | null;
}

export class LocationShareService {
  constructor(
    private readonly kv: KeyValue,
    private readonly relay: LocationRelay,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private read(atMs: number): ShareSession | null {
    try {
      const raw = this.kv.getItem(LOCATION_SHARE_KEY);
      return raw ? sessionFromRecord(JSON.parse(raw), atMs) : null;
    } catch {
      return null;
    }
  }

  /** The live session, or null (an expired one is cleared). */
  current(): ShareSession | null {
    const s = this.read(this.now());
    if (!s) this.save(null);
    return s;
  }

  private save(s: ShareSession | null): void {
    try {
      if (s) this.kv.setItem(LOCATION_SHARE_KEY, JSON.stringify(s));
      else this.kv.removeItem(LOCATION_SHARE_KEY);
    } catch {
      // A device that refuses storage cannot keep a session; sending still works.
    }
  }

  start(input: Omit<Parameters<typeof startSession>[0], 'nowMs'>): ShareSession {
    const s = startSession({ ...input, nowMs: this.now() });
    this.save(s);
    return s;
  }

  /** Build the message and link for the session. Null when there is no fix. */
  async send(session: ShareSession, fix: Fix | null, facts: Omit<SnapshotFacts, 'fix' | 'precision' | 'nowMs' | 'expiresMs'>): Promise<SendResult | null> {
    if (!isValidFix(fix)) return null;
    const payload = buildLocationPayload({
      ...facts,
      fix,
      precision: session.precision,
      nowMs: this.now(),
      expiresMs: Date.parse(session.endsAtISO),
    });
    if (!payload) return null;
    const r = await this.relay.publish(session, payload);
    this.save({ ...session, lastSentISO: new Date(this.now()).toISOString() });
    return { payload, text: buildLocationText(payload, r.ok ? r.url : null), url: r.ok ? r.url : null };
  }

  /** Check the session against the clock and the latest fix. Ends it when due. */
  check(fix: Fix | null): SessionStop {
    const s = this.read(0);
    if (!s) return null;
    const why = sessionStop(s, this.now(), fix);
    if (why) this.stop();
    return why;
  }

  stop(): void {
    const s = this.read(0);
    this.save(null);
    if (s) void this.relay.stop(s);
  }
}
