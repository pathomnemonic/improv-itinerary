import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { strings } from '../src/i18n/en';

// G1: Claims gate for corrected and audited en.ts strings.
// Each corrected string is pinned in its strongest mechanical form.
// Negative control: restoring the old wording must fail the pin.

// --- Corrected strings ---

test('connectTitle does not promise account connection', () => {
  // Old wording was "Connect a calendar or email account", which
  // overpromised a Connect capability that does not exist.
  expect(strings.connectTitle).not.toContain('Connect');
  // The corrected wording names the section without a verb that
  // implies a feature.
  expect(strings.connectTitle).toBe('Calendar and email');
});

test('connectNote is honest about current state', () => {
  expect(strings.connectNote).toContain('Not connected yet');
  expect(strings.connectNote).toContain('paste a confirmation');
  expect(strings.connectNote).toContain('import a calendar file');
});

// --- Dead strings are removed ---

test('dead aiPrompt strings are not in the strings object', () => {
  const keys = Object.keys(strings);
  expect(keys).not.toContain('aiPromptTitle');
  expect(keys).not.toContain('aiPromptNote');
  expect(keys).not.toContain('aiPromptCopy');
  expect(keys).not.toContain('aiPromptCopied');
  expect(keys).not.toContain('aiPromptShow');
  expect(keys).not.toContain('aiPromptHide');
});

test('dead ai-prompt handlers are removed from app.ts', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  expect(app).not.toContain('ai-prompt-copy');
  expect(app).not.toContain('ai-prompt-toggle');
  expect(app).not.toContain('#ai-prompt-text');
});

// --- Claim bearing strings that hold: pin their content ---

test('shareNote names every stripped class', () => {
  expect(strings.shareNote).toContain('Prices');
  expect(strings.shareNote).toContain('booking references');
  expect(strings.shareNote).toContain('addresses');
  expect(strings.shareNote).toContain('notes');
  expect(strings.shareNote).toContain('stripped out');
});

test('share sanitizer allowlist excludes cost, notes, addresses, and references', () => {
  const share = readFileSync('src/core/share.ts', 'utf8');
  // The SHARE_ITEM_KEYS allowlist must contain only safe fields.
  expect(share).toContain("'kind'");
  expect(share).toContain("'title'");
  expect(share).toContain("'startMin'");
  expect(share).toContain("'endMin'");
  expect(share).toContain("'fromCity'");
  expect(share).toContain("'toCity'");
  // It must not contain cost, notes, address, or reference fields.
  expect(share).not.toMatch(/SHARE_ITEM_KEYS[^;]*'(?:cost|price|notes|address|reference|booking)'/);
});

test('costHidden claim matches the share sanitizer', () => {
  expect(strings.costHidden).toContain('never appears in the share view');
});

test('icsNote promises nothing is added without acceptance', () => {
  expect(strings.icsNote).toContain('Nothing is added until you accept');
});

test('removeBookingNote says removal never cancels', () => {
  expect(strings.removeBookingNote).toContain('never cancels the booking');
});

test('loadFixture names the Lisbon trip', () => {
  expect(strings.loadFixture).toContain('sample Lisbon trip');
});

test('cloudParseNote is unchanged (deferred)', () => {
  expect(strings.cloudParseNote).toBe(
    'If this device cannot read text you paste here and your Pro subscription is active, that text may be sent to the cloud for a second attempt.',
  );
});
