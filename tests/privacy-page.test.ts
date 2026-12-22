import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// The privacy page must say what the app actually does with the three
// features that arrived after the page was first drafted: the
// Openverse photo finder (a search term leaves the device), the flight
// status lookup (flight number only), and the on device photo
// library scan (nothing uploaded). These pins keep the page from
// silently falling behind the features again.
const privacy = readFileSync('public/privacy.html', 'utf8');
const flat = privacy.replace(/\s+/g, ' ');

describe('the privacy page covers the newer features', () => {
  it('names the Openverse photo finder and what is sent', () => {
    expect(privacy).toContain('Photo finder');
    expect(privacy).toContain('Openverse');
    expect(privacy).toContain("the item's name is sent to Openverse");
  });

  it('names the flight status lookup and its limit', () => {
    expect(privacy).toContain('Flight status');
    expect(privacy).toContain('the flight number is sent to a flight status service');
    expect(privacy).toContain('Never your name or a booking reference');
  });

  it('names the transit timetable downloads and the hosted bucket', () => {
    // S65-2: the services list omitted the transit feeds entirely,
    // including the two cities served from the project's own bucket.
    expect(flat).toContain('Transit timetables');
    expect(flat).toContain('New York City, Boston, Chicago and Helsinki');
    expect(flat).toContain("the project's own hosted bucket on Supabase for Amsterdam and Oslo");
    expect(flat).toContain('Nothing about you is sent beyond the request itself');
  });

  it('names the photo library scan and that it stays on device', () => {
    expect(flat).toContain('Photo library scan');
    expect(flat).toContain('once for a trip');
    expect(flat).toContain('photo library is never uploaded');
  });
});
