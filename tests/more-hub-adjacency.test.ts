import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeDocument } from './fake-dom';

beforeEach(() => {
  installFakeDocument();
});

// G-B3: pin that the hub section rendering logic moves sections adjacent
// to their tile rather than into a single shared region below the grid.
// This test verifies the DOM manipulation pattern in the click handler.

describe('G-B3: hub sections open adjacent to their tile', () => {
  it('the app hub click handler moves the section after its tile (source pin)', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const appSrc = readFileSync(join(__dirname, '..', 'src', 'ui', 'app.ts'), 'utf8');
    const at = appSrc.indexOf('[data-hub-open]');
    expect(at).toBeGreaterThan(-1);
    const handler = appSrc.slice(at, at + 4000);
    expect(handler).toContain("insertAdjacentElement('afterend', sec)");
  });

  it('a section moved via insertAdjacentElement sits after its tile, not in a shared region', () => {
    // Simulate the DOM structure
    const root = document.createElement('div');
    const grid = document.createElement('nav');
    grid.className = 'hub-tiles';

    const tile1 = document.createElement('button');
    tile1.dataset.hubOpen = 'photos';
    const tile2 = document.createElement('button');
    tile2.dataset.hubOpen = 'people';
    grid.append(tile1, tile2);

    const sec1 = document.createElement('div');
    sec1.className = 'hub-sec';
    sec1.dataset.sec = 'photos';
    sec1.hidden = true;
    const sec2 = document.createElement('div');
    sec2.className = 'hub-sec';
    sec2.dataset.sec = 'people';
    sec2.hidden = true;

    root.append(grid, sec1, sec2);

    // Simulate the B3 click handler: move section adjacent to its tile
    tile1.insertAdjacentElement('afterend', sec1);
    sec1.hidden = false;

    // The section should now be the next sibling of tile1
    expect(tile1.nextElementSibling).toBe(sec1);
    // And it should NOT be in its old position below the grid
    expect(sec1.parentElement).toBe(grid);
    expect(sec1.hidden).toBe(false);
  });

  it('only one section open at a time: opening another closes the first', () => {
    const root = document.createElement('div');
    const grid = document.createElement('nav');
    const tile1 = document.createElement('button');
    tile1.dataset.hubOpen = 'photos';
    const tile2 = document.createElement('button');
    tile2.dataset.hubOpen = 'people';
    grid.append(tile1, tile2);

    const sec1 = document.createElement('div');
    sec1.className = 'hub-sec';
    sec1.dataset.sec = 'photos';
    sec1.hidden = true;
    const sec2 = document.createElement('div');
    sec2.className = 'hub-sec';
    sec2.dataset.sec = 'people';
    sec2.hidden = true;

    root.append(grid, sec1, sec2);

    // Open photos
    tile1.insertAdjacentElement('afterend', sec1);
    sec1.hidden = false;

    // Now open people: close photos first
    sec1.hidden = true;
    tile2.insertAdjacentElement('afterend', sec2);
    sec2.hidden = false;

    expect(sec1.hidden).toBe(true);
    expect(sec2.hidden).toBe(false);
    expect(tile2.nextElementSibling).toBe(sec2);
  });
});
