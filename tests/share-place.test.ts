import { describe, expect, it } from 'vitest';
import { placeIdeaFromShare } from '../src/parse/share-place';

const c = (title: string, text: string, url: string) => ({ title, text, url });

describe('a shared place link as an idea', () => {
  it('uses the title and keeps the map link', () => {
    expect(placeIdeaFromShare(c('Sample Cafe', '', 'https://maps.app.goo.gl/abc123'))).toEqual({
      name: 'Sample Cafe',
      url: 'https://maps.app.goo.gl/abc123',
    });
  });
  it('takes the name from the first non link line, or from the place path', () => {
    expect(placeIdeaFromShare(c('', 'Sample Noodle Bar\nhttps://maps.google.com/?q=x', ''))?.name).toBe('Sample Noodle Bar');
    expect(placeIdeaFromShare(c('', '', 'https://www.google.com/maps/place/Sample+Temple/@1,2,15z'))?.name).toBe('Sample Temple');
  });
  it('ignores ordinary links and empty shares', () => {
    expect(placeIdeaFromShare(c('Article', '', 'https://example.test/post'))).toBeNull();
    expect(placeIdeaFromShare(c('', '', ''))).toBeNull();
    expect(placeIdeaFromShare(c('', '', 'https://www.google.com/search?q=x'))).toBeNull();
  });
});
