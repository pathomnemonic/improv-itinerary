import { beforeEach, describe, expect, it } from 'vitest';
import type { Day, Item, Trip } from '../src/core/types';
import {
  buildDriverCard,
  buildNowView,
  destinationInfoFor,
  isStreetLevelAddress,
} from '../src/core/now-mode';
import { mount as mountNowScreen, NOW_SCREEN_STRINGS } from '../src/ui/now-screen';
import { FakeElement, findAll, installFakeDocument } from './fake-dom';

// UI phase 2: the Show to driver card and the Now Go card state the
// destination and its available address explicitly. A street address
// is shown as the address; area only data is named as the area, with
// the plain statement that no street address is recorded; and when
// nothing is recorded the card says that too. All data fictional.

const trip: Trip = {
  id: 'trip_1',
  title: 'Fictional Iberia trip',
  startDate: '2027-04-10',
  endDate: '2027-04-10',
  destinations: ['Lisbon'],
  createdBy: 'user_1',
  createdAtISO: '2027-01-01T00:00:00Z',
};
const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2027-04-10', title: 'Lisbon', note: '' };

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: 'Item ' + over.id,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2027-01-01T00:00:00Z',
    ...over,
  };
}

const streetStay = item({
  id: 'item_street_stay',
  kind: 'booking',
  title: 'Hotel Miradouro Fictional',
  startMin: 900,
  endMin: 960,
  booking: {
    subtype: 'hotel',
    provider: 'Fictional Stays',
    reference: 'FH-STREET',
    address: 'Rua Ficticia 9, Lisboa',
    cutoffs: [],
  },
});

const areaStay = item({
  id: 'item_area_stay',
  kind: 'booking',
  title: 'Alfama Rooms Fictional',
  startMin: 900,
  endMin: 960,
  booking: {
    subtype: 'hotel',
    provider: 'Fictional Stays',
    reference: 'FH-AREA',
    address: 'Alfama, Lisbon',
    cutoffs: [],
  },
});

const noAddressStay = item({
  id: 'item_no_address_stay',
  kind: 'booking',
  title: 'Quiet Stay Fictional',
  startMin: 900,
  endMin: 960,
  booking: {
    subtype: 'hotel',
    provider: 'Fictional Stays',
    reference: 'FH-NONE',
    address: '',
    cutoffs: [],
  },
});

const flight = item({
  id: 'item_flight',
  kind: 'booking',
  title: 'Flight to Porto',
  startMin: 660,
  endMin: 780,
  booking: {
    subtype: 'flight',
    provider: 'Fictional Air',
    reference: 'FA-TEST-1',
    address: '',
    cutoffs: [{ label: 'Check in', atISO: '2027-04-10T08:00:00Z' }],
    fromCity: 'Lisbon',
    toCity: 'Porto',
    toCode: 'OPO',
  },
});

const meetingTransfer = item({
  id: 'item_transfer',
  kind: 'booking',
  title: 'Airport transfer Fictional',
  startMin: 660,
  endMin: 720,
  booking: {
    subtype: 'transport',
    provider: 'Fictional Transfers',
    reference: 'FT-TEST-1',
    address: '',
    cutoffs: [],
    arrival: { meetingPoint: 'Arrivals hall, by the coffee stand' },
  },
});

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    length: 0,
  } as Storage;
}

beforeEach(() => {
  (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  installFakeDocument();
});

function buttonByText(root: FakeElement, text: string): FakeElement {
  const found = findAll(root, 'BUTTON').find((b) => b.textContent === text);
  if (!found) throw new Error('no button with text ' + text);
  return found;
}

function openDriverCard(anchor: Item): FakeElement {
  const view = buildNowView({
    trip,
    days: [day],
    items: [anchor],
    now: new Date(2027, 3, 10, 9, 0),
    leaveByMin: 600,
  });
  const container = new FakeElement('div');
  mountNowScreen(container as unknown as HTMLElement, { view });
  buttonByText(container, 'Show to driver').dispatch('click', {});
  return container;
}

describe('street level address test', () => {
  it('classifies numbered and street suffixed addresses as street level, place names as area only', () => {
    expect(isStreetLevelAddress('Rua Ficticia 9, Lisboa')).toBe(true);
    expect(isStreetLevelAddress('221B Baker Street')).toBe(true);
    // A house number in Arabic-Indic digits is still a number.
    expect(isStreetLevelAddress('شارع الملك فهد ١٢، الرياض')).toBe(true);
    expect(isStreetLevelAddress('Alfama, Lisbon')).toBe(false);
    expect(isStreetLevelAddress('London Heathrow')).toBe(false);
    expect(isStreetLevelAddress('Vila Nova de Gaia')).toBe(false);
  });
});

describe('destination info (core)', () => {
  it('a full street address is street level, with no area statement needed', () => {
    const info = destinationInfoFor(streetStay);
    expect(info.address).toBe('Rua Ficticia 9, Lisboa');
    expect(info.streetLevelAddress).toBe(true);
    expect(info.area).toBeNull();
    const card = buildDriverCard(streetStay);
    expect(card?.streetLevelAddress).toBe(true);
    expect(card?.area).toBeNull();
  });

  it('an area only address is named as the area, not as a street address', () => {
    const info = destinationInfoFor(areaStay);
    expect(info.address).toBe('Alfama, Lisbon');
    expect(info.streetLevelAddress).toBe(false);
    expect(info.area).toBe('Alfama, Lisbon');
  });

  it('a flight with no address names its arrival city as the area', () => {
    const info = destinationInfoFor(flight);
    expect(info.address).toBeNull();
    expect(info.streetLevelAddress).toBe(false);
    expect(info.area).toBe('Porto');
  });

  it('a stay with no address and no other data knows no area', () => {
    const info = destinationInfoFor(noAddressStay);
    expect(info.address).toBeNull();
    expect(info.area).toBeNull();
  });

  it('a catalog place anchor names the catalog city as its area', () => {
    const tram = item({ id: 'item_tram', title: 'Tram 28 ride', startMin: 600, endMin: 660 });
    const view = buildNowView({
      trip,
      days: [day],
      items: [tram],
      now: new Date(2027, 3, 10, 9, 0),
    });
    expect(view.nextAnchor?.address).toBeNull();
    expect(view.nextAnchor?.area).toBe('Lisbon');
  });

  it('the stated meeting point rides the destination info and the driver card', () => {
    expect(destinationInfoFor(meetingTransfer).meetingPoint).toBe(
      'Arrivals hall, by the coffee stand',
    );
    expect(buildDriverCard(meetingTransfer)?.meetingPoint).toBe(
      'Arrivals hall, by the coffee stand',
    );
    expect(buildDriverCard(streetStay)?.meetingPoint).toBeNull();
  });
});

describe('driver card destination statement', () => {
  it('with a full address, shows the address and no area only note', () => {
    const container = openDriverCard(streetStay);
    expect(container.textContent).toContain('Rua Ficticia 9, Lisboa');
    expect(container.textContent).not.toContain(NOW_SCREEN_STRINGS.areaOnlyNote);
    expect(container.textContent).not.toContain(NOW_SCREEN_STRINGS.noAddressNote);
  });

  it('with area only data, names the area and says no street address is recorded', () => {
    const container = openDriverCard(areaStay);
    expect(container.textContent).toContain('Alfama, Lisbon');
    expect(container.textContent).toContain(
      'Only the area is known: no street address recorded.',
    );
    const note = findAll(container, 'P').find(
      (p) => p.className === 'now-screen__driver-address-note',
    );
    expect(note?.textContent).toBe('Only the area is known: no street address recorded.');
  });

  it('with no address at all, says plainly that none is recorded', () => {
    const container = openDriverCard(noAddressStay);
    expect(container.textContent).toContain(
      'No street address recorded for this destination.',
    );
  });

  it('a flight names its arrival city as the area, with the area only note', () => {
    const container = openDriverCard(flight);
    expect(container.textContent).toContain('Porto');
    expect(container.textContent).toContain(NOW_SCREEN_STRINGS.areaOnlyNote);
  });

  it('shows the stated meeting point a driver can act on', () => {
    const container = openDriverCard(meetingTransfer);
    expect(container.textContent).toContain(
      'Meeting point: Arrivals hall, by the coffee stand',
    );
  });
});

describe('Now Go destination line', () => {
  function goView(anchor: Item) {
    // Inside the travel window: the suggested mode is Go.
    const view = buildNowView({
      trip,
      days: [day],
      items: [anchor],
      now: new Date(2027, 3, 10, 14, 30),
      leaveByMin: 840,
    });
    expect(view.suggestedMode).toBe('go');
    return view;
  }

  it('carries the full street address, and no area only note', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: goView(streetStay) });
    const address = findAll(container, 'P').find((p) => p.className === 'now-screen__address');
    expect(address?.textContent).toBe('Rua Ficticia 9, Lisboa');
    expect(container.textContent).not.toContain(NOW_SCREEN_STRINGS.areaOnlyNote);
    expect(container.textContent).not.toContain(NOW_SCREEN_STRINGS.noAddressNote);
  });

  it('with area only data, carries the area and the plain area only note', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: goView(areaStay) });
    const address = findAll(container, 'P').find((p) => p.className === 'now-screen__address');
    expect(address?.textContent).toBe('Alfama, Lisbon');
    const note = findAll(container, 'P').find((p) => p.className === 'now-screen__address-note');
    expect(note?.textContent).toBe('Only the area is known: no street address recorded.');
  });

  it('with no address recorded, the destination line says so plainly', () => {
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view: goView(noAddressStay) });
    const note = findAll(container, 'P').find((p) => p.className === 'now-screen__address-note');
    expect(note?.textContent).toBe('No street address recorded for this destination.');
  });

  it('shows the stated meeting point on the Go card', () => {
    const view = buildNowView({
      trip,
      days: [day],
      items: [meetingTransfer],
      now: new Date(2027, 3, 10, 10, 30),
      leaveByMin: 600,
    });
    const container = new FakeElement('div');
    mountNowScreen(container as unknown as HTMLElement, { view });
    const meeting = findAll(container, 'P').find(
      (p) => p.className === 'now-screen__meeting-point',
    );
    expect(meeting?.textContent).toBe('Meeting point: Arrivals hall, by the coffee stand');
  });
});
