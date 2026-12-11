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

  it('names the photo library scan and that it stays on device', () => {
    expect(flat).toContain('Photo library scan');
    expect(flat).toContain('once for a trip');
    expect(flat).toContain('photo library is never uploaded');
  });
});

describe('the privacy page covers Pro purchases and the replan helper', () => {
  it('says who handles payment and what our server receives', () => {
    expect(privacy).toContain('Pro subscription');
    expect(flat).toContain('We never see your card or payment details');
    expect(flat).toContain('transaction identifier (Apple) or purchase token (Google)');
    expect(flat).toContain('Nothing about your trips is sent');
  });

  it('says the replan helper is not active yet and what it would send', () => {
    expect(flat).toContain('this helper is not active yet');
    expect(flat).toContain('Never your name, a booking or a booking reference');
  });

  it('describes in app account deletion, not an email step', () => {
    expect(flat).toContain('Delete my account removes this app');
    expect(flat).not.toContain('email us at the address below and we will delete it');
  });
});
