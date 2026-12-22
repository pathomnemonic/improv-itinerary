// Reads an Apple Wallet pass (.pkpass) into a booking draft for the same
// review screen a pasted confirmation goes to. A pkpass is a zip holding
// pass.json; airlines and ticket sellers issue one with the real barcode, so
// this is the most reliable source of flight and event details there is.
// A flight's barcode is read as an IATA boarding pass (BCBP) first, the pass
// fields second. Nothing is stored until the traveler confirms the review.
// Pure apart from the zip's inflate step (the platform's DecompressionStream).

import type { ParsedBooking, ParsedEvent, ParsedFlight } from './tier1';
import { CARRIER_NAMES } from './tier1';
import { getErrorLog } from '../services/error-log';

interface PassField {
  key?: string;
  label?: string;
  value?: unknown;
}

interface PassJson {
  organizationName?: string;
  description?: string;
  serialNumber?: string;
  relevantDate?: string;
  barcode?: { message?: string };
  barcodes?: { message?: string }[];
  boardingPass?: Record<string, unknown>;
  eventTicket?: Record<string, unknown>;
}

const FIELD_GROUPS = ['headerFields', 'primaryFields', 'secondaryFields', 'auxiliaryFields', 'backFields'];

/** Finds one file in a zip and returns its bytes (stored or deflated). */
export async function unzipEntry(zip: Uint8Array, name: string): Promise<Uint8Array | null> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  for (let n = 0; n < count && p + 46 <= zip.length; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) return null;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const entryName = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + nameLen));
    if (entryName === name) {
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const data = zip.subarray(start, start + compSize);
      if (method === 0) return data.slice();
      if (method !== 8) return null;
      const stream = new Blob([data.slice().buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function fieldsOf(section: Record<string, unknown> | undefined): PassField[] {
  if (!section) return [];
  return FIELD_GROUPS.flatMap((g) => (Array.isArray(section[g]) ? (section[g] as PassField[]) : []));
}

function pick(fields: PassField[], ...keys: string[]): PassField | undefined {
  return fields.find((f) => f.key && keys.includes(f.key.toLowerCase()));
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

/** An IATA boarding pass barcode (BCBP), first leg. */
export function parseBcbp(message: string): { reference: string; fromCode: string; toCode: string; carrier: string; flightNumber: string; seat: string } | null {
  if (!/^M\d/.test(message) || message.length < 52) return null;
  const f = (a: number, b: number): string => message.slice(a, b).trim();
  const fromCode = f(30, 33);
  const toCode = f(33, 36);
  const carrier = f(36, 39);
  if (!/^[A-Z]{3}$/.test(fromCode) || !/^[A-Z]{3}$/.test(toCode) || !/^[A-Z0-9]{2,3}$/.test(carrier)) return null;
  return { reference: f(23, 30), fromCode, toCode, carrier, flightNumber: f(39, 44).replace(/^0+/, ''), seat: f(48, 52).replace(/^0+/, '') };
}

function localParts(iso: string): { dateIso: string; min: number } | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(iso);
  return m ? { dateIso: m[1], min: Number(m[2]) * 60 + Number(m[3]) } : null;
}

export function passToBookings(pass: PassJson): ParsedBooking[] {
  const when = pass.relevantDate ? localParts(pass.relevantDate) : null;
  const barcode = pass.barcodes?.[0]?.message ?? pass.barcode?.message ?? '';
  if (pass.boardingPass) {
    const fields = fieldsOf(pass.boardingPass);
    const bcbp = parseBcbp(barcode);
    const origin = pick(fields, 'origin', 'departure', 'from');
    const dest = pick(fields, 'destination', 'arrival', 'to');
    const flightField = pick(fields, 'flight', 'flightnumber', 'flight-number');
    const fromCode = bcbp?.fromCode ?? str(origin?.value).toUpperCase().slice(0, 3);
    const toCode = bcbp?.toCode ?? str(dest?.value).toUpperCase().slice(0, 3);
    let carrier = bcbp?.carrier ?? '';
    let flightNumber = bcbp?.flightNumber ?? '';
    const printed = str(flightField?.value).replace(/\s+/g, '');
    const m = /^([A-Z0-9]{2})(\d{1,4})$/.exec(printed);
    if (m) {
      carrier = carrier || m[1];
      flightNumber = flightNumber || m[2];
    }
    if (!fromCode || !toCode || !carrier || !flightNumber || !when) return [];
    const flight: ParsedFlight = {
      kind: 'flight',
      carrier,
      carrierName: CARRIER_NAMES[carrier] ?? pass.organizationName ?? carrier,
      flightNumber: carrier + flightNumber,
      fromCode,
      toCode,
      fromCity: str(origin?.label) && str(origin?.label).toUpperCase() !== fromCode ? str(origin?.label) : fromCode,
      toCity: str(dest?.label) && str(dest?.label).toUpperCase() !== toCode ? str(dest?.label) : toCode,
      dateIso: when.dateIso,
      departMin: when.min,
      arriveMin: when.min,
      arriveDateIso: when.dateIso,
      terminal: str(pick(fields, 'terminal')?.value),
      reference: bcbp?.reference || str(pick(fields, 'confirmation', 'pnr', 'bookingreference', 'record-locator', 'confirmationcode')?.value),
      departureUtc: pass.relevantDate && /Z|[+-]\d{2}:?\d{2}$/.test(pass.relevantDate) ? new Date(pass.relevantDate).toISOString() : null,
      arrivalUtc: null,
    };
    return [flight];
  }
  if (pass.eventTicket && when) {
    const fields = fieldsOf(pass.eventTicket);
    const title = str(pick(fields, 'event', 'name', 'title')?.value) || str(pass.description);
    if (!title) return [];
    const event: ParsedEvent = {
      kind: 'event',
      title,
      venue: str(pick(fields, 'venue', 'location')?.value),
      provider: str(pass.organizationName),
      dateIso: when.dateIso,
      startMin: when.min,
      endMin: null,
      doorsMin: null,
      section: str(pick(fields, 'section', 'sec')?.value),
      row: str(pick(fields, 'row')?.value),
      seat: str(pick(fields, 'seat')?.value),
      reference: str(pass.serialNumber),
    };
    return [event];
  }
  return [];
}

/** A .pkpass file's bytes into booking drafts; empty when it holds no flight or event. */
export async function readPkpass(bytes: Uint8Array): Promise<ParsedBooking[]> {
  try {
    const raw = await unzipEntry(bytes, 'pass.json');
    if (!raw) return [];
    return passToBookings(JSON.parse(new TextDecoder().decode(raw)) as PassJson);
  } catch (err) {
    // A pass that cannot be read still returns nothing, but the
    // failure leaves its reason in the error log, so a corrupt file
    // can be told from a readable pass with nothing in it.
    getErrorLog().record('error', err, 'pkpass readPkpass');
    return [];
  }
}
