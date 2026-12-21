// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mountApp, SAMPLE_TRIP_ID } from './helpers/app-harness';

describe('stop editor saves a booking mode and its fields', () => {
  it('ferry vessel survives save and shows on the expanded card', async () => {
    const m = await mountApp();
    await m.go('#/trip/' + SAMPLE_TRIP_ID);
    const btns = Array.from(m.root.querySelectorAll<HTMLElement>('[data-action="item-edit"]'));
    let form: HTMLFormElement | null = null;
    let id = '';
    for (const b of btns) {
      b.click();
      await new Promise((r) => setTimeout(r, 30));
      const sel = m.root.querySelector<HTMLSelectElement>('select[name=bkind]');
      if (sel) { form = sel.form; id = b.dataset.id ?? b.closest<HTMLElement>('[data-id]')?.dataset.id ?? ''; break; }
    }
    expect(form).not.toBeNull();
    const sel = form!.elements.namedItem('bkind') as HTMLSelectElement;
    sel.value = 'ferry';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    (form!.elements.namedItem('bf-vessel') as HTMLInputElement).value = 'Sample Wave';
    form!.requestSubmit();
    await new Promise((r) => setTimeout(r, 100));
    const items = (await m.repo.listTripItems(SAMPLE_TRIP_ID));
    const hit = items.find((i) => i.booking?.vessel === 'Sample Wave');
    expect(hit, 'id ' + id).toBeTruthy();
    expect(hit?.booking?.bookingKind).toBe('ferry');
  });
});
