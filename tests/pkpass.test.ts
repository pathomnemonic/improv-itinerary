import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { parseBcbp, readPkpass } from '../src/parse/pkpass';

function zipOf(name: string, content: string, deflate: boolean): Uint8Array {
  const data = Buffer.from(content);
  const comp = deflate ? deflateRawSync(data) : data;
  const nameB = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(deflate ? 8 : 0, 8);
  local.writeUInt32LE(comp.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameB.length, 26);
  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(deflate ? 8 : 0, 10);
  cd.writeUInt32LE(comp.length, 20);
  cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(nameB.length, 28);
  cd.writeUInt32LE(0, 42);
  const localPart = Buffer.concat([local, nameB, comp]);
  const cdPart = Buffer.concat([cd, nameB]);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cdPart.length, 12);
  eocd.writeUInt32LE(localPart.length, 16);
  return new Uint8Array(Buffer.concat([localPart, cdPart, eocd]));
}

// IATA BCBP, one leg: name, E ticket flag, PNR, LIS to OPO, carrier, flight, date, class, seat, sequence.
const bcbp = 'M1' + 'SAMPLE/TRAVELER'.padEnd(20) + 'E' + 'ABC123 ' + 'LIS' + 'OPO' + 'AB ' + '0123 ' + '134' + 'Y' + '012A' + '0001' + ' 100';

describe('reading a wallet pass', () => {
  it('reads the boarding pass barcode', () => {
    expect(parseBcbp(bcbp)).toEqual({ reference: 'ABC123', fromCode: 'LIS', toCode: 'OPO', carrier: 'AB', flightNumber: '123', seat: '12A' });
    expect(parseBcbp('nope')).toBeNull();
  });
  it('turns a flight pass into a flight draft, stored or deflated', async () => {
    const pass = JSON.stringify({
      organizationName: 'Sample Air',
      relevantDate: '2027-05-14T10:30:00+01:00',
      barcodes: [{ message: bcbp }],
      boardingPass: { primaryFields: [{ key: 'origin', label: 'LISBON', value: 'LIS' }, { key: 'destination', label: 'PORTO', value: 'OPO' }], auxiliaryFields: [{ key: 'terminal', value: '1' }] },
    });
    for (const deflate of [false, true]) {
      const [f] = await readPkpass(zipOf('pass.json', pass, deflate));
      expect(f).toMatchObject({ kind: 'flight', flightNumber: 'AB123', fromCode: 'LIS', toCode: 'OPO', fromCity: 'LISBON', dateIso: '2027-05-14', departMin: 630, reference: 'ABC123', terminal: '1', departureUtc: '2027-05-14T09:30:00.000Z' });
    }
  });
  it('turns an event ticket into an event draft', async () => {
    const pass = JSON.stringify({ organizationName: 'Sample Tickets', serialNumber: 'S-1', relevantDate: '2027-05-15T20:00:00+01:00', eventTicket: { primaryFields: [{ key: 'event', value: 'Fado night' }], secondaryFields: [{ key: 'venue', value: 'Casa Sample' }, { key: 'seat', value: '4' }] } });
    const [e] = await readPkpass(zipOf('pass.json', pass, true));
    expect(e).toMatchObject({ kind: 'event', title: 'Fado night', venue: 'Casa Sample', startMin: 1200, seat: '4', reference: 'S-1' });
  });
  it('gives nothing for a damaged zip, a missing pass.json or a coupon', async () => {
    expect(await readPkpass(new Uint8Array([1, 2, 3]))).toEqual([]);
    expect(await readPkpass(zipOf('other.json', '{}', false))).toEqual([]);
    expect(await readPkpass(zipOf('pass.json', JSON.stringify({ coupon: {} }), false))).toEqual([]);
  });
});
