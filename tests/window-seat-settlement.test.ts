// @vitest-environment jsdom
// Settlement gates for the window seat view build (leg 34): the W4
// projection gate exercised directly against the production module, the
// W6 arc containment check against the real rendered path data, the W8
// timer constant resolved from source, and the W9 mount pins. The
// delivered suites carry W1 to W3, W5, W7 and the rest of W6 and W8.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { arcPoints } from '../src/core/great-circle';
import { project } from '../src/core/globe-projection';
import { mountWindowSeat } from '../src/ui/window-seat';
import { airportByCode } from '../src/data/airports';

describe('W4 projection, direct', () => {
  it('the centre projects to the disc centre, visible', () => {
    const p = project(38.7742, -9.1341, { lat: 38.7742, lon: -9.1341 });
    expect(p.x).toBeCloseTo(0, 10);
    expect(p.y).toBeCloseTo(0, 10);
    expect(p.visible).toBe(true);
  });

  it('a point 90 degrees of longitude away at the centre latitude sits on the disc edge and is visible', () => {
    const p = project(0, 90, { lat: 0, lon: 0 });
    expect(p.x * p.x + p.y * p.y).toBeCloseTo(1, 10);
    expect(p.visible).toBe(true);
  });

  it('a point on the far side is not visible', () => {
    const p = project(0, 180, { lat: 0, lon: 0 });
    expect(p.visible).toBe(false);
    const q = project(-38.7742, 170.8659, { lat: 38.7742, lon: -9.1341 });
    expect(q.visible).toBe(false);
  });

  it('every visible point of a coarse world grid lies in the unit disc', () => {
    const center = { lat: 20, lon: 40 };
    for (let lat = -90; lat <= 90; lat += 5) {
      for (let lon = -180; lon <= 180; lon += 5) {
        const p = project(lat, lon, center);
        if (p.visible) {
          expect(p.x * p.x + p.y * p.y).toBeLessThanOrEqual(1 + 1e-9);
          expect(Math.abs(p.x)).toBeLessThanOrEqual(1 + 1e-9);
          expect(Math.abs(p.y)).toBeLessThanOrEqual(1 + 1e-9);
        }
      }
    }
  });

  it('the centre is the great circle midpoint, pinned on a date line pair', () => {
    const hnd = airportByCode('HND')!;
    const jfk = airportByCode('JFK')!;
    const a = { lat: hnd.lat, lon: hnd.lon };
    const b = { lat: jfk.lat, lon: jfk.lon };
    const pts = arcPoints(a, b, 100);
    const mid = pts[50];
    // The midpoint is across the date line, not near lon 0.
    expect(Math.abs(mid.lon)).toBeGreaterThan(140);
    const pm = project(mid.lat, mid.lon, mid);
    expect(pm.x).toBeCloseTo(0, 10);
    expect(pm.y).toBeCloseTo(0, 10);
    expect(pm.visible).toBe(true);
    // Both endpoints are visible from the arc midpoint centre.
    expect(project(a.lat, a.lon, mid).visible).toBe(true);
    expect(project(b.lat, b.lon, mid).visible).toBe(true);
    // The plain average of the two positions is a different centre and is
    // not what the component uses: it sits near lon 33, far from the arc.
    const avg = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
    expect(Math.abs(avg.lon)).toBeLessThan(90);
  });
});

describe('W6 arc containment, from the rendered path', () => {
  let host: HTMLElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });
  });
  afterEach(() => {
    host.remove();
  });

  it('every arc path coordinate for a long flight lies inside the unit disc', () => {
    const handle = mountWindowSeat(host, {
      fromCode: 'LHR',
      toCode: 'SYD',
      departureUtc: '2027-07-10T06:00:00Z',
      arrivalUtc: '2027-07-11T06:00:00Z',
    });
    const arc = host.querySelector('.window-seat__arc-line');
    expect(arc).not.toBeNull();
    const d = arc!.getAttribute('d') ?? '';
    const nums = d.match(/-?\d+\.\d+/g) ?? [];
    expect(nums.length).toBeGreaterThan(20);
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = parseFloat(nums[i]);
      const y = parseFloat(nums[i + 1]);
      expect(x * x + y * y).toBeLessThanOrEqual(1 + 1e-3);
    }
    handle.destroy();
  });
});

describe('W8 and W9 source pins, resolved', () => {
  it('the component timer constant is at 60 seconds or slower', () => {
    const src = fs.readFileSync(path.resolve('src/ui/window-seat.ts'), 'utf-8');
    const m = src.match(/TIMER_MS\s*=\s*(\d[\d_]*)/);
    expect(m).not.toBeNull();
    expect(parseInt(m![1].replace(/_/g, ''), 10)).toBeGreaterThanOrEqual(60000);
    expect(src).toMatch(/setInterval\([\s\S]*?TIMER_MS\)/);
  });

  it('the module source contains no innerHTML', () => {
    const src = fs.readFileSync(path.resolve('src/ui/window-seat.ts'), 'utf-8');
    expect(src).not.toMatch(/innerHTML/);
  });

  it('each mount call appears exactly once in its file (W9)', () => {
    const wd = fs.readFileSync(path.resolve('src/ui/wallet-deck.ts'), 'utf-8');
    expect(wd.match(/mountWindowSeat\(/g) ?? []).toHaveLength(1);
    expect(wd).toContain('sheet.appendChild(head);');
    const app = fs.readFileSync(path.resolve('src/ui/app.ts'), 'utf-8');
    expect(app.match(/mountWindowSeat\(/g) ?? []).toHaveLength(1);
    expect(app).toContain("import { mountWindowSeat } from './window-seat';");
    // The Today mount is guarded to a flight in progress.
    expect(app).toMatch(/getTime\(\) <= Date\.now\(\) && new Date\(bk\.arrivalUtc\)\.getTime\(\) > Date\.now\(\)/);
  });
});
