import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('airport leg card', () => {
  it('leaves the Leave by row out when it is unknown instead of printing the word', () => {
    const src = readFileSync(resolve(__dirname, '../src/ui/leg-card.ts'), 'utf-8');
    expect(src).toContain('data.leaveByLine === S.unknown ? null');
    expect(src).not.toContain('rows.push({ label: L.leaveBy');
  });
});
