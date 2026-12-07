import { describe, expect, it } from 'vitest';
import { checkAssignHtml } from '../src/ui/check-assign';

const members = [{ userId: 'u1' }, { userId: 'u2' }];
const label = (id: string): string => (id === 'u1' ? 'You' : 'Sam <b>');
describe('check assign control', () => {
  it('is absent on a one-member trip', () => {
    expect(checkAssignHtml({ id: 'c1' }, [members[0]], label)).toBe('');
  });
  it('lists Anyone and every member, selecting the assignee and escaping names', () => {
    const html = checkAssignHtml({ id: 'c1', assignee: 'u2' }, members, label);
    expect(html).toContain('data-check-assign="c1"');
    expect(html).toContain('<option value="">Anyone</option>');
    expect(html).toContain('<option value="u2" selected>Sam &lt;b&gt;</option>');
    expect(html).not.toContain('value="u1" selected');
  });
});
