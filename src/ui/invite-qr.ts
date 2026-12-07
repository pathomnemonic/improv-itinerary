// "Show as a code" on an invite link: draws the link as a QR code in the page
// so a person next to you can scan it. The code carries only the invite URL.
import { encodeQr, qrSvg } from '../core/qr';

export function inviteUrl(base: string, path: string): string {
  return base + '#' + path;
}

export function wireInviteCodes(root: ParentNode, base: string): void {
  root.querySelectorAll<HTMLElement>('[data-collab-invite-code]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = btn.closest('li');
      if (!item) return;
      const open = item.querySelector('.invite-code');
      if (open) {
        open.remove();
        btn.textContent = 'Show as a code';
        return;
      }
      const grid = encodeQr(inviteUrl(base, btn.dataset.collabInviteCode ?? ''));
      const box = document.createElement('div');
      box.className = 'invite-code';
      if (grid) {
        box.innerHTML = qrSvg(grid, 'QR code for this invite link') + '<p class="muted">Ask them to scan this with their camera.</p>';
      } else {
        box.innerHTML = '<p class="muted">This link is too long to show as a code. Share it as text instead.</p>';
      }
      item.appendChild(box);
      btn.textContent = 'Hide the code';
    });
  });
}
