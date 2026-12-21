import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync('src/ui/app.ts', 'utf8');
const css = readFileSync('src/style.css', 'utf8');

describe('stop editor and wallet wiring', () => {
  it('every stop has an Edit button that saves through the undoable path', () => {
    expect(app).toContain('data-action="item-edit"');
    expect(app).toMatch(/action === 'item-edit'[\s\S]{0,7500}saveItemUndoable\(\{ \.\.\.item, title, notes, startMin, endMin, booking \}, 'Stop edited'\)/);
  });
  it('validates a name and an end after the start', () => {
    expect(app).toContain('A stop needs a name.');
    expect(app).toContain('It has to end after it starts.');
  });
  it('the Wallet tab mounts the ticket stack only when passes exist', () => {
    expect(app).toMatch(/walletItemIdsFor\(this\.vault, trip\.id, items, days\)[\s\S]{0,300}ids\.size > 0/);
  });
  it('counts labels keep a 44px hit area', () => {
    expect(css).toMatch(/\.counts-group__label::after\s*\{[^}]*inset:\s*-13px/);
  });
});
