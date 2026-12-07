import { describe, expect, it } from 'vitest';
import { FakeElement, installFakeDocument } from './fake-dom';
import { hydrateVoices, voiceNoteHtml, MASCOT_POSES } from '../src/ui/mascot';

describe('voice note', () => {
  it('carries the words and a pose placeholder, and keeps role status', () => {
    const html = voiceNoteHtml('waiting', '<p>Hello there</p>', 'peek-banner');
    expect(html).toContain('role="status"');
    expect(html).toContain('data-voice-pose="waiting"');
    expect(html).toContain('<p>Hello there</p>');
    expect(html).toContain('voice-note peek-banner');
  });
  it('hides the figure from assistive tech so the words carry the message', () => {
    expect(voiceNoteHtml('ready', '<p>x</p>')).toContain('aria-hidden="true"');
  });
  it('hydrate fills each placeholder once and tolerates an unknown pose', () => {
    installFakeDocument();
    expect(MASCOT_POSES).toContain('waiting');
    const mk = (pose: string) => {
      const el = new FakeElement('span');
      el.dataset = { voicePose: pose };
      return el;
    };
    const arts = [mk('waiting'), mk('nonsense')];
    const root = { querySelectorAll: () => arts } as never;
    hydrateVoices(root);
    arts.forEach((a) => expect(a.children.length).toBeGreaterThan(0));
    const before = arts[0].children[0];
    hydrateVoices(root);
    expect(arts[0].children[0]).toBe(before);
  });
});
