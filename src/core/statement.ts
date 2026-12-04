// Bank statement CSV import for the Money view: the free path in
// UI-SPEC.md ("Money: bank connections"). No bank connection, no
// aggregator, no network: the traveler exports a statement file from
// their bank and picks it here. This module is pure: it parses the CSV
// text, plans the import against the trip, and builds nothing until the
// traveler confirms the review (the apply step lives in
// src/parse/apply-statement.ts and writes through the repo).
//
// Conventions, stated so the review screen can repeat them honestly:
// - One currency for the whole file, chosen by the traveler at import
//   (defaulting to the trip's first recorded currency). A currency is
//   never guessed per row, and a row's own printed currency symbols are
//   decoration, not data.
// - Amounts are parsed to integer cents by string arithmetic, never by
//   float, so 19.99 is exactly 1999 cents, matching the cents exactness
//   of core/money.ts splits. Stored items carry amountCents / 100 as
//   their costAmount, the model's major unit convention.
// - Spends only. Money in (a credit column entry, a positive signed
//   amount, a CR suffix, a credit type) is reported as a credit and
//   never imported as a spend: a card payment or a refund is not money
//   spent on the trip.
// - Signed single Amount columns follow the common card convention
//   (Chase, Amex and most card exports): negative is a purchase, so the
//   spend is its magnitude. A Transaction Type column, when present,
//   overrides the sign: debit is a spend at its magnitude, credit is
//   money in.
// - Rows dated outside the trip's start and end dates are listed as
//   skipped, never silently imported and never silently dropped.
// - Malformed rows (bad date, bad amount, no description, too few
//   fields) are reported with their file line and a reason. Parsing a
//   damaged file degrades to a report, never a crash.
// - Dedupe key: date plus amount plus currency plus description,
//   normalized, plus an occurrence ordinal for rows sharing that
//   base key in file order. The currency is part of the key because
//   it is chosen per import, not read from the file: reimporting
//   the same file under a corrected currency must not dedupe
//   against the rows stored under the wrong one. It is stored on
//   the imported item's notes (see statementNote), so a re import
//   of the same file finds its own rows and adds nothing, two
//   identical legitimate spends in one file both import, and a hand
//   logged cash spend with the same figures is not a statement row
//   and never suppresses one.

import type { Item } from './types';

// The source marker carried in an imported item's notes. Receipt parses
// and manual cash carry no such marker, so statement spends can always
// be told apart from them.
export const STATEMENT_IMPORT_SOURCE = 'statement-import';

const NOTE_PREFIX = 'Source: statement import';
const KEY_PREFIX = 'Statement key: ';

export function statementDedupeKey(
  date: string,
  amountCents: number,
  description: string,
  currency: string,
): string {
  const desc = description.trim().toLowerCase().replace(/\s+/g, ' ');
  return date + '|' + amountCents + '|' + normalizeCurrency(currency) + '|' + desc;
}

export function statementNote(dedupeKey: string): string {
  return NOTE_PREFIX + '\n' + KEY_PREFIX + dedupeKey;
}

// The dedupe key stored on an item, normalized to the current key
// shape, or null when the item did not come from a statement import.
// Keys stored before the currency joined the key carry no currency
// segment; the item's own stored cost currency supplies it, so an
// old import still dedupes against a re import of its file read in
// that same currency (and only that currency). The description
// segment of an old key is lowercased text, so it can never be
// mistaken for the uppercase currency segment of a current key.
export function statementKeyOf(item: Pick<Item, 'notes' | 'costCurrency'>): string | null {
  if (!item.notes.startsWith(NOTE_PREFIX)) return null;
  for (const line of item.notes.split('\n')) {
    if (!line.startsWith(KEY_PREFIX)) continue;
    const stored = line.slice(KEY_PREFIX.length).trim();
    const currency = item.costCurrency ? normalizeCurrency(item.costCurrency) : '';
    if (currency === '') return stored;
    const hash = stored.indexOf('#');
    const base = hash >= 0 ? stored.slice(0, hash) : stored;
    const suffix = hash >= 0 ? stored.slice(hash) : '';
    const parts = base.split('|');
    if (parts.length >= 3 && parts[2] === currency) return stored;
    // A third segment shaped like a currency code means the key is
    // already in the current format, whatever currency the item
    // carries now: the traveler may have edited the item's currency
    // after import, and splicing the new currency in would corrupt
    // the key into a five segment shape that matches nothing, so the
    // next reimport of the original file would import the row again.
    // The stored currency stands: the original file still dedupes
    // against it, and a reimport under the edited currency still
    // does not, exactly as a corrected currency reimport must not.
    if (parts.length >= 3 && /^[A-Z]{3}$/.test(parts[2])) return stored;
    if (parts.length >= 2) {
      parts.splice(2, 0, currency);
      return parts.join('|') + suffix;
    }
    return stored;
  }
  return null;
}

export function isStatementImport(item: Pick<Item, 'notes' | 'costCurrency'>): boolean {
  return statementKeyOf(item) !== null;
}

// ---------------------------------------------------------------------------
// Amounts and dates
// ---------------------------------------------------------------------------

/**
 * Parse a printed statement amount to signed integer cents, exactly.
 * Named distinctly from the traveler typed amount parser in
 * core/expenses.ts (parseAmountToCents): that one accepts only a plain
 * non negative decimal, this one reads printed bank amounts, and the
 * shared name invited importing the wrong one. Accepts
 * thousands separators (validated: groups of three, so a misplaced
 * separator makes the amount unreadable instead of a larger number),
 * a decimal comma in the European shapes ("1.258,00", "49,99"), a
 * leading or trailing minus, parentheses for negative, an optional
 * currency symbol, and a trailing CR or DR marker (CR reads as money
 * in: positive; DR as money out: negative). A fraction longer than
 * two digits, as three decimal currencies print, rounds to the
 * nearest cent, half up. Returns null for anything that is not a
 * plain amount.
 */
export function parseStatementAmountToCents(raw: string): number | null {
  let text = raw.trim();
  if (text === '') return null;
  let sign = 1;
  const suffix = text.match(/(CR|DR)\s*$/i);
  if (suffix) {
    sign = suffix[1].toUpperCase() === 'DR' ? -1 : 1;
    text = text.slice(0, suffix.index).trim();
  }
  if (text.startsWith('(') && text.endsWith(')')) {
    sign = -1;
    text = text.slice(1, -1).trim();
  }
  if (text.endsWith('-')) {
    sign = -1;
    text = text.slice(0, -1).trim();
  }
  if (text.startsWith('-') || text.startsWith('+')) {
    if (text.startsWith('-')) sign = -1;
    text = text.slice(1).trim();
  }
  text = text.replace(/[$€£¥₹]/g, '').replace(/\s+/g, '');
  const parts = amountParts(text);
  if (parts === null) return null;
  const whole = Number(parts.whole);
  let fracCents = 0;
  if (parts.frac !== '') {
    fracCents = Number(parts.frac.slice(0, 2).padEnd(2, '0'));
    // Digits past the second are a fraction of a cent; a third digit
    // of five or more rounds the cents up (half up on the magnitude,
    // the sign is applied to the rounded total below).
    if (parts.frac.length > 2 && parts.frac[2] >= '5') fracCents += 1;
  }
  const cents = whole * 100 + fracCents;
  if (!Number.isSafeInteger(cents)) return null;
  return sign * cents;
}

// Split a bare amount body (digits, dots and commas only: signs,
// symbols and spaces are already removed) into its whole and
// fractional digit strings, or null when the separators do not form
// a readable amount. Grouping is validated before any separator is
// removed, so a misplaced comma can never silently multiply the
// amount: the decimal comma form "49,99" once read as 4999.00 here
// because every comma was stripped unconditionally.
//
// The reading follows the rule parseMoneyAmount in parse/tier1.ts
// reads printed totals by: the comma is the decimal mark when it
// follows the last dot ("1.258,00" is 1258.00), or when it stands
// with a one or two digit tail and no dot at all ("258,00", "49,99");
// otherwise commas group thousands and the dot is the decimal mark
// ("1,258.00", "1,258"). Where both separators appear, the last one
// printed is the decimal mark and the other must group in threes.
// A fraction may carry more than two digits (three decimal
// currencies print them); the caller rounds it to cents.
function amountParts(text: string): { whole: string; frac: string } | null {
  if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return null;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  // Join a whole part across its grouping separator, validating that
  // the first group carries one to three digits and every later
  // group exactly three.
  const joinGrouped = (wholeText: string, sep: string): string | null => {
    if (!wholeText.includes(sep)) return /^\d+$/.test(wholeText) ? wholeText : null;
    const groups = wholeText.split(sep);
    if (!/^\d{1,3}$/.test(groups[0])) return null;
    for (let i = 1; i < groups.length; i += 1) {
      if (!/^\d{3}$/.test(groups[i])) return null;
    }
    return groups.join('');
  };
  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      const whole = joinGrouped(text.slice(0, lastComma), '.');
      const frac = text.slice(lastComma + 1);
      return whole === null || frac === '' ? null : { whole, frac };
    }
    const whole = joinGrouped(text.slice(0, lastDot), ',');
    const frac = text.slice(lastDot + 1);
    return whole === null || frac === '' ? null : { whole, frac };
  }
  if (lastComma >= 0) {
    const head = text.slice(0, lastComma);
    const tail = text.slice(lastComma + 1);
    const commaCount = text.split(',').length - 1;
    if (commaCount === 1 && tail.length >= 1 && tail.length <= 2) {
      // A bare decimal comma: "49,99", "258,00".
      return /^\d+$/.test(head) ? { whole: head, frac: tail } : null;
    }
    if (commaCount === 1 && tail.length === 3 && head.length > 3) {
      // Too long a head for thousands grouping, so the comma can
      // only be a three decimal mark: "1234,567".
      return { whole: head, frac: tail };
    }
    // Otherwise every comma must be thousands grouping.
    const whole = joinGrouped(text, ',');
    return whole === null ? null : { whole, frac: '' };
  }
  if (lastDot >= 0) {
    if (text.indexOf('.') === lastDot) {
      const whole = text.slice(0, lastDot);
      const frac = text.slice(lastDot + 1);
      return /^\d+$/.test(whole) && frac !== '' ? { whole, frac } : null;
    }
    // Several dots and no comma: European thousands grouping.
    const whole = joinGrouped(text, '.');
    return whole === null ? null : { whole, frac: '' };
  }
  return { whole: text, frac: '' };
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function iso(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  const pad = (n: number): string => String(n).padStart(2, '0');
  return year + '-' + pad(month) + '-' + pad(day);
}

/**
 * Parse a statement date to an ISO yyyy-mm-dd date. Accepts ISO dates,
 * slash and dash dates (a component over 12 settles the order; an
 * ambiguous slash date reads as US month first), and month name dates
 * ("5 Jan 2027", "Jan 5, 2027"). A time of day after the date is
 * ignored. Returns null when the text is not a real calendar date.
 */
export function parseStatementDate(
  raw: string,
  slashOrder: 'MDY' | 'DMY' = 'MDY',
): string | null {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (text === '') return null;
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (match) return iso(Number(match[1]), Number(match[2]), Number(match[3]));
  match = text.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s.*)?$/);
  if (match) return iso(Number(match[1]), Number(match[2]), Number(match[3]));
  match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s.*)?$/);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = Number(match[3]);
    // A component over 12 can only be the day, whichever order the
    // file uses. A date where both could be the month is genuinely
    // ambiguous: the file level convention the caller detected
    // (slashOrder) decides it, month first when nothing detected it.
    if (first > 12) return iso(year, second, first);
    if (second > 12) return iso(year, first, second);
    return slashOrder === 'DMY' ? iso(year, second, first) : iso(year, first, second);
  }
  match = text.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})$/);
  if (match) {
    const month = MONTHS[match[2].slice(0, 3).toLowerCase()];
    return month === undefined ? null : iso(Number(match[3]), month, Number(match[1]));
  }
  match = text.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (match) {
    const month = MONTHS[match[1].slice(0, 3).toLowerCase()];
    return month === undefined ? null : iso(Number(match[3]), month, Number(match[2]));
  }
  return null;
}

// ---------------------------------------------------------------------------
// CSV reading
// ---------------------------------------------------------------------------

// Split CSV text into records of fields. Handles quoted fields with
// embedded commas, quotes (doubled) and newlines, and both LF and CRLF
// endings. A quote only opens a quoted field at the field's start, the
// shape real bank exports use. Each record also carries the 1 based
// physical line it starts on: a quoted field spanning lines makes
// record indexes drift from file lines, and reported line numbers
// must point at the real file. The third return value carries, per
// record, a syntax diagnostic when the record's field boundaries are
// uncertain (a quoted field that never closes, or characters after a
// closing quote): the text still reads, but no caller may treat such
// a record as a clean row.
export function splitCsv(
  text: string,
  delimiter: string,
): { rows: string[][]; lines: number[]; issues: (string | null)[] } {
  const rows: string[][] = [];
  const lines: number[] = [];
  const issues: (string | null)[] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStart = true;
  let quoteClosed = false;
  let rowIssue: string | null = null;
  let line = 1;
  let rowLine = 1;
  const pushField = (): void => {
    row.push(field);
    field = '';
    fieldStart = true;
    quoteClosed = false;
  };
  const pushRow = (): void => {
    pushField();
    rows.push(row);
    lines.push(rowLine);
    issues.push(rowIssue);
    row = [];
    rowIssue = null;
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        if (ch === '\n') line += 1;
        field += ch;
      }
      continue;
    }
    if (ch === '"' && fieldStart && field === '') {
      inQuotes = true;
      fieldStart = false;
      continue;
    }
    if (ch === delimiter) {
      pushField();
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      pushRow();
      line += 1;
      rowLine = line;
      continue;
    }
    if (quoteClosed && rowIssue === null) {
      rowIssue = 'damaged CSV quoting: characters after a closing quote';
    }
    field += ch;
    fieldStart = false;
  }
  if (inQuotes && rowIssue === null) {
    rowIssue = 'damaged CSV quoting: unterminated quoted field';
  }
  if (field !== '' || row.length > 0) pushRow();
  return { rows, lines, issues };
}

function normalizeHeader(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

const DATE_HEADERS = new Set([
  'date', 'transactiondate', 'transdate', 'postingdate', 'posteddate',
  'postdate', 'valuedate', 'transactionday',
]);
const DESCRIPTION_HEADERS = [
  'description', 'merchant', 'merchantname', 'payee', 'name', 'memo',
  'details', 'narrative', 'transactiondescription', 'transaction',
];
const AMOUNT_HEADERS = new Set([
  'amount', 'transactionamount', 'value', 'chargeamount', 'netamount',
]);
const DEBIT_HEADERS = new Set([
  'debit', 'debitamount', 'moneyout', 'paidout', 'withdrawal',
  'withdrawals', 'charge', 'charges', 'amountdebit',
]);
const CREDIT_HEADERS = new Set([
  'credit', 'creditamount', 'moneyin', 'paidin', 'deposit', 'deposits',
  'amountcredit',
]);
const TYPE_HEADERS = new Set(['transactiontype', 'type', 'debitcredit', 'drcr']);

interface ColumnMap {
  date: number;
  description: number;
  amount: number | null;
  debit: number | null;
  credit: number | null;
  type: number | null;
  width: number;
}

function mapColumns(header: string[]): ColumnMap | null {
  const names = header.map(normalizeHeader);
  const find = (set: Set<string>): number => names.findIndex((n) => set.has(n));
  const date = find(DATE_HEADERS);
  if (date < 0) return null;
  let description = -1;
  for (const candidate of DESCRIPTION_HEADERS) {
    const idx = names.indexOf(candidate);
    if (idx >= 0) {
      description = idx;
      break;
    }
  }
  if (description < 0) return null;
  const amount = find(AMOUNT_HEADERS);
  const debit = find(DEBIT_HEADERS);
  const credit = find(CREDIT_HEADERS);
  if (amount < 0 && debit < 0 && credit < 0) return null;
  return {
    date,
    description,
    amount: amount >= 0 ? amount : null,
    debit: debit >= 0 ? debit : null,
    credit: credit >= 0 ? credit : null,
    type: (() => {
      const t = find(TYPE_HEADERS);
      return t >= 0 ? t : null;
    })(),
    width: header.length,
  };
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export interface StatementSpendRow {
  // 1 based line in the file, counting the header as line 1.
  line: number;
  date: string; // ISO date
  description: string;
  // Spend magnitude, always positive integer cents.
  amountCents: number;
  dedupeKey: string;
}

export interface StatementSkippedRow {
  line: number;
  date: string | null;
  description: string;
  amountCents: number | null;
  reason: 'out-of-range' | 'credit' | 'duplicate';
}

export interface StatementMalformedRow {
  line: number;
  raw: string;
  reason: string;
}

export interface ParsedStatement {
  // The currency the traveler chose for this file, normalized. Every
  // spend row in the file is read in this currency.
  currency: string;
  spends: StatementSpendRow[];
  // Money in rows: reported, never imported as spends.
  credits: StatementSkippedRow[];
  malformed: StatementMalformedRow[];
  // Data rows in the file: spends plus credits plus malformed.
  dataRowCount: number;
  // Set when the file cannot be read as a statement at all (no header
  // row naming date, description and amount columns). Every other
  // problem is reported per row instead.
  error: string | null;
}

function normalizeCurrency(code: string): string {
  return code.trim().toUpperCase();
}

// The slash date convention of one statement file, detected from its
// own rows: a slash date with a first component over 12 can only be
// day first, and one with a second component over 12 can only be
// month first. When the file proves day first (and never proves month
// first), every ambiguous row in it reads day first too, so a UK or
// European statement's "05/06/2027" is June 5, not May 6. A file with
// no proof either way, or contradictory proof, keeps the month first
// reading a lone date gets.
function detectSlashOrder(records: string[][], dateColumn: number): 'MDY' | 'DMY' {
  let dayFirst = false;
  let monthFirst = false;
  for (let i = 1; i < records.length; i += 1) {
    const cell = (records[i][dateColumn] ?? '').trim();
    const match = /^(\d{1,2})[/-](\d{1,2})[/-]\d{4}/.exec(cell);
    if (!match) continue;
    if (Number(match[1]) > 12) dayFirst = true;
    if (Number(match[2]) > 12) monthFirst = true;
  }
  return dayFirst && !monthFirst ? 'DMY' : 'MDY';
}

export function parseStatementCsv(text: string, currency: string): ParsedStatement {
  const chosen = normalizeCurrency(currency);
  const failure = (error: string): ParsedStatement => ({
    currency: chosen,
    spends: [],
    credits: [],
    malformed: [],
    dataRowCount: 0,
    error,
  });
  const body = text.replace(/^\uFEFF/, '');
  if (body.trim() === '') return failure('The file is empty.');

  // The delimiter is whichever of comma, semicolon or tab lets the
  // first line name the columns a statement needs.
  let columns: ColumnMap | null = null;
  let records: string[][] = [];
  let recordLines: number[] = [];
  let recordIssues: (string | null)[] = [];
  for (const delimiter of [',', ';', '\t']) {
    const candidate = splitCsv(body, delimiter);
    if (candidate.rows.length === 0) continue;
    const mapped = mapColumns(candidate.rows[0]);
    if (mapped) {
      columns = mapped;
      records = candidate.rows;
      recordLines = candidate.lines;
      recordIssues = candidate.issues;
      break;
    }
    if (records.length === 0) {
      records = candidate.rows;
      recordLines = candidate.lines;
      recordIssues = candidate.issues;
    }
  }
  if (!columns) {
    return failure(
      'No statement header row found: the first line must name a date column, a description column, and an amount column (or debit and credit columns).',
    );
  }
  const slashOrder = detectSlashOrder(records, columns.date);

  const spends: StatementSpendRow[] = [];
  const credits: StatementSkippedRow[] = [];
  const malformed: StatementMalformedRow[] = [];
  let dataRowCount = 0;
  // Occurrence counts per base dedupe key, in file order: the nth row
  // sharing a base key gets ordinal n in its stored key, so two
  // identical legitimate spends both import while a reimport of the
  // same file reproduces the same keys and dedupes cleanly.
  const keyCounts = new Map<string, number>();

  for (let i = 1; i < records.length; i += 1) {
    const fields = records[i];
    const line = recordLines[i] ?? i + 1;
    const raw = fields.join(', ');
    if (fields.every((f) => f.trim() === '')) continue;
    dataRowCount += 1;
    const issue = recordIssues[i] ?? null;
    if (issue !== null) {
      // The record's field boundaries are uncertain, so no field in
      // it can be trusted: report it, never import it as a clean row.
      malformed.push({ line, raw, reason: issue });
      continue;
    }
    if (fields.length < columns.width) {
      malformed.push({ line, raw, reason: 'too few fields for the header row' });
      continue;
    }
    const description = fields[columns.description].trim().replace(/\s+/g, ' ');
    const date = parseStatementDate(fields[columns.date], slashOrder);
    if (date === null) {
      malformed.push({
        line,
        raw,
        reason: 'unreadable date "' + fields[columns.date].trim() + '"',
      });
      continue;
    }
    if (description === '') {
      malformed.push({ line, raw, reason: 'no description' });
      continue;
    }

    // Work out the row's signed movement and whether it is money out.
    let spendCents: number | null = null;
    let creditCents: number | null = null;
    if (columns.debit !== null || columns.credit !== null) {
      const debitText = columns.debit !== null ? fields[columns.debit] : '';
      const creditText = columns.credit !== null ? fields[columns.credit] : '';
      const debitBlank = debitText.trim() === '';
      const creditBlank = creditText.trim() === '';
      const debit = debitBlank ? null : parseStatementAmountToCents(debitText);
      const credit = creditBlank ? null : parseStatementAmountToCents(creditText);
      // A nonblank cell that does not read as an amount is damage,
      // not an empty column: mapping it to null like a blank would
      // let the row proceed on its other column as a clean spend or
      // credit, with the damaged figure silently dropped.
      if (!debitBlank && debit === null) {
        malformed.push({
          line,
          raw,
          reason: 'unreadable debit amount "' + debitText.trim() + '"',
        });
        continue;
      }
      if (!creditBlank && credit === null) {
        malformed.push({
          line,
          raw,
          reason: 'unreadable credit amount "' + creditText.trim() + '"',
        });
        continue;
      }
      if (debit === null && credit === null) {
        malformed.push({ line, raw, reason: 'no readable debit or credit amount' });
        continue;
      }
      // Signs carry meaning in split columns: a negative debit is a
      // reversal of money out, i.e. money in; a negative credit is
      // money clawed back, i.e. a spend. Taking magnitudes of both
      // columns would import a refund reversal as a spend.
      const debitSet = debit !== null && debit !== 0;
      const creditSet = credit !== null && credit !== 0;
      if (debitSet && creditSet) {
        // Both columns carry a value on one row: the file contradicts
        // itself, so the row is reported, never guessed at.
        malformed.push({ line, raw, reason: 'both debit and credit set' });
        continue;
      }
      if (debitSet) {
        if ((debit as number) > 0) spendCents = debit;
        else creditCents = -(debit as number);
      }
      if (creditSet) {
        if ((credit as number) > 0) creditCents = credit;
        else spendCents = -(credit as number);
      }
    } else if (columns.amount !== null) {
      const parsed = parseStatementAmountToCents(fields[columns.amount]);
      if (parsed === null) {
        malformed.push({
          line,
          raw,
          reason: 'unreadable amount "' + fields[columns.amount].trim() + '"',
        });
        continue;
      }
      const typeText =
        columns.type !== null ? fields[columns.type].trim().toLowerCase() : '';
      if (typeText !== '') {
        // Compound card types read by their whole phrase first: a
        // "Credit Card Purchase" is a spend even though it contains
        // "credit", and a "Debit Card Payment" is a spend even though
        // it contains "payment". Only a type with no spend signal at
        // all falls to the money in family.
        const cardPhrase = /(credit|debit) card/.test(typeText);
        const isSpend =
          (cardPhrase && /(purchase|charge|payment)/.test(typeText)) ||
          /(purchase|withdrawal|charge|fee|debit)/.test(typeText);
        if (isSpend) {
          spendCents = Math.abs(parsed);
        } else if (/(credit|deposit|payment|refund|interest)/.test(typeText)) {
          creditCents = Math.abs(parsed);
        }
      }
      if (spendCents === null && creditCents === null) {
        // Signed convention: negative is a purchase, positive is money in.
        if (parsed < 0) spendCents = -parsed;
        else if (parsed > 0) creditCents = parsed;
      }
    }

    if (spendCents !== null && spendCents > 0) {
      const baseKey = statementDedupeKey(date, spendCents, description, chosen);
      const ordinal = keyCounts.get(baseKey) ?? 0;
      keyCounts.set(baseKey, ordinal + 1);
      spends.push({
        line,
        date,
        description,
        amountCents: spendCents,
        dedupeKey: baseKey + '#' + ordinal,
      });
    } else if (creditCents !== null && creditCents > 0) {
      credits.push({
        line,
        date,
        description,
        amountCents: creditCents,
        reason: 'credit',
      });
    } else {
      malformed.push({ line, raw, reason: 'zero amount' });
    }
  }

  return { currency: chosen, spends, credits, malformed, dataRowCount, error: null };
}

// ---------------------------------------------------------------------------
// Planning: range filter and dedupe, the review the traveler confirms
// ---------------------------------------------------------------------------

export interface StatementImportPlan {
  currency: string;
  // Rows the confirm step will save, in file order.
  toImport: StatementSpendRow[];
  duplicates: StatementSkippedRow[];
  outOfRange: StatementSkippedRow[];
  credits: StatementSkippedRow[];
  malformed: StatementMalformedRow[];
  // Every data row in the file.
  rowsFound: number;
  // Sum of toImport, integer cents in the file's currency.
  totalCents: number;
}

export function planStatementImport(
  parsed: ParsedStatement,
  range: { startDate: string; endDate: string },
  existingItems: readonly Pick<Item, 'notes' | 'status' | 'costCurrency'>[],
): StatementImportPlan {
  const seen = new Set<string>();
  for (const item of existingItems) {
    // Dropped statement items stay in seen on purpose: the traveler
    // removed that spend deliberately, and a reimport must report it
    // as a duplicate rather than resurrecting it.
    const key = statementKeyOf(item);
    if (key !== null) seen.add(key);
  }
  const toImport: StatementSpendRow[] = [];
  const duplicates: StatementSkippedRow[] = [];
  const outOfRange: StatementSkippedRow[] = [];
  for (const row of parsed.spends) {
    if (row.date < range.startDate || row.date > range.endDate) {
      outOfRange.push({
        line: row.line,
        date: row.date,
        description: row.description,
        amountCents: row.amountCents,
        reason: 'out-of-range',
      });
      continue;
    }
    if (seen.has(row.dedupeKey)) {
      duplicates.push({
        line: row.line,
        date: row.date,
        description: row.description,
        amountCents: row.amountCents,
        reason: 'duplicate',
      });
      continue;
    }
    seen.add(row.dedupeKey);
    toImport.push(row);
  }
  return {
    currency: parsed.currency,
    toImport,
    duplicates,
    outOfRange,
    credits: parsed.credits,
    malformed: parsed.malformed,
    rowsFound: parsed.dataRowCount,
    totalCents: toImport.reduce((sum, row) => sum + row.amountCents, 0),
  };
}

// ---------------------------------------------------------------------------
// Currency choice
// ---------------------------------------------------------------------------

// The currencies a trip already carries, in the order they first appear
// on its items. The first is the statement import default: the trip's
// first currency. A cost with no currency contributes nothing.
export function tripCurrencies(items: readonly Pick<Item, 'costCurrency'>[]): string[] {
  const out: string[] = [];
  for (const item of items) {
    const code = item.costCurrency ? normalizeCurrency(item.costCurrency) : '';
    if (code !== '' && !out.includes(code)) out.push(code);
  }
  return out;
}

export function defaultStatementCurrency(items: readonly Pick<Item, 'costCurrency'>[]): string {
  return tripCurrencies(items)[0] ?? 'USD';
}

// Plain review lines, for the view and for tests: what was found, what
// will be saved, what was skipped and why, and the exact total.
export function statementReviewLines(plan: StatementImportPlan): string[] {
  const lines: string[] = [];
  lines.push(plan.rowsFound + (plan.rowsFound === 1 ? ' row' : ' rows') + ' found in the file');
  lines.push(
    plan.toImport.length +
      (plan.toImport.length === 1 ? ' spend' : ' spends') +
      ' in the trip dates, totalling ' +
      (plan.totalCents / 100).toFixed(2) +
      ' ' +
      plan.currency,
  );
  if (plan.outOfRange.length > 0) {
    lines.push(
      plan.outOfRange.length +
        (plan.outOfRange.length === 1 ? ' row' : ' rows') +
        ' outside the trip dates, skipped',
    );
  }
  if (plan.duplicates.length > 0) {
    lines.push(
      plan.duplicates.length +
        (plan.duplicates.length === 1 ? ' row' : ' rows') +
        ' already imported, skipped',
    );
  }
  if (plan.credits.length > 0) {
    lines.push(
      plan.credits.length +
        (plan.credits.length === 1 ? ' row is' : ' rows are') +
        ' money in, not a spend, skipped',
    );
  }
  if (plan.malformed.length > 0) {
    lines.push(
      plan.malformed.length +
        (plan.malformed.length === 1 ? ' row' : ' rows') +
        ' could not be read, skipped',
    );
  }
  return lines;
}
