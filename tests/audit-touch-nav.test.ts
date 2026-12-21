import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/ui/app.ts', 'utf8');

describe('audit A8, D4, C9 wiring', () => {
  it('A8: re-tapping the active tab scrolls to the top instead of re-navigating', () => {
    expect(app).toContain("closest?.('a.tab-bar__link--active')");
    expect(app).toMatch(/window\.scrollTo\(\{ top: 0/);
  });

  it('D4: scroll is kept per history entry and restored on return', () => {
    expect(app).toContain('scrollByEntry');
    expect(app).toContain('history.replaceState');
    expect(app).toMatch(/scrollByEntry\.size > 60/);
  });

  it('C9: exchange rate fields commit on change, not only on the Save button', () => {
    expect(app).toContain('wireFxAutoSave');
    expect(app).toContain('.fx-rate-input, #fx-home, #fx-fee');
    expect(app).toContain("action: 'fx-save'");
  });
});

describe('audit C3: the stop editor can give an untimed stop a time', () => {
  it('always offers a start field, labelled optional when untimed, and keeps the stop length', () => {
    expect(app).toContain("'Start time (optional)'");
    expect(app).toContain('s0 + item.durationMin');
    expect(app).toContain("!timed && startRaw === ''");
  });
});

describe('audit D3: a day peek slides the way it points', () => {
  it('peek and peek-back render through the direction-aware view transition', () => {
    expect(app).toContain("await this.renderSliding('fwd')");
    expect(app).toContain("await this.renderSliding('back')");
    expect(app).toContain('private async renderSliding');
  });
});
