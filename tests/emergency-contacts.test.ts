import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/ui/app';
import { Repo } from '../src/services/repo';
import { MemoryStore } from '../src/services/store';
import {
  buildEmergencyContact,
  emergencyContactFromRecord,
  formatEmergencyContact,
  formatEmergencyContacts,
} from '../src/core/emergency-contacts';
import {
  buildFamilyEdition,
  buildPrintEssentials,
  buildSafetyBuddyEdition,
  buildShareItinerary,
  exportsSummaryLines,
  sharePresetSelection,
  type BuddyEditionsInput,
} from '../src/core/editions';
import {
  createEditionShareLink,
  editionPayloadFromLink,
  type EditionShareLink,
} from '../src/core/edition-links';
import { buildSearchIndex } from '../src/core/search';
import { buildWrapped } from '../src/core/wrapped';
import { sanitizeTripForShare } from '../src/core/share';
import { buildTripCalendar } from '../src/services/calendar-export';
import type { Day, EmergencyContact, Item, Trip } from '../src/core/types';
import type { ParseService } from '../src/services/parse';
import type { LocateService, NotifyService } from '../src/services/capabilities';
import type { VaultService } from '../src/services/vault';

// Emergency contacts: the record, the repository, the edition wiring,
// the fail closed validation, and the no leak surfaces. All people and
// numbers here are fictional.

const TRIP: Trip = {
  id: 'trip_test',
  title: 'Andes and Altiplano',
  startDate: '2026-12-29',
  endDate: '2027-01-02',
  destinations: ['Lima'],
  createdBy: 'user_1',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const DAY: Day = {
  id: 'day_1',
  tripId: TRIP.id,
  date: '2026-12-29',
  title: 'Lima arrival',
  note: '',
};

const ITEM: Item = {
  id: 'item_1',
  tripId: TRIP.id,
  dayId: DAY.id,
  kind: 'anchor',
  title: 'Arrive in Lima',
  notes: '',
  startMin: 600,
  endMin: 660,
  durationMin: null,
  leaveByBufferMin: null,
  conditions: null,
  booking: null,
  branchId: null,
  branchOptionId: null,
  status: 'planned',
  sortOrder: 1,
  costAmount: null,
  costCurrency: null,
  createdBy: 'user_1',
  visibility: 'shared',
  createdAtISO: '2026-11-01T00:00:00Z',
};

const ANA: EmergencyContact = {
  id: 'contact_ana',
  tripId: TRIP.id,
  name: 'Ana Ribeiro',
  relationship: 'Sister',
  phone: '+1 520-555-0142',
  email: 'ana@example.com',
  createdBy: 'user_1',
  createdAtISO: '2026-11-28T00:00:00Z',
};

const TOM: EmergencyContact = {
  id: 'contact_tom',
  tripId: TRIP.id,
  name: 'Tom Okafor',
  relationship: '',
  phone: '+1 520-555-0177',
  createdBy: 'user_1',
  createdAtISO: '2026-11-28T00:00:00Z',
};

const ANA_LINE = 'Ana Ribeiro (Sister), +1 520-555-0142, ana@example.com';
const TOM_LINE = 'Tom Okafor, +1 520-555-0177';

function buddyInput(lines: string[]): BuddyEditionsInput {
  return {
    trip: TRIP,
    days: [DAY],
    items: [ITEM],
    checks: [],
    branches: [],
    emergencyContacts: lines,
  };
}

describe('buildEmergencyContact', () => {
  it('trims the fields and keeps a written email', () => {
    const built = buildEmergencyContact({
      tripId: TRIP.id,
      name: '  Ana Ribeiro ',
      relationship: ' Sister ',
      phone: ' +1 520-555-0142 ',
      email: ' ana@example.com ',
      createdBy: 'user_1',
      id: 'contact_ana',
      createdAtISO: '2026-11-28T00:00:00Z',
    });
    expect(built).toEqual(ANA);
  });

  it('omits an unwritten email and stores an empty relationship', () => {
    const built = buildEmergencyContact({
      tripId: TRIP.id,
      name: 'Tom Okafor',
      phone: '+1 520-555-0177',
      email: '  ',
      createdBy: 'user_1',
      id: 'contact_tom',
      createdAtISO: '2026-11-28T00:00:00Z',
    });
    expect(built).toEqual(TOM);
    expect('email' in built).toBe(false);
  });

  it('refuses a contact with no name or no phone number', () => {
    expect(() =>
      buildEmergencyContact({ tripId: TRIP.id, name: ' ', phone: '+1 520-555-0142', createdBy: 'user_1' }),
    ).toThrow();
    expect(() =>
      buildEmergencyContact({ tripId: TRIP.id, name: 'Ana Ribeiro', phone: '', createdBy: 'user_1' }),
    ).toThrow();
  });
});

describe('formatEmergencyContact', () => {
  it('writes the name, the relationship, the phone, and the email on one line', () => {
    expect(formatEmergencyContact(ANA)).toBe(ANA_LINE);
    expect(formatEmergencyContact(TOM)).toBe(TOM_LINE);
  });

  it('formats a list in name order', () => {
    expect(formatEmergencyContacts([TOM, ANA])).toEqual([ANA_LINE, TOM_LINE]);
  });
});

describe('emergencyContactFromRecord', () => {
  it('accepts a well formed record', () => {
    expect(emergencyContactFromRecord(ANA)).toEqual(ANA);
    expect(emergencyContactFromRecord(TOM)).toEqual(TOM);
  });

  it('rejects malformed records: missing phone, empty name, typed email, extra key', () => {
    const { phone: _phone, ...noPhone } = ANA;
    expect(emergencyContactFromRecord(noPhone)).toBeNull();
    expect(emergencyContactFromRecord({ ...ANA, name: '  ' })).toBeNull();
    expect(emergencyContactFromRecord({ ...ANA, email: 42 })).toBeNull();
    expect(emergencyContactFromRecord({ ...ANA, nickname: 'An' })).toBeNull();
    expect(emergencyContactFromRecord(null)).toBeNull();
    expect(emergencyContactFromRecord('Ana Ribeiro')).toBeNull();
  });
});

describe('repo: emergency contacts', () => {
  let store: MemoryStore;
  let repo: Repo;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    repo = new Repo(store);
  });

  it('saves, lists in name order for one trip only, and removes', async () => {
    await repo.saveEmergencyContact(TOM);
    await repo.saveEmergencyContact(ANA);
    await repo.saveEmergencyContact({ ...ANA, id: 'contact_other', tripId: 'trip_other' });
    expect(await repo.listEmergencyContacts(TRIP.id)).toEqual([ANA, TOM]);
    await repo.removeEmergencyContact(ANA.id);
    expect(await repo.listEmergencyContacts(TRIP.id)).toEqual([TOM]);
  });

  it('drops a malformed stored record instead of returning it', async () => {
    await repo.saveEmergencyContact(ANA);
    await store.put('emergencyContacts', {
      id: 'contact_bad',
      tripId: TRIP.id,
      name: 'No Phone',
      relationship: '',
      createdBy: 'user_1',
      createdAtISO: '2026-11-28T00:00:00Z',
    });
    expect(await repo.listEmergencyContacts(TRIP.id)).toEqual([ANA]);
  });
});

describe('edition wiring: a trip with two contacts', () => {
  const lines = formatEmergencyContacts([TOM, ANA]);

  it('the buddy edition carries both contacts', () => {
    const buddy = buildSafetyBuddyEdition(buddyInput(lines));
    expect(buddy.emergencyContacts).toEqual([ANA_LINE, TOM_LINE]);
  });

  it('the exports summary line reports the true count', () => {
    const buddy = buildSafetyBuddyEdition(buddyInput(lines));
    const summary = exportsSummaryLines({ family: null, buddy, print: null });
    expect(summary).toContain(
      'Share with a trusted contact: ready. 0 bookings, 2 emergency contacts.',
    );
  });

  it('print essentials carries both contacts in its header', () => {
    const print = buildPrintEssentials(buddyInput(lines));
    expect(print.header.emergencyContacts).toEqual([ANA_LINE, TOM_LINE]);
  });

  it('the configurable share carries the contacts only when its section is on', () => {
    const buddyShare = buildShareItinerary(buddyInput(lines), sharePresetSelection('buddy'));
    expect(buddyShare.emergencyContacts).toEqual([ANA_LINE, TOM_LINE]);
    const familyShare = buildShareItinerary(buddyInput(lines), sharePresetSelection('family'));
    expect(familyShare.emergencyContacts).toEqual([]);
  });
});

describe('edition live links: contacts ride the buddy payload, validation stays fail closed', () => {
  const identity = {
    id: 'link_buddy',
    token: 'token-link_buddy',
    createdAtISO: '2026-11-28T00:00:00Z',
    createdBy: 'user_1',
  };

  it('a buddy link built from the trip contacts carries both, and reads back', () => {
    const link = createEditionShareLink(buddyInput([ANA_LINE, TOM_LINE]), 'buddy', identity);
    const payload = editionPayloadFromLink(link);
    expect(payload?.edition).toBe('buddy');
    expect(payload && 'emergencyContacts' in payload ? payload.emergencyContacts : null).toEqual([
      ANA_LINE,
      TOM_LINE,
    ]);
  });

  it('a family link carries no contacts', () => {
    const link = createEditionShareLink(buddyInput([ANA_LINE, TOM_LINE]), 'family', {
      ...identity,
      id: 'link_family',
      token: 'token-link_family',
    });
    const payload = editionPayloadFromLink(link);
    expect(payload?.edition).toBe('family');
    expect(JSON.stringify(payload)).not.toContain('Ana Ribeiro');
    expect(JSON.stringify(payload)).not.toContain('520-555');
  });

  it('a payload whose contacts are not plain strings fails closed', () => {
    const link = createEditionShareLink(buddyInput([ANA_LINE, TOM_LINE]), 'buddy', identity);
    const tampered = {
      ...link,
      payload: {
        ...link.payload,
        emergencyContacts: [{ name: 'Ana Ribeiro', phone: '+1 520-555-0142' }],
      },
    } as unknown as EditionShareLink;
    expect(editionPayloadFromLink(tampered)).toBeNull();
    const tamperedNumber = {
      ...link,
      payload: { ...link.payload, emergencyContacts: [42] },
    } as unknown as EditionShareLink;
    expect(editionPayloadFromLink(tamperedNumber)).toBeNull();
  });
});

describe('no leak surfaces', () => {
  it('family edition, calendar file, search index, Wrapped, and the public share carry no contact data', () => {
    const base = { trip: TRIP, days: [DAY], items: [ITEM], checks: [], branches: [] };
    const outputs = [
      JSON.stringify(buildFamilyEdition(base)),
      buildTripCalendar(base),
      JSON.stringify(buildSearchIndex([DAY], [ITEM], [])),
      JSON.stringify(buildWrapped({ trip: TRIP, days: [DAY], items: [ITEM], events: [], checks: [] })),
      JSON.stringify(sanitizeTripForShare(TRIP, [DAY], [ITEM])),
    ];
    for (const out of outputs) {
      expect(out).not.toContain('Ana Ribeiro');
      expect(out).not.toContain('Tom Okafor');
      expect(out).not.toContain('520-555');
      expect(out).not.toContain('ana@example.com');
    }
  });
});

class StubRoot {
  innerHTML = '';
  querySelector(): null {
    return null;
  }
  querySelectorAll(): unknown[] {
    return [];
  }
}

type AppViews = { renderExports(tripId: string): Promise<void> };

async function appSetup(contacts: EmergencyContact[]): Promise<{ root: StubRoot; views: AppViews }> {
  const store = new MemoryStore();
  await store.init();
  const repo = new Repo(store);
  await repo.saveTrip(TRIP);
  await repo.saveDay(DAY);
  await repo.saveItem(ITEM);
  for (const contact of contacts) await repo.saveEmergencyContact(contact);
  const root = new StubRoot();
  const app = new App(
    root as unknown as HTMLElement,
    repo,
    {} as unknown as ParseService,
    {} as unknown as LocateService,
    {} as unknown as NotifyService,
    {} as unknown as VaultService,
  );
  return { root, views: app as unknown as AppViews };
}

describe('exports view: the emergency contacts card and the wired editions', () => {
  it('shows both contacts, the true summary count, and the add form', async () => {
    const { root, views } = await appSetup([TOM, ANA]);
    await views.renderExports(TRIP.id);
    expect(root.innerHTML).toContain('Emergency contacts');
    expect(root.innerHTML).toContain(ANA_LINE.replace(/&/g, '&amp;'));
    expect(root.innerHTML).toContain(TOM_LINE);
    expect(root.innerHTML).toContain('2 emergency contacts');
    expect(root.innerHTML).toContain('data-action="emergency-contact-add"');
    expect(root.innerHTML).toContain('data-action="emergency-contact-remove"');
    expect(root.innerHTML).not.toContain('No emergency contacts yet');
    // The buddy card preview and the print header render the same lines.
    expect(root.innerHTML.match(/Ana Ribeiro/g)).toHaveLength(3);
  });

  it('an empty trip shows the one line empty state and a zero count', async () => {
    const { root, views } = await appSetup([]);
    await views.renderExports(TRIP.id);
    expect(root.innerHTML).toContain(
      'No emergency contacts yet. Add the people someone should call if something goes wrong on this trip.',
    );
    expect(root.innerHTML).toContain('0 emergency contacts');
  });
});

describe('buildEmergencyContact: the phone must be dialable (pass 3, slice 10)', () => {
  const base = { tripId: TRIP.id, name: 'Fictional Friend', createdBy: 'user_1' };

  it('rejects a phone with too few digits to dial', () => {
    expect(() => buildEmergencyContact({ ...base, phone: '123-45' })).toThrow(
      'dialable phone number',
    );
  });

  it('rejects a phone written as words', () => {
    expect(() => buildEmergencyContact({ ...base, phone: 'call the house' })).toThrow(
      'dialable phone number',
    );
  });

  it('rejects a phone carrying letters among the digits', () => {
    expect(() => buildEmergencyContact({ ...base, phone: '+1 520 555 01AB' })).toThrow(
      'dialable phone number',
    );
  });

  it('accepts the written shapes a traveler actually uses', () => {
    for (const phone of ['+1 520 555 0142', '(520) 555-0142', '+44 20 7946 0958', '5550142']) {
      expect(buildEmergencyContact({ ...base, phone }).phone).toBe(phone);
    }
  });
});
