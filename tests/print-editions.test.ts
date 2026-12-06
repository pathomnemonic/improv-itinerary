import { describe, expect, it } from 'vitest';
import { printSheetHtml, sectionsForEdition, printPickerHtml } from '../src/ui/print-editions';

const base = {
  tripTitle: 'Trip <one>',
  dates: '2027-05-14 to 2027-05-17',
  documents: ['Passport.pdf'],
  contacts: ['Sam, 555'],
  countries: [{ country: 'Portugal', emergency: [{ label: 'All emergencies', number: '112' }], safetyNotes: ['Watch pockets'], healthNotes: ['Tap water is safe'], embassies: [{ name: 'U.S. Embassy Lisbon', city: 'Lisbon', phone: '+351' }] }],
  bookings: [{ title: 'Flight', when: '2027-05-14', provider: 'Air', reference: 'ABC123', ticketNumber: '' }],
  itineraryHtml: '<p>Day 1</p>',
};

describe('print editions', () => {
  it('maps editions to sections', () => {
    expect(sectionsForEdition('lost')).toEqual(['lost']);
    expect(sectionsForEdition('essentials')).toEqual(['lost', 'bookings']);
    expect(sectionsForEdition('complete')).toHaveLength(4);
    expect(sectionsForEdition('custom', { safety: true })).toEqual(['safety']);
  });
  it('lost sheet carries documents, contacts, emergency and embassy numbers, and the brand', () => {
    const h = printSheetHtml({ ...base, sections: ['lost'] });
    expect(h).toContain('Improv Itinerary');
    expect(h).toContain('Passport.pdf');
    expect(h).toContain('112');
    expect(h).toContain('U.S. Embassy Lisbon');
    expect(h).not.toContain('ABC123');
    expect(h).toContain('Trip &lt;one&gt;');
  });
  it('complete adds bookings, itinerary and safety', () => {
    const h = printSheetHtml({ ...base, sections: sectionsForEdition('complete') });
    expect(h).toContain('ABC123');
    expect(h).toContain('Day 1');
    expect(h).toContain('Watch pockets');
  });
  it('empty pick asks for a section; picker has no clipboard option', () => {
    expect(printSheetHtml({ ...base, sections: [] })).toContain('Tick at least one');
    expect(printPickerHtml('custom', {})).toContain('data-print-section');
    expect(printPickerHtml('lost', {})).not.toMatch(/clipboard|Copy/i);
  });
});
