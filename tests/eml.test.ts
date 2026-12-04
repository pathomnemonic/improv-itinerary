import { describe, expect, it } from 'vitest';
import { decodeHeader, emlToText, looksLikeEml } from '../src/parse/eml';

const plain = [
  'From: =?utf-8?B?U2FtcGxlIEFpcmxpbmVz?= <noreply@air.test>',
  'Subject: Your booking SAMPLE1',
  'Date: Mon, 3 May 2027 10:00:00 +0000',
  'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=utf-8',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  'Flight AB123 Lisbon =E2=86=92 Porto=',
  ' on 14 May.',
].join('\r\n');

describe('reading a saved email', () => {
  it('recognises an email and decodes headers and quoted printable', () => {
    expect(looksLikeEml(plain)).toBe(true);
    expect(looksLikeEml('{"trip":{}}')).toBe(false);
    expect(decodeHeader('=?utf-8?B?U2FtcGxlIEFpcmxpbmVz?=')).toBe('Sample Airlines');
    const t = emlToText(plain);
    expect(t).toContain('From: Sample Airlines <noreply@air.test>');
    expect(t).toContain('Subject: Your booking SAMPLE1');
    expect(t).toContain('Flight AB123 Lisbon → Porto on 14 May.');
  });
  it('prefers the plain part, falls back to html, skips attachments', () => {
    const multi = [
      'Subject: Hotel',
      'Content-Type: multipart/alternative; boundary="b1"',
      '',
      '--b1',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Check in <b>2 June</b></p>',
      '--b1--',
    ].join('\n');
    expect(emlToText(multi)).toContain('Check in 2 June');
    const both = [
      'Subject: X',
      'Content-Type: multipart/mixed; boundary="m"',
      '',
      '--m',
      'Content-Type: text/plain',
      '',
      'Plain wins',
      '--m',
      'Content-Type: text/html',
      '',
      '<p>Html loses</p>',
      '--m',
      'Content-Type: text/plain',
      'Content-Disposition: attachment; filename=a.txt',
      '',
      'ATTACHED',
      '--m--',
    ].join('\n');
    const t = emlToText(both);
    expect(t).toContain('Plain wins');
    expect(t).not.toContain('Html loses');
    expect(t).not.toContain('ATTACHED');
  });
});
