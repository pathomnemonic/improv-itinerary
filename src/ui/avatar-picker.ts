// Choose who walks the journey: a grid of looks and a row of skin tones.
// Used on the first-run "Pick your traveler" screen and in Settings.
import { AVATARS, SKIN_TONES, isCritter, type AvatarLook } from './avatar';
import { mascotGlyph } from './mascot';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function avatarPickerHtml(look: AvatarLook): string {
  const looks = AVATARS.map(
    (a) =>
      '<label class="avatar-opt"><input type="radio" name="avatar" value="' + a.id + '"' + (a.id === look.avatar ? ' checked' : '') + ' />' +
      '<span class="avatar-opt__card"><span class="avatar-opt__art" data-avatar-art="' + a.id + '"></span>' +
      '<b>' + esc(a.label) + '</b><small>' + esc(a.blurb) + '</small></span></label>',
  ).join('');
  const tones = SKIN_TONES.map(
    (t) =>
      '<label class="skin-opt"><input type="radio" name="skin" value="' + t.id + '"' + (t.id === look.skin ? ' checked' : '') + ' aria-label="' + esc(t.label) + '" />' +
      '<span class="skin-opt__dot" style="background:' + t.color + '"></span></label>',
  ).join('');
  return (
    '<div class="avatar-picker"><div class="avatar-grid" role="radiogroup" aria-label="Traveler look">' + looks + '</div>' +
    '<div class="avatar-picker__tones"' + (isCritter(look.avatar) ? ' hidden' : '') + '>' +
    '<p class="muted avatar-picker__tone-label" id="skin-label">Skin tone</p>' +
    '<div class="skin-row" role="radiogroup" aria-labelledby="skin-label">' + tones + '</div></div></div>'
  );
}

/** Fill the previews and save every change. The onChange callback is the
 *  single write path: callers (Settings, the traveler setup) use it to
 *  update the profile service, which is the source of truth for the look.
 *  The picker no longer calls saveLook itself: the profile service's own
 *  cache (LocalProfileCache) is the device copy. */
export function wireAvatarPicker(root: HTMLElement, look: AvatarLook, onChange?: (l: AvatarLook) => void): void {
  const state: AvatarLook = { ...look };
  const paint = (): void => {
    root.querySelectorAll<HTMLElement>('[data-avatar-art]').forEach((el) => {
      el.replaceChildren(mascotGlyph('ready', { avatar: el.dataset.avatarArt as AvatarLook['avatar'], skin: state.skin }));
    });
  };
  paint();
  root.querySelectorAll<HTMLInputElement>('input[name="avatar"]').forEach((i) =>
    i.addEventListener('change', () => {
      state.avatar = i.value as AvatarLook['avatar'];
      const tonesEl = root.querySelector<HTMLElement>('.avatar-picker__tones');
      if (tonesEl) tonesEl.hidden = isCritter(state.avatar);
      onChange?.(state);
    }),
  );
  root.querySelectorAll<HTMLInputElement>('input[name="skin"]').forEach((i) =>
    i.addEventListener('change', () => {
      state.skin = i.value;
      paint();
      onChange?.(state);
    }),
  );
}
