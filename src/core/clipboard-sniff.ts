// Does copied text look like a booking confirmation? Conservative on purpose:
// a quiet "Add this?" hint must never fire on a list, a poem or a chat message.
import { extractReference } from '../parse/tier1';

export interface SniffResult {
  yes: boolean;
  kind?: 'flight' | 'stay' | 'train' | 'ticket' | 'table';
}

const KINDS: [NonNullable<SniffResult['kind']>, RegExp][] = [
  ['flight', /\b(flight|boarding|departs?|departure|terminal|gate)\b/i],
  ['stay', /\b(check-?in|check-?out|nights?|guests?|room|hotel|property)\b/i],
  ['train', /\b(train|platform|coach|carriage|railway)\b/i],
  ['table', /\b(reservation|table for|restaurant|party of)\b/i],
  ['ticket', /\b(e-?ticket|admission|tickets?|entry|order number)\b/i],
];
const CONFIRM = /\b(confirmation|confirmed|booking reference|reservation|itinerary|e-?ticket|order number|booking)\b/i;
const WHEN = /(\b\d{1,2}[:.]\d{2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}\b|\b\d{1,2} (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b\d{4}-\d{2}-\d{2}\b)/i;

export function looksLikeBooking(text: string): SniffResult {
  const t = (text ?? '').trim();
  if (t.length < 80 || t.length > 8000) return { yes: false };
  if (!CONFIRM.test(t) || !WHEN.test(t)) return { yes: false };
  let ref: string | null = null;
  try {
    ref = extractReference(t);
  } catch {
    ref = null;
  }
  const kind = KINDS.find(([, re]) => re.test(t))?.[0];
  if (!ref && !kind) return { yes: false };
  return { yes: true, kind };
}
