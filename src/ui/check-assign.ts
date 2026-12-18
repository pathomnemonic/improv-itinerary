// The "For" control on an open to-do: who the to-do is for. Shown only on a trip with more than one
// member; "Anyone" clears the assignee. Pure markup so it can be tested without the app.
import type { Check } from '../core/types';

const esc = (v: string): string => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function checkAssignHtml(check: Pick<Check, 'id' | 'assignee'>, members: readonly { userId: string }[], labelOf: (userId: string) => string): string {
  if (members.length < 2) return '';
  return (
    '<label class="checks-row__assign muted">For <select data-check-assign="' + esc(check.id) + '" autocomplete="off" aria-label="Who is this for?"><option value="">Anyone</option>' +
    members.map((m) => '<option value="' + esc(m.userId) + '"' + (check.assignee === m.userId ? ' selected' : '') + '>' + esc(labelOf(m.userId)) + '</option>').join('') +
    '</select></label>'
  );
}
