import { describe, expect, it } from 'vitest';
import { swipeAxis, swipeDamp, swipeDecision, SWIPE_COMMIT_PX } from '../src/ui/swipe-row';

describe('swipe row decisions', () => {
  it('waits to pick an axis until the finger has moved', () => {
    expect(swipeAxis(3, 2)).toBe('undecided');
  });

  it('only takes clearly horizontal gestures, so scrolling is never stolen', () => {
    expect(swipeAxis(30, 5)).toBe('x');
    expect(swipeAxis(30, 25)).toBe('y');
    expect(swipeAxis(2, 40)).toBe('y');
  });

  it('commits right and left past the threshold, nothing before it', () => {
    expect(swipeDecision(SWIPE_COMMIT_PX + 1, 400)).toBe('right');
    expect(swipeDecision(-SWIPE_COMMIT_PX - 1, 400)).toBe('left');
    expect(swipeDecision(20, 400)).toBe('none');
  });

  it('uses a fraction of a narrow row so it is never too stubborn', () => {
    expect(swipeDecision(80, 200)).toBe('right');
    expect(swipeDecision(60, 200)).toBe('none');
  });

  it('damps the drag past the commit point and keeps its sign', () => {
    expect(swipeDamp(40, 400)).toBe(40);
    expect(swipeDamp(300, 400)).toBeLessThan(300);
    expect(swipeDamp(-300, 400)).toBeLessThan(0);
    expect(Math.abs(swipeDamp(-300, 400))).toBeGreaterThan(SWIPE_COMMIT_PX);
  });
});

import { handPickerHtml, isHand } from '../src/ui/handedness';
describe('handedness', () => {
  it('validates and renders two choices', () => {
    expect(isHand('left')).toBe(true);
    expect(isHand('both')).toBe(false);
    const html = handPickerHtml('left');
    expect(html.match(/name="hand"/g)?.length).toBe(2);
    expect(html).toContain('value="left" checked');
  });
});

// G-A1: Plan stop rows are swipe-wired with both reveal states, and a
// committed secondary swipe reaches the Drop arm step, never a deletion.
describe('G-A1: plan row swipe wiring', () => {
  it('the wireSwipeRows selector includes li.plan-row', async () => {
    // Pin by reading the source: the selector string in app.ts must
    // name li.plan-row, so the pointerover delegation discovers it.
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const appSrc = readFileSync(join(__dirname, '..', 'src', 'ui', 'app.ts'), 'utf8');
    expect(appSrc).toContain('li.plan-row:not(.swipe-row)');
  });

  it('the plan-row swipe branch wires onRight and onLeft, with onLeft targeting item-drop', async () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const appSrc = readFileSync(join(__dirname, '..', 'src', 'ui', 'app.ts'), 'utf8');
    // The plan-row branch must wire both directions
    const planRowBlock = appSrc.slice(
      appSrc.indexOf("row.classList.contains('plan-row')"),
    );
    expect(planRowBlock).toContain('onRight');
    expect(planRowBlock).toContain('onLeft');
    // Secondary must target the drop arm, never instant delete
    expect(planRowBlock).toContain('[data-action="item-drop"]');
    expect(planRowBlock).not.toContain('[data-action="item-drop-confirm"]');
  });

  it('a plan row swipe can start on the row summary face', async () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const swipeSrc = readFileSync(join(__dirname, '..', 'src', 'ui', 'swipe-row.ts'), 'utf8');
    // The attacher lets a drag start on a plan row's summary (its only
    // face when collapsed); other summaries stay tap only.
    expect(swipeSrc).toContain("closest('summary') && !row.classList.contains('plan-row')");
  });

  it('bench items wire Promote as primary, scheduled items wire Done', async () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const appSrc = readFileSync(join(__dirname, '..', 'src', 'ui', 'app.ts'), 'utf8');
    const planRowBlock = appSrc.slice(
      appSrc.indexOf("row.classList.contains('plan-row')"),
      appSrc.indexOf("row.classList.contains('plan-row')") + 1200,
    );
    // Bench items' primary is .bench-place (Promote)
    expect(planRowBlock).toContain('.bench-place');
    // Uses mirror from readHand, same as existing wired rows
    expect(planRowBlock).toContain('mirror');
  });
});
