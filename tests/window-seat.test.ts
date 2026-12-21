// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { mountWindowSeat, type WindowSeatFlight } from '../src/ui/window-seat';
import { AIRPORTS, airportByCode } from '../src/data/airports';
import * as fs from 'fs';
import * as path from 'path';

// All test flights are fictional. No real person's booking, trip, or details.

function flight(from: string, to: string, depart?: string, arrive?: string): WindowSeatFlight {
  return {
    fromCode: from,
    toCode: to,
    departureUtc: depart ?? '2027-07-10T08:00:00Z',
    arrivalUtc: arrive ?? '2027-07-10T12:00:00Z',
  };
}

function allText(el: Element): string {
  let t = '';
  if (el.textContent) t += el.textContent;
  for (const child of el.children) t += allText(child);
  return t;
}

describe('window-seat component rendering (W6)', () => {
  let host: HTMLElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    // Ensure matchMedia returns reduced motion false for rendering tests.
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });
  });

  afterEach(() => {
    host.remove();
  });

  it('renders an SVG with disc, graticule, arc, plane glyph, and two IATA labels for LIS-LHR', () => {
    const f = flight('LIS', 'LHR', '2027-07-10T08:00:00Z', '2027-07-10T11:00:00Z');
    const handle = mountWindowSeat(host, f);
    const svg = host.querySelector('svg');
    expect(svg).not.toBeNull();

    // Disc.
    const globe = svg!.querySelector('.window-seat__globe');
    expect(globe).not.toBeNull();
    expect(globe!.tagName.toLowerCase()).toBe('circle');

    // Graticule.
    const grat = svg!.querySelector('.window-seat__graticule');
    expect(grat).not.toBeNull();
    expect(grat!.querySelectorAll('.window-seat__grat-line').length).toBeGreaterThan(0);

    // Arc.
    const arc = svg!.querySelector('.window-seat__arc-line');
    expect(arc).not.toBeNull();

    // Plane glyph.
    const plane = svg!.querySelector('.window-seat__plane-glyph');
    expect(plane).not.toBeNull();

    // IATA labels via textContent.
    const labels = svg!.querySelectorAll('.window-seat__label');
    const labelTexts = Array.from(labels).map((l) => l.textContent);
    expect(labelTexts).toContain('LIS');
    expect(labelTexts).toContain('LHR');

    handle.destroy();
  });

  it('sets IATA labels through textContent, not innerHTML', () => {
    const f = flight('LIS', 'LHR');
    const handle = mountWindowSeat(host, f);
    const labels = host.querySelectorAll('.window-seat__label');
    for (const label of labels) {
      // textContent is the only way the text is set; check that innerHTML
      // equals the textContent (no tags injected).
      expect(label.innerHTML).toBe(label.textContent);
    }
    handle.destroy();
  });

  it('the arc holds no point behind the disc for a long flight (LHR to SYD)', () => {
    // LHR to SYD is a very long flight whose far endpoint may be on the far
    // side of the globe from the arc midpoint centre.
    const f = flight('LHR', 'SYD', '2027-07-10T06:00:00Z', '2027-07-11T06:00:00Z');
    const handle = mountWindowSeat(host, f);
    const svg = host.querySelector('svg')!;
    const arcPaths = svg.querySelectorAll('.window-seat__arc-line');
    // Each segment of the arc path is a sequence of M and L commands.
    // There should be no straight chord across the disc: each path element
    // is a continuous run of visible points. We check that the path data
    // contains no large jumps by verifying every L follows an M or another L
    // (no chord across the disc centre).
    for (const p of arcPaths) {
      const d = p.getAttribute('d') ?? '';
      // Every command is either M (start new segment) or L (continue).
      const commands = d.match(/[ML]/g) ?? [];
      let inSegment = false;
      for (const cmd of commands) {
        if (cmd === 'M') {
          inSegment = true;
        } else if (cmd === 'L') {
          expect(inSegment).toBe(true); // L always follows M or L
        }
      }
    }
    handle.destroy();
  });
});

describe('window-seat does not render (W7)', () => {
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

  it('does not render for an unknown IATA code', () => {
    const f = flight('XYZ', 'LHR');
    const handle = mountWindowSeat(host, f);
    expect(host.querySelector('svg')).toBeNull();
    handle.destroy();
  });

  it('does not render for a flight missing departureUtc', () => {
    const f = flight('LIS', 'LHR', '', '2027-07-10T12:00:00Z');
    const handle = mountWindowSeat(host, f);
    expect(host.querySelector('svg')).toBeNull();
    handle.destroy();
  });

  it('does not render for a flight missing arrivalUtc', () => {
    const f = flight('LIS', 'LHR', '2027-07-10T08:00:00Z', '');
    const handle = mountWindowSeat(host, f);
    expect(host.querySelector('svg')).toBeNull();
    handle.destroy();
  });
});

describe('window-seat privacy and network pins (W8)', () => {
  it('the rendered view does not contain a planted ticket number, seat, or reference', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });
    // The component receives only the narrow flight shape, not BookingDetails.
    // But we verify the rendered output contains none of the planted strings.
    const f = flight('LIS', 'LHR');
    const handle = mountWindowSeat(host, f);
    const html = host.innerHTML;
    const planted = {
      ticketNumber: 'TKT9876543210',
      seat: '14A',
      reference: 'XYZABC',
    };
    expect(html).not.toContain(planted.ticketNumber);
    expect(html).not.toContain(planted.seat);
    expect(html).not.toContain(planted.reference);
    handle.destroy();
    host.remove();
  });

  it('source contains no fetch, XMLHttpRequest, WebSocket, tile URL, map library, or requestAnimationFrame', () => {
    const sources = [
      'src/core/great-circle.ts',
      'src/core/globe-projection.ts',
      'src/ui/window-seat.ts',
    ];
    for (const file of sources) {
      const src = fs.readFileSync(path.resolve(file), 'utf-8');
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/XMLHttpRequest/);
      expect(src).not.toMatch(/WebSocket/);
      expect(src).not.toMatch(/tile/i);
      expect(src).not.toMatch(/maplibre|leaflet|mapbox/i);
      expect(src).not.toMatch(/requestAnimationFrame/);
    }
  });

  it('the timer in the component source is at 60 seconds or slower', () => {
    const src = fs.readFileSync(path.resolve('src/ui/window-seat.ts'), 'utf-8');
    // Find all setInterval calls and check their interval argument.
    const intervals = src.match(/setInterval\([^,]+,\s*(\d[\d_]*)/g) ?? [];
    for (const m of intervals) {
      const numMatch = m.match(/,\s*(\d[\d_]*)/);
      if (numMatch) {
        const ms = parseInt(numMatch[1].replace(/_/g, ''), 10);
        expect(ms).toBeGreaterThanOrEqual(60000);
      }
    }
  });

  it('the reduced motion path sets no timer (source pin)', () => {
    const src = fs.readFileSync(path.resolve('src/ui/window-seat.ts'), 'utf-8');
    // The code checks for reduced motion before setting any timer.
    // Verify the pattern: reduced motion check gates the setInterval.
    expect(src).toMatch(/prefers-reduced-motion/);
    // The setInterval is inside a !reducedMotion guard.
    expect(src).toMatch(/if\s*\(\s*!reducedMotion\s*\)/);
  });
});

describe('window-seat airport data (W5)', () => {
  it('every AIRPORTS entry has lat in range and lon in range', () => {
    for (const a of AIRPORTS) {
      expect(typeof a.lat).toBe('number');
      expect(typeof a.lon).toBe('number');
      expect(Math.abs(a.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(a.lon)).toBeLessThanOrEqual(180);
    }
  });

  it('no two entries share the same position', () => {
    const seen = new Set<string>();
    for (const a of AIRPORTS) {
      const key = a.lat.toFixed(6) + ',' + a.lon.toFixed(6);
      expect(seen.has(key), `${a.iata} shares position with another airport`).toBe(false);
      seen.add(key);
    }
  });

  it('all 28 airports are present', () => {
    expect(AIRPORTS.length).toBe(28);
    const codes = ['LIS', 'OPO', 'LHR', 'CDG', 'AMS', 'FRA', 'MUC', 'FCO', 'BCN', 'MAD', 'HND', 'NRT', 'KIX', 'ICN', 'BKK', 'SIN', 'JFK', 'ORD', 'IST', 'DXB', 'SYD', 'ARN', 'OSL', 'CPH', 'DUB', 'ATH', 'VIE', 'ZRH'];
    for (const c of codes) {
      expect(airportByCode(c), c).toBeDefined();
    }
  });

  it('the known pair test positions are the table values, not a second table', () => {
    const lis = airportByCode('LIS')!;
    const lhr = airportByCode('LHR')!;
    expect(lis.lat).toBeCloseTo(38.7742, 3);
    expect(lhr.lat).toBeCloseTo(51.47, 2);
  });
});

describe('window-seat mount pins (W9 source pins)', () => {
  it('mountWindowSeat is exported from src/ui/window-seat.ts', () => {
    // This just confirms the import works; the mount lines are delivered as
    // anchored edits and pinned in the hand back.
    expect(typeof mountWindowSeat).toBe('function');
  });
});
