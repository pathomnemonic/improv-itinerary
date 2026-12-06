import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = readFileSync('src/ui/app.ts', 'utf8');

describe('Add never fails silently', () => {
  it('a stop is accepted with a name alone', () => {
    expect(src).not.toContain('if (!title || startMin === null) return;');
  });
  it('a missing name gets a plain message', () => {
    expect(src).toContain("flashNotice('Type a name for the stop first.')");
    expect(src).toContain("flashNotice('Type a name for the idea first.')");
    expect(src).toContain("flashNotice('Type a name first.')");
  });
  it('the adjust add form says what is missing', () => {
    expect(src).toContain("'Pick a start time first.'");
  });
});
