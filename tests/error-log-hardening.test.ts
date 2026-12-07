import { describe, expect, it } from 'vitest';
import { ErrorLog, ERROR_LOG_KEY, installErrorCapture } from '../src/services/error-log';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('error log hardening', () => {
  it('bounds message and context length', () => {
    const log = new ErrorLog(mem());
    const e = log.record('error', 'x'.repeat(5000), 'c'.repeat(5000));
    expect(e.message.length).toBeLessThanOrEqual(500);
    expect(e.context.length).toBeLessThanOrEqual(200);
  });
  it('collapses a looping error into one counted entry', () => {
    const log = new ErrorLog(mem());
    log.record('error', 'older', 'a');
    for (let i = 0; i < 300; i++) log.record('error', 'loop', 'b');
    const entries = log.entries();
    expect(entries.map((x) => x.message)).toEqual(['older', 'loop']);
    expect(entries[1].count).toBe(300);
  });
  it('drops malformed stored records instead of crashing', () => {
    const s = mem();
    s.setItem(ERROR_LOG_KEY, JSON.stringify({ entries: [{ id: 'a', message: 'm' }, { id: 'b', message: 'm', atISO: 'x', kind: 'error', context: 'c', appVersion: '1' }] }));
    expect(new ErrorLog(s).entries().map((e) => e.id)).toEqual(['b']);
  });
  it('gives distinct ids and files a resource error under error, not crash', () => {
    const log = new ErrorLog(mem());
    const a = log.record('error', 'a', 'c');
    const b = log.record('error', 'b', 'c');
    expect(a.id).not.toBe(b.id);
    let handler: ((e: { error?: unknown; message?: string }) => void) | null = null;
    installErrorCapture(log, {
      addEventListener: (t: string, fn: never) => { if (t === 'error') handler = fn as never; },
      removeEventListener: () => {},
    });
    handler!({ message: 'Script error.' });
    expect(log.entries().pop()?.kind).toBe('error');
  });
});
